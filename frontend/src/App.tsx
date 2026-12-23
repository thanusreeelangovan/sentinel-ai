import React, { useCallback, useEffect, useState } from 'react';
import { Activity, BarChart3, CreditCard, Home, LockKeyhole, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Header } from './components/Header';
import { PhoneSimulator } from './components/PhoneSimulator';
import { RiskInspector } from './components/RiskInspector';
import { ConsumerWorkspace, WorkspacePage } from './components/ConsumerWorkspace';
import { INITIAL_TRANSACTION } from './data/mockData';
import { checkBackendHealth, DEFAULT_BACKEND_URL, evaluateTransactionWithBackend } from './services/apiClient';
import { RiskAssessment, SharedTransaction } from './types/sentinel';

const ACCESS_PIN_KEY = 'sentinelai_access_pin_v1';
const ACCESS_PIN_ITERATIONS = 120000;

interface StoredAccessPin {
  salt: string;
  hash: string;
  iterations: number;
}

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

const fromHex = (value: string): Uint8Array =>
  new Uint8Array(value.match(/.{1,2}/g)?.map(byte => parseInt(byte, 16)) || []);

const deriveAccessPinHash = async (pin: string, salt: Uint8Array, iterations: number): Promise<string> => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt.buffer as ArrayBuffer, iterations, hash: 'SHA-256' },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
};

const AccessPinGate: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [storedPin, setStoredPin] = useState<StoredAccessPin | null>(null);
  const [loading, setLoading] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(ACCESS_PIN_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredAccessPin;
        if (parsed.salt && parsed.hash && parsed.iterations) setStoredPin(parsed);
      }
    } catch {
      localStorage.removeItem(ACCESS_PIN_KEY);
    } finally {
      setLoading(false);
    }
  }, []);

  const submitPin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(pin)) {
      setError('Create or enter a 6-digit access PIN.');
      return;
    }
    if (!storedPin && pin !== confirmation) {
      setError('The PINs do not match. Please try again.');
      setConfirmation('');
      return;
    }

    setBusy(true);
    try {
      if (!storedPin) {
        if (!/^\d{6}$/.test(confirmation)) {
          setError('Confirm your 6-digit access PIN.');
          return;
        }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const record: StoredAccessPin = {
          salt: toHex(salt),
          hash: await deriveAccessPinHash(pin, salt, ACCESS_PIN_ITERATIONS),
          iterations: ACCESS_PIN_ITERATIONS,
        };
        localStorage.setItem(ACCESS_PIN_KEY, JSON.stringify(record));
        setStoredPin(record);
        setUnlocked(true);
        setPin('');
        setConfirmation('');
        return;
      }

      const candidate = await deriveAccessPinHash(pin, fromHex(storedPin.salt), storedPin.iterations);
      if (candidate !== storedPin.hash) {
        setError('Incorrect access PIN. Try again.');
        setPin('');
        return;
      }
      setUnlocked(true);
      setPin('');
    } catch {
      setError('Secure PIN setup is unavailable in this browser. Open SentinelAI over HTTPS or localhost.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="min-h-screen bg-zinc-950" />;
  if (unlocked) return <>{children}</>;

  return (
    <div className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center bg-[#09090b] px-4 py-8 text-white">
      <form onSubmit={submitPin} className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-900 p-7 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-900 bg-rose-950/50">
          <LockKeyhole className="h-7 w-7 text-rose-300" />
        </div>
        <p className="mt-5 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-rose-300">SentinelAI security</p>
        <h1 className="mt-2 text-center text-2xl font-black">{storedPin ? 'Welcome back' : 'Create your access PIN'}</h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-zinc-400">
          {storedPin ? 'Enter your access PIN to unlock this browser session.' : 'Set a 6-digit PIN to protect this browser profile.'}
        </p>
        <label className="mt-7 block text-xs font-semibold text-zinc-300">{storedPin ? 'Access PIN' : 'New 6-digit PIN'}</label>
        <input
          autoFocus
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={6}
          pattern="[0-9]{6}"
          value={pin}
          onChange={event => { setPin(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
          className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-center text-xl tracking-[0.55em] text-white outline-none focus:border-rose-500"
          placeholder="••••••"
        />
        {!storedPin && (
          <>
            <label className="mt-4 block text-xs font-semibold text-zinc-300">Confirm access PIN</label>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={confirmation}
              onChange={event => { setConfirmation(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
              className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-center text-xl tracking-[0.55em] text-white outline-none focus:border-rose-500"
              placeholder="••••••"
            />
          </>
        )}
        {error && <p role="alert" className="mt-3 text-xs text-red-400">{error}</p>}
        <button disabled={busy || pin.length !== 6 || (!storedPin && confirmation.length !== 6)} className="mt-6 w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40">
          {busy ? 'Checking…' : storedPin ? 'Unlock SentinelAI' : 'Create access PIN'}
        </button>
        <p className="mt-5 text-center text-[10px] leading-relaxed text-zinc-600">
          Prototype browser lock only. The PIN hash stays in this browser profile. This is not account authentication or bank-grade security. Clearing browser storage resets this local lock.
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
  const [transaction,setTransaction]=useState<SharedTransaction>(INITIAL_TRANSACTION);
  const [assessment,setAssessment]=useState<RiskAssessment|null>(null);
  const [isProcessing,setIsProcessing]=useState(false);
  const [pipelineStep,setPipelineStep]=useState(0);
  const [isRealBackend,setIsRealBackend]=useState(false);
  const [backendError,setBackendError]=useState<string|null>(null);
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
  const renderPayment=()=> <div className="space-y-5"><div className="flex justify-center"><PhoneSimulator transaction={transaction} setTransaction={setTransaction} assessment={assessment} evaluationError={backendError} onExecuteTransaction={handleExecuteTransaction} onReset={handleReset} isProcessing={isProcessing} pipelineStep={pipelineStep} onLogEvent={handleLogEvent}/></div>{assessment && <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5"><div className="mb-3"><h2 className="text-lg font-bold">Payment risk assessment</h2><p className="text-xs text-zinc-500 mt-1">Signals and decision details for this payment.</p></div><RiskInspector assessment={assessment} transaction={transaction} isRealBackend={isRealBackend} backendError={backendError}/></section>}</div>;
  return <AccessPinGate><div className="min-h-screen" style={{backgroundColor:'var(--bg-app)',color:'var(--text-primary)'}}><Header/><div className="max-w-[1500px] mx-auto px-3 sm:px-5 lg:px-8 py-5"><div className="flex flex-col lg:flex-row gap-5"><aside className="lg:w-60 shrink-0"><nav aria-label="Main navigation" className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-1 gap-2">{navigation.map(item=>{const Icon=item.icon;const active=page===item.id;return <button key={item.id} onClick={()=>setPage(item.id)} className={'flex items-center gap-2 rounded-xl px-3 py-3 text-left text-xs sm:text-sm transition-colors '+(active?'bg-rose-600 text-white shadow-lg shadow-rose-950/30':'bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800 hover:text-white')}><Icon size={17}/><span>{item.label}</span></button>;})}</nav><div className="hidden lg:block mt-5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"><div className="flex items-center gap-2 text-xs font-semibold text-emerald-300"><LockKeyhole size={15}/> Security first</div><p className="text-[11px] text-zinc-500 mt-2 leading-relaxed">Payment risk is assessed before the payment flow can continue. Account connectivity and authorization remain with the relevant bank or payment provider.</p></div></aside><main className="min-w-0 flex-1">{page==='pay'?renderPayment():<ConsumerWorkspace page={page} onNavigate={setPage} onOpenPayment={()=>setPage('pay')}/>}</main></div></div></div></AccessPinGate>;
};
