import fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  DuplicateRankError,
  InvalidRankOrderError,
  LexoRankEngine,
  compareRanksAscii,
} from '../src/index.js';
import {
  arbBucket,
  arbLexoRank,
  arbOrderedLexoRankPair,
} from './generators/domain-arbitraries.js';
import { assertProperty } from './helpers/pbt-config.js';

describe('LexoRankEngine (Property-Based Tests)', () => {
  it('PROP-LR-01: rankBetween(a, b) strictly preserves a < result < b across generated pairs', () => {
    assertProperty(
      fc.property(arbOrderedLexoRankPair, fc.boolean(), ([a, b], withEntropy) => {
        const mid = LexoRankEngine.rankBetween(a, b, withEntropy);
        return compareRanksAscii(a, mid) === -1 && compareRanksAscii(mid, b) === -1;
      }),
    );
  });

  it('PROP-LR-02: parseRank/formatRank and Base62 encode/decode round-trip cleanly', () => {
    assertProperty(
      fc.property(arbLexoRank, fc.bigInt({ min: 0n, max: 10n ** 15n }), (rank, num) => {
        const roundTripRank = LexoRankEngine.formatRank(LexoRankEngine.parseRank(rank));
        const roundTripNum = LexoRankEngine.decodeBase62(LexoRankEngine.encodeBase62(num));
        return roundTripRank === rank && roundTripNum === num;
      }),
    );
  });

  it('PROP-LR-03: repeated open-bounds top insertions strictly decrease without collision', () => {
    assertProperty(
      fc.property(arbBucket, fc.integer({ min: 1, max: 50 }), fc.boolean(), (bucket, steps, entropy) => {
        let current = LexoRankEngine.firstRank(bucket);
        for (let i = 0; i < steps; i++) {
          const prev = LexoRankEngine.rankBetween(null, current, entropy);
          if (compareRanksAscii(prev, current) !== -1) {
            return false;
          }
          current = prev;
        }
        return true;
      }),
    );
  });

  it('PROP-LR-04: filter-safe reordering preserves relative order of all hidden cards', () => {
    assertProperty(
      fc.property(
        fc.integer({ min: 4, max: 20 }),
        fc.context(),
        (cardCount) => {
          const initialRanks = LexoRankEngine.generateRebalancedRanks(cardCount, 0);
          const cards = initialRanks.map((rank, i) => ({
            id: `card-${i}`,
            rank,
            visible: i % 2 === 0,
          }));

          const hiddenBefore = cards.filter((c) => !c.visible).map((c) => c.id);
          const visibleCards = cards.filter((c) => c.visible);
          if (visibleCards.length < 2) return true;

          // Move last visible card between first and second visible cards
          const moved = visibleCards[visibleCards.length - 1]!;
          const newRank = LexoRankEngine.rankBetween(visibleCards[0]!.rank, visibleCards[1]!.rank);
          moved.rank = newRank;

          const sortedAfter = [...cards].sort((a, b) => compareRanksAscii(a.rank, b.rank));
          const hiddenAfter = sortedAfter.filter((c) => !c.visible).map((c) => c.id);

          return JSON.stringify(hiddenBefore) === JSON.stringify(hiddenAfter);
        },
      ),
    );
  });

  it('PROP-LR-05: generateRebalancedRanks produces strictly increasing unique ranks with minorLength=0', () => {
    assertProperty(
      fc.property(fc.integer({ min: 0, max: 200 }), arbBucket, (count, bucket) => {
        const ranks = LexoRankEngine.generateRebalancedRanks(count, bucket);
        if (ranks.length !== count) return false;
        for (let i = 0; i < ranks.length; i++) {
          if (LexoRankEngine.getMinorLength(ranks[i]!) !== 0) return false;
          if (i > 0 && compareRanksAscii(ranks[i - 1]!, ranks[i]!) !== -1) return false;
        }
        return true;
      }),
    );
  });

  it('PROP-LR-06: identical ranks throw DuplicateRankError and reversed pairs throw InvalidRankOrderError', () => {
    assertProperty(
      fc.property(arbOrderedLexoRankPair, ([a, b]) => {
        let threwDup = false;
        let threwOrder = false;
        try {
          LexoRankEngine.rankBetween(a, a);
        } catch (err) {
          threwDup = err instanceof DuplicateRankError;
        }
        try {
          LexoRankEngine.rankBetween(b, a);
        } catch (err) {
          threwOrder = err instanceof InvalidRankOrderError;
        }
        return threwDup && threwOrder;
      }),
    );
  });
});
