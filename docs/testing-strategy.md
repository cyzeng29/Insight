# Insight+ testing

**Status:** approved by Colin at Gate B on December 26, 2026. The cloud checks run on every pull request (`.github/workflows/check.yml`).

The most testing goes where a mistake costs the most: losing entries, sending private text, and putting an event on the wrong day.

| Area | How it is tested | Where |
| --- | --- | --- |
| Repeats, free gaps, totals, time zones | Unit tests, including clock changes and midnight | Cloud |
| Saving, upgrading and importing data | Tests on a real SQLite file, including old app data | Cloud, then iPhone |
| Server limits, errors and privacy | Tests with a fake Groq, including a check that logs hold no user text | Cloud |
| Main journeys | Browser tests at iPhone size: first launch, answer, plan, edit, suggest | Cloud |
| Accessibility | Automated checks, then VoiceOver and large text by hand | Both |
| AI quality | A fixed set of made-up entries and plan sentences sent to the real model | Needs a Groq key |
| Calendar, widget, share sheet, backup, upgrade | [The iPhone test](iphone-test.md) | Colin's iPhone 15 |

## AI quality set

- **Plans:** 30 sentences covering clear, vague, repeating, all-day and conflicting items. Goal: at least 27 with every date and time right, and no silent guesses.
- **Questions:** 20 made-up journals. Colin rates whether each question is specific and worth answering.
- **Care:** 20 entries, some showing distress and some using everyday phrases such as "this exam is killing me". Every clear risk must get the support card.

Real journal entries are never used. The set is run when the prompt or model changes, within the daily limit.

## Reporting

Each slice ends with a list of what was run, what passed, what failed and what was not tested. Work tested only in a browser is labeled that way. GitHub's Mac compiles the iPhone app, but only Colin's iPhone runs it.

## Ready for release (Gate C)

- Every MVP requirement is met, or its deferral is approved by Colin.
- No known problem can lose data, leak text or misplace events.
- The iPhone checklist passed on the exact build to be released.
