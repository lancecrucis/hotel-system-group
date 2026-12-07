import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pool } from '../src/config/database.js';

// Migration 029 was applied by an earlier checkout with different SQL text.
// Its effect was an idempotent catalog deactivation; keep the original DB
// checksum and allow only the exact historical checksum observed in this
// project's development database. Future edits still require a new migration.
const legacyChecksums: Record<string, string[]> = {
  '029_remove_junior_and_balcony_categories.sql': [
    '86816ac106a242faddf1f2d40796bcb2dcb491042a759a3b8d95e32bfe92b109',
  ],
};
const client = await pool.connect();
try {
  await client.query('SELECT pg_advisory_lock(987321)');
  await client.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const folder = new URL('../../database/migrations/', import.meta.url);
  for (const name of (await readdir(folder)).filter((n) => n.endsWith('.sql')).sort()) {
    const sql = await readFile(new URL(name, folder), 'utf8');
    // Git may check SQL files out with CRLF on Windows. Hash normalized text so
    // the same migration has the same checksum on every operating system.
    const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
    const prior = await client.query('SELECT checksum FROM schema_migrations WHERE name=$1', [name]);
    if (prior.rowCount) {
      if (prior.rows[0].checksum !== checksum && !legacyChecksums[name]?.includes(prior.rows[0].checksum))
        throw new Error(`Applied migration changed: ${name}. Add a new migration instead.`);
      if (prior.rows[0].checksum !== checksum)
        console.warn(`Recognized legacy checksum for ${name}; preserving its recorded checksum.`);
      continue;
    }
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)', [name, checksum]);
      await client.query('COMMIT');
      console.log(`Applied ${name}`);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  }
} finally {
  await client.query('SELECT pg_advisory_unlock(987321)');
  client.release();
  await pool.end();
}
