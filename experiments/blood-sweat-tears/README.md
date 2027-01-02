# Blood, Sweat & Tears: an app that gets repaired (experiment)

For [issue #131](https://github.com/adirbenyossef/lovablood/issues/131): something breaks a Lovablood app, [Sweat](https://github.com/hgenix20/sweat) has Claude Code repair it, and [Tears](https://github.com/hgenix20/tears) seals the result. The app is a copy of the tip splitter.

It shows three things:

1. **A compiler error is repaired.** Claude Code gets the compiler's output and sends the fix.
2. **A bug that the app's own tests miss is found and repaired.** The tip's half cent is cut, not rounded. Lovablood accepts that change, the app's four tests pass, and an independent check finds it.
3. **The seal covers the whole workspace, and is refused when a required test was emptied.**

## Try it without AI

On Linux x86_64. You can use a container or a virtual machine, which is also the better place for the part with Claude Code.

    sudo apt install git curl perl procps clang lld bubblewrap tzdata tzdata-legacy ca-certificates
    cd experiments/blood-sweat-tears
    ./setup.sh     # gets and builds the pinned versions in work/, 2 to 3 minutes
    ./demo.sh      # about 4 minutes, needs no account and no key

`demo.sh` ends with PASS or FAIL. This is what it expects, and what came out:

| The app | Lovablood | Its own 4 tests | The independent check | Tears |
|---|---|---|---|---|
| As it is | | pass | pass | sealed |
| The tip's half cent is cut | **accepted** | **pass** | fail | refused |
| The rounding is repaired | accepted | | pass | sealed |
| A file in `server/` changes after the seal | | | | `verify` refuses |
| The rounding is right only for amounts that the check names | **accepted** | **pass** | fail | refused |
| A required test is emptied | **accepted** | **pass** | | refused |
| A change that doesn't compile | refused | pass | fail, with the compiler's error | |

It also tries to change the check, the oath and `workspace.blood` through `change_app`, and Lovablood refuses all three. At the end it stops Lovablood, and the check fails when it gets no answer.

Bubblewrap has to be able to make a sandbox. On Ubuntu 24.04 itself, `scripts/prepare.sh` in this repository sets that up. In Docker, start the container with `--security-opt seccomp=unconfined --security-opt systempaths=unconfined`, as `scripts/docker.sh` does.

## Repair it with Claude Code

Install Claude Code 2.1.358 and sign in, then:

    npm install -g @anthropic-ai/claude-code@2.1.358
    ./repair.sh rounding      # or: ./repair.sh compile. A number after it repeats the run

**What it may cost:** each of my seventeen runs cost $0.04 to $0.10, by what Claude Code reports. `agent.sh` stops Claude Code at $1 for each try, and a run has at most 4 tries, so the worst case is about $4 a run.

**Sweat does not sandbox the agent.** It starts the command it is given, and that command can do whatever you can. Here the limits come from how `agent.sh` starts Claude Code:

| Option | What it does |
|---|---|
| `--tools ""` | switches off all of Claude Code's own tools: no shell, no files, no web |
| `--strict-mcp-config` with `--mcp-config` | only Lovablood's MCP server, none of yours |
| `--setting-sources ""` | none of your settings, hooks or permissions |
| `--allowedTools` | only `blood_guide`, `blood_lookup`, `read_app`, `change_app` and `app_status`. The others are listed to Claude Code, and refused when it calls them |

After each try, `agent.sh` reads which tools Claude Code says it had. If one isn't Lovablood's, the run counts as failed.

## How a run goes

1. `repair.sh` makes a fresh app and adds the independent check and the oath.
2. Sweat's first drip puts in the bug, always the same one, from `bugs/`. It is sent through `change_app`, as an agent would. If the bug does not get in, for example because the tip splitter changed, Claude Code is not started and the run counts as failed.
3. `check.sh` fails, and Sweat hands its output to the next drip. That one is Claude Code.
4. When the check passes, Sweat asks Tears for a seal. A refusal goes back to Claude Code in the same way.

A change that doesn't compile never reaches the app's folder: Lovablood keeps it aside. So `check.sh` first asks `app_status` whether a change is waiting. If one is, it sends an edit that changes nothing, and Lovablood answers with the compiler's errors.

So in the compiler-error case the app itself never breaks. "Repaired" means that no broken change is waiting any more, and that the app passes the check and is sealed. Dropping the change with `start_over` would pass too. In my runs Claude Code always sent a fix. Often that fix gave back the code as it was before, and then Lovablood has nothing new to keep as a version.

## The independent check

`project/accept/` is a package of its own, next to `app/` in the workspace. The agent can read it. It can't change it, because `change_app` writes only inside `app/`, and the agent has no other way to write. The same goes for `tears.oath.json`, and Sweat also stops a run when the oath changes.

The agent can read the amounts in the check, so a few fixed ones are not enough: an app that rounds right only for those would pass. The check therefore also compares every bill up to $30, with each tip, for 1 to 7 people, with a formula of its own. A bug that shows only above $30 could still get past it.

The agent can change `app/app_tests.blood`. That is why the oath also requires one of the app's own tests: Tears breaks the code in a copy, and refuses a required test that doesn't notice.

The seal is only as good as the oath. Without the independent check in it, Tears seals the app with the wrong rounding, as the runs in #131 showed.

## Measured

Six runs on January 1, 2027, three for each bug, one after the other. All six were repaired on Claude Code's first try and sealed on Tears' first try. The middle value, with the lowest and highest:

| Bug | Runs sealed | Tries | Claude Code | One seal | Whole run | Cost of a run |
|---|---|---|---|---|---|---|
| Compiler error | 3 of 3 | 1 | 19 s (17 to 19) | 35 s (34 to 36) | 55 s (55 to 57) | $0.05 to $0.07 |
| Wrong rounding | 3 of 3 | 1 | 17 s (15 to 19) | 33 s (32 to 34) | 60 s (56 to 61) | $0.05 to $0.06 |

Before the check had the sweep of every small bill, eleven more runs, six and five, were also all sealed on the first try, in 56 to 67 seconds each. One of them cost $0.10. No run failed, and none was left out.

The whole run also has the bug being put in, the checks and the builds. The computer: a laptop with an AMD Ryzen 9 7845HX, running Ubuntu 24.04 in Docker on Windows, with 8 processors and 3.5 GB of memory for the container.

One difference from the steps above: in my runs, Claude Code itself ran outside the container, and a small relay passed it what `agent.sh` started, with the same options. So my sign-in never went into the container. Signing in to Claude Code on the same Linux computer, as the steps say, was not tried.

## Versions

| | |
|---|---|
| Lovablood | `6101922`, the last one tried here with Blood 0.0.28. Its tip splitter is older than the one in `examples/` now |
| Blood | 0.0.28. In the review of this experiment, `demo.sh` also passed with Blood 0.0.30 and Lovablood `d9f7349`, before the last changes to it |
| Sweat | 0.0.5, `07aa293` |
| Tears | 0.0.16, `44133cb` |
| Claude Code | 2.1.358 |
| Model | `claude-sonnet-5-6` |

They are all in `env.sh`. Everything is installed in `work/`, which git ignores, with a Lovablood of its own on port 4731. Your own Lovablood, its projects and your Blood are left alone. Delete `work/` to remove it. `work/runs` has Claude Code's full transcripts, so don't share that folder.

## Limits

- The bugs are one line each and put in on purpose. The brief says that the last change broke the app, and the agent can read that change. This shows that the loop works, not how well it does on a hard bug.
- One app, one model, one computer.
- Lovablood is fine with the extra package in a project: changing the app, going on after a refusal and building all work. Publishing and updating such a project were not tried.

## What got in the way

- After a refused change, there was no direct way to ask Lovablood for the errors again. `app_status` says that a change is waiting, but not what is wrong with it. The edit that changes nothing is a way around that.
- Blood's installer makes the version it installs the default one. `setup.sh` gives it a home of its own, so yours stays as it is.
