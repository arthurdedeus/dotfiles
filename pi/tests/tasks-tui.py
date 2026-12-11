import fcntl
import json
import os
from pathlib import Path
import pty
import re
import select
import shutil
import signal
import struct
import subprocess
import tempfile
import termios
import time


root = Path(__file__).resolve().parents[1]
proof = Path(tempfile.mkdtemp(prefix="pi-tasks-tui-"))
state_file = proof / "state.json"
fixture = proof / "fixture.ts"
fixture.write_text(f'''
import {{ writeFileSync }} from "node:fs";
import registerTasks from {json.dumps(str(root / "extensions/tasks/index.ts"))};
export default function (pi) {{
  let tool;
  const api = Object.create(pi);
  api.registerTool = definition => {{ tool = definition; pi.registerTool(definition); }};
  registerTasks(api);
  pi.registerCommand("test-agent-plan", {{
    handler: async (title, ctx) => {{
      try {{
        await tool.execute("test-agent", {{ action: "plan", titles: [title] }}, undefined, undefined, ctx);
        ctx.ui.notify("Agent plan applied", "info");
      }} catch (error) {{ ctx.ui.notify(error.message, "error"); }}
    }},
  }});
  pi.registerCommand("test-task-state", {{
    handler: async (_args, ctx) => {{
      const result = await tool.execute("test-state", {{ action: "list" }}, undefined, undefined, ctx);
      writeFileSync({json.dumps(str(state_file))}, JSON.stringify(result.details));
      ctx.ui.notify("Test state saved", "info");
    }},
  }});
}}
''')

master, slave = pty.openpty()
fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 36, 100, 0, 0))
env = {**os.environ, "PI_CODING_AGENT_DIR": str(proof / "agent"), "PI_OFFLINE": "1", "PI_TELEMETRY": "0", "TERM": "xterm-256color"}
for key in ["PI_SESSION_FILE", "PI_SESSION_ID", "HC_TERMINAL_ID", "ORCA_TERMINAL_ID"]:
    env.pop(key, None)
process = subprocess.Popen([
    shutil.which("pi"), "--offline", "--no-extensions", "--extension", str(fixture),
    "--no-skills", "--no-prompt-templates", "--no-context-files", "--no-session",
    "--provider", "anthropic", "--model", "claude-sonnet-4-5", "--tui-mode", "regular",
], cwd=proof, env=env, stdin=slave, stdout=slave, stderr=slave, start_new_session=True)
os.close(slave)
raw = bytearray()
checks = []
ansi = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)")


def text_since(offset=0):
    return ansi.sub("", raw[offset:].decode("utf-8", errors="replace"))


def drain(seconds=0.15):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        ready, _, _ = select.select([master], [], [], min(0.05, max(0, deadline - time.monotonic())))
        if ready:
            try:
                chunk = os.read(master, 65536)
            except OSError:
                return
            if not chunk:
                return
            raw.extend(chunk)
            if b"\x1b[6n" in chunk:
                os.write(master, b"\x1b[1;1R")
            if b"\x1b[?u" in chunk:
                os.write(master, b"\x1b[?0u")


def expect(needle, offset=0, timeout=12):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        drain()
        if needle in text_since(offset):
            checks.append(needle)
            return
        if process.poll() is not None:
            break
    raise AssertionError(f"Missing {needle!r}. Process={process.poll()}\n{text_since(offset)[-5000:]}")


def send(command):
    offset = len(raw)
    os.write(master, ("\x1b[200~" + command + "\x1b[201~").encode())
    drain(0.1)
    os.write(master, b"\r")
    return offset


def key(value):
    os.write(master, value)
    drain(0.2)


def snapshot():
    state_file.unlink(missing_ok=True)
    send("/test-task-state")
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        drain()
        if state_file.exists():
            return json.loads(state_file.read_text())
    raise AssertionError("The task state snapshot was not written.")


try:
    expect("Tasks [manual]")
    offset = send("/tasks plan Implement footer | Test task history")
    expect("Plan #1 Implement footer", offset)
    offset = send("/tasks start 1")
    expect("Start #1 Implement footer", offset)
    offset = send("/tasks")
    expect("/tasks: collapse", offset)
    offset = send("/tasks panel")
    expect("Enter manage", offset)
    key(b"\x1b")
    offset = send("/tasks history")
    expect("Tasks history [manual]", offset)
    expect("user", offset)
    key(b"\x1b")

    offset = send("/test-agent-plan Approved agent task")
    expect("Approve task change?", offset)
    key(b"\x1b[A")
    key(b"\r")
    expect("Agent plan applied", offset)
    assert len(snapshot()["tasks"]) == 3

    offset = send("/test-agent-plan Denied agent task")
    expect("Approve task change?", offset)
    key(b"\x1b[B")
    key(b"\r")
    expect("The user declined", offset)
    assert len(snapshot()["tasks"]) == 3

    offset = send("/tasks auto")
    expect("Task mode: auto", offset)
    offset = send("/test-agent-plan Automatic agent task")
    expect("Agent plan applied", offset)
    assert "Approve task change?" not in text_since(offset)
    assert snapshot()["mode"] == "auto"
    assert len(snapshot()["tasks"]) == 4

    offset = send("/tasks manual")
    expect("Task mode: manual", offset)
    offset = send("/test-agent-plan Approval required again")
    expect("Approve task change?", offset)
    key(b"\x1b")
    expect("The user declined", offset)
    assert len(snapshot()["tasks"]) == 4

    offset = send("/tasks panel")
    expect("Enter manage", offset)
    key(b"\r")
    expect("Pause", offset)
    key(b"\x1b[B")
    key(b"\r")
    drain(0.5)
    key(b"\x1b")
    finished = snapshot()["tasks"][0]
    assert finished["status"] == "done" and "acceptedAt" not in finished
    offset = send("/tasks accept 1")
    expect("Accept #1", offset)
    assert snapshot()["tasks"][0]["acceptedAt"]

    fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", 18, 38, 0, 0))
    os.killpg(process.pid, signal.SIGWINCH)
    drain(0.5)
    assert process.poll() is None
    checks.append("narrow-terminal resize survived")
    print(json.dumps({"proof_dir": str(proof), "checks": checks, "final_state": snapshot()}, indent=2))
finally:
    (proof / "terminal.ansi").write_bytes(raw)
    (proof / "terminal.txt").write_text(text_since())
    if process.poll() is None:
        os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=4)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait(timeout=4)
    os.close(master)
