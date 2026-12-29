import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { checkedProblem, pastedProblem, photoMime, PhotoTranscription, problemModel }
  from '../entry/src/main/ets/model/ProblemIntake.ts';
import { hostedConfig, managed } from '../entry/src/main/ets/model/Hosted.ts';
import { ModelCatalog } from '../entry/src/main/ets/model/ModelCatalog.ts';
import { equationData } from '../entry/src/main/ets/model/ExactLab.ts';

const root=resolve(process.argv[2]||'C:/Alpaca/teachagent'),require=createRequire(import.meta.url);
const ref=require(resolve(root,'components/ProjectionPhotoIntake.js'));
const lesson=require(resolve(root,'js/artifacts/ProjectionLabLesson.js'));
const example='A=[[1,1],[2,-3]] b=[3,8]';
assert.deepEqual(pastedProblem(example),['1','1','3','2','-3','8']);
const tokens=['0','−1/3','−3/4','-20','3/4','2.5e-1','+.5','5/-2','0.125','+1','2.','19','-7','3/10','20'];
let total=0;
for(const prefix of ['','/projection '])for(const join of [' ',', ','; ']){
  for(let k=0;k<100;k++){
    const fields=Array.from({length:6},(_,j)=>tokens[(k*(j+5)+j*j+Math.floor(k/7))%tokens.length]);
    const [a,b,c,d,e,f]=fields;
    const text=prefix+'A = [['+a+','+b+'],['+c+'，'+d+']]'+join+'b=['+e+', '+f+']';
    const values=pastedProblem(text);
    const q=ref.parsePaste(text).spec,t=ref.draftToProblem(fields).spec;
    const cells=spec=>{
      const [a,b,c,d]=lesson.editValues(spec,'A'),[e,f]=lesson.editValues(spec,'b');
      return [a,b,e,c,d,f].map(v=>lesson.parseInputToken(v).text);
    };
    assert.deepEqual(values,cells(q));assert.deepEqual(values,cells(t));
    const data=equationData('projection',values);
    assert.deepEqual(data.b.map(v=>v.text()),[values[2],values[5]]);
    assert.deepEqual(data.a.flat().map(v=>v.text()),[values[0],values[1],values[3],values[4]]);
    total++;
  }
}
for(const bad of ['','A=[[a,b],[0,1]] b=[1,2]','b=[3,8]','A=[[1,2],[3,4]]',example+'; delete files',
  example.replace('-3','-21'),example.replace('-3','1/0'),example.replace('-3','1e2000'),example+' '.repeat(255),
  'A=[[1,1,1],[1,1,1]] b=[1,2]','A=[[1,0],[0,NaN]] b=[1,1]','A=[[1,1],[1,1]] b=[2,Infinity]']){
  assert.throws(()=>pastedProblem(bad));assert.throws(()=>ref.parsePaste(bad));
}
assert.throws(()=>checkedProblem(['','','','','','']),/第 1 行/);
assert.throws(()=>checkedProblem(['0','0','0','0','0','1\\/0']),/b 第 2 项/);
const input=new Uint8Array(25);input.set([137,80,78,71,13,10,26,10]);
assert.equal(photoMime(input),'png');
input.set([255,216,255]);assert.equal(photoMime(input),'jpeg');
input.set([82,73,70,70,0,0,0,0,87,69,66,80]);assert.equal(photoMime(input),'webp');
assert.throws(()=>photoMime(input.slice(0,11)));
assert.throws(()=>photoMime(new Uint8Array(4194305)));
assert.throws(()=>photoMime(new Uint8Array(100)));
for(const item of managed)assert.equal(!!problemModel(hostedConfig(item.id)),item.vision);
assert.equal(problemModel(ModelCatalog.getSiliconConfig()),'');
const data='data:image/png;base64,AAAA',job=new PhotoTranscription();
const client={config:hostedConfig('glm-5.4'),calls:[],aborted:[],
  chat(...args){this.calls.push(args);return new Promise(resolve=>this.finish=resolve)},
  abort(id){this.aborted.push(id)}};
await assert.rejects(job.read(client,'file:///never','GLM-5.4'),/本机/);
await assert.rejects(job.read(client,data,'Qwen4-Max'),/托管/);
assert.equal(client.calls.length,0);
const one=job.read(client,data,'GLM-5.4');
await assert.rejects(job.read(client,data,'GLM-5.4'),/重复/);
const late=client.finish;job.cancel();
assert.deepEqual(client.aborted,[client.calls[0][3]]);
const two=job.read(client,data,'GLM-5.4');
late(example);
await assert.rejects(one,/已取消/);
client.finish(example);
assert.deepEqual(await two,pastedProblem(example));
const three=job.read(client,data,'GLM-5.4');
client.finish(example+'<script>');
await assert.rejects(three,/格式检查/);
const four=job.read(client,data,'GLM-5.4');
client.config=hostedConfig('qwen4-max');
client.finish(example);
await assert.rejects(four,/已更改/);
assert.equal(client.calls.length,4);
for(const [messages,model,options] of client.calls){
  assert.equal(messages.length,1);assert.equal(messages[0].role,'user');
  assert.equal(messages[0].content.length,2);
  assert.deepEqual(messages[0].content[1],{type:'image_url',image_url:{url:data}});
  assert.equal(model,'glm-5.4');assert.deepEqual(options,{});
}
console.log('PASS',total,'Web matrix/RHS transcriptions, canonical fractions, image validation, no implicit network, cancellation, stale replies and invalid answers');
