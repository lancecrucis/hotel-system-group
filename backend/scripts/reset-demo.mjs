import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';
import pg from 'pg';

const backendDir = fileURLToPath(new URL('../', import.meta.url));
const rootDir = fileURLToPath(new URL('../../', import.meta.url));
dotenv.config({ path: join(backendDir, '.env'), quiet: true });
const { NODE_ENV, PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env;
if (NODE_ENV !== 'development' || PGHOST !== '127.0.0.1' || PGDATABASE !== 'hotel_restaurant_dev')
  throw new Error('Refusing reset: only the local hotel_restaurant_dev database in development may be reset.');
const localPostgres = join(rootDir, '.local', 'postgres');
if (!existsSync(join(localPostgres, 'PG_VERSION')))
  throw new Error('Refusing reset: this is not the project managed local PostgreSQL data directory.');

function binary(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  if (spawnSync(exe, ['--version'], { windowsHide: true, stdio: 'ignore' }).status === 0) return exe;
  if (process.platform === 'win32') {
    const base = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'PostgreSQL');
    if (existsSync(base)) {
      const versions = readdirSync(base).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      for (const version of versions) {
        const candidate = join(base, version, 'bin', exe);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  throw new Error(`PostgreSQL binary ${name} was not found. Install PostgreSQL and add its bin directory to PATH.`);
}

const backupDir = join(rootDir, '.local', 'backups');
mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replaceAll(':', '').replaceAll('.', '-');
const backup = join(backupDir, `${PGDATABASE}-before-reset-${stamp}.dump`);
const dump = spawnSync(binary('pg_dump'), [
  '--host', PGHOST, '--port', PGPORT, '--username', PGUSER, '--dbname', PGDATABASE,
  '--format=c', '--no-owner', '--no-privileges', '--file', backup,
], { env: process.env, windowsHide: true, stdio: 'inherit' });
if (dump.status !== 0) throw new Error('Backup failed; the database was not reset.');
const verify = spawnSync(binary('pg_restore'), ['--list', backup], { env: process.env, windowsHide: true, stdio: 'ignore' });
if (verify.status !== 0) throw new Error('Backup verification failed; the database was not reset.');

const { Client } = pg;
const admin = new Client({ host: PGHOST, port: Number(PGPORT), database: 'postgres', user: PGUSER, password: PGPASSWORD });
await admin.connect();
try {
  await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [PGDATABASE]);
  await admin.query(`DROP DATABASE "${PGDATABASE}"`);
  await admin.query(`CREATE DATABASE "${PGDATABASE}"`);
} finally {
  await admin.end();
}

function runNpm(args) {
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(command, args, { cwd: rootDir, env: process.env, windowsHide: true, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) throw new Error(`npm ${args.join(' ')} failed after reset. Restore the backup at ${backup} if needed.`);
}
runNpm(['run', 'db:migrate']);
runNpm(['run', 'db:seed']);
console.log(`Local demo database reset and seeded. Verified backup: ${backup}`);
