// BF_PORTAL_POLICY_DOCS_v1 - BI application: add the policy papers once the policy is issued. The applicant sees them
// under "Your policy" in the Boreal Risk Management app (BI-Server POST /applications/:id/policy-documents).
import { useState } from "react";
import { rawApiFetch } from "@/api";
import { getAuthToken } from "@/lib/authToken";

export default function PolicyDocsUpload({ applicationId }: { applicationId: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setMsg(null);
    const body = new FormData();
    for (const f of Array.from(files)) body.append("files", f);
    const token = localStorage.getItem("bi_access_token") || getAuthToken();
    try {
      const res = await rawApiFetch(`/api/v1/bi/applications/${encodeURIComponent(applicationId)}/policy-documents`, { method: "POST", body, headers: token ? { Authorization: `Bearer ${token}` } : {} } as any);
      setMsg(res && (res as any).ok !== false ? "Added. The applicant can open them in the app now." : "That upload didn't go through.");
    } catch { setMsg("That upload didn't go through."); }
    finally { setBusy(false); }
  };
  return (
    <div data-testid="policy-docs-upload" className="rounded-xl border border-card bg-brand-surface p-4 mb-4">
      <div className="font-semibold mb-1">Policy documents</div>
      <div className="text-sm text-white/60 mb-2">Add the policy papers. The applicant sees them in the Boreal Risk Management app.</div>
      <input type="file" aria-label="Add policy documents" multiple accept=".pdf,.doc,.docx" disabled={busy} onChange={(e) => void upload(e.target.files)} />
      {msg && <div role="status" className="text-sm mt-2">{msg}</div>}
    </div>
  );
}
