import React, { useCallback, useEffect, useState } from 'react';
import { Activity, BarChart3, CreditCard, Home, LockKeyhole, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Header } from './components/Header';
import { PhoneSimulator } from './components/PhoneSimulator';
import { RiskInspector } from './components/RiskInspector';
import { ConsumerWorkspace, WorkspacePage } from './components/ConsumerWorkspace';
import { DEFAULT_ACCOUNT, INITIAL_RECENT_ACTIVITY, INITIAL_TRANSACTION } from './data/mockData';
import { checkBackendHealth, DEFAULT_BACKEND_URL, evaluateTransactionWithBackend } from './services/apiClient';
import { RiskAssessment, SharedTransaction } from './types/sentinel';

const AccessPinGate: React.FC<React.PropsWithChildren<{ onPinReady: (pin: string) => void }>> = ({ children, onPinReady }) => {
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  const submitPin = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!/^[0-9]{4}$/.test(pin)) {
      setError('Create a 4-digit demo UPI PIN.');
      return;
    }
    if (pin !== confirmation) {
      setError('The PINs do not match. Please enter and confirm the same PIN.');
      setConfirmation('');
      return;
    }
    setBusy(true);
    try {
      onPinReady(pin);
      setUnlocked(true);
      setPin('');
      setConfirmation('');
    } finally {
      setBusy(false);
    }
  };

  if (unlocked) return <>{children}</>;

  return (
    <div className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center bg-[#09090b] px-4 py-8 text-white">
      <form onSubmit={submitPin} className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-900 p-7 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-900 bg-rose-950/50">
          <LockKeyhole className="h-7 w-7 text-rose-300" />
        </div>
        <p className="mt-5 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-rose-300">SentinelAI demo setup</p>
        <h1 className="mt-2 text-center text-2xl font-black">Create your demo UPI PIN</h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-zinc-400">
          Set a 4-digit PIN and confirm it. You will use this same PIN to authorize simulated payments and complete medium-risk verification.
        </p>
        <label className="mt-7 block text-xs font-semibold text-zinc-300">Create 4-digit demo PIN</label>
        <input
          autoFocus
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          pattern="[0-9]{4}"
          value={pin}
          onChange={event => { setPin(event.target.value.replace(/[^0-9]/g, '').slice(0, 4)); setError(''); }}
          className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-center text-xl tracking-[0.55em] text-white outline-none focus:border-rose-500"
          placeholder="••••"
        />
        <label className="mt-4 block text-xs font-semibold text-zinc-300">Confirm demo PIN</label>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          pattern="[0-9]{4}"
          value={confirmation}
          onChange={event => { setConfirmation(event.target.value.replace(/[^0-9]/g, '').slice(0, 4)); setError(''); }}
          className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-center text-xl tracking-[0.55em] text-white outline-none focus:border-rose-500"
          placeholder="••••"
        />
        {error && <p role="alert" className="mt-3 text-xs text-red-400">{error}</p>}
        <button disabled={busy || pin.length !== 4 || confirmation.length !== 4} className="mt-6 w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40">
          {busy ? 'Setting up…' : 'Set demo PIN & continue'}
        </button>
        <p className="mt-5 text-center text-[10px] leading-relaxed text-zinc-500">
          Demo only. This PIN is kept in memory for this page session and is cleared when you refresh. Use a temporary 4-digit demo PIN, not your real bank or UPI PIN. This prototype currently accepts any 4 digits; a real financial product must reject common, sequential and date-based PINs without relying on this demo setup.
        </p>
      </form>
    </div>
  );
};

const navigation: Array<{id: WorkspacePage; label: string; icon: React.ElementType}> = [
  {id:'home',label:'Home',icon:Home},
  {id:'activity',label:'Activity',icon:Activity},
  {id:'insights',label:'Insights',icon:BarChart3},
  {id:'safety',label:'Safety centre',icon:ShieldCheck},
  {id:'pay',label:'Make payment',icon:CreditCard},
  {id:'settings',label:'Privacy & settings',icon:SlidersHorizontal},
];

export const App: React.FC = () => {
  const [page,setPage]=useState<WorkspacePage>('home');
  const [transactionPin, setTransactionPin] = useState<string | null>(null);
  const [transaction,setTransaction]=useState<SharedTransaction>(INITIAL_TRANSACTION);
  const [assessment,setAssessment]=useState<RiskAssessment|null>(null);
  const [isProcessing,setIsProcessing]=useState(false);
  const [pipelineStep,setPipelineStep]=useState(0);
  const [isRealBackend,setIsRealBackend]=useState(false);
  const [backendError,setBackendError]=useState<string|null>(null);
  const handlePinReady = (pin: string) => {
    // A newly created demo PIN represents a fresh demo user, not a returning account.
    // Reset browser-persisted demo data before PhoneSimulator mounts.
    localStorage.setItem('sentinel_account_balance', String(DEFAULT_ACCOUNT.balance));
    localStorage.setItem('sentinel_recent_activity', JSON.stringify(INITIAL_RECENT_ACTIVITY));
    localStorage.setItem('sentinel_blocked_receivers', JSON.stringify([]));
    setTransaction({
      ...INITIAL_TRANSACTION,
      transaction_id: `TXN-UPI-${crypto.randomUUID()}`,
      user_id: `USR_DEMO_${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
    });
    setAssessment(null);
    setTransactionPin(pin);
  };
  const refreshBackend=useCallback(async()=>{const status=await checkBackendHealth(DEFAULT_BACKEND_URL);setIsRealBackend(status.isConnected);setBackendError(status.error||null);},[]);
  useEffect(()=>{refreshBackend();},[refreshBackend]);
  const handleLogEvent=(eventType:string,details:Record<string,unknown>|string)=>{const payload=typeof details==='string'?details:JSON.stringify(details);console.info('[SentinelAI audit]',eventType,payload);};
  const handleExecuteTransaction=async(txToExecute:SharedTransaction)=>{
    setAssessment(null);setIsProcessing(true);setPipelineStep(1);setBackendError(null);
    window.setTimeout(()=>setPipelineStep(2),100);window.setTimeout(()=>setPipelineStep(3),220);window.setTimeout(()=>setPipelineStep(4),360);
    const result=await evaluateTransactionWithBackend(txToExecute,DEFAULT_BACKEND_URL);
    setTransaction(txToExecute);setAssessment(result.assessment);setIsRealBackend(result.isRealBackend);setBackendError(result.error||null);setPipelineStep(5);setIsProcessing(false);
    handleLogEvent('RISK_EVALUATION_COMPLETED',{transaction_id:txToExecute.transaction_id,score:result.assessment.composite_score,decision:result.assessment.decision,source:result.isRealBackend?'FASTAPI_BACKEND':'LOCAL_RISK_ENGINE'});
  };
  const handleReset=()=>{setAssessment(null);setIsProcessing(false);setPipelineStep(0);};
  const renderPayment=()=> <div className="space-y-5"><div className="flex justify-center"><PhoneSimulator transactionPin={transactionPin || ''} transaction={transaction} setTransaction={setTransaction} assessment={assessment} evaluationError={backendError} onExecuteTransaction={handleExecuteTransaction} onReset={handleReset} isProcessing={isProcessing} pipelineStep={pipelineStep} onLogEvent={handleLogEvent}/></div>{assessment && <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5"><div className="mb-3"><h2 className="text-lg font-bold">Payment risk assessment</h2><p className="text-xs text-zinc-500 mt-1">Signals and decision details for this payment.</p></div><RiskInspector assessment={assessment} transaction={transaction} isRealBackend={isRealBackend} backendError={backendError}/></section>}</div>;
  return <AccessPinGate onPinReady={handlePinReady}><div className="min-h-screen" style={{backgroundColor:'var(--bg-app)',color:'var(--text-primary)'}}><Header/><div className="max-w-[1500px] mx-auto px-3 sm:px-5 lg:px-8 py-5"><div className="flex flex-col lg:flex-row gap-5"><aside className="lg:w-60 shrink-0"><nav aria-label="Main navigation" className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-1 gap-2">{navigation.map(item=>{const Icon=item.icon;const active=page===item.id;return <button key={item.id} onClick={()=>setPage(item.id)} className={'flex items-center gap-2 rounded-xl px-3 py-3 text-left text-xs sm:text-sm transition-colors '+(active?'bg-rose-600 text-white shadow-lg shadow-rose-950/30':'bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800 hover:text-white')}><Icon size={17}/><span>{item.label}</span></button>;})}</nav><div className="hidden lg:block mt-5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"><div className="flex items-center gap-2 text-xs font-semibold text-emerald-300"><LockKeyhole size={15}/> Security first</div><p className="text-[11px] text-zinc-500 mt-2 leading-relaxed">Payment risk is assessed before the payment flow can continue. Account connectivity and authorization remain with the relevant bank or payment provider.</p></div></aside><main className="min-w-0 flex-1">{page==='pay'?renderPayment():<ConsumerWorkspace page={page} onNavigate={setPage} onOpenPayment={()=>setPage('pay')}/>}</main></div></div></div></AccessPinGate>;
};
