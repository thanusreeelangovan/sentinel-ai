# SentinelAI Demo Scenario

## Demo Goal

Demonstrate that SentinelAI evaluates a digital payment before final authorization, produces an explainable risk result, applies a risk-specific action and persists the evaluation for later inspection.

## Recommended Demo Order

### 0. New reviewer PIN setup

On each fresh page load, create a 4-digit demo PIN and confirm it. The same session PIN authorizes simulated payments and is used for the medium-risk step-up challenge. The PIN is held in memory only and is cleared by a page refresh. Never use a real bank or UPI PIN.

### 1. Health and deployment

Start the Dockerized stack and show that the frontend, FastAPI backend and PostgreSQL services are running. The backend health endpoint is:

```http
GET /health
```

Expected response:

```json
{"status":"ok"}
```

### 2. Normal transaction

Submit a transaction whose contextual signals produce a composite score of 40 or below.

Expected backend behavior:

```text
Risk level: LOW
Decision: APPROVE
Action: proceed normally
```

Narration: SentinelAI evaluates the payment before authorization. Since the risk remains within the normal range, the transaction proceeds without additional friction.

### 3. Medium-risk transaction

Submit a transaction that produces a score above 40 and at most 75.

Expected backend behavior:

```text
Risk level: MEDIUM
Decision: VERIFY
Action: step-up verification required
```

Authorize the simulated payment with the session demo PIN. After the MEDIUM decision, re-enter the same PIN for step-up verification. A mismatch cancels the payment and leaves the simulated balance unchanged; a match allows the payment to proceed.

Narration: SentinelAI detected elevated risk but not enough evidence for a hard block, so it introduces an additional verification step. The second entry must match the PIN the reviewer created at the start of the session.

### 4. High-risk transaction

Submit a transaction that produces a score above 75.

Expected backend behavior:

```text
Risk level: HIGH
Decision: BLOCK
Action: intercept the transaction
```

Show the high-risk warning, triggered signals, risk report and report/block-recipient actions. No PIN entry can override a HIGH-risk block, and no simulated funds are deducted.

Narration: Instead of discovering suspicious activity after the transfer, SentinelAI intercepts the payment at the pre-authorization stage and surfaces the reasons that caused the high-risk decision.

### 5. Explainability

For medium and high-risk cases, show the risk score, reason codes, risk breakdown and user-facing explanation. Detailed risk information is available at:

```http
GET /transactions/{transaction_id}/risk-details
```

Emphasize that explanations describe an existing decision. They do not independently score transactions.

### 6. Persistence

Show the evaluated transaction through:

```http
GET /transactions
GET /transactions/{transaction_id}
```

This demonstrates that the risk result is persisted rather than existing only in frontend state.

### 7. Report transaction

For an evaluated transaction, call:

```http
POST /transactions/{transaction_id}/report
```

The report is stored as an audit event without rescoring the transaction. Re-reporting the same transaction returns an already-reported response.

## Demo Recovery

If the frontend fails during judging, use FastAPI Swagger at `/docs` to demonstrate the backend directly. If a fresh database is needed, bring the Docker stack up with PostgreSQL healthy before running evaluation calls. Do not delete the PostgreSQL volume during the presentation unless a complete reset is intentional.

## Claims to Avoid

Do not claim production UPI integration, guaranteed fraud prevention, production-scale latency, bank-grade deployment, or independently validated model accuracy. The demo proves the implemented prototype workflow and architecture.
