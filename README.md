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

- **Screens.** The app opens on *Today*: what the day holds, said in one sentence, a place to type, and the day's tasks. Tasks left from earlier days and tasks without a day are listed under it, so nothing gets lost. A task opens as a sentence (“Dentist tomorrow 4:00 PM reminder: at the due time”): tap a part to change it, and “All settings” opens the full form. A dotted underline marks what the app chose itself because the message didn't say it. *What I did* (the clock at the top) lists every change the assistant made and why, with Undo; the button passes over changes you have since edited by hand. *Tasks* has every task as a list or a board. When the server has no AI model, or the phone is offline, Today shows a plain header and says so; everything else works the same.
- **Sync.** The app writes every change to its own database first and shows it at once. Changes wait in a queue until the server has them. If two phones change the same task, each detail (title, date, stage and so on) keeps its latest change. Sending something twice does no harm.
- **Messages.** Online, the server reads the message; offline, the phone does, with the same code: word patterns, no AI model needed. Besides new tasks they understand what happened to the ones you have, several things at once: “I finished the report, the tap is in progress, and I need to buy bread tomorrow”. A correction changes the task just made (“dentist tomorrow 3pm”, then “no, 4pm”), saying the same thing twice doesn't add it twice, and small talk adds nothing. When it isn't clear which task is meant, the app asks. “Undo” takes back the last message, up to five in a row.
- **What it suggests.** What you say is done at once, and “Undo” takes it back. What the assistant *suggests* waits for a yes: a card on Today lists each change as a line you can tap to leave out, and nothing happens before “Use this plan” (or a typed “yes”). There are two such suggestions. *A plan for the day*: say “plan my day”, or, with a model on the server, get one in the morning when today holds several things without a time; it only gives times to today's open tasks and never touches a time you set yourself. Turn it down twice in a row and it stops coming by itself. *A sick day*: say “I'm sick today” and what can wait is offered for tomorrow; what has a time you set stays. With a model, a task where someone is expecting you gets *a message you can send* instead: it is kept with the task, where you can change it, copy it or pass it to another app. The app itself never sends anything. `core/src/message.js`, `core/src/actions.js`.
- **What it notices.** Only from a person's own tasks, and at most one of each at a time: something done three times at a steady rhythm is offered as a repeat, and a task that starts with “waiting for…” is asked about when its day comes. “Not now” ends an offer for good. `core/src/notice.js`.
- **Languages.** `core/src/packs` holds the words and phrases (`status.js`: how people say that something is done, started, waiting…), `core/src/i18n` the texts of the app, `core/test/report-cases.js` and `language-cases.js` the sentences every language must understand.
- **Reminders** are set on the phone itself, so they ring without a connection. Phones allow a limited number, so the next 60 are set, and renewed whenever the app is opened.
- **Safety.** Codes last 10 minutes and allow 5 tries. Codes and sessions are stored only as fingerprints. On the phone, the session is in the system's secure storage. No analytics, tracking or advertising.

## The AI model (optional)

The server can use a model for the messages its own rules don't understand, for a plan of the day, for a sick day, and to write a message you can send. People using the app don't set anything up and never see a key: it is a setting of the server, in `server/.env`.

| `AI_PROVIDER` | Also set | Notes |
| --- | --- | --- |
| `anthropic` | `AI_API_KEY` | Claude. `AI_MODEL` is optional (`claude-opus-5-6` if not set, which needs an API account with 30-day data retention). |
| `openai` | `AI_API_KEY`, `AI_MODEL` | OpenAI's API. |
| `local` | `AI_BASE_URL`, `AI_MODEL` | A model on your own machine, or any server that speaks OpenAI's chat completions protocol (Ollama, LM Studio, llama.cpp, vLLM…). For Ollama: `AI_BASE_URL=http://localhost:11434/v1`. |
| not set, or `none` | | Rules only. Nothing is sent anywhere. |

- **What is sent.** In three cases only. *A message the rules didn't understand*: that message, the date and time where the person is, and the titles and dates of their open tasks (plus the last few finished ones). *A message about the whole day* (“I'm sick today”, “plan my day”): that message, the date and time, and the titles and times of today's open tasks. *The morning plan*, at most once a day and only when there is something to plan: the date and time and today's open tasks. No name, email or phone number, and no ids: where a written message needs the sender's name, the model writes a placeholder and the server fills it in. With `local` everything stays on your machine. Tell the people who use your server, and say so in your privacy policy.
- **What a model can do.** It answers with actions from a short fixed list (add, done, reopen, move, rename, repeat, delete, write a message, nothing): `core/src/actions.js`. The server checks every action against the person's tasks and carries them out with the same code as everything else, so “undo” works. An answer with anything else in it is thrown away whole.
- **What a model can only suggest.** A plan may hold nothing but times, later today, for open tasks without a time of their own (a time that an earlier plan suggested can be planned again); a sick day nothing but later days for today's tasks, and messages to send. Whatever else is in such an answer is dropped, and what is left is shown as a suggestion that waits for a yes. The same goes for an answer that would delete more than one task.
- **Whose words you read.** Replies are the app's own texts. A model's own words appear in two places only: the one sentence on top of a suggestion (one line, cut to 200 characters), and a message written for you to send, which you read, and can change, before you send it yourself.
- **When it fails** (no answer in `AI_TIMEOUT_MS`, a wrong key, an answer that isn't allowed), the rules' own answer is given. The log gets one word about why, never the message or the key.
- **Limits.** `AI_PER_DAY` is how many questions a day one person can have sent to the model, the morning plan included (300 if not set).
- The key is read from the environment only. It is never stored in the database, sent to the app, logged, or included in an export. `GET /v1/config` tells the app only *whether* there is a model, which changes how the first screen looks.

Not there yet: speech (a new endpoint that turns a recording into text, and a microphone button that puts the text in the message field), tasks from a shared email or a photo, and answering from the lock screen.
