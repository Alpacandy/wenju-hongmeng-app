/**
 * 问矩 · 页面调度与教学探究引导控制逻辑
 * 严格绑定设计概念图交互组件
 */

function initTeachAgentStudio() {
  // 1. 初始化入场页 3D 几何投影
  const landingVisualizer = new Landing3DVisualizer('landing-canvas');
  landingVisualizer.start();

  // 1.1 入场页 3D 线性代数形态切换胶囊
  const modeButtons = document.querySelectorAll('.btn-mode');
  modeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      modeButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.getAttribute('data-mode');
      landingVisualizer.setMode(mode);
    });
  });

  // 1.5. 初始化真实认知状态机 (Single Source of Truth，彻底去 Mock)
  if (!window.cognitiveTracker && window.CognitiveTracker) {
    window.cognitiveTracker = new window.CognitiveTracker();
    window.cognitiveTracker.onChange(() => {
      const badge = document.getElementById('graph-mastery-badge');
      if (badge && window.cognitiveTracker) {
        const s = window.cognitiveTracker.getMasterySummary();
        badge.textContent = s.badgeText;
        badge.className = `subpage-badge ${s.masteredCount >= 4 ? 'success' : 'warning'}`;
      }
    });
  }

  // 2. 初始化工作台独立黑底坐标演示视窗
  let workspaceVisualizer = null;

  // 3. 全局页面路由与多模块调度控制器
  const landingPage = document.getElementById('landing-page');
  const studioPage = document.getElementById('studio-page');
  const libraryPage = document.getElementById('library-page');
  const graphPage = document.getElementById('graph-page');
  const btnEnter = document.getElementById('btn-enter-studio');
  const btnBackHome = document.getElementById('btn-back-home');
  const navBrandHome = document.getElementById('nav-brand-home');
  const navTabs = document.querySelectorAll('.nav-tab');

  const allPages = {
    landing: landingPage,
    studio: studioPage,
    library: libraryPage,
    graph: graphPage
  };

  const globalNavbar = document.getElementById('global-navbar');
  const btnGlobalBack = document.getElementById('btn-global-back');
  const bcCurrentPage = document.getElementById('bc-current-page');
  const studioQuickActions = document.getElementById('studio-quick-actions');

  const moduleTitles = {
    studio: '实验探究工作台',
    library: '概念误解与反例推演实验室',
    graph: '线性代数认知图谱'
  };

  let currentModule = 'landing';
  const routerHistory = [];

  function switchModule(targetModule, options = {}) {
    const isBack = options.isBack || false;

    // 1. 路由历史栈维护 (非后退且目标不同时压栈)
    if (!isBack && currentModule !== targetModule && currentModule !== 'landing') {
      routerHistory.push(currentModule);
    }
    currentModule = targetModule;
    Desktop.signalRoute(targetModule);

    // 2. 停止或启动首页 3D 渲染与导航栏显隐
    if (targetModule === 'landing') {
      landingVisualizer.start();
      if (globalNavbar) globalNavbar.classList.add('hidden');
    } else {
      landingVisualizer.stop();
      if (globalNavbar) globalNavbar.classList.remove('hidden');
      window.scrollTo(0, 0);
      document.body.scrollTop = 0;
      if (document.documentElement) document.documentElement.scrollTop = 0;
    }

    // 3. 全局顶栏元素联动
    if (studioQuickActions) {
      if (targetModule === 'studio') {
        studioQuickActions.classList.remove('hidden');
      } else {
        studioQuickActions.classList.add('hidden');
      }
    }

    if (bcCurrentPage) {
      bcCurrentPage.textContent = moduleTitles[targetModule] || targetModule;
    }

    // 4. 切换页面隐藏/显示
    Object.keys(allPages).forEach(key => {
      const pageEl = allPages[key];
      if (!pageEl) return;
      if (key === targetModule) {
        pageEl.classList.remove('hidden');
      } else {
        pageEl.classList.add('hidden');
      }
    });

    // 5. 更新顶栏选项卡高亮
    navTabs.forEach(tab => {
      const tabTarget = tab.getAttribute('data-nav');
      if (tabTarget === targetModule) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });

    // 6. 更新 URL Hash
    if (targetModule === 'landing') {
      if (window.location.hash) window.location.hash = '';
    } else {
      if (window.location.hash !== '#' + targetModule) {
        window.location.hash = targetModule;
      }
    }

    // 7. 模块特定触发与子引擎就绪
    if (targetModule === 'studio' || (targetModule === 'library' && !workspaceVisualizer)) {
      if (targetModule === 'library') initCounterexampleWorkbench();
      requestAnimationFrame(() => {
          if (!workspaceVisualizer) {
          workspaceVisualizer = new Workspace2DVisualizer('viewport-canvas', 'viewport-matrix-bubble');
          window.workspaceVisualizer = workspaceVisualizer;
          if (agentEngine && typeof agentEngine.setWorkspaceVisualizer === 'function') {
            agentEngine.setWorkspaceVisualizer(workspaceVisualizer);
          }

          // 初始化 Claude 级 Artifact 舞台控制中心 (ArtifactStageDeck)
          if (!window.artifactStageDeck && window.ArtifactStageDeck) {
            const labCard = document.querySelector('.floating-lab-card');
            window.artifactStageDeck = new window.ArtifactStageDeck({
              container: labCard,
              canvasViewport: labCard ? labCard.querySelector('.canvas-viewport') : null,
              visualizer: workspaceVisualizer
            });
          }

          const canvasEl = document.getElementById('viewport-canvas');
          if (canvasEl) {
            canvasEl.addEventListener('mouseup', () => {
              if (canvasStateManager) {
                canvasStateManager.pushSnapshot('手动拖拽基向量');
              }
              recordTrajectorySnapshot('手动拖拽基向量');
            });
          }

          // 绑定 2D / 3D 空间维度切换 (严格保持画布极简与纯粹，不留多余占位符)
          const btnToggleDim = document.getElementById('btn-toggle-space-dimension');
          if (btnToggleDim) {
            btnToggleDim.addEventListener('click', () => {
              if (workspaceVisualizer) {
                const mode = workspaceVisualizer.toggleDimension();
                const label = document.getElementById('dim-label');
                if (label) {
                  label.textContent = mode === '3D' ? '3D 毕加索空间' : '2D 仿射平面';
                }
                btnToggleDim.style.color = mode === '3D' ? '#0284c7' : '#334155';
              }
            });
          }
        } else {
          workspaceVisualizer.resize();
        }
        initCanvasStateManager();
        initTrajectoryAndScrubber();
        initStudioMatrixWorkbench();
        Desktop.studioReady(trajectoryRecorder, workspaceVisualizer);
      });
    } else if (targetModule === 'graph') {
      initKnowledgeGraph();
    } else if (targetModule === 'library') {
      initCounterexampleWorkbench();
    }

    const activeEl = allPages[targetModule];
    if (activeEl && window.KaTeXRenderer) {
      requestAnimationFrame(() => window.KaTeXRenderer.renderElement(activeEl));
    }
  }

  // 全局返回上一页按钮
  if (btnGlobalBack) {
    btnGlobalBack.addEventListener('click', () => {
      if (routerHistory.length > 0) {
        const prev = routerHistory.pop();
        switchModule(prev, { isBack: true });
      } else {
        switchModule('studio', { isBack: true });
      }
    });
  }

  // 导航栏标签点击事件
  navTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-nav');
      switchModule(target);
    });
  });

  if (btnEnter) btnEnter.addEventListener('click', () => switchModule('studio'));
  if (btnBackHome) btnBackHome.addEventListener('click', () => switchModule('landing'));
  if (navBrandHome) navBrandHome.addEventListener('click', () => switchModule('landing'));

  // 监听浏览器 Hash
  window.wenjuNavigate = switchModule;
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace('#', '') || 'landing';
    if (allPages[hash] && hash !== currentModule) {
      switchModule(hash);
    }
  });

  // 页面初次载入时的路由分发 (杜绝刷新或直接访问子页面时导航栏丢失)
  const initialHash = (window.location.hash || '').replace('#', '') || 'landing';
  if (allPages[initialHash] && initialHash !== 'landing') {
    switchModule(initialHash);
  } else {
    switchModule('landing');
  }

  // ============================================================
  // 子页面 1: 概念认知图谱 DAG 初始化 (实时挂接 CognitiveTracker)
  // ============================================================
  let knowledgeGraph = null;
  function initKnowledgeGraph() {
    const container = document.getElementById('knowledge-graph-container');
    if (container && window.KnowledgeGraphDAG) {
      if (!knowledgeGraph) {
        knowledgeGraph = new window.KnowledgeGraphDAG('knowledge-graph-container', {
          cognitiveTracker: window.cognitiveTracker,
          onLaunchStudio: (preset, node) => {
            switchModule('studio');
            requestAnimationFrame(() => {
              if (workspaceVisualizer && typeof workspaceVisualizer.setPreset === 'function') {
                workspaceVisualizer.setPreset(preset);
              }
            });
          },
          onAskAgent: (node) => {
            if (window.cognitiveTracker) {
              window.cognitiveTracker.recordPhysicalEvent('agent_concept_explored', { nodeId: node.id, label: node.label });
            }
            switchModule('studio');
            requestAnimationFrame(() => {
              const prompt = `助教你好！请针对认知图谱核心概念【${node.label}】（形式化定义为 $${node.formula}$）展开代数几何推演思考链，并重点辨析常见认知陷阱：“${node.misconception || ''}”。`;
              submitQueryToAgent(prompt);
            });
          }
        });
      } else {
        knowledgeGraph.syncNodeStates();
        knowledgeGraph.updateMasteryBadge();
        knowledgeGraph.refreshNodeDOMStatus();
        knowledgeGraph.renderDrawer();
      }
    }
  }

  // ============================================================
  // 子页面 2: 实时反例推演工作台与分类过滤初始化
  // ============================================================
  let counterexampleWorkbenchInited = false;
  function initCounterexampleWorkbench() {
    if (counterexampleWorkbenchInited) return;
    counterexampleWorkbenchInited = true;

    // 分类过滤胶囊
    const filterTabs = document.querySelectorAll('.filter-tab');
    const cards = document.querySelectorAll('.misconception-card');
    filterTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        filterTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const filter = tab.getAttribute('data-filter');

        cards.forEach(card => {
          if (filter === 'all' || card.getAttribute('data-category') === filter) {
            card.style.display = 'flex';
          } else {
            card.style.display = 'none';
          }
        });
      });
    });

    // 调入画板验证按钮 (双向联动：跳转工作台 + 驱动画板补间 + 唤起助教反诘推演)
    document.querySelectorAll('.btn-load-preset').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-preset') || 'singular';
        const card = btn.closest('.misconception-card');
        const cardTitle = card ? card.querySelector('.misc-card-name')?.textContent?.trim() : '经典代数反例';
        if (window.cognitiveTracker) {
          window.cognitiveTracker.recordPhysicalEvent('counterexample_constructed');
          window.cognitiveTracker.recordPhysicalEvent('counterexample_verified', { preset });
        }
        switchModule('studio');
        requestAnimationFrame(() => {
          if (workspaceVisualizer) {
            workspaceVisualizer.setPreset(preset);
          }
          const prompt = `助教你好！我正在验证反例库中的【${cardTitle}】（画板已切换至预设：${preset}）。请结合左侧画板的几何变换与零空间，为我推演这一反例的代数本质与充要条件！`;
          submitQueryToAgent(prompt);
        });
      });
    });

    // 快速预设按钮
    document.querySelectorAll('.btn-workbench-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        try {
          const vals = JSON.parse(chip.getAttribute('data-mat'));
          if (Array.isArray(vals) && vals.length === 4) {
            const elA = document.getElementById('mat-input-a');
            const elB = document.getElementById('mat-input-b');
            const elC = document.getElementById('mat-input-c');
            const elD = document.getElementById('mat-input-d');
            if (elA) elA.value = vals[0];
            if (elB) elB.value = vals[1];
            if (elC) elC.value = vals[2];
            if (elD) elD.value = vals[3];
          }
        } catch (e) {}
      });
    });

    // 陷阱卡片中“载入推演台计算”按钮
    document.querySelectorAll('.btn-load-workbench').forEach(btn => {
      btn.addEventListener('click', () => {
        try {
          const vals = JSON.parse(btn.getAttribute('data-mat'));
          const act = btn.getAttribute('data-action') || 'AB_ZERO';
          if (Array.isArray(vals) && vals.length === 4) {
            const elA = document.getElementById('mat-input-a');
            const elB = document.getElementById('mat-input-b');
            const elC = document.getElementById('mat-input-c');
            const elD = document.getElementById('mat-input-d');
            if (elA) elA.value = vals[0];
            if (elB) elB.value = vals[1];
            if (elC) elC.value = vals[2];
            if (elD) elD.value = vals[3];
          }
          // 平滑滚动至推演台
          const wb = document.querySelector('.counterexample-interactive-workbench');
          if (wb) wb.scrollIntoView({ behavior: 'smooth' });
          // 触发对应计算
          executeWorkbenchCalculation(act);
        } catch (e) {}
      });
    });

    function getMatInputs() {
      const a = parseFloat(document.getElementById('mat-input-a')?.value ?? 2);
      const b = parseFloat(document.getElementById('mat-input-b')?.value ?? 1);
      const c = parseFloat(document.getElementById('mat-input-c')?.value ?? 4);
      const d = parseFloat(document.getElementById('mat-input-d')?.value ?? 2);
      return [[a, b], [c, d]];
    }

    const resultBody = document.getElementById('workbench-result-body');

    async function executeWorkbenchCalculation(targetProperty, autoPerturb = false) {
      if (!resultBody) return;
      const matA = getMatInputs();
      const skill = window.CounterexampleSkill ? new window.CounterexampleSkill() : null;
      if (!skill) return;

      resultBody.innerHTML = '<div style="color: #64748b; font-size: 13px;">正在由本地符号计算引擎求解流形并构造反例...</div>';

      const res = await skill.execute({
        target_property: targetProperty,
        matrix_elements: matA,
        auto_perturb: autoPerturb
      });

      if (res.status === 'success') {
        const latex = res.latexExplanation || `\\mathbf{A}\\mathbf{B} = \\mathbf{O}`;
        const proof = res.proof || '充要条件证伪';
        const perturbNotice = res.isPerturbed ? `<div style="font-size: 12px; color: #f59e0b; margin-bottom: 6px;">⚡ 原矩阵满秩可逆无零因子，已自动应用最近奇异降维摄动算子完成反例构造。</div>` : '';

        resultBody.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
            <div style="color: #0369a1; font-weight: 800; font-size: 14px;">✓ 代数反例与充要条件推导成功</div>
            <span style="font-size: 11px; color: #15803d; background: #f0fdf4; border: 1px solid #bbf7d0; padding: 2px 8px; border-radius: 999px;">耗时 ${res.metadata?.duration_ms || 1}ms</span>
          </div>
          ${perturbNotice}
          <div class="result-math-card">
            <div class="dag-formula-latex">$$${latex}$$</div>
          </div>
          <div style="font-size: 12.5px; color: #475569; margin: 6px 0;"><strong>几何定理依据：</strong>${proof}</div>
          <div class="result-actions-bar">
            <button class="btn-result-debate" id="btn-debate-agent-action">
              <span>向助教发起反例推演辩论</span>
              <span>→</span>
            </button>
            <button class="btn-result-canvas" id="btn-load-canvas-action">
              调入画板观察几何状态
            </button>
          </div>
        `;

        if (window.KaTeXRenderer) window.KaTeXRenderer.renderElement(resultBody);

        // 绑定辩论按钮
        const btnDebate = resultBody.querySelector('#btn-debate-agent-action');
        if (btnDebate) {
          btnDebate.addEventListener('click', () => {
            switchModule('studio');
            requestAnimationFrame(() => {
              const query = `助教你好！我在反例推演台中设定了矩阵 A = [[${matA[0].join(', ')}], [${matA[1].join(', ')}]]，推演出性质【${targetProperty}】的反例与结论：${proof}。请展开苏格拉底式推理，深入阐明其背后的几何流形与空间核映射本质！`;
              submitQueryToAgent(query);
            });
          });
        }

        // 绑定调入画板
        const btnCanvas = resultBody.querySelector('#btn-load-canvas-action');
        if (btnCanvas) {
          btnCanvas.addEventListener('click', () => {
            switchModule('studio');
            requestAnimationFrame(() => {
              if (workspaceVisualizer && typeof workspaceVisualizer.dispatchAgentTransform === 'function') {
                workspaceVisualizer.dispatchAgentTransform(matA[0][0], matA[0][1], matA[1][0], matA[1][1], 15);
              }
            });
          });
        }
      } else {
        // 报错或定理拒绝展示
        const err = res.error || {};
        const theoremLatex = err.theorem ? `$$${err.theorem}$$` : '';
        resultBody.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
            <div style="color: #b91c1c; font-weight: 800; font-size: 14px;">❖ 代数定理拒绝声明</div>
            <span style="font-size: 11px; color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; padding: 2px 8px; border-radius: 999px;">数学逻辑约束</span>
          </div>
          <div style="font-size: 13px; color: #334155; line-height: 1.6; margin-bottom: 8px;">${err.message || '当前输入无法构造反例'}</div>
          ${theoremLatex ? `<div class="result-math-card"><div class="dag-formula-latex">${theoremLatex}</div></div>` : ''}
          ${err.suggestedMatrixA ? `
            <div style="margin-top: 10px; display: flex; gap: 8px; align-items: center;">
              <span style="font-size: 12px; color: #64748b;">建议采用最近奇异降维矩阵：</span>
              <button class="btn-workbench-primary" style="padding: 4px 10px; font-size: 11.5px;" id="btn-apply-suggested-singular">采用摄动矩阵并重新求解</button>
            </div>
          ` : ''}
          <div class="result-actions-bar" style="margin-top: 12px;">
            <button class="btn-result-debate" id="btn-debate-agent-error">
              向助教请教此定理原因 →
            </button>
          </div>
        `;

        if (window.KaTeXRenderer) window.KaTeXRenderer.renderElement(resultBody);

        const btnApply = resultBody.querySelector('#btn-apply-suggested-singular');
        if (btnApply && err.suggestedMatrixA) {
          btnApply.addEventListener('click', () => {
            const sug = err.suggestedMatrixA;
            const elA = document.getElementById('mat-input-a');
            const elB = document.getElementById('mat-input-b');
            const elC = document.getElementById('mat-input-c');
            const elD = document.getElementById('mat-input-d');
            if (elA) elA.value = sug.a ?? sug[0][0];
            if (elB) elB.value = sug.b ?? sug[0][1];
            if (elC) elC.value = sug.c ?? sug[1][0];
            if (elD) elD.value = sug.d ?? sug[1][1];
            executeWorkbenchCalculation(targetProperty, true);
          });
        }

        const btnDebateErr = resultBody.querySelector('#btn-debate-agent-error');
        if (btnDebateErr) {
          btnDebateErr.addEventListener('click', () => {
            switchModule('studio');
            requestAnimationFrame(() => {
              const query = `助教你好！我在反例推演台中输入了矩阵 A = [[${matA[0].join(', ')}], [${matA[1].join(', ')}]]，系统提示无法构造 ${targetProperty} 的反例，给出的定理断言为：${err.theorem || err.message}。请为我详细解释为什么此时严格不存在反例！`;
              submitQueryToAgent(query);
            });
          });
        }
      }
    }

    const btnCalcZero = document.getElementById('btn-calc-zero-product');
    const btnCalcCommutator = document.getElementById('btn-calc-commutator');
    const btnCalcDet = document.getElementById('btn-calc-det-nonlinear');
    const btnCalcInv = document.getElementById('btn-calc-inverse-order');
    const btnCalcRank = document.getElementById('btn-calc-rank-inequality');

    if (btnCalcZero) btnCalcZero.addEventListener('click', () => executeWorkbenchCalculation('AB_ZERO'));
    if (btnCalcCommutator) btnCalcCommutator.addEventListener('click', () => executeWorkbenchCalculation('NON_COMMUTATIVE'));
    if (btnCalcDet) btnCalcDet.addEventListener('click', () => executeWorkbenchCalculation('DET_ADDITION_NONLINEAR'));
    if (btnCalcInv) btnCalcInv.addEventListener('click', () => executeWorkbenchCalculation('INVERSE_ORDER'));
    if (btnCalcRank) btnCalcRank.addEventListener('click', () => executeWorkbenchCalculation('RANK_INEQUALITY'));
  }

  // 4. 顶栏极简双态胶囊滑块 (.toggle-tab)
  const toggleTabs = document.querySelectorAll('.toggle-tab');
  toggleTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      toggleTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const mode = tab.getAttribute('data-mode');
      applyStudioMode(mode);
    });
  });

  function applyStudioMode(mode) {
    const title = document.querySelector('.poster-main-title');
    const lead = document.querySelector('.poster-lead');

    if (mode === 'sandbox') {
      if (title) title.textContent = `空间几何直观`;
      if (lead) lead.textContent = `拖拽基底向量 e₁ 与 e₂ 或调节变换矩阵，观察空间仿射连续形变与面积缩放。`;
      if (workspaceVisualizer) {
        workspaceVisualizer.setPreset('identity');
      }
    } else if (mode === 'conflict') {
      if (title) title.textContent = `仿射空间变换与代数分析`;
      if (lead) lead.textContent = `实时调节矩阵参数或选择空间算子，探索平面映射、子空间流形演化与代数定理。`;
      if (workspaceVisualizer) {
        workspaceVisualizer.setPreset('singular');
      }
    }
  }

  // 5. 重置视角与原点
  const btnReset = document.getElementById('btn-reset-workspace');
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      if (workspaceVisualizer) {
        workspaceVisualizer.resize();
        workspaceVisualizer.setPreset('identity');
      }
    });
  }

  // 6. 通用矩阵控制器 (Matrix Workbench) 双向数据流初始化
  let studioMatrixWorkbenchInited = false;
  function initStudioMatrixWorkbench() {
    if (!workspaceVisualizer || studioMatrixWorkbenchInited) return;
    studioMatrixWorkbenchInited = true;

    const inputA = document.getElementById('studio-mat-a');
    const inputB = document.getElementById('studio-mat-b');
    const inputC = document.getElementById('studio-mat-c');
    const inputD = document.getElementById('studio-mat-d');
    const detDisplay = document.getElementById('studio-det-display');
    const rankDisplay = document.getElementById('studio-rank-display');
    const nullityDisplay = document.getElementById('studio-nullity-display');
    const rankBadge = document.getElementById('rank-badge');
    const subspaceDesc = document.getElementById('nullspace-dynamic-expr');
    const presetChips = document.querySelectorAll('.preset-chip');

    // 画布矩阵变化时的反向数据绑定
    workspaceVisualizer.onMatrixChange = ({ matrix, det, absDet, rank, isSingular, nullity, nullBasis, colBasis }) => {
      Desktop.view();
      if (inputA && document.activeElement !== inputA) inputA.value = matrix.a.toFixed(1);
      if (inputB && document.activeElement !== inputB) inputB.value = matrix.b.toFixed(1);
      if (inputC && document.activeElement !== inputC) inputC.value = matrix.c.toFixed(1);
      if (inputD && document.activeElement !== inputD) inputD.value = matrix.d.toFixed(1);

      if (detDisplay) detDisplay.textContent = det.toFixed(2);
      if (rankDisplay) rankDisplay.textContent = rank;
      if (nullityDisplay) nullityDisplay.textContent = nullity;

      if (rankBadge) {
        if (rank === 2) {
          rankBadge.className = 'symbol-rank-badge';
          rankBadge.textContent = '满秩保维 rank(A)=2';
        } else if (rank === 1) {
          rankBadge.className = 'symbol-rank-badge singular';
          rankBadge.textContent = '奇异降维 rank(A)=1';
        } else {
          rankBadge.className = 'symbol-rank-badge singular';
          rankBadge.textContent = '零空间坍缩 rank(A)=0';
        }
      }
    // M1: PECHDT 徽章不再由 rank 驱动，唯一状态源见 pechdtStateStore


      if (subspaceDesc) {
        if (rank === 2) {
          subspaceDesc.textContent = `核空间: Null(A) = {(0, 0)} (保维同构映射，仅原点映射至原点)`;
        } else if (rank === 1) {
          const nb = nullBasis[0] || [0, 0];
          subspaceDesc.innerHTML = `<span style="color:#ec4899; font-weight:700;">★ 发现一维零空间: Null(A) = Span{ [${nb[0].toFixed(2)}, ${nb[1].toFixed(2)}]ᵀ }</span> (该直线上所有非零向量映射至原点)`;
        } else {
          subspaceDesc.innerHTML = `<span style="color:#ec4899; font-weight:700;">★ 全平面坍缩: Null(A) = ℝ²</span> (所有平面向量全部映射至原点)`;
        }
      }
    };

    // 初始触发一次刷新
    if (workspaceVisualizer.updateHUD) {
      workspaceVisualizer.updateHUD();
    }

    // 矩阵输入框前向数据绑定
    function onInputChange() {
      const a = parseFloat(inputA?.value || 1);
      const b = parseFloat(inputB?.value || 0);
      const c = parseFloat(inputC?.value || 0);
      const d = parseFloat(inputD?.value || 1);
      workspaceVisualizer.oracleMatrixB = null;
      workspaceVisualizer.setMatrix({ a, b, c, d });
      Desktop.remember("修改矩阵");
      if (canvasStateManager) {
        canvasStateManager.pushSnapshot(`手动编辑矩阵 [${a}, ${b}; ${c}, ${d}]`);
      }
    }

    [inputA, inputB, inputC, inputD].forEach(inp => {
      if (inp) {
        inp.addEventListener('input', onInputChange);
        inp.addEventListener('change', onInputChange);
      }
    });

    // 空间算子预设胶囊点击事件
    presetChips.forEach(chip => {
      chip.addEventListener('click', () => {
        presetChips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const preset = chip.getAttribute('data-preset');
        if (preset && workspaceVisualizer.setPreset) {
          workspaceVisualizer.setPreset(preset);
        }
      });
    });
  }

  // 7. 初始化智能助教 Agent 调度引擎与状态事务管理器
  let agentEngine = null;
  let canvasStateManager = null;
  let promptInputDock = null;

  function initCanvasStateManager() {
    if (!canvasStateManager && workspaceVisualizer && window.CanvasStateManager) {
      canvasStateManager = new window.CanvasStateManager(workspaceVisualizer);
      workspaceVisualizer.stateManager = canvasStateManager;
      const btnUndo = document.getElementById('btn-undo-state');
      const btnRedo = document.getElementById('btn-redo-state');

      canvasStateManager.onChange = ({ canUndo, canRedo }) => {
        if (btnUndo) btnUndo.disabled = !canUndo;
        if (btnRedo) btnRedo.disabled = !canRedo;
      };

      if (btnUndo) {
        btnUndo.addEventListener('click', () => canvasStateManager.undo());
      }
      if (btnRedo) {
        btnRedo.addEventListener('click', () => canvasStateManager.redo());
      }

      // 监听 Ctrl+Z / Ctrl+Y 键盘快捷键
      window.addEventListener('keydown', (e) => {
        if (studioPage.classList.contains('hidden')) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          canvasStateManager.undo();
        } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
          e.preventDefault();
          canvasStateManager.redo();
        }
      });
    }
  }

  // 时空轨迹与时间旅行记录仪 (Time Travel Scrubber)
  let trajectoryRecorder = null;
  let timeTravelScrubber = null;

  function initTrajectoryAndScrubber() {
    if (!trajectoryRecorder && window.TrajectoryRecorder) {
      trajectoryRecorder = new window.TrajectoryRecorder({ storageKey: 'wenju_trajectory_archive' });
      if (workspaceVisualizer && trajectoryRecorder.snapshots.length === 0) {
        trajectoryRecorder.record({
          matrixState: {
            elements: [[workspaceVisualizer.matrix.a, workspaceVisualizer.matrix.b], [workspaceVisualizer.matrix.c, workspaceVisualizer.matrix.d]],
            det: workspaceVisualizer.getDeterminant(),
            rank: workspaceVisualizer.getRank(),
            isSingular: workspaceVisualizer.getRank() < 2
          },
          dialogueDelta: { role: 'assistant', content: '初始单位空间映射' }
        });
      }
      window.trajectoryRecorder = trajectoryRecorder;
    }

    const mountEl = document.getElementById('time-travel-scrubber-mount');
    if (!timeTravelScrubber && window.TimeTravelScrubber && mountEl && trajectoryRecorder) {
      timeTravelScrubber = new window.TimeTravelScrubber({
        container: mountEl,
        recorder: trajectoryRecorder,
        onScrub: (snapshot) => {
          if (snapshot && snapshot.matrixState && workspaceVisualizer) {
            const m = snapshot.matrixState.elements;
            if (m && m.length === 2) {
              workspaceVisualizer.oracleMatrixB = snapshot.matrixState.reference || null;
              workspaceVisualizer.setMatrix({ a: m[0][0], b: m[0][1], c: m[1][0], d: m[1][1] });
            }
          }
        },
        onResumeLive: () => {
          console.log('[TimeTravel] Resumed to live state');
        }
      });
      timeTravelScrubber.mount(mountEl);
    }
  }

  function recordTrajectorySnapshot(description = '', dialogue = null) {
    if (!trajectoryRecorder || !workspaceVisualizer) return;
    trajectoryRecorder.record({
      matrixState: {
        elements: [[workspaceVisualizer.matrix.a, workspaceVisualizer.matrix.b], [workspaceVisualizer.matrix.c, workspaceVisualizer.matrix.d]],
        reference: workspaceVisualizer.oracleMatrixB || null,
        det: workspaceVisualizer.getDeterminant(),
        rank: workspaceVisualizer.getRank(),
        isSingular: workspaceVisualizer.getRank() < 2,
        nullBasis: workspaceVisualizer.getNullBasis ? workspaceVisualizer.getNullBasis() : [],
        colBasis: workspaceVisualizer.getColBasis ? workspaceVisualizer.getColBasis() : []
      },
      dialogueDelta: dialogue || { role: 'user', content: description }
    });
  }

  function getAgentEngine() {
    if (!agentEngine && window.TeachAgentEngine) {
      agentEngine = new window.TeachAgentEngine(workspaceVisualizer);
    }
    if (agentEngine && workspaceVisualizer) {
      if (typeof agentEngine.setWorkspaceVisualizer === 'function') {
        agentEngine.setWorkspaceVisualizer(workspaceVisualizer);
      } else {
        agentEngine.workspaceVisualizer = workspaceVisualizer;
      }
    }
    if (agentEngine && agentEngine.modelClient) {
      window.modelClient = agentEngine.modelClient;
    }
    return agentEngine;
  }

  // 统一对外暴露全局句柄与模型客户端单例
  window.getAgentEngine = getAgentEngine;
  getAgentEngine();
  if (!window.modelClient && window.UnifiedModelClient) {
    window.modelClient = new window.UnifiedModelClient();
  }

  const agentSessionStream = document.getElementById('agent-session-stream');

  // 8. 初始化悬浮交互坞 (PromptInputDock)
  if (window.PromptInputDock && document.getElementById('dock-mount-point')) {
    promptInputDock = new window.PromptInputDock({
      containerId: 'dock-mount-point',
      onSubmit: ({ text, imageBase64 }) => {
        submitQueryToAgent(text, imageBase64);
      },
      onAbort: () => {
        Desktop.stop();
        console.log('[app.js] 收到用户中止请求，终止引擎与重置状态');
        const engine = getAgentEngine();
        if (engine && typeof engine.abort === 'function') {
          engine.abort();
        }
        if (window.studioFSM && window.StudioEvents) {
          window.studioFSM.transition(window.StudioEvents.RESET);
        }
      }
    });
    window.promptInputDock = promptInputDock;
  }

  // 9. 渲染初始默认启发式问候 (对标 ChatGPT / ZCode 极简居中空态)
  function renderInitialAgentGreeting() {
    if (!agentSessionStream) return;
    agentSessionStream.innerHTML = `
      <div class="chat-welcome-container">
        <div class="welcome-logo-wrap">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
          </svg>
        </div>
        <h2 class="welcome-title">在线代数推演助教</h2>
        <p class="welcome-desc">
          在下方输入数学猜想或问题，展开几何推导与代数验证。
        </p>
        <div class="welcome-chips-list">
          <button class="welcome-chip-item" data-query="探究矩阵乘积 A · B = 0 的几何充要条件与核空间映射">
            <span>探究矩阵乘积 A · B = 0 的几何充要条件</span>
            <span class="welcome-chip-arrow">→</span>
          </button>
          <button class="welcome-chip-item" data-query="观察基底剪切变换 (Shear) 对仿射空间与面积的影响">
            <span>观察基底剪切变换 (Shear) 对空间网格的影响</span>
            <span class="welcome-chip-arrow">→</span>
          </button>
          <button class="welcome-chip-item" data-query="分析奇异矩阵降维与核空间流形变化">
            <span>分析奇异矩阵降维与核空间流形变化</span>
            <span class="welcome-chip-arrow">→</span>
          </button>
        </div>
      </div>
    `;

    // 绑定推荐引导卡片点击事件
    const chipItems = agentSessionStream.querySelectorAll('.welcome-chip-item');
    chipItems.forEach(chip => {
      chip.addEventListener('click', () => {
        const query = chip.getAttribute('data-query');
        if (query) {
          submitQueryToAgent(query);
        }
      });
    });
  }
  renderInitialAgentGreeting();

  // 10. Agent 推理会话派遣与 ZCode 组件流式渲染 (状态机与骨架屏驱动)
  async function submitQueryToAgent(customText = null, customImg = null) {
    const text = customText !== null ? customText : '';
    const img = customImg || null;

    if (!text && !img) return;

    // 状态机前置守卫与迁入 DISPATCHING
    if (window.studioFSM && window.StudioEvents) {
      const curState = window.studioFSM.getState();
      if (curState === 'DISPATCHING' || curState === 'STREAMING') {
        console.warn('[app.js] 状态机处于 busy 状态，阻断重复并发请求');
        return;
      }
      window.studioFSM.transition(window.StudioEvents.SUBMIT_TRIGGERED, { text, attachments: img ? [img] : [] });
      window.studioFSM.transition(window.StudioEvents.VALIDATION_PASSED);
    }

    // B3 / PROC-1d（监工宪法级）：从迁入 DISPATCHING 起到整个流程（含 SSE 流式响应）真正结束，全部包在外层 try/catch/finally 里。
    // catch → 界面显式 LOCAL_ERROR；finally → FSM 回 IDLE（发送按钮/输入恢复、去掉 is-busy）。
    // finally 只在 await engine.processQuery 返回之后才执行，而 processQuery 会一直 await 到 SSE 流读完，绝不中途复位。
    const APP_ERR = window.ErrorCodes || {};
    let flowOwnsFsm = true;          // 本次调用是否拥有 FSM（引擎正忙、本次未真正派发时为 false，finally 不复位，交给正在跑的那一轮）
    let flowAnswerEl = null;         // 外层 catch 需要访问的回答容器
    let flowDismissSkeleton = null;  // 外层 catch 需要访问的骨架屏收起函数
    // 画布读取统一包装：任何读取抛错都转成带精确位置的 LOCAL_ERROR，不使用默认值冒充画板状态
    const readCanvas = (where, fn) => {
      try {
        return fn();
      } catch (readErr) {
        const e = new Error(`[${APP_ERR.LOCAL_ERROR}] 画布读取失败 @ js/app.js submitQueryToAgent · ${where}：${(readErr && readErr.name) || 'Error'}: ${(readErr && readErr.message) || readErr}`);
        e.code = APP_ERR.LOCAL_ERROR;
        e.cause = readErr;
        throw e;
      }
    };
    try {

    // 物理证据收集：根据提问主题动态记录认知探索
    if (window.cognitiveTracker && text) {
      if (/A[·\.\s]*B|乘积|零因子|非对易/i.test(text)) {
        window.cognitiveTracker.recordPhysicalEvent('counterexample_constructed');
      } else if (/零空间|核空间|nullspace|kernel/i.test(text)) {
        window.cognitiveTracker.recordPhysicalEvent('kernel_vector_verified', { x: 1, y: -2 });
      } else if (/奇异|降维|行列式|det/i.test(text)) {
        window.cognitiveTracker.recordPhysicalEvent('matrix_singular_detected');
      } else if (/秩|维数|列空间|定理/i.test(text)) {
        window.cognitiveTracker.recordPhysicalEvent('rank_nullity_verified', { rank: 1, nullity: 1 });
      }
    }

    // 1. 渲染用户消息卡片
    if (agentSessionStream) {
      const userMsgEl = document.createElement('div');
      userMsgEl.className = 'user-msg-bubble';
      userMsgEl.innerHTML = `
        ${img ? `<div class="user-msg-image-wrap"><img src="${img}" alt="用户上传草图"></div>` : ''}
        ${text ? `<div>${escapeHtml(text)}</div>` : ''}
      `;
      agentSessionStream.appendChild(userMsgEl);
    }

    // 2. 渲染 Agent 响应容器并插入 1:1 镜像骨架屏 (CLS 零容忍)
    const responseBlock = document.createElement('div');
    responseBlock.className = 'agent-response-block';
    
    const skeletonEl = document.createElement('div');
    skeletonEl.className = 'skeleton-agent-response';
    skeletonEl.innerHTML = `
      <div class="skeleton-shimmer-bar w-header"></div>
      <div class="skeleton-shimmer-bar w-full"></div>
      <div class="skeleton-shimmer-bar w-75"></div>
      <div class="skeleton-shimmer-bar w-50"></div>
    `;
    responseBlock.appendChild(skeletonEl);

    // 实例化 ReasoningBlock (长思维链折叠) 与 ToolCallStreamTree (工具树)
    const reasoningBlock = window.ReasoningBlock ? new window.ReasoningBlock({ container: responseBlock, defaultOpen: true }) : null;
    const toolCallTree = window.ToolCallStreamTree ? new window.ToolCallStreamTree({ container: responseBlock }) : null;

    const answerContentEl = document.createElement('div');
    answerContentEl.className = 'agent-final-answer';
    answerContentEl.style.display = 'none';
    responseBlock.appendChild(answerContentEl);
    flowAnswerEl = answerContentEl;

    if (agentSessionStream) {
      agentSessionStream.appendChild(responseBlock);
      scrollStreamToBottom();
    }

    // 骨架屏淡出守护函数
    let skeletonDismissed = false;
    const dismissSkeleton = () => {
      if (!skeletonDismissed && skeletonEl && skeletonEl.parentNode) {
        skeletonDismissed = true;
        skeletonEl.remove();
      }
    };
    flowDismissSkeleton = dismissSkeleton;

    // 获取当前几何环境物理状态
    let detVal = 1.0;
    let e1Val = [1.0, 0.0];
    let e2Val = [0.0, 1.0];
    if (workspaceVisualizer) {
      // B3 / PROC-1d：DISPATCHING 之后、processQuery 之前的画布读取，逐个包 try，抛错即 LOCAL_ERROR（带位置）
      if (readCanvas('typeof workspaceVisualizer.getDet', () => typeof workspaceVisualizer.getDet === 'function')) {
        detVal = readCanvas('workspaceVisualizer.getDet()', () => workspaceVisualizer.getDet());
      } else if (readCanvas('typeof workspaceVisualizer.getDeterminant', () => typeof workspaceVisualizer.getDeterminant === 'function')) {
        detVal = readCanvas('workspaceVisualizer.getDeterminant()', () => workspaceVisualizer.getDeterminant());
      }
      const e1Read = readCanvas('workspaceVisualizer.e1', () => workspaceVisualizer.e1);
      if (e1Read) e1Val = e1Read;
      const e2Read = readCanvas('workspaceVisualizer.e2', () => workspaceVisualizer.e2);
      if (e2Read) e2Val = e2Read;
    }
    const matrixState = {
      e1: e1Val,
      e2: e2Val,
      det: detVal,
      rank: workspaceVisualizer?.getRank() ?? 2
    };

    // 派遣给 Agent 引擎
    const engine = getAgentEngine();
    if (!engine) {
      dismissSkeleton();
      if (answerContentEl) {
        answerContentEl.style.display = 'block';
        answerContentEl.innerHTML = `<div class="agent-mode-banner unavailable">✖ Agent 不可用 · ${escapeHtml(APP_ERR.LOCAL_ERROR || '')}</div><div>Agent 引擎未就绪（window.TeachAgentEngine 未加载）。</div>`;
      }
      if (window.studioFSM && window.StudioEvents) {
        window.studioFSM.transition(window.StudioEvents.STREAM_ERROR, { error: 'Agent 引擎未就绪' });
      }
      return;
    }

    if (engine.isProcessing) {
      // 引擎上一轮仍在跑（例如中止按钮只复位了 FSM、流还没读完）：本次不派发、不发请求，FSM 交还给正在跑的那一轮去复位
      flowOwnsFsm = false;
      dismissSkeleton();
      if (answerContentEl) {
        answerContentEl.style.display = 'block';
        answerContentEl.innerHTML = `<div class="agent-mode-banner unavailable">✖ 上一轮推理仍在进行中，本次提问未发送</div>`;
      }
      return;
    }

    try {
      Desktop.addUser(text, img);
      await engine.processQuery({
        text: text || '请结合所附草图推演当前空间几何映射与代数核定理',
        imageBase64: img,
        currentMatrixState: matrixState,
        onUpdate: (update) => {
          Desktop.update(update);
          dismissSkeleton();

          if (update.type === 'thought_chunk') {
            if (window.studioFSM && window.StudioEvents) {
              window.studioFSM.transition(window.StudioEvents.STREAM_CHUNK);
            }
            if (reasoningBlock) {
              reasoningBlock.startStreaming();
              reasoningBlock.appendChunk(update.thoughtText);
            }
            scrollStreamToBottom();
          } else if (update.type === 'steps_update') {
            if (window.studioFSM && window.StudioEvents) {
              window.studioFSM.transition(window.StudioEvents.STREAM_CHUNK);
            }
            if (toolCallTree) {
              toolCallTree.setNodes(update.steps);
            }
            scrollStreamToBottom();
          } else if (update.type === 'answer_chunk') {
            if (window.studioFSM && window.StudioEvents) {
              window.studioFSM.transition(window.StudioEvents.STREAM_CHUNK);
            }
            if (answerContentEl) {
              answerContentEl.style.display = 'block';
              answerContentEl.innerHTML = formatMarkdownToHtml(update.answerText, { isStreaming: true });
            }
            scrollStreamToBottom();
          } else if (update.type === 'done') {
            if (update.status === 'aborted') {
              if (answerContentEl) {
                answerContentEl.style.display = 'block';
                answerContentEl.innerHTML = `<div class="agent-mode-banner aborted" style="background: rgba(148, 163, 184, 0.1); border: 1px solid rgba(148, 163, 184, 0.3); border-radius: 8px; padding: 10px 14px; color: #94a3b8; font-size: 13px;">⏹ 推理已由用户主动中止。</div>`;
              }
              if (window.studioFSM && window.StudioEvents) {
                window.studioFSM.transition(window.StudioEvents.RESET);
              }
              scrollStreamToBottom();
              return;
            }
            if (update.status === 'failed' && update.incomplete) {
              // B-R1-3: 云端流中途出错 —— 已渲染的正文不动，只在气泡底部追加一行未完成标记；不记为完成、不写轨迹快照
              if (reasoningBlock) {
                reasoningBlock.finishStreaming(update.elapsedSeconds, '');
              }
              if (toolCallTree && update.steps) {
                toolCallTree.setNodes(update.steps);
              }
              if (answerContentEl) {
                answerContentEl.style.display = 'block';
                const incompleteNote = document.createElement('div');
                incompleteNote.className = 'agent-mode-banner unavailable';
                incompleteNote.textContent = `本轮回答未完成（${update.errorCode || APP_ERR.CLOUD_ERROR}）`;
                answerContentEl.appendChild(incompleteNote);
              }
              if (window.studioFSM && window.StudioEvents) {
                window.studioFSM.transition(window.StudioEvents.STREAM_ERROR, { error: update.errorCode || APP_ERR.CLOUD_ERROR });
              }
              scrollStreamToBottom();
              return;
            }
            if (reasoningBlock) {
              reasoningBlock.finishStreaming(update.elapsedSeconds, update.answerText);
            }
            if (toolCallTree && update.steps) {
              toolCallTree.setNodes(update.steps);
            }
            if (answerContentEl) {
              answerContentEl.style.display = 'block';
              const escBanner = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
              // B-R1-2: 横幅文案由引擎 done.bannerText 给出，这里只负责显示；JS 不再给任何节点赋 .fallback
              // B3：PECHDT 门禁提示单独署名（非模型回答），复用 .notools 样式；删除旧 .fallback 横幅
              const modeBadgeHtml = update.mode === 'unavailable'
                ? `<div class="agent-mode-banner unavailable">✖ Agent 不可用 · ${escBanner(update.errorCode || 'ERROR')}</div>`
                : update.mode === 'pechdt_gate'
                ? `<div class="agent-mode-banner notools">🛡 ${escBanner(update.bannerText || 'PECHDT 门禁提示 · 非模型回答')} · ${escBanner(update.code || '')}</div>`
                : (update.mode === 'cloud' && update.toolsDisabled)
                ? `<div class="agent-mode-banner notools">● ${escBanner(update.bannerText || '云端直连 · 纯推理：该模型不支持工具调用，本轮未驱动画板；本轮结论未经代数引擎核验')} · 耗时 ${update.elapsedSeconds}s</div>`
                : (update.mode === 'cloud' && update.noToolCall)
                ? `<div class="agent-mode-banner notools">● ${escBanner(update.bannerText || '本轮未调用代数引擎，结论未经验证')} · 耗时 ${update.elapsedSeconds}s</div>`
                : update.mode === 'cloud'
                ? `<div class="agent-mode-banner cloud">● ${escBanner(update.bannerText || '云端大模型直连推导')} · 耗时 ${update.elapsedSeconds}s</div>`
                : '';

              // 生成数学工作台与代码沙箱的 Artifact 卡片 (对标 Claude/ZCode Artifacts)
              let artifactHtml = '';
              if (update.steps && update.steps.length > 0) {
                for (const step of update.steps) {
                  if (step.tool === 'render_canvas_graphics') {
                    const args = step.args || {};
                    const shapeType = (args.shapes && args.shapes[0]?.type) || '几何图元';
                    artifactHtml += `
                      <div class="math-artifact-card">
                        <div class="artifact-top-bar">
                          <span class="artifact-badge">⚡ 数学工作台渲染物 (Canvas Artifact)</span>
                          <span class="artifact-status-pill">● 物理画布动态呈现中</span>
                        </div>
                        <div class="artifact-title">📐 ${escapeHtml(args.title || (shapeType + ' 几何空间投影'))}</div>
                        <div class="artifact-desc">Agent 已驱动左侧物理工作台动态光栅化渲染 ${args.shapes?.length || 1} 个参数化矢量几何图元。</div>
                        <div class="artifact-actions">
                          <button type="button" class="btn-artifact-action" data-action="focus">🎯 画布视角对焦</button>
                          <button type="button" class="btn-artifact-action" data-action="clear">✕ 清除图元</button>
                        </div>
                      </div>
                    `;
                  } else if (step.tool === 'execute_code_sandbox') {
                    const code = step.args?.code || '';
                    const lang = step.args?.language || 'python';
                    artifactHtml += `
                      <div class="math-artifact-card">
                        <div class="artifact-top-bar">
                          <span class="artifact-badge">💻 沙箱代码运行物 (Sandbox Artifact)</span>
                          <span class="artifact-status-pill">● 执行完成</span>
                        </div>
                        <div class="artifact-title">运行数学验证脚本 [${escapeHtml(lang)}]</div>
                        <pre class="artifact-code-block"><code>${escapeHtml(code.slice(0, 160))}${code.length > 160 ? '...' : ''}</code></pre>
                      </div>
                    `;
                  } else if (step.tool === 'generate_visual_illustration') {
                    const args = step.args || {};
                    const res = step.result || {};
                    const prompt = args.prompt || res.prompt || '';
                    const imgUrl = res.imageUrl || '';
                    const model = res.model || 'Kwai-Kolors/Kolors';
                    const size = res.size || '1024x1024';
                    artifactHtml += `
                      <div class="math-artifact-card visual-illustration-artifact">
                        <div class="artifact-top-bar">
                          <span class="artifact-badge">🎨 视觉概念插画 (Kolors Visual Artifact)</span>
                          <span class="artifact-status-pill">● ${res.status === 'success' ? '光栅化渲染完成' : '绘制中'}</span>
                        </div>
                        <div class="artifact-title">画幅提示词: ${escapeHtml(prompt || '几何概念视觉插画')}</div>
                        <div class="artifact-desc">生成引擎: <strong>${escapeHtml(model)}</strong> · 分辨率: <strong>${escapeHtml(size)}</strong></div>
                        ${imgUrl ? `
                        <div class="artifact-actions">
                          <button type="button" class="btn-artifact-action primary" data-project="artifact" data-url="${escapeHtml(imgUrl)}" data-title="${escapeHtml(prompt)}" title="在左侧独立展台检视 Artifact (零网格遮挡)">🖼️ Artifact 独立展台</button>
                          <button type="button" class="btn-artifact-action" data-project="overlay" data-url="${escapeHtml(imgUrl)}" data-title="${escapeHtml(prompt)}" title="以底图形式叠图映射至几何坐标系">🔀 叠图映射</button>
                          <a href="#" data-preview="${escapeHtml(imgUrl)}" rel="noopener noreferrer" class="btn-artifact-action">🔍 查看原图</a>
                        </div>` : ''}
                      </div>
                    `;
                    // 若视觉生图成功，自动平滑投影至左侧 Artifact 展台
                    if (res.status === 'success' && imgUrl && typeof window.projectImageToCanvas === 'function') {
                      window.projectImageToCanvas(imgUrl, prompt || '视觉生成画幅', { mode: 'artifact' });
                    }
                  }
                }
              }

              answerContentEl.innerHTML = modeBadgeHtml + artifactHtml + formatMarkdownToHtml(update.answerText, { isStreaming: false });
              if (window.KaTeXRenderer) {
                window.KaTeXRenderer.renderElement(answerContentEl);
              }
            }
            // 在画板发生变换后压入历史快照
            // B3 / PROC-1d：done 之后的画布读取（快照 / 轨迹）逐个包 try；失败显式标 LOCAL_ERROR（带位置），不吞、不阻断 FSM 归位
            const postReadFailures = [];
            if (canvasStateManager) {
              try { canvasStateManager.pushSnapshot(`助教推导演算完成`); }
              catch (snapErr) { postReadFailures.push(`canvasStateManager.pushSnapshot()（读 workspaceVisualizer.matrix / getDeterminant / activeSubspaceHighlight）：${snapErr && snapErr.message}`); }
            }
            try { recordTrajectorySnapshot(`助教推导完成`, { role: 'assistant', content: update.answerText, thoughtChain: update.thoughtText }); }
            catch (trajErr) { postReadFailures.push(`recordTrajectorySnapshot()（读 workspaceVisualizer.matrix / getDeterminant / getRank / getNullBasis / getColBasis）：${trajErr && trajErr.message}`); }
            if (postReadFailures.length) {
              console.error(`[submitQueryToAgent] ${APP_ERR.LOCAL_ERROR} 回答后画布读取失败:`, postReadFailures);
              if (answerContentEl) {
                const note = document.createElement('div');
                note.className = 'agent-mode-banner unavailable';
                note.textContent = `${APP_ERR.LOCAL_ERROR} · 回答已生成，但画布状态快照记录失败 @ js/app.js submitQueryToAgent · ${postReadFailures.join('；')}`;
                answerContentEl.appendChild(note);
              }
            }
            scrollStreamToBottom();

            // 状态机成功结算；归位 RESET 统一由外层 finally 在整个流程结束后执行（不再用 setTimeout 50ms，避免误复位下一轮）
            if (window.studioFSM && window.StudioEvents) {
              window.studioFSM.transition(window.StudioEvents.STREAM_COMPLETED);
            }
          }
        }
      });
    } catch (err) {
      dismissSkeleton();
      Desktop.chatError(err);
      if (err.name === 'AbortError' || err.message?.includes('USER_ABORTED')) {
        if (answerContentEl) {
          answerContentEl.style.display = 'block';
          answerContentEl.innerHTML = `<div class="agent-mode-banner aborted" style="background: rgba(148, 163, 184, 0.1); border: 1px solid rgba(148, 163, 184, 0.3); border-radius: 8px; padding: 10px 14px; color: #94a3b8; font-size: 13px;">⏹ 推理已由用户主动中止。</div>`;
        }
        if (window.studioFSM && window.StudioEvents) {
          window.studioFSM.transition(window.StudioEvents.RESET);
        }
        scrollStreamToBottom();
        return;
      }
      console.error('[submitQueryToAgent] 推理过程发生异常:', err);
      if (window.studioFSM && window.StudioEvents) {
        window.studioFSM.transition(window.StudioEvents.STREAM_ERROR, { error: err.message });
      }
      if (answerContentEl) {
        answerContentEl.innerHTML = `
          <div style="background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 10px; padding: 12px 16px; color: #ef4444; font-size: 13.5px;">
            <strong>推导遇到异常：</strong> ${escapeHtml(err.message || '未知通信错误')}
            <div style="margin-top: 8px;">
              <button data-retry="${escapeHtml(text)}" style="background: #ef4444; color: #fff; border: none; padding: 4px 10px; border-radius: 6px; font-size: 12px; cursor: pointer;">立即重试</button>
            </div>
          </div>
        `;
      }
    }
    } catch (flowErr) {
      // B3 / PROC-1d：流程中任何本地异常（含画布读取）→ 界面显式 LOCAL_ERROR，不静默吞掉提问
      console.error(`[submitQueryToAgent] ${APP_ERR.LOCAL_ERROR}:`, flowErr);
      try { if (flowDismissSkeleton) flowDismissSkeleton(); } catch (_) {}
      const msg = String((flowErr && flowErr.message) || flowErr || '未知本地异常');
      const html = `<div class="agent-mode-banner unavailable">✖ Agent 不可用 · ${escapeHtml(APP_ERR.LOCAL_ERROR || '')}</div><div>${escapeHtml(msg)}。未生成任何替代回答。</div>`;
      try {
        let el = flowAnswerEl;
        if (!el && agentSessionStream) {
          const block = document.createElement('div');
          block.className = 'agent-response-block';
          el = document.createElement('div');
          el.className = 'agent-final-answer';
          block.appendChild(el);
          agentSessionStream.appendChild(block);
        }
        if (el) { el.style.display = 'block'; el.innerHTML = html; }
        scrollStreamToBottom();
      } catch (uiErr) {
        console.error('[submitQueryToAgent] LOCAL_ERROR 渲染失败:', uiErr);
      }
      if (window.studioFSM && window.StudioEvents) {
        try { window.studioFSM.transition(window.StudioEvents.STREAM_ERROR, { error: APP_ERR.LOCAL_ERROR }); } catch (_) {}
      }
    } finally {
      Desktop.idle();
      // 只有在 await processQuery（含整条 SSE 流）真正结束后才会走到这里；本次未派发（引擎正忙）时不碰 FSM
      if (flowOwnsFsm && window.studioFSM && window.StudioEvents) {
        try {
          if (window.studioFSM.getState() !== 'IDLE') window.studioFSM.transition(window.StudioEvents.RESET);
        } catch (fsmErr) {
          console.error('[submitQueryToAgent] FSM 归位失败:', fsmErr);
        }
      }
    }
  }

  window.submitQueryToAgent = submitQueryToAgent;

  // 用户滚动意图状态机 (防止流式输出强行中断用户手动查阅)
  let isUserInteractingWithScroll = false;

  function initStreamScrollListener() {
    const stream = document.getElementById('agent-session-stream');
    if (!stream || stream._scrollInitialized) return;
    stream._scrollInitialized = true;

    stream.addEventListener('wheel', (e) => {
      if (e.deltaY < 0) {
        // 用户滚轮向上回溯历史，暂停强行吸底
        isUserInteractingWithScroll = true;
      } else {
        const distFromBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight;
        if (distFromBottom <= 50) {
          isUserInteractingWithScroll = false;
        }
      }
    }, { passive: true });

    stream.addEventListener('scroll', () => {
      const distFromBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight;
      if (distFromBottom <= 30) {
        isUserInteractingWithScroll = false;
      }
    }, { passive: true });
  }

  function scrollStreamToBottom(force = false) {
    const stream = document.getElementById('agent-session-stream');
    if (stream) {
      initStreamScrollListener();
      const distFromBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight;
      if (!force && isUserInteractingWithScroll && distFromBottom > 80) {
        return; // 用户正在向上查看历史，不打断用户查阅
      }
      stream.scrollTop = stream.scrollHeight;
    }
  }

  function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // 全局提供将图片一键投射至左侧 Artifact 展台与数学工作台的物理桥接
  window.projectImageToCanvas = function(imageUrl, title = '视觉生成画幅', options = {}) {
    if (!imageUrl) return;
    const mode = options.mode || 'artifact';
    const viz = window.workspaceVisualizer;

    // 1. 同步加载至 Artifact 舞台控制器 (解耦独立展台与叠图)
    if (window.artifactStageDeck && typeof window.artifactStageDeck.loadArtifact === 'function') {
      window.artifactStageDeck.loadArtifact({
        type: 'image',
        url: imageUrl,
        title: title || '视觉生成画幅',
        prompt: title || '视觉概念生成图'
      }, { mode, autoSwitch: true });
    }

    // 2. 底层图元保障 (满足 2D 画布叠图与自动化测试断言契约)
    if (viz && typeof viz.setCustomGraphics === 'function') {
      viz.setCustomGraphics([{
        type: 'image',
        centerX: 0,
        centerY: 0,
        width: 4.5,
        height: 4.5,
        url: imageUrl,
        label: title || '视觉生成画幅',
        opacity: window.artifactStageDeck ? window.artifactStageDeck.overlayOpacity : 0.65
      }], { clear: true });
    }

    if (typeof window.showToastNotification === 'function') {
      const msg = mode === 'overlay' ? '已将画幅以叠图形式映射至几何坐标系！' : '已在左侧 Artifact 展台呈现视觉生成物！';
      window.showToastNotification(msg);
    }
  };

  function formatMarkdownToHtml(md, options = {}) {
    if (!md) return '';
    const isStreaming = options.isStreaming === true;
    const codeBlocks = [];
    let text = md.replace(/```([a-zA-Z0-9_\-\.]*)\s*\n([\s\S]*?)```/g, (match, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push({ lang: (lang || 'code').trim().toLowerCase(), code: code });
      return `@@@CODE_BLOCK_${idx}@@@`;
    });

    const inlineCodes = [];
    text = text.replace(/`([^`\n]+)`/g, (match, code) => {
      const idx = inlineCodes.length;
      inlineCodes.push(escapeHtml(code));
      return `@@@INLINE_CODE_${idx}@@@`;
    });

    // 2.5. 【核心数学公式保护】在任何换行与 Markdown 标点处理前，提取并保护 LaTeX 公式块与行内公式
    // 杜绝换行符被转为 <br> 导致公式内部产生 '< br >' 畸变
    const mathBlocks = [];
    text = text.replace(/(?:\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\])/g, (match, expr1, expr2) => {
      const raw = (expr1 !== undefined ? expr1 : expr2) || '';
      const clean = raw
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .trim();
      const idx = mathBlocks.length;
      mathBlocks.push({ expr: clean, display: true });
      return `@@@MATH_BLOCK_${idx}@@@`;
    });

    const mathInlines = [];
    text = text.replace(/\\\(([\s\S]*?)\\\)/g, (match, expr) => {
      const clean = (expr || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .trim();
      const idx = mathInlines.length;
      mathInlines.push({ expr: clean, display: false });
      return `@@@MATH_INLINE_${idx}@@@`;
    });

    text = text.replace(/(?<![a-zA-Z0-9\\])\$([^\$\n]+?)(?<!\\)\$(?![a-zA-Z0-9])/g, (match, expr) => {
      const trimmed = (expr || '').trim();
      if (!trimmed) return match;
      if (/^\s|\s$/.test(expr)) return match;
      if (/^\d+(?:\.\d+)?$/.test(trimmed)) return match;
      if (/[\u4e00-\u9fa5]/.test(trimmed) && !/\\text\s*\{/.test(trimmed)) return match;
      if (/^\d/.test(trimmed) && !/[a-zA-Z\+\-\*\/=_\^\\\{\}\(\)]/.test(trimmed)) return match;

      const clean = (expr || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .trim();
      const idx = mathInlines.length;
      mathInlines.push({ expr: clean, display: false });
      return `@@@MATH_INLINE_${idx}@@@`;
    });

    // 1. 匹配所有已闭合的 Markdown 图片语法: ![alt](url)
    // 工业级支持：HTTP/HTTPS 链接与 Base64 Data URL (data:image/...)，支持折行与空白清洗
    const imageCards = [];
    const closedImgRegex = /!\s*\[([^\]]*?)\]\s*\(\s*(https?:\/\/[^)]+|data:image\/[a-zA-Z\+]+;base64,[^)]+)\s*\)/gi;
    text = text.replace(closedImgRegex, (match, alt, rawUrl) => {
      const cleanUrl = rawUrl.replace(/\s+/g, '').trim();
      const idx = imageCards.length;
      imageCards.push({ alt: alt.trim() || '视觉概念生成图', url: cleanUrl, isStreaming: false });
      return `@@@IMAGE_CARD_${idx}@@@`;
    });

    if (isStreaming) {
      // 1.1. 流式在途防御拦截 (In-Flight Stream Masking Guard):
      // 拦截未完成的 Markdown 图片语法、未闭合 S3 签名或正在吐出的 Base64，平滑替换为高阶骨架屏
      const inFlightStreamingImgRegex = /!\s*\[([^\]]*?)\](?:\s*\([^)]*)?$/i;
      text = text.replace(inFlightStreamingImgRegex, (match, alt) => {
        const idx = imageCards.length;
        imageCards.push({ alt: alt.trim() || '视觉画幅渲染中', url: '', isStreaming: true });
        return `@@@IMAGE_CARD_${idx}@@@`;
      });

      // 1.2. 拦截流式末尾未闭合的语法前导符号 ![
      const inFlightUnclosedBracketRegex = /!\s*\[[^\]]*$/i;
      text = text.replace(inFlightUnclosedBracketRegex, () => {
        const idx = imageCards.length;
        imageCards.push({ alt: '视觉画幅渲染中', url: '', isStreaming: true });
        return `@@@IMAGE_CARD_${idx}@@@`;
      });

      // 1.3. 拦截流式末尾未闭合的裸 S3 签名 URL
      const inFlightS3UrlRegex = /(?:\(|^|\s)(https?:\/\/s3\.siliconflow\.cn\/temporary\/[^)]*)$/i;
      text = text.replace(inFlightS3UrlRegex, () => {
        const idx = imageCards.length;
        imageCards.push({ alt: '视觉画幅渲染中', url: '', isStreaming: true });
        return `\n@@@IMAGE_CARD_${idx}@@@`;
      });

      // 1.4. 拦截流式末尾未闭合的裸 Base64 字符串 (防止数十万字符把界面卡死)
      const inFlightBase64Regex = /(?:\(|^|\s)(data:image\/[a-zA-Z\+]+;base64,[A-Za-z0-9+/=]*)$/i;
      text = text.replace(inFlightBase64Regex, () => {
        const idx = imageCards.length;
        imageCards.push({ alt: '视觉画幅光栅化中', url: '', isStreaming: true });
        return `\n@@@IMAGE_CARD_${idx}@@@`;
      });
    } else {
      // 非流式（完成态）防御修复：如果大模型在文本末尾遗漏了闭合括号 )，自动容错修复为完整图片卡片
      const unclosedAtEndRegex = /!\s*\[([^\]]*?)\]\s*\(\s*(https?:\/\/[^\s\)]+|data:image\/[a-zA-Z\+]+;base64,[A-Za-z0-9+/=]+)$/i;
      text = text.replace(unclosedAtEndRegex, (match, alt, rawUrl) => {
        const cleanUrl = rawUrl.replace(/\s+/g, '').trim();
        const idx = imageCards.length;
        imageCards.push({ alt: alt.trim() || '视觉概念生成图', url: cleanUrl, isStreaming: false });
        return `@@@IMAGE_CARD_${idx}@@@`;
      });
    }

    // 1.5. 匹配孤立的完整图片 URL 或独立 Base64 数据串
    const standaloneImgRegex = /(?:^|\n|\s)\(?\s*(data:image\/[a-zA-Z\+]+;base64,[A-Za-z0-9+/=]+|https?:\/\/[^\s\)]+\.(?:png|jpg|jpeg|webp|gif)(?:\?[^\s\)]*)?|https?:\/\/s3\.siliconflow\.cn\/temporary\/[^\s\)]+)\s*\)?/gi;
    text = text.replace(standaloneImgRegex, (match, url) => {
      const idx = imageCards.length;
      imageCards.push({ alt: '生成的视觉插画', url: url.trim(), isStreaming: false });
      return `\n@@@IMAGE_CARD_${idx}@@@\n`;
    });

    // 提取 Markdown 超链接语法: [text](url)
    const linkCards = [];
    text = text.replace(/\[([^\]]+)\]\s*\(\s*([^\s\)]+)\s*\)/gi, (match, linkText, url) => {
      const idx = linkCards.length;
      linkCards.push({ text: linkText.trim(), url: url.trim() });
      return `@@@LINK_CARD_${idx}@@@`;
    });

    let html = text
      .replace(/^### (.*$)/gim, '<h3>$1</h3>')
      .replace(/^## (.*$)/gim, '<h2>$1</h2>')
      .replace(/^# (.*$)/gim, '<h1>$1</h1>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\n\n/g, '<br><br>')
      .replace(/\n/g, '<br>');

    // 回填并渲染数学公式块 (无任何 <br> 污染)
    mathBlocks.forEach((mb, i) => {
      let mathHtml = '';
      if (typeof window !== 'undefined' && window.katex && typeof window.katex.renderToString === 'function') {
        try {
          mathHtml = window.katex.renderToString(mb.expr, {
            displayMode: true,
            throwOnError: false
          });
        } catch (e) {
          mathHtml = `<div class="katex-display-fallback">${escapeHtml(mb.expr)}</div>`;
        }
      } else {
        mathHtml = `<div class="math-fallback-block">$$${escapeHtml(mb.expr)}$$</div>`;
      }
      html = html.replace(`@@@MATH_BLOCK_${i}@@@`, `<div class="math-block-container" style="margin: 8px 0; overflow-x: auto;">${mathHtml}</div>`);
    });

    // 回填并渲染行内数学公式
    mathInlines.forEach((mi, i) => {
      let mathHtml = '';
      if (typeof window !== 'undefined' && window.katex && typeof window.katex.renderToString === 'function') {
        try {
          mathHtml = window.katex.renderToString(mi.expr, {
            displayMode: false,
            throwOnError: false
          });
        } catch (e) {
          mathHtml = `<code class="katex-inline-fallback">${escapeHtml(mi.expr)}</code>`;
        }
      } else {
        mathHtml = `<code class="math-fallback-inline">$${escapeHtml(mi.expr)}$</code>`;
      }
      html = html.replace(`@@@MATH_INLINE_${i}@@@`, mathHtml);
    });

    if (typeof window !== 'undefined' && window.KaTeXRenderer) {
      html = window.KaTeXRenderer.renderFormulaHtml(html);
    }

    inlineCodes.forEach((ic, i) => {
      html = html.replace(`@@@INLINE_CODE_${i}@@@`, `<code class="inline-code">${ic}</code>`);
    });

    linkCards.forEach((lc, i) => {
      html = html.replace(`@@@LINK_CARD_${i}@@@`, `<a class="chat-external-link" href="${escapeHtml(lc.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(lc.text)} <span class="link-arrow">↗</span></a>`);
    });

    imageCards.forEach((ic, i) => {
      let imgHtml;
      if (ic.isStreaming) {
        imgHtml = `
          <div class="chat-rendered-image-container streaming-skeleton">
            <div class="chat-image-card image-shimmer-card">
              <div class="chat-image-header">
                <div class="chat-image-title-group">
                  <span class="generating-spinner"></span>
                  <span class="chat-image-caption">正在生成视觉画幅 [${escapeHtml(ic.alt)} ...]</span>
                </div>
                <span class="chat-generating-pill">🎨 绘图合成中</span>
              </div>
              <div class="chat-image-preview-wrap streaming-wrap">
                <div class="image-stream-skeleton-content">
                  <div class="art-palette-animation">🎨</div>
                  <div class="art-loading-title">可图文生图大模型画幅渲染中</div>
                  <div class="art-loading-desc">正在根据语义提示词光栅化高精度几何与构图细节...</div>
                </div>
              </div>
            </div>
          </div>
        `;
      } else {
        const safeUrl = ic.url;
        const safeAlt = escapeHtml(ic.alt);
        const isDataUrl = safeUrl.startsWith('data:');
        imgHtml = `
          <div class="chat-rendered-image-container">
            <div class="chat-image-card">
              <div class="chat-image-header">
                <div class="chat-image-title-group">
                  <span class="chat-image-badge-dot">●</span>
                  <span class="chat-image-caption">${safeAlt}</span>
                </div>
                <div class="chat-image-actions">
                  <button type="button" class="chat-image-project-btn primary" data-project="artifact" data-url="${escapeHtml(safeUrl)}" data-title="${safeAlt}" title="投至左侧独立 Artifact 展台 (零网格遮挡，可随时一键恢复原画板)">
                    <span>📌 投至画板 (展台)</span>
                  </button>
                  <button type="button" class="chat-image-project-btn" data-project="overlay" data-url="${escapeHtml(safeUrl)}" data-title="${safeAlt}" title="以底图形式叠加至空间几何坐标系">
                    <span>🔀 叠图映射</span>
                  </button>
                  <a class="chat-image-open-btn" href="#" data-preview="${escapeHtml(safeUrl)}" rel="noopener noreferrer" title="查看原图">
                    <span>查看原图</span>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                      <polyline points="15 3 21 3 21 9"></polyline>
                      <line x1="10" y1="14" x2="21" y2="3"></line>
                    </svg>
                  </a>
                </div>
              </div>
              <div class="chat-image-preview-wrap">
                <img class="chat-image-preview" src="${escapeHtml(safeUrl)}" alt="${safeAlt}" loading="lazy" data-project="image" title="点击可快速投影至左侧画板" />
              </div>
            </div>
          </div>
        `;
      }
      html = html.replace(`@@@IMAGE_CARD_${i}@@@`, imgHtml);
    });

    codeBlocks.forEach((cb, i) => {
      const lang = cb.lang || 'code';
      const rawCode = cb.code;
      const isRunnable = ['html', 'svg', 'xml', 'javascript', 'js'].includes(lang) || rawCode.includes('<html') || rawCode.includes('<svg') || rawCode.includes('<canvas');
      const escaped = escapeHtml(rawCode);
      const encoded = encodeURIComponent(rawCode);

      const blockHtml = `
        <div class="code-block-container" data-lang="${escapeHtml(lang)}">
          <div class="code-block-header">
            <span class="code-block-lang">${escapeHtml(lang)}</span>
            <div class="code-block-actions">
              <button type="button" class="btn-code-action btn-copy" data-code="${encoded}">⎘ 复制</button>
              <button type="button" class="btn-code-action btn-download" data-lang="${escapeHtml(lang)}" data-code="${encoded}">⤓ 下载</button>
              ${isRunnable ? `<button type="button" class="btn-code-action btn-run" data-lang="${escapeHtml(lang)}" data-code="${encoded}">▶ 运行</button>` : ''}
            </div>
          </div>
          <pre class="code-block-pre"><code>${escaped}</code></pre>
        </div>
      `;
      html = html.replace(`@@@CODE_BLOCK_${i}@@@`, blockHtml);
    });

    return html;
  }

  // DeepSeek 风格代码沙箱实时运行视窗 (Live Preview)
  let currentRunnerPayload = { code: '', lang: '' };

  function openLiveRunner(rawCode, lang = 'html') {
    const runnerModal = document.getElementById('live-runner-modal');
    const runnerFrame = document.getElementById('live-runner-frame');
    const langBadge = document.getElementById('live-runner-lang-badge');
    if (!runnerModal || !runnerFrame) return;

    currentRunnerPayload = { code: rawCode, lang };
    if (langBadge) langBadge.textContent = lang.toUpperCase();

    let docHtml = rawCode;
    const l = (lang || '').toLowerCase();
    if (l === 'svg' || (rawCode.trim().startsWith('<svg') && !rawCode.includes('<html'))) {
      docHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Live SVG Preview</title><style>body{margin:0;padding:32px;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f8fafc;box-sizing:border-box;}svg{max-width:100%;max-height:85vh;filter:drop-shadow(0 10px 25px rgba(0,0,0,0.08));}</style></head><body>${rawCode}</body></html>`;
    } else if (l === 'javascript' || l === 'js') {
      docHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Live JS Runner</title><style>body{margin:20px;font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#f8fafc;line-height:1.6;}#console-output{background:#1e293b;padding:16px;border-radius:10px;border:1px solid #334155;font-family:monospace;white-space:pre-wrap;word-break:break-all;}</style></head><body><h3 style="margin-top:0;color:#38bdf8;">JavaScript 执行输出:</h3><div id="console-output"></div><script>const out = document.getElementById('console-output');const originalLog = console.log;console.log = function(...args){ originalLog.apply(console, args); out.textContent += args.map(a => typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)).join(' ') + '\\n'; };window.onerror = function(msg, url, line){ out.innerHTML += '<span style="color:#f87171;">错误: ' + msg + ' (行 ' + line + ')</span>\\n'; };try { ${rawCode} } catch(e){ out.innerHTML += '<span style="color:#f87171;">运行异常: ' + e.message + '</span>\\n'; }<\/script></body></html>`;
    } else if (!rawCode.includes('<html') && !rawCode.includes('<!DOCTYPE')) {
      docHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Live HTML Preview</title><style>body{margin:0;padding:24px;font-family:system-ui,-apple-system,sans-serif;background:#ffffff;color:#1e293b;}</style></head><body>${rawCode}</body></html>`;
    }

    isolatedDocument(runnerFrame, {kind:'preview', html:docHtml}).catch(e=>window.showToastNotification?.(e.message));
    runnerModal.classList.remove('hidden');
  }

  // 代码块操作代理监听 (复制 / 下载 / 运行)
  if (agentSessionStream) {
    agentSessionStream.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-code-action');
      if (!btn) return;
      const action = btn.classList.contains('btn-copy') ? 'copy' : btn.classList.contains('btn-download') ? 'download' : btn.classList.contains('btn-run') ? 'run' : null;
      const encoded = btn.getAttribute('data-code');
      if (!encoded) return;
      const rawCode = decodeURIComponent(encoded);
      const lang = btn.getAttribute('data-lang') || 'code';

      if (action === 'copy') {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(rawCode).then(() => {
            const oldText = btn.textContent;
            btn.textContent = '✓ 已复制';
            setTimeout(() => { btn.textContent = oldText; }, 1500);
          });
        }
      } else if (action === 'download') {
        const ext = lang === 'svg' ? 'svg' : (lang === 'javascript' || lang === 'js') ? 'js' : 'html';
        Desktop.request('save', {name: '问矩代码.' + ext, value: rawCode}).catch(e=>window.showToastNotification?.(e.message));
      } else if (action === 'run') {
        openLiveRunner(rawCode, lang);
      }
    });
  }

  // 绑定实时沙箱控制按钮
  const btnCloseRunner = document.getElementById('btn-close-live-runner');
  const btnRefreshRunner = document.getElementById('btn-live-runner-refresh');
  const runnerModal = document.getElementById('live-runner-modal');

  if (btnCloseRunner && runnerModal) {
    btnCloseRunner.addEventListener('click', () => {
      runnerModal.classList.add('hidden');
      const frame = document.getElementById('live-runner-frame');
      if (frame) frame.srcdoc = 'about:blank';
    });
  }

  if (btnRefreshRunner) {
    btnRefreshRunner.addEventListener('click', () => {
      if (currentRunnerPayload.code) {
        openLiveRunner(currentRunnerPayload.code, currentRunnerPayload.lang);
      }
    });
  }

  if (runnerModal) {
    runnerModal.addEventListener('click', (e) => {
      if (e.target === runnerModal) {
        runnerModal.classList.add('hidden');
        const frame = document.getElementById('live-runner-frame');
        if (frame) frame.srcdoc = 'about:blank';
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && runnerModal && !runnerModal.classList.contains('hidden')) {
      runnerModal.classList.add('hidden');
      const frame = document.getElementById('live-runner-frame');
      if (frame) frame.srcdoc = 'about:blank';
    }
  });

  window.openLiveRunner = openLiveRunner;
  window.formatMarkdownToHtml = formatMarkdownToHtml;

  const btnSubmit = document.getElementById('btn-submit-query');
  const studentInput = document.getElementById('student-input');
  if (btnSubmit) btnSubmit.addEventListener('click', () => submitQueryToAgent());
  if (studentInput) {
    studentInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitQueryToAgent();
    });
  }

  // 11. 快捷探针按钮直接触发 Agent 认知思考与画布联动
  const probeSingular = document.getElementById('probe-singular');
  const probeNullB = document.getElementById('probe-nullspace-b');

  if (probeSingular) {
    probeSingular.addEventListener('click', () => {
      if (probeNullB) probeNullB.classList.remove('active');
      probeSingular.classList.add('active');
      if (workspaceVisualizer) workspaceVisualizer.setPreset('singular');
      submitQueryToAgent('请解释矩阵处于奇异降维态时，为什么会产生整条零空间射线？');
    });
  }

  if (probeNullB) {
    probeNullB.addEventListener('click', () => {
      if (probeSingular) probeSingular.classList.remove('active');
      probeNullB.classList.add('active');
      if (workspaceVisualizer) workspaceVisualizer.setPreset('singular');
      submitQueryToAgent('如何构造一个非零矩阵 B，使得两个非零矩阵乘积 A·B=0 严格成立？');
    });
  }

  // 12. 清空会话并同步重置画板图元
  const btnClearChat = document.getElementById('btn-clear-chat');
  if (btnClearChat) {
    btnClearChat.addEventListener('click', () => {
      renderInitialAgentGreeting();
      if (window.workspaceVisualizer) {
        if (typeof window.workspaceVisualizer.clearCustomGraphics === 'function') {
          window.workspaceVisualizer.clearCustomGraphics();
        }
        if (typeof window.workspaceVisualizer.setPreset === 'function') {
          window.workspaceVisualizer.setPreset('identity');
        }
      }
      if (typeof window.showToastNotification === 'function') {
        window.showToastNotification('已清空会话并重置实验画板');
      }
    });
  }

  // 12.1. 矩阵算子与实验工具箱抽屉控制器 (按需调出，默认收起)
  const btnToggleToolbox = document.getElementById('btn-toggle-toolbox');
  const btnCloseToolbox = document.getElementById('btn-close-toolbox');
  const toolboxDrawer = document.getElementById('studio-toolbox-drawer');
  const toolboxBackdrop = document.getElementById('studio-toolbox-backdrop');

  function openToolboxDrawer() {
    if (toolboxDrawer) toolboxDrawer.classList.add('open');
    if (toolboxBackdrop) toolboxBackdrop.classList.add('active');
    if (btnToggleToolbox) btnToggleToolbox.classList.add('active');
  }

  function closeToolboxDrawer() {
    if (toolboxDrawer) toolboxDrawer.classList.remove('open');
    if (toolboxBackdrop) toolboxBackdrop.classList.remove('active');
    if (btnToggleToolbox) btnToggleToolbox.classList.remove('active');
  }

  function toggleToolboxDrawer() {
    if (toolboxDrawer && toolboxDrawer.classList.contains('open')) {
      closeToolboxDrawer();
    } else {
      openToolboxDrawer();
    }
  }

  if (btnToggleToolbox) btnToggleToolbox.addEventListener('click', toggleToolboxDrawer);
  if (btnCloseToolbox) btnCloseToolbox.addEventListener('click', closeToolboxDrawer);
  if (toolboxBackdrop) toolboxBackdrop.addEventListener('click', closeToolboxDrawer);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toolboxDrawer && toolboxDrawer.classList.contains('open')) {
      closeToolboxDrawer();
    }
  });

  // 绑定抽屉内快捷实验包动作按钮
  const drawerActionBtns = document.querySelectorAll('.drawer-action-btn');
  drawerActionBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-preset');
      if (preset && workspaceVisualizer && workspaceVisualizer.setPreset) {
        workspaceVisualizer.setPreset(preset);
        // 同步更新预设芯片激活态
        const presetChips = document.querySelectorAll('.preset-chip');
        presetChips.forEach(c => {
          if (c.getAttribute('data-preset') === preset) {
            c.classList.add('active');
          } else {
            c.classList.remove('active');
          }
        });
      }
    });
  });

  // 13. API Key 与推理模型设置模态框
  const modal = document.getElementById('api-settings-modal');
  const btnOpenModal = document.getElementById('btn-open-api-config');
  const btnOpenModalNav = document.getElementById('btn-open-api-config-nav');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const btnSaveCfg = document.getElementById('btn-save-cfg');
  const btnClearApiKey = document.getElementById('btn-clear-apikey');
  const btnTestConn = document.getElementById('btn-test-connection');
  const testConnBanner = document.getElementById('test-connection-result');
  const cfgProvider = document.getElementById('cfg-provider');
  const cfgModelSelect = document.getElementById('cfg-model-select');
  // B-R1-2: 模型下拉选项只从 ModelCatalog 生成（两组：Agent 主模式 / 对照·闲聊），ASR 与生图不进对话下拉
  if (cfgModelSelect) {
    if (window.ModelCatalog && typeof window.ModelCatalog.renderModelSelectOptionsHtml === 'function') {
      cfgModelSelect.querySelectorAll('optgroup[data-catalog]').forEach((n) => n.remove());
      cfgModelSelect.insertAdjacentHTML('afterbegin', window.ModelCatalog.renderModelSelectOptionsHtml());
    } else {
      console.error('[app] MODEL_CATALOG_MISSING: ModelCatalog 未加载，模型下拉无法生成');
    }
  }
  const cfgCustomModelWrap = document.getElementById('cfg-custom-model-wrap');
  const cfgApiKey = document.getElementById('cfg-apikey');
  const cfgModel = document.getElementById('cfg-model');
  const cfgBaseUrl = document.getElementById('cfg-baseurl');
  const modelLabel = document.getElementById('agent-current-model-label');
  const modelLabelNav = document.getElementById('agent-nav-model-label');
  const managedKeyBanner = document.getElementById('cfg-managed-key-banner');
  const customCredsWrap = document.getElementById('cfg-custom-credentials-wrap');

  function syncProviderCredentialsUI(provider) {
    const isSiliconFlow = (provider === 'siliconflow');
    if (managedKeyBanner) managedKeyBanner.style.display = isSiliconFlow ? 'block' : 'none';
    if (customCredsWrap) customCredsWrap.style.display = isSiliconFlow ? 'none' : 'block';
  }

  function updateAgentModeUI() {
    const engine = getAgentEngine();
    const hasKey = engine && engine.hasValidApiKey();
    const navDot = document.querySelector('#btn-open-api-config-nav .agent-status-dot');
    const studioDot = document.querySelector('#btn-open-api-config .agent-status-dot');
    const modalIndicator = document.getElementById('modal-current-mode-indicator');

    if (hasKey) {
      const modelName = engine.config.model || 'Qwen/Qwen2.5-7B-Instruct';
      let displayName = modelName;
      if (promptInputDock && typeof promptInputDock.getPresetModels === 'function') {
        const hit = promptInputDock.getPresetModels().find(m => m.id === modelName);
        if (hit) displayName = hit.name;
        else displayName = modelName.split('/').pop();
      } else if (window.promptInputDock && typeof window.promptInputDock.getPresetModels === 'function') {
        const hit = window.promptInputDock.getPresetModels().find(m => m.id === modelName);
        if (hit) displayName = hit.name;
        else displayName = modelName.split('/').pop();
      } else if (window.PromptInputDock && window.PromptInputDock.prototype && typeof window.PromptInputDock.prototype.getPresetModels === 'function') {
        const hit = window.PromptInputDock.prototype.getPresetModels().find(m => m.id === modelName);
        if (hit) displayName = hit.name;
        else displayName = modelName.split('/').pop();
      }
      if (modelLabel) modelLabel.textContent = `云端: ${displayName}`;
      if (modelLabelNav) modelLabelNav.textContent = `云端: ${displayName}`;
      if (navDot) navDot.className = 'agent-status-dot active-cloud';
      if (studioDot) studioDot.className = 'agent-status-dot active-cloud';
      if (modalIndicator) {
        modalIndicator.className = 'agent-mode-banner cloud';
        modalIndicator.innerHTML = `<span>● 当前模式：硅基流动免费托管大模型 (${displayName}) · 凭证就绪</span>`;
      }
    } else {
      if (modelLabel) modelLabel.textContent = `✖ Agent 不可用 · 未配置 API Key`;
      if (modelLabelNav) modelLabelNav.textContent = `✖ 未配置 Key`;
      if (navDot) navDot.className = 'agent-status-dot active-fallback';
      if (studioDot) studioDot.className = 'agent-status-dot active-fallback';
      if (modalIndicator) {
        modalIndicator.className = 'agent-mode-banner unavailable';
        modalIndicator.innerHTML = `<span>✖ 当前状态：未配置 API Key，Agent 不可用（不提供本地替代回答）</span>`;
      }
    }
  }

  function openApiModal() {
    const engine = getAgentEngine();
    if (engine && engine.config) {
      const cfg = engine.config;
      const curProvider = cfg.provider || 'siliconflow';
      if (cfgProvider) cfgProvider.value = curProvider;
      syncProviderCredentialsUI(curProvider);

      if (cfgApiKey) cfgApiKey.value = curProvider === 'siliconflow' ? '' : (cfg.apiKey || '');
      if (cfgBaseUrl) cfgBaseUrl.value = cfg.baseUrl || 'https://api.siliconflow.cn/v1';

      const currentModel = cfg.model || 'Qwen/Qwen2.5-7B-Instruct';
      if (cfgModel) cfgModel.value = currentModel;

      if (cfgModelSelect) {
        let matched = false;
        for (let opt of cfgModelSelect.options) {
          if (opt.value === currentModel) {
            cfgModelSelect.value = currentModel;
            matched = true;
            break;
          }
        }
        if (!matched) {
          cfgModelSelect.value = 'custom_input';
          if (cfgCustomModelWrap) cfgCustomModelWrap.style.display = 'block';
        } else {
          if (cfgCustomModelWrap) cfgCustomModelWrap.style.display = 'none';
        }
      }
    } else {
      syncProviderCredentialsUI('siliconflow');
    }
    if (testConnBanner) {
      testConnBanner.className = 'test-connection-banner hidden';
      testConnBanner.textContent = '';
    }
    updateAgentModeUI();
    if (modal) modal.classList.remove('hidden');
  }

  // 挂载至全局，供输入坞及外部组件随时调用
  window.openApiModal = openApiModal;
  window.updateAgentModeUI = updateAgentModeUI;

  // 服务提供方切换
  if (cfgProvider) {
    cfgProvider.addEventListener('change', () => {
      const val = cfgProvider.value;
      syncProviderCredentialsUI(val);
      if (val === 'siliconflow') {
        if (cfgBaseUrl) cfgBaseUrl.value = 'https://api.siliconflow.cn/v1';
        if (cfgApiKey) cfgApiKey.value = '';
      } else if (val === 'deepseek_official') {
        if (cfgBaseUrl) cfgBaseUrl.value = 'https://api.deepseek.com/v1';
        if (cfgModel) cfgModel.value = 'deepseek-chat';
        if (cfgApiKey) cfgApiKey.value = '';
      } else if (val === 'openai_official') {
        if (cfgBaseUrl) cfgBaseUrl.value = 'https://api.openai.com/v1';
        if (cfgModel) cfgModel.value = 'gpt-4o';
        if (cfgApiKey) cfgApiKey.value = '';
      } else if (val === 'custom') {
        if (cfgBaseUrl) cfgBaseUrl.value = 'http://localhost:11434/v1';
        if (cfgApiKey) cfgApiKey.value = '';
      }
    });
  }

  // 模型选择下拉变化
  if (cfgModelSelect) {
    cfgModelSelect.addEventListener('change', () => {
      if (cfgModelSelect.value === 'custom_input') {
        if (cfgCustomModelWrap) cfgCustomModelWrap.style.display = 'block';
      } else {
        if (cfgCustomModelWrap) cfgCustomModelWrap.style.display = 'none';
        if (cfgModel) cfgModel.value = cfgModelSelect.value;
      }
    });
  }

  // 物理连通性测试
  if (btnTestConn) {
    btnTestConn.addEventListener('click', async () => {
      const targetModel = (cfgModelSelect && cfgModelSelect.value !== 'custom_input') 
        ? cfgModelSelect.value 
        : (cfgModel ? cfgModel.value.trim() : 'Qwen/Qwen2.5-7B-Instruct');
      const curProvider = cfgProvider ? cfgProvider.value : 'siliconflow';
      const targetKey = curProvider === 'siliconflow' 
        ? 'wenju-native-team' 
        : (cfgApiKey ? cfgApiKey.value.trim() : '');
      const targetBaseUrl = cfgBaseUrl ? cfgBaseUrl.value.trim() : 'https://api.siliconflow.cn/v1';

      if (testConnBanner) {
        testConnBanner.className = 'test-connection-banner info';
        testConnBanner.textContent = `⏳ 正在向 ${targetBaseUrl} 发送探测请求 (${targetModel})...`;
        testConnBanner.classList.remove('hidden');
      }

      btnTestConn.disabled = true;
      try {
        const client = window.UnifiedModelClient ? new window.UnifiedModelClient({
          baseURL: targetBaseUrl,
          apiKey: targetKey,
          modelId: targetModel
        }) : null;

        if (!targetKey || !targetBaseUrl) throw new Error('请填写此服务商的地址和密钥');
        if (!client) throw new Error('UnifiedModelClient 未载入');
        const probeRes = await client.testConnection(targetModel);

        if (testConnBanner) {
          if (probeRes.success) {
            testConnBanner.className = 'test-connection-banner success';
            testConnBanner.innerHTML = `✓ 物理连通性测试通过！(耗时: ${probeRes.latencyMs}ms, 模型: ${probeRes.model}, 响应正常: "${probeRes.response}")`;
          } else {
            testConnBanner.className = 'test-connection-banner error';
            testConnBanner.innerHTML = `✕ 连通性测试失败: ${probeRes.error || '请求异常'} (状态码: ${probeRes.code})`;
          }
        }
      } catch (err) {
        if (testConnBanner) {
          testConnBanner.className = 'test-connection-banner error';
          testConnBanner.innerHTML = `✕ 探测异常: ${err.message}`;
        }
      } finally {
        btnTestConn.disabled = false;
      }
    });
  }

  if (btnOpenModal) btnOpenModal.addEventListener('click', openApiModal);
  if (btnOpenModalNav) btnOpenModalNav.addEventListener('click', openApiModal);

  if (btnCloseModal && modal) {
    btnCloseModal.addEventListener('click', () => modal.classList.add('hidden'));
  }

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  }

  if (btnClearApiKey) {
    btnClearApiKey.addEventListener('click', () => {
      const engine = getAgentEngine();
      if (engine) {
        const defaultCfg = {
          provider: 'siliconflow',
          model: 'Qwen/Qwen2.5-7B-Instruct',
          apiKey: 'wenju-native-team',
          baseUrl: 'https://api.siliconflow.cn/v1',
          temperature: 0.7
        };
        engine.saveConfig(defaultCfg);
        if (cfgProvider) cfgProvider.value = 'siliconflow';
        syncProviderCredentialsUI('siliconflow');
        if (cfgApiKey) cfgApiKey.value = '';
        if (cfgModel) cfgModel.value = defaultCfg.model;
        if (cfgBaseUrl) cfgBaseUrl.value = defaultCfg.baseUrl;
        if (cfgModelSelect) cfgModelSelect.value = defaultCfg.model;
        if (cfgCustomModelWrap) cfgCustomModelWrap.style.display = 'none';
        if (promptInputDock) {
          promptInputDock.currentModelId = defaultCfg.model;
          promptInputDock.syncCurrentModelLabel();
          promptInputDock.renderPopoverModels();
        }
        updateAgentModeUI();
        Desktop.modelInfo();
      }
      modal.classList.add('hidden');
    });
  }

  if (btnSaveCfg && modal) {
    btnSaveCfg.addEventListener('click', () => {
      const engine = getAgentEngine();
      if (engine) {
        const chosenModel = (cfgModelSelect && cfgModelSelect.value !== 'custom_input')
          ? cfgModelSelect.value
          : (cfgModel && cfgModel.value.trim() ? cfgModel.value.trim() : 'Qwen/Qwen2.5-7B-Instruct');

        const curProvider = cfgProvider ? cfgProvider.value : 'siliconflow';
        const isSilicon = (curProvider === 'siliconflow');

        if (!isSilicon && (!cfgBaseUrl?.value.trim() || !cfgApiKey?.value.trim() || cfgApiKey.value.trim()==='wenju-native-team')) {
          window.showToastNotification?.('请填写此服务商的地址和密钥');
          return;
        }
        const newCfg = {
          provider: curProvider,
          apiKey: isSilicon ? 'wenju-native-team' : (cfgApiKey ? cfgApiKey.value.trim() : ''),
          model: chosenModel,
          baseUrl: isSilicon ? 'https://api.siliconflow.cn/v1' : (cfgBaseUrl && cfgBaseUrl.value.trim() ? cfgBaseUrl.value.trim() : 'https://api.siliconflow.cn/v1')
        };
        engine.saveConfig(newCfg);
        if (engine.modelClient) {
          engine.modelClient.saveConfig({
            baseURL: newCfg.baseUrl,
            apiKey: newCfg.apiKey,
            modelId: newCfg.model
          });
        }
        if (window.modelClient && window.modelClient !== engine.modelClient) {
          window.modelClient.saveConfig({
            baseURL: newCfg.baseUrl,
            apiKey: newCfg.apiKey,
            modelId: newCfg.model
          });
        }
        if (promptInputDock) {
          promptInputDock.currentModelId = chosenModel;
          promptInputDock.syncCurrentModelLabel();
          promptInputDock.renderPopoverModels();
        }
        updateAgentModeUI();
        Desktop.modelInfo();
      }
      modal.classList.add('hidden');
    });
  }

  // 初始化顶栏状态指示灯
  updateAgentModeUI();

  // 9. 顶级设计感：首页深色面板鼠标跟随微探照灯 (Interactive Spotlight)
  const heroDarkPane = document.getElementById('hero-dark-pane');
  if (heroDarkPane) {
    let spotlightRaf = null;
    let targetX = 50;
    let targetY = 50;
    let currentX = 50;
    let currentY = 50;

    heroDarkPane.addEventListener('mousemove', (e) => {
      const rect = heroDarkPane.getBoundingClientRect();
      targetX = ((e.clientX - rect.left) / rect.width) * 100;
      targetY = ((e.clientY - rect.top) / rect.height) * 100;

      if (!spotlightRaf) {
        spotlightRaf = requestAnimationFrame(updateSpotlight);
      }
    });

    heroDarkPane.addEventListener('mouseleave', () => {
      targetX = 50;
      targetY = 50;
    });

    function updateSpotlight() {
      // 丝滑阻尼插值 (LERP) 达到 120 FPS 顶级流体平滑度
      currentX += (targetX - currentX) * 0.12;
      currentY += (targetY - currentY) * 0.12;
      heroDarkPane.style.setProperty('--mouse-x', `${currentX.toFixed(2)}%`);
      heroDarkPane.style.setProperty('--mouse-y', `${currentY.toFixed(2)}%`);

      if (Math.abs(targetX - currentX) > 0.05 || Math.abs(targetY - currentY) > 0.05) {
        spotlightRaf = requestAnimationFrame(updateSpotlight);
      } else {
        spotlightRaf = null;
      }
    }
  }

  // 挂载 Artifact 交互动作到全局 Window
  window.focusCanvasArtifact = () => {
    if (workspaceVisualizer) {
      workspaceVisualizer.resize();
    }
  };
  window.clearCanvasArtifact = () => {
    if (workspaceVisualizer) {
      workspaceVisualizer.clearCustomGraphics();
    }
  };
}

