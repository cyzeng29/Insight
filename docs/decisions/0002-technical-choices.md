# 0002: Technical choices

**Status:** approved by Colin at Gate B on December 26, 2026.
**Versions checked:** December 27, 2026, on the npm registry

| Choice | Proposal | Why | Rejected |
| --- | --- | --- | --- |
| App shell | Keep Capacitor and move from 8 to 9 | Version 8 [stops getting fixes on May 30, 2027](https://capacitorjs.com/docs/next/main/reference/support-policy). The iOS project is almost untouched, so moving now is cheap | Staying on 8: the same move later, with more to break. Swift rewrite: discards working code |
| App code | React with TypeScript, bundled by Vite | Keeps the current React code and removes code loaded from the internet | In-browser Babel: blank app when offline |
| Storage | SQLite on the device (`@capacitor-community/sqlite` 9) | Capacitor advises against web storage for data that must last | Web storage; a cloud database, which would need accounts |
| Calendar | `@capacitor/calendar` 2 | Official plugin for Capacitor 9 | Direct Google sign-in: needs Google's review |
| Widget | A small SwiftUI widget, fed by our own `DevicePlugin.swift` ([0004](0004-widget.md)) | Widgets must be native, and this one only shows text | A larger widget toolkit |
| Server | One Cloudflare Worker with a D1 database | [Free plan](https://developers.cloudflare.com/workers/platform/pricing/) allows 100,000 requests a day | An always-on server: more cost and upkeep |
| AI model | Groq `openai/gpt-oss-20b` | Already in use, and supports [strict structured replies](https://console.groq.com/docs/structured-outputs.md) | Larger models: more cost before a need is shown |
| Minimum iOS | iOS 17 | One calendar permission model, and lock-screen widgets work | iOS 15, today's setting: more cases to test |

## Consequences

- The model name lives in server settings, so it can change without an app update.
- [Capacitor 9 needs](https://capacitorjs.com/docs/updating/9-0) Xcode 27, which runs only on Macs with Apple silicon. App Store uploads [need the iOS 27 tools from April 2027](https://developer.apple.com/app-store/submissions/) anyway.
- The move changes how the iOS app starts, so it is done first and checked on an iPhone before other work builds on it.
- The community plugin for storage is the least certain part. It sits behind one small module so it can be replaced.
