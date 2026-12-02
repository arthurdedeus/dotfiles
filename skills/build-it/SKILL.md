---
name: build-it
description: Explicit invocation only. Use when the user selects or explicitly calls this skill. Plain "build it" is not an invocation. Implements an agreed spec, scoped issue, or small fix in a worktree, with proof before review and no local tests.
disable-model-invocation: true
---

# Build it

## 1. Start from the agreed behavior

- Use the spec or decisions already made in the session. For a one-shot change, state the expected outcome and how to prove it, then build. Ask only if an unresolved choice changes behavior, data, or permissions.
- Read the owning context's `GLOSSARY.md`. Use `GLOSSARY-MAP.md` if it routes terms by context. Respect the repo's equivalent, such as `CONTEXT.md`, where it uses one. For PostHog Customer analytics, fall back to `.claude/plans/posthog/posthog/agent-skills/` in the primary checkout (`~/Code/posthog` on this machine). Read its `domain.md` for the local glossary and ADR locations. These local files won't follow a new worktree.
- Use canonical terms in the plan, code names where compatible, tests, UI copy, and handoff. Resolve clear synonyms without asking. If two meanings would change the implementation, name both and clarify. Use `domain-modeling` for a confirmed new or changed term. Update the owning glossary with a short definition and `_Avoid_` aliases. Edit a tracked glossary in the worktree. Edit a local-only glossary in place without copying it into the worktree or adding it to Git. Keep specs, implementation details, and unrelated renames out of the glossary work.
- Use an isolated worktree for the task. Reuse the current worktree if it already belongs to this task. Otherwise, use the harness's worktree flow from the agreed base or the repo's default base for independent work. Leave tracked files in the primary checkout untouched. Do not pull unrelated edits into the task.

## 2. Build and set up proof

- Load the repo's skills for the changed areas and reuse its tools, components, and tests. Build the smallest slice that meets the acceptance criteria. For a bug, add or extend a regression check that fails on the old behavior when practical.
- Run tests in CI or on a devbox, never on the local machine. Do not start a local app stack for QA. For routine tests that do not need an app environment, use CI or an available devbox. Do not provision a new box just for those tests. If neither can run without additional authorization, mark the check blocked.
- For UI changes or complex behavior that needs an app environment, start or reuse a healthy devbox and seed the smallest synthetic case that proves the change. In PostHog, use `setup-devbox` and `qa-devbox`. For any Customer analytics change that needs an app environment, use `setting-up-customer-analytics-devbox`, which clones `ca-golden`. Sync the scoped worktree changes without publishing when the tools support it. Verify the checkout, seeded persona, and effective flags before testing.
- Add visual regression coverage for every new page. In PostHog, use `write-snapshot-test` for a deterministic Storybook story and let Visual Review capture the snapshot in CI. Do not use the skill's local run steps. A snapshot does not replace trying the changed workflow.

## 3. Check production risk in fresh context

When the diff is ready for review, start one fresh-context, read-only subagent. Give it the acceptance criteria, exact comparison base and worktree diff (including new files), and relevant repository docs. Do not include the session transcript, your rationale, suspected failures, or earlier review findings.

Ask exactly:

> What’s the most likely production-only failure, and how will we test for it before merge?

Ask for evidence from the code or docs and the smallest CI or devbox check that could expose the failure. Confirm the finding against the diff. Fix valid in-scope issues and run that check against the final change. If fresh review is unavailable or a material risk remains unverified, say so before calling the change ready. Do not substitute your own review and label it independent.

## 4. Make repeatable checks stick

Use a regression test for wrong behavior, a lint rule for a mechanically detectable code pattern, and an existing tool or skill for a repeatable workflow. For Customer analytics lint, follow `.agents/agent-automation.md` and reuse the repo's lint setup. Scope the rule to `products/customer_analytics/` where possible. Cover a violation and a valid case. Add the rule only when the issue arose in this work, the rule fits the change, and CI can enforce it without flagging valid code. Otherwise record a focused follow-up. Do not add a lint framework or expand the diff to chase unrelated violations.

When improving a workflow skill, compare it on the same past task with and without the change. Check whether both runs met the criteria and how many human corrections they needed.

## 5. Hand off evidence, not status

Before human review, run the key acceptance checks against the final diff. Record the tested commit or uncommitted changes, environment, command or steps, and observed result. For UI, give the devbox URL, the seeded example, and a screenshot or recording of the outcome. Label unchecked criteria and blocked checks. Green CI is not proof of behavior CI did not exercise.

Finish with what works, the proof, and any decision or risk still open. Use `ship-it` or `babysit-prs` only when delivery is authorized. If asked to watch a rollout, confirm where the change is live and compare the agreed signal against its baseline. This skill does not grant permission to publish changes, submit a PR to a merge queue, deploy, or change production flags.
