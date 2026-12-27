# Insight+

A private journal for iPhone that asks one question a day, drawn from your own words. It also plans your week from a sentence and finds time for things you want to do.

Your writing stays on the iPhone. If you allow AI, a few entries at a time go through a small server to Groq.

## Run it

You need [Node](https://nodejs.org) 24 or later.

```bash
npm ci
npm run dev          # in a browser, at http://localhost:5173
```

For the iPhone, you also need a Mac with macOS 26.6 or later and Xcode 27:

```bash
npm run ios          # builds, then opens Xcode
```

First time on an iPhone? Follow [part A of the release checklist](docs/release-checklist.md#a-run-it-on-your-own-iphone-free).

## Try AI questions

The server is not online yet, so the iPhone app says that questions are not available. Everything else works.

To try AI in a browser, get a free [Groq key](https://console.groq.com/keys). Then:

```bash
cp server/.dev.vars.example server/.dev.vars    # put the key in this file; Git ignores it
npx wrangler d1 migrations apply insight --local --config server/wrangler.jsonc
npm run server:dev                              # keep this running
```

Run `npm run dev` in a second window.

## Test it

```bash
npm run check                      # types, unit and server tests, production build
npx playwright install chromium    # once, before the browser tests
npm run test:e2e                   # the whole app in a phone-sized browser, with a pretend server
```

GitHub runs the same checks on every pull request and compiles the iPhone app. It releases nothing.

## Find things

| Folder | What is in it |
| --- | --- |
| `app/src/screens`, `app/src/ui` | What you see |
| `app/src/core` | Product rules, tested without a phone |
| `app/src/platform` | Database, calendar, sharing, server calls |
| `server` | The Cloudflare server that talks to Groq |
| `shared` | Request and reply shapes used by both sides |
| `ios` | The Xcode project |
| `tests`, `e2e` | Unit tests and browser tests |
| `docs` | [Requirements](docs/PRD.md), [architecture](docs/architecture.md), [build plan](docs/development-roadmap.md), [testing](docs/testing-strategy.md), [release checklist](docs/release-checklist.md) |

After adding or updating a Capacitor plugin, run `npx cap sync ios` and commit the change to `ios/App/CapApp-SPM/Package.swift`.
