import { useContext, useState } from "react";
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, apiGetEnvelope } from "@/api";
import SiloContext from "@/context/SiloContext";
import { AuthContext } from "@/auth/AuthContext";
import { getLinkedInAdsStatus, listStaffUsers } from "@/api/sharedShell";
import type { LinkedInStatus } from "@/components/marketing/LinkedInLeadSync";
import type { Flow } from "./tabs/FlowsTab";
import { SharedReview, AdReport, require204 } from "@/components/marketing/PgiShared";
import SalesList from "./SalesList";

const base = "/api/v1/bi/pgi-acquisition/v1";
const crm = "/api/v1/bi/crm/contacts";
const li = "/api/v1/bi/linkedin-connect";
const button = "rounded-md border border-white/25 px-3 py-2 hover:bg-white/10 disabled:opacity-50";
const card = "space-y-2 rounded-lg border border-white/15 bg-white/5 p-4 break-words";
type Nav = (target: "outreach" | "flows" | "linkedin" | "register") => void;
type Contact = {
  id: string;
  full_name: string;
  company_id: string | null;
  company_name: string | null;
  email: string | null;
  tags: string[] | null;
  marketing_block: string | null;
  marketing_contact: boolean;
  outreach_status: string;
  outreach_owner_id: string | null;
};
type Decision = { contact_id: string; path: string; reason: string; evaluated_at: string };
type Job = {
  id: string;
  contact_id: string;
  channel: string;
  owner_id: string | null;
  state: string;
  attempts: number;
  error: string | null;
  updated_at: string;
  payload: { flow?: string; kind?: string };
};
type Sequence = {
  id: string;
  name: string;
  status: string;
  enrolled: number;
  active: number;
  replied: number;
  finished: number;
  invites_sent: number;
  messages_sent: number;
  team: { name: string }[];
};
type Event = {
  id: string;
  occurred_at: string;
  source?: string;
  account?: string;
  kind?: string;
  event_type?: string;
  outcome?: string;
  actor_name?: string;
  body?: string;
  channel?: string;
  reason?: string;
  qualifying?: boolean;
  verified?: boolean;
  rep_id?: string;
  campaign?: string;
  sequence_name?: string;
  starts_at?: string;
  ends_at?: string;
  minutes?: string;
  meeting?: string;
};
const stamp = (value?: string) => (value ? new Date(value).toLocaleString() : "Unavailable");
const human = (value: string) => value.replaceAll("_", " ");
const link = (id: string) => "/silo/bi/crm/contacts/" + encodeURIComponent(id);
const options = { gcTime: 0, retry: false, refetchOnWindowFocus: false } as const;
function useRead<T>(key: string, read: () => Promise<T>) {
  const user = useContext(AuthContext)?.user;
  return useQuery({ ...options, queryKey: ["bi", "acquisition", user?.id, key], queryFn: read });
}
function ReadState({ query }: { query: { isError: boolean; isPending: boolean; refetch: () => unknown } }) {
  if (query.isError)
    return (
      <p role="alert">
        Data unavailable. Check access or service configuration.{" "}
        <button className={button} onClick={() => query.refetch()}>
          Retry
        </button>
      </p>
    );
  return query.isPending ? <p role="status">Loading…</p> : null;
}
export function routeLabel(c: Pick<Contact, "marketing_block" | "marketing_contact" | "email">, d?: Decision) {
  if (c.marketing_block || c.marketing_contact === false)
    return "Marketing blocked · " + human(c.marketing_block || "review CRM");
  if (!d) return "Routing unknown · review CRM";
  if (d.path === "email" && !c.email) return "Missing email · reassess route";
  return (
    (d.path === "linkedin" ? "Manual LinkedIn" : d.path === "none" ? "No route" : human(d.path)) +
    " · " +
    human(d.reason)
  );
}
const engagement = "/api/v1/bi/engagement";
type Outreach = {
  contact_id: string;
  full_name?: string;
  flow_name?: string;
  stage: string;
  owner_user_id?: string;
  owner_name?: string;
  meeting_at?: string;
  booked_at?: string;
  lost_at?: string;
  lost_reason?: string;
  follow_up_due_at?: string;
  follow_up_reason?: string;
  reply_snippet?: string;
  responded_at?: string;
  events: { at: string; kind: string; actor_name?: string; detail?: { note?: string; mailbox?: string } }[];
};
function FollowUp({ contact }: { contact: Outreach }) {
  const user = useContext(AuthContext)?.user;
  const client = useQueryClient();
  const [note, setNote] = useState("");
  const update = useMutation({
    retry: false,
    mutationFn: async (stop: boolean) => {
      const body = stop ? { action: "lost", reason: "unsubscribe" } : { action: "followed_up", note: note.trim() };
      const result = await api.post<{ ok: boolean }>(
        engagement + "/contacts/" + contact.contact_id + "/action",
        body,
      );
      if (result?.ok !== true) throw Error();
      return stop ? "Outreach stopped in PGI." : "Follow-up logged. No message sent by the portal.";
    },
    onSuccess: () => {
      setNote("");
      void client.invalidateQueries({ queryKey: ["bi", "acquisition", user?.id] });
    },
  });
  return (
    <section className="space-y-2">
      <p>
        Campaign · {contact.flow_name || "No flow reported"} · {human(contact.stage)} ·{" "}
        {contact.owner_name || contact.owner_user_id || "Unassigned"}
      </p>
      {contact.meeting_at && <p>Meeting · {stamp(contact.meeting_at)}</p>}
      {contact.reply_snippet && <blockquote>{contact.reply_snippet}</blockquote>}
      {contact.responded_at && <p>Staff response · {stamp(contact.responded_at)}</p>}
      {contact.lost_at ? (
        <p>Stopped · {contact.lost_reason}</p>
      ) : contact.owner_user_id === user?.id && user?.id ? (
        <div className="space-y-2">
          <label>
            Completed human follow-up (internal note)
            <textarea
              className="w-full bg-black/30 p-2"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button className={button} disabled={!note.trim() || update.isPending} onClick={() => update.mutate(false)}>
            Log completed follow-up
          </button>
          <button
            className={button}
            disabled={update.isPending}
            onClick={() => {
              if (window.confirm("Stop PGI outreach for this contact after an unsubscribe request?"))
                update.mutate(true);
            }}
          >
            Stop PGI outreach
          </button>
        </div>
      ) : (
        <p>Follow-up is reserved for the assigned owner.</p>
      )}
      <p role="status">{update.isError ? "Update unconfirmed. Review the contact before retrying." : update.data}</p>
    </section>
  );
}

export function History({ id }: { id: string }) {
  const path = "/contacts/" + encodeURIComponent(id);
  const outreach = useRead(engagement + path, async () => {
    try {
      return (await api.get<{ contact: Outreach }>(engagement + path, { cache: "no-store" })).contact ?? null;
    } catch (error) {
      if ((error as { status?: number }).status === 404) return null;
      throw error;
    }
  });
  const events = useRead(path, async () => {
    const [evidence, bookings, activity, engagement] = await Promise.all([
      api.get<Event[]>(base + path + "/evidence", { cache: "no-store" }),
      api.get<Event[]>(base + path + "/bookings", { cache: "no-store" }),
      api.get<{ events: Event[] }>(crm + "/" + id + "/timeline", { cache: "no-store" }),
      api.get<{ events: Event[] }>(crm + "/" + id + "/engagement", { cache: "no-store" }),
    ]);
    return [
      ...evidence.map((e) => ({ e, type: "Evidence" })),
      ...bookings.map((e) => ({ e, type: "Booking" })),
      ...[...activity.events, ...engagement.events].map((e) => ({ e, type: "CRM" })),
    ];
  });
  const timeline = [
    ...(events.data ?? []),
    ...(outreach.data?.events ?? []).map((row, index) => ({
      type: "Outreach",
      e: {
        id: String(index),
        occurred_at: row.at,
        kind: row.kind,
        actor_name: row.actor_name,
        body: row.detail?.note,
        account: row.detail?.mailbox,
      } as Event,
    })),
  ].sort((a, b) => Date.parse(b.e.occurred_at) - Date.parse(a.e.occurred_at));
  return (
    <section className={card}>
      <h3>Engagement & bookings</h3>
      <p>
        Notices are partial signals. Verify replies in the assigned mailbox or LinkedIn account. Only staff may
        respond.
      </p>
      <ReadState query={outreach} />
      {outreach.data && <FollowUp key={id} contact={outreach.data} />}
      <ReadState query={events} />
      {events.data && !outreach.isPending && !outreach.isError && timeline.length === 0 && <p>No recorded events.</p>}
      <ol className="max-h-96 overflow-auto">
        {timeline.map(({ e, type }) => (
          <li key={type + e.id} className="py-2 border-t border-white/10">
            <strong>
              {type} · {[e.kind, e.event_type, e.outcome].filter(Boolean).join(" / ")}
            </strong>{" "}
            · {stamp(e.occurred_at)}
            <div>
              {[
                e.channel,
                e.source,
                e.account,
                e.actor_name,
                e.sequence_name,
                e.campaign,
                e.rep_id && "Rep " + e.rep_id,
                e.reason,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
            {type === "Booking" && (
              <p>
                {e.meeting} · {stamp(e.starts_at)}{" "}
                {e.ends_at ? " – " + stamp(e.ends_at) : e.minutes && e.minutes + " min"}
              </p>
            )}
            {type === "Evidence" && (
              <p>
                {e.verified && e.qualifying && !/accept|notice/i.test(e.kind || "")
                  ? "Verified qualifying evidence"
                  : "CRM only"}
              </p>
            )}
            {(type === "CRM" || type === "Outreach") && e.body && <p>{e.body}</p>}
          </li>
        ))}
      </ol>
      <a className="underline" href={link(id)}>
        Open CRM record for human follow-up
      </a>
    </section>
  );
}
function Coverage({ jobs }: { jobs?: Job[] }) {
  const user = useContext(AuthContext)?.user;
  const [source, setSource] = useState("");
  const [marketing, setMarketing] = useState("");
  const [q, setQ] = useState(""),
    [reach, setReach] = useState(""),
    [page, setPage] = useState(1),
    [selected, select] = useState("");
  const params = new URLSearchParams({
    q,
    reach,
    tags: source,
    marketing,
    page: String(page),
    pageSize: "25",
    sort: "name:asc",
  });
  const contacts = useRead(params.toString(), () =>
    apiGetEnvelope<{ data: Contact[]; total: number }>(crm + "?" + params, { cache: "no-store" }),
  );
  const owners = useRead("staff", listStaffUsers);
  const routes = useInfiniteQuery({
    ...options,
    queryKey: ["bi", "acquisition", user?.id, "routes"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.get<Decision[]>(base + "/routes?offset=" + pageParam, { cache: "no-store" }),
    getNextPageParam: (last, pages) => (last.length === 500 ? pages.length * 500 : undefined),
  });
  const decisions = new Map(routes.data?.pages.flat().map((d) => [d.contact_id, d]));
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          aria-label="Search CRM"
          className="bg-black/30 rounded p-2 max-w-full"
          placeholder="Search CRM"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Email coverage"
          className="bg-brand-bg p-2"
          value={reach}
          onChange={(e) => {
            setReach(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All contacts</option>
          <option value="no_email">No email</option>
          <option value="email">Has email</option>
        </select>
        <select
          aria-label="Source tag"
          className="bg-brand-bg p-2"
          value={source}
          onChange={(e) => {
            setSource(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All source tags</option>
          <option value="sales_navigator">Sales Navigator</option>
          <option value="linkedin_connection">LinkedIn connections</option>
          <option value="rep_managed">Rep managed</option>
        </select>
        <select
          aria-label="Marketing status"
          className="bg-brand-bg p-2"
          value={marketing}
          onChange={(e) => {
            setMarketing(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All marketing statuses</option>
          <option value="no">Non-marketing</option>
          <option value="yes">Marketing contact</option>
        </select>
        <a className="underline" href="/silo/bi/crm?tab=duplicates">
          Review duplicates
        </a>
        <a className="underline" href="/silo/bi/crm">
          Create or import contacts
        </a>
      </div>
      <p>
        Last server assessment only. A route does not authorize a send. {decisions.size} decisions loaded.{" "}
        {routes.hasNextPage && (
          <button className={button} disabled={routes.isFetching} onClick={() => routes.fetchNextPage()}>
            Load next 500 decisions
          </button>
        )}
      </p>
      <ReadState query={routes} />
      <ReadState query={contacts} />
      {contacts.data && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <button className={button} disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            Page {page} · {contacts.data.total} matches
            <button className={button} disabled={page * 25 >= contacts.data.total} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
          {contacts.data.data.map((c) => {
            const d = decisions.get(c.id),
              owner = owners.data?.find((x) => x.id === c.outreach_owner_id);
            const tags = c.tags || [];
            return (
              <article key={c.id} className={card}>
                <div className="grid gap-3 md:grid-cols-3">
                  <div>
                    <a className="font-semibold underline" href={link(c.id)}>
                      {c.full_name || c.email || c.id}
                    </a>
                    <p>
                      {c.company_id ? c.company_name : "Firm unresolved · " + (c.company_name || "review required")}
                    </p>
                    <p>CRM · {tags.join(", ") || "source unreported"}</p>
                  </div>
                  <div>
                    {c.email || "No email"}{" "}
                    {c.email &&
                      (d?.reason === "verified_business" ? "· verified at assessment" : "· verification unknown")}
                    <p>
                      {tags.includes("linkedin_connection") ? "Imported LinkedIn connection" : "Connection unknown"}
                    </p>
                    <p>
                      Owner ·{" "}
                      {owner ? [owner.first_name, owner.last_name].join(" ") : c.outreach_owner_id || "Unassigned"}
                    </p>
                  </div>
                  <div>
                    <strong>{routeLabel(c, d)}</strong>
                    <p>{d && stamp(d.evaluated_at)}</p>
                    <p>
                      {c.outreach_status}{" "}
                      {jobs
                        ?.filter((j) => j.contact_id === c.id)
                        .map((j) => (
                          <span key={j.id}>
                            {" "}
                            · {j.channel} {j.state} {j.payload.flow}
                          </span>
                        ))}
                    </p>
                    <button
                      className={button}
                      aria-expanded={selected === c.id}
                      onClick={() => select(selected === c.id ? "" : c.id)}
                    >
                      History & bookings
                    </button>
                  </div>
                </div>
                {selected === c.id && <History id={c.id} />}
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}
function Inbox() {
  const [filter, setFilter] = useState("replied");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState("");
  const url = engagement + "/board?stage=" + filter + "&offset=" + offset;
  const board = useRead(url, () =>
    api.get<{ stages: { count: number; cards: Outreach[] }[] }>(url, { cache: "no-store" }),
  );
  const stage = board.data?.stages[0];
  return (
    <section className="space-y-3">
      <label>
        Outreach stage{" "}
        <select
          className="bg-brand-bg p-2"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setOffset(0);
            setSelected("");
          }}
        >
          <option value="replied">Replies</option>
          <option value="responded">Staff responses</option>
          <option value="follow_up">Follow-up due</option>
          <option value="initial_call">Booked or held meetings</option>
          <option value="demo">Demos</option>
          <option value="signed_up">Signed up</option>
          <option value="lost">Stopped</option>
        </select>
      </label>
      <ReadState query={board} />
      {stage && (
        <>
          <p>
            {stage.count} contacts · {offset / 100 + 1} of {Math.max(1, Math.ceil(stage.count / 100))} pages
          </p>
          <button className={button} disabled={!offset} onClick={() => setOffset(offset - 100)}>
            Previous
          </button>
          <button className={button} disabled={offset + 100 >= stage.count} onClick={() => setOffset(offset + 100)}>
            Next
          </button>
          {stage.cards.map((c) => (
            <article key={c.contact_id} className={card}>
              <button
                className="underline"
                aria-expanded={selected === c.contact_id}
                onClick={() => setSelected(selected === c.contact_id ? "" : c.contact_id)}
              >
                {c.full_name || c.contact_id}
              </button>
              <p>
                {c.flow_name} · {c.owner_name || c.owner_user_id || "Unassigned"}{" "}
                {c.meeting_at && "· Meeting " + stamp(c.meeting_at)}{" "}
                {c.follow_up_due_at && "· Follow-up " + stamp(c.follow_up_due_at)}
              </p>
              {selected === c.contact_id && <History id={c.contact_id} />}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
function Progress({ navigate, admin }: { navigate: Nav; admin: boolean }) {
  const [drafts, setDrafts] = useState(false);
  const flows = useRead("flows", () => api.get<{ flows: Flow[] }>("/api/v1/bi/flows"));
  const sequences = useRead("sequences", () => api.get<Sequence[]>(li + "/sequences"));
  const preview = useMutation({
    mutationFn: () => api.post<{ contact: string; path: string; reason: string }[]>(base + "/preview", {}),
    retry: false,
  });
  return (
    <section className="space-y-3">
      <p>
        Review drafts with the campaign owner. Approval requires a server allowlist entry for the exact template or
        graph. Reapprove edits.
      </p>
      <label className="block">
        <input type="checkbox" checked={drafts} onChange={(e) => setDrafts(e.target.checked)} /> Drafts for approval
        review only
      </label>
      <button className={button} disabled>
        Approve · server configuration only
      </button>{" "}
      <button className={button} disabled>
        Global pause · server configuration only
      </button>{" "}
      <button className={button} disabled={!admin || preview.isPending} onClick={() => preview.mutate()}>
        Admin dry run
      </button>
      {preview.isError && <p role="alert">Preview unavailable</p>}
      {preview.data && (
        <div className={card}>
          Sample · {preview.data.length} decisions, no delivery
          {preview.data.map((d) => (
            <p key={d.contact}>
              <a className="underline" href={link(d.contact)}>
                {d.contact}
              </a>{" "}
              · {d.path} · {human(d.reason)}
            </p>
          ))}
        </div>
      )}
      <ReadState query={flows} />
      <ReadState query={sequences} />
      <div className="grid gap-3 md:grid-cols-2">
        {flows.data?.flows
          .filter((f) => !drafts || f.status === "draft")
          .map((f) => (
            <article className={card} key={f.id}>
              <strong>
                {f.name} · {f.status}
              </strong>
              <p>
                Email · {f.owner_name} · {f.people} people
              </p>
              <p>
                {f.waiting} waiting · {f.emailed} emailed · {f.clicked} clicked · {f.stopped} stopped
              </p>
              <button className={button} onClick={() => navigate("flows")}>
                Review or pause flows
              </button>
            </article>
          ))}
        {sequences.data
          ?.filter((s) => !drafts || s.status === "draft")
          .map((s) => (
            <article className={card} key={s.id}>
              <strong>
                {s.name} · {s.status}
              </strong>
              <p>
                {s.team.map((t) => t.name).join(", ")} · {s.enrolled} enrolled · {s.active} active · {s.finished}{" "}
                finished
              </p>
              <p>
                Manually recorded · {s.invites_sent} invites · {s.messages_sent} messages · {s.replied} replies
              </p>
              <button className={button} onClick={() => navigate("linkedin")}>
                Review or pause sequences
              </button>
            </article>
          ))}
      </div>
    </section>
  );
}
function WorkItem({ job, userId, closed }: { job: Job; userId: string; closed: () => void }) {
  const client = useQueryClient();
  const [claimed, setClaimed] = useState(false);
  const [history, show] = useState(false);
  const action = useMutation({
    retry: false,
    mutationFn: async () => {
      await require204(base + "/queue/" + job.id + (claimed ? "/complete" : "/claim"), {});
      return claimed ? "closed" : "claimed";
    },
    onSuccess: (state) => {
      setClaimed(true);
      if (state === "closed") {
        closed();
        client.setQueryData<Job[]>(["bi", "acquisition", userId, "queue"], (jobs) =>
          jobs?.filter((j) => j.id !== job.id),
        );
      }
    },
  });

  return (
    <article className={card}>
      <p>
        <strong>
          {job.channel} · {job.state}
        </strong>{" "}
        · {job.attempts} attempts · {stamp(job.updated_at)}
      </p>
      <p>
        {job.payload.kind} {job.payload.flow} {job.error} · Owner {job.owner_id || "unassigned"}
      </p>
      <button className={button} onClick={() => show(!history)}>
        Inspect {job.contact_id}
      </button>
      {job.state === "uncertain" && <p role="alert">Reconcile with provider before further action. Do not resend.</p>}
      {job.state === "manual" && (
        <button
          className={button}
          disabled={action.isPending || (!!job.owner_id && userId !== job.owner_id)}
          onClick={() => action.mutate()}
        >
          {claimed ? "Close reviewed work without recording a send" : "Claim work"}
        </button>
      )}
      {action.isError && (
        <p role="alert">Action not confirmed. Check ownership, consent and current state before retrying.</p>
      )}
      {action.data === "claimed" && (
        <p>
          Claim confirmed. Use the assigned account and existing manual queue. Verify any uncertain delivery first.
        </p>
      )}
      {history && <History id={job.contact_id} />}
    </article>
  );
}
function Dashboard({ id, role, navigate }: { id: string; role: string; navigate: Nav }) {
  const [notice, setNotice] = useState("");
  const [view, setView] = useState("Prospects");
  const [jobState, setJobState] = useState("");
  const client = useQueryClient();
  const jobs = useRead("queue", () => api.get<Job[]>(base + "/queue", { cache: "no-store" }));
  const capabilities = useRead("capabilities", () => api.get<{ advertising: string }>(base + "/capabilities"));
  const admin = role === "Admin" || role === "Owner";
  const ads = role === "Admin" || role === "Marketing";
  return (
    <div className="space-y-4 text-sm text-white/90">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="text-xl font-semibold">PGI acquisition</h2>
        <button className={button} onClick={() => client.invalidateQueries({ queryKey: ["bi", "acquisition", id] })}>
          Refresh
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          "Prospects",
          "Inbox & meetings",
          "Campaigns",
          "Review",
          "Sales Navigator",
          ...(ads ? ["Advertising"] : []),
        ].map((name) => (
          <button
            key={name}
            aria-pressed={view === name}
            className={button + (view === name ? " bg-emerald-800" : "")}
            onClick={() => setView(name)}
          >
            {name}
            {name === "Review" && jobs.data ? " · " + jobs.data.length + " jobs" : ""}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        <a className="underline" href="/silo/bi/reps">
          Partners & rep ownership
        </a>
        {(["outreach", "flows", "linkedin", "register"] as const).map((t) => (
          <button className="underline" key={t} onClick={() => navigate(t)}>
            {
              {
                outreach: "Human follow-up",
                flows: "Email flows",
                linkedin: "LinkedIn queue & connection import",
                register: "PGI register",
              }[t]
            }
          </button>
        ))}
      </div>
      <ReadState query={capabilities} />
      <ReadState query={jobs} />
      <p>
        Personal LinkedIn automation and inbox sync unavailable. Notification evidence only. Enrichment, cost
        reporting and individual ad submission unavailable.
      </p>
      {view === "Prospects" && <Coverage jobs={jobs.data} />}
      {view === "Inbox & meetings" && <Inbox />}
      {view === "Campaigns" && <Progress admin={admin} navigate={navigate} />}
      {view === "Review" && (
        <>
          <p role="status">{notice}</p>
          <p>Up to 500 open jobs. Failed jobs require server review before retry.</p>
          <label>
            Job status{" "}
            <select className="bg-brand-bg p-2" value={jobState} onChange={(e) => setJobState(e.target.value)}>
              <option value="">All open</option>
              {["manual", "pending", "claimed", "dead", "uncertain"].map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </select>
          </label>
          {jobs.data
            ?.filter((j) => !jobState || j.state === jobState)
            .map((j) => (
              <WorkItem
                key={j.id}
                job={j}
                userId={id}
                closed={() => setNotice("Review closed. No delivery recorded.")}
              />
            ))}
          <SharedReview admin={admin} producer={ads} userId={id} />
        </>
      )}
      {view === "Sales Navigator" && <SalesList />}
      {view === "Advertising" &&
        ads &&
        (capabilities.data?.advertising === "bf_staff_only" ? <Advertising /> : <p>Advertising unavailable.</p>)}
    </div>
  );
}
function Advertising() {
  const status = useRead("ads", () => getLinkedInAdsStatus<LinkedInStatus>());
  return (
    <>
      <ReadState query={status} />
      {status.data && <AdReport status={status.data} />}
    </>
  );
}
export default function Acquisition({ navigate }: { navigate: Nav }) {
  const user = useContext(AuthContext)?.user;
  const silo = useContext(SiloContext)?.silo;
  if (
    silo !== "bi" ||
    !user?.id ||
    user.id === "unknown" ||
    !["Admin", "Owner", "Marketing", "Staff", "Ops"].includes(user.role)
  )
    return <p role="alert">Requires BI staff access.</p>;
  return <Dashboard key={user.id + user.role} id={user.id} role={user.role} navigate={navigate} />;
}
