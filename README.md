# Life Hub

A personal daily planner. Phase 1 covers **Today + Goals**. It installs as a home-screen app on iPhone and iPad (PWA) and runs on desktop too.

Stack: Next.js 16 (App Router) + TypeScript + Tailwind v4 · Supabase (Postgres, Auth, RLS, Realtime) · Claude (`claude-sonnet-5-5`) for brain-dump parsing · Vercel.

![iPad](docs/screenshots/ipad-today-light.png)

## What's in Phase 1

- **Brain dump → review tray.** A plain `<textarea>`, so iPad Scribble and iOS dictation work in it. "Organize" posts to `/api/parse`, which sends Claude the text, today's date (America/Chicago), today's open tasks (to avoid duplicates), and today's calendar events. The returned tasks are validated with zod and shown as chips: tap the area chip to change it, tap the time to edit it, tap the day to toggle today/tomorrow. Then "Add all".
- **Today.** Top 3 at the top; finishing the last pick gets a small celebration, once a day. A 6am–10pm timeline: events show as grey blocks, timed tasks as area-colored blocks. Drag a block to move it, or tap an empty slot to schedule a task there. The timeline opens as a compact window scrolled to the next hour or so; **Whole day** shows everything (remembered per device). Below that, an unscheduled list grouped by area: tap the circle to complete, or long-press for the full editor. Swipe right to finish a task, swipe left a little for Tomorrow/Delete, or all the way to move it to tomorrow. Finishing or moving a task shows an **Undo** for 5 seconds.
- **Rollover.** The first time the app opens on a new Chicago day, unfinished tasks from earlier days move to today with `rollover_count + 1`. Tasks at 3 or more get a "keeps slipping" flag and a one-tap **Someday** button. A Vercel cron runs the same rollover after midnight as a backstop.
- **Shutdown.** Four quick steps: check off what's done, send each unfinished task to tomorrow, someday, or drop, do the goals check-in, and write one line. This sets `shutdown_done`.
- **Goals (private).** Shows a big day count since the last slip, a one-tap "Kept it today?", and an "I'm having a craving" button that opens your why, your swaps, and a 10-minute timer. A slip just resets the count and shows your why and your swaps. Also shows "saved so far" (days kept × money per day) and the help lines. Goals data never goes to Claude or anyone else, and it isn't stored in the offline cache.
- **Dashboard.** iPad landscape uses two columns (Top 3 + timeline on the left; dump, list, and tiles on the right); phones get a single column. Tiles: Goals, This week (done per day split Work vs everything else, plus a planning streak), and Keeps slipping. **Focus mode** shows only a clock and the Now and Next blocks, and keeps the screen awake.
- **Sync, offline, theme.** Supabase Realtime keeps every device in sync; in testing, a phone→iPad update took about 0.9 s. The last snapshot paints immediately on open, before the network answers. The service worker lets the installed app open offline. Dark mode follows the system, or you can set it in Settings.

**Someday** is stored as `plan_date = null`; those tasks live on the **Week** page with a "→ Today" button.

## Lists, more people, and notifications

- **More than one person.** Each account is fully private (row-level security). Settings → *You* sets your name, which screen the app opens to (Lists or Today planner), and "About you" notes the brain dump uses. Goals and Lists are never sent to Claude.
- **Lists** (`/lists`): color-coded sections of simple checklist items, Apple Notes style. Tap an item to cross it out; it fades away (Undo for 5 s, "Show done this week" to restore). *Paste from Notes* turns a copied note into sections (plain lines = headings, bulleted lines = items); pasting again adds only new items. There's also a one-tap weekly template. **Add to planner** sends picked items to Today/Week (or Someday) as linked tasks; checking one off in either place checks it off in both.
- **Notifications** (web push): reminders on any list item (tap ⋯), plus an optional morning summary. On iPhone/iPad it works only from the Home Screen app (iOS 16.4+): Settings → Notifications → *Turn on*. Each person controls item reminders on/off, the morning summary time, a weekly planning nudge, quiet hours (reminders wait until they end), and a daily limit of 1–4. `/api/cron/notify` runs every 5 minutes on Vercel.

- **Siri & Shortcuts quick-add** (Settings → Siri & Shortcuts): a personal token plus a Shortcut that POSTs to `/api/capture`. Lists people get items added to the right list ("eggs and milk to groceries"); planner people get a "From Siri" inbox on Today that feeds the brain dump (Claude only runs when they tap Organize).
- **Weather** (Settings → Weather): Open-Meteo forecast on Today and Lists with freeze, nice-window and rain heads-ups. Only a rounded location is sent.
- **Repeating items** (tap ⋯ → Repeat): checked-off items come back after a day, week, 2 weeks or month. **App badge**: the Home Screen icon shows how many things are open on today's planner.
- **Apple Notes export** (Lists → Apple Notes): share the open lists or a blank template to Notes; exports paste back in the same way.

### Phase 2
- **Calendars** (Settings → Calendars): paste a private ICS link: Outlook on the web → Settings → Calendar → Shared calendars → Publish (work), or Google Calendar → Settings → Integrate calendar → Secret address in iCal format (personal). Events show as grey blocks on the timeline and refresh every 15 minutes (`/api/cron/calendars`) and on app open. Links are stored only for their owner and never shown again. If work blocks publishing, **📷 Add meetings** (on the timeline, or Settings → Calendars) reads an Outlook screenshot with Claude; you review the events before they're saved, and re-uploading a day replaces it. **Apple Calendar**: either **+ Apple Calendar (iCloud)**, which takes an iCloud calendar's Public Calendar share link (webcal://, keeps updating on its own), or **📷 Apple Calendar screenshot** for calendars that can't be shared that way (Day or list view; these land on the personal calendar, and re-uploading a day replaces only Apple screenshot events).
- **Reminders** (Settings → Notifications): a heads-up 5–30 minutes before timed tasks / deadlines (moving a task re-arms it), the morning brief ("3 meetings, 5 tasks, Top 3 not set"), and a workday shutdown nudge. Same quiet hours and 4-a-day cap.

### Phase 3
- **Weekly review** (Week → Weekly review, or the Sunday notification): tasks done vs planned, days planned and the streak, Top 3 hit rate, goal days kept and money not spent. Debt, bills and memories fill in once those pages exist. **Write my summary** sends Claude the numbers only (no task titles, goal names or notes) for 3 sentences plus one thing to try. Every week is saved for the trend chart; a week's numbers freeze a day after it ends. **Plan next week** sets 3 priorities that show on Today all that week.
- **Pets** (`/pets`; `/hank` still works): a page for each pet, dog, cat or other, with a switcher across the top and **+ Add pet**. Each one has a daily checklist (dogs start with breakfast, dinner, meds, walk; cats with breakfast, dinner, fresh water, litter box; editable) that both devices share, meds and flea treatment on a schedule, vet visits with history and notes, and a weight log with a trend line. Today's Pets tile shows every pet's checklist. Doses that come due, refills (at 1 dose left, when you track supply) and upcoming vet visits land on Today as Pet care tasks; checking off a dose task records the dose. Each person keeps their own pets in their own account. Run `supabase/migrations/20270104000000_pets.sql` for more than one pet. A vet visit can carry its cost: the Vet card shows the year's vet total, and with Money set up the cost goes into Money as a spending transaction (category "Pets" unless you pick another), kept in step when you change the cost and removed with the visit. When the bill was paid by card and the bank import brings that charge in, the visit offers "Use it instead", so the bill is never counted twice; a real card charge is never changed or deleted from Hank. Like Money, vet costs are owner-only. Run `supabase/migrations/20270101000000_vet_costs.sql` for this.
- **Memories** (iPad top bar, or More on the phone): log games, concerts, golf rounds, trips and milestones with people, rating, notes and photos (shrunk on the device, stored in a private Storage bucket only you can read). **Ballpark passport** lists every stadium with your record when attending; **Year in review** counts by kind, places and people. Tell the brain dump "went to the Bucks game with Austin, they won" and it shows up as a memory in the review tray. **On this day** appears on Today when there's a match from past years, and the weekly review counts memories made.
- **People** (iPad top bar, or More → People): Ken pinned first, with favorites by category (and "not a fan"), sizes, gift ideas that move Idea → Bought → Given (with a history of what landed), date ideas (doing one offers to log it as a memory), important dates (a planning task 2 weeks before and a heads-up 3 days before, via `people_date_tasks` on first open and the daily cron), notes, and your memories together. A Today tile shows the countdown to the next date plus one date idea. Private like Goals: owner-only, not cached on the device, never sent to Claude.
- **Pencil page** (Today → "✏️ write on a page", or More → Pencil page): a full-screen lined page for Apple Pencil, with pressure, palm rejection (fingers don't draw once the Pencil has touched it), pen/eraser (the Pencil's eraser end works too), colors, sizes, and undo/redo. The unsent page stays on the device. **Process** crops the writing to a PNG and sends it to `/api/parse-image` (Claude vision) → the same review tray as the brain dump. Tasks keep a link to the page, which is stored in the private `pencil` Storage bucket; **Pages** shows each original next to its tasks (with **Read again**), and a task's sheet shows the handwriting it came from.
- **Money** (`/money`): the Money Forecast and the Finance Dashboard in one page. The first visit is a one-page setup (checking balance and cushion, paycheck, savings per paycheck, bills, cards), so each person gets their own private forecast; everything is owner-only and never sent to Claude.
  - **Forecast**: checking balance as of a date, a step chart with the cushion line and the lowest point, and dated entries you check off as they clear. **Update balance** settles cleared entries. Bills fill in a month at a time (**Fill in month**); card payments with no amount yet are flagged.
  - **Spending**: import a Rocket Money CSV export (or any date/description/amount CSV). Signs are flipped for Rocket files, rows marked "Ignored From" are skipped, and re-importing the same file adds nothing. Spending vs budget by month, income vs spending for the last 6 months (with a table view), and a searchable list.
  - **Bills**, **Accounts** (cash, what's owed, other balances, net) and **Goals** (savings goals).
  - Tie-ins: a bill without autopay becomes a "Pay <bill> ($X)" task 3 days before it's due, and checking it off offers a one-tap "Log payment"; autopay bills get a line in the morning push ("Rent autopays tomorrow, $900"); a Sunday "5 min: review spending + update balances" task; a goal can watch a spending category (Goals tile shows "$X spent this month"); the weekly review shows debt paid down and bills paid on time.
- **Sports cards**: bridged to **Card Vault**, the separate card app (its own repo and Supabase project), which stays where cards are kept, priced, listed and sold. Life Hub reads its selling queue on the server and shows a **Cards** tile on Today (to list, listed with the asking total, to ship, sold this month with net). Each sold card or lot that hasn't shipped becomes a "Ship …" task in the Cards area; checking it off ticks **Shipped** in Card Vault (unchecking undoes it), and shipping or undoing a sale in Card Vault closes or removes the task. The bridge only serves the Life Hub user whose sign-in email matches the Card Vault account, so Ken sees none of it. Needs `CARD_VAULT_SUPABASE_URL`, `CARD_VAULT_SECRET_KEY` (server only) and `NEXT_PUBLIC_CARD_VAULT_URL` (adds Sports cards to More).
- **Home** (`/home`): cleaning and house upkeep in one schedule. Setup asks for a roommate (optional), trash night and how many minutes of cleaning a day (20 by default), then offers a starter list: daily habits, weekly jobs spread across the week, monthly and seasonal jobs, plus upkeep (furnace filter, smoke/CO test, gutters in fall, outdoor faucets before the freeze, oil change). Hank's chores are only ticked if you have a dog; his meds stay on Hank's page. Jobs that come due become Home tasks on Today, and cleaning other than the daily habits is capped at the daily minutes, most overdue first. Finishing a task (on Today or Home) sets its last-done and next date; un-finishing puts them back. Shared spaces take turns with the roommate, and their turn shows on your list as "· Austin's turn". The **15-minute reset** button picks the most overdue cleaning that fits in 15 minutes (a simple local rule, nothing sent to Claude). The weekly review adds **Home: done of planned**.
- **Meals** (`/meals`): recipes, the week's meal plan, groceries and the **Fridge** tab (what you have, and what you can make). Paste a recipe link or the recipe text and Claude cleans it into ingredients (with store aisles) and steps; you check it before saving. Links are fetched on the server (public https only, private addresses refused, redirects re-checked) and pages with recipe data send just that to Claude. Plan breakfast, lunch and dinner by dragging recipes onto days (iPad/desktop) or tapping a slot. The week's grocery list builds itself: duplicates merged with quantities added up, salt and pepper and anything in the fridge left off, grouped by aisle; checked and hand-added items stay when the plan changes. Tonight's dinner shows on Today as a cooking block ending at dinner time (6p by default), and a recipe that needs thawing ("chicken") adds a morning "Thaw the chicken" task. The fridge list ranks your saved recipes by what you have, and Claude suggests from your saved recipes first (it sees only the fridge list and recipe names/ingredients). The Groceries tab shows this month's spending in your Money grocery category against its budget (owner-only, never sent to Claude). Meal tasks use the new amber **Meals** area.
- **Play** (`/play`): daily puzzle games and video games. Setup picks from a starter set (Wordle, Connections, Strands, the Mini, Immaculate Grid, plus Immaculate Football, Poeltl, Worldle, Globle and Framed). A **Daily games** card on Today lists them with today's result and your streak; tapping a game opens its site. **Paste a result** takes the share text and works out which game it's from with built-in readers. For any other game, Claude reads the paste (it sees only the game's name and the text) and writes a small reader the app checks against that paste before offering to save it, so next time needs no Claude. Add any daily (one you found or one you built) with its link and one example result. Each game shows streak, best streak, solved, average score, best week and the last 14 days; **Copy my results** makes one message for the group chat. **Video games** is a Backlog / Playing / Finished board (drag between columns on iPad) with a time log; a session with someone can also be saved to Memories. The **Minecraft city** card keeps the Realm build list (building now, next up, ideas); finishing a build saves it to Memories, and `NEXT_PUBLIC_REALM_ATLAS_URL` adds a link to Our Realm Atlas. The weekly review shows hours played (on the page only; never sent to Claude).
- **Work** (`/work`): a **wins log** (one line a day, tagged ticket / report / ERP / on-call / project / people; Shutdown asks for one on workdays) with **Copy for 1:1** (wins and on-call fixes since your last 1:1), a **review-time** summary by quarter or year, and **résumé bullets**: pick wins and Claude writes bullets from just those, saved with a copy button and a link to your Job Hunt page. An **on-call log** (date, system, symptom, root cause, fix, time to resolve) is searchable, and the brain dump's **Seen this before?** searches it in the database (no Claude). A **BA project notebook** keeps requirements, decisions (what, who, when), open questions and stakeholders; an open question can become a Work task, and Notion meeting notes stay in Notion behind a link. **Learning** keeps skills with small steps: on each skill's day, its next step becomes a Work task on Today. Work data is owner-only and never shared.
- **Personal** (`/journal`, `/media`, `/trips`, one "Personal" spot in the nav): a private **journal** (Shutdown's one line lands here, with an optional longer entry; past shutdown notes were copied in), searchable, with **On this day** lines from past years on Today next to Memories; the weekly review only counts days journaled. **Watch & read** keeps movies, shows and books (want / in progress / done, stars, rewatches, who recommended it, and an optional movie night saved to Memories). **Letterboxd**: import the export zip from Settings → Import & Export (watched, diary, ratings, reviews, watchlist; read in the browser), and add your username for a daily sync of your public diary RSS feed (also **Sync now**). **Trips** have dates, people, a budget checked against Money (Travel spending booked ahead plus everything spent while away), a packing list that starts from your own reusable list, to-dos that land on Today on their date, and **Make it a memory** afterwards (then add photos).
- **House hunting** (`/house`, from Home or More): a home-buying checklist in four stages (Get ready, Shop, Offer, Close; editable) where a step with a date becomes a Personal task on Today and finishing the task checks the step off. **Budget** shows down payment progress (typed in, or from a Money savings goal), what your top price costs a month and the price a comfortable monthly payment buys. Rate, term, property tax, insurance, PMI and closing costs are adjustable. **Homes**: paste a listing and Claude fills in address, price, beds, baths, square feet, year, HOA and tax (Claude sees only the pasted text, never your budget or savings), or type them in. Each home shows price per square foot, an estimated monthly cost with its breakdown (flagged when over your monthly), price drops with history, a 1–5 rating, pros, cons and notes, and a tour time that becomes a timed task with the listing link. Owner-only. Run `supabase/migrations/20270103000000_house.sql` for this.
- **Notion** (Settings → Notion): two-way sync of **Work tasks only** with your Notion Tasks database (Name, Area, Status, Priority, Due, Description, Smart List). New and changed Work tasks go to Notion within a minute (Vercel cron every minute); Work tasks added or changed in Notion (Area = Work) come in every 15 minutes, and a daily check catches pages finished, trashed or moved out of Work there. When both sides changed, the later edit wins. A Notion task with no date lands on today (and today goes back to Notion as its Due). Deleting or dropping a task in the app moves its page to Notion's trash; moving a task out of Work takes it out of Notion. Personal, Dog Care, Money, Cards and every other area never go to Notion. One account syncs (the NOTION_TOKEN's owner turns it on). Setup: create an internal integration at notion.so/profile/integrations, add its secret as `NOTION_TOKEN` in Vercel, connect the Tasks database to it (⋯ → Connections), run `supabase/migrations/20270102000000_notion.sql`, then Settings → Notion → Connect.
- **Calendar** (`/calendar`, in the top bar, from Week, or under More on phone): a month view of tasks (by plan day, with times), deadlines, synced calendar events, trips, birthdays and other important dates (each year), and Money bills and paydays. Chips on iPad, dots on phone; tap a day to see everything on it, check tasks off, open one, move it to another date (its time of day stays) or add a task on that day. On iPad and desktop, drag a task to another day. Filter chips choose what shows and are remembered on each device. You only ever see your own items. No SQL needed.
- **Health** (`/health`, under More on phone): **Doctors & visits** (doctor, dentist, eye doctor and others with phone and patient portal; visits with notes; upcoming visits become timed Health tasks; with a checkup schedule, "Book a checkup: …" lands on Today when the last visit was that long ago and nothing is booked, at most once a month), **Meds** (your own meds and vitamins on a schedule: a "Take …" task when a dose is due, **Took it**, supply tracking with a "Refill …" task at your refill point), **Log** (symptoms, sick days, injuries, mood and numbers like weight, blood pressure, heart rate and temperature; ongoing things stay on top until "It's gone", with how long they lasted) and an **Info card** (allergies, conditions, blood type, surgeries, insurance, emergency contacts, plus current meds; **Copy as text**). Owner-only and not cached on the device; Health tasks are left out of what the brain dump sends to Claude, and task reminders for them say only "Health appointment". Run `supabase/migrations/20270105000000_health.sql` for this.
- **Search** (`/search`; 🔍 at the end of the top bar, ⌘K or / anywhere, the box at the top of More, or a phone tab): a case-insensitive "contains" search over the text of ~35 tables (`lib/search.ts` lists them and where each hit opens), run in the browser as the signed-in person so RLS limits it to what they can already see. Nothing is sent to Claude.
- **Car** (`/car`, linked from Home and under More): cars with an odometer reading and miles a month (miles in between are estimated), **Maintenance** jobs every N miles and/or N months (due within 2 weeks or 500 miles → a "Car: …" Personal task on Today; finishing it records the date and miles and logs it), **Renewals** (registration, inspection, insurance; a task two weeks ahead, checking it off moves the date), **Costs & log** (repairs, gas, washes, fees; totals this year and last 12 months) and **Monthly** bills read from Money. Owner-only. Run `supabase/migrations/20270109000000_car.sql` for this.
- **Us** (`/us`, under More): two people pair with an invite code and share only what's on this page: **Plans** (with a day, they land on both calendars), **Date ideas** (🎲 Surprise me, Plan it), **Who's handling it**, and **Counting down** to anniversaries and birthdays. Unpairing deletes it for both. Run `supabase/migrations/20270114000000_us.sql` for this.
- **Sleep & steps** (Health → Sleep & steps): Health Auto Export's Health Metrics (step count, sleep analysis, resting heart rate) or a Shortcut post to the Apple Fitness URL with the same token. Owner-only. Run `supabase/migrations/20270112000000_health_daily.sql`.
- **Trip travel days**: trip days and optional leave / head-home times go on the calendar (`supabase/migrations/20270113000000_trip_travel.sql`); a Today countdown; copy packing from a past trip.
- **Gym** (`/gym`, linked from Health and under More): **Log** workouts (lifts with sets of reps × weight, "Last time" for each exercise, **+ Set** copies the last set, 🏆 badges for new bests; runs, walks, rides, swims, classes and sports with minutes and miles; how it felt and notes), **Routines** (name, days, optional time and ordered exercises; on those days a "Gym: …" Personal task lands on Today, a missed one is cleared the next day instead of rolling over, and checking it off logs the workout), **Progress** (weekly goal in days, last 8 weeks, streak, personal bests with estimated one-rep max and a progress line) and **Membership** (read from your gym bill in Money, with your share and cost per visit this month). A Today tile shows the week against the goal once Gym is used. Owner-only and never sent to Claude. Run `supabase/migrations/20270106000000_gym.sql` for this.
  - **Apple Fitness → Gym:** Gym → Log → Apple Fitness makes a token (scope `fitness`, separate from the Siri token; neither works for the other). The iPhone sends workouts to `POST /api/gym/apple` with `Authorization: Bearer <token>`: Health Auto Export's REST automation (Workouts, JSON), or a Shortcut posting `{type, minutes, miles, calories, start}`. Re-sends update rather than duplicate (`ext_id`); a hand-logged workout of the same kind that day gets Apple's numbers; a strength workout on a routine day becomes that routine and finishes its Gym task. Run `supabase/migrations/20270107000000_gym_apple.sql` for this.
  - **Recovery and gym-app screenshots:** sauna, steam room, cold plunge and hot tub are workout kinds of their own (quick 5–30 min, a Recovery card; not counted toward the weekly goal). **📷 From your gym's app** reads a screenshot of a club app (Sports Core or any other: check-ins, classes, bookings) with Claude when picked (`/api/gym/screenshot`), shows the list to confirm, then saves past visits as workouts (deduped on `ext_id`) and upcoming bookings as "Gym: …" Personal tasks on their day. No login to the club's app or scraping. Run `supabase/migrations/20270108000000_gym_recovery.sql` for this.
- **Help and What's new** (`/help`, `/whats-new`; under More, in Settings, and at the bottom of every page): a how-to for each screen (searchable; each page's footer opens its own section) and an update log, newest first. A note at the top of the app shows an update this device hasn't seen until it's opened or dismissed. Entries live in `lib/help.ts` and `lib/whats-new.ts`.
- **More** (phone): the tab bar starts with your home screen, then three tabs you pick in Settings → *Phone tabs* (saved per device; Week and Goals by default), then More. Core screens you didn't pick show at the top of More. Calendar, Work, Journal, Watch & read, Trips, Money, Home, House hunting, Meals, Play, Sports cards (opens Card Vault), Pencil page, Weekly review, Memories, People, Pets and Settings live under More.

### Adding someone
1. Run `supabase/migrations/20261214000000_profiles_lists_push.sql`, then `20261215000000_notification_prefs.sql` `20261216000000_lists_planner_link.sql`, `20261217000000_capture_weather.sql` `20261218000000_repeating_items.sql`, `20261219000000_phase2_reminders_calendars.sql`, `20261220000000_weekly_review.sql`, `20261221000000_hank.sql`, `20261222000000_memories.sql`, `20261223000000_people.sql`, `20261224000000_pencil.sql`, `20261225000000_money.sql` and `20261226000000_cards.sql`, `20261227000000_home.sql`, `20261228000000_meals.sql`, `20261229000000_play.sql`, `20261230000000_work.sql`, `20261231000000_personal.sql`, in the Supabase SQL editor (both safe to re-run).
2. Add `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (and optionally `VAPID_SUBJECT`) in Vercel, then redeploy. Generate keys with `npx web-push generate-vapid-keys`.
3. Supabase → Authentication → Users → *Add user* (Auto Confirm). They sign in, add the app to their Home Screen, set their name/home in Settings, and turn on notifications.

## Setup

### 1. Supabase

1. Create a project at supabase.com.
2. Apply the schema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-ref>
   npx supabase db push        # runs supabase/migrations/*
   ```
3. **Auth settings** (Dashboard → Authentication):
   - Turn **off** "Allow new users to sign up" once your account exists. It's single-user.
   - For the email-code sign-in option, edit the *Magic Link* email template so it includes `{{ .Token }}`, the 6-digit code. Codes work inside the installed iOS app, where a link would open Safari instead.
4. Create your user and your two goals:
   ```bash
   SEED_PASSWORD='choose-a-password' npm run seed -- you@example.com
   ```
   This needs the service role key in `.env.local` and is safe to re-run. Then fill in each goal's *why* in the app (Goals → Edit).

### 2. Environment variables

Copy `.env.example` to `.env.local`, and add the same variables in Vercel → Project → Settings → Environment Variables:

| Name | Where it's used |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server (RLS protects data) |
| `SUPABASE_SERVICE_ROLE_KEY` | server only: the rollover cron and the seed script |
| `ANTHROPIC_API_KEY` | server only: `/api/parse` |
| `CRON_SECRET` | any long random string; Vercel cron sends it as a Bearer token |
| `CARD_VAULT_SUPABASE_URL` | server only: Card Vault's Project URL (sports cards bridge) |
| `CARD_VAULT_SECRET_KEY` | server only: Card Vault's secret key (`sb_secret_…`). Never expose |
| `NEXT_PUBLIC_CARD_VAULT_URL` | Card Vault's web address, for links from Life Hub |
| `NEXT_PUBLIC_REALM_ATLAS_URL` | Optional: Our Realm Atlas's web address, linked from Play's Minecraft card |

| `NOTION_TOKEN` | Optional, server only: the Notion internal integration's secret (`ntn_…`), for the Work-task sync. Never expose |

Phase 2 will add `GOOGLE_*` / `MS_*`.

### 3. Deploy

Push to GitHub and import the repo in Vercel. `vercel.json` schedules `/api/cron/rollover` daily at 06:15 UTC, which is 12:15am CST or 1:15am CDT.

### 4. Install on iPhone / iPad

Open the site in **Safari**, tap **Share**, then **Add to Home Screen**.

## Local development

```bash
npm install
npx supabase start                 # local Postgres/Auth/Realtime (Docker)
npx supabase migration up
SEED_PASSWORD=localdev npm run seed -- me@example.test
npm run dev                        # http://localhost:3000
```

`.env.local` for local Supabase uses the fixed demo keys that `supabase start` prints.

Checks:

```bash
npm run typecheck && npm run lint && npm test
```

The unit tests cover Chicago day boundaries and DST, goal day counts, and Claude output validation. The service worker is only registered in production builds (`npm run build && npm start`).

## Layout

```
app/(app)/            Today (/), /goals, /week, /settings — signed-in pages
app/login/            email + password, or a 6-digit email code
app/api/parse/        brain dump → Claude → validated draft tasks
app/api/cron/rollover Vercel cron backstop
components/           DataProvider (data, cache, realtime, mutations), today/, goals/, tiles/
lib/claude.ts         the one place for the prompt, the zod schemas, and the Claude call
lib/time.ts           all America/Chicago date logic
proxy.ts              Supabase session refresh + redirect to /login (Next 16 "proxy", formerly middleware)
public/sw.js          service worker
supabase/migrations/  every schema change
scripts/seed.ts       creates the user (optional) and the two starter goals
```
