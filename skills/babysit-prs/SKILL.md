---
name: babysit-prs
description: Drive a pull request to merge-readiness by fixing clear CI failures, triaging review threads, and keeping its branch current.
argument-hint: "[pr-number-or-url] [--no-stamphog]"
---

# Babysit pull requests

Act on clear cases. Defer decisions. Never merge, enable auto-merge, or submit to a merge queue.

Use `orwell-writing` for comments and user-facing summaries.

## Done state

Report **merge-ready** only when:

- Every required CI check is green.
- Every review thread is resolved, including outdated threads.
- The branch is conflict-free and current with its base.

Report **deferred-to-user** when unresolved work needs a human decision.

Stop if the pull request is merged, closed, or interrupted.

## Comment header

Start every GitHub comment with:

```markdown
> 🤖 Automated comment written by R2
```

## One pass

### 1. Resolve the pull request

Use the argument or the current branch's pull request. Record:

- Repository and pull request number.
- Head and base branches.
- Head SHA.
- State and draft status.
- Merge state.
- Graphite stack membership.

Do not hardcode the base branch. If no pull request exists, ask for a number or permission to open one.

### 2. Update the branch

If the branch is behind or conflicting:

- Use Graphite for a tracked stack.
- Use an ordinary rebase for an ordinary branch.
- Delegate migration numbering conflicts to `fix-migrations`.
- Delegate other conflicts to `resolve-conflicts`.
- Stop when both sides changed the same behavior with different intent.

Refresh the head SHA after any update.

### 3. Inspect CI and review threads in parallel

Use `launch-subagents` to start two read-only Terra agents at the same time. Give both agents the exact repository path, pull request number, and head SHA.

- **Review agent:** read GraphQL `reviewThreads` and classify every unresolved thread, including outdated threads.
- **CI agent:** read checks, investigate failed required checks, and classify likely flakes versus genuine failures.
- Tell both agents not to edit files, change Git state, post comments, resolve threads, rerun checks, or push.
- After both finish, refresh the head SHA. If it changed, discard both reports and inspect the new SHA again.

If subagents cannot run, perform both inspections sequentially before making changes.

### 4. Triage review threads

Use the review inspection report, then refresh each thread through GraphQL `reviewThreads` before acting. REST review comments do not expose resolution state.

Skip resolved threads.

For each outdated thread, check the current code. If later commits address the concern or make it irrelevant, reply with the fix SHA or a short reason, then resolve it. An outdated marker alone does not prove the concern is addressed.

For each remaining open thread, including outdated findings that still apply:

- **Clear bot finding:** fix it, verify it, reply with the fix SHA, then resolve.
- **Wrong or out of scope bot finding:** post a short reason, then resolve.
- **Ambiguous bot finding:** leave open and defer.
- **PR author on a draft:** treat the comment as a requested change.
- **Any other human comment:** leave it for the human unless they explicitly delegated it.

Reply before resolving. Never resolve a thread without addressing it.

### 5. Fix CI

Use the CI inspection report, then refresh current checks before acting:

```bash
gh pr checks <number> --json name,state,bucket,link
```

For each failed required check:

1. Compare it with recent base-branch runs when flakiness is plausible.
2. Rerun a confirmed flake.
3. Use `fix-ci` for a genuine failure.
4. Defer after three failed flake reruns or one unresolved genuine diagnosis.

A flaky red check still blocks merge-readiness.

### 6. Request Stamphog approval

Skip with `--no-stamphog`.

Add the `stamphog` label only when:

- The pull request is ready for review, not a draft. Never mark a draft ready to get here. The person decides that.
- No review thread remains open.
- No CI check is red.
- The label exists.
- The pull request lacks the label.
- The pull request has no approving review yet, from Stamphog or a person. One approval is enough.
- A human did not remove the label earlier.

Do not wait for Stamphog approval. Handle any new threads in the next pass.

### 7. Push

- Use Graphite submission for a tracked stack.
- Use `git push` for an ordinary branch.
- Batch related changes before pushing.

Do not install missing tools without asking.

### 8. Continue or stop

Re-read checks, threads, and merge state.

- If done, report **merge-ready** and stop.
- If only deferred work remains, report **deferred-to-user** and stop.
- If CI is pending, schedule another pass when the harness supports wakeups.
- If no scheduler exists, report the pending state and stop without busy-waiting.

## Pass summary

Use one status line:

```text
[babysit] sha=<short> ci=<pass:N pending:N fail:N> threads=<open:N deferred:N> branch=<current|updated|conflict> → <merge-ready|waiting|deferred-to-user>
```

List each deferred thread, conflict, or check with one reason.
