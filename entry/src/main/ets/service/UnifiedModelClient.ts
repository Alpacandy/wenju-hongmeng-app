import { hostedConfig, hostedMessage, isHosted, profile, validateHosted, SITE, QUOTA_PATH, hasImages, managed, readQuota, unitRates, usageLine, usageSummary } from '../model/Hosted.ts';
import type { DayQuota, ManagedModel, UnitRates, UsageData, UsageLine } from '../model/Hosted.ts';
import { deepSeekPair, WebResults } from '../model/DeepSeek.ts';
import type { WebStep, WebEvent, WebAnnotation } from '../model/DeepSeek.ts';
import { ErrorCodes } from '../model/ErrorCodes.ts';
import { ModelCatalog } from '../model/ModelCatalog.ts';
import type { GenerationOptions, ModelConfig, RemoteModelMeta } from '../model/ModelCatalog.ts';
import { ServiceError } from '../model/Types.ts';
import type { Completion, DeltaListener, Message, PersistencePort, NetInput, NetOutput, ToolCall, TransportPort } from '../model/Types.ts';
import type { SkillSchema } from './SkillSchemas.ts';

interface WireTool {type: string; function?: SkillSchema;}
interface ToolChoice {type:string;function:{name:string;};}
interface ThinkingParam {type: string;clear_thinking?:boolean;}
interface ModelTurn {config:ModelConfig;calls:number;usage:UsageLine[];alternate:string;web:string;limit?:number;model:string;}
class GatewayError extends ServiceError {
  backup:string='';
  started:boolean=false;
}
interface ChatBody {max_tokens?:number;tool_stream?:boolean;thinking_budget?:number; enable_thinking?:boolean; model: string; stream: boolean; messages: Message[]; tools?: WireTool[]; tool_choice?:ToolChoice; reasoning_effort?: string; thinking?: ThinkingParam; temperature?: number;}
interface StoredModelConfig extends ModelConfig {apiKey?: string;}
export function validateGeneration(options: GenerationOptions): void {
  if (!options || typeof options!=='object' || Array.isArray(options) ||
      (options.temperature!==undefined && (!Number.isFinite(options.temperature) || options.temperature<0 || options.temperature>2)) ||
      (options.reasoningEffort!==undefined && (typeof options.reasoningEffort!=='string' || !options.reasoningEffort.trim()))) {
    throw new ServiceError(ErrorCodes.LOCAL_ERROR,'生成参数无效');
  }
}
function modelConfig(value: StoredModelConfig): ModelConfig {
  validateGeneration(value);
  const credential=value.credential ?? value.apiKey;
  if (typeof value.modelId!=='string' || !value.modelId.trim() || typeof value.baseURL!=='string' ||
      !value.baseURL.trim() || typeof value.providerId!=='string' || typeof credential!=='string') {
    throw new ServiceError(ErrorCodes.LOCAL_ERROR,'模型配置无效');
  }
  if(isHosted(value.providerId)){validateHosted(value);}
  const config:ModelConfig={modelId:value.modelId,baseURL:value.baseURL,providerId:value.providerId,credential,
    reasoningEffort:value.reasoningEffort,temperature:value.temperature};
  if(isHosted(config.providerId)){config.allowBackup=value.allowBackup===true;}
  return config;
}
interface CallFragment {index: number; id?: string; function?: FunctionFragment;}
interface FunctionFragment {name?: string; arguments?: string;}
interface Delta {content?:string|null;reasoning_content?:string|null;thinking?:string;tool_calls?:CallFragment[];server_tool_calls?:WebStep[];annotations?:WebAnnotation[];}
interface Choice {delta?: Delta; message?: Delta; finish_reason?:string;server_tool_event?:WebEvent;}
interface ErrorDetail {message?: string;code?:string;}
interface Envelope {usage?:UsageData;choices?: Choice[]; error?: ErrorDetail | Object;}
interface ImageBody {model: string; prompt: string; image_size: string; n: number;}
interface ImageItem {url?: string; b64_json?: string;}
interface ImageResponse {data?: ImageItem[]; images?: ImageItem[];}
export interface Connection {status: number; latencyMs: number; ok: boolean; code?: string;}
interface Response {status: number; body: string;}
interface RequestLifetime {stop?: () => void; cancelled: boolean;}
function cloud(message: string): ServiceError {return new ServiceError(ErrorCodes.CLOUD_ERROR,message);}

function detectStreamLoop(text: string): boolean {
  if (text.length < 320) { return false; }
  const tail = text.slice(-280);
  if (/(.)\1{159,}$/.test(tail)) { return true; }
  for (let p = 4; p <= 48; p++) {
    const pat = tail.slice(-p);
    if (/^[\s\n\-=|#*_`+]+$/.test(pat)) { continue; }
    let reps = 1;
    while ((reps + 1) * p <= tail.length && tail.slice(tail.length - (reps + 1) * p, tail.length - reps * p) === pat) {
      reps++;
    }
    if (reps >= 5 && reps * p >= 160) { return true; }
  }
  return false;
}

class StreamDecoder {
  usage?:UsageData;
  rates?:UnitRates;
  finishReason:string='';
  backup:string='';
  web?:WebResults;
  get started():boolean{return !!this.result.content || !!this.result.reasoning || !!this.pending || this.calls.size>0;}
  readonly result: Completion={content:'',reasoning:'',tool_calls:[]};
  private line: string='';
  private pending: string='';
  private thinking: boolean=false;
  private done: boolean=false;
  private calls: Map<number,ToolCall>=new Map();
  private emit?: DeltaListener;
  private loopHits: number=0;
  constructor(emit?: DeltaListener) {this.emit=emit;}

  private output(kind: string, text: string): void {
    if (!text) {return;}
    if (kind==='reasoning') {this.result.reasoning+=text;} else {this.result.content+=text;}
    const acc = kind==='reasoning' ? this.result.reasoning : this.result.content;
    if (acc.length >= 320 && (++this.loopHits % 4 === 0 || text.length >= 64) && detectStreamLoop(acc)) {
      throw new ServiceError(ErrorCodes.CLOUD_ERROR,'检测到模型输出陷入重复循环，已自动中止');
    }
    this.emit?.(kind,text);
  }
  private content(chunk: string, final: boolean=false): void {
    this.pending+=chunk;
    while (this.pending) {
      const marker=this.thinking ? '</think>' : '<think>', position=this.pending.indexOf(marker);
      const kind=this.thinking ? 'reasoning' : 'content';
      if (position>=0) {
        this.output(kind,this.pending.slice(0,position));
        this.pending=this.pending.slice(position+marker.length); this.thinking=!this.thinking;
      } else {
        let keep=final ? 0 : Math.min(marker.length-1,this.pending.length);
        while (keep && !this.pending.endsWith(marker.slice(0,keep))) {keep--;}
        const end=this.pending.length-keep;
        this.output(kind,this.pending.slice(0,end)); this.pending=this.pending.slice(end);
        return;
      }
    }
  }
  private frame(line: string): void {
    if (!line.startsWith('data:')) {return;}
    const data=line.slice(5).trim();
    if (!data || this.done) {return;}
    if (data==='[DONE]') {this.done=true; this.content('',true); return;}
    const frame=JSON.parse(data) as Envelope;
    if(frame?.usage){this.usage=frame.usage;}
    if(frame?.choices?.[0]?.finish_reason){this.finishReason=frame.choices[0].finish_reason;}
    if(frame?.usage && !frame.error && !frame.choices){return;}
    if (!frame || frame.error || !Array.isArray(frame.choices)) {throw cloud('模型 SSE 数据无效');}
    const delta=frame.choices[0]?.delta;
    this.web?.collect(frame.choices[0]?.server_tool_event,delta?.server_tool_calls,delta?.annotations);
    if (!delta) {return;}
    const thought=delta.reasoning_content || delta.thinking;
    if (thought) {this.output('reasoning',thought);}
    if (delta.content) {this.content(delta.content);}
    for (const part of delta.tool_calls || []) {
      if (!Number.isInteger(part.index) || part.index<0 || part.index>127) {throw cloud('工具分片索引无效');}
      let call=this.calls.get(part.index);
      if (!call) {call={id:'',type:'function',function:{name:'',arguments:''}}; this.calls.set(part.index,call);}
      call.id+=part.id || ''; call.function.name+=part.function?.name || ''; call.function.arguments+=part.function?.arguments || '';
    }
  }
  feed(text: string): void {
    const lines=(this.line+text).split('\n');
    this.line=lines.pop() || '';
    for (const line of lines) {this.frame(line);}
  }
  finish(): Completion {
    this.frame(this.line);
    if (!this.done) {throw cloud('SSE 流中断，缺少 [DONE]');}
    if(this.web){this.result.webResult=this.web.result();}
    if(this.finishReason==='network_error'){
      const failure=new GatewayError(ErrorCodes.CLOUD_ERROR,'模型推理中断（network_error）。');
      failure.backup=this.backup;
      throw failure;
    }
    if(['sensitive','model_context_window_exceeded','content_filter','error'].includes(this.finishReason)){
      throw cloud('模型终止了本轮响应（'+this.finishReason+'），未执行未完成的工具。');
    }
    if(this.finishReason==='length' && this.calls.size){throw cloud('工具参数超过输出长度，未执行不完整的调用。');}
    for (let i=0;i<this.calls.size;i++) {
      const call=this.calls.get(i);
      if (!call?.id || !call.function.name) {throw cloud('工具调用分片不完整');}
      this.result.tool_calls.push(call);
    }
    return this.result;
  }
}

export class UnifiedModelClient {
  config: ModelConfig;
  private transport: TransportPort;
  private active: Map<string,RequestLifetime>=new Map();
  private serial: number=0;
  private firstFrameMs: number;
  private retryDelayMs: number;
  private storage?: PersistencePort;
  private turns:Map<string,ModelTurn>=new Map();
  beginTurn(id:string,model:string=this.config.modelId,web:string='off',limit?:number):void {
    this.turns.set(id,{config:this.config,calls:0,usage:[],alternate:'',model:model,web:web,limit:limit});
  }
  turnModel(id:string,fallback:string):string {
    return this.turns.get(id)?.alternate||fallback;
  }
  endTurn(id:string):string {
    const turn=this.turns.get(id);
    this.turns.delete(id);
    if(!turn || !isHosted(turn.config.providerId)){return '';}
    const switched=turn.alternate?'本轮已切换至 '+profile(turn.alternate).name:'';
    const summary=usageSummary(turn.usage);
    return switched+(switched&&summary?'  ·  ':'')+summary;
  }
  async quota():Promise<DayQuota> {
    const id=this.id(),life:RequestLifetime={cancelled:false};
    const input:NetInput={id:id,endpoint:SITE+QUOTA_PATH,credential:'',body:'',method:'GET',hostedProvider:'qwen_hosted'};
    this.active.set(id,life);
    try{const response=await this.attempt(input,life);return readQuota(response.body);}
    finally{this.active.delete(id);}
  }
  private inflightModels: Map<string, Promise<RemoteModelMeta[]>>=new Map();
  constructor(transport: TransportPort, config: ModelConfig=ModelCatalog.getDefaultConfig(), firstFrameMs: number=30000, retryDelayMs: number=500, storage?: PersistencePort) {
    this.storage=storage;
    ModelCatalog.hydrateDiscovered(storage?.getItem('wenju_discovered_models') ?? null);
    const saved=storage?.getItem('wenju_model_client_config');
    let parsedConfig: StoredModelConfig=config;
    if (saved) {
      try {parsedConfig=JSON.parse(saved) as StoredModelConfig;} catch {parsedConfig=config;}
    }
    this.config=modelConfig(parsedConfig);
    this.transport=transport; this.firstFrameMs=firstFrameMs; this.retryDelayMs=retryDelayMs;
  }
  saveConfig(config: ModelConfig): void {
    const next=modelConfig(config);
    this.storage?.setItem('wenju_model_client_config',JSON.stringify(next));
    this.config=next;
  }
  private chatBody(messages: Message[], model: string, stream: boolean, options: GenerationOptions,cfg:ModelConfig=this.config): ChatBody {
    validateGeneration(options);
    const requested=options.reasoningEffort ?? cfg.reasoningEffort;
    const effort=requested ?? 'medium';
    if (isHosted(cfg.providerId)){
      validateHosted(cfg);
      const m=profile(model);
      if(m.provider!==cfg.providerId){throw cloud('当前模型不属于所选托管服务。');}
      if(!m.vision && hasImages(messages)){throw cloud(hostedMessage('TEXT_ONLY'));}
      const body:ChatBody={model:model,stream:stream,messages:messages,max_tokens:m.maxTokens};
      const level=m.levels.includes(effort)?effort:m.effort;
      if(m.provider==='qwen_hosted'){
        body.enable_thinking=stream && requested!=='none';
        body.temperature=options.temperature??cfg.temperature;
      }else if(m.provider==='glm_hosted'){
        body.thinking={type:'enabled',clear_thinking:false};body.reasoning_effort=level;
      }else{
        body.thinking={type:level==='none'?'disabled':'enabled'};
        if(level!=='none'){body.reasoning_effort=level;}
        body.temperature=options.temperature??cfg.temperature;
      }
      return body;
    }
    const isDeepSeek=ModelCatalog.isDeepSeekEndpoint(cfg.baseURL);
    let wireEffort=requested;
    let thinking: ThinkingParam | undefined=undefined;
    if (isDeepSeek && ModelCatalog.supportsEffort(cfg.baseURL, model)) {
      if (requested === 'none') {
        thinking={type:'disabled'};
        wireEffort='none';
      } else if (requested !== undefined) {
        thinking={type:'enabled'};
        wireEffort=requested;
      }
    }
    const useBudget = ModelCatalog.supportsThinkingBudget(cfg, model);
    const budgetVal = !useBudget || requested==='none' ? undefined :
      (effort==='high' || effort==='max' ? 8192 : effort==='low' ? 1024 : 4096);
    const enableThinking = useBudget && requested==='none' ? false : undefined;
    return {
      model, stream, messages,
      thinking_budget: budgetVal,
      enable_thinking: enableThinking,
      temperature: options.temperature ?? cfg.temperature,
      reasoning_effort: ModelCatalog.supportsEffort(cfg.baseURL, model) ? wireEffort : undefined,
      thinking
    };
  }
  private id(): string {return 'model-'+Date.now()+'-'+(++this.serial);}
  abort(id: string): void {
    const life=this.active.get(id);
    if (life) {life.cancelled=true; life.stop?.();}
  }
  private isLocalEndpoint(baseURL: string): boolean {
    return /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(baseURL.trim());
  }
  private attempt(input: NetInput, life: RequestLifetime, decoder?: StreamDecoder, onDeltaSeen?: () => void): Promise<Response> {
    return new Promise<Response>((resolve,reject)=>{
      let ended=false, body='', parseError='';
      let timer: number=0;
      const finish=(error?: Error, status: number=0): void=>{
        if (ended) {return;}
        ended=true; clearTimeout(timer); life.stop=undefined;
        if (error) {this.transport.cancel(input.id); reject(error);} else {resolve({status,body});}
      };
      const armTimer=(ms: number, label: string): void=>{
        clearTimeout(timer);
        timer=setTimeout(()=>finish(new ServiceError(ErrorCodes.CLOUD_ERROR,label,408)),ms);
      };
      const first=input.hostedProvider && this.firstFrameMs>=10000?
        (input.method==='GET'?35000:input.hostedProvider==='deepseek_hosted'?110000:230000):this.firstFrameMs;
      armTimer(first,'等待模型首帧超时');
      life.stop=()=>finish(new ServiceError(ErrorCodes.LOCAL_ERROR,'请求已取消'));
      const receive=(event:NetOutput):void=>{
        if (ended || event.id!==input.id) {return;}
        if (event.kind==='netError') {finish(cloud(event.data || '模型连接失败'));return;}
        if (event.kind==='netEnd') {
          const status=event.status || 0;
          if (status<200 || status>=300) {
            let detail:ErrorDetail={};
            if(body.trim().startsWith('{')){
              try { detail=(JSON.parse(body) as Envelope).error as ErrorDetail ?? {}; }
              catch (err) { detail={message:'服务未返回有效的错误信息'}; }
            }
            const code=typeof detail.code==='string'?detail.code:'';
            const description=typeof detail.message==='string'?detail.message.slice(0,180):'';
            const reason=input.hostedProvider && code?hostedMessage(code):description;
            const msg='HTTP '+status+(reason?' · '+reason:'');
            const err=new GatewayError(status===401 ? ErrorCodes.AUTH_401 : ErrorCodes.CLOUD_ERROR,msg,status);
            if(input.hostedProvider && event.providerStatus && ['unavailable','unconfigured'].includes(event.providerStatus) &&
              /^(?:QWEN|GLM|DEEPSEEK)_(?:UPSTREAM_ERROR|TIMEOUT|NOT_CONFIGURED|UNAVAILABLE)$|^UPSTREAM_UNAVAILABLE$/.test(code)){
              err.backup=event.backup??'';
            }
            finish(err);
          }else{
            if(decoder){decoder.rates=unitRates(event.rates??'');decoder.backup=event.backup??'';}
            finish(parseError?cloud(parseError):undefined,status);
          }
          return;
        }
        if ((event.kind==='sse' || event.kind==='chunk') && event.data) {
          if (decoder) {
            if(body.length<8192){body+=event.data.slice(0,8192-body.length);}
            const idleMs=this.firstFrameMs<10000?this.firstFrameMs:input.hostedProvider?60000:35000;
            armTimer(idleMs,'模型流式传输空闲超时');
            if (!parseError) {
              try {
                decoder.feed(event.data);
                if (decoder.result.content || decoder.result.reasoning || decoder.result.tool_calls.length) {
                  onDeltaSeen?.();
                }
              } catch (feedErr) {
                const fe=feedErr as ServiceError;
                if (fe && fe.code===ErrorCodes.CLOUD_ERROR && fe.message.includes('重复循环')) {
                  finish(fe);
                  return;
                }
                parseError='模型 SSE 数据无效';
              }
            }
          } else {
            armTimer(this.firstFrameMs<10000?this.firstFrameMs:60000,'等待模型响应超时');
            body+=event.data;
          }
        }
      };
      this.transport.send(input,receive).catch((error: Error)=>finish(cloud(error.message)));
    });
  }
  private delay(ms: number, life: RequestLifetime): Promise<void> {
    return new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>{life.stop=undefined; resolve();},ms);
      life.stop=()=>{clearTimeout(timer); reject(new ServiceError(ErrorCodes.LOCAL_ERROR,'请求已取消'));};
    });
  }
  private async request(path: string, body: Object, id: string, stream: boolean, emit?: DeltaListener,cfg:ModelConfig=this.config): Promise<Response | Completion> {
    const hosted=isHosted(cfg.providerId);
    if(hosted){validateHosted(cfg);}
    if (!hosted && !this.isLocalEndpoint(cfg.baseURL) && !cfg.credential.trim()) {throw new ServiceError(ErrorCodes.NO_API_KEY);}
    if (this.active.has(id)) {throw new ServiceError(ErrorCodes.LOCAL_ERROR,'请求标识重复');}
    const life: RequestLifetime={cancelled:false};
    this.active.set(id,life);
    const input: NetInput={id,endpoint:cfg.baseURL.replace(/\/+$/,'')+path,credential:cfg.credential,body:JSON.stringify(body),
      hostedProvider:hosted?cfg.providerId:undefined};
    try {
      for (let retry=0;;retry++) {
        if (life.cancelled) {throw new ServiceError(ErrorCodes.LOCAL_ERROR,'请求已取消');}
        let emittedDelta=false;
        const wrappedEmit: DeltaListener | undefined = emit ? (k: string, t: string): void => {
          emittedDelta=true; emit(k,t);
        } : undefined;
        const decoder=stream ? new StreamDecoder(wrappedEmit) : undefined;
        const turn=this.turns.get(id);
        if(decoder && turn && turn.web!=='off'){decoder.web=new WebResults();}
        try {
          const response=await this.attempt(input,life,decoder,()=>{emittedDelta=true;});
          if(!decoder){return response;}
          if(hosted && decoder.usage){
            const line=usageLine(turn?.alternate||turn?.model||cfg.modelId,decoder.usage,decoder.rates);
            if(line){this.turns.get(id)?.usage.push(line);}
          }
          if(hosted && !decoder.started && response.body.trim().startsWith('{')){
            let reason='服务未返回流式回复。';
            try {
              const value=JSON.parse(response.body) as Envelope;
              const detail=value.error as ErrorDetail;
              if(detail && typeof detail.code==='string' && /^[A-Z0-9_]{2,72}$/.test(detail.code)){reason=hostedMessage(detail.code);}
            } catch(err){reason='服务响应不完整，无法读取流式回复。';}
            throw cloud(reason);
          }
          const complete=decoder.finish();
          if(hosted && !complete.content.trim() && !complete.tool_calls.length && !complete.webResult){
            throw cloud('模型未返回可显示的正文。');
          }
          return complete;
        } catch (error) {
          if(error instanceof GatewayError){error.started=emittedDelta||!!decoder?.started;}
          if(hosted){throw error as Error;}
          const failure=error as ServiceError;
          const st=failure.status || 0;
          const retryable=st===429 || st===408 || (st>=500 && st<=504);
          if (!retryable || emittedDelta || retry>=3 || life.cancelled) {throw failure;}
          const jitter=Math.floor(Math.random()*Math.max(1,Math.floor(this.retryDelayMs*0.25)));
          await this.delay(this.retryDelayMs*Math.pow(2,retry)+jitter,life);
        }
      }
    } finally {this.active.delete(id);}
  }
  async fetchModels(config: ModelConfig=this.config): Promise<RemoteModelMeta[]> {
    if (isHosted(config.providerId)) {
      validateHosted(config);
      const out:RemoteModelMeta[]=[];
      for(const item of managed){
        if(item.provider===config.providerId){
          const meta=ModelCatalog.findModelMeta(config.baseURL,item.id);
          if(meta){out.push(meta);}
        }
      }
      return out;
    }
    if (!this.isLocalEndpoint(config.baseURL) && !config.credential.trim()) {throw new ServiceError(ErrorCodes.NO_API_KEY);}
    const endpoint=ModelCatalog.modelsEndpoint(config.baseURL);
    const cacheKey=endpoint+'|'+config.credential.trim();
    const existing=this.inflightModels.get(cacheKey);
    if (existing) {return existing;}
    const id=this.id();
    const life: RequestLifetime={cancelled:false};
    const task=(async (): Promise<RemoteModelMeta[]> => {
      this.active.set(id,life);
      const input: NetInput={id,endpoint,credential:config.credential,body:'',method:'GET'};
      try {
        const response=await this.attempt(input,life);
        const parsed=ModelCatalog.parseModelsPayload(response.body);
        if (parsed.length) {
          ModelCatalog.setDiscoveredModels(config.baseURL,parsed);
          this.storage?.setItem('wenju_discovered_models',ModelCatalog.serializeDiscovered());
        }
        return parsed;
      } finally {
        this.active.delete(id);
        this.inflightModels.delete(cacheKey);
      }
    })();
    this.inflightModels.set(cacheKey,task);
    return task;
  }
  private async runStream(messages:Message[],schemas:SkillSchema[],requestId:string,emit:DeltaListener|undefined,
    options:GenerationOptions,model:string,requestedTool:string,cfg:ModelConfig):Promise<Completion>{
    const body=this.chatBody(messages,model,true,options,cfg);
    const turn=this.turns.get(requestId);
    if(turn?.limit && !turn.alternate && deepSeekPair(cfg.providerId,model)){
      if(![8192,32768,65536].includes(turn.limit)){throw cloud('本轮输出长度设置无效。');}
      body.max_tokens=turn.limit;
    }
    if(turn && turn.web!=='off'){
      if(!deepSeekPair(cfg.providerId,model) || model!=='deepseek-flash' ||
        !['read','search'].includes(turn.web) || schemas.length || requestedTool){throw cloud('联网请求只允许使用 Flash 的网页工具。');}
      body.tools=[{type:turn.web==='search'?'deepseek_web_search':'deepseek_read_url'}];
    } else if(schemas.length && ModelCatalog.modelSupportsTools(body.model,cfg.providerId,cfg.baseURL)){
      body.tools=schemas.map((schema:SkillSchema):WireTool=>({type:'function',function:schema}));
      if(cfg.providerId==='glm_hosted'){body.tool_stream=true;}
      else if(requestedTool && schemas.some((schema:SkillSchema)=>schema.name===requestedTool)){
        body.tool_choice={type:'function',function:{name:requestedTool}};
        if(cfg.providerId==='qwen_hosted'){body.enable_thinking=false;}
      }
    }
    return await this.request('/chat/completions',body,requestId,true,emit,cfg) as Completion;
  }
  async streamChat(messages: Message[], schemas: SkillSchema[]=[], requestId: string=this.id(), emit?: DeltaListener, options: GenerationOptions={}, model:string=this.config.modelId, requestedTool:string=''): Promise<Completion> {
    const turn=this.turns.get(requestId),base=turn?.config??this.config;
    const cfg=turn?.alternate?hostedConfig(turn.alternate):base;
    const first=turn!==undefined && turn.calls===0;
    if(turn){turn.calls++;}
    const id=turn?.alternate||model;
    try {return await this.runStream(messages,schemas,requestId,emit,options,id,requestedTool,cfg);}
    catch(err){
      if(!turn || !first || turn.web!=='off' || !cfg.allowBackup || !isHosted(cfg.providerId) ||
        !(err instanceof GatewayError) || !err.backup || err.started || requestedTool ||
        messages.some((m:Message)=>m.role==='tool' || !!m.tool_calls?.length)) {throw err as Error;}
      const alternative=managed.find((m:ManagedModel)=>m.id===err.backup);
      if(!alternative || alternative.provider===cfg.providerId || (!alternative.vision && hasImages(messages))){throw err as Error;}
      turn.alternate=alternative.id;
      emit?.('provider',alternative.name);
      const secondary=hostedConfig(alternative.id);
      return await this.runStream(messages,schemas,requestId,emit,{},alternative.id,'',secondary);
    }
  }
  private async single(messages: Message[], model: string, options: GenerationOptions={},requestId:string=this.id()): Promise<Response> {
    const body=this.chatBody(messages,model,false,options);
    return await this.request('/chat/completions',body,requestId,false) as Response;
  }
  async chat(messages: Message[], model: string=this.config.modelId, options: GenerationOptions={},requestId:string=this.id()): Promise<string> {
    const response=await this.single(messages,model,options,requestId);
    const data=JSON.parse(response.body) as Envelope;
    const content=data?.choices?.[0]?.message?.content;
    if (typeof content!=='string') {throw cloud('模型响应缺少正文');}
    return content;
  }
  ocrImage(image: string, model: string='deepseek-ai/DeepSeek-OCR', focus: string='全部文字、公式与Markdown'): Promise<string> {
    if(isHosted(this.config.providerId)){model=this.config.modelId;}
    return this.chat([{role:'user',content:[{type:'text',text:focus},{type:'image_url',image_url:{url:image}}]}],model);
  }
  translate(text: string, target: string='中文', source: string='英文'): Promise<string> {
    return this.chat([{role:'system',content:'将以下'+source+'内容译为'+target+'，保留数学符号。'},{role:'user',content:text}],isHosted(this.config.providerId)?this.config.modelId:'tencent/Hunyuan-MT-7B');
  }
  async generateImage(prompt: string, size: string='1024x1024'): Promise<string> {
    if (!/^https:\/\/api\.siliconflow\.(cn|com)\/v1\/?$/i.test(this.config.baseURL)) {
      throw new ServiceError(ErrorCodes.NO_API_KEY,'生成位图需要硅基流动的图像服务。请在模型设置中选择硅基流动，或使用 SVG 绘图。');
    }
    const body: ImageBody={model:'Kwai-Kolors/Kolors',prompt,image_size:size,n:1};
    const response=await this.request('/images/generations',body,this.id(),false) as Response;
    const payload=JSON.parse(response.body) as ImageResponse;
    const item=payload.images?.[0] ?? payload.data?.[0];
    if (typeof item?.url==='string' && /^https:\/\//i.test(item.url)) {return item.url;}
    if (typeof item?.b64_json==='string' && item.b64_json) {return 'data:image/png;base64,'+item.b64_json;}
    throw cloud('图像响应缺少图片');
  }
  async testConnection(): Promise<Connection> {
    const start=Date.now();
    try {
      const response=await this.single([{role:'user',content:'ping'}],this.config.modelId);
      if (typeof (JSON.parse(response.body) as Envelope)?.choices?.[0]?.message?.content!=='string') {throw cloud('响应缺少正文');}
      return {ok:true,status:response.status,latencyMs:Date.now()-start};
    } catch (error) {
      const e=error as ServiceError;
      return {ok:false,status:e.status || 0,latencyMs:Date.now()-start,code:e.code || ErrorCodes.CLOUD_ERROR};
    }
  }
}
