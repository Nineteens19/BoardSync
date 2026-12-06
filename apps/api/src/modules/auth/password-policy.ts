/**
 * Baseline breached / commonly compromised password blocklist (SECURITY-12).
 * Normalized lowercase comparison catches trivial variants.
 */
export const BREACHED_PASSWORDS: ReadonlySet<string> = new Set([
  'password',
  'password1',
  'password123',
  'password1234',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'admin1234',
  'administrator',
  'letmein1',
  'welcome1',
  'welcome123',
  'iloveyou',
  'abc12345',
  'changeme',
  'changeme123',
  'boardsync',
  'boardsync123',
  'p@ssw0rd',
  'passw0rd',
  'football',
  'trustno1',
  '11111111',
  '00000000',
  'zaq12wsx',
]);

export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
}

export function validatePasswordStrength(password: string): PasswordValidationResult {
  if (password.length < 8) {
    return { valid: false, reason: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, reason: 'Password must not exceed 128 characters.' };
  }
  const normalized = password.trim().toLowerCase();
  if (BREACHED_PASSWORDS.has(normalized)) {
    return {
      valid: false,
      reason: 'Password appears in a known breached password list. Choose a stronger password.',
    };
  }
  return { valid: true };
}
