import { Fraction, homogeneous, parseFraction } from './ExactLab.ts';
import { success } from './Types.ts';
import type { ToolArgs, ToolOutcome } from './Types.ts';

type Entry=number|string;
const supported:string[]=['rank_nullity','det_additive','upper_triangular_eigenvalues','ab_commutes','orthogonal_subspaces'];
const names:string[]=['秩零化度定理','行列式可加性','上三角矩阵特征值定理','矩阵乘法交换律','四基本子空间正交补'];
const zero=new Fraction(BigInt(0));
const one=new Fraction(BigInt(1));
interface MatrixInput { matrixA:string[][];matrixB?:string[][]; }
interface Evidence {
  rank?:number; nullity?:number; cols?:number; sum?:number; isUpperTriangular?:boolean;
  diagonal?:string[]; eigenvalues?:string[]; shapeMatch?:boolean; commutator?:string[][];
  rightKernelResidual?:string[][]; leftKernelResidual?:string[][]; rightBasis?:string[][]; leftBasis?:string[][];
  detA?:string; detB?:string; detSum?:string; sumOfDets?:string; matrixA?:number[][];matrixB?:number[][];
}
interface Check {
  schema:string; claim:string; claimId:string|null; verdict:string; verified:boolean|null; scope:string;
  kernel?:string; numericDomain?:string; inputSnapshot?:MatrixInput; evidence?:Evidence; counterexample?:Evidence;
}
function readMatrix(a:Entry[][]):Fraction[][] {
  const n=a?.[0]?.length??0;
  if(!Array.isArray(a)||!a.length||a.length>6||!n||n>6||a.some((r:Entry[])=>!Array.isArray(r)||r.length!==n)){
    throw new Error('请给出至多六行六列、每行长度相同的矩阵。');
  }
  return a.map((r:Entry[])=>r.map((v:Entry):Fraction=>{
    if(typeof v==='string'?!/^[+-]?\d{1,20}\/[+-]?\d{1,20}$/.test(v):!Number.isFinite(v)){
      throw new Error('矩阵元素须为有限数值或分子分母各不超过 20 位的分数。');
    }
    return parseFraction(String(v));
  }));
}
function text(a:Fraction[][]):string[][] {
  return a.map((r:Fraction[])=>r.map((v:Fraction)=>v.text()));
}
function approximate(a:Fraction[][]):number[][] {
  return a.map((r:Fraction[])=>r.map((v:Fraction)=>v.value()));
}
export function exactDeterminant(a:Fraction[][]):Fraction {
  const m=a.map((r:Fraction[])=>r.slice());
  let det=one;
  for(let k=0;k<m.length;k++){
    let p=k;
    while(p<m.length&&!m[p][k].nonzero()){p++;}
    if(p===m.length){return zero;}
    if(p!==k){const tmp=m[k];m[k]=m[p];m[p]=tmp;det=det.neg();}
    const pivot=m[k][k];det=det.times(pivot);
    for(let i=k+1;i<m.length;i++){
      if(!m[i][k].nonzero()){continue;}
      const factor=m[i][k].over(pivot);
      for(let j=k+1;j<m.length;j++){m[i][j]=m[i][j].minus(factor.times(m[k][j]));}
    }
  }
  return det;
}
function scalar(a:Fraction[],b:Fraction[]):Fraction {
  let x=zero;
  for(let i=0;i<a.length;i++){x=x.plus(a[i].times(b[i]));}
  return x;
}
function transpose(a:Fraction[][]):Fraction[][] {
  return a[0].map((_v:Fraction,j:number)=>a.map((r:Fraction[])=>r[j]));
}
function pairings(a:Fraction[][],basis:Fraction[][]):Fraction[][] {
  return a.map((r:Fraction[])=>basis.map((v:Fraction[])=>scalar(r,v)));
}
function vanishes(a:Fraction[][]):boolean {
  return a.every((r:Fraction[])=>r.every((v:Fraction)=>!v.nonzero()));
}
function answer(out:Check,verdict:string,detail:string,evidence?:Evidence):ToolOutcome {
  out.verdict=verdict;
  out.verified=verdict==='verified'?true:verdict==='disproved'?false:null;
  out.evidence=evidence;
  if(verdict==='disproved'){out.counterexample=evidence;}
  return success(out,detail);
}
export function verifyMathClaim(args:ToolArgs):ToolOutcome {
  const claim=(args.claim??'').trim();
  const key=claim.toLowerCase().replace(/[\s-]+/g,'_');
  const index=names.indexOf(key.replace(/_/g,''));
  const id=index>=0?supported[index]:key;
  const result:Check={schema:'claim-evidence/1',claim:claim,claimId:supported.includes(id)?id:null,
    verdict:'inconclusive',verified:null,scope:'none'};
  if(!result.claimId){return answer(result,'unsupported','此处只核验工具列出的五种命题，其他命题需要另行推导。');}
  const binary=id==='ab_commutes'||id==='det_additive';
  const rawA=args.matrix_elements??args.matrix_a,rawB=args.matrix_b;
  const example=binary&&!rawA&&!rawB;
  if(!rawA&&!example){return answer(result,'inconclusive','缺少矩阵 A。');}
  if(binary&&!rawB&&!example){return answer(result,'inconclusive','请再给出同阶方阵 B。');}
  const det=id==='det_additive';
  const inputA:Entry[][]=rawA??(det?[[1,0],[0,1]]:[[1,1],[0,1]]);
  const inputB:Entry[][]=rawB??(det?[[1,0],[0,1]]:[[1,0],[0,0]]);
  let a:Fraction[][],b:Fraction[][];
  try{
    a=readMatrix(inputA);b=binary?readMatrix(inputB):[];
  }catch(err){return answer(result,'inconclusive','未能核验。'+(err as Error).message);}
  result.kernel='Fraction';
  result.scope=example?'counterexample-fixture':'provided-input';
  result.inputSnapshot={matrixA:text(a),matrixB:binary?text(b):undefined};
  result.numericDomain=inputA.concat(binary?inputB:[]).some((r:Entry[])=>r.some((v:Entry)=>typeof v==='string'))?
    'exact-rational-input':'exact-decimal-input';
  if(id==='rank_nullity'){
    const h=homogeneous(a),cols=a[0].length,sum=h.rank+h.basis.length;
    return answer(result,sum===cols?'verified':'inconclusive','仅核验所给矩阵。秩 '+h.rank+' 加零度 '+h.basis.length+' 等于列数 '+cols+'。',
      {rank:h.rank,nullity:h.basis.length,cols:cols,sum:sum,rightBasis:text(h.basis)});
  }
  if(id==='upper_triangular_eigenvalues'){
    if(a[0].length!==a.length||a.some((r:Fraction[],i:number)=>r.some((x:Fraction,j:number)=>j<i&&x.nonzero()))){
      return answer(result,'inconclusive','给定矩阵并非上三角方阵。',{isUpperTriangular:false});
    }
    const d=a.map((r:Fraction[],i:number)=>r[i].text());
    return answer(result,'verified','该上三角矩阵的特征多项式由对角因子相乘得到，特征值为 '+d.join('、')+'。',
      {isUpperTriangular:true,diagonal:d,eigenvalues:d.slice()});
  }
  if(id==='orthogonal_subspaces'){
    const at=transpose(a),right=homogeneous(a),left=homogeneous(at);
    const r=pairings(a,right.basis),l=pairings(at,left.basis);
    return answer(result,vanishes(r)&&vanishes(l)?'verified':'inconclusive','只检验给定矩阵的行空间与核空间、列空间与左核空间的正交关系。',
      {rank:right.rank,rightKernelResidual:text(r),leftKernelResidual:text(l),rightBasis:text(right.basis),leftBasis:text(left.basis)});
  }
  if(a.length!==a[0].length || b.length!==b[0].length || a.length!==b.length){
    return answer(result,'inconclusive','请提供两个同阶方阵。',{shapeMatch:false});
  }
  const evidence:Evidence={matrixA:approximate(a),matrixB:approximate(b)};
  if(det){
    const da=exactDeterminant(a),db=exactDeterminant(b);
    const ds=exactDeterminant(a.map((r:Fraction[],i:number)=>r.map((v:Fraction,j:number)=>v.plus(b[i][j]))));
    evidence.detA=da.text();evidence.detB=db.text();evidence.detSum=ds.text();evidence.sumOfDets=da.plus(db).text();
    if(ds.minus(da.plus(db)).nonzero()){
      return answer(result,'disproved','反例中 det(A + B) = '+evidence.detSum+'，而 det(A) + det(B) = '+evidence.sumOfDets+'。',evidence);
    }
    return answer(result,'inconclusive','这组矩阵满足等式，单个例子无法证明普遍可加性。',evidence);
  }
  const ab=pairings(a,transpose(b)),ba=pairings(b,transpose(a));
  const difference=ab.map((r:Fraction[],i:number)=>r.map((v:Fraction,j:number)=>v.minus(ba[i][j])));
  evidence.commutator=text(difference);
  return vanishes(difference)?answer(result,'inconclusive','这组矩阵可以交换，单个例子无法证明普遍交换律。',evidence):
    answer(result,'disproved','该组矩阵使 AB − BA 非零，构成反例。',evidence);
}
