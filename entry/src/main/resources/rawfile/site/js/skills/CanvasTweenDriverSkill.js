/**
 * 问矩 · 画布仿射补间驱动技能 (CanvasTweenDriverSkill)
 * 职责：挂载 1200ms 超时看门狗，向几何画板派发 600ms 三次缓动补间指令，更新物理基底并高亮目标子空间
 */

let BaseSkillCanvas;
if (typeof require !== 'undefined') {
  try { BaseSkillCanvas = require('./BaseSkill.js').BaseSkill; } catch (e) {}
}
if (!BaseSkillCanvas && typeof window !== 'undefined') {
  BaseSkillCanvas = window.BaseSkill;
}
if (!BaseSkillCanvas) {
  BaseSkillCanvas = class { constructor(n, d) { this.name = n; this.description = d; } };
}

// B3：错误码唯一定义处 js/errorCodes.js（本文件只引用）
let ERR_TW = null;
if (typeof require !== 'undefined') {
  try { ERR_TW = require('../errorCodes.js'); } catch (e) {}
}
if (!ERR_TW && typeof window !== 'undefined') ERR_TW = window.ErrorCodes;
if (!ERR_TW) throw new Error('[CanvasTweenDriverSkill] js/errorCodes.js 未加载（index.html 中必须先于本 Skill 加载）');

class CanvasTweenDriverSkill extends BaseSkillCanvas {
  constructor() {
    super(
      'drive_canvas_affine_transform',
      '驱动几何实验画板执行连续仿射变换补间动画，更新基向量并高亮目标流形或子空间。'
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
          preset: {
            type: 'string',
            enum: ['singular', 'shear', 'cubist', 'identity'],
            description: '几何形态预设: singular(奇异降维临界态), shear(剪切态), cubist(毕加索晶体姿态), identity(单位标准基)'
          },
          target_basis: {
            type: 'object',
            properties: {
              a: { type: 'number' },
              b: { type: 'number' },
              c: { type: 'number' },
              d: { type: 'number' }
            },
            description: '自定义目标矩阵分量 [ [a, b], [c, d] ]'
          },
          highlight_subspace: {
            type: 'string',
            enum: ['kernel', 'column', 'none'],
            description: '高亮目标子空间: kernel(荧光洋红零空间射线), column(列空间投影线), none(无)'
          },
          duration_ms: {
            type: 'number',
            description: '补间动画时长 (毫秒)，默认 600ms'
          }
        }
      }
    };
  }

  async execute(args, context = {}) {
    const visualizer = context.workspaceVisualizer || (typeof window !== 'undefined' ? window.workspaceVisualizer : null);
    if (!visualizer) {
      if (args && args.allowSimulated === true) {
        return {
          status: 'simulated',
          preset: args.preset || 'singular',
          detail: `[模拟调度-显式允许] 画板环境离线，已标记 simulated（非 success）: ${args.preset || 'singular'}`,
          uiVisible: true
        };
      }
      return {
        status: 'error',
        error: ERR_TW.NO_VISUALIZER,
        preset: args.preset || 'singular',
        detail: '[M1] 无 workspaceVisualizer，拒绝假 success。画板离线时不得宣称变换完成。'
      };
    }

    const duration = args.duration_ms || 600;
    const highlight = args.highlight_subspace || 'kernel';

    // 1200ms 看门狗超时守卫，防止动画帧卡死死锁 Agent
    return new Promise((resolve) => {
      let isDone = false;
      const watchdog = setTimeout(() => {
        if (!isDone) {
          isDone = true;
          console.warn('[CanvasTweenDriverSkill] 触发 1200ms 补间超时看门狗兜底');
          resolve({
            status: 'error',
            error: ERR_TW.TWEEN_WATCHDOG_TIMEOUT,
            watchdogTriggered: true,
            finalMatrix: visualizer.matrix || null,
            detail: '[M1] 补间看门狗超时，不得记为 success'
          });
        }
      }, 1200);

      try {
        if (typeof visualizer.dispatchAgentTransform === 'function') {
          visualizer.dispatchAgentTransform({
            preset: args.preset,
            targetMatrix: args.target_basis,
            duration,
            highlight
          }).then((res) => {
            if (!isDone) {
              isDone = true;
              clearTimeout(watchdog);
              // B3 / S5：画板拒绝（如 INVALID_TARGET_MATRIX）原样上报，不得被包成 success
              if (res && res.status === 'error') {
                resolve({ ...res, status: 'error' });
                return;
              }
              resolve({
                status: 'success',
                ...res,
                detail: `画板成功完成平滑补间形变 (目标: ${args.preset || '自定义基底'}, 耗时: ${duration}ms)`
              });
            }
          }).catch((err) => {
            if (!isDone) {
              isDone = true;
              clearTimeout(watchdog);
              resolve({ status: 'error', error: err.message });
            }
          });
        } else {
          isDone = true;
          clearTimeout(watchdog);
          resolve({ status: 'error', error: ERR_TW.NO_DISPATCH_AGENT_TRANSFORM, detail: '[M1] 画板缺少 dispatchAgentTransform，拒绝虚拟 success' });
        }
      } catch (e) {
        if (!isDone) {
          isDone = true;
          clearTimeout(watchdog);
          resolve({ status: 'error', error: e.message });
        }
      }
    });
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CanvasTweenDriverSkill };
}
if (typeof window !== 'undefined') {
  window.CanvasTweenDriverSkill = CanvasTweenDriverSkill;
}
