import { ErrorCodes } from './ErrorCodes.ts';

export interface MatrixLatex { matrix: string; det: string; rank: string; nullspace: string; colspace: string; }
export interface MatrixFacts {
  det: number; trace: number; rank: number; nullity: number; nullBasis: number[][];
  colBasis: number[][]; eigenvalues: number[]; isSingular: boolean; latex: MatrixLatex;
}

// Compare the cancellation in a 2x2 minor against the actual products, independent of units.
const ROUND_OFF = 16 * Number.EPSILON;
function dependent(a: number, b: number, c: number, d: number): boolean {
  const r = Math.max(Math.abs(a), Math.abs(b)), t = Math.max(Math.abs(c), Math.abs(d));
  if (r === 0 || t === 0) { return true; }
  const left = (a/r)*(d/t), right = (b/r)*(c/t);
  return Math.abs(left-right) <= ROUND_OFF * (Math.abs(left)+Math.abs(right));
}

export function displayNumber(v: number): string {
  const fixed = v.toFixed(2);
  return Number(fixed) === v ? fixed : Number(v.toPrecision(10)).toString();
}

export function sameMatrix(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v: number, i: number) =>
    v === b[i] || Math.abs(v-b[i]) <= ROUND_OFF * Math.max(Math.abs(v), Math.abs(b[i])));
}

export function mathNumber(v: number): string {
  return displayNumber(v).replace(/e([+-]?\d+)$/, '\\times 10^{$1}');
}

function discriminant(m: number[]): number {
  const gap=m[0]-m[3], cross=4*m[1]*m[2], delta=gap*gap+cross;
  return Math.abs(delta)<=ROUND_OFF*(gap*gap+Math.abs(cross)) ? 0 : delta;
}

function space(basis: number[][]): string {
  if (basis.length === 0) { return '\\{\\mathbf{0}\\}'; }
  if (basis.length === 2) { return '\\mathbb{R}^2'; }
  return '\\operatorname{Span}\\left\\{\\begin{pmatrix}' + mathNumber(basis[0][0]) + '\\\\' +
    mathNumber(basis[0][1]) + '\\end{pmatrix}\\right\\}';
}

function matrixLatex(m: number[]): string {
  const n = m.map(mathNumber);
  return '\\begin{pmatrix} ' + n[0] + ' & ' + n[1] + ' \\\\ ' + n[2] + ' & ' + n[3] + ' \\end{pmatrix}';
}

export function analyze(m: number[]): MatrixFacts {
  if (!Array.isArray(m) || m.length !== 4) { throw new Error(ErrorCodes.INVALID_MATRIX_DIMENSIONS); }
  if (!m.every((v: number) => Number.isFinite(v))) { throw new Error(ErrorCodes.INVALID_MATRIX_ELEMENTS); }
  const a=m[0], b=m[1], c=m[2], d=m[3];
  const det=a*d-b*c, trace=a+d;
  const rank=m.every((n: number) => n === 0) ? 0 : dependent(a,b,c,d) ? 1 : 2;
  if (!Number.isFinite(det) || !Number.isFinite(trace) || (rank===2 && det===0)) {
    throw new Error('行列式超出浮点数可表示范围，请先缩放矩阵。');
  }
  let nullBasis: number[][] = [];
  let colBasis: number[][] = [];
  if (rank === 0) { nullBasis = [[1,0],[0,1]]; }
  if (rank === 2) { colBasis = [[a,c],[b,d]]; }
  if (rank === 1) {
    let x=-b, y=a;
    if (Math.hypot(x,y)<Math.hypot(c,d)) { x=-d; y=c; }
    const len=Math.hypot(x,y);
    nullBasis = len>0 ? [[x/len,y/len]] : [[1,0]];
    colBasis = Math.hypot(a,c)>0 ? [[a,c]] : [[b,d]];
  }
  const delta=discriminant(m), root=Math.sqrt(Math.max(0,delta));
  const latex: MatrixLatex = {matrix:matrixLatex(m), det:'\\det(\\mathbf{A}) = '+mathNumber(det),
    rank:'\\operatorname{rank}(\\mathbf{A}) = '+rank, nullspace:'\\operatorname{Null}(\\mathbf{A}) = '+space(nullBasis),
    colspace:'\\operatorname{Col}(\\mathbf{A}) = '+space(colBasis)};
  return {det, trace, rank, nullity:2-rank, nullBasis, colBasis, eigenvalues:delta >= 0 ? [(trace+root)/2,(trace-root)/2] : [],
    isSingular:rank<2, latex};
}

export function compact(n: number): string {
  return Number(n.toPrecision(5)).toString();
}

export interface SystemSolution {
  solutionType: string;
  particularSolution: number[] | null;
  homogeneousBasis: number[][];
}

export function solveSystem(matrix: number[], rhs: number[]): SystemSolution {
  const facts = analyze(matrix);
  if (!Array.isArray(rhs) || rhs.length !== 2 || !rhs.every((n: number) => Number.isFinite(n))) {
    throw new Error('右端向量需要两个有限实数');
  }
  const a = matrix[0], b = matrix[1], c = matrix[2], d = matrix[3];
  const r = Math.max(Math.abs(a),Math.abs(b)), t = Math.max(Math.abs(c),Math.abs(d));
  const none: SystemSolution = { solutionType: 'INCONSISTENT', particularSolution: null, homogeneousBasis: [] };
  if (facts.rank === 0) {
    if (rhs[0] !== 0 || rhs[1] !== 0) { return none; }
    return { solutionType: 'INFINITE', particularSolution: [0,0], homogeneousBasis: facts.nullBasis };
  }
  let x = 0, y = 0;
  if (facts.rank === 2) {
    const det = (a/r)*(d/t)-(b/r)*(c/t);
    x = ((rhs[0]/r)*(d/t)-(b/r)*(rhs[1]/t))/det;
    y = ((a/r)*(rhs[1]/t)-(rhs[0]/r)*(c/t))/det;
  } else {
    if (!dependent(a,rhs[0],c,rhs[1]) || !dependent(b,rhs[0],d,rhs[1])) { return none; }
    const row = r >= t ? [a,b,rhs[0]] : [c,d,rhs[1]];
    if (Math.abs(row[0]) >= Math.abs(row[1])) { x = row[2]/row[0]; }
    else { y = row[2]/row[1]; }
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) { throw new Error('解超出浮点数可表示范围，请先缩放方程。'); }
  return { solutionType: facts.rank === 2 ? 'UNIQUE' : 'INFINITE', particularSolution: [x,y], homogeneousBasis: facts.nullBasis };
}

export function product(a: number[], b: number[]): number[] {
  return [a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3]];
}


export interface Counterexample {
  matrixB: number[]; detail: string; matrixA: number[]; code?: string; suggestedSingular?: number[];
  product?: number[]; residual?: number; latex?: string; isPerturbed?: boolean;
}
export interface ExperimentOptions { autoPerturb?: boolean; auto_perturb?: boolean; }
export const experiments = ['零乘积','乘法不交换','行列式加法','逆矩阵顺序','乘积的秩'];
export const properties = ['AB_ZERO','NON_COMMUTATIVE','DET_ADDITION_NONLINEAR','INVERSE_ORDER','RANK_INEQUALITY'];

function difference(a: number[], b: number[]): number {
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2],a[3]-b[3]);
}

// A vvᵀ retains the largest right singular direction, minimizing the Frobenius perturbation.
function nearestSingular(m: number[]): number[] {
  const x=m[0]*m[0]+m[2]*m[2], y=m[1]*m[1]+m[3]*m[3], z=m[0]*m[1]+m[2]*m[3];
  const theta=Math.atan2(2*z,x-y)/2, u=Math.cos(theta), v=Math.sin(theta);
  const first=m[0]*u+m[1]*v, second=m[2]*u+m[3]*v;
  return [first*u,first*v,second*u,second*v];
}

function inverse(m: number[]): number[] {
  const det=m[0]*m[3]-m[1]*m[2];
  return [m[3]/det,-m[1]/det,-m[2]/det,m[0]/det];
}

export function zeroProduct(matrix: number[], options?: ExperimentOptions): Counterexample {
  const facts=analyze(matrix);
  if (facts.rank === 2) {
    const suggestion=nearestSingular(matrix);
    if (options?.autoPerturb || options?.auto_perturb) {
      if (analyze(suggestion).rank !== 1) { throw new Error(ErrorCodes.INVALID_TARGET_MATRIX); }
      const result=zeroProduct(suggestion);
      result.isPerturbed=true;
      return result;
    }
    return {matrixA:matrix.slice(), matrixB:[], code:ErrorCodes.INVERTIBLE_MATRIX_NO_KERNEL,
      suggestedSingular:suggestion, detail:'A 可逆，由 AB = 0 得 B = 0。'};
  }
  const n=facts.nullBasis[0], b=[2*n[0],-1.5*n[0],2*n[1],-1.5*n[1]];
  const ab=product(matrix,b), residual=Math.hypot(ab[0],ab[1],ab[2],ab[3]);
  return {matrixA:matrix.slice(), matrixB:b, product:ab, residual,
    latex:'B='+matrixLatex(b)+',\\quad AB='+matrixLatex(ab)+',\\quad\\|AB\\|_F='+compact(residual),
    detail:'取核向量的 2 倍与 −1.5 倍作为 B 的两列。实测 ‖AB‖F = '+compact(residual)};
}

export function constructExperiment(matrix: number[], mode: string, options?: ExperimentOptions): Counterexample {
  const facts=analyze(matrix);
  const index=properties.includes(mode) ? properties.indexOf(mode) : experiments.indexOf(mode);
  if (index===0) { return zeroProduct(matrix, options); }
  const failed: Counterexample={matrixA:matrix.slice(), matrixB:[], detail:'当前矩阵无法构造指定反例。'};
  if (index===1 || index===2) {
    const candidates=index===1 ? [[0,1,0,0],[0,0,1,0],[1,0,0,0],[0,1,1,0],[1,2,3,4]] :
      [matrix.map((x:number)=>-x),[1,0,0,1],[0,1,1,0],[2,1,1,2],[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
    for (const b of candidates) {
      const ab=product(matrix,b);
      const gap=index===1 ? difference(ab,product(b,matrix)) :
        matrix[0]*b[3]+matrix[3]*b[0]-matrix[1]*b[2]-matrix[2]*b[1];
      if (Number.isFinite(gap) && gap!==0) {
        const latex=(index===1 ? '\\|AB-BA\\|_F' : '\\det(A+B)-\\det A-\\det B')+'='+compact(gap)+'\\ne0';
        return {matrixA:matrix.slice(), matrixB:b, product:ab, residual:gap, latex, detail:latex};
      }
    }
    failed.code=index===1 ? ErrorCodes.SCALAR_MATRIX_CENTRAL : ErrorCodes.UNHANDLED_PROPERTY;
    return failed;
  }
  if (index===3) {
    if (facts.rank<2) { failed.code=ErrorCodes.SINGULAR_MATRIX_NO_INVERSE; return failed; }
    if (matrix[0]===matrix[3] && matrix[1]===0 && matrix[2]===0) {
      failed.code=ErrorCodes.SCALAR_MATRIX_CENTRAL;
      failed.detail='A 是数量矩阵，与任意可逆 B 交换，无法构造同序计算失败的例子。';
      return failed;
    }
    const b=matrix[2]!==0 || matrix[0]!==matrix[3] ? [1,1,0,1] : [1,0,1,1], ab=product(matrix,b);
    const reversed=product(inverse(b),inverse(matrix));
    const gap=difference(reversed,product(inverse(matrix),inverse(b)));
    return {matrixA:matrix.slice(), matrixB:b, product:ab, residual:gap,
      latex:'(AB)^{-1}=B^{-1}A^{-1}='+matrixLatex(reversed), detail:'逆序恒等式成立，同序计算的差值范数为 '+compact(gap)};
  }
  if (index===4) {
    const b=[1,0,0,0], ab=product(matrix,b), rank=analyze(ab).rank;
    const latex='\\operatorname{rank}(AB)='+rank+'\\le '+Math.min(facts.rank,1);
    return {matrixA:matrix.slice(), matrixB:b, product:ab, latex, detail:latex};
  }
  failed.code=ErrorCodes.INVALID_TARGET_PROPERTY;
  return failed;
}

export interface Spectrum {values:number[]; directions:number[][]; allDirections:boolean; imaginary:number;}
export function spectrum(m:number[]):Spectrum {
  const f=analyze(m);
  const d=discriminant(m);
  if(d<0){return {values:[f.trace/2],directions:[],allDirections:false,imaginary:Math.sqrt(-d)/2};}
  const root=d<=0 ? 0 : Math.sqrt(d);
  const values=root===0 ? [f.trace/2] : [(f.trace+root)/2,(f.trace-root)/2];
  const directions:number[][]=[];
  for(const v of values){
    const p=[m[1],v-m[0]], q=[v-m[3],m[2]];
    const u=Math.hypot(p[0],p[1])>=Math.hypot(q[0],q[1]) ? p : q;
    const length=Math.hypot(u[0],u[1]);
    if(length>0){directions.push([u[0]/length,u[1]/length]);}
  }
  return {values:values,directions:directions,allDirections:directions.length===0,imaginary:0};
}

export function experimentFromFields(fields:string[],property:string):Counterexample {
  if(fields.length!==4){throw new Error(ErrorCodes.INVALID_MATRIX_DIMENSIONS);}
  const values=fields.map((v:string)=>Number(v));
  if(fields.some((v:string)=>!v.trim()) || values.some((n:number)=>!Number.isFinite(n))){
    throw new Error(ErrorCodes.INVALID_MATRIX_ELEMENTS);
  }
  const facts=analyze(values);
  if(!Number.isFinite(facts.det) || !Number.isFinite(facts.trace) ||
    values.some((v:number)=>!Number.isFinite(v*v))){
    throw new Error(ErrorCodes.INVALID_MATRIX_ELEMENTS);
  }
  if(property==='SPECTRUM'){
    const spec=spectrum(values);
    const roots=spec.imaginary ? compact(spec.values[0])+'\\pm '+compact(spec.imaginary)+'i' : spec.values.map(compact).join(',\\;');
    const directions=spec.allDirections ? '每一条过原点的直线都是特征方向。' : spec.imaginary ?
      '单位圆经此变换后，实平面中没有保持在同一直线上的非零向量。' :
      '实特征方向由向量 '+spec.directions.map((v:number[])=>'('+v.map(compact).join(', ')+')').join('、')+' 张成。';
    return {matrixA:values,matrixB:[],detail:directions,latex:'\\begin{gathered}\\det(\\lambda I-A)=\\lambda^2-('+compact(facts.trace)+')\\lambda+('+compact(facts.det)+')\\\\\\lambda='+roots+'\\end{gathered}'};
  }
  return constructExperiment(values,property);
}
