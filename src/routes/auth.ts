import express from "express";
import rateLimit from "express-rate-limit";
import type mysql from "mysql2/promise";
import crypto from "crypto";
import { createToken, deleteToken, getBearerToken, hashPassword, hashToken, verifyPassword } from "../auth";
import { appUrl, sendMail } from "../mailer";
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

// Mais restrito: cada pedido dispara um email.
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitos pedidos de redefinicao. Tente novamente em alguns minutos." },
});

const RESET_TOKEN_MINUTES = 60;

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

// Responde sempre a mesma mensagem, exista ou nao a conta, para nao revelar quais emails estao cadastrados.
authRouter.post("/forgot-password", resetLimiter, asyncHandler(async (req, res) => {
  const email = requireString(req.body.email, "email", 5).toLowerCase();
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT id, name, email FROM users WHERE LOWER(email) = ? LIMIT 1",
    [email]
  );
  const user = rows[0] as Pick<UserRow, "id" | "name" | "email"> | undefined;

  if (user) {
    const token = crypto.randomBytes(32).toString("base64url");
    // Um pedido novo invalida os links anteriores.
    await pool.query("DELETE FROM password_resets WHERE user_id = ?", [user.id]);
    await pool.query(
      "INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, NOW() + INTERVAL ? MINUTE)",
      [hashToken(token), user.id, RESET_TOKEN_MINUTES]
    );

    const link = `${appUrl()}/?reset=${encodeURIComponent(token)}`;
    try {
      await sendMail({
        to: user.email,
        subject: "Redefinir sua senha do FitQuest",
        text: `Ola, ${user.name}!\n\nPara criar uma nova senha, acesse:\n${link}\n\nO link vale por ${RESET_TOKEN_MINUTES} minutos. Se voce nao pediu isso, ignore este email.`,
        html: `<p>Ola, ${escapeHtml(user.name)}!</p><p>Para criar uma nova senha, clique no link abaixo:</p><p><a href="${link}">Redefinir minha senha</a></p><p>O link vale por ${RESET_TOKEN_MINUTES} minutos. Se voce nao pediu isso, ignore este email.</p>`,
      });
    } catch (error) {
      // Nao muda a resposta: o usuario so ve que o email nao chegou e pode pedir de novo.
      console.error("Erro ao enviar email de redefinicao:", error);
    }
  }

  res.json({ message: "Se existir uma conta com esse email, enviamos um link para redefinir a senha." });
}));

authRouter.post("/reset-password", resetLimiter, asyncHandler(async (req, res) => {
  const token = requireString(req.body.token, "token", 10);
  const password = requireString(req.body.password, "password", 6);
  validatePassword(password);

  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > NOW() LIMIT 1",
    [hashToken(token)]
  );
  const reset = rows[0] as { user_id: number } | undefined;
  if (!reset) {
    res.status(400).json({ error: "Link invalido ou expirado. Peca um novo." });
    return;
  }

  await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(password), reset.user_id]);
  // Token de uso unico, e quem tinha a senha antiga perde as sessoes abertas.
  await pool.query("DELETE FROM password_resets WHERE user_id = ?", [reset.user_id]);
  await pool.query("DELETE FROM sessions WHERE user_id = ?", [reset.user_id]);

  const user = await getUserById(reset.user_id);
  if (!user) throw new Error("Usuario nao encontrado.");
  const synced = await syncTimezone(req, user);
  res.json({ token: await createToken(synced.id), ...(await dashboardPayload(synced)) });
}));

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
