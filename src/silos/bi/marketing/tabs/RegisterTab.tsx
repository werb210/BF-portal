// BF_PORTAL_PGI_REGISTER_v1 (Todd 2026-11-29) - Insurance > Marketing > PGI register: the banks and lenders we introduced,
// the date each went on the register (its first real engagement) and the evidence, as PGI America sees it on its
// read-only page. An Admin makes the private link for PGI (shown once) and can switch a link off.
import { Fragment, useEffect, useState } from "react";
import { api } from "@/api";

type Person = { name: string | null; title: string | null; email: string | null; emailed: string | null; opened: string | null; clicked: string | null;
  replied: string | null; call: string | null; demo: string | null; intake_opened: string | null; intake_sent: string | null };
type Row = { company_id: string; company: string; city: string | null; region: string | null; country: string | null; registered_at: string;
  registered_reason: string; first_emailed: string | null; first_clicked: string | null; first_replied: string | null; first_call: string | null;
  intake_opened: string | null; intake_sent: string | null; existing_agreement: boolean | null; existing_agreement_with: string | null; stage: string; people: Person[];
  rep_name?: string | null };
// BF_PORTAL_REP_REGISTER_v1 (Todd 2026-11-30) - every contact a field rep (Tony) brought in, and how far it has got.
type RepContact = { id: string; rep_id: string; rep_name: string; audience: string | null; full_name: string | null; company_name: string | null;
  title: string | null; email: string | null; phone_e164: string | null; source: string; added_at: string; stage: string;
  on_register: boolean; credited_to_rep: boolean; registered_at: string | null };
type LinkRow = { id: string; label: string; created_by: string | null; created_at: string; revoked_at: string | null; last_viewed_at: string | null; views: number };

export const day = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—");
const where = (r: Row) => [r.city, r.region, r.country].filter(Boolean).join(", ");
const TH = "px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-white/50";
const TD = "px-3 py-2 align-top text-sm text-white/90";
const BTN = "px-3 py-1.5 rounded-md text-sm font-medium bg-white/10 text-white hover:bg-white/20 disabled:opacity-50";

// BI_PORTAL_REGISTER_WEEKLY_v1 (Todd 2026-12-15) - every Friday PGI America gets Boreal's section 5.1 registrations by email.
type Weekly = { enabled: boolean; to_address: string | null; cc_address: string | null };
type Delivery = { email: string; status: string; at: string | null; reason: string | null };
type Send = { sent_at: string; to_address: string; firms: number; new_firms: number; is_test: boolean; delivery?: Delivery[] | null };
// BI_PORTAL_REGISTER_DELIVERY_v1 (Todd 2026-12-23) - what SendGrid reported for each address on the last real send.
const DELIVERY_WORD: Record<string, string> = { delivered: "delivered", processed: "sent, not yet confirmed", deferred: "delayed by their mail server", bounce: "bounced", dropped: "not sent (blocked by SendGrid)", blocked: "blocked by their mail server" };
function WeeklyEmail() {
  const [s, setS] = useState<Weekly>({ enabled: false, to_address: "", cc_address: "" });
  const [sends, setSends] = useState<Send[]>([]);
  const [test, setTest] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try { const r: any = await api<any>("/api/v1/bi/pgi-register/weekly"); if (r?.settings) setS({ ...r.settings, to_address: r.settings.to_address ?? "", cc_address: r.settings.cc_address ?? "" }); setSends(r?.sends ?? []); }
    catch { /* shown as empty */ }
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
    try { const r: any = await api<any>("/api/v1/bi/pgi-register/weekly/test", { method: "POST", body: JSON.stringify({ to: test }) }); setMsg(`Test sent to ${test}: ${r?.firms ?? 0} firms, ${r?.new_firms ?? 0} new this week.`); await load(); }
    catch (e) { setMsg((e as Error)?.message || "Could not send the test."); }
    finally { setBusy(false); }
  };
  const last = sends.find((x) => !x.is_test);
  return (
    <div className="rounded-lg border border-white/10 p-3 text-sm text-white/80" data-testid="register-weekly">
      <p className="font-medium text-white">Friday email to PGI America (section 5.1 registration)</p>
      <p className="mt-1 text-white/60">Every Friday from 9 am: the registration statement, the firms registered that week, and the full register as a file. The copy addresses are copied on the same email as your proof.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input aria-label="PGI America notice email" placeholder="PGI America notice email" value={s.to_address ?? ""} onChange={(e) => setS({ ...s, to_address: e.target.value })} className="min-w-[16rem] rounded bg-black/30 px-2 py-1 text-white" />
        <input aria-label="Copy to" placeholder="Copy to (you)" value={s.cc_address ?? ""} onChange={(e) => setS({ ...s, cc_address: e.target.value })} className="min-w-[14rem] rounded bg-black/30 px-2 py-1 text-white" />
        <label className="flex items-center gap-1"><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> On</label>
        <button type="button" className={BTN} disabled={busy} onClick={() => void save(s)}>Save</button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input aria-label="Send a test to" placeholder="Send a test to" value={test} onChange={(e) => setTest(e.target.value)} className="min-w-[14rem] rounded bg-black/30 px-2 py-1 text-white" />
        <button type="button" className={BTN} disabled={busy || !test.includes("@")} onClick={() => void sendTest()}>Send test</button>
        {last ? <span className="text-white/60">Last sent {day(last.sent_at)} to {last.to_address} ({last.firms} firms, {last.new_firms} new)</span> : null}
      </div>
      {last?.delivery?.length ? (
        <ul aria-label="Delivery of the last email" className="mt-2 text-xs">
          {last.delivery.map((d) => {
            const bad = ["bounce", "dropped", "blocked"].includes(d.status);
            return <li key={d.email} className={bad ? "text-red-300" : d.status === "delivered" ? "text-emerald-300" : "text-white/60"}>
              {d.email}: {DELIVERY_WORD[d.status] ?? (d.status === "no report" ? "no report from SendGrid" : d.status)}{d.reason ? ` (${d.reason})` : ""}
            </li>;
          })}
        </ul>
      ) : null}
      {msg && <p role="status" className="mt-2 text-white/80">{msg}</p>}
    </div>
  );
}

export default function RegisterTab() {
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
  const live = links.filter((l) => !l.revoked_at);
  const repNames = Array.from(new Set(repRows.map((x) => x.rep_name))).sort();
  const shownReps = repRows.filter((x) => !repFilter || x.rep_name === repFilter);
  const credited = shownReps.filter((x) => x.on_register && x.credited_to_rep).length;
  return (
    <div className="space-y-6" data-testid="pgi-register">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h2 className="text-xl font-semibold text-white">Banks and lenders introduced to PGI</h2>
          <p className="mt-1 text-sm text-white/70">
            A lender or bank goes on the register the first time one of its people really engages: a real click, a reply, a booked call, a meeting,
            a demo, or opening the partner intake. Being emailed alone does not register it. The registered date never changes. Brokers are not on it yet.
            PGI America sees the same register on its read-only page.
          </p>
        </div>
        <button type="button" className={BTN} onClick={() => void makeLink()} disabled={busy} data-testid="register-make-link">Make a link for PGI</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <WeeklyEmail />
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
                <button type="button" className={BTN} onClick={() => void revoke(l.id)} disabled={busy}>Switch off</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border border-white/10">
        <table className="min-w-full divide-y divide-white/10">
          <thead><tr>
            {/* BF_PORTAL_UI_REVIEW_v1 - six columns that fit an iPad: the dates are one "Progress" list, the reason sits under the date */}
            <th className={TH}>Firm</th><th className={TH}>Registered</th><th className={TH}>Progress</th><th className={TH}>Existing agreement</th><th className={TH}>Stage</th><th className={TH}>Introduced by</th>
          </tr></thead>
          <tbody className="divide-y divide-white/5">
            {rows.length === 0 && <tr><td className={TD} colSpan={6}>No firms yet.</td></tr>}
            {rows.map((r) => (
              <Fragment key={r.company_id}>
                <tr className="cursor-pointer hover:bg-white/5" onClick={() => setOpen(open === r.company_id ? null : r.company_id)}>
                  <td className={TD}><div className="font-medium">{r.company}</div><div className="text-xs text-white/50">{where(r)}</div></td>
                  <td className={TD}><div>{day(r.registered_at)}</div>{r.registered_reason && <div className="text-xs text-white/50" title={r.registered_reason} style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", maxWidth: 220 }}>{r.registered_reason}</div>}</td>
                  <td className={TD}><div className="text-xs" style={{ lineHeight: 1.5 }}>
                    {[["Emailed", r.first_emailed], ["Clicked", r.first_clicked], ["Replied", r.first_replied], ["Call", r.first_call]].filter(([, d]) => d).map(([k, d]) => <div key={String(k)}>{k} {day(d as string)}</div>)}
                    {r.intake_sent ? <div>Intake sent {day(r.intake_sent)}</div> : r.intake_opened ? <div>Intake opened {day(r.intake_opened)}</div> : null}
                    {!r.first_emailed && !r.first_clicked && !r.first_replied && !r.first_call && !r.intake_sent && !r.intake_opened ? "—" : null}
                  </div></td>
                  <td className={TD}>{r.existing_agreement === null ? "—" : r.existing_agreement ? `Yes${r.existing_agreement_with ? ` (${r.existing_agreement_with})` : ""}` : "No"}</td>
                  <td className={TD}>{r.stage}</td>
                  <td className={TD}>{r.rep_name ?? "Boreal Risk Management"}</td>
                </tr>
                {open === r.company_id && (
                  <tr><td colSpan={6} className="bg-white/5 px-3 py-3">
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
              Everyone a field rep added on their page or through their QR code. A bank or lender the rep met goes on the register in the rep&apos;s name;
              brokers are listed here but stay off the register for now.
              {shownReps.length > 0 && ` ${shownReps.length} contacts, ${credited} on the register in the rep's name.`}
            </p>
          </div>
          {repNames.length > 1 && (
            <select value={repFilter} onChange={(e) => setRepFilter(e.target.value)} aria-label="Rep"
              className="rounded-md border border-white/20 bg-black/30 px-2 py-1.5 text-sm text-white">
              <option value="">All reps</option>
              {repNames.map((n) => <option key={n} value={n}>{n}</option>)}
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
                  <td className={TD}>{x.stage}</td>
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
