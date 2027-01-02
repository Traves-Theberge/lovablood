# Blood Oath in a Lovablood app (experiment)

A small local app, started as a Lovablood project, where one made-up person can sign up, confirm their address, sign in, see that they are signed in, and sign out. Accounts and sessions are handled by [Blood Oath](https://github.com/baronunread/blood-oath) `v0.3.0` on the server side. Lovablood's own accounts and tables are not used.

> **This is an experiment and not for real users.** Blood is pre-alpha. Blood's documentation calls AWS-LC itself audited, but Blood's bindings to it, the primitives Blood Oath still calls directly (such as SHA-256 and HMAC-SHA-1), and Blood Oath itself have not been audited. Blood Oath's README still says "Not for real users". Use this demo only on your own computer, with made-up addresses and passwords. No letter is sent: confirmation links and other letters are printed in the terminal that runs the server.

This is the demo for [lovablood#67](https://github.com/adirbenyossef/lovablood/issues/67). Deployment, real email, real credentials, GitHub sign-in, passkeys, two-factor and organizations are not part of it.

## What you need to install

- **Blood 0.0.30.** Lovablood installs it with `scripts/install-blood.sh` from a Lovablood checkout. You can also install it with Blood's own installer:

      curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/v0.0.30/tools/install/install.sh | sh -s -- --version 0.0.30

  The `blood` command then has to be on `PATH`. If it is not, set `BLOOD=/path/to/blood` when you run the commands below.
- **Clang 16 or newer** and **`wasm-ld`** (from LLD). On Ubuntu or Debian: `sudo apt install clang lld`. On macOS Apple Silicon, Blood 0.0.30 asks for Apple Clang 17 or newer, or upstream Clang 18 or newer: run `brew install llvm lld`, then tell Blood which Clang to use if the system one is older:

      export BLOOD_CC="$(brew --prefix llvm)/bin/clang"

  Set `BLOOD_CC` to the Clang binary you want Blood to use, and keep it set for `./build.sh` and `./check.sh`. This project was built and run with Blood 0.0.30 and Homebrew LLVM 21.1.8 (`BLOOD_CC=/opt/homebrew/opt/llvm@21/bin/clang`) on macOS 15.3 (arm64), with Blood Oath `v0.3.0`.
- **`curl`**, for the one-command check.
- A network connection the first time: `./build.sh` fetches Blood Oath `v0.3.0` from GitHub into Blood's package cache. No Lovablood installation is needed to build or run the exported project.

## Build and run

From this folder (`experiments/blood-oath`):

    ./build.sh
    cd dist && ./server 8080

Open <http://localhost:8080>. The server listens on this computer only.

`blood run server` in this folder starts the same app too. The server keeps its data in `data/` beside the folder it is started from, or in the folder named by `HEART_DIR`. Blood Oath's SQLite database is `oath.db` inside that data folder, so `cd dist && ./server 8080` keeps it in `dist/data/oath.db`. Delete that folder or point `HEART_DIR` at a new empty folder to start over. Nothing goes to Lovablood's own tables.

## Try it in the browser

- Press **Create an account**, enter `Ada` if you like, `ada@example.com`, and a password of at least 8 characters (for example `correct horse battery`). Press **Create account**.
- Look at the terminal running the server. It prints a letter addressed to `ada@example.com` with a link like `http://localhost:8080/confirm#token=...`. Nothing is sent.
- Open that link in the browser, or paste the link (or just its token) into the **Confirmation link or token** field and type the password again. Press **Confirm account**.
- The page now says **You are signed in as ada@example.com**. Reload the page: Blood Oath's session cookie keeps you signed in.
- Press **Sign out**. Press **Sign in**, enter `ada@example.com` and a wrong password to see **Wrong e-mail or password**, then the right password to sign in again.

## One-command check

From this folder, with `blood` on `PATH`:

    ./check.sh

It runs `./build.sh`, starts the server on port 8787 with a fresh temporary data folder (an empty SQLite database), and checks through Blood Oath's real HTTP routes:

- sign-up as `ada@example.com` returns 204, and the server prints the confirmation letter for `ada@example.com`
- the token from the printed letter confirms the account and opens a session
- the session cookie names `ada@example.com`
- sign-out returns 204 and the session endpoint returns 401
- a wrong password is refused with 401 `InvalidCredentials` and leaves nobody signed in
- the right password signs in again, the session names `ada@example.com`, and a final sign-out ends it

It stops the server, removes its temporary folder, prints every step, and ends with `PASS: ...` (exit code 0) or `FAIL: ...` (exit code 1). If port 8787 is busy, run `PORT=8788 ./check.sh`.

## How it is put together

This folder has the files an exported Lovablood project has: `app/`, `vein/`, `web/`, `heart/`, `server/`, `build.sh`, `workspace.blood` and `package.lock`. It started in the same shape as the Notes example export, and `app/` was replaced by the sign-in demo.

- `app/` is a normal Lovablood app with no dependencies. It draws the forms and calls Blood Oath's routes through `vein.Cmds.fetch`. Lovablood's own accounts and data tables stay off.
- `server/package.blood` adds Blood Oath `v0.3.0` as Git dependencies (`oath`, `oath.http`, `oath.sql`) plus its SQLite, SQL, crypto and TLS providers. `heart/` and the rest of the server are otherwise unchanged.
- `server/main.blood` opens Blood Oath's SQLite database at `$HEART_DIR/oath.db`, runs its migrations, prints letters through an `oath.Mailer` layer instead of sending them, and mounts Blood Oath's HTTP routes under `/api/auth` on the same port as the Lovablood server. Blood Oath's `oath.http.serve_with` runs its own auth threads and worker pool; Lovablood's `heart.Desk` answers the app's own worker routes inside that pool. The app's pages and static files still come from Lovablood's `Site` and `heart.WithData`.
- The server's `crypto.awslc` dependency has `caps: [.Random]`. Blood 0.0.29 changed `crypto.awslc` to declare that capability, so an app on Blood 0.0.30 has to write it in its `package.blood`. It is a manifest requirement of Blood 0.0.30, not a change to a library.
- Blood Oath's MongoDB packages are not included. The whole Blood Oath workspace does not pass `blood check` on Blood 0.0.30 yet because of one function in its vendored `mongo/client.blood`, which this demo does not need.

### Changes to this project's own copy of `vein/host.js`

The exported project's own copy of `vein/host.js` has two small, demo-only changes. Stock `vein/`, `starter/`, `cli/` and `studio/` in the Lovablood repository are not touched.

- On a same-origin `fetch` POST to `/api/auth/*`, it sends `content-type: application/json`. Blood Oath's POST routes require JSON, while the browser sends a string body as `text/plain` by default.
- When the page is opened at a confirmation link, it keeps the `#token=...` fragment in storage for the `/confirm` page to read with `cmds.load("oath_token", ...)`, then removes the fragment from the address bar. Vein's page address never includes the fragment.

Both are gaps in the stock host rather than in Blood Oath, and are worth raising upstream separately.

## Limits

- Local HTTP only, on `localhost`. There is no TLS, no proxy, no `--public` mode and no Dockerfile, and no per-client rate limit (`client_header` is not set, so Blood Oath warns about that at startup).
- Not for real users, and not to be exposed to a network. See the warning at the top.
- Letters are printed to stderr and discarded. There is no mail queue, no password reset and no email change flow.
- Only sign-up, confirmation, sign-in, session check and sign-out are wired. GitHub sign-in, passkeys, two-factor, organizations, API keys and device login are not included.
