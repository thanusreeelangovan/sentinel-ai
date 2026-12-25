# SentinelAI security and privacy baseline

## Current prototype boundary

SentinelAI demonstrates pre-authorization risk evaluation. It is not connected to live UPI rails, a bank, an Account Aggregator, or a production identity provider. Use fictional transaction data only. Never submit real UPI PINs, passwords, card credentials, account numbers, or personal bank statements to this prototype.

The frontend demo data and browser local storage are not a secure financial-data store. They exist only for a local demonstration. The repository still needs production authentication and authorization before it can handle real user financial data.

## Prototype browser access PIN

The frontend includes a local browser-profile lock. On first use, the visitor creates a 6-digit access PIN. The app prompts for it again after each full page load. The frontend stores a salted PBKDF2-derived verifier in local storage rather than the plaintext PIN.

This is only a UI lock for the prototype. It is not a verified identity, does not create a unique server-side account, does not authorize API requests, and cannot protect data from someone with browser developer-tools access or control of the browser profile. It is not a substitute for OIDC/OAuth2 authentication, server-side sessions, or database ownership checks. Clearing local storage resets the lock.

## Security findings to address

1. **Identity must come from a verified server-side session.** A client-supplied user_id, query parameter, or X-Authenticated-User-Id header is not proof of identity. Never trust it for authorization.
2. **Enforce object ownership on every read and write.** Transaction history, risk details, blocked receivers, reports, dashboard summaries, account evidence and exports must be filtered by the authenticated principal in the database query itself. Return 404 or 403 for cross-account access.
3. **Use a real identity provider.** Prefer an established OIDC/OAuth2 provider or bank/PSP-controlled authentication. Validate issuer, audience, signature, expiry and scopes server-side. Do not treat an arbitrary bearer string as a user ID.
4. **Keep credentials out of SentinelAI.** Real UPI PIN validation and payment authorization remain with the bank/PSP. Never collect or store UPI PINs, OTPs, card CVVs or bank passwords.
5. **Minimize transaction data.** Collect only fields required for a specific risk signal. Avoid raw IP/location/device identifiers unless necessary, disclosed and consented. Prefer coarse or derived features where possible.
6. **Do not send transaction data to general-purpose AI services.** The current risk engine is deterministic rules plus the local Isolation Forest service. Do not paste identifiable transaction records into external LLM prompts. Future vendor processing requires a documented purpose, consent where required, data-processing terms, retention limits and redaction.
7. **Protect transport and secrets.** HTTPS only outside localhost. Store secrets in environment variables or a secrets manager. Rotate secrets and never commit .env, JWT signing keys, database URLs or API credentials.
8. **Audit safely.** Record security-relevant actions and decision metadata, but redact PINs, passwords, bearer tokens, full account numbers, full VPAs where unnecessary, and raw location/IP data. Restrict audit-log access and define retention.
9. **Abuse controls.** Add rate limits, request-size limits, schema validation, replay/idempotency handling, CSRF protection when cookie sessions are used, and security headers.
10. **Operational controls.** Add dependency scanning, secret scanning, database backups, incident response, access reviews and independent penetration testing before production.

## High-confidence payment block

In addition to the weighted risk score, the backend applies a policy hard block when all of the following occur together: the amount is at least five times the user's usual upper transaction range, the recipient is unfamiliar or unverified, the device is unfamiliar, and the amount is outside the usual range. This is a prototype policy requiring validation against representative data before production use. It does not treat a high amount alone as proof of fraud.

## Signed incoming transaction event endpoint

The backend now exposes `POST /webhooks/transactions/incoming` for server-to-server event ingestion. It requires a configured `SENTINELAI_WEBHOOK_SECRET` and a timestamped HMAC-SHA256 signature in `X-Sentinel-Signature` and `X-Sentinel-Timestamp`. The signature covers the exact raw request body and timestamp; timestamps outside a five-minute window are rejected. Transaction IDs are used for idempotency so a retry returns the stored decision rather than evaluating the same event again.

The endpoint persists the risk assessment and audit evidence and returns a provider action recommendation. This is not sufficient to stop a real credit by itself. Only an authorised bank/payment provider can enforce a hold or rejection before settlement. There is no live provider integration in this prototype. The webhook secret must be stored only in backend environment configuration and must never be exposed to the browser.

## Overnight debit alert simulation

The frontend includes a fictional post-transaction external-debit alert at 3:08 AM. It reduces the browser-local simulated balance and creates a flagged Activity record. This illustrates an account-monitoring workflow after an external debit appears in an account feed. It does not prove that attacks generally occur at that time, connect to a bank, generate a real push notification, reverse a payment, or freeze a real account. A production implementation would require consented provider transaction events, secure notification infrastructure, and a bank/PSP process for dispute, recall or account restriction.

## Explainability method

The backend currently returns feature-ablation impact estimates from the Isolation Forest service. It replaces one feature at a time with the training mean and observes the change in the model's raw anomaly score. These estimates are not SHAP values and should not be labelled SHAP or TreeSHAP. The user-facing report also explains the actual rule codes and the weighted anomaly, velocity, recipient and behavioural component scores. A true SHAP implementation would require selecting and validating a compatible explainer, testing its background dataset and runtime cost, and verifying that attributions are faithful to the deployed model.

## Proposed data flow

- A user authenticates through an established identity provider.
- The backend validates the provider token and derives identity from its verified subject claim.
- The backend retrieves only that user's consented transaction history.
- The risk service computes derived features in the controlled backend environment.
- The UI receives only the minimum result needed to explain a risk decision.
- Raw records are not sent to a generative AI model by default.
- Users can inspect consent, revoke access and request deletion according to provider and legal requirements.

## Realistic integration path

- **Hackathon/local demo:** fictional seeded transactions and a clearly labelled simulated payment flow.
- **Research prototype:** synthetic or properly licensed/de-identified data; document dataset provenance and limitations.
- **Transaction insights pilot:** investigate regulated Account Aggregator participation and consent flows. This is not a real-time UPI authorization feed.
- **Pre-authorization integration:** work with an authorized bank/PSP/TPAP partner. A standalone web app cannot intercept arbitrary UPI payments made in other apps.
- **Production:** complete threat modelling, security testing, privacy review, legal/compliance review, and operational readiness assessment.

## Acceptance checklist before real user data

- [ ] OIDC/OAuth2 authentication is enabled and issuer/audience/signature/expiry are validated.
- [ ] Every database query is scoped to the authenticated user or authorized role.
- [ ] Cross-user access tests pass for every transaction, account, report and blocked-recipient endpoint.
- [ ] No client-provided identity header is trusted.
- [ ] No UPI PIN, OTP, CVV or bank password is collected or persisted.
- [ ] Data minimization, consent, revocation and retention are documented.
- [ ] Logs and telemetry are checked for sensitive data leakage.
- [ ] TLS, secret management, rate limiting and dependency scanning are enabled.
- [ ] Security review and independent penetration testing are completed.

This document is a design baseline, not a claim that all controls above are already implemented.
