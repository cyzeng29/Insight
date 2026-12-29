# Insight+ Lab: how to try it

A copy of the app for [the experiments](experiments.md). It has its own data and never uses a server. There are two ways to open it.

## 1. Open the link

Works on a phone or a computer. On a wide screen the app sits in a phone-sized column.

- It starts with ten made-up weeks. With those, the AI's replies were written in advance.
- What you change may be gone when you close the page. If the browser keeps it and you changed nothing, the weeks move along to end yesterday.
- Exporting does not work there. The calendar is made up, and there is no widget.

To make the page again: `npm run build:lab`. Publish everything in `dist-lab/`: `index.html`, `app.js` and `style.css`. It is one plain script with the fonts inside the style sheet, because the page around it allows very little.

For the microphone, the published page must declare the capabilities `dictation` and `speech`. Without them Talk says that it does not work there. `motion` lets “Face down” feel that a phone is turned back; without it a tap ends it. A page that declares these may not be allowed to be shared with everyone.

## 2. Put it on your iPhone

It becomes a second app, **Insight Lab**, next to the normal one. You need the same things as in [the release checklist, part A](release-checklist.md#a-run-it-on-your-own-iphone-free).

1. On the Mac, in the `Insight` folder, on the branch with the lab, with Node 24 or newer: `npm ci`, then `npm run ios:lab`. Xcode opens the project in `ios-lab/`.
2. Click **App**, then **Signing & Capabilities**, and choose your team for the targets **App** and **InsightWidget**.
3. If Xcode says the identifier is not available, close the project and run `npm run ios:lab -- --id com.yourname.insightlab`.
4. Choose your iPhone and press **Run**.
5. At the first start, choose **No, keep AI off**. The lab has no server, so with “yes” Today only says that no question could be fetched. Typed and spoken plans do need “yes”, and are read on the phone.

Run `npm run ios:lab` again after every change. It keeps your team and identifier.

Do not use `npm run ios` on this branch. It would put the lab over your normal app and its journal ([why](decisions/0005-lab.md#going-back-to-the-normal-app)).

It starts **empty**, for your own writing, and without AI. For the made-up weeks: **Settings > Lab > Start again with made-up data**. That replaces everything in the lab app.

| | Normal app | Lab |
| --- | --- | --- |
| Name | insight | Insight Lab |
| Identifier | `com.insight.journal` | `com.insight.journal.lab` |
| Widget | `….widget` | `….lab.widget` |
| App group | `group.com.insight.journal` | `group.com.insight.journal.lab` |
| Links | `insightplus://` | `insightlab://` |
| Keychain, database | its own | its own |

**With a free Apple account:** the lab counts as one of the 3 apps on the phone, uses 2 more of the 10 app identifiers, and stops opening after 7 days, like the normal app.

**Not tried yet:** the project was made and checked by a script, not on a Mac. Compiling, signing, app groups on a free account, and both apps side by side on an iPhone still need a check.

## What to try

Use the made-up weeks. Without them, the pictures of many days appear from the second day on.

1. **Spin the day.** Today: drag the ring, then tap Hours, Day, Week and Season below it. Then tap the green free time and choose a ticket.
2. **Rate a day.** Today > **Rate today**: pull a corner outward.
3. **Find what goes together.** Journal > **Patterns**: slide a finger over the lines, then read what goes together.
4. **Follow a word.** In Patterns or in an entry, tap an underlined word, such as Grandma.
5. **Turn a page to dust.** Journal > **Write**: type a line and tap Save.
6. **Touch your writing.** Journal > **Your writing**: move a finger over the wave, then tap a day.
7. **Find similar days.** Open an older entry and swipe the cards below it.
8. **Move your week.** Week: hold an event until it lifts, then drag it to another time, to the other side, or onto a day at the top. Then tap **Balance**.
9. **Look back on a day.** Week, a past day > **How it went**: choose Happened, Moved or Didn’t happen. On Sunday and Monday, also try **Your week, in a minute** on Today.
10. **Tap a resolution.** Life: tap a glass, then its minus, or move the level up and down. Then pull a ticket below it apart.
11. **Borrow a day.** Week, a coming day > **Borrow a day**.

## Throw it away

- **iPhone:** delete the app Insight Lab. This also deletes what you wrote in it, so export first if you want to keep it. The normal app is not touched.
- **Mac:** delete the folder `ios-lab/`. Git ignores it, and `ios/` was never changed.
