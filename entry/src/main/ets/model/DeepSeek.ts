// Keep provider-side search separate from local tools, files and the experiment board.
export function deepSeekPair(provider:string,id:string):boolean {
  return (provider==='deepseek_official'||provider==='deepseek_hosted') &&
    (id==='deepseek-flash'||id==='deepseek-v4-pro');
}
export interface DeepRoute {model:string;web:string;maxTokens?:number;}
export function deepSeekTurn(provider:string,id:string,text:string,image:boolean,smart:boolean,
  web:string,effort:string,prior:string):DeepRoute {
  if(!deepSeekPair(provider,id)) {return {model:id,web:'off'};}
  const mode=web==='read'||web==='search'?web:'off';
  const proof=/(?:严格|完整|详细|分步|推导|证明|证毕|定理|证明题|论证|prove\b|proof\b|derivation\b)/i.test(text);
  const long=proof || effort==='max' || /长文|长篇|教案|课件|讲义|逐步|全文|详细解答/.test(text);
  const short=/简答|简要|一句话|只给(?:答案|结论)|简短|一句话回答|briefly/i.test(text);
  let model=id;
  if(smart) {
    model=proof||effort==='max'?'deepseek-v4-pro':'deepseek-flash';
    if(/^(?:继续|续写|接着写|继续回答)[。！!]*$/.test(text.trim()) && deepSeekPair(provider,prior)){model=prior;}
    if(image||mode!=='off'){model='deepseek-flash';}
  }
  if(mode!=='off' && model!=='deepseek-flash'){throw new Error('联网需要 DeepSeek V4.1 Flash。请切换到 Flash 或启用智能选择。');}
  if(image && model!=='deepseek-flash'){throw new Error('此模型只接受文字。请切换到 Flash 或启用智能选择后再发送图片。');}
  return {model:model,web:mode,maxTokens:long?65536:short?8192:32768};
}
export function browseLabel(mode:string):string {
  return mode==='search'?'联网搜索':mode==='read'?'阅读链接':'不联网';
}
export interface WebSource {url:string;title?:string;}
export interface WebCall {type:string;id?:string;index?:number;status?:string;page?:WebSource;}
export interface WebStep {index?:number;calls?:WebCall[];}
export interface WebEvent {type?:string;step?:number;call?:WebCall;}
export interface WebAnnotation {type:string;url_citation?:WebSource;}
export interface Evidence {completed:number;failed:number;sources:WebSource[];reads:number;searches:number;}
export function evidenceMatches(mode:string,result?:Evidence):boolean {
  if(!result){return false;}
  if(mode==='read'){return result.reads>0;}
  return mode==='search' && (result.searches>0 || (result.failed===0 && result.sources.length>0));
}
export class WebResults {
  private events:Map<string,WebCall>=new Map();
  private items:WebSource[]=[];
  private addPage(source?:WebSource):void {
    if(!source || typeof source.url!=='string' || this.items.length>=20 || source.url.length>2048){return;}
    const link=source.url.trim();
    const host=/^https?:\/\/([a-z0-9.-]+(?::[0-9]{1,5})?)(?:[/?#][^\s<>"\\]*)?$/i.exec(link);
    if(!host || /[\x00-\x20\x7f]/.test(link) || this.items.some((s:WebSource)=>s.url===link)){return;}
    const title=(typeof source.title==='string'?source.title:'').replace(/[\x00-\x1f\[\]\x60!$<>\\]/g,' ').trim().slice(0,180);
    this.items.push({url:link,title:title || host[1]});
  }
  private event(step:number,call?:WebCall):void {
    if(!call || (call.type!=='deepseek_web_search' && call.type!=='deepseek_read_url')){return;}
    const key=call.id || step+'/'+(call.index??0);
    if(typeof key!=='string' || key.length>200 || this.events.size>=128 && !this.events.has(key)){return;}
    if(call.status==='completed'||call.status==='failed'){this.events.set(key,call);}
  }
  collect(event?:WebEvent,steps?:WebStep[],annotations?:WebAnnotation[]):void {
    if(event?.type==='call_completed'){this.event(event.step??0,event.call);}
    if(Array.isArray(steps)){for(const step of steps){
      if(Array.isArray(step?.calls)){for(const call of step.calls){this.event(step.index??0,call);}}
    }}
    if(Array.isArray(annotations)){for(const a of annotations){
      if(a?.type==='url_citation'){this.addPage(a.url_citation);}
    }}
  }
  result():Evidence {
    let completed=0,failed=0,reads=0,searches=0;
    this.events.forEach((call:WebCall)=>{
      if(call.status==='completed'){
        completed++;
        if(call.type==='deepseek_read_url'){reads++;}else{searches++;}
        this.addPage(call.page);
      }
      else if(call.status==='failed'){failed++;}
    });
    return {completed:completed,failed:failed,sources:this.items.slice(),reads:reads,searches:searches};
  }
}
export function webAnswer(text:string,mode:string,result?:Evidence):string {
  if(!result || !evidenceMatches(mode,result)){
    return mode==='read'?'未收到成功读取网页的记录。请检查链接，或把正文粘贴到提问框。':
      '未收到检索记录或网页引用。可稍后再次选择联网搜索，或关闭联网后提问。';
  }
  const answer=text.replace(/!\[/g,'[').trim();
  const lines:string[]=[];
  for(let i=0;i<result.sources.length;i++){
    const item=result.sources[i];
    const safeURL=item.url.replace(/\(/g,'%28').replace(/\)/g,'%29');
    lines.push((i+1)+'. ['+item.title+']('+safeURL+')');
  }
  return (answer||'已取得网页资料，但模型没有返回回答。')+(lines.length?'\n\n### 网页来源\n'+lines.join('\n'):'');
}
