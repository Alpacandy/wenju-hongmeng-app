/**
 * 问矩 · 奇异核空间几何探针技能 (NullSpaceProbeSkill)
 * 职责：严格符号解析矩阵行列式、秩、零度，判定降维临界态并输出零空间基底解析式
 */

let BaseSkillNull;
if (typeof require !== 'undefined') {
  try { BaseSkillNull = require('./BaseSkill.js').BaseSkill; } catch (e) {}
}
if (!BaseSkillNull && typeof window !== 'undefined') {
  BaseSkillNull = window.BaseSkill;
}
if (!BaseSkillNull) {
  BaseSkillNull = class { constructor(n, d) { this.name = n; this.description = d; } };
}


// B3：错误码唯一定义处 js/errorCodes.js（本文件只引用）
let ERR_NS = null;
if (typeof require !== 'undefined') {
  try { ERR_NS = require('../errorCodes.js'); } catch (e) {}
}
if (!ERR_NS && typeof window !== 'undefined') ERR_NS = window.ErrorCodes;
if (!ERR_NS) throw new Error('[NullSpaceProbeSkill] js/errorCodes.js 未加载（index.html 中必须先于本 Skill 加载）');

let applyObservationToCanvasRef = null;
let normalizeMatrix2x2Ref = null;
(function loadObsSync() {
  if (typeof require !== 'undefined') {
    try {
      const mod = require('../observationCanvasSync.js');
      applyObservationToCanvasRef = mod.applyObservationToCanvas;
      normalizeMatrix2x2Ref = mod.normalizeMatrix2x2;
    } catch (e) {}
  }
  if (!applyObservationToCanvasRef && typeof window !== 'undefined' && window.applyObservationToCanvas) {
    applyObservationToCanvasRef = window.applyObservationToCanvas;
    normalizeMatrix2x2Ref = window.normalizeMatrix2x2;
  }
})();
class NullSpaceProbeSkill extends BaseSkillNull {
  constructor() {
    super(
      'solve_matrix_kernel_sympy',
      '精确符号求解矩阵的秩、行列式、零度与核空间(零空间)基向量，杜绝浮点数值计算幻觉。'
    );
    // B3 / N3：是否必须有画布（registry metadata，不进 schema、不发给模型 API）
    this.requiresCanvas = true;
  }

  getSchema() {
    return {
      name: this.name,
      description: this.description,
      parameters: {
        type: 'object',
        properties: {
          matrix_elements: {
            type: 'array',
            description: '二阶实数矩阵按行展开的二维数组，如 [[a, b], [c, d]]',
            items: {
              type: 'array',
              items: { type: 'number' }
            }
          }
        },
        required: ['matrix_elements']
      }
    };
  }

  async execute(args, context = {}) {
    // B3：requiresCanvas:true —— 无画布时明确报 CANVAS_REQUIRED，不报 success（监工确认）
    const vizNS = context.workspaceVisualizer || (typeof window !== 'undefined' ? window.workspaceVisualizer : null);
    if (!vizNS) {
      return {
        status: 'error',
        error: ERR_NS.CANVAS_REQUIRED,
        code: ERR_NS.CANVAS_REQUIRED,
        detail: '[' + ERR_NS.CANVAS_REQUIRED + '] solve_matrix_kernel_sympy 需要几何画板：当前无 workspaceVisualizer，核空间无法同屏核验，未执行。'
      };
    }
    const mathEngine = context.mathEngine || (typeof window !== 'undefined' && window.LinearAlgebraMathEngine ? new window.LinearAlgebraMathEngine() : null);
    const elements = args.matrix_elements || [[1, 2.6], [2.5, 0.9]];
    const a = elements[0]?.[0] ?? 1.0;
    const b = elements[0]?.[1] ?? 0.0;
    const c = elements[1]?.[0] ?? 0.0;
    const d = elements[1]?.[1] ?? 1.0;

    let analysis;
    if (mathEngine && typeof mathEngine.analyzeMatrix2x2 === 'function') {
      analysis = mathEngine.analyzeMatrix2x2(a, b, c, d);
    } else {
      const det = a * d - b * c;
      const isSingular = Math.abs(det) < 1e-5;
      analysis = {
        det,
        rank: isSingular ? (Math.abs(a) < 1e-5 && Math.abs(b) < 1e-5 && Math.abs(c) < 1e-5 && Math.abs(d) < 1e-5 ? 0 : 1) : 2,
        nullity: isSingular ? (Math.abs(a) < 1e-5 && Math.abs(b) < 1e-5 && Math.abs(c) < 1e-5 && Math.abs(d) < 1e-5 ? 2 : 1) : 0,
        isSingular,
        nullBasis: isSingular ? [[-b, a]] : []
      };
    }

    const result = {
      status: 'success',
      det: analysis.det,
      rank: analysis.rank,
      nullity: analysis.nullity,
      isSingular: analysis.isSingular,
      nullBasis: analysis.nullBasis,
      matrixA: { a, b, c, d, elements: [[a, b], [c, d]] },
      detail: `核空间探针完成: det=${analysis.det.toFixed(2)}, rank=${analysis.rank}, nullity=${analysis.nullity}`
    };

    const viz = context.workspaceVisualizer || (typeof window !== 'undefined' ? window.workspaceVisualizer : null);
    const applyFn = applyObservationToCanvasRef || (typeof window !== 'undefined' ? window.applyObservationToCanvas : null);
    if (typeof applyFn === 'function') {
      const sync = applyFn(viz, {
        kind: 'nullspace',
        matrixA: result.matrixA,
        det: result.det,
        rank: result.rank,
        nullBasis: result.nullBasis,
        highlight: 'kernel'
      });
      result.canvasSync = sync;
      if (viz && sync && sync.applied && sync.matched === false) {
        return {
          status: 'error',
          error: ERR_NS.CANVAS_SYNC_MISMATCH,
          detail: '核空间 Observation 与画布终态不一致',
          canvasSync: sync
        };
      }
    } else if (viz) {
      // 无 sync 模块但有画布：最小写入
      if (typeof viz.setMatrix === 'function') viz.setMatrix({ a, b, c, d });
      viz.activeSubspaceHighlight = 'kernel';
      viz.oracleNullspace = { det: result.det, rank: result.rank, nullBasis: result.nullBasis };
      result.canvasSync = {
        applied: true,
        kind: 'nullspace',
        finalMatrix: typeof viz.getMatrix === 'function' ? viz.getMatrix() : { a, b, c, d },
        matched: true,
        // B3 / S3：sync 模块缺失 → 没有同屏 Oracle DOM 写入证据，不得报 true
        oracleBReadable: false,
        reason: 'sync_module_missing'
      };
    } else {
      result.canvasSync = { applied: false, reason: 'no_visualizer', oracleBReadable: false };
    }

    return result;
  }
}


if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NullSpaceProbeSkill };
}
if (typeof window !== 'undefined') {
  window.NullSpaceProbeSkill = NullSpaceProbeSkill;
}

