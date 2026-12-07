# Component Dependencies & Data Flow — Multi-Tenant Platform & Google OAuth (`v2.0`)

## Dependency Matrix

| Component | Depends On | Communication Pattern |
|---|---|---|
| `apps/web` (AppShell / OrgSwitcher / Platform / Settings / Login) | `apps/api` REST + WS, `packages/shared` | HTTPS JSON (HttpOnly Cookies) + Browser 302 Redirect for OAuth |
| `TenantAuthGuard` (`rbac.guard.ts`) | `AuthService`, `OrganizationsService` (DB), `PolicyEvaluator` | Fastify `preHandler` hook (Synchronous in-process + DB query) |
| `OrganizationsService` | PostgreSQL (`organizations`, `organization_members`, `organization_invitations`, `user_sessions`), `AuditService` | Drizzle ORM Transactions (`SELECT ... FOR UPDATE` for quotas) |
| `GoogleOAuthService` | Google OAuth2 Token & JWKS HTTPS endpoints, `AuthService`, `OrganizationsService`, `AuditService` | Outbound HTTPS `fetch` (5s timeout + 1 retry + JWKS cache) + In-process service calls |
| Existing Services (`Projects`, `WorkItems`, `Board`, `Sprints`, `Rbac`, `RealtimeGateway`) | `TenantAuthGuard` (`actor.activeOrganizationId`), PostgreSQL, `AuditService` | Mandatory `organization_id` predicate & assertion on every call |

---

## Architecture & Data Flow Diagram

### Mermaid Diagram
```mermaid
flowchart LR
    Browser["Web SPA<br/>(Login / Org Switcher / Platform Console)"]
    Google["Google OIDC<br/>(Auth / Token / JWKS)"]
    Guard["TenantAuthGuard<br/>(Session + Active Org + MFA)"]
    OrgSvc["OrganizationsService<br/>(Orgs / Quotas / Invites / Switch)"]
    OAuthSvc["GoogleOAuthService<br/>(PKCE / AES State / JWKS Verify)"]
    AuthSvc["AuthService<br/>(Sessions / MFA / Passwords)"]
    DomainSvcs["Tenant-Scoped Domain Services<br/>(Projects / Board / Sprints / Radar / WS)"]
    PG[("PostgreSQL 16<br/>(organizations + organization_id)")]

    Browser -->|"REST / WS (HttpOnly Cookie)"| Guard
    Browser -->|"302 Redirect (/auth/google/start)"| OAuthSvc
    OAuthSvc -->|"Auth Code + PKCE / JWKS (5s timeout)"| Google
    Google -->|"Callback (/auth/google/callback)"| OAuthSvc
    OAuthSvc --> AuthSvc
    OAuthSvc --> OrgSvc
    Guard --> AuthSvc
    Guard --> OrgSvc
    Guard --> DomainSvcs
    AuthSvc --> PG
    OrgSvc --> PG
    DomainSvcs --> PG
```

### Text Alternative
```text
Browser (Web SPA)
  |-- [REST / WebSocket + HttpOnly Cookie] --> TenantAuthGuard (resolves Session, MFA, activeOrganizationId, Org Status)
  |                                              |-- --> OrganizationsService (Org CRUD, Quotas, Switch, Invites) --> PostgreSQL 16
  |                                              |-- --> Tenant-Scoped Domain Services (Projects, Board, Sprints, My Work, PM Radar, WS) --> PostgreSQL 16
  |
  |-- [302 Redirect /api/v1/auth/google/start] --> GoogleOAuthService (PKCE S256 + AES-256-GCM State Cookie)
                                                      |-- [HTTPS 5s timeout + 1 retry] --> Google OIDC (Auth / Token / JWKS)
                                                      |-- [Callback Verified] --> AuthService + OrganizationsService --> PostgreSQL 16
```
