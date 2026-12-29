# Insight+ requirements

**Status:** approved by Colin at Gate B on December 26, 2026.
**Based on:** the [approved discovery report](product-discovery.md)

The MVP asks one question a day from the user's own journal, plans a week from a typed sentence, and offers free time to things the user wants to do. People download it and start, with no key or account.

Requirement IDs match the feature IDs in the discovery report (R-02 covers F-02). Items marked **new** were not in that report and need approval here.

## 1. Scope

| In the MVP | Later | Not planned |
| --- | --- | --- |
| Journal, daily question, linked answers | Ten idea screens | Android |
| Typed planning, Today and Week | Live voice | Accounts and cloud sync |
| Showing iPhone calendar events | Writing to other calendars | Booking or payments |
| Bucket list, resolutions, gap suggestions | Reminders | Nearby class suggestions |
| Home and lock screen widget | Face ID lock; Apple's on-device AI | Marketing site |

## 2. Slice 1: a journal you can trust

### R-14: Start without a key

*As a new user, I want to start right after downloading, so that nothing technical is in my way.*

- The first launch asks for a name, what is on the user's mind, and what they want to reflect on. Every field can be skipped. The answers become a first journal entry that can be edited or deleted.
- Before any text is sent, a screen says that journal text goes to Insight+'s server and Groq, and why. The user can agree or decline.
- If they decline, journaling, planning by hand and Life still work. AI features explain why they are off.
- The choice can be changed in Settings.

### R-01: Journal

*As a user, I want to write, read, edit and delete entries, so that my journal stays accurate.*

- An entry can be saved once it has any text. A draft survives closing the app.
- Editing keeps the original date. Deleting asks for confirmation.
- Everything here works with no connection.
- Entries survive an app restart and an app update.
- Entries from the current app's storage on the same phone are carried over once, without duplicates.

### R-02: One question a day

*As a user, I want one question drawn from my own words, so that I notice something new.*

- Each date has at most one active question, and reopening the app shows the same one.
- The AI receives the newest entry plus up to three others chosen at random. This mix is what Colin asked for on June 18.
- The question is 15 to 30 words and refers to something in those entries.
- After an entry is saved, the next day's question is prepared if a connection is available.
- "Ask me something else" replaces the question, up to twice a day.
- With no entries, the app invites a first entry. With no connection or a used-up limit, it says so and offers a retry.

### R-03 and R-04: Answer, and see where it came from

- "Write" opens the page with the question visible. The saved entry keeps a link to it.
- The question shows the dates of its source entries. Tapping a date opens that entry.
- No match percentage is shown.
- If a source entry is deleted, its date disappears and the question remains.

### R-18: Care in hard moments (**new**)

*As a user in distress, I want the app to respond with care, not a clever question.*

- If the AI flags possible self-harm or danger, no probing question appears. A calm card offers a crisis line and suggests contacting someone trusted.
- In the United States, the card offers calling or texting 988. Elsewhere, it links to a directory of local lines.
- The app does not claim to be therapy, and nobody is contacted automatically.
- The card's wording needs Colin's approval before testers get the app.

### R-15 and R-16: Settings

- Settings hold the six themes, AI permission, calendar permission, life goal, export, import, and delete everything.
- Every control can be reached at 375 to 440 px wide.
- Export saves all data to a file through the iPhone share sheet. Import accepts that file and the current app's export.
- "Delete everything" needs two confirmations and removes all local data and the server's record of the phone.

## 3. Slice 2: tell it, then see it

### R-06 and R-07: Plan from a sentence

*As a user, I want to type what is coming up, so that I don't have to fill in forms.*

- One message can hold several items. Each appears as a card with its title, day, time, repeat pattern and the words it came from.
- Every field can be corrected before saving. Any card can be removed.
- A missing or unclear time is shown as a question on the card, never as a silent guess.
- Overlaps are pointed out but allowed.
- Nothing is saved until the user confirms. "Undo" is offered afterward.
- An item such as "start running again" can also create a resolution. The user sees this before confirming.
- Voice input uses the iPhone keyboard's dictation.

### R-08: Today

- The dial shows 24 hours, the current time, the day's events, the next event and the longest free gap.
- The same information is available as a list for VoiceOver and for anyone who prefers it.
- An empty day has its own message and an "Add something" action.

### R-09: Week

- Week shows seven day dials, total work and life hours, and the selected day's timeline.
- Every Insight+ event is either work or life. The AI suggests one, and the user can change it.
- Totals count timed Insight+ events only. iPhone calendar events are shown but not counted, because their type is unknown.
- The life goal starts at 30% and can be changed or turned off.

### R-19: Edit events by hand (**new**)

- The user can add, edit, move and delete events without AI.
- Weekly repeats are supported, with an optional end date. A change can apply to one date or to all dates.
- All-day items such as deadlines appear above the timeline.

### R-20: iPhone calendar (**new**, approved in principle at Gate A)

- The app asks for calendar access only when the user turns this on, and explains that it only reads.
- The user picks which calendars appear. Their events look different and cannot be edited.
- Free gaps take these events into account.
- If access is declined or later removed, the rest of the app keeps working.
- iPhone calendar events are never sent to the server or the AI.

## 4. Slice 3: room for life

### R-10 and R-11: Bucket list and resolutions

- Bucket list items have a title, an optional time estimate and a state: someday, planned, or done with a date.
- Resolutions have a target, such as twice a week or 24 books. Progress is recorded by tapping, and can be undone.
- When an event linked to a resolution has passed, the app asks whether it happened. It never assumes.

### R-12: One suggestion for a free gap

- At most one suggestion is shown at a time, for the next seven days.
- It must fit: a free gap between 8 AM and 10 PM, at least as long as the item's estimate plus 30 minutes.
- "Add" creates a life event. "Not this week" hides that item for seven days.
- Suggestions are worked out on the phone, without AI.

## 5. Slice 4: question on the phone's screen

### R-05: Widget

*As a user, I want to see today's question without opening the app, so that it reaches me every day.*

- There is one home screen size and one lock screen size.
- The widget shows today's question, or an invitation to open the app if none is ready.
- The question changes at midnight when the next one was prepared.
- Tapping opens the writing page for that question.
- A setting replaces the question with neutral text, because other people can see a lock screen.

## 6. Qualities

| Topic | Requirement |
| --- | --- |
| Privacy | The server stores no journal text or plans, and never writes them to logs |
| Accessibility | Text contrast of at least 4.5:1; labels for VoiceOver; color never the only signal; text up to 200% stays usable |
| Offline | Everything except AI works |
| Devices | iPhone only, portrait, iOS 17 or later |
| Cost | $0 for AI and hosting during testing, within free limits |

**Proposed targets, to confirm with real use:** a question or plan appears within 6 seconds in most cases, and at least 9 of 10 typed sample plans get every date and time right.

## 7. Decisions to approve at Gate B

1. The **new** items: R-18, R-19 and R-20.
2. Name: "Insight+" on the App Store and "insight" under the icon.
3. The life goal default of 30%.
4. iOS 17 as the oldest supported version.
5. "Ask me something else" limited to two a day, to protect the shared free AI limit.
