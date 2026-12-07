# Unit-to-Story & Requirements Mapping (`v2.0`)

ทุก User Story (`US-26` – `US-37`: 12/12 Stories) และทุก Functional Requirement (`FR-MT-01..06`, `FR-GA-01..06`) ถูกจัดสรรครบ 100%:

| Unit | User Stories | Functional Requirements | Key PBT & Security Coverage |
|---|---|---|---|
| **Unit 5** (`unit-5-multitenant-org-platform`) | `US-26`, `US-27`, `US-28`, `US-29`, `US-30`, `US-31` (**6 Stories**) | `FR-MT-01`, `FR-MT-02`, `FR-MT-03`, `FR-MT-04`, `FR-MT-05`, `FR-MT-06` | `SECURITY-05/06/08/14`, `PBT-03` (Tenant Isolation & Quota Invariants), `RESILIENCY-04` (Additive Idempotent Migration) |
| **Unit 6** (`unit-6-google-oauth-account-security`) | `US-32`, `US-33`, `US-34`, `US-35`, `US-36`, `US-37` (**6 Stories**) | `FR-GA-01`, `FR-GA-02`, `FR-GA-03`, `FR-GA-04`, `FR-GA-05`, `FR-GA-06` | `SECURITY-03/04/08/09/10/11/12/13/14/15`, `PBT-02/03/04` (OAuth State Round-Trip, Account Resolution Idempotency, Domain Allowlist, Lockout Guard), `RESILIENCY-10` (5s Timeout/Retry/JWKS Cache/Graceful Degradation) |

- **Unassigned Stories**: `0` (12/12 mapped)
- **Unassigned Requirements**: `0` (12/12 mapped)
