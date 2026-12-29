import type { LabEntry } from './Labs.ts';
import type { RowStep } from './ExactLab.ts';
import { num, observe, specFor, tuple } from './Labs.ts';
import { exactToken, equationData, eliminate, leastSquares, fractionTuple, answerText, Fraction } from './ExactLab.ts';
import { smallSVD } from './SmallMatrix.ts';
import { spectrum } from './Matrix.ts';
import { determinant3 } from './StudioGeometry.ts';

export interface Reading {
  title:string;
  value:string;
  formula:string;
  note:string;
  ask:string;
}
export interface PairPath {
  v:number[]; firstA:number[]; firstB:number[]; ab:number[]; ba:number[]; red:number[]; cyan:number[];
}
export function labValues(e:LabEntry):number[] {
  return e.values.map((v:string)=>exactToken(v).value());
}
export function map2(a:number[],v:number[]):number[] {
  return [a[0]*v[0]+a[1]*v[1],a[2]*v[0]+a[3]*v[1]];
}
function alongPath(v:number[],first:number[],last:number[],t:number):number[] {
  const s=Math.min(1,t),a=Math.max(0,t-1);
  return v.map((n:number,i:number)=>(1-s)*n+(s-a)*first[i]+a*last[i]);
}
export function paths(e:LabEntry):PairPath {
  const inputs=labValues(e);
  const a=inputs.slice(0,4),b=inputs.slice(4,8),v=inputs.slice(8,10);
  const a1=map2(a,v),b1=map2(b,v),ab=map2(a,b1),ba=map2(b,a1);
  return {v:v,firstA:a1,firstB:b1,ab:ab,ba:ba,red:alongPath(v,b1,ab,e.tick/100),cyan:alongPath(v,a1,ba,e.tick/100)};
}
export function matrix3(e:LabEntry):number[] {
  if(e.id==='rank'){
    const v=observe(e.id,e.tick).vector;
    return [v[0],0,0,0,v[1],0,0,0,v[2]];
  }
  const eye=[1,0,0,0,1,0,0,0,1];
  if(e.id!=='linear3d') {return eye;}
  const f=e.tick/100,v=labValues(e);
  return eye.map((x:number,i:number)=>x+(v[i]-x)*f);
}
export function map3(a:number[],v:number[]):number[] {
  return [a[0]*v[0]+a[1]*v[1]+a[2]*v[2],a[3]*v[0]+a[4]*v[1]+a[5]*v[2],a[6]*v[0]+a[7]*v[1]+a[8]*v[2]];
}
export function angleVector(degrees:number):number[] {
  return [degrees===90?0:Math.cos(degrees*Math.PI/180),degrees===180?0:Math.sin(degrees*Math.PI/180)];
}
export function vectorSet(e:LabEntry):number[][] {
  const a=labValues(e),t=e.tick/100;
  if(e.id==='linearity') {
    const u=[a[0]*t,a[1]*t],v=[a[2]*a[4],a[3]*a[4]],sum=[u[0]+v[0],u[1]+v[1]];
    const m=[2,1,0,1],au=map2(m,u),av=map2(m,v);
    return [u,v,sum,au,av,map2(m,sum),[au[0]+av[0],au[1]+av[1]]];
  }
  if(e.id==='kernel-image') {
    const input=[a[0]-2*t,a[1]+t];
    return [a,input,map2([1,2,0,0],a)];
  }
  const v=angleVector(e.tick);
  return [v,map2(a.length>=4?a.slice(0,4):[2,1,0,1],v)];
}
export const mapModes:string[]=['basis','transform','spaces','linearity'];
export interface MappingView {
  matrix:number[];v:number[];u:number[];p:number[];q:number[];step:string;input:number[];output:number[];
  det:number;rank:number;nullDirection:number[];imageDirection:number[];
}
export function mappingView(e:LabEntry):MappingView {
  const data=labValues(e),t=e.tick/100;
  const a=[1-t+t*data[0],t*data[1],t*data[2],1-t+t*data[3]];
  const v=data.slice(4,6),u=data.slice(6,8),p=u.map((x:number)=>x*data[8]),q=v.map((x:number)=>x*data[9]);
  const step=mapModes[data[10]],input=step==='linearity'?[p[0]+q[0],p[1]+q[1]]:v;
  const det=a[0]*a[3]-a[1]*a[2],scale=Math.max(Math.abs(a[0]),Math.abs(a[1]),Math.abs(a[2]),Math.abs(a[3]));
  const rank=Math.abs(det)>1e-9*Math.max(1,scale*scale)?2:scale>1e-9?1:0;
  const row=Math.hypot(a[0],a[1])>=Math.hypot(a[2],a[3])?0:2;
  const col=Math.hypot(a[0],a[2])>=Math.hypot(a[1],a[3])?0:1;
  return {matrix:a,v:v,u:u,p:p,q:q,step:step,input:input,output:map2(a,input),det:det,rank:rank,
    nullDirection:rank===1?[-a[row+1],a[row]]:[],imageDirection:rank===1?[a[col],a[col+2]]:[]};
}
export const faceNames:string[]=['前面','背面','左面','右面','上面','下面'];
function reading(title:string,value:string,formula:string,note:string,ask:string=''):Reading {
  return {title:title,value:value,formula:formula,note:note,ask:ask||formula+'。'+note};
}
export function labReading(e:LabEntry):Reading {
  const k=e.tick,id=e.id,t=k/100;
  if(id==='rank') {
    const a=observe(id,k), v=a.vector;
    return reading('像空间的维数','秩 '+a.value,'A = diag'+tuple(v),
      ['所有方向都消失，只剩一个点。','只保留 x 方向，像是一条线。','保留 x 和 y 两个方向，像是一个平面。','三个方向都保留，体积为原来的 '+num(a.secondary)+' 倍。'][a.value],
      '将立方体沿 x、y、z 轴分别缩放为原来的 '+v.map((x:number)=>num(x)).join('、')+' 倍，怎样判断变换后的维数？');
  }
  if(id==='mirror') {
    return reading('面积倍率',Math.abs(t).toFixed(2)+' ×','(x, y) → ('+num(t)+'x, y)',
      'det A = '+num(t)+(k===0?'，图案压缩成一条线段。':k<0?'，左右方向发生翻转。':'，左右方向保持不变。'));
  }
  if(id==='walk') {
    const a=observe(id,k);
    return reading('直线距离',a.value.toFixed(3)+' m','d = 6 cos('+num(k/2)+'°)',
      '终点为 '+tuple(a.vector)+'，两段总路程始终为 6 米。',
      '先向右走 3 米，再逆时针转 '+k+'° 走 3 米。请帮我核对终点 '+tuple(a.vector)+' 和直线距离。');
  }
  if(id==='harbor') {
    const a=observe(id,k);
    return reading('当前航程',a.value.toFixed(3)+' km','d² = 3² + ('+a.secondary.toFixed(1)+')²',
      k===0?'此时靠岸点就是垂足，航程为 3 千米。':'航程约为 '+a.value.toFixed(3)+' 千米。');
  }
  if(id==='basis') {
    const a=observe(id,k);
    return reading('新坐标',tuple(a.vector),'x′ = 4 cos θ + 3 sin θ\ny′ = 3 cos θ − 4 sin θ',
      '旋转 '+k+'° 后，星星到原点的距离仍为 5。',
      '保持点 (4, 3) 不动，两条单位坐标轴逆时针转 '+k+'°，投影得到 '+tuple(a.vector)+'，如何验算？');
  }
  if(id==='mountain') {
    return reading('保留分量',k+' / 128','Aₖ = Σᵢ₌₁ᵏ σᵢ uᵢ vᵢᵀ',
      k===128?'全部分量已还原。':k<6?'先比较明暗，再寻找远山和帆船。':'继续增加分量，比较帆船和水波的细节。',
      '一幅 128 行、240 列的灰度图只保留前 '+k+' 个奇异值及其对应的奇异向量。为什么增加层数后重建误差不会增大？');
  }
  if(id==='order') {
    const p=paths(e);
    return reading('两条路径',k===0?'起点':k<=100?'第一步':'第二步','ABv = '+tuple(p.ab)+'\nBAv = '+tuple(p.ba),
      '此刻橙色点 '+tuple(p.red)+'，蓝色点 '+tuple(p.cyan)+'。',
      'A 和 B 按行依次为 ['+e.values.slice(0,4).join(', ')+']、['+e.values.slice(4,8).join(', ')+']，v = '+tuple(p.v)+'。为什么 ABv 和 BAv 可能不同？');
  }
  if(id==='shear') {
    return reading('面积倍率','1 ×','A = [1, '+num(t)+'; 0, 1]','横坐标增加 '+num(t)+'y，底和高都不变。');
  }
  if(id==='kernel-image') {
    const v=vectorSet(e);
    return reading('输出向量',tuple(v[2]),'A = [1, 2; 0, 0]','输入由 '+tuple(v[0])+' 移至 '+tuple(v[1])+'，输出不变。');
  }
  if(id==='linearity') {
    const v=vectorSet(e);
    return reading('组合的像',tuple(v[5]),'A(αu + βv) = '+tuple(v[5])+'\nαAu + βAv = '+tuple(v[6]),
      'A = [2, 1; 0, 1]，当前 α = '+num(t)+'、β = '+e.values[4]+'。');
  }
  if(id==='map') {
    const v=mappingView(e),m=v.matrix;
    let label='输入 '+tuple(v.input)+'，当前的像为 '+tuple(v.output)+'。';
    if(v.step==='basis'){label='基向量的像分别是 '+tuple([m[0],m[2]])+' 与 '+tuple([m[1],m[3]])+'。';}
    if(v.step==='spaces'){label='核的维数 '+(2-v.rank)+'，像的维数 '+v.rank+'。相加恰好是输入空间维数 2。';}
    if(v.step==='linearity'){label='M(αu + βv) = αMu + βMv = '+tuple(v.output)+'。';}
    return reading('当前矩阵','秩 '+v.rank,'M = ['+num(m[0])+', '+num(m[1])+'; '+num(m[2])+', '+num(m[3])+']\ndet M = '+num(v.det),label);
  }
  if(id==='svd'){
    const a=labValues(e),sv=smallSVD([a.slice(0,2),a.slice(2,4)]),d=vectorSet(e);
    return reading('当前伸缩倍率',num(Math.hypot(d[1][0],d[1][1]))+' ×','σ₁ = '+num(sv.S[0])+'，σ₂ = '+num(sv.S[1])+'\nAv = '+tuple(d[1]),
      '单位圆的像'+(sv.rank===0?'是原点':sv.rank===1?'是一条线段':'的长、短半轴分别是 '+num(sv.S[0])+' 和 '+num(sv.S[1]))+'。');
  }
  if(id==='eigen') {
    const v=vectorSet(e),a=labValues(e),s=spectrum(a);
    const cross=v[0][0]*v[1][1]-v[0][1]*v[1][0];
    const value=Math.abs(cross)<1e-9*Math.max(1,Math.hypot(v[1][0],v[1][1]))?'共线':'不共线';
    return reading('共线判断',value,'v = '+tuple(v[0])+'\nAv = '+tuple(v[1]),
      'A = ['+e.values.slice(0,2).join(', ')+'; '+e.values.slice(2).join(', ')+']。'+
      (s.imaginary>0?'没有实特征方向。':s.allDirections?'每一个非零向量都是特征向量。':'实特征值为 '+s.values.map((x:number)=>num(x)).join('、')+'。'));
  }
  if(id==='linear3d') {
    const a=matrix3(e),v=labValues(e).slice(9);
    return reading('当前行列式',num(determinant3(a)),'v = '+tuple(v)+'\nA(t)v = '+tuple(map3(a,v)),
      '当前体积倍率为 '+num(Math.abs(determinant3(a)))+'。三条彩色棱分别来自三个单位基向量。');
  }
  if(id==='cube') {
    return reading('选中的面',faceNames[Number(e.values[0])],'8 − 12 + 6 = 2','点选一个面，旋转时追踪它的位置。');
  }
  if(id==='sphere') {
    return reading('球面半径','1','x² + y² + z² = 1','选中的点为 '+tuple(labValues(e))+'。');
  }
  return reading('实验内容',specFor(id).concept,'先预测，再验算',specFor(id).hint);
}
export interface EquationReading {
  a:number[][];
  b:number[];
  rank:number;
  augmented:number;
  type:string;
  answer:string;
  detail:string;
  steps:RowStep[];
  x:number[];
  fit:number[];
  residual:number[];
  normal:string;
  loss:string;
  second:string;
}
function values(v:Fraction[]):number[] {return v.map((q:Fraction)=>q.value());}
export function equationReading(e:LabEntry):EquationReading {
  const data=equationData(e.id,e.values),a=data.a,b=data.b;
  const r=eliminate(a,b);
  const out:EquationReading={a:a.map((row:Fraction[])=>values(row)),b:values(b),rank:r.rank,augmented:r.augmentedRank,
    type:r.type,answer:answerText(r),detail:'秩 A = '+r.rank+'，增广矩阵的秩为 '+r.augmentedRank+'。',steps:r.steps,
    x:values(r.particular),fit:[],residual:[],normal:'',loss:'',second:''};
  if(r.type==='family') {
    out.second='另一组解是 '+fractionTuple(r.particular.map((v:Fraction,i:number)=>v.plus(r.basis[0][i])))+'。';
  }
  if(e.id==='fit'||e.id==='projection') {
    const f=leastSquares(a,b);
    out.fit=values(f.fitted);out.residual=values(f.residual);out.x=values(f.x);
    out.normal=fractionTuple(f.normal);out.loss=f.loss.text();
    out.answer=e.id==='fit'?'y = ('+f.x[0].text()+') x + ('+f.x[1].text()+')':
      '投影 p = '+fractionTuple(f.fitted)+'，最小范数解 x = '+fractionTuple(f.x);
    out.detail='残差 r = '+fractionTuple(f.residual)+'，平方和为 '+out.loss+'。';
    out.second='Aᵀr = '+out.normal+'。'+(f.rank<2?'最优参数不唯一，这里选取欧氏范数最小的一组。':'残差与每个列向量正交。');
    out.type=f.loss.nonzero()?'closest':'exact';
  }
  return out;
}
