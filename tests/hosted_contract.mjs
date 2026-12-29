// Route the production Harmony transport through the real local TeachAgent gateway.
// Its upstream is always an in-process fixture. No HTTPS model endpoint is contacted.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire,stripTypeScriptTypes} from 'node:module';
import {resolve} from 'node:path';
import {once} from 'node:events';
import {deepSeekTurn,WebResults} from '../entry/src/main/ets/model/DeepSeek.ts';
import {PhotoTranscription} from '../entry/src/main/ets/model/ProblemIntake.ts';
import * as hosted from '../entry/src/main/ets/model/Hosted.ts';
import {BackendRegistry,ModelCatalog,UnifiedModelClient} from '../entry/src/main/ets/service/BackendRegistry.ts';
const {SITE,QUOTA_PATH,hostedURL,hostedConfig,managed,sessionCookie,unitRates,readQuota}=hosted;
const root=resolve(process.argv[2]||'C:/Alpaca/teachagent');
const require=createRequire(import.meta.url);
const original=require(resolve(root,'js/models/ModelCatalog.js')).ModelCatalog;
let routes=0;
for(const provider of ['deepseek_hosted','deepseek_official','glm_hosted']){
  for(const model of ['deepseek-v4-pro','deepseek-flash'])for(const text of ['请严格证明','继续','一句话简答','解释图片','逐步写出讲义']){
    for(const web of ['off','read','search'])for(const effort of ['low','high','max'])for(const image of [false,true])for(const smart of [false,true]){
      const previousModel='deepseek-v4-pro';
      const args={provider,model,text,web,effort,image,smart,previousModel};
      const call=()=>deepSeekTurn(provider,model,text,image,smart,web,effort,previousModel);
      let spec;
      try {spec=original.deepseekTurn(args)} catch {assert.throws(call);routes++;continue;}
      assert.deepEqual(call(),spec);routes++;
    }
  }
}
console.log('PASS compared '+routes+' DeepSeek routing cases with the local web catalog');
const {createGateway}=require(resolve(root,'server/src/qwen-gateway.js'));
const {createBudget}=require(resolve(root,'server/src/qwen-budget.js'));
for(const n of ['DASHSCOPE_API_KEY','TEACHAGENT_DEEPSEEK_KEY','BIGMODEL_API_KEY'])process.env[n]='local-fixture-only';
const slot={value:'',writes:0};
class DeviceSecrets{
  readSession(){return slot.value}
  writeSession(v){assert.ok(sessionCookie(v)===v);slot.value=v;slot.writes++}
}
function production(name,env,bindings){
  const text=readFileSync(new URL('../entry/src/main/ets/model/'+name+'.ets',import.meta.url),'utf8')
    .replace(/^import .*;$/gm,'').replace(/^export type \{[^\n]+ from [^\n]+;$/gm,'').replace(/^export /gm,'');
  return Function(...Object.keys(env),stripTypeScriptTypes(text)+'\nreturn {'+bindings+'}')( ...Object.values(env));
}
const nativeUtil={TextDecoder:{create:()=>{const d=new TextDecoder();return {decodeToString:(...args)=>d.decode(...args)}}}};
let origin='',siteOnly=false,clientCalls=[],upstreamCalls=[],replies=[],errors=[],closing=0;
function check(value,why){if(!value){errors.push(why);throw new Error(why)}}
async function local(address,opts,stop){
  const u=new URL(address),hdr=new Headers(opts.header);
  check(u.origin===SITE && !u.search && !u.hash,'only a validated gateway origin');
  check(!hdr.has('authorization') && hdr.get('origin')===SITE,'credential-free same-origin headers');
  check(!JSON.stringify(opts).includes('wenju-native-team') && !JSON.stringify(opts).includes('local-fixture-only'),'no credential in native request');
  check(opts.maxRedirects===0&&opts.usingCache===false,'no redirect or response cache');
  if(opts.method==='GET'){
    check(u.pathname===QUOTA_PATH && hdr.get('x-wenju-quota')==='1' && !opts.extraData,'empty quota GET');
  }else{
    check(opts.method==='POST','POST required');
    const body=JSON.parse(opts.extraData);
    check(u.pathname===new URL(hostedURL(hosted.profile(body.model).provider)).pathname+'/chat/completions','model route');
    check(siteOnly?!hdr.has('cookie'):!!slot.value && hdr.get('cookie')===slot.value,'conditional session');
  }
  clientCalls.push([opts.method,u.pathname,!!hdr.get('cookie')]);
  if(siteOnly){hdr.set('x-real-ip','127.0.0.1')}
  check(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin),'loopback only');
  return await fetch(origin+u.pathname,{method:opts.method,headers:hdr,body:opts.extraData,signal:stop.signal,redirect:'error'});
}
function fakeHTTP(){
  const stop=new AbortController(),listeners={};
  return {
    on:(k,cb)=>listeners[k]=cb,
    async request(address,opts){
      const r=await local(address,opts,stop);
      return {responseCode:r.status,result:await r.text(),header:{'Set-Cookie':r.headers.getSetCookie()},cookies:''};
    },
    async requestInStream(address,opts){
      const r=await local(address,opts,stop);
      listeners.headersReceive(Object.fromEntries(r.headers));
      const data=new Uint8Array(await r.arrayBuffer());
      // A byte boundary can bisect Chinese text, a JSON escape or an SSE terminator.
      for(let i=0;i<data.length;i++)listeners.dataReceive(data.slice(i,i+1).buffer);
      listeners.dataEnd();
      return r.status;
    },
    destroy(){closing++;stop.abort()}
  }
}
const http={createHttp:fakeHTTP,RequestMethod:{GET:'GET',POST:'POST'},HttpDataType:{STRING:1}};
const access=production('HostedAccess',{...hosted,http,DeviceSecrets},'HostedAccess,responseHeader,gatewayHeaders');
const {ModelTransport}=production('Transport',{...hosted,...access,http,util:nativeUtil,url:{URL:{parseURL:v=>new URL(v)}},
  TEAM_KEY:'local-fixture-only'},'ModelTransport');
const usage={prompt_tokens:11,completion_tokens:7,total_tokens:18};
function frames(parts,finish='stop',done=true){
  const objects=parts.map(delta=>({choices:[{delta}]}));
  objects.push({choices:[{delta:{},finish_reason:finish}],usage});
  return objects.map(o=>'data: '+JSON.stringify(o)+'\r\n\r\n').join('')+(done?'data: [DONE]\r\n\r\n':'');
}
const say=(s='可看到平面。')=>new Response(frames([{reasoning_content:'逐步观察。'},{content:s}]));
const fail=status=>new Response('provider rejection',{status});
function tool(name,args){
  const a=JSON.stringify(args);
  return new Response(frames([{reasoning_content:'先调用工具。'},
    {tool_calls:[{id:'call_',index:0,type:'function',function:{name:name.slice(0,4),arguments:a.slice(0,6)}}]},
    {tool_calls:[{id:'018',index:0,function:{name:name.slice(4),arguments:a.slice(6)}}]}],'tool_calls'));
}
async function upstream(address,opts){
  check(opts.redirect==='error' && opts.method==='POST' && opts.headers.authorization==='Bearer local-fixture-only','fixture upstream only');
  const body=JSON.parse(opts.body);
  const expected={'qwen_hosted':'dashscope.aliyuncs.com','glm_hosted':'open.bigmodel.cn','deepseek_hosted':'api.deepseek.com'};
  check(new URL(address).hostname===expected[hosted.profile(body.model).provider],'provider address');
  upstreamCalls.push(body);
  const item=replies.shift();
  check(item,'unexpected upstream call');
  return typeof item==='function'?await item(opts.signal):item;
}
const question=[{role:'user',content:'我想观察一下方向。'}];
const picture=[{role:'user',content:[{type:'text',text:'观察图片'},{type:'image_url',image_url:{url:'data:image/png;base64,AAAA'}}]}];
const storage={values:new Map(),setItem(k,v){this.values.set(k,v)},getItem(k){return this.values.get(k)??null}};
async function withGateway(options,run){
  siteOnly=options.mode==='site';
  const budget=createBudget(':memory:',options);
  const gateway=createGateway({origin:SITE,budget,fetch:upstream});
  gateway.listen(0,'127.0.0.1');await once(gateway,'listening');
  origin='http://127.0.0.1:'+gateway.address().port;
  const transport=new ModelTransport();
  const app=new BackendRegistry(transport,storage,true,true);
  const client=app.context.client;
  try{
    await run({app,client,transport,budget});
    assert.equal(replies.length,0);assert.deepEqual(errors,[]);
  }finally{
    transport.close();
    const ended=once(gateway,'close');
    gateway.close();gateway.closeAllConnections();
    await ended;budget.close();origin='';
  }
}
assert.deepEqual(managed.map(m=>m.id),['qwen4-max','glm-5.3-flash','glm-5.4','deepseek-flash','deepseek-v4-pro']);
for(const m of managed){
  const c=hostedConfig(m.id);
  assert.equal(ModelCatalog.supportsVision(c),m.vision);
  assert.ok(ModelCatalog.modelSupportsTools(c.modelId,c.providerId,c.baseURL));
  assert.equal(c.credential,'');assert.equal(c.allowBackup,false);
  assert.deepEqual(ModelCatalog.effortLevels(c.baseURL,m.id),m.levels);
  assert.throws(()=>hosted.validateHosted({...c,baseURL:c.baseURL+'/wrong'}));
  assert.throws(()=>hosted.validateHosted({...c,credential:'not-valid'}));
}
const fakeMark='__Host-wenju-browser='+'a'.repeat(32)+'.'+'b'.repeat(43);
assert.equal(sessionCookie('x=y; '+fakeMark+'; Path=/; Secure'),fakeMark);
assert.equal(sessionCookie(fakeMark+'x'),'');
assert.equal(sessionCookie('other'+fakeMark),'');
assert.equal(unitRates('1,NaN'),undefined);
assert.equal(unitRates('1,1e3'),undefined);
assert.deepEqual(unitRates('0.8,2.8'),{input:.8,output:2.8});
assert.equal(hosted.usageLine('glm-5.3-flash',usage,unitRates('0.8,2.8')).costMicros,29);
assert.throws(()=>readQuota('{}'));
assert.throws(()=>hosted.assertHostedInput('qwen_hosted',SITE+'/api/qwen/v1/chat/completions','','{"model":"glm-5.4","messages":[]}','POST'));
assert.throws(()=>hosted.assertHostedInput('qwen_hosted',SITE+QUOTA_PATH,'','{}','GET'));
assert.throws(()=>hosted.assertHostedInput('glm_hosted',SITE+QUOTA_PATH+'?x=1','','','GET'));
console.log('PASS five hosted profiles, supported effort, vision, authorization, routes, prices and malformed inputs');
await withGateway({perMinute:120},async({client,app})=>{
  const [before,again]=await Promise.all([client.quota(),client.quota()]);
  assert.deepEqual(again,before);
  assert.ok(before.remainingMicros>0);assert.equal(clientCalls.length,1);
  assert.equal(slot.writes,1);assert.ok(slot.value.length>70);
  const persisted=new ModelTransport();
  assert.deepEqual(await new UnifiedModelClient(persisted).quota(),before);
  persisted.close();
  assert.equal(clientCalls.at(-1)[2],true);
  assert.equal(slot.writes,1);
  assert.ok(!JSON.stringify([...storage.values]).includes(slot.value));
  let charged=0;
  const rates=[[10,30],[.8,2.8],[8,28],[2,8],[9,27]];
  for(const [j,m] of managed.entries()){
    const requested=m.levels.at(-1);
    client.saveConfig(hostedConfig(m.id,requested));
    let receipt='',parts=[];
    const start=upstreamCalls.length;
    const name=app.mcp.listTools()[4].name;
    const args={matrix_a:[[1,0],[0,2]],vector_b:[2,6]};
    const echoed=j===0?slot.value.split('=')[1]:'';
    replies.push(tool(name,args),say('比较两个方向。'+echoed));
    const answer=await app.engine.run({
      requestId:'hosted-'+j,query:'用工具检验方向。',forceBypassGate:true,
      matrix:[1,0,0,1],activeArtifactSummary:'【空间降维 · 保留方向 2】',onUsage:s=>receipt=s,
      onDelta:(k,v)=>parts.push([k,v]),reasoningEffort:requested,
      images:m.vision?['data:image/png;base64,AAAA']:[]
    });
    assert.equal(answer.content,'比较两个方向。'+(echoed?'[凭据已隐藏]':''));assert.equal(answer.mode,'model');
    if(echoed){assert.ok(!parts.map(p=>p[1]).join('').includes(echoed));}
    assert.ok(parts.some(([k,s])=>k==='content'&&s.length));
    assert.ok(parts.some(([k,s])=>k==='reasoning'&&s.length));
    const [first,next]=upstreamCalls.slice(start);
    assert.equal(upstreamCalls.length,start+2);assert.equal(first.model,m.id);assert.equal(next.model,m.id);
    assert.match(first.messages[0].content,/空间降维/);
    assert.equal(first.max_tokens,m.maxTokens);
    assert.equal(hosted.hasImages(first.messages),m.vision);
    assert.ok(first.tools.some(t=>t.function.name===name));
    const last=next.messages.at(-1),assistant=next.messages.at(-2);
    assert.equal(last.tool_call_id,'call_018');assert.equal(last.name,name);
    assert.deepEqual(JSON.parse(last.content).particularSolution,[2,3]);
    assert.deepEqual(JSON.parse(assistant.tool_calls[0].function.arguments),args);
    if(m.provider==='glm_hosted'){
      assert.deepEqual(first.thinking,{type:'enabled',clear_thinking:false});assert.equal(first.reasoning_effort,'max');
      assert.equal(first.tool_stream,true);assert.equal(first.temperature,undefined);
      assert.deepEqual(first.stream_options,{chunk_include_usage:false});
      assert.equal(assistant.reasoning_content,'先调用工具。');
    }else if(m.provider==='qwen_hosted'){
      assert.equal(first.enable_thinking,true);assert.equal(assistant.reasoning_content,undefined);
    }else{
      assert.equal(first.thinking.type,'enabled');assert.equal(first.reasoning_effort,'max');
      assert.equal(assistant.reasoning_content,'先调用工具。');
    }
    const [a,b]=rates[j],cost=2*Math.ceil((Math.round(a*10)*11+Math.round(b*10)*7)/10);
    charged+=cost;
    assert.match(receipt,/2 次用量.*22.*14/);
    assert.ok(receipt.includes((cost/1e6).toFixed(6)),receipt);
  }
  const after=await client.quota();
  assert.equal(before.remainingMicros-after.remainingMicros,charged);
  console.log('PASS real local gateway, one shared quota handshake, session reload, all five models, 10 streams, byte splits, images, two-turn tool and accounting');
  const boardStart=upstreamCalls.length;
  const observed=[];
  app.context.canvas={experimentCommand(args){
    observed.push(args);
    return {status:'success',detail:'画板已读取',experiment:'map',artifactId:'lab-map',sceneRevision:7,result:{rank:1}};
  }};
  replies.push(tool('math_experiment',{action:'read'}),say('当前画板的秩为 1。'));
  const seen=await app.engine.run({requestId:'hosted-lab',query:'请读取当前画板。',matrix:[1,0,0,1],forceBypassGate:true,accessLevel:'readonly'});
  assert.deepEqual(observed,[{action:'read'}]);assert.equal(seen.content,'当前画板的秩为 1。');
  assert.equal(upstreamCalls.length,boardStart+2);
  assert.equal(JSON.parse(upstreamCalls.at(-1).messages.at(-1).content).sceneRevision,7);
  app.context.canvas=undefined;
  console.log('PASS real local gateway, streamed math_experiment with a read-only canvas and revision receipt');
  const tools=[app.mcp.listTools()[4]],name=tools[0].name;
  const misses=clientCalls.length;
  await assert.rejects(client.streamChat(picture),/只接收文字/);
  assert.equal(clientCalls.length,misses);
  client.saveConfig(hostedConfig());
  replies.push(say());
  await client.streamChat(question,tools,'force',undefined,{},'qwen4-max',name);
  assert.equal(upstreamCalls.at(-1).enable_thinking,false);
  assert.equal(upstreamCalls.at(-1).tool_choice.function.name,name);
  const nonstream=text=>new Response(JSON.stringify({choices:[{message:{content:text}}],usage}));
  replies.push(nonstream('翻译完成'));
  assert.equal(await client.translate('ok','中文'),'翻译完成');
  assert.equal(upstreamCalls.at(-1).model,'qwen4-max');assert.equal(upstreamCalls.at(-1).enable_thinking,false);
  client.saveConfig(hostedConfig('glm-5.4'));
  replies.push(say());
  await client.streamChat(question,tools,'auto',undefined,{},'glm-5.4',name);
  assert.equal(upstreamCalls.at(-1).tool_choice,undefined);
  replies.push(nonstream('图中文字'));
  assert.equal(await client.ocrImage('data:image/png;base64,AAAA'),'图中文字');
  assert.equal(upstreamCalls.at(-1).model,'glm-5.4');
  const photoStart=upstreamCalls.length;
  replies.push(nonstream('A=[[1,-1/2],[1,2]] b=[1,3]'));
  const capture=new PhotoTranscription();
  const cells=await capture.read(client,'data:image/png;base64,AAAA','GLM-5.4');
  assert.deepEqual(cells,['1','-1/2','1','1','2','3']);
  assert.equal(upstreamCalls.length,photoStart+1);
  const wire=upstreamCalls.at(-1);
  assert.equal(wire.model,'glm-5.4');
  assert.equal(wire.messages.length,1);
  assert.equal(wire.messages[0].content[1].image_url.url,'data:image/png;base64,AAAA');
  assert.equal(wire.tools,undefined);
  console.log('PASS one opt-in transcription via local gateway, one image and no history or tools');
  await assert.rejects(client.generateImage('symbolic'),/硅基流动/);
  client.saveConfig(hostedConfig('deepseek-flash','none'));
  replies.push(say());await client.streamChat(picture);
  assert.equal(upstreamCalls.at(-1).thinking.type,'disabled');
  console.log('PASS non-streaming OCR, translation, vision gate, Qwen forced tool, GLM automatic selection, DeepSeek effort off');
  client.saveConfig(hostedConfig());
  let start=upstreamCalls.length;
  replies.push(fail(401));client.beginTurn('no');
  await assert.rejects(client.streamChat(question,[],'no'),/401.*QWEN_UPSTREAM_ERROR/);
  assert.equal(client.endTurn('no'),'');assert.equal(upstreamCalls.length,start+1);
  client.saveConfig(hostedConfig('qwen4-max','high',true));
  replies.push(fail(401),tool(name,{matrix_a:[[1,0],[0,2]],vector_b:[2,6]}),say('重试后得到结果。'));
  const emitted=[];let summary='';
  start=upstreamCalls.length;
  const res=await app.engine.run({requestId:'with',query:'请验证矩阵的性质。',onDelta:(k,v)=>emitted.push([k,v]),onUsage:t=>summary=t});
  assert.equal(res.content,'重试后得到结果。');
  assert.deepEqual(emitted.filter(([k])=>k==='provider'),[['provider','GLM-5.3-Flash']]);
  assert.match(summary,/GLM-5.3-Flash.*2 次用量/);
  assert.deepEqual(upstreamCalls.slice(start).map(x=>x.model),['qwen4-max','glm-5.3-flash','glm-5.3-flash']);
  assert.equal(upstreamCalls.at(-1).messages.at(-2).reasoning_content,'先调用工具。');
  assert.equal(client.config.modelId,'qwen4-max');
  start=upstreamCalls.length;
  replies.push(fail(401),fail(402));client.beginTurn('twice');
  await assert.rejects(client.streamChat(question,[],'twice'),/HTTP 402/);
  client.endTurn('twice');assert.equal(upstreamCalls.length,start+2);
  replies.push(fail(401));client.beginTurn('chain');
  await assert.rejects(client.streamChat([...question,{role:'tool',tool_call_id:'earlier',content:'{}'}],[],'chain'),/HTTP 401/);
  client.endTurn('chain');assert.equal(upstreamCalls.length,start+3);
  replies.push(new Response(frames([{content:'未完'}],'stop',false)));client.beginTurn('incomplete');
  await assert.rejects(client.streamChat(question,[],'incomplete'),/缺少 \[DONE\]/);
  client.endTurn('incomplete');assert.equal(upstreamCalls.length,start+4);
  const oversized=[{role:'user',content:'x'.repeat(270000)}];
  await assert.rejects(client.streamChat(oversized),/413.*PAYLOAD_TOO_LARGE/);
  assert.equal(upstreamCalls.length,start+4);
  console.log('PASS 401, 402, 413, no silent retry, explicit one-time fallback, pinned follow-up, partial stream and tool chain protection');
  let entered;
  const started=new Promise(r=>entered=r);
  replies.push(signal=>new Promise((resolve,reject)=>{
    entered();
    signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});
  }));
  const pending=client.streamChat(question,[],'stop');
  await started;client.abort('stop');
  await assert.rejects(pending,/取消/);
  await new Promise(r=>setTimeout(r,65));
  assert.ok(closing>1);
  console.log('PASS streaming cancellation reaches the native transport without a second request');
});
await withGateway({perMinute:90},async({client,app})=>{
  client.saveConfig(hostedConfig('deepseek-v4-pro','max',true));
  const page={title:'矩阵[图]\n来源',url:'https://example.test/math?q=x(3)'};
  const webCall={id:'w-3',type:'deepseek_read_url',status:'completed',page};
  const bad={type:'url_citation',url_citation:{url:'javascript:bad',title:'wrong'}};
  const citation={type:'url_citation',url_citation:page};
  const events=[{choices:[{server_tool_event:{type:'call_completed',step:1,call:webCall}}]},
    {choices:[{delta:{content:'从页面可见…',annotations:[bad,citation,citation],server_tool_calls:[{index:1,calls:[webCall]}]}}]},
    {choices:[{finish_reason:'stop',delta:{}}],usage}];
  replies.push(new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')+'data: [DONE]\n\n'));
  let attempts=0;
  const input={requestId:'read',query:'请阅读 https://example.test/math',modelId:'deepseek-flash',
    webMode:'read',outputLimit:65536,forceBypassGate:true,
    history:[{role:'user',content:'do-not-send-prior-files'}],activeArtifactSummary:'private-experiment',
    onArtifact:()=>attempts++,onTool:()=>attempts++,onDelta:()=>attempts++};
  const answer=await app.engine.run(input);
  assert.match(answer.content,/从页面可见/);assert.match(answer.content,/### 网页来源/);
  assert.match(answer.content,/https:\/\/example\.test\/math\?q=x%283%29/);
  assert.equal(answer.content.includes('javascript:'),false);
  assert.match(answer.banner,/1 个来源/);assert.equal(attempts,0);
  const sent=upstreamCalls.at(-1);
  assert.deepEqual(sent.tools,[{type:'deepseek_read_url'}]);
  assert.equal(sent.messages.length,2);assert.ok(!/do-not-send|private-experiment/.test(JSON.stringify(sent)));
  assert.equal(sent.max_tokens,65536);assert.equal(sent.model,'deepseek-flash');
  assert.ok(answer.messages.some(m=>m.content==='do-not-send-prior-files'));
  replies.push(say('未经证实的页面数据'));
  const empty=await app.engine.run({...input,requestId:'empty'});
  assert.doesNotMatch(empty.content,/未经证实/);assert.match(empty.content,/未收到成功/);
  for(const [index,testCall] of [{...webCall,status:'failed'},{...webCall,type:'deepseek_web_search'}].entries()){
    const event={choices:[{delta:{content:'无法确认的内容',annotations:[citation],server_tool_calls:[{index:1,calls:[testCall]}]}}]};
    replies.push(new Response('data: '+JSON.stringify(event)+'\n\ndata: [DONE]\n\n'));
    const answer=await app.engine.run({...input,requestId:'no-reading-'+index});
    assert.doesNotMatch(answer.content,/无法确认的内容/);assert.match(answer.content,/未收到成功/);
    assert.match(answer.banner,/未收到可确认/);
  }
  replies.push(tool('manage_workspace_file',{action:'write',filepath:'evidence.md',content:'unexpected'}));
  await assert.rejects(app.engine.run({...input,requestId:'attempt'}),/未执行本地/);assert.equal(attempts,0);
  assert.throws(()=>app.context.files.read('evidence.md'));
  const calls=upstreamCalls.length;
  await assert.rejects(app.engine.run({...input,requestId:'bad-link',query:'这次没有链接'}),/链接/);
  assert.equal(upstreamCalls.length,calls);
  replies.push(fail(401));
  await assert.rejects(app.engine.run({...input,webMode:'search',requestId:'search',outputLimit:8192}),/HTTP 401/);
  assert.deepEqual(upstreamCalls.at(-1).tools,[{type:'deepseek_web_search'}]);
  assert.equal(upstreamCalls.at(-1).max_tokens,8192);
  assert.equal(upstreamCalls.length,calls+1);
  const trace=new WebResults();
  trace.collect({type:'call_completed',call:{...webCall,status:'failed'}},[{calls:[webCall]}],[citation,bad]);
  assert.deepEqual(trace.result(),{completed:1,failed:0,reads:1,searches:0,sources:[{title:'矩阵 图  来源',url:page.url}]});
  console.log('PASS isolated search/read, source deduplication, no prior files, no unverified answer, no local writes or alternate retry');
  client.saveConfig(hostedConfig('glm-5.4','high',true));
  replies.push(new Response(frames([],'network_error')),say('改用备用服务'));
  const switched=await app.engine.run({requestId:'network',query:'请观察方向。'});
  assert.equal(switched.content,'改用备用服务');
  assert.equal(upstreamCalls.at(-1).model,'deepseek-flash');
  for (const reason of ['sensitive','content_filter','model_context_window_exceeded','network_error']){
    const start=upstreamCalls.length;
    replies.push(new Response(frames([{content:'已开始传输'}],reason)));
    await assert.rejects(app.engine.run({requestId:'reason-'+reason,query:'请观察方向。'}),new RegExp(reason));
    assert.equal(upstreamCalls.length,start+1);
  }
  replies.push(new Response(JSON.stringify({error:{code:'SITE_DAILY_LIMIT'}})));
  await assert.rejects(client.streamChat(question),/SITE_DAILY_LIMIT/);
  console.log('PASS explicit GLM network interrupts, evidence after partial output, blocked finish reasons, JSON error instead of SSE');
});
await withGateway({perMinute:1},async({client})=>{
  client.saveConfig(hostedConfig('qwen4-max',undefined,true));
  replies.push(say());await client.streamChat(question);
  const before=upstreamCalls.length;
  client.beginTurn('rate');await assert.rejects(client.streamChat(question,[],'rate'),/429.*BROWSER_RATE_LIMIT/);
  assert.equal(client.endTurn('rate'),'');assert.equal(upstreamCalls.length,before);
});
await withGateway({mode:'site'},async({client})=>{
  const snapshot=await client.quota();assert.equal(snapshot.scope,'site');
  replies.push(say());await client.streamChat(question);
  assert.equal(clientCalls.at(-1)[2],false);
});
console.log('PASS 429 admission refusal without provider retry and alternate site-wide quota mode');
