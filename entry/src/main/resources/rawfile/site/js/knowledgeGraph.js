/**
 * 问矩 · 线性代数概念认知图谱引擎 (KnowledgeGraphDAG)
 * 职责：
 * 1. 维护覆盖大学线性代数四大支柱的 12 个学科核心节点与 16 条有向依赖边构成的严格 DAG
 * 2. 提供拓扑排序 (Kahn 算法) 与前置依赖单调性校验 (Zero Cycle)
 * 3. 彻底去 Mock：实时挂接 CognitiveTracker 状态机，根据学生画板物理实测动态演进掌握度
 * 4. 使用原生矢量 SVG 动态绘制贝塞尔连接线、雅致静光认知节点与动态掌握度徽标
 * 5. 解决 KaTeX 渲染问题，支持节点与几何工作台、助教 Agent 的全流程双向联动
 */

let CognitiveTrackerClass;
if (typeof require !== 'undefined') {
  try { CognitiveTrackerClass = require('./cognition/CognitiveTracker.js').CognitiveTracker; } catch(e){}
}
if (!CognitiveTrackerClass && typeof window !== 'undefined') {
  CognitiveTrackerClass = window.CognitiveTracker;
}

class KnowledgeGraphDAG {
  constructor(containerId, options = {}) {
    this.container = (typeof document !== 'undefined' && containerId) ? document.getElementById(containerId) : null;
    this.options = options;

    // 挂载真实认知追踪器 (Single Source of Truth)
    if (options.cognitiveTracker) {
      this.cognitiveTracker = options.cognitiveTracker;
    } else if (typeof window !== 'undefined' && window.cognitiveTracker) {
      this.cognitiveTracker = window.cognitiveTracker;
    } else if (CognitiveTrackerClass) {
      this.cognitiveTracker = new CognitiveTrackerClass();
    } else {
      this.cognitiveTracker = null;
    }

    // 四大支柱 12 个学科核心节点体系 (坐标优化防遮挡：SVG 1120x420)
    this.nodes = [
      // 支柱一：基底与向量空间 (Bases & Vector Spaces)
      {
        id: 'basis',
        label: '基底向量与线性组合',
        tier: 1,
        pillar: '基底与向量空间',
        x: 80,
        y: 200,
        formula: 'v = c_1 e_1 + c_2 e_2',
        summary: '空间网格的离散骨架，任意二维几何向量由基底唯一线性表出。',
        misconception: '以为换了基底空间向量本身也会改变，混淆坐标表示与客观几何实体。',
        preset: 'identity'
      },
      {
        id: 'linear_indep',
        label: '线性相关性与空间维数',
        tier: 2,
        pillar: '基底与向量空间',
        x: 230,
        y: 100,
        formula: 'c_1 v_1 + c_2 v_2 = 0 \\iff c_1 = c_2 = 0',
        summary: '向量共线即为线性相关并导致维度坍缩，极大线性无关组张成全空间。',
        misconception: '将零向量视作线性无关，忽视零向量与任意向量均线性相关。',
        preset: 'shear'
      },

      // 支柱二：仿射变换与行列式 (Affine Maps & Determinants)
      {
        id: 'transform',
        label: '空间仿射映射与矩阵表示',
        tier: 2,
        pillar: '仿射变换与行列式',
        x: 230,
        y: 300,
        formula: 'T(x) = A x, \\quad A = \\begin{pmatrix} T(e_1) & T(e_2) \\end{pmatrix}',
        summary: '保持原点固定与网格平行的线性连续空间变形，矩阵列向量即为基底像。',
        misconception: '死记矩阵数字表格，割裂矩阵与平面几何拉伸剪切的动力学联系。',
        preset: 'shear'
      },
      {
        id: 'composition',
        label: '矩阵复合与非对易李括号',
        tier: 3,
        pillar: '仿射变换与行列式',
        x: 410,
        y: 80,
        formula: '(AB)x = A(Bx), \\quad [A, B] = AB - BA \\neq O',
        summary: '连续空间几何操作的不可交换性，矩阵乘法在代数本质上是变换复合。',
        misconception: '直觉套用数乘交换律误以为 AB=BA，忽视旋转后剪切与先剪切后旋转的几何不对称。',
        preset: 'shear'
      },
      {
        id: 'det',
        label: '行列式与有向面积测度',
        tier: 3,
        pillar: '仿射变换与行列式',
        x: 410,
        y: 310,
        formula: '\\det(A) = ad - bc = \\lambda_1 \\lambda_2',
        summary: '二维单位正方形经仿射变换后的有向面积缩放因子，非零充要空间可逆。',
        misconception: '以为行列式具有加法线性性 det(A+B)=det(A)+det(B)，忽视其为多重交错张量。',
        preset: 'cubist'
      },

      // 支柱三：子空间结构与方程组 (Subspaces & Linear Systems)
      {
        id: 'nullspace',
        label: '奇异降维与空间核 Null(A)',
        tier: 4,
        pillar: '子空间结构与方程组',
        x: 590,
        y: 70,
        formula: 'A x = 0 \\iff x \\in \\operatorname{Null}(A)',
        summary: '当行列式归零时全平面坍缩至一条直线，所有被压缩至原点的向量集合构成空间核。',
        misconception: '以为零乘积 A·B=O 必有 A=O 或 B=O，忽视奇异矩阵零空间的充要正交映射。',
        preset: 'singular'
      },
      {
        id: 'colspace',
        label: '列空间与秩-零度定理',
        tier: 4,
        pillar: '子空间结构与方程组',
        x: 590,
        y: 190,
        formula: '\\operatorname{rank}(A) + \\operatorname{nullity}(A) = 2',
        summary: '变换后所有输出构成的像空间，维数守恒基石定理。',
        misconception: '混淆矩阵的行空间与列空间几何方向，误以为奇异矩阵像空间为零维。',
        preset: 'singular'
      },
      {
        id: 'sys_linear_eq',
        label: '线性方程组解集与仿射流形',
        tier: 4,
        pillar: '子空间结构与方程组',
        x: 590,
        y: 320,
        formula: 'A x = b \\iff x = x_p + x_h, \\quad x_h \\in \\operatorname{Null}(A)',
        summary: '非齐次方程组解集为核空间沿特解 x_p 的几何仿射平移，流形几何图景。',
        misconception: '死记高斯消元初等行变换，无法将解集几何化为一条穿过特解并平行于核的直线。',
        preset: 'singular'
      },

      // 支柱四：谱理论与奇异值分解 (Spectral Theory & SVD)
      {
        id: 'eigen',
        label: '特征系统与不变方向流形',
        tier: 5,
        pillar: '谱理论与奇异值分解',
        x: 780,
        y: 80,
        formula: 'A v = \\lambda v \\iff (A - \\lambda I)v = 0',
        summary: '在几何变换下仅发生长度纯拉伸而不改变方向的不变主轴向量。',
        misconception: '以为所有矩阵都有实特征向量，忽视纯旋转变换将特征值推入复共轭域。',
        preset: 'shear'
      },
      {
        id: 'diagonal',
        label: '正交相似对角化',
        tier: 5,
        pillar: '谱理论与奇异值分解',
        x: 780,
        y: 190,
        formula: 'A = P D P^{-1}, \\quad D = \\operatorname{diag}(\\lambda_1, \\lambda_2)',
        summary: '旋转基底至特征主轴，将耦合仿射变换解耦为两个独立对角轴向拉伸。',
        misconception: '以为任意实对称矩阵与非对称矩阵均可对角化，混淆亏损矩阵与可对角化充要条件。',
        preset: 'identity'
      },
      {
        id: 'ortho',
        label: '正交投影与最小二乘',
        tier: 5,
        pillar: '谱理论与奇异值分解',
        x: 780,
        y: 310,
        formula: 'P = A(A^T A)^{-1}A^T, \\quad P^2 = P = P^T',
        summary: '几何投影算子与 Gram-Schmidt 正交化，将任意高维向量垂直到列空间。',
        misconception: '误将非正交投影当作正交投影，忽略投影算子的对称幂等几何性质。',
        preset: 'cubist'
      },
      {
        id: 'svd',
        label: '奇异值分解 (SVD)',
        tier: 6,
        pillar: '谱理论与奇异值分解',
        x: 970,
        y: 190,
        formula: 'A = U \\Sigma V^T, \\quad \\sigma_i = \\sqrt{\\lambda_i(A^T A)}',
        summary: '旋转-拉伸-旋转三阶段几何分解，正交主轴与奇异值空间几何最佳低秩逼近。',
        misconception: '混淆特征值与奇异值，将 SVD 局限在方阵而忽视其对任意非齐次长方矩阵的普适性。',
        preset: 'cubist'
      }
    ];

    // 16 条有向单调依赖边构成的严格 DAG
    this.edges = [
      { from: 'basis', to: 'linear_indep' },
      { from: 'basis', to: 'transform' },
      { from: 'linear_indep', to: 'composition' },
      { from: 'transform', to: 'composition' },
      { from: 'transform', to: 'det' },
      { from: 'composition', to: 'nullspace' },
      { from: 'det', to: 'nullspace' },
      { from: 'det', to: 'colspace' },
      { from: 'nullspace', to: 'colspace' },
      { from: 'colspace', to: 'sys_linear_eq' },
      { from: 'nullspace', to: 'eigen' },
      { from: 'colspace', to: 'eigen' },
      { from: 'eigen', to: 'diagonal' },
      { from: 'basis', to: 'ortho' },
      { from: 'diagonal', to: 'svd' },
      { from: 'ortho', to: 'svd' }
    ];

    this.selectedNodeId = 'nullspace';

    // 监听真实认知状态机变更
    if (this.cognitiveTracker) {
      this.cognitiveTracker.onChange(() => {
        this.syncNodeStates();
        this.updateMasteryBadge();
        if (this.container) {
          this.refreshNodeDOMStatus();
          this.renderDrawer();
        }
      });
    }

    this.syncNodeStates();

    if (this.container) {
      this.render();
      this.updateMasteryBadge();
    }
  }

  /**
   * 动态同步真实掌握度状态（告别写死 status）
   */
  syncNodeStates() {
    if (this.cognitiveTracker) {
      const liveStates = this.cognitiveTracker.getNodeStates();
      for (const n of this.nodes) {
        n.status = liveStates[n.id] || 'locked';
      }
    } else {
      // 降级兜底
      for (const n of this.nodes) {
        if (!n.status) n.status = n.tier <= 2 ? 'mastered' : (n.tier <= 4 ? 'learning' : 'locked');
      }
    }
  }

  /**
   * 更新宿主顶栏掌握度徽章
   */
  updateMasteryBadge() {
    if (typeof document === 'undefined') return;
    const badge = document.getElementById('graph-mastery-badge');
    if (!badge) return;

    if (this.cognitiveTracker) {
      const summary = this.cognitiveTracker.getMasterySummary();
      badge.textContent = summary.badgeText;
      badge.className = `subpage-badge ${summary.masteredCount >= 4 ? 'success' : 'warning'}`;
    }
  }

  /**
   * 拓扑排序校验 (Kahn 算法)，严格断言 DAG 无环
   */
  getTopologicalOrder() {
    const inDegree = new Map();
    const adj = new Map();

    this.nodes.forEach(n => {
      inDegree.set(n.id, 0);
      adj.set(n.id, []);
    });

    this.edges.forEach(e => {
      inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
      adj.get(e.from).push(e.to);
    });

    const queue = [];
    inDegree.forEach((deg, id) => {
      if (deg === 0) queue.push(id);
    });

    const order = [];
    while (queue.length > 0) {
      const u = queue.shift();
      order.push(u);
      adj.get(u).forEach(v => {
        const d = inDegree.get(v) - 1;
        inDegree.set(v, d);
        if (d === 0) queue.push(v);
      });
    }

    if (order.length !== this.nodes.length) {
      throw new Error(`[KnowledgeGraphDAG] 发现图谱循环依赖，已排序 ${order.length}/${this.nodes.length} 节点，DAG 不成立！`);
    }
    return order;
  }

  render() {
    if (!this.container) return;

    this.container.innerHTML = `
      <div class="dag-viewport-wrap">
        <div class="dag-svg-canvas-box">
          <svg class="dag-svg" viewBox="0 0 1100 420" preserveAspectRatio="xMidYMid meet">
            <defs>
              <linearGradient id="edgeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/>
                <stop offset="100%" stop-color="#818cf8" stop-opacity="0.75"/>
              </linearGradient>
              <marker id="arrow" viewBox="0 0 10 10" refX="25" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 2 L 7 5 L 0 8 z" fill="#6366f1" opacity="0.8" />
              </marker>
            </defs>
            <g class="dag-edges-layer"></g>
            <g class="dag-nodes-layer"></g>
          </svg>
        </div>

        <div class="dag-node-drawer" id="dag-detail-drawer">
          <!-- 动态渲染选中节点详情 -->
        </div>
      </div>
    `;

    const svgEdges = this.container.querySelector('.dag-edges-layer');
    const svgNodes = this.container.querySelector('.dag-nodes-layer');

    // 1. 绘制贝塞尔曲线连线
    this.edges.forEach(e => {
      const fromNode = this.nodes.find(n => n.id === e.from);
      const toNode = this.nodes.find(n => n.id === e.to);
      if (!fromNode || !toNode) return;

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const dx = (toNode.x - fromNode.x) * 0.5;
      const d = `M ${fromNode.x} ${fromNode.y} C ${fromNode.x + dx} ${fromNode.y}, ${toNode.x - dx} ${toNode.y}, ${toNode.x} ${toNode.y}`;
      path.setAttribute('d', d);
      path.setAttribute('class', `dag-edge edge-${e.from}-${e.to}`);
      path.setAttribute('marker-end', 'url(#arrow)');
      svgEdges.appendChild(path);
    });

    // 2. 绘制 12 个节点
    this.nodes.forEach(n => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', `dag-node-group status-${n.status} ${this.selectedNodeId === n.id ? 'is-selected' : ''}`);
      g.setAttribute('transform', `translate(${n.x}, ${n.y})`);
      g.setAttribute('data-node-id', n.id);

      // 外光环背景圆
      const halo = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      halo.setAttribute('r', '24');
      halo.setAttribute('class', 'dag-node-halo');

      // 主圆球
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('r', '19');
      circle.setAttribute('class', 'dag-node-circle');

      // 状态图标
      const statusIcon = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      statusIcon.setAttribute('class', 'dag-node-icon');
      statusIcon.setAttribute('text-anchor', 'middle');
      statusIcon.setAttribute('dy', '5');
      statusIcon.textContent = n.status === 'mastered' ? '✓' : (n.status === 'learning' ? '✦' : '🔒');

      // 节点文字 (带 SVG 描边背景以防贝塞尔曲线穿字)
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('class', 'dag-node-label');
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('y', '36');
      text.textContent = n.label;

      g.appendChild(halo);
      g.appendChild(circle);
      g.appendChild(statusIcon);
      g.appendChild(text);

      g.addEventListener('click', () => {
        this.selectNode(n.id);
      });

      svgNodes.appendChild(g);
    });

    this.renderDrawer();
  }

  /**
   * 刷新节点在 DOM 中的状态 class，无需重构整棵 DOM 树
   */
  refreshNodeDOMStatus() {
    if (!this.container) return;
    this.nodes.forEach(n => {
      const g = this.container.querySelector(`.dag-node-group[data-node-id="${n.id}"]`);
      if (g) {
        g.className.baseVal = `dag-node-group status-${n.status} ${this.selectedNodeId === n.id ? 'is-selected' : ''}`;
        const icon = g.querySelector('.dag-node-icon');
        if (icon) {
          icon.textContent = n.status === 'mastered' ? '✓' : (n.status === 'learning' ? '✦' : '🔒');
        }
      }
    });
  }

  selectNode(id) {
    this.selectedNodeId = id;
    const allGroups = this.container.querySelectorAll('.dag-node-group');
    allGroups.forEach(g => {
      if (g.getAttribute('data-node-id') === id) {
        g.classList.add('is-selected');
      } else {
        g.classList.remove('is-selected');
      }
    });
    this.renderDrawer();
  }

  renderDrawer() {
    const drawer = this.container?.querySelector('#dag-detail-drawer');
    if (!drawer) return;

    const node = this.nodes.find(n => n.id === this.selectedNodeId) || this.nodes[5];
    const statusText = node.status === 'mastered' ? '已实测掌握' : (node.status === 'learning' ? '当前探究中' : '进阶未解锁');
    const statusClass = node.status === 'mastered' ? 'success' : (node.status === 'learning' ? 'warning' : 'locked');

    // 查找前置依赖与后继节点
    const prereqs = this.edges.filter(e => e.to === node.id).map(e => this.nodes.find(n => n.id === e.from)?.label).filter(Boolean);
    const successors = this.edges.filter(e => e.from === node.id).map(e => this.nodes.find(n => n.id === e.to)?.label).filter(Boolean);

    drawer.innerHTML = `
      <div class="dag-drawer-header">
        <div class="dag-drawer-badge-row">
          <span class="dag-drawer-badge ${statusClass}">${statusText}</span>
          <span class="dag-drawer-pillar-tag">${node.pillar}</span>
        </div>
        <h3 class="dag-drawer-title">${node.label}</h3>
      </div>
      <div class="dag-drawer-body">
        <div class="dag-drawer-formula-wrap">
          <div class="dag-formula-latex">$$${node.formula}$$</div>
        </div>

        <div class="dag-drawer-desc-block">
          <div class="dag-drawer-label">代数几何本质</div>
          <p class="dag-drawer-summary">${node.summary}</p>
        </div>

        <div class="dag-drawer-desc-block dag-misconception-block">
          <div class="dag-drawer-label">经典认知陷阱</div>
          <p class="dag-drawer-misconception">${node.misconception || '暂无认知陷阱'}</p>
        </div>

        <div class="dag-drawer-section">
          <div class="dag-drawer-label">前置认知前驱</div>
          <div class="dag-drawer-tags-wrap">
            ${prereqs.length > 0 ? prereqs.map(p => `<span class="dag-drawer-tag">${p}</span>`).join('') : '<span class="dag-drawer-tag-none">公理基底与起步</span>'}
          </div>
        </div>

        <div class="dag-drawer-section">
          <div class="dag-drawer-label">引申后续进阶</div>
          <div class="dag-drawer-tags-wrap">
            ${successors.length > 0 ? successors.map(s => `<span class="dag-drawer-tag advance">${s}</span>`).join('') : '<span class="dag-drawer-tag-none">终极宏观分解</span>'}
          </div>
        </div>

        <div class="dag-drawer-actions-row">
          <button class="dag-btn-launch" id="btn-dag-launch-studio" data-preset="${node.preset}">
            调入画板验证此节点 →
          </button>
          <button class="dag-btn-ask-agent" id="btn-dag-ask-agent" data-node-id="${node.id}">
            向助教提问此概念 ✦
          </button>
        </div>

        <!-- 真实状态机确权操作区 (反 Mock 物理确权) -->
        <div class="dag-tracker-controls-row">
          <button class="dag-btn-mark-master" id="btn-dag-mark-master">
            ${node.status === 'mastered' ? '✓ 物理已掌握 (重新评估)' : '★ 标记物理掌握此概念'}
          </button>
          <button class="dag-btn-reset-profile" id="btn-dag-reset-profile" title="清空并重置学生学习档案">
            重置进度
          </button>
        </div>
      </div>
    `;

    // KaTeX 矢量排版
    if (typeof window !== 'undefined' && window.KaTeXRenderer && typeof window.KaTeXRenderer.renderElement === 'function') {
      window.KaTeXRenderer.renderElement(drawer);
    }

    // 绑定调入画板
    const launchBtn = drawer.querySelector('#btn-dag-launch-studio');
    if (launchBtn) {
      launchBtn.addEventListener('click', () => {
        if (typeof this.options.onLaunchStudio === 'function') {
          this.options.onLaunchStudio(node.preset, node);
        }
      });
    }

    // 绑定向助教提问
    const askBtn = drawer.querySelector('#btn-dag-ask-agent');
    if (askBtn) {
      askBtn.addEventListener('click', () => {
        if (this.cognitiveTracker) {
          this.cognitiveTracker.recordPhysicalEvent('agent_concept_explored', { nodeId: node.id, label: node.label });
        }
        if (typeof this.options.onAskAgent === 'function') {
          this.options.onAskAgent(node);
        }
      });
    }

    // 绑定物理掌握确权
    const markBtn = drawer.querySelector('#btn-dag-mark-master');
    if (markBtn) {
      markBtn.addEventListener('click', () => {
        if (this.cognitiveTracker) {
          this.cognitiveTracker.recordPhysicalEvent('manual_node_mastered', { nodeId: node.id });
        }
      });
    }

    // 绑定重置学习档案
    const resetBtn = drawer.querySelector('#btn-dag-reset-profile');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (confirm('确认重置当前认知图谱档案为初始起点吗？')) {
          if (this.cognitiveTracker) {
            this.cognitiveTracker.resetProfile();
          }
        }
      });
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { KnowledgeGraphDAG };
}
if (typeof window !== 'undefined') {
  window.KnowledgeGraphDAG = KnowledgeGraphDAG;
}
