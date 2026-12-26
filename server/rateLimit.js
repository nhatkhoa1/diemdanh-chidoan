const WINDOW_SEC = 60;
const MAX_FAILS = 10;

let tableReady = false;

async function ensureTable(db) {
  if (tableReady) return;
  await db.execute(`
    CREATE TABLE IF NOT EXISTS rate_limit (
      k VARCHAR(120) NOT NULL,
      fails INT NOT NULL DEFAULT 0,
      reset_at DATETIME NOT NULL,
      PRIMARY KEY (k)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  `);
  tableReady = true;
}

export function getClientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '');
  const first = xff.split(',')[0]?.trim();
  return (first || req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export function createDbRateLimiter({ db, loi, scope = 'auth', windowSec = WINDOW_SEC, maxFails = MAX_FAILS }) {
  const keyFor = req => {
    const uid = req.user?.id ? `u${req.user.id}` : getClientIp(req);
    return `${scope}:${uid}`.slice(0, 120);
  };

  return {
    async check(req, res) {
      await ensureTable(db);
      const k = keyFor(req);
      const [[row]] = await db.execute(
        `SELECT fails, reset_at > UTC_TIMESTAMP() AS active FROM rate_limit WHERE k=?`,
        [k],
      );
      if (row && row.active && Number(row.fails) >= maxFails) {
        loi(res, 429, 'Bạn thử sai quá nhiều lần. Vui lòng chờ 1 phút rồi thử lại.');
        return false;
      }
      return true;
    },
    async fail(req) {
      await ensureTable(db);
      const k = keyFor(req);
      await db.execute(
        `INSERT INTO rate_limit (k, fails, reset_at)
         VALUES (?, 1, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))
         ON DUPLICATE KEY UPDATE
           fails = IF(reset_at <= UTC_TIMESTAMP(), 1, fails + 1),
           reset_at = IF(reset_at <= UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND), reset_at)`,
        [k, windowSec, windowSec],
      );
    },
    async reset(req) {
      await ensureTable(db);
      const k = keyFor(req);
      await db.execute('DELETE FROM rate_limit WHERE k=?', [k]);
    },
  };
}
