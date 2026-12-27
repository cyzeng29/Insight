# 0004: The question widget

**Status:** proposed by the System Architect on December 27, 2026. Not built, compiled or tried on an iPhone yet.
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

Updates run one after another, and each one reads the database when its turn comes. An older update can then never overwrite a newer one. `update()` always writes and reloads. Reloads are free while the app is in the foreground.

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

1. `platform/device.ts` gets `onLink(handler)`, which adds the `appUrlOpen` listener and returns a way to remove it. In a browser it listens for a `dev-link` window event, for tests.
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
| `ios/App/App/App.entitlements` | New, with the same content |
| `ios/App/App/Info.plist` | Add the URL scheme |
| `ios/App/App/DevicePlugin.swift` | Add `setWidget` |
| `ios/App/App.xcodeproj/project.pbxproj` | Add the widget target |
| `package.json`, `package-lock.json` | `npm uninstall capacitor-widget-bridge` |
| `ios/App/CapApp-SPM/Package.swift` | `npx cap sync ios` removes the package's two lines. Commit that |
| `app/src/core/widget.ts`, `core/settings.ts`, `core/questions.ts`, `platform/device.ts`, `app.ts` | As described above |
| `EntryPage.tsx`, `SettingsPage.tsx`, `Root.tsx` | As described above |

The widget does not use Capacitor or any package. `import WidgetKit` and `import SwiftUI` link what it needs.

### `WidgetStore.swift`

```swift
import Foundation

struct WidgetDay: Decodable {
    let date: String
    let questionId: String
    let text: String?
}

/// The one file that the app shares with its widget. See docs/decisions/0004-widget.md.
enum WidgetStore {
    static let kind = "DailyQuestion"
    private static let group = "group.com.insight.journal"

    private struct Feed: Decodable {
        let version: Int
        let days: [WidgetDay]
    }

    private static func file() throws -> URL {
        guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
            throw CocoaError(.fileNoSuchFile)
        }
        return folder.appendingPathComponent("widget.json")
    }

    static func save(_ json: String) throws {
        var url = try file()
        try Data(json.utf8).write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
    }

    static func clear() throws {
        let url = try file()
        if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
    }

    static func days() throws -> [WidgetDay] {
        let url = try file()
        guard FileManager.default.fileExists(atPath: url.path) else { return [] }
        let feed = try JSONDecoder().decode(Feed.self, from: Data(contentsOf: url))
        return feed.version == 1 ? feed.days : []
    }
}
```

### `DevicePlugin.swift`

Add `import WidgetKit`, `CAPPluginMethod(name: "setWidget", returnType: CAPPluginReturnPromise)`, and:

```swift
/// Hands the widget its questions. Without "json", it removes them.
@objc func setWidget(_ call: CAPPluginCall) {
    do {
        if let json = call.getString("json") { try WidgetStore.save(json) } else { try WidgetStore.clear() }
        WidgetCenter.shared.reloadTimelines(ofKind: WidgetStore.kind)
        call.resolve()
    } catch {
        call.reject("Could not update the widget", nil, error)
    }
}
```

In TypeScript: `setWidget(options: { json: string | null }): Promise<void>`. In a browser, keep the JSON in `localStorage.dev_widget`, so that tests can read it.

### `InsightWidget.swift`

```swift
import SwiftUI
import WidgetKit

struct QuestionEntry: TimelineEntry {
    let date: Date
    let day: WidgetDay?
}

struct QuestionProvider: TimelineProvider {
    private static let sample = WidgetDay(date: "", questionId: "", text: "What did you almost say out loud today?")

    func placeholder(in context: Context) -> QuestionEntry { QuestionEntry(date: .now, day: nil) }

    func getSnapshot(in context: Context, completion: @escaping (QuestionEntry) -> Void) {
        let day = context.isPreview ? Self.sample : Self.day(at: .now, in: (try? WidgetStore.days()) ?? [])
        completion(QuestionEntry(date: .now, day: day))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<QuestionEntry>) -> Void) {
        let now = Date.now
        let days = try? WidgetStore.days()
        let calendar = Calendar(identifier: .gregorian)
        let midnights = [1, 2].compactMap { calendar.date(byAdding: .day, value: $0, to: calendar.startOfDay(for: now)) }
        let entries = ([now] + midnights).map { QuestionEntry(date: $0, day: Self.day(at: $0, in: days ?? [])) }
        completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(days == nil ? 15 * 60 : 4 * 3600))))
    }

    private static func day(at moment: Date, in days: [WidgetDay]) -> WidgetDay? {
        let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: moment)
        let date = String(format: "%04d-%02d-%02d", parts.year!, parts.month!, parts.day!)
        return days.first { $0.date == date }
    }
}

struct QuestionView: View {
    @Environment(\.redactionReasons) private var redaction
    @Environment(\.widgetFamily) private var family
    let day: WidgetDay?

    var body: some View {
        words
            .font(family == .systemMedium ? .system(.title3, design: .serif) : .system(.footnote, design: .serif))
            .minimumScaleFactor(0.75)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .containerBackground(.background, for: .widget)
            .widgetURL(link)
    }

    @ViewBuilder private var words: some View {
        if day == nil {
            Text("Write a few lines today.")
        } else if let text = day?.text, !redaction.contains(.privacy) {
            Text(text).privacySensitive()
        } else {
            Text("Your question for today is ready.")
        }
    }

    private var link: URL? {
        var parts = URLComponents()
        parts.scheme = "insightplus"
        parts.host = day == nil ? "today" : "write"
        if let day { parts.queryItems = [URLQueryItem(name: "question", value: day.questionId)] }
        return parts.url
    }
}

@main
struct DailyQuestionWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetStore.kind, provider: QuestionProvider()) { QuestionView(day: $0.day) }
            .configurationDisplayName("Question of the day")
            .description("Today's question, drawn from your journal.")
            .supportedFamilies([.systemMedium, .accessoryRectangular])
    }
}
```

Colors and type here are a start. The design can change without touching the rest. The app's Lora font is a web font, so the widget uses the system serif.

### Property lists

Both `.entitlements` files hold the same dictionary:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array><string>group.com.insight.journal</string></array>
</dict>
</plist>
```

The dictionary of `InsightWidget/Info.plist`:

```xml
<key>CFBundleDevelopmentRegion</key><string>en</string>
<key>CFBundleDisplayName</key><string>insight</string>
<key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
<key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
<key>CFBundleName</key><string>$(PRODUCT_NAME)</string>
<key>CFBundlePackageType</key><string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
<key>CFBundleShortVersionString</key><string>$(MARKETING_VERSION)</string>
<key>CFBundleVersion</key><string>$(CURRENT_PROJECT_VERSION)</string>
<key>NSExtension</key>
<dict><key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string></dict>
```

Add to `App/Info.plist`:

```xml
<key>CFBundleURLTypes</key>
<array><dict>
  <key>CFBundleURLName</key><string>com.insight.journal</string>
  <key>CFBundleTypeRole</key><string>Editor</string>
  <key>CFBundleURLSchemes</key><array><string>insightplus</string></array>
</dict></array>
```

### `project.pbxproj`

Add these objects. Each goes inside `objects = { … }`, in the section named after its `isa`. Make the sections that do not exist yet.

```text
/* PBXBuildFile */
A1D5B0020000000000000011 /* InsightWidget.swift in Sources */ = {isa = PBXBuildFile; fileRef = A1D5B0020000000000000001 /* InsightWidget.swift */; };
A1D5B0020000000000000012 /* WidgetStore.swift in Sources */ = {isa = PBXBuildFile; fileRef = A1D5B0020000000000000002 /* WidgetStore.swift */; };
A1D5B0020000000000000013 /* WidgetStore.swift in Sources */ = {isa = PBXBuildFile; fileRef = A1D5B0020000000000000002 /* WidgetStore.swift */; };
A1D5B0020000000000000014 /* InsightWidget.appex in Embed Foundation Extensions */ = {isa = PBXBuildFile; fileRef = A1D5B0020000000000000005 /* InsightWidget.appex */; settings = {ATTRIBUTES = (RemoveHeadersOnCopy, ); }; };

/* PBXFileReference */
A1D5B0020000000000000001 /* InsightWidget.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = InsightWidget.swift; sourceTree = "<group>"; };
A1D5B0020000000000000002 /* WidgetStore.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = WidgetStore.swift; sourceTree = "<group>"; };
A1D5B0020000000000000003 /* Info.plist */ = {isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; };
A1D5B0020000000000000004 /* InsightWidget.entitlements */ = {isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = InsightWidget.entitlements; sourceTree = "<group>"; };
A1D5B0020000000000000005 /* InsightWidget.appex */ = {isa = PBXFileReference; explicitFileType = "wrapper.app-extension"; includeInIndex = 0; path = InsightWidget.appex; sourceTree = BUILT_PRODUCTS_DIR; };
A1D5B0020000000000000006 /* App.entitlements */ = {isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = App.entitlements; sourceTree = "<group>"; };

/* PBXGroup */
A1D5B0020000000000000020 /* InsightWidget */ = {isa = PBXGroup; children = (A1D5B0020000000000000001, A1D5B0020000000000000002, A1D5B0020000000000000003, A1D5B0020000000000000004, ); path = InsightWidget; sourceTree = "<group>"; };

/* PBXSourcesBuildPhase */
A1D5B0020000000000000030 /* Sources */ = {isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (A1D5B0020000000000000011, A1D5B0020000000000000012, ); runOnlyForDeploymentPostprocessing = 0; };

/* PBXFrameworksBuildPhase */
A1D5B0020000000000000031 /* Frameworks */ = {isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; };

/* PBXResourcesBuildPhase */
A1D5B0020000000000000032 /* Resources */ = {isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; };

/* PBXCopyFilesBuildPhase */
A1D5B0020000000000000033 /* Embed Foundation Extensions */ = {isa = PBXCopyFilesBuildPhase; buildActionMask = 2147483647; dstPath = ""; dstSubfolderSpec = 13; files = (A1D5B0020000000000000014, ); name = "Embed Foundation Extensions"; runOnlyForDeploymentPostprocessing = 0; };

/* PBXNativeTarget */
A1D5B0020000000000000040 /* InsightWidget */ = {isa = PBXNativeTarget; buildConfigurationList = A1D5B0020000000000000052; buildPhases = (A1D5B0020000000000000030, A1D5B0020000000000000031, A1D5B0020000000000000032, ); buildRules = (); dependencies = (); name = InsightWidget; productName = InsightWidget; productReference = A1D5B0020000000000000005; productType = "com.apple.product-type.app-extension"; };

/* PBXContainerItemProxy */
A1D5B0020000000000000041 /* PBXContainerItemProxy */ = {isa = PBXContainerItemProxy; containerPortal = 504EC2FC1FED79650016851F; proxyType = 1; remoteGlobalIDString = A1D5B0020000000000000040; remoteInfo = InsightWidget; };

/* PBXTargetDependency */
A1D5B0020000000000000042 /* PBXTargetDependency */ = {isa = PBXTargetDependency; target = A1D5B0020000000000000040; targetProxy = A1D5B0020000000000000041; };

/* XCBuildConfiguration: the same settings twice, once named Debug and once Release */
A1D5B0020000000000000050 /* Debug */ = {isa = XCBuildConfiguration; buildSettings = {
	APPLICATION_EXTENSION_API_ONLY = YES;
	CODE_SIGN_ENTITLEMENTS = InsightWidget/InsightWidget.entitlements;
	CODE_SIGN_STYLE = Automatic;
	CURRENT_PROJECT_VERSION = 1;
	INFOPLIST_FILE = InsightWidget/Info.plist;
	IPHONEOS_DEPLOYMENT_TARGET = 17.0;
	LD_RUNPATH_SEARCH_PATHS = ("$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks", );
	MARKETING_VERSION = 2.0;
	PRODUCT_BUNDLE_IDENTIFIER = com.insight.journal.widget;
	PRODUCT_NAME = "$(TARGET_NAME)";
	SKIP_INSTALL = YES;
	SWIFT_VERSION = 5.0;
	TARGETED_DEVICE_FAMILY = 1;
}; name = Debug; };
A1D5B0020000000000000051 /* Release */ = { … as above … name = Release; };

/* XCConfigurationList */
A1D5B0020000000000000052 = {isa = XCConfigurationList; buildConfigurations = (A1D5B0020000000000000050, A1D5B0020000000000000051, ); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; };
```

Then change these existing objects:

| Object | Add |
| --- | --- |
| Main group `504EC2FB1FED79650016851F` | child `A1D5B0020000000000000020` |
| Products group `504EC3051FED79650016851F` | child `A1D5B0020000000000000005` |
| App group `504EC3061FED79650016851F` | child `A1D5B0020000000000000006` |
| App Sources `504EC3001FED79650016851F` | file `A1D5B0020000000000000013` |
| App target `504EC3031FED79650016851F` | build phase `A1D5B0020000000000000033`, last; dependency `A1D5B0020000000000000042` |
| Project `504EC2FC1FED79650016851F` | target `A1D5B0020000000000000040`, after App; `TargetAttributes` entry `A1D5B0020000000000000040 = { CreatedOnToolsVersion = 27.0; ProvisioningStyle = Automatic; };` |
| App settings `504EC3171FED79650016851F` and `504EC3181FED79650016851F` | `CODE_SIGN_ENTITLEMENTS = App/App.entitlements;` |

- **Order:** `project.pbxproj` must keep the project's own `IPHONEOS_DEPLOYMENT_TARGET` as 17.0. Capacitor reads the first one it finds.
- **Versions:** the widget's `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` must always equal the app's.
- **Scheme:** the project has no shared scheme, and Xcode makes one per target. `-scheme App` keeps working and builds the widget, because App depends on it.
- **Never run `cap add ios` again on this project.** It gives every target the app's bundle id. `cap sync` does not.

**CI:** the current build command stays. Add `-derivedDataPath build`, then check that `build/Build/Products/Debug-iphonesimulator/App.app/PlugIns/InsightWidget.appex` exists. CI does not sign, so it cannot test the app group.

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

- Nothing here has been compiled. The Swift and the project changes need the CI build.
- Whether iOS reloads a widget by itself after a time zone change. Apple's page does not list it, so the 4-hour reload stands in.
- How exact the change at midnight is on a real iPhone.
- How long iOS keeps showing an old drawing after a reload is requested.
- The cold start through SwiftUI on a real iPhone. The source says it works.
- Whether the scheme has to be registered for `widgetURL`. Registering it is harmless, so it is registered.
- Whether the bundle id and app group name are free at Apple.

## For Colin to decide

1. Use our own code instead of the approved package.
2. Show the question by default, with a setting to hide it. The other way round is safer for privacy, but the widget would then say nothing personal until the setting is changed.
