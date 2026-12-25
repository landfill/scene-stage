// 거리 한 프레임의 GPU 일감 검사: 시간은 기기마다 달라 재지 않고, 실제로 넘긴 셰이더와 버퍼 모으기 횟수를 센다.
import { test, expect } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });
test.skip(({ isMobile }) => isMobile, '품질을 주소로 고정하므로 한 화면에서만 확인한다');

test('높음 품질은 닿지 않는 빛의 계산을 건너뛰고, 여러 표본 버퍼를 프레임마다 색만 한 번 모은다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    const cost = (window.__cost = { lit: 0, skips: 0, frames: 0, color: 0, depth: 0 });
    const P = WebGL2RenderingContext.prototype;
    const { getExtension, shaderSource, blitFramebuffer, bindFramebuffer, drawArrays, drawElements } = P;
    // 확장이 있으면 드라이버가 자동으로 모아 blit 호출이 없다. 여기서는 직접 모으는 경로를 검사한다.
    P.getExtension = function (name) {
      return name === 'WEBGL_multisampled_render_to_texture' ? null : getExtension.call(this, name);
    };
    let target = null;
    P.shaderSource = function (shader, text) {
      if (text.includes('void RE_Direct_Physical(')) {
        cost.lit++;
        if (/void RE_Direct_Physical\([^)]*\)\s*\{\s*if \( ! directLight\.visible \) return;/.test(text)) cost.skips++;
      }
      return shaderSource.call(this, shader, text);
    };
    P.bindFramebuffer = function (kind, fb) {
      if (kind !== this.READ_FRAMEBUFFER) target = fb;
      return bindFramebuffer.call(this, kind, fb);
    };
    P.blitFramebuffer = function (...a) {
      if (a[8] & this.COLOR_BUFFER_BIT) cost.color++;
      if (a[8] & this.DEPTH_BUFFER_BIT) cost.depth++;
      return blitFramebuffer.apply(this, a);
    };
    // 화면에 바로 그리는 것은 마지막 출력 패스 한 번뿐이다
    P.drawArrays = function (...a) { if (!target) cost.frames++; return drawArrays.apply(this, a); };
    P.drawElements = function (...a) { if (!target) cost.frames++; return drawElements.apply(this, a); };
  });
  await page.goto('/?shot=entry&q=high');
  await expect(page.locator('#street')).toHaveAttribute('data-shot', 'ready', { timeout: 60_000 });
  const cost = await page.evaluate(() => ({ ...window.__cost }));

  expect(cost.lit).toBeGreaterThan(0);
  expect(cost.skips).toBe(cost.lit);
  expect(cost.frames).toBeGreaterThan(0);
  expect(cost.color).toBe(cost.frames);
  expect(cost.depth).toBe(0);
  expect(errors).toEqual([]);
});
