import { titleForLevel } from "./titles";
import type { Achievement, DashboardData } from "./types";

export type Celebration =
  | { kind: "level"; level: number; title: string; newTitle: boolean }
  | { kind: "achievement"; achievement: Achievement };

// Compara os dados antes/depois de uma acao (salvar treino, comprar etc.) e
// lista o que merece festa: subiu de level e conquistas recem-desbloqueadas.
export function findCelebrations(previous: DashboardData | null, next: DashboardData): Celebration[] {
  if (!previous || previous.user.id !== next.user.id) return [];
  const result: Celebration[] = [];

  if (next.user.level > previous.user.level) {
    const title = titleForLevel(next.user.level);
    result.push({
      kind: "level",
      level: next.user.level,
      title,
      newTitle: title !== titleForLevel(previous.user.level),
    });
  }

  const unlockedBefore = new Set(previous.achievements.filter((a) => a.unlocked).map((a) => a.id));
  for (const achievement of next.achievements) {
    if (achievement.unlocked && !unlockedBefore.has(achievement.id)) {
      result.push({ kind: "achievement", achievement });
    }
  }
  return result;
}
