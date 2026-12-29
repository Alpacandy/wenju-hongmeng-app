// Bounded rational input is reduced before elimination. Only the renderer uses floating point.
const zero = BigInt(0);
const one = BigInt(1);
function magnitude(n:bigint):bigint {return n<zero?-n:n;}
function gcd(a:bigint,b:bigint):bigint {
  let x=magnitude(a),y=magnitude(b);
  while(y!==zero) {const r=x%y;x=y;y=r;}
  return x;
}
function power10(n:number):bigint {
  let v=one;
  for(let i=0;i<n;i++) {v*=BigInt(10);}
  return v;
}
export class Fraction {
  n:bigint;
  d:bigint;
  constructor(n:bigint,d:bigint=one) {
    if(d===zero) {throw new Error('分母不能为 0。');}
    const g=gcd(n,d)*(d<zero?-one:one);
    this.n=n/g; this.d=d/g;
  }
  plus(q:Fraction):Fraction {return new Fraction(this.n*q.d+this.d*q.n,this.d*q.d);}
  minus(q:Fraction):Fraction {return new Fraction(this.n*q.d-this.d*q.n,this.d*q.d);}
  times(q:Fraction):Fraction {return new Fraction(this.n*q.n,this.d*q.d);}
  over(q:Fraction):Fraction {return new Fraction(this.n*q.d,this.d*q.n);}
  neg():Fraction {return new Fraction(-this.n,this.d);}
  nonzero():boolean {return this.n!==zero;}
  text():string {return String(this.n)+(this.d===one?'':'/'+String(this.d));}
  value():number {return Number(this.n)/Number(this.d);}
}
const z=new Fraction(zero), unit=new Fraction(one);
export function parseFraction(raw:string):Fraction {
  const s=raw.trim().replace(/[−–]/g,'-');
  if(s.length>43 || !/^[+-]?(?:\d{1,40}\/[+-]?\d{1,40}|(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?)$/.test(s)) {
    throw new Error('请填写整数、小数或分数，例如 −2/3。');
  }
  let q=z;
  if(s.includes('/')) {
    const p=s.split('/');
    q=new Fraction(BigInt(p[0]),BigInt(p[1]));
  } else {
    const parts=s.toLowerCase().split('e'), pair=parts[0].split('.');
    const exponent=parts.length>1?Number(parts[1]):0;
    if(!Number.isInteger(exponent) || Math.abs(exponent)>90) {throw new Error('指数超出支持的范围。');}
    const shift=exponent-(pair.length===2?pair[1].length:0);
    const digits=BigInt(pair.join(''));
    q=shift<0?new Fraction(digits,power10(-shift)):new Fraction(digits*power10(shift));
  }
  return q;
}
export function exactToken(raw:string):Fraction {
  const q=parseFraction(raw);
  if (magnitude(q.n)>BigInt(20)*q.d) {throw new Error('数值应在 −20 到 20 之间。');}
  if (String(magnitude(q.n)).length>20 || String(q.d).length>20) {
    throw new Error('约分后的分子和分母各限 20 位。');
  }
  return q;
}

export interface RowStep { label:string; rows:string[][]; }
export interface Elimination {
  rank:number;
  augmentedRank:number;
  type:string;
  particular:Fraction[];
  basis:Fraction[][];
  steps:RowStep[];
  witness:Fraction[];
}
function step(label:string,rows:Fraction[][]):RowStep {
  return {label:label,rows:rows.map((r:Fraction[])=>r.map((v:Fraction)=>v.text()))};
}
function zeros(n:number):Fraction[] {
  const v:Fraction[]=[];
  for(let i=0;i<n;i++) {v.push(z);}
  return v;
}
function identity(n:number):Fraction[][] {
  const m:Fraction[][]=[];
  for(let i=0;i<n;i++) {const row=zeros(n);row[i]=unit;m.push(row);}
  return m;
}
function scaled(a:Fraction[],q:Fraction):Fraction[] {return a.map((v:Fraction)=>v.times(q));}
function difference(a:Fraction[],b:Fraction[]):Fraction[] {return a.map((v:Fraction,i:number)=>v.minus(b[i]));}
function inner(a:Fraction[],b:Fraction[]):Fraction {
  let sum=z;
  for(let i=0;i<a.length;i++) {sum=sum.plus(a[i].times(b[i]));}
  return sum;
}
function transpose(a:Fraction[][]):Fraction[][] {
  return a[0].map((v:Fraction,i:number)=>a.map((row:Fraction[])=>row[i]));
}
function apply(a:Fraction[][],v:Fraction[]):Fraction[] {return a.map((r:Fraction[])=>inner(r,v));}
function orthogonal(a:Fraction[],basis:Fraction[][]):Fraction[] {
  let v=a.slice();
  for(const b of basis) {v=difference(v,scaled(b,inner(v,b).over(inner(b,b))));}
  return v;
}
function complement(a:Fraction[],columns:Fraction[][]):Fraction[] {
  const independent:Fraction[][]=[];
  for(const col of columns) {
    const b=orthogonal(col,independent);
    if (b.some((v:Fraction)=>v.nonzero())) {independent.push(b);}
  }
  return orthogonal(a,independent);
}
export function eliminate(a:Fraction[][],b:Fraction[]):Elimination {
  return reduceSystem(a,b,true);
}
export function homogeneous(a:Fraction[][]):Elimination {
  return reduceSystem(a,zeros(a.length),false);
}
function reduceSystem(a:Fraction[][],b:Fraction[],explain:boolean):Elimination {
  const m=a.length, n=a[0]?.length??0;
  const limit=explain?3:6;
  if (n<1 || m<1 || n>limit || m>limit || b.length!==m || a.some((r:Fraction[])=>r.length!==n)) {
    throw new Error(explain?'请输入至多三个方程、三个未知数的线性方程组。':'矩阵的行数和列数须在 1 至 6 之间。');
  }
  const t=a.map((r:Fraction[],i:number)=>r.concat([b[i]])), ops=identity(m), pivots:number[]=[];
  const steps:RowStep[]=explain?[step('写出增广矩阵',t)]:[];
  for(let j=0;j<n && pivots.length<m;j++) {
    const i=pivots.length;
    let p=i;
    while(p<m && !t[p][j].nonzero()) {p++;}
    if(p===m) {continue;}
    if(p!==i) {
      const row=t[p], op=ops[p];t[p]=t[i];ops[p]=ops[i];t[i]=row;ops[i]=op;
      if(explain){steps.push(step('第 '+(i+1)+' 行与第 '+(p+1)+' 行互换',t));}
    }
    const pivot=t[i][j];
    if(pivot.n!==pivot.d) {
      const inv=unit.over(pivot);
      t[i]=scaled(t[i],inv);ops[i]=scaled(ops[i],inv);
      if(explain){steps.push(step('第 '+(i+1)+' 行除以 '+pivot.text(),t));}
    }
    for(let k=0;k<m;k++) {
      const c=t[k][j];
      if(k===i || !c.nonzero()) {continue;}
      t[k]=difference(t[k],scaled(t[i],c));ops[k]=difference(ops[k],scaled(ops[i],c));
      if(explain){steps.push(step('第 '+(k+1)+' 行减去第 '+(i+1)+' 行的 '+c.text()+' 倍',t));}
    }
    pivots.push(j);
  }
  const rank=pivots.length;
  const bad=t.findIndex((r:Fraction[],i:number)=>i>=rank && r[n].nonzero());
  const particular=zeros(n), basis:Fraction[][]=[];
  for(let i=0;i<rank;i++) {particular[pivots[i]]=t[i][n];}
  for(let free=0;free<n;free++) {
    if(pivots.includes(free)) {continue;}
    const v=zeros(n);v[free]=unit;
    for(let i=0;i<rank;i++) {v[pivots[i]]=t[i][free].neg();}
    basis.push(v);
  }
  return {rank:rank,augmentedRank:rank+(bad>=0?1:0),type:bad>=0?'none':rank===n?'unique':'family',
    particular:bad>=0?[]:particular,basis:basis,steps:steps,witness:bad>=0?ops[bad]:[]};
}
export interface FitResult {
  x:Fraction[];
  fitted:Fraction[];
  residual:Fraction[];
  loss:Fraction;
  normal:Fraction[];
  rank:number;
}
export function leastSquares(a:Fraction[][],b:Fraction[]):FitResult {
  const columns=a[0]?.length??0;
  if(a.length<1 || a.length>3 || b.length!==a.length || columns<1 || columns>3 || a.some((r:Fraction[])=>r.length!==columns)) {
    throw new Error('最小二乘实验支持至多三行三列的矩阵，每行需要一个观测值。');
  }
  const cols=transpose(a);
  const residual=complement(b,cols), projected=difference(b,residual);
  const system=eliminate(a,projected);
  const x=complement(system.particular,system.basis), normal=apply(cols,residual);
  if(normal.some((q:Fraction)=>q.nonzero()) || difference(apply(a,x),projected).some((q:Fraction)=>q.nonzero())) {
    throw new Error('投影正交性检查未通过。');
  }
  return {x:x,fitted:projected,residual:residual,loss:inner(residual,residual),normal:normal,rank:system.rank};
}
export function fractionTuple(v:Fraction[]):string {return '('+v.map((q:Fraction)=>q.text()).join(', ')+')';}
export interface EquationData { a:Fraction[][]; b:Fraction[]; }
export function equationData(id:string,fields:string[]):EquationData {
  const fit=id==='fit', width=fit?2:(id==='exact3'||id==='exact23')?4:3;
  const lines=(id==='exact3'||id==='exact32'||fit)?3:2;
  if(fields.length!==lines*width) {throw new Error('方程组输入项数不匹配。');}
  const v=fields.map((s:string)=>exactToken(s));
  const a:Fraction[][]=[],b:Fraction[]=[];
  for(let i=0;i<lines;i++) {
    const p=i*width;
    a.push(fit?[v[p],unit]:v.slice(p,p+width-1));
    b.push(v[p+width-1]);
  }
  return {a:a,b:b};
}
export function answerText(sol:Elimination):string {
  if(sol.type==='none') {return '无解。按 '+fractionTuple(sol.witness)+' 对原方程加权相加，左边为零，右边非零。';}
  let s=sol.type==='unique'?'唯一解   x = ':'无穷多解   x = ';
  s+=fractionTuple(sol.particular);
  for(let i=0;i<sol.basis.length;i++) {s+=' + '+['s','t','u'][i]+fractionTuple(sol.basis[i]);}
  return s;
}
