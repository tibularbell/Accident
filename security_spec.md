# Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Gate**: All paths not explicitly matched are denied by default (`match /{document=**} { allow read, write: if false; }`).
2. **Email Verification Mandatory**: Every read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Self-Role Escalation Prevention**: Users registering at `/users/{userId}` can only create their own document with `role: 'pending'` and `status: 'pending'` (unless verified bootstrapped admin). Users cannot modify `role` or `status` on update.
4. **Master Gate & PDPA PII Isolation**: `/incidents/{incidentId}/pii/{piiId}` requires verifying the parent `/incidents/{incidentId}` document via `get()` and restricts read/write strictly to `isAdmin()` or the reporting officer (`parent.reportedBy == request.auth.uid`).
5. **Immutable Provenance & Server Timestamps**: `reportedBy` and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
6. **Terminal Outcome Locking**: Once an incident reaches `severity in ['fatal_scene', 'fatal_transit', 'fatal_hospital', 'fatal_30d']` or `hospitalOutcome == 'deceased'`, only `isAdmin()` can alter `severity` or `hospitalOutcome`.
7. **Strict Key & Size Bounds**: Every `create` enforces `hasAll` and `hasOnly`. Every `update` enforces `affectedKeys().hasOnly(...)` per action. Every string enforces `.size() <= maxLength`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Identity Spoofing on Incident Create**: Officer A sends `reportedBy: "officer_B"` -> Rejected (`data.reportedBy == request.auth.uid`).
2. **Self-Assigned Admin Role**: New user registers `/users/{uid}` with `role: "admin", status: "active"` -> Rejected.
3. **Shadow / Ghost Field Injection**: User sends `isVerified: true` inside `/incidents/{id}` -> Rejected (`hasOnly` check).
4. **Unverified Email Spoof**: Request with matching admin email but `email_verified: false` -> Rejected.
5. **PII Cross-Officer Leak**: Officer B calls `get(/incidents/{id_by_A}/pii/victim)` -> Rejected (only owner Officer A or Admin).
6. **Orphaned PII Write**: Officer A writes `/incidents/nonexistent_id/pii/victim` -> Rejected (`exists()` / `get()` Master Gate fails).
7. **Client Timestamp Forgery**: Payload sends `createdAt: "2020-01-01T00:00:00Z"` instead of server `request.time` -> Rejected.
8. **ID Poisoning**: Document creation with 500-char ID or invalid chars (`../admin`) -> Rejected (`isValidId`).
9. **1MB String Exhaustion**: Incident `locationDetail` with 20,000 characters -> Rejected (`size() <= 300`).
10. **Terminal State Overwrite by Officer**: Officer tries to change `severity` from `fatal_30d` back to `minor` -> Rejected (only Admin can override terminal state).
11. **Non-Admin Custom Field Tampering**: Officer tries to create/delete `/form_fields/{id}` -> Rejected (`isAdmin()` required).
12. **Audit Log Tampering**: Officer or Admin tries to `update` or `delete` `/audit_logs/{id}` -> Rejected (append-only).
