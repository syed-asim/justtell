# A memory of the person: design for review

Status: built on 28 December 2026, with the choices recommended at the end of this page
and one addition from the owner: it is on by default, and a switch in Settings turns it
off. Where this page and the code differ, the code is right; the differences are listed
under "What was built" below.

## Why

JustTell's assistant now knows three things with every message: the moment, the person's
tasks, and the last few things said. It knows nothing about the person. So when something
is left open ("remind me in the morning", "sometime this weekend"), it falls back on
defaults that suit one kind of life: morning is 9:00, the weekend is Saturday and Sunday.

A nurse on nights, a family whose weekend is Friday and Saturday, a student who studies
after midnight: each gets answers that are slightly wrong, every day. They can correct
each one, but an assistant that has to be told the same thing every time is not one.

The aim: the same sentence gives each person the answer that fits their life, without
anyone filling in a settings page.

## What it would hold

Two kinds of knowledge, kept apart because they come from different places.

**1. What the person says about themselves.** Short facts in their own words, at most 20:

- "I work nights, Sunday to Thursday."
- "My weekend is Friday and Saturday."
- "The school run is at 7:30."
- "Don't remind me of anything before 10."

**2. What their own tasks show.** Worked out by ordinary code, with no AI and no cost:

- the hours their tasks usually fall in (their "day": say 14:00 to 03:00);
- how long before a task they usually want its reminder;
- which days they usually keep free.

## How it is learned

- **Facts:** the assistant gets one new action, "remember", and its opposite, "forget". It
  uses "remember" only when the person states something lasting about themselves, never
  from a single task and never by guessing. Each time, its reply says so ("I'll remember
  that you work nights"), and "undo" takes it back like anything else.
- **Patterns:** recalculated from the person's tasks whenever they change. Nothing to learn,
  nothing to confirm; a pattern is only used once there are enough tasks behind it (say 15).

## How it is used

With each message the assistant is sent a short block: the facts, and the patterns in one
line each. Its instructions already say "choose what fits this person"; this gives it
something to go on. Where a fact and a pattern disagree, the fact wins: the person said it.

## What the person sees and controls

A page in Settings, "What JustTell knows about me":

- every fact, with the date it was learned, and a delete button on each;
- the patterns, shown as plain sentences ("Your tasks are mostly between 2 pm and 3 am");
- one switch to turn the whole thing off, which also deletes the facts.

Facts are part of the data export, and go when the account is deleted. They sync between
the person's phones the way settings do.

## What it costs

- **AI cost:** about 150 more words of input per message. At today's prices that adds
  roughly 0.02 dollars per 1,000 messages to the current 0.14 (about 14% more). No extra
  calls to the model.
- **Speed:** no measurable change.
- **Building it:** four parts, each small to medium: storing and syncing the facts; the two
  new actions and the block sent to the model; the Settings page; checks and tests.

One rule from the cost work applies here: the block must travel with the person's message,
never inside the fixed instructions. Those are billed at a tenth of the price only while
they are identical for everybody.

## Risks, and what answers each

| Risk | Answer |
| --- | --- |
| A fact is wrong, or stops being true | The list is visible; "forget that I work nights" works by voice; each fact shows its date |
| The assistant remembers something sensitive | It may only keep routines and preferences about time, place and reminders. Health, beliefs, money and other people are not kept, even when said |
| More personal data goes to the AI provider | Said plainly the first time a fact is learned, and in the privacy policy; a server with a local model keeps everything at home |
| It "learns" from one odd day | Facts only from what the person says about themselves; patterns only from many tasks |
| It behaves differently and nobody knows why | When a fact changed an answer, the reply says so ("at 2 pm, since you work nights") |

## How I would check it

The broad check (`npm run eval -w @justtell/server`) gets a new group: the same message
said by people with different memories, where the right answer differs. "Remind me in the
morning" must give 9:00 for one person and 15:00 for the night worker. "This weekend" must
be Friday for one family and Saturday for another. A change that helps one and breaks the
other shows up there.

## What was built

- **On by default**, with a switch on the page Settings › "What JustTell knows about me".
  Switching it off asks first when something is kept, and then deletes it.
- **Routines and preferences only.** The model is told to keep nothing about health,
  beliefs, money or other people. This is an instruction to the model, checked in the broad
  check, not a filter in code: a determined person could still get such a sentence kept,
  and can delete it on the page.
- **Patterns are shown**, as sentences on the same page. Two of the three in this design
  were built: the hours a person's tasks fall between, and how early they like reminders.
  "Which days they keep free" was left out: from tasks alone it is too easy to get wrong,
  and the person can simply say it ("my weekend is Friday and Saturday").
- **20 facts at most**, each up to 160 characters.
- **The first-time notice** is a line under the reply: "You can see and delete what I
  remember in Settings."
- **Not built:** the reply does not yet say on its own every time a fact changed an answer;
  the model is asked to, and usually does.

Where it lives: `core/src/memory.js` (facts and patterns), `core/src/actions.js` (the two
actions), `server/src/ai/prompt.ts` (what the model is told), `app/src/app/memory.tsx`
(the page).

## The decisions, as they were put

1. **On by default, or asked first?** I recommend on, with a clear notice the first time
   something is remembered. Asking first is safer for privacy and means most people never
   switch it on.
2. **What may be remembered?** I recommend routines and preferences only (see the risks
   table). Wider is more helpful and more sensitive.
3. **Should patterns be shown, or only used?** I recommend shown: it explains the
   assistant's choices and builds trust.
4. **How many facts?** I recommend 20. More costs a little with every message.
