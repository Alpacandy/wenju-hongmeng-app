/**
 * 问矩 · 浏览器内置 Model Context Protocol (MCP) 标准运行时 (v2.0)
 * 遵循官方 Anthropic MCP / JSON-RPC 2.0 规范，对齐 DeepSeek Harness (dsh) 插件体系：
 * 1. 提供 tools/list 接口，向大模型透传严格的 JSON-Schema 工具定义；
 * 2. 提供 tools/call 接口，接收标准参数并通过 ToolRegistry 中间件分发至 Builtin Skills；
 * 3. 提供 resources/list 与 resources/read 接口，导出当前物理画板与代数状态上下文；
 * 4. 内置指标收集、耗时追踪与错误状态断言；
 * 5. 跨环境适配 (Browser Window / Node.js CommonJS)。
 */

let ToolRegistryRef;
if (typeof require !== 'undefined') {
  try { ToolRegistryRef = require('./ToolRegistry.js').ToolRegistry; } catch (e) {}
}
if (!ToolRegistryRef && typeof window !== 'undefined') {
  ToolRegistryRef = window.ToolRegistry;
}
if (!ToolRegistryRef) {
  // 简易 Fallback ToolRegistry
  ToolRegistryRef = class {
    constructor() { this.tools = new Map(); this.middlewares = []; this.metrics = new Map(); }
    use(mw) { this.middlewares.push(mw); }
    register(schema, handler, metadata = {}) { this.tools.set(schema.name, { schema, handler, metadata: { ...metadata } }); }
    getSchemas() { return Array.from(this.tools.values()).map(t => t.schema); }
    async invoke(name, args, ctx) {
      const t = this.tools.get(name);
      if (!t) return { success: false, code: -32601, message: `Tool not found: ${name}` };
      const d = await t.handler(args, ctx);
      return { success: true, data: d };
    }
    getMetrics() { return {}; }
  };
}

class InBrowserMCPServer {
  constructor(context = {}) {
    this.registry = new ToolRegistryRef();
    this.resources = new Map();
    this.context = context;

    // 挂载默认日志中间件
    this.registry.use(async (name, args, next) => {
      const t0 = Date.now();
      try {
        const res = await next(args);
        return res;
      } catch (err) {
        throw err;
      }
    });
  }

  /**
   * 设置全局依赖上下文 (mathEngine, workspaceVisualizer 等)
   */
  setContext(context) {
    this.context = Object.assign(this.context, context);
  }

  /**
   * 注册标准 MCP 工具
   * @param {Object} schema 符合 OpenAI / Anthropic Function Calling 的 Schema
   * @param {Function} handler 工具实际执行函数
   * @param {Object} metadata 附加元数据
   */
  registerTool(schema, handler, metadata = {}) {
    this.registry.register(schema, handler, metadata);
  }

  /**
   * 注册上下文资源
   */
  registerResource(uri, name, readHandler) {
    this.resources.set(uri, { uri, name, readHandler });
  }

  /**
   * 直接调用工具 (内部快捷方法)
   */
  async callTool(name, args = {}) {
    return await this.registry.invoke(name, args, this.context);
  }

  /**
   * 获取所有注册工具描述列表
   */
  listTools() {
    return this.registry.getSchemas();
  }

  /**
   * 获取工具调用度量报告
   */
  getMetrics() {
    return this.registry.getMetrics();
  }

  /**
   * 处理标准 JSON-RPC 2.0 MCP 请求
   * @param {Object} request { jsonrpc: "2.0", id: string|number, method: string, params: Object }
   * @returns {Promise<Object>} 标准 JSON-RPC 2.0 响应
   */
  async handleRequest(request) {
    if (!request || request.jsonrpc !== '2.0') {
      return {
        jsonrpc: '2.0',
        id: request?.id || null,
        error: { code: -32600, message: 'Invalid Request: jsonrpc must be "2.0"' }
      };
    }

    const { id, method, params } = request;

    try {
      switch (method) {
        case 'tools/list': {
          const toolList = this.registry.getSchemas();
          return {
            jsonrpc: '2.0',
            id,
            result: {
              tools: toolList
            }
          };
        }

        case 'tools/call': {
          if (!params || !params.name) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: 'Invalid params: tool name is required' }
            };
          }

          const invokeRes = await this.registry.invoke(params.name, params.arguments || {}, this.context);
          if (!invokeRes.success) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: invokeRes.code || -32000, message: invokeRes.message }
            };
          }

          const rawOutput = invokeRes.data;
          const textPayload = typeof rawOutput === 'string' ? rawOutput : JSON.stringify(rawOutput);

          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: textPayload
                }
              ],
              isError: rawOutput?.status === 'error',
              structuredData: rawOutput,
              meta: invokeRes.meta
            }
          };
        }

        case 'resources/list': {
          const resList = Array.from(this.resources.values()).map(r => ({
            uri: r.uri,
            name: r.name
          }));
          return {
            jsonrpc: '2.0',
            id,
            result: { resources: resList }
          };
        }

        case 'resources/read': {
          const res = this.resources.get(params?.uri);
          if (!res) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: `Resource not found: ${params?.uri}` }
            };
          }
          const content = await res.readHandler();
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri: res.uri,
                  mimeType: 'application/json',
                  text: typeof content === 'string' ? content : JSON.stringify(content)
                }
              ]
            }
          };
        }

        default:
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method not found: ${method}` }
          };
      }
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: err.message || 'Internal MCP Execution Error' }
      };
    }
  }
}

// 导出至浏览器环境与 Node.js 测试环境
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { InBrowserMCPServer };
}
if (typeof window !== 'undefined') {
  window.InBrowserMCPServer = InBrowserMCPServer;
}
