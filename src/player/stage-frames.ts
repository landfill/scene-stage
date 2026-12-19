export function softwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  return /swiftshader|llvmpipe|software|basic render/i.test(gpu);
}

/** Prepare the work immediately, but keep hidden frames out of the deck's power-on
 * animation. Software WebGL can also block the controls if frames queue up. */
export function stageFrames(
  screenReady: Promise<unknown> | undefined,
  gl: WebGL2RenderingContext | null,
  draw: FrameRequestCallback,
) {
  const throttle = gl && softwareRenderer(gl);
  let fence: WebGLSync | null = null;
  let raf = 0;
  let stopped = false;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (gl && fence) {
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return;
      gl.deleteSync(fence);
      fence = null;
    }
    draw(now);
    if (gl && throttle && !stopped) fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  };
  const start = () => {
    if (!stopped) raf = requestAnimationFrame(frame);
  };
  if (screenReady) screenReady.then(start);
  else start();
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    if (fence) gl?.deleteSync(fence);
    fence = null;
  };
}
