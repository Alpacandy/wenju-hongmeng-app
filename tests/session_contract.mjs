import { boardSessionCases } from './board_session_cases.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { stripTypeScriptTypes } from 'node:module';
import * as services from '../entry/src/main/ets/service/BackendRegistry.ts';
import * as sessions from '../entry/src/main/ets/store/SessionRepository.ts';
import * as readings from '../entry/src/main/ets/model/LabReadings.ts';
import * as actions from '../entry/src/main/ets/model/ExperimentControl.ts';
import {failure,success} from '../entry/src/main/ets/model/Types.ts';
import * as deepSeek from '../entry/src/main/ets/model/DeepSeek.ts';
import * as hosted from '../entry/src/main/ets/model/Hosted.ts';
import { ModelCatalog } from '../entry/src/main/ets/model/ModelCatalog.ts';
import * as labs from '../entry/src/main/ets/model/Labs.ts';
import { checkedProblem } from '../entry/src/main/ets/model/ProblemIntake.ts';
import * as harbor from '../entry/src/main/ets/model/Harbor.ts';
import * as packs from '../entry/src/main/ets/store/ExperimentPack.ts';
import * as geometry from '../entry/src/main/ets/model/StudioGeometry.ts';
import * as math from '../entry/src/main/ets/model/Matrix.ts';
import * as blocks from '../entry/src/main/ets/model/MessageBlocks.ts';
import * as presentation from '../entry/src/main/ets/model/ToolPresentation.ts';

function production(file,bindings,name) {
  const raw=readFileSync(new URL('../entry/src/main/ets/'+file+'.ets',import.meta.url),'utf8');
  const src=raw.replace(/^import .*;$/gm,'').replace(/^export /gm,'').replace(/^@ObservedV2/gm,'').replaceAll('@Trace ','').replaceAll('@Computed ','');
  return Function(...Object.keys(bindings),stripTypeScriptTypes(src)+'\nreturn '+name)(...Object.values(bindings));
}
const Archive=production('model/Archive',{},'Archive');
const StudioMessage=production('store/StudioMessage',blocks,'StudioMessage');
class ModelTransport {
  async send(){throw new Error('offline test transport');}
  close(){}
}
const AppState=production('store/AppState',{checkedProblem,failure,success,...actions,...deepSeek,...hosted,...readings,ModelCatalog,...labs,...harbor,...packs,...sessions,...services,...geometry,...math,...presentation,...blocks,StudioMessage,ModelTransport},'AppState');
function fixture(){
  const db=new DatabaseSync(':memory:');
  const adapter={
    beginTransaction(){db.exec('BEGIN')},commit(){db.exec('COMMIT')},rollBack(){db.exec('ROLLBACK')},
    executeSync(sql,args=[]){db.prepare(sql).run(...args);},
    querySqlSync(sql,args=[]){const rows=db.prepare(sql).all(...args);let i=-1;
      return {rowCount:rows.length,goToNextRow:()=>++i<rows.length,getString:j=>Object.values(rows[i])[j],close(){}};}
  };
  const store=new Archive(adapter);
  store.restore([],false);
  return {db,store,interrupt:()=>db.exec("CREATE TRIGGER fail_index BEFORE INSERT ON state_parts WHEN NEW.name='wenju_session_index_v2' BEGIN SELECT RAISE(ABORT,'out of space'); END"),
    repair:()=>db.exec('DROP TRIGGER fail_index')};
}
const {db,store,interrupt,repair}=fixture();
const legacy=sessions.blankSession('a','旧实验 🌊');
legacy.matrix=[2,0,0,3];
legacy.turns=[{id:'early',role:'user',content:'hello'}];
store.setItem('wenju_sessions_v1',JSON.stringify({items:[legacy,sessions.blankSession('b','实验乙')],activeId:'a'}));
store.setItem('wenju_dialogue',JSON.stringify([{id:'late',role:'user',content:'最新的一问'}]));
const timeline=new services.TrajectoryRecorder(store);
timeline.record({matrixState:{elements:[[9,2],[1,3]]}});
timeline.recordSession({trace_id:'old-audit',query:'旧版实验'});
store.setItem('wenju_space_matrix',JSON.stringify([1,2,3,4,5,6,7,8,9]));
store.setItem('wenju_canvas_ink_v1',JSON.stringify([[[1,2],[3,4]]]));
interrupt();
let app=new AppState(store);
assert.equal(app.loadFailed,true);
assert.equal(app.newSession(),false);
assert.equal(store.getItem('wenju_session_index_v2'),null);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM state_parts WHERE name LIKE 'wenju_session_v2_%'").get().n,0);
assert.ok(store.getItem('wenju_sessions_v1'));
repair(); app.retrySave();
assert.equal(app.loadFailed,false);assert.equal(app.sessions.length,4);
assert.deepEqual(app.matrix,legacy.matrix);assert.equal(app.activeSessionId,'a');
assert.equal(store.getItem('wenju_sessions_v1'),null);
assert.equal(app.chatMessages[0].text,'hello');
const recovered=app.sessions.find(s=>s.title==='恢复的旧版对话');
const oldBoard=app.sessions.find(s=>s.title==='旧版公共回放');
assert.ok(app.switchSession(recovered.id));assert.equal(app.chatMessages[0].text,'最新的一问');
assert.ok(app.switchSession(oldBoard.id));assert.deepEqual(app.matrix,[9,2,1,3]);
assert.ok(app.backend.trajectory.exportToJSONL().includes('old-audit'));
assert.ok(app.switchSession('a'));assert.equal(app.sessions.length,4);
console.log('PASS interrupted migration, retry, separate conflicting legacy board and latest dialogue');
const oldIndex=store.getItem('wenju_session_index_v2'), oldBody=store.getItem('wenju_session_v2_a');
interrupt();app.applyMatrix([7,2,7,2]);
assert.match(app.saveError,/out of space/);
assert.equal(app.newSession('不得出现'),false);
assert.equal(app.switchSession('b'),false);assert.equal(app.deleteSession('a'),false);
assert.equal(app.renameSession('a','未提交'),false);
assert.equal(app.activeSessionId,'a');assert.equal(app.sessions.length,4);
assert.equal(store.getItem('wenju_session_index_v2'),oldIndex);
assert.equal(store.getItem('wenju_session_v2_a'),oldBody);
assert.doesNotMatch(app.notice,/已新建|已保存/);
repair();app.retrySave();assert.equal(app.saveError,'');
assert.deepEqual(new AppState(store).matrix,[7,2,7,2]);
console.log('PASS atomic session + index rollback, no false success after failed edit, create, switch, delete or rename');
app.applyMatrix([1,2,2,4],[0,1,0,0]);app.undo();
app.panX=45;app.studioZoom=1.65;app.draft='只在甲中';app.dimensionMode='3D';
const space=[3,0,0,0,4,0,0,0,5];app.setSpatialMatrix(space);
app.backend.trajectory.recordSession({trace_id:'audit-a',query:'甲'});
assert.ok(app.switchSession('b'));
assert.deepEqual(app.ink,[]);assert.deepEqual(app.spaceMatrix,[]);assert.equal(app.draft,'');
assert.equal(app.canUndo,false);assert.equal(app.canRedo,false);assert.equal(app.backend.trajectory.exportToJSONL(),'');
app.applyMatrix([4,0,0,5]);app.pushInkStroke([[3,1],[3,2]]);app.draft='乙';app.saveNow();
app=new AppState(store);assert.equal(app.activeSessionId,'b');assert.equal(app.draft,'乙');
app.undo();assert.deepEqual(app.matrix,[1,0,0,1]);app.redo();assert.deepEqual(app.matrix,[4,0,0,5]);
assert.ok(app.switchSession('a'));assert.deepEqual(app.matrix,[7,2,7,2]);assert.equal(app.canRedo,true);
assert.equal(app.studioZoom,1.65);assert.equal(app.panX,45);assert.equal(app.draft,'只在甲中');
assert.deepEqual(app.ink,[[[1,2],[3,4]]]);assert.deepEqual(app.spaceMatrix,space);assert.equal(app.dimensionMode,'3D');
assert.ok(app.backend.trajectory.exportToJSONL().includes('audit-a'));app.redo();
assert.deepEqual(app.reference,[0,1,0,0]);assert.deepEqual(app.matrix,[1,2,2,4]);
console.log('PASS session-specific matrix, 3D, ink, reference, viewport, draft, replay cursor, undo/redo and audit');
const experiments=new Map();
for(let i=0;i<26;i++){
  assert.ok(app.newSession('独立实验 '+i));
  app.applyMatrix([i+1,0,0,1]);experiments.set(app.activeSessionId,i);
}
app=new AppState(store);
assert.equal(app.sessions.length,30);
for(const [id,i] of experiments) {
  assert.ok(app.switchSession(id));assert.deepEqual(app.matrix,[i+1,0,0,1]);
  assert.equal(app.sessions.find(s=>s.id===id).title,'独立实验 '+i);
}
assert.ok(app.switchSession('a'));assert.ok(app.renameSession('a','带汉字的实验 🌍'));
assert.equal(new AppState(store).sessions.find(s=>s.id==='a').title,'带汉字的实验 🌍');
assert.ok(!app.renameSession('a','    '));
assert.ok(app.deleteSession('b'));assert.equal(store.getItem('wenju_session_v2_b'),null);
console.log('PASS 26 new sessions plus 4 migrated sessions across restart, rename and delete');

app.backend.engine.run=async t=>{await app.setObservation([3,2,6,4],[],null);return {content:'观察直线',messages:[],mode:'model',reasoning:''};};
app.projectCode('<svg></svg>','svg','坐标');
await app.submit('记录分支',[]);
const anchor=app.chatMessages.at(-1);assert.equal(anchor.text,'观察直线');assert.ok(anchor.frameIndex>=0);
app.applyMatrix([9,0,0,8]);app.projectCode('<svg>later</svg>','svg','坐标');
app.saveNow();app=new AppState(store);
assert.ok(app.forkSessionFromMessage(anchor.id));
assert.deepEqual(app.matrix,[3,2,6,4]);assert.equal(app.artifacts[0].code,'<svg></svg>');
assert.equal(app.canRedo,false);assert.equal(app.canUndo,false);
assert.ok(app.switchSession('a'));assert.deepEqual(app.matrix,[9,0,0,8]);assert.equal(app.artifacts[0].code,'<svg>later</svg>');
assert.ok(app.forkSessionFromMessage('early'));assert.deepEqual(app.matrix,[1,0,0,1]);assert.equal(app.artifacts.length,0);
assert.match(app.notice,/没有画布快照/);
const single=fixture();const one=new AppState(single.store);assert.equal(one.deleteSession(one.activeSessionId),false);
assert.equal(one.sessions.length,1);single.db.close();
console.log('PASS reply-time frame and artifact version, legacy fallback, last-session protection');
assert.ok(app.switchSession('a'));
app.applyMatrix([2,5,1,0]);app.undo();
app.draft='PRIVATE_UNSENT';app.messages.push({role:'system',content:'PRIVATE_SYSTEM'});
app.backend.trajectory.recordSession({trace_id:'hidden-audit',query:'PRIVATE_TRACE'});
const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l+sAAAAASUVORK5CYII=';
app.chatMessages[0].images=[pixel];app.addArtifact(pixel,'带附图的实验','1×1');app.showHarbor();app.moveHarbor(-17,true);
const raw=app.exportExperiment();
assert.doesNotMatch(raw,/PRIVATE_UNSENT|PRIVATE_SYSTEM|PRIVATE_TRACE|wenju-native-team/);
const other=fixture();let next=new AppState(other.store);
assert.ok(next.importExperiment(raw));
const importedId=next.activeSessionId;
assert.equal(next.stageMode,'canvas');assert.equal(next.artifacts[0].versions.length,2);
assert.equal(next.artifacts[1].url,pixel);assert.equal(next.chatMessages[0].images[0],pixel);
assert.equal(next.draft,'');assert.equal(next.harborTick,-17);assert.equal(next.labBook.open && next.labBook.active==='harbor',true);
assert.equal(next.index,app.index);assert.ok(next.canRedo);assert.deepEqual(next.matrix,app.matrix);
assert.deepEqual(next.ink,app.ink);assert.deepEqual(next.spaceMatrix,app.spaceMatrix);
next=new AppState(other.store);assert.equal(next.activeSessionId,importedId);
assert.equal(next.importExperiment(raw),false);assert.equal(next.sessions.length,2);
assert.match(next.notice,/已导入过/);next.redo();assert.deepEqual(next.matrix,[2,5,1,0]);
for(const mutate of [p=>p.replay.currentIndex=9999,p=>p.board.matrix[0]++,p=>p.board.spaceMatrix=[1],p=>p.replay.snapshots[0].matrixState=null,
  p=>p.board.harborTick=41,p=>p.turns[0].images=['https://invalid.example/image.png'],p=>p.board.artifacts[0].url='file:///private',
  p=>p.board.ink=[[[1]]],p=>p.turns[0].frameIndex=12345,p=>p.board.pechdtStage='oops',p=>p.format='unsupported']){
  const data=JSON.parse(raw);mutate(data);
  assert.throws(()=>next.importExperiment(JSON.stringify(data)));
  assert.equal(next.activeSessionId,importedId);assert.equal(next.sessions.length,2);
}
assert.throws(()=>next.importExperiment('{'));assert.throws(()=>next.importTrajectory('{}'));
const ref=app.backend.trajectory.exportJSON();
assert.ok(next.importTrajectory(ref));assert.equal(next.sessions.length,3);
assert.deepEqual(next.matrix,app.matrix);assert.equal(next.index,app.index);
assert.ok(next.switchSession(importedId));assert.deepEqual(next.matrix,[2,5,1,0]);
const files=production('model/StudioFiles',{pickTextFile:async()=>'',saveTextFile:async()=>false},'StudioFiles');
const ops=new files(next,{});next.notice='';
await ops.action('openExperiment');await ops.action('saveExperiment');await ops.action('import');
assert.equal(next.notice,'');assert.equal(next.activeSessionId,importedId);assert.equal(next.sessions.length,3);
next.showHarbor();next.moveHarbor(-21);next.citeExperiment();
const quoted=next.draft;
assert.equal(harbor.quotedHarborTick(quoted),-21);
next.moveHarbor(30);next.revisitLab(quoted);
assert.equal(next.harborTick,-21);assert.equal(next.labBook.open && next.labBook.active==='harbor',true);
const reopened=new AppState(other.store);assert.equal(reopened.harborTick,-21);assert.equal(reopened.draft,quoted);
other.db.close();db.close();
console.log('PASS portable pack across databases, pictures, versions, cursor, duplicate, isolation, bad inputs, picker cancellation and v3 import');
await boardSessionCases(AppState,fixture);
