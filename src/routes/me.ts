import express from "express";
import { pool } from "../db";
import { dashboardPayload } from "../dto";
import { authRequired } from "../middleware";
import { optionalString } from "../validation";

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
