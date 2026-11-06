import type mysql from "mysql2/promise";

type Migration = {
  id: string;
  up: (connection: mysql.PoolConnection, database: string) => Promise<void>;
};

async function columnExists(connection: mysql.PoolConnection, database: string, table: string, column: string) {
  const [rows] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?",
    [database, table, column]
  );
  return Number(rows[0]?.total || 0) > 0;
}

async function addColumnIfMissing(
  connection: mysql.PoolConnection,
  database: string,
  table: string,
  column: string,
  definition: string,
) {
  if (!(await columnExists(connection, database, table, column))) {
    await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN ${definition}`);
  }
}

// Cada migration roda uma unica vez, em ordem, e fica registrada em schema_migrations.
// Nunca edite uma migration ja publicada: crie uma nova.
export const migrations: Migration[] = [
  {
    // Schema original. Usa IF NOT EXISTS / addColumnIfMissing para adotar bancos criados antes das migrations.
    id: "001_initial",
    up: async (connection, database) => {
      await connection.query(`
        CREATE TABLE IF NOT EXISTS users (
          id INT AUTO_INCREMENT PRIMARY KEY,
          name VARCHAR(120) NOT NULL,
          username VARCHAR(80) NOT NULL UNIQUE,
          email VARCHAR(160) NOT NULL UNIQUE,
          password_hash VARCHAR(255) NOT NULL,
          phone VARCHAR(40) DEFAULT '',
          bio TEXT,
          avatar_data LONGTEXT,
          xp INT NOT NULL DEFAULT 0,
          level INT NOT NULL DEFAULT 1,
          streak INT NOT NULL DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await connection.query(`
        CREATE TABLE IF NOT EXISTS workouts (
          id INT AUTO_INCREMENT PRIMARY KEY,
          user_id INT NOT NULL,
          type VARCHAR(120) NOT NULL,
          date DATE NOT NULL,
          start_time TIME NOT NULL,
          end_time TIME NOT NULL,
          intensity ENUM('Leve', 'Moderado', 'Intenso') NOT NULL DEFAULT 'Moderado',
          detail VARCHAR(160) NOT NULL,
          xp INT NOT NULL DEFAULT 50,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT fk_workouts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await connection.query(`
        CREATE TABLE IF NOT EXISTS sessions (
          token CHAR(36) PRIMARY KEY,
          user_id INT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await connection.query(`
        CREATE TABLE IF NOT EXISTS daily_mission_rewards (
          id INT AUTO_INCREMENT PRIMARY KEY,
          user_id INT NOT NULL,
          mission_id VARCHAR(80) NOT NULL,
          reward_date DATE NOT NULL,
          xp INT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_daily_mission_reward (user_id, mission_id, reward_date),
          CONSTRAINT fk_daily_mission_rewards_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await connection.query("ALTER TABLE users MODIFY password_hash VARCHAR(255) NOT NULL");
      await addColumnIfMissing(connection, database, "users", "phone", "phone VARCHAR(40) DEFAULT ''");
      await addColumnIfMissing(connection, database, "users", "bio", "bio TEXT");
      await addColumnIfMissing(connection, database, "users", "avatar_data", "avatar_data LONGTEXT");
      await addColumnIfMissing(connection, database, "users", "xp", "xp INT NOT NULL DEFAULT 0");
      await addColumnIfMissing(connection, database, "users", "level", "level INT NOT NULL DEFAULT 1");
      await addColumnIfMissing(connection, database, "users", "streak", "streak INT NOT NULL DEFAULT 0");
      await addColumnIfMissing(connection, database, "workouts", "xp", "xp INT NOT NULL DEFAULT 50");
    },
  },
  {
    // Nivel e sequencia sao calculados a partir dos treinos; as colunas nunca foram usadas.
    id: "002_drop_unused_user_columns",
    up: async (connection, database) => {
      for (const column of ["level", "streak"]) {
        if (await columnExists(connection, database, "users", column)) {
          await connection.query(`ALTER TABLE users DROP COLUMN \`${column}\``);
        }
      }
    },
  },
  {
    // O banco passa a guardar so o SHA-256 do token: um vazamento da tabela nao permite sequestrar sessoes.
    // Os tokens antigos nao podem ser convertidos, entao todos os usuarios precisam entrar de novo.
    id: "003_hash_session_tokens",
    up: async (connection) => {
      await connection.query("DROP TABLE IF EXISTS sessions");
      await connection.query(`
        CREATE TABLE sessions (
          token_hash CHAR(64) PRIMARY KEY,
          user_id INT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_sessions_user (user_id),
          CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },
  },
  {
    // Fuso IANA do usuario (enviado pelo navegador), usado para saber quando o "dia" vira.
    id: "004_user_timezone",
    up: async (connection, database) => {
      await addColumnIfMissing(
        connection,
        database,
        "users",
        "timezone",
        "timezone VARCHAR(64) NOT NULL DEFAULT 'America/Sao_Paulo'",
      );
    },
  },
  {
    // LGPD: registra quando o usuario aceitou a politica de privacidade (NULL = conta anterior ao aceite).
    id: "005_privacy_consent",
    up: async (connection, database) => {
      await addColumnIfMissing(connection, database, "users", "privacy_accepted_at", "privacy_accepted_at TIMESTAMP NULL");
    },
  },
  {
    // Tokens de "esqueci minha senha": so o hash fica no banco, validos por pouco tempo e de uso unico.
    id: "006_password_resets",
    up: async (connection) => {
      await connection.query(`
        CREATE TABLE IF NOT EXISTS password_resets (
          token_hash CHAR(64) PRIMARY KEY,
          user_id INT NOT NULL,
          expires_at DATETIME NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_password_resets_user (user_id),
          CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },
  },
  {
    id: "007_push_reminders",
    up: async (connection, database) => {
      await connection.query(`
        CREATE TABLE IF NOT EXISTS push_subscriptions (
          id INT AUTO_INCREMENT PRIMARY KEY,
          user_id INT NOT NULL,
          endpoint VARCHAR(500) NOT NULL,
          p256dh VARCHAR(200) NOT NULL,
          auth VARCHAR(100) NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_push_endpoint (endpoint),
          INDEX idx_push_user (user_id),
          CONSTRAINT fk_push_subscriptions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      // Dia (no fuso do usuario) do ultimo lembrete enviado, para mandar no maximo 1 por dia.
      await addColumnIfMissing(connection, database, "users", "last_reminder_date", "last_reminder_date DATE NULL");
    },
  },
  {
    id: "008_streak_freezes",
    up: async (connection, database) => {
      // Protecoes guardadas e XP gasto na loja (o level continua usando o XP total).
      await addColumnIfMissing(connection, database, "users", "streak_freezes", "streak_freezes INT NOT NULL DEFAULT 0");
      await addColumnIfMissing(connection, database, "users", "xp_spent", "xp_spent INT NOT NULL DEFAULT 0");
      await connection.query(`
        CREATE TABLE IF NOT EXISTS streak_freeze_days (
          user_id INT NOT NULL,
          date DATE NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, date),
          CONSTRAINT fk_streak_freeze_days_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },
  },
  {
    id: "009_friendships",
    up: async (connection) => {
      // Amizade mutua: pedido (pending) que o outro precisa aceitar (accepted).
      await connection.query(`
        CREATE TABLE IF NOT EXISTS friendships (
          requester_id INT NOT NULL,
          addressee_id INT NOT NULL,
          status ENUM('pending', 'accepted') NOT NULL DEFAULT 'pending',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          accepted_at TIMESTAMP NULL,
          PRIMARY KEY (requester_id, addressee_id),
          INDEX idx_friendships_addressee (addressee_id, status),
          CONSTRAINT fk_friendships_requester FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
          CONSTRAINT fk_friendships_addressee FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      // Treinos sao somados por semana no ranking.
      const [indexes] = await connection.query<mysql.RowDataPacket[]>(
        "SHOW INDEX FROM workouts WHERE Key_name = 'idx_workouts_user_date'",
      );
      if (indexes.length === 0) {
        await connection.query("CREATE INDEX idx_workouts_user_date ON workouts (user_id, date)");
      }
    },
  },
];

export async function runMigrations(pool: mysql.Pool, database: string) {
  const connection = await pool.getConnection();
  try {
    // Evita que duas instancias do servidor apliquem a mesma migration ao mesmo tempo.
    await connection.query("SELECT GET_LOCK('fitquest_migrations', 60)");
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(120) PRIMARY KEY,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    const [rows] = await connection.query<mysql.RowDataPacket[]>("SELECT id FROM schema_migrations");
    const applied = new Set(rows.map((row) => String(row.id)));

    for (const migration of migrations) {
      if (applied.has(migration.id)) continue;
      console.log(`Aplicando migration ${migration.id}...`);
      await migration.up(connection, database);
      await connection.query("INSERT INTO schema_migrations (id) VALUES (?)", [migration.id]);
    }
  } finally {
    await connection.query("SELECT RELEASE_LOCK('fitquest_migrations')").catch(() => null);
    connection.release();
  }
}
