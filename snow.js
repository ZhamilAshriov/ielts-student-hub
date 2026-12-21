(() => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const canvas = document.createElement("canvas");
  canvas.id = "ny-snow-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);

  const ctx = canvas.getContext("2d");
  const COLORS = ["#60a5fa", "#93c5fd", "#bfdbfe"];

  let width = 0;
  let height = 0;
  let flakes = [];
  let rafId = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = width < 640 ? 18 : 34;
    if (flakes.length === 0) {
      flakes = Array.from({ length: targetCount }, () => createFlake(true));
    } else if (flakes.length < targetCount) {
      while (flakes.length < targetCount) flakes.push(createFlake(true));
    } else if (flakes.length > targetCount) {
      flakes.length = targetCount;
    }
  }

  function createFlake(randomY = false) {
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -20,
      r: 5 + Math.random() * 8, // размер снежинки (px)
      vy: 0.35 + Math.random() * 0.65, // плавное падение
      swayAmp: 0.3 + Math.random() * 0.7,
      swayFreq: 0.008 + Math.random() * 0.014,
      phase: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.012,
      alpha: 0.25 + Math.random() * 0.35,
      color: COLORS[Math.floor(Math.random() * COLORS.length)]
    };
  }

  function drawSnowflake(r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);

      const branchY = -r * 0.62;
      const branchLen = r * 0.3;
      ctx.moveTo(0, branchY);
      ctx.lineTo(-branchLen, branchY - branchLen * 0.65);
      ctx.moveTo(0, branchY);
      ctx.lineTo(branchLen, branchY - branchLen * 0.65);
    }
    ctx.stroke();
  }

  function tick() {
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = "round";

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.phase += f.swayFreq;
      f.y += f.vy;
      f.x += Math.sin(f.phase) * f.swayAmp;
      f.angle += f.spin;

      if (f.y > height + f.r * 2) {
        flakes[i] = createFlake(false);
        continue;
      }
      if (f.x < -f.r * 2) f.x = width + f.r;
      if (f.x > width + f.r * 2) f.x = -f.r;

      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      ctx.globalAlpha = f.alpha;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = Math.max(1, f.r * 0.12);
      drawSnowflake(f.r);
      ctx.restore();
    }

    rafId = requestAnimationFrame(tick);
  }

  function handleVisibility() {
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (!rafId) {
      rafId = requestAnimationFrame(tick);
    }
  }

  resize();
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", handleVisibility);
  rafId = requestAnimationFrame(tick);
})();
