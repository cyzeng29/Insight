# Insight+ architecture

**Status:** approved by Colin at Gate B on December 26, 2026. Compared with the code of slices 1 to 3 on December 27, 2026, and updated the same day after QA.
**See also:** [requirements](PRD.md), [technical choices](decisions/0002-technical-choices.md), [widget](decisions/0004-widget.md)

All personal data lives on the iPhone. A small server does one job: it holds the Groq key and passes on AI requests without storing their text.

## 1. Parts

```mermaid
flowchart LR
  UI[React screens] --> Core[App logic]
  Core --> DB[(SQLite on iPhone)]
  Core --> Cal[iPhone calendar]
  Core --> W[Widget]
  Core -->|agreed AI requests| S[Insight+ server]
  S --> G[Groq]
  S --> C[(Usage counts)]
```

| Part | Responsibility | Must not |
| --- | --- | --- |
| Screens (`app/src/screens`, shared pieces in `app/src/ui`) | Show state, collect input | Run SQL. They may hand the database to app logic, as import, export and planning do |
| App logic (`app/src/core`) | Questions, repeats, free gaps, totals; plain functions and small classes that can be tested alone. The only place with SQL for app data | Depend on iOS. It gets the database, calendar and server as arguments |
| Device access (`app/src/platform`) | Database and its versions, calendar, Keychain, sharing, server calls, and the widget's file. Each has a stand-in for browsers | Hold product rules |
| Shared contracts (`shared`) | Request and reply shapes used by both sides | Contain secrets |
| Server (`server`) | Limits, prompts, Groq calls, checking replies | Store or log user text |
| Widget (`ios/App/InsightWidget`) | Show the question from one shared file | Call the network, or read the database |

`app/src/app.ts` puts the parts together at the start. `www/` is build output and is not kept in Git.

## 2. Data on the phone

| Table | Main fields |
| --- | --- |
| `entries` | id, text, date, created_at, updated_at, question_id (optional), tags, ai_check (`waiting`, `settled`, `flagged`) |
| `drafts` | id (which page it belongs to), text, updated_at |
| `questions` | id, for_date, text, state (`active`, `replaced`), created_at |
| `question_sources` | question_id, entry_id |
| `events` | id, title, kind (`work`, `life`), date, start_time, end_time, time_zone, all_day, repeat_days, repeat_until, source_text, life_item_id (optional) |
| `event_skips` | event_id, date. Changing one date of a repeat skips that date and adds a single event |
| `life_items` | id, type (`bucket`, `resolution`), title, estimate_minutes, target_count, target_period, done_on, hidden_until, created_at. "Planned" is worked out from linked events, not stored |
| `life_progress` | id, item_id, date, amount, event_id (optional) |
| `settings` | key, value (JSON). Name, theme, day view and life goal are exported. The rest, such as AI permission and chosen calendars, stays on this phone |
| `schema_version` | version |

**Rules**

- Only one `active` question can exist per date.
- An entry stores its local date, so it stays on that day when the phone travels. Older entries and export files get theirs from `created_at`.
- Events store local date and time plus a time zone, so 9:00 stays 9:00 when the clocks change.
- A repeating event is one row. Its dates are worked out when shown.
- Every AI request checks the AI permission right before sending, also when it is repeated. `createApi` gets this check as `allowed`, and sends no text without it. A check on a screen is not enough.
- An answer to "Did it happen?" stays with its event when that date is changed. Only a "no" is asked again on another date.
- iPhone calendar events are read when needed and never saved.
- The database carries a schema version. Each upgrade runs in one transaction and is tested on a copy of older data.

**Questions and the care check**

- Every saved or edited entry is sent for the AI's safety check. The same request makes tomorrow's question again, from the newest writing.
- One such request runs at a time. Everything saved meanwhile shares one more after it.
- If it fails, tomorrow's question stays, unless an entry it came from was edited or deleted.
- Each entry stores its check. A new or edited one is `waiting`. A reply makes it `settled`, and so does saving it while AI is off. If a check fails, it stays `waiting`, also after a restart.
- When the app starts or comes back into view, `questions.catchUp()` does what a stopped or failed request left undone. It asks if an entry is `waiting`, or if something was written today and tomorrow's question is missing.
- Of an entry over 2,000 characters, the start and the end are sent. The phone's own list reads all of it.
- Danger makes an entry `flagged`, whether the AI or the phone finds it. A flagged entry shows the support card for the rest of that day and is left out of later questions, so it does not bring the card back each day. The AI does not say which entry it means: those it had not read before count as flagged, or else the newest. Exports keep the mark.
- If a source was edited or deleted during a request, the reply is thrown away. A question that arrives after AI was turned off is too.
- Danger also removes tomorrow's prepared question. A question that an entry answers is never deleted. After a flight west, tomorrow's can be one.
- `core/care.ts` looks for plain phrases on the phone, before any AI. It first takes out everyday readings such as "live with my parents", unless the sentence also holds words like "at all" or "on purpose". A phrase that can be read both ways shows the support card.

**Moving old data:** on first launch, the app reads each old `insight_*_entries` list from web storage, copies it into SQLite and checks the count. The old copy is deleted only in a later release. If the saved Groq key is found, it is removed.

**Protection and recovery:** the app sets iOS complete file protection on the database folder, because the database plugin does not, so it is encrypted while the phone is locked. The folder is part of the user's normal iPhone backup. Both still need a check on a real iPhone. The widget will get its own copy of at most two questions, in a file iOS can read after the first unlock. [0004](decisions/0004-widget.md) has the details. Export gives a second copy, which is readable text, and the app says so.

## 3. Server contract

All requests are JSON over HTTPS. All except the first need `Authorization: Bearer <token>`.

### `POST /v1/installs`

Creates an anonymous record for this copy of the app. No personal details are sent.

Reply: `{ "token": "..." }`. The phone keeps the token in the Keychain. The server keeps only a hash of it.

### `DELETE /v1/installs/current`

Deletes that record. Reply: `204`.

If the phone has no connection, it keeps the old token beside the one in use until the server confirms. An old token is never used for anything else. The app tries again at each start (`finishForgetting`).

### `POST /v1/question`

```json
{
  "entries": [{ "date": "2026-12-02", "text": "Didn't run. Told myself it was too cold." }],
  "avoid": ["An earlier question"]
}
```

- 1 to 4 entries, each up to 2,000 characters. The phone shortens longer ones.
- `avoid` holds up to 5 earlier questions, the newest first.

Reply: `{ "kind": "question", "text": "...", "from": [0] }`, where `from` names the entries it is about by their place in the request, or `{ "kind": "support" }` when R-18 applies.

### `POST /v1/plan`

```json
{
  "text": "CS midterm Thursday at 2, and I want to start running again",
  "today": "2026-12-27",
  "timeZone": "America/Detroit"
}
```

`text` is up to 1,000 characters. Existing events are not sent. The phone checks for overlaps itself.

```json
{
  "items": [{
    "title": "CS midterm",
    "kind": "work",
    "sourceText": "Thursday at 2",
    "date": "2026-12-31",
    "weekday": "thu",
    "startTime": "14:00",
    "endTime": null,
    "allDay": false,
    "repeatDays": [],
    "repeatUntil": null,
    "resolution": null,
    "unclear": ["endTime"]
  }]
}
```

`resolution` is `null` or, for example, `{ "title": "Run", "targetCount": 2, "targetPeriod": "week" }`.

**Checks:** the server checks the shape of every AI reply. The phone then checks that `date` and `weekday` agree, times are valid, and `sourceText` appears in the message. A failed check marks the field unclear, also for the last date of a repeat. It is never quietly fixed.

### Errors

Reply: `{ "error": { "code": "...", "retryAfter": 60 } }`

| Status | Code | What the app does |
| --- | --- | --- |
| 400 | `invalid_request` | Asks the user to shorten or change the text |
| 401 | `unknown_install` | Registers again once, then retries |
| 404 | `not_found` | Says the service is not available |
| 429 | `daily_limit` | Says AI is done for today; everything else works |
| 429 | `busy` | Retries once if the wait is 20 seconds or less. Otherwise it says to try again in a minute |
| 502 | `bad_ai_reply` | Offers "Try again" |
| 503 | `ai_unavailable` | Offers "Try again" and entry by hand |

The app adds one code of its own, `offline`, when it gets no answer within 30 seconds.

## 4. Limits and misuse

Groq's free plan allows [100 requests a day, 10 a minute and 8,000 tokens a minute](https://console.groq.com/docs/rate-limits?tab=free), shared by everyone.

| Limit | Value |
| --- | --- |
| Question requests per phone per day | 8 |
| Plan requests per phone per day | 10 |
| All requests per day | 95 |
| New installs per network address per day | 10 |

A day here is a UTC day, so limits reset in the evening in the United States. A failed request is given back to both counts. The exception is a bad AI reply, which used up a real Groq request and counts for both. Counts from earlier days are deleted when the next phone registers.

Each saved or edited entry uses one question request. At about 4 requests per person per day, this supports roughly 20 active testers. Reaching the limit pauses AI and cannot create a bill while the Groq account stays on the free plan.

Anyone determined could still copy the app's requests. Before the App Store release, the server should also require Apple's [App Attest](https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity.md), which confirms that a request comes from a genuine copy of the app.

## 5. Privacy

- Network addresses are never stored. The server counts installs with a keyed hash.
- The server logs only time, route, status, duration and token counts.
- Groq says it [does not keep requests by default](https://console.groq.com/docs/your-data.md), but may log some for up to 30 days to investigate faults or misuse. Its Zero Data Retention setting turns that off and should be on before testers join.
- Journal text is treated as content in the AI prompt, never as instructions. AI replies are shown as plain text.
- The app loads no fonts, icons, images or code from other sites.
- A privacy policy is needed before outside testers and the App Store.

## 6. Screens

| Screen | Design source | In the code |
| --- | --- | --- |
| Today, Week, Life | Main v2 row | Built, with empty states |
| Plan ("Talk") | Main v2 row, with a text box as in v1 | Built, with correcting, open questions and limits |
| Journal | Main v2 row | Built, with entry view, edit and delete |
| Writing page | The page on the main v2 row's Journal screen | Built. Compared with the Figma picture |
| First launch, AI permission, Settings, support card | None | Built without a Figma source. Support wording needs Colin's approval |
| Widget | The paper card of the main v2 row | Built and compiled. Not yet tried on an iPhone |

Missing states are built in the v2 style and shown to Colin as screenshots at the end of each slice. The Figma file will not be changed without being asked.

**Shared pieces:** dock, day dial, paper card, event card, ticket, work and life colors, and the Lora and DM Sans fonts, bundled with the app. Existing themes are kept, with contrast corrected.
