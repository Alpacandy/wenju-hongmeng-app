/**
 * 问矩 · 工业级交互坞 (PromptInputDock v2.0)
 * 严格 1:1 对标 ZCode prompt-input.tsx 与 attachments.tsx 规范架构
 * 
 * 布局拓扑：
 * ┌──────────────────────────────────────────────────────────────┐
 * │ [附件胶囊托盘 (存在草图附件时展开)]                            │
 * │ [多行自适应输入框 (自然居中排版，彻底杜绝下沉错位)]            │
 * ├──────────────────────────────────────────────────────────────┤
 * │ [+] [空间联动 ▾]               [● 模型选择 ▾] [深度推导 ▾] [▲]│
 * └──────────────────────────────────────────────────────────────┘
 */

class PromptInputDock {
  constructor({ containerId, onSubmit, onAttachmentChange, onAbort, fsm = null }) {
    this.container = document.getElementById(containerId);
    this.onSubmit = onSubmit;
    this.onAttachmentChange = onAttachmentChange;
    this.onAbort = onAbort;
    this.fsm = fsm || (typeof window !== 'undefined' && window.studioFSM ? window.studioFSM : null);
    this.attachments = [];
    this.isComposing = false;
    this.currentModelId = null;

    if (this.container) {
      this.initDOM();
      this.bindEvents();
      this.bindFSM();
    }
  }

  initDOM() {
    this.container.innerHTML = `
      <div class="zcode-prompt-card">
        <!-- 附件胶囊预览托盘 (ZCode Attachments Container) -->
        <div class="attachment-tray hidden" id="dock-attachment-tray"></div>
        
        <!-- 1. 顶部纯文本/草图输入核心区 -->
        <div class="dock-input-area">
          <textarea 
            id="dock-textarea" 
            class="zcode-textarea" 
            rows="1" 
            placeholder="输入你的代数猜想，或直接 Ctrl+V 粘贴矩阵截图/手写几何草图..."
          ></textarea>
        </div>

        <!-- 2. 底部功能控制条 (对标 ZCode 架构) -->
        <div class="dock-bottom-toolbar">
          <!-- 左侧：附件添加与空间环境联动 -->
          <div class="toolbar-left-group">
            <button type="button" class="dock-tool-btn dock-btn-plus" id="dock-btn-clip" title="添加草图附件图片 (支持多张图片)">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
            </button>
            <input type="file" id="dock-file-input" accept="image/*" class="hidden" style="display:none;">

            <div class="dock-pill-badge" id="dock-env-badge" title="切换 Agent 环境与沙箱执行权限">
              <span class="dock-badge-shield" id="dock-access-icon">🛡️</span>
              <span class="dock-badge-text" id="dock-access-label">完全访问</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </div>
          </div>

          <!-- 右侧：当前模型微标、思考强度与黑色发送/停止按钮 (对标 ZCode 图2) -->
          <div class="toolbar-right-group">
            <div class="dock-model-pill" id="dock-model-selector" title="点击展开模型切换菜单">
              <span class="dock-model-dot"></span>
              <span id="dock-current-model-text">Qwen2.5-7B</span>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </div>

            <div class="dock-reasoning-pill" id="dock-reasoning-btn" title="推理强度配置">
              <span class="reasoning-spark-icon">🧠</span>
              <span id="dock-reasoning-label">最高</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </div>

            <button type="button" class="dock-btn-send-square" id="dock-btn-send" title="发送代数推导指令 (Enter)">
              <svg class="send-arrow-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="19" x2="12" y2="5"></line>
                <polyline points="5 12 12 5 19 12"></polyline>
              </svg>
            </button>
          </div>
        </div>

        <!-- 真实环境访问级别选择浮层 (Access Level Popover) -->
        <div class="zcode-access-popover hidden" id="dock-access-popover">
          <div class="popover-group-label">执行权限与工作台安全控制</div>
          <div class="popover-access-list">
            <div class="popover-access-row selected" data-level="full">
              <div class="popover-access-left">
                <span class="row-access-icon">🛡️</span>
                <div>
                  <div class="row-access-name">完全访问 (Full Access)</div>
                  <div class="row-access-desc">允许 Agent 自主驱动画板变换与执行代码沙箱</div>
                </div>
              </div>
              <span class="row-check">✓</span>
            </div>
            <div class="popover-access-row" data-level="ask">
              <div class="popover-access-left">
                <span class="row-access-icon">⚠️</span>
                <div>
                  <div class="row-access-name">确认后执行 (Ask Before Run)</div>
                  <div class="row-access-desc">驱动几何画板或沙箱写操作前先提示确认</div>
                </div>
              </div>
              <span class="row-check hidden">✓</span>
            </div>
            <div class="popover-access-row" data-level="readonly">
              <div class="popover-access-left">
                <span class="row-access-icon">👁️</span>
                <div>
                  <div class="row-access-name">只读观察 (Read Only)</div>
                  <div class="row-access-desc">仅输出文字推导，禁止任何画板或沙箱写操作</div>
                </div>
              </div>
              <span class="row-check hidden">✓</span>
            </div>
          </div>
        </div>

        <!-- SiliconFlow 硅基流动体验模型浮层菜单 -->
        <div class="zcode-model-popover hidden" id="dock-model-popover">
          <div class="popover-group-label">SiliconFlow 硅基流动 · 免费模型池</div>
          <div class="popover-model-list" id="dock-popover-model-list"></div>
          <div class="popover-divider"></div>
          <button type="button" class="popover-item-manage" id="dock-popover-btn-manage">
            <span class="manage-text">⚙️ 管理模型与自定义 Key...</span>
          </button>
        </div>
      </div>
    `;

    this.textarea = this.container.querySelector('#dock-textarea');
    this.tray = this.container.querySelector('#dock-attachment-tray');
    this.btnClip = this.container.querySelector('#dock-btn-clip');
    this.fileInput = this.container.querySelector('#dock-file-input');
    this.btnSend = this.container.querySelector('#dock-btn-send');
    this.modelSelector = this.container.querySelector('#dock-model-selector');
    this.modelText = this.container.querySelector('#dock-current-model-text');
    this.popover = this.container.querySelector('#dock-model-popover');
    this.popoverModelList = this.container.querySelector('#dock-popover-model-list');
    this.btnManageModels = this.container.querySelector('#dock-popover-btn-manage');

    // 权限浮层相关元素与初始权限 (持久化与全局同步)
    this.btnAccess = this.container.querySelector('#dock-env-badge');
    this.accessIcon = this.container.querySelector('#dock-access-icon');
    this.accessLabel = this.container.querySelector('#dock-access-label');
    this.accessPopover = this.container.querySelector('#dock-access-popover');
    
    let savedAccess = 'full';
    try {
      savedAccess = localStorage.getItem('prompt_dock_access_level') || (window.currentAccessLevel || 'full');
    } catch (e) {
      savedAccess = window.currentAccessLevel || 'full';
    }
    this.currentAccessLevel = savedAccess;

    // 渲染模型列表并同步当前模型及权限状态
    this.renderPopoverModels();
    this.syncCurrentModelLabel();
    this.bindAccessEvents();
    this.setAccessLevel(this.currentAccessLevel, false);
  }

  bindAccessEvents() {
    if (!this.btnAccess || !this.accessPopover) return;

    // 点击安全微标切换浮层展开/收起
    this.btnAccess.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.popover) this.popover.classList.add('hidden');
      this.accessPopover.classList.toggle('hidden');
    });

    // 绑定选项点击事件
    const rows = this.accessPopover.querySelectorAll('.popover-access-row');
    rows.forEach(row => {
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        const level = row.getAttribute('data-level');
        this.setAccessLevel(level, true);
        this.accessPopover.classList.add('hidden');
      });
    });

    // 点击页面任意外部区域收起权限浮层
    document.addEventListener('click', (e) => {
      if (this.accessPopover && !this.accessPopover.classList.contains('hidden')) {
        if (!this.accessPopover.contains(e.target) && !this.btnAccess.contains(e.target)) {
          this.accessPopover.classList.add('hidden');
        }
      }
    });
  }

  setAccessLevel(level, notifyEngine = true) {
    const validLevels = ['full', 'ask', 'readonly'];
    if (!validLevels.includes(level)) level = 'full';
    this.currentAccessLevel = level;

    // 1. 持久化到 localStorage 与 window
    try {
      localStorage.setItem('prompt_dock_access_level', level);
    } catch (e) {}
    if (typeof window !== 'undefined') {
      window.currentAccessLevel = level;
    }

    // 2. 更新输入坞左下角徽标文本与图标
    const accessMeta = {
      full: { icon: '🛡️', label: '完全访问', tip: '完全访问：允许 Agent 自主驱动画板与执行代码沙箱' },
      ask: { icon: '⚠️', label: '确认执行', tip: '确认执行：驱动几何画板或代码沙箱前需确认' },
      readonly: { icon: '👁️', label: '只读观察', tip: '只读观察：仅允许文字推导，安全拦截所有画板与代码写操作' }
    };

    const cur = accessMeta[level] || accessMeta.full;
    if (this.accessIcon) this.accessIcon.textContent = cur.icon;
    if (this.accessLabel) this.accessLabel.textContent = cur.label;
    if (this.btnAccess) this.btnAccess.title = cur.tip;

    // 3. 更新浮层列表中的选中状态与对勾
    if (this.accessPopover) {
      const rows = this.accessPopover.querySelectorAll('.popover-access-row');
      rows.forEach(row => {
        const rowLevel = row.getAttribute('data-level');
        const isCur = (rowLevel === level);
        row.classList.toggle('selected', isCur);
        const checkEl = row.querySelector('.row-check');
        if (checkEl) {
          checkEl.classList.toggle('hidden', !isCur);
        }
      });
    }

    // 4. 同步至 AgentEngine 底座 (真机生效拦截)
    if (notifyEngine && typeof window !== 'undefined' && typeof window.getAgentEngine === 'function') {
      const engine = window.getAgentEngine();
      if (engine && typeof engine.setAccessLevel === 'function') {
        engine.setAccessLevel(level);
      }
    }
  }

  getPresetModels() {
    // B-R1-2: 模型清单只有一份（ModelCatalog），这里只做派生，不手写模型 id
    const MC = (typeof window !== 'undefined' && window.ModelCatalog) || null;
    if (!MC || typeof MC.getChatModels !== 'function') { console.error('[PromptInputDock] MODEL_CATALOG_MISSING: ModelCatalog 未加载，模型列表为空'); return []; }
    return MC.getChatModels().map((m) => ({ id: m.id, name: m.shortName || m.name, fullName: m.name, agent: m.supportsTools === true, isDefault: !!m.isDefault }));
  }

  _catalogDefaultModelId() {
    const MC = (typeof window !== 'undefined' && window.ModelCatalog) || null;
    const d = MC && typeof MC.getDefaultModel === 'function' ? MC.getDefaultModel() : null;
    return d ? d.id : 'Qwen/Qwen2.5-7B-Instruct';
  }

  renderPopoverModels() {
    if (!this.popoverModelList) return;
    const currentModel = this.getCurrentModelId();
    const models = this.getPresetModels();

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const rowHtml = (m) => {
      const isSelected = m.id === currentModel;
      const tag = m.agent
        ? (m.isDefault ? '<span class="row-model-tag">推荐</span>' : '')
        : '<span class="row-model-tag" style="background:#f1f5f9;color:#64748b;font-weight:500;">不驱动画板</span>';
      return `
        <div class="popover-model-row ${isSelected ? 'selected' : ''}" data-model-id="${esc(m.id)}" title="${esc((m.fullName || m.name) + ' (' + m.id + ')')}">
          <div class="popover-model-left" style="min-width:0;">
            <span class="row-model-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(m.name)}</span>
            ${tag}
          </div>
          <div class="popover-model-right">
            ${isSelected ? '<span class="row-check">✓</span>' : ''}
          </div>
        </div>
      `;
    };
    const groupLabel = (t) => `<div class="popover-model-group-label" style="padding:6px 10px 2px;font-size:10.5px;font-weight:600;color:#94a3b8;">${t}</div>`;
    const agentModels = models.filter((m) => m.agent);
    const chatOnlyModels = models.filter((m) => !m.agent);
    this.popoverModelList.innerHTML =
      groupLabel('Agent 主模式') + agentModels.map(rowHtml).join('') +
      (chatOnlyModels.length ? groupLabel('对照/闲聊（不驱动画板）') + chatOnlyModels.map(rowHtml).join('') : '');

    this.popoverModelList.querySelectorAll('.popover-model-row').forEach(row => {
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        const modelId = row.getAttribute('data-model-id');
        this.selectModel(modelId);
      });
    });
  }

  getCurrentModelId() {
    if (this.currentModelId) {
      return this.currentModelId;
    }
    if (typeof window !== 'undefined' && window.modelClient && typeof window.modelClient.getConfig === 'function') {
      const id = window.modelClient.getConfig().modelId;
      if (id) {
        this.currentModelId = id;
        return id;
      }
    }
    if (typeof window !== 'undefined' && typeof window.getAgentEngine === 'function') {
      const engine = window.getAgentEngine();
      if (engine && typeof engine.getConfig === 'function') {
        const id = engine.getConfig().model;
        if (id) {
          this.currentModelId = id;
          return id;
        }
      }
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const savedAgent = localStorage.getItem('wenju_agent_config');
        if (savedAgent) {
          const parsed = JSON.parse(savedAgent);
          if (parsed && parsed.model) {
            this.currentModelId = parsed.model;
            return parsed.model;
          }
        }
        const savedClient = localStorage.getItem('wenju_model_client_config');
        if (savedClient) {
          const parsed = JSON.parse(savedClient);
          if (parsed && parsed.modelId) {
            this.currentModelId = parsed.modelId;
            return parsed.modelId;
          }
        }
      }
    } catch (e) {}
    this.currentModelId = this._catalogDefaultModelId();
    return this.currentModelId;
  }

  selectModel(modelId) {
    if (!modelId) return;
    this.currentModelId = modelId;

    if (typeof window !== 'undefined' && window.modelClient && typeof window.modelClient.saveConfig === 'function') {
      window.modelClient.saveConfig({ modelId });
    }
    if (typeof window !== 'undefined' && typeof window.getAgentEngine === 'function') {
      const engine = window.getAgentEngine();
      if (engine && typeof engine.saveConfig === 'function') {
        engine.saveConfig({ model: modelId });
      }
      if (engine && engine.modelClient && typeof engine.modelClient.saveConfig === 'function') {
        engine.modelClient.saveConfig({ modelId });
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        let agentCfg = {
          provider: 'siliconflow',
          model: modelId,
          apiKey: 'wenju-native-team',
          baseUrl: 'https://api.siliconflow.cn/v1',
          temperature: 0.7
        };
        const savedAgent = localStorage.getItem('wenju_agent_config');
        if (savedAgent) {
          try {
            agentCfg = { ...agentCfg, ...JSON.parse(savedAgent), model: modelId };
          } catch(e) {}
        }
        localStorage.setItem('wenju_agent_config', JSON.stringify(agentCfg));

        let clientCfg = {
          providerId: 'siliconflow',
          baseURL: 'https://api.siliconflow.cn/v1',
          apiKey: 'wenju-native-team',
          modelId: modelId,
          temperature: 0.7,
          maxTokens: 2048,
          stream: true
        };
        const savedClient = localStorage.getItem('wenju_model_client_config');
        if (savedClient) {
          try {
            clientCfg = { ...clientCfg, ...JSON.parse(savedClient), modelId: modelId };
          } catch(e) {}
        }
        localStorage.setItem('wenju_model_client_config', JSON.stringify(clientCfg));
      }
    } catch (e) {
      console.warn('[PromptInputDock] Failed to persist modelId:', e);
    }

    if (typeof document !== 'undefined') {
      const cfgModelSelect = document.getElementById('cfg-model-select');
      const cfgModel = document.getElementById('cfg-model');
      if (cfgModelSelect) {
        let matched = false;
        for (let opt of cfgModelSelect.options) {
          if (opt.value === modelId) {
            cfgModelSelect.value = modelId;
            matched = true;
            break;
          }
        }
        if (!matched) {
          cfgModelSelect.value = 'custom_input';
        }
      }
      if (cfgModel) {
        cfgModel.value = modelId;
      }
    }

    this.syncCurrentModelLabel();
    this.renderPopoverModels();
    if (this.popover) this.popover.classList.add('hidden');
    if (typeof window !== 'undefined' && typeof window.updateAgentModeUI === 'function') {
      window.updateAgentModeUI();
    }
  }

  syncCurrentModelLabel() {
    if (!this.modelText) return;
    const currentId = this.getCurrentModelId();
    const hit = this.getPresetModels().find(m => m.id === currentId);
    this.modelText.title = hit ? (hit.fullName || hit.name) + ' (' + hit.id + ')' : currentId;
    if (hit) {
      this.modelText.textContent = hit.name;
    } else {
      const short = currentId.split('/').pop();
      this.modelText.textContent = short;
    }
  }

  bindFSM() {
    if (!this.fsm) return;
    this.fsm.subscribe((state) => {
      const isBusy = (state === 'DISPATCHING' || state === 'STREAMING');
      if (this.btnSend) {
        if (isBusy) {
          this.btnSend.classList.add('is-busy');
          this.btnSend.title = '推理流生成中 (点击终止)';
          this.btnSend.innerHTML = `
            <span class="dock-square-stop"></span>
          `;
        } else {
          this.btnSend.classList.remove('is-busy');
          this.btnSend.title = '发送代数推导指令 (Enter)';
          this.btnSend.innerHTML = `
            <svg class="send-arrow-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <line x1="12" y1="19" x2="12" y2="5"></line>
              <polyline points="5 12 12 5 19 12"></polyline>
            </svg>
          `;
        }
      }
      if (this.btnClip) {
        this.btnClip.disabled = isBusy;
      }
    });
  }

  bindEvents() {
    // 1. 剪贴板图片直接粘贴 (Ctrl+V)
    if (this.textarea) {
      this.textarea.addEventListener('paste', (e) => this.handlePaste(e));
    }

    // 全局工作台范围内的图片粘贴守卫
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('paste', (e) => {
        if (this.textarea && document.activeElement !== this.textarea && this.container && this.container.offsetParent !== null) {
          const items = (e.clipboardData || e.originalEvent?.clipboardData)?.items;
          let hasImage = false;
          if (items) {
            for (const item of items) {
              if (item.type.indexOf('image') !== -1) {
                hasImage = true;
                break;
              }
            }
          }
          if (hasImage) {
            this.handlePaste(e);
          }
        }
      });
    }

    // 2. 文件选择按钮
    if (this.btnClip && this.fileInput) {
      this.btnClip.addEventListener('click', async () => {
        if (this.btnClip.disabled) return;
        try {
          const image=await Desktop.request('pickImage',{});
          if(image)this.addImagePreview(image,'所选图片',Math.floor((image.length-image.indexOf(',')-1)*0.75));
        } catch (error) {
          window.showToastNotification?.(error.message);
        }
      });
      this.fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
    }

    // 3. 点击模型选择胶囊，弹出/收起 ZCode 模型浮层菜单 (图2)
    if (this.modelSelector && this.popover) {
      this.modelSelector.addEventListener('click', (e) => {
        e.stopPropagation();
        this.renderPopoverModels();
        this.popover.classList.toggle('hidden');
      });
    }

    // 点击管理模型按钮，打开完整的 API Key 与 Provider 设置弹窗 (真实对接 api-settings-modal)
    if (this.btnManageModels) {
      this.btnManageModels.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.popover) this.popover.classList.add('hidden');
        if (typeof window.openApiModal === 'function') {
          window.openApiModal();
        } else {
          const modal = document.getElementById('api-settings-modal');
          if (modal) modal.classList.remove('hidden');
        }
      });
    }

    // 点击任意非浮层区域自动收起菜单
    document.addEventListener('click', (e) => {
      if (this.popover && !this.popover.classList.contains('hidden')) {
        if (!this.popover.contains(e.target) && !this.modelSelector.contains(e.target)) {
          this.popover.classList.add('hidden');
        }
      }
    });

    // 4. 键盘回车发送
    if (this.textarea) {
      this.textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !this.isComposing) {
          e.preventDefault();
          this.submit();
        }
      });

      // 5. 输入高度自适应与状态机通知
      this.textarea.addEventListener('input', () => {
        this.textarea.style.height = 'auto';
        const newHeight = Math.min(Math.max(this.textarea.scrollHeight, 36), 140);
        this.textarea.style.height = newHeight + 'px';

        if (this.fsm && window.StudioEvents) {
          this.fsm.transition(window.StudioEvents.INPUT_CHANGED, {
            text: this.textarea.value,
            attachments: this.attachments
          });
        }
      });
    }

    // 6. 点击发送 / 中止 (忙碌态切换为中止)
    if (this.btnSend) {
      this.btnSend.addEventListener('click', () => {
        const isBusy = (this.fsm && (this.fsm.getState() === 'DISPATCHING' || this.fsm.getState() === 'STREAMING')) 
          || this.btnSend.classList.contains('is-busy');
        if (isBusy) {
          this.abort();
        } else {
          this.submit();
        }
      });
    }
  }

  handlePaste(e) {
    const items = (e.clipboardData || e.originalEvent?.clipboardData)?.items;
    if (!items) return;

    for (const item of items) {
      if (item.type.indexOf('image') !== -1) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) this.addFileAttachment(file);
      }
    }
  }

  handleFileSelect(e) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (const file of files) {
      this.addFileAttachment(file);
    }
    this.fileInput.value = '';
  }

  addFileAttachment(file) {
    if (this.attachments.length >= 3) {
      console.warn('[PromptInputDock] 附件数量已达上限 (最多 3 张草图)');
      return;
    }

    const MAX_SIZE_BYTES = 4 * 1024 * 1024;
    if (file.size > MAX_SIZE_BYTES) {
      alert(`所选图像体积 (${(file.size / (1024 * 1024)).toFixed(1)}MB) 超过 4MB 上限，请截图压缩后重新上传。`);
      return;
    }

    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      this.addImagePreview(loadEvent.target.result,file.name || '粘贴草图.png',file.size);
    };
    reader.readAsDataURL(file);
  }

  addImagePreview(base64Url,name,size) {
      if(this.attachments.length>=3){window.showToastNotification?.('最多可添加三张图片');return;}
      const attachment = {
        id: 'att_' + Math.random().toString(36).substring(2, 9),
        name,
        size,
        dataUrl: base64Url
      };
      this.attachments.push(attachment);
      this.renderTray();
      if (typeof this.onAttachmentChange === 'function') {
        this.onAttachmentChange(this.attachments);
      }
      if (this.fsm && window.StudioEvents) {
        this.fsm.transition(window.StudioEvents.INPUT_CHANGED, {
          text: this.textarea.value,
          attachments: this.attachments
        });
      }
  }

  removeAttachment(id) {
    this.attachments = this.attachments.filter(a => a.id !== id);
    this.renderTray();
    if (typeof this.onAttachmentChange === 'function') {
      this.onAttachmentChange(this.attachments);
    }
    if (this.fsm && window.StudioEvents) {
      this.fsm.transition(window.StudioEvents.INPUT_CHANGED, {
        text: this.textarea.value,
        attachments: this.attachments
      });
    }
  }

  renderTray() {
    if (this.attachments.length === 0) {
      this.tray.classList.add('hidden');
      this.tray.innerHTML = '';
      return;
    }

    this.tray.classList.remove('hidden');
    this.tray.innerHTML = this.attachments.map(att => `
      <div class="attachment-capsule" data-id="${att.id}">
        <img class="capsule-thumb" src="${att.dataUrl}" alt="预览" />
        <span class="capsule-name">${this.escapeHTML(att.name)}</span>
        <button type="button" class="capsule-remove-btn" title="移除草图">✕</button>
      </div>
    `).join('');

    this.tray.querySelectorAll('.capsule-remove-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const capsule = e.target.closest('.attachment-capsule');
        const id = capsule.getAttribute('data-id');
        this.removeAttachment(id);
      });
    });
  }

  abort() {
    console.log('[PromptInputDock] 触发中止');
    if (typeof this.onAbort === 'function') {
      try {
        this.onAbort();
      } catch (err) {
        console.error('[PromptInputDock] onAbort callback error:', err);
      }
    }
    if (this.fsm) {
      const resetEvt = (typeof window !== 'undefined' && window.StudioEvents?.RESET) || 'RESET';
      this.fsm.transition(resetEvt);
    }
    // 刚性 UI 重置保底：确保点击中止瞬间按钮 100% 恢复发送箭头
    if (this.btnSend) {
      this.btnSend.classList.remove('is-busy');
      this.btnSend.title = '发送代数推导指令 (Enter)';
      this.btnSend.innerHTML = `
        <svg class="send-arrow-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="19" x2="12" y2="5"></line>
          <polyline points="5 12 12 5 19 12"></polyline>
        </svg>
      `;
    }
    if (this.btnClip) {
      this.btnClip.disabled = false;
    }
  }

  submit() {
    const text = (this.textarea.value || '').trim();
    const hasAttachments = this.attachments.length > 0;

    if (!text && !hasAttachments) return;

    // 状态机忙碌守卫：检查是否处于处理中
    if (this.fsm) {
      const currentState = this.fsm.getState();
      if (currentState === 'DISPATCHING' || currentState === 'STREAMING') {
        console.warn('[PromptInputDock] 阻断提交：系统处于 ' + currentState + ' 态');
        return;
      }
    }

    const payload = {
      text: text || (hasAttachments ? '请结合所附草图分析当前几何映射与零空间。' : ''),
      imageBase64: hasAttachments ? this.attachments[0].dataUrl : null,
      attachments: [...this.attachments]
    };

    // 清空输入与预览
    this.textarea.value = '';
    this.textarea.style.height = 'auto';
    this.attachments = [];
    this.renderTray();

    if (typeof this.onSubmit === 'function') {
      this.onSubmit(payload);
    }
  }

  setText(text) {
    if (this.textarea) {
      this.textarea.value = text;
      this.textarea.dispatchEvent(new Event('input'));
    }
  }

  escapeHTML(str) {
    return (str || '').replace(/[&<>'"]/g, 
      tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
    );
  }
}

if (typeof window !== 'undefined') {
  window.PromptInputDock = PromptInputDock;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PromptInputDock };
}
