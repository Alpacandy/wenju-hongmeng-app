// Execute the production ArkTS service logic with host SQLite and controlled platform adapters.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
function service(name,bindings,exports) {
  const file=new URL('../entry/src/main/ets/model/'+name+'.ets',import.meta.url);
  const source=readFileSync(file,'utf8').replace(/^import .*;$/gm,'').replace(/^export type \{[^\n]+ from [^\n]+;$/gm,'').replace(/^export /gm,'');
  return Function(...Object.keys(bindings),stripTypeScriptTypes(source)+'\nreturn {'+exports+'}')( ...Object.values(bindings));
}
const db=new DatabaseSync(':memory:');
const adapter={
  executeSync(sql,args=[]) {
    assert.doesNotMatch(sql,/^\s*WITH\b/i,'RdbStore.executeSync rejects a leading WITH in this migration');
    db.prepare(sql).run(...args);
  },
  beginTransaction(){db.exec('BEGIN');},commit(){db.exec('COMMIT');},rollBack(){db.exec('ROLLBACK');},
  querySqlSync(sql,args=[]){const rows=db.prepare(sql).all(...args);let i=-1;return {rowCount:rows.length,goToNextRow:()=>++i<rows.length,
    getString:index=>Object.values(rows[i])[index],close(){}};}
};
const {Archive}=service('Archive',{relationalStore:{SecurityLevel:{S2:2},getRdbStore:async()=>adapter}},'Archive');
const archive=await Archive.open({});
const item={key:'wenju_dialogue',value:JSON.stringify('好'.repeat(32766)+'🌍'.repeat(70000))};
assert.throws(()=>archive.restore([item,{key:'invalid',value:'[]'}]));
assert.equal(db.prepare('SELECT count(*) AS n FROM state_parts').get().n,0);
assert.deepEqual(archive.restore([item]),[item]);
assert.deepEqual(archive.restore([{...item,value:'[]'}]),[item]);
assert.ok(db.prepare('SELECT count(*) AS n FROM state_parts').get().n>4);
db.exec("CREATE TRIGGER fail_part BEFORE INSERT ON state_parts WHEN NEW.part=1 BEGIN SELECT RAISE(ABORT,'out of space'); END");
assert.throws(()=>archive.write({...item,value:JSON.stringify('x'.repeat(80000))}),/out of space/);
assert.deepEqual(archive.restore([]),[item]);db.exec('DROP TRIGGER fail_part');
db.prepare('INSERT INTO state VALUES (?,?)').run('wenju_workspace_files',item.value);
assert.equal(archive.restore([]).find(i=>i.key==='wenju_workspace_files').value,item.value);
archive.write({...item,value:'[]'});assert.equal(archive.restore([])[0].value,'[]');const keys=['wenju_trajectory_archive','wenju_trajectories','wenju_workspace_files','wenju_dialogue',
  'wenju_cognitive_profile_v2','wenju_agent_config','wenju_model_client_config','wenju_discovered_models','prompt_dock_access_level'];
for(const key of keys) {archive.setItem(key,JSON.stringify(key));assert.equal(archive.getItem(key),JSON.stringify(key));}
assert.deepEqual(archive.restore([]).map(row=>row.key).sort(),keys.slice().sort());
assert.throws(()=>archive.setItem('invalid','[]'));assert.throws(()=>archive.getItem('invalid'));
db.close();
console.log('PASS SQLite migration, repeat launch, Unicode chunks, interrupted write rollback');

const secret='internal-test-credential', input={id:'net-1',endpoint:'https://api.siliconflow.cn/v1/chat/completions',
  body:'{}',credential:'wenju-native-team'};
const nativeUtil={TextDecoder:{create:()=>{const d=new TextDecoder();return {decodeToString:(...args)=>d.decode(...args)};}}};
let handle;
function fakeHttp(){
  const listeners={};let success;
  handle={on:(name,cb)=>listeners[name]=cb,requestInStream:(_url,opts)=>{handle.options=opts;return new Promise(r=>success=r);},
    data:bytes=>listeners.dataReceive(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),
    status:n=>success(n),end:()=>listeners.dataEnd(),header:()=>listeners.headersReceive({'content-type':'text/event-stream'}),
    destroy:()=>handle.closed=true};
  return handle;
}
const {ModelTransport}=service('Transport',{http:{createHttp:fakeHttp,RequestMethod:{POST:'POST',GET:'GET'}},url:{URL:{parseURL:v=>new URL(v)}},
  util:nativeUtil,TEAM_KEY:secret},'ModelTransport');
const transport=new ModelTransport();
for (const earlyStatus of [true,false]){
  const messages=[];
  const pending=transport.send(input,m=>messages.push(m));
  assert.equal(handle.options.maxRedirects,0);assert.equal(handle.options.header.Authorization,'Bearer '+secret);
  handle.header();
  if(earlyStatus){handle.status(200);await pending;}
  for(const byte of new TextEncoder().encode('分片 '+secret+' 结束'))handle.data(Uint8Array.of(byte));
  handle.end();if(!earlyStatus)handle.status(200);
  await pending;
  assert.equal(messages.filter(m=>m.kind==='sse').map(m=>m.data).join(''),'分片 [凭据已隐藏] 结束');
  assert.equal(messages.at(-1).status,200);assert.ok(handle.closed);
}
const invalid=[];
await transport.send({...input,endpoint:'https://other.example/v1/chat/completions'},e=>invalid.push(e));
assert.equal(invalid[0].kind,'netError');
const insecure=[];
await transport.send({...input,endpoint:'http://personal.example/v1/chat/completions',credential:'personal'},e=>insecure.push(e));
assert.equal(insecure[0].kind,'netError');
const modelMsgs=[];
const modelPending=transport.send({id:'net-models',endpoint:'https://api.deepseek.com/models',body:'',credential:'personal',method:'GET'},m=>modelMsgs.push(m));
assert.equal(handle.options.method,'GET');
assert.equal(handle.options.extraData,undefined);
assert.equal(handle.options.header.Authorization,'Bearer personal');
handle.data(new TextEncoder().encode('{"object":"list","data":[{"id":"deepseek-flash"}]}'));
handle.end();handle.status(200);await modelPending;
assert.ok(modelMsgs.some(m=>m.kind==='chunk' && m.data.includes('deepseek-flash')));
const msgs=[];const pending=transport.send({...input,endpoint:'https://personal.example/v1/images/generations',credential:'personal'},
  m=>msgs.push(m));
assert.equal(handle.options.header.Authorization,'Bearer personal');
transport.cancel(input.id);handle.status(200);handle.end();await pending;
assert.deepEqual(msgs,[]);assert.ok(handle.closed);
console.log('PASS native model transport policy, cancellation, UTF-8, credential filtering and both HTTP completion orders');

let content,position=0,cancel=false;let opened=0,closed=0;
const fs={OpenMode:{CREATE:1,WRITE_ONLY:2,TRUNC:4,READ_ONLY:8},
  open:async(_uri,mode)=>{opened++;position=0;if(mode&4)content=Buffer.alloc(0);return {fd:1};},
  close:async()=>{closed++;},fsync:async()=>{},stat:async()=>({size:content.length}),
  write:async(_fd,bytes)=>{const n=Math.min(9000,bytes.byteLength);content=Buffer.concat([content,Buffer.from(bytes,0,n)]);return n;},
  read:async(_fd,bytes)=>{const n=Math.min(7000,bytes.byteLength,content.length-position);
    new Uint8Array(bytes).set(content.subarray(position,position+n));position+=n;return n;}};
const picker={DocumentViewPicker:class{async save(){return cancel?[]:['file'];}async select(){return cancel?[]:['file'];}}};
const files=service('Files',{fs,picker,util:{Base64Helper:class {decodeSync(v){return Buffer.from(v,'base64');}},
  TextEncoder:class {encodeInto(value){return new TextEncoder().encode(value);}}}},'pick,pickImages,saveText,readDocument,saveImage');
const value='矩阵🌍'.repeat(60000);
assert.ok(await files.saveText({},'实验.json',value));assert.equal(Buffer.from(await files.readDocument('file',1000000)).toString(),value);
cancel=true;assert.equal(await files.saveText({},'实验.json',''),false);assert.equal(await files.pick({},'测试'), '');
assert.deepEqual(await files.pickImages({}),[]);await assert.rejects(files.pickImages({},4));
assert.equal(opened,closed);assert.equal(opened,2);
cancel=false;
const png=Buffer.from([137,80,78,71,13,10,26,10]);
assert.ok(await files.saveImage({},'图','data:image/png;base64,'+png.toString('base64')));assert.deepEqual(content,png);
await assert.rejects(files.saveImage({},'图','data:image/png;base64,eA=='),/识别/);
console.log('PASS file picker cancellation and partial multi-chunk UTF-8 read/write');
