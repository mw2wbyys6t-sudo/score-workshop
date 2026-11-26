/**
 * WebGL 可用性纯 guard（Phase 8）：SSR/node 无 document 时安全返回 false，
 * 浏览器探测 webgl2/webgl 上下文；任何异常（驱动禁用、隐私模式）都视为不可用。
 */

export const WEBGL_UNSUPPORTED_MESSAGE =
  "当前浏览器或设备不支持 WebGL，无法显示 3D 乐器舞台。您仍可使用下方试听按钮、乐谱与播放功能；建议更换支持 WebGL 的现代浏览器或开启硬件加速。";

export const WEBGL_CONTEXT_LOST_MESSAGE =
  "WebGL 上下文丢失（通常因显卡驱动重置或系统内存不足），3D 舞台已暂停。点击重试可重新加载舞台；若反复出现请刷新页面或关闭其他占用显卡的标签页。";

export function isWebGLAvailable(): boolean {
  try {
    if (typeof document === "undefined" || typeof document.createElement !== "function") return false;
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}