import {createRequire} from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {labs,newEntry,labTag,quotedLab,observe,putLab,initialLabs,cleanLabs,labEntry} from '../entry/src/main/ets/model/Labs.ts';
import {Landscape} from '../entry/src/main/ets/model/Landscape.ts';
import {exactToken,equationData,eliminate,leastSquares} from '../entry/src/main/ets/model/ExactLab.ts';
import {landscape,pack} from '../tools/prepare-landscape.mjs';
import {blankSession} from '../entry/src/main/ets/store/SessionRepository.ts';
import {encodeExperiment,decodeExperiment} from '../entry/src/main/ets/store/ExperimentPack.ts';
import {TrajectoryRecorder} from '../entry/src/main/ets/service/TrajectoryRecorder.ts';
import {angularTick,sideBySide,rotate,fromScreen,project,sphereRadius,spherePick,solidFrame,pickFace} from '../entry/src/main/ets/model/LabProjection.ts';
import {mappingView,vectorSet,map2,labReading} from '../entry/src/main/ets/model/LabReadings.ts';
const web=createRequire(import.meta.url)(path.resolve(process.argv[2]||'C:/Alpaca/teachagent','js/artifacts/VisualLabs.js'));
const close=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<eps,'Expected '+b+', got '+a);
assert.deepEqual(web.createAll().map(x=>x.meta.visualLab),labs.slice(0,6).map(l=>l.id));
let checked=0, book=initialLabs();
for(const spec of labs){
  const e=newEntry(spec.id);
  const quote=labTag(e);
  assert.deepEqual(quotedLab('文字\n'+quote+' 提问'),e);
  assert.equal(quotedLab(quote.replace(spec.title,'陌生实验')),undefined);
  if(spec.group==='观察与发现'){
    for(let t=spec.min;t<=spec.max;t++){
      const expected=web.evaluate(spec.id,t),v=observe(spec.id,t);checked++;
      e.tick=t;
      assert.deepEqual(quotedLab(labTag(e)),e);
      if(e.id==='rank'){assert.deepEqual(v.vector,expected.scales);assert.equal(v.value,expected.rank);}
      if(e.id==='mirror'){assert.equal(v.value,expected.det);assert.equal(v.secondary,expected.area);}
      if(e.id==='walk'){close(v.vector[0],expected.end[0]);close(v.vector[1],expected.end[1]);close(v.value,expected.distance);close(v.secondary,6);}
      if(e.id==='basis'){close(v.vector[0],expected.coordinates[0]);close(v.vector[1],expected.coordinates[1]);close(Math.hypot(...v.vector),5);}
      if(e.id==='harbor'){close(v.value,expected.distance);close(v.secondary,expected.offset);}
      if(e.id==='mountain'){assert.equal(v.value,expected.layers);assert.deepEqual(v.vector,expected.shape);}
    }
    for(const bad of [spec.min-1,spec.max+1,.5,NaN,Infinity])assert.throws(()=>observe(spec.id,bad));
  }
  book=putLab(book,e);e.tick=999;
  assert.notEqual(labEntry(book).tick,999);
}
assert.equal(checked,1073);assert.deepEqual(cleanLabs(book),book);
assert.equal(labs.length,22);assert.equal(new Set(labs.map(l=>l.id)).size,22);
assert.equal(quotedLab('【旋转坐标 · 坐标轴转角 270°】'),undefined);
assert.equal(quotedLab('【三元方程组 · 增广矩阵 · 1,2,3】'),undefined);
assert.equal(quotedLab('【图像重建 · 保留层数 3.4 层】'),undefined);
assert.equal(quotedLab('【球体 · 视图缩放 100% · 2,0,1 · 视角 -0.62,0.4】'),undefined);
console.log('PASS 22 lab specifications and round-trip references, 1073 slider positions against Web, corrupt values rejected');

for(const [w,h] of [[824,560],[400,788],[512,500],[620,880]]){
  const horizontal=sideBySide(w,h),x=horizontal?w/4:w/2,y=horizontal?h/2:h/4;
  for(let a=0;a<=180;a++){
    const rad=a*Math.PI/180;
    assert.equal(angularTick(x+40*Math.cos(rad),y-40*Math.sin(rad),w,h,'svd',107),a);
  }
  assert.equal(angularTick(x,y,w,h,'svd',107),107);
  assert.equal(angularTick(w*.75,h*.75,w,h,'svd',94),94);
  assert.equal(angularTick(w*.5,h*.7,w,h,'walk',23),90);
  assert.equal(angularTick(w*.5+50,h*.5-50,w,h,'basis',12),45);
  const ball=newEntry('sphere');
  for(let i=0;i<100;i++){
    ball.pitch=i/40-1.25;ball.yaw=i/8;ball.tick=55+i%96;
    const r=sphereRadius(ball,w,h),dx=.83*Math.sin(i),dy=.42*Math.cos(i*7);
    const point=spherePick(w/2+dx*r,h/2-dy*r,w,h,ball);
    assert.ok(Math.abs(Math.hypot(...point)-1)<1e-12);
    const restored=project(point,ball,w,h,r);
    assert.ok(Math.hypot(restored[0]-w/2-dx*r,restored[1]-h/2+dy*r)<1e-10);
    const v=fromScreen(rotate([1,2,3],ball.yaw,ball.pitch),ball.yaw,ball.pitch);
    assert.ok(Math.hypot(v[0]-1,v[1]-2,v[2]-3)<1e-12);
  }
  assert.deepEqual(spherePick(0,0,w,h,ball),[]);
  const cube=newEntry('cube');cube.yaw=0;cube.pitch=0;
  const frame=solidFrame(cube,w,h);
  assert.equal(pickFace(w/2,h/2,frame),0);
  assert.equal(pickFace(0,0,frame),-1);
}
for(const [A,rank] of [[[0,0,0,0],0],[[1,2,-2,-4],1],[[1,2,3,4],2]]){
  const e=newEntry('map');e.values.splice(0,4,...A.map(String));e.values[10]='2';
  const v=mappingView(e);
  assert.equal(v.rank,rank);
  if(rank===1){assert.equal(Math.hypot(...map2(A,v.nullDirection)),0);}
  e.values[10]='3';const combine=mappingView(e);
  assert.deepEqual(combine.output,map2(A,combine.p).map((c,i)=>c+map2(A,combine.q)[i]));
  const svd=newEntry('svd');svd.values=A.map(String);
  assert.ok(labReading(svd).value.includes('×'));
  assert.deepEqual(vectorSet(svd)[1],map2(A,vectorSet(svd)[0]));
}
console.log('PASS sphere and cube picking, 724 angles across layouts, rank, kernel, linear combinations and ellipse output');

const raw=fs.readFileSync(new URL('../entry/src/main/resources/rawfile/labs/landscape.f64',import.meta.url));
assert.deepEqual(raw,pack());
const image=new Landscape(new Uint8Array(raw)),A=landscape(),rebuild=web.decompose(A,128,240);
let max=0,last=Infinity, rms=0;
for(const count of [...Array.from({length:128},(_,i)=>i+1),1,37,11,86,128]){
  const expected=rebuild(count),actual=image.reconstruct(count);
  let norm=0,err=0;
  for(let j=0;j<A.length;j++){
    max=Math.max(Math.abs(expected[j]-actual[j]),max);
    norm+=A[j]**2;err+=(actual[j]-A[j])**2;
  }
  const pct=100*Math.sqrt(err/norm);
  rms=Math.max(rms,Math.abs(pct-image.error(count)));
  if(count===1)last=Infinity;
  if(count>1 && count<128 && count===Math.round(last?.k)+1)assert.ok(pct<=last.pct+1e-12);
  last={k:count,pct};
  assert.equal(image.rgba(count).byteLength,128*240*4);
}
assert.ok(max<1e-10 && rms<1e-8);assert.ok(last.pct<1e-8);
assert.throws(()=>image.rgba(129));assert.throws(()=>image.rgba(0));
assert.throws(()=>new Landscape(new Uint8Array(12)));
console.log('PASS 128 levels of 128×240 SVD, forward/backward sweep. Max pixel delta',max,'max residual percentage delta',rms);

for(const [t,v] of [['-2/3','-2/3'],['.005','1/200'],['1e-8','1/100000000'],['1/-5','-1/5'],['1.2e1','12'],['-2.','-2'],['-0','0']]) assert.equal(exactToken(t).text(),v);
for(const bad of ['21','-40/0','0/0','Infinity','2e-550','0x10','1//2','','--1','1.2/4'])assert.throws(()=>exactToken(bad));
const fmt=a=>a.map(q=>q.text());
const times=(a,x)=>a.map(row=>row.reduce((sum,v,i)=>sum.plus(v.times(x[i])),exactToken('0')));
for(const [id,fields,type] of [
  ['exact3',newEntry('exact3').values,'unique'],['exact32',newEntry('exact32').values,'unique'],
  ['exact23',newEntry('exact23').values,'family'],['system',['1','2','4','2','4','7'],'none'],
  ['system',['1','2','4','2','4','8'],'family'],['system',['0','0','0','0','0','0'],'family'],
  ['system',['1','1','2','1','1.000000000000000001','2.000000000000000001'],'unique']]){
  const {a,b}=equationData(id,fields);
  const sol=eliminate(a,b);assert.equal(sol.type,type);
  if(sol.type!=='none')assert.deepEqual(fmt(times(a,sol.particular)),fmt(b));
  for(const d of sol.basis)assert.ok(times(a,d).every(q=>!q.nonzero()));
  if(sol.type==='none')assert.ok(times([b],sol.witness)[0].nonzero());
}
let n=0,seed=1;
const rnd=()=>{seed=seed*16807%2147483647;return String(seed%7-3);};
for(const id of ['exact3','exact32','exact23','system','fit','projection']){
  for(let it=0;it<175;it++){
    const {a,b}=equationData(id,newEntry(id).values.map(rnd)),sol=eliminate(a,b);
    if(sol.type!=='none')assert.deepEqual(fmt(times(a,sol.particular)),fmt(b));
    else {
      const T=a[0].map((_,j)=>a.map(r=>r[j]));
      assert.ok(times(T,sol.witness).every(q=>!q.nonzero()));assert.ok(times([b],sol.witness)[0].nonzero());
    }
    assert.equal(sol.basis.length,a[0].length-sol.rank);
    for(const d of sol.basis)assert.ok(times(a,d).every(q=>!q.nonzero()));
    {
      const fit=leastSquares(a,b);
      assert.deepEqual(fmt(times(a,fit.x)),fmt(fit.fitted));
      assert.ok(fit.normal.every(v=>!v.nonzero()));
      for(const d of sol.basis)assert.equal(times([d],fit.x)[0].text(),'0');
    }
    n++;
  }
}
console.log('PASS rational inputs, exact elimination, contradiction certificates, minimum-norm projection,',n,'random systems');
const original=blankSession('lab-a','画板实验');
original.labBook=book;
const rec=new TrajectoryRecorder();
rec.record({matrixState:{elements:[[1,0],[0,1]]}});
original.trajectory=rec.exportJSON();
const blob=encodeExperiment(original), other=decodeExperiment(blob,'lab-b');
assert.deepEqual(other.labBook,book);
const stale=JSON.parse(blob);delete stale.board.labBook;
assert.equal(decodeExperiment(JSON.stringify(stale),'lab-c').labBook,undefined);
for(const fn of [b=>b.entries.push(b.entries[0]),b=>b.entries[0].tick=400,b=>b.active='fake',b=>b.entries[1].pitch=2,b=>b.entries.at(-1).values[0]='1/0']){
  const bad=JSON.parse(blob);fn(bad.board.labBook);
  assert.throws(()=>decodeExperiment(JSON.stringify(bad),'lab-d'));
}
console.log('PASS experiment bundle, old version compatibility, bad values and duplicates');
