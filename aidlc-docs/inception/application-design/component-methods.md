# สัญญาเมธอดและอินเทอร์เฟซของแต่ละ Component — BoardSync (Component Methods)

เอกสารนี้กำหนด **Method Signatures และ Input/Output Contracts** ระดับสูงของแต่ละ Component เพื่อให้ขอบเขตการเรียกใช้งานระหว่างโมดูลชัดเจน (หมายเหตุ: กฎทางธุรกิจเชิงละเอียด Edge Cases และ Property Invariants จะกำหนดต่อในขั้น **Functional Design** ระยะ Construction)

---

## 1. Shared Domain (`packages/shared`)

### 1.1 `LexoRankEngine`
```ts
export interface LexoRankEngine {
  firstRank(bucket?: 0 | 1 | 2): string;
  rankAfter(current: string, withEntropy?: boolean): string;
  rankBefore(current: string, withEntropy?: boolean): string; // Step-down for Open Bounds
  rankBetween(prev: string | null, next: string | null, withEntropy?: boolean): string;
  parseRank(rank: string): { bucket: number; major: string; minor: string };
  getMinorLength(rank: string): number;
  generateRebalancedRanks(count: number, nextBucket?: 0 | 1 | 2): string[];
}
```
- **หน้าที่**: คำนวณลำดับ Base-62 O(1) และคืนชุด Rank ที่เว้นระยะห่างเท่ากันสำหรับ Rebalancing (โยน `DuplicateRankError` หาก `prev === next`)

### 1.2 `CapacityOverlapEngine`
```ts
export interface CapacityOverlapEngine {
  calculateMemberCapacity(input: MemberCapacityInput): MemberCapacityResult;
  calculateTeamCapacity(members: MemberCapacityInput[], tasks: LeafTaskSnapshot[]): TeamCapacitySummary;
  calculateCrossProjectOverlap(input: CrossProjectOverlapInput): OverlapTimelineResult;
  filterLeafWorkloadTasks(items: WorkItemHierarchyNode[]): LeafTaskSnapshot[];
}
```
- **หน้าที่**: คำนวณ $C_i, C_{\text{team}}, L_i, U_i$, คัดกรองเฉพาะ Leaf operational tasks ตามกฎไม่นับซ้ำ และคำนวณตารางวันซ้อนทับ/ภาระชั่วโมงรวมข้าม Project

### 1.3 `PolicyEvaluator` (`packages/shared/src/rbac`)
```ts
export interface PolicyEvaluator {
  resolveEffectivePolicy(assignments: RoleAssignment[]): EffectivePolicy;
  canPerform(policy: EffectivePolicy, action: PermissionKey, context: ResourceContext): boolean;
  canViewWorkItem(policy: EffectivePolicy, item: WorkItemAccessMeta, viewerId: string): boolean;
  canAssignRole(actorPolicy: EffectivePolicy, targetRolePermissions: PermissionKey[]): boolean;
}
```
- **หน้าที่**: ประเมินสิทธิ์แบบ Deny-by-default ทั้ง Visibility Scope, Action Permissions และตรวจป้องกัน Privilege Escalation ตอนเชิญสมาชิก

### 1.4 `ReplayQueueStateMachine` (`packages/shared/src/sync`)
```ts
export interface ReplayQueueStateMachine {
  createInitialState(): SyncState;
  onSocketConnected(state: SyncState): SyncState; // เข้าสู่โหมด BUFFERING
  onSocketEventReceived(state: SyncState, event: BoardEvent): SyncState;
  onSnapshotLoaded(state: SyncState, snapshot: BoardSnapshot): SyncState; // ทับ Snapshot + Replay version > snapshot.version -> LIVE
  onSocketDisconnected(state: SyncState): SyncState;
  applyOptimisticMove(state: SyncState, txId: string, patch: CardMovePatch): SyncState;
  commitOptimisticMove(state: SyncState, txId: string, confirmed: WorkItemDTO): SyncState;
  rollbackOptimisticMove(state: SyncState, txId: string): SyncState;
}
```
- **หน้าที่**: ควบคุมวงจรชีวิต Optimistic UI + Rollback และ 4-Step WebSocket Replay Queue อย่างเป็นระบบ

---

## 2. Backend Modules (`apps/api`)

### 2.1 `AuthService` (`modules/auth`)
```ts
export interface AuthService {
  login(input: { email: string; password: string; ip: string; userAgent: string }): Promise<LoginResult>;
  verifyMfa(input: { mfaChallengeToken: string; totpCode: string }): Promise<SessionResult>;
  enrollMfa(userId: string): Promise<{ otpauthUrl: string; recoveryCodes: string[] }>;
  confirmMfaEnrollment(userId: string, totpCode: string): Promise<void>;
  refreshSession(sessionToken: string): Promise<SessionResult>;
  logout(sessionId: string): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void>;
}
```

### 2.2 `RbacService` (`modules/rbac`)
```ts
export interface RbacService {
  listRoles(): Promise<RoleDTO[]>;
  createCustomRole(actorId: string, input: CreateRoleInput): Promise<RoleDTO>;
  updateCustomRole(actorId: string, roleId: string, input: UpdateRoleInput): Promise<RoleDTO>;
  deleteCustomRole(actorId: string, roleId: string): Promise<void>;
  getUserEffectivePolicy(userId: string, scope?: { projectId?: string; teamId?: string }): Promise<EffectivePolicy>;
}
```

### 2.3 `ProjectTeamService` (`modules/projects`)
```ts
export interface ProjectTeamService {
  createTeam(actorId: string, input: CreateTeamInput): Promise<TeamDTO>;
  createProject(actorId: string, input: CreateProjectInput): Promise<ProjectDTO>;
  listAccessibleProjects(userId: string): Promise<ProjectSummaryDTO[]>;
  inviteMemberToProject(actorId: string, projectId: string, input: InviteMemberInput): Promise<InvitationDTO>;
  respondToInvitation(userId: string, invitationId: string, decision: 'ACCEPTED' | 'DECLINED'): Promise<InvitationDTO>;
  revokeInvitation(actorId: string, projectId: string, invitationId: string): Promise<void>;
  updateMemberProjectRole(actorId: string, projectId: string, targetUserId: string, roleId: string): Promise<void>;
}
```

### 2.4 `WorkItemService` (`modules/work-items`)
```ts
export interface WorkItemService {
  createWorkItem(actorId: string, projectId: string, input: CreateWorkItemInput): Promise<WorkItemDTO>;
  getWorkItemById(actorId: string, workItemId: string): Promise<WorkItemDetailDTO>;
  updateWorkItem(actorId: string, workItemId: string, input: UpdateWorkItemInput): Promise<WorkItemDTO>;
  deleteWorkItem(actorId: string, workItemId: string): Promise<void>;
  listBacklogTree(actorId: string, projectId: string, filter: BacklogFilter): Promise<WorkItemTreeNode[]>;
  runOrphanCheck(actorId: string, projectId: string): Promise<OrphanReportDTO>;
  addComment(actorId: string, workItemId: string, body: string): Promise<CommentDTO>;
  getHistory(actorId: string, workItemId: string): Promise<WorkItemHistoryDTO[]>;
}
```

### 2.5 `BoardService` (`modules/board-lexorank`)
```ts
export interface BoardService {
  getBoardSnapshot(actorId: string, projectId: string, query: BoardSnapshotQuery): Promise<BoardSnapshotDTO>;
  moveCard(actorId: string, workItemId: string, input: MoveCardInput): Promise<MoveCardResultDTO>;
  configureColumns(actorId: string, projectId: string, columns: ColumnConfigInput[]): Promise<BoardColumnDTO[]>;
  configureSwimlanes(actorId: string, projectId: string, swimlanes: SwimlaneConfigInput[]): Promise<SwimlaneDTO[]>;
  rebalanceColumn(columnId: string, reason: 'MINOR_OVERFLOW' | 'DUPLICATE_COLLISION'): Promise<RebalanceResult>;
}
```

### 2.6 `SprintCapacityService` (`modules/sprints-capacity`)
```ts
export interface SprintCapacityService {
  createSprint(actorId: string, projectId: string, input: CreateSprintInput): Promise<SprintDTO>;
  upsertMemberCapacities(actorId: string, sprintId: string, entries: CapacityEntryInput[]): Promise<CapacityDTO[]>;
  copyCapacityFromPreviousSprint(actorId: string, targetSprintId: string): Promise<CapacityDTO[]>;
  upsertDaysOff(actorId: string, sprintId: string, input: DaysOffInput): Promise<void>;
  getSprintCapacitySummary(actorId: string, sprintId: string): Promise<SprintCapacitySummaryDTO>;
  reassignTaskViaCapacityBar(actorId: string, taskId: string, newAssigneeId: string, version: number): Promise<WorkItemDTO>;
  moveStoryWithTasksToSprint(actorId: string, storyId: string, targetSprintId: string | null): Promise<MoveStoryResultDTO>;
  getMyWorkByProject(userId: string, query: MyWorkQuery): Promise<MyWorkByProjectDTO>;
  getMyOverlapTimeline(userId: string, range: DateRangeInput): Promise<OverlapTimelineResult>;
  getSprintAnalytics(actorId: string, projectId: string, sprintId: string): Promise<SprintAnalyticsDTO>;
  getPortfolioRollup(actorId: string, filter: PortfolioFilter): Promise<PortfolioRollupDTO>;
}
```

### 2.7 `RealtimeEventBus` & `RealtimeGateway` (`modules/realtime`)
```ts
export interface RealtimeEventBus {
  publish(channel: string, event: BoardDomainEvent): Promise<void>;
  subscribe(channel: string, handler: (event: BoardDomainEvent) => void): Promise<() => Promise<void>>;
  healthCheck(): Promise<boolean>;
}

export interface RealtimeGateway {
  handleConnection(socket: AuthenticatedWebSocket, projectId: string): Promise<void>;
  dispatchAuthorizedEvent(event: BoardDomainEvent): Promise<void>;
}
```

### 2.8 `AuditService` (`modules/audit`)
```ts
export interface AuditService {
  record(entry: AuditRecordInput): Promise<void>;
  recordSecurityEvent(event: SecurityEventInput): Promise<void>;
  queryAuditLogs(actorId: string, filter: AuditQueryFilter): Promise<PaginatedAuditLogsDTO>;
}
```
