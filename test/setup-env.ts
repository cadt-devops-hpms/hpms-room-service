import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

// process.loadEnvFile() writes to the real process.env, not Jest's sandboxed copy,
// so parse .env ourselves. Variables already set in the environment win (CI).
const envFile = resolve(__dirname, '..', '.env');
if (existsSync(envFile)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(envFile, 'utf8')))) {
    process.env[key] ??= value;
  }
}

// Point integration tests at a throwaway DB so they never truncate dev data.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
process.env.LOG_LEVEL ??= 'silent';
