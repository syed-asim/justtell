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
npm run app        # second window: press w for the browser
```

Nothing else has to be set up. The server keeps its data in `server/data`, and the sign-in code appears in the app instead of being sent.

`npm run preview -w @justtell/app` builds `app/dist/preview`, a page that shows the app without any server.

`npm test` runs all tests, `npm run check` the type checks. To run the server's tests on a real PostgreSQL, set `TEST_DATABASE_URL` to an **empty** database: they erase it.

## Test it on a phone

The app needs a build of its own for this: sharing into the app, Google sign-in and reminder buttons that work while the app is closed are not part of the Expo Go app. Expo's build service makes one (a free account is enough for Android; an iPhone build needs an Apple developer account):

```sh
npm install -g eas-cli
cd app
eas login
eas init           # once: links the app to your Expo account and notes it in app.json
```

**With the server on your computer**, nothing has to be online:

1. `eas build --profile development --platform android` (or `ios`), and install what it gives you on the phone.
2. On the computer: `npm run server` and `npm run app`. The phone has to be on the same Wi-Fi.
3. Open the app on the phone and scan the code that `npm run app` shows.

The microphone and everything that needs a model appear once `server/.env` has `SPEECH_PROVIDER` and `AI_PROVIDER` (below); restart the server after changing it.

**With the server online**, the way people will use it:

1. Put the server online (next section).
2. In `app/eas.json`, under `build` → `base` → `env`, set `EXPO_PUBLIC_API_URL` to its `https://` address. A build without it stops and says so. `APP_ID` and the Google client ids go in the same place; `app/.env` is only read on your computer.
3. `eas build --profile preview --platform android` gives a file to install on any Android phone. For iPhones, register the phones first with `eas device:create`, then `--platform ios`.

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
2. In `app/eas.json`, under `build` → `base` → `env`, set `APP_ID` and `EXPO_PUBLIC_API_URL`, your server's HTTPS address. (With Xcode or Android Studio instead of Expo's build service, they go in `app/.env`.)
3. In `app/`, run `eas build --profile production --platform all`, then `eas submit`. Or `npm run ios` / `npm run android` with Xcode or Android Studio.

- Google sign-in needs such a build; it isn't part of Expo Go. For Android, add the build's SHA-1 fingerprint in the Google console.
- Both stores ask for a privacy policy. Deleting the account from inside the app, which both require, is in Settings.
- Android asks people separately for permission to ring at an exact time. Without it a reminder can be a few minutes late.
- The app asks for the microphone when someone first taps it, and for the camera when someone first takes a photo of a note. The words the phone shows are in `app/app.config.ts`; both stores want to know why you ask. Choosing a photo needs no permission.
- “Share → JustTell” from other apps is a share extension on iPhones. It needs an app group (`group.` followed by your `APP_ID`); EAS Build sets that up by itself, with Xcode you add the App Groups capability to both targets.

## How it works

- **Screens.** The app opens on *Today*: what the day holds, said in one sentence, a place to type, and the day's tasks. Tasks left from earlier days and tasks without a day are listed under it, so nothing gets lost. A task opens as a sentence (“Dentist tomorrow 4:00 PM reminder: at the due time”): tap a part to change it, and “All settings” opens the full form. A dotted underline marks what the app chose itself because the message didn't say it. *What I did* (the clock at the top) lists every change the assistant made and why, with Undo; the button passes over changes you have since edited by hand. *Tasks* has every task as a list or a board. When the server has no AI model, or the phone is offline, Today shows a plain header and says so; everything else works the same.
- **Sync.** The app writes every change to its own database first and shows it at once. Changes wait in a queue until the server has them. If two phones change the same task, each detail (title, date, stage and so on) keeps its latest change. Sending something twice does no harm.
- **Messages.** Online, the server reads the message; offline, the phone does, with the same code: word patterns, no AI model needed. Besides new tasks they understand what happened to the ones you have, several things at once: “I finished the report, the tap is in progress, and I need to buy bread tomorrow”. A correction changes the task just made (“dentist tomorrow 3pm”, then “no, 4pm”), saying the same thing twice doesn't add it twice, and small talk adds nothing. When it isn't clear which task is meant, the app asks. “Undo” takes back the last message, up to five in a row.
- **What it suggests.** What you say is done at once, and “Undo” takes it back. What the assistant *suggests* waits for a yes: a card on Today lists each change as a line you can tap to leave out, and nothing happens before “Use this plan” (or a typed “yes”). There are three such suggestions. *A plan for the day*: say “plan my day”, or, with a model on the server, get one in the morning when today holds several things without a time; it only gives times to today's open tasks and never touches a time you set yourself. Turn it down twice in a row and it stops coming by itself. *A sick day*: say “I'm sick today” and what can wait is offered for tomorrow; what has a time you set stays. With a model, a task where someone is expecting you gets *a message you can send* instead: it is kept with the task, where you can change it, copy it or pass it to another app. The app itself never sends anything. *Tasks found in a text or a photo*: see below. `core/src/message.js`, `core/src/actions.js`.
- **Talking.** When the server has a speech service, the message box shows a microphone while nothing is typed. It opens a screen that listens for up to a minute; “That's all” sends the recording to the server, the words come back, and they are sent like a typed message, so the answer, “You said…” and Undo work the same. The recording is removed from the phone, the server keeps and logs nothing of it, and a recording that holds only silence is not sent at all. The words appear when you finish, not while you speak. `app/src/features/listen.tsx`, `server/src/speech.ts`.
- **From a text or a photo.** With a model on the server, “+” next to the message box takes a photo of a note or a letter, a photo you choose, or a text you paste; on a phone, “Share → JustTell” from another app does the same with a text or a picture. The model reads it once and what it finds is listed on Today, each task with the words it came from; a dotted underline marks a date or time the text didn't say, and what couldn't be read for certain is asked as a question. Nothing is added before “Add 3 tasks”. A photo is made smaller on the phone first. A shared link is offered as one task as it is: the page behind it is never fetched. Without a model, a short shared line is simply told to the assistant, a longer text is offered as one task named after its first line, and photos can't be read. `core/src/client.js` (`read`), `server/src/assistant.ts`.
- **What it notices.** Only from a person's own tasks, and at most one of each at a time: something done three times at a steady rhythm is offered as a repeat, and a task that starts with “waiting for…” is asked about when its day comes. “Not now” ends an offer for good. `core/src/notice.js`.
- **Languages.** `core/src/packs` holds the words and phrases (`status.js`: how people say that something is done, started, waiting…), `core/src/i18n` the texts of the app, `core/test/report-cases.js` and `language-cases.js` the sentences every language must understand.
- **Reminders** are set on the phone itself, so they ring without a connection. Phones allow a limited number, so the next 60 are set, and renewed whenever the app is opened. A reminder has “Done”, “Snooze” and “Answer”: what you type there (“moved to Friday”, “they never picked up”) is told to the assistant as being about that task, also from the lock screen. On Android all three are carried out without opening the app, also when it is closed, and what the assistant made of a typed answer comes back as a quiet notification (`app/src/reminders/background.native.ts`). On an iPhone they open the app: it would only do them in place while the app is still in memory, and drop the tap otherwise.
- **The morning message.** With a model on the server, a day that holds several things without a time starts with one notification, half an hour before the reminders (8:00 at the latest): how many things, what comes first, and the offer to plan the day (a button on iPhones; on Android a tap on the message opens the app, which offers the plan). It is prepared on the phone when the app was last opened, without any push service, so it says what the app knew then; a phone on which the app hasn't been opened since the last one gets none. Settings has a switch for it, and turning the plan down twice in a row stops it too. `core/src/notice.js` (`morningMessage`), `app/src/reminders`.
- **Safety.** Codes last 10 minutes and allow 5 tries. Codes and sessions are stored only as fingerprints. On the phone, the session is in the system's secure storage. No analytics, tracking or advertising.

## The AI model (optional)

The server can use a model for the messages its own rules don't understand, for a plan of the day, for a sick day, to write a message you can send, and to find the things to do in a text or a photo. People using the app don't set anything up and never see a key: it is a setting of the server, in `server/.env`.

| `AI_PROVIDER` | Also set | Notes |
| --- | --- | --- |
| `anthropic` | `AI_API_KEY` | Claude. `AI_MODEL` is optional (`claude-opus-5-6` if not set, which needs an API account with 30-day data retention). |
| `openai` | `AI_API_KEY`, `AI_MODEL` | OpenAI's API. |
| `local` | `AI_BASE_URL`, `AI_MODEL` | A model on your own machine, or any server that speaks OpenAI's chat completions protocol (Ollama, LM Studio, llama.cpp, vLLM…). For Ollama: `AI_BASE_URL=http://localhost:11434/v1`. |
| not set, or `none` | | Rules only. Nothing is sent anywhere. |

- **What is sent.** In four cases only. *A message the rules didn't understand*: that message, the date and time where the person is, and the titles and dates of their open tasks (plus the last few finished ones). *A message about the whole day* (“I'm sick today”, “plan my day”): that message, the date and time, and the titles and times of today's open tasks. *The morning plan*, at most once a day and only when there is something to plan: the date and time and today's open tasks. *A text or a photo someone shares or pastes*: that text (up to 6,000 characters) or that photo, and the date and time; the person's tasks are not sent along, and neither the text nor the photo is stored on the server. *An answer to a reminder* is a message like any other, with a mark on the task it is about. No name, email or phone number, and no ids: where a written message needs the sender's name, the model writes a placeholder and the server fills it in. With `local` everything stays on your machine. Tell the people who use your server, and say so in your privacy policy.
- **What a model can do.** It answers with actions from a short fixed list (add, done, reopen, move, rename, repeat, delete, write a message, nothing): `core/src/actions.js`. The server checks every action against the person's tasks and carries them out with the same code as everything else, so “undo” works. An answer with anything else in it is thrown away whole.
- **What a model can only suggest.** A plan may hold nothing but times, later today, for open tasks without a time of their own (a time that an earlier plan suggested can be planned again); a sick day nothing but later days for today's tasks, and messages to send. Whatever else is in such an answer is dropped, and what is left is shown as a suggestion that waits for a yes. The same goes for an answer that would delete more than one task.
- **Whose words you read.** Replies are the app's own texts. A model's own words appear in two places only: the one sentence on top of a suggestion (one line, cut to 200 characters), and a message written for you to send, which you read, and can change, before you send it yourself.
- **When it fails** (no answer in `AI_TIMEOUT_MS`, a wrong key, an answer that isn't allowed), the rules' own answer is given. The log gets one word about why, never the message or the key.
- **Photos.** `AI_VISION` says whether the model can look at a picture: on by default for `anthropic` and `openai`, off for `local` unless you set it to `true`. Without it the app offers only “Paste a text”.
- **Limits.** `AI_PER_DAY` is how many questions a day one person can have sent to the model, the morning plan and every text or photo included (300 if not set).
- The key is read from the environment only. It is never stored in the database, sent to the app, logged, or included in an export. `GET /v1/config` tells the app only *whether* there is a model, whether it reads photos and whether there is a speech service, which changes what the first screen offers.

## Speech to text (optional)

Lets people talk to the app. It is a setting of the server too, separate from the model: you can have either without the other.

| `SPEECH_PROVIDER` | Also set | Notes |
| --- | --- | --- |
| `openai` | `SPEECH_MODEL`, `SPEECH_API_KEY` | OpenAI's transcription API, e.g. `SPEECH_MODEL=whisper-1`. Without `SPEECH_API_KEY`, `AI_API_KEY` is used when `AI_PROVIDER` is `openai` as well. |
| `local` | `SPEECH_BASE_URL`, `SPEECH_MODEL` | Your own speech server: anything that answers `/audio/transcriptions` the way OpenAI's does (faster-whisper-server, whisper.cpp, LocalAI…), e.g. `SPEECH_BASE_URL=http://localhost:8000/v1`. |
| not set, or `none` | | The app shows no microphone. |

- **What is sent.** The recording (a minute at most, about half a megabyte from a phone) and, unless the app is in English, the app's language as a hint. Nothing else: no name, no tasks. With `local` it stays on your machine.
- **What is kept.** Nothing. The server passes the recording on, returns the words and forgets both; it logs one word about a failure, never the recording or the words. The phone deletes its copy as soon as it is sent.
- **Limits.** `SPEECH_PER_DAY` recordings a day for one person (100 if not set); `SPEECH_TIMEOUT_MS` is how long to wait (30 seconds).
- Speech models tend to make words up when they hear nothing, so the app measures the recording and doesn't send silence.

Not there yet: seeing the words while you speak (that needs a streaming speech service), a morning message on a phone where the app wasn't opened the day before (that needs a push service), reminder buttons that work without opening the app on iPhones, and widgets.
