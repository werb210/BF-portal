// BF_PORTAL_OUTLOOK_ADDIN_v1 (Todd 2026-12-01) - the Boreal CRM sidebar in Outlook. Shows the sender's CRM card from
// every silo the staff member uses (GET /api/crm/outlook-card), with a link into the portal, or a button to add the
// sender as a contact. Staff sign in once with their phone and text code (the portal's own sign-in); the session is
// kept in this add-in and refreshed like the portal's.
(function () {
  "use strict";
  var API = "https://server.boreal.financial";
  var BI_API = "https://bi-server-cse0apamgkheb9d5.canadacentral-01.azurewebsites.net"; // BI contacts live in BI-Server
  var PORTAL = "https://staff.boreal.financial";
  var KEY = "boreal.outlook.auth";
  var TEAM = /@(boreal\.(financial|insure)|keystonecrm\.online)$/;
  var app = document.getElementById("app");

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function readAuth() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function saveAuth(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* storage blocked: sign in each time */ } }
  function clearAuth() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }
  function render(html) { app.innerHTML = html; }

  async function call(path, opts, retried) {
    var auth = readAuth();
    var headers = Object.assign({ "Content-Type": "application/json" }, (opts && opts.headers) || {});
    if (auth && auth.token) headers.Authorization = "Bearer " + auth.token;
    var r = await fetch((/^https:/.test(path) ? "" : API) + path, Object.assign({}, opts || {}, { headers: headers }));
    if (r.status === 401 && !retried && auth && auth.refreshToken) {
      var rr = await fetch(API + "/api/auth/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken: auth.refreshToken }) });
      if (rr.ok) {
        var j = await rr.json(); var d = j.data || j;
        saveAuth({ token: d.token, refreshToken: d.refreshToken || auth.refreshToken });
        return call(path, opts, true);
      }
      clearAuth();
    }
    if (r.status === 401) { clearAuth(); throw new Error("signin"); }
    var text = await r.text();
    var body = text ? JSON.parse(text) : {};
    if (!r.ok) throw new Error((body && (body.message || (body.error && body.error.message) || body.error)) || ("HTTP " + r.status));
    return body.data || body;
  }

  // ---------- sign in (phone + text code) ----------
  function showSignIn(message) {
    render(
      '<div class="card"><div class="name">Sign in</div><p class="muted">Use the phone number you sign in to the Boreal portal with. We will text you a code.</p>' +
      '<label class="muted" for="ph">Mobile number</label><input id="ph" type="tel" autocomplete="tel" placeholder="(403) 555-0100">' +
      '<button id="send">Text me a code</button>' + (message ? '<p class="err">' + esc(message) + "</p>" : "") + "</div>");
    document.getElementById("send").onclick = async function () {
      var phone = document.getElementById("ph").value.trim();
      if (!phone) return;
      this.disabled = true;
      try {
        var r = await fetch(API + "/api/auth/otp/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: phone }) });
        if (!r.ok) throw new Error("Could not send the code. Check the number.");
        showCode(phone);
      } catch (e) { showSignIn(e.message); }
    };
  }
  function showCode(phone) {
    render(
      '<div class="card"><div class="name">Enter the code</div><p class="muted">We texted a code to ' + esc(phone) + ".</p>" +
      '<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456">' +
      '<button id="go">Sign in</button> <button id="back" class="quiet">Back</button><p id="msg" class="err"></p></div>');
    document.getElementById("back").onclick = function () { showSignIn(); };
    document.getElementById("go").onclick = async function () {
      var code = document.getElementById("code").value.trim();
      try {
        var r = await fetch(API + "/api/auth/otp/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: phone, code: code }) });
        var j = await r.json().catch(function () { return {}; });
        var d = j.data || j;
        if (!r.ok || !d.token || String(d.token).indexOf(".") < 0) throw new Error("That code did not work.");
        saveAuth({ token: d.token, refreshToken: d.refreshToken || null });
        loadSender();
      } catch (e) { document.getElementById("msg").textContent = e.message; }
    };
  }

  // ---------- the card ----------
  function currentSender() {
    var item = Office.context && Office.context.mailbox && Office.context.mailbox.item;
    if (!item) return null;
    var from = item.from || item.sender;
    if (!from) return null;
    var email = String(from.emailAddress || "").toLowerCase();
    // BF_PORTAL_OUTLOOK_ADDIN_ACTIONS_v1 - an email we sent (Sent Items): look up who it went to instead.
    if (TEAM.test(email) && item.to && item.to.length) {
      var to = item.to.find(function (r) { return !TEAM.test(String(r.emailAddress || "").toLowerCase()); }) || item.to[0];
      return { email: String(to.emailAddress || "").toLowerCase(), name: to.displayName || "", outbound: true };
    }
    return { email: email, name: from.displayName || "", outbound: false };
  }
  function when(iso) { if (!iso) return "never"; var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); }
  function money(n) { var v = Number(n); return isFinite(v) && v > 0 ? "$" + v.toLocaleString() : ""; }

  async function loadSender() {
    if (!readAuth()) return showSignIn();
    var s = currentSender();
    if (!s || !s.email) return render('<p class="muted">Open an email to see the sender in the CRM.</p>');
    if (TEAM.test(s.email)) return render('<p class="muted">' + esc(s.name || s.email) + " is on the Boreal team.</p>");
    render('<p class="muted">Looking up ' + esc(s.email) + "…</p>");
    try {
      var card = await call("/api/crm/outlook-card?email=" + encodeURIComponent(s.email));
      if (card.contacts && card.contacts.length) return showContacts(card.contacts);
      showAdd(s, card.companies || [], card.silos || ["BF"]);
    } catch (e) {
      if (e.message === "signin") return showSignIn("Please sign in again.");
      render('<p class="err">' + esc(e.message) + '</p><button id="retry" class="quiet">Try again</button>');
      document.getElementById("retry").onclick = loadSender;
    }
  }

  // BF_PORTAL_OUTLOOK_ADDIN_ACTIONS_v1 (Todd 2026-12-15) - Reply, Log this email, and the PGI outreach status with
  // "Mark followed up", so a prospect's reply can be handled without leaving Outlook.
  function itemText() {
    return new Promise(function (resolve) {
      var item = Office.context.mailbox.item;
      try { item.body.getAsync(Office.CoercionType.Text, function (r) { resolve(r.status === "succeeded" ? String(r.value || "") : ""); }); }
      catch (e) { resolve(""); }
    });
  }
  async function logEmail(c, sender) {
    var item = Office.context.mailbox.item;
    var subject = String(item.subject || "").slice(0, 300);
    var text = (await itemText()).replace(/\r/g, "").trim().slice(0, 5000);
    var inbound = !(sender && sender.outbound);
    if (c.silo === "BI") {
      return call(BI_API + "/api/v1/bi/crm/outreach/contacts/" + encodeURIComponent(c.id) + "/activity", { method: "POST", body: JSON.stringify({
        event_type: "email", body: text, meta: { direction: inbound ? "inbound" : "outbound", address: sender ? sender.email : null, subject: subject, source: "outlook" },
      }) });
    }
    return call("/api/crm/contacts/" + encodeURIComponent(c.id) + "/notes", { method: "POST", headers: { "X-Silo": c.silo }, body: JSON.stringify({
      body: (inbound ? "Email received" : "Email sent") + (subject ? ": " + subject : "") + (text ? "\n\n" + text : ""),
    }) });
  }
  var STAGE = { sent: "Emailed", opened: "Opened", clicked: "Clicked", replied: "Replied", booked: "Call booked", initial_call: "Initial call", demo: "Demo", met: "Met", signed_up: "Signed up", lost: "Not interested" };
  async function pgiStatus(c, box) {
    try {
      var d = await call(BI_API + "/api/v1/bi/engagement/contacts/" + encodeURIComponent(c.id));
      var e = d.contact || d;
      var due = e.follow_up_due_at ? new Date(e.follow_up_due_at) : null;
      box.innerHTML = '<span class="muted">PGI outreach: </span><b>' + esc(STAGE[e.stage] || e.stage || "") + "</b>" +
        (e.flow_name ? ' <span class="muted">· ' + esc(e.flow_name) + "</span>" : "") +
        (due ? '<div class="muted">Follow-up ' + (due < new Date() ? "overdue since " : "due ") + esc(when(e.follow_up_due_at)) + (e.follow_up_reason ? " (" + esc(String(e.follow_up_reason).replace(/_/g, " ")) + ")" : "") + "</div>" : "") +
        (due ? '<div class="row"><button class="quiet" data-fu="1">Mark followed up</button></div>' : "");
      var b = box.querySelector("[data-fu]");
      if (b) b.onclick = async function () {
        b.disabled = true;
        try { await call(BI_API + "/api/v1/bi/engagement/contacts/" + encodeURIComponent(c.id) + "/action", { method: "POST", body: JSON.stringify({ action: "followed_up" }) }); pgiStatus(c, box); }
        catch (err) { b.disabled = false; box.insertAdjacentHTML("beforeend", '<p class="err">' + esc(err.message) + "</p>"); }
      };
    } catch (err) {
      box.innerHTML = /not_tracked|404/.test(err.message) ? '<span class="muted">Not in a PGI email flow.</span>' : "";
    }
  }

  function showContacts(list) {
    var sender = currentSender();
    render(list.map(function (c, i) {
      var apps = (c.applications || []).map(function (a) { return "<li>" + esc(a.name || "Application") + " · " + esc(String(a.pipeline_state || "").replace(/_/g, " ").toLowerCase()) + (money(a.requested_amount) ? " · " + money(a.requested_amount) : "") + "</li>"; }).join("");
      return '<div class="card"><span class="chip">' + esc(c.silo) + "</span>" + (c.lead_status ? '<span class="chip">' + esc(c.lead_status) + "</span>" : "") +
        '<div class="name row">' + esc(c.name || "(no name)") + "</div>" +
        '<div class="muted">' + esc([c.job_title, c.company].filter(Boolean).join(" · ")) + "</div>" +
        '<div class="row muted">Owner: ' + esc(c.owner || "unassigned") + " · Last activity: " + esc(when(c.last_activity_at)) + "</div>" +
        (apps ? '<div class="row"><span class="muted">Deals</span><ul>' + apps + "</ul></div>" : "") +
        (c.silo === "BI" ? '<div class="row" id="pgi-' + i + '"><span class="muted">Checking PGI outreach…</span></div>' : "") +
        '<div class="row"><a class="btn" target="_blank" rel="noopener" href="' + PORTAL + esc(c.path) + '">Open in portal</a> ' +
        '<button class="quiet" data-reply="' + i + '">Reply</button> <button class="quiet" data-log="' + i + '">Log this email</button></div>' +
        '<p class="ok" id="msg-' + i + '"></p></div>';
    }).join(""));
    list.forEach(function (c, i) {
      if (c.silo === "BI") pgiStatus(c, document.getElementById("pgi-" + i));
      document.querySelector('[data-reply="' + i + '"]').onclick = function () {
        // Outlook's own reply window: it sends from your mailbox; press "Log this email" on the sent copy to file it.
        try { Office.context.mailbox.item.displayReplyForm(""); } catch (e) { /* reading pane only */ }
      };
      document.querySelector('[data-log="' + i + '"]').onclick = async function () {
        var btn = this, msg = document.getElementById("msg-" + i);
        btn.disabled = true; msg.className = "ok"; msg.textContent = "Logging…";
        try { await logEmail(c, sender); msg.textContent = "Logged on the contact's timeline."; }
        catch (err) { btn.disabled = false; msg.className = "err"; msg.textContent = err.message === "signin" ? "Please sign in again." : err.message; }
      };
    });
  }

  function showAdd(s, companies, silos) {
    var parts = (s.name || "").trim().split(/\s+/);
    var siloOptions = silos.map(function (x) { return '<option value="' + esc(x) + '">' + esc({ BF: "Boreal Financial", BI: "Boreal Risk Management", SLF: "SLF", KS: "Keystone" }[x] || x) + "</option>"; }).join("");
    render(
      '<div class="card"><div class="name">' + esc(s.name || s.email) + '</div><div class="muted">' + esc(s.email) + " is not in the CRM.</div>" +
      (companies.length ? '<div class="row muted">Company on file: ' + companies.map(function (c) { return '<a target="_blank" rel="noopener" href="' + PORTAL + esc(c.path) + '">' + esc(c.name) + "</a>"; }).join(", ") + "</div>" : "") +
      '<div class="row"><label class="muted" for="fn">First name</label><input id="fn" value="' + esc(parts[0] || "") + '">' +
      '<label class="muted" for="ln">Last name</label><input id="ln" value="' + esc(parts.slice(1).join(" ")) + '">' +
      '<label class="muted" for="silo">Add to</label><select id="silo">' + siloOptions + "</select>" +
      '<button id="add">Add to CRM</button><p id="msg"></p></div></div>');
    document.getElementById("add").onclick = async function () {
      var silo = document.getElementById("silo").value;
      var msg = document.getElementById("msg");
      this.disabled = true;
      try {
        var first = document.getElementById("fn").value.trim(), last = document.getElementById("ln").value.trim();
        if (silo === "BI") {
          // BF_PORTAL_OUTLOOK_ADDIN_BI_v1 - a Boreal Risk Management contact is made in BI-Server, like the portal's BI CRM.
          await call(BI_API + "/api/v1/bi/crm/contacts", { method: "POST", body: JSON.stringify({
            full_name: (first + " " + last).trim() || null, email: s.email, tags: ["outlook"],
          }) });
        } else {
          await call("/api/crm/contacts", { method: "POST", headers: { "X-Silo": silo }, body: JSON.stringify({
            first_name: first, last_name: last, email: s.email, silo: silo, source: "outlook",
          }) });
        }
        msg.className = "ok"; msg.textContent = "Added.";
        setTimeout(loadSender, 600);
      } catch (e) { this.disabled = false; msg.className = "err"; msg.textContent = e.message === "signin" ? "Please sign in again." : e.message; }
    };
  }

  Office.onReady(function () {
    try { Office.context.mailbox.addHandlerAsync(Office.EventType.ItemChanged, loadSender); } catch (e) { /* not pinnable here */ }
    loadSender();
  });
})();
