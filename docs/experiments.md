# Insight+ Lab: experiments

**Status:** a separate copy for trying things out, asked for by Colin on December 27, 2026. Nothing here is an approved requirement of the app in [the PRD](PRD.md). Colin decides what moves over.

**What Colin asked for:** a wheel that can be dragged, spun and zoomed into a time of day; a few categories rated out of ten, with graphs over time; a way to relate those categories to the journal and show how it grows, such as dispersing particles or 3D graphs; and creative freedom to add more.

## The idea

The app already has one strong picture: time is a wheel, and writing is paper. The experiments keep to that, and add a third: **what you wrote and how you were, seen together.** Everything is made from the user's own words and numbers. Nothing is scored, compared with others, or turned into a target.

## Rules for every experiment

1. **It looks like Insight+.** Lora for what is said, DM Sans for labels, warm paper on near-black, thin lines, quiet motion. The Figma "Prototype v2" (all three rows) is the reference. No dashboard look, no gradients for decoration, no emoji.
2. **Touch first.** 393 px wide phone. Targets of at least 44 px. Anything dragged can also be done with buttons or keys. Vertical scrolling must still work when a finger starts on a picture.
3. **It moves for a reason,** at 60 frames a second on a phone, and stops when nothing changes or when the page is hidden. With `prefers-reduced-motion`, show the end state.
4. **Everybody can use it.** VoiceOver labels say what the picture says. Charts have a list or table view. Color is never the only sign. All six themes work.
5. **On the phone only.** Ratings and patterns are never sent to the server or the AI. No new network calls, no new dependencies.
6. **Honest words.** A pattern "tends to go with", it never "causes". Say how many days it rests on. Show nothing when there is too little. High stress is not "good": use `better`.
7. **Care comes first.** Entries with `aiCheck === 'flagged'` never appear in a picture, a pattern or a recap. When the support card is showing today, do not add cheerful extras. No praise or blame for a rating, no streak pressure.
8. **Nothing empty on the first day.** Moons, Patterns, the sky and the story of the week are offered once something is from before today (`core/firstDay.ts`). Rating a day opens Patterns at once. The mobile needs something in the week, and the passport a first wish.
9. **The old app still works.** All existing tests keep passing. Export, import and "Delete everything" cover new data.

## Round 1

| Experiment | Where | What it does |
| --- | --- | --- |
| The wheel turns | Today | Drag to spin the day with momentum, pinch or tap to zoom from 24 hours to about 3, carry on past midnight into other days |
| How was today? | Today, own page | Rate up to six things from 0 to 10 by touch, once a day |
| Patterns | From the check-in | Lines over time, then what the words in the journal tend to go with |
| Landscape | In Patterns | The same ratings as soft hills in 3D that can be turned, with entries along the shore. A tap on a name lifts its hill out and shows the single days |
| Sky | From the Journal | Every entry is a cluster of particles. They gather by time, by theme or by a rating, and grow as the journal does |

## Round 2

| Experiment | Where | What it does |
| --- | --- | --- |
| The wheel remembers | Today | A day in the past shows its pages on the ring and its ratings as petals, and lies as a slip below the wheel. Hours, Day, Week and Season zoom from three hours to seven rings of one week, and to a tree with a ring for each of the last twelve weeks |
| The thread | From an underlined word in Patterns or in an entry, or from the Sky | Everything written about one theme, pinned up on one red thread. With a measure, each pin sits at that day's number |
| Echoes | Below an entry | Up to two earlier entries most like it, on the same thread. Nothing on a day with the support card |
| A month of moons | From the Journal | Each night is a moon, lit by how much was written. A rating can be a ring around it. Swipe for other months |
| The story of your week | Today on Sunday and Monday, and Week for past weeks | Up to five moving pictures in under a minute: the wheel, the flower, a word, a sentence, and an open question. Only what is true is shown, and a hard week is told more quietly |
| The page turns to dust | After saving a new entry | The page crumbles from its real words, and the grains become tonight's moon on the strand. From Today they go to the Journal in the dock. A tap ends it. Never on a hard day |
| How was the day? | Below the strand | One line after writing, only until the day is rated |
| The pressed flower | An entry, and the slips under Earlier | The day's ratings as the flower of the check-in, dried in the page. A tap says what it means |

## Round 3, Life

| Experiment | Where | What it does |
| --- | --- | --- |
| The printed ticket | Today, when free time fits something from Life | A ticket slides out of a slot. Pull the stub down until it tears off, or tap it, and it is on that day. In the list on Life the free stub tears to the side |
| The passport | From Life | Bucket list items are dashed outlines that wait for ink. When one is done, it is saved and then stamped. Each stamp has its own shape, ink and wear. Pages turn with the finger |
| Resolutions as things | From Life | Weekly goals fill a running track of eight weeks, yearly goals and reading fill a shelf where the newest book leans, and all others pile up stones. Gaps are never pointed out |

On a day with the support card there is no stamping and no cheerful headline. Titles with words of danger never become a ticket, a stamp or a thing.

## Round 3: the mobile and the ring

| Experiment | Where | What it does |
| --- | --- | --- |
| The mobile | The small mobile at the top of Week | The week hangs like a Calder mobile, work on one arm and life on the other. A disc weighs its hours, and the hook sits where the user's own goal for life would hang level. It can be pulled, pushed and blown at. An idea from Life hangs as an outline until it is hung up |
| Closing the ring | “How it really went”, below a past day in Week, or today after 8 PM | Kept, moved or slipped, with one tap each. The thin ring is the plan, the thick ring is the day. A piece can be dragged to where it really was. The answers stay on the phone, and count in Life |

The physics is in `app/src/core/mobile.ts`: real torque and real inertia, one step at a time. Answers are in `app/src/core/lived.ts` and the table `lived`.

## Round 4: talking, and old questions

| Experiment | Where | What it does |
| --- | --- | --- |
| Talk | The microphone in the dock, and below every text field for plans and entries | One press listens, one press stops. The words appear at the cursor while speaking, and the draft is saved meanwhile |
| Face down | Next to Talk when writing | A dark screen that listens. The iPhone app starts when the phone is turned on its face. Turning it back, a tap or the space bar ends it, and the words wait on the page to be read and saved |
| Past questions | Below the question in the Journal and on Today | Every question that was once asked, as cards to flip through. “Answer again” ties a new entry to the old question, and the entry shows both answers, “Then” and “Now” |

Speech becomes text in the first of these ways that works: on the iPhone itself; with Claude's dictation in a page on claude.ai; or with the browser's own recognition, which may send the sound to its maker. The page says which one it is. If an iPhone cannot do it alone, the app asks before it uses Apple's servers. This is the one exception to rule 5.

## Shared pieces

| Piece | File |
| --- | --- |
| Ratings and measures | `app/src/core/ratings.ts` |
| Themes in the words, and what goes with what | `app/src/core/patterns.ts` |
| Rings of the week and the season, and what a day left behind | `app/src/core/record.ts` |
| The entries that may be in a picture (`forPictures`, `mayShow`). Every picture gets its entries here: flagged pages stay out, and so does danger that was never checked | `app/src/core/patterns.ts` |
| How a theme reads in a sentence (`phrase`), and where it stands in a text | `app/src/core/patterns.ts` |
| Slips on a thread, and how it hangs | `app/src/core/thread.ts`, `app/src/core/rope.ts`, `app/src/ui/Thread.tsx` |
| Colors of measures, `--m1` to `--m6` | `app/src/ui/themes.css` |
| Stamps and passport pages | `app/src/core/passport.ts`, `app/src/ui/PassportBook.tsx` |
| Track, shelf and stones | `app/src/core/objects.ts`, `app/src/ui/Objects.tsx` |
| Tearing a ticket | `app/src/core/ticket.ts`, `app/src/ui/useTear.ts` |
| Speech to text, in three ways | `app/src/platform/speech.ts`, `ios/App/App/DevicePlugin.swift` |
| Spoken words in a text that is typed in at the same time | `app/src/core/dictation.ts`, `useTalk` in `app/src/ui/Talk.tsx` |
| Ten made-up weeks | `app/src/lab/sample.ts` |

Run it with `npm run lab`, at http://localhost:5180. It starts filled with the made-up weeks and never calls a server. To open it from a link or put it on an iPhone, see [lab.md](lab.md).
