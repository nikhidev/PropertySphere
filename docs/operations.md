# Operations and review

Protect the default branch and require reviewed changes for access rules, lease overlap, charge calculations and migrations. Run the verification workflow, build images and verify a disposable staging deployment. Require an approved release before promoting it.

For a public deployment, provision a host and DNS record. Use unique secrets, set COOKIE_SECURE=1, start Compose, and use Caddy with PROPERTYSPHERE_DOMAIN. Keep PostgreSQL, Redis and FastAPI behind the app. Verify HTTPS, request logs and health checks. Encrypt backups off-host and restore into a disposable database with pg_restore. Compare lease, payment and maintenance counts before reporting the result.

## Incident drills

- **Availability mismatch**. Compare unit ID and effective dates. Concurrent activation on overlapping dates must have one winner. Adjacent intervals can coexist.
- **Duplicate application**. Repeat the same unit, applicant and term. Expect 409 and a single application record.
- **Payment mismatch**. Compare the expected charge and persisted payment reference. Replay the same reference. A different reference must not create another record for a paid charge.
- **Document exposure**. Try a known document path as an unrelated prospect. Verify a 404 and confirm ownership checks on the download endpoint.
- **Failed lease workflow**. Try to activate a pending application and confirm there are no lease or charge rows. Check request ID, application audit and transaction state.
- **Worker failure**. Inspect the failed BullMQ job and notification record. Retry the existing job after fixing the dependency and check for one recorded event.
