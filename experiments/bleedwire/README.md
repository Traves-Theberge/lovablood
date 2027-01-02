# Bleedwire MCP on a Lovablood app (experiment)

A local, read-only proof of concept for [issue #82](https://github.com/adirbenyossef/lovablood/issues/82): a coding agent connected over stdio to [Bleedwire](https://github.com/raythurman2386/bleedwire)'s MCP server and to Lovablood's own `lovablood mcp`, answering who calls a function and what a change could reach in an app that Lovablood exported.

Everything here stays in `experiments/bleedwire/`. The check extracts the app ZIP into a temporary folder and never writes to the repository or to `experiments/fleam/wheres-the-sun.zip`.

## Setup

- **Bleedwire:** [`187fa47`](https://github.com/raythurman2386/bleedwire/commit/187fa478aab24a8751c8686dbb02634d8377d2a5) (merged to `main` in [PR #12](https://github.com/raythurman2386/bleedwire/pull/12)). 42 MCP tools, all marked `readOnlyHint: true`.
- **Blood:** 0.0.30, used to build Bleedwire. The earlier agent run used Blood 0.0.28 for Bleedwire and Lovablood.
- **Lovablood:** [`404dca1`](https://github.com/adirbenyossef/lovablood/commit/404dca141860c4276e0ca0224314a18dde2554d0), `lovablood mcp` with 18 tools.
- **App:** `experiments/fleam/wheres-the-sun.zip` at that commit and at [`6101922`](https://github.com/adirbenyossef/lovablood/commit/6101922), SHA-256 `dd8ef6c2edbbfb8fe6a1a11e234d5b3cdf051f4a206c04fae8f25d711c1f2369`. 55 Blood files in `app`, `vein`, `web`, `heart` and `server`. The export still pins Blood 0.0.25; the check does not compile it.
- **System:** Linux x86_64.
- **Agent:** OpenCode 2.6.5 with the free model `opencode/deepseek-v4.1-flash-free`.
- **Check:** Python 3, standard library only. No agent and no AI key.

Build Bleedwire:

```sh
git clone https://github.com/raythurman2386/bleedwire
cd bleedwire
mkdir -p target
BLOOD_CC="$(command -v clang)" blood build bleedwire.main --release -o target/bleedwire
```

Build Lovablood with `scripts/compile.sh`, which writes `dist/lovablood`.

Agent MCP settings (`opencode.json`):

```json
{
  "mcp": {
    "servers": {
      "bleedwire": {
        "type": "local",
        "command": ["/absolute/path/to/bleedwire", "/absolute/path/to/where-s-the-sun", "--no-cache", "--mcp"],
        "enabled": true
      },
      "lovablood": {
        "type": "local",
        "command": ["/absolute/path/to/lovablood", "mcp"],
        "enabled": true
      }
    }
  }
}
```

For clients that use `mcpServers`:

```json
{
  "mcpServers": {
    "bleedwire": {
      "command": "/absolute/path/to/bleedwire",
      "args": ["/absolute/path/to/where-s-the-sun", "--no-cache", "--mcp"]
    },
    "lovablood": {
      "command": "/absolute/path/to/lovablood",
      "args": ["mcp"]
    }
  }
}
```

Use a copy of the extracted app, not a folder inside this repository.

## The agent run

On December 31, 2026, OpenCode was run on a copy of the same export with both servers attached, using Bleedwire `8edf34a`:

```sh
opencode run --standalone --auto --model opencode/deepseek-v4.1-flash-free --format json "..."
```

It called `lovablood list_apps`, which answered, and then Bleedwire's `bleedwire_defs`, `bleedwire_callers`, `bleedwire_uses`, `bleedwire_grep`, `bleedwire_impact` and `bleedwire_test_gate`. The hash of the app folder was the same before and after. The Bleedwire queries were rerun on January 1, 2027 with `187fa47`; the agent run itself was not repeated.

### Q1: Who calls `vein.escape_into`, in every package?

Defined at `vein/view.blood:40`. `bleedwire_callers` returned **12 callers**, 12 call sites, in `heart`, `server` and `vein`:

| Caller | Package | Definition | Call site |
|---|---|---|---|
| `in_xml` | `heart` | `heart/sitemap.blood:110` | `heart/sitemap.blood:112` |
| `safe` | `server` | `server/main.blood:41` | `server/main.blood:43` |
| `View.attr` | `vein` | `vein/view.blood:81` | `vein/view.blood:85` |
| `View.text` | `vein` | `vein/view.blood:157` | `vein/view.blood:160` |
| `View.button` | `vein` | `vein/view.blood:165` | `vein/view.blood:169` |
| `View.hold` | `vein` | `vein/view.blood:176` | `vein/view.blood:183` |
| `View.toggle` | `vein` | `vein/view.blood:189` | `vein/view.blood:194` |
| `View.link` | `vein` | `vein/view.blood:199` | `vein/view.blood:205` |
| `View.area` | `vein` | `vein/view.blood:231` | `vein/view.blood:239` |
| `View.select` | `vein` | `vein/view.blood:244` | `vein/view.blood:255` |
| `View.files` | `vein` | `vein/view.blood:264` | `vein/view.blood:271` |
| `View.status` | `vein` | `vein/view.blood:335` | `vein/view.blood:339` |

`View.hold` is the caller that was not in the earlier export, which had 11.

### Q2: What could a change to `vein.plain_path` reach, and which tests cover it?

Defined at `vein/app.blood:130`. `bleedwire_callers` returned **4 callers** and **5 call sites**:

| Caller | Package | Definition | Call site |
|---|---|---|---|
| `visit` | `heart` | `heart/visits.blood:135` | `heart/visits.blood:142` |
| `drawn` | `server` | `server/main.blood:14` | `server/main.blood:20`, `server/main.blood:21` |
| `page` | `server` | `server/main.blood:73` | `server/main.blood:76` |
| `Cmds.visit` | `vein` | `vein/app.blood:153` | `vein/app.blood:154` |

`bleedwire_impact` returns **59 definitions**: 23 functions and **36 tests**. By default, `bleedwire_test_gate` now returns only direct and sibling tests (0 tests for both `vein.plain_path` and `vein.escape_into`). With `all_reaching: true`, it returns the same 36 tests along with witness paths. The check uses `all_reaching: true`. In the earlier agent run, the agent reported those 36 tests as the tests that cover `plain_path`.

## Accuracy

**Q1 is exact.** An independent scan of the source finds the same 12 call sites in the same 12 functions.

**Q2's direct callers are exact.** The same scan finds the same 4 callers and 5 call sites, including the call inside the string `"$site${vein.plain_path(path)}"`.

Neither function is used as a function value in this export, so Bleedwire's non-call reference edges do not change these two caller counts.

**The 36 tests are a static upper bound. Only 2 of them can run `vein.plain_path`.** Bleedwire's call graph does not look at branches, so a test is listed when some chain of calls leads to `plain_path`, even if the test never takes the branch that makes that call.

- These 2 call it:
  - `vein/vein_tests.blood:31`, "an address finds its page", calls `c.visit(...)`, which calls `plain_path`.
  - `web/smoke_tests.blood:86`, "every page opens, and so does an address that isn't one", calls `opened(round, path)` with a non-empty path, which sends event kind 3, which calls `Cmds.visit`.
- 30 heart tests reach it only through `if a.op == "visit"` in `route` (`heart/answer.blood:168`). None of them sends the op `"visit"`. They are in `heart/backup_tests.blood` (2), `heart/check_tests.blood` (5), `heart/files_tests.blood` (4), `heart/heart_tests.blood` (9), `heart/jobs_tests.blood` (2), `heart/sitemap_tests.blood` (1) and `heart/watch_tests.blood` (7).
- 4 web tests reach it only through event kind 3 in `Session.event` (`web/web.blood:34`): `web/smoke_tests.blood:41`, `:45`, `:66` and `:76`. They send kinds 0, 1, 2 and 4, or call `opened(round, "")`, which skips kind 3 because the path is empty.
- `server/` calls `plain_path` in `drawn` and `page`, and has no tests.

So `bleedwire_impact` and `bleedwire_test_gate` are safe as a list of what might be affected, but the tests they list are not confirmed runtime coverage.

On `escape_into`, `bleedwire_impact` now returns **72 definitions** (52 functions and **20 tests**), and `bleedwire_test_gate` with `all_reaching: true` returns the same 20 tests, matching the typed source scan with zero extras. The earlier false link from `vein/check_tests.blood:33` (`r.text(...)` on a `Row` linking to `View.text`) is fixed by cross-file constructor and field receiver narrowing in `187fa47`.

## Stale answers until the server restarts

Bleedwire reads the app once, when it starts. The check adds one caller of `vein.plain_path` to the temporary copy while the server is running:

- before the edit, `bleedwire_callers` returned 4;
- after the edit, the running server still returned 4;
- after a restart, it returned 5, and starting the server, initializing it and asking took about 28 ms on this app.

For reading an exported app, this does not matter. If an agent also changes the app through `lovablood mcp`, it has to restart Bleedwire after the change, or it will get the answers from before the change. Restarting is cheap at this size.

## The check

From the Lovablood repository root, with Python 3 and a built `bleedwire`:

```sh
python3 experiments/bleedwire/check.py /absolute/path/to/bleedwire
```

A different archive can be given as a second argument.

`check.py` extracts the ZIP into a temporary folder and reads the source with `bloodsrc.py`, a small lexer and call graph that does not use Bleedwire. It then:

1. starts `bleedwire <app> --no-cache --mcp` and checks that `tools/list` includes `bleedwire_callers`, `bleedwire_impact` and `bleedwire_test_gate`;
2. compares the call sites from `bleedwire_callers` for both symbols with the call sites found in the source;
3. checks that `bleedwire_impact` and `bleedwire_test_gate` (with `all_reaching: true`) contain every definition and test that the source scan reaches from each symbol;
4. checks that the extracted files did not change;
5. for each test that `bleedwire_test_gate` lists for `vein.plain_path`, follows the call paths and checks whether the test's inputs can take the branch that leads to `plain_path`;
6. adds a caller to the temporary copy, asks the running server, restarts it and asks again.

No expected counts are stored, so a new export changes the derived values instead of breaking a snapshot. It exits 0 with `PASS`, or 1 with `FAIL`.

Output on the current export:

```text
app: wheres-the-sun.zip, sha256 dd8ef6c2edbbfb8fe6a1a11e234d5b3cdf051f4a206c04fae8f25d711c1f2369
source scan: 55 Blood files, 696 definitions
ok tools/list: 42 tools, including bleedwire_callers, bleedwire_impact, bleedwire_test_gate
ok bleedwire_callers vein.escape_into: 12 callers, 12 call sites, same as the source scan
ok bleedwire_callers vein.plain_path: 4 callers, 5 call sites, same as the source scan
ok bleedwire_impact vein.escape_into: 72 definitions, all 72 reached by the source scan are there
ok bleedwire_test_gate vein.escape_into: 20 tests, all 20 reached by the source scan are there
ok bleedwire_impact vein.plain_path: 59 definitions, all 59 reached by the source scan are there
ok bleedwire_test_gate vein.plain_path: 36 tests, all 36 reached by the source scan are there
ok app files unchanged after the MCP queries
ok runtime check vein.plain_path: 2 of the 36 listed tests can run it
   runs: vein/vein_tests.blood:31 an address finds its page
   runs: web/smoke_tests.blood:86 every page opens, and so does an address that isn't one
   not run (30): only through a.op == "visit" in route (heart/answer.blood:168)
   not run (4): only through event kind 3 in Session.event (web/web.blood:34)
ok staleness: callers of vein.plain_path before edit 4, after edit on the running server 4, after restart 5; restart took 28.2 ms
ok the staleness edit was made only in the temporary copy, which is removed on exit
PASS: callers match the source scan, impact and tests include everything the source scan reaches, the runtime check ran, and staleness was reproduced
```

Adding a caller to a copy of the ZIP does not fail the check, because Bleedwire and the source scan both see the new caller. The check fails when Bleedwire's answer and the source disagree. With a wrapper that drops one row from every `bleedwire_callers` answer:

```text
FAIL: bleedwire_callers vein.escape_into: call sites differ from the source scan; missing [('heart/sitemap.blood', 110, 'in_xml', 112)], extra []
```

## Limitations

- `bloodsrc.py` understands the Blood written in this export: functions, methods, tests, and calls inside `${...}` in strings. It is not a full Blood parser.
- `bloodsrc.py` only records calls to functions. Bleedwire also reports a function used as a value, for example `let f = plain_path`, in `bleedwire_callers`. The current export has no such use of the two functions checked here. If a future export adds one, the caller comparison will fail and report it as extra.
- A method call whose receiver type it cannot work out is left unlinked when several methods share the name. That is why its impact can be smaller than Bleedwire's, and why impact is checked as "Bleedwire contains everything the source scan reaches".
- The runtime check reads branches and literal inputs. If it cannot tell which value a test passes, it counts the test as possibly running and says so. It does not run the tests. The export pins Blood 0.0.25. Blood 0.0.28 refused that pin in the earlier run, so these tests were not run.
- Bleedwire indexes `.blood` files only. The browser side in `vein/host.js` is not in the graph.
- The check does not start `lovablood mcp`. The agent run did, and `list_apps` answered.

## Bleedwire changes this does not need

The check uses Bleedwire `187fa47` as it is, with no additional patch. That version already includes `readOnlyHint` annotations on all 42 MCP tools, and `bleedwire_test_gate` with `all_reaching: true` returns witness paths from tests. These replace the separate local patch that previously added `readOnlyHint` and a `paths` option. No further Bleedwire changes are required here.
