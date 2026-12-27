---
description: Create a focused git commit from the current repository changes
argument-hint: "[scope-or-notes]"
---

Create a git commit for the current repository changes.

Additional instructions (if any):
$ARGUMENTS

Guidelines:
- Inspect `git status`, `git diff`, and recent `git log` before staging.
- Stage only files relevant to this change. Never stage secrets, credentials, or unrelated user changes.
- If there is nothing to commit, say so and stop.
- Follow the repository's commit style. When none is obvious, use Conventional Commits (`type(scope): summary`) with a concise imperative subject.
- The commit body must explain why the change was made, not just what changed.
- Run the narrowest relevant validation before committing when practical.
- Do not push unless explicitly asked.
- Report the commit hash, subject, and files included.
