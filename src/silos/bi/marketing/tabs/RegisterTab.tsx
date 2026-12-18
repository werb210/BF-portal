// BF_PORTAL_PGI_REGISTER_v1 (Todd 2026-11-29) - Insurance > Marketing > PGI register: the banks and lenders we introduced,
// the date each went on the register (its first real engagement) and the evidence, as PGI America sees it on its
// read-only page. An Admin makes the private link for PGI (shown once) and can switch a link off.
import { AuthContext } from "@/auth/AuthContext";
import { History } from "../Acquisition";
import { Fragment, useContext, useEffect, useState } from "react";
import { api } from "@/api";

type Person = { name: string | null; title: string | null; email: string | null; emailed: string | null; opened: string | null; clicked: string | null;
  replied: string | null; call: string | null; demo: string | null; intake_opened: string | null; intake_sent: string | null };
type Row = { company_id: string; company: string; city: string | null; region: string | null; country: string | null; registered_at: string;
  registered_reason: string; first_emailed: string | null; first_clicked: string | null; first_replied: string | null; first_call: string | null;
  intake_opened: string | null; intake_sent: string | null; existing_agreement: boolean | null; existing_agreement_with: string | null; stage: string; people: Person[];
  rep_name?: string | null; website?: string; listed_at?: string; evidence?: { source?:string; contact_id?:string; account?:string; channel?:string; verified?:boolean; occurred_at?:string; external_id?:string } };
// BF_PORTAL_REP_REGISTER_v1 (Todd 2026-11-30) - every contact a field rep (Tony) brought in, and how far it has got.
type RepContact = { id: string; rep_id: string; rep_name: string; audience: string | null; full_name: string | null; company_name: string | null;
  title: string | null; email: string | null; phone_e164: string | null; source: string; added_at: string; stage: string;
  rep_stage_label?:string; call?:string; replied?:string; on_register: boolean; credited_to_rep: boolean; registered_at: string | null };
type LinkRow = { id: string; label: string; created_by: string | null; created_at: string; revoked_at: string | null; last_viewed_at: string | null; views: number };

export const day = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-CA", { timeZone:"America/Edmonton", year: "numeric", month: "short", day: "numeric" }) : "—");
const where = (r: Row) => [r.city, r.region, r.country].filter(Boolean).join(", ");
const TH = "px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-white/50";
const TD = "px-3 py-2 align-top text-sm text-white/90";
const BTN = "px-3 py-1.5 rounded-md text-sm font-medium bg-white/10 text-white hover:bg-white/20 disabled:opacity-50";

// BI_PORTAL_REGISTER_WEEKLY_v1 (Todd 2026-12-15) - every Friday PGI America gets Boreal's section 5.1 registrations by email.
type Weekly = { enabled: boolean; to_address: string | null; cc_address: string | null };
type Send = { sent_at: string; to_address: string; firms: number; new_firms: number; is_test: boolean };
type Delivery = {id:string;week_key:string;sha256:string;recipient:string;state:string;attempted_at:string;accepted_at:string;received_at:string};
function WeeklyEmail({admin,restricted}:{admin:boolean;restricted:boolean}) {
  const [deliveries,setDeliveries]=useState<Delivery[]|null>(null);
  const [s, setS] = useState<Weekly>({ enabled: false, to_address: "", cc_address: "" });
  const [sends, setSends] = useState<Send[]>([]);
  const [test, setTest] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try { const r: any = await api<any>("/api/v1/bi/pgi-register/weekly"); setDeliveries(r?.deliveries ?? null); if (r?.settings) setS({ ...r.settings, to_address: r.settings.to_address ?? "", cc_address: r.settings.cc_address ?? "" }); setSends(r?.sends ?? []); }
    catch { setMsg("Weekly settings and delivery history unavailable."); }
  };
  useEffect(() => { void load(); }, []);
  const save = async (next: Weekly) => {
    setBusy(true); setMsg(null);
    try { await api<any>("/api/v1/bi/pgi-register/weekly", { method: "PUT", body: JSON.stringify(next) }); setS(next); setMsg(next.enabled ? "Saved. It goes out every Friday from 9 am." : "Saved. The Friday email is off."); }
    catch (e) { setMsg((e as Error)?.message || "Could not save."); }
    finally { setBusy(false); }
  };
  const sendTest = async () => {
    setBusy(true); setMsg(null);
    try { const r: any = await api<any>("/api/v1/bi/pgi-register/weekly/test", { method: "POST", body: JSON.stringify({ to: test }) }); setMsg(`Provider accepted test for ${test}. ${r.firms} firms, ${r.newFirms} new this week.`); await load(); }
    catch (e) { setMsg((e as Error)?.message || "Could not send the test."); }
    finally { setBusy(false); }
  };
  const last = sends.find((x) => !x.is_test);
  return (
    <div className="rounded-lg border border-white/10 p-3 text-sm text-white/80" data-testid="register-weekly">
      <p className="font-medium text-white">Friday email to PGI America (section 5.1 registration)</p>
      <p className="mt-1 text-white/60">Every Friday from 9 am Mountain Time, the registration statement, the firms registered that week, and the full register as a file. A copy goes to the copy address as your proof.</p>
      <fieldset disabled={!admin || busy || !deliveries}>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input aria-label="PGI America notice email" placeholder="PGI America notice email" value={s.to_address ?? ""} onChange={(e) => setS({ ...s, to_address: e.target.value })} className="min-w-[16rem] rounded bg-black/30 px-2 py-1 text-white" />
        <input aria-label="Copy to" placeholder="Copy to (you)" value={s.cc_address ?? ""} onChange={(e) => setS({ ...s, cc_address: e.target.value })} className="min-w-[14rem] rounded bg-black/30 px-2 py-1 text-white" />
        <label className="flex items-center gap-1"><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> On</label>
        <button type="button" className={BTN} disabled={busy || (restricted && s.enabled)} onClick={() => void save(s)}>Save</button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input aria-label="Send a test to" placeholder="Send a test to" value={test} onChange={(e) => setTest(e.target.value)} className="min-w-[14rem] rounded bg-black/30 px-2 py-1 text-white" />
        <button type="button" className={BTN} disabled={restricted || busy || !test.includes("@")} onClick={() => void sendTest()}>Send test</button>
        {last ? <span className="text-white/60">Last sent {day(last.sent_at)} to {last.to_address} ({last.firms} firms, {last.new_firms} new)</span> : null}
      </div>
      </fieldset>
      <details className="mt-3 break-words">
        <summary>Weekly Excel & delivery history</summary>
        <p>Provider acceptance alone does not prove receipt. Reconcile uncertain deliveries before any retry.</p>
        {sends.map((x,i)=><p key={i}>{x.is_test?"Test":"Weekly"} · {day(x.sent_at)} · {x.to_address} · {x.firms} firms · {x.new_firms} new</p>)}
        {deliveries?.map(d=><article key={d.id+d.recipient} className="border-t border-white/20 py-2">
          <strong>{d.week_key || "Test"} · {d.recipient || "Recipient unavailable"} · {d.state || "Unconfirmed"}</strong>
          <p>Attempt {day(d.attempted_at)} · Accepted {day(d.accepted_at)} · Received {day(d.received_at)}</p>
          <p>SHA-256 <code className="break-all">{d.sha256}</code></p>
        </article>) ?? <p>Delivery records unavailable</p>}
      </details>
      {msg && <p role="status" className="mt-2 text-white/80">{msg}</p>}
    </div>
  );
}

type Audit = {
  firms: Array<{company_id:string;legal_name:string;registered_at:string;withdrawn_at:string;alternate_at:string;alternate_reason:string;possible_send:string;confirmed_send:string;contact_id:string}>;
  bf_tasks_to_verify:Array<{activity_id:string;contact_id:string;name:string;created_at:string;owner_user_id:string;flow_member_id:string}>;
};
function Reconciliation({admin,refresh}:{admin:boolean;refresh:()=>Promise<void>}) {
  const [audit,setAudit]=useState<Audit>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function review(backfill=false){
    if(backfill && (!admin || !window.confirm("Reconcile up to 1,000 historical activities and sync eligible registrations? This writes CRM evidence and can add firms.")))return;
    setBusy(true);setMessage("");
    try{
      if(backfill){
        const r=await api.post<{registered:number}>("/api/v1/bi/pgi-acquisition/v1/backfill",{});
        setMessage("Historical sync returned · "+r.registered+" registered.");
        await refresh();
      }
      const data=await api<Audit>("/api/v1/bi/pgi-register/reconciliation",{cache:"no-store"});
      if(!Array.isArray(data.firms)||!Array.isArray(data.bf_tasks_to_verify))throw Error();
      setAudit(data);
    }catch{setMessage("Review unavailable or outcome uncertain. Check the register before retrying.");}
    finally{setBusy(false);}
  }
  return <section className="space-y-2 rounded border border-white/15 p-3 text-sm">
    <button className={BTN} disabled={busy} onClick={()=>void review()}>Review historical acceptances</button>
    {audit&&admin&&<button className={BTN} disabled={busy} onClick={()=>void review(true)}>Reconcile historical evidence</button>}
    <p role="status">{message}</p>
    {audit&&<>
      <p>{audit.firms.length} historical firms. A possible send does not establish inclusion. Preserve frozen dates and credit. Corrections require Todd and carrier review.</p>
      <button className={BTN} disabled>Carrier correction unavailable</button>
      {audit.firms.map(f=><article key={f.company_id} className="border-t border-white/10 py-2">
        <strong>{f.legal_name} · frozen {day(f.registered_at)} {f.withdrawn_at&&" · withdrawn "+day(f.withdrawn_at)}</strong>
        <p>{f.alternate_reason||"No verified alternative"} · {day(f.alternate_at)} · Possible send {day(f.possible_send)} · Confirmed inclusion {day(f.confirmed_send)}</p>
        {f.contact_id&&<a className="underline" href={"/silo/bi/crm/contacts/"+f.contact_id}>Check CRM</a>}
      </article>)}
      <p>{audit.bf_tasks_to_verify.length} historical click records to verify with BF. Preserve scheduled meetings and requested callbacks.</p>
      {audit.bf_tasks_to_verify.map(t=><p key={t.activity_id}>{t.name} · {day(t.created_at)} · {t.owner_user_id} · {t.contact_id} · {t.flow_member_id}</p>)}
    </>}
  </section>;
}
function privateReason(r: Row) {
  const name = r.rep_name?.trim().toLowerCase();
  const reason = r.registered_reason.toLowerCase();
  return !!name && (reason.includes(name) || /^met (?!at |with us)/.test(reason));
}
export function carrierRow(r:Row){
  const {company,website,city,region,country,registered_at,registered_reason,stage}=r;
  return {company,website,city,region,country,registered_at,registered_reason:privateReason(r)?"Introduction by Boreal Risk Management":registered_reason,stage,people:r.people.map(({name,title,email})=>({name,title,email}))};
}
export default function RegisterTab() {
  const admin=["admin","owner"].includes(useContext(AuthContext)?.user?.role?.toLowerCase()??"");
  const [preview,setPreview]=useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [repRows, setRepRows] = useState<RepContact[]>([]);
  const [repFilter, setRepFilter] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const r: any = await api<any>("/api/v1/bi/pgi-register");
      setRows(Array.isArray(r?.rows) ? r.rows : []);
      setLinks(Array.isArray(r?.links) ? r.links : []);
      setRepRows(Array.isArray(r?.rep_contacts) ? r.rep_contacts : []);
    } catch (e) { setError((e as Error)?.message || "Could not load the register."); setRows([]); }
  };
  useEffect(() => { void load(); }, []);

  const makeLink = async () => {
    setBusy(true); setError(null);
    try {
      const r: any = await api<any>("/api/v1/bi/pgi-register/links", { method: "POST", body: JSON.stringify({ label: "PGI America" }) });
      setNewUrl(r?.url ?? null);
      await load();
    } catch (e) { setError((e as Error)?.message || "Only an Admin can make a link."); }
    finally { setBusy(false); }
  };
  const revoke = async (id: string) => {
    setBusy(true);
    try { await api<any>(`/api/v1/bi/pgi-register/links/${id}/revoke`, { method: "POST" }); await load(); }
    catch (e) { setError((e as Error)?.message || "Could not switch the link off."); }
    finally { setBusy(false); }
  };

  if (!rows) return <p className="text-white/70">Loading…</p>;
  const restricted = rows.some(privateReason);
  const live = links.filter((l) => !l.revoked_at);
  const repNames = Array.from(new Map(repRows.map((x) => [x.rep_id,x.rep_name])).entries()).sort((a,b)=>a[1].localeCompare(b[1]));
  const shownReps = repRows.filter((x) => !repFilter || x.rep_id === repFilter);
  const credited = shownReps.filter((x) => x.on_register && x.credited_to_rep).length;
  if(preview)return <section className="space-y-3 break-words" aria-label="Carrier preview">
    <button className={BTN} onClick={()=>setPreview(false)}>Back to staff register</button>
    <h2>PGI America · carrier preview</h2>
    {rows?.map(carrierRow).map((r,i)=><article key={i} className="rounded border border-white/10 p-3">
      <strong>{r.company}</strong> · {[r.city,r.region,r.country,r.website].filter(Boolean).join(" · ")}
      <p>{day(r.registered_at)} · {r.registered_reason} · {r.stage}</p>
      {r.people.map((person,j)=><p key={j}>{[person.name,person.title,person.email].filter(Boolean).join(" · ")}</p>)}
    </article>)}
  </section>;
  return (
    <div className="space-y-6" data-testid="pgi-register">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h2 className="text-xl font-semibold text-white">Banks and lenders introduced to PGI</h2>
          <p className="mt-1 text-sm text-white/70">
            A lender or bank goes on the register the first time one of its people really engages: a genuine click, a verified substantive reply, a confirmed booking, a meeting,
            a demo, direct introduction or authorized partner intake. Email opens and LinkedIn acceptance alone never qualify. The registered date never changes. Brokers are not on it yet.
            Evidence and rep credit are staff only.
          </p>
        </div>
        <button type="button" className={BTN} onClick={() => void makeLink()} disabled={busy || !admin || restricted} data-testid="register-make-link">Make a link for PGI</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <button className={BTN} disabled={!rows} onClick={()=>setPreview(true)}>Carrier preview</button>
      <Reconciliation admin={admin} refresh={load}/>
      {restricted && <p role="alert">A historical reason may identify a rep. The preview masks it. Review active links and pause weekly distribution until BI has verified the carrier output. New links and sends are blocked here.</p>}
      <WeeklyEmail admin={admin} restricted={restricted}/>
      {newUrl && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-400/10 p-3 text-sm text-white" data-testid="register-new-link">
          <p className="font-medium">Send this link to PGI. It is shown only once.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-black/30 px-2 py-1">{newUrl}</code>
            <button type="button" className={BTN} onClick={() => void navigator.clipboard?.writeText(newUrl)}>Copy</button>
          </div>
        </div>
      )}
      {live.length > 0 && (
        <div className="text-sm text-white/70">
          <p className="font-medium text-white/90">Live links</p>
          <ul className="mt-1 space-y-1">
            {live.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3">
                <span>{l.label} · made {day(l.created_at)}{l.created_by ? ` by ${l.created_by}` : ""} · {l.views} views{l.last_viewed_at ? `, last ${day(l.last_viewed_at)}` : ""}</span>
                <button type="button" className={BTN} onClick={() => void revoke(l.id)} disabled={busy || !admin}>Switch off</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border border-white/10">
        <table className="min-w-full divide-y divide-white/10">
          <thead><tr>
            <th className={TH}>Firm</th><th className={TH}>Frozen date</th><th className={TH}>Because</th><th className={TH}>First emailed</th>
            <th className={TH}>Clicked</th><th className={TH}>Replied</th><th className={TH}>Call</th><th className={TH}>Intake</th><th className={TH}>Existing agreement</th><th className={TH}>Stage</th><th className={TH}>Introduced by</th>
          </tr></thead>
          <tbody className="divide-y divide-white/5">
            {rows.length === 0 && <tr><td className={TD} colSpan={11}>No firms yet.</td></tr>}
            {rows.map((r) => (
              <Fragment key={r.company_id}>
                <tr className="cursor-pointer hover:bg-white/5" onClick={() => setOpen(open === r.company_id ? null : r.company_id)}>
                  <td className={TD}><button className="font-medium underline" aria-expanded={open===r.company_id}>{r.company}</button><div className="text-xs text-white/50">{where(r)}</div></td>
                  <td className={TD}>{day(r.registered_at)}</td><td className={TD}>{/accept.*linkedin/i.test(r.registered_reason)?"Historical acceptance · non-qualifying · review":r.registered_reason}</td><td className={TD}>{day(r.first_emailed)}</td>
                  <td className={TD}>{day(r.first_clicked)}</td><td className={TD}>{day(r.first_replied)}</td><td className={TD}>{day(r.first_call)}</td>
                  <td className={TD}>{r.intake_sent ? `Sent ${day(r.intake_sent)}` : r.intake_opened ? `Opened ${day(r.intake_opened)}` : "—"}</td>
                  <td className={TD}>{r.existing_agreement === null ? "—" : r.existing_agreement ? `Yes${r.existing_agreement_with ? ` (${r.existing_agreement_with})` : ""}` : "No"}</td>
                  <td className={TD}>{r.stage}</td>
                  <td className={TD}>{r.rep_name ?? "Boreal Risk Management"}</td>
                </tr>
                {open === r.company_id && (
                  <tr><td colSpan={11} className="bg-white/5 px-3 py-3">
                    <p>Listed {day(r.listed_at??null)} · {r.website} · {r.evidence?.source||"Source unavailable"} · {r.evidence?.channel} · {r.evidence?.account} · {r.evidence?.external_id} · {r.evidence?.verified?"Verified":"Review required"}</p>
                    {r.evidence?.contact_id&&<History id={r.evidence.contact_id}/>}
                    <table className="min-w-full">
                      <thead><tr><th className={TH}>Person</th><th className={TH}>Emailed</th><th className={TH}>Opened</th><th className={TH}>Clicked</th><th className={TH}>Replied</th><th className={TH}>Call</th><th className={TH}>Demo</th><th className={TH}>Intake</th></tr></thead>
                      <tbody>{r.people.map((p, i) => (
                        <tr key={i}>
                          <td className={TD}><div>{p.name ?? "—"}</div><div className="text-xs text-white/50">{[p.title, p.email].filter(Boolean).join(" · ")}</div></td>
                          <td className={TD}>{day(p.emailed)}</td><td className={TD}>{day(p.opened)}</td><td className={TD}>{day(p.clicked)}</td><td className={TD}>{day(p.replied)}</td>
                          <td className={TD}>{day(p.call)}</td><td className={TD}>{day(p.demo)}</td>
                          <td className={TD}>{p.intake_sent ? `Sent ${day(p.intake_sent)}` : p.intake_opened ? `Opened ${day(p.intake_opened)}` : "—"}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3" data-testid="register-rep-contacts">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="text-xl font-semibold text-white">Rep contacts</h2>
            <p className="mt-1 text-sm text-white/70">
              People added by reps, including QR leads. A scan alone does not qualify. Rep credit stays internal. Brokers remain excluded.
              {shownReps.length > 0 && <span>{shownReps.filter(x=>x.replied).length} replies · {shownReps.filter(x=>x.call).length} meetings or bookings · </span>}
              {shownReps.length > 0 && ` ${shownReps.length} contacts, ${credited} on the register in the rep's name.`}
            </p>
          </div>
          {repNames.length > 1 && (
            <select value={repFilter} onChange={(e) => setRepFilter(e.target.value)} aria-label="Rep"
              className="rounded-md border border-white/20 bg-black/30 px-2 py-1.5 text-sm text-white">
              <option value="">All reps</option>
              {repNames.map(([id,n]) => <option key={id} value={id}>{n}</option>)}
            </select>
          )}
        </div>
        <div className="overflow-x-auto rounded-lg border border-white/10">
          <table className="min-w-full divide-y divide-white/10">
            <thead><tr>
              <th className={TH}>Rep</th><th className={TH}>Person</th><th className={TH}>Firm</th><th className={TH}>Type</th>
              <th className={TH}>Added</th><th className={TH}>Stage</th><th className={TH}>Register</th>
            </tr></thead>
            <tbody className="divide-y divide-white/5">
              {shownReps.length === 0 && <tr><td className={TD} colSpan={7}>No rep contacts yet. Reps add them on their own page (Insurance &gt; Partners &gt; Reps).</td></tr>}
              {shownReps.map((x) => (
                <tr key={x.id}>
                  <td className={TD}>{x.rep_name}</td>
                  <td className={TD}><div>{x.full_name ?? "—"}</div><div className="text-xs text-white/50">{[x.title, x.email, x.phone_e164].filter(Boolean).join(" · ")}</div></td>
                  <td className={TD}>{x.company_name ?? "—"}</td>
                  <td className={TD}>{x.audience === "broker" ? "Broker" : x.audience === "lender" ? "Bank or lender" : "—"}</td>
                  <td className={TD}>{day(x.added_at)}{x.source === "qr" ? " (QR)" : x.source === "card" ? " (card)" : ""}</td>
                  <td className={TD}>{x.stage} {x.rep_stage_label}</td>
                  <td className={TD}>{x.on_register ? (x.credited_to_rep ? `Yes, ${day(x.registered_at)}` : `Yes, by another source`) : x.audience === "broker" ? "Brokers not yet" : "Not yet"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
