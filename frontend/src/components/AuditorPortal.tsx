import React, { useState } from 'react';
import { ArrowLeft, ClipboardCheck, LockKeyhole, RefreshCw, ShieldAlert } from 'lucide-react';

type CaseRecord = {
  report_id: string; transaction_id: string; reported_at: string | null;
  amount: number | null; receiver_id: string | null; sender_id: string | null;
  risk_score: number; risk_decision: string; reason: string;
  review_status: string; review_notes: string;
};

const API_BASE = ((import.meta as ImportMeta & {env?:{VITE_API_URL?:string}}).env?.VITE_API_URL || '').replace(/\/$/,'');
const money = (value:number|null) => value == null ? 'N/A' : '₹'+value.toLocaleString('en-IN');

export const AuditorPortal: React.FC<{onExit:()=>void}> = ({onExit}) => {
  const [key,setKey] = useState('');
  const [authenticated,setAuthenticated] = useState(false);
  const [cases,setCases] = useState<CaseRecord[]>([]);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [notes,setNotes] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState<string|null>(null);

  const loadCases = async (secret=key) => {
    setLoading(true); setError('');
    try {
      const response = await fetch(`${API_BASE}/auditor/reports`, {headers:{'X-Sentinel-Auditor-Key':secret,Accept:'application/json'}});
      const data = await response.json().catch(()=>[]);
      if(!response.ok) throw new Error(data.detail || `Unable to load cases (HTTP ${response.status}).`);
      setCases(Array.isArray(data)?data:[]);
      setAuthenticated(true);
    } catch(e) { setAuthenticated(false); setError(e instanceof Error?e.message:'Unable to connect to auditor service.'); }
    finally { setLoading(false); }
  };
  const review = async (item:CaseRecord,status:'CONFIRMED_FRAUD'|'LEGITIMATE'|'ESCALATED') => {
    setBusy(item.report_id); setError('');
    try {
      const response=await fetch(`${API_BASE}/auditor/reports/${encodeURIComponent(item.report_id)}`,{
        method:'PATCH',headers:{'Content-Type':'application/json','X-Sentinel-Auditor-Key':key},
        body:JSON.stringify({status,notes:notes[item.report_id]||''})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.detail||'Could not save review decision.');
      setCases(current=>current.map(row=>row.report_id===item.report_id?{...row,review_status:status,review_notes:notes[item.report_id]||''}:row));
    } catch(e) {setError(e instanceof Error?e.message:'Review update failed.');}
    finally {setBusy(null);}
  };

  return <div className="min-h-screen bg-zinc-950 text-zinc-100">
    <header className="border-b border-zinc-800 bg-zinc-900/80"><div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4"><div className="flex items-center gap-3"><div className="rounded-xl bg-rose-600/15 p-2 text-rose-300"><ShieldAlert/></div><div><p className="font-bold">SentinelAI · Auditor Console</p><p className="text-xs text-zinc-500">Fraud report investigation workspace</p></div></div><button onClick={onExit} className="flex items-center gap-2 text-sm text-zinc-400 hover:text-white"><ArrowLeft size={16}/> Customer workspace</button></div></header>
    <main className="mx-auto max-w-7xl space-y-5 px-4 py-8">
      {!authenticated ? <section className="mx-auto max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
        <LockKeyhole className="mb-4 text-rose-300" size={28}/><h1 className="text-xl font-bold">Auditor sign in</h1><p className="mt-2 text-sm text-zinc-400">Enter the auditor access key configured by the project administrator.</p>
        <form className="mt-5 space-y-3" onSubmit={event=>{event.preventDefault();void loadCases();}}>
          <label className="block text-xs text-zinc-400" htmlFor="auditor-key">Auditor access key</label>
          <input id="auditor-key" type="password" value={key} onChange={event=>setKey(event.target.value)} required autoComplete="current-password" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-3 text-sm outline-none focus:border-rose-500"/>
          <button disabled={loading||!key} className="w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-semibold disabled:opacity-50">{loading?'Verifying…':'Sign in'}</button>
        </form>{error&&<p className="mt-3 text-xs text-red-300">{error}</p>}
      </section> : <>
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-bold">Investigation queue</h1><p className="mt-1 text-sm text-zinc-400">Review customer-submitted reports. A report is a claim, not a confirmed fraud finding.</p></div><button onClick={()=>void loadCases()} disabled={loading} className="flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300"><RefreshCw size={14}/> Refresh queue</button></div>
        <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><p className="text-xs text-zinc-500">Total reports</p><p className="mt-2 text-2xl font-bold">{cases.length}</p></div><div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><p className="text-xs text-zinc-500">Pending review</p><p className="mt-2 text-2xl font-bold text-amber-300">{cases.filter(c=>c.review_status==='PENDING').length}</p></div><div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><p className="text-xs text-zinc-500">Confirmed fraud</p><p className="mt-2 text-2xl font-bold text-red-300">{cases.filter(c=>c.review_status==='CONFIRMED_FRAUD').length}</p></div></div>
        {error&&<p className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">{error}</p>}
        {cases.length===0?<div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center"><ClipboardCheck className="mx-auto mb-3 text-zinc-500" size={30}/><p className="font-semibold">No customer reports yet</p><p className="mt-1 text-sm text-zinc-500">Reports submitted from completed transactions will appear here.</p></div>:<div className="space-y-3">{cases.map(item=><article key={item.report_id} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-zinc-500">{item.transaction_id} · {item.report_id}</p><h2 className="mt-1 text-lg font-bold">{money(item.amount)}</h2><p className="text-sm text-zinc-300">Recipient: {item.receiver_id||'Unavailable'}</p><p className="text-xs text-zinc-500">Reporter: {item.sender_id||'Unavailable'} · Risk decision: {item.risk_decision} ({item.risk_score.toFixed(1)}/100)</p></div><span className={'rounded-full px-3 py-1 text-[11px] font-semibold '+(item.review_status==='CONFIRMED_FRAUD'?'bg-red-950 text-red-300':item.review_status==='LEGITIMATE'?'bg-emerald-950 text-emerald-300':item.review_status==='ESCALATED'?'bg-violet-950 text-violet-300':'bg-amber-950 text-amber-300')}>{item.review_status.replace(/_/g,' ')}</span></div>
          <div className="mt-3 rounded-xl bg-zinc-950 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Customer's reason</p><p className="mt-1 text-sm text-zinc-200">{item.reason}</p></div>
          <label className="mt-3 block text-xs text-zinc-400" htmlFor={'notes-'+item.report_id}>Investigation notes</label><textarea id={'notes-'+item.report_id} value={notes[item.report_id]??item.review_notes??''} onChange={event=>setNotes(current=>({...current,[item.report_id]:event.target.value}))} rows={2} className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"/>
          <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy===item.report_id} onClick={()=>void review(item,'CONFIRMED_FRAUD')} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold disabled:opacity-50">Confirm fraud</button><button disabled={busy===item.report_id} onClick={()=>void review(item,'LEGITIMATE')} className="rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold disabled:opacity-50">Mark legitimate</button><button disabled={busy===item.report_id} onClick={()=>void review(item,'ESCALATED')} className="rounded-lg bg-violet-800 px-3 py-2 text-xs font-semibold disabled:opacity-50">Escalate</button></div>
        </article>)}</div>}
        <p className="text-[11px] text-zinc-600">Prototype access uses a shared auditor key. Replace this with individual auditor accounts, MFA, session management and immutable review logs before production use.</p>
      </>}
    </main>
  </div>;
};
