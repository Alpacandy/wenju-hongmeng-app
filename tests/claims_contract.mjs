import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
import {verifyMathClaim} from '../entry/src/main/ets/model/MathClaims.ts';
const root=process.argv[2]||'C:/Alpaca/teachagent';
const {VerifyMathClaimSkill}=createRequire(import.meta.url)(path.join(root,'js/skills/VerifyMathClaimSkill.js'));
const web=new VerifyMathClaimSkill();
let seed=4963957;
function next(){seed=seed*48271%2147483647;return seed;}
function mat(m,n){return Array.from({length:m},()=>Array.from({length:n},()=>{
  const value=next()%11-5;
  return next()%7===0?String(value)+'/'+(next()%5+1):value;
}));}
let count=0;
async function compare(input){
  const res=verifyMathClaim(input), expected=await web.execute(input);
  assert.deepEqual([res.verdict,res.verified,res.scope,res.claimId],
    [expected.verdict,expected.verified,expected.scope,expected.claimId],JSON.stringify([input,res,expected]));
  for(const key of ['diagonal','rank','nullity','sum','cols','detA','detB','detSum','sumOfDets','commutator','rightKernelResidual','leftKernelResidual']){
    assert.deepEqual(res.evidence?.[key],expected.evidence?.[key],key);
  }
  assert.equal(!!res.counterexample,res.verdict==='disproved');
  count++;
}
for (const claim of ['det_additive','ab_commutes','秩-零化度定理','unknown','upper_triangular_eigenvalues','orthogonal_subspaces']){
  await compare({claim});
}
for(let m=1;m<=6;m++)for(let n=1;n<=6;n++)for(let i=0;i<7;i++){
  const a=mat(m,n);
  if(i===0)a[0].fill(0);
  if(i===1&&m>1)a[1]=a[0].slice();
  for(const claim of ['rank_nullity','orthogonal_subspaces']){
    await compare({claim,matrix_elements:a});
  }
  if(m===n){
    const b=mat(m,n);
    for(const claim of ['det_additive','ab_commutes']){
      await compare({claim,matrix_a:a,matrix_b:b});
    }
    await compare({claim:'upper_triangular_eigenvalues',matrix_elements:a});
    await compare({claim:'上三角矩阵特征值定理',matrix_elements:a.map((r,k)=>r.map((v,j)=>j<k?0:v))});
  }
}
for(const args of [
  {claim:'ab_commutes',matrix_a:[[1,0],[0,1]],matrix_b:[[1,2],[2,3]]},
  {claim:'det_additive',matrix_a:[[1,0],[0,1]],matrix_b:[[0,0],[0,0]]},
  {claim:'det_additive',matrix_a:[[1,0],[0,1]]},
  {claim:'rank_nullity',matrix_elements:[[.1,.2],[.2,.4]]},
  {claim:'orthogonal_subspaces',matrix_elements:[['1/3','-1/2','0/1'],[0,0,1]]}
])await compare(args);
for(const a of [[[NaN]],[[Infinity]],[['1/0']],[[2,3],[0]],[['one']],[],[[1e298]]]){
  const result=verifyMathClaim({claim:'rank_nullity',matrix_elements:a});
  assert.equal(result.verdict,'inconclusive');assert.equal(result.verified,null);
}
console.log('PASS',count,'Web claim comparisons with fractions, counterexamples, unsupported claims and exact residuals');
