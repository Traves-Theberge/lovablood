// Drives the built experiment in a real browser: drags the cube with mouse and touch, presses keys,
// resets, hides and shows the canvas, loses and remounts its context, and checks the canvas contract
// (default size without CSS, modifier keys, focus, wheel normalisation, roles and the WebGL2 fallback).
// Needs Playwright (same as tests/*.mjs) or PLAYWRIGHT_MODULE pointing at playwright-core, and
// optionally CHROME for the browser executable.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
if (!existsSync(join(here, 'dist', 'public', 'app.wasm'))) {
  console.error('No build found. Run: sh experiments/webgl/build.sh')
  process.exit(1)
}
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const port = 20000 + Math.floor(Math.random() * 12000)
const server = spawn(process.execPath, [join(here, 'serve.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((done, fail) => {
  let out = ''
  server.stdout.on('data', chunk => { out += chunk; if (out.includes(`http://127.0.0.1:${port}`)) done() })
  server.on('exit', code => fail(new Error(`server exited ${code}`)))
})
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {})
const errors = []
const url = `http://127.0.0.1:${port}/`
const watch = page => {
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
}
const ready = page => page.waitForFunction(() => {
  const c = document.querySelector('canvas')
  return c && c.width > 300 && c.height > 100 && (document.querySelector('.fallback')?.textContent ?? '') === ''
})
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 850 } })
  watch(page)
  const messages = []
  page.on('console', m => messages.push(m.text()))
  await page.goto(url)
  await ready(page)
  assert.equal(await page.locator('canvas').getAttribute('role'), 'img')
  assert.equal(await page.locator('canvas').getAttribute('tabindex'), '0')
  assert.equal(await page.locator('.fallback').getAttribute('aria-live'), 'polite')
  assert.equal(await page.locator('.fallback').getAttribute('aria-atomic'), 'true')
  await page.evaluate(() => {
    window.__scene = document.querySelector('canvas')
    window.__sceneCtx = window.__scene.getContext('webgl2')
  })
  assert.ok(await page.evaluate(() => window.__sceneCtx instanceof WebGL2RenderingContext), 'WebGL2 context was not created')
  const shot = async () => await page.locator('canvas').screenshot()
  const start = await shot()
  assert.ok(start.length > 1000, 'the first frame looks empty')

  // Mouse drag turns the cube.
  const box = await page.locator('canvas').boundingBox()
  const x = box.x + box.width * 0.5, y = box.y + box.height * 0.5
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 120, y + 70, { steps: 12 })
  await page.mouse.up()
  await page.waitForTimeout(80)
  const dragged = await shot()
  assert.ok(!start.equals(dragged), 'the picture did not change after a mouse drag')
  assert.ok(await page.evaluate(() => window.__scene === document.querySelector('canvas') && window.__scene.isConnected), 'the canvas was replaced by the redraw')
  assert.ok(await page.evaluate(() => window.__scene.getContext('webgl2') === window.__sceneCtx), 'the WebGL context was replaced by the redraw')

  // A key also turns it.
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(80)
  const keyed = await shot()
  assert.ok(!dragged.equals(keyed), 'the picture did not change after a key')

  // Reset restores the starting view.
  await page.getByRole('button', { name: 'Reset view' }).click()
  await page.waitForTimeout(80)
  const reset = await shot()
  assert.ok(!keyed.equals(reset), 'Reset view did not repaint')

  // Hide and show: the picture comes back on a new canvas and a new WebGL2 context, with no stale-handle draw.
  await page.getByRole('button', { name: 'Hide scene' }).click()
  await page.waitForFunction(() => !document.querySelector('canvas'))
  assert.equal(await page.locator('canvas').count(), 0)
  await page.getByRole('button', { name: 'Show scene' }).click()
  await ready(page)
  await page.waitForTimeout(120)
  const shown = await shot()
  assert.ok(reset.equals(shown), 'the picture did not come back after Hide and Show')
  const fresh = await page.evaluate(() => {
    const c = document.querySelector('canvas')
    const ctx = c.getContext('webgl2')
    const isFresh = c !== window.__scene && ctx !== window.__sceneCtx
    window.__scene = c
    window.__sceneCtx = ctx
    return isFresh
  })
  assert.ok(fresh, 'Show did not make a new canvas and WebGL2 context')

  // A lost context is reported in words, and Hide/Show remounts it.
  const lost = await page.evaluate(() => {
    const c = document.querySelector('canvas')
    const ext = c.getContext('webgl2').getExtension('WEBGL_lose_context')
    if (!ext) return false
    ext.loseContext()
    return true
  })
  assert.ok(lost, 'WEBGL_lose_context is unavailable')
  await page.getByText('The 3D view lost its graphics context. Reload the page, or hide and show the scene, to see it again.').waitFor()
  await page.getByRole('button', { name: 'Hide scene' }).click()
  await page.waitForFunction(() => !document.querySelector('canvas'))
  await page.getByRole('button', { name: 'Show scene' }).click()
  await ready(page)
  await page.waitForTimeout(120)
  assert.ok(reset.equals(await shot()), 'the cube did not come back after the lost context was remounted')
  await page.evaluate(() => {
    window.__scene = document.querySelector('canvas')
    window.__sceneCtx = window.__scene.getContext('webgl2')
  })

  // Ctrl, Meta and Alt combinations are not sent; Shift still is.
  await page.locator('canvas').focus()
  await page.keyboard.press('r')
  await page.waitForTimeout(80)
  const unmodified = await shot()
  const notCancelled = await page.evaluate(() => {
    const c = document.querySelector('canvas')
    c.focus()
    return [
      { key: 'a', ctrlKey: true },
      { key: '-', ctrlKey: true },
      { key: 'a', metaKey: true },
      { key: 'ArrowLeft', altKey: true },
    ].map(init => c.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })))
  })
  assert.ok(notCancelled.every(v => v === true), 'a canvas cancelled a modifier shortcut')
  await page.waitForTimeout(80)
  assert.ok(unmodified.equals(await shot()), 'a modifier key moved the cube')
  await page.evaluate(() => {
    const c = document.querySelector('canvas')
    c.focus()
    c.dispatchEvent(new KeyboardEvent('keydown', { key: '+', shiftKey: true, bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(80)
  assert.ok(!unmodified.equals(await shot()), 'Shift and + did not reach the canvas')
  assert.ok(!messages.some(t => /no valid shader program|INVALID_OPERATION/i.test(t)), `stale WebGL handles: ${messages.join('; ')}`)

  // A touch drag turns it too (CDP touch events become pointer events in Chromium).
  const touchPage = await browser.newPage({ viewport: { width: 1100, height: 850 }, hasTouch: true })
  watch(touchPage)
  await touchPage.goto(url)
  await ready(touchPage)
  const touchStart = await touchPage.locator('canvas').screenshot()
  const tbox = await touchPage.locator('canvas').boundingBox()
  const tx = tbox.x + tbox.width * 0.5, ty = tbox.y + tbox.height * 0.5
  const cdp = await touchPage.context().newCDPSession(touchPage)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty, id: 1 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx + 110, y: ty + 60, id: 1 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await touchPage.waitForTimeout(100)
  const touchEnd = await touchPage.locator('canvas').screenshot()
  assert.ok(!touchStart.equals(touchEnd), 'the picture did not change after a touch drag')
  await touchPage.close()

  // Without CSS the canvas still has a size that settles, at pixel ratios 1, 1.5 and 2.
  for (const ratio of [1, 1.5, 2]) {
    const plain = await browser.newPage({ viewport: { width: 1100, height: 850 }, deviceScaleFactor: ratio })
    watch(plain)
    await plain.route('**/style.css', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
    await plain.goto(url)
    await plain.waitForFunction(() => {
      const c = document.querySelector('canvas')
      return c && c.width > 300 && c.height > 100
    })
    const measure = () => plain.evaluate(() => {
      const c = document.querySelector('canvas')
      return { width: c.width, height: c.height, cssWidth: c.clientWidth, cssHeight: c.clientHeight }
    })
    const first = await measure()
    await plain.waitForTimeout(400)
    const later = await measure()
    assert.equal(later.width, first.width, `canvas width grew without CSS at pixel ratio ${ratio}`)
    assert.equal(later.height, first.height, `canvas height grew without CSS at pixel ratio ${ratio}`)
    assert.ok(later.cssWidth > 0 && later.cssHeight > 0, `canvas had no layout size at pixel ratio ${ratio}`)
    assert.ok(Math.abs(later.width / later.cssWidth - Math.min(ratio, 2)) < 0.05, `drawing buffer does not match pixel ratio ${ratio}`)
    await plain.close()
  }

  // The canvas does not take focus or scroll the page on load in a short window.
  const shortPage = await browser.newPage({ viewport: { width: 1100, height: 300 } })
  watch(shortPage)
  await shortPage.goto(url)
  await ready(shortPage)
  await shortPage.waitForTimeout(100)
  const short = await shortPage.evaluate(() => ({ y: window.scrollY, focused: document.activeElement === document.querySelector('canvas') }))
  assert.equal(short.y, 0, 'the page scrolled on load')
  assert.equal(short.focused, false, 'the canvas took focus on load')
  await shortPage.close()

  // The wheel scrolls the page over an unfocused canvas, and zooms only a focused canvas; deltaMode is normalised.
  const wheelPage = await browser.newPage({ viewport: { width: 900, height: 760 } })
  watch(wheelPage)
  await wheelPage.goto(url)
  await ready(wheelPage)
  const wbox = await wheelPage.locator('canvas').boundingBox()
  const wx = wbox.x + wbox.width * 0.5, wy = wbox.y + wbox.height * 0.5
  assert.ok(wbox.y + wbox.height <= 760, 'the canvas does not fit the wheel test viewport')
  await wheelPage.mouse.move(wx, wy)
  assert.equal(await wheelPage.evaluate(() => document.activeElement === document.querySelector('canvas')), false)
  await wheelPage.mouse.wheel(0, 150)
  await wheelPage.waitForTimeout(120)
  assert.ok(await wheelPage.evaluate(() => window.scrollY > 0), 'the page did not scroll over an unfocused canvas')
  await wheelPage.evaluate(() => window.scrollTo(0, 0))
  await wheelPage.mouse.click(wx, wy)
  await wheelPage.waitForTimeout(80)
  assert.equal(await wheelPage.evaluate(() => document.activeElement === document.querySelector('canvas')), true, 'pointerdown did not focus the canvas')
  await wheelPage.evaluate(() => window.scrollTo(0, 0))
  await wheelPage.keyboard.press('r')
  await wheelPage.waitForTimeout(80)
  const wheelBefore = await wheelPage.locator('canvas').screenshot()
  await wheelPage.evaluate(() => window.scrollTo(0, 20))
  await wheelPage.mouse.move(wx, wy)
  await wheelPage.mouse.wheel(0, -150)
  await wheelPage.waitForTimeout(80)
  assert.equal(await wheelPage.evaluate(() => window.scrollY), 20, 'a focused canvas let the page scroll')
  assert.ok(!wheelBefore.equals(await wheelPage.locator('canvas').screenshot()), 'the wheel did not zoom the focused canvas')
  const dispatchWheel = async (deltaY, deltaMode) => {
    await wheelPage.keyboard.press('r')
    await wheelPage.waitForTimeout(60)
    await wheelPage.evaluate(({ deltaY, deltaMode }) => {
      const c = document.querySelector('canvas')
      c.focus()
      c.dispatchEvent(new WheelEvent('wheel', { deltaY, deltaMode, bubbles: true, cancelable: true }))
    }, { deltaY, deltaMode })
    await wheelPage.waitForTimeout(60)
    return await wheelPage.locator('canvas').screenshot()
  }
  assert.ok((await dispatchWheel(160, 0)).equals(await dispatchWheel(10, 1)), 'line-mode wheel delta was not normalised')
  assert.ok((await dispatchWheel(await wheelPage.evaluate(() => window.innerHeight), 0)).equals(await dispatchWheel(1, 2)), 'page-mode wheel delta was not normalised')
  await wheelPage.close()

  // Without WebGL2 the page says so and does not throw.
  const fallback = await browser.newPage({ viewport: { width: 1100, height: 850 } })
  watch(fallback)
  await fallback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      if (kind === 'webgl2') return null
      return original.call(this, kind, ...rest)
    }
  })
  await fallback.goto(url)
  await fallback.getByText('This scene needs WebGL2, which this browser does not provide.').waitFor()
  assert.equal(await fallback.locator('canvas').count(), 1)
  assert.equal(await fallback.locator('canvas').getAttribute('role'), 'img')
  assert.equal(errors.length, 0, `console/page errors: ${errors.join('; ')}`)
  console.log('ok  drag, touch, key, reset, hide/show, lost context, modifiers, roles, CSS-less size, focus, wheel, WebGL2 fallback')
} finally {
  await browser.close()
  server.kill()
}
