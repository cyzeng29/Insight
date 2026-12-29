# Insight+ requirements

**Status:** approved by Colin at Gate B on December 26, 2026. R-21 was added on December 27 after Colin asked for the app to mirror Figma. The same day, R-02's daily limit and R-06's end times were written down as built, and section 9 was added. Colin has not reviewed those three.
**Based on:** the [approved discovery report](product-discovery.md)

The MVP asks one question a day from the user's own journal, plans a week from a typed sentence, and offers free time to things the user wants to do. People download it and start, with no key or account.

Requirement IDs match the feature IDs in the discovery report (R-02 covers F-02). Items marked **new** were not in that report and were approved at Gate B.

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
- The AI receives the newest entry plus up to three others chosen at random. This mix is what Colin asked for on June 18. An entry the AI has not read yet goes before the random ones, so that R-18 covers every entry.
- The question is about 20 words at most, says one thing, and refers to something in those entries ([the rules](questions.md)).
- Every saved or edited entry remakes tomorrow's question, if a connection is available. Today's question stays.
- One phone can ask for 8 questions a day. This counts saved entries and "Ask me something else" together. After that, entries are still saved, and tomorrow's question is the last one made. If there is none, the app asks for it the next day.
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
- A missing or unclear day, start time or last date is shown as a question on the card, never as a silent guess. A missing end time is allowed: the card says "no end time".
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

## 6. The main screens mirror Figma

### R-21: Match the top row (added December 27, 2026, at Colin's request)

*As Colin, I want the app to look like the Figma screens I approved, so that I get the product I designed.*

The source is the top row of Prototype v2: Today, Talk, Week, Journal and Life. The two rows below it are ideas that nobody has chosen, so nothing from them is built. The check is a screenshot beside the Figma phone, at iPhone 15 size in the Dark theme. All items below were checked that way on December 27, 2026, in a browser with sample data, not on an iPhone. Other themes keep the layout and change the colors. Sample text in Figma is not copied: words and numbers come from the user's own data.

**Every main tab**

- [x] A small line of spaced capitals sits above a large Lora heading.
- [x] The dock is a floating pill. The open tab shows its icon and name, and the others show only an icon.
- [x] The dock's middle button is a raised tan circle with a microphone.
- [x] Tan means work and green means life. Paper cards are cream.

**Today**

- [x] The top line has the weekday and date, with "in·sight" on the right.
- [x] The heading greets and counts the day, such as "Morning. Three things for work, *one for you.*"
- [x] The dial has a thick ring, a white dot at the current time, and 12a, 6a, 12p and 6p inside.
- [x] Event names sit around the ring. The longest free gap is a dashed green block with its length.
- [x] The center shows the time and what is next.
- [x] The question is in italics on a cream card held by grey tape.

**Talk (the Plan page)**

- [x] A round close button is at the top left.
- [x] After reading, the user's sentence stays in large Lora. Work parts are underlined in tan and life parts in green.
- [x] Under "What I heard", each card shows the quoted words, the title, an arrow, and a day and time box. A resolution has its own green line.
- [x] The main button reads "Place all 3 on my week", with the real number. "Change something" is below it.

**Week**

- [x] The heading names the fullest day, such as "Thursday is the *heavy one.*"
- [x] There are seven small dials with a letter and date. The chosen day is in a light pill.
- [x] One line shows work and life hours and the goal, above a two-color bar.
- [x] Work is on the left, times run down the middle, and life is on the right.
- [x] Free time is a dashed green card with the one suggestion, if there is one. A newly planned event is outlined.

**Journal and the writing page**

- [x] The top line has "Journal" on the left, and seven dots with the streak on the right.
- [x] The heading is "Tonight's page". Below it is a cream page with ruled lines and a red margin line.
- [x] The page holds a small label, the question in italics, its source dates, "Start writing…", and a dark "Write" button.
- [x] Earlier entries are small cream cards in a row that scrolls sideways. Each has a date and its first lines.
- [x] The writing page is the same page, opened for typing: same paper, lines, margin, label, question and dates.

**Life**

- [x] The heading is "Things you said you'd do *someday.*"
- [x] Each bucket list item is a cream ticket with a number, title, note, notches and a tear line.
- [x] The stub shows a free time in green, "Someday", the planned date, or a "Done" stamp on a faded ticket.
- [x] Resolutions share one dark panel. A weekly one shows dots for the last eight weeks. A large target shows one bar for each step.

**Different on purpose**

The first five follow from approved requirements. Colin has not yet confirmed the rest.

| Figma shows | The app does | Why |
| --- | --- | --- |
| Listening, with a sound wave | A text box. Speaking uses the iPhone keyboard's microphone | Live voice is out of the MVP (R-06) |
| A run placed at 7:00 AM that nobody asked for | A question on the card | No silent guesses (R-06) |
| Faint small text, down to about 2:1 contrast | The same style, dark or light enough for 4.5:1 | Accessibility (section 7) |
| "From your last 3 entries" | A label that is true | The question uses the newest entry and random others (R-02) |
| No settings, list view, repeat question or week arrows | A small, quiet control for each | R-02, R-08 and R-15 need them, and other weeks must be reachable |
| A Journal block at 10:30 PM | Nothing on the dial. Week shows it last, as "tonight" | No requirement sets a journal time |
| "In progress", linked to a resolution | Someday, planned or done | R-10 has only these states |
| Plan cards with a quote and a title | One more line, such as "Work · weekly · to 9:15 AM" | Color is never the only signal, and a missing end is said (section 7, R-06) |
| "Read 24 books", with wide bars | "Read 24 times a year", with thinner bars and a + button | The app counts times, not books. Progress is recorded by tapping (R-10) |
| Nothing about writing beyond the Journal tab | The same page, larger, with a close and a Save button instead of the streak | Writing needs room and a way to finish |
| No suggestion on Today | "You have room…" below the question, when there is one | R-12 |
| A bright green "Done" stamp | A darker green | Accessibility (section 7) |
| No missing or unusual states | Empty, busy, error and permission states in the same style | Figma has none of them |

## 7. Qualities

| Topic | Requirement |
| --- | --- |
| Privacy | The server stores no journal text or plans, and never writes them to logs |
| Accessibility | Text contrast of at least 4.5:1; labels for VoiceOver; color never the only signal; text up to 200% stays usable |
| Offline | Everything except AI works |
| Devices | iPhone only, portrait, iOS 17 or later |
| Cost | $0 for AI and hosting during testing, within free limits |

**Proposed targets, to confirm with real use:** a question or plan appears within 6 seconds in most cases, and at least 9 of 10 typed sample plans get every date and time right.

## 8. Decisions approved at Gate B

1. The **new** items: R-18, R-19 and R-20.
2. Name: "Insight+" on the App Store and "insight" under the icon.
3. The life goal default of 30%.
4. iOS 17 as the oldest supported version.
5. "Ask me something else" limited to two a day, to protect the shared free AI limit.

## 9. Where each requirement stands

Checked against the code and tests on December 27, 2026. "Met" means met in the cloud: by unit tests or browser tests at iPhone size, with a pretend server. The iPhone app and its widget compile on GitHub's Mac. Nothing has run on an iPhone yet, so the last column is open everywhere. [The iPhone test](iphone-test.md) covers it.

| Requirement | In the cloud | Still open |
| --- | --- | --- |
| R-14 Start | Met | iPhone |
| R-01 Journal | Met | iPhone: a restart, and an update over the installed app |
| R-02 Question | Met, except below | No real AI has been asked. The server checks every reply against [the rules](questions.md), and falls back on a plain question |
| R-03, R-04 Answer and sources | Met | iPhone |
| R-18 Care | Met for clear words of danger and for a pretend AI flag | Colin's approval of the wording. The real AI's judgment (T-07) |
| R-15, R-16 Settings | Met | iPhone: the share sheet and choosing a file |
| R-06, R-07 Plan | Met | How well the real AI reads 30 sentences (T-09). Dictation on an iPhone |
| R-08 Today, R-09 Week, R-19 Events | Met | iPhone, with VoiceOver |
| R-20 iPhone calendar | Met with a pretend calendar | The real calendar and permission |
| R-10, R-11, R-12 Life | Met. Undo is offered for 8 seconds | iPhone |
| R-05 Widget | The app's part is met | The widget itself: both sizes, midnight, a tap, hiding |
| R-21 Figma | Met, with the differences listed above | Colin's view of those differences |
| Accessibility | Contrast of the theme colors, and pages at 200% text, are tested | VoiceOver by hand |
| Speed: 6 seconds | Not measured | Needs the server online |
