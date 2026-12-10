// Shinglebell client dashboard. Reads the client's own rows from Supabase (row-level security
// does the scoping) or, with ?example=1, made-up example data under a banner.
//
// Four views behind the hash: #/overview, #/calls[/<call id>], #/leads[/<lead id>], #/inspections.
// The figures come from summary.js (month and guarantee) and console.js (everything else).

import { dollars, guaranteeStatus, monthFigures, monthKey, openBookings, speed } from "./summary.js";
import {
  addDays, bookings, callFacts, callSteps, clock, comingUp, duration, durationWords, fromZoned, LEAD_STATUS, leadFilters,
  leadRows, mondayOf, nightLog, originNote, parts, phone, reportWindow, sourceLabel, trackHours, trackPosition,
  transcriptLines, visitWindow, weekGrid, windowCounts,
} from "./console.js";
import { exampleData } from "./example.js";
import { loadScenario, makePlayer, prepare, realClock, virtualClock } from "./playground.js";

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => { $(id).hidden = !on; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const params = new URLSearchParams(location.search);
const DAY = 86400000;

// fresh: ids that just arrived (playground), drawn with a one-off flash. reveal: how many
// transcript lines to show while a playground call plays back (null shows all).
const state = { data: null, month: null, leadFilter: "All", weekOffset: null, callCache: {}, fresh: new Set(), reveal: null };
const fresh = (...ids) => ids.some((id) => id && state.fresh.has(id)) ? " fresh" : "";

// ---------- small pieces ----------

const PLAY = `<svg viewBox="0 0 22 22" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="10" stroke="#6e695d"/><path d="M9 7.5l5 3.5-5 3.5z" fill="#f2eee4"/></svg>`;
const tag = (t) => `<span class="tag ${esc(t.tone || "")}">${esc(t.text)}</span>`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const dayShort = (iso, tz) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", timeZone: tz });
const dayAndTime = (iso, tz, now) => {
  const p = parts(new Date(iso), tz), n = parts(now, tz);
  const same = p.y === n.y && p.m === n.m && p.d === n.d;
  return same ? clock(iso, tz) : `${dayShort(iso, tz)} ${clock(iso, tz)}`;
};

function play(recording, ms) {
  if (ms == null && !recording) return `<span class="play"></span>`;
  const inner = `${recording ? PLAY : ""}<span>${esc(duration(ms))}</span>`;
  return recording
    ? `<a class="play" href="${esc(recording)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" aria-label="Play the recording">${inner}</a>`
    : `<span class="play">${inner}</span>`;
}

function segments(filled, target, thisOne = false) {
  const n = Math.min(Math.max(target || 0, filled), 24);
  return `<div class="segments" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i < filled ? (thisOne && i === filled - 1 ? "this" : "on") : ""}"></i>`).join("")}</div>`;
}

function nowFor(data) { return data.now || new Date(); }

// The list views cover the last 30 days in the current month (so the 1st isn't empty) and the
// whole month otherwise.
function listRange(data, month) {
  const tz = data.client.timezone, now = nowFor(data);
  if (month === monthKey(now, tz)) return { start: new Date(now.getTime() - 30 * DAY), end: now, label: "Last 30 days" };
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
  return { start: fromZoned(tz, y, m, 1), end: fromZoned(tz, next.y, next.m, 1), label: monthName(month) };
}
const inRange = (iso, r) => iso && new Date(iso) >= r.start && new Date(iso) < r.end;
const monthName = (k) => new Date(`${k}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

// ---------- overview ----------

function guaranteePanel(data, now) {
  const { client, rows, progress } = data;
  const g = guaranteeStatus(client, rows, now, progress);
  const m = monthFigures(rows, g.month);
  const goLive = client.go_live_at ? new Date(client.go_live_at) : null;
  const daysLive = goLive ? Math.floor((now - goLive) / DAY) : null;
  const day90 = goLive ? new Date(goLive.getTime() + 90 * DAY) : null;
  const l1 = g.layer1.state === "on_track"
    ? { v: `<span class="good">0 missed</span>`, s: "Miss one, the month is free" }
    : { v: `<span class="bad">${g.layer1.misses} missed</span>`, s: "This month's retainer is free" };
  const l2 = g.layer2;
  const l2v = l2.state === "not_live" ? { v: "Not live", s: "Starts on go-live day", seg: "" }
    : l2.state === "no_target" ? { v: String(l2.booked), s: "Target not set yet", seg: "" }
    : {
      v: `<span class="${l2.state === "missed" ? "bad" : l2.state === "met" ? "good" : "hot"}">${l2.booked} / ${l2.target}</span>`,
      s: l2.state === "met" ? "Target met" : l2.state === "missed" ? "Below target: we keep working, no retainer" : `Recovered visits · ${plural(l2.daysLeft, "day")} left`,
      seg: segments(l2.booked, l2.target),
    };
  const l3 = g.layer3;
  const threshold = client.monthly_retainer_cents != null ? client.monthly_retainer_cents * 3 : null;
  let l3v;
  if (l3.state === "not_yet") {
    const soFar = m.hasRecovered && m.recoveredProjectedCents !== null ? m.recoveredProjectedCents + m.recoveredWonCents : null;
    const from = day90 ? day90.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: client.timezone }) : "day 90";
    l3v = { v: soFar === null ? "Day 90" : `${dollars(soFar)}<small>ESTIMATE</small>`, s: `Target ${threshold === null ? "not set" : dollars(threshold)} · counted from ${from}` };
  } else if (l3.state === "not_set") {
    l3v = { v: "Not set", s: "Needs your job value, close rate and retainer" };
  } else {
    l3v = { v: `<span class="${l3.state === "above" ? "good" : "bad"}">${dollars(l3.recoveredCents)}</span><small>THIS MONTH</small>`, s: `Target ${dollars(l3.thresholdCents)} (3× your retainer)` };
  }
  return `<section class="panel${state.fresh.size ? " fresh-panel" : ""}" aria-label="The guarantee">
    <div class="panel-head"><h2 class="panel-title">The guarantee</h2><span class="meta">${daysLive === null ? "not live yet" : daysLive <= 90 ? `day ${Math.max(daysLive, 0)} of 90` : `day ${daysLive}`}</span></div>
    <div class="g-row"><div class="g-line"><div><div class="g-name">Every call answered</div><div class="g-sub">${l1.s}</div></div><div class="g-value">${l1.v}</div></div></div>
    <div class="g-row"><div class="g-line"><div><div class="g-name">Booked inspections</div><div class="g-sub">${l2v.s}</div></div><div class="g-value">${l2v.v}</div></div>${l2v.seg}</div>
    <div class="g-row"><div class="g-line"><div><div class="g-name">Pays 3× what it costs</div><div class="g-sub">${l3v.s}</div></div><div class="g-value">${l3v.v}</div></div></div>
  </section>`;
}

function comingUpPanel(data, list, now) {
  const tz = data.client.timezone;
  const next = comingUp(list, now, 4);
  const rows = next.map((b) => {
    const p = parts(new Date(b.start), tz);
    const window = visitWindow(b.start, b.end, tz).split(", ")[1].replace(/ [AP]M/g, "");
    const href = b.callId ? `#/calls/${encodeURIComponent(b.callId)}` : b.leadId ? `#/leads/${encodeURIComponent(b.leadId)}` : "";
    const inner = `<span class="bar"></span><span class="when">${esc(dayShort(b.start, tz))} ${p.d}<br>${esc(window)}</span><span class="who">${esc(b.name)}${b.recovered ? "" : " · booked by office"}</span>`;
    return href ? `<a class="visit rec${fresh(b.uid)}" data-uid="${esc(b.uid)}" href="${href}">${inner}</a>` : `<div class="visit${b.recovered ? " rec" : ""}${fresh(b.uid)}" data-uid="${esc(b.uid)}">${inner}</div>`;
  }).join("");
  return `<section class="panel" aria-label="Coming up"><div class="panel-head"><h2 class="panel-title">Coming up</h2><a class="meta" href="#/inspections">calendar →</a></div>${rows || `<p class="empty">Nothing on the calendar yet.</p>`}</section>`;
}

function logPanel(data, list, month, now) {
  const tz = data.client.timezone;
  const isCurrent = month === monthKey(now, tz);
  const w = isCurrent ? reportWindow(now, tz) : listRange(data, month);
  const entries = nightLog({ events: data.events, calls: data.calls, leads: data.leads, bookingList: list, tz }, w).slice(0, isCurrent ? 12 : 10);
  const title = isCurrent ? (w.overnight ? "Night log" : "Today") : `Latest in ${monthName(month).split(" ")[0]}`;
  const range = isCurrent ? `${clock(w.start.toISOString(), tz)} → now · ${plural(entries.length, "event")}` : plural(entries.length, "event");
  const track = isCurrent && entries.length ? `<div class="track" aria-hidden="true">${entries.map((e) => `<span class="dot ${e.kind}" style="left:${(trackPosition(e.at, w) * 100).toFixed(2)}%"></span>`).join("")}</div>
    <div class="hours" aria-hidden="true">${trackHours(w, tz).map((h) => `<span style="left:${(h.pos * 100).toFixed(2)}%">${h.label}</span>`).join("")}</div>` : "";
  const rows = entries.map((e) => {
    const href = e.callId && e.kind !== "lead" ? `#/calls/${encodeURIComponent(e.callId)}` : e.leadId ? `#/leads/${encodeURIComponent(e.leadId)}` : "";
    const tone = e.kind === "urgent" || e.kind === "missed" ? "bad" : e.kind === "lead" ? "hot" : "";
    const inner = `<span class="log-time ${tone}">${esc(isCurrent ? clock(e.at, tz) : dayAndTime(e.at, tz, now))}</span>
      <span><span class="log-title">${esc(e.title)}</span><span class="log-detail" style="display:block">${esc(e.detail)}</span></span>
      <span class="tags">${e.tags.map(tag).join("")}</span>${play(e.recording, e.durationMs)}`;
    return href ? `<a class="log-row${fresh(e.callId, e.leadId)}" href="${href}">${inner}</a>` : `<div class="log-row${fresh(e.callId, e.leadId)}">${inner}</div>`;
  }).join("");
  return `<section class="panel" aria-label="${esc(title)}"><div class="panel-head"><h2 class="panel-title">${esc(title)}</h2><span class="meta">${esc(range)}</span></div>
    ${track}${rows || `<p class="empty">${isCurrent ? "Quiet so far. Calls and leads show up here as they happen." : "Nothing this month."}</p>`}</section>`;
}

function overviewDateline(data) {
  const tz = data.client.timezone, now = nowFor(data);
  return `${now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: tz })} · ${clock(now.toISOString(), tz)} · ${reportWindow(now, tz).label}`;
}

function renderOverview(data, month) {
  const { client, rows } = data;
  const tz = client.timezone, now = nowFor(data);
  const isCurrent = month === monthKey(now, tz);
  const list = bookings(data.jobEvents || []);
  const m = monthFigures(rows, month);
  const w = reportWindow(now, tz);
  const c = isCurrent ? windowCounts(data.events, list, w) : { answered: m.callsAnswered, booked: m.inspectionsBooked, missed: m.callsMissed + m.leadsLate };
  $("dateline").textContent = isCurrent ? overviewDateline(data) : monthName(month);
  const changed = state.fresh.size ? " fresh-num" : "";
  const head = `<h1 class="headline${changed}"><span class="hot">${c.answered}</span> ${c.answered === 1 ? "call" : "calls"} answered. <span class="hot">${c.booked}</span> ${c.booked === 1 ? "inspection" : "inspections"} booked. ${c.missed ? `<span class="bad">${c.missed}</span> missed.` : "Nothing missed."}</h1>`;
  const live = isCurrent && data.liveCall ? `<section class="panel live" aria-live="polite"><div class="live-head"><span>On a call now${data.liveCall.town ? ` · ${esc(data.liveCall.town)}` : ""}</span><span class="meta" id="live-timer">${esc(duration(now - new Date(data.liveCall.started_at)))}</span></div>
    <p class="fine">The receptionist is talking to ${esc(phone(data.liveCall.from_number) || "a caller")}. The transcript and recording appear in Calls when it ends.</p></section>` : "";
  const strip = `<div class="strip" role="group" aria-label="${esc(monthName(month))} in numbers">
    <div class="cell"><div class="cell-label">${esc(monthName(month).split(" ")[0].slice(0, 3))} · answered</div><div class="cell-value">${m.callsAnswered}</div></div>
    <div class="cell"><div class="cell-label">Missed</div><div class="cell-value ${m.callsMissed ? "bad" : "good"}">${m.callsMissed}</div></div>
    <div class="cell"><div class="cell-label">Sent to you</div><div class="cell-value">${m.callsTransferred}</div></div>
    <div class="cell"><div class="cell-label">Leads</div><div class="cell-value">${m.leadsReceived}</div></div>
    ${m.medianSecondsToFirstCall === null
      // A dash keeps the tile's big number short; the reason goes underneath, like the other tiles.
      ? `<div class="cell"><div class="cell-label">First call</div><div class="cell-value">—</div><div class="cell-sub">No leads yet</div></div>`
      : `<div class="cell"><div class="cell-label">First call</div><div class="cell-value hot">${esc(speed(m.medianSecondsToFirstCall).toUpperCase().replace(" S", " SEC"))}</div></div>`}
  </div>`;
  const pipe = `<div class="strip three" role="group" aria-label="Pipeline">
    <div class="cell"><div class="cell-label">Inspections booked</div><div class="cell-value">${m.inspectionsBooked}</div><div class="cell-sub">${m.inspectionsStillBooked} still on the calendar · ${m.inspectionsRecovered} recovered</div></div>
    <div class="cell"><div class="cell-label">Pipeline · estimate</div><div class="cell-value">${esc(dollars(m.projectedPipelineCents))}</div><div class="cell-sub">${m.hasRecovered && m.projectedPipelineCents !== null ? `${esc(dollars(m.recoveredProjectedCents))} of it recovered` : ""}</div></div>
    <div class="cell"><div class="cell-label">Signed · confirmed</div><div class="cell-value">${esc(dollars(m.wonRevenueCents))}</div><div class="cell-sub">${m.hasRecovered ? `${esc(dollars(m.recoveredWonCents))} of it recovered` : ""}</div></div>
  </div>
  <p class="note">${m.projectedPipelineCents === null
    ? "Projected pipeline needs your average job value and close rate."
    : `Projected pipeline is an estimate: the ${plural(m.inspectionsOpen, "booked inspection")} not yet won or lost × your average job value (${esc(dollars(client.avg_job_value_cents))}) × your close rate (${Math.round(Number(client.close_rate) * 100)}%). Signed revenue counts only jobs you've told us you won. These figures cover your whole business; the guarantee and the monthly statement count only recovered work.`}</p>`;
  $("view").innerHTML = `${head}${live}
    <div class="cols overview"><div class="stack"><div class="o1">${logPanel(data, list, month, now)}</div><div class="o4">${strip}</div><div class="o5">${pipe}</div></div>
    <div class="stack"><div class="o2" data-guarantee>${guaranteePanel(data, isCurrent ? now : new Date(`${month}-28T12:00:00Z`))}</div><div class="o3">${comingUpPanel(data, list, now)}</div></div></div>`;
}

// ---------- calls ----------

function renderCalls(data, month) {
  const tz = data.client.timezone, now = nowFor(data);
  const r = listRange(data, month);
  const list = bookings(data.jobEvents || []);
  const calls = data.calls.filter((c) => c.direction !== "outbound" && inRange(c.started_at, r)).sort((a, b) => new Date(b.started_at) - new Date(a.started_at));
  const booked = calls.filter((c) => list.some((b) => b.callId === c.call_id)).length;
  $("dateline").textContent = `Calls · ${r.label}`;
  const rows = calls.map((c) => {
    const f = callFacts(c, data.events, list);
    return `<a class="call-row" href="#/calls/${encodeURIComponent(c.call_id)}">
      <span class="log-time ${f.urgency === "emergency" ? "bad" : ""}">${esc(dayAndTime(c.started_at, tz, now))}</span>
      <span><span class="log-title">${esc([f.who, f.town].filter(Boolean).join(" · "))}</span><span class="log-detail" style="display:block">${esc(f.issue)}</span></span>
      <span class="tags">${f.tags.map(tag).join("")}</span>${play(c.recording_url, c.duration_ms)}</a>`;
  }).join("");
  $("view").innerHTML = `<h1 class="headline"><span class="hot">${calls.length}</span> ${calls.length === 1 ? "call" : "calls"} answered. <span class="hot">${booked}</span> booked on the call.</h1>
    <p class="sub">Every call the receptionist took, with what it was about and what came of it. Open one for the transcript and recording.</p>
    <div class="cols" style="grid-template-columns:minmax(0,1fr)"><section class="panel"><div class="panel-head"><h2 class="panel-title">Calls · ${esc(r.label)}</h2><span class="meta">newest first</span></div>${rows || `<p class="empty">No calls in this period.</p>`}</section></div>`;
}

async function renderCall(data, id) {
  const tz = data.client.timezone, now = nowFor(data);
  let call = data.calls.find((c) => c.call_id === id);
  if (data.loadCall && !state.callCache[id]) {
    $("view").innerHTML = `<p class="fine">Loading the call…</p>`;
    state.callCache[id] = await data.loadCall(id);
  }
  call = state.callCache[id] || call;
  if (!call) { $("view").innerHTML = `<a class="back" href="#/calls">← All calls</a><p class="sub">That call isn't in this dashboard.</p>`; return; }
  const list = bookings(data.jobEvents || []);
  const f = callFacts(call, data.events, list);
  const allLines = transcriptLines(call);
  // During a playground playback only the lines "said so far" are drawn, and the booking and
  // steps appear as the call reaches them.
  const lines = state.reveal === null ? allLines : allLines.slice(0, state.reveal);
  const done = lines.length === allLines.length;
  const bookedYet = done || lines.some((l) => l.who === "tool" && l.name === "book_inspection");
  const saidTools = new Set(lines.filter((l) => l.who === "tool").map((l) => l.name));
  if (!bookedYet) f.booking = null;
  const p = parts(new Date(call.started_at), tz), n = parts(now, tz);
  const day = p.y === n.y && p.m === n.m && p.d === n.d ? "Today" : new Date(call.started_at).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: tz });
  $("dateline").innerHTML = `<a class="back" href="#/calls">← Calls</a> &nbsp;/&nbsp; ${esc(day)}, ${esc(clock(call.started_at, tz))}`;
  const callerLabel = (f.name || "Caller").toUpperCase();
  const transcript = lines.length ? lines.map((l) => l.who === "tool"
    ? (l.name === "book_inspection" ? `<div class="line-tool">→ Booked the inspection on your calendar</div>` : l.name === "check_availability" ? `<div class="line-tool">→ Checked your calendar</div>` : l.name === "take_message" ? `<div class="line-tool">→ Logged a message for your office</div>` : l.name === "transfer_call" ? `<div class="line-tool">→ Transferred the call to you</div>` : "")
    : l.who === "agent"
      ? `<div class="line-agent"><div class="who">Receptionist</div><div class="line-text">${esc(l.text)}</div></div>`
      : `<div class="line-caller"><div class="who">${esc(callerLabel)}</div><div class="line-text">${esc(l.text)}</div></div>`).join("")
    : state.reveal !== null ? "" : `<p class="empty">No transcript was saved for this call.</p>`;
  const bars = Array.from({ length: 64 }, (_, i) => `<i style="height:${8 + Math.round(Math.abs(Math.sin(i * 1.7) * 20 + Math.cos(i * 0.6) * 6))}px"></i>`).join("");
  const progress = data.progress && data.progress.recovered_booked != null ? Number(data.progress.recovered_booked) : null;
  const target = data.client.guarantee_booked_target;
  const goLive = data.client.go_live_at ? new Date(data.client.go_live_at) : null;
  const counts = f.booking?.recovered && goLive && new Date(f.booking.bookedAt) >= goLive && new Date(f.booking.bookedAt) <= new Date(goLive.getTime() + 90 * DAY);
  const bookingPanel = f.booking ? `<section class="panel"><div class="panel-head" style="margin-bottom:0"><h2 class="panel-title">Booked on this call</h2>${f.booking.recovered ? tag({ text: "Recovered", tone: "hot" }) : ""}</div>
      <div class="big-when">${esc(visitWindow(f.booking.start, f.booking.end, tz).toUpperCase().replace(",", " ·"))}</div>
      <p class="fine">Free roof inspection.${counts ? `<span data-guarantee> Counts toward your 90-day number.</span>` : ""}</p>
      ${counts && progress !== null && target ? `<div class="g-row" data-guarantee style="margin-top:14px"><div class="g-line"><span class="meta">BOOKED INSPECTIONS</span><span class="meta" style="color:var(--cream)">NOW ${progress} / ${target}</span></div>${segments(progress, target, true)}<p class="fine" style="font-size:12px">The white segment is this call.</p></div>` : ""}
    </section>` : "";
  const num = call.from_number;
  const callerPanel = `<section class="panel"><div class="panel-head"><h2 class="panel-title">Caller</h2></div>
      <div class="caller-name">${esc(f.name || "Name not given")}</div>
      ${num ? `<div class="caller-num">${esc(phone(num))}</div>` : ""}
      <p class="fine" style="margin-top:4px">${esc([f.town, f.urgency ? `urgency: ${f.urgency}` : ""].filter(Boolean).join(" · "))}</p>
      ${num ? `<div class="actions"><a class="act primary" href="tel:${esc(num)}">Call ${esc((f.name || "back").split(" ")[0])}</a><a class="act" href="sms:${esc(num)}">Send a text</a></div>` : ""}
    </section>`;
  const steps = callSteps(call, data.events, list).filter(Boolean)
    .filter((s, i) => done || i === 0 || (s.tool && saidTools.has(s.tool)) || (s.hot && bookedYet))
    .map((s) => `<div class="step${s.hot ? " hot" : ""}"><span class="t">${s.at ? esc(new Date(s.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true, timeZone: tz }).replace(/ [AP]M$/, "")) : "·"}</span><i></i><span>${esc(s.text)}</span></div>`).join("");
  const title = `${f.urgency === "emergency" ? "Urgent call" : "Call"} at ${clock(call.started_at, tz)}`;
  $("view").innerHTML = `<div class="view-head"><h1 class="headline" style="max-width:none">${esc(title)}</h1>${f.booking ? `<span class="pill-hot">Inspection booked</span>` : ""}</div>
    <p class="sub">${esc([f.name ? `${f.name}${f.town ? ` in ${f.town}` : ""}` : phone(num), durationWords(call.duration_ms)].filter(Boolean).join(" · "))}</p>
    <div class="cols wide-side">
      <section class="panel"><div class="panel-head"><h2 class="panel-title">Transcript</h2><span class="meta">${esc(duration(call.duration_ms))}</span></div>
        ${call.recording_url ? `<audio controls preload="none" src="${esc(call.recording_url)}"></audio>` : `<div class="wave" aria-hidden="true">${bars}</div>`}
        <div class="transcript">${transcript}</div></section>
      <div class="stack">${bookingPanel}${callerPanel}<section class="panel"><div class="panel-head"><h2 class="panel-title">What the receptionist did</h2></div><div class="steps">${steps}</div></section></div>
    </div>`;
}

// ---------- leads ----------

function renderLeads(data, month, id) {
  const tz = data.client.timezone, now = nowFor(data);
  const r = listRange(data, month);
  const list = bookings(data.jobEvents || []);
  const all = leadRows(data.leads.filter((l) => inRange(l.received_at, r) || l.id === id), data.events, list);
  const filters = leadFilters(all);
  if (!filters.some((f) => f.label === state.leadFilter)) state.leadFilter = "All";
  const shown = state.leadFilter === "All" ? all : all.filter((x) => LEAD_STATUS[x.status].filter === state.leadFilter);
  const sel = all.find((x) => x.lead.id === id) || shown[0] || null;
  const m = monthFigures(data.rows, month);
  const med = m.medianSecondsToFirstCall;
  $("dateline").textContent = `Leads · ${r.label}`;
  const heroNum = med == null ? `<span>—</span>` : med < 90 ? `${Math.round(med)} <span class="hot">sec</span>` : med < 5400 ? `${Math.round(med / 60)} <span class="hot">min</span>` : `${(med / 3600).toFixed(1)} <span class="hot">hr</span>`;
  const rows = shown.map((x) => {
    const l = x.lead, st = LEAD_STATUS[x.status];
    const fast = x.secs != null && x.secs <= 60;
    return `<a class="lead-row${sel && sel.lead.id === l.id ? " on" : ""}" href="#/leads/${encodeURIComponent(l.id)}">
      <span class="lead-src">${esc(sourceLabel(l.source))}</span>
      <span><span class="lead-name" style="display:block">${esc(l.name || phone(l.phone) || "No name")}</span><span class="lead-what">${esc([l.message, x.town].filter(Boolean).join(" · "))}</span></span>
      <span class="lead-in">${esc(dayAndTime(l.received_at, tz, now))}</span>
      <span class="lead-secs ${sel && sel.lead.id === l.id && fast ? "hot" : ""}">${x.secs == null ? "—" : `${Math.round(x.secs)} sec`}</span>
      <span>${tag({ text: st.text, tone: st.tone === "hot" ? "solid" : st.tone })}</span></a>`;
  }).join("");
  $("view").innerHTML = `<div class="hero"><div class="hero-num">${heroNum}</div><div class="hero-copy"><strong>Median time from a form coming in to the first call.</strong><span>Leads that arrive outside calling hours (8 AM to 8 PM) are called at 8 AM and don't count against this.</span></div></div>
    <div class="cols lead-cols${id ? " picked" : ""}">
      <section class="panel"><div class="panel-head"><h2 class="panel-title">Leads · ${esc(r.label)}</h2><span class="meta">${plural(all.length, "lead")}</span></div>
        <div class="filters" role="group" aria-label="Filter leads">${filters.map((f) => `<button type="button" data-filter="${esc(f.label)}" class="${f.label === state.leadFilter ? "on" : ""}">${esc(f.label)} ${f.count}</button>`).join("")}</div>
        <div class="lead-head"><span>Source</span><span>Lead</span><span>Came in</span><span>Called</span><span>Status</span></div>
        ${rows || `<p class="empty">No leads in this period.</p>`}</section>
      ${sel ? leadDetail(data, sel, tz) : `<section class="panel"><p class="empty">Pick a lead to see what happened.</p></section>`}
    </div>`;
  $("view").querySelectorAll("[data-filter]").forEach((b) => { b.onclick = () => { state.leadFilter = b.dataset.filter; renderLeads(data, month, id); }; });
}

function leadDetail(data, x, tz) {
  const l = x.lead;
  const t = (iso) => iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: tz }).replace(/ [AP]M$/, "") : "—";
  const call = data.calls.find((c) => c.call_id === l.last_call_id);
  const LABEL = { lead_received: "Form came in", lead_call_placed: "Called", lead_contacted: "Picked up and talked to the receptionist", lead_unreached: "Not reached after 3 tries", opt_out: "Asked not to be contacted" };
  const steps = data.events
    .filter((e) => (e.details || {}).lead_id === l.id && LABEL[e.event_type])
    .map((e) => ({ at: e.occurred_at, text: e.event_type === "lead_call_placed" && (e.details || {}).attempt ? `Called (try ${e.details.attempt})` : LABEL[e.event_type] }));
  if (x.booking) steps.push({ at: x.booking.bookedAt, text: `Booked ${visitWindow(x.booking.start, x.booking.end, tz)}`, hot: true });
  steps.sort((a, b) => new Date(a.at) - new Date(b.at));
  const consent = l.consent && l.consent.text
    ? `Consent box ticked on the form${l.consent.captured_at ? ` at ${clock(l.consent.captured_at, tz)}` : ""}: "${l.consent.text}"`
    : "No consent for automated calls on this form, so the receptionist doesn't call it. Your office was told to call by hand.";
  return `<section class="panel" aria-label="Lead detail">
    <div class="detail-name">${esc(l.name || "No name")}</div>
    <div class="detail-meta">${esc([`${sourceLabel(l.source)} form`, l.message, x.town].filter(Boolean).join(" · "))}${l.phone ? `<br>${esc(phone(l.phone))}` : ""}</div>
    <div class="speed"><div><b>FORM IN</b><span>${esc(t(l.received_at))}</span></div><div><b class="hot">CALLED</b><span>${esc(t(x.firstCalledAt))}${x.secs != null ? ` <span class="hot">+${Math.round(x.secs)}s</span>` : ""}</span></div><div><b>BOOKED</b><span>${esc(x.booking ? t(x.booking.bookedAt) : "—")}</span></div></div>
    ${l.message ? `<div class="said">${esc(l.message)}<small>what they wrote on the form</small></div>` : ""}
    ${call ? `<a class="call-link" href="#/calls/${encodeURIComponent(call.call_id)}">${call.recording_url ? PLAY : ""}<span>Call ${esc(duration(call.duration_ms))}${x.booking ? ` · booked ${esc(visitWindow(x.booking.start, x.booking.end, tz))}` : ""}</span></a>` : ""}
    <div class="steps">${steps.map((s) => `<div class="step${s.hot ? " hot" : ""}"><span class="t">${esc(t(s.at))}</span><i></i><span>${esc(s.text)}</span></div>`).join("")}</div>
    <p class="fine foot">${esc(consent)} Calls only go out 8 AM to 8 PM; later leads get a call at 8 AM.</p>
  </section>`;
}

// ---------- inspections ----------

function renderInspections(data) {
  const tz = data.client.timezone, now = nowFor(data);
  const list = bookings(data.jobEvents || []);
  const thisMon = mondayOf(now, tz);
  if (state.weekOffset === null) {
    // Open on the week of the next visit, so a quiet Friday still shows what's coming.
    const next = comingUp(list, now, 1)[0];
    const nm = next ? mondayOf(new Date(next.start), tz) : thisMon;
    const diff = Math.round((Date.UTC(nm.y, nm.m - 1, nm.d) - Date.UTC(thisMon.y, thisMon.m - 1, thisMon.d)) / (7 * DAY));
    state.weekOffset = Math.max(0, Math.min(diff, 4));
  }
  const mon = addDays(thisMon, state.weekOffset * 7);
  const g = weekGrid(list, mon, tz);
  const last = g.days[g.days.length - 1];
  const fmt = (d) => new Date(Date.UTC(d.y, d.m - 1, d.d, 12)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const range = `${fmt(mon)} – ${fmt(last)}`;
  const which = state.weekOffset === 0 ? "This week" : state.weekOffset === 1 ? "Next week" : state.weekOffset === -1 ? "Last week" : `Week of ${fmt(mon)}`;
  const n = parts(now, tz);
  $("dateline").textContent = `Inspections · ${range}`;
  const cell = (b) => {
    const href = b.callId ? `#/calls/${encodeURIComponent(b.callId)}` : b.leadId ? `#/leads/${encodeURIComponent(b.leadId)}` : "";
    const done = b.outcome ? ` · ${b.outcome}` : "";
    const note = b.origin === "call" ? `from a call, ${dayAndTime(b.bookedAt, tz, now)}` : b.origin === "lead" ? `from a lead, booked ${dayAndTime(b.bookedAt, tz, now)}` : originNote(b.origin);
    const body = `<b>${esc(b.name)}</b><span>${esc(note)}</span>${b.recovered ? `<em>Recovered${esc(done)}</em>` : done ? `<em>${esc(b.outcome)}</em>` : ""}`;
    return href ? `<a class="card${b.recovered ? " rec" : ""}${b.outcome ? " done" : ""}${fresh(b.uid)}" data-uid="${esc(b.uid)}" href="${href}">${body}</a>` : `<div class="card${b.recovered ? " rec" : ""}${b.outcome ? " done" : ""}${fresh(b.uid)}" data-uid="${esc(b.uid)}">${body}</div>`;
  };
  const grid = `<div class="cal-grid" style="--days:${g.days.length}">
    <div class="cal-row"><div></div>${g.days.map((d) => `<div class="day-head${d.y === n.y && d.m === n.m && d.d === n.d ? " today" : ""}"><small>${d.wd}</small><b>${d.d}</b></div>`).join("")}</div>
    ${g.rows.map((r) => `<div class="cal-row body"><div>${esc(r.label)}</div>${r.cells.map((c) => `<div>${c.map(cell).join("")}</div>`).join("")}</div>`).join("")}
  </div>`;
  // On a phone the grid gives way to a list of days with visits.
  const agenda = `<div class="agenda">${g.days.map((d, i) => {
    const visits = g.rows.flatMap((r) => r.cells[i]);
    if (!visits.length) return "";
    return `<div class="agenda-day"><div class="day-head${d.y === n.y && d.m === n.m && d.d === n.d ? " today" : ""}"><small>${d.wd}</small><b>${d.d}</b></div>${visits.map((b) => `<div class="agenda-visit"><span class="meta">${esc(visitWindow(b.start, b.end, tz).split(", ")[1].replace(/ [AP]M/g, ""))}</span>${cell(b)}</div>`).join("")}</div>`;
  }).join("") || `<p class="empty" style="padding:0 18px 18px">No visits this week.</p>`}</div>`;
  const office = g.total - g.recovered;
  const open = openBookings(data.jobEvents || []).filter((b) => (b.details || {}).start_time && new Date(b.details.start_time) < now).slice(0, 40);
  const jobs = data.jobEvents ? `<section class="panel jobs" aria-labelledby="jobs-title"><div class="panel-head"><h2 class="panel-title" id="jobs-title">Mark jobs won or lost</h2><span class="meta">${plural(open.length, "visit")} waiting</span></div>
    <p class="fine">Visits that have happened with no outcome yet. Marking one won (with the contract price) or lost keeps your signed revenue, pipeline and monthly statement honest. If your CRM reports jobs to us, mark them there instead.</p>
    ${open.length ? open.map((b) => `<div class="job"><span class="meta">${esc(visitWindow(b.details.start_time, b.details.end_time, tz))}</span><span>${esc((b.details || {}).attendee_name || "Homeowner")}</span>
      <form data-uid="${esc(b.external_id)}"><label class="meta" for="amt-${esc(b.external_id)}">Contract $</label><input id="amt-${esc(b.external_id)}" name="amount" inputmode="decimal" placeholder="18,500"><button class="primary" type="submit">Won</button><button type="button" data-lost>Lost</button></form></div>`).join("")
      : `<p class="empty">Every visit so far has an outcome.</p>`}
    <p id="jobs-msg" class="fine" role="status"></p></section>` : "";
  $("view").innerHTML = `<div class="view-head"><h1 class="headline" style="max-width:20ch">${esc(which)}: <span class="hot">${g.recovered}</span> of ${plural(g.total, "visit")} recovered</h1>
      <div class="week-nav"><button type="button" data-week="-1" aria-label="Previous week">‹</button><button type="button" data-week="1" aria-label="Next week">›</button></div></div>
    <div class="legend"><span><i></i>Recovered: came from a call, lead or follow-up of ours.<span data-guarantee>&nbsp;Counts toward your guarantee.</span></span><span><i class="office"></i>Booked by your office. Not counted.</span></div>
    <section class="panel cal"><div class="panel-head"><h2 class="panel-title">${esc(which)} · ${esc(range)}</h2><span class="meta"><span class="hot">${g.recovered} recovered</span> · ${office} booked by your office</span></div>
      <div class="cal-scroll">${grid}</div>${agenda}</section>
    ${jobs}`;
  $("view").querySelectorAll("[data-week]").forEach((b) => { b.onclick = () => { state.weekOffset += Number(b.dataset.week); renderInspections(data); }; });
  $("view").querySelectorAll(".job form").forEach((form) => {
    const act = async (outcome) => {
      const amount = Number(String(form.elements.amount.value).replace(/[$,\s]/g, ""));
      if (outcome === "won" && !(amount > 0)) { $("jobs-msg").textContent = "Type the contract amount first."; return; }
      $("jobs-msg").textContent = "Saving…";
      try {
        await (data.saveJob || (async () => {}))(form.dataset.uid, outcome, outcome === "won" ? amount : null);
        $("jobs-msg").textContent = outcome === "won" ? `Marked won at ${dollars(Math.round(amount * 100))}. Reload to see the totals change.` : "Marked lost.";
        form.closest(".job").remove();
      } catch (err) {
        $("jobs-msg").textContent = err.message || String(err);
      }
    };
    form.onsubmit = (ev) => { ev.preventDefault(); act("won"); };
    form.querySelector("[data-lost]").onclick = () => act("lost");
  });
}

// ---------- router ----------

function where() {
  const [, view = "overview", id] = location.hash.replace(/^#/, "").split("/").map(decodeURIComponent);
  return { v: ["overview", "calls", "leads", "inspections"].includes(view) ? view : "overview", id };
}

// Draws the current view. route() also scrolls to the top; the playground redraws in place.
function draw() {
  const data = state.data;
  if (!data) return;
  const { v, id } = where();
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === v));
  const q = new URLSearchParams({ month: state.month });
  if (params.get("example") === "1" || params.get("playground")) q.set("example", "1");
  if (params.get("client")) q.set("client", params.get("client"));
  $("statement-link").href = `statement.html?${q}`;
  const run = v === "calls" ? (id ? renderCall(data, id) : renderCalls(data, state.month))
    : v === "leads" ? renderLeads(data, state.month, id)
    : v === "inspections" ? renderInspections(data)
    : renderOverview(data, state.month);
  Promise.resolve(run).catch((err) => { $("error").textContent = err.message || String(err); show("error"); });
}

function route() {
  draw();
  window.scrollTo(0, 0);
}

// ---------- playground mode ----------
// ?playground=<name> plays dashboard/playground/<name>.json over the example data. The banner
// and demo badge stay on screen. The recorder (playground/record.mjs) calls window.playground.play().
async function playground(name) {
  const scenario = await loadScenario(name);
  const { data, held } = prepare(scenario);
  document.body.classList.add("playground");
  // "hide": ["guarantee"] keeps guarantee wording off screen in recordings for ads, where it may
  // only be quoted word for word (legal/guarantee.md).
  for (const h of scenario.hide || []) document.body.classList.add(`pg-hide-${h}`);
  // recording=1: the recorder drives a virtual clock frame by frame (window.playground.frame).
  const recording = params.get("recording") === "1";
  const clock = recording ? virtualClock() : realClock();
  let tween = null;
  start(data);
  const page = {
    go(view) {
      const hash = `#/${view}`;
      if (location.hash === hash) route(); else location.hash = hash;
    },
    refresh: draw,
    setFresh(ids) { state.fresh = new Set(ids); },
    setReveal(n) { state.reveal = n; },
    // A second line under the example banner (phone layout only), e.g. where a call came from.
    setNote(text) {
      const b = $("example-banner");
      let note = b.querySelector(".banner-note");
      if (!text) { if (note) note.remove(); return; }
      if (!note) { note = document.createElement("span"); note.className = "banner-note"; b.appendChild(note); }
      note.textContent = text;
    },
    lineTimes() {
      const { v, id } = where();
      const call = v === "calls" && id ? data.calls.find((c) => c.call_id === id) : null;
      return call ? transcriptLines(call).map((l) => l.at) : [];
    },
    lineCount() {
      const { v, id } = where();
      const call = v === "calls" && id ? data.calls.find((c) => c.call_id === id) : null;
      return call ? transcriptLines(call).length : 0;
    },
    updateClock() {
      if (where().v !== "overview") return;
      $("dateline").textContent = overviewDateline(data);
      const t = $("live-timer");
      if (t && data.liveCall) t.textContent = duration(data.now - new Date(data.liveCall.started_at));
    },
    scroll(to) {
      const max = document.documentElement.scrollHeight - innerHeight;
      let y = null;
      if (to === "top") y = 0;
      else if (to === "bottom") y = max;
      else if (/^(center|center-phone|upper-phone):/.test(to)) {
        if (to.includes("-phone:") && innerWidth >= 860) return;
        const el = document.querySelector(to.slice(to.indexOf(":") + 1));
        const r = el && el.getBoundingClientRect();
        if (!r || !r.height) return; // hidden at this size
        // "upper" puts the middle of the element a third of the way down, clear of a caption
        // along the bottom.
        const at = to.startsWith("upper") ? 0.36 : 0.5;
        y = scrollY + r.top + r.height / 2 - innerHeight * at;
      } else {
        const el = document.querySelector(to);
        if (!el) return;
        const r = el.getBoundingClientRect();
        // Keep the newest line well above the bottom edge, where a video caption may sit. On a
        // phone keep more room: Shorts and Reels cover the bottom quarter of the frame.
        const room = innerWidth < 860 ? 380 : 300;
        if (r.bottom > innerHeight - (room - 30) || r.top < 0) y = scrollY + r.bottom - innerHeight + room;
      }
      if (y === null) return;
      y = Math.max(0, Math.min(max, y));
      if (recording) tween = { from: scrollY, to: y, start: clock.now(), dur: 450 };
      else window.scrollTo({ top: y, behavior: "smooth" });
    },
  };
  const player = makePlayer(scenario, data, held, page, clock);
  let done = false;
  const seen = new Map();
  window.playground = {
    scenario,
    play: () => player.play(),
    stop: () => player.stop(),
    // For the recorder: start, then call frame() once per video frame.
    start() { player.play().then(() => { done = true; }); },
    async frame(ms = 1000 / 30) {
      await clock.advance(ms);
      const t = clock.now();
      if (tween) {
        const k = Math.min(1, (t - tween.start) / tween.dur);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        window.scrollTo(0, tween.from + (tween.to - tween.from) * e);
        if (k >= 1) tween = null;
      }
      // CSS animations follow the virtual clock too: each starts when it first appears.
      for (const a of document.getAnimations()) {
        if (!seen.has(a)) seen.set(a, t);
        a.pause();
        a.currentTime = t - seen.get(a);
      }
      return { done, t };
    },
  };
  if (params.get("autoplay") !== "0") setTimeout(() => player.play(), 1200);
}

function fillMonths(rows, tz, now) {
  const months = new Set(rows.map((r) => String(r.month).slice(0, 7)));
  months.add(monthKey(now, tz));
  const sorted = [...months].sort().reverse();
  $("month").innerHTML = sorted.map((k) => `<option value="${k}">${esc(monthName(k))}</option>`).join("");
  return sorted[0];
}

function start(data) {
  state.data = data;
  document.body.classList.remove("pre");
  show("app");
  document.querySelector(".tabs").hidden = false;
  $("client-name").textContent = data.client.name;
  document.title = `${data.client.name} · Shinglebell`;
  const live = Boolean(data.client.go_live_at) && new Date(data.client.go_live_at) <= nowFor(data);
  $("receptionist").classList.toggle("off", !live);
  $("receptionist").querySelector("span").textContent = live ? "Answering, 24/7" : "Not live yet";
  state.month = fillMonths(data.rows, data.client.timezone, nowFor(data));
  $("month").value = state.month;
  $("month").onchange = () => { state.month = $("month").value; route(); };
  window.addEventListener("hashchange", route);
  route();
}

// ---------- Supabase mode ----------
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
      const { error } = await sb.auth.signInWithOtp({
        email: $("email").value.trim(),
        options: { shouldCreateUser: false, emailRedirectTo: location.href.split("#")[0] },
      });
      $("signin-msg").textContent = error ? "That email isn't set up yet. Ask us to add it." : "Check your email for the sign-in link.";
    };
    sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_IN") location.reload(); });
    return;
  }
  show("sign-out");
  $("sign-out").onclick = async () => { await sb.auth.signOut(); location.reload(); };

  const clients = await sb.from("clients").select("id, slug, name, timezone, is_demo, go_live_at, guarantee_booked_target, monthly_retainer_cents, avg_job_value_cents, close_rate").order("name");
  if (clients.error) throw clients.error;
  // Agency members get the Agency page (their clients, keys and connections). One with no clients
  // yet starts there.
  const agency = await sb.from("agency_members").select("agency_id").limit(1);
  const isAgency = !agency.error && agency.data.length > 0;
  if (isAgency) show("agency-link");
  const client = clients.data.find((c) => c.slug === params.get("client")) || clients.data[0];
  if (!client && isAgency) { location.replace("agency.html"); return; }
  if (!client) throw new Error("Your account isn't linked to a company yet. Ask us to link it.");
  // Agency staff can read every client of their agency (row-level security): pick one here.
  if (clients.data.length > 1) {
    const sw = $("client-switch");
    sw.innerHTML = clients.data.map((c) => `<option value="${esc(c.slug)}">${esc(c.name)}${c.is_demo ? " (demo)" : ""}</option>`).join("");
    sw.value = client.slug;
    sw.onchange = () => { const q = new URLSearchParams(location.search); q.set("client", sw.value); location.search = q.toString(); };
    show("client-switch");
    show("client-name", false);
  }
  // A demo client's numbers are made up (test calls on the demo line): say so, like example mode.
  if (client.is_demo) { show("example-banner"); document.body.classList.add("has-banner"); $("example-banner").textContent = "Demo account: test calls, not a client result."; show("demo-badge"); }

  const since = new Date(Date.now() - 62 * DAY).toISOString();
  const win = reportWindow(new Date(), client.timezone);
  // Routine follow-up sends are left out so calls, leads and bookings stay visible.
  const QUIET = "(followup_sent,first_response,consent_captured,contact_excluded,lead_call_failed)";
  const CALL_LIST = "call_id, direction, from_number, call_status, started_at, ended_at, duration_ms, outcome, recording_url, analysis";
  const [rows, events, progress, calls, recent, leads, jobEvents] = await Promise.all([
    sb.from("monthly_summary").select("*").eq("client_id", client.id).order("month"),
    sb.from("events").select("occurred_at, event_type, outcome, call_id, external_id, details").eq("client_id", client.id)
      .not("event_type", "in", QUIET).gte("occurred_at", since).order("occurred_at", { ascending: false }).limit(2000),
    sb.from("guarantee_progress").select("recovered_booked, all_booked, day_90_at").eq("client_id", client.id).maybeSingle(),
    sb.from("calls").select(CALL_LIST).eq("client_id", client.id).gte("started_at", since).order("started_at", { ascending: false }).limit(1000),
    // Tool calls carry the caller's name and town, so load them for the overnight calls only.
    sb.from("calls").select("call_id, transcript_with_tool_calls").eq("client_id", client.id).gte("started_at", win.start.toISOString()).limit(100),
    sb.from("leads").select("id, source, name, phone, address, message, consent, received_at, status, attempts, first_attempt_at, contacted_at, last_call_id")
      .eq("client_id", client.id).gte("received_at", since).order("received_at", { ascending: false }).limit(1000),
    sb.from("events").select("occurred_at, event_type, external_id, details").eq("client_id", client.id)
      .in("event_type", ["inspection_booked", "inspection_cancelled", "inspection_rescheduled", "job_won", "job_lost"]).order("occurred_at", { ascending: false }).limit(3000),
  ]);
  for (const r of [rows, events, progress, calls, recent, leads, jobEvents]) if (r.error) throw r.error;
  const tools = new Map(recent.data.map((c) => [c.call_id, c.transcript_with_tool_calls]));
  const callRows = calls.data.map((c) => ({ ...c, transcript_with_tool_calls: tools.get(c.call_id) || null }));
  const ongoing = callRows.find((c) => ["ongoing", "registered"].includes(c.call_status) && c.direction !== "outbound" && Date.now() - new Date(c.started_at) < 3600000);
  const loadCall = async (id) => {
    const { data, error } = await sb.from("calls").select(`${CALL_LIST}, transcript, transcript_with_tool_calls`).eq("call_id", id).maybeSingle();
    if (error) throw error;
    return data;
  };
  const saveJob = async (uid, outcome, amount) => {
    const { error } = await sb.rpc("mark_booking_outcome", { p_booking_uid: uid, p_outcome: outcome, p_amount_dollars: amount });
    if (error) throw error;
  };
  start({
    client, rows: rows.data, events: events.data, progress: progress.data, calls: callRows, leads: leads.data,
    jobEvents: jobEvents.data, liveCall: ongoing ? { from_number: ongoing.from_number, started_at: ongoing.started_at } : null, loadCall, saveJob,
  });
}

(async () => {
  try {
    if (params.get("playground")) {
      show("example-banner"); document.body.classList.add("has-banner");
      show("demo-badge");
      await playground(params.get("playground"));
    } else if (params.get("example") === "1") {
      show("example-banner"); document.body.classList.add("has-banner");
      show("demo-badge");
      start(exampleData());
    } else {
      await live();
    }
  } catch (err) {
    $("error").textContent = err.message || String(err);
    show("error");
  }
})();
