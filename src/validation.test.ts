import { describe, expect, it } from "vitest";
import { ValidationError, parseWorkoutInput } from "./validation";

const now = new Date("2026-06-05T12:00:00");

function input(overrides: Record<string, unknown> = {}) {
  return {
    type: "Corrida",
    detail: "5",
    date: "2026-06-05",
    startTime: "07:00",
    endTime: "08:00",
    intensity: "Moderado",
    ...overrides,
  };
}

describe("parseWorkoutInput", () => {
  it("accepts a valid workout and computes xp", () => {
    expect(parseWorkoutInput(input(), now)).toMatchObject({ date: "2026-06-05", xp: 50 });
  });

  it("accepts a workout from a few days ago", () => {
    expect(parseWorkoutInput(input({ date: "2026-06-01" }), now).date).toBe("2026-06-01");
  });

  it.each([
    ["future date", { date: "2026-06-06" }],
    ["date too old", { date: "2026-05-01" }],
    ["impossible date", { date: "2026-02-31" }],
    ["invalid hour", { startTime: "25:00" }],
    ["end before start", { startTime: "09:00", endTime: "08:00" }],
    ["same start and end", { endTime: "07:00" }],
    ["invalid intensity", { intensity: "Extremo" }],
  ])("rejects %s", (_name, overrides) => {
    expect(() => parseWorkoutInput(input(overrides), now)).toThrow(ValidationError);
  });
});
