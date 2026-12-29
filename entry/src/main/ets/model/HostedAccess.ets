import { http } from '@kit.NetworkKit';
import { DeviceSecrets } from './DeviceSecrets';
import { AnonymousVault, DayQuota, QUOTA_PATH, SITE, hostedMessage, readQuota, quotaFailure, sessionCookie } from './Hosted';

export interface GatewayHeaders {
  rates:string;
  backup:string;
  providerStatus:string;
}
export function responseHeader(headers:Object,key:string):string {
  const map=headers as Record<string,string | string[]>;
  for (const name of Object.keys(map)) {
    if(name.toLowerCase()!==key.toLowerCase()) {continue;}
    const value=map[name];
    if(typeof value==='string'){return value;}
    if(Array.isArray(value)){return value.join('; ');}
  }
  return '';
}
export function gatewayHeaders(headers:Object):GatewayHeaders {
  return {rates:responseHeader(headers,'x-wenju-unit-rates'),backup:responseHeader(headers,'x-wenju-backup'),
    providerStatus:responseHeader(headers,'x-wenju-provider-status')};
}

// Only a validated cookie for the fixed Wenju origin crosses this boundary.
// Concurrent requests share the first quota handshake, including on a fresh install.
export class HostedAccess {
  private vault:AnonymousVault;
  private cookie:string='';
  private loaded:boolean=false;
  private current?:DayQuota;
  private inflight?:Promise<DayQuota>;
  private httpRequest?:http.HttpRequest;
  private closed:boolean=false;
  constructor(vault:AnonymousVault=new DeviceSecrets()) {this.vault=vault;}
  invalidate():void {this.current=undefined;}
  close():void {this.closed=true;this.httpRequest?.destroy();this.httpRequest=undefined;}
  private load():void {
    if(this.loaded){return;}
    const value=this.vault.readSession();
    const parsed=sessionCookie(value);
    if(value && parsed!==value){throw new Error('问矩匿名会话格式异常，请重新打开应用。');}
    this.cookie=parsed;this.loaded=true;
  }
  private async refresh():Promise<DayQuota>{
    if(this.closed){throw new Error('当前连接已关闭。');}
    this.load();
    const request=http.createHttp();
    this.httpRequest=request;
    try {
      const header:Record<string,string>={};
      header['Origin']=SITE;
      header['X-Wenju-Quota']='1';
      header['Accept']='application/json';
      if(this.cookie){header['Cookie']=this.cookie;}
      const response=await request.request(SITE+QUOTA_PATH,{method:http.RequestMethod.GET,header:header,
        connectTimeout:12000,readTimeout:20000,usingCache:false,maxRedirects:0,
        expectDataType:http.HttpDataType.STRING,maxLimit:64*1024});
      if(this.closed){throw new Error('当前连接已关闭。');}
      if(response.responseCode!==200 || typeof response.result!=='string'){
        throw new Error('读取问矩额度失败，HTTP '+response.responseCode+'。');
      }
      const q=readQuota(response.result);
      const set=sessionCookie(responseHeader(response.header,'set-cookie')) || sessionCookie(response.cookies??'');
      if(q.scope!=='site'){
        if(set && this.cookie!==set){this.vault.writeSession(set);this.cookie=set;}
        if(!this.cookie){throw new Error('问矩未返回有效的匿名会话，未发送模型请求。');}
      }
      this.current=q;
      return q;
    }finally{
      if(this.httpRequest===request){this.httpRequest=undefined;request.destroy();}
    }
  }
  async quota(force:boolean=false):Promise<DayQuota> {
    if(this.closed){throw new Error('连接已关闭。');}
    if(this.inflight){return this.inflight;}
    if(!force && this.current && (this.current.resetAt??0)>Date.now() && !quotaFailure(this.current)){return this.current;}
    const task=this.refresh();
    this.inflight=task;
    try{return await task;}finally{if(this.inflight===task){this.inflight=undefined;}}
  }
  async authorize(header:Record<string,string>):Promise<void>{
    const q=await this.quota();
    const failure=quotaFailure(q);
    if(failure){throw new Error(hostedMessage(failure));}
    header['Origin']=SITE;
    if(q.scope!=='site'){header['Cookie']=this.cookie;}
  }
  sanitize(message:string):string {
    const s=this.cookie.split('=')[1]??'';
    return s.length>0?message.split(s).join('[已隐藏]'):message;
  }
}
