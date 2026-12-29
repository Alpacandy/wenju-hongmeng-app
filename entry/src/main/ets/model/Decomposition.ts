// Numeric decompositions for the same bounded tables as Web. Residuals are
// recomputed from the inputs, never taken from an elimination pivot count.
import { dot, multiply, tableSize, transposeRows, unitTable } from './SmallMatrix.ts';

export interface PLU {
  P:number[][];L:number[][];U:number[][];swaps:number;det:number;steps:string[];residual:number;
}
export interface Inertia { p:number;q:number;r:number; }
export interface Form {
  isSymmetric:boolean;symmetryError:number;symmetricMatrix:number[][];leadingPrincipalMinors:number[];
  eigenvalues:number[];inertia:Inertia;definiteness:string;definitenessLabel:string;tolerance:number;
  choleskyL:number[][]|null;choleskyResidual:number|null;residual:number;
}
export interface Factorization {
  matrix:number[][];plu:PLU|null;quadraticForm:Form|null;residual:number;
}
export function squareOrder(a:number[][]):number {
  const n=tableSize(a);
  if(n!==a.length || n<2){throw new Error('请提供二阶至六阶方阵。');}
  for(const row of a){for(const v of row){
    if(v!==0 && Math.abs(v)<1e-40){throw new Error('矩阵的非零元素过小，请先统一放大数值。');}
  }}
  return n;
}
export function maxEntry(a:number[][]):number {
  let max=0;
  for(const row of a){for(const v of row){max=Math.max(max,Math.abs(v));}}
  return max;
}
function discrepancy(a:number[][],b:number[][]):number {
  let err=0;
  for(let i=0;i<a.length;i++){
    let sum=0;
    for(let j=0;j<a[i].length;j++){sum+=Math.abs(a[i][j]-b[i][j]);}
    err=Math.max(err,sum);
  }
  return err;
}
function pivoted(a:number[][]):PLU {
  const n=a.length,p=unitTable(n),l=unitTable(n),u=a.map((r:number[])=>r.slice()),steps:string[]=[];
  let swaps=0,det=1;
  for(let k=0;k<n;k++){
    let row=k;
    for(let i=k+1;i<n;i++){if(Math.abs(u[i][k])>Math.abs(u[row][k])){row=i;}}
    if(row!==k){
      const tmp=u[k];u[k]=u[row];u[row]=tmp;
      const oldP=p[k];p[k]=p[row];p[row]=oldP;
      for(let j=0;j<k;j++){const t=l[k][j];l[k][j]=l[row][j];l[row][j]=t;}
      steps.push('第 '+(k+1)+' 行与第 '+(row+1)+' 行互换');swaps++;det=-det;
    }
    det*=u[k][k];
    if(!u[k][k]){continue;}
    for(let i=k+1;i<n;i++){
      if(!u[i][k]){continue;}
      const f=u[i][k]/u[k][k];l[i][k]=f;u[i][k]=0;
      for(let j=k+1;j<n;j++){u[i][j]-=f*u[k][j];}
      steps.push('第 '+(i+1)+' 行减去第 '+(k+1)+' 行的 '+Number(f.toPrecision(10))+' 倍');
    }
  }
  const residual=discrepancy(multiply(p,a),multiply(l,u));
  if(!Number.isFinite(residual)||residual>maxEntry(a)*1e-10){throw new Error('PLU 分解残差过大，请检查数据尺度。');}
  return {P:p,L:l,U:u,swaps:swaps,det:det,steps:steps,residual:residual};
}
export interface SymmetricSystem {values:number[];vectors:number[][];residual:number;}
export function symmetricSystem(a:number[][]):SymmetricSystem {
  const scale=maxEntry(a)||1,n=a.length;
  const m=a.map((row:number[])=>row.map((v:number)=>v/scale)),columns=unitTable(n);
  // Rotate the largest remaining off-diagonal entry. Each column of Q is
  // stored as one vector. The transformation is Q^T A Q.
  for(let iter=0;iter<120*n;iter++){
    let p=0,q=1,largest=0;
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      if(Math.abs(m[i][j])>largest){largest=Math.abs(m[i][j]);p=i;q=j;}
    }
    if(largest<=Number.EPSILON*.2){break;}
    const z=(m[q][q]-m[p][p])/(2*m[p][q]);
    const t=(z>=0?1:-1)/(Math.abs(z)+Math.hypot(z,1)),c=1/Math.hypot(1,t),s=c*t;
    m[p][p]-=t*m[p][q];m[q][q]+=t*m[p][q];m[p][q]=0;m[q][p]=0;
    for(let i=0;i<n;i++){
      if(i!==p&&i!==q){
        const u=m[p][i],v=m[q][i];
        m[p][i]=c*u-s*v;m[q][i]=s*u+c*v;m[i][p]=m[p][i];m[i][q]=m[q][i];
      }
      const x=columns[p][i],y=columns[q][i];
      columns[p][i]=c*x-s*y;columns[q][i]=s*x+c*y;
    }
  }
  const order=m.map((_r:number[],i:number)=>i).sort((i:number,j:number)=>m[j][j]-m[i][i]);
  const values=order.map((i:number)=>scale*m[i][i]),vectors=order.map((i:number)=>columns[i]);
  let residual=0;
  for(let i=0;i<n;i++){
    const v=vectors[i];let norm=0;
    for(let j=0;j<n;j++){norm=Math.hypot(norm,dot(a[j],v)-values[i]*v[j]);}
    residual=Math.max(residual,norm);
  }
  if(!Number.isFinite(residual)||residual>1e-10*scale){throw new Error('实对称特征分解未通过残差检查。');}
  return {values:values,vectors:vectors,residual:residual};
}
function cholesky(s:number[][]):number[][] {
  const l=unitTable(s.length);
  for(let i=0;i<s.length;i++)for(let j=0;j<=i;j++){
    let value=s[i][j];
    for(let k=0;k<j;k++){value-=l[i][k]*l[j][k];}
    if(i===j && value<=0){throw new Error('主元接近零，暂无法可靠计算 Cholesky 分解。');}
    l[i][j]=i===j?Math.sqrt(value):value/l[j][j];
  }
  return l;
}
function classify(i:Inertia,n:number):string {
  if(i.p===n){return 'positive_definite';}
  if(i.q===n){return 'negative_definite';}
  if(i.r===n){return 'zero';}
  if(!i.q){return 'positive_semidefinite';}
  return i.p?'indefinite':'negative_semidefinite';
}
function form(a:number[][]):Form {
  const n=a.length;
  let err=0;
  const s=a.map((row:number[],i:number)=>row.map((x:number,j:number)=>{
    err=Math.max(err,Math.abs(x-a[j][i]));return (x+a[j][i])*.5;
  }));
  const minors:number[]=[];
  for(let k=1;k<=n;k++){minors.push(pivoted(s.slice(0,k).map((r:number[])=>r.slice(0,k))).det);}
  const spectrum=symmetricSystem(s),v=spectrum.values;
  const tol=Number.EPSILON*n*Math.max(Math.abs(v[0]),Math.abs(v[n-1]));
  const inertia:Inertia={p:0,q:0,r:0};
  for(const x of v){if(x>tol){inertia.p++;}else if(x< -tol){inertia.q++;}else{inertia.r++;}}
  const label=classify(inertia,n);
  const names=new Map<string,string>([['positive_definite','正定'],['negative_definite','负定'],
    ['positive_semidefinite','半正定'],['negative_semidefinite','半负定'],['indefinite','不定'],['zero','零二次型']]);
  const l=inertia.p===n?cholesky(s):null;
  const error=l?discrepancy(s,multiply(l,transposeRows(l))):null;
  if(error!==null&&(!Number.isFinite(error)||error>maxEntry(s)*1e-10)){throw new Error('Cholesky 分解残差过大。');}
  return {isSymmetric:err<1e-9,symmetryError:err,symmetricMatrix:s,leadingPrincipalMinors:minors,
    eigenvalues:v,inertia:inertia,definiteness:label,definitenessLabel:names.get(label)??label,tolerance:tol,
    choleskyL:l,choleskyResidual:error,residual:Math.max(spectrum.residual,error??0)};
}
export function decompose(a:number[][],mode:string='both'):Factorization {
  squareOrder(a);
  if(!['both','plu','quadratic_form'].includes(mode)){throw new Error('未知的矩阵分解类型。');}
  const plu=mode==='quadratic_form'?null:pivoted(a),q=mode==='plu'?null:form(a);
  return {matrix:a,plu:plu,quadraticForm:q,residual:Math.max(plu?.residual??0,q?.residual??0)};
}
