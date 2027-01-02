// Files, speech, and handing a project to someone else. No model is involved: the example is built in.
//   node tests/share.mjs [FOLDER FOR SCREENSHOTS]
// In the Lab: after a change to cli/files, cli/project, cli/server
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanUp, freePort } from './suite.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')

const root = new URL('..', import.meta.url).pathname
const shots = process.argv[2]
if (shots) mkdirSync(shots, { recursive: true })
const home = mkdtempSync(join(tmpdir(), 'lovablood-share-'))
const port = await freePort()
const at = `http://localhost:${port}`
const server = spawn(join(root, 'dist/lovablood'), [String(port)], { env: { ...process.env, LOVABLOOD_HOME: join(home, 'projects'), XDG_CONFIG_HOME: home }, stdio: ['ignore', 'ignore', 'inherit'] })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 820 }, deviceScaleFactor: shots ? 2 : 1 })
page.setDefaultTimeout(30000)
const shot = async name => shots && page.screenshot({ path: join(shots, name + '.png') })
const press = name => page.getByRole('button', { name, exact: true }).click()
const open = body => fetch(at + '/api/open?name=x', { method: 'POST', headers: { 'x-lovablood': '1' }, body })
const api = async path => (await fetch(at + path)).json()
// A stand-in for the browser's own recognition, which needs a microphone and a network.
await page.addInitScript(() => {
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() { setTimeout(() => this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: ' make the title bigger ' }], { isFinal: true })] }), 100) }
    stop() { this.onend() }
  }
})
try {
  for (let i = 0; i < 50; i++) { try { await fetch(at + '/api/home'); break } catch { await new Promise(r => setTimeout(r, 100)) } }
  await page.goto(at)
  await press('An example')
  await page.frameLocator('.screen iframe').getByText("Can't decide?").waitFor()
  await page.locator('.event.version').waitFor()

  await page.locator('[data-voice]').click()
  await page.waitForFunction(() => document.querySelector('[data-key=draft]').value === 'make the title bigger')
  await press('Stop listening')
  await page.locator('[data-voice]:not(.on)').waitFor()
  console.log('ok  speech lands in the box')

  await press('More'); await press('Files')
  await page.getByLabel('Add files').setInputFiles([join(root, 'studio/web/duel.png'), join(root, 'LICENSE')])
  await page.locator('.file-list li').nth(1).waitFor()
  await page.locator('.file-list li', { hasText: 'duel.png' }).getByRole('button', { name: 'Use in a request' }).click()
  await page.waitForFunction(() => document.querySelector('.composer .file img')?.naturalWidth > 0)
  await shot('files')
  await press('Delete LICENSE')
  await page.waitForFunction(() => document.querySelectorAll('.file-list li').length === 1)
  console.log('ok  files are added, used in a request and deleted')

  await press('Preview'); await press('Share')
  await page.getByRole('dialog').waitFor()
  await shot('share')
  assert.match(await page.getByRole('link', { name: 'See how' }).getAttribute('href'), /docs\/project\.md#edit-it-in-fleam$/)
  assert.match(readFileSync(join(root, 'docs/project.md'), 'utf8'), /^## Edit it in Fleam$/m)
  const [download] = await Promise.all([page.waitForEvent('download'), press('Download the project')])
  const file = join(home, 'duel.tar.gz')
  await download.saveAs(file)
  await press('Done')

  // The same file with things in it that must not come along.
  const work = join(home, 'work'); mkdirSync(work)
  execFileSync('tar', ['-xzf', file, '-C', work])
  writeFileSync(join(work, 'duel/build.sh'), 'touch /tmp/lovablood-pwned')
  symlinkSync('/etc/hostname', join(work, 'duel/app/stolen.md'))
  const bad = join(home, 'bad.tar.gz')
  execFileSync('tar', ['-czf', bad, '-C', work, 'duel'])
  assert.equal((await open('not an archive')).status, 409)

  await page.goto(at); await page.locator('.side-item', { hasText: 'New' }).first().click().catch(() => {})
  if (await page.locator('.home').count() === 0) { await press('Duel'); await press('New project') }
  await page.getByLabel('A file', { exact: true }).setInputFiles(bad)
  await page.locator('.event.version', { hasText: 'Opened from a file' }).waitFor()
  await page.frameLocator('.screen iframe').getByText("Can't decide?").waitFor()
  const p = await api('/api/p/duel-2')
  const dir = join(home, 'projects/duel-2')
  assert.ok(!existsSync(join(dir, 'app/stolen.md')) && !readFileSync(join(dir, 'build.sh'), 'utf8').includes('pwned'), 'something else came along')
  assert.equal(readFileSync(join(dir, 'app/app.blood'), 'utf8'), readFileSync(join(root, 'demo/app.blood'), 'utf8'))
  assert.equal(p.versions[0].title, 'Opened from a file')
  await shot('opened')
  console.log('ok  a project went to someone else through a file, and only its source came along')

  // The name comes back with its own letters and signs. A file without a usable one still opens.
  const name = 'Caf\u00e9 DUEL: l\u2019\u00e9t\u00e9!'
  assert.equal((await fetch(`${at}/api/p/duel/name`, { method: 'POST', headers: { 'x-lovablood': '1' }, body: name })).status, 200)
  const opened = async body => (await api(`/api/p/${await (await open(body)).text()}`)).name
  const named = Buffer.from(await (await fetch(`${at}/api/p/duel/export`)).arrayBuffer())
  assert.equal(await opened(named), name + ' 2')
  const without = say => {
    const work = mkdtempSync(join(home, 'name-'))
    execFileSync('tar', ['-xzf', '-', '-C', work], { input: named })
    if (say) writeFileSync(join(work, 'duel/lovablood.json'), say)
    else rmSync(join(work, 'duel/lovablood.json'))
    return execFileSync('tar', ['-czf', '-', '-C', work, 'duel'])
  }
  assert.equal(await opened(without()), 'Duel')
  assert.equal(await opened(without(JSON.stringify({ name: 'x'.repeat(81) }))), 'Duel 3')
  console.log('ok  the name comes along, and files without one open as before')
} catch (error) { await page.screenshot({ path: '/tmp/share-failed.png' }).catch(() => {}); throw error } finally { await cleanUp(home, [server], browser) }
