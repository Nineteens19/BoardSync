import fc from 'fast-check';

export function getPbtParameters(): fc.Parameters<unknown> {
  const envRuns = Number(process.env.FC_NUM_RUNS);
  const numRuns =
    Number.isInteger(envRuns) && envRuns > 0 ? envRuns : process.env.CI === 'true' ? 250 : 100;

  const envSeed = process.env.FC_SEED !== undefined ? Number(process.env.FC_SEED) : undefined;
  const seed = Number.isInteger(envSeed) ? envSeed : Date.now() ^ (Math.random() * 0xffffffff);

  return {
    numRuns,
    seed,
    verbose: fc.VerbosityLevel.None,
    reporter: (runDetails) => {
      if (runDetails.failed) {
        // Explicit seed & minimal counterexample logging for reproducibility (PBT-08)
        console.error(
          `[PBT FAILURE] seed=${runDetails.seed} numRuns=${runDetails.numRuns} counterexample=${JSON.stringify(runDetails.counterexample)}`,
        );
      }
    },
  };
}

export function assertProperty<Ts extends [unknown, ...unknown[]]>(
  property: fc.IProperty<Ts>,
): void {
  fc.assert(property, getPbtParameters());
}
