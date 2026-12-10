// The Agency page's wording and small rules. No DOM, no network: tested in agency_test.js.
// Nothing here ever sees a key or token: the console function never sends one back.

export function ago(iso, now = new Date()) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((now - new Date(iso)) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)} days ago`;
}

// "Connected · ends in 1234 · verified 5 min ago"
export function workspaceStatus(w, now = new Date()) {
  if (!w.connected) return { tone: "bad", text: "Not connected" };
  const end = w.key_last4 ? ` · ends in ${w.key_last4}` : "";
  if (w.verify_status === "rejected") return { tone: "bad", text: `Retell refused this key${end} · checked ${ago(w.verified_at, now)}` };
  if (w.verify_status === "ok") return { tone: "good", text: `Connected${end} · verified ${ago(w.verified_at, now)}` };
  return { tone: "", text: `Connected${end} · not checked yet` };
}

export function connectionLine(c, now = new Date()) {
  const what = c.user_type === "Company" ? "Agency-wide install" : `Sub-account ${c.location_name || c.location_id}`;
  if (c.status === "revoked") return { tone: "bad", text: `${what} · disconnected${c.last_error ? ` (${c.last_error})` : ""}` };
  if (c.status === "error") return { tone: "bad", text: `${what} · last refresh failed, will retry` };
  return { tone: "good", text: `${what} · connected ${ago(c.connected_at, now)}${c.connected_by ? ` by ${c.connected_by}` : ""}` };
}

// The per-client checklist, in the order she does it.
export function checklist(client) {
  const h = client.health || {};
  const a = h.agents || {};
  const cal = h.calendar_provider === "ghl" ? "GoHighLevel calendar" : "Cal.com";
  return [
    { key: "retell", label: "Retell key works", done: h.retell_key === "ok",
      hint: h.retell_key === "rejected" ? "Retell refused the key: replace it under Connections." : h.retell_key === "missing" ? "Under Details, pick this client's Retell workspace (add your key under Connections first)." : h.retell_key === "not_checked" ? "Press Check under Connections." : "" },
    { key: "agents", label: "Receptionist agent linked", done: Boolean(a.receptionist), hint: a.receptionist ? "" : "Under Agents and numbers, pick the receptionist." },
    { key: "ghl", label: "GoHighLevel sub-account linked", done: Boolean(h.ghl_location), hint: h.ghl_location ? "" : "Under GoHighLevel, pick the client's sub-account or paste its token." },
    { key: "links", label: "Office alert and booking links added", done: Boolean(client.alert_webhook_url && client.ghl_booking_webhook_url),
      hint: client.alert_webhook_url && client.ghl_booking_webhook_url ? "" : "Under Details, paste the two links from the client's GoHighLevel workflows." },
    { key: "calendar", label: `${cal} connected`, done: h.calendar === "connected", hint: h.calendar === "connected" ? "" : "Under Calendar, finish the booking setup." },
    { key: "pasted", label: "URLs pasted into Retell, GoHighLevel and forms", done: Boolean(h.last_event_at), hint: h.last_event_at ? "" : "Copy each line below into the place it names. This ticks itself when the first call or event arrives." },
  ];
}

export function readiness(client) {
  const items = checklist(client);
  const left = items.filter((i) => !i.done).length;
  return left === 0 ? { tone: "good", text: "Ready" } : { tone: left > 2 ? "bad" : "hot", text: `${left} step${left === 1 ? "" : "s"} left` };
}

export function lastSeen(client, now = new Date()) {
  const h = client.health || {};
  const t = [h.last_call_at, h.last_event_at].filter(Boolean).sort().pop();
  return t ? `Last call or event ${ago(t, now)}` : "Nothing received yet";
}

const AUDIT = {
  "retell_key.saved": "Connected a Retell workspace",
  "retell_key.replaced": "Replaced a Retell key",
  "retell_key.disconnected": "Disconnected a Retell workspace",
  "retell_key.rejected": "Tried a Retell key that Retell refused",
  "retell_key.checked": "Checked a Retell key",
  "client.created": "Added a client",
  "client.updated": "Changed a client's details",
  "client.agents_mapped": "Linked agents and numbers",
  "client.calendar_set": "Set the calendar",
  "client.secret_rotated": "Made a new secret",
  "client.ghl_linked": "Linked a GoHighLevel sub-account",
  "ghl_token.saved": "Saved a GoHighLevel token",
  "ghl_token.replaced": "Replaced a GoHighLevel token",
  "ghl_token.disconnected": "Removed a GoHighLevel token",
  "ghl_token.rejected": "Tried a GoHighLevel token that was refused",
  "ghl_app.connect_started": "Started Connect GoHighLevel",
  "ghl_app.connected": "Connected GoHighLevel",
  "ghl_app.connect_cancelled": "Cancelled Connect GoHighLevel",
  "ghl_app.connect_failed": "Connect GoHighLevel failed",
  "ghl_app.disconnected": "Disconnected GoHighLevel",
  "ghl_app.uninstalled": "The app was uninstalled in GoHighLevel",
};

export function auditText(e) {
  const what = AUDIT[e.action] || e.action;
  const on = [e.client_name, e.client_name ? null : e.target].filter(Boolean)[0];
  const extra = e.action === "client.secret_rotated" && e.details?.which ? ` (${String(e.details.which).replace(/_/g, " ")})` : "";
  return `${what}${extra}${on ? `: ${on}` : ""}`;
}

// What the page says after Connect GoHighLevel sends the browser back (#ghl=<result>).
export function connectResult(hash) {
  const m = /ghl=([a-z_]+)/.exec(hash || "");
  if (!m) return null;
  return {
    connected: { tone: "good", text: "GoHighLevel is connected. Link each client to its sub-account below." },
    cancelled: { tone: "", text: "Connect GoHighLevel was cancelled. Nothing changed." },
    expired: { tone: "bad", text: "That link expired or was already used. Click Connect GoHighLevel again." },
    bad_state: { tone: "bad", text: "That sign-in didn't come from this page. Click Connect GoHighLevel again." },
    not_allowed: { tone: "bad", text: "Only the agency's owner or an admin can connect GoHighLevel." },
    taken: { tone: "bad", text: "That GoHighLevel account is already connected to another agency. Ask Shinglebell." },
    refused: { tone: "bad", text: "GoHighLevel refused the connection. Try again." },
    not_set_up: { tone: "bad", text: "Connect GoHighLevel isn't switched on yet. Paste a Private Integration token for each client instead." },
  }[m[1]] || { tone: "bad", text: "Connect GoHighLevel didn't finish. Try again." };
}

export function groupItems(items) {
  const groups = [];
  for (const i of items || []) {
    let g = groups.find((x) => x.group === i.group);
    if (!g) groups.push(g = { group: i.group, items: [] });
    g.items.push(i);
  }
  return groups;
}

export const TIMEZONES = [
  ["America/New_York", "Eastern"], ["America/Chicago", "Central"], ["America/Denver", "Mountain"], ["America/Phoenix", "Arizona"],
  ["America/Los_Angeles", "Pacific"], ["America/Anchorage", "Alaska"], ["Pacific/Honolulu", "Hawaii"], ["America/Toronto", "Toronto"],
  ["America/Halifax", "Atlantic"], ["America/Winnipeg", "Winnipeg"], ["America/Edmonton", "Edmonton"], ["America/Vancouver", "Vancouver"],
];
