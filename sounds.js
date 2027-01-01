// Soft interface sounds, generated in the browser so there are no audio files to load.
const STORAGE_KEY = "ielts-hub-sounds";

// Each note: f = pitch in Hz, t = start time, d = length, v = volume (kept low on purpose).
const SOUNDS = {
  tap: [{ f: 587, t: 0, d: 0.07, v: 0.035 }],
  recordStart: [
    { f: 523, t: 0, d: 0.13, v: 0.07 },
    { f: 784, t: 0.11, d: 0.17, v: 0.07 }
  ],
  recordStop: [
    { f: 784, t: 0, d: 0.13, v: 0.07 },
    { f: 523, t: 0.11, d: 0.2, v: 0.07 }
  ],
  success: [
    { f: 523, t: 0, d: 0.16, v: 0.055 },
    { f: 659, t: 0.09, d: 0.16, v: 0.055 },
    { f: 784, t: 0.18, d: 0.32, v: 0.055 }
  ],
  warning: [
    { f: 494, t: 0, d: 0.12, v: 0.055 },
    { f: 494, t: 0.16, d: 0.16, v: 0.055 }
  ],
  error: [
    { f: 440, t: 0, d: 0.16, v: 0.06 },
    { f: 349, t: 0.13, d: 0.24, v: 0.06 }
  ]
};

let ctx = null;
let recording = false;
let enabled = true;
let busyUntil = 0;
try {
  enabled = localStorage.getItem(STORAGE_KEY) !== "off";
} catch {
  // Storage blocked: keep sounds on for this visit
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Browsers only allow sound after the user has pressed something on the page.
async function getRunningContext() {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) ctx = new AudioCtx();
  if (ctx.state !== "running") {
    await Promise.race([ctx.resume().catch(() => {}), wait(200)]);
  }
  return ctx.state === "running" ? ctx : null;
}

function playNote(audio, { f, t, d, v }) {
  const start = audio.currentTime + 0.01 + t;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "sine";
  osc.frequency.value = f;
  // A short fade in and a smooth fade out avoid clicks and harsh edges
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(v, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + d);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(start);
  osc.stop(start + d + 0.02);
}

// Resolves when the sound has finished. Never throws, and stays silent while
// the microphone is recording so that no sound ends up in a student's answer.
export async function playSound(name) {
  const notes = SOUNDS[name];
  if (!notes || !enabled || recording) return;
  const lengthMs = Math.max(...notes.map((n) => n.t + n.d)) * 1000 + 40;
  if (name !== "tap") {
    // Two messages at the same moment make one sound, not a jumble
    if (!name.startsWith("record") && performance.now() < busyUntil) return;
    busyUntil = performance.now() + lengthMs;
  }
  try {
    const audio = await getRunningContext();
    if (!audio || recording) return;
    notes.forEach((note) => playNote(audio, note));
    await wait(lengthMs);
  } catch {
    // Sound is optional: the button must work without it
  }
}

export function setSoundsRecording(isRecording) {
  recording = isRecording;
}

function updateToggle(btn) {
  btn.textContent = enabled ? "🔔 Sounds: On" : "🔕 Sounds: Off";
  btn.setAttribute("aria-pressed", String(enabled));
}

// Recording buttons have their own sounds; flashcards and "Listen" buttons
// stay quiet so that nothing covers the pronunciation.
const NO_TAP =
  "#student-anki, #sound-toggle-btn, [data-action='rec-start'], [data-action='rec-stop'], [data-ds-rec-start], [data-ds-rec-stop]";

export function initSounds() {
  document.addEventListener(
    "click",
    (e) => {
      const btn = e.target.closest?.("button.btn");
      if (btn && !btn.disabled && !btn.closest(NO_TAP)) playSound("tap");
    },
    true
  );

  const toggle = document.getElementById("sound-toggle-btn");
  if (!toggle) return;
  updateToggle(toggle);
  toggle.addEventListener("click", () => {
    enabled = !enabled;
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
    } catch {
      // Storage blocked: the choice lasts for this visit only
    }
    updateToggle(toggle);
    playSound("success");
  });
}
