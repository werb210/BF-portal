// BF_PORTAL_BI_MARKETING_EVENTS_v1 (Todd 2026-12-07) - Insurance > Marketing > Events: the events Tony works.
// Plan each one with its checklist, add the people met there (a lender or bank person puts the firm on the PGI
// register), and tick each follow-up off. Backend: BI-Server /api/v1/bi/marketing-events.
import { useEffect, useState } from "react";
import { api } from "@/api";
import EventLinkedIn from "./EventLinkedIn"; // BF_PORTAL_BI_EVENTS_LINKEDIN_v1

type EventRow = { id: string; name: string; kind: string; status: string; starts_on: string | null; ends_on: string | null; city: string | null;
  region: string | null; country: string | null; venue: string | null; website: string | null; owner_name: string | null; rep_name?: string | null;
  budget_cents: number | null; spent_cents: number | null; goal: string | null; notes: string | null;
  linkedin_event_id?: string | null; linkedin_event_url?: string | null;
  tasks_total?: number; tasks_done?: number; contacts_total?: number; follow_ups_open?: number; follow_ups_due?: number };
type Task = { id: string; title: string; due_on: string | null; done_at: string | null; done_by: string | null };
type Person = { id: string; contact_id: string; audience: string; met_at: string; notes: string | null; follow_up_on: string | null;
  followed_up_at: string | null; followed_up_by: string | null; follow_up_note: string | null; full_name: string | null; email: string | null;
  phone: string | null; title: string | null; company: string | null; on_register: boolean };
type Detail = { event: EventRow; tasks: Task[]; people: Person[] };

const KINDS: Record<string, string> = { trade_show: "Trade show", conference: "Conference", lunch: "Lunch", webinar: "Webinar", meetup: "Meetup", other: "Other" };
const STATUSES: Record<string, string> = { planning: "Planning", confirmed: "Confirmed", done: "Done", cancelled: "Cancelled" };
const AUDIENCES: Record<string, string> = { lender: "Lender", bank: "Bank", broker: "Broker", other: "Other" };
const BASE = "/api/v1/bi/marketing-events";
const TH = "px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-white/50";
const TD = "px-3 py-2 align-top text-sm text-white/90";
const BTN = "px-3 py-1.5 rounded-md text-sm font-medium bg-white/10 text-white hover:bg-white/20 disabled:opacity-50";
const INPUT = "rounded-md bg-white/5 border border-white/10 px-2 py-1.5 text-sm text-white placeholder:text-white/40";
const today = () => new Date().toISOString().slice(0, 10);
export const day = (v: string | null) => (v ? new Date(`${String(v).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }) : "—");
const dates = (e: EventRow) => (e.starts_on ? (e.ends_on && e.ends_on.slice(0, 10) !== e.starts_on.slice(0, 10) ? `${day(e.starts_on)} – ${day(e.ends_on)}` : day(e.starts_on)) : "No date");
const where = (e: EventRow) => [e.venue, e.city, e.region, e.country].filter(Boolean).join(", ");
const money = (c: number | null) => (c == null ? "" : `$${(c / 100).toLocaleString("en-CA", { maximumFractionDigits: 0 })}`);
const errText = (e: unknown, fallback: string) => {
  const b = (e as any)?.body ?? (e as any)?.data;
  const first = b?.errors ? Object.values(b.errors)[0] : null;
  return String(first || b?.message || (e as Error)?.message || fallback);
};

export default function EventsTab() {
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", kind: "trade_show", starts_on: "", ends_on: "", city: "", region: "", country: "US" });

  const load = async () => {
    try {
      const r: any = await api<any>(BASE);
      setEvents(Array.isArray(r?.events) ? r.events : []);
    } catch (e) { setError(errText(e, "Could not load events.")); setEvents([]); }
  };
  useEffect(() => { void load(); }, []);

  const create = async () => {
    setError(null);
    try {
      const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v !== ""));
      const r: any = await api<any>(BASE, { method: "POST", body: JSON.stringify(body) });
      setAdding(false);
      setForm({ name: "", kind: "trade_show", starts_on: "", ends_on: "", city: "", region: "", country: "US" });
      await load();
      if (r?.event?.id) setOpenId(r.event.id);
    } catch (e) { setError(errText(e, "Could not add the event.")); }
  };

  if (openId) return <EventDetail id={openId} onBack={() => { setOpenId(null); void load(); }} />;

  const dueTotal = (events ?? []).reduce((n, e) => n + (e.follow_ups_due ?? 0), 0);
  return <div className="space-y-4" data-testid="bi-events">
    <div className="flex items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-white">Events</h2>
        <p className="text-sm text-white/60">Plan each event, add everyone you met, and follow each one up. Lenders and banks met at an event go on the PGI register.</p>
      </div>
      <button type="button" className={BTN} data-testid="bi-events-add" onClick={() => setAdding((v) => !v)}>{adding ? "Cancel" : "Add event"}</button>
    </div>
    {dueTotal > 0 ? <p role="status" className="rounded-md bg-amber-500/15 px-3 py-2 text-sm text-amber-200" data-testid="bi-events-due">{dueTotal} follow-up{dueTotal === 1 ? "" : "s"} due now.</p> : null}
    {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
    {adding ? <div className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-4" data-testid="bi-events-form">
      <input className={INPUT + " sm:col-span-2"} placeholder="Event name" aria-label="Event name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <select className={INPUT} aria-label="Kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
        {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <span />
      <label className="text-xs text-white/60">Starts<input type="date" className={INPUT + " block w-full"} aria-label="Starts" value={form.starts_on} onChange={(e) => setForm({ ...form, starts_on: e.target.value })} /></label>
      <label className="text-xs text-white/60">Ends<input type="date" className={INPUT + " block w-full"} aria-label="Ends" value={form.ends_on} onChange={(e) => setForm({ ...form, ends_on: e.target.value })} /></label>
      <input className={INPUT} placeholder="City" aria-label="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
      <input className={INPUT} placeholder="State / province" aria-label="State" value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} />
      <div className="sm:col-span-4"><button type="button" className={BTN} data-testid="bi-events-save" disabled={!form.name.trim()} onClick={() => void create()}>Save event</button>
        <span className="ml-3 text-xs text-white/50">A starting checklist is added, dated from the event.</span></div>
    </div> : null}
    {events === null ? <p className="text-sm text-white/60">Loading…</p> : events.length === 0 ? <p className="text-sm text-white/60">No events yet. Add the next one Tony is working.</p> :
      <div className="overflow-x-auto rounded-lg border border-white/10">
        <table className="min-w-full">
          <thead><tr><th className={TH}>Event</th><th className={TH}>When</th><th className={TH}>Where</th><th className={TH}>Status</th><th className={TH}>Checklist</th><th className={TH}>People met</th><th className={TH}>Follow-ups</th></tr></thead>
          <tbody>{events.map((e) => <tr key={e.id} className="border-t border-white/5 hover:bg-white/5 cursor-pointer" onClick={() => setOpenId(e.id)} data-testid="bi-event-row">
            <td className={TD}><span className="font-medium">{e.name}</span><div className="text-xs text-white/50">{KINDS[e.kind] ?? e.kind}</div></td>
            <td className={TD}>{dates(e)}</td>
            <td className={TD}>{where(e) || "—"}</td>
            <td className={TD}>{STATUSES[e.status] ?? e.status}</td>
            <td className={TD}>{e.tasks_done ?? 0} of {e.tasks_total ?? 0}</td>
            <td className={TD}>{e.contacts_total ?? 0}</td>
            <td className={TD}>{(e.follow_ups_due ?? 0) > 0 ? <span className="text-amber-200">{e.follow_ups_due} due</span> : `${e.follow_ups_open ?? 0} open`}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </div>;
}

function EventDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [task, setTask] = useState({ title: "", due_on: "" });
  const [person, setPerson] = useState({ full_name: "", email: "", phone: "", title: "", company: "", audience: "lender", notes: "" });

  const run = async (path: string, method: string, body?: unknown) => {
    setError(null);
    try {
      const r: any = await api<any>(`${BASE}/${id}${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (r?.event) setD({ event: r.event, tasks: r.tasks ?? [], people: r.people ?? [] });
      return r;
    } catch (e) { setError(errText(e, "That did not save.")); return null; }
  };
  useEffect(() => { void run("", "GET"); }, [id]);

  if (!d) return <div className="space-y-3"><button type="button" className={BTN} onClick={onBack}>← All events</button>{error ? <p role="alert" className="text-sm text-red-300">{error}</p> : <p className="text-sm text-white/60">Loading…</p>}</div>;
  const e = d.event;
  const addPerson = async () => {
    const r = await run("/people", "POST", Object.fromEntries(Object.entries(person).filter(([, v]) => v !== "")));
    if (r) {
      setPerson({ full_name: "", email: "", phone: "", title: "", company: "", audience: person.audience, notes: "" });
      setNotice(r.registered > 0 ? "Added. Their firm is now on the PGI register." : "Added.");
    }
  };

  return <div className="space-y-6" data-testid="bi-event-detail">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={BTN} onClick={onBack}>← All events</button>
      <h2 className="text-lg font-semibold text-white">{e.name}</h2>
      <select className={INPUT} aria-label="Status" value={e.status} onChange={(ev) => void run("", "PATCH", { status: ev.target.value })} data-testid="bi-event-status">
        {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </div>
    <p className="text-sm text-white/70">{KINDS[e.kind] ?? e.kind} · {dates(e)}{where(e) ? ` · ${where(e)}` : ""}{e.budget_cents != null ? ` · Budget ${money(e.budget_cents)}` : ""}{e.spent_cents != null ? `, spent ${money(e.spent_cents)}` : ""}</p>
    {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
    {notice ? <p role="status" className="text-sm text-emerald-300">{notice}</p> : null}
    <EventLinkedIn event={e} onPublished={(liId, url) => run("", "PATCH", { linkedin_event_id: liId, linkedin_event_url: url })} />

    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-white">Checklist</h3>
      <ul className="space-y-1">{d.tasks.map((t) => {
        const late = !t.done_at && t.due_on && t.due_on.slice(0, 10) < today();
        return <li key={t.id} className="flex items-center gap-2 text-sm text-white/90">
          <input type="checkbox" aria-label={t.title} checked={Boolean(t.done_at)} onChange={(ev) => void run(`/tasks/${t.id}`, "PATCH", { done: ev.target.checked })} />
          <span className={t.done_at ? "line-through text-white/40" : ""}>{t.title}</span>
          {t.due_on ? <span className={"text-xs " + (late ? "text-amber-300" : "text-white/40")}>{late ? "overdue " : "by "}{day(t.due_on)}</span> : null}
          <button type="button" className="ml-auto text-xs text-white/40 hover:text-white" aria-label={`Remove ${t.title}`} onClick={() => void run(`/tasks/${t.id}`, "DELETE")}>Remove</button>
        </li>;
      })}</ul>
      <div className="flex flex-wrap gap-2">
        <input className={INPUT + " flex-1 min-w-[12rem]"} placeholder="Add a task" aria-label="New task" value={task.title} onChange={(ev) => setTask({ ...task, title: ev.target.value })} />
        <input type="date" className={INPUT} aria-label="Task due" value={task.due_on} onChange={(ev) => setTask({ ...task, due_on: ev.target.value })} />
        <button type="button" className={BTN} disabled={!task.title.trim()} onClick={() => void run("/tasks", "POST", task).then((r) => { if (r) setTask({ title: "", due_on: "" }); })}>Add</button>
      </div>
    </section>

    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-white">People met ({d.people.length})</h3>
      <div className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-4" data-testid="bi-event-person-form">
        <input className={INPUT} placeholder="Name" aria-label="Name" value={person.full_name} onChange={(ev) => setPerson({ ...person, full_name: ev.target.value })} />
        <input className={INPUT} placeholder="Email" aria-label="Email" value={person.email} onChange={(ev) => setPerson({ ...person, email: ev.target.value })} />
        <input className={INPUT} placeholder="Phone" aria-label="Phone" value={person.phone} onChange={(ev) => setPerson({ ...person, phone: ev.target.value })} />
        <input className={INPUT} placeholder="Title" aria-label="Title" value={person.title} onChange={(ev) => setPerson({ ...person, title: ev.target.value })} />
        <input className={INPUT + " sm:col-span-2"} placeholder="Company" aria-label="Company" value={person.company} onChange={(ev) => setPerson({ ...person, company: ev.target.value })} />
        <select className={INPUT} aria-label="Type" value={person.audience} onChange={(ev) => setPerson({ ...person, audience: ev.target.value })}>
          {Object.entries(AUDIENCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button type="button" className={BTN} data-testid="bi-event-add-person" disabled={!person.full_name.trim() && !person.email.trim()} onClick={() => void addPerson()}>Add person</button>
        <input className={INPUT + " sm:col-span-4"} placeholder="What you talked about (optional)" aria-label="Notes" value={person.notes} onChange={(ev) => setPerson({ ...person, notes: ev.target.value })} />
      </div>
      {d.people.length ? <div className="overflow-x-auto rounded-lg border border-white/10">
        <table className="min-w-full">
          <thead><tr><th className={TH}>Person</th><th className={TH}>Company</th><th className={TH}>Type</th><th className={TH}>Notes</th><th className={TH}>Follow up</th><th className={TH}>PGI register</th></tr></thead>
          <tbody>{d.people.map((p) => {
            const due = !p.followed_up_at && p.follow_up_on && p.follow_up_on.slice(0, 10) <= today();
            return <tr key={p.id} className="border-t border-white/5" data-testid="bi-event-person">
              <td className={TD}><span className="font-medium">{p.full_name || p.email}</span><div className="text-xs text-white/50">{[p.title, p.email, p.phone].filter(Boolean).join(" · ")}</div></td>
              <td className={TD}>{p.company || "—"}</td>
              <td className={TD}>{AUDIENCES[p.audience] ?? p.audience}</td>
              <td className={TD}>{p.notes || "—"}</td>
              <td className={TD}>
                <label className="flex items-center gap-2">
                  <input type="checkbox" aria-label={`Followed up ${p.full_name ?? ""}`} checked={Boolean(p.followed_up_at)} onChange={(ev) => void run(`/people/${p.id}`, "PATCH", { followed_up: ev.target.checked })} />
                  {p.followed_up_at ? <span className="text-white/50">Done {day(p.followed_up_at)}</span> : <span className={due ? "text-amber-200" : "text-white/60"}>{due ? "Due " : "By "}{day(p.follow_up_on)}</span>}
                </label>
              </td>
              <td className={TD}>{p.on_register ? "On register" : p.audience === "broker" ? "Brokers stay off" : "—"}</td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <p className="text-sm text-white/60">No one added yet. Add each person as you meet them, or right after the event.</p>}
    </section>
  </div>;
}
