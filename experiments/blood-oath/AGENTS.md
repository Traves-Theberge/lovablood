# For coding agents

This is a web app written in [Blood](https://blood-lang.org) 0.0.30, made with Lovablood. The same code draws the page on the server and runs in the browser as WebAssembly.

This folder is the Blood Oath experiment, not an ordinary Lovablood project: `server/` and `server/package.blood` also host Blood Oath, and this project's own `vein/host.js` has two demo-only changes. Read `README.md` before changing anything outside `app/`.

- Change only `app/`: `app.blood` (state, screens, `data()`), `app_tests.blood` and `style.css`. The other folders are the same in every project.
- `app/app.blood` must keep `TITLE`, `data`, `Msg`, `Model`, `start`, `draw` and `on`. State lives in `Model`, `draw` only reads it, and `on` handles every message. There is no JavaScript to write.
- How apps are written, with all view and data functions: https://raw.githubusercontent.com/adirbenyossef/lovablood/HEAD/prompts/guide.md. Where that page says `blood_lookup` and `blood_guide`, use the two commands below.
- What AI models get wrong in Blood: https://raw.githubusercontent.com/adirbenyossef/lovablood/HEAD/docs/mistakes.md. Example apps: https://raw.githubusercontent.com/adirbenyossef/lovablood/HEAD/examples/README.md.
- Don't guess names. `blood show vein.View.button` and `blood map --sig 'std.text.*'` print real signatures, and `blood guide language` explains the language.
- Check with `blood check` and `blood test`. Build with `./build.sh`, then run `cd dist && ./server 8080`, or `blood run server` here.
- Pictures go into `app/pictures/` (PNG, JPEG, GIF or WebP, named with letters, digits and dashes). Their address in the code is `"pictures/logo.png"`, without a slash in front. `icon.png`, square and at least 192 by 192 pixels, becomes the icon on a phone's home screen. Without it the icon is the first letter of `TITLE` on the color `--accent` in `style.css`.
- `data()` says what the server keeps and who may see it, and the server enforces it. A table's `check` is a function of the app that can refuse a row there. Never put a secret in the code.

If the tools of Lovablood's MCP server are available, use `change_app` instead of editing here: it checks, tests, builds and records in one call.
