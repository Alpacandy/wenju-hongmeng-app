/**
 * 模型目录与配置预设 (ModelCatalog v1.0)
 * 对标 ZCode Provider & Model Catalog 设计
 * 集中管理硅基流动 (SiliconFlow) 免费体验模型池与外部模型接入契约
 */

const DEFAULT_SILICONFLOW_KEY = "wenju-native-team";
const DEFAULT_SILICONFLOW_BASE_URL = "https://api.siliconflow.cn/v1";

const SILICONFLOW_FREE_MODELS = [
  {
    id: "Qwen/Qwen2.5-7B-Instruct",
    shortName: "Qwen-2.5-7B",
    supportsTools: true,
    toolEvidence: "非流式 2026-10-09 17:36 CST 2/2；流式（产品路径 stream:true）测试官 3/3、bot 2026-10-09 18:12 CST 流格式 3/3 合法、2/3 发起合法 tool_calls（1 次直接文字作答）；见 docs/MODEL_TOOLCALL_EVIDENCE.md",
    name: "通义千问 Qwen2.5-7B-Instruct",
    category: "general_coding",
    badge: "免费体验 · 推荐主力",
    isDefault: true,
    isReasoning: false,
    maxTokens: 2048,
    temperature: 0.7,
    description: "通用代码与日常指令主力模型，响应极速，指令遵循表现优异"
  },
  {
    id: "deepseek-ai/DeepSeek-R1-0528-Qwen3-8B",
    shortName: "DeepSeek-R1",
    toolEvidence: "实测 2026-10-09 17:36–17:37 CST，见 docs/MODEL_TOOLCALL_EVIDENCE.md：2/2 返回 400/20037",
    name: "DeepSeek-R1 (Qwen3-8B 蒸馏)",
    category: "reasoning",
    badge: "免费体验 · 深度推理",
    isDefault: false,
    isReasoning: true,
    maxTokens: 2048,
    temperature: 0.6,
    supportsTools: false,
    description: "具备原生思维链长思考能力，擅长逻辑解构、算法设计与代数推导（不支持 Function Calling，不可进入 Agent 工具回路）"
  },
  {
    id: "Qwen/Qwen3-8B",
    shortName: "Qwen-3-8B",
    supportsTools: false,
    toolEvidence: "B-R1-3 监工裁定 false：测试官流式复测 2/3（1 次把矩阵拍平成 [1,2,2,4]，违反 schema），未达 3/3；bot 流式 3/3 合法，按「失败结果优先」判 false。见 docs/MODEL_TOOLCALL_EVIDENCE.md",
    name: "通义千问 Qwen3-8B",
    category: "general_chat",
    badge: "免费体验 · 通用语言",
    isDefault: false,
    isReasoning: false,
    maxTokens: 2048,
    temperature: 0.7,
    description: "通义千问新一代基础语言模型，中文理解与通用常识丰富"
  },
  {
    id: "THUDM/GLM-4-9B-0414",
    shortName: "GLM-4-9B",
    supportsTools: false,
    toolEvidence: "B-R1-3 判 false：流式（产品路径 stream:true）原始流本身损坏 —— 测试官 3/3、bot 3/3：tool_call id=null、name 为空、正文/函数名混入 arguments。非流式 2/2 正常不作数。见 docs/MODEL_TOOLCALL_EVIDENCE.md",
    name: "智谱 GLM-4-9B",
    category: "general_chat",
    badge: "免费体验 · 智谱通用",
    isDefault: false,
    isReasoning: false,
    maxTokens: 2048,
    temperature: 0.7,
    description: "智谱开源新旗舰 9B 模型，具备优秀的多轮对话与知识问答水准"
  },
  {
    id: "THUDM/GLM-Z1-9B-0414",
    shortName: "GLM-Z1-9B",
    supportsTools: false,
    toolEvidence: "实测 2026-10-09 17:36–17:37 CST，见 docs/MODEL_TOOLCALL_EVIDENCE.md：会返回 tool_calls 但 arguments 不是合法 JSON（多一个 ')'），判 false",
    name: "智谱 GLM-Z1-9B",
    category: "reasoning",
    badge: "免费体验 · 智谱推理",
    isDefault: false,
    isReasoning: true,
    maxTokens: 2048,
    temperature: 0.6,
    description: "智谱推理强化蒸馏模型，强化步骤分解与因果链条论证"
  },
  {
    id: "deepseek-ai/DeepSeek-OCR",
    shortName: "DeepSeek-OCR",
    supportsTools: false,
    toolEvidence: "实测 2026-10-09 17:36–17:37 CST，见 docs/MODEL_TOOLCALL_EVIDENCE.md：2/2 返回 400/20037",
    name: "DeepSeek-OCR 文档解析",
    category: "ocr_multimodal",
    badge: "免费体验 · 视觉解析",
    isDefault: false,
    isReasoning: false,
    maxTokens: 2048,
    endpointType: "chat_vision",
    description: "专注于复杂学术文档、公式、Markdown 与代码图截图结构化提取"
  },
  {
    id: "PaddlePaddle/PaddleOCR-VL-1.5",
    shortName: "PaddleOCR-VL",
    supportsTools: false,
    toolEvidence: "实测 2026-10-09 17:36–17:37 CST，见 docs/MODEL_TOOLCALL_EVIDENCE.md：2/2 返回 400/20037",
    name: "飞桨 PaddleOCR-VL-1.5",
    category: "ocr_multimodal",
    badge: "免费体验 · 飞桨OCR",
    isDefault: false,
    isReasoning: false,
    maxTokens: 2048,
    endpointType: "chat_vision",
    description: "百度飞桨多模态版面与文字识别模型，高精度识别几何公式与图表"
  },
  {
    id: "tencent/Hunyuan-MT-7B",
    shortName: "Hunyuan-MT-7B",
    supportsTools: false,
    toolEvidence: "实测 2026-10-09 17:36–17:37 CST，见 docs/MODEL_TOOLCALL_EVIDENCE.md：2/2 返回 400/20037",
    name: "腾讯混元翻译 Hunyuan-MT-7B",
    category: "translation",
    badge: "免费体验 · 混元翻译",
    isDefault: false,
    isReasoning: false,
    maxTokens: 2048,
    temperature: 0.3,
    description: "腾讯开源专业级翻译大模型，精准转换技术术语、代码注释与双语文献"
  },
  {
    id: "XingChenAGI/XingChenASR-V3.2",
    shortName: "XingChenASR",
    chat: false,
    supportsTools: false,
    toolEvidence: "实测 2026-10-09 17:36–17:37 CST，见 docs/MODEL_TOOLCALL_EVIDENCE.md：chat/completions 返回 400/20012（对话端点不存在该模型）",
    name: "星辰语音识别 XingChenASR-V3.2",
    category: "audio_asr",
    badge: "免费体验 · 语音转写",
    isDefault: false,
    isReasoning: false,
    endpointType: "audio",
    description: "语音转文字高鲁棒性声学模型，支持数学术语与代码读音转写"
  },
  {
    id: "Kwai-Kolors/Kolors",
    shortName: "Kolors",
    chat: false,
    supportsTools: false,
    toolEvidence: "实测 2026-10-09 17:36–17:37 CST，见 docs/MODEL_TOOLCALL_EVIDENCE.md：chat/completions 返回 400/20012（对话端点不存在该模型）",
    name: "快手可图 Kolors 文生图",
    category: "image_gen",
    badge: "免费体验 · 快手生图",
    isDefault: false,
    isReasoning: false,
    endpointType: "image",
    description: "十亿级高质量文生图大模型，支持代数概念示意图与视觉插画渲染"
  }
];

const EXTERNAL_PROVIDER_PRESETS = [
  {
    id: "siliconflow",
    name: "硅基流动 (SiliconFlow 免费体验池)",
    baseURL: DEFAULT_SILICONFLOW_BASE_URL,
    defaultKey: DEFAULT_SILICONFLOW_KEY,
    models: SILICONFLOW_FREE_MODELS.map(m => m.id),
    disclaimer: "当前使用的是硅基流动平台开放的免费体验模型，受免费资源调度限制，并发与生成效果可能存在波动。建议在下方接入您个人的专属 API Key 以获得稳定极速的体验。"
  },
  {
    id: "deepseek_official",
    name: "DeepSeek 官方 API",
    baseURL: "https://api.deepseek.com/v1",
    defaultKey: "",
    models: ["deepseek-chat", "deepseek-reasoner"],
    disclaimer: "DeepSeek 原厂官方 API，具备最高等级可用性保障与超长上下文。"
  },
  {
    id: "openai_official",
    name: "OpenAI 官方 API",
    baseURL: "https://api.openai.com/v1",
    defaultKey: "",
    models: ["gpt-4o", "gpt-4o-mini", "o3-mini"],
    disclaimer: "OpenAI 旗舰模型端点，需输入个人 OpenAI API Key。"
  },
  {
    id: "custom",
    name: "自定义 OpenAI-Compatible 端点 (如 Ollama / vLLM / FastChat)",
    baseURL: "http://localhost:11434/v1",
    defaultKey: "",
    models: [],
    disclaimer: "连接局域网或私有化大模型服务器，需满足标准 OpenAI 接口规范。"
  }
];

class ModelCatalog {
  static getSiliconFlowModels() {
    return SILICONFLOW_FREE_MODELS;
  }

  /** 对话端点可用的模型（排除 ASR / 生图等非对话模型） */
  static getChatModels() {
    return SILICONFLOW_FREE_MODELS.filter(m => m.chat !== false);
  }

  /** Agent 主模式：只有经实测显式 supportsTools === true 的对话模型 */
  static getAgentModels() {
    return ModelCatalog.getChatModels().filter(m => m.supportsTools === true);
  }

  /** 对照 / 闲聊：其余对话模型（不驱动画板） */
  static getChatOnlyModels() {
    return ModelCatalog.getChatModels().filter(m => m.supportsTools !== true);
  }

  /**
   * 默认模型必须是经实测支持工具调用的对话模型；配置的默认不满足时 console.error 并改用第一个实测为 true 的模型。
   */
  static getDefaultModel() {
    const configured = SILICONFLOW_FREE_MODELS.find(m => m.isDefault);
    if (configured && configured.chat !== false && configured.supportsTools === true) return configured;
    const fallbackDefault = ModelCatalog.getAgentModels()[0] || null;
    console.error('[ModelCatalog] DEFAULT_MODEL_NOT_TOOL_CAPABLE: 配置的默认模型 ' + (configured ? configured.id : '(未配置)') +
      ' 未经实测支持工具调用，已改用 ' + (fallbackDefault ? fallbackDefault.id : '(无可用的工具模型)'));
    return fallbackDefault;
  }

  /** 启动断言：默认模型必须支持工具调用 */
  static assertDefaultToolCapable() {
    const m = ModelCatalog.getDefaultModel();
    return !!(m && m.supportsTools === true);
  }

  static _escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  }

  /**
   * 配置弹窗 #cfg-model-select 的选项由目录生成（UI 不再手写模型清单）。
   * 上组「Agent 主模式」只放实测支持工具的模型；下组「对照/闲聊（不驱动画板）」放其余对话模型；ASR / 生图不进对话下拉。
   */
  static renderModelSelectOptionsHtml(selectedId) {
    const e = ModelCatalog._escapeHtml;
    const def = ModelCatalog.getDefaultModel();
    const sel = selectedId || (def ? def.id : '');
    const opt = (m, suffix) => '<option value="' + e(m.id) + '" title="' + e(m.name + ' (' + m.id + ')') + '"' + (m.id === sel ? ' selected' : '') + '>' + e(m.name) + suffix + '</option>';
    return '<optgroup data-catalog="1" label="Agent 主模式">' + ModelCatalog.getAgentModels().map(m => opt(m, '')).join('') + '</optgroup>' +
      '<optgroup data-catalog="1" label="对照/闲聊（不驱动画板）">' + ModelCatalog.getChatOnlyModels().map(m => opt(m, ' · 不驱动画板')).join('') + '</optgroup>';
  }

  static getModelById(modelId) {
    return SILICONFLOW_FREE_MODELS.find(m => m.id === modelId) || null;
  }

  /**
   * DEBT-MODEL-TOOLCALL (B-R1-2): 只有目录中显式 supportsTools === true（有实测证据）的对话模型可进入工具回路。
   * 未知 / 未列出 / 非对话模型一律返回 false（无工具纯推理，显式标注）。运行期遇 20037 仍按错误显式上报。
   */
  static modelSupportsTools(modelId) {
    const m = SILICONFLOW_FREE_MODELS.find(x => x.id === modelId);
    return !!(m && m.chat !== false && m.supportsTools === true);
  }

  static getProviderPresets() {
    return EXTERNAL_PROVIDER_PRESETS;
  }

  static getDefaultConfig() {
    return {
      providerId: "siliconflow",
      baseURL: DEFAULT_SILICONFLOW_BASE_URL,
      apiKey: DEFAULT_SILICONFLOW_KEY,
      modelId: (ModelCatalog.getDefaultModel() || { id: "Qwen/Qwen2.5-7B-Instruct" }).id,
      temperature: 0.7,
      maxTokens: 2048,
      stream: true
    };
  }
}

// 启动断言：默认模型必须经实测支持工具调用（不满足时 getDefaultModel 内 console.error 并改用第一个实测为 true 的模型）
ModelCatalog.assertDefaultToolCapable();

if (typeof window !== "undefined") {
  window.ModelCatalog = ModelCatalog;
  window.SILICONFLOW_FREE_MODELS = SILICONFLOW_FREE_MODELS;
  window.EXTERNAL_PROVIDER_PRESETS = EXTERNAL_PROVIDER_PRESETS;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ModelCatalog,
    SILICONFLOW_FREE_MODELS,
    EXTERNAL_PROVIDER_PRESETS,
    DEFAULT_SILICONFLOW_KEY,
    DEFAULT_SILICONFLOW_BASE_URL
  };
}
