---
name: launch-subagents
description: Launch Pi coding subagents with RPC telemetry, isolated prompts, task-based model selection, and non-blocking status files. Use when parallelizing implementation or review work across agents.
---

# Launch subagents

## Use pi-deck

If `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:7717/api/agents -H "Authorization: Bearer $(cat ~/.pi/agent/state/pi-deck-token)"` returns `200`, use `scripts/launch_agent_deck.py` instead of `launch_agent.py`. It takes the same `--name`, `--model`, `--provider`, `--thinking`, `--prompt-file`, `--task-summary`, `--tools`, and `--cwd` flags, and writes the same `.status.json` and `.final.txt` files.

The pi-deck daemon runs the subagent with normal extensions, so `cliproxyapi` works and approval dialogs reach the user instead of being cancelled. The subagent appears in pi-deck under this session, and the user can message it. It stays open after it finishes unless you pass `--stop-when-done`. Skills and context files stay off unless you pass `--with-skills` or `--with-context-files`.

Use only the `cliproxyapi` provider for every subagent. Never launch through `openai-codex`, direct `anthropic`, Codex CLI, or Claude Code.

If pi-deck is not running, stop and report the blocker. Do not use `launch_agent.py` while it passes `--no-extensions`, because that disables the extension registering `cliproxyapi`.

Use the bundled launcher instead of detached `pi --print`. RPC mode exposes token usage, active tools, progress timestamps, and completion without blocking the main loop.

## Choose a model and provider

1. List available models with `pi --list-models` in the launcher's working directory and environment. Keep extensions enabled so discovery includes `cliproxyapi`.
2. Consider only models registered under `cliproxyapi`. Match capability to complexity. Use faster, cheaper models for bounded work with clear requirements and tests.
3. Use stronger reasoning models for ambiguous, cross-cutting, or high-risk work. Check context limits and required capabilities.
4. If the requested model is missing from `cliproxyapi`, or proxy authentication fails, stop and report the blocker. Never fall back to another provider.
5. Pass the exact model ID and `--provider cliproxyapi` explicitly. Choose a supported thinking level suited to the task.

Do not assume a model is available or capable based on its name alone. The launcher requires `--model` and `--provider`.

## Prepare the prompt

Keep each agent's ownership narrow. Include:

- Exact repository or worktree path.
- Exact SSH command when work must stay remote.
- Files the agent owns and must not touch.
- Required skills and tests.
- Commit and push rules.
- Expected final report.

For devbox work, write the exact host. Do not say only “Golden” or another nickname.

## Launch

```bash
skill="$HOME/.claude/skills/launch-subagents"
name=backend-task
model="<selected-model-id>"
provider="cliproxyapi"
thinking="<selected-thinking-level>"

nohup python3 "$skill/scripts/launch_agent_deck.py" \
  --name "$name" \
  --model "$model" \
  --provider "$provider" \
  --thinking "$thinking" \
  --prompt-file /tmp/backend-task.prompt \
  --task-summary "Write skill text" \
  --tools bash \
  > "/tmp/pi-subagents/$name.controller.log" 2>&1 &
```

The launcher writes files named `<name>-<run-id>`:

- `.status.json` - state, task summary, parent session, tokens, context, active tool, and progress age.
- `.rpc.jsonl` - raw RPC events.
- `.stderr.log` - Pi startup and provider errors.
- `.final.txt` - final assistant report.

The launcher reads `PI_SESSION_ID` and `PI_SESSION_FILE` from the parent process. Pass `--parent-session-id` and `--parent-session-file` only when launching outside Pi. Use `--task-summary` for the monitor label. It stores the summary, not the prompt.

Check progress without waiting:

```bash
jq . /tmp/pi-subagents/backend-task-<run-id>.status.json
```

A completed agent reports `state: completed`. A nonzero exit reports `state: failed`. `stalled: true` means token and tool progress have not changed within the warning window.

## Gotchas

- `pi --print` buffers progress. Use this RPC launcher when the main loop needs visibility.
- Subagents cannot push messages into the parent conversation. Poll the status file briefly at natural checkpoints.
- Restrict remote-development agents to `bash` and put the exact SSH command in the prompt. Otherwise they may touch the local checkout or guess the wrong host.
- Worktrees can duplicate Flox, Go, Rust, and package caches. Avoid backend Flox setup in every worktree. Remove clean integrated worktrees promptly.
- Go module caches may contain read-only files. Before removing an abandoned worktree cache, run `chmod -R u+w <worktree>/.flox`.
- If a devbox fills up, inspect disk usage before deleting anything. Safe generated candidates include stale Rust targets and unused Docker images.
- Approval-gated MCP tools need an interactive RPC UI. Use pi-deck so approval dialogs reach the user. The standalone launcher cancels those dialogs and disables the proxy provider.
- Parallel agents should not own the same integration files. Land shared foundations first, then branch dependent agents from that commit.
