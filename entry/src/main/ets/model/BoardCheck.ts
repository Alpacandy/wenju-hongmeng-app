import { Fraction, eliminate, equationData, fractionTuple, homogeneous, parseFraction, leastSquares } from './ExactLab.ts';
import type { LabEntry } from './Labs.ts';
import { specFor } from './Labs.ts';
import { mappingView, matrix3 } from './LabReadings.ts';
import { smallSVD } from './SmallMatrix.ts';
import { decompose } from './Decomposition.ts';
import { eigenSystem } from './Spectral.ts';
import type { Root } from './Spectral.ts';
import { exactDeterminant } from './MathClaims.ts';

export interface CheckInput {
  title:string;name:string;matrix:Fraction[][];right?:Fraction[];other?:Fraction[][];visualRank?:number;
}
export interface CheckLine {label:string;text:string;rows:string[][];}
export interface CheckResult {headline:string;detail:string;lines:CheckLine[];error?:string;}
export interface CheckChoice {id:string;title:string;}
const zero=parseFraction('0'),one=parseFraction('1');
export function canCheck(id:string):boolean {
  return !['walk','harbor','mountain','cube','sphere'].includes(id);
}
function square(values:Fraction[],n:number):Fraction[][] {
  const result:Fraction[][]=[];
  for(let i=0;i<n;i++){result.push(values.slice(n*i,n*i+n));}
  return result;
}
function matmul(a:Fraction[][],b:Fraction[][]):Fraction[][] {
  return a.map((r:Fraction[])=>b[0].map((_v:Fraction,j:number)=>{
    let value=zero;
    for(let i=0;i<r.length;i++){value=value.plus(r[i].times(b[i][j]));}
    return value;
  }));
}
function orderMatrix(e:LabEntry,mode:string):CheckInput {
  const values=e.values.map(parseFraction);
  const a=square(values,2),b=square(values.slice(4),2);
  let result=a;
  if(mode==='B'){result=b;}
  else if(mode==='AB'){result=matmul(a,b);}
  else if(mode==='BA'){result=matmul(b,a);}
  return {title:specFor(e.id).title,name:mode,matrix:result,other:mode==='A'?b:undefined};
}
export function boardInput(flat:number[],e?:LabEntry,mode:string='A'):CheckInput {
  if(!e){
    if(![4,9].includes(flat.length)||flat.some((x:number)=>!Number.isFinite(x))){throw new Error('当前画板的矩阵无效。');}
    return {title:flat.length===4?'二维画板':'三维画板',name:'A',matrix:square(flat.map((x:number)=>parseFraction(String(x))),flat.length===4?2:3)};
  }
  const spec=specFor(e.id);
  if(!canCheck(e.id)){throw new Error('此实验没有可直接验算的系数矩阵。');}
  if(!spec.control){
    const data=equationData(e.id,e.values);
    return {title:spec.title,name:'A',matrix:data.a,right:data.b};
  }
  if(e.id==='order'){return orderMatrix(e,mode);}
  const t=new Fraction(BigInt(e.tick),BigInt(100));
  const values=e.values.map(parseFraction);
  let name='A',size=2,items=values;
  let visualRank:number|undefined;
  if(e.id==='rank'){
    size=3;items=matrix3(e).map((x:number)=>parseFraction(String(Number(x.toPrecision(12)))));
  }else if(e.id==='linear3d' || e.id==='map'){
    if(e.id==='linear3d'){size=3;}else{visualRank=mappingView(e).rank;}
    name='M';items=values.slice(0,size*size).map((v:Fraction,i:number)=>
      v.times(t).plus(i%(size+1)===0?one.minus(t):zero));
  }else if(e.id==='mirror'){items=[t,zero,zero,one];}
  else if(e.id==='shear'){items=[one,t,zero,one];}
  else if(e.id==='kernel-image'){items=[one,parseFraction('2'),zero,zero];}
  else if(e.id==='linearity'){items=[parseFraction('2'),one,zero,one];}
  else if(e.id==='basis'){
    const radians=e.tick*Math.PI/180;
    const c=parseFraction(String(Number(Math.cos(radians).toFixed(15)))),s=parseFraction(String(Number(Math.sin(radians).toFixed(15))));
    name='Qᵀ';items=[c,s,s.neg(),c];
  }
  if(items.length!==size*size){throw new Error('当前实验没有有效的矩阵输入。');}
  return {title:spec.title,name:name,matrix:square(items,size),visualRank:visualRank};
}
export function checkChoices(input:CheckInput):CheckChoice[] {
  const options:CheckChoice[]=[{id:'rank',title:'秩与核'},{id:'rows',title:'行化简'},{id:'svd',title:'奇异值'}];
  if(input.right){options.push({id:'fit',title:'投影与残差'});}
  if(input.matrix.length===input.matrix[0].length){
    options.push({id:'eigen',title:'特征值'},{id:'plu',title:'PLU'},{id:'form',title:'二次型'});
  }
  return options;
}
function fmt(x:number):string {
  if(!Number.isFinite(x)){throw new Error('计算结果超出可显示范围。');}
  if(x===0){return '0';}
  return Math.abs(x)<1e-5 || Math.abs(x)>=1e6?x.toExponential(3):String(Number(x.toPrecision(6)));
}
function complex(z:Root):string {
  if(!z.im){return fmt(z.re);}
  const unit=Math.abs(z.im)===1?'':fmt(Math.abs(z.im));
  return (z.re?fmt(z.re)+(z.im<0?' − ':' + '):z.im<0?'−':'')+unit+'i';
}
function eigenText(z:number|Root):string {return typeof z==='number'?fmt(z):complex(z);}
function note(label:string,text:string):CheckLine {return {label:label,text:text,rows:[]};}
function table(label:string,a:number[][]):CheckLine {
  return {label:label,text:'',rows:a.map((r:number[])=>r.map(fmt))};
}
export function exactRows(a:Fraction[][]):string[][] {return a.map((r:Fraction[])=>r.map((v:Fraction)=>v.text()));}
function exact(label:string,a:Fraction[][]):CheckLine {return {label:label,text:'',rows:exactRows(a)};}
function numeric(row:Fraction[]):number[]{return row.map((x:Fraction)=>x.value());}
function checkRank(input:CheckInput):CheckResult {
  const a=input.matrix,n=a[0].length,h=homogeneous(a);
  const lines:CheckLine[]=[];
  let detail='像空间维数与核空间维数之和为 '+n+'，恰好是输入空间的维数。';
  if(input.visualRank!==undefined && input.visualRank!==h.rank){
    detail='图形按 Web 的 10⁻⁹ 容差显示秩 '+input.visualRank+'，此处保留分数核验，精确秩为 '+h.rank+'。';
  }
  if(a.length===n){
    const d=exactDeterminant(a);
    lines.push(note('行列式','det '+input.name+' = '+d.text()+(d.nonzero()?'，矩阵可逆。':'，矩阵不可逆。')));
  }
  const kernel=h.basis.length?h.basis.map((v:Fraction[])=>fractionTuple(v)).join('    '):'只有零向量，基为空集。';
  lines.push(note('核空间的一组基',kernel));
  if(h.basis.length){
    const residual=matmul(a,h.basis[0].map((v:Fraction)=>[v]));
    lines.push(note('代回第一条基向量',input.name+'v = '+fractionTuple(residual.map((r:Fraction[])=>r[0]))));
  }
  if(input.other){
    const ab=matmul(a,input.other),ba=matmul(input.other,a);
    const diff=ab.map((r:Fraction[],i:number)=>r.map((x:Fraction,j:number)=>x.minus(ba[i][j])));
    const equal=!diff.some((r:Fraction[])=>r.some((x:Fraction)=>x.nonzero()));
    lines.push(exact('AB − BA',diff),note('交换性',equal?'这两个矩阵可以交换，单个例子不足以证明普遍交换律。':'差矩阵非零，这组矩阵就是乘法交换律的反例。'));
  }
  return {headline:'秩 '+h.rank+'    核空间维数 '+(n-h.rank),detail:detail,lines:lines};
}
function calculate(input:CheckInput,mode:string):CheckResult {
  const a=input.matrix.map(numeric),n=a[0].length,lines:CheckLine[]=[];
  if(mode==='rank'){return checkRank(input);}
  if(mode==='rows'){
    const steps=eliminate(input.matrix,input.matrix.map(()=>zero)).steps;
    for(let i=0;i<steps.length;i++){
      const op=steps[i];
      lines.push({label:i===0?'原矩阵':'第 '+i+' 步   '+op.label,text:'',rows:op.rows.map((r:string[])=>r.slice(0,n))});
    }
    return {headline:'初等行变换   '+(steps.length-1)+' 步',detail:'只化简系数矩阵，分数保持精确。最下方为行最简形。',lines:lines};
  }
  if(mode==='svd'){
    const sv=smallSVD(a);
    lines.push(note('奇异值',sv.S.map(fmt).join('   ·   ')),table('左奇异向量矩阵 U',sv.U),
      table('右奇异向量转置 Vᵀ',sv.Vt),note('重建最大元素误差',fmt(sv.reconstructionError)));
    return {headline:input.name+' = U Σ Vᵀ',detail:'数值秩 '+sv.rank+'，'+(sv.conditionNumber===null?'矩阵秩亏，条件数为无穷大。':'二范数条件数为 '+fmt(sv.conditionNumber)+'。'),lines:lines};
  }
  if(mode==='fit'){
    if(!input.right){throw new Error('当前画板没有右端向量。');}
    const fit=leastSquares(input.matrix,input.right);
    lines.push(note('原向量 b',fractionTuple(input.right)),note('最小范数解 x̂',fractionTuple(fit.x)),
      note('列空间上的投影 Ax̂',fractionTuple(fit.fitted)),note('残差 r = b − Ax̂',fractionTuple(fit.residual)),
      note('正交性核验','Aᵀr = '+fractionTuple(fit.normal)+'，残差平方和为 '+fit.loss.text()+'。'));
    const norm=fit.loss.nonzero()?'√('+fit.loss.text()+') ≈ '+fmt(Math.sqrt(fit.loss.value())):'0';
    return {headline:'残差长度   '+norm,detail:fit.rank===n?'最小二乘解唯一。':'可达到同一拟合误差的解有多个，这里选取最短的一组。',lines:lines};
  }
  if(mode==='eigen'){
    const s=eigenSystem(a);
    lines.push(note('特征值（按代数重数列出）',s.eigenvalues.map(eigenText).join('   ·   ')));
    for(let i=0;i<s.eigenpairs.length;i++){
      const p=s.eigenpairs[i];
      lines.push(note('λ = '+complex(p.value),'v = ('+p.vector.map(complex).join(', ')+')    ‖Av − λv‖₂ = '+fmt(p.residual)));
    }
    return {headline:s.diagonalizable?'在实数域可对角化':s.complexDiagonalizable?'仅在复数域可对角化':'不可对角化',
      detail:'共得到 '+s.eigenpairs.length+' 个独立的单位特征向量。最大残差为 '+fmt(s.residual)+'。',lines:lines};
  }
  const info=decompose(a,mode==='form'?'quadratic_form':'plu');
  if(info.plu){
    const f=info.plu;
    lines.push(table('置换矩阵 P',f.P),table('单位下三角矩阵 L',f.L),table('上三角矩阵 U',f.U));
    if(f.steps.length){lines.push(note('主元与消去',f.steps.join('\n')));}
    return {headline:'P'+input.name+' = LU',detail:'交换行 '+f.swaps+' 次，‖P'+input.name+' − LU‖∞ = '+fmt(f.residual)+'。',lines:lines};
  }
  const s=info.quadraticForm;
  if(!s){throw new Error('未得到二次型分析结果。');}
  if(!s.isSymmetric){lines.push(table('对称部分 S = (A + Aᵀ) / 2',s.symmetricMatrix));}
  lines.push(note('顺序主子式',s.leadingPrincipalMinors.map(fmt).join('   ·   ')),note('对称部分的特征值',s.eigenvalues.map(fmt).join('   ·   ')));
  if(s.choleskyL){lines.push(table('Cholesky 分解的下三角因子 L',s.choleskyL),note('重建核验','‖S − LLᵀ‖∞ = '+fmt(s.choleskyResidual??0)));}
  const i=s.inertia;
  return {headline:s.definitenessLabel,detail:'对称部分有 '+i.p+' 个正、'+i.q+' 个负、'+i.r+' 个零特征值。数值判零阈值为 '+fmt(s.tolerance)+'。',lines:lines};
}
export function checkBoard(input:CheckInput,mode:string):CheckResult {
  try{
    if(!checkChoices(input).some((option:CheckChoice)=>option.id===mode)){throw new Error('此矩阵不适用这项验算。');}
    return calculate(input,mode);
  }catch(err){
    const reason=(err as Error).message;
    return {headline:'暂时无法验算',detail:reason,error:reason,lines:[]};
  }
}
export function checkQuestion(input:CheckInput,result:CheckResult):string {
  const matrix=exactRows(input.matrix).map((r:string[])=>'['+r.join(', ')+']').join(', ');
  return input.name+' = ['+matrix+']'+(input.right?'，b = '+fractionTuple(input.right):'')+
    '。验算结果为「'+result.headline+'」。'+result.detail+' 请解释推导过程。';
}
