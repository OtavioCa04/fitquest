import type { Request, Response } from "express";
import { isValidTimezone } from "./achievements";
import { getBearerToken, hashToken } from "./auth";
import { getUserById, pool } from "./db";
import type { AuthenticatedHandler, UserRow } from "./server-types";
import { asyncHandler } from "./validation";

export async function getCurrentUser(req: Request): Promise<UserRow | null> {
  const token = getBearerToken(req);
  if (!token) return null;

  // Sessoes expiradas sao ignoradas aqui e apagadas no proximo login (createToken).
  const [rows] = await pool.query(
    "SELECT user_id FROM sessions WHERE token_hash = ? AND created_at > NOW() - INTERVAL 30 DAY LIMIT 1",
    [hashToken(token)]
  );
  const session = (rows as Array<{ user_id: number }>)[0];
  if (!session) return null;

  return getUserById(session.user_id);
}

// O navegador manda o fuso dele em todo request; guardamos quando muda (ex.: viagem).
export async function syncTimezone(req: Request, user: UserRow) {
  const timezone = req.header("x-timezone");
  if (!isValidTimezone(timezone) || timezone === user.timezone) return user;
  await pool.query("UPDATE users SET timezone = ? WHERE id = ?", [timezone, user.id]);
  return { ...user, timezone };
}

export function authRequired(handler: AuthenticatedHandler) {
  return asyncHandler(async (req: Request, res: Response) => {
    const user = await getCurrentUser(req);
    if (!user) {
      res.status(401).json({ error: "Voce precisa fazer login." });
      return;
    }
    await handler(req, res, await syncTimezone(req, user));
  });
}
