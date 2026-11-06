import { describe, expect, it } from "vitest";
import {
  DAILY_POOL,
  WEEKLY_POOL,
  WEEKLY_PREFIX,
  buildDailyMissions,
  buildWeeklyChallenges,
  dailyMissionTemplates,
  pickRotating,
  workoutMinutes,
} from "./missions";

function workout(date: string, extra: Partial<Record<string, string>> = {}) {
  return {
    date,
    type: "Corrida",
    detail: "5 km",
    intensity: "Moderado",
    startTime: "07:00",
    endTime: "07:50",
    ...extra,
  };
}

describe("rotacao de missoes", () => {
  it("e reprodutivel: mesma data, mesmas missoes", () => {
    expect(dailyMissionTemplates("2026-11-06").map((m) => m.id)).toEqual(
      dailyMissionTemplates("2026-11-06").map((m) => m.id),
    );
  });

  it("sempre tem o treino do dia mais 2 missoes sem repetir", () => {
    for (const date of ["2026-11-01", "2026-11-02", "2026-11-03", "2026-12-25"]) {
      const ids = dailyMissionTemplates(date).map((m) => m.id);
      expect(ids[0]).toBe("daily-workout");
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(3);
    }
  });

  it("varia ao longo dos dias", () => {
    const combos = new Set<string>();
    for (let day = 1; day <= 28; day += 1) {
      const date = `2026-02-${String(day).padStart(2, "0")}`;
      combos.add(dailyMissionTemplates(date).map((m) => m.id).join(","));
    }
    expect(combos.size).toBeGreaterThan(10);
    // E todas as missoes do pool aparecem em algum momento do mes.
    const seen = new Set([...combos].flatMap((combo) => combo.split(",")));
    expect(DAILY_POOL.every((m) => seen.has(m.id))).toBe(true);
  });

  it("pickRotating nao inventa nem repete itens", () => {
    const picked = pickRotating([1, 2, 3, 4, 5], "x", 3);
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
    expect(picked.every((item) => [1, 2, 3, 4, 5].includes(item))).toBe(true);
  });
});

describe("progresso das missoes", () => {
  it("calcula a duracao do treino", () => {
    expect(workoutMinutes(workout("2026-11-06"))).toBe(50);
    expect(workoutMinutes({ ...workout("2026-11-06"), start_time: "18:00:00", end_time: "19:30:00" })).toBe(90);
  });

  it("missoes do dia so contam treinos de hoje", () => {
    const missions = buildDailyMissions([workout("2026-11-05")], "2026-11-06");
    expect(missions.find((m) => m.id === "daily-workout")).toMatchObject({ progress: 0, completed: false });
    const done = buildDailyMissions([workout("2026-11-06")], "2026-11-06");
    expect(done.find((m) => m.id === "daily-workout")?.completed).toBe(true);
  });

  it("desafios da semana somam de segunda a domingo e usam prefixo proprio", () => {
    const workouts = [
      workout("2026-11-01"), // domingo da semana anterior: nao conta
      workout("2026-11-02"),
      workout("2026-11-04", { intensity: "Intenso", type: "Bike", detail: "10 km" }),
      workout("2026-11-06"),
    ];
    const challenges = buildWeeklyChallenges(workouts, "2026-11-06");
    expect(challenges).toHaveLength(2);
    for (const challenge of challenges) {
      expect(challenge.id.startsWith(WEEKLY_PREFIX)).toBe(true);
      const template = WEEKLY_POOL.find((t) => WEEKLY_PREFIX + t.id === challenge.id)!;
      const expected: Record<string, number> = {
        "week-4-days": 3,
        "week-5-days": 3,
        "week-15-km": 20,
        "week-3-intense": 1,
        "week-180-min": 150,
        "week-3-types": 2,
      };
      expect(challenge.progress).toBe(expected[template.id]);
    }
  });

  it("a semana inteira tem os mesmos desafios", () => {
    const monday = buildWeeklyChallenges([], "2026-11-02").map((m) => m.id);
    const sunday = buildWeeklyChallenges([], "2026-11-08").map((m) => m.id);
    expect(monday).toEqual(sunday);
  });
});
