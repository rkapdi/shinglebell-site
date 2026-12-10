// Example data for ?example=1: one storm night at a made-up roofing company, the same story the
// design file tells. Times are set on the company's clock relative to today, and the page
// pretends it is 7:02 AM so the overnight report reads as it would first thing in the morning.
// Shown only under the "Example data" banner; never a client result.

import { addDays, fromZoned, mondayOf, parts } from "./console.js";

// `base` is the day the example takes as today (a playground scenario can pin a weekday).
export function exampleData(base = new Date()) {
  const tz = "America/New_York";
  const today = parts(base, tz);
  const at = (dayOffset, h, m = 0, s = 0) => {
    const d = addDays(today, dayOffset);
    return new Date(fromZoned(tz, d.y, d.m, d.d, h, m).getTime() + s * 1000).toISOString();
  };
  const now = new Date(at(0, 7, 2));
  const mon = mondayOf(now, tz);
  const next = addDays(mon, 7);
  const wk = (dayIndex, h) => {
    const d = addDays(next, dayIndex);
    return fromZoned(tz, d.y, d.m, d.d, h).toISOString();
  };
  // The first Friday after today.
  const comingFri = (h) => {
    const ahead = ((5 - ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(today.wd) + 7) % 7) || 7;
    const d = addDays(today, ahead);
    return fromZoned(tz, d.y, d.m, d.d, h).toISOString();
  };
  const last = (dayIndex, h) => {
    const d = addDays(mon, dayIndex - 7);
    return fromZoned(tz, d.y, d.m, d.d, h).toISOString();
  };
  const sundayOffset = -((["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(today.wd)) || 7);
  const k = `${today.y}-${String(today.m).padStart(2, "0")}`;
  const prevD = addDays({ y: today.y, m: today.m, d: 1 }, -1);
  const prev = `${prevD.y}-${String(prevD.m).padStart(2, "0")}`;

  const tool = (name, args) => ({ role: "tool_call_invocation", name, arguments: JSON.stringify(args) });
  const agent = (content) => ({ role: "agent", content });
  const user = (content) => ({ role: "user", content });
  // An utterance with Retell's word timings, kept to the first and last word (seconds into the call).
  // Start times are the ones Retell showed for each line; end times are estimated.
  const said = (role, start, end, content) => {
    const w = content.split(" ");
    return { role, content, words: [{ word: w[0], start, end: start }, { word: w[w.length - 1], start: end, end }] };
  };

  const calls = [
    // A real test call to the Retell demo line (2026-11-25, call_364c309ad821eadd5201ec7a85d),
    // copied word for word with its timings and tool calls; the caller was played by the owner.
    // Only the clock is moved, to 2:07 AM on the example night. The booking tool's email
    // argument is left out.
    {
      call_id: "ex-maria", direction: "inbound", from_number: "+18135550147", call_status: "ended",
      started_at: at(0, 2, 7, 4), ended_at: at(0, 2, 8, 52), duration_ms: 108000, outcome: "booked", recording_url: null,
      analysis: {
        call_summary: "Brandon reported a stain on his garage ceiling after last night's storm, with no active dripping. An inspection was booked for Friday from 8–10 AM; he will provide the exact street address when called.",
        custom_analysis_data: { urgency: "soon", caller_type: "new_lead", outcome: "booked", issue_summary: "There is a stain on the garage ceiling since last night's storm, but no dripping so far." },
      },
      transcript_with_tool_calls: [
        said("agent", 0, 7, "Thanks for calling Shinglebell Roofing. This is the AI assistant on our demo line, and this call may be recorded. What's going on with your roof?"),
        said("user", 8, 18, "Yeah. So this is Brandon. So there's this stain on the garage ceiling since last night's storm. There's no dripping so far."),
        said("agent", 19, 22, "Is the property in Hillsborough, Pinellas, or Pasco County?"),
        said("user", 24, 31, "So the property is in Florida three three five one one."),
        said("agent", 33, 34.5, "What's the street address?"),
        said("user", 37, 38.5, "I don't remember right now."),
        said("agent", 39, 42, "No problem. What’s the best callback number for you?"),
        said("user", 43, 46.5, "Eight one three five five five zero one four seven."),
        said("agent", 47, 52, "I’ve got eight one three, five five five, zero one four seven. Is that right?"),
        said("user", 53, 54.5, "Yeah. That's correct."),
        tool("check_availability", { start_time: "2026-11-27T08:00:00", end_time: "2026-11-28T12:00:00", event_type_id: "7998102", timezone: "America/New_York" }),
        said("agent", 56, 61, "I’ve got Friday morning, eight to ten or ten to noon. Which works better?"),
        said("user", 62, 63, "Say again?"),
        said("agent", 64, 69, "Friday has an eight to ten window, or ten to noon. Which one works?"),
        said("user", 70, 71, "Eight to ten."),
        said("agent", 72, 75, "What’s the property address for the inspection?"),
        said("user", 76, 81.5, "F l three three five one one. Just put that in right now, and then when you guys call me, I'll go with more information."),
        said("agent", 82, 84.5, "I’ll use the Tampa ZIP for now. Is"),
        said("user", 85, 85.5, "Yeah."),
        said("agent", 85.5, 86, "your name Brandon?"),
        said("user", 86, 87.5, "Yeah. That's correct."),
        tool("book_inspection", { time: "2026-11-27T08:00:00", name: "Brandon", notes: "Property address: Florida 33511, exact street address to be provided on callback. Callback number: 813-555-0147. Urgency: soon. Stain on garage ceiling since last night's storm, no dripping so far.", event_type_id: "7998102", timezone: "America/New_York" }),
        said("agent", 91, 101, "You’re booked for Friday, eight to ten. The inspector calls about 30 minutes ahead, and an adult needs to be home. Since this is a demo line, nobody will actually come out."),
        said("user", 102, 104, "Yeah. Makes sense. Thank you. Bye bye."),
        said("agent", 106, 107.5, "You’re welcome. Take care."),
        tool("end_call", { execution_message: "You’re welcome. Take care." }),
      ],
    },
    {
      call_id: "ex-ron", direction: "inbound", from_number: "+18135550163", call_status: "ended",
      started_at: at(-1, 21, 48), ended_at: at(-1, 21, 49, 18), duration_ms: 78000, outcome: "message_taken", recording_url: null,
      analysis: { custom_analysis_data: { urgency: "routine", caller_type: "new_lead", issue_summary: "Asked about gutter guards" } },
      transcript_with_tool_calls: [
        agent("Thanks for calling Shinglebell Roofing, this is the after-hours line. How can I help?"),
        user("Hi, I wanted to ask about gutter guards. No rush."),
        agent("I can have someone from the office call you. What's the best time?"),
        user("After 9 tomorrow is fine. Ron S., in Lithia."),
        tool("take_message", { caller_type: "new_lead", caller_name: "Ron S.", callback_number: "8135550163", property_address: "Lithia, FL", message: "Asked about gutter guards. Call back after 9 AM.", urgency: "routine" }),
        agent("Done. The office will call you after 9 tomorrow morning."),
      ],
    },
    {
      call_id: "ex-rosa", direction: "inbound", from_number: "+18135550178", call_status: "ended",
      started_at: at(sundayOffset, 21, 40), ended_at: at(sundayOffset, 21, 43, 5), duration_ms: 185000, outcome: "booked", recording_url: null,
      analysis: { custom_analysis_data: { urgency: "soon", caller_type: "new_lead", issue_summary: "Shingles blown off near the chimney" } },
      transcript_with_tool_calls: [
        agent("Thanks for calling Shinglebell Roofing, this is the after-hours line. How can I help?"),
        user("A few shingles came off near the chimney in the wind."),
        tool("check_availability", {}),
        tool("book_inspection", { caller_name: "Rosa D.", property_address: "Tampa, FL 33612", issue_summary: "Shingles blown off near the chimney", urgency: "soon" }),
        agent("You're booked for Thursday between 2 and 4. The inspector will call about 30 minutes before."),
      ],
    },
    {
      call_id: "ex-pat", direction: "inbound", from_number: "+18135550121", call_status: "ended",
      started_at: at(-2, 10, 14), ended_at: at(-2, 10, 15, 4), duration_ms: 52000, outcome: "transferred", recording_url: null,
      analysis: { custom_analysis_data: { urgency: "routine", caller_type: "existing_customer", issue_summary: "Existing customer with a question about an invoice" } },
      transcript_with_tool_calls: [
        agent("Thanks for calling Shinglebell Roofing. How can I help?"),
        user("I had my roof done last month and have a question about the invoice."),
        tool("transfer_call", {}),
        agent("Let me put you through to the office now."),
      ],
    },
    {
      call_id: "ex-dale", direction: "inbound", from_number: "+18135550190", call_status: "ended",
      started_at: at(-3, 13, 5), ended_at: at(-3, 13, 6, 10), duration_ms: 70000, outcome: "message_taken", recording_url: null,
      analysis: { custom_analysis_data: { urgency: "routine", caller_type: "supplier_or_sales", issue_summary: "Supplier asking about a delivery window" } },
      transcript_with_tool_calls: [
        user("This is Dale at the supply yard about Friday's delivery."),
        tool("take_message", { caller_type: "supplier_or_sales", caller_name: "Dale (supply yard)", message: "Supplier asking about a delivery window for Friday.", urgency: "routine" }),
      ],
    },
    { call_id: "ex-linda-call", direction: "outbound", started_at: at(-1, 19, 31, 31), duration_ms: 125000, outcome: "booked", recording_url: null },
    { call_id: "ex-derek-call", direction: "outbound", started_at: at(-1, 8, 14, 32), duration_ms: 108000, outcome: "booked", recording_url: null },
  ];

  const consent = (t) => ({ text: "I agree that Shinglebell Roofing may call and text me at this number about my request, including with automated calls. Consent isn't required to buy.", page_url: "https://example.com/free-inspection", captured_at: t });
  const leads = [
    { id: "ex-l-derek", source: "facebook", name: "Derek T.", phone: "+18135550192", address: "Riverview, FL", message: "Replacement quote", received_at: at(-1, 8, 14, 10), status: "contacted", attempts: 1, first_attempt_at: at(-1, 8, 14, 32), contacted_at: at(-1, 8, 14, 40), last_call_id: "ex-derek-call", consent: consent(at(-1, 8, 14, 10)) },
    { id: "ex-l-linda", source: "web_form", name: "Linda P.", phone: "+18135550134", address: "Valrico, FL", message: "Leak after the storm", received_at: at(-1, 19, 31), status: "contacted", attempts: 1, first_attempt_at: at(-1, 19, 31, 31), contacted_at: at(-1, 19, 31, 40), last_call_id: "ex-linda-call", consent: consent(at(-1, 19, 31)) },
    { id: "ex-l-james", source: "facebook", name: "James K.", phone: "+18135550145", address: "Plant City, FL", message: "Insurance claim question", received_at: at(-1, 16, 50), status: "contacted", attempts: 1, first_attempt_at: at(-1, 16, 50, 18), consent: consent(at(-1, 16, 50)) },
    { id: "ex-l-anita", source: "web_form", name: "Anita R.", phone: "+18135550156", address: "Tampa, FL", message: "Tile repair", received_at: at(-1, 11, 20), status: "queued", attempts: 2, first_attempt_at: at(-1, 11, 20, 27), consent: consent(at(-1, 11, 20)) },
    { id: "ex-l-chris", source: "facebook", name: "Chris M.", phone: "+18135550167", address: "Lutz, FL", message: "New roof estimate", received_at: at(-2, 18, 5), status: "contacted", attempts: 1, first_attempt_at: at(-2, 18, 5, 40), consent: consent(at(-2, 18, 5)) },
    { id: "ex-l-tom", source: "web_form", name: "Tom B.", phone: "+18135550118", address: "Wesley Chapel, FL", message: "Gutters only, not a fit", received_at: at(-2, 14, 12), status: "contacted", attempts: 1, first_attempt_at: at(-2, 14, 12, 25), consent: consent(at(-2, 14, 12)) },
    { id: "ex-l-sandra", source: "facebook", name: "Sandra L.", phone: "+18135550129", address: "Brandon, FL", message: "Hail damage", received_at: at(-3, 10, 30), status: "unreached", attempts: 3, first_attempt_at: at(-3, 10, 30, 34), consent: consent(at(-3, 10, 30)) },
  ];

  const ev = [];
  const add = (event_type, occurred_at, extra = {}) => ev.push({ event_type, occurred_at, outcome: null, call_id: null, details: {}, ...extra });
  for (const c of calls.filter((x) => x.direction === "inbound")) {
    add("call_received", c.started_at, { call_id: c.call_id });
    add("call_ended", c.ended_at, { call_id: c.call_id, outcome: c.outcome, details: { duration_ms: c.duration_ms, summary: c.analysis.call_summary || null, extraction: c.analysis.custom_analysis_data } });
  }
  add("message_taken", at(-1, 21, 49, 10), { call_id: "ex-ron", outcome: "routine", details: { message: "Asked about gutter guards. Call back after 9 AM.", urgency: "routine", caller_type: "new_lead", notified: true } });
  add("message_taken", at(-3, 13, 6), { call_id: "ex-dale", outcome: "routine", details: { message: "Supplier asking about a delivery window for Friday.", urgency: "routine", caller_type: "supplier_or_sales", notified: true } });
  add("call_transferred", at(-2, 10, 15), { call_id: "ex-pat", outcome: "transferred", details: {} });
  for (const l of leads) {
    const secs = (new Date(l.first_attempt_at) - new Date(l.received_at)) / 1000;
    add("lead_received", l.received_at, { outcome: "queued", details: { lead_id: l.id } });
    add("lead_call_placed", l.first_attempt_at, { details: { lead_id: l.id, seconds_since_received: secs, attempt: 1, in_hours: true } });
    if (l.status === "contacted") add("lead_contacted", l.contacted_at || l.first_attempt_at, { details: { lead_id: l.id, seconds_since_received: secs + 8 } });
    if (l.attempts >= 2) add("lead_call_placed", new Date(new Date(l.received_at).getTime() + 3600000).toISOString(), { details: { lead_id: l.id, attempt: 2, in_hours: true } });
    if (l.status === "unreached") add("lead_unreached", new Date(new Date(l.received_at).getTime() + 26 * 3600000).toISOString(), { details: { lead_id: l.id } });
  }

  const booked = (uid, occurred_at, name, start, hours, origin, link = {}) => ({
    event_type: "inspection_booked", occurred_at, external_id: uid, outcome: "accepted",
    details: { attendee_name: name, start_time: start, end_time: new Date(new Date(start).getTime() + hours * 3600000).toISOString(), origin, ...link },
  });
  const jobEvents = [
    // "Friday" on the call means the coming Friday, as it did on the real call (Wed -> Fri).
    booked("ex-b-maria", at(0, 2, 8, 34), "Brandon", comingFri(8), 2, "call", { origin_call_id: "ex-maria" }),
    booked("ex-b-ken", at(-4, 11), "Ken W.", wk(0, 12), 2, "other"),
    booked("ex-b-derek", at(-1, 8, 16, 20), "Derek T.", wk(1, 10), 2, "lead", { origin_lead_id: "ex-l-derek" }),
    booked("ex-b-linda", at(-1, 19, 33, 30), "Linda P.", wk(1, 14), 2, "lead", { origin_lead_id: "ex-l-linda" }),
    booked("ex-b-paul", at(-5, 15), "Paul R.", wk(2, 12), 2, "other"),
    booked("ex-b-chris", at(-2, 18, 7, 50), "Chris M.", wk(3, 8), 2, "lead", { origin_lead_id: "ex-l-chris" }),
    booked("ex-b-rosa", at(sundayOffset, 21, 42, 40), "Rosa D.", wk(3, 14), 2, "call", { origin_call_id: "ex-rosa" }),
    booked("ex-b-greg", at(-4, 9, 30), "Greg H.", wk(4, 10), 2, "other"),
    booked("ex-b-ben", at(-3, 16), "Ben A.", wk(5, 8), 2, "estimate_followup"),
    booked("ex-b-dana", last(1, 9), "Dana K.", last(3, 10), 2, "call"),
    booked("ex-b-mike", last(0, 14), "Mike V.", last(4, 8), 2, "other"),
  ];

  return {
    now,
    client: {
      name: "Shinglebell Roofing", timezone: tz,
      go_live_at: new Date(now.getTime() - 40 * 86400000).toISOString(),
      guarantee_booked_target: 12, monthly_retainer_cents: 250000, avg_job_value_cents: 1200000, close_rate: 0.35,
    },
    rows: [
      { month: `${prev}-01`, calls_answered: 96, calls_missed: 0, calls_transferred: 6, messages_taken: 21, inspections_booked: 7, inspections_still_booked: 6, inspections_recovered: 5, inspections_open: 4, recovered_open: 3, recovered_projected_cents: 1260000, recovered_won_cents: 1640000, leads_received: 18, leads_contacted: 13, leads_unreached: 2, leads_late: 0, median_seconds_to_first_call: 34, projected_pipeline_cents: 2520000, won_revenue_cents: 0 },
      { month: `${k}-01`, calls_answered: 58, calls_missed: 0, calls_transferred: 3, messages_taken: 12, inspections_booked: 9, inspections_still_booked: 9, inspections_recovered: 6, inspections_open: 9, recovered_open: 4, recovered_projected_cents: 1680000, recovered_won_cents: 0, leads_received: 11, leads_contacted: 8, leads_unreached: 1, leads_late: 0, median_seconds_to_first_call: 29, projected_pipeline_cents: 2100000, won_revenue_cents: 0 },
    ],
    events: [...ev, ...jobEvents].sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at)),
    calls,
    leads,
    progress: { recovered_booked: 9 },
    jobEvents,
    // In example mode a live call is shown on the overview so the card can be seen.
    liveCall: { from_number: "+18135550111", started_at: new Date(now.getTime() - 48000).toISOString(), town: "Valrico" },
  };
}
