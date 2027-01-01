// BF_PORTAL_QBO_CLIENT_INVOICE_v1 - Settings -> QuickBooks, once connected: the wire instructions printed on the emailed
// invoice, the bank account wires are deposited to (read from QuickBooks), and the days the client has to pay.
import { useEffect, useState, type CSSProperties } from "react";
import { quickbooksApi, type QboInvoiceSettings } from "./quickbooksApi";

const NAVY = "#0B1F3A";
const MUTED = "#475569";
const field: CSSProperties = { padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 14, color: NAVY, background: "#ffffff" };
const label: CSSProperties = { display: "grid", gap: 4, fontSize: 13, fontWeight: 600 };
const btn: CSSProperties = { background: NAVY, color: "#ffffff", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer", justifySelf: "start" };

export default function InvoiceSettings({ initial }: { initial: QboInvoiceSettings | null }) {
  const [wire, setWire] = useState(initial?.wireInstructions ?? "");
  const [account, setAccount] = useState(initial?.depositAccountId ?? "");
  const [days, setDays] = useState(String(initial?.dueDays ?? 0));
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; currency: string | null }> | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => quickbooksApi.accounts())
      .then((r) => { if (live) setAccounts(r?.accounts ?? []); })
      .catch((e) => { if (live) setAccountsError((e as Error)?.message || "Could not read the bank accounts from QuickBooks."); });
    return () => { live = false; };
  }, []);

  const save = async () => {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 0 || n > 120) { setMsg({ ok: false, text: "Days to pay must be a whole number from 0 to 120." }); return; }
    setBusy(true); setMsg(null);
    try {
      await quickbooksApi.saveSettings({ wireInstructions: wire.trim() || null, depositAccountId: account || null, dueDays: n });
      setMsg({ ok: true, text: "Invoice settings saved." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error)?.message || "Could not save the invoice settings." });
    } finally { setBusy(false); }
  };

  return (
    <div data-testid="quickbooks-invoice-settings" style={{ display: "grid", gap: 12, borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
      <strong style={{ fontSize: 15 }}>Client invoices</strong>
      <label style={label}>
        Wire instructions (printed on every invoice)
        <textarea data-testid="quickbooks-wire" rows={5} maxLength={1000} value={wire} onChange={(e) => setWire(e.target.value)}
          placeholder={"Pay by wire to 2630108 Alberta Ltd. (Boreal Financial)\nBank, transit, institution and account numbers\nPlease quote the invoice number."}
          style={{ ...field, fontFamily: "inherit", resize: "vertical" }} />
        {!wire.trim() ? <span style={{ fontWeight: 400, color: "#92400e" }}>Add these before the first deal funds, or the invoice goes out without payment details.</span> : null}
      </label>
      <label style={label}>
        Wires are deposited to
        <select data-testid="quickbooks-deposit" value={account} onChange={(e) => setAccount(e.target.value)} style={field}>
          <option value="">Undeposited Funds (match the deposit in QuickBooks later)</option>
          {(accounts ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}{a.currency ? " (" + a.currency + ")" : ""}</option>)}
        </select>
        {accountsError ? <span role="alert" style={{ fontWeight: 400, color: "#991b1b" }}>{accountsError}</span> : null}
        {accounts && accounts.length === 0 ? <span style={{ fontWeight: 400, color: MUTED }}>QuickBooks has no bank accounts yet. Link or add the bank account in QuickBooks, then reload this page.</span> : null}
      </label>
      <label style={{ ...label, maxWidth: 200 }}>
        Days to pay (0 = due the day it is issued)
        <input data-testid="quickbooks-due-days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} style={field} />
      </label>
      <button type="button" data-testid="quickbooks-invoice-save" disabled={busy} onClick={() => void save()} style={btn}>{busy ? "Saving..." : "Save invoice settings"}</button>
      {msg ? <div role="status" data-testid="quickbooks-invoice-msg" style={{ fontSize: 14, fontWeight: 600, color: msg.ok ? "#065f46" : "#991b1b" }}>{msg.text}</div> : null}
    </div>
  );
}
