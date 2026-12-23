// BF_PORTAL_v937_SOCIAL_POSTING - Marketing > Social: connect the business's social accounts, write one post and publish
// it now or schedule it to any of them, and see how each one went.
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, rawApiFetch } from "@/api";

type NetworkInfo = { key: string; label: string; provider: string; configured: boolean; settings: string[] };
type Account = { id: string; network: string; name: string; status: string; last_error: string | null };
type Result = { ok: boolean; network?: string; name?: string; url?: string | null; error?: string; note?: string; external_id?: string };
type Post = { id: string; body: string; link_url: string | null; image_url: string | null; account_ids: string[]; scheduled_at: string | null; status: string; results: Record<string, Result>; created_at: string; published_at: string | null; reshare_of?: string | null };

const STATUS: Record<string, string> = { scheduled: "Scheduled", publishing: "Posting…", published: "Posted", partial: "Posted to some", failed: "Not posted", cancelled: "Cancelled" };
const PROVIDER_LABEL: Record<string, string> = { meta: "Facebook and Instagram", threads: "Threads", linkedin: "LinkedIn", x: "X", google: "Google Business Profile", bluesky: "Bluesky" };
const LIMIT: Record<string, number> = { x: 280, bluesky: 300 };

function errText(e: unknown, fallback: string): string { return e instanceof Error && e.message && e.message !== "API_ERROR" ? e.message : fallback; }

// BF_PORTAL_v947_BROKERAGE_SETUP - "accounts" (Settings > Integrations: connect and disconnect) or "post" (Marketing >
// Social: pick accounts and post). Connecting the brokerage's accounts is set-up, so it is not on the posting screen.
export default function SocialPanel({ mode = "post" }: { mode?: "accounts" | "post" }) {
  const setup = mode === "accounts";
  const [networks, setNetworks] = useState<NetworkInfo[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [ready, setReady] = useState(true);
  const [posts, setPosts] = useState<Post[]>([]);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("social") === "connected") return { ok: true, text: "Connected." };
    if (q.get("social") === "error") return { ok: false, text: `The connection didn't finish. ${q.get("why") ?? ""}`.trim() };
    return null;
  });
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [image, setImage] = useState("");
  const [preview, setPreview] = useState("");
  // BF_PORTAL_v951_SOCIAL_LINK_PREVIEW - the linked article's picture and headline are read when the link is entered.
  const [article, setArticle] = useState<{ state: "idle" | "reading" | "found" | "none"; title?: string | null; site?: string | null; text?: string }>({ state: "idle" });
  const [imageFromLink, setImageFromLink] = useState(false);
  // BF_PORTAL_SOCIAL_HEADLINE_v1 - the article's headline and summary, shown (and editable) as LinkedIn's card under the message.
  const [headline, setHeadline] = useState("");
  const [summary, setSummary] = useState("");
  const readLink = async (raw: string) => {
    const url = raw.trim();
    if (!/^https:\/\/\S+\.\S+/i.test(url)) { setArticle({ state: "idle" }); return; }
    setArticle({ state: "reading" });
    try {
      const r = await api.get<{ preview?: { title?: string | null; description?: string | null; site?: string | null; image_url?: string | null } }>(`/api/social/link-preview?url=${encodeURIComponent(url)}`);
      const p = r?.preview;
      setHeadline(p?.title ?? ""); setSummary(p?.description ?? "");
      if (p?.image_url && (!image || imageFromLink)) { setImage(p.image_url); setPreview(p.image_url); setImageFromLink(true); }
      setArticle(p?.image_url ? { state: "found", title: p.title ?? null, site: p.site ?? null } : { state: "none", title: p?.title ?? null, text: "That page has no picture to use. You can add one yourself." });
    } catch (e) { setArticle({ state: "none", text: errText(e, "The article's picture could not be read. You can add one yourself.") }); }
  };
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [bsky, setBsky] = useState({ handle: "", pw: "", open: false });

  const load = useCallback(async () => {
    try {
      const a = await api.get<{ networks: NetworkInfo[]; accounts: Account[]; ready: boolean }>("/api/social/accounts");
      setNetworks(a?.networks ?? []); setAccounts(a?.accounts ?? []); setReady(a?.ready !== false);
      const p = await api.get<{ posts: Post[] }>("/api/social/posts");
      setPosts(p?.posts ?? []);
    } catch (e) { setNote({ ok: false, text: errText(e, "Could not load social accounts.") }); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // Review fix: while a post is scheduled or going out, check again every 30 seconds so its result shows here.
  const waiting = posts.some((p) => p.status === "scheduled" || p.status === "publishing");
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => { void load(); }, 30_000);
    return () => clearInterval(t);
  }, [waiting, load]);

  const providers = useMemo(() => {
    const seen = new Map<string, boolean>();
    for (const n of networks) seen.set(n.provider, n.configured);
    return [...seen.entries()];
  }, [networks]);
  const nameOf = (id: string) => { const a = accounts.find((x) => x.id === id); return a ? `${networks.find((n) => n.key === a.network)?.label ?? a.network} ${a.name}` : "Removed account"; };
  const pickedAccounts = accounts.filter((a) => picked.has(a.id));
  const tooLong = pickedAccounts.filter((a) => { const max = LIMIT[a.network]; return Boolean(max) && body.length + (link ? link.length + 2 : 0) > (max ?? 0); });
  const needsPicture = pickedAccounts.some((a) => a.network === "instagram") && !image;

  const connect = async (provider: string) => {
    if (provider === "bluesky") { setBsky((b) => ({ ...b, open: true })); return; }
    try { const r = await api.post<{ url: string }>(`/api/social/connect/${provider}`, {}); if (r?.url) window.location.assign(r.url); }
    catch (e) { setNote({ ok: false, text: errText(e, "Could not start the connection.") }); }
  };
  const connectBluesky = async () => {
    setBusy(true);
    try { await api.post("/api/social/connect/bluesky", { handle: bsky.handle, appPassword: bsky.pw }); setBsky({ handle: "", pw: "", open: false }); setNote({ ok: true, text: "Bluesky connected." }); await load(); }
    catch (e) { setNote({ ok: false, text: errText(e, "Bluesky did not connect.") }); }
    finally { setBusy(false); }
  };
  const disconnect = async (a: Account) => {
    try { await api.delete(`/api/social/accounts/${a.id}`); setPicked((s) => { const n = new Set(s); n.delete(a.id); return n; }); await load(); }
    catch (e) { setNote({ ok: false, text: errText(e, "Could not disconnect.") }); }
  };
  const uploadPicture = async (f: File) => {
    const fd = new FormData(); fd.append("file", f);
    setBusy(true);
    try {
      const res = await rawApiFetch("/api/social/media", { method: "POST", body: fd });
      const j = (await res.json().catch(() => ({}))) as { url?: string; preview?: string; message?: string };
      if (!res.ok || !j.url) throw new Error(j.message ?? "The picture did not upload.");
      setImage(j.url); setPreview(j.preview ?? (j.url.startsWith("http") ? j.url : "")); setImageFromLink(false);
    } catch (e) { setNote({ ok: false, text: errText(e, "The picture did not upload.") }); }
    finally { setBusy(false); }
  };
  const send = async () => {
    setBusy(true); setNote(null);
    try {
      const r = await api.post<{ post: Post }>("/api/social/posts", { body, link_url: link || null, image_url: image || null, ...(link ? { link_title: headline.trim() || null, link_description: summary.trim() || null } : {}), account_ids: [...picked], scheduled_at: when ? new Date(when).toISOString() : null });
      const p = r?.post;
      if (p?.status === "scheduled") setNote({ ok: true, text: `Scheduled for ${new Date(p.scheduled_at!).toLocaleString()}.` });
      else if (p?.status === "published") setNote({ ok: true, text: "Posted to every account." });
      else setNote({ ok: false, text: "Some accounts did not take it. See the list below." });
      setBody(""); setLink(""); setImage(""); setPreview(""); setWhen(""); setHeadline(""); setSummary("");
      await load();
    } catch (e) { setNote({ ok: false, text: errText(e, "The post did not go out.") }); }
    finally { setBusy(false); }
  };
  // BF_PORTAL_LINKEDIN_MORE_v1 (5) - Maya drafts posts to review and change before posting.
  const [maya, setMaya] = useState<{ kind: string; notes: string; link: string; busy: boolean; drafts: string[]; error: string | null }>({ kind: "funded", notes: "", link: "", busy: false, drafts: [], error: null });
  const draft = async () => {
    setMaya((m) => ({ ...m, busy: true, error: null, drafts: [] }));
    try {
      const r = await api.post<{ drafts: string[] }>("/api/social/drafts", { kind: maya.kind, notes: maya.notes, link: maya.link });
      setMaya((m) => ({ ...m, busy: false, drafts: r?.drafts ?? [] }));
    } catch (e) { setMaya((m) => ({ ...m, busy: false, error: errText(e, "Maya could not write drafts right now.") })); }
  };
  // BF_PORTAL_LINKEDIN_MORE_v1 (4) - share a company post on staff members' own LinkedIn profiles.
  const profiles = accounts.filter((a) => a.network === "linkedin" && !/\(page\)\s*$/.test(a.name));
  const [share, setShare] = useState<{ postId: string; picked: Set<string>; text: string; busy: boolean } | null>(null);
  const canShare = (p: Post) => Object.entries(p.results ?? {}).some(([id, r]) => r?.ok && r.network === "linkedin" && /^urn:li:(share|ugcPost):/.test(String(r.external_id ?? "")) && /\(page\)\s*$/.test(accounts.find((a) => a.id === id)?.name ?? ""));
  // BF_PORTAL_SOCIAL_HIDE_SHARED_v1 - profiles that already carry this post (posted directly, or shared before).
  const notYetShared = (p: Post) => {
    const urns = Object.values(p.results ?? {}).filter((r) => r?.ok && r.external_id).map((r) => String(r.external_id));
    const done = new Set(Object.entries(p.results ?? {}).filter(([, r]) => r?.ok).map(([id]) => id));
    for (const q of posts) if (q.reshare_of && urns.includes(q.reshare_of)) for (const [id, r] of Object.entries(q.results ?? {})) if (r?.ok) done.add(id);
    return profiles.filter((a) => !done.has(a.id));
  };
  const doShare = async () => {
    if (!share) return;
    setShare({ ...share, busy: true });
    try {
      const r = await api.post<{ post: Post }>(`/api/social/posts/${share.postId}/reshare`, { account_ids: [...share.picked], body: share.text });
      setNote(r?.post?.status === "published" ? { ok: true, text: "Shared on the chosen profiles." } : { ok: false, text: "Some profiles did not take the share. See the list below." });
      setShare(null); await load();
    } catch (e) { setNote({ ok: false, text: errText(e, "The share did not go out.") }); setShare((s) => (s ? { ...s, busy: false } : s)); }
  };
  // BF_PORTAL_SOCIAL_RETRY_v1 (Dec 23) - a post that did not go out can be sent again.
  const retry = async (p: Post) => { try { await api.post(`/api/social/posts/${p.id}/retry`, {}); await load(); setNote({ ok: true, text: "Sent again." }); } catch (e) { setNote({ ok: false, text: errText(e, "Could not send it again.") }); } };
  const cancel = async (p: Post) => { try { await api.delete(`/api/social/posts/${p.id}`); await load(); } catch (e) { setNote({ ok: false, text: errText(e, "Could not cancel.") }); } };

  return (
    <div data-testid="social-panel" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {note ? <div role={note.ok ? "status" : "alert"} style={{ padding: 10, borderRadius: 8, border: `1px solid ${note.ok ? "#86efac" : "#fca5a5"}`, background: note.ok ? "#f0fdf4" : "#fef2f2", color: note.ok ? "#14532d" : "#7f1d1d" }}>{note.text}</div> : null}
      {!ready ? <div role="alert" style={{ color: "var(--ui-text)" }}>Social posting is not switched on for the server yet.</div> : null}

      <section className="ui-card" style={{ padding: 16 }}>
        <h3 style={{ margin: "0 0 8px" }}>{setup ? "Connected accounts" : "Post to"}</h3>
        {accounts.length === 0 ? <p style={{ color: "var(--ui-text-muted)", margin: "0 0 8px" }}>{setup ? "No accounts connected yet." : <>No accounts connected yet. The owner connects them in <a href="/settings/social-accounts">Settings &gt; Integrations</a>.</>}</p> : (
          <ul style={{ listStyle: "none", margin: "0 0 12px", padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
            {accounts.map((a) => (
              <li key={a.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <label style={{ display: "flex", gap: 6, alignItems: "center", flex: 1, minWidth: 220 }}>
                  {setup ? null : <input type="checkbox" checked={picked.has(a.id)} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(a.id); else n.delete(a.id); return n; })} />}
                  <strong>{networks.find((n) => n.key === a.network)?.label ?? a.network}</strong> {a.name}
                </label>
                {a.status === "needs_reconnect" ? <span style={{ color: "#b45309", fontSize: 13 }}>Connect again{a.last_error ? `: ${a.last_error}` : ""}</span> : null}
                {setup ? <button type="button" className="ui-button ui-button--secondary" onClick={() => void disconnect(a)}>Disconnect</button> : null}
              </li>
            ))}
          </ul>
        )}
        {setup ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {providers.map(([p, configured]) => (
            <button key={p} type="button" className="ui-button ui-button--secondary" disabled={!configured || !ready} title={configured ? undefined : "Not set up on the server yet"} onClick={() => void connect(p)} data-testid={`connect-${p}`}>
              Connect {PROVIDER_LABEL[p] ?? p}{configured ? "" : " (not set up yet)"}
            </button>
          ))}
        </div> : null}
        {setup && providers.some(([p]) => p === "linkedin") ? <p style={{ fontSize: 13, color: "var(--ui-text-muted)", margin: "8px 0 0" }}>Each staff member can sign in here with their own LinkedIn (Connect LinkedIn) so company posts can be shared to their profile from Marketing &gt; Social.</p> : null}{/* BF_PORTAL_LINKEDIN_MORE_v1 */}
        {bsky.open ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", fontSize: 13 }}>Bluesky handle<input value={bsky.handle} onChange={(e) => setBsky((b) => ({ ...b, handle: e.target.value }))} placeholder="yourname.bsky.social" /></label>
            <label style={{ display: "flex", flexDirection: "column", fontSize: 13 }}>App password<input type="password" value={bsky.pw} onChange={(e) => setBsky((b) => ({ ...b, pw: e.target.value }))} /></label>
            <button type="button" className="ui-button ui-button--primary" disabled={busy || !bsky.handle || !bsky.pw} onClick={() => void connectBluesky()}>Connect</button>
            <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>Make an app password in Bluesky: Settings &gt; Privacy and security &gt; App passwords.</span>
          </div>
        ) : null}
      </section>

      {setup ? null : <>
      <section className="ui-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <h3 style={{ margin: 0 }}>New post</h3>
        <div data-testid="maya-drafts" style={{ border: "1px dashed var(--ui-border)", borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", fontSize: 13 }}>Draft with Maya
              <select value={maya.kind} onChange={(e) => setMaya((m) => ({ ...m, kind: e.target.value, drafts: [] }))} aria-label="What the post is about">
                <option value="funded">A deal we funded (no client names)</option>
                <option value="rates">News, e.g. a Bank of Canada rate change</option>
                <option value="pgi">Personal guarantee insurance explained</option>
                <option value="custom">Something else (write notes)</option>
              </select>
            </label>
            {maya.kind === "rates" ? <label style={{ display: "flex", flexDirection: "column", fontSize: 13, flex: 1, minWidth: 220 }}>Article link<input value={maya.link} onChange={(e) => setMaya((m) => ({ ...m, link: e.target.value }))} placeholder="https://" /></label> : null}
            <label style={{ display: "flex", flexDirection: "column", fontSize: 13, flex: 2, minWidth: 220 }}>Notes (optional)<input value={maya.notes} onChange={(e) => setMaya((m) => ({ ...m, notes: e.target.value }))} placeholder="Anything Maya should say or avoid" /></label>
            <button type="button" className="ui-button ui-button--secondary" disabled={maya.busy} onClick={() => void draft()}>{maya.busy ? "Writing..." : "Write drafts"}</button>
          </div>
          {maya.error ? <span role="alert" style={{ color: "#b91c1c", fontSize: 13 }}>{maya.error}</span> : null}
          {maya.drafts.map((d, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", borderTop: "1px solid var(--ui-border)", paddingTop: 6 }}>
              <div style={{ whiteSpace: "pre-wrap", fontSize: 13, flex: 1 }}>{d}</div>
              <button type="button" className="ui-button ui-button--secondary" onClick={() => setBody(d)}>Use this</button>
            </div>
          ))}
          {maya.drafts.length ? <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>Check every draft before posting. Maya can get facts wrong.</span> : null}
        </div>
        <label style={{ display: "flex", flexDirection: "column", fontSize: 13 }}>{link ? "Your message (shows above the article)" : "Post"}
          <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} data-testid="social-body" />
        </label>
        <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{body.length} characters</span>
        <label style={{ display: "flex", flexDirection: "column", fontSize: 13 }}>Link (optional)<input value={link} onChange={(e) => setLink(e.target.value)} onBlur={(e) => void readLink(e.target.value)} onPaste={(e) => { const t = e.clipboardData?.getData("text") ?? ""; if (t) window.setTimeout(() => void readLink(t), 0); }} placeholder="https://" data-testid="social-link" /></label>
        {article.state === "reading" ? <span role="status" style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>Reading the article's picture...</span> : null}
        {article.state === "found" ? <span role="status" data-testid="social-link-found" style={{ fontSize: 13, color: "var(--ui-text)" }}>Picture taken from the article{article.title ? `: "${article.title}"` : ""}{article.site ? ` (${article.site})` : ""}. Remove or change it below if you want another.</span> : null}
        {article.state === "none" ? <span role="status" data-testid="social-link-none" style={{ fontSize: 13, color: "#b45309" }}>{article.text}</span> : null}
        {link && article.state !== "idle" && article.state !== "reading" ? (
          <div data-testid="social-article-card" style={{ border: "1px solid var(--ui-border, #d0d7de)", borderRadius: 8, overflow: "hidden", maxWidth: 520 }}>
            {preview ? <img src={preview} alt="" style={{ width: "100%", maxHeight: 220, objectFit: "cover", display: "block" }} /> : null}
            <div style={{ padding: 10, display: "grid", gap: 6 }}>
              <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>How the article shows under your message{article.site ? ` (${article.site})` : ""}</span>
              <input aria-label="Article headline" data-testid="social-headline" value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Headline" style={{ fontWeight: 600 }} />
              <input aria-label="Article summary" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Summary (optional)" style={{ fontSize: 13 }} />
            </div>
          </div>
        ) : null}
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label className="ui-button ui-button--secondary" style={{ cursor: "pointer" }}>{image ? "Change picture" : "Add a picture"}
            <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadPicture(f); }} />
          </label>
          {image ? <>{preview ? <img src={preview} alt="" style={{ height: 48, borderRadius: 6 }} /> : <span style={{ fontSize: 13 }}>Picture added</span>}<button type="button" className="ui-button ui-button--secondary" onClick={() => { setImage(""); setPreview(""); setImageFromLink(false); }}>Remove picture</button></> : null}
        </div>
        <label style={{ display: "flex", flexDirection: "column", fontSize: 13, maxWidth: 260 }}>Schedule (leave empty to post now)
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </label>
        {tooLong.length ? <p role="alert" style={{ margin: 0, color: "#b45309", fontSize: 13 }}>Too long for {tooLong.map((a) => networks.find((n) => n.key === a.network)?.label).join(" and ")}: it will be cut off there.</p> : null}
        {needsPicture ? <p role="alert" style={{ margin: 0, color: "#b45309", fontSize: 13 }}>Instagram needs a picture.</p> : null}
        <div>
          <button type="button" className="ui-button ui-button--primary" data-testid="social-send" disabled={busy || !body.trim() || picked.size === 0 || needsPicture} onClick={() => void send()}>
            {busy ? "Working…" : picked.size === 0 ? "Tick an account to post" : when ? `Schedule to ${picked.size} account${picked.size === 1 ? "" : "s"}` : `Post to ${picked.size} account${picked.size === 1 ? "" : "s"}`}
          </button>
          {picked.size === 0 ? <span style={{ marginLeft: 10, fontSize: 13, color: "var(--ui-text-muted)" }}>Tick the accounts to post to above.</span> : null}
        </div>
      </section>

      <section className="ui-card" style={{ padding: 16 }}>
        <h3 style={{ margin: "0 0 8px" }}>Posts</h3>
        {posts.length === 0 ? <p style={{ color: "var(--ui-text-muted)", margin: 0 }}>Nothing posted yet.</p> : posts.map((p) => (
          <div key={p.id} style={{ borderTop: "1px solid var(--ui-border)", padding: "10px 0" }} data-testid={`social-post-${p.id}`}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <strong>{STATUS[p.status] ?? p.status}</strong>
              <span style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>{new Date(p.scheduled_at ?? p.published_at ?? p.created_at).toLocaleString()}</span>
              {p.status === "scheduled" ? <button type="button" className="ui-button ui-button--secondary" onClick={() => void cancel(p)}>Cancel</button> : null}
              {p.status === "failed" ? <button type="button" className="ui-button ui-button--secondary" data-testid="social-retry" onClick={() => void retry(p)}>Try again</button> : null}
              {canShare(p) && notYetShared(p).length ? <button type="button" className="ui-button ui-button--secondary" onClick={() => setShare({ postId: p.id, picked: new Set(), text: "", busy: false })}>Share to profiles</button> : null}
            </div>
            <div style={{ whiteSpace: "pre-wrap", margin: "4px 0" }}>{p.body}</div>
            {share?.postId === p.id ? (
              <div data-testid="share-to-profiles" style={{ border: "1px solid var(--ui-border)", borderRadius: 8, padding: 10, margin: "6px 0", display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontSize: 13 }}>Share this LinkedIn post on:</span>
                {(posts.find((x) => x.id === share.postId) ? notYetShared(posts.find((x) => x.id === share.postId)!) : profiles).map((a) => (
                  <label key={a.id} style={{ fontSize: 13, display: "flex", gap: 6 }}>
                    <input type="checkbox" checked={share.picked.has(a.id)} onChange={(e) => setShare((s) => { if (!s) return s; const n = new Set(s.picked); if (e.target.checked) n.add(a.id); else n.delete(a.id); return { ...s, picked: n }; })} />
                    {a.name}
                  </label>
                ))}
                <input value={share.text} onChange={(e) => setShare((s) => (s ? { ...s, text: e.target.value } : s))} placeholder="A few words of your own (optional)" />
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="ui-button ui-button--primary" disabled={share.busy || share.picked.size === 0} onClick={() => void doShare()}>{share.busy ? "Sharing..." : `Share to ${share.picked.size}`}</button>
                  <button type="button" className="ui-button ui-button--secondary" onClick={() => setShare(null)}>Cancel</button>
                </div>
              </div>
            ) : null}
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
              {p.account_ids.map((id) => {
                const r = p.results?.[id];
                return (
                  <li key={id}>
                    {nameOf(id)}: {!r ? (p.status === "scheduled" ? "waiting" : "…") : r.ok ? (r.url ? <a href={r.url} target="_blank" rel="noreferrer">posted</a> : "posted") : <span style={{ color: "#b91c1c" }}>{r.error}</span>}{r?.ok && r.note ? <span style={{ color: "var(--ui-text-muted)" }}> ({r.note})</span> : null}{/* BF_PORTAL_SOCIAL_PICTURE_NOTE_v1 */}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
      </>}
    </div>
  );
}
