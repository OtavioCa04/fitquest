import {
  DEFAULT_TIMEZONE,
  buildAchievements,
  calculateStreak,
  countTrainingDays,
  formatDate,
  formatTime,
  todayInTimezone,
} from "./achievements";
import { getUserById, getUserWorkouts, pool } from "./db";
import type { UserRow, WorkoutRow } from "./server-types";
import { FREEZE_COST, MAX_FREEZES, getFrozenDates, settleStreakFreezes } from "./streak-freeze";

export function userToday(user: Pick<UserRow, "timezone">) {
  return todayInTimezone(user.timezone || DEFAULT_TIMEZONE);
}

export function workoutDto(workout: WorkoutRow) {
  return {
    id: workout.id,
    userId: workout.user_id,
    type: workout.type,
    date: formatDate(workout.date),
    startTime: formatTime(workout.start_time),
    endTime: formatTime(workout.end_time),
    intensity: workout.intensity,
    detail: workout.detail,
    xp: workout.xp,
  };
}

// Dias protegidos contam como dias ativos so para a sequencia.
export function streakWithFreezes(workouts: Pick<WorkoutRow, "date">[], frozenDates: string[], today: string) {
  return calculateStreak([...workouts, ...frozenDates.map((date) => ({ date }))], today);
}

export function userDto(user: UserRow, workouts: WorkoutRow[], frozenDates: string[] = []) {
  const today = userToday(user);
  const achievements = buildAchievements(workouts, user.xp || 0, today);
  const level = Math.max(1, Math.floor((user.xp || 0) / 1000) + 1);

  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    phone: user.phone || "",
    bio: user.bio || "",
    avatarData: user.avatar_data || "",
    xp: user.xp || 0,
    // XP que ainda pode ser gasto na loja (o XP total, que define o level, nao diminui).
    xpBalance: Math.max(0, (user.xp || 0) - (user.xp_spent || 0)),
    level,
    streak: streakWithFreezes(workouts, frozenDates, today),
    streakFreezes: user.streak_freezes || 0,
    totalWorkouts: countTrainingDays(workouts),
    achievementsCount: achievements.filter((achievement) => achievement.unlocked).length,
    maxXp: level * 1000,
    timezone: user.timezone || DEFAULT_TIMEZONE,
    createdAt: user.created_at,
  };
}

export async function dashboardPayload(user: UserRow) {
  const today = userToday(user);
  // Se o usuario perdeu dias e tem protecoes, elas sao usadas antes de montar a tela.
  if ((user.streak_freezes || 0) > 0 && (await settleStreakFreezes(user.id, today)) > 0) {
    user = (await getUserById(user.id)) ?? user;
  }
  const [workouts, frozenDates] = await Promise.all([getUserWorkouts(user.id), getFrozenDates(pool, user.id)]);
  const achievements = buildAchievements(workouts, user.xp || 0, today);
  return {
    user: userDto(user, workouts, frozenDates),
    workouts: workouts.map(workoutDto),
    achievements,
    frozenDates,
    shop: { freezeCost: FREEZE_COST, maxFreezes: MAX_FREEZES },
  };
}
