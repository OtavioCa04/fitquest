import { describe, expect, it } from "vitest";
import { buildHeatmap, heatmapSummary, weekdayIndex } from "./heatmap";

describe("heatmap", () => {
  it("usa segunda como primeiro dia da semana", () => {
    expect(weekdayIndex("2026-11-02")).toBe(0); // segunda
    expect(weekdayIndex("2026-11-08")).toBe(6); // domingo
  });

  it("termina na semana de hoje e marca dias futuros", () => {
    const columns = buildHeatmap([], "2026-11-05", 4); // quinta
    expect(columns).toHaveLength(4);
    const last = columns[3];
    expect(last[0].date).toBe("2026-11-02");
    expect(last[3]).toMatchObject({ date: "2026-11-05", future: false });
    expect(last[4]).toMatchObject({ date: "2026-11-06", future: true });
    expect(columns[0][0].date).toBe("2026-10-12");
  });

  it("soma treinos do mesmo dia e calcula o nivel", () => {
    const workouts = [
      { date: "2026-11-03", xp: 50 },
      { date: "2026-11-03", xp: 75 },
      { date: "2026-11-04", xp: 25 },
      { date: "2026-01-01", xp: 25 }, // fora da janela
    ];
    const columns = buildHeatmap(workouts, "2026-11-05", 2);
    const week = columns[1];
    expect(week[1]).toMatchObject({ count: 2, xp: 125, level: 2 });
    expect(week[2]).toMatchObject({ count: 1, level: 1 });
    expect(heatmapSummary(columns)).toEqual({ activeDays: 2, workouts: 3 });
  });
});
