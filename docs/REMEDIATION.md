# Post-audit remediation T32–T41

Baseline: `f962ae0`, checkpoint branch `checkpoint/pre-remediation-f962ae0`.
Authorization: Project Owner request dated 2026-12-03. Local changes and test databases only; no push, production writes, deployment, or T42 cleanup.

| Task | Scope | Dependency | Status |
| --- | --- | --- | --- |
| T32 | Session recovery, versioned password hashing, refresh CSRF/rate limit | Baseline audit | API VERIFIED; browser pending |
| T33 | Calendar date/range validation, decoded image validation | T32 | API VERIFIED; browser pending |
| T34 | Admin CRUD and SKU pricing | T33 | IN_PROGRESS |
| T35 | Primary image/order management, pagination | T34 | TODO |
| T36 | Responsive, keyboard, modal focus, browser errors | T35 | TODO |
| T37 | Reproducible Playwright customer/admin/5-role/business E2E | T36 | TODO |
| T38 | Fresh migration, integrity, concurrency, backup/restore | T37 | TODO |
| T39 | Local performance, deployment config tests, read-only live smoke | T38 | TODO |
| T40 | Schema/OpenAPI/SRS traceability/document synchronization | T39 | TODO |
| T41 | Independent review, full regression and final evidence | T40 | TODO |

Each task follows reproduce → implement → test → review → verify → document.
Historical PASS results do not certify changed source. Task completion requires new evidence.
