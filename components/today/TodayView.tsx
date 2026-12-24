"use client";
import { MoveTile } from "@/components/moving/MoveTile";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useData } from "@/components/DataProvider";
import { IconFocus, IconMoon } from "@/components/icons";
import { GoalsTile, SlippingTile, WeekTile } from "@/components/tiles/Tiles";
import { CardsTile } from "@/components/cards/CardsTile";
import { GymTile } from "@/components/gym/GymTile";
import { TripTile } from "@/components/trips/TripTile";
import { TomorrowTile } from "@/components/calendar/TomorrowTile";
import { PlanNudgeTile } from "@/components/plan/PlanNudgeTile";
import { RadarTile } from "@/components/radar/RadarTile";
import { HabitsTile } from "@/components/habits/HabitTiles";
import { CheckinTile } from "@/components/mood/CheckinTile";
import { BackupNudge } from "@/components/backup/BackupNudge";
import { UsTile } from "@/components/us/UsTile";
import { HankTile } from "@/components/hank/HankTile";
import { DinnerRateTile } from "@/components/meals/DinnerRateTile";
import { MoneyNudgeTile } from "@/components/money/MoneyNudgeTile";
import { MoneyWrapTile } from "@/components/money/MoneyWrapTile";
import { ClaudeLimitTile } from "@/components/settings/ClaudeLimitTile";
import { ResetTile } from "@/components/reset/ResetTile";
import { RenewalsTile } from "@/components/documents/RenewalsTile";
import { CheckupsTile } from "@/components/health/CheckupsTile";
import { PetShotsTile } from "@/components/hank/PetShotsTile";
import { OnThisDayTile } from "@/components/memories/OnThisDayTile";
import { PeopleTile } from "@/components/people/PeopleTile";
import { PlayTile } from "@/components/play/PlayTile";
import { WeatherStrip } from "@/components/weather/WeatherStrip";
import { placed, type TileId } from "@/lib/today-layout";
import { ctMinutesOf, longDate } from "@/lib/time";
import type { Task } from "@/lib/types";
import { BrainDump } from "./BrainDump";
import { DueSoon } from "./DueSoon";
import { EditToday } from "./EditToday";
import { FocusMode } from "./FocusMode";
import { Shutdown } from "./Shutdown";
import { TaskList } from "./TaskList";
import { TaskSheet } from "./TaskSheet";
import { Timeline } from "./Timeline";
import { WorkDay } from "./WorkDay";
import { Top3 } from "./Top3";
import { WeekPriorities } from "./WeekPriorities";
import { useTodayLayout } from "./useTodayLayout";

/** null until known (server render and hydration), so a tile placed by screen width mounts once, in its real spot. */
function useMediaQuery(query: string): boolean | null {
  return useSyncExternalStore(
    (on) => {
      const mq = matchMedia(query);
      mq.addEventListener("change", on);
      return () => mq.removeEventListener("change", on);
    },
    () => matchMedia(query).matches,
    () => null,
  );
}

export function TodayView() {
  const { today, dayPlan, tasks, slipping } = useData();
  const [openId, setOpenId] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const [shutdown, setShutdown] = useState(false);
  const [evening, setEvening] = useState(false);
  const wide = useMediaQuery("(min-width: 1024px)");
  const { layout, save, synced } = useTodayLayout();
  const [editing, setEditing] = useState(false);
  const tile = (id: TileId) => {
    switch (id) {
      case "due": return <DueSoon key={id} />;
      case "habits": return <HabitsTile key={id} />;
      case "checkin": return <CheckinTile key={id} />;
      case "plan": return <PlanNudgeTile key={id} />;
      case "dinner": return <DinnerRateTile key={id} />;
      case "money-nudge": return <MoneyNudgeTile key={id} />;
      case "money-wrap": return <MoneyWrapTile key={id} />;
      case "claude-limit": return <ClaudeLimitTile key={id} />;
      case "reset": return <ResetTile key={id} />;
      case "renewals": return <RenewalsTile key={id} />;
      case "checkups": return <CheckupsTile key={id} />;
      case "pet-shots": return <PetShotsTile key={id} />;
      case "tomorrow": return <TomorrowTile key={id} />;
      case "radar": return <RadarTile key={id} />;
      case "weather": return <WeatherStrip key={id} />;
      case "people": return <PeopleTile key={id} />;
      case "us": return <UsTile key={id} />;
      case "trip": return <TripTile key={id} />;
      case "move": return <MoveTile key={id} />;
      case "pets": return <HankTile key={id} />;
      case "gym": return <GymTile key={id} />;
      case "play": return <PlayTile key={id} />;
      case "cards": return <CardsTile key={id} />;
      case "backup": return <BackupNudge key={id} />;
      case "on-this-day": return <OnThisDayTile key={id} />;
      case "goals": return <GoalsTile key={id} />;
      case "week": return <WeekTile key={id} />;
      case "slipping": return <SlippingTile key={id} onOpen={(t) => setOpenId(t.id)} />;
    }
  };
  // Until the layout is known nothing mounts, so a hidden tile never flashes (or loads its data).
  const where = layout ? placed(layout) : null;
  // Wide screens keep the reflective tiles under the timeline so the columns stay even; phones get one list.
  const right = where ? (wide === true ? where.main : where.all) : [];
  const reflect = where && wide === true ? where.reflect.map(tile) : null;

  useEffect(() => {
    const check = () => setEvening(ctMinutesOf(new Date()) >= 16 * 60 + 30);
    check();
    const id = setInterval(check, 60_000);
    return () => clearInterval(id);
  }, []);

  const open = (t: Task) => setOpenId(t.id);
  const openTask = openId ? (tasks.find((t) => t.id === openId) ?? slipping.find((t) => t.id === openId) ?? null) : null;

  return (
    <div>
      <header className="mb-4 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Today</h1>
          {/* Phones get the short date so it stays on one line beside the buttons. */}
          <p className="truncate text-stone-500">
            <span className="sm:hidden">
              {new Date(today + "T12:00:00Z").toLocaleDateString("en-US", {
                timeZone: "UTC",
                weekday: "short",
                month: "short",
                day: "numeric",
              })}
            </span>
            <span className="hidden sm:inline">{longDate(today)}</span>
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button className="btn-outline" onClick={() => setFocus(true)} aria-label="Focus mode">
            <IconFocus width={18} height={18} />
            <span className="hidden sm:inline">Focus</span>
          </button>
          <button
            className={dayPlan?.shutdown_done ? "btn-ghost" : evening ? "btn-primary" : "btn-outline"}
            onClick={() => setShutdown(true)}
          >
            <IconMoon width={18} height={18} />
            {dayPlan?.shutdown_done ? "Day closed" : "Shutdown"}
          </button>
        </div>
      </header>

      {/* Phone: Top 3 → dump → timeline → list → tiles.  iPad landscape / desktop: two columns. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Top3 onOpen={open} />
          <WeekPriorities />
          {wide === false && <BrainDump />}
          <WorkDay />
          <Timeline onOpen={open} />
          {/* Wide screens: the reflective tiles sit under the timeline so the columns stay even. */}
          {reflect}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {wide === true && <BrainDump />}
          <TaskList onOpen={open} />
          {wide !== null && right.map(tile)}
          {layout && (
            <button type="button" className="btn-ghost self-center text-sm text-stone-500" onClick={() => setEditing(true)}>
              ✏️ Edit Today
            </button>
          )}
        </div>
      </div>

      <TaskSheet task={openTask} onClose={() => setOpenId(null)} />
      <Shutdown open={shutdown} onClose={() => setShutdown(false)} />
      {focus && <FocusMode onExit={() => setFocus(false)} />}
      {editing && layout && <EditToday layout={layout} save={(l) => void save(l)} synced={synced} onClose={() => setEditing(false)} />}
    </div>
  );
}
