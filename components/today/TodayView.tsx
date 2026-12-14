"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { IconFocus, IconMoon } from "@/components/icons";
import { GoalsTile, SlippingTile, WeekTile } from "@/components/tiles/Tiles";
import { HankTile } from "@/components/hank/HankTile";
import { OnThisDayTile } from "@/components/memories/OnThisDayTile";
import { PeopleTile } from "@/components/people/PeopleTile";
import { WeatherStrip } from "@/components/weather/WeatherStrip";
import { ctMinutesOf, longDate } from "@/lib/time";
import type { Task } from "@/lib/types";
import { useHydrated } from "@/lib/useHydrated";
import { BrainDump } from "./BrainDump";
import { FocusMode } from "./FocusMode";
import { Shutdown } from "./Shutdown";
import { TaskList } from "./TaskList";
import { TaskSheet } from "./TaskSheet";
import { Timeline } from "./Timeline";
import { Top3 } from "./Top3";
import { WeekPriorities } from "./WeekPriorities";

function useMediaQuery(query: string) {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

export function TodayView() {
  const { today, dayPlan, tasks, slipping } = useData();
  const [openId, setOpenId] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const [shutdown, setShutdown] = useState(false);
  const [evening, setEvening] = useState(false);
  const wide = useMediaQuery("(min-width: 1024px)");
  // The static HTML was built on another day: show the date only once on the device.
  const hydrated = useHydrated();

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
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Today</h1>
          <p className="text-stone-500">{hydrated ? longDate(today) : "\u00a0"}</p>
        </div>
        <div className="flex gap-2">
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
          {!wide && <BrainDump />}
          <Timeline onOpen={open} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {wide && <BrainDump />}
          <TaskList onOpen={open} />
          <WeatherStrip />
          <PeopleTile />
          <HankTile />
          <OnThisDayTile />
          <GoalsTile />
          <WeekTile />
          <SlippingTile onOpen={open} />
        </div>
      </div>

      <TaskSheet task={openTask} onClose={() => setOpenId(null)} />
      <Shutdown open={shutdown} onClose={() => setShutdown(false)} />
      {focus && <FocusMode onExit={() => setFocus(false)} />}
    </div>
  );
}
