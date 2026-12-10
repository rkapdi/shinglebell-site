// The console screens' logic: the overnight window, the night log, leads, calls and the week
// calendar. No DOM, no network: tested in console_test.js. Figures for the guarantee and the
// month still come from summary.js.

const RECOVERED_ORIGINS = new Set(["call", "lead", "reactivation", "estimate_followup"]);

// ---------- time on the client's clock ----------

// The wall-clock parts of `d` in time zone `tz`.
export function parts(d, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", weekday: "short",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute, wd: p.weekday };
}

// The instant that reads y-m-d h:min on the wall clock in `tz`.
export function fromZoned(tz, y, m, d, h = 0, min = 0) {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const offsetAt = (t) => {
    const p = parts(new Date(t), tz);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - t;
  };
  let t = guess - offsetAt(guess);
  const again = offsetAt(t);
  if (guess - again !== t) t = guess - again; // a DST change between the guess and the answer
  return new Date(t);
}

// The calendar day `n` days after {y, m, d}.
export function addDays({ y, m, d }, n) {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

// The Monday of the week `d` falls in, on the client's calendar.
export function mondayOf(d, tz) {
  const p = parts(d, tz);
  return addDays(p, -WD[p.wd]);
}

// What the overview headline covers. Before noon it is the overnight report (since 6 PM
// yesterday); from noon it is today so far.
export function reportWindow(now, tz) {
  const p = parts(now, tz);
  if (p.h < 12) {
    const y = addDays(p, -1);
    return { start: fromZoned(tz, y.y, y.m, y.d, 18), end: now, label: "Since 6 PM yesterday", overnight: true };
  }
  return { start: fromZoned(tz, p.y, p.m, p.d, 0), end: now, label: "Today so far", overnight: false };
}

const inWindow = (iso, w) => {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= w.start.getTime() && t <= w.end.getTime();
};

// ---------- formatting ----------

export function clock(iso, tz) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
}

const hourLabel = (p, withPeriod) => {
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  const t = p.min ? `${h12}:${String(p.min).padStart(2, "0")}` : String(h12);
  return withPeriod ? `${t} ${p.h < 12 ? "AM" : "PM"}` : t;
};

// "Mon Nov 30, 8–10 AM", or "Tue Dec 1, 10 AM–12 PM" when the window crosses noon.
export function visitWindow(start, end, tz) {
  const s = parts(new Date(start), tz);
  const day = new Date(start).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz }).replace(",", "");
  if (!end) return `${day}, ${hourLabel(s, true)}`;
  const e = parts(new Date(end), tz);
  const samePeriod = (s.h < 12) === (e.h < 12);
  return `${day}, ${samePeriod ? hourLabel(s, false) : hourLabel(s, true)}–${hourLabel(e, true)}`;
}

export function duration(ms) {
  if (!ms && ms !== 0) return "";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function durationWords(ms) {
  const s = Math.round((ms || 0) / 1000);
  const m = Math.floor(s / 60);
  return m ? `${m} min ${s % 60} sec` : `${s} sec`;
}

// "+18135550147" -> "(813) 555-0147"
export function phone(e164) {
  const m = String(e164 || "").match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (e164 || "");
}

// The town from "12 Oak St, Brandon, FL 33511" or "Brandon, FL".
export function townOf(address) {
  const bits = String(address || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (bits.length >= 3) return bits[bits.length - 2];
  if (bits.length === 2) return /^[A-Z]{2}\b/.test(bits[1]) ? bits[0] : bits[1];
  return bits[0] && !/\d/.test(bits[0]) ? bits[0] : "";
}

// ---------- bookings ----------

// Every booking still on the calendar (cancelled ones dropped, reschedules moved), with where it
// came from. `events` are inspection and job rows.
export function bookings(events) {
  const d = (e) => e.details || {};
  const byTime = [...events].sort((a, b) => new Date(a.occurred_at) - new Date(b.occurred_at));
  const cancelled = new Set(byTime.filter((e) => e.event_type === "inspection_cancelled").map((e) => d(e).original_uid || e.external_id));
  const moved = new Map();
  for (const e of byTime.filter((x) => x.event_type === "inspection_rescheduled")) {
    const uid = d(e).original_uid || d(e).previous_uid;
    if (uid && d(e).start_time) moved.set(uid, { start: d(e).start_time, end: d(e).end_time || null });
  }
  const outcome = new Map();
  for (const e of byTime) {
    if ((e.event_type === "job_won" || e.event_type === "job_lost") && d(e).booking_uid) outcome.set(d(e).booking_uid, e.event_type === "job_won" ? "won" : "lost");
  }
  return byTime
    .filter((e) => e.event_type === "inspection_booked" && !cancelled.has(e.external_id))
    .map((e) => {
      const mv = moved.get(e.external_id);
      const origin = d(e).origin || "other";
      return {
        uid: e.external_id,
        bookedAt: e.occurred_at,
        start: mv ? mv.start : d(e).start_time,
        end: mv ? mv.end : d(e).end_time || null,
        name: d(e).attendee_name || "Homeowner",
        phone: d(e).attendee_phone || d(e).booker_phone || null,
        notes: d(e).notes || "",
        origin,
        callId: d(e).origin_call_id || null,
        leadId: d(e).origin_lead_id || null,
        recovered: RECOVERED_ORIGINS.has(origin),
        outcome: outcome.get(e.external_id) || null,
      };
    })
    .filter((b) => b.start);
}

export function comingUp(list, now, n = 4) {
  return list.filter((b) => new Date(b.start) > now).sort((a, b) => new Date(a.start) - new Date(b.start)).slice(0, n);
}

const ORIGIN_NOTE = {
  call: "from a call the receptionist took",
  lead: "from a lead we called",
  reactivation: "old customer, re-engaged",
  estimate_followup: "old quote, re-engaged",
  other: "booked by your office",
};
export const originNote = (o) => ORIGIN_NOTE[o] || ORIGIN_NOTE.other;

// ---------- calls ----------

const safeJSON = (s) => {
  if (s && typeof s === "object") return s;
  try { return JSON.parse(s); } catch { return {}; }
};

// The lines of a call: {who: "agent" | "caller", text} and {who: "tool", name, args}.
export function transcriptLines(call) {
  const t = call?.transcript_with_tool_calls;
  if (Array.isArray(t) && t.length) {
    // Retell times each word (seconds from the start of the call). A tool call has no time of its
    // own, so it takes the end of the last thing said before it.
    let last = null;
    return t.flatMap((x) => {
      const w = Array.isArray(x.words) && x.words.length ? x.words : null;
      const at = w && Number.isFinite(w[0].start) ? w[0].start : null;
      if (w && Number.isFinite(w[w.length - 1].end)) last = w[w.length - 1].end;
      if (x.role === "agent" && x.content?.trim()) return [{ who: "agent", text: x.content.trim(), at }];
      if (x.role === "user" && x.content?.trim()) return [{ who: "caller", text: x.content.trim(), at }];
      if (x.role === "tool_call_invocation") return [{ who: "tool", name: x.name, args: safeJSON(x.arguments), at: last }];
      return [];
    });
  }
  const out = [];
  for (const line of String(call?.transcript || "").split("\n")) {
    const m = line.match(/^(Agent|User):\s*(.*)$/);
    if (m) out.push({ who: m[1] === "Agent" ? "agent" : "caller", text: m[2] });
    else if (line.trim() && out.length) out[out.length - 1].text += ` ${line.trim()}`;
  }
  return out;
}

// What the call was about, who it was and what came of it, from whatever the call left behind.
export function callFacts(call, events, bookingList) {
  const mine = events.filter((e) => e.call_id === call.call_id);
  const ended = mine.find((e) => e.event_type === "call_ended");
  const message = mine.find((e) => e.event_type === "message_taken");
  const extraction = { ...(call.analysis?.custom_analysis_data || {}), ...((ended?.details || {}).extraction || {}) };
  const tools = transcriptLines(call).filter((l) => l.who === "tool");
  const toolArgs = Object.assign({}, ...tools.map((t) => t.args || {}));
  const booking = bookingList.find((b) => b.callId === call.call_id) || null;
  // caller_name is our own tool's field; Retell's built-in Cal.com booking tool sends `name`.
  const name = booking?.name || toolArgs.caller_name || toolArgs.name || (message?.details || {}).caller_name || null;
  const town = townOf(toolArgs.property_address || (message?.details || {}).address);
  const urgency = extraction.urgency || (message?.details || {}).urgency || toolArgs.urgency || null;
  const issue = extraction.issue_summary || toolArgs.issue_summary || toolArgs.message || (message?.details || {}).message || (ended?.details || {}).summary || call.analysis?.call_summary || "";
  const outcome = call.outcome || ended?.outcome || null;
  const tags = [];
  if (urgency === "emergency") tags.push({ text: "Urgent", tone: "bad" });
  if (booking?.recovered) tags.push({ text: "Recovered", tone: "hot" });
  else if (booking) tags.push({ text: "Booked", tone: "hot" });
  if (outcome === "message_taken") tags.push({ text: "Message", tone: "" });
  if (outcome === "transferred") tags.push({ text: "Sent to you", tone: "" });
  if (outcome === "abandoned") tags.push({ text: "Hung up", tone: "" });
  return { name, town, urgency, issue, outcome, booking, message, tags, who: name || phone(call.from_number) || "Unknown caller" };
}

const TOOL_STEP = {
  check_availability: "Checked your calendar for open windows",
  take_message: "Took a message for your office",
  transfer_call: "Put the caller through to you",
};

// "What the receptionist did", oldest first. Timed steps come from events; tool calls take their
// time from the transcript when it has word timings, and sit after the answer in the order they
// happened.
export function callSteps(call, events, bookingList) {
  const mine = events.filter((e) => e.call_id === call.call_id);
  const at = (e) => e.occurred_at;
  const timed = [];
  const answered = mine.find((e) => e.event_type === "call_received");
  timed.push({ at: answered ? at(answered) : call.started_at, text: "Answered the call" });
  const msg = mine.find((e) => e.event_type === "message_taken");
  if (msg) {
    timed.push({ at: at(msg), text: `Took a message (${(msg.details || {}).urgency || "routine"})` });
    if ((msg.details || {}).notified) timed.push({ at: at(msg), text: "Texted your office the message" });
  }
  const tr = mine.find((e) => e.event_type === "call_transferred");
  if (tr) timed.push({ at: at(tr), text: "Put the caller through to you" });
  const booking = bookingList.find((b) => b.callId === call.call_id);
  if (booking) timed.push({ at: booking.bookedAt, text: "Booked it on your calendar", hot: true });
  const ended = mine.find((e) => e.event_type === "call_ended");
  if (ended || call.ended_at) timed.push({ at: ended ? at(ended) : call.ended_at, text: `Call ended · ${durationWords(call.duration_ms)}` });
  timed.sort((a, b) => new Date(a.at) - new Date(b.at));
  const untimed = transcriptLines(call)
    .filter((l) => l.who === "tool" && TOOL_STEP[l.name] && !(l.name === "take_message" && msg) && !(l.name === "transfer_call" && tr))
    .map((l) => ({ at: l.at != null && call.started_at ? new Date(new Date(call.started_at).getTime() + l.at * 1000).toISOString() : null, text: TOOL_STEP[l.name], tool: l.name }));
  return [timed[0], ...untimed, ...timed.slice(1)];
}

// ---------- leads ----------

const SOURCE = { web_form: "Website", facebook: "Facebook", google_lsa: "Google", angi: "Angi", other: "Other" };
export const sourceLabel = (s) => SOURCE[s] || "Other";

export const LEAD_STATUS = {
  booked: { text: "Booked", tone: "hot", filter: "Booked" },
  talked: { text: "Talked", tone: "line", filter: "Talked, not booked" },
  trying: { text: "Trying", tone: "dash", filter: "Still trying" },
  waiting: { text: "Waiting", tone: "dash", filter: "Still trying" },
  unreached: { text: "No answer", tone: "bad", filter: "Not reached" },
  by_hand: { text: "Call by hand", tone: "line", filter: "Call by hand" },
  opted_out: { text: "Opted out", tone: "", filter: "Opted out" },
};

// One row per lead, newest first, with how fast it was first called and how it ended up.
export function leadRows(leads, events, bookingList) {
  const placed = new Map();
  for (const e of events) {
    if (e.event_type !== "lead_call_placed") continue;
    const id = (e.details || {}).lead_id;
    if (!id) continue;
    const prev = placed.get(id);
    if (!prev || new Date(e.occurred_at) < new Date(prev.occurred_at)) placed.set(id, e);
  }
  return [...leads].sort((a, b) => new Date(b.received_at) - new Date(a.received_at)).map((l) => {
    const first = placed.get(l.id);
    const secs = first && (first.details || {}).seconds_since_received != null
      ? Number(first.details.seconds_since_received)
      : l.first_attempt_at ? (new Date(l.first_attempt_at) - new Date(l.received_at)) / 1000 : null;
    const booking = bookingList.find((b) => b.leadId === l.id) || null;
    const status = booking ? "booked"
      : l.status === "contacted" ? "talked"
      : l.status === "unreached" ? "unreached"
      : l.status === "opted_out" ? "opted_out"
      : ["no_consent", "no_phone", "not_set_up"].includes(l.status) ? "by_hand"
      : (l.attempts || 0) > 0 ? "trying" : "waiting";
    return { lead: l, secs, firstCalledAt: first?.occurred_at || l.first_attempt_at || null, booking, status, town: townOf(l.address) };
  });
}

export function leadFilters(rows) {
  const counts = new Map();
  for (const r of rows) {
    const f = LEAD_STATUS[r.status].filter;
    counts.set(f, (counts.get(f) || 0) + 1);
  }
  const order = ["Booked", "Talked, not booked", "Still trying", "Not reached", "Call by hand", "Opted out"];
  return [{ label: "All", count: rows.length }, ...order.filter((f) => counts.has(f)).map((f) => ({ label: f, count: counts.get(f) }))];
}

export function median(nums) {
  const v = nums.filter((n) => n !== null && n !== undefined && !Number.isNaN(n)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// ---------- the overview ----------

// Counts for the headline within the report window.
export function windowCounts(events, bookingList, w) {
  const inW = events.filter((e) => inWindow(e.occurred_at, w));
  const late = inW.filter((e) => e.event_type === "lead_call_placed" && String((e.details || {}).attempt) === "1"
    && String((e.details || {}).in_hours) === "true" && !(e.details || {}).deferred && Number((e.details || {}).seconds_since_received) > 60).length;
  return {
    answered: inW.filter((e) => e.event_type === "call_received").length,
    booked: bookingList.filter((b) => inWindow(b.bookedAt, w)).length,
    missed: inW.filter((e) => e.event_type === "call_missed").length + late,
  };
}

const LEAD_KIND = { web_form: "Web lead", facebook: "Facebook lead", google_lsa: "Google lead", angi: "Angi lead", other: "Lead" };

// The night log: calls, missed calls and leads in the window, newest first.
export function nightLog({ events, calls, leads, bookingList, tz }, w) {
  const out = [];
  for (const c of calls) {
    if (c.direction === "outbound" || !inWindow(c.started_at, w)) continue;
    const f = callFacts(c, events, bookingList);
    const detail = [f.issue && f.issue.replace(/\.?$/, "."), f.booking ? `Booked ${visitWindow(f.booking.start, f.booking.end, tz)}.` : ""].filter(Boolean).join(" ");
    out.push({
      at: c.started_at, kind: f.urgency === "emergency" ? "urgent" : "call",
      title: [f.urgency === "emergency" ? "Urgent call" : "Call", f.who, f.town].filter(Boolean).join(" · "),
      detail, tags: f.tags, callId: c.call_id, recording: c.recording_url || null, durationMs: c.duration_ms,
    });
  }
  for (const e of events) {
    if (e.event_type !== "call_missed" || !inWindow(e.occurred_at, w)) continue;
    out.push({ at: e.occurred_at, kind: "missed", title: "Missed call", detail: "The receptionist didn't answer this one. It counts against this month's guarantee.", tags: [{ text: "Missed", tone: "bad" }], callId: e.call_id || null });
  }
  for (const r of leadRows(leads.filter((l) => inWindow(l.received_at, w)), events, bookingList)) {
    const l = r.lead;
    const said = r.secs != null ? `Called back in ${Math.round(r.secs)} seconds.` : "";
    const detail = {
      booked: `${said} Booked ${r.booking ? visitWindow(r.booking.start, r.booking.end, tz) : ""}.`,
      talked: `${said} Talked, not booked yet.`,
      trying: `${said} Not reached yet; trying again.`,
      waiting: "Came in outside calling hours. We call at 8 AM.",
      unreached: `${said} Not reached after 3 tries.`,
      by_hand: "No call consent on the form. Your office was told to call by hand.",
      opted_out: "Asked not to be contacted.",
    }[r.status].trim();
    const st = LEAD_STATUS[r.status];
    const call = calls.find((c) => c.call_id === l.last_call_id);
    out.push({
      at: l.received_at, kind: "lead",
      title: [LEAD_KIND[l.source] || "Lead", l.name || phone(l.phone) || "No name", r.town].filter(Boolean).join(" · "),
      detail, tags: [r.booking?.recovered ? { text: "Recovered", tone: "hot" } : { text: st.text, tone: st.tone }],
      leadId: l.id, callId: call?.call_id || null, recording: call?.recording_url || null, durationMs: call?.duration_ms ?? null,
    });
  }
  return out.sort((a, b) => new Date(b.at) - new Date(a.at));
}

// Where an entry sits on the window's timeline, 0 to 1.
export function trackPosition(iso, w) {
  const span = w.end - w.start;
  return span > 0 ? Math.min(1, Math.max(0, (new Date(iso) - w.start) / span)) : 0;
}

// Hour labels for the timeline: every two hours from the window's first whole hour.
export function trackHours(w, tz) {
  const out = [];
  const p = parts(w.start, tz);
  let t = fromZoned(tz, p.y, p.m, p.d, p.h).getTime();
  if (t < w.start.getTime()) t += 3600000;
  for (; t <= w.end.getTime(); t += 2 * 3600000) {
    const q = parts(new Date(t), tz);
    out.push({ pos: trackPosition(new Date(t).toISOString(), w), label: `${q.h % 12 === 0 ? 12 : q.h % 12}${q.h < 12 ? "A" : "P"}` });
  }
  return out;
}

// ---------- the week calendar ----------

const SLOTS = [[8, 10], [10, 12], [12, 14], [14, 16], [16, 18]];
const slotLabel = ([a, b]) => `${a % 12 || 12}–${b % 12 || 12}`;

// Monday to Saturday (Sunday too if anything is booked on it), in two-hour rows. The 4–6 PM row
// only appears when something is in it.
export function weekGrid(bookingList, monday, tz) {
  const startT = fromZoned(tz, monday.y, monday.m, monday.d);
  const sun = addDays(monday, 7);
  const endT = fromZoned(tz, sun.y, sun.m, sun.d);
  const inWeek = bookingList.filter((b) => new Date(b.start) >= startT && new Date(b.start) < endT);
  const dayCount = inWeek.some((b) => parts(new Date(b.start), tz).wd === "Sun") ? 7 : 6;
  const days = Array.from({ length: dayCount }, (_, i) => {
    const d = addDays(monday, i);
    return { ...d, wd: ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"][i] };
  });
  const slotOf = (h) => Math.max(0, Math.min(SLOTS.length - 1, SLOTS.findIndex(([a, b]) => h >= a && h < b) === -1 ? (h < 8 ? 0 : SLOTS.length - 1) : SLOTS.findIndex(([a, b]) => h >= a && h < b)));
  const cells = SLOTS.map(() => days.map(() => []));
  for (const b of inWeek.sort((x, y) => new Date(x.start) - new Date(y.start))) {
    const p = parts(new Date(b.start), tz);
    cells[slotOf(p.h)][WD[p.wd]]?.push(b);
  }
  const rows = SLOTS.map((s, i) => ({ label: slotLabel(s), cells: cells[i] })).filter((r, i) => i < 4 || r.cells.some((c) => c.length));
  return { days, rows, total: inWeek.length, recovered: inWeek.filter((b) => b.recovered).length };
}
