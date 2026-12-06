import { describe, expect, it } from 'vitest';
import { ReplayQueueStateMachine, type SyncBoardItem } from '../src/index.js';

describe('ReplayQueueStateMachine (Example-Based Tests)', () => {
  const baseItem: SyncBoardItem = {
    id: 'item-1',
    columnId: 'col-todo',
    swimlaneId: 'lane-std',
    assigneeId: 'u1',
    rankCode: '0|UUUUUU:',
    version: 5,
    title: 'Implement Sync',
    remainingWork: 4,
    deletedAt: null,
  };

  it('executes 4-step reconnect sync: buffer -> snapshot -> replace -> replay newer events', () => {
    let state = ReplayQueueStateMachine.createInitialState();
    state = ReplayQueueStateMachine.onSocketConnected(state);
    expect(state.mode).toBe('BUFFERING');

    // Outdated event (v4) and newer event (v6) arrive while buffering
    state = ReplayQueueStateMachine.onSocketEventReceived(state, {
      type: 'ITEM_UPSERTED',
      item: { ...baseItem, columnId: 'col-old', version: 4 },
    });
    state = ReplayQueueStateMachine.onSocketEventReceived(state, {
      type: 'ITEM_UPSERTED',
      item: { ...baseItem, columnId: 'col-review', version: 6 },
    });

    // Snapshot returns version 5; replay should discard v4 and apply v6
    state = ReplayQueueStateMachine.onSnapshotLoaded(state, {
      snapshotVersion: 5,
      items: [baseItem],
    });

    expect(state.mode).toBe('LIVE');
    expect(state.eventQueue).toHaveLength(0);
    expect(state.itemsById['item-1']?.version).toBe(6);
    expect(state.itemsById['item-1']?.columnId).toBe('col-review');
  });

  it('rolls back optimistic move cleanly on 409 conflict', () => {
    let state = ReplayQueueStateMachine.createInitialState();
    state = ReplayQueueStateMachine.onSnapshotLoaded(state, {
      snapshotVersion: 5,
      items: [baseItem],
    });

    state = ReplayQueueStateMachine.applyOptimisticMove(state, 'tx-1', {
      itemId: 'item-1',
      columnId: 'col-doing',
      swimlaneId: 'lane-std',
      rankCode: '0|UUUUUV:',
    });
    expect(state.itemsById['item-1']?.columnId).toBe('col-doing');

    state = ReplayQueueStateMachine.rollbackOptimisticMove(state, 'tx-1');
    expect(state.itemsById['item-1']).toEqual(baseItem);
    expect(state.pendingTxMap['tx-1']).toBeUndefined();
  });
});
