/**
 * 问矩 · 画布矢量图元物理驱动技能 (CanvasGraphicsDriverSkill v1.0)
 * 对标 ZCode & DeepSeek Harness 生产力工作区交互
 * 职责：接收 Agent 派发的图形指令，在左侧 2D 画布真实光栅化渲染几何矢量图元 (菱形/多边形/圆/矩形/函数曲线)
 */

let BaseSkillGraphics;
if (typeof require !== 'undefined') {
  try { BaseSkillGraphics = require('./BaseSkill.js').BaseSkill; } catch (e) {}
}
if (!BaseSkillGraphics && typeof window !== 'undefined') {
  BaseSkillGraphics = window.BaseSkill;
}
if (!BaseSkillGraphics) {
  BaseSkillGraphics = class { constructor(n, d) { this.name = n; this.description = d; } };
}

// B3：错误码唯一定义处 js/errorCodes.js（本文件只引用）
let ERR_GR = null;
if (typeof require !== 'undefined') {
  try { ERR_GR = require('../errorCodes.js'); } catch (e) {}
}
if (!ERR_GR && typeof window !== 'undefined') ERR_GR = window.ErrorCodes;
if (!ERR_GR) throw new Error('[CanvasGraphicsDriverSkill] js/errorCodes.js 未加载（index.html 中必须先于本 Skill 加载）');

class CanvasGraphicsDriverSkill extends BaseSkillGraphics {
  constructor() {
    super(
      'render_canvas_graphics',
      '在左侧工作区交互画布上绘制高质感物理矢量图元（支持菱形 diamond、多边形 polygon、圆形 circle、矩形 rectangle、函数曲线 function_curve 等），可定制顶点、跨度、发光配色与几何标签。'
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
          shapes: {
            type: 'array',
            description: '待绘制的矢量图元定义列表',
            items: {
              type: 'object',
              properties: {
                type: {
                  type: 'string',
                  enum: ['diamond', 'polygon', 'circle', 'rectangle', 'function_curve'],
                  description: '图元类型：diamond(菱形), polygon(任意多边形), circle(圆), rectangle(矩形), function_curve(函数曲线)'
                },
                centerX: { type: 'number', description: '图形中心数学坐标 X (默认 0)' },
                centerY: { type: 'number', description: '图形中心数学坐标 Y (默认 0)' },
                width: { type: 'number', description: '图形水平跨度 (适用于 diamond, rectangle)' },
                height: { type: 'number', description: '图形垂直跨度 (适用于 diamond, rectangle)' },
                vertices: {
                  type: 'array',
                  description: '多边形顶点坐标列表 [[x0, y0], [x1, y1], ...]',
                  items: { type: 'array', items: { type: 'number' } }
                },
                radius: { type: 'number', description: '圆半径 (适用于 circle)' },
                expression: { type: 'string', description: '函数表达式 (适用于 function_curve，如 "Math.sin(x)" 或 "x*x - 1")' },
                domain: {
                  type: 'array',
                  description: '函数定义域区间 [minX, maxX] (适用于 function_curve，默认 [-4, 4])',
                  items: { type: 'number' }
                },
                fillColor: { type: 'string', description: '半透明填充颜色 (如 "rgba(56, 189, 248, 0.22)")' },
                strokeColor: { type: 'string', description: '边框描边颜色 (如 "#38bdf8")' },
                glowColor: { type: 'string', description: '外发光霓虹颜色 (如 "#38bdf8")' },
                label: { type: 'string', description: '几何标签文字标注 (如 "菱形 ABCD")' }
              },
              required: ['type']
            }
          },
          clear: {
            type: 'boolean',
            description: '是否清空先前绘制的图元（默认 true，false 为在当前画布叠加图元）',
            default: true
          },
          title: {
            type: 'string',
            description: '本次绘图任务描述标题'
          }
        },
        required: ['shapes']
      }
    };
  }

  async execute(args, context = {}) {
    const rawShapes = args.shapes || [];
    const shapeList = Array.isArray(rawShapes) ? rawShapes : [rawShapes];
    const shouldClear = args.clear !== false;
    const title = args.title || '自定义矢量图形';

    if (shapeList.length === 0) {
      return {
        status: 'error',
        error: '图元列表不能为空，请至少提供一个待绘制的图元对象。',
        renderedShapes: 0
      };
    }

    // 工业级参数边界前置断言 (Chaos Resilience L1 防护)
    for (let i = 0; i < shapeList.length; i++) {
      const sh = shapeList[i];
      if (!sh || typeof sh !== 'object') {
        return { status: 'error', error: `图元索引 [${i}] 不是有效对象`, renderedShapes: 0 };
      }
      const t = (sh.type || 'diamond').toLowerCase();
      if (t === 'diamond') {
        const w = Number(sh.width ?? 3.0);
        const h = Number(sh.height ?? 3.0);
        if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0) {
          return { status: 'error', error: `菱形参数异常: 跨度宽与高必须大于0 (当前: width=${sh.width}, height=${sh.height})`, renderedShapes: 0 };
        }
      } else if (t === 'circle') {
        const r = Number(sh.radius ?? 1.5);
        if (isNaN(r) || r <= 0) {
          return { status: 'error', error: `圆形参数异常: 半径必须大于0 (当前: radius=${sh.radius})`, renderedShapes: 0 };
        }
      } else if (t === 'polygon') {
        if (!Array.isArray(sh.vertices) || sh.vertices.length < 3) {
          return { status: 'error', error: `多边形参数异常: 必须包含至少 3 个顶点坐标`, renderedShapes: 0 };
        }
      }
    }

    const visualizer = context.workspaceVisualizer || (typeof window !== 'undefined' ? window.workspaceVisualizer : null);
    if (visualizer && typeof visualizer.setCustomGraphics === 'function') {
      try {
        const res = visualizer.setCustomGraphics(shapeList, { clear: shouldClear, title });
        
        // 投递真实认知追踪物理事件
        if (context.cognitiveTracker && typeof context.cognitiveTracker.recordPhysicalEvent === 'function') {
          context.cognitiveTracker.recordPhysicalEvent('canvas_graphics_rendered', {
            title,
            count: res.renderedCount
          });
        }

        return {
          status: 'success',
          renderedShapes: res.renderedCount,
          summary: `已在左侧交互画布成功绘制 ${res.renderedCount} 个物理矢量图元 (${title})`,
          details: res.shapes.map(s => ({
            type: s.type,
            label: s.label,
            verticesCount: s.vertices ? s.vertices.length : 0,
            fillColor: s.fillColor,
            strokeColor: s.strokeColor
          }))
        };
      } catch (err) {
        return {
          status: 'error',
          error: `画布图元光栅化执行失败: ${err.message}`,
          renderedShapes: 0
        };
      }
    }

    // 离线/环境降级：禁止假 success
    if (args && args.allowSimulated === true) {
      return {
        status: 'simulated',
        warning: 'Canvas 渲染环境离线',
        renderedShapes: 0,
        summary: `[simulated] 未真实渲染 ${shapeList.length} 个图元 (${title})`,
        uiVisible: true
      };
    }
    return {
      status: 'error',
      error: ERR_GR.NO_VISUALIZER,
      renderedShapes: 0,
      summary: `[M1] Canvas 离线，拒绝假 success（${title}）`
    };
  }
}

if (typeof window !== 'undefined') {
  window.CanvasGraphicsDriverSkill = CanvasGraphicsDriverSkill;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CanvasGraphicsDriverSkill };
}
