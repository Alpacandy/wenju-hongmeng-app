/**
 * 问矩 · 错误码唯一定义处 (B3 · 监工裁定：错误码只准在一处统一定义)
 * 所有 js/ 源码一律从这里引用错误码常量，不得另起同名字符串字面量定义。
 * UMD：浏览器挂 window.ErrorCodes（index.html 中必须先于任何引用它的脚本加载）；Node 走 module.exports。
 */
(function (root, factory) {
  const codes = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = codes;
  if (root) root.ErrorCodes = codes;
})(typeof window !== 'undefined' ? window : null, function () {
  const codes = {
    // —— Agent 引擎 / 云端链路 ——
    NO_API_KEY: 'NO_API_KEY',
    CLOUD_ERROR: 'CLOUD_ERROR',
    LOCAL_ERROR: 'LOCAL_ERROR',
    AUTH_401: 'AUTH_401',
    MODEL_NO_TOOLCALL: 'MODEL_NO_TOOLCALL',
    TOOL_ARGS_INVALID: 'TOOL_ARGS_INVALID',
    SKILL_LOAD_FAILED: 'SKILL_LOAD_FAILED',
    NO_SILENT_FALLBACK: 'NO_SILENT_FALLBACK',
    NO_MCP_SERVER: 'NO_MCP_SERVER',
    // —— PECHDT 防剧透门禁（非模型回答） ——
    PECHDT_GATE: 'PECHDT_GATE',
    // —— 画布 / 同屏 Oracle ——
    CANVAS_REQUIRED: 'CANVAS_REQUIRED',
    INVALID_TARGET_MATRIX: 'INVALID_TARGET_MATRIX',
    NO_VISUALIZER: 'NO_VISUALIZER',
    NO_DISPATCH_AGENT_TRANSFORM: 'NO_DISPATCH_AGENT_TRANSFORM',
    TWEEN_WATCHDOG_TIMEOUT: 'TWEEN_WATCHDOG_TIMEOUT',
    CANVAS_SYNC_MISMATCH: 'CANVAS_SYNC_MISMATCH',
    CANVAS_SYNC_B_NOT_READABLE: 'CANVAS_SYNC_B_NOT_READABLE',
    // —— 反例构造 Skill ——
    MATH_ENGINE_UNAVAILABLE: 'MATH_ENGINE_UNAVAILABLE',
    INVALID_TARGET_PROPERTY: 'INVALID_TARGET_PROPERTY',
    INVALID_MATRIX_DIMENSIONS: 'INVALID_MATRIX_DIMENSIONS',
    INVALID_MATRIX_ELEMENTS: 'INVALID_MATRIX_ELEMENTS',
    INVERTIBLE_MATRIX_NO_KERNEL: 'INVERTIBLE_MATRIX_NO_KERNEL',
    SINGULAR_MATRIX_NO_INVERSE: 'SINGULAR_MATRIX_NO_INVERSE',
    SCALAR_MATRIX_CENTRAL: 'SCALAR_MATRIX_CENTRAL',
    UNHANDLED_PROPERTY: 'UNHANDLED_PROPERTY',
    EXECUTION_EXCEPTION: 'EXECUTION_EXCEPTION'
  };
  return Object.freeze(codes);
});
