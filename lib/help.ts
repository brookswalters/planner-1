// How-to guide for each screen. Shown at /help and linked from the bottom of every page.
// When a screen is added or changes how it works, update its entry here (and add a line to lib/whats-new.ts).

export type HelpTopic = {
  id: string;
  title: string;
  emoji: string;
  /** Screens this topic covers (their "How to use" link opens it); the first is where "Open" goes. */
  paths: string[];
  /** Where "Open" goes when it isn't the first path. */
  open?: string;
  what: string;
  steps: string[];
  tips?: string[];
};

export const HELP: HelpTopic[] = [
  {
    id: "start",
    title: "Getting started",
    emoji: "👋",
    paths: [],
    what: "Life Hub is one app for your day: tasks, lists, calendar, meals, money, pets and more. Each person's account is private.",
    steps: [
      "Install it: in Safari tap Share → Add to Home Screen. Notifications only work from the Home Screen app.",
      "Settings → You: set your name and whether the app opens on Lists or the Today planner.",
      "Phone: the bar at the bottom has your home screen, three tabs you pick (Settings → Phone tabs) and More, which holds everything else.",
      "iPad: everything is along the top bar.",
      "Changes show up on your other devices within a second or two.",
    ],
    tips: ["Every page has a “How to use” link at the bottom that opens its section here.", "✨ What's new lists every update."],
  },
  {
    id: "today",
    title: "Today",
    emoji: "☀️",
    paths: ["/today"],
    what: "Your plan for the day: Top 3, a timeline with your events, and everything else you want to get done.",
    steps: [
      "Brain dump: type, dictate or scribble anything (“dentist call, groceries, finish report by 3”), tap Organize, check the tasks it suggests, then Add all.",
      "Top 3: tap Pick to choose up to three must-dos. Finish all three for a small celebration.",
      "Timeline: drag a block to move it, or tap an empty slot to put a task there. Whole day shows every hour; Compact shows the next few.",
      "Tap the circle to finish a task. Long-press a task to open it and change anything.",
      "Phone swipes: right = done, a little left = Tomorrow / Delete, all the way left = move to tomorrow. An Undo shows for 5 seconds.",
      "End of day: Shutdown walks you through what's done, what moves, and one line for your journal.",
    ],
    tips: [
      "Unfinished tasks move to the next day by themselves. After 3 moves they get a “keeps slipping” flag and a Someday button.",
      "Focus mode shows just a clock and what's now and next.",
    ],
  },
  {
    id: "lists",
    title: "Lists",
    emoji: "📋",
    paths: ["/lists"],
    what: "Simple checklists in color-coded sections, like Apple Notes.",
    steps: [
      "Tap an item to cross it off. It fades away; Undo brings it back, and Show done this week lists what you finished.",
      "Add an item at the bottom of a section, or add a new section.",
      "Tap ⋯ on an item for a reminder or to make it repeat (daily, weekly, every 2 weeks, monthly).",
      "Paste from Notes: copy a note and paste it; plain lines become sections and bulleted lines become items.",
      "Add to planner: pick items to put on Today or Week. Checking one off in either place checks it off in both.",
    ],
    tips: ["With Siri set up (Settings → Siri & Shortcuts), say “eggs and milk to groceries”."],
  },
  {
    id: "week",
    title: "Week and Someday",
    emoji: "📅",
    paths: ["/week"],
    what: "How the week is going, plus Someday: tasks with no day yet.",
    steps: [
      "Someday: tasks you parked. Tap → Today when you're ready for one, or tap a task to open it.",
      "To delete one, press and hold it (or swipe it left) and Delete shows up. Edit at the top shows Delete on all of them; tap Done to hide it again.",
      "Keeps slipping: tasks that have moved day after day, so you can decide what to do with them.",
      "Calendar and Weekly review are linked at the top. To move a task to another day, use the Calendar.",
    ],
  },
  {
    id: "calendar",
    title: "Calendar",
    emoji: "🗓️",
    paths: ["/calendar"],
    what: "A month view of tasks, deadlines, calendar events, trips, birthdays and bills.",
    steps: [
      "Tap a day to see everything on it. Check tasks off, open one, change its date, or add a task on that day.",
      "iPad: drag a task to another day.",
      "The chips at the top choose what shows (remembered on each device).",
      "To see your Outlook, Google or Apple calendar here, add it in Settings → Calendars.",
    ],
  },
  {
    id: "calendars",
    title: "Adding your calendars",
    emoji: "🔗",
    paths: [],
    open: "/settings",
    what: "Your events show as grey blocks on Today and on the Calendar page. Read-only: nothing is changed in your calendar.",
    steps: [
      "Apple Calendar (best): Settings → Calendars → + Apple Calendar (iCloud), then follow the steps. On iPhone: Calendar app → Calendars → ⓘ next to the calendar → Public Calendar → Share Link → Copy, and paste it in. It keeps updating on its own.",
      "Google: + Personal (Google) and paste the “Secret address in iCal format”.",
      "Outlook: + Work (Outlook) and paste the published ICS link.",
      "Can't share a link? Use 📷 Apple Calendar screenshot or 📷 Outlook screenshot: take a screenshot in Day or list view, check the events Claude reads, then Save. Upload the same day again to replace it.",
      "Recurring meeting? When you check the events, set ↻ Repeats (every weekday, a weekday, every other week, or monthly) and it fills in the next 8 weeks and keeps going. Claude suggests it when the screenshot shows the repeat icon or a title like [Daily]. Change how often, set a last meeting, or remove it under Repeating meetings in Calendars.",
      "Holiday or cancelled? Tap a ↻ meeting on the Today timeline to skip that one or give it a different time just that day. You can also skip a coming day (and undo it) under Repeating meetings.",
    ],
    tips: ["A Public Calendar link lets anyone who has it see that calendar, so only paste it here."],
  },
  {
    id: "goals",
    title: "Goals",
    emoji: "💪",
    paths: ["/goals"],
    what: "A private streak for a habit you're keeping, with help for the hard moments.",
    steps: [
      "Tap Kept it today? each day.",
      "Having a craving? opens your why, your swaps and a 10-minute timer.",
      "A slip just resets the count; your why and swaps are right there.",
    ],
    tips: ["Goals are never sent to Claude or anyone else."],
  },
  {
    id: "review",
    title: "Weekly review",
    emoji: "📈",
    paths: ["/review"],
    what: "How the week went, and next week's 3 priorities.",
    steps: [
      "See tasks done vs planned, Top 3 hits, streaks and more.",
      "Write my summary asks Claude for a short summary from the numbers only.",
      "Plan next week: pick 3 priorities; they show on Today all week.",
    ],
  },
  {
    id: "meals",
    title: "Meals and the fridge",
    emoji: "🍽️",
    paths: ["/meals"],
    what: "Recipes, the week's meal plan, a grocery list that builds itself, and what's in your fridge.",
    steps: [
      "Recipes → Add: paste a recipe link or the recipe text. Claude tidies it into ingredients and steps; check it and save.",
      "Plan: tap a breakfast, lunch or dinner slot and pick a recipe (on iPad you can drag recipes onto days).",
      "Groceries: everything the week's recipes need, grouped by aisle. Check items off as you shop; Clear checked tidies up. You can add your own items too.",
      "Fridge tab: see what's in your fridge. Type what you have (commas for several) and tap Add; tap × when it's gone.",
      "Anything in the fridge is left off the grocery list, and the Fridge tab shows which saved recipes you can make, plus Claude ideas.",
    ],
    tips: [
      "The fridge only leaves an ingredient off when the names match, so “chicken” won't cover “chicken breast”.",
      "Tonight's dinner shows on Today. Recipes that need thawing add a morning reminder.",
    ],
  },
  {
    id: "home",
    title: "Home",
    emoji: "🏠",
    paths: ["/home"],
    what: "Cleaning and house upkeep on a schedule, a few minutes a day.",
    steps: [
      "Setup asks for trash night and how many minutes a day you want to clean, then offers a starter list.",
      "Jobs that are due show on Today. Finishing one sets when it's next due.",
      "15-minute reset picks the most overdue cleaning that fits in 15 minutes.",
    ],
  },
  {
    id: "search",
    title: "Search",
    emoji: "🔍",
    paths: ["/search"],
    what: "One box that finds anything you've put in the app: tasks, list items, people and gift ideas, journal lines, memories, recipes, groceries and the fridge, trips, goals, home jobs, pets, health, gym, car, bills and work notes.",
    steps: [
      "iPad or computer: the 🔍 at the right end of the top bar, or press ⌘K (Ctrl+K) or / from anywhere.",
      "Phone: the search box at the top of More. Or add Search as a phone tab in Settings → Phone tabs.",
      "Type two letters or more. Results are grouped by screen, with the matching words highlighted; tap one to go there.",
    ],
    tips: ["It searches only what you can already see in the app, from your own browser. Nothing goes to Claude.", "Back from a result returns to the same search."],
  },
  {
    id: "car",
    title: "Car",
    emoji: "🚗",
    paths: ["/car"],
    what: "Maintenance by miles or time, registration, inspection and insurance renewals, and what the car costs you. Private to you.",
    steps: [
      "Find it from Home (🚗 Car at the top) or More, or add it as a phone tab in Settings.",
      "Add your car: year, make, model and the miles on it now. Keep “the usual maintenance” checked for a starter list counting from today.",
      "Each job runs every so many miles, every so many months, or both, whichever comes first. Red means due, amber means soon.",
      "When something is due (within 2 weeks or 500 miles) it shows on Today as “Car: Oil change (Civic)”. Check it off there, or tap Done here to enter the real miles and what it cost.",
      "Update miles now and then. Between readings, the miles are estimated from your miles a month.",
      "Renewals: set registration, inspection and insurance dates. A reminder lands on Today two weeks before; checking it off moves the date to next time.",
      "After the shop: tap 🧾 Add a shop receipt and take a photo of the invoice (or pick the PDF). Check what Claude read: each line shows what it counts as. Lines that match a job (oil change, rotation…) reset it, an inspection moves a year out, and the rest go in the log with their price. The mileage on the receipt updates the car.",
      "+ Log repairs, gas, washes and fees with their cost. Your car payment and insurance from Money show under Monthly.",
    ],
    tips: [
      "Tap a job to change its schedule or when it was last done.",
      "Logging an odometer reading with an expense updates the car's miles too.",
      "Only the receipt you pick goes to Claude, to read it. Logging the same receipt twice asks first.",
    ],
  },
  {
    id: "house",
    title: "House hunting",
    emoji: "🏡",
    paths: ["/house"],
    what: "A buying checklist, homes you're watching, and what a house would cost each month.",
    steps: [
      "Checklist: steps from Get ready to Close. Give a step a date and it shows up on Today.",
      "Budget: your down payment and the price a comfortable monthly payment buys.",
      "Homes: paste a listing and Claude fills in the details, then rate it and add pros, cons and a tour time.",
    ],
  },
  {
    id: "pets",
    title: "Pets",
    emoji: "🐾",
    paths: ["/pets", "/hank"],
    what: "A page for each pet: daily checklist, meds, vet visits and weight.",
    steps: [
      "+ Add pet, then switch between pets across the top.",
      "Daily checklist: breakfast, dinner, water, litter and so on. Edit it to fit your pet.",
      "Meds: add a schedule. Doses that are due show on Today; checking one off records it.",
      "Vet: log visits with notes. Upcoming visits show on Today.",
      "Weight: add a weigh-in to see the trend.",
    ],
  },
  {
    id: "health",
    title: "Health",
    emoji: "🩺",
    paths: ["/health"],
    what: "Your doctors and appointments, meds and vitamins, a log of how you feel, and a medical info card. Private to you and never sent to Claude.",
    steps: [
      "Doctors & visits → + Add doctor: name, kind, phone, patient portal, and how often you need a checkup (dentist every 6 months, doctor every year).",
      "+ Add visit: pick the doctor, date and time. Upcoming visits go on Today as a Health task with a reminder. After a visit, write what the doctor said in its notes.",
      "When a checkup is due and nothing is booked, “Book a checkup” shows up on Today (at most once a month).",
      "Meds → + Add: name, dose and how often. When a dose is due it shows on Today; check it off there or tap Took it here. Add doses left to get a refill reminder.",
      "Log: pick Symptom, Sick, Injury, How I feel or Numbers, write a line and save. Anything still going stays at the top until you tap It's gone, so you can tell a doctor how long it's been.",
      "Info card: allergies, conditions, blood type, insurance and emergency contacts. Copy as text pastes it into a form.",
      "Sleep & steps: Apple Health sends last night's sleep, your steps and resting heart rate (Health Auto Export, the same connection as Gym's Apple Fitness). See 14 days at a glance and your 7-day averages.",
    ],
    tips: ["Reminders on your lock screen just say “Health appointment”, not what it's for.", "Health tasks are left out of what the brain dump sends to Claude."],
  },
  {
    id: "gym",
    title: "Gym",
    emoji: "🏋️",
    paths: ["/gym"],
    what: "Log workouts (lifts with sets, reps and weight, runs, classes) and sauna, steam room and cold plunge sessions, see your personal bests and progress, and keep a weekly goal. Private to you.",
    steps: [
      "Find it from Health (🏋️ Gym → at the top), from More, or add it as a phone tab in Settings.",
      "Routines → + Add routine: a name (Push day), the days you go, an optional time, and its exercises in order. On those days “Gym: Push day” shows up on Today.",
      "Log → tap a routine (or a blank Lift, Run, Class…) to start. Each exercise shows what you did last time. Tap + Set to add a set (it copies your last one), then fix the weight and reps.",
      "A 🏆 Best badge means that set beat everything you've logged for that exercise before.",
      "For runs, walks, rides and swims, fill in minutes and miles. Tap a face for how it felt, and add notes.",
      "Checking off a Gym task on Today counts as a workout too. Open it on the Log tab later to add sets.",
      "Progress: pick your goal (days a week), see the last 8 weeks and your streak, and tap an exercise for its progress line.",
      "Recovery (on the Log tab): tap Sauna, Steam room, Cold plunge or Hot tub, then a quick time (5–30 min). These show under Progress → Recovery and don't count toward your workout goal.",
      "📷 From your gym's app: screenshot your visit history, classes or bookings in Sports Core (or any gym app) and pick it. Check the list, fix any type, and tap Add. Past visits are logged; upcoming bookings go on Today on their day.",
      "Apple Fitness (bottom of Log) → Connect: save the token, then follow the steps to have the Health Auto Export app on your iPhone send each workout here. They show with a ⌚.",
    ],
    tips: [
      "A workout you skip isn't carried over: yesterday's Gym task just disappears.",
      "Membership: add the gym as a bill in Money with “gym” in the name. If you split it, set your share there and Gym shows it plus what each visit costs you this month.",
      "Two workouts on the same day count once toward the weekly goal.",
      "Already logged it here? An Apple workout of the same type that day adds its minutes, calories and heart rate to yours instead of making a second one. A strength workout on a routine day counts as that routine and checks off its Gym task.",
      "Apple Fitness has its own token; Turn off stops it right away. Siri quick-add keeps working.",
      "A screenshot you import is the only Gym thing Claude ever sees, and only when you pick one. Importing the same screen twice doesn't double anything.",
    ],
  },
  {
    id: "personal",
    title: "Journal, Watch & read, Trips",
    emoji: "📝",
    paths: ["/journal", "/media", "/trips"],
    what: "The Personal screens: a private journal, movies/shows/books, and trips.",
    steps: [
      "Journal: one line a night (Shutdown asks for it), with an optional longer entry. On this day shows lines from past years.",
      "Watch & read: add what you want to watch or read, then move it to in progress and done, with stars.",
      "Trips: dates, budget, a packing list and to-dos that land on Today on their day. Afterwards, Make it a memory.",
      "Trips: “Copy what I packed for…” adds a past trip's packing list (skipping what you have). Set when you leave and head home to block out your timeline; trip days show as ✈️ on your calendar so the brain dump plans around them.",
      "Today counts down to a trip in the next 30 days with how much is packed, then shows Day 2 of 5 while you're away.",
    ],
  },
  {
    id: "memories",
    title: "Memories",
    emoji: "🏟️",
    paths: ["/memories"],
    what: "Games, concerts, golf, trips and milestones, with photos.",
    steps: [
      "+ Add a memory with who was there, a rating, notes and photos.",
      "Ballpark passport and Year in review count it all up.",
      "Telling the brain dump “went to the game with friends, they won” offers it as a memory.",
    ],
  },
  {
    id: "us",
    title: "Us",
    emoji: "🫶",
    paths: ["/us"],
    what: "A space you and your person both opt into: plans, date ideas, who's handling what, and dates to count down to. Only what's here is shared.",
    steps: [
      "One of you taps Make an invite code; the other opens Us on their own account and enters it.",
      "Plans: add one with a day (and a time) and it shows on both your calendars and Today timelines. Check it off when it's done.",
      "Date ideas: either of you adds them. 🎲 Surprise me picks one; Plan it turns it into a plan.",
      "Who's handling it: shared to-dos with whose they are. Tap the name to switch between Me, them and Either.",
      "Counting down: anniversaries, birthdays, the next trip. Today shows what's within 30 days.",
    ],
    tips: [
      "Nothing else of yours is shared: not your tasks, lists, money, health or anything outside this page.",
      "Unpair at the bottom of the page. It deletes what's in Us for both of you.",
    ],
  },
  {
    id: "people",
    title: "People",
    emoji: "💞",
    paths: ["/people"],
    what: "Favorites, sizes, gift ideas, date ideas and important dates for the people you care about. Private.",
    steps: [
      "Add a person, then their favorites, sizes and notes.",
      "Gift ideas move Idea → Bought → Given.",
      "Important dates add a planning task 2 weeks before and a heads-up 3 days before.",
    ],
  },
  {
    id: "money",
    title: "Money",
    emoji: "💵",
    paths: ["/money"],
    what: "Your balance forecast, spending, bills, accounts and savings goals. Private to you, never sent to Claude.",
    steps: [
      "First visit: a one-page setup (balance, paycheck, bills, cards).",
      "Forecast: check entries off as they clear; Update balance settles them.",
      "Spending: import a Rocket Money CSV to see spending vs budget.",
      "Bills without autopay become a “Pay …” task 3 days before they're due.",
    ],
  },
  {
    id: "work",
    title: "Work",
    emoji: "💼",
    paths: ["/work"],
    what: "Wins for your 1:1, an on-call log, a project notebook and learning goals.",
    steps: [
      "Wins: one line a day. Copy for 1:1 gathers everything since your last one.",
      "On-call log: what broke and how you fixed it, searchable.",
      "Learning: small steps that land on Today on their day.",
    ],
  },
  {
    id: "play",
    title: "Play",
    emoji: "🎮",
    paths: ["/play"],
    what: "Daily puzzle games with streaks, and a video game backlog.",
    steps: [
      "Pick your daily games. Tap one to open it.",
      "Paste a result: copy the share text from the game and paste it here to log it.",
      "Copy my results makes one message for the group chat.",
    ],
  },
  {
    id: "pencil",
    title: "Pencil page",
    emoji: "✏️",
    paths: ["/pencil"],
    what: "Write by hand with Apple Pencil, then turn it into tasks.",
    steps: [
      "Write on the page (fingers don't draw once the Pencil has touched it).",
      "Process reads your handwriting into the same review tray as the brain dump.",
      "Pages keeps each original next to the tasks it made.",
    ],
  },
  {
    id: "settings",
    title: "Settings",
    emoji: "⚙️",
    paths: ["/settings"],
    what: "Your name, notifications, calendars, phone tabs, Siri and weather.",
    steps: [
      "You: name, home screen (Lists or Today) and notes the brain dump uses.",
      "Phone tabs: pick the three middle tabs on your phone.",
      "Notifications: turn on from the Home Screen app, then choose reminders, quiet hours and a daily limit (up to 4).",
      "Calendars: see “Adding your calendars”.",
      "Siri & Shortcuts: add to your lists by voice.",
    ],
  },
];

/** The help topic for the screen at this path, if there is one. */
export function helpFor(path: string): HelpTopic | undefined {
  return HELP.find((t) => t.paths.some((p) => path === p || path.startsWith(p + "/")));
}
