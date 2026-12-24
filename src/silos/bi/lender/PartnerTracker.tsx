// BF_PORTAL_PARTNER_TRACKER_v1 - BI Lenders: every lender or bank on its way to selling PGI. The outreach funnel before
// sign-up, then each signed partner's stage (signed, trained, first referral, active, quiet), days there and next step.
// "Trained" is ticked here (BI-Server POST /admin/lenders/:id/trained).
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { biLendersApi } from "@/api/biLenders";

export type Partner = { id: string; company_name: string; contact_full_name: string | null; stage: string; next_step: string; days_in_stage: number | null; referrals_total: number; referrals_90d: number; policies: number; trained_at: string | null };
export type Tracker = { funnel: Record<string, number>; partners: Partner[] };

export const FUNNEL: Array<[string, string]> = [["replied", "Replied"], ["initial_call", "Call"], ["demo", "Demo"], ["signed", "Signed"], ["trained", "Trained"], ["first_referral", "First referral"], ["active", "Active"], ["quiet", "Quiet"]];
const LABEL: Record<string, string> = Object.fromEntries(FUNNEL);

export default function PartnerTracker() {
  const [data, setData] = useState<Tracker | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    biLendersApi.partnerTracker().then((d) => { setData(d); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  const tick = async (p: Partner) => {
    try { await biLendersApi.setTrained(p.id, !p.trained_at); load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
  };
  if (failed) return <div role="alert" className="text-white/60 mb-6">Could not load the partner tracker.</div>;
  if (!data) return null;
  return (
    <div data-testid="partner-tracker" className="mb-6">
      <h3 className="text-xl font-semibold mb-3">Partner tracker</h3>
      <div className="flex flex-wrap gap-2 mb-4">
        {FUNNEL.map(([k, label]) => (
          <div key={k} className="rounded-lg border border-card bg-brand-surface px-3 py-2 text-center" style={{ minWidth: 92 }}>
            <div className="text-2xl font-semibold">{data.funnel[k] ?? 0}</div>
            <div className="text-xs text-white/60">{label}</div>
          </div>
        ))}
      </div>
      {data.partners.length > 0 && (
        <div className="rounded-xl border border-card bg-brand-surface overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-white/60">
              <tr><th className="px-4 py-2">Partner</th><th className="px-4 py-2">Stage</th><th className="px-4 py-2">Days there</th><th className="px-4 py-2">Referrals (90 days)</th><th className="px-4 py-2">Next step</th><th className="px-4 py-2">Trained</th></tr>
            </thead>
            <tbody>
              {data.partners.map((p) => (
                <tr key={p.id} className="border-t border-white/5">
                  <td className="px-4 py-2"><strong>{p.company_name}</strong>{p.contact_full_name ? <div className="text-xs text-white/60">{p.contact_full_name}</div> : null}</td>
                  <td className="px-4 py-2">{LABEL[p.stage] ?? p.stage}</td>
                  <td className="px-4 py-2">{p.days_in_stage ?? "-"}</td>
                  <td className="px-4 py-2">{p.referrals_90d} of {p.referrals_total}{p.policies ? ` (${p.policies} bound)` : ""}</td>
                  <td className="px-4 py-2">{p.next_step}</td>
                  <td className="px-4 py-2"><input type="checkbox" aria-label={`${p.company_name} trained`} checked={Boolean(p.trained_at)} onChange={() => void tick(p)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
