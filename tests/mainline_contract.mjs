import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { skillSchemas, extendedSkillSchemas } from '../entry/src/main/ets/service/SkillSchemas.ts';
import { ModelCatalog, providers } from '../entry/src/main/ets/model/ModelCatalog.ts';
import { harborReading, harborQuote, quotedHarborTick } from '../entry/src/main/ets/model/Harbor.ts';

const require = createRequire(import.meta.url);
const base=process.argv[2] || 'C:/Alpaca/teachagent';
const web = file=>require(path.resolve(base,'js',file));
const names='NullSpaceProbe Counterexample CanvasTweenDriver CanvasGraphicsDriver LinearSystemSolver PechdtScaffold KnowledgeNavigator CodeSandbox MultimodalOcr Translation ImageGeneration WorkspaceFile'.split(' ');
const extra=[];
for(const [i,short] of names.entries()){
  const name=short+'Skill', klass=web('skills/'+name+'.js')[name];
  const reference=new klass().getSchema(), native=skillSchemas[i];
  assert.equal(native.name,reference.name);
  assert.deepEqual(native.parameters.required,reference.parameters.required);
  const props=reference.parameters.properties;
  for (const [key,rule] of Object.entries(native.parameters.properties)){
    assert.ok(props[key],name+' : '+key);
    assert.equal(rule.type,props[key].type,name+' : '+key);
  }
  for (const key of Object.keys(props)) if (!native.parameters.properties[key]) extra.push(native.name+'.'+key);
}
assert.deepEqual(extra,[]);
console.log('PASS 12 shared tool names, required parameters, optional scene_id and all shared argument types');
const newNames=['MathExperiment','RrefSteps','SvdGeometry','ProjectionLeastSquares','VerifyMathClaim','MatrixDecomposition','EigenDiagonalize','WorkspaceInspect','InteractiveArtifact'];
for (const [i,prefix] of newNames.entries()){
  const type=prefix+'Skill', klass=web('skills/'+type+'.js')[type];
  const ref=new klass().getSchema(), actual=extendedSkillSchemas[i+1];
  assert.equal(actual.name,ref.name);
  assert.deepEqual(actual.parameters.required,ref.parameters.required);
  for(const [key,rule] of Object.entries(ref.parameters.properties)){
    const local=actual.parameters.properties[key];
    assert.equal(local?.type,rule.type,type+' : '+key);
    if(rule.enum){
      const omitted=rule.enum.filter(value=>!local.enum?.includes(value));
      assert.deepEqual(omitted,key==='action'?['inspect_layout']:[],type+' : '+key);
    }
  }
}
assert.equal(extendedSkillSchemas[1].parameters.properties.tick.type,'integer');
console.log('PASS 9 additional tools share Web argument names and types. DOM layout inspection is excluded.');
const {EXTERNAL_PROVIDER_PRESETS:remote,ModelCatalog:referenceCatalog}=web('models/ModelCatalog.js');
const select=(list,id)=>list.find(p=>p.id===id);
let profileCount=0;
for(const other of remote){
  const local=select(providers,other.id);
  assert.ok(local,'Missing provider '+other.id);
  if(['deepseek_official','openai_official'].includes(other.id)){
    assert.equal(new URL(local.baseURL).origin,new URL(other.baseURL).origin);
  }
  if(!other.models.length)continue;
  assert.deepEqual(local.models,other.models,'Model list for '+other.id);
  for(const model of referenceCatalog.getProviderModels(other.id)){
    const cfg={providerId:local.id,baseURL:local.baseURL,modelId:model.id,credential:''};
    assert.equal(ModelCatalog.supportsVision(cfg),model.supportsVision,other.id+'/'+model.id+' vision');
    assert.equal(ModelCatalog.modelSupportsTools(model.id,local.id,local.baseURL),model.supportsTools,other.id+'/'+model.id+' tools');
    profileCount++;
  }
}
assert.equal(profileCount,11);
assert.equal(ModelCatalog.modelSupportsTools('deepseek-chat','deepseek_hosted'),false);
assert.equal(ModelCatalog.modelSupportsTools('deepseek-reasoner','deepseek_hosted'),false);
assert.equal(select(providers,'minimax').baseURL,'');
const deep=select(providers,'deepseek_official');
try {
  const ids=deep.models.slice(0,2);
  ModelCatalog.setDiscoveredModels(deep.baseURL,ids.map(id=>({id})));
  assert.deepEqual(ModelCatalog.selectableModels(deep.id,deep.baseURL),deep.models);
  assert.deepEqual(ModelCatalog.availableModels(deep.id,deep.baseURL),ids);
  assert.deepEqual(ModelCatalog.selectableModels('custom',deep.baseURL),ids);
  const hosted=select(providers,'deepseek_hosted');
  assert.deepEqual(ModelCatalog.selectableModels(hosted.id,hosted.baseURL),ids);
  ModelCatalog.setDiscoveredModels(deep.baseURL,deep.models.map(id=>({id})));
  assert.deepEqual(ModelCatalog.selectableModels(deep.id,deep.baseURL),deep.models);
} finally {ModelCatalog.clearDiscovered();}
console.log('PASS '+remote.length+' Web provider options and '+profileCount+' model profiles, vision and tools. Direct aliases remain out of hosted choices.');
const visual=web('artifacts/VisualLabs.js');
for(let tick=-40;tick<=40;tick++){
  const local=harborReading(tick), remote=visual.evaluate('harbor',tick);
  assert.deepEqual(local,remote);
  assert.equal(quotedHarborTick(harborQuote(tick)),tick);
  assert.ok(local.distance>=3);assert.equal(local.distance===3,tick===0);
  assert.equal(local.distance,harborReading(-tick).distance);
}
for(const bad of [41,-41,1.1,NaN,Infinity]) assert.throws(()=>harborReading(bad));
assert.equal(quotedHarborTick('没有引用'),undefined);
assert.equal(quotedHarborTick('【最短航线 · 靠岸点 (4.1, 0)】'),undefined);
console.log('PASS 81 harbor observations and quote restoration, symmetry, minimum and bounds');
