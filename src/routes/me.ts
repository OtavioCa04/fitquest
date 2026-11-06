import express from "express";
import type mysql from "mysql2/promise";
import { verifyPassword } from "../auth";
import { getUserById, pool } from "../db";
import { listFriends } from "../friends";
import { buyStreakFreeze, getFrozenDates } from "../streak-freeze";
import { dashboardPayload, workoutDto } from "../dto";
import { authRequired } from "../middleware";
import type { WorkoutRow } from "../server-types";
import { optionalString, requireString } from "../validation";

// O front-end envia a foto ja reduzida para 256x256 (~40 KB); 300 KB de base64 e folga suficiente.
const MAX_AVATAR_CHARS = 300_000;

export const meRouter = express.Router();

meRouter.get("/", authRequired(async (_req, res, user) => {
  res.json(await dashboardPayload(user));
}));

meRouter.patch("/", authRequired(async (req, res, user) => {
  const name = optionalString(req.body.name) || user.name;
  const phone = optionalString(req.body.phone);
  const bio = optionalString(req.body.bio);
  const avatarData = optionalString(req.body.avatarData);

  if (name.length > 120 || phone.length > 40 || bio.length > 500) {
    res.status(400).json({ error: "Nome (120), telefone (40) ou bio (500) passou do limite de caracteres." });
    return;
  }

  if (avatarData && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(avatarData)) {
    res.status(400).json({ error: "A foto precisa ser uma imagem JPEG, PNG ou WebP." });
    return;
  }
  if (avatarData.length > MAX_AVATAR_CHARS) {
    res.status(400).json({ error: "A foto e grande demais." });
    return;
  }

  await pool.query(
    "UPDATE users SET name = ?, phone = ?, bio = ?, avatar_data = ? WHERE id = ?",
    [name, phone, bio, avatarData || user.avatar_data || "", user.id]
  );

  const updatedUser = { ...user, name, phone, bio, avatar_data: avatarData || user.avatar_data || "" };
  res.json(await dashboardPayload(updatedUser));
}));

meRouter.post("/streak-freeze", authRequired(async (_req, res, user) => {
  await buyStreakFreeze(user.id);
  const updatedUser = await getUserById(user.id);
  if (!updatedUser) throw new Error("Usuario nao encontrado.");
  res.json(await dashboardPayload(updatedUser));
}));

// LGPD (art. 18): o titular pode obter uma copia de todos os dados que guardamos sobre ele.
meRouter.get("/export", authRequired(async (_req, res, user) => {
  const [workouts] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT * FROM workouts WHERE user_id = ? ORDER BY date, id",
    [user.id]
  );
  const [rewards] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT mission_id, reward_date, xp, created_at FROM daily_mission_rewards WHERE user_id = ? ORDER BY reward_date",
    [user.id]
  );
  const [sessions] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT created_at FROM sessions WHERE user_id = ? ORDER BY created_at",
    [user.id]
  );

  res.setHeader("Content-Disposition", `attachment; filename="fitquest-meus-dados.json"`);
  res.json({
    exportedAt: new Date().toISOString(),
    account: {
      name: user.name,
      username: user.username,
      email: user.email,
      phone: user.phone || "",
      bio: user.bio || "",
      avatarData: user.avatar_data || "",
      xp: user.xp,
      xpSpent: user.xp_spent,
      streakFreezes: user.streak_freezes,
      timezone: user.timezone,
      createdAt: user.created_at,
      privacyAcceptedAt: user.privacy_accepted_at,
    },
    workouts: (workouts as WorkoutRow[]).map(workoutDto),
    missionRewards: rewards,
    streakFreezeDays: await getFrozenDates(pool, user.id),
    friends: await listFriends(user.id),
    activeSessions: sessions.map((session) => ({ createdAt: session.created_at })),
  });
}));

// LGPD (art. 18, VI): exclusao da conta. Pede a senha para evitar exclusao por sessao esquecida aberta.
// As tabelas filhas (treinos, sessoes, recompensas) usam ON DELETE CASCADE.
meRouter.delete("/", authRequired(async (req, res, user) => {
  const password = requireString(req.body?.password, "password");
  if (!verifyPassword(password, user.password_hash)) {
    res.status(403).json({ error: "Senha incorreta." });
    return;
  }

  await pool.query("DELETE FROM users WHERE id = ?", [user.id]);
  res.status(204).send();
}));
