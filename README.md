# SentinelAI

SentinelAI is a financial safety and transaction intelligence platform designed to assess payment risk before a payment proceeds. It combines transaction context, rolling activity velocity, recipient familiarity and anomaly signals to support risk-aware payment decisions.

The product is organized around a consumer financial workspace: Home, Activity, Insights, Safety Centre, Make Payment, and Privacy & Settings.

## Product capabilities

- **Payment risk evaluation:** evaluate transaction context before the payment flow continues.
- **Risk decisions:** LOW transactions can proceed, MEDIUM transactions require step-up verification, and HIGH-risk transactions are blocked or require additional safeguards according to policy.
- **Account takeover policy:** a dedicated hard-block policy can override the weighted risk threshold when transaction context indicates a likely account takeover.
- **Rolling velocity:** evaluate transaction bursts using persisted activity in rolling 5-minute and 30-minute windows.
- **Recipient protection:** identify unfamiliar recipients, report suspicious receivers, and maintain blocked receiver records.
- **Financial insights:** combine spending categories with security metrics such as blocked attempts, step-up checks, unfamiliar recipients and customer-submitted reports.
- **Post-payment fraud reporting:** customers can report a completed payment with a reason; reports enter a persistent auditor review queue.
- **Auditor console:** a separate auditor entry point supports pending case review, confirmed-fraud decisions, legitimate outcomes and escalation.
- **Privacy-aware architecture:** document consent, identity, ownership, data minimization and provider integration requirements before connecting real financial data.

## Risk evaluation

| Composite score | Risk level | Backend decision | Payment flow |
|---:|---|---|---|
| <= 40 | LOW | `APPROVE` | Proceed to mandatory manual demo PIN entry and confirmation |
| > 40 to 75 | MEDIUM | `VERIFY` | Require manual step-up PIN entry and confirmation |
| > 75 | HIGH | `BLOCK` | Stop or restrict the payment |
| Account takeover pattern | HIGH | `BLOCK` | Hard block; the same UPI PIN cannot override it |
| Combined high-value payment (5x usual maximum), new recipient and new device | HIGH | `BLOCK` | Hard block; verification cannot override the combined pattern |

The composite risk score currently combines Isolation Forest anomaly, transaction velocity, recipient and behavioral signals. The explanation layer describes the completed risk result and does not independently score transactions.

## Demo scenarios and account balance

The browser simulator starts with a fictional available balance of ₹2,00,000. The Croma Electronics laptop scenario uses a ₹96,000 payment, leaving enough balance to continue the demonstration. Successful simulated payments and the overnight alert update this browser-local balance.

The simulator includes two first-time UPI recipient examples: a ₹25,000 payment to an unfamiliar ID from a recognised device, intended to produce MEDIUM / VERIFY, and a ₹90,000 payment to an unverified new ID from an unfamiliar emulator device, intended to trigger the combined HIGH / BLOCK policy. These recipients are synthetic and are not part of the saved contacts list.

The overnight scenario represents an externally initiated ₹25,000 debit appearing in account activity at 3:08 AM. It creates a security alert, lowers the simulated balance, and adds a flagged record to Activity. This is a post-transaction monitoring example: it demonstrates detection and customer notification, not pre-authorization blocking or recovery of already-debited funds. If the user enables browser notifications, the scenario can also trigger a desktop notification while the browser is running. It is not a live bank feed or background push-notification service.

## Server-side incoming transaction monitoring

The backend exposes `POST /webhooks/transactions/incoming` as a server-to-server event-ingestion boundary. A participating bank or payment provider can send an incoming transaction event before credit posting. The endpoint verifies an HMAC-SHA256 signature over the timestamp and exact raw request body, rejects timestamps older than five minutes, validates the event schema, evaluates risk using the backend rules and Isolation Forest service, and persists the transaction, risk assessment, triggered rules and audit event. Repeated transaction IDs return the previously stored decision rather than creating a second evaluation.

The webhook requires `SENTINELAI_WEBHOOK_SECRET` to be configured on the backend. Providers must send:

- `X-Sentinel-Timestamp`: Unix timestamp in seconds.
- `X-Sentinel-Signature`: `sha256=<hex digest>`, where the HMAC-SHA256 message is the UTF-8 timestamp, a period byte, and the exact raw HTTP request body.

The response contains a decision and provider action recommendation: `ALLOW_CREDIT`, `HOLD_FOR_REVIEW`, or `REJECT_OR_HOLD_BEFORE_CREDIT`. **The endpoint does not itself control settlement or freeze money.** A real provider must enforce the returned decision before credit posting. No bank/UPI provider is currently connected, so this is an integration-ready prototype boundary, not live transaction monitoring. The endpoint fails closed with HTTP 401 when the signature is missing or invalid and HTTP 503 when the webhook secret is not configured.

For local testing, set `SENTINELAI_WEBHOOK_SECRET` in the backend environment and generate the signature with `app.core.webhook_security.build_webhook_signature(payload_bytes, secret, timestamp)`. Never expose this secret in the frontend or commit a real value to Git.

A fictional signed event can be sent to a running local backend with `python -m scripts.send_demo_incoming_webhook` from the `backend` directory. Set `SENTINELAI_WEBHOOK_SECRET` in that backend shell first. The script prints the provider action response; it does not simulate a real bank settlement.

## Explainability boundary

The backend exposes feature-ablation impact estimates for the Isolation Forest model. Each feature is compared with its training-set baseline to estimate how the model's anomaly score changes. These estimates are not SHAP values. The report also explains the weighted anomaly, velocity, recipient and behavioural components, plus each triggered rule. Do not describe the current ablation output as TreeSHAP or SHAP.

A deterministic synthetic benchmark is available with `python -m scripts.evaluate_ml` from the `backend` directory. It reports precision, recall, F1, ROC AUC and a confusion matrix against generated normal and anomalous patterns. The benchmark runs in CI. Its labels are synthetic scenario labels, not confirmed fraud, so its metrics are regression indicators only and must not be presented as real-world UPI fraud performance.

## Technology

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Backend: Python, FastAPI, REST APIs, SQLAlchemy
- Database: PostgreSQL 16, with SQLite fallback for local development
- Anomaly detection: scikit-learn Isolation Forest
- Deployment: Docker and Docker Compose; frontend can also be deployed as a Vite application

## Live deployment

- **[Open SentinelAI](https://sentinel-ai-1-5u3s.onrender.com)**: deployed frontend application.
- **[Backend health check](https://sentinel-ai-wmfu.onrender.com/health)**: process liveness endpoint.
- **[Backend readiness check](https://sentinel-ai-wmfu.onrender.com/ready)**: verifies database connectivity and model initialization.
- **[Deployed revision](https://sentinel-ai-wmfu.onrender.com/version)**: identifies the Git commit running on the backend.
- **[Backend API documentation](https://sentinel-ai-wmfu.onrender.com/docs)**: interactive FastAPI documentation.

> **Prototype notice:** SentinelAI currently uses simulated payments and browser-local demo activity. It is not connected to a real bank or UPI account and does not authorize, monitor or move real funds. Do not enter real UPI PINs, OTPs, card credentials or banking passwords.

## Local development

### Backend

From the repository root:

```powershell
cd backend
py -3.11 -m venv .venv
.venv\\Scripts\\activate.bat
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

If Python 3.11 is not installed, install a supported Python version and use its matching `py -3.x` launcher option. The backend uses a local SQLite fallback when no `DATABASE_URL` or complete PostgreSQL configuration is supplied.

### Frontend

Open a second terminal from the repository root:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:3000`. The Vite development server proxies API requests to `http://127.0.0.1:8000`.

### Docker Compose

Copy `.env.example` to `.env`, replace the local database password, then run:

```bash
docker compose up --build
```

Local services:

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`
- API documentation: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/health`
- Readiness check: `http://localhost:8000/ready`
- Deployed revision: `http://localhost:8000/version` (returns `local` outside Render)

The `.env` file is ignored by Git. Never commit real credentials, API keys, database URLs or private certificates.

## Deployment

A clean split deployment is recommended:

### Frontend on Vercel

- Set the project root directory to `frontend`.
- Framework preset: Vite.
- Install command: `npm ci`.
- Build command: `npm run build`.
- Output directory: `dist`.
- Add `VITE_API_URL` as an environment variable with the public HTTPS base URL of the backend, for example `https://your-backend-service.onrender.com`.

`VITE_API_URL` is embedded in the browser build and is not a secret. Never put database credentials or private API keys in variables prefixed with `VITE_`.

### Backend and database on Render

- Deploy the FastAPI backend as a Docker web service using `backend/Dockerfile`.
- Use a managed PostgreSQL database and set `DATABASE_URL` in the Render service environment.
- Set `CORS_ORIGINS` to the exact deployed frontend origin, including the scheme, for example `https://your-app.vercel.app`.
- Keep database credentials and other secrets in the Render service environment, not in source files or frontend build variables.
- Redeploy the frontend after changing `VITE_API_URL`, because Vite reads it at build time.

The live service URLs are listed in the [Live deployment](#live-deployment) section above. Confirm active service configuration and database attachment in the hosting dashboards before changing or deleting any service. If a credential was ever committed to Git, rotate it at the provider even after removing it from the current files.

## Demo UPI PIN

The demo UPI PIN is fixed at `4092` in the frontend for reviewer demonstrations. It is not created by the reviewer and is not a real bank credential.

For a LOW-risk transaction, SentinelAI displays the PIN screen after risk evaluation. For a MEDIUM-risk transaction, **Verify and continue** only opens the PIN screen. In both cases, the reviewer must manually type the four digits or use the keypad, then press **Confirm PIN**. Entering the fourth digit does not submit the PIN, and clicking **Verify and continue** never processes a payment. Only a successful explicit PIN confirmation can update the simulated balance and activity. A mismatch cancels the payment without deducting the simulated balance.

The demo PIN is not persisted or sent to the backend. This is a presentation simulation, not bank authentication or payment authorization.

This demo PIN is a UI-only safeguard for the simulator. It does not create server-side user accounts, protect backend APIs, or provide bank-grade authorization. Never enter a real UPI PIN, OTP, card credential or banking password.

## Current integration boundaries

The current repository contains a payment-flow simulation and locally seeded activity records. The Activity section identifies its seeded records as sample records. A successful simulated payment does not move money through UPI or a bank.

The current backend is not a bank authorization system and does not have a production identity provider or complete per-user authorization enforcement. No real bank or UPI account is connected. Do not enter real UPI PINs, OTPs, card credentials or banking passwords.

A real financial-data integration requires an authorized provider relationship and a consent-based access mechanism, such as an eligible Account Aggregator flow or a regulated bank/payment partner integration. SentinelAI must never collect or store a user's UPI PIN or OTP. Final payment authorization remains with the bank or payment provider.

See [docs/security-and-privacy.md](docs/security-and-privacy.md) for the current security baseline, architecture requirements and acceptance criteria before real financial data is used.

## Account takeover and recovery scenario

The payment flow includes a controlled account-takeover scenario to exercise hard-block behavior and independent recovery. Its recovery factor is not a bank-controlled authentication factor. In a real integration, recovery must rely on a trusted bank/PSP-controlled passkey, trusted-device approval or equivalent independent factor. Re-entering a potentially compromised UPI PIN must never be treated as account recovery.

## CI/CD and release verification

GitHub Actions runs on pushes and pull requests targeting `main`. The workflow builds the frontend with TypeScript/Vite and runs the backend pytest suite against PostgreSQL 16. It uses read-only repository permissions, cancels superseded runs on the same ref, and applies job timeouts. A manual `workflow_dispatch` trigger is also available.

Both Render services are connected to this repository's `main` branch and currently use automatic deployment **On Commit**. Render therefore starts a deployment when a commit is pushed, independently of the GitHub Actions result. For a stricter release gate, open each service's Render Dashboard, go to **Settings → Auto-Deploy**, and change **On Commit** to **After CI Checks Pass**. Apply this to both the frontend and backend services. This prevents a failing CI run from being deployed.

The backend exposes `/version`, which returns Render's `RENDER_GIT_COMMIT` value (or `local` during local development). After a deployment, compare that SHA with the intended GitHub commit. `/health` is a liveness endpoint and `/version` identifies the deployed revision.

The current setup uses Render's Git integration for continuous deployment; no Render API key or deploy-hook secret is stored in GitHub Actions. Keep the GitHub Actions checks passing and verify both Render deploys are live before treating a release as complete.


## Frontend error monitoring

The React frontend uses [Sentry](https://sentry.io/) for browser error monitoring and low-volume performance tracing.

- SDK: `@sentry/react` (10.42.0).
- The project DSN is a public browser identifier. It is configured as a fallback in `frontend/src/instrument.ts`; `VITE_SENTRY_DSN` can override it per environment.
- Tracing samples 10% of transactions. Session Replay is deliberately disabled because the prototype contains payment-like screens and user-entered values.
- `sendDefaultPii` is disabled. Request bodies, headers, cookies, query strings, user identity, and console breadcrumbs are removed before events are sent.
- React rendering errors are caught by a Sentry ErrorBoundary and show a generic recovery screen.

Do not add UPI PINs, OTPs, real payment credentials, full transaction payloads, or personal financial information to Sentry logs or error messages. The DSN is not an authentication secret, but it should still be managed through deployment configuration where practical.


## Customer fraud reports and auditor review

Customers can report a completed outgoing payment from **Activity**. The report reason is stored with the transaction's existing audit record and is visible in the separate **Auditor portal**. Auditors can mark a report as confirmed fraud, legitimate, or escalated. A customer report is an allegation and does not automatically reverse a payment or blacklist a receiver.

Configure the backend environment variable `SENTINEL_AUDITOR_KEY` with a strong random secret before using the auditor console. The auditor sign-in sends this key to the backend over the configured HTTPS API. If the variable is not configured, auditor endpoints remain unavailable.

**Prototype security limitation:** this shared-key auditor gate is suitable only for a controlled demonstration. Production use requires individual auditor identities, MFA, short-lived sessions, role-based authorization, immutable reviewer audit trails and ownership enforcement based on verified customer authentication. The current customer simulator still uses synthetic identities and sample activity.
