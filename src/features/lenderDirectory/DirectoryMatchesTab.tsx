// BF_PORTAL_LENDER_DIRECTORY_v1 - the application card's "Lender directory" tab: every directory lender that could fund
// this file (from its province or state, product, amount, revenue, time in business, industry), best first, with why.
// The match runs by itself in the background; "New" marks lenders that appeared since staff last looked.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { dirApi, productLabel, money, type DirRow } from "./api";
import { LenderResult, btn, card } from "./shared";

export default function DirectoryMatchesTab({ applicationId }: { applicationId: string }) {
  const [refresh, setRefresh] = useState(0);
  const q = useQuery({ queryKey: ["lender-directory-matches", applicationId, refresh], queryFn: () => dirApi.matches(applicationId, refresh > 0) });
  const [shown, setShown] = useState(25);
  const [note, setNote] = useState<string | null>(null);
  const fresh = new Set(q.data?.new_lender_ids ?? []);
  useEffect(() => { if (q.data && fresh.size) void dirApi.seen(applicationId).catch(() => undefined); }, [q.data?.computed_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const inputs = (q.data?.inputs ?? {}) as Record<string, any>;
  const record = async (row: DirRow, outcome: string) => {
    const reason = outcome === "declined" ? window.prompt("Why did they decline? (optional)") ?? undefined : undefined;
    try {
      await dirApi.outcome({ lender_id: row.lender_id, application_id: applicationId, product: inputs.products?.[0] ?? null, amount: inputs.amount ?? null, region: inputs.region ?? null, outcome, reason });
      setNote(`Saved for ${row.company}. It counts towards how this lender is ranked.`);
    } catch (e) { setNote(e instanceof Error ? e.message : "Could not save."); }
  };
  if (q.isLoading) return <div>Matching against the lender directory…</div>;
  if (q.error) return <div role="alert" style={{ color: "#b91c1c" }}>{q.error instanceof Error ? q.error.message : "Could not match."}</div>;
  const d = q.data!;
  return (
    <div data-testid="dir-matches">
      <div style={{ ...card, marginBottom: 12, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <strong>{d.total.toLocaleString()} directory lender{d.total === 1 ? "" : "s"} could fit</strong>
        <span style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>
          Searched on: {[inputs.region ?? inputs.country ?? "location not set", (inputs.products ?? []).map(productLabel).join(" / ") || "product not set",
            inputs.amount ? money(inputs.amount) : "amount not set", inputs.annualRevenue ? `revenue ${money(inputs.annualRevenue)}` : null,
            inputs.timeInBusinessMonths != null ? `${inputs.timeInBusinessMonths} months in business` : null, inputs.industry].filter(Boolean).join(" · ")}
        </span>
        <button type="button" style={{ ...btn(), marginLeft: "auto" }} onClick={() => setRefresh((n) => n + 1)}>Match again</button>
      </div>
      {note ? <div role="status" style={{ fontSize: 13, marginBottom: 8 }}>{note}</div> : null}
      {d.matches.slice(0, shown).map((row) => <LenderResult key={row.lender_id} row={row} isNew={fresh.has(row.lender_id)} onOutcome={record} />)}
      {d.matches.length > shown ? <button type="button" style={btn()} onClick={() => setShown((n) => n + 25)}>Show more</button> : null}
      {d.total > d.matches.length ? <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: 8 }}>The best {d.matches.length} are kept here. Use Partners → Lender directory to see them all.</div> : null}
    </div>
  );
}
