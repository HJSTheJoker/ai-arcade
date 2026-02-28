(() => {
  "use strict";

  const BASE_W = 360;
  const BASE_H = 640;
  const WORLD_W = 1400;
  const MAX_DEPTH = 9600;
  const SURFACE_Y = 72;
  const BOAT_ZONE_Y = 90;
  const BOAT_ZONE_HALF_W = 78;
  const CHUNK_HEIGHT = 480;
  const DT = 1 / 60;

  const GAME_SLUG = "undersea-diver";
  const GAME_VERSION = "1.0.0";
  const BRIDGE_TARGET = "*";

  const OXYGEN_MAX = 100;
  const OXYGEN_DRAIN_PER_S = 7;
  const OXYGEN_REFILL_PER_S = 30;

  const PLAYER = {
    radius: 15,
    speed: 260,
    response: 8.4,
    shootCooldownS: 0.26,
    spearSpeed: 540,
    spearTtlS: 1.35,
    hpMax: 3,
  };

  const INVENTORY_CAPACITY = 12;

  const LOOT_DEFS = {
    fish: { value: 40, weight: 1, radius: 11 },
    rareFish: { value: 90, weight: 2, radius: 12 },
    gem: { value: 120, weight: 2, radius: 10 },
  };

  const THEMES = ["kelp", "coral", "rock"];

  const SPRITE_SIZE = 32;
  const PIXEL_SCALE = 2;
  const ANIM_FPS = 10;

  const PALETTE = {
    transparent: "rgba(0,0,0,0)",
    ink: "#17232b",
    inkSoft: "#2a3944",
    white: "#eaf7ff",
    waterTop: "#5cc3ef",
    waterMid: "#2979a8",
    waterDeep: "#0f3152",
    waterAbyss: "#081c33",
    cyan0: "#b8f2ff",
    cyan1: "#7dddf2",
    cyan2: "#3db4d7",
    cyan3: "#1d7b9b",
    sand: "#d3b078",
    amber: "#f7b454",
    amberDark: "#b46d1e",
    orange: "#ef7c3e",
    red: "#ef5e5e",
    pink: "#ef8fd8",
    purple: "#b78fff",
    green: "#80de95",
    greenDark: "#367f52",
    mint: "#98f0d0",
    steel: "#7995aa",
    steelDark: "#4d6a82",
    navy: "#24465f",
    navyDark: "#173245",
    boatWood: "#7a4d2d",
    boatDark: "#51311d",
    glow: "#f7e8a2",
  };

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: true });

  const sceneCanvas = document.createElement("canvas");
  sceneCanvas.width = BASE_W;
  sceneCanvas.height = BASE_H;
  const sceneCtx = sceneCanvas.getContext("2d", { alpha: true });

  const menuEl = document.getElementById("menu");
  const gameoverEl = document.getElementById("gameover");
  const pausedEl = document.getElementById("paused");
  const seedLabelEl = document.getElementById("seed-label");
  const finalScoreEl = document.getElementById("final-score");

  const startBtn = document.getElementById("start-btn");
  const restartBtn = document.getElementById("restart-btn");
  const backBtn = document.getElementById("back-btn");
  const seedBtn = document.getElementById("seed-btn");

  const bridgeState = {
    lastScoreSent: -1,
    lastScoreSentAtMs: 0,
  };

  const sprites = buildSpriteAtlas();

  const state = {
    mode: "menu", // menu | playing | paused | gameover
    manualStepMode: false,

    seed: 1,
    rng: mulberry32(1),

    timeS: 0,
    scale: 1,
    px: 1,

    camera: { x: 0, y: 0 },
    boatX: WORLD_W * 0.5,

    input: {
      left: false,
      right: false,
      up: false,
      down: false,
      shootQueued: false,
    },

    pointer: {
      active: false,
      screenX: BASE_W * 0.5,
      screenY: BASE_H * 0.5,
      worldX: WORLD_W * 0.5,
      worldY: BASE_H * 0.5,
      lastAimX: WORLD_W * 0.5,
      lastAimY: BASE_H * 0.5,
      lastAimAtS: -99,
      shootQueued: false,
    },

    player: {
      x: WORLD_W * 0.5,
      y: SURFACE_Y,
      vx: 0,
      vy: 0,
      r: PLAYER.radius,
      hp: PLAYER.hpMax,
      invulnS: 0,
      spearCooldownS: 0,
      faceX: 1,
      faceY: 0,
      spearPoseS: 0,
      animState: "idle",
      animFrame: 0,
      animTimer: 0,
    },

    oxygen: OXYGEN_MAX,
    carriedValue: 0,
    carriedWeight: 0,
    carryCounts: {
      fish: 0,
      rareFish: 0,
      gem: 0,
    },
    bankedScore: 0,
    extractionCooldownS: 0,

    depthBest: SURFACE_Y,

    chunks: new Set(),
    loot: [],
    enemies: [],
    projectiles: [],
    decorations: [],
    particles: [],

    nextDynamicId: 1,

    toast: "",
    toastS: 0,

    visual: {
      bubbleSpawnS: 0,
      grainTick: 0,
      parallaxSeedA: 0,
      parallaxSeedB: 0,
    },
  };

  function clamp(value, lo, hi) {
    return Math.max(lo, Math.min(hi, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function randRange(min, max, rng) {
    return min + (max - min) * rng();
  }

  function dist2(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  function normalize(x, y, fallbackX = 1, fallbackY = 0) {
    const len = Math.hypot(x, y);
    if (len < 1e-6) return { x: fallbackX, y: fallbackY };
    return { x: x / len, y: y / len };
  }

  function stableUnit(key) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296;
  }

  function phaseFromId(id, seed) {
    return stableUnit(`phase:${id}:${seed}`) * 0.5;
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

    const numeric = Number(raw);
    if (Number.isFinite(numeric)) {
      return (numeric | 0) >>> 0;
    }

    let hash = 2166136261 >>> 0;
    for (let i = 0; i < raw.length; i++) {
      hash ^= raw.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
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
    if (!force && bridgeState.lastScoreSent === state.bankedScore) return;
    if (!force && now - bridgeState.lastScoreSentAtMs < 250) return;

    bridgeState.lastScoreSent = state.bankedScore;
    bridgeState.lastScoreSentAtMs = now;

    postBridgeMessage({
      type: "arcade:score",
      slug: GAME_SLUG,
      score: state.bankedScore,
      seed: state.seed,
      timestamp: new Date().toISOString(),
    });
  }

  function resize() {
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const pad = 18;
    const availW = Math.max(260, window.innerWidth - pad * 2);
    const availH = Math.max(420, window.innerHeight - pad * 2);

    const scale = Math.min(availW / BASE_W, availH / BASE_H);
    state.scale = clamp(scale, 0.64, 1.7);
    state.px = state.scale * dpr;

    const cssW = Math.round(BASE_W * state.scale);
    const cssH = Math.round(BASE_H * state.scale);

    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(BASE_W * state.px);
    canvas.height = Math.round(BASE_H * state.px);

    render();
  }

  function worldToScreenX(worldX) {
    return worldX - state.camera.x;
  }

  function worldToScreenY(worldY) {
    return worldY - state.camera.y;
  }

  function screenToWorldX(screenX) {
    return state.camera.x + screenX;
  }

  function screenToWorldY(screenY) {
    return state.camera.y + screenY;
  }

  function setMode(mode) {
    state.mode = mode;
    menuEl.classList.toggle("hidden", mode !== "menu");
    gameoverEl.classList.toggle("hidden", mode !== "gameover");
    pausedEl.classList.toggle("hidden", mode !== "paused");
  }

  function showToast(message, seconds = 1.4) {
    state.toast = message;
    state.toastS = seconds;
  }

  function isInBoatZone() {
    return state.player.y <= BOAT_ZONE_Y && Math.abs(state.player.x - state.boatX) <= BOAT_ZONE_HALF_W;
  }

  function freshSeed() {
    const buf = new Uint32Array(1);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(buf);
      return buf[0] >>> 0;
    }
    return ((Math.random() * 0xffffffff) | 0) >>> 0;
  }

  function chunkRng(index) {
    const mixed = (state.seed + Math.imul(index + 1, 0x9e3779b1)) >>> 0;
    return mulberry32(mixed ^ 0x85ebca6b);
  }

  function depthBand(depthY) {
    if (depthY < 1800) return 0;
    if (depthY < 4200) return 1;
    return 2;
  }

  function pickLootType(rng, band) {
    const roll = rng();
    if (band === 0) {
      if (roll < 0.68) return "fish";
      if (roll < 0.92) return "rareFish";
      return "gem";
    }
    if (band === 1) {
      if (roll < 0.5) return "fish";
      if (roll < 0.8) return "rareFish";
      return "gem";
    }
    if (roll < 0.4) return "fish";
    if (roll < 0.73) return "rareFish";
    return "gem";
  }

  function pickEnemyType(rng, band) {
    const roll = rng();
    if (band === 0) {
      if (roll < 0.65) return "jelly";
      if (roll < 0.95) return "barracuda";
      return "shark";
    }
    if (band === 1) {
      if (roll < 0.35) return "jelly";
      if (roll < 0.8) return "barracuda";
      return "shark";
    }
    if (roll < 0.2) return "jelly";
    if (roll < 0.55) return "barracuda";
    return "shark";
  }

  function createEnemy(id, type, x, y, rng) {
    if (type === "jelly") {
      return {
        id,
        type,
        x,
        y,
        baseY: y,
        vx: 0,
        vy: 0,
        speed: randRange(36, 58, rng),
        r: 15,
        hp: 1,
        maxHp: 1,
        phase: randRange(0, Math.PI * 2, rng),
        dir: rng() < 0.5 ? -1 : 1,
        chargeCooldownS: 0,
        chargeTimeS: 0,
        animState: "pulse",
        animFrame: 0,
        animTimer: phaseFromId(id, state.seed),
        hitFlashS: 0,
      };
    }

    if (type === "barracuda") {
      return {
        id,
        type,
        x,
        y,
        baseY: y,
        vx: 0,
        vy: 0,
        speed: randRange(82, 110, rng),
        r: 18,
        hp: 1,
        maxHp: 1,
        phase: randRange(0, Math.PI * 2, rng),
        dir: rng() < 0.5 ? -1 : 1,
        chargeCooldownS: 0,
        chargeTimeS: 0,
        animState: "swim",
        animFrame: 0,
        animTimer: phaseFromId(id, state.seed),
        hitFlashS: 0,
      };
    }

    return {
      id,
      type: "shark",
      x,
      y,
      baseY: y,
      vx: 0,
      vy: 0,
      speed: randRange(66, 86, rng),
      r: 26,
      hp: 2,
      maxHp: 2,
      phase: randRange(0, Math.PI * 2, rng),
      dir: rng() < 0.5 ? -1 : 1,
      chargeCooldownS: randRange(1.3, 2.3, rng),
      chargeTimeS: 0,
      animState: "swim",
      animFrame: 0,
      animTimer: phaseFromId(id, state.seed),
      hitFlashS: 0,
    };
  }

  function generateChunk(index) {
    state.chunks.add(index);

    const rng = chunkRng(index);
    const y0 = index * CHUNK_HEIGHT;
    const y1 = y0 + CHUNK_HEIGHT;
    const theme = THEMES[index % THEMES.length];
    const band = depthBand(y0 + CHUNK_HEIGHT * 0.5);

    const decoCount = 9 + Math.floor(rng() * 8);
    for (let i = 0; i < decoCount; i++) {
      const decoTypeRoll = rng();
      let decoType = "weed";
      if (theme === "coral") {
        decoType = decoTypeRoll < 0.58 ? "coral" : "weed";
      } else if (theme === "rock") {
        decoType = decoTypeRoll < 0.62 ? "rock" : "weed";
      }

      state.decorations.push({
        id: `c${index}-d${i}`,
        x: randRange(30, WORLD_W - 30, rng),
        y: randRange(y0 + 22, y1 - 20, rng),
        type: decoType,
        theme,
        scale: randRange(0.75, 1.6, rng),
        swayPhase: stableUnit(`d:${index}:${i}:${state.seed}`) * Math.PI * 2,
      });
    }

    const lootCount = 4 + Math.floor(rng() * 4) + band;
    for (let i = 0; i < lootCount; i++) {
      const lootType = pickLootType(rng, band);
      const def = LOOT_DEFS[lootType];
      state.loot.push({
        id: `c${index}-l${i}`,
        type: lootType,
        x: randRange(70, WORLD_W - 70, rng),
        y: randRange(y0 + 56, y1 - 56, rng),
        r: def.radius,
        value: def.value,
        weight: def.weight,
        bobPhase: stableUnit(`l-bob:${index}:${i}:${state.seed}`) * Math.PI * 2,
        sparklePhase: stableUnit(`l-spark:${index}:${i}:${state.seed}`) * 4,
      });
    }

    const enemyCount = 1 + Math.floor(rng() * (2 + band));
    for (let i = 0; i < enemyCount; i++) {
      const enemyType = pickEnemyType(rng, band);
      const enemy = createEnemy(
        `c${index}-e${i}`,
        enemyType,
        randRange(80, WORLD_W - 80, rng),
        randRange(y0 + 74, y1 - 70, rng),
        rng
      );
      state.enemies.push(enemy);
    }
  }

  function ensureChunks() {
    const startIndex = Math.max(0, Math.floor((state.camera.y - 200) / CHUNK_HEIGHT));
    const endIndex = Math.floor((state.camera.y + BASE_H + CHUNK_HEIGHT * 2) / CHUNK_HEIGHT);

    for (let i = startIndex; i <= endIndex; i++) {
      if (!state.chunks.has(i)) {
        generateChunk(i);
      }
    }
  }

  function resetCarry() {
    state.carriedValue = 0;
    state.carriedWeight = 0;
    state.carryCounts.fish = 0;
    state.carryCounts.rareFish = 0;
    state.carryCounts.gem = 0;
  }

  function resetRun(seed) {
    const fixedSeed = (seed | 0) >>> 0;
    state.seed = fixedSeed;
    state.rng = mulberry32(fixedSeed);
    setSeedInURL(fixedSeed);
    seedLabelEl.textContent = String(fixedSeed);

    state.mode = "menu";
    state.manualStepMode = false;

    state.timeS = 0;
    state.camera.x = clamp(WORLD_W * 0.5 - BASE_W * 0.5, 0, WORLD_W - BASE_W);
    state.camera.y = 0;
    state.boatX = WORLD_W * 0.5;

    state.player.x = state.boatX;
    state.player.y = SURFACE_Y;
    state.player.vx = 0;
    state.player.vy = 0;
    state.player.hp = PLAYER.hpMax;
    state.player.invulnS = 0;
    state.player.spearCooldownS = 0;
    state.player.faceX = 1;
    state.player.faceY = 0;
    state.player.spearPoseS = 0;
    state.player.animState = "idle";
    state.player.animFrame = 0;
    state.player.animTimer = 0;

    state.input.left = false;
    state.input.right = false;
    state.input.up = false;
    state.input.down = false;
    state.input.shootQueued = false;

    state.pointer.active = false;
    state.pointer.shootQueued = false;
    state.pointer.lastAimAtS = -99;
    state.pointer.lastAimX = state.player.x + 40;
    state.pointer.lastAimY = state.player.y;

    state.oxygen = OXYGEN_MAX;
    state.bankedScore = 0;
    state.extractionCooldownS = 0;
    state.depthBest = SURFACE_Y;
    resetCarry();

    state.chunks.clear();
    state.loot.length = 0;
    state.enemies.length = 0;
    state.projectiles.length = 0;
    state.decorations.length = 0;
    state.particles.length = 0;
    state.nextDynamicId = 1;

    state.toast = "";
    state.toastS = 0;

    state.visual.bubbleSpawnS = 0;
    state.visual.grainTick = 0;
    state.visual.parallaxSeedA = (fixedSeed & 255) / 255;
    state.visual.parallaxSeedB = ((fixedSeed >>> 8) & 255) / 255;

    bridgeState.lastScoreSent = -1;
    bridgeState.lastScoreSentAtMs = 0;

    ensureChunks();
  }

  function startRun(seed) {
    resetRun(seed);
    setMode("playing");
    emitBridgeReady();
  }

  function triggerGameOver(reason) {
    setMode("gameover");
    finalScoreEl.textContent = `Extracted score: ${state.bankedScore.toLocaleString()} (${reason})`;
    maybeEmitScore(true);
    postBridgeMessage({
      type: "arcade:gameover",
      slug: GAME_SLUG,
      finalScore: state.bankedScore,
      seed: state.seed,
      timestamp: new Date().toISOString(),
    });
  }

  function queueShoot() {
    state.input.shootQueued = true;
  }

  function consumeShootRequests() {
    const queued = state.input.shootQueued || state.pointer.shootQueued;
    state.input.shootQueued = false;
    state.pointer.shootQueued = false;
    return queued;
  }

  function getInputAxis() {
    let x = 0;
    let y = 0;

    if (state.input.left) x -= 1;
    if (state.input.right) x += 1;
    if (state.input.up) y -= 1;
    if (state.input.down) y += 1;

    if (x !== 0 || y !== 0) {
      return normalize(x, y, state.player.faceX, state.player.faceY);
    }

    if (state.pointer.active) {
      const dx = state.pointer.worldX - state.player.x;
      const dy = state.pointer.worldY - state.player.y;
      if (Math.hypot(dx, dy) > 14) {
        return normalize(dx, dy, state.player.faceX, state.player.faceY);
      }
    }

    return { x: 0, y: 0 };
  }

  function tryShoot() {
    if (state.player.spearCooldownS > 0 || state.mode !== "playing") return;

    let aimX = state.player.faceX;
    let aimY = state.player.faceY;

    if (state.timeS - state.pointer.lastAimAtS < 1.6) {
      aimX = state.pointer.lastAimX - state.player.x;
      aimY = state.pointer.lastAimY - state.player.y;
    } else if (Math.hypot(state.player.vx, state.player.vy) > 3) {
      aimX = state.player.vx;
      aimY = state.player.vy;
    }

    const aim = normalize(aimX, aimY, 1, 0);
    const spawnX = state.player.x + aim.x * (state.player.r + 7);
    const spawnY = state.player.y + aim.y * (state.player.r + 7);

    state.projectiles.push({
      id: `s${state.nextDynamicId++}`,
      x: spawnX,
      y: spawnY,
      vx: aim.x * PLAYER.spearSpeed,
      vy: aim.y * PLAYER.spearSpeed,
      r: 4,
      ttlS: PLAYER.spearTtlS,
      animFrame: 0,
    });

    state.player.spearCooldownS = PLAYER.shootCooldownS;
    state.player.spearPoseS = 0.18;
  }

  function updatePlayer(dt) {
    const axis = getInputAxis();

    const desiredVx = axis.x * PLAYER.speed;
    const desiredVy = axis.y * PLAYER.speed;
    const followT = clamp(dt * PLAYER.response, 0, 1);

    state.player.vx = lerp(state.player.vx, desiredVx, followT);
    state.player.vy = lerp(state.player.vy, desiredVy, followT);

    state.player.x += state.player.vx * dt;
    state.player.y += state.player.vy * dt;

    state.player.x = clamp(state.player.x, 18, WORLD_W - 18);
    state.player.y = clamp(state.player.y, 24, MAX_DEPTH - 24);

    if (Math.hypot(axis.x, axis.y) > 0.1) {
      state.player.faceX = axis.x;
      state.player.faceY = axis.y;
    }

    state.player.spearCooldownS = Math.max(0, state.player.spearCooldownS - dt);
    state.player.invulnS = Math.max(0, state.player.invulnS - dt);
    state.player.spearPoseS = Math.max(0, state.player.spearPoseS - dt);

    if (consumeShootRequests()) {
      tryShoot();
    }
  }

  function updateProjectiles(dt) {
    for (const projectile of state.projectiles) {
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
      projectile.ttlS -= dt;
      projectile.animFrame = Math.floor((state.timeS * ANIM_FPS) % 2);
    }

    state.projectiles = state.projectiles.filter(
      (projectile) =>
        projectile.ttlS > 0 &&
        projectile.x >= -120 &&
        projectile.x <= WORLD_W + 120 &&
        projectile.y >= -120 &&
        projectile.y <= MAX_DEPTH + 120
    );
  }

  function updateEnemies(dt) {
    for (const enemy of state.enemies) {
      if (enemy.type === "jelly") {
        enemy.phase += dt * 1.4;
        enemy.x += Math.sin(enemy.phase) * enemy.speed * dt;
        enemy.y = enemy.baseY + Math.cos(enemy.phase * 1.2) * 22;
      } else if (enemy.type === "barracuda") {
        enemy.x += enemy.dir * enemy.speed * dt;
        enemy.y = enemy.baseY + Math.sin(state.timeS * 1.9 + enemy.phase) * 16;

        if (enemy.x < 36) {
          enemy.x = 36;
          enemy.dir = 1;
        } else if (enemy.x > WORLD_W - 36) {
          enemy.x = WORLD_W - 36;
          enemy.dir = -1;
        }
      } else {
        if (enemy.chargeTimeS > 0) {
          enemy.x += enemy.vx * dt;
          enemy.y += enemy.vy * dt;
          enemy.chargeTimeS -= dt;

          if (enemy.chargeTimeS <= 0) {
            enemy.chargeCooldownS = 1.6 + ((Math.sin(enemy.phase + state.timeS) + 1) * 0.5) * 1.5;
          }
        } else {
          enemy.x += enemy.dir * enemy.speed * dt;
          enemy.y = enemy.baseY + Math.sin(state.timeS + enemy.phase) * 26;
          enemy.chargeCooldownS -= dt;

          if (enemy.x < 38) {
            enemy.x = 38;
            enemy.dir = 1;
          } else if (enemy.x > WORLD_W - 38) {
            enemy.x = WORLD_W - 38;
            enemy.dir = -1;
          }

          if (enemy.chargeCooldownS <= 0) {
            const toPlayer = normalize(state.player.x - enemy.x, state.player.y - enemy.y, enemy.dir, 0);
            enemy.vx = toPlayer.x * 235;
            enemy.vy = toPlayer.y * 235;
            enemy.chargeTimeS = 0.86;
            enemy.chargeCooldownS = 2.1 + ((Math.sin(enemy.phase * 2.1 + state.timeS * 0.7) + 1) * 0.5) * 1.3;
          }
        }
      }

      enemy.x = clamp(enemy.x, 20, WORLD_W - 20);
      enemy.y = clamp(enemy.y, 40, MAX_DEPTH - 24);
      enemy.hitFlashS = Math.max(0, enemy.hitFlashS - dt);

      enemy.animTimer += dt;
      if (enemy.type === "shark" && enemy.chargeTimeS > 0) {
        enemy.animState = "charge";
      } else if (enemy.type === "jelly") {
        enemy.animState = "pulse";
      } else {
        enemy.animState = "swim";
      }

      const frameLen =
        enemy.type === "shark"
          ? enemy.animState === "charge"
            ? sprites.enemies.sharkCharge.length
            : sprites.enemies.sharkSwim.length
          : enemy.type === "barracuda"
            ? sprites.enemies.barracuda.length
            : sprites.enemies.jelly.length;

      enemy.animFrame = Math.floor(enemy.animTimer * ANIM_FPS) % frameLen;
    }
  }

  function spawnParticle(type, x, y, vx, vy, ttlS) {
    state.particles.push({
      id: `p${state.nextDynamicId++}`,
      type,
      x,
      y,
      vx,
      vy,
      ttlS,
      lifeS: ttlS,
      frame: 0,
    });
  }

  function spawnDropLoot(x, y) {
    state.loot.push({
      id: `drop-${state.nextDynamicId++}`,
      type: "fish",
      x,
      y,
      r: LOOT_DEFS.fish.radius,
      value: LOOT_DEFS.fish.value,
      weight: LOOT_DEFS.fish.weight,
      bobPhase: state.timeS % (Math.PI * 2),
      sparklePhase: 0,
    });

    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI / 2);
      spawnParticle("spark", x, y, Math.cos(a) * 40, Math.sin(a) * 40, 0.38);
    }
  }

  function resolveCombat() {
    for (const projectile of state.projectiles) {
      for (const enemy of state.enemies) {
        if (enemy.hp <= 0) continue;
        const hitR = projectile.r + enemy.r;
        if (dist2(projectile.x, projectile.y, enemy.x, enemy.y) <= hitR * hitR) {
          enemy.hp -= 1;
          enemy.hitFlashS = 0.18;
          projectile.ttlS = -1;
          spawnParticle("hit", projectile.x, projectile.y, 0, -8, 0.28);
          if (enemy.hp <= 0) {
            spawnDropLoot(enemy.x, enemy.y);
          }
          break;
        }
      }
    }

    state.enemies = state.enemies.filter((enemy) => enemy.hp > 0);

    if (state.player.invulnS > 0) return;

    for (const enemy of state.enemies) {
      const hitR = state.player.r + enemy.r;
      if (dist2(state.player.x, state.player.y, enemy.x, enemy.y) <= hitR * hitR) {
        state.player.hp -= 1;
        state.player.invulnS = 1.05;

        const knock = normalize(state.player.x - enemy.x, state.player.y - enemy.y, 1, 0);
        state.player.vx = knock.x * 220;
        state.player.vy = knock.y * 220;

        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          spawnParticle("hit", state.player.x, state.player.y, Math.cos(a) * 54, Math.sin(a) * 54, 0.35);
        }

        showToast("Hit by sea life", 1.0);

        if (state.player.hp <= 0) {
          triggerGameOver("Defeated");
        }
        return;
      }
    }
  }

  function collectLoot() {
    const kept = [];
    for (const loot of state.loot) {
      const hitR = state.player.r + loot.r;
      if (dist2(state.player.x, state.player.y, loot.x, loot.y) <= hitR * hitR) {
        if (state.carriedWeight + loot.weight <= INVENTORY_CAPACITY) {
          state.carriedWeight += loot.weight;
          state.carriedValue += loot.value;
          if (loot.type === "fish") state.carryCounts.fish += 1;
          if (loot.type === "rareFish") state.carryCounts.rareFish += 1;
          if (loot.type === "gem") state.carryCounts.gem += 1;

          for (let i = 0; i < 3; i++) {
            const a = state.timeS * 4 + i * 2.1;
            spawnParticle("spark", loot.x, loot.y, Math.cos(a) * 28, Math.sin(a) * 28, 0.32);
          }
          continue;
        }
      }
      kept.push(loot);
    }
    state.loot = kept;
  }

  function updateResourceLoop(dt) {
    const inBoatZone = isInBoatZone();

    if (inBoatZone) {
      state.oxygen = clamp(state.oxygen + OXYGEN_REFILL_PER_S * dt, 0, OXYGEN_MAX);

      if (state.carriedValue > 0 && state.extractionCooldownS <= 0) {
        const extracted = state.carriedValue;
        state.bankedScore += extracted;
        resetCarry();
        state.extractionCooldownS = 0.9;
        showToast(`Extracted +${extracted}`, 1.2);
        maybeEmitScore(true);

        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          spawnParticle("spark", state.boatX, SURFACE_Y + 14, Math.cos(a) * 62, Math.sin(a) * 26, 0.45);
        }
      }
    } else {
      state.oxygen = clamp(state.oxygen - OXYGEN_DRAIN_PER_S * dt, 0, OXYGEN_MAX);
    }

    state.extractionCooldownS = Math.max(0, state.extractionCooldownS - dt);

    if (state.oxygen <= 0 && !inBoatZone) {
      triggerGameOver("Out of oxygen");
    }
  }

  function updateCamera(dt) {
    const targetX = clamp(state.player.x - BASE_W * 0.5, 0, WORLD_W - BASE_W);
    const targetY = clamp(state.player.y - BASE_H * 0.45, 0, MAX_DEPTH - BASE_H);

    state.camera.x = lerp(state.camera.x, targetX, clamp(dt * 4.2, 0, 1));
    state.camera.y = lerp(state.camera.y, targetY, clamp(dt * 3.2, 0, 1));
  }

  function updateParticles(dt) {
    state.visual.bubbleSpawnS -= dt;
    if (state.visual.bubbleSpawnS <= 0 && state.mode === "playing") {
      state.visual.bubbleSpawnS = 0.15;
      spawnParticle(
        "bubble",
        state.player.x + Math.sin(state.timeS * 8) * 8,
        state.player.y + 9,
        (Math.sin(state.timeS * 6.2) + state.player.vx / PLAYER.speed) * 12,
        -28,
        0.85
      );
    }

    for (const particle of state.particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      if (particle.type === "bubble") {
        particle.vy -= 9 * dt;
      }
      particle.ttlS -= dt;
      const lifeRatio = clamp(1 - particle.ttlS / particle.lifeS, 0, 1);
      if (particle.type === "bubble") {
        particle.frame = Math.floor(lifeRatio * sprites.effects.bubble.length) % sprites.effects.bubble.length;
      } else if (particle.type === "spark") {
        particle.frame = Math.floor(lifeRatio * sprites.effects.spark.length) % sprites.effects.spark.length;
      } else {
        particle.frame = Math.floor(lifeRatio * sprites.effects.hit.length) % sprites.effects.hit.length;
      }
    }

    state.particles = state.particles.filter((particle) => particle.ttlS > 0);
  }

  function updateVisualState(dt) {
    const speedMag = Math.hypot(state.player.vx, state.player.vy);

    state.player.animTimer += dt;
    if (state.player.invulnS > 0.05) {
      state.player.animState = "hurt";
      state.player.animFrame = Math.floor(state.player.animTimer * ANIM_FPS) % sprites.player.hurt.length;
    } else if (state.player.spearPoseS > 0) {
      state.player.animState = "spear";
      state.player.animFrame = Math.floor(state.player.animTimer * ANIM_FPS) % sprites.player.spear.length;
    } else if (speedMag > 26) {
      state.player.animState = "swim";
      state.player.animFrame = Math.floor(state.player.animTimer * ANIM_FPS) % sprites.player.swim.length;
    } else {
      state.player.animState = "idle";
      state.player.animFrame = Math.floor(state.player.animTimer * ANIM_FPS) % sprites.player.idle.length;
    }

    for (const loot of state.loot) {
      loot.sparklePhase = (loot.sparklePhase + dt * ANIM_FPS) % 4;
    }

    updateParticles(dt);
  }

  function update(dt) {
    if (state.mode !== "playing") return;

    state.timeS += dt;
    state.boatX = WORLD_W * 0.5 + Math.sin(state.timeS * 0.18) * 90;

    updatePlayer(dt);
    if (state.mode !== "playing") return;
    updateProjectiles(dt);
    updateEnemies(dt);
    resolveCombat();
    if (state.mode !== "playing") return;
    collectLoot();
    updateResourceLoop(dt);
    if (state.mode !== "playing") return;
    updateCamera(dt);

    ensureChunks();

    state.depthBest = Math.max(state.depthBest, state.player.y);

    state.toastS = Math.max(0, state.toastS - dt);
    if (state.toastS <= 0) {
      state.toast = "";
    }

    updateVisualState(dt);

    maybeEmitScore(false);
  }

  function drawBackground(g) {
    const surfaceY = worldToScreenY(SURFACE_Y);
    const bandH = 32;
    const bands = [
      PALETTE.waterTop,
      PALETTE.cyan2,
      PALETTE.waterMid,
      PALETTE.navy,
      PALETTE.waterDeep,
      PALETTE.navyDark,
      PALETTE.waterAbyss,
    ];

    for (let y = 0; y < BASE_H; y += bandH) {
      const t = y / BASE_H;
      const idx = Math.min(bands.length - 1, Math.floor(t * bands.length));
      g.fillStyle = bands[idx];
      g.fillRect(0, y, BASE_W, bandH + 1);
    }

    for (let y = 0; y < BASE_H; y += 4) {
      const alpha = 0.015 + ((Math.floor((y + state.camera.y * 0.04) / 8) & 1) ? 0.01 : 0);
      g.fillStyle = `rgba(220,245,255,${alpha.toFixed(3)})`;
      g.fillRect(0, y, BASE_W, 1);
    }

    for (let i = 0; i < 10; i++) {
      const px = ((i * 41 + state.visual.parallaxSeedA * 80 + state.timeS * 3) % (BASE_W + 80)) - 40;
      const pw = 16 + (i % 3) * 8;
      const ph = BASE_H + 40;
      g.fillStyle = i % 2 ? "rgba(255,255,255,0.02)" : "rgba(8,24,40,0.055)";
      g.fillRect(px, -10, pw, ph);
    }

    if (surfaceY >= -32 && surfaceY <= BASE_H + 24) {
      g.fillStyle = "rgba(245,252,255,0.9)";
      g.fillRect(0, surfaceY - 2, BASE_W, 2);
      g.fillStyle = "rgba(245,252,255,0.23)";
      g.fillRect(0, surfaceY, BASE_W, 8);
    }
  }

  function drawWorldSprite(g, frames, frame, worldX, worldY, width, height, options = {}) {
    const sx = worldToScreenX(worldX);
    const sy = worldToScreenY(worldY);
    const sprite = frames[frame % frames.length];

    if (sx + width < -32 || sx - width > BASE_W + 32 || sy + height < -32 || sy - height > BASE_H + 32) return;

    g.save();
    g.translate(Math.round(sx), Math.round(sy));
    if (options.rotate) g.rotate(options.rotate);
    if (options.flipX) g.scale(-1, 1);
    g.globalAlpha = options.alpha === undefined ? 1 : options.alpha;

    g.drawImage(sprite, Math.round(-width * 0.5), Math.round(-height * 0.5), Math.round(width), Math.round(height));

    if (options.tint && options.tintAlpha) {
      g.globalCompositeOperation = "source-atop";
      g.globalAlpha = options.tintAlpha;
      g.fillStyle = options.tint;
      g.fillRect(Math.round(-width * 0.5), Math.round(-height * 0.5), Math.round(width), Math.round(height));
      g.globalCompositeOperation = "source-over";
    }

    g.restore();
  }

  function drawDecorations(g) {
    const yMin = state.camera.y - 80;
    const yMax = state.camera.y + BASE_H + 80;
    const xMin = state.camera.x - 50;
    const xMax = state.camera.x + BASE_W + 50;

    for (const deco of state.decorations) {
      if (deco.y < yMin || deco.y > yMax || deco.x < xMin || deco.x > xMax) continue;

      const phase = Math.floor((state.timeS * ANIM_FPS + deco.swayPhase * 8) % 2);
      const frame = phase & 1;
      const width = 20 * deco.scale;
      const height = 34 * deco.scale;

      if (deco.type === "weed") {
        drawWorldSprite(g, sprites.decor.weed, frame, deco.x, deco.y - 8 * deco.scale, width, height);
      } else if (deco.type === "coral") {
        drawWorldSprite(g, sprites.decor.coral, frame, deco.x, deco.y - 9 * deco.scale, width + 6, height);
      } else {
        drawWorldSprite(g, sprites.decor.rock, frame, deco.x, deco.y - 3 * deco.scale, width + 8, height - 6);
      }
    }
  }

  function drawLoot(g) {
    const yMin = state.camera.y - 40;
    const yMax = state.camera.y + BASE_H + 40;
    const xMin = state.camera.x - 40;
    const xMax = state.camera.x + BASE_W + 40;

    for (const loot of state.loot) {
      if (loot.y < yMin || loot.y > yMax || loot.x < xMin || loot.x > xMax) continue;

      const bob = Math.sin(state.timeS * 2.6 + loot.bobPhase) * 2.2;

      if (loot.type === "fish") {
        drawWorldSprite(g, sprites.loot.fish, Math.floor(state.timeS * ANIM_FPS) % sprites.loot.fish.length, loot.x, loot.y + bob, 32, 24);
      } else if (loot.type === "rareFish") {
        drawWorldSprite(
          g,
          sprites.loot.rareFish,
          Math.floor(state.timeS * ANIM_FPS) % sprites.loot.rareFish.length,
          loot.x,
          loot.y + bob,
          34,
          26
        );
      } else {
        const f = Math.floor(loot.sparklePhase) % sprites.loot.gem.length;
        drawWorldSprite(g, sprites.loot.gem, f, loot.x, loot.y + bob, 28, 28);
      }
    }
  }

  function drawEnemies(g) {
    const yMin = state.camera.y - 60;
    const yMax = state.camera.y + BASE_H + 60;
    const xMin = state.camera.x - 60;
    const xMax = state.camera.x + BASE_W + 60;

    for (const enemy of state.enemies) {
      if (enemy.y < yMin || enemy.y > yMax || enemy.x < xMin || enemy.x > xMax) continue;

      let frames = sprites.enemies.jelly;
      let width = 34;
      let height = 34;
      let flipX = enemy.dir < 0;

      if (enemy.type === "jelly") {
        frames = sprites.enemies.jelly;
        width = 38;
        height = 38;
        flipX = false;
      } else if (enemy.type === "barracuda") {
        frames = sprites.enemies.barracuda;
        width = 50;
        height = 32;
      } else if (enemy.chargeTimeS > 0) {
        frames = sprites.enemies.sharkCharge;
        width = 64;
        height = 42;
      } else {
        frames = sprites.enemies.sharkSwim;
        width = 64;
        height = 42;
      }

      drawWorldSprite(g, frames, enemy.animFrame, enemy.x, enemy.y, width, height, {
        flipX,
        tint: PALETTE.red,
        tintAlpha: enemy.hitFlashS > 0 ? 0.3 : 0,
      });
    }
  }

  function drawProjectiles(g) {
    for (const projectile of state.projectiles) {
      const rot = Math.atan2(projectile.vy, projectile.vx);
      drawWorldSprite(g, sprites.projectile.spear, projectile.animFrame, projectile.x, projectile.y, 24, 12, {
        rotate: rot,
      });
    }
  }

  function drawParticles(g) {
    for (const particle of state.particles) {
      if (particle.type === "bubble") {
        drawWorldSprite(g, sprites.effects.bubble, particle.frame, particle.x, particle.y, 12, 12, {
          alpha: clamp(particle.ttlS / particle.lifeS, 0, 1),
        });
      } else if (particle.type === "spark") {
        drawWorldSprite(g, sprites.effects.spark, particle.frame, particle.x, particle.y, 10, 10, {
          alpha: clamp(particle.ttlS / particle.lifeS, 0, 1),
        });
      } else {
        drawWorldSprite(g, sprites.effects.hit, particle.frame, particle.x, particle.y, 14, 14, {
          alpha: clamp(particle.ttlS / particle.lifeS, 0, 1),
        });
      }
    }
  }

  function drawPlayer(g) {
    const pulse = state.player.invulnS > 0 ? (Math.sin(state.timeS * 24) > 0 ? 0.35 : 1) : 1;

    let frames = sprites.player.idle;
    if (state.player.animState === "swim") frames = sprites.player.swim;
    if (state.player.animState === "hurt") frames = sprites.player.hurt;
    if (state.player.animState === "spear") frames = sprites.player.spear;

    drawWorldSprite(g, frames, state.player.animFrame, state.player.x, state.player.y, 54, 54, {
      flipX: state.player.faceX < 0,
      alpha: pulse,
    });
  }

  function drawBoat(g) {
    const frame = Math.floor(state.timeS * ANIM_FPS) % sprites.boat.length;
    drawWorldSprite(g, sprites.boat, frame, state.boatX, SURFACE_Y - 20, 152, 92);

    const bx = Math.round(worldToScreenX(state.boatX));
    const by = Math.round(worldToScreenY(SURFACE_Y + 24));
    g.fillStyle = "rgba(247, 232, 162, 0.8)";
    for (let i = -BOAT_ZONE_HALF_W; i <= BOAT_ZONE_HALF_W; i += 8) {
      if (((i / 8 + Math.floor(state.timeS * 8)) & 1) === 0) {
        g.fillRect(bx + i, by, 4, 2);
      }
    }
  }

  function drawHUD(g) {
    const panelX = 10;
    const panelY = 10;
    const panelW = BASE_W - 20;
    const panelH = 96;

    g.fillStyle = "rgba(9, 27, 39, 0.78)";
    g.fillRect(panelX, panelY, panelW, panelH);
    g.strokeStyle = "rgba(174, 230, 255, 0.65)";
    g.strokeRect(panelX + 0.5, panelY + 0.5, panelW - 1, panelH - 1);

    g.fillStyle = "rgba(184, 242, 255, 0.95)";
    g.font = "700 11px 'Press Start 2P', 'Courier New', monospace";
    g.fillText(`EXTRACT ${state.bankedScore.toString().padStart(4, "0")}`, panelX + 10, panelY + 19);
    g.fillText(`CARRY ${state.carriedValue} (${state.carriedWeight}/${INVENTORY_CAPACITY})`, panelX + 10, panelY + 37);

    const depth = Math.max(0, Math.round(state.player.y - SURFACE_Y));
    g.fillText(`DEPTH ${depth}m`, panelX + 10, panelY + 55);
    g.fillText(`HP ${state.player.hp}`, panelX + panelW - 64, panelY + 19);

    g.fillStyle = "rgba(33, 63, 80, 0.85)";
    g.fillRect(panelX + 128, panelY + 26, panelW - 140, 12);

    const oxygenRatio = clamp(state.oxygen / OXYGEN_MAX, 0, 1);
    const oxygenW = Math.round((panelW - 140) * oxygenRatio);
    g.fillStyle = "#3cc1f3";
    g.fillRect(panelX + 128, panelY + 26, oxygenW, 12);
    g.fillStyle = "#b8f2ff";
    g.fillRect(panelX + 128, panelY + 26, Math.max(2, oxygenW * 0.25), 3);

    g.fillStyle = "rgba(184, 242, 255, 0.95)";
    g.fillText(`O2 ${Math.round(state.oxygen).toString().padStart(3, " ")}`, panelX + 132, panelY + 37);

    const boatDelta = Math.round(Math.abs(state.player.x - state.boatX));
    const inBoat = isInBoatZone();
    const hint = inBoat
      ? state.carriedValue > 0
        ? "EXTRACTING CARGO"
        : "BOAT ZONE REFILL"
      : `BOAT DIST ${boatDelta}m`;

    g.fillStyle = "rgba(152, 240, 208, 0.95)";
    g.fillText(hint, panelX + 10, panelY + 76);

    if (state.toast) {
      const w = 200;
      const h = 28;
      const tx = Math.floor(BASE_W * 0.5 - w * 0.5);
      const ty = BASE_H - 52;
      g.fillStyle = "rgba(9, 27, 39, 0.9)";
      g.fillRect(tx, ty, w, h);
      g.strokeStyle = "rgba(247, 232, 162, 0.8)";
      g.strokeRect(tx + 0.5, ty + 0.5, w - 1, h - 1);
      g.fillStyle = "rgba(247, 232, 162, 0.95)";
      g.textAlign = "center";
      g.fillText(state.toast, tx + w * 0.5, ty + 18);
      g.textAlign = "left";
    }
  }

  function drawPausedOverlay(g) {
    if (state.mode !== "paused") return;
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fillRect(0, 0, BASE_W, BASE_H);
    g.fillStyle = "rgba(184, 242, 255, 0.95)";
    g.font = "700 20px 'Press Start 2P', 'Courier New', monospace";
    g.fillText("PAUSED", 18, 108);
    g.font = "700 10px 'Press Start 2P', 'Courier New', monospace";
    g.fillText("PRESS P TO RESUME", 18, 128);
  }

  function drawGameOverOverlay(g) {
    if (state.mode !== "gameover") return;
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.fillRect(0, 0, BASE_W, BASE_H);
  }

  function drawScanlineOverlay() {
    ctx.save();
    ctx.setTransform(state.px, 0, 0, state.px, 0, 0);

    for (let y = 0; y < BASE_H; y += 4) {
      const alpha = 0.01 + ((y + Math.floor(state.timeS * 24)) % 8 === 0 ? 0.01 : 0);
      ctx.fillStyle = `rgba(0,0,0,${alpha.toFixed(3)})`;
      ctx.fillRect(0, y, BASE_W, 1);
    }

    state.visual.grainTick = (state.visual.grainTick + 1) % 1024;
    for (let i = 0; i < 34; i++) {
      const x = ((i * 53 + state.visual.grainTick * 7) % BASE_W) | 0;
      const y = ((i * 97 + state.visual.grainTick * 11) % BASE_H) | 0;
      ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.04)";
      ctx.fillRect(x, y, 1, 1);
    }

    ctx.restore();
  }

  function render() {
    sceneCtx.setTransform(1, 0, 0, 1, 0, 0);
    sceneCtx.imageSmoothingEnabled = false;
    sceneCtx.clearRect(0, 0, BASE_W, BASE_H);

    drawBackground(sceneCtx);
    drawDecorations(sceneCtx);
    drawLoot(sceneCtx);
    drawEnemies(sceneCtx);
    drawProjectiles(sceneCtx);
    drawParticles(sceneCtx);
    drawPlayer(sceneCtx);
    drawBoat(sceneCtx);
    drawHUD(sceneCtx);
    drawPausedOverlay(sceneCtx);
    drawGameOverOverlay(sceneCtx);

    ctx.setTransform(state.px, 0, 0, state.px, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, BASE_W, BASE_H);
    ctx.drawImage(sceneCanvas, 0, 0, BASE_W, BASE_H);

    drawScanlineOverlay();
  }

  function toggleFullscreen() {
    const root = document.documentElement;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      root.requestFullscreen?.().catch(() => {});
    }
  }

  function updatePointerFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;

    const sx = clamp(nx * BASE_W, 0, BASE_W);
    const sy = clamp(ny * BASE_H, 0, BASE_H);

    state.pointer.screenX = sx;
    state.pointer.screenY = sy;
    state.pointer.worldX = screenToWorldX(sx);
    state.pointer.worldY = screenToWorldY(sy);
    state.pointer.lastAimX = state.pointer.worldX;
    state.pointer.lastAimY = state.pointer.worldY;
    state.pointer.lastAimAtS = state.timeS;
  }

  window.addEventListener("resize", resize);
  document.addEventListener("fullscreenchange", resize);

  window.addEventListener("keydown", (event) => {
    const code = event.code;
    if (code === "ArrowLeft" || code === "KeyA") state.input.left = true;
    if (code === "ArrowRight" || code === "KeyD") state.input.right = true;
    if (code === "ArrowUp" || code === "KeyW") state.input.up = true;
    if (code === "ArrowDown" || code === "KeyS") state.input.down = true;

    if ((code === "Space" || code === "KeyX") && !event.repeat) {
      event.preventDefault();
      queueShoot();
    }

    if (code === "KeyP" && !event.repeat) {
      if (state.mode === "playing") {
        setMode("paused");
      } else if (state.mode === "paused") {
        setMode("playing");
      }
    }

    if (code === "KeyR" || code === "Enter") {
      if (state.mode === "gameover") {
        startRun(state.seed);
      }
    }

    if (code === "KeyF" && !event.repeat) {
      toggleFullscreen();
    }
  });

  window.addEventListener("keyup", (event) => {
    const code = event.code;
    if (code === "ArrowLeft" || code === "KeyA") state.input.left = false;
    if (code === "ArrowRight" || code === "KeyD") state.input.right = false;
    if (code === "ArrowUp" || code === "KeyW") state.input.up = false;
    if (code === "ArrowDown" || code === "KeyS") state.input.down = false;
  });

  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    updatePointerFromEvent(event);
    state.pointer.active = true;
    state.pointer.shootQueued = true;
    canvas.setPointerCapture?.(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    updatePointerFromEvent(event);
  });

  function clearPointer(event) {
    if (event) {
      canvas.releasePointerCapture?.(event.pointerId);
    }
    state.pointer.active = false;
  }

  canvas.addEventListener("pointerup", clearPointer);
  canvas.addEventListener("pointercancel", clearPointer);

  startBtn.addEventListener("click", () => startRun(state.seed));
  restartBtn.addEventListener("click", () => startRun(state.seed));
  backBtn.addEventListener("click", () => {
    setMode("menu");
    resetRun(state.seed);
  });

  seedBtn.addEventListener("click", () => {
    const newSeed = freshSeed();
    resetRun(newSeed);
    setMode("menu");
  });

  window.advanceTime = (ms) => {
    state.manualStepMode = true;
    const steps = clamp(Math.round(ms / (1000 / 60)), 1, 1200);
    for (let i = 0; i < steps; i++) {
      update(DT);
    }
    render();
  };

  window.render_game_to_text = () => {
    const x0 = state.camera.x - 20;
    const x1 = state.camera.x + BASE_W + 20;
    const y0 = state.camera.y - 20;
    const y1 = state.camera.y + BASE_H + 20;

    const visibleLoot = state.loot
      .filter((item) => item.x >= x0 && item.x <= x1 && item.y >= y0 && item.y <= y1)
      .slice(0, 18)
      .map((item) => ({
        id: item.id,
        type: item.type,
        x: Number(item.x.toFixed(1)),
        y: Number(item.y.toFixed(1)),
        value: item.value,
      }));

    const visibleEnemies = state.enemies
      .filter((enemy) => enemy.x >= x0 && enemy.x <= x1 && enemy.y >= y0 && enemy.y <= y1)
      .slice(0, 14)
      .map((enemy) => ({
        id: enemy.id,
        type: enemy.type,
        x: Number(enemy.x.toFixed(1)),
        y: Number(enemy.y.toFixed(1)),
        hp: enemy.hp,
      }));

    const visibleProjectiles = state.projectiles
      .filter((projectile) => projectile.x >= x0 && projectile.x <= x1 && projectile.y >= y0 && projectile.y <= y1)
      .slice(0, 12)
      .map((projectile) => ({
        x: Number(projectile.x.toFixed(1)),
        y: Number(projectile.y.toFixed(1)),
        ttl: Number(projectile.ttlS.toFixed(2)),
      }));

    return JSON.stringify({
      mode: state.mode,
      seed: state.seed,
      score: {
        banked: state.bankedScore,
        carriedValue: state.carriedValue,
        carriedWeight: state.carriedWeight,
        capacity: INVENTORY_CAPACITY,
        carriedCounts: state.carryCounts,
      },
      resources: {
        oxygen: Number(state.oxygen.toFixed(1)),
        hp: state.player.hp,
      },
      boat: {
        x: Number(state.boatX.toFixed(1)),
        zoneHalfWidth: BOAT_ZONE_HALF_W,
        zoneY: BOAT_ZONE_Y,
        inZone: isInBoatZone(),
      },
      player: {
        x: Number(state.player.x.toFixed(1)),
        y: Number(state.player.y.toFixed(1)),
        vx: Number(state.player.vx.toFixed(1)),
        vy: Number(state.player.vy.toFixed(1)),
        invulnS: Number(state.player.invulnS.toFixed(2)),
      },
      camera: {
        x: Number(state.camera.x.toFixed(1)),
        y: Number(state.camera.y.toFixed(1)),
        view: { w: BASE_W, h: BASE_H },
        note: "World origin is top-left; world y increases downward.",
      },
      counts: {
        chunksGenerated: state.chunks.size,
        loot: state.loot.length,
        enemies: state.enemies.length,
        projectiles: state.projectiles.length,
        particles: state.particles.length,
      },
      visible: {
        loot: visibleLoot,
        enemies: visibleEnemies,
        projectiles: visibleProjectiles,
      },
      visual: {
        playerAnimState: state.player.animState,
        playerAnimFrame: state.player.animFrame,
        grainTick: state.visual.grainTick,
      },
    });
  };

  let lastTs = performance.now();
  let accumulator = 0;

  function tick(ts) {
    const realDt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (!state.manualStepMode) {
      accumulator += realDt;
      while (accumulator >= DT) {
        update(DT);
        accumulator -= DT;
      }
    }

    render();
    window.requestAnimationFrame(tick);
  }

  function buildSpriteAtlas() {
    return {
      player: {
        idle: buildPlayerFrames("idle", 2),
        swim: buildPlayerFrames("swim", 6),
        hurt: buildPlayerFrames("hurt", 2),
        spear: buildPlayerFrames("spear", 2),
      },
      loot: {
        fish: buildFishFrames(false),
        rareFish: buildFishFrames(true),
        gem: buildGemFrames(),
      },
      enemies: {
        jelly: buildJellyFrames(),
        barracuda: buildBarracudaFrames(),
        sharkSwim: buildSharkFrames(false),
        sharkCharge: buildSharkFrames(true),
      },
      decor: {
        weed: buildWeedFrames(),
        coral: buildCoralFrames(),
        rock: buildRockFrames(),
      },
      projectile: {
        spear: buildSpearFrames(),
      },
      effects: {
        bubble: buildBubbleFrames(),
        spark: buildSparkFrames(),
        hit: buildHitFrames(),
      },
      boat: buildBoatFrames(),
    };
  }

  function makeSpriteFrame() {
    const c = document.createElement("canvas");
    c.width = SPRITE_SIZE;
    c.height = SPRITE_SIZE;
    const g = c.getContext("2d", { alpha: true });
    g.imageSmoothingEnabled = false;
    return { canvas: c, g };
  }

  function createFrames(count, painter) {
    const frames = [];
    for (let i = 0; i < count; i++) {
      const { canvas: c, g } = makeSpriteFrame();
      painter(g, i, count);
      frames.push(c);
    }
    return frames;
  }

  function px(g, x, y, color, size = PIXEL_SCALE) {
    g.fillStyle = color;
    g.fillRect(Math.round(x * PIXEL_SCALE), Math.round(y * PIXEL_SCALE), size, size);
  }

  function rect(g, x, y, w, h, color) {
    g.fillStyle = color;
    g.fillRect(Math.round(x * PIXEL_SCALE), Math.round(y * PIXEL_SCALE), Math.round(w * PIXEL_SCALE), Math.round(h * PIXEL_SCALE));
  }

  function buildPlayerFrames(mode, count) {
    return createFrames(count, (g, frame) => {
      const finOffset = mode === "swim" ? (frame % 3) - 1 : mode === "spear" ? 1 : 0;
      const torso = mode === "hurt" ? PALETTE.red : PALETTE.cyan2;

      rect(g, 7, 6, 11, 11, PALETTE.ink);
      rect(g, 8, 7, 9, 9, PALETTE.white);
      rect(g, 9, 8, 7, 7, PALETTE.cyan0);
      rect(g, 11, 10, 3, 3, PALETTE.navyDark);
      px(g, 12, 11, PALETTE.white);

      rect(g, 9, 17, 7, 8, PALETTE.inkSoft);
      rect(g, 10, 18, 5, 6, torso);
      rect(g, 8, 19, 1, 4, PALETTE.mint);
      rect(g, 16, 19, 1, 4, PALETTE.mint);
      rect(g, 6, 18, 2, 7, PALETTE.steelDark);
      rect(g, 7, 19, 1, 5, PALETTE.steel);
      rect(g, 11, 18, 3, 1, PALETTE.white);

      rect(g, 9 + finOffset, 25, 3, 2, PALETTE.amber);
      rect(g, 13 - finOffset, 25, 3, 2, PALETTE.amber);
      rect(g, 9 + finOffset, 26, 3, 1, PALETTE.amberDark);
      rect(g, 13 - finOffset, 26, 3, 1, PALETTE.amberDark);

      if (mode === "spear") {
        rect(g, 16, 16, 8, 1, PALETTE.white);
        rect(g, 22, 15, 2, 2, PALETTE.amber);
      } else {
        rect(g, 15, 19, 2, 1, PALETTE.cyan1);
      }

      if (mode === "hurt") {
        rect(g, 11, 5, 3, 1, PALETTE.red);
      }
    });
  }

  function buildFishFrames(rare) {
    return createFrames(2, (g, frame) => {
      const body = rare ? PALETTE.amber : PALETTE.cyan1;
      const bodyDark = rare ? PALETTE.amberDark : PALETTE.cyan3;
      const tailFlip = frame % 2 === 0 ? 0 : 1;

      rect(g, 6, 12, 12, 8, PALETTE.ink);
      rect(g, 7, 13, 10, 6, body);
      rect(g, 8, 14, 8, 4, bodyDark);
      rect(g, 16, 15, 2, 2, PALETTE.white);
      px(g, 16, 16, PALETTE.ink);

      rect(g, 5 - tailFlip, 13, 2, 6, PALETTE.ink);
      rect(g, 4 - tailFlip, 14, 2, 4, body);
      rect(g, 2 - tailFlip, 15, 2, 2, body);
      rect(g, 10, 12, 2, 1, rare ? PALETTE.glow : PALETTE.cyan0);
    });
  }

  function buildGemFrames() {
    return createFrames(4, (g, frame) => {
      const glow = frame % 2 === 0 ? PALETTE.mint : PALETTE.cyan0;
      rect(g, 12, 9, 4, 2, glow);
      rect(g, 10, 11, 8, 3, PALETTE.green);
      rect(g, 9, 14, 10, 4, PALETTE.greenDark);
      rect(g, 10, 18, 8, 3, PALETTE.green);
      rect(g, 12, 21, 4, 2, PALETTE.mint);
      px(g, 11 + (frame % 3), 12, PALETTE.white);
    });
  }

  function buildJellyFrames() {
    return createFrames(4, (g, frame) => {
      const wobble = frame % 2;
      rect(g, 8, 8 + wobble, 10, 7, PALETTE.ink);
      rect(g, 9, 9 + wobble, 8, 6, PALETTE.purple);
      rect(g, 10, 10 + wobble, 6, 4, PALETTE.pink);
      rect(g, 11, 13 + wobble, 1, 6, PALETTE.purple);
      rect(g, 13, 13 + wobble, 1, 7, PALETTE.purple);
      rect(g, 15, 13 + wobble, 1, 6, PALETTE.purple);
      px(g, 11, 11 + wobble, PALETTE.white);
      px(g, 14, 11 + wobble, PALETTE.white);
    });
  }

  function buildBarracudaFrames() {
    return createFrames(4, (g, frame) => {
      const n = frame % 2;
      rect(g, 5, 12, 15, 7, PALETTE.ink);
      rect(g, 6, 13, 13, 5, PALETTE.sand);
      rect(g, 7, 14, 11, 3, PALETTE.amber);
      rect(g, 18, 14, 3, 2, PALETTE.white);
      px(g, 19, 15, PALETTE.ink);
      rect(g, 4 - n, 13, 2, 5, PALETTE.sand);
      rect(g, 2 - n, 15, 2, 1, PALETTE.sand);
      rect(g, 11, 12, 3, 1, PALETTE.amberDark);
      rect(g, 11, 18, 3, 1, PALETTE.amberDark);
    });
  }

  function buildSharkFrames(charge) {
    return createFrames(charge ? 2 : 4, (g, frame) => {
      const jaw = charge ? frame % 2 : 0;
      rect(g, 3, 10, 20, 10, PALETTE.ink);
      rect(g, 4, 11, 18, 8, PALETTE.steel);
      rect(g, 5, 12, 16, 6, PALETTE.steelDark);
      rect(g, 11, 8, 4, 3, PALETTE.steel);
      rect(g, 4, 14 + jaw, 4, 2, PALETTE.white);
      rect(g, 19, 14 + jaw, 3, 2, PALETTE.white);
      rect(g, 20, 13, 2, 2, charge ? PALETTE.red : PALETTE.white);
      px(g, 20, 14, PALETTE.ink);
      rect(g, 2, 13, 2, 3, PALETTE.steel);
      rect(g, 1, 14, 1, 1, PALETTE.steel);
      rect(g, 8, 19, 4, 1, PALETTE.steelDark);
    });
  }

  function buildWeedFrames() {
    return createFrames(2, (g, frame) => {
      const dx = frame % 2;
      rect(g, 14 + dx, 8, 2, 15, PALETTE.green);
      rect(g, 12 + dx, 12, 2, 10, PALETTE.greenDark);
      rect(g, 16 + dx, 14, 2, 8, PALETTE.mint);
    });
  }

  function buildCoralFrames() {
    return createFrames(2, (g, frame) => {
      const n = frame % 2;
      rect(g, 13, 16, 6, 7, PALETTE.orange);
      rect(g, 10 - n, 12, 3, 10, PALETTE.pink);
      rect(g, 19 + n, 11, 3, 11, PALETTE.pink);
      rect(g, 14, 9, 3, 13, PALETTE.orange);
      px(g, 15, 11, PALETTE.glow);
    });
  }

  function buildRockFrames() {
    return createFrames(2, (g, frame) => {
      rect(g, 8, 14, 14, 8, PALETTE.steelDark);
      rect(g, 10, 15, 10, 6, PALETTE.steel);
      px(g, 12 + frame, 17, PALETTE.white);
    });
  }

  function buildSpearFrames() {
    return createFrames(2, (g, frame) => {
      rect(g, 4, 15, 18, 1, PALETTE.white);
      rect(g, 20, 14, 3, 3, PALETTE.amber);
      if (frame % 2) rect(g, 7, 14, 1, 3, PALETTE.cyan0);
    });
  }

  function buildBubbleFrames() {
    return createFrames(2, (g, frame) => {
      const c = frame % 2 ? PALETTE.cyan1 : PALETTE.white;
      rect(g, 12, 12, 4, 4, c);
      rect(g, 11, 13, 1, 2, c);
      rect(g, 16, 13, 1, 2, c);
      rect(g, 13, 11, 2, 1, c);
      rect(g, 13, 16, 2, 1, c);
    });
  }

  function buildSparkFrames() {
    return createFrames(3, (g, frame) => {
      const len = 1 + frame;
      rect(g, 16 - len, 16, len * 2, 1, PALETTE.glow);
      rect(g, 16, 16 - len, 1, len * 2, PALETTE.glow);
    });
  }

  function buildHitFrames() {
    return createFrames(3, (g, frame) => {
      const len = 1 + frame;
      rect(g, 16 - len, 16, len * 2, 1, PALETTE.red);
      rect(g, 16, 16 - len, 1, len * 2, PALETTE.red);
      px(g, 16, 16, PALETTE.white);
    });
  }

  function buildBoatFrames() {
    return createFrames(3, (g, frame) => {
      rect(g, 5, 16, 22, 6, PALETTE.boatWood);
      rect(g, 7, 13, 18, 3, PALETTE.boatDark);
      rect(g, 13, 4, 1, 12, PALETTE.steelDark);
      rect(g, 14, 5, 9, 7, PALETTE.white);
      rect(g, 14, 5, 5, 3, PALETTE.cyan0);
      rect(g, 12, 19, 8, 2, PALETTE.boatDark);
      const blink = frame % 2 === 0;
      rect(g, 15, 21, 2, 2, blink ? PALETTE.glow : PALETTE.amber);
    });
  }

  resize();
  const initialSeed = parseSeedFromURL() ?? freshSeed();
  resetRun(initialSeed);
  setMode("menu");
  emitBridgeReady();
  window.requestAnimationFrame(tick);
})();
