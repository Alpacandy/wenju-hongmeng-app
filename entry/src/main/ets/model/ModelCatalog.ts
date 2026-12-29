import { hostedConfig, hostedMeta, isHosted, managedPresets, managed } from './Hosted.ts';
export interface EffortMeta { supported_levels?: string[]; default_level?: string; }
export interface RemoteModelMeta {
  id: string;
  name?: string;
  owned_by?: string;
  context_window?: number;
  max_output_tokens?: number;
  input_modalities?: string[];
  effort?: EffortMeta;
}
interface RawModelsEnvelope { data?: RemoteModelMeta[]; }
interface DiscoveredRecord { endpoint: string; models: RemoteModelMeta[]; }
export interface ModelInfo { id: string; shortName: string; chat: boolean; isReasoning: boolean; supportsTools: boolean; category: string; endpointType: string; }
export interface Provider { id: string; name: string; baseURL: string; models: string[]; credential: string; }
export interface GenerationOptions {reasoningEffort?: string; temperature?: number;}
export interface ModelConfig extends GenerationOptions {allowBackup?:boolean; providerId: string; baseURL: string; modelId: string; credential: string;}

export const models: ModelInfo[] = [
  {
    "id": "Qwen/Qwen2.5-7B-Instruct",
    "shortName": "Qwen-2.5-7B",
    "chat": true,
    "isReasoning": false,
    "supportsTools": true,
    "category": "general_coding",
    "endpointType": "chat"
  },
  {
    "id": "deepseek-ai/DeepSeek-R1-0528-Qwen3-8B",
    "shortName": "DeepSeek-R1",
    "chat": true,
    "isReasoning": true,
    "supportsTools": false,
    "category": "reasoning",
    "endpointType": "chat"
  },
  {
    "id": "Qwen/Qwen3-8B",
    "shortName": "Qwen-3-8B",
    "chat": true,
    "isReasoning": false,
    "supportsTools": false,
    "category": "general_chat",
    "endpointType": "chat"
  },
  {
    "id": "THUDM/GLM-4-9B-0414",
    "shortName": "GLM-4-9B",
    "chat": true,
    "isReasoning": false,
    "supportsTools": false,
    "category": "general_chat",
    "endpointType": "chat"
  },
  {
    "id": "THUDM/GLM-Z1-9B-0414",
    "shortName": "GLM-Z1-9B",
    "chat": true,
    "isReasoning": true,
    "supportsTools": false,
    "category": "reasoning",
    "endpointType": "chat"
  },
  {
    "id": "deepseek-ai/DeepSeek-OCR",
    "shortName": "DeepSeek-OCR",
    "chat": true,
    "isReasoning": false,
    "supportsTools": false,
    "category": "ocr_multimodal",
    "endpointType": "chat_vision"
  },
  {
    "id": "PaddlePaddle/PaddleOCR-VL-1.5",
    "shortName": "PaddleOCR-VL",
    "chat": true,
    "isReasoning": false,
    "supportsTools": false,
    "category": "ocr_multimodal",
    "endpointType": "chat_vision"
  },
  {
    "id": "tencent/Hunyuan-MT-7B",
    "shortName": "Hunyuan-MT-7B",
    "chat": true,
    "isReasoning": false,
    "supportsTools": false,
    "category": "translation",
    "endpointType": "chat"
  },
  {
    "id": "XingChenAGI/XingChenASR-V3.2",
    "shortName": "XingChenASR",
    "chat": false,
    "isReasoning": false,
    "supportsTools": false,
    "category": "audio_asr",
    "endpointType": "audio"
  },
  {
    "id": "Kwai-Kolors/Kolors",
    "shortName": "Kolors",
    "chat": false,
    "isReasoning": false,
    "supportsTools": false,
    "category": "image_gen",
    "endpointType": "image"
  }
];
export const providers: Provider[] = [
  {
    "id": "siliconflow",
    "name": "硅基流动 (SiliconFlow)",
    "baseURL": "https://api.siliconflow.cn/v1",
    "models": [
      "Qwen/Qwen2.5-7B-Instruct",
      "deepseek-ai/DeepSeek-R1-0528-Qwen3-8B",
      "Qwen/Qwen3-8B",
      "THUDM/GLM-4-9B-0414",
      "THUDM/GLM-Z1-9B-0414",
      "deepseek-ai/DeepSeek-OCR",
      "PaddlePaddle/PaddleOCR-VL-1.5",
      "tencent/Hunyuan-MT-7B",
      "XingChenAGI/XingChenASR-V3.2",
      "Kwai-Kolors/Kolors"
    ],
    "credential": "wenju-native-team"
  },
  {
    "id": "deepseek_official",
    "name": "DeepSeek 官方 API",
    "baseURL": "https://api.deepseek.com/v1",
    "models": [
      "deepseek-flash",
      "deepseek-v4-pro",
      "deepseek-chat",
      "deepseek-reasoner"
    ],
    "credential": ""
  },
  {
    "id": "openai_official",
    "name": "OpenAI 官方 API",
    "baseURL": "https://api.openai.com/v1",
    "models": [
      "gpt-4o",
      "gpt-4o-mini",
      "o3-mini"
    ],
    "credential": ""
  },
  {
    "id": "custom",
    "name": "自定义 OpenAI-Compatible 端点 (如 Ollama / vLLM / FastChat)",
    "baseURL": "http://localhost:11434/v1",
    "models": [],
    "credential": ""
  },
  {
    id:'minimax', name:'MiniMax 兼容服务 · 自备地址与密钥', baseURL:'',
    models:['MiniMax-M3.1-Flash','MiniMax-M3'], credential:''
  }
].concat(managedPresets);

const deepseekBuiltinMeta: RemoteModelMeta[] = [
  {
    id: 'deepseek-flash',
    name: 'DeepSeek-V4.1-Flash',
    owned_by: 'deepseek',
    context_window: 1048576,
    max_output_tokens: 393216,
    input_modalities: ['text', 'image'],
    effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' }
  },
  {
    id: 'deepseek-v4-pro',
    name: 'DeepSeek-V4-Pro',
    owned_by: 'deepseek',
    context_window: 1048576,
    max_output_tokens: 393216,
    input_modalities: ['text'],
    effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' }
  },
  {id:'deepseek-chat',name:'deepseek-chat · 历史兼容',owned_by:'deepseek',input_modalities:['text']},
  {id:'deepseek-reasoner',name:'deepseek-reasoner · 历史兼容',owned_by:'deepseek',input_modalities:['text']}
];

function cloneMeta(m: RemoteModelMeta): RemoteModelMeta {
  return {
    id: m.id,
    name: m.name,
    owned_by: m.owned_by,
    context_window: m.context_window,
    max_output_tokens: m.max_output_tokens,
    input_modalities: m.input_modalities ? m.input_modalities.slice() : undefined,
    effort: m.effort ? {
      supported_levels: m.effort.supported_levels ? m.effort.supported_levels.slice() : undefined,
      default_level: m.effort.default_level
    } : undefined
  };
}

export class ModelCatalog {
  private static discovered: Map<string, RemoteModelMeta[]> = new Map();

  static isDeepSeekEndpoint(baseURL: string): boolean {
    return /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(baseURL.trim());
  }

  static endpointKey(baseURL: string): string {
    const clean = baseURL.trim().replace(/\/+$/, '');
    return ModelCatalog.isDeepSeekEndpoint(clean) ? 'https://api.deepseek.com' : clean;
  }

  static modelsEndpoint(baseURL: string): string {
    const clean = baseURL.trim().replace(/\/+$/, '');
    if (ModelCatalog.isDeepSeekEndpoint(clean)) {
      return 'https://api.deepseek.com/models';
    }
    return clean + '/models';
  }

  static parseModelsPayload(raw: string): RemoteModelMeta[] {
    const parsed = JSON.parse(raw) as RawModelsEnvelope;
    if (!parsed || !Array.isArray(parsed.data)) { return []; }
    const out: RemoteModelMeta[] = [];
    for (const item of parsed.data) {
      if (!item || typeof item.id !== 'string' || !item.id.trim()) { continue; }
      const entry: RemoteModelMeta = { id: item.id.trim() };
      if (typeof item.name === 'string' && item.name.trim()) { entry.name = item.name.trim(); }
      if (typeof item.owned_by === 'string') { entry.owned_by = item.owned_by; }
      if (typeof item.context_window === 'number' && Number.isFinite(item.context_window)) { entry.context_window = item.context_window; }
      if (typeof item.max_output_tokens === 'number' && Number.isFinite(item.max_output_tokens)) { entry.max_output_tokens = item.max_output_tokens; }
      if (Array.isArray(item.input_modalities)) {
        entry.input_modalities = item.input_modalities.filter((v: string) => typeof v === 'string');
      }
      if (item.effort && Array.isArray(item.effort.supported_levels)) {
        entry.effort = {
          supported_levels: item.effort.supported_levels.filter((v: string) => typeof v === 'string'),
          default_level: typeof item.effort.default_level === 'string' ? item.effort.default_level : undefined
        };
      }
      out.push(entry);
    }
    return out;
  }

  static setDiscoveredModels(baseURL: string, list: RemoteModelMeta[]): void {
    const key = ModelCatalog.endpointKey(baseURL);
    if (!key) { return; }
    ModelCatalog.discovered.set(key, list.map(cloneMeta));
  }

  static getDiscoveredModels(baseURL: string): RemoteModelMeta[] {
    return ModelCatalog.discovered.get(ModelCatalog.endpointKey(baseURL)) ?? [];
  }

  static clearDiscovered(): void {
    ModelCatalog.discovered.clear();
  }

  static serializeDiscovered(): string {
    const records: DiscoveredRecord[] = [];
    ModelCatalog.discovered.forEach((list: RemoteModelMeta[], endpoint: string) => {
      records.push({ endpoint: endpoint, models: list.map(cloneMeta) });
    });
    return JSON.stringify(records);
  }

  static hydrateDiscovered(raw: string | null): void {
    ModelCatalog.discovered.clear();
    if (!raw) { return; }
    try {
      const records = JSON.parse(raw) as DiscoveredRecord[];
      if (!Array.isArray(records)) { return; }
      for (const r of records) {
        if (r && typeof r.endpoint === 'string' && Array.isArray(r.models)) {
          ModelCatalog.setDiscoveredModels(r.endpoint, r.models);
        }
      }
    } catch { /* Ignore invalid model discovery cache and re-fetch cleanly. */ }
  }

  static findModelMeta(baseURL: string, modelId: string): RemoteModelMeta | undefined {
    const hosted=hostedMeta(baseURL,modelId);
    if(hosted){return hosted;}
    const live = ModelCatalog.getDiscoveredModels(baseURL).find((m: RemoteModelMeta) => m.id === modelId);
    if (live) { return live; }
    if (ModelCatalog.isDeepSeekEndpoint(baseURL)) {
      return deepseekBuiltinMeta.find((m: RemoteModelMeta) => m.id === modelId);
    }
    return undefined;
  }

  static availableModels(providerId: string, baseURL: string = ''): string[] {
    const fallback = providers.find((p: Provider) => p.id === providerId)?.models ?? [];
    if(isHosted(providerId)){return fallback.slice();}
    const live = baseURL ? ModelCatalog.getDiscoveredModels(baseURL).map((m: RemoteModelMeta) => m.id) : [];
    if (!live.length) { return fallback.slice(); }
    if (providerId === 'siliconflow') {
      const merged = fallback.slice();
      for (const id of live) {
        if (!merged.includes(id) && !/embedding|rerank|bge-|whisper|cosyvoice|tts/i.test(id)) {
          merged.push(id);
        }
      }
      return merged;
    }
    return live;
  }

  static modelDisplayName(baseURL: string, modelId: string): string {
    const meta = ModelCatalog.findModelMeta(baseURL, modelId);
    if (meta?.name) { return meta.name; }
    return models.find((m: ModelInfo) => m.id === modelId)?.shortName ?? modelId;
  }

  // Keep the provider's live catalog separate from migration choices.
  static selectableModels(providerId:string,baseURL:string):string[] {
    const ids=ModelCatalog.availableModels(providerId,baseURL);
    if(providerId==='deepseek_official' && ModelCatalog.isDeepSeekEndpoint(baseURL)){
      for(const legacy of ['deepseek-chat','deepseek-reasoner']){
        if(!ids.includes(legacy)){ids.push(legacy);}
      }
    }
    return ids;
  }

  static supportsVision(config: ModelConfig, modelId: string = config.modelId): boolean {
    const meta = ModelCatalog.findModelMeta(config.baseURL, modelId);
    if (meta?.input_modalities) { return meta.input_modalities.includes('image'); }
    if (ModelCatalog.isDeepSeekEndpoint(config.baseURL)) {
      return /^(?:deepseek-flash|deepseek-v4-flash(?:-vision-exp)?)$/i.test(modelId);
    }
    if (config.providerId === 'siliconflow') {
      return modelId === 'Qwen/Qwen3-VL-8B-Instruct' ||
        models.some((m: ModelInfo) => m.id === modelId && m.endpointType === 'chat_vision') ||
        /-VL\b|Vision|OCR/i.test(modelId);
    }
    if(config.providerId==='minimax'){return /^MiniMax-M3/i.test(modelId);}
    if (config.providerId === 'openai_official') {
      return /^(?:gpt-4o|gpt-4\.1|gpt-5|o[34])/i.test(modelId);
    }
    return config.providerId === 'custom';
  }

  static supportsThinkingBudget(config:ModelConfig,model:string):boolean {
    return config.providerId==='siliconflow' && models.some((m:ModelInfo)=>m.id===model && m.isReasoning);
  }
  static effortLevels(baseURL: string, model: string): string[] {
    const meta = ModelCatalog.findModelMeta(baseURL, model);
    if (meta?.effort?.supported_levels?.length) {
      return meta.effort.supported_levels.slice();
    }
    const endpoint = baseURL.replace(/\/+$/, '');
    if (/^https:\/\/api\.openai\.com\/v1$/.test(endpoint) && /^(o[134](?:-|$)|gpt-5(?:-|$))/.test(model)) {
      return ['low', 'medium', 'high'];
    }
    if (ModelCatalog.isDeepSeekEndpoint(endpoint) && /^(deepseek-flash|deepseek-v4-pro|deepseek-reasoner|deepseek-chat|deepseek-v4-flash.*)$/.test(model)) {
      return ['low', 'high', 'max'];
    }
    return [];
  }
  static supportsEffort(baseURL:string, model:string):boolean {
    return ModelCatalog.effortLevels(baseURL, model).length > 0;
  }
  static imageModel(config:ModelConfig):string {
    if (ModelCatalog.supportsVision(config, config.modelId)) {
      return config.modelId;
    }
    if (isHosted(config.providerId)) {return config.modelId;}
    const discovered = ModelCatalog.getDiscoveredModels(config.baseURL);
    const liveVision = discovered.find((m: RemoteModelMeta) => Array.isArray(m.input_modalities) && m.input_modalities.includes('image'));
    if (liveVision) {
      return liveVision.id;
    }
    if (ModelCatalog.isDeepSeekEndpoint(config.baseURL)) {
      return 'deepseek-flash';
    }
    const selected=models.find((m:ModelInfo)=>m.id===config.modelId);
    if(config.providerId==='siliconflow' && (!selected || selected.endpointType!=='chat_vision')){
      return models.find((m:ModelInfo)=>m.endpointType==='chat_vision')!.id;
    }
    if (config.providerId === 'openai_official') {
      return 'gpt-4o';
    }
    return config.modelId;
  }
  static imageTransportModel(config:ModelConfig, selected:string):string {
    return config.providerId==='siliconflow' && (selected==='deepseek-flash' ||
      models.some((m:ModelInfo)=>m.id===selected && m.endpointType==='chat_vision')) ? 'Qwen/Qwen3-VL-8B-Instruct' : selected;
  }
  static getDefaultConfig(): ModelConfig {return hostedConfig();}
  static getSiliconConfig(): ModelConfig {
    return {providerId: providers[0].id, baseURL: providers[0].baseURL, modelId: models[0].id, credential: providers[0].credential};
  }
  static modelSupportsTools(modelId: string, providerId: string = "siliconflow", baseURL: string = ""): boolean {
    if (isHosted(providerId)) {return managed.some((m)=>m.provider===providerId && m.id===modelId);}
    if (providerId === "siliconflow") {
      if (models.some((m: ModelInfo) => m.id === modelId)) {
        return models.some((m: ModelInfo) => m.id === modelId && m.supportsTools && m.chat);
      }
      if (baseURL && ModelCatalog.getDiscoveredModels(baseURL).some((m: RemoteModelMeta) => m.id === modelId)) {
        return !/(?:ocr|asr|tts|whisper|kolors|embedding|rerank)/i.test(modelId);
      }
      return false;
    }
    return providers.some((p: Provider) => p.id === providerId) && !/(?:ocr|asr|tts|whisper|kolors|embedding|rerank)/i.test(modelId);
  }
  static contextWindowFor(baseURL: string, modelId: string): number {
    const meta = ModelCatalog.findModelMeta(baseURL, modelId);
    if (meta?.context_window && meta.context_window > 0) { return meta.context_window; }
    if (ModelCatalog.isDeepSeekEndpoint(baseURL) || /^deepseek-/i.test(modelId)) { return 131072; }
    if (/^gpt-(?:4o|4\.1|5)|^o[134]/i.test(modelId)) { return 128000; }
    if (/^Qwen\/Qwen2\.5-7B|^Qwen\/Qwen3-8B|^THUDM\//i.test(modelId)) { return 32768; }
    return 65536;
  }
}
