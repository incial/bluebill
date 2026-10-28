import os from 'node:os';
import path from 'node:path';

export interface Env {
  isProduction: boolean;
  databaseUrl: string | null;
  dataDir: string;
  googleClientId: string;
  adminEmails: readonly string[];
  appOrigin: string | null;
  trustProxy: boolean;
  allowDevLogin: boolean;
  sessionDays: number;
}

function splitList(value: string | undefined): string[] {
  return (value ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/** Read lazily on every call so tests and `next build` never depend on process-level state. */
export function getEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const isProduction = source.NODE_ENV === 'production';
  return {
    isProduction,
    databaseUrl: source.DATABASE_URL?.trim() || null,
    // Outside the project folder on purpose: `next dev` watches the project and would recompile in a loop
    // every time the embedded database writes a file.
    dataDir: source.DATA_DIR?.trim() || path.join(os.homedir(), '.bluebill', 'pglite'),
    googleClientId: source.GOOGLE_CLIENT_ID?.trim() ?? '',
    adminEmails: splitList(source.ADMIN_EMAILS),
    appOrigin: source.APP_ORIGIN?.trim() || null,
    trustProxy: source.TRUST_PROXY === '1' || source.TRUST_PROXY === 'true',
    // A development convenience that must never be reachable in production, whatever the variable says.
    allowDevLogin: !isProduction && source.ALLOW_DEV_LOGIN === '1',
    sessionDays: 30,
  };
}
