/**
 * 问矩 · 线性代数真实认知状态追踪引擎 (CognitiveTracker)
 * 职责：
 * 1. 维护覆盖大学线性代数 12 个核心概念节点的单调拓扑认知状态 (mastered / learning / locked)
 * 2. 接收画板真实矩阵物理事件 (det=0, 核向量验证, 零因子反例) 并动态跃迁掌握度
 * 3. 记录物理证据链 (Evidence Chain) 并持久化至客户端 localStorage
 * 4. 彻底消除静态假 Mock 图谱，为前端认知图谱与助教 Agent 提供单一可信事实源 (Single Source of Truth)
 */

class CognitiveTracker {
  constructor(options = {}) {
    this.storageKey = options.storageKey || 'wenju_cognitive_profile_v2';
    this.listeners = [];

    // 12 个学科核心认知节点权威拓扑定义
    this.nodeDefinitions = [
      // 支柱一：基底与向量空间
      { id: 'basis', label: '基底向量与线性组合', tier: 1, prereqs: [] },
      { id: 'linear_indep', label: '线性相关性与空间维数', tier: 2, prereqs: ['basis'] },

      // 支柱二：仿射变换与行列式
      { id: 'transform', label: '空间仿射映射与矩阵表示', tier: 2, prereqs: ['basis'] },
      { id: 'composition', label: '矩阵复合与非对易李括号', tier: 3, prereqs: ['linear_indep', 'transform'] },
      { id: 'det', label: '行列式与有向面积测度', tier: 3, prereqs: ['transform'] },

      // 支柱三：子空间结构与方程组
      { id: 'nullspace', label: '奇异降维与空间核 Null(A)', tier: 4, prereqs: ['composition', 'det'] },
      { id: 'colspace', label: '列空间与秩-零度定理', tier: 4, prereqs: ['det', 'nullspace'] },
      { id: 'sys_linear_eq', label: '线性方程组解集与仿射流形', tier: 4, prereqs: ['colspace'] },

      // 支柱四：谱理论与奇异值分解
      { id: 'eigen', label: '特征系统与不变方向流形', tier: 5, prereqs: ['nullspace', 'colspace'] },
      { id: 'diagonal', label: '正交相似对角化', tier: 5, prereqs: ['eigen'] },
      { id: 'ortho', label: '正交投影与最小二乘', tier: 5, prereqs: ['basis'] },
      { id: 'svd', label: '奇异值分解 (SVD)', tier: 6, prereqs: ['diagonal', 'ortho'] }
    ];

    this.profile = this.loadProfile();
  }

  /**
   * 默认初始学生档案：基底与仿射变换已入门，开始探究行列式与核空间
   */
  getDefaultProfile() {
    return {
      version: 2,
      lastUpdated: Date.now(),
      mastered: ['basis', 'transform'],
      learning: ['det', 'nullspace'],
      evidenceChain: [
        {
          timestamp: Date.now() - 3600000,
          nodeId: 'basis',
          type: 'initial_mastery',
          detail: '掌握标准正交基底 e1=(1,0)^T, e2=(0,1)^T 线性表出空间'
        },
        {
          timestamp: Date.now() - 1800000,
          nodeId: 'transform',
          type: 'initial_mastery',
          detail: '掌握空间连续仿射变换与基向量映射对应关系'
        }
      ]
    };
  }

  loadProfile() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(this.storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.mastered)) {
            return parsed;
          }
        }
      }
    } catch (e) {
      console.warn('[CognitiveTracker] Failed to load local profile:', e);
    }
    return this.getDefaultProfile();
  }

  saveProfile() {
    this.profile.lastUpdated = Date.now();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.storageKey, JSON.stringify(this.profile));
      }
    } catch (e) {
      console.warn('[CognitiveTracker] Failed to save profile:', e);
    }
    this.emitChange();
  }

  /**
   * 订阅状态变更广播
   */
  onChange(fn) {
    if (typeof fn === 'function') {
      this.listeners.push(fn);
    }
    return () => {
      this.listeners = this.listeners.filter(l => l !== fn);
    };
  }

  emitChange() {
    const summary = this.getMasterySummary();
    const states = this.getNodeStates();
    for (const fn of this.listeners) {
      try {
        fn({ profile: this.profile, summary, states });
      } catch (err) {
        console.error('[CognitiveTracker] Listener error:', err);
      }
    }
  }

  /**
   * 获取所有 12 个节点的实时物理认知状态字典 (mastered / learning / locked)
   */
  getNodeStates() {
    const masteredSet = new Set(this.profile.mastered || []);
    const learningSet = new Set(this.profile.learning || []);
    const result = {};

    for (const node of this.nodeDefinitions) {
      if (masteredSet.has(node.id)) {
        result[node.id] = 'mastered';
      } else if (learningSet.has(node.id)) {
        result[node.id] = 'learning';
      } else {
        // 检查前置依赖项是否全部掌握
        const allPrereqsMet = node.prereqs.every(p => masteredSet.has(p));
        result[node.id] = allPrereqsMet ? 'learning' : 'locked';
      }
    }
    return result;
  }

  /**
   * 获取全局掌握度统计汇总指标
   */
  getMasterySummary() {
    const masteredCount = (this.profile.mastered || []).length;
    const totalNodes = this.nodeDefinitions.length;
    const percentage = Math.round((masteredCount / totalNodes) * 100);

    let stageLabel = '初窥门径';
    if (masteredCount >= 10) stageLabel = '融会贯通';
    else if (masteredCount >= 7) stageLabel = '深层洞悉';
    else if (masteredCount >= 4) stageLabel = '系统进阶';

    return {
      masteredCount,
      totalNodes,
      percentage,
      stageLabel,
      badgeText: `探究掌握度：${stageLabel} (${masteredCount}/${totalNodes} · ${percentage}%)`
    };
  }

  /**
   * 物理事件驱动掌握度跃迁：接收来自画板、代数推演、反例库或 Agent 探究的物理事件
   */
  recordPhysicalEvent(eventType, payload = {}) {
    let stateChanged = false;

    switch (eventType) {
      // 事件 1: 画板检测到奇异矩阵 (det = 0)
      case 'matrix_singular_detected': {
        if (!this.profile.mastered.includes('det')) {
          this.profile.mastered.push('det');
          this.recordEvidence('det', eventType, `学生在画板中将矩阵行列式调节为零 (|det| < 0.01)，亲眼见证了二维空间坍缩为一维直线的几何现象。`);
          stateChanged = true;
        }
        if (!this.profile.learning.includes('nullspace')) {
          this.profile.learning.push('nullspace');
          stateChanged = true;
        }
        break;
      }

      // 事件 2: 验证核空间基向量 (A * x = 0)
      case 'kernel_vector_verified': {
        if (!this.profile.mastered.includes('nullspace')) {
          this.profile.mastered.push('nullspace');
          this.profile.learning = this.profile.learning.filter(id => id !== 'nullspace');
          this.recordEvidence('nullspace', eventType, `学生通过代数工具验证了非零核向量 x=[${payload.x || '1'}, ${payload.y || '-2'}] 经映射后 Ax=0，彻底掌握了空间核的流形本质。`);
          stateChanged = true;
        }
        // 自动解锁并激活后继概念：列空间与秩-零度定理
        if (!this.profile.mastered.includes('colspace') && !this.profile.learning.includes('colspace')) {
          this.profile.learning.push('colspace');
          stateChanged = true;
        }
        break;
      }

      // 事件 3: 构造非零奇异矩阵零因子反例 (A * B = O)
      case 'counterexample_constructed': {
        if (!this.profile.mastered.includes('composition')) {
          this.profile.mastered.push('composition');
          this.profile.learning = this.profile.learning.filter(id => id !== 'composition');
          this.recordEvidence('composition', eventType, `构造了非零矩阵反例 A·B = O，破除了普通实数零因子思维陷阱，理解了列空间向核空间的完全正交映射。`);
          stateChanged = true;
        }
        break;
      }

      // 事件 4: 维数定理守恒律物理断言 (rank + nullity = 2)
      case 'rank_nullity_verified': {
        if (!this.profile.mastered.includes('colspace')) {
          this.profile.mastered.push('colspace');
          this.profile.learning = this.profile.learning.filter(id => id !== 'colspace');
          this.recordEvidence('colspace', eventType, `在画板中对秩与零度维数守恒律进行实测验证 (rank=${payload.rank}, nullity=${payload.nullity})。`);
          stateChanged = true;
        }
        if (!this.profile.learning.includes('sys_linear_eq')) {
          this.profile.learning.push('sys_linear_eq');
          stateChanged = true;
        }
        break;
      }

      // 事件 5: 向 Agent 发起特定概念推导追问
      case 'agent_concept_explored': {
        const nodeId = payload.nodeId;
        if (nodeId && this.nodeDefinitions.some(n => n.id === nodeId)) {
          if (!this.profile.mastered.includes(nodeId) && !this.profile.learning.includes(nodeId)) {
            this.profile.learning.push(nodeId);
            this.recordEvidence(nodeId, eventType, `学生向助教深度探究概念【${payload.label || nodeId}】。`);
            stateChanged = true;
          }
        }
        break;
      }

      // 事件 6: 手动标记某节点已掌握 (用于教学评估与快速验证)
      case 'manual_node_mastered': {
        const nodeId = payload.nodeId;
        if (nodeId && !this.profile.mastered.includes(nodeId)) {
          this.profile.mastered.push(nodeId);
          this.profile.learning = this.profile.learning.filter(id => id !== nodeId);
          this.recordEvidence(nodeId, eventType, payload.detail || `学生已完成对概念【${nodeId}】的自主探究与证伪测试。`);
          stateChanged = true;
        }
        break;
      }

      default:
        break;
    }

    if (stateChanged) {
      this.saveProfile();
    }
    return stateChanged;
  }

  recordEvidence(nodeId, type, detail) {
    if (!this.profile.evidenceChain) this.profile.evidenceChain = [];
    this.profile.evidenceChain.unshift({
      timestamp: Date.now(),
      nodeId,
      type,
      detail
    });
    // 保留最近 50 条物理证据
    if (this.profile.evidenceChain.length > 50) {
      this.profile.evidenceChain.pop();
    }
  }

  /**
   * 重置学习档案为初始状态 (用于重新探索或对比测试)
   */
  resetProfile() {
    this.profile = this.getDefaultProfile();
    this.saveProfile();
    return this.profile;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CognitiveTracker };
}
if (typeof window !== 'undefined') {
  window.CognitiveTracker = CognitiveTracker;
}
