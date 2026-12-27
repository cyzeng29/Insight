# How the work is organized

**Status:** approved by Colin at Gate B on December 26, 2026.

One Claude leads the work and fills all six roles in turn. Separate agents can be started here, but the slices share the same files, so one worker in sequence is simpler. No independent review is claimed unless a separate reviewer actually ran.

| Role | Owns |
| --- | --- |
| Product manager | `docs/PRD.md`, scope changes |
| Architect | `docs/architecture.md`, `docs/decisions/`, `shared/` |
| Frontend | `app/`, `ios/App/InsightWidget` |
| Backend | `server/` |
| QA | `docs/testing-strategy.md`, test results. A separate pass after the code is written |
| Delivery | Build scripts, automated checks, release steps |

## Rules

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
