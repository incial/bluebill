import { getEnv } from '../env';
import { createGoogleVerifier, type GoogleVerifier } from './google';

let override: GoogleVerifier | null = null;
let cached: { clientId: string; verify: GoogleVerifier } | null = null;

/** The verifier for the configured client id (rebuilt if the id changes). Tests inject their own. */
export function getGoogleVerifier(): GoogleVerifier {
  if (override) return override;
  const clientId = getEnv().googleClientId;
  if (!cached || cached.clientId !== clientId) cached = { clientId, verify: createGoogleVerifier({ clientId }) };
  return cached.verify;
}

/** Test seam: pass a function to replace Google, or null to restore the real one. */
export function setGoogleVerifierForTests(verifier: GoogleVerifier | null): void {
  override = verifier;
}
