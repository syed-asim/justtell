# JustTell: phone app and server

Write what you need to do, in your own words and language, and it becomes a task with a date, a reminder and a repeat. Works without a connection and catches up when there is one.

| Folder | What it is |
| --- | --- |
| `app/` | The app for iPhone and Android (Expo, React Native). Also runs in a browser for development. |
| `server/` | Accounts, storage, sync and messages (Node 22, Fastify, PostgreSQL). |
| `core/` | What both share: tasks, repeats, dates, the 12 languages, and how changes from several phones are merged. |

## Try it on your computer

You need Node 22.18 or newer.

```sh
npm install
npm run server     # first window
npm run app        # second window: press w for the browser, or scan the code with Expo Go
```

Nothing else has to be set up. The server keeps its data in `server/data`, and the sign-in code appears in the app instead of being sent. A phone has to be on the same Wi-Fi as the computer.

`npm run preview -w @justtell/app` builds `app/dist/preview`, a page that shows the app without any server.

`npm test` runs all tests, `npm run check` the type checks. To run the server's tests on a real PostgreSQL, set `TEST_DATABASE_URL` to an **empty** database: they erase it.

## Put the server online

1. Copy `server/.env.example` to `server/.env` and fill it in. Required: `NODE_ENV=production`, `APP_SECRET`, and at least one way to sign in.
2. Run `POSTGRES_PASSWORD=... docker compose up -d --build`, or run the Docker image anywhere and set `DATABASE_URL`.
3. Put HTTPS in front of port 4000 (Caddy, nginx or your host's own) and set `TRUST_PROXY=1`. Phones refuse plain HTTP.
4. Back up the database.

The server says at start what is missing, and creates its tables itself.

| Way to sign in | What you need |
| --- | --- |
| Email | An email provider: `SMTP_URL`, `MAIL_FROM` |
| Phone | A Twilio account: `TWILIO_*`. Every message costs money, so set `PHONE_COUNTRIES` and `SMS_PER_DAY`. |
| Google | Client ids from console.cloud.google.com for web, iOS and Android: `GOOGLE_CLIENT_IDS` here, and the web and iOS ones in `app/.env` |

## Put the app in the stores

1. Choose your own `APP_ID` before the first release. It can never change afterwards.
2. In `app/.env` set `EXPO_PUBLIC_API_URL` to your server's HTTPS address.
3. In `app/`, run `npx eas-cli build --platform all` (needs a free Expo account), or `npm run ios` / `npm run android` with Xcode or Android Studio.

- Google sign-in needs such a build; it isn't part of Expo Go. For Android, add the build's SHA-1 fingerprint in the Google console.
- Both stores ask for a privacy policy. Deleting the account from inside the app, which both require, is in Settings.
- Android asks people separately for permission to ring at an exact time. Without it a reminder can be a few minutes late.

## How it works

- **Sync.** The app writes every change to its own database first and shows it at once. Changes wait in a queue until the server has them. If two phones change the same task, each detail (title, date, stage and so on) keeps its latest change. Sending something twice does no harm.
- **Messages.** Online, the server reads the message; offline, the phone does, with the same code. Both use word patterns, not an AI model. Besides new tasks they understand what happened to the ones you have, several things at once: “I finished the report, the tap is in progress, and I need to buy bread tomorrow”. When it isn't clear which task is meant, the app asks. “Undo” takes back the last message, up to five in a row.
- **Languages.** `core/src/packs` holds the words and phrases (`status.js`: how people say that something is done, started, waiting…), `core/src/i18n` the texts of the app, `core/test/report-cases.js` and `language-cases.js` the sentences every language must understand.
- **Reminders** are set on the phone itself, so they ring without a connection. Phones allow a limited number, so the next 60 are set, and renewed whenever the app is opened.
- **Safety.** Codes last 10 minutes and allow 5 tries. Codes and sessions are stored only as fingerprints. On the phone, the session is in the system's secure storage. No analytics, tracking or advertising.

## Adding a hosted model later

- **Understanding messages:** `server/src/assistant.ts`. The model works out what a message means; the existing code carries it out, and stays as the fallback.
- **Speech:** a new server endpoint that turns a recording into text, and a microphone button that puts the text in the message field.
