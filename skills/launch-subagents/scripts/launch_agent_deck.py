#!/usr/bin/env python3
"""Launch a Pi subagent through the pi-deck daemon, so it appears in pi-deck and can show dialogs."""

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

POLL_SECONDS = 2
STALL_SECONDS = 180


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", required=True)
    parser.add_argument("--prompt-file", required=True, type=Path)
    parser.add_argument("--model", required=True)
    parser.add_argument("--provider", required=True)
    parser.add_argument("--thinking", default="high")
    parser.add_argument("--tools", default="", help="Comma-separated tool allowlist. Empty keeps Pi's default tools.")
    parser.add_argument("--cwd", type=Path, default=Path("/tmp"))
    parser.add_argument("--task-summary")
    parser.add_argument("--status-dir", type=Path, default=Path("/tmp/pi-subagents"))
    parser.add_argument("--parent-session-id", default=os.environ.get("PI_SESSION_ID"))
    parser.add_argument("--with-skills", action="store_true")
    parser.add_argument("--with-context-files", action="store_true")
    parser.add_argument("--stop-when-done", action="store_true", help="Shut the agent down after it settles instead of leaving it open in pi-deck.")
    parser.add_argument("--daemon-url", default=os.environ.get("PI_DECK_URL", "http://127.0.0.1:7717"))
    parser.add_argument("--token-file", type=Path, default=Path(os.environ.get("PI_DECK_TOKEN_FILE", Path.home() / ".pi/agent/state/pi-deck-token")))
    return parser.parse_args()


def call_daemon(args: argparse.Namespace, token: str, method: str, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(
        f"{args.daemon_url}{path}",
        data=data,
        method=method,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=600) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as error:
        raise RuntimeError(json.loads(error.read() or b"{}").get("error") or f"HTTP {error.code}") from error


def write_json(path: Path, value: dict[str, Any]) -> None:
    temp_path = path.with_suffix(f".{os.getpid()}.tmp")
    temp_path.write_text(json.dumps(value, indent=2, sort_keys=True))
    temp_path.replace(path)


def get_status_state(agent: dict[str, Any], finished: bool) -> str:
    if agent["state"] == "exited":
        return "failed" if agent.get("exitError") else "completed"
    if finished:
        return "completed"
    return {"starting": "starting", "working": "running", "needs_you": "needs_you"}.get(agent["state"], "running")


def main() -> int:
    args = parse_args()
    token = args.token_file.read_text().strip()
    args.status_dir.mkdir(parents=True, exist_ok=True)
    tools = [tool for tool in args.tools.split(",") if tool]
    created = call_daemon(
        args,
        token,
        "POST",
        "/api/managed-agents",
        {
            "name": args.task_summary or args.name,
            "cwd": str(args.cwd.resolve()),
            "provider": args.provider,
            "model": args.model,
            "thinkingLevel": args.thinking,
            "prompt": args.prompt_file.read_text(),
            "parentSessionId": args.parent_session_id,
            "isolation": {"tools": tools, "noSkills": not args.with_skills, "noContextFiles": not args.with_context_files},
        },
    )["agent"]
    agent_id = created["id"]
    prefix = f"{re.sub(r'[^A-Za-z0-9_.-]+', '-', args.name)}-{agent_id}"
    status_path = args.status_dir / f"{prefix}.status.json"
    final_path = args.status_dir / f"{prefix}.final.txt"
    started_at = time.time()
    last_progress_at = started_at
    last_event_at = created.get("lastEventAt")
    print(json.dumps({"agentId": agent_id, "status": str(status_path), "final": str(final_path)}), flush=True)

    while True:
        result = call_daemon(args, token, "GET", f"/api/managed-agents/{agent_id}")
        agent = result["agent"]
        last_text = result.get("lastAssistantText")
        if agent.get("lastEventAt") != last_event_at:
            last_event_at = agent.get("lastEventAt")
            last_progress_at = time.time()
        finished = agent["state"] == "idle" and last_text is not None
        state = get_status_state(agent, finished)
        write_json(
            status_path,
            {
                "name": args.name,
                "runId": agent_id,
                "agentId": agent_id,
                "taskSummary": args.task_summary or args.name,
                "parentSessionId": args.parent_session_id,
                "state": state,
                "model": agent.get("model"),
                "provider": agent.get("provider"),
                "tokens": agent.get("tokens"),
                "contextUsage": agent.get("context"),
                "pendingDialogs": agent.get("pendingDialogs", 0),
                "startedAt": started_at,
                "heartbeatAt": time.time(),
                "lastProgressAt": last_progress_at,
                "stalled": state == "running" and time.time() - last_progress_at > STALL_SECONDS,
                "exitError": agent.get("exitError"),
                "cwd": agent.get("cwd"),
            },
        )
        if state in ("completed", "failed"):
            if last_text:
                final_path.write_text(last_text)
            if args.stop_when_done and agent["state"] != "exited":
                call_daemon(args, token, "POST", f"/api/managed-agents/{agent_id}/stop", {})
            return 0 if state == "completed" else 1
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError) as error:
        print(f"launch_agent_deck: {error}", file=sys.stderr)
        sys.exit(2)
