import express from "express";
import type mysql from "mysql2/promise";
import { formatDate } from "../achievements";
import { buildDailyMissions, buildWeeklyChallenges, weekRange } from "../missions";
import { getUserById, getUserWorkouts, pool } from "../db";
import { dashboardPayload, userToday, workoutDto } from "../dto";
import { authRequired } from "../middleware";
import type { UserRow, WorkoutRow } from "../server-types";
import { MAX_WORKOUTS_PER_DAY, ValidationError, parseWorkoutInput } from "../validation";

class NotFoundError extends Error {}

async function withTransaction<T>(work: (connection: mysql.PoolConnection) => Promise<T>) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Trava a linha do usuario para serializar alteracoes de treino/XP do mesmo usuario.
async function lockUser(connection: mysql.PoolConnection, userId: number) {
  await connection.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
}

async function findWorkout(connection: mysql.PoolConnection, userId: number, workoutId: number) {
  const [rows] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT * FROM workouts WHERE id = ? AND user_id = ?",
    [workoutId, userId]
  );
  const workout = rows[0] as WorkoutRow | undefined;
  if (!workout) throw new NotFoundError();
  return workout;
}

async function assertDailyLimit(connection: mysql.PoolConnection, userId: number, date: string, ignoreWorkoutId = 0) {
  const [rows] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM workouts WHERE user_id = ? AND date = ? AND id <> ?",
    [userId, date, ignoreWorkoutId]
  );
  if (Number(rows[0]?.total || 0) >= MAX_WORKOUTS_PER_DAY) {
    throw new ValidationError(`Limite de ${MAX_WORKOUTS_PER_DAY} treinos por dia atingido.`);
  }
}

// Recalcula as missoes de hoje: paga as que foram completadas e retira as que deixaram de estar
// completas (ex.: o unico treino do dia foi excluido). Dias passados nao sao mexidos.
async function syncTodayMissionRewards(connection: mysql.PoolConnection, userId: number, today: string) {
  const [rows] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT * FROM workouts WHERE user_id = ? ORDER BY date DESC, id DESC",
    [userId]
  );
  const workouts = rows as WorkoutRow[];
  // Missoes do dia ficam registradas no proprio dia; desafios da semana, na segunda-feira.
  const groups = [
    { rewardDate: today, missions: buildDailyMissions(workouts, today) },
    { rewardDate: weekRange(today).start, missions: buildWeeklyChallenges(workouts, today) },
  ];

  let xpDelta = 0;
  for (const { rewardDate, missions } of groups) {
    const [rewardRows] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT mission_id, xp FROM daily_mission_rewards WHERE user_id = ? AND reward_date = ?",
      [userId, rewardDate]
    );
    const rewarded = new Map(rewardRows.map((row) => [String(row.mission_id), Number(row.xp)]));

    for (const mission of missions) {
      if (mission.completed && !rewarded.has(mission.id)) {
        await connection.query(
          "INSERT INTO daily_mission_rewards (user_id, mission_id, reward_date, xp) VALUES (?, ?, ?, ?)",
          [userId, mission.id, rewardDate, mission.reward]
        );
        xpDelta += mission.reward;
      } else if (!mission.completed && rewarded.has(mission.id)) {
        await connection.query(
          "DELETE FROM daily_mission_rewards WHERE user_id = ? AND mission_id = ? AND reward_date = ?",
          [userId, mission.id, rewardDate]
        );
        xpDelta -= rewarded.get(mission.id) || 0;
      }
    }
  }

  await addXp(connection, userId, xpDelta);
}

async function addXp(connection: mysql.PoolConnection, userId: number, delta: number) {
  if (delta === 0) return;
  await connection.query("UPDATE users SET xp = GREATEST(0, xp + ?) WHERE id = ?", [delta, userId]);
}

async function respondWithDashboard(res: express.Response, userId: number, status = 200, extra: object = {}) {
  const updatedUser = await getUserById(userId);
  if (!updatedUser) throw new Error("Usuario nao encontrado.");
  res.status(status).json({ ...extra, ...(await dashboardPayload(updatedUser)) });
}

function parseWorkoutId(value: string) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new NotFoundError();
  return id;
}

function handleNotFound(handler: (req: express.Request, res: express.Response, user: UserRow) => Promise<void>) {
  return async (req: express.Request, res: express.Response, user: UserRow) => {
    try {
      await handler(req, res, user);
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      res.status(404).json({ error: "Treino nao encontrado." });
    }
  };
}

export const workoutsRouter = express.Router();

workoutsRouter.get("/", authRequired(async (_req, res, user) => {
  const workouts = await getUserWorkouts(user.id);
  res.json(workouts.map(workoutDto));
}));

workoutsRouter.post("/", authRequired(async (req, res, user) => {
  const today = userToday(user);
  const payload = parseWorkoutInput(req.body ?? {}, today);

  const workoutId = await withTransaction(async (connection) => {
    await lockUser(connection, user.id);
    await assertDailyLimit(connection, user.id, payload.date);

    const [result] = await connection.query<mysql.ResultSetHeader>(
      "INSERT INTO workouts (user_id, type, date, start_time, end_time, intensity, detail, xp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [user.id, payload.type, payload.date, payload.startTime, payload.endTime, payload.intensity, payload.detail, payload.xp]
    );
    await addXp(connection, user.id, payload.xp);
    await syncTodayMissionRewards(connection, user.id, today);
    return result.insertId;
  });

  const [rows] = await pool.query<mysql.RowDataPacket[]>("SELECT * FROM workouts WHERE id = ?", [workoutId]);
  await respondWithDashboard(res, user.id, 201, { workout: workoutDto(rows[0] as WorkoutRow) });
}));

workoutsRouter.put("/:id", authRequired(handleNotFound(async (req, res, user) => {
  const workoutId = parseWorkoutId(req.params.id);
  const today = userToday(user);

  await withTransaction(async (connection) => {
    await lockUser(connection, user.id);
    const current = await findWorkout(connection, user.id, workoutId);
    const payload = parseWorkoutInput(req.body ?? {}, today, formatDate(current.date));
    await assertDailyLimit(connection, user.id, payload.date, workoutId);

    await connection.query(
      "UPDATE workouts SET type = ?, date = ?, start_time = ?, end_time = ?, intensity = ?, detail = ?, xp = ? WHERE id = ?",
      [payload.type, payload.date, payload.startTime, payload.endTime, payload.intensity, payload.detail, payload.xp, workoutId]
    );
    await addXp(connection, user.id, payload.xp - current.xp);
    await syncTodayMissionRewards(connection, user.id, today);
  });

  await respondWithDashboard(res, user.id);
})));

workoutsRouter.delete("/:id", authRequired(handleNotFound(async (req, res, user) => {
  const workoutId = parseWorkoutId(req.params.id);
  const today = userToday(user);

  await withTransaction(async (connection) => {
    await lockUser(connection, user.id);
    const current = await findWorkout(connection, user.id, workoutId);
    await connection.query("DELETE FROM workouts WHERE id = ?", [workoutId]);
    await addXp(connection, user.id, -current.xp);
    await syncTodayMissionRewards(connection, user.id, today);
  });

  await respondWithDashboard(res, user.id);
})));
