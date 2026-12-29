# Insight+ architecture

**Status:** approved by Colin at Gate B on December 26, 2026.
**See also:** [requirements](PRD.md), [technical choices](decisions/0002-technical-choices.md)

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
| Screens (`app/src/screens`) | Show state, collect input | Read the database directly |
| App logic (`app/src/core`) | Questions, repeats, free gaps, totals; plain functions that can be tested alone | Depend on iOS |
| Device access (`app/src/platform`) | Database, calendar, widget, sharing, AI calls | Hold product rules |
| Shared contracts (`shared`) | Request and reply shapes used by both sides | Contain secrets |
| Server (`server`) | Limits, prompts, Groq calls, checking replies | Store or log user text |
| Widget (`ios/App/InsightWidget`) | Show the question | Call the network |

`www/` is build output and is not kept in Git.

## 2. Data on the phone

| Table | Main fields |
| --- | --- |
| `entries` | id, text, created_at, updated_at, question_id (optional), tags |
| `drafts` | id (which page it belongs to), text, updated_at |
| `questions` | id, for_date, text, state (`active`, `replaced`), created_at |
| `question_sources` | question_id, entry_id |
| `events` | id, title, kind (`work`, `life`), date, start_time, end_time, time_zone, all_day, repeat_days, repeat_until, source_text, life_item_id (optional) |
| `event_skips` | event_id, date. Changing one date of a repeat skips that date and adds a single event |
| `life_items` | id, type (`bucket`, `resolution`), title, estimate_minutes, target_count, target_period, done_on, hidden_until. "Planned" is worked out from linked events, not stored |
| `life_progress` | id, item_id, date, amount, event_id (optional) |
| `settings` | key, value |

**Rules**

- Only one `active` question can exist per date.
- Events store local date and time plus a time zone, so 9:00 stays 9:00 when the clocks change.
- A repeating event is one row. Its dates are worked out when shown.
- iPhone calendar events are read when needed and never saved.
- The database carries a schema version. Each upgrade runs in one transaction and is tested on a copy of older data.

**Moving old data:** on first launch, the app reads each old `insight_*_entries` list from web storage, copies it into SQLite and checks the count. The old copy is deleted only in a later release. If the saved Groq key is found, it is removed.

**Protection and recovery:** the app sets iOS complete file protection on the database folder, because the database plugin does not, so it is encrypted while the phone is locked. The folder is part of the user's normal iPhone backup. Both still need a check on a real iPhone. The widget gets its own copy of the question text only. Export gives a second copy, which is readable text, and the app says so.

## 3. Server contract

All requests are JSON over HTTPS. All except the first need `Authorization: Bearer <token>`.

### `POST /v1/installs`

Creates an anonymous record for this copy of the app. No personal details are sent.

Reply: `{ "token": "..." }`. The phone keeps the token in the Keychain. The server keeps only a hash of it.

### `DELETE /v1/installs/current`

Deletes that record. Reply: `204`.

### `POST /v1/question`

```json
{
  "entries": [{ "date": "2026-12-02", "text": "Didn't run. Told myself it was too cold." }],
  "avoid": ["An earlier question"]
}
```

- 1 to 4 entries, each up to 2,000 characters. The phone shortens longer ones.
- `avoid` holds up to 5 recent questions.

Reply: `{ "kind": "question", "text": "..." }` or `{ "kind": "support" }` when R-18 applies.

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

**Checks:** the server checks the shape of every AI reply. The phone then checks that `date` and `weekday` agree, times are valid, and `sourceText` appears in the message. A failed check marks the field unclear; it is never quietly fixed.

### Errors

Reply: `{ "error": { "code": "...", "retryAfter": 60 } }`

| Status | Code | What the app does |
| --- | --- | --- |
| 400 | `invalid_request` | Asks the user to shorten or change the text |
| 401 | `unknown_install` | Registers again once, then retries |
| 429 | `daily_limit` | Says AI is done for today; everything else works |
| 429 | `busy` | Waits, then retries once |
| 502 | `bad_ai_reply` | Offers "Try again" |
| 503 | `ai_unavailable` | Offers "Try again" and entry by hand |

## 4. Limits and misuse

Groq's free plan allows [100 requests a day, 10 a minute and 8,000 tokens a minute](https://console.groq.com/docs/rate-limits?tab=free), shared by everyone.

| Limit | Value |
| --- | --- |
| Question requests per phone per day | 4 |
| Plan requests per phone per day | 10 |
| All requests per day | 95 |
| New installs per network address per day | 10 |

At about 3 requests per person per day, this supports roughly 30 active testers. Reaching the limit pauses AI and cannot create a bill while the Groq account stays on the free plan.

Anyone determined could still copy the app's requests. Before the App Store release, the server should also require Apple's [App Attest](https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity.md), which confirms that a request comes from a genuine copy of the app.

## 5. Privacy

- The server logs only time, route, status, duration and token counts.
- Groq says it [does not keep requests by default](https://console.groq.com/docs/your-data.md), but may log some for up to 30 days to investigate faults or misuse. Its Zero Data Retention setting turns that off and should be on before testers join.
- Journal text is treated as content in the AI prompt, never as instructions. AI replies are shown as plain text.
- The app loads no fonts, icons, images or code from other sites.
- A privacy policy is needed before outside testers and the App Store.

## 6. Screens

| Screen | Design source | Still to design |
| --- | --- | --- |
| Today, Week, Life | Main v2 row | Empty, busy-day and permission states |
| Plan ("Talk") | Main v2 row, with a text box as in v1 | Correcting a card, unclear times, limits |
| Journal | Main v2 row | Entry view, edit, delete |
| Writing page | v1 "New entry" (seen as text only so far) | Match to v2 style |
| First launch, AI permission, Settings, support card | None | All |

Missing states will be built in the v2 style and shown to Colin as screenshots at the end of each slice. The Figma file will not be changed without being asked.

**Shared pieces:** dock, day dial, paper card, event card, ticket, work and life colors, and the Lora and DM Sans fonts, bundled with the app. Existing themes are kept, with contrast corrected.
