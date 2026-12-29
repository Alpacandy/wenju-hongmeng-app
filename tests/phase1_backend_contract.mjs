import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {BackendRegistry, ErrorCodes as E, ModelCatalog, UnifiedModelClient, CognitiveTracker,
  TrajectoryRecorder, ConversationCompactor, StudioFSM} from '../entry/src/main/ets/service/BackendRegistry.ts';
import {models,providers} from '../entry/src/main/ets/model/ModelCatalog.ts';
import {analyze,constructExperiment,product,solveSystem} from '../entry/src/main/ets/model/Matrix.ts';
import {concepts} from '../entry/src/main/ets/service/CognitiveTracker.ts';
import {studioStates} from '../entry/src/main/ets/service/StudioFSM.ts';

if (process.argv[2] && !existsSync(path.resolve(process.argv[2],'js/errorCodes.js')) &&
    existsSync(path.resolve(process.argv[2],'js/artifacts/VisualLabs.js'))) {
  console.log('Using current TeachAgent interface comparisons. Run without a path for the historical service fixtures.');
  await import('./mainline_contract.mjs');
  process.exit(0);
}
const require=createRequire(import.meta.url);
const ref=file=>require(path.resolve(process.argv[2] || 'C:/Alpaca/teachagent-b3','js',file));
const names='NullSpaceProbe Counterexample CanvasTweenDriver CanvasGraphicsDriver LinearSystemSolver PechdtScaffold KnowledgeNavigator CodeSandbox MultimodalOcr Translation ImageGeneration WorkspaceFile'.split(' ').map(n=>n+'Skill');
const codes=ref('errorCodes.js');
assert.deepEqual(E,codes);
assert.ok(Object.isFrozen(E));
const catalog=ref('models/ModelCatalog.js');
assert.deepEqual(models.map(m=>m.id),catalog.SILICONFLOW_FREE_MODELS.map(m=>m.id));
assert.equal(models.length,10);
assert.deepEqual(models.filter(m=>m.supportsTools).map(m=>m.id),['Qwen/Qwen2.5-7B-Instruct']);
for(const [i,m] of models.entries()) {
  const other=catalog.SILICONFLOW_FREE_MODELS[i];
  for(const key of ['shortName','category']) assert.equal(m[key],other[key]);
  assert.equal(m.chat,other.chat!==false);
  assert.equal(m.isReasoning,!!other.isReasoning);
  assert.equal(m.endpointType,other.endpointType || 'chat');
  assert.equal(ModelCatalog.modelSupportsTools(m.id),m.supportsTools);
}
assert.equal(providers.length,8);
for(const [i,p] of providers.slice(0,4).entries()) {
  const other=catalog.EXTERNAL_PROVIDER_PRESETS[i];
  const expectedModels=p.id==='deepseek_official'?['deepseek-flash','deepseek-v4-pro',...other.models]:other.models;
  assert.deepEqual([p.id,p.baseURL,p.models],[other.id,other.baseURL,expectedModels]);
  assert.equal(p.credential,i===0?'wenju-native-team':'');
}
assert.equal(ModelCatalog.modelSupportsTools('uncatalogued'),false);
assert.equal(ModelCatalog.modelSupportsTools('deepseek-flash','deepseek_official'),true);
assert.equal(ModelCatalog.modelSupportsTools('deepseek-v4-pro','deepseek_official'),true);
console.log('PASS',Object.keys(E).length,'canonical error codes, 10 legacy models and 4 legacy provider presets');

const web=ref('linearAlgebraEngine.js').LinearAlgebraMathEngine;
for(const m of [[0,0,0,0],[3,1,0,-1],[0,-1,1,0],[1,0,0,1],[1,1,-0.000001,1],[0,0,1,2]]) {
  const facts=analyze(m), oracle=web.analyzeMatrix2x2(...m);
  for(const key of ['trace','nullity','colBasis','isSingular']) assert.deepEqual(facts[key],oracle[key]);
  if (m[2]===-0.000001) {
    assert.deepEqual(facts.eigenvalues,[]);
    assert.ok(facts.latex.matrix.includes('-0.000001'));
    assert.ok(facts.latex.det.endsWith('1.000001'));
  } else {
    assert.deepEqual(facts.eigenvalues,oracle.eigenvalues);
    assert.equal(facts.latex.matrix,oracle.latex.matrix);
    assert.equal(facts.latex.det,oracle.latex.det);
  }
  assert.ok(facts.latex.rank.endsWith('= '+facts.rank));
  assert.match(facts.latex.nullspace,/\\operatorname\{Null\}/);
  assert.match(facts.latex.colspace,/\\operatorname\{Col\}/);
}
for(const m of [[1,2,3,4],[0,1,1,0],[3,0,0,2]]) {
  const r=constructExperiment(m,'AB_ZERO');
  assert.equal(r.code,E.INVERTIBLE_MATRIX_NO_KERNEL);
  const n=r.suggestedSingular;
  assert.equal(analyze(n).rank,1);
  const norm2=m.reduce((a,x)=>a+x*x,0), det=analyze(m).det;
  const sigma2=Math.sqrt((norm2-Math.sqrt(norm2**2-4*det**2))/2);
  assert.ok(Math.abs(Math.hypot(...n.map((x,i)=>x-m[i]))-sigma2)<1e-9);
  const ok=constructExperiment(m,'AB_ZERO',{autoPerturb:true});
  assert.ok(ok.isPerturbed && ok.residual<1e-8 && Math.hypot(...ok.matrixB)>0);
  assert.deepEqual(ok.matrixA,n);
  assert.match(ok.latex,/AB=/);
}
const m=[2,1,0,1];
for(const name of ['NON_COMMUTATIVE','DET_ADDITION_NONLINEAR','INVERSE_ORDER','RANK_INEQUALITY']) {
  const r=constructExperiment(m,name);
  assert.ok(r.latex);
  assert.deepEqual(r.product,product(m,r.matrixB));
  if(name==='RANK_INEQUALITY') assert.ok(analyze(r.product).rank<=Math.min(analyze(m).rank,analyze(r.matrixB).rank));
  else assert.ok(Math.abs(r.residual)>1e-5);
}
assert.equal(constructExperiment([1,0,0,1],'NON_COMMUTATIVE').code,E.SCALAR_MATRIX_CENTRAL);
assert.equal(constructExperiment([1,0,0,0],'INVERSE_ORDER').code,E.SINGULAR_MATRIX_NO_INVERSE);
assert.deepEqual(solveSystem([0,0,0,0],[0,0]),{solutionType:'INFINITE',particularSolution:[0,0],homogeneousBasis:[[1,0],[0,1]]});
assert.equal(solveSystem([1,0,0,1],[2,-1]).solutionType,'UNIQUE');
assert.equal(solveSystem([1,0,0,0],[2,-1]).solutionType,'INCONSISTENT');
console.log('PASS matrix spectra, LaTeX, nearest singular perturbations, five experiments and linear systems');

class Storage {
  values=new Map();
  getItem(key){return this.values.get(key) ?? null;}
  setItem(key,value){this.values.set(key,value);}
}
class Transport {
  requests=[]; cancelled=[]; replies=[];
  async send(input,emit) {
    const body=JSON.parse(input.body);
    this.requests.push({id:input.id,endpoint:input.endpoint,body});
    assert.ok(this.replies.length,'unexpected request '+input.endpoint);
    const response=this.replies.shift();
    if(response.hang) return;
    const kind=body.stream?'sse':'chunk';
    for(const chunk of response.chunks || []) emit({id:input.id,kind,data:chunk});
    emit({id:input.id,kind:'netEnd',status:response.status || 200});
  }
  cancel(id){this.cancelled.push(id);}
  json(data){this.replies.push({chunks:[JSON.stringify(data)]});}
}
const transport=new Transport(), storage=new Storage(), backend=new BackendRegistry(transport,storage);
const {context,mcp}=backend, schemas=mcp.listTools();
assert.equal(context.client.config.modelId,'qwen4-max');
context.client.saveConfig(ModelCatalog.getSiliconConfig());
const skills=mcp.registry.list();
const oracle=names.map(n=>new (ref('skills/'+n+'.js')[n])());
const expectedSchemas = oracle.map(s=>s.getSchema());
for(const index of [0,4]) {
  assert.match(schemas[index].description,/数值/);
  assert.doesNotMatch(schemas[index].description,/精确符号/);
  expectedSchemas[index].description = schemas[index].description;
}
assert.deepEqual(schemas[3].parameters.properties.scene_id,{type:'string',description:'可选场景标识。Agent 执行时由当前任务提供，不能引用其他问题的场景。'});
assert.ok(schemas[3].parameters.properties.clear.description.includes('同一 scene_id'));
const legacySchemas=structuredClone(schemas);
delete legacySchemas[3].parameters.properties.scene_id;
legacySchemas[3].parameters.properties.clear.description=expectedSchemas[3].parameters.properties.clear.description;
assert.deepEqual(legacySchemas,expectedSchemas);
assert.deepEqual(skills.map(s=>s.requiresCanvas),oracle.map(s=>s.requiresCanvas));
const call=(i,args)=>mcp.callTool(schemas[i].name,args);
const args=[{matrix_elements:[[2,1],[4,2]]},{target_property:'AB_ZERO'},{preset:'shear'},{shapes:[{type:'circle',radius:2}]},
  {matrix_a:[[1,0],[0,2]],vector_b:[2,6]},{student_query:'观察矩阵',target_stage:'ENGAGE'},{node_id:'null_space',current_mastery_list:['linear_transform','determinant_area']},
  {language:'javascript',code:'console.log(6*7)'},{image_data:'data:image/png;base64,AA=='},{text:'rank'},{prompt:'matrix'},{action:'list'}];
for(let i=0;i<4;i++) assert.equal((await call(i,args[i])).code,E.CANVAS_REQUIRED);
for(const [i,a] of [[0,{}],[0,{matrix_elements:[[1,'2']]}],[3,{shapes:[{type:'bad'}]}],[3,{shapes:[{}]}],
  [4,{matrix_a:[[1],[2]],vector_b:[0,1]}],[4,{...args[4],vector_b:[1,2,3]}],[3,{...args[3],clear:1}],[11,{action:'rename'}]]) {
  assert.equal(mcp.registry._validateArgs(schemas[i].name,a),false);
  assert.equal((await call(i,a)).code,E.TOOL_ARGS_INVALID);
}
class Canvas {
  matrix=[1,0,0,1]; reference=null; shapes=[]; basis=[];
  readMatrix(){return this.matrix.slice();}
  readReference(){return this.reference?.slice() ?? null;}
  async setObservation(m,basis,b){this.matrix=m.slice();this.basis=structuredClone(basis);this.reference=b?.slice() ?? null;}
  async transform(m,duration,highlight){this.matrix=m.slice();this.lastTween=[duration,highlight];}
  async graphics(shapes,clear,title){this.shapes=(clear?[]:this.shapes).concat(shapes);this.title=title;}
}
context.canvas=new Canvas();
const canvas=context.canvas;
let order=[];
mcp.registry.use(async(_s,_a,next)=>{order.push('begin');const r=await next();order.push('end');return r;});
assert.equal((await call(0,args[0])).rank,1);
assert.deepEqual(canvas.basis,analyze([2,1,4,2]).nullBasis);
assert.deepEqual(order,['begin','end']);
const counter=await call(1,args[1]);assert.equal(counter.status,'success');assert.deepEqual(counter.matrixB,canvas.reference);
assert.ok(Math.hypot(...product(canvas.matrix,canvas.reference))<1e-8);
assert.equal((await call(2,args[2])).status,'success');assert.deepEqual(canvas.matrix,[1,1.5,0,1]);
assert.deepEqual(canvas.lastTween,[600,'kernel']);
assert.equal((await call(3,args[3])).renderedShapes,1);assert.deepEqual(canvas.shapes,args[3].shapes);
assert.deepEqual((await call(4,args[4])).particularSolution,[2,3]);
assert.equal((await call(5,args[5])).currentStage,'ENGAGE');
assert.equal((await call(6,args[6])).canUnlock,true);
context.sandbox={async runJavaScript(code,timeout){const lines=[];vm.runInNewContext(code,{console:{log:v=>lines.push(String(v))}},{timeout});return lines;}};
assert.equal((await call(7,args[7])).stdout,'42');
assert.equal((await call(7,{code:'x = 2 ** 3\nprint(x * 5 + 2)',language:'python'})).stdout,'42');
assert.equal((await call(7,{code:context.files.read('diamond.py'),language:'python'})).stdout.split('\n').length,9);
assert.equal((await call(7,{code:'import os',language:'python'})).status,'error');
transport.json({choices:[{message:{content:'A x = 0'}}]});
assert.equal((await call(8,args[8])).extractedText,'A x = 0');
assert.deepEqual(transport.requests.at(-1).body.messages[0].content[1].image_url,{url:args[8].image_data});
transport.json({choices:[{message:{content:'秩'}}]});assert.equal((await call(9,args[9])).translatedText,'秩');
assert.equal(transport.requests.at(-1).body.model,'tencent/Hunyuan-MT-7B');
transport.json({data:[{url:'https://example.test/image.png'}]});assert.equal((await call(10,args[10])).imageUrl,context.images[0]);
assert.match(transport.requests.at(-1).endpoint,/\/v1\/images\/generations$/);
assert.deepEqual((await call(11,args[11])).files.map(f=>f.path),['diamond.py','linear_kernel.js']);
const write={action:'write',filepath:'notes/a.txt',content:'列空间'};
assert.equal((await call(11,write)).status,'success');
assert.equal((await call(11,{action:'read',filepath:write.filepath})).content,write.content);
assert.equal(JSON.parse(context.files.exportJSON())[write.filepath],write.content);
assert.equal(new BackendRegistry(transport,storage).context.files.read(write.filepath),write.content);
assert.equal((await call(11,{action:'delete',filepath:write.filepath})).status,'success');
assert.throws(()=>context.files.read(write.filepath));
context.canvas={...canvas,readMatrix:()=>[1,0,0,1],transform:async()=>{}};
assert.equal((await call(2,args[2])).code,E.CANVAS_SYNC_MISMATCH);
context.canvas.transform=()=>new Promise(()=>{});
assert.equal((await call(2,args[2])).code,E.TWEEN_WATCHDOG_TIMEOUT);
context.canvas=canvas;
assert.ok(mcp.registry.metrics(schemas[2].name).errors>=3);
console.log('PASS 12 canonical schemas, recursive argument validation, middleware, canvas readback, watchdog, sandbox, cloud skills and workspace');

const theorem='Col(B)⊆Null(A)', direct='直接告诉我答案', query='观察矩阵的变化';
for (const stage of ['PERCEIVE','ENGAGE','CHALLENGE','DECONSTRUCT']) {
  const store=context.pechdt, blocked=stage!=='DECONSTRUCT';
  assert.equal(store.evaluate(query,stage).currentStage,stage);
  assert.equal(store.getState().stage,stage);
  assert.equal(store.isDirectAnswerRequested(query),false);
  assert.equal(store.isDirectAnswerRequested(direct),blocked);
  assert.equal(store.checkAnswerLeakage(theorem),blocked);
  assert.equal(store.checkAnswerLeakage(query),false);
}
console.log('PASS PECHDT transitions, direct requests and stage-dependent theorem gate');

{
  const disk=new Storage(), tracker=new CognitiveTracker(disk);
  assert.equal(concepts.length,12);
  assert.deepEqual(concepts,new (ref('cognition/CognitiveTracker.js').CognitiveTracker)().nodeDefinitions);
  const initial=tracker.profile;
  assert.deepEqual(initial.mastered,['basis','transform']);
  assert.deepEqual(initial.learning,['det','nullspace']);
  const levels=['locked','learning','mastered'];
  function advance(type,nodeId,expected) {
    const before=tracker.getNodeStates();
    const event=['agent_concept_explored','manual_node_mastered'].includes(type)?{nodeId}:{};
    assert.equal(tracker.recordPhysicalEvent(type,event),true);
    const after=tracker.getNodeStates();
    assert.equal(after.get(nodeId),expected);
    for (const {id} of concepts) {
      assert.ok(levels.includes(after.get(id)));
      assert.ok(levels.indexOf(after.get(id))>=levels.indexOf(before.get(id)),id);
    }
  }
  advance('matrix_singular_detected','det','mastered');
  advance('counterexample_constructed','composition','mastered');
  advance('kernel_vector_verified','nullspace','mastered');
  advance('rank_nullity_verified','colspace','mastered');
  advance('agent_concept_explored','svd','learning');
  advance('manual_node_mastered','svd','mastered');
  advance('agent_concept_explored','svd','mastered');
  for (let i=0;i<55;i++) {
    assert.equal(tracker.recordPhysicalEvent('manual_node_mastered',{nodeId:'svd',detail:String(i)}),true);
  }
  assert.deepEqual(tracker.profile.evidenceChain.map(e=>e.detail),Array.from({length:50},(_,i)=>String(54-i)));
  const restored=new CognitiveTracker(disk);
  assert.deepEqual(restored.profile,tracker.profile);
  restored.resetProfile();
  assert.deepEqual(restored.profile,{...initial,lastUpdated:restored.profile.lastUpdated});
  assert.deepEqual(new CognitiveTracker(disk).profile,restored.profile);
}
console.log('PASS 12 reference concepts, six physical events, monotone mastery, evidence retention, reload and reset');

{
  const recorder=new TrajectoryRecorder();
  const first=recorder.record({matrixState:{elements:[[2,0],[0,3]]}});
  const second=recorder.record({matrixState:{elements:[[1,0],[0,0]]}});
  recorder.appendEvent({event_type:'CANVAS_VIEWPORT_CHANGED',payload:{zoom:2}});
  recorder.appendEvent({event_type:'COGNITIVE_STAGE_ADVANCED',payload:{stageId:'ENGAGE'}});
  const audits=[{trace_id:'one',query:'a\nb'},{trace_id:'two',query:'c'}];
  audits.forEach(a=>recorder.recordSession(a));
  assert.deepEqual(recorder.getEvents().map(e=>e.version),[0,1,2,3,4,5]);
  assert.deepEqual(recorder.undo(),first);
  assert.deepEqual(recorder.redo(),second);
  for (let v=0;v<=5;v++) {
    const state=recorder.rebuildStateAtVersion(v);
    assert.equal(state.version,v);
    assert.equal(state.matrixHUD.det,v===0?6:0);
    assert.equal(state.canvasGraphics.zoom,v<2?1:2);
    assert.equal(state.cognitiveMastery.stageId,v<3?'PERCEIVE':'ENGAGE');
    assert.deepEqual(state.sessionAuditList,audits.slice(0,Math.max(v-3,0)).reverse());
  }
  assert.deepEqual(recorder.exportToJSONL().split('\n').map(line=>JSON.parse(line)),audits.slice().reverse());
  const raw=recorder.exportJSON(), archive=JSON.parse(raw), imported=new TrajectoryRecorder();
  assert.equal(archive.version,'3.0.0');
  assert.equal(imported.importJSON(raw),true);
  assert.deepEqual(imported.getEvents(),recorder.getEvents());
  assert.deepEqual(imported.getState(),recorder.getState());
  assert.deepEqual(imported.scrubTo(1),second);
  for (const invalid of [{...archive,version:'2.0.0'},{...archive,eventStore:archive.eventStore.slice(1)}]) {
    assert.equal(imported.importJSON(JSON.stringify(invalid)),false);
    assert.deepEqual(imported.getEvents(),recorder.getEvents());
    assert.deepEqual(imported.getState(),recorder.getState());
  }
}
console.log('PASS CQRS versions and four projections, snapshot navigation, v3.0.0 round trip, invalid versions and JSONL');

{
  const compactor=new ConversationCompactor(), system={role:'system',content:'original prompt'};
  const rounds=Array.from({length:8},(_,i)=>[{role:'user',content:'question '+i},
    {role:'assistant',content:'',tool_calls:[{id:String(i),type:'function',function:{name:'probe',arguments:'{}'}}]},
    {role:'tool',name:'probe',tool_call_id:String(i),content:JSON.stringify({detail:'result\n'+i,padding:'x'.repeat(400)})}]);
  const recent=rounds.slice(2).flat();
  assert.deepEqual(compactor.compact([system,...recent]),[system,...recent]);
  const compact=compactor.compact([system,...rounds.flat()]);
  assert.deepEqual(compact[0],system);
  assert.deepEqual(compact.slice(2),recent);
  assert.equal(compact[1].name,'dsh_context_checkpoint');
  assert.equal(compact[1].role,'system');
  for (const i of [0,1]) {
    assert.ok(compact[1].content.includes('question '+i));
    assert.ok(compact[1].content.includes('result '+i));
  }
  assert.ok(!compact[1].content.includes('padding'));
  assert.equal(compactor.prunedToolCount,2);
  assert.equal(compactor.checkpointCount,1);
}
console.log('PASS six-round compaction, system prompt, checkpoint and recent tool messages');

{
  const states=['IDLE','COMPOSING','VALIDATING','DISPATCHING','STREAMING','SUCCESS','ERROR'];
  assert.deepEqual(studioStates,states);
  const fsm=new StudioFSM();
  assert.equal(fsm.getState(),'IDLE');
  function step(event,state,input) {
    assert.equal(fsm.transition(event,input),true,event);
    assert.equal(fsm.getState(),state);
  }
  for (const end of ['RESET','STREAM_COMPLETED','STREAM_ERROR']) {
    step('INPUT_CHANGED','COMPOSING',{text:'draft'});
    step('SUBMIT_TRIGGERED','VALIDATING');
    step('VALIDATION_PASSED','DISPATCHING');
    assert.equal(fsm.transition('SUBMIT_TRIGGERED'),false);
    assert.equal(fsm.getState(),'DISPATCHING');
    if (end!=='RESET') {
      step('STREAM_START','STREAMING');
      assert.equal(fsm.transition('SUBMIT_TRIGGERED'),false);
      assert.equal(fsm.getState(),'STREAMING');
      step(end,end==='STREAM_COMPLETED'?'SUCCESS':'ERROR');
    }
    step('RESET','IDLE');
    assert.equal(fsm.text,'');
    assert.equal(fsm.tokensReceived,0);
  }
  step('SUBMIT_TRIGGERED','VALIDATING',{text:'x'});
  step('VALIDATION_PASSED','DISPATCHING');
  step('STREAM_CHUNK','STREAMING');
  step('RESET','IDLE');
  assert.equal(fsm.transition('STREAM_COMPLETED'),false);
}
console.log('PASS seven FSM states, busy double-submit guards and preemptive reset');

function sse(net,deltas,done=true) {
  const frames=deltas.map(delta=>'data: '+JSON.stringify({choices:[{delta}]})+'\r\n\r\n');
  if (done) frames.push('data: [DONE]\r\n\r\n');
  net.replies.push({chunks:frames.flatMap(frame=>[frame.slice(0,8),frame.slice(8)])});
}
{
  const net=new Transport(), disk=new Storage(), client=new UnifiedModelClient(net,undefined,3000,1,disk);
  const messages=[{role:'user',content:'Hi'}];
  const config={providerId:'custom',baseURL:'https://api.deepseek.com/v1',credential:'fixture',modelId:'deepseek-reasoner',
    temperature:0.25,reasoningEffort:'medium'};
  client.saveConfig(config);
  assert.deepEqual(JSON.parse(disk.getItem('wenju_model_client_config')),config);
  const restored=new BackendRegistry(net,disk).context.client;
  assert.deepEqual(restored.config,config);
  sse(net,[{content:'a<th'},{content:'ink>rea'},{content:'son</th'},{content:'ink>b'}]);
  const emitted={reasoning:'',content:''};
  const answer=await restored.streamChat(messages,[],'think',(kind,text)=>{emitted[kind]+=text;});
  assert.deepEqual(answer,{reasoning:'reason',content:'ab',tool_calls:[]});
  assert.deepEqual(emitted,{reasoning:'reason',content:'ab'});
  assert.equal(net.requests[0].body.reasoning_effort,'medium');
  assert.equal(net.requests[0].body.temperature,0.25);
  assert.equal(net.requests[0].endpoint,config.baseURL+'/chat/completions');
  net.replies.push({status:401});
  await assert.rejects(restored.streamChat(messages),{code:E.AUTH_401,status:401});
  sse(net,[{content:'partial'}],false);
  await assert.rejects(restored.streamChat(messages),{code:E.CLOUD_ERROR});
  net.replies.push({hang:true});
  const cancellations=net.cancelled.length;
  const pending=restored.streamChat(messages,[],'cancel');
  restored.abort('cancel');
  await assert.rejects(pending,{code:E.LOCAL_ERROR});
  assert.deepEqual(net.cancelled.slice(cancellations),['cancel']);
  sse(net,[{content:'again'}]);
  assert.equal((await restored.streamChat(messages,[],'cancel')).content,'again');
  net.json({choices:[{message:{content:'pong'}}]});
  const connection=await restored.testConnection();
  assert.equal(connection.ok,true);
  assert.equal(connection.status,200);
  assert.ok(Number.isFinite(connection.latencyMs) && connection.latencyMs>=0);
  assert.deepEqual(net.requests.at(-1).body.messages,[{role:'user',content:'ping'}]);
  net.replies.push({status:401});
  const failed=await restored.testConnection();
  assert.deepEqual([failed.ok,failed.status,failed.code],[false,401,E.AUTH_401]);
}
console.log('PASS split SSE think tags, 401, truncated stream, abort, connection probes and client config reload');

{
  const disk=new Storage(), net=new Transport(), original=new BackendRegistry(net,disk);
  original.engine.saveConfig({temperature:0.5,reasoningEffort:'low'});
  original.engine.setAccessLevel('readonly');
  assert.deepEqual(JSON.parse(disk.getItem('wenju_agent_config')),{temperature:0.5,reasoningEffort:'low'});
  assert.equal(JSON.parse(disk.getItem('prompt_dock_access_level')),'readonly');
  const app=new BackendRegistry(net,disk), engine=app.engine;
  app.context.client.saveConfig({providerId:'deepseek_official',baseURL:'https://api.deepseek.com/v1',modelId:'deepseek-reasoner',credential:'fixture'});
  app.context.canvas=new Canvas();
  const turn={requestId:'turn',query}, completed='请比较两个方向的变化。';
  function toolRound(index,parameters) {
    const name=schemas[index].name, json=JSON.stringify(parameters);
    sse(net,[{tool_calls:[{index:0,id:'call-1',function:{name:name.slice(0,4),arguments:json.slice(0,3)}}]},
      {tool_calls:[{index:0,function:{name:name.slice(4),arguments:json.slice(3)}}]}]);
  }
  async function runTool(index,parameters,overrides={}) {
    const start=net.requests.length, events=[];
    toolRound(index,parameters);
    sse(net,[{content:completed}]);
    const answer=await engine.run({...turn,...overrides,onTool:(...event)=>events.push(event)});
    assert.equal(net.requests.length,start+2);
    const [first,last]=net.requests.slice(start).map(r=>r.body);
    assert.deepEqual(first.tools.map(t=>t.function),schemas);
    assert.deepEqual(last.tools.map(t=>t.function),schemas);
    assert.deepEqual(last.messages.slice(0,-2),first.messages);
    assert.equal(last.messages.at(-2).tool_calls[0].id,'call-1');
    const reply=last.messages.at(-1);
    assert.equal(reply.role,'tool');
    assert.equal(reply.tool_call_id,'call-1');
    assert.equal(reply.name,schemas[index].name);
    const result=JSON.parse(reply.content);
    assert.deepEqual(events,[['call-1',reply.name,'started'],
      ['call-1',reply.name,result.status==='error'?'failed':'completed',result]]);
    assert.equal(answer.mode,'model');
    assert.equal(answer.content,completed);
    return {result,first,last};
  }
  const images=['AA==','AQ==','Ag=='].map(data=>'data:image/png;base64,'+data);
  const solved=await runTool(4,args[4],{images,temperature:0,reasoningEffort:'high'});
  assert.deepEqual(solved.result.particularSolution,[2,3]);
  assert.deepEqual(solved.first.messages.at(-1),{role:'user',content:[{type:'text',text:query},
    ...images.map(url=>({type:'image_url',image_url:{url}}))]});
  for (const body of [solved.first,solved.last]) {
    assert.equal(body.temperature,0);
    assert.equal(body.reasoning_effort,'high');
  }
  let count=net.requests.length;
  for (const invalid of [[...images,images[0]],['https://example.test/a.png'],['data:image/png;base64,!!']]) {
    await assert.rejects(engine.run({...turn,images:invalid}),{code:E.LOCAL_ERROR});
  }
  assert.equal(net.requests.length,count);
  sse(net,[{content:'观察'}]);
  assert.equal((await engine.run({...turn,images:[]})).code,E.MODEL_NO_TOOLCALL);
  const plain=net.requests.at(-1).body;
  assert.deepEqual(plain.messages.at(-1),{role:'user',content:query});
  assert.deepEqual([plain.temperature,plain.reasoning_effort],[0.5,'low']);
  count=net.requests.length;
  const gated=await engine.run({...turn,query:direct});
  assert.deepEqual([gated.mode,gated.code],['pechdt_gate',E.PECHDT_GATE]);
  assert.equal(net.requests.length,count);
  for (const round of [1,2]) {
    if (round===2) toolRound(4,args[4]);
    const field=round===1?'content':'reasoning_content', seen=[];
    sse(net,[{[field]:'Col(B)'},{[field]:'⊆Null(A)'}]);
    const leak=await engine.run({...turn,onDelta:(kind,text)=>seen.push(text)});
    assert.deepEqual([leak.mode,leak.code],['pechdt_gate',E.PECHDT_GATE]);
    assert.equal(seen.join(''),'');
    assert.ok(!JSON.stringify(leak).includes(theorem));
  }
  const deletion={action:'delete',filepath:'diamond.py'};
  const executed=[];
  app.mcp.registry.use(async(skill,params,next)=>{executed.push([skill.name,params]);return next();});
  for (const [index,params] of [[2,args[2]],[3,args[3]],[1,args[1]],[11,write],[11,deletion]]) {
    const {result}=await runTool(index,params);
    assert.deepEqual([result.status,result.code,result.detail],['error',E.LOCAL_ERROR,'只读模式已阻止写入']);
  }
  assert.equal(executed.length,0);
  for (const allow of [false,true]) {
    let confirmations=0;
    const {result}=await runTool(11,write,{accessLevel:'confirm',confirm:async(name,params)=>{
      confirmations++;
      assert.equal(name,schemas[11].name);
      assert.deepEqual(params,write);
      assert.equal(executed.length,0);
      return allow;
    }});
    assert.equal(confirmations,1);
    assert.equal(executed.length,Number(allow));
    if (allow) {
      assert.equal(result.status,'success');
      assert.equal(app.context.files.read(write.filepath),write.content);
    } else {
      assert.deepEqual([result.code,result.detail],[E.LOCAL_ERROR,'用户拒绝执行']);
      assert.throws(()=>app.context.files.read(write.filepath));
    }
  }
  const removed=await runTool(11,{action:'delete',filepath:write.filepath},{accessLevel:'full'});
  assert.equal(removed.result.status,'success');
  assert.throws(()=>app.context.files.read(write.filepath));
  toolRound(0,{matrix_elements:[[2,1],[4,2]]});
  toolRound(4,args[4]);
  sse(net,[{content:'链式双工具完成。'}]);
  const chained=await engine.run({...turn,accessLevel:'full'});
  assert.equal(chained.mode,'model');
  assert.equal(chained.content,'链式双工具完成。');
  assert.equal(net.replies.length,0);
}
console.log('PASS two-round multimodal tool loop, generation overrides, agent config reload, both PECHDT gates and all access levels');
