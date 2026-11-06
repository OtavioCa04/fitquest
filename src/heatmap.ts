import { addDays } from "./achievements";

export interface HeatmapDay {
  date: string;
  count: number;
  xp: number;
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
  frozen: boolean;
}

export const HEATMAP_WEEKS = 16;

// 0 = segunda ... 6 = domingo (semana comeca na segunda, como no Brasil).
export function weekdayIndex(date: string) {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function levelFor(count: number): HeatmapDay["level"] {
  if (count <= 0) return 0;
  if (count >= 4) return 4;
  return count as 1 | 2 | 3;
}

// Monta as colunas (semanas) do calendario estilo GitHub. A ultima coluna e a
// semana de hoje; os dias depois de hoje vem marcados como future.
export function buildHeatmap(
  workouts: { date: string; xp: number }[],
  today: string,
  weeks = HEATMAP_WEEKS,
  frozenDates: string[] = [],
) {
  const frozen = new Set(frozenDates);
  const byDate = new Map<string, { count: number; xp: number }>();
  for (const workout of workouts) {
    const entry = byDate.get(workout.date) ?? { count: 0, xp: 0 };
    entry.count += 1;
    entry.xp += workout.xp;
    byDate.set(workout.date, entry);
  }

  const start = addDays(today, -weekdayIndex(today) - (weeks - 1) * 7);
  const columns: HeatmapDay[][] = [];
  for (let week = 0; week < weeks; week += 1) {
    const column: HeatmapDay[] = [];
    for (let day = 0; day < 7; day += 1) {
      const date = addDays(start, week * 7 + day);
      const future = date > today;
      const entry = future ? undefined : byDate.get(date);
      column.push({
        date,
        count: entry?.count ?? 0,
        xp: entry?.xp ?? 0,
        level: levelFor(entry?.count ?? 0),
        future,
        frozen: !future && frozen.has(date),
      });
    }
    columns.push(column);
  }
  return columns;
}

export function heatmapSummary(columns: HeatmapDay[][]) {
  const days = columns.flat().filter((day) => !day.future);
  return {
    activeDays: days.filter((day) => day.count > 0).length,
    workouts: days.reduce((sum, day) => sum + day.count, 0),
  };
}
