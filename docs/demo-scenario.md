# SentinelAI Demo Scenario

## Demo Goal

Demonstrate that SentinelAI evaluates a digital payment before final authorization, produces an explainable risk result, applies a risk-specific action and persists the evaluation for later inspection.

## Recommended Demo Order

### 0. Demo PIN

Use the fixed reviewer demo PIN `4092`. It is configured in the frontend and is not created on page load. Never use a real bank or UPI PIN.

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
Action: proceed to manual demo PIN entry and confirmation
```

Narration: SentinelAI evaluates the payment before authorization. Since the risk remains within the normal range, the simulator opens the PIN screen. Manually enter `4092` and press **Confirm PIN**. The payment is not processed by the risk decision itself.

### 3. Medium-risk transaction

Submit a transaction that produces a score above 40 and at most 75.

Expected backend behavior:

```text
Risk level: MEDIUM
Decision: VERIFY
Action: step-up verification required
```

After the MEDIUM decision, click **Verify and continue**. This button must only open the PIN screen. Manually enter `4092` and press **Confirm PIN**. A mismatch cancels the payment and leaves the simulated balance unchanged; a match allows the payment to proceed.

Narration: SentinelAI detected elevated risk but not enough evidence for a hard block, so it introduces an additional verification step. Risk review and payment authorization are separate actions. The PIN is never submitted automatically when the fourth digit is entered.

### 4. New recipient scenarios

Use the two dedicated simulator cards to compare a first-time UPI ID under different surrounding conditions:

- **Medium:** `new.receiver.medium@okaxis`, ₹25,000, recipient not in saved contacts, recognised device. Expected result: MEDIUM / VERIFY. The recipient is unfamiliar, but there is no second strong compromise signal.
- **High:** `new.receiver.high@okaxis`, ₹90,000, unverified recipient, unfamiliar emulator device and unusual amount. Expected result: HIGH / BLOCK through the combined new-recipient, new-device and high-value policy. A PIN cannot override this block.

These are synthetic demo identities, not real recipients. The recipient is deliberately not included in the saved contacts list.

### 5. High-risk transaction

Submit a transaction that produces a score above 75.

Expected backend behavior:

```text
Risk level: HIGH
Decision: BLOCK
Action: intercept the transaction
```

Show the high-risk warning, triggered signals, risk report and report/block-recipient actions. No PIN entry can override a HIGH-risk block, and no simulated funds are deducted.

Narration: Instead of discovering suspicious activity after the transfer, SentinelAI intercepts the payment at the pre-authorization stage and surfaces the reasons that caused the high-risk decision.

### 6. Explainability

For medium and high-risk cases, show the risk score, reason codes, risk breakdown and user-facing explanation. Detailed risk information is available at:

```http
GET /transactions/{transaction_id}/risk-details
```

Emphasize that explanations describe an existing decision. They do not independently score transactions.

### 7. Persistence

Show the evaluated transaction through:

```http
GET /transactions
GET /transactions/{transaction_id}
```

This demonstrates that the risk result is persisted rather than existing only in frontend state.

### 8. Report transaction

For an evaluated transaction, call:

```http
POST /transactions/{transaction_id}/report
```

The report is stored as an audit event without rescoring the transaction. Re-reporting the same transaction returns an already-reported response.

## Demo Recovery

If the frontend fails during judging, use FastAPI Swagger at `/docs` to demonstrate the backend directly. If a fresh database is needed, bring the Docker stack up with PostgreSQL healthy before running evaluation calls. Do not delete the PostgreSQL volume during the presentation unless a complete reset is intentional.

## Claims to Avoid

Do not claim production UPI integration, guaranteed fraud prevention, production-scale latency, bank-grade deployment, or independently validated model accuracy. The demo proves the implemented prototype workflow and architecture.
