import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {analyze,sameMatrix,solveSystem,zeroProduct,product,constructExperiment,experiments} from '../entry/src/main/ets/model/Matrix.ts';

const require = createRequire(import.meta.url);
const packaged = fileURLToPath(new URL('../entry/src/main/resources/rawfile/site',import.meta.url));
const baseline = process.argv[2] || packaged;
const {LinearAlgebraMathEngine: web} = require(path.resolve(baseline,'js/linearAlgebraEngine.js'));
const solver = web.solveSystem ? null : new (require(path.resolve(baseline,'js/skills/LinearSystemSolverSkill.js')).LinearSystemSolverSkill)();
const det = ([a,b,c,d]) => a*d-b*c;
const mul = ([a,b,c,d],[x,y]) => [a*x+b*y,c*x+d*y];
const residual = (m,x,b) => {
  assert.equal(x.length,2);
  const y=mul(m,x);
  assert.ok(Math.hypot(y[0]-b[0],y[1]-b[1])<=1e-12*(Math.hypot(...m)*Math.hypot(...x)+Math.hypot(...b)),JSON.stringify({m,x,b,y}));
};
function verifyKernel(m,basis,rank) {
  assert.equal(basis.length,2-rank);
  for (const v of basis) { assert.ok(Math.hypot(...v)>0); residual(m,v,[0,0]); }
  if(!rank) assert.notEqual(det(basis.flat()),0);
}
const inputs=[[1,0,0,1],[0,0,0,0],[1,2,2,4],[0,0,3,1],[1,1,0,2]];
let seed=27;
function integer(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%21-10;}
for(let i=0;i<120;i++){
  const a=integer(),b=integer(),c=integer(),d=integer();
  inputs.push(i%3===0?[a,b,c*a,c*b]:[a,b,c,d]);
}
let systems=0;
for(const m of inputs){
  const [a,b,c,d]=m, rank=det(m)!==0 ? 2 : m.some(Boolean) ? 1 : 0;
  const facts=analyze(m), ref=web.analyzeMatrix2x2(...m);
  assert.ok(facts.det===det(m) && ref.det===facts.det);
  assert.equal(facts.rank,rank);assert.equal(ref.rank,rank);
  verifyKernel(m,facts.nullBasis,rank);verifyKernel(m,ref.nullBasis,rank);
  const zero=zeroProduct(m), example=web.constructZeroProductCounterexample(...m);
  assert.equal(example.success,rank<2);
  assert.equal(zero.matrixB.length,rank<2?4:0);
  if(rank<2){
    assert.ok(Math.hypot(...zero.matrixB)>0);
    assert.ok(Math.hypot(...product(m,zero.matrixB))<1e-10);
  }
  const scalar=a===d && !b && !c;
  for(let i=1;i<experiments.length;i++) {
    const out=constructExperiment(m,experiments[i]), n=out.matrixB;
    const possible=[false,!scalar,rank>0,rank===2&&!scalar,true][i];
    assert.equal(n.length,possible?4:0,JSON.stringify({m,i,n}));
    if (!possible) continue;
    assert.deepEqual(out.product,product(m,n));
    if(i===1) assert.notDeepEqual(out.product,product(n,m));
    if(i===2) assert.notEqual(det(m.map((v,j)=>v+n[j])),det(m)+det(n));
    if(i===3) {assert.notEqual(det(n),0);assert.ok(out.residual>0);}
    if(i===4) assert.ok(analyze(out.product).rank<=Math.min(rank,analyze(n).rank));
  }
  for(const rhs of [[0,0],[1,2],[a,c]]) {
    const consistent=rank===2 || (rank===0 ? rhs.every(v=>!v) : a*rhs[1]===c*rhs[0] && b*rhs[1]===d*rhs[0]);
    const kind=!consistent?'INCONSISTENT':rank===2?'UNIQUE':'INFINITE';
    const result=solveSystem(m,rhs);
    assert.equal(result.solutionType,kind);
    if(consistent) {residual(m,result.particularSolution,rhs);verifyKernel(m,result.homogeneousBasis,rank);}
    else assert.equal(result.particularSolution,null);
    // B3 dereferences an empty row when both A and b are zero.
    if(web.solveSystem || rank || !consistent) {
      const rows=[m.slice(0,2),m.slice(2)];
      const old=solver ? await solver.execute({matrix_a:rows,vector_b:rhs}) : web.solveSystem(rows,rhs);
      assert.equal(old.solutionType,kind,JSON.stringify({m,rhs,kind,web:old.solutionType}));
      if(consistent) residual(m,old.particularSolution,rhs);
    }
    systems++;
  }
}
for(const k of [1e-95,1e-6,1,10,1e95]) {
  for (const delta of [0.99999e-5,1e-5,1.00001e-5,1e-6,1.00001e-6,2e-6]) {
    const m=[k,0,0,k*delta];
    const f=analyze(m), sol=solveSystem(m,[k,k*delta]);
    assert.equal(f.rank,2);assert.deepEqual(f.nullBasis,[]);
    assert.equal(sol.solutionType,'UNIQUE');assert.deepEqual(sol.particularSolution,[1,1]);
    assert.equal(zeroProduct(m).matrixB.length,0);
  }
  const m=[k,2*k,3*k,6*k];
  assert.equal(analyze(m).rank,1);
  assert.equal(solveSystem(m,[k,3*k]).solutionType,'INFINITE');
  assert.equal(solveSystem(m,[k,3.1*k]).solutionType,'INCONSISTENT');
}
assert.ok(!sameMatrix([1,0,0,0.000002],[1,0,0,0]));
assert.ok(sameMatrix([1,0,0,0.1+0.2],[1,0,0,0.3]));
assert.match(analyze([1,0,0,0.000002]).latex.det,/0\.000002$/);
assert.equal(solveSystem([0,0,0,0],[1e-60,0]).solutionType,'INCONSISTENT');
assert.deepEqual(solveSystem([1e-6,0,0,0],[1,0]).particularSolution,[1e6,0]);
assert.throws(()=>solveSystem([1,2,3,4],[NaN,0]));assert.throws(()=>analyze([1,2,3]));
console.log('PASS',inputs.length,'matrix comparisons,',systems,'systems, 30 scaled diagonals and 5 scaled rank-one systems');
