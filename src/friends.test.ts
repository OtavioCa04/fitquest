import { describe, expect, it } from "vitest";
import { normalizeHandle, sortRanking, weekRange } from "./friends";

describe("ranking semanal", () => {
  it("usa a semana de segunda a domingo", () => {
    expect(weekRange("2026-11-06")).toEqual({ start: "2026-11-02", end: "2026-11-08" }); // sexta
    expect(weekRange("2026-11-02")).toEqual({ start: "2026-11-02", end: "2026-11-08" }); // segunda
    expect(weekRange("2026-11-08")).toEqual({ start: "2026-11-02", end: "2026-11-08" }); // domingo
    expect(weekRange("2026-01-01")).toEqual({ start: "2025-12-29", end: "2026-01-04" }); // virada de ano
  });

  it("ordena por XP, depois treinos, depois nome", () => {
    const rows = [
      { id: 1, name: "Bia", username: "@bia", weeklyXp: 100, workouts: 2 },
      { id: 2, name: "Ana", username: "@ana", weeklyXp: 100, workouts: 2 },
      { id: 3, name: "Caio", username: "@caio", weeklyXp: 300, workouts: 1 },
      { id: 4, name: "Duda", username: "@duda", weeklyXp: 100, workouts: 3 },
    ];
    expect(sortRanking(rows).map((row) => row.name)).toEqual(["Caio", "Duda", "Ana", "Bia"]);
  });

  it("normaliza o @usuario", () => {
    expect(normalizeHandle("  joao ")).toBe("@joao");
    expect(normalizeHandle("@@joao")).toBe("@joao");
    expect(() => normalizeHandle("")).toThrow();
    expect(() => normalizeHandle(42)).toThrow();
  });
});
