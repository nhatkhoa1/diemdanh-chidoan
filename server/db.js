import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (!process.env.VERCEL) {
  dotenv.config({ path: path.resolve(__dirname, '.env') });
}

const host = process.env.DB_HOST || 'localhost';
const port = Number(process.env.DB_PORT || 3306);
const sslEnv = String(process.env.DB_SSL ?? '').toLowerCase();
const needsSsl =
  sslEnv === 'true' ||
  sslEnv === '1' ||
  (sslEnv === '' && /tidbcloud\.com|aivencloud\.com|planetscale\.com/i.test(host));
const allowLocalPublicKeyRetrieval =
  String(process.env.DB_ALLOW_LOCAL_PUBLIC_KEY_RETRIEVAL ?? '').toLowerCase() === 'true';
if (allowLocalPublicKeyRetrieval && !['127.0.0.1', '::1'].includes(host)) {
  throw new Error('DB_ALLOW_LOCAL_PUBLIC_KEY_RETRIEVAL chỉ được dùng với DB_HOST loopback');
}

const defaultLimit = process.env.VERCEL ? 5 : 10;
const connectionLimit = Math.max(1, Number(process.env.DB_POOL_LIMIT || defaultLimit));

const pool = mysql.createPool({
  host,
  port: Number.isFinite(port) && port > 0 ? port : 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit,
  queueLimit: 20,
  enableKeepAlive: true,
  ...(needsSsl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
  ...(allowLocalPublicKeyRetrieval ? { allowPublicKeyRetrieval: true } : {}),
});

export default pool;
