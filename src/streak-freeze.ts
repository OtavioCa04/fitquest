import type mysql from "mysql2/promise";
import { addDays, formatDate } from "./achievements";
import { pool } from "./db";
import { ValidationError } from "./validation";

// Protecao de sequencia: comprada com XP, salva a sequencia quando o usuario
// fica um dia (ou mais, se tiver protecoes suficientes) sem treinar.
export const FREEZE_COST = 300;
export const MAX_FREEZES = 2;

type Queryable = Pick<mysql.Pool, "query"> | mysql.PoolConnection;

// Dias que precisam ser protegidos para a sequencia nao quebrar: os dias sem
// treino entre o ultimo dia ativo e ontem. Se faltarem protecoes para cobrir
// o buraco todo, a sequencia ja quebrou e nenhuma e gasta.
export function planFreezes(activeDates: Iterable<string>, today: string, available: number) {
  let last = "";
  for (const date of activeDates) {
    if (date < today && date > last) last = date;
  }
  if (!last || available <= 0) return [];

  const gap: string[] = [];
  for (let day = addDays(last, 1); day < today; day = addDays(day, 1)) {
    gap.push(day);
    if (gap.length > available) return [];
  }
  return gap;
}

export async function getFrozenDates(db: Queryable, userId: number) {
  const [rows] = await db.query<mysql.RowDataPacket[]>(
    "SELECT date FROM streak_freeze_days WHERE user_id = ? ORDER BY date DESC",
    [userId],
  );
  return rows.map((row) => formatDate(row.date));
}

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

// Gasta protecoes nos dias perdidos. Retorna quantas foram usadas.
export async function settleStreakFreezes(userId: number, today: string) {
  return withTransaction(async (connection) => {
    const [users] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT streak_freezes FROM users WHERE id = ? FOR UPDATE",
      [userId],
    );
    const available = Number(users[0]?.streak_freezes ?? 0);
    if (available <= 0) return 0;

    const [workouts] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT DISTINCT date FROM workouts WHERE user_id = ?",
      [userId],
    );
    const active = new Set([
      ...workouts.map((row) => formatDate(row.date)),
      ...(await getFrozenDates(connection, userId)),
    ]);
    const days = planFreezes(active, today, available);
    if (days.length === 0) return 0;

    for (const day of days) {
      await connection.query("INSERT IGNORE INTO streak_freeze_days (user_id, date) VALUES (?, ?)", [userId, day]);
    }
    await connection.query("UPDATE users SET streak_freezes = streak_freezes - ? WHERE id = ?", [days.length, userId]);
    return days.length;
  });
}

export async function buyStreakFreeze(userId: number) {
  await withTransaction(async (connection) => {
    const [users] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT xp, xp_spent, streak_freezes FROM users WHERE id = ? FOR UPDATE",
      [userId],
    );
    const user = users[0];
    if (!user) throw new ValidationError("Usuario nao encontrado.");
    if (Number(user.streak_freezes) >= MAX_FREEZES) {
      throw new ValidationError(`Voce ja tem o maximo de ${MAX_FREEZES} protecoes.`);
    }
    if (Number(user.xp) - Number(user.xp_spent) < FREEZE_COST) {
      throw new ValidationError(`Voce precisa de ${FREEZE_COST} XP disponiveis para comprar uma protecao.`);
    }
    // O XP gasto fica separado: comprar nao derruba o level, so o saldo.
    await connection.query(
      "UPDATE users SET xp_spent = xp_spent + ?, streak_freezes = streak_freezes + 1 WHERE id = ?",
      [FREEZE_COST, userId],
    );
  });
}
