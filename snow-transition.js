// A short, heavy snowfall that covers the sign-in page and clears to show the home page.
const COVER_MS = 850;
const CLEAR_MS = 1100;
const MAX_HOLD_MS = 2500; // Slow connection: show the page even if it is still loading
const COLORS = ["#ffffff", "#e0edff", "#bfdbfe"];

const clamp = (n) => Math.min(1, Math.max(0, n));
const ease = (n) => n * n * (3 - 2 * n);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function drawCrystal(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(-r * 0.3, -r * 0.82);
    ctx.lineTo(0, -r * 0.62);
    ctx.lineTo(r * 0.3, -r * 0.82);
  }
  ctx.stroke();
}

// Resolves when the screen is fully covered, with a function that clears the snow.
// The timing uses timers, not animation frames, so sign-in still finishes in a background tab.
export async function coverWithSnow() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  canvas.id = "snow-transition";
  canvas.setAttribute("aria-hidden", "true");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.scale(dpr, dpr);
  document.body.append(canvas);

  // Every flake starts above the screen, so the snow arrives from the top
  const flakes = Array.from({ length: width < 640 ? 110 : 240 }, () => {
    const size = Math.random();
    return {
      x: Math.random() * width,
      y: -20 - Math.random() * height,
      r: 3 + size * size * 15,
      speed: height * (1.1 + size * 0.7), // Larger flakes look closer, so they fall faster
      sway: 10 + Math.random() * 25,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 2,
      color: COLORS[Math.floor(Math.random() * COLORS.length)]
    };
  });

  const start = performance.now();
  let last = start;
  let clearStart = null;

  function frame(now) {
    if (!canvas.isConnected) return;
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    const clearing = clearStart === null ? 0 : clamp((now - clearStart) / CLEAR_MS);
    const veil = ease(clamp(((now - start) / COVER_MS - 0.25) / 0.7)) * (1 - ease(clearing));

    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = veil;
    ctx.fillStyle = "#f0f6ff";
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = 1 - ease(clamp((clearing - 0.5) / 0.5));
    ctx.lineCap = "round";
    const seconds = (now - start) / 1000;
    for (const f of flakes) {
      f.y += f.speed * dt;
      if (f.y > height + 20) f.y = -20;
      ctx.save();
      ctx.translate(f.x + Math.sin(f.phase + seconds * 2) * f.sway, f.y);
      if (f.r < 6) {
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(0, 0, f.r * 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.rotate(f.phase + seconds * f.spin);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = f.r * 0.14;
        drawCrystal(ctx, f.r);
      }
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  await wait(COVER_MS);

  const clear = () => {
    if (clearStart !== null) return;
    clearStart = performance.now();
    setTimeout(() => canvas.remove(), CLEAR_MS);
  };
  setTimeout(clear, MAX_HOLD_MS);
  return clear;
}
