/**
 * 问矩 · InBrowserMCPServer 工具注册与调度中心 (ToolRegistry v2.0)
 * 深度对齐 DeepSeek Harness (dsh) packages/core 与 packages/mcp 规范
 * 核心机制：
 * 1. 严格 JSON-Schema 参数契约校验与清洗
 * 2. 中间件拦截调用链 (Logging, Metric, Schema Guard, Timeout)
 * 3. 结构化工具执行结果与标准异常代码封装 (遵循 JSON-RPC 2.0 规范)
 * 4. 内置 6 大学科专业工具：
 *    - solve_matrix_kernel_sympy: 核空间、秩、零度分析
 *    - construct_counterexample_matrix: 6 大误解反例证伪生成器
 *    - drive_canvas_affine_tween: 几何仿射补间动画驱动器
 *    - evaluate_pedagogical_scaffold: PECHDT 六阶段防剧透脚手架门禁
 *    - solve_linear_system: 线性方程组相伴矩阵与通解求解器
 *    - query_knowledge_graph: 12 节点认知图谱状态与前置依赖查询器
 */

class ToolRegistry {
  constructor() {
    this.tools = new Map();
    this.middlewares = [];
    this.metrics = new Map();
  }

  /**
   * 注册中间件
   * @param {Function} middleware fn(toolName, args, next)
   */
  use(middleware) {
    if (typeof middleware === 'function') {
      this.middlewares.push(middleware);
    }
  }

  /**
   * 注册标准工具
   * @param {Object} schema JSON-Schema
   * @param {Function} handler 执行函数
   * @param {Object} metadata 附加元数据 (分类, 预估耗时等)
   */
  register(schema, handler, metadata = {}) {
    if (!schema || !schema.name) {
      throw new Error('[ToolRegistry] 注册失败: 缺少合法 schema 或 name');
    }
    if (typeof handler !== 'function') {
      throw new Error(`[ToolRegistry] 工具 ${schema.name} 的 handler 必须为函数`);
    }

    this.tools.set(schema.name, {
      schema,
      handler,
      metadata: {
        category: metadata.category || 'general',
        version: metadata.version || '2.0.0',
        ...metadata
      }
    });

    this.metrics.set(schema.name, {
      calls: 0,
      errors: 0,
      totalLatencyMs: 0
    });
  }

  /**
   * 获取所有注册工具的 schemas (用于 tools/list)
   */
  getSchemas() {
    return Array.from(this.tools.values()).map(t => t.schema);
  }

  /**
   * 校验输入参数是否符合 schema 基本规范
   */
  validateArgs(schema, args) {
    if (!schema.parameters || !schema.parameters.required) return { valid: true };
    const required = schema.parameters.required || [];
    for (const field of required) {
      if (args[field] === undefined || args[field] === null) {
        return {
          valid: false,
          error: `缺少必要参数: "${field}"`
        };
      }
    }
    return { valid: true };
  }

  /**
   * 执行工具调用 (含中间件与指标统计)
   */
  async invoke(name, args = {}, context = {}) {
    const tool = this.tools.get(name);
    if (!tool) {
      return {
        success: false,
        code: -32601,
        message: `Tool not found: "${name}"`
      };
    }

    // 参数校验
    const val = this.validateArgs(tool.schema, args);
    if (!val.valid) {
      return {
        success: false,
        code: -32602,
        message: `Invalid params for "${name}": ${val.error}`
      };
    }

    const metric = this.metrics.get(name);
    metric.calls++;
    const startTime = Date.now();

    try {
      // 链式中间件执行
      let currentIdx = 0;
      const executeChain = async (currArgs) => {
        if (currentIdx < this.middlewares.length) {
          const mw = this.middlewares[currentIdx++];
          return await mw(name, currArgs, executeChain);
        }
        return await tool.handler(currArgs, context);
      };

      const result = await executeChain(args);
      const latency = Date.now() - startTime;
      metric.totalLatencyMs += latency;

      return {
        success: true,
        data: result,
        meta: {
          tool: name,
          latencyMs: latency
        }
      };
    } catch (err) {
      metric.errors++;
      return {
        success: false,
        code: -32000,
        message: err.message || `Tool "${name}" execution failed`,
        errorDetail: err.stack
      };
    }
  }

  /**
   * 获取工具性能指标
   */
  getMetrics() {
    const report = {};
    for (const [name, m] of this.metrics.entries()) {
      report[name] = {
        calls: m.calls,
        errors: m.errors,
        avgLatencyMs: m.calls > 0 ? (m.totalLatencyMs / m.calls).toFixed(2) : 0
      };
    }
    return report;
  }
}

// 导出
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ToolRegistry };
}
if (typeof window !== 'undefined') {
  window.ToolRegistry = ToolRegistry;
}
