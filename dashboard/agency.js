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

// ---------- the guided setup ----------

// The setup walkthrough on a client's page: the same steps, in the same order and with the same
// names, as partner/agency-setup-guide.md. Each step says what to do and where; the live result
// for each `key` comes from the console (client.setup -> checks).
export const WALKTHROUGH = [
  { key: "retell", title: "Connect Retell", where: "Connections > Retell, then Details here",
    what: "Paste the key with the Webhook badge from Retell > Settings > API Keys, then pick this client's workspace under Details." },
  { key: "agent", title: "Link a blank receptionist agent", where: "Retell, then Agents and numbers here",
    what: "In Retell create a new, blank Single Prompt agent (never copy the demo agent). Then press Load from Retell and pick it as the receptionist, with the number the client will forward to." },
  { key: "profile", title: "Fill in the business profile", where: "Business profile, here",
    what: "On the intake call with the client: service area, hours, arrival windows, services, fees, emergencies and the greeting." },
  { key: "script", title: "Apply to Retell", where: "Script, here",
    what: "Press Apply to Retell. It writes this client's script and greeting to the agent and publishes it. Never edit the script in Retell: change the profile and apply again." },
  { key: "wiring", title: "Agent wiring", where: "Done by Apply to Retell",
    what: "Apply sets the webhook, the call events and the functions. If this is red after Apply, press Apply again." },
  { key: "ghl", title: "Link GoHighLevel", where: "GoHighLevel, here",
    what: "Pick the client's sub-account from your Connect GoHighLevel install, or paste its Private Integration token." },
  { key: "calendar", title: "Pick the calendar", where: "Calendar, here",
    what: "GoHighLevel: press Load calendars and pick the client's calendar; its slot length should match the visit window. Or enter the Cal.com event type." },
  { key: "links", title: "Send test links", where: "Details > Office alerts and booking updates, here",
    what: "Paste the SB 02 Office alert and SB 04 Booking received links, press Send test messages, and check both arrived in GoHighLevel. Delete the TEST contact afterwards." },
  { key: "webhook_key", title: "Retell key is the Webhook key", where: "Proven by the test call",
    what: "Turns green when Retell's first call for this client arrives signed with the saved key." },
  { key: "test_call", title: "One test web call", where: "Retell > the agent > Test",
    what: "In Retell open the agent, press Test, start a web call, play a homeowner and book a visit." },
  { key: "forward", title: "Forward the number", where: "With the client and Shinglebell",
    what: "Last, with the client holding their phone: set up call forwarding to the Shinglebell number and make the go-live test calls." },
];

/** The walkthrough with each step's live result; steps the console didn't answer are "waiting". */
export function walkthrough(checks) {
  const by = new Map((checks || []).map((c) => [c.key, c]));
  return WALKTHROUGH.map((s, i) => {
    const c = by.get(s.key);
    return { ...s, n: i + 1, status: c?.status || "waiting", text: c?.text || "Checking…" };
  });
}

export function walkthroughSummary(checks) {
  const steps = walkthrough(checks);
  const left = steps.filter((s) => s.status !== "ok").length;
  if (!checks || !checks.length) return { tone: "", text: "Checking…" };
  if (left === 0) return { tone: "good", text: "All green" };
  const red = steps.filter((s) => s.status === "fail").length;
  return { tone: red ? "bad" : "hot", text: `${left} step${left === 1 ? "" : "s"} to go` };
}

// The business profile form: grouped, in plain words, with an example under each field. `path`
// is the key in the client file (clients/_template.yaml); `kind` says how it is typed:
// text/long (one line / a few sentences), list (one per line), bool, phone, number,
// windows ("Days: time, time" per line), qa ("Question | Answer" per line), a2p (a tick box).
export const PROFILE_GROUPS = [
  { title: "The business", fields: [
    { path: "company.name", kind: "text", label: "Company name, as callers say it", hint: "Acme Roofing" },
    { path: "company.description", kind: "long", label: "One line about the company", hint: "a family-owned residential roofing company, crews in the field all day" },
    { path: "company.licence_answer", kind: "long", label: "What to say when asked \"Are you licensed?\"", hint: "Yes, licensed and insured in Florida, licence CCC1234567. The office can send the insurance details." },
    { path: "company.extra_facts", kind: "list", label: "Other facts the agent may repeat (one per line)", hint: "Owner: Dana Ruiz" },
  ] },
  { title: "Where they work", fields: [
    { path: "service_area.spoken", kind: "text", label: "Service area, as you'd say it on the phone", hint: "Southwest Florida, Lee and Collier counties" },
    { path: "service_area.counties", kind: "list", label: "Counties (one per line)", hint: "Lee" },
    { path: "service_area.cities", kind: "list", label: "Towns outside those counties, or worth naming (one per line)", hint: "Port Charlotte" },
    { path: "service_area.facts_wording", kind: "long", label: "Area wording for the agent's fact sheet (optional: blank reuses the line above)", hint: "Lee and Collier counties, from Cape Coral to Naples" },
    { path: "service_area.edge_rule", kind: "long", label: "A caller just outside the area: what should happen?", hint: "Take a message and let the office decide" },
  ] },
  { title: "Hours and people", fields: [
    { path: "office_hours", kind: "text", label: "Office hours, spoken", hint: "Monday to Friday, 8 AM to 5 PM Eastern" },
    { path: "transfers.office_number", kind: "phone", label: "Office number to transfer to when a caller asks for a person", hint: "(813) 555-0100" },
    { path: "transfers.office_transfer_hours", kind: "text", label: "When someone there picks up a transfer", hint: "Mon-Fri 8 AM-5 PM" },
    { path: "transfers.office_facts_line", kind: "long", label: "What the agent may say about the office", hint: "gets a text summary of every call." },
  ] },
  { title: "Emergencies", fields: [
    { path: "emergency.on_call_name", kind: "text", label: "Who takes urgent calls", hint: "the on-call roofer", trade: "roofing" },
    { path: "emergency.on_call_name", kind: "text", label: "Who takes emergency calls", hint: "the on-call technician", trade: "hvac" },
    { path: "emergency.on_call_number", kind: "phone", label: "Their phone number (urgent calls are transferred here)", hint: "(813) 555-0142" },
    { path: "emergency.on_call_hours", kind: "text", label: "Their hours", hint: "24/7" },
    { path: "emergency.tarping", kind: "bool", label: "They tarp active leaks", trade: "roofing" },
    { path: "emergency.facts_line", kind: "long", label: "What the agent may say about the on-call person", hint: "takes active-leak calls around the clock and calls back within 15 minutes." },
    { path: "emergency.followup_spoken", kind: "long", label: "If the transfer fails, what the agent promises (must be true)", hint: "I've marked this urgent and texted it to our on-call roofer, who will call you back within 15 minutes." },
  ] },
  { title: "What they do", fields: [
    { path: "services.offered", kind: "list", label: "Services, one per line, as the agent may say them", hint: "Free roof inspections with a written estimate" },
    { path: "services.not_offered", kind: "list", label: "What they don't do (turned away kindly), one per line", hint: "gutters only" },
    { path: "services.roof_types", kind: "list", label: "Roof types they work on, one per line", hint: "shingle", trade: "roofing" },
    { path: "services.roof_types_not_done", kind: "list", label: "Roof types they don't, one per line", hint: "flat", trade: "roofing" },
    { path: "hvac.systems", kind: "list", label: "Systems they work on, one per line", hint: "heat pumps", trade: "hvac" },
    { path: "hvac.systems_not_done", kind: "list", label: "Systems they don't, one per line", hint: "boilers", trade: "hvac" },
    { path: "hvac.visit_types", kind: "list", label: "Kinds of visit the agent may book, one per line", hint: "a service call (repair)", trade: "hvac" },
    { path: "hvac.gas_utility", kind: "text", label: "Local gas company, spoken (for gas-smell calls)", hint: "TECO Peoples Gas", trade: "hvac" },
  ] },
  { title: "Fees (the agent repeats only what is written here)", trade: "hvac", fields: [
    { path: "hvac.service_call_fee", kind: "long", label: "\"What does a service call cost?\"", hint: "The service call is $89, waived if you go ahead with the repair." },
    { path: "hvac.after_hours_fee", kind: "long", label: "\"Do you charge more after hours?\" (blank: the office will confirm)", hint: "Yes, after-hours visits have a higher service-call fee. The on-call technician confirms it first." },
    { path: "hvac.maintenance_plan", kind: "long", label: "\"Do you have a maintenance plan?\" (optional)", hint: "Yes. Two tune-ups a year and priority scheduling. The office can go over the price." },
    { path: "hvac.home_warranty", kind: "long", label: "\"Do you take home warranty calls?\" (optional)", hint: "No, but we can come out as a regular service call." },
  ] },
  { title: "Visits and arrival windows", fields: [
    { path: "inspections.cost", kind: "text", label: "What an inspection costs", hint: "Free", trade: "roofing" },
    { path: "inspections.length", kind: "text", label: "How long a visit takes", hint: "About 45 minutes" },
    { path: "inspections.windows", kind: "windows", label: "Arrival windows: days, a colon, then the windows (one line per group of days)", hint: "Monday to Friday: 8-10 AM, 10 AM-12 PM, 12-2 PM, 2-4 PM" },
    { path: "inspections.closed_days", kind: "text", label: "Days with no visits", hint: "Sundays" },
    { path: "booking.event_minutes", kind: "number", label: "Visit window, minutes (match the GoHighLevel calendar's slot length)", hint: "120" },
    { path: "inspections.call_ahead", kind: "long", label: "Call-ahead (the script says about 30 minutes)", hint: "The inspector calls about 30 minutes before arriving." },
    { path: "inspections.adult_must_be_home", kind: "bool", label: "Someone 18 or older must be home" },
    { path: "booking.earliest", kind: "long", label: "Earliest booking", hint: "Earliest booking is the next business day." },
    { path: "booking.same_day", kind: "long", label: "Same-day visits", hint: "Same-day only for an active leak, and only by handing the call to a person." },
  ] },
  { title: "Answers the agent gives", fields: [
    { path: "policy_answers.price", kind: "long", label: "\"How much will it cost?\" (never a number on the phone)", hint: "It depends on the size, pitch and material, so nobody quotes over the phone." },
    { path: "policy_answers.insurance", kind: "long", label: "\"Do you work with insurance?\" (never promise an outcome)", hint: "Yes. The inspector documents the damage with photos for your claim. Whether a claim is approved is up to your insurer." },
    { path: "policy_answers.start_date", kind: "long", label: "\"How soon can you start?\"", hint: "The inspector gives you a start date with the estimate." },
    { path: "policy_answers.financing", kind: "long", label: "\"Do you offer financing?\" (name a lender only with a signed partner)", hint: "The office can go over options after the estimate." },
    { path: "policy_answers.warranty", kind: "long", label: "\"What's the warranty?\"", hint: "It varies by material. The estimate spells it out." },
    { path: "policy_answers.extra_questions", kind: "qa", label: "Other questions callers ask: question | answer (one per line)", hint: "Do you do free estimates? | Yes, with every inspection." },
    { path: "policy_answers.never_say_extra", kind: "list", label: "Anything the agent must never say (one per line)", hint: "the name of any insurance adjuster" },
  ] },
  { title: "Greeting and language", fields: [
    { path: "greeting", kind: "long", label: "Greeting: the first words of every call. Must say it's an AI assistant and that the call may be recorded", hint: "Thanks for calling Acme Roofing. This is the AI assistant, and this call may be recorded. What's going on with your roof?" },
    { path: "calls_recorded", kind: "bool", label: "Calls are recorded (keep on unless Retell keeps no recordings)" },
    { path: "spanish", kind: "bool", label: "Spanish-speaking callers (the greeting must then offer Spanish: \"Para español, diga español.\")" },
    { path: "accounts.a2p_status", kind: "a2p", label: "Text confirmations are approved (A2P). Off: the agent asks for an email for the confirmation" },
    { path: "storm_mode", kind: "bool", label: "Storm mode / busy week: short calls, first open visit, routine messages as an hourly digest. Switch off after" },
    { path: "storm_note", kind: "long", label: "Something true the agent may tell callers in a storm week", hint: "We're tarping active leaks first and booking repairs after." },
  ] },
];

export function getPath(o, path) {
  return path.split(".").reduce((cur, k) => (cur && typeof cur === "object" ? cur[k] : undefined), o);
}

export function setPath(o, path, v) {
  const keys = path.split(".");
  let cur = o;
  for (const k of keys.slice(0, -1)) cur = cur[k] && typeof cur[k] === "object" && !Array.isArray(cur[k]) ? cur[k] : (cur[k] = {});
  cur[keys[keys.length - 1]] = v;
  return o;
}

/** The groups and fields for one trade. */
export function profileGroups(trade) {
  const t = trade === "hvac" ? "hvac" : "roofing";
  return PROFILE_GROUPS.filter((g) => !g.trade || g.trade === t)
    .map((g) => ({ ...g, fields: g.fields.filter((f) => !f.trade || f.trade === t) }))
    .filter((g) => g.fields.length);
}

/** A stored value as the form shows it. */
export function toInput(kind, v) {
  if (kind === "bool") return v === true;
  if (kind === "a2p") return v === "approved";
  if (kind === "list") return Array.isArray(v) ? v.join("\n") : (v ?? "");
  if (kind === "windows") return Array.isArray(v) ? v.map((w) => `${w.days || ""}: ${(w.times || []).join(", ")}`).join("\n") : "";
  if (kind === "qa") return Array.isArray(v) ? v.map((q) => `${q.asked} | ${q.answer}`).join("\n") : "";
  return v === null || v === undefined ? "" : String(v);
}

/** What the form holds, as the value profile.save takes. */
export function fromInput(kind, raw) {
  const lines = (s) => String(s ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  if (kind === "bool") return raw === true;
  if (kind === "a2p") return raw === true ? "approved" : "not_filed";
  if (kind === "list") return lines(raw);
  if (kind === "number") return String(raw ?? "").trim() ? Number(raw) : null;
  if (kind === "windows") {
    return lines(raw).map((l) => {
      const i = l.indexOf(": ");
      const days = i >= 0 ? l.slice(0, i).trim() : l.endsWith(":") ? l.slice(0, -1).trim() : "";
      const rest = i >= 0 ? l.slice(i + 2) : l.endsWith(":") ? "" : l;
      return { days, times: rest.split(",").map((x) => x.trim()).filter(Boolean) };
    });
  }
  if (kind === "qa") {
    return lines(raw).map((l) => {
      const i = l.indexOf("|");
      return i < 0 ? { asked: l, answer: "" } : { asked: l.slice(0, i).trim(), answer: l.slice(i + 1).trim() };
    }).filter((q) => q.asked && q.answer);
  }
  return String(raw ?? "").trim();
}

/** "greeting: must say..." as "Greeting: must say ...", with the form's own label. */
export function problemText(p, trade) {
  const f = profileGroups(trade).flatMap((g) => g.fields).find((x) => x.path === p.field);
  const label = f ? f.label.split(/[(:.]/)[0].replace(/"/g, "").trim() : p.field;
  const msg = p.message === "empty" ? "needs an answer" : p.message === "no arrival times" ? "needs at least one arrival window" : p.message;
  return `${label}: ${msg}`;
}

// What the Script panel says about the last Apply.
export function scriptStatus(health, now = new Date()) {
  const h = health || {};
  if (h.profile !== "complete") return { tone: "bad", text: "Finish the business profile first." };
  if (!h.agent_applied_at) return { tone: "hot", text: "Not applied to Retell yet." };
  return { tone: "good", text: `Applied ${ago(h.agent_applied_at, now)}. The Setup checks say whether Retell still has it.` };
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
    { key: "profile", label: "Business profile complete", done: h.profile === "complete", hint: h.profile === "complete" ? "" : "Fill in the business profile on the intake call." },
    { key: "applied", label: "Applied to Retell", done: Boolean(h.agent_applied_at), hint: h.agent_applied_at ? "" : "Under Script, press Apply to Retell." },
    { key: "ghl", label: "GoHighLevel sub-account linked", done: Boolean(h.ghl_location), hint: h.ghl_location ? "" : "Under GoHighLevel, pick the client's sub-account or paste its token." },
    { key: "links", label: "Office alert and booking links tested", done: Boolean(client.alert_webhook_url && client.ghl_booking_webhook_url && h.links_tested),
      hint: !(client.alert_webhook_url && client.ghl_booking_webhook_url) ? "Under Details, paste the two links from the client's GoHighLevel workflows." : h.links_tested ? "" : "Under Details, press Send test messages." },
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
  "client.profile_saved": "Saved the business profile",
  "client.agent_applied": "Applied the script to Retell",
  "client.agent_apply_failed": "Apply to Retell failed",
  "client.links_tested": "Sent test messages to the office alert and booking links",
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

// ---------- billing (phase 1: read only) ----------

// "$300", "$164.52", "$1,234,567". Null means no price has been agreed yet.
export function money(cents) {
  if (cents === null || cents === undefined || cents === "") return "price not set";
  const n = Number(cents);
  const whole = n % 100 === 0;
  return `${n < 0 ? "-" : ""}$${(Math.abs(n) / 100).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

// Billing months and days are UTC calendar dates, the same as the console's day counts.
export function monthName(ymd) {
  return new Date(`${String(ymd).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function dayName(iso) {
  const d = new Date(String(iso).length === 10 ? `${iso}T00:00:00Z` : iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

const sumCents = (list) => (list.some((x) => x === null || x === undefined) ? null : list.reduce((a, x) => a + Number(x), 0));
const liveClients = (n) => `${n} live client${n === 1 ? "" : "s"}`;

function billRow(c) {
  return {
    name: c.client_name,
    live: c.service_ended_at ? `${dayName(c.go_live_at)} to ${dayName(c.service_ended_at)}` : `Live since ${dayName(c.go_live_at)}`,
    days: `${c.days_live} of ${c.days_in_month} days`,
    amount: money(c.amount_cents),
  };
}

/** One guarantee waiver due, in plain words. */
export function waiverText(w) {
  const when = monthName(w.month);
  const billed = w.charged_cents === null || w.charged_cents === undefined ? "" : ` Billed for that month: ${money(w.charged_cents)}.`;
  if (w.layer === 1) {
    const n = Number(w.layer1_misses);
    const what = n === 1 ? "1 missed call or late lead" : `${n} missed calls or late leads`;
    return `${w.client_name}, ${when}: ${what}. No Shinglebell fee for this client that month.${billed}`;
  }
  const until = w.free_until ? ` to ${dayName(w.free_until)}` : ` until it reaches ${w.target}`;
  return `${w.client_name}, ${when}: ${w.recovered_booked} of ${w.target} booked inspections by day 90. No Shinglebell fee from ${dayName(w.free_from)}${until}.${billed}`;
}

/**
 * The Billing page in words, from the console's billing.get answer: the price, this month so
 * far, last month, the next renewal (an estimate), the waivers due and the months already billed.
 */
export function billingSummary(b) {
  const price = b.agency?.price_per_client_cents;
  const of = (month) => (b.clients || []).filter((c) => c.month === month);
  const now = of(b.this_month), last = of(b.last_month);
  // Renewing on the 1st: this month's clients whose service doesn't end before then.
  const renewalAt = new Date(`${b.next_renewal}T00:00:00Z`);
  const renewing = now.filter((c) => !c.service_ended_at || new Date(c.service_ended_at) >= renewalAt);
  const renewTotal = sumCents(renewing.map((c) => c.price_cents));
  const prices = [...new Set(renewing.map((c) => c.price_cents))];
  const renewText = !renewing.length ? "No live clients to renew."
    : prices.length === 1 && renewTotal !== null ? `${liveClients(renewing.length)} × ${money(prices[0])} = ${money(renewTotal)}`
    : `${liveClients(renewing.length)}: ${money(renewTotal)}`;
  const months = [];
  for (const l of b.lines || []) {
    let m = months.find((x) => x.month === l.month);
    if (!m) months.push(m = { month: l.month, lines: [] });
    m.lines.push(l);
  }
  const period = (title, rows) => ({ title, total: money(sumCents(rows.map((c) => c.amount_cents))), count: liveClients(rows.length), rows: rows.map(billRow) });
  return {
    price: price === null || price === undefined
      ? "Your price per live client isn't set yet. Shinglebell will confirm it with you."
      : `${money(price)} per live client, per month. A client that goes live mid-month is charged for the days left in that month. A client that leaves is charged to the end of the month it leaves in.`,
    thisMonth: period(`${monthName(b.this_month)} so far`, now),
    lastMonth: period(monthName(b.last_month), last),
    renewal: { title: `Next renewal (estimate), ${dayName(b.next_renewal)}`, text: renewText },
    waivers: (b.waivers || []).map(waiverText),
    history: months.map((m) => {
      const numbers = [...new Set(m.lines.map((l) => l.stripe_invoice_number).filter(Boolean))];
      return { ...period(monthName(m.month), m.lines), invoice: numbers.length ? `Invoice ${numbers.join(", ")}` : "Invoice number not recorded yet" };
    }),
    invoices: "Invoices come from Shinglebell (Sans fin Inc.) by email through Stripe.",
  };
}
