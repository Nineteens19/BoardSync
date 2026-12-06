import fc from 'fast-check';
import { describe, it } from 'vitest';
import {
  ReplayQueueStateMachine,
  type BoardEvent,
  type SyncBoardItem,
  type SyncState,
} from '../src/index.js';
import { arbSyncBoardItem } from './generators/domain-arbitraries.js';
import { assertProperty } from './helpers/pbt-config.js';

interface CanonicalServerModel {
  serverVersion: number;
  items: Record<string, SyncBoardItem>;
  clientSnapshotReady: boolean;
}

class ConnectCmd implements fc.Command<CanonicalServerModel, SyncState> {
  check(): boolean {
    return true;
  }
  run(model: CanonicalServerModel, real: SyncState): void {
    const next = ReplayQueueStateMachine.onSocketConnected(real);
    Object.assign(real, next);
    model.clientSnapshotReady = false;
  }
  toString(): string {
    return 'Connect';
  }
}

class ServerMutateAndEmitCmd implements fc.Command<CanonicalServerModel, SyncState> {
  constructor(
    private readonly itemId: string,
    private readonly columnId: string,
  ) {}
  check(): boolean {
    return true;
  }
  run(model: CanonicalServerModel, real: SyncState): void {
    model.serverVersion += 1;
    const prev = model.items[this.itemId];
    const updated: SyncBoardItem = {
      id: this.itemId,
      columnId: this.columnId,
      swimlaneId: prev?.swimlaneId ?? 'lane-std',
      assigneeId: prev?.assigneeId ?? null,
      rankCode: prev?.rankCode ?? '0|UUUUUU:',
      version: model.serverVersion,
      title: prev?.title ?? `Card ${this.itemId}`,
      remainingWork: prev?.remainingWork ?? 2,
      deletedAt: null,
    };
    model.items[this.itemId] = updated;

    // Emit live/buffered WS event unless disconnected
    if (real.mode === 'BUFFERING' || real.mode === 'LIVE') {
      const ev: BoardEvent = { type: 'ITEM_UPSERTED', item: updated };
      const next = ReplayQueueStateMachine.onSocketEventReceived(real, ev);
      Object.assign(real, next);
    }
  }
  toString(): string {
    return `ServerMutate(${this.itemId}->${this.columnId})`;
  }
}

class DisconnectCmd implements fc.Command<CanonicalServerModel, SyncState> {
  check(): boolean {
    return true;
  }
  run(model: CanonicalServerModel, real: SyncState): void {
    const next = ReplayQueueStateMachine.onSocketDisconnected(real);
    Object.assign(real, next);
    model.clientSnapshotReady = false;
  }
  toString(): string {
    return 'Disconnect';
  }
}

class FetchSnapshotCmd implements fc.Command<CanonicalServerModel, SyncState> {
  check(_model: CanonicalServerModel): boolean {
    return true;
  }
  run(model: CanonicalServerModel, real: SyncState): void {
    const snapshotItems = Object.values(model.items).map((i) => ({ ...i }));
    const next = ReplayQueueStateMachine.onSnapshotLoaded(real, {
      snapshotVersion: model.serverVersion,
      items: snapshotItems,
    });
    Object.assign(real, next);
    model.clientSnapshotReady = true;

    // Invariant: immediately after snapshot+replay, client state matches canonical server items
    for (const [id, srvItem] of Object.entries(model.items)) {
      const cliItem = real.itemsById[id];
      if (!cliItem || cliItem.version !== srvItem.version || cliItem.columnId !== srvItem.columnId) {
        throw new Error(`State divergence after SnapshotLoaded for ${id}`);
      }
    }
  }
  toString(): string {
    return 'FetchSnapshot';
  }
}

describe('ReplayQueueStateMachine (Property-Based Tests)', () => {
  it('PROP-SYNC-01: Stateful model-based PBT converges to canonical server state across arbitrary WS disconnect/reconnect/replay sequences', () => {
    const cmdArb = fc.commands(
      [
        fc.constant(new ConnectCmd()),
        fc.constant(new DisconnectCmd()),
        fc.constant(new FetchSnapshotCmd()),
        fc
          .tuple(
            fc.constantFrom('item-1', 'item-2', 'item-3'),
            fc.constantFrom('col-todo', 'col-doing', 'col-done'),
          )
          .map(([id, col]) => new ServerMutateAndEmitCmd(id, col)),
      ],
      { maxCommands: 30 },
    );

    assertProperty(
      fc.property(cmdArb, (cmds) => {
        const setup = () => ({
          model: { serverVersion: 0, items: {}, clientSnapshotReady: false } as CanonicalServerModel,
          real: ReplayQueueStateMachine.createInitialState(),
        });
        fc.modelRun(setup, cmds);
        return true;
      }),
    );
  });

  it('PROP-SYNC-02: receiving duplicate events in LIVE mode is strictly idempotent', () => {
    assertProperty(
      fc.property(
        arbSyncBoardItem('item-1', 3),
        arbSyncBoardItem('item-1', 4),
        (initial, update) => {
          let state = ReplayQueueStateMachine.onSnapshotLoaded(
            ReplayQueueStateMachine.createInitialState(),
            { snapshotVersion: 3, items: [initial] },
          );
          const ev: BoardEvent = { type: 'ITEM_UPSERTED', item: update };
          const once = ReplayQueueStateMachine.onSocketEventReceived(state, ev);
          const twice = ReplayQueueStateMachine.onSocketEventReceived(once, ev);
          return JSON.stringify(once) === JSON.stringify(twice);
        },
      ),
    );
  });

  it('PROP-SYNC-03: rollbackOptimisticMove is the exact inverse of applyOptimisticMove', () => {
    assertProperty(
      fc.property(
        arbSyncBoardItem('item-1', 5),
        fc.constantFrom('col-todo', 'col-doing', 'col-done'),
        (initial, targetCol) => {
          const live = ReplayQueueStateMachine.onSnapshotLoaded(
            ReplayQueueStateMachine.createInitialState(),
            { snapshotVersion: 5, items: [initial] },
          );
          const optimistic = ReplayQueueStateMachine.applyOptimisticMove(live, 'tx-1', {
            itemId: 'item-1',
            columnId: targetCol,
            swimlaneId: 'lane-exp',
            rankCode: '0|UUUUUZ:',
          });
          const rolledBack = ReplayQueueStateMachine.rollbackOptimisticMove(optimistic, 'tx-1');
          return JSON.stringify(rolledBack.itemsById) === JSON.stringify(live.itemsById);
        },
      ),
    );
  });
});
