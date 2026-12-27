# Insight+ build plan

**Current gate:** B, waiting for review
**Next authorized step:** none until Gate B is approved
**Owner:** Claude, unless a task says Colin

Four slices, each usable on its own and each ending with a pull request, screenshots and an iPhone check.

## Slice 0 and 1: a journal you can trust

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-01 | Move to Capacitor 9; set up the bundled build, type checks, tests and automated checks | Discovery T-2, T-9 | Gate B | The current app runs offline from bundled files, and opens on an iPhone | planned |
| T-02 | Database, old data transfer, import and export | R-01, R-16 | T-01 | Old entries arrive once, and an export can be imported again | planned |
| T-03 | Server: installs, limits, questions, support flag | R-02, R-18 | T-01 | Contract tests pass with a fake Groq | planned |
| T-04 | Journal, writing page, drafts | R-01, R-03 | T-02 | R-01 and R-03 criteria pass | planned |
| T-05 | First launch, AI permission, settings, themes | R-14, R-15 | T-02 | Every setting is reachable at 375 px | planned |
| T-06 | Daily question and sources | R-02, R-04 | T-03, T-04 | One saved question a day, with all error states | planned |
| T-07 | AI question and care checks with the real model | R-02, R-18 | T-03, Groq key | Results reviewed by Colin | planned |

## Slice 2: tell it, then see it

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-08 | Events, repeats and editing by hand | R-19 | T-02 | One date or all dates can be changed | planned |
| T-09 | Plan from a sentence | R-06, R-07 | T-03, T-08 | 27 of 30 sample plans are fully right | planned |
| T-10 | Today dial and list | R-08 | T-08 | Dial and list always agree | planned |
| T-11 | Week and totals | R-09 | T-08 | Totals match hand-worked examples | planned |
| T-12 | iPhone calendar | R-20 | T-10 | Works with access given, declined and removed | planned |

## Slice 3: room for life

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-13 | Bucket list and resolutions | R-10, R-11 | T-08 | Progress can be added and undone | planned |
| T-14 | One gap suggestion | R-12 | T-12, T-13 | Never overlaps a known event | planned |

## Slice 4: question on the phone's screen

| ID | Task | Requirement | Needs | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| T-15 | Home and lock screen widget | R-05 | T-06 | Changes at midnight on a real iPhone | planned |
| T-16 | Release candidate for Gate C | All | T-01 to T-15 | Release checklist is complete | planned |

## What Colin needs to provide

| Need | For | Cost |
| --- | --- | --- |
| A Mac with an Apple chip (M1 or newer) and Xcode 27 | Running the app on the iPhone, from slice 1 | Free, if there is a Mac |
| A Groq key, added as a secret and never pasted in chat | T-07 | Free |
| A Cloudflare account | Putting the server online, after separate approval | Free plan |
| Apple Developer Program | TestFlight and the App Store | [$99 a year](https://developer.apple.com/support/enrollment) |

Without a paid Apple account, the app can still run on Colin's own phone. Those installs [expire after 7 days](https://developer.apple.com/support/compare-memberships) and need to be repeated.

Colin's phone cannot reach the server until it is online. That is an external release, so it will be asked for separately near the end of slice 1.

## Main risks

| Risk | Response |
| --- | --- |
| The AI misreads dates | Test set, visible corrections, and nothing saved without confirming |
| No suitable Mac is available | A rented cloud Mac could build the app and send it through TestFlight, which needs the paid Apple account. Until then, no slice counts as finished on iPhone |
| Community plugins break | Each sits behind one replaceable module |
| Free AI limit is reached | Clear message and per-phone limits; Colin decides on any paid plan |
| Scope is large | Each slice is useful alone, so work can stop after any of them |
