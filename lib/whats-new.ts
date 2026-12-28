// The update log shown at /whats-new. Newest first. Add an entry whenever something people use changes.
// Plain words, no personal data: this file is public.

export type NewsItem = {
  /** Unique and never reused; the newest id is what "seen" is compared against. */
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  items: string[];
  /** Where to go to try it. */
  href?: string;
};

export const NEWS: NewsItem[] = [
  {
    id: "2026-12-29-paychecks-next-month",
    date: "2026-12-29",
    title: "Paychecks and next month in Wrap-up",
    items: [
      "Money → Wrap-up shows each paycheck in the month: the bills due before the next one, what went to savings, and what was left (or how short it came up).",
      "A new For next month list ends the wrap-up: budgets you went over two months running (with a budget that fits), bills that went up, categories well above usual, late bills worth putting on autopay, and a paycheck that didn't cover its bills.",
    ],
    href: "/money?tab=wrapup",
  },
  {
    id: "2026-12-28-bills-check",
    date: "2026-12-28",
    title: "Bills check and today's meetings",
    items: [
      "Money → Wrap-up now opens with Bills: how many were paid on time, any that are due and not ticked paid, ones ticked after their due date, and everything due next month with the total (a range when a bill varies). Works before any bank import.",
      "Plan my day: on a workday with no meetings on the calendar, it offers 📷 Add today's meetings first, so the plan works around them.",
    ],
    href: "/money?tab=wrapup",
  },
  {
    id: "2026-12-25-listing-links",
    date: "2026-12-25",
    title: "Add a place from a link",
    items: [
      "Apartments → + Add a place: paste a listing link and tap Fill in from link. The app reads the page itself, no Claude. Some big sites block it; then paste the page text.",
      "Pasted text has a free Read it button that fills in rent, beds, baths, pets and more on your device. Claude is now optional.",
    ],
    href: "/apartments",
  },
  {
    id: "2026-12-25-oncall-swaps",
    date: "2026-12-25",
    title: "On-call swaps",
    items: ["Work → Schedule: add weeks you swapped away or picked up. Today, Plan my day and the Calendar follow the swap instead of the rotation."],
    href: "/work?tab=schedule",
  },
  {
    id: "2026-12-24-plan-my-day",
    date: "2026-12-24",
    title: "Plan my day, on-call and patching",
    items: [
      "Work → Schedule: your work hours and lunch, your on-call rotation and your patching rotation. On-call weeks and patching days show on the Calendar.",
      "Today shows when you're on call or patching. Plan my day fits your tasks between meetings: work tasks inside work hours, the rest after work. On an on-call or patching day it leaves room.",
    ],
    href: "/work?tab=schedule",
  },
  {
    id: "2026-12-24-bills-checkup",
    date: "2026-12-24",
    title: "Bills checkup",
    items: [
      "Money → Bills → Bills checkup: each bill and paycheck against what actually came out in your import that month. It flags anything charged twice, higher or lower than the bill, or that didn't show up.",
      "One tap updates a bill to what you were charged. If the bank names a bill differently, Match a charge once and later months match too.",
    ],
    href: "/money?tab=bills",
  },
  {
    id: "2026-12-24-rent-check",
    date: "2026-12-24",
    title: "Rent check in Apartment search",
    items: [
      "Each place now shows your part of the rent, how much of your pay it takes and what it leaves you each month, worked out from your own bills and paychecks in Money.",
      "Only you see it: your person sees their own numbers, and nothing from Money is saved to the shared list. Set your share of rent on the Your rent check card.",
    ],
    href: "/apartments",
  },
  {
    id: "2026-12-24-debt-payoff",
    date: "2026-12-24",
    title: "Debt payoff plan",
    items: [
      "Money → Payoff: your cards, payment plans and loans, with the month you'll be debt-free and the interest along the way.",
      "Add an extra amount a month and choose highest interest first or smallest balance first. When one is paid off, its payment rolls onto the next. It shows how much sooner and cheaper that is than just the payments.",
    ],
    href: "/money?tab=payoff",
  },
  {
    id: "2026-12-23-forecast-follows-bills",
    date: "2026-12-23",
    title: "Forecast follows your bills",
    items: [
      "Change a bill (its name, amount, range or day) and the payments already in your forecast change with it. Paid ones and a month you changed by hand stay as they are.",
      "Payments that were added before a bill changed, or that are left over from a bill you stopped, now show in a card at the top of Forecast. Fix them all at once, one at a time, or keep one as is.",
    ],
    href: "/money",
  },
  {
    id: "2026-12-23-moving",
    date: "2026-12-23",
    title: "Moving plan",
    items: [
      "Home → Moving plan (or tap the Signed banner in Apartment search): pick move day and get a checklist that counts back from it, from giving notice to getting the deposit back. Change the date and every step moves with it.",
      "New address: a list of everywhere to update. Packing: tick each room once it's boxed (your Home inventory's rooms are already there). Budget: movers, deposit, first month and more, with what's paid.",
      "Shared with your person when you're paired in Us; tap a step's name chip to say who's doing it. Today shows what's due this week in the last 90 days before the move.",
    ],
    href: "/moving",
  },
  {
    id: "2026-12-23-paycheck-plan",
    date: "2026-12-23",
    title: "Paycheck plan",
    items: [
      "Money → Paychecks: each upcoming paycheck with the bills and card payments due before the next one, what goes to savings, and what's left over.",
      "A paycheck that doesn't cover its bills shows how much comes out of what's already in checking, and each stretch shows its lowest balance (red if it dips below your cushion).",
    ],
    href: "/money?tab=paychecks",
  },
  {
    id: "2026-12-23-bill-ranges",
    date: "2026-12-23",
    title: "Bills that vary",
    items: [
      "Money → Bills → a bill → Changes each month: give a low and a high (a card payment, utilities). Instead of $0, each month lands in the forecast as an estimate.",
      "Forecast: pick whether to plan for the high end, the middle or the low end, and see how much more or less you'd have if they come in the other way.",
      "Tap an estimate to type what it came to (or Save and mark paid). Its Pay task shows the range.",
    ],
    href: "/money?tab=bills",
  },
  {
    id: "2026-12-23-apartments",
    date: "2026-12-23",
    title: "Apartment search",
    items: [
      "Home → Apartment search (or More): save the places you like. Paste a listing and Claude fills in rent, fees, beds, pets, laundry and parking. It reads only what you paste.",
      "Shared with your person when you're paired in Us. You each rate a place and add your own pros and cons, and see each other's.",
      "Set what you need (budget, bedrooms, move-by date, pets, laundry, parking, commute) and each place shows where it falls short.",
      "Tick two to four places and Compare puts them side by side: cost a month, cost to move in, space, price per square foot, ratings, pros and cons.",
    ],
    href: "/apartments",
  },
  {
    id: "2026-12-22-bills-tidy",
    date: "2026-12-22",
    title: "Finished bills",
    items: [
      "Money → Bills: bills past their end date or paid off move to a Finished list with a Remove button (or Remove all).",
      "In a bill, Delete is now Stop this bill. It also takes that bill's unpaid future payments out of the forecast; ones you've paid stay.",
      "Two or more bills paying one plan show its balance once and a payoff date that counts every payment.",
    ],
    href: "/money?tab=bills",
  },
  {
    id: "2026-12-22-bill-balance",
    date: "2026-12-22",
    title: "Bills with a balance",
    items: [
      "Money → Bills → a bill → Balance left: type what you still owe on a payment plan or loan. It shows how many payments are left and when it's paid off, and “Set Ends” fills in the end date.",
      "Marking a payment paid (in Money or by checking off its Pay task) lowers the balance; un-marking puts it back.",
      "The bill list shows what's left on each one. Date boxes no longer spill into the next field on iPhone.",
    ],
    href: "/money?tab=bills",
  },
  {
    id: "2026-12-22-edit-today",
    date: "2026-12-22",
    title: "Customize Today",
    items: [
      "✏️ Edit Today (bottom of Today): untick any tile to hide it, and use the arrows to put the ones you care about first.",
      "Top 3, the brain dump, the timeline and your tasks always stay. Hidden tiles stay on their own pages.",
      "Your layout is saved to your account, so your phone and computer match. Reset to default puts it back.",
    ],
    href: "/",
  },
  {
    id: "2026-12-21-import-near",
    date: "2026-12-21",
    title: "Imports catch charges that posted late",
    items: [
      "When you import a Rocket Money CSV, a charge on the same card for the same amount within 3 days of one you have is marked “Looks like one you have”, with that one's date and name. That's usually a pending charge that posted under a new date.",
      "Those start unticked, so they aren't added twice. Tick any that really are new.",
      "Overlapping exports still work: a charge that's in the file and already saved is never used as a match, so two real coffees on back-to-back days both count.",
    ],
    href: "/money?tab=spending",
  },
  {
    id: "2026-12-21-home-inventory",
    date: "2026-12-21",
    title: "Home inventory",
    items: [
      "More → 📦 Home inventory: what you own, room by room, with a photo, value and serial number. The list your insurance asks for after a fire, flood or break-in.",
      "Totals per room and for the home, and it points out things missing a value, a photo or a serial number.",
      "Receipts and warranties from Documents can be added in one tap with the price and date filled in.",
      "Download a CSV or print it as a PDF. Private to you; nothing is sent to Claude.",
    ],
    href: "/inventory",
  },
  {
    id: "2026-12-21-pet-sheet",
    date: "2026-12-21",
    title: "Pet-sitter sheet",
    items: [
      "Pets → 🖨️ Sitter sheet: one page for whoever watches your pet, or for an emergency vet visit.",
      "Add the vet and phone, an emergency contact, the microchip number, feeding and quirks. The daily checklist, meds, vaccines and latest weight fill in on their own.",
      "Untick what you'd rather leave off, then print it or save it as a PDF. Nothing is sent to Claude.",
    ],
    href: "/pets",
  },
  {
    id: "2026-12-21-calendar-due",
    date: "2026-12-21",
    title: "Due dates on the Calendar",
    items: [
      "Calendar has a new Renewals & check-ups filter: documents running out, car registration, inspection and insurance, check-ups and pet vaccines, each on the day it's next due.",
      "See when several land in the same week, and tap one to open its page. Turn them off with the chip at the top.",
      "In Week view, trips, birthdays and bills open their page when tapped too.",
    ],
    href: "/calendar",
  },
  {
    id: "2026-12-21-pet-vaccines",
    date: "2026-12-21",
    title: "Pet vaccines & checkups",
    items: [
      "Pets → Vaccines & checkups: rabies, DHPP, bordetella, lepto, a yearly exam and a pet license for dogs; FVRCP and FeLV for cats; or your own.",
      "Pick how often and when it was last done, or copy the next due date from the vet's certificate.",
      "Done ✓ records the day and adds the vet visit. Today shows what's due a month ahead, and Bills & renewals lists it.",
    ],
    href: "/pets",
  },
  {
    id: "2026-12-21-checkups",
    date: "2026-12-21",
    title: "Check-ups due",
    items: [
      "Health → Doctors & visits → Check-ups: every checkup in one list, most urgent first, with when you last went and when the next is due.",
      "Add ones that don't belong to a doctor here: flu shot, tetanus booster, blood work, skin check, or your own, with how often.",
      "Done ✓ records the day you went and starts the clock again. For a doctor it logs the visit and closes Book a checkup.",
      "Today shows Check-ups to book a month ahead, so there's time to get in. Private to you; never sent to Claude.",
    ],
    href: "/health",
  },
  {
    id: "2026-12-21-renewals",
    date: "2026-12-21",
    title: "Renewals & expirations",
    items: [
      "Documents → Renewals: everything that runs out in the next 12 months in one list, car registration, inspection and insurance included.",
      "Set how often something renews (every year, 5 years, 10 years...) and tap Renewed ✓ to roll the date forward. Undo if you tapped by mistake.",
      "Pick how far ahead to be reminded for each one. Passports default to 6 months, other IDs 4.",
      "Quick add for a driver's license, passport, Global Entry, insurance, memberships, licenses, domain names and a lease.",
      "If your passport runs out within 6 months of a planned trip, Documents, Bills & renewals and Today say so.",
      "Today shows a Time to renew card when something enters its reminder window, again two weeks out, and once it runs out.",
    ],
    href: "/documents",
  },
  {
    id: "2026-12-21-new-year-reset",
    date: "2026-12-21",
    title: "New-year reset",
    items: [
      "More → New-year reset: a few minutes, one step at a time. Clear tasks that keep slipping and old Someday items, archive finished projects, and pause habits that aren't working.",
      "With Money set up: see what each bill and subscription costs a year and mark the ones you've cancelled, then set budgets with your 12-month average beside each.",
      "Today offers it from Dec 26 to Jan 14. Skip any step; nothing is sent to Claude.",
    ],
    href: "/reset",
  },
  {
    id: "2026-12-21-tax-pack",
    date: "2026-12-21",
    title: "Tax pack in Money",
    items: [
      "Money → Wrap-up → Tax pack: a year's income by who paid it, possible deductions (charity, medical, education, childcare and more) and spending by category.",
      "A forms-to-gather checklist built from your accounts and income, with boxes to tick off as they arrive.",
      "Download a CSV of every transaction with its tax group, or print it or save it as a PDF for whoever does your taxes. Worked out on your device; never sent to Claude.",
    ],
    href: "/money/taxes",
  },
  {
    id: "2026-12-21-year-in-review",
    date: "2026-12-21",
    title: "Your year in review",
    items: [
      "Recap → Year: tasks and gym days month by month (and your best month), Top 3, focus time, memories, golf rounds and your best score, trips, movies, shows and books, and your most-made recipes.",
      "Habits show how often you kept each one and your longest run of the year.",
      "Money and Health stay off unless you tick Include Money and Health, so it's easy to show someone. Worked out on your device; nothing is sent to Claude.",
    ],
    href: "/recap?view=year",
  },
  {
    id: "2026-12-21-claude-limit",
    date: "2026-12-21",
    title: "A monthly limit for Claude",
    items: [
      "Settings → Claude usage: set a monthly limit and see a bar for how much of it this month's estimate has used.",
      "Today gives you a heads-up at 80%, and again if you go over.",
      "Optional: tick Pause Claude features when I hit it, and brain dumps, screenshots and the other Claude features stop until the 1st (or until you raise the limit).",
    ],
    href: "/settings",
  },
  {
    id: "2026-12-21-money-wrapup",
    date: "2026-12-21",
    title: "Money wrap-up",
    items: [
      "Money → Wrap-up: last month in one place. What you spent and what came in, compared with the month before and your 3-month average.",
      "Budgets you went over, where most of it went, your biggest charges, new subscriptions and price changes, and what to set aside for yearly bills.",
      "Use the arrows to look back at other months. In the first week of a month, Today lets you know it's ready (no amounts there).",
    ],
    href: "/money?tab=wrapup",
  },
  {
    id: "2026-12-21-statement-check",
    date: "2026-12-21",
    title: "Check a statement against Money",
    items: [
      "After you import a card statement, Check against Life Hub lines it up with what Rocket Money already brought in for that card, even when the dates or names differ a little.",
      "See what's on the statement but missing here, what's here but not on the statement (a duplicate, still pending, or the wrong card?), and whether purchases add up.",
      "Ones you already have are unticked in the review, so nothing gets added twice. Pick a different account if Rocket Money calls the card something else.",
    ],
    href: "/money?tab=spending",
  },
  {
    id: "2026-12-21-claude-usage",
    date: "2026-12-21",
    title: "See your Claude usage",
    items: [
      "Settings → Claude usage: tokens and an estimated cost for today and this month, by feature (brain dump, screenshots, meals and so on), plus the last 14 days.",
      "Only the counts are saved, never what was sent. Your Anthropic Console still has the exact bill.",
    ],
    href: "/settings",
  },
  {
    id: "2026-12-21-card-games",
    date: "2026-12-21",
    title: "Card games",
    items: [
      "Play → Card games: Swoop (play the bots or pass the phone around, and run bot-vs-bot simulations) and Golf Card Scores.",
      "Golf scores, names and online 1v1 matches sync with your person; practice games against the computer stay on your phone.",
    ],
    href: "/play?tab=cards",
  },
  {
    id: "2026-12-21-card-statements",
    date: "2026-12-21",
    title: "Import a card statement",
    items: [
      "Money → Spending → Import → 📄 Card statement: pick screenshots or the PDF of a credit card statement.",
      "Claude reads only the files you pick and lists the transactions; you review them like any import (ones you already have are skipped, your category rules apply).",
      "It also shows the balance, minimum and due date, with a button to update that card's balance and due day.",
    ],
    href: "/money?tab=spending",
  },
  {
    id: "2026-12-21-pet-log",
    date: "2026-12-21",
    title: "Barking log and toys & treats",
    items: [
      "Pets → Barking (dogs): log an episode in two taps (what set it off, how bad). See the last 4 weeks by trigger and time of day, and episodes a week.",
      "🌟 Calm win: log the times they stayed quiet when they'd usually bark.",
      "Training plans: add what you're trying and when you started. After a week you see whether barking went down compared with the 3 weeks before.",
      "Pets → Toys & treats: log what you got and how it went (loved it, meh, destroyed it), and see how long things last.",
      "☆ Buy again puts a favorite on your grocery list when it runs out or it's about time. Set a monthly amount for toys and treats; with Money set up, pet store spending adds up there too.",
      "Private to you, and never sent to Claude.",
    ],
    href: "/pets",
  },
  {
    id: "2026-12-21-money-upkeep",
    date: "2026-12-21",
    title: "Money stays up to date",
    items: [
      "Money → Up to date: when you last imported from Rocket Money (how many new, and through what date), and how old your checking and card balances are, with a button for whatever needs it.",
      "Every import is remembered. A file with nothing new can be marked “up to date” too.",
      "A week without an import: Today shows a reminder, and one push goes out at 10 AM (at most once a week, and it counts toward your daily limit). Turn it off on the Money page.",
      "Charges to check, on Spending and Today: a charge well above what you usually pay somewhere, the same amount twice on one day, or a big first charge at a new place. “Looks right” clears it.",
      "Yearly bills: Bills → + Add a yearly bill. You see what to set aside each month (and each paycheck), and one tap keeps a Yearly bills goal in step. The charge itself lands in the forecast in its month.",
      "All worked out on your device. Your money data still never goes to Claude.",
    ],
    href: "/money",
  },
  {
    id: "2026-12-21-subscriptions-rules",
    date: "2026-12-21",
    title: "Subscription finder and category rules",
    items: [
      "Money → Bills → Subscriptions found: repeating charges in your transactions that aren't bills yet, with New and price-increase tags. + Bill adds one; Not one hides it.",
      "It also tells you when a bill's latest charge doesn't match the bill, with one tap to update it.",
      "Change a transaction's category and tick “Always put … in …”: that merchant's other transactions change too, and every import after follows the rule. Money → Spending → Merchant rules lists them.",
      "All worked out on your device. Your money data still never goes to Claude.",
    ],
    href: "/money",
  },
  {
    id: "2026-12-21-restore-and-wins",
    date: "2026-12-21",
    title: "Restore a backup, wins from tasks and dinner ratings",
    items: [
      "Settings → Your data → Restore from a backup: pick a backup zip and it adds back anything that's missing. It never changes or deletes what you already have.",
      "Work → Wins: Work tasks you finished this week show up as wins to add with one tap (or ✕ if it wasn't one). Worked out on your device; nothing is sent.",
      "Whiteboard photos: the review now lists board lines for things you already finished, so you know what to erase.",
      "After ✨ Plan my week, add a “Go grocery shopping” task on a day before the first dinner. Its 🛒 opens the list.",
      "The morning after a planned dinner, Today asks how it was. 👍 or 👎 sets the recipe's stars, and Plan my week leans toward the ones you liked.",
      "Today loads with fewer requests, and checking off a habit no longer reloads a year of history.",
    ],
    href: "/settings#backup",
  },
  {
    id: "2026-12-20-shopping-and-plan",
    date: "2026-12-20",
    title: "Whiteboard photos, Shopping mode and Plan my week",
    items: [
      "Today → brain dump → 📷 Photo: snap your whiteboard (or a notebook page or sticky note) and its to-dos land in the review tray. Things already in your planner are left off, and the photo isn't kept.",
      "Groceries → 🛒 Shopping mode: the list full screen with big rows by aisle, and the screen stays on. Checked things drop into “In the cart”.",
      "Plan → ✨ Plan my week: Claude suggests dinners for the week's open days from your saved recipes (using what's in the fridge, no repeats). Change any pick, then save.",
      "Starting a meeting's notes in Notion now carries over action items still open from last time. Ticking one off still ticks the task.",
      "Work → Week recap → 📝 Save to Notion saves the week to your documents database (saving the same week again replaces it).",
      "Quick taps on routine steps, pet care and grocery checkboxes always save in the right order.",
      "Bigger tap targets on Today, Calendar, Work, Pets, Memories, Goals, Gym and Health.",
    ],
    href: "/meals#groceries",
  },
  {
    id: "2026-12-19-prep-staples-recap",
    date: "2026-12-19",
    title: "Meeting prep, grocery staples and a work week recap",
    items: [
      "Open a Work meeting to see what to cover first: action items still open from last time, and the project's open tasks. Tick them off right there.",
      "The “Meeting soon” notification opens that meeting.",
      "Staples: tap ☆ on a grocery item (or add one under Staples) and it goes back on the list by itself weekly, every 2 weeks or monthly after you check it off.",
      "Add a recipe from a photo of a recipe card or cookbook page, or a screenshot.",
      "Fridge tab: “🛒 Add missing” puts what a recipe still needs on the grocery list.",
      "Work → Week recap: tasks finished, wins, Work meetings and open action items for the week, ready to copy into a status update.",
      "Bigger tap targets on the Review and Trips pages.",
      "Tapping a habit like water quickly several times now counts every tap.",
    ],
    href: "/meals#groceries",
  },
  {
    id: "2026-12-18-meetings-and-groceries",
    date: "2026-12-18",
    title: "Action items from meeting notes, meeting reminders and grocery shortcuts",
    items: [
      "Checkboxes under “Action items” on a Notion meeting notes page the app made come back as tasks (Work ones in the meeting's project). Tick one off in either place and the other follows.",
      "Tap a 1 on 1 meeting to see your topics and start the 1 on 1 page right from it.",
      "Settings → Notifications → Before meetings: a heads-up 5 to 30 minutes before Work meetings (or all of them). It counts toward your daily limit.",
      "Groceries remember where you put things: move something with ⇄ once and it goes there next time.",
      "In the review tray, “🛒 To groceries” sends a line like “Need batteries” to the grocery list instead of making a task.",
      "The 🛒 on a “Get groceries” task opens the list, and a handwritten grocery list on a Pencil page goes to the grocery list too.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-grocery-misc",
    date: "2026-12-17",
    title: "Non-food on the grocery list",
    items: [
      "The grocery list has sections for Household, Personal care, Office & school and Pets, plus Misc for anything else. A dry erase board lands in Office & school.",
      "Tap ⇄ next to something you added to move it to another section.",
    ],
    href: "/meals",
  },
  {
    id: "2026-12-17-grocery-dump",
    date: "2026-12-17",
    title: "Grocery lists in the brain dump",
    items: [
      "Write “Grocery list:” with items under it (or “Groceries: eggs, milk”, or “add eggs to groceries”) and tap Organize. The items go to this week's grocery list instead of becoming tasks.",
      "The review tray suggests a “Get groceries” task for today with the items in its notes. Remove it with ✕ if you don't want it.",
      "Tap ✕ on an item to leave it off. Items already on the list aren't added twice.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-notion-work-pages",
    date: "2026-12-17",
    title: "Meeting notes, 1 on 1s and project docs in Notion",
    items: [
      "Pick your Meeting Notes, 1 on 1 and Document Hub databases in Settings → Notion → Your work pages.",
      "Tap a meeting → “Start notes in Notion” makes a notes page (dated, linked to the meeting's project) with Notes, Decisions and Action items. Tap again to open the same page.",
      "Jot 1 on 1 topics on Work → Wins or with the + button. “Start 1 on 1 page in Notion” puts them on a new page with your wins since last time.",
      "Each project in Work → Projects has an “In Notion” card: its Notion page plus the meeting notes and documents linked to it.",
      "Also fixed: a long win no longer makes the Work page wider than a phone screen.",
    ],
    href: "/work",
  },
  {
    id: "2026-12-17-repeat-days",
    date: "2026-12-17",
    title: "Repeating meetings on several days",
    items: [
      "A meeting can repeat on a few weekdays, like Mon, Wed and Fri, every week or every other week. Pick the days under Repeats.",
      "The Calendar page has a new “Add or fix meetings” section: screenshot import and your repeating meetings, without going to Settings.",
    ],
    href: "/calendar",
  },
  {
    id: "2026-12-17-meeting-tags",
    date: "2026-12-17",
    title: "Tag meetings with Work and a project",
    items: [
      "Tap any meeting on Today or the Calendar to tag it Work (or another area) and pick a project. Every meeting with that name gets the tag.",
      "Tagged meetings show a colored dot, and the project lists them in Work → Projects.",
      "Add a follow-up task right from the meeting. It lands on today in that project, and Work ones go to Notion like your other Work tasks.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-notion-projects-pull",
    date: "2026-12-17",
    title: "All your Notion projects come into Work",
    items: [
      "Every project in your Notion Projects database now shows up in Work, even ones with no tasks yet.",
      "Renaming a project or marking it Done in Notion follows here. A name that already matches (“RTC” and “RTC Project”) keeps your spelling.",
      "Done projects are tucked behind “+ N done” in Work → Projects, and aren't offered in the 📁 chip.",
    ],
    href: "/work",
  },
  {
    id: "2026-12-17-multi-links",
    date: "2026-12-17",
    title: "Easier steps, and waiting on more than one task",
    items: [
      "In a task, type or paste several lines under Steps to add them all at once.",
      "Attach tasks you already have as steps: pick a few from a search list, or start typing one and tap “Attach”. ✕ takes a step back out.",
      "A task can wait on several tasks now. It stays ⏳ until every one of them is done.",
      "While adding new tasks, the “↳ Part of…” chip attaches one to a task you already have.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-group-deadline",
    date: "2026-12-17",
    title: "Deadlines on group headings",
    items: ["“(Wrap all the gifts group) by Dec 23” now drops “group” from the title and puts the deadline on that task. The steps under it don't each get the date."],
    href: "/today",
  },
  {
    id: "2026-12-17-due-dates",
    date: "2026-12-17",
    title: "Due dates for time-sensitive tasks",
    items: [
      "Write “by Friday”, “due 12/24”, “before Christmas Eve” or “by Friday 5pm” in a brain dump and the task gets a deadline.",
      "Tasks show ⏰ Due Fri: amber when it's close, red when it's late. Sooner deadlines sort first.",
      "Use the “＋ Due date” chip before adding, or “Due by” when you open a task.",
      "⏰ Due soon on Today lists deadlines in the next week for tasks planned another day, with “Do today”.",
      "A day-only deadline goes to Notion as a plain date and doesn't send a late-night reminder.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-group-headings",
    date: "2026-12-17",
    title: "Headings become a task with steps",
    items: [
      "Outside Work, a heading like “Wrap all the gifts” (or “(Gifts group)”) becomes a task, and the bullets under it become its steps.",
      "A one-word heading like “Hank” still just goes in brackets after each task.",
      "Lines starting with “=”, “+” or “>” count as bullets too, so a typo doesn't break the list.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-linked-tasks",
    date: "2026-12-17",
    title: "Steps and “waiting on” for tasks",
    items: [
      "Bullets indented under a task become its steps. They sit right under it on Today, and it shows how many are done (☑ 1/2).",
      "Start a line with “then”, or end it with “after”, and it waits on the line before. A waiting task is greyed out with ⏳ until that one is done.",
      "Open any task to add steps, or pick what it's part of and what it's waiting on.",
      "Work steps show in Notion's Parent Task and Sub-Tasks. “Waiting on” stays in Life Hub.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-work-projects",
    date: "2026-12-17",
    title: "Work tasks go in projects, in Notion too",
    items: [
      "Put a project's name on a line above your Work bullets and the tasks go in that project. Change it with the 📁 chip before you add them, or make a new one there.",
      "Projects sync with your Notion Projects database: one Notion doesn't have yet is added there, and a project you set on a task in Notion comes back here.",
      "Work → Projects shows each project's open tasks, and you can tick them off there.",
      "Personal and day-to-day lists work the same as before and never go to Notion.",
    ],
    href: "/work",
  },
  {
    id: "2026-12-17-quick-outline",
    date: "2026-12-17",
    title: "Project lists stay together",
    items: [
      "A plain line over a list (“RTC Project” then bullets) is a heading, not a task, and the whole list takes the heading's area. Outside Work, each bullet gets it in brackets, like “Buy treats (Hank)”.",
      "Bullets indented under a task are its next steps: each is its own task, in the same area, with a note saying which task it's part of.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-quick-organize",
    date: "2026-12-17",
    title: "Lists get organized without Claude",
    items: [
      "Type a plain list (one per line, bullets, or commas) and Organize splits it up right in the app, saving your Claude use for the Pencil and messier notes.",
      "It reads days (tomorrow, Friday), times (at 3pm, by 5) and lengths you type (30m). The length stays blank unless you give one.",
      "Want Claude's take anyway? Tap “Ask Claude instead” above the tasks.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-draft-length",
    date: "2026-12-17",
    title: "Change how long a task takes before adding it",
    items: [
      "After Organize, each suggested task's length (like 60m) is now a chip you can tap to pick another length, or “No length”.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-cards-refresh",
    date: "2026-12-17",
    title: "Cards tile keeps up with Card Vault",
    items: [
      "Ship something in Card Vault, come back to Life Hub, and the Cards tile and its \"Ship …\" task update on their own.",
      "A ↻ button on the tile updates it right away.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-no-doubles",
    date: "2026-12-17",
    title: "Fixed: some tasks showing up twice",
    items: [
      "Tasks the app makes on its own (bills, birthday planning, pet doses, upkeep and so on) could be added twice when the app refreshed while making them, or when two devices opened at once. Now they're made once.",
      "Copies already made that way were removed. If you'd checked one off, the open copy went too.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-17-sidebar",
    date: "2026-12-17",
    title: "A sidebar on bigger screens",
    items: [
      "On a Mac or any wide window, sections now sit in a column on the left instead of a top bar that ran off the screen.",
      "Pages inside a section (like Gym and Habits under Health, or Bills & renewals under Money) show under it when you're there.",
      "iPad and phone stay the same.",
    ],
  },
  {
    id: "2026-12-17-habits",
    date: "2026-12-17",
    title: "Habits & routines",
    items: [
      "Daily habits with streaks, your best run and a month of check-offs (More → Habits & routines). Counts work too, like 8 glasses of water.",
      "Routines: a morning or bedtime checklist that shows on Today when it's time and starts fresh each day.",
    ],
    href: "/habits",
  },
  {
    id: "2026-12-17-focus",
    date: "2026-12-17",
    title: "Focus timer and time log",
    items: [
      "Open a task and tap 15, 25 or 50 min. The timer keeps running as you move around the app, and the time is logged when it ends.",
      "Week and the weekly review show your focus hours by area.",
    ],
    href: "/week",
  },
  {
    id: "2026-12-17-mood",
    date: "2026-12-17",
    title: "Mood & energy check-in",
    items: [
      "Two taps in the evening on Today. Health → Mood shows the last 30 days and how mood lines up with sleep, gym days and busy days. Private, never sent to Claude.",
    ],
    href: "/health#mood",
  },
  {
    id: "2026-12-17-documents",
    date: "2026-12-17",
    title: "Warranties & documents",
    items: [
      "Keep receipts, warranties, manuals, IDs and insurance with a photo or PDF (More → Warranties & documents).",
      "Anything running out shows on Bills & renewals ahead of time.",
    ],
    href: "/documents",
  },
  {
    id: "2026-12-17-recap",
    date: "2026-12-17",
    title: "Monthly recap and backups",
    items: [
      "More → Monthly recap: your month in numbers, with the highlights.",
      "Settings → Your data → Download everything saves a copy of all your data. Today reminds you once a month.",
    ],
    href: "/recap",
  },
  {
    id: "2026-12-17-cook",
    date: "2026-12-17",
    title: "Cook mode",
    items: ["Open a recipe and tap 👩‍🍳 Cook mode: big steps one at a time, the screen stays on, and timers straight from the step."],
    href: "/meals",
  },
  {
    id: "2026-12-17-radar",
    date: "2026-12-17",
    title: "Bills & renewals radar",
    items: [
      "One list of everything due in the next 30 days: bills, subscriptions, car registration and insurance, car upkeep, med refills and monthly pet meds (More → Bills & renewals).",
      "Today shows what's due this week. It's all worked out on your device; none of it is sent anywhere.",
    ],
    href: "/radar",
  },
  {
    id: "2026-12-17-plan-week",
    date: "2026-12-17",
    title: "Plan the week",
    items: [
      "A Sunday page for the week ahead: the week's 3, each day at a glance (busy days, trips, meetings, gym, dinners) and a day for Someday and slipping tasks.",
      "On the weekend, Today reminds you until next week has its 3.",
    ],
    href: "/plan",
  },
  {
    id: "2026-12-17-quick-add",
    date: "2026-12-17",
    title: "Quick add from anywhere",
    items: ["The green + in the corner (or N on a keyboard) adds a task, an event, a grocery or a Someday idea without leaving the screen you're on."],
  },
  {
    id: "2026-12-17-calendar",
    date: "2026-12-17",
    title: "Calendar: week view, your own events, busy days",
    items: [
      "Week view: the hours of every day side by side. Drag a task to another day or time.",
      "+ Event adds your own events: one-off, daily, weekly, monthly or yearly. They show on Today and the brain dump plans around them.",
      "Move a task on the month by tapping Move and then a day, on iPhone too.",
      "Busy and Packed marks on days with lots planned, and Today warns you the day before a packed one.",
    ],
    href: "/calendar",
  },
  {
    id: "2026-12-17-us",
    date: "2026-12-17",
    title: "Us: a space for the two of you",
    items: [
      "Pair up with an invite code (More → Us). Only what's in Us is shared; nothing else of yours is.",
      "Plans with a day land on both your calendars. Date ideas with 🎲 Surprise me, a who's-handling-it list, and countdowns to anniversaries and birthdays.",
      "Today shows what's coming up for you two.",
    ],
    href: "/us",
  },
  {
    id: "2026-12-17-trip-countdown",
    date: "2026-12-17",
    title: "Trips: countdown, travel days, pack like last time",
    items: [
      "Today counts down to a trip in the next 30 days with how much is packed, then shows Day 2 of 5 while you're away.",
      "Set when you leave and head home: it blocks out your timeline, and trip days show as ✈️ on your calendar.",
      "Copy what you packed for a past trip into the new one.",
    ],
    href: "/trips",
  },
  {
    id: "2026-12-17-sleep-steps",
    date: "2026-12-17",
    title: "Sleep & steps from Apple Health",
    items: [
      "Health → Sleep & steps: last night's sleep (with deep and REM), steps and resting heart rate, plus the last 14 days.",
      "Your iPhone sends it with the same connection as Gym's Apple Fitness: add a Health Metrics automation in Health Auto Export.",
      "Private to you, never sent to Claude.",
    ],
    href: "/health",
  },
  {
    id: "2026-12-17-skip-meeting",
    date: "2026-12-17",
    title: "Skip or move one repeating meeting",
    items: [
      "Tap a ↻ meeting on the Today timeline: skip just that one, or give it a different time that day.",
      "Settings → Calendars → Repeating meetings: skip a coming day like a holiday, and undo a skip.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-16-car-receipt",
    date: "2026-12-16",
    title: "Car: snap the shop receipt",
    items: [
      "On the Car page, tap 🧾 Add a shop receipt and take a photo of the invoice, or pick the PDF.",
      "Check what was read: oil changes, rotations, filters and the like reset that job, an inspection moves a year out, and everything is logged with its price.",
      "The mileage on the receipt updates your car. Only the receipt goes to Claude.",
    ],
    href: "/car",
  },
  {
    id: "2026-12-16-repeat-meetings",
    date: "2026-12-16",
    title: "Repeating meetings from a screenshot",
    items: [
      "When you check a calendar screenshot, each meeting has ↻ Repeats: every weekday, weekly, every other week, or monthly.",
      "A repeating meeting fills in the next 8 weeks on your timeline and keeps going, so one screenshot is enough.",
      "Claude suggests Repeats when it sees the repeat icon or a title like [Daily]. Uploading the same day again won't double it.",
      "Change or remove one in Settings → Calendars → Repeating meetings.",
    ],
    href: "/settings",
  },
  {
    id: "2026-12-16-search",
    date: "2026-12-16",
    title: "Search everything",
    items: [
      "Find anything in the app from one box: tasks, lists, people, recipes, the fridge, trips, workouts, the car, bills and more.",
      "iPad: the 🔍 in the top bar, or ⌘K. Phone: the box at the top of More, or add Search as a phone tab.",
      "Only your own stuff, searched in your browser.",
    ],
    href: "/search",
  },
  {
    id: "2026-12-16-car",
    date: "2026-12-16",
    title: "Car",
    items: [
      "Oil changes, tire rotations, filters and more by miles or time; when one's due it shows on Today.",
      "Registration, inspection and insurance reminders two weeks ahead.",
      "Log repairs, gas and fees to see what the car costs you this year, plus your car payment and insurance from Money.",
      "Find it from Home or More.",
    ],
    href: "/car",
  },
  {
    id: "2026-12-15-gym-recovery",
    date: "2026-12-15",
    title: "Gym: sauna, steam & your gym's app",
    items: [
      "Log sauna, steam room, cold plunge and hot tub sessions with a one-tap time. They're tracked under Recovery and don't count toward your workout goal.",
      "📷 Screenshot your visit history or bookings in Sports Core (or any gym app) and Gym adds the visits; upcoming bookings go on Today. Claude reads only the screenshot you pick.",
    ],
    href: "/gym",
  },
  {
    id: "2026-12-15-gym-apple",
    date: "2026-12-15",
    title: "Gym ⌚ Apple Fitness",
    items: [
      "Workouts from your Apple Watch or iPhone can show up in Gym by themselves, with minutes, miles, calories and heart rate.",
      "If you already logged it, Apple's numbers are added to yours. A strength workout on a routine day checks off that day's Gym task.",
      "Set it up in Gym → Log → Apple Fitness.",
    ],
    href: "/gym",
  },
  {
    id: "2026-12-15-gym",
    date: "2026-12-15",
    title: "Gym",
    items: [
      "Log workouts: lifts with sets, reps and weight, plus runs, walks, rides, swims and classes.",
      "Routines on set days put “Gym: …” on Today. Check it off, or start it on the Gym page and log your sets.",
      "See what you did last time, 🏆 badges for new bests, and a progress line for each lift.",
      "A weekly goal with a streak, shown on Today once you start using Gym.",
      "Your share of the membership comes from your gym bill in Money.",
      "Find it from Health or More. Private to you.",
    ],
    href: "/gym",
  },
  {
    id: "2026-12-15-someday-hold",
    date: "2026-12-15",
    title: "Tidier Someday",
    items: ["Someday no longer shows a Delete button on every task. Press and hold a task (or swipe it left) to delete it, or tap Edit to show Delete on all of them."],
    href: "/week",
  },
  {
    id: "2026-12-15-ship-delete",
    date: "2026-12-15",
    title: "Fix: deleting a Ship reminder",
    items: ["Deleting a “Ship …” card task now removes it for good. Before, it came back the next time Today loaded. If you shipped the card, tap Done instead: that marks it Shipped in Card Vault."],
  },
  {
    id: "2026-12-15-health",
    date: "2026-12-15",
    title: "Health",
    items: [
      "Doctors & visits: appointments go on Today with a reminder, and “Book a checkup” shows up when one is due.",
      "Meds & vitamins: doses on Today, Took it, and a refill reminder when you're running low.",
      "Log: symptoms, sick days, injuries, mood and numbers like weight or blood pressure, with how long things lasted.",
      "Info card: allergies, conditions, insurance and emergency contacts in one place.",
      "Private to you and never sent to Claude.",
    ],
    href: "/health",
  },
  {
    id: "2026-12-15-help",
    date: "2026-12-15",
    title: "Help, What's new, and the Fridge tab",
    items: [
      "❓ Help: how to use each screen. Every page links to its section at the bottom.",
      "✨ What's new: this page. A note shows up when there's an update you haven't seen.",
      "Meals: the fridge has its own Fridge tab, so it's easy to see what food you have.",
    ],
    href: "/help",
  },
  {
    id: "2026-12-15-apple-calendar",
    date: "2026-12-15",
    title: "Apple Calendar",
    items: [
      "Settings → Calendars → + Apple Calendar (iCloud): paste a Public Calendar link and your events keep themselves up to date.",
      "Or 📷 Apple Calendar screenshot: take a screenshot in Day or list view and check the events before saving.",
    ],
    href: "/settings",
  },
  {
    id: "2026-12-15-ui",
    date: "2026-12-15",
    title: "Swipes, Undo and your own phone tabs",
    items: [
      "Swipe a task right to finish it, or all the way left to move it to tomorrow. Undo shows for 5 seconds.",
      "Settings → Phone tabs: pick the three tabs in the middle of your phone's bottom bar.",
      "Today's timeline is a compact window by default; tap Whole day to see every hour.",
      "Finishing your Top 3 gets a small celebration.",
    ],
    href: "/today",
  },
  {
    id: "2026-12-15-calendar-pets",
    date: "2026-12-15",
    title: "Calendar and Pets",
    items: [
      "Calendar: a month view of tasks, events, trips, birthdays and bills. Tap a day to see or add things.",
      "Pets: a page for every pet, dogs and cats, each with its own checklist, meds, vet visits and weight.",
    ],
    href: "/calendar",
  },
  {
    id: "2026-12-15-house",
    date: "2026-12-15",
    title: "House hunting",
    items: ["A buying checklist, homes you're watching and what each would cost a month."],
    href: "/house",
  },
  {
    id: "2026-12-14-life",
    date: "2026-12-14",
    title: "Meals, Home, Play, Personal and more",
    items: [
      "Meals: recipes, the week's plan, a grocery list that builds itself and what's in the fridge.",
      "Home: a cleaning and upkeep schedule, a few minutes a day.",
      "Play: daily puzzle games with streaks.",
      "Personal: journal, Watch & read, and Trips.",
      "Memories, People, Money, Work and the Pencil page.",
    ],
  },
  {
    id: "2026-12-14-lists",
    date: "2026-12-14",
    title: "Lists, notifications and calendars",
    items: [
      "Lists: checklists like Apple Notes, with reminders and repeating items.",
      "Notifications from the Home Screen app, at most 4 a day.",
      "Siri quick-add, weather, and your calendars on the timeline.",
    ],
  },
];

export const NEWS_SEEN_KEY = "lifehub:news-seen";
export const NEWS_EVENT = "lifehub:news-seen";

export function markNewsSeen() {
  localStorage.setItem(NEWS_SEEN_KEY, NEWS[0].id);
  window.dispatchEvent(new Event(NEWS_EVENT));
}

/** Updates newer than the one last seen on this device. A first visit shows just the latest. */
export function unseenNews(seen: string | null): NewsItem[] {
  if (!seen) return NEWS.slice(0, 1);
  const i = NEWS.findIndex((n) => n.id === seen);
  return i === -1 ? NEWS.slice(0, 1) : NEWS.slice(0, i);
}
