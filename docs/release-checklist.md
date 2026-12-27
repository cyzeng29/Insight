# Insight+ release checklist

**Status:** draft for Colin. Nothing here has been released, and nothing here runs on its own.
**Checked:** December 27, 2026, with Node 24.24, Wrangler 4.177.0 and Capacitor 9.2.1. The local server commands were run. Nothing was run against a real Cloudflare, Groq or Apple account, or on a Mac.

| Mark | Meaning |
| --- | --- |
| 🟡 **Approve** | Colin decides or does this himself |
| 💵 **Costs money** | Stop unless you want to pay |
| ⛔ **No undo** | Cannot be fully reversed |
| ❔ **Unverified** | Could not be confirmed from an official page or a real run |

Do the parts in order. Part A works without B. TestFlight needs A and B.

## A. Run it on your own iPhone (free)

**You need:** a Mac with [macOS 26.6 or later and Xcode 27](https://developer.apple.com/support/xcode), [Node 24](https://nodejs.org), a cable, and an iPhone on iOS 17 or later.

1. In Terminal:

   ```bash
   git clone https://github.com/cyzeng29/Insight.git
   cd Insight
   git checkout claude/insight-match-figma
   npm ci
   npm run ios
   ```

   Leave out the `git checkout` line once pull request 5 is on `master`. Until then, `master` holds the old web app.

   Xcode opens. The first time, wait for it to download the Swift packages.
2. **Xcode > Settings > Accounts:** add your Apple account.
3. 🟡 Click **App** in the left list, then target **App > Signing & Capabilities**. Choose your **Personal Team**. Do the same for the target **InsightWidget**. The widget's own steps are in [0004](decisions/0004-widget.md).
   If Xcode says the bundle identifier is not available, pick one that is yours, such as `com.yourname.insight`. Choose it now and keep it. iOS treats a new identifier as a different app with an empty journal.
4. If Xcode offers to "update to recommended settings", decline.
5. Plug in the iPhone, unlock it and tap **Trust**.
6. On the iPhone: **Settings > Privacy & Security > Developer Mode**, turn it on and restart ([Apple's steps](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)). It only appears after the iPhone has been paired with the Mac.
7. Choose the iPhone at the top of Xcode and press **Run**.
8. ❔ If the iPhone says the developer is not trusted: **Settings > General > VPN & Device Management**, tap your account, tap **Trust**.

**Limits of a free account** ([Apple](https://developer.apple.com/support/compare-memberships)): the app stops opening after 7 days, 3 apps per device, 3 devices, 10 app identifiers. No TestFlight and no App Store.

**Every 7 days:** press **Run** again, over the installed app.

⛔ **Never delete the app to fix a problem.** Deleting it deletes the journal. First use **Settings > Export everything** in the app. An export leaves out unfinished drafts and the AI permission.

**Once, after the first good build:** Xcode writes `ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved`. Commit it. It fixes the exact versions of the Swift packages, which nothing does today.

## B. Put the server online

### B1. Accounts and key

1. 🟡 Create a [Groq account](https://console.groq.com) and stay on the **Free** plan. Do not add a payment method.
2. 🟡 In Groq's [Data Controls](https://console.groq.com/settings/data-controls), turn on **Zero Data Retention**. Without it, Groq [may keep some requests for up to 30 days](https://console.groq.com/docs/your-data).
3. Create an [API key](https://console.groq.com/keys). Never paste it in chat, in a file that Git tracks, or in a command.
4. 🟡 Create a [Cloudflare account](https://dash.cloudflare.com/sign-up) and stay on the **Workers Free** plan.

### B2. First release 🟡 Approve

Run these from the `Insight` folder, one at a time. Wrangler may suggest a newer tool called `cf`. Ignore that.

```bash
npx wrangler login
npx wrangler whoami
npx wrangler d1 create insight
```

The last command prints a `database_id`. If it offers to edit the settings file, say no. Then:

```bash
open -e server/wrangler.jsonc
```

Replace the row of zeros with your `database_id`, save, and commit the change. The id is not a secret.

```bash
npx wrangler d1 migrations apply insight --remote --config server/wrangler.jsonc
npx wrangler deploy --config server/wrangler.jsonc
npx wrangler secret put GROQ_API_KEY --config server/wrangler.jsonc
```

- ❔ The first `deploy` may ask you to pick a `workers.dev` name. It becomes part of the public address.
- `deploy` prints the address, such as `https://insight-server.NAME.workers.dev`.
- `secret put` asks for the key. Paste it there. It [goes live at once](https://developers.cloudflare.com/workers/configuration/secrets/).

### B3. Check it

Use your own address in the first line. The text is made up. Never test with a real journal entry.

```bash
S=https://insight-server.NAME.workers.dev
T=$(curl -s -X POST $S/v1/installs | sed 's/.*"token":"\([^"]*\)".*/\1/')
echo ${#T}
curl -i $S/v1/question -H "Authorization: Bearer $T" -H 'Content-Type: application/json' \
  -d '{"entries":[{"date":"2026-12-02","text":"Did not run. Told myself it was too cold."}],"avoid":[]}'
curl -i -X DELETE $S/v1/installs/current -H "Authorization: Bearer $T"
```

| Line | Good | If not |
| --- | --- | --- |
| `echo` | `43` | The database is missing: run the migration again |
| question | `200` and a question | `503`: the key is wrong or missing. `429`: a limit was reached |
| delete | `204` | |

To confirm that no journal text is logged, run `npx wrangler tail insight-server` in a second window and repeat the check. You should see only time, route, status, duration and token count from the app itself. ❔ `tail` also shows Cloudflare's own request details, which are not saved by our settings.

### B4. Point the app at it 🟡 Approve

1. In `app/.env.production`, set `VITE_SERVER_URL=https://insight-server.NAME.workers.dev`, with no `/` at the end.
2. Run `npm run check`, then `npm run ios`, then **Run** in Xcode. Commit the change.
3. On the iPhone, write an entry with AI on and wait for a question. Then do the AI checks in [testing-strategy.md](testing-strategy.md).

### B5. Later releases 🟡 Approve

```bash
npm run check
npx wrangler d1 export insight --remote --output ~/insight-backup.sql --config server/wrangler.jsonc
npx wrangler d1 migrations apply insight --remote --config server/wrangler.jsonc
npx wrangler deploy --config server/wrangler.jsonc
```

Skip the middle two when `server/migrations` has no new file. Then repeat B3.

## C. TestFlight

1. 🟡 💵 Join the [Apple Developer Program](https://developer.apple.com/support/enrollment): $99 a year.
2. ⛔ **Export your journal first** (**Settings > Export everything**, saved outside the app). ❔ Moving from the free team to the paid one can change the app's hidden identity. iOS may then refuse to update the copy you have, so you would have to delete it. After installing the new one, import the file.
3. Fix everything under [Before anyone else gets the app](#before-anyone-else-gets-the-app).
4. In Xcode, choose the paid team. In [App Store Connect](https://appstoreconnect.apple.com), create the app with the same bundle identifier and the name "Insight+". ⛔ The identifier cannot change after the first upload. ❔ The name may be taken.
5. For each upload, raise **Build** (`CURRENT_PROJECT_VERSION`) by 1. Raise **Version** for each public release.
6. Run `npm run ios`. In Xcode, choose **Any iOS Device (arm64)**, then **Product > Archive > Distribute App**.
7. 🟡 Answer the export question. See [Export compliance](#export-compliance).
8. 🟡 Add testers. [Apple's rules](https://developer.apple.com/help/app-store-connect/test-a-beta-version/overview-of-testflight/): up to 100 people from your own team, or up to 10,000 others after Apple reviews the first build. A build lasts 90 days.

The free AI limit supports about 30 people a day. Keep the test smaller than that.

## D. App Store

### Before anyone else gets the app

Every line is open today, except the two marked as built.

| Needed | Why |
| --- | --- |
| Privacy policy on a public page, **and a link to it inside the app** | [Rule 5.1.1(i)](https://developer.apple.com/app-store/review/guidelines/). The app has no link yet |
| Support page with a real way to reach you | Rule 1.5 |
| Privacy manifest in the Xcode project. Built: `ios/App/App/PrivacyInfo.xcprivacy`. Before the first upload, make Xcode's privacy report and compare it with the answers below | Uploads that use certain Apple features without one [are refused](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api) |
| Licence notices inside the app. Built: **Settings > Licenses** | React, Capacitor, SQLCipher, the fonts and others allow App Store use but require their notices to be included |
| Colin approves the support card's wording | PRD, R-18 |
| App Attest on the server, before the App Store | [Architecture, section 4](architecture.md) |
| iPhone checklist passed on the exact build | Gate C |

### AI disclosure: rule 5.1.2(i)

The [rule](https://developer.apple.com/app-store/review/guidelines/) says you must "clearly disclose where personal data will be shared with third parties, including with third-party AI, and obtain explicit permission before doing so."

- The app does this. Before anything is sent, it names Groq, says what goes, and asks **Yes** or **No**. The choice can be changed in Settings.
- Say the same in the privacy policy.
- Tell Apple's reviewer where the screen is, and that the app works with AI off. No sign-in is needed.
- Keep the server and the AI limit available during review.

### Privacy answers 🟡 Approve

These follow from the code. The "yes" answers are the careful choice, and they are Colin's to declare. Apple counts data as [collected](https://developer.apple.com/support/app-privacy-on-the-app-store) when you or a partner can read it for longer than the request takes.

| Apple's question | Answer | Why |
| --- | --- | --- |
| Used for tracking? | No, for everything | No ads, analytics or outside trackers |
| Other User Content | Yes. App Functionality. Not linked | With AI on, up to 4 entries or one plan sentence go to Groq. Our server keeps none of it. Groq may, unless Zero Data Retention is on |
| User ID | Yes. App Functionality. Linked | The server keeps a hash of a random token for each install, and the day it was made |
| Product Interaction | Yes. App Functionality. Linked | The server counts questions and plans per install per day |
| Name | Yes. App Functionality. Not linked | The first launch asks for a name and writes "My name is ..." into the first entry, which can go to Groq |
| Health, contacts, location, calendar, purchases | No | Never sent. The calendar is read on the iPhone only |

With Zero Data Retention on, Other User Content and Name could arguably be "not collected". Declaring them is safer and truthful.

### Privacy policy must say

- What is stored on the iPhone, and that it is in the normal iPhone backup.
- What goes to our server and to Groq in the United States, only with permission, and what Groq may keep.
- What the server keeps: a hashed install token and its day, daily counts (old days are removed when a new phone registers), a keyed hash of the network address used to limit new installs, and logs with time, route, status, duration and token count.
- That Cloudflare runs the server.
- How to stop: turn AI off. How to delete: **Settings > Delete everything**, which also removes the server's record.
- A contact address, and the date.

### Age rating 🟡 Approve

Answer [Apple's questions](https://developer.apple.com/help/app-store-connect/reference/age-ratings) honestly. A likely starting point:

| Question | Suggested answer |
| --- | --- |
| Web access, messaging, social media, shared posts, ads, gambling | No |
| Health or wellness topics | Yes: a self-reflection app. This alone gives 9+ |
| Medical or treatment information | Colin decides. The support card gives a crisis line. "Infrequent" gives 13+ |
| Mature or suggestive themes | Colin decides. AI questions can touch on hard moments. "Infrequent" gives 9+ |

A journal about private feelings that is sent to an AI is a poor fit for children. Consider setting 13+ or higher. Do not choose the Kids category.

### Export compliance

🟡 **This is Colin's own legal declaration. Nobody can make it for him.** Facts to use:

- Connections use the HTTPS built into iOS.
- The app contains SQLCipher, an encryption library, but opens its database with encryption off. The version checked (4.22.0) uses Apple's own encryption code, not a separate one.
- Apple says that an app limited to encryption within its operating system [needs no documents](https://developer.apple.com/help/app-store-connect/reference/export-compliance-documentation-for-encryption).
- ❔ Apple also says a [yearly report to the US government](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations) might be required.

If Colin agrees that this is exempt, add `ITSAppUsesNonExemptEncryption` = `NO` to `Info.plist`, so Apple stops asking for each build.

### Submit

1. [Screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications) from the final build, with made-up entries only.
2. Description, keywords, category, support address, privacy policy address, copyright.
3. 🟡 European Union [trader status](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-compliance-information). A trader's address, phone and email are shown publicly.
4. Choose **Manually release this version**.
5. 🟡 **Add for Review**, then submit.
6. 🟡 ⛔ **Release.** People keep what they download.

## E. Undo a release

**App.** The App Store cannot put an older version back on phones.

- During TestFlight: expire the bad build and upload a fixed one with a higher build number.
- After release: pause a [phased update](https://www.developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases) if you used one, fix it, raise the version and submit again. If it harms people's data, [remove the app from sale](https://www.developer.apple.com/help/app-store-connect/manage-your-apps-availability/make-a-version-unavailable-for-download) meanwhile.
- ⛔ The database on phones only moves forward. A fix must read the new shape. Never edit a released step in `app/src/platform/schema.ts`.

**Server.** 🟡

```bash
npx wrangler deployments list --config server/wrangler.jsonc
npx wrangler rollback VERSION_ID --config server/wrangler.jsonc
```

[This](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) changes the code, not the database. ❔ It may bring back the key used at that time, so repeat B3.

**Database.** 🟡 It holds only install hashes and counts, never journal text. Restoring is possible for [7 days on the free plan](https://developers.cloudflare.com/d1/reference/time-travel/) and replaces what is there now.

```bash
npx wrangler d1 time-travel info insight --timestamp=2027-01-15T12:00:00Z --config server/wrangler.jsonc
npx wrangler d1 time-travel restore insight --timestamp=2027-01-15T12:00:00Z --config server/wrangler.jsonc
```

Keep the bookmark that `restore` prints. It is the way back. If all records are lost, phones register again by themselves.

## F. If the AI limit or cost runs over

On the free plans, limits stop the service and do not create a bill. The app says AI is done for today, and everything else works.

| Limit | Value | Resets |
| --- | --- | --- |
| Our own | 95 AI requests a day | Midnight UTC: 7 PM in Detroit in winter, 8 PM in summer |
| [Groq Free](https://console.groq.com/docs/rate-limits?tab=free) | 100 requests and 200,000 tokens a day; 10 requests and 8,000 tokens a minute | See Groq |
| [Cloudflare D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) | 100,000 rows written a day | Midnight UTC |

Very long entries can use up Groq's tokens before 95 requests are reached.

**Limit reached often:** wait, invite fewer people, or lower `question` and `plan` in `server/src/limits.ts` and do B5.

**Stop all AI now:** delete the key in the [Groq console](https://console.groq.com/keys). Journaling continues. To start again, make a new key and repeat `secret put`.

**The key leaked:** delete it in the Groq console first, then make a new one and repeat `secret put`. Removing it from Git is not enough.

**Take the whole server down:** 🟡 ⛔ `npx wrangler delete --config server/wrangler.jsonc`. The database stays.

**Paying for more:** 🟡 💵 Groq's paid plan can create a bill. Right after upgrading, set a [monthly limit](https://console.groq.com/docs/spend-limits), which needs a paid plan and can be passed slightly because it updates every 10 to 15 minutes. Then raise `all` in `server/src/limits.ts`. It counts requests, not money.
