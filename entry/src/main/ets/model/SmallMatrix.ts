// One-sided Jacobi for a compact SVD. Scale before rotating columns to avoid
// squaring the condition number when the two leading directions almost coincide.
export interface SmallSVD {
  U:number[][]; V:number[][]; Vt:number[][]; S:number[]; singularValues:number[];
  rank:number; conditionNumber:number | null; tolerance:number; reconstructionError:number;
}
export function tableSize(a:number[][]):number {
  const n=a?.[0]?.length??0;
  if(!Array.isArray(a)||!a.length||a.length>6||!n||n>6 ||
    a.some((r:number[])=>!Array.isArray(r)||r.length!==n||r.some((v:number)=>!Number.isFinite(v)||Math.abs(v)>1000000))){
    throw new Error('矩阵需要 1 至 6 行、1 至 6 列。每行长度须相同，元素应为绝对值不超过一百万的有限数。');
  }
  return n;
}
export function transposeRows(a:number[][]):number[][] {
  return a[0].map((_x:number,i:number)=>a.map((r:number[])=>r[i]));
}
export function dot(a:number[],b:number[]):number {
  let sum=0;
  for(let i=0;i<a.length;i++){sum+=a[i]*b[i];}
  return sum;
}
export function multiply(a:number[][],b:number[][]):number[][] {
  if(!a.length || !b.length || a[0].length!==b.length){throw new Error('矩阵乘积的内部维数不一致。');}
  const columns=transposeRows(b);
  return a.map((r:number[])=>columns.map((c:number[])=>dot(r,c)));
}
function axis(n:number,i:number):number[] {
  const v:number[]=[];
  for(let j=0;j<n;j++){v.push(j===i?1:0);}
  return v;
}
export function unitTable(n:number):number[][] {
  const u:number[][]=[];
  for(let j=0;j<n;j++){u.push(axis(n,j));}
  return u;
}
function rotateColumns(x:number[],y:number[],c:number,s:number):void {
  for(let i=0;i<x.length;i++) {
    const a=x[i],b=y[i];
    x[i]=c*a-s*b;y[i]=s*a+c*b;
  }
}
function nextOrthogonal(n:number,prior:number[][]):number[] {
  let best:number[]=[],bestNorm=0;
  for(let i=0;i<n;i++) {
    const v=axis(n,i);
    for(let pass=0;pass<2;pass++){
      for(const col of prior){
        const p=dot(v,col);
        for(let j=0;j<n;j++){v[j]-=p*col[j];}
      }
    }
    const norm=Math.sqrt(dot(v,v));
    if(norm>bestNorm){best=v;bestNorm=norm;}
  }
  if(bestNorm<1e-10){throw new Error('未找到正交补方向。');}
  return best.map((x:number)=>x/bestNorm);
}
interface Direction {index:number;length:number;}
export function smallSVD(a:number[][]):SmallSVD {
  const n=tableSize(a),m=a.length,wide=m<n,cols=Math.min(m,n),rows=Math.max(m,n);
  let scale=0;
  for(const row of a){for(const v of row){scale=Math.max(scale,Math.abs(v));}}
  if(!scale){scale=1;}
  const b=(wide?a:transposeRows(a)).map((r:number[])=>r.map((x:number)=>x/scale));
  const basis=unitTable(cols);
  for(let step=0;step<96;step++){
    let changed=false;
    for(let p=0;p<cols;p++){for(let q=p+1;q<cols;q++){
      const u=b[p],v=b[q],aa=dot(u,u),bb=dot(v,v),ab=dot(u,v);
      if(Math.abs(ab)<=8*Number.EPSILON*Math.sqrt(aa)*Math.sqrt(bb) || Math.min(aa,bb)<1e-32){continue;}
      const z=(bb-aa)/(2*ab),t=(z<0?-1:1)/(Math.abs(z)+Math.hypot(1,z));
      const c=1/Math.sqrt(1+t*t),s=c*t;
      rotateColumns(u,v,c,s);
      rotateColumns(basis[p],basis[q],c,s);
      changed=true;
    }}
    if(!changed){break;}
  }
  const order=b.map((v:number[],i:number):Direction=>({index:i,length:Math.sqrt(dot(v,v))}));
  order.sort((x:Direction,y:Direction)=>y.length-x.length);
  const left:number[][]=[],right:number[][]=[],values:number[]=[];
  const floor=order[0].length*rows*Number.EPSILON*4;
  let rank=0;
  for(const d of order) {
    const real=d.length>floor;
    const u=real?b[d.index].map((x:number)=>x/d.length):nextOrthogonal(rows,left);
    if(real){rank++;}
    const v=basis[d.index];
    const lead=wide?u:v;
    let k=0;
    for(let i=1;i<lead.length;i++){if(Math.abs(lead[i])>Math.abs(lead[k])){k=i;}}
    const sign=lead[k]<0?-1:1;
    left.push(u.map((x:number)=>x*sign));
    right.push(v.map((x:number)=>x*sign));
    values.push(real?d.length*scale:0);
  }
  const U=transposeRows(wide?right:left),Vt=wide?left:right;
  const sigmaU=U.map((row:number[])=>row.map((x:number,j:number)=>x*values[j]));
  const restored=multiply(sigmaU,Vt);
  let max=0;
  for(let i=0;i<m;i++){for(let j=0;j<n;j++){max=Math.max(max,Math.abs(restored[i][j]-a[i][j]));}}
  if(!Number.isFinite(max) || max>scale*1e-10){throw new Error('奇异值分解的重建误差过大。');}
  return {U:U,Vt:Vt,V:transposeRows(Vt),S:values,singularValues:values,rank:rank,
    conditionNumber:rank<cols?null:values[0]/values[cols-1],tolerance:floor*scale,reconstructionError:max};
}
export interface Projection {
  rank:number; solution:number[]; xHat:number[]; projection:number[]; fitted:number[];
  residualVector:number[]; residualNorm:number; residual:number; normalResidual:number[]; isUnique:boolean;
}
export function projectLeastSquares(a:number[][],b:number[]):Projection {
  const n=tableSize(a);
  if(!Array.isArray(b)||b.length!==a.length || b.some((x:number)=>!Number.isFinite(x)||Math.abs(x)>1000000)){
    throw new Error('观测向量 b 的维度须等于矩阵的行数，分量须为绝对值不超过一百万的有限数。');
  }
  const s=smallSVD(a),columns=transposeRows(s.U);
  const coordinates=columns.map((c:number[],j:number)=>s.S[j]>0?dot(b,c):0);
  const weights=coordinates.map((v:number,j:number)=>s.S[j]>0?v/s.S[j]:0);
  const x=s.V.map((r:number[])=>dot(r,weights)),p=s.U.map((r:number[])=>dot(r,coordinates));
  const residual=b.map((v:number,i:number)=>v-p[i]);
  const normal=transposeRows(a).map((r:number[])=>dot(r,residual));
  if(x.some((v:number)=>!Number.isFinite(v))){throw new Error('当前输入的数值范围过大，请缩放参数。');}
  return {rank:s.rank,solution:x,xHat:x,projection:p,fitted:p,residualVector:residual,isUnique:s.rank===n,
    normalResidual:normal,residualNorm:Math.sqrt(dot(residual,residual)),residual:Math.sqrt(dot(normal,normal))};
}
export interface ReductionStep { label:string; matrix:number[][]; }
export interface Reduction {rank:number;pivotColumns:number[];rref:number[][];steps:ReductionStep[];tolerance:number;}
function copy(a:number[][]):number[][] {return a.map((r:number[])=>r.slice());}
export function reduceTable(input:number[][]):Reduction {
  const n=tableSize(input),a=copy(input),m=input.length;
  let size=0;
  for(const r of a){for(const x of r){size=Math.max(size,Math.abs(x));}}
  const tol=Number.EPSILON*Math.max(m,n)*size*16;
  const pivots:number[]=[],steps:ReductionStep[]=[];
  for(let c=0;c<n && pivots.length<m;c++){
    const i=pivots.length;
    let p=i;
    for(let j=i+1;j<m;j++){if(Math.abs(a[j][c])>Math.abs(a[p][c])){p=j;}}
    if(Math.abs(a[p][c])<=tol){for(let j=i;j<m;j++){a[j][c]=0;}continue;}
    if(i!==p){
      const row=a[p];a[p]=a[i];a[i]=row;
      steps.push({label:'R'+(i+1)+' ↔ R'+(p+1),matrix:copy(a)});
    }
    const d=a[i][c];
    if(d!==1){
      a[i]=a[i].map((v:number)=>v/d);
      steps.push({label:'R'+(i+1)+' ÷ ('+d+')',matrix:copy(a)});
    }
    for(let j=0;j<m;j++){
      if(j===i||a[j][c]===0){continue;}
      const factor=a[j][c];
      for(let k=0;k<n;k++){a[j][k]-=factor*a[i][k];}
      a[j][c]=0;
      steps.push({label:'R'+(j+1)+' − ('+factor+') R'+(i+1),matrix:copy(a)});
    }
    pivots.push(c);
  }
  if(a.some((row:number[])=>row.some((x:number)=>!Number.isFinite(x)))){throw new Error('消元超出浮点数范围。');}
  return {rank:pivots.length,pivotColumns:pivots,rref:a,steps:steps,tolerance:tol};
}
