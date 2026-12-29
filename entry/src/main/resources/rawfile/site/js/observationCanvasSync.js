/**
 * M1 刀①：Observation → 画布/同屏 Oracle 回流
 * 真能力：状态可变 ∧ Observation/UI 同一终态
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    const api = factory();
    root.applyObservationToCanvas = api.applyObservationToCanvas;
    root.normalizeMatrix2x2 = api.normalizeMatrix2x2;
    root.readOracleMatrixB = api.readOracleMatrixB;
  }
})(typeof window !== 'undefined' ? window : global, function () {
  function normalizeMatrix2x2(input) {
    if (!input) return null;
    if (Array.isArray(input) && Array.isArray(input[0])) {
      const a = Number(input[0][0]);
      const b = Number(input[0][1]);
      const c = Number(input[1][0]);
      const d = Number(input[1][1]);
      if ([a, b, c, d].some((x) => Number.isNaN(x))) return null;
      return { a, b, c, d, elements: [[a, b], [c, d]] };
    }
    if (typeof input === 'object') {
      const a = Number(input.a);
      const b = Number(input.b);
      const c = Number(input.c);
      const d = Number(input.d);
      if ([a, b, c, d].some((x) => Number.isNaN(x))) return null;
      return { a, b, c, d, elements: [[a, b], [c, d]] };
    }
    return null;
  }

  function matricesEqual(m1, m2, eps) {
    const e = eps == null ? 1e-6 : eps;
    return (
      Math.abs(m1.a - m2.a) < e &&
      Math.abs(m1.b - m2.b) < e &&
      Math.abs(m1.c - m2.c) < e &&
      Math.abs(m1.d - m2.d) < e
    );
  }

  function detOf(m) {
    return m.a * m.d - m.b * m.c;
  }

  function rankOf(m) {
    const det = detOf(m);
    if (Math.abs(det) > 1e-6) return 2;
    if (
      Math.abs(m.a) < 1e-6 &&
      Math.abs(m.b) < 1e-6 &&
      Math.abs(m.c) < 1e-6 &&
      Math.abs(m.d) < 1e-6
    ) {
      return 0;
    }
    return 1;
  }

  function writeOracleDom(payload) {
    if (typeof document === 'undefined') return { wrote: false };
    let el = document.getElementById('studio-oracle-matrix-b');
    if (!el) {
      const host = document.getElementById('nullspace-dynamic-expr');
      if (host && host.parentElement) {
        el = document.createElement('div');
        el.id = 'studio-oracle-matrix-b';
        el.className = 'studio-oracle-matrix-b subspace-live-banner';
        host.parentElement.insertBefore(el, host.nextSibling);
      }
    }
    if (!el) return { wrote: false };
    if (payload && payload.matrixB) {
      const B = payload.matrixB;
      el.style.display = '';
      el.innerHTML =
        '<span style="font-weight:700;color:#0ea5e9;">同屏 Oracle · 反例 B</span> = [[' +
        B.a.toFixed(3) +
        ', ' +
        B.b.toFixed(3) +
        '], [' +
        B.c.toFixed(3) +
        ', ' +
        B.d.toFixed(3) +
        ']]' +
        (payload.proof ? ' · ' + payload.proof : '');
      return { wrote: true, text: el.textContent };
    }
    if (payload && payload.kind === 'nullspace') {
      el.style.display = '';
      const nb = payload.nullBasis && payload.nullBasis[0];
      el.innerHTML =
        '<span style="font-weight:700;color:#ec4899;">同屏 Oracle · 核空间</span> rank=' +
        payload.rank +
        ' det=' +
        Number(payload.det).toFixed(3) +
        (nb
          ? ' Null≈Span{[' + Number(nb[0]).toFixed(3) + ', ' + Number(nb[1]).toFixed(3) + ']}'
          : '');
      return { wrote: true, text: el.textContent };
    }
    return { wrote: false };
  }

  function readOracleMatrixB(visualizer) {
    if (visualizer && visualizer.oracleMatrixB) {
      return normalizeMatrix2x2(visualizer.oracleMatrixB);
    }
    if (typeof document !== 'undefined') {
      const el = document.getElementById('studio-oracle-matrix-b');
      if (el && el.dataset && el.dataset.bJson) {
        try {
          return normalizeMatrix2x2(JSON.parse(el.dataset.bJson));
        } catch (e) {
          return null;
        }
      }
    }
    return null;
  }

  /**
   * @param {object|null} visualizer Workspace2DVisualizer-like
   * @param {object} observation
   * @returns {object} canvasSync report
   */
  function applyObservationToCanvas(visualizer, observation) {
    const obs = observation || {};
    const kind = obs.kind || 'generic';

    if (!visualizer) {
      return {
        applied: false,
        reason: 'no_visualizer',
        oracleBReadable: false,
        finalMatrix: null
      };
    }

    const matrixA = normalizeMatrix2x2(obs.matrixA || obs.finalMatrix || obs.matrix);
    const matrixB = normalizeMatrix2x2(obs.matrixB);

    if (matrixA && typeof visualizer.setMatrix === 'function') {
      visualizer.setMatrix({ a: matrixA.a, b: matrixA.b, c: matrixA.c, d: matrixA.d });
    } else if (matrixA && visualizer.matrix) {
      visualizer.matrix.a = matrixA.a;
      visualizer.matrix.b = matrixA.b;
      visualizer.matrix.c = matrixA.c;
      visualizer.matrix.d = matrixA.d;
      if (typeof visualizer.render === 'function') visualizer.render();
      if (typeof visualizer.updateHUD === 'function') visualizer.updateHUD();
    }

    if (kind === 'nullspace' || obs.highlight === 'kernel') {
      visualizer.activeSubspaceHighlight = 'kernel';
    }

    let oracleBReadable = false;
    if (kind === 'counterexample' || matrixB) {
      if (!matrixB) {
        return {
          applied: false,
          reason: 'missing_matrix_b',
          oracleBReadable: false,
          finalMatrix: typeof visualizer.getMatrix === 'function' ? visualizer.getMatrix() : visualizer.matrix || null
        };
      }
      visualizer.oracleMatrixB = { a: matrixB.a, b: matrixB.b, c: matrixB.c, d: matrixB.d };
      if (typeof visualizer.render === 'function') visualizer.render();
      const dom = writeOracleDom({ matrixB, proof: obs.proof, kind: 'counterexample' });
      if (typeof document !== 'undefined') {
        const el = document.getElementById('studio-oracle-matrix-b');
        if (el) {
          el.dataset.bJson = JSON.stringify([[matrixB.a, matrixB.b], [matrixB.c, matrixB.d]]);
        }
      }
      oracleBReadable = !!(visualizer.oracleMatrixB && dom.wrote);
    }

    let nonCeDom = { wrote: false };
    if (kind === 'nullspace') {
      nonCeDom = writeOracleDom({
        kind: 'nullspace',
        det: obs.det != null ? obs.det : matrixA ? detOf(matrixA) : null,
        rank: obs.rank != null ? obs.rank : matrixA ? rankOf(matrixA) : null,
        nullBasis: obs.nullBasis || []
      });
      visualizer.oracleNullspace = {
        det: obs.det,
        rank: obs.rank,
        nullBasis: obs.nullBasis || []
      };
    }

    const finalMatrix =
      typeof visualizer.getMatrix === 'function' ? visualizer.getMatrix() : visualizer.matrix ? { ...visualizer.matrix } : null;

    let matched = true;
    if (matrixA && finalMatrix) {
      matched = matricesEqual(matrixA, finalMatrix);
    }

    if (typeof visualizer.render === 'function') visualizer.render();
    if (typeof visualizer.updateHUD === 'function') visualizer.updateHUD();

    return {
      applied: true,
      kind,
      finalMatrix,
      matrixA: matrixA,
      matrixB: matrixB,
      // B3 / N1：反例以外分支不再恒真 —— 只有矩阵真的写入且终态一致（applied && matched）、并且同屏 Oracle DOM 确有写入时才为 true
      oracleBReadable: kind === 'counterexample' || matrixB ? oracleBReadable : !!(matrixA && matched && nonCeDom.wrote),
      matched,
      det: finalMatrix ? detOf(finalMatrix) : null,
      rank: finalMatrix ? rankOf(finalMatrix) : null,
      highlight: visualizer.activeSubspaceHighlight || null
    };
  }

  return {
    applyObservationToCanvas,
    normalizeMatrix2x2,
    readOracleMatrixB,
    matricesEqual,
    detOf,
    rankOf
  };
});
