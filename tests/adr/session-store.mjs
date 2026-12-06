// Illustrative code for the worked ADR pair, not a real implementation.
// It exists so the bad ADR can state something the code contradicts.

// Sessions last eight hours. The server keeps no record of what it issued,
// so a single session cannot be revoked before it expires.
export const SESSION_TTL_SECONDS = 60 * 60 * 8;

export function canRevokeOneSession() {
  return false;
}
