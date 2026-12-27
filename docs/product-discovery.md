# Insight+ product discovery

**Status:** approved by Colin at Gate A on December 26, 2026 ([record](decisions/0001-gate-a-approval.md)).
**Date:** December 26, 2026

Insight+ has a working journal prototype, a much larger designed product, and a gap between them. The code turns journal entries into one AI question. The Figma prototype adds a calendar you talk to and a bucket list. The lock-screen question that started the project is in neither.

How to read the labels:

- **Said**: Colin's own words
- **Designed**: appears in Figma
- **Built**: exists in the code
- **Proposed**: a recommendation that needs approval

## 1. Purpose, users and outcomes

| Topic | Finding | Basis |
| --- | --- | --- |
| Purpose | Ask one meaningful question a day, drawn from the user's own journal | Said, June 3 |
| Where it appears | Home screen or lock screen | Said, June 3 |
| Cost | Ideally no spending on AI | Said, June 3 |
| Wider purpose | Plan the week from a sentence, and give personal goals room beside work | Designed |
| Users | Probably students: the samples use CS 61B, problem sets and Soda Hall | Assumption |
| Platform | iPhone. The original idea said "mobile app" | Built (iOS project only) |

The outcome the designs point to: the user answers a question most days, and some free time goes to things they said they wanted to do. No success measure has been set.

## 2. What was inspected

| Source | What was read | Limits |
| --- | --- | --- |
| [Prototype v2](https://www.figma.com/design/sEh4fFHD0JfkpauqRoVGlv/Insight-?node-id=5-184) | All 15 screens, viewed as images, plus text, links, fonts and colors | None |
| Prototype v1 (same file, page "Prototype — Insight") | Text and links of all 6 screens | Not viewed as images: the Figma plan's tool limit was reached |
| Page 1 (same file) | Text of 3 home concepts and 3 landing page concepts | Not viewed as images, same reason |
| "Insight" conversation, from June 2026 | All 70 messages; long replies from Claude were skimmed | Its in-chat visuals were not copied over |
| "Insight+ prototype v2 design" conversation, December 2026 | All of it | None |
| Repository, commit `fd0c9f2` | All app code, styles and iOS configuration | No README, tests or project instructions exist |

The conversation behind Prototype v1 and the calendar and bucket list idea was not among those shared. The reasons for that expansion are therefore unknown.

**Diagnostic run.** The app was opened in Chromium at iPhone size (393 × 852). Groq's reply was faked, and the public React and Babel files were served from a temporary folder outside the repo. No real key or journal was used. The app was not run on an iPhone or in Xcode.

## 3. Features and current status

| ID | Feature | Designed | Built |
| --- | --- | --- | --- |
| F-01 | Write, list and delete journal entries | Partly: v2 has no delete or full writing screen | Yes; no editing |
| F-02 | A question drawn from past entries | Yes | Yes; not saved, and not limited to one a day |
| F-03 | Answer linked to its question | Yes | No |
| F-04 | See which entries led to the question | Yes | Partly; the match percentages are not real |
| F-05 | Daily question on the home or lock screen | **No** | **No** |
| F-06 | Turn a sentence into calendar blocks, then confirm | Yes | No |
| F-07 | Voice input | Yes | No |
| F-08 | Today view (24-hour dial) | Yes | No; Today shows the question and recent entries |
| F-09 | Week view with work and life hours | Yes | No |
| F-10 | Bucket list | Yes | No |
| F-11 | Resolutions with progress | Yes | No |
| F-12 | Match a free gap to a bucket list item | Yes | No |
| F-13 | Compare the planned day with the lived day | Idea screen B1 | No |
| F-14 | Onboarding and AI key entry | **No** | Yes |
| F-15 | Six color themes | Landing page concept C only | Yes |
| F-16 | Export or clear all entries | **No** | Yes, but unreachable on an iPhone-sized screen |
| F-17 | Reminders | Mentioned in landing page concept A | No |

## 4. Workflows

### W-1: Answer a question (F-01 to F-05)

1. The user opens the app and sees a question. In the code, they must tap to generate it.
2. They see which entries it came from.
3. They write an answer, which becomes material for later questions.

**Needs:** at least one entry, an AI key and a connection.
**Handled today:** loading, no entries, AI error with retry, entry too short.
**Gaps:**

- Tapping "Respond in journal" opens a blank page without the question.
- The question disappears when the app reloads.
- Unsaved writing is not kept as a draft.
- There is no way to skip or reject a question for good.

**Proposed:** save one question per day, show it while writing, and store it with the answer.

### W-2: Tell it what's coming up (F-06, F-07)

1. The user speaks: "CS midterm Thursday at 2, standup every weekday at 9, and I want to start running again."
2. Insight+ shows each item it understood, with a day and time.
3. The user places all of them, or changes something.
4. The blocks appear in Week. Personal goals also appear in Life.

**Gaps:**

- "Change something" leads nowhere, so correcting a mistake is undesigned.
- v2 shows voice only. v1 and the landing pages also allow typing.
- Unclear dates, time conflicts, no microphone permission, no connection and undo are all undesigned.
- Repeating events need rules, such as when standup ends and how to skip one day.

**Proposed:** start with a text box. The iPhone keyboard's own dictation gives basic voice input. Nothing is saved until the user confirms.

### W-3: See the day and week (F-08, F-09)

1. Today shows the day as a dial, with the next event and any free gap.
2. Week shows seven small dials, total work and life hours, and one day's timeline.

**Gaps:**

- No screen adds, edits, moves or deletes a block by hand.
- No design covers an empty day, overlapping events or all-day deadlines.
- It is unknown whether existing Apple or Google calendars should appear.
- The rule for what counts as "work" or "life" is not defined.

### W-4: Make room for life (F-10 to F-12)

1. The user keeps a bucket list and resolutions.
2. Insight+ finds a free gap that fits an item and offers it.
3. The user accepts, and it becomes a block.

**Gaps:**

- No screen adds, edits or completes an item directly.
- How progress is recorded ("9 of 24 books") is undefined.
- "Tap to book" could mean adding a block or booking a real class.
- A "drop-in class 10 minutes away" would need location and local class data.

**Proposed:** "book" means "add to my week" only.

### W-5: Set up and manage data (F-14 to F-16)

1. The user pastes a Groq key, answers three questions and starts.
2. Settings offer themes, export, clear and log out.

**Gaps:** v2 has no setup or settings screens. Pasting an AI key is a hard first step for anyone who is not a developer.

## 5. Design findings

### Where each area is designed

| Area | Main v2 row | Idea row A | Idea row B |
| --- | --- | --- | --- |
| Today | Day dial | Free gap prints a ticket | Planned and lived rings |
| Talk | Sentence with matched cards | Voice ring | Turn the dial to find a time |
| Week | Seven dials and a timeline | Seven rings on one record | Hanging mobile |
| Journal | Tonight's page | Month of moons | Thread through past entries |
| Life | Tickets | Passport stamps | Running track and bookshelf |

Colin said he likes the round clock on the home screen and asked for more ideas in that spirit. He has not yet said which idea screens to keep.

### What carries over

- **Shared style:** the app and v2 use the same fonts (Lora and DM Sans) and the same tan accent, `#c9b99a`.
- **Color meaning:** in v2, tan is work and green (`#8fbf8f`) is life.
- **Reusable parts:** the bottom dock is the only Figma component. Cards, tickets and dials are drawn by hand, and no color or text variables exist.

### Inconsistencies

- **Standup:** Today puts it 19 minutes after 9:41. Talk and Week put it at 9:00.
- **Run:** Talk places it Tuesday and Saturday at 7:00 AM. Today and Week show it Thursday evening.
- **Kyoto:** marked done in April 2026, but Thursday, December 4 falls in 2025.
- **Streak:** the journal claims five days, but its earlier entries skip December 1.
- **Lost screen:** v1's writing screen is missing from v2, and v2's "Write" button leads nowhere.

These are sample-content problems, but the first two would confuse testing.

### Accessibility

- 112 of 295 text layers on the v2 page are 11 px or smaller.
- Dials, moons and the mobile need a plain-text equivalent for VoiceOver.
- Work and life are often told apart by color, so each also needs a label.
- Larger text sizes, landscape and iPad are undesigned, although the iOS project currently allows landscape and iPad.

## 6. Technical baseline

**Stack:** one HTML file with React 18, compiled in the browser by Babel, inside a Capacitor 8 iOS shell. Data sits in browser storage. Questions come from Groq's `openai/gpt-oss-20b`, which [Groq's deprecation page](https://console.groq.com/docs/deprecations.md) does not list as retiring.

### Problems found

| # | Problem | How it was checked | Impact |
| --- | --- | --- | --- |
| T-1 | The side menu opens off screen: it starts at 550 px on a 393 px wide screen | Run; `styles.css:220` | Themes, export, clear and log out cannot be reached |
| T-2 | With no connection, the app is blank, because React and Babel load from the internet | Run; `index.html:7-9` | Journal unusable offline |
| T-3 | Journal entries are kept only in web storage, which iOS can clear when space is low | [Capacitor's storage guide](https://capacitorjs.com/docs/guides/storage) | Entries could be lost permanently |
| T-4 | Entries are tied to the AI key; a different key shows an empty journal | Run; `index.html:74-95` | Replacing a key appears to lose everything |
| T-5 | The key and entries are stored as readable text | Run; `index.html:232` | Colin asked for this to be secure (June 17). It is separated, not secured |
| T-6 | Every source entry shows "100%"; the other entries are picked at random | Run; `index.html:276` | The app shows a match score it never calculated |
| T-7 | The AI is told both "15-30 words" and "under 20 words" | Read; `index.html:132,161` | Uneven question length |
| T-8 | Low contrast: faint text is 2.1:1 in Dark, main text is 2.2:1 in Fiery (4.5:1 is the usual minimum) | Calculated | Hard to read |
| T-9 | No automated tests | Read | Changes cannot be checked safely |

On T-4, separating entries by key was Colin's request on June 17, and the approved plan replaces it, because nobody will have a key (see section 9).

On T-6, the random mix was deliberate: Colin asked on June 18 for questions that draw on different entries. Only the percentage is wrong.

### Keep, repair, replace

- **Keep:** the Capacitor project and app ID, the question prompt's rules and examples, onboarding, the export feature, and the fonts and dark theme.
- **Repair:** the menu, prompt conflict, contrast and saved questions.
- **Replace:** in-browser compiling with a normal build bundled into the app, and web storage with durable storage on the device. Existing entries should be carried over.

No rewrite in Swift is proposed. A lock-screen widget would need a small native Swift part either way.

## 7. Proposed MVP

The proposal keeps the daily question at the center and adds the smallest useful version of the planner.

| Order | Slice | Includes |
| --- | --- | --- |
| 1 | A journal you can trust | Built-in AI with no key; fix T-1 to T-8; one saved question a day; answers linked to questions; edit entries; settings |
| 2 | Tell it, then see it | Typed or keyboard-dictated input; confirm and correct; Today dial; Week; edit blocks by hand; show events from the iPhone's calendar |
| 3 | Room for life | Bucket list; resolutions; one gap suggestion at a time |
| 4 | Question on the phone's home or lock screen | A simple widget showing today's question, which opens the app |

**Design base:** the five main v2 screens, plus the missing states and v1's writing screen.

**Later:** idea rows A and B, writing events back to other calendars, direct Google sign-in, Apple's on-device AI, live voice, reminders, planned and lived days, extra themes beyond those already built.

**Excluded for now:** Android, accounts and cloud sync, real class booking, nearby suggestions, payments, and the marketing site.

## 8. Dependencies and risks

- **Order matters.** Gap suggestions need both the calendar and Life. The widget needs saved daily questions.
- **Privacy.** Today, journal text goes to Groq. For the App Store, Apple requires clear disclosure and explicit permission before sharing personal data with third-party AI ([guideline 5.1.2(i)](https://developer.apple.com/app-store/review/guidelines/)). The key screen names Groq but does not ask for that permission. With a shared server, the app must ask before the first entry is sent, and the server should not store entries.
- **App review.** The same guidelines say apps should be self-contained, which makes T-2 a review risk as well.
- **Shared AI key.** All users share one Groq limit, so the server needs a cap per phone and protection from misuse. Costs start once use passes the free plan.
- **Scheduling mistakes.** A wrong date is worse than a dull question. Confirmation and easy correction are essential.
- **Safety.** Journals can include serious distress. The app has no plan for that yet, and its prompt asks for "uncomfortable" questions.
- **iPhone testing.** Building the app and widget needs a Mac with Xcode. The cloud workspace used here cannot do that.

## 9. Questions

### These shape the next phase

| # | Question | Recommended answer |
| --- | --- | --- |
| Q-1 | Who is the first release for? | Colin and a few testers, then the App Store |
| Q-2 | How should AI access work? | Built in, with no key: Groq through a small Insight+ server (options below) |
| Q-3 | Should the calendar connect to Apple or Google? | Yes, by showing events from the iPhone's calendar. Insight+ does not change them in the MVP (options below) |
| Q-4 | Is the lock-screen question still core? | Yes, as the last MVP slice |
| Q-5 | Which v2 designs are the base? | The five main screens; idea rows come later |

### Options for built-in AI (Q-2)

Colin asked on December 26 whether people could just download the app, with no key. Colin's own phone is a regular iPhone 15, which cannot run Apple's on-device AI.

| Option | Cost to run | Works on | Main catch |
| --- | --- | --- | --- |
| Apple's on-device AI (possible later) | Free, no server, works offline | [iPhone 15 Pro and newer, on iOS 26 or later](https://developer.apple.com/documentation/FoundationModels/detecting-available-apple-foundation-models.md) | Colin could not test it on their own phone; older iPhones get no AI; quality is untested |
| **Groq through a small Insight+ server (recommended)** | Free up to [100 requests a day across all users](https://console.groq.com/docs/rate-limits?tab=free), then paid | Any supported iPhone | A server to run and protect from misuse; journal text leaves the phone |
| Each user's own Groq key (today) | Free for Colin | Any supported iPhone | Every user must create a key |

A Groq key must never be placed inside the app itself, because anyone could extract and use it.

Without a key there is no login, so entries would belong to the phone. This replaces Colin's June 17 request to separate entries by key.

### Options for calendars (Q-3)

| Option | Effort | Notes |
| --- | --- | --- |
| **Show events from the iPhone's calendar (recommended)** | Moderate | Capacitor has an [official calendar plugin](https://capacitorjs.com/docs/apis/calendar). It should cover Google too, for people who added their Google account to the iPhone's Calendar; to be confirmed on a real phone |
| Also write Insight+ events to that calendar | Higher | Needs rules for repeats, edits made in both places, and deletions |
| Sign in to Google directly | Highest | Needs a Google sign-in, a public home page, a privacy policy, a demo video and [a review of up to 10 days](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) |

Apple offers [no read-only calendar permission](https://developer.apple.com/documentation/eventkit/accessing-the-event-store.md). The app must request full access even if it only reads, and must work if the user declines.

### These can wait until the plan

- Is the product name "Insight" or "Insight+"? The code says "insight".
- Should the journal be locked with Face ID or a passcode?
- What counts as work, and what counts as life?
- Is 30% life a fixed goal or the user's choice?
- When should the daily question appear? v2 says tonight, while v1 and the original idea leave it open.
- How should Insight+ respond when an entry suggests someone is in crisis?

### Assumptions

- The planner and bucket list are wanted, because Colin named v2 as what the app would look like.
- English only, one user per phone.
- Entries are stored on the device. Only the text needed for an AI request is sent, after the user agrees.

## 10. Gate A

Approval would accept this report, the MVP boundary in section 7 and the recommended answers to Q-1 to Q-5. It would authorize requirements and architecture planning only. No application code would be written before Gate B.
