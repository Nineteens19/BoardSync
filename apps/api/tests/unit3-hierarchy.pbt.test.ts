import fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  computeFieldDiffs,
  detectCycle,
  validateParentRelation,
  type BugLevel,
  type HierarchyNode,
  type TrackedWorkItemFields,
  type WorkItemType,
} from '../src/modules/work-items/hierarchy-rules.js';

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

const arbTrackedFields: fc.Arbitrary<TrackedWorkItemFields> = fc.record({
  title: fc.string({ minLength: 1, maxLength: 80 }),
  state: fc.constantFrom('NEW', 'ACTIVE', 'RESOLVED', 'CLOSED'),
  assigneeId: fc.option(fc.uuid(), { nil: null }),
  columnId: fc.option(fc.uuid(), { nil: null }),
  swimlaneId: fc.option(fc.uuid(), { nil: null }),
  iterationId: fc.option(fc.uuid(), { nil: null }),
  priority: fc.integer({ min: 1, max: 4 }),
  storyPoints: fc.integer({ min: 0, max: 100 }).map((n) => n.toFixed(2)),
  originalEstimate: fc.integer({ min: 0, max: 100 }).map((n) => n.toFixed(2)),
  completedWork: fc.integer({ min: 0, max: 100 }).map((n) => n.toFixed(2)),
  remainingWork: fc.integer({ min: 0, max: 100 }).map((n) => n.toFixed(2)),
  plannedStartDate: fc.option(fc.constantFrom('2026-06-01', '2026-06-10', '2026-07-01'), {
    nil: null,
  }),
  dueDate: fc.option(fc.constantFrom('2026-06-15', '2026-06-20', '2026-07-15'), { nil: null }),
  parentId: fc.option(fc.uuid(), { nil: null }),
});

describe('Unit 3 Work Item Hierarchy & Field History Diff (Property-Based Tests)', () => {
  it('PROP-HIER-01: TASK without STORY/STORY_LEVEL BUG parent is ALWAYS rejected with MUST_LINK_REQUIRED', () => {
    const arbInvalidParentType = fc.constantFrom<{ type: WorkItemType; bugLevel: BugLevel }>(
      { type: 'EPIC', bugLevel: null },
      { type: 'FEATURE', bugLevel: null },
      { type: 'TASK', bugLevel: null },
      { type: 'BUG', bugLevel: 'TASK_LEVEL' },
    );

    fc.assert(
      fc.property(fc.uuid(), fc.uuid(), arbInvalidParentType, (projectId, parentId, badParent) => {
        const noParentRes = validateParentRelation({ projectId, type: 'TASK' }, null);
        if (noParentRes.valid || noParentRes.code !== 'MUST_LINK_REQUIRED') {
          return false;
        }

        const badParentNode: HierarchyNode = {
          id: parentId,
          projectId,
          type: badParent.type,
          bugLevel: badParent.bugLevel,
          parentId: null,
          deletedAt: null,
        };
        const badParentRes = validateParentRelation({ projectId, type: 'TASK' }, badParentNode);
        if (badParentRes.valid || badParentRes.code !== 'MUST_LINK_REQUIRED') {
          return false;
        }

        const validStoryParent: HierarchyNode = {
          id: parentId,
          projectId,
          type: 'STORY',
          bugLevel: null,
          parentId: null,
          deletedAt: null,
        };
        const validRes = validateParentRelation({ projectId, type: 'TASK' }, validStoryParent);
        return validRes.valid === true;
      }),
      getPbtParams(),
    );
  });

  it('PROP-HIER-01 (Cycle Detection): any parent cycle is ALWAYS detected while acyclic chains pass', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), (chainLen) => {
        const ids = Array.from({ length: chainLen }, (_, i) => `node-${i}`);
        // Acyclic chain: node-0 -> node-1 -> ... -> node-(n-1) -> null
        const parentMap = new Map<string, string | null>();
        for (let i = 0; i < ids.length; i++) {
          parentMap.set(ids[i]!, i + 1 < ids.length ? ids[i + 1]! : null);
        }

        // Self-cycle on root must be detected
        if (!detectCycle(ids[0]!, ids[0]!, (id) => parentMap.get(id))) {
          return false;
        }

        // Linking tail back to head introduces a cycle of length chainLen
        const tail = ids[ids.length - 1]!;
        const head = ids[0]!;
        if (!detectCycle(tail, head, (id) => parentMap.get(id))) {
          return false;
        }

        // Linking a fresh node to head is acyclic
        if (detectCycle('fresh-node', head, (id) => parentMap.get(id))) {
          return false;
        }

        return true;
      }),
      getPbtParams(),
    );
  });

  it('PROP-HIST-01: computeFieldDiffs(x, x) is always empty and every diff has oldValue !== newValue', () => {
    fc.assert(
      fc.property(arbTrackedFields, arbTrackedFields, (a, b) => {
        const selfDiff = computeFieldDiffs(a, a);
        if (selfDiff.length !== 0) {
          return false;
        }

        const abDiff = computeFieldDiffs(a, b);
        for (const d of abDiff) {
          if (d.oldValue === d.newValue) {
            return false;
          }
        }
        return true;
      }),
      getPbtParams(),
    );
  });
});
