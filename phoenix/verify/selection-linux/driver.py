# SPDX-License-Identifier: Apache-2.0
"""Exercise the real GTK guest timeline in a new Xvfb session."""
import json
import os
import re
import subprocess
import time
from collections import Counter, deque
from datetime import datetime
from pathlib import Path

OUT = Path("/results")
if not (Path("/.dockerenv").exists() and os.getuid() != 0 and
        re.fullmatch(r":\d+", os.environ["DISPLAY"]) and
        os.environ["XAUTHORITY"].startswith("/tmp/xvfb-run.") and
        [dev.name for dev in Path("/sys/class/net").iterdir()] == ["lo"]):
    raise RuntimeError("Run only inside the disposable selection container")


def run(*args, check=True, timeout=5):
    return subprocess.run(args, capture_output=True, check=check, timeout=timeout, text=True).stdout


def mouse(*args):
    return run("xdotool", *map(str, args)).strip()


def verify_owner():
    if mouse("getactivewindow") != window or int(mouse("getwindowpid", window)) != app.pid:
        raise RuntimeError("Phoenix lost focus")


def capture(name):
    verify_owner()
    run("import", "-silent", "-window", window, str(OUT / (name + ".png")))


def bus(dest, path, method, *arguments):
    return run("gdbus", "call", "--session", "--dest", dest, "--object-path",
               path, "--method", method, *arguments, check=False, timeout=3).strip()


def role_snapshot():
    dbus = "org.freedesktop.DBus"
    path = "/org/freedesktop/DBus"
    peers = bus(dbus, path, dbus + ".ListNames")
    data = []
    nodes = []
    for peer in re.findall(r"':\d+\.\d+'", peers):
        name = peer.strip("'")
        if f"uint32 {app.pid}," not in bus(dbus, path, dbus + ".GetConnectionUnixProcessID", name):
            continue
        root = "/org/a11y/atspi/accessible/root"
        accessible = "org.a11y.atspi.Accessible"
        queue = deque([root])
        visited = set()
        while queue and len(visited) < 400:
            current = queue.popleft()
            if current in visited:
                continue
            visited.add(current)
            role = bus(name, current, accessible + ".GetRoleName")
            if not role:
                continue
            label = bus(name, current, "org.freedesktop.DBus.Properties.Get", accessible, "Name")
            children = bus(name, current, accessible + ".GetChildren")
            paths = re.findall(r"'(/[^']+)'", children)
            queue.extend(paths)
            nodes.append(dict(peer=name, path=current, role=role.removeprefix("('").removesuffix("',)"),
                              name=label.removeprefix("(<'").removesuffix("'>,)"), children=paths))
        if len(visited) >= 400:
            raise RuntimeError("Unexpectedly large AT-SPI tree")
        cache = bus(name, "/org/a11y/atspi/cache", "org.a11y.atspi.Cache.GetItems")
        if cache:
            data.append(dict(peer=name, cache=cache))
    (OUT / "atspi.json").write_text(json.dumps(data, ensure_ascii=False))
    (OUT / "roles.json").write_text(json.dumps(nodes, ensure_ascii=False, indent=2))
    mixed = next(node for node in nodes if node["role"] == "label" and node["name"].startswith("夜 旅（たび）"))
    return dict(nodes=len(nodes), roles=Counter(node["role"] for node in nodes)), mixed


def mixed_selection(node):
    # Enlarging the guest window does not enlarge its independently
    # scrollable timeline. Scroll that list, then locate the actual text.
    def bounds():
        reply = bus(node["peer"], node["path"], "org.a11y.atspi.Component.GetExtents", "1")
        values = re.findall(r"-?\d+", reply)
        if len(values) != 4:
            raise RuntimeError("Missing AT-SPI window coordinates: " + reply)
        return tuple(map(int, values))

    verify_owner()
    before = bounds()
    mouse("mousemove", "--window", window, 445, 810)
    mouse("click", "--repeat", 3, "--delay", 80, 5)
    previous = None
    for _ in range(30):
        time.sleep(.1)
        current = bounds()
        if current == previous and current[1] < before[1]:
            break
        previous = current
    else:
        raise RuntimeError(f"Guest timeline did not settle: {before} -> {previous}")
    report["mixedLayout"] = dict(initial=before, visible=current)
    print("mixed layout", before, current, flush=True)
    capture("mixed-timeline")
    x, y, width, height = current
    if width < 220 or height <= 0:
        raise RuntimeError(f"Unexpected mixed paragraph dimensions: {current}")
    return copy_case("mixed", (x + 1, y + height // 2), (x + 221, y + height // 2))


def drag(start, end):
    verify_owner()
    mouse("mousemove", "--window", window, *start)
    mouse("mousedown", 1)
    try:
        for i in range(1, 19):
            point = [round(a + (b - a) * i / 18) for a, b in zip(start, end)]
            mouse("mousemove", "--window", window, *point)
            time.sleep(.025)
    finally:
        mouse("mouseup", 1)
    time.sleep(.35)


def clipboard():
    return subprocess.check_output(["/tmp/read-clipboard"], timeout=3).decode("utf-8")


def highlight_pixels(name, start, end):
    region = f"{end[0]-start[0]+4}x{end[1]-start[1]+25}+{start[0]-2}+{start[1]-12}"

    def pixels(frame):
        return subprocess.check_output([
            "convert", str(OUT / (frame + ".png")), "-crop", region,
            "+repage", "-depth", "8", "rgb:-"
        ], timeout=4)

    base, selected = pixels("mixed-timeline" if name == "mixed" else "timeline"), pixels(name)
    return sum(1 for i in range(0, len(selected), 3)
               if selected[i+2] - selected[i] > 40 and base[i:i+3] != selected[i:i+3])


def copy_case(name, start, end):
    drag(start, end)
    capture(name)
    before = clipboard()
    mouse("key", "--delay", 85, "ctrl+c")
    time.sleep(.3)
    verify_owner()
    text = clipboard()
    print(name, start, end, repr(text), flush=True)
    if not text or text == before:
        raise RuntimeError(name + " did not change the X11 clipboard on Ctrl+C")
    changed = highlight_pixels(name, start, end)
    if changed < 80:
        raise RuntimeError(name + " lacks a visible selection")
    return dict(name=name, start=start, end=end, before=before, text=text, highlightPixels=changed)


def wait_for_window():
    for _ in range(130):
        if app.poll() is not None:
            raise RuntimeError("Phoenix exited early")
        windows = run("xdotool", "search", "--onlyvisible", "--pid", str(app.pid),
                      "--name", "Phoenix", check=False).splitlines()
        if windows:
            return windows[0]
        time.sleep(.1)
    raise RuntimeError("Phoenix window missing")


report = dict(passed=False, cases=[])
with (OUT / "client.log").open("w") as logs:
    app = subprocess.Popen(["./Phoenix"], stdout=logs, stderr=logs)
    try:
        window = wait_for_window()
        mouse("windowactivate", "--sync", window)
        time.sleep(2.5)
        capture("timeline")
        size = run("identify", "-format", "%wx%h", str(OUT / "timeline.png"))
        if size != "1440x900":
            raise RuntimeError("Unexpected GTK window geometry " + size)
        if clipboard():
            raise RuntimeError("Expected a fresh X11 clipboard")
        report.update(pid=app.pid, display=os.environ["DISPLAY"], window=window, size=size)
        report["cases"].append(copy_case("ruby", (201, 608), (326, 608)))
        report["cases"].append(copy_case("table", (209, 708), (303, 740)))
        report["cases"].append(copy_case("time", (201, 845), (449, 845)))
        mouse("windowsize", "--sync", window, 1440, 1200)
        time.sleep(1)
        capture("mixed-unscrolled")
        report["mixedSize"] = run("identify", "-format", "%wx%h", str(OUT / "mixed-unscrolled.png"))
        report["atspi"], mixed_node = role_snapshot()
        print("AT-SPI", report["atspi"], flush=True)
        report["mixed"] = mixed_selection(mixed_node)
        years = int((time.time() - 1700000000) / 31536000 + .5)
        stamp = datetime.fromtimestamp(1700000000).strftime("%Y/%m/%d %H:%M:%S")
        report["expected"] = [
            "春游 星塔 旅人归来", "日期\t地点\n今天\t東京", f"集合 {stamp} ({years}年前)"
        ]
        requests = [json.loads(line)["event"] for line in (OUT / "requests.jsonl").read_text().splitlines()]
        if "notes/local-timeline" not in requests or "fixture-error" in requests or "notes/create" in requests:
            raise RuntimeError("Unexpected fixture traffic")
        report["passed"] = ([item["text"] for item in report["cases"]] == report["expected"]
                            and report["mixed"]["text"] == "夜 旅 🌙 :camp: @guide 地图 终")
    finally:
        (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
        if app.poll() is None:
            app.terminate()
            app.wait(timeout=5)
