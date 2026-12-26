import React from 'react';
import { Activity, AlertTriangle, CheckCircle2, Info, Server, ShieldAlert } from 'lucide-react';
import { RiskAssessment, SharedTransaction } from '../types/sentinel';

interface RiskInspectorProps {
  assessment: RiskAssessment | null;
  transaction: SharedTransaction;
  isRealBackend: boolean;
  backendError?: string | null;
}

const reasonLabel = (code: string): string => {
  const labels: Record<string, string> = {
    ACCOUNT_TAKEOVER_SUSPECTED: 'Account takeover pattern',
    HIGH_CONFIDENCE_RISK_PATTERN: 'Combined high-confidence risk pattern',
    HIGH_ANOMALY: 'Unusual transaction pattern',
    HIGH_TRANSACTION_VELOCITY: 'Rapid transaction burst',
    ELEVATED_TRANSACTION_FREQUENCY: 'Elevated transaction frequency',
    NEW_RECEIVER: 'New or limited-history recipient',
    UNKNOWN_RECEIVER_TYPE: 'Unverified recipient category',
    UNUSUAL_AMOUNT: 'Amount outside normal range',
    NEW_DEVICE: 'Unfamiliar device',
    NEW_LOCATION: 'Unfamiliar location',
    UNUSUAL_HOUR: 'Unusual transaction time',
    SUSPICIOUS_RECEIVER: 'Elevated recipient risk',
    BEHAVIORAL_DEVIATION: 'Behaviour differs from normal pattern',
    UNUSUAL_AMOUNT_SURGE: 'Amount significantly above baseline',
    EMULATOR_DEVICE_DETECTED: 'Untrusted device environment',
  };
  return labels[code] || code.split('_').join(' ').toLowerCase();
};

const reasonDetail = (code: string, tx: SharedTransaction): string => {
  const max = Math.max(tx.user_context?.usual_transaction_range?.max || 5000, 1);
  const ratio = (tx.amount / max).toFixed(1);
  const amount = '₹' + tx.amount.toLocaleString('en-IN');
  const usual = '₹' + max.toLocaleString('en-IN');
  const hour = new Date(tx.timestamp).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  switch (code) {
    case 'ACCOUNT_TAKEOVER_SUSPECTED':
      return 'The transaction combines an unusual hour, a high amount relative to your usual limit, and a new recipient. A correct PIN alone is not enough to establish that the account holder initiated it.';
    case 'HIGH_CONFIDENCE_RISK_PATTERN':
      return 'A high-value transfer, an unfamiliar recipient and an unfamiliar device occurred together. SentinelAI applies a hard-block policy to this combination.';
    case 'UNUSUAL_AMOUNT':
    case 'UNUSUAL_AMOUNT_SURGE':
      return `${amount} is ${ratio}× your profile's usual upper transaction range (${usual}). This is a material deviation from the spending pattern provided to the risk engine.`;
    case 'NEW_RECEIVER':
      return `${tx.receiver_name || tx.receiver_id} (${tx.receiver_id}) has little or no recorded history with this account. First-time recipients are treated more cautiously.`;
    case 'UNKNOWN_RECEIVER_TYPE':
      return `The receiver category “${tx.receiver_type}” is not in the recognised counterparty categories, so SentinelAI cannot assign it the same trust as an established merchant or contact.`;
    case 'NEW_DEVICE':
      return `The transaction came from device “${tx.device_id}” (${tx.device_type}), which is not recognised in the observed device history for this account.`;
    case 'NEW_LOCATION':
      return `The transaction location differs from the locations previously observed for this account. Location alone is not proof of fraud, but it adds context when combined with other signals.`;
    case 'UNUSUAL_HOUR':
      return `The transaction occurred at ${hour}. The rules currently treat activity between midnight and 4:59 AM as an unusual-hour signal. Night-time activity alone does not prove fraud.`;
    case 'HIGH_TRANSACTION_VELOCITY':
      return 'Multiple transactions were observed in a short rolling window. Rapid bursts can indicate automated or unauthorised activity.';
    case 'ELEVATED_TRANSACTION_FREQUENCY':
      return 'The number of transactions in a recent rolling window is higher than the configured normal range.';
    case 'HIGH_ANOMALY':
      return 'The Isolation Forest model found the combination of transaction features unusual compared with its synthetic training baseline. This is an anomaly signal, not a confirmed fraud label.';
    case 'SUSPICIOUS_RECEIVER':
      return 'The receiver risk component is elevated because of recipient history or category signals.';
    case 'BEHAVIORAL_DEVIATION':
      return 'The combined behavioural component differs from the profile used for this evaluation.';
    case 'EMULATOR_DEVICE_DETECTED':
      return 'The device identifier or device type indicates an emulator-like environment. This can be legitimate in testing, but is treated cautiously in the demo.';
    default:
      return 'This signal contributed to the assessment. It should be interpreted together with the other signals, not as standalone proof of fraud.';
  }
};

const money = (value: number) => '₹' + value.toLocaleString('en-IN');

export const RiskInspector: React.FC<RiskInspectorProps> = ({
  assessment,
  transaction,
  isRealBackend,
  backendError,
}) => {
  const tone = !assessment
    ? 'text-zinc-300 border-zinc-700 bg-zinc-950/70'
    : assessment.risk_level === 'LOW'
      ? 'text-emerald-300 border-emerald-700/60 bg-emerald-950/20'
      : assessment.risk_level === 'MEDIUM'
        ? 'text-amber-300 border-amber-700/60 bg-amber-950/20'
        : 'text-red-300 border-red-700/60 bg-red-950/20';

  const Icon = !assessment
    ? Activity
    : assessment.risk_level === 'LOW'
      ? CheckCircle2
      : assessment.risk_level === 'MEDIUM'
        ? AlertTriangle
        : ShieldAlert;

  return (
    <section className="w-full lg:w-[430px] rounded-3xl border border-zinc-800 bg-zinc-950/75 shadow-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
        <div>
          <p className="text-[10px] tracking-[0.22em] uppercase text-zinc-500 font-mono">SentinelAI</p>
          <h2 className="text-sm font-bold text-white">Transaction risk report</h2>
        </div>
        <div className={`text-[10px] px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${
          isRealBackend ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300' : 'border-amber-700/60 bg-amber-950/40 text-amber-300'
        }`}>
          <Server className="w-3 h-3" />
          {isRealBackend ? 'Backend evaluation' : 'Local fallback'}
        </div>
      </div>

      {!assessment ? (
        <div className="p-5 space-y-4">
          <div className={`rounded-2xl border p-4 ${tone}`}>
            <div className="flex items-center gap-3">
              <Icon className="w-5 h-5" />
              <div>
                <p className="text-sm font-semibold">Ready to assess a payment</p>
                <p className="text-xs text-zinc-500 mt-1">The report appears after SentinelAI evaluates the payment context.</p>
              </div>
            </div>
          </div>
          {backendError && <p className="text-[11px] text-zinc-500 leading-relaxed">Backend check: {backendError}. The local fallback is clearly identified and is not presented as a backend result.</p>}
        </div>
      ) : (
        <div className="p-5 space-y-5">
          <div className={`rounded-2xl border p-4 ${tone}`}>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <Icon className="w-5 h-5 mt-0.5 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider opacity-70">Decision · {assessment.risk_level} RISK</p>
                  <p className="text-xl font-black">{assessment.decision}</p>
                  <p className="text-xs opacity-80 mt-1">{money(transaction.amount)} to {transaction.receiver_name || transaction.receiver_id}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider opacity-70">Risk score</p>
                <p className="text-2xl font-black font-mono">{assessment.composite_score.toFixed(1)}</p>
                <p className="text-[10px] opacity-70">out of 100</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-zinc-300"><Info size={13}/> Why this decision was made</div>
            <p className="text-xs leading-relaxed text-zinc-300 mt-2">{assessment.explanation}</p>
            <p className="text-[10px] text-zinc-500 mt-2">
              Policy: {assessment.policy_applied}. {assessment.composite_score <= 40 ? 'Scores up to 40 are low risk. The simulated payment still requires manual PIN entry and confirmation.' : assessment.composite_score <= 75 ? 'Scores above 40 and up to 75 require manual step-up PIN entry and confirmation.' : 'Scores above 75 are blocked. Certain high-confidence combinations are also hard-blocked even if the weighted score is lower.'}
            </p>
            <p className="text-[9px] leading-relaxed text-zinc-500 mt-2">The score is a risk index from 0 to 100, not a percentage probability that fraud occurred. The decision combines weighted model components with hard policy rules.</p>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mb-3">Risk component scores</p>
            <div className="space-y-3">
              {[
                ['Anomaly', assessment.risk_breakdown.anomaly, 40, 'How unusual the transaction looks against the Isolation Forest training baseline.'],
                ['Velocity', assessment.risk_breakdown.velocity, 25, 'How quickly transactions are occurring in recent rolling windows.'],
                ['Recipient', assessment.risk_breakdown.receiver, 20, 'How familiar or verifiable the beneficiary appears.'],
                ['Behaviour', assessment.risk_breakdown.behavioral, 15, 'Amount, device, location and time deviations from the account profile.'],
              ].map(([label, value, weight, description]) => {
                const numeric = Number(value);
                const weightedPoints = numeric * Number(weight) / 100;
                const bar = numeric > 75 ? 'bg-red-500' : numeric > 40 ? 'bg-amber-500' : 'bg-emerald-500';
                return (
                  <div key={String(label)}>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-zinc-300">{label} <span className="text-zinc-600">· {String(weight)}% weight</span></span>
                      <span className="font-mono text-zinc-200">{numeric.toFixed(1)}/100</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                      <div className={`h-full ${bar}`} style={{ width: `${Math.min(100, numeric)}%` }} />
                    </div>
                    <p className="text-[9px] text-zinc-500 mt-1">{String(description)}</p>
                    <p className="text-[9px] text-zinc-400 mt-1">Weighted contribution to composite score: {weightedPoints.toFixed(2)} points.</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500 mb-2">Signals and what they mean</p>
            <div className="space-y-2">
              {assessment.reason_codes.length ? assessment.reason_codes.map(code => (
                <div key={code} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                  <p className="text-[11px] font-semibold text-zinc-200">{reasonLabel(code)}</p>
                  <p className="text-[10px] leading-relaxed text-zinc-400 mt-1">{reasonDetail(code, transaction)}</p>
                </div>
              )) : <p className="text-[11px] text-zinc-500">No elevated risk signals were raised for this transaction.</p>}
            </div>
          </div>

          {assessment.feature_contributions && assessment.feature_contributions.length > 0 && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
              <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-300">Isolation Forest feature impact estimates</p>
              <p className="text-[9px] leading-relaxed text-zinc-500 mt-1">These are feature-ablation estimates, not SHAP values. The model replaces one input at a time with its training-set baseline and measures how its anomaly score changes. They explain the anomaly model only, not the entire weighted risk decision.</p>
              <p className="text-[9px] leading-relaxed text-zinc-500 mt-1">A positive value means that input increased the model's anomaly score relative to the baseline. A negative value means it reduced the score. These are diagnostic estimates, not proof that a feature caused fraud.</p>
              <div className="space-y-2 mt-3">
                {assessment.feature_contributions.slice(0, 6).map(item => (
                  <div key={item.feature} className="flex items-center justify-between gap-3">
                    <span className="text-[10px] text-zinc-400 break-all">{item.feature.replace(/_/g, ' ')}</span>
                    <span className={`text-[10px] font-mono shrink-0 ${item.contribution >= 0 ? 'text-red-300' : 'text-emerald-300'}`}>{item.contribution >= 0 ? '+' : ''}{item.contribution.toFixed(4)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-[11px]">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
              <p className="text-zinc-500">Model</p>
              <p className="text-zinc-200 font-mono mt-1 truncate">{assessment.model_version}</p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
              <p className="text-zinc-500">Evaluation latency</p>
              <p className="text-zinc-200 font-mono mt-1">{assessment.latency_ms} ms</p>
            </div>
          </div>

          {!isRealBackend && <div className="rounded-xl border border-amber-800/50 bg-amber-950/20 p-3 text-[11px] text-amber-300">Evaluation source: local deterministic demo engine. Backend model contributions are unavailable in local fallback mode.</div>}
        </div>
      )}
    </section>
  );
};
