// Use the AppState and SQLite adapter loaded by session_contract, including the real
// engine and tool dispatch. Only the final, normally chargeable HTTP hop is replaced.
import assert from 'node:assert/strict';
import { labs, copyLab, newEntry } from '../entry/src/main/ets/model/Labs.ts';
import { frameTick, stepTick, LabHistory } from '../entry/src/main/ets/model/ExperimentControl.ts';
import { mappingView } from '../entry/src/main/ets/model/LabReadings.ts';

export async function boardSessionCases(AppState,fixture) {
  {
    const f=fixture(),board=new AppState(f.store);
    board.navigate('studio');
    board.showLab('projection');
    const original=board.experiment.values.slice();
    board.draft='留在原提问框里的文字';
    board.openGallery();board.problemOpen=true;
    const id=board.activeSessionId,revision=board.labRevision;
    const values=['-1','1/3','2','0','4','-2'];
    assert.throws(()=>board.acceptProblem(values,id+'x',revision),/状态/);
    assert.throws(()=>board.acceptProblem(values,id,revision+1),/状态/);
    assert.throws(()=>board.acceptProblem(['-1','1/0','2','0','4','-2'],id,revision),/分母/);
    assert.ok(board.back() && !board.problemOpen && board.labGallery);
    board.problemOpen=true;
    f.interrupt();
    assert.throws(()=>board.acceptProblem(values,id,revision),/out of space/);
    assert.deepEqual(board.experiment.values,original);
    assert.ok(board.problemOpen && !board.labUndoable);
    f.repair();
    board.acceptProblem(values,id,revision);
    assert.ok(!board.problemOpen && !board.labGallery && board.labUndoable);
    assert.deepEqual(board.experiment.values,values);
    assert.equal(board.draft,'留在原提问框里的文字');
    assert.deepEqual(board.attachments,[]);
    board.travelLab(false);
    assert.deepEqual(board.experiment.values,original);
    board.travelLab(true);
    assert.deepEqual(board.experiment.values,values);
    const restored=new AppState(f.store);
    assert.deepEqual(restored.experiment.values,values);
    assert.ok(!restored.problemOpen && !restored.attachments.length);
    f.db.close();
    console.log('PASS local transcription review cancellation, validation, atomic commit failure, undo/redo and restart');
  }
  const demo=fixture();
  const app=new AppState(demo.store);
  app.navigate('studio');
  const original=app.activeSessionId;
  const call=(action,args={})=>app.backend.mcp.callTool('math_experiment',{action,...args});
  async function ok(action,args){
    const result=await call(action,args);
    assert.equal(result.status,'success',JSON.stringify([action,args,result]));
    return result;
  }
  assert.equal((await call('read')).code,'NOT_MATH_EXPERIMENT');
  for(const spec of labs) {
    const data=await ok('open',{experiment:spec.id});
    assert.equal(data.experiment,spec.id);
    assert.equal(data.artifactId,'lab-'+spec.id);
    assert.deepEqual(data.values,app.experiment.values);
    assert.equal(data.tick,app.experiment.tick);
    assert.equal((await ok('read')).sceneRevision,data.sceneRevision);
    assert.equal((await ok('compare')).observation,data.observation);
    assert.equal((await ok('verify')).observation,data.observation);
    if(!spec.control){
      assert.equal((await call('play')).code,'SCENE_ACTION_INVALID');
      continue;
    }
    for(const v of [0,0.3,0.99,1]) {
      const tick=frameTick(app.experiment,v);
      assert.ok(Number.isInteger(tick) && tick>=spec.min && tick<=spec.max,spec.id);
    }
    const inc=spec.stops.at(-1)>spec.stops[0]?1:-1;
    for(let i=0;i<spec.stops.length;i++) {
      const copy=copyLab(app.experiment);copy.tick=spec.stops[i];
      assert.equal(stepTick(copy,true),spec.stops[Math.min(spec.stops.length-1,i+1)],spec.id);
      assert.equal(stepTick(copy,false),spec.stops[Math.max(0,i-1)],spec.id);
      if(i>0 && Math.abs(spec.stops[i]-spec.stops[i-1])>1){
        copy.tick-=inc;
        assert.equal(stepTick(copy,true),spec.stops[i],spec.id+'+');
        assert.equal(stepTick(copy,false),spec.stops[i-1],spec.id+'-');
      }
    }
  }
  const initial=await ok('open',{experiment:'linear-map',A:[1,0,0,1],v:[1,2],step:'spaces',t:1});
  const args={A:[1,2,2,4],scene_revision:initial.sceneRevision,artifact_id:initial.artifactId,operation_id:'rank-one'};
  const one=await ok('update',args);
  assert.equal(one.result.rank,1);
  assert.deepEqual(one.result.output,[5,10]);
  assert.deepEqual((await ok('update',args)),one);
  assert.equal((await call('update',{...args,A:[1,0,0,1]})).code,'SCENE_OPERATION_CONFLICT');
  assert.equal((await call('seek',{t:0})).code,'SCENE_REVISION_REQUIRED');
  assert.equal((await call('seek',{scene_revision:initial.sceneRevision,t:0})).code,'SCENE_VERSION_CONFLICT');
  assert.equal((await call('read',{artifact_id:'lab-eigen'})).code,'ARTIFACT_NOT_ACTIVE');
  assert.equal((await call('read',{experiment:'eigen'})).code,'EXPERIMENT_TYPE_MISMATCH');
  assert.equal((await call('read',{version_id:'bad'})).code,'SCENE_VERSION_CONFLICT');
  assert.equal((await call('update',{A:[1,0,0,1000],scene_revision:one.sceneRevision})).status,'error');
  assert.equal((await call('update',{A:[1,0,0,1],scene_revision:0.25})).status,'error');
  assert.equal((await call('seek',{tick:12.5,scene_revision:one.sceneRevision})).status,'error');
  assert.equal((await call('update',{step:'absent',scene_revision:one.sceneRevision})).status,'error');
  assert.deepEqual(await ok('read'),one);
  app.labEditing=true;
  assert.equal((await call('reset')).code,'SCENE_INPUT_INCOMPLETE');
  app.labEditing=false;
  for(const tick of [93,80,62,59,50]) {
    const e=copyLab(app.experiment);e.tick=tick;app.editLab(e,false);
  }
  app.saveNow();
  assert.equal((await call('seek',{t:0,scene_revision:one.sceneRevision})).code,'SCENE_VERSION_CONFLICT');
  assert.equal((await ok('undo')).tick,100);
  app.travelLab(false);
  assert.equal(mappingView(app.experiment).rank,2);
  app.travelLab(true);
  assert.equal(mappingView(app.experiment).rank,1);
  assert.equal((await ok('redo')).tick,50);
  await ok('previous');assert.equal(app.experiment.tick,0);
  await ok('next');assert.equal(app.experiment.tick,50);
  const openBoard=await ok('seek',{version_id:(await ok('read')).versionId,t:1});
  assert.equal(openBoard.result.rank,1);
  const id=app.activeSessionId;
  assert.equal(app.newSession('隔离分支'),true);
  assert.notEqual(app.activeSessionId,id);
  assert.equal((await call('read')).code,'NOT_MATH_EXPERIMENT');
  await ok('open',{experiment:'map'});
  assert.equal((await call('undo')).code,'SCENE_HISTORY_EMPTY');
  assert.equal(app.switchSession(original),true);
  assert.equal((await ok('read')).result.rank,1);
  assert.equal((await call('undo')).code,'SCENE_HISTORY_EMPTY');
  assert.equal(app.labPlaying,false);
  assert.equal((await ok('play')).playing,true);
  await new Promise(resolve=>setTimeout(resolve,120));
  assert.equal((await ok('pause')).playing,false);
  assert.ok(app.experiment.tick<100);
  assert.equal((await ok('undo')).tick,100);
  assert.equal((await ok('open',{experiment:'rref-steps',A:[1,0,0,0,1,0],b:[2,1]})).experiment,'exact23');
  assert.equal((await ok('open',{experiment:'rref-steps',A:[1,0,0,1,1,1],b:[2,1,3]})).experiment,'exact32');
  assert.deepEqual((await ok('open',{experiment:'svd',A:[0,3,4,0]})).result.S,[4,3]);
  const seq=await ok('open',{experiment:'composition',A:[1,0,0,1],B:[1,2,3,4],v:[2,0]});
  assert.equal(seq.result.commutes,true);
  assert.deepEqual(seq.result.ABv,[2,6]);
  const numeric=(name,args)=>app.backend.mcp.callTool(name,args);
  assert.deepEqual((await numeric('compute_svd_geometry',{matrix_elements:[[2,0],[0,0],[0,0]]})).S,[2,0]);
  assert.equal((await numeric('compute_rref_steps',{matrix_elements:[[1,2,3],[2,4,6]]})).rank,1);
  assert.equal((await numeric('compute_rref_steps',{matrix_elements:[[1,2],[0]]})).status,'error');
  const proj=await numeric('compute_projection_and_least_squares',{matrix_a:[[1,1],[1,1]],vector_b:[1,3]});
  assert.ok(proj.xHat.every(v=>Math.abs(v-1)<1e-10));
  const history=new LabHistory(),start=newEntry('map');
  for(let i=0;i<60;i++){const a=copyLab(start);a.tick=i;const b=copyLab(a);b.tick++;history.record(a,b,true);}
  let last=copyLab(start);last.tick=60;
  for(let i=0;i<48;i++)last=history.travel(last,false);
  assert.equal(last.tick,12);assert.ok(!history.available('map',false));
  console.log('PASS all lab tools, session isolation, range and conflict checks, one-step drag/play history, manual and agent undo/redo');

  app.showLab('map');
  const scene=await ok('read');
  const fake=[];
  const messages=[];
  app.transport.send=async (input,emit)=>{
    const body=JSON.parse(input.body);
    messages.push(body);
    const tool=(id,args)=>({tool_calls:[{index:0,id,type:'function',function:{name:'math_experiment',arguments:JSON.stringify(args)}}]});
    const delta=messages.length===1?tool('read-1',{action:'read'}):messages.length===2?
      tool('update-2',{action:'update',scene_revision:scene.sceneRevision,A:[2,0,0,3],t:1}):{content:'变换后的向量为 (2, 6)。'};
    const finish=delta.tool_calls?'tool_calls':'stop';
    const data='data: '+JSON.stringify({choices:[{delta,finish_reason:finish}]})+'\n\ndata: [DONE]\n\n';
    emit({id:input.id,kind:'sse',data});emit({id:input.id,kind:'netEnd',status:200});
    fake.push(finish);
  };
  await app.submit('请用内置实验读取当前画板，再把矩阵改为对角线是 2 和 3 的对角阵。',[]);
  assert.equal(messages.length,3,app.chatMessages.at(-1)?.text+' '+app.notice);
  assert.deepEqual(fake,['tool_calls','tool_calls','stop']);
  assert.ok(messages[0].tools.some(t=>t.function.name==='math_experiment'));
  assert.equal(JSON.parse(messages[1].messages.at(-1).content).sceneRevision,scene.sceneRevision);
  assert.deepEqual(JSON.parse(messages[2].messages.at(-1).content).result.output,[2,6]);
  assert.equal(app.chatMessages.at(-1).text,'变换后的向量为 (2, 6)。');
  assert.deepEqual(mappingView(app.experiment).output,[2,6]);
  const previous=await ok('undo');
  assert.deepEqual(previous.result.output,scene.result.output);
  app.travelLab(true);
  assert.deepEqual(mappingView(app.experiment).output,[2,6]);
  app.saveNow();
  const reload=new AppState(demo.store);
  assert.deepEqual(mappingView(reload.experiment).output,[2,6]);
  assert.equal(reload.labBook.entries.length,labs.length);
  assert.equal(reload.labUndoable,false);
  reload.navigate('studio');
  const reader=()=>reload.backend.mcp.callTool('inspect_workspace',{});
  const render=args=>reload.backend.mcp.callTool('render_interactive_artifact',args);
  const evidence=await reader();
  assert.equal(evidence.surface,'experiment');
  assert.equal(evidence.scene.experiment,'map');
  assert.equal(evidence.canvas,undefined);
  assert.equal(evidence.scene.result.rank,2);
  const proof=await numeric('verify_math_claim',{claim:'rank_nullity',matrix_elements:[['1/2',1],[1,2]]});
  assert.equal(proof.status,'success');assert.equal(proof.evidence.rank,1);assert.equal(proof.evidence.nullity,1);
  const example=await numeric('verify_math_claim',{claim:'det_additive'});
  assert.equal(example.verdict,'disproved');assert.equal(example.counterexample.detSum,'4');
  const invalid=await numeric('verify_math_claim',{claim:'ab_commutes',matrix_a:[['alert',2],[2,0]]});
  assert.equal(invalid.status,'error');
  const qf=await numeric('analyze_plu_and_quadratic_form',{matrix_elements:[[2,1],[1,2]]});
  assert.equal(qf.quadraticForm.definiteness,'positive_definite');assert.equal(qf.plu.det,3);
  const roots=await numeric('analyze_eigen_and_diagonalize',{matrix_elements:[[0,-1],[1,0]]});
  assert.equal(roots.complexDiagonalizable,true);assert.equal(roots.diagonalizable,false);
  assert.equal((await render({kind:'svg'})).status,'error');
  assert.equal((await render({content:'<svg></svg>'})).status,'error');
  assert.equal((await render({solid_type:'sphere'})).experiment,'sphere');
  assert.equal(reload.experiment.id,'sphere');
  const sample={content:'<svg viewBox="0 0 50 20"><text>private-code-a</text></svg>',kind:'svg',title:'验证图形'};
  const art=await render(sample);
  assert.equal(art.status,'success');
  assert.equal(art.previewVerified,false);
  assert.equal(reload.stageMode,'artifact');assert.ok(!reload.labBook.open);
  reload.draft='private-draft-that-must-not-appear';
  reload.reportPreview(reload.artifacts[0],true,false);
  assert.equal((await reader()).artifact.previewReady,true);
  const updated=await render({...sample,content:sample.content.replace('code-a','code-b'),artifact_id:art.artifactId,version_id:art.versionId});
  assert.equal(updated.revision,2);assert.notEqual(updated.versionId,art.versionId);
  assert.equal((await render({...sample,artifact_id:art.artifactId,version_id:art.versionId})).code,'SCENE_VERSION_CONFLICT');
  const inspect=await reader();
  assert.equal(inspect.artifacts.length,1);assert.equal(inspect.artifact.previewReady,false);
  assert.ok(!/private-code|private-draft|wenju-native-team/.test(JSON.stringify(inspect)));
  assert.equal(reload.artifacts[0].versions.length,2);
  reload.stepArtifactVersion(-1);
  assert.equal(reload.artifacts[0].code,sample.content);
  reload.showLab('rank');
  reload.labEditing=true;
  assert.equal((await render(sample)).code,'SCENE_INPUT_INCOMPLETE');
  assert.equal((await reader()).code,'SCENE_INPUT_INCOMPLETE');
  reload.labEditing=false;
  assert.equal((await reader()).surface,'experiment');
  const dispatch=(name,args,level='readonly',turn={cancelled:false},confirm)=>reload.backend.engine.dispatch({
    requestId:'shape-A',query:'检查几何图形',accessLevel:level,confirm},
    {id:'mock-2',function:{name,arguments:JSON.stringify(args)}},turn);
  const denied=await dispatch('render_interactive_artifact',sample);
  assert.match(denied.detail,/只读/);
  const gate=await dispatch('math_experiment',{action:'open',experiment:'svd'},'confirm',undefined,async()=>false);
  assert.match(gate.detail,/拒绝/);
  assert.equal((await dispatch('math_experiment',{action:'read'})).experiment,'rank');
  assert.equal(reload.experiment.id,'rank');
  const graphics='render_canvas_graphics',shapes=[{type:'circle',centerX:0,centerY:0,radius:1}];
  const turn={cancelled:false};
  assert.equal((await dispatch(graphics,{shapes,clear:false},'full',turn)).code,'SCENE_APPEND_MISMATCH');
  assert.equal((await dispatch(graphics,{shapes,clear:true},'full',turn)).status,'success');
  assert.equal((await dispatch(graphics,{shapes,clear:false,scene_id:'wrong'},'full',turn)).code,'SCENE_APPEND_MISMATCH');
  assert.equal((await dispatch(graphics,{shapes,clear:false,scene_id:'shape-A'},'full',turn)).status,'success');
  assert.equal((await reader()).canvas.shapeCount,2);
  const oldCount=reload.artifacts.length;
  reload.setAccess('readonly');
  reload.transport.send=async(input,emit)=>{
    assert.match(JSON.parse(input.body).messages[0].content,/当前权限只允许展示回复代码/);
    const delta={content:'\x60\x60\x60svg\n<svg><text>no automatic execution</text></svg>\n\x60\x60\x60'};
    emit({id:input.id,kind:'sse',data:'data: '+JSON.stringify({choices:[{delta,finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
    emit({id:input.id,kind:'netEnd',status:200});
  };
  await reload.submit('画一张 SVG 图。',[]);
  assert.ok(reload.chatMessages.at(-1).text.includes('no automatic execution'));
  assert.equal(reload.artifacts.length,oldCount);assert.equal(reload.stageMode,'canvas');
  console.log('PASS verified-claims, eigen, PLU, workspace exposure, version conflict, gallery-vs-canvas and read-only / confirm boundaries');
  demo.db.close();
  console.log('PASS native submit -> streamed read -> streamed parameter update -> tool results -> visible state -> undo / redo / restart');
}
