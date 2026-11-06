import { describe, expect, it, vi } from "vitest";
import {
  addDays,
  buildAchievements,
  buildDailyMissions,
  calculateStreak,
  isValidTimezone,
  todayInTimezone,
} from "./achievements";
import { hashPassword, verifyPassword } from "./auth";
import type { WorkoutRow } from "./server-types";

function workout(date: string): WorkoutRow {
  return {
    id: 1,
    user_id: 1,
    type: "Corrida",
    date,
    start_time: "08:00",
    end_time: "09:00",
    intensity: "Moderado",
    detail: "5 km",
    xp: 50,
    created_at: new Date(`${date}T09:00:00`),
  };
}

describe("calculateStreak", () => {
  it("returns 0 for an empty list", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-05T12:00:00"));
    expect(calculateStreak([])).toBe(0);
    vi.useRealTimers();
  });

  it("returns 1 for a workout today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-05T12:00:00"));
    expect(calculateStreak([workout("2026-06-05")])).toBe(1);
    vi.useRealTimers();
  });

  it("returns 2 for workouts yesterday and today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-05T12:00:00"));
    expect(calculateStreak([workout("2026-06-04"), workout("2026-06-05")])).toBe(2);
    vi.useRealTimers();
  });

  it("keeps the streak when the last workout was yesterday", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-05T12:00:00"));
    expect(calculateStreak([workout("2026-06-03"), workout("2026-06-04")])).toBe(2);
    vi.useRealTimers();
  });

  it("returns 0 when the last workout was before yesterday", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-05T12:00:00"));
    expect(calculateStreak([workout("2026-03-01"), workout("2026-03-02"), workout("2026-06-03")])).toBe(0);
    vi.useRealTimers();
  });

  it("uses the local date late at night", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-05T23:30:00"));
    expect(calculateStreak([workout("2026-06-05")])).toBe(1);
    vi.useRealTimers();
  });
});

describe("timezones", () => {
  it("uses the user's timezone to decide what day it is", () => {
    const now = new Date("2026-06-06T01:30:00Z");
    expect(todayInTimezone("America/Sao_Paulo", now)).toBe("2026-06-05");
    expect(todayInTimezone("Europe/Lisbon", now)).toBe("2026-06-06");
  });

  it("counts the streak from the given day", () => {
    const workouts = [workout("2026-06-04"), workout("2026-06-05")];
    expect(calculateStreak(workouts, "2026-06-05")).toBe(2);
    expect(calculateStreak(workouts, "2026-06-07")).toBe(0);
  });

  it("adds days across month boundaries", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("rejects unknown timezones", () => {
    expect(isValidTimezone("America/Sao_Paulo")).toBe(true);
    expect(isValidTimezone("Mars/Base")).toBe(false);
  });
});

describe("buildAchievements", () => {
  it("unlocks no achievements without workouts", () => {
    expect(buildAchievements([], 0).some((achievement) => achievement.unlocked)).toBe(false);
  });

  it("unlocks PRIMEIRO TREINO with one workout", () => {
    const achievements = buildAchievements([workout("2026-06-05")], 50);
    expect(achievements.find((achievement) => achievement.id === "first")?.unlocked).toBe(true);
  });

  it("uses the real km from workout detail", () => {
    const achievements = buildAchievements(
      [{ ...workout("2026-06-05"), detail: "7,5 km" }],
      50
    );
    expect(achievements.find((achievement) => achievement.id === "kms")?.progress).toBe(7.5);
  });
});

describe("buildDailyMissions", () => {
  it("uses the same real km logic as achievements", () => {
    const missions = buildDailyMissions(
      [{ ...workout("2026-06-05"), detail: "5 km" }],
      "2026-06-05"
    );
    expect(missions.find((mission) => mission.id === "daily-km")?.completed).toBe(true);
  });
});

describe("password hashing", () => {
  it("verifies a generated hash", () => {
    const hashed = hashPassword("Senha123!");
    expect(verifyPassword("Senha123!", hashed)).toBe(true);
  });

  it("rejects a wrong password", () => {
    const hashed = hashPassword("Senha123!");
    expect(verifyPassword("Errada123!", hashed)).toBe(false);
  });
});
