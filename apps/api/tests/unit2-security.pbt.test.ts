import fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashSessionToken,
} from '../src/modules/auth/crypto.js';
import {
  BREACHED_PASSWORDS,
  validatePasswordStrength,
} from '../src/modules/auth/password-policy.js';
import {
  evaluateInvitationTransition,
  type InvitationStatus,
} from '../src/modules/projects/invitation-rules.js';

function getPbtParams(): fc.Parameters<unknown> {
  const envRuns = Number(process.env.FC_NUM_RUNS);
  const numRuns =
    Number.isInteger(envRuns) && envRuns > 0 ? envRuns : process.env.CI === 'true' ? 250 : 100;
  const envSeed = process.env.FC_SEED !== undefined ? Number(process.env.FC_SEED) : undefined;
  const seed = Number.isInteger(envSeed) ? envSeed : Date.now() ^ (Math.random() * 0xffffffff);
  return {
    numRuns,
    seed,
    reporter: (details) => {
      if (details.failed) {
        console.error(
          `[PBT FAILURE] seed=${details.seed} numRuns=${details.numRuns} counterexample=${JSON.stringify(details.counterexample)}`,
        );
      }
    },
  };
}

const arbHexKey64 = fc
  .array(fc.constantFrom(...Array.from('0123456789abcdef')), { minLength: 64, maxLength: 64 })
  .map((arr) => arr.join(''));

describe('Unit 2 Auth & Invitation Security (Property-Based Tests)', () => {
  it('PROP-AUTH-01: AES-256-GCM encrypt/decrypt round-trips cleanly with distinct IVs per encryption', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 128 }), arbHexKey64, (secret, keyHex) => {
        const enc1 = encryptSecret(secret, keyHex);
        const enc2 = encryptSecret(secret, keyHex);
        const dec1 = decryptSecret(enc1, keyHex);
        const dec2 = decryptSecret(enc2, keyHex);
        return dec1 === secret && dec2 === secret && enc1 !== enc2;
      }),
      getPbtParams(),
    );
  });

  it('PROP-AUTH-02: hashSessionToken is deterministic 64-char hex and never equals plaintext', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 128 }), (token) => {
        const h1 = hashSessionToken(token);
        const h2 = hashSessionToken(token);
        return h1 === h2 && /^[0-9a-f]{64}$/.test(h1) && h1 !== token;
      }),
      getPbtParams(),
    );
  });

  it('PROP-AUTH-03: short passwords (<8) and breached passwords (any casing) are always rejected', () => {
    const arbBreached = fc.constantFrom(...Array.from(BREACHED_PASSWORDS));
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 7 }),
        arbBreached,
        fc.boolean(),
        (shortPwd, breached, upper) => {
          const shortCheck = validatePasswordStrength(shortPwd);
          const breachedCandidate = upper ? breached.toUpperCase() : breached;
          const breachedCheck = validatePasswordStrength(breachedCandidate);
          return !shortCheck.valid && !breachedCheck.valid;
        },
      ),
      getPbtParams(),
    );
  });

  it('PROP-INV-01: terminal or expired invitations can never transition to ACCEPTED', () => {
    const arbTerminal = fc.constantFrom<InvitationStatus>(
      'ACCEPTED',
      'DECLINED',
      'REVOKED',
      'EXPIRED',
    );
    fc.assert(
      fc.property(
        arbTerminal,
        fc.uuid(),
        fc.integer({ min: 1, max: 30 }),
        (terminalStatus, userId, daysPast) => {
          const now = new Date('2026-06-15T12:00:00Z');
          const future = new Date(now.getTime() + 86_400_000);
          const past = new Date(now.getTime() - daysPast * 86_400_000);

          const resTerminal = evaluateInvitationTransition(
            { status: terminalStatus, expiresAt: future, inviteeUserId: userId },
            'ACCEPT',
            userId,
            now,
          );

          const resExpired = evaluateInvitationTransition(
            { status: 'PENDING', expiresAt: past, inviteeUserId: userId },
            'ACCEPT',
            userId,
            now,
          );

          return !resTerminal.allowed && !resExpired.allowed;
        },
      ),
      getPbtParams(),
    );
  });
});
