import type { ModelConfig, Provider, RemoteModelMeta } from './ModelCatalog.ts';
import type { Message } from './Types.ts';

// This is the validated HTTPS redirect target of the team's public Wenju site.
// The application never sends personal or team bearer credentials to this origin.
export const SITE='https://42.194.242.124:8888';
export const QUOTA_PATH='/api/hosted/quota';
export const HOSTED_COOKIE='__Host-wenju-browser';
export const COOKIE_SLOT=2;
export interface ManagedModel {
  id:string; name:string; provider:string; vision:boolean; levels:string[]; effort:string; maxTokens:number;
}
export const managed:ManagedModel[]=[
  {id:'qwen4-max',name:'Qwen4-Max',provider:'qwen_hosted',vision:false,levels:['none','high'],effort:'high',maxTokens:8192},
  {id:'glm-5.3-flash',name:'GLM-5.3-Flash',provider:'glm_hosted',vision:true,levels:['low','high','max'],effort:'high',maxTokens:32768},
  {id:'glm-5.4',name:'GLM-5.4',provider:'glm_hosted',vision:true,levels:['low','high','max'],effort:'high',maxTokens:32768},
  {id:'deepseek-flash',name:'DeepSeek V4.1 Flash',provider:'deepseek_hosted',vision:true,levels:['none','low','high','max'],effort:'low',maxTokens:32768},
  {id:'deepseek-v4-pro',name:'DeepSeek V4 Pro',provider:'deepseek_hosted',vision:false,levels:['none','low','high','max'],effort:'low',maxTokens:32768}
];
export function effortName(value:string):string {
  if(value==='none'){return '关闭';}
  if(value==='low'){return '低';}
  if(value==='high'){return '高';}
  if(value==='max'){return '极高';}
  return '中';
}
export function isHosted(provider:string):boolean {
  return provider==='qwen_hosted' || provider==='glm_hosted' || provider==='deepseek_hosted';
}
export function hostedURL(provider:string):string {
  if(provider==='qwen_hosted') {return SITE+'/api/qwen/v1';}
  if(provider==='glm_hosted') {return SITE+'/api/glm/v1';}
  if(provider==='deepseek_hosted') {return SITE+'/api/deepseek';}
  throw new Error('请选择问矩提供的托管服务。');
}
export function profile(id:string):ManagedModel {
  const m=managed.find((x:ManagedModel)=>x.id===id);
  if(!m){throw new Error('当前托管服务未提供这个模型。');}
  return m;
}
function preset(id:string,name:string):Provider {
  return {id:id,name:name,baseURL:hostedURL(id),credential:'',
    models:managed.filter((m:ManagedModel)=>m.provider===id).map((m:ManagedModel)=>m.id)};
}
export const managedPresets:Provider[]=[
  preset('qwen_hosted','通义千问 · 问矩托管'),
  preset('glm_hosted','智谱 GLM · 问矩托管'),
  preset('deepseek_hosted','DeepSeek · 问矩托管')
];
export function hostedConfig(id:string='qwen4-max',effort?:string,allowBackup:boolean=false):ModelConfig {
  const m=profile(id);
  return {providerId:m.provider,baseURL:hostedURL(m.provider),modelId:id,credential:'',
    reasoningEffort:effort && m.levels.includes(effort)?effort:m.effort,allowBackup:allowBackup};
}
export function validateHosted(cfg:ModelConfig):void {
  const m=profile(cfg.modelId);
  if(cfg.providerId!==m.provider || cfg.baseURL!==hostedURL(m.provider) || cfg.credential!=='') {
    throw new Error('模型与托管站点不匹配。请重新选择托管模型。');
  }
}
export function hostedMeta(endpoint:string,id:string):RemoteModelMeta | undefined {
  const m=managed.find((v:ManagedModel)=>v.id===id && hostedURL(v.provider)===endpoint);
  if(!m){return undefined;}
  return {id:id,name:m.name,max_output_tokens:m.maxTokens,context_window:m.provider==='deepseek_hosted'?1048576:undefined,input_modalities:m.vision?['text','image']:['text'],
    effort:{supported_levels:m.levels.slice(),default_level:m.effort}};
}
export function hasImages(messages:Message[]):boolean {
  for(const m of messages) {
    if(Array.isArray(m.content)) {for(const p of m.content){if(p.type==='image_url'){return true;}}}
  }
  return false;
}
export function assertHostedInput(provider:string,url:string,credential:string,body:string,method:string):void {
  const quota=method==='GET';
  if(!isHosted(provider) || credential!=='' || (method!=='GET' && method!=='POST') ||
    url!==(quota?SITE+QUOTA_PATH:hostedURL(provider)+'/chat/completions')) {
    throw new Error('仅允许向问矩站点的指定接口发送托管请求。');
  }
  if(quota){
    if(body.length) {throw new Error('查询额度时不能提交对话。');}
    return;
  }
  const content=JSON.parse(body) as HostedBody;
  if(!content || profile(content.model).provider!==provider || !Array.isArray(content.messages) || !content.messages.length) {
    throw new Error('托管请求的模型或消息格式无效。');
  }
  if(!profile(content.model).vision && hasImages(content.messages)){
    throw new Error('该模型只接收文字。请选择 GLM 或 DeepSeek V4.1 Flash 再发送图片。');
  }
}
interface HostedBody {model:string;messages:Message[];}
export interface DayQuota {
  day:string; scope?:string; limitMicros:number; remainingMicros:number; siteExhausted:boolean;
  resetAt?:number; lifetimeExhausted?:boolean;
}
export function readQuota(raw:string):DayQuota {
  const q=JSON.parse(raw) as DayQuota;
  if(!q || typeof q.day!=='string' || !/^\d{4}-\d\d-\d\d$/.test(q.day) ||
    !Number.isSafeInteger(q.limitMicros) || !Number.isSafeInteger(q.remainingMicros) ||
    q.limitMicros<0 || q.remainingMicros<0 || q.remainingMicros>q.limitMicros ||
    typeof q.siteExhausted!=='boolean' || (q.scope!==undefined && q.scope!=='site') ||
    (q.scope!=='site' && (!Number.isSafeInteger(q.resetAt)|| (q.resetAt??0)<=0))) {
    throw new Error('问矩返回的额度格式异常。');
  }
  return {day:q.day,scope:q.scope,limitMicros:q.limitMicros,remainingMicros:q.remainingMicros,
    siteExhausted:q.siteExhausted,resetAt:q.resetAt,lifetimeExhausted:q.lifetimeExhausted===true};
}
export function describeQuota(q:DayQuota):string {
  const mode=q.scope==='site'?'全站':'此应用';
  const remaining=q.remainingMicros===0?'0':q.remainingMicros<1000?'不足 0.001':String(Math.floor(q.remainingMicros/1000)/1000);
  const note=q.lifetimeExhausted?'站点总额度已用完。':q.siteExhausted?'全站今日额度已用完。':'每日北京时间零点更新。';
  return q.day+'  ·  '+mode+'今日剩余 '+remaining+' 元，共 '+String(q.limitMicros/1000000)+' 元。'+note;
}
export function quotaFailure(q:DayQuota):string {
  if(q.lifetimeExhausted){return 'SITE_TOTAL_LIMIT';}
  if(q.siteExhausted){return 'SITE_DAILY_LIMIT';}
  return q.remainingMicros<=0?'BROWSER_DAILY_LIMIT':'';
}
export function hostedMessage(code:string):string {
  let reason='';
  switch(code){
    case 'BROWSER_DAILY_LIMIT':reason='本次请求所需额度超过本应用今日可用额度';break;
    case 'SITE_DAILY_LIMIT':reason='问矩今日全站剩余额度不足';break;
    case 'SITE_TOTAL_LIMIT':reason='站点总额度已用完，请联系管理员';break;
    case 'BROWSER_SESSION_REQUIRED':reason='匿名会话已过期，请刷新额度后重试';break;
    case 'BROWSER_RATE_LIMIT':case 'NETWORK_BUSY':case 'SITE_BUSY':reason='请求过于频繁，请稍后重试';break;
    case 'NETWORK_DAILY_LIMIT':reason='此网络今日请求已达上限';break;
    case 'QUOTA_UNAVAILABLE':reason='暂时无法核对托管额度';break;
    case 'PAYLOAD_TOO_LARGE':reason='内容过大，请减少附图或缩短上下文';break;
    case 'TEXT_ONLY':reason='当前模型只接收文字，请换用 GLM 或 DeepSeek V4.1 Flash';break;
    case 'ORIGIN_FORBIDDEN':reason='站点拒绝了此次连接来源';break;
    case 'INVALID_MESSAGES':reason='消息或图片格式不受支持';break;
    case 'INVALID_TOOLS':reason='模型不接受此次工具配置';break;
  }
  if(!reason && /_NOT_CONFIGURED$/.test(code)){reason='站点尚未配置这家模型服务';}
  if(!reason && /_UPSTREAM_ERROR$/.test(code)){reason='托管服务商拒绝了本次请求';}
  if(!reason && /_TIMEOUT$/.test(code)){reason='上游模型响应超时';}
  return reason?reason+'（'+code+'）':code;
}

export interface AnonymousVault { readSession():string; writeSession(cookie:string):void; }
export function sessionCookie(text:string):string {
  const hit=/(?:^|[;,\s])__Host-wenju-browser=([a-zA-Z0-9_-]{32}\.[a-zA-Z0-9_-]{43})(?=$|[;,\s])/.exec(text);
  return hit?HOSTED_COOKIE+'='+hit[1]:'';
}
export interface UnitRates { input:number; output:number; }
export interface UsageData {prompt_tokens?:number;completion_tokens?:number;}
export interface UsageLine {model:string;input:number;output:number;costMicros?:number;}
export function unitRates(raw:string):UnitRates | undefined {
  if(!/^\d+(?:\.\d)?\s*,\s*\d+(?:\.\d)?$/.test(raw.trim())) {return undefined;}
  const values=raw.split(',').map((v:string)=>Number(v.trim()));
  if(values.some((v:number)=>!Number.isFinite(v) || v<0 || v>100000)) {return undefined;}
  return {input:values[0],output:values[1]};
}
export function usageLine(model:string,u:UsageData,r?:UnitRates):UsageLine | undefined {
  const a=u.prompt_tokens,b=u.completion_tokens;
  if(a===undefined||b===undefined||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<0){return undefined;}
  let energy:number|undefined=undefined;
  if(r) {
    const tenths=a*Math.round(r.input*10)+b*Math.round(r.output*10);
    if(Number.isSafeInteger(tenths)){energy=Math.ceil(tenths/10);}
  }
  return {model:model,input:a,output:b,costMicros:energy};
}
export function usageSummary(rows:UsageLine[]):string {
  if(!rows.length){return '';}
  let a=0,b=0,mu=0,priced=true;
  for(const row of rows){a+=row.input;b+=row.output;if(row.costMicros===undefined){priced=false;}else{mu+=row.costMicros;}}
  return '网关报告 '+rows.length+' 次用量  ·  输入 '+a+' / 输出 '+b+' Token'+(priced?'  ·  约 '+(mu/1000000).toFixed(6)+' 元':'');
}
