import React, { useCallback, useEffect, useState } from 'react';
import { Activity, BarChart3, CreditCard, FlaskConical, Home, LockKeyhole, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Header } from './components/Header';
import { PhoneSimulator } from './components/PhoneSimulator';
import { RiskInspector } from './components/RiskInspector';
import { ConsumerWorkspace, WorkspacePage } from './components/ConsumerWorkspace';
import { INITIAL_TRANSACTION } from './data/mockData';
import { checkBackendHealth, DEFAULT_BACKEND_URL, evaluateTransactionWithBackend } from './services/apiClient';
import { RiskAssessment, SharedTransaction } from './types/sentinel';

const navigation: Array<{id: WorkspacePage; label: string; icon: React.ElementType}> = [
  {id:'home',label:'Home',icon:Home},{id:'activity',label:'Activity',icon:Activity},{id:'insights',label:'Insights',icon:BarChart3},{id:'safety',label:'Safety centre',icon:ShieldCheck},{id:'pay',label:'Pay',icon:CreditCard},{id:'demo',label:'Demo Lab',icon:FlaskConical},{id:'settings',label:'Privacy & settings',icon:SlidersHorizontal},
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
  const handleLogEvent=(eventType:string,details:Record<string,unknown>|string)=>{const payload=typeof details==='string'?details:JSON.stringify(details);console.info('[SentinelAI demo audit]',eventType,payload);};
  const handleExecuteTransaction=async(txToExecute:SharedTransaction)=>{
    setAssessment(null);setIsProcessing(true);setPipelineStep(1);setBackendError(null);
    window.setTimeout(()=>setPipelineStep(2),100);window.setTimeout(()=>setPipelineStep(3),220);window.setTimeout(()=>setPipelineStep(4),360);
    const result=await evaluateTransactionWithBackend(txToExecute,DEFAULT_BACKEND_URL);
    setTransaction(txToExecute);setAssessment(result.assessment);setIsRealBackend(result.isRealBackend);setBackendError(result.error||null);setPipelineStep(5);setIsProcessing(false);
    handleLogEvent('RISK_EVALUATION_COMPLETED',{transaction_id:txToExecute.transaction_id,score:result.assessment.composite_score,decision:result.assessment.decision,source:result.isRealBackend?'FASTAPI_BACKEND':'LOCAL_DEMO_ENGINE'});
  };
  const handleReset=()=>{setAssessment(null);setIsProcessing(false);setPipelineStep(0);};
  const renderPayment=()=> <div className="flex justify-center"><PhoneSimulator transaction={transaction} setTransaction={setTransaction} assessment={assessment} evaluationError={backendError} onExecuteTransaction={handleExecuteTransaction} onReset={handleReset} isProcessing={isProcessing} pipelineStep={pipelineStep} onLogEvent={handleLogEvent}/></div>;
  const renderDemo=()=> <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start"><div><div className="mb-3"><h2 className="text-xl font-bold">Payment risk simulator</h2><p className="text-xs text-zinc-500 mt-1">Run a controlled scenario, then inspect the backend decision.</p></div>{renderPayment()}</div><div><div className="mb-3"><h2 className="text-xl font-bold">Technical risk inspector</h2><p className="text-xs text-zinc-500 mt-1">Engineering diagnostics, not the consumer home screen.</p></div><RiskInspector assessment={assessment} transaction={transaction} isRealBackend={isRealBackend} backendError={backendError}/></div></div>;
  return <div className="min-h-screen" style={{backgroundColor:'var(--bg-app)',color:'var(--text-primary)'}}><Header/><div className="max-w-[1500px] mx-auto px-3 sm:px-5 lg:px-8 py-5"><div className="flex flex-col lg:flex-row gap-5"><aside className="lg:w-60 shrink-0"><nav aria-label="Main navigation" className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-1 gap-2">{navigation.map(item=>{const Icon=item.icon;const active=page===item.id;return <button key={item.id} onClick={()=>setPage(item.id)} className={'flex items-center gap-2 rounded-xl px-3 py-3 text-left text-xs sm:text-sm transition-colors '+(active?'bg-rose-600 text-white shadow-lg shadow-rose-950/30':'bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800 hover:text-white')}><Icon size={17}/><span>{item.label}</span></button>;})}</nav><div className="hidden lg:block mt-5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"><div className="flex items-center gap-2 text-xs font-semibold text-amber-300"><LockKeyhole size={15}/> Prototype mode</div><p className="text-[11px] text-zinc-500 mt-2 leading-relaxed">Fictional transactions only. No live bank connection or real UPI authorization.</p></div></aside><main className="min-w-0 flex-1">{page==='pay'?renderPayment():page==='demo'?renderDemo():<ConsumerWorkspace page={page} onNavigate={setPage} onOpenPayment={()=>setPage('pay')}/>}</main></div></div></div>;
};
