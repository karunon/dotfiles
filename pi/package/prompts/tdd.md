---
description: Implement a change test-first with a red-green-refactor loop
argument-hint: "<feature-or-bug>"
---

Use test-driven development for the following change:

$ARGUMENTS

Workflow:
1. Inspect the repository's test setup, conventions, and relevant code before writing anything.
2. Write the smallest test that captures the desired behavior or reproduces the bug.
3. Run the test and confirm it fails for the expected reason.
4. Implement the minimal production change needed to make the test pass.
5. Run the test again, then refactor while keeping it green.
6. Run the narrowest relevant validation and report the failing-then-passing evidence, changed files, and remaining risks.

If no test framework exists, propose the smallest appropriate setup first instead of silently skipping tests.
