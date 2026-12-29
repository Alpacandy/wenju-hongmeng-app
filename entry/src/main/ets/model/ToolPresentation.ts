import type {ToolArgs,ToolOutcome} from './Types.ts';
const labels=new Map<string,string>([
  ['solve_matrix_kernel_sympy','⌕  零空间分析'],['construct_counterexample_matrix','◇  矩阵反例'],
  ['drive_canvas_affine_transform','↗  画板矩阵变换'],['render_canvas_graphics','✧  几何图元绘制'],
  ['solve_linear_system','＝  线性方程组求解'],['evaluate_pedagogical_scaffold','◎  探究阶段评估'],
  ['query_knowledge_graph','⌘  概念查询'],['execute_code_sandbox','▷  代码执行'],
  ['multimodal_ocr_document_parser','▤  图片文字识别'],['translate_technical_text','文  技术翻译'],
  ['math_experiment','◈  内置实验'],['compute_rref_steps','≡  行化简与主元'],
  ['verify_math_claim','✓  数学命题核验'],['analyze_eigen_and_diagonalize','λ  特征分解'],
  ['analyze_plu_and_quadratic_form','▦  矩阵分解与二次型'],['inspect_workspace','◎  查看当前画板'],
  ['render_interactive_artifact','◫  交互作品'],['drive_spatial_3d_transform','◇  三维矩阵变换'],
  ['compute_projection_and_least_squares','⊥  正交投影与拟合'],['compute_svd_geometry','◇  奇异值分解'],
  ['generate_visual_illustration','▧  插画生成'],['manage_workspace_file','▣  工作区文件']
]);
export function toolLabel(name:string):string{return labels.get(name) ?? '工具执行';}
const errors=new Map<string,string>([
  ['AUTH_401','密钥验证失败，请检查模型设置。'],['NO_API_KEY','请在模型设置中配置密钥。'],
  ['CLOUD_ERROR','模型服务请求失败。'],['LOCAL_ERROR','本地操作失败。'],['MODEL_NO_TOOLCALL','本轮未执行指定工具。'],
  ['TOOL_ARGS_INVALID','工具参数无效。'],['CANVAS_REQUIRED','请先打开实验画板。'],['CANVAS_SYNC_MISMATCH','画板回读值与目标不一致。'],
  ['TWEEN_WATCHDOG_TIMEOUT','画板变换超时。'],['PECHDT_GATE','请先完成当前探究阶段。'],
  ['SKILL_LOAD_FAILED','工具加载失败。'],['NO_SILENT_FALLBACK','当前操作缺少必要条件。'],['NO_MCP_SERVER','工具服务不可用。'],
  ['INVALID_TARGET_MATRIX','目标矩阵无效。'],['NO_VISUALIZER','画板不可用。'],['NO_DISPATCH_AGENT_TRANSFORM','画板无法执行变换。'],
  ['CANVAS_SYNC_B_NOT_READABLE','无法读取参考矩阵。'],['MATH_ENGINE_UNAVAILABLE','代数计算服务不可用。'],
  ['INVALID_TARGET_PROPERTY','待检验性质无效。'],['INVALID_MATRIX_DIMENSIONS','矩阵维数不符合要求。'],
  ['INVALID_MATRIX_ELEMENTS','矩阵元素无效。'],['INVERTIBLE_MATRIX_NO_KERNEL','可逆矩阵的核只含零向量。'],
  ['SINGULAR_MATRIX_NO_INVERSE','奇异矩阵没有逆矩阵。'],['SCALAR_MATRIX_CENTRAL','数量矩阵与每个同阶矩阵可交换。'],
  ['UNHANDLED_PROPERTY','该性质暂不支持。'],['EXECUTION_EXCEPTION','工具执行失败。']
]);
export function localizedMessage(value:string):string {
  return value.replace(/\b[A-Za-z]+(?:_[A-Za-z0-9]+)+\b/g,(token:string):string=>{
    const tool=labels.get(token);
    return tool ? tool.slice(tool.indexOf('  ')+2) : errors.get(token)?.replace(/。$/,'') ?? token;
  });
}
export function userError(code:string,detail:string=''):string {
  const reason=errors.get(code) ?? '操作未完成。';
  if(detail && !/^[A-Z][A-Z_0-9]+$/.test(detail)){
    if(code==='AUTH_401'){return reason+' '+detail;}
    return detail.replace(/\b[A-Z]+(?:_[A-Z0-9]+)+\b/g,(v:string):string=>errors.get(v) ?? v);
  }
  return reason;
}
interface ToolReading extends ToolOutcome {
  rank?:number;nullity?:number;particularSolution?:number[];solutionType?:string;finalMatrix?:number[];
  renderedShapes?:number;stdout?:string;extractedText?:string;translatedText?:string;stageName?:string;
}
function reading(result:ToolReading):string {
  if(result.solutionType==='INCONSISTENT'){return '方程组无解';}
  if(result.particularSolution?.length){return '特解 ('+result.particularSolution.join(', ')+')';}
  if(result.rank!==undefined && result.nullity!==undefined){return '秩 '+result.rank+'，零空间维数 '+result.nullity;}
  if(result.finalMatrix?.length===4){return '画板矩阵 ('+result.finalMatrix.slice(0,2).join(', ')+') ('+result.finalMatrix.slice(2).join(', ')+')';}
  if(result.renderedShapes!==undefined){return '已绘制 '+result.renderedShapes+' 个图元';}
  const output=result.stdout || result.translatedText || result.extractedText || result.stageName || result.detail;
  return output && !/^[{[]/.test(output) ? output.slice(0,100) : '已完成';
}
export function toolSummary(args:ToolArgs,result?:ToolOutcome):string {
  if(result?.status==='error'){return userError(result.code ?? '',result.detail);}
  const subject=(args.experiment?'内置实验 · '+args.experiment:'') || args.title || args.prompt || args.filepath || args.node_id || args.text ||
    (args.matrix_a || args.matrix_elements)?.map((r:number[])=>'('+r.join(', ')+')').join(' ') ||
    (args.shapes ? args.shapes.length+' 个图元' : '') || (args.code ? (args.language ?? '代码')+' · '+args.code.split('\n').length+' 行' : '');
  return [subject?.slice(0,72),result ? reading(result as ToolReading) : '正在执行…'].filter((v:string|undefined)=>!!v).join('  ·  ');
}
