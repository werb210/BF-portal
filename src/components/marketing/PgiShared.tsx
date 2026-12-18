import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, rawApiFetch } from "@/api";
import type { LinkedInStatus } from "./LinkedInLeadSync";

const bf = "/api/pgi/v1";
const bi = "/api/v1/bi/pgi-acquisition/v1/bf";
const ads = "/api/linkedin-ads";
const btn = "border border-white/25 rounded px-3 py-2 disabled:opacity-50";
type Receipt = {
  id: string;
  kind: string;
  account: string;
  occurred_at: string;
  source: string;
  reason?: string;
  state?: string;
  evidence: Record<string, string>;
  resolution?: { email?: string };
};
type Decision = { id: string; action: "retry" | "resolve" | "dismiss"; email?: string };

export async function require204(path: string, body: unknown, method = "POST") {
  const response = await rawApiFetch(path, { method, body, redirect: "error", cache: "no-store" });
  if (response.status !== 204) throw Error("Unconfirmed");
}
function Receipts({ producer, userId }: { producer: boolean; userId: string }) {
  const path = (producer ? bf : bi) + "/review";
  const [emails, setEmails] = useState<Record<string, string>>({});
  const rows = useQuery({
    queryKey: ["bi", "acquisition", userId, path],
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const result = await api.get<Receipt[] | { events: Receipt[] }>(path, { cache: "no-store" });
      return Array.isArray(result) ? result : result.events;
    },
  });
  const action = useMutation({
    retry: false,
    mutationFn: async ({ id, ...payload }: Decision) => {
      const url = path + "/" + encodeURIComponent(id);
      if (producer) {
        await require204(url, payload);
        return "BF decision recorded";
      }
      const result = await api.post<{ state: string }>(url, payload);
      if (!["review", "applied", "dismissed"].includes(result.state)) throw Error();
      return "BI state · " + result.state;
    },
    onSuccess: () => {
      void rows.refetch();
    },
  });
  return (
    <section className="space-y-2">
      <h3 className="text-lg">{producer ? "BF identity & delivery review" : "BI matching & ownership review"}</h3>
      {rows.isError && <p role="alert">Review unavailable. Check permissions.</p>}
      {rows.isPending && <p>Loading…</p>}
      {rows.data?.length === 0 && <p>No unresolved events.</p>}
      {action.isError && <p role="alert">Decision unconfirmed. Refresh and check current state.</p>}
      <p role="status">{action.data}</p>
      {rows.data?.map((r) => (
        <article key={r.id} className="space-y-2 rounded border border-white/15 p-3 break-words">
          <strong>
            {r.source} · {r.kind} · {r.state || r.reason}
          </strong>
          <p>
            {r.account} · {r.occurred_at} · {r.id}
          </p>
          <p>
            {Object.entries(r.evidence || {})
              .map(([k, v]) => k + " " + String(v))
              .join(" · ")}{" "}
            {r.resolution?.email}
          </p>
          {producer && r.state === "review" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action.mutate({ id: r.id, action: "resolve", email: emails[r.id]?.trim() });
              }}
            >
              <input
                className="bg-black/30 p-2"
                aria-label="Independently verified email"
                placeholder="Verified email"
                type="email"
                required
                maxLength={254}
                value={emails[r.id] || ""}
                onChange={(e) => setEmails({ ...emails, [r.id]: e.target.value })}
              />
              <button className={btn} disabled={action.isPending}>
                Confirm verified match
              </button>
            </form>
          ) : (
            <button
              className={btn}
              disabled={action.isPending}
              onClick={() => action.mutate({ id: r.id, action: "retry" })}
            >
              Retry after correction
            </button>
          )}
          <button
            className={btn}
            disabled={action.isPending}
            onClick={() => {
              if (window.confirm("Dismiss this investigated event?")) action.mutate({ id: r.id, action: "dismiss" });
            }}
          >
            Dismiss
          </button>
        </article>
      ))}
    </section>
  );
}
export function SharedReview({ admin, producer, userId }: { admin: boolean; producer: boolean; userId: string }) {
  const [account, setAccount] = useState("");
  const consent = useMutation({
    retry: false,
    mutationFn: async (enabled: boolean) => {
      await require204(bf + "/mail", enabled ? { enabled, account } : { enabled }, "PUT");
      return enabled
        ? "Consent recorded for provisioned mailbox. Polling depends on server configuration."
        : "Consent withdrawn.";
    },
  });
  return (
    <>
      <details>
        <summary>My LinkedIn notification consent</summary>
        <p>
          Opt in to collection of authenticated notice metadata from your mapped Microsoft mailbox. No inbox access or
          reply verification.
        </p>
        <input
          className="bg-black/30 p-2"
          aria-label="LinkedIn person URN"
          placeholder="urn:li:person:…"
          value={account}
          onChange={(e) => setAccount(e.target.value)}
        />
        <button
          className={btn}
          disabled={consent.isPending || !/^urn:li:person:[\w-]+$/.test(account)}
          onClick={() => consent.mutate(true)}
        >
          Opt in
        </button>
        <button className={btn} disabled={consent.isPending} onClick={() => consent.mutate(false)}>
          Withdraw consent
        </button>
        <p role="status">
          {consent.isError ? "Change unconfirmed. Check account mapping and authorization." : consent.data}
        </p>
      </details>
      {admin && <Receipts producer={false} userId={userId} />}
      {producer && <Receipts producer userId={userId} />}
    </>
  );
}
export function AdReport({ status }: { status: LinkedInStatus }) {
  const [campaign, setCampaign] = useState("");
  const scopes = String(status.scopes_granted || "").split(/[ ,]+/);
  const accounts = (status as LinkedInStatus & { accounts?: { id: string }[] }).accounts;
  const current = !status.refresh_expires_at || Date.parse(status.refresh_expires_at) > Date.now();
  const read = !!(
    current &&
    status.connected &&
    status.account_id &&
    accounts?.some((account) => account.id === status.account_id) &&
    scopes.includes("r_ads")
  );
  const write = read && scopes.includes("rw_dmp_segments");
  const company = useQuery({
    queryKey: ["bi", "pgiCompanies", status.account_id],
    gcTime: 0,
    retry: false,
    enabled: read,
    queryFn: () =>
      api.get<{ name: string; last_count: number; last_error?: string; last_pushed_at?: string } | null>(
        ads + "/audiences/companies",
        { cache: "no-store" },
      ),
  });
  const report = useQuery({
    queryKey: ["bi", "pgiAds", status.account_id],
    gcTime: 0,
    enabled: read && scopes.includes("r_ads_reporting"),
    retry: false,
    queryFn: () =>
      api.get<{ days: number; impressions: number; clicks: number; conversions: number }>(ads + "/pgi/conversions"),
  });
  const change = useMutation({
    retry: false,
    mutationFn: async (kind: string) => {
      if (kind === "target") {
        await require204(ads + "/pgi/target/" + campaign, {});
        return "Targeting saved for paused campaign " + campaign;
      }
      const result = await api.post<{ ok: boolean }>(
        ads + "/audiences/" + (kind === "companies" ? "companies" : "push"),
        kind === "companies" ? {} : { type: kind },
      );
      if (result?.ok !== true) throw Error();
      return "Audience submission accepted · " + kind;
    },
  });
  return (
    <section className="space-y-3">
      <h3>BF LinkedIn Ads · {status.account_id || "No account"}</h3>
      <p>
        {status.connected ? "Connected" : "Disconnected"} · {status.scopes_granted || "No confirmed scopes"}
      </p>
      {!read && <p>PGI ads unavailable. Confirm account, expiration and advertising grants with BF.</p>}
      <p>
        Lead forms · {status.lead_sync.last_30_days} leads over 30 days ·{" "}
        {status.lead_sync.last_error || status.lead_sync.last_at || "No sync recorded"}
      </p>
      {report.data ? (
        <p>
          {report.data.days} days · {report.data.impressions} impressions · {report.data.clicks} clicks ·{" "}
          {report.data.conversions} conversions
        </p>
      ) : (
        <p>Conversion reporting unavailable or pending</p>
      )}
      {company.isError && <p>Company audience unavailable</p>}
      {company.data && (
        <p>
          {company.data.name} · {company.data.last_count} companies ·{" "}
          {company.data.last_error || company.data.last_pushed_at || "No push recorded"}
        </p>
      )}
      {status.audiences.map((a) => (
        <p key={a.kind}>
          {a.name} · {a.last_count ?? "Unknown size"} · {a.last_error || a.last_pushed_at || "No push recorded"}
        </p>
      ))}
      <p>
        BF rechecks the approved account, grants and suppression. Review consent before submitting. Advertising grants
        do not authorize personal messages.
      </p>
      {["companies", "seed", "exclusion"].map((kind) => (
        <button
          className={btn}
          key={kind}
          disabled={!write || change.isPending}
          onClick={() => {
            if (window.confirm("Submit the approved BI " + kind + " audience to LinkedIn?")) change.mutate(kind);
          }}
        >
          Submit {kind}
        </button>
      ))}
      <div>
        <input
          className="bg-black/30 p-2"
          aria-label="Paused campaign ID"
          placeholder="Paused campaign ID"
          value={campaign}
          onChange={(e) => setCampaign(e.target.value)}
        />
        <button
          className={btn}
          disabled={!write || !scopes.includes("rw_ads") || !/^\d+$/.test(campaign) || change.isPending}
          onClick={() => {
            if (window.confirm("Apply configured targeting to paused campaign " + campaign + "?"))
              change.mutate("target");
          }}
        >
          Apply targeting
        </button>
      </div>
      <p role="status">
        {change.isError ? "Change unconfirmed. Check BF grants and provider status before retrying." : change.data}
      </p>
    </section>
  );
}
