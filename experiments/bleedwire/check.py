#!/usr/bin/env python3
"""One-command, no-agent, no-AI-key check of Bleedwire's MCP answers on a Lovablood app.

Usage, from the Lovablood repository root:
    python3 experiments/bleedwire/check.py /path/to/bleedwire [path/to/wheres-the-sun.zip]

The app ZIP is extracted into a temporary folder, so the repository is never written.
Expected callers, impact and tests are derived from the extracted source by bloodsrc.py,
not read from a recorded snapshot, so a new export of the app does not need new numbers.
Exit 0 and print PASS when every comparison holds; otherwise print FAIL and exit 1.
"""
import hashlib
import json
import select
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bloodsrc  # noqa: E402

REQUIRED_TOOLS = {"bleedwire_callers", "bleedwire_impact", "bleedwire_test_gate"}
Q1 = "vein.escape_into"
Q2 = "vein.plain_path"


class Failure(Exception):
    pass


def snapshot(root: Path) -> dict:
    return {
        str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(root.rglob("*"))
        if p.is_file()
    }


class Server:
    def __init__(self, binary: str, app: Path):
        self.app = app
        self.p = subprocess.Popen(
            [binary, str(app), "--no-cache", "--mcp"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, bufsize=1,
        )
        self.seq = 0
        self.started = time.perf_counter()
        self.req("initialize", {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "lovablood-bleedwire-check", "version": "1"},
        })
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
        self.p.stdin.flush()

    def req(self, method, params=None):
        self.seq += 1
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.seq, "method": method, "params": params or {}}) + "\n")
        self.p.stdin.flush()
        if not select.select([self.p.stdout], [], [], 30)[0]:
            raise Failure(f"timed out waiting for {method}")
        line = self.p.stdout.readline()
        if not line:
            raise Failure("bleedwire closed its output: " + self.p.stderr.read())
        res = json.loads(line)
        if "error" in res:
            raise Failure(str(res["error"]))
        return res["result"]

    def tools(self):
        return {t["name"] for t in self.req("tools/list").get("tools", [])}

    def call(self, tool, name):
        args = {"name": name, "json": True}
        if tool == "bleedwire_test_gate":
            # The default now returns only direct and sibling tests. Ask for every
            # transitive test, which is what the independent source scan derives.
            args["all_reaching"] = True
        result = self.req("tools/call", {"name": tool, "arguments": args})
        if result.get("isError"):
            raise Failure(f"{tool} {name}: {result}")
        text = result["content"][0]["text"].replace(str(self.app) + "/", "")
        return json.loads(text)

    def close(self):
        try:
            if self.p.poll() is None:
                self.p.stdin.close()
                self.p.wait(timeout=3)
        except Exception:
            self.p.kill()
            self.p.wait()


def rows_of(answer, group):
    return answer.get(group, [])


def compare_callers(model, answer, symbol):
    want = model.call_sites(symbol)
    got = set()
    for r in rows_of(answer, "rows"):
        for s in r.get("sites_at", []):
            got.add((r["p"], r["line"], r["n"], s))
    if got != want:
        missing = sorted(want - got)
        extra = sorted(got - want)
        raise Failure(
            f"bleedwire_callers {symbol}: call sites differ from the source scan; "
            f"missing {missing}, extra {extra}"
        )
    callers = {(p, l) for p, l, _n, _s in want}
    return len(callers), len(want)


def compare_reach(model, answer, symbol, group):
    derived = model.impact(symbol)
    if group == "tests":
        derived = {k for k in derived if model.bykey[k].kind == "test"}
    want = {(k[0], k[1]) for k in derived}
    got = {(r["p"], r["line"]) for r in rows_of(answer, group)}
    missed = sorted(want - got)
    if missed:
        raise Failure(f"{symbol}: bleedwire's {group} leave out definitions the source scan reaches: {missed}")
    extra = sorted(got - want)
    return len(got), len(want), extra


def staleness(binary, app: Path, model):
    """Change the temporary copy while a server runs, then restart it."""
    srv = Server(binary, app)
    try:
        before = srv.call("bleedwire_callers", Q2)["count"]
        target = app / "vein" / "app.blood"
        with target.open("a", encoding="utf-8") as f:
            f.write("\npriv fn bleedwire_check_extra_caller(path: str) -> str {\n    plain_path(path)\n}\n")
        stale = srv.call("bleedwire_callers", Q2)["count"]
    finally:
        srv.close()
    t0 = time.perf_counter()
    srv = Server(binary, app)
    try:
        fresh = srv.call("bleedwire_callers", Q2)["count"]
        ms = (time.perf_counter() - t0) * 1000
    finally:
        srv.close()
    changed = bloodsrc.AppModel(app)
    want = len({(p, l) for p, l, _n, _s in changed.call_sites(Q2)})
    if stale != before:
        raise Failure(f"staleness: the running server changed its answer from {before} to {stale} after an edit")
    if fresh != want or fresh != before + 1:
        raise Failure(f"staleness: after a restart bleedwire_callers {Q2} is {fresh}, source scan says {want}")
    return before, stale, fresh, ms


def main():
    args = sys.argv[1:]
    if not 1 <= len(args) <= 2:
        raise SystemExit("Usage: python3 experiments/bleedwire/check.py /path/to/bleedwire [path/to/wheres-the-sun.zip]")
    binary = str(Path(args[0]).resolve())
    here = Path(__file__).resolve().parent
    archive = Path(args[1]).resolve() if len(args) == 2 else (here.parent / "fleam" / "wheres-the-sun.zip").resolve()
    if not Path(binary).is_file():
        raise Failure(f"bleedwire binary not found: {binary}")
    if not archive.is_file():
        raise Failure(f"app archive not found: {archive}")

    with tempfile.TemporaryDirectory(prefix="bleedwire-check-") as tmp_str:
        tmp = Path(tmp_str)
        with zipfile.ZipFile(archive) as z:
            for info in z.infolist():
                dest = (tmp / info.filename).resolve()
                if tmp.resolve() not in dest.parents:
                    raise Failure(f"unsafe archive path: {info.filename}")
            z.extractall(tmp)
        app = tmp / "where-s-the-sun"
        if not app.is_dir():
            raise Failure(f"expected where-s-the-sun/ inside {archive}")
        before = snapshot(app)
        model = bloodsrc.AppModel(app)
        print(f"app: {archive.name}, sha256 {hashlib.sha256(archive.read_bytes()).hexdigest()}")
        print(f"source scan: {sum(1 for _ in app.rglob('*.blood'))} Blood files, {len(model.defs)} definitions")

        srv = Server(binary, app)
        try:
            missing = REQUIRED_TOOLS - srv.tools()
            if missing:
                raise Failure(f"missing MCP tools: {sorted(missing)}")
            print(f"ok tools/list: {len(srv.tools())} tools, including {', '.join(sorted(REQUIRED_TOOLS))}")

            for symbol in (Q1, Q2):
                ans = srv.call("bleedwire_callers", symbol)
                callers, sites = compare_callers(model, ans, symbol)
                print(f"ok bleedwire_callers {symbol}: {callers} callers, {sites} call sites, same as the source scan")

            for symbol in (Q1, Q2):
                ans = srv.call("bleedwire_impact", symbol)
                got, want, extra = compare_reach(model, ans, symbol, "rows")
                note = f", {len(extra)} more that the typed source scan does not link" if extra else ""
                print(f"ok bleedwire_impact {symbol}: {got} definitions, all {want} reached by the source scan are there{note}")
                for p, l in extra:
                    print(f"   extra in bleedwire_impact: {p}:{l}")
                ans = srv.call("bleedwire_test_gate", symbol)
                got, want, extra = compare_reach(model, ans, symbol, "tests")
                note = f", {len(extra)} more that the typed source scan does not link" if extra else ""
                print(f"ok bleedwire_test_gate {symbol}: {got} tests, all {want} reached by the source scan are there{note}")
                for p, l in extra:
                    print(f"   extra in bleedwire_test_gate: {p}:{l}")

            gate = srv.call("bleedwire_test_gate", Q2)
        finally:
            srv.close()

        after_queries = snapshot(app)
        if after_queries != before:
            raise Failure("the app files changed during the read-only MCP queries")
        print("ok app files unchanged after the MCP queries")

        rc = bloodsrc.RuntimeCheck(model)
        listed = rows_of(gate, "tests")
        runs, notrun, unknown = [], [], []
        for r in listed:
            d = [d for d in model.defs if d.path == r["p"] and d.line == r["line"] and d.kind == "test"]
            if not d:
                raise Failure(f"test {r['p']}:{r['line']} from bleedwire_test_gate is not a test in the source")
            verdict, why = rc.classify(d[0], Q2)
            item = (r["p"], r["line"], r["n"], why)
            {"runs": runs, "not run": notrun, "unknown": unknown}[verdict].append(item)
        print(f"ok runtime check {Q2}: {len(runs)} of the {len(listed)} listed tests can run it"
              + (f", {len(unknown)} undecided" if unknown else ""))
        for p, l, n, _why in runs:
            print(f"   runs: {p}:{l} {n}")
        groups = {}
        for p, l, n, why in notrun + unknown:
            groups.setdefault(why, []).append(f"{p}:{l}")
        for why, items in groups.items():
            print(f"   not run ({len(items)}): {why}")

        b, s, f, ms = staleness(binary, app, model)
        print(f"ok staleness: callers of {Q2} before edit {b}, after edit on the running server {s}, "
              f"after restart {f}; restart took {ms:.1f} ms")

        print("ok the staleness edit was made only in the temporary copy, which is removed on exit")

    print("PASS: callers match the source scan, impact and tests include everything the source scan reaches, "
          "the runtime check ran, and staleness was reproduced")


if __name__ == "__main__":
    try:
        main()
    except Failure as e:
        print(f"FAIL: {e}", file=sys.stderr)
        sys.exit(1)
    except Exception as e:
        print(f"FAIL: {type(e).__name__}: {e}", file=sys.stderr)
        sys.exit(1)
