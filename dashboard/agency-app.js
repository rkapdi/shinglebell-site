// The Agency page: an agency's owner, admins and staff connect their own Retell workspace and
// GoHighLevel, set up clients and copy what to paste where. Everything goes through the
// agency-console edge function, which checks the person's role on every call. Keys and tokens
// typed here are sent once, over HTTPS, and never come back: the page only ever shows the last 4
// characters. ?example=1 shows made-up data with nothing connected.
//
// Views: #/clients, #/clients/<id> (with its Follow-up lists panel), #/connections, #/audit, #/billing
// (owner and admin only).

import {
  auditText, billingSummary, connectResult, connectionLine, fromInput, getPath, groupItems, lastSeen, LIST_KINDS, LIST_REGIONS, listCounts, listResultLines,
  listStatus, packetText, problemText, profileGroups, readiness, scriptStatus, setPath, TIMEZONES, toInput, walkthrough, walkthroughSummary, workspaceStatus,
} from "./agency.js";

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => { $(id).hidden = !on; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const params = new URLSearchParams(location.search);
const state = { api: null, agencyId: null, data: null, cache: {} };

// ---------- talking to the console ----------

// Asks Supabase for the session on every call: sign-in tokens last an hour, and getSession()
// renews an expired one. Holding the token from page load made every action fail after an hour.
function liveApi(cfg, sb) {
  return async (action, extra = {}) => {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { location.reload(); throw new Error("Signed out. Sign in again."); }
    const res = await fetch(`${cfg.supabaseUrl}/functions/v1/agency-console`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}`, apikey: cfg.supabaseAnonKey },
      body: JSON.stringify({ action, agency_id: state.agencyId, ...extra }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Something went wrong (${res.status}).`);
    return body;
  };
}

function notice(text, tone = "") {
  const n = $("notice");
  n.textContent = text;
  n.className = `notice ${tone}`;
  n.hidden = !text;
  if (text) window.scrollTo({ top: 0, behavior: "smooth" });
}

async function act(fn, ok) {
  try {
    const r = await fn();
    if (ok) notice(typeof ok === "function" ? ok(r) : ok, "good");
    return r;
  } catch (err) {
    notice(err.message || String(err), "bad");
    return null;
  }
}

async function reload() {
  state.data = await state.api("overview");
  state.cache = {};
  $("agency-name").textContent = state.data.agency.name;
  const rb = $("role-badge");
  rb.textContent = state.data.can_edit ? state.data.agency.role : "staff · read only";
  rb.hidden = false;
  show("billing-link", state.data.can_edit);
  draw();
}

// ---------- pieces ----------

const disabled = () => (state.data.can_edit ? "" : " disabled");
const WEBHOOK_KEY_HINT = "Use the key with the Webhook badge. Any other key will let you pick agents but every call will be rejected.";
const roNote = () => (state.data.can_edit ? "" : `<p class="fine">You can look but not change things here. Ask your agency's owner or an admin.</p>`);
const opt = (value, label, selected) => `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;

// ---------- connections ----------

function renderConnections() {
  const d = state.data;
  const ws = d.workspaces.map((w) => {
    const s = workspaceStatus(w);
    return `<div class="item"><div><div class="item-title">${esc(w.name)}</div><div class="item-sub ${s.tone}">${esc(s.text)}</div>
      ${w.key_set_by ? `<div class="item-sub">Key set by ${esc(w.key_set_by)}</div>` : ""}
      <form class="form" data-form="replace" data-id="${esc(w.id)}" hidden autocomplete="off">
        <label class="full">New Retell API key: the key with the Webhook badge<input name="api_key" type="password" autocomplete="new-password" spellcheck="false" required>
          <small>${esc(WEBHOOK_KEY_HINT)}</small></label>
        <div class="row-actions full"><button class="primary" type="submit">Check and save</button><button type="button" data-act="cancel-replace">Cancel</button></div>
      </form></div>
      <div class="row-actions">
        <button type="button" data-act="check-ws" data-id="${esc(w.id)}"${w.connected ? "" : " disabled"}>Check</button>
        <button type="button" data-act="replace-ws" data-id="${esc(w.id)}"${disabled()}>${w.connected ? "Replace key" : "Add key"}</button>
        ${w.connected ? `<button type="button" class="danger" data-act="disconnect-ws" data-id="${esc(w.id)}" data-name="${esc(w.name)}"${disabled()}>Disconnect</button>` : ""}
      </div></div>`;
  }).join("");
  const g = d.ghl;
  const conns = g.connections.filter((c) => !c.parent_id).map((c) => {
    const s = connectionLine(c);
    return `<div class="item"><div><div class="item-title">${esc(c.user_type === "Company" ? "Agency-wide" : c.location_name || c.location_id)}</div><div class="item-sub ${s.tone}">${esc(s.text)}</div></div>
      <div class="row-actions">${c.status !== "revoked" ? `<button type="button" class="danger" data-act="disconnect-ghl" data-id="${esc(c.id)}"${disabled()}>Disconnect</button>` : ""}</div></div>`;
  }).join("");
  $("view").innerHTML = `<h1 class="headline">Connections</h1>
    <p class="sub">Your own Retell and GoHighLevel accounts. Keys go straight into an encrypted vault; after saving, this page only ever shows the last 4 characters.</p>
    <div class="after-head">
    <section class="panel"><div class="panel-head"><h2 class="panel-title">Retell</h2><span class="meta">${d.workspaces.length} workspace${d.workspaces.length === 1 ? "" : "s"}</span></div>
      ${roNote()}${ws || `<p class="empty">No Retell workspace connected yet.</p>`}
      <h3>Connect a Retell workspace</h3>
      <p class="fine">In Retell, open Settings > API Keys and copy the key marked with the Webhook badge. ${esc(WEBHOOK_KEY_HINT)} Retell's limit on calls at once is per workspace: one workspace per client is safest.</p>
      <form class="form" data-form="add-ws" autocomplete="off">
        <label>Name (for you)<input name="name" maxlength="60" placeholder="e.g. Frosty Air" required${disabled()}></label>
        <label>Retell API key (the one with the Webhook badge)<input name="api_key" type="password" autocomplete="new-password" spellcheck="false" required${disabled()}></label>
        <div class="row-actions full"><button class="primary" type="submit"${disabled()}>Check and save</button></div>
      </form>
    </section>
    <section class="panel"><div class="panel-head"><h2 class="panel-title">GoHighLevel</h2></div>
      ${g.oauth_available
        ? `<p class="fine">Connect once for your whole agency (or one sub-account at a time). GoHighLevel asks you to sign in and pick where to install the Shinglebell app. Then link each client to its sub-account on the client's page.</p>
           <div class="row-actions"><button class="primary" type="button" data-act="connect-ghl"${disabled()}>Connect GoHighLevel</button></div>`
        : `<p class="fine">Connect GoHighLevel isn't switched on yet. On each client's page, paste that sub-account's Private Integration token instead.</p>`}
      ${conns}
    </section></div>`;
}

// ---------- clients ----------

// Until the agency's own Retell and GoHighLevel are connected, the Clients page says so first.
function startHere() {
  const d = state.data;
  const retell = d.workspaces.some((w) => w.connected);
  const ghl = d.ghl.connections.some((g) => g.status === "active");
  if (retell && ghl) return "";
  const step = (done, text) => `<div class="check${done ? " done" : ""}"><i></i><div>${text}</div></div>`;
  return `<section class="panel"><div class="panel-head"><h2 class="panel-title">Start here</h2></div>
    <p class="fine">Connect your own accounts once. Every client you add uses them.</p>
    ${step(retell, "Add your Retell key")}${step(ghl, d.ghl.oauth_available ? "Connect GoHighLevel" : "GoHighLevel (paste a token on each client's page)")}
    <div class="row-actions"><a class="b primary" href="#/connections">Go to Connections</a></div></section>`;
}

function renderClients() {
  const d = state.data;
  const rows = d.clients.map((c) => {
    const r = readiness(c);
    return `<a class="item" href="#/clients/${esc(c.id)}"><div><div class="item-title">${esc(c.name)}${c.is_demo ? " (demo)" : ""}</div>
      <div class="item-sub">${esc(c.trade === "hvac" ? "HVAC" : "Roofing")} · ${esc(lastSeen(c))}${c.go_live_at ? " · live" : ""}</div></div>
      <span class="tag ${r.tone === "good" ? "solid" : r.tone === "bad" ? "bad" : "hot"}">${esc(r.text)}</span></a>`;
  }).join("");
  $("view").innerHTML = `<h1 class="headline">Clients</h1><p class="sub">Each client's setup, step by step. Go-live dates are set with Shinglebell.</p>
    <div class="after-head">
    ${startHere()}
    <section class="panel"><div class="panel-head"><h2 class="panel-title">Your clients</h2><span class="meta">${d.clients.length}</span></div>
      ${rows || `<p class="empty">No clients yet. Add the first one below.</p>`}</section>
    <section class="panel"><div class="panel-head"><h2 class="panel-title">Add a client</h2></div>${roNote()}${clientForm(null)}</section></div>`;
}

function clientForm(c) {
  const d = state.data;
  const tz = c?.timezone || "America/New_York";
  const tzs = TIMEZONES.some(([z]) => z === tz) ? TIMEZONES : [[tz, tz], ...TIMEZONES];
  const basics = `
    <label>Company name<input name="name" value="${esc(c?.name)}" maxlength="80" required${disabled()}></label>
    <label>Trade<select name="trade"${disabled()}>${opt("hvac", "HVAC", c?.trade === "hvac" || !c)}${opt("roofing", "Roofing", c?.trade === "roofing")}</select></label>
    <label>Time zone<select name="timezone"${disabled()}>${tzs.map(([z, n]) => opt(z, n, z === tz)).join("")}</select></label>
    <label>Office phone (texts go here)<input name="office_sms_number" value="${esc(c?.office_sms_number)}" inputmode="tel"${disabled()}></label>`;
  // A new client needs only the basics; everything that comes from Retell or GoHighLevel is set
  // on the client's own page, once it exists.
  if (!c) {
    return `<form class="form" data-form="client">${basics}
      <p class="fine full">Next you'll pick its Retell workspace, link its GoHighLevel sub-account and set up booking, step by step.</p>
      <div class="row-actions full"><button class="primary" type="submit"${disabled()}>Add client</button></div>
    </form>`;
  }
  const connected = d.workspaces.filter((w) => w.connected || w.id === c.retell_workspace_id);
  return `<form class="form" data-form="client" data-id="${esc(c.id)}">${basics}
    <h3 class="full">Retell</h3>
    ${connected.length
      ? `<label>Retell workspace<select name="retell_workspace_id"${disabled()}>${opt("", "Not yet", !c.retell_workspace_id)}${connected.map((w) => opt(w.id, w.name, w.id === c.retell_workspace_id)).join("")}</select></label>
         <p class="fine">The Retell account this client's agents live in. Then pick the agents under Agents and numbers.</p>`
      : `<input type="hidden" name="retell_workspace_id" value=""><p class="fine full">No Retell workspace connected yet. Add your Retell key under <a href="#/connections">Connections</a> first.</p>`}
    <h3 class="full">Office alerts and booking updates</h3>
    <p class="fine full">Fill these in after the Shinglebell snapshot is installed in this client's GoHighLevel sub-account. In GoHighLevel, open each workflow named below, click its Inbound Webhook trigger and copy the URL it shows.</p>
    <label class="full">Office alert link: from the workflow "SB 02 Office alert". Messages and leads for the office go here.<input name="alert_webhook_url" value="${esc(c.alert_webhook_url)}" placeholder="https://"${disabled()}></label>
    <label class="full">Booking link: from the workflow "SB 04 Booking received". Bookings, moves, cancellations and call summaries go here.<input name="ghl_booking_webhook_url" value="${esc(c.ghl_booking_webhook_url)}" placeholder="https://"${disabled()}></label>
    <label>Name in office texts<input name="alert_label" value="${esc(c.alert_label)}" maxlength="40" placeholder="Blank uses your agency's brand"${disabled()}></label>
    <div class="row-actions full"><button class="primary" type="submit"${disabled()}>Save changes</button>
      <button type="button" data-act="test-links" data-id="${esc(c.id)}"${c.alert_webhook_url || c.ghl_booking_webhook_url ? disabled() : " disabled"}>Send test messages</button></div>
    <p class="fine full">Send test messages posts one test office alert and one test booking (named "TEST from Shinglebell setup") to the saved links. Check both arrived in GoHighLevel, then delete the TEST contact.</p>
  </form>`;
}

// ---------- guided setup: profile, script, walkthrough ----------

// The three panels below redraw on their own (paint), so a "Check again" or a late answer from
// the console never wipes what someone is typing into the profile.
function paint(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

function profileField(f, profile) {
  const v = toInput(f.kind, getPath(profile, f.path));
  const name = `p:${f.path}`;
  const hint = f.hint ? `<small>For example: ${esc(f.hint)}</small>` : "";
  if (f.kind === "bool" || f.kind === "a2p") {
    return `<label class="tick full"><input type="checkbox" name="${esc(name)}" data-kind="${f.kind}"${v ? " checked" : ""}${disabled()}><span>${esc(f.label)}</span></label>`;
  }
  if (["long", "list", "windows", "qa"].includes(f.kind)) {
    const rows = f.kind === "long" ? 2 : Math.min(Math.max(String(v).split("\n").length + 1, 3), 10);
    return `<label class="full">${esc(f.label)}<textarea name="${esc(name)}" data-kind="${f.kind}" rows="${rows}"${disabled()}>${esc(v)}</textarea>${hint}</label>`;
  }
  const type = f.kind === "number" ? ` type="number" min="15" max="600"` : f.kind === "phone" ? ` type="tel" inputmode="tel"` : "";
  return `<label>${esc(f.label)}<input name="${esc(name)}" data-kind="${f.kind}"${type} value="${esc(v)}"${disabled()}>${hint}</label>`;
}

function problemsBox(problems, trade) {
  if (!problems) return "";
  if (!problems.length) return `<div class="problems good">Complete. Nothing missing.</div>`;
  return `<div class="problems"><b>${problems.length} thing${problems.length === 1 ? "" : "s"} to fill in or fix before Apply:</b><ul>${
    problems.map((p) => `<li>${esc(problemText(p, trade))}</li>`).join("")}</ul></div>`;
}

function profilePanel(c) {
  const p = state.cache[`profile:${c.id}`];
  if (!p) return `<p class="empty">Loading…</p>`;
  const groups = profileGroups(c.trade).map((g) => `<h3 class="full">${esc(g.title)}</h3>${g.fields.map((f) => profileField(f, p.profile)).join("")}`).join("");
  return `<p class="fine">Fill this in on the intake call with the client. The receptionist's script is written from it: the agent says only what is here.
      ${p.saved ? "" : "Nothing saved yet: these are the starting answers."}</p>
    ${problemsBox(p.problems, c.trade)}
    <form class="form" data-form="profile" data-id="${esc(c.id)}">${groups}
      <div class="row-actions full"><button class="primary" type="submit"${disabled()}>Save profile</button></div>
    </form>`;
}

function scriptPanel(c) {
  const pv = state.cache[`preview:${c.id}`];
  const s = scriptStatus(c.health);
  const ready = pv && pv.prompt && !pv.missing.length;
  const live = pv?.applied?.at ? (pv.applied.same_as_preview ? "Retell was last given this exact script." : "The profile changed since the last Apply.") : "";
  return `<p class="fine">Apply to Retell writes this script, the greeting, the functions and the webhook to the receptionist agent, then publishes it.
      Don't edit the script in Retell: change the business profile and apply again.</p>
    <p class="status-line ${s.tone}">${esc(s.text)}${live ? ` ${esc(live)}` : ""}</p>
    ${pv ? (pv.prompt ? `<h3>Greeting</h3><p class="fine">${esc(pv.greeting)}</p>
      <details><summary>Show the full script (${pv.prompt.length.toLocaleString("en-US")} characters)</summary><pre>${esc(pv.prompt)}</pre></details>`
      : `<p class="fine">${esc(pv.error || "The script appears once the business profile is filled in.")}</p>`) : `<p class="empty">Loading…</p>`}
    <div class="row-actions"><button class="primary" type="button" data-act="apply" data-id="${esc(c.id)}"${ready && c.receptionist_agent_id ? disabled() : " disabled"}>Apply to Retell</button></div>
    ${c.receptionist_agent_id ? "" : `<p class="fine">Link the receptionist agent under Agents and numbers first.</p>`}`;
}

function setupPanel(c) {
  const setup = state.cache[`setup:${c.id}`];
  const steps = walkthrough(setup?.checks).map((s) => `<div class="step ${s.status}"><i></i><div>
      <div class="step-title">${s.n}. ${esc(s.title)}</div>
      <div class="result">${esc(s.text)}</div>
      <small>${esc(s.what)}</small><small><b>Where:</b> ${esc(s.where)}</small></div></div>`).join("");
  const at = setup?.checked_at ? new Date(setup.checked_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
  return `<div class="panel-head"><h2 class="panel-title">Setup</h2><span class="meta">${esc(walkthroughSummary(setup?.checks).text)}</span></div>
    <p class="fine">Do these in order. Each line is checked live against Retell and GoHighLevel${at ? `, last at ${esc(at)}` : ""}.</p>
    ${steps}
    <div class="row-actions"><button type="button" data-act="recheck" data-id="${esc(c.id)}">Check again</button></div>`;
}

function loadGuided(c) {
  const fetchInto = (key, action, done) => {
    if (key in state.cache) return; // loaded, or on its way
    state.cache[key] = null;
    state.api(action, { client_id: c.id }).then((r) => {
      state.cache[key] = r;
      if (where().id === c.id) done();
    }).catch((e) => { delete state.cache[key]; notice(e.message, "bad"); });
  };
  fetchInto(`profile:${c.id}`, "profile.get", () => paint("profile-panel", profilePanel(c)));
  fetchInto(`preview:${c.id}`, "prompt.preview", () => paint("script-panel", scriptPanel(c)));
  fetchInto(`setup:${c.id}`, "client.setup", () => { paint("setup-panel", setupPanel(c)); paint("paste-list", pasteHtml(state.cache[`setup:${c.id}`])); });
}

// Forget what the guided panels showed for a client, so the next draw asks again.
function forgetGuided(id) {
  for (const k of ["profile", "preview", "setup"]) delete state.cache[`${k}:${id}`];
}

// After the setup answer arrives, the "Paste these" list is drawn from it too.
function pasteHtml(setup) {
  return setup ? groupItems(setup.items).map((g) => `<div class="group-name">${esc(g.group)}</div>${g.items.map((i) => `<div class="paste">
      <div class="label">${esc(i.label)}${i.note ? `<small>${esc(i.note)}</small>` : ""}</div><code>${esc(i.value)}</code>
      ${i.value.startsWith("••••") ? "<span></span>" : `<button type="button" class="b" data-act="copy" data-value="${esc(i.value)}" aria-label="Copy ${esc(i.label)}">Copy</button>`}</div>`).join("")}`).join("") : `<p class="empty">Loading…</p>`;
}

function profileFromForm(form) {
  const out = {};
  for (const el of form.querySelectorAll("[data-kind]")) {
    const raw = el.type === "checkbox" ? el.checked : el.value;
    setPath(out, el.name.slice(2), fromInput(el.dataset.kind, raw));
  }
  return out;
}

function renderClient(id) {
  const d = state.data;
  const c = d.clients.find((x) => x.id === id);
  if (!c) { $("view").innerHTML = `<a class="back" href="#/clients">← Clients</a><p class="empty">That client isn't one of yours.</p>`; return; }
  const res = state.cache[`res:${c.retell_workspace_id}`];
  const agentSel = (name, label, current) => `<label>${esc(label)}<select name="${name}"${disabled()}>${opt("", "None", !current)}${
    (res?.agents || (current ? [{ agent_id: current, agent_name: current }] : [])).map((a) => opt(a.agent_id, a.agent_name ? `${a.agent_name} (${a.agent_id})` : a.agent_id, a.agent_id === current)).join("")}</select></label>`;
  const numSel = (name, label, current) => `<label>${esc(label)}<select name="${name}"${disabled()}>${opt("", "None", !current)}${
    (res?.numbers || (current ? [{ phone_number: current }] : [])).map((n) => opt(n.phone_number, `${n.phone_number}${n.nickname ? ` · ${n.nickname}` : ""}`, n.phone_number === current)).join("")}</select></label>`;
  const conns = d.ghl.connections.filter((g) => g.status === "active" && !g.parent_id);
  const locs = state.cache[`locs:${c.id}`];
  const cals = state.cache[`cals:${c.id}`];
  const linked = d.ghl.connections.find((g) => g.id === c.ghl_connection_id);
  const paste = pasteHtml(state.cache[`setup:${c.id}`]);

  $("view").innerHTML = `<a class="back" href="#/clients">← Clients</a>
    <h1 class="headline">${esc(c.name)}</h1><p class="sub">${esc(lastSeen(c))}</p>
    <div class="cols"><div class="stack">
      <section class="panel"><div class="panel-head"><h2 class="panel-title">Details</h2></div>${roNote()}${clientForm(c)}</section>

      <section class="panel"><div class="panel-head"><h2 class="panel-title">Agents and numbers</h2></div>
        ${c.retell_workspace_id ? `<p class="fine">Pick the agents from this client's Retell workspace. Only agents in that workspace can be linked.</p>
        <div class="row-actions"><button type="button" data-act="load-agents" data-ws="${esc(c.retell_workspace_id)}">${res ? "Reload from Retell" : "Load from Retell"}</button></div>
        <form class="form" data-form="agents" data-id="${esc(c.id)}">
          ${agentSel("receptionist_agent_id", "Receptionist", c.receptionist_agent_id)}${agentSel("setter_agent_id", "Speed-to-lead setter", c.outbound_agent_id)}
          ${agentSel("followup_agent_id", "Estimate follow-up (only if approved)", c.followup_agent_id)}${agentSel("noshow_agent_id", "No-show rebooking (only if approved)", c.noshow_agent_id)}
          ${numSel("inbound_number", "Number the client forwards to", c.inbound_number)}${numSel("outbound_number", "Number the setter calls from", c.outbound_from_number)}
          <div class="row-actions full"><button class="primary" type="submit"${res ? disabled() : " disabled"}>Save agents and numbers</button></div>
        </form>` : `<p class="fine">Pick this client's Retell workspace under Details first.</p>`}
      </section>

      <section class="panel"><div class="panel-head"><h2 class="panel-title">Business profile</h2></div><div id="profile-panel">${profilePanel(c)}</div></section>

      <section class="panel"><div class="panel-head"><h2 class="panel-title">Script</h2></div><div id="script-panel">${scriptPanel(c)}</div></section>

      <section class="panel"><div class="panel-head"><h2 class="panel-title">GoHighLevel</h2><span class="meta">${c.ghl_location_id ? `sub-account ${esc(c.ghl_location_id)}` : "not linked"}</span></div>
        ${linked ? `<p class="fine">Linked through Connect GoHighLevel (${esc(connectionLine(linked).text)}).</p>` : ""}
        ${conns.length ? `<h3>Pick the sub-account</h3>
          <form class="form" data-form="link" data-id="${esc(c.id)}">
            <label>Connection<select name="connection_id"${disabled()}>${conns.map((g) => opt(g.id, g.user_type === "Company" ? "Agency-wide" : g.location_name || g.location_id, false)).join("")}</select></label>
            <label>Sub-account<select name="location_id"${disabled()}>${(locs || []).map((l) => opt(l.id, `${l.name || l.id}${l.address ? ` · ${l.address}` : ""}`, l.id === c.ghl_location_id)).join("") || opt("", "Press Load sub-accounts", true)}</select></label>
            <div class="row-actions full"><button type="button" data-act="load-locs" data-id="${esc(c.id)}">Load sub-accounts</button><button class="primary" type="submit"${locs ? disabled() : " disabled"}>Link</button></div>
          </form>` : ""}
        <h3>${conns.length ? "Or paste" : "Paste"} a Private Integration token</h3>
        <p class="fine">In the sub-account: Settings > Private Integrations > Create, scopes: view calendars, edit calendar events, view and edit contacts. ${c.ghl_token_last4 ? `Token saved · ends in ${esc(c.ghl_token_last4)}.` : ""}</p>
        <form class="form" data-form="pit" data-id="${esc(c.id)}" autocomplete="off">
          <label>Location ID<input name="location_id" value="${esc(c.ghl_location_id)}" spellcheck="false" required${disabled()}></label>
          <label>Token<input name="token" type="password" autocomplete="new-password" spellcheck="false" required${disabled()}></label>
          <div class="row-actions full"><button class="primary" type="submit"${disabled()}>Check and save</button>
          ${c.ghl_token_last4 ? `<button type="button" class="danger" data-act="remove-pit" data-id="${esc(c.id)}"${disabled()}>Remove token</button>` : ""}</div>
        </form>
      </section>

      <section class="panel"><div class="panel-head"><h2 class="panel-title">Calendar</h2><span class="meta">${c.calendar_provider === "ghl" ? "GoHighLevel" : "Cal.com"}</span></div>
        <p class="fine">Bookings count from one calendar only. GoHighLevel needs the sub-account linked above.</p>
        <form class="form" data-form="cal-ghl" data-id="${esc(c.id)}">
          <label>GoHighLevel calendar<select name="ghl_calendar_id"${disabled()}>${(cals || (c.ghl_calendar_id ? [{ id: c.ghl_calendar_id, name: c.ghl_calendar_id }] : [])).map((k) => opt(k.id, k.name || k.id, k.id === c.ghl_calendar_id)).join("") || opt("", "Press Load calendars", true)}</select></label>
          <label>Visit window, minutes<input name="appointment_minutes" type="number" min="15" max="600" value="${esc(c.ghl_appointment_minutes || 120)}"${disabled()}></label>
          <div class="row-actions full"><button type="button" data-act="load-cals" data-id="${esc(c.id)}">Load calendars</button><button class="primary" type="submit"${disabled()}>Use GoHighLevel</button></div>
        </form>
        <form class="form" data-form="cal-calcom" data-id="${esc(c.id)}">
          <label>Cal.com event type ID<input name="calcom_event_type_id" value="${esc(c.calcom_event_type_id)}" inputmode="numeric"${disabled()}></label>
          <div class="row-actions full"><button class="primary" type="submit"${disabled()}>Use Cal.com</button></div>
        </form>
      </section>

      <section class="panel"><div class="panel-head"><h2 class="panel-title">Follow-up lists</h2><span class="meta">Email only</span></div>
        <div id="lists-panel">${listsPanel(c)}</div></section>
    </div>
    <div class="stack">
      <section class="panel" id="setup-panel">${setupPanel(c)}</section>
      <section class="panel"><div class="panel-head"><h2 class="panel-title">Paste these</h2></div>
        <p class="fine">Each line goes where its heading says. Lines with a secret open only this client: don't post them anywhere public.</p>
        <div id="paste-list">${paste}</div>
        <div class="row-actions">
          <button type="button" data-act="rotate" data-which="form_key" data-id="${esc(c.id)}"${disabled()}>New form key</button>
          <button type="button" data-act="rotate" data-which="ghl_secret" data-id="${esc(c.id)}"${disabled()}>New GoHighLevel secret</button>
          <button type="button" data-act="rotate" data-which="calcom_secret" data-id="${esc(c.id)}"${disabled()}>New Cal.com secret</button>
        </div>
        <p class="fine">A new secret stops the old one at once: paste the new lines straight away.</p>
      </section>
    </div></div>`;
  loadGuided(c);
  loadLists(c);
}


// ---------- follow-up lists ----------

function loadLists(c, force = false) {
  const key = `lists:${c.id}`;
  if (force) delete state.cache[key];
  if (key in state.cache) return;
  state.cache[key] = null;
  state.api("lists.list", { client_id: c.id }).then((r) => {
    state.cache[key] = r;
    if (where().id === c.id) paint("lists-panel", listsPanel(c));
  }).catch((e) => { delete state.cache[key]; notice(e.message, "bad"); });
}

function listItem(l, d) {
  const s = listStatus(l, d.can_start);
  const counts = listCounts(l);
  const res = state.cache[`list-results:${l.id}`];
  const kind = (LIST_KINDS.find(([k]) => k === l.kind) || [l.kind, l.kind])[1];
  const region = (LIST_REGIONS.find(([k]) => k === l.region) || [l.region, l.region])[1];
  const live = !["stopped", "done"].includes(l.status);
  const btn = (act, label, on = true, cls = "") => `<button type="button"${cls ? ` class="${cls}"` : ""} data-act="${act}" data-id="${esc(l.id)}"${on ? "" : " disabled"}>${esc(label)}</button>`;
  const ul = (items) => `<ul class="list-lines">${items.map((i) => `<li><span>${esc(i.label)}</span><span class="n">${esc(i.n)}</span></li>`).join("")}</ul>`;
  return `<div class="list-item">
    <div class="list-head"><div><div class="item-title">${esc(l.name)}</div>
      <div class="item-sub">Tag ${esc(l.ghl_tag)} · ${esc(kind)} · ${esc(region)}</div></div>
      <span class="tag ${s.tone === "good" ? "solid" : s.tone === "bad" ? "bad" : "hot"}">${esc(s.text)}</span></div>
    <p class="fine">${esc(s.next)}${l.signoff_at ? ` Signed off by ${esc(l.signoff_by)} on ${esc(new Date(l.signoff_at).toLocaleDateString("en-US", { dateStyle: "medium" }))}.` : ""}</p>
    ${counts ? `<p>${esc(counts.summary)}</p><div class="list-counts">
        <div><h4>Consent table row</h4>${ul(counts.rows)}</div>
        <div><h4>Left out</h4>${counts.excluded.length ? ul(counts.excluded) : `<p class="fine">Nobody.</p>`}</div></div>
      <p class="fine">${esc(counts.note)} In GoHighLevel, people left out carry the tag reactivation-excluded and the reason in sb_exclusion_reason.</p>` : ""}
    ${res ? `<ul class="list-results">${listResultLines(res.results).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${l.keep_until ? `<p class="fine">The list's contact rows are deleted on ${esc(l.keep_until)}. Opt-outs are kept.</p>` : ""}
    <div class="row-actions">
      ${["draft", "checked", "waiting_signoff", "signed_off"].includes(l.status) ? btn("list-check", l.status === "draft" ? "Check" : "Check again", d.can_edit) : ""}
      ${l.packet ? btn("list-packet", "Download for the lawyer") : ""}
      ${l.status === "signed_off" ? btn("list-start", "Start", d.can_start, "primary") : ""}
      ${l.released_from ? btn("list-results", res ? "Refresh results" : "Results") : ""}
      ${live ? btn("list-stop", "Stop", d.can_edit, "danger") : ""}
    </div></div>`;
}

function listsPanel(c) {
  const d = state.cache[`lists:${c.id}`];
  if (!d) return `<p class="empty">Loading…</p>`;
  const form = d.can_edit ? `<h3>New list</h3>
    <p class="fine">First import the contacts into this client's sub-account with GoHighLevel's import, mapping the sb_ fields and adding one new tag. Then type that tag here.</p>
    <form class="form" data-form="list-create" data-id="${esc(c.id)}">
      <label>Name (for you)<input name="name" maxlength="80" placeholder="e.g. Old leads 2024-25" required></label>
      <label>Tag used on import<input name="ghl_tag" maxlength="64" placeholder="e.g. sb-list-2027-01" spellcheck="false" required></label>
      <label>Who is on it<select name="kind">${LIST_KINDS.map(([k, n]) => opt(k, n, k === "old_leads")).join("")}</select></label>
      <label>Rules<select name="region">${LIST_REGIONS.map(([k, n]) => opt(k, n, k === "us")).join("")}</select></label>
      <label>Contacts a day (50 at most)<input name="daily_cap" type="number" min="1" max="50" value="50"></label>
      <div class="row-actions full"><button class="primary" type="submit"${c.ghl_location_id ? "" : " disabled"}>Make the list</button></div>
    </form>${c.ghl_location_id ? "" : `<p class="fine">Link the GoHighLevel sub-account above first.</p>`}` : roNote();
  return `<p class="fine">Old leads and past customers, emailed from the client's own sub-account under your brand. Shinglebell checks who may be contacted and how. Nothing is sent until the lawyer signs off.</p>
    ${d.lists.map((l) => listItem(l, d)).join("") || `<p class="empty">No lists yet.</p>`}
    ${form}`;
}

function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- change log ----------

async function renderAudit() {
  $("view").innerHTML = `<h1 class="headline">Change log</h1><p class="sub">Who changed which connection or client setting, and when. Keys and secrets are never written here.</p><div id="audit" class="after-head"><p class="empty">Loading…</p></div>`;
  const r = await act(() => state.api("audit.list", { limit: 200 }));
  if (!r) return;
  $("audit").innerHTML = `<section class="panel">${r.entries.map((e) => `<div class="audit-row"><span class="meta">${esc(new Date(e.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }))}</span>
    <span>${esc(auditText(e))}</span><span class="who">${esc(e.actor_email || "")}</span></div>`).join("") || `<p class="empty">Nothing yet.</p>`}</section>`;
}

// ---------- billing (read only) ----------

function billTable(rows, empty) {
  if (!rows.length) return `<p class="empty">${esc(empty)}</p>`;
  return `<div class="bill-row bill-head"><span>Client</span><span>Live</span><span>Days</span><span>Amount</span></div>` +
    rows.map((r) => `<div class="bill-row"><span class="item-title">${esc(r.name)}</span><span>${esc(r.live)}</span><span>${esc(r.days)}</span><span class="bill-amount">${esc(r.amount)}</span></div>`).join("");
}

async function renderBilling() {
  $("view").innerHTML = `<h1 class="headline">Billing</h1><p class="sub">What Shinglebell bills your agency for its live clients.</p><div id="billing" class="after-head"><p class="empty">Loading…</p></div>`;
  if (!state.data.can_edit) {
    $("billing").innerHTML = `<section class="panel"><p class="fine">Only the agency's owner or an admin can see billing.</p></section>`;
    return;
  }
  const r = await act(() => state.api("billing.get"));
  if (!r) return;
  const s = billingSummary(r);
  const period = (p, note) => `<section class="panel"><div class="panel-head"><h2 class="panel-title">${esc(p.title)}</h2><span class="meta">${esc(p.count)} · ${esc(p.total)}</span></div>
    ${note ? `<p class="fine">${esc(note)}</p>` : ""}${billTable(p.rows, "No live clients.")}</section>`;
  $("billing").innerHTML = `
    <section class="panel"><div class="panel-head"><h2 class="panel-title">Your price</h2></div>
      <p>${esc(s.price)}</p>
      <div class="bill-totals">
        <div><div class="status-label">${esc(s.thisMonth.title)}</div><div class="bill-big">${esc(s.thisMonth.total)}</div></div>
        <div><div class="status-label">${esc(s.renewal.title)}</div><div class="bill-big">${esc(s.renewal.text)}</div></div>
      </div>
      <p class="fine">${esc(s.invoices)}</p>
    </section>
    ${period(s.thisMonth, "Days are counted up to today.")}
    ${period(s.lastMonth, "")}
    <section class="panel"><div class="panel-head"><h2 class="panel-title">Guarantee waivers due</h2><span class="meta">${s.waivers.length}</span></div>
      ${s.waivers.length
        ? `<p class="fine">Shinglebell checks each one against the agreement, then credits it on a later invoice. Give your client the same free time.</p><ul class="bill-waivers">${s.waivers.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>`
        : `<p class="empty">None for last month or this month.</p>`}
    </section>
    <section class="panel"><div class="panel-head"><h2 class="panel-title">Billed months</h2></div>
      ${s.history.map((m) => `<h3>${esc(m.title)} <span class="meta">${esc(m.count)} · ${esc(m.total)} · ${esc(m.invoice)}</span></h3>${billTable(m.rows, "")}`).join("")
        || `<p class="empty">No month has been closed yet. Each month is closed on the 1st or 2nd of the next.</p>`}
    </section>`;
}

// ---------- router and events ----------

function where() {
  const [, view = "clients", id] = location.hash.replace(/^#/, "").split("/").map(decodeURIComponent);
  return { v: ["clients", "connections", "audit", "billing"].includes(view) ? view : "clients", id };
}

function draw() {
  if (!state.data) return;
  const { v, id } = where();
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === v));
  if (v === "connections") renderConnections();
  else if (v === "audit") renderAudit();
  else if (v === "billing") renderBilling();
  else if (id) renderClient(id);
  else renderClients();
}

const formData = (form) => Object.fromEntries(new FormData(form).entries());

document.addEventListener("submit", async (ev) => {
  const form = ev.target.closest("form[data-form]");
  if (!form || form.id === "signin-form") return;
  ev.preventDefault();
  const kind = form.dataset.form, id = form.dataset.id;
  const f = formData(form);
  // Key fields are cleared as soon as they're sent, whatever the answer.
  const clearSecrets = () => form.querySelectorAll('input[type="password"]').forEach((i) => { i.value = ""; });
  let r = null;
  if (kind === "profile") {
    r = await act(() => state.api("profile.save", { client_id: id, profile: profileFromForm(form) }),
      (x) => x.ready ? "Profile saved and complete. Press Apply to Retell under Script." : `Profile saved. ${x.problems.length} thing${x.problems.length === 1 ? "" : "s"} still to fill in (listed above the form).`);
    if (r) { forgetGuided(id); await reload(); }
    return;
  }
  if (kind === "add-ws") { r = await act(() => state.api("workspace.save", { name: f.name, api_key: f.api_key }), (x) => `Connected. Retell shows ${x.agents} agent${x.agents === 1 ? "" : "s"} in this workspace.`); clearSecrets(); }
  if (kind === "replace") { const w = state.data.workspaces.find((x) => x.id === id); r = await act(() => state.api("workspace.save", { workspace_id: id, name: w.name, api_key: f.api_key }), "Key replaced. The old key no longer works here."); clearSecrets(); }
  if (kind === "client") {
    r = await act(() => state.api("client.save", { ...f, client_id: id || undefined }), id ? "Saved." : "Client added.");
    if (r && !id) { await reload(); location.hash = `#/clients/${r.client_id}`; return; }
  }
  if (kind === "agents") r = await act(() => state.api("client.agents", { client_id: id, ...f }), "Agents and numbers saved.");
  if (kind === "link") r = await act(() => state.api("client.ghl_link", { client_id: id, ...f }), "Sub-account linked.");
  if (kind === "pit") { r = await act(() => state.api("client.ghl_token", { client_id: id, location_id: f.location_id, token: f.token }), "Token checked and saved."); clearSecrets(); }
  if (kind === "cal-ghl") r = await act(() => state.api("client.calendar", { client_id: id, provider: "ghl", ghl_calendar_id: f.ghl_calendar_id, appointment_minutes: Number(f.appointment_minutes) }), "Booking into GoHighLevel.");
  if (kind === "list-create") {
    r = await act(() => state.api("lists.create", { client_id: id, name: f.name, ghl_tag: f.ghl_tag, kind: f.kind, region: f.region, daily_cap: Number(f.daily_cap) }),
      "List made. Press Check to see who may be contacted.");
    if (r) { const c = state.data.clients.find((x) => x.id === id); loadLists(c, true); }
    return;
  }
  if (kind === "cal-calcom") r = await act(() => state.api("client.calendar", { client_id: id, provider: "calcom", calcom_event_type_id: f.calcom_event_type_id }), "Booking from Cal.com. Paste the Cal.com lines on the right.");
  if (r) await reload();
});

document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-act]");
  if (!b) return;
  const a = b.dataset.act, id = b.dataset.id;
  if (a === "copy") {
    await navigator.clipboard.writeText(b.dataset.value);
    b.textContent = "Copied";
    setTimeout(() => { b.textContent = "Copy"; }, 1500);
    return;
  }
  if (a === "replace-ws") { document.querySelector(`form[data-form="replace"][data-id="${CSS.escape(id)}"]`).hidden = false; return; }
  if (a === "cancel-replace") { b.closest("form").hidden = true; return; }
  if (a === "check-ws") { if (await act(() => state.api("workspace.check", { workspace_id: id }), (x) => x.verify_status === "ok" ? "Retell accepts this key." : "Retell refused this key. Replace it.")) await reload(); return; }
  if (a === "disconnect-ws") {
    if (!confirm(`Disconnect ${b.dataset.name}? Calls for its clients will be refused until a key is added again.`)) return;
    if (await act(() => state.api("workspace.disconnect", { workspace_id: id }), "Disconnected. The key was deleted.")) await reload();
    return;
  }
  if (a === "connect-ghl") { const r = await act(() => state.api("ghl.connect_url")); if (r?.url) location.href = r.url; return; }
  if (a === "disconnect-ghl") {
    if (!confirm("Disconnect GoHighLevel? Clients linked through it stop booking until linked again (or a token is pasted). Also uninstall the Shinglebell app in GoHighLevel.")) return;
    if (await act(() => state.api("ghl.disconnect", { connection_id: id }), "Disconnected. The tokens were deleted.")) await reload();
    return;
  }
  if (a === "load-agents") { const r = await act(() => state.api("workspace.resources", { workspace_id: b.dataset.ws })); if (r) { state.cache[`res:${b.dataset.ws}`] = r; draw(); } return; }
  if (a === "load-locs") {
    const conn = b.closest("form").querySelector('[name="connection_id"]').value;
    const r = await act(() => state.api("ghl.locations", { connection_id: conn }));
    if (r && !r.locations.length) { notice("No sub-accounts have Shinglebell System installed yet. In GoHighLevel, install the app on this client's sub-account (App Marketplace > Shinglebell System > Install), then load again.", "bad"); return; }
    if (r) { state.cache[`locs:${id}`] = r.locations; draw(); }
    return;
  }
  if (a === "load-cals") { const r = await act(() => state.api("client.ghl_calendars", { client_id: id })); if (r) { state.cache[`cals:${id}`] = r.calendars; draw(); } return; }
  if (a === "recheck") {
    b.disabled = true;
    const r = await act(() => state.api("client.setup", { client_id: id, fresh: true }));
    b.disabled = false;
    if (r) {
      state.cache[`setup:${id}`] = r;
      const c = state.data.clients.find((x) => x.id === id);
      paint("setup-panel", setupPanel(c));
      paint("paste-list", pasteHtml(r));
    }
    return;
  }
  if (a === "apply") {
    if (!confirm("Apply to Retell? This replaces the receptionist agent's script, greeting and functions with this client's, and publishes it straight away.")) return;
    b.disabled = true;
    b.textContent = "Applying…";
    const r = await act(() => state.api("agent.apply", { client_id: id }), (x) => `Applied and published (version ${x.version}). Now check the Setup steps on the right.`);
    if (r) { forgetGuided(id); await reload(); } else { b.disabled = false; b.textContent = "Apply to Retell"; }
    return;
  }
  if (a === "test-links") {
    const r = await act(() => state.api("links.test", { client_id: id }), (x) => {
      const part = (name, t) => (t ? `${name}: ${t.ok ? "delivered" : `failed (${t.status || "no answer"})`}` : null);
      const lines = [part("Office alert", x.results.alert), part("Booking", x.results.booking)].filter(Boolean).join(". ");
      return `${lines}. Check both arrived in GoHighLevel, then delete the TEST contact.`;
    });
    if (r) { delete state.cache[`setup:${id}`]; await reload(); }
    return;
  }
  if (a.startsWith("list-")) { await listAction(a, id, b); return; }
  if (a === "remove-pit") { if (confirm("Remove this client's GoHighLevel token?") && await act(() => state.api("client.ghl_token_remove", { client_id: id }), "Token removed.")) await reload(); return; }
  if (a === "rotate") {
    if (!confirm("Make a new one? The old one stops working at once.")) return;
    if (await act(() => state.api("client.rotate", { client_id: id, which: b.dataset.which }), "Done. Copy the new lines.")) { delete state.cache[`setup:${id}`]; await reload(); }
  }
});


async function listAction(a, id, b) {
  const c = state.data.clients.find((x) => x.id === where().id);
  const refresh = () => c && loadLists(c, true);
  if (a === "list-check") {
    b.disabled = true; b.textContent = "Checking…";
    const r = await act(() => state.api("lists.check", { list_id: id }), (x) => `Checked: ${x.list.counts.total} contacts, ${x.list.counts.eligible} get email.${x.still_to_write ? ` ${x.still_to_write} still to be written back to GoHighLevel within the hour.` : ""}`);
    if (r) refresh(); else { b.disabled = false; b.textContent = "Check"; }
    return;
  }
  if (a === "list-packet") {
    const r = await act(() => state.api("lists.packet", { list_id: id }), "Downloaded. Send the file to Shinglebell for the lawyer. Nothing is sent until the lawyer signs off.");
    if (r) {
      const p = r.packet;
      download(`shinglebell-list-${String(p.list.tag).replace(/[^a-z0-9-]/g, "-")}-${String(p.packet_sha256).slice(0, 12)}.txt`, packetText(p));
      refresh();
    }
    return;
  }
  if (a === "list-start") {
    if (!confirm("Start sending? Each day, up to the daily limit get the first email from the client's own sub-account. Each one is checked again first.")) return;
    if (await act(() => state.api("lists.start", { list_id: id }), "Started. The first contacts go out from 9 a.m. the client's time.")) refresh();
    return;
  }
  if (a === "list-stop") {
    if (!confirm("Stop this list? Nobody else on it gets an email. People already sent finish their two emails; to stop those, remove them from SB 10 in GoHighLevel.")) return;
    if (await act(() => state.api("lists.stop", { list_id: id }), "Stopped.")) refresh();
    return;
  }
  if (a === "list-results") {
    const r = await act(() => state.api("lists.results", { list_id: id }));
    if (r && c) { state.cache[`list-results:${id}`] = r; paint("lists-panel", listsPanel(c)); }
  }
}

// ---------- example mode ----------

function exampleApi() {
  const now = Date.now();
  const data = {
    agency: { id: "ex", name: "Example HVAC Agency", role: "owner" }, can_edit: true,
    workspaces: [{ id: "w1", name: "Frosty Air", connected: true, key_last4: "a1b2", verify_status: "ok", verified_at: new Date(now - 300000).toISOString(), key_set_by: "owner@example.com" }],
    ghl: { oauth_available: true, connections: [{ id: "g1", user_type: "Company", company_id: "c1", status: "active", connected_at: new Date(now - 86400000).toISOString(), connected_by: "owner@example.com" }] },
    clients: [
      { id: "c1", name: "Frosty Air", trade: "hvac", timezone: "America/New_York", retell_workspace_id: "w1", calendar_provider: "ghl", ghl_location_id: "loc1", receptionist_agent_id: "agent_rec",
        health: { retell_key: "ok", agents: { receptionist: true }, profile: "incomplete", ghl_location: true, calendar: "connected", calendar_provider: "ghl", last_event_at: new Date(now - 3600000).toISOString() } },
      { id: "c2", name: "Heat Co", trade: "hvac", timezone: "America/Chicago", retell_workspace_id: null, calendar_provider: "calcom", health: { retell_key: "missing", agents: {}, calendar: "incomplete", calendar_provider: "calcom" } },
    ],
  };
  const day = (n) => new Date(now + n * 86400000).toISOString();
  const lists = [
    { id: "l1", client_id: "c1", name: "Old leads 2024-25", ghl_tag: "sb-list-2026-11", kind: "old_leads", region: "us", status: "sending", daily_cap: 50,
      checked_at: day(-12), packet: "3f9a1c0b7e21", signed_off: true, signoff_at: day(-6), signoff_by: "Example Law PLLC", released_from: day(-4),
      counts: { total: 412, eligible: 268, rows: { us_written_consent: 31, us_past_customer: 0, us_inquiry: 237, us_asked_not_to_contact: 19 },
        excluded: { opted_out: 12, do_not_contact: 7, duplicate: 22, outside_region: 15, in_other_workflow: 9, no_origin: 41, no_date: 23, window_closed: 0, no_usable_channel: 15 } } },
    { id: "l2", client_id: "c1", name: "Past customers", ghl_tag: "sb-list-customers", kind: "past_customers", region: "us", status: "waiting_signoff", daily_cap: 50,
      checked_at: day(-1), packet: "a07c55e90d14", signed_off: false,
      counts: { total: 96, eligible: 81, rows: { us_written_consent: 4, us_past_customer: 77, us_inquiry: 0, us_asked_not_to_contact: 3 },
        excluded: { opted_out: 2, do_not_contact: 1, duplicate: 4, outside_region: 2, in_other_workflow: 1, no_origin: 0, no_date: 5, window_closed: 0, no_usable_channel: 0 } } },
    { id: "l3", client_id: "c1", name: "Spring import", ghl_tag: "sb-list-2027-03", kind: "old_leads", region: "us", status: "draft", daily_cap: 25, counts: {} },
  ];
  return async (action, extra = {}) => {
    if (action === "overview") return data;
    if (action === "lists.list") return { lists: lists.filter((l) => l.client_id === extra.client_id), can_start: true, can_edit: true };
    if (action === "lists.results") return { list: lists[0], results: { released: 200, waiting: 68, excluded: 144, not_written_back: 0, emails_sent: 371, replies: 14, opt_outs: 3, booked: 6, jobs_won: 2, won_cents: 2890000, expected_finish: day(2).slice(0, 10) } };
    if (action === "lists.packet") {
      const l = lists.find((x) => x.id === extra.list_id);
      return { packet: { packet_sha256: `${l.packet}${"0".repeat(52)}`, prepared_at: l.checked_at, client: "Frosty Air", trade: "hvac", list: { name: l.name, tag: l.ghl_tag, kind: l.kind, region: l.region },
        rules: "followup-check 2026-12-10", phase: "Phase 1: email only. No texts, no calls of any kind.", daily_cap: l.daily_cap,
        counts: { ...l.counts, channels: { email: l.counts.eligible, text: 0, none: l.counts.total - l.counts.eligible }, origins: { form: 200, phone_call: 68 }, consent: { ours: 31, imported: 0 } },
        consent_samples: [{ text: "Example consent wording, as shown on the client's form.", source: "Shinglebell form", contacts: 31 }],
        templates: [{ id: "RE1", version: "2026-12-10", source: "GHL snapshot SB 10 (followup/reactivation.md)", when: "Day 0", subject: "Checking in from [Brand]", body: "Example only." }] } };
    }
    if (action === "client.setup") return { items: [
      { group: "Retell", label: "Webhook URL (each agent: Agent > Webhook)", value: "https://example.supabase.co/functions/v1/events-webhook/retell", secret: false },
      { group: "GoHighLevel custom values", label: "sb_ghl_secret", value: "example-not-a-real-secret", secret: true },
    ], checked_at: new Date(now).toISOString(), checks: [
      { key: "retell", status: "ok", text: "Retell accepts this workspace's key." },
      { key: "agent", status: "ok", text: "Receptionist linked: Frosty Air receptionist." },
      { key: "profile", status: "warn", text: "2 things missing in the business profile." },
      { key: "script", status: "warn", text: "Not applied yet. Finish the profile, then press Apply to Retell." },
      { key: "wiring", status: "warn", text: "Set by Apply to Retell." },
      { key: "ghl", status: "ok", text: "Sub-account linked." },
      { key: "calendar", status: "ok", text: "GoHighLevel calendar SB Visits: 120-minute slots, same as the visit window." },
      { key: "links", status: "warn", text: "Not tested yet. Press Send test messages under Details." },
      { key: "webhook_key", status: "warn", text: "No call from Retell yet. The test web call proves it." },
      { key: "test_call", status: "warn", text: "No test booking since the last Apply." },
      { key: "forward", status: "warn", text: "Do this last, with the client." },
    ] };
    if (action === "profile.get") return { client_id: "c1", trade: "hvac", saved: true, warnings: [],
      profile: { company: { name: "Frosty Air", description: "a family-owned heating and air company" }, service_area: { spoken: "Tampa Bay", counties: ["Hillsborough", "Pinellas"] },
        office_hours: "Monday to Friday, 8 AM to 5 PM Eastern", inspections: { length: "About an hour", windows: [{ days: "Monday to Friday", times: ["8-10 AM", "10 AM-12 PM", "1-3 PM"] }] },
        booking: { event_minutes: 120 }, emergency: { on_call_name: "the on-call technician", on_call_number: "+18135550142", on_call_hours: "24/7" }, calls_recorded: true, accounts: { a2p_status: "not_filed" } },
      problems: [{ field: "greeting", message: "empty" }, { field: "hvac.service_call_fee", message: "empty" }] };
    if (action === "prompt.preview") return { prompt: null, greeting: "", missing: [{ field: "greeting", message: "empty" }], error: null, applied: { at: null, version: null, same_as_preview: false } };
    if (action === "audit.list") return { entries: [{ at: new Date(now - 300000).toISOString(), action: "retell_key.saved", target: "Frosty Air", actor_email: "owner@example.com" }] };
    if (action === "billing.get") {
      const d = new Date(now);
      const ym = (m) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1)).toISOString().slice(0, 10);
      const dim = (m) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m + 1, 0)).getUTCDate();
      const today = d.getUTCDate();
      const goLive = `${ym(-1).slice(0, 8)}15T13:00:00Z`;
      const row = (m, name, days, extra = {}) => ({ month: ym(m), client_name: name, go_live_at: `${ym(-3)}T13:00:00Z`, service_ended_at: null, days_live: days,
        days_in_month: dim(m), price_cents: 30000, amount_cents: Math.round(30000 * days / dim(m)), ...extra });
      return {
        agency: { name: "Example HVAC Agency", price_per_client_cents: 30000 },
        this_month: ym(0), last_month: ym(-1), next_renewal: ym(1),
        clients: [row(0, "Frosty Air", today), row(0, "Heat Co", today, { go_live_at: goLive }), row(-1, "Frosty Air", dim(-1)),
          row(-1, "Heat Co", dim(-1) - 14, { go_live_at: goLive })],
        lines: [{ ...row(-2, "Frosty Air", dim(-2)), stripe_invoice_number: "EXAMPLE-0001" }],
        waivers: [{ month: ym(-1), client_name: "Frosty Air", layer: 1, layer1_misses: 1, charged_cents: 30000 }],
      };
    }
    throw new Error("Example mode: nothing is saved.");
  };
}

// ---------- start ----------

async function start(api, agencies) {
  state.api = api;
  const pick = agencies.find((a) => a.agency_id === params.get("agency")) || agencies[0];
  state.agencyId = pick.agency_id;
  if (agencies.length > 1) {
    const sw = $("agency-switch");
    sw.innerHTML = agencies.map((a) => opt(a.agency_id, a.name, a.agency_id === pick.agency_id)).join("");
    sw.onchange = () => { const q = new URLSearchParams(location.search); q.set("agency", sw.value); location.search = q.toString(); };
    show("agency-switch");
  }
  document.body.classList.remove("pre");
  show("app");
  const result = connectResult(location.hash);
  if (result) { history.replaceState(null, "", `${location.pathname}${location.search}#/connections`); notice(result.text, result.tone); }
  await reload();
  window.addEventListener("hashchange", () => { draw(); window.scrollTo(0, 0); });
}

async function live() {
  const cfg = window.SHINGLEBELL_DASHBOARD || {};
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) { show("setup"); return; }
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm");
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    show("signin");
    $("signin-form").onsubmit = async (ev) => {
      ev.preventDefault();
      const { error } = await sb.auth.signInWithOtp({ email: $("email").value.trim(), options: { shouldCreateUser: false, emailRedirectTo: location.href.split("#")[0] } });
      $("signin-msg").textContent = error ? "That email isn't set up yet. Ask Shinglebell to invite it." : "Check your email for the sign-in link.";
    };
    sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_IN") location.reload(); });
    return;
  }
  show("sign-out");
  $("sign-out").onclick = async () => { await sb.auth.signOut(); location.reload(); };
  const api = liveApi(cfg, sb);
  const me = await api("me");
  if (!me.agencies.length) throw new Error("Your login isn't part of an agency. Ask Shinglebell to add it.");
  await start(api, me.agencies);
}

(async () => {
  try {
    if (params.get("example") === "1") {
      show("example-banner"); document.body.classList.add("has-banner");
      await start(exampleApi(), [{ agency_id: "ex", name: "Example HVAC Agency", role: "owner" }]);
    } else {
      await live();
    }
  } catch (err) {
    $("error").textContent = err.message || String(err);
    show("error");
  }
})();
