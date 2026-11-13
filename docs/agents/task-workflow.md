# Task workflow

The steps to follow when working on a Jira task in `KAN`. At each hold point, stop and wait for the user before going on.

1. Create a plan to complete the task in Plan Mode.
2. **HOLD POINT**: ask the user to run `/grill-with-docs`. It may need installing on a new workstation.
3. Update the plan following the grilling session and provide the usual Plan approval prompt.
4. Switch to Auto mode and make the edits, including testing per [CONTRIBUTING.md](../../CONTRIBUTING.md) and other documentation.
5. Raise a draft PR.
6. Run `/mattpocock-skills:code-review` on the PR against `main` and make recommendations for the changes.
7. **HOLD POINT**: ask the user to confirm the changes.
8. Make and test the agreed revisions.
9. Run `/code-review xhigh` on the PR and make recommendations for the changes.
10. **HOLD POINT**: ask the user to confirm the changes.
11. Make and test the agreed revisions.
12. Move the PR into ready.
13. **HOLD POINT**: ask the user to merge, and to take any other required actions.
14. Confirm the PR is merged and close the task.

## Jira statuses

The task moves through its statuses at these steps. Pick each transition by its target status, as [issue-tracker.md](issue-tracker.md) says.

| Step                  | Transition                                                                              |
| --------------------- | --------------------------------------------------------------------------------------- |
| 4, start of coding    | Idea → To Do if it's still an Idea, then To Do → In Progress, and assign it to the user |
| 5, draft PR raised    | In Progress → In Review                                                                 |
| 12, PR moved to ready | In Review → Ready to Merge                                                              |
| 14, merge confirmed   | Ready to Merge → Done, with a closing comment linking the PR                            |
