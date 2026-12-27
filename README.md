# Insight+

A private journal for iPhone that asks one question a day, drawn from your own words.

Plans and decisions are in [docs](docs): [requirements](docs/PRD.md), [architecture](docs/architecture.md), [build plan](docs/development-roadmap.md).

## Run it

You need Node 24 or later. For the iPhone, you also need a Mac with Xcode 27.

```bash
npm ci
npm run dev          # in a browser, at http://localhost:5173
npm run ios          # builds, then opens Xcode
```

In Xcode, choose your Apple account under **App > Signing & Capabilities > Team**, plug in the iPhone, and press Run.

## Daily questions

The iPhone app has no server address yet, so it says that questions are not available. Everything else works.

To try real questions in a browser, get a free [Groq key](https://console.groq.com/keys). Copy `server/.dev.vars.example` to `server/.dev.vars` and put the key there. Git ignores that file. Then:

```bash
npx wrangler d1 migrations apply insight --local --config server/wrangler.jsonc
npm run server:dev   # keep this running, and start `npm run dev` in a second window
```

## Check it

```bash
npm run check        # types, unit and server tests, production build
npm run test:e2e     # the whole app in a phone-sized browser, with a pretend server
```
