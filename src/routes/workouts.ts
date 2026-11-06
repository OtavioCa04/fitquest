import express from "express";
import type mysql from "mysql2/promise";
import { buildDailyMissions, formatDate } from "../achievements";
import { getUserById, getUserWorkouts, pool } from "../db";
import { dashboardPayload, workoutDto } from "../dto";
import { authRequired } from "../middleware";
import type { WorkoutRow } from "../server-types";
import { MAX_WORKOUTS_PER_DAY, ValidationError, parseWorkoutInput } from "../validation";

async function awardCompletedDailyMissions(connection: mysql.PoolConnection, userId: number, rewardDate: string) {
  const [rows] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT * FROM workouts WHERE user_id = ? ORDER BY date DESC, id DESC",
    [userId]
  );
  const completedMissions = buildDailyMissions(rows as WorkoutRow[], rewardDate).filter(
    (mission) => mission.completed,
  );

  let awardedXp = 0;
  for (const mission of completedMissions) {
    const [result] = await connection.query<mysql.ResultSetHeader>(
      "INSERT IGNORE INTO daily_mission_rewards (user_id, mission_id, reward_date, xp) VALUES (?, ?, ?, ?)",
      [userId, mission.id, rewardDate, mission.reward]
    );
    if (result.affectedRows > 0) awardedXp += mission.reward;
  }

  if (awardedXp > 0) {
    await connection.query("UPDATE users SET xp = xp + ? WHERE id = ?", [awardedXp, userId]);
  }
}

export const workoutsRouter = express.Router();

workoutsRouter.get("/", authRequired(async (_req, res, user) => {
  const workouts = await getUserWorkouts(user.id);
  res.json(workouts.map(workoutDto));
}));

workoutsRouter.post("/", authRequired(async (req, res, user) => {
  const payload = parseWorkoutInput(req.body ?? {});

  const connection = await pool.getConnection();
  let workoutId: number;
  try {
    await connection.beginTransaction();

    // Trava a linha do usuario para que requisicoes simultaneas nao furem o limite diario.
    await connection.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [user.id]);
    const [countRows] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM workouts WHERE user_id = ? AND date = ?",
      [user.id, payload.date]
    );
    if (Number(countRows[0]?.total || 0) >= MAX_WORKOUTS_PER_DAY) {
      throw new ValidationError(`Limite de ${MAX_WORKOUTS_PER_DAY} treinos por dia atingido.`);
    }

    const [result] = await connection.query<mysql.ResultSetHeader>(
      "INSERT INTO workouts (user_id, type, date, start_time, end_time, intensity, detail, xp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [user.id, payload.type, payload.date, payload.startTime, payload.endTime, payload.intensity, payload.detail, payload.xp]
    );
    workoutId = result.insertId;

    await connection.query("UPDATE users SET xp = xp + ? WHERE id = ?", [payload.xp, user.id]);
    // Missoes sao diarias: treinos retroativos nao pagam missoes de dias passados.
    if (payload.date === formatDate(new Date())) {
      await awardCompletedDailyMissions(connection, user.id, payload.date);
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const [rows] = await pool.query<mysql.RowDataPacket[]>("SELECT * FROM workouts WHERE id = ?", [workoutId]);
  const updatedUser = await getUserById(user.id);
  if (!updatedUser) throw new Error("Usuario nao encontrado.");

  res.status(201).json({
    workout: workoutDto(rows[0] as WorkoutRow),
    ...(await dashboardPayload(updatedUser)),
  });
}));
