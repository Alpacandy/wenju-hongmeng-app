import assert from 'node:assert/strict';
import {boardInput,canCheck,checkChoices,checkBoard,exactRows,checkQuestion} from '../entry/src/main/ets/model/BoardCheck.ts';
import {labs,newEntry} from '../entry/src/main/ets/model/Labs.ts';
import {eigenSystem} from '../entry/src/main/ets/model/Spectral.ts';
import {decompose} from '../entry/src/main/ets/model/Decomposition.ts';
let count=0;
for(const spec of labs){
  const e=newEntry(spec.id);
  if(!canCheck(e.id)){assert.throws(()=>boardInput([],e));continue;}
  for(const tick of new Set([e.tick,...spec.stops,spec.min,spec.max])){
    e.tick=tick;
    for(const mode of e.id==='order'?['A','B','AB','BA']:['A']){
      const copy=structuredClone(e);
      const args=boardInput([],e,mode);
      const options=checkChoices(args);
      for(const method of options){
        const result=checkBoard(args,method.id);
        assert.equal(result.error,undefined,[spec.id,tick,method.id,result.error].join(':'));
        assert.ok(result.lines.length && result.headline && result.detail);
        assert.ok(!/undefined|NaN|Infinity/.test(JSON.stringify(result)));
        assert.ok(checkQuestion(args,result).includes(result.headline));
        count++;
      }
      assert.deepEqual(e,copy);
    }
  }
}
assert.equal(labs.filter(s=>canCheck(s.id)).length,17);
const slide=newEntry('map');
slide.values[0]='-1/3';slide.values[1]='1/7';slide.tick=25;
assert.deepEqual(exactRows(boardInput([],slide).matrix),[['2/3','1/28'],['0','1']]);
slide.values=['1','0','0','1/10000000000',...slide.values.slice(4)];slide.tick=100;
assert.match(checkBoard(boardInput([],slide),'rank').detail,/精确秩为 2/);
const order=newEntry('order');
assert.deepEqual(exactRows(boardInput([],order,'AB').matrix),[['0','-1'],['1','1']]);
assert.deepEqual(exactRows(boardInput([],order,'BA').matrix),[['1','-1'],['1','0']]);
assert.match(checkBoard(boardInput([],order),'rank').lines.at(-1).text,/反例/);
const e=newEntry('exact23'),under=boardInput([],e);
const fit=checkBoard(under,'fit');
assert.equal(fit.headline,'残差长度   0');assert.equal(fit.lines[1].text,'(2/3, 7/3, 5/3)');
assert.match(fit.lines[4].text,/Aᵀr = \(0, 0, 0\)/);
assert.ok(checkBoard(under,'plu').error);
assert.equal(checkChoices(under).some(o=>o.id==='eigen'),false);
for(const bad of [[[1,2],[3,4,5]],[[1]],[[1,NaN],[0,1]],[[1,2],[0,Infinity]],[[1e-300,0],[0,1]],[[10000000,0],[0,1]]]){
  assert.throws(()=>decompose(bad));assert.throws(()=>eigenSystem(bad));
}
assert.throws(()=>boardInput([0,1,2]));assert.throws(()=>boardInput([0,1,NaN,1]));
assert.equal(checkBoard(boardInput([0,-1,1,0]),'eigen').headline,'仅在复数域可对角化');
assert.equal(checkBoard(boardInput([1,1,0,1]),'eigen').headline,'不可对角化');
assert.equal(checkBoard(boardInput([1,0,0,0,1,0,0,0,1]),'form').headline,'正定');
console.log('PASS',count,'offline board results across 17 labs, snapshots, order variants, rank tolerance and unsupported shapes');
