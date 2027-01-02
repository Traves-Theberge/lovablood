// Writes docs/reference.md: everything an app can call, taken from the comments and signatures in
// vein/. Run it after a change there. With --check it only says whether the page is up to date.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..', import.meta.url))
const source = f => readFileSync(`${root}vein/${f}.blood`, 'utf8').replace(/\r\n/g, '\n')

// Used by the project around the app, never by the app.
const INSIDE = ['View', 'View.new', 'View.asking', 'View.canvas_asking', 'escape_into', 'Cmds', 'Cmds.new', 'Cmds.queue', 'Cmds.visit', 'Cmds.answer', 'Wire', 'Page', 'page_at', 'plain_path',
  'Data.is_empty', 'Data.problem', 'Data.check_problem', 'Data.decided', 'CheckAsk', 'CheckTable', 'Verdict', 'Shelf', 'Data.opens', 'Table.is_open', 'plain_name', 'minutes_of', 'valid_zone', 'Service.secrets', 'Service.host', 'RowAsk', 'Watched', 'WatchAsk', 'PersonAsk', 'CallAsk', 'BuyAsk', 'Session']

function items(text) {
  const out = []
  let about = []
  for (const block = text.split('\n'); block.length;) {
    const l = block.shift()
    if (l.startsWith('/// ') || l === '///') { about.push(l.slice(4)); continue }
    if (l.startsWith('@')) continue
    const m = l.match(/^pub (fn|struct|enum) ([\w.]+)/)
    if (m) {
      let code = l
      if (m[1] !== 'fn' && !l.trimEnd().endsWith('}')) { do code += '\n' + block[0]; while (block.shift() !== '}') }
      out.push({ kind: m[1], name: m[2], code, about: about.join('\n') })
    }
    about = []
  }
  return out.filter(x => !INSIDE.includes(x.name) && !x.name.startsWith('Session.'))
}
// `pub fn View.text<Msg>(mut v: View<Msg>, tag: str)` is called as `v.text(tag: str)`.
const call = x => x.code.replace(/^pub fn /, '').replace(/ \{.*$/, '').replace(/^View\.(\w+)<[^(]*>\(mut v: View<Msg>(, )?/, 'v.$1(')
  .replace(/^Cmds\.(\w+)<[^(]*>\(mut c: Cmds<Msg>(, )?/, 'cmds.$1(').replace(/^Reply\.ok\(r: Reply\)/, 'cmds.reply.ok()').replace(/^(\w+_part)\(/, 'vein.$1(').replace(/^Check\.new\(/, 'vein.Check.new(')
  .replace(/^(Check|Row|Data)\.(\w+)\((?:move )?\w: \w+(, )?/, (_, t, f) => `${{ Check: 'c', Row: 'c.row', Data: 'data()' }[t]}.${f}(`)
const plain = s => s.replace(/\[\[(\w+)\]\]/g, '`vein.$1`')
const type = x => x.code.replace(/^(\s*)pub (?!fn)/gm, '$1').replace(/([{,(] ?)pub /g, '$1').replace(/^(struct|enum) /, '$1 vein.')
const show = list => list.map(x => x.kind === 'fn' ? `\`${call(x)}\`\n\n${plain(x.about)}\n` : `\`\`\`blood\n${type(x)}\n\`\`\`\n\n${plain(x.about)}\n`).join('\n')

const all = [...items(source('view')), ...items(source('app')), ...items(source('data')), ...items(source('check'))]
const missing = all.filter(x => !x.about && x.kind === 'fn').map(x => x.name)
if (missing.length) { console.error(`No comment in vein/ on: ${missing.join(', ')}`); process.exit(1) }
const pick = f => all.filter(f)
const page = `# Every function an app can call

This page is written by \`scripts/reference.mjs\` from the source in \`vein/\`, for Blood 0.0.30. [How to write an app](../prompts/guide.md) explains how the parts fit together.

In the signatures, \`Msg\` is the app's own enum, and \`move msg: Msg\` means that you pass a message such as \`.Add\`. \`send\` is a small function that makes a message from text: \`{ move s => .Typed(s) }\`. \`body\` is what goes inside an element: \`{ mut v => ... }\`.

## Drawing: \`v\` in \`draw\`

${show(pick(x => x.name.startsWith('View.')))}
## Doing things: \`cmds\` in \`start\` and \`on\`

A command returns at once. Its answer comes later, with the message you gave as \`then\`. When that message arrives, \`cmds.reply\` holds the answer.

${show(pick(x => x.name.startsWith('Cmds.') || x.name.startsWith('Reply')))}
## A row's text in an address

${show(pick(x => ['to_part', 'from_part'].includes(x.name)))}
## What the app declares: \`app.data()\`

${show(pick(x => ['Data', 'Accounts', 'Table', 'Rule', 'Who', 'Files', 'Service', 'Email', 'To', 'Price', 'Every', 'Job', 'Does', 'Often', 'RowPages'].includes(x.name)))}
## A check of the app's own: \`check\` in a table

${show(pick(x => ['CheckedBy', 'Check', 'Row', 'Data.refuses'].includes(x.name) || /^(Check|Row)\./.test(x.name)))}
## What comes back as JSON

Decode these from \`cmds.reply.body\`, or from the text that \`send\` got: \`std.json.decode<vein.User>(cmds.reply.body)\`.

${show(pick(x => ['CanvasEvent', 'Moment', 'User', 'File', 'Order', 'Upload', 'Speech'].includes(x.name)))}`.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'

const shown = new Set([...page.matchAll(/`(?:v|cmds|c|c\.row|data\(\)|vein\.Check)\.(\w+)\(|vein\.(\w+)/g)].map(m => m[1] ?? m[2]))
const lost = all.filter(x => !shown.has(x.name.split('.').at(-1)) && !x.name.startsWith('Reply') && x.name !== 'safe_url')
if (lost.length) { console.error(`Not on the page: ${lost.map(x => x.name).join(', ')}`); process.exit(1) }
const at = `${root}docs/reference.md`
if (process.argv[2] === '--check') {
  if (readFileSync(at, 'utf8') !== page) { console.error('docs/reference.md is out of date. Run: node scripts/reference.mjs'); process.exit(1) }
  console.log('ok  docs/reference.md matches vein/')
} else writeFileSync(at, page)
