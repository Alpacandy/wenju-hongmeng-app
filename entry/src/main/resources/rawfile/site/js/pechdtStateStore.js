/**
 * M1 刀③：PECHDT 单一状态源（徽章只读此 store，禁止用 rank 冒充）
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.PechdtStateStore = factory().PechdtStateStore;
    root.pechdtStateStore = factory().getSharedStore();
  }
})(typeof window !== 'undefined' ? window : global, function () {
  const STAGE_LABELS = {
    IDLE: '○ IDLE · 未进入脚手架',
    UNKNOWN: '? UNKNOWN · 状态未知',
    PERCEIVE: '✦ PERCEIVE · 概念感知',
    ENGAGE: '◆ ENGAGE · 空间映射',
    CHALLENGE: '⚡ CHALLENGE · 认知挑战',
    CONFLICT: '⚡ CONFLICT · 认知冲突',
    DECONSTRUCT: '▣ DECONSTRUCT · 结构拆解'
  };

  class PechdtStateStore {
    constructor() {
      this.state = {
        stage: 'IDLE',
        antiSpoilerTriggered: false,
        updatedAt: null,
        source: 'init'
      };
      this.listeners = new Set();
    }

    getState() {
      return Object.assign({}, this.state);
    }

    getStageLabel(stage) {
      return STAGE_LABELS[stage] || STAGE_LABELS.UNKNOWN;
    }

    setStage(stage, meta) {
      const next = stage || 'UNKNOWN';
      this.state = {
        stage: next,
        antiSpoilerTriggered: !!(meta && meta.antiSpoilerTriggered),
        updatedAt: Date.now(),
        source: (meta && meta.source) || 'scaffold'
      };
      this.notify();
      this.syncBadgeDom();
      return this.getState();
    }

    subscribe(fn) {
      if (typeof fn === 'function') {
        this.listeners.add(fn);
        fn(this.getState());
      }
      return () => this.listeners.delete(fn);
    }

    notify() {
      const snap = this.getState();
      for (const fn of this.listeners) {
        try { fn(snap); } catch (e) {}
      }
    }

    syncBadgeDom() {
      if (typeof document === 'undefined') return;
      const el = document.getElementById('pechdt-stage-badge');
      if (!el) return;
      const label = this.getStageLabel(this.state.stage);
      el.textContent = this.state.antiSpoilerTriggered ? ('🛡 ' + label) : label;
      el.className = 'pechdt-badge-chip' + (this.state.stage === 'CHALLENGE' || this.state.stage === 'CONFLICT' ? ' challenge' : '');
      el.dataset.pechdtStage = this.state.stage;
      el.dataset.pechdtSource = this.state.source;
    }
  }

  let shared = null;
  function getSharedStore() {
    if (!shared) shared = new PechdtStateStore();
    if (typeof window !== 'undefined') window.pechdtStateStore = shared;
    return shared;
  }

  return { PechdtStateStore, getSharedStore, STAGE_LABELS };
});
