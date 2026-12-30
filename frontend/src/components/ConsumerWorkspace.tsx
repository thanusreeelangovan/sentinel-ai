import React, { useEffect, useMemo, useState } from 'react';
import { DEFAULT_ACCOUNT, INITIAL_RECENT_ACTIVITY } from '../data/mockData';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, LockKeyhole, Search, ShieldCheck, TrendingUp, Wallet } from 'lucide-react';
import { PaymentRecord, SharedTransaction } from '../types/sentinel';
import { DEFAULT_BACKEND_URL, evaluateTransactionWithBackend, reportCompletedTransaction, fetchTransactionReportStatus } from '../services/apiClient';

export type WorkspacePage = 'home' | 'activity' | 'insights' | 'safety' | 'pay' | 'settings';
interface Props { page: WorkspacePage; onNavigate: (page: WorkspacePage) => void; onOpenPayment: () => void; }
const money = (value: number) => '₹' + value.toLocaleString('en-IN', { maximumFractionDigits: 0 });
const ACTIVITY_STORAGE_KEY = 'sentinel_recent_activity';
const BALANCE_STORAGE_KEY = 'sentinel_account_balance';
const loadAccountBalance = () => { const raw = localStorage.getItem(BALANCE_STORAGE_KEY); if (raw === null) return DEFAULT_ACCOUNT.balance; const value = Number(raw); return Number.isFinite(value) && value >= 0 ? value : DEFAULT_ACCOUNT.balance; };
const categoryFor = (record: PaymentRecord) => { const text = (record.note + ' ' + record.recipientName).toLowerCase(); if (/coffee|dinner|food|cafe|restaurant/.test(text)) return 'Food & dining'; if (/metro|grocery|basket|mart/.test(text)) return 'Groceries'; if (/trip|cab|travel|booking/.test(text)) return 'Travel'; return 'Shopping & other'; };
const loadActivityRecords = (): PaymentRecord[] => {
  try {
    const saved = localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as PaymentRecord[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Fall back to the seeded activity records for this prototype.
  }
  return INITIAL_RECENT_ACTIVITY;
};
const riskSignalLabel = (code: string) => ({
  ACCOUNT_TAKEOVER_SUSPECTED: 'Account takeover pattern',
  HIGH_CONFIDENCE_RISK_PATTERN: 'Combined high-confidence risk pattern',
  HIGH_ANOMALY: 'Unusual transaction pattern',
  HIGH_TRANSACTION_VELOCITY: 'Rapid payment burst',
  ELEVATED_TRANSACTION_FREQUENCY: 'Elevated payment frequency',
  NEW_RECEIVER: 'New or unfamiliar recipient',
  UNKNOWN_RECEIVER_TYPE: 'Unverified recipient category',
  UNUSUAL_AMOUNT: 'Amount outside usual range',
  NEW_DEVICE: 'Unfamiliar device',
  NEW_LOCATION: 'Unfamiliar location',
  UNUSUAL_HOUR: 'Unusual transaction time',
  SUSPICIOUS_RECEIVER: 'Elevated recipient risk',
  BEHAVIORAL_DEVIATION: 'Unusual account behaviour',
  UNUSUAL_AMOUNT_SURGE: 'Amount above normal baseline',
  EMULATOR_DEVICE_DETECTED: 'Untrusted device environment',
}[code] || code.replace(/_/g, ' ').toLowerCase());
const Card: React.FC<React.PropsWithChildren<{className?: string}>> = ({ children, className = '' }) => <section className={'rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5 ' + className}>{children}</section>;
const ActivityList: React.FC<{records: PaymentRecord[]}> = ({ records }) => <div className="divide-y divide-zinc-800">{records.map(record => <div key={record.id} className="py-3"><div className="flex items-center gap-3"><div className={'h-10 w-10 rounded-xl flex items-center justify-center ' + ((record.status === 'Blocked' || record.status === 'Flagged for review') ? 'bg-red-950/60 text-red-300' : 'bg-zinc-800 text-zinc-300')}>{(record.status === 'Blocked' || record.status === 'Flagged for review') ? <AlertTriangle size={18}/> : record.direction === 'CREDIT' ? <ArrowDownLeft size={18}/> : <ArrowUpRight size={18}/>}</div><div className="min-w-0 flex-1"><p className="font-semibold text-sm text-zinc-100 truncate">{record.recipientName}</p><p className="text-xs text-zinc-500">{record.status === 'Flagged for review' ? 'External debit alert' : record.direction === 'DEBIT' ? 'UPI debit' : record.direction === 'CREDIT' ? 'Incoming credit' : categoryFor(record)} · {new Date(record.timestamp).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p></div><div className="text-right"><p className="font-semibold text-sm text-zinc-100">{money(record.amount)}</p><p className={'text-[11px] ' + ((record.status === 'Blocked' || record.status === 'Flagged for review') ? 'text-red-300' : 'text-emerald-400')}>{record.status}</p></div></div>{record.decision && <div className="ml-[52px] mt-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">Risk assessment report</p><span className={'text-[10px] font-bold ' + ((record.decision === 'BLOCK' || record.decision === 'ALERT') ? 'text-red-300' : record.decision === 'VERIFY' ? 'text-amber-300' : 'text-emerald-300')}>{record.decision} · {record.riskScore?.toFixed(1) ?? 'N/A'}/100</span></div>{record.riskExplanation && <p className="mt-2 text-[10px] leading-relaxed text-zinc-300">{record.riskExplanation}</p>}{record.riskPolicy && <p className="mt-2 text-[9px] text-zinc-500">Policy applied: {record.riskPolicy}</p>}{record.actionTaken && <p className="mt-2 text-[10px] font-semibold text-red-200">Agent action: {record.actionTaken}</p>}{record.riskBreakdown && <div className="mt-3 grid grid-cols-2 gap-2">{([['Anomaly',record.riskBreakdown.anomaly],['Velocity',record.riskBreakdown.velocity],['Recipient',record.riskBreakdown.receiver],['Behaviour',record.riskBreakdown.behavioral]] as Array<[string,number]>).map(([label,value])=><div key={label} className="rounded-lg bg-zinc-900 px-2.5 py-2"><p className="text-[9px] text-zinc-500">{label}</p><p className="text-xs font-semibold text-zinc-200">{value.toFixed(1)}/100</p></div>)}</div>}{(record.riskModel || record.riskLatencyMs !== undefined || record.riskEvaluatedAt) && <p className="mt-2 text-[9px] text-zinc-500">Model: {record.riskModel || 'Not reported'} · Evaluation: {record.riskLatencyMs ?? 'N/A'} ms{record.riskEvaluatedAt ? ' · ' + new Date(record.riskEvaluatedAt).toLocaleString('en-IN') : ''}</p>}{record.riskReasons && record.riskReasons.length > 0 && <div className="mt-3 space-y-1.5">{record.riskReasons.map(reason => <div key={reason} className="flex items-start gap-2 text-[10px] text-zinc-400"><ShieldCheck size={12} className="mt-0.5 shrink-0 text-rose-300"/><span>{riskSignalLabel(reason)}</span></div>)}</div>}{record.riskContributions && record.riskContributions.length > 0 && <div className="mt-3 border-t border-zinc-800 pt-3"><p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Model feature impact estimates</p><p className="mt-1 text-[9px] leading-relaxed text-zinc-600">Feature ablation estimates, not SHAP values. They show how the anomaly score changed when one feature was replaced with its training baseline.</p><div className="mt-2 space-y-1.5">{record.riskContributions.slice(0,4).map(item => <div key={item.feature} className="flex justify-between gap-3 text-[9px]"><span className="text-zinc-500">{item.feature.replace(/_/g,' ')}</span><span className={item.contribution >= 0 ? 'text-red-300' : 'text-emerald-300'}>{item.contribution >= 0 ? '+' : ''}{item.contribution.toFixed(4)}</span></div>)}</div></div>}{record.status === 'Blocked' && <p className="mt-2 text-[10px] leading-relaxed text-red-200">{record.direction === 'CREDIT' ? 'Incoming credit blocked before it was added to the simulated balance. No funds were credited.' : 'Payment stopped before processing. No funds were deducted in this simulation.'}</p>}{record.status === 'Flagged for review' && <p className="mt-2 text-[10px] leading-relaxed text-red-200">This simulated external debit was already posted before the alert was raised. Contact the bank immediately to dispute an unrecognized debit.</p>}</div>}</div>)}</div>;
const Overview: React.FC<Props> = ({ onNavigate, onOpenPayment }) => {
  const [records, setRecords] = useState<PaymentRecord[]>(loadActivityRecords);
  const [balance, setBalance] = useState<number>(loadAccountBalance);
  useEffect(() => {
    const refresh = () => setRecords(loadActivityRecords());
    window.addEventListener('storage', refresh);
    const refreshBalance = () => setBalance(loadAccountBalance());
    window.addEventListener('sentinel-activity-updated', refresh);
    window.addEventListener('sentinel-balance-updated', refreshBalance);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('sentinel-activity-updated', refresh);
      window.removeEventListener('sentinel-balance-updated', refreshBalance);
    };
  }, []);
  const latestBlocked = records.find(record => record.status === 'Blocked' || record.status === 'Flagged for review');
  const total = records.filter(record => record.direction !== 'CREDIT' && (record.status === 'Payment processed' || record.status === 'Flagged for review')).reduce((sum, item) => sum + item.amount, 0);
  const categories = useMemo(() => { const totals = new Map<string, number>(); records.filter(record => record.direction !== 'CREDIT' && (record.status === 'Payment processed' || record.status === 'Flagged for review')).forEach(record => { const category = categoryFor(record); totals.set(category, (totals.get(category) || 0) + record.amount); }); return Array.from(totals.entries()).sort((a,b) => b[1]-a[1]); }, [records]);
  return <div className="space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-zinc-400">Your money at a glance</p><h2 className="text-2xl sm:text-3xl font-bold mt-1">Financial overview</h2><p className="text-xs text-zinc-500 mt-2">A clearer view of payments, patterns and account safety.</p></div><button onClick={onOpenPayment} className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white">Make payment</button></div>
  {latestBlocked && <button onClick={() => onNavigate('activity')} className="w-full rounded-2xl border border-red-900/70 bg-red-950/30 p-4 text-left"><div className="flex items-start gap-3"><div className="rounded-xl bg-red-900/40 p-2 text-red-300"><AlertTriangle size={19}/></div><div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-wider text-red-300">{latestBlocked.status === 'Flagged for review' ? 'Security alert · external debit' : 'Security alert · payment blocked'}</p><p className="mt-1 text-sm font-semibold text-white">{latestBlocked.status === 'Flagged for review' ? 'Unrecognized debit detected' : 'Suspicious payment attempt blocked'}</p><p className="mt-1 text-xs text-zinc-300">{latestBlocked.recipientName} · {money(latestBlocked.amount)} · {new Date(latestBlocked.timestamp).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p><p className="mt-2 text-[10px] text-red-200">{latestBlocked.status === 'Flagged for review' ? 'An external debit appeared at an unusual hour. Open Activity to review the alert and risk signals.' : 'The suspicious debit was stopped before processing. Open Activity to review the risk report.'}</p></div><span className="text-xs text-red-300">Review</span></div></button>}
  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"><Card><div className="flex justify-between text-zinc-400 text-xs"><span>Available balance</span><Wallet size={17}/></div><p className="text-2xl font-bold mt-3">{money(balance)}</p><p className="text-xs text-zinc-500 mt-1">SBI · {DEFAULT_ACCOUNT.accountMask}</p></Card><Card><div className="flex justify-between text-zinc-400 text-xs"><span>Total outflow</span><ArrowUpRight size={17}/></div><p className="text-2xl font-bold mt-3">{money(total)}</p><p className="text-xs text-zinc-500 mt-1">Includes flagged external debits</p></Card><Card><div className="flex justify-between text-zinc-400 text-xs"><span>Incoming</span><ArrowDownLeft size={17}/></div><p className="text-2xl font-bold mt-3">{money(records.filter(item => item.direction === 'CREDIT').reduce((sum,item) => sum + item.amount, 0))}</p><p className="text-xs text-zinc-500 mt-1">Incoming credits recorded</p></Card><Card><div className="flex justify-between text-zinc-400 text-xs"><span>Protection status</span><ShieldCheck size={17}/></div><p className="text-2xl font-bold mt-3 text-emerald-400">Risk checks ready</p><p className="text-xs text-zinc-500 mt-1">Payment evaluation available</p></Card></div>
  <div className="grid grid-cols-1 xl:grid-cols-5 gap-4"><Card className="xl:col-span-3"><div className="flex items-center justify-between"><h3 className="font-semibold">Recent activity</h3><button onClick={() => onNavigate('activity')} className="text-xs text-rose-300">View all</button></div><ActivityList records={records}/></Card><Card className="xl:col-span-2"><div className="flex items-center justify-between"><h3 className="font-semibold">Spending snapshot</h3><TrendingUp size={17} className="text-zinc-400"/></div><div className="space-y-4 mt-5">{categories.map(([name, amount]) => <div key={name}><div className="flex justify-between text-xs mb-2"><span className="text-zinc-300">{name}</span><span>{money(amount)}</span></div><div className="h-2 rounded-full bg-zinc-800 overflow-hidden"><div className="h-full rounded-full bg-rose-500" style={{width: ((amount / total) * 100) + '%'}}/></div></div>)}</div><button onClick={() => onNavigate('insights')} className="mt-5 text-xs text-rose-300">Explore insights</button></Card></div><Card><div className="flex items-start gap-3"><div className="rounded-xl bg-emerald-500/10 p-2 text-emerald-300"><LockKeyhole size={19}/></div><div><h3 className="font-semibold">Security by design</h3><p className="text-sm text-zinc-400 mt-1">SentinelAI evaluates payment risk signals before a payment proceeds. Bank account access and final payment authorization are handled by the relevant regulated provider.</p></div></div></Card></div>;
};
const FraudReportPanel: React.FC<{records: PaymentRecord[]}> = ({records}) => {
  const [reasons,setReasons] = useState<Record<string,string>>({});
  const [messages,setMessages] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState<string|null>(null);
  const [reported,setReported] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('sentinel_reported_transactions') || '[]') as string[]; } catch { return []; }
  });
  const eligible=records.filter(record=>record.direction!=='CREDIT' && record.status==='Payment processed' && !reported.includes(record.transactionId));
  const submit=async(record:PaymentRecord)=>{
    if(busy) return;
    setBusy(record.transactionId);
    const reason=reasons[record.transactionId] || 'I suspect this recipient may be fraudulent.';
    const result=await reportCompletedTransaction(record.transactionId,reason);
    setMessages(current=>({...current,[record.transactionId]:result.message}));
    if(result.ok){
      const next=[...reported,record.transactionId];
      setReported(next);
      localStorage.setItem('sentinel_reported_transactions',JSON.stringify(next));
      window.dispatchEvent(new Event('sentinel-report-updated'));
    }
    setBusy(null);
  };
  return <div className="space-y-3">
    <div><h3 className="font-semibold">Report a completed payment</h3><p className="text-xs text-zinc-500 mt-1">If a recipient seems suspicious after you have paid, submit a report for auditor review.</p></div>
    {eligible.length===0 ? <p className="text-xs text-zinc-500">No unreported completed payments in this activity view.</p> : eligible.map(record=><div key={record.transactionId} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
      <div className="flex flex-wrap justify-between gap-2"><div><p className="text-sm font-semibold">{record.recipientName}</p><p className="text-xs text-zinc-500">{record.recipientId} · {record.transactionId}</p></div><p className="text-sm font-semibold">{money(record.amount)}</p></div>
      <label className="block text-xs text-zinc-400 mt-3 mb-1" htmlFor={'report-'+record.id}>Reason for reporting</label>
      <select id={'report-'+record.id} value={reasons[record.transactionId]||'I suspect this recipient may be fraudulent.'} onChange={event=>setReasons(current=>({...current,[record.transactionId]:event.target.value}))} className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-200">
        <option>I suspect this recipient may be fraudulent.</option><option>I do not recognise this recipient.</option><option>I was tricked into making this payment.</option><option>The recipient's details appear suspicious.</option><option>Other concern.</option>
      </select>
      <button disabled={busy===record.transactionId} onClick={()=>submit(record)} className="mt-3 rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-xs font-semibold text-red-200 disabled:opacity-50">{busy===record.transactionId?'Submitting…':'⚑ Report fraud'}</button>
      {messages[record.transactionId] && <p className="mt-2 text-xs text-zinc-300">{messages[record.transactionId]}</p>}
    </div>)}
    <p className="text-[10px] text-zinc-600">Submitting a report does not reverse the payment or automatically label the recipient as fraudulent. Contact your bank promptly if money has been lost.</p>
  </div>;
};

const ActivityPage: React.FC = () => {
  const [query,setQuery] = useState('');
  const [records,setRecords] = useState<PaymentRecord[]>(loadActivityRecords);
  const [reportStatuses,setReportStatuses] = useState<Record<string, {status:string; notes:string; reportedAt?:string|null; reviewedAt?:string|null}>>({});
  useEffect(() => {
    const ids = (() => { try { return JSON.parse(localStorage.getItem('sentinel_reported_transactions') || '[]') as string[]; } catch { return []; } })();
    let active = true;
    const refreshReports = () => {
      const currentIds = (() => { try { return JSON.parse(localStorage.getItem('sentinel_reported_transactions') || '[]') as string[]; } catch { return []; } })();
      Promise.all(currentIds.map(async id => {
        try {
          const status = await fetchTransactionReportStatus(id);
          return [id, {status:status.review_status, notes:status.review_notes, reportedAt:status.reported_at, reviewedAt:status.reviewed_at}] as const;
        } catch { return null; }
      })).then(results => {
        if (!active) return;
        const next: Record<string, {status:string; notes:string; reportedAt?:string|null; reviewedAt?:string|null}> = {};
        results.forEach(item => { if (item) next[item[0]] = item[1]; });
        setReportStatuses(next);
      });
    };
    refreshReports();
    window.addEventListener('sentinel-report-updated', refreshReports);
    return () => { active = false; window.removeEventListener('sentinel-report-updated', refreshReports); };
  }, [records]);
  useEffect(() => {
    const refresh = () => setRecords(loadActivityRecords());
    window.addEventListener('storage', refresh);
    window.addEventListener('sentinel-activity-updated', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('sentinel-activity-updated', refresh);
    };
  }, []);
  const filtered = records.filter(record => (record.recipientName+' '+record.recipientId+' '+(record.note||'')+' '+(record.riskReasons||[]).join(' ')).toLowerCase().includes(query.toLowerCase()));
  const reports = filtered.filter(record => record.decision === 'VERIFY' || record.decision === 'BLOCK' || record.decision === 'ALERT');
  return <div className="space-y-4"><div><h2 className="text-2xl font-bold">Activity</h2><p className="text-sm text-zinc-400 mt-1">Search and review payments, blocked attempts and risk assessment reports.</p></div><div className="grid sm:grid-cols-2 gap-3"><Card><p className="text-xs text-zinc-400">Recorded activity</p><p className="mt-2 text-2xl font-bold">{filtered.length}</p></Card><Card><p className="text-xs text-zinc-400">Risk assessments</p><p className="mt-2 text-2xl font-bold">{reports.length}</p></Card></div><Card><div className="flex items-center gap-2 rounded-xl bg-zinc-800 px-3 py-2"><Search size={16} className="text-zinc-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search recipient, UPI ID or risk signal" className="bg-transparent outline-none text-sm w-full"/></div><ActivityList records={filtered}/><div className="mt-5 border-t border-zinc-800 pt-4"><FraudReportPanel records={filtered}/></div>
      <div className="mt-5 border-t border-zinc-800 pt-4"><h3 className="font-semibold mb-3">Your fraud report tracking</h3>{Object.keys(reportStatuses).length ? Object.entries(reportStatuses).map(([id,item]) => { const record = records.find(row => row.transactionId === id); return <div key={id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 mb-2"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{record?.recipientName || id}</p><span className={'text-xs font-semibold ' + (item.status === 'CONFIRMED_FRAUD' ? 'text-red-300' : item.status === 'LEGITIMATE' ? 'text-emerald-300' : item.status === 'ESCALATED' ? 'text-amber-300' : 'text-zinc-300')}>{item.status.replace(/_/g,' ')}</span></div>{item.notes && <p className="text-xs text-zinc-400 mt-2">Auditor update: {item.notes}</p>}<p className="text-[10px] text-zinc-600 mt-2">{item.reviewedAt ? 'Reviewed ' + new Date(item.reviewedAt).toLocaleString('en-IN') : 'Awaiting auditor review'}</p></div>; }) : <p className="text-xs text-zinc-500">Reports submitted from this browser appear here with their latest auditor status. Status refreshes when Activity is opened.</p>}</div>{filtered.length===0 && <p className="text-sm text-zinc-500 py-4">No matching records.</p>}</Card><p className="text-xs text-zinc-500">Sample records only. Live bank history is not connected.</p></div>;
};
const InsightsPage: React.FC = () => {
  const [records,setRecords] = useState<PaymentRecord[]>(loadActivityRecords);
  useEffect(() => {
    const refresh = () => setRecords(loadActivityRecords());
    window.addEventListener('storage', refresh);
    window.addEventListener('sentinel-activity-updated', refresh);
    return () => { window.removeEventListener('storage', refresh); window.removeEventListener('sentinel-activity-updated', refresh); };
  }, []);
  const outgoing=records.filter(record=>record.direction!=='CREDIT' && (record.status==='Payment processed' || record.status==='Flagged for review'));
  const incoming=records.filter(record=>record.direction==='CREDIT' && record.status==='Payment processed');
  const total=outgoing.reduce((sum,item)=>sum+item.amount,0);
  const incomingTotal=incoming.reduce((sum,item)=>sum+item.amount,0);
  const reviewed=records.filter(record=>record.status==='Flagged for review').length;
  const highRisk=records.filter(record=>record.decision==='BLOCK').length;
  const mediumRisk=records.filter(record=>record.decision==='VERIFY').length;
  const reported=(()=>{try{return (JSON.parse(localStorage.getItem('sentinel_reported_transactions')||'[]') as string[]).length;}catch{return 0;}})();
  const newRecipients=outgoing.filter(record=>record.riskReasons?.includes('NEW_RECEIVER')).length;
  const groups=new Map<string,number>();
  outgoing.forEach(record=>groups.set(categoryFor(record),(groups.get(categoryFor(record))||0)+record.amount));
  const categoryRows=Array.from(groups.entries()).sort((a,b)=>b[1]-a[1]);
  const dailyTrend = Array.from({length:7},(_,index) => {
    const day = new Date(); day.setHours(0,0,0,0); day.setDate(day.getDate()-(6-index));
    const next = new Date(day); next.setDate(next.getDate()+1);
    const amount = outgoing.filter(record => { const time = new Date(record.timestamp).getTime(); return time >= day.getTime() && time < next.getTime(); }).reduce((sum,record)=>sum+record.amount,0);
    return {label:day.toLocaleDateString('en-IN',{weekday:'short'}),amount};
  });
  const peak = Math.max(...dailyTrend.map(day=>day.amount),1);
  const thisWeek = dailyTrend.reduce((sum,day)=>sum+day.amount,0);
  const previousWeek = outgoing.filter(record => { const age = Date.now()-new Date(record.timestamp).getTime(); return age >= 7*86400000 && age < 14*86400000; }).reduce((sum,record)=>sum+record.amount,0);
  const trendChange = previousWeek ? ((thisWeek-previousWeek)/previousWeek)*100 : null;
  return <div className="space-y-4">
    <div><h2 className="text-2xl font-bold">Insights</h2><p className="text-sm text-zinc-400 mt-1">Your spending patterns and SentinelAI security activity, in one place.</p></div>
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <Card><p className="text-xs text-zinc-400">Total outflow</p><p className="text-2xl font-bold mt-2">{money(total)}</p><p className="text-xs text-zinc-500 mt-1">{outgoing.length} outgoing records</p></Card>
      <Card><p className="text-xs text-zinc-400">Incoming credits</p><p className="text-2xl font-bold mt-2">{money(incomingTotal)}</p><p className="text-xs text-zinc-500 mt-1">{incoming.length} incoming records</p></Card>
      <Card><p className="text-xs text-zinc-400">Average payment</p><p className="text-2xl font-bold mt-2">{money(total/Math.max(outgoing.length,1))}</p><p className="text-xs text-zinc-500 mt-1">Across outgoing activity</p></Card>
      <Card><p className="text-xs text-zinc-400">New recipients</p><p className="text-2xl font-bold mt-2">{newRecipients}</p><p className="text-xs text-zinc-500 mt-1">Payments with unfamiliar recipient signal</p></Card>
    </div>
    <div><h3 className="font-semibold mb-3">Security insights</h3><div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <Card><p className="text-xs text-zinc-400">High-risk attempts</p><p className="text-2xl font-bold text-red-300 mt-2">{highRisk}</p><p className="text-xs text-zinc-500 mt-1">Blocked by risk policy</p></Card>
      <Card><p className="text-xs text-zinc-400">Step-up verifications</p><p className="text-2xl font-bold text-amber-300 mt-2">{mediumRisk}</p><p className="text-xs text-zinc-500 mt-1">Medium-risk payment decisions</p></Card>
      <Card><p className="text-xs text-zinc-400">External alerts</p><p className="text-2xl font-bold mt-2">{reviewed}</p><p className="text-xs text-zinc-500 mt-1">Activity flagged for review</p></Card>
      <Card><p className="text-xs text-zinc-400">User fraud reports</p><p className="text-2xl font-bold mt-2">{reported}</p><p className="text-xs text-zinc-500 mt-1">Submitted by this demo account</p></Card>
    </div></div>
    <Card><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Daily spending trend</h3><p className="text-xs text-zinc-500 mt-1">Outgoing activity over the last seven days</p></div><div className="text-right"><p className="text-lg font-bold">{money(thisWeek)}</p><p className="text-[11px] text-zinc-500">{trendChange === null ? 'No prior-week baseline' : (trendChange >= 0 ? '+' : '') + trendChange.toFixed(1) + '% vs previous 7 days'}</p></div></div><div className="mt-5 grid grid-cols-7 gap-2 items-end h-32">{dailyTrend.map(day=><div key={day.label} className="h-full flex flex-col justify-end items-center gap-2"><div className="w-full rounded-t-md bg-rose-500/80" style={{height:Math.max(day.amount ? 8 : 2,day.amount/peak*100)+'%'}} title={money(day.amount)}/><span className="text-[10px] text-zinc-500">{day.label}</span></div>)}</div><p className="text-xs text-zinc-500 mt-3">Only completed outgoing payments are counted. Days without recorded payments show zero.</p></Card>
    <Card><h3 className="font-semibold mb-4">Spending by category</h3>{categoryRows.length ? categoryRows.map(([name,amount])=><div key={name} className="mb-4"><div className="flex justify-between text-sm mb-2"><span>{name}</span><span>{money(amount)}</span></div><div className="h-2 rounded-full bg-zinc-800 overflow-hidden"><div className="h-2 rounded-full bg-rose-500" style={{width:(total ? amount/total*100 : 0)+'%'}}/></div></div>) : <p className="text-sm text-zinc-500">No outgoing activity to analyse yet.</p>}</Card>
    <Card><h3 className="font-semibold mb-2">What SentinelAI watches</h3><div className="grid sm:grid-cols-2 gap-3 text-sm text-zinc-400"><div className="rounded-xl bg-zinc-950/70 p-3"><ShieldCheck className="text-emerald-300 mb-2"/><p className="font-medium text-zinc-200">Before payment</p><p className="mt-1 text-xs">Recipient familiarity, unusual amount, device trust, transaction timing and payment velocity.</p></div><div className="rounded-xl bg-zinc-950/70 p-3"><AlertTriangle className="text-amber-300 mb-2"/><p className="font-medium text-zinc-200">After payment</p><p className="mt-1 text-xs">Customer-submitted fraud reports enter the auditor review workflow. A report is an allegation, not an automatic fraud finding or reversal.</p></div></div><p className="text-[11px] text-zinc-600 mt-3">Insights use the prototype's local sample activity. Live bank history is not connected.</p></Card>
  </div>;
};
const SafetyPage: React.FC = () => {
  const [records,setRecords] = useState<PaymentRecord[]>(loadActivityRecords);
  const [notificationPermission,setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );
  const [notificationMessage,setNotificationMessage] = useState('');
  const [isEvaluatingIncoming,setIsEvaluatingIncoming] = useState(false);
  const [incomingResult,setIncomingResult] = useState('');
  useEffect(() => {
    const refresh = () => setRecords(loadActivityRecords());
    window.addEventListener('storage',refresh);
    window.addEventListener('sentinel-activity-updated',refresh);
    return () => { window.removeEventListener('storage',refresh); window.removeEventListener('sentinel-activity-updated',refresh); };
  },[]);
  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      setNotificationMessage('This browser does not support desktop notifications. In-app alerts remain available.');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    setNotificationMessage(permission === 'granted'
      ? 'Desktop alerts enabled. Notifications can appear while this browser is running.'
      : 'Permission was not granted. Review security events in Home, Activity or Safety centre.');
    if (permission === 'granted') new Notification('SentinelAI alerts enabled', { body: 'Security notifications are enabled for this browser.' });
  };
  const simulateUnattendedIncoming = async () => {
    if (isEvaluatingIncoming) return;
    setIsEvaluatingIncoming(true);
    setIncomingResult('');
    const indiaDateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const datePart = (type: string) => indiaDateParts.find(part => part.type === type)?.value || '';
    let occurredAt = `${datePart('year')}-${datePart('month')}-${datePart('day')}T03:08:00+05:30`;
    if (new Date(occurredAt).getTime() > Date.now()) {
      const previousDay = new Date(new Date(occurredAt).getTime() - 24 * 60 * 60 * 1000);
      const previousParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(previousDay);
      const previousPart = (type: string) => previousParts.find(part => part.type === type)?.value || '';
      occurredAt = `${previousPart('year')}-${previousPart('month')}-${previousPart('day')}T03:08:00+05:30`;
    }
    const tx: SharedTransaction = {
      transaction_id: 'TXN-INCOMING-' + crypto.randomUUID(),
      user_id: 'USR_DEMO_UNATTENDED',
      amount: 25000,
      currency: 'INR',
      receiver_id: 'unknown.sender@unverified',
      receiver_name: 'Unverified incoming sender',
      receiver_type: 'unverified_p2p',
      timestamp: occurredAt,
      device_id: 'DEV_NEW_UNRECOGNIZED_ANDROID',
      device_type: 'new_device',
      device_name: 'Unrecognised device context',
      location: { latitude: 19.0760, longitude: 72.8777, city: 'Mumbai', country: 'IND' },
      ip_address: '0.0.0.0',
      user_context: {
        account_age_days: 580,
        previous_transaction_count: 312,
        usual_transaction_range: { min: 150, max: 5000 },
      },
      note: 'Unattended incoming credit from an unverified sender',
    };
    try {
      const result = await evaluateTransactionWithBackend(tx, DEFAULT_BACKEND_URL);
      const assessment = result.assessment;
      const held = assessment.decision !== 'APPROVE';
      const status = assessment.decision === 'BLOCK' ? 'Blocked' : assessment.decision === 'VERIFY' ? 'Flagged for review' : 'Payment processed';
      const record: PaymentRecord = {
        id: crypto.randomUUID(),
        transactionId: tx.transaction_id,
        upiTransactionId: 'INCOMING-' + Math.random().toString(10).slice(2, 14),
        referenceNumber: 'IN-' + Math.random().toString(10).slice(2, 10),
        recipientName: 'Unverified incoming sender',
        recipientId: tx.receiver_id,
        amount: tx.amount,
        currency: tx.currency,
        timestamp: tx.timestamp,
        status,
        method: 'DEMO',
        bankName: DEFAULT_ACCOUNT.bankName,
        accountMask: DEFAULT_ACCOUNT.accountMask,
        note: tx.note,
        decision: assessment.decision,
        riskScore: assessment.composite_score,
        riskReasons: assessment.reason_codes,
        riskExplanation: assessment.explanation,
        riskPolicy: assessment.policy_applied,
        riskContributions: assessment.feature_contributions,
        riskBreakdown: assessment.risk_breakdown,
        riskModel: assessment.model_version,
        riskLatencyMs: assessment.latency_ms,
        riskEvaluatedAt: assessment.evaluated_at,
        actionTaken: assessment.decision === 'BLOCK'
          ? 'BLOCKED incoming credit. It was not added to the account balance.'
          : assessment.decision === 'VERIFY'
            ? 'HELD incoming credit for review. It was not added to the account balance.'
            : 'APPROVED incoming credit and added it to the simulated balance.',
        direction: 'CREDIT',
      };
      const updated = [record, ...loadActivityRecords()].slice(0, 30);
      localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(updated));
      setRecords(updated);
      window.dispatchEvent(new Event('sentinel-activity-updated'));
      if (!held) {
        const nextBalance = loadAccountBalance() + tx.amount;
        localStorage.setItem(BALANCE_STORAGE_KEY, String(nextBalance));
        window.dispatchEvent(new Event('sentinel-balance-updated'));
      }
      const actionText = assessment.decision === 'BLOCK' ? 'blocked' : assessment.decision === 'VERIFY' ? 'held for review' : 'approved';
      setIncomingResult(`AI decision: ${assessment.decision}. The incoming ₹25,000 transfer was ${actionText}. Risk score ${assessment.composite_score.toFixed(1)}/100. Evaluation source: ${result.isRealBackend ? 'backend risk engine' : 'local fallback engine'}.`);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('SentinelAI incoming payment decision', {
          body: `₹25,000 from an unverified sender was ${actionText} at the risk gate.`,
          tag: record.transactionId,
        });
      }
    } catch (error) {
      setIncomingResult(error instanceof Error ? error.message : 'The incoming transaction could not be evaluated.');
    } finally {
      setIsEvaluatingIncoming(false);
    }
  };
  const alerts = records.filter(record => record.status === 'Flagged for review' || record.status === 'Blocked');
  return <div className="space-y-4">
    <div><h2 className="text-2xl font-bold">Safety centre</h2><p className="text-sm text-zinc-400 mt-1">Review suspicious activity and understand the decisions behind each alert.</p></div>
    <Card>
      <div className="flex items-center gap-3"><div className={'rounded-xl p-2 ' + (alerts.length ? 'bg-red-950/50 text-red-300' : 'bg-emerald-500/10 text-emerald-400')}>{alerts.length ? <AlertTriangle size={19}/> : <CheckCircle2 size={19}/>}</div><div><h3 className="font-semibold">{alerts.length ? alerts.length + ' security event' + (alerts.length === 1 ? '' : 's') + ' recorded' : 'No active alerts'}</h3><p className="text-xs text-zinc-500">{alerts.length ? 'Blocked and held transactions are listed below. They were not added to the simulated balance.' : 'No unresolved risk events are recorded in this browser session.'}</p></div></div>
    </Card>
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-2xl"><p className="text-[10px] font-bold uppercase tracking-wider text-rose-300">Unattended transaction protection</p><h3 className="mt-1 text-lg font-bold">Incoming payment risk gate</h3><p className="mt-2 text-sm leading-relaxed text-zinc-400">The agent evaluates the sender, amount, time, device and account baseline without asking the account holder to approve the risk check. Suspicious credits are blocked or held before they change the simulated balance.</p><p className="mt-2 text-xs text-zinc-500">Run the scenario to create an incoming ₹25,000 credit attempt at 3:08 AM from an unverified sender on a new device. The backend risk engine evaluates it; a local fallback is clearly identified if the backend is unavailable.</p></div><button onClick={simulateUnattendedIncoming} disabled={isEvaluatingIncoming} className="shrink-0 rounded-xl bg-rose-600 px-4 py-3 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50">{isEvaluatingIncoming ? 'Evaluating incoming transfer…' : 'Simulate unattended incoming transfer'}</button></div>
      {incomingResult && <div role="status" className="mt-4 rounded-xl border border-zinc-700 bg-zinc-950/70 p-3 text-xs leading-relaxed text-zinc-200">{incomingResult}<p className="mt-2 text-rose-300">Open Activity below to inspect the full risk assessment, component scores, triggered signals and action taken.</p></div>}
    </Card>
    {alerts.length > 0 && <Card><h3 className="font-semibold mb-2">Recent security events</h3><ActivityList records={alerts}/></Card>}
    <Card><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">Desktop security notifications</h3><p className="text-sm text-zinc-400 mt-1">Enable browser notifications for simulated security alerts. This works while this browser is running and does not connect to live bank activity.</p><p className="text-xs text-zinc-500 mt-2">Permission: {notificationPermission}</p>{notificationMessage && <p className="text-xs text-emerald-300 mt-2">{notificationMessage}</p>}</div><button onClick={enableNotifications} disabled={notificationPermission === 'granted'} className="shrink-0 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-zinc-200">{notificationPermission === 'granted' ? 'Enabled' : 'Enable alerts'}</button></div></Card>
    <Card><h3 className="font-semibold mb-3">Signals evaluated</h3><div className="grid sm:grid-cols-2 gap-3 text-sm">{['Unusual payment amount','New or unfamiliar sender','Short-window transaction bursts','Unusual payment time','New device or location context','Known blocked counterparty'].map(item=><div key={item} className="flex gap-2 text-zinc-300"><ShieldCheck size={16} className="text-rose-300 shrink-0"/>{item}</div>)}</div></Card>
    <Card><h3 className="font-semibold">Protection boundaries</h3><p className="text-sm text-zinc-400 mt-2">This prototype simulates the risk gate when you run the scenario. It does not run as a background agent while the browser is closed and cannot intercept live UPI credits. Production unattended protection requires a bank or payment-provider integration that sends incoming transaction events to a server-side risk service before settlement or credit posting. The bank or provider must enforce the hold or rejection.</p></Card>
  </div>;
};
const SettingsPage: React.FC = () => {
  const [resetMessage,setResetMessage] = useState('');
  const resetDemoData = () => {
    localStorage.setItem(BALANCE_STORAGE_KEY,String(DEFAULT_ACCOUNT.balance));
    localStorage.setItem(ACTIVITY_STORAGE_KEY,JSON.stringify(INITIAL_RECENT_ACTIVITY));
    window.dispatchEvent(new Event('sentinel-balance-updated'));
    window.dispatchEvent(new Event('sentinel-activity-updated'));
    setResetMessage('Demo balance restored to ₹2,00,000 and activity reset to the starting records.');
  };
  return <div className="space-y-4"><div><h2 className="text-2xl font-bold">Privacy & settings</h2><p className="text-sm text-zinc-400 mt-1">Manage account connections, data use and security preferences.</p></div><Card><div className="flex gap-3"><LockKeyhole className="text-emerald-400"/><div><h3 className="font-semibold">Sensitive information</h3><p className="text-sm text-zinc-400 mt-1">Never share your UPI PIN, OTP, card security code or online banking password with SentinelAI. Authentication and payment authorization must remain with your bank or payment provider.</p></div></div></Card><Card><h3 className="font-semibold">Data processing</h3><p className="text-sm text-zinc-400 mt-2">Risk evaluation is performed by the SentinelAI backend and local risk engine. Any future external data processor must have a defined purpose, appropriate consent, retention limits and safeguards.</p></Card><Card><h3 className="font-semibold">Connected accounts</h3><p className="text-sm text-zinc-400 mt-2">No bank or UPI account is currently connected. Account linking requires an authorized provider integration and explicit user consent.</p><button disabled className="mt-3 rounded-lg bg-zinc-800 px-3 py-2 text-xs text-zinc-500">Account linking unavailable</button></Card><Card><h3 className="font-semibold">Demo account controls</h3><p className="text-sm text-zinc-400 mt-1">Restore the fictional balance and seeded activity before a new presentation run. The demo PIN is held only for the current page session and is cleared when you refresh.</p><button onClick={resetDemoData} className="mt-3 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700">Reset demo balance and activity</button>{resetMessage && <p className="mt-2 text-xs text-emerald-300">{resetMessage}</p>}</Card></div>;
};
export const ConsumerWorkspace: React.FC<Props> = props => { if(props.page==='home') return <Overview {...props}/>; if(props.page==='activity') return <ActivityPage/>; if(props.page==='insights') return <InsightsPage/>; if(props.page==='safety') return <SafetyPage/>; if(props.page==='settings') return <SettingsPage/>; return null; };
