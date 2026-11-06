import type mysql from "mysql2/promise";
import { addDays } from "./achievements";
import { pool } from "./db";
import { ValidationError } from "./validation";

export const MAX_FRIENDS = 100;

export class FriendError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

// Semana de segunda a domingo que contem "today".
export function weekRange(today: string) {
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(today, -weekday);
  return { start, end: addDays(start, 6) };
}

export type RankingRow = { id: number; name: string; username: string; weeklyXp: number; workouts: number };

export function sortRanking<T extends RankingRow>(rows: T[]) {
  return [...rows].sort((a, b) => b.weeklyXp - a.weeklyXp || b.workouts - a.workouts || a.name.localeCompare(b.name));
}

export function normalizeHandle(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw new ValidationError("Informe o @usuario do seu amigo.");
  const cleaned = value.trim().replace(/^@+/, "");
  if (cleaned.length < 2 || cleaned.length > 79) throw new ValidationError("Usuario invalido.");
  return `@${cleaned}`;
}

type PublicUser = { id: number; name: string; username: string };

const FRIEND_IDS_SQL = `
  SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END
  FROM friendships
  WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`;

export async function listFriends(userId: number) {
  const [friends] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT id, name, username FROM users WHERE id IN (${FRIEND_IDS_SQL}) ORDER BY name`,
    [userId, userId, userId],
  );
  const [incoming] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT u.id, u.name, u.username FROM friendships f JOIN users u ON u.id = f.requester_id
     WHERE f.addressee_id = ? AND f.status = 'pending' ORDER BY f.created_at DESC`,
    [userId],
  );
  const [outgoing] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT u.id, u.name, u.username FROM friendships f JOIN users u ON u.id = f.addressee_id
     WHERE f.requester_id = ? AND f.status = 'pending' ORDER BY f.created_at DESC`,
    [userId],
  );
  return {
    friends: friends as PublicUser[],
    incoming: incoming as PublicUser[],
    outgoing: outgoing as PublicUser[],
  };
}

async function countFriends(connection: mysql.PoolConnection, userId: number) {
  const [rows] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)",
    [userId, userId],
  );
  return Number(rows[0].total);
}

async function withConnection<T>(work: (connection: mysql.PoolConnection) => Promise<T>) {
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

// Envia pedido. Se a outra pessoa ja tinha pedido para mim, vira amizade na hora.
export async function sendFriendRequest(userId: number, handle: string) {
  return withConnection(async (connection) => {
    const [targets] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT id FROM users WHERE username = ? LIMIT 1",
      [handle],
    );
    const targetId = targets[0]?.id as number | undefined;
    if (!targetId) throw new FriendError("Nenhum usuario com esse @.", 404);
    if (targetId === userId) throw new FriendError("Voce nao pode adicionar a si mesmo.", 400);

    const [existing] = await connection.query<mysql.RowDataPacket[]>(
      `SELECT requester_id, status FROM friendships
       WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?) FOR UPDATE`,
      [userId, targetId, targetId, userId],
    );
    const row = existing[0];
    if (row?.status === "accepted") throw new FriendError("Voces ja sao amigos.", 409);
    if (row && row.requester_id === userId) throw new FriendError("Pedido ja enviado. Aguarde a resposta.", 409);

    if (await countFriends(connection, userId) >= MAX_FRIENDS) {
      throw new FriendError(`Limite de ${MAX_FRIENDS} amigos atingido.`, 400);
    }

    if (row) {
      await connection.query(
        "UPDATE friendships SET status = 'accepted', accepted_at = NOW() WHERE requester_id = ? AND addressee_id = ?",
        [targetId, userId],
      );
      return "accepted" as const;
    }
    await connection.query("INSERT INTO friendships (requester_id, addressee_id) VALUES (?, ?)", [userId, targetId]);
    return "pending" as const;
  });
}

export async function acceptFriendRequest(userId: number, requesterId: number) {
  return withConnection(async (connection) => {
    if (await countFriends(connection, userId) >= MAX_FRIENDS) {
      throw new FriendError(`Limite de ${MAX_FRIENDS} amigos atingido.`, 400);
    }
    const [result] = await connection.query<mysql.ResultSetHeader>(
      `UPDATE friendships SET status = 'accepted', accepted_at = NOW()
       WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'`,
      [requesterId, userId],
    );
    if (result.affectedRows === 0) throw new FriendError("Pedido nao encontrado.", 404);
  });
}

// Recusa um pedido recebido, cancela um enviado ou desfaz a amizade.
export async function removeFriendship(userId: number, otherId: number) {
  await pool.query(
    "DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)",
    [userId, otherId, otherId, userId],
  );
}

// XP da semana = treinos da semana + recompensas de missoes da semana.
export async function weeklyRanking(userId: number, today: string) {
  const { start, end } = weekRange(today);
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT u.id, u.name, u.username,
       COALESCE((SELECT SUM(w.xp) FROM workouts w WHERE w.user_id = u.id AND w.date BETWEEN ? AND ?), 0)
       + COALESCE((SELECT SUM(r.xp) FROM daily_mission_rewards r WHERE r.user_id = u.id AND r.reward_date BETWEEN ? AND ?), 0)
         AS weekly_xp,
       (SELECT COUNT(*) FROM workouts w WHERE w.user_id = u.id AND w.date BETWEEN ? AND ?) AS workouts
     FROM users u
     WHERE u.id = ? OR u.id IN (${FRIEND_IDS_SQL})`,
    [start, end, start, end, start, end, userId, userId, userId, userId],
  );
  const entries = sortRanking(
    rows.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      username: String(row.username),
      weeklyXp: Number(row.weekly_xp),
      workouts: Number(row.workouts),
    })),
  ).map((entry, index) => ({ ...entry, position: index + 1, isMe: entry.id === userId }));
  return { weekStart: start, weekEnd: end, entries };
}
