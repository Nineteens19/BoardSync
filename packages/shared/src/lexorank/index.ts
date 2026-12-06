/**
 * Base-62 alphabet ordered strictly by ASCII byte value (`COLLATE "C"`):
 * '0'-'9' (48-57) < 'A'-'Z' (65-90) < 'a'-'z' (97-122)
 */
export const BASE62_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const BASE62_BASE = 62n;
export const MAJOR_LENGTH = 6;
export const MAX_MAJOR_VALUE = BASE62_BASE ** BigInt(MAJOR_LENGTH) - 1n; // 62^6 - 1
export const FIRST_MAJOR_STR = 'UUUUUU';
export const DEFAULT_STEP = 1_000_000n;
export const REBALANCE_MINOR_THRESHOLD = 24;

const CHAR_TO_INDEX = new Map<string, bigint>(
  Array.from(BASE62_ALPHABET).map((ch, idx) => [ch, BigInt(idx)]),
);

const RANK_REGEX = /^([0-2])\|([0-9A-Za-z]{6}):([0-9A-Za-z]*)$/;

export class DuplicateRankError extends Error {
  constructor(rank: string) {
    super(`Duplicate rank detected: "${rank}". Column rebalance required.`);
    this.name = 'DuplicateRankError';
  }
}

export class InvalidRankOrderError extends Error {
  constructor(prev: string, next: string) {
    super(`Invalid rank order: prev ("${prev}") must be strictly less than next ("${next}").`);
    this.name = 'InvalidRankOrderError';
  }
}

export class InvalidRankFormatError extends Error {
  constructor(rank: string) {
    super(`Invalid LexoRank format: "${rank}". Expected "<0-2>|<6-char-base62>:<minor>".`);
    this.name = 'InvalidRankFormatError';
  }
}

export class RankBoundsExhaustedError extends Error {
  constructor(boundary: string) {
    super(`LexoRank bounds exhausted near "${boundary}". Column rebalance required.`);
    this.name = 'RankBoundsExhaustedError';
  }
}

export interface ParsedRank {
  bucket: 0 | 1 | 2;
  major: string;
  minor: string;
}

/**
 * Compare two LexoRank strings strictly by ASCII byte order (equivalent to PostgreSQL COLLATE "C").
 */
export function compareRanksAscii(a: string, b: string): -1 | 0 | 1 {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function parseRank(rank: string): ParsedRank {
  const match = RANK_REGEX.exec(rank);
  if (!match) {
    throw new InvalidRankFormatError(rank);
  }
  const bucket = Number(match[1]) as 0 | 1 | 2;
  const major = match[2]!;
  const minor = match[3] ?? '';
  return { bucket, major, minor };
}

export function formatRank(parsed: ParsedRank): string {
  return `${parsed.bucket}|${parsed.major}:${parsed.minor}`;
}

export function getMinorLength(rank: string): number {
  return parseRank(rank).minor.length;
}

export function encodeBase62(value: bigint, minLength = 0): string {
  if (value < 0n) {
    throw new RangeError('Base-62 value must be non-negative');
  }
  if (value === 0n) {
    return '0'.repeat(Math.max(1, minLength));
  }
  let current = value;
  const chars: string[] = [];
  while (current > 0n) {
    const rem = Number(current % BASE62_BASE);
    chars.push(BASE62_ALPHABET[rem]!);
    current /= BASE62_BASE;
  }
  const encoded = chars.reverse().join('');
  return encoded.length < minLength ? encoded.padStart(minLength, '0') : encoded;
}

export function decodeBase62(str: string): bigint {
  let acc = 0n;
  for (const ch of str) {
    const digit = CHAR_TO_INDEX.get(ch);
    if (digit === undefined) {
      throw new InvalidRankFormatError(str);
    }
    acc = acc * BASE62_BASE + digit;
  }
  return acc;
}

export function generateEntropy(length = 4): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += BASE62_ALPHABET[bytes[i]! % 62]!;
  }
  return out;
}

function buildFromDigits(bucket: 0 | 1 | 2, digits: string, withEntropy: boolean): string {
  const padded = digits.length < MAJOR_LENGTH ? digits.padEnd(MAJOR_LENGTH, '0') : digits;
  const major = padded.slice(0, MAJOR_LENGTH);
  let minor = padded.slice(MAJOR_LENGTH);
  if (withEntropy) {
    minor += generateEntropy(4);
  }
  return `${bucket}|${major}:${minor}`;
}

function interpolateDigits(
  bucket: 0 | 1 | 2,
  leftDigits: string,
  rightDigits: string,
  withEntropy: boolean,
): string {
  const maxLen = Math.max(leftDigits.length, rightDigits.length, MAJOR_LENGTH);
  const aStr = leftDigits.padEnd(maxLen, '0');
  const bStr = rightDigits.padEnd(maxLen, '0');
  const a = decodeBase62(aStr);
  const b = decodeBase62(bStr);

  if (a >= b) {
    throw new RankBoundsExhaustedError(`${bucket}|${leftDigits}`);
  }

  let mid = (a + b) / 2n;
  if (mid > a && mid < b) {
    const midStr = encodeBase62(mid, maxLen);
    return buildFromDigits(bucket, midStr, withEntropy);
  }

  // Space between adjacent digits at maxLen is full -> extend precision by 1 base-62 digit
  const aExt = a * BASE62_BASE;
  const bExt = b * BASE62_BASE;
  mid = (aExt + bExt) / 2n;
  const midStr = encodeBase62(mid, maxLen + 1);
  return buildFromDigits(bucket, midStr, withEntropy);
}

export function firstRank(bucket: 0 | 1 | 2 = 0): string {
  return `${bucket}|${FIRST_MAJOR_STR}:`;
}

export function rankAfter(current: string, withEntropy = false): string {
  const parsed = parseRank(current);
  const currentMajor = decodeBase62(parsed.major);

  if (currentMajor + DEFAULT_STEP <= MAX_MAJOR_VALUE) {
    const nextMajor = encodeBase62(currentMajor + DEFAULT_STEP, MAJOR_LENGTH);
    const minor = withEntropy ? generateEntropy(4) : '';
    return `${parsed.bucket}|${nextMajor}:${minor}`;
  }

  const maxDigits = 'z'.repeat(Math.max(MAJOR_LENGTH, MAJOR_LENGTH + parsed.minor.length));
  const currentDigits = `${parsed.major}${parsed.minor}`;
  if (currentDigits === maxDigits) {
    throw new RankBoundsExhaustedError(current);
  }
  return interpolateDigits(parsed.bucket, currentDigits, maxDigits, withEntropy);
}

/**
 * Open Bounds Step-Down: subtracts DEFAULT_STEP from major rather than bisecting from 000000,
 * preventing premature minor string exhaustion on repeated top-of-column drops.
 */
export function rankBefore(current: string, withEntropy = false): string {
  const parsed = parseRank(current);
  const currentMajor = decodeBase62(parsed.major);

  if (currentMajor > DEFAULT_STEP) {
    const prevMajor = encodeBase62(currentMajor - DEFAULT_STEP, MAJOR_LENGTH);
    const minor = withEntropy ? generateEntropy(4) : '';
    return `${parsed.bucket}|${prevMajor}:${minor}`;
  }

  const minDigits = '0'.repeat(MAJOR_LENGTH);
  const currentDigits = `${parsed.major}${parsed.minor}`;
  if (currentDigits <= minDigits) {
    throw new RankBoundsExhaustedError(current);
  }
  return interpolateDigits(parsed.bucket, minDigits, currentDigits, withEntropy);
}

export function rankBetween(
  prev: string | null,
  next: string | null,
  withEntropy = false,
): string {
  if (prev === null && next === null) {
    return firstRank(0);
  }
  if (prev === null && next !== null) {
    return rankBefore(next, withEntropy);
  }
  if (prev !== null && next === null) {
    return rankAfter(prev, withEntropy);
  }

  const left = prev!;
  const right = next!;
  const parsedLeft = parseRank(left);
  const parsedRight = parseRank(right);

  if (left === right) {
    throw new DuplicateRankError(left);
  }
  if (compareRanksAscii(left, right) > 0) {
    throw new InvalidRankOrderError(left, right);
  }

  if (parsedLeft.bucket === parsedRight.bucket) {
    return interpolateDigits(
      parsedLeft.bucket,
      `${parsedLeft.major}${parsedLeft.minor}`,
      `${parsedRight.major}${parsedRight.minor}`,
      withEntropy,
    );
  }

  // Different buckets (left.bucket < right.bucket): try stepping after left inside left.bucket first
  try {
    const candidate = rankAfter(left, withEntropy);
    if (compareRanksAscii(candidate, right) < 0) {
      return candidate;
    }
  } catch (err) {
    if (!(err instanceof RankBoundsExhaustedError)) {
      throw err;
    }
  }

  return rankBefore(right, withEntropy);
}

export function generateRebalancedRanks(count: number, nextBucket: 0 | 1 | 2 = 0): string[] {
  if (count < 0 || !Number.isInteger(count)) {
    throw new RangeError('Count must be a non-negative integer');
  }
  if (count === 0) {
    return [];
  }

  const usableMin = 1n;
  const usableMax = MAX_MAJOR_VALUE - 1n;
  const totalSpace = usableMax - usableMin;
  const step = totalSpace / BigInt(count + 1);

  if (step < 1n) {
    // Extremely large column fallback: include uniform minor suffix
    const results: string[] = [];
    const extDigits = Math.ceil(Math.log(count + 2) / Math.log(62));
    const extSpace = BASE62_BASE ** BigInt(MAJOR_LENGTH + extDigits) - 2n;
    const extStep = extSpace / BigInt(count + 1);
    for (let i = 1; i <= count; i++) {
      const val = 1n + extStep * BigInt(i);
      const digits = encodeBase62(val, MAJOR_LENGTH + extDigits);
      results.push(`${nextBucket}|${digits.slice(0, MAJOR_LENGTH)}:${digits.slice(MAJOR_LENGTH)}`);
    }
    return results;
  }

  const results: string[] = [];
  for (let i = 1; i <= count; i++) {
    const val = usableMin + step * BigInt(i);
    results.push(`${nextBucket}|${encodeBase62(val, MAJOR_LENGTH)}:`);
  }
  return results;
}

export const LexoRankEngine = {
  firstRank,
  rankAfter,
  rankBefore,
  rankBetween,
  parseRank,
  formatRank,
  getMinorLength,
  generateRebalancedRanks,
  compareRanksAscii,
  encodeBase62,
  decodeBase62,
  generateEntropy,
};
