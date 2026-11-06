import type mysql from "mysql2/promise";
import webpush from "web-push";
import {
  DEFAULT_TIMEZONE,
  formatDate,
  hourInTimezone,
  todayInTimezone,
} from "./achievements";
import { getUserWorkouts, pool } from "./db";
import { streakWithFreezes } from "./dto";
import { getFrozenDates, settleStreakFreezes } from "./streak-freeze";
import { appUrl } from "./mailer";
import type { UserRow } from "./server-types";

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

type StoredSubscription = { id: number; endpoint: string; p256dh: string; auth: string };

const CHECK_INTERVAL_MS = 10 * 60 * 1000;

let configured = false;

// Push so funciona com as chaves VAPID configuradas (gere com `npx web-push generate-vapid-keys`).
export function setupPush() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    console.log("[push] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY ausentes: lembretes desativados.");
    return false;
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || appUrl(), publicKey, privateKey);
  configured = true;
  return true;
}

export function pushPublicKey() {
  return configured ? process.env.VAPID_PUBLIC_KEY || null : null;
}

export function reminderHour() {
  const hour = Number(process.env.REMINDER_HOUR ?? 20);
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 20;
}

// Lembra so quem tem sequencia em risco: treinou ate ontem, ainda nao treinou hoje
// e ja passou do horario do lembrete. No maximo 1 por dia.
export function shouldRemind(input: {
  streak: number;
  trainedToday: boolean;
  localHour: number;
  reminderHour: number;
  today: string;
  lastReminderDate: string | null;
}) {
  return (
    input.streak > 0 &&
    !input.trainedToday &&
    input.localHour >= input.reminderHour &&
    input.lastReminderDate !== input.today
  );
}

export function isValidSubscription(value: unknown): value is PushSubscriptionInput {
  const sub = value as PushSubscriptionInput | null;
  return (
    !!sub &&
    typeof sub.endpoint === "string" &&
    sub.endpoint.startsWith("https://") &&
    sub.endpoint.length <= 500 &&
    typeof sub.keys?.p256dh === "string" &&
    sub.keys.p256dh.length <= 200 &&
    typeof sub.keys?.auth === "string" &&
    sub.keys.auth.length <= 100
  );
}

export async function saveSubscription(userId: number, sub: PushSubscriptionInput) {
  // Se o mesmo navegador ja estava ligado a outra conta, passa a ser desta.
  await pool.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
    [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth],
  );
}

export async function deleteSubscription(userId: number, endpoint: string) {
  await pool.query("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?", [userId, endpoint]);
}

async function sendToSubscription(sub: StoredSubscription, payload: object) {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: 4 * 60 * 60 },
    );
    return true;
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    // 404/410: o usuario desinstalou ou revogou a permissao; a inscricao nao serve mais.
    if (status === 404 || status === 410) {
      await pool.query("DELETE FROM push_subscriptions WHERE id = ?", [sub.id]);
    } else {
      console.error("[push] falha ao enviar:", status ?? error);
    }
    return false;
  }
}

export async function sendPushToUser(userId: number, payload: { title: string; body: string; url?: string }) {
  if (!configured) return 0;
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
    [userId],
  );
  let sent = 0;
  for (const sub of rows as StoredSubscription[]) {
    if (await sendToSubscription(sub, payload)) sent += 1;
  }
  return sent;
}

export async function runStreakReminders(now = new Date()) {
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT u.* FROM users u
     WHERE EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)`,
  );
  const hour = reminderHour();

  for (const user of rows as Array<UserRow & { last_reminder_date: Date | string | null }>) {
    const today = todayInTimezone(user.timezone || DEFAULT_TIMEZONE, now);
    const lastReminderDate = user.last_reminder_date ? formatDate(user.last_reminder_date) : null;
    const localHour = hourInTimezone(user.timezone || DEFAULT_TIMEZONE, now);
    if (localHour < hour || lastReminderDate === today) continue;

    // Protecoes cobrem dias ja perdidos; depois disso a sequencia ainda pode estar viva.
    if ((user.streak_freezes || 0) > 0) await settleStreakFreezes(user.id, today);
    const workouts = await getUserWorkouts(user.id);
    const streak = streakWithFreezes(workouts, await getFrozenDates(pool, user.id), today);
    const trainedToday = workouts.some((workout) => formatDate(workout.date) === today);
    if (!shouldRemind({ streak, trainedToday, localHour, reminderHour: hour, today, lastReminderDate })) continue;

    // Marca antes de enviar; se outra instancia do servidor ja marcou, ela envia.
    const [claim] = await pool.query<mysql.ResultSetHeader>(
      "UPDATE users SET last_reminder_date = ? WHERE id = ? AND (last_reminder_date IS NULL OR last_reminder_date <> ?)",
      [today, user.id, today],
    );
    if (claim.affectedRows === 0) continue;

    await sendPushToUser(user.id, {
      title: "Sua sequencia esta em risco! 🔥",
      body: `Voce esta com ${streak} ${streak === 1 ? "dia" : "dias"} seguidos. Registre um treino hoje para nao perder.`,
      url: "/",
    });
  }
}

export function startStreakReminders() {
  if (!configured) return;
  const tick = () => runStreakReminders().catch((error) => console.error("[push] lembretes:", error));
  setInterval(tick, CHECK_INTERVAL_MS).unref();
  tick();
}
