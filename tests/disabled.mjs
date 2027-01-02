// What an app switches off with `v.disabled`: it sends nothing, the keyboard's place comes back, it can
// still be selected in the preview, and it looks switched off. The model is scripted.
//   node tests/disabled.mjs [FOLDER FOR SCREENSHOTS]
// In the Lab: after a change to starter/app/style.css, vein/host.js, vein/view
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fakeModel } from './fake_model.mjs'
import { cleanUp, freePort } from './suite.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const root = new URL('..', import.meta.url).pathname
const shots = process.argv[2]
if (shots) mkdirSync(shots, { recursive: true })
const home = mkdtempSync(join(tmpdir(), 'lovablood-disabled-'))
const write = (path, content) => ({ tool: 'write_file', input: { path, content } })
// The style of a new app, with dark colors that a model might add.
const style = readFileSync(join(root, 'starter/app/style.css'), 'utf8') + '@media (prefers-color-scheme: dark) { :root { --ink: #f1efe9; --paper: #16181c; --accent: #3565c9; color-scheme: dark; } }\n'
const model = await fakeModel([
  write('app/app_tests.blood', 'namespace app\n\ntest "it has a name" { assert TITLE == "Switches" }\n'),
  write('app/style.css', style), write('app/app.blood', readFileSync(join(root, 'tests/disabled.blood'), 'utf8')), { text: 'Done.' },
])
const port = await freePort(), at = `http://localhost:${port}`
const server = spawn(join(root, 'dist/lovablood'), [String(port)], { env: { ...process.env, LOVABLOOD_HOME: join(home, 'projects'), XDG_CONFIG_HOME: home, LOVABLOOD_LOCAL_URL: model.url }, stdio: ['ignore', 'ignore', 'inherit'] })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 900, height: 900 } })
page.setDefaultTimeout(15000)
const errors = []
const listen = p => p.on('pageerror', e => errors.push(String(e)))
listen(page)
async function until(check, what) { for (let i = 0; i < 200; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 50)) } assert.fail('never happened: ' + what) }

const el = key => page.locator(`[data-key="${key}"]`).last()
const key = k => page.keyboard.press(k)
const sent = async () => (await el('sent').textContent()).slice(5).trim()
const place = () => page.evaluate(() => document.activeElement.dataset.key ?? document.activeElement.tagName)
/// Runs `act`, and returns what the app was sent meanwhile.
async function sends(act) { const before = await sent(); await act(); return (await sent()).slice(before.length).trim() }
const OFF = ['button', 'toggle', 'press', 'inside']

try {
  await until(() => fetch(at + '/api/home').then(r => r.ok, () => false), 'the studio starts')
  const id = await (await fetch(at + '/api/projects', { method: 'POST', headers: { 'x-lovablood': '1' }, body: JSON.stringify({ mode: 'build', text: 'Switches', provider: 'local', model: 'scripted' }) })).text()
  let project
  await until(async () => { project = await (await fetch(`${at}/api/p/${id}`)).json(); return !project.running }, 'the app is built')
  assert.equal(project.versions.length, 2, JSON.stringify(project.events, null, 1))
  await page.clock.install()
  await page.goto(at + project.preview)
  await el('title').waitFor()

  for (const k of ['plain', 'drawn']) assert.equal(await sends(() => el(k).click()), '', `"${k}" sent the form around it`)
  for (const k of ['one', 'two']) { await el(k).focus(); assert.equal(await sends(() => key('Enter')), 'ready', `Enter in "${k}"`) }
  console.log('ok  only Enter sends a form, from each of its fields, and a button without a message never does')

  // From its second keydown on, a key that is held down says that it repeats.
  const hold = async () => { for (let i = 0; i < 4; i++) await page.keyboard.down('Enter'); await page.keyboard.up('Enter') }
  const shiftHold = async () => { await page.keyboard.down('Shift'); await hold(); await page.keyboard.up('Shift') }
  const lines = async () => (await el('lines').inputValue()).split('\n').length
  await el('one').focus()
  assert.equal(await sends(hold), 'ready', 'Enter held in a field')
  await el('lines').focus()
  assert.equal(await sends(hold), 'unready', 'Enter held in a box with more lines')
  assert.equal(await lines(), 1, 'a held Enter that sends also starts lines')
  assert.equal(await sends(shiftHold), '', 'Shift+Enter held in a box with more lines')
  assert.equal(await lines(), 5, 'a held Shift+Enter starts no more lines')
  await el('lines').fill('kept')
  // The browser itself sends a form of one field, also with Shift.
  await el('only').focus()
  assert.equal(await sends(shiftHold), 'single', 'Shift+Enter held in the only field of a form')
  console.log('ok  a key that is held down sends a form once at most, and Shift+Enter still repeats new lines')

  for (const k of ['line', 'lines']) { await el(k).focus(); assert.equal(await sends(() => key('Enter')), 'unready') }
  // The keyboard on a phone's screen has no Shift+Enter.
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })).newPage()
  phone.setDefaultTimeout(15000); listen(phone)
  await phone.goto(at + project.preview)
  const on = k => phone.locator(`[data-key="${k}"]`).last(), heard = () => on('sent').textContent()
  const before = await heard()
  await on('lines').fill('first'); await on('lines').press('End'); await on('lines').press('Enter'); await phone.keyboard.type('second')
  assert.equal(await on('lines').inputValue(), 'first\nsecond'); assert.equal(await heard(), before, 'Enter in a text area sent the form on a phone')
  await on('line').press('Enter')
  await until(async () => await heard() !== before, 'Enter in a field of one line sends the form on a phone')
  await phone.context().close()
  console.log('ok  on a phone Enter adds a line to a text area, and still sends a field of one line')
  for (const k of OFF) for (const how of ['Enter', 'Space', 'click']) {
    await el(k).focus()
    assert.equal(await sends(() => how === 'click' ? el(k).click() : key(how)), k, `${how} on "${k}"`)
  }
  await el('switch').click()
  for (const k of [...OFF.slice(0, 3), 'field', 'area', 'select', 'set']) assert.equal(await el(k).evaluate(n => n.disabled), true, k)
  for (const k of ['line', 'lines']) {
    await el(k).focus()
    assert.equal(await sends(() => key('Enter')), '', `Enter in "${k}" sent a form that is off`)
  }
  for (const k of OFF) {
    // In the middle, where "Press" has an element of its own, and at the edge.
    for (const position of [undefined, { x: 3, y: 3 }]) assert.equal(await sends(() => el(k).click({ force: true, position })), '', `a click on "${k}"`)
    for (const how of ['Enter', 'Space']) assert.equal(await sends(async () => { await el(k).focus(); await key(how) }), '', `${how} on "${k}"`)
  }
  for (const k of ['field', 'area']) { await el(k).click({ force: true }); await page.keyboard.type('x'); assert.equal(await el(k).inputValue(), 'kept') }
  await el('line').fill('new')
  for (const k of ['field', 'area']) assert.equal(await el(k).inputValue(), 'new', 'a field that is off shows what the app says')
  await el('switch').click()
  assert.equal(await page.locator(':disabled').count(), 0)
  assert.equal(await sends(() => el('button').click()), 'button')
  await el('line').focus()
  assert.equal(await sends(() => key('Enter')), 'unready')
  await el('field').fill('typed')
  assert.equal(await el('area').inputValue(), 'typed')
  console.log('ok  what is off sends nothing with the mouse, Enter or Space, keeps its value, and works again afterwards')

  // Chromium takes the focus away from a button that is switched off.
  const press = async k => { await el(k).focus(); await key('Enter'); await until(async () => await place() === 'BODY', 'the focus is gone') }
  const later = () => page.clock.runFor(700)
  await press('save'); await later()
  assert.equal(await place(), 'save')
  await press('save'); await key('Tab')
  assert.equal(await place(), 'after', 'Tab goes on from the place')
  await later()
  assert.equal(await place(), 'after', 'the focus was taken from where the person went')
  await press('save'); await page.mouse.click(880, 880); await later()
  assert.equal(await place(), 'BODY', 'the focus came back after a click elsewhere')
  await el('open').click()
  await press('save'); await later()
  assert.equal(await place(), 'save')
  await press('save'); await key('Tab'); assert.equal(await place(), 'last'); await later()
  await press('save'); await key('Shift+Tab'); assert.equal(await place(), 'first'); await later()
  await press('remove'); await later()
  assert.equal(await place(), 'title', 'the app was not told that the place is gone')
  console.log('ok  the keyboard keeps its place, also in a window, and leaves someone alone who went elsewhere')
  await key('Escape')
  await el('window').waitFor({ state: 'detached' })

  /// The contrast of a button's words, and whether it differs from how it looks when it is on.
  const look = k => el(k).evaluate(n => {
    const c = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }), s = getComputedStyle(n)
    const rgb = v => { c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3) }
    const part = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    const light = v => { const [r, g, b] = rgb(v).map(part); return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05 }
    const a = light(s.color), b = light(s.backgroundColor)
    return { contrast: Math.max(a, b) / Math.min(a, b), colors: s.color + s.backgroundColor, cursor: s.cursor, opacity: s.opacity }
  })
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme })
    const on = await look('button'), field = await look('field')
    if (shots) await page.screenshot({ path: join(shots, `on-${colorScheme}.png`) })
    await el('switch').click()
    const off = await look('button')
    if (shots) await page.screenshot({ path: join(shots, `off-${colorScheme}.png`) })
    assert.ok(off.contrast >= 4.5 && off.opacity === '1', `${colorScheme}: ${off.contrast}`)
    assert.ok(off.colors !== on.colors && off.cursor === 'not-allowed', colorScheme)
    assert.ok((await look('field')).contrast >= 4.5 && (await look('field')).colors !== field.colors, colorScheme)
    await el('switch').click()
  }
  console.log('ok  it looks switched off in light and dark, and its words can be read')

  const studio = await browser.newPage({ viewport: { width: 1360, height: 850 } })
  studio.setDefaultTimeout(15000)
  listen(studio)
  await studio.goto(at)
  await studio.locator('.project').first().click()
  const app = studio.frameLocator('iframe[data-key=preview]'), inside = k => app.locator(`[data-key="${k}"]`)
  await inside('switch').click()
  for (const [k, name] of [['button', 'button'], ['words', 'words'], ['press', 'press'], ['field', 'field'], ['inside', 'inside'], ['switch', 'switch']]) {
    await studio.getByRole('button', { name: 'More options', exact: true }).click()
    await studio.getByRole('button', { name: 'Point at something in the app' }).click()
    // The button changes once the picker is on, and a click before that belongs to the app.
    await app.getByRole('button', { name: 'Stop picking' }).waitFor()
    await inside(k).click({ force: true, position: k === 'words' ? undefined : { x: 3, y: 3 } })
    await studio.getByPlaceholder(`What should change about ${name}?`).waitFor()
    await studio.getByRole('button', { name: `Remove ${name}`, exact: true }).click()
  }
  assert.equal(await inside('sent').textContent(), 'Sent:')
  console.log('ok  what is off can be selected in the preview')

  // Someone who writes in the studio meanwhile isn't called back into the app.
  await inside('save').focus()
  await studio.keyboard.press('Enter')
  const box = studio.locator('textarea').first()
  await box.click()
  await app.getByRole('button', { name: 'Save', exact: true }).waitFor()
  await studio.keyboard.type('Hello')
  assert.equal(await box.inputValue(), 'Hello')
  assert.equal(await inside('sent').textContent(), 'Sent: save')
  assert.deepEqual(errors, [])
  console.log('ok  an app in the preview takes no focus from the studio')
} catch (e) { console.log(errors); throw e } finally { await cleanUp(home, [server], browser, model) }
