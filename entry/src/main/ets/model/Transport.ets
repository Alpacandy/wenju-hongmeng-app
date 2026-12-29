import { http } from '@kit.NetworkKit';
import { util, url } from '@kit.ArkTS';
import { HostedAccess, GatewayHeaders, gatewayHeaders } from './HostedAccess';
import { assertHostedInput } from './Hosted';
import { TEAM_KEY } from '../private/TeamConfig';

import type { NetInput, NetOutput, TransportPort } from './Types';
export type { NetInput, NetOutput } from './Types';
export function hasTeamCredential(): boolean { return TEAM_KEY.length > 0; }
type Emit = (event: NetOutput) => void;

class CredentialFilter {
  private tail: string = '';
  private key: string;
  constructor(key: string) { this.key = key; }
  take(chunk: string, final: boolean): string {
    if (!this.key || this.key.length < 6) {
      const out = this.tail + chunk;
      this.tail = '';
      return out;
    }
    const text = (this.tail + chunk).split(this.key).join('[凭据已隐藏]');
    let keep = final ? 0 : Math.min(text.length,this.key.length-1);
    while (keep > 0 && !text.endsWith(this.key.slice(0,keep))) { keep--; }
    this.tail = text.slice(text.length-keep);
    return text.slice(0,text.length-keep);
  }
}

export class ModelTransport implements TransportPort {
  private managed?:HostedAccess;
  private requests: Map<string, http.HttpRequest> = new Map();

  cancel(id: string): void {
    const pending = this.requests.get(id);
    if (pending) {
      this.requests.delete(id);
      pending.destroy();
    }
  }

  close(): void {
    this.requests.forEach((request: http.HttpRequest) => request.destroy());
    this.requests.clear();
    this.managed?.close();
  }

  async send(input: NetInput, emit: Emit): Promise<void> {
    let request: http.HttpRequest | undefined = undefined;
    let filter: CredentialFilter | undefined = undefined;
    try {
      const hosted=input.hostedProvider??'';
      if(hosted){assertHostedInput(hosted,input.endpoint,input.credential,input.body,input.method??'POST');}
      const target = url.URL.parseURL(input.endpoint);
      if (target.username || target.password || target.hash ||
        (!hosted && !/\/(chat\/completions|images\/generations|models)$/.test(target.pathname)) ||
        (target.protocol !== 'https:' && target.protocol !== 'http:')) {
        throw new Error('模型服务地址或接口路径无效');
      }
      const internal = input.credential === 'wenju-native-team';
      if (internal && (target.origin !== 'https://api.siliconflow.cn' || target.search ||
        !/^\/v1\/(chat\/completions|images\/generations|models)$/.test(target.pathname))) {
        throw new Error('请为所选服务填写自己的密钥');
      }
      const isLocal = target.protocol === 'http:' &&
        (target.hostname === 'localhost' || target.hostname === '127.0.0.1' || target.hostname === '::1');
      if (target.protocol === 'http:' && !isLocal && input.credential) {
        throw new Error('发送个人密钥需要 HTTPS，请修改服务地址。');
      }
      const key = internal ? TEAM_KEY : input.credential;
      if ((!hosted && !isLocal && !key) || /[\r\n]/.test(key)) { throw new Error('未配置有效的模型凭据'); }
      if (this.requests.has(input.id)) { throw new Error('请求标识重复'); }
      filter = new CredentialFilter(key);
      request = http.createHttp();
      this.requests.set(input.id, request);
      const header:Record<string,string>={};
      let meta:GatewayHeaders={rates:'',backup:'',providerStatus:''};
      if(hosted){
        if(!this.managed){this.managed=new HostedAccess();}
        if(input.method==='GET'){
          const snapshot=await this.managed.quota(true);
          if(this.requests.get(input.id)!==request){return;}
          emit({kind:'chunk',id:input.id,data:JSON.stringify(snapshot)});
          emit({kind:'netEnd',id:input.id,status:200});
          this.cancel(input.id);return;
        }
        await this.managed.authorize(header);
        if(this.requests.get(input.id)!==request){return;}
      }
      // A gateway error can echo a session value across multiple response chunks.
      const cookie = header['Cookie']??'';
      if(cookie){filter = new CredentialFilter(cookie.slice(cookie.indexOf('=')+1));}
      const output = filter;
      const decoder = util.TextDecoder.create('utf-8');
      let size = 0;
      let sse = false;
      let status = 0;
      let ended = false;
      const finish = (): void => {
        if (!ended || !status || this.requests.get(input.id) !== request) { return; }
        const tail = output.take(decoder.decodeToString(new Uint8Array(0)),true);
        if (tail) { emit({ kind: sse ? 'sse' : 'chunk', id: input.id, data: tail }); }
        if(hosted && (status===428 || status===429)){this.managed?.invalidate();}
        emit({ kind:'netEnd',id:input.id,status:status,rates:meta.rates,backup:meta.backup,providerStatus:meta.providerStatus });
        this.cancel(input.id);
      };
      request.on('dataEnd', () => { ended = true; finish(); });
      request.on('headersReceive', (headers: Object) => {
        if(hosted){meta=gatewayHeaders(headers);}
        sse = JSON.stringify(headers).toLowerCase().includes('text/event-stream');
      });
      request.on('dataReceive', (chunk: ArrayBuffer) => {
        if (this.requests.get(input.id)!==request) { return; }
        size += chunk.byteLength;
        if (size > 32 * 1024 * 1024) {
          emit({ kind: 'netError', id: input.id, data: '模型响应超出 32 MiB' });
          this.cancel(input.id);
          return;
        }
        const data = output.take(decoder.decodeToString(new Uint8Array(chunk), { stream: true }),false);
        if (data) { emit({ kind: sse ? 'sse' : 'chunk', id: input.id, data: data }); }
      });
      const isGet = input.method === 'GET';
      if (!isGet) { header['Content-Type'] = 'application/json'; }
      if (key.trim()) { header['Authorization'] = 'Bearer ' + key; }
      status = await request.requestInStream(input.endpoint, isGet ? {
        method: http.RequestMethod.GET, header: header,
        connectTimeout: 15000, readTimeout: 30000, maxRedirects: 0, usingCache: false
      } : {
        method: http.RequestMethod.POST, header: header,
        extraData: input.body, connectTimeout: 15000, readTimeout: hosted ? 310000 : 120000, maxRedirects: 0, usingCache: false
      });
      finish();
    } catch (err) {
      if (!request || this.requests.get(input.id) === request) {
        const reason = (err as Error).message || String(err);
        const message=input.hostedProvider && this.managed?this.managed.sanitize(reason):reason;
        emit({ kind: 'netError', id: input.id, data: filter ? filter.take(message,true) : message });
        if (request) { this.cancel(input.id); }
      }
    }
  }
}
