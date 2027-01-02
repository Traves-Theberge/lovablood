# A cube in Blood (experiment)

One small interactive 3D scene for Lovablood, built for
[issue #96](https://github.com/adirbenyossef/lovablood/issues/96). A coloured cube is drawn with
WebGL2. The scene, the camera, the shaders and what a drag or a key does to them are all Blood;
JavaScript only supplies the `gl_*` host calls and passes pointer, wheel and key events on.

## Build and run

Needs Blood 0.0.30, `clang` 16+ and `wasm-ld`; Node is only needed to serve the static build.

```sh
sh experiments/webgl/build.sh
node experiments/webgl/serve.mjs
```

Then open <http://127.0.0.1:8080/>.

- **Mouse or touch:** drag the cube to turn it.
- **Keyboard:** focus the cube and use the arrow keys or WASD; `+`/`-` change the camera distance;
  `R` or the button resets the view. Ctrl, Meta and Alt combinations stay with the browser.
- **Wheel:** with the cube focused, it changes the camera distance; otherwise the page scrolls.
- **Hide and Show:** remove the canvas and bring it back on a new WebGL2 context.

Without WebGL2 the page keeps its canvas and says in words that the scene needs WebGL2. If the
context is lost, it says so and can be brought back by hiding and showing the scene.

## How it is put together

The app is a normal Lovablood app under `app/`: `on` handles messages, `draw` writes the page, and
`render(mut Model) needs { webgl.WebGl }` draws the scene. It depends on
[blood-webgl 0.2.0](https://github.com/yusakman/blood-webgl) and
[blood-math3d 0.1.0](https://github.com/yusakman/blood-math3d).

The browser build stage adds one package, `webroot`, to the staged starter. It is a copy of
`web/web.blood` plus `web/paint.blood` with `namespace web` renamed to `webroot`. Its manifest is
the only one that declares `gl_*` and `--allow-undefined`, because that wasm link flag is not
accepted by clang for the shared `web` package's native tests. `paint.blood` exports
`vein_paint(h)`, which asks the app to render its model; `vein/host.js` calls that export after
each step when it exists. Apps without it are unchanged and their `app.wasm` imports stay empty.
The shared `web/web.blood` gains the canvas event kind (5), routed through `View.canvas_asking`
and `View.canvas`.

The host gives every `canvas[data-canvas]` a default 16/10 size that any app CSS can override,
and draws a canvas only after it has delivered its `mounted` notice. Every `mounted` means a new
WebGL2 context and new handles; the demo resets `program` and `vao` on it. The canvas contract is
documented on `View.canvas` and `vein.CanvasEvent`.

## Test

After building, with Playwright (the repo's browser-test dependency) and a browser:

```sh
node experiments/webgl/test.mjs
```

Or, with `playwright-core` and an installed Chrome:

```sh
PLAYWRIGHT_MODULE=path/to/playwright-core CHROME=/path/to/chrome sh -c 'node experiments/webgl/test.mjs'
```

The test drags the cube with the mouse and with touch, presses a key, resets the view, hides and
shows the scene, loses and remounts the context, checks modifier keys, the default size without CSS
at pixel ratios 1, 1.5 and 2, focus and scrolling on load, wheel focus and `deltaMode`, the roles
and the WebGL2-unavailable wording.
