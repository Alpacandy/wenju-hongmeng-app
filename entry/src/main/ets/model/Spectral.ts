import { unitTable, multiply, transposeRows } from './SmallMatrix.ts';
import { squareOrder, maxEntry, symmetricSystem } from './Decomposition.ts';
import { Fraction, parseFraction } from './ExactLab.ts';

export interface Root {re:number;im:number;}
interface Pair {value:Root;vector:Root[];residual:number;}
export interface EigenSystem {
  matrix:number[][];kernel:string;hasComplex:boolean;eigenvalues:(number|Root)[];eigenvectors:number[][];
  eigenpairs:Pair[];residual:number;diagonalizable:boolean;isDiagonalizable:boolean;complexDiagonalizable:boolean;
}
function root(re:number,im:number=0):Root {return {re:re,im:im};}
function length(z:Root):number {return Math.hypot(z.re,z.im);}
function diff(x:Root,y:Root):Root {return root(x.re-y.re,x.im-y.im);}
function times(x:Root,y:Root):Root {return root(x.re*y.re-x.im*y.im,x.re*y.im+x.im*y.re);}
function divide(x:Root,y:Root):Root {
  const m=length(y),c=y.re/m,s=y.im/m;
  return root((x.re*c+x.im*s)/m,(x.im*c-x.re*s)/m);
}
function reflector(x:number[]):number[] {
  let norm=0;
  for(const v of x){norm=Math.hypot(norm,v);}
  if(!norm){return [];}
  const vec=x.map((v:number)=>v/norm);
  vec[0]+=vec[0]>=0?1:-1;
  const scale=Math.sqrt(2*Math.abs(vec[0]));
  return vec.map((v:number)=>v/scale);
}
function reflect(rows:number[][],v:number[],offset:number):void {
  if(!v.length){return;}
  for(const row of rows){
    let s=0;
    for(let k=0;k<v.length;k++){s+=row[offset+k]*v[k];}
    for(let k=0;k<v.length;k++){row[offset+k]-=2*s*v[k];}
  }
}
function hessenberg(a:number[][]):number[][] {
  let h=a.map((r:number[])=>r.slice());
  for(let i=0;i<h.length-2;i++){
    const left=transposeRows(h),v=reflector(left[i].slice(i+1));
    reflect(left,v,i+1);h=transposeRows(left);reflect(h,v,i+1);
    for(let j=i+2;j<h.length;j++){h[j][i]=0;}
  }
  return h;
}
function orthogonal(x:number[][]):number[][] {
  const n=x.length,qt=transposeRows(x),q=unitTable(n);
  for(let i=0;i<n-1;i++){
    const v=reflector(qt[i].slice(i));
    reflect(qt,v,i);reflect(q,v,i);
  }
  return q;
}
function quad(a:number,b:number,c:number,d:number):Root[] {
  const t=(a+d)*.5,disc=(a-d)*(a-d)*.25+b*c;
  if(disc<0){const im=Math.sqrt(-disc);return [root(t,im),root(t,-im)];}
  const x=t+(t>=0?1:-1)*Math.sqrt(disc);
  return [root(x),root(x===0?0:(a*d-b*c)/x)];
}
// Explicit Francis double shift is inexpensive at n <= 6. Subdiagonal
// deflation splits only independent blocks. No unconverged root is returned.
function schur(a:number[][]):Root[] {
  const n=a.length;
  if(n===1){return [root(a[0][0])];}
  if(n===2){return quad(a[0][0],a[0][1],a[1][0],a[1][1]);}
  let h=hessenberg(a);
  for(let iter=0;iter<180;iter++){
    for(let j=n-1;j>=1;j--){
      const norm=Math.abs(h[j-1][j-1])+Math.abs(h[j][j]);
      if(Math.abs(h[j][j-1])<=32*Number.EPSILON*(norm||1)){
        const x=h.slice(0,j).map((r:number[])=>r.slice(0,j));
        const y=h.slice(j).map((r:number[])=>r.slice(j));
        return schur(x).concat(schur(y));
      }
    }
    const p=n-2,q=n-1;
    let s=h[p][p]+h[q][q],t=h[p][p]*h[q][q]-h[p][q]*h[q][p];
    if(iter%12===11){
      const shift=h[q][q]+.75*(Math.abs(h[q][p])+Math.abs(h[p][p-1]));
      s=2*shift;t=shift*shift;
    }
    const polynomial=multiply(h,h);
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){polynomial[i][j]+=(i===j?t:0)-s*h[i][j];}
    const u=orthogonal(polynomial);
    h=multiply(transposeRows(u),multiply(h,u));
    for(let i=2;i<n;i++)for(let j=0;j<i-1;j++){h[i][j]=0;}
  }
  throw new Error('特征值迭代未收敛，请调整输入的数值尺度。');
}
function nullBasis(a:number[][],lambda:Root,tol:number):Root[][] {
  const n=a.length;
  const m=a.map((row:number[],i:number)=>row.map((x:number,j:number)=>i===j?root(x-lambda.re,-lambda.im):root(x)));
  const columns:number[]=[],free:number[]=[];
  for(let j=0;j<n;j++){
    const index=columns.length;
    let best=index;
    for(let i=index+1;i<n;i++){if(length(m[i][j])>length(m[best][j])){best=i;}}
    if(length(m[best][j])<=tol){free.push(j);continue;}
    const r=m[best];m[best]=m[index];m[index]=r;
    const pivot=r[j];
    for(let k=0;k<n;k++){r[k]=divide(r[k],pivot);}
    for(let i=0;i<n;i++){
      if(i===index){continue;}
      const factor=m[i][j];
      for(let k=0;k<n;k++){m[i][k]=diff(m[i][k],times(factor,r[k]));}
    }
    columns.push(j);
  }
  const result:Root[][]=[];
  for(const column of free){
    const vector=a.map((_r:number[],j:number)=>root(j===column?1:0));
    for(let i=0;i<columns.length;i++){vector[columns[i]]=diff(root(0),m[i][column]);}
    let norm=0;
    for(const z of vector){norm=Math.hypot(norm,length(z));}
    result.push(vector.map((z:Root)=>root(z.re/norm,z.im/norm)));
  }
  return result;
}
function checkPair(a:number[][],value:Root,v:Root[]):Pair {
  let sum=0;
  for(let i=0;i<v.length;i++){
    let x=times(v[i],value);
    for(let j=0;j<v.length;j++){x=diff(x,times(root(a[i][j]),v[j]));}
    sum=Math.hypot(sum,length(x));
  }
  return {value:value,vector:v,residual:sum};
}
const z=new Fraction(BigInt(0)),one=new Fraction(BigInt(1));
function charPoly(a:number[][]):Fraction[] {
  // Faddeev–LeVerrier in exact decimal arithmetic for suspected multiple
  // roots only. Coefficients are stored from the constant term up.
  const n=a.length;
  const matrix=a.map((row:number[])=>row.map((x:number)=>parseFraction(String(x))));
  let b=a.map((_r:number[],i:number)=>a.map((_s:number[],j:number)=>i===j?one:z));
  const coeff:Fraction[]=[one];
  for(let k=1;k<=n;k++){
    const next:Fraction[][]=[];let trace=z;
    for(let i=0;i<n;i++){
      const row:Fraction[]=[];
      for(let j=0;j<n;j++){
        let v=z;
        for(let t=0;t<n;t++){v=v.plus(matrix[i][t].times(b[t][j]));}
        row.push(v);
      }
      next.push(row);trace=trace.plus(row[i]);
    }
    const c=trace.neg().over(new Fraction(BigInt(k)));
    for(let i=0;i<n;i++){next[i][i]=next[i][i].plus(c);}
    b=next;coeff.unshift(c);
  }
  return coeff;
}
interface Division {quotient:Fraction[];remainder:Fraction[];}
function divPoly(a:Fraction[],b:Fraction[]):Division {
  const r=a.slice(),q:Fraction[]=[];
  if(!b.length){throw new Error('特征多项式缺少除式。');}
  for(let k=a.length-b.length;k>=0;k--){
    const factor=r[k+b.length-1].over(b[b.length-1]);
    q.unshift(factor);
    for(let i=0;i<b.length;i++){r[i+k]=r[i+k].minus(b[i].times(factor));}
  }
  while(r.length&&!r[r.length-1].nonzero()){r.pop();}
  return {quotient:q,remainder:r};
}
function repeated(p:Fraction[]):Fraction[] {
  let a=p,b=p.slice(1).map((c:Fraction,i:number)=>c.times(new Fraction(BigInt(i+1))));
  while(b.length){const next=divPoly(a,b).remainder;a=b;b=next;}
  return a.map((v:Fraction)=>v.over(a[a.length-1]));
}
function rootsOf(p:Fraction[],scale:number):Root[] {
  const n=p.length-1;
  if(!n){return [];}
  if(n===1){return [root(-p[0].value()/scale)];}
  const a=unitTable(n);
  for(let i=0;i<n;i++){
    a[i][i]=0;
    if(i>0){a[i][i-1]=1;}
    a[i][n-1]=-p[i].value()/Math.pow(scale,n-i);
  }
  return schur(a);
}
function validatedMultiplicity(a:number[][],scale:number,approx:Root[]):Root[] {
  // A deficient eigenvalue can split into a cluster in floating point.
  // Only replace the QR roots when the exact polynomial has a common factor.
  const close=approx.some((v:Root,i:number)=>approx.some((w:Root,j:number)=>i!==j && length(diff(v,w))<.025));
  if(!close){return approx;}
  let p=charPoly(a);
  const all:Root[]=[];
  while(p.length>1){
    const r=repeated(p);
    if(r.length===1 && !all.length){return approx;}
    const d=divPoly(p,r);
    if(d.remainder.length){throw new Error('特征根重数核验失败。');}
    all.push(...rootsOf(d.quotient,scale));p=r;
  }
  return all;
}
export function eigenSystem(a:number[][]):EigenSystem {
  const n=squareOrder(a),scale=maxEntry(a)||1;
  const h=a.map((r:number[])=>r.map((v:number)=>v/scale));
  const symmetric=a.every((row:number[],i:number)=>row.every((x:number,j:number)=>x===a[j][i]));
  const triangular=a.every((row:number[],i:number)=>row.every((x:number,j:number)=>j>=i || !x)) ||
    a.every((row:number[],i:number)=>row.every((x:number,j:number)=>j<=i || !x));
  const pairs:Pair[]=[],real:number[][]=[],roots:Root[]=[];
  let kernel='HessenbergFrancisQR';
  if(symmetric){
    kernel='SymmetricJacobi';
    const sol=symmetricSystem(a);
    for(let i=0;i<n;i++){
      const value=root(sol.values[i]),v=sol.vectors[i];
      roots.push(value);real.push(v);pairs.push(checkPair(a,value,v.map((x:number)=>root(x))));
    }
  }else{
    if(triangular){kernel='Triangular';}
    const values=triangular?h.map((r:number[],i:number)=>root(r[i])):validatedMultiplicity(a,scale,schur(h));
    const used:boolean[]=values.map(()=>false);
    for(let i=0;i<n;i++){
      if(used[i]){continue;}
      const v=values[i],value=root(v.re*scale,v.im*scale);
      let count=0;
      for(let j=i;j<n;j++){
        const equal=triangular?a[i][i]===a[j][j]:length(diff(v,values[j]))<=128*Number.EPSILON*Math.max(1,length(v));
        if(!used[j] && equal){count++;used[j]=true;roots.push(value);}
      }
      let basis=nullBasis(h,v,128*Number.EPSILON*n);
      if(!basis.length){basis=nullBasis(h,v,1e-10);}
      if(!basis.length){throw new Error('未能可靠求出该特征值对应的特征向量。');}
      for(const vector of basis.slice(0,count)){
        if(!value.im){real.push(vector.map((x:Root)=>x.re));}
        pairs.push(checkPair(a,value,vector));
      }
    }
  }
  let residual=0,tr=0,im=0;
  for(const p of pairs){residual=Math.max(residual,p.residual);}
  for(let i=0;i<n;i++){tr+=roots[i].re-a[i][i];im+=roots[i].im;}
  if(!Number.isFinite(residual+tr+im)||Math.max(residual,Math.abs(tr),Math.abs(im))>1e-8*scale){
    throw new Error('特征对的残差或特征值之和未通过核验，未给出结论。');
  }
  const complex=roots.some((v:Root)=>v.im!==0),full=pairs.length===n;
  return {matrix:a,kernel:kernel,eigenvalues:roots.map((v:Root):number|Root=>v.im?v:v.re),eigenvectors:real,
    eigenpairs:pairs,hasComplex:complex,residual:residual,diagonalizable:!complex&&full,isDiagonalizable:!complex&&full,
    complexDiagonalizable:full};
}
