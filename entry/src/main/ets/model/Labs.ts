import { exactToken } from './ExactLab.ts';
import { harborQuote, quotedHarborTick, harborReading } from './Harbor.ts';

export interface LabSpec {
  id: string;
  group: string;
  title: string;
  concept: string;
  question: string;
  hint: string;
  control: string;
  min: number;
  max: number;
  start: number;
  stops: number[];
  labels: string[];
  color: string;
  reason: string;
  fields: string[];
}
export interface LabEntry {
  id: string;
  tick: number;
  yaw: number;
  pitch: number;
  values: string[];
}
export interface LabBook {
  active: string;
  open: boolean;
  entries: LabEntry[];
}

const visual = '观察与发现';
const transforms = '矩阵与空间';
const equations = '方程与拟合';

function scene(id:string, title:string, concept:string, question:string, hint:string, control:string,
  min:number, max:number, start:number, stops:number[], labels:string[], color:string, reason:string,
  group:string = visual, fields:string[] = []):LabSpec {
  return {id:id,group:group,title:title,concept:concept,question:question,hint:hint,control:control,
    min:min,max:max,start:start,stops:stops,labels:labels,color:color,reason:reason,fields:fields};
}
function equation(id:string, title:string, concept:string, question:string, hint:string, fields:string[]):LabSpec {
  return scene(id,title,concept,question,hint,'',0,1,0,[],[],'#92defa',hint,equations,fields);
}

export const labSections: string[] = [visual,transforms,equations];
export const labs: LabSpec[] = [
  scene('rank','空间降维','矩阵的秩','立方体压扁后，一定是平面吗？','拖动立方体旋转视角，看看哪些方向消失了。','保留方向',
    0,300,300,[300,200,100,0],['立方体','压成面','压成线','缩成点'],'#76e3ff',
    '沿三个互相垂直的方向分别缩放。非零缩放保留这个方向，零缩放消去这个方向。这里的矩阵是对角矩阵，因此非零对角元的个数就是像空间的维数，也就是秩。'),
  scene('mirror','镜像与面积','行列式','翻个面，面积就变成负数了？','左右拖动蜂鸟，比较实色图案和原来的轮廓。','横向缩放',
    -100,100,-100,[100,50,0,-100],['原图','缩窄一半','压成线','左右镜像'],'#ffc38f',
    '变换 (x, y) → (kx, y) 把每个小矩形的宽变为原来的 |k| 倍，高不变。行列式是 k，负号表示方向翻转；面积倍率是 |k|。当 k = 0 时，图案压到一条线上，面积为零。'),
  scene('walk','向量相加','位移与路程','走了 6 米，怎么还在原地？','先向右走 3 米，再转向走 3 米。拖动第二段的终点。','转向角度',
    0,180,120,[0,90,120,180],['直行','直角转弯','转 120°','原路返回'],'#77f2c6',
    '两段路各长 3 米。转向角为 θ 时，位移向量为 (3 + 3 cos θ, 3 sin θ)。长度的平方是 18(1 + cos θ)。在 0° 到 180° 之间，直线距离为 6 cos(θ/2) 米。转向 180° 时两段向量正好抵消。'),
  scene('harbor','最短航线','正交投影','从哪里靠岸，航程最短？','沿海岸拖动绿色圆点，观察航程。','靠岸位置',
    -40,40,40,[-40,-20,40,0],['左移 4 km','左移 2 km','右移 4 km','垂直靠岸'],'#7efbe2',
    '设靠岸点沿海岸偏离垂足 x 千米，垂直距离为 3 千米。勾股定理给出 d² = 3² + x²。因为 x² ≥ 0，只有在 x = 0 时航程最短，正好是 3 千米。'),
  scene('basis','旋转坐标','基底变换','星星没动，坐标怎么变了？','拖动蓝色坐标轴，金色星星始终在原来的 (4, 3)。','坐标轴转角',
    0,180,60,[0,45,90,180],['原坐标','转 45°','转 90°','转 180°'],'#ffda86',
    '把坐标轴逆时针旋转 θ，新的单位基向量为 (cos θ, sin θ) 和 (−sin θ, cos θ)。向量 (4, 3) 与它们分别做内积，得到新坐标 (4 cos θ + 3 sin θ, 3 cos θ − 4 sin θ)。点的位置和到原点的距离保持不变。'),
  scene('mountain','图像重建','奇异值分解','只用几层，能认出这幅画吗？','左右拖动画面，观察湖上的帆船和水中的倒影。','保留层数',
    1,128,32,[1,5,20,128],['1 层','5 层','20 层','全部还原'],'#ffb28f',
    '把 128 行、240 列的灰度图记作 A。每层是一个秩一分量 σᵢuᵢvᵢᵀ，奇异值 σᵢ 从大到小排列。保留前 k 层的平方误差等于其余奇异值的平方和。相对误差是 ‖A − Aₖ‖ꜰ / ‖A‖ꜰ，按灰度计算，最后才为画面着色。'),
  scene('order','AB 与 BA','复合变换','先旋转还是先剪切？','拖动控制点，比较同一向量经过两种顺序后的终点。','作用进度',
    0,200,200,[0,100,200],['起点','第一步','第二步'],'#91dcff',
    '列向量右边的矩阵先作用。ABv 先经过 B，再经过 A。BAv 先经过 A，再经过 B。即使两条路径最终的面积倍率相同，终点也未必相同。',transforms,['0','-1','1','0','1','1','0','1','1','1']),
  scene('shear','剪切与面积','线性映射','平行四边形变斜，面积变了吗？','左右拖动画板改变剪切量，比较前后图形。','剪切量',
    -200,200,100,[-150,0,100,200],['左剪切','单位变换','右剪切','加倍'],'#86eddc',
    '剪切为 (x, y) → (x + ky, y)。底和高不变，行列式 1 × 1 − k × 0 = 1，所以面积不变。',transforms),
  scene('kernel-image','核与像','线性映射','哪些不同的点映到同一个终点？','沿零空间方向拖动输入向量，观察输出。','位移参数',
    -200,200,100,[-100,0,100,200],['反向','原点','核向量','两倍'],'#b79afa',
    'A 的两行分别是 (1, 2) 和 (0, 0)。向量 (−2, 1) 的像为零，所以对任意标量 t，向量 v 与 v + t(−2, 1) 的像相同。输出总落在横轴上。',transforms,['0','0']),
  scene('linearity','线性组合','线性映射','先组合和先变换，结果一样吗？','编辑两个向量与系数，比较两条计算路径。','系数 α',
    -200,200,100,[-100,0,100,200],['反向','只看 v','相加','加倍'],'#6ce7c9',
    '矩阵乘法对向量加法与实数乘法都满足分配律。因此对任意向量 u、v 与实数 α、β，A(αu + βv) = αAu + βAv。',transforms,['1','0','0','1','1']),
  scene('eigen','特征方向','特征值','什么方向经过变换后没有转弯？','旋转单位向量，找出与它的像共线的方向。','向量角度',
    0,180,55,[0,45,90,135],['0°','45°','90°','135°'],'#ffd386',
    '对非零向量 v，若 Av = λv，则 v 是特征向量。虚线表示实特征方向。若 λ 为负，箭头反向；λ 为零时向量被压到原点。旋转矩阵也可能没有实特征方向。',transforms,['2','1','0','1']),
  scene('linear3d','三维线性变换','三阶矩阵','改变一个系数，立方体会怎样？','拖动旋转视角，编辑矩阵与向量。','变换进度',
    0,100,100,[0,50,100],['原图','中间态','变换后'],'#7cd8ff',
    '三阶矩阵的三列就是三个单位基向量的像。平行六面体体积的倍率为行列式的绝对值。中间态使用 (1 − t)I + tA，体积按当前矩阵计算。',transforms,['1','1','0','0','1','0','0','0','1','1','1','1']),
  scene('cube','正方体','立体几何','从不同角度看，同一个面在哪里？','拖动旋转，点选可见面。用滑杆调节大小。','视图缩放',
    55,150,100,[75,100,125],['缩小','原比例','放大'],'#7de0ff',
    '正方体有 6 个正方形面、12 条棱和 8 个顶点。旋转只改变观察的方向，面之间的相邻关系保持不变。',transforms,['0']),
  scene('sphere','球体','立体几何','怎样用三个坐标定位球面上的点？','拖动旋转球体，点击球面读取单位球上的坐标。','视图缩放',
    55,150,100,[75,100,125],['缩小','原比例','放大'],'#96ebdf',
    '单位球心在原点，球面上每个点到球心的距离都是 1。选中的点满足 x² + y² + z² = 1。正交投影只能直接选到朝向观察者的一侧。',transforms,['0','0','1']),
  scene('map','输入与输出','线性映射','变换后，两个基向量指向哪里？','左边是输入，右边是当前输出。拖动调整进度，也可以改矩阵。','变换进度',
    0,100,100,[0,50,100],['原图','中间态','变换后'],'#79e7e0',
    '线性变换由两列确定。设矩阵为 A，进度为 t，当前映射 M = (1 − t)I + tA。每个输入向量 v 对应 Mv。观察核与像时，用金色标出核方向，绿色标出像空间。',transforms,
    ['1','1','0','1','1','1','1','0','1','1','1']),
  scene('svd','圆怎样变成椭圆','奇异值分解','一个圆能沿哪两个方向伸缩？','旋转橙色单位向量，右图跟随它的像。蓝、绿两条半轴对应奇异值。','输入角度',
    0,180,30,[0,45,90,135],['0°','45°','90°','135°'],'#90e5ff',
    '把单位圆按矩阵 A 变换，两个相互垂直的右奇异向量 vᵢ 变成 σᵢuᵢ。两个奇异值是椭圆半轴的长度。秩一矩阵把圆压成线段，零矩阵把圆压成一点。',transforms,['2','1','0','1']),
  equation('system','方程组与解','二元方程','两条直线有几个交点？','修改每行的系数和右端，观察交点或平行关系。',['1','1','2','1','-1','0']),
  equation('projection','最小二乘','正交投影','无解时，怎样找到最接近的右端？','比较目标 b 和列空间上的正交投影。',['1','2','1','1','2','3']),
  equation('fit','三点拟合','最小二乘','哪条直线最接近这三个点？','输入三组坐标，比较每个点的竖直残差。',['-1','0','0','2','1','1']),
  equation('exact3','三元方程组','精确消元','三个方程能确定唯一的点吗？','每行最后一项是右端。先预测，再看分数消元。',['1','1','1','6','0','1','1','5','1','0','1','4']),
  equation('exact32','三式两未知数','精确消元','多出的约束和前两式相容吗？','用精确分数比较系数矩阵与增广矩阵的秩。',['1','0','1','0','1','2','1','1','3']),
  equation('exact23','两式三未知数','精确消元','两张平面相交时有多少个解？','观察自由变量，沿解的方向构造另一个解。',['1','1','0','3','0','1','1','4'])
];

export function specFor(id:string):LabSpec {
  const found = labs.find((l:LabSpec)=>l.id===id);
  if (!found) { throw new Error('未找到这个内置实验。'); }
  return found;
}
export function newEntry(id:string):LabEntry {
  const l=specFor(id);
  return {id:id,tick:l.start,yaw:-.62,pitch:.40,values:l.fields.slice()};
}
export function validTick(s:LabSpec,n:number):boolean {
  return Number.isInteger(n) && n>=s.min && n<=s.max;
}
export function labEntry(book:LabBook,id:string=book.active):LabEntry {
  return book.entries.find((e:LabEntry)=>e.id===id) ?? newEntry(id);
}
export function copyLab(e:LabEntry):LabEntry {
  return {id:e.id,tick:e.tick,values:e.values.slice(),yaw:e.yaw,pitch:e.pitch};
}
export function putLab(b:LabBook,e:LabEntry,open:boolean=true):LabBook {
  const entries=b.entries.filter((r:LabEntry)=>r.id!==e.id);
  entries.push(copyLab(e));
  return {active:e.id,open:open,entries:entries};
}
export function initialLabs(tick:number=40,opened:boolean=false):LabBook {
  const entry=newEntry('harbor');
  if(validTick(specFor('harbor'),tick)) { entry.tick=tick; }
  return {active:'harbor',open:opened,entries:[entry]};
}
export function cleanLabs(b:LabBook):LabBook {
  if(!b || typeof b.open!=='boolean' || !Array.isArray(b.entries) || b.entries.length>labs.length) {
    throw new Error('内置实验目录无效。');
  }
  const entries:LabEntry[]=[];
  for(const r of b.entries) {
    if(!r || typeof r.id!=='string') { throw new Error('内置实验标识无效。'); }
    const spec=specFor(r.id);
    if(r.id==='eigen' && Array.isArray(r.values) && r.values.length===0) {
      const upgraded=copyLab(r);upgraded.values=spec.fields.slice();
      if(entries.some((e:LabEntry)=>e.id===r.id)){throw new Error('重复的特征方向实验。');}
      const valid=cleanLabs({active:'eigen',open:true,entries:[upgraded]});
      entries.push(valid.entries[0]);continue;
    }
    if(entries.some((e:LabEntry)=>e.id===r.id) || !validTick(spec,r.tick) ||
      !Number.isFinite(r.yaw) || Math.abs(r.yaw)>Math.PI*2+.001 || !Number.isFinite(r.pitch) || Math.abs(r.pitch)>1.35 ||
      !Array.isArray(r.values) || r.values.length!==spec.fields.length ||
      r.values.some((s:string)=>typeof s!=='string' || s.length>48 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d{1,3}|\/[+-]?\d+)?$/.test(s) || /\/[+-]?0+$/.test(s))) {
      throw new Error('内置实验参数无效，请检查「'+spec.title+'」。');
    }
    for(const item of r.values) { exactToken(item); }
    if (spec.group===equations && r.tick!==0) {throw new Error('无效的方程实验状态。');}
    if(r.id==='map' && !/^[0-3]$/.test(r.values[10])){throw new Error('未知的线性映射观察步骤。');}
    if (r.id==='cube' && !/^[0-5]$/.test(r.values[0])) {throw new Error('所选的面不存在。');}
    if (r.id==='sphere' && Math.abs(Math.hypot(Number(r.values[0]),Number(r.values[1]),Number(r.values[2]))-1)>1e-5) {
      throw new Error('球面坐标不在单位球面上。');
    }
    entries.push(copyLab(r));
  }
  if(!entries.some((e:LabEntry)=>e.id===b.active)) { throw new Error('缺少当前内置实验。'); }
  return {active:b.active,open:b.open,entries:entries};
}

export interface VisualReading {
  vector:number[];
  value:number;
  secondary:number;
}
export function observe(id:string,k:number):VisualReading {
  const spec=specFor(id);
  if(!validTick(spec,k)) { throw new Error('超出「'+spec.title+'」的取值范围。'); }
  if(id==='rank') {
    const a=[0,1,2].map((i:number)=>Math.max(0,Math.min(1,(k-i*100)/100)));
    return {vector:a,value:a.filter((n:number)=>n>0).length,secondary:a[0]*a[1]*a[2]};
  }
  if(id==='mirror') {return {vector:[],value:k/100,secondary:Math.abs(k)/100};}
  if(id==='harbor') {
    const r=harborReading(k); return {vector:[r.offset,0],value:r.distance,secondary:r.offset};
  }
  if(id==='mountain') {return {vector:[128,240],value:k,secondary:128};}
  const angle=k*Math.PI/180;
  const c=k===90?0:Math.cos(angle),s=k===180?0:Math.sin(angle);
  if(id==='walk') {
    const x=3+3*c, y=3*s;
    return {vector:[x,y],value:Math.hypot(x,y),secondary:6};
  }
  if(id==='basis') {return {vector:[4*c+3*s,3*c-4*s],value:c,secondary:s};}
  throw new Error('此实验应使用对应的矩阵或方程计算。');
}

export function num(n:number,digits:number=3):string {
  return String(Number(n.toFixed(digits)));
}
export function tuple(v:number[]):string {
  return '('+v.map((n:number)=>num(n)).join(', ')+')';
}
export function labTag(e:LabEntry):string {
  const s=specFor(e.id);
  if(e.id==='harbor') {return harborQuote(e.tick);}
  const prefix=s.control ? s.control+' '+formatTick(e) : (s.id==='fit'?'坐标':'增广矩阵');
  const suffix=e.values.length && !(e.id==='eigen' && e.values.join(',')===s.fields.join(','))?' · '+e.values.join(','):'';
  const view=['rank','linear3d','cube','sphere'].includes(e.id)?' · 视角 '+num(e.yaw,5)+','+num(e.pitch,5):'';
  return '【'+s.title+' · '+prefix+suffix+view+'】';
}
export function formatTick(e:LabEntry):string {
  const t=e.tick;
  if(e.id==='walk'||e.id==='basis'||e.id==='eigen'||e.id==='svd') {return t+'°';}
  if(e.id==='rank') {return num(t/100);}
  if(e.id==='mirror'||e.id==='linearity'||e.id==='shear'||e.id==='kernel-image') {return num(t/100);}
  if(e.id==='order') {return num(t/100)+' 步';}
  if(e.id==='mountain') {return t+' 层';}
  if(e.id==='harbor') {return num(t/10)+' km';}
  if(specFor(e.id).group===equations) {return '1 组';}
  return t+'%';
}
export function quotedLab(text:string):LabEntry | undefined {
  const pos=text.lastIndexOf('【');
  if(pos<0) {return undefined;}
  const part=text.slice(pos,pos+920);
  if(part.startsWith('【最短航线')) {
    const k=quotedHarborTick(part);
    if(k===undefined) {return undefined;}
    const e=newEntry('harbor');e.tick=k;return e;
  }
  const stop=part.indexOf('】');
  if(stop<0) {return undefined;}
  const sections=part.slice(1,stop).split(' · ');
  const s=labs.find((l:LabSpec)=>l.title===sections[0]);
  if(!s || sections.length<2 || sections.length>4) {return undefined;}
  const e=newEntry(s.id);
  if(s.control) {
    const token=sections[1].slice(s.control.length+1);
    const match=/^(-?\d+(?:\.\d+)?)/.exec(token);
    if(!match) {return undefined;}
    const multiple=['rank','mirror','shear','kernel-image','linearity','order'].includes(s.id)?100:1;
    e.tick=Math.round(Number(match[1])*multiple);
  }
  const hasInputs=s.fields.length>0;
  if(hasInputs && !(e.id==='eigen' && !sections[2])) {e.values=(sections[2]??'').split(',');}
  const view=sections[hasInputs?3:2];
  if(view) {
    const angle=/^视角 ([-\d.]+),([-\d.]+)$/.exec(view);
    if(!angle) {return undefined;}
    e.yaw=Number(angle[1]);e.pitch=Number(angle[2]);
  }
  try {
    cleanLabs({active:s.id,open:true,entries:[e]});
    return part.startsWith(labTag(e))?e:undefined;
  } catch (error) {return undefined;}
}
