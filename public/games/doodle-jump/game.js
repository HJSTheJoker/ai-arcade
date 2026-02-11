(() => {
  "use strict";

  // -----------------------------
  // Config
  // -----------------------------
  const BASE_W = 360;
  const BASE_H = 640;
  const DT = 1 / 60;

  const PHYS = {
    g: 1800, // positive magnitude; applied as vy -= g*dt (y increases upward)
    jumpVy: 900,
    springVy: 1250,
    jetpackMinVy: 1200,
    vxMax: 340,
    horizResponse: 12, // how quickly vx approaches desired vx
    bulletSpeed: 1150,
    shootCooldownS: 0.22,
  };

  const COLORS = {
    ink: "#18222c",
    hudBg: "rgba(255,255,255,0.72)",
    hudStroke: "rgba(24,34,44,0.22)",

    platformStatic: "#37c871",
    platformMoving: "#1fb9ff",
    platformBreakable: "#ffb020",
    platformBreakCrack: "#ff6a3d",

    playerBody: "#ffffff",
    playerStroke: "rgba(24,34,44,0.85)",
    playerCheek: "#ff6a3d",

    enemy: "#2e2a67",
    enemyEye: "#ffffff",
    enemyPupil: "#0b0b10",

    bullet: "#ff2f67",
    spring: "#ff6a3d",
    jetpack: "#1a2bff",
  };

  // -----------------------------
  // DOM
  // -----------------------------
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: true });

  const menuEl = document.getElementById("menu");
  const gameoverEl = document.getElementById("gameover");
  const pausedEl = document.getElementById("paused");
  const seedLabelEl = document.getElementById("seed-label");
  const finalScoreEl = document.getElementById("final-score");

  const startBtn = document.getElementById("start-btn");
  const restartBtn = document.getElementById("restart-btn");
  const backBtn = document.getElementById("back-btn");
  const seedBtn = document.getElementById("seed-btn");

  const GAME_SLUG = "doodle-jump";
  const GAME_VERSION = "1.0.0";
  const BRIDGE_TARGET = "*";

  const bridgeState = {
    lastScoreSent: -1,
    lastScoreSentAtMs: 0,
  };

  // -----------------------------
  // Utils
  // -----------------------------
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function dist2(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  function randInt(min, max, rng) {
    return Math.floor(rng() * (max - min + 1)) + min;
  }

  function randRange(min, max, rng) {
    return min + (max - min) * rng();
  }

  function mulberry32(seed) {
    let t = seed >>> 0;
    return () => {
      t += 0x6d2b79f5;
      let x = t;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  function parseSeedFromURL() {
    const sp = new URLSearchParams(window.location.search);
    const raw = sp.get("seed");
    if (!raw) return null;
    const n = Number(raw);
    if (Number.isFinite(n)) return (n | 0) >>> 0;
    // Fallback: hash string into 32-bit.
    let h = 2166136261 >>> 0;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function setSeedInURL(seed) {
    const url = new URL(window.location.href);
    url.searchParams.set("seed", String(seed >>> 0));
    window.history.replaceState({}, "", url);
  }

  function postBridgeMessage(message) {
    if (!window.parent || window.parent === window) return;
    window.parent.postMessage(message, BRIDGE_TARGET);
  }

  function emitBridgeReady() {
    postBridgeMessage({
      type: "arcade:ready",
      slug: GAME_SLUG,
      version: GAME_VERSION,
    });
  }

  function maybeEmitScore(force = false) {
    const now = performance.now();
    if (!force && state.score === bridgeState.lastScoreSent) return;
    if (!force && now - bridgeState.lastScoreSentAtMs < 250) return;

    bridgeState.lastScoreSent = state.score;
    bridgeState.lastScoreSentAtMs = now;

    postBridgeMessage({
      type: "arcade:score",
      slug: GAME_SLUG,
      score: state.score,
      seed: state.seed,
      timestamp: new Date().toISOString(),
    });
  }

  // -----------------------------
  // Render helpers
  // -----------------------------
  function worldToScreenY(worldY) {
    return BASE_H - (worldY - state.cameraY);
  }

  // -----------------------------
  // State
  // -----------------------------
  const state = {
    mode: "menu", // menu | playing | paused | gameover
    manualStepMode: false, // set true when window.advanceTime is used (Playwright)

    seed: 1,
    rng: mulberry32(1),

    scale: 1,
    px: 1, // scale * dpr (used for drawing transform)

    cameraY: -60, // bottom of view in world coordinates
    timeS: 0,

    input: {
      left: false,
      right: false,
      pointerX: BASE_W / 2,
      pointerActive: false,
      pointerControlS: 0,
      pointerJustShot: false,
    },

    player: {
      x: BASE_W / 2,
      y: 120,
      vx: 0,
      vy: 0,
      r: 14,
      maxY: 120,
      shootCooldownS: 0,
      jetpackTimeS: 0,
    },

    platforms: [],
    pickups: [], // {type:'jetpack', x,y,r}
    enemies: [], // {x,y,r,vx}
    bullets: [], // {x,y,vx,vy,r,ttlS}

    clouds: [],
    maxCloudY: 0,

    maxGeneratedY: 0,
    lastSafe: { x: BASE_W / 2, y: 0, w: 90 },
    sinceSafe: 0,

    bonusScore: 0,
    score: 0,
  };

  // -----------------------------
  // Canvas sizing
  // -----------------------------
  function resize() {
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const pad = 18;
    const availW = Math.max(260, window.innerWidth - pad * 2);
    const availH = Math.max(400, window.innerHeight - pad * 2);

    const scale = Math.min(availW / BASE_W, availH / BASE_H);
    state.scale = clamp(scale, 0.65, 1.6);
    state.px = state.scale * dpr;

    const cssW = Math.round(BASE_W * state.scale);
    const cssH = Math.round(BASE_H * state.scale);
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";

    canvas.width = Math.round(BASE_W * state.px);
    canvas.height = Math.round(BASE_H * state.px);
  }

  window.addEventListener("resize", resize);
  document.addEventListener("fullscreenchange", () => {
    // Some browsers change innerWidth/innerHeight during fullscreen, so resize again.
    resize();
  });

  // -----------------------------
  // UI mode helpers
  // -----------------------------
  function setMode(mode) {
    state.mode = mode;
    menuEl.classList.toggle("hidden", mode !== "menu");
    gameoverEl.classList.toggle("hidden", mode !== "gameover");
    pausedEl.classList.toggle("hidden", mode !== "paused");
  }

  function toggleFullscreen() {
    const root = document.documentElement;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
      return;
    }
    root.requestFullscreen?.().catch(() => {});
  }

  // -----------------------------
  // Game setup / reset
  // -----------------------------
  function computeHMax() {
    return (PHYS.jumpVy * PHYS.jumpVy) / (2 * PHYS.g);
  }

  function resetGame(seed) {
    state.seed = (seed >>> 0) || 1;
    state.rng = mulberry32(state.seed);
    setSeedInURL(state.seed);
    seedLabelEl.textContent = String(state.seed);

    state.cameraY = -60;
    state.timeS = 0;
    state.manualStepMode = false;

    state.bonusScore = 0;
    state.score = 0;

    state.platforms = [];
    state.pickups = [];
    state.enemies = [];
    state.bullets = [];

    state.clouds = [];
    state.maxCloudY = 0;
    ensureCloudsUpTo(state.cameraY + BASE_H * 3);

    const startPlat = makePlatform({
      x: BASE_W / 2 - 45,
      y: 0,
      w: 90,
      type: "static",
      forceSafe: true,
    });
    state.platforms.push(startPlat);
    state.maxGeneratedY = 0;
    state.lastSafe = { x: startPlat.x + startPlat.w / 2, y: startPlat.y, w: startPlat.w };
    state.sinceSafe = 0;

    const p = state.player;
    p.x = BASE_W / 2;
    p.y = startPlat.y + startPlat.h + p.r + 2;
    p.vx = 0;
    p.vy = PHYS.jumpVy;
    p.maxY = p.y;
    p.shootCooldownS = 0;
    p.jetpackTimeS = 0;

    // Pre-generate enough content that the first jump never hits a void.
    ensureGeneratedUpTo(state.cameraY + BASE_H * 2.2);
    cullEntities();
  }

  // -----------------------------
  // Procedural generation
  // -----------------------------
  let nextPlatformId = 1;

  function makePlatform({ x, y, w, type, forceSafe }) {
    const h = 12;
    const level = Math.floor(Math.max(0, y) / 1200);
    const rng = state.rng;

    const p = {
      id: nextPlatformId++,
      type, // static | moving | breakable
      x,
      y,
      w,
      h,
      vx: 0,
      breaking: false,
      breakTimerS: 0,
      spring: false,
      safe: !!forceSafe,
    };

    if (type === "moving") {
      const s = 70 + level * 9 + randRange(-8, 8, rng);
      p.vx = (rng() < 0.5 ? -1 : 1) * s;
    }

    const springChance = clamp(0.08 + level * 0.02, 0.08, 0.22);
    if (!p.safe && type !== "breakable" && rng() < springChance) {
      p.spring = true;
    }
    if (p.safe && rng() < 0.12) {
      // Safe platforms can occasionally host a spring as a reward.
      p.spring = true;
    }

    return p;
  }

  function spawnOnePlatform(targetY) {
    const rng = state.rng;
    const hMax = computeHMax();

    const level = Math.floor(Math.max(0, state.maxGeneratedY) / 1200);
    const margin = 10;

    // Ensure at least one "safe" platform every 5 spawns.
    const forceSafe = state.sinceSafe >= 4;

    const baseW = clamp(92 - level * 4 + randRange(-8, 8, rng), 46, 96);
    const w = forceSafe ? clamp(98 - level * 2 + randRange(-6, 6, rng), 62, 104) : baseW;

    const minGap = hMax * (0.25 + Math.min(level, 10) * 0.01);
    const maxGap = hMax * (0.58 + Math.min(level, 10) * 0.012);
    let gap = randRange(minGap, maxGap, rng);
    gap = clamp(gap, 50, 175);
    if (state.maxGeneratedY < 400) gap = clamp(gap, 55, 135); // early-game kindness
    if (forceSafe) gap = clamp(gap, 55, 150);

    const y = state.maxGeneratedY + gap;

    const movingChance = clamp(0.1 + level * 0.04, 0.1, 0.45);
    const breakChance = clamp(0.05 + level * 0.03, 0.05, 0.35);

    let type = "static";
    if (!forceSafe) {
      const r = rng();
      if (r < breakChance) type = "breakable";
      else if (r < breakChance + movingChance) type = "moving";
    }

    const maxDx = forceSafe ? 120 : 170;
    const lastX = state.lastSafe.x;
    let x = lastX + randRange(-maxDx, maxDx, rng) - w / 2;
    x = clamp(x, margin, BASE_W - margin - w);

    const plat = makePlatform({ x, y, w, type, forceSafe });
    state.platforms.push(plat);
    state.maxGeneratedY = y;

    if (forceSafe) {
      state.lastSafe = { x: plat.x + plat.w / 2, y: plat.y, w: plat.w };
      state.sinceSafe = 0;
    } else {
      state.sinceSafe++;
    }

    // Jetpack pickup.
    const jetpackChance = clamp(0.03 + level * 0.01, 0.03, 0.1);
    if (!forceSafe && level >= 1 && rng() < jetpackChance) {
      state.pickups.push({
        type: "jetpack",
        x: plat.x + plat.w / 2,
        y: plat.y + plat.h + 34,
        r: 10,
      });
    }

    // Enemy spawn.
    const enemyChance = clamp(Math.max(0, level - 1) * 0.03, 0, 0.18);
    if (!forceSafe && level >= 2 && rng() < enemyChance && y < targetY + BASE_H) {
      const ex = clamp(plat.x + plat.w / 2 + randRange(-18, 18, rng), 18, BASE_W - 18);
      state.enemies.push({
        x: ex,
        y: plat.y + plat.h + 22,
        r: 16,
        vx: (rng() < 0.5 ? -1 : 1) * (26 + level * 3),
      });
    }
  }

  function ensureGeneratedUpTo(targetY) {
    const cap = targetY + BASE_H * 0.5;
    let guard = 0;
    while (state.maxGeneratedY < cap) {
      spawnOnePlatform(targetY);
      guard++;
      if (guard > 2000) break; // safety
    }
  }

  // -----------------------------
  // Background clouds (parallax)
  // -----------------------------
  function ensureCloudsUpTo(targetY) {
    const rng = state.rng;
    const cap = targetY + BASE_H * 2;
    while (state.maxCloudY < cap) {
      const y = state.maxCloudY + randRange(80, 180, rng);
      const x = randRange(0, BASE_W, rng);
      const r = randRange(22, 55, rng);
      const p = randRange(0.25, 0.55, rng);
      const drift = randRange(-8, 8, rng);
      state.clouds.push({ x, y, r, p, drift });
      state.maxCloudY = y;
    }
  }

  // -----------------------------
  // Input
  // -----------------------------
  function pointerXFromEvent(ev) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return BASE_W / 2;
    const xNorm = (ev.clientX - rect.left) / rect.width;
    return clamp(xNorm * BASE_W, 0, BASE_W);
  }

  canvas.addEventListener("pointerdown", (ev) => {
    if (state.mode === "menu" || state.mode === "gameover") return;
    state.input.pointerActive = true;
    state.input.pointerX = pointerXFromEvent(ev);
    state.input.pointerControlS = 0.8;
    // Shoot on click/tap.
    tryShoot();
    canvas.setPointerCapture?.(ev.pointerId);
  });

  canvas.addEventListener("pointermove", (ev) => {
    state.input.pointerX = pointerXFromEvent(ev);
    // For mouse users: moving the pointer should steer without holding a button.
    state.input.pointerControlS = 0.5;
  });

  canvas.addEventListener("pointerup", (ev) => {
    state.input.pointerActive = false;
    canvas.releasePointerCapture?.(ev.pointerId);
  });

  canvas.addEventListener("pointercancel", () => {
    state.input.pointerActive = false;
  });

  window.addEventListener("keydown", (ev) => {
    const code = ev.code;
    if (code === "ArrowLeft" || code === "KeyA") state.input.left = true;
    if (code === "ArrowRight" || code === "KeyD") state.input.right = true;

    if (code === "KeyF") toggleFullscreen();

    if (code === "KeyP") {
      if (state.mode === "playing") setMode("paused");
      else if (state.mode === "paused") setMode("playing");
    }

    if (code === "Space") {
      if (state.mode === "playing") {
        ev.preventDefault();
        tryShoot();
      }
    }

    if (code === "Enter" || code === "KeyR") {
      if (state.mode === "gameover") {
        startRun(state.seed);
      }
    }
  });

  window.addEventListener("keyup", (ev) => {
    const code = ev.code;
    if (code === "ArrowLeft" || code === "KeyA") state.input.left = false;
    if (code === "ArrowRight" || code === "KeyD") state.input.right = false;
  });

  // -----------------------------
  // Shooting
  // -----------------------------
  function tryShoot() {
    if (state.mode !== "playing") return;
    const p = state.player;
    if (p.shootCooldownS > 0) return;
    p.shootCooldownS = PHYS.shootCooldownS;
    state.bullets.push({
      x: p.x,
      y: p.y + p.r + 6,
      vx: 0,
      vy: PHYS.bulletSpeed,
      r: 3,
      ttlS: 1.2,
    });
  }

  // -----------------------------
  // Update
  // -----------------------------
  function update(dt) {
    if (state.mode !== "playing") return;

    state.timeS += dt;

    const p = state.player;
    const prevY = p.y;

    // Input to desired vx (keyboard overrides pointer).
    let desiredVx = 0;
    if (state.input.left && !state.input.right) desiredVx = -PHYS.vxMax;
    else if (state.input.right && !state.input.left) desiredVx = PHYS.vxMax;
    else if (state.input.pointerActive || state.input.pointerControlS > 0) {
      const dx = state.input.pointerX - p.x;
      desiredVx = clamp(dx * 6, -PHYS.vxMax, PHYS.vxMax);
    }

    const response = 1 - Math.exp(-PHYS.horizResponse * dt);
    p.vx += (desiredVx - p.vx) * response;
    p.vx = clamp(p.vx, -PHYS.vxMax, PHYS.vxMax);
    p.x += p.vx * dt;

    // Wrap-around.
    const wrapW = BASE_W + p.r * 2;
    if (p.x < -p.r) p.x += wrapW;
    if (p.x > BASE_W + p.r) p.x -= wrapW;

    // Jetpack.
    if (p.jetpackTimeS > 0) {
      p.jetpackTimeS = Math.max(0, p.jetpackTimeS - dt);
      p.vy = Math.max(p.vy, PHYS.jetpackMinVy);
    }

    // Gravity.
    p.vy -= PHYS.g * dt;
    p.y += p.vy * dt;

    p.maxY = Math.max(p.maxY, p.y);
    state.score = Math.floor(p.maxY) + state.bonusScore;
    maybeEmitScore(false);

    state.input.pointerControlS = Math.max(0, state.input.pointerControlS - dt);

    // Move platforms (and update breakables).
    for (const plat of state.platforms) {
      if (plat.type === "moving") {
        plat.x += plat.vx * dt;
        const margin = 10;
        if (plat.x < margin) {
          plat.x = margin;
          plat.vx *= -1;
        } else if (plat.x + plat.w > BASE_W - margin) {
          plat.x = BASE_W - margin - plat.w;
          plat.vx *= -1;
        }
      }
      if (plat.breaking) {
        plat.breakTimerS -= dt;
      }
    }
    state.platforms = state.platforms.filter((pl) => !(pl.breaking && pl.breakTimerS <= 0));

    // Move enemies (simple horizontal bounce).
    for (const e of state.enemies) {
      e.x += e.vx * dt;
      if (e.x < e.r) {
        e.x = e.r;
        e.vx *= -1;
      } else if (e.x > BASE_W - e.r) {
        e.x = BASE_W - e.r;
        e.vx *= -1;
      }
    }

    // Update bullets.
    for (const b of state.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.ttlS -= dt;
    }
    state.bullets = state.bullets.filter(
      (b) => b.ttlS > 0 && b.y > state.cameraY - 80 && b.y < state.cameraY + BASE_H * 2.4
    );

    // Pickup collisions.
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i];
      if (pk.type === "jetpack") {
        if (dist2(p.x, p.y, pk.x, pk.y) <= (p.r + pk.r) * (p.r + pk.r)) {
          p.jetpackTimeS = 1.6;
          state.bonusScore += 200;
          state.pickups.splice(i, 1);
        }
      }
    }

    // Bullet vs enemy collisions.
    for (let bi = state.bullets.length - 1; bi >= 0; bi--) {
      const b = state.bullets[bi];
      let hit = false;
      for (let ei = state.enemies.length - 1; ei >= 0; ei--) {
        const e = state.enemies[ei];
        if (dist2(b.x, b.y, e.x, e.y) <= (b.r + e.r) * (b.r + e.r)) {
          state.enemies.splice(ei, 1);
          state.bullets.splice(bi, 1);
          state.bonusScore += 250;
          hit = true;
          break;
        }
      }
      if (hit) continue;
    }

    // Player vs enemy collisions (stomp or lose).
    for (let ei = state.enemies.length - 1; ei >= 0; ei--) {
      const e = state.enemies[ei];
      if (dist2(p.x, p.y, e.x, e.y) <= (p.r + e.r) * (p.r + e.r)) {
        const prevBottom = prevY - p.r;
        const newBottom = p.y - p.r;
        const enemyTop = e.y + e.r;
        const stomp = p.vy < 0 && prevBottom >= enemyTop && newBottom <= enemyTop;
        if (stomp) {
          state.enemies.splice(ei, 1);
          p.y = enemyTop + p.r;
          p.vy = PHYS.jumpVy * 0.95;
          state.bonusScore += 180;
        } else {
          gameOver();
          return;
        }
      }
    }

    // Platform landing (one-way).
    if (p.vy < 0) {
      const prevBottom = prevY - p.r;
      const newBottom = p.y - p.r;
      for (const plat of state.platforms) {
        const top = plat.y + plat.h;
        if (!(prevBottom >= top && newBottom <= top)) continue;
        if (p.x + p.r <= plat.x) continue;
        if (p.x - p.r >= plat.x + plat.w) continue;

        // Land.
        p.y = top + p.r;
        let jumpVy = PHYS.jumpVy;
        if (plat.spring) {
          plat.spring = false;
          jumpVy = PHYS.springVy;
          state.bonusScore += 40;
        }
        p.vy = jumpVy;

        if (plat.type === "breakable" && !plat.breaking) {
          plat.breaking = true;
          plat.breakTimerS = 0.18;
        }
        break;
      }
    }

    // Camera follows upward only.
    const follow = BASE_H * 0.58;
    state.cameraY = Math.max(state.cameraY, p.y - follow);

    // Generate ahead of camera.
    ensureGeneratedUpTo(state.cameraY + BASE_H * 2);
    ensureCloudsUpTo(state.cameraY + BASE_H * 3);

    // Game over if player falls below view.
    if (p.y < state.cameraY - 120) {
      gameOver();
      return;
    }

    cullEntities();

    // Tick cooldowns last (makes shooting feel responsive).
    p.shootCooldownS = Math.max(0, p.shootCooldownS - dt);
  }

  function cullEntities() {
    const killY = state.cameraY - BASE_H * 0.85;
    state.platforms = state.platforms.filter((pl) => pl.y + pl.h > killY);
    state.pickups = state.pickups.filter((pk) => pk.y + pk.r > killY);
    state.enemies = state.enemies.filter((e) => e.y + e.r > killY);
    state.clouds = state.clouds.filter((c) => c.y > state.cameraY * c.p - BASE_H);
  }

  // -----------------------------
  // Render
  // -----------------------------
  function drawBackground() {
    // Clear to transparent, then paint background as a gradient.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.setTransform(state.px, 0, 0, state.px, 0, 0);

    const top = 0;
    const bottom = BASE_H;
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, "#c8f1ff");
    g.addColorStop(0.55, "#e8fbff");
    g.addColorStop(1, "#fff8e8");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, BASE_W, BASE_H);

    // Parallax clouds.
    for (const c of state.clouds) {
      const sy = BASE_H - (c.y - state.cameraY * c.p);
      if (sy < -120 || sy > BASE_H + 140) continue;
      const sx = (c.x + c.drift * Math.sin(state.timeS * 0.7 + c.y * 0.01) + BASE_W) % BASE_W;

      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(sx, sy, c.r * 1.1, c.r * 0.75, 0, 0, Math.PI * 2);
      ctx.ellipse(sx - c.r * 0.7, sy + 3, c.r * 0.75, c.r * 0.55, 0, 0, Math.PI * 2);
      ctx.ellipse(sx + c.r * 0.6, sy + 6, c.r * 0.7, c.r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle horizon haze.
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, BASE_H - 110, BASE_W, 110);
    ctx.restore();
  }

  function drawPlatforms() {
    for (const plat of state.platforms) {
      const top = worldToScreenY(plat.y + plat.h);
      if (top > BASE_H + 50 || top + plat.h < -50) continue;

      let fill = COLORS.platformStatic;
      if (plat.type === "moving") fill = COLORS.platformMoving;
      if (plat.type === "breakable") fill = COLORS.platformBreakable;

      ctx.save();
      if (plat.breaking) {
        const t = clamp(plat.breakTimerS / 0.18, 0, 1);
        ctx.globalAlpha = lerp(0.35, 1, t);
      }
      ctx.fillStyle = fill;
      roundRect(plat.x, top, plat.w, plat.h, 7);
      ctx.fill();

      // Tiny edge highlight.
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(plat.x + 7, top + 2);
      ctx.lineTo(plat.x + plat.w - 7, top + 2);
      ctx.stroke();

      // Break cracks.
      if (plat.type === "breakable") {
        ctx.strokeStyle = plat.breaking ? COLORS.platformBreakCrack : "rgba(24,34,44,0.25)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        const mid = plat.x + plat.w * 0.55;
        ctx.moveTo(mid - 10, top + 3);
        ctx.lineTo(mid, top + 9);
        ctx.lineTo(mid + 12, top + 4);
        ctx.stroke();
      }

      // Spring attachment.
      if (plat.spring) {
        const sx = plat.x + plat.w / 2;
        const sy = top - 2;
        ctx.fillStyle = COLORS.spring;
        ctx.beginPath();
        ctx.moveTo(sx - 10, sy + 10);
        ctx.lineTo(sx + 10, sy + 10);
        ctx.lineTo(sx, sy);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  function drawPickups() {
    for (const pk of state.pickups) {
      if (pk.type !== "jetpack") continue;
      const sy = worldToScreenY(pk.y);
      if (sy < -60 || sy > BASE_H + 60) continue;

      // Simple little rocket.
      ctx.save();
      ctx.translate(pk.x, sy);
      ctx.fillStyle = "rgba(26,43,255,0.95)";
      ctx.strokeStyle = "rgba(24,34,44,0.55)";
      ctx.lineWidth = 1.2;
      roundRect(-8, -10, 16, 20, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath();
      ctx.arc(0, -2, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255,106,61,0.9)";
      ctx.beginPath();
      ctx.moveTo(-6, 12);
      ctx.lineTo(6, 12);
      ctx.lineTo(0, 20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEnemies() {
    for (const e of state.enemies) {
      const sy = worldToScreenY(e.y);
      if (sy < -80 || sy > BASE_H + 80) continue;
      ctx.save();
      ctx.translate(e.x, sy);

      // Blob body.
      ctx.fillStyle = COLORS.enemy;
      ctx.beginPath();
      ctx.arc(0, 0, e.r, 0, Math.PI * 2);
      ctx.fill();

      // Eyes.
      ctx.fillStyle = COLORS.enemyEye;
      ctx.beginPath();
      ctx.arc(-6, -4, 5.2, 0, Math.PI * 2);
      ctx.arc(6, -4, 5.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = COLORS.enemyPupil;
      const look = Math.sin(state.timeS * 3 + e.x * 0.03) * 1.2;
      ctx.beginPath();
      ctx.arc(-6 + look, -4, 2.1, 0, Math.PI * 2);
      ctx.arc(6 + look, -4, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawBullets() {
    ctx.save();
    ctx.fillStyle = COLORS.bullet;
    for (const b of state.bullets) {
      const sy = worldToScreenY(b.y);
      if (sy < -40 || sy > BASE_H + 40) continue;
      ctx.beginPath();
      ctx.arc(b.x, sy, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPlayer() {
    const p = state.player;
    const sy = worldToScreenY(p.y);
    ctx.save();
    ctx.translate(p.x, sy);

    // Body
    ctx.fillStyle = COLORS.playerBody;
    ctx.strokeStyle = COLORS.playerStroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tiny face
    ctx.fillStyle = COLORS.playerStroke;
    ctx.beginPath();
    ctx.arc(-5, -4, 1.7, 0, Math.PI * 2);
    ctx.arc(5, -4, 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = COLORS.playerStroke;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 2, 5.5, 0, Math.PI);
    ctx.stroke();

    // Cheeks
    ctx.fillStyle = "rgba(255,106,61,0.6)";
    ctx.beginPath();
    ctx.arc(-9, 1, 2.6, 0, Math.PI * 2);
    ctx.arc(9, 1, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Jetpack hint
    if (p.jetpackTimeS > 0) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = "rgba(31,185,255,0.95)";
      ctx.beginPath();
      ctx.moveTo(-6, p.r + 2);
      ctx.lineTo(6, p.r + 2);
      ctx.lineTo(0, p.r + 18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawHUD() {
    ctx.save();
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = COLORS.hudStroke;
    ctx.lineWidth = 1;
    roundRect(10, 10, 200, 40, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.ink;
    ctx.font = "700 13px Courier New, monospace";
    ctx.fillText("Score: " + state.score, 22, 28);
    ctx.fillText("Seed: " + state.seed, 22, 44);
    ctx.restore();
  }

  function drawPausedOverlay() {
    if (state.mode !== "paused") return;
    ctx.save();
    ctx.fillStyle = "rgba(24,34,44,0.18)";
    ctx.fillRect(0, 0, BASE_W, BASE_H);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = "700 22px Georgia, serif";
    ctx.fillText("Paused", 20, 110);
    ctx.font = "700 13px Courier New, monospace";
    ctx.fillStyle = "rgba(24,34,44,0.85)";
    ctx.fillText("Press P to resume", 20, 132);
    ctx.restore();
  }

  function drawGameOverOverlay() {
    if (state.mode !== "gameover") return;
    ctx.save();
    ctx.fillStyle = "rgba(24,34,44,0.16)";
    ctx.fillRect(0, 0, BASE_W, BASE_H);
    ctx.restore();
  }

  function render() {
    drawBackground();
    drawPlatforms();
    drawPickups();
    drawEnemies();
    drawBullets();
    drawPlayer();
    drawHUD();
    drawPausedOverlay();
    drawGameOverOverlay();
  }

  function roundRect(x, y, w, h, r) {
    const rr = clamp(r, 0, Math.min(w, h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // -----------------------------
  // Game over / start
  // -----------------------------
  function startRun(seed) {
    resetGame(seed);
    bridgeState.lastScoreSent = -1;
    bridgeState.lastScoreSentAtMs = 0;
    setMode("playing");
    emitBridgeReady();
  }

  function gameOver() {
    setMode("gameover");
    finalScoreEl.textContent = "Score: " + state.score;
    maybeEmitScore(true);
    postBridgeMessage({
      type: "arcade:gameover",
      slug: GAME_SLUG,
      finalScore: state.score,
      seed: state.seed,
      timestamp: new Date().toISOString(),
    });
  }

  // -----------------------------
  // Deterministic stepping for Playwright
  // -----------------------------
  window.advanceTime = (ms) => {
    state.manualStepMode = true;
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let i = 0; i < steps; i++) update(DT);
    render();
  };

  window.render_game_to_text = () => {
    const y0 = state.cameraY - 50;
    const y1 = state.cameraY + BASE_H + 90;

    const plats = state.platforms
      .filter((p) => p.y + p.h >= y0 && p.y <= y1)
      .slice(0, 18)
      .map((p) => ({
        x: Math.round(p.x),
        y: Math.round(p.y),
        w: Math.round(p.w),
        h: p.h,
        t: p.type,
        spring: !!p.spring,
        breaking: p.breaking ? Number(p.breakTimerS.toFixed(2)) : 0,
      }));

    const enemies = state.enemies
      .filter((e) => e.y + e.r >= y0 && e.y - e.r <= y1)
      .slice(0, 12)
      .map((e) => ({ x: Math.round(e.x), y: Math.round(e.y), r: e.r }));

    const bullets = state.bullets
      .filter((b) => b.y + b.r >= y0 && b.y - b.r <= y1)
      .slice(0, 12)
      .map((b) => ({ x: Math.round(b.x), y: Math.round(b.y), r: b.r }));

    const pickups = state.pickups
      .filter((pk) => pk.y + pk.r >= y0 && pk.y - pk.r <= y1)
      .slice(0, 10)
      .map((pk) => ({ t: pk.type, x: Math.round(pk.x), y: Math.round(pk.y), r: pk.r }));

    const payload = {
      mode: state.mode,
      score: state.score,
      seed: state.seed,
      cameraY: Number(state.cameraY.toFixed(1)),
      coords: {
        note: "world y increases upward; cameraY is bottom of view",
        screenY: "screenY = H - (worldY - cameraY)",
        H: BASE_H,
      },
      view: { w: BASE_W, h: BASE_H },
      player: {
        x: Number(state.player.x.toFixed(1)),
        y: Number(state.player.y.toFixed(1)),
        vx: Number(state.player.vx.toFixed(1)),
        vy: Number(state.player.vy.toFixed(1)),
        r: state.player.r,
        jetpackTimeS: Number(state.player.jetpackTimeS.toFixed(2)),
      },
      counts: {
        platforms: state.platforms.length,
        enemies: state.enemies.length,
        bullets: state.bullets.length,
        pickups: state.pickups.length,
      },
      visible: {
        platforms: plats,
        enemies,
        bullets,
        pickups,
      },
    };
    return JSON.stringify(payload);
  };

  // -----------------------------
  // UI wiring
  // -----------------------------
  function freshSeed() {
    // Use crypto if available for better randomness.
    const a = new Uint32Array(1);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(a);
      return a[0] >>> 0;
    }
    return ((Math.random() * 0xffffffff) | 0) >>> 0;
  }

  startBtn.addEventListener("click", () => startRun(state.seed));
  restartBtn.addEventListener("click", () => startRun(state.seed));
  backBtn.addEventListener("click", () => {
    setMode("menu");
    resetGame(state.seed);
  });
  seedBtn.addEventListener("click", () => {
    state.seed = freshSeed();
    seedLabelEl.textContent = String(state.seed);
    setSeedInURL(state.seed);
    resetGame(state.seed);
  });

  // -----------------------------
  // Main loop
  // -----------------------------
  let lastTs = performance.now();
  let acc = 0;

  function tick(ts) {
    const dtReal = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (!state.manualStepMode) {
      acc += dtReal;
      while (acc >= DT) {
        update(DT);
        acc -= DT;
      }
    } else {
      // In manual-step mode, advanceTime(ms) owns stepping.
      // We still render here so the canvas reflects any input-driven updates.
    }

    render();
    requestAnimationFrame(tick);
  }

  // -----------------------------
  // Boot
  // -----------------------------
  resize();
  const urlSeed = parseSeedFromURL();
  state.seed = urlSeed ?? freshSeed();
  seedLabelEl.textContent = String(state.seed);
  setSeedInURL(state.seed);
  setMode("menu");
  resetGame(state.seed);
  emitBridgeReady();
  requestAnimationFrame(tick);
})();
