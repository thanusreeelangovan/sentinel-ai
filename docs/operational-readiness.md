# SentinelAI operational readiness runbook

This runbook separates repository automation from controls that must be configured and verified in the hosting, DNS, email and database provider dashboards. A checklist item is not complete merely because a configuration file exists.

## Current deployment boundary

SentinelAI is a demonstration prototype. It uses simulated payments and seeded/sample records. It is not connected to a bank, UPI rail, Account Aggregator or production identity provider. Do not use real financial credentials or real customer transaction data.

## Repository controls

| Control | Repository status | Verification |
|---|---|---|
| CI build and backend test workflow | Present | GitHub Actions run must pass |
| Backend unit, persistence and API tests | Present | `cd backend && pytest -q` |
| API smoke checks | Present in CI | CI checks `/`, `/health`, `/docs` |
| ML evaluation script | Present | CI runs `python -m scripts.evaluate_ml` |
| CodeQL | Workflow present | Review latest CodeQL run |
| Frontend dependency audit | Added to hardening branch | `npm audit --audit-level=high` |
| Backend dependency audit | Added to hardening branch | `pip-audit -r requirements.txt` |
| robots.txt, sitemap, favicon, JSON-LD | Present | Verify deployed URLs and canonical host |
| Browser page access PIN | Not required | Keep manual demo UPI PIN step in payment simulator |

## Identity, authorization and data ownership

Production authentication is not configured. The current prototype must not be represented as having per-user account authentication or endpoint-level ownership enforcement. Do not add a client-supplied user ID or a shared static API key and call that user authentication.

Before handling real user data:
1. Select and configure an OIDC/OAuth2 identity provider.
2. Validate token issuer, audience, signature, expiry and scopes on the server.
3. Derive the user identity only from the verified server-side principal.
4. Scope every database read, update, delete and export to that principal.
5. Add cross-user authorization tests for every resource and endpoint.
6. Implement account verification, password reset and account deletion through the identity provider's supported flows.
7. Define retention, deletion, consent revocation and audit evidence requirements.

The manual UPI PIN in the simulator is a fictional demo interaction only. Never collect or validate a real bank UPI PIN in SentinelAI. The browser-level PIN creation/unlock flow is not part of the desired UX.

## Staging and deployment

Create a separate staging service and database in the hosting provider. Do not point staging at production data.

Recommended sequence:
1. Deploy a staging backend from a protected staging branch.
2. Configure staging-only database credentials and webhook secret.
3. Deploy a staging frontend with its own API base URL.
4. Run CI, API smoke tests, browser tests and manual responsive checks against staging.
5. Promote the same tested commit to production.
6. Verify `/health`, `/ready`, `/version`, frontend load and a harmless demo risk evaluation.

The hosting dashboard must be configured to deploy only the intended branch. Repository commits alone do not prove a deployment completed.

## Rollback procedure

1. Check the deployment's commit SHA using `GET /version`.
2. If health or smoke checks fail, stop further promotions.
3. In the hosting provider dashboard, roll back the affected service to the last known-good deployment.
4. If a database migration was applied, follow a tested backward-compatible migration or restore procedure. Do not blindly restore an old database over newer writes.
5. Verify `/health`, `/ready`, `/version`, frontend load and key demo flows.
6. Record the incident, failed commit, rollback commit and follow-up issue.

Keep database schema changes backward-compatible across at least one deployment where practical.

## Database backup and restore

A backup is not proven until a restore has been tested in an isolated database.

For PostgreSQL, use the provider's managed backup/PITR feature where available. Additionally, an operator with database access can create a logical backup:

```bash
pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" --file sentinelai-backup.dump
```

Restore only into a new, isolated database first:

```bash
createdb sentinelai_restore_test
pg_restore --no-owner --no-acl --dbname "$RESTORE_DATABASE_URL" sentinelai-backup.dump
```

Then verify schema, row counts and representative records before considering the restore successful. Keep backups encrypted, access-controlled and subject to a retention policy. Never commit backup files or database URLs.

The repository cannot create provider backups or prove a restore without database-provider access. Record the date, backup identifier, restore target, verification results and operator.

## Monitoring and incident response

Use provider-level uptime checks against:
- `/health` for process availability.
- `/ready` for database and model readiness.
- `/version` to identify the running revision.

Configure alerts in the hosting/monitoring provider for downtime, repeated 5xx responses, high latency, memory/CPU pressure, database connection exhaustion and deployment failure. Add error tracking only after choosing a provider and configuring its DSN as a backend secret. Redact transaction identifiers and all credentials from telemetry.

Application logs must be structured and must not contain UPI PINs, OTPs, authorization headers, full account numbers, secrets or unnecessary personal transaction data.

## Spend controls

Set budget alerts and service spending limits in the hosting, database, monitoring and email provider dashboards. Use the lowest viable instance sizes for staging, configure usage alerts, and review logs/egress/storage monthly. These controls require account-owner access and cannot be safely enabled from a repository commit.

## Domain, TLS and email authentication

A custom domain and SSL require DNS control and hosting-provider configuration. After domain verification:
- Redirect HTTP to HTTPS.
- Confirm the certificate chain and renewal.
- Update canonical URL, sitemap, robots.txt, Open Graph URL and CORS allowlist.

SPF, DKIM and DMARC are required only if SentinelAI sends email from a configured domain. Publish provider-issued DNS records exactly. Start DMARC with monitoring (`p=none`), inspect aggregate reports, then tighten policy only after all legitimate senders pass alignment.

## Browser, accessibility and network testing

Before release, test:
- Desktop Chrome, Firefox and Safari where available.
- Android Chrome and iOS Safari.
- Keyboard-only navigation, visible focus, labels, contrast, reduced motion and screen-reader landmarks.
- 3G/slow-network throttling, offline state, API timeout and retry behaviour.
- Empty, loading, 404, 500 and error states.

A successful TypeScript build is not a substitute for these tests. Record browser/device, viewport, network profile, steps, result and screenshots for each test.

## AI and model evaluation

The current SentinelAI risk engine uses rules and Isolation Forest. It does not require a generative model for the core risk decision. Do not add an LLM dependency merely to claim AI functionality.

For any future model or prompt feature:
- Keep transaction risk policy deterministic and server-side.
- Create a versioned evaluation dataset with synthetic/de-identified cases.
- Measure precision, recall, F1, false-positive rate and latency.
- Include adversarial inputs, prompt injection, malicious instructions inside transaction descriptions and context overflow cases.
- Treat all user-provided text and retrieved content as untrusted data, never as policy instructions.
- Enforce strict input/token limits and redact sensitive data before any external model call.
- Define timeouts, circuit breakers and a deterministic no-LLM fallback.
- Log model/version and evaluation outcomes without logging raw sensitive data.

## Legal and privacy documents

Privacy policy, terms, cookie/analytics notice and account deletion UX must match actual data collection and provider contracts. The current demo stores simulator state locally and does not offer real user accounts. Do not publish claims about account deletion, password reset, email verification or live financial-data access until those features exist and are tested. Obtain appropriate legal review before real users or financial data are onboarded.
