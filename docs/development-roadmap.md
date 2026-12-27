# Insight+ build plan

**Current gate:** B approved. Building toward Gate C (release)
**Next authorized step:** build and test in the repository
**Owner:** the role that owns the files ([who owns what](agent-workflow.md)), unless a task says Colin

Four slices, each usable on its own and each ending with a pull request, screenshots and an iPhone check. No iPhone check is on record yet.

"Built" means the code is written and its cloud tests pass. It does not mean every requirement is met. Statuses were checked against the code on December 27, 2026.

## Slice 0 and 1: a journal you can trust

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-01 | Move to Capacitor 9; set up the bundled build, type checks, tests and automated checks | Discovery T-2, T-9 | Gate B | The current app runs offline from bundled files, and opens on an iPhone | built; iPhone check open |
| T-02 | Database, old data transfer, import and export | R-01, R-16 | T-01 | Old entries arrive once, and an export can be imported again | built; iPhone check open |
| T-03 | Server: installs, limits, questions, support flag | R-02, R-18 | T-01 | Contract tests pass with a fake Groq | built; tested with a pretend Groq; not online |
| T-04 | Journal, writing page, drafts | R-01, R-03 | T-02 | R-01 and R-03 criteria pass | built; gap: an erased draft comes back; iPhone check open |
| T-05 | First launch, AI permission, settings, themes | R-14, R-15 | T-02 | Every setting is reachable at 375 px | built; reachable at 375 px in a browser; iPhone check open |
| T-06 | Daily question and sources | R-02, R-04 | T-03, T-04 | One saved question a day, with all error states | in progress; "Ask me something else" still sends entries after AI is turned off, and only the first entry saved each day shapes the next question; tested with a pretend server |
| T-07 | AI question and care checks with the real model | R-02, R-18 | T-03, Groq key | Results reviewed by Colin | waiting for a Groq key |

## Slice 2: tell it, then see it

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-08 | Events, repeats and editing by hand | R-19 | T-02 | One date or all dates can be changed | built; iPhone check open |
| T-09 | Plan from a sentence | R-06, R-07 | T-03, T-08 | 27 of 30 sample plans are fully right | in progress; gaps: an unclear end time or repeat end is dropped without asking, clashes inside one message are missed, and a resolution cannot be corrected on its card; needs a Groq key to test 30 sentences |
| T-10 | Today dial and list | R-08 | T-08 | Dial and list always agree | in progress; the list leaves out the current time, next event and free gap; iPhone check open |
| T-11 | Week and totals | R-09 | T-08 | Totals match hand-worked examples | built; iPhone check open |
| T-12 | iPhone calendar | R-20 | T-10 | Works with access given, declined and removed | built; iPhone check open |

## Slice 3: room for life

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-13 | Bucket list and resolutions | R-10, R-11 | T-08 | Progress can be added and undone | built; undo is offered for 8 seconds only; iPhone check open |
| T-14 | One gap suggestion | R-12 | T-12, T-13 | Never overlaps a known event | built; iPhone check open |

## Slice 4: question on the phone's screen

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-15 | Home and lock screen widget | R-05 | T-06 | Changes at midnight on a real iPhone | planned |
| T-16 | Release candidate for Gate C | All | T-01 to T-15, T-17 | Release checklist is complete | planned |

## Match Figma

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-17 | Match the main screens and the writing page to Figma's top row | R-21 | T-04, T-10, T-11, T-13 | Every R-21 item is checked against a screenshot | in progress |

## What Colin needs to provide

| Need | For | Cost |
| --- | --- | --- |
| Xcode 27 on the M5 MacBook Air | Running the app on the iPhone, from slice 1 | Free |
| A Groq key, added as a secret and never pasted in chat | T-07 | Free |
| A Cloudflare account | Putting the server online, after separate approval | Free plan |
| Apple Developer Program | TestFlight and the App Store | [$99 a year](https://developer.apple.com/support/enrollment) |

Without a paid Apple account, the app can still run on Colin's own phone. Those installs [expire after 7 days](https://developer.apple.com/support/compare-memberships) and need to be repeated.

The server is not online, so AI questions and planning from a sentence do not work on an iPhone yet. Putting it online is an external release and needs Colin's separate approval.

## Main risks

| Risk | Response |
| --- | --- |
| The AI misreads dates | Test set, visible corrections, and nothing saved without confirming |
| Community plugins break | Each sits behind one replaceable module |
| Free AI limit is reached | Clear message and per-phone limits; Colin decides on any paid plan |
| Scope is large | Each slice is useful alone, so work can stop after any of them |
