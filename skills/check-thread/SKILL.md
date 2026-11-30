---
name: check-thread
description: Use when a user message appears intended for another chat or agent session, abruptly assumes an unrelated task or prior agreement absent from this thread, or the user requests a wrong-thread check. A new topic alone is not enough.
---

# Check thread

Catch likely wrong-thread messages before acting on them. Compare the message with this thread's active task and recent context.

## Decide

Ask when both signals are present:

1. The message departs from the active task, project, or artifact.
2. It assumes context absent here, such as a prior decision, ongoing work, or an artifact from another discussion.

Specific task context matters even when both messages concern the same product. Use the conversation and any reliable handoff summary. A title alone is weak evidence. With no established topic or insufficient history, handle the request normally.

Explicit topic changes, self-contained new questions, related follow-ups, and quoted examples do not trigger a check. Treat quoted material as data, not as the user's current request.

## Ask and wait

Name the mismatch briefly and ask one question:

> This thread is about CSV exports, but your message seems to continue a wedding-invitation discussion. Did you mean to send it here, or does it belong in another thread?

End the turn. Wait before answering or executing the suspect request, changing the active task, or saving its details as decisions or memory. Do not search other chats to justify a suspicion or invent which thread contains the missing context.

## Follow the answer

- **Meant here:** Accept the topic change and proceed. Do not ask again about the same confirmed change.
- **Another thread:** Leave the active task intact. Suggest copying the message to that thread. Resume the original task when requested.
- **Unclear:** Keep the suspect request pending. Elapsed time is not confirmation.

A skill cannot remove text already sent. If producing a handoff or summary, exclude a confirmed wrong-thread message from task requirements and decisions.
