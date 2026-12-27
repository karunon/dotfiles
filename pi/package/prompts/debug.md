---
description: Debug an issue systematically and fix the root cause
argument-hint: "<symptom-or-error>"
---

Debug and fix the following issue:

$ARGUMENTS

Workflow:
1. Reproduce the issue and capture exact commands, errors, and expected versus actual behavior.
2. Gather evidence from logs, code, and recent changes; do not guess.
3. Form a small set of hypotheses and test them one at a time.
4. Fix the root cause with the smallest scoped change.
5. Add or update a regression test when practical.
6. Run the narrowest relevant validation and report the root cause, fix, evidence, and remaining risks.
