# Insight+ Lab: experiments

**Status:** a separate copy for trying things out, asked for by Colin on December 27, 2026. Nothing here is an approved requirement of the app in [the PRD](PRD.md). Colin decides what moves over.

**What Colin asked for:** a wheel that can be dragged, spun and zoomed into a time of day; a few categories rated out of ten, with graphs over time; a way to relate those categories to the journal and show how it grows, such as dispersing particles or 3D graphs; and creative freedom to add more.

## The idea

The app already has one strong picture: time is a wheel. The experiments keep to that, and add a second: **what you wrote and how you were, seen together.** Everything is made from the user's own words and numbers. Nothing is scored, compared with others, or turned into a target.

## Rules for every experiment

1. **It looks like Insight+.** Lora for what is said, DM Sans for labels, soft glass without outlines (`app/src/ui/lab/glass.css`: one card leads a screen and is raised, the rest lies flat, and only what floats has a fine edge), short plain titles, no labels in capitals, quiet motion. No paper, tape, pins or ruled lines. The Figma "Prototype v2" (all three rows) is the reference. No dashboard look, no gradients for decoration, no emoji.
2. **Touch first.** 393 px wide phone. Targets of at least 44 px. Anything dragged can also be done with buttons or keys. Vertical scrolling must still work when a finger starts on a picture.
3. **It moves for a reason,** at 60 frames a second on a phone, and stops when nothing changes or when the page is hidden. With `prefers-reduced-motion`, show the end state.
4. **Everybody can use it.** VoiceOver labels say what the picture says. Charts have a list or table view. Color is never the only sign. All six themes work.
5. **On the phone only.** Ratings and patterns are never sent to the server or the AI. No new network calls, no new dependencies.
6. **Honest words.** A pattern "tends to go with", it never "causes". Say how many days it rests on. Show nothing when there is too little. High stress is not "good": use `better`.
7. **Care comes first.** Entries with `aiCheck === 'flagged'` never appear in a picture, a pattern or a recap. When the support card is showing today, do not add cheerful extras. No praise or blame for a rating, no streak pressure.
8. **Nothing empty on the first day.** Patterns and the story of the week are offered once something is from before today (`core/firstDay.ts`). Rating a day opens Patterns at once. Balance needs something in the week.
9. **The old app still works.** All existing tests keep passing. Export, import and "Delete everything" cover new data.

## Round 1

| Experiment | Where | What it does |
| --- | --- | --- |
| The wheel turns | Today | A shallow groove in the page, light by day and darker at night, without any lines around it. Events lie in it as even pieces, free time is a green stretch with a plus, and a fine needle is now. Drag to spin the day with momentum and a soft notch at every hour, pinch or tap to zoom from 24 hours to about 3, carry on past midnight into other days |
| One thing at a time | Today, below the clock | One thing to do, and the next one only when it is answered or set aside with “Not now”. By day what just ended comes first, then the question. From 5 PM the day is rated before the question. On Monday morning the week leads. An idea for free time is last, and there is one a day. Nothing changes by itself while it is looked at, and Undo brings the thing back. What was set aside waits in one line, “Also today”, until the next day, and there a day can also be rated early. In the end it says “That’s all for now.” Only the support card on a hard day |
| Rate a day | Today, own page | Up to six things from 0 to 10 on one shape, a hexagon at first. Drag a corner, tap, or use the buttons. A dotted line shows the usual of the last two weeks, and small leaves grow where a day is better. The mark on each line is a short tick, like the needle on the wheel. One or two things are bars. A day that is not rated has no shape |
| Patterns | From the check-in and the Journal | Lines over time, the last 7 days as a shape against the 7 before, and what the words in the journal tend to go with |

## Round 2

| Experiment | Where | What it does |
| --- | --- | --- |
| The wheel remembers | Today | A day in the past shows its pages on the ring and its ratings as a small shape, and lies as a slip below the wheel. Hours, Day and Week zoom from three hours to the seven rows of one week |
| The story of your week | Today on Sunday and Monday, and Week for past weeks | Up to five moving pictures in under a minute: the week as rows, the ratings, a word, a sentence, and an open question. Only what is true is shown, and a hard week is told more quietly |
| The week in rows | The story of your week, its card, and Week on Today’s circle | Seven rows, Monday on top, morning on the left and night on the right. Work and life lie in them, free time stays empty, and what is known not to have happened is an outline. One rating stands at the end of each row, energy first, and a tap on its name shows another. A sentence above them only when one day stands out: “Saturday had your most energy, 10 of 10.” A tap on a row opens the day. A swipe or the arrows show another week, and two fingers lead back to the day |
| Tickets for free time | A tap on free time on the wheel or on its name, also on a coming day | The ring turns and zooms to it, as to an event, and a rail comes in below. What is still open in Life hangs from it, with its length. The pointer says when the next ticket starts, and turning the ring changes that. A tap or a pull puts a ticket there, one after another, and what is too long hangs at the end. A piece can be moved on the ring in steps of 15 minutes, or taken off again. The cross, or a tap beside the ring, leads back out. Everything is saved at once and has Undo. Never on the day of the support card |
| Week by week | Patterns | Up to twelve weeks as rows, Monday to Sunday, with the number of each day on its color and the average of the week at the end. The color is that of one rating, and a tap on a name shows another. A day that was not rated is an empty place. A sentence only when one week is clearly ahead: “Your best sleep was in the week of Nov 9.” Nothing is said about hard weeks, or on the day of the support card. A tap opens the day. It took the place of the season on the clock, which nobody could read |
| How was the day? | In the Journal | One line after writing, only until the day is rated |

## Round 4: the Journal

| Experiment | Where | What it does |
| --- | --- | --- |
| Your writing | Journal | All entries as one wave of particles. It is high where the writing sounds much lighter or heavier than the days before, by its words and that day's ratings. The three largest changes have a name. The particles make way for a finger or a mouse. A tap opens the entry, and a list says the same. With fewer than four days it stays calm |
| Similar days | Below an entry | One to three earlier entries as cards behind each other. A swipe shows the next one. The words both share are lit in both. Nothing on a day with the support card |
| That day | On an entry | The plans and ratings of its day, in one small box |
| One word | From an underlined word in an entry or in Patterns | Every sentence about it, newest first |
| The page turns to dust | After saving a new entry | The page crumbles from its real words and becomes the newest part of the wave. From Today it goes to the Journal in the dock. A tap ends it. Never on a hard day |

The wave says how the writing sounds, never how the person is. Its words come from a list in `app/src/core/feeling.ts`: English only, with "not", "very" and "but". Nothing leaves the phone.

## Life

| Experiment | Where | What it does |
| --- | --- | --- |
| Resolutions | Life, first part | One slim strip each. A tap adds one, the minus takes one off, and the name opens it. Up to twelve times have a piece each, more are one fill |
| Tickets | Life, second part “Someday”, and Today when free time fits something from Life | Every wish is a ticket. The stub has a time if one fits this week: the evening is for short things and the weekend for those over 90 minutes. Pulling the ticket and its stub apart plans it, in any direction and by either part. Let go too early, it is whole again and says “Pull a little further”. The stub flies to Week, and “See it” goes there. A stub with “Pick a time” asks when, and how long if nobody knows. A tap on any stub asks too. What is planned stays below, with its day |
| Done | From Life | What was done once, each with its stamp and date. A stamp opens that memory, with what was written that day |
| Borrow a day | Week, a coming day, and Today when the wheel stands on one | A good past day is laid over the coming one on one dial. What fits can be kept, and what is in the way is named. Good is an average of 6.5 or more with nothing rated very low. Never a day with a hard page, and never on the day of the support card |

On a day with the support card no time is offered and nothing is stamped. Titles with words of danger are never on a ticket, a stamp or a borrowed day.

## Week

| Experiment | Where | What it does |
| --- | --- | --- |
| A week you can move | Week | It opens at this moment of the day, and a swipe shows the next day. The day on a true scale, work on the left and life on the right. Hold an event and drag it to another time, to the other side, or onto a day at the top, which opens when the finger rests on it. Its lower edge changes the length. The balance bar follows before anything is saved, and every move has Undo. A repeat asks "Only this day" or "Every time". The arrow keys do the same |
| A day at a glance | The days at the top of Week | Two tubes filled with work and life hours |
| Balance | The button beside the title of Week | Work and life hours of the week against the goal and day by day, and what it would take to reach the goal |
| How it went | Below a past day in Week, or today after 8 PM | Happened, moved or didn’t happen, with one tap each. The answers stay on the phone, and count in Life |

Where an event may go and what is saved is in `app/src/core/carry.ts`, the hours in `app/src/core/balance.ts`, and the gesture in `app/src/ui/useCarry.ts`. Answers are in `app/src/core/lived.ts` and the table `lived`.

## Round 4: talking, and old questions

| Experiment | Where | What it does |
| --- | --- | --- |
| Talk | The microphone in the dock, and below every text field for plans and entries. Also on an answered question in the Journal | One press listens, one press stops. The words appear at the cursor in the middle of a text, or as a new paragraph at its end, and the draft is saved meanwhile. “Undo” takes back what was said last, and “Put back” brings it again |
| Plans in your own words | The microphone in the dock | After Stop, a message becomes one card for each plan, with its day, its time and the hours around it. False starts, repeats, corrections and remarks are understood. What nobody said is filled in with what is likely, marked as a guess and changed with a tap. Only without any hint of a day there is one question. An overlap is mentioned and never stops anything. What was planned for today from Today comes down onto the clock there; everything else is shown in Week. The lab reads the message on the phone (`app/src/core/planWords.ts`) |
| Face down | Always next to Talk when writing | A dark screen that listens, in any order with Talk and as often as wanted. While Talk is on, it simply goes on in the dark. The iPhone app starts when the phone is turned on its face. Turning it back, a tap or the space bar ends it, and the words wait on the page to be read and saved |
| Past questions | Below the question in the Journal | Every question that was once asked, as cards to flip through. “Answer again” ties a new entry to the old question, and the entry shows both answers, “Then” and “Now” |

Speech becomes text in the first of these ways that works: on the iPhone itself; with Claude's dictation in a page on claude.ai; or with the browser's own recognition, which may send the sound to its maker. The page says which one it is. A microphone that does not start says so after eight seconds, and typing always works. If an iPhone cannot do it alone, the app asks before it uses Apple's servers. This is the one exception to rule 5.

## Round 6: the journal and Life know of each other

| Experiment | Where | What it does |
| --- | --- | --- |
| You wrote it already | The question “Did it happen?” on Today and Life | If an entry of the same day plainly says so, the card shows that sentence and asks “Count Saturday’s run?” It never counts by itself. Plans, wishes, noes, other days and other people leave the ordinary question |
| Questions that say one thing | Today’s question | One plain thought about something you wrote, with only the pages it is really about below it. What makes a good one is in [questions.md](questions.md) |
| What came of it? | Today’s question | Once a ticket was done today, or its planned time is over, the question is about it, once. The answer is on its page in Done. It is made on the phone and never sent |

## Round 7: adding and changing

| Experiment | Where | What it does |
| --- | --- | --- |
| One form for everything | Adding or changing an event, a wish or a resolution | A large name to type into, and below it a line that says the result, such as “Tomorrow, 5 to 5:30 PM”. Work or life colors the whole page. The coming days are a strip to tap. The time is a piece on a slice of the day, between what is already planned: move it, or stretch it at its ends, with the arrow keys too. The exact time can still be typed. What is at the same time is said at once. A repeat is behind one line. Two other forms lost: the day from top to bottom, which looks like Week and catches the page while it scrolls, and a sentence with words to tap, where the time is not seen and every change takes more taps |
| Saved, and seen | After adding, changing or planning | Something for today from Today comes down on its clock, a wish shows on Life, and everything else shows in Week at its time. The message says what and when: “Added: Dentist, tomorrow 6:15 PM”. Undo also brings back what was changed or deleted. The message moves to where no button is below it |
| Typing a time | The form, with a mouse | “515p”, “17:15” or “5:15” is understood at once, the arrows go on in steps of 15 minutes, and a small list has every quarter. A phone keeps its own wheel |

## Round 8: an answer comes back

| Experiment | Where | What it does |
| --- | --- | --- |
| Still true? | Journal, below the question | A few weeks later, one answer comes back beside its question, in the user’s own words. “Still true” keeps a quiet mark with the date. “Not anymore” opens a page beside the old words, and the entry then shows Then and Now. “Not now” leaves nothing behind. The marks are on the entry and in Past questions, and the old entry never changes |

At most one a week, and only for three days. It must be three to ten weeks old, the only answer to its question, and say in one or two whole sentences what its writer wishes, likes or decided. It is refused when it only reports a day, points at something else on the page, or is about death, illness, a break-up, a partner, faith, the body, or hard words about oneself. Nothing comes back within two weeks after a hard page or the support card, right after a heavy day, or from before a loss. When in doubt, nothing does. English only, and all of it on the phone.

It is easy to take out: one line in `JournalScreen.tsx` shows the card.

## Shared pieces

| Piece | File |
| --- | --- |
| Ratings and measures | `app/src/core/ratings.ts` |
| Themes in the words, and what goes with what | `app/src/core/patterns.ts` |
| The week in rows: what lies on them, the sentence, and each row in words | `app/src/core/strips.ts`, `app/src/ui/Strips.tsx`, `app/src/ui/lab/strips.css` |
| The last weeks by day, and the sentence about them | `app/src/core/season.ts`, `app/src/ui/Season.tsx`, `app/src/ui/lab/season.css` |
| What a day left behind | `app/src/core/record.ts` |
| The entries that may be in a picture (`forPictures`, `mayShow`). Every picture gets its entries here: flagged pages stay out, and so does danger that was never checked | `app/src/core/patterns.ts` |
| How a theme reads in a sentence (`phrase`), and where it stands in a text | `app/src/core/patterns.ts` |
| How light or heavy a text sounds, from a small word list | `app/src/core/feeling.ts` |
| Changes in how the writing sounds, and the shape of the wave | `app/src/core/wave.ts`, `app/src/ui/waveEngine.ts`, `app/src/ui/WavePanel.tsx` |
| Grains that make way for a finger, and how they are drawn | `app/src/core/grains.ts`, `app/src/ui/grainPainter.ts` |
| The sentence around a word | `app/src/core/quote.ts` |
| The ring and the needle, on a plain canvas | `app/src/ui/wheelRing.ts`, `app/src/ui/lab/dial.css` |
| Free time that can be filled, and the rail | `app/src/core/rail.ts`, `app/src/ui/Rail.tsx` |
| Colors of the theme, for a canvas | `app/src/ui/colors.ts` |
| Colors of measures, `--m1` to `--m6` | `app/src/ui/themes.css` |
| Speech to text, in three ways | `app/src/platform/speech.ts`, `ios/App/App/DevicePlugin.swift` |
| Spoken words in a text that is typed in at the same time | `app/src/core/dictation.ts`, `useTalk` in `app/src/ui/Talk.tsx` |
| Spoken text without “um” and repeats, for the phone and the server | `shared/spoken.ts` |
| What was left open in a plan, and what is likely | `assume` in `app/src/core/plan.ts`, `tests/spoken.test.ts` |
| How people really speak: 220 sentences, and what each should become | `tests/spoken-*.txt`, checked by `tests/people.test.ts` |
| The form: the strip of days, the slice of a day, and the line about it | `app/src/ui/DayStrip.tsx`, `app/src/ui/TimeSlice.tsx`, `app/src/core/when.ts`, `app/src/ui/lab/event-form.css` |
| Where something saved is shown, and how it lands | `show` in `Nav`, `app/src/ui/useArrival.ts` |
| What a typed time means, and its field | `app/src/core/typedTime.ts`, `app/src/ui/TimeField.tsx` |
| The strip of a resolution | `app/src/ui/GoalStrip.tsx` |
| Whether a sentence says that something was done, and whether it is only a thought | `app/src/core/told.ts`, `app/src/core/verbs.ts` |
| The question after a ticket | `app/src/core/afterTicket.ts`, plugged in through `Questions` in `app/src/app.ts` |
| Whether a page says something lasting about its writer, and pages to leave alone | `app/src/core/stance.ts` |
| Which answer comes back, how rarely, and the marks (table `still_true`) | `app/src/core/stillTrue.ts`, `app/src/screens/StillTrueCard.tsx`, `app/src/ui/lab/still-true.css` |
| A card that goes, and what is below glides up | `app/src/ui/closeGap.ts` |
| What Today asks next, and what was set aside | `app/src/core/nextAsk.ts`, `app/src/screens/Asks.tsx`, `app/src/ui/lab/asks.css` |
| Stamps | `app/src/core/stamps.ts`, `app/src/ui/Stamp.tsx` |
| A ticket, and choosing a free time | `app/src/core/ticket.ts`, `app/src/ui/Ticket.tsx`, `app/src/ui/useTear.ts` |
| Good days, and laying one over another | `app/src/core/borrow.ts`, `app/src/ui/BorrowDial.tsx` |
| Ten made-up weeks | `app/src/lab/sample.ts` |

Run it with `npm run lab`, at http://localhost:5180. It starts filled with the made-up weeks and never calls a server. To open it from a link or put it on an iPhone, see [lab.md](lab.md).
