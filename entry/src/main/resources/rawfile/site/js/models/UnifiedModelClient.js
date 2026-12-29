/**
 * 统一多模型物理客户端 (UnifiedModelClient v1.0)
 * 深度复用并对齐 ZCode Provider / Model Execution 规范与 DeepSeek Harness 通信契约
 * 
 * 核心特性：
 * 1. 原生适配 SiliconFlow 10 款免费体验模型池与外部自定义 Provider (DeepSeek, OpenAI, Ollama)
 * 2. 健壮的流式 (SSE) 解析微内核，精准双通道提取正文增量 (content) 与思考链增量 (reasoning_content)
 * 3. 10s 守护看门狗超时监控 (Watchdog Timer) 与 429 频控指数退避自愈重试
 * 4. 具备多模态能力扩展：代码生成、视觉 OCR 解析、文本翻译与 Kolors 文生图统一分发
 * 5. 跨环境适配 (Browser Fetch API / Node.js Runtime)
 */

let Catalog;
if (typeof require !== 'undefined') {
  try { Catalog = require('./ModelCatalog.js').ModelCatalog; } catch (e) {}
}
if (!Catalog && typeof window !== 'undefined') {
  Catalog = window.ModelCatalog;
}

// B3：错误码唯一定义处 js/errorCodes.js（本文件只引用）
let ERR_UMC = null;
if (typeof require !== 'undefined') {
  try { ERR_UMC = require('../errorCodes.js'); } catch (e) {}
}
if (!ERR_UMC && typeof window !== 'undefined') ERR_UMC = window.ErrorCodes;
if (!ERR_UMC) throw new Error('[UnifiedModelClient] js/errorCodes.js 未加载（index.html 中必须先于本文件加载）');

const STORAGE_KEY = 'wenju_model_client_config';

/** 错误消息去敏：去掉 Key、Bearer 头内容（服务端回显时也不外传） */
function _umcRedactSecrets(s, apiKey) {
  let out = String(s == null ? '' : s);
  if (apiKey && String(apiKey).length >= 6) out = out.split(String(apiKey)).join('[REDACTED_KEY]');
  return out.replace(/Bearer\s+[^\s"',}]+/gi, '[REDACTED_AUTH]').replace(/sk-[A-Za-z0-9._-]{4,}/g, '[REDACTED_KEY]');
}

class UnifiedModelClient {
  constructor(customConfig = {}) {
    this.defaultConfig = Catalog ? Catalog.getDefaultConfig() : {
      providerId: 'siliconflow',
      baseURL: 'https://api.siliconflow.cn/v1',
      apiKey: 'wenju-native-team',
      modelId: 'Qwen/Qwen2.5-7B-Instruct',
      temperature: 0.7,
      maxTokens: 2048,
      stream: true
    };

    this.config = this.loadConfig(customConfig);
    this.watchdogTimeoutMs = 30000; // 30秒看门狗超时门禁 (适配 DeepSeek-R1 长思考耗时)
    this.maxRetries = 2; // 429 限流最大退避重试次数
  }

  getEffectiveApiKey(overrideKey = null) {
    if (overrideKey && typeof overrideKey === 'string' && overrideKey.trim().length > 0) {
      return overrideKey.trim();
    }
    if (this.config && this.config.apiKey && typeof this.config.apiKey === 'string' && this.config.apiKey.trim().length > 0) {
      return this.config.apiKey.trim();
    }
    // 当用户清空 API Key 或留空时，安全无缝回退至系统内置硅基流动默认免费体验 Key
    return 'wenju-native-team';
  }

  loadConfig(override = {}) {
    let saved = {};
    if (typeof localStorage !== 'undefined') {
      try {
        const item = localStorage.getItem(STORAGE_KEY);
        if (item) saved = JSON.parse(item);
        if (!saved.modelId) {
          const agentItem = localStorage.getItem('wenju_agent_config');
          if (agentItem) {
            const parsedAgent = JSON.parse(agentItem);
            if (parsedAgent.model) saved.modelId = parsedAgent.model;
          }
        }
      } catch (e) {
        console.warn('[ModelClient] Failed to load config from localStorage:', e);
      }
    }
    const merged = { ...this.defaultConfig, ...saved, ...override };
    if (!merged.apiKey || !merged.apiKey.trim()) {
      merged.apiKey = this.defaultConfig.apiKey;
    }
    return merged;
  }

  saveConfig(newConfig) {
    const sanitized = { ...newConfig };
    if (sanitized.apiKey !== undefined && (!sanitized.apiKey || !sanitized.apiKey.trim())) {
      sanitized.apiKey = this.defaultConfig.apiKey;
    }
    this.config = { ...this.config, ...sanitized };
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
      } catch (e) {
        console.warn('[ModelClient] Failed to save config to localStorage:', e);
      }
    }
    return this.config;
  }

  getConfig() {
    return { ...this.config };
  }

  /**
   * 物理网络连通性测试 (Test Connection)
   */
  async testConnection(testModelId = null) {
    const start = Date.now();
    const model = testModelId || this.config.modelId || 'Qwen/Qwen2.5-7B-Instruct';
    try {
      const res = await this.chat([
        { role: 'user', content: '测试物理连通性：请回复 PONG' }
      ], {
        model,
        maxTokens: 16,
        temperature: 0.1
      });

      const latencyMs = Date.now() - start;
      return {
        success: true,
        latencyMs,
        model,
        response: res.content.trim(),
        hasReasoning: !!res.reasoning_content
      };
    } catch (err) {
      return {
        success: false,
        latencyMs: Date.now() - start,
        model,
        error: err.message,
        code: err.status || err.code || 'UNKNOWN'
      };
    }
  }

  /**
   * 通用非流式对话调用 (Chat Completion)
   */
  async chat(messages, options = {}) {
    const model = options.model || this.config.modelId;
    const baseURL = (options.baseURL || this.config.baseURL || '').replace(/\/+$/, '');
    const apiKey = this.getEffectiveApiKey(options.apiKey);
    const maxTokens = options.maxTokens || this.config.maxTokens || 2048;
    const temperature = options.temperature !== undefined ? options.temperature : this.config.temperature;

    const endpoint = `${baseURL}/chat/completions`;
    const payload = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false
    };

    let attempt = 0;
    while (attempt <= this.maxRetries) {
      try {
        const response = await this._fetchWithWatchdog(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify(payload),
          timeoutMs: options.timeoutMs
        });

        if (!response.ok) {
          const errBody = await response.text();
          if (response.status === 429 && attempt < this.maxRetries) {
            attempt++;
            const backoffMs = Math.pow(2, attempt) * 1000;
            console.warn(`[ModelClient] HTTP 429 Rate limited. Exponential backoff for ${backoffMs}ms...`);
            await this._sleep(backoffMs);
            continue;
          }
          if (response.status === 401) {
            const err = new Error(`HTTP 401: Unauthorized (${_umcRedactSecrets(errBody, apiKey)})`);
            err.status = 401;
            throw err;
          }
          const err = new Error(`HTTP ${response.status}: ${_umcRedactSecrets(errBody, apiKey)}`);
          err.status = response.status;
          throw err;
        }

        const data = await response.json();
        const choice = data.choices && data.choices[0];
        if(!choice?.message)throw Error('模型响应缺少 choices[0].message');
        const msg = choice.message;
        return {
          content: msg.content || '',
          reasoning_content: msg.reasoning_content || '',
          usage: data.usage || {},
          model: data.model || model,
          finish_reason: choice ? choice.finish_reason : 'stop'
        };
      } catch (err) {
        if (attempt >= this.maxRetries || err.status === 401 || err.name === 'AbortError') {
          throw err;
        }
        attempt++;
        await this._sleep(1000 * attempt);
      }
    }
  }

  /**
   * SSE 流式对话调用 (Stream Chat Completion)
   * 实时分离 delta.content 与 delta.reasoning_content (DeepSeek-R1 思考链)
   */
  async streamChat(messages, options = {}, callbacks = {}) {
    const { onChunk, onReasoning, onDone, onError } = callbacks;
    const model = options.model || this.config.modelId;
    const baseURL = (options.baseURL || this.config.baseURL || '').replace(/\/+$/, '');
    const apiKey = this.getEffectiveApiKey(options.apiKey);
    const maxTokens = options.maxTokens || this.config.maxTokens || 2048;
    const temperature = options.temperature !== undefined ? options.temperature : this.config.temperature;

    const endpoint = `${baseURL}/chat/completions`;
    const payload = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true
    };

    let controller = new AbortController();
    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener('abort', () => controller.abort());
      }
    }
    let watchdogTimer = null;

    const resetWatchdog = () => {
      if (watchdogTimer) clearTimeout(watchdogTimer);
      watchdogTimer = setTimeout(() => {
        console.warn('[ModelClient] Watchdog: Stream idle timeout exceeded, aborting...');
        controller.abort();
      }, this.watchdogTimeoutMs);
    };

    try {
      resetWatchdog();
      const response = await Desktop.fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        const errText = await response.text();
        if (response.status === 401 && apiKey !== this.defaultConfig.apiKey) {
          // R1-9c / DEBT-NO-SILENT-FALLBACK：用户自填 Key 被拒绝时直接明确报错，绝不静默换成内置 Key 重发
          const authErr = new Error(`[${ERR_UMC.AUTH_401}] 你填写的 API Key 被拒绝(401)，未使用任何替代 Key`);
          authErr.status = 401;
          authErr.code = ERR_UMC.AUTH_401;
          authErr.userKeyRejected = true;
          throw authErr;
        }
        // 内置 Key 依然 401：明确报错，不做任何本地替代
        if (response.status === 401) {
          throw new Error(`[${ERR_UMC.NO_SILENT_FALLBACK}] 云端拒绝了当前凭据 (HTTP 401)`);
        }
        const err = new Error(`HTTP ${response.status}: ${_umcRedactSecrets(errText, apiKey)}`);
        err.status = response.status;
        throw err;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let totalContent = '';
      let totalReasoning = '';
      let midStreamError = null;
      let complete = false;

      while (true) {
        resetWatchdog();
        const { value, done } = await reader.read();
        buffer += done ? decoder.decode()+'\n' : decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // 保留未完整的最后一行

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(':')) continue;
          if (trimmed === 'data: [DONE]') {complete=true;break;}

          if (trimmed.startsWith('data:')) {
            const jsonStr = trimmed.slice(5).trim();
            try {
              const parsed = JSON.parse(jsonStr);
              if(parsed.choices?.[0]?.finish_reason)complete=true;
              // B-R1-3: 流中途 {"error":...} 块 → 立即停止，CLOUD_ERROR，绝不当作完成
              if (parsed && parsed.error) { midStreamError = parsed.error; break; }
              const delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
              if (delta) {
                // 1. 思考链捕获 (DeepSeek-R1 / GLM-Z1)
                if (delta.reasoning_content) {
                  totalReasoning += delta.reasoning_content;
                  if (typeof onReasoning === 'function') {
                    onReasoning(delta.reasoning_content, totalReasoning);
                  }
                }
                // 2. 正文增量捕获
                if (delta.content) {
                  totalContent += delta.content;
                  if (typeof onChunk === 'function') {
                    onChunk(delta.content, totalContent);
                  }
                }
              }
            } catch (jsonErr) {
              midStreamError=jsonErr.message||'模型流返回无效的 JSON';
              break;
            }
          }
        }
        if (midStreamError) {
          try { if (typeof reader.cancel === 'function') await reader.cancel(); } catch (_) {}
          const em = midStreamError;
          const detail = (em && typeof em === 'object')
            ? [em.code, em.type, em.message].filter((x) => x != null && x !== '').join(' ')
            : String(em);
          const streamErr = new Error(`[${ERR_UMC.CLOUD_ERROR}] 云端流式响应中途返回错误，本轮回答未完成：` + _umcRedactSecrets(detail, apiKey).slice(0, 120));
          streamErr.code = ERR_UMC.CLOUD_ERROR;
          streamErr.incomplete = true;
          streamErr.partialContent = totalContent;
          throw streamErr;
        }
        if(done)break;
      }

      if(!complete)throw Error('模型回复在结束标记之前中断');
      if (watchdogTimer) clearTimeout(watchdogTimer);
      if (typeof onDone === 'function') {
        onDone({ content: totalContent, reasoning_content: totalReasoning, model });
      }
      return { content: totalContent, reasoning_content: totalReasoning, model };

    } catch (err) {
      if (watchdogTimer) clearTimeout(watchdogTimer);
      // R1-9c: 用户 Key 401 原样抛出（保留 AUTH_401 明确文案），不被下面的通用分支吞掉
      if (err && err.code === ERR_UMC.AUTH_401) {
        if (typeof onError === 'function') onError(err);
        throw err;
      }
      // 401 或鉴权/网络崩溃：明确报 NO_SILENT_FALLBACK，不回退本地推导
      if (err.status === 401 || err.name === 'TypeError' || err.message.includes('Failed to fetch')) {
        console.warn('[ModelClient] 远程流断开或鉴权受阻，明确报错（不做本地替代）');
        throw new Error(`云端流式调用失败：${_umcRedactSecrets(err.message,apiKey)}`);
      }
      if (typeof onError === 'function') {
        onError(err);
      }
      throw err;
    }
  }

  /**
   * 文档与公式视觉 OCR 解析 (DeepSeek-OCR / PaddleOCR-VL-1.5)
   */
  async ocrImage(base64Image, customPrompt = '', modelOverride = null) {
    const ocrModel = modelOverride || 'deepseek-ai/DeepSeek-OCR';
    const prompt = customPrompt || '请严格解析图片中的全部文本、Markdown 排版、代码或数学 LaTeX 公式，保留全部层级结构：';

    // 标准 OpenAI Vision 格式
    const messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          {
            type: 'image_url',
            image_url: {
              url: base64Image.startsWith('data:') ? base64Image : `data:image/jpeg;base64,${base64Image}`
            }
          }
        ]
      }
    ];

    return await this.chat(messages, { model: ocrModel, maxTokens: 2048 });
  }

  /**
   * 机器翻译 (tencent/Hunyuan-MT-7B)
   */
  async translate(text, targetLang = '中文', sourceLang = '英文') {
    const model = 'tencent/Hunyuan-MT-7B';
    const messages = [
      {
        role: 'system',
        content: `你是由腾讯混元支持的专业技术文献翻译专家。请将以下文本从${sourceLang}精确翻译为${targetLang}，确保数学术语、代码块与变量名准确无误：`
      },
      { role: 'user', content: text }
    ];

    return await this.chat(messages, { model, temperature: 0.2 });
  }

  /**
   * 图像生成 (Kwai-Kolors/Kolors)
   */
  async generateImage(prompt, options = {}) {
    const baseURL = (this.config.baseURL || 'https://api.siliconflow.cn/v1').replace(/\/+$/, '');
    const apiKey = this.getEffectiveApiKey(options.apiKey);
    const endpoint = `${baseURL}/images/generations`;

    const payload = {
      model: 'Kwai-Kolors/Kolors',
      prompt,
      size: options.size || '1024x1024',
      n: options.n || 1
    };

    try {
      const response = await this._fetchWithWatchdog(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        timeoutMs: options.timeoutMs || 25000
      });

      if (!response.ok) {
        const errText = await response.text();
        // B-R1-2 / DEBT-NO-SILENT-FALLBACK：用户自填 Key 被拒绝时直接明确报错，绝不静默换成内置 Key 重发
        if (response.status === 401 && apiKey !== this.defaultConfig.apiKey) {
          const authErr = new Error(`[${ERR_UMC.AUTH_401}] 你填写的 API Key 被拒绝(401)，生图未使用任何替代 Key`);
          authErr.status = 401;
          authErr.code = ERR_UMC.AUTH_401;
          authErr.userKeyRejected = true;
          throw authErr;
        }
        throw new Error(`生图服务 HTTP ${response.status}：${_umcRedactSecrets(errText,apiKey).slice(0,240)}`);
      }

      const data = await response.json();
      return data;
    } catch (err) {
      throw err;
    }
  }

  async _fetchWithWatchdog(url, options = {}) {
    const controller = new AbortController();
    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener('abort', () => controller.abort());
      }
    }
    const timeoutMs = options.timeoutMs || this.watchdogTimeoutMs;
    const timeout = setTimeout(() => controller.abort(new Error(`模型请求在 ${timeoutMs} ms 内未响应`)), timeoutMs);

    try {
      const res = await Desktop.fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeout);
      return res;
    } catch (err) {
      clearTimeout(timeout);
      throw err;
    }
  }

  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

if (typeof window !== 'undefined') {
  window.UnifiedModelClient = UnifiedModelClient;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { UnifiedModelClient };
}
