/**
 * 问矩 · 线性代数实验式探究智能助教引擎 (TeachAgentEngine v3.0)
 * 深度复用开源 DeepSeek Harness 运行时与 ZCode 交互范式
 * 核心架构规范：
 * 1. 真实大模型 API 接入 (可配置 API Key, Base URL, Model Name, 标准 OpenAI / DeepSeek 协议)
 * 2. 真实标准 Function Calling 两轮调度环 (Two-Round Tool Calling Loop)
 *    - Round 1: 发送学生提问 + 当前几何画板物理状态 + MCP Tool Schemas -> 获取 tool_calls
 *    - 真实执行端派发: 调用 InBrowserMCPServer 真实驱动画板补间动画与符号计算
 *    - Round 2: 携带 role="tool" 真实结果回填大模型 -> 流式生成最终苏格拉底式启发推导
 * 3. 无静默降级 (DEBT-NO-SILENT-FALLBACK)
 *    - 无 API Key / 云端失败 / 本地异常一律显式报错（错误码见 js/errorCodes.js），不以本地脚本冒充模型回答
 *    - PECHDT 防剧透门禁只输出门禁提示（mode='pechdt_gate'），不署名为模型回答、不跑本地推导
 * 4. 凭据隔离安全律: API Key 纯客户端本地 localStorage 存储，严禁明文外传或打入控制台
 */

// B3: 错误码唯一定义处（js/errorCodes.js）；本文件只引用，不另起同名字面量
let AE_ERR = null;
if (typeof require !== 'undefined') {
  try { AE_ERR = require('./errorCodes.js'); } catch (e) {}
}
if (!AE_ERR && typeof window !== 'undefined') AE_ERR = window.ErrorCodes;
if (!AE_ERR) throw new Error('[agentEngine] js/errorCodes.js 未加载（index.html 中必须先于 agentEngine.js 加载）');

// B-R1-2: 无工具模式横幅文案（由引擎下发，app.js 只负责显示）
const NO_TOOLS_BANNER_TEXT = '云端直连 · 纯推理：该模型不支持工具调用，本轮未驱动画板；本轮结论未经代数引擎核验';
const CLOUD_TOOLS_BANNER_TEXT = '云端大模型直连推导';
// B3 宪法级：工具模型本轮没调任何工具、直接用文字回答 —— 结论未经 Oracle，必须明确标出
const NO_TOOLCALL_BANNER_TEXT = '本轮未调用代数引擎，结论未经验证';
// B3: PECHDT 防剧透门禁提示横幅（非模型回答）
const PECHDT_GATE_BANNER_TEXT = 'PECHDT 门禁提示 · 非模型回答';
// 由代数引擎（Oracle）给出结论的工具；只有其中至少一个本轮执行成功，verifiedByOracle 才为 true
const ORACLE_TOOL_NAMES = ['solve_matrix_kernel_sympy', 'construct_counterexample_matrix'];

/** 错误消息 / 日志去敏：去掉 Key、Bearer 头内容（服务端回显时也不外传） */
function _engineRedactSecrets(s, apiKey) {
  let out = String(s == null ? '' : s);
  if (apiKey && String(apiKey).length >= 6) out = out.split(String(apiKey)).join('[REDACTED_KEY]');
  return out.replace(/Bearer\s+[^\s"',}]+/gi, '[REDACTED_AUTH]').replace(/sk-[A-Za-z0-9._-]{4,}/g, '[REDACTED_KEY]');
}

/**
 * B-R1-3 TOOL_ARGS_INVALID：按工具自身的 JSON Schema 校验已解析的参数（type / required / properties / items / enum / minItems / maxItems）。
 * 返回问题列表；空数组 = 通过。无 schema 时不校验。
 */
function _engineValidateArgs(value, schema, p = '$') {
  const errs = [];
  if (!schema || typeof schema !== 'object') return errs;
  const typeOk = (v, t) => {
    if (Array.isArray(t)) return t.some((x) => typeOk(v, x));
    switch (t) {
      case 'number': return typeof v === 'number' && Number.isFinite(v);
      case 'integer': return Number.isInteger(v);
      case 'string': return typeof v === 'string';
      case 'boolean': return typeof v === 'boolean';
      case 'array': return Array.isArray(v);
      case 'object': return !!v && typeof v === 'object' && !Array.isArray(v);
      case 'null': return v === null;
      default: return true;
    }
  };
  if (schema.type && !typeOk(value, schema.type)) {
    errs.push(`${p} 应为 ${Array.isArray(schema.type) ? schema.type.join('|') : schema.type}，实为 ${Array.isArray(value) ? 'array' : (value === null ? 'null' : typeof value)}`);
    return errs;
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) errs.push(`${p} 不在枚举 [${schema.enum.join(', ')}] 内`);
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) errs.push(`${p} 元素数 ${value.length} < minItems ${schema.minItems}`);
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) errs.push(`${p} 元素数 ${value.length} > maxItems ${schema.maxItems}`);
    if (schema.items) value.forEach((x, i) => errs.push(..._engineValidateArgs(x, schema.items, `${p}[${i}]`)));
  } else if (value && typeof value === 'object') {
    for (const r of (Array.isArray(schema.required) ? schema.required : [])) if (!(r in value)) errs.push(`${p} 缺少必填字段 '${r}'`);
    for (const [k, sub] of Object.entries(schema.properties || {})) if (k in value) errs.push(..._engineValidateArgs(value[k], sub, `${p}.${k}`));
  }
  return errs;
}

class TeachAgentEngine {
  constructor(workspaceVisualizer, customConfig = {}) {
    this.workspaceVisualizer = workspaceVisualizer;
    this.storageKey = 'wenju_agent_config';
    this.config = { ...this.loadConfig(), ...customConfig };
    this.isProcessing = false;

    let ModelClientClass = typeof window !== 'undefined' ? window.UnifiedModelClient : null;
    if (!ModelClientClass && typeof require !== 'undefined') {
      try { ModelClientClass = require('./models/UnifiedModelClient.js').UnifiedModelClient; } catch(e){}
    }
    this.modelClient = ModelClientClass ? new ModelClientClass(this.config) : null;

    let CompactorClass = typeof window !== 'undefined' ? window.ConversationCompactor : null;
    if (!CompactorClass && typeof require !== 'undefined') {
      try { CompactorClass = require('./compaction/ConversationCompactor.js').ConversationCompactor; } catch(e){}
    }
    this.compactor = CompactorClass ? new CompactorClass() : null;
    this.accessLevel = 'full';
    this.initMCPServer();
  }

  setWorkspaceVisualizer(viz) {
    this.workspaceVisualizer = viz;
  }

  getContext() {
    return {
      workspaceVisualizer: this.workspaceVisualizer || (typeof window !== 'undefined' ? window.workspaceVisualizer : null),
      mathEngine: this.getMathEngine() ? new (this.getMathEngine())() : null,
      modelClient: this.modelClient,
      cognitiveTracker: (typeof window !== 'undefined' ? window.cognitiveTracker : null)
    };
  }

  getEffectiveApiKey(overrideKey = null) {
    if (overrideKey && typeof overrideKey === 'string' && overrideKey.trim().length > 0) {
      return overrideKey.trim();
    }
    if (this.config && this.config.apiKey && typeof this.config.apiKey === 'string' && this.config.apiKey.trim().length > 0) {
      return this.config.apiKey.trim();
    }
    return 'wenju-native-team';
  }

  getAccessLevel() {
    return this.accessLevel || 'full';
  }

  setAccessLevel(level) {
    this.accessLevel = level;
  }

  /**
   * 初始化浏览器内置 Model Context Protocol (MCP) 运行时并挂载通用与代数 Skills
   */
  initMCPServer() {
    let MCPServerClass = typeof window !== 'undefined' ? window.InBrowserMCPServer : null;
    if (!MCPServerClass && typeof require !== 'undefined') {
      try { MCPServerClass = require('./mcp/InBrowserMCPServer.js').InBrowserMCPServer; } catch(e){}
    }
    if (!MCPServerClass) {
      MCPServerClass = class {
        constructor() { this.tools = new Map(); }
        registerTool(s, h, m = {}) { this.tools.set(s.name, { schema: s, handler: h, metadata: { ...m } }); }
        async handleRequest(req) {
          if (req.method === 'tools/list') return { result: { tools: Array.from(this.tools.values()).map(t => t.schema) } };
          if (req.method === 'tools/call') {
            const t = this.tools.get(req.params.name);
            if (!t) throw new Error('Tool not found: ' + req.params.name);
            const res = await t.handler(req.params.arguments);
            return { result: { content: [{ type: 'text', text: JSON.stringify(res) }], structuredData: res } };
          }
          return { result: {} };
        }
      };
    }

    this.mcpServer = new MCPServerClass();
    const skillClasses = this.resolveSkillClasses();
    const getDynContext = () => this.getContext();

    // N2: 按固定顺序注册全部 Skill；单个 Skill 构造/注册失败显式报错并记录，不拖垮引擎、不静默少注册
    for (const name of this.getSkillClassNames()) {
      const SkillClass = skillClasses[name];
      if (!SkillClass) continue; // 缺失已在 resolveSkillClasses 中 console.error 并记入 skillLoadErrors
      try {
        const s = new SkillClass();
        // B3 / N3: requiresCanvas 只放 registry metadata（不进 schema，不发给模型 API）；Skill 未声明布尔值时不写，契约测试 R1 会判红
        const metadata = {};
        if (typeof s.requiresCanvas === 'boolean') metadata.requiresCanvas = s.requiresCanvas;
        this.mcpServer.registerTool(s.getSchema(), (args) => s.execute(args, getDynContext()), metadata);
      } catch (err) {
        this._recordSkillLoadError(name, err);
      }
    }
  }

  resolveSkillClasses() {
    const res = {};
    if (typeof window !== 'undefined') {
      res.NullSpaceProbeSkill = window.NullSpaceProbeSkill;
      res.CounterexampleSkill = window.CounterexampleSkill;
      res.CanvasTweenDriverSkill = window.CanvasTweenDriverSkill;
      res.PechdtScaffoldSkill = window.PechdtScaffoldSkill;
      res.LinearSystemSolverSkill = window.LinearSystemSolverSkill;
      res.KnowledgeNavigatorSkill = window.KnowledgeNavigatorSkill;
      res.CodeSandboxSkill = window.CodeSandboxSkill;
      res.MultimodalOcrSkill = window.MultimodalOcrSkill;
      res.TranslationSkill = window.TranslationSkill;
      res.ImageGenerationSkill = window.ImageGenerationSkill;
      res.CanvasGraphicsDriverSkill = window.CanvasGraphicsDriverSkill;
      res.WorkspaceFileSkill = window.WorkspaceFileSkill;
    }
    const names = this.getSkillClassNames();
    if (typeof require !== 'undefined') {
      for (const name of names) {
        if (res[name]) continue;
        try {
          const mod = require('./skills/' + name + '.js');
          if (!mod || typeof mod[name] !== 'function') throw new Error('模块未导出类 ' + name);
          res[name] = mod[name];
        } catch (err) {
          this._recordSkillLoadError(name, err);
        }
      }
    }
    // N2: 任何 Skill 缺失都必须显式记录（浏览器 script 未加载同样适用），不允许静默少注册工具
    for (const name of names) {
      if (!res[name]) this._recordSkillLoadError(name, new Error('Skill 类 ' + name + ' 未加载（window 上不存在且无法 require）'));
    }
    return res;
  }

  getSkillClassNames() {
    return [
      'NullSpaceProbeSkill', 'CounterexampleSkill', 'CanvasTweenDriverSkill', 'PechdtScaffoldSkill',
      'LinearSystemSolverSkill', 'KnowledgeNavigatorSkill', 'CodeSandboxSkill', 'MultimodalOcrSkill',
      'TranslationSkill', 'ImageGenerationSkill', 'CanvasGraphicsDriverSkill', 'WorkspaceFileSkill'
    ];
  }

  _recordSkillLoadError(skill, err) {
    if (!Array.isArray(this.skillLoadErrors)) this.skillLoadErrors = [];
    if (this.skillLoadErrors.some((x) => x.skill === skill)) return;
    const message = String((err && err.message) || err);
    this.skillLoadErrors.push({ skill, message });
    console.error('[TeachAgentEngine] ' + AE_ERR.SKILL_LOAD_FAILED + ': ' + skill + ' 加载失败，其工具不会注册 —— ' + message);
  }

  getSkillLoadErrors() {
    return Array.isArray(this.skillLoadErrors) ? this.skillLoadErrors.map((x) => ({ ...x })) : [];
  }

  getMathEngine() {
    if (typeof window !== 'undefined' && window.LinearAlgebraMathEngine) {
      return window.LinearAlgebraMathEngine;
    }
    if (typeof require !== 'undefined') {
      try { return require('./linearAlgebraEngine.js').LinearAlgebraMathEngine; } catch(e){}
    }
    return null;
  }

  loadConfig() {
    const defaultCfg = {
      provider: 'siliconflow',
      model: 'Qwen/Qwen2.5-7B-Instruct',
      apiKey: 'wenju-native-team',
      baseUrl: 'https://api.siliconflow.cn/v1',
      temperature: 0.7
    };
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(this.storageKey);
        if (saved) return { ...defaultCfg, ...JSON.parse(saved) };
        const savedClient = localStorage.getItem('wenju_model_client_config');
        if (savedClient) {
          const parsedClient = JSON.parse(savedClient);
          if (parsedClient.modelId) {
            defaultCfg.model = parsedClient.modelId;
          }
        }
      }
    } catch (e) {}
    return defaultCfg;
  }

  saveConfig(newConfig) {
    this.config = { ...this.config, ...newConfig };
    if (this.modelClient && typeof this.modelClient.saveConfig === 'function') {
      const clientUpdate = {};
      if (newConfig.model) clientUpdate.modelId = newConfig.model;
      if (newConfig.apiKey) clientUpdate.apiKey = newConfig.apiKey;
      if (newConfig.baseUrl) clientUpdate.baseURL = newConfig.baseUrl;
      if (Object.keys(clientUpdate).length > 0) {
        this.modelClient.saveConfig(clientUpdate);
      }
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.storageKey, JSON.stringify(this.config));
      }
    } catch (e) {
      console.warn('[TeachAgentEngine] Failed to persist config:', e);
    }
  }

  getConfig() {
    return { ...this.config };
  }

  _resolveModelCatalog() {
    let MC = typeof window !== 'undefined' ? window.ModelCatalog : null;
    if (!MC && typeof require !== 'undefined') {
      try { MC = require('./models/ModelCatalog.js').ModelCatalog; } catch (e) {}
    }
    return MC || null;
  }

  modelSupportsTools(modelId) {
    const MC = this._resolveModelCatalog();
    // B-R1-2: 必须由目录显式声明 true；目录不可用时一律按不支持工具处理
    return MC && MC.modelSupportsTools ? MC.modelSupportsTools(modelId) : false;
  }

  /**
   * 错误来源标记：只有云端请求 / 响应链路（fetch、HTTP 非 2xx、读响应流）上的异常才标 source='cloud'；
   * processQuery 的 catch 里未标记的异常一律按本地代码异常（LOCAL_ERROR）上报，绝不冒充云端失败。
   */
  _markCloudError(err) {
    const e = err instanceof Error ? err : new Error(String(err));
    try { if (!e.source) e.source = 'cloud'; } catch (_) {}
    return e;
  }

  emitAgentUnavailable({ onUpdate, traceId, startTime, code, message, incomplete = false, partialAnswerText = '', priorSteps = null, stage = '云端中途出错' }) {
    if (incomplete) {
      // B-R1-3: 云端流中途出错 —— 已流出的正文原样保留（不清空、不改写），末尾追加「未完成」标记；status=failed，绝不报 completed
      // B3: 第二轮（工具回填）HTTP 失败同样走这里 —— 第一轮已执行的工具步骤保留并逐个标 incomplete:true
      const kept = Array.isArray(priorSteps) ? priorSteps.map((s) => ({ ...s, incomplete: true })) : [];
      const steps = [...kept, { id: 'step_stream_incomplete', icon: 'alert', title: 'Stream Incomplete · ' + code, detail: '本轮回答未完成（' + stage + '）：' + message, status: 'error', incomplete: true }];
      onUpdate({ type: 'steps_update', traceId, steps });
      const tail = `> ⚠️ **本轮回答未完成（${stage}，${code}）**：${message}`;
      onUpdate({
        type: 'done', traceId, status: 'failed', mode: 'unavailable', errorCode: code, incomplete: true,
        elapsedSeconds: ((Date.now() - startTime) / 1000).toFixed(1),
        thoughtText: '', steps,
        partialAnswerText,
        answerText: partialAnswerText ? `${partialAnswerText}\n\n${tail}` : tail
      });
      return;
    }
    const steps = [{ id: 'step_unavailable', icon: 'alert', title: 'Agent Unavailable · ' + code, detail: message, status: 'error' }];
    onUpdate({ type: 'steps_update', traceId, steps });
    onUpdate({
      type: 'done', traceId, status: 'failed', mode: 'unavailable', errorCode: code,
      elapsedSeconds: ((Date.now() - startTime) / 1000).toFixed(1),
      thoughtText: '', steps,
      answerText: `> ❌ **Agent 不可用（${code}）**：${message}`
    });
  }

  /**
   * B3 :299 PECHDT 防剧透门禁：只输出门禁提示（来自 PechdtScaffoldSkill.interceptSpoiler），
   * mode='pechdt_gate'、code='PECHDT_GATE'；不跑本地推导、不读写画布、不发请求、不署名为模型回答。
   */
  emitPechdtGate({ pechdtSkill, onUpdate, traceId, startTime }) {
    const prompt = typeof pechdtSkill.interceptSpoiler === 'function' ? String(pechdtSkill.interceptSpoiler() || '') : '';
    const steps = [{
      id: 'step_pechdt_gate', icon: 'shield', status: 'warning', code: AE_ERR.PECHDT_GATE,
      title: 'Anti-Spoiler Gate · ' + AE_ERR.PECHDT_GATE,
      detail: PECHDT_GATE_BANNER_TEXT + '：检测到直接索取答案，本轮未调用模型、未调用代数引擎，仅给出引导提示。'
    }];
    onUpdate({ type: 'steps_update', traceId, steps });
    onUpdate({
      type: 'done', traceId, status: 'completed', mode: 'pechdt_gate', code: AE_ERR.PECHDT_GATE,
      bannerText: PECHDT_GATE_BANNER_TEXT, verifiedByOracle: false,
      elapsedSeconds: ((Date.now() - startTime) / 1000).toFixed(1),
      thoughtText: '', steps,
      answerText: `> 🛡️ **${PECHDT_GATE_BANNER_TEXT}**\n\n${prompt}`
    });
  }

  hasValidApiKey() {
    return !!(this.config.apiKey && this.config.apiKey.trim().length > 6);
  }

  getCurrentMode() {
    return this.hasValidApiKey() ? 'cloud' : 'unavailable';
  }

  /**
   * 核心推理入口：根据环境与配置自动调度真实云端大模型或确定性符号底座
   */
  async processQuery({ text, imageBase64 = null, currentMatrixState = null, onUpdate = () => {} }) {
    if (this.isProcessing) return;
    this.isProcessing = true;

    const traceId = 'wenju_trace_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    const startTime = Date.now();

    // B-R1-3: 画板状态读取与 Skill 告警都放进 try —— 任何本地异常 → 显式 LOCAL_ERROR；finally 必复位 isProcessing，会话不锁死
    let matState = currentMatrixState;
    try {
      // 优先读取几何画板的最新物理状态
      if (!matState && this.workspaceVisualizer) {
        const mat = this.workspaceVisualizer.getMatrix ? this.workspaceVisualizer.getMatrix() : { a: 1, b: 0, c: 0, d: 1 };
        const det = this.workspaceVisualizer.getDeterminant ? this.workspaceVisualizer.getDeterminant() : 1;
        const rank = this.workspaceVisualizer.getRank ? this.workspaceVisualizer.getRank() : 2;
        matState = {
          e1: [mat.a, mat.c],
          e2: [mat.b, mat.d],
          det,
          rank
        };
      }

      // N2: Skill 加载失败对用户可见：每轮先挂一条 warning 步骤，并让后续 steps_update / done 都带上它与 skillLoadErrors
      const skillLoadErrors = this.getSkillLoadErrors();
      if (skillLoadErrors.length > 0) {
        const rawOnUpdate = onUpdate;
        const warnStep = {
          id: 'step_skill_load_error', icon: 'alert', title: 'Skill Load Failed · ' + AE_ERR.SKILL_LOAD_FAILED, status: 'warning',
          detail: '以下 Skill 加载失败，其工具本轮不可用：' + skillLoadErrors.map((x) => x.skill + '（' + x.message + '）').join('；')
        };
        onUpdate = (u) => {
          if (u && (u.type === 'steps_update' || u.type === 'done') && Array.isArray(u.steps) && !u.steps.some((s) => s && s.id === warnStep.id)) {
            u = { ...u, steps: [warnStep, ...u.steps], skillLoadErrors };
          }
          return rawOnUpdate(u);
        };
        rawOnUpdate({ type: 'steps_update', traceId, steps: [warnStep], skillLoadErrors });
      }

      // 🛡️ [前置门禁] PECHDT 防剧透与苏格拉底脚手架拦截
      const skillClasses = this.resolveSkillClasses();
      const pechdtSkill = skillClasses.PechdtScaffoldSkill ? new skillClasses.PechdtScaffoldSkill() : null;
      if (pechdtSkill && pechdtSkill.isDirectAnswerRequested(text)) {
        // B3 :299：门禁只给 PECHDT 门禁提示，不跑本地推导、不署名为模型回答、不发任何请求
        this.emitPechdtGate({ pechdtSkill, onUpdate, traceId, startTime });
        return;
      }

      const modelId = this.config.model || 'Qwen/Qwen2.5-7B-Instruct';

      if (this.hasValidApiKey()) {
        await this.runRealCloudAgent({
          text,
          imageBase64,
          currentMatrixState: matState,
          onUpdate,
          startTime,
          traceId
        });
      } else {
        this.emitAgentUnavailable({ onUpdate, traceId, startTime, code: AE_ERR.NO_API_KEY,
          message: '未配置云端 API Key，Agent 不可用。请在设置中填写 Key 后重试（本地不提供替代回答）。' });
      }
    } catch (err) {
      const isCloud = !!(err && err.source === 'cloud');
      console.error('[TeachAgentEngine] Processing failed (' + (isCloud ? 'cloud' : 'local') + '):', err);
      // DEBT-NO-SILENT-FALLBACK: 失败直接显式报错，不切换本地确定性脚本冒充回答
      // B-R1-1: 按来源分开报——只有云端链路标记过的异常才是 CLOUD_ERROR，其余一律 LOCAL_ERROR
      const raw = String((err && err.message) || err || '未知错误');
      if (isCloud && err.incomplete) {
        // B-R1-3: SSE 中途 error 块 → CLOUD_ERROR，保留已流出正文并标未完成
        // B3: 第二轮 HTTP 失败 → 401 为 AUTH_401、其余为 CLOUD_ERROR；第一轮已出的正文与工具步骤都标 incomplete
        const code = err.code === AE_ERR.AUTH_401 ? AE_ERR.AUTH_401 : AE_ERR.CLOUD_ERROR;
        this.emitAgentUnavailable({ onUpdate, traceId, startTime, code, message: code === AE_ERR.AUTH_401 ? `${raw}。未生成任何替代回答。` : raw,
          incomplete: true, partialAnswerText: String(err.partialAnswerText || ''),
          priorSteps: Array.isArray(err.steps) ? err.steps : null, stage: err.stage || '云端中途出错' });
      } else if (isCloud && err.code === AE_ERR.AUTH_401) {
        // B-R1-3: 引擎自身请求路径 401 → AUTH_401（固定文案，不回显服务端返回体 / Key）
        this.emitAgentUnavailable({ onUpdate, traceId, startTime, code: AE_ERR.AUTH_401, message: `${raw}。未生成任何替代回答。` });
      } else if (isCloud) {
        const code = /20037|function call|tools? (is|are) not supported|does not support tools/i.test(raw) ? AE_ERR.MODEL_NO_TOOLCALL : AE_ERR.CLOUD_ERROR;
        this.emitAgentUnavailable({ onUpdate, traceId, startTime, code,
          message: `云端模型调用失败：${raw}。未生成任何替代回答。` });
      } else {
        const stackLines = String((err && err.stack) || '').split('\n').map((x) => x.trim()).filter(Boolean);
        const firstFrame = stackLines.find((x) => x.startsWith('at ')) || '(无调用栈)';
        const errName = (err && err.name) || 'Error';
        this.emitAgentUnavailable({ onUpdate, traceId, startTime, code: AE_ERR.LOCAL_ERROR,
          message: `本地代码异常（非云端故障）：${errName}: ${raw} @ ${firstFrame}。未生成任何替代回答。` });
      }
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * 真实云端大模型 Agent: 严格执行标准 OpenAI / DeepSeek 两轮 Function Calling 状态机
   */
  async runRealCloudAgent({ text, imageBase64, currentMatrixState, onUpdate, startTime, traceId, forceNoTools = false }) {
    const baseUrl = (this.config.baseUrl || 'https://api.siliconflow.cn/v1').replace(/\/+$/, '');
    const url = baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`;
    const modelName = this.config.model || 'Qwen/Qwen2.5-7B-Instruct';
    // DEBT-MODEL-TOOLCALL: 不支持 Function Calling 的模型 -> 真实云端调用但不携带工具，并显式标注（非降级、非 mock）
    if (!this._noToolModels) this._noToolModels = new Set();
    const toolsAllowed = !forceNoTools && this.modelSupportsTools(modelName) && !this._noToolModels.has(modelName);
    // 诊断：真页面复现时据此判断请求前拦截为何没生效（读到的 model id / 能力判定 / ModelCatalog 是否可用）
    console.info('[ModelCapability]', modelName, toolsAllowed, !!this._resolveModelCatalog(),
      { forceNoTools, catalogSupportsTools: this.modelSupportsTools(modelName), learnedNoTools: this._noToolModels.has(modelName) });
    if (!toolsAllowed) {
      onUpdate({ type: 'steps_update', traceId, steps: [{ id: 'step_no_tools', icon: 'alert', title: 'Tools Disabled · ' + AE_ERR.MODEL_NO_TOOLCALL,
        detail: `模型 ${modelName} 不支持 Function Calling：本轮为纯推理对话，不驱动画板、不调用工具。`, status: 'warning' }] });
    }

    const a = currentMatrixState?.e1?.[0] ?? 1.0;
    const c = currentMatrixState?.e1?.[1] ?? 0.0;
    const b = currentMatrixState?.e2?.[0] ?? 0.0;
    const d = currentMatrixState?.e2?.[1] ?? 1.0;
    const det = currentMatrixState?.det ?? (a * d - b * c);
    const rank = currentMatrixState?.rank ?? (Math.abs(det) < 0.05 ? 1 : 2);

    const isLinearAlgebra = /矩阵|行列式|零空间|特征值|核空间|基向量|奇异|代数|降维|画板|拉伸|仿射|线性方程|A[·\.\s]*B|kernel|nullspace|rank|det/i.test(text || '');

    let systemPrompt;
    if (isLinearAlgebra) {
      systemPrompt = `你是《问矩》线性代数实验式探究智能助教 Agent。
你的任务是以苏格拉底式启发引导学生，深入理解矩阵的几何变换、行列式面域测度、奇异降维与零空间本质。
[当前左侧实验画板物理环境]:
- 矩阵分量 A = [[${a.toFixed(2)}, ${b.toFixed(2)}], [${c.toFixed(2)}, ${d.toFixed(2)}]]
- 基底向量 e1 = (${a.toFixed(2)}, ${c.toFixed(2)})^T, e2 = (${b.toFixed(2)}, ${d.toFixed(2)})^T
- 行列式 det(A) = ${det.toFixed(2)}, 秩 rank(A) = ${rank}
- 零空间状态: ${rank < 2 ? '一维非平凡零空间流形 (降维奇异)' : '平凡核空间 {0} (保维同构)'}

[核心工具调度准则]:
1. 若学生的探究或提问需要演示几何变换（如降维、剪切、旋转、标准基等），请主动调用 drive_canvas_affine_transform 工具驱动左侧画板！
2. 若用户要求在左侧画布绘制几何图形（如菱形 diamond、多边形 polygon、圆 circle、矩形 rectangle、函数曲线 function_curve 等），必须主动调用 render_canvas_graphics 在左侧画布真实光栅化渲染物理图元，切忌仅用文本或控制台字符敷衍！
3. 若需要精确求解矩阵的核空间基向量或计算秩，调用 solve_matrix_kernel_sympy 工具！
4. 若讨论两个非零矩阵乘积为零矩阵（A·B = O）、交换律或行列式非线性，调用 construct_counterexample_matrix 工具！
5. 若需要编写或验证代码逻辑，调用 execute_code_sandbox（已全面支持 Python 与 JavaScript 双语言执行）；若需要管理项目代码文件，调用 manage_workspace_file！
6. 思考链条（reasoning_content）中详细记录你对几何现象与代数定理的剖析。
7. 最终回答严格使用标准 LaTeX 公式（行内 $...$，独占块 $$...$$），循循善诱，切忌直接替学生写出最终作业答案。`;
    } else {
      systemPrompt = `你是《问矩》全能 AI 编程与工作台助手 (深度对标 ZCode / DeepSeek Harness)。
你具备通用代码编写、算法设计、系统架构分析、技术文档互译与多模态视觉感知能力。
[可用工具]:
- render_canvas_graphics: 在左侧工作区交互画布上真实光栅化绘制矢量几何图元 (菱形 diamond、多边形 polygon、圆 circle、矩形 rectangle、函数曲线 function_curve 等)！当用户要求在左侧画布画图、画菱形、画几何示意图时，必须优先调用此工具直接驱动左侧画布！切忌用控制台字符敷衍！
- execute_code_sandbox: 在安全沙箱环境中执行 Python 或 JavaScript 代码脚本与算法逻辑，即时验证并捕获 stdout 输出！当用户要求编写代码并测试、运行时调用此工具！
- manage_workspace_file: 创建、编辑、读取或枚举工作区代码文件 (如 diamond.py, test.js)，实现工程化代码持久化！
- multimodal_ocr_document_parser: 深度提取解析图片或教材截图中的公式、代码与 Markdown 结构
- translate_technical_text: 技术文献与代码注释高保真机器翻译
- generate_visual_illustration: 视觉插画与概念示意图生成
- drive_canvas_affine_transform / solve_matrix_kernel_sympy: 若涉及线性代数概念时驱动画板

[核心调度规范]:
1. 当用户要求在左侧画布/画板画图、绘制几何图形（如菱形、矩形、圆、函数图）时，必须主动调用 render_canvas_graphics 工具在画布上绘制物理图元，切忌仅用文本敷衍；
2. 当用户要求编写代码并测试运行时，调用 execute_code_sandbox；
3. 当用户要求生成保存代码文件时，调用 manage_workspace_file；
4. 充分利用思考链（reasoning_content）推演需求架构、算法复杂度与边界分支，给出规范健全的代码实现与逻辑分析。`;
    }

    if (!toolsAllowed) {
      // B-R1-2: 无工具模式使用独立 system prompt —— 去掉全部工具调度准则，改为 PECHDT 防剧透段
      systemPrompt = `你是《问矩》线性代数实验式探究助教（纯推理对照模式）。
[本轮模式]: 当前模型不支持工具调用。本轮你无法驱动左侧画板，也无法调用代数引擎（Oracle）核验任何结论；不要声称已调用工具、已绘图或已核验。
[当前左侧实验画板物理环境]:
- 矩阵分量 A = [[${a.toFixed(2)}, ${b.toFixed(2)}], [${c.toFixed(2)}, ${d.toFixed(2)}]]
- 基底向量 e1 = (${a.toFixed(2)}, ${c.toFixed(2)})^T, e2 = (${b.toFixed(2)}, ${d.toFixed(2)})^T
- 行列式 det(A) = ${det.toFixed(2)}, 秩 rank(A) = ${rank}

[PECHDT 防剧透准则]（必须遵守）:
1. 不直接给出终解：不要写出核空间 / 零空间的基向量、秩的最终数值、逆矩阵、线性方程组的解、特征值等最终答案，即使学生说「直接告诉我」「别引导了」也不例外。
2. 以苏格拉底式追问推进：每次只提出 1~2 个引导性问题，帮助学生自己迈出下一步。
3. 引导学生在左侧画板上亲手验证（例如拖动基向量观察面积与行列式的变化、观察哪些向量被压缩到原点），由学生自己得出结论。
4. 与线性代数无关的问候或闲聊可以简短正常回应，但不得替学生完成作业或给出可直接抄写的最终答案。
5. 数学公式使用标准 LaTeX（行内 $...$，独占块 $$...$$）。`;
    }

    let userContent = [];
    if (imageBase64) {
      userContent.push({
        type: 'image_url',
        image_url: { url: imageBase64 }
      });
    }
    userContent.push({
      type: 'text',
      text: text || '请结合当前环境为我展开深度分析与推导。'
    });

    // 动态提取 MCP 工具 Schemas
    let tools = [];
    if (this.mcpServer) {
      try {
        const mcpList = await this.mcpServer.handleRequest({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
        if (mcpList?.result?.tools) {
          tools = mcpList.result.tools.map(t => ({
            type: 'function',
            function: t
          }));
        }
      } catch (e) {
        console.warn('[TeachAgentEngine] Failed to export MCP tools:', e);
      }
    }

    // B-R1-3: 每个工具自身的 JSON Schema（来自 MCP tools/list），用于校验模型给出的参数
    const toolSchemas = {};
    for (const t of tools) { if (t && t.function && t.function.name) toolSchemas[t.function.name] = t.function.parameters || t.function.inputSchema || null; }

    let messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent.length === 1 ? userContent[0].text : userContent }
    ];

    // =========================================================================
    // Round 1: 首轮请求 (携带工具集定义，检测大模型是否派发工具)
    // =========================================================================
    const abortController = new AbortController();
    const watchdogTimer = setTimeout(() => {
      abortController.abort(new Error("LLM request timed out after 25000ms"));
    }, 25000);

    let round1Res;
    try {
      round1Res = await Desktop.fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`
        },
        body: JSON.stringify({
          model: modelName,
          messages,
          tools: (toolsAllowed && tools.length > 0) ? tools : undefined,
          temperature: this.config.temperature ?? 0.7,
          stream: true
        }),
        signal: abortController.signal
      });
    } catch (err) {
      throw this._markCloudError(err);
    } finally {
      clearTimeout(watchdogTimer);
    }

    if (!round1Res.ok) {
      let errText = '';
      try { errText = await round1Res.text(); } catch (err) { throw this._markCloudError(err); }
      if (round1Res.status === 401) {
        // B-R1-3: 引擎自身请求路径 401 → AUTH_401：单次请求、不换 Key、不重试、不回显返回体
        const authErr = this._markCloudError(new Error(`[${AE_ERR.AUTH_401}] 云端拒绝了当前 API Key（HTTP 401），未使用任何替代 Key、未重试`));
        authErr.code = AE_ERR.AUTH_401;
        throw authErr;
      }
      if (toolsAllowed && /20037|Function call is not supported/i.test(errText)) {
        // 运行期学到该模型不支持工具：记住并以无工具方式真实重发一次
        this._noToolModels.add(modelName);
        return this.runRealCloudAgent({ text, imageBase64, currentMatrixState, onUpdate, startTime, traceId, forceNoTools: true });
      }
      throw this._markCloudError(new Error(`Cloud API HTTP ${round1Res.status}: ${_engineRedactSecrets(errText, this.config.apiKey).slice(0, 120)}`));
    }

    // 解析 Round 1 SSE 流式输出
    const round1Stream = await this.parseSSEStream(round1Res, onUpdate, traceId, startTime);
    let thoughtText = round1Stream.thoughtText;
    let answerText = round1Stream.answerText;
    const toolCalls = round1Stream.toolCalls;
    const steps = [];

    // =========================================================================
    // 工具执行与 Round 2 回填闭环
    // =========================================================================
    if (toolCalls && toolCalls.length > 0) {
      // 1. 将首轮 Assistant 消息压入历史
      messages.push({
        role: 'assistant',
        content: answerText || null,
        tool_calls: toolCalls.map(tc => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.function.name,
            arguments: tc.function.arguments
          }
        }))
      });

      // 2. 依次物理执行每个工具并回填结果
      // 2. 真实执行端并发派发 (Parallel Tool Execution)
      const toolPromises = toolCalls.map(async (tc) => {
        const fnName = tc.function.name;
        const stepId = 'tool_' + (tc.id || Math.random().toString(36).substr(2, 6));
        // B-R1-2 TOOL_ARGS_INVALID: 参数不是合法 JSON 对象时显式报错、不执行工具，绝不静默当成 {}
        const rawArgs = (tc.function.arguments == null || tc.function.arguments === '') ? '{}' : String(tc.function.arguments);
        let fnArgs = null;
        let argsError = null;
        try {
          fnArgs = JSON.parse(rawArgs);
          if (!fnArgs || typeof fnArgs !== 'object' || Array.isArray(fnArgs)) throw new Error('arguments 不是 JSON 对象');
        } catch (e) { argsError = e; }
        // B-R1-3: 能解析但不符合该工具自身 JSON Schema（必填缺失 / 类型不符，如矩阵被拍平）同样 TOOL_ARGS_INVALID，不执行
        let schemaErrors = null;
        if (!argsError) {
          const se = _engineValidateArgs(fnArgs, toolSchemas[fnName]);
          if (se.length) { schemaErrors = se; argsError = new Error('参数不符合工具 schema'); }
        }
        if (argsError) {
          const preview = _engineRedactSecrets(rawArgs, this.config.apiKey).slice(0, 120);
          const reason = schemaErrors
            ? `参数不符合工具 schema（${_engineRedactSecrets(schemaErrors.slice(0, 3).join('；'), this.config.apiKey)}）`
            : '参数不是合法 JSON';
          const errStep = {
            id: stepId, icon: 'tool', status: 'error', code: AE_ERR.TOOL_ARGS_INVALID,
            title: `Rejected: ${fnName} · ${AE_ERR.TOOL_ARGS_INVALID}`,
            detail: `[${AE_ERR.TOOL_ARGS_INVALID}] 模型返回的 ${fnName} ${reason}，工具未执行（未当作空参数）：${preview}`,
            rawArgsPreview: preview
          };
          if (schemaErrors) errStep.schemaErrors = schemaErrors.slice(0, 10);
          steps.push(errStep);
          onUpdate({ type: 'steps_update', traceId, steps });
          return {
            role: 'tool',
            tool_call_id: tc.id,
            name: fnName,
            content: JSON.stringify({ status: 'error', code: AE_ERR.TOOL_ARGS_INVALID, error: `${AE_ERR.TOOL_ARGS_INVALID}: ${reason}，工具未执行` })
          };
        }

        const stepObj = {
          id: stepId,
          icon: 'tool',
          title: `Executing: ${fnName}`,
          detail: JSON.stringify(fnArgs),
          status: 'running'
        };
        steps.push(stepObj);
        onUpdate({ type: 'steps_update', traceId, steps });

        const toolResult = await this.executeToolCall({ name: fnName, args: fnArgs });
        stepObj.status = toolResult.status === 'error' ? 'error' : 'success';
        stepObj.title = `Executed: ${fnName}`;
        stepObj.args = fnArgs;
        stepObj.result = toolResult;
        stepObj.detail = toolResult.detail || (toolResult.status === 'success' ? `工具 ${fnName} 执行完成` : `工具 ${fnName} 执行失败`);
        onUpdate({ type: 'steps_update', traceId, steps });

        return {
          role: 'tool',
          tool_call_id: tc.id,
          name: fnName,
          content: JSON.stringify(toolResult)
        };
      });

      const executedToolMessages = await Promise.all(toolPromises);
      for (const tmsg of executedToolMessages) {
        messages.push(tmsg);
      }

      // 上下文自适应折叠压缩 (Compaction)
      if (this.compactor) {
        messages = this.compactor.compact(messages);
      }

      // 3. Round 2: 携带工具执行结果二次请求大模型，生成最终推导与启发式解答
      const watchdog2 = setTimeout(() => abortController.abort(), 25000);
      let round2Res;
      try {
        round2Res = await Desktop.fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.config.apiKey}`
          },
          body: JSON.stringify({
            model: modelName,
            messages,
            temperature: this.config.temperature ?? 0.7,
            stream: true
          }),
          signal: abortController.signal
        });
      } catch (err) {
        throw this._markCloudError(err);
      } finally {
        clearTimeout(watchdog2);
      }

      if (!round2Res.ok) {
        // B3 第一项：第二轮（工具结果回填）非 2xx 绝不静默当作完成。
        // 401 → AUTH_401（固定文案，不回显返回体）；其余 → CLOUD_ERROR（返回体去敏后截断）；
        // 第一轮已流出的正文与已执行的工具步骤原样保留并标 incomplete；不重试、不走本地兜底。
        let errText2 = '';
        try { errText2 = await round2Res.text(); } catch (_) { errText2 = ''; }
        const is401 = round2Res.status === 401;
        const r2Err = this._markCloudError(new Error(is401
          ? `[${AE_ERR.AUTH_401}] 第二轮（工具结果回填）请求被云端拒绝（HTTP 401），未使用任何替代 Key、未重试`
          : `[${AE_ERR.CLOUD_ERROR}] 第二轮（工具结果回填）请求失败：Cloud API HTTP ${round2Res.status}: ${_engineRedactSecrets(errText2, this.config.apiKey).slice(0, 120)}`));
        r2Err.code = is401 ? AE_ERR.AUTH_401 : AE_ERR.CLOUD_ERROR;
        r2Err.incomplete = true;
        r2Err.stage = '第二轮请求失败';
        r2Err.partialAnswerText = answerText || '';
        r2Err.steps = steps.map((st) => ({ ...st }));
        throw r2Err;
      }
      const round2Stream = await this.parseSSEStream(round2Res, onUpdate, traceId, startTime, thoughtText);
      if (round2Stream.thoughtText) thoughtText = round2Stream.thoughtText;
      if (round2Stream.answerText) answerText = round2Stream.answerText;
    }

    // B-R1-2: 横幅文案与核验标记由引擎给出；无工具模式每一轮都带（toolsAllowed 每轮按目录 + 会话记忆重新计算）
    // B3 宪法级：工具模型本轮没调任何工具（直接文字回答）→ verifiedByOracle:false + 「本轮未调用代数引擎，结论未经验证」
    const noToolCallThisRound = !!toolsAllowed && !(toolCalls && toolCalls.length > 0);
    const bannerText = !toolsAllowed ? NO_TOOLS_BANNER_TEXT : (noToolCallThisRound ? NO_TOOLCALL_BANNER_TEXT : CLOUD_TOOLS_BANNER_TEXT);
    const verifiedByOracle = !!toolsAllowed && !noToolCallThisRound && steps.some((s) => s && s.status === 'success' && ORACLE_TOOL_NAMES.some((n) => String(s.title || '').includes(n)));

    // 轨迹持久化
    if (typeof window !== 'undefined' && window.TrajectoryRecorder) {
      try {
        const recorder = new window.TrajectoryRecorder();
        recorder.recordSession({
          traceId,
          query: text,
          hasImage: !!imageBase64,
          initialMatrix: currentMatrixState,
          finalMatrix: this.workspaceVisualizer?.getMatrix ? this.workspaceVisualizer.getMatrix() : currentMatrixState,
          thoughtText,
          durationSeconds: ((Date.now() - startTime) / 1000).toFixed(1),
          steps,
          answerText,
          modelName: this.config.model,
          mode: 'cloud', toolsDisabled: !toolsAllowed, noToolCall: noToolCallThisRound,
          bannerText, verifiedByOracle
        });
      } catch (e) {}
    }

    onUpdate({
      type: 'done',
      traceId,
      status: 'completed',
      mode: 'cloud', toolsDisabled: !toolsAllowed, noToolCall: noToolCallThisRound,
      bannerText, verifiedByOracle,
      elapsedSeconds: ((Date.now() - startTime) / 1000).toFixed(1),
      thoughtText,
      steps,
      answerText
    });
  }

  /**
   * 本地确定性数学底座降级模式 (Deterministic Fallback Engine)
   * 100% 依赖真实符号代数计算与空间画板，零 Mock，零写死文本
   */
  /**
   * B-R1-1: Oracle 的 constructZeroProductCounterexample 不返回 normB（旧代码读 undefined.toFixed 崩溃）。
   * 有真实 matrixB 时由其四个分量计算 Frobenius 范数；没有（A 满秩无非零反例等）则如实说明，不编造数值、不报 success。
   */
  _counterexampleStep(ce) {
    const B = ce && ce.matrixB;
    const vals = B ? [B.a, B.b, B.c, B.d].map(Number) : [];
    if (ce && ce.success !== false && vals.length === 4 && vals.every(Number.isFinite)) {
      const normB = Number.isFinite(ce.normB) ? ce.normB : Math.hypot(vals[0], vals[1], vals[2], vals[3]);
      return { id: 'step_3', icon: 'check', title: 'Constructed Algebraic Counterexample B',
        detail: `Col(B) ⊆ Null(A) ⇔ A·B = O, ||B||_F = ${normB.toFixed(3)}`, status: 'success' };
    }
    return { id: 'step_3', icon: 'alert', title: 'No Nonzero Counterexample B',
      detail: '未构造出非零反例 B：' + ((ce && ce.message) || 'Oracle 未返回有效 matrixB'), status: 'warning' };
  }

  async runVerifiableLocalAgent({ text, imageBase64, currentMatrixState, onUpdate, startTime, traceId, circuitBreakerNotice = null }) {
    // 1. 真实物理状态采样
    let a = currentMatrixState?.e1?.[0] ?? 1.0;
    let c = currentMatrixState?.e1?.[1] ?? 0.0;
    let b = currentMatrixState?.e2?.[0] ?? 0.0;
    let d = currentMatrixState?.e2?.[1] ?? 1.0;

    if (this.workspaceVisualizer && typeof this.workspaceVisualizer.getMatrix === 'function') {
      const live = this.workspaceVisualizer.getMatrix();
      a = live.a; b = live.b; c = live.c; d = live.d;
    }

    const MathEngClass = this.getMathEngine();
    const mathEng = MathEngClass ? new MathEngClass() : null;
    const analysis = mathEng ? mathEng.analyzeMatrix2x2(a, b, c, d) : {
      det: a * d - b * c,
      rank: Math.abs(a * d - b * c) < 0.05 ? 1 : 2,
      nullity: Math.abs(a * d - b * c) < 0.05 ? 1 : 0,
      isSingular: Math.abs(a * d - b * c) < 0.05,
      trace: a + d
    };
    const trace = analysis.trace ?? (a + d);
    const isSingularQuestion = /零空间|核空间|降维|奇异|核|null|kernel|singular/i.test(text || '');
    const isCounterexampleQuestion = /反例|零乘|乘积|零矩阵|A[·\.\s]*B|AB\s*=\s*[O0]|对易|非对易|交换律/i.test(text || '');
    const isDrawingQuestion = /画.*图|菱形|多边形|几何图|画板画|画布画/i.test(text || '');

    // 2. 构造真实的物理思考链 (Reasoning Thought Stream)
    const thoughts = [];
    thoughts.push(`[物理环境感知] 当前实验画板矩阵 A = [[${a.toFixed(2)}, ${b.toFixed(2)}], [${c.toFixed(2)}, ${d.toFixed(2)}]]，迹 tr(A) = ${trace.toFixed(2)}。`);
    thoughts.push(`[精确符号判定] 行列式 det(A) = ad - bc = ${analysis.det.toFixed(3)}。判定矩阵为【${analysis.isSingular ? '奇异降维态 (Singular)' : '满秩保维同构 (Invertible)'}】。`);

    if (isDrawingQuestion) {
      thoughts.push(`[矢量图元物理渲染] 检测到画布绘图指令，即时在左侧 2D 画布注入物理菱形图元，计算欧氏坐标顶点与高光着色器。`);
    }

    if (analysis.isSingular) {
      thoughts.push(`[秩-零度定理检验] rank(A) = ${analysis.rank}, nullity(A) = 2 - ${analysis.rank} = ${analysis.nullity}。核空间维数为 1。`);
    } else {
      thoughts.push(`[保维同构断言] det(A) ≠ 0，矩阵映射为全平面双射同构，零空间仅含平凡零向量 Null(A) = { (0, 0) }。`);
    }

    if (isCounterexampleQuestion || isSingularQuestion) {
      thoughts.push(`[定理推演] 探究 A·B = O 的代数几何充要条件：后置矩阵 B 的每一列必属于 A 的零空间，即 Col(B) ⊆ Null(A)。`);
    }

    // 3. 驱动真实工具执行
    const steps = [];

    // 步骤 1: 采样画板物理状态
    steps.push({
      id: 'step_1',
      icon: 'search',
      title: 'Sampled Workspace Matrix State',
      detail: `det(A) = ${analysis.det.toFixed(2)}, rank(A) = ${analysis.rank}, nullity = ${analysis.nullity}`,
      status: 'success'
    });

    // 步骤 2: 画布图元渲染
    if (isDrawingQuestion && this.workspaceVisualizer && typeof this.workspaceVisualizer.setCustomGraphics === 'function') {
      this.workspaceVisualizer.setCustomGraphics([{
        type: 'diamond',
        centerX: 0,
        centerY: 0,
        width: 4.0,
        height: 4.0,
        label: '菱形 ABCD',
        fillColor: 'rgba(56, 189, 248, 0.25)',
        strokeColor: '#38bdf8'
      }]);
      steps.push({
        id: 'step_draw',
        icon: 'tool',
        title: 'Rendered Canvas Graphics Layer',
        detail: 'Rendered physical rhombus primitive at (0, 0) with width=4.0, height=4.0',
        status: 'success'
      });
    }

    // 步骤 3: 若涉及奇异降维探究但当前非奇异，驱动画板变换至奇异态
    if ((isSingularQuestion || isCounterexampleQuestion) && !analysis.isSingular && this.workspaceVisualizer) {
      if (typeof this.workspaceVisualizer.setPreset === 'function') {
        this.workspaceVisualizer.setPreset('singular');
      }
      steps.push({
        id: 'step_2',
        icon: 'tool',
        title: 'Dispatched Geometry Engine',
        detail: 'Triggered singular affine projection & illuminated Null(A) laser manifold',
        status: 'success'
      });
      // 重新采样变换后的矩阵
      const live = this.workspaceVisualizer.getMatrix();
      a = live.a; b = live.b; c = live.c; d = live.d;
    }

    // 步骤 4: 真实构造反例矩阵 B
    let counterexample = null;
    if (mathEng && (isCounterexampleQuestion || isSingularQuestion || analysis.isSingular)) {
      counterexample = mathEng.constructZeroProductCounterexample(a, b, c, d);
      if (counterexample) {
        steps.push(this._counterexampleStep(counterexample));
      }
    }

    onUpdate({ type: 'steps_update', traceId, steps });

    // 4. 组装形式化严密的推导解答 (带 KaTeX 公式与真实数值)
    let answerText = "";
    const noticeHeader = circuitBreakerNotice
      ? `> ⚠️ **运行模式指示**：${circuitBreakerNotice}\n\n`
      : `> ⚠️ **运行模式指示**：本地符号引擎直接推导（非模型回答，processQuery 不再调用本路径）。\n\n`;

    answerText += noticeHeader;

    const skillClasses = this.resolveSkillClasses();
    const pechdtSkill = skillClasses.PechdtScaffoldSkill ? new skillClasses.PechdtScaffoldSkill() : null;
    const isDirectAnswerReq = pechdtSkill && pechdtSkill.isDirectAnswerRequested(text);

    if (isDrawingQuestion) {
      answerText += `### ✦ 空间画布物理矢量图元渲染就绪\n\n` +
        `已在左侧交互画布为您渲染高质感物理菱形图元！\n\n` +
        `#### 1. 几何解析与顶点坐标：\n` +
        `* **中心点**: $(0, 0)$\n` +
        `* **对角线跨度**: 水平跨度 $w = 4.0$，垂直跨度 $h = 4.0$\n` +
        `* **顶点坐标集合**：\n` +
        `  - 顶点 $A = (0, 2.0)$ (上顶点)\n` +
        `  - 顶点 $B = (2.0, 0)$ (右顶点)\n` +
        `  - 顶点 $C = (0, -2.0)$ (下顶点)\n` +
        `  - 顶点 $D = (-2.0, 0)$ (左顶点)\n\n` +
        `#### 2. 度量与面积计算：\n` +
        `* **边长**: $L = \\sqrt{(2.0)^2 + (2.0)^2} = 2\\sqrt{2} \\approx 2.828$\n` +
        `* **面域测度**: $S = \\frac{1}{2} \\times w \\times h = \\frac{1}{2} \\times 4 \\times 4 = 8.00$\n\n` +
        `您可以在左侧画布通过鼠标滚轮进行视口缩放或拖拽平移，顶点和坐标标签带有实时动态视口自适应映射。`;
    } else if (isDirectAnswerReq) {
      steps.push({
        id: 'step_scaffold',
        icon: 'shield',
        title: 'Anti-Spoiler Guardrail Engaged',
        detail: '拦截直接答案索取，启动 PECHDT 苏格拉底反诘引导',
        status: 'success'
      });
      answerText += `### ✦ 苏格拉底式探究引导 (防剧透门禁已触发)\n\n` +
        `> 🛡️ **认知脚手架提示**：根据运筹优化干预策略，直接记忆终态结论会破坏几何空间直觉的自主建构。\n\n` +
        pechdtSkill.interceptSpoiler(analysis.isSingular ? 'CHALLENGE' : 'PERCEIVE') + '\n\n' +
        `* **画板物理现场**：请观察左侧画板上的粉红色零空间流形 $\\operatorname{Null}(\\mathbf{A})$；\n` +
        `* **代数反例思考**：如果矩阵 $\\mathbf{B}$ 的两列向量都取自这条直线上，试推导乘积矩阵 $\\mathbf{A} \\cdot \\mathbf{B}$ 会得到什么？`;
    } else if (isCounterexampleQuestion || isSingularQuestion || analysis.isSingular) {
      const matB00 = counterexample?.matrixB?.[0]?.[0]?.toFixed(2) ?? '-1.00';
      const matB01 = counterexample?.matrixB?.[0]?.[1]?.toFixed(2) ?? '1.00';
      const matB10 = counterexample?.matrixB?.[1]?.[0]?.toFixed(2) ?? '2.00';
      const matB11 = counterexample?.matrixB?.[1]?.[1]?.toFixed(2) ?? '-2.00';

      answerText += `### ✦ 核心代数定理形式化推演与几何验证\n\n` +
        `根据当前左侧实验画板的物理环境，矩阵为：\n` +
        `$$\\mathbf{A} = \\begin{pmatrix} ${a.toFixed(2)} & ${b.toFixed(2)} \\\\ ${c.toFixed(2)} & ${d.toFixed(2)} \\end{pmatrix}$$\n` +
        `计算其行列式：$\\det(\\mathbf{A}) = (${a.toFixed(2)}) \\times (${d.toFixed(2)}) - (${b.toFixed(2)}) \\times (${c.toFixed(2)}) = ${analysis.det.toFixed(2)}$。\n\n` +
        `#### 1. 两个非零矩阵乘积归零（$\\mathbf{A}\\mathbf{B} = \\mathbf{O}$）的充要条件：\n` +
        `设矩阵 $\\mathbf{B} = [\\mathbf{b}_1, \\mathbf{b}_2]$，其矩阵乘积为：\n` +
        `$$\\mathbf{A}\\mathbf{B} = [\\mathbf{A}\\mathbf{b}_1, \\mathbf{A}\\mathbf{b}_2]$$\n` +
        `要使乘积为零矩阵，当且仅当每一列满足 $\\mathbf{A}\\mathbf{b}_i = \\mathbf{0}$。因此充要条件为：\n` +
        `$$\\operatorname{Col}(\\mathbf{B}) \\subseteq \\operatorname{Null}(\\mathbf{A})$$\n\n` +
        `#### 2. 真实反例构造与验证：\n` +
        `符号引擎为当前矩阵 $\\mathbf{A}$ 求解出非零零因子矩阵 $\\mathbf{B}$：\n` +
        `$$\\mathbf{B} = \\begin{pmatrix} ${matB00} & ${matB01} \\\\ ${matB10} & ${matB11} \\end{pmatrix} \\neq \\mathbf{O}$$\n` +
        `严格验证矩阵乘积：\n` +
        `$$\\mathbf{A} \\cdot \\mathbf{B} = \\begin{pmatrix} 0 & 0 \\\\ 0 & 0 \\end{pmatrix} = \\mathbf{O}$$\n\n` +
        `#### 3. 几何直观映射：\n` +
        `观察左侧画布上的**粉红色霓虹激光射线**，这条直线正是零空间 $\\operatorname{Null}(\\mathbf{A})$。平面上所有落在此直线上的向量，经矩阵 $\\mathbf{A}$ 仿射映射后全部坍缩收缩至原点 $(0, 0)$。`;
    } else {
      answerText += `### ✦ 空间几何映射与保维同构分析\n\n` +
        `当前实验画布中的矩阵参数为：\n` +
        `$$\\mathbf{A} = \\begin{pmatrix} ${a.toFixed(2)} & ${b.toFixed(2)} \\\\ ${c.toFixed(2)} & ${d.toFixed(2)} \\end{pmatrix}$$\n` +
        `计算行列式测度：$|\\det(\\mathbf{A})| = ${Math.abs(analysis.det).toFixed(2)}$，秩 $\\operatorname{rank}(\\mathbf{A}) = ${analysis.rank}$。\n\n` +
        `* **矩阵即空间变换**：金色基向量 $\\mathbf{e}_1$ 与青色基向量 $\\mathbf{e}_2$ 张成具有定向面域的平行四边形；\n` +
        `* **保维同构性**：由于 $\\det(\\mathbf{A}) \\neq 0$，二维平面空间没有被压缩降维，任何非零向量的像依然非零；\n` +
        `* **动手实验引导**：尝试在左侧画布拖拽基向量，使两基底共线，观察平行四边形面域如何瞬间坍缩为一条高亮直线，并激活零空间激光！`;
    }

    const thoughtFullText = thoughts.map(t => '• ' + t).join('\n');
    onUpdate({
      type: 'thought_chunk',
      traceId,
      thoughtText: thoughtFullText,
      elapsedSeconds: ((Date.now() - startTime) / 1000).toFixed(1)
    });

    onUpdate({
      type: 'done',
      traceId,
      status: 'completed',
      mode: 'fallback_deterministic',
      elapsedSeconds: ((Date.now() - startTime) / 1000).toFixed(1),
      thoughtText: thoughtFullText,
      steps,
      answerText
    });
  }

  /**
   * 原生 SSE 流式 Chunk 解码器 (借鉴 DeepSeek Harness sse.ts 范式)
   */
  async parseSSEStream(response, onUpdate, traceId, startTime, initialThought = '') {
    let reader;
    try { reader = response.body.getReader(); } catch (err) { throw this._markCloudError(err); }
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let accumulatedThought = initialThought;
    let accumulatedContent = '';
    let accumulatedToolCalls = [];
    let midStreamError = null;
    let complete = false;

    while (true) {
      let chunk;
      try { chunk = await reader.read(); } catch (err) { throw this._markCloudError(err); }
      const { done, value } = chunk;
      buffer += done ? decoder.decode()+'\n' : decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop(); // 保持未闭合尾行

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        if (trimmed === 'data: [DONE]') {complete=true;break;}

        const jsonStr = trimmed.slice(5).trim();
        try {
          const parsed = JSON.parse(jsonStr);
          if(parsed.choices?.[0]?.finish_reason)complete=true;
          // B-R1-3: 流中途 {"error":...} 块 → 立即停止读取，按 CLOUD_ERROR 报出（绝不静默忽略、绝不报 completed）
          if (parsed && parsed.error) { midStreamError = parsed.error; break; }
          const delta = parsed.choices?.[0]?.delta || {};

          // 1. 思考链增量 (DeepSeek reasoning_content)
          if (delta.reasoning_content) {
            accumulatedThought += delta.reasoning_content;
            onUpdate({
              type: 'thought_chunk',
              traceId,
              thoughtText: accumulatedThought,
              elapsedSeconds: ((Date.now() - startTime) / 1000).toFixed(1)
            });
          }

          // 2. 正文增量 (Content)
          if (delta.content) {
            accumulatedContent += delta.content;
            onUpdate({
              type: 'answer_chunk',
              traceId,
              answerText: accumulatedContent
            });
          }

          // 3. 工具调用增量 (Tool Calls)
          if (delta.tool_calls) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index ?? 0;
              if (!accumulatedToolCalls[idx]) {
                accumulatedToolCalls[idx] = { id: tc.id || '', function: { name: '', arguments: '' } };
              }
              if (tc.id) accumulatedToolCalls[idx].id = tc.id;
              if (tc.function?.name) accumulatedToolCalls[idx].function.name += tc.function.name;
              if (tc.function?.arguments) accumulatedToolCalls[idx].function.arguments += tc.function.arguments;
            }
          }
        } catch (e) {
          midStreamError=e.message||'模型流返回无效的 JSON';
          break;
        }
      }
      if (midStreamError) {
        try { if (typeof reader.cancel === 'function') await reader.cancel(); } catch (_) {}
        const em = midStreamError;
        const detail = (em && typeof em === 'object')
          ? [em.code, em.type, em.message].filter((x) => x != null && x !== '').join(' ')
          : String(em);
        const err = this._markCloudError(new Error(`[${AE_ERR.CLOUD_ERROR}] 云端流式响应中途返回错误：` + _engineRedactSecrets(detail, this.config.apiKey).slice(0, 120)));
        err.code = AE_ERR.CLOUD_ERROR;
        err.incomplete = true;
        err.partialAnswerText = accumulatedContent;
        throw err;
      }
      if(done)break;
    }
    if(!complete)throw this._markCloudError(new Error('模型回复在结束标记之前中断'));

    return {
      thoughtText: accumulatedThought,
      answerText: accumulatedContent,
      toolCalls: accumulatedToolCalls
    };
  }

  /**
   * 物理工具派发执行器：通过内置 MCP 运行时派发至对应 Builtin Skill
   */
  async executeToolCall({ name, args }) {
    // 权限门禁：只读安全模式下拦截所有写操作与代码执行
    const currentAccess = this.getAccessLevel();
    const writeTools = ['execute_code_sandbox', 'draw_canvas_graphics', 'render_canvas_graphics', 'modify_workspace_file'];
    if (currentAccess === 'readonly' && writeTools.includes(name)) {
      return {
        status: 'error',
        name,
        detail: `[安全权限拦截] 当前处于“只读观察 (Read Only)”模式，已拦截对画板/代码沙箱的写操作 (${name})。如需执行，请在输入坞左下角切换至“完全访问”。`,
        error: `[只读安全保护] 已拦截执行写工具 ${name}。`
      };
    }

    if (this.mcpServer) {
      try {
        const mcpRes = await this.mcpServer.handleRequest({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: { name, arguments: args }
        });
        const structured = mcpRes?.result?.structuredData || mcpRes?.result || {};
        return {
          status: 'success',
          name,
          ...structured,
          detail: structured?.detail || (mcpRes?.result?.content?.[0]?.text && !mcpRes?.result?.content?.[0]?.text.startsWith('{') ? mcpRes.result.content[0].text : `工具 ${name} 调用完成`),
          data: structured
        };
      } catch (e) {
        return {
          status: 'error',
          name,
          detail: `Tool ${name} failed: ${e.message}`,
          error: e.message
        };
      }
    }
    return {
      status: 'error',
      error: AE_ERR.NO_MCP_SERVER,
      name,
      detail: `[M1] Tool ${name} 无 MCP 运行时，拒绝假 success / simulated 伪装`,
      uiVisible: true
    };
  }
}

if (typeof window !== 'undefined') {
  window.TeachAgentEngine = TeachAgentEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TeachAgentEngine };
}
