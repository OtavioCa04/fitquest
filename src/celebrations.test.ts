import { describe, expect, it } from "vitest";
import { findCelebrations } from "./celebrations";
import { nextTitle, titleForLevel } from "./titles";
import type { DashboardData } from "./types";

function data(level: number, unlocked: string[], id = 1): DashboardData {
  return {
    user: { id, level } as DashboardData["user"],
    workouts: [],
    achievements: ["kms", "streak", "intense"].map((achievementId) => ({
      id: achievementId,
      title: achievementId.toUpperCase(),
      progress: 0,
      target: 1,
      label: "",
      description: "",
      unlocked: unlocked.includes(achievementId),
    })),
    frozenDates: [],
    shop: { freezeCost: 300, maxFreezes: 2 },
  };
}

describe("titulos", () => {
  it("escolhe o titulo pelo level", () => {
    expect(titleForLevel(1)).toBe("Iniciante");
    expect(titleForLevel(6)).toBe("Guerreiro Fitness");
    expect(titleForLevel(7)).toBe("Mestre da Trilha");
    expect(titleForLevel(99)).toBe("Imortal");
  });

  it("mostra o proximo titulo", () => {
    expect(nextTitle(5)).toEqual({ level: 7, title: "Mestre da Trilha" });
    expect(nextTitle(20)).toBeNull();
  });
});

describe("celebracoes", () => {
  it("nada muda, nada para festejar", () => {
    expect(findCelebrations(data(2, ["kms"]), data(2, ["kms"]))).toEqual([]);
  });

  it("detecta level novo e titulo novo", () => {
    expect(findCelebrations(data(1, []), data(2, []))).toEqual([
      { kind: "level", level: 2, title: "Aprendiz", newTitle: true },
    ]);
    expect(findCelebrations(data(5, []), data(6, []))[0]).toMatchObject({ newTitle: false });
  });

  it("detecta conquistas recem-desbloqueadas", () => {
    const result = findCelebrations(data(1, ["kms"]), data(1, ["kms", "streak"]));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ kind: "achievement", achievement: { id: "streak" } });
  });

  it("nao festeja no login nem ao trocar de conta", () => {
    expect(findCelebrations(null, data(3, ["kms"]))).toEqual([]);
    expect(findCelebrations(data(1, [], 1), data(3, ["kms"], 2))).toEqual([]);
  });
});
