# How the work is organized

**Status:** approved by Colin at Gate B on December 26, 2026. Changed on December 27, when Colin asked for six real agents.

The six roles are separate Claude agents. One lead gives each a bounded task, combines their work and reports to Colin. Parts 1 to 3 were built before this change, by one Claude filling the roles in turn, so no separate agent reviewed them as they were built.

| Role | Owns |
| --- | --- |
| Product manager | `docs/PRD.md`, scope changes |
| Architect | `docs/architecture.md`, `docs/decisions/`, `shared/` |
| Frontend | `app/`, `ios/App/InsightWidget` |
| Backend | `server/` |
| QA | `docs/testing-strategy.md`, test results. Tests work it did not write |
| Delivery | Build scripts, automated checks, release steps |

## Rules

- Each agent works in its own copy of the repository, on its own branch, and changes only what its role owns.
- An agent commits locally and reports back. It does not push, open pull requests or message Colin.
- Only the lead combines branches. The full checks run again on the combined result.
- An agent that finds a problem in another role's area reports it to the lead, who passes it on.
- An agent says what it ran and what it could not check. A review counts only if a separate agent really did it.
- Agents run only while the lead has work for them. They do not work in the background between tasks.
- Each slice gets its own branch and pull request. Colin merges.
- Colin decides scope, cost, wording of the support card, and anything released.
- A change to scope, architecture or cost comes back to Colin first.
- Task status is kept in [the roadmap](development-roadmap.md).

## What this workspace can and cannot do

| Can | Cannot |
| --- | --- |
| Write code, run web and server tests, take browser screenshots | Build or run the iPhone app (needs a Mac with Xcode 27) |
| Prepare the server for release | Create accounts, or release anything without approval |
| Read the Figma file, within its plan's limit | See the app on Colin's phone |
