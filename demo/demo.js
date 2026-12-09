// shinglebell.com/demo: a browser call with the demo agent. The call is created by our Supabase
// function (it holds the Retell key, picks the agent for the language and caps use); this page
// only joins it with Retell's browser SDK (bundled locally in retell.js, v3.0.5).
import { RetellWebClient } from "./retell.js";

const START_URL = "https://uedigoakduwcvvvpsbug.supabase.co/functions/v1/demo-call";
const MAX_SECONDS = 300;

const $ = (id) => document.getElementById(id);
const phone = $("phone"), statusEl = $("status"), timerEl = $("timer"), errEl = $("err"), muteBtn = $("mute");
const TEXT = {
  en: { connecting: "Connecting…", live: "Live: say hello", talking: "Receptionist is talking", ended: "Call ended", mute: "Mute", unmute: "Unmute", hang: "Hang up" },
  es: { connecting: "Conectando…", live: "En línea: diga hola", talking: "Está hablando", ended: "Llamada terminada", mute: "Silenciar", unmute: "Activar", hang: "Colgar" },
};

let client = null, t = TEXT.en, startedAt = 0, tick = 0, muted = false;

function show(error) {
  errEl.textContent = error;
  errEl.hidden = !error;
}

function setState(state) {
  phone.classList.toggle("on", state !== "idle");
  phone.classList.toggle("connecting", state === "connecting");
  if (state !== "talking") phone.classList.remove("talking");
  statusEl.textContent = state === "connecting" ? t.connecting : state === "ended" ? t.ended : t.live;
}

function stopTimer() {
  clearInterval(tick);
  tick = 0;
}

function finish(message) {
  stopTimer();
  client = null;
  setState("ended");
  setTimeout(() => { if (!client) setState("idle"); }, 2500);
  if (message) show(message);
}

async function start(lang) {
  if (client) return;
  t = TEXT[lang];
  show("");
  muted = false;
  muteBtn.textContent = t.mute;
  $("end").textContent = t.hang;
  timerEl.textContent = "0:00";
  setState("connecting");
  try {
    // Ask for the microphone first, from the click, so a refusal doesn't use up a call.
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    mic.getTracks().forEach((track) => track.stop());
  } catch {
    finish(lang === "es" ? "Necesitamos el micrófono para la llamada. Permítalo en el navegador e intente de nuevo." : "The call needs your microphone. Allow it in your browser and try again.");
    return;
  }
  let call;
  try {
    const r = await fetch(START_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang }) });
    call = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(call.error || "Couldn't start the call.");
  } catch (e) {
    finish(e.message + (lang === "es" ? " También puede llamar al (813) 421-9876." : ""));
    return;
  }
  client = new RetellWebClient();
  client.on("call_started", () => {
    setState("live");
    startedAt = Date.now();
    tick = setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      timerEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (s >= MAX_SECONDS) end();
    }, 500);
  });
  // v3's client has no "agent talking" events; the orb follows the receptionist's audio level instead.
  let quietSince = 0;
  client.on("audio", (samples) => {
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    const loud = Math.sqrt(sum / samples.length) > 0.015, now = performance.now();
    if (loud) quietSince = 0;
    else if (!quietSince) quietSince = now;
    const talking = loud || (quietSince && now - quietSince < 350);
    if (talking !== phone.classList.contains("talking")) {
      phone.classList.toggle("talking", talking);
      statusEl.textContent = talking ? t.talking : t.live;
    }
  });
  client.on("call_ended", () => finish());
  client.on("error", (e) => {
    console.error("demo call", e);
    const c = client;
    finish(lang === "es" ? "Se cortó la llamada. Intente de nuevo." : "The call dropped. Try again.");
    try { c?.stopCall(); } catch { /* already closed */ }
  });
  try {
    await client.startCall({ callId: call.call_id, accessToken: call.access_token, transport: call.transport, iceServers: call.ice_servers, emitRawAudioSamples: true });
  } catch (e) {
    console.error("demo call start", e);
    finish(lang === "es" ? "No se pudo conectar. Intente de nuevo." : "Couldn't connect. Try again.");
  }
}

function end() {
  const c = client;
  if (!c) return;
  try { c.stopCall(); } catch { /* already closed */ }
  finish();
}

document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => start(b.dataset.lang)));
$("end").addEventListener("click", end);
muteBtn.addEventListener("click", () => {
  if (!client) return;
  muted = !muted;
  muted ? client.mute() : client.unmute();
  muteBtn.textContent = muted ? t.unmute : t.mute;
});
window.addEventListener("pagehide", end);
