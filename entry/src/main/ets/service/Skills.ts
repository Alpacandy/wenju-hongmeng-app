import { ErrorCodes as E } from '../model/ErrorCodes.ts';
import { analyze, compact, constructExperiment, solveSystem } from '../model/Matrix.ts';
import { projectLeastSquares, reduceTable, smallSVD } from '../model/SmallMatrix.ts';
import { decompose } from '../model/Decomposition.ts';
import { eigenSystem } from '../model/Spectral.ts';
import { verifyMathClaim } from '../model/MathClaims.ts';
import { determinant3, spacePresets } from '../model/StudioGeometry.ts';
import { failure, success, ServiceError } from '../model/Types.ts';
import type { CanvasPort, SandboxPort, ToolArgs, ToolOutcome, Graphic } from '../model/Types.ts';
import { skillSchemas, extendedSkillSchemas } from './SkillSchemas.ts';
import type { SkillSchema } from './SkillSchemas.ts';
import type { Skill, MCPServer } from './MCPServer.ts';
import { concepts } from './CognitiveTracker.ts';
import type { Concept, CognitiveTracker } from './CognitiveTracker.ts';
import type { PechdtStateStore } from './PechdtStateStore.ts';
import type { UnifiedModelClient } from './UnifiedModelClient.ts';
import type { WorkspaceFiles, FileEntry } from './WorkspaceFiles.ts';
import { runPythonAsync } from './RestrictedPython.ts';

export interface SkillContext {
  canvas?: CanvasPort; sandbox?: SandboxPort; tracker: CognitiveTracker; pechdt: PechdtStateStore;
  files: WorkspaceFiles; client: UnifiedModelClient; images: string[];
}
abstract class Builtin implements Skill {
  schema: SkillSchema;
  requiresCanvas: boolean;
  readOnly: boolean = false;
  concurrentSafe: boolean = false;
  protected context: SkillContext;
  constructor(index: number, context: SkillContext, customSchema?: SkillSchema) {
    this.context=context;
    this.schema=customSchema || skillSchemas[index];
    this.requiresCanvas=index<4 || index>=100;
  }
  writes(_args: ToolArgs): boolean {return !this.readOnly && this.requiresCanvas;}
  abstract execute(args: ToolArgs): Promise<ToolOutcome>;
}
function matrix(rows: number[][]): number[] {
  if (!Array.isArray(rows) || rows.length!==2 || !rows.every((r:number[])=>Array.isArray(r) && r.length===2)) {
    throw new ServiceError(E.TOOL_ARGS_INVALID,'矩阵必须有两行两列');
  }
  const m=rows[0].concat(rows[1]);
  if (!m.every(Number.isFinite)) {throw new ServiceError(E.TOOL_ARGS_INVALID);}
  return m;
}
function verify(actual: number[] | null, expected: number[], reference: boolean=false): void {
  if (!actual && reference) {throw new ServiceError(E.CANVAS_SYNC_B_NOT_READABLE);}
  if (!actual || actual.length!==4 || !expected.every((n:number,i:number)=>Number.isFinite(actual[i]) && Math.abs(actual[i]-n)<=1e-5)) {
    throw new ServiceError(E.CANVAS_SYNC_MISMATCH);
  }
}
async function deadline<T>(task: Promise<T>, ms: number, code: string): Promise<T> {
  let timer: number=0;
  const timeout=new Promise<T>((_resolve,reject)=>{timer=setTimeout(()=>reject(new ServiceError(code)),ms);});
  try {return await Promise.race([task,timeout]);} finally {clearTimeout(timer);}
}
export class NullSpaceProbeSkill extends Builtin {
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const canvas=this.context.canvas;
    if (!canvas) {return failure(E.CANVAS_REQUIRED);}
    const m=matrix(args.matrix_elements as number[][]), facts=analyze(m);
    await canvas.setObservation(m,facts.nullBasis,null); verify(canvas.readMatrix(),m);
    return success(facts,'已计算并同步零空间基');
  }
}
export class CounterexampleSkill extends Builtin {
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const canvas=this.context.canvas;
    if (!canvas) {return failure(E.CANVAS_REQUIRED);}
    const rows=args.matrix_elements || args.matrix_a;
    const m=rows ? matrix(rows) : canvas.readMatrix();
    const result=constructExperiment(m,args.target_property as string,{autoPerturb:args.auto_perturb});
    if (result.code) {return Object.assign(failure(result.code),result);}
    await canvas.setObservation(result.matrixA,analyze(result.matrixA).nullBasis,result.matrixB);
    verify(canvas.readMatrix(),result.matrixA); verify(canvas.readReference(),result.matrixB,true);
    return success(result);
  }
}
interface TransformResult {finalMatrix: number[];}
export class CanvasTweenDriverSkill extends Builtin {
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const canvas=this.context.canvas;
    if (!canvas) {return failure(E.CANVAS_REQUIRED);}
    let target: number[];
    switch (args.preset) {
      case 'identity': target=[1,0,0,1]; break;
      case 'shear': target=[1,1.5,0,1]; break;
      case 'cubist': target=[1,2.6,2.5,0.9]; break;
      default: {
        const m=args.target_basis;
        target=m && !args.preset ? [m.a,m.b,m.c,m.d] : [2,1,1,0.5];
      }
    }
    if (!target.every(Number.isFinite)) {return failure(E.INVALID_TARGET_MATRIX);}
    if ((args.duration_ms ?? 600)<0) {return failure(E.TOOL_ARGS_INVALID);}
    await deadline(canvas.transform(target,args.duration_ms ?? 600,args.highlight_subspace || 'kernel'),1200,E.TWEEN_WATCHDOG_TIMEOUT);
    verify(canvas.readMatrix(),target);
    const output: TransformResult={finalMatrix:target};
    return success(output,'画布矩阵已回读核验');
  }
}
interface GraphicsResult {renderedShapes:number;sceneId?:string;}
export class CanvasGraphicsDriverSkill extends Builtin {
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const canvas=this.context.canvas;
    if (!canvas) {return failure(E.CANVAS_REQUIRED);}
    const shapes=args.shapes || [];
    if (!shapes.length || shapes.some((s:Graphic)=>(s.width ?? 1)<=0 || (s.height ?? 1)<=0 || (s.radius ?? 1)<=0 ||
      (s.type==='polygon' && (!s.vertices || s.vertices.length<3 || s.vertices.some((p:number[])=>p.length!==2))) ||
      (s.type==='function_curve' && (!s.expression || (s.domain && (s.domain.length!==2 || s.domain[0]>=s.domain[1])))))) {
      return failure(E.TOOL_ARGS_INVALID,'图元几何参数无效');
    }
    const before=canvas.readMatrix().slice();
    await canvas.graphics(shapes,args.clear ?? true,args.title || '');
    verify(canvas.readMatrix(),before);
    const output: GraphicsResult={renderedShapes:shapes.length,sceneId:args.scene_id};
    return success(output);
  }
}
export class LinearSystemSolverSkill extends Builtin {
  readOnly: boolean = true;
  concurrentSafe: boolean = true;
  writes(_args: ToolArgs): boolean {return false;}
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    return success(solveSystem(matrix(args.matrix_a as number[][]),args.vector_b as number[]));
  }
}
export class PechdtScaffoldSkill extends Builtin {
  writes(_args: ToolArgs): boolean {return true;}
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const guidance=this.context.pechdt.evaluate(args.student_query as string,args.target_stage);
    return success(guidance,guidance.guidance);
  }
}
const aliases: string[][]=[['vector_basis','basis'],['linear_transform','transform'],['determinant_area','det'],
  ['null_space','nullspace'],['column_space','colspace'],['singular_collapse','nullspace']];
function normalize(id: string): string {return aliases.find((p:string[])=>p[0]===id)?.[1] || id;}
function legacy(id: string): string {return aliases.find((p:string[])=>p[1]===id)?.[0] || id;}
interface NodeAnswer {nodeId: string; nodeName: string; prereqs: string[]; canUnlock: boolean; unfulfilledPrereqs: string[];}
interface PathAnswer {totalNodes: number; availableNextNodes: Concept[]; recommendedNextNode?: Concept;}
export class KnowledgeNavigatorSkill extends Builtin {
  readOnly: boolean = true;
  concurrentSafe: boolean = true;
  writes(_args: ToolArgs): boolean {return false;}
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const ids=(args.current_mastery_list || this.context.tracker.profile.mastered).map(normalize);
    if (args.node_id) {
      const node=concepts.find((n:Concept)=>n.id===normalize(args.node_id as string));
      if (!node) {return failure(E.TOOL_ARGS_INVALID,'概念节点不存在');}
      const old=node.id!==args.node_id;
      const prereqs=old && node.id==='nullspace' ? ['transform','det'] : node.prereqs.slice();
      const missing=prereqs.filter((id:string)=>!ids.includes(id));
      const result: NodeAnswer={nodeId:old ? legacy(node.id) : node.id,nodeName:node.label,prereqs,canUnlock:!missing.length,unfulfilledPrereqs:missing};
      return success(result);
    }
    const available=concepts.filter((n:Concept)=>!ids.includes(n.id) && n.prereqs.every((id:string)=>ids.includes(id)));
    const result: PathAnswer={totalNodes:concepts.length,availableNextNodes:available,recommendedNextNode:available[0]};
    return success(result);
  }
}
function detectSandboxLanguage(code: string, explicit?: string): string {
  if (explicit && explicit !== 'auto') { return explicit; }
  if (/\b(?:console\.(?:log|warn|error)|function\s+\w+|const\s+\w+|let\s+\w+|var\s+\w+|=>|===|!==)\b|^\s*\/\//m.test(code)) {
    return 'javascript';
  }
  if (/^\s*(?:def\s+\w+|from\s+\w+\s+import|import\s+\w+|for\s+.+\s+in\s+|while\s+.+:|if\s+.+:|elif\s+.+:|print\s*\(|#|[A-Za-z_]\w*\s*=\s*\[|[A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*\s*=\s*)/m.test(code)) {
    return 'python';
  }
  return 'javascript';
}
interface SandboxResult {language: string; stdout: string; durationMs: number;}
export class CodeSandboxSkill extends Builtin {
  writes(_args: ToolArgs): boolean {return true;}
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const code=args.code || '', start=Date.now(), timeout=args.timeout_ms ?? 3000;
    if (!code.trim() || !Number.isInteger(timeout) || timeout<1 || timeout>30000) {return failure(E.TOOL_ARGS_INVALID);}
    const language=detectSandboxLanguage(code,args.language);
    let lines: string[];
    if (language==='python') {lines=await runPythonAsync(code,timeout);}
    else {
      if (!this.context.sandbox) {return failure(E.LOCAL_ERROR,'JavaScript 沙箱尚未连接');}
      lines=await deadline(this.context.sandbox.runJavaScript(code,timeout),timeout,E.LOCAL_ERROR);
    }
    const result: SandboxResult={language,stdout:lines.join('\n'),durationMs:Date.now()-start};
    return success(result);
  }
}
interface OcrResult {extractedText: string;}
interface TranslationResult {translatedText: string;}
interface ImageResult {imageUrl: string;}
export class MultimodalOcrSkill extends Builtin {
  readOnly: boolean = true;
  concurrentSafe: boolean = true;
  writes(_args: ToolArgs): boolean {return false;}
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const result: OcrResult={extractedText:await this.context.client.ocrImage(args.image_data as string,args.target_engine,args.extraction_focus)};
    return success(result);
  }
}
export class TranslationSkill extends Builtin {
  readOnly: boolean = true;
  concurrentSafe: boolean = true;
  writes(_args: ToolArgs): boolean {return false;}
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const result: TranslationResult={translatedText:await this.context.client.translate(args.text as string,args.target_language,args.source_language)};
    return success(result);
  }
}
export class ImageGenerationSkill extends Builtin {
  writes(_args: ToolArgs): boolean {return true;}
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const result: ImageResult={imageUrl:await this.context.client.generateImage(args.prompt as string,args.image_size)};
    this.context.images.push(result.imageUrl); return success(result);
  }
}
interface WorkspaceResult {action: string; filepath?: string; content?: string; files?: FileEntry[];}
export class WorkspaceFileSkill extends Builtin {
  concurrentSafe: boolean = true;
  writes(args: ToolArgs): boolean {return args.action==='write' || args.action==='delete';}
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const path=args.filepath || '', files=this.context.files;
    const result: WorkspaceResult={action:args.action as string};
    if (args.action==='list') {result.files=files.list();return success(result);}
    if (!path.trim()) {return failure(E.TOOL_ARGS_INVALID,'需要文件路径');}
    result.filepath=path;
    switch (args.action) {
      case 'read': result.content=files.read(path);break;
      case 'write':
        if (args.content===undefined) {return failure(E.TOOL_ARGS_INVALID,'需要文件内容');}
        files.write(path,args.content);break;
      case 'delete': files.delete(path);break;
      default: return failure(E.TOOL_ARGS_INVALID);
    }
    return success(result);
  }
}
interface Spatial3DResult {finalSpaceMatrix: number[]; det3: number; orientation: string;}
export class Spatial3DTransformSkill extends Builtin {
  async execute(args: ToolArgs): Promise<ToolOutcome> {
    const canvas=this.context.canvas;
    if (!canvas || !canvas.setSpaceMatrix || !canvas.readSpaceMatrix) {return failure(E.CANVAS_REQUIRED,'3D 空间画布尚未连接');}
    let flat: number[];
    if (args.matrix_3x3) {
      const rows=args.matrix_3x3;
      if (!Array.isArray(rows) || rows.length!==3 || !rows.every((r:number[])=>Array.isArray(r) && r.length===3)) {
        return failure(E.TOOL_ARGS_INVALID,'3D 矩阵必须为三行三列');
      }
      flat=rows[0].concat(rows[1],rows[2]);
    } else if (args.preset_3d) {
      const found=spacePresets.find((p)=>p.id===args.preset_3d);
      if (!found) {return failure(E.TOOL_ARGS_INVALID,'未知 3D 预设');}
      flat=found.values.slice();
    } else {
      return failure(E.TOOL_ARGS_INVALID,'请提供 matrix_3x3 或 preset_3d');
    }
    if (!flat.every(Number.isFinite)) {return failure(E.INVALID_TARGET_MATRIX);}
    await canvas.setSpaceMatrix(flat);
    const actual=canvas.readSpaceMatrix();
    if (!actual || actual.length!==9 || !flat.every((n:number,i:number)=>Math.abs(actual[i]-n)<=1e-5)) {
      return failure(E.CANVAS_SYNC_MISMATCH);
    }
    const det3=determinant3(actual);
    const orientation=Math.abs(det3)<1e-4 ? '空间降维坍缩 (det₃ ≈ 0)' : det3<0 ? '镜像手性反转 (det₃ < 0)' : '保持定向体积 (det₃ > 0)';
    const out: Spatial3DResult={finalSpaceMatrix:actual,det3,orientation};
    return success(out,'三维矩阵已同步并完成核验');
  }
}
export class MathExperimentSkill extends Builtin {
  writes(args:ToolArgs):boolean {return !['read','verify','compare'].includes(args.action??'');}
  async execute(args:ToolArgs):Promise<ToolOutcome>{
    const canvas=this.context.canvas;
    if(!canvas?.experimentCommand){return failure(E.CANVAS_REQUIRED,'内置实验尚未就绪。');}
    if((args.operation_id??'').length>128 || (args.version_id??'').length>128 ||
      (args.artifact_id??'').length>128 || (args.scene_revision??0)<0){return failure(E.TOOL_ARGS_INVALID);}
    try{return canvas.experimentCommand(args);}
    catch(err){return failure(E.TOOL_ARGS_INVALID,(err as Error).message);}
  }
}
export class SmallMatrixSkill extends Builtin {
  readOnly:boolean=true;
  concurrentSafe:boolean=true;
  async execute(args:ToolArgs):Promise<ToolOutcome> {
    try {
      if(this.schema.name==='verify_math_claim'){return verifyMathClaim(args);}
      if(this.schema.name==='analyze_plu_and_quadratic_form'){
        const data=decompose(args.matrix_elements??[],args.mode??'both');
        const msg:string[]=[];
        if(data.plu){msg.push('已核验 PA = LU，行列式为 '+compact(data.plu.det)+'。');}
        const form=data.quadraticForm;
        if(form){
          const d=form.inertia;
          msg.push('二次型'+form.definitenessLabel+'，惯性指数为 ('+d.p+', '+d.q+', '+d.r+')。');
        }
        return success(data,msg.join(''));
      }
      if(this.schema.name==='analyze_eigen_and_diagonalize'){
        const system=eigenSystem(args.matrix_elements??[]);
        const label=system.diagonalizable?'在实数域可对角化':system.complexDiagonalizable?'仅在复数域可对角化':'在复数域也不可对角化';
        return success(system,'找到 '+system.eigenpairs.length+' 个独立特征向量，矩阵'+label+'。');
      }
      if(this.schema.name==='compute_projection_and_least_squares'){
        const fit=projectLeastSquares(args.matrix_a??[],args.vector_b??[]);
        return success(fit,'最小二乘解为 ('+fit.xHat.map(compact).join(', ')+')，残差范数为 '+compact(fit.residualNorm)+'。');
      }
      if(this.schema.name==='compute_svd_geometry'){
        const data=smallSVD(args.matrix_elements??[]);
        return success(data,'奇异值为 '+data.S.map(compact).join('、')+'。');
      }
      const reduced=reduceTable(args.matrix_elements??[]);
      return success(reduced,'矩阵的秩为 '+reduced.rank+'，共进行 '+reduced.steps.length+' 步行变换。');
    } catch(err){return failure(E.TOOL_ARGS_INVALID,(err as Error).message);}
  }
}
class WorkspaceSkill extends Builtin {
  writes(_args:ToolArgs):boolean {return this.schema.name==='render_interactive_artifact';}
  async execute(args:ToolArgs):Promise<ToolOutcome>{
    const canvas=this.context.canvas;
    if(this.writes(args)){return canvas?.renderArtifact?.(args)??failure(E.CANVAS_REQUIRED);}
    return canvas?.inspectWorkspace?.()??failure(E.CANVAS_REQUIRED);
  }
}
interface VerifiedInvariants {det?: number; rank?: number; nullity?: number; isSingular?: boolean; det3?: number;}
interface VerifiedOutcome extends ToolOutcome {verifiedInvariants?: VerifiedInvariants;}
export function registerSkills(server: MCPServer, context: SkillContext, enableExtendedTools: boolean = false): void {
  const skills: Skill[]=[new NullSpaceProbeSkill(0,context),new CounterexampleSkill(1,context),
    new CanvasTweenDriverSkill(2,context),new CanvasGraphicsDriverSkill(3,context),new LinearSystemSolverSkill(4,context),
    new PechdtScaffoldSkill(5,context),new KnowledgeNavigatorSkill(6,context),new CodeSandboxSkill(7,context),
    new MultimodalOcrSkill(8,context),new TranslationSkill(9,context),new ImageGenerationSkill(10,context),new WorkspaceFileSkill(11,context)];
  if (enableExtendedTools) {
    skills.push(new Spatial3DTransformSkill(100,context,extendedSkillSchemas[0]),new MathExperimentSkill(101,context,extendedSkillSchemas[1]));
    for(let i=2;i<=7;i++){skills.push(new SmallMatrixSkill(12+i,context,extendedSkillSchemas[i]));}
    skills.push(new WorkspaceSkill(102,context,extendedSkillSchemas[8]),new WorkspaceSkill(103,context,extendedSkillSchemas[9]));
  }
  skills.forEach((s:Skill)=>server.registry.register(s));
  server.registry.use(async (skill: Skill, _args: ToolArgs, next: () => Promise<ToolOutcome>): Promise<ToolOutcome> => {
    const outcome=await next();
    if (outcome.status!=='success') {return outcome;}
    const name=skill.schema.name;
    const verified: VerifiedOutcome=outcome as VerifiedOutcome;
    if (name==='solve_matrix_kernel_sympy' || name==='drive_canvas_tween') {
      const m=context.canvas?.readMatrix();
      if (m && m.length===4 && m.every(Number.isFinite)) {
        const f=analyze(m);
        verified.verifiedInvariants={det:f.det,rank:f.rank,nullity:f.nullity,isSingular:f.isSingular};
        context.tracker.recordPhysicalEvent(f.isSingular ? 'matrix_singular_detected' : 'rank_nullity_verified',{detail:'det='+compact(f.det)+', rank='+f.rank});
        if (f.isSingular) {context.tracker.recordPhysicalEvent('kernel_vector_verified',{detail:JSON.stringify(f.nullBasis)});}
      }
    } else if (name==='construct_counterexample_matrix') {
      context.tracker.recordPhysicalEvent('counterexample_constructed',{detail:outcome.detail || 'counterexample'});
    } else if (name==='drive_spatial_3d_transform') {
      const m3=context.canvas?.readSpaceMatrix?.();
      if (m3 && m3.length===9 && m3.every(Number.isFinite)) {
        const d3=determinant3(m3);
        verified.verifiedInvariants={det3:d3,isSingular:Math.abs(d3)<1e-4};
        context.tracker.recordPhysicalEvent(Math.abs(d3)<1e-4 ? 'matrix_singular_detected' : 'agent_concept_explored',{nodeId:'det',detail:'3D det3='+d3.toFixed(3)});
      }
    }
    return verified;
  });
}
