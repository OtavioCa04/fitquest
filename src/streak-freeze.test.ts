import { describe, expect, it } from "vitest";
import { calculateStreak } from "./achievements";
import { planFreezes } from "./streak-freeze";

describe("protecao de sequencia", () => {
  const today = "2026-11-06";

  it("nao gasta nada quando treinou ontem", () => {
    expect(planFreezes(["2026-11-05"], today, 2)).toEqual([]);
    expect(planFreezes(["2026-11-05", "2026-11-06"], today, 2)).toEqual([]);
  });

  it("protege ontem mesmo que ja tenha treinado hoje", () => {
    expect(planFreezes(["2026-11-04", "2026-11-06"], today, 2)).toEqual(["2026-11-05"]);
  });

  it("protege o dia perdido de ontem", () => {
    expect(planFreezes(["2026-11-03", "2026-11-04"], today, 1)).toEqual(["2026-11-05"]);
  });

  it("cobre dois dias perdidos com duas protecoes", () => {
    expect(planFreezes(["2026-11-03"], today, 2)).toEqual(["2026-11-04", "2026-11-05"]);
  });

  it("nao gasta se o buraco for maior que as protecoes (sequencia ja quebrou)", () => {
    expect(planFreezes(["2026-11-03"], today, 1)).toEqual([]);
    expect(planFreezes(["2026-10-01"], today, 2)).toEqual([]);
  });

  it("sem protecoes ou sem nenhum treino, nada acontece", () => {
    expect(planFreezes(["2026-11-04"], today, 0)).toEqual([]);
    expect(planFreezes([], today, 2)).toEqual([]);
  });

  it("dias protegidos mantem a sequencia viva", () => {
    const active = ["2026-11-02", "2026-11-03", "2026-11-04"];
    const frozen = planFreezes(active, today, 2);
    const dates = [...active, ...frozen].map((date) => ({ date }));
    expect(calculateStreak(dates, today)).toBe(4);
  });
});
