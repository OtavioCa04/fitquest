import { describe, expect, it } from "vitest";
import { hourInTimezone } from "./achievements";
import { isValidSubscription, shouldRemind } from "./push";

const base = {
  streak: 4,
  trainedToday: false,
  localHour: 20,
  reminderHour: 20,
  today: "2026-11-06",
  lastReminderDate: "2026-11-05",
};

describe("lembrete de sequencia", () => {
  it("avisa quem tem sequencia e ainda nao treinou hoje depois do horario", () => {
    expect(shouldRemind(base)).toBe(true);
  });

  it("nao avisa antes do horario, sem sequencia, se ja treinou ou se ja avisou hoje", () => {
    expect(shouldRemind({ ...base, localHour: 19 })).toBe(false);
    expect(shouldRemind({ ...base, streak: 0 })).toBe(false);
    expect(shouldRemind({ ...base, trainedToday: true })).toBe(false);
    expect(shouldRemind({ ...base, lastReminderDate: "2026-11-06" })).toBe(false);
  });

  it("calcula a hora local de cada fuso", () => {
    const now = new Date("2026-11-06T23:30:00Z");
    expect(hourInTimezone("America/Sao_Paulo", now)).toBe(20);
    expect(hourInTimezone("Asia/Tokyo", now)).toBe(8);
    expect(hourInTimezone("UTC", new Date("2026-11-06T00:10:00Z"))).toBe(0);
  });

  it("valida a inscricao de push", () => {
    const valid = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "x", auth: "y" } };
    expect(isValidSubscription(valid)).toBe(true);
    expect(isValidSubscription({ ...valid, endpoint: "http://evil.test/" })).toBe(false);
    expect(isValidSubscription({ endpoint: valid.endpoint })).toBe(false);
    expect(isValidSubscription(null)).toBe(false);
  });
});
