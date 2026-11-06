import express from "express";
import rateLimit from "express-rate-limit";
import type mysql from "mysql2/promise";
import { createToken, deleteToken, getBearerToken, hashPassword, verifyPassword } from "../auth";
import { getUserById, pool } from "../db";
import { dashboardPayload } from "../dto";
import { authRequired, syncTimezone } from "../middleware";
import type { UserRow } from "../server-types";
import { ValidationError, asyncHandler, requireString } from "../validation";

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Tente novamente em alguns minutos." },
});

function normalizeUsername(username: string) {
  const cleaned = username.trim();
  return cleaned.startsWith("@") ? cleaned : `@${cleaned}`;
}

function validatePassword(password: string) {
  const rules = [
    { valid: password.length >= 8, message: "A senha precisa ter pelo menos 8 caracteres." },
    { valid: /[A-Z]/.test(password), message: "A senha precisa ter uma letra maiuscula." },
    { valid: /[0-9]/.test(password), message: "A senha precisa ter um numero." },
    { valid: /[^A-Za-z0-9]/.test(password), message: "A senha precisa ter um caractere especial." },
  ];
  const failed = rules.find((rule) => !rule.valid);
  if (failed) throw new ValidationError(failed.message);
}

function isDuplicateEntry(error: unknown) {
  return (error as { code?: string }).code === "ER_DUP_ENTRY";
}

export const authRouter = express.Router();

authRouter.post("/register", authLimiter, asyncHandler(async (req, res) => {
  const name = requireString(req.body.name, "name", 3);
  const username = normalizeUsername(requireString(req.body.username, "username", 3));
  const email = requireString(req.body.email, "email", 5).toLowerCase();
  const password = requireString(req.body.password, "password", 6);
  validatePassword(password);
  if (req.body.acceptedPrivacy !== true) {
    throw new ValidationError("Voce precisa aceitar a Politica de Privacidade para criar a conta.");
  }

  const [existing] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1",
    [username, email]
  );

  if (existing.length > 0) {
    res.status(409).json({ error: "Usuario ou email ja cadastrado." });
    return;
  }

  let insertId: number;
  try {
    const [result] = await pool.query<mysql.ResultSetHeader>(
      "INSERT INTO users (name, username, email, password_hash, bio, privacy_accepted_at) VALUES (?, ?, ?, ?, ?, NOW())",
      [name, username, email, hashPassword(password), "Nova jornada FitQuest iniciada."]
    );
    insertId = result.insertId;
  } catch (error) {
    // Dois cadastros simultaneos podem passar pelo SELECT acima; o UNIQUE do banco decide.
    if (isDuplicateEntry(error)) {
      res.status(409).json({ error: "Usuario ou email ja cadastrado." });
      return;
    }
    throw error;
  }

  const created = await getUserById(insertId);
  if (!created) throw new Error("Nao foi possivel carregar o usuario criado.");
  const user = await syncTimezone(req, created);
  res.status(201).json({ token: await createToken(user.id), ...(await dashboardPayload(user)) });
}));

authRouter.post("/login", authLimiter, asyncHandler(async (req, res) => {
  const identifier = requireString(req.body.identifier ?? req.body.username, "identifier", 3).toLowerCase();
  const password = requireString(req.body.password, "password", 1);
  const username = normalizeUsername(identifier);
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1",
    [identifier, username.toLowerCase()]
  );
  const user = rows[0] as UserRow | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: "Usuario/email ou senha invalidos." });
    return;
  }

  const synced = await syncTimezone(req, user);
  res.json({ token: await createToken(synced.id), ...(await dashboardPayload(synced)) });
}));

authRouter.post("/logout", authRequired(async (req, res) => {
  const token = getBearerToken(req);
  if (token) await deleteToken(token);
  res.status(204).send();
}));
