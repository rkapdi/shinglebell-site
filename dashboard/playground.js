// Playground mode: ?playground=<scenario> plays a scripted scenario through the real dashboard
// for screen recordings. It starts from the example data (example.js), holds some of it back,
// and releases it on a timeline while the clock moves, exactly as the rows would arrive from
// Supabase. Nothing here talks to a database or sends anything.
//
// A scenario is playground/<name>.json:
//   start  "02:06:30" or "-1 21:00" (day offset from the example's today, then the time)
//   weekday "Wed": the example's today is the latest Wednesday (today, if it is one), so the
//          day on screen doesn't depend on when the scenario is recorded
//   move   { "call:ex-maria": "12:14:04" } moves a call to that time on the example's today,
//          with its events and the booking made on it (booked the same number of seconds in)
//   hold   ["call:ex-maria", "booking:ex-b-maria", "lead:ex-l-derek"]
//   steps  [{ at: seconds, ...one or more of the actions below }]
//     view        "overview" | "calls/ex-maria" | "leads/ex-l-derek" | "inspections"
//     clock       jump to a time, same form as start
//     tick        { to: "02:10:16", over: 5 }  run the clock forward over `over` seconds
//     live_call   { from: "+1813...", town: "Brandon" } shows "On a call now"; null hides it
//     release     refs from `hold` to put back (they flash once where they appear)
//     transcript  { reveal: n } shows the first n lines of the open call; { play: 1.6 } reveals
//                 one more line every 1.6 seconds until the end; { real: 6 } reveals each line
//                 when it was said on the call (Retell word timings), six times faster;
//                 { edit: { keep: [[0, 7.45], [8.78, 18.45]], gap: 0.45 } } plays a condensed
//                 cut of the call at real speed: only the kept stretches (seconds of the
//                 recording), back to back with `gap` between them. Lines from a dropped
//                 stretch appear when the next kept one starts. video/scripts/sound.mjs cuts
//                 the recording from the same list, so text and audio stay in step.
//                 Add call: "ex-maria" to start the cut before that call's page is open (for
//                 instance while the live-call card shows, when the receptionist picks up);
//                 the lines said so far are on the page when it opens
//     scroll      "top" | "bottom" | a CSS selector to bring into view
//                 "center:<selector>" centres it; "center-phone:<selector>" only in the phone layout;
//                 "upper-phone:<selector>" puts it a third of the way down (phone layout)
//     note        "Real call to our demo line" adds a second banner line (phone layout); null removes it
//     hide        (top level) ["guarantee"] keeps guarantee wording off screen, for ads;
//                 "figures" hides the month's numbers and the pipeline dollars (the overview
//                 strip, with "Sent to you", and the pipeline panel); "jobs" hides the
//                 "Mark jobs won or lost" panel under the calendar (it has a contract $ field)
//     end         true: the scenario is over (the recorder stops here)

import { exampleData } from "./example.js";
import { addDays, fromZoned, parts, transcriptLines } from "./console.js";

const RECOVERED = new Set(["call", "lead", "reactivation", "estimate_followup"]);

export async function loadScenario(name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error("Scenario names are lowercase letters, digits and dashes.");
  const res = await fetch(`playground/${name}.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`There is no scenario called "${name}" in dashboard/playground/.`);
  return res.json();
}

// "02:07:04" or "-1 21:48" -> a Date on the example company's clock.
export function clockAt(data, spec) {
  const tz = data.client.timezone;
  const m = String(spec).trim().match(/^(?:(-?\d+)\s+)?(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) throw new Error(`Can't read the time "${spec}". Use "02:07" or "-1 21:48".`);
  const day = addDays(parts(data.today, tz), Number(m[1] || 0));
  return new Date(fromZoned(tz, day.y, day.m, day.d, Number(m[2]), Number(m[3])).getTime() + Number(m[4] || 0) * 1000);
}

const monthOf = (data) => {
  const p = parts(data.today, data.client.timezone);
  return `${p.y}-${String(p.m).padStart(2, "0")}`;
};

// Moves the referenced rows between the data and the held-back store, and keeps the month's
// counts and the guarantee progress in step with what is visible. `sign` is -1 to hold, +1 to
// release.
function shift(data, store, refs, sign) {
  const from = sign < 0 ? data : store;
  const to = sign < 0 ? store : data;
  const row = data.rows.find((r) => String(r.month).slice(0, 7) === monthOf(data));
  const bump = (k, n) => { if (row && row[k] != null) row[k] = Number(row[k]) + n * sign; };
  const fresh = [];
  for (const ref of refs) {
    const [kind, id] = String(ref).split(":");
    const take = (key, pred) => {
      const moving = (from[key] || []).filter(pred);
      from[key] = (from[key] || []).filter((x) => !pred(x));
      to[key] = [...(to[key] || []), ...moving];
      return moving;
    };
    if (kind === "call") {
      const calls = take("calls", (c) => c.call_id === id);
      take("events", (e) => e.call_id === id);
      if (calls.some((c) => c.direction !== "outbound")) bump("calls_answered", 1);
      if (calls.some((c) => c.outcome === "message_taken")) bump("messages_taken", 1);
      if (calls.some((c) => c.outcome === "transferred")) bump("calls_transferred", 1);
      fresh.push(id);
    } else if (kind === "booking") {
      const booked = take("jobEvents", (e) => e.external_id === id);
      take("events", (e) => e.external_id === id && e.event_type?.startsWith("inspection_"));
      if (booked.length) {
        const recovered = RECOVERED.has((booked[0].details || {}).origin);
        for (const k of ["inspections_booked", "inspections_still_booked", "inspections_open"]) bump(k, 1);
        if (recovered) {
          bump("inspections_recovered", 1);
          if (data.progress && data.progress.recovered_booked != null) data.progress.recovered_booked = Number(data.progress.recovered_booked) + sign;
        }
      }
      fresh.push(id);
    } else if (kind === "lead") {
      take("leads", (l) => l.id === id);
      take("events", (e) => (e.details || {}).lead_id === id);
      bump("leads_received", 1);
      fresh.push(id);
    } else {
      throw new Error(`Can't hold "${ref}". Use call:, booking: or lead:.`);
    }
  }
  const order = (a, b) => new Date(b.occurred_at || b.started_at || b.received_at) - new Date(a.occurred_at || a.started_at || a.received_at);
  for (const key of ["events", "calls", "leads", "jobEvents"]) if (data[key]) data[key].sort(order);
  return fresh;
}

// The day the example takes as today: the latest scenario.weekday, or the real today.
export function exampleDay(scenario, from = new Date()) {
  const tz = "America/New_York"; // example.js
  const order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  if (!scenario.weekday) return from;
  const want = order.indexOf(scenario.weekday);
  if (want < 0) throw new Error(`Can't read the weekday "${scenario.weekday}". Use Mon, Tue, … Sun.`);
  const p = parts(from, tz);
  const d = addDays(p, -((order.indexOf(p.wd) - want + 7) % 7));
  return fromZoned(tz, d.y, d.m, d.d, 12, 0);
}

// Moves a call (and what hangs off it) to another time on the example's today.
function moveCall(data, id, spec) {
  const call = data.calls.find((c) => c.call_id === id);
  if (!call) throw new Error(`Can't move "${id}": no such call.`);
  const delta = clockAt(data, spec).getTime() - new Date(call.started_at).getTime();
  const later = (iso) => (iso ? new Date(new Date(iso).getTime() + delta).toISOString() : iso);
  call.started_at = later(call.started_at);
  call.ended_at = later(call.ended_at);
  const bookingIds = new Set(data.jobEvents.filter((e) => (e.details || {}).origin_call_id === id).map((e) => e.external_id));
  for (const e of data.events) if (e.call_id === id || bookingIds.has(e.external_id)) e.occurred_at = later(e.occurred_at);
  for (const e of data.jobEvents) if (bookingIds.has(e.external_id) && !data.events.includes(e)) e.occurred_at = later(e.occurred_at);
}

// The example data with the scenario's rows held back and the clock at its start.
export function prepare(scenario, base = exampleData(exampleDay(scenario))) {
  const data = base;
  data.today = data.now;
  data.liveCall = null;
  for (const [ref, spec] of Object.entries(scenario.move || {})) {
    const [kind, id] = String(ref).split(":");
    if (kind !== "call") throw new Error(`Can't move "${ref}". Only calls can be moved (call:<id>).`);
    moveCall(data, id, spec);
  }
  const held = { events: [], calls: [], leads: [], jobEvents: [] };
  shift(data, held, scenario.hold || [], -1);
  data.now = clockAt(data, scenario.start || "07:02");
  return { data, held };
}

export function release(data, held, refs) {
  return shift(data, held, refs, +1);
}

// Where each line falls on a condensed cut of the call (see `transcript.edit` above). `times` are
// seconds on the recording; the result is seconds from the start of the cut. A line said in a
// dropped stretch shows when the next kept stretch starts; lines after the last one, at its end.
export function editTimes(times, { keep, gap = 0.45 }) {
  const starts = [];
  let t = 0;
  for (const [a, b] of keep) { starts.push(t); t += b - a + gap; }
  const end = t - gap;
  let prev = 0;
  return times.map((x) => {
    if (x == null) return prev;
    const i = keep.findIndex(([, b]) => x < b);
    prev = i < 0 ? end : starts[i] + Math.max(0, x - keep[i][0]);
    return prev;
  });
}

// Clocks for the player. The real one is for watching in a browser; the virtual one is for the
// recorder, which advances time one video frame at a time so every frame is exact.
export function realClock() {
  return { now: () => performance.now(), wait: (ms) => new Promise((r) => setTimeout(r, ms)) };
}

export function virtualClock() {
  let t = 0;
  const waiters = [];
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return {
    now: () => t,
    wait: (ms) => new Promise((r) => waiters.push({ due: t + ms, r })),
    // Moves time forward, waking each waiter in turn and letting what it starts run.
    async advance(ms) {
      const target = t + ms;
      for (;;) {
        waiters.sort((a, b) => a.due - b.due);
        if (!waiters.length || waiters[0].due > target) break;
        const w = waiters.shift();
        t = Math.max(t, w.due);
        w.r();
        await flush();
      }
      t = target;
      await flush();
    },
  };
}

// Runs the steps against the page. `page` is what the dashboard lends the player:
//   go(view), refresh(), setFresh(ids), setReveal(n | null), setNote(text), lineCount(), lineTimes(), updateClock(), scroll(where)
export function makePlayer(scenario, data, held, page, clock = realClock()) {
  let stopped = false;
  const wait = (ms) => clock.wait(ms).then(() => { if (stopped) throw new Error("stopped"); });
  let reveal = null;

  async function tick(to, over) {
    const from = data.now.getTime(), target = clockAt(data, to).getTime();
    const steps = Math.max(1, Math.round(over * 4));
    for (let i = 1; i <= steps; i++) {
      await wait((over * 1000) / steps);
      data.now = new Date(from + ((target - from) * i) / steps);
      page.updateClock();
    }
  }

  // A call's line times, whether or not its page is open (or the call is still held back).
  const timesOf = (id) => {
    const call = [...(data.calls || []), ...(held.calls || [])].find((c) => c.call_id === id);
    if (!call) throw new Error(`transcript.call: there is no call "${id}".`);
    return transcriptLines(call).map((l) => l.at);
  };

  // Reveals each line when it was said on the real call, sped up `speed` times. Lines without a
  // time come right after the one before.
  async function playTranscriptReal(speed, edit, callId) {
    const raw = callId ? timesOf(callId) : page.lineTimes();
    const times = edit ? editTimes(raw, edit) : raw;
    const started = clock.now();
    let prev = 0;
    while (reveal < times.length) {
      const t = times[reveal] != null ? times[reveal] : prev;
      prev = t;
      const due = started + (t * 1000) / speed - clock.now();
      if (due > 0) await wait(due);
      reveal += 1;
      page.setReveal(reveal);
      page.refresh();
      page.scroll(".transcript > :last-child");
    }
  }

  async function playTranscript(every) {
    const total = page.lineCount();
    while (reveal < total) {
      await wait(every * 1000);
      reveal += 1;
      page.setReveal(reveal);
      page.refresh();
      page.scroll(".transcript > :last-child");
    }
  }

  async function run(step) {
    const jobs = [];
    if (step.clock) { data.now = clockAt(data, step.clock); page.updateClock(); }
    if ("live_call" in step) {
      data.liveCall = step.live_call ? { ...step.live_call, from_number: step.live_call.from, started_at: data.now.toISOString() } : null;
      page.refresh();
    }
    if (step.release) {
      page.setFresh(release(data, held, step.release));
      page.refresh();
      jobs.push(wait(2600).then(() => page.setFresh([])));
    }
    if ("transcript" in step) {
      const t = step.transcript;
      if (t && t.reveal != null) { reveal = t.reveal; page.setReveal(reveal); page.refresh(); }
      if (t && t.play) { if (reveal === null) reveal = 0; jobs.push(playTranscript(Number(t.play))); }
      if (t && t.real) { if (reveal === null) reveal = 0; jobs.push(playTranscriptReal(Number(t.real))); }
      if (t && t.edit) { if (reveal === null) reveal = 0; jobs.push(playTranscriptReal(1, t.edit, t.call)); }
      if (t === null) { reveal = null; page.setReveal(null); }
    }
    if ("note" in step) page.setNote(step.note);
    if (step.view) page.go(step.view);
    if (step.scroll) page.scroll(step.scroll);
    if (step.tick) jobs.push(tick(step.tick.to, Number(step.tick.over || 3)));
    return Promise.all(jobs);
  }

  return {
    async play() {
      const started = clock.now();
      const pending = [];
      for (const step of [...(scenario.steps || [])].sort((a, b) => a.at - b.at)) {
        const due = started + step.at * 1000 - clock.now();
        if (due > 0) await wait(due);
        if (step.end) break;
        pending.push(run(step));
      }
      await Promise.race([Promise.all(pending), wait(0)]);
      return { seconds: (clock.now() - started) / 1000 };
    },
    stop() { stopped = true; },
  };
}
