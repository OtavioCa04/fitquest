import dotenv from "dotenv";
import mysql from "mysql2/promise";
import path from "path";
import { fileURLToPath } from "url";
import { runMigrations } from "./migrations";
import type { UserRow, WorkoutRow } from "./server-types";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, "..");

dotenv.config({ path: path.join(rootDir, ".env.local") });
dotenv.config({ path: path.join(rootDir, ".env") });

const DB_HOST = process.env.DB_HOST || "localhost";
const DB_PORT = Number(process.env.DB_PORT || 3306);
const DB_USER = process.env.DB_USER || "root";
const DB_PASSWORD = process.env.DB_PASSWORD || "";
export const DB_NAME = process.env.DB_NAME || "fitquest";

export let pool: mysql.Pool;

export async function initDatabase() {
  const connection = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
  });

  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  } catch (error) {
    // Hospedagem compartilhada (Hostinger, cPanel): o banco e criado no painel e o
    // usuario nao tem permissao de CREATE DATABASE. Seguimos e usamos o banco existente.
    const code = (error as { code?: string }).code;
    if (code !== "ER_DBACCESS_DENIED_ERROR" && code !== "ER_ACCESS_DENIED_ERROR") throw error;
    console.log(`Sem permissao para criar o banco; usando o banco existente "${DB_NAME}".`);
  } finally {
    await connection.end();
  }

  pool = mysql.createPool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
  });

  await runMigrations(pool, DB_NAME);
}

export async function getUserById(userId: number) {
  const [rows] = await pool.query<mysql.RowDataPacket[]>("SELECT * FROM users WHERE id = ?", [userId]);
  return (rows[0] as UserRow | undefined) || null;
}

export async function getUserWorkouts(userId: number) {
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT * FROM workouts WHERE user_id = ? ORDER BY date DESC, id DESC",
    [userId]
  );
  return rows as WorkoutRow[];
}
