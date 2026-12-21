// BF_PORTAL_PGI_KB_v1 (Todd 2026-12-17) - Insurance > Marketing > Knowledge base: the questions US visitors ask on
// boreal.insure/questions. New questions go to PGI America by email every 20 minutes; its emailed answers wait here
// until Todd or Andrew approve them (publish, email the asker if they asked, send to the field rep), send them back with
// a note, or reject them. Published answers can be edited or hidden, and staff can add an answer directly.
import { useEffect, useMemo, useState } from "react";
import { api } from "@/api";

export type KbQuestion = {
  id: string; question: string; category: string; role: string | null; asker_name: string | null; asker_email: string | null; asker_firm: string | null;
  notify: boolean; contact_id: string | null; status: "new" | "sent" | "answered" | "approved" | "rejected"; draft_answer: string | null; answer: string | null;
  published: boolean; follow_up_note: string | null; created_at: string; answer_received_at: string | null; approved_by: string | null; approved_at: string | null;
  source: string; batch_code: string | null; batch_sent_at: string | null; raw_reply: string | null;
};
type Settings = { enabled: boolean; to_address: string | null; cc_address: string | null; reply_to: string | null; answers_to: string | null };

export const CATEGORY_LABEL: Record<string, string> = { claims: "Claims and payment", cost: "Cost and cancellation", sba: "SBA loans", underwriting: "Underwriting", lenders: "The lender's role", other: "Other" };
const ROLE: Record<string, string> = { lender: "Lender", bank: "Bank", broker: "Broker", business_owner: "Business owner", other: "Other" };
const when = (v: string | null) => (v ? new Date(v).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const BTN = "px-3 py-1.5 rounded-md text-sm font-medium bg-white/10 text-white hover:bg-white/20 disabled:opacity-50";
const GO = "px-3 py-1.5 rounded-md text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50";
const BOX = "w-full rounded bg-black/30 px-2 py-1.5 text-white";

function Asker({ q }: { q: KbQuestion }) {
  const who = [q.asker_name, q.asker_firm, q.asker_email].filter(Boolean).join(" · ");
  return (
    <p className="mt-1 text-xs text-white/50">
      {ROLE[q.role ?? "other"] ?? "Visitor"}{who ? ` · ${who}` : " · no contact details"}{q.notify ? " · wants an email when answered" : ""}
      {q.contact_id ? <> · <a className="underline" href={`/silo/bi/crm/contacts/${q.contact_id}`}>open contact</a></> : null}
      {" · asked "}{when(q.created_at)}
    </p>
  );
}

function ReviewCard({ q, onDone }: { q: KbQuestion; onDone: () => void }) {
  const [question, setQuestion] = useState(q.question);
  const [answer, setAnswer] = useState(q.draft_answer ?? "");
  const [category, setCategory] = useState(q.category);
  const [note, setNote] = useState("");
  const [showReply, setShowReply] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const act = async (path: string, body: unknown) => {
    setBusy(true); setErr(null);
    try { await api(`/api/v1/bi/kb/questions/${q.id}/${path}`, { method: "POST", body: JSON.stringify(body) }); onDone(); }
    catch (e) { setErr((e as Error)?.message || "That did not work. Try again."); }
    finally { setBusy(false); }
  };
  return (
    <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3" data-testid="kb-review-card">
      <label className="block text-xs text-white/50">Question (as it will be published)</label>
      <input aria-label="Question" className={BOX} value={question} onChange={(e) => setQuestion(e.target.value)} />
      <Asker q={q} />
      <label className="mt-3 block text-xs text-white/50">PGI America's answer, received {when(q.answer_received_at)} (edit before approving if needed)</label>
      <textarea aria-label="Answer" rows={5} className={BOX} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      {q.raw_reply ? (
        <button type="button" className="mt-1 text-xs text-white/60 underline" onClick={() => setShowReply((v) => !v)}>{showReply ? "Hide" : "Show"} the full email reply</button>
      ) : null}
      {showReply ? <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap rounded bg-black/30 p-2 text-xs text-white/70">{q.raw_reply}</pre> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select aria-label="Topic" className="rounded bg-black/30 px-2 py-1.5 text-white" value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button type="button" className={GO} disabled={busy || answer.trim().length < 2} onClick={() => void act("approve", { question, answer, category, publish: true })}>Approve and publish</button>
        <input aria-label="Note for PGI America" placeholder="What should PGI America add or change?" className="min-w-[16rem] flex-1 rounded bg-black/30 px-2 py-1.5 text-white" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className={BTN} disabled={busy || !note.trim()} onClick={() => void act("send-back", { note })}>Send back</button>
        <button type="button" className={BTN} disabled={busy} onClick={() => void act("reject", {})}>Reject</button>
      </div>
      {q.role === "business_owner" ? <p className="mt-2 text-xs text-white/50">Asked by a business owner: approving publishes the answer but does not email them (PGicover answers borrowers).</p> : null}
      {err && <p role="alert" className="mt-2 text-sm text-red-300">{err}</p>}
    </div>
  );
}

function PublishedRow({ q, onDone }: { q: KbQuestion; onDone: () => void }) {
  const [edit, setEdit] = useState(false);
  const [question, setQuestion] = useState(q.question);
  const [answer, setAnswer] = useState(q.answer ?? "");
  const [category, setCategory] = useState(q.category);
  const save = async (patch: Record<string, unknown>) => { await api(`/api/v1/bi/kb/questions/${q.id}`, { method: "PATCH", body: JSON.stringify(patch) }); setEdit(false); onDone(); };
  return (
    <div className="border-t border-white/10 py-2">
      {edit ? (
        <div className="grid gap-2">
          <input aria-label="Question" className={BOX} value={question} onChange={(e) => setQuestion(e.target.value)} />
          <textarea aria-label="Answer" rows={4} className={BOX} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <div className="flex gap-2">
            <select aria-label="Topic" className="rounded bg-black/30 px-2 py-1.5 text-white" value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button type="button" className={GO} onClick={() => void save({ question, answer, category })}>Save</button>
            <button type="button" className={BTN} onClick={() => setEdit(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-white">{q.question}{q.published ? "" : <span className="ml-2 rounded bg-white/10 px-1.5 text-xs text-white/60">hidden</span>}</p>
            {/* BF_PORTAL_UI_REVIEW_v1 - answers fold: question first, the answer on a click */}
            <details className="mt-1"><summary className="cursor-pointer text-xs text-white/60">Show answer</summary><p className="mt-1 whitespace-pre-line text-sm text-white/70">{q.answer}</p></details>
            <p className="mt-1 text-xs text-white/40">{CATEGORY_LABEL[q.category] ?? q.category} · approved {when(q.approved_at)}{q.approved_by ? ` by ${q.approved_by}` : ""}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className={BTN} onClick={() => setEdit(true)}>Edit</button>
            <button type="button" className={BTN} onClick={() => void save({ published: !q.published })}>{q.published ? "Hide" : "Publish"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsBox({ s, onSaved }: { s: Settings; onSaved: () => void }) {
  const [v, setV] = useState({ enabled: s.enabled, to_address: s.to_address ?? "", cc_address: s.cc_address ?? "", reply_to: s.reply_to ?? "", answers_to: s.answers_to ?? "" });
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    try { await api("/api/v1/bi/kb/settings", { method: "PUT", body: JSON.stringify(v) }); setMsg(v.enabled ? "Saved. New questions go out every 20 minutes." : "Saved. The questions email is off."); onSaved(); }
    catch (e) { setMsg((e as Error)?.message || "Could not save."); }
  };
  const field = (k: "to_address" | "cc_address" | "reply_to" | "answers_to", label: string) => (
    <label className="grid gap-1 text-xs text-white/60">{label}<input aria-label={label} className={BOX} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>
  );
  return (
    <div className="rounded-lg border border-white/10 p-3 text-sm text-white/80" data-testid="kb-settings">
      <p className="font-medium text-white">Questions email to PGI America</p>
      <p className="mt-1 text-white/60">Every 20 minutes, any new questions go to PGI America in one email, numbered Q1, Q2 … Replies to it come back here for review.</p>
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        {field("to_address", "Send questions to")}
        {field("cc_address", "Copy (comma-separated)")}
        {field("reply_to", "Replies go to (a mailbox connected to the portal)")}
        {field("answers_to", "Send approved answers to (field rep)")}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <label className="flex items-center gap-1"><input type="checkbox" checked={v.enabled} onChange={(e) => setV({ ...v, enabled: e.target.checked })} /> On</label>
        <button type="button" className={BTN} onClick={() => void save()}>Save</button>
      </div>
      {msg && <p role="status" className="mt-2">{msg}</p>}
    </div>
  );
}

function AddAnswer({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ question: "", answer: "", category: "other" });
  if (!open) return <button type="button" className={BTN} onClick={() => setOpen(true)}>Add a question and answer</button>;
  return (
    <div className="grid gap-2 rounded-lg border border-white/10 p-3">
      <input aria-label="New question" placeholder="Question" className={BOX} value={v.question} onChange={(e) => setV({ ...v, question: e.target.value })} />
      <textarea aria-label="New answer" placeholder="Answer (PGI America's wording)" rows={4} className={BOX} value={v.answer} onChange={(e) => setV({ ...v, answer: e.target.value })} />
      <div className="flex gap-2">
        <select aria-label="New topic" className="rounded bg-black/30 px-2 py-1.5 text-white" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}>
          {Object.entries(CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button type="button" className={GO} disabled={v.question.trim().length < 10 || v.answer.trim().length < 2}
          onClick={() => void api("/api/v1/bi/kb/questions", { method: "POST", body: JSON.stringify(v) }).then(() => { setOpen(false); setV({ question: "", answer: "", category: "other" }); onDone(); })}>Publish</button>
        <button type="button" className={BTN} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

export default function KnowledgeBaseTab() {
  const [rows, setRows] = useState<KbQuestion[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sendMsg, setSendMsg] = useState<string | null>(null);
  const load = async () => {
    try { const r: any = await api<any>("/api/v1/bi/kb/review"); setRows(r?.questions ?? []); setSettings(r?.settings ?? null); setErr(null); }
    catch (e) { setErr((e as Error)?.message || "Could not load the knowledge base."); setRows([]); }
  };
  useEffect(() => { void load(); }, []);
  const by = useMemo(() => {
    const all = rows ?? [];
    return { review: all.filter((q) => q.status === "answered"), waiting: all.filter((q) => q.status === "new" || q.status === "sent"),
      approved: all.filter((q) => q.status === "approved") };
  }, [rows]);
  const sendNow = async () => {
    try { const r: any = await api<any>("/api/v1/bi/kb/send-now", { method: "POST", body: "{}" }); setSendMsg(r?.sent ? `Sent ${r.sent} question${r.sent === 1 ? "" : "s"} to PGI America.` : "Nothing waiting to send (or the email is off)."); await load(); }
    catch (e) { setSendMsg((e as Error)?.message || "Could not send."); }
  };
  if (rows === null) return <p className="text-white/60">Loading…</p>;
  return (
    <div className="space-y-6" data-testid="kb-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-white/70">Questions from <a className="underline" href="https://www.boreal.insure/questions" target="_blank" rel="noreferrer">boreal.insure/questions</a>. Asker names are never published.</p>
        <AddAnswer onDone={() => void load()} />
      </div>
      {err && <p role="alert" className="text-sm text-red-300">{err}</p>}

      <section>
        <h3 className="mb-2 text-base font-semibold text-white">To review ({by.review.length})</h3>
        {by.review.length === 0 ? <p className="text-sm text-white/50">No answers waiting for review.</p> : (
          <div className="grid gap-3">{by.review.map((q) => <ReviewCard key={q.id} q={q} onDone={() => void load()} />)}</div>
        )}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <h3 className="text-base font-semibold text-white">Waiting for PGI America ({by.waiting.length})</h3>
          <button type="button" className={BTN} disabled={!by.waiting.some((q) => q.status === "new")} onClick={() => void sendNow()}>Send new questions now</button>
          {sendMsg && <span role="status" className="text-sm text-white/70">{sendMsg}</span>}
        </div>
        {by.waiting.length === 0 ? <p className="text-sm text-white/50">Nothing waiting.</p> : (
          <div className="grid gap-2">{by.waiting.map((q) => (
            <div key={q.id} className="rounded-lg border border-white/10 p-3" data-testid="kb-waiting">
              <p className="text-sm text-white">{q.question}</p>
              <Asker q={q} />
              <p className="mt-1 text-xs text-white/50">{q.status === "new" ? `Goes out in the next email${q.follow_up_note ? ` (sent back: ${q.follow_up_note})` : ""}` : `Emailed ${when(q.batch_sent_at)} · ref ${q.batch_code}`}</p>
            </div>
          ))}</div>
        )}
      </section>

      <section>
        <h3 className="mb-1 text-base font-semibold text-white">Published answers ({by.approved.length})</h3>
        {by.approved.map((q) => <PublishedRow key={q.id} q={q} onDone={() => void load()} />)}
      </section>

      {settings ? <SettingsBox s={settings} onSaved={() => void load()} /> : null}
    </div>
  );
}
