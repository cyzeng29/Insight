# 0004: The question widget

**Status:** accepted and built on December 27, 2026. The web part is tested. The Swift part has not been compiled or tried on an iPhone yet.
**Covers:** R-05, T-15
**Changes:** the Widget row of [0002](0002-technical-choices.md), which named `capacitor-widget-bridge`

## Decision

| Topic | Choice | Why |
| --- | --- | --- |
| Bridge | One method in our own `DevicePlugin.swift`. Remove `capacitor-widget-bridge` | See below |
| Shared storage | One JSON file in an app group folder | We can set its protection, keep it out of backups and delete it. A missing app group gives an error |
| Home screen size | Medium | A question has 15 to 30 words. Small would cut it or need tiny type |
| Lock screen size | `accessoryRectangular` | It is the only lock screen size with room for a sentence. Long questions still end in "…" there |
| Text on the lock screen | Shown unless the user hides it | R-05 asks for the question, with a setting to hide it |

**Why not the package:** version 9.0.0 only wraps `UserDefaults(suiteName:)` and `WidgetCenter`. It cannot set file protection. Its `setItem` answers `true` without checking that the app group works. Our own method is about ten lines and removes a dependency.

**Why not `UserDefaults`:** it gives no control over file protection or backup for one value.

## Shared data

File: `widget.json`, at the top of the container of `group.com.insight.journal`. Only the app writes it. Only the widget reads it.

```json
{
  "version": 1,
  "days": [
    { "date": "2026-12-27", "questionId": "8c0f…", "text": "What did you mean by…?" },
    { "date": "2026-12-28", "questionId": "51be…", "text": null }
  ]
}
```

| Key | Rule |
| --- | --- |
| `version` | `1`. The widget treats any other value as no data |
| `days` | At most today and tomorrow, oldest first |
| `date` | Local date on the phone, `YYYY-MM-DD`, from `questions.for_date` |
| `questionId` | `questions.id`, for the link |
| `text` | The question. `null` when the user hides questions, so the words are not in the file at all |

- A date that is not listed has no question. The widget shows the invitation.
- With no days to list, the app deletes the file.
- The file never holds entries, source dates, the user's name, or that a support card was shown.

**What the widget says**

| Case | Text | Link |
| --- | --- | --- |
| Question | The question | `insightplus://write?question=<id>` |
| Hidden by the setting | "Your question for today is ready." | The same |
| Hidden by iOS while locked | The same neutral text | The same |
| No question | "Write a few lines today." | `insightplus://today` |

The invitation opens Today, not an empty page. There the app can ask for a question, or show the support card.

## Keeping it right

`app/src/core/widget.ts` gets one class with one public method, `update()`:

1. Read the `active` questions for today and tomorrow.
2. Leave out today if `supportDate` is today.
3. Set every `text` to `null` if the setting `hideWidgetText` is on.
4. Pass the JSON, or `null` if no days are left, to `setWidget`.

Updates run one after another, and each one reads the database when its turn comes. An older update can then never overwrite a newer one. `update()` always writes and reloads. Reloads are free while the app is in the foreground. It never throws: it logs a failure and answers `false`.

| When | Who calls `update()` | Result |
| --- | --- | --- |
| Question asked, replaced or prepared for tomorrow | `Questions.request`, after its batch, through a callback given to the constructor | New text |
| AI answers with the support flag | The same place | Today is left out |
| Danger words found after a save | `Questions.afterSave`, after it sets `supportDate` | Today is left out |
| Entry deleted | `EntryPage`, after `journal.remove` | Tomorrow's question goes if it came from that entry. Today's stays, as R-04 says |
| Import | `SettingsPage`, after `importData` | Imported questions count |
| "Hide my question on widgets" changed | `SettingsPage`, after the setting is saved | Text removed or put back |
| AI turned off | Nobody | Questions already made stay, as on the Today card. No new ones come |
| "Delete everything" | `SettingsPage.erase`, awaited, right after `deleteEverything` | File deleted |
| App starts, or comes back into view | `startApp`, and `useOnReturn` in `Main` | Repairs anything missed, including a new day or time zone |

**If it fails:** the app logs the error and goes on. When the user is hiding the question, it must say so instead: "The widget could not be changed. Please try again." After "Delete everything", the next start tries again, because an empty database always means no file.

**The setting:** `hideWidgetText: boolean`, off when missing. Add it to `PORTABLE_SETTINGS`, so that a hidden question stays hidden after an import. Explain it on the screen: "Shows a neutral line instead. Other people can see your lock screen."

**Fix first:** a question that is on its way when its entry, or everything, is deleted is still saved afterwards (`questions.ts`, `request`). With a widget, those words would then reach the lock screen. `request` must save nothing if a source entry is gone when the reply arrives.

## Timeline

The provider makes three entries: now, the next local midnight, and the midnight after it. Each looks up its own date in the file. The third is the invitation, unless the app has been opened by then.

- Dates use `Calendar(identifier: .gregorian)`, because a phone can be set to another calendar.
- Reload policy: `.after(now + 4 hours)`. That is about 6 reloads a day. Apple says a widget people look at often gets 40 to 70.
- The reload is for time zone changes. Entries are fixed moments, so after a flight midnight would be wrong. Opening the app repairs it at once. Otherwise the next reload does.
- After a flight west, the date can go back to one that is no longer in the file. The widget shows the invitation until the app is opened.
- If the file cannot be read, show the invitation and use `.after(now + 15 minutes)`.
- The widget makes no network requests.

Apple chooses the exact moment of a change. It should be at or soon after midnight, not to the second.

**Known limit:** tomorrow's question is requested after an entry is saved. If the user leaves the app within seconds, iOS can stop that request. The widget then shows the invitation the next day until the app is opened.

## Privacy

- **File protection:** `completeUntilFirstUserAuthentication`. The widget must be able to read the file while the phone is locked. The stricter `complete`, which the database uses, would break reloads at night. The text is encrypted until the first unlock after a restart, and readable by iOS after that.
- **Not in backups:** the file is only a copy. The app sets `isExcludedFromBackup` on every write, because replacing the file loses it.
- **Lock screen:** the question is marked `privacySensitive()`. iOS then hides it only if the user turned off Lock Screen Widgets in Settings > Face ID & Passcode. So this is a second layer. The setting in the app is the reliable one.
- **Not used:** the Data Protection capability on the widget. It would replace the whole widget while locked, which defeats R-05.
- **Other places:** iOS can also show iPhone widgets in StandBy, in Today View and on a Mac. The setting covers those too.
- **Old pictures:** iOS keeps drawn copies of a widget. After hiding or deleting, the app asks for a reload, but iOS decides when to redraw. This needs a check on the iPhone.

## Opening the writing page

The widget uses one `widgetURL`. `App.swift` already passes URLs to Capacitor, so it does not change.

**When the app was closed:** Capacitor 9 holds the URL until the web view appears. `@capacitor/app` then keeps the `appUrlOpen` event until a listener exists. So one listener covers both cases. Do not use `getLaunchUrl()`: it returns the same URL again after a web view reload.

1. `platform/device.ts` gets `onLink(handler)`, which adds the `appUrlOpen` listener and returns a way to remove it. In a browser it has a stand-in, for tests.
2. `Main` in `Root.tsx` adds the listener in an effect. Before the first launch is finished, `Main` does not exist and the URL waits.
3. The id must match `^insightplus://write\?question=([\w-]+)$`. Everything else counts as `insightplus://today`.
4. Look up the question with `questions.get(id)`. Go to the Today tab. Then open `{ name: 'write', questionId: id }` only if the question exists and `supportDate` is not today.
5. Give `PageView` the key `JSON.stringify(page)`. Without it, going from one question's page to another keeps the old text on screen and saves it as the new question's draft.

A widget that iOS has not redrawn can still open yesterday's or a replaced question. That is the question the user tapped, so it opens. A deleted one leads to Today.

Any app can open these links. They only show a page. They never save, delete or send anything.

## Files

| File | Change |
| --- | --- |
| `ios/App/InsightWidget/WidgetStore.swift` | New. Built into the app and the widget |
| `ios/App/InsightWidget/InsightWidget.swift` | New. Provider, views, `@main` |
| `ios/App/InsightWidget/Info.plist` | New |
| `ios/App/InsightWidget/InsightWidget.entitlements` | New |
| `ios/App/InsightWidget/Lora-Italic.ttf`, `Lora-OFL.txt` | New |
| `ios/App/App/PrivacyInfo.xcprivacy` | New. See below |
| `ios/App/App/App.entitlements` | New, with the same content |
| `ios/App/App/Info.plist` | Add the URL scheme |
| `ios/App/App/DevicePlugin.swift` | Add `setWidget` |
| `ios/App/App.xcodeproj/project.pbxproj` | Add the widget target |
| `package.json`, `package-lock.json` | `npm uninstall capacitor-widget-bridge` |
| `ios/App/CapApp-SPM/Package.swift` | `npx cap sync ios` removes the package's two lines. Commit that |
| `app/src/core/widget.ts`, `core/settings.ts`, `core/questions.ts`, `platform/device.ts`, `app.ts` | As described above |
| `EntryPage.tsx`, `SettingsPage.tsx`, `Root.tsx` | As described above |

The widget does not use Capacitor or any package. `import WidgetKit` and `import SwiftUI` link what it needs.

The code itself is the reference. Notes on what is not obvious in it:

- **Look:** the home screen widget is the app's paper card: cream, a red margin line, a small label, and the question in Lora italic. The lock screen has plain text only, so that iOS can tint it. Where iOS takes the paper away (tinted home screens), the text uses the system color.
- **Font:** `Lora-Italic.ttf` is the unchanged file from Google Fonts, version 3.008, with its licence `Lora-OFL.txt` beside it. If it cannot be loaded, iOS shows its own font instead.
- **Text size:** follows the size chosen in iOS up to xxxLarge. A long question shrinks to 60% on the home screen and 85% on the lock screen before it ends in "…".
- **Ids:** every object added to `project.pbxproj` has an id that starts with `A1D5B002`.
- **In a browser:** `setWidget` writes `localStorage.dev_widget`. `onLink` reads `localStorage.dev_link`, at the start and on a `dev-link` event.

### `project.pbxproj`

- **Order:** `project.pbxproj` must keep the project's own `IPHONEOS_DEPLOYMENT_TARGET` as 17.0. Capacitor reads the first one it finds.
- **Versions:** the widget's `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` must always equal the app's.
- **Scheme:** the project has no shared scheme, and Xcode makes one per target. `-scheme App` keeps working and builds the widget, because App depends on it.
- **Never run `cap add ios` again on this project.** It gives every target the app's bundle id. `cap sync` does not.

**CI:** builds the scheme App, then checks that the built app holds the widget, its font, the link scheme, equal versions and the privacy manifest. CI does not sign, so it cannot test the app group.

## Privacy manifest

`App/PrivacyInfo.xcprivacy` declares the file timestamp API (`C617.1`), because `@capacitor/filesystem` and `ion-ios-filesystem` use it and have no manifest of their own. A search of the installed native code found no other listed API. SQLCipher and ZIPFoundation bring their own manifests. The collected data is what [the release checklist](../release-checklist.md) says.

The widget needs no manifest: it uses none of the listed APIs and collects nothing.

## Signing, and what Colin does

| Name | Value |
| --- | --- |
| App | `com.insight.journal` (unchanged) |
| Widget | `com.insight.journal.widget`. It must start with the app's id |
| App group | `group.com.insight.journal` |

A free Apple account is enough. Apple lists App Groups for free accounts, and no paid feature is used. The app and the widget use 2 of the 10 app ids a free account can have. The widget stops with the app after 7 days, until it is installed again.

1. Open the project with `npm run ios`.
2. Click **App** at the top of the left list. Under Targets, choose **App**, then **Signing & Capabilities**. Choose your **Team**.
3. Choose the target **InsightWidget** and the same **Team**.
4. Under **App Groups**, `group.com.insight.journal` should be ticked and not red, for both targets. If it is red, press the refresh button there.
5. Choose the scheme **App**, not InsightWidget. Press Run.
6. Open the app once. Then hold an empty part of the home screen, choose Edit > Add Widget, and search for "insight". For the lock screen, hold it and choose Customize.

If Apple says an id is taken, pick a new one. Change it in both targets, both entitlements files, `WidgetStore.swift` and `capacitor.config.json`. A new app id is a new app to the iPhone: export the journal first, because the old app keeps its own data.

## Tests

**In the cloud:** `widget.ts` against the table above, including midnight, a time zone change, support and hidden text. In the browser: a `dev-link` event opens the right page, a wrong or deleted id opens Today, and a link that arrives while writing does not mix drafts.

**On the iPhone:** both sizes; midnight with the phone locked; a tap with the app closed, open and in the background; the setting; Lock Screen Widgets off in iOS Settings; a restart before the first unlock; "Delete everything"; a changed time zone; large text and VoiceOver.

## What was checked

| Fact | Source |
| --- | --- |
| What the package does | Its Swift and TypeScript source, 9.0.0 |
| URL is held on a cold start | Source of `@capacitor/ios` 9 and `@capacitor/app` 9.0.3 |
| `cap add` rewrites all bundle ids, `cap sync` does not | Source of `@capacitor/cli` 9 |
| App Groups with a free account | [Supported capabilities](https://developer.apple.com/help/account/reference/supported-capabilities-ios/), "Apple Developer" column |
| 10 app ids, 7 days | [Compare memberships](https://developer.apple.com/support/compare-memberships) |
| Reload budget; reloads are free in the foreground | [Keeping a widget up to date](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date) |
| `privacySensitive` depends on the iOS setting | [Creating a widget extension](https://developer.apple.com/documentation/widgetkit/creating-a-widget-extension) |

**Not verified:**

- Nothing here has been compiled. The Swift was only checked for syntax, and every id in the project file resolves. The rest needs the CI build.
- The data type and purpose names in the privacy manifest. Apple's page confirms the keys, but its text version leaves out the list of values.
- Whether iOS reloads a widget by itself after a time zone change. Apple's page does not list it, so the 4-hour reload stands in.
- How exact the change at midnight is on a real iPhone.
- How long iOS keeps showing an old drawing after a reload is requested.
- The cold start through SwiftUI on a real iPhone. The source says it works.
- Whether the scheme has to be registered for `widgetURL`. Registering it is harmless, so it is registered.
- Whether the bundle id and app group name are free at Apple.

## For Colin to decide

1. Use our own code instead of the approved package.
2. Show the question by default, with a setting to hide it. The other way round is safer for privacy, but the widget would then say nothing personal until the setting is changed.
