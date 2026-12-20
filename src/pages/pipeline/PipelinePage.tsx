import { isDraftLikeApplication } from "./draftLike"; // BF_PORTAL_WIDGET_LIVE_COUNTS_v365
import LenderReferralIssues from "@/pages/lenderReferrals/LenderReferralIssues"; // BF_PORTAL_v827_REFERRAL_PIPELINE_CARD
import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";
import { useNavigate } from "react-router-dom";
import RequestStepsModal from "./RequestStepsModal"; // BF_PORTAL_BLOCK_v793_REQUEST_STEPS
import { fetchRetention, lockMessage, refusedDeleteMessage } from "@/retention/retention"; // BF_PORTAL_v855_RETENTION
import { patchStatusWithFundingGate } from "@/brokerTools/fundingGate"; // BF_PORTAL_v865_BROKER_TOOLS
import TeamFilter from "@/teams/TeamFilter"; // BF_PORTAL_v870_CRM_DATA_MODEL
import CustomFieldFilters from "@/crmFields/CustomFieldFilters"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { filterParams, useCustomFields, type CustomFilter } from "@/crmFields/customFieldsApi"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { pipelinesApi } from "@/pipelines/pipelinesApi";
import { confirmAction } from "@/lib/confirmAction";

// BF_PORTAL_FRAUD_HOLD_v34 - Fraud and Hold are parking columns. Neither
// deletes anything; both take the file out of the reported numbers (Fraud from
// every period, Hold from live figures only). Server: BF_SERVER_FRAUD_HOLD_v48
// and BF_SERVER_PARK_RESTORE_v49.
const STAGES = [
  "Received", "In Review", "Documents Required",
  "Additional Steps Required", "Off to Lender",
  "Offer", "Accepted", "Funded", "Rejected", // BF_PORTAL_v865_BROKER_TOOLS - Funded after Accepted
  "Fraud", "Hold",
] as const;

const PARKED_STAGES: readonly string[] = ["Fraud", "Hold"];

function isParkedStage(stage: string | null | undefined): boolean {
  return PARKED_STAGES.includes(String(stage ?? ""));
}

type Stage = typeof STAGES[number];

const COLORS: Record<Stage, string> = {
  "Received":                  "#6366f1",
  "In Review":                 "#f59e0b",
  "Documents Required":        "#ef4444",
  "Additional Steps Required": "#f97316",
  "Off to Lender":             "var(--ui-accent-blue)",
  "Offer":                     "#16a34a",
  "Accepted":                  "#15803d",
  "Funded":                    "#166534",
  "Rejected":                  "#6b7280",
  "Fraud":                     "#b91c1c",
  "Hold":                      "#7c3aed",
};

type DocProgress = { accepted: number; rejected: number; pending: number; total: number };

type Card = {
  id: string;
  name: string | null;
  business_legal_name?: string | null;
  pipeline_state: string;
  requested_amount?: number | null;
  created_at: string;
  // v2 fields from /api/portal/applications enriched response (Block J):
  owner_user_id?: string | null;
  owner_first_name?: string | null;
  owner_last_name?: string | null;
  stage_entered_at?: string | null;
  doc_progress?: DocProgress;
  contact_name?: string | null;
  contact_id?: string | null;
  phone?: string | null; // BF_PORTAL_BLOCK_v_PIPELINE_CARD_PHONE_v1
  // BF_PORTAL_FRAUD_HOLD_v34 - park details from BF_SERVER_PARK_RESTORE_v49.
  parked_previous_stage?: string | null;
  parked_at?: string | null;
  parked_reason?: string | null;
  partner_name?: string | null;
  broker_name?: string | null; // BF_PORTAL_BROKER_PIPELINE_v724
  broker_split_status?: string | null;
  lender_referral_status?: string | null; // BF_PORTAL_v827_REFERRAL_PIPELINE_CARD
  partner_contact_id?: string | null;
  productCategory?: string | null;
  product_category?: string | null;
};

// BF_PORTAL_v909_LENDING_STAGE_DISPLAY - the stages in the order set in Settings (built-in order for any not set).
export function orderedStages(display: Record<string, { position: number }>): Stage[] {
  return [...STAGES].sort((a, b) => {
    const pa = display[a]?.position ?? STAGES.indexOf(a);
    const pb = display[b]?.position ?? STAGES.indexOf(b);
    return pa - pb || STAGES.indexOf(a) - STAGES.indexOf(b);
  });
}

// v696: every card must land in exactly one column, otherwise it inflates the
// header count without rendering (the "34 counted, 1 shown" bug). Any card whose
// pipeline_state isn't one of the known STAGES falls back to "Received", matching
// the existing null-state default.
function effectiveStage(card: Card): Stage {
  const raw = (card.pipeline_state ?? "Received") as Stage;
  return (STAGES as readonly string[]).includes(raw) ? raw : "Received";
}


function relativeTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

function stageAge(iso: string | null | undefined): { label: string; warn: boolean } | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const days = Math.floor(ms / (24 * 60 * 60 * 1000));
  if (days < 1) return null;
  return { label: `${days}d in stage`, warn: days >= 3 };
}

function initials(first?: string | null, last?: string | null): string {
  const f = (first ?? "").trim().charAt(0).toUpperCase();
  const l = (last ?? "").trim().charAt(0).toUpperCase();
  return (f + l) || "—";
}

function docProgressLabel(p: DocProgress | undefined): { text: string; color: string; bg: string } | null {
  if (!p || p.total === 0) return null;
  if (p.rejected > 0) {
    return { text: `${p.rejected} doc${p.rejected === 1 ? "" : "s"} rejected`, color: "#991b1b", bg: "#fee2e2" };
  }
  if (p.accepted === p.total) {
    // BF_PORTAL_BLOCK_v743_DOC_PILL — show received (uploaded) vs accepted explicitly.
    return { text: `All ${p.total} docs accepted`, color: "#166534", bg: "#dcfce7" };
  }
  return { text: `Docs: ${p.accepted} of ${p.total} accepted`, color: "#92400e", bg: "#fef3c7" };
}

// BF_PORTAL_CALL_FAILS_VISIBLY_v752
export function pickCallPhone(details: any, applicant: any): string | null {
  const c = [details?.callPhone, applicant?.phone, applicant?.mobile, applicant?.mobilePhone, applicant?.phoneNumber, applicant?.phone_number,
    details?.rawPayload?.readiness?.phone, details?.business?.phone, details?.businessDetails?.phone];
  for (const v of c) { const s = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : ""; if (s.replace(/\D+/g, "").length >= 10) return s; }
  return null;
}

export default function PipelinePage() {
  // BF_PIPELINE_SHOW_DRAFTS_v24
  const [showDrafts, setShowDrafts] = useState(false);
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  // BF_PORTAL_PIPELINE_DND_v35 - drag state lives on the board, not the card.
  const [dragging, setDragging] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const navigate = useNavigate();
  // BF_PORTAL_v870_CRM_DATA_MODEL - Team filter (growth+) and custom field filters; the server narrows the cards.
  const [teamId, setTeamId] = useState("");
  const [cfFilters, setCfFilters] = useState<CustomFilter[]>([]);
  const { fields: appFields } = useCustomFields("application");
  const cfKey = JSON.stringify(cfFilters);
  // BF_PORTAL_v906_PIPELINE_SEARCH - search every deal across all stages on the server (business name, contact name,
  // email, phone, application id). The board shows at most 500 cards, so filtering only what is loaded misses deals.
  // BF_PORTAL_v909_LENDING_STAGE_DISPLAY - Settings > CRM set-up > Pipelines can rename, hide and reorder the lending
  // stages. Only the board's display changes; cards, moves and reports keep the built-in stage keys.
  const [stageDisplay, setStageDisplay] = useState<Record<string, { label: string; hidden: boolean; position: number }>>({});
  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => pipelinesApi.list())
      .then((r) => {
        const lending = r?.pipelines?.find((p) => p.system);
        if (!live || !lending) return;
        setStageDisplay(Object.fromEntries(lending.stages.map((st, i) => [st.key ?? st.name, { label: st.label ?? st.name, hidden: st.hidden === true, position: typeof st.position === "number" ? st.position : i }])));
      })
      .catch(() => { /* older server or no access: the built-in names and order */ });
    return () => { live = false; };
  }, []);
  const boardStages = orderedStages(stageDisplay);
  const stageLabel = (st: Stage) => stageDisplay[st]?.label || st;
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(() => {
    const params: Record<string, string | number> = { ...filterParams(cfFilters), ...(teamId ? { team_id: teamId } : {}), ...(showDrafts ? { include_drafts: 1 } : {}), ...(search ? { q: search } : {}) };
    api<{ items: Card[] }>("/api/portal/applications", {
      params: Object.keys(params).length ? params : undefined,
    })
      .then(({ items }) => setCards(
        Array.isArray(items) ? items.filter((card) => !isDraftLikeApplication(card)) : [] // v699: junk drafts (no name / invalid) never count, even with show-drafts on
      ))
      .catch(() => setCards([]))
      .finally(() => setLoading(false));
  }, [showDrafts, teamId, cfKey, search]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  async function removeCard(cardId: string) {
    // BF_PORTAL_v855_RETENTION - a file kept on record shows the lock and the date instead of asking to delete.
    const kept = await fetchRetention("application", cardId);
    if (kept?.locked) { window.alert(lockMessage(kept)); return; }
    if (!(await confirmAction("Delete this application card? This cannot be undone."))) return;
    setDeleting(cardId);
    try {
      await api.delete(`/api/portal/applications/${cardId}`);
      setCards((prev) => prev.filter((card) => card.id !== cardId));
    } catch (e) {
      window.alert(refusedDeleteMessage(e) ?? "Delete failed. Please try again.");
    } finally {
      setDeleting(null);
    }
  }

  // BF_PORTAL_FUNDED_AMOUNT_v1 - Accepted carries the ACTUAL funded amount so commission is
  // computed from what the lender advanced, not from what the client requested.
  async function move(cardId: string, toStage: string, fundedAmount?: number, fundedCurrency?: string) {
    // BF_PORTAL_FRAUD_HOLD_v34 - moving a file into Fraud or Hold removes it
    // from the numbers, so it is never a one-click action.
    let reason = `Manually set to ${toStage}`;
    if (isParkedStage(toStage)) {
      const prompt = toStage === "Fraud"
        ? "Mark this application as FRAUD?\n\nIt will be removed from commission and every report, in every period. The file, its documents and its history are kept.\n\nReason (required):"
        : "Put this application on HOLD?\n\nIt drops out of live pipeline and commission figures until reactivated. Nothing is deleted and the client will not have to re-apply.\n\nThe client is emailed this reason from submissions@, so write it for them to read.\n\nReason (required):";
      const entered = window.prompt(prompt, "");
      if (entered === null) return;
      const trimmed = entered.trim();
      if (toStage === "Fraud" && trimmed.length < 3) {
        window.alert("A reason is required to mark an application as fraud.");
        return;
      }
      // BF_PORTAL_HOLD_REASON_REQUIRED_v203 - the client is emailed this reason
      // (BF_SERVER_HOLD_CLIENT_EMAIL_v108), so the server now rejects a blank one.
      // Caught here so staff see it in the dialog rather than as a failed request.
      if (toStage === "Hold" && trimmed.length < 3) {
        window.alert("A reason is required to put an application on hold. The client is emailed this reason.");
        return;
      }
      reason = trimmed || `Manually set to ${toStage}`;
    }
    setActing(cardId);
    try {
      // BF_PORTAL_v865_BROKER_TOOLS - Funded is refused while funding conditions are open (Admins may override).
      const moved = await patchStatusWithFundingGate(cardId, {
        status: toStage, reason,
        ...(fundedAmount !== undefined ? { fundedAmount, fundedCurrency } : {}),
      });
      if (!moved) return;
      setCards((prev) =>
        prev.map((c) => c.id === cardId
          ? {
              ...c,
              pipeline_state: toStage,
              // BF_PORTAL_FRAUD_HOLD_v34 - mirror what the server records so the
              // card reads correctly without a refetch.
              parked_previous_stage: isParkedStage(toStage) ? c.pipeline_state : null,
              parked_reason: isParkedStage(toStage) ? reason : null,
              parked_at: isParkedStage(toStage) ? new Date().toISOString() : null,
            }
          : c)
      );
    } catch (e) {
      window.alert(`Could not move this application: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setActing(null); }
  }

  // BF_PORTAL_PIPELINE_DND_v35 - dropping a card is the only way into Fraud or
  // Hold. Accepted is deliberately excluded: marking a deal accepted has to
  // capture the actual advance (BF_PORTAL_FUNDED_AMOUNT_v1), and commission is
  // computed from that figure, so it stays on the card's Accept button.
  async function handleDrop(toStage: string) {
    const cardId = dragging;
    setDragging(null);
    if (!cardId) return;
    const card = cards.find((c) => c.id === cardId);
    if (!card || effectiveStage(card) === toStage) return;
    if (toStage === "Accepted") {
      window.alert("Use the Accept button on the card to mark a deal accepted - it captures the amount the lender actually advanced, which commission is calculated from.");
      return;
    }
    await move(cardId, toStage);
  }

  // BF_PORTAL_BOARD_ORDER_v1 (Todd 2026-12-01, HubSpot parity) - drop a card on another card in the same column to put it
  // just above that card. The column's new order is saved (POST /api/portal/applications/board-order) so everyone sees
  // it; moving a card to another stage drops it into that stage's normal order.
  const [dropBefore, setDropBefore] = useState<string | null>(null);
  async function handleReorder(stage: string, targetId: string) {
    const cardId = dragging;
    setDragging(null); setDropBefore(null);
    if (!cardId || cardId === targetId) return;
    const column = cards.filter((c) => effectiveStage(c) === stage);
    if (!column.some((c) => c.id === cardId)) return;
    const ids = column.map((c) => c.id).filter((id) => id !== cardId);
    ids.splice(Math.max(0, ids.indexOf(targetId)), 0, cardId);
    const rank = new Map(ids.map((id, i) => [id, i]));
    setCards((prev) => {
      const rest = prev.filter((c) => !rank.has(c.id));
      const sorted = prev.filter((c) => rank.has(c.id)).sort((a, b) => (rank.get(a.id)! - rank.get(b.id)!));
      return [...sorted, ...rest];
    });
    try {
      await api.post("/api/portal/applications/board-order", { stage, ids });
    } catch (e) {
      window.alert(`Could not save the new order: ${e instanceof Error ? e.message : String(e)}`);
      load();
    }
  }

  if (loading) return (
    <div style={{ padding: 32, color: "var(--ui-text-muted)", fontSize: 14 }}>Loading pipeline…</div>
  );

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: "var(--ui-text)", margin: 0 }}>Sales Pipeline</h1>
          <label style={{ fontSize: 13, color: "var(--ui-text)", display: "inline-flex", alignItems: "center", gap: 6 }}>
            <input type="checkbox" checked={showDrafts} onChange={(event) => setShowDrafts(event.target.checked)} />
            Show drafts
          </label>
          <TeamFilter value={teamId} onChange={setTeamId} />
          {/* BF_PORTAL_v906_PIPELINE_SEARCH */}
          <input
            type="search"
            aria-label="Search all deals"
            data-testid="pipeline-search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") setSearchInput(""); }}
            placeholder="Search deals"
            title="Search by business, contact, email, phone or ID"
            style={{ width: 320, maxWidth: "100%", padding: "7px 10px", borderRadius: 8, border: "1px solid var(--ui-border)", fontSize: 13 }}
          />
        </div>
        <span style={{ fontSize: 13, color: "var(--ui-text-muted)" }} data-testid="pipeline-count">
          {/* BF_PORTAL_UI_REVIEW_v1 - count what the board shows */}{(() => { const shown = cards.filter((c) => boardStages.includes(effectiveStage(c))).length; return search ? `${shown} match${shown === 1 ? "" : "es"} for "${search}"` : `${shown} on the board`; })()}
        </span>
      </div>
      <CustomFieldFilters fields={appFields} value={cfFilters} onChange={setCfFilters} />{/* BF_PORTAL_v870_CRM_DATA_MODEL */}
      <LenderReferralIssues />{/* BF_PORTAL_v827_REFERRAL_PIPELINE_CARD - lender files still importing or that could not be read */}
      {/* BF_PORTAL_v893_PORTAL_FIXES - every stage side by side in one row; scroll right to see the rest (replaces the v884 wrap). */}
      <div data-testid="pipeline-board" style={{ display: "flex", flexWrap: "nowrap", gap: 14, paddingBottom: 16, alignItems: "flex-start", overflowX: "auto", maxWidth: "100%", WebkitOverflowScrolling: "touch" }}>
        {boardStages.map((stage) => {
          const col = cards.filter((c) => effectiveStage(c) === stage);
          if (stageDisplay[stage]?.hidden && col.length === 0) return null; // BF_PORTAL_v909_LENDING_STAGE_DISPLAY
          const isTarget = dragOver === stage && dragging !== null;
          return (
            // BF_PORTAL_PIPELINE_DND_v35 - the column is the drop target.
            <div
              key={stage}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDragOver(stage); }}
              onDragLeave={() => setDragOver((cur) => (cur === stage ? null : cur))}
              onDrop={(e) => { e.preventDefault(); setDragOver(null); void handleDrop(stage); }}
              style={{
                // BF_PORTAL_UI_REVIEW_v1 - an empty stage takes a narrow column; it still takes drops.
                minWidth: col.length ? 260 : 130, maxWidth: col.length ? 260 : 130, flexShrink: 0,
                borderRadius: 10,
                outline: isTarget ? `2px dashed ${COLORS[stage]}` : "2px dashed transparent",
                outlineOffset: 4,
                background: isTarget ? "var(--ui-surface-muted)" : "transparent",
                transition: "background 0.12s",
              }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10,
                padding: "6px 2px", borderBottom: "2px solid var(--ui-text-muted)" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ui-text-muted)" }} title={stageLabel(stage) !== stage ? `Stage: ${stage}` : undefined}>{stageLabel(stage)}</span>
                <span style={{ fontSize: 11, background: "var(--ui-surface-muted)", color: "var(--ui-text-muted)",
                  borderRadius: 20, padding: "1px 8px", fontWeight: 600 }}>
                  {col.length}
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {col.length === 0 && <div data-testid={`pipeline-empty-${stage}`} style={{ fontSize: 11, color: "var(--ui-text-soft)", padding: "8px 2px" }}>No files</div>}
                {col.map((card) => (
                  <div
                    key={card.id}
                    draggable={!acting && !deleting}
                    onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setDragging(card.id); }}
                    onDragEnd={() => { setDragging(null); setDragOver(null); setDropBefore(null); }}
                    // BF_PORTAL_BOARD_ORDER_v1 - same column: drop above this card. Another column: the column's drop moves stage.
                    onDragOver={(e) => { if (dragging && dragging !== card.id && col.some((c) => c.id === dragging)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move"; setDropBefore(card.id); setDragOver(null); } }}
                    onDragLeave={() => setDropBefore((cur) => (cur === card.id ? null : cur))}
                    onDrop={(e) => { if (dragging && col.some((c) => c.id === dragging)) { e.preventDefault(); e.stopPropagation(); void handleReorder(stage, card.id); } }}
                    data-testid={`pipeline-card-${card.id}`}
                    style={{ cursor: "grab", opacity: dragging === card.id ? 0.4 : 1, borderTop: dropBefore === card.id ? `3px solid ${COLORS[stage]}` : "3px solid transparent", paddingTop: 2 }}>
                  <PipeCard card={card} stage={stage}
                    busy={acting === card.id || deleting === card.id}
                    // BF_PORTAL_BLOCK_v188_PIPELINE_NAV_AND_AUTO_REVIEW_v1 — fire /open, optimistic-advance if Received, then navigate
                    onOpen={() => {
                      void api.post(`/api/portal/applications/${card.id}/open`, {}).catch(() => {});
                      if (card.pipeline_state === "Received") {
                        setCards((prev) =>
                          prev.map((c) => (c.id === card.id ? { ...c, pipeline_state: "In Review" } : c))
                        );
                      }
                      navigate(`/applications/${card.id}`);
                    }}
                    onMove={move}
                    onDelete={removeCard}
                    onRefresh={load} />
                  </div>
                ))}
                {col.length === 0 && (
                  <div style={{ fontSize: 12, color: "var(--ui-text-muted)", textAlign: "center", padding: "20px 8px", border: "1px dashed var(--ui-border)", borderRadius: 8 }}>
                    No applications
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PipeCard({ card, stage, busy, onOpen, onMove, onDelete, onRefresh }: {
  card: Card; stage: Stage; busy: boolean;
  onOpen: () => void;
  // BF_PORTAL_FUNDED_CURRENCY_v2 - currency travels with the amount.
  onMove: (id: string, to: string, fundedAmount?: number, fundedCurrency?: string) => void;
  onDelete: (id: string) => void;
  onRefresh: () => void; // BF_PORTAL_BLOCK_v793_REQUEST_STEPS
}) {
  // BF_PORTAL_BLOCK_v175_CALL_CLIENT_BUTTON_v1
  // The pipeline card payload doesn't include phone (Card type only carries
  // id/name/state/amount/created_at). On Call click we fetch the application
  // details to pull applicantDetails.phone, then open the dialer pre-filled.
  const [callBusy, setCallBusy] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false); // BF_PORTAL_BLOCK_v793_REQUEST_STEPS
  const [fundOpen, setFundOpen] = useState(false); // BF_PORTAL_FUNDED_AMOUNT_v1
  const [fundVal, setFundVal] = useState<string>(""); // blank on purpose: never prefill with requested_amount
  // BF_PORTAL_FUNDED_CURRENCY_v2
  const [fundCurrency, setFundCurrency] = useState("CAD");
  // BF_PORTAL_UI_REVIEW_v1 - a name typed in ALL CAPS reads as Title Case on the card.
  const rawName = card.business_legal_name ?? card.name ?? "Unnamed";
  const cardName = /[a-z]/.test(rawName) ? rawName : rawName.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Ltd|Inc|Llc|Corp)\b/g, (m) => m === "Llc" ? "LLC" : m);
  const navigate = useNavigate();
  // BF_PORTAL_BLOCK_v225_DIALER_CLEAN_SLATE_v1 -- look up phone via API,
  // then hand off to the OS dialer with a tel: link.
  async function handleCall() {
    if (callBusy) return;
    setCallBusy(true);
    try {
      const payload: any = await api.get(`/api/applications/${card.id}/details`);
      const details = payload?.data ?? payload?.application ?? payload ?? null;
      const a = details?.applicantDetails ?? details?.applicantInfo ?? {};
      // BF_PORTAL_CALL_FAILS_VISIBLY_v752 - the CRM contact's phone (staff may have corrected it) wins, then every
      // name the applicant's phone has been stored under.
      const phone = pickCallPhone(details, a);
      if (!phone) {
        window.alert("No phone number on file for this applicant.");
        return;
      }
      const { startOutboundPstn } = await import("@/dialer/actions");
      // v697: actually place the call (was only opening the panel, never dialing).
      void startOutboundPstn(String(phone), {
        applicationId: card.id,
        applicationName: cardName,
        contactName: [a?.firstName, a?.lastName].filter(Boolean).join(" ") || cardName,
        source: "pipeline",
      });
    } catch (err: any) {
      window.alert(`Could not look up phone: ${err?.message ?? "unknown error"}`);
    } finally {
      setCallBusy(false);
    }
  }
  const name = cardName;
  const amount = card.requested_amount
    ? `$${Number(card.requested_amount).toLocaleString()}` : null;
  // BF_PORTAL_BLOCK_v776 — product category under the amount (LOC / Equipment / …)
  const productCat = (() => {
    const raw = String((card as any).productCategory ?? (card as any).product_category ?? "").trim();
    if (!raw) return null;
    const k = raw.toLowerCase().replace(/[\s-]+/g, "_");
    const map: Record<string, string> = {
      line_of_credit: "LOC", loc: "LOC",
      equipment_financing: "Equipment", equipment: "Equipment", equipment_finance: "Equipment",
      working_capital: "Working Capital", term_loan: "Term Loan", factoring: "Factoring",
    };
    // BF_PORTAL_PIPELINE_PRODUCT_CASE_v1 — Title-case multi-word types, keep known acronyms upper.
    const ACRONYMS = new Set(["LOC", "ABL", "PO", "MCA", "SBA", "CMP", "AR", "AP"]);
    return (
      map[k] ??
      raw
        .replace(/[_-]+/g, " ")
        .toLowerCase()
        .split(/\s+/)
        .map((w) => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
        .join(" ")
        .trim()
    );
  })();
  const lastTouch = relativeTime(card.created_at);
  const stage_age = stageAge(card.stage_entered_at);
  const docPill = docProgressLabel(card.doc_progress);
  const ownerInitials = initials(card.owner_first_name, card.owner_last_name);
  const hasOwner = Boolean(card.owner_user_id);
  const ownerTitle = [card.owner_first_name, card.owner_last_name].filter(Boolean).join(" ");

  const btnBase: React.CSSProperties = {
    flex: 1, fontSize: 11, padding: "5px 0", borderRadius: 6,
    cursor: busy ? "default" : "pointer", fontWeight: 700, border: "1px solid",
  };

  return (
    <div style={{ background: "var(--ui-surface-strong)", borderRadius: 10, padding: 12,
      border: stage_age?.warn ? "1px solid #f59e0b80" : "1px solid var(--ui-border)",
      opacity: busy ? 0.6 : 1, transition: "opacity 0.15s" }}>

      {/* Header: name + call/delete buttons */}
      <div onClick={onOpen} style={{ cursor: "pointer", marginBottom: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 4 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: "var(--ui-text)", overflowWrap: "anywhere" }}>{name}</div>
            {card.contact_name && (
              card.contact_id ? (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); navigate(`/crm/contacts/${card.contact_id}`); }}
                  title="Open CRM contact"
                  style={{ display: "block", maxWidth: "100%", textAlign: "left", background: "transparent", border: 0, padding: 0, cursor: "pointer", fontSize: 11, color: "var(--ui-accent-blue)", marginTop: 1, overflowWrap: "anywhere", textDecoration: "underline" }}>
                  {card.contact_name}
                </button>
              ) : (
                <div style={{ fontSize: 11, color: "var(--ui-text-soft)", marginTop: 1, overflowWrap: "anywhere" }}>{card.contact_name}</div>
              )
            )}
            {/* BF_PORTAL_BLOCK_v_PIPELINE_CARD_PHONE_v1 - show the OTP phone (esp. drafts with no contact name) */}
            {card.phone && (
              <div style={{ fontSize: 11, color: "var(--ui-text-soft)", marginTop: 1, overflowWrap: "anywhere" }}>{card.phone}</div>
            )}
            {/* v_PARTNER_NAME_LINK: partner name -> their CRM contact, mirrors the applicant link */}
            {/* BF_PORTAL_BROKER_PIPELINE_v724 - broker files: who sent it, client status, split status */}
            {card.broker_name && <BrokerBadges card={card} />}
            {card.partner_name && (
              card.partner_contact_id ? (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); navigate(`/crm/contacts/${card.partner_contact_id}`); }}
                  title="Open partner CRM contact"
                  style={{ display: "block", maxWidth: "100%", textAlign: "left", background: "transparent", border: 0, padding: 0, cursor: "pointer", fontSize: 11, color: "var(--ui-accent-blue)", marginTop: 1, overflowWrap: "anywhere", textDecoration: "underline" }}>
                  {card.partner_name}
                </button>
              ) : (
                <div style={{ fontSize: 11, color: "var(--ui-text-soft)", marginTop: 1, overflowWrap: "anywhere" }}>{card.partner_name}</div>
              )
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
            <button type="button" aria-label="Call client" title={callBusy ? "Looking up phone…" : "Call client"}
              onClick={(e) => { e.stopPropagation(); void handleCall(); }}
              disabled={busy || callBusy}
              style={{ border: 0, background: "transparent", color: callBusy ? "var(--ui-text-muted)" : "var(--ui-text-muted)", cursor: (busy || callBusy) ? "default" : "pointer", padding: "4px 6px", display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 44, minHeight: 44, borderRadius: 4 }}>
              <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 4.435a1 1 0 01-.54 1.06l-1.548.773a11.037 11.037 0 006.105 6.105l.774-1.548a1 1 0 011.059-.54l4.435.74a1 1 0 01.836.986V17a1 1 0 01-1 1h-2C7.82 18 2 12.18 2 5V3z"/>
              </svg>
            </button>
            <button type="button" aria-label="Delete card" title="Delete this file" onClick={(e) => { e.stopPropagation(); onDelete(card.id); }} disabled={busy}
              style={{ border: 0, background: "transparent", color: "var(--ui-text-muted)", cursor: busy ? "default" : "pointer", fontSize: 18, lineHeight: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 44, minHeight: 44 }}>×</button>
          </div>
        </div>

        {/* Amount + owner row */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "var(--ui-text-muted)", marginBottom: 6 }}>
          <span style={{ fontWeight: 600, color: "var(--ui-text)" }}>{amount ?? "—"}</span>
          {hasOwner && (
            <span title={ownerTitle ? `Owner: ${ownerTitle}` : "Owner"} data-testid="pipeline-owner" style={{ fontSize: 11, color: "var(--ui-text-muted)" }}>{/* BF_PORTAL_UI_REVIEW_v1 - the owner's name, not a lone initial */}{ownerTitle ? `Owner: ${card.owner_first_name ?? ownerTitle}` : ownerInitials}</span>
          )}
        </div>

        {/* BF_PORTAL_BLOCK_v776 — product category under the amount */}
        {productCat && (
          <div style={{ fontSize: 11, color: "var(--ui-text-soft)", marginBottom: 6 }}>{productCat}</div>
        )}

        {/* Pills row: doc progress, stage age */}
        {(docPill || stage_age) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
            {docPill && (
              <span style={{ display: "inline-block", padding: "2px 6px", borderRadius: 4, fontSize: 10, fontWeight: 600, background: docPill.bg, color: docPill.color }}>
                {docPill.text}
              </span>
            )}
            {stage_age && (
              <span style={{ display: "inline-block", padding: "2px 6px", borderRadius: 4, fontSize: 10, fontWeight: 600,
                background: stage_age.warn ? "#fef3c7" : "transparent", color: stage_age.warn ? "#92400e" : "var(--ui-text-muted)", border: stage_age.warn ? "0" : "1px solid var(--ui-text-muted)" }}>
                {stage_age.label}
              </span>
            )}
          </div>
        )}

        {/* Footer: last touch */}
        {lastTouch && (
          <div style={{ fontSize: 10, color: "var(--ui-text-soft)" }}>{lastTouch}</div>
        )}
      </div>

      {/* BF_PORTAL_FRAUD_HOLD_v34 - why this file is parked, and the way back. */}
      {isParkedStage(stage) && (
        <div style={{ marginTop: 2 }}>
          {card.parked_reason && (
            <div style={{ fontSize: 11, color: stage === "Fraud" ? "#b91c1c" : "var(--ui-text-muted)",
              background: "var(--ui-surface-muted)", borderRadius: 6, padding: "5px 7px", marginBottom: 6,
              whiteSpace: "pre-wrap" }}>
              {card.parked_reason}
            </div>
          )}
          <button
            disabled={busy}
            onClick={async () => {
              const back = card.parked_previous_stage || "In Review";
              if (!(await confirmAction(`Reactivate this application and return it to "${back}"?`))) return;
              onMove(card.id, back);
            }}
            style={{ ...btnBase, width: "100%", flex: "unset",
              background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)",
              color: "var(--ui-text)", textAlign: "left", paddingLeft: 8 }}>
            {"\u21ba"} Reactivate{card.parked_previous_stage ? ` to ${card.parked_previous_stage}` : ""}
          </button>
        </div>
      )}

      {/* Request Additional Steps — only on In Review or Documents Required */}
      {(stage === "In Review" || stage === "Documents Required") && (
        <button disabled={busy} onClick={() => setStepsOpen(true)}
          style={{ ...btnBase, width: "100%", flex: "unset",
            background: "#f97316" + "18", borderColor: "#f97316" + "55",
            color: "#f97316", marginBottom: 0, textAlign: "left", paddingLeft: 8 }}>
          ↗ Request additional steps
        </button>
      )}
      {stepsOpen && (
        <RequestStepsModal
          applicationId={card.id}
          applicationName={card.name}
          onClose={() => setStepsOpen(false)}
          onDone={onRefresh}
        />
      )}

      {/* Accept / Reject — only on Offer */}
      {stage === "Offer" && (
        <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
          <button disabled={busy} onClick={() => setFundOpen(true)}
            style={{ ...btnBase, background: "#15803d18", borderColor: "#15803d55", color: "#15803d" }}>
            ✓ Accept
          </button>
          <button disabled={busy} onClick={() => onMove(card.id, "Rejected")}
            style={{ ...btnBase, background: "#ef444418", borderColor: "#ef444455", color: "#ef4444" }}>
            ✗ Reject
          </button>
        </div>
      )}

      {/* BF_PORTAL_FUNDED_AMOUNT_v1 - capture the actual advance before marking Accepted. */}
      {fundOpen && (
        <div onClick={(e) => { e.stopPropagation(); setFundOpen(false); }}
          style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ background: "var(--ui-surface)", color: "var(--ui-text)", border: "1px solid var(--ui-border)", borderRadius: 12, padding: 20, width: 360 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Final amount of funding</div>
            <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginBottom: 12 }}>
              Enter the amount the lender actually advanced. Commission and revenue reporting are calculated from this.
              {typeof card.requested_amount === "number" ? <div style={{ marginTop: 4 }}>Requested: ${card.requested_amount.toLocaleString()}</div> : null}
            </div>
            <input autoFocus type="number" min="0" step="0.01" value={fundVal}
              onChange={(e) => setFundVal(e.target.value)}
              style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--ui-border)", background: "var(--ui-surface-strong)", color: "var(--ui-text)", marginBottom: 12 }} />

            {/* BF_PORTAL_FUNDED_CURRENCY_v2 */}
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Currency of funded amount</div>
            <select value={fundCurrency} onChange={(e) => setFundCurrency(e.target.value)}
              style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--ui-border)", background: "var(--ui-surface-strong)", color: "var(--ui-text)", marginBottom: 14 }}>
              <option value="CAD">CAD</option>
              <option value="USD">USD</option>
            </select>
            {fundCurrency === "USD" ? (
              <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: -8, marginBottom: 12 }}>
                Reporting converts USD to CAD at the stored rate.
              </div>
            ) : null}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" onClick={() => setFundOpen(false)} style={{ ...btnBase }}>Cancel</button>
              <button type="button" disabled={busy || fundVal.trim() === "" || !Number.isFinite(Number(fundVal)) || Number(fundVal) < 0}
                onClick={() => { setFundOpen(false); onMove(card.id, "Accepted", Number(fundVal), fundCurrency); }}
                style={{ ...btnBase, background: "#15803d18", borderColor: "#15803d55", color: "#15803d" }}>
                Confirm accept
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// BF_PORTAL_BROKER_PIPELINE_v724
export function brokerBadgeLabels(card: { broker_name?: string | null; broker_split_status?: string | null; pipeline_state?: string | null; lender_referral_status?: string | null }): string[] {
  if (!card.broker_name) return [];
  // BF_PORTAL_v827_REFERRAL_PIPELINE_CARD - a file a lender declined and sent us: review it on the card first.
  if (card.lender_referral_status) {
    const out = ["Lender referral: " + card.broker_name];
    if (card.lender_referral_status === "pending") out.push("Needs review");
    else if (String(card.pipeline_state ?? "").toLowerCase() === "draft") out.push("Waiting for client");
    return out;
  }
  const out = ["From " + card.broker_name];
  if (String(card.pipeline_state ?? "").toLowerCase() === "draft") out.push("Waiting for client");
  const split = card.broker_split_status;
  out.push(split === "accepted" ? "Split agreed" : split === "countered" ? "Broker countered" : split === "proposed" ? "Split proposed" : "No split yet");
  return out;
}

function BrokerBadges({ card }: { card: { broker_name?: string | null; broker_split_status?: string | null; pipeline_state?: string | null; lender_referral_status?: string | null } }) {
  return (
    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }} data-testid="broker-badges">
      {brokerBadgeLabels(card).map((label) => (
        <span key={label} style={{ fontSize: 10, fontWeight: 600, padding: "1px 6px", borderRadius: 999, border: "1px solid var(--ui-border)", background: label === "Split agreed" ? "#dcfce7" : label.startsWith("From ") || label.startsWith("Lender referral") ? "#e0e7ff" : label === "Needs review" ? "#fed7aa" : "#fef3c7", color: "#1f2937" }}>{label}</span>
      ))}
    </div>
  );
}
