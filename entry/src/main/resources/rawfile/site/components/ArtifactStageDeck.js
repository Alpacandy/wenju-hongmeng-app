/**
 * 问矩 · Claude 级 Artifact 舞台控制中心 (ArtifactStageDeck)
 * 深度对标 Claude Artifacts 与 DeepSeek Harness 架构
 * 核心特性：
 * 1. 多视窗模式机 (MODE_CANVAS | MODE_ARTIFACT | MODE_OVERLAY)
 * 2. 空间坐标画板与视觉生成物展台物理解耦，彻底根除基向量轴网遮挡人物面部与画心
 * 3. 操控式交互面板 (一键恢复原画板、基底向量显隐、叠图透明度调控、导出与全屏预览)
 */

class ArtifactStageDeck {
  constructor({ container, canvasViewport, visualizer = null } = {}) {
    this.container = typeof container === 'string' ? document.getElementById(container) : container;
    this.canvasViewport = typeof canvasViewport === 'string' ? document.getElementById(canvasViewport) : canvasViewport;
    this.visualizer = visualizer || (typeof window !== 'undefined' ? window.workspaceVisualizer : null);

    this.currentMode = 'canvas'; // 'canvas' | 'artifact' | 'overlay'
    this.currentArtifact = null; // { type: 'image', url: '', title: '', prompt: '' }
    this.overlayOpacity = 0.65;
    this.showBasisInOverlay = true;

    this.deckHeader = null;
    this.artifactViewport = null;

    this.initDOM();
  }

  getVisualizer() {
    if (this.visualizer) return this.visualizer;
    if (typeof window !== 'undefined' && window.workspaceVisualizer) {
      this.visualizer = window.workspaceVisualizer;
    }
    return this.visualizer;
  }

  initDOM() {
    if (!this.container) return;

    // 1. 查找现有的 canvas-viewport 作为基底
    if (!this.canvasViewport) {
      this.canvasViewport = this.container.querySelector('.canvas-viewport');
    }

    // 2. 构建顶层玻璃拟态操控坞 (Top Control Bar)
    this.deckHeader = document.createElement('div');
    this.deckHeader.className = 'artifact-stage-control-deck';
    this.deckHeader.innerHTML = `
      <div class="deck-tabs-group">
        <button type="button" class="deck-tab active" data-mode="canvas" title="切换至纯净 2D/3D 空间数学画板">
          <span class="deck-tab-icon">📐</span>
          <span>空间坐标画板</span>
        </button>
        <button type="button" class="deck-tab" data-mode="artifact" id="btn-tab-artifact" title="切换至独立生成的视觉画幅展台 (零网格干扰)">
          <span class="deck-tab-icon">🖼️</span>
          <span>视觉画幅 Artifact</span>
          <span class="deck-tab-badge hidden" id="deck-artifact-badge">0</span>
        </button>
        <button type="button" class="deck-tab" data-mode="overlay" id="btn-tab-overlay" title="将生成画幅作为底图叠加至空间坐标系进行几何变换探究">
          <span class="deck-tab-icon">🔀</span>
          <span>几何叠图对齐</span>
        </button>
      </div>

      <div class="deck-actions-group" id="deck-actions-group">
        <!-- 默认常驻：一键恢复原画板 -->
        <button type="button" class="btn-deck-action btn-restore" id="btn-stage-restore-canvas" title="清除所有附加图元与叠图，恢复为原始欧氏几何画板">
          <span class="action-icon">↺</span>
          <span>恢复原画板</span>
        </button>

        <!-- 叠图模式专属控件 (动态按需显示) -->
        <div class="deck-overlay-controls hidden" id="deck-overlay-controls">
          <button type="button" class="btn-deck-action" id="btn-toggle-stage-basis" title="隐藏或显示坐标系 e1/e2 基向量">
            <span class="action-icon">👁</span>
            <span id="label-toggle-basis">隐藏基底</span>
          </button>
          <div class="deck-slider-wrap" title="调控叠图与底板透明度">
            <span class="slider-label">透明度</span>
            <input type="range" id="stage-opacity-slider" min="10" max="100" value="65" class="deck-range-slider" />
            <span class="slider-val" id="stage-opacity-val">65%</span>
          </div>
        </div>

        <!-- 独立展台模式专属控件 -->
        <div class="deck-artifact-controls hidden" id="deck-artifact-controls">
          <button type="button" class="btn-deck-action" id="btn-stage-switch-overlay" title="以底图形式投射到空间坐标系">
            <span class="action-icon">🔀</span>
            <span>投射并开启叠图</span>
          </button>
          <button type="button" class="btn-deck-action" id="btn-stage-download" title="下载当前高清原图">
            <span class="action-icon">⬇</span>
            <span>导出图像</span>
          </button>
        </div>
      </div>
    `;

    // 插入在舞台容器最上方
    this.container.insertBefore(this.deckHeader, this.container.firstChild);

    // 3. 构建独立视觉展台视窗 (Stage Artifact Viewport)
    this.artifactViewport = document.createElement('div');
    this.artifactViewport.className = 'stage-artifact-viewport hidden';
    this.artifactViewport.id = 'stage-artifact-viewport';
    this.artifactViewport.innerHTML = `
      <div class="artifact-empty-placeholder" id="artifact-empty-state">
        <div class="placeholder-icon">🖼️</div>
        <div class="placeholder-title">当前尚无生成的视觉成果 Artifact</div>
        <div class="placeholder-desc">在右侧向助教发送生图提示词，或点击对话流中图片的“投射至画板”，即可在此处独立高保真检视。</div>
      </div>

      <div class="artifact-display-container hidden" id="artifact-display-card">
        <div class="artifact-display-header">
          <div class="artifact-info-left">
            <span class="artifact-type-chip">✦ VISUAL ARTIFACT</span>
            <span class="artifact-title-text" id="stage-artifact-title">视觉概念生成图</span>
          </div>
          <span class="artifact-model-tag" id="stage-artifact-tag">1024×1024 · 纯净检视</span>
        </div>
        <div class="artifact-img-frame">
          <img id="stage-artifact-img" src="" alt="生成的视觉成果" class="stage-img-preview" />
        </div>
        <div class="artifact-display-footer">
          <div class="artifact-prompt-chip" id="stage-artifact-prompt-chip">提示词就绪</div>
          <div class="artifact-footer-actions">
            <button type="button" class="btn-deck-action primary" id="btn-card-overlay">🔀 几何叠图对齐</button>
            <button type="button" class="btn-deck-action" id="btn-card-restore">↺ 返回纯净坐标系</button>
          </div>
        </div>
      </div>
    `;

    // 挂载到容器中与 canvasViewport 并列
    this.container.appendChild(this.artifactViewport);

    // 4. 绑定全量事件
    this.bindEvents();
  }

  bindEvents() {
    if (!this.deckHeader) return;

    // 选项卡切换
    this.deckHeader.querySelectorAll('.deck-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const targetMode = tab.getAttribute('data-mode');
        this.setMode(targetMode);
      });
    });

    // 恢复原画板
    const btnRestore = this.deckHeader.querySelector('#btn-stage-restore-canvas');
    if (btnRestore) {
      btnRestore.addEventListener('click', () => {
        this.restoreCanvas();
      });
    }

    // 叠图透明度滑块
    const slider = this.deckHeader.querySelector('#stage-opacity-slider');
    const valText = this.deckHeader.querySelector('#stage-opacity-val');
    if (slider) {
      slider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (valText) valText.textContent = `${val}%`;
        this.setOverlayOpacity(val / 100);
      });
    }

    // 叠图模式下切换基底显隐
    const btnToggleBasis = this.deckHeader.querySelector('#btn-toggle-stage-basis');
    const labelToggleBasis = this.deckHeader.querySelector('#label-toggle-basis');
    if (btnToggleBasis) {
      btnToggleBasis.addEventListener('click', () => {
        this.showBasisInOverlay = !this.showBasisInOverlay;
        if (labelToggleBasis) {
          labelToggleBasis.textContent = this.showBasisInOverlay ? '隐藏基底' : '显示基底';
        }
        const viz = this.getVisualizer();
        if (viz) {
          viz.showBasisVectors = this.showBasisInOverlay;
          viz.render();
        }
      });
    }

    // 独立展台转叠图
    const btnSwitchOverlay = this.deckHeader.querySelector('#btn-stage-switch-overlay');
    if (btnSwitchOverlay) {
      btnSwitchOverlay.addEventListener('click', () => {
        this.setMode('overlay');
      });
    }

    // 独立展台下载
    const btnDownload = this.deckHeader.querySelector('#btn-stage-download');
    if (btnDownload) {
      btnDownload.addEventListener('click', () => {
        this.downloadCurrentArtifact();
      });
    }

    // 展台底部快捷动作
    const btnCardOverlay = this.artifactViewport.querySelector('#btn-card-overlay');
    if (btnCardOverlay) {
      btnCardOverlay.addEventListener('click', () => {
        this.setMode('overlay');
      });
    }
    const btnCardRestore = this.artifactViewport.querySelector('#btn-card-restore');
    if (btnCardRestore) {
      btnCardRestore.addEventListener('click', () => {
        this.restoreCanvas();
      });
    }
  }

  /**
   * 注册并装载 Artifact 数据对象
   * @param {Object} artifactData { type: 'image', url: string, title?: string, prompt?: string }
   * @param {Object} options { autoSwitch?: boolean, mode?: 'artifact' | 'overlay' }
   */
  loadArtifact(artifactData, options = {}) {
    if (!artifactData || !artifactData.url) return;

    this.currentArtifact = {
      type: artifactData.type || 'image',
      url: artifactData.url,
      title: artifactData.title || '视觉生成画幅',
      prompt: artifactData.prompt || artifactData.title || '视觉概念生成图'
    };

    // 1. 更新展台 DOM
    const emptyState = this.artifactViewport.querySelector('#artifact-empty-state');
    const displayCard = this.artifactViewport.querySelector('#artifact-display-card');
    const imgEl = this.artifactViewport.querySelector('#stage-artifact-img');
    const titleEl = this.artifactViewport.querySelector('#stage-artifact-title');
    const promptChip = this.artifactViewport.querySelector('#stage-artifact-prompt-chip');

    if (emptyState) emptyState.classList.add('hidden');
    if (displayCard) displayCard.classList.remove('hidden');
    if (imgEl) imgEl.src = this.currentArtifact.url;
    if (titleEl) titleEl.textContent = this.currentArtifact.title;
    if (promptChip) promptChip.textContent = `提示词: ${this.currentArtifact.prompt}`;

    // 2. 更新 Tab 徽标
    const badge = this.deckHeader.querySelector('#deck-artifact-badge');
    if (badge) {
      badge.textContent = '1';
      badge.classList.remove('hidden');
    }

    // 3. 将叠图图元注入 visualizer (预载入但不立刻破坏纯净画布，除非切换到 overlay)
    const viz = this.getVisualizer();
    if (viz && typeof viz.setCustomGraphics === 'function') {
      viz.setCustomGraphics([{
        type: 'image',
        centerX: 0,
        centerY: 0,
        width: 4.5,
        height: 4.5,
        url: this.currentArtifact.url,
        label: this.currentArtifact.title,
        opacity: this.overlayOpacity
      }], { clear: true });
    }

    // 4. 根据模式切换：默认进入高保真独立展台模式 (零干扰)
    const targetMode = options.mode || 'artifact';
    if (options.autoSwitch !== false) {
      this.setMode(targetMode);
    }
  }

  /**
   * 设置舞台视窗模式
   * @param {'canvas' | 'artifact' | 'overlay'} mode
   */
  setMode(mode) {
    if (mode !== 'canvas' && mode !== 'artifact' && mode !== 'overlay') return;
    this.currentMode = mode;

    // 1. 更新顶部 Tabs 状态
    this.deckHeader.querySelectorAll('.deck-tab').forEach(tab => {
      tab.classList.toggle('active', tab.getAttribute('data-mode') === mode);
    });

    // 2. 调度控件组显隐
    const overlayControls = this.deckHeader.querySelector('#deck-overlay-controls');
    const artifactControls = this.deckHeader.querySelector('#deck-artifact-controls');
    if (overlayControls) overlayControls.classList.toggle('hidden', mode !== 'overlay');
    if (artifactControls) artifactControls.classList.toggle('hidden', mode !== 'artifact');

    const viz = this.getVisualizer();

    // 3. 调度视窗物理呈现
    if (mode === 'canvas') {
      // 纯净坐标系画板
      if (this.canvasViewport) this.canvasViewport.classList.remove('hidden');
      if (this.artifactViewport) this.artifactViewport.classList.add('hidden');
      if (viz) {
        viz.showBasisVectors = true;
        // 在纯净画板下，临时隐藏叠图，确保零文字、零图元干扰
        this._toggleVizImageGraphic(false);
        viz.resize();
      }
    } else if (mode === 'artifact') {
      // 独立视觉展台 (Claude 风格)
      if (this.canvasViewport) this.canvasViewport.classList.add('hidden');
      if (this.artifactViewport) this.artifactViewport.classList.remove('hidden');
    } else if (mode === 'overlay') {
      // 几何叠图对齐模式
      if (this.canvasViewport) this.canvasViewport.classList.remove('hidden');
      if (this.artifactViewport) this.artifactViewport.classList.add('hidden');
      if (viz) {
        viz.showBasisVectors = this.showBasisInOverlay;
        this._toggleVizImageGraphic(true);
        viz.resize();
      }
    }
  }

  /**
   * 恢复原始欧氏空间画板 (一键彻底清理)
   */
  restoreCanvas() {
    const viz = this.getVisualizer();
    if (viz && typeof viz.clearCustomGraphics === 'function') {
      viz.clearCustomGraphics();
      viz.showBasisVectors = true;
      viz.render();
    }
    this.setMode('canvas');
    if (typeof window !== 'undefined' && typeof window.showToastNotification === 'function') {
      window.showToastNotification('已恢复原始空间坐标画板');
    }
  }

  /**
   * 调节叠图模式透明度
   */
  setOverlayOpacity(opacity) {
    this.overlayOpacity = opacity;
    const viz = this.getVisualizer();
    if (!viz || !viz.customGraphics) return;

    for (const g of viz.customGraphics) {
      if (g.type === 'image') {
        g.opacity = opacity;
      }
    }
    viz.render();
  }

  /**
   * 下载当前 Artifact
   */
  downloadCurrentArtifact() {
    if (!this.currentArtifact || !this.currentArtifact.url) return;
    Desktop.request('saveImage',{name:this.currentArtifact.title||'问矩插图',value:this.currentArtifact.url})
      .catch(error=>window.showToastNotification?.(error.message));
  }

  _toggleVizImageGraphic(visible) {
    const viz = this.getVisualizer();
    if (!viz || !viz.customGraphics) return;

    if (!visible) {
      if (viz.customGraphics.some(g => g.type === 'image')) {
        this._cachedImageGraphic = viz.customGraphics.find(g => g.type === 'image');
        viz.customGraphics = viz.customGraphics.filter(g => g.type !== 'image');
        viz.render();
      }
    } else {
      if (this._cachedImageGraphic && !viz.customGraphics.some(g => g.type === 'image')) {
        viz.customGraphics.push(this._cachedImageGraphic);
        viz.render();
      } else if (this.currentArtifact && !viz.customGraphics.some(g => g.type === 'image')) {
        viz.setCustomGraphics([{
          type: 'image',
          centerX: 0,
          centerY: 0,
          width: 4.5,
          height: 4.5,
          url: this.currentArtifact.url,
          label: this.currentArtifact.title,
          opacity: this.overlayOpacity
        }], { clear: false });
      }
    }
  }
}

if (typeof window !== 'undefined') {
  window.ArtifactStageDeck = ArtifactStageDeck;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ArtifactStageDeck };
}
