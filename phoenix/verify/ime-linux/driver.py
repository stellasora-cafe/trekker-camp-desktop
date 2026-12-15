# SPDX-License-Identifier: Apache-2.0
"""Exercise the unmodified release on its private X server with real IBus keys."""
import json
import os
from pathlib import Path
import re
import subprocess
import time

OUT = Path("/results")
TRACE = Path("/tmp/ibus.log")
CLIENT = Path("/tmp/client.log")
SCENARIO = os.environ["SCENARIO"]
report = dict(scenario=SCENARIO, mode=os.environ["MODE"], timeline=os.environ["TIMELINE"],
              passed=False, checkpoints=[], errors=[])
offset = 0


def require(condition, description):
    if not condition:
        raise RuntimeError(description)


def check(condition, description):
    if not condition:
        report["errors"].append(description)


def run(*args):
    return subprocess.check_output(args, text=True, timeout=8).strip()


def guard():
    require(Path("/.dockerenv").exists() and os.listdir("/sys/class/net") == ["lo"],
            "Private loopback-only container required")
    require(re.fullmatch(r":[0-9]+", os.environ["DISPLAY"]) and
            os.environ["XAUTHORITY"].startswith("/tmp/xvfb-run."), "Private Xvfb required")


def owner(active=True):
    guard()
    require(app.poll() is None and run("xdotool", "getwindowpid", window) == str(app.pid),
            "Phoenix test window lost")
    require(Path(f"/proc/{app.pid}/exe").resolve().parent == Path.cwd(),
            "Unexpected executable directory")
    if active:
        require(run("xdotool", "getactivewindow") == window, "Phoenix test window is not active")


def keys(*steps):
    for step in steps:
        owner()
        with (OUT / "keys.log").open("a") as stream:
            print(round(time.time() * 1000), step, file=stream)
        if isinstance(step, tuple):
            run("xdotool", "mousemove", "--window", window, *map(str, step), "click", "1")
            time.sleep(.8)
        elif step in ("libpinyin", "mozc-jp", "xkb:us::eng"):
            run("ibus", "engine", step)
            time.sleep(.6)
            require(run("ibus", "engine") == step, "IBus could not select " + step)
        else:
            run("xdotool", "key", "--delay", "110", step)
            time.sleep(.1)


def events():
    """Read engine messages, excluding forwarded copies on the panel and client."""
    global offset
    with TRACE.open("rb") as stream:
        stream.seek(offset)
        chunk = stream.read()
        offset = stream.tell()
    interface = member = None
    for line in chunk.decode("utf-8", "replace").splitlines():
        if "interface -> " in line:
            interface = line.split("'")[1]
        if "member -> " in line:
            member = line.split("'")[1]
        if not line.startswith("  Body: "):
            continue
        if interface == "org.freedesktop.IBus.Engine":
            values = re.findall(r"'IBusText', @a\{sv\} \{\}, '([^']*)'", line)
            if member in ("UpdatePreeditText", "CommitText") and values:
                yield {member: values[0]}
            elif member == "UpdateLookupTable" and values:
                yield {member: values[:5]}
            elif member == "HidePreeditText":
                yield {member: True}
        interface = member = None


def capture(name, expected_count=0, *, empty=None, enabled=False):
    started = time.monotonic()
    time.sleep(.55)
    owner()
    if empty is not None:
        # A software-rendered animation can take several frames to reflect the
        # input's compositing state. Poll only the button, without injecting keys.
        while time.monotonic() - started < 4:
            run("import", "-silent", "-window", "root", "-crop", "1x1+890+50", "/tmp/button.png")
            sample = run("convert", "/tmp/button.png", "-format", "%[pixel:p{0,0}]", "info:")
            if (sample != empty) == enabled:
                break
            time.sleep(.16)
    waited = round((time.monotonic() - started) * 1000)
    target = str(OUT / (name + ".png"))
    # IBus candidate panels can be separate X windows.
    run("import", "-silent", "-window", "root", target)
    button = run("convert", target, "-format", "%[pixel:p{890,50}]", "info:")
    if empty is not None:
        check((button != empty) == enabled, f"{name}: send button did not reach enabled={enabled}")
    entries = [json.loads(line) for line in (OUT / "requests.jsonl").read_text().splitlines()]
    count = sum(entry["event"] == "notes/create" for entry in entries)
    posts = [entry["text"] for entry in entries if entry["event"] == "accepted"]
    check(not any(e["event"] == "fixture-error" for e in entries), "Fixture error")
    check(count == expected_count and len(posts) == count, f"{name}: expected {expected_count} post(s), got {count}")
    stat = Path(f"/proc/{app.pid}/stat").read_text().rsplit(") ", 1)[1].split()
    data = dict(step=name, at=round(time.time() * 1000), waitMs=waited, cpuTicks=int(stat[11]) + int(stat[12]),
                engine=run("ibus", "engine"), button=button, events=list(events()), requests=count, posts=posts)
    report["checkpoints"].append(data)
    print(name, data["engine"], button, count, posts, flush=True)
    return data


def test():
    owner(False)
    # The executable may re-exec before opening the window. Read only its IBus override.
    setting = subprocess.run(["grep", "-az", "^IBUS_ENABLE_SYNC_MODE=", f"/proc/{app.pid}/environ"],
                             stdout=subprocess.PIPE, timeout=5)
    require(setting.returncode in (0, 1), "Could not read the IBus setting")
    value = setting.stdout.rstrip(b"\0").partition(b"=")[2].decode("ascii") if setting.returncode == 0 else None
    report["ibusVersion"] = run("ibus", "version")
    report["clientSyncMode"] = value
    print("IBUS_ENABLE_SYNC_MODE", value, flush=True)
    if report["mode"] == "async":
        check(value == "false", "The desktop app replaced an explicit IBus setting")
    elif report["ibusVersion"].split("-")[0] == "IBus 1.5.29":
        check(value == "0", "The desktop app did not enable the IBus 1.5.29 workaround")
    started = time.monotonic()
    focused = False
    while time.monotonic() - started < 1.5:
        active = subprocess.run(["xdotool", "getactivewindow"], capture_output=True, text=True, timeout=3)
        if active.returncode == 0 and active.stdout.strip() == window:
            focused = True
            break
        time.sleep(.05)
    report["autoFocus"] = focused
    report["focusWaitMs"] = round((time.monotonic() - started) * 1000)
    if not focused:
        run("xdotool", "windowactivate", "--sync", window)
    run("xdotool", "windowmove", window, "0", "0")
    time.sleep(1.5)
    visible = run("xdotool", "search", "--onlyvisible", "--pid", str(app.pid), "--name", "Phoenix")
    report["visibleWindows"] = len(visible.splitlines())
    check(report["visibleWindows"] == 1, "More than one Phoenix window appeared")
    geometry = run("xdotool", "getwindowgeometry", "--shell", window)
    require("WIDTH=1440\nHEIGHT=900" in geometry, "Expected 1440x900 release geometry")
    capture("guest")
    keys((335, 355))
    time.sleep(1)
    capture("login")
    require('"event":"i"' in (OUT / "requests.jsonl").read_text(), "Synthetic account login failed")
    keys((120, 808))
    empty = capture("composer")["button"]
    baseline = SCENARIO == "baseline"
    if not baseline:
        keys("a")
        capture("seed", empty=empty, enabled=True)

    if SCENARIO == "mozc":
        keys("mozc-jp", "Zenkaku_Hankaku", *"kanji")
        kana = capture("kana")
        check({"UpdatePreeditText": "かんじ"} in kana["events"], "Kana preedit missing")
        keys("space", "space")
        candidates = capture("candidates", empty=empty)
        words = [e["UpdatePreeditText"] for e in candidates["events"] if "UpdatePreeditText" in e]
        check(words[-2:] == ["感じ", "漢字"], "Mozc did not advance to the second candidate")
        confirm, selected = "Return", "漢字"
    else:
        keys("libpinyin", *"nihao")
        candidates = capture("candidates", empty=empty)
        check(any(e.get("UpdateLookupTable", [])[:2] == ["你好", "你好吗"] for e in candidates["events"]),
              "Pinyin candidate list missing")
        confirm, selected = "2", "你好吗"

    if not baseline:
        keys("ctrl+Return")
        during = capture("guarded", empty=empty)
        check(not any("CommitText" in e for e in during["events"]), "Ctrl+Enter committed a candidate unexpectedly")

    keys(confirm)
    committed = capture("selected", empty=None if baseline else empty, enabled=True)
    commits = [e["CommitText"] for e in committed["events"] if "CommitText" in e]
    check(commits == [selected], "Incorrect IME commit")
    if baseline:
        keys("xkb:us::eng", *"abc")
        capture("english", empty=empty, enabled=True)
        expected = selected + "abc"
    else:
        expected = "a" + selected

    keys("ctrl+Return")
    time.sleep(1)
    final = capture("sent", 1)
    check(final["posts"] == [expected], "Posted text did not match the selected candidate")


guard()
with CLIENT.open("wb") as output:
    app = subprocess.Popen(["./Phoenix"], stdout=output, stderr=output)
try:
    window = run("xdotool", "search", "--sync", "--onlyvisible", "--pid", str(app.pid),
                 "--name", "Phoenix").splitlines()[0]
    test()
except Exception as error:
    report["errors"].append(str(error))
finally:
    if app.poll() is None:
        app.terminate()
        try:
            app.wait(timeout=4)
        except subprocess.TimeoutExpired:
            app.kill()
            app.wait()
    report["ibusWarnings"] = [s for s in CLIENT.read_text(errors="replace").splitlines() if "IBUS-WARNING" in s]
    report["passed"] = not report["errors"]
    (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(report["errors"] or "passed")
raise SystemExit(0 if report["passed"] else 1)
