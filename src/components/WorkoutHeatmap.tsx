import { useMemo, useState } from "react";
import { CalendarDays } from "lucide-react";
import { buildHeatmap, HEATMAP_WEEKS, HeatmapDay, heatmapSummary } from "../heatmap";
import type { Workout } from "../types";

const LEVEL_CLASSES = [
  "bg-[#26252a]",
  "bg-[#00e676]/30",
  "bg-[#00e676]/55",
  "bg-[#00e676]/80",
  "bg-[#00e676] shadow-[0_0_8px_rgba(0,230,118,0.6)]",
];

const WEEKDAY_LABELS = ["S", "", "Q", "", "S", "", "D"];

function formatDay(date: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    ...options,
  });
}

function describeDay(day: HeatmapDay) {
  const label = formatDay(day.date, { weekday: "short", day: "numeric", month: "short" });
  if (day.count === 0) return day.frozen ? `${label}: sequencia protegida` : `${label}: sem treino`;
  const workouts = day.count === 1 ? "1 treino" : `${day.count} treinos`;
  return `${label}: ${workouts}, +${day.xp} XP`;
}

const FROZEN_CLASS = "bg-[#7fd8ff]/60";

export function WorkoutHeatmap({
  workouts,
  frozenDates = [],
  today,
}: {
  workouts: Workout[];
  frozenDates?: string[];
  today: string;
}) {
  const columns = useMemo(
    () => buildHeatmap(workouts, today, HEATMAP_WEEKS, frozenDates),
    [workouts, today, frozenDates],
  );
  const summary = heatmapSummary(columns);
  const [selected, setSelected] = useState<HeatmapDay | null>(null);

  // Nome do mes em cima da semana em que ele comeca.
  const monthStarts = columns.map((column) => column.find((day) => day.date.endsWith("-01")));
  const monthLabels = columns.map((column, index) => {
    const first = monthStarts[index];
    if (first) return formatDay(first.date, { month: "short" });
    // A primeira coluna so ganha nome se o proximo mes nao comecar logo em seguida.
    if (index === 0 && !monthStarts[1] && !monthStarts[2])
      return formatDay(column[0].date, { month: "short" });
    return "";
  });

  return (
    <section className="mb-10 rounded-3xl border border-[#353437] bg-[#1c1b1d] p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-black uppercase">
          <CalendarDays size={20} className="text-[#00e676]" /> Seu calendario
        </h3>
        <p className="text-right text-xs font-bold text-[#bacbb9]">
          <span className="text-[#00e676]">{summary.activeDays}</span> dias ativos
          <br />
          ultimas {columns.length} semanas
        </p>
      </div>

      <div className="flex gap-1">
        <div className="grid grid-rows-[repeat(8,minmax(0,1fr))] gap-1 pr-1 text-[9px] font-bold text-[#6f7570]">
          <span />
          {WEEKDAY_LABELS.map((label, index) => (
            <span key={index} className="flex items-center leading-none">
              {label}
            </span>
          ))}
        </div>
        <div className="grid flex-1 grid-flow-col grid-cols-[repeat(16,minmax(0,1fr))] gap-1">
          {columns.map((column, index) => (
            <div key={column[0].date} className="grid grid-rows-[repeat(8,minmax(0,1fr))] gap-1">
              <span className="truncate text-[9px] font-bold lowercase leading-none text-[#6f7570]">
                {monthLabels[index].replace(".", "")}
              </span>
              {column.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  disabled={day.future}
                  title={day.future ? undefined : describeDay(day)}
                  aria-label={day.future ? undefined : describeDay(day)}
                  onClick={() => setSelected(day)}
                  className={`aspect-square w-full rounded-[3px] ${
                    day.future
                      ? "invisible"
                      : day.count === 0 && day.frozen
                        ? FROZEN_CLASS
                        : LEVEL_CLASSES[day.level]
                  } ${
                    selected?.date === day.date
                      ? "ring-2 ring-[#ffdb3c]"
                      : day.date === today
                        ? "ring-1 ring-white/70"
                        : ""
                  }`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-xs font-bold text-[#bacbb9]">
        <p className="min-h-4">{selected ? describeDay(selected) : "Toque em um dia"}</p>
        <div className="flex shrink-0 items-center gap-1">
          <span>Menos</span>
          {LEVEL_CLASSES.map((classes, level) => (
            <span key={level} className={`h-3 w-3 rounded-[3px] ${classes}`} />
          ))}
          <span>Mais</span>
        </div>
      </div>
    </section>
  );
}
