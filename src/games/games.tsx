import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type CSSProperties } from "react";
import { startLyktdalenMultiplayer, type MpHandle } from "../lib/lyktdalenMultiplayer";
import { startSkordegardenMultiplayer, type SgMpHandle } from "../lib/skordegardenMultiplayer";

/* ---- Spelportal: sparade rekord (speglas till kontot av cloudSave) ---- */
function loadNumKey(k: string) { try { const v = Number(window.localStorage.getItem(k) || "0"); return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0; } catch { return 0; } }
function saveNumKey(k: string, v: number) { try { if (v > loadNumKey(k)) window.localStorage.setItem(k, String(Math.floor(v))); } catch { /* ignore */ } }
const ffLoadBest = () => loadNumKey("fjaderflykt-rekord-v1");
const ffSaveBest = (v: number) => saveNumKey("fjaderflykt-rekord-v1", v);
const rsLoadBest = () => loadNumKey("ravstigen-rekord-v1");
const rsSaveBest = (v: number) => saveNumKey("ravstigen-rekord-v1", v);


type FPhase = "ready" | "playing" | "over";

type Pipe = { x: number; gapY: number; gap: number; passed: boolean };

type FGame = {
  phase: FPhase;
  w: number;
  h: number;
  birdX: number;
  birdY: number;
  vy: number;
  rot: number;
  score: number;
  level: number;
  best: number;
  pipes: Pipe[];
  spawnIn: number;
  elapsed: number;
  levelUp: number;
  wing: number;
};

const PIPES_PER_LEVEL = 5;

function birdR(g: FGame) {
  return Math.max(14, g.w * 0.055);
}
function pipeW(g: FGame) {
  return Math.max(46, g.w * 0.16);
}
function speed(g: FGame) {
  return g.w * (0.42 + 0.05 * Math.min(g.level - 1, 8));
}
function gapSize(g: FGame) {
  return g.h * Math.max(0.24, 0.31 - 0.01 * (g.level - 1));
}

function fresh(w: number, h: number, best: number): FGame {
  return {
    phase: "ready",
    w,
    h,
    birdX: w * 0.3,
    birdY: h * 0.42,
    vy: 0,
    rot: 0,
    score: 0,
    level: 1,
    best,
    pipes: [],
    spawnIn: w * 0.55,
    elapsed: 0,
    levelUp: 0,
    wing: 0,
  };
}

function spawn(g: FGame) {
  const gap = gapSize(g);
  const margin = g.h * 0.12;
  const gapY = margin + gap / 2 + Math.random() * Math.max(1, g.h - 2 * margin - gap);
  g.pipes.push({ x: g.w + 8, gapY, gap, passed: false });
}

function hits(g: FGame) {
  const r = birdR(g) * 0.78;
  if (g.birdY + r >= g.h) return true;
  const pw = pipeW(g);
  const hit = (x0: number, y0: number, x1: number, y1: number) => {
    const cx = Math.max(x0, Math.min(g.birdX, x1));
    const cy = Math.max(y0, Math.min(g.birdY, y1));
    return (g.birdX - cx) ** 2 + (g.birdY - cy) ** 2 < r * r;
  };
  for (const p of g.pipes) {
    const top = p.gapY - p.gap / 2;
    const bot = p.gapY + p.gap / 2;
    if (hit(p.x, -2000, p.x + pw, top) || hit(p.x, bot, p.x + pw, g.h)) return true;
  }
  return false;
}

function flap(g: FGame) {
  if (g.phase === "over") return;
  if (g.phase === "ready") g.phase = "playing";
  g.vy = -g.h * 0.62;
  g.wing = 1;
}

function step(g: FGame, dtIn: number) {
  const dt = Math.min(dtIn, 1 / 30);
  g.elapsed += dt;
  g.wing = Math.max(0, g.wing - dt * 4);
  if (g.levelUp > 0) g.levelUp = Math.max(0, g.levelUp - dt);
  const ground = g.h;
  if (g.phase === "ready") {
    g.birdY = g.h * 0.42 + Math.sin(g.elapsed * 4) * g.h * 0.012;
    g.rot = 0;
    return;
  }
  if (g.phase === "over") {
    if (g.birdY + birdR(g) < ground) {
      g.vy += g.h * 2.1 * dt;
      g.birdY = Math.min(ground - birdR(g), g.birdY + g.vy * dt);
      g.rot = 1.4;
    }
    return;
  }
  g.vy += g.h * 2.1 * dt;
  g.birdY += g.vy * dt;
  if (g.birdY - birdR(g) < 0) {
    g.birdY = birdR(g);
    g.vy = 0;
  }
  g.rot = Math.max(-0.45, Math.min(1.4, g.vy / (g.h * 0.9)));
  const dx = speed(g) * dt;
  const pw = pipeW(g);
  for (const p of g.pipes) {
    p.x -= dx;
    if (!p.passed && p.x + pw < g.birdX) {
      p.passed = true;
      g.score += 1;
      const lv = 1 + Math.floor(g.score / PIPES_PER_LEVEL);
      if (lv > g.level) {
        g.level = lv;
        g.levelUp = 1.5;
      }
    }
  }
  g.pipes = g.pipes.filter((p) => p.x + pw > -8);
  g.spawnIn -= dx;
  if (g.spawnIn <= 0) {
    spawn(g);
    g.spawnIn = g.w * 0.62;
  }
  if (hits(g)) {
    g.phase = "over";
    g.vy = Math.max(g.vy, 0);
    if (g.score > g.best) g.best = g.score;
  }
}

function pipeBody(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  if (h <= 0) return;
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, "#1f7a32");
  grad.addColorStop(0.28, "#5dce62");
  grad.addColorStop(0.55, "#2f9a3e");
  grad.addColorStop(1, "#145c24");
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.fillRect(x + w * 0.18, y, w * 0.08, h);
}

function pipeLip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const lipW = w * 1.18;
  const lipX = x - (lipW - w) / 2;
  const grad = ctx.createLinearGradient(lipX, 0, lipX + lipW, 0);
  grad.addColorStop(0, "#176328");
  grad.addColorStop(0.3, "#6fe074");
  grad.addColorStop(0.62, "#2f9a3e");
  grad.addColorStop(1, "#0f4a1c");
  ctx.fillStyle = grad;
  roundRect(ctx, lipX, y, lipW, h, 6);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(lipX, y + h - 4, lipW, 4);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawBird(ctx: CanvasRenderingContext2D, g: FGame) {
  const r = birdR(g);
  ctx.save();
  ctx.translate(g.birdX, g.birdY);
  ctx.rotate(g.rot);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(4, r * 1.15, r * 0.9, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  const body = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.15, 0, 0, r * 1.15);
  body.addColorStop(0, "#ffe27a");
  body.addColorStop(0.55, "#f5b423");
  body.addColorStop(1, "#d4840d");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.15, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f08a1a";
  ctx.beginPath();
  ctx.moveTo(-r * 0.9, 0);
  ctx.lineTo(-r * 1.55, -r * 0.35);
  ctx.lineTo(-r * 1.45, r * 0.4);
  ctx.closePath();
  ctx.fill();
  const wingY = Math.sin(g.elapsed * 18) * r * 0.15 - g.wing * r * 0.45;
  ctx.fillStyle = "#e89412";
  ctx.beginPath();
  ctx.ellipse(-r * 0.15, wingY + r * 0.15, r * 0.62, r * 0.38, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(r * 0.42, -r * 0.28, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1b1b1b";
  ctx.beginPath();
  ctx.arc(r * 0.52, -r * 0.26, r * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f26a1b";
  ctx.beginPath();
  ctx.moveTo(r * 0.95, -r * 0.05);
  ctx.lineTo(r * 1.55, r * 0.12);
  ctx.lineTo(r * 0.9, r * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, g: FGame) {
  const { w, h } = g;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#6ec4f5");
  sky.addColorStop(0.62, "#b9e4fb");
  sky.addColorStop(1, "#e7f6c8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(255,255,255,0.85)";
  const drift = (g.elapsed * 12) % (w + 160);
  for (let i = 0; i < 3; i++) {
    const cx = ((i * w) / 2.2 - drift + w + 160) % (w + 160) - 80;
    const cy = h * (0.12 + i * 0.08);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 46, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 28, cy + 4, 32, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "#8fca6a";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.78);
  ctx.quadraticCurveTo(w * 0.25, h * 0.62, w * 0.5, h * 0.76);
  ctx.quadraticCurveTo(w * 0.75, h * 0.9, w, h * 0.7);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fill();
  ctx.fillStyle = "#6fb34e";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.86);
  ctx.quadraticCurveTo(w * 0.35, h * 0.74, w * 0.7, h * 0.86);
  ctx.quadraticCurveTo(w * 0.88, h * 0.92, w, h * 0.84);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fill();

  const pw = pipeW(g);
  for (const p of g.pipes) {
    const top = p.gapY - p.gap / 2;
    const bot = p.gapY + p.gap / 2;
    ctx.fillStyle = "rgba(20,60,20,0.18)";
    ctx.beginPath();
    ctx.ellipse(p.x + pw * 0.7, h - 6, pw * 0.7, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    pipeBody(ctx, p.x, 0, pw, top - 16);
    pipeLip(ctx, p.x, top - 18, pw, 18);
    pipeLip(ctx, p.x, bot, pw, 18);
    pipeBody(ctx, p.x, bot + 18, pw, h - (bot + 18));
  }

  const groundH = Math.max(18, h * 0.035);
  ctx.fillStyle = "#c8a15a";
  ctx.fillRect(0, h - groundH, w, groundH);
  ctx.fillStyle = "#7dba45";
  ctx.fillRect(0, h - groundH, w, 8);

  drawBird(ctx, g);

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(20,50,80,0.35)";
  ctx.lineWidth = 4;
  ctx.font = "700 " + Math.round(Math.max(36, w * 0.12)) + "px sans-serif";
  if (g.phase !== "ready") {
    ctx.strokeText(String(g.score), w / 2, h * 0.12);
    ctx.fillText(String(g.score), w / 2, h * 0.12);
  }
  ctx.font = "600 " + Math.round(Math.max(14, w * 0.045)) + "px sans-serif";
  if (g.phase === "playing") {
    ctx.fillStyle = "rgba(20,60,40,0.75)";
    ctx.fillText("Nivå " + g.level, w / 2, h * 0.17);
  }
  if (g.levelUp > 0 && g.phase === "playing") {
    ctx.fillStyle = "#fff7d6";
    ctx.font = "700 " + Math.round(Math.max(22, w * 0.07)) + "px sans-serif";
    ctx.fillText("Nivå " + g.level + "!", w / 2, h * 0.28);
  }
}

function Fjaderflykt() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<FGame | null>(null);
  const bestRef = useRef(ffLoadBest());
  const [ui, setUi] = useState({ phase: "ready" as FPhase, score: 0, level: 1, best: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    let shown = "";

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(280, Math.round(rect.width));
      const h = Math.max(420, Math.round(rect.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!gameRef.current) gameRef.current = fresh(w, h, bestRef.current);
      else {
        const g = gameRef.current;
        g.w = w;
        g.h = h;
        g.birdX = w * 0.3;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const loop = (now: number) => {
      const g = gameRef.current;
      if (g) {
        step(g, (now - last) / 1000);
        last = now;
        draw(ctx, g);
        if (g.best !== bestRef.current) { bestRef.current = g.best; ffSaveBest(g.best); }
        const key = g.phase + ":" + g.score + ":" + g.level + ":" + g.best;
        if (key !== shown) {
          shown = key;
          setUi({ phase: g.phase, score: g.score, level: g.level, best: g.best });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp") {
        e.preventDefault();
        const g = gameRef.current;
        if (!g) return;
        if (g.phase === "over") {
          gameRef.current = fresh(g.w, g.h, g.best);
          return;
        }
        flap(g);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const tap = () => {
    const g = gameRef.current;
    if (!g || g.phase === "over") return;
    flap(g);
  };

  const restart = () => {
    const g = gameRef.current;
    if (!g) return;
    gameRef.current = fresh(g.w, g.h, g.best);
    setUi({ phase: "ready", score: 0, level: 1, best: g.best });
  };

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100vh",
        minHeight: 520,
        overflow: "hidden",
        background: "#8fd0f6",
        touchAction: "none",
        userSelect: "none",
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          e.preventDefault();
          tap();
        }}
        style={{ width: "100%", height: "100%", display: "block", touchAction: "none" }}
      />
      {ui.phase === "ready" ? (
        <div
          style={{
            position: "absolute",
            left: "8%",
            right: "8%",
            top: "58%",
            background: "rgba(255,255,255,0.92)",
            borderRadius: 18,
            padding: "18px 16px",
            textAlign: "center",
            color: "#1d3b2a",
            pointerEvents: "none",
            fontFamily: "sans-serif",
          }}
        >
          <div style={{ fontSize: 28, fontWeight: 800, marginBottom: 6 }}>Fjäderflykt</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Tryck för att flaxa</div>
          <div style={{ fontSize: 14, marginTop: 6 }}>Varje pelare ger 1 poäng. Var 5:e poäng höjs nivån.</div>
          {ui.best > 0 && <div style={{ fontSize: 15, fontWeight: 800, marginTop: 8 }}>Ditt rekord: {ui.best}</div>}
        </div>
      ) : null}
      {ui.phase === "over" ? (
        <div
          style={{
            position: "absolute",
            left: "8%",
            right: "8%",
            top: "32%",
            background: "rgba(255,255,255,0.95)",
            borderRadius: 18,
            padding: "20px 16px",
            textAlign: "center",
            color: "#1d3b2a",
            fontFamily: "sans-serif",
          }}
        >
          <div style={{ fontSize: 32, fontWeight: 800, color: "#e25b12" }}>Krasch!</div>
          <div style={{ marginTop: 10, fontSize: 16 }}>
            Poäng {ui.score} · Nivå {ui.level} · Rekord {ui.best}
          </div>
          <button
            type="button"
            onClick={restart}
            style={{
              marginTop: 16,
              border: "none",
              borderRadius: 14,
              background: "#f08a1a",
              color: "#fff",
              fontSize: 18,
              fontWeight: 700,
              padding: "12px 22px",
            }}
          >
            Spela igen
          </button>
        </div>
      ) : null}
    </div>
  );
}


type Phase = "start" | "play" | "clear" | "over" | "won";
type Coin = { x: number; y: number; got: boolean; t: number };
type Enemy = { x: number; y: number; vx: number; vy: number; alive: boolean; squish: number; w: number; h: number; hitWall?: boolean; grounded?: boolean; ph: number; kind: EnemyKind; t: number; bx: number; by: number; hp: number; frozen: number; spd: number; dir: number; hop: number };
type Body = { x: number; y: number; w: number; h: number; vx: number; vy: number; grounded?: boolean; hitWall?: boolean };
type Input = { left: boolean; right: boolean; jumpHeld: boolean; jumpBuf: number; shootBuf: number };
type BtnKey = "left" | "right" | "jump" | "shoot";
type Box = { c: number; r: number; kind: "coin" | "power" | "fx"; used: boolean; bump: number; fx: number };
type Part = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; grav: number; kind: number };
type Pop = { x: number; y: number; t: number; power: boolean };
type Ring = { x: number; y: number; t: number };
type TimeOfDay = 0 | 1 | 2;
type Theme = {
  name: string;
  tod: TimeOfDay;
  sky: [string, string, string];
  night: boolean;
  far: [string, string];
  mid: [string, string];
  near: [string, string];
  tree: string;
  trees: "round" | "birch" | "pine" | "bare" | "palm";
  fx: "none" | "aurora" | "snow" | "leaves" | "fog" | "sea" | "embers";
  haze: string;
  grass: [string, string, string];
  soil: [string, string, string];
  wood: [string, string, string];
};
type EnemyKind = "beetle" | "frog" | "hedgehog" | "bat" | "wasp";
type Spawn = { kind: EnemyKind; c: number; top: number };
type LevelDef = { name: string; theme: number; map: string[]; spawns: Spawn[]; speed: number; newKind: EnemyKind | null };
type Game = {
  phase: Phase;
  level: number;
  viewW: number;
  viewH: number;
  dpr: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  pw: number;
  ph: number;
  onGround: boolean;
  face: number;
  coyote: number;
  score: number;
  coinCount: number;
  lives: number;
  cam: number;
  inv: number;
  time: number;
  walk: number;
  msg: string;
  msgT: number;
  cpX: number;
  best: number;
  coins: Coin[];
  enemies: Enemy[];
  boxes: Box[];
  parts: Part[];
  pops: Pop[];
  rings: Ring[];
  power: number;
  squash: number;
  airPrev: boolean;
  dustT: number;
  levelScore: number;
  levelCoins: number;
  banner: number;
  shots: Shot[];
  cool: number;
  fx: number;
  fxT: number;
  airJumps: number;
  unlocked: number;
};
type Api = { begin: () => void; restart: () => void; next: () => void; select: (lv: number) => void; press: (k: BtnKey, down: boolean) => void };
type Shot = { x: number; y: number; vx: number; vy: number; kind: number; life: number; t: number; hit: Enemy[]; dead: boolean };
const FX_NAMES = ["Kotte", "Eld", "Is", "Blixt", "Stjärnskott", "Vingar"];
const FX_COLORS = ["#8a5a2b", "#e8551a", "#3aa7e0", "#e8c21a", "#b04ad8", "#e8e2d0"];
const FX_INFO = ["", "Eldklot som studsar längs marken!", "Isskott som fryser fiender!", "Blixten går igenom flera fiender!", "Tre stjärnor åt gången!", "Vingar! Tryck HOPPA i luften för att flaxa (max 3 flax per hopp)."];
function loadUnlocked() {
  try {
    const v = Number(window.localStorage.getItem("ravstigen-upplast-v2") || "0");
    return Number.isFinite(v) ? Math.max(0, Math.min(99, Math.floor(v))) : 0;
  } catch {
    return 0;
  }
}
function saveUnlocked(v: number) {
  try {
    window.localStorage.setItem("ravstigen-upplast-v2", String(Math.max(0, Math.min(99, v))));
  } catch {
    /* ignore */
  }
}
type Ui = { phase: Phase; score: number; coins: number; lives: number; best: number; level: number; power: number; levelName: string; fx: number; fxT: number; unlocked: number };

const TOD_NAMES = ["dag", "kväll", "natt"];

const THEMES: Theme[] = [
  {
    name: "Ängen", tod: 0, trees: "round", fx: "none",
    sky: ["#3f86cf", "#8fc3ea", "#e3f0f4"], night: false,
    far: ["#a9c3d6", "#8fb0c6"], mid: ["#7fae86", "#5f9468"], near: ["#5d9a52", "#3f7a3c"], tree: "#3d6e3f",
    haze: "rgba(226,240,244,", grass: ["#7cc24e", "#4f9a36", "#2f6e28"], soil: ["#8a5a34", "#6b4226", "#4a2c19"], wood: ["#b9864f", "#8d5f33", "#5e3c1f"],
  },
  {
    name: "Björkskogen", tod: 0, trees: "birch", fx: "none",
    sky: ["#5a9bd4", "#a9d2e6", "#eef3df"], night: false,
    far: ["#a3bfae", "#8aab99"], mid: ["#6f9d63", "#527f4a"], near: ["#4c8442", "#35652f"], tree: "#2f5a33",
    haze: "rgba(236,242,224,", grass: ["#86b84a", "#568f34", "#345f26"], soil: ["#7d5433", "#5e3d24", "#3f2817"], wood: ["#b08a55", "#86643a", "#57401f"],
  },
  {
    name: "Skymningen", tod: 1, trees: "pine", fx: "none",
    sky: ["#3b3a78", "#c9686a", "#f6c27a"], night: false,
    far: ["#9c7a9a", "#7d5f82"], mid: ["#6d5a6e", "#514457"], near: ["#3f4a3c", "#2c352b"], tree: "#2a2a33",
    haze: "rgba(246,190,140,", grass: ["#8a9a45", "#5c7232", "#3a4d24"], soil: ["#7a4f33", "#5a3722", "#3b2316"], wood: ["#a87848", "#7d5530", "#52361d"],
  },
  {
    name: "Månstigen", tod: 2, trees: "pine", fx: "none",
    sky: ["#070d24", "#142348", "#2c4368"], night: true,
    far: ["#2b3d5e", "#22324f"], mid: ["#1f3246", "#182838"], near: ["#162a2c", "#0f1e21"], tree: "#0c181c",
    haze: "rgba(120,150,190,", grass: ["#4f7d4a", "#345c38", "#223f28"], soil: ["#5a4133", "#433025", "#2b1e17"], wood: ["#7d6448", "#5b4732", "#3a2c1f"],
  },
  {
    name: "Tallmon", tod: 0, trees: "pine", fx: "none",
    sky: ["#2f7fc4", "#86bde3", "#dcecef"], night: false,
    far: ["#8fa9bf", "#7893aa"], mid: ["#4f7a5a", "#3d6347"], near: ["#3b5f3a", "#2a4a2b"], tree: "#1f3d26",
    haze: "rgba(214,232,238,", grass: ["#9db04e", "#6c8a34", "#465f25"], soil: ["#9a6a40", "#7a502e", "#52341d"], wood: ["#c0905a", "#93683b", "#634322"],
  },
  {
    name: "Höstlunden", tod: 1, trees: "round", fx: "leaves",
    sky: ["#4a4f8c", "#e08a5c", "#f8d390"], night: false,
    far: ["#b48a7a", "#9a7068"], mid: ["#b0623a", "#8c4a2c"], near: ["#7d4a2a", "#5e361f"], tree: "#a8451f",
    haze: "rgba(250,200,150,", grass: ["#c99a3e", "#a0702a", "#6e4a1c"], soil: ["#7a4a2c", "#5c3620", "#3c2214"], wood: ["#b07a44", "#85582e", "#583a1c"],
  },
  {
    name: "Strandklipporna", tod: 0, trees: "palm", fx: "sea",
    sky: ["#2a8fd8", "#8fd0f0", "#f2f6e8"], night: false,
    far: ["#9fc4d8", "#86b0c8"], mid: ["#c7b48a", "#a8956c"], near: ["#8aa86a", "#6a8a50"], tree: "#4e7a3c",
    haze: "rgba(235,245,245,", grass: ["#a8c86a", "#7ea04a", "#58763a"], soil: ["#d8b880", "#b89460", "#8a6c42"], wood: ["#c9a36a", "#9c7a48", "#6a502c"],
  },
  {
    name: "Dimmyren", tod: 1, trees: "bare", fx: "fog",
    sky: ["#3c4466", "#8a7a96", "#d8b8a8"], night: false,
    far: ["#7a7890", "#666478"], mid: ["#5a6458", "#465046"], near: ["#3a4a3a", "#2a382c"], tree: "#2a302c",
    haze: "rgba(210,200,210,", grass: ["#7a8a52", "#56663a", "#3a4628"], soil: ["#5c4a3a", "#45372b", "#2e241c"], wood: ["#8a7458", "#66543e", "#443826"],
  },
  {
    name: "Norrskensheden", tod: 2, trees: "pine", fx: "aurora",
    sky: ["#040a1c", "#0e2240", "#1a3a52"], night: true,
    far: ["#25384f", "#1c2c40"], mid: ["#18303a", "#12242c"], near: ["#10242a", "#0a181c"], tree: "#08141a",
    haze: "rgba(110,180,170,", grass: ["#4a7a62", "#30584a", "#1e3a30"], soil: ["#4e3e34", "#3a2e26", "#261e18"], wood: ["#74624a", "#564834", "#382e22"],
  },
  {
    name: "Fjällsluttningen", tod: 0, trees: "pine", fx: "snow",
    sky: ["#3a78c0", "#9ac6e8", "#eef4f8"], night: false,
    far: ["#e8eef4", "#b8c6d6"], mid: ["#8aa0b4", "#6e8498"], near: ["#5a7a6a", "#425e50"], tree: "#2c4a3c",
    haze: "rgba(240,246,250,", grass: ["#f4f8fc", "#d4e0ea", "#a8b8c8"], soil: ["#7a6a5e", "#5c4e44", "#3e342c"], wood: ["#a89070", "#806a50", "#564634"],
  },
  {
    name: "Solnedgångsklippan", tod: 1, trees: "round", fx: "embers",
    sky: ["#5a2a6a", "#e2584a", "#ffc46a"], night: false,
    far: ["#a0587a", "#7e4462"], mid: ["#7a3e4a", "#5e2e38"], near: ["#4a2e30", "#341e22"], tree: "#2e1a20",
    haze: "rgba(255,170,120,", grass: ["#a88a3e", "#7e6630", "#544420"], soil: ["#8a4e36", "#6a3a28", "#46261a"], wood: ["#b87a4a", "#8a5832", "#5c3a20"],
  },
  {
    name: "Vinternatten", tod: 2, trees: "pine", fx: "snow",
    sky: ["#0a1028", "#1c2c52", "#3a5078"], night: true,
    far: ["#4a5a78", "#3a4866"], mid: ["#2e3e58", "#243248"], near: ["#1e3040", "#162430"], tree: "#0e1c26",
    haze: "rgba(160,180,220,", grass: ["#dfe8f4", "#b4c4d8", "#8094ae"], soil: ["#4a4250", "#38323e", "#26222c"], wood: ["#7a6c62", "#5a4e48", "#3c3430"],
  },
];

const ENEMY_START: Record<EnemyKind, number> = { beetle: 0, frog: 4, hedgehog: 10, bat: 18, wasp: 30 };
const ENEMY_NAMES: Record<EnemyKind, string> = { beetle: "skalbaggar", frog: "grodor", hedgehog: "igelkottar", bat: "fladdermöss", wasp: "getingar" };
const ENEMY_INFO: Record<EnemyKind, string> = {
  beetle: "Skalbaggar kan du hoppa på.",
  frog: "Nya fiender: grodor! De hoppar, men du kan hoppa på dem.",
  hedgehog: "Nya fiender: igelkottar! Hoppa inte på taggarna, hoppa över dem.",
  bat: "Nya fiender: fladdermöss! De flyger fram och tillbaka.",
  wasp: "Nya fiender: getingar! De flyger upp och ner, vänta tills de är uppe.",
};

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeLevel(i: number): LevelDef {
  const R = mulberry(i * 7919 + 1234567);
  const ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
  const d = i / 99;
  const ROWS = 14;
  const COLS = 104 + Math.round(i * 1.35) + ri(0, 12);
  const h: number[] = [];
  for (let c = 0; c < COLS; c++) h.push(12);
  const grid: string[][] = [];
  for (let r = 0; r < ROWS; r++) {
    const row: string[] = [];
    for (let c = 0; c < COLS; c++) row.push(".");
    grid.push(row);
  }
  const PIT = 99;
  const maxGap = i < 6 ? 2 : i < 22 ? 3 : 4;
  const minH = i < 10 ? 11 : i < 30 ? 10 : 9;
  const style = i % 4;
  let c = 8;
  let cur = 12;
  const endAt = COLS - 13;
  const busy: boolean[] = [];
  for (let k = 0; k < COLS; k++) busy.push(false);
  while (c < endAt) {
    const flatMax = Math.max(2, Math.round(7 - d * 4.5));
    const flat = ri(2, flatMax);
    for (let k = 0; k < flat && c < endAt; k++) h[c++] = cur;
    if (c >= endAt) break;
    const roll = R();
    const pPit = 0.3 + d * 0.2 + (style === 1 ? 0.08 : 0);
    const pBridge = i >= 5 ? 0.1 + d * 0.14 + (style === 2 ? 0.08 : 0) : 0;
    const pStep = 0.24 + (style === 3 ? 0.12 : 0);
    if (roll < pPit) {
      let next = cur;
      if (i >= 8 && R() < 0.4) next = Math.max(minH, Math.min(12, cur + ri(-1, 2)));
      const rise = cur - next;
      let lim = maxGap;
      if (rise === 1) lim = Math.min(lim, 3);
      if (rise >= 2) lim = Math.min(lim, 2);
      const w = ri(1, lim);
      if (c + w + 2 >= endAt) break;
      for (let k = 0; k < w; k++) h[c++] = PIT;
      if (w >= 2) grid[Math.min(cur, next) - 3][c - Math.ceil(w / 2)] = "o";
      cur = next;
      h[c++] = cur;
    } else if (roll < pPit + pBridge) {
      const g1 = ri(2, 3);
      const L = i >= 45 ? ri(2, 3) : 3;
      const g2 = ri(2, i >= 30 ? 3 : 2);
      const w = g1 + L + g2;
      if (c + w + 2 >= endAt) break;
      const pr = cur - ri(2, 3);
      for (let k = 0; k < w; k++) {
        h[c + k] = PIT;
        busy[c + k] = true;
      }
      for (let k = 0; k < L; k++) {
        grid[pr][c + g1 + k] = "=";
        if (pr - 1 >= 1) grid[pr - 1][c + g1 + k] = "o";
      }
      c += w;
      h[c++] = cur;
    } else if (roll < pPit + pBridge + pStep) {
      let next = cur + (R() < 0.5 ? -ri(1, 2) : ri(1, 2));
      next = Math.max(minH, Math.min(12, next));
      cur = next;
      h[c++] = cur;
    } else if (i >= 12 && roll < pPit + pBridge + pStep + 0.1 + d * 0.1) {
      const top = Math.max(minH - 1, cur - 2);
      const wdt = ri(1, 2);
      if (c + wdt + 2 >= endAt) break;
      for (let k = 0; k < wdt; k++) {
        h[c] = top;
        busy[c] = true;
        grid[top - 1][c] = "o";
        c++;
      }
    } else {
      const L = ri(3, 4);
      if (c + L + 2 >= endAt) break;
      const pr = cur - 3;
      for (let k = 0; k < L; k++) {
        h[c + k] = cur;
        busy[c + k] = true;
        grid[pr][c + k] = "=";
        if (R() < 0.7) grid[pr - 1][c + k] = "o";
      }
      c += L;
    }
  }
  for (; c < COLS; c++) h[c] = 12;
  for (let k = COLS - 13; k < COLS; k++) h[k] = 12;
  for (let x = 0; x < COLS; x++) if (h[x] !== PIT) for (let r = h[x]; r < ROWS; r++) grid[r][x] = "#";

  const flatAt = (x: number, rad: number) => {
    if (x - rad < 0 || x + rad >= COLS) return false;
    for (let k = -rad; k <= rad; k++) if (h[x + k] === PIT || h[x + k] !== h[x]) return false;
    return true;
  };
  const clearAbove = (x: number, r0: number, r1: number) => {
    for (let r = r0; r <= r1; r++) if (grid[r][x] !== "." && grid[r][x] !== "o") return false;
    return true;
  };
  // boxes over flat ground
  const boxCols: number[] = [];
  for (let x = 11; x < COLS - 14; x++) if (!busy[x] && !busy[x - 1] && !busy[x + 1] && flatAt(x, 1) && clearAbove(x, Math.max(1, h[x] - 5), h[x] - 1)) boxCols.push(x);
  const nPower = i < 30 ? 2 : 1;
  const nCoin = ri(3, 5);
  const used: number[] = [];
  const pick = (from: number, to: number) => {
    const opts = boxCols.filter((x) => x >= from && x <= to && used.every((u) => Math.abs(u - x) > 3));
    if (!opts.length) return -1;
    return opts[Math.floor(R() * opts.length)];
  };
  for (let k = 0; k < nPower; k++) {
    const third = Math.floor(COLS / (nPower + 1));
    const x = pick(11 + k * third, 11 + (k + 1) * third);
    if (x < 0) continue;
    used.push(x);
    grid[h[x] - 3][x] = "P";
  }
  const nFx = i < 3 ? 2 : i < 60 ? 2 : 1;
  for (let k = 0; k < nFx; k++) {
    const x = pick(14, COLS - 16);
    if (x < 0) continue;
    used.push(x);
    grid[h[x] - 3][x] = "E";
  }
  for (let k = 0; k < nCoin; k++) {
    const x = pick(11, COLS - 14);
    if (x < 0) continue;
    used.push(x);
    const rowUp = R() < 0.35 && i >= 15 ? 4 : 3;
    grid[h[x] - rowUp][x] = "B";
    if (R() < 0.5 && x + 1 < COLS && grid[h[x] - rowUp][x + 1] === "." && h[x + 1] === h[x]) grid[h[x] - rowUp][x + 1] = "o";
  }
  // enemies
  const kinds: EnemyKind[] = (["beetle", "frog", "hedgehog", "bat", "wasp"] as EnemyKind[]).filter((k) => i >= ENEMY_START[k]);
  let newKind: EnemyKind | null = null;
  for (const k of kinds) if (ENEMY_START[k] === i && i > 0) newKind = k;
  const spots: number[] = [];
  const fly: number[] = [];
  for (let x = 13; x < COLS - 9; x++) {
    if (flatAt(x, 1)) spots.push(x);
    else if (h[x] === PIT || !flatAt(x, 1)) fly.push(x);
  }
  const want = Math.min(Math.floor(spots.length / 2.6), Math.round(3 + i * 0.22 + COLS * 0.012));
  const spawns: Spawn[] = [];
  const stride = spots.length / Math.max(1, want);
  for (let k = 0; k < want; k++) {
    const idx = Math.min(spots.length - 1, Math.floor(k * stride + R() * stride * 0.6));
    const x = spots[idx];
    if (spawns.some((s) => Math.abs(s.c - x) < 3)) continue;
    let kind: EnemyKind = kinds[Math.floor(R() * kinds.length)];
    if (kinds.length > 1 && R() < 0.3) kind = kinds[kinds.length - 1 - Math.floor(R() * Math.min(2, kinds.length))];
    if (newKind && spawns.filter((s) => s.kind === newKind).length < 2) kind = newKind;
    spawns.push({ kind, c: x, top: h[x] });
  }
  const flyKinds = kinds.filter((k) => k === "bat" || k === "wasp");
  const extraFly = flyKinds.length ? Math.round(d * 7) : 0;
  for (let k = 0; k < extraFly && fly.length; k++) {
    const xf = fly[Math.floor(((k + R()) / extraFly) * fly.length) % fly.length];
    if (spawns.some((s) => Math.abs(s.c - xf) < 4)) continue;
    let top = 12;
    for (let dx = 0; dx < 6; dx++) if (h[xf - dx] !== PIT) { top = h[xf - dx]; break; }
    spawns.push({ kind: flyKinds[Math.floor(R() * flyKinds.length)], c: xf, top });
  }
  const th = i % THEMES.length;
  const round = Math.floor(i / THEMES.length) + 1;
  const map = grid.map((row) => row.join(""));
  return { name: THEMES[th].name + " " + round + " · " + TOD_NAMES[THEMES[th].tod], theme: th, map, spawns, speed: 44 + i * 0.95, newKind };
}

const LEVEL_COUNT = 100;
const LEVELS: LevelDef[] = [];
for (let i = 0; i < LEVEL_COUNT; i++) LEVELS.push(makeLevel(i));

function rnd(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function Ravstigen() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<Api | null>(null);
  const bestRef = useRef(rsLoadBest());
  const ptrs = useRef<Record<BtnKey, Record<number, boolean>>>({ left: {}, right: {}, jump: {}, shoot: {} });
  const [ui, setUi] = useState<Ui>({ phase: "start", score: 0, coins: 0, lives: 3, best: 0, level: 0, power: 0, levelName: LEVELS[0].name, fx: 0, fxT: 0, unlocked: 0 });
  const [held, setHeld] = useState<Record<BtnKey, boolean>>({ left: false, right: false, jump: false, shoot: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const maybeCtx = canvas.getContext("2d");
    if (!maybeCtx) return;
    const ctx: CanvasRenderingContext2D = maybeCtx;
    const input: Input = { left: false, right: false, jumpHeld: false, jumpBuf: 0, shootBuf: 0 };
    let unlocked = loadUnlocked();
    let best = bestRef.current;
    const T = 32;

    let levelIdx = 0;
    let MAP: string[] = LEVELS[0].map.slice();
    let ROWS = MAP.length;
    let COLS = MAP[0].length;
    let goalX = 0;
    let goalRow = 0;
    let coins0: { x: number; y: number }[] = [];
    let enemies0: Spawn[] = [];
    let boxes0: Box[] = [];
    const startPos = { x: 1.5 * T, y: 12 * T - 30 };

    function loadLevel(i: number) {
      levelIdx = i;
      MAP = LEVELS[i].map.slice();
      ROWS = MAP.length;
      COLS = MAP[0].length;
      coins0 = [];
      enemies0 = [];
      boxes0 = [];
      let fxN = 0;
      goalX = (COLS - 3) * T;
      goalRow = 11;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ch = MAP[r][c];
          if (ch === "o") coins0.push({ x: c * T + T / 2, y: r * T + T / 2 });
          if (ch === "G") {
            goalX = c * T + T / 2;
            goalRow = r;
          }
          if (ch === "B" || ch === "P") boxes0.push({ c, r, kind: ch === "B" ? "coin" : "power", used: false, bump: 0, fx: 0 });
          if (ch === "E") {
            boxes0.push({ c, r, kind: "fx", used: false, bump: 0, fx: ((i * 2 + fxN) % 5) + 1 });
            fxN++;
          }
        }
      }
      enemies0 = LEVELS[i].spawns.slice();
    }

    function tile(c: number, r: number) {
      if (c < 0 || c >= COLS) return "#";
      if (r < 0) return ".";
      if (r >= ROWS) return ".";
      return MAP[r][c];
    }
    function isBoxTile(t: string) {
      return t === "B" || t === "P" || t === "E";
    }
    function solid(c: number, r: number) {
      const t = tile(c, r);
      return t === "#" || t === "=" || isBoxTile(t);
    }
    function blockUp(c: number, r: number) {
      const t = tile(c, r);
      return t === "#" || isBoxTile(t);
    }

    function fresh(level: number, keepScore: number, keepCoins: number, keepLives: number, phase: Phase): Game {
      loadLevel(level);
      return {
        phase,
        level,
        viewW: 360,
        viewH: 500,
        dpr: 1,
        px: startPos.x,
        py: startPos.y,
        vx: 0,
        vy: 0,
        pw: 22,
        ph: 30,
        onGround: false,
        face: 1,
        coyote: 0,
        score: keepScore,
        coinCount: keepCoins,
        lives: keepLives,
        cam: 0,
        inv: 0,
        time: 0,
        walk: 0,
        msg: "",
        msgT: 0,
        cpX: startPos.x,
        best: best,
        coins: coins0.map((c): Coin => ({ x: c.x, y: c.y, got: false, t: Math.random() * 6 })),
        enemies: enemies0.map((sp): Enemy => makeEnemy(sp, level)),
        boxes: boxes0.map((b): Box => ({ c: b.c, r: b.r, kind: b.kind, used: false, bump: 0, fx: b.fx })),
        parts: [],
        pops: [],
        rings: [],
        power: 0,
        squash: 0,
        airPrev: false,
        dustT: 0,
        levelScore: keepScore,
        levelCoins: keepCoins,
        banner: 0,
        shots: [],
        cool: 0,
        fx: 0,
        fxT: 0,
        airJumps: 1,
        unlocked,
      };
    }

    function makeEnemy(sp: Spawn, level: number): Enemy {
      const spd = LEVELS[level].speed;
      const size: Record<EnemyKind, [number, number]> = { beetle: [26, 20], frog: [24, 20], hedgehog: [28, 20], bat: [28, 16], wasp: [22, 20] };
      const [w, h] = size[sp.kind];
      const groundY = sp.top * T;
      let y = groundY - h;
      if (sp.kind === "bat") y = groundY - 2.3 * T - h;
      if (sp.kind === "wasp") y = groundY - 26;
      const walker = sp.kind === "beetle" || sp.kind === "hedgehog";
      return {
        x: sp.c * T + (T - w) / 2,
        y,
        vx: walker ? -(sp.kind === "hedgehog" ? spd * 0.75 : spd) : 0,
        vy: 0,
        alive: true,
        squish: 0,
        w,
        h,
        ph: Math.random() * 6,
        kind: sp.kind,
        t: rnd(sp.c * 3.7) * 6,
        bx: sp.c * T + (T - w) / 2,
        by: y,
        hp: sp.kind === "hedgehog" ? 2 : 1,
        frozen: 0,
        spd,
        dir: -1,
        hop: Math.max(0.65, 1.7 - level * 0.011),
      };
    }

    let g: Game = fresh(unlocked, 0, 0, 3, "start");

    function begin() {
      if (g.phase === "start") {
        g.phase = "play";
        g.banner = 1.8;
        const nk = LEVELS[g.level].newKind;
        if (nk) {
          g.msg = "Nya fiender: " + ENEMY_NAMES[nk] + "!";
          g.msgT = 3;
        }
      }
    }
    function carryView(n: Game) {
      n.viewW = g.viewW;
      n.viewH = g.viewH;
      n.dpr = g.dpr;
      n.time = g.time;
      g = n;
      input.left = input.right = input.jumpHeld = false;
      input.jumpBuf = 0;
      input.shootBuf = 0;
    }
    function select(lv: number) {
      if (g.phase !== "start") return;
      if (lv < 0 || lv > unlocked || lv >= LEVELS.length) return;
      carryView(fresh(lv, 0, 0, 3, "start"));
    }
    function restart() {
      // after winning every level, start over from level 1; otherwise retry the current level
      if (g.phase === "won") {
        carryView(fresh(0, 0, 0, 3, "play"));
        g.banner = 1.8;
        return;
      }
      // restart the current level, keeping the score earned on earlier levels
      carryView(fresh(g.level, g.levelScore, g.levelCoins, 3, "play"));
      g.banner = 1.8;
    }
    function nextLevel() {
      if (g.phase !== "clear") return;
      if (g.level + 1 >= LEVELS.length) return;
      carryView(fresh(g.level + 1, g.score, g.coinCount, g.lives, "start"));
    }

    function burst(x: number, y: number, n: number, color: string, speed: number, kind: number, grav: number) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = speed * (0.3 + Math.random() * 0.7);
        g.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3, life: 0.5 + Math.random() * 0.4, max: 0.9, size: 2 + Math.random() * 3, color, grav, kind });
      }
    }

    function rectHitsSolid(x: number, y: number, w: number, h: number) {
      const c0 = Math.floor(x / T), c1 = Math.floor((x + w - 0.01) / T);
      const r0 = Math.floor(y / T), r1 = Math.floor((y + h - 0.01) / T);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (solid(c, r)) return true;
      return false;
    }

    function hitBox(c: number, r: number) {
      const b = g.boxes.find((bb) => bb.c === c && bb.r === r);
      if (!b || b.used) return;
      b.used = true;
      b.bump = 0.28;
      const bx = c * T + T / 2;
      const by = r * T;
      g.pops.push({ x: bx, y: by, t: 0, power: b.kind === "power" });
      if (b.kind === "fx") {
        g.fx = b.fx;
        g.fxT = b.fx === 5 ? 12 : 15;
        g.score += 20;
        g.msg = FX_NAMES[b.fx] + "!";
        g.msgT = 2.6;
        g.rings.push({ x: g.px + g.pw / 2, y: g.py + g.ph / 2, t: 0 });
        burst(bx, by - 6, 16, FX_COLORS[b.fx], 160, 2, 80);
      } else if (b.kind === "coin") {
        g.coinCount += 1;
        g.score += 10;
        g.msg = "+10";
        g.msgT = 0.8;
        burst(bx, by - 6, 8, "#ffd75a", 120, 1, 300);
      } else {
        g.power = 8;
        g.score += 20;
        g.msg = "Glödkraft! Rör fienderna!";
        g.msgT = 2.2;
        g.rings.push({ x: g.px + g.pw / 2, y: g.py + g.ph / 2, t: 0 });
        burst(bx, by - 6, 18, "#ffb347", 170, 2, 60);
        burst(g.px + g.pw / 2, g.py + g.ph / 2, 14, "#ffd27a", 120, 2, -20);
      }
    }

    function moveBody(b: Body, dt: number, isPlayer: boolean) {
      b.x += b.vx * dt;
      let c0 = 0, c1 = 0, r0 = 0, r1 = 0, r = 0, c = 0;
      b.hitWall = false;
      if (b.vx > 0) {
        c = Math.floor((b.x + b.w - 0.01) / T);
        r0 = Math.floor(b.y / T);
        r1 = Math.floor((b.y + b.h - 0.01) / T);
        for (r = r0; r <= r1; r++) {
          const t = tile(c, r);
          if (t === "#" || isBoxTile(t)) {
            b.x = c * T - b.w;
            if (!isPlayer) b.vx = -Math.abs(b.vx);
            else b.vx = 0;
            b.hitWall = true;
            break;
          }
        }
      } else if (b.vx < 0) {
        c = Math.floor(b.x / T);
        r0 = Math.floor(b.y / T);
        r1 = Math.floor((b.y + b.h - 0.01) / T);
        for (r = r0; r <= r1; r++) {
          const t = tile(c, r);
          if (t === "#" || isBoxTile(t)) {
            b.x = (c + 1) * T;
            if (!isPlayer) b.vx = Math.abs(b.vx);
            else b.vx = 0;
            b.hitWall = true;
            break;
          }
        }
      }
      b.vy += 1900 * dt;
      if (b.vy > 1100) b.vy = 1100;
      b.y += b.vy * dt;
      b.grounded = false;
      if (b.vy > 0) {
        r = Math.floor((b.y + b.h - 0.01) / T);
        c0 = Math.floor(b.x / T);
        c1 = Math.floor((b.x + b.w - 0.01) / T);
        for (c = c0; c <= c1; c++) {
          const t = tile(c, r);
          const land = t === "#" || isBoxTile(t) || (t === "=" && (b.y + b.h - b.vy * dt) <= r * T + 0.5);
          if (land) {
            b.y = r * T - b.h;
            b.vy = 0;
            b.grounded = true;
            break;
          }
        }
      } else if (b.vy < 0) {
        r = Math.floor(b.y / T);
        c0 = Math.floor(b.x / T);
        c1 = Math.floor((b.x + b.w - 0.01) / T);
        let hit = false;
        for (c = c0; c <= c1; c++) {
          if (blockUp(c, r)) {
            hit = true;
            if (isPlayer && isBoxTile(tile(c, r))) hitBox(c, r);
          }
        }
        if (hit) {
          b.y = (r + 1) * T;
          b.vy = 0;
        }
      }
    }

    function loseLife(fell: boolean) {
      if (g.phase !== "play") return;
      g.lives -= 1;
      g.power = 0;
      burst(g.px + g.pw / 2, g.py + g.ph / 2, 10, "#ffffff", 120, 0, 200);
      if (g.lives <= 0) {
        g.lives = 0;
        g.phase = "over";
        if (g.score > g.best) {
          g.best = g.score;
          best = g.score;
          bestRef.current = best; rsSaveBest(best);
        }
        return;
      }
      g.px = g.cpX;
      g.fx = 0;
      g.fxT = 0;
      g.shots = [];
      {
        const cc = Math.floor((g.cpX + g.pw / 2) / T);
        let top = 12;
        for (let r = 0; r < ROWS; r++) if (tile(cc, r) === "#") { top = r; break; }
        g.py = top * T - g.ph - 40;
      }
      g.vx = 0;
      g.vy = 0;
      g.inv = 2;
      g.msg = fell ? "Oj, du ramlade ner!" : "Aj!";
      g.msgT = 1.2;
      g.enemies.forEach((e) => {
        e.frozen = 0;
        if (!e.alive && e.y < ROWS * T) {
          e.alive = true;
          e.squish = 0;
          e.hp = e.kind === "hedgehog" ? 2 : 1;
        }
      });
    }

    function defeatEnemy(e: Enemy, byPower: boolean) {
      e.alive = false;
      e.squish = 0;
      g.score += 20;
      g.msg = "+20";
      g.msgT = 0.6;
      burst(e.x + e.w / 2, e.y + e.h / 2, byPower ? 14 : 7, byPower ? "#ffc25a" : "#d8c3f0", 130, byPower ? 2 : 0, 400);
    }

    function fireShot() {
      if (g.phase !== "play") return;
      const live = g.shots.filter((q) => !q.dead).length;
      if (live >= (g.fx === 4 ? 6 : 3)) return;
      const k = g.fx;
      g.cool = k === 0 ? 0.55 : k === 3 ? 0.6 : 0.38;
      const ox = g.px + g.pw / 2 + g.face * 12;
      const oy = g.py + 12;
      const add = (vx: number, vy: number, life: number) => g.shots.push({ x: ox, y: oy, vx: vx * g.face, vy, kind: k, life, t: 0, hit: [], dead: false });
      if (k === 0) add(380, -140, 0.7);
      else if (k === 1) add(320, 60, 1.6);
      else if (k === 2) add(460, 0, 0.75);
      else if (k === 3) add(720, 0, 0.42);
      else if (k === 4) {
        for (const a of [-0.24, 0, 0.24]) add(440 * Math.cos(a), 440 * Math.sin(a), 0.6);
      } else add(480, 0, 0.65);
      burst(ox, oy, 4, FX_COLORS[k], 60, 2, 0);
    }

    function shotSolid(x: number, y: number) {
      const t = tile(Math.floor(x / T), Math.floor(y / T));
      return t === "#" || isBoxTile(t);
    }

    function updateShots(dt: number) {
      for (const q of g.shots) {
        if (q.dead) continue;
        q.t += dt;
        q.life -= dt;
        if (q.life <= 0) {
          q.dead = true;
          continue;
        }
        const grav = q.kind === 0 ? 700 : q.kind === 1 ? 1300 : 0;
        q.vy += grav * dt;
        const nx = q.x + q.vx * dt;
        const ny = q.y + q.vy * dt + (q.kind === 5 ? Math.cos(q.t * 18) * 0.9 : 0);
        if (shotSolid(nx, q.y)) {
          q.dead = true;
          burst(q.x, q.y, 5, FX_COLORS[q.kind], 70, 2, 100);
          continue;
        }
        if (shotSolid(nx, ny) || (q.kind === 1 && q.vy > 0 && tile(Math.floor(nx / T), Math.floor((ny + 5) / T)) === "=")) {
          if (q.kind === 1 && q.vy > 0) {
            q.vy = -340;
            q.x = nx;
            continue;
          }
          q.dead = true;
          burst(q.x, q.y, 5, FX_COLORS[q.kind], 70, 2, 100);
          continue;
        }
        q.x = nx;
        q.y = ny;
        if (q.kind === 1 && Math.random() < dt * 40) g.parts.push({ x: q.x, y: q.y, vx: (Math.random() - 0.5) * 30, vy: -40, life: 0.35, max: 0.35, size: 2 + Math.random() * 2, color: Math.random() < 0.5 ? "#ffb347" : "#ff6a1a", grav: -40, kind: 2 });
        if (q.kind === 3 && Math.random() < dt * 50) g.parts.push({ x: q.x - q.vx * 0.01, y: q.y + (Math.random() - 0.5) * 8, vx: 0, vy: 0, life: 0.2, max: 0.2, size: 1.5 + Math.random() * 1.5, color: "#fff6a0", grav: 0, kind: 2 });
        for (const e of g.enemies) {
          if (!e.alive || q.hit.indexOf(e) >= 0) continue;
          if (q.x > e.x - 5 && q.x < e.x + e.w + 5 && q.y > e.y - 5 && q.y < e.y + e.h + 5) {
            q.hit.push(e);
            if (q.kind === 2) {
              if (e.frozen > 0) defeatEnemy(e, true);
              else {
                e.frozen = 4;
                g.msg = "Fryst!";
                g.msgT = 0.6;
                burst(e.x + e.w / 2, e.y + e.h / 2, 10, "#bfe8ff", 90, 1, 100);
              }
            } else {
              e.hp -= q.kind === 0 ? 1 : 2;
              if (e.hp <= 0) defeatEnemy(e, true);
              else burst(e.x + e.w / 2, e.y + e.h / 2, 5, "#ffffff", 80, 0, 200);
            }
            if (q.kind !== 3) {
              q.dead = true;
              break;
            }
          }
        }
      }
      g.shots = g.shots.filter((q) => !q.dead);
    }

    function update(dt: number) {
      g.time += dt;
      if (g.msgT > 0) g.msgT -= dt;
      if (g.banner > 0) g.banner -= dt;
      for (const b of g.boxes) if (b.bump > 0) b.bump = Math.max(0, b.bump - dt);
      for (const p of g.pops) p.t += dt;
      g.pops = g.pops.filter((p) => p.t < 0.7);
      for (const r of g.rings) r.t += dt;
      g.rings = g.rings.filter((r) => r.t < 0.6);
      for (const p of g.parts) {
        p.life -= dt;
        p.vy += p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      g.parts = g.parts.filter((p) => p.life > 0);
      if (g.squash > 0) g.squash = Math.max(0, g.squash - dt * 4);

      if (g.phase !== "play") {
        input.jumpBuf = 0;
        return;
      }
      if (g.inv > 0) g.inv -= dt;
      if (g.cool > 0) g.cool -= dt;
      if (g.fxT > 0) {
        g.fxT -= dt;
        if (g.fxT <= 0) {
          g.fxT = 0;
          g.fx = 0;
          g.msg = "Effekten tog slut";
          g.msgT = 1.2;
        }
      }
      if (input.shootBuf > 0) {
        input.shootBuf -= dt;
        if (g.cool <= 0) {
          fireShot();
          input.shootBuf = 0;
        }
      }
      updateShots(dt);
      if (g.power > 0) {
        g.power -= dt;
        if (g.power <= 0) {
          g.power = 0;
          g.msg = "Glödkraften tog slut";
          g.msgT = 1.2;
        } else if (Math.random() < dt * 18) {
          g.parts.push({ x: g.px + Math.random() * g.pw, y: g.py + Math.random() * g.ph, vx: (Math.random() - 0.5) * 20, vy: -30 - Math.random() * 30, life: 0.5, max: 0.5, size: 1.5 + Math.random() * 2, color: "#ffcf6a", grav: -20, kind: 2 });
        }
      }

      const p: Body = { x: g.px, grounded: false, y: g.py, w: g.pw, h: g.ph, vx: g.vx, vy: g.vy };
      const maxSp = 230;
      const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (dir !== 0) {
        p.vx += dir * 1700 * dt;
        if (p.vx > maxSp) p.vx = maxSp;
        if (p.vx < -maxSp) p.vx = -maxSp;
        g.face = dir;
      } else {
        const fr = 2000 * dt;
        if (p.vx > 0) p.vx = Math.max(0, p.vx - fr);
        else p.vx = Math.min(0, p.vx + fr);
      }
      if (g.onGround) g.coyote = 0.1;
      else g.coyote -= dt;
      if (input.jumpBuf > 0) {
        input.jumpBuf -= dt;
        if (g.coyote > 0) {
          p.vy = -680;
          g.coyote = 0;
          input.jumpBuf = 0;
          g.onGround = false;
          g.squash = 0.6;
          g.airJumps = g.fx === 5 ? 4 : 1;
          burst(g.px + g.pw / 2, g.py + g.ph, 4, "rgba(222,205,170,0.8)", 50, 0, 100);
        } else if (g.airJumps > 0 && g.py > (g.fx === 5 && g.airJumps <= 3 ? 4 * T : 2 * T)) {
          const flap = g.fx === 5 && g.airJumps <= 3;
          p.vy = flap ? -470 : -600;
          g.airJumps -= 1;
          input.jumpBuf = 0;
          g.squash = 0.5;
          g.rings.push({ x: g.px + g.pw / 2, y: g.py + g.ph, t: 0.25 });
          burst(g.px + g.pw / 2, g.py + g.ph, flap ? 8 : 6, flap ? "rgba(250,246,235,0.9)" : "rgba(255,230,170,0.85)", 70, 0, 60);
        }
      }
      if (!input.jumpHeld && p.vy < -260) p.vy = -260;
      const wasAir = !g.onGround;
      moveBody(p, dt, true);
      g.px = p.x;
      g.py = p.y;
      g.vx = p.vx;
      g.vy = p.vy;
      g.onGround = !!p.grounded;
      if (g.py < 0) {
        g.py = 0;
        if (g.vy < 0) g.vy = 0;
      }
      if (g.onGround) g.airJumps = g.fx === 5 ? 4 : 1;
      if (wasAir && g.onGround) {
        g.squash = 1;
        burst(g.px + g.pw / 2, g.py + g.ph, 6, "rgba(214,196,160,0.75)", 60, 0, 120);
      }
      if (g.onGround && Math.abs(g.vx) > 10) {
        g.walk += dt * Math.abs(g.vx) * 0.06;
        g.dustT -= dt;
        if (g.dustT <= 0) {
          g.dustT = 0.09;
          g.parts.push({ x: g.px + g.pw / 2 - g.face * 8, y: g.py + g.ph - 1, vx: -g.face * (20 + Math.random() * 20), vy: -20 - Math.random() * 20, life: 0.4, max: 0.4, size: 2 + Math.random() * 2.5, color: "rgba(220,205,175,0.7)", grav: 40, kind: 0 });
        }
      }

      if (g.onGround && g.px > g.cpX) {
        const below = Math.floor((g.py + g.ph + 2) / T);
        const cl = Math.floor((g.px - 4) / T), cr = Math.floor((g.px + g.pw + 4) / T);
        if (tile(cl, below) === "#" && tile(cr, below) === "#" && !rectHitsSolid(g.px, g.py, g.pw, g.ph)) g.cpX = g.px;
      }

      g.coins.forEach((cn) => {
        cn.t += dt;
        if (cn.got) return;
        if (Math.abs(cn.x - (g.px + g.pw / 2)) < 20 && Math.abs(cn.y - (g.py + g.ph / 2)) < 24) {
          cn.got = true;
          g.coinCount += 1;
          g.score += 10;
          burst(cn.x, cn.y, 7, "#ffe08a", 90, 1, 200);
        }
      });

      g.enemies.forEach((e) => {
        e.ph += dt * 10;
        if (!e.alive) {
          e.squish += dt;
          return;
        }
        if (e.frozen > 0) {
          e.frozen -= dt;
          if (e.kind === "beetle" || e.kind === "hedgehog" || e.kind === "frog") {
            const sv = e.vx;
            e.vx = 0;
            moveBody(e, dt, false);
            e.vx = sv;
          }
        } else if (e.kind === "beetle" || e.kind === "hedgehog") {
          if (e.vy === 0) {
            const frontX = e.vx > 0 ? e.x + e.w + 2 : e.x - 2;
            const fr2 = Math.floor((e.y + e.h + 4) / T);
            const fc = Math.floor(frontX / T);
            if (!solid(fc, fr2)) e.vx = -e.vx;
          }
          moveBody(e, dt, false);
          e.dir = e.vx > 0 ? 1 : -1;
        } else if (e.kind === "frog") {
          e.t += dt;
          if (e.grounded) {
            e.vx = 0;
            if (e.t > e.hop) {
              const fr2 = Math.floor((e.y + e.h + 4) / T);
              let ok = true;
              for (let k = 1; k <= 3; k++) if (!solid(Math.floor((e.x + e.w / 2 + e.dir * k * T * 0.8) / T), fr2)) ok = false;
              if (!ok) e.dir = -e.dir;
              e.vx = e.dir * Math.min(150, e.spd * 1.3);
              e.vy = -520;
              e.t = 0;
            }
          }
          moveBody(e, dt, false);
          if (e.hitWall) e.dir = -e.dir;
        } else if (e.kind === "bat") {
          e.t += dt;
          const w = Math.min(2.2, 0.55 + e.spd / 110);
          const nx = e.bx + Math.sin(e.t * w) * 2.6 * T;
          e.dir = nx > e.x ? 1 : -1;
          e.x = nx;
          e.y = e.by + Math.sin(e.t * 2.6) * 13;
        } else {
          e.t += dt;
          const period = Math.max(1.7, 3.2 - e.spd * 0.011);
          const k = 0.5 - 0.5 * Math.cos((e.t * Math.PI * 2) / period);
          e.x = e.bx + Math.sin(e.t * 1.4) * 8;
          e.y = e.by - k * 118;
          e.dir = Math.cos(e.t * 1.4) > 0 ? 1 : -1;
        }
        if (e.y > ROWS * T + 100) e.alive = false;
        if (g.px < e.x + e.w && g.px + g.pw > e.x && g.py < e.y + e.h && g.py + g.ph > e.y) {
          const prevBottom = g.py + g.ph - g.vy * dt;
          const stomp = g.vy > 0 && prevBottom <= e.y + 10;
          if (e.frozen > 0) {
            if (stomp) {
              defeatEnemy(e, false);
              g.vy = -480;
            }
          } else if (stomp && e.kind !== "hedgehog") {
            defeatEnemy(e, false);
            g.vy = -480;
            g.airJumps = Math.max(g.airJumps, 1);
          } else if (g.power > 0) {
            defeatEnemy(e, true);
          } else if (g.inv <= 0) {
            if (stomp) g.vy = -420;
            loseLife(false);
          }
        }
      });

      if (g.py > ROWS * T + 40) loseLife(true);

      if (g.phase === "play" && g.px + g.pw > goalX - 6) {
        g.score += 100 + g.lives * 50;
        if (g.score > g.best) {
          g.best = g.score;
          best = g.score;
          bestRef.current = best; rsSaveBest(best);
        }
        g.phase = g.level + 1 < LEVELS.length ? "clear" : "won";
        if (g.level + 1 > unlocked && g.level + 1 < LEVELS.length) {
          unlocked = g.level + 1;
          saveUnlocked(unlocked);
        }
        g.unlocked = unlocked;
        g.shots = [];
        burst(goalX, (goalRow + 1) * T - 120, 30, "#ffe08a", 160, 1, 200);
      }

      const scale = viewScale();
      const visW = g.viewW / scale;
      let target = g.px + g.pw / 2 - visW * 0.4;
      target = Math.max(0, Math.min(COLS * T - visW, target));
      g.cam += (target - g.cam) * Math.min(1, dt * 10);
    }

    function viewScale() {
      const worldH = ROWS * T;
      const s = g.viewH / worldH;
      const sMinW = g.viewW / (11 * T);
      return Math.max(s, Math.min(sMinW, g.viewH / (9 * T)));
    }

    function rr(x: number, y: number, w: number, h: number, r: number) {
      const rad = Math.max(0, Math.min(r, w / 2, h / 2));
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + w, y, x + w, y + h, rad);
      ctx.arcTo(x + w, y + h, x, y + h, rad);
      ctx.arcTo(x, y + h, x, y, rad);
      ctx.arcTo(x, y, x + w, y, rad);
      ctx.closePath();
    }

    function groundTopBelow(x: number, fromY: number) {
      const c = Math.floor(x / T);
      let r = Math.max(0, Math.floor(fromY / T));
      for (; r < ROWS; r++) {
        const t = tile(c, r);
        if (t === "#" || t === "=" || isBoxTile(t)) return r * T + (t === "=" ? 4 : 0);
      }
      return -1;
    }

    function shadow(x: number, footY: number, w: number) {
      const gy = groundTopBelow(x, footY + 1);
      if (gy < 0) return;
      const d = Math.max(0, gy - footY);
      const k = Math.max(0.25, 1 - d / 220);
      ctx.fillStyle = "rgba(10,8,5," + (0.32 * k).toFixed(3) + ")";
      ctx.beginPath();
      ctx.ellipse(x, gy + 1, w * 0.55 * (0.7 + 0.3 * k), 3.2 * k + 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---------- background ----------
    function hillPath(baseY: number, amp: number, freq: number, phase: number, off: number, W: number, H: number, step: number) {
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W + step; x += step) {
        const wx = x + off;
        const y = baseY - amp * (0.55 * Math.sin(wx * freq + phase) + 0.3 * Math.sin(wx * freq * 2.3 + phase * 1.7) + 0.15 * Math.sin(wx * freq * 4.1 + phase * 0.4));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W + step, H);
      ctx.closePath();
    }

    function drawTree(x: number, baseY: number, hgt: number, color: string, style: string, seed: number) {
      ctx.fillStyle = color;
      if (style === "round") {
        ctx.fillRect(x - 1.6, baseY - hgt * 0.45, 3.2, hgt * 0.45);
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(x + (rnd(seed + i) - 0.5) * hgt * 0.35, baseY - hgt * (0.55 + rnd(seed * 2 + i) * 0.3), hgt * (0.2 + rnd(seed + i * 3) * 0.08), 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      if (style === "bare") {
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.2, hgt * 0.06);
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.lineTo(x, baseY - hgt * 0.8);
        for (let i = 0; i < 4; i++) {
          const yy = baseY - hgt * (0.35 + i * 0.13);
          const dx = (i % 2 ? 1 : -1) * hgt * (0.25 - i * 0.04);
          ctx.moveTo(x, yy);
          ctx.lineTo(x + dx, yy - hgt * 0.14);
        }
        ctx.stroke();
        return;
      }
      if (style === "palm") {
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.5, hgt * 0.07);
        const tx = x + hgt * 0.15, ty = baseY - hgt * 0.85;
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.quadraticCurveTo(x + hgt * 0.02, baseY - hgt * 0.5, tx, ty);
        ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI + (i / 5) * Math.PI;
          ctx.beginPath();
          ctx.ellipse(tx + Math.cos(a) * hgt * 0.2, ty + Math.sin(a) * hgt * 0.06 + hgt * 0.05, hgt * 0.22, hgt * 0.05, a * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      if (style === "birch") {
        ctx.fillRect(x - 1.2, baseY - hgt * 0.55, 2.4, hgt * 0.55);
        for (let i = 0; i < 5; i++) {
          const cy = baseY - hgt * (0.45 + i * 0.11);
          const rw = hgt * (0.26 - i * 0.035);
          ctx.beginPath();
          ctx.ellipse(x + (rnd(seed + i) - 0.5) * 4, cy, rw, hgt * 0.13, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillRect(x - 1.5, baseY - hgt * 0.2, 3, hgt * 0.2);
        for (let i = 0; i < 4; i++) {
          const top = baseY - hgt + i * hgt * 0.2;
          const wdt = hgt * (0.12 + i * 0.07);
          ctx.beginPath();
          ctx.moveTo(x, top);
          ctx.lineTo(x + wdt, top + hgt * 0.34);
          ctx.lineTo(x - wdt, top + hgt * 0.34);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    function drawBackground(W: number, H: number, worldH: number, s: number, offY: number, th: Theme) {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, th.sky[0]);
      sky.addColorStop(0.55, th.sky[1]);
      sky.addColorStop(1, th.sky[2]);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // sun or moon with glow
      const sx = W * 0.76 - g.cam * 0.01;
      const sy = H * 0.16;
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, W * 0.55);
      if (th.night) {
        glow.addColorStop(0, "rgba(220,230,255,0.55)");
        glow.addColorStop(0.2, "rgba(180,200,240,0.16)");
        glow.addColorStop(1, "rgba(180,200,240,0)");
      } else if (th.tod === 1) {
        glow.addColorStop(0, "rgba(255,220,150,0.85)");
        glow.addColorStop(0.15, "rgba(255,170,100,0.35)");
        glow.addColorStop(1, "rgba(255,150,90,0)");
      } else {
        glow.addColorStop(0, "rgba(255,250,225,0.9)");
        glow.addColorStop(0.12, "rgba(255,244,200,0.35)");
        glow.addColorStop(1, "rgba(255,244,200,0)");
      }
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      if (th.night) {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        for (let i = 0; i < 60; i++) {
          const stx = (rnd(i * 3.1) * W * 1.4 - g.cam * 0.03) % W;
          const sty = rnd(i * 7.7) * H * 0.5;
          const tw = 0.5 + 0.5 * Math.sin(g.time * 1.5 + i);
          ctx.globalAlpha = 0.35 + 0.6 * tw;
          ctx.fillRect((stx + W) % W, sty, i % 5 === 0 ? 2 : 1.2, i % 5 === 0 ? 2 : 1.2);
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#eef1f8";
        ctx.beginPath();
        ctx.arc(sx, sy, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(170,180,205,0.55)";
        ctx.beginPath();
        ctx.arc(sx - 7, sy - 4, 4, 0, Math.PI * 2);
        ctx.arc(sx + 6, sy + 6, 3, 0, Math.PI * 2);
        ctx.arc(sx + 3, sy - 9, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const disc = ctx.createRadialGradient(sx - 4, sy - 4, 2, sx, sy, th.tod === 1 ? 30 : 22);
        disc.addColorStop(0, "#fffdf2");
        disc.addColorStop(1, th.tod === 1 ? "#ffb35c" : "#fff1b8");
        ctx.fillStyle = disc;
        ctx.beginPath();
        ctx.arc(sx, sy, th.tod === 1 ? 30 : 21, 0, Math.PI * 2);
        ctx.fill();
      }

      if (th.fx === "aurora") {
        for (let b = 0; b < 3; b++) {
          ctx.beginPath();
          for (let x = 0; x <= W + 10; x += 10) {
            const y = H * (0.12 + b * 0.07) + Math.sin(x * 0.012 + g.time * 0.5 + b * 1.7) * 18 + Math.sin(x * 0.031 + b) * 8;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          for (let x = W + 10; x >= 0; x -= 10) {
            const y = H * (0.12 + b * 0.07) + 46 + Math.sin(x * 0.012 + g.time * 0.5 + b * 1.7) * 18 + Math.sin(x * 0.02 + b * 2) * 12;
            ctx.lineTo(x, y);
          }
          ctx.closePath();
          const ag = ctx.createLinearGradient(0, H * 0.1, 0, H * 0.4);
          ag.addColorStop(0, b === 1 ? "rgba(170,110,255,0)" : "rgba(90,255,170,0)");
          ag.addColorStop(0.5, b === 1 ? "rgba(170,110,255,0.22)" : "rgba(90,255,170,0.28)");
          ag.addColorStop(1, "rgba(90,255,170,0)");
          ctx.fillStyle = ag;
          ctx.fill();
        }
      }
      const horizon = offY + (worldH - 2 * T) * s;
      if (th.fx === "sea") {
        const seaTop = horizon - 70 * s;
        const sg2 = ctx.createLinearGradient(0, seaTop, 0, horizon);
        sg2.addColorStop(0, "#5aa8d8");
        sg2.addColorStop(1, "#2f78b0");
        ctx.fillStyle = sg2;
        ctx.fillRect(0, seaTop, W, H - seaTop);
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1;
        for (let k = 0; k < 7; k++) {
          const yy = seaTop + 6 + k * 9 * s;
          ctx.beginPath();
          for (let x = 0; x <= W; x += 12) {
            const y2 = yy + Math.sin(x * 0.05 + g.time * 1.5 + k) * 1.5;
            if (x === 0) ctx.moveTo(x, y2);
            else ctx.lineTo(x, y2);
          }
          ctx.stroke();
        }
      }

      // clouds
      const cloudA = th.night ? 0.22 : th.tod === 1 ? 0.75 : 0.9;
      for (let k = -1; k < 9; k++) {
        const span = W + 260;
        const cxp = (((-g.cam * 0.08 * s + g.time * 5 + k * 230) % span) + span) % span - 130;
        const cyp = H * (0.1 + rnd(k * 5.3 + g.level) * 0.22);
        const sc = 0.8 + rnd(k * 2.2) * 0.6;
        ctx.save();
        ctx.translate(cxp, cyp);
        ctx.scale(sc, sc);
        const cg = ctx.createLinearGradient(0, -26, 0, 18);
        cg.addColorStop(0, "rgba(255,255,255," + cloudA + ")");
        cg.addColorStop(1, th.night ? "rgba(120,140,180," + cloudA * 0.6 + ")" : th.tod === 1 ? "rgba(240,170,150," + cloudA * 0.8 + ")" : "rgba(205,222,236," + cloudA + ")");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(0, 4, 46, 12, 0, 0, Math.PI * 2);
        ctx.arc(-18, 0, 15, 0, Math.PI * 2);
        ctx.arc(4, -9, 21, 0, Math.PI * 2);
        ctx.arc(26, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // far mountains / hills
      const layers: { col: [string, string]; par: number; base: number; amp: number; freq: number; ph: number; trees: boolean }[] = [
        { col: th.far, par: 0.08, base: horizon - 78 * s, amp: 40 * s, freq: 0.006, ph: 1.3, trees: false },
        { col: th.mid, par: 0.2, base: horizon - 44 * s, amp: 28 * s, freq: 0.008, ph: 4.1, trees: true },
        { col: th.near, par: 0.38, base: horizon - 14 * s, amp: 22 * s, freq: 0.011, ph: 2.2, trees: true },
      ];
      layers.forEach((L, li) => {
        if (th.fx === "sea" && li === 0) return;
        const grad = ctx.createLinearGradient(0, L.base - L.amp, 0, horizon + 40);
        grad.addColorStop(0, L.col[0]);
        grad.addColorStop(1, L.col[1]);
        ctx.fillStyle = grad;
        hillPath(L.base, L.amp, L.freq / Math.max(0.6, s), L.ph, g.cam * L.par * s, W, H, 8);
        ctx.fill();
        if (L.trees) {
          const spacing = (li === 1 ? 34 : 46) * Math.max(0.8, s);
          const off = g.cam * L.par * s;
          const start = Math.floor(off / spacing) - 1;
          const count = Math.ceil(W / spacing) + 3;
          ctx.globalAlpha = li === 1 ? 0.55 : 0.8;
          for (let i = 0; i < count; i++) {
            const idx = start + i;
            const x = idx * spacing - off + rnd(idx * 1.7 + li) * spacing * 0.5;
            const wx = x + off;
            const f = L.freq / Math.max(0.6, s);
            const yTop = L.base - L.amp * (0.55 * Math.sin(wx * f + L.ph) + 0.3 * Math.sin(wx * f * 2.3 + L.ph * 1.7) + 0.15 * Math.sin(wx * f * 4.1 + L.ph * 0.4));
            const hgt = (li === 1 ? 26 : 44) * s * (0.75 + rnd(idx * 3.3 + li) * 0.5);
            drawTree(x, yTop + 6 * s, hgt, th.tree, th.trees === "birch" ? (idx % 3 !== 0 ? "birch" : "pine") : th.trees === "palm" && li === 1 ? "round" : th.trees, idx + li * 50);
          }
          ctx.globalAlpha = 1;
        }
        // atmospheric haze between layers
        const hz = ctx.createLinearGradient(0, L.base - L.amp * 0.2, 0, L.base + 70 * s);
        hz.addColorStop(0, th.haze + "0)");
        hz.addColorStop(1, th.haze + (li === 0 ? "0.16)" : "0.08)"));
        ctx.fillStyle = hz;
        ctx.fillRect(0, L.base - L.amp * 0.2, W, 90 * s + L.amp);
      });
    }

    // ---------- terrain ----------
    function drawGroundTile(c: number, r: number, th: Theme) {
      const x = c * T, y = r * T;
      const top = tile(c, r - 1) !== "#";
      const leftOpen = tile(c - 1, r) !== "#";
      const rightOpen = tile(c + 1, r) !== "#";
      const sg = ctx.createLinearGradient(0, y, 0, y + T);
      sg.addColorStop(0, th.soil[0]);
      sg.addColorStop(1, th.soil[1]);
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, T + 0.5, T + 0.5);
      // soil texture: clumps and pebbles
      for (let i = 0; i < 7; i++) {
        const px = x + rnd(c * 13.1 + r * 7.7 + i * 3.3) * T;
        const py = y + rnd(c * 5.9 + r * 11.3 + i * 1.9) * T;
        const rad = 1.2 + rnd(c + r + i * 9.1) * 2.4;
        const dark = rnd(i * 4.7 + c * 2.1 + r) > 0.45;
        ctx.fillStyle = dark ? "rgba(30,16,8,0.28)" : "rgba(230,190,140,0.16)";
        ctx.beginPath();
        ctx.ellipse(px, py, rad * 1.4, rad, rnd(i + c) * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      // pebbles
      for (let i = 0; i < 2; i++) {
        const px = x + 4 + rnd(c * 3.7 + r * 2.3 + i * 17) * (T - 8);
        const py = y + 12 + rnd(c * 9.1 + r * 4.9 + i * 5) * (T - 16);
        ctx.fillStyle = "rgba(20,12,6,0.3)";
        ctx.beginPath();
        ctx.ellipse(px + 0.6, py + 0.8, 3.2, 2.2, 0.3, 0, Math.PI * 2);
        ctx.fill();
        const pg = ctx.createRadialGradient(px - 1, py - 1, 0.5, px, py, 3.4);
        pg.addColorStop(0, "#b9a58c");
        pg.addColorStop(1, "#6e5c4a");
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.ellipse(px, py, 3, 2.1, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (r === ROWS - 1) {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(x, y + T - 6, T, 6);
      }
      if (leftOpen) {
        const eg = ctx.createLinearGradient(x, 0, x + 7, 0);
        eg.addColorStop(0, "rgba(0,0,0,0.38)");
        eg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = eg;
        ctx.fillRect(x, y, 7, T);
      }
      if (rightOpen) {
        const eg = ctx.createLinearGradient(x + T, 0, x + T - 7, 0);
        eg.addColorStop(0, "rgba(0,0,0,0.3)");
        eg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = eg;
        ctx.fillRect(x + T - 7, y, 7, T);
      }
      if (top) {
        // shadow cast by the grass lip onto the soil
        const sh = ctx.createLinearGradient(0, y + 8, 0, y + 18);
        sh.addColorStop(0, "rgba(0,0,0,0.35)");
        sh.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sh;
        ctx.fillRect(x, y + 8, T, 10);
        // roots hanging into the soil
        ctx.strokeStyle = "rgba(40,24,12,0.45)";
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const rx = x + 4 + rnd(c * 6.1 + i * 2.7) * (T - 8);
          ctx.beginPath();
          ctx.moveTo(rx, y + 8);
          ctx.quadraticCurveTo(rx + 2, y + 13, rx - 1 + rnd(c + i) * 3, y + 15 + rnd(c * 2 + i) * 6);
          ctx.stroke();
        }
        // grass band
        const gg = ctx.createLinearGradient(0, y - 2, 0, y + 11);
        gg.addColorStop(0, th.grass[0]);
        gg.addColorStop(0.6, th.grass[1]);
        gg.addColorStop(1, th.grass[2]);
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.moveTo(x, y + 11);
        ctx.lineTo(x, y + 1);
        for (let i = 0; i <= 8; i++) {
          const gx = x + (i * T) / 8;
          ctx.lineTo(gx, y + (i % 2 === 0 ? 0 : 2.2) + rnd(c * 4 + i) * 1.2);
        }
        ctx.lineTo(x + T, y + 11);
        ctx.closePath();
        ctx.fill();
        // blades
        for (let i = 0; i < 9; i++) {
          const bx = x + 1.5 + i * 3.5 + rnd(c * 8 + i) * 1.5;
          const bh = 4 + rnd(c * 3.3 + i * 1.7) * 6;
          const lean = (rnd(c * 1.9 + i * 5.1) - 0.5) * 5 + Math.sin(g.time * 1.3 + c + i) * 0.8;
          ctx.strokeStyle = i % 3 === 0 ? th.grass[0] : i % 3 === 1 ? th.grass[1] : th.grass[2];
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(bx, y + 3);
          ctx.quadraticCurveTo(bx + lean * 0.4, y - bh * 0.5, bx + lean, y - bh);
          ctx.stroke();
        }
        if (leftOpen) {
          ctx.fillStyle = th.grass[1];
          ctx.beginPath();
          ctx.moveTo(x, y + 2);
          ctx.quadraticCurveTo(x - 2, y + 8, x + 1, y + 13);
          ctx.lineTo(x + 3, y + 4);
          ctx.fill();
        }
        if (rightOpen) {
          ctx.fillStyle = th.grass[1];
          ctx.beginPath();
          ctx.moveTo(x + T, y + 2);
          ctx.quadraticCurveTo(x + T + 2, y + 8, x + T - 1, y + 13);
          ctx.lineTo(x + T - 3, y + 4);
          ctx.fill();
        }
        // occasional flowers
        const fl = rnd(c * 17.3 + g.level * 3.1);
        if (fl > 0.72 && !leftOpen) {
          const fx = x + 8 + rnd(c * 2.9) * 16;
          const fy = y - 7 - rnd(c) * 3;
          ctx.strokeStyle = th.grass[2];
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(fx, y + 2);
          ctx.lineTo(fx, fy);
          ctx.stroke();
          const pc = th.night ? "#cfd8ff" : fl > 0.88 ? "#f4f0e6" : "#f2d15c";
          ctx.fillStyle = pc;
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(fx + Math.cos(a) * 2.2, fy + Math.sin(a) * 2.2, 1.7, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = "#e8a020";
          ctx.beginPath();
          ctx.arc(fx, fy, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function drawPlatformRun(c0: number, c1: number, r: number, th: Theme) {
      const x = c0 * T, y = r * T + 4, w = (c1 - c0 + 1) * T, h = 15;
      // underside shadow
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      rr(x + 2, y + 6, w - 2, h + 2, 6);
      ctx.fill();
      const wg = ctx.createLinearGradient(0, y, 0, y + h);
      wg.addColorStop(0, th.wood[0]);
      wg.addColorStop(0.55, th.wood[1]);
      wg.addColorStop(1, th.wood[2]);
      ctx.fillStyle = wg;
      rr(x + 1, y, w - 2, h, 6);
      ctx.fill();
      ctx.save();
      rr(x + 1, y, w - 2, h, 6);
      ctx.clip();
      ctx.strokeStyle = "rgba(40,22,10,0.28)";
      ctx.lineWidth = 1;
      for (let i = 0; i < w / 9; i++) {
        const lx = x + 4 + i * 9;
        const yy = y + 5 + rnd(c0 * 3 + i + r) * 8;
        ctx.beginPath();
        ctx.moveTo(lx, yy);
        ctx.quadraticCurveTo(lx + 6, yy + (rnd(i + c0) - 0.5) * 3, lx + 14, yy);
        ctx.stroke();
      }
      // cut ends with rings
      ctx.restore();
      for (const ex of [x + 6, x + w - 6]) {
        ctx.fillStyle = th.wood[0];
        ctx.beginPath();
        ctx.ellipse(ex, y + h / 2 + 1, 4.5, h / 2 - 1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(60,35,15,0.5)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(ex, y + h / 2 + 1, 2.5, h / 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // moss on top
      const mg = ctx.createLinearGradient(0, y - 4, 0, y + 6);
      mg.addColorStop(0, th.grass[0]);
      mg.addColorStop(1, th.grass[1]);
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 5);
      ctx.lineTo(x + 1, y + 1);
      for (let i = 0; i <= (c1 - c0 + 1) * 4; i++) {
        const gx = x + 1 + (i * (w - 2)) / ((c1 - c0 + 1) * 4);
        ctx.lineTo(gx, y - 2 + (i % 2) * 1.8 + rnd(c0 + i * 0.7) * 1.2);
      }
      ctx.lineTo(x + w - 1, y + 5);
      ctx.closePath();
      ctx.fill();
    }

    function drawBox(b: Box) {
      const lift = b.bump > 0 ? Math.sin((1 - b.bump / 0.28) * Math.PI) * 7 : 0;
      const x = b.c * T, y = b.r * T - lift;
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      rr(x + 3, y + 4, T - 3, T - 3, 4);
      ctx.fill();
      if (b.used) {
        const ug = ctx.createLinearGradient(x, y, x + T, y + T);
        ug.addColorStop(0, "#9a8068");
        ug.addColorStop(1, "#6b5644");
        ctx.fillStyle = ug;
        rr(x + 1, y + 1, T - 2, T - 2, 4);
        ctx.fill();
        ctx.strokeStyle = "rgba(40,28,18,0.6)";
        ctx.lineWidth = 2;
        rr(x + 2, y + 2, T - 4, T - 4, 3);
        ctx.stroke();
        ctx.fillStyle = "rgba(40,28,18,0.45)";
        for (const [dx, dy] of [[6, 6], [T - 6, 6], [6, T - 6], [T - 6, T - 6]]) {
          ctx.beginPath();
          ctx.arc(x + dx, y + dy, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      const power = b.kind === "power";
      const fxBox = b.kind === "fx";
      const pulse = 0.5 + 0.5 * Math.sin(g.time * 3 + b.c);
      const bg = ctx.createLinearGradient(x, y, x, y + T);
      if (fxBox) {
        bg.addColorStop(0, "#8a5ad8");
        bg.addColorStop(0.5, "#6a3cb0");
        bg.addColorStop(1, "#43237a");
      } else if (power) {
        bg.addColorStop(0, "#3f8f8a");
        bg.addColorStop(0.5, "#2a6b68");
        bg.addColorStop(1, "#1a4544");
      } else {
        bg.addColorStop(0, "#d79a4e");
        bg.addColorStop(0.5, "#b5742f");
        bg.addColorStop(1, "#7d4b1d");
      }
      ctx.fillStyle = bg;
      rr(x + 1, y + 1, T - 2, T - 2, 4);
      ctx.fill();
      // bevel
      ctx.strokeStyle = "rgba(255,240,210,0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 3, y + T - 4);
      ctx.lineTo(x + 3, y + 3);
      ctx.lineTo(x + T - 4, y + 3);
      ctx.stroke();
      ctx.strokeStyle = "rgba(20,10,4,0.5)";
      ctx.beginPath();
      ctx.moveTo(x + T - 3, y + 4);
      ctx.lineTo(x + T - 3, y + T - 3);
      ctx.lineTo(x + 4, y + T - 3);
      ctx.stroke();
      // metal corner caps
      ctx.fillStyle = power ? "#d8c27a" : "#e9c98a";
      for (const [dx, dy] of [[5, 5], [T - 5, 5], [5, T - 5], [T - 5, T - 5]]) {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      const cx = x + T / 2, cy = y + T / 2;
      if (fxBox) {
        const gl = ctx.createRadialGradient(cx, cy, 1, cx, cy, 13);
        gl.addColorStop(0, "rgba(255,255,255," + (0.45 + 0.35 * pulse).toFixed(2) + ")");
        gl.addColorStop(1, "rgba(200,160,255,0)");
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 5; k++) {
          const a = g.time * 1.5 + (k / 5) * Math.PI * 2;
          ctx.fillStyle = FX_COLORS[k + 1];
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * 6.5, cy + Math.sin(a) * 6.5, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (power) {
        // glowing flame emblem
        const gl = ctx.createRadialGradient(cx, cy, 1, cx, cy, 13);
        gl.addColorStop(0, "rgba(255,210,110," + (0.55 + 0.35 * pulse).toFixed(2) + ")");
        gl.addColorStop(1, "rgba(255,160,60,0)");
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        ctx.fill();
        const fg = ctx.createLinearGradient(0, cy - 9, 0, cy + 8);
        fg.addColorStop(0, "#fff1b0");
        fg.addColorStop(0.5, "#ffb13b");
        fg.addColorStop(1, "#f06a1d");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 9);
        ctx.bezierCurveTo(cx + 7, cy - 3, cx + 6, cy + 6, cx, cy + 8);
        ctx.bezierCurveTo(cx - 6, cy + 6, cx - 7, cy - 2, cx - 2, cy - 4);
        ctx.bezierCurveTo(cx - 1, cy - 1, cx + 1, cy - 1, cx, cy - 9);
        ctx.fill();
      } else {
        // embossed coin emblem
        ctx.fillStyle = "rgba(60,30,8,0.45)";
        ctx.beginPath();
        ctx.arc(cx + 0.8, cy + 1, 7.5, 0, Math.PI * 2);
        ctx.fill();
        const cg = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, 8);
        cg.addColorStop(0, "#fff0a8");
        cg.addColorStop(0.6, "#f2c23a");
        cg.addColorStop(1, "#b9821a");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(120,75,10,0.7)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawCoin(cn: Coin) {
      const sq = Math.abs(Math.cos(cn.t * 2.6));
      const rx = 10 * (0.18 + 0.82 * sq);
      const bob = Math.sin(cn.t * 2) * 1.5;
      const y = cn.y + bob;
      ctx.save();
      ctx.translate(cn.x, y);
      // rim
      const eg = ctx.createLinearGradient(-rx, 0, rx, 0);
      eg.addColorStop(0, "#9c6410");
      eg.addColorStop(0.5, "#d99a1e");
      eg.addColorStop(1, "#8a560c");
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.ellipse(1.2, 0.8, rx, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const fg = ctx.createLinearGradient(-rx, -11, rx, 11);
      fg.addColorStop(0, "#fff3b0");
      fg.addColorStop(0.35, "#ffd24a");
      fg.addColorStop(0.7, "#f0a91e");
      fg.addColorStop(1, "#c47f0c");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      if (sq > 0.35) {
        ctx.strokeStyle = "rgba(150,90,10,0.7)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.62, 7.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(170,105,12,0.55)";
        ctx.fillRect(-rx * 0.12, -4.5, Math.max(1, rx * 0.24), 9);
      }
      // specular highlight
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.ellipse(-rx * 0.4, -5, Math.max(0.8, rx * 0.18), 3, -0.4, 0, Math.PI * 2);
      ctx.fill();
      // occasional sparkle
      const sp = (cn.t * 0.7) % 1;
      if (sp < 0.18) {
        const a = 1 - sp / 0.18;
        ctx.strokeStyle = "rgba(255,255,255," + a.toFixed(2) + ")";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(rx * 0.5 - 4, -8);
        ctx.lineTo(rx * 0.5 + 4, -8);
        ctx.moveTo(rx * 0.5, -12);
        ctx.lineTo(rx * 0.5, -4);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawBeetle(e: Enemy) {
      if (!e.alive && e.squish > 0.9) return;
      const cx = e.x + e.w / 2;
      const h = e.alive ? e.h : 7;
      const y = e.y + e.h - h;
      shadow(cx, e.y + e.h, e.w);
      if (e.alive) {
        // legs
        ctx.strokeStyle = "#23152f";
        ctx.lineWidth = 1.8;
        const dir = e.vx > 0 ? 1 : -1;
        for (let i = 0; i < 3; i++) {
          const lx = e.x + 6 + i * 7;
          const sw = Math.sin(e.ph + i * 2) * 2;
          ctx.beginPath();
          ctx.moveTo(lx, y + h - 4);
          ctx.lineTo(lx - 3 + sw * dir, y + h + 2);
          ctx.moveTo(lx, y + h - 4);
          ctx.lineTo(lx + 3 - sw * dir, y + h + 2);
          ctx.stroke();
        }
        // antennae
        ctx.lineWidth = 1.2;
        const hx = cx + dir * 9;
        ctx.beginPath();
        ctx.moveTo(hx, y + 6);
        ctx.quadraticCurveTo(hx + dir * 5, y - 2, hx + dir * 8, y - 1 + Math.sin(e.ph) * 1);
        ctx.moveTo(hx - dir * 3, y + 5);
        ctx.quadraticCurveTo(hx + dir * 1, y - 3, hx + dir * 3, y - 5);
        ctx.stroke();
      }
      // shell
      const sg = ctx.createRadialGradient(cx - e.w * 0.2, y + h * 0.2, 2, cx, y + h * 0.55, e.w * 0.62);
      sg.addColorStop(0, "#b48ae0");
      sg.addColorStop(0.35, "#7b4bb3");
      sg.addColorStop(0.8, "#4d2a7a");
      sg.addColorStop(1, "#2c1648");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(cx, y + h, e.w / 2, h, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      // rim light
      ctx.strokeStyle = "rgba(230,210,255,0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, y + h, e.w / 2 - 0.6, h - 0.6, 0, Math.PI * 1.1, Math.PI * 1.75);
      ctx.stroke();
      // shell split
      ctx.strokeStyle = "rgba(20,8,35,0.7)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, y + 1);
      ctx.lineTo(cx, y + h);
      ctx.stroke();
      // spots
      ctx.fillStyle = "rgba(30,12,50,0.55)";
      for (const [dx, dy] of [[-7, 0.55], [7, 0.55], [-5, 0.3], [5, 0.3]]) {
        ctx.beginPath();
        ctx.ellipse(cx + dx, y + h * dy, 2, Math.max(1, h * 0.1), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // gloss
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath();
      ctx.ellipse(cx - e.w * 0.2, y + h * 0.32, e.w * 0.14, Math.max(1, h * 0.12), -0.5, 0, Math.PI * 2);
      ctx.fill();
      if (e.alive) {
        // head
        const dir = e.vx > 0 ? 1 : -1;
        const hx = cx + dir * (e.w / 2 - 3);
        const hg = ctx.createRadialGradient(hx - 1, y + h - 8, 1, hx, y + h - 6, 6);
        hg.addColorStop(0, "#5a3a7a");
        hg.addColorStop(1, "#241236");
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(hx, y + h - 6, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f4f0e8";
        ctx.beginPath();
        ctx.arc(hx + dir * 1.5, y + h - 7.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#111";
        ctx.beginPath();
        ctx.arc(hx + dir * 2.3, y + h - 7.3, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawEnemy(e: Enemy) {
      if (e.kind === "beetle") drawBeetle(e);
      else if (e.kind === "frog") drawFrog(e);
      else if (e.kind === "hedgehog") drawHedgehog(e);
      else if (e.kind === "bat") drawBat(e);
      else drawWasp(e);
      if (e.alive && e.frozen > 0) {
        const a = Math.min(1, e.frozen) * 0.55;
        ctx.fillStyle = "rgba(190,235,255," + a.toFixed(2) + ")";
        rr(e.x - 3, e.y - 3, e.w + 6, e.h + 6, 5);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255," + (a + 0.2).toFixed(2) + ")";
        ctx.lineWidth = 1.5;
        rr(e.x - 3, e.y - 3, e.w + 6, e.h + 6, 5);
        ctx.stroke();
      }
    }

    function eye(x: number, y: number, r: number, dir: number) {
      ctx.fillStyle = "#f8f4ea";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#121212";
      ctx.beginPath();
      ctx.arc(x + dir * r * 0.35, y + r * 0.1, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    function deadFade(e: Enemy) {
      if (e.alive) return true;
      if (e.squish > 0.6) return false;
      ctx.globalAlpha = Math.max(0, 1 - e.squish / 0.6);
      return true;
    }

    function drawFrog(e: Enemy) {
      if (!deadFade(e)) return;
      const cx = e.x + e.w / 2, by = e.y + e.h;
      const dir = e.dir;
      const air = !e.grounded;
      shadow(cx, by, e.w);
      // back legs
      ctx.fillStyle = "#2f7a2c";
      ctx.beginPath();
      if (air) ctx.ellipse(cx - dir * 9, by - 2, 9, 3.5, dir * 0.5, 0, Math.PI * 2);
      else ctx.ellipse(cx - dir * 7, by - 5, 7, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      const bgd = ctx.createRadialGradient(cx - 3, by - 14, 2, cx, by - 8, 14);
      bgd.addColorStop(0, "#9fe06a");
      bgd.addColorStop(0.6, "#4ea83a");
      bgd.addColorStop(1, "#2a6a24");
      ctx.fillStyle = bgd;
      ctx.beginPath();
      ctx.ellipse(cx, by - 8, 12, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e8f0b0";
      ctx.beginPath();
      ctx.ellipse(cx + dir * 3, by - 4, 7, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(30,70,20,0.5)";
      for (const [dx, dy] of [[-5, -11], [1, -13], [-1, -7]]) {
        ctx.beginPath();
        ctx.arc(cx + dx * dir, by + dy, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#4ea83a";
      ctx.beginPath();
      ctx.arc(cx + dir * 4, by - 15, 4.5, 0, Math.PI * 2);
      ctx.arc(cx + dir * 10, by - 14, 4, 0, Math.PI * 2);
      ctx.fill();
      eye(cx + dir * 4, by - 16, 3, dir);
      eye(cx + dir * 10, by - 15, 2.6, dir);
      ctx.strokeStyle = "#1f4a1a";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 6, by - 8);
      ctx.quadraticCurveTo(cx + dir * 10, by - 6, cx + dir * 12, by - 9);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function drawHedgehog(e: Enemy) {
      if (!deadFade(e)) return;
      const cx = e.x + e.w / 2, by = e.y + e.h;
      const dir = e.vx > 0 ? 1 : -1;
      shadow(cx, by, e.w);
      // spikes
      ctx.fillStyle = "#3a2a1e";
      for (let k = 0; k < 11; k++) {
        const a = Math.PI * (1.05 + (k / 10) * 0.85);
        const ax = cx - dir * 2 + Math.cos(a) * 12, ay = by - 7 + Math.sin(a) * 10;
        ctx.beginPath();
        ctx.moveTo(ax - 2.5, ay + 1);
        ctx.lineTo(ax + Math.cos(a) * 7 - dir * 2, ay + Math.sin(a) * 7);
        ctx.lineTo(ax + 2.5, ay + 1);
        ctx.fill();
      }
      const hg = ctx.createRadialGradient(cx - 3, by - 13, 2, cx, by - 7, 15);
      hg.addColorStop(0, "#9a7a5a");
      hg.addColorStop(0.6, "#6a4e34");
      hg.addColorStop(1, "#3e2c1c");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.ellipse(cx - dir * 2, by - 7, 12, 9, 0, Math.PI, 0);
      ctx.lineTo(cx + 10, by - 2);
      ctx.lineTo(cx - 14, by - 2);
      ctx.fill();
      ctx.fillStyle = "#d8b890";
      ctx.beginPath();
      ctx.ellipse(cx + dir * 9, by - 6, 6, 4.5, dir * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1a1210";
      ctx.beginPath();
      ctx.arc(cx + dir * 15, by - 6, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + dir * 9, by - 8, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5a4030";
      const st = Math.sin(e.ph) * 2;
      ctx.fillRect(cx - 7 + st, by - 3, 3, 3);
      ctx.fillRect(cx + 4 - st, by - 3, 3, 3);
      ctx.globalAlpha = 1;
    }

    function drawBat(e: Enemy) {
      if (!deadFade(e)) return;
      const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
      const flap = Math.sin(g.time * 16 + e.bx);
      ctx.fillStyle = "#3a2d48";
      for (const sd of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + sd * 3, cy - 2);
        ctx.quadraticCurveTo(cx + sd * 10, cy - 10 - flap * 6, cx + sd * 17, cy - 4 - flap * 8);
        ctx.lineTo(cx + sd * 14, cy + 1 - flap * 3);
        ctx.lineTo(cx + sd * 11, cy - 1 - flap * 2);
        ctx.lineTo(cx + sd * 8, cy + 3 - flap);
        ctx.closePath();
        ctx.fill();
      }
      const bg = ctx.createRadialGradient(cx - 1, cy - 2, 1, cx, cy, 8);
      bg.addColorStop(0, "#7a6890");
      bg.addColorStop(1, "#2a2036");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 6, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy - 5);
      ctx.lineTo(cx - 4, cy - 11);
      ctx.lineTo(cx - 1, cy - 6);
      ctx.moveTo(cx + 5, cy - 5);
      ctx.lineTo(cx + 4, cy - 11);
      ctx.lineTo(cx + 1, cy - 6);
      ctx.fill();
      ctx.fillStyle = "#ffcf5a";
      ctx.beginPath();
      ctx.arc(cx - 2.3 + e.dir, cy - 2, 1.4, 0, Math.PI * 2);
      ctx.arc(cx + 2.3 + e.dir, cy - 2, 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    function drawWasp(e: Enemy) {
      if (!deadFade(e)) return;
      const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
      const dir = e.dir;
      const flap = Math.abs(Math.sin(g.time * 30));
      ctx.fillStyle = "rgba(225,240,255,0.7)";
      ctx.beginPath();
      ctx.ellipse(cx - dir * 2, cy - 8, 6, 3 + flap * 2, -0.4 * dir, 0, Math.PI * 2);
      ctx.ellipse(cx + dir * 3, cy - 8, 5, 2.5 + flap * 2, 0.4 * dir, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx - dir * 4, cy + 1, 8, 6, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#f2c21a";
      ctx.fillRect(cx - 14, cy - 6, 20, 14);
      ctx.fillStyle = "#1e1a12";
      for (let k = 0; k < 3; k++) ctx.fillRect(cx - dir * (k * 5 + 1) - 1.5, cy - 6, 3, 14);
      ctx.restore();
      ctx.fillStyle = "#1e1a12";
      ctx.beginPath();
      ctx.moveTo(cx - dir * 12, cy + 1);
      ctx.lineTo(cx - dir * 16, cy + 3);
      ctx.lineTo(cx - dir * 11, cy + 4);
      ctx.fill();
      ctx.fillStyle = "#3a3020";
      ctx.beginPath();
      ctx.arc(cx + dir * 6, cy - 1, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c83a2a";
      ctx.beginPath();
      ctx.arc(cx + dir * 8, cy - 2, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    function drawShot(q: Shot) {
      const k = q.kind;
      if (k === 0) {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.t * 12);
        const cg = ctx.createRadialGradient(-1, -1, 0.5, 0, 0, 6);
        cg.addColorStop(0, "#c08a50");
        cg.addColorStop(1, "#5a3618");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(0, 0, 4, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(40,20,8,0.6)";
        ctx.lineWidth = 0.8;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(-4, i * 2.5);
          ctx.lineTo(4, i * 2.5 + 1);
          ctx.stroke();
        }
        ctx.restore();
      } else if (k === 1) {
        const fg = ctx.createRadialGradient(q.x, q.y, 1, q.x, q.y, 11);
        fg.addColorStop(0, "#fff6c0");
        fg.addColorStop(0.35, "#ffb030");
        fg.addColorStop(0.7, "rgba(240,80,20,0.75)");
        fg.addColorStop(1, "rgba(200,40,10,0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 11, 0, Math.PI * 2);
        ctx.fill();
      } else if (k === 2) {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.t * 6);
        ctx.strokeStyle = "#e8f8ff";
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          ctx.rotate(Math.PI / 3);
          ctx.beginPath();
          ctx.moveTo(-7, 0);
          ctx.lineTo(7, 0);
          ctx.stroke();
        }
        ctx.restore();
        const ig = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 10);
        ig.addColorStop(0, "rgba(160,220,255,0.7)");
        ig.addColorStop(1, "rgba(120,200,255,0)");
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 10, 0, Math.PI * 2);
        ctx.fill();
      } else if (k === 3) {
        const len = 30;
        const dir = q.vx > 0 ? 1 : -1;
        ctx.strokeStyle = "rgba(255,240,140,0.5)";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(q.x - dir * len, q.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
        ctx.strokeStyle = "#fffbe0";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const xx = q.x - dir * (len * i) / 6;
          const yy = q.y + (i % 2 ? -4 : 4) * (i === 0 ? 0 : 1);
          if (i === 0) ctx.moveTo(xx, yy);
          else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
      } else if (k === 4) {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.t * 10);
        ctx.fillStyle = "#e7a8ff";
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rr2 = i % 2 ? 3 : 7.5;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          if (i === 0) ctx.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
          else ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(0, 0, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const dir = q.vx > 0 ? 1 : -1;
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.scale(dir, 1);
        ctx.fillStyle = "#f6f1e4";
        ctx.beginPath();
        ctx.ellipse(-6, 0, 9, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#a89880";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(4, 0);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawWings(cx: number, cy: number, face: number) {
      const flap = g.onGround ? 0.2 : Math.sin(g.time * 14);
      for (const sd of [-1, 1]) {
        ctx.save();
        ctx.translate(cx - face * 4, cy);
        ctx.scale(sd === face ? 0.8 : 1, 1);
        ctx.rotate(-face * 0.4 - flap * 0.35);
        const wg = ctx.createLinearGradient(0, 0, -face * 26, -18);
        wg.addColorStop(0, "#ffffff");
        wg.addColorStop(1, "#d8d0c0");
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(-face * 14, -22, -face * 28, -16);
        ctx.lineTo(-face * 24, -10);
        ctx.lineTo(-face * 27, -7);
        ctx.lineTo(-face * 20, -3);
        ctx.lineTo(-face * 22, 1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(120,110,90,0.5)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawFox(x: number, y: number, w: number, h: number, face: number, t: number, air: boolean) {
      ctx.save();
      ctx.translate(x + w / 2, y + h);
      ctx.scale(face, 1);
      const sq = g.squash;
      const moving = Math.abs(g.vx) > 10 && !air;
      const bob = air ? 0 : moving ? Math.abs(Math.sin(t)) * 1.4 : Math.sin(g.time * 2.2) * 0.6;
      ctx.translate(0, -bob);
      ctx.scale(1 + sq * 0.12, 1 - sq * 0.14);

      // tail
      const sway = Math.sin(g.time * (moving ? 9 : 2.5)) * 0.12 + (air ? -0.25 : 0);
      ctx.save();
      ctx.translate(-w * 0.35, -h * 0.42);
      ctx.rotate(-0.55 + sway);
      const tg = ctx.createLinearGradient(0, 0, -w * 1.05, 0);
      tg.addColorStop(0, "#b9531c");
      tg.addColorStop(0.5, "#e2762c");
      tg.addColorStop(1, "#f39a4c");
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.12);
      ctx.bezierCurveTo(-w * 0.5, -h * 0.42, -w * 1.0, -h * 0.3, -w * 1.15, -h * 0.02);
      ctx.bezierCurveTo(-w * 1.05, h * 0.22, -w * 0.45, h * 0.2, 0, h * 0.12);
      ctx.closePath();
      ctx.fill();
      // tail fur strands shading
      ctx.strokeStyle = "rgba(120,50,15,0.25)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(-w * (0.3 + i * 0.12), -h * 0.2);
        ctx.quadraticCurveTo(-w * (0.45 + i * 0.12), -h * 0.02, -w * (0.35 + i * 0.14), h * 0.12);
        ctx.stroke();
      }
      ctx.fillStyle = "#fbf3e6";
      ctx.beginPath();
      ctx.moveTo(-w * 0.92, -h * 0.2);
      ctx.bezierCurveTo(-w * 1.08, -h * 0.14, -w * 1.18, -h * 0.04, -w * 1.15, -h * 0.02);
      ctx.bezierCurveTo(-w * 1.08, h * 0.16, -w * 0.95, h * 0.2, -w * 0.84, h * 0.17);
      ctx.bezierCurveTo(-w * 0.9, h * 0.02, -w * 0.9, -h * 0.08, -w * 0.92, -h * 0.2);
      ctx.fill();
      ctx.restore();

      // legs
      const stride = air ? 0 : moving ? Math.sin(t) : 0;
      const legPhase = air ? 1 : 0;
      const drawLeg = (lx: number, sw: number, back: boolean, lift: number) => {
        const lg = ctx.createLinearGradient(lx - 3, 0, lx + 3, 0);
        if (back) {
          lg.addColorStop(0, "#8e3f14");
          lg.addColorStop(1, "#b8581d");
        } else {
          lg.addColorStop(0, "#c8601f");
          lg.addColorStop(1, "#ee8a3c");
        }
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(lx - 3.2 + sw * 0.3, -h * 0.34);
        ctx.lineTo(lx + 3.2 + sw * 0.3, -h * 0.34);
        ctx.lineTo(lx + 2.8 + sw, -4 - lift);
        ctx.lineTo(lx - 2.6 + sw, -4 - lift);
        ctx.closePath();
        ctx.fill();
        // dark sock and paw
        ctx.fillStyle = back ? "#2a1a12" : "#3a2418";
        ctx.beginPath();
        ctx.moveTo(lx - 2.7 + sw, -8 - lift);
        ctx.lineTo(lx + 2.9 + sw, -8 - lift);
        ctx.lineTo(lx + 3.4 + sw, -1.5 - lift);
        ctx.quadraticCurveTo(lx + 4.2 + sw, -lift, lx + 1 + sw, -lift);
        ctx.lineTo(lx - 3 + sw, -lift);
        ctx.closePath();
        ctx.fill();
      };
      drawLeg(-w * 0.2, stride * 4.5, true, air ? 3 : Math.max(0, stride) * 2);
      drawLeg(w * 0.2, -stride * 4.5, true, air ? 2 : Math.max(0, -stride) * 2);

      // body
      const bg = ctx.createRadialGradient(w * 0.05, -h * 0.62, 2, 0, -h * 0.4, w * 0.62);
      bg.addColorStop(0, "#f7a55a");
      bg.addColorStop(0.45, "#ec8438");
      bg.addColorStop(0.85, "#cf6522");
      bg.addColorStop(1, "#a84c16");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-w * 0.46, -h * 0.36);
      ctx.bezierCurveTo(-w * 0.56, -h * 0.66, -w * 0.2, -h * 0.74, w * 0.1, -h * 0.68);
      ctx.bezierCurveTo(w * 0.42, -h * 0.64, w * 0.5, -h * 0.42, w * 0.4, -h * 0.28);
      ctx.bezierCurveTo(w * 0.2, -h * 0.2, -w * 0.25, -h * 0.2, -w * 0.46, -h * 0.36);
      ctx.closePath();
      ctx.fill();
      // fur texture on back
      ctx.strokeStyle = "rgba(140,60,18,0.22)";
      ctx.lineWidth = 0.9;
      for (let i = 0; i < 5; i++) {
        const fx = -w * 0.35 + i * w * 0.14;
        ctx.beginPath();
        ctx.moveTo(fx, -h * 0.64);
        ctx.lineTo(fx - 2, -h * 0.56);
        ctx.stroke();
      }
      // cream chest / belly
      const cg = ctx.createLinearGradient(0, -h * 0.5, 0, -h * 0.2);
      cg.addColorStop(0, "#fff6e8");
      cg.addColorStop(1, "#e9d3b6");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(w * 0.02, -h * 0.5);
      ctx.bezierCurveTo(w * 0.3, -h * 0.52, w * 0.4, -h * 0.36, w * 0.3, -h * 0.25);
      ctx.bezierCurveTo(w * 0.12, -h * 0.22, -w * 0.02, -h * 0.3, w * 0.02, -h * 0.5);
      ctx.fill();

      // front legs
      drawLeg(-w * 0.1, -stride * 4.5, false, air ? 4 : Math.max(0, -stride) * 2);
      drawLeg(w * 0.27, stride * 4.5, false, air ? 1 : Math.max(0, stride) * 2);
      void legPhase;

      // neck
      ctx.fillStyle = "#e57a2e";
      ctx.beginPath();
      ctx.moveTo(w * 0.05, -h * 0.6);
      ctx.lineTo(w * 0.34, -h * 0.66);
      ctx.lineTo(w * 0.3, -h * 0.9);
      ctx.lineTo(w * 0.02, -h * 0.82);
      ctx.closePath();
      ctx.fill();

      // scarf
      const sc = ctx.createLinearGradient(0, -h * 0.72, 0, -h * 0.58);
      sc.addColorStop(0, "#3cc4bc");
      sc.addColorStop(0.5, "#1fa7a0");
      sc.addColorStop(1, "#137872");
      ctx.fillStyle = sc;
      ctx.beginPath();
      ctx.moveTo(-w * 0.12, -h * 0.7);
      ctx.quadraticCurveTo(w * 0.12, -h * 0.62, w * 0.36, -h * 0.7);
      ctx.lineTo(w * 0.37, -h * 0.6);
      ctx.quadraticCurveTo(w * 0.12, -h * 0.52, -w * 0.13, -h * 0.6);
      ctx.closePath();
      ctx.fill();
      // scarf tail fluttering behind
      const flut = Math.sin(g.time * (moving ? 14 : 3)) * 2.5 + (moving ? 2 : 0);
      ctx.fillStyle = "#178a84";
      ctx.beginPath();
      ctx.moveTo(-w * 0.1, -h * 0.64);
      ctx.quadraticCurveTo(-w * 0.3, -h * 0.6 + flut, -w * 0.46, -h * 0.5 + flut * 1.4);
      ctx.lineTo(-w * 0.42, -h * 0.42 + flut * 1.4);
      ctx.quadraticCurveTo(-w * 0.26, -h * 0.52 + flut, -w * 0.06, -h * 0.56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(-w * 0.05, -h * 0.67, w * 0.3, 1.2);

      // head
      const hy = -h * 0.98;
      const hx = w * 0.2;
      // ears
      const ear = (ex: number, lean: number, back: boolean) => {
        ctx.fillStyle = back ? "#b8561c" : "#e07a30";
        ctx.beginPath();
        ctx.moveTo(ex - w * 0.12, hy - h * 0.12);
        ctx.quadraticCurveTo(ex - w * 0.08 + lean, hy - h * 0.42, ex + lean * 1.4, hy - h * 0.5);
        ctx.quadraticCurveTo(ex + w * 0.1 + lean, hy - h * 0.34, ex + w * 0.13, hy - h * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = back ? "#5a2c1c" : "#3b2218";
        ctx.beginPath();
        ctx.moveTo(ex - w * 0.06, hy - h * 0.15);
        ctx.quadraticCurveTo(ex - w * 0.03 + lean, hy - h * 0.36, ex + lean * 1.2, hy - h * 0.42);
        ctx.quadraticCurveTo(ex + w * 0.06 + lean, hy - h * 0.3, ex + w * 0.07, hy - h * 0.14);
        ctx.closePath();
        ctx.fill();
        if (!back) {
          ctx.fillStyle = "rgba(240,200,180,0.55)";
          ctx.beginPath();
          ctx.moveTo(ex - w * 0.02, hy - h * 0.17);
          ctx.lineTo(ex + lean, hy - h * 0.34);
          ctx.lineTo(ex + w * 0.04, hy - h * 0.17);
          ctx.closePath();
          ctx.fill();
        }
      };
      ear(hx - w * 0.2, -w * 0.06, true);
      ear(hx + w * 0.16, w * 0.03, false);

      const hg = ctx.createRadialGradient(hx - w * 0.05, hy - h * 0.06, 2, hx, hy, w * 0.42);
      hg.addColorStop(0, "#f9ab60");
      hg.addColorStop(0.55, "#ee8639");
      hg.addColorStop(1, "#c25c1c");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(hx - w * 0.34, hy + h * 0.02);
      ctx.bezierCurveTo(hx - w * 0.36, hy - h * 0.26, hx + w * 0.2, hy - h * 0.3, hx + w * 0.3, hy - h * 0.08);
      ctx.bezierCurveTo(hx + w * 0.34, hy + h * 0.02, hx + w * 0.26, hy + h * 0.16, hx + w * 0.1, hy + h * 0.18);
      // cheek fluff
      ctx.bezierCurveTo(hx - w * 0.02, hy + h * 0.2, hx - w * 0.12, hy + h * 0.26, hx - w * 0.2, hy + h * 0.18);
      ctx.bezierCurveTo(hx - w * 0.3, hy + h * 0.18, hx - w * 0.34, hy + h * 0.12, hx - w * 0.34, hy + h * 0.02);
      ctx.fill();
      // muzzle
      ctx.fillStyle = "#fdf4e6";
      ctx.beginPath();
      ctx.moveTo(hx + w * 0.06, hy - h * 0.02);
      ctx.quadraticCurveTo(hx + w * 0.3, hy - h * 0.04, hx + w * 0.52, hy + h * 0.05);
      ctx.quadraticCurveTo(hx + w * 0.56, hy + h * 0.1, hx + w * 0.46, hy + h * 0.14);
      ctx.quadraticCurveTo(hx + w * 0.22, hy + h * 0.2, hx + w * 0.04, hy + h * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(200,170,140,0.35)";
      ctx.beginPath();
      ctx.ellipse(hx + w * 0.28, hy + h * 0.15, w * 0.16, h * 0.025, 0, 0, Math.PI * 2);
      ctx.fill();
      // nose
      const ng = ctx.createRadialGradient(hx + w * 0.48, hy + h * 0.04, 0.5, hx + w * 0.5, hy + h * 0.06, 3.5);
      ng.addColorStop(0, "#5a4038");
      ng.addColorStop(1, "#1a100c");
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.ellipse(hx + w * 0.5, hy + h * 0.06, 3, 2.3, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath();
      ctx.arc(hx + w * 0.48, hy + h * 0.045, 0.8, 0, Math.PI * 2);
      ctx.fill();
      // mouth
      ctx.strokeStyle = "rgba(60,35,25,0.7)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(hx + w * 0.49, hy + h * 0.09);
      ctx.quadraticCurveTo(hx + w * 0.42, hy + h * 0.15, hx + w * 0.32, hy + h * 0.12);
      ctx.stroke();
      // eye
      const blink = (g.time % 3.7) < 0.12;
      const ex = hx + w * 0.12, ey = hy - h * 0.02;
      if (blink) {
        ctx.strokeStyle = "#2a1a12";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(ex - 3, ey);
        ctx.quadraticCurveTo(ex, ey + 1.5, ex + 3, ey);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#fdf8f0";
        ctx.beginPath();
        ctx.ellipse(ex, ey, 3.6, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        const ig = ctx.createRadialGradient(ex + 0.6, ey, 0.5, ex + 0.8, ey, 2.6);
        ig.addColorStop(0, "#d9a24a");
        ig.addColorStop(0.6, "#8a5a1e");
        ig.addColorStop(1, "#3a2410");
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.arc(ex + 0.8, ey + 0.2, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0d0806";
        ctx.beginPath();
        ctx.ellipse(ex + 0.9, ey + 0.2, 1.2, 1.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(ex + 0.1, ey - 1, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      // brow marking
      ctx.strokeStyle = "rgba(90,40,15,0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ex - 3.5, ey - 4.5);
      ctx.quadraticCurveTo(ex, ey - 6, ex + 3.5, ey - 4.5);
      ctx.stroke();
      // whiskers
      ctx.strokeStyle = "rgba(255,250,240,0.55)";
      ctx.lineWidth = 0.6;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(hx + w * 0.36, hy + h * 0.09 + i * 1.2);
        ctx.lineTo(hx + w * 0.62, hy + h * 0.04 + i * 3);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawFlag() {
      const gy = (goalRow + 1) * T;
      const poleTop = gy - 7 * T;
      shadow(goalX, gy, 14);
      const pg = ctx.createLinearGradient(goalX - 3, 0, goalX + 3, 0);
      pg.addColorStop(0, "#8d939c");
      pg.addColorStop(0.4, "#f2f4f6");
      pg.addColorStop(1, "#6d737c");
      ctx.fillStyle = pg;
      ctx.fillRect(goalX - 2.5, poleTop, 5, 7 * T);
      const bg = ctx.createRadialGradient(goalX - 2, poleTop - 2, 1, goalX, poleTop, 7);
      bg.addColorStop(0, "#fff4b8");
      bg.addColorStop(1, "#d9a020");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(goalX, poleTop, 6.5, 0, Math.PI * 2);
      ctx.fill();
      // waving cloth drawn as strips
      const done = g.phase === "clear" || g.phase === "won";
      const top = poleTop + 8 + (done ? 10 : 0);
      const strips = 14;
      const len = 56;
      ctx.beginPath();
      for (let i = 0; i <= strips; i++) {
        const u = i / strips;
        const xx = goalX - 2 - u * len;
        const yy = top + u * 16 + Math.sin(g.time * 5 - u * 5) * (1 + u * 3.5);
        if (i === 0) ctx.moveTo(xx, yy);
        else ctx.lineTo(xx, yy);
      }
      for (let i = strips; i >= 0; i--) {
        const u = i / strips;
        const xx = goalX - 2 - u * len;
        const yy = top + 34 - u * 16 + Math.sin(g.time * 5 - u * 5) * (1 + u * 3.5);
        ctx.lineTo(xx, yy);
      }
      ctx.closePath();
      const fg = ctx.createLinearGradient(goalX - len, 0, goalX, 0);
      fg.addColorStop(0, "#137872");
      fg.addColorStop(0.5, "#1fa7a0");
      fg.addColorStop(1, "#35bdb5");
      ctx.fillStyle = fg;
      ctx.fill();
      ctx.save();
      ctx.clip();
      for (let i = 0; i < strips; i += 2) {
        const u = (i + 0.5) / strips;
        ctx.fillStyle = "rgba(0,0,0,0.08)";
        ctx.fillRect(goalX - 2 - u * len - 2, top - 10, 4, 60);
      }
      ctx.restore();
      const wave = Math.sin(g.time * 5 - 2.5) * 2.5;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(goalX - 26, top + 17 + wave, 4.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e2762c";
      ctx.beginPath();
      ctx.moveTo(goalX - 30, top + 13 + wave);
      ctx.lineTo(goalX - 29, top + 9 + wave);
      ctx.lineTo(goalX - 27, top + 13 + wave);
      ctx.fill();
    }

    function drawWeather(W: number, H: number, th: Theme) {
      if (th.fx === "snow") {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        for (let i = 0; i < 70; i++) {
          const sp = 25 + rnd(i * 1.3) * 35;
          const x = (((rnd(i * 7.1) * (W + 40) + Math.sin(g.time + i) * 12 - g.cam * 0.3) % (W + 40)) + W + 40) % (W + 40) - 20;
          const y = ((rnd(i * 3.3) * H + g.time * sp) % H);
          ctx.beginPath();
          ctx.arc(x, y, 1 + rnd(i) * 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (th.fx === "leaves") {
        for (let i = 0; i < 18; i++) {
          const x = (((rnd(i * 5.1) * (W + 40) + Math.sin(g.time * 0.8 + i) * 30 - g.cam * 0.4 - g.time * 20) % (W + 40)) + W + 40) % (W + 40) - 20;
          const y = ((rnd(i * 2.9) * H + g.time * (30 + rnd(i) * 25)) % H);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(g.time * 2 + i);
          ctx.fillStyle = i % 3 === 0 ? "#d8602a" : i % 3 === 1 ? "#e8a23a" : "#a8401e";
          ctx.beginPath();
          ctx.ellipse(0, 0, 4.5, 2.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (th.fx === "embers") {
        for (let i = 0; i < 22; i++) {
          const x = (((rnd(i * 4.7) * (W + 40) - g.cam * 0.5 + Math.sin(g.time + i) * 10) % (W + 40)) + W + 40) % (W + 40) - 20;
          const y = H - ((rnd(i * 6.1) * H + g.time * (18 + rnd(i) * 20)) % H);
          ctx.fillStyle = "rgba(255," + (150 + Math.floor(rnd(i) * 80)) + ",80," + (0.4 + 0.4 * Math.sin(g.time * 3 + i)).toFixed(2) + ")";
          ctx.fillRect(x, y, 2, 2);
        }
      } else if (th.fx === "fog") {
        for (let k = 0; k < 3; k++) {
          const y = H * (0.55 + k * 0.12);
          const fg2 = ctx.createLinearGradient(0, y - 40, 0, y + 40);
          fg2.addColorStop(0, "rgba(220,215,230,0)");
          fg2.addColorStop(0.5, "rgba(220,215,230," + (0.16 + 0.05 * Math.sin(g.time * 0.5 + k)).toFixed(2) + ")");
          fg2.addColorStop(1, "rgba(220,215,230,0)");
          ctx.fillStyle = fg2;
          ctx.fillRect(0, y - 40, W, 80);
        }
      }
    }

    function draw() {
      const dpr = g.dpr || 1;
      const s = viewScale();
      const W = g.viewW, H = g.viewH;
      const th = THEMES[LEVELS[g.level].theme];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const worldH = ROWS * T;
      const offY = H - worldH * s;
      drawBackground(W, H, worldH, s, offY, th);

      ctx.save();
      ctx.translate(0, offY);
      ctx.scale(s, s);

      // foreground bushes behind terrain, parallax
      ctx.save();
      const bushOff = g.cam * 0.55;
      ctx.fillStyle = th.near[1];
      ctx.globalAlpha = 0.9;
      for (let i = -1; i < Math.ceil((W / s) / 70) + 3; i++) {
        const idx = Math.floor(bushOff / 70) + i;
        const bx = idx * 70 - bushOff + rnd(idx * 4.1) * 30;
        const by = worldH - 2 * T + 4;
        const br = 16 + rnd(idx * 2.7) * 12;
        ctx.beginPath();
        ctx.ellipse(bx, by, br * 1.4, br * 0.7, 0, Math.PI, 0);
        ctx.ellipse(bx + br, by, br, br * 0.55, 0, Math.PI, 0);
        ctx.fill();
      }
      ctx.restore();

      ctx.translate(-g.cam, 0);
      const cStart = Math.max(0, Math.floor(g.cam / T) - 1), cEnd = Math.min(COLS - 1, Math.ceil((g.cam + W / s) / T) + 1);

      // pits: dark depth below the ground line
      for (let c = cStart; c <= cEnd; c++) {
        if (MAP[12][c] !== "#") {
          const pg = ctx.createLinearGradient(0, 12 * T, 0, worldH);
          pg.addColorStop(0, th.night ? "#05080f" : "#2a1c14");
          pg.addColorStop(1, th.night ? "#0b1220" : "#4a3426");
          ctx.fillStyle = pg;
          ctx.fillRect(c * T, 12 * T, T + 0.5, 2 * T);
        }
      }

      for (let r = 0; r < ROWS; r++) {
        let c = cStart;
        while (c <= cEnd) {
          const t = MAP[r][c];
          if (t === "#") drawGroundTile(c, r, th);
          else if (t === "=") {
            let c1 = c;
            while (c1 + 1 < COLS && MAP[r][c1 + 1] === "=") c1++;
            drawPlatformRun(c, c1, r, th);
            c = c1;
          }
          c++;
        }
      }
      for (const b of g.boxes) if (b.c >= cStart - 1 && b.c <= cEnd + 1) drawBox(b);

      drawFlag();

      g.coins.forEach((cn) => {
        if (!cn.got) drawCoin(cn);
      });
      g.enemies.forEach(drawEnemy);
      for (const q of g.shots) drawShot(q);

      const fx = g.px + g.pw / 2;
      shadow(fx, g.py + g.ph, g.pw + 8);

      // glödkraft aura
      if (g.power > 0) {
        const flick = 0.5 + 0.5 * Math.sin(g.time * 14);
        const fade = g.power < 2 ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(g.time * 18)) : 1;
        const ag = ctx.createRadialGradient(fx, g.py + g.ph / 2, 6, fx, g.py + g.ph / 2, 34);
        ag.addColorStop(0, "rgba(255,220,120," + (0.55 * fade).toFixed(2) + ")");
        ag.addColorStop(0.6, "rgba(255,150,40," + (0.3 * fade).toFixed(2) + ")");
        ag.addColorStop(1, "rgba(255,120,20,0)");
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(fx, g.py + g.ph / 2, 34 + flick * 3, 0, Math.PI * 2);
        ctx.fill();
      }

      const blink = g.inv > 0 && Math.floor(g.inv * 12) % 2 === 0;
      if (!blink && g.fx === 5) drawWings(fx, g.py + 12, g.face);
      if (!blink && g.fx > 0 && g.fx !== 5) {
        const eg = ctx.createRadialGradient(fx, g.py + g.ph / 2, 4, fx, g.py + g.ph / 2, 26);
        eg.addColorStop(0, "rgba(255,255,255,0)");
        eg.addColorStop(0.7, FX_COLORS[g.fx] + "44");
        eg.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(fx, g.py + g.ph / 2, 26, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!blink) drawFox(g.px, g.py, g.pw, g.ph + 6, g.face, g.walk, !g.onGround);

      // reward pops from boxes (visual only, reward already given)
      for (const p of g.pops) {
        const k = p.t / 0.7;
        const py = p.y - 8 - Math.sin(Math.min(1, k * 1.3) * Math.PI) * 26 - k * 6;
        ctx.globalAlpha = 1 - k * k;
        if (p.power) {
          const rg = ctx.createRadialGradient(p.x, py, 1, p.x, py, 16);
          rg.addColorStop(0, "rgba(255,240,180,0.95)");
          rg.addColorStop(0.5, "rgba(255,160,50,0.7)");
          rg.addColorStop(1, "rgba(255,120,20,0)");
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(p.x, py, 16, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const rx = 8 * (0.3 + 0.7 * Math.abs(Math.cos(p.t * 14)));
          const cg = ctx.createLinearGradient(p.x - rx, py, p.x + rx, py);
          cg.addColorStop(0, "#fff3b0");
          cg.addColorStop(1, "#e09a14");
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.ellipse(p.x, py, rx, 9, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      for (const r of g.rings) {
        const k = r.t / 0.6;
        ctx.strokeStyle = "rgba(255,190,80," + (1 - k).toFixed(2) + ")";
        ctx.lineWidth = 4 * (1 - k) + 1;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 10 + k * 60, 0, Math.PI * 2);
        ctx.stroke();
      }

      // particles
      for (const p of g.parts) {
        const a = Math.max(0, p.life / p.max);
        ctx.globalAlpha = Math.min(1, a);
        if (p.kind === 2) {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 1) {
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1.4 - a * 0.4), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      if (g.msgT > 0 && g.msg) {
        ctx.font = "bold 16px system-ui, sans-serif";
        ctx.textAlign = "center";
        const mw = W / s - 24;
        if (ctx.measureText(g.msg).width > mw) ctx.font = "bold " + Math.max(9, Math.floor((16 * mw) / ctx.measureText(g.msg).width)) + "px system-ui, sans-serif";
        const half = ctx.measureText(g.msg).width / 2 + 8;
        const mx = Math.max(g.cam + half, Math.min(g.px + g.pw / 2, g.cam + W / s - half));
        const my = Math.max(g.py - 22 - (1.2 - Math.min(1.2, g.msgT)) * 8, 80 / s);
        ctx.lineWidth = 4;
        ctx.strokeStyle = "rgba(20,12,6,0.65)";
        ctx.strokeText(g.msg, mx, my);
        ctx.fillStyle = g.msg.indexOf("Glöd") === 0 ? "#ffd27a" : "#fff";
        ctx.fillText(g.msg, mx, my);
      }

      // level banner
      if (g.banner > 0 && g.phase === "play") {
        const a = Math.min(1, g.banner / 0.4);
        ctx.globalAlpha = a;
        const cxm = g.cam + W / s / 2;
        const cym = (H / s) * 0.3 - offY / s;
        ctx.font = "bold 22px system-ui, sans-serif";
        ctx.textAlign = "center";
        const label = "Nivå " + (g.level + 1) + " · " + LEVELS[g.level].name;
        const maxW = W / s - 48;
        if (ctx.measureText(label).width > maxW) ctx.font = "bold " + Math.max(11, Math.floor((22 * maxW) / ctx.measureText(label).width)) + "px system-ui, sans-serif";
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = "rgba(15,20,30,0.55)";
        rr(cxm - tw / 2 - 14, cym - 22, tw + 28, 34, 12);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.fillText(label, cxm, cym + 2);
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      // subtle vignette
      const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, th.night ? "rgba(0,0,0,0.45)" : "rgba(10,15,25,0.22)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);

      drawWeather(W, H, th);
      // night: soft moonlight tint already in palette; fireflies
      if (th.night) {
        for (let i = 0; i < 14; i++) {
          const fxp = ((rnd(i * 9.3) * (W + 200) + Math.sin(g.time * 0.6 + i) * 20 - g.cam * 0.7 * s) % (W + 200) + W + 200) % (W + 200) - 100;
          const fyp = offY + (worldH - 2 * T - 30 - rnd(i * 3.7) * 120) * s + Math.cos(g.time * 0.8 + i * 2) * 8;
          const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(g.time * 2.5 + i * 1.7));
          const fg = ctx.createRadialGradient(fxp, fyp, 0, fxp, fyp, 7);
          fg.addColorStop(0, "rgba(230,255,150," + a.toFixed(2) + ")");
          fg.addColorStop(1, "rgba(200,255,120,0)");
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(fxp, fyp, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(240, stage.clientWidth);
      const h = Math.max(200, stage.clientHeight);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      g.viewW = w;
      g.viewH = h;
      g.dpr = dpr;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    apiRef.current = {
      begin: () => begin(),
      restart: () => restart(),
      next: () => nextLevel(),
      select: (lv: number) => select(lv),
      press: (k: BtnKey, down: boolean) => {
        if (k === "shoot") {
          if (down) {
            if (g.phase === "play") input.shootBuf = 0.12;
            begin();
          }
          return;
        }
        if (k === "jump") {
          if (down && !input.jumpHeld) {
            input.jumpBuf = 0.15;
            begin();
          }
          input.jumpHeld = down;
        } else {
          input[k] = down;
          if (down) begin();
        }
      },
    };

    let jumpKey = false;
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === "ArrowLeft" || k === "a" || k === "A") {
        input.left = true;
        begin();
        e.preventDefault();
      }
      if (k === "ArrowRight" || k === "d" || k === "D") {
        input.right = true;
        begin();
        e.preventDefault();
      }
      if (k === "ArrowUp" || k === " " || k === "w" || k === "W") {
        if (!jumpKey) {
          input.jumpBuf = 0.15;
          if (g.phase === "over" || g.phase === "won") restart();
          else if (g.phase === "clear") nextLevel();
        }
        jumpKey = true;
        input.jumpHeld = true;
        begin();
        e.preventDefault();
      }
      if ((k === "x" || k === "X" || k === "f" || k === "F") && !e.repeat) {
        if (g.phase === "play") input.shootBuf = 0.12;
        begin();
        e.preventDefault();
      }
      if (k === "Enter") {
        if (g.phase === "over" || g.phase === "won") restart();
        else if (g.phase === "clear") nextLevel();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === "ArrowLeft" || k === "a" || k === "A") input.left = false;
      if (k === "ArrowRight" || k === "d" || k === "D") input.right = false;
      if (k === "ArrowUp" || k === " " || k === "w" || k === "W") {
        jumpKey = false;
        input.jumpHeld = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    let raf = 0;
    let last = performance.now();
    let shown = "";
    const loop = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      update(dt / 2);
      update(dt / 2);
      draw();
      const pw = Math.ceil(g.power);
      const fxs = Math.ceil(g.fxT);
      const key = g.phase + ":" + g.score + ":" + g.coinCount + ":" + g.lives + ":" + g.best + ":" + g.level + ":" + pw + ":" + g.fx + ":" + fxs + ":" + unlocked;
      if (key !== shown) {
        shown = key;
        setUi({ phase: g.phase, score: g.score, coins: g.coinCount, lives: g.lives, best: g.best, level: g.level, power: pw, levelName: LEVELS[g.level].name, fx: g.fx, fxT: fxs, unlocked });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      apiRef.current = null;
    };
  }, []);

  const btnDown = (k: BtnKey) => (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    ptrs.current[k][e.pointerId] = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    apiRef.current?.press(k, true);
    setHeld((h) => (h[k] ? h : { ...h, [k]: true }));
  };
  const btnUp = (k: BtnKey) => (e: PointerEvent<HTMLButtonElement>) => {
    delete ptrs.current[k][e.pointerId];
    const on = Object.keys(ptrs.current[k]).length > 0;
    if (!on) apiRef.current?.press(k, false);
    setHeld((h) => (h[k] === on ? h : { ...h, [k]: on }));
  };

  const dirBtn = (k: BtnKey, label: string, aria: string) => (
    <button
      type="button"
      aria-label={aria}
      onPointerDown={btnDown(k)}
      onPointerUp={btnUp(k)}
      onPointerCancel={btnUp(k)}
      onLostPointerCapture={btnUp(k)}
      onContextMenu={(e: { preventDefault: () => void }) => e.preventDefault()}
      style={{
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: "50%",
        width: k === "jump" ? 84 : k === "shoot" ? 70 : 66,
        height: k === "jump" ? 84 : k === "shoot" ? 70 : 66,
        fontSize: k === "jump" ? 17 : k === "shoot" ? 14 : 28,
        fontWeight: 800,
        color: "#fff",
        background:
          k === "shoot"
            ? held.shoot
              ? "radial-gradient(circle at 35% 30%, #ff8a7a, #c83a2a 70%)"
              : "radial-gradient(circle at 35% 30%, #ff7a6a, #b8301f 70%)"
            : k === "jump"
            ? held.jump
              ? "radial-gradient(circle at 35% 30%, #ffc06a, #e8871a 70%)"
              : "radial-gradient(circle at 35% 30%, #ffb454, #e07d12 70%)"
            : held[k]
              ? "radial-gradient(circle at 35% 30%, #6d8fd6, #3f5c9c 70%)"
              : "radial-gradient(circle at 35% 30%, #5b7cc4, #31497f 70%)",
        boxShadow: held[k] ? "0 1px 0 " + (k === "jump" ? "#9c520a" : k === "shoot" ? "#7a1c10" : "#1f3057") : "0 5px 0 " + (k === "jump" ? "#9c520a" : k === "shoot" ? "#7a1c10" : "#1f3057") + ", inset 0 2px 3px rgba(255,255,255,0.25)",
        transform: held[k] ? "translateY(4px)" : "none",
        touchAction: "none",
        outline: "none",
        padding: 0,
        fontFamily: "system-ui, sans-serif",
        textShadow: "0 1px 2px rgba(0,0,0,0.35)",
      }}
    >
      {label}
    </button>
  );

  let hearts = "";
  for (let i = 0; i < ui.lives; i++) hearts += "♥";
  const ended = ui.phase === "over" || ui.phase === "won" || ui.phase === "clear";
  const lastLevel = ui.level + 1 >= LEVELS.length;
  void lastLevel;

  const hudPill = {
    background: "rgba(12,18,30,0.38)",
    borderRadius: 10,
    padding: "3px 9px",
    backdropFilter: "blur(2px)",
  } as const;

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100vh",
        minHeight: 480,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        background: "#1b2a4a",
        touchAction: "none",
        userSelect: "none",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div ref={stageRef} style={{ position: "relative", flex: "1 1 auto", minHeight: 0, overflow: "hidden" }}>
        <canvas ref={canvasRef} onPointerDown={() => apiRef.current?.begin()} style={{ width: "100%", height: "100%", display: "block", touchAction: "none" }} />
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            padding: "8px 10px",
            color: "#fff",
            fontWeight: 800,
            fontSize: 16,
            textShadow: "0 2px 0 rgba(0,0,0,.35)",
            pointerEvents: "none",
          }}
        >
          <span style={hudPill}>Poäng {ui.score}</span>
          <span style={hudPill}>Mynt {ui.coins}</span>
          <span style={hudPill}>Liv {hearts || "0"}</span>
        </div>
        <div
          style={{
            position: "absolute",
            top: 76,
            left: 10,
            display: "flex",
            flexDirection: "column",
            gap: 6,
            pointerEvents: "none",
            color: "#fff",
            fontWeight: 800,
            fontSize: 14,
            textShadow: "0 1px 0 rgba(0,0,0,.4)",
          }}
        >
          <span style={{ ...hudPill, alignSelf: "flex-start" }}>
            Nivå {ui.level + 1}/{LEVELS.length} · {ui.levelName}
          </span>
          {ui.power > 0 ? (
            <span style={{ ...hudPill, alignSelf: "flex-start", background: "rgba(200,100,10,0.7)", color: "#fff3d0" }}>Glödkraft {ui.power} s</span>
          ) : null}
          <span style={{ ...hudPill, alignSelf: "flex-start", background: ui.fx > 0 ? FX_COLORS[ui.fx] + "cc" : "rgba(12,18,30,0.38)", color: "#fff" }}>
            Skott: {FX_NAMES[ui.fx]}
            {ui.fx > 0 ? " " + ui.fxT + " s" : ""}
          </span>
        </div>
        {ui.phase === "start" ? (
          <div
            style={{
              position: "absolute",
              left: "7%",
              right: "7%",
              top: "20%",
              background: "linear-gradient(180deg, rgba(255,252,246,.96), rgba(246,236,222,.96))",
              borderRadius: 18,
              padding: "18px 16px",
              textAlign: "center",
              color: "#1d2b4a",
              pointerEvents: "none",
              boxShadow: "0 10px 30px rgba(0,0,0,.3)",
            }}
          >
            <div style={{ fontSize: 32, fontWeight: 800, marginBottom: 4 }}>Rävstigen</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: "#c8601f", marginBottom: 6 }}>
              Nivå {ui.level + 1}/{LEVELS.length} · {ui.levelName}
            </div>
            <div style={{ fontSize: 16, margin: "6px 0" }}>Hjälp räven Lumi fram till flaggan!</div>
            {LEVELS[ui.level].newKind ? (
              <div style={{ fontSize: 15, fontWeight: 800, color: "#b8301f", margin: "6px 0" }}>{ENEMY_INFO[LEVELS[ui.level].newKind as EnemyKind]}</div>
            ) : null}
            <div style={{ fontSize: 15, margin: "6px 0", lineHeight: 1.45 }}>
              ◀ ▶ springa, <b>HOPPA</b> hoppa.
              <br />
              Tryck HOPPA igen i luften för <b>dubbelhopp</b>. <b>SKJUT</b> kastar kottar.
              <br />
              Lådor: mynt, <b>Glödkraft</b> och lila <b>effektlåda</b> med eld, is, blixt, stjärnskott eller vingar.
            </div>
            {ui.unlocked > 0 ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 8, pointerEvents: "auto" }}>
                <button
                  type="button"
                  aria-label="Föregående nivå"
                  onClick={() => apiRef.current?.select(ui.level - 1)}
                  disabled={ui.level <= 0}
                  style={{ border: "none", borderRadius: 10, background: "#31497f", color: "#fff", fontSize: 18, fontWeight: 800, width: 48, height: 40, opacity: ui.level <= 0 ? 0.4 : 1 }}
                >
                  ◀
                </button>
                <span style={{ fontSize: 14, fontWeight: 700 }}>Välj nivå (klarade upp till {ui.unlocked})</span>
                <button
                  type="button"
                  aria-label="Nästa upplåsta nivå"
                  onClick={() => apiRef.current?.select(ui.level + 1)}
                  disabled={ui.level >= ui.unlocked}
                  style={{ border: "none", borderRadius: 10, background: "#31497f", color: "#fff", fontSize: 18, fontWeight: 800, width: 48, height: 40, opacity: ui.level >= ui.unlocked ? 0.4 : 1 }}
                >
                  ▶
                </button>
              </div>
            ) : null}
            <div style={{ fontSize: 16, fontWeight: 800, marginTop: 10 }}>Tryck på skärmen för att börja</div>
          </div>
        ) : null}
        {ended ? (
          <div
            style={{
              position: "absolute",
              left: "7%",
              right: "7%",
              top: "20%",
              background: "linear-gradient(180deg, rgba(255,252,246,.97), rgba(246,236,222,.97))",
              borderRadius: 18,
              padding: "18px 16px",
              textAlign: "center",
              color: "#1d2b4a",
              boxShadow: "0 10px 30px rgba(0,0,0,.3)",
            }}
          >
            <div style={{ fontSize: 30, fontWeight: 800 }}>
              {ui.phase === "won" ? "Du klarade alla 100 nivåer!" : ui.phase === "clear" ? "Nivå " + (ui.level + 1) + " klar!" : "Spelet är slut"}
            </div>
            {ui.phase === "clear" ? (
              <div style={{ marginTop: 6, fontSize: 16, fontWeight: 700, color: "#c8601f" }}>
                Nästa: Nivå {ui.level + 2}/{LEVELS.length} · {LEVELS[ui.level + 1].name}
              </div>
            ) : null}
            <div style={{ marginTop: 8, fontSize: 16 }}>
              Poäng {ui.score} · Mynt {ui.coins} · Rekord {ui.best}
            </div>
            {ui.phase === "clear" ? (
              <button
                type="button"
                onClick={() => apiRef.current?.next()}
                style={{
                  marginTop: 12,
                  border: "none",
                  borderRadius: 14,
                  background: "linear-gradient(180deg, #35bdb5, #178a84)",
                  color: "#fff",
                  fontSize: 19,
                  fontWeight: 800,
                  padding: "14px 26px",
                  boxShadow: "0 4px 0 #0f5e5a",
                }}
              >
                Nästa nivå
              </button>
            ) : (
              <button
                type="button"
                onClick={() => apiRef.current?.restart()}
                style={{
                  marginTop: 12,
                  border: "none",
                  borderRadius: 14,
                  background: "linear-gradient(180deg, #ffb454, #e07d12)",
                  color: "#fff",
                  fontSize: 19,
                  fontWeight: 800,
                  padding: "14px 26px",
                  boxShadow: "0 4px 0 #9c520a",
                }}
              >
                Spela igen
              </button>
            )}
          </div>
        ) : null}
      </div>
      <div
        style={{
          flex: "0 0 auto",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "8px 8px 12px",
          background: "linear-gradient(180deg, #1a2846, #111b31)",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", gap: 10 }}>
          {dirBtn("left", "◀", "Vänster")}
          {dirBtn("right", "▶", "Höger")}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {dirBtn("shoot", "SKJUT", "Skjut")}
          {dirBtn("jump", "HOPPA", "Hoppa")}
        </div>
      </div>
    </div>
  );
}

/* ===================== LYKTDALEN – 3D-äventyr ===================== */
type LM4 = Float32Array;
type LV3 = [number, number, number];
function lmId(): LM4 { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }
function lmMul(a: LM4, b: LM4): LM4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
function lmPersp(fy: number, asp: number, n: number, f: number): LM4 {
  const t = 1 / Math.tan(fy / 2), m = new Float32Array(16);
  m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = (2 * f * n) / (n - f);
  return m;
}
function lmOrtho(l: number, r: number, b: number, t: number, n: number, f: number): LM4 {
  const m = lmId();
  m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n);
  return m;
}
function lmLook(e: LV3, t: LV3): LM4 {
  let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = zz, xy = 0, xz = -zx; // up=(0,1,0) x z
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const m = lmId();
  m[0] = xx; m[4] = xy; m[8] = xz; m[1] = yx; m[5] = yy; m[9] = yz; m[2] = zx; m[6] = zy; m[10] = zz;
  m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
  return m;
}
function lmInv(m: LM4): LM4 {
  const a = m, o = new Float32Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4];
  const b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12];
  const b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!d) return lmId();
  d = 1 / d;
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d;
  o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d;
  o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d;
  o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d;
  o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}
/** parent * T * Ry * Rx * Rz * S */
function lmT(p: LM4 | null, tx: number, ty: number, tz: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number): LM4 {
  const cx = Math.cos(rx), sxn = Math.sin(rx), cy = Math.cos(ry), syn = Math.sin(ry), cz = Math.cos(rz), szn = Math.sin(rz);
  // R = Ry*Rx*Rz
  const r00 = cy * cz + syn * sxn * szn, r01 = -cy * szn + syn * sxn * cz, r02 = syn * cx;
  const r10 = cx * szn, r11 = cx * cz, r12 = -sxn;
  const r20 = -syn * cz + cy * sxn * szn, r21 = syn * szn + cy * sxn * cz, r22 = cy * cx;
  const m = new Float32Array(16);
  m[0] = r00 * sx; m[1] = r10 * sx; m[2] = r20 * sx;
  m[4] = r01 * sy; m[5] = r11 * sy; m[6] = r21 * sy;
  m[8] = r02 * sz; m[9] = r12 * sz; m[10] = r22 * sz;
  m[12] = tx; m[13] = ty; m[14] = tz; m[15] = 1;
  return p ? lmMul(p, m) : m;
}
function lmNorm(m: LM4): Float32Array {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C || 1;
  const o = new Float32Array(9);
  o[0] = A / det; o[1] = -(b * i - c * h) / det; o[2] = (b * f - c * e) / det;
  o[3] = B / det; o[4] = (a * i - c * g) / det; o[5] = -(a * f - c * d) / det;
  o[6] = C / det; o[7] = -(a * h - b * g) / det; o[8] = (a * e - b * d) / det;
  // inverse transpose: transpose of inverse
  return new Float32Array([o[0], o[3], o[6], o[1], o[4], o[7], o[2], o[5], o[8]]);
}
function lmApply(m: LM4, x: number, y: number, z: number): [number, number, number, number] {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
}
function lHash(x: number, y: number) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function lNoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = lHash(xi, yi), b = lHash(xi + 1, yi), c = lHash(xi, yi + 1), d = lHash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function lFbm(x: number, y: number) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += a * lNoise(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}
function lRng(seed: number) {
  let t = seed >>> 0;
  return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
function lCol(hex: string, k = 1): LV3 {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.pow(v / 255, 2.2) * k;
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
}
function lJit(c: LV3, j: number): LV3 { return [c[0] * j, c[1] * j, c[2] * j]; }
function lSmooth(e0: number, e1: number, x: number) { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }

/* ---------- mesh builder: pos3 nrm3 col3 mat1 ---------- */
let lCanopy: LV3 | null = null;
class LMB {
  d: number[] = [];
  T: LM4 = lmId();
  NM: Float32Array = lmNorm(lmId());
  set(m: LM4) { this.T = m; this.NM = lmNorm(m); return this; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: LV3, mat: number) {
    const T = this.T, N = this.NM;
    const px = T[0] * x + T[4] * y + T[8] * z + T[12], py = T[1] * x + T[5] * y + T[9] * z + T[13], pz = T[2] * x + T[6] * y + T[10] * z + T[14];
    let a = N[0] * nx + N[3] * ny + N[6] * nz, b = N[1] * nx + N[4] * ny + N[7] * nz, e = N[2] * nx + N[5] * ny + N[8] * nz;
    const l = Math.hypot(a, b, e) || 1; a /= l; b /= l; e /= l;
    this.d.push(px, py, pz, a, b, e, c[0], c[1], c[2], mat);
  }
  quad(p: number[][], n: LV3, c: LV3, mat: number) {
    const [a, b, cc, d] = p;
    this.v(a[0], a[1], a[2], n[0], n[1], n[2], c, mat); this.v(b[0], b[1], b[2], n[0], n[1], n[2], c, mat); this.v(cc[0], cc[1], cc[2], n[0], n[1], n[2], c, mat);
    this.v(a[0], a[1], a[2], n[0], n[1], n[2], c, mat); this.v(cc[0], cc[1], cc[2], n[0], n[1], n[2], c, mat); this.v(d[0], d[1], d[2], n[0], n[1], n[2], c, mat);
  }
  box(cx: number, cy: number, cz: number, w: number, h: number, dd: number, c: LV3, mat = 0, top?: LV3) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - dd / 2, z1 = cz + dd / 2;
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], top || c, mat);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], lJit(c, 0.6), mat);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], c, mat);
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], c, mat);
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], c, mat);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], c, mat);
  }
  /** cylinder/cone along +y from y0, smooth sides */
  cyl(cx: number, y0: number, cz: number, r0: number, r1: number, h: number, seg: number, c: LV3, mat = 0, cap = true, c1?: LV3, jit = 0, seed = 1) {
    const top = c1 || c, rnd = lRng(seed);
    const slope = (r0 - r1) / h;
    const off: number[] = [];
    for (let i = 0; i <= seg; i++) off.push(i === seg ? off[0] : 1 + (rnd() - 0.5) * jit);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), cc1 = Math.cos(a1), s1 = Math.sin(a1);
      const k0 = off[i], k1 = off[i + 1];
      const n0: LV3 = [c0, slope, s0], n1: LV3 = [cc1, slope, s1];
      const A = [cx + c0 * r0 * k0, y0, cz + s0 * r0 * k0], B = [cx + cc1 * r0 * k1, y0, cz + s1 * r0 * k1];
      const C = [cx + cc1 * r1 * k1, y0 + h, cz + s1 * r1 * k1], D = [cx + c0 * r1 * k0, y0 + h, cz + s0 * r1 * k0];
      this.v(A[0], A[1], A[2], n0[0], n0[1], n0[2], c, mat); this.v(C[0], C[1], C[2], n1[0], n1[1], n1[2], top, mat); this.v(B[0], B[1], B[2], n1[0], n1[1], n1[2], c, mat);
      this.v(A[0], A[1], A[2], n0[0], n0[1], n0[2], c, mat); this.v(D[0], D[1], D[2], n0[0], n0[1], n0[2], top, mat); this.v(C[0], C[1], C[2], n1[0], n1[1], n1[2], top, mat);
      if (cap && r1 > 0.001) {
        this.v(cx, y0 + h, cz, 0, 1, 0, top, mat); this.v(C[0], C[1], C[2], 0, 1, 0, top, mat); this.v(D[0], D[1], D[2], 0, 1, 0, top, mat);
      }
      if (cap && r0 > 0.001) {
        this.v(cx, y0, cz, 0, -1, 0, c, mat); this.v(A[0], A[1], A[2], 0, -1, 0, c, mat); this.v(B[0], B[1], B[2], 0, -1, 0, c, mat);
      }
    }
  }
  /** displaced ellipsoid with smooth normals */
  blob(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, rings: number, segs: number, amp: number, seed: number, col: (x: number, y: number, z: number) => LV3, mat = 0) {
    const P: number[][][] = [];
    for (let i = 0; i <= rings; i++) {
      const th = (i / rings) * Math.PI, row: number[][] = [];
      for (let j = 0; j <= segs; j++) {
        const ph = ((j % segs) / segs) * Math.PI * 2;
        const dx = Math.sin(th) * Math.cos(ph), dy = Math.cos(th), dz = Math.sin(th) * Math.sin(ph);
        const k = 1 + amp * (lNoise(dx * 2.3 + seed * 7.1, dz * 2.3 + dy * 1.7 + seed * 3.3) - 0.5) * 2 + amp * 0.5 * (lNoise(dx * 5 + seed, dy * 5 - dz * 3) - 0.5);
        row.push([cx + dx * rx * k, cy + dy * ry * k, cz + dz * rz * k]);
      }
      P.push(row);
    }
    const Nn: number[][][] = P.map((r) => r.map(() => [0, 0, 0]));
    const addN = (i: number, j: number, n: number[]) => { const t = Nn[i][j % segs === 0 && j > 0 ? 0 : j]; t[0] += n[0]; t[1] += n[1]; t[2] += n[2]; };
    const fn = (a: number[], b: number[], c: number[]) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const n = fn(P[i][j], P[i][j + 1], P[i + 1][j + 1]);
      const n2 = fn(P[i][j], P[i + 1][j + 1], P[i + 1][j]);
      const s = [n[0] + n2[0], n[1] + n2[1], n[2] + n2[2]];
      addN(i, j, s); addN(i, j + 1, s); addN(i + 1, j, s); addN(i + 1, j + 1, s);
    }
    // poles: average
    for (const i of [0, rings]) { const t = [0, 0, 0]; for (let j = 0; j < segs; j++) { t[0] += Nn[i][j][0]; t[1] += Nn[i][j][1]; t[2] += Nn[i][j][2]; } for (let j = 0; j <= segs; j++) Nn[i][j] = t; }
    const gN = (i: number, j: number) => Nn[i][j === segs ? 0 : j];
    const cc = lCanopy;
    const V = (i: number, j: number) => {
      const p = P[i][j]; let n = gN(i, j);
      if (mat === 2 && cc) { const l = Math.hypot(n[0], n[1], n[2]) || 1, dx = p[0] - cc[0], dy = p[1] - cc[1], dz = p[2] - cc[2], m = Math.hypot(dx, dy, dz) || 1; n = [n[0] / l * 0.3 + dx / m * 0.7, n[1] / l * 0.3 + dy / m * 0.7, n[2] / l * 0.3 + dz / m * 0.7]; }
      this.v(p[0], p[1], p[2], n[0], n[1], n[2], col(p[0], p[1], p[2]), mat);
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      V(i, j); V(i + 1, j + 1); V(i, j + 1);
      V(i, j); V(i + 1, j); V(i + 1, j + 1);
    }
  }
}

/* ---------- shaders ---------- */
const L_COMMON = `
precision highp float;
uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uCam; uniform float uTime;
uniform sampler2D uSh; uniform float uShTex;
vec3 skyCol(vec3 d){
  float y=max(d.y,0.0);
  vec3 zen=vec3(0.085,0.19,0.42), hor=vec3(0.58,0.62,0.66);
  vec3 c=mix(hor,zen,pow(y,0.5));
  float sd=max(dot(d,uSun),0.0);
  c+=vec3(1.0,0.62,0.32)*(pow(sd,6.0)*0.3+pow(sd,48.0)*0.5)*(1.0-y*0.5);
  if(d.y<0.0) c=mix(hor,vec3(0.36,0.38,0.37),min(-d.y*3.0,1.0));
  return c;
}
float unpackD(vec4 c){return dot(c,vec4(1.0,1.0/255.0,1.0/65025.0,1.0/16581375.0));}
float shadowAt(vec4 lp,float bias){
  vec3 p=lp.xyz/lp.w*0.5+0.5;
  if(p.x<0.01||p.x>0.99||p.y<0.01||p.y>0.99||p.z>1.0) return 1.0;
  float t=1.0/uShTex; float z=p.z-bias; float s=0.0;
  for(int i=0;i<4;i++){
    vec2 o=vec2(i==0||i==2?-0.8:0.8, i<2?-0.8:0.8)*t;
    vec2 px=(p.xy+o)*uShTex-0.5; vec2 f=fract(px); vec2 b=(floor(px)+0.5)*t;
    float a=step(z,unpackD(texture2D(uSh,b))), b1=step(z,unpackD(texture2D(uSh,b+vec2(t,0.0))));
    float c=step(z,unpackD(texture2D(uSh,b+vec2(0.0,t)))), d=step(z,unpackD(texture2D(uSh,b+vec2(t,t))));
    s+=mix(mix(a,b1,f.x),mix(c,d,f.x),f.y);
  }
  float fade=smoothstep(0.85,0.99,max(abs(p.x-0.5),abs(p.y-0.5))*2.0);
  return mix(s*0.25,1.0,fade);
}
vec3 tone(vec3 c){
  // Filmic ACES curve with restrained fantasy color grading.
  c=c*(2.51*c+0.03)/(c*(2.43*c+0.59)+0.14);
  c=clamp(c,0.0,1.0);
  float lum=dot(c,vec3(0.2126,0.7152,0.0722));
  vec3 shadows=c*vec3(0.91,0.98,1.08);
  vec3 highlights=c*vec3(1.08,1.025,0.91);
  c=mix(shadows,highlights,smoothstep(0.18,0.82,lum));
  c=mix(vec3(lum),c,1.10);
  c=(c-0.5)*1.045+0.5;
  return pow(clamp(c,0.0,1.0),vec3(1.0/2.2));
}
vec3 fogit(vec3 col,vec3 wp){
  vec3 v=wp-uCam; float d=length(v);
  float f=(1.0-exp(-max(d-64.0,0.0)*0.007))*0.54;
  vec3 viewDir=normalize(vec3(v.x,max(v.y,0.0)*0.2,v.z));
  vec3 atmosphere=skyCol(viewDir)*0.92;
  // A subtle warm horizon lift keeps distant terrain readable without flattening depth.
  float horizon=pow(1.0-abs(viewDir.y),3.0);
  atmosphere=mix(atmosphere,atmosphere+vec3(0.045,0.028,0.012),horizon*0.35);
  return mix(col,atmosphere,clamp(f,0.0,0.62));
}
float h21(vec2 p){ p=fract(p*vec2(0.1031,0.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x),mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x),f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec2(1.7,9.2); a*=0.5;} return s; }
`;
const L_VS = `
attribute vec3 aP; attribute vec3 aN; attribute vec3 aC; attribute float aM;
uniform mat4 uVP; uniform mat4 uM; uniform mat4 uLVP; uniform mat3 uNM; uniform vec3 uTint; uniform float uTime; uniform float uSway;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vM; varying vec4 vL;
void main(){
  vec4 w=uM*vec4(aP,1.0);
  if(aM>1.75&&aM<2.5){ float s=sin(uTime*1.4+w.x*0.37+w.z*0.29)*0.04*uSway; w.x+=s; w.z+=s*0.7; }
  vW=w.xyz; vN=normalize(uNM*aN); vC=aC*uTint; vM=aM; vL=uLVP*w;
  gl_Position=uVP*w;
}`;
const L_FS = L_COMMON + `
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vM; varying vec4 vL;
uniform vec3 uSky; uniform vec3 uGnd; uniform float uEmis; uniform float uFlash; uniform vec3 uPl;
uniform sampler2D uAO; uniform vec4 uBl[8];
float blobs(vec2 p){ float k=1.0; for(int i=0;i<8;i++){ vec4 b=uBl[i]; float d=length(p-b.xy)/max(b.z,0.01); k*=1.0-b.w*smoothstep(1.0,0.15,d); } return k; }
vec3 surf(float mc,vec3 b,vec3 n,vec3 w){
  float hz=abs(n.x)>abs(n.z)?w.z:w.x;
  if(mc<4.5){
    float u=hz*4.2, f=fract(u), id=floor(u);
    float seam=smoothstep(0.0,0.09,f)*smoothstep(1.0,0.91,f);
    float gr=vn(vec2(id*7.3+f*2.0,w.y*0.8))*0.55+vn(vec2(id*3.1+f*11.0,w.y*7.0))*0.45;
    float dirt=mix(0.8,1.0,smoothstep(0.3,1.2,w.y-floor(w.y/40.0)*40.0));
    return b*(0.58+0.42*seam)*(0.8+0.32*gr)*(0.88+0.24*h21(vec2(id,4.0)));
  }
  if(mc<5.5){
    float r=w.y*7.5, ri=floor(r), u=hz*3.6+ri*0.5, ui=floor(u);
    float gap=smoothstep(0.0,0.08,fract(u))*smoothstep(1.0,0.92,fract(u));
    float lap=0.55+0.45*smoothstep(0.0,0.8,fract(r));
    float moss=smoothstep(0.6,0.82,fbm(w.xz*0.8+vec2(ri*0.13,0.0)));
    vec3 c=b*(0.75+0.45*h21(vec2(ui,ri)))*lap*(0.5+0.5*gap);
    return mix(c,c*vec3(0.95,1.35,0.7),moss*0.55);
  }
  if(mc<6.5){
    vec2 q=n.y>0.7?w.xz*vec2(1.7,2.6):vec2(hz*1.7,w.y*3.4);
    float ri=floor(q.y); q.x+=ri*0.5; vec2 id=floor(q), f=fract(q);
    float mort=smoothstep(0.0,0.08,f.x)*smoothstep(1.0,0.92,f.x)*smoothstep(0.0,0.12,f.y)*smoothstep(1.0,0.88,f.y);
    vec3 c=b*(0.72+0.5*h21(id))*(0.82+0.32*vn(w.xz*6.0+w.y*6.0))*(0.9+0.15*f.y);
    return mix(b*0.42,c,mort);
  }
  if(mc<7.5){
    vec2 q=n.y>0.5?vec2(w.x,w.z):vec2(hz,w.y);
    float gr=vn(vec2(q.x*1.3,q.y*16.0))*0.6+vn(vec2(q.x*0.4,q.y*40.0))*0.4;
    float knot=smoothstep(0.08,0.0,length(fract(q*vec2(0.9,2.3))-0.5))*step(0.75,h21(floor(q*vec2(0.9,2.3))));
    vec3 c=b*(0.72+0.45*gr)*(1.0-0.45*knot);
    float l=dot(c,vec3(0.3,0.59,0.11));
    return mix(c,vec3(l)*vec3(0.95,0.95,0.92),0.35*vn(w.xz*0.6+w.y));
  }
  if(mc<8.5){
    float a=atan(n.z,n.x); float lum=dot(b,vec3(0.3,0.59,0.11));
    if(lum>0.3){
      float d=smoothstep(0.7,0.8,vn(vec2(a*2.6,w.y*10.0)))*smoothstep(0.3,0.6,vn(vec2(a*6.0,w.y*2.0)));
      return b*(1.0-0.82*d)*(0.88+0.14*vn(vec2(a*8.0,w.y*30.0)));
    }
    float f=vn(vec2(a*3.0,w.y*1.2));
    float ridge=smoothstep(0.2,0.6,abs(fract(a*2.2+f*0.9)-0.5)*2.0);
    return b*(0.5+0.65*ridge)*(0.82+0.32*vn(vec2(a*9.0,w.y*6.0)));
  }
  if(mc<9.5){
    vec2 q=vec2(w.x+w.z*0.6,w.y+w.z*0.4);
    vec3 c=b*(0.72+0.45*fbm(q*2.6));
    float ck=smoothstep(0.04,0.0,abs(vn(q*1.7+n.xz*0.5)-0.5));
    c*=1.0-0.55*ck;
    float li=smoothstep(0.68,0.85,vn(q*3.1+7.0))*smoothstep(0.2,0.7,n.y);
    return mix(c,vec3(0.2,0.23,0.09),li*0.6);
  }
  float v=smoothstep(0.07,0.0,abs(vn(w.xy*7.0+w.z*3.0)-0.5));
  return b*(0.7+0.5*vn(w.xz*12.0+w.y*9.0))+b*v*0.9;
}
void main(){
  if(vM<0.75||vM>1.75){
    vec3 cp=uPl-uCam; float L=length(cp);
    if(L>2.0){ vec3 dr=cp/L; vec3 fp=vW-uCam; float t=dot(fp,dr);
      if(t>0.3&&t<L-1.1){ float r=length(fp-dr*t); float rad=1.7+0.6*(t/L);
        float k=smoothstep(rad,rad*0.55,r); float pat=fract((floor(gl_FragCoord.x)+floor(gl_FragCoord.y)*2.0)*0.25)+0.125;
        if(pat<k) discard; } }
  }
  vec3 n=normalize(vN); vec3 base=vC;
  if(vM>0.5&&vM<1.75){
    float ash=clamp((vM-1.0)*2.0,0.0,1.0); float sand=clamp((1.0-vM)*4.6,0.0,1.0);
    vec2 p=vW.xz;
    float n1=fbm(p*0.17), n2=vn(p*2.7), n3=vn(p*9.0), n4=vn(p*23.0);
    vec3 g=mix(vec3(0.075,0.12,0.035),vec3(0.17,0.20,0.06),n1);
    g=mix(g,vec3(0.22,0.19,0.08),smoothstep(0.55,0.8,fbm(p*0.06+3.0))*0.55);
    g*=0.75+0.3*n3+0.2*n4;
    float near=1.0-smoothstep(24.0,42.0,length(vW-uCam));
    vec4 ao4=texture2D(uAO,p/192.0);
    g=mix(g,g*vec3(0.82,1.1,0.78),smoothstep(0.6,0.75,vn(p*0.9+11.0))*0.55);
    vec2 fc=floor(p*2.5); float fh=h21(fc+17.0);
    vec2 fq=fract(p*2.5)-0.5-(vec2(h21(fc+3.1),h21(fc+5.7))-0.5)*0.6;
    float fl=smoothstep(0.12,0.05,length(fq))*step(0.935,fh)*near*smoothstep(0.45,0.7,fbm(p*0.11+5.0));
    vec3 fcol=fh>0.985?vec3(0.78,0.76,0.68):fh>0.96?vec3(0.75,0.58,0.08):vec3(0.4,0.2,0.58);
    g=mix(g,fcol,fl*(1.0-smoothstep(0.2,0.5,ao4.g)));
    float forest=smoothstep(0.12,0.55,ao4.g);
    vec3 lit=mix(vec3(0.085,0.062,0.034),vec3(0.19,0.13,0.065),n2)*(0.7+0.5*n4)*(0.85+0.3*step(0.72,h21(floor(p*17.0))));
    lit=mix(lit,vec3(0.06,0.095,0.035)*(0.8+0.4*n3),smoothstep(0.5,0.72,vn(p*1.2+4.0))*0.65);
    g=mix(g,lit,forest*0.8);
    vec3 dd=mix(vec3(0.17,0.12,0.07),vec3(0.27,0.21,0.13),n2)*(0.8+0.25*n3+0.15*n4);
    float vill=1.0-smoothstep(10.0,16.0,length(p-vec2(96.5,101.0)));
    vec2 cq=p*2.1; float crow=floor(cq.y); cq.x+=crow*0.5+h21(vec2(crow,1.0))*0.4; vec2 ci=floor(cq), cf=fract(cq)-0.5;
    float stn=smoothstep(0.2,0.1,length(max(abs(cf)-vec2(0.25,0.2),0.0)));
    vec3 cob=mix(vec3(0.22,0.21,0.2),vec3(0.44,0.42,0.38),h21(ci))*(0.8+0.25*n4)*(0.88+0.25*(0.5-cf.y));
    vec3 grav=dd*(0.8+0.4*step(0.7,h21(floor(p*16.0))))*(0.9+0.15*step(0.85,h21(floor(p*7.0)+9.0)));
    dd=mix(grav,mix(dd*0.5,cob,stn),vill);
    vec3 st=mix(vec3(0.17,0.17,0.165),vec3(0.33,0.32,0.30),fbm(p*0.8))*(0.75+0.3*n3);
    st*=0.85+0.2*sin(vW.y*5.0+fbm(p*0.4)*4.0);
    st*=1.0-0.4*smoothstep(0.035,0.0,abs(vn(p*1.3)-0.5));
    vec3 w=vC; float slope=1.0-n.y; w.b+=smoothstep(0.22,0.45,slope)*2.0;
    w.g*=0.5+1.0*n2; w.r*=0.5+1.0*(1.0-n2*0.8);
    w/=(w.r+w.g+w.b+0.0001);
    w=pow(w,vec3(1.6)); w/=(w.r+w.g+w.b+0.0001);
    base=g*w.r+dd*w.g+st*w.b;
    vec3 ashc=mix(vec3(0.05,0.047,0.044),vec3(0.13,0.115,0.10),n1)*(0.75+0.4*n3);
    base=mix(base,ashc,ash*(1.0-w.b*0.4));
    vec3 sandc=mix(vec3(0.42,0.36,0.25),vec3(0.55,0.48,0.34),n2)*(0.85+0.2*n3+0.1*n4);
    sandc*=0.93+0.1*sin(dot(p,vec2(0.7,0.45))*7.0+vn(p*0.6)*5.0)*smoothstep(0.1,0.6,vW.y);
    sandc=mix(sandc,vec3(0.7,0.66,0.58),step(0.985,h21(floor(p*9.0)))*near*0.6);
    sandc*=mix(0.62,1.0,smoothstep(0.02,0.45,vW.y));
    base=mix(base,sandc,sand);
    base*=(1.0-0.55*ao4.r)*blobs(p);
  }
  if(vM>3.5){ base=surf(floor(vM+0.5),base,n,vW); if(vM>6.5&&vM<7.5&&n.y>0.8) base*=blobs(vW.xz); }
  float sh=shadowAt(vL,0.0022);
  float ndl=dot(n,uSun);
  vec3 col;
  if(vM>2.5&&vM<3.5){ col=base*uEmis; }
  else {
    float dif;
    if(vM>1.75&&vM<2.5){ dif=max(ndl*0.7+0.3,0.0); base*=(0.75+0.4*vn(vW.xz*1.7+vW.y*2.0))*(0.62+0.6*vn(vec2(vW.x-vW.z,vW.y)*9.0))*(0.7+0.45*vn(vec2(vW.x+vW.z,vW.y)*23.0)); }
    else dif=max(ndl,0.0);
    vec3 hemi=mix(uGnd,uSky,n.y*0.5+0.5);
    // Soft warm bounce keeps shadowed forest and village surfaces readable.
    float groundBounce=exp(-max(vW.y,0.0)*0.22)*max(n.y,0.0);
    hemi+=vec3(0.045,0.034,0.021)*groundBounce;
    hemi+=uSunCol*0.018;
    float ao=vM>0.5&&vM<1.75?1.0:clamp(0.55+vW.y*0.25,0.6,1.0);
    col=base*(uSunCol*dif*sh+hemi*ao);
    vec3 v=normalize(uCam-vW); vec3 hv=normalize(v+uSun);
    col+=uSunCol*pow(max(dot(n,hv),0.0),28.0)*0.05*sh*(vM<0.5?1.0:vM>9.5?6.0:0.25);
    if(vM>9.5) col+=uSunCol*step(0.965,h21(floor(vW.xz*30.0+vW.y*30.0)))*0.35*sh;
    float rim=pow(1.0-max(dot(n,v),0.0),3.0);
    col+=hemi*rim*0.15;
  }
  col+=vec3(0.6,0.12,0.08)*uFlash;
  col=fogit(col,vW);
  gl_FragColor=vec4(tone(col),1.0);
}`;
const L_DVS = `
attribute vec3 aP; uniform mat4 uLVP; uniform mat4 uM;
void main(){ gl_Position=uLVP*uM*vec4(aP,1.0); }`;
const L_DFS = `
precision highp float;
void main(){ vec4 e=fract(gl_FragCoord.z*vec4(1.0,255.0,65025.0,16581375.0)); e-=e.yzww*vec4(1.0/255.0,1.0/255.0,1.0/255.0,0.0); gl_FragColor=e; }`;
const L_WVS = `
attribute vec3 aP; attribute float aD;
uniform mat4 uVP; uniform mat4 uLVP; uniform float uTime;
varying vec3 vW; varying float vD; varying vec4 vL;
void main(){ vec3 p=aP; float sea=step(9.5,aD); p.y+=(sin(p.x*0.8+uTime*1.3)*0.025+cos(p.z*0.9+uTime*1.1)*0.025)*(1.0+sea*2.0)+sea*sin(dot(p.xz,vec2(0.15,0.42))-uTime*1.25)*0.07;
  vW=p; vD=aD; vL=uLVP*vec4(p,1.0); gl_Position=uVP*vec4(p,1.0); }`;
const L_WFS = L_COMMON + `
varying vec3 vW; varying float vD; varying vec4 vL;
void main(){
  vec2 p=vW.xz; float t=uTime; vec2 g=vec2(0.0); float sea=step(9.5,vD);
  g+=vec2(0.6,0.3)*cos(dot(p,vec2(0.6,0.3))*1.3+t*1.4)*0.10;
  g+=vec2(-0.3,0.8)*cos(dot(p,vec2(-0.3,0.8))*2.1+t*1.9)*0.07;
  g+=vec2(0.9,-0.4)*cos(dot(p,vec2(0.9,-0.4))*4.3+t*2.7)*0.04;
  g+=(vec2(vn(p*2.5+t*0.4),vn(p*2.5-t*0.35+7.0))-0.5)*0.16;
  g*=1.0+sea*0.7;
  g+=sea*vec2(0.15,0.42)*cos(dot(p,vec2(0.15,0.42))-t*1.25)*0.12;
  // Fine overlapping ripples add water detail without extra texture samples.
  float rippleA=sin(dot(p,vec2(1.7,0.9))*2.2+t*2.0);
  float rippleB=sin(dot(p,vec2(-0.8,1.9))*3.1-t*1.6);
  g+=(vec2(0.7,-0.4)*rippleA+vec2(-0.3,0.6)*rippleB)*0.012;
  vec3 n=normalize(vec3(-g.x,1.0,-g.y));
  vec3 v=normalize(uCam-vW);
  float ndv=max(dot(n,v),0.0);
  float fr=0.025+0.975*pow(1.0-ndv,5.0);
  vec3 refl=skyCol(reflect(-v,n));
  float dep=clamp(vD-sea*10.0,0.0,1.0);
  vec3 shallow=mix(vec3(0.10,0.19,0.16),vec3(0.025,0.10,0.12),dep);
  vec3 deep=mix(vec3(0.018,0.055,0.065),vec3(0.006,0.025,0.05),dep);
  vec3 body=mix(mix(vec3(0.05,0.085,0.07),vec3(0.012,0.035,0.05),dep),mix(shallow,deep,0.62),sea);
  float sh=shadowAt(vL,0.003);
  float rough=0.94+0.06*vn(p*1.8+vec2(t*0.08,-t*0.06));
  vec3 col=mix(body*(0.5+0.5*sh),refl*rough,clamp(fr+0.08,0.0,1.0));
  float sunGlint=pow(max(dot(reflect(-uSun,n),v),0.0),190.0);
  float movingGlint=smoothstep(0.72,0.98,rippleA*0.5+0.5)*smoothstep(0.68,0.98,rippleB*0.5+0.5);
  col+=uSunCol*(sunGlint*2.0+movingGlint*0.055)*sh;
  float foam=smoothstep(0.1,0.0,dep)*(0.4+0.6*vn(p*5.0+t*0.7));
  foam+=sea*smoothstep(0.42,0.0,dep)*smoothstep(0.6,0.95,sin(dep*24.0-t*2.1+vn(p*0.7)*5.0))*(0.5+0.5*vn(p*3.0-t*0.5));
  foam+=sea*smoothstep(0.84,0.95,vn(p*1.7+vec2(t*0.12,-t*0.05)))*smoothstep(0.3,1.0,dep)*0.16;
  col=mix(col,vec3(0.6,0.63,0.62),clamp(foam,0.0,1.0)*(0.45+sea*0.25));
  col=fogit(col,vW);
  gl_FragColor=vec4(tone(col),mix(0.55,0.94,smoothstep(0.0,0.45,dep))+fr*0.2+foam*sea*0.3);
}`;
const L_SVS = `
attribute vec3 aP; varying vec2 vQ; void main(){ vQ=aP.xy; gl_Position=vec4(aP.xy,0.99999,1.0); }`;
const L_SFS = L_COMMON + `
varying vec2 vQ; uniform mat4 uInv;
void main(){
  vec4 w=uInv*vec4(vQ,1.0,1.0); vec3 d=normalize(w.xyz/w.w-uCam);
  vec3 c=skyCol(d);
  if(d.y>0.0){
    vec2 cp=d.xz/(d.y+0.12)*1.6+vec2(uTime*0.006,uTime*0.002);
    float cloudNoise=fbm(cp)+vn(cp*2.6+vec2(-uTime*0.012,uTime*0.008))*0.13;
    float cl=smoothstep(0.47,0.81,cloudNoise)*smoothstep(0.0,0.2,d.y);
    float edge=clamp((cloudNoise-0.43)*5.0,0.0,1.0)*(1.0-cl);
    float sunLight=max(dot(d,uSun),0.0);
    float lit=0.72+0.38*sunLight;
    vec3 cloudCol=mix(vec3(0.56,0.64,0.73),vec3(0.98,0.86,0.69),pow(sunLight,2.0));
    c=mix(c,cloudCol*lit,cl*0.72);
    c+=vec3(0.20,0.25,0.31)*edge*smoothstep(0.0,0.35,d.y)*0.22;
    float horizonGlow=pow(1.0-smoothstep(0.02,0.55,d.y),2.0)*(0.35+0.65*sunLight);
    c+=vec3(0.16,0.075,0.035)*horizonGlow*0.32;
  }
  float sd=max(dot(d,uSun),0.0);
  c+=vec3(1.0,0.78,0.48)*(pow(sd,5.0)*0.22+smoothstep(0.9985,0.9995,sd)*6.0);
  gl_FragColor=vec4(tone(c),1.0);
}`;


/* ---------- world data ---------- */
const LN = 192;
const L_OFF = 48;
type LSkill = "hugg" | "gruva" | "fiske" | "mat" | "smide" | "strid";
const L_SKILLS: LSkill[] = ["hugg", "gruva", "fiske", "mat", "smide", "strid"];
const L_SKN: Record<LSkill, string> = { hugg: "Vedhuggning", gruva: "Gruvbrytning", fiske: "Fiske", mat: "Matlagning", smide: "Smide", strid: "Strid" };
const L_SKC: Record<LSkill, string> = { hugg: "#9bc27a", gruva: "#b9b2a6", fiske: "#7fb6d6", mat: "#e2a86a", smide: "#d98a5a", strid: "#e07a6e" };
type LIcon = "log" | "ore" | "bar" | "fish" | "cooked" | "burnt" | "bread" | "sword" | "armor" | "pelt" | "gem" | "bone";
type LItem = { n: string; ic: LIcon; c: string; v: number; heal?: number; slot?: "w" | "a"; bonus?: number; req?: number; rare?: boolean };
const LIT: Record<string, LItem> = {
  bjorkved: { n: "Björkved", ic: "log", c: "#d9d2c0", v: 4 },
  granved: { n: "Granved", ic: "log", c: "#8a6a48", v: 10 },
  ekved: { n: "Ekved", ic: "log", c: "#5e4630", v: 22 },
  tallved: { n: "Tallved", ic: "log", c: "#b07a4a", v: 38 },
  idegransved: { n: "Idegransved", ic: "log", c: "#7a3a2a", v: 60 },
  lyktved: { n: "Lyktved", ic: "log", c: "#e8d48a", v: 110 },
  kopparmalm: { n: "Kopparmalm", ic: "ore", c: "#b8703f", v: 5 },
  jarnmalm: { n: "Järnmalm", ic: "ore", c: "#7a5a4e", v: 12 },
  stenkol: { n: "Stenkol", ic: "ore", c: "#2c2b2a", v: 18 },
  silvermalm: { n: "Silvermalm", ic: "ore", c: "#c9ccd2", v: 30 },
  guldmalm: { n: "Guldmalm", ic: "ore", c: "#e0b440", v: 55 },
  stjarnmalm: { n: "Stjärnmalm", ic: "ore", c: "#6a8ad8", v: 90 },
  runsten: { n: "Runsten", ic: "ore", c: "#3ac0a0", v: 300 },
  kopparbarre: { n: "Kopparbarre", ic: "bar", c: "#c07a45", v: 14 },
  jarnbarre: { n: "Järnbarre", ic: "bar", c: "#8d8d90", v: 30 },
  stalbarre: { n: "Stålbarre", ic: "bar", c: "#b9c2cc", v: 60 },
  silverbarre: { n: "Silverbarre", ic: "bar", c: "#d4d8de", v: 80 },
  guldbarre: { n: "Guldbarre", ic: "bar", c: "#e8c050", v: 150 },
  stjarnbarre: { n: "Stjärnbarre", ic: "bar", c: "#7a9ae8", v: 240 },
  ra_abborre: { n: "Rå abborre", ic: "fish", c: "#8f9a5a", v: 4 },
  ra_stromming: { n: "Rå strömming", ic: "fish", c: "#a8b0b4", v: 6 },
  ra_gadda: { n: "Rå gädda", ic: "fish", c: "#6f7f4f", v: 12 },
  ra_torsk: { n: "Rå torsk", ic: "fish", c: "#9a9070", v: 18 },
  ra_lax: { n: "Rå lax", ic: "fish", c: "#b8a08e", v: 24 },
  ra_havsoring: { n: "Rå havsöring", ic: "fish", c: "#a8a49a", v: 36 },
  ra_svardfisk: { n: "Rå svärdfisk", ic: "fish", c: "#7a8aa0", v: 70 },
  ra_halleflundra: { n: "Rå hälleflundra", ic: "fish", c: "#8a7a60", v: 110 },
  abborre: { n: "Stekt abborre", ic: "cooked", c: "#b98a4a", v: 8, heal: 4 },
  stromming: { n: "Stekt strömming", ic: "cooked", c: "#c49a5a", v: 12, heal: 5 },
  gadda: { n: "Stekt gädda", ic: "cooked", c: "#a8783e", v: 20, heal: 8 },
  torsk: { n: "Stekt torsk", ic: "cooked", c: "#d8b070", v: 32, heal: 11 },
  lax: { n: "Grillad lax", ic: "cooked", c: "#d98a5e", v: 40, heal: 14 },
  havsoring: { n: "Grillad havsöring", ic: "cooked", c: "#d9905e", v: 60, heal: 18 },
  svardfisk: { n: "Grillad svärdfisk", ic: "cooked", c: "#c8a080", v: 110, heal: 24 },
  halleflundra: { n: "Ugnsbakad hälleflundra", ic: "cooked", c: "#e0c090", v: 170, heal: 32 },
  brand: { n: "Bränd fisk", ic: "burnt", c: "#2a2420", v: 1 },
  brod: { n: "Bröd", ic: "bread", c: "#c9945a", v: 5, heal: 3 },
  kopparsvard: { n: "Kopparsvärd", ic: "sword", c: "#c07a45", v: 40, slot: "w", bonus: 2, req: 1 },
  kopparbrynja: { n: "Kopparbrynja", ic: "armor", c: "#c07a45", v: 60, slot: "a", bonus: 2, req: 1 },
  jarnsvard: { n: "Järnsvärd", ic: "sword", c: "#8d8d90", v: 90, slot: "w", bonus: 6, req: 15 },
  jarnbrynja: { n: "Järnbrynja", ic: "armor", c: "#8d8d90", v: 130, slot: "a", bonus: 6, req: 15 },
  stalsvard: { n: "Stålsvärd", ic: "sword", c: "#c9d2dc", v: 200, slot: "w", bonus: 12, req: 30 },
  stalbrynja: { n: "Stålbrynja", ic: "armor", c: "#c9d2dc", v: 280, slot: "a", bonus: 12, req: 30 },
  stjarnsvard: { n: "Stjärnsvärd", ic: "sword", c: "#8aa8f0", v: 700, slot: "w", bonus: 24, req: 60 },
  stjarnbrynja: { n: "Stjärnbrynja", ic: "armor", c: "#8aa8f0", v: 900, slot: "a", bonus: 24, req: 60 },
  vargskinn: { n: "Vargskinn", ic: "pelt", c: "#7d766c", v: 30 },
  bjornskinn: { n: "Björnfäll", ic: "pelt", c: "#5a4030", v: 90 },
  fjallskinn: { n: "Fjällvargsskinn", ic: "pelt", c: "#d8d4cc", v: 140 },
  ben: { n: "Ben", ic: "bone", c: "#e8e0cc", v: 3 },
  jatteben: { n: "Jätteben", ic: "bone", c: "#d8ccb0", v: 40 },
  drakfjall: { n: "Drakfjäll", ic: "pelt", c: "#c8642a", v: 900 },
  safir: { n: "Safir", ic: "gem", c: "#3a6ad8", v: 120 },
  smaragd: { n: "Smaragd", ic: "gem", c: "#2aa86a", v: 220 },
  rubin: { n: "Rubin", ic: "gem", c: "#d83a4a", v: 380 },
  diamant: { n: "Diamant", ic: "gem", c: "#e8f4ff", v: 700 },
  gorms_klubba: { n: "Gorms trollklubba", ic: "sword", c: "#7a9a3a", v: 1800, slot: "w", bonus: 16, req: 25, rare: true },
  svartkappans_dolk: { n: "Svartkappans dolk", ic: "sword", c: "#4a4a58", v: 1200, slot: "w", bonus: 14, req: 30, rare: true },
  blagaps_skold: { n: "Blågaps havssköld", ic: "armor", c: "#3a7ac8", v: 3000, slot: "a", bonus: 18, req: 40, rare: true },
  malakors_klinga: { n: "Malakors gravklinga", ic: "sword", c: "#9a6ad8", v: 5000, slot: "w", bonus: 28, req: 55, rare: true },
  frostkaft_rustning: { n: "Frostkäftens rustning", ic: "armor", c: "#a8d8f0", v: 8000, slot: "a", bonus: 32, req: 70, rare: true },
  draugkronan: { n: "Draugkungens kronhjälm", ic: "armor", c: "#3ac0a0", v: 9000, slot: "a", bonus: 34, req: 80, rare: true },
  solbrand_svard: { n: "Solbrands draksvärd", ic: "sword", c: "#ff9a3a", v: 15000, slot: "w", bonus: 40, req: 85, rare: true },
};
type LRes = { n: string; lvl: number; xp: number; item: string; dep: number; t: number; resp: number; m?: number; sc?: number; tc?: LV3 };
const L_TREES: LRes[] = [
  { n: "Björk", lvl: 1, xp: 12, item: "bjorkved", dep: 0.3, t: 1.3, resp: 12, m: 0 },
  { n: "Gran", lvl: 15, xp: 30, item: "granved", dep: 0.22, t: 1.5, resp: 18, m: 1 },
  { n: "Gammal ek", lvl: 30, xp: 60, item: "ekved", dep: 0.15, t: 1.7, resp: 26, m: 2 },
  { n: "Tall", lvl: 45, xp: 95, item: "tallved", dep: 0.13, t: 1.9, resp: 30, m: 1, sc: 1.3, tc: [1.05, 0.92, 0.72] },
  { n: "Idegran", lvl: 60, xp: 150, item: "idegransved", dep: 0.1, t: 2.1, resp: 40, m: 1, sc: 0.95, tc: [0.62, 0.72, 0.6] },
  { n: "Lyktträd", lvl: 75, xp: 240, item: "lyktved", dep: 0.08, t: 2.3, resp: 55, m: 2, sc: 1.1, tc: [1.25, 1.15, 0.7] },
  { n: "Skogsgran", lvl: 1, xp: 14, item: "granved", dep: 0.3, t: 1.4, resp: 20, m: 1 },
  { n: "Skogsek", lvl: 1, xp: 16, item: "ekved", dep: 0.28, t: 1.5, resp: 24, m: 2 },
];
const L_ROCKS: LRes[] = [
  { n: "Kopparådra", lvl: 1, xp: 14, item: "kopparmalm", dep: 1, t: 1.4, resp: 5 },
  { n: "Järnådra", lvl: 15, xp: 32, item: "jarnmalm", dep: 1, t: 1.6, resp: 9 },
  { n: "Kolflöts", lvl: 30, xp: 50, item: "stenkol", dep: 1, t: 1.8, resp: 15 },
  { n: "Silverådra", lvl: 40, xp: 75, item: "silvermalm", dep: 1, t: 2.0, resp: 20 },
  { n: "Guldådra", lvl: 55, xp: 110, item: "guldmalm", dep: 1, t: 2.2, resp: 30 },
  { n: "Stjärnmalm", lvl: 70, xp: 170, item: "stjarnmalm", dep: 1, t: 2.5, resp: 45 },
  { n: "Runsten", lvl: 85, xp: 260, item: "runsten", dep: 1, t: 2.8, resp: 70 },
];
const L_FISH: LRes[] = [
  { n: "Abborrstim", lvl: 1, xp: 12, item: "ra_abborre", dep: 0, t: 1.7, resp: 0 },
  { n: "Strömmingsstim", lvl: 5, xp: 18, item: "ra_stromming", dep: 0, t: 1.7, resp: 0 },
  { n: "Gäddvass", lvl: 12, xp: 30, item: "ra_gadda", dep: 0, t: 1.9, resp: 0 },
  { n: "Torskgrund", lvl: 20, xp: 42, item: "ra_torsk", dep: 0, t: 2.0, resp: 0 },
  { n: "Laxström", lvl: 30, xp: 60, item: "ra_lax", dep: 0, t: 2.1, resp: 0 },
  { n: "Havsöringsdjup", lvl: 45, xp: 90, item: "ra_havsoring", dep: 0, t: 2.3, resp: 0 },
  { n: "Svärdfiskdjup", lvl: 70, xp: 150, item: "ra_svardfisk", dep: 0, t: 2.6, resp: 0 },
  { n: "Hälleflundrabank", lvl: 85, xp: 230, item: "ra_halleflundra", dep: 0, t: 2.9, resp: 0 },
];
const L_COOK: Record<string, { out: string; lvl: number; xp: number }> = {
  ra_abborre: { out: "abborre", lvl: 1, xp: 15 }, ra_stromming: { out: "stromming", lvl: 5, xp: 22 }, ra_gadda: { out: "gadda", lvl: 12, xp: 36 },
  ra_torsk: { out: "torsk", lvl: 20, xp: 50 }, ra_lax: { out: "lax", lvl: 30, xp: 70 }, ra_havsoring: { out: "havsoring", lvl: 45, xp: 105 },
  ra_svardfisk: { out: "svardfisk", lvl: 70, xp: 170 }, ra_halleflundra: { out: "halleflundra", lvl: 85, xp: 250 },
};
const L_FIREXP: Record<string, number> = { bjorkved: 10, granved: 22, ekved: 40, tallved: 65, idegransved: 95, lyktved: 140 };
type LRecipe = { out: string; need: Record<string, number>; lvl: number; xp: number };
const L_SMELT: LRecipe[] = [
  { out: "kopparbarre", need: { kopparmalm: 1 }, lvl: 1, xp: 8 },
  { out: "jarnbarre", need: { jarnmalm: 1 }, lvl: 15, xp: 20 },
  { out: "stalbarre", need: { jarnmalm: 1, stenkol: 1 }, lvl: 30, xp: 34 },
  { out: "silverbarre", need: { silvermalm: 1 }, lvl: 40, xp: 48 },
  { out: "guldbarre", need: { guldmalm: 1 }, lvl: 55, xp: 70 },
  { out: "stjarnbarre", need: { stjarnmalm: 1, stenkol: 2 }, lvl: 70, xp: 110 },
];
const L_SMITH: LRecipe[] = [
  { out: "kopparsvard", need: { kopparbarre: 2 }, lvl: 1, xp: 25 },
  { out: "kopparbrynja", need: { kopparbarre: 3 }, lvl: 3, xp: 40 },
  { out: "jarnsvard", need: { jarnbarre: 2 }, lvl: 15, xp: 55 },
  { out: "jarnbrynja", need: { jarnbarre: 3 }, lvl: 18, xp: 85 },
  { out: "stalsvard", need: { stalbarre: 2 }, lvl: 30, xp: 110 },
  { out: "stalbrynja", need: { stalbarre: 3 }, lvl: 33, xp: 165 },
  { out: "stjarnsvard", need: { stjarnbarre: 2 }, lvl: 75, xp: 300 },
  { out: "stjarnbrynja", need: { stjarnbarre: 3 }, lvl: 80, xp: 450 },
];
const L_SHOP: { id: string; p: number }[] = [{ id: "brod", p: 10 }, { id: "kopparsvard", p: 90 }, { id: "kopparbrynja", p: 140 }, { id: "jarnsvard", p: 320 }, { id: "jarnbrynja", p: 450 }];
type LMonDef = { n: string; lvl: number; hp: number; hit: number; def: number; c0: number; c1: number; drops: [string, number][]; aggro: boolean; speed: number; resp: number; b: number; hl?: number; sc?: number; tc?: LV3; boss?: boolean; spec?: string; rare?: [string, number][] };
const L_MON: LMonDef[] = [
  { n: "Vildsvin", lvl: 2, hp: 7, hit: 1, def: 0, c0: 1, c1: 5, drops: [["ra_abborre", 0.15]], aggro: false, speed: 2.2, resp: 12, b: 0 },
  { n: "Varg", lvl: 10, hp: 18, hit: 2, def: 6, c0: 4, c1: 12, drops: [["vargskinn", 0.5]], aggro: false, speed: 3.0, resp: 14, b: 1 },
  { n: "Grottkrypare", lvl: 18, hp: 30, hit: 4, def: 12, c0: 8, c1: 20, drops: [["jarnmalm", 0.3], ["kopparbarre", 0.15]], aggro: false, speed: 2.4, resp: 15, b: 2 },
  { n: "Stråtrövare", lvl: 25, hp: 42, hit: 5, def: 18, c0: 15, c1: 35, drops: [["jarnbarre", 0.2], ["brod", 0.4]], aggro: true, speed: 2.8, resp: 16, b: -1, hl: 0 },
  { n: "Svartkappa", lvl: 35, hp: 110, hit: 8, def: 26, c0: 150, c1: 220, drops: [["stalbarre", 1]], aggro: true, speed: 2.6, resp: 90, b: -1, hl: 1, boss: true, spec: "Svartkappa förbereder ett dolkhugg!", rare: [["svartkappans_dolk", 0.25]] },
  { n: "Björn", lvl: 32, hp: 75, hit: 7, def: 24, c0: 20, c1: 45, drops: [["bjornskinn", 0.6]], aggro: false, speed: 2.6, resp: 20, b: 0, sc: 1.55, tc: [1.2, 0.95, 0.78] },
  { n: "Fjällvarg", lvl: 44, hp: 100, hit: 9, def: 32, c0: 30, c1: 60, drops: [["fjallskinn", 0.5]], aggro: true, speed: 3.2, resp: 20, b: 1, sc: 1.25, tc: [1.55, 1.55, 1.5] },
  { n: "Askvandrare", lvl: 52, hp: 130, hit: 11, def: 38, c0: 45, c1: 90, drops: [["guldmalm", 0.3], ["stalbarre", 0.3]], aggro: true, speed: 2.6, resp: 22, b: -1, hl: 2 },
  { n: "Draug", lvl: 64, hp: 180, hit: 14, def: 46, c0: 60, c1: 120, drops: [["stjarnmalm", 0.25], ["silverbarre", 0.35]], aggro: true, speed: 2.4, resp: 24, b: -1, hl: 3 },
  { n: "Draugkungen", lvl: 85, hp: 480, hit: 20, def: 62, c0: 600, c1: 900, drops: [["stjarnbarre", 1], ["runsten", 0.5]], aggro: true, speed: 2.5, resp: 240, b: -1, hl: 4, boss: true, spec: "Draugkungen samlar dödsmörker!", rare: [["draugkronan", 0.18]] },
  { n: "Skogsråtta", lvl: 3, hp: 6, hit: 1, def: 0, c0: 1, c1: 4, drops: [["ben", 0.6]], aggro: false, speed: 2.6, resp: 10, b: 0, sc: 0.55, tc: [0.8, 0.8, 0.88] },
  { n: "Jättekrabba", lvl: 14, hp: 26, hit: 3, def: 10, c0: 6, c1: 16, drops: [["ra_torsk", 0.4], ["ben", 0.3]], aggro: false, speed: 1.8, resp: 14, b: 3 },
  { n: "Vätte-spejare", lvl: 8, hp: 14, hit: 2, def: 4, c0: 3, c1: 10, drops: [["brod", 0.4]], aggro: true, speed: 3.0, resp: 12, b: -1, hl: 5 },
  { n: "Mosstroll", lvl: 22, hp: 40, hit: 4, def: 14, c0: 10, c1: 26, drops: [["ekved", 0.3], ["ben", 0.3]], aggro: false, speed: 2.2, resp: 16, b: 4, tc: [0.85, 1.15, 0.75] },
  { n: "Skelettkrigare", lvl: 38, hp: 85, hit: 7, def: 28, c0: 20, c1: 50, drops: [["jatteben", 0.5], ["silvermalm", 0.3]], aggro: true, speed: 2.4, resp: 18, b: -1, hl: 6 },
  { n: "Skuggriddare", lvl: 58, hp: 150, hit: 12, def: 42, c0: 50, c1: 110, drops: [["stalbrynja", 0.08], ["guldbarre", 0.3]], aggro: true, speed: 2.6, resp: 22, b: -1, hl: 7 },
  { n: "Eldande", lvl: 48, hp: 110, hit: 10, def: 34, c0: 35, c1: 80, drops: [["stenkol", 0.6]], aggro: true, speed: 2.8, resp: 20, b: 5 },
  { n: "Bergstroll", lvl: 56, hp: 160, hit: 12, def: 40, c0: 50, c1: 100, drops: [["guldmalm", 0.4]], aggro: true, speed: 2.2, resp: 22, b: 4, sc: 1.35, tc: [0.95, 0.92, 1.0] },
  { n: "Isjätte", lvl: 70, hp: 230, hit: 15, def: 50, c0: 80, c1: 150, drops: [["ra_svardfisk", 0.3], ["jatteben", 0.5]], aggro: true, speed: 2.3, resp: 26, b: 4, sc: 1.7, tc: [0.95, 1.2, 1.55] },
  { n: "Stenkoloss", lvl: 78, hp: 280, hit: 17, def: 56, c0: 90, c1: 170, drops: [["stjarnmalm", 0.4], ["runsten", 0.12]], aggro: true, speed: 1.9, resp: 28, b: 6, sc: 1.3 },
  { n: "Runväktare", lvl: 88, hp: 340, hit: 19, def: 64, c0: 120, c1: 220, drops: [["runsten", 0.4], ["diamant", 0.06]], aggro: true, speed: 2.1, resp: 30, b: 6, sc: 1.45, tc: [0.75, 1.1, 1.15] },
  { n: "Skogstrollet Gorm", lvl: 25, hp: 220, hit: 7, def: 20, c0: 250, c1: 400, drops: [["ekved", 1]], aggro: true, speed: 2.3, resp: 180, b: 4, sc: 2.1, tc: [0.8, 1.15, 0.7], boss: true, spec: "Gorm höjer sin klubba för ett krossande slag!", rare: [["gorms_klubba", 0.25]] },
  { n: "Kustkraken Blågap", lvl: 42, hp: 380, hit: 10, def: 32, c0: 450, c1: 700, drops: [["ra_havsoring", 1]], aggro: true, speed: 1.9, resp: 200, b: 3, sc: 2.6, tc: [0.55, 0.8, 1.5], boss: true, spec: "Blågap laddar en tidvattenklo!", rare: [["blagaps_skold", 0.22]] },
  { n: "Gravkungen Malakor", lvl: 58, hp: 560, hit: 14, def: 44, c0: 700, c1: 1100, drops: [["silverbarre", 1]], aggro: true, speed: 2.4, resp: 240, b: -1, hl: 8, sc: 1.55, boss: true, spec: "Malakor åkallar gravkyla!", rare: [["malakors_klinga", 0.2]] },
  { n: "Urjätten Frostkäft", lvl: 74, hp: 800, hit: 18, def: 54, c0: 1000, c1: 1600, drops: [["stjarnmalm", 1]], aggro: true, speed: 2.2, resp: 270, b: 4, sc: 2.7, tc: [0.9, 1.15, 1.6], boss: true, spec: "Frostkäft andas in för ett isvrål!", rare: [["frostkaft_rustning", 0.18]] },
  { n: "Stjärndraken Solbrand", lvl: 92, hp: 1200, hit: 24, def: 66, c0: 2000, c1: 3200, drops: [["stjarnbarre", 1], ["drakfjall", 0.6]], aggro: true, speed: 2.4, resp: 300, b: 7, sc: 2.0, boss: true, spec: "Solbrand laddar eldsflamma!", rare: [["solbrand_svard", 0.15]] },
];
const L_LOOT_LO: [string, number][] = [["ben", 30], ["brod", 18], ["kopparmalm", 14], ["ra_abborre", 12], ["ra_stromming", 10], ["kopparbarre", 8], ["jarnmalm", 4], ["abborre", 6]];
const L_LOOT_MID: [string, number][] = [["ben", 10], ["jarnmalm", 14], ["silvermalm", 10], ["guldmalm", 6], ["torsk", 12], ["lax", 10], ["ra_lax", 8], ["stalbarre", 6], ["safir", 6], ["smaragd", 3], ["jarnsvard", 3], ["jarnbrynja", 3], ["stalsvard", 1.5]];
const L_LOOT_HI: [string, number][] = [["jatteben", 12], ["guldmalm", 10], ["stjarnmalm", 8], ["runsten", 4], ["svardfisk", 12], ["havsoring", 10], ["guldbarre", 8], ["smaragd", 8], ["rubin", 5], ["diamant", 2], ["stalbrynja", 3], ["stjarnsvard", 1], ["stjarnbrynja", 1]];
const L_LOOT_BOSS: [string, number][] = [["guldbarre", 12], ["stjarnbarre", 8], ["runsten", 8], ["halleflundra", 12], ["svardfisk", 10], ["rubin", 10], ["smaragd", 10], ["diamant", 6], ["stalbrynja", 4], ["stjarnsvard", 3], ["stjarnbrynja", 3]];
function lPick(t: [string, number][]) { let s = 0; for (const [, w] of t) s += w; let r = Math.random() * s; for (const [it, w] of t) { r -= w; if (r <= 0) return it; } return t[0][0]; }
/** harder monster -> more and rarer drops; bosses always give 3-5 plus a chance at unique gear */
function lRollLoot(md: LMonDef): string[] {
  const out: string[] = [];
  const tier = md.boss ? L_LOOT_BOSS : md.lvl <= 15 ? L_LOOT_LO : md.lvl <= 45 ? L_LOOT_MID : L_LOOT_HI;
  const extra = Math.random() < 0.45 ? 1 : 0;
  const n = md.boss ? 3 + Math.floor(Math.random() * 3) : md.lvl <= 15 ? 1 + extra : md.lvl <= 45 ? 2 + extra : 3 + extra;
  for (const [it, ch] of md.drops) if (out.length < n && Math.random() < Math.min(1, ch * 1.5)) out.push(it);
  while (out.length < n) out.push(lPick(tier));
  if (md.rare) for (const [it, ch] of md.rare) if (Math.random() < ch) out.push(it);
  return out;
}
// XP curve: level 1 to 99. Early levels come quickly, the last ones take a long time.
const L_XPT: number[] = (() => { const t = [0, 0]; let s = 0; for (let l = 1; l < 99; l++) { s += Math.floor(l * 22 + 16 * Math.pow(1.098, l)); t.push(s); } return t; })();
function lXpFor(l: number) { return L_XPT[Math.max(1, Math.min(99, l))]; }
function lLvl(xp: number) { let l = 1; while (l < 99 && xp >= L_XPT[l + 1]) l++; return l; }
function lUnlocks(s: LSkill): [number, string][] {
  const low = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  const fish = (id: string) => low(LIT[id].n.replace("Rå ", ""));
  let out: [number, string][] = [];
  if (s === "hugg") out = L_TREES.map((t) => [t.lvl, "Hugga " + low(t.n)] as [number, string]);
  else if (s === "gruva") out = L_ROCKS.map((t) => [t.lvl, "Bryta " + low(t.n)] as [number, string]);
  else if (s === "fiske") out = L_FISH.map((t) => [t.lvl, "Fånga " + fish(t.item)] as [number, string]);
  else if (s === "mat") out = Object.keys(L_COOK).map((k) => [L_COOK[k].lvl, "Tillaga " + fish(k)] as [number, string]);
  else if (s === "smide") out = [...L_SMELT.map((r) => [r.lvl, "Smälta " + low(LIT[r.out].n)] as [number, string]), ...L_SMITH.map((r) => [r.lvl, "Smida " + low(LIT[r.out].n)] as [number, string])];
  else out = [...Object.keys(LIT).filter((k) => LIT[k].slot).map((k) => [LIT[k].req || 1, "Bära " + low(LIT[k].n)] as [number, string]), [25, "Klara stråtrövarna"], [50, "Utforska Ruinerna"], [99, "Mästare i strid"]];
  return out.sort((a, b) => a[0] - b[0]);
}

type LEnt = {
  id: number; kind: "tree" | "rock" | "fish" | "npc" | "station" | "fire";
  sub: number; x: number; z: number; y: number; rot: number; r: number; h: number;
  down: number; shake: number; name: string; life: number; sc?: number;
};
type LNpcDef = { n: string; x: number; z: number; look: LLook; role: "q0" | "q1" | "q2" | "shop" | "smith" };
type LLook = { skin: LV3; hair: LV3; shirt: LV3; pants: LV3; boots: LV3; hood?: LV3; cape?: LV3; sash?: LV3; beard?: boolean; skirt?: boolean; scale?: number; hat?: LV3; apron?: LV3; vest?: LV3; helm?: LV3; tabard?: LV3; shawl?: LV3; swest?: boolean };

type LWorld = {
  H: Float32Array; walk: Uint8Array; ash: Float32Array; occH: Float32Array; deck: Float32Array; fo: Uint8Array; occ: Uint8Array;
  trees: { x: number; z: number; t: number; v: number; M: LM4 }[];
  ents: LEnt[]; chunks: { cx: number; cz: number; mb: LMB }[]; water: number[];
  spawns: { t: number; x: number; z: number }[];
  bld: [number, number, number, number, number, string][]; piers: [number, number, number, number][];
};
function lSegDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l));
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
const L_PATHS: number[][] = [
  [96, 100, 86, 98, 76, 97, 64, 92, 52, 84, 40, 74, 30, 62],
  [96, 100, 95, 86, 93, 75, 92, 69],
  [96, 100, 103, 105, 109, 110],
  [96, 100, 106, 94, 114, 88, 120, 78, 124, 70],
  [96, 100, 100.5, 107, 101.5, 113, 100, 119],
  [93, 75, 100, 60, 104, 46, 106, 30],
  [96, 100, 112, 99, 132, 100, 148, 106, 158, 114],
  [40, 74, 36, 84, 33, 91],
];
function lPathW(x: number, z: number) {
  let d = 99;
  for (const p of L_PATHS) for (let i = 0; i + 3 < p.length; i += 2) d = Math.min(d, lSegDist(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]));
  return lSmooth(1.9, 0.7, d + (lNoise(x * 0.7, z * 0.7) - 0.5) * 0.8);
}
function lLakeD(x: number, z: number) {
  const a = Math.atan2(z - 121, x - 120);
  const r = 12.5 + Math.sin(a * 3 + 1) * 2.2 + Math.cos(a * 5) * 1.2;
  return Math.hypot(x - 120, z - 121) / r;
}
// the sea: southern and western coast close to Lyktby
function lSoftP(u: number) { return u > 30 ? u : 6 * Math.log(1 + Math.exp(u / 6)); }
function lSoftQ(u: number) { return u > 20 ? u : 4 * Math.log(1 + Math.exp(u / 4)); }
function lCoastZ(x: number) { return 121 - 0.95 * lSoftP(62 - x) + 1.5 * lSoftQ(x - 108) + (lNoise(x * 0.06, 3.7) - 0.5) * 6 + (lNoise(x * 0.21, 9.1) - 0.5) * 1.6; }
function lSeaD(x: number, z: number) { const s = lCoastZ(x + 0.5) - lCoastZ(x - 0.5); return (z - lCoastZ(x)) / Math.sqrt(1 + s * s); }
function lHeightFn(x: number, z: number) {
  const ox = x - L_OFF, oz = z - L_OFF;
  let h = (lFbm(ox * 0.045, oz * 0.045) - 0.5) * 3.2 + 0.9;
  const e = Math.min(x, z, LN - x, LN - z);
  if (e < 12) h += Math.pow(12 - e, 1.55) * 0.55 * (0.6 + 0.8 * lFbm(x * 0.09 + 5, z * 0.09));
  h += lSmooth(46, 16, z) * (2.0 + 3.4 * lFbm(x * 0.05 + 11, z * 0.05));
  const dm = Math.hypot((x - 92) * 0.9, z - 59);
  h += 5.2 * lSmooth(17, 4, dm) * (0.75 + 0.5 * lFbm(ox * 0.15, oz * 0.15 + 9));
  const dr = Math.hypot(x - 163, z - 118);
  if (dr < 22) h = h + (1.3 + (lFbm(x * 0.2, z * 0.2) - 0.5) * 0.4 - h) * lSmooth(22, 12, dr);
  const dl = lLakeD(x, z);
  if (dl < 1.35) h = h + (-2.0 - h) * lSmooth(1.35, 0.75, dl);
  const dv = Math.hypot(x - 96, z - 100);
  if (dv < 15) h = h + (0.75 - h) * lSmooth(15, 8, dv);
  const pw = lPathW(x, z);
  if (pw > 0 && dl > 1.05) h = h - pw * 0.12;
  const sd = lSeaD(x, z);
  if (sd > -10) { const t = sd < 0 ? 0.1 - sd * 0.075 : Math.max(-2.9, 0.1 - sd * 0.42); h = h + (t - h) * lSmooth(-10, -3.5, sd); }
  return h;
}
function lAshAt(x: number, z: number) {
  const ox = x - L_OFF, oz = z - L_OFF;
  return lSmooth(56, 66, ox + (lNoise(ox * 0.2, oz * 0.2) - 0.5) * 6) * lSmooth(46, 36, oz + (lNoise(oz * 0.2, ox * 0.2) - 0.5) * 6) * lSmooth(14, 26, z) * lSmooth(178, 160, x);
}

const L_LOOK_PLAYER: LLook = { skin: lCol("#c99a7c"), hair: lCol("#4a3324"), shirt: lCol("#3f4d36"), pants: lCol("#4a4136"), boots: lCol("#2e241c"), sash: lCol("#3a2a1c") };
const L_NPCS: LNpcDef[] = [
  { n: "Tyra, byäldste", x: 94, z: 97, role: "q0", look: { skin: lCol("#d8b49c"), hair: lCol("#c9c4bc"), shirt: lCol("#5a4a6a"), pants: lCol("#3a3340"), boots: lCol("#2a2420"), skirt: true, shawl: lCol("#8a6a4a") } },
  { n: "Siv, handlare", x: 101, z: 95, role: "shop", look: { skin: lCol("#c69c80"), hair: lCol("#7a4a2a"), shirt: lCol("#c9b48a"), pants: lCol("#4a5a3a"), boots: lCol("#2a2420"), skirt: true, vest: lCol("#2f5a3a"), hat: lCol("#7a2a24") } },
  { n: "Hilda, smed", x: 89, z: 104, role: "smith", look: { skin: lCol("#c08e70"), hair: lCol("#8a3a20"), shirt: lCol("#5a3f2e"), pants: lCol("#38302a"), boots: lCol("#1e1814"), sash: lCol("#2c2420"), apron: lCol("#4a3222") } },
  { n: "Ebbe, fiskare", x: 102, z: 117, role: "q1", look: { skin: lCol("#c7987a"), hair: lCol("#9a948a"), shirt: lCol("#3d5566"), pants: lCol("#3c3a34"), boots: lCol("#22201c"), beard: true, hat: lCol("#d2a62e"), swest: true } },
  { n: "Runa, vakt", x: 109, z: 92, role: "q2", look: { skin: lCol("#d0a486"), hair: lCol("#d6b878"), shirt: lCol("#6e6e70"), pants: lCol("#3a3a3c"), boots: lCol("#222222"), cape: lCol("#2f3d5a"), helm: lCol("#8a8c90"), tabard: lCol("#2f3d5a") } },
];
// places shown on the world map
const L_AREAS: [string, number, number][] = [
  ["Lyktby", 96, 88.5], ["Solkusten", 72, 114], ["Havet", 70, 150], ["Ängarna", 128, 92], ["Mörkskogen", 72, 84], ["Djupa skogen", 33, 68],
  ["Gruvberget", 92, 52], ["Norra höjderna", 70, 24], ["Brända marken", 140, 79], ["Ruinerna", 163, 106], ["Spegelsjön", 120, 136], ["Klippudden", 17, 115],
];
const L_BANKHUS: [number, number] = [96, 86.5];
const L_BANKIR: LLook = { skin: lCol("#d2a888"), hair: lCol("#8a8680"), shirt: lCol("#e8e0d0"), pants: lCol("#2a2a34"), boots: lCol("#1a1410"), vest: lCol("#2a3a5a"), hat: lCol("#1e1e24"), sash: lCol("#c9a44a") };
const L_POI: [string, number, number, string][] = [
  ["by", 96, 100, "Lyktby"], ["butik", 101, 94, "Handelsbod"], ["smedja", 88, 102, "Smedja"], 
  ["fiske", 100, 127, "Solbryggan"], ["fiske", 111, 113, "Sjöbryggan"], ["fiske", 27, 98, "Västra bryggan"], ["fiske", 88, 123.5, "Strandfiske"],
  ["gruva", 92, 66, "Gruvan"], ["gruva", 104, 21, "Fjällgruvor"], ["gruva", 140, 17, "Stjärnmalm"],
  ["fara", 124, 66, "Stråtrövare (25)"], ["fara", 40, 46, "Björnar (32)"], ["fara", 88, 31, "Fjällvargar (44)"], ["fara", 146, 52, "Askvandrare (52)"], ["fara", 166, 122, "Draugar (64)"],
  ["fara", 74, 79, "Vättar (8)"], ["fara", 46, 62, "Mosstroll (22)"], ["fara", 64, 121, "Krabbor (14)"], ["fara", 106, 44, "Bergstroll (56)"], ["fara", 50, 15, "Isjättar (70)"],
  ["fara", 122, 30, "Stenkolosser (78)"], ["fara", 132, 86, "Eldandar (48)"], ["fara", 156, 92, "Skuggriddare (58)"], ["fara", 148, 104, "Skelett (38)"], ["fara", 178, 108, "Runväktare (88)"],
];


/* ---------- geometry ---------- */
function lgSpruce(mb: LMB, seed: number) {
  const r = lRng(seed), H = 6.5 + r() * 3;
  mb.cyl(0, 0, 0, 0.2, 0.05, H, 7, lCol("#4a3626"), 8, false, lCol("#3a2a1e"));
  const layers = 7 + Math.floor(r() * 2);
  for (let i = 0; i < layers; i++) {
    const t = i / layers, y = 1.1 + t * (H - 1.6), rad = (1 - t) * 1.9 + 0.35;
    const g = 0.7 + r() * 0.35;
    mb.cyl(0, y, 0, rad, 0.06, Math.min(1.9, H - y + 0.3), 9, lJit(lCol("#1d3020"), g * 0.8), 2, true, lJit(lCol("#34502f"), g), 0.35, seed * 13 + i);
  }
}
function lgBirch(mb: LMB, seed: number) {
  const r = lRng(seed), H = 5.5 + r() * 2.5;
  const segs = 9;
  for (let i = 0; i < segs; i++) {
    const t = i / segs, rr = 0.17 * (1 - t * 0.6), rr2 = 0.17 * (1 - (t + 1 / segs) * 0.6);
    const dark = r() < 0.35;
    mb.cyl(0, (t * H), 0, rr, rr2, H / segs, 7, dark ? lCol("#3a3632") : lCol("#d8d4ca", 0.85 + r() * 0.2), 8, false);
  }
  // Small irregular bark knots break up the clean, repeated trunk silhouette.
  for (let i = 0; i < 5; i++) {
    const a = r() * Math.PI * 2, y = 0.8 + r() * (H - 1.4), d = 0.158 * (1 - (y / H) * 0.6);
    const k = 0.035 + r() * 0.018;
    mb.blob(Math.cos(a) * d, y, Math.sin(a) * d, k, 0.07 + r() * 0.045, 0.025, 3, 5, 0.2, seed * 17 + i, () => lCol("#655d53"), 2);
  }
  const lc = lCol("#34441e"), lc2 = lCol("#4e5e26");
  lCanopy = [0, H * 0.72, 0];
  for (let i = 0; i < 24; i++) {
    const a = r() * Math.PI * 2, d = 0.2 + r() * 1.15, y = H * (0.45 + r() * 0.55);
    const s = 0.32 + r() * 0.36;
    mb.blob(Math.cos(a) * d, y, Math.sin(a) * d, s, s * 0.8, s, 4, 6, 0.3, seed + i, (x, yy) => lJit(yy > y ? lc2 : lc, 0.75 + lNoise(x * 3, yy * 3) * 0.3), 2);
  }
  lCanopy = null;
}
function lgOak(mb: LMB, seed: number) {
  const r = lRng(seed), H = 3.2 + r() * 0.8;
  const bark = lCol("#3e3226");
  mb.cyl(0, 0, 0, 0.55, 0.36, H, 9, bark, 8, false, bark, 0.25, seed);
  const base = mb.T;
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.28;
    mb.set(lmT(base, 0, H * 0.8, 0, 0.9, a, 0, 1, 1, 1)); mb.cyl(0, 0, 0, 0.22, 0.1, 2.2, 6, bark, 8, false);
  }
  mb.set(base);
  const lc = lCol("#2f4422"), lc2 = lCol("#4d6230");
  lCanopy = [0, H + 2.0, 0];
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.28, d = r() * 2.0, y = H + 0.8 + r() * 2.2;
    const s = 1.3 + r() * 0.8;
    mb.blob(Math.cos(a) * d, y, Math.sin(a) * d, s, s * 0.8, s, 4, 8, 0.38, seed * 3 + i, (x, yy) => lJit(yy > y ? lc2 : lc, 0.7 + lNoise(x * 2, yy * 2) * 0.5), 2);
  }
  lCanopy = null;
}
function lgDead(mb: LMB, seed: number) {
  const r = lRng(seed), H = 3 + r() * 3, c = lCol("#1c1916");
  mb.cyl(0, 0, 0, 0.22, 0.06, H, 6, c, 8, false, lCol("#2a2520"));
  const base = mb.T;
  for (let i = 0; i < 3; i++) {
    mb.set(lmT(base, 0, H * (0.4 + r() * 0.4), 0, 0.8 + r() * 0.5, r() * 6.28, 0, 1, 1, 1));
    mb.cyl(0, 0, 0, 0.08, 0.02, 1 + r() * 1.2, 5, c, 0, false);
  }
  mb.set(base);
}
function lgSpruceLo(mb: LMB) {
  mb.cyl(0, 0, 0, 0.2, 0.05, 7.5, 5, lCol("#4a3626"), 8, false);
  for (let i = 0; i < 3; i++) { const t = i / 3, y = 1.1 + t * 5.9, rad = (1 - t) * 1.9 + 0.35; mb.cyl(0, y, 0, rad, 0.06, Math.min(2.6, 7.8 - y), 7, lJit(lCol("#1d3020"), 0.72), 2, true, lJit(lCol("#34502f"), 0.9), 0.3, 5 + i); }
}
function lgLeafLo(mb: LMB, oak: boolean) {
  const H = oak ? 3.6 : 6.6, lc = lCol(oak ? "#2f4422" : "#34441e"), lc2 = lCol(oak ? "#4d6230" : "#4e5e26");
  mb.cyl(0, 0, 0, oak ? 0.5 : 0.16, oak ? 0.34 : 0.07, oak ? H + 1 : H, 5, oak ? lCol("#3e3226") : lCol("#d0ccc2"), 8, false);
  lCanopy = [0, oak ? H + 2 : H * 0.72, 0];
  const P = oak ? [[0, H + 1.6, 0, 2.4], [1.2, H + 1.0, 0.6, 1.6], [-1.0, H + 1.2, -0.8, 1.7]] : [[0, H * 0.78, 0, 1.0], [0.4, H * 0.58, 0.3, 0.8], [-0.4, H * 0.62, -0.3, 0.8]];
  for (const [x, y, z, r] of P) mb.blob(x, y, z, r, r * 0.85, r, 3, 6, 0.3, 7, (xx, yy) => lJit(yy > y ? lc2 : lc, 0.8), 2);
  lCanopy = null;
}
function lgStump(mb: LMB, c: LV3) { mb.cyl(0, 0, 0, 0.36, 0.3, 0.45, 8, c, 8, false); mb.cyl(0, 0.45, 0, 0.3, 0.3, 0.001, 8, lCol("#b89a70"), 0, true); }
function lgRock(mb: LMB, seed: number, s: number, kind: number) {
  const base = kind === 2 ? lCol("#3a3836") : kind === 6 ? lCol("#3e4644") : lCol("#6a6660");
  mb.blob(0, s * 0.35, 0, s, s * 0.7, s * 0.9, 6, 9, 0.32, seed, (x, y, z) => lJit(base, 0.65 + lNoise(x * 4 + seed, z * 4 + y * 3) * 0.6), 9);
  if (kind >= 0) {
    const oc = [lCol("#b8683a"), lCol("#8a3e2a"), lCol("#0b0b0c"), lCol("#d8dce4"), lCol("#e8b830"), lCol("#2a3c9a"), lCol("#167a62")][kind] || lCol("#b8683a");
    const oc2 = kind === 0 ? lCol("#4f8a6a") : oc;
    const om = kind >= 5 ? 3 : 10;
    const r = lRng(seed * 7);
    for (let i = 0; i < 9; i++) {
      const a = r() * 6.28, el = 0.2 + r() * 0.9;
      const x = Math.cos(a) * Math.cos(el) * s * 0.85, y = s * 0.35 + Math.sin(el) * s * 0.6, z = Math.sin(a) * Math.cos(el) * s * 0.78;
      const k = 0.1 + r() * 0.14;
      mb.blob(x, y, z, k * s, k * s * 0.7, k * s, 3, 5, 0.3, seed + i, () => (i % 3 === 0 ? oc2 : oc), om);
    }
  }
}
function lgBush(mb: LMB, seed: number) {
  const r = lRng(seed), c = lCol(r() < 0.5 ? "#2c4222" : "#3b4a26");
  lCanopy = [0, 0.2, 0];
  for (let i = 0; i < 3; i++) mb.blob((r() - 0.5) * 0.8, 0.35 + r() * 0.2, (r() - 0.5) * 0.8, 0.55, 0.45, 0.55, 4, 6, 0.4, seed + i, (x, y) => lJit(c, 0.7 + y * 0.5), 2);
  lCanopy = null;
}
function lgTuft(mb: LMB, seed: number, c: LV3) {
  const r = lRng(seed);
  for (let i = 0; i < 4; i++) {
    const a = r() * 3.14, h = 0.25 + r() * 0.3, w = 0.05, ox = (r() - 0.5) * 0.3, oz = (r() - 0.5) * 0.3, lean = (r() - 0.5) * 0.2;
    const ca = Math.cos(a) * w, sa = Math.sin(a) * w;
    const cc = lJit(c, 0.75 + r() * 0.5);
    mb.v(ox - ca, 0, oz - sa, 0, 1, 0, lJit(cc, 0.6), 2); mb.v(ox + ca, 0, oz + sa, 0, 1, 0, lJit(cc, 0.6), 2); mb.v(ox + lean, h, oz + lean, 0, 1, 0, cc, 2);
  }
}
function lgHouse(mb: LMB, w: number, d: number, hh: number, wall: LV3) {
  const base = mb.T, white = lCol("#d9d4c8"), roof = lCol("#34302e"), stone = lCol("#5c5852");
  mb.box(0, -0.05, 0, w + 0.55, 0.5, d + 0.55, lJit(stone, 0.8), 6);
  mb.box(0, 0.2, 0, w + 0.3, 0.5, d + 0.3, stone, 6);
  mb.box(0, 0.45 + hh / 2, 0, w, hh, d, wall, 4);
  mb.box(0, 0.45 + hh - 0.06, 0, w + 0.08, 0.14, d + 0.08, white);
  mb.box(0, 0.5, 0, w + 0.06, 0.1, d + 0.06, white);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.box(sx * w / 2, 0.45 + hh / 2, sz * d / 2, 0.16, hh, 0.16, white);
  // windows
  for (const sx of [-0.28, 0.28]) {
    mb.box(sx * w, 0.45 + hh * 0.55, d / 2 + 0.03, 0.7, 0.8, 0.06, white);
    mb.box(sx * w, 0.45 + hh * 0.55, d / 2 + 0.06, 0.5, 0.6, 0.04, lCol("#ffb860", 0.2), 3);
    mb.box(sx * w, 0.45 + hh * 0.55, d / 2 + 0.085, 0.06, 0.6, 0.03, white);
    mb.box(sx * w, 0.45 + hh * 0.55, d / 2 + 0.085, 0.5, 0.06, 0.03, white);
    mb.box(sx * w, 0.45 + hh * 0.55 - 0.42, d / 2 + 0.1, 0.8, 0.07, 0.14, white);
    mb.box(sx * w, 0.45 + hh * 0.55, -d / 2 - 0.03, 0.7, 0.8, 0.06, white);
    mb.box(sx * w, 0.45 + hh * 0.55, -d / 2 - 0.06, 0.5, 0.6, 0.04, lCol("#ffb860", 0.16), 3);
  }
  mb.box(0, 0.45 + 0.85, d / 2 + 0.04, 0.8, 1.7, 0.08, lCol("#3a2b20"), 7);
  mb.box(0, 0.28, d / 2 + 0.35, 1.1, 0.22, 0.6, lCol("#6a665e"), 6);
  mb.box(0, 0.45 + 1.75, d / 2 + 0.05, 1.0, 0.12, 0.1, white);
  const pitch = 0.62, rl = (w / 2 + 0.35) / Math.cos(pitch);
  for (const s of [-1, 1]) {
    mb.set(lmT(base, s * (w / 4 + 0.08), 0.45 + hh + Math.tan(pitch) * (w / 4) - 0.02, 0, 0, 0, -s * pitch, 1, 1, 1));
    mb.box(0, 0, 0, rl, 0.14, d + 0.7, roof, 5, lJit(roof, 1.15));
  }
  mb.set(base);
  const top = 0.45 + hh, peak = top + Math.tan(pitch) * (w / 2);
  for (const s of [-1, 1]) {
    const z = s * (d / 2 + 0.001);
    const nrm: LV3 = [0, 0, s];
    mb.v(-w / 2, top, z, nrm[0], nrm[1], nrm[2], wall, 4);
    if (s > 0) { mb.v(w / 2, top, z, 0, 0, 1, wall, 4); mb.v(0, peak, z, 0, 0, 1, wall, 4); }
    else { mb.v(0, peak, z, 0, 0, -1, wall, 4); mb.v(w / 2, top, z, 0, 0, -1, wall, 4); }
  }
  mb.box(w * 0.22, peak - 0.2, -d * 0.2, 0.45, 1.4, 0.45, lCol("#6e5e56"), 6);
}
function lgLantern(mb: LMB) {
  mb.box(0, 1.2, 0, 0.12, 2.4, 0.12, lCol("#2a2018"));
  mb.box(0.25, 2.3, 0, 0.5, 0.08, 0.08, lCol("#2a2018"));
  mb.box(0.45, 2.05, 0, 0.22, 0.3, 0.22, lCol("#ffcf7a"), 3);
  mb.box(0.45, 2.24, 0, 0.28, 0.06, 0.28, lCol("#1a1612"));
}
function lgFence(mb: LMB, len: number) {
  const c = lCol("#6a5440");
  for (let i = 0; i <= len; i += 1.5) mb.box(i, 0.5, 0, 0.12, 1.0, 0.12, c, 7);
  mb.box(len / 2, 0.75, 0, len, 0.08, 0.06, c, 7); mb.box(len / 2, 0.4, 0, len, 0.08, 0.06, c, 7);
}

/* ---------- world build ---------- */
function lBuildWorld(): LWorld {
  const NV = LN + 1, H = new Float32Array(NV * NV), ash = new Float32Array(NV * NV), sea = new Float32Array(NV * NV);
  for (let z = 0; z < NV; z++) for (let x = 0; x < NV; x++) { H[z * NV + x] = lHeightFn(x, z); ash[z * NV + x] = lAshAt(x, z); sea[z * NV + x] = lSeaD(x, z); }
  const walk = new Uint8Array(LN * LN), occ = new Uint8Array(LN * LN), occH = new Float32Array(LN * LN), deck = new Float32Array(LN * LN).fill(-99), fo = new Uint8Array(LN * LN);
  for (let z = 0; z < LN; z++) for (let x = 0; x < LN; x++) {
    const a = H[z * NV + x], b = H[z * NV + x + 1], c = H[(z + 1) * NV + x], d = H[(z + 1) * NV + x + 1];
    const mn = Math.min(a, b, c, d), mx = Math.max(a, b, c, d), e = Math.min(x, z, LN - 1 - x, LN - 1 - z);
    walk[z * LN + x] = mn > 0.06 && mx - mn < 1.35 && e >= 11 ? 1 : 0;
  }
  const hAt = (x: number, z: number) => {
    const xi = Math.max(0, Math.min(LN - 1, Math.floor(x))), zi = Math.max(0, Math.min(LN - 1, Math.floor(z)));
    const fx = x - xi, fz = z - zi;
    const a = H[zi * NV + xi], b = H[zi * NV + xi + 1], c = H[(zi + 1) * NV + xi], d = H[(zi + 1) * NV + xi + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const CH = 16, NC = LN / CH;
  const chunks: { cx: number; cz: number; mb: LMB }[] = [];
  for (let cz = 0; cz < NC; cz++) for (let cx = 0; cx < NC; cx++) chunks.push({ cx: cx * CH + CH / 2, cz: cz * CH + CH / 2, mb: new LMB() });
  const chunkAt = (x: number, z: number) => chunks[Math.max(0, Math.min(NC - 1, Math.floor(z / CH))) * NC + Math.max(0, Math.min(NC - 1, Math.floor(x / CH)))].mb;
  // terrain
  const nrm = (x: number, z: number): LV3 => {
    const hx = H[z * NV + Math.min(LN, x + 1)] - H[z * NV + Math.max(0, x - 1)];
    const hz = H[Math.min(LN, z + 1) * NV + x] - H[Math.max(0, z - 1) * NV + x];
    const l = Math.hypot(hx, 2, hz); return [-hx / l, 2 / l, -hz / l];
  };
  const wts = (x: number, z: number): LV3 => {
    const h = H[z * NV + x], e = Math.min(x, z, LN - x, LN - z);
    const dm = Math.hypot((x - 92) * 0.9, z - 59), dv = Math.hypot(x - 96, z - 100), dr = Math.hypot(x - 163, z - 118);
    let dirt = lPathW(x, z) * 1.6 + lSmooth(9, 5, dv) * 0.9 + (h < 0.45 && lLakeD(x, z) < 1.5 ? 1.2 : 0) + lSmooth(14, 6, dr) * 0.5;
    let stone = lSmooth(14, 6, dm) * 1.4 + lSmooth(11, 6, e) * 1.3 + (h < -0.2 ? 0.6 : 0) + lSmooth(3.2, 5.5, h) * 0.9 + lSmooth(10, 3, dr) * 0.6;
    if (h < 0.1) dirt += 0.8;
    return [Math.max(0.05, 1 - stone * 0.6), dirt, stone];
  };
  const sandAt = (x: number, z: number) => { const s = sea[z * NV + x]; return lSmooth(-9.5, -5.5, s) * (H[z * NV + x] < 1.4 ? 1 : 0); };
  for (let z = 0; z < LN; z++) for (let x = 0; x < LN; x++) {
    const mb = chunkAt(x + 0.5, z + 0.5);
    const P = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]];
    const order = (x + z) % 2 === 0 ? [0, 2, 1, 0, 3, 2] : [0, 3, 1, 1, 3, 2];
    for (const i of order) {
      const [px, pz] = P[i], n = nrm(px, pz), w = wts(px, pz), sa = sandAt(px, pz);
      mb.v(px, H[pz * NV + px], pz, n[0], n[1], n[2], w, sa > 0.01 ? 1 - sa * 0.22 : 1 + ash[pz * NV + px] * 0.5);
    }
  }
  const ents: LEnt[] = [];
  let eid = 1;
  const addEnt = (kind: LEnt["kind"], sub: number, x: number, z: number, r: number, h: number, name: string, block = true) => {
    const e: LEnt = { id: eid++, kind, sub, x, z, y: hAt(x, z), rot: lHash(x * 7, z * 3) * 6.28, r, h, down: 0, shake: 0, name, life: 0 };
    ents.push(e);
    if (block) { occ[Math.floor(z) * LN + Math.floor(x)] = 1; walk[Math.floor(z) * LN + Math.floor(x)] = 0; }
    return e;
  };
  const place = (x: number, z: number, fn: (mb: LMB) => void, s = 1, rot?: number) => {
    const mb = chunkAt(x, z);
    mb.set(lmT(null, x, hAt(x, z) - 0.05, z, 0, rot === undefined ? lHash(x * 13, z * 17) * 6.28 : rot, 0, s, s, s));
    fn(mb);
    mb.set(lmId());
  };
  const free = (x: number, z: number) => {
    const xi = Math.floor(x), zi = Math.floor(z);
    if (xi < 1 || zi < 1 || xi >= LN - 1 || zi >= LN - 1) return false;
    return walk[zi * LN + xi] === 1 && occ[zi * LN + xi] === 0 && lPathW(x, z) < 0.25;
  };
  const block = (x: number, z: number, w: number, d: number) => {
    for (let zz = Math.floor(z - d / 2); zz <= Math.floor(z + d / 2); zz++) for (let xx = Math.floor(x - w / 2); xx <= Math.floor(x + w / 2); xx++) {
      if (xx >= 0 && zz >= 0 && xx < LN && zz < LN) { walk[zz * LN + xx] = 0; occ[zz * LN + xx] = 1; }
    }
  };
  const bld: [number, number, number, number, number, string][] = [];
  const piers: [number, number, number, number][] = [];
  const rnd = lRng(4242);
  // village houses (falu red)
  const houses: [number, number, number, number, number][] = [
    [88, 93, 5, 4, 0.2], [103, 102, 4.5, 4, -0.3], [89, 108, 5, 4, 0.1], [105, 92, 4, 3.6, 0.5], [98, 110, 4.5, 3.8, -0.1], [84, 100, 4, 3.6, 1.57],
  ];
  for (const [x, z, w, d, rot] of houses) {
    place(x, z, (mb) => lgHouse(mb, w, d, 2.4, lJit(lCol("#8e3022"), 0.85 + rnd() * 0.3)), 1, rot);
    block(x, z, w + 0.6, d + 0.6);
    bld.push([x, z, w, d, rot, "#8a2e22"]);
    const rr = Math.max(w, d) / 2 + 0.8;
    for (let zz = Math.floor(z - rr); zz <= Math.floor(z + rr); zz++) for (let xx = Math.floor(x - rr); xx <= Math.floor(x + rr); xx++) occH[zz * LN + xx] = hAt(x, z) + 5.2;
  }
  // well
  place(96, 100, (mb) => { mb.cyl(0, 0, 0, 0.9, 0.9, 0.8, 12, lCol("#6a665e"), 6, true, lCol("#7a756c")); mb.cyl(0, 0.79, 0, 0.7, 0.7, 0.02, 12, lCol("#0c1418"), 0); mb.box(-0.8, 1.3, 0, 0.12, 2.0, 0.12, lCol("#4a3828")); mb.box(0.8, 1.3, 0, 0.12, 2.0, 0.12, lCol("#4a3828")); mb.box(0, 2.35, 0, 2.0, 0.12, 0.9, lCol("#3a3230")); }, 1, 0);
  block(96, 100, 2, 2);
  for (const [x, z] of [[92, 98], [100, 98], [92, 104], [100, 103], [106, 96], [94, 90], [108, 108], [101, 116], [99, 116]]) place(x, z, lgLantern);
  // market stall for Siv
  place(101, 94, (mb) => {
    const wd = lCol("#5a4430");
    for (const sx of [-1.1, 1.1]) for (const sz of [-0.6, 0.6]) mb.box(sx, 1.1, sz, 0.1, 2.2, 0.1, wd, 7);
    mb.box(0, 0.9, 0.5, 2.4, 0.12, 0.6, wd, 7);
    mb.box(0, 0.45, 0.5, 2.3, 0.9, 0.5, lJit(wd, 0.8), 7);
    for (let i = 0; i < 6; i++) mb.box(-1.0 + i * 0.4, 2.25, 0, 0.4, 0.06, 1.6, i % 2 ? lCol("#d6cbb0") : lCol("#7a3a2a"));
    mb.box(-0.6, 1.05, 0.5, 0.4, 0.2, 0.3, lCol("#8a6a3a")); mb.box(0.3, 1.02, 0.45, 0.3, 0.14, 0.3, lCol("#c9945a"));
  }, 1, 0);
  block(101, 94, 2.6, 1.6);
  bld.push([101, 94, 2.4, 1.6, 0, "#c9a46a"]);
  // smithy: furnace, anvil
  place(87, 102, (mb) => {
    mb.cyl(0, 0, 0, 1.0, 0.7, 1.9, 10, lCol("#5a5248"), 6, true, lCol("#4a443e"), 0.15, 5);
    mb.cyl(0, -0.1, 0, 1.25, 1.15, 0.3, 12, lCol("#4a4640"), 6, true);
    mb.box(0, 0.55, 0.78, 0.6, 0.5, 0.3, lCol("#ff8a3a"), 3);
    mb.cyl(0, 1.9, 0, 0.3, 0.25, 1.2, 8, lCol("#3e3a36"));
  }, 1, 0);
  addEnt("station", 0, 87.5, 102.5, 1.1, 2.2, "Smältugn");
  block(87, 102, 2, 2);
  place(90.5, 100.5, (mb) => {
    const ir = lCol("#2a2a2c");
    mb.box(0, 0.3, 0, 0.5, 0.6, 0.4, lCol("#4a3a2a"));
    mb.box(0, 0.68, 0, 0.9, 0.16, 0.32, ir); mb.box(0.5, 0.68, 0, 0.3, 0.1, 0.2, ir);
  }, 1, 0.3);
  addEnt("station", 1, 90.5, 100.5, 0.7, 1, "Städ");
  // cooking fire pit (eldstad)
  place(99, 105, (mb) => {
    const r2 = lRng(9);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; mb.blob(Math.cos(a) * 0.65, 0.1, Math.sin(a) * 0.65, 0.2, 0.15, 0.2, 3, 5, 0.3, i, () => lCol("#5a5650", 0.8 + r2() * 0.4)); }
    const b0 = mb.T; mb.set(lmT(b0, 0, 0.12, 0, 0, 0.5, 1.4, 1, 1, 1)); mb.cyl(0, -0.4, 0, 0.08, 0.08, 0.8, 6, lCol("#3a2a1c")); mb.set(b0);
    mb.box(0, 0.12, 0, 0.6, 0.06, 0.6, lCol("#ff7a2a"), 3);
    mb.box(-0.7, 0.7, 0, 0.08, 1.4, 0.08, lCol("#2a2018")); mb.box(0.7, 0.7, 0, 0.08, 1.4, 0.08, lCol("#2a2018")); mb.box(0, 1.38, 0, 1.5, 0.06, 0.06, lCol("#2a2018"));
  }, 1, 0);
  const pit = addEnt("station", 2, 99, 105, 0.9, 0.6, "Eldstad");
  pit.life = 1e9;
  // storehouse + chest (bank)
  place(93, 108.5, (mb) => lgHouse(mb, 3, 2.6, 2.0, lCol("#6b5a44")), 1, 0);
  block(93, 108.5, 3.4, 3.0);
  bld.push([93, 108.5, 3, 2.6, 0, "#6b5a44"]);
  const bankChest = (mb: LMB) => {
    const w = lCol("#6a4428"), gd = lCol("#e0b440"), st = lCol("#6a665e");
    mb.box(0, 0.06, 0, 1.6, 0.12, 1.1, st, 6);
    mb.box(0, 0.42, 0, 1.25, 0.6, 0.75, w, 7); mb.box(0, 0.82, 0, 1.28, 0.22, 0.78, lJit(w, 1.1), 7);
    for (const x of [-0.5, 0, 0.5]) mb.box(x, 0.52, 0, 0.09, 0.95, 0.8, gd, 10);
    mb.box(0, 0.75, 0, 1.3, 0.06, 0.8, gd, 10);
    mb.box(0, 0.58, 0.39, 0.22, 0.24, 0.05, gd, 10);
    mb.box(0, 0.55, 0.42, 0.06, 0.08, 0.02, lCol("#1a1410"));
    mb.box(0.78, 1.0, 0, 0.1, 2.0, 0.1, lCol("#3a2a1c"), 7); mb.box(0.78, 1.85, 0, 0.5, 0.36, 0.06, gd, 10);
  };
  place(94.2, 106.2, bankChest, 1, 0);
  addEnt("station", 3, 94.2, 106.2, 0.8, 0.9, "Bank");
  const bankAt = (cx: number, cz: number, rot: number) => {
    for (let r = 0; r < 8; r += 0.5) for (let a = 0; a < 6.28; a += 0.5) {
      const x = Math.floor(cx + Math.cos(a) * r) + 0.5, z = Math.floor(cz + Math.sin(a) * r) + 0.5;
      if (free(x, z)) { place(x, z, bankChest, 1, rot); addEnt("station", 3, x, z, 0.8, 0.9, "Bank"); return; }
    }
  };
  bankAt(103.5, 117, -0.3); bankAt(95.5, 68.5, 0);
  // Bankhus in Lyktby: open-roof stone hall with a wide doorway, counter, banker and vault; the inside is walkable
  {
    const BX = L_BANKHUS[0], BZ = L_BANKHUS[1], BW = 8, BD = 6;
    let top = -9;
    for (let z = Math.floor(BZ - BD / 2); z <= Math.floor(BZ + BD / 2) + 1; z++) for (let x = Math.floor(BX - BW / 2); x <= Math.floor(BX + BW / 2); x++) top = Math.max(top, hAt(x, z), hAt(x + 1, z), hAt(x, z + 1), hAt(x + 1, z + 1));
    top += 0.06;
    const base = hAt(BX, BZ), fr = top - base;
    place(BX, BZ, (mb) => {
      const st = lCol("#8a847a"), st2 = lCol("#6e6a62"), wd = lCol("#6a4428"), gd = lCol("#e0b440"), tile = lCol("#b8a890"), red = lCol("#8a2a24");
      mb.box(0, fr - 0.6, 0, BW + 0.4, 1.2, BD + 0.4, st2, 6);
      mb.box(0, fr - 0.15, BD / 2 + 0.9, 3.2, 0.3, 1.4, st2, 6);
      mb.box(0, fr + 0.01, 0, BW - 0.3, 0.02, BD - 0.3, tile, 6);
      mb.box(0, fr + 0.03, 0.9, 2.0, 0.02, 3.4, red);
      const wh = 2.4, y = fr + wh / 2;
      mb.box(0, y, -BD / 2, BW, wh, 0.3, st, 6);
      mb.box(-BW / 2, y, 0, 0.3, wh, BD, st, 6);
      mb.box(BW / 2, y, 0, 0.3, wh, BD, st, 6);
      const sw = (BW - 2.4) / 2;
      for (const sx of [-1, 1]) mb.box(sx * (1.2 + sw / 2), y, BD / 2, sw, wh, 0.3, st, 6);
      mb.box(0, fr + wh + 0.25, BD / 2, 2.8, 0.5, 0.32, st2, 6);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.box(sx * BW / 2, fr + wh / 2 + 0.2, sz * BD / 2, 0.5, wh + 0.4, 0.5, st2, 6);
      for (const sx of [-1, 1]) mb.box(sx * 1.3, fr + wh / 2 + 0.2, BD / 2 + 0.05, 0.36, wh + 0.4, 0.4, st2, 6);
      mb.box(0, fr + wh + 0.1, -BD / 2, BW + 0.3, 0.2, 0.45, wd, 7); mb.box(0, fr + wh + 0.1, BD / 2, BW + 0.3, 0.2, 0.45, wd, 7);
      mb.box(-BW / 2, fr + wh + 0.1, 0, 0.45, 0.2, BD + 0.3, wd, 7); mb.box(BW / 2, fr + wh + 0.1, 0, 0.45, 0.2, BD + 0.3, wd, 7);
      for (const bx of [-2.2, 2.2]) mb.box(bx, fr + wh + 0.18, 0, 0.18, 0.16, BD, wd, 7);
      // sign with coin emblem above the doorway
      mb.box(0, fr + wh + 0.85, BD / 2 + 0.2, 2.6, 0.75, 0.12, wd, 7);
      mb.box(0, fr + wh + 0.85, BD / 2 + 0.27, 2.45, 0.6, 0.04, gd, 10);
      const b0 = mb.T;
      mb.set(lmT(b0, 0, fr + wh + 0.85, BD / 2 + 0.3, 1.5708, 0, 0, 1, 1, 1)); mb.cyl(0, 0, 0, 0.27, 0.27, 0.06, 16, lCol("#c9962e"), 10); mb.set(b0);
      for (const sx of [-1, 1]) mb.box(sx * 0.75, fr + wh + 0.85, BD / 2 + 0.3, 0.32, 0.08, 0.03, lCol("#5a3a10"));
      // counter with brass bars
      const cz = -0.9;
      mb.box(0, fr + 0.55, cz, 3.4, 1.1, 0.7, wd, 7);
      mb.box(0, fr + 1.12, cz, 3.6, 0.08, 0.85, gd, 10);
      for (let i = 0; i < 9; i++) mb.box(-1.6 + i * 0.4, fr + 1.55, cz - 0.2, 0.04, 0.8, 0.04, gd, 10);
      mb.box(0, fr + 1.95, cz - 0.2, 3.4, 0.06, 0.06, gd, 10);
      mb.box(0, fr + 1.16, cz + 0.15, 0.5, 0.02, 0.35, lCol("#e8e0cc"));
      // vault door and chests at the back
      mb.box(0, fr + 1.1, -BD / 2 + 0.2, 1.7, 1.9, 0.1, lCol("#5a5a5e"), 10);
      mb.set(lmT(b0, 0, fr + 1.1, -BD / 2 + 0.27, 1.5708, 0, 0, 1, 1, 1)); mb.cyl(0, 0, 0, 0.55, 0.55, 0.06, 16, gd, 10); mb.cyl(0, 0.06, 0, 0.18, 0.18, 0.06, 10, lCol("#8a6a20"), 10); mb.set(b0);
      for (const sx of [-1, 1]) { mb.box(sx * 2.7, fr + 0.4, -BD / 2 + 0.6, 1.1, 0.8, 0.7, wd, 7); mb.box(sx * 2.7, fr + 0.6, -BD / 2 + 0.6, 1.14, 0.08, 0.74, gd, 10); mb.box(sx * 2.7, fr + 0.85, -BD / 2 + 0.6, 0.9, 0.12, 0.5, lCol("#e0b440"), 3); }
      for (const sx of [-1, 1]) { mb.box(sx * (BW / 2 - 0.25), fr + 1.8, 0.8, 0.1, 0.1, 0.4, lCol("#2a2018")); mb.box(sx * (BW / 2 - 0.4), fr + 1.75, 0.8, 0.22, 0.28, 0.22, lCol("#ffcf7a"), 3); }
      for (const sx of [-1, 1]) mb.box(sx * 2.0, fr + 0.25, 1.6, 1.4, 0.12, 0.45, wd, 7);
    }, 1, 0);
    const x0 = Math.floor(BX - BW / 2), x1 = Math.floor(BX + BW / 2) - 1, z0 = Math.floor(BZ - BD / 2), z1 = Math.floor(BZ + BD / 2);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const k = z * LN + x, edge = x === x0 || x === x1 || z === z0 || (z === z1 && (x < Math.floor(BX - 1.2) || x >= Math.ceil(BX + 1.2)));
      const counter = z === Math.floor(BZ - 0.9) && x >= Math.floor(BX - 1.7) && x <= Math.floor(BX + 1.6);
      occ[k] = 1; deck[k] = top; walk[k] = edge || counter ? 0 : 1;
    }
    for (let z = z1 + 1; z <= z1 + 1; z++) for (let x = Math.floor(BX - 1.5); x <= Math.floor(BX + 1.2); x++) { deck[z * LN + x] = Math.max(deck[z * LN + x], top - 0.15); occ[z * LN + x] = 1; }
    addEnt("station", 3, BX, BZ - 0.9, 1.3, 1.2, "Bank", false);
    bld.push([BX, BZ, BW, BD, 0, "#c9a46a"]);
  }
  // fences
  place(84, 94, (mb) => lgFence(mb, 6), 1, 1.2);
  place(104, 106, (mb) => lgFence(mb, 6), 1, 0.4);
  place(110, 95, (mb) => lgFence(mb, 4.5), 1, 1.57);
  // lake jetty
  place(110.5, 111, (mb) => { for (let i = 0; i < 9; i++) mb.box(0, 0.25, i * 0.5, 1.5, 0.08, 0.42, lJit(lCol("#6a5440"), 0.8 + (i % 3) * 0.1), 7); for (const sx of [-0.7, 0.7]) for (let i = 0; i < 3; i++) mb.box(sx, -0.3, i * 2, 0.14, 1.4, 0.14, lCol("#3a2e22")); }, 1, 0.75);
  piers.push([110.5, 111, 110.5 + Math.sin(0.75) * 4.2, 111 + Math.cos(0.75) * 4.2]);
  // sea piers: walkable wooden decks out over the water
  const pier = (x0: number, z0: number, ang: number, len: number, tee: boolean) => {
    const sa = Math.sin(ang), ca = Math.cos(ang), y = 0.42;
    const mb = chunkAt(x0 + sa * len * 0.5, z0 + ca * len * 0.5);
    mb.set(lmT(null, x0, 0, z0, 0, ang, 0, 1, 1, 1));
    for (let i = 0; i < len / 0.5; i++) mb.box(0, y - 0.04, i * 0.5 + 0.25, 1.7, 0.08, 0.44, lJit(lCol("#6a5440"), 0.78 + ((i * 7) % 5) * 0.06), 7);
    for (const sx of [-0.8, 0.8]) for (let i = 0; i <= len; i += 2) mb.box(sx, y - 1.9, i, 0.16, 3.8, 0.16, lCol("#3a2e22"), 7);
    for (const sx of [-0.85, 0.85]) mb.box(sx, y + 0.45, len * 0.5, 0.06, 0.06, len, lCol("#4a3a2a"));
    for (const sx of [-0.85, 0.85]) for (let i = 1; i < len; i += 2) mb.box(sx, y + 0.22, i, 0.07, 0.5, 0.07, lCol("#3a2e22"));
    if (tee) {
      for (let i = 0; i < 6; i++) mb.box(0, y - 0.04, len + i * 0.5 + 0.25, 4.4, 0.08, 0.44, lJit(lCol("#6a5440"), 0.8 + (i % 3) * 0.08), 7);
      for (const sx of [-2.1, 2.1]) for (const zz of [len, len + 3]) mb.box(sx, y - 1.9, zz, 0.18, 3.8, 0.18, lCol("#3a2e22"));
      mb.box(1.6, y + 0.3, len + 2.4, 0.5, 0.6, 0.5, lCol("#5a4430")); mb.box(-1.7, y + 0.2, len + 0.6, 0.6, 0.4, 0.4, lCol("#4a5a6a"));
    }
    mb.set(lmId());
    const L2 = tee ? len + 3 : len, hw = tee ? 2.3 : 0.95;
    for (let z = 0; z < LN; z++) for (let x = 0; x < LN; x++) {
      const dx = x + 0.5 - x0, dz = z + 0.5 - z0, along = dx * sa + dz * ca, side = Math.abs(dx * ca - dz * sa);
      if (along < -0.5 || along > L2) continue;
      if (side < 0.95 || (tee && along > len && side < hw)) { deck[z * LN + x] = y; walk[z * LN + x] = 1; occ[z * LN + x] = 1; }
    }
    piers.push([x0, z0, x0 + sa * L2, z0 + ca * L2]);
  };
  pier(100, 118.5, 0, 13, true);
  const wz = lCoastZ(33) - 2.5;
  pier(33, wz, -0.785, 12, true);
  // boathouse (sjöbod), boat and nets by the beach
  place(107, 115.5, (mb) => lgHouse(mb, 3.4, 2.8, 2.1, lCol("#8a2e22")), 1, 0.15);
  block(107, 115.5, 3.8, 3.2); bld.push([107, 115.5, 3.4, 2.8, 0.15, "#8a2e22"]);
  const boat = (x: number, z: number, rot: number) => {
    const mb = chunkAt(x, z); mb.set(lmT(null, x, 0.06, z, 0, rot, 0, 1, 1, 1));
    const w = lCol("#5a4a3a");
    mb.box(0, 0.12, 0, 1.1, 0.12, 3.0, w, 7); mb.box(0.55, 0.32, 0, 0.08, 0.4, 2.8, lJit(w, 1.1), 7); mb.box(-0.55, 0.32, 0, 0.08, 0.4, 2.8, lJit(w, 1.1), 7);
    mb.box(0, 0.32, 1.45, 1.0, 0.4, 0.08, w, 7); mb.box(0, 0.32, -1.45, 0.9, 0.4, 0.08, w, 7); mb.box(0, 0.38, 0.3, 1.0, 0.06, 0.3, lJit(w, 1.25), 7);
    mb.set(lmId());
  };
  boat(104.5, 127, 0.3); boat(93, 128, -0.5);
  place(95, 117, (mb) => { for (const sx of [-1.2, 1.2]) mb.box(sx, 0.8, 0, 0.1, 1.6, 0.1, lCol("#3a2e22")); mb.box(0, 1.5, 0, 2.6, 0.05, 0.05, lCol("#3a2e22")); for (let i = 0; i < 5; i++) mb.box(-1 + i * 0.5, 1.1, 0, 0.42, 0.8, 0.02, lCol("#6a7060", 0.7 + (i % 2) * 0.2)); }, 1, 0.2);
  // driftwood and beach stones
  for (let i = 0; i < 70; i++) {
    const x = 20 + rnd() * 120, z = 70 + rnd() * 110; const s = lSeaD(x, z);
    if (s > -1.5 || s < -8 || hAt(x, z) < 0.12 || !free(x, z)) continue;
    if (rnd() < 0.5) place(x, z, (mb) => { mb.set(lmT(mb.T, 0, 0.12, 0, 0, 0, 1.5708, 1, 1, 1)); mb.cyl(0, -0.8, 0, 0.12, 0.09, 1.6, 6, lCol("#9a8a74"), 0, true, lCol("#b8a88e")); });
    else place(x, z, (mb) => lgRock(mb, i + 300, 0.35 + rnd() * 0.4, -1));
  }
  // mine entrance
  place(92, 66.5, (mb) => { const w = lCol("#4a3a2a"); mb.box(-1.1, 1.2, 0, 0.3, 2.4, 0.3, w); mb.box(1.1, 1.2, 0, 0.3, 2.4, 0.3, w); mb.box(0, 2.45, 0, 2.8, 0.3, 0.35, w); mb.box(0, 1.1, -0.3, 1.9, 2.2, 0.3, lCol("#050505")); }, 1, 0);
  block(92, 66, 3, 1);
  // bandit camp
  for (const [x, z, rot] of [[124, 62, 0.3], [129, 67, 1.9], [120, 68, -0.6], [144, 50, 0.9], [149, 55, 2.4]]) {
    place(x, z, (mb) => { mb.cyl(0, 0, 0, 1.6, 0.05, 2.4, 6, lCol("#4a4236"), 0, true, lCol("#5a5040"), 0.08, x); mb.box(0, 0.6, 1.35, 0.6, 1.2, 0.1, lCol("#120e0a")); }, 1, rot);
    block(x, z, 3, 3); bld.push([x, z, 2.8, 2.8, rot, "#4a4236"]);
  }
  place(126, 70, (mb) => { for (let i = 0; i < 4; i++) mb.box(i * 1.1, 0.6 + (i % 2) * 0.4, 0, 1.0, 1.2 + (i % 2) * 0.8, 0.6, lCol("#4e4a44", 0.8 + i * 0.08)); }, 1, 0.4);
  block(128, 70, 5, 2);
  // gate posts toward burned land
  place(111, 90, (mb) => { mb.box(0, 1.4, 0, 0.3, 2.8, 0.3, lCol("#3a2e22")); mb.box(0, 2.0, 0.3, 0.9, 0.6, 0.06, lCol("#6a5440")); }, 1, 0.8);
  // ruins in the east
  const stone = (k: number) => lCol("#6e6a62", k);
  const wallSeg: [number, number, number, number, number][] = [[152, 108, 9, 0.2, 2.2], [158, 104, 7, 1.5, 1.6], [172, 110, 8, 1.4, 2.6], [168, 128, 10, 0.1, 1.8], [154, 126, 6, 1.9, 1.2], [162, 113, 4, 0.0, 2.8], [164, 123, 4, 0.0, 2.4]];
  for (const [x, z, len, rot, hh] of wallSeg) {
    place(x, z, (mb) => { for (let i = 0; i < len; i++) { const hi = hh * (0.45 + lHash(x + i, z) * 0.7); mb.box(i - len / 2 + 0.5, hi / 2, 0, 0.98, hi, 0.9, stone(0.75 + lHash(i, x) * 0.35), 6); } }, 1, rot);
    const sa = Math.sin(rot), ca = Math.cos(rot);
    for (let i = 0; i < len; i++) { const px = x + ca * (i - len / 2 + 0.5), pz = z - sa * (i - len / 2 + 0.5); block(px, pz, 0.9, 0.9); }
    bld.push([x, z, len, 0.9, rot, "#8a857a"]);
  }
  for (const [x, z] of [[158, 116], [168, 116], [158, 121], [168, 121], [163, 112.5]]) {
    place(x, z, (mb) => { const hh = 2.2 + lHash(x, z) * 2.4; mb.cyl(0, 0, 0, 0.45, 0.4, hh, 10, stone(0.9), 6, true, stone(1.05)); mb.box(0, 0.12, 0, 1.1, 0.24, 1.1, stone(0.7), 6); }, 1, 0);
    block(x, z, 1, 1);
  }
  place(163, 118, (mb) => { mb.box(0, 0.25, 0, 3.2, 0.5, 2.2, stone(0.8), 6); mb.box(0, 0.75, 0, 2.2, 0.5, 1.4, stone(0.95), 6); mb.box(0, 1.1, 0, 0.5, 0.2, 0.5, lCol("#2a8a70"), 3); }, 1, 0.3);
  block(163, 118, 3, 2.5);
  for (let i = 0; i < 40; i++) { const x = 146 + rnd() * 34, z = 100 + rnd() * 36; if (free(x, z)) place(x, z, (mb) => lgRock(mb, i + 700, 0.3 + rnd() * 0.5, -1)); }
  // grave mounds
  for (const [x, z] of [[150, 118], [176, 120], [160, 132]]) place(x, z, (mb) => mb.blob(0, 0, 0, 2.2, 1.0, 1.6, 6, 9, 0.15, x, () => lCol("#4a5a34", 0.85)), 1, lHash(x, z) * 3);

  // resources
  const spawnRes = (kind: "tree" | "rock", sub: number, x: number, z: number) => {
    if (!free(x, z)) return false;
    const def = kind === "tree" ? L_TREES[sub] : L_ROCKS[sub];
    addEnt(kind, sub, Math.floor(x) + 0.5, Math.floor(z) + 0.5, kind === "tree" ? 1.0 : 0.9, kind === "tree" ? 4 : 1, def.n);
    if (kind === "tree") fo[Math.floor(z) * LN + Math.floor(x)] = 1;
    return true;
  };
  // decorative trees are drawn as shared meshes (with a low-detail version far away) instead of being baked into the terrain chunks
  const trees: LWorld["trees"] = [];
  const deco = (x: number, z: number, t: number, i: number, s: number) => {
    if (t === 3) place(x, z, (mb) => lgDead(mb, i), s);
    else trees.push({ x, z, t, v: i % 3, M: lmT(null, x, hAt(x, z) - 0.05, z, 0, lHash(x * 13, z * 17) * 6.28, 0, s, s, s) });
    const k = Math.floor(z) * LN + Math.floor(x); occ[k] = 1; walk[k] = 0; fo[k] = 1;
  };
  // Mörkskogen: birch near the village, spruce further out, old oaks deepest
  for (let i = 0; i < 280; i++) {
    const x = 60 + rnd() * 24, z = 70 + rnd() * 50;
    if (!free(x, z)) continue;
    let sub = x > 76 ? 0 : x > 65 ? 1 : (rnd() < 0.45 ? 2 : 1);
    if (x > 73 && x < 77 && rnd() < 0.5) sub = 0;
    if (rnd() < (sub === 2 ? 0.7 : 0.33)) spawnRes("tree", sub, x, z);
    else deco(x, z, sub, i, 0.85 + rnd() * 0.4);
  }
  const spaced = (x: number, z: number, r: number) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const xx = Math.floor(x) + dx, zz = Math.floor(z) + dz; if (xx >= 0 && zz >= 0 && xx < LN && zz < LN && fo[zz * LN + xx]) return false; } return true; };
  // Djupa skogen: old forest with tall pines and yews
  for (let i = 0; i < 420; i++) {
    const x = 14 + rnd() * 44, z = 18 + rnd() * 72;
    if (!free(x, z) || lSeaD(x, z) > -6 || !spaced(x, z, 1)) continue;
    if (rnd() < 0.22) spawnRes("tree", x < 34 && rnd() < 0.55 ? 4 : 3, x, z);
    else deco(x, z, rnd() < 0.88 ? 1 : 2, i + 2000, 0.95 + rnd() * 0.4);
  }
  // Norra höjderna: spruce on the highlands
  for (let i = 0; i < 240; i++) {
    const x = 14 + rnd() * (LN - 28), z = 13 + rnd() * 30;
    if (!free(x, z) || lAshAt(x, z) > 0.3 || Math.hypot(x - 92, z - 59) < 12 || !spaced(x, z, 1) || lNoise(x * 0.08, z * 0.08 + 4) < 0.42) continue;
    if (rnd() < 0.12) spawnRes("tree", 3, x, z);
    else deco(x, z, rnd() < 0.85 ? 1 : 0, i + 3000, 0.9 + rnd() * 0.6);
  }
  // Ruinerna: lantern trees and dead trees
  for (let i = 0; i < 90; i++) {
    const a = rnd() * 6.28, r = 7 + rnd() * 16, x = 163 + Math.cos(a) * r, z = 118 + Math.sin(a) * r;
    if (!free(x, z)) continue;
    if (rnd() < 0.3) spawnRes("tree", 5, x, z); else deco(x, z, 3, i + 4000, 0.9 + rnd() * 0.4);
  }
  // eastern meadows: groves of birch and oak
  for (let i = 0; i < 160; i++) {
    const x = 120 + rnd() * 58, z = 76 + rnd() * 70;
    if (!free(x, z) || Math.hypot(x - 163, z - 118) < 24 || lLakeD(x, z) < 1.4 || lAshAt(x, z) > 0.2) continue;
    if (lNoise(x * 0.12, z * 0.12) < 0.5) continue;
    if (rnd() < 0.18) spawnRes("tree", rnd() < 0.6 ? 0 : 2, x, z); else deco(x, z, rnd() < 0.6 ? 0 : 2, i + 5000, 0.85 + rnd() * 0.4);
  }
  // scattered trees on meadows & mountains
  for (let i = 0; i < 620; i++) {
    const x = 4 + rnd() * (LN - 8), z = 4 + rnd() * (LN - 8);
    const h = hAt(x, z), dv = Math.hypot(x - 96, z - 100);
    if (h < 0.2 || dv < 15 || lPathW(x, z) > 0.2 || lSeaD(x, z) > -5) continue;
    const xi = Math.floor(x), zi = Math.floor(z);
    if (occ[zi * LN + xi]) continue;
    const a = lAshAt(x, z), e = Math.min(x, z, LN - x, LN - z), dm = Math.hypot((x - 92) * 0.9, z - 59);
    if (dm < 13 && e > 10) { if (rnd() < 0.5) place(x, z, (mb) => lgRock(mb, i, 0.6 + rnd() * 0.9, -1)); }
    else if (a > 0.5) place(x, z, (mb) => (rnd() < 0.6 ? lgDead(mb, i) : lgStump(mb, lCol("#1c1916"))));
    else if (e < 11) deco(x, z, 1, i, 0.9 + rnd() * 0.5);
    else if (rnd() < 0.5) deco(x, z, 0, i, 0.8 + rnd() * 0.4);
    else place(x, z, (mb) => lgBush(mb, i));
    if (walk[zi * LN + xi]) { occ[zi * LN + xi] = 1; walk[zi * LN + xi] = 0; }
  }
  // ore rocks: the mine, the highlands and the ruins
  const ore: [number, number, number, number, number, number][] = [[0, 92, 71, 4, 14, 6], [1, 92, 62, 4, 14, 6], [2, 92, 56, 3, 14, 6], [3, 72, 30, 4, 10, 8], [4, 104, 21, 4, 10, 6], [5, 140, 17, 3, 10, 6], [6, 172, 112, 2, 6, 8], [0, 130, 110, 3, 8, 6], [1, 50, 32, 3, 8, 8]];
  for (const [sub, cx, cz, n, sw, sh] of ore) {
    let k = 0;
    for (let t = 0; t < 120 && k < n + 2; t++) { const x = cx + (rnd() - 0.5) * sw, z = cz + (rnd() - 0.5) * sh; if (spawnRes("rock", sub, x, z)) k++; }
  }
  // grass tufts, flowers, reeds, beach grass
  for (let i = 0; i < 9000; i++) {
    const x = 8 + rnd() * (LN - 16), z = 8 + rnd() * (LN - 16), h = hAt(x, z);
    if (h < 0.12) { if (h > -0.35 && h < 0.12 && lLakeD(x, z) < 1.3 && rnd() < 0.5) place(x, z, (mb) => { for (let k = 0; k < 5; k++) mb.cyl((rnd() - 0.5) * 0.4, -0.2, (rnd() - 0.5) * 0.4, 0.02, 0.005, 1.0 + rnd() * 0.6, 3, lCol("#5a6a3a"), 2, false); }); continue; }
    const xi = Math.floor(x), zi = Math.floor(z);
    if (x > L_BANKHUS[0] - 4.6 && x < L_BANKHUS[0] + 4.6 && z > L_BANKHUS[1] - 3.6 && z < L_BANKHUS[1] + 4.6) continue;
    if (occ[zi * LN + xi] && rnd() < 0.7) continue;
    const a = lAshAt(x, z), dm = Math.hypot((x - 92) * 0.9, z - 59), pw = lPathW(x, z), sd = lSeaD(x, z);
    if (pw > 0.4 || dm < 10 || sd > -2) continue;
    if (sd > -8.5) { if (rnd() < 0.35) place(x, z, (mb) => lgTuft(mb, i, lCol("#8a8a5a"))); continue; }
    const c = a > 0.5 ? lCol("#3a3428") : lCol(rnd() < 0.5 ? "#4a6a2a" : "#6a7a34");
    place(x, z, (mb) => lgTuft(mb, i, c));
    if (a < 0.3 && rnd() < 0.12) {
      const fc = lCol(["#e8e4da", "#d8c040", "#8a6ac0", "#c04a4a"][Math.floor(rnd() * 4)]);
      place(x + 0.3, z + 0.2, (mb) => { mb.cyl(0, 0, 0, 0.012, 0.012, 0.32, 3, lCol("#3a5a24"), 2, false); mb.box(0, 0.34, 0, 0.07, 0.04, 0.07, fc, 0); });
    }
  }
  // fishing spots
  const addFish = (sub: number, x: number, z: number) => { ents.push({ id: eid++, kind: "fish", sub, x, z, y: 0, rot: 0, r: 1.1, h: 0.2, down: 0, shake: 0, name: L_FISH[sub].n, life: 0 }); };
  const nearWalk = (x: number, z: number, r: number) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const cx = Math.floor(x) + dx, cz = Math.floor(z) + dz; if (cx > 0 && cz > 0 && cx < LN && cz < LN && walk[cz * LN + cx] && Math.hypot(cx + 0.5 - x, cz + 0.5 - z) < 2.2) return true; } return false; };
  // lake
  const lakeSpots: [number, number][] = [];
  for (let i = 0; i < 400; i++) {
    const a = rnd() * 6.28;
    const x = 120 + Math.cos(a) * 14, z = 121 + Math.sin(a) * 14;
    let px = x, pz = z;
    for (let k = 0; k < 30 && hAt(px, pz) > -0.25; k++) { px += (120 - x) * 0.03; pz += (121 - z) * 0.03; }
    if (hAt(px, pz) > -0.25 || !nearWalk(px, pz, 2)) continue;
    if (lakeSpots.every(([fx, fz]) => Math.hypot(fx - px, fz - pz) > 5)) lakeSpots.push([px, pz]);
  }
  lakeSpots.map(([x, z]) => ({ x, z, d: Math.hypot(x - 111, z - 113) })).sort((a, b) => a.d - b.d).slice(0, 7).forEach((f, i) => addFish(i < 2 ? 0 : i < 5 ? 2 : 4, f.x, f.z));
  // Solkusten shore
  const shore: [number, number][] = [];
  for (let x = 64; x < 124; x += 0.7) {
    const z0 = lCoastZ(x); let pz = z0;
    for (let k = 0; k < 20 && hAt(x, pz) > -0.3; k++) pz += 0.25;
    if (Math.abs(x - 100) < 4 || !nearWalk(x, pz, 2)) continue;
    if (shore.every(([fx, fz]) => Math.hypot(fx - x, fz - pz) > 6)) shore.push([x, pz]);
  }
  shore.map(([x, z]) => ({ x, z, d: Math.abs(x - 96) })).sort((a, b) => a.d - b.d).slice(0, 6).forEach((f, i) => addFish(i < 2 ? 0 : i < 5 ? 1 : 3, f.x, f.z));
  // Solbryggan pier: abborre and strömming close in, torsk, lax and havsöring at the end
  addFish(0, 98.0, 124.5); addFish(1, 102.0, 127.5); addFish(3, 97.0, 133.2); addFish(4, 103.0, 133.2); addFish(5, 100, 135.6);
  // Västra bryggan at Klippudden: the deep-sea catch
  { const sa = Math.sin(-0.785), ca = Math.cos(-0.785), ex = 33 + sa * 13.5, ez = wz + ca * 13.5;
    addFish(6, ex + ca * 3.2, ez - sa * 3.2); addFish(6, ex - ca * 3.2, ez + sa * 3.2); addFish(7, ex + sa * 3.2, ez + ca * 3.2); addFish(5, 33 + sa * 6 + ca * 1.9, wz + ca * 6 - sa * 1.9); }
  // npcs
  for (let i = 0; i < L_NPCS.length; i++) { const n = L_NPCS[i]; addEnt("npc", i, n.x + 0.5, n.z + 0.5, 0.6, 1.8, n.n, true); }
  // water mesh (lake + sea, sea vertices flagged with +10 depth)
  const water: number[] = [];
  for (let z = 0; z < LN; z++) for (let x = 0; x < LN; x++) {
    const hs = [H[z * NV + x], H[z * NV + x + 1], H[(z + 1) * NV + x + 1], H[(z + 1) * NV + x]];
    if (Math.min(...hs) > 0.02) continue;
    const P = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]];
    const isSea = sea[z * NV + x] > -3;
    for (const i of [0, 2, 1, 0, 3, 2]) water.push(P[i][0], 0, P[i][1], isSea ? 10 + Math.max(0, -hs[i] / 2.6) : Math.max(0, -hs[i] / 1.4));
  }
  // open sea beyond the map edge
  const quad = (x0: number, z0: number, x1: number, z1: number) => { const P = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; for (const i of [0, 2, 1, 0, 3, 2]) water.push(P[i][0], -0.02, P[i][1], 11); };
  let southEnd = 0; for (let x = 0; x < LN; x++) if (sea[LN * NV + x] > 0) southEnd = x + 1;
  let westEnd = LN; for (let z = LN; z >= 0; z--) if (sea[z * NV] > 0) westEnd = z;
  quad(-260, LN, southEnd, LN + 260); quad(-260, westEnd, 0, LN);
  // spawns
  const spawns: { t: number; x: number; z: number }[] = [];
  const sp: [number, number, number, number][] = [[0, 81, 106, 5], [0, 140, 96, 3], [1, 66, 86, 4], [2, 93, 61, 4], [3, 122, 74, 4], [5, 38, 50, 3], [5, 26, 72, 2], [6, 96, 26, 3], [6, 60, 22, 2], [7, 146, 52, 4], [8, 160, 116, 5]];
  for (const [t, cx, cz, n] of sp) for (let i = 0, k = 0; i < 80 && k < n; i++) { const x = cx + (rnd() - 0.5) * 10, z = cz + (rnd() - 0.5) * 10; if (free(x, z)) { spawns.push({ t, x, z }); k++; } }
  spawns.push({ t: 4, x: 126.5, z: 65 });
  spawns.push({ t: 9, x: 166.5, z: 122.5 });
  const nearFree = (cx: number, cz: number): [number, number] | null => { for (let r = 0; r < 16; r += 0.5) for (let a = 0; a < 6.28; a += 0.45) { const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (free(x, z)) return [Math.floor(x) + 0.5, Math.floor(z) + 0.5]; } return null; };
  const sp2: [number, number, number, number][] = [[10, 112, 100, 3], [10, 80, 97, 3], [12, 72, 84, 4], [13, 40, 62, 4], [14, 150, 110, 4], [15, 154, 88, 3], [16, 134, 80, 4], [17, 104, 46, 3], [18, 52, 20, 3], [19, 122, 26, 3], [20, 174, 112, 3]];
  for (const [t, cx, cz, n] of sp2) for (let k = 0; k < n; k++) { const q = nearFree(cx + (rnd() - 0.5) * 9, cz + (rnd() - 0.5) * 9); if (q) spawns.push({ t, x: q[0], z: q[1] }); }
  for (const x of [56, 62, 68, 74, 80]) { const q = nearFree(x, lCoastZ(x) - 2.5); if (q) spawns.push({ t: 11, x: q[0], z: q[1] }); }
  for (const [t, cx, cz] of [[21, 30, 70], [22, 44, lCoastZ(44) - 3], [23, 157, 131], [24, 66, 18], [25, 140, 22]]) { const q = nearFree(cx, cz); if (q) spawns.push({ t, x: q[0], z: q[1] }); }
  return { H, walk, ash, occH, deck, fo, occ, trees, ents, chunks, water, spawns, bld, piers };
}


/* ---------- GL helpers ---------- */
type LMesh = { b: WebGLBuffer; n: number; stride: number };
function lProg(gl: WebGLRenderingContext, vs: string, fs: string, attrs: string[]) {
  const shaders: WebGLShader[] = [];
  let p: WebGLProgram | null = null;
  try {
    const mk = (t: number, source: string) => {
      const sh = gl.createShader(t);
      if (!sh) throw new Error("Kunde inte skapa shader.");
      shaders.push(sh);
      gl.shaderSource(sh, source); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error("shader: " + gl.getShaderInfoLog(sh));
      return sh;
    };
    p = gl.createProgram();
    if (!p) throw new Error("Kunde inte skapa WebGL-program.");
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    attrs.forEach((a, i) => gl.bindAttribLocation(p as WebGLProgram, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(p));
    shaders.forEach(sh => { gl.detachShader(p as WebGLProgram, sh); gl.deleteShader(sh); });
    const program = p;
    const cache: Record<string, WebGLUniformLocation | null> = {};
    return { p: program, u: (n: string) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(program, n))) };
  } catch (error) {
    shaders.forEach(sh => gl.deleteShader(sh));
    if (p) gl.deleteProgram(p);
    throw error;
  }
}
function lUpload(gl: WebGLRenderingContext, d: number[], stride = 10): LMesh {
  const b = gl.createBuffer() as WebGLBuffer;
  gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
  return { b, n: d.length / stride, stride };
}
function lBuild(f: (mb: LMB) => void) { const mb = new LMB(); f(mb); return mb.d; }

/* ---------- pathfinding ---------- */
function lAstar(walk: Uint8Array, sx: number, sz: number, gx: number, gz: number): [number, number][] | null {
  const N = LN, start = sz * N + sx, goal = gz * N + gx;
  if (sx < 0 || sz < 0 || sx >= N || sz >= N || gx < 0 || gz < 0 || gx >= N || gz >= N || !walk[goal]) return null;
  const g = new Float32Array(N * N).fill(1e9), from = new Int32Array(N * N).fill(-1), closed = new Uint8Array(N * N);
  const heap: number[] = [], hf: number[] = [];
  const push = (i: number, f: number) => {
    heap.push(i); hf.push(f); let k = heap.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= hf[k]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; [hf[p], hf[k]] = [hf[k], hf[p]]; k = p; }
  };
  const pop = () => {
    const top = heap[0], li = heap.pop() as number, lf = hf.pop() as number;
    if (heap.length) {
      heap[0] = li; hf[0] = lf; let k = 0;
      for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && hf[l] < hf[m]) m = l; if (r < heap.length && hf[r] < hf[m]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; [hf[m], hf[k]] = [hf[k], hf[m]]; k = m; }
    }
    return top;
  };
  g[start] = 0; push(start, 0);
  let it = 0;
  while (heap.length && it++ < 60000) {
    const c = pop();
    if (c === goal) break;
    if (closed[c]) continue;
    closed[c] = 1;
    const cx = c % N, cz = (c / N) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const ni = nz * N + nx;
      if (!walk[ni] && ni !== start) continue;
      if (dx && dz && (!walk[cz * N + nx] || !walk[nz * N + cx])) continue;
      const ng = g[c] + (dx && dz ? 1.414 : 1);
      if (ng < g[ni]) { g[ni] = ng; from[ni] = c; push(ni, ng + Math.hypot(gx - nx, gz - nz)); }
    }
  }
  if (from[goal] < 0 && goal !== start) return null;
  const out: [number, number][] = [];
  for (let c = goal; c !== start && c >= 0; c = from[c]) out.push([(c % N) + 0.5, ((c / N) | 0) + 0.5]);
  out.reverse();
  // string pulling
  const los = (ax: number, az: number, bx: number, bz: number) => {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.2);
    for (let i = 1; i < n; i++) { const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (!walk[Math.floor(z) * N + Math.floor(x)]) return false; for (const [ox, oz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) if (!walk[Math.floor(z + oz) * N + Math.floor(x + ox)]) return false; }
    return true;
  };
  const sm: [number, number][] = [];
  let cx = sx + 0.5, cz = sz + 0.5, i = 0;
  while (i < out.length) {
    let j = out.length - 1;
    while (j > i && !los(cx, cz, out[j][0], out[j][1])) j--;
    sm.push(out[j]); cx = out[j][0]; cz = out[j][1]; i = j + 1;
  }
  return sm;
}

/* ---------- characters ---------- */
type LDraw = (m: LMesh, M: LM4, tint: LV3, emis?: boolean) => void;
type LUnit = { cube: LMesh; cubeE: LMesh; sph: LMesh; limb: LMesh; torso: LMesh; cone: LMesh; coneE: LMesh };
type LAnim = { walk: number; mov: number; act: string; t: number; tool: string; toolC: LV3; armor: LV3 | null; time: number };
const L_STEEL: LV3 = lCol("#9aa0a6");
function lHuman(D: LDraw, U: LUnit, R0: LM4, L: LLook, a: LAnim) {
  const s = L.scale || 1, R = lmT(R0, 0, 0, 0, 0, 0, 0, s, s, s);
  const bob = a.mov > 0.1 ? Math.abs(Math.sin(a.walk)) * 0.045 * a.mov : Math.sin(a.time * 2) * 0.006;
  const hip = lmT(R, 0, 0.92 + bob, 0, 0, 0, 0, 1, 1, 1);
  const shirt = a.armor || L.shirt;
  for (const side of [1, -1]) {
    const ph = a.walk + (side > 0 ? 0 : Math.PI);
    const sw = Math.sin(ph) * 0.6 * a.mov;
    const th = lmT(hip, side * 0.095, 0, 0, sw, 0, 0, 1, 1, 1);
    D(U.limb, lmT(th, 0, 0.02, 0, 0, 0, 0, 0.15, 0.47, 0.16), L.pants);
    const kn = lmT(th, 0, -0.45, 0, Math.max(0, -Math.cos(ph)) * 0.9 * a.mov + 0.04, 0, 0, 1, 1, 1);
    D(U.limb, lmT(kn, 0, 0, 0, 0, 0, 0, 0.115, 0.25, 0.125), L.pants);
    D(U.limb, lmT(kn, 0, -0.2, 0, 0, 0, 0, 0.12, 0.23, 0.13), L.boots);
    D(U.cube, lmT(kn, 0, -0.44, 0.04, 0, 0, 0, 0.11, 0.07, 0.25), L.boots);
    D(U.limb, lmT(kn, 0, -0.17, 0, 0, 0, 0, 0.135, 0.05, 0.145), lJit(L.boots, 1.45));
  }
  if (L.skirt) D(U.torso, lmT(hip, 0, -0.62, 0, 0, 0, 0, 0.48, 0.66, 0.36), L.pants);
  const twist = a.act === "chop" || a.act === "slash" ? Math.sin(a.t * Math.PI * 2) * 0.15 : 0;
  const tor = lmT(hip, 0, 0, 0, a.act === "mine" ? 0.12 : 0.03 * a.mov, twist, 0, 1, 1, 1);
  const br = 1 + Math.sin(a.time * 2.2) * 0.014 * (1 - Math.min(1, a.mov));
  D(U.torso, lmT(tor, 0, -0.04, 0, 0, 0, 0, 0.37 * br, 0.62, 0.23 * br), shirt);
  if (!L.skirt) D(U.torso, lmT(tor, 0, -0.17, 0, 0, 0, 0, 0.4, 0.2, 0.26), lJit(shirt, 0.86));
  D(U.torso, lmT(tor, 0, 0.0, 0, 0, 0, 0, 0.385, 0.07, 0.24), L.sash || lCol("#3a2818"));
  D(U.cube, lmT(tor, 0, 0.035, 0.122, 0, 0, 0, 0.07, 0.055, 0.02), lCol("#c9a44a"));
  D(U.torso, lmT(tor, 0, 0.57, 0, 0, 0, 0, 0.24, 0.07, 0.17), lJit(shirt, 0.78));
  for (const sx of [-1, 1]) D(U.sph, lmT(tor, sx * 0.19, 0.55, 0, 0, 0, sx * -0.3, 0.11, 0.075, 0.125), a.armor ? lJit(a.armor, 0.95) : lJit(shirt, 0.92));
  if (L.apron) { D(U.cube, lmT(tor, 0, 0.17, 0.124, 0, 0, 0, 0.3, 0.66, 0.02), L.apron); D(U.cube, lmT(tor, 0, 0.12, 0.137, 0, 0, 0, 0.12, 0.1, 0.01), lJit(L.apron, 0.7)); }
  if (L.vest) for (const sx of [-1, 1]) D(U.cube, lmT(tor, sx * 0.115, 0.27, 0.118, 0, 0, 0, 0.13, 0.52, 0.02), L.vest);
  if (L.tabard) { D(U.cube, lmT(tor, 0, 0.12, 0.122, 0, 0, 0, 0.22, 0.8, 0.02), L.tabard); D(U.cube, lmT(tor, 0, 0.3, 0.134, 0, 0, 0.785, 0.07, 0.07, 0.01), lCol("#d8b848")); }
  if (L.shawl) D(U.torso, lmT(tor, 0, 0.4, 0, 0, 0, 0, 0.42, 0.2, 0.27), L.shawl);
  if (L.swest) D(U.torso, lmT(tor, 0, -0.2, 0, 0, 0, 0, 0.44, 0.8, 0.29), lJit(L.hat || shirt, 0.9));
  if (a.armor) D(U.torso, lmT(tor, 0, 0.36, 0, 0, 0, 0, 0.42, 0.18, 0.27), lJit(a.armor, 0.8));
  if (L.cape) {
    const wind = Math.sin(a.time * 1.7 + a.walk * 0.12) * (0.035 + a.mov * 0.075);
    const cp = lmT(tor, 0, 0.55, -0.12, 0.1 + a.mov * 0.25 + wind, 0, 0, 1, 1, 1);
    // A few overlapping cloth panels give the cape a softer, less cardboard silhouette.
    for (let i = 0; i < 4; i++) {
      const t = i / 3, sway = wind * (0.35 + t * 1.8);
      const panel = lmT(cp, 0, -0.12 - t * 0.2, -0.018 - t * 0.012, sway, 0, Math.sin(a.time * 1.35 + i * 0.7) * t * 0.035, 0.34 - t * 0.025, 0.24, 0.018);
      D(U.cube, panel, i === 3 ? lJit(L.cape, 0.78) : L.cape);
    }
  }
  D(U.limb, lmT(tor, 0, 0.7, 0.0, 0, 0, 0, 0.075, 0.12, 0.075), L.skin);
  const head = lmT(tor, 0, 0.79, 0.01, a.act === "fish" ? 0.15 : 0, Math.sin(a.time * 0.45) * 0.28 * (1 - Math.min(1, a.mov)) * (a.act ? 0 : 1), 0, 1, 1, 1);
  D(U.sph, lmT(head, 0, 0, 0, 0, 0, 0, 0.1, 0.122, 0.112), L.skin);
  D(U.sph, lmT(head, 0, 0.035, -0.022, 0, 0, 0, 0.108, 0.11, 0.112), L.hair);
  if (L.hood) D(U.sph, lmT(head, 0, 0.03, -0.03, 0, 0, 0, 0.13, 0.135, 0.135), L.hood);
  if (!L.helm) D(U.sph, lmT(head, 0, 0.085, 0.035, 0, 0, 0, 0.098, 0.045, 0.08), L.hair);
  for (const sx of [-1, 1]) {
    D(U.sph, lmT(head, sx * 0.098, 0.0, 0.0, 0, 0, 0, 0.022, 0.034, 0.022), L.skin);
    D(U.sph, lmT(head, sx * 0.037, 0.012, 0.091, 0, 0, 0, 0.021, 0.015, 0.012), lCol("#ece6dc"));
    D(U.sph, lmT(head, sx * 0.037, 0.012, 0.1, 0, 0, 0, 0.011, 0.011, 0.008), lCol("#2a1e14"));
    D(U.cube, lmT(head, sx * 0.038, 0.04, 0.1, 0, 0, sx * -0.18, 0.036, 0.009, 0.012), lJit(L.hair, 0.65));
  }
  D(U.cube, lmT(head, 0, -0.062, 0.098, 0, 0, 0, 0.036, 0.008, 0.012), lCol("#8a4a3e"));
  if (L.hat) {
    D(U.sph, lmT(head, 0, 0.085, L.swest ? -0.03 : 0, L.swest ? -0.25 : 0, 0, 0, 0.19, 0.02, L.swest ? 0.22 : 0.19), L.hat);
    D(U.sph, lmT(head, 0, 0.12, -0.01, 0, 0, 0, 0.11, 0.085, 0.115), lJit(L.hat, 0.9));
    if (!L.swest) D(U.torso, lmT(head, 0, 0.1, -0.01, 0, 0, 0, 0.225, 0.03, 0.235), lJit(L.hat, 0.6));
  }
  if (L.helm) {
    D(U.sph, lmT(head, 0, 0.045, -0.01, 0, 0, 0, 0.124, 0.12, 0.127), L.helm);
    D(U.torso, lmT(head, 0, 0.02, -0.01, 0, 0, 0, 0.26, 0.03, 0.26), lJit(L.helm, 0.75));
    D(U.cube, lmT(head, 0, 0.02, 0.125, 0, 0, 0, 0.02, 0.09, 0.015), lJit(L.helm, 0.85));
  }
  D(U.cube, lmT(head, 0, -0.012, 0.108, 0, 0, 0, 0.022, 0.04, 0.03), lJit(L.skin, 0.9));
  if (L.beard) D(U.sph, lmT(head, 0, -0.07, 0.05, 0, 0, 0, 0.08, 0.07, 0.07), L.hair);
  for (const side of [1, -1]) {
    const right = side < 0;
    const ph = a.walk + (side > 0 ? Math.PI : 0);
    let rx = Math.sin(ph) * 0.5 * a.mov, rz = side * 0.08, el = -0.15 - 0.2 * a.mov, tp = 1.1;
    const t = a.t;
    if (a.act === "chop" && right) { rx = t < 0.55 ? -0.3 - 2.0 * (t / 0.55) : t < 0.7 ? -2.3 + 1.9 * ((t - 0.55) / 0.15) : -0.4; el = -0.3; tp = 0.1; }
    else if (a.act === "mine" && right) { rx = t < 0.55 ? -0.4 - 2.4 * (t / 0.55) : t < 0.7 ? -2.8 + 2.4 * ((t - 0.55) / 0.15) : -0.4; el = -0.2; tp = -0.2; }
    else if ((a.act === "chop" || a.act === "mine") && !right) { rx = -0.6; el = -0.9; }
    else if (a.act === "slash" && right) { rx = t < 0.5 ? -0.5 - 1.6 * (t / 0.5) : t < 0.65 ? -2.1 + 1.8 * ((t - 0.5) / 0.15) : -0.3; rz = side * (0.1 + (t > 0.5 && t < 0.65 ? 0.5 : 0)); el = -0.3; tp = 0.2; }
    else if (a.act === "fish") { rx = -0.9 + Math.sin(a.time * 2) * 0.04; el = -0.5; rz = side * -0.15; tp = -0.5; }
    else if (a.act === "hammer" && right) { rx = -0.9 - Math.abs(Math.sin(t * Math.PI)) * 0.9; el = -0.6; tp = 0.3; }
    else if (a.act === "hammer" || a.act === "talk") { rx = -0.4; el = -0.8; }
    const sh = lmT(tor, side * 0.215, 0.5, 0, rx, 0, rz, 1, 1, 1);
    D(U.limb, lmT(sh, 0, 0.04, 0, 0, 0, 0, 0.09, 0.31, 0.095), shirt);
    const elb = lmT(sh, 0, -0.29, 0, el, 0, 0, 1, 1, 1);
    D(U.limb, lmT(elb, 0, 0, 0, 0, 0, 0, 0.072, 0.26, 0.078), a.armor && a.act !== "x" ? shirt : L.skin);
    const hand = lmT(elb, 0, -0.27, 0, 0, 0, 0, 1, 1, 1);
    D(U.sph, lmT(hand, 0, -0.02, 0, 0, 0, 0, 0.042, 0.05, 0.042), L.skin);
    D(U.sph, lmT(hand, side * -0.03, -0.01, 0.02, 0, 0, 0, 0.016, 0.024, 0.016), L.skin);
    D(U.limb, lmT(elb, 0, -0.2, 0, 0, 0, 0, 0.08, 0.05, 0.086), a.armor ? lJit(a.armor, 0.8) : lCol("#4a3424"));
    if (!right && a.armor && a.tool === "sword" && !a.act.startsWith("fi")) { D(U.sph, lmT(hand, 0.05, -0.04, 0.03, 0, 0, 0, 0.035, 0.2, 0.18), lJit(a.armor, 0.85)); D(U.sph, lmT(hand, 0.085, -0.04, 0.03, 0, 0, 0, 0.02, 0.05, 0.05), lCol("#c9a44a")); }
    if (right && a.tool) {
      const T = lmT(hand, 0, -0.03, 0, tp, 0, 0, 1, 1, 1);
      const wood = lCol("#5a4030");
      if (a.tool === "axe") { D(U.cube, lmT(T, 0, 0, 0.22, 0, 0, 0, 0.035, 0.035, 0.7), wood); D(U.cube, lmT(T, 0, -0.07, 0.52, 0, 0, 0, 0.025, 0.17, 0.12), L_STEEL); }
      else if (a.tool === "pick") { D(U.cube, lmT(T, 0, 0, 0.22, 0, 0, 0, 0.035, 0.035, 0.7), wood); D(U.cube, lmT(T, 0, 0, 0.55, 0.15, 0, 0, 0.035, 0.5, 0.045), L_STEEL); }
      else if (a.tool === "rod") { const T2 = lmT(T, 0, 0, 0, -0.9, 0, 0, 1, 1, 1); D(U.cube, lmT(T2, 0, 0, 1.0, 0, 0, 0, 0.022, 0.022, 2.2), wood); D(U.cube, lmT(T2, 0, -0.6, 2.08, 0.9, 0, 0, 0.006, 1.3, 0.006), lCol("#d0d0c8")); }
      else if (a.tool === "hammer") { D(U.cube, lmT(T, 0, 0, 0.15, 0, 0, 0, 0.03, 0.03, 0.4), wood); D(U.cube, lmT(T, 0, 0, 0.35, 0, 0, 0, 0.07, 0.16, 0.07), lCol("#3a3a3c")); }
      else if (a.tool === "sword") { D(U.cube, lmT(T, 0, 0, 0.0, 0, 0, 0, 0.035, 0.035, 0.17), lCol("#3a2a1c")); D(U.cube, lmT(T, 0, 0, 0.1, 0, 0, 0, 0.03, 0.2, 0.035), lCol("#6a5a40")); D(U.cube, lmT(T, 0, 0, 0.55, 0, 0, 0, 0.012, 0.06, 0.82), a.toolC); }
    }
  }
}
function lBeast(D: LDraw, U: LUnit, R: LM4, kind: number, walk: number, mov: number, time: number, atk: number, tc?: LV3) {
  if (tc) { const D0 = D; D = (m, M, t, e) => D0(m, M, [t[0] * tc[0], t[1] * tc[1], t[2] * tc[2]], e); }
  R = lmT(R, 0, 0, 0, 0, 0, 0, 1, 1 + Math.sin(time * 2.4) * 0.018 * (1 - Math.min(1, mov)), 1);
  const legs = (pts: number[][], len: number, w: number, col: LV3) => {
    pts.forEach(([x, y, z], i) => {
      const sw = Math.sin(walk + (i % 2 === (i < 2 ? 0 : 1) ? 0 : Math.PI)) * 0.55 * mov;
      const L = lmT(R, x, y, z, sw, 0, 0, 1, 1, 1);
      D(U.limb, lmT(L, 0, 0, 0, 0, 0, 0, w * 1.35, len * 0.5, w * 1.45), col);
      D(U.limb, lmT(L, 0, 0, 0, 0, 0, 0, w, len, w * 1.1), col);
      D(U.sph, lmT(L, 0, -len, 0.025, 0, 0, 0, w * 1.15, w * 0.6, w * 1.5), lJit(col, 0.45));
    });
  };
  if (kind === 0) {
    const c = lCol("#4a3e34"), d = lCol("#2e2620");
    const bob = Math.abs(Math.sin(walk)) * 0.03 * mov;
    D(U.sph, lmT(R, 0, 0.55 + bob, 0, 0, 0, 0, 0.34, 0.36, 0.62), c);
    D(U.sph, lmT(R, 0, 0.78 + bob, -0.02, 0, 0, 0, 0.12, 0.12, 0.5), d);
    const hd = lmT(R, 0, 0.55 + bob, 0.52, 0.35 - atk * 0.4, 0, 0, 1, 1, 1);
    D(U.sph, lmT(hd, 0, 0, 0, 0, 0, 0, 0.21, 0.22, 0.27), c);
    D(U.sph, lmT(hd, 0, -0.04, 0.26, 0, 0, 0, 0.1, 0.09, 0.15), lJit(c, 1.15));
    D(U.sph, lmT(hd, 0, -0.04, 0.4, 0, 0, 0, 0.075, 0.065, 0.02), lCol("#3a2a28"));
    for (const sx of [-1, 1]) {
      D(U.cone, lmT(hd, sx * 0.08, -0.08, 0.33, -0.4, 0, sx * -0.3, 0.025, 0.13, 0.025), lCol("#d8cfbc"));
      D(U.cone, lmT(hd, sx * 0.12, 0.15, 0.0, -0.3, 0, sx * -0.4, 0.06, 0.12, 0.03), d);
      D(U.sph, lmT(hd, sx * 0.1, 0.06, 0.18, 0, 0, 0, 0.018, 0.018, 0.018), lCol("#0a0806"));
    }
    for (let i = 0; i < 6; i++) D(U.cone, lmT(R, 0, 0.84 + bob - i * 0.015, 0.32 - i * 0.14, -0.35, 0, 0, 0.035, 0.11, 0.05), d);
    D(U.limb, lmT(R, 0, 0.62 + bob, -0.6, 2.4 + Math.sin(time * 5) * 0.3, 0, 0, 0.025, 0.18, 0.025), d);
    legs([[0.17, 0.42, 0.33], [-0.17, 0.42, 0.33], [0.17, 0.42, -0.33], [-0.17, 0.42, -0.33]], 0.42, 0.075, d);
  } else if (kind === 1) {
    const c = lCol("#6c665c"), lt = lCol("#a49c8e"), dk = lCol("#3a3632");
    const bob = Math.abs(Math.sin(walk)) * 0.03 * mov;
    D(U.sph, lmT(R, 0, 0.78 + bob, -0.05, 0, 0, 0, 0.23, 0.27, 0.55), c);
    D(U.sph, lmT(R, 0, 0.8 + bob, 0.3, 0, 0, 0, 0.25, 0.3, 0.28), lJit(c, 1.1));
    D(U.sph, lmT(R, 0, 0.66 + bob, 0.05, 0, 0, 0, 0.17, 0.14, 0.4), lt);
    const hd = lmT(R, 0, 1.0 + bob, 0.58, 0.15 - atk * 0.3, 0, 0, 1, 1, 1);
    D(U.sph, lmT(hd, 0, 0, 0, 0, 0, 0, 0.14, 0.14, 0.17), c);
    D(U.sph, lmT(hd, 0, -0.04, 0.17, 0, 0, 0, 0.065, 0.06, 0.15), lt);
    D(U.sph, lmT(hd, 0, -0.02, 0.31, 0, 0, 0, 0.025, 0.022, 0.02), lCol("#0a0a0a"));
    for (const sx of [-1, 1]) {
      D(U.cone, lmT(hd, sx * 0.075, 0.1, -0.03, -0.1, 0, sx * -0.2, 0.05, 0.13, 0.03), dk);
      D(U.sph, lmT(hd, sx * 0.06, 0.04, 0.12, 0, 0, 0, 0.016, 0.014, 0.012), lCol("#c89a3a"), true);
    }
    for (const sx of [-1, 0, 1]) D(U.sph, lmT(R, sx * 0.1, 0.82 + bob, 0.42, 0, 0, 0, 0.17, 0.22, 0.13), sx ? lJit(lt, 0.9) : lt);
    const tl = lmT(R, 0, 0.9 + bob, -0.55, 2.2 + Math.sin(time * 3) * 0.15, Math.sin(walk) * 0.25 * mov, 0, 1, 1, 1);
    for (let i = 0; i < 4; i++) D(U.sph, lmT(tl, 0, -0.12 - i * 0.12, 0, 0, 0, 0, 0.08 + (i === 2 ? 0.015 : 0), 0.1, 0.085), i === 3 ? lt : dk);
    legs([[0.13, 0.72, 0.34], [-0.13, 0.72, 0.34], [0.13, 0.72, -0.38], [-0.13, 0.72, -0.38]], 0.72, 0.055, c);
  } else if (kind === 2) {
    const c = lCol("#a49c90"), dk = lCol("#6a645a");
    const bob = Math.sin(walk * 2) * 0.03 * mov;
    D(U.sph, lmT(R, 0, 0.5 + bob, 0, 0.1, 0, 0, 0.28, 0.2, 0.58), c);
    for (let i = 0; i < 5; i++) D(U.sph, lmT(R, 0, 0.68 + bob - i * 0.012, 0.4 - i * 0.2, 0, 0, 0, 0.06, 0.05, 0.08), dk);
    const hd = lmT(R, 0, 0.55 + bob, 0.62, 0.2 - atk * 0.4, 0, 0, 1, 1, 1);
    D(U.sph, lmT(hd, 0, 0, 0, 0, 0, 0, 0.16, 0.13, 0.19), c);
    D(U.sph, lmT(hd, 0, -0.07, 0.1, 0.3 + atk * 0.5, 0, 0, 0.11, 0.04, 0.1), lCol("#3a2420"));
    for (const sx of [-1, 1]) D(U.sph, lmT(hd, sx * 0.07, 0.04, 0.14, 0, 0, 0, 0.035, 0.03, 0.025), lCol("#050505"));
    for (const sx of [-1, 1]) { D(U.sph, lmT(hd, sx * 0.035, 0.08, 0.15, 0, 0, 0, 0.014, 0.014, 0.012), lCol("#ff5a2a"), true); D(U.cone, lmT(hd, sx * 0.04, -0.1, 0.16, 2.9, 0, 0, 0.018, 0.09, 0.018), lCol("#e0d8c0")); }
    for (let i = 0; i < 3; i++) D(U.sph, lmT(R, (i - 1) * 0.1, 0.66 + bob, -0.2 - (i % 2) * 0.12, 0, 0, 0, 0.045, 0.02, 0.06), lJit(dk, 0.6));
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 ? 1 : -1, zz = i < 2 ? 0.35 : -0.3;
      const sw = Math.sin(walk + i * 1.6) * 0.5 * mov;
      const up = lmT(R, sx * 0.22, 0.5, zz, sw, 0, sx * 1.1, 1, 1, 1);
      D(U.limb, lmT(up, 0, 0, 0, 0, 0, 0, 0.05, 0.45, 0.05), c);
      const lo = lmT(up, 0, -0.43, 0, 0, 0, sx * -1.6, 1, 1, 1);
      D(U.limb, lmT(lo, 0, 0, 0, 0, 0, 0, 0.04, 0.5, 0.04), dk);
    }
  } else if (kind === 3) {
    const c = lCol("#c8502a"), dk = lCol("#7a2a18"), lt = lCol("#e8a070");
    const bob = Math.abs(Math.sin(walk * 2)) * 0.02 * mov;
    D(U.sph, lmT(R, 0, 0.38 + bob, 0, 0, 0, 0, 0.5, 0.22, 0.4), c);
    D(U.sph, lmT(R, 0, 0.47 + bob, -0.02, 0, 0, 0, 0.4, 0.13, 0.3), lJit(c, 1.15));
    for (let i = 0; i < 5; i++) D(U.sph, lmT(R, (i - 2) * 0.14, 0.55 + bob, -0.08 + Math.abs(i - 2) * 0.04, 0, 0, 0, 0.05, 0.03, 0.05), lt);
    for (const sx of [-1, 1]) {
      D(U.limb, lmT(R, sx * 0.1, 0.66 + bob, 0.3, 0, 0, 0, 0.02, 0.16, 0.02), dk);
      D(U.sph, lmT(R, sx * 0.1, 0.68 + bob, 0.3, 0, 0, 0, 0.04, 0.04, 0.04), lCol("#111111"));
      D(U.sph, lmT(R, sx * 0.34, 0.4 + bob, 0.38, 0, 0, 0, 0.09, 0.07, 0.15), dk);
      const cl = lmT(R, sx * 0.44, 0.44 + bob, 0.58, 0, sx * 0.3, 0, 1, 1, 1);
      D(U.sph, lmT(cl, 0, 0.04 + atk * 0.07, 0.08, 0, 0, 0, 0.16, 0.08, 0.2), c);
      D(U.sph, lmT(cl, 0, -0.06, 0.06, 0, 0, 0, 0.12, 0.05, 0.16), lt);
      for (let i = 0; i < 3; i++) {
        const sw = Math.sin(walk * 2 + i * 1.6 + (sx > 0 ? 0 : 1)) * 0.4 * mov;
        const up = lmT(R, sx * 0.42, 0.38, 0.15 - i * 0.18, sw, 0, sx * 1.1, 1, 1, 1);
        D(U.limb, lmT(up, 0, 0, 0, 0, 0, 0, 0.035, 0.34, 0.035), c);
        const lo = lmT(up, 0, -0.32, 0, 0, 0, sx * -1.5, 1, 1, 1);
        D(U.limb, lmT(lo, 0, 0, 0, 0, 0, 0, 0.028, 0.4, 0.028), dk);
      }
    }
  } else if (kind === 4) {
    const c = lCol("#6a7a5a"), dk = lCol("#4a5640"), mo = lCol("#3e5a2a"), cl = lCol("#4a3a2a"), wood = lCol("#5a4030");
    const bob = Math.abs(Math.sin(walk)) * 0.05 * mov;
    for (const side of [1, -1]) {
      const sw = Math.sin(walk + (side > 0 ? 0 : Math.PI)) * 0.5 * mov;
      const th = lmT(R, side * 0.22, 0.88 + bob, 0, sw, 0, 0, 1, 1, 1);
      D(U.limb, lmT(th, 0, 0, 0, 0, 0, 0, 0.2, 0.48, 0.22), dk);
      D(U.limb, lmT(th, 0, -0.44, 0.02, 0, 0, 0, 0.17, 0.42, 0.19), c);
      D(U.sph, lmT(th, 0, -0.86, 0.08, 0, 0, 0, 0.15, 0.07, 0.22), dk);
    }
    const tor = lmT(R, 0, 0.9 + bob, 0, 0.35, 0, 0, 1, 1, 1);
    D(U.sph, lmT(tor, 0, 0.45, 0, 0, 0, 0, 0.48, 0.55, 0.4), c);
    D(U.sph, lmT(tor, 0, 0.3, 0.12, 0, 0, 0, 0.38, 0.36, 0.32), lJit(c, 1.15));
    D(U.sph, lmT(tor, 0, 0.8, -0.12, 0, 0, 0, 0.36, 0.22, 0.3), mo);
    for (let i = 0; i < 4; i++) D(U.sph, lmT(tor, (i - 1.5) * 0.2, 0.7 + (i % 2) * 0.12, -0.25, 0, 0, 0, 0.1, 0.08, 0.1), lJit(mo, 1.2));
    D(U.torso, lmT(tor, 0, -0.06, 0, 0, 0, 0, 0.5, 0.24, 0.42), cl);
    const hd = lmT(tor, 0, 0.95, 0.28, -0.3 + atk * 0.2, 0, 0, 1, 1, 1);
    D(U.sph, lmT(hd, 0, 0, 0, 0, 0, 0, 0.2, 0.19, 0.2), c);
    D(U.sph, lmT(hd, 0, -0.02, 0.19, 0, 0, 0, 0.07, 0.09, 0.09), lJit(c, 1.2));
    D(U.sph, lmT(hd, 0, 0.07, 0.14, 0, 0, 0, 0.17, 0.04, 0.07), dk);
    for (const sx of [-1, 1]) {
      D(U.sph, lmT(hd, sx * 0.07, 0.03, 0.17, 0, 0, 0, 0.026, 0.022, 0.015), lCol("#f0c040"), true);
      D(U.cone, lmT(hd, sx * 0.07, -0.12, 0.15, 0, 0, 0, 0.025, 0.09, 0.025), lCol("#e8e0c8"));
      D(U.cone, lmT(hd, sx * 0.19, 0.04, 0, 0, 0, sx * -1.2, 0.045, 0.13, 0.03), c);
    }
    for (const side of [1, -1]) {
      const right = side < 0;
      const rx = right ? -0.3 - atk * 2.2 : Math.sin(walk + Math.PI) * 0.4 * mov - 0.2;
      const sh = lmT(tor, side * 0.5, 0.62, 0.05, rx, 0, side * 0.15, 1, 1, 1);
      D(U.limb, lmT(sh, 0, 0, 0, 0, 0, 0, 0.13, 0.5, 0.14), c);
      const el = lmT(sh, 0, -0.48, 0, -0.4, 0, 0, 1, 1, 1);
      D(U.limb, lmT(el, 0, 0, 0, 0, 0, 0, 0.12, 0.45, 0.13), dk);
      D(U.sph, lmT(el, 0, -0.48, 0, 0, 0, 0, 0.12, 0.1, 0.13), c);
      if (right) { D(U.sph, lmT(el, 0, -0.55, 0.32, 1.3, 0, 0, 0.07, 0.42, 0.08), wood); D(U.sph, lmT(el, 0, -0.62, 0.72, 0, 0, 0, 0.19, 0.19, 0.21), lJit(wood, 0.85)); }
    }
  } else if (kind === 5) {
    const fl = Math.sin(time * 3) * 0.08;
    const core = lmT(R, 0, 1.2 + fl, 0, 0, time * 0.8, 0, 1, 1, 1);
    D(U.sph, lmT(R, 0, 0.04, 0, 0, 0, 0, 0.45, 0.05, 0.45), lCol("#2a2420"));
    D(U.sph, lmT(core, 0, 0, 0, 0, 0, 0, 0.32, 0.38, 0.32), lCol("#ff7a1a"), true);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28; D(U.coneE, lmT(core, Math.cos(a) * 0.22, 0.05 + 0.08 * Math.sin(time * 6 + i), Math.sin(a) * 0.22, 0, 0, 0, 0.13, 0.45 + 0.15 * Math.sin(time * 7 + i * 1.7), 0.13), lCol(i % 2 ? "#ffb02a" : "#ff5a10"), true); }
    D(U.coneE, lmT(core, 0, 0.2, 0, 0, 0, 0, 0.2, 0.9 + 0.2 * Math.sin(time * 5), 0.2), lCol("#ffd25a"), true);
    for (const sx of [-1, 1]) {
      D(U.sph, lmT(core, sx * 0.11, 0.06, 0.28, 0, 0, 0, 0.05, 0.065, 0.03), lCol("#2a0a04"));
      D(U.sph, lmT(core, sx * (0.45 + atk * 0.2), -0.05 + Math.sin(time * 4 + sx) * 0.08, 0.1 + atk * 0.3, 0, 0, 0, 0.12, 0.12, 0.12), lCol("#ff8a2a"), true);
    }
    for (let i = 0; i < 4; i++) { const a = time * 2 + i * 1.57; D(U.sph, lmT(R, Math.cos(a) * 0.65, 1.1 + 0.3 * Math.sin(time * 3 + i), Math.sin(a) * 0.65, 0, 0, 0, 0.06, 0.06, 0.06), lCol("#ffcf5a"), true); }
  } else if (kind === 6) {
    const c = lCol("#7a766c"), dk = lCol("#55524a"), gl = lCol("#3ae0c0");
    const bob = Math.abs(Math.sin(walk)) * 0.04 * mov;
    for (const side of [1, -1]) {
      const sw = Math.sin(walk + (side > 0 ? 0 : Math.PI)) * 0.4 * mov;
      const th = lmT(R, side * 0.3, 0.85 + bob, 0, sw, 0, 0, 1, 1, 1);
      D(U.sph, lmT(th, 0, -0.18, 0, 0, 0, 0, 0.22, 0.3, 0.24), c);
      D(U.sph, lmT(th, 0, -0.6, 0.04, 0, 0, 0, 0.25, 0.26, 0.3), dk);
    }
    D(U.sph, lmT(R, 0, 1.45 + bob, 0, 0.15, 0, 0, 0.6, 0.55, 0.45), c);
    D(U.sph, lmT(R, 0.25, 1.78 + bob, -0.1, 0, 0, 0, 0.35, 0.3, 0.32), dk);
    D(U.sph, lmT(R, -0.3, 1.2 + bob, 0.15, 0, 0, 0, 0.3, 0.25, 0.25), lJit(c, 1.1));
    D(U.sph, lmT(R, 0, 1.5 + bob, 0.42, 0, 0, 0, 0.1, 0.14, 0.05), gl, true);
    for (let i = 0; i < 3; i++) D(U.cube, lmT(R, (i - 1) * 0.22, 1.25 + bob + (i % 2) * 0.22, 0.43, 0, 0, 0.35 * i, 0.05, 0.16, 0.02), gl, true);
    const hd = lmT(R, 0, 2.05 + bob, 0.12, atk * 0.2, 0, 0, 1, 1, 1);
    D(U.sph, lmT(hd, 0, 0, 0, 0, 0, 0, 0.26, 0.22, 0.24), dk);
    for (const sx of [-1, 1]) D(U.sph, lmT(hd, sx * 0.09, 0.02, 0.21, 0, 0, 0, 0.045, 0.035, 0.02), gl, true);
    for (const side of [1, -1]) {
      const right = side < 0;
      const rx = right ? -0.3 - atk * 1.8 : Math.sin(walk + Math.PI) * 0.35 * mov;
      const sh = lmT(R, side * 0.72, 1.72 + bob, 0, rx, 0, side * 0.1, 1, 1, 1);
      D(U.sph, lmT(sh, 0, -0.22, 0, 0, 0, 0, 0.23, 0.3, 0.23), c);
      D(U.sph, lmT(sh, 0, -0.68, 0.05, 0, 0, 0, 0.2, 0.28, 0.2), dk);
      D(U.sph, lmT(sh, 0, -1.04, 0.08, 0, 0, 0, 0.27, 0.24, 0.27), c);
    }
  } else if (kind === 7) {
    const c = lCol("#b8401a"), dk = lCol("#6a1e0e"), bel = lCol("#e8b04a"), hn = lCol("#2a2018");
    const bob = Math.abs(Math.sin(walk)) * 0.04 * mov + Math.sin(time * 1.6) * 0.03;
    D(U.sph, lmT(R, 0, 1.0 + bob, 0, 0, 0, 0, 0.5, 0.5, 0.95), c);
    D(U.sph, lmT(R, 0, 0.86 + bob, 0.1, 0, 0, 0, 0.42, 0.38, 0.8), bel);
    for (let i = 0; i < 7; i++) D(U.cone, lmT(R, 0, 1.43 + bob - i * 0.03, 0.6 - i * 0.25, -0.3, 0, 0, 0.06, 0.22, 0.08), dk);
    for (let i = 0; i < 4; i++) D(U.sph, lmT(R, 0, 1.25 + bob + i * 0.18, 0.8 + i * 0.16, 0, 0, 0, 0.24 - i * 0.02, 0.24 - i * 0.02, 0.26), i % 2 ? c : lJit(c, 0.9));
    const hd = lmT(R, 0, 2.0 + bob, 1.5, 0.2 - atk * 0.5, 0, 0, 1, 1, 1);
    D(U.sph, lmT(hd, 0, 0, 0, 0, 0, 0, 0.26, 0.22, 0.32), c);
    D(U.sph, lmT(hd, 0, -0.04, 0.3, 0, 0, 0, 0.17, 0.13, 0.25), c);
    D(U.sph, lmT(hd, 0, -0.14 - atk * 0.1, 0.25, 0.2 + atk * 0.4, 0, 0, 0.15, 0.06, 0.24), dk);
    for (const sx of [-1, 1]) {
      D(U.cone, lmT(hd, sx * 0.14, 0.15, -0.15, -1.0, 0, sx * -0.3, 0.05, 0.38, 0.05), hn);
      D(U.sph, lmT(hd, sx * 0.13, 0.07, 0.18, 0, 0, 0, 0.04, 0.035, 0.03), lCol("#ffd02a"), true);
      const fl = Math.sin(time * 2.2) * 0.45;
      const w = lmT(R, sx * 0.4, 1.35 + bob, 0.2, 0, 0, sx * (0.35 + fl), 1, 1, 1);
      D(U.cube, lmT(w, sx * 0.9, 0, 0, 0, 0, 0, 1.8, 0.04, 0.9), dk);
      D(U.cube, lmT(w, sx * 0.9, 0.04, 0.45, 0, 0, 0, 1.8, 0.07, 0.08), c);
    }
    if (atk > 0) D(U.sph, lmT(hd, 0, -0.05, 0.58, 0, 0, 0, 0.12 * atk + 0.03, 0.1 * atk + 0.03, 0.22 * atk + 0.03), lCol("#ffb030"), true);
    for (let i = 0; i < 6; i++) D(U.sph, lmT(R, Math.sin(time * 1.5 + i * 0.6) * 0.1 * i, 0.9 + bob - i * 0.06, -0.9 - i * 0.3, 0, 0, 0, 0.2 - i * 0.028, 0.2 - i * 0.028, 0.24), i % 2 ? c : dk);
    legs([[0.35, 0.75, 0.5], [-0.35, 0.75, 0.5], [0.35, 0.75, -0.5], [-0.35, 0.75, -0.5]], 0.75, 0.1, dk);
  }
}
const L_BANDIT: LLook = { skin: lCol("#b88a6c"), hair: lCol("#2a2018"), shirt: lCol("#4a3e30"), pants: lCol("#2e2a24"), boots: lCol("#1e1a16"), hood: lCol("#3a3a30"), sash: lCol("#5a2a20") };
const L_CHIEF: LLook = { skin: lCol("#b08068"), hair: lCol("#141210"), shirt: lCol("#2a2a2c"), pants: lCol("#1e1e20"), boots: lCol("#121212"), cape: lCol("#0e0e10"), sash: lCol("#7a1e1a"), beard: true, scale: 1.15 };
const L_MLOOK: { look: LLook; tool: LV3; armor: LV3 | null }[] = [
  { look: L_BANDIT, tool: L_STEEL, armor: null },
  { look: L_CHIEF, tool: lCol("#c9d2dc"), armor: lCol("#3a3a3e") },
  { look: { skin: lCol("#6a625a"), hair: lCol("#1a1816"), shirt: lCol("#2e2a26"), pants: lCol("#221f1c"), boots: lCol("#141210"), hood: lCol("#3a3530"), cape: lCol("#2a2622"), sash: lCol("#8a3a1a") }, tool: lCol("#5a5550"), armor: null },
  { look: { skin: lCol("#8a9a8c"), hair: lCol("#c8ccc0"), shirt: lCol("#3a4038"), pants: lCol("#2a2e2a"), boots: lCol("#1c1e1c"), beard: true }, tool: lCol("#7a8a80"), armor: lCol("#4a524c") },
  { look: { skin: lCol("#7a8a80"), hair: lCol("#e0e4dc"), shirt: lCol("#22282a"), pants: lCol("#181c1c"), boots: lCol("#101212"), cape: lCol("#3a1a1a"), beard: true, scale: 1.3 }, tool: lCol("#b8c8e8"), armor: lCol("#5a6670") },
  { look: { skin: lCol("#6a8a4a"), hair: lCol("#2a3a1a"), shirt: lCol("#4a3a2a"), pants: lCol("#3a2e22"), boots: lCol("#1e1a14"), hood: lCol("#3e5a2a"), scale: 0.72 }, tool: L_STEEL, armor: null },
  { look: { skin: lCol("#d8d2c0"), hair: lCol("#c8c2b0"), shirt: lCol("#bdb6a2"), pants: lCol("#a8a290"), boots: lCol("#7a7464"), helm: lCol("#6a6660") }, tool: lCol("#8a6a4a"), armor: lCol("#6a625a") },
  { look: { skin: lCol("#2a2a30"), hair: lCol("#101012"), shirt: lCol("#1a1a20"), pants: lCol("#141418"), boots: lCol("#0a0a0c"), helm: lCol("#2a2a34"), cape: lCol("#4a0e1a"), tabard: lCol("#2a1020"), scale: 1.15 }, tool: lCol("#8a5ae8"), armor: lCol("#2a2a34") },
  { look: { skin: lCol("#8a9aa0"), hair: lCol("#e0e4dc"), shirt: lCol("#2a1a3a"), pants: lCol("#1a1222"), boots: lCol("#100c14"), cape: lCol("#4a1a5a"), helm: lCol("#c9a44a"), beard: true }, tool: lCol("#a8f0d8"), armor: lCol("#3a2a4a") },
];


/* ---------- game state ---------- */
type LMon = { id: number; d: number; x: number; z: number; sx: number; sz: number; hp: number; rot: number; walk: number; mov: number; st: number; tx: number; tz: number; atk: number; dead: number; flash: number; wait: number; swing: number; chg?: number; nA?: number };
type LAct = { k: "res" | "cook" | "smelt" | "smith" | "fight"; ent?: LEnt; mon?: LMon; rec?: number; t: number; ph: number };
type LPart = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; c: LV3; s: number; e: boolean; g: number };
type LFloat = { el: HTMLDivElement; x: number; y: number; z: number; t: number; life: number };
type LPanel = null | "inv" | "skills" | "gear" | "quests" | "dialog" | "shop" | "bank" | "smelt" | "smith";
type LDlg = { who: string; text: string; opts: { label: string; act: string }[] };
type LG = {
  w: LWorld; inv: (string | null)[]; bank: Record<string, number>; coins: number; xp: Record<LSkill, number>;
  eq: { w: string | null; a: string | null }; q: number[]; qk: number; boss: number;
  px: number; pz: number; rot: number; walk: number; mov: number; path: [number, number][];
  act: LAct | null; goal: LEnt | null; hp: number; regen: number; atkCd: number;
  anim: string; animT: number; mons: LMon[]; parts: LPart[]; floats: LFloat[];
  msgs: { t: string; at: number }[]; region: string; regionAt: number; banner: { a: string; b: string; at: number } | null;
  time: number; fps: number; playing: boolean; hurtAt: number; repath: number; dirty: boolean; saveT: number;
  cam: { yaw: number; pitch: number; dist: number; tx: number; ty: number; tz: number; eff: number };
};
const L_SAVE = "lyktdalen-v1";
function lSig(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function lRegionOf(x: number, z: number) {
  if (Math.hypot(x - 96, z - 100) < 15) return "Lyktby";
  const sd = lSeaD(x, z);
  if (sd > 0) return x < 50 ? "Klippudden" : "Havet";
  if (sd > -9) return x < 50 ? "Klippudden" : "Solkusten";
  if (Math.hypot((x - 92) * 0.9, z - 59) < 16) return "Gruvberget";
  if (lLakeD(x, z) < 1.6) return "Spegelsjön";
  if (Math.hypot(x - 163, z - 118) < 22) return "Ruinerna";
  if (lAshAt(x, z) > 0.5) return "Brända marken";
  if (z < 44) return "Norra höjderna";
  if (x < 58) return "Djupa skogen";
  if (x < 84) return "Mörkskogen";
  return "Ängarna";
}
function LIco({ k, c, s = 30 }: { k: string; c?: string; s?: number }) {
  const col = c || "#d9b26a";
  const st = { width: s, height: s, display: "block" as const };
  const P = (d: string, f: string, o?: number) => <path d={d} fill={f} opacity={o} />;
  let body: ReactNode = null;
  switch (k) {
    case "log": body = <g>{P("M6 12 L24 8 A4 5 0 0 1 26 18 L8 22 Z", col)}<ellipse cx="7" cy="17" rx="3.4" ry="5" fill="#c9a77a" /><ellipse cx="7" cy="17" rx="1.6" ry="2.4" fill="#9a7a50" />{P("M12 12 L20 10", "none")}<path d="M12 13 L21 11 M14 18 L22 16" stroke="rgba(0,0,0,0.3)" strokeWidth="1" /></g>; break;
    case "ore": body = <g>{P("M5 20 L9 10 L18 6 L27 12 L26 22 L16 27 L7 25 Z", "#6a665e")}{P("M9 10 L18 6 L27 12 L17 14 Z", "#857f75")}<circle cx="13" cy="17" r="2.6" fill={col} /><circle cx="20" cy="20" r="2" fill={col} /><circle cx="19" cy="12" r="1.6" fill={col} /></g>; break;
    case "bar": body = <g>{P("M4 21 L9 12 L27 12 L28 21 Z", col)}{P("M9 12 L27 12 L25 15 L11 15 Z", "#fff", 0.35)}{P("M4 21 L28 21 L28 23 L4 23 Z", "#000", 0.3)}</g>; break;
    case "fish": case "cooked": case "burnt": body = <g>{P("M4 16 Q12 7 22 13 L28 8 L27 16 L28 24 L22 19 Q12 25 4 16 Z", col)}{k === "cooked" ? <path d="M9 13 L12 19 M13 11 L16 20 M17 11 L19 19" stroke="#5a3a1a" strokeWidth="1.3" /> : null}<circle cx="8.5" cy="14.5" r="1.3" fill={k === "burnt" ? "#555" : "#111"} />{k === "fish" ? P("M6 17 Q13 21 21 17 Q13 19 6 17 Z", "#fff", 0.3) : null}</g>; break;
    case "bread": body = <g><ellipse cx="16" cy="18" rx="12" ry="7" fill={col} />{P("M5 17 Q16 6 27 17 Q16 12 5 17 Z", "#fff", 0.25)}<path d="M11 13 L13 18 M16 12 L17 17 M21 13 L20 18" stroke="#8a5a2a" strokeWidth="1.3" /></g>; break;
    case "sword": body = <g>{P("M24 4 L28 4 L28 8 L12 24 L8 20 Z", col)}{P("M24 4 L28 4 L12 22 L10 20 Z", "#fff", 0.35)}{P("M6 17 L15 26 L13 28 L4 19 Z", "#6a5a40")}{P("M7 24 L3 28 L4 29 L8 25 Z", "#3a2a1c")}</g>; break;
    case "armor": body = <g>{P("M9 5 L13 7 Q16 9 19 7 L23 5 L29 10 L25 15 L24 28 L8 28 L7 15 L3 10 Z", col)}{P("M9 5 L13 7 Q16 9 19 7 L23 5 L24 8 Q16 13 8 8 Z", "#fff", 0.3)}<path d="M8 20 L24 20" stroke="rgba(0,0,0,0.35)" strokeWidth="1.5" /></g>; break;
    case "pelt": body = P("M6 8 Q16 4 26 8 L28 14 L25 26 Q16 29 7 26 L4 14 Z", col); break;
    case "gem": body = <g>{P("M9 11 L13 6 L19 6 L23 11 L16 27 Z", col)}{P("M9 11 L23 11 L16 27 Z", "#000", 0.18)}{P("M13 6 L16 11 L19 6 Z", "#fff", 0.45)}</g>; break;
    case "bone": body = <g><path d="M9 23 L23 9" stroke={col} strokeWidth="4.5" strokeLinecap="round" /><circle cx="7" cy="22" r="3" fill={col} /><circle cx="10" cy="25" r="3" fill={col} /><circle cx="22" cy="7" r="3" fill={col} /><circle cx="25" cy="10" r="3" fill={col} /></g>; break;
    case "coin": body = <g><circle cx="16" cy="16" r="11" fill="#c9a240" /><circle cx="16" cy="16" r="8" fill="none" stroke="#8a6a20" strokeWidth="1.5" /><circle cx="13" cy="12" r="3" fill="#fff" opacity="0.35" /></g>; break;
    case "heart": body = P("M16 27 C5 19 3 13 7 9 C10 6 14 7 16 11 C18 7 22 6 25 9 C29 13 27 19 16 27 Z", "#c8483e"); break;
    case "hugg": body = <g><path d="M8 27 L22 7" stroke="#8a6a48" strokeWidth="3" strokeLinecap="round" />{P("M17 5 L26 9 L23 16 L16 11 Z", "#b9c0c8")}</g>; break;
    case "gruva": body = <g><path d="M9 27 L20 9" stroke="#8a6a48" strokeWidth="3" strokeLinecap="round" /><path d="M8 11 Q18 2 28 12" stroke="#b9c0c8" strokeWidth="3.5" fill="none" strokeLinecap="round" /></g>; break;
    case "fiske": body = <g><path d="M6 27 Q8 10 26 5" stroke="#8a6a48" strokeWidth="2.2" fill="none" /><path d="M26 5 L26 20 Q26 26 21 25" stroke="#d0d0c8" strokeWidth="1.3" fill="none" /></g>; break;
    case "mat": body = <g><ellipse cx="14" cy="18" rx="10" ry="5" fill="#3a3a3c" /><path d="M24 17 L30 14" stroke="#5a4030" strokeWidth="3" strokeLinecap="round" /><path d="M10 11 Q12 7 10 4 M15 11 Q17 7 15 4" stroke="#bbb" strokeWidth="1.3" fill="none" /></g>; break;
    case "smide": body = <g><path d="M10 27 L19 14" stroke="#8a6a48" strokeWidth="3" strokeLinecap="round" />{P("M13 6 L25 13 L22 18 L10 11 Z", "#6a6a70")}</g>; break;
    case "strid": body = <g><path d="M6 6 L24 24 M26 6 L8 24" stroke="#c9d2dc" strokeWidth="3" strokeLinecap="round" /><path d="M4 22 L10 28 M28 22 L22 28" stroke="#6a5a40" strokeWidth="3" strokeLinecap="round" /></g>; break;
    case "bag": body = <g>{P("M8 12 Q8 8 16 8 Q24 8 24 12 L26 27 L6 27 Z", "#8a6a48")}<path d="M12 9 Q12 4 16 4 Q20 4 20 9" stroke="#5a4030" strokeWidth="2" fill="none" />{P("M8 15 L24 15 L24 18 L8 18 Z", "#5a4030")}</g>; break;
    case "stats": body = <g>{P("M5 26 L5 18 L10 18 L10 26 Z", col)}{P("M13 26 L13 11 L18 11 L18 26 Z", col)}{P("M21 26 L21 5 L26 5 L26 26 Z", col)}</g>; break;
    case "shield": body = <g>{P("M16 4 L26 8 Q26 21 16 28 Q6 21 6 8 Z", "#6a7a8a")}{P("M16 4 L26 8 Q26 21 16 28 Z", "#fff", 0.15)}<path d="M16 8 L16 24 M10 13 L22 13" stroke="#c9a240" strokeWidth="2" /></g>; break;
    case "map": body = <g>{P("M4 8 L11 5 L21 8 L28 5 L28 24 L21 27 L11 24 L4 27 Z", "#d8c8a0")}{P("M11 5 L11 24 L4 27 L4 8 Z", "#c4b088")}{P("M21 8 L28 5 L28 24 L21 27 Z", "#c4b088")}<path d="M7 18 Q12 12 16 16 T25 12" stroke="#a04a3a" strokeWidth="1.6" fill="none" strokeDasharray="2 1.6" /><circle cx="24" cy="12" r="2" fill="#c8483e" /></g>; break;
    case "scroll": body = <g>{P("M8 6 L24 6 L24 26 L8 26 Z", "#d8c8a0")}<path d="M11 11 L21 11 M11 15 L21 15 M11 19 L18 19" stroke="#7a6a4a" strokeWidth="1.4" /><rect x="6" y="4" width="20" height="3" rx="1.5" fill="#a08a5a" /><rect x="6" y="25" width="20" height="3" rx="1.5" fill="#a08a5a" /></g>; break;
    default: body = null;
  }
  return <svg viewBox="0 0 32 32" style={st}>{body}</svg>;
}

function Lyktdalen({ onBack }: { onBack: () => void }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const ovRef = useRef<HTMLDivElement>(null);
  const gRef = useRef<LG | null>(null);
  const apiRef = useRef<Record<string, (a?: number | string) => void>>({});
  const [, setTick] = useState(0);
  const [started, setStarted] = useState(false);
  const [hasSave, setHasSave] = useState(false);
  const [panel, setPanel] = useState<LPanel>(null);
  const [sel, setSel] = useState(-1);
  const [bsel, setBsel] = useState<string | null>(null);
  const [dlg, setDlg] = useState<LDlg | null>(null);
  const [err, setErr] = useState("");
  const [confirmNew, setConfirmNew] = useState(false);
  const [ready, setReady] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [skSel, setSkSel] = useState<LSkill | null>(null);
  const mapRef = useRef<{ img: Uint8ClampedArray; bld: LWorld["bld"]; piers: LWorld["piers"] } | null>(null);
  const mapCv = useRef<HTMLCanvasElement>(null);
  const mpRef = useRef<MpHandle | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState("");
  const [editName, setEditName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const chatListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!started) return;
    const mp = startLyktdalenMultiplayer();
    mpRef.current = mp;
    return () => { mp.dispose(); if (mpRef.current === mp) mpRef.current = null; };
  }, [started]);
  useEffect(() => {
    const el = chatListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  });

  useEffect(() => {
    const cv = cvRef.current, ov = ovRef.current, wrap = wrapRef.current;
    if (!cv || !ov || !wrap) return;
    const glc = cv.getContext("webgl", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!glc) { setErr("Din webbläsare kan inte visa 3D-grafik (WebGL)."); return; }
    const gl: WebGLRenderingContext = glc;
    let alive = true;
    let raf = 0;
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 700;
    let progs: ReturnType<typeof lProg>[];
    try {
      progs = [
        lProg(gl, L_VS, L_FS, ["aP", "aN", "aC", "aM"]),
        lProg(gl, L_DVS, L_DFS, ["aP"]),
        lProg(gl, L_WVS, L_WFS, ["aP", "aD"]),
        lProg(gl, L_SVS, L_SFS, ["aP"]),
      ];
    } catch (e) { setErr("Kunde inte starta 3D-grafiken."); return; }
    const [PM, PD, PW, PS] = progs;
    const W = lBuildWorld();
    const NV = LN + 1;
    const hAt = (x: number, z: number) => {
      const xi = Math.max(0, Math.min(LN - 1, Math.floor(x))), zi = Math.max(0, Math.min(LN - 1, Math.floor(z)));
      const fx = Math.max(0, Math.min(1, x - xi)), fz = Math.max(0, Math.min(1, z - zi)), H = W.H;
      const a = H[zi * NV + xi], b = H[zi * NV + xi + 1], c = H[(zi + 1) * NV + xi], d = H[(zi + 1) * NV + xi + 1];
      const t = a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz, dk = W.deck[zi * LN + xi];
      return dk > t ? dk : t;
    };
    // world map raster (drawn once)
    {
      const img = new Uint8ClampedArray(LN * LN * 4), Hh = W.H;
      for (let z = 0; z < LN; z++) for (let x = 0; x < LN; x++) {
        const k = z * LN + x, h = (Hh[z * NV + x] + Hh[z * NV + x + 1] + Hh[(z + 1) * NV + x] + Hh[(z + 1) * NV + x + 1]) * 0.25;
        const sd = lSeaD(x + 0.5, z + 0.5);
        let c: number[];
        if (h < 0.0 && W.deck[k] < 0) {
          const d = Math.min(1, -h / 2.6), lake = sd < -3;
          c = lake ? [96 - d * 40, 140 - d * 50, 150 - d * 30] : [104 - d * 66, 160 - d * 82, 184 - d * 62];
        } else if (W.deck[k] > 0) c = [122, 92, 60];
        else if (sd > -8.5 && h < 1.4) c = [216, 198, 150];
        else {
          const n = lNoise(x * 0.15, z * 0.15), e = Math.min(x, z, LN - x, LN - z), dm = Math.hypot((x - 92) * 0.9, z - 59), dr = Math.hypot(x - 163, z - 118);
          c = [100 + n * 22, 132 + n * 18, 70 + n * 8];
          if (z < 44) { const t = lSmooth(44, 20, z) * 0.5; c = [c[0] + (128 - c[0]) * t, c[1] + (140 - c[1]) * t, c[2] + (102 - c[2]) * t]; }
          const st = Math.max(lSmooth(11, 5, e), lSmooth(12, 5, dm), lSmooth(4.2, 6.5, h));
          c = [c[0] + (150 - c[0]) * st, c[1] + (145 - c[1]) * st, c[2] + (134 - c[2]) * st];
          const a = W.ash[z * NV + x];
          if (a > 0.3) { const t = Math.min(1, (a - 0.3) * 1.6); c = [c[0] + (82 - c[0]) * t, c[1] + (72 - c[1]) * t, c[2] + (62 - c[2]) * t]; }
          if (dr < 14) { const t = lSmooth(14, 8, dr) * 0.6; c = [c[0] + (150 - c[0]) * t, c[1] + (140 - c[1]) * t, c[2] + (116 - c[2]) * t]; }
          let cnt = 0;
          for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, zz = z + dz; if (xx >= 0 && zz >= 0 && xx < LN && zz < LN && W.fo[zz * LN + xx]) cnt++; }
          if (cnt > 1) { const t = Math.min(0.85, cnt / 7); const fc = a > 0.5 ? [52, 46, 40] : [52, 86, 48]; c = [c[0] + (fc[0] - c[0]) * t, c[1] + (fc[1] - c[1]) * t, c[2] + (fc[2] - c[2]) * t]; }
          if (lPathW(x + 0.5, z + 0.5) > 0.45) c = [196, 166, 114];
          const xl = Math.max(0, x - 1), xr = Math.min(LN, x + 1), zu = Math.max(0, z - 1), zd = Math.min(LN, z + 1);
          const sh = Math.max(0.72, Math.min(1.28, 1 + ((Hh[z * NV + xl] - Hh[z * NV + xr]) + (Hh[zu * NV + x] - Hh[zd * NV + x])) * 0.16));
          c = [c[0] * sh, c[1] * sh, c[2] * sh];
        }
        img[k * 4] = c[0]; img[k * 4 + 1] = c[1]; img[k * 4 + 2] = c[2]; img[k * 4 + 3] = 255;
      }
      mapRef.current = { img, bld: W.bld, piers: W.piers };
    }
    const white = lCol("#ffffff");
    const U: LUnit = {
      cube: lUpload(gl, lBuild((m) => m.box(0, 0, 0, 1, 1, 1, white))),
      cubeE: lUpload(gl, lBuild((m) => m.box(0, 0, 0, 1, 1, 1, white, 3))),
      sph: lUpload(gl, lBuild((m) => m.blob(0, 0, 0, 1, 1, 1, 8, 12, 0, 1, () => white))),
      limb: lUpload(gl, lBuild((m) => m.cyl(0, -1, 0, 0.4, 0.5, 1, 10, white))),
      torso: lUpload(gl, lBuild((m) => m.cyl(0, 0, 0, 0.44, 0.5, 1, 12, white))),
      cone: lUpload(gl, lBuild((m) => m.cyl(0, 0, 0, 1, 0, 1, 8, white))),
      coneE: lUpload(gl, lBuild((m) => m.cyl(0, 0, 0, 1, 0, 1, 8, white, 3))),
    };
    const chunks = W.chunks.filter((c) => c.mb.d.length).map((c) => ({ x: c.cx, z: c.cz, m: lUpload(gl, c.mb.d) }));
    W.chunks.forEach((c) => (c.mb.d = []));
    const treeM: LMesh[][] = [0, 1, 2].map((t) => [11, 23, 37].map((s) => lUpload(gl, lBuild((m) => (t === 0 ? lgBirch(m, s) : t === 1 ? lgSpruce(m, s) : lgOak(m, s))))));
    const rockM: LMesh[][] = [0, 1, 2, 3, 4, 5, 6].map((t) => [5, 9, 14].map((s) => lUpload(gl, lBuild((m) => lgRock(m, s + t * 31, 0.95, t)))));
    const stumpM = lUpload(gl, lBuild((m) => lgStump(m, lCol("#4a3a2a"))));
    const treeLo: LMesh[] = [lUpload(gl, lBuild((m) => lgLeafLo(m, false))), lUpload(gl, lBuild((m) => lgSpruceLo(m))), lUpload(gl, lBuild((m) => lgLeafLo(m, true)))];
    const nmC = new WeakMap<LM4, Float32Array>();
    for (const t of W.trees) nmC.set(t.M, lmNorm(t.M));
    const rubbleM = lUpload(gl, lBuild((m) => { lgRock(m, 77, 0.45, -1); m.set(lmT(null, 0.4, 0, 0.2, 0, 0, 0, 1, 1, 1)); lgRock(m, 78, 0.3, -1); }));
    const fireM = lUpload(gl, lBuild((m) => { for (let i = 0; i < 4; i++) { m.set(lmT(null, 0, 0.1, 0, 1.45, i * 0.8, 0, 1, 1, 1)); m.cyl(0, -0.35, 0, 0.07, 0.07, 0.7, 6, lCol("#4a3420")); } m.set(lmId()); m.box(0, 0.06, 0, 0.4, 0.05, 0.4, lCol("#ff6a1a"), 3); }));
    const waterB = lUpload(gl, W.water, 4);
    const skyB = lUpload(gl, [-1, -1, 0, 3, -1, 0, -1, 3, 0], 3);
    // shadow fb
    const SS = mobile ? 1024 : 2048;
    const shTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SS, SS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // ground occlusion: contact shade (r) around buildings/rocks/trunks and forest density (g)
    const AR = LN * 2, aoA = new Float32Array(AR * AR), foA = new Float32Array(AR * AR);
    for (let z = 0; z < LN; z++) for (let x = 0; x < LN; x++) {
      if (W.occ[z * LN + x] && W.deck[z * LN + x] < -50) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) aoA[(z * 2 + j) * AR + x * 2 + i] = 1;
      if (W.fo[z * LN + x]) foA[(z * 2) * AR + x * 2] += 1;
    }
    const stamp = (x: number, z: number, a: number, f: number) => { const i = Math.floor(x * 2), j = Math.floor(z * 2); if (i >= 0 && j >= 0 && i < AR && j < AR) { aoA[j * AR + i] = Math.max(aoA[j * AR + i], a); foA[j * AR + i] += f; } };
    for (const t of W.trees) stamp(t.x, t.z, 0.8, 1);
    for (const e of W.ents) if (e.kind === "tree") stamp(e.x, e.z, 0.8, 1); else if (e.kind === "rock") stamp(e.x, e.z, 0.9, 0);
    const blur = (a: Float32Array, r: number, n: number) => {
      const t = new Float32Array(AR * AR);
      for (let k = 0; k < n; k++) {
        for (let z = 0; z < AR; z++) { let s = 0; for (let x = -r; x < AR + r; x++) { if (x + r < AR) s += a[z * AR + x + r]; if (x - r - 1 >= 0) s -= a[z * AR + x - r - 1]; if (x >= 0 && x < AR) t[z * AR + x] = s / (2 * r + 1); } }
        for (let x = 0; x < AR; x++) { let s = 0; for (let z = -r; z < AR + r; z++) { if (z + r < AR) s += t[(z + r) * AR + x]; if (z - r - 1 >= 0) s -= t[(z - r - 1) * AR + x]; if (z >= 0 && z < AR) a[z * AR + x] = s / (2 * r + 1); } }
      }
    };
    blur(aoA, 1, 2); blur(foA, 5, 2);
    const aoPx = new Uint8Array(AR * AR * 4);
    for (let i = 0; i < AR * AR; i++) { aoPx[i * 4] = Math.min(255, aoA[i] * 300); aoPx[i * 4 + 1] = Math.min(255, foA[i] * 2600); aoPx[i * 4 + 3] = 255; }
    const aoTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, aoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, AR, AR, 0, gl.RGBA, gl.UNSIGNED_BYTE, aoPx);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const blA = new Float32Array(32);
    const shFb = gl.createFramebuffer();
    const shRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, shRb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SS, SS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shRb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    /* ----- state ----- */
    const freshXp = (): Record<LSkill, number> => ({ hugg: 0, gruva: 0, fiske: 0, mat: 0, smide: 0, strid: 0 });
    const g: LG = {
      w: W, inv: new Array(20).fill(null), bank: {}, coins: 25, xp: freshXp(), eq: { w: null, a: null }, q: [0, 0, 0], qk: 0, boss: 0,
      px: 96.5, pz: 103.5, rot: Math.PI, walk: 0, mov: 0, path: [], act: null, goal: null, hp: 10, regen: 0, atkCd: 0,
      anim: "", animT: 0, mons: [], parts: [], floats: [], msgs: [], region: "", regionAt: -9, banner: null,
      time: 0, fps: 60, playing: false, hurtAt: -9, repath: 0, dirty: false, saveT: 0,
      cam: { yaw: 0.35, pitch: 0.5, dist: mobile ? 12 : 11, tx: 96, ty: 1, tz: 100, eff: 12 },
    };
    gRef.current = g;
    W.spawns.forEach((s, i) => g.mons.push({ id: i, d: s.t, x: s.x, z: s.z, sx: s.x, sz: s.z, hp: L_MON[s.t].hp, rot: lHash(i, 3) * 6.28, walk: 0, mov: 0, st: 0, tx: s.x, tz: s.z, atk: 0, dead: 0, flash: 0, wait: lHash(i, 9) * 4, swing: 0 }));
    const lvl = (s: LSkill) => lLvl(g.xp[s]);
    const maxHp = () => 10 + (lvl("strid") - 1) * 2;
    const saveNow = () => {
      try {
        const d = { ver: 2, inv: g.inv, bank: g.bank, coins: g.coins, xp: g.xp, eq: g.eq, q: g.q, qk: g.qk, boss: g.boss, px: g.px, pz: g.pz, hp: g.hp };
        const s = JSON.stringify(d);
        window.localStorage.setItem(L_SAVE, JSON.stringify({ d: s, s: lSig(s + "|lykta|" + s.length) }));
        g.dirty = false;
      } catch { /* ignore */ }
    };
    const loadSave = () => {
      try {
        const raw = window.localStorage.getItem(L_SAVE);
        if (!raw) return false;
        const o = JSON.parse(raw) as { d: string; s: string };
        if (typeof o.d !== "string" || lSig(o.d + "|lykta|" + o.d.length) !== o.s) return false;
        const d = JSON.parse(o.d) as { ver?: number; inv: (string | null)[]; bank: Record<string, number>; coins: number; xp: Record<LSkill, number>; eq: { w: string | null; a: string | null }; q: number[]; qk: number; boss: number; px: number; pz: number; hp: number };
        const safeInt = (v: unknown, fallback = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : fallback;
        g.inv = new Array(20).fill(null).map((_, i) => (d.inv && typeof d.inv[i] === "string" && LIT[d.inv[i] as string] ? d.inv[i] : null));
        g.bank = {}; for (const k in d.bank || {}) { const amount = safeInt(d.bank[k]); if (LIT[k] && amount > 0) g.bank[k] = amount; }
        g.coins = safeInt(d.coins);
        for (const s of L_SKILLS) g.xp[s] = safeInt(d.xp && d.xp[s]);
        g.eq = { w: d.eq && d.eq.w && LIT[d.eq.w] ? d.eq.w : null, a: d.eq && d.eq.a && LIT[d.eq.a] ? d.eq.a : null };
        g.q = [0, 1, 2].map((i) => safeInt(d.q && d.q[i], 0, 2));
        g.qk = safeInt(d.qk, 0, 3); g.boss = d.boss === 1 ? 1 : 0;
        // saves from the first, smaller valley are shifted into the expanded world
        const sx = Number(d.px) + (d.ver === 2 ? 0 : L_OFF), sz = Number(d.pz) + (d.ver === 2 ? 0 : L_OFF);
        if (isFinite(sx) && isFinite(sz) && sx > 0 && sz > 0 && sx < LN && sz < LN && W.walk[Math.floor(sz) * LN + Math.floor(sx)]) { g.px = sx; g.pz = sz; }
        g.hp = Math.max(1, Math.min(maxHp(), Math.floor(d.hp || maxHp())));
        return true;
      } catch { return false; }
    };
    let saveExists = false;
    try { saveExists = !!window.localStorage.getItem(L_SAVE); } catch { saveExists = false; }
    setHasSave(saveExists);

    /* ----- helpers ----- */
    const msg = (t: string) => { g.msgs.push({ t, at: g.time }); if (g.msgs.length > 6) g.msgs.shift(); };
    const invCount = (id: string) => g.inv.filter((x) => x === id).length;
    const freeSlots = () => g.inv.filter((x) => !x).length;
    const addItem = (id: string) => { const i = g.inv.indexOf(null); if (i < 0) return false; g.inv[i] = id; g.dirty = true; return true; };
    const removeItems = (id: string, n: number) => { for (let i = 0; i < g.inv.length && n > 0; i++) if (g.inv[i] === id) { g.inv[i] = null; n--; } g.dirty = true; };
    const float = (text: string, cls: string, x: number, y: number, z: number, life = 1.2) => {
      const el = document.createElement("div");
      el.textContent = text;
      const st = el.style;
      st.position = "absolute"; st.left = "0"; st.top = "0"; st.pointerEvents = "none"; st.whiteSpace = "nowrap"; st.fontWeight = "800";
      st.fontFamily = "system-ui, -apple-system, sans-serif"; st.textShadow = "0 1px 3px rgba(0,0,0,0.8)";
      if (cls === "hit" || cls === "hurt" || cls === "miss") {
        st.background = cls === "miss" ? "rgba(70,110,170,0.92)" : cls === "hurt" ? "rgba(170,40,30,0.95)" : "rgba(190,60,40,0.95)";
        st.color = "#fff"; st.borderRadius = "12px"; st.padding = "1px 8px"; st.fontSize = "15px"; st.border = "1px solid rgba(255,255,255,0.35)";
      } else if (cls === "heal") { st.color = "#9be08a"; st.fontSize = "16px"; }
      else { st.color = cls; st.fontSize = "13px"; }
      ov.appendChild(el);
      g.floats.push({ el, x, y, z, t: 0, life });
    };
    const burst = (x: number, y: number, z: number, n: number, c: LV3, sp: number, e: boolean, grav: number, size: number, life: number) => {
      for (let i = 0; i < n && g.parts.length < 260; i++) {
        const a = Math.random() * 6.28, u = Math.random();
        g.parts.push({ x, y, z, vx: Math.cos(a) * sp * u, vy: sp * (0.4 + Math.random()), vz: Math.sin(a) * sp * u, life: life * (0.6 + Math.random() * 0.6), max: life, c: lJit(c, 0.7 + Math.random() * 0.5), s: size * (0.6 + Math.random() * 0.7), e, g: grav });
      }
    };
    const addXp = (s: LSkill, n: number) => {
      const before = lvl(s);
      g.xp[s] += n; g.dirty = true;
      float("+" + n + " " + L_SKN[s], L_SKC[s], g.px, hAt(g.px, g.pz) + 2.3, g.pz, 1.4);
      const after = lvl(s);
      if (after > before) {
        g.banner = { a: "Ny nivå!", b: L_SKN[s] + " " + after, at: g.time };
        msg("Grattis! Du nådde nivå " + after + " i " + L_SKN[s] + ".");
        const y = hAt(g.px, g.pz);
        burst(g.px, y + 1, g.pz, 60, lCol("#ffd27a", 2), 4, true, 3, 0.07, 1.6);
        if (s === "strid") g.hp = Math.min(maxHp(), g.hp + 2);
        saveNow();
      }
    };
    const near = (x: number, z: number, r: number) => Math.hypot(g.px - x, g.pz - z) <= r;
    const pathTo = (x: number, z: number, rad: number) => {
      let best = -1, bd = 1e9;
      const R = Math.ceil(rad + 1.5);
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
        const cx = Math.floor(x) + dx, cz = Math.floor(z) + dz;
        if (cx < 0 || cz < 0 || cx >= LN || cz >= LN || !W.walk[cz * LN + cx]) continue;
        const dt = Math.hypot(cx + 0.5 - x, cz + 0.5 - z);
        if (dt > rad + 0.8) continue;
        const sc = Math.hypot(cx + 0.5 - g.px, cz + 0.5 - g.pz) + dt * 0.5;
        if (sc < bd) { bd = sc; best = cz * LN + cx; }
      }
      if (best < 0) return false;
      const p = lAstar(W.walk, Math.floor(g.px), Math.floor(g.pz), best % LN, Math.floor(best / LN));
      if (!p) return false;
      g.path = p;
      return true;
    };
    const entTool = (e: LEnt) => (e.kind === "tree" ? "hugg" : e.kind === "rock" ? "gruva" : "fiske") as LSkill;
    const resDef = (e: LEnt) => (e.kind === "tree" ? L_TREES : e.kind === "rock" ? L_ROCKS : L_FISH)[e.sub];
    const questDialog = (role: string): LDlg => {
      if (role === "q0") {
        const s = g.q[0], n = invCount("bjorkved");
        if (s === 0) return { who: "Tyra, byäldste", text: "Välkommen till Lyktby, vandrare. Vintern närmar sig och vedboden är nästan tom. Kan du hugga fem björkved åt oss? Björkarna växer i skogsbrynet väster om byn.", opts: [{ label: "Jag hjälper till", act: "q0start" }, { label: "Inte nu", act: "close" }] };
        if (s === 1) return n >= 5 ? { who: "Tyra, byäldste", text: "Vilken fin ved! Nu blir det varmt i stugorna i vinter.", opts: [{ label: "Lämna fem björkved", act: "q0done" }] } : { who: "Tyra, byäldste", text: "Jag behöver fem björkved. Du har " + n + " i packningen. Tryck på en björk för att hugga.", opts: [{ label: "Jag fortsätter", act: "close" }] };
        return { who: "Tyra, byäldste", text: "Tack vare dig klarar vi vintern. Fiskaren Ebbe nere vid havet söder om byn behöver också en hjälpande hand.", opts: [{ label: "Hej då", act: "close" }] };
      }
      if (role === "q1") {
        const s = g.q[1], n = invCount("abborre");
        if (s === 0) return { who: "Ebbe, fiskare", text: "Mina gamla händer orkar inte stå vid eldstaden i kväll. Om du fiskar abborre här vid stranden och steker tre stycken åt mig, ska du få betalt. Eldstaden står mitt i byn, eller så gör du upp en egen eld av ved.", opts: [{ label: "Det ordnar jag", act: "q1start" }, { label: "Inte nu", act: "close" }] };
        if (s === 1) return n >= 3 ? { who: "Ebbe, fiskare", text: "Mmm, det doftar precis som när min mor lagade mat!", opts: [{ label: "Ge tre stekta abborrar", act: "q1done" }] } : { who: "Ebbe, fiskare", text: "Tre stekta abborrar, tack. Du har " + n + ". Abborrstimmen syns som små bubblor nära stranden.", opts: [{ label: "Jag fortsätter", act: "close" }] };
        return { who: "Ebbe, fiskare", text: "Ute vid bryggan nappar torsk, lax och havsöring. Gäddan går i Spegelsjön. Och längst västerut, vid Klippudden, finns svärdfisk och hälleflundra – men där krävs en riktig mästerfiskare.", opts: [{ label: "Hej då", act: "close" }] };
      }
      if (role === "q2") {
        const s = g.q[2];
        if (s === 0) return { who: "Runa, vakt", text: "Stråtrövare har slagit läger i Brända marken nordost om byn. Deras ledare Svartkappa är farlig. Besegra tre stråtrövare och Svartkappa själv, så blir vägarna säkra igen. Smid dig ett vapen och en brynja först.", opts: [{ label: "Jag tar uppdraget", act: "q2start" }, { label: "Jag är inte redo", act: "close" }] };
        if (s === 1) return g.qk >= 3 && g.boss ? { who: "Runa, vakt", text: "Svartkappa är besegrad? Hela dalen står i skuld till dig.", opts: [{ label: "Ta emot belöningen", act: "q2done" }] } : { who: "Runa, vakt", text: "Stråtrövare besegrade: " + g.qk + " av 3. Svartkappa: " + (g.boss ? "besegrad" : "lever fortfarande") + ". Ta med mat att äta när du strider.", opts: [{ label: "Jag fortsätter", act: "close" }] };
        return { who: "Runa, vakt", text: "Lyktdalens hjälte! Vägarna är säkra tack vare dig. Men långt österut i Ruinerna sägs Draugkungen vakna om nätterna. Gå inte dit förrän du är mycket stark.", opts: [{ label: "Hej då", act: "close" }] };
      }
      return { who: "Hilda, smed", text: "Malm smälter du i ugnen bredvid mig, och vid städet smider du svärd och brynjor av barrarna. Kopparmalm finns vid gruvans ingång norrut. Järn och kol ligger högre upp på berget. Silver, guld och stjärnmalm hittar du i Norra höjderna.", opts: [{ label: "Tack", act: "close" }] };
    };
    const interact = (e: LEnt) => {
      g.rot = Math.atan2(e.x - g.px, e.z - g.pz);
      if (e.kind === "tree" || e.kind === "rock" || e.kind === "fish") {
        const d = resDef(e), s = entTool(e);
        if (lvl(s) < d.lvl) { msg("Du behöver nivå " + d.lvl + " i " + L_SKN[s] + " för " + d.n.toLowerCase() + "."); return; }
        if (e.down > 0) { msg("Det finns inget kvar att hämta här just nu."); return; }
        if (!freeSlots()) { msg("Packningen är full. Lägg saker på banken eller sälj dem."); return; }
        g.act = { k: "res", ent: e, t: 0, ph: 0 };
      } else if (e.kind === "station") {
        if (e.sub === 0) { setPanel("smelt"); setSel(-1); }
        else if (e.sub === 1) { setPanel("smith"); setSel(-1); }
        else if (e.sub === 2) startCook(e);
        else { setPanel("bank"); setSel(-1); }
      } else if (e.kind === "fire") startCook(e);
      else if (e.kind === "npc") {
        const role = L_NPCS[e.sub].role;
        if (role === "shop") { setPanel("shop"); setSel(-1); msg("Siv: Välkommen! Titta gärna på mina varor."); }
        else { setDlg(questDialog(role)); setPanel("dialog"); }
      }
    };
    const startCook = (e: LEnt) => {
      if (!g.inv.some((x) => x && L_COOK[x])) { msg("Du har ingen rå fisk att tillaga."); return; }
      g.act = { k: "cook", ent: e, t: 0, ph: 0 };
    };
    const tapAt = (sx: number, sy: number) => {
      if (!g.playing) return;
      const r = cv.getBoundingClientRect();
      const nx = (sx / r.width) * 2 - 1, ny = 1 - (sy / r.height) * 2;
      const a = lmApply(lastInv, nx, ny, -1), b = lmApply(lastInv, nx, ny, 1);
      const o: LV3 = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], f: LV3 = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
      let dx = f[0] - o[0], dy = f[1] - o[1], dz = f[2] - o[2];
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const sphere = (cx: number, cy: number, cz: number, rr: number) => {
        const ox = o[0] - cx, oy = o[1] - cy, oz = o[2] - cz;
        const B = ox * dx + oy * dy + oz * dz, C = ox * ox + oy * oy + oz * oz - rr * rr, D = B * B - C;
        if (D < 0) return 1e9; const t = -B - Math.sqrt(D); return t > 0 ? t : 1e9;
      };
      let bt = 1e9, bm: LMon | null = null, be: LEnt | null = null;
      const mpTap = mpRef.current;
      let remoteHit: { name: string; level: number } | null = null;
      if (mpTap) for (const rp of mpTap.remotes.values()) {
        const t = sphere(rp.x, hAt(rp.x, rp.z) + 1.0, rp.z, 0.8);
        if (t < bt) { bt = t; remoteHit = rp; }
      }
      for (const m of g.mons) {
        if (m.dead > 0) continue;
        const md = L_MON[m.d], ms = md.sc || 1;
        const t = sphere(m.x, hAt(m.x, m.z) + (md.b < 0 ? 1.0 : 0.55 * ms), m.z, (md.boss ? 1.1 : 0.85) * Math.max(1, ms * 0.9));
        if (t < bt) { bt = t; bm = m; be = null; }
      }
      for (const e of W.ents) {
        let t: number;
        if (e.kind === "tree" && !(e.down > 0)) { const k = e.sc || L_TREES[e.sub].sc || 1; t = Math.min(sphere(e.x, e.y + 0.9, e.z, 1.35), sphere(e.x, e.y + 2.4 * k, e.z, 1.65 * k)); }
        else {
          const cy = e.kind === "fish" ? 0.1 : e.y + (e.kind === "tree" ? 0.4 : e.kind === "npc" ? 1.0 : e.h * 0.5);
          const rr = e.kind === "tree" ? 0.6 : e.kind === "fish" ? 1.3 : e.kind === "npc" ? 0.75 : e.r;
          t = sphere(e.x, cy, e.z, rr);
        }
        if (t < bt) { bt = t; be = e; bm = null; }
      }
      // decorative forest trees are choppable too: promote the tapped one to a real tree
      let bti = -1;
      for (let i = 0; i < W.trees.length; i++) {
        const tr = W.trees[i];
        if (Math.abs(tr.x - g.px) > 45 || Math.abs(tr.z - g.pz) > 45) continue;
        const y0 = tr.M[13], k = tr.M[5] || 1;
        const t = Math.min(sphere(tr.x, y0 + 0.9, tr.z, 1.35), sphere(tr.x, y0 + 2.4 * k, tr.z, 1.65 * k));
        if (t < bt) { bt = t; bti = i; be = null; bm = null; }
      }
      if (bti >= 0) {
        const tr = W.trees[bti], sub = tr.t === 1 ? 6 : tr.t === 2 ? 7 : 0;
        const ne: LEnt = { id: 30000 + bti * 3 + tr.v, kind: "tree", sub, x: tr.x, z: tr.z, y: tr.M[13] + 0.05, rot: lHash(tr.x * 13, tr.z * 17) * 6.28, r: 1.0, h: 4, down: 0, shake: 0, name: L_TREES[sub].n, life: 0, sc: tr.M[5] || 1 };
        while (W.ents.some((x) => x.id === ne.id)) ne.id += 3 * 7919;
        W.trees.splice(bti, 1); W.ents.push(ne); be = ne;
      }
      setPanel((p) => (p === "inv" || p === "skills" || p === "gear" || p === "quests" ? p : null));
      setSel(-1);
      if (remoteHit && !bm && !be && bti < 0) { msg("Du vinkade till " + remoteHit.name + " (Nivå " + remoteHit.level + ")! 👋"); return; }
      if (bm) {
        g.act = { k: "fight", mon: bm, t: 0, ph: 0 }; g.goal = null; bm.st = 2; g.repath = 0;
        burst(bm.x, hAt(bm.x, bm.z) + 0.05, bm.z, 8, lCol("#e05a4a", 2), 1.2, true, 0, 0.05, 0.5);
        return;
      }
      if (be) {
        g.act = null; g.goal = be;
        const rad = be.kind === "fish" ? 2.2 : be.kind === "npc" ? 1.4 : be.kind === "station" ? be.r + 0.9 : 1.2;
        if (near(be.x, be.z, rad + 0.6)) { g.path = []; g.goal = null; interact(be); }
        else if (!pathTo(be.x, be.z, rad)) { msg("Du kan inte ta dig dit."); g.goal = null; }
        return;
      }
      let t = 0.5, hit = -1;
      for (; t < 200; t += 0.35) { const x = o[0] + dx * t, y = o[1] + dy * t, z = o[2] + dz * t; if (y < Math.max(hAt(x, z), -0.05)) { hit = t; break; } }
      if (hit < 0) return;
      let lo = hit - 0.35, hi = hit;
      for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2, x = o[0] + dx * m, z = o[2] + dz * m; if (o[1] + dy * m < Math.max(hAt(x, z), -0.05)) hi = m; else lo = m; }
      const gx = o[0] + dx * hi, gz = o[2] + dz * hi;
      g.act = null; g.goal = null;
      if (pathTo(gx, gz, 0.6)) burst(gx, hAt(gx, gz) + 0.05, gz, 10, lCol("#ffe7a0", 2), 1.0, true, 0, 0.045, 0.45);
    };

    /* ----- api for UI ----- */
    const api = apiRef.current;
    api.start = (n?: number | string) => {
      if (n === "new") { try { window.localStorage.removeItem(L_SAVE); } catch { /* ignore */ } }
      else loadSave();
      g.playing = true; g.cam.yaw = 0.35; g.cam.pitch = 0.8; g.cam.dist = mobile ? 16 : 14; g.cam.eff = g.cam.dist;
      g.cam.tx = g.px; g.cam.tz = g.pz;
      if (n === "new" || !saveExists) msg("Välkommen till Lyktdalen! Prata med Tyra vid brunnen. Tryck på marken för att gå.");
      else msg("Välkommen tillbaka till Lyktdalen.");
      saveNow();
    };
    api.use = (i?: number | string) => {
      const k = Number(i), id = g.inv[k]; if (!id) return; const d = LIT[id];
      if (d.heal) {
        if (g.hp >= maxHp()) { msg("Du är redan frisk."); return; }
        g.inv[k] = null; const h = Math.min(d.heal, maxHp() - g.hp); g.hp += h; g.atkCd = Math.max(g.atkCd, 1.0);
        float("+" + h, "heal", g.px, hAt(g.px, g.pz) + 2.0, g.pz); msg("Du äter " + d.n.toLowerCase() + "."); g.dirty = true;
      } else if (d.slot) {
        if (lvl("strid") < (d.req || 1)) { msg("Du behöver nivå " + d.req + " i Strid för att använda " + d.n.toLowerCase() + "."); return; }
        const old = d.slot === "w" ? g.eq.w : g.eq.a;
        if (d.slot === "w") g.eq.w = id; else g.eq.a = id;
        g.inv[k] = old; msg("Du tar på dig " + d.n.toLowerCase() + "."); g.dirty = true;
      } else if (L_FIREXP[id]) {
        const fx = g.px, fz = g.pz;
        if (W.ents.some((e) => (e.kind === "fire" || e.kind === "station") && Math.hypot(e.x - fx, e.z - fz) < 1.5)) { msg("Det finns redan en eld här."); return; }
        if (lAshAt(fx, fz) < 0.99 && hAt(fx, fz) < 0.1) { msg("Du kan inte elda här."); return; }
        g.inv[k] = null;
        const e: LEnt = { id: 9000 + Math.floor(g.time * 10), kind: "fire", sub: 0, x: fx + Math.sin(g.rot) * 0.9, z: fz + Math.cos(g.rot) * 0.9, y: 0, rot: 0, r: 0.6, h: 0.5, down: 0, shake: 0, name: "Lägereld", life: 90 };
        e.y = hAt(e.x, e.z); W.ents.push(e);
        addXp("hugg", L_FIREXP[id]); msg("Du gör upp en eld. Tryck på elden för att tillaga fisk.");
        burst(e.x, e.y + 0.2, e.z, 20, lCol("#ffb050", 2), 2, true, -1, 0.05, 1);
      } else if (L_COOK[id]) {
        const f = W.ents.filter((e) => e.kind === "fire" || (e.kind === "station" && e.sub === 2)).sort((a, b) => Math.hypot(a.x - g.px, a.z - g.pz) - Math.hypot(b.x - g.px, b.z - g.pz))[0];
        if (f) { setPanel(null); g.goal = f; g.act = null; if (near(f.x, f.z, 2.2)) { g.goal = null; interact(f); } else pathTo(f.x, f.z, 1.3); }
      } else msg(d.n + " är värd " + d.v + " mynt hos handlaren.");
    };
    api.goto = (a?: number | string) => {
      const [x, z] = String(a).split(",").map(Number);
      if (!isFinite(x) || !isFinite(z)) return;
      let bx = -1, bz = -1, bd = 1e9;
      for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
        const cx = Math.floor(x) + dx, cz = Math.floor(z) + dz;
        if (cx < 0 || cz < 0 || cx >= LN || cz >= LN || !W.walk[cz * LN + cx]) continue;
        const d = Math.hypot(cx + 0.5 - x, cz + 0.5 - z); if (d < bd) { bd = d; bx = cx + 0.5; bz = cz + 0.5; }
      }
      g.act = null; g.goal = null;
      if (bx < 0 || !pathTo(bx, bz, 0.6)) { msg("Dit kan du inte gå härifrån."); return; }
      msg("Du beger dig mot " + lRegionOf(bx, bz) + ".");
      burst(bx, hAt(bx, bz) + 0.05, bz, 10, lCol("#ffe7a0", 2), 1.0, true, 0, 0.045, 0.45);
    };
    api.drop = (i?: number | string) => { const k = Number(i); const id = g.inv[k]; if (!id) return; g.inv[k] = null; msg("Du släpper " + LIT[id].n.toLowerCase() + "."); g.dirty = true; };
    api.unequip = (s?: number | string) => {
      const slot = s === "w" ? "w" : "a"; const id = g.eq[slot]; if (!id) return;
      if (!addItem(id)) { msg("Packningen är full."); return; }
      g.eq[slot] = null; g.dirty = true;
    };
    const bankCanStore = (id: string) => !!g.bank[id] || Object.keys(g.bank).length < 200;
    api.deposit = (i?: number | string) => { const k = Number(i); const id = g.inv[k]; if (!id) return; if (!bankCanStore(id)) { msg("Banken är full. Ta bort en föremålstyp innan du sätter in fler."); return; } g.inv[k] = null; g.bank[id] = (g.bank[id] || 0) + 1; g.dirty = true; };
    api.depositAll = () => { let stored = 0, skipped = 0; g.inv.forEach((id, k) => { if (!id) return; if (!bankCanStore(id)) { skipped++; return; } g.bank[id] = (g.bank[id] || 0) + 1; g.inv[k] = null; stored++; }); if (skipped) msg("Banken är full. " + skipped + " föremål blev kvar i packningen."); else if (stored) msg("Du satte in " + stored + " föremål i banken."); g.dirty = true; };
    api.depositItem = (a?: number | string) => { const [id, ns] = String(a).split("|"); let n = Number(ns) || 1, stored = 0; if (!bankCanStore(id)) { msg("Banken är full. Föremålet blev kvar i packningen."); return; } g.inv.forEach((x, k) => { if (x === id && n > 0) { g.inv[k] = null; g.bank[id] = (g.bank[id] || 0) + 1; n--; stored++; } }); if (stored) g.dirty = true; };
    api.withdrawN = (a?: number | string) => { const [id, ns] = String(a).split("|"); let n = Math.min(Number(ns) || 1, g.bank[id] || 0), got = 0; while (n > 0 && addItem(id)) { g.bank[id]--; n--; got++; } if (!g.bank[id]) delete g.bank[id]; if (n > 0 && !got) msg("Packningen är full."); else if (n > 0) msg("Packningen blev full."); g.dirty = true; };
    api.withdraw = (id?: number | string) => { const s = String(id); if (!g.bank[s]) return; if (!addItem(s)) { msg("Packningen är full."); return; } g.bank[s]--; if (!g.bank[s]) delete g.bank[s]; };
    api.buy = (id?: number | string) => {
      const it = L_SHOP.find((x) => x.id === id); if (!it) return;
      if (g.coins < it.p) { msg("Du har inte råd. Det kostar " + it.p + " mynt."); return; }
      if (!addItem(it.id)) { msg("Packningen är full."); return; }
      g.coins -= it.p; msg("Du köper " + LIT[it.id].n.toLowerCase() + " för " + it.p + " mynt.");
    };
    api.sell = (i?: number | string) => { const k = Number(i); const id = g.inv[k]; if (!id) return; g.inv[k] = null; g.coins += LIT[id].v; g.dirty = true; msg("Du säljer " + LIT[id].n.toLowerCase() + " för " + LIT[id].v + " mynt."); };
    api.craft = (r?: number | string) => {
      const s = String(r), smith = s[0] === "s", rec = (smith ? L_SMITH : L_SMELT)[Number(s.slice(1))];
      if (!rec) return;
      if (lvl("smide") < rec.lvl) { msg("Du behöver nivå " + rec.lvl + " i Smide."); return; }
      for (const k in rec.need) if (invCount(k) < rec.need[k]) { msg("Du saknar material för " + LIT[rec.out].n.toLowerCase() + "."); return; }
      const st = W.ents.find((e) => e.kind === "station" && e.sub === (smith ? 1 : 0));
      g.act = { k: smith ? "smith" : "smelt", rec: Number(s.slice(1)), ent: st, t: 0, ph: 0 }; setPanel(null);
    };
    api.dlg = (a?: number | string) => {
      const s = String(a);
      if (s === "q0start") { g.q[0] = 1; msg("Nytt uppdrag: Ved inför vintern"); }
      else if (s === "q0done" && g.q[0] === 1 && invCount("bjorkved") >= 5) { removeItems("bjorkved", 5); g.q[0] = 2; g.coins += 60; addXp("hugg", 150); g.banner = { a: "Uppdrag klart!", b: "Ved inför vintern", at: g.time }; msg("Uppdrag klart! Du får 60 mynt."); }
      else if (s === "q1start") { g.q[1] = 1; msg("Nytt uppdrag: Fiskarens kvällsmat"); }
      else if (s === "q1done" && g.q[1] === 1 && invCount("abborre") >= 3) { removeItems("abborre", 3); g.q[1] = 2; g.coins += 80; addXp("mat", 150); addXp("fiske", 150); g.banner = { a: "Uppdrag klart!", b: "Fiskarens kvällsmat", at: g.time }; msg("Uppdrag klart! Du får 80 mynt."); }
      else if (s === "q2start") { g.q[2] = 1; msg("Nytt uppdrag: Stråtrövarna i Brända marken"); }
      else if (s === "q2done" && g.q[2] === 1 && g.qk >= 3 && g.boss) { g.q[2] = 2; g.coins += 500; addXp("strid", 1500); g.banner = { a: "Lyktdalens hjälte!", b: "Stråtrövarna är besegrade", at: g.time }; msg("Uppdrag klart! Du får 500 mynt."); }
      g.dirty = true; saveNow();
      setDlg(null); setPanel(null);
    };

    /* ----- input ----- */
    const ptrs = new Map<number, { x: number; y: number; sx: number; sy: number }>();
    let dragged = false, pinch0 = 0, dist0 = 0;
    const onDown = (e: globalThis.PointerEvent) => {
      cv.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
      if (ptrs.size === 1) dragged = false;
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = g.cam.dist; dragged = true; }
    };
    const onMove = (e: globalThis.PointerEvent) => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) g.cam.dist = Math.max(6, Math.min(26, dist0 * pinch0 / d)); return; }
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 9) dragged = true;
      if (dragged) { g.cam.yaw -= dx * 0.007; g.cam.pitch = Math.max(0.25, Math.min(1.25, g.cam.pitch + dy * 0.004)); }
    };
    const onUp = (e: globalThis.PointerEvent) => {
      const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
      if (p && !dragged && ptrs.size === 0) { const r = cv.getBoundingClientRect(); tapAt(e.clientX - r.left, e.clientY - r.top); }
      if (ptrs.size === 0) { pinch0 = 0; dragged = false; }
    };
    // A cancelled touch is not a tap; it can happen during app switching or interrupted gestures.
    const onCancel = (e: globalThis.PointerEvent) => {
      ptrs.delete(e.pointerId);
      if (ptrs.size === 0) { pinch0 = 0; dragged = false; }
      else if (ptrs.size === 1) { pinch0 = 0; dragged = true; }
    };
    const onWheel = (e: WheelEvent) => { e.preventDefault(); g.cam.dist = Math.max(6, Math.min(26, g.cam.dist * Math.exp(e.deltaY * 0.001))); };
    cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointermove", onMove); cv.addEventListener("pointerup", onUp); cv.addEventListener("pointercancel", onCancel);
    cv.addEventListener("wheel", onWheel, { passive: false });

    /* ----- labels ----- */
    const bankLbl = W.ents.filter((e) => e.kind === "station" && e.sub === 3).map((e) => {
      const el = document.createElement("div");
      el.textContent = "Bank";
      const st = el.style;
      st.position = "absolute"; st.left = "0"; st.top = "0"; st.pointerEvents = "none"; st.whiteSpace = "nowrap"; st.display = "none";
      st.fontFamily = "system-ui, -apple-system, sans-serif"; st.fontSize = "12px"; st.fontWeight = "800"; st.color = "#2a1e0e";
      st.background = "linear-gradient(180deg,#f2d488,#c9973e)"; st.border = "1px solid rgba(255,240,190,0.8)"; st.borderRadius = "8px"; st.padding = "1px 7px"; st.boxShadow = "0 2px 6px rgba(0,0,0,0.5)";
      ov.appendChild(el);
      return { e, el };
    });
    const labels = L_NPCS.map((n) => {
      const el = document.createElement("div");
      const st = el.style;
      st.position = "absolute"; st.left = "0"; st.top = "0"; st.pointerEvents = "none"; st.whiteSpace = "nowrap"; st.textAlign = "center";
      st.fontFamily = "system-ui, -apple-system, sans-serif"; st.fontSize = "12px"; st.fontWeight = "600"; st.color = "#f3ecdc"; st.textShadow = "0 1px 3px rgba(0,0,0,0.9)";
      ov.appendChild(el);
      return el;
    });

    // multiplayer overlay: name tags + speech bubbles per player
    type MpOv = { tag: HTMLDivElement; bub: HTMLDivElement };
    const mpOv = new Map<string, MpOv>();
    const mkMpOv = (): MpOv => {
      const tag = document.createElement("div"), bub = document.createElement("div");
      tag.setAttribute("data-mp-tag", "1"); tag.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;display:none;font-family:system-ui,-apple-system,sans-serif;font-size:12px;font-weight:700;color:#fff;background:rgba(12,14,16,0.72);border:1px solid rgba(255,255,255,0.18);border-radius:10px;padding:1px 8px;box-shadow:0 2px 6px rgba(0,0,0,0.45)";
      bub.setAttribute("data-mp-bubble", "1"); bub.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;display:none;max-width:190px;font-family:system-ui,-apple-system,sans-serif;font-size:13px;font-weight:600;color:#1e1a14;background:rgba(255,252,244,0.96);border:1px solid rgba(0,0,0,0.18);border-radius:12px;padding:4px 9px;box-shadow:0 3px 10px rgba(0,0,0,0.35);text-align:center;line-height:1.3;overflow-wrap:anywhere";
      ov.appendChild(tag); ov.appendChild(bub);
      return { tag, bub };
    };
    const mpLocalOv = mkMpOv();

    /* ----- update ----- */
    let lastInv = lmId(), lastVP = lmId();
    const update = (dt: number) => {
      g.time += dt;
      const mpU = mpRef.current;
      if (mpU) {
        const tool = g.eq.w ? "sword" : "";
        mpU.update(dt, g.playing ? { x: g.px, z: g.pz, rotY: g.rot, moving: g.mov > 0.15, action: g.anim, animT: g.animT, weapon: tool, level: lvl("strid") } : null);
      }
      // fires
      for (let i = W.ents.length - 1; i >= 0; i--) {
        const e = W.ents[i];
        if (e.down > 0) e.down = Math.max(0, e.down - dt);
        if (e.shake > 0) e.shake = Math.max(0, e.shake - dt);
        if (e.kind === "fire") { e.life -= dt; if (e.life <= 0) { W.ents.splice(i, 1); if (g.act && g.act.ent === e) g.act = null; continue; } if (Math.random() < dt * 8) burst(e.x, e.y + 0.3, e.z, 1, lCol("#ffa040", 2.5), 0.6, true, -1.5, 0.035, 0.8); }
        if (e.kind === "station" && e.sub === 2 && Math.random() < dt * 6) burst(e.x, e.y + 0.25, e.z, 1, lCol("#ffa040", 2.5), 0.5, true, -1.5, 0.035, 0.8);
        if (e.kind === "station" && e.sub === 0 && Math.random() < dt * 3) burst(e.x, e.y + 3.2, e.z - 0.5, 1, lCol("#5a5a5a"), 0.3, false, -0.6, 0.12, 2.5);
        if (e.kind === "fish" && Math.random() < dt * 2.5) burst(e.x + (Math.random() - 0.5) * 1.2, 0.03, e.z + (Math.random() - 0.5) * 1.2, 2, lCol("#d8e4ea", 1.2), 0.4, false, 3, 0.04, 0.5);
      }
      if (!g.playing) return;
      const mh = maxHp();
      // movement
      if (g.path.length) {
        const [tx, tz] = g.path[0]; const dx = tx - g.px, dz = tz - g.pz, d = Math.hypot(dx, dz), sp = 3.7 * dt;
        if (d <= sp) { g.px = tx; g.pz = tz; g.path.shift(); } else { g.px += (dx / d) * sp; g.pz += (dz / d) * sp; }
        if (d > 0.01) { const want = Math.atan2(dx, dz); let df = want - g.rot; while (df > Math.PI) df -= 6.283; while (df < -Math.PI) df += 6.283; g.rot += df * Math.min(1, dt * 12); }
        g.mov = Math.min(1, g.mov + dt * 6); g.walk += dt * 8.5;
        if (g.act && g.act.k !== "fight") g.act = null;
      } else g.mov = Math.max(0, g.mov - dt * 6);
      if (!g.path.length && g.goal) { const e = g.goal; g.goal = null; interact(e); }
      // region
      const rg = lRegionOf(g.px, g.pz);
      if (rg !== g.region) { g.region = rg; g.regionAt = g.time; }
      // actions
      g.anim = ""; const A = g.act;
      if (A) {
        if (A.k === "fight" && A.mon) {
          const m = A.mon;
          if (m.dead > 0) g.act = null;
          else {
            const d = Math.hypot(m.x - g.px, m.z - g.pz), reach = Math.max(L_MON[m.d].boss || (L_MON[m.d].sc || 1) > 1.2 ? 1.9 : 1.6, 1.2 + 0.45 * (L_MON[m.d].sc || 1));
            if (d > reach) { g.repath -= dt; if (g.repath <= 0 || !g.path.length) { g.repath = 0.45; pathTo(m.x, m.z, 1.1); } }
            else {
              g.path = [];
              g.rot = Math.atan2(m.x - g.px, m.z - g.pz);
              if (g.atkCd <= 0) {
                g.atkCd = 1.8; g.animT = 0;
                const md = L_MON[m.d], wb = g.eq.w ? LIT[g.eq.w].bonus || 0 : 0, sl = lvl("strid");
                const acc = Math.max(0.2, Math.min(0.95, 0.6 + (sl + wb - md.def) * 0.03));
                const my = hAt(m.x, m.z) + (md.b < 0 ? 2.0 : 1.3 * (md.sc || 1));
                if (Math.random() < acc) {
                  const dmg = Math.min(m.hp, 1 + Math.floor(Math.random() * (2 + Math.floor(sl * 0.5) + wb)));
                  m.hp -= dmg; m.flash = 0.25; float(String(dmg), "hit", m.x, my, m.z);
                  burst(m.x, my - 0.6, m.z, 6, lCol("#7a1a14"), 1.5, false, 6, 0.04, 0.6);
                  addXp("strid", dmg * 4);
                  if (m.hp <= 0) {
                    m.dead = 0.001; m.st = 0; g.act = null;
                    const coins = md.c0 + Math.floor(Math.random() * (md.c1 - md.c0 + 1));
                    g.coins += coins; msg("Du besegrade " + (md.boss ? md.n : md.n.toLowerCase()) + " och fick " + coins + " mynt.");
                    const loot = lRollLoot(md), got: string[] = []; let sold = 0;
                    for (const it of loot) {
                      if (addItem(it)) got.push(LIT[it].n); else { const v = Math.max(1, Math.floor(LIT[it].v / 2)); g.coins += v; sold += v; }
                      if (LIT[it].rare) { g.banner = { a: "SÄLLSYNT DROP!", b: "Du fick " + LIT[it].n + "!", at: g.time }; msg("SÄLLSYNT DROP! Du fick " + LIT[it].n + "!"); float("★ " + LIT[it].n, "#ffd76a", m.x, my + 1.0, m.z, 3); }
                    }
                    if (got.length) msg("Byte: " + got.join(", ") + ".");
                    if (sold) msg("Packningen är full – resten såldes för " + sold + " mynt.");
                    float("+" + coins + " mynt · " + loot.length + (loot.length === 1 ? " byte" : " byten"), "#ffd76a", m.x, my + 0.5, m.z, 2);
                    if (md.boss) { msg(md.n + " är besegrad! Återvänder om ca " + Math.round(md.resp / 60) + " min."); if (!g.banner || g.time - g.banner.at > 0.5) g.banner = { a: md.n + " besegrad!", b: "+" + coins + " mynt och " + loot.length + " byten", at: g.time }; }
                    if (g.q[2] === 1 && m.d === 3 && g.qk < 3) { g.qk++; msg("Stråtrövare besegrade: " + g.qk + " av 3."); }
                    if (g.q[2] === 1 && m.d === 4) { g.boss = 1; msg("Svartkappa är besegrad! Gå tillbaka till Runa."); }
                    g.dirty = true;
                  }
                } else float("0", "miss", m.x, my, m.z);
              }
            }
            if (g.atkCd > 1.0) { g.anim = "slash"; g.animT = (1.8 - g.atkCd) / 0.8; }
          }
        } else if (A.k === "res" && A.ent) {
          const e = A.ent, d = resDef(e), s = entTool(e);
          if (e.down > 0) { g.act = null; }
          else if (!freeSlots()) { g.act = null; msg("Packningen är full."); }
          else {
            g.rot = Math.atan2(e.x - g.px, e.z - g.pz);
            A.t += dt; const ph = (A.t % d.t) / d.t;
            g.anim = e.kind === "tree" ? "chop" : e.kind === "rock" ? "mine" : "fish"; g.animT = ph;
            if (e.kind !== "fish" && A.ph < 0.62 && ph >= 0.62) {
              e.shake = 0.25;
              if (e.kind === "tree") burst(e.x - Math.sin(g.rot) * 0.4, e.y + 1.0, e.z - Math.cos(g.rot) * 0.4, 6, lCol("#c8a878"), 2, false, 7, 0.05, 0.7);
              else burst(e.x - Math.sin(g.rot) * 0.6, e.y + 0.6, e.z - Math.cos(g.rot) * 0.6, 8, lCol("#ffd890", 3), 3, true, 6, 0.03, 0.4);
            }
            if (A.ph > ph) {
              const ch = Math.max(0.35, Math.min(0.92, 0.4 + (lvl(s) - d.lvl) * 0.04));
              if (Math.random() < ch) {
                addItem(d.item); addXp(s, d.xp);
                if (e.kind === "fish") burst(e.x, 0.1, e.z, 14, lCol("#e0ecf0", 1.4), 2.2, false, 7, 0.05, 0.7);
                msg("Du fick " + LIT[d.item].n.toLowerCase() + ".");
                if (Math.random() < d.dep) { e.down = d.resp * (0.8 + Math.random() * 0.5); g.act = null; if (e.kind === "tree") burst(e.x, e.y + 3, e.z, 24, lCol("#7a8a3a"), 2.5, false, 4, 0.08, 1.2); }
              }
            }
            A.ph = ph;
          }
        } else if (A.k === "cook" && A.ent) {
          const e = A.ent; g.rot = Math.atan2(e.x - g.px, e.z - g.pz);
          if (!W.ents.includes(e)) g.act = null;
          else {
            const k = g.inv.findIndex((x) => !!x && !!L_COOK[x]);
            if (k < 0) { g.act = null; msg("All fisk är tillagad."); }
            else {
              g.anim = "talk"; A.t += dt;
              if (A.t >= 1.4) {
                A.t = 0; const raw = g.inv[k] as string, c = L_COOK[raw];
                if (lvl("mat") < c.lvl) { g.act = null; msg("Du behöver nivå " + c.lvl + " i Matlagning för " + LIT[raw].n.toLowerCase() + "."); }
                else {
                  const burn = Math.max(0, 0.45 - (lvl("mat") - c.lvl) * 0.06);
                  if (Math.random() < burn) { g.inv[k] = "brand"; msg("Hoppsan, fisken blev bränd."); }
                  else { g.inv[k] = c.out; addXp("mat", c.xp); msg("Du tillagar " + LIT[c.out].n.toLowerCase() + "."); }
                  burst(e.x, e.y + 0.4, e.z, 8, lCol("#ffb060", 2.5), 1.5, true, -1, 0.04, 0.6);
                  g.dirty = true;
                }
              }
            }
          }
        } else if ((A.k === "smelt" || A.k === "smith") && A.rec !== undefined) {
          const smith = A.k === "smith", rec = (smith ? L_SMITH : L_SMELT)[A.rec];
          const st = A.ent;
          if (st && !near(st.x, st.z, 2.6)) { g.goal = st; pathTo(st.x, st.z, st.r + 0.9); g.act = { ...A }; }
          else {
            if (st) g.rot = Math.atan2(st.x - g.px, st.z - g.pz);
            let ok = lvl("smide") >= rec.lvl;
            for (const k in rec.need) if (invCount(k) < rec.need[k]) ok = false;
            if (!ok) { g.act = null; msg(smith ? "Du har inte fler barrar för detta." : "Du har ingen mer malm att smälta."); }
            else {
              g.anim = smith ? "hammer" : "talk"; A.t += dt; g.animT = (A.t % 0.6) / 0.6;
              if (smith && st && A.ph < 0.5 && g.animT >= 0.5) burst(st.x, st.y + 0.8, st.z, 6, lCol("#ffcf70", 3), 2.5, true, 6, 0.025, 0.4);
              A.ph = g.animT;
              if (A.t >= (smith ? 2.4 : 1.6)) {
                A.t = 0;
                for (const k in rec.need) removeItems(k, rec.need[k]);
                addItem(rec.out); addXp("smide", rec.xp); msg("Du " + (smith ? "smider" : "smälter fram") + " " + LIT[rec.out].n.toLowerCase() + ".");
                if (!smith && st) burst(st.x, st.y + 0.8, st.z + 0.6, 12, lCol("#ff8a3a", 3), 1.5, true, -1, 0.04, 0.7);
              }
            }
          }
        }
      }
      if (g.atkCd > 0) g.atkCd -= dt;
      // monsters
      const sl = lvl("strid");
      for (const m of g.mons) {
        const md = L_MON[m.d];
        if (m.flash > 0) m.flash -= dt;
        if ((m.chg || 0) > 0 && m.st === 2) m.flash = 0.12 + 0.08 * Math.sin(g.time * 18);
        if (m.swing > 0) m.swing = Math.max(0, m.swing - dt * 2.5);
        if (m.dead > 0) { m.dead += dt; if (m.dead > md.resp) { m.dead = 0; m.hp = md.hp; m.x = m.sx; m.z = m.sz; m.st = 0; } continue; }
        const dp = Math.hypot(g.px - m.x, g.pz - m.z);
        if (m.st !== 2 && md.aggro && dp < 5 && sl < md.lvl + 8 && g.hp > 0) { m.st = 2; if (!g.act && !g.path.length) { g.act = { k: "fight", mon: m, t: 0, ph: 0 }; } }
        let tx = m.x, tz = m.z, spd = 0;
        if (m.st === 2) {
          if (Math.hypot(m.x - m.sx, m.z - m.sz) > 16) { m.st = 1; m.tx = m.sx; m.tz = m.sz; m.hp = md.hp; }
          else if (dp > Math.max(md.boss || (md.sc || 1) > 1.2 ? 1.7 : 1.4, 1.0 + 0.4 * (md.sc || 1)) && !((m.chg || 0) > 0)) { tx = g.px; tz = g.pz; spd = md.speed; }
          else {
            m.rot = Math.atan2(g.px - m.x, g.pz - m.z);
            m.atk -= dt;
            if (md.boss && !((m.chg || 0) > 0) && m.atk <= 0 && (m.nA = (m.nA || 0) + 1) % 4 === 0) {
              m.chg = 1.6; m.atk = 1.6;
              msg((md.spec || md.n + " laddar en kraftattack!") + " Spring undan!");
              g.banner = { a: "Varning!", b: md.spec || md.n + " laddar en kraftattack!", at: g.time };
              float("!!", "#ffb02a", m.x, hAt(m.x, m.z) + 2.4 * (md.sc || 1), m.z, 1.6);
            } else if (m.atk <= 0) {
              const heavy = (m.chg || 0) > 0; m.chg = 0;
              const dodge = heavy && dp > 3.0;
              m.atk = 2.4; m.swing = 1;
              const ad = g.eq.a ? LIT[g.eq.a].bonus || 0 : 0;
              const acc = dodge ? 0 : heavy ? 0.92 : Math.max(0.12, Math.min(0.9, 0.55 + (md.lvl - sl - ad * 1.5) * 0.03));
              const py = hAt(g.px, g.pz) + 2.0;
              if (heavy) burst(m.x, hAt(m.x, m.z) + 1.0, m.z, 14, lCol(md.b === 7 || md.b === 5 ? "#ff8a2a" : "#d8e8f0"), 3, true, 4, 0.06, 0.8);
              if (dodge) msg("Du undvek attacken!");
              if (Math.random() < acc) {
                const dmg = Math.min(g.hp, heavy ? Math.ceil(md.hit * (1.3 + Math.random() * 0.5)) : 1 + Math.floor(Math.random() * md.hit));
                g.hp -= dmg; g.hurtAt = g.time; float(String(dmg), "hurt", g.px, py, g.pz);
                if (!g.act && !g.path.length) g.act = { k: "fight", mon: m, t: 0, ph: 0 };
                if (g.hp <= 0) {
                  const lost = Math.floor(g.coins * 0.1);
                  g.coins -= lost; g.hp = mh; g.px = 96.5; g.pz = 103.5; g.path = []; g.act = null; g.goal = null;
                  msg("Du svimmade och vaknade upp i Lyktby." + (lost ? " Du tappade " + lost + " mynt." : ""));
                  for (const mm of g.mons) if (mm.st === 2) mm.st = 1;
                  g.dirty = true;
                }
              } else float("0", "miss", g.px, py, g.pz);
            }
          }
          if (g.act?.mon !== m && dp > 9) m.st = 1;
        } else if (m.st === 1) {
          tx = m.sx; tz = m.sz; spd = md.speed * 0.7;
          if (Math.hypot(m.x - m.sx, m.z - m.sz) < 0.6) m.st = 0;
          m.hp = Math.min(md.hp, m.hp + dt * 2);
        } else {
          m.wait -= dt;
          if (m.wait <= 0) { m.wait = 3 + Math.random() * 5; const a = Math.random() * 6.28, r = Math.random() * 4; m.tx = m.sx + Math.cos(a) * r; m.tz = m.sz + Math.sin(a) * r; }
          tx = m.tx; tz = m.tz; spd = md.speed * 0.35;
        }
        const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
        if (spd > 0 && d > 0.15) {
          const st = Math.min(d, spd * dt), nx = m.x + (dx / d) * st, nz = m.z + (dz / d) * st;
          const ok = (x: number, z: number) => W.walk[Math.floor(z) * LN + Math.floor(x)] === 1;
          if (ok(nx, nz)) { m.x = nx; m.z = nz; } else if (ok(nx, m.z)) m.x = nx; else if (ok(m.x, nz)) m.z = nz; else if (m.st === 0) m.wait = 0;
          let df = Math.atan2(dx, dz) - m.rot; while (df > Math.PI) df -= 6.283; while (df < -Math.PI) df += 6.283; m.rot += df * Math.min(1, dt * 8);
          m.mov = Math.min(1, m.mov + dt * 5); m.walk += dt * spd * 3.2;
        } else m.mov = Math.max(0, m.mov - dt * 5);
      }
      // regen
      g.regen += dt; if (g.regen > 6) { g.regen = 0; if (g.hp < mh) g.hp++; }
      if (g.hp > mh) g.hp = mh;
      g.saveT += dt; if (g.saveT > 8) { g.saveT = 0; if (g.dirty) saveNow(); }
    };

    /* ----- render ----- */
    let scale = 1, cw = 0, chh = 0;
    const sun: LV3 = (() => { const v = [-0.62, 0.5, 0.42], l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l] as LV3; })();
    const sunCol: LV3 = [3.4, 2.75, 2.05], skyA: LV3 = [0.25, 0.31, 0.42], gndA: LV3 = [0.13, 0.11, 0.085];
    let bound: WebGLBuffer | null = null;
    const bindMesh = (m: LMesh, depth: boolean) => {
      if (bound === m.b) return; bound = m.b;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.b);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
      if (!depth) { gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 24); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36); }
    };
    let flash = 0;
    const idM = lmId(), idN = lmNorm(idM);
    const drawMain: LDraw = (m, M, tint) => {
      bindMesh(m, false);
      gl.uniformMatrix4fv(PM.u("uM"), false, M); gl.uniformMatrix3fv(PM.u("uNM"), false, M === idM ? idN : nmC.get(M) || lmNorm(M));
      gl.uniform3fv(PM.u("uTint"), tint); gl.uniform1f(PM.u("uFlash"), flash);
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    };
    const drawDepth: LDraw = (m, M) => { bindMesh(m, true); gl.uniformMatrix4fv(PD.u("uM"), false, M); gl.drawArrays(gl.TRIANGLES, 0, m.n); };
    const ONE: LV3 = [1, 1, 1];
    let frP: number[][] = [];
    const setFrustum = (m: LM4) => {
      const r = (i: number) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
      const r0 = r(0), r1 = r(1), r2 = r(2), r3 = r(3);
      frP = [[1, r0], [-1, r0], [1, r1], [-1, r1], [1, r2], [-1, r2]].map(([sg, rr]) => {
        const q = rr as number[], s2 = sg as number;
        const p = [r3[0] + s2 * q[0], r3[1] + s2 * q[1], r3[2] + s2 * q[2], r3[3] + s2 * q[3]];
        const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l, p[3] / l];
      });
    };
    let cull = false;
    const vis = (x: number, y: number, z: number, r: number) => { if (!cull) return true; for (const p of frP) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return false; return true; };
    const glow = lCol("#ffd27a", 1.3);
    const scene = (D: LDraw, tx: number, tz: number, rad: number, shadow: boolean) => {
      flash = 0; cull = !shadow;
      for (const c of chunks) if (Math.hypot(c.x - tx, c.z - tz) < rad + 12 && vis(c.x, 3, c.z, 19)) D(c.m, idM, ONE);
      const lod = mobile ? 24 : 32;
      for (const t of W.trees) {
        const d = Math.hypot(t.x - tx, t.z - tz);
        if (d > rad || !vis(t.x, t.M[13] + 4, t.z, 5.5)) continue;
        D(d < lod ? treeM[t.t][t.v] : treeLo[t.t], t.M, ONE);
      }
      for (const e of W.ents) {
        if (Math.hypot(e.x - tx, e.z - tz) > rad || !vis(e.x, e.y + 2, e.z, 4.5)) continue;
        const sh = e.shake > 0 ? Math.sin(g.time * 60) * e.shake * 0.12 : 0;
        if (e.kind === "tree") {
          const td = L_TREES[e.sub], ts = e.down > 0 ? 1 : e.sc || td.sc || 1;
          const M = lmT(null, e.x, e.y - 0.05, e.z, sh * 0.3, e.rot, sh * 0.3, ts, ts, ts);
          D(e.down > 0 ? stumpM : treeM[td.m || 0][e.id % 3], M, e.down > 0 ? ONE : td.tc || ONE);
          if (e.sub === 5 && e.down <= 0 && !shadow) for (let i = 0; i < 5; i++) { const a = i * 1.26 + e.id, bob = Math.sin(g.time * 1.7 + i * 2 + e.id) * 0.12; D(U.cubeE, lmT(null, e.x + Math.cos(a) * 1.3, e.y + 2.6 + (i % 3) * 0.7 + bob, e.z + Math.sin(a) * 1.3, g.time + i, i, 0, 0.13, 0.13, 0.13), glow); }
        } else if (e.kind === "rock") {
          const M = lmT(null, e.x, e.y - 0.1, e.z, 0, e.rot, 0, 1, 1, 1);
          D(e.down > 0 ? rubbleM : rockM[e.sub][e.id % 3], M, ONE);
        } else if (e.kind === "fire") {
          D(fireM, lmT(null, e.x, e.y, e.z, 0, 0, 0, 1, 1, 1), ONE);
          if (!shadow) for (let i = 0; i < 3; i++) { const fl = 0.8 + Math.sin(g.time * (9 + i * 3) + i) * 0.2; D(U.coneE, lmT(null, e.x + (i - 1) * 0.1, e.y + 0.08, e.z + ((i % 2) - 0.5) * 0.12, 0, i, 0, 0.16 * fl, 0.55 * fl, 0.16 * fl), i === 1 ? lCol("#ffd070", 1.4) : lCol("#ff7a20", 1.2)); }
        } else if (e.kind === "station" && e.sub === 2 && !shadow) {
          for (let i = 0; i < 3; i++) { const fl = 0.8 + Math.sin(g.time * (8 + i * 3) + i) * 0.2; D(U.coneE, lmT(null, e.x + (i - 1) * 0.13, e.y + 0.1, e.z, 0, i, 0, 0.18 * fl, 0.6 * fl, 0.18 * fl), i === 1 ? lCol("#ffd070", 1.4) : lCol("#ff7a20", 1.2)); }
        }
      }
      // npcs
      for (const e of W.ents) {
        if (e.kind !== "npc" || Math.hypot(e.x - tx, e.z - tz) > rad || !vis(e.x, e.y + 1, e.z, 2)) continue;
        const n = L_NPCS[e.sub];
        const face = Math.hypot(g.px - e.x, g.pz - e.z) < 5 ? Math.atan2(g.px - e.x, g.pz - e.z) : e.rot;
        lHuman(D, U, lmT(null, e.x, e.y, e.z, 0, face, 0, 1, 1, 1), n.look, { walk: 0, mov: 0, act: n.role === "smith" ? "hammer" : "", t: (g.time * 0.8) % 1, tool: n.role === "smith" ? "hammer" : "", toolC: L_STEEL, armor: n.role === "q2" ? lCol("#7a7c80") : null, time: g.time + e.id });
      }
      if (Math.hypot(L_BANKHUS[0] - tx, L_BANKHUS[1] - tz) < rad && vis(L_BANKHUS[0], hAt(L_BANKHUS[0], L_BANKHUS[1] - 2) + 1, L_BANKHUS[1] - 2, 2)) {
        const bx = L_BANKHUS[0], bz = L_BANKHUS[1] - 1.9, near2 = Math.hypot(g.px - bx, g.pz - bz) < 6;
        lHuman(D, U, lmT(null, bx, hAt(bx, bz + 1.2), bz, 0, near2 ? Math.atan2(g.px - bx, g.pz - bz) : 0, 0, 1, 1, 1), L_BANKIR, { walk: 0, mov: 0, act: near2 ? "talk" : "", t: 0, tool: "", toolC: L_STEEL, armor: null, time: g.time + 7 });
      }
      // monsters
      for (const m of g.mons) {
        if (Math.hypot(m.x - tx, m.z - tz) > rad || !vis(m.x, hAt(m.x, m.z) + 1, m.z, 2.5)) continue;
        const md = L_MON[m.d];
        let R = lmT(null, m.x, hAt(m.x, m.z), m.z, 0, m.rot, 0, 1, 1, 1);
        if (m.dead > 0) { const k = Math.min(1, m.dead * 2); if (m.dead > md.resp - 0.01 || m.dead > 2.5) continue; R = lmT(R, 0, -Math.max(0, m.dead - 1.2) * 0.8, 0, 0, 0, k * 1.5, 1, 1, 1); }
        flash = m.flash > 0 ? m.flash * 3 : 0;
        if (md.sc && md.sc !== 1) R = lmT(R, 0, 0, 0, 0, 0, 0, md.sc, md.sc, md.sc);
        if (md.b >= 0) lBeast(D, U, R, md.b, m.walk, m.mov, g.time, m.swing, md.tc);
        else { const lk = L_MLOOK[md.hl || 0]; lHuman(D, U, R, lk.look, { walk: m.walk, mov: m.mov, act: m.swing > 0 ? "slash" : "", t: 1 - m.swing, tool: "sword", toolC: lk.tool, armor: lk.armor, time: g.time + m.id }); }
        flash = 0;
      }
      // player
      if (g.playing) {
        const tool = g.anim === "chop" ? "axe" : g.anim === "mine" ? "pick" : g.anim === "fish" ? "rod" : g.anim === "hammer" ? "hammer" : g.eq.w ? "sword" : "";
        lHuman(D, U, lmT(null, g.px, hAt(g.px, g.pz), g.pz, 0, g.rot, 0, 1, 1, 1), L_LOOK_PLAYER, { walk: g.walk, mov: g.mov, act: g.anim, t: g.animT, tool, toolC: g.eq.w ? lCol(LIT[g.eq.w].c) : L_STEEL, armor: g.eq.a ? lCol(LIT[g.eq.a].c) : null, time: g.time });
      }
      // remote players (multiplayer)
      const mpR = mpRef.current;
      if (mpR && g.playing) for (const rp of mpR.remotes.values()) {
        if (!rp.placed || Math.hypot(rp.x - tx, rp.z - tz) > rad || !vis(rp.x, hAt(rp.x, rp.z) + 1, rp.z, 2.5)) continue;
        const look: LLook = { ...L_LOOK_PLAYER, shirt: lCol(rp.color), cape: lJit(lCol(rp.color), 0.72), sash: lJit(lCol(rp.color), 0.5) };
        const tool = rp.action === "chop" ? "axe" : rp.action === "mine" ? "pick" : rp.action === "fish" ? "rod" : rp.action === "hammer" ? "hammer" : rp.weapon ? "sword" : "";
        lHuman(D, U, lmT(null, rp.x, hAt(rp.x, rp.z), rp.z, 0, rp.rotY, 0, 1, 1, 1), look, { walk: rp.walk, mov: rp.mov, act: rp.action, t: rp.animT, tool, toolC: L_STEEL, armor: null, time: g.time });
      }
      if (!shadow) for (const p of g.parts) { const k = p.life / p.max, s = p.s * (p.e ? Math.min(1, k * 2) : 1); D(p.e ? U.cubeE : U.cube, lmT(null, p.x, p.y, p.z, p.life * 3, p.life * 2, 0, s, s, s), p.c); }
    };
    const proj = (x: number, y: number, z: number) => {
      const c = lmApply(lastVP, x, y, z);
      if (c[3] <= 0.1) return null;
      return [(c[0] / c[3] * 0.5 + 0.5) * cw, (1 - (c[1] / c[3] * 0.5 + 0.5)) * chh] as [number, number];
    };
    const render = (rdt: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
      const w = wrap.clientWidth, h = wrap.clientHeight;
      if (w !== cw || h !== chh || Math.abs(cv.width - Math.round(w * dpr)) > 1) { cw = w; chh = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const c = g.cam;
      if (!g.playing) { c.yaw = 0.6 + g.time * 0.04; c.pitch = 0.5; c.dist = 30; c.eff = 30; c.tx = 97; c.tz = 101; c.ty = 1.5; }
      else { const k = 1 - Math.exp(-rdt * 7); c.tx += (g.px - c.tx) * k; c.tz += (g.pz - c.tz) * k; c.ty += (hAt(g.px, g.pz) + 1.2 - c.ty) * k; }
      const asp = cv.width / cv.height;
      const fovy = asp < 1 ? Math.min(1.15, 2 * Math.atan(Math.tan(0.36) / asp)) : 0.8;
      const ex = Math.sin(c.yaw) * Math.cos(c.pitch), ey = Math.sin(c.pitch), ez = Math.cos(c.yaw) * Math.cos(c.pitch);
      // On narrow portrait screens the horizontal field of view is small, so pull the camera back to frame the village.
      const aspectBoost = asp < 1 ? Math.min(1.6, Math.max(1, 0.8 / asp)) : 1;
      let want = c.dist * aspectBoost;
      c.eff += (want - c.eff) * Math.min(1, rdt * 6);
      const eye: LV3 = [c.tx + ex * c.eff, c.ty + ey * c.eff, c.tz + ez * c.eff];
      eye[1] = Math.max(eye[1], hAt(eye[0], eye[2]) + 1.2);
      const V = lmLook(eye, [c.tx, c.ty, c.tz]), P = lmPersp(fovy, asp, 0.3, 170), VP = lmMul(P, V);
      lastVP = VP; lastInv = lmInv(VP); setFrustum(VP);
      const S = 24, lc: LV3 = [c.tx - Math.sin(c.yaw) * 6, c.ty, c.tz - Math.cos(c.yaw) * 6];
      const LV = lmLook([lc[0] + sun[0] * 60, lc[1] + sun[1] * 60, lc[2] + sun[2] * 60], lc);
      const LVP = lmMul(lmOrtho(-S, S, -S, S, 1, 130), LV);
      // shadow pass
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.disable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.viewport(0, 0, SS, SS);
      gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(PD.p); gl.uniformMatrix4fv(PD.u("uLVP"), false, LVP);
      gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
      bound = null;
      scene(drawDepth, lc[0], lc[2], 34, true);
      // main pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
      gl.clearColor(0.6, 0.64, 0.68, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const common = (pp: ReturnType<typeof lProg>) => {
        gl.uniform3fv(pp.u("uSun"), sun); gl.uniform3fv(pp.u("uSunCol"), sunCol); gl.uniform3fv(pp.u("uCam"), eye);
        gl.uniform1f(pp.u("uTime"), g.time); gl.uniform1i(pp.u("uSh"), 0); gl.uniform1f(pp.u("uShTex"), SS);
      };
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shTex);
      // sky
      gl.depthMask(false); gl.useProgram(PS.p); common(PS); gl.uniformMatrix4fv(PS.u("uInv"), false, lastInv);
      gl.bindBuffer(gl.ARRAY_BUFFER, skyB.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
      bound = null;
      gl.useProgram(PM.p); common(PM);
      gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.enableVertexAttribArray(3);
      gl.uniformMatrix4fv(PM.u("uVP"), false, VP); gl.uniformMatrix4fv(PM.u("uLVP"), false, LVP);
      gl.uniform3fv(PM.u("uSky"), skyA); gl.uniform3fv(PM.u("uGnd"), gndA); gl.uniform1f(PM.u("uEmis"), 3.0); gl.uniform1f(PM.u("uSway"), 1.0);
      gl.uniform3fv(PM.u("uPl"), g.playing ? [g.px, hAt(g.px, g.pz) + 1.0, g.pz] : eye);
      {
        blA.fill(0); let bn = 0;
        const addB = (x: number, z: number, r: number, k: number) => { if (bn < 8) { blA.set([x, z, r, k], bn * 4); bn++; } };
        if (g.playing) addB(g.px, g.pz, 0.75, 0.55);
        for (const e of W.ents) if (e.kind === "npc" && Math.hypot(e.x - c.tx, e.z - c.tz) < 26) addB(e.x, e.z, 0.75, 0.5);
        for (const m of g.mons) if (!(m.dead > 0) && Math.hypot(m.x - c.tx, m.z - c.tz) < 22) addB(m.x, m.z, 0.9 * (L_MON[m.d].sc || 1), 0.5);
        if (mpRef.current && g.playing) for (const rp of mpRef.current.remotes.values()) if (rp.placed && Math.hypot(rp.x - c.tx, rp.z - c.tz) < 26) addB(rp.x, rp.z, 0.75, 0.55);
        gl.uniform4fv(PM.u("uBl"), blA);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, aoTex); gl.uniform1i(PM.u("uAO"), 1); gl.activeTexture(gl.TEXTURE0);
      }
      scene(drawMain, c.tx, c.tz, mobile ? 64 : 76, false);
      // water
      gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
      gl.useProgram(PW.p); common(PW);
      gl.uniformMatrix4fv(PW.u("uVP"), false, VP); gl.uniformMatrix4fv(PW.u("uLVP"), false, LVP);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, waterB.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
      gl.drawArrays(gl.TRIANGLES, 0, waterB.n);
      gl.disable(gl.BLEND); gl.depthMask(true); bound = null;
      // overlays
      for (let i = g.floats.length - 1; i >= 0; i--) {
        const f = g.floats[i]; const p = proj(f.x, f.y + f.t * 0.9, f.z);
        if (f.t > f.life || !p) { f.el.remove(); g.floats.splice(i, 1); continue; }
        f.el.style.transform = "translate(" + (p[0] - f.el.offsetWidth / 2) + "px," + (p[1] - 10) + "px)";
        f.el.style.opacity = String(Math.min(1, (f.life - f.t) * 3));
      }
      for (const { e, el } of bankLbl) {
        const p = g.playing && Math.hypot(e.x - c.tx, e.z - c.tz) < 26 ? proj(e.x, e.y + (Math.hypot(e.x - L_BANKHUS[0], e.z - L_BANKHUS[1]) < 3 ? 4.2 : 2.5), e.z + (Math.hypot(e.x - L_BANKHUS[0], e.z - L_BANKHUS[1]) < 3 ? 3.9 : 0)) : null;
        if (!p) { el.style.display = "none"; continue; }
        el.style.display = "block";
        el.style.transform = "translate(" + (p[0] - el.offsetWidth / 2) + "px," + (p[1] - el.offsetHeight) + "px)";
      }
      {
        const mpO = mpRef.current;
        const nowP = performance.now();
        const place = (o2: MpOv, x: number, z: number, tagText: string | null, bub: { text: string; until: number } | undefined) => {
          const base = proj(x, hAt(x, z) + 2.2, z);
          const onScreen = !!base && base[0] > -60 && base[0] < cw + 60 && base[1] > -40 && base[1] < chh + 40;
          if (!g.playing || !base || !onScreen) { o2.tag.style.display = "none"; o2.bub.style.display = "none"; return; }
          let top = base[1];
          if (tagText !== null) {
            if (o2.tag.textContent !== tagText) o2.tag.textContent = tagText;
            o2.tag.style.display = "block";
            o2.tag.style.transform = "translate(" + (base[0] - o2.tag.offsetWidth / 2) + "px," + (base[1] - o2.tag.offsetHeight) + "px)";
            top = base[1] - o2.tag.offsetHeight - 3;
          } else o2.tag.style.display = "none";
          if (bub && nowP < bub.until) {
            if (o2.bub.textContent !== bub.text) o2.bub.textContent = bub.text;
            o2.bub.style.display = "block";
            o2.bub.style.opacity = String(Math.min(1, (bub.until - nowP) / 600));
            o2.bub.style.transform = "translate(" + (Math.max(4, Math.min(cw - o2.bub.offsetWidth - 4, base[0] - o2.bub.offsetWidth / 2))) + "px," + (top - o2.bub.offsetHeight - 2) + "px)";
          } else o2.bub.style.display = "none";
        };
        if (mpO) {
          const seen = new Set<string>();
          for (const rp of mpO.remotes.values()) {
            if (!rp.placed) continue;
            seen.add(rp.id);
            let o2 = mpOv.get(rp.id);
            if (!o2) { o2 = mkMpOv(); mpOv.set(rp.id, o2); }
            place(o2, rp.x, rp.z, rp.name + " · Nv " + rp.level, mpO.bubbles.get(rp.id));
          }
          for (const [k, o2] of mpOv) if (!seen.has(k)) { o2.tag.remove(); o2.bub.remove(); mpOv.delete(k); }
          place(mpLocalOv, g.px, g.pz, null, mpO.bubbles.get(mpO.id));
        } else {
          mpLocalOv.tag.style.display = "none"; mpLocalOv.bub.style.display = "none";
          for (const [k, o2] of mpOv) { o2.tag.remove(); o2.bub.remove(); mpOv.delete(k); }
        }
      }
      L_NPCS.forEach((n, i) => {
        const el = labels[i], e = W.ents.find((x) => x.kind === "npc" && x.sub === i);
        if (!e || !g.playing || Math.hypot(e.x - c.tx, e.z - c.tz) > 20) { el.style.display = "none"; return; }
        const p = proj(e.x, e.y + 2.15, e.z); if (!p) { el.style.display = "none"; return; }
        const qi = n.role === "q0" ? 0 : n.role === "q1" ? 1 : n.role === "q2" ? 2 : -1;
        let mark = "";
        if (qi >= 0) { const s = g.q[qi]; const can = qi === 0 ? invCount("bjorkved") >= 5 : qi === 1 ? invCount("abborre") >= 3 : g.qk >= 3 && !!g.boss; mark = s === 0 ? "!" : s === 1 && can ? "?" : ""; }
        el.style.display = "block";
        el.replaceChildren();
        if (mark) {
          const mk = document.createElement("div");
          mk.textContent = mark;
          mk.style.cssText = "color:#f2c94c;font-size:22px;font-weight:900;line-height:20px;font-family:Georgia,serif";
          el.appendChild(mk);
        }
        const nm = document.createElement("div");
        nm.textContent = n.n.split(",")[0];
        el.appendChild(nm);
        el.style.transform = "translate(" + (p[0] - el.offsetWidth / 2) + "px," + (p[1] - el.offsetHeight) + "px)";
      });
    };
    let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsT = 0, uiT = 0;
    const frame = (now: number) => {
      if (!alive) return;
      const rdt = (now - last) / 1000, dt = Math.min(0.1, rdt); last = now;
      update(dt);
      for (let i = g.parts.length - 1; i >= 0; i--) { const p = g.parts[i]; p.life -= dt; if (p.life <= 0) { g.parts.splice(i, 1); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.g > 0 && p.y < hAt(p.x, p.z) && p.y > -0.5) { p.y = Math.max(p.y, hAt(p.x, p.z)); p.vx *= 0.5; p.vz *= 0.5; p.vy = 0; } }
      for (const f of g.floats) f.t += dt;
      render(dt);
      fpsAcc += rdt; fpsN++; fpsT += rdt;
      if (fpsT > 2) { g.fps = fpsN / fpsAcc; if (g.fps < 28 && scale > 0.55) scale = Math.max(0.55, scale * 0.85); else if (g.fps > 55 && scale < 1) scale = Math.min(1, scale * 1.1); fpsAcc = 0; fpsN = 0; fpsT = 0; }
      uiT += dt; if (uiT > 0.2) { uiT = 0; setTick((t) => t + 1); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    setReady(true);
    const onHide = () => { if (document.visibilityState === "hidden" && g.playing) saveNow(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      alive = false; cancelAnimationFrame(raf);
      if (g.playing) saveNow();
      document.removeEventListener("visibilitychange", onHide);
      cv.removeEventListener("pointerdown", onDown); cv.removeEventListener("pointermove", onMove); cv.removeEventListener("pointerup", onUp); cv.removeEventListener("pointercancel", onCancel); cv.removeEventListener("wheel", onWheel);
      labels.forEach((l) => l.remove()); g.floats.forEach((f) => f.el.remove());
      mpLocalOv.tag.remove(); mpLocalOv.bub.remove(); for (const o2 of mpOv.values()) { o2.tag.remove(); o2.bub.remove(); }
      const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
    };
  }, []);


  useEffect(() => {
    if (!mapOpen) return;
    const cv = mapCv.current, md = mapRef.current;
    if (!cv || !md) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), size = Math.round(cv.clientWidth * dpr);
    if (!size) return;
    cv.width = size; cv.height = size;
    const ctx = cv.getContext("2d"), off = document.createElement("canvas");
    off.width = LN; off.height = LN;
    const octx = off.getContext("2d");
    if (!ctx || !octx) return;
    const im = octx.createImageData(LN, LN); im.data.set(md.img); octx.putImageData(im, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(off, 0, 0, size, size);
    const k = size / LN;
    ctx.lineCap = "round";
    for (const [x0, z0, x1, z1] of md.piers) { ctx.strokeStyle = "#3a2a1a"; ctx.lineWidth = 2.2 * k; ctx.beginPath(); ctx.moveTo(x0 * k, z0 * k); ctx.lineTo(x1 * k, z1 * k); ctx.stroke(); ctx.strokeStyle = "#9a7a52"; ctx.lineWidth = 1.4 * k; ctx.stroke(); }
    for (const [x, z, w, d, rot, col] of md.bld) {
      ctx.save(); ctx.translate(x * k, z * k); ctx.rotate(-rot);
      ctx.fillStyle = col; ctx.fillRect((-w / 2) * k, (-d / 2) * k, w * k, d * k);
      ctx.strokeStyle = "rgba(25,18,12,0.85)"; ctx.lineWidth = Math.max(1, 0.3 * k); ctx.strokeRect((-w / 2) * k, (-d / 2) * k, w * k, d * k);
      ctx.restore();
    }
    const gr = ctx.createRadialGradient(size / 2, size / 2, size * 0.35, size / 2, size / 2, size * 0.75);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, size, size);
  }, [mapOpen, wrapRef.current ? Math.floor(Math.min(wrapRef.current.clientWidth - 28, wrapRef.current.clientHeight - 250, 720)) : 0]);

  const g = gRef.current, api = apiRef.current;
  const lv = (s: LSkill) => (g ? lLvl(g.xp[s]) : 1);
  const now = g ? g.time : 0;
  const ink = "#efe7d6", sub = "rgba(239,231,214,0.68)", gold = "#d9b26a";
  const glass: CSSProperties = { background: "#141618", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: 16, color: ink, boxShadow: "0 6px 24px rgba(0,0,0,0.35)" };
  const pill: CSSProperties = { ...glass, borderRadius: 14, padding: "6px 10px", display: "flex", alignItems: "center", gap: 7, pointerEvents: "auto", fontWeight: 700, fontSize: 14 };
  const btn: CSSProperties = { border: "1px solid rgba(255,255,255,0.14)", borderRadius: 12, background: "rgba(255,255,255,0.08)", color: ink, fontWeight: 700, fontSize: 14, padding: "8px 12px", cursor: "pointer", fontFamily: "inherit" };
  const btnGold: CSSProperties = { ...btn, background: "linear-gradient(180deg,#e2c07a,#b98d45)", color: "#2a1e0e", border: "1px solid rgba(255,230,170,0.6)" };
  const mh = 10 + (lv("strid") - 1) * 2;
  const hp = g ? g.hp : 10;
  const mon = g && g.act && g.act.k === "fight" && g.act.mon && g.act.mon.dead === 0 ? g.act.mon : null;
  const bossDead = g && !mon ? g.mons.find((m) => L_MON[m.d].boss && m.dead > 0 && Math.hypot(m.x - g.px, m.z - g.pz) < 24) || null : null;
  const actText = (() => {
    if (!g || !g.act) return "";
    const a = g.act;
    if (a.k === "res" && a.ent) return a.ent.kind === "tree" ? "Hugger " + a.ent.name.toLowerCase() + "…" : a.ent.kind === "rock" ? "Bryter malm…" : "Fiskar…";
    if (a.k === "cook") return "Tillagar fisk…";
    if (a.k === "smelt") return "Smälter malm…";
    if (a.k === "smith") return "Smider…";
    return "";
  })();
  const itemDesc = (id: string) => {
    const d = LIT[id];
    if (d.heal) return "Ät för att få tillbaka " + d.heal + " hälsa.";
    if (d.slot) return (d.slot === "w" ? "Vapen: +" + d.bonus + " i anfall." : "Brynja: +" + d.bonus + " i försvar.") + " Kräver nivå " + d.req + " i Strid.";
    if (L_FIREXP[id]) return "Kan användas för att göra upp en eld.";
    if (L_COOK[id]) return "Tillagas vid en eld eller eldstaden.";
    return "Värd " + d.v + " mynt hos handlaren.";
  };
  const slotBox = (id: string | null, k: number, onTap: () => void, active = false, badge?: string) => (
    <div key={k} onClick={onTap} style={{ aspectRatio: "1 / 1", borderRadius: 12, background: active ? "rgba(217,178,106,0.28)" : "rgba(255,255,255,0.06)", border: active ? "1px solid " + gold : "1px solid rgba(255,255,255,0.07)", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", cursor: id ? "pointer" : "default" }}>
      {id ? <LIco k={LIT[id].ic} c={LIT[id].c} s={34} /> : null}
      {badge ? <div style={{ position: "absolute", right: 4, bottom: 2, fontSize: 11, fontWeight: 800, color: ink }}>{badge}</div> : null}
    </div>
  );
  const grid = (children: ReactNode) => <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>{children}</div>;
  const recipeRows = (smith: boolean) => (smith ? L_SMITH : L_SMELT).map((r, i) => {
    const have = Object.keys(r.need).map((k) => (g ? g.inv.filter((x) => x === k).length : 0) + "/" + r.need[k] + " " + LIT[k].n.toLowerCase()).join(", ");
    const ok = lv("smide") >= r.lvl && Object.keys(r.need).every((k) => (g ? g.inv.filter((x) => x === k).length : 0) >= r.need[k]);
    return (
      <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 4px", borderBottom: "1px solid rgba(255,255,255,0.06)", opacity: lv("smide") >= r.lvl ? 1 : 0.5 }}>
        <LIco k={LIT[r.out].ic} c={LIT[r.out].c} s={30} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700 }}>{LIT[r.out].n}</div>
          <div style={{ fontSize: 12, color: sub }}>{have} · Smide {r.lvl}</div>
        </div>
        <button style={ok ? btnGold : btn} onClick={() => api.craft && api.craft((smith ? "s" : "m") + i)}>{smith ? "Smid" : "Smält"}</button>
      </div>
    );
  });
  const panelBody = (() => {
    if (!g || !panel) return null;
    if (panel === "inv") {
      const id = sel >= 0 ? g.inv[sel] : null;
      return (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}><b>Packning</b><span style={{ color: sub, fontSize: 13 }}>{g.inv.filter(Boolean).length}/20</span></div>
          {grid(g.inv.map((it, i) => slotBox(it, i, () => setSel(it ? i : -1), sel === i)))}
          {id ? (
            <div style={{ marginTop: 10, padding: 10, borderRadius: 12, background: "rgba(255,255,255,0.05)" }}>
              <div style={{ fontWeight: 800 }}>{LIT[id].n}</div>
              <div style={{ fontSize: 13, color: sub, margin: "3px 0 8px" }}>{itemDesc(id)}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {LIT[id].heal ? <button style={btnGold} onClick={() => { api.use && api.use(sel); setSel(-1); }}>Ät</button> : null}
                {LIT[id].slot ? <button style={btnGold} onClick={() => { api.use && api.use(sel); setSel(-1); }}>Ta på</button> : null}
                {L_FIREXP[id] ? <button style={btnGold} onClick={() => { api.use && api.use(sel); setSel(-1); }}>Gör upp eld</button> : null}
                {L_COOK[id] ? <button style={btnGold} onClick={() => { api.use && api.use(sel); setSel(-1); }}>Tillaga</button> : null}
                <button style={btn} onClick={() => { api.drop && api.drop(sel); setSel(-1); }}>Släpp</button>
              </div>
            </div>
          ) : null}
        </div>
      );
    }
    if (panel === "skills") {
      const total = L_SKILLS.reduce((a, k) => a + lv(k), 0), totXp = L_SKILLS.reduce((a, k) => a + g.xp[k], 0);
      const fmt = (n: number) => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
      const cur = skSel;
      const detail = (() => {
        if (!cur) return <div style={{ fontSize: 12.5, color: sub, textAlign: "center", padding: "8px 0 2px" }}>Tryck på en färdighet för att se XP och vad du låser upp.</div>;
        const l = lv(cur), x = g.xp[cur], a = lXpFor(l), b = lXpFor(Math.min(99, l + 1)), max = l >= 99;
        const pct = max ? 100 : Math.max(0, Math.min(100, ((x - a) / Math.max(1, b - a)) * 100));
        const next = lUnlocks(cur).filter((u) => u[0] > l).slice(0, 2);
        return (
          <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 14, background: "rgba(255,255,255,0.05)", border: "1px solid " + L_SKC[cur] + "55" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <LIco k={cur} s={28} />
              <div style={{ flex: 1 }}><div style={{ fontWeight: 800, fontSize: 15 }}>{L_SKN[cur]}</div><div style={{ fontSize: 12, color: sub }}>Nivå {l} av 99</div></div>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 24, fontWeight: 700, color: L_SKC[cur] }}>{l}<span style={{ fontSize: 14, color: sub }}>/99</span></div>
            </div>
            <div style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,0.1)", margin: "8px 0 6px", overflow: "hidden" }}><div style={{ width: pct + "%", height: "100%", background: L_SKC[cur] }} /></div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 10px", fontSize: 12.5 }}>
              <span style={{ color: sub }}>Erfarenhet</span><span style={{ textAlign: "right", fontWeight: 700 }}>{fmt(x)} XP</span>
              <span style={{ color: sub }}>{max ? "Status" : "Nästa nivå vid"}</span><span style={{ textAlign: "right", fontWeight: 700 }}>{max ? "Max nivå!" : fmt(b) + " XP"}</span>
              {max ? null : <><span style={{ color: sub }}>Kvar till nivå {l + 1}</span><span style={{ textAlign: "right", fontWeight: 700, color: gold }}>{fmt(b - x)} XP</span></>}
            </div>
            <div style={{ fontSize: 12.5, marginTop: 7, color: ink }}>{next.length ? next.map((u, i) => <div key={i}><span style={{ color: gold, fontWeight: 700 }}>Nivå {u[0]}:</span> {u[1]}</div>) : <span style={{ color: "#9be08a" }}>Allt är upplåst i {L_SKN[cur].toLowerCase()}.</span>}</div>
          </div>
        );
      })();
      return (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8, paddingRight: 34 }}><b>Färdigheter</b><span style={{ fontSize: 13, color: sub }}>Total nivå <b style={{ color: gold }}>{total}</b>/{L_SKILLS.length * 99}</span></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {L_SKILLS.map((k) => {
              const l = lv(k), x = g.xp[k], a = lXpFor(l), b = lXpFor(Math.min(99, l + 1));
              const pct = l >= 99 ? 100 : Math.max(0, Math.min(100, ((x - a) / Math.max(1, b - a)) * 100));
              const on = cur === k;
              return (
                <button key={k} onClick={() => setSkSel(on ? null : k)} style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 8px 9px", borderRadius: 12, position: "relative", overflow: "hidden", cursor: "pointer", fontFamily: "inherit", color: ink, textAlign: "left", background: on ? "rgba(217,178,106,0.18)" : "rgba(255,255,255,0.06)", border: on ? "1px solid " + gold : "1px solid rgba(255,255,255,0.08)" }}>
                  <div style={{ minWidth: 0, width: "100%" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ width: 28, height: 28, flex: "none", borderRadius: 8, background: "rgba(0,0,0,0.28)", display: "flex", alignItems: "center", justifyContent: "center" }}><LIco k={k} s={21} /></div>
                      <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1 }}>{l}<span style={{ fontSize: 12, color: sub, fontWeight: 600 }}>/99</span></div>
                    </div>
                    <div style={{ fontSize: 11, color: sub, marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{L_SKN[k]}</div>
                  </div>
                  <div style={{ position: "absolute", left: 0, bottom: 0, height: 3, width: pct + "%", background: L_SKC[k] }} />
                </button>
              );
            })}
          </div>
          {detail}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: sub, marginTop: 8 }}><span>Total erfarenhet</span><span>{fmt(totXp)} XP</span></div>
        </div>
      );
    }
    if (panel === "gear") {
      const w = g.eq.w, a = g.eq.a, wb = w ? LIT[w].bonus || 0 : 0, ab = a ? LIT[a].bonus || 0 : 0;
      const row = (label: string, id: string | null, slot: string) => (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0" }}>
          <div style={{ width: 52 }}>{slotBox(id, 0, () => undefined)}</div>
          <div style={{ flex: 1 }}><div style={{ fontSize: 12, color: sub }}>{label}</div><div style={{ fontWeight: 700 }}>{id ? LIT[id].n : "Inget"}</div></div>
          {id ? <button style={btn} onClick={() => api.unequip && api.unequip(slot)}>Ta av</button> : null}
        </div>
      );
      return (
        <div>
          <b>Utrustning</b>
          {row("Vapen", w, "w")}{row("Brynja", a, "a")}
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            {[["Anfall", "+" + wb], ["Försvar", "+" + ab], ["Max skada", String(2 + Math.floor(lv("strid") * 0.5) + wb)], ["Hälsa", hp + "/" + mh]].map(([k, v]) => (
              <div key={k} style={{ flex: 1, padding: "8px 6px", borderRadius: 12, background: "rgba(255,255,255,0.05)", textAlign: "center" }}><div style={{ fontSize: 11, color: sub }}>{k}</div><div style={{ fontWeight: 800 }}>{v}</div></div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: sub, marginTop: 8 }}>Smid vapen och brynjor vid städet i Lyktby, eller köp hos Siv.</div>
        </div>
      );
    }
    if (panel === "quests") {
      const qs = [
        { n: "Ved inför vintern", who: "Tyra vid brunnen", step: "Hugg fem björkved och ge dem till Tyra." },
        { n: "Fiskarens kvällsmat", who: "Ebbe vid bryggan", step: "Fiska abborre, stek tre stycken och ge dem till Ebbe." },
        { n: "Stråtrövarna i Brända marken", who: "Runa vid östra grinden", step: "Besegra tre stråtrövare (" + g.qk + "/3) och Svartkappa (" + (g.boss ? "klar" : "kvar") + ")." },
      ];
      return (
        <div>
          <b>Uppdrag</b>
          {qs.map((q, i) => (
            <div key={i} style={{ marginTop: 8, padding: 10, borderRadius: 12, background: "rgba(255,255,255,0.05)" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><b>{q.n}</b><span style={{ fontSize: 12, color: g.q[i] === 2 ? "#9be08a" : g.q[i] === 1 ? gold : sub }}>{g.q[i] === 2 ? "Klart" : g.q[i] === 1 ? "Pågår" : "Ej påbörjat"}</span></div>
              <div style={{ fontSize: 13, color: sub, marginTop: 3 }}>{g.q[i] === 0 ? "Prata med " + q.who + "." : g.q[i] === 1 ? q.step : "Belöningen är hämtad."}</div>
            </div>
          ))}
        </div>
      );
    }
    if (panel === "dialog" && dlg) {
      return (
        <div>
          <div style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 18, fontWeight: 700, color: gold }}>{dlg.who}</div>
          <div style={{ fontSize: 15, lineHeight: 1.45, margin: "6px 0 12px" }}>{dlg.text}</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{dlg.opts.map((o, i) => <button key={i} style={i === 0 && o.act !== "close" ? btnGold : btn} onClick={() => (o.act === "close" ? (setDlg(null), setPanel(null)) : api.dlg && api.dlg(o.act))}>{o.label}</button>)}</div>
        </div>
      );
    }
    if (panel === "shop") {
      const id = sel >= 0 ? g.inv[sel] : null;
      return (
        <div>
          <div style={{ fontFamily: "Georgia, serif", fontSize: 18, fontWeight: 700, color: gold }}>Sivs handelsbod</div>
          {L_SHOP.map((s) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 2px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <LIco k={LIT[s.id].ic} c={LIT[s.id].c} s={30} />
              <div style={{ flex: 1 }}><b>{LIT[s.id].n}</b><div style={{ fontSize: 12, color: sub }}>{itemDesc(s.id)}</div></div>
              <button style={g.coins >= s.p ? btnGold : btn} onClick={() => api.buy && api.buy(s.id)}>{s.p} mynt</button>
            </div>
          ))}
          <div style={{ margin: "10px 0 6px", fontSize: 13, color: sub }}>Sälj: välj en sak i packningen</div>
          {grid(g.inv.map((it, i) => slotBox(it, i, () => setSel(it ? i : -1), sel === i)))}
          {id ? <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}><div style={{ flex: 1 }}><b>{LIT[id].n}</b></div><button style={btnGold} onClick={() => { api.sell && api.sell(sel); setSel(-1); }}>Sälj för {LIT[id].v} mynt</button></div> : null}
        </div>
      );
    }
    if (panel === "bank") {
      const keys = Object.keys(g.bank).sort((a, b) => (LIT[a].ic + LIT[a].n).localeCompare(LIT[b].ic + LIT[b].n));
      const total = keys.reduce((a, k) => a + g.bank[k], 0), used = g.inv.filter(Boolean).length;
      const iid = sel >= 0 ? g.inv[sel] : null, icnt = iid ? g.inv.filter((x) => x === iid).length : 0;
      const bid = bsel && g.bank[bsel] ? bsel : null;
      const fmt = (n: number) => (n >= 10000 ? Math.floor(n / 1000) + "k" : String(n));
      return (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginRight: 38 }}>
            <div><div style={{ fontFamily: "Georgia, serif", fontSize: 19, fontWeight: 700, color: gold }}>Bank</div><div style={{ fontSize: 12, color: sub }}>{keys.length} / 200 platser · {total} föremål</div></div>
            <button style={btnGold} onClick={() => { api.depositAll && api.depositAll(); setSel(-1); }}>Sätt in allt</button>
          </div>
          <div style={{ margin: "8px 0 6px", fontSize: 13, color: sub, display: "flex", justifyContent: "space-between" }}><span>Packning – tryck för att sätta in</span><span>{used}/20</span></div>
          {grid(g.inv.map((it, i) => slotBox(it, i, () => { if (it) { setSel(i); setBsel(null); } }, sel === i && !!it)))}
          {iid ? <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, flexWrap: "wrap" }}><b style={{ flex: 1, minWidth: 100 }}>{LIT[iid].n}{icnt > 1 ? " ×" + icnt : ""}</b><button style={btn} onClick={() => { api.depositItem && api.depositItem(iid + "|1"); setSel(-1); }}>Sätt in 1</button>{icnt > 1 ? <button style={btn} onClick={() => { api.depositItem && api.depositItem(iid + "|99"); setSel(-1); }}>Sätt in alla ({icnt})</button> : null}</div> : null}
          <div style={{ margin: "12px 0 6px", fontSize: 13, color: sub }}>Banken – tryck för att ta ut</div>
          <div style={{ maxHeight: "34vh", overflowY: "auto", paddingRight: 2 }}>
            {keys.length ? grid(keys.map((k, i) => slotBox(k, 100 + i, () => { setBsel(k); setSel(-1); }, bid === k, fmt(g.bank[k])))) : <div style={{ fontSize: 13, color: sub }}>Banken är tom. Sätt in saker från packningen.</div>}
          </div>
          {bid ? <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, flexWrap: "wrap" }}><b style={{ flex: 1, minWidth: 100 }}>{LIT[bid].n} ×{g.bank[bid]}</b>{[1, 5].map((n) => <button key={n} style={btn} onClick={() => api.withdrawN && api.withdrawN(bid + "|" + n)}>Ta ut {n}</button>)}<button style={btnGold} onClick={() => { api.withdrawN && api.withdrawN(bid + "|" + g.bank[bid]); }}>Ta ut alla</button></div> : null}
        </div>
      );
    }
    if (panel === "smelt") return <div><div style={{ fontFamily: "Georgia, serif", fontSize: 18, fontWeight: 700, color: gold }}>Smältugnen</div>{recipeRows(false)}</div>;
    if (panel === "smith") return <div><div style={{ fontFamily: "Georgia, serif", fontSize: 18, fontWeight: 700, color: gold }}>Städet</div>{recipeRows(true)}</div>;
    return null;
  })();
  const mapGlyph = (k: string): ReactNode => {
    const W2 = { fill: "#fff" }, S = { fill: "none", stroke: "#fff", strokeWidth: 0.7, strokeLinecap: "round" as const };
    if (k === "by") return <path d="M-2 0.4 L0 -1.7 L2 0.4 L2 2 L-2 2 Z" style={W2} />;
    if (k === "butik") return <g><circle r="1.6" style={{ fill: "#fff3c8" }} /><circle r="0.9" style={{ fill: "none", stroke: "#a07a20", strokeWidth: 0.4 }} /></g>;
    if (k === "smedja") return <path d="M-2.1 -0.9 H1.5 Q2.3 -0.9 2.3 -0.2 H0.8 V0.5 L1.4 1.6 H-1.4 L-0.8 0.5 V-0.2 H-2.1 Z" style={W2} />;
    if (k === "forrad") return <g><rect x="-1.9" y="-1.3" width="3.8" height="2.8" rx="0.4" style={W2} /><path d="M-1.9 -0.2 H1.9" style={{ fill: "none", stroke: "#6a4a2a", strokeWidth: 0.4 }} /></g>;
    if (k === "fiske") return <path d="M-2.2 0 Q-0.6 -1.7 1.1 0 L2.3 -1.1 L2.3 1.1 L1.1 0 Q-0.6 1.7 -2.2 0 Z" style={W2} />;
    if (k === "bank") return <g><rect x="-2" y="-0.9" width="4" height="2.4" rx="0.3" style={{ fill: "#fff3c8" }} /><path d="M-2 -0.9 Q0 -2.4 2 -0.9 Z" style={{ fill: "#fff3c8" }} /><rect x="-0.4" y="-0.2" width="0.8" height="0.9" style={{ fill: "#8a6a20" }} /></g>;
    if (k === "boss") return <path d="M-2.3 1.5 L-2.3 -1 L-1.15 0.2 L0 -1.9 L1.15 0.2 L2.3 -1 L2.3 1.5 Z" style={{ fill: "#ffd76a" }} />;
    if (k === "gruva") return <g><path d="M-2 -0.6 Q0 -2.3 2 -0.6" style={S} /><path d="M0 -1.5 L0 2" style={S} /></g>;
    return <g><path d="M-1.7 -1.7 L1.7 1.7 M1.7 -1.7 L-1.7 1.7" style={S} /><circle r="0.55" style={{ fill: "#fff" }} /></g>;
  };
  const poiCol: Record<string, string> = { by: "#c8483e", butik: "#c9962e", smedja: "#6e7078", forrad: "#8a6a3a", fiske: "#2f7fb8", gruva: "#7a6650", fara: "#a8281e", boss: "#3a1a08", bank: "#b8860b" };
  const wrapW = wrapRef.current ? wrapRef.current.clientWidth : 390, wrapH = wrapRef.current ? wrapRef.current.clientHeight : 800;
  const mapSize = Math.max(220, Math.floor(Math.min(wrapW - 28, wrapH - 250, 720)));
  const mapModal = g ? (
    <div onClick={() => setMapOpen(false)} style={{ position: "absolute", inset: 0, background: "rgba(6,8,10,0.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 10, boxSizing: "border-box", zIndex: 5 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...glass, padding: 12, boxSizing: "border-box", width: mapSize + 24, maxWidth: "100%" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <LIco k="map" s={24} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 19, fontWeight: 700, color: gold, lineHeight: 1.1 }}>Karta över Lyktdalen</div>
            <div style={{ fontSize: 12, color: sub }}>Du är i <b style={{ color: ink }}>{g.region || lRegionOf(g.px, g.pz)}</b></div>
          </div>
          <button style={{ ...btn, padding: "4px 11px", fontSize: 17 }} onClick={() => setMapOpen(false)} aria-label="Stäng kartan">×</button>
        </div>
        <div style={{ position: "relative", width: mapSize, height: mapSize, borderRadius: 12, overflow: "hidden", border: "1px solid rgba(255,255,255,0.14)", background: "#2a5a7a" }}>
          <canvas ref={mapCv} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
          <svg viewBox={"0 0 " + LN + " " + LN} width={mapSize} height={mapSize} style={{ position: "absolute", inset: 0, display: "block", cursor: "crosshair", touchAction: "none" }}
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); const wx = ((e.clientX - r.left) / r.width) * LN, wz = ((e.clientY - r.top) / r.height) * LN; api.goto && api.goto(wx.toFixed(2) + "," + wz.toFixed(2)); setMapOpen(false); }}>
            {L_AREAS.map(([n, x, z]) => <text key={n} x={x} y={z} textAnchor="middle" fontSize={n === "Havet" ? 7 : 5.2} style={{ fill: n === "Havet" ? "#d8ecf6" : "#fbf4e2", stroke: "rgba(18,14,10,0.85)", strokeWidth: 1.1, paintOrder: "stroke", fontFamily: "Georgia, 'Times New Roman', serif", fontWeight: 700, fontStyle: n === "Havet" ? "italic" : "normal", letterSpacing: n === "Havet" ? 2 : 0.2 }}>{n}</text>)}
            {L_POI.map(([k, x, z, n], i) => (
              <g key={i} transform={"translate(" + x + "," + z + ")"}>
                <circle r="3.3" style={{ fill: poiCol[k], stroke: "rgba(255,255,255,0.85)", strokeWidth: 0.6 }} />
                {mapGlyph(k)}
                {k === "fiske" || k === "gruva" || k === "fara" ? <text y="6.8" textAnchor="middle" fontSize="3.3" style={{ fill: "#fff", stroke: "rgba(0,0,0,0.75)", strokeWidth: 0.8, paintOrder: "stroke", fontWeight: 700, fontFamily: "system-ui, sans-serif" }}>{n}</text> : null}
              </g>
            ))}
            {g.w.ents.filter((e) => e.kind === "station" && e.sub === 3).map((e, i) => (
              <g key={"bank" + i} transform={"translate(" + e.x + "," + e.z + ")"}>
                <circle r="3.6" style={{ fill: "#b8860b", stroke: "#fff3c8", strokeWidth: 0.7 }} />
                {mapGlyph("bank")}
                <text y="7.2" textAnchor="middle" fontSize="3.3" style={{ fill: "#ffe9a8", stroke: "rgba(0,0,0,0.8)", strokeWidth: 0.8, paintOrder: "stroke", fontWeight: 800, fontFamily: "system-ui, sans-serif" }}>Bank</text>
              </g>
            ))}
            {g.w.spawns.filter((sp) => L_MON[sp.t].boss).map((sp, i) => {
              const md = L_MON[sp.t];
              return (
                <g key={"boss" + i} transform={"translate(" + sp.x + "," + sp.z + ")"}>
                  <circle r="4.3" style={{ fill: "#3a1a08", stroke: "#f2cf7a", strokeWidth: 0.9 }} />
                  {mapGlyph("boss")}
                  <text y="8.2" textAnchor="middle" fontSize="3.5" style={{ fill: "#ffd76a", stroke: "rgba(0,0,0,0.85)", strokeWidth: 0.9, paintOrder: "stroke", fontWeight: 800, fontFamily: "system-ui, sans-serif" }}>{md.n.split(" ").pop() + " (" + md.lvl + ")"}</text>
                </g>
              );
            })}
            <g transform={"translate(" + g.px.toFixed(2) + "," + g.pz.toFixed(2) + ")"}>
              <circle r="3" style={{ fill: "none", stroke: "#ffd25a", strokeWidth: 1.2 }}>
                <animate attributeName="r" values="3;10;3" dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="1;0;1" dur="1.8s" repeatCount="indefinite" />
              </circle>
              <g transform={"rotate(" + ((Math.atan2(Math.cos(g.rot), Math.sin(g.rot)) * 180) / Math.PI).toFixed(1) + ")"}><path d="M5.2 0 L1.6 -2.1 L1.6 2.1 Z" style={{ fill: "#ffd25a", stroke: "#2a1e0e", strokeWidth: 0.5 }} /></g>
              <circle r="2.3" style={{ fill: "#ffd25a", stroke: "#2a1e0e", strokeWidth: 0.7 }} />
              <text y="-5.5" textAnchor="middle" fontSize="4.6" style={{ fill: "#fff6d8", stroke: "rgba(20,14,6,0.9)", strokeWidth: 1.1, paintOrder: "stroke", fontWeight: 800, fontFamily: "system-ui, sans-serif" }}>Du är här</text>
            </g>
          </svg>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "5px 10px", marginTop: 9, fontSize: 11.5, color: ink }}>
          {([["by", "By"], ["fiske", "Fiske / hav"], ["gruva", "Gruva"], ["smedja", "Smedja"], ["butik", "Butik"], ["bank", "Bank"], ["fara", "Farligt område"], ["boss", "Boss"]] as [string, string][]).map(([k, n]) => (
            <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><svg viewBox="-4 -4 8 8" width="15" height="15" style={{ display: "block" }}><circle r="3.6" style={{ fill: poiCol[k] }} />{mapGlyph(k)}</svg>{n}</span>
          ))}
          {([["#3f86ad", "Hav"], ["#d8c696", "Strand"], ["#3f6a38", "Skog"], ["#96918a", "Berg"], ["#524840", "Bränd mark"]] as [string, string][]).map(([c, n]) => (
            <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 11, height: 11, borderRadius: 3, background: c, border: "1px solid rgba(255,255,255,0.25)" }} />{n}</span>
          ))}
        </div>
        <div style={{ fontSize: 11.5, color: sub, marginTop: 6 }}>Tryck på kartan för att gå dit. Siffrorna visar monstrens nivå.</div>
      </div>
    </div>
  ) : null;
  const mp = mpRef.current;
  const mpOnline = mp && mp.connected ? mp.remotes.size + 1 : 0;
  const sendChatMsg = () => { const t = chatText.trim(); if (!t || !mp) return; mp.sendChat(t); setChatText(""); };
  const tabs: [LPanel, string, string][] = [["inv", "bag", "Packning"], ["skills", "stats", "Färdigheter"], ["gear", "shield", "Utrustning"], ["quests", "scroll", "Uppdrag"]];
  const recent = g ? g.msgs.filter((m) => now - m.at < 7).slice(-3) : [];
  return (
    <div ref={wrapRef} style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#8c9aa2", fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", userSelect: "none", WebkitUserSelect: "none", color: ink }}>
      <canvas ref={cvRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", display: "block" }} />
      <div ref={ovRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }} />
      {g && now - g.hurtAt < 0.6 ? <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(150,20,10,0.45) 100%)", opacity: 1 - (now - g.hurtAt) / 0.6 }} /> : null}
      {started && g ? (
        <>
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, padding: "calc(env(safe-area-inset-top, 0px) + 10px) 10px 0", display: "flex", alignItems: "center", gap: 8, pointerEvents: "none" }}>
            <button style={{ ...pill, ...btn, padding: "8px 12px" }} onClick={onBack}>‹ Spel</button>
            <div style={pill}>
              <LIco k="heart" s={18} />
              <div style={{ width: 70, height: 8, borderRadius: 4, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}><div style={{ width: (hp / mh) * 100 + "%", height: "100%", background: hp / mh < 0.35 ? "#d9503e" : "#c8483e" }} /></div>
              <span style={{ fontSize: 13 }}>{hp}/{mh}</span>
            </div>
            <div style={{ flex: 1 }} />
            <div style={pill}><LIco k="coin" s={18} /><span>{g.coins}</span></div>
          </div>
          <button aria-label="Öppna kartan" onClick={() => { setMapOpen(true); setPanel(null); setSel(-1); setDlg(null); }} style={{ ...pill, ...btn, position: "absolute", right: 10, top: "calc(env(safe-area-inset-top, 0px) + 54px)", padding: "6px 11px 6px 8px", background: "#141618", gap: 6, fontSize: 13 }}><LIco k="map" s={20} />Karta</button>
          <div data-testid="lykt-online" style={{ ...pill, position: "absolute", left: 10, top: "calc(env(safe-area-inset-top, 0px) + 54px)", padding: "6px 11px", background: "#141618", gap: 6, fontSize: 13, pointerEvents: "none" }}>
            <span style={{ width: 9, height: 9, borderRadius: 5, background: mp && mp.connected ? "#3fd36a" : "#d9b26a", boxShadow: mp && mp.connected ? "0 0 7px #3fd36a" : "none", display: "inline-block" }} />
            {mpOnline} online
          </div>
          {!panel && !mapOpen ? (
            <button data-testid="lykt-chat-btn" aria-label="Öppna chatten" onClick={() => { setChatOpen(true); if (mp) mp.unread = 0; }} style={{ ...pill, ...btn, position: "absolute", left: 10, bottom: "calc(env(safe-area-inset-bottom, 0px) + 124px)", padding: "6px 12px", background: "#141618", gap: 6, fontSize: 13, display: chatOpen ? "none" : "flex" }}>
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 5 h16 a1 1 0 0 1 1 1 v9 a1 1 0 0 1 -1 1 H10 l-4.5 4 v-4 H4 a1 1 0 0 1 -1 -1 V6 a1 1 0 0 1 1 -1 z" fill="none" stroke={gold} strokeWidth="2" strokeLinejoin="round" /></svg>
              Chatt
              {mp && mp.unread > 0 ? <span data-testid="lykt-chat-unread" style={{ position: "absolute", top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 8, background: "#e0473a", color: "#fff", fontSize: 10, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px", boxSizing: "border-box" }}>{mp.unread}</span> : null}
            </button>
          ) : null}
          {chatOpen && !mapOpen ? (
            <div data-testid="lykt-chat" style={{ ...glass, position: "absolute", left: 10, right: 10, maxWidth: 380, bottom: "calc(env(safe-area-inset-bottom, 0px) + 76px)", background: "rgba(16,18,20,0.86)", padding: 8, display: "flex", flexDirection: "column", gap: 6, zIndex: 5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <b style={{ fontSize: 14 }}>Chatt</b>
                <span style={{ fontSize: 12, color: sub }}>· {mp && mp.connected ? mpOnline + " online" : "Offline"}</span>
                <div style={{ flex: 1 }} />
                {mp ? (editName ? (
                  <form onSubmit={(e) => { e.preventDefault(); mp.setName(nameDraft); setEditName(false); }} style={{ display: "flex", gap: 4 }}>
                    <input autoFocus value={nameDraft} maxLength={16} onChange={(e) => setNameDraft(e.target.value)} placeholder="Ditt namn" aria-label="Ditt namn" style={{ width: 110, borderRadius: 8, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.08)", color: ink, padding: "3px 6px", fontSize: 12, fontFamily: "inherit" }} />
                    <button type="submit" style={{ ...btn, padding: "3px 8px", fontSize: 12 }}>OK</button>
                  </form>
                ) : (
                  <button aria-label="Byt namn" onClick={() => { setNameDraft(mp.name); setEditName(true); }} style={{ ...btn, padding: "3px 8px", fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 9, height: 9, borderRadius: 5, background: mp.color, display: "inline-block" }} />{mp.name} ✎
                  </button>
                )) : null}
                <button aria-label="Stäng chatten" onClick={() => { setChatOpen(false); setEditName(false); }} style={{ ...btn, padding: "2px 9px", fontSize: 16 }}>×</button>
              </div>
              <div ref={chatListRef} data-testid="lykt-chat-list" style={{ height: 150, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3, fontSize: 13, padding: "2px 2px" }}>
                {mp && mp.chat.length ? mp.chat.map((m) => m.kind === "sys" ? (
                  <div key={m.key} style={{ color: sub, fontStyle: "italic", fontSize: 12 }}>{m.text}</div>
                ) : (
                  <div key={m.key} style={{ lineHeight: 1.3, overflowWrap: "anywhere" }}><b style={{ color: m.id === mp.id ? gold : m.color }}>{m.id === mp.id ? "Du" : m.name}:</b> {m.text}</div>
                )) : <div style={{ color: sub, fontSize: 12 }}>Inga meddelanden än. Säg hej till de andra äventyrarna!</div>}
              </div>
              <div style={{ display: "flex", gap: 5 }}>
                {["👋 Hej!", "⚔️ Boss?", "👍"].map((q) => (
                  <button key={q} onClick={() => mp && mp.sendChat(q)} style={{ ...btn, padding: "4px 9px", fontSize: 13 }}>{q}</button>
                ))}
              </div>
              <form onSubmit={(e) => { e.preventDefault(); sendChatMsg(); }} style={{ display: "flex", gap: 6 }}>
                <input data-testid="lykt-chat-input" value={chatText} maxLength={120} onChange={(e) => setChatText(e.target.value)} placeholder="Skriv meddelande..." aria-label="Skriv meddelande" style={{ flex: 1, minWidth: 0, borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.08)", color: ink, padding: "8px 10px", fontSize: 15, fontFamily: "inherit", outline: "none" }} />
                <button data-testid="lykt-chat-send" type="submit" style={{ ...btnGold, padding: "8px 12px" }}>Skicka</button>
              </form>
            </div>
          ) : null}
          {mon && L_MON[mon.d].boss ? (
            <div style={{ position: "absolute", top: "calc(env(safe-area-inset-top, 0px) + 96px)", left: "50%", transform: "translateX(-50%)", width: "min(86vw, 420px)", pointerEvents: "none", textAlign: "center" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 7, fontFamily: "Georgia, serif", fontSize: 17, fontWeight: 700, color: "#f2cf7a", textShadow: "0 2px 8px rgba(0,0,0,0.95)" }}>
                <svg viewBox="-3 -3 6 6" width="20" height="20"><path d="M-2.3 1.5 L-2.3 -1 L-1.15 0.2 L0 -1.9 L1.15 0.2 L2.3 -1 L2.3 1.5 Z" fill="#f2cf7a" /></svg>
                <span>{L_MON[mon.d].n}</span><span style={{ fontSize: 12, color: "#f6eedc", fontFamily: "system-ui, sans-serif" }}>nivå {L_MON[mon.d].lvl}</span>
              </div>
              <div style={{ height: 14, borderRadius: 8, background: "rgba(10,8,6,0.78)", border: "1px solid rgba(242,207,122,0.75)", marginTop: 4, overflow: "hidden", boxShadow: "0 0 16px rgba(200,60,30,0.55)" }}>
                <div style={{ width: (Math.max(0, mon.hp) / L_MON[mon.d].hp) * 100 + "%", height: "100%", background: "linear-gradient(90deg,#7a1410,#d8402a,#f08a3a)" }} />
              </div>
              <div style={{ fontSize: 11, fontWeight: 800, color: (mon.chg || 0) > 0 ? "#ffb02a" : "#f6eedc", marginTop: 3, textShadow: "0 1px 4px #000" }}>{Math.max(0, Math.ceil(mon.hp))} / {L_MON[mon.d].hp}{(mon.chg || 0) > 0 ? " · LADDAR KRAFTATTACK – SPRING UNDAN!" : ""}</div>
            </div>
          ) : bossDead ? (
            <div style={{ ...glass, position: "absolute", top: "calc(env(safe-area-inset-top, 0px) + 96px)", left: "50%", transform: "translateX(-50%)", padding: "6px 12px", textAlign: "center", pointerEvents: "none", fontSize: 12, fontWeight: 700, color: "#f2cf7a" }}>
              {L_MON[bossDead.d].n} besegrad · återvänder om {Math.floor(Math.max(0, L_MON[bossDead.d].resp - bossDead.dead) / 60)}:{String(Math.floor(Math.max(0, L_MON[bossDead.d].resp - bossDead.dead) % 60)).padStart(2, "0")}
            </div>
          ) : mon ? (
            <div style={{ ...glass, position: "absolute", top: "calc(env(safe-area-inset-top, 0px) + 58px)", left: "50%", transform: "translateX(-50%)", padding: "6px 12px", minWidth: 170, textAlign: "center", pointerEvents: "none" }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{L_MON[mon.d].n} <span style={{ color: sub, fontWeight: 500 }}>nivå {L_MON[mon.d].lvl}</span></div>
              <div style={{ height: 7, borderRadius: 4, background: "rgba(255,255,255,0.12)", marginTop: 4, overflow: "hidden" }}><div style={{ width: (Math.max(0, mon.hp) / L_MON[mon.d].hp) * 100 + "%", height: "100%", background: "#c8483e" }} /></div>
            </div>
          ) : null}
          {now - g.regionAt < 3.4 && g.region ? (
            <div style={{ position: "absolute", top: "20%", left: 0, right: 0, textAlign: "center", pointerEvents: "none", opacity: Math.min(1, (3.4 - (now - g.regionAt)) * 1.5, (now - g.regionAt) * 3) }}>
              <div style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 34, letterSpacing: 1, color: "#f6eedc", textShadow: "0 2px 14px rgba(0,0,0,0.7)" }}>{g.region}</div>
              <div style={{ width: 120, height: 1, background: "rgba(246,238,220,0.6)", margin: "6px auto 0" }} />
            </div>
          ) : null}
          {g.banner && now - g.banner.at < 3 ? (
            <div style={{ position: "absolute", top: "30%", left: 0, right: 0, textAlign: "center", pointerEvents: "none", transform: "scale(" + (1 + Math.max(0, 0.25 - (now - g.banner.at)) * 1.2) + ")", opacity: Math.min(1, (3 - (now - g.banner.at)) * 2) }}>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 30, fontWeight: 700, color: "#f2cf7a", textShadow: "0 0 18px rgba(255,190,80,0.8), 0 2px 6px rgba(0,0,0,0.8)" }}>{g.banner.a}</div>
              <div style={{ fontSize: 17, fontWeight: 700, textShadow: "0 2px 6px rgba(0,0,0,0.9)" }}>{g.banner.b}</div>
            </div>
          ) : null}
          <div style={{ position: "absolute", left: 10, right: 10, bottom: "calc(env(safe-area-inset-bottom, 0px) + 76px)", pointerEvents: "none", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
            {panel ? (
              <div style={{ ...glass, width: "100%", maxWidth: 520, alignSelf: "center", maxHeight: "50vh", overflowY: "auto", padding: 14, boxSizing: "border-box", pointerEvents: "auto" }}>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: -26 }}><button style={{ ...btn, padding: "2px 9px", fontSize: 16 }} onClick={() => { setPanel(null); setSel(-1); setDlg(null); }}>×</button></div>
                {panelBody}
              </div>
            ) : (
              <>
                {actText ? <div style={{ ...glass, alignSelf: "center", padding: "5px 12px", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{actText}</div> : null}
                {recent.map((m, i) => <div key={i + m.t} style={{ fontSize: 13, padding: "4px 9px", borderRadius: 9, background: "#101214", color: ink, opacity: Math.min(1, (7 - (now - m.at)) / 1.5), textShadow: "0 1px 2px rgba(0,0,0,0.6)" }}>{m.t}</div>)}
              </>
            )}
          </div>
          <div style={{ ...glass, position: "absolute", left: 10, right: 10, bottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)", maxWidth: 520, margin: "0 auto", display: "flex", padding: 5, gap: 4, borderRadius: 18 }}>
            {tabs.map(([p, ic, label]) => (
              <button key={label} onClick={() => { setSel(-1); setDlg(null); setPanel(panel === p ? null : p); }} style={{ flex: 1, border: "none", borderRadius: 13, padding: "6px 0 4px", background: panel === p ? "rgba(217,178,106,0.22)" : "transparent", color: panel === p ? "#f2d79a" : ink, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, fontSize: 11, fontWeight: 700, fontFamily: "inherit", cursor: "pointer" }}>
                <LIco k={ic} c={gold} s={24} />{label}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {started && g && mapOpen ? mapModal : null}
      {!started ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", background: "linear-gradient(180deg, rgba(8,10,12,0.55) 0%, rgba(8,10,12,0) 35%, rgba(8,10,12,0) 55%, rgba(8,10,12,0.8) 100%)", padding: "0 22px", boxSizing: "border-box" }}>
          <button style={{ ...btn, position: "absolute", top: "calc(env(safe-area-inset-top, 0px) + 10px)", left: 10, background: "#141618" }} onClick={onBack}>‹ Spel</button>
          <div style={{ marginTop: "16vh", textAlign: "center" }}>
            <div style={{ fontSize: 12, letterSpacing: 5, color: "rgba(246,238,220,0.8)", textTransform: "uppercase" }}>Ett äventyr i</div>
            <div style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 58, fontWeight: 700, letterSpacing: 1, color: "#f6eedc", textShadow: "0 3px 24px rgba(0,0,0,0.6), 0 0 40px rgba(255,200,120,0.25)", lineHeight: 1.05 }}>Lyktdalen</div>
            <div style={{ width: 150, height: 1, background: "linear-gradient(90deg, transparent, #e2c07a, transparent)", margin: "12px auto" }} />
            <div style={{ fontSize: 15, color: "rgba(246,238,220,0.85)", maxWidth: 300, lineHeight: 1.4, textShadow: "0 1px 6px rgba(0,0,0,0.7)" }}>Hugg ved, bryt malm, fiska och smid. Hjälp byborna och driv bort stråtrövarna.</div>
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ width: "100%", maxWidth: 340, display: "flex", flexDirection: "column", gap: 10, marginBottom: "calc(env(safe-area-inset-bottom, 0px) + 30px)" }}>
            {!ready ? <div style={{ textAlign: "center", color: sub }}>{err || "Bygger världen…"}</div> : (
              <>
                <button style={{ ...btnGold, fontSize: 18, padding: "14px 0", borderRadius: 14 }} onClick={() => { api.start && api.start(); setStarted(true); }}>{hasSave ? "Fortsätt äventyret" : "Börja äventyret"}</button>
                {hasSave ? <button style={{ ...btn, padding: "12px 0", background: confirmNew ? "#96342c" : "#141618" }} onClick={() => { if (confirmNew) { api.start && api.start("new"); setStarted(true); } else setConfirmNew(true); }}>{confirmNew ? "Tryck igen för att börja om från början" : "Nytt äventyr"}</button> : null}
                <div style={{ fontSize: 12, color: sub, textAlign: "center", lineHeight: 1.5 }}>Tryck på marken för att gå. Tryck på träd, berg, vatten och personer för att agera. Dra för att vrida kameran och nyp för att zooma. Öppna kartan för att se var du är.</div>
              </>
            )}
          </div>
        </div>
      ) : null}
      {err && started ? <div style={{ ...glass, position: "absolute", top: "40%", left: 20, right: 20, padding: 16, textAlign: "center" }}>{err}</div> : null}
    </div>
  );
}

function MenuArtFjader() {
  return (
    <svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true" style={{ display: "block" }}>
      <defs>
        <linearGradient id="gmFjSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fd3ff" />
          <stop offset="1" stopColor="#e8f6ff" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#gmFjSky)" />
      <circle cx="49" cy="15" r="6" fill="#fff3b0" />
      <ellipse cx="16" cy="17" rx="8" ry="3.5" fill="#fff" opacity="0.9" />
      <ellipse cx="21" cy="15.5" rx="5" ry="3" fill="#fff" opacity="0.9" />
      <rect x="44" y="0" width="11" height="20" rx="2" fill="#4caf50" />
      <rect x="42" y="18" width="15" height="5" rx="1.5" fill="#3d9440" />
      <rect x="44" y="46" width="11" height="18" rx="2" fill="#4caf50" />
      <rect x="42" y="43" width="15" height="5" rx="1.5" fill="#3d9440" />
      <path d="M0 57 Q10 53 20 57 T40 57 T64 57 V64 H0 Z" fill="#7cc35a" />
      <ellipse cx="13" cy="39" rx="7" ry="3.2" fill="#ffd27a" transform="rotate(-25 13 39)" />
      <ellipse cx="23" cy="36" rx="9" ry="7.5" fill="#f6b23c" />
      <circle cx="30" cy="30" r="5.6" fill="#f9c65a" />
      <circle cx="31.6" cy="28.8" r="1.5" fill="#2a2118" />
      <circle cx="32.1" cy="28.3" r="0.5" fill="#fff" />
      <path d="M35 30.5 L41 32 L35 34 Z" fill="#e8702a" />
      <path d="M19 35 Q24 31 28 36 Q23 40 19 35 Z" fill="#e39a25" />
      <path d="M15 39 L11 43" stroke="#e8702a" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function MenuArtRav() {
  return (
    <svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true" style={{ display: "block" }}>
      <defs>
        <linearGradient id="gmRvSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b3f6b" />
          <stop offset="1" stopColor="#c97b5a" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#gmRvSky)" />
      <circle cx="48" cy="16" r="6" fill="#ffe6b8" opacity="0.95" />
      <path d="M0 50 L12 34 L20 44 L30 30 L42 46 L52 36 L64 48 V64 H0 Z" fill="#3a4d3a" opacity="0.8" />
      <path d="M0 56 Q16 50 32 55 T64 54 V64 H0 Z" fill="#2f4a2c" />
      <path d="M6 57 Q20 50 36 55 T60 53" stroke="#b9915a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M17 36 Q6 34 6 24 Q12 30 20 31 Z" fill="#d8702f" />
      <path d="M8 27 Q9 25 12 26" stroke="#fff1dc" strokeWidth="2" fill="none" strokeLinecap="round" />
      <ellipse cx="27" cy="38" rx="11" ry="7" fill="#e07a34" />
      <path d="M20 43 L20 49 M33 43 L33 49" stroke="#8a4520" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M27 24 L30 15 L34 25 Z" fill="#d8702f" />
      <path d="M36 24 L41 16 L41 27 Z" fill="#d8702f" />
      <path d="M28.5 22 L30.3 17.5 L32.3 23 Z" fill="#4a2415" />
      <path d="M37.3 23 L40 18.5 L40 24.5 Z" fill="#4a2415" />
      <path d="M26 28 Q33 22 41 28 L40 34 Q34 40 27 34 Z" fill="#e8853d" />
      <path d="M28 33 Q33 38 39 33 L36 36 Q33 38 30 36 Z" fill="#fff1dc" />
      <circle cx="31" cy="29.5" r="1.2" fill="#1d140d" />
      <circle cx="37.5" cy="29.5" r="1.2" fill="#1d140d" />
      <circle cx="41" cy="33.5" r="1.3" fill="#1d140d" />
      <circle cx="50" cy="40" r="3.2" fill="#f2c94c" stroke="#c79a22" strokeWidth="1" />
    </svg>
  );
}

function MenuArtLykt() {
  return (
    <svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true" style={{ display: "block" }}>
      <defs>
        <linearGradient id="gmLkSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d2a44" />
          <stop offset="0.7" stopColor="#4d5673" />
          <stop offset="1" stopColor="#8a7a6a" />
        </linearGradient>
        <radialGradient id="gmLkGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffd36b" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffd36b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#gmLkSky)" />
      <circle cx="14" cy="12" r="1" fill="#fff" opacity="0.8" />
      <circle cx="50" cy="9" r="0.9" fill="#fff" opacity="0.7" />
      <circle cx="40" cy="16" r="0.7" fill="#fff" opacity="0.6" />
      <path d="M0 44 L10 30 L16 38 L26 26 L36 40 L46 30 L56 40 L64 34 V64 H0 Z" fill="#2a3548" />
      <path d="M8 50 L13 36 L18 50 Z M12 46 L17 32 L22 46 Z M46 52 L51 36 L56 52 Z M50 48 L55 32 L60 48 Z" fill="#1d3328" />
      <path d="M0 54 Q20 48 34 53 T64 51 V64 H0 Z" fill="#2d4430" />
      <path d="M28 64 Q32 56 38 54" stroke="#8a7656" strokeWidth="3" fill="none" />
      <circle cx="34" cy="36" r="17" fill="url(#gmLkGlow)" />
      <rect x="32.8" y="44" width="2.4" height="14" fill="#3a2a1c" />
      <path d="M29 30 H39 L37.5 26 H30.5 Z" fill="#2b2b2e" />
      <rect x="30" y="30" width="8" height="12" rx="1.5" fill="#3a3a3e" />
      <rect x="31.6" y="31.6" width="4.8" height="8.8" rx="1" fill="#ffd36b" />
      <path d="M34 33.5 Q36 36 34 39 Q32 36 34 33.5 Z" fill="#fff3c4" />
      <rect x="29" y="42" width="10" height="2.4" rx="1" fill="#2b2b2e" />
      <path d="M31 26 Q34 21 37 26" stroke="#2b2b2e" strokeWidth="1.4" fill="none" />
    </svg>
  );
}

function MenuCard(props: {
  title: string;
  tagline: string;
  badges: string[];
  accent: string;
  tint: string;
  art: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        width: "100%",
        textAlign: "left",
        border: "1px solid rgba(255,255,255,0.7)",
        borderLeft: "5px solid " + props.accent,
        borderRadius: 18,
        background: "linear-gradient(180deg,#ffffff,#fbf7ef)",
        boxShadow: "0 8px 20px rgba(20,30,50,0.18)",
        padding: "10px 12px 10px 10px",
        color: "#1d2b4a",
        fontFamily: "inherit",
        cursor: "pointer",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      <span style={{ flex: "0 0 auto", display: "block", borderRadius: 16, boxShadow: "0 2px 6px rgba(0,0,0,0.18)" }}>{props.art}</span>
      <span style={{ flex: "1 1 auto", minWidth: 0, display: "block" }}>
        <span style={{ display: "block", fontSize: 20, fontWeight: 800, lineHeight: "24px", letterSpacing: -0.2 }}>{props.title}</span>
        <span style={{ display: "block", fontSize: 13, lineHeight: "17px", color: "#4a5568", marginTop: 2 }}>{props.tagline}</span>
        <span style={{ display: "flex", flexWrap: "nowrap", gap: 4, marginTop: 6, overflow: "hidden" }}>
          {props.badges.map((b) => (
            <span
              key={b}
              style={{
                fontSize: 10,
                fontWeight: 700,
                lineHeight: "14px",
                padding: "2px 6px",
                whiteSpace: "nowrap",
                borderRadius: 999,
                background: props.tint,
                color: props.accent,
                letterSpacing: 0.2,
              }}
            >
              {b}
            </span>
          ))}
        </span>
      </span>
      <span
        aria-hidden="true"
        style={{
          flex: "0 0 auto",
          width: 28,
          height: 28,
          borderRadius: 999,
          background: props.accent,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 18,
          fontWeight: 800,
          lineHeight: "28px",
        }}
      >
        ›
      </span>
    </button>
  );
}

/* ===================== SKÖRDEGÅRDEN – pussel + bondgård ===================== */
type SgL = [string, string, number?, number?];
const sgC = (x: number, y: number, r: number) => "M" + (x - r) + " " + y + "a" + r + " " + r + " 0 1 0 " + 2 * r + " 0a" + r + " " + r + " 0 1 0 " + -2 * r + " 0Z";
const sgE = (x: number, y: number, a: number, b: number) => "M" + (x - a) + " " + y + "a" + a + " " + b + " 0 1 0 " + 2 * a + " 0a" + a + " " + b + " 0 1 0 " + -2 * a + " 0Z";
function sgPetals(r0: number, r1: number, n: number, off: number) {
let d = "";
const p = (a: number, r: number) => (20 + r * Math.cos(a)).toFixed(1) + " " + (20 + r * Math.sin(a)).toFixed(1);
for (let i = 0; i < n; i++) { const a = off + (i * 2 * Math.PI) / n, w = Math.PI / n; d += "M20 20L" + p(a - w, r0) + "Q" + p(a, r1) + " " + p(a + w, r0) + "Z"; }
return d;
}
const sgGrain = (() => { let d = ""; for (const [x, y0, n] of [[13, 10, 3], [20, 5, 4], [27, 10, 3]]) { for (let i = 0; i < n; i++) { const y = y0 + i * 3.4; d += sgE(x - 1.5, y, 1.5, 2.3) + sgE(x + 1.5, y, 1.5, 2.3); } d += sgE(x, y0 - 2.6, 1.2, 2.2); } return d; })();
const SG_W = "#fff";
const SG_IC: Record<string, SgL[]> = {
jordgubbe: [["M20 37C11 32 6 23 7.5 16.5C9 11 15 10 20 11.5C25 10 31 11 32.5 16.5C34 23 29 32 20 37Z", "#e3203a"], ["M32.5 16.5C34 23 29 32 20 37C24 31 28 24 29 15Z", "#b5122b", 0, 0.75], [sgE(14, 18, 0.9, 1.4) + sgE(20, 17, 0.9, 1.4) + sgE(26, 18, 0.9, 1.4) + sgE(17, 23, 0.9, 1.4) + sgE(23, 23, 0.9, 1.4) + sgE(20, 29, 0.9, 1.4) + sgE(13, 24, 0.8, 1.2) + sgE(27, 24, 0.8, 1.2), "#ffe38a"], ["M20 14L12.5 9.5L17 9L15 4.5L20 8L25 4.5L23 9L27.5 9.5Z", "#2f9e44"], ["M19.3 9L19.8 3H21L20.7 9Z", "#2b7a35"], [sgE(13.5, 17, 2.2, 3.6), SG_W, 0, 0.45]],
majs: [["M20 38C10 34 7 24 10 13C13 22 16 31 20 38Z", "#4fae32"], ["M20 38C30 34 33 24 30 13C27 22 24 31 20 38Z", "#3d9426"], ["M20 3C25.5 3 27 11 26.5 20C26 29 22.5 34 20 34C17.5 34 14 29 13.5 20C13 11 14.5 3 20 3Z", "#ffcb2e"], ["M15 9H25M14 14H26M13.8 19H26.2M14.2 24H25.8M15.6 29H24.4M17 6V31M23 6V31", "#e5a210", 1.1, 0.75], ["M20 38C17 33 15 28 15.5 23C17.5 28 19 33 20 38Z", "#62c23f"], [sgE(16.5, 13, 1.6, 5), SG_W, 0, 0.5]],
blabar: [["M24 7C28 2 34 3 35.5 4.5C33.5 8.5 28 9.5 24 7Z", "#3aa845"], [sgC(13, 25, 8), "#3550c4"], [sgC(27, 25, 8), "#2f47b0"], [sgC(20, 14, 8), "#4a6ae0"], ["M11.5 23.5L13 25L14.5 23.5M25.5 23.5L27 25L28.5 23.5M18.5 12.5L20 14L21.5 12.5", "#1b2a6e", 1.3], [sgE(10.5, 22, 1.8, 2.4) + sgE(17.5, 11, 1.8, 2.4) + sgE(24.5, 22, 1.8, 2.4), SG_W, 0, 0.5]],
morot: [["M11.5 13C11.5 9.5 28.5 9.5 28.5 13C27.5 22 23.5 31 20.8 37.3C20.4 38.2 19.6 38.2 19.2 37.3C16.5 31 12.5 22 11.5 13Z", "#ff8a1e"], ["M28.5 13C27.5 22 23.5 31 20.8 37.3C22 30 25 21 25.5 12Z", "#e0670a", 0, 0.8], ["M14 18H18.5M21.5 22.5H26M16 27H19.5M21.5 31H24", "#c95a0a", 1.3], ["M20 11C17 7.5 13.5 6 12 2C16 3 18.5 5.5 20 8.5C21.5 5 24 2.5 28 2C26.5 6 23 8 20 11Z", "#36a83a"], [sgE(15, 15, 1.6, 3.5), SG_W, 0, 0.45]],
solros: [[sgPetals(10, 19, 12, 0.26), "#f5a40f"], [sgPetals(9, 17.5, 12, 0), "#ffcf1f"], [sgC(20, 20, 7.5), "#7a4a1f"], [sgC(20, 20, 5), "#5a3313"], [sgC(18, 18, 0.9) + sgC(22, 18, 0.9) + sgC(20, 21, 0.9) + sgC(17.5, 22, 0.8) + sgC(22.5, 22, 0.8), "#a8763d"], [sgE(15.5, 9, 1.4, 2.5), SG_W, 0, 0.4]],
apple: [["M20 12.5C14 7.5 5 10 5.5 20.5C6 30 12.5 37.5 20 34.5C27.5 37.5 34 30 34.5 20.5C35 10 26 7.5 20 12.5Z", "#e0312f"], ["M34.5 20.5C34 30 27.5 37.5 20 34.5C27 34 31.5 27 31 17Z", "#b01f22", 0, 0.8], ["M19.2 12.5C19 8.5 20 5.5 22.2 3.2L23.8 4.4C21.8 6.6 21 9.3 21 12.5Z", "#6b3f1d"], ["M22 8.5C24.5 3.5 30.5 3.5 32.5 4.8C30.5 9 26 10.5 22 8.5Z", "#46ad37"], [sgE(12.5, 18, 2.4, 4), SG_W, 0, 0.5]],
vete: [["M20 38V9M15.5 37L13 14M24.5 37L27 14", "#c8962c", 1.6], [sgGrain, "#f1c34a"], ["M14.5 27H25.5V30.5H14.5Z", "#b5651d"]],
agg: [["M7 34C12 37.5 28 37.5 33 34", "#d9a441", 2.6], ["M20 5C28 5 32 18 32 25C32 32 27 36 20 36C13 36 8 32 8 25C8 18 12 5 20 5Z", "#fff1dc"], ["M32 25C32 32 27 36 20 36C26 34 29.5 30 29.5 24C29.5 18 27 10 23.5 6.5C28 9 32 18 32 25Z", "#e8cfa8"], [sgE(15, 16, 2.2, 4), SG_W, 0, 0.85]],
mjolk: [["M15 7H25V11L29 16V34A3 3 0 0 1 26 37H14A3 3 0 0 1 11 34V16L15 11Z", "#f4f8ff"], ["M29 16V34A3 3 0 0 1 26 37H24C26 36 26.5 34 26.5 32V16L23 11V7H25V11Z", "#d5deeb"], ["M11 20H29V29H11Z", "#4a90e2"], [sgE(20, 24.5, 4, 2.6), "#fff"], ["M14.5 3.5H25.5V8H14.5Z", "#e84a4a"], [sgE(14.5, 16, 1.2, 2.5), SG_W, 0, 0.8]],
ull: [[sgC(20, 21, 14), "#f3ebe0"], ["M8 17C15 14 26 16 32 22M7 24C14 21 25 24 31 30M12 31C18 28 26 30 29 33M14 9C18 14 19 24 17 34M25 8C28 15 28 25 24 34", "#cbbca8", 1.4], ["M33 30C36 33 37 36 35 38", "#cbbca8", 1.4], [sgE(14, 13, 2.5, 2), SG_W, 0, 0.7]],
mjol: [["M12 10C14 5 26 5 28 10Z", "#f8f1e2"], ["M9 13C9 9 31 9 31 13L33 33C33 37 7 37 7 33Z", "#f1e6cf"], ["M31 13L33 33C33 36 28 36.5 26 36.5C29 34 29 30 28.5 12Z", "#dccdae"], ["M11 11.5C15 14 25 14 29 11.5", "#a1845a", 2], ["M20 32V20M20 22L16.5 19M20 26L16.5 23M20 22L23.5 19M20 26L23.5 23", "#c8962c", 1.6]],
brod: [["M4 26C4 14 36 14 36 26C36 31 33 33 30 33H10C7 33 4 31 4 26Z", "#d6893a"], ["M36 26C36 31 33 33 30 33H10C7 33 4 31 4 26C8 30 32 30 36 26Z", "#b86c22"], ["M12 18L15 24M19 16.5L22 23.5M26 18L29 24", "#f2b866", 2.2], [sgE(12, 21, 3, 1.5), SG_W, 0, 0.35]],
paj: [["M3 25H37L33 34H7Z", "#c27a30"], ["M4.5 25C6 16 34 16 35.5 25Z", "#e43d55"], [sgC(13, 21, 2.2) + sgC(27, 21.5, 2.2) + sgC(20, 19, 2.2), "#ff7083"], ["M9 25L16 18M17 25L24 17.5M25 25L31 19.5M11 19.5L18 25M19 17.5L26.5 25M28 19L33 24", "#f2c477", 2], ["M3 25H37", "#eab565", 3]],
ost: [["M5 30L35 30L35 17L5 24Z", "#ffc93a"], ["M5 24L35 17L27 11.5Z", "#ffe27a"], ["M5 30H35V33H5Z", "#e5a41a"], [sgC(12, 27, 1.8) + sgC(21, 25.5, 2.3) + sgC(30, 26.5, 1.6) + sgC(25, 16, 1.4), "#e5a41a"]],
smor: [[sgE(20, 31, 17, 4.5), "#dfe6ee"], ["M6 21L26 15L36 19L16 25Z", "#fff3a8"], ["M6 21L16 25V32L6 28Z", "#f5dd6a"], ["M16 25L36 19V26L16 32Z", "#e6c94e"], ["M12 20L26 16", SG_W, 1.5, 0.7]],
mynt: [[sgC(20, 20, 16), "#f0a821"], [sgC(20, 21.5, 15), "#d98a10"], [sgC(20, 20, 13), "#ffd24a"], ["M20 11.5L22.4 16.5L27.8 17.1L23.8 20.8L24.9 26.2L20 23.5L15.1 26.2L16.2 20.8L12.2 17.1L17.6 16.5Z", "#f0a821"], [sgE(13, 13, 3, 2), SG_W, 0, 0.6]],
stjarna: [["M20 3L25 13.3L36.3 14.9L28.1 22.9L30.1 34.1L20 28.8L9.9 34.1L11.9 22.9L3.7 14.9L15 13.3Z", "#ffc928"], ["M20 3L25 13.3L36.3 14.9L28.1 22.9L30.1 34.1L20 28.8Z", "#f0a915", 0, 0.6], ["M20 3L25 13.3L36.3 14.9L28.1 22.9L30.1 34.1L20 28.8L9.9 34.1L11.9 22.9L3.7 14.9L15 13.3Z", "#d98a10", 1.4], [sgE(15, 16, 2, 3), SG_W, 0, 0.55]],
boost: [[sgC(20, 20, 16), "#3f9e2f"], [sgC(20, 19, 15), "#62c74a"], ["M22.5 6L11 22H18.5L16.5 34L29 17H21.5Z", "#fff3a0"], ["M22.5 6L11 22H18.5L16.5 34L29 17H21.5Z", "#e3b41a", 1.2]],
fro: [["M9 6H31V35H9Z", "#f6e7c8"], ["M9 6H31V14H9Z", "#7cc04f"], ["M9 6H31V35H9Z", "#b58a4a", 1.4], [sgE(15, 25, 2, 3) + sgE(22, 22, 2, 3) + sgE(26, 29, 2, 3) + sgE(17, 31, 1.8, 2.6), "#8a5a2b"], ["M20 14V10M20 11C17 8 15 9 14 9C15 11 17 12 20 11Z", "#2f8f2a", 1.2]],
lada: [["M3 5H37V35H3Z", "#c48a4a"], ["M3 15H37M3 25H37", "#8a5a2b", 2], ["M6 8L34 32", "#9a6a35", 3.2], ["M4 6H36V34H4Z", "#6e4220", 2.4], [sgC(7, 9, 1) + sgC(33, 9, 1) + sgC(7, 31, 1) + sgC(33, 31, 1), "#4a2c14"]],
lada2: [["M3 5H37V35H3Z", "#b07a3e"], ["M3 15H37M3 25H37", "#7a4a22", 2], ["M6 8L34 32", "#8a5a2b", 3.2], ["M3 10H37M3 30H37", "#6d7480", 3.4], ["M4 6H36V34H4Z", "#5a3418", 2.4], [sgC(8, 10, 1.2) + sgC(32, 10, 1.2) + sgC(8, 30, 1.2) + sgC(32, 30, 1.2) + sgC(20, 10, 1.2) + sgC(20, 30, 1.2), "#c9ced6"]],
ograt: [["M3 37C5 27 8 22 10 17C11 24 12 29 13 37Z M11 37C13 24 16 16 21 9C20 20 19.5 28 20.5 37Z M18 37C21 26 26 20 31 15C28 24 27 30 27 37Z M25 37C28 29 32 25 37.5 22C34 28 33 32 34 37Z", "#3f9e2f"], ["M7 37C8 31 9 27 10 24M15 37C16 30 18 23 20 17M23 37C24 31 26 27 29 22", "#7fd35a", 1.2]],
korg: [["M9 20C9 4 31 4 31 20", "#8a5426", 3], ["M5 20H35L31 37H9Z", "#c4843f"], ["M7 25H33M8 30H32M9.5 35H30.5M13 20L14 37M20 20V37M27 20L26 37", "#8a5426", 1.4], ["M4 18H36V23H4Z", "#dca05a"], ["M4 18H36V23H4Z", "#8a5426", 1.2]],
sol: [[sgPetals(13, 20, 12, 0), "#ffb703"], [sgC(20, 20, 14), "#ff5a5f"], [sgC(20, 20, 12), "#ffa53a"], [sgC(20, 20, 10), "#ffe14d"], [sgC(20, 20, 8), "#5fd07a"], [sgC(20, 20, 6.4), "#fff3b0"], [sgC(17.8, 19, 0.9) + sgC(22.2, 19, 0.9), "#7a4a1f"], ["M17.6 21.6Q20 23.6 22.4 21.6", "#7a4a1f", 1]],
ladan: [["M6 37V18L20 6L34 18V37Z", "#c8372d"], ["M2.5 19L20 3.5L37.5 19L34.5 21.5L20 9L5.5 21.5Z", "#7a2a22"], ["M14 37V24H26V37Z", "#fff"], ["M15.5 37V25.5H24.5V37Z", "#a82a22"], ["M15.5 25.5L24.5 37M24.5 25.5L15.5 37", "#fff", 1.3], ["M17 13H23V18H17Z", "#3a2418"]],
tavla: [["M10 16V38M30 16V38", "#7a4f24", 3.4], ["M3 7H37V29H3Z", "#c08a4a"], ["M3 7H37V29H3Z", "#7a4f24", 1.6], ["M7 11H18V25H7Z M22 11H33V21H22Z", "#fff8e1"], ["M9 15H16M9 19H15M24 15H31M24 18H29", "#b9a88a", 1.1], [sgC(12.5, 11, 1.2) + sgC(27.5, 11, 1.2), "#e53935"]],
};
const SG_IT: Record<string, [string, number]> = { vete: ["Vete", 3], morot: ["Morötter", 5], jordgubbe: ["Jordgubbar", 8], majs: ["Majs", 9], solros: ["Solrosor", 12], apple: ["Äpplen", 14], blabar: ["Blåbär", 7], agg: ["Ägg", 10], mjolk: ["Mjölk", 16], ull: ["Ull", 15], mjol: ["Mjöl", 14], brod: ["Bröd", 32], paj: ["Jordgubbspaj", 62], ost: ["Ost", 44], smor: ["Smör", 26] };
const SG_CROPS = [{ k: "vete", s: 15, c: 2, l: 1, x: 1 }, { k: "morot", s: 25, c: 4, l: 1, x: 2 }, { k: "jordgubbe", s: 40, c: 6, l: 2, x: 3 }, { k: "majs", s: 50, c: 7, l: 2, x: 3 }, { k: "solros", s: 70, c: 9, l: 3, x: 4 }, { k: "apple", s: 90, c: 12, l: 4, x: 5 }];
type SgAk = "hona" | "ko" | "far";
const SG_AN: Record<SgAk, { n: string; d: string; eat: string; out: string; s: number; x: number; c: number; l: number; max: number }> = {
hona: { n: "Höna", d: "Hönan", eat: "vete", out: "agg", s: 30, x: 2, c: 50, l: 1, max: 3 },
ko: { n: "Ko", d: "Kon", eat: "majs", out: "mjolk", s: 60, x: 3, c: 140, l: 2, max: 2 },
far: { n: "Får", d: "Fåret", eat: "morot", out: "ull", s: 50, x: 3, c: 110, l: 3, max: 2 },
};
type SgBk = "kvarn" | "bageri" | "mejeri";
type SgRec = { o: string; i: [string, number][]; s: number; x: number };
const SG_BLD: Record<SgBk, { n: string; l: number; c: number; st: number; r: SgRec[] }> = {
kvarn: { n: "Kvarn", l: 2, c: 80, st: 2, r: [{ o: "mjol", i: [["vete", 3]], s: 20, x: 3 }] },
bageri: { n: "Bageri", l: 3, c: 180, st: 4, r: [{ o: "brod", i: [["mjol", 1], ["agg", 1]], s: 30, x: 5 }, { o: "paj", i: [["mjol", 1], ["agg", 1], ["jordgubbe", 2]], s: 45, x: 8 }] },
mejeri: { n: "Mejeri", l: 4, c: 240, st: 5, r: [{ o: "smor", i: [["mjolk", 1]], s: 25, x: 4 }, { o: "ost", i: [["mjolk", 2]], s: 40, x: 6 }] },
};
const SG_DECO = [{ k: "blomlada", n: "Blomlåda", st: 2 }, { k: "brunn", n: "Brunn", st: 3 }, { k: "bikupa", n: "Bikupa", st: 3 }, { k: "dalahast", n: "Dalahäst", st: 4 }, { k: "stang", n: "Midsommarstång", st: 5 }];
const SG_PLOT = [0, 0, 0, 0, 40, 80, 130, 190, 260], SG_PLOTL = [1, 1, 1, 1, 1, 2, 3, 4, 5];
const SG_TK = ["jordgubbe", "majs", "blabar", "morot", "solros", "apple"];
const SG_TC = ["#ff3b55", "#ffcb2e", "#4a6ae0", "#ff8a1e", "#ffcf1f", "#e0312f"];
const SG_PPL: [string, string, string, string][] = [["Astrid", "#f2c9a0", "#c0622b", "#e66b6b"], ["Nils", "#e8b98f", "#4a3020", "#4a90e2"], ["Greta", "#f5d0b0", "#e8c25a", "#7cc04f"], ["Olle", "#d9a577", "#2b1d14", "#f0a821"], ["Majken", "#f2c9a0", "#8a8a8a", "#b06ad9"], ["Sixten", "#f0c8a2", "#d9893a", "#3f9e7a"], ["Elsa", "#e3b088", "#5a3a22", "#ff8fb0"], ["Bertil", "#f5d3b5", "#cfcfcf", "#6d7bd9"]];
const sgT = (ms: number) => { const s = Math.max(1, Math.ceil(ms / 1000)); return s < 60 ? s + " s" : Math.floor(s / 60) + " min " + (s % 60) + " s"; };
function sgPaths(k: string) {
return (SG_IC[k] || []).map((l, i) => l[2] ? <path key={i} d={l[0]} fill="none" stroke={l[1]} strokeWidth={l[2]} strokeLinecap="round" strokeLinejoin="round" opacity={l[3]} /> : <path key={i} d={l[0]} fill={l[1]} opacity={l[3]} />);
}
function SgIcon({ k, s = 24 }: { k: string; s?: number }) {
return <svg viewBox="0 0 40 40" width={s} height={s} style={{ display: "block", flexShrink: 0 }} aria-hidden="true">{sgPaths(k)}</svg>;
}
const sgG = (k: string, x: number, y: number, s: number) => <g transform={"translate(" + x + " " + y + ") scale(" + s / 40 + ")"}>{sgPaths(k)}</g>;
function SgFace({ w, s = 46 }: { w: number; s?: number }) {
const [, sk, h, sh] = SG_PPL[w % SG_PPL.length];
return (
<svg viewBox="0 0 40 40" width={s} height={s} style={{ display: "block", flexShrink: 0 }} aria-hidden="true">
<circle cx="20" cy="20" r="20" fill="#d4ecf9" />
<path d="M5 40C6 29 34 29 35 40Z" fill={sh} />
<circle cx="20" cy="18" r="9" fill={sk} />
<path d={w % 2 ? "M11 17C11 7.5 29 7.5 29 17C26 12 14 12 11 17Z" : "M10 24C8 8 32 8 30 24C29 15 26 11.5 20 11.5C14 11.5 11 15 10 24Z"} fill={h} />
<circle cx="16.5" cy="19" r="1.2" fill="#2b2b2b" /><circle cx="23.5" cy="19" r="1.2" fill="#2b2b2b" />
<path d="M16.5 22.5Q20 25.5 23.5 22.5" stroke="#9a4a3a" strokeWidth="1.4" fill="none" strokeLinecap="round" />
<circle cx="14.3" cy="22" r="1.7" fill="#f08a8a" opacity=".55" /><circle cx="25.7" cy="22" r="1.7" fill="#f08a8a" opacity=".55" />
</svg>
);
}

/* ---------- Pussel-motor (ren logik, seedad) ---------- */
type SgTile = { id: number; k: number; sp: number; hp: number; fx: number; fy: number; vy: number };
type SgBoard = { g: (SgTile | null)[]; weed: number[]; rng: number; nc: number; nid: number };
type SgGoal = { t: number; n: number };
type SgLv = { n: number; nc: number; moves: number; goals: SgGoal[]; weeds: number[]; crates: [number, number][]; s2: number; s3: number };
type SgFx = { x: number; y: number; t: number; to?: number[] };
type SgRes = { mk: number[]; pops: { x: number; y: number; k: number; sp: number }[]; fx: SgFx[]; got: number[]; weeds: number; crates: number; score: number };
const SG_LEVELS = 36;
function sgRand(b: { rng: number }) {
let t = (b.rng = (b.rng + 0x6d2b79f5) | 0);
t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const sgNew = (b: SgBoard, k: number, sp: number, x: number, y: number): SgTile => ({ id: b.nid++, k, sp, hp: 0, fx: x, fy: y, vy: 0 });
const sgCol = (t: SgTile | null) => (t && t.k < 6 ? t.k : -1);
function sgSwap(b: SgBoard, a: number, c: number) { const t = b.g[a]; b.g[a] = b.g[c]; b.g[c] = t; }
function sgRuns(b: SgBoard) {
const runs: { c: number[]; h: boolean }[] = [];
for (let h = 0; h < 2; h++) for (let a = 0; a < 8; a++) {
let run: number[] = [], col = -1;
for (let i = 0; i <= 8; i++) {
const idx = i < 8 ? (h ? a * 8 + i : i * 8 + a) : -1, c = idx >= 0 ? sgCol(b.g[idx]) : -2;
if (c >= 0 && c === col) run.push(idx);
else { if (run.length >= 3) runs.push({ c: run, h: !!h }); run = c >= 0 ? [idx] : []; col = c; }
}
}
return runs;
}
function sgArea(x: number, y: number, r: number, out: number[]) { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && X < 8 && Y >= 0 && Y < 8) out.push(Y * 8 + X); } }
function sgBlast(b: SgBoard, i: number, sp: number): number[] {
const x = i % 8, y = (i / 8) | 0, r: number[] = [];
if (sp === 1) for (let j = 0; j < 8; j++) r.push(y * 8 + j);
else if (sp === 2) for (let j = 0; j < 8; j++) r.push(j * 8 + x);
else if (sp === 3) sgArea(x, y, 1, r);
else if (sp === 4) {
const cnt = [0, 0, 0, 0, 0, 0]; b.g.forEach((t) => { if (t && t.k < 6) cnt[t.k]++; });
const kk = cnt.indexOf(Math.max(...cnt)); b.g.forEach((t, j) => { if (t && t.k === kk) r.push(j); });
}
return r;
}
function sgClear(b: SgBoard, set: Set<number>, keep: Map<number, [number, number]>, mult: number): SgRes {
const res: SgRes = { mk: [], pops: [], fx: [], got: [0, 0, 0, 0, 0, 0], weeds: 0, crates: 0, score: 0 };
const q = [...set], fired = new Set<number>();
while (q.length) {
const i = q.pop()!, t = b.g[i];
if (!t || fired.has(i) || !t.sp || t.k === 6) continue;
fired.add(i); const bl = sgBlast(b, i, t.sp); res.fx.push({ x: i % 8, y: (i / 8) | 0, t: t.sp, to: t.sp === 4 ? bl : undefined }); res.score += t.sp === 4 ? 400 : t.sp === 3 ? 250 : 150;
for (const j of bl) if (!set.has(j)) { set.add(j); q.push(j); }
}
const hit = new Set<number>();
for (const i of set) {
const t = b.g[i]; if (!t) continue;
if (t.k === 6) { hit.add(i); continue; }
const x = i % 8, y = (i / 8) | 0;
for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && X < 8 && Y >= 0 && Y < 8) { const u = b.g[Y * 8 + X]; if (u && u.k === 6) hit.add(Y * 8 + X); } }
}
for (const i of set) {
const t = b.g[i]; if (!t || t.k === 6) continue;
res.pops.push({ x: i % 8, y: (i / 8) | 0, k: t.k, sp: t.sp });
if (t.k < 6) res.got[t.k]++;
if (b.weed[i] > 0) { b.weed[i]--; res.weeds++; }
res.score += 60 * mult; b.g[i] = null;
}
for (const i of hit) {
const t = b.g[i]; if (!t) continue;
t.hp--; res.score += 40;
if (t.hp <= 0) { b.g[i] = null; res.crates++; res.pops.push({ x: i % 8, y: (i / 8) | 0, k: 6, sp: 0 }); if (b.weed[i] > 0) { b.weed[i]--; res.weeds++; } }
}
for (const [i, [k, sp]] of keep) { b.g[i] = sgNew(b, k, sp, i % 8, (i / 8) | 0); res.score += 200; res.mk.push(sp); res.fx.push({ x: i % 8, y: (i / 8) | 0, t: 10 + sp }); }
return res;
}
function sgResolve(b: SgBoard, prefer: number[], mult: number): SgRes | null {
const runs = sgRuns(b); if (!runs.length) return null;
const par = runs.map((_, i) => i), own = new Map<number, number>();
const f = (i: number): number => (par[i] === i ? i : (par[i] = f(par[i])));
runs.forEach((r, ri) => r.c.forEach((c) => { const o = own.get(c); if (o !== undefined) par[f(ri)] = f(o); else own.set(c, ri); }));
const groups = new Map<number, number[]>();
runs.forEach((_, ri) => { const g = f(ri); const a = groups.get(g); if (a) a.push(ri); else groups.set(g, [ri]); });
const set = new Set<number>(), keep = new Map<number, [number, number]>();
for (const ris of groups.values()) {
const cnt = new Map<number, number>(); let mx = 0, hh = false, vv = false;
for (const ri of ris) { const r = runs[ri]; r.c.forEach((c) => { cnt.set(c, (cnt.get(c) || 0) + 1); set.add(c); }); mx = Math.max(mx, r.c.length); if (r.h) hh = true; else vv = true; }
const first = runs[ris[0]], k = sgCol(b.g[first.c[0]]);
const sp = mx >= 5 ? 4 : hh && vv ? 3 : mx === 4 ? (first.h ? 2 : 1) : 0;
if (!sp) continue;
let at = prefer.find((p) => cnt.has(p));
if (at === undefined) { at = first.c[1]; if (sp === 3) for (const [c, n] of cnt) if (n > 1) at = c; }
keep.set(at, [sp === 4 ? 7 : k, sp]);
}
return sgClear(b, set, keep, mult);
}
function sgCombo(b: SgBoard, p: number, q: number): SgRes | null {
const A = b.g[p], B = b.g[q]; if (!A || !B) return null;
const set = new Set<number>([p, q]), x = q % 8, y = (q / 8) | 0, arr: number[] = []; let kind = 5;
if (A.sp === 4 || B.sp === 4) {
const R = A.sp === 4 ? A : B, O = R === A ? B : A;
if (O.sp === 4) { O.sp = 0; kind = 7; b.g.forEach((t, i) => { if (t) set.add(i); }); }
else { kind = O.sp ? 5 : 6; b.g.forEach((t, i) => { if (t && t.k === O.k) { if (O.sp) t.sp = O.sp === 3 ? 3 : sgRand(b) < 0.5 ? 1 : 2; set.add(i); } }); }
R.sp = 0;
} else if (A.sp && B.sp) {
const s = A.sp, t = B.sp; A.sp = 0; B.sp = 0;
if (s === 3 && t === 3) sgArea(x, y, 2, arr);
else if (s === 3 || t === 3) { for (let d = -1; d <= 1; d++) for (let j = 0; j < 8; j++) { if (y + d >= 0 && y + d < 8) arr.push((y + d) * 8 + j); if (x + d >= 0 && x + d < 8) arr.push(j * 8 + x + d); } }
else for (let j = 0; j < 8; j++) arr.push(y * 8 + j, j * 8 + x);
} else return null;
arr.forEach((i) => set.add(i));
const tg = [...set]; const r = sgClear(b, set, new Map(), 2); r.fx.push({ x, y, t: kind, to: kind >= 6 || (A.k === 7 || B.k === 7) ? tg : undefined }); r.score += kind === 7 ? 2000 : kind === 6 ? 400 : 600; return r;
}
function sgFall(b: SgBoard) {
for (let x = 0; x < 8; x++) {
let w = 7;
for (let y = 7; y >= 0; y--) { const t = b.g[y * 8 + x]; if (t) { if (w !== y) { b.g[w * 8 + x] = t; b.g[y * 8 + x] = null; } w--; } }
let s = 0;
for (let y = w; y >= 0; y--) { s++; b.g[y * 8 + x] = sgNew(b, (sgRand(b) * b.nc) | 0, 0, x, -s); }
}
}
function sgFindMove(b: SgBoard): [number, number] | null {
for (let i = 0; i < 64; i++) for (const d of [1, 8]) {
const j = i + d; if ((d === 1 && i % 8 === 7) || j >= 64) continue;
const A = b.g[i], B = b.g[j]; if (!A || !B || A.k === 6 || B.k === 6) continue;
if (A.sp === 4 || B.sp === 4 || (A.sp && B.sp)) return [i, j];
sgSwap(b, i, j); const ok = sgRuns(b).length > 0; sgSwap(b, i, j); if (ok) return [i, j];
}
return null;
}
function sgShuffle(b: SgBoard) {
const ix: number[] = []; b.g.forEach((t, i) => { if (t && t.k < 6 && !t.sp) ix.push(i); });
for (let tr = 0; tr < 80; tr++) {
const ks = ix.map((i) => b.g[i]!.k);
for (let j = ks.length - 1; j > 0; j--) { const r = (sgRand(b) * (j + 1)) | 0; const tmp = ks[j]; ks[j] = ks[r]; ks[r] = tmp; }
if (tr > 40) for (let j = 0; j < ks.length; j++) ks[j] = (sgRand(b) * b.nc) | 0;
ix.forEach((i, j) => { b.g[i]!.k = ks[j]; });
if (!sgRuns(b).length && sgFindMove(b)) return;
}
}
function sgLevel(n: number): SgLv {
const r = { rng: n * 9973 + 17 }, R = () => sgRand(r);
const nc = n <= 8 ? 5 : 6, type = n === 1 ? 0 : (n - 1) % 4;
const goals: SgGoal[] = [], weeds: number[] = [], crates: [number, number][] = [];
const k1 = (n * 3) % nc, k2 = (k1 + 1 + (n % (nc - 1))) % nc;
if (type !== 1) goals.push({ t: k1, n: 12 + Math.round(n * 0.5) });
if (type === 3 || (type === 0 && n > 4)) goals.push({ t: k2, n: 8 + Math.round(n * 0.35) });
if (type === 1 || (type === 3 && n > 10)) {
const rows = 2 + Math.min(2, Math.floor(n / 10));
for (let y = 7 - rows; y < 7 + (type === 1 ? 1 : 0); y++) for (let x = 0; x < 4; x++) if (R() < 0.7) weeds.push(y * 8 + x, y * 8 + 7 - x);
goals.push({ t: 6, n: weeds.length });
}
if (type === 2) {
const used = new Set<number>(), c = 3 + Math.min(5, Math.floor(n / 6));
for (let j = 0; j < c; j++) { const x = (R() * 4) | 0, y = 3 + ((R() * 5) | 0), i = y * 8 + x; if (used.has(i)) continue; used.add(i); const hp = n > 10 && R() < 0.4 ? 2 : 1; crates.push([i, hp], [y * 8 + 7 - x, hp]); }
goals.push({ t: 7, n: crates.length });
}
const s2 = 6000 + n * 420;
return { n, nc, moves: 24 - Math.min(5, Math.floor(n / 7)) + (type === 1 || type === 2 ? 2 : 0), goals, weeds, crates, s2, s3: Math.round(s2 * 1.45) };
}
function sgMake(L: SgLv): SgBoard {
const b: SgBoard = { g: new Array<SgTile | null>(64).fill(null), weed: new Array<number>(64).fill(0), rng: ((L.n * 2654435761) >>> 0) || 1, nc: L.nc, nid: 1 };
for (let i = 0; i < 64; i++) {
const x = i % 8; let k = 0;
do { k = (sgRand(b) * b.nc) | 0; } while ((x >= 2 && sgCol(b.g[i - 1]) === k && sgCol(b.g[i - 2]) === k) || (i >= 16 && sgCol(b.g[i - 8]) === k && sgCol(b.g[i - 16]) === k));
b.g[i] = sgNew(b, k, 0, x, (i / 8) | 0);
}
for (const [i, hp] of L.crates) { const t = sgNew(b, 6, 0, i % 8, (i / 8) | 0); t.hp = hp; b.g[i] = t; }
for (const i of L.weeds) b.weed[i] = 1;
if (sgRuns(b).length || !sgFindMove(b)) sgShuffle(b);
return b;
}

/* ---------- Pussel-vy ---------- */
type SgRw = { c: number; s: number; f: number; b: number; x: number; g: [string, number][] };
type SgHud = { n: number; moves: number; score: number; need: number[] };
type SgG = {
L: SgLv; b: SgBoard; moves: number; score: number; need: number[]; got: number[]; ph: string; t: number; sw: [number, number]; mult: number; sel: number; idle: number; pd: { i: number; x: number; y: number } | null;
gh: { x: number; y: number; k: number; sp: number; l: number }[]; pa: { x: number; y: number; vx: number; vy: number; l: number; c: string }[]; tx: { x: number; y: number; s: string; l: number; big?: boolean }[]; bm: { x: number; y: number; t: number; l: number; to?: number[]; seed: number }[]; sh: number;
cs: number; ox: number; oy: number; w: number; h: number; dpr: number; spr: Map<string, HTMLCanvasElement>;
};
const sgBtn = (bg: string, fg = "#fff"): CSSProperties => ({ border: "none", borderRadius: 14, background: bg, color: fg, fontWeight: 800, fontSize: 15, padding: "10px 16px", boxShadow: "0 3px 0 rgba(0,0,0,.18)", cursor: "pointer", fontFamily: "inherit" });
function sgRR(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
function sgSprite(m: Map<string, HTMLCanvasElement>, k: string, px: number) {
const id = k + "@" + px; let c = m.get(id); if (c) return c;
c = document.createElement("canvas"); c.width = c.height = px;
const o = document.createElement("canvas"); o.width = o.height = px;
const ox = o.getContext("2d")!, s = px * 0.86; ox.translate(px * 0.07, px * 0.07); ox.scale(s / 40, s / 40);
for (const l of SG_IC[k] || []) { const p = new Path2D(l[0]); ox.globalAlpha = l[3] ?? 1; if (l[2]) { ox.strokeStyle = l[1]; ox.lineWidth = l[2]; ox.lineCap = "round"; ox.lineJoin = "round"; ox.stroke(p); } else { ox.fillStyle = l[1]; ox.fill(p); } }
const x = c.getContext("2d")!; x.shadowColor = "rgba(70,35,0,.38)"; x.shadowBlur = px * 0.05; x.shadowOffsetY = px * 0.04; x.drawImage(o, 0, 0);
m.set(id, c); return c;
}
const SG_CHEER = ["", "", "Bra!", "Toppen!", "Fantastiskt!", "Skördefest!"];
function sgGlow(x: CanvasRenderingContext2D, r: number, col: string, cx = 0, cy = 0) { const g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.max(0.01, r)); g.addColorStop(0, col); g.addColorStop(1, "rgba(255,255,255,0)"); return g; }
function sgStar(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string) { if (r <= 0.2) return; x.fillStyle = col; x.beginPath(); x.moveTo(cx, cy - r); x.quadraticCurveTo(cx, cy, cx + r, cy); x.quadraticCurveTo(cx, cy, cx, cy + r); x.quadraticCurveTo(cx, cy, cx - r, cy); x.quadraticCurveTo(cx, cy, cx, cy - r); x.fill(); }
function SgPuzzle(props: { best: number[]; active: boolean; onWin: (n: number, st: number, got: number[]) => SgRw; toFarm: () => void }) {
const { best, active } = props;
const [lv, setLv] = useState(0);
const [hud, setHud] = useState<SgHud | null>(null);
const [end, setEnd] = useState<{ win: boolean; st: number; score: number; rw?: SgRw } | null>(null);
const cv = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null), mapRef = useRef<HTMLDivElement>(null);
const G = useRef<SgG | null>(null), win = useRef(props.onWin); win.current = props.onWin;
const push = () => { const g = G.current; if (g) setHud({ n: g.L.n, moves: g.moves, score: g.score, need: g.need.slice() }); };
const start = (n: number) => {
const L = sgLevel(n), b = sgMake(L);
b.g.forEach((t, i) => { if (t) t.fy = ((i / 8) | 0) - 9; });
G.current = { L, b, moves: L.moves, score: 0, need: L.goals.map((x) => x.n), got: [0, 0, 0, 0, 0, 0], ph: "settle", t: 0, sw: [0, 0], mult: 1, sel: -1, idle: 0, pd: null, gh: [], pa: [], tx: [], bm: [], sh: 0, cs: 0, ox: 0, oy: 0, w: 0, h: 0, dpr: 1, spr: new Map() };
setEnd(null); setLv(n); push();
};
useEffect(() => { if (!lv && mapRef.current) { const el = mapRef.current.querySelector("[data-cur]"); if (el) el.scrollIntoView({ block: "center" }); } }, [lv, active]);
useEffect(() => {
if (!lv || !active) return;
let raf = 0, last = performance.now();
const apply = (g: SgG, r: SgRes) => {
g.score += r.score; r.got.forEach((q, k) => { g.got[k] += q; });
g.L.goals.forEach((go, j) => { const d = go.t < 6 ? r.got[go.t] : go.t === 6 ? r.weeds : r.crates; g.need[j] = Math.max(0, g.need[j] - d); });
let sx = 0, sy = 0;
for (const p of r.pops) {
g.gh.push({ ...p, l: 0.26 }); sx += p.x; sy += p.y;
if (g.pa.length < 320) for (let j = 0; j < 5; j++) { const a = Math.random() * 6.28, v = 1.5 + Math.random() * 3.5; g.pa.push({ x: p.x + 0.5, y: p.y + 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2.5, l: 0.55 + Math.random() * 0.3, c: p.k < 6 ? SG_TC[p.k] : "#a86b32" }); }
}
for (const f of r.fx) g.bm.push({ ...f, l: f.t >= 10 ? 0.7 : f.t >= 5 ? 0.9 : 0.6, seed: Math.random() * 99 });
const kinds = new Set(r.fx.map((f) => f.t)), call = (s: string, y: number) => g.tx.push({ x: 4, y, s, l: 1.4, big: true });
if (kinds.has(7)) call("REGNBÅGSVÅG!", 2.4); else if (kinds.has(5)) call("SUPERKOMBO!", 2.4); else if (kinds.has(4) || kinds.has(6)) call("SOLKULA!", 2.4); else if (kinds.has(3)) call("SKÖRDEBOMB!", 2.4); else if (kinds.has(1) || kinds.has(2)) call("KRAFTSTRÅLE!", 2.4);
const nsp = r.fx.filter((f) => f.t <= 4).length; if (nsp >= 2) call("KEDJA ×" + nsp + "!", 5.4);
for (const s of r.mk) g.tx.push({ x: 4, y: 6.6, s: s === 4 ? "Solkula skapad!" : s === 3 ? "Skördebomb skapad!" : "Randig kraftbit!", l: 1.2 });
g.sh = Math.max(g.sh, kinds.has(7) ? 0.8 : kinds.has(5) || kinds.has(6) ? 0.6 : kinds.has(4) || kinds.has(3) ? 0.4 : kinds.has(1) || kinds.has(2) ? 0.18 : 0);
const pal = ["#ffd93d", "#ff6b6b", "#6bcB77", "#4d96ff", "#ff9f1c", "#ffffff", "#c77dff"];
for (const f of r.fx) { if (f.t >= 10 || g.pa.length > 420) continue; const n = f.t >= 4 ? 34 : f.t === 3 ? 26 : 14; for (let j = 0; j < n; j++) { const a = Math.random() * 6.28, v = 2.5 + Math.random() * (f.t >= 3 ? 7 : 4); g.pa.push({ x: f.x + 0.5, y: f.y + 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, l: 0.6 + Math.random() * 0.5, c: f.t === 3 ? ["#ff9f1c", "#ffd93d", "#ff5e3a"][j % 3] : pal[j % pal.length] }); } }
if (r.pops.length) g.tx.push({ x: sx / r.pops.length + 0.5, y: sy / r.pops.length + 0.5, s: "+" + r.score + (r.score >= 400 ? "!" : ""), l: 1.1, big: r.score >= 600 });
push();
};
const endTurn = (g: SgG) => {
g.mult = 1;
if (g.need.every((v) => v <= 0)) {
const bonus = g.moves * 100; g.score += bonus;
for (let k = 0; k < Math.min(g.moves, 14); k++) { const X = Math.random() * 8, Y = Math.random() * 8; g.bm.push({ x: X - 0.5, y: Y - 0.5, t: 13, l: 0.6 + k * 0.06, seed: k }); for (let j = 0; j < 12; j++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 4; g.pa.push({ x: X, y: Y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, l: 0.8 + k * 0.05, c: ["#ffd93d", "#ff6b6b", "#4d96ff", "#6bcb77"][j % 4] }); } }
if (g.moves) g.tx.push({ x: 4, y: 5.4, s: "Bonusdrag!", l: 1.6, big: true });
g.tx.push({ x: 4, y: 3.6, s: bonus ? "Bonus +" + bonus : "Klart!", l: 1.6, big: true });
const st = g.score >= g.L.s3 ? 3 : g.score >= g.L.s2 ? 2 : 1; g.ph = "end";
const rw = win.current(g.L.n, st, g.got), sc = g.score;
setTimeout(() => setEnd({ win: true, st, score: sc, rw }), 900);
} else if (g.moves <= 0) { g.ph = "end"; setTimeout(() => setEnd({ win: false, st: 0, score: g.score }), 500); }
else { if (!sgFindMove(g.b)) { sgShuffle(g.b); g.tx.push({ x: 4, y: 4, s: "Blandar om!", l: 1.3, big: true }); } g.ph = "idle"; }
push();
};
const step = (g: SgG, dt: number) => {
const b = g.b; let settled = true;
for (let i = 0; i < 64; i++) {
const t = b.g[i]; if (!t) continue; const x = i % 8, y = (i / 8) | 0;
if (t.fx !== x) { const d = x - t.fx, s = 9 * dt; t.fx = Math.abs(d) <= s ? x : t.fx + Math.sign(d) * s; }
if (t.fy !== y) {
if (t.fy < y && Math.abs(t.fx - x) < 0.01 && g.ph !== "swap" && g.ph !== "settle2") { t.vy += 60 * dt; t.fy = Math.min(y, t.fy + Math.max(t.vy, 5) * dt); }
else { const d = y - t.fy, s = 9 * dt; t.fy = Math.abs(d) <= s ? y : t.fy + Math.sign(d) * s; }
if (t.fy === y) t.vy = 0;
}
if (t.fx !== x || t.fy !== y) settled = false;
}
g.gh = g.gh.filter((e) => (e.l -= dt) > 0);
g.pa = g.pa.filter((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 9 * dt; return (p.l -= dt) > 0; });
g.tx = g.tx.filter((e) => { e.y -= dt * 0.8; return (e.l -= dt) > 0; });
g.bm = g.bm.filter((e) => (e.l -= dt) > 0); g.sh = Math.max(0, g.sh - dt * 1.3);
g.idle += dt;
if (g.ph === "pop") { g.t -= dt; if (g.t <= 0) { sgFall(b); g.ph = "fall"; } }
else if (settled) {
if (g.ph === "swap") {
const [a, c] = g.sw, r = sgCombo(b, a, c) || sgResolve(b, [a, c], 1);
if (!r) { sgSwap(b, a, c); g.ph = "settle2"; } else { g.moves--; apply(g, r); g.ph = "pop"; g.t = 0.22; }
} else if (g.ph === "fall") {
g.mult++; const r = sgResolve(b, [], g.mult);
if (r) { apply(g, r); g.ph = "pop"; g.t = 0.2; const ch = SG_CHEER[Math.min(5, g.mult)]; if (ch) g.tx.push({ x: 4, y: 2.2, s: ch, l: 1.1, big: true }); } else endTurn(g);
} else if (g.ph === "settle" || g.ph === "settle2") g.ph = "idle";
}
};
const draw = (g: SgG, time: number) => {
const c = cv.current, w = wrap.current; if (!c || !w) return;
const W = w.clientWidth, H = w.clientHeight;
if (W !== g.w || H !== g.h) {
g.w = W; g.h = H; g.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
c.width = Math.round(W * g.dpr); c.height = Math.round(H * g.dpr);
const S = Math.max(160, Math.min(W - 20, H - 20, 760)); g.cs = S / 8; g.ox = (W - S) / 2; g.oy = (H - S) / 2; g.spr.clear();
}
const x = c.getContext("2d")!, cs = g.cs, S = cs * 8, ox = g.ox, oy = g.oy, ps = Math.round(cs * g.dpr * 1.1);
x.setTransform(g.dpr, 0, 0, g.dpr, 0, 0); x.clearRect(0, 0, W, H);
if (g.sh > 0) x.translate(Math.sin(time * 87) * g.sh * cs * 0.13, Math.cos(time * 71) * g.sh * cs * 0.11);
x.shadowColor = "rgba(150,80,10,.35)"; x.shadowBlur = 22; x.shadowOffsetY = 7;
const fr = x.createLinearGradient(0, oy - 12, 0, oy + S + 12); fr.addColorStop(0, "#f6c26b"); fr.addColorStop(1, "#d98b3a");
sgRR(x, ox - 12, oy - 12, S + 24, S + 24, 24); x.fillStyle = fr; x.fill(); x.shadowColor = "transparent";
sgRR(x, ox - 6, oy - 6, S + 12, S + 12, 18); x.fillStyle = "#ffe7a8"; x.fill();
x.strokeStyle = "rgba(255,255,255,.7)"; x.lineWidth = 2; sgRR(x, ox - 11, oy - 11, S + 22, S + 22, 23); x.stroke();
sgRR(x, ox, oy, S, S, 13); x.fillStyle = "#fffbef"; x.fill();
x.save(); sgRR(x, ox, oy, S, S, 13); x.clip();
for (let i = 0; i < 64; i++) {
const X = ox + (i % 8) * cs, Y = oy + ((i / 8) | 0) * cs;
x.fillStyle = ((i % 8) + ((i / 8) | 0)) % 2 ? "#fff1c4" : "#eafbd6"; sgRR(x, X + 1.5, Y + 1.5, cs - 3, cs - 3, cs * 0.2); x.fill();
if (g.b.weed[i] > 0) { x.fillStyle = "#7cc35a"; sgRR(x, X + 2, Y + 2, cs - 4, cs - 4, cs * 0.18); x.fill(); x.globalAlpha = 0.9; x.drawImage(sgSprite(g.spr, "ograt", ps), X, Y + cs * 0.1, cs, cs); x.globalAlpha = 1; }
}
const tile = (k: number, sp: number, hp: number, cx: number, cy: number, sc: number) => {
const s = cs * sc, x0 = cx - s / 2, y0 = cy - s / 2;
if (k === 6) x.drawImage(sgSprite(g.spr, hp > 1 ? "lada2" : "lada", ps), x0, y0, s, s);
else if (sp === 4 || k === 7) {
const rb = ["#ff5e5e", "#ffb13d", "#ffe14d", "#5fd068", "#4da3ff", "#b06bff"];
x.save(); x.translate(cx, cy); x.globalCompositeOperation = "lighter"; x.fillStyle = sgGlow(x, s * 0.62, "rgba(255,230,120,.75)"); x.beginPath(); x.arc(0, 0, s * 0.62, 0, 7); x.fill(); x.globalCompositeOperation = "source-over";
x.lineWidth = s * 0.07; for (let j = 0; j < 6; j++) { x.strokeStyle = rb[j]; x.beginPath(); x.arc(0, 0, s * 0.46, time * 2.2 + j * 1.047, time * 2.2 + j * 1.047 + 0.9); x.stroke(); }
x.rotate(time * 0.9); x.drawImage(sgSprite(g.spr, "sol", ps), -s / 2, -s / 2, s, s);
for (let j = 0; j < 4; j++) { const a = -time * 3 + j * 1.57, rr = s * 0.4; sgStar(x, Math.cos(a) * rr, Math.sin(a) * rr, s * 0.09, "#fff"); }
x.restore(); }
else {
const key = SG_TK[k];
if (sp === 3) { const pu = 0.5 + 0.5 * Math.sin(time * 6); x.fillStyle = sgGlow(x, s * (0.55 + pu * 0.1), "rgba(255," + (120 + pu * 60) + ",40,.8)", cx, cy); x.beginPath(); x.arc(cx, cy, s * (0.55 + pu * 0.1), 0, 7); x.fill(); x.drawImage(sgSprite(g.spr, "korg", ps), x0, y0 + s * 0.06, s, s); sgStar(x, cx + s * 0.32, cy - s * 0.36, s * (0.08 + pu * 0.05), "#fff3a0"); x.drawImage(sgSprite(g.spr, key, ps), x0 + s * 0.18, y0 - s * 0.06, s * 0.64, s * 0.64); }
else x.drawImage(sgSprite(g.spr, key, ps), x0, y0, s, s);
if (sp === 1 || sp === 2) {
x.save(); x.beginPath(); x.arc(cx, cy, s * 0.37, 0, 7); x.clip(); x.fillStyle = "rgba(255,255,255,.82)";
for (let j = -1; j <= 1; j++) { if (sp === 1) x.fillRect(x0, cy + j * s * 0.21 - s * 0.045, s, s * 0.09); else x.fillRect(cx + j * s * 0.21 - s * 0.045, y0, s * 0.09, s); }
x.restore(); x.strokeStyle = "rgba(255,255,255," + (0.55 + 0.35 * Math.sin(time * 6)) + ")"; x.lineWidth = 2.5; x.beginPath(); x.arc(cx, cy, s * 0.44, 0, 7); x.stroke();
}
}
};
const hint = g.ph === "idle" && g.idle > 5 ? sgFindMove(g.b) : null;
for (let i = 0; i < 64; i++) {
const t = g.b.g[i]; if (!t) continue;
const cx = ox + (t.fx + 0.5) * cs, cy = oy + (t.fy + 0.5) * cs;
let sc = 1;
if (g.sel === i) { sc = 1.1 + 0.04 * Math.sin(time * 8); x.fillStyle = "rgba(255,255,255,.75)"; sgRR(x, cx - cs * 0.47, cy - cs * 0.47, cs * 0.94, cs * 0.94, cs * 0.22); x.fill(); }
if (hint && (hint[0] === i || hint[1] === i)) sc = 1 + 0.08 * Math.abs(Math.sin(time * 4));
tile(t.k, t.sp, t.hp, cx, cy, sc);
}
for (let i = 0; i < 64; i++) { const tw = (time * 0.8 + sgHash2(i, 7) * 10) % 4; if (tw < 0.5 && g.b.g[i] && g.b.g[i]!.k < 6) { const a = Math.sin((tw / 0.5) * Math.PI); sgStar(x, ox + (i % 8 + 0.72) * cs, oy + (((i / 8) | 0) + 0.25) * cs, cs * 0.12 * a, "rgba(255,255,255," + a.toFixed(2) + ")"); } }
for (const e of g.gh) { x.globalAlpha = Math.max(0, e.l / 0.26); tile(e.k, e.sp, 1, ox + (e.x + 0.5) * cs, oy + (e.y + 0.5) * cs, 1 + (1 - e.l / 0.26) * 0.45); x.globalAlpha = 1; }
x.restore();
for (const e of g.bm) {
const L0 = e.t >= 10 ? 0.7 : e.t >= 5 ? 0.9 : 0.6, pr = Math.max(0, Math.min(1, 1 - e.l / L0)), a = Math.min(1, e.l / 0.3), cx = ox + (e.x + 0.5) * cs, cy = oy + (e.y + 0.5) * cs;
x.save(); x.globalCompositeOperation = "lighter"; x.globalAlpha = a;
const beam = (h: boolean, c: number) => { const w = cs * (0.95 - 0.4 * pr); const gr = h ? x.createLinearGradient(0, c - w / 2, 0, c + w / 2) : x.createLinearGradient(c - w / 2, 0, c + w / 2, 0); gr.addColorStop(0, "rgba(255,200,60,0)"); gr.addColorStop(0.35, "rgba(255,210,80,.75)"); gr.addColorStop(0.5, "rgba(255,255,255,1)"); gr.addColorStop(0.65, "rgba(255,210,80,.75)"); gr.addColorStop(1, "rgba(255,200,60,0)"); x.fillStyle = gr; if (h) x.fillRect(ox - cs, c - w / 2, S + 2 * cs, w); else x.fillRect(c - w / 2, oy - cs, w, S + 2 * cs); };
const ring = (r: number, col: string, lw: number) => { if (r <= 0 || lw <= 0) return; x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); };
if (e.t === 1) beam(true, cy); else if (e.t === 2) beam(false, cx);
else if (e.t === 3) { x.fillStyle = sgGlow(x, cs * (0.8 + pr * 1.4), "rgba(255,150,40,.95)", cx, cy); x.beginPath(); x.arc(cx, cy, cs * (0.8 + pr * 1.4), 0, 7); x.fill(); ring(cs * (0.4 + pr * 2), "rgba(255,240,180,.9)", cs * 0.18 * a); }
else if (e.t === 4 || e.t === 6) { if (e.to) { x.lineWidth = cs * 0.07; for (const j of e.to) { const tx = ox + (j % 8 + 0.5) * cs, ty = oy + (((j / 8) | 0) + 0.5) * cs; x.strokeStyle = (j + Math.floor(e.l * 20)) % 2 ? "rgba(140,220,255,.9)" : "rgba(255,240,140,.95)"; x.beginPath(); x.moveTo(cx, cy); for (let s2 = 1; s2 < 5; s2++) { const q = s2 / 5; x.lineTo(cx + (tx - cx) * q + (sgHash2(j, s2, Math.floor(e.l * 24)) - 0.5) * cs * 0.5, cy + (ty - cy) * q + (sgHash2(s2, j, Math.floor(e.l * 24)) - 0.5) * cs * 0.5); } x.lineTo(tx, ty); x.stroke(); x.fillStyle = sgGlow(x, cs * 0.45, "rgba(255,255,220,.9)", tx, ty); x.fillRect(tx - cs * 0.45, ty - cs * 0.45, cs * 0.9, cs * 0.9); } } ring(cs * (0.3 + pr * 3.5), "rgba(255,230,120,.9)", cs * 0.2 * a); }
else if (e.t === 5) { beam(true, cy); beam(false, cx); ring(cs * (0.5 + pr * 5), "rgba(255,255,255,.9)", cs * 0.25 * a); ring(cs * (0.3 + pr * 4), "rgba(255,170,60,.8)", cs * 0.2 * a); }
else if (e.t === 7) { const rb = ["#ff5e5e", "#ffb13d", "#ffe14d", "#5fd068", "#4da3ff", "#b06bff"]; rb.forEach((c, j) => ring(cs * (0.3 + pr * 9 - j * 0.6), c, cs * 0.35 * a)); }
else if (e.t >= 10) { const sc2 = 1 + pr * 1.6; x.fillStyle = sgGlow(x, cs * 0.7 * sc2, e.t === 14 ? "rgba(255,240,140,.9)" : e.t === 13 ? "rgba(255,170,60,.9)" : "rgba(255,255,255,.9)", cx, cy); x.beginPath(); x.arc(cx, cy, cs * 0.7 * sc2, 0, 7); x.fill(); for (let j = 0; j < 6; j++) { const an = j * 1.047 + pr * 2; sgStar(x, cx + Math.cos(an) * cs * 0.6 * sc2, cy + Math.sin(an) * cs * 0.6 * sc2, cs * 0.14 * a, "#fff"); } }
x.restore();
}
for (const p of g.pa) { x.globalAlpha = Math.min(1, p.l * 2); x.fillStyle = p.c; x.beginPath(); x.arc(ox + p.x * cs, oy + p.y * cs, cs * 0.07, 0, 7); x.fill(); }
x.globalAlpha = 1; x.textAlign = "center"; x.lineJoin = "round";
for (const e of g.tx) {
x.globalAlpha = Math.min(1, e.l * 2); x.font = "900 " + Math.round(cs * (e.big ? 0.62 : 0.4)) + "px system-ui, sans-serif";
x.lineWidth = cs * 0.1; x.strokeStyle = "#7a3a10"; x.fillStyle = e.big ? "#ffe14d" : "#fff";
x.strokeText(e.s, ox + e.x * cs, oy + e.y * cs); x.fillText(e.s, ox + e.x * cs, oy + e.y * cs);
}
x.globalAlpha = 1;
};
const loop = (ts: number) => { const g = G.current; if (g) { step(g, Math.min(0.05, (ts - last) / 1000)); draw(g, ts / 1000); } last = ts; raf = requestAnimationFrame(loop); };
raf = requestAnimationFrame(loop);
return () => cancelAnimationFrame(raf);
}, [lv, active]);
const cell = (cx: number, cy: number) => {
const g = G.current, c = cv.current; if (!g || !c) return -1;
const r = c.getBoundingClientRect(), X = Math.floor((cx - r.left - g.ox) / g.cs), Y = Math.floor((cy - r.top - g.oy) / g.cs);
return X >= 0 && X < 8 && Y >= 0 && Y < 8 ? Y * 8 + X : -1;
};
const trySwap = (a: number, c: number) => {
const g = G.current; if (!g || g.ph !== "idle" || c < 0 || c > 63) return;
if (!(Math.abs(a - c) === 8 || (Math.abs(a - c) === 1 && ((a / 8) | 0) === ((c / 8) | 0)))) return;
const A = g.b.g[a], C = g.b.g[c]; if (!A || !C || A.k === 6 || C.k === 6) return;
sgSwap(g.b, a, c); g.sw = [a, c]; g.ph = "swap"; g.sel = -1; g.idle = 0;
};
const down = (cx: number, cy: number) => { const g = G.current, i = cell(cx, cy); if (g && i >= 0) g.pd = { i, x: cx, y: cy }; };
const move = (cx: number, cy: number) => {
const g = G.current; if (!g || !g.pd) return;
const dx = cx - g.pd.x, dy = cy - g.pd.y; if (Math.max(Math.abs(dx), Math.abs(dy)) < g.cs * 0.35) return;
const i = g.pd.i, x = i % 8; g.pd = null;
const j = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? (x < 7 ? i + 1 : -1) : x > 0 ? i - 1 : -1) : dy > 0 ? i + 8 : i - 8;
trySwap(i, j);
};
const up = () => {
const g = G.current; if (!g || !g.pd) return; const i = g.pd.i; g.pd = null; if (g.ph !== "idle") return;
if (g.sel >= 0 && g.sel !== i) { const s = g.sel; g.sel = -1; const adj = Math.abs(s - i) === 8 || (Math.abs(s - i) === 1 && ((s / 8) | 0) === ((i / 8) | 0)); if (adj) trySwap(s, i); else g.sel = i; }
else g.sel = g.sel === i ? -1 : i;
};
const card: CSSProperties = { background: "#fff8e8", borderRadius: 16, boxShadow: "0 4px 0 rgba(120,70,20,.18)", border: "2px solid #f0d9a8" };
const goalIcon = (t: number) => (t < 6 ? SG_TK[t] : t === 6 ? "ograt" : "lada");
if (!lv) {
const unl = best.length + 1;
return (
<div ref={mapRef} style={{ position: "absolute", inset: 0, overflowY: "auto", touchAction: "pan-y", background: "radial-gradient(circle at 85% 4%,#fffbd0 0,#fff3a0 30px,rgba(255,236,140,0) 110px),linear-gradient(#8fdcff,#d4f5ff 18%,#c9f2a0 40%,#9fe07a 70%,#86d35e)", WebkitOverflowScrolling: "touch" } as CSSProperties}>
<div style={{ ...card, margin: "14px auto 6px", maxWidth: 420, width: "calc(100% - 28px)", padding: "12px 14px", display: "flex", gap: 12, alignItems: "center" }}>
<SgIcon k="jordgubbe" s={46} />
<div style={{ flex: 1 }}>
<div style={{ fontWeight: 900, fontSize: 21, color: "#7a3a10" }}>Skördepussel</div>
<div style={{ fontSize: 13, color: "#6b5030", fontWeight: 600 }}>Matcha tre i rad! 4 i rad = Randig kraftbit · L/T = Skördebomb · 5 i rad = Solkula. Byt två bonusbitar för superkombo!</div>
</div>
</div>
<div style={{ maxWidth: 420, margin: "0 auto", padding: "8px 0 40px", position: "relative" }}>
{Array.from({ length: SG_LEVELS }, (_, i) => {
const n = i + 1, st = best[i] || 0, open = n <= unl, cur = n === unl, off = Math.sin(i * 0.85) * 34;
return (
<div key={n} style={{ display: "flex", justifyContent: "center", height: 84, transform: "translateX(" + off + "%)" }}>
<button type="button" data-cur={cur ? 1 : undefined} disabled={!open} onClick={() => start(n)} style={{ width: 66, height: 66, borderRadius: 33, border: "4px solid #fff", cursor: open ? "pointer" : "default", fontFamily: "inherit", fontWeight: 900, fontSize: 24, color: "#fff", textShadow: "0 2px 0 rgba(0,0,0,.25)", position: "relative", boxShadow: "0 5px 0 rgba(60,40,10,.25)", background: !open ? "linear-gradient(#d9d2c4,#b5ac9c)" : cur ? "linear-gradient(#ff7a8a,#e0283f)" : "linear-gradient(#ffd75a,#f0a821)", animation: cur ? "sgPulse 1.4s ease-in-out infinite" : undefined }}>
{open ? n : <svg viewBox="0 0 24 24" width="24" height="24" style={{ display: "block", margin: "auto" }}><path d="M7 11V8a5 5 0 0 1 10 0v3" stroke="#fff" strokeWidth="2.5" fill="none" /><rect x="5" y="11" width="14" height="10" rx="2.5" fill="#fff" /></svg>}
{st > 0 && <span style={{ position: "absolute", bottom: -14, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 1 }}>{[1, 2, 3].map((s) => <span key={s} style={{ opacity: s <= st ? 1 : 0.3 }}><SgIcon k="stjarna" s={17} /></span>)}</span>}
</button>
</div>
);
})}
</div>
</div>
);
}
const L = sgLevel(lv), sc = hud ? hud.score : 0;
return (
<div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", background: "radial-gradient(circle at 88% 6%,#fffbd0 0,#fff3a0 34px,rgba(255,236,140,.55) 60px,rgba(255,236,140,0) 120px),radial-gradient(ellipse at 15% 100%,#ffd6e8 0,rgba(255,214,232,0) 40%),linear-gradient(#7fd3ff 0%,#bdeaff 26%,#e6f9c4 50%,#b4ea8a 78%,#8fdc66 100%)" }}>
<div style={{ display: "flex", gap: 8, alignItems: "stretch", padding: "10px 10px 4px", maxWidth: 760, width: "100%", margin: "0 auto", boxSizing: "border-box" }}>
<button type="button" onClick={() => { setLv(0); setEnd(null); }} style={{ ...sgBtn("#fff8e8", "#7a3a10"), padding: "6px 10px", fontSize: 14 }}>‹ Nivåer</button>
<div style={{ ...card, flex: 1, display: "flex", alignItems: "center", gap: 8, padding: "4px 10px", minWidth: 0 }}>
<div style={{ fontWeight: 900, color: "#7a3a10", fontSize: 14, whiteSpace: "nowrap" }}>Nivå {lv}</div>
<div style={{ display: "flex", gap: 8, flex: 1, justifyContent: "center", flexWrap: "wrap" }}>
{L.goals.map((go, j) => { const left = hud ? hud.need[j] : go.n; return (
<div key={j} style={{ display: "flex", alignItems: "center", gap: 2, fontWeight: 900, fontSize: 15, color: left ? "#5a3a14" : "#2f8f2a" }}><SgIcon k={goalIcon(go.t)} s={26} />{left ? left : "✓"}</div>); })}
</div>
</div>
<div style={{ ...card, width: 58, textAlign: "center", padding: "3px 0", background: "#fff3c4" }}>
<div style={{ fontSize: 10, fontWeight: 800, color: "#8a5a2b" }}>DRAG</div>
<div style={{ fontSize: 22, fontWeight: 900, color: hud && hud.moves <= 5 ? "#e0283f" : "#7a3a10", lineHeight: "24px" }}>{hud ? hud.moves : L.moves}</div>
</div>
</div>
<div style={{ padding: "2px 14px 0", maxWidth: 760, width: "100%", margin: "0 auto", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 8 }}>
<div style={{ fontWeight: 900, color: "#fff", textShadow: "0 1px 2px rgba(0,0,0,.35)", fontSize: 15, minWidth: 64 }}>{sc}</div>
<div style={{ flex: 1, height: 12, borderRadius: 6, background: "rgba(0,0,0,.18)", position: "relative" }}>
<div style={{ width: Math.min(100, (sc / L.s3) * 100) + "%", height: "100%", borderRadius: 6, background: "linear-gradient(90deg,#ffe14d,#ff9f1c,#ff5e8a)", boxShadow: "0 0 10px rgba(255,200,60,.9)", transition: "width .3s" }} />
{[L.s2 / L.s3, 1].map((p, j) => <div key={j} style={{ position: "absolute", left: "calc(" + p * 100 + "% - 9px)", top: -4 }}><SgIcon k="stjarna" s={18} /></div>)}
</div>
</div>
<div ref={wrap} style={{ flex: 1, position: "relative", minHeight: 0 }}>
<canvas ref={cv} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none" }}
onPointerDown={(e) => down(e.clientX, e.clientY)} onPointerMove={(e) => move(e.clientX, e.clientY)} onPointerUp={up} onPointerCancel={() => { const g = G.current; if (g) g.pd = null; }} />
</div>
{end && (
<div style={{ position: "absolute", inset: 0, background: "rgba(40,20,5,.5)", display: "grid", placeItems: "center", padding: 18 }}>
<div style={{ ...card, width: "100%", maxWidth: 340, padding: 20, textAlign: "center", animation: "sgPop .35s ease-out" }}>
<div style={{ fontWeight: 900, fontSize: 26, color: end.win ? "#2f8f2a" : "#c0392b" }}>{end.win ? "Nivå klarad!" : "Slut på drag"}</div>
{end.win && <div style={{ display: "flex", justifyContent: "center", gap: 4, margin: "10px 0" }}>{[1, 2, 3].map((s) => <div key={s} style={{ opacity: s <= end.st ? 1 : 0.25, transform: s === 2 ? "translateY(-8px)" : undefined }}><SgIcon k="stjarna" s={54} /></div>)}</div>}
<div style={{ fontWeight: 800, color: "#6b5030", margin: "6px 0 10px" }}>Poäng: {end.score}</div>
{end.rw && (
<div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 14 }}>
{([["mynt", end.rw.c], ["stjarna", end.rw.s], ["fro", end.rw.f], ["boost", end.rw.b]] as [string, number][]).concat(end.rw.g).filter((e) => e[1] > 0).map(([k, q]) => (
<div key={k} style={{ display: "flex", alignItems: "center", gap: 3, background: "#fff", borderRadius: 12, padding: "3px 8px 3px 4px", fontWeight: 900, color: "#5a3a14", border: "1.5px solid #f0d9a8" }}><SgIcon k={k} s={24} />+{q}</div>
))}
</div>
)}
{!end.win && <div style={{ fontSize: 14, color: "#6b5030", marginBottom: 14, fontWeight: 600 }}>Nästan! Försök igen så klarar du det.</div>}
<div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
{end.win && lv < SG_LEVELS && <button type="button" style={sgBtn("linear-gradient(#ff7a8a,#e0283f)")} onClick={() => start(lv + 1)}>Nästa nivå</button>}
{!end.win && <button type="button" style={sgBtn("linear-gradient(#ff7a8a,#e0283f)")} onClick={() => start(lv)}>Försök igen</button>}
<button type="button" style={sgBtn("linear-gradient(#7ed957,#3f9e2f)")} onClick={() => { setLv(0); setEnd(null); props.toFarm(); }}>Till gården</button>
</div>
</div>
</div>
)}
</div>
);
}


/* ---------- Stor gård: fritt byggbar, isometrisk ---------- */
type SgOrder = { id: number; w: number; it: [string, number][]; c: number; x: number };
type SgO = { id: number; k: string; x: number; y: number; c: string; t: number; j: number };
type SgSave = { v: 2; coins: number; stars: number; xp: number; boost: number; seeds: number; inv: Record<string, number>; objs: SgO[]; ord: SgOrder[]; best: number[]; oid: number; nid: number; exp: number };
const SG_KEY = "skordegarden-v1", SG_N = 28;
const sgNeed = (l: number) => 40 * (l - 1) * l;
const sgLvl = (xp: number) => { let l = 1; while (xp >= sgNeed(l + 1)) l++; return l; };
function sgHash(s: string) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
Object.assign(SG_IT, { tryffel: ["Tryffel", 26], getost: ["Getost", 22], saft: ["Bärsaft", 30] });
Object.assign(SG_IC, {
tryffel: [["M9 25C5 20 8 13 14 13C15 7 24 6 27 11C34 11 36 20 31 24C30 31 20 33 16 29C12 31 8 29 9 25Z", "#4a3326"], ["M14 20Q19 16 24 20M18 25Q22 22 27 25", "#7a5a40", 1.6], [sgE(15, 17, 2, 1.4), "#fff", 0, 0.25]],
getost: [["M6 30L34 30L34 18L6 24Z", "#fff6dc"], ["M6 24L34 18L26 12Z", "#fffdf4"], ["M6 30H34V33H6Z", "#e8d9b0"], [sgC(13, 27, 1.6) + sgC(22, 25.5, 2) + sgC(29, 26.5, 1.4), "#e8d9b0"]],
saft: [["M12 12H28V34A3 3 0 0 1 25 37H15A3 3 0 0 1 12 34Z", "#e9f4fb"], ["M13.5 20H26.5V33.5A2 2 0 0 1 24.5 35.5H15.5A2 2 0 0 1 13.5 33.5Z", "#c8324f"], ["M14 6H26V13H14Z", "#d9a441"], [sgE(16, 26, 1.3, 4), "#fff", 0, 0.5]],
gris: [["M30 8Q36 6 33 13", "#e88a9a", 2], ["M6 12L8 4L13 9Z M17 9L23 4L24 12Z", "#f2a0ad"], ["M4 18C4 8 28 7 30 17C31 25 24 29 16 29C8 29 4 25 4 18Z", "#f6aebb"], [sgE(6, 19, 4.5, 4), "#ee8fa0"], [sgC(4.6, 19, 1) + sgC(7.4, 19, 1), "#b5566a"], [sgC(12, 15, 1.3), "#222"], ["M10 29V33M22 29V33", "#e08a9a", 2.6]],
get: [["M23 6Q27 0 30 3Q28 7 24 8Z M18 6Q16 1 13 3", "#d8c9a8", 2.2], ["M8 12Q4 10 3 14Q6 16 9 15Z", "#cfc3ad"], ["M8 14C8 7 24 7 25 14V22C25 28 9 28 8 22Z", "#ece4d6"], ["M8 27V34M13 28V34M20 28V34M24 27V34", "#bfb39c", 2.4], ["M25 14L29 10", "#ece4d6", 3], ["M14 30L15 35", "#e8e0d0", 2], [sgC(12, 14, 1.2), "#222"], ["M11 8L9 4", "#cfc3ad", 1.6]],
hast: [["M26 8Q34 12 31 26", "#4a2f1c", 3.4], ["M8 6L10 0L13 6ZM15 5L18 0L19 6Z", "#7a4a26"], ["M6 12C4 16 6 19 10 18L16 14L18 10C22 6 30 8 30 16V24C30 28 10 29 8 24Z", "#9a6234"], ["M9 27V35M15 27V35M24 27V35M28 26V35", "#8a5528", 3], ["M8 4Q14 2 17 8L14 12L10 9Z", "#4a2f1c"], [sgC(6.5, 15, 1), "#222"], [sgC(12, 9, 1.2), "#222"]],
aker: [["M3 12L20 4L37 12L20 20Z", "#9a6438"], ["M3 12L20 20V34L3 26Z", "#7a4a26"], ["M37 12L20 20V34L37 26Z", "#8a552c"], ["M8 12L24 19M13 9.5L29 16.5M18 7L34 14", "#6d4323", 1.4]],
hage: [["M4 30L20 22L36 30", "#e8d7b4", 2.4], ["M4 14V31M20 6V23M36 14V31M20 39V23", "#f6ead2", 3], ["M4 18L20 10L36 18M4 25L20 33L36 25", "#f6ead2", 2.2]],
saftpress: [["M6 34L20 27L34 34L20 40Z", "#000", 0, 0.12], ["M7 16L20 10L33 16V32L20 38L7 32Z", "#e8b04a"], ["M20 10L33 16V32L20 38Z", "#cf9433"], ["M5 16L20 8L35 16L20 24Z", "#c8372d"], ["M14 20H26V27H14Z", "#8a2a22"], [sgC(20, 30, 3), "#c8324f"]],
grusvag: [["M3 20L20 12L37 20L20 28Z", "#d8c49c"], [sgC(14, 19, 1.5) + sgC(24, 21, 1.3) + sgC(20, 17, 1.1) + sgC(27, 18, 1), "#b39d76"]],
staket: [["M8 8V30M20 4V26M32 8V30", "#f6ead2", 3.4], ["M6 14L34 14M6 22L34 22", "#e8d7b4", 2.4]],
appeltrad: [["M18 38V24", "#7a4f24", 4], [sgC(20, 18, 13) + sgC(11, 22, 8) + sgC(29, 22, 8), "#3f8f3a"], [sgC(15, 13, 6), "#5fb84a"], [sgC(14, 22, 2.4) + sgC(25, 19, 2.4) + sgC(21, 26, 2.4), "#e0312f"]],
blomlada: [["M6 22H34L31 36H9Z", "#a0522d"], [sgC(12, 18, 4) + sgC(28, 17, 4), "#ff6fa0"], [sgC(20, 14, 4.5), "#ffd23a"], [sgC(16, 21, 3.5) + sgC(24, 20, 3.5), "#8a7bff"]],
brunn: [["M9 22H31V34H9Z", "#9aa3ad"], ["M6 12L20 3L34 12Z", "#b0442f"], ["M10 12V23M30 12V23", "#7a4f24", 2.6], [sgE(20, 22, 9, 3), "#3a6d8c"]],
bikupa: [["M8 30H32V24H8ZM10 24H30V18H10ZM12 18H28V12H12Z", "#f0b43a"], ["M9 12H31L28 8H12Z", "#c9852a"], [sgC(20, 27, 2), "#5a3a14"]],
dalahast: [["M6 32H34V37H6Z", "#6d4c2e"], ["M9 32V18C9 12 15 10 21 10H26L30 2C34 2 35 6 33 9V12C37 14 36 20 34 24L32 32H27V22H15V32Z", "#c62828"], ["M15 16Q20 21 26 16", "#f4d35e", 1.6]],
stang: [["M19 38V4", "#8a6a3e", 3], ["M4 14H36", "#3f8f3a", 4], [sgC(8, 22, 5.5) + sgC(32, 22, 5.5), "#3f8f3a", 0], ["M4 8L20 4L36 8", "#3f8f3a", 0]],
bank: [["M5 20L20 13L35 20L20 27Z", "#b07a3e"], ["M5 20V26L20 33V27Z", "#8a5a2b"], ["M35 20V26L20 33V27Z", "#9a6a35"], ["M7 12L22 5L35 11L20 18Z", "#c48a4a"]],
lykta: [["M18 38V12", "#3a3a3e", 3], ["M14 12H26L24 4H16Z", "#2b2b2e"], ["M16 6H24V12H16Z", "#ffd36b"], [sgC(20, 9, 7), "#ffd36b", 0, 0.3]],
damm: [[sgE(20, 22, 18, 11), "#8a7a55"], [sgE(20, 22, 15, 8.5), "#4f9fd0"], [sgE(17, 20, 7, 3), "#8fd0ee"], [sgC(27, 24, 2.5), "#4caf3a"]],
silo: [["M12 12Q20 4 28 12V36H12Z", "#d9d3c7"], ["M12 18H28M12 25H28M12 32H28", "#b8b0a2", 1.5], ["M23 12V36", "#fff", 2, 0.4]],
} as Record<string, SgL[]>);
type SgCat = "aker" | "djur" | "hage" | "hus" | "deko" | "natur";
type SgDef = { n: string; cat: SgCat; w: number; h: number; c: number; st: number; l: number };
const SG_DEF: Record<string, SgDef> = {
aker: { n: "Åker", cat: "aker", w: 1, h: 1, c: 15, st: 0, l: 1 },
hona: { n: "Höna", cat: "djur", w: 1, h: 1, c: 40, st: 0, l: 1 },
ko: { n: "Ko", cat: "djur", w: 1, h: 1, c: 140, st: 0, l: 2 },
far: { n: "Får", cat: "djur", w: 1, h: 1, c: 110, st: 0, l: 3 },
gris: { n: "Gris", cat: "djur", w: 1, h: 1, c: 170, st: 0, l: 4 },
get: { n: "Get", cat: "djur", w: 1, h: 1, c: 130, st: 0, l: 3 },
hast: { n: "Häst", cat: "djur", w: 1, h: 1, c: 220, st: 2, l: 5 },
honsgard: { n: "Hönsgård", cat: "hage", w: 3, h: 3, c: 60, st: 0, l: 1 },
kohage: { n: "Kohage", cat: "hage", w: 4, h: 3, c: 90, st: 0, l: 2 },
farhage: { n: "Fårhage", cat: "hage", w: 3, h: 3, c: 80, st: 0, l: 3 },
svinhage: { n: "Svinhage", cat: "hage", w: 3, h: 3, c: 100, st: 0, l: 4 },
gethage: { n: "Gethage", cat: "hage", w: 3, h: 3, c: 90, st: 0, l: 3 },
hasthage: { n: "Hästhage", cat: "hage", w: 4, h: 3, c: 120, st: 0, l: 5 },
kvarn: { n: "Kvarn", cat: "hus", w: 2, h: 2, c: 80, st: 2, l: 2 },
bageri: { n: "Bageri", cat: "hus", w: 2, h: 2, c: 180, st: 4, l: 3 },
mejeri: { n: "Mejeri", cat: "hus", w: 2, h: 2, c: 240, st: 5, l: 4 },
saftpress: { n: "Saftpress", cat: "hus", w: 2, h: 2, c: 150, st: 3, l: 3 },
grusvag: { n: "Grusväg", cat: "deko", w: 1, h: 1, c: 2, st: 0, l: 1 },
staket: { n: "Staket", cat: "deko", w: 1, h: 1, c: 4, st: 0, l: 1 },
appeltrad: { n: "Äppelträd", cat: "deko", w: 1, h: 1, c: 35, st: 0, l: 1 },
blomlada: { n: "Blomlåda", cat: "deko", w: 1, h: 1, c: 0, st: 1, l: 1 },
brunn: { n: "Brunn", cat: "deko", w: 1, h: 1, c: 0, st: 2, l: 1 },
bikupa: { n: "Bikupa", cat: "deko", w: 1, h: 1, c: 0, st: 2, l: 1 },
bank: { n: "Bänk", cat: "deko", w: 1, h: 1, c: 20, st: 0, l: 1 },
lykta: { n: "Lyktstolpe", cat: "deko", w: 1, h: 1, c: 25, st: 0, l: 1 },
damm: { n: "Damm", cat: "deko", w: 2, h: 2, c: 0, st: 3, l: 1 },
dalahast: { n: "Dalahäst", cat: "deko", w: 1, h: 1, c: 0, st: 4, l: 1 },
stang: { n: "Midsommarstång", cat: "deko", w: 1, h: 1, c: 0, st: 5, l: 1 },
};
const SG_ANI: Record<string, { eat: string; out: string; s: number; x: number }> = {
hona: { eat: "vete", out: "agg", s: 30, x: 2 }, ko: { eat: "majs", out: "mjolk", s: 60, x: 3 }, far: { eat: "morot", out: "ull", s: 50, x: 3 },
gris: { eat: "morot", out: "tryffel", s: 70, x: 4 }, get: { eat: "vete", out: "getost", s: 55, x: 3 }, hast: { eat: "apple", out: "", s: 0, x: 1 },
};
const SG_PROD: Record<string, SgRec[]> = {
kvarn: [{ o: "mjol", i: [["vete", 3]], s: 20, x: 3 }],
bageri: [{ o: "brod", i: [["mjol", 1], ["agg", 1]], s: 30, x: 5 }, { o: "paj", i: [["mjol", 1], ["agg", 1], ["jordgubbe", 2]], s: 45, x: 8 }],
mejeri: [{ o: "smor", i: [["mjolk", 1]], s: 25, x: 4 }, { o: "ost", i: [["mjolk", 2]], s: 40, x: 6 }],
saftpress: [{ o: "saft", i: [["jordgubbe", 2], ["blabar", 1]], s: 30, x: 5 }],
};
const sgDef = (k: string) => SG_DEF[k] || { n: k, cat: "deko" as SgCat, w: 1, h: 1, c: 0, st: 0, l: 1 };
const sgPen = (k: string) => k.endsWith("hage") || k === "honsgard";
const sgFlat = (k: string) => k === "grusvag" || sgPen(k);
const SG_EXP = [{ x0: 17, y0: 17, x1: 27, y1: 27, c: 600, st: 3, l: 4 }, { x0: 17, y0: 1, x1: 27, y1: 9, c: 400, st: 0, l: 3 }, { x0: 1, y0: 18, x1: 9, y1: 27, c: 400, st: 0, l: 3 }];
const sgLocked = (x: number, y: number, exp: number) => SG_EXP.some((e, i) => !(exp & (1 << i)) && x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1);
function sgOrder(s: SgSave): SgOrder {
const L = sgLvl(s.xp), R = Math.random, pool = SG_CROPS.filter((c) => c.l <= L).map((c) => c.k).concat(["blabar", "jordgubbe", "vete", "morot"]);
const has = (k: string) => s.objs.some((o) => o.k === k);
if (has("hona")) pool.push("agg", "agg"); if (has("ko")) pool.push("mjolk"); if (has("far")) pool.push("ull"); if (has("gris")) pool.push("tryffel"); if (has("get")) pool.push("getost");
for (const b of Object.keys(SG_PROD)) if (has(b)) SG_PROD[b].forEach((r) => pool.push(r.o));
const cnt = 1 + (R() < 0.55 ? 1 : 0) + (L >= 3 && R() < 0.35 ? 1 : 0), it: [string, number][] = [];
for (let g = 0; it.length < cnt && g < 30; g++) { const k = pool[(R() * pool.length) | 0]; if (it.some((e) => e[0] === k)) continue; it.push([k, SG_IT[k][1] >= 25 ? 1 + (R() < 0.35 ? 1 : 0) : 2 + ((R() * (2 + L / 2)) | 0)]); }
const v = it.reduce((a, [k, q]) => a + SG_IT[k][1] * q, 0);
return { id: s.oid++, w: (R() * SG_PPL.length) | 0, it, c: Math.round(v * 1.5 + 5), x: Math.round(v * 0.6 + 4) };
}
function sgFresh(): SgSave {
const n = Date.now();
const s: SgSave = { v: 2, coins: 80, stars: 0, xp: 0, boost: 1, seeds: 3, inv: { vete: 5, morot: 2 }, objs: [], ord: [], best: [], oid: 1, nid: 1, exp: 0 };
const put = (k: string, x: number, y: number, c = "", t = 0) => s.objs.push({ id: s.nid++, k, x, y, c, t, j: -1 });
put("aker", 5, 4, "vete", n - 13000); put("aker", 6, 4, "morot", n - 6000); put("aker", 5, 5); put("aker", 6, 5);
put("honsgard", 9, 4); put("hona", 10, 5); put("hona", 11, 6, "", n - 22000);
for (let y = 3; y <= 7; y++) put("grusvag", 8, y);
for (let x = 3; x <= 7; x++) put("grusvag", x, 3);
put("staket", 4, 6); put("staket", 4, 7); put("appeltrad", 12, 3); put("blomlada", 3, 4);
for (let i = 0; i < 3; i++) s.ord.push(sgOrder(s));
return s;
}
function sgMigrate(d: { coins: number; stars: number; xp: number; boost: number; seeds: number; inv: Record<string, number>; plots: { c: string; t: number }[]; an: { k: string; t: number }[]; bld: Record<string, { on: boolean; j: number; t: number }>; ord: SgOrder[]; best: number[]; deco: string[]; oid: number }): SgSave {
const s = sgFresh();
Object.assign(s, { coins: d.coins, stars: d.stars, xp: d.xp, boost: d.boost, seeds: d.seeds, inv: d.inv, best: d.best, oid: d.oid });
const put = (k: string, x: number, y: number, c = "", t = 0, j = -1) => s.objs.push({ id: s.nid++, k, x, y, c, t, j });
s.objs = s.objs.filter((o) => o.k !== "aker" && o.k !== "hona");
d.plots.forEach((p, i) => put("aker", 4 + (i % 3), 4 + Math.floor(i / 3), p.c, p.t));
d.an.forEach((a, i) => put(a.k, 10 + (i % 2), 4 + Math.floor(i / 2), "", a.t));
["kvarn", "bageri", "mejeri"].forEach((k, i) => { const b = d.bld[k]; if (b && b.on) put(k, 3 + i * 3, 9, "", b.t, b.j); });
const dk: Record<string, string> = { blomlada: "blomlada", brunn: "brunn", bikupa: "bikupa", dalahast: "dalahast", stang: "stang" };
d.deco.forEach((k, i) => { if (dk[k]) put(dk[k], 3 + i * 2, 12); });
s.ord = d.ord.length ? d.ord : s.ord;
return s;
}
function sgLoad(): SgSave {
try {
const o = JSON.parse(localStorage.getItem(SG_KEY) || "null"), d = o && o.d;
const n = (v: unknown) => typeof v === "number" && isFinite(v) && v >= 0 && v < 1e9;
if (d && o.h === sgHash("sk0rd:" + JSON.stringify(d)) && [d.coins, d.stars, d.xp, d.boost, d.seeds, d.oid].every(n) && Array.isArray(d.ord) && Array.isArray(d.best) && d.best.length <= SG_LEVELS && d.inv && typeof d.inv === "object" && Object.values(d.inv).every(n)) {
if (d.v === 2 && Array.isArray(d.objs) && d.objs.length < 900 && n(d.nid) && n(d.exp) && d.objs.every((q: SgO) => q && typeof q.k === "string" && SG_DEF[q.k] && n(q.x) && n(q.y) && q.x < SG_N && q.y < SG_N)) return d as SgSave;
if (Array.isArray(d.plots) && Array.isArray(d.an) && d.bld && Array.isArray(d.deco)) return sgMigrate(d);
}
} catch (e) { /* ny gård */ }
return sgFresh();
}
function sgStore(s: SgSave) { try { localStorage.setItem(SG_KEY, JSON.stringify({ d: s, h: sgHash("sk0rd:" + JSON.stringify(s)) })); } catch (e) { /* fullt */ } }

Object.assign(SG_IC, {
an_hona: [["M15 30L14 36M23 30L24 36", "#f5a623", 2], ["M29 15L38 6L36 20Z", "#efe2c8"], ["M20 22m-13 0a13 10.5 0 1 0 26 0a13 10.5 0 1 0 -26 0", "#fffaf0"], ["M22 23m-7 0a7 5 0 1 0 14 0a7 5 0 1 0 -14 0", "#efe3cc"], ["M10 13m-6.5 0a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0", "#fffaf0"], ["M5 8q1.5-5 4-1.5q2-5 4-.5q2.5-3 3 1.5Z", "#e53935"], ["M4 12L-1 14L4 15.5Z", "#f5a623"], ["M5 16q1 4 3 1Z", "#e53935"], ["M9 11.5m-1.3 0a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0", "#222"]],
an_ko: [["M8 26V34M15 26V34M27 26V34M33 26V34", "#6b5a4a", 3.4], ["M38 14Q44 20 41 27", "#6b5a4a", 1.6], ["M4 8H39V29A9 9 0 0 1 30 29H13A9 9 0 0 1 4 20Z", "#fff"], ["M18 8Q24 16 16 22Q11 18 13 8ZM28 19Q34 16 35 24Q29 28 26 24Z", "#3b3330"], ["M-9 3H6V20A6 6 0 0 1 0 20H-3A6 6 0 0 1 -9 14Z", "#fff"], ["M-7 3L-11 -2M4 3L8 -2", "#e6d4a8", 2.4], ["M-2 17m-7 0a7 4.6 0 1 0 14 0a7 4.6 0 1 0 -14 0", "#f4a7b0"], ["M-5 9m-1.3 0a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0M2 9m-1.3 0a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0", "#222"]],
an_far: [["M11 25V33M17 25V33M25 25V33M30 25V33", "#3b3b3b", 3], [sgC(14, 16, 8) + sgC(23, 13, 8.5) + sgC(30, 19, 7.5) + sgC(21, 22, 8) + sgC(11, 23, 6), "#f6f1e6"], [sgC(18, 14, 4) + sgC(26, 17, 3.5), "#fff", 0, 0.8], ["M4 15m-6 0a6 7.5 0 1 0 12 0a6 7.5 0 1 0 -12 0", "#3b3b3b"], ["M-1 11L-6 13M9 11L13 9", "#3b3b3b", 3], ["M2 13m-1.2 0a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0M6 13m-1.2 0a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0", "#fff"]],
} as Record<string, SgL[]>);
for (const k of ["gris", "get", "hast"]) SG_IC["an_" + k] = SG_IC[k];

/* ---------- Skog, sten, bonden och arbetare ---------- */
Object.assign(SG_IT, { tra: ["Trä", 4], sten: ["Sten", 5] });
Object.assign(SG_IC, {
tra: [["M5 27L27 16L35 20L13 31Z", "#8a5a2b"], [sgE(9, 29, 4.5, 4.5), "#c99460"], [sgE(9, 29, 2.4, 2.4), "#a8733f"], ["M9 19L29 9L35 12L15 22Z", "#9c6633"], [sgE(12, 21, 4.5, 4.5), "#d9a56b"], [sgE(12, 21, 2.2, 2.2), "#b07a44"], ["M16 26L30 19M18 17L31 11", "#6d4323", 1.2]],
sten: [["M5 31Q3 22 10 17Q14 9 23 11Q33 12 35 22Q37 31 28 33H11Q6 33 5 31Z", "#8f969e"], ["M10 17Q14 9 23 11Q30 12 33 18Q24 15 16 19Z", "#b9c0c7"], ["M14 26L20 22M25 27L29 24", "#6b7178", 1.4], [sgE(17, 16, 3, 1.5), "#fff", 0, 0.35]],
skogstrad: [["M18 38V28", "#5a3a20", 4], ["M20 3L31 17H25L33 27H7L15 17H9Z", "#2f7a3a"], ["M20 3L26 11L20 10L14 11Z", "#5fae45"]],
stenblock: [["M3 33Q2 22 11 17Q17 8 27 12Q37 16 37 27Q37 34 29 35H9Q4 35 3 33Z", "#8a9198"], ["M11 17Q17 8 27 12Q33 15 35 21Q25 17 15 22Z", "#b5bcc4"], ["M6 29Q12 25 18 30", "#6fae4a", 3]],
wk_far: [[sgC(20, 11, 6), "#f2c9a0"], ["M6 9Q20 3 34 9Q20 11 6 9Z", "#e8c75a"], ["M13 8Q20 0 27 8Z", "#f0d77a"], ["M11 19H29V33H11Z", "#c8372d"], ["M14 22H26V36H14Z", "#3d6db5"], ["M15 19V24M25 19V24", "#3d6db5", 2]],
wk_sk: [[sgC(20, 11, 6), "#f2c9a0"], ["M14 7Q20 2 26 7V9H14Z", "#3a3a3e"], ["M11 19H29V35H11Z", "#c8372d"], ["M11 24H29M11 29H29M17 19V35M23 19V35", "#7a1a14", 1.2], ["M30 14L34 32", "#8a5a2b", 2.4], ["M28 12L35 12L34 18L29 17Z", "#b0b6bd"]],
wk_st: [[sgC(20, 11, 6), "#e8b98f"], ["M14 7Q20 1 26 7V9H14Z", "#e0a030"], ["M11 19H29V35H11Z", "#a8aeb6"], ["M11 19H17V35H11ZM23 19H29V35H23Z", "#2f5fa8"], ["M33 14V34", "#8a5a2b", 2.4], ["M27 15Q33 10 39 15", "#6b7178", 2.6]],
wk_dr: [[sgC(20, 11, 6), "#f5d0b0"], ["M12 8Q20 0 28 8Z", "#3f9e2f"], ["M10 8H30", "#2f7a22", 2], ["M11 19H29V35H11Z", "#f2ead2"], ["M13 22H27V36H13Z", "#7a5a3a"], ["M29 26H37L35 35H31Z", "#9aa3ad"]],
} as Record<string, SgL[]>);
Object.assign(SG_DEF, {
skogstrad: { n: "Skogsträd", cat: "natur", w: 1, h: 1, c: 0, st: 0, l: 99 },
stenblock: { n: "Stenblock", cat: "natur", w: 1, h: 1, c: 0, st: 0, l: 99 },
});
const SG_MAT: Record<string, [number, number]> = { honsgard: [4, 0], kohage: [6, 2], farhage: [5, 2], svinhage: [6, 3], gethage: [5, 2], hasthage: [8, 3], kvarn: [8, 5], bageri: [10, 8], mejeri: [12, 10], saftpress: [8, 6], brunn: [2, 4], bank: [3, 0], damm: [0, 6], stang: [4, 0] };
const sgMat = (k: string): [number, number] => SG_MAT[k] || [0, 0];
type SgWk = "sk" | "st" | "dr";
const SG_WK: Record<SgWk, { n: string; d: string; c: number[]; ic: string }> = {
sk: { n: "Skogshuggare", d: "Fäller skogsträd och samlar trä", c: [120, 260, 450], ic: "wk_sk" },
st: { n: "Stenhuggare", d: "Hugger stenblock till byggsten", c: [140, 300, 500], ic: "wk_st" },
dr: { n: "Gårdsdräng", d: "Skördar mogna åkrar och djurens varor", c: [160, 340, 560], ic: "wk_dr" },
};
type SgSave6 = SgSave & { g6?: number; far?: [number, number]; wk?: { id: number; k: SgWk }[] };
const sgFreeTile = (s: SgSave, x: number, y: number) => x >= 1 && y >= 1 && x < SG_N - 1 && y < SG_N - 1 && !sgBlockedBase(x, y) && !s.objs.some((o) => { const d = sgDef(o.k); return x >= o.x && x < o.x + d.w && y >= o.y && y < o.y + d.h; });
const SG_WOODS: [number, number, number, string][] = [[15, 13, 2, "t"], [11, 16, 2, "t"], [2, 10, 1, "t"], [20, 12, 2, "t"], [23, 4, 2, "t"], [5, 22, 2, "t"], [22, 22, 2, "t"], [4, 15, 1, "r"], [14, 6, 1, "r"], [19, 15, 1, "r"], [8, 13, 1, "r"], [25, 10, 1, "r"], [3, 25, 1, "r"], [25, 25, 1, "r"]];
function sgWildPut(s: SgSave, k: string, x: number, y: number, r: () => number) {
if (!sgFreeTile(s, x, y)) return false;
const c = k === "skogstrad" ? ["gran", "gran", "bjork", "ek"][(r() * 4) | 0] : r() < 0.6 ? "gra" : "granit";
s.objs.push({ id: s.nid++, k, x, y, c, t: 0, j: -1 }); return true;
}
function sgV6(s0: SgSave): SgSave6 {
const s = s0 as SgSave6;
if (s.g6) return s;
const r = sgRng(97);
for (const [cx, cy, rad, ty] of SG_WOODS) {
const n = ty === "t" ? 5 + rad * 2 : 3;
for (let i = 0; i < n * 3 && n > 0; i++) { const x = cx + Math.round((r() - 0.5) * 2 * rad + (r() - 0.5)), y = cy + Math.round((r() - 0.5) * 2 * rad + (r() - 0.5)); if (sgWildPut(s, ty === "t" ? "skogstrad" : "stenblock", x, y, r) && s.objs.filter((o) => Math.abs(o.x - cx) <= rad + 1 && Math.abs(o.y - cy) <= rad + 1 && (o.k === "skogstrad" || o.k === "stenblock")).length >= n) break; }
}
s.inv.tra = (s.inv.tra || 0) + 6; s.inv.sten = (s.inv.sten || 0) + 4;
s.g6 = 1; s.wk = s.wk || []; s.far = s.far || [7.5, 8.5];
return s;
}
function sgRegrow(s: SgSave): boolean {
const open = (o: SgO) => !sgLocked(o.x, o.y, s.exp);
const nt = s.objs.filter((o) => o.k === "skogstrad" && open(o)).length, nr = s.objs.filter((o) => o.k === "stenblock" && open(o)).length;
const k = nt < 12 ? "skogstrad" : nr < 6 ? "stenblock" : ""; if (!k) return false;
const r = Math.random;
for (let g = 0; g < 20; g++) { const w = SG_WOODS[(r() * SG_WOODS.length) | 0]; if ((w[3] === "t") !== (k === "skogstrad")) continue; const x = w[0] + Math.round((r() - 0.5) * 6), y = w[1] + Math.round((r() - 0.5) * 6); if (sgLocked(x, y, s.exp)) continue; if (sgWildPut(s, k, x, y, r)) return true; }
return false;
}

/* ---------- Gårdens ritmotor v4: texturer och sprites ---------- */
const SG_TW = 64, SG_TH = 32, SG_R = 3;
type SgCam = { x: number; y: number; z: number };
type SgGhost = { k: string; x: number; y: number; id: number; ok: boolean } | null;
type SgView = { objs: SgO[]; exp: number; ghost: SgGhost; sel: number; move: boolean; now: number; hover: [number, number] | null; grid: boolean; act?: SgActV[]; pops?: SgPopV[]; hits?: Record<number, number> };
type SgPt = [number, number];
type SgCtx = CanvasRenderingContext2D;
const sgWX = (x: number, y: number) => (x - y) * (SG_TW / 2);
const sgWY = (x: number, y: number) => (x + y) * (SG_TH / 2);
const sgP = (x: number, y: number, z = 0): SgPt => [sgWX(x, y), sgWY(x, y) - z];
const sgHash2 = (x: number, y: number, s = 0) => { let h = Math.imul(x + 17 + s * 131, 374761393) ^ Math.imul(y + 31, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function sgRng(seed: number) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const sgRgba = (r: number, g: number, b: number, a = 1) => "rgba(" + Math.round(Math.max(0, Math.min(255, r))) + "," + Math.round(Math.max(0, Math.min(255, g))) + "," + Math.round(Math.max(0, Math.min(255, b))) + "," + a + ")";
function sgPath(g: SgCtx, pts: SgPt[]) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); }
function sgFill(g: SgCtx, pts: SgPt[], f: string | CanvasGradient | CanvasPattern) { sgPath(g, pts); g.fillStyle = f; g.fill(); }
function sgImg(m: Map<string, HTMLCanvasElement>, k: string, px: number) {
const id = k + "@" + px; let c = m.get(id); if (c) return c;
c = document.createElement("canvas"); c.width = c.height = px;
const o = c.getContext("2d")!, s = px / 40; o.scale(s, s);
for (const l of SG_IC[k] || []) { const p = new Path2D(l[0]); o.globalAlpha = l[3] ?? 1; if (l[2]) { o.strokeStyle = l[1]; o.lineWidth = l[2]; o.lineCap = "round"; o.lineJoin = "round"; o.stroke(p); } else { o.fillStyle = l[1]; o.fill(p); } }
m.set(id, c); return c;
}
function sgDiamond(g: SgCtx, x: number, y: number, w = 1, h = 1, inset = 0) {
const e = inset / 32;
sgPath(g, [sgP(x + e, y + e), sgP(x + w - e, y + e), sgP(x + w - e, y + h - e), sgP(x + e, y + h - e)]);
}
const sgInMap = (x: number, y: number) => x >= 1 && y >= 1 && x < SG_N - 1 && y < SG_N - 1;
function sgBlockedBase(x: number, y: number) {
if (!sgInMap(x, y)) return true;
if (x <= 2 && y >= 2 && y <= 6) return true;
if (x === 4 && y === 2) return true;
if ((x === 6 || x === 7) && y === 2) return true;
return false;
}
function sgFits(v: { objs: SgO[]; exp: number }, k: string, x: number, y: number, ignore = -1) {
const d = sgDef(k), flat = sgFlat(k);
for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) {
const X = x + i, Y = y + j;
if (!sgInMap(X, Y) || sgBlockedBase(X, Y) || sgLocked(X, Y, v.exp)) return false;
}
for (const o of v.objs) {
if (o.id === ignore) continue;
const e = sgDef(o.k), of = sgFlat(o.k);
const overlap = x < o.x + e.w && o.x < x + d.w && y < o.y + e.h && o.y < y + d.h;
if (!overlap) continue;
if (flat && of) { if (k === o.k) return false; if (k !== "grusvag" && o.k !== "grusvag") return false; continue; }
if (flat || of) { if (o.k === "grusvag" || k === "grusvag") continue; if (SG_ANI[k] || SG_ANI[o.k]) continue; return false; }
return false;
}
return true;
}
/* ---- texturcache ---- */
const SG_CV = new Map<string, HTMLCanvasElement>();
function sgCv(key: string, w: number, h: number, draw: (g: SgCtx, w: number, h: number) => void) {
let c = SG_CV.get(key); if (c) return c;
c = document.createElement("canvas"); c.width = Math.ceil(w); c.height = Math.ceil(h);
draw(c.getContext("2d")!, c.width, c.height); SG_CV.set(key, c); return c;
}
function sgWrap(w: number, h: number, x: number, y: number, m: number, f: (x: number, y: number) => void) { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const X = x + dx, Y = y + dy; if (X > -m && X < w + m && Y > -m && Y < h + m) f(X, Y); } }
const SG_PM = new WeakMap<SgCtx, Map<HTMLCanvasElement, CanvasPattern>>();
function sgPat(g: SgCtx, c: HTMLCanvasElement, a: number, b: number, cc: number, d: number, e = 0, f = 0) {
let mm = SG_PM.get(g); if (!mm) { mm = new Map(); SG_PM.set(g, mm); }
let p = mm.get(c); if (!p) { p = g.createPattern(c, "repeat")!; mm.set(c, p); }
p.setTransform({ a, b, c: cc, d, e, f }); return p;
}
const sgIsoPat = (g: SgCtx, c: HTMLCanvasElement, T = 96) => sgPat(g, c, 32 / T, 16 / T, -32 / T, 16 / T);
const sgFlatPat = (g: SgCtx, c: HTMLCanvasElement, s = 1 / 3) => sgPat(g, c, s, 0, 0, s);
function sgRadial(g: SgCtx, x: number, y: number, r: number, c0: string, c1: string) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c0); gr.addColorStop(1, c1); return gr; }
function sgTxGrass(key: string, base: number[], seed: number) {
return sgCv("gr" + key, 384, 384, (g, W, H) => {
const r = sgRng(seed); g.fillStyle = sgRgba(base[0], base[1], base[2]); g.fillRect(0, 0, W, H);
for (let i = 0; i < 110; i++) { const x = r() * W, y = r() * H, rad = 18 + r() * 46, light = r() < 0.5; sgWrap(W, H, x, y, rad, (X, Y) => { g.fillStyle = sgRadial(g, X, Y, rad, light ? "rgba(185,225,105,.32)" : "rgba(45,105,35,.26)", "rgba(0,0,0,0)"); g.fillRect(X - rad, Y - rad, rad * 2, rad * 2); }); }
for (let i = 0; i < 9000; i++) { const x = r() * W, y = r() * H, v = r(); g.fillStyle = v < 0.45 ? "rgba(40,95,30,.32)" : v < 0.82 ? "rgba(150,205,90,.38)" : "rgba(215,240,150,.42)"; g.fillRect(x, y, 1 + r() * 2.4, 1 + r() * 1.3); }
g.lineCap = "round";
for (let i = 0; i < 2200; i++) { const x = r() * W, y = r() * H, l = 3 + r() * 6, a = r() * 6.283; g.strokeStyle = r() < 0.5 ? "rgba(40,95,28,.30)" : "rgba(180,228,115,.34)"; g.lineWidth = 1.2; sgWrap(W, H, x, y, 10, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); g.stroke(); }); }
});
}
function sgTxGravel(key: string, base: number[], n: number, seed: number) {
return sgCv("gv" + key, 192, 192, (g, W, H) => {
const r = sgRng(seed); g.fillStyle = sgRgba(base[0], base[1], base[2]); g.fillRect(0, 0, W, H);
for (let i = 0; i < 40; i++) { const x = r() * W, y = r() * H, rad = 10 + r() * 28; sgWrap(W, H, x, y, rad, (X, Y) => { g.fillStyle = sgRadial(g, X, Y, rad, r() < 0.5 ? "rgba(120,90,55,.22)" : "rgba(255,245,215,.18)", "rgba(0,0,0,0)"); g.fillRect(X - rad, Y - rad, rad * 2, rad * 2); }); }
for (let i = 0; i < 1800; i++) { g.fillStyle = r() < 0.5 ? "rgba(90,70,45,.35)" : "rgba(255,250,235,.3)"; g.fillRect(r() * W, r() * H, 1.4, 1.4); }
for (let i = 0; i < n; i++) {
const x = r() * W, y = r() * H, rx = 2 + r() * 4.5, ry = rx * (0.55 + r() * 0.3), a = r() * 3, v = r();
const col = v < 0.3 ? [158, 150, 140] : v < 0.6 ? [196, 182, 156] : v < 0.85 ? [214, 204, 186] : [140, 118, 92], j = (r() - 0.5) * 24;
sgWrap(W, H, x, y, 8, (X, Y) => {
g.fillStyle = "rgba(60,45,25,.38)"; g.beginPath(); g.ellipse(X + 0.9, Y + 1.4, rx, ry, a, 0, 6.283); g.fill();
g.fillStyle = sgRgba(col[0] + j, col[1] + j, col[2] + j); g.beginPath(); g.ellipse(X, Y, rx, ry, a, 0, 6.283); g.fill();
g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.ellipse(X - rx * 0.3, Y - ry * 0.35, rx * 0.45, ry * 0.35, a, 0, 6.283); g.fill();
});
}
});
}
function sgTxSoil() {
return sgCv("soil", 96, 96, (g, W, H) => {
const r = sgRng(5);
for (let k = 0; k < 6; k++) { const y0 = k * 16, gr = g.createLinearGradient(0, y0, 0, y0 + 16); gr.addColorStop(0, "#8a5a36"); gr.addColorStop(0.35, "#74492b"); gr.addColorStop(0.7, "#4f2f19"); gr.addColorStop(1, "#3a2210"); g.fillStyle = gr; g.fillRect(0, y0, W, 16); }
for (let i = 0; i < 520; i++) { const x = r() * W, y = r() * H, s = 0.8 + r() * 2.2; g.fillStyle = r() < 0.5 ? "rgba(40,22,10,.45)" : "rgba(170,120,80,.35)"; sgWrap(W, H, x, y, 4, (X, Y) => { g.beginPath(); g.ellipse(X, Y, s, s * 0.7, 0, 0, 6.283); g.fill(); }); }
for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H; g.fillStyle = sgRadial(g, x, y, 7, "rgba(255,240,220,.10)", "rgba(0,0,0,0)"); g.fillRect(x - 7, y - 7, 14, 14); }
});
}
function sgTxMud() {
return sgCv("mud", 192, 192, (g, W, H) => {
const r = sgRng(9); g.fillStyle = "#8d6743"; g.fillRect(0, 0, W, H);
for (let i = 0; i < 50; i++) { const x = r() * W, y = r() * H, rad = 8 + r() * 26; sgWrap(W, H, x, y, rad, (X, Y) => { g.fillStyle = sgRadial(g, X, Y, rad, r() < 0.6 ? "rgba(70,45,25,.35)" : "rgba(190,150,105,.3)", "rgba(0,0,0,0)"); g.fillRect(X - rad, Y - rad, rad * 2, rad * 2); }); }
for (let i = 0; i < 9; i++) { const x = r() * W, y = r() * H, rx = 9 + r() * 16; sgWrap(W, H, x, y, rx + 4, (X, Y) => { g.fillStyle = "#5a3d24"; g.beginPath(); g.ellipse(X, Y, rx, rx * 0.55, 0, 0, 6.283); g.fill(); g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 1.5; g.beginPath(); g.ellipse(X - 2, Y - 1.5, rx * 0.6, rx * 0.25, 0, 3.4, 5.6); g.stroke(); }); }
for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? "rgba(50,30,15,.4)" : "rgba(220,190,150,.3)"; g.fillRect(r() * W, r() * H, 1.5, 1.5); }
});
}
function sgTxPlanks(key: string, rgb: number[], pw: number, seed: number) {
const P = pw * 3;
return sgCv("pl" + key, P * 4, 96, (g, W, H) => {
const r = sgRng(seed);
for (let i = 0; i < 4; i++) {
const j = (r() - 0.5) * 22, x0 = i * P;
g.fillStyle = sgRgba(rgb[0] + j, rgb[1] + j * 0.7, rgb[2] + j * 0.6); g.fillRect(x0, 0, P, H);
const sh = g.createLinearGradient(x0, 0, x0 + P, 0); sh.addColorStop(0, "rgba(255,255,255,.10)"); sh.addColorStop(0.5, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.14)"); g.fillStyle = sh; g.fillRect(x0, 0, P, H);
g.lineCap = "round";
for (let q = 0; q < 8; q++) { const x = x0 + 3 + r() * (P - 6), ph = r() * 6; g.strokeStyle = r() < 0.55 ? "rgba(0,0,0,.13)" : "rgba(255,255,255,.10)"; g.lineWidth = 0.8 + r() * 0.9; g.beginPath(); g.moveTo(x, 0); for (let y = 6; y <= H; y += 6) g.lineTo(x + Math.sin(y * 0.07 + ph) * 1.4, y); g.stroke(); }
if (r() < 0.7) { const kx = x0 + 6 + r() * (P - 12), ky = 8 + r() * (H - 16); g.strokeStyle = "rgba(0,0,0,.2)"; g.lineWidth = 1.1; g.beginPath(); g.ellipse(kx, ky, 2, 4, 0, 0, 6.283); g.stroke(); g.beginPath(); g.ellipse(kx, ky, 3.6, 6.5, 0, 0, 6.283); g.stroke(); }
g.fillStyle = "rgba(0,0,0,.42)"; g.fillRect(x0, 0, 2.2, H); g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(x0 + 2.2, 0, 1.4, H);
const jy = Math.floor(r() * H); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(x0, jy, P, 1.6);
g.fillStyle = "rgba(30,20,15,.6)"; for (const ny of [(jy + 9) % H, (jy + 57) % H]) { g.beginPath(); g.arc(x0 + 5, ny, 1.1, 0, 6.283); g.arc(x0 + P - 5, ny, 1.1, 0, 6.283); g.fill(); }
}
});
}
function sgTxStone(key: string, rgb: number[], seed: number) {
return sgCv("st" + key, 144, 72, (g, W, H) => {
const r = sgRng(seed); g.fillStyle = "#6f6a62"; g.fillRect(0, 0, W, H);
for (let row = 0; row < 4; row++) {
let x = -r() * 20; const y = row * 18;
while (x < W) { const w = 22 + r() * 22, j = (r() - 0.5) * 34;
sgWrap(W, H, x, y, 60, (X, Y) => { g.fillStyle = sgRgba(rgb[0] + j, rgb[1] + j, rgb[2] + j); sgRR(g, X + 1.2, Y + 1.2, w - 2.4, 15.6, 4); g.fill(); g.fillStyle = "rgba(255,255,255,.18)"; sgRR(g, X + 2, Y + 2, w - 5, 5, 2.5); g.fill(); g.fillStyle = "rgba(0,0,0,.16)"; sgRR(g, X + 2, Y + 11, w - 4, 5, 2.5); g.fill(); });
x += w; }
}
for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.18)" : "rgba(255,255,255,.14)"; g.fillRect(r() * W, r() * H, 1.3, 1.3); }
for (let i = 0; i < 6; i++) { const x = r() * W, y = r() * H; g.fillStyle = sgRadial(g, x, y, 8, "rgba(90,130,50,.35)", "rgba(0,0,0,0)"); g.fillRect(x - 8, y - 8, 16, 16); }
});
}
function sgTxBrick() {
return sgCv("brick", 96, 48, (g, W, H) => {
const r = sgRng(21); g.fillStyle = "#d8c7ad"; g.fillRect(0, 0, W, H);
for (let row = 0; row < 4; row++) for (let k = -1; k < 5; k++) { const x = k * 24 + (row % 2) * 12, y = row * 12, j = (r() - 0.5) * 40; g.fillStyle = sgRgba(176 + j, 82 + j * 0.5, 52 + j * 0.3); g.fillRect(x + 1.2, y + 1.2, 21.6, 9.6); g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(x + 1.2, y + 1.2, 21.6, 2.4); g.fillStyle = "rgba(0,0,0,.16)"; g.fillRect(x + 1.2, y + 8.4, 21.6, 2.4); }
for (let i = 0; i < 300; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.15)" : "rgba(255,255,255,.12)"; g.fillRect(r() * W, r() * H, 1.2, 1.2); }
});
}
function sgTxPlaster() {
return sgCv("plaster", 96, 96, (g, W, H) => {
const r = sgRng(33); g.fillStyle = "#f1e6cc"; g.fillRect(0, 0, W, H);
for (let i = 0; i < 30; i++) { const x = r() * W, y = r() * H, rad = 8 + r() * 20; sgWrap(W, H, x, y, rad, (X, Y) => { g.fillStyle = sgRadial(g, X, Y, rad, r() < 0.5 ? "rgba(180,160,120,.14)" : "rgba(255,255,255,.2)", "rgba(0,0,0,0)"); g.fillRect(X - rad, Y - rad, rad * 2, rad * 2); }); }
for (let i = 0; i < 1400; i++) { g.fillStyle = r() < 0.5 ? "rgba(120,100,70,.18)" : "rgba(255,255,255,.3)"; g.fillRect(r() * W, r() * H, 1.2, 1.2); }
});
}
function sgTxShingle(key: string, rgb: number[], seed: number) {
return sgCv("sh" + key, 108, 60, (g, W, H) => {
const r = sgRng(seed); g.fillStyle = sgRgba(rgb[0] * 0.55, rgb[1] * 0.55, rgb[2] * 0.55); g.fillRect(0, 0, W, H);
for (let row = 0; row < 4; row++) for (let k = -1; k < 7; k++) {
const x = k * 18 + (row % 2) * 9, y = row * 15, j = (r() - 0.5) * 30, wv = 16.6;
const gr = g.createLinearGradient(0, y, 0, y + 15); gr.addColorStop(0, sgRgba(rgb[0] + j + 22, rgb[1] + j + 20, rgb[2] + j + 18)); gr.addColorStop(0.7, sgRgba(rgb[0] + j, rgb[1] + j, rgb[2] + j)); gr.addColorStop(1, sgRgba(rgb[0] + j - 30, rgb[1] + j - 30, rgb[2] + j - 30));
g.fillStyle = gr; sgRR(g, x + 0.7, y, wv, 15, 3); g.fill();
g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(x + 0.7, y + 13.2, wv, 1.8);
g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x + 4 + r() * 9, y + 2); g.lineTo(x + 4 + r() * 9, y + 12); g.stroke();
}
for (let i = 0; i < 160; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.15)" : "rgba(255,255,255,.12)"; g.fillRect(r() * W, r() * H, 1.3, 1.3); }
for (let i = 0; i < 4; i++) { const x = r() * W, y = r() * H; g.fillStyle = sgRadial(g, x, y, 9, "rgba(110,140,60,.3)", "rgba(0,0,0,0)"); g.fillRect(x - 9, y - 9, 18, 18); }
});
}
const SG_TX = {
grass: () => sgTxGrass("g", [124, 186, 76], 11), pen: () => sgTxGrass("p", [146, 198, 88], 13), forest: () => sgTxGrass("f", [96, 152, 62], 17),
gravel: () => sgTxGravel("v", [196, 178, 140], 520, 3), road: () => sgTxGravel("r", [182, 160, 120], 360, 4), sand: () => sgTxGravel("s", [204, 188, 146], 160, 8),
soil: sgTxSoil, mud: sgTxMud, brick: sgTxBrick, plaster: sgTxPlaster,
falu: () => sgTxPlanks("falu", [168, 40, 30], 8, 2), dark: () => sgTxPlanks("dark", [78, 50, 32], 5, 4), wood: () => sgTxPlanks("wood", [176, 128, 78], 7, 6), pine: () => sgTxPlanks("pine", [205, 160, 104], 7, 7), gray: () => sgTxPlanks("gray", [150, 138, 118], 6, 8),
stone: () => sgTxStone("a", [168, 162, 150], 3), cob: () => sgTxStone("b", [190, 182, 166], 5),
rDark: () => sgTxShingle("d", [96, 78, 70], 3), rTerra: () => sgTxShingle("t", [184, 84, 52], 4), rSlate: () => sgTxShingle("s", [88, 104, 124], 5), rMoss: () => sgTxShingle("m", [96, 128, 76], 6), rWood: () => sgTxShingle("w", [150, 108, 70], 7),
};
/* ---- sprites ---- */
type SgSp = { c: HTMLCanvasElement; x: number; y: number; w: number; h: number };
const SG_SP = new Map<string, SgSp>();
function sgSpr(key: string, x: number, y: number, w: number, h: number, draw: (g: SgCtx) => void): SgSp {
let s = SG_SP.get(key); if (s) return s;
const c = document.createElement("canvas"); c.width = Math.ceil(w * SG_R); c.height = Math.ceil(h * SG_R);
const g = c.getContext("2d")!; g.setTransform(SG_R, 0, 0, SG_R, -x * SG_R, -y * SG_R); g.lineJoin = "round"; g.lineCap = "round"; draw(g);
s = { c, x, y, w, h }; SG_SP.set(key, s); return s;
}
function sgBlit(g: SgCtx, s: SgSp, ax: number, ay: number, al = 1, sc = 1) { if (al !== 1) g.globalAlpha = al; g.drawImage(s.c, ax + s.x * sc, ay + s.y * sc, s.w * sc, s.h * sc); if (al !== 1) g.globalAlpha = 1; }
function sgSoft(g: SgCtx, a: number, blur: number, build: (g: SgCtx) => void) {
const s = g.getTransform().a, OFF = 6000; g.save(); g.shadowColor = "rgba(24,42,14," + a + ")"; g.shadowBlur = blur * s; g.shadowOffsetX = OFF * s; g.shadowOffsetY = 0; g.translate(-OFF, 0); g.beginPath(); build(g); g.fillStyle = "#000"; g.fill(); g.restore();
}
const SG_SX = 0.0115, SG_SY = -0.0045;
const sgSh = (x: number, y: number, z: number): SgPt => sgP(x + z * SG_SX, y + z * SG_SY);
function sgHull(pts: SgPt[]): SgPt[] {
const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o: SgPt, a: SgPt, b: SgPt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const lo: SgPt[] = [], up: SgPt[] = [];
for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
lo.pop(); up.pop(); return lo.concat(up);
}
function sgBoxHull(x0: number, y0: number, x1: number, y1: number, h: number) { const pts: SgPt[] = []; for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) { pts.push(sgP(x, y)); pts.push(sgSh(x, y, h)); } return sgHull(pts); }
const sgPoly = (g: SgCtx, pts: SgPt[]) => { pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); };
function sgFaceL(g: SgCtx, x0: number, x1: number, y: number, f: (g: SgCtx, len: number) => void, z = 0) { const o = sgP(x0, y, z); g.save(); g.transform(1, 0.5, 0, 1, o[0], o[1]); f(g, (x1 - x0) * 32); g.restore(); }
function sgFaceR(g: SgCtx, x: number, y1: number, y0: number, f: (g: SgCtx, len: number) => void, z = 0) { const o = sgP(x, y1, z); g.save(); g.transform(1, -0.5, 0, 1, o[0], o[1]); f(g, (y1 - y0) * 32); g.restore(); }
const sgTop = (x0: number, y0: number, x1: number, y1: number, z: number): SgPt[] => [sgP(x0, y0, z), sgP(x1, y0, z), sgP(x1, y1, z), sgP(x0, y1, z)];
type SgFillT = HTMLCanvasElement | string;
function sgFaceFill(g: SgCtx, t: SgFillT, len: number, z0: number, z1: number, sh: number) {
g.fillStyle = typeof t === "string" ? t : sgFlatPat(g, t); g.fillRect(0, -z1, len, z1 - z0);
if (sh > 0) { g.fillStyle = "rgba(28,14,40," + sh + ")"; g.fillRect(0, -z1, len, z1 - z0); }
if (sh < 0) { g.fillStyle = "rgba(255,245,220," + -sh + ")"; g.fillRect(0, -z1, len, z1 - z0); }
}
function sgBox(g: SgCtx, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, tl: SgFillT, tr: SgFillT, top: string | CanvasPattern | CanvasGradient | null, shR = 0.32, shL = 0.02, ao = true) {
sgFaceL(g, x0, x1, y1, (q, len) => { sgFaceFill(q, tl, len, z0, z1, shL); if (ao && z0 < 1) { const gr = q.createLinearGradient(0, 0, 0, -Math.min(8, z1)); gr.addColorStop(0, "rgba(0,0,0,.3)"); gr.addColorStop(1, "rgba(0,0,0,0)"); q.fillStyle = gr; q.fillRect(0, -Math.min(8, z1), len, Math.min(8, z1)); } });
sgFaceR(g, x1, y1, y0, (q, len) => { sgFaceFill(q, tr, len, z0, z1, shR); if (ao && z0 < 1) { const gr = q.createLinearGradient(0, 0, 0, -Math.min(8, z1)); gr.addColorStop(0, "rgba(0,0,0,.3)"); gr.addColorStop(1, "rgba(0,0,0,0)"); q.fillStyle = gr; q.fillRect(0, -Math.min(8, z1), len, Math.min(8, z1)); } });
if (top) sgFill(g, sgTop(x0, y0, x1, y1, z1), top);
const a = sgP(x1, y1, z0), b = sgP(x1, y1, z1); g.strokeStyle = "rgba(255,250,235,.22)"; g.lineWidth = 0.7; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
}

/* ---- hus ---- */
type SgHs = { x0: number; y0: number; w: number; h: number; i: number; pz: number; ht: number; rh: number; ov: number; wall: HTMLCanvasElement; roof: HTMLCanvasElement; trim: string; board: string; corner: boolean; shR?: number; gable?: (g: SgCtx, len: number) => void; side?: (g: SgCtx, len: number) => void; after?: (g: SgCtx) => void };
function sgHouse(g: SgCtx, H: SgHs) {
const X0 = H.x0 + H.i, Y0 = H.y0 + H.i, X1 = H.x0 + H.w - H.i, Y1 = H.y0 + H.h - H.i, XM = (X0 + X1) / 2, ht = H.ht, rh = H.rh, ov = H.ov, pz = H.pz;
const ez = ht - (rh * ov) / (X1 - XM), st = SG_TX.stone();
sgBox(g, X0 - 0.06, Y0 - 0.06, X1 + 0.06, Y1 + 0.06, 0, pz, st, st, sgIsoPat(g, SG_TX.cob(), 160), 0.34, 0);
const rB = sgP(XM, Y1 + ov, ht + rh), rA = sgP(XM, Y0 - ov, ht + rh), eL = sgP(X0 - ov, Y1 + ov, ez), eLb = sgP(X0 - ov, Y0 - ov, ez), eB = sgP(X1 + ov, Y1 + ov, ez), eA = sgP(X1 + ov, Y0 - ov, ez);
const plane = (o: SgPt, u: SgPt, v: SgPt, sh: number) => { const U: SgPt = [u[0] - o[0], u[1] - o[1]], V: SgPt = [v[0] - o[0], v[1] - o[1]], lu = Math.hypot(U[0], U[1]), lv = Math.hypot(V[0], V[1]); g.save(); g.transform(U[0], U[1], V[0], V[1], o[0], o[1]); g.fillStyle = sgPat(g, H.roof, 1 / (3 * lu), 0, 0, 1 / (3 * lv)); g.fillRect(0, 0, 1, 1); const gr = g.createLinearGradient(0, 0, 0, 1); gr.addColorStop(0, "rgba(255,240,210," + (0.16 - sh * 0.3) + ")"); gr.addColorStop(0.55, "rgba(0,0,0," + sh * 0.5 + ")"); gr.addColorStop(1, "rgba(10,5,20," + (0.22 + sh) + ")"); g.fillStyle = gr; g.fillRect(0, 0, 1, 1); g.restore(); };
plane(rB, rA, eL, 0.25);
sgFill(g, [eL, eLb, [eLb[0], eLb[1] + 3], [eL[0], eL[1] + 3]], H.board);
const wallF = (q: SgCtx, len: number, tri: boolean, sh: number) => {
q.beginPath(); q.rect(0, -ht, len, ht - pz); if (tri) { q.moveTo(0, -ht + 0.5); q.lineTo(len / 2, -ht - rh); q.lineTo(len, -ht + 0.5); q.closePath(); }
q.fillStyle = sgFlatPat(q, H.wall); q.fill(); if (sh) { q.fillStyle = "rgba(30,12,40," + sh + ")"; q.fill(); }
const ao = q.createLinearGradient(0, -pz, 0, -pz - 10); ao.addColorStop(0, "rgba(0,0,0,.32)"); ao.addColorStop(1, "rgba(0,0,0,0)"); q.fillStyle = ao; q.fillRect(0, -pz - 10, len, 10);
};
sgFaceL(g, X0, X1, Y1, (q, len) => {
wallF(q, len, true, 0);
if (H.gable) H.gable(q, len);
q.beginPath(); q.moveTo(0, -ht + 0.5); q.lineTo(len / 2, -ht - rh); q.lineTo(len, -ht + 0.5); q.lineTo(len, -ht + 7); q.lineTo(len / 2, -ht - rh + 7); q.lineTo(0, -ht + 7); q.closePath(); q.fillStyle = "rgba(20,8,20,.28)"; q.fill();
if (H.corner) { q.fillStyle = H.trim; q.fillRect(0, -ht, 2.6, ht - pz); q.fillRect(len - 2.6, -ht, 2.6, ht - pz); q.fillRect(0, -ht, len, 2.4); }
});
sgFaceR(g, X1, Y1, Y0, (q, len) => {
wallF(q, len, false, H.shR ?? 0.3);
if (H.side) H.side(q, len);
const gr = q.createLinearGradient(0, -ht, 0, -ht + 9); gr.addColorStop(0, "rgba(15,5,20,.42)"); gr.addColorStop(1, "rgba(15,5,20,0)"); q.fillStyle = gr; q.fillRect(0, -ht, len, 9);
if (H.corner) { q.fillStyle = H.trim; q.fillRect(0, -ht, 2.6, ht - pz); q.fillRect(len - 2.6, -ht, 2.6, ht - pz); q.fillStyle = "rgba(30,12,40,.25)"; q.fillRect(0, -ht, 2.6, ht - pz); q.fillRect(len - 2.6, -ht, 2.6, ht - pz); }
});
plane(rB, rA, eB, 0.05);
sgFill(g, [eB, eA, [eA[0], eA[1] + 3.5], [eB[0], eB[1] + 3.5]], H.board);
g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(eB[0], eB[1] + 3.5); g.lineTo(eA[0], eA[1] + 3.5); g.stroke();
g.strokeStyle = "rgba(30,20,20,.75)"; g.lineWidth = 3.4; g.beginPath(); g.moveTo(rA[0], rA[1]); g.lineTo(rB[0], rB[1]); g.stroke();
g.strokeStyle = "rgba(255,240,220,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(rA[0], rA[1] - 1.3); g.lineTo(rB[0], rB[1] - 1.3); g.stroke();
const bb = (a: SgPt, b: SgPt) => { sgFill(g, [a, b, [b[0], b[1] + 3.6], [a[0], a[1] + 3.6]], H.trim); g.fillStyle = "rgba(0,0,0,.18)"; sgFill(g, [[a[0], a[1] + 2.6], [b[0], b[1] + 2.6], [b[0], b[1] + 3.6], [a[0], a[1] + 3.6]], "rgba(0,0,0,.2)"); };
bb(eL, rB); bb(rB, eB);
if (H.after) H.after(g);
}
function sgWin(q: SgCtx, x: number, y: number, w: number, h: number, frame: string, glow: boolean) {
q.fillStyle = frame; q.fillRect(x - 2, y - 2, w + 4, h + 4);
const gr = q.createLinearGradient(x, y, x + w, y + h); if (glow) { gr.addColorStop(0, "#ffe9a8"); gr.addColorStop(1, "#f09a3a"); } else { gr.addColorStop(0, "#9fd0ea"); gr.addColorStop(0.5, "#4d7f9c"); gr.addColorStop(1, "#2a4a5e"); }
q.fillStyle = gr; q.fillRect(x, y, w, h);
q.fillStyle = "rgba(255,255,255,.35)"; q.beginPath(); q.moveTo(x, y + h * 0.7); q.lineTo(x + w * 0.5, y); q.lineTo(x + w * 0.75, y); q.lineTo(x, y + h); q.closePath(); q.fill();
q.fillStyle = frame; q.fillRect(x + w / 2 - 0.8, y, 1.6, h); q.fillRect(x, y + h / 2 - 0.8, w, 1.6);
q.fillStyle = "rgba(0,0,0,.25)"; q.fillRect(x - 2, y + h + 1, w + 4, 1.2);
}
function sgDoor(q: SgCtx, x: number, base: number, w: number, h: number, frame: string, leaf: HTMLCanvasElement, brace: string, dbl: boolean) {
q.fillStyle = frame; q.fillRect(x - 2.6, base - h - 2.6, w + 5.2, h + 2.6);
q.fillStyle = "#1e110a"; q.fillRect(x, base - h, w, h);
const n = dbl ? 2 : 1, lw = (w - 2.2) / n;
for (let k = 0; k < n; k++) {
const lx = x + 1.6 + k * lw, ly = base - h + 2, lh = h - 2;
q.fillStyle = sgFlatPat(q, leaf); q.fillRect(lx, ly, lw - 0.6, lh);
q.strokeStyle = brace; q.lineWidth = 2; q.strokeRect(lx + 1, ly + 1, lw - 2.6, lh - 2);
q.lineWidth = 2.2; q.beginPath(); q.moveTo(lx + 1.5, ly + lh - 1.5); q.lineTo(lx + lw - 2, ly + 1.5); if (dbl) { q.moveTo(lx + 1.5, ly + 1.5); q.lineTo(lx + lw - 2, ly + lh - 1.5); } q.stroke();
q.strokeStyle = "rgba(255,235,200,.3)"; q.lineWidth = 0.6; q.beginPath(); q.moveTo(lx + 1.5, ly + lh - 2.6); q.lineTo(lx + lw - 2, ly + 0.4); q.stroke();
q.fillStyle = "#1b1b1d"; const hx = k ? lx + lw - 7.5 : lx - 0.6; for (const hy of [ly + 4, ly + lh - 6]) { q.fillRect(hx, hy, 7, 1.9); q.fillStyle = "#555"; q.fillRect(k ? hx + 5.5 : hx + 0.5, hy + 0.5, 0.9, 0.9); q.fillStyle = "#1b1b1d"; }
}
const sh = q.createLinearGradient(0, base - h, 0, base - h + 5); sh.addColorStop(0, "rgba(0,0,0,.5)"); sh.addColorStop(1, "rgba(0,0,0,0)"); q.fillStyle = sh; q.fillRect(x, base - h, w, 5);
q.fillStyle = "rgba(255,240,210,.18)"; q.fillRect(x, base - h, 1.3, h);
if (dbl) { q.fillStyle = "#120a05"; q.fillRect(x + w / 2 - 0.5, base - h + 2, 1, h - 2); }
}
const SG_HB: Record<string, { w: number; h: number; top: number; key: number }> = {};
function sgHouseSpr(key: string, w: number, h: number, top: number, H: () => SgHs) {
SG_HB[key] = { w, h, top, key: 1 };
return sgSpr(key, sgWX(0, h) - 30, -top - 30, (w + h) * 32 + 62, top + (w + h) * 16 + 42, (g) => sgHouse(g, H()));
}
function sgShadowSpr(key: string, x0: number, y0: number, x1: number, y1: number, hgt: number, a = 0.3) {
return sgSpr("sh_" + key, sgWX(x0, y1) - 20, sgWY(x0, y0) - 30, (x1 - x0 + y1 - y0) * 32 + hgt * 0.6 + 50, (x1 - x0 + y1 - y0) * 16 + 70, (g) => sgSoft(g, a, 5, (q) => sgPoly(q, sgBoxHull(x0, y0, x1, y1, hgt))));
}
function sgBarn() {
return sgHouseSpr("barn", 2, 5, 100, () => ({ x0: 0, y0: 0, w: 2, h: 5, i: 0.06, pz: 6, ht: 48, rh: 34, ov: 0.2, wall: SG_TX.falu(), roof: SG_TX.rDark(), trim: "#f3eee2", board: "#efe8d8", corner: true,
gable: (q, len) => { sgDoor(q, len / 2 - 15, -6, 30, 31, "#f3eee2", SG_TX.dark(), "#9a6a3e", true); sgWin(q, len / 2 - 6, -48 - 20, 12, 10, "#f3eee2", true); q.fillStyle = "#f3eee2"; q.fillRect(len / 2 - 17, -40, 34, 2.2); },
side: (q, len) => { for (const u of [0.22, 0.5, 0.78]) sgWin(q, len * u - 5.5, -36, 11, 9, "#f3eee2", false); q.fillStyle = "rgba(255,255,255,.9)"; q.fillRect(0, -9, len, 1.6); },
after: (q) => { const a = sgP(1, 3.4, 82), b: SgPt = [a[0], a[1] - 14]; q.strokeStyle = "#2a2a2a"; q.lineWidth = 1.1; q.beginPath(); q.moveTo(a[0], a[1]); q.lineTo(b[0], b[1]); q.stroke(); q.fillStyle = "#2a2a2a"; q.beginPath(); q.moveTo(b[0] - 5, b[1] + 1); q.quadraticCurveTo(b[0] - 1, b[1] - 6, b[0] + 4, b[1] - 1); q.lineTo(b[0] + 6, b[1] - 4); q.lineTo(b[0] + 5, b[1] + 2); q.closePath(); q.fill(); q.beginPath(); q.moveTo(b[0] - 6, b[1] + 4); q.lineTo(b[0] + 6, b[1] + 4); q.stroke(); }
}));
}
function sgBuildSpr(k: string) {
if (k === "bageri") return sgHouseSpr("hb_bageri", 2, 2, 90, () => ({ x0: 0, y0: 0, w: 2, h: 2, i: 0.14, pz: 5, ht: 34, rh: 24, ov: 0.16, wall: SG_TX.brick(), roof: SG_TX.rTerra(), trim: "#6b4226", board: "#5a3820", corner: false, shR: 0.26,
gable: (q, len) => { sgDoor(q, len * 0.3 - 7, -5, 14, 21, "#d9c3a0", SG_TX.wood(), "#7a4a24", false); sgWin(q, len * 0.62, -24, 12, 10, "#7a4a24", true); sgWin(q, len / 2 - 4, -34 - 15, 8, 7, "#7a4a24", true); },
side: (q, len) => { sgWin(q, len * 0.18, -26, 20, 13, "#7a4a24", true); q.fillStyle = "#5a3820"; q.fillRect(len * 0.55, -31, len * 0.36, 11); q.fillStyle = "#ffe8b0"; q.font = "900 6.5px system-ui, sans-serif"; q.textAlign = "center"; q.fillText("BAGERI", len * 0.73, -23.3); q.fillStyle = "rgba(255,200,120,.25)"; q.fillRect(len * 0.18 - 3, -12, 26, 6); },
after: (q) => { const x0 = 1.25, y0 = 0.45, z0 = 46; sgBox(q, x0, y0, x0 + 0.24, y0 + 0.24, z0, z0 + 22, SG_TX.brick(), SG_TX.brick(), "#3a2a20", 0.3, 0, false); sgFill(q, sgTop(x0 - 0.03, y0 - 0.03, x0 + 0.27, y0 + 0.27, z0 + 22), "#8a7a6a"); sgFill(q, sgTop(x0 + 0.04, y0 + 0.04, x0 + 0.2, y0 + 0.2, z0 + 22.2), "#1a120c"); }
}));
if (k === "mejeri") return sgHouseSpr("hb_mejeri", 2, 2, 90, () => ({ x0: 0, y0: 0, w: 2, h: 2, i: 0.14, pz: 5, ht: 36, rh: 22, ov: 0.16, wall: SG_TX.plaster(), roof: SG_TX.rSlate(), trim: "#4a3020", board: "#3d2818", corner: true, shR: 0.22,
gable: (q, len) => { sgFrame(q, len, 36, 22); sgDoor(q, len / 2 - 7, -5, 14, 21, "#4a3020", SG_TX.gray(), "#3b6fb0", false); q.fillStyle = "#4a3020"; q.beginPath(); q.arc(len / 2, -46, 4.6, 0, 6.283); q.fill(); q.fillStyle = "#9fd0ea"; q.beginPath(); q.arc(len / 2, -46, 3.4, 0, 6.283); q.fill(); },
side: (q, len) => { sgFrame(q, len, 36, 0); for (const u of [0.3, 0.72]) { sgWin(q, len * u - 5, -27, 10, 10, "#4a3020", false); q.fillStyle = "#3b6fb0"; q.fillRect(len * u - 10, -29, 4, 14); q.fillRect(len * u + 6, -29, 4, 14); } },
after: (q) => { for (const [x, y] of [[1.97, 1.45], [1.97, 1.72]]) { const p = sgP(x, y, 5); const gr = q.createLinearGradient(p[0] - 4, 0, p[0] + 4, 0); gr.addColorStop(0, "#f4f6f8"); gr.addColorStop(1, "#8c98a2"); q.fillStyle = gr; q.fillRect(p[0] - 4, p[1] - 11, 8, 11); q.beginPath(); q.ellipse(p[0], p[1], 4, 1.8, 0, 0, 3.15); q.fill(); q.fillStyle = "#c9d1d8"; q.beginPath(); q.ellipse(p[0], p[1] - 11, 4, 1.8, 0, 0, 6.283); q.fill(); q.fillStyle = "#7d8790"; q.fillRect(p[0] - 1.6, p[1] - 15, 3.2, 4); } }
}));
if (k === "saftpress") return sgHouseSpr("hb_saft", 2, 2, 90, () => ({ x0: 0, y0: 0, w: 2, h: 2, i: 0.14, pz: 5, ht: 33, rh: 22, ov: 0.16, wall: SG_TX.pine(), roof: SG_TX.rMoss(), trim: "#7a4a24", board: "#5a3820", corner: true, shR: 0.26,
gable: (q, len) => { sgDoor(q, len / 2 - 8, -5, 16, 21, "#7a4a24", SG_TX.wood(), "#5a3820", false); q.fillStyle = "#fff4dc"; sgRR(q, len / 2 - 9, -45, 18, 10, 3); q.fill(); q.fillStyle = "#d83a3a"; q.beginPath(); q.arc(len / 2 - 3, -40, 2.6, 0, 6.283); q.arc(len / 2 + 2.5, -40.5, 2.3, 0, 6.283); q.fill(); q.fillStyle = "#3f8f3a"; q.fillRect(len / 2 - 1, -45, 1.6, 2.4); },
side: (q, len) => { sgWin(q, len * 0.25 - 6, -26, 12, 10, "#7a4a24", false); q.fillStyle = "#5a3820"; q.fillRect(len * 0.5, -31, len * 0.42, 10); q.fillStyle = "#ffe8b0"; q.font = "900 6.2px system-ui, sans-serif"; q.textAlign = "center"; q.fillText("SAFT", len * 0.71, -23.6); },
after: (q) => { for (const [x, y] of [[2.0, 1.25], [2.0, 1.62]]) sgBarrel(q, sgP(x, y, 0)); }
}));
return sgKvarnSpr();
}
function sgFrame(q: SgCtx, len: number, ht: number, rh: number) {
q.strokeStyle = "#4a3020"; q.lineWidth = 2.4; q.lineCap = "square";
q.beginPath(); q.moveTo(0, -5); q.lineTo(len, -5); q.moveTo(0, -ht / 2 - 2); q.lineTo(len, -ht / 2 - 2); q.moveTo(0, -ht + 1); q.lineTo(len, -ht + 1);
const n = Math.max(2, Math.round(len / 18)); for (let k = 0; k <= n; k++) { const x = (len * k) / n; q.moveTo(x, -5); q.lineTo(x, -ht); }
q.moveTo(0, -5); q.lineTo(len / n, -ht / 2 - 2); q.moveTo(len, -5); q.lineTo(len - len / n, -ht / 2 - 2);
if (rh) { q.moveTo(len / 2, -ht); q.lineTo(len / 2, -ht - rh + 3); }
q.stroke(); q.lineCap = "round";
}
function sgBarrel(q: SgCtx, p: SgPt) {
const gr = q.createLinearGradient(p[0] - 5, 0, p[0] + 5, 0); gr.addColorStop(0, "#b07a44"); gr.addColorStop(0.4, "#8a5a30"); gr.addColorStop(1, "#4f3218"); q.fillStyle = gr;
q.beginPath(); q.moveTo(p[0] - 4.5, p[1]); q.quadraticCurveTo(p[0] - 6, p[1] - 6, p[0] - 4.5, p[1] - 12); q.lineTo(p[0] + 4.5, p[1] - 12); q.quadraticCurveTo(p[0] + 6, p[1] - 6, p[0] + 4.5, p[1]); q.closePath(); q.fill();
q.strokeStyle = "#2e2e30"; q.lineWidth = 1; for (const z of [2.5, 9.5]) { q.beginPath(); q.ellipse(p[0], p[1] - z, 5.2, 1.6, 0, 0, 3.15); q.stroke(); }
q.fillStyle = "#a8743f"; q.beginPath(); q.ellipse(p[0], p[1] - 12, 4.5, 1.8, 0, 0, 6.283); q.fill(); q.fillStyle = "#7a1f3a"; q.beginPath(); q.ellipse(p[0], p[1] - 12, 3.2, 1.1, 0, 0, 6.283); q.fill();
}
function sgCyl(q: SgCtx, c: SgPt, rx: number, ry: number, z0: number, z1: number, fill: string | CanvasGradient | CanvasPattern) {
q.beginPath(); q.moveTo(c[0] - rx, c[1] - z0); q.lineTo(c[0] - rx, c[1] - z1); q.ellipse(c[0], c[1] - z1, rx, ry, 0, Math.PI, 0, false); q.lineTo(c[0] + rx, c[1] - z0); q.ellipse(c[0], c[1] - z0, rx, ry, 0, 0, Math.PI, false); q.closePath(); q.fillStyle = fill; q.fill();
}
function sgCylShade(q: SgCtx, c: SgPt, rx: number, ry: number, z0: number, z1: number, a = 0.5) {
const gr = q.createLinearGradient(c[0] - rx, 0, c[0] + rx, 0); gr.addColorStop(0, "rgba(255,245,225,.16)"); gr.addColorStop(0.3, "rgba(255,255,255,.08)"); gr.addColorStop(0.6, "rgba(0,0,0,.05)"); gr.addColorStop(1, "rgba(20,10,30," + a + ")");
sgCyl(q, c, rx, ry, z0, z1, gr);
}
function sgKvarnSpr() {
return sgSpr("hb_kvarn", -72, -112, 144, 175, (q) => {
const c = sgP(1, 1), st = SG_TX.stone();
q.fillStyle = sgIsoPat(q, SG_TX.cob(), 160); q.beginPath(); q.ellipse(c[0], c[1], 42, 21, 0, 0, 6.283); q.fill(); q.strokeStyle = "rgba(60,50,40,.35)"; q.lineWidth = 1.2; q.stroke();
sgCyl(q, c, 31, 15.5, 0, 6, sgFlatPat(q, st)); sgCylShade(q, c, 31, 15.5, 0, 6, 0.45);
q.fillStyle = "#b9b2a4"; q.beginPath(); q.ellipse(c[0], c[1] - 6, 31, 15.5, 0, 0, 6.283); q.fill();
const H = 64, r0 = 26, r1 = 17;
q.beginPath(); q.moveTo(c[0] - r0, c[1] - 6); q.lineTo(c[0] - r1, c[1] - H); q.ellipse(c[0], c[1] - H, r1, r1 / 2, 0, Math.PI, 0, false); q.lineTo(c[0] + r0, c[1] - 6); q.ellipse(c[0], c[1] - 6, r0, r0 / 2, 0, 0, Math.PI, false); q.closePath();
q.fillStyle = "#cfc6b4"; q.fill(); q.save(); q.clip();
q.lineWidth = 0.9;
for (let z = 6, row = 0; z < H; z += 6.5, row++) {
const rr = r0 + ((r1 - r0) * (z - 6)) / (H - 6), rn = r0 + ((r1 - r0) * Math.min(H, z + 6.5 - 6)) / (H - 6);
for (let k = 0; k < 9; k++) { const t0 = ((k + (row % 2) * 0.5) / 9) * Math.PI, t1 = ((k + 1 + (row % 2) * 0.5) / 9) * Math.PI, j = sgHash2(k, row, 5); q.fillStyle = sgRgba(196 + (j - 0.5) * 40, 186 + (j - 0.5) * 40, 168 + (j - 0.5) * 36); q.beginPath(); q.ellipse(c[0], c[1] - z, rr, rr / 2, 0, t0, t1, false); q.ellipse(c[0], c[1] - z - 6.5, rn, rn / 2, 0, t1, t0, true); q.closePath(); q.fill(); q.strokeStyle = "rgba(80,68,55,.55)"; q.stroke(); }
}
sgCylShade(q, c, r0, r0 / 2, 0, H, 0.55); q.restore();
q.fillStyle = "#8f8676"; sgRR(q, c[0] - 8, c[1] + 13 - 26, 16, 22, 7); q.fill(); q.fillStyle = sgFlatPat(q, SG_TX.dark()); sgRR(q, c[0] - 6, c[1] + 13 - 24, 12, 20, 6); q.fill(); q.fillStyle = "#1b1b1d"; q.fillRect(c[0] - 6, c[1] - 6, 5, 1.6); q.fillRect(c[0] - 6, c[1] + 2, 5, 1.6); q.fillStyle = "rgba(0,0,0,.35)"; q.fillRect(c[0] - 6, c[1] + 11, 12, 2);
q.fillStyle = "#6f6656"; sgRR(q, c[0] - 5, c[1] - 44, 10, 12, 5); q.fill(); q.fillStyle = "#ffd98a"; sgRR(q, c[0] - 3.6, c[1] - 42.6, 7.2, 9.6, 3.6); q.fill(); q.fillStyle = "#6f6656"; q.fillRect(c[0] - 0.6, c[1] - 42.6, 1.2, 9.6);
q.beginPath(); q.moveTo(c[0] - 22, c[1] - H + 2); q.quadraticCurveTo(c[0] - 14, c[1] - H - 26, c[0], c[1] - H - 32); q.quadraticCurveTo(c[0] + 14, c[1] - H - 26, c[0] + 22, c[1] - H + 2); q.ellipse(c[0], c[1] - H + 2, 22, 9, 0, 0, Math.PI, false); q.closePath();
q.fillStyle = sgFlatPat(q, SG_TX.rWood(), 1 / 4); q.fill(); const gr = q.createLinearGradient(c[0] - 22, c[1] - H - 30, c[0] + 22, c[1] - H); gr.addColorStop(0, "rgba(255,240,210,.25)"); gr.addColorStop(0.5, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(15,5,20,.45)"); q.fillStyle = gr; q.fill();
q.strokeStyle = "#4a3020"; q.lineWidth = 2.6; q.beginPath(); q.ellipse(c[0], c[1] - H + 2, 22, 9, 0, 0.15, Math.PI - 0.15, false); q.stroke();
q.fillStyle = "#4a3020"; q.beginPath(); q.arc(c[0], c[1] - H - 32, 2.2, 0, 6.283); q.fill();
});
}
const SG_KHUB: SgPt = [sgWX(1, 1) + 4, sgWY(1, 1) - 70];
function sgBlades(g: SgCtx, ax: number, ay: number, ang: number, al: number) {
g.save(); g.globalAlpha = al; g.translate(ax + SG_KHUB[0], ay + SG_KHUB[1]); g.transform(0.88, 0.1, 0, 1, 0, 0); g.rotate(ang);
for (let k = 0; k < 4; k++) {
g.rotate(Math.PI / 2);
g.strokeStyle = "#5a3a1e"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -50); g.stroke();
g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(1.5, -48, 10, 38);
g.fillStyle = "#f4ecd8"; g.fillRect(1, -49, 10, 38); g.fillStyle = "rgba(160,130,90,.22)"; g.fillRect(6, -49, 5, 38);
g.strokeStyle = "#8a6a44"; g.lineWidth = 0.7; g.strokeRect(1, -49, 10, 38); g.beginPath(); for (let y = -42; y < -11; y += 7) { g.moveTo(1, y); g.lineTo(11, y); } g.moveTo(6, -49); g.lineTo(6, -11); g.stroke();
}
g.fillStyle = "#3a2614"; g.beginPath(); g.arc(0, 0, 4.2, 0, 6.283); g.fill(); g.fillStyle = "#8a6a44"; g.beginPath(); g.arc(-1, -1, 1.6, 0, 6.283); g.fill();
g.restore(); g.globalAlpha = 1;
}
function sgSilo() {
return sgSpr("silo", -34, -112, 68, 150, (q) => {
const c = sgP(0.5, 0.5);
sgCyl(q, c, 23, 11.5, 0, 6, sgFlatPat(q, SG_TX.cob())); sgCylShade(q, c, 23, 11.5, 0, 6, 0.4); q.fillStyle = "#c4bcac"; q.beginPath(); q.ellipse(c[0], c[1] - 6, 23, 11.5, 0, 0, 6.283); q.fill();
const rx = 19, ry = 9.5, H = 78;
const gr = q.createLinearGradient(c[0] - rx, 0, c[0] + rx, 0); gr.addColorStop(0, "#9aa6ad"); gr.addColorStop(0.22, "#eef3f5"); gr.addColorStop(0.5, "#b9c3c8"); gr.addColorStop(0.8, "#7f8a90"); gr.addColorStop(1, "#5d676d");
sgCyl(q, c, rx, ry, 6, H, gr);
q.lineWidth = 0.8; for (let k = 1; k < 24; k++) { const th = (k / 24) * Math.PI, x = c[0] + rx * Math.cos(th), yb = c[1] - 6 + ry * Math.sin(th), yt = c[1] - H + ry * Math.sin(th); q.strokeStyle = k % 2 ? "rgba(255,255,255,.32)" : "rgba(40,50,60,.18)"; q.beginPath(); q.moveTo(x, yb); q.lineTo(x, yt); q.stroke(); }
for (const z of [22, 40, 58]) { q.strokeStyle = "rgba(40,50,60,.45)"; q.lineWidth = 1.4; q.beginPath(); q.ellipse(c[0], c[1] - z, rx, ry, 0, 0, Math.PI); q.stroke(); q.strokeStyle = "rgba(255,255,255,.4)"; q.lineWidth = 0.8; q.beginPath(); q.ellipse(c[0], c[1] - z + 1.4, rx, ry, 0, 0.2, Math.PI - 0.2); q.stroke(); }
q.strokeStyle = "#b8322a"; q.lineWidth = 3; q.beginPath(); q.ellipse(c[0], c[1] - H + 6, rx, ry, 0, 0, Math.PI); q.stroke();
q.beginPath(); q.moveTo(c[0] - rx, c[1] - H); q.quadraticCurveTo(c[0] - rx * 0.8, c[1] - H - 20, c[0], c[1] - H - 21); q.quadraticCurveTo(c[0] + rx * 0.8, c[1] - H - 20, c[0] + rx, c[1] - H); q.ellipse(c[0], c[1] - H, rx, ry, 0, 0, Math.PI, false); q.closePath();
q.fillStyle = sgRadial(q, c[0] - 7, c[1] - H - 14, 30, "#f6fafb", "#6f7a80"); q.fill();
q.fillStyle = "#6f7a80"; q.fillRect(c[0] - 2.5, c[1] - H - 25, 5, 5); q.fillStyle = "#9aa6ad"; q.beginPath(); q.ellipse(c[0], c[1] - H - 25, 3.6, 1.6, 0, 0, 6.283); q.fill();
const lx = c[0] + rx * Math.cos(0.32 * Math.PI), ly = c[1] + ry * Math.sin(0.32 * Math.PI);
q.strokeStyle = "#4b5358"; q.lineWidth = 1; q.beginPath(); q.moveTo(lx - 2.5, ly - 6); q.lineTo(lx - 2.5, ly - H + 4); q.moveTo(lx + 2.5, ly - 6); q.lineTo(lx + 2.5, ly - H + 4); for (let z = 10; z < H - 4; z += 5) { q.moveTo(lx - 2.5, ly - z); q.lineTo(lx + 2.5, ly - z); } q.stroke();
});
}
function sgBoard() {
return sgSpr("board", -26, -80, 124, 130, (q) => {
const X0 = 0.04, X1 = 1.96, Y = 0.62;
sgFaceL(q, X0, X1, Y, (f, len) => {
for (const px of [5, len - 10]) { const gr = f.createLinearGradient(px, 0, px + 5, 0); gr.addColorStop(0, "#8a5a32"); gr.addColorStop(1, "#4f3218"); f.fillStyle = gr; f.fillRect(px, -60, 5, 60); f.fillStyle = "rgba(0,0,0,.35)"; f.fillRect(px, -2, 5, 2); }
f.fillStyle = sgFlatPat(f, SG_TX.wood()); f.fillRect(0, -60, len, 33); f.fillStyle = "rgba(0,0,0,.15)"; f.fillRect(0, -60, len, 33);
f.fillStyle = "#c79a62"; f.fillRect(3, -57, len - 6, 27); f.fillStyle = "rgba(90,50,20,.25)"; for (let i = 0; i < 60; i++) f.fillRect(3 + sgHash2(i, 1) * (len - 7), -57 + sgHash2(i, 2) * 26, 1, 1);
for (let n = 0; n < 3; n++) { const x = 6 + n * ((len - 12) / 3), w = (len - 12) / 3 - 4; f.fillStyle = "rgba(0,0,0,.2)"; f.fillRect(x + 1, -54, w, 21); f.fillStyle = "#fffaf0"; f.fillRect(x, -55, w, 21); f.strokeStyle = "#b9aa8a"; f.lineWidth = 0.7; f.beginPath(); for (const yy of [-48, -44, -40]) { f.moveTo(x + 2, yy); f.lineTo(x + w - 2 - (yy % 3), yy); } f.stroke(); f.fillStyle = "#d83a3a"; f.beginPath(); f.arc(x + w / 2, -53.5, 1.3, 0, 6.283); f.fill(); }
f.fillStyle = "#5a3820"; sgRR(f, len * 0.06, -71, len * 0.88, 10, 2.5); f.fill(); f.fillStyle = "#fff1cf"; f.font = "900 6.4px system-ui, sans-serif"; f.textAlign = "center"; f.fillText("BESTÄLLNINGAR", len / 2, -63.6);
f.fillStyle = "#4a2e18"; f.beginPath(); f.moveTo(-4, -60); f.lineTo(len + 4, -60); f.lineTo(len + 2, -63); f.lineTo(-2, -63); f.closePath(); f.fill();
});
sgFaceR(q, X1, Y, Y - 0.08, (f, len) => { f.fillStyle = "#3e2614"; f.fillRect(0, -63, len, 36); });
});
}
function sgCoop() {
return sgSpr("coop", -60, -70, 110, 125, (q) => {
sgHouse(q, { x0: 0.12, y0: 0.1, w: 1.15, h: 1.0, i: 0, pz: 3, ht: 18, rh: 12, ov: 0.1, wall: SG_TX.falu(), roof: SG_TX.rDark(), trim: "#f3eee2", board: "#efe8d8", corner: true,
gable: (f, len) => { f.fillStyle = "#f3eee2"; sgRR(f, len / 2 - 5, -15, 10, 12, 4.5); f.fill(); f.fillStyle = "#1e110a"; sgRR(f, len / 2 - 3.6, -13.6, 7.2, 10.6, 3.6); f.fill(); },
side: (f, len) => { sgWin(f, len / 2 - 3, -14, 6, 5, "#f3eee2", false); } });
const a = sgP(0.5, 1.1, 3), b = sgP(0.5, 1.45, 0); q.strokeStyle = "#a57a4a"; q.lineWidth = 4; q.beginPath(); q.moveTo(a[0], a[1]); q.lineTo(b[0], b[1]); q.stroke(); q.strokeStyle = "#6d4a2a"; q.lineWidth = 0.6; for (let t = 0.2; t < 1; t += 0.25) { q.beginPath(); q.moveTo(a[0] + (b[0] - a[0]) * t - 2, a[1] + (b[1] - a[1]) * t); q.lineTo(a[0] + (b[0] - a[0]) * t + 2, a[1] + (b[1] - a[1]) * t); q.stroke(); }
});
}
function sgTrough() {
return sgSpr("trough", -30, -20, 60, 50, (q) => {
sgBox(q, 0.18, 0.4, 0.82, 0.62, 0, 8, SG_TX.wood(), SG_TX.wood(), null, 0.3, 0);
sgFill(q, sgTop(0.18, 0.4, 0.82, 0.62, 8), "#7a5230"); sgFill(q, sgTop(0.22, 0.44, 0.78, 0.58, 7.6), "#4f9fd0"); sgFill(q, sgTop(0.22, 0.44, 0.5, 0.5, 7.7), "rgba(255,255,255,.4)");
});
}

/* ---- träd, grödor, dekor ---- */
function sgCanopy(q: SgCtx, r: () => number, cx: number, cy: number, rx: number, ry: number, n: number, pal: string[], rad: number) {
const pf: [number, number, number][] = [];
for (let k = 0; k < n; k++) { const a = r() * 6.283, d = Math.sqrt(r()); pf.push([cx + Math.cos(a) * d * rx, cy + Math.sin(a) * d * ry, rad * (0.7 + r() * 0.55)]); }
pf.push([cx, cy - ry * 0.55, rad * 1.1]); pf.sort((a, b) => a[1] - b[1]);
for (const [x, y, s] of pf) { q.fillStyle = pal[3]; q.beginPath(); q.arc(x + 1.6, y + 2.6, s + 0.8, 0, 6.283); q.fill(); }
for (const [x, y, s] of pf) { const gr = q.createRadialGradient(x - s * 0.38, y - s * 0.45, s * 0.1, x, y, s * 1.15); gr.addColorStop(0, pal[0]); gr.addColorStop(0.5, pal[1]); gr.addColorStop(1, pal[2]); q.fillStyle = gr; q.beginPath(); q.arc(x, y, s, 0, 6.283); q.fill(); }
q.save(); q.beginPath(); for (const [x, y, s] of pf) { q.moveTo(x + s, y); q.arc(x, y, s, 0, 6.283); } q.clip();
for (let i = 0; i < n * 22; i++) { const x = cx + (r() - 0.5) * rx * 2.4, y = cy + (r() - 0.5) * ry * 2.6; q.fillStyle = r() < 0.55 ? "rgba(20,60,20,.32)" : "rgba(200,240,140,.32)"; q.beginPath(); q.ellipse(x, y, 1.6, 1, r() * 3, 0, 6.283); q.fill(); }
const sh = q.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry); sh.addColorStop(0, "rgba(255,250,200,.12)"); sh.addColorStop(0.5, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(8,30,10,.38)"); q.fillStyle = sh; q.fillRect(cx - rx - rad * 2, cy - ry - rad * 2, (rx + rad * 2) * 2, (ry + rad * 2) * 2);
q.restore();
}
function sgTrunk(q: SgCtx, w: number, h: number, light: boolean) {
q.beginPath(); q.moveTo(-w - 1.5, 0); q.quadraticCurveTo(-w * 0.7, -h * 0.5, -w * 0.55, -h); q.lineTo(w * 0.55, -h); q.quadraticCurveTo(w * 0.7, -h * 0.5, w + 1.5, 0); q.closePath();
const gr = q.createLinearGradient(-w, 0, w, 0); if (light) { gr.addColorStop(0, "#fbf8f0"); gr.addColorStop(0.6, "#e4dfd2"); gr.addColorStop(1, "#a8a294"); } else { gr.addColorStop(0, "#8f6644"); gr.addColorStop(0.5, "#6a4428"); gr.addColorStop(1, "#3a2414"); } q.fillStyle = gr; q.fill();
if (light) { q.fillStyle = "#2a2622"; for (let i = 0; i < 9; i++) { const y = -3 - i * (h / 9.5), x = (sgHash2(i, 3) - 0.6) * w; q.fillRect(x, y, w * (0.5 + sgHash2(i, 4) * 0.6), 1); } }
else { q.strokeStyle = "rgba(25,12,5,.45)"; q.lineWidth = 0.8; for (let i = 0; i < 5; i++) { const x = (i / 4 - 0.5) * w * 1.2; q.beginPath(); q.moveTo(x, -1); q.lineTo(x * 0.7 + Math.sin(i) * 0.6, -h + 2); q.stroke(); } }
}
const SG_TREE: Record<string, { hc: number; rx: number; ry: number; h: number }> = { ek: { hc: 46, rx: 22, ry: 10, h: 72 }, apel: { hc: 36, rx: 18, ry: 8, h: 58 }, bjork: { hc: 58, rx: 15, ry: 7, h: 84 }, gran: { hc: 40, rx: 15, ry: 7, h: 88 }, busk: { hc: 10, rx: 13, ry: 6, h: 22 } };
function sgTreeSpr(kind: string, v: number) {
return sgSpr("tr_" + kind + v, -42, -112, 84, 124, (q) => {
const r = sgRng(v * 131 + kind.length * 7 + 1);
if (kind === "gran") {
q.fillStyle = "#4a3020"; q.fillRect(-2.2, -12, 4.4, 13);
const n = 6; for (let k = 0; k < n; k++) {
const yb = -6 - k * 12, w = 25 - k * 3.7, th = 19;
q.beginPath(); q.moveTo(0, yb - th); q.lineTo(w, yb); const steps = 7; for (let s = 1; s <= steps; s++) { const x = w - (2 * w * s) / steps; q.lineTo(x + w / steps, yb + 2.6 + r() * 1.5); q.lineTo(x, yb - 0.5); } q.closePath();
const gr = q.createLinearGradient(-w, 0, w, 0); gr.addColorStop(0, "#5ea85a"); gr.addColorStop(0.4, "#357a3e"); gr.addColorStop(1, "#1a4526"); q.fillStyle = gr; q.fill();
q.strokeStyle = "rgba(10,35,15,.35)"; q.lineWidth = 1; q.stroke();
q.strokeStyle = "rgba(180,230,160,.3)"; q.lineWidth = 0.8; q.beginPath(); for (let s = 0; s < 5; s++) { const x = -w * 0.8 + r() * w * 0.9; q.moveTo(x, yb - 2); q.lineTo(x * 0.6, yb - th * 0.6); } q.stroke();
}
return;
}
if (kind === "busk") { sgCanopy(q, r, 0, -9, 11, 5, 9, ["#9ad468", "#5ea844", "#2f6d2c", "#285a24"], 7); if (v % 2) { for (let i = 0; i < 7; i++) { q.fillStyle = ["#ffffff", "#f6d34a", "#e85b8a"][i % 3]; q.beginPath(); q.arc((r() - 0.5) * 20, -6 - r() * 9, 1.3, 0, 6.283); q.fill(); } } return; }
const T = SG_TREE[kind], birch = kind === "bjork";
sgTrunk(q, birch ? 2.4 : 4.2, T.hc - 6, birch);
q.strokeStyle = birch ? "#3a3530" : "#4f3220"; q.lineWidth = birch ? 1.1 : 2; q.beginPath(); for (const s of [-1, 1]) { q.moveTo(0, -T.hc + 12); q.quadraticCurveTo(s * 5, -T.hc + 2, s * 10, -T.hc - 4); } q.stroke();
const pal = birch ? ["#c8ec8c", "#86c254", "#3f7f2e", "#356b28"] : kind === "apel" ? ["#a6dc6e", "#5fae45", "#2c6a2a", "#265a22"] : ["#98d266", "#56a442", "#2a6528", "#24561f"];
sgCanopy(q, r, 0, -T.hc - 4, T.rx, T.ry * 1.5, birch ? 18 : 15, pal, birch ? 7.5 : 10);
if (kind === "apel") { for (let i = 0; i < 11; i++) { const x = (r() - 0.5) * T.rx * 1.8, y = -T.hc - 4 + (r() - 0.4) * T.ry * 2.6; q.fillStyle = sgRadial(q, x - 0.7, y - 0.7, 2.6, "#ff7a6a", "#b81d1d"); q.beginPath(); q.arc(x, y, 2.2, 0, 6.283); q.fill(); q.fillStyle = "rgba(255,255,255,.6)"; q.fillRect(x - 1.1, y - 1.2, 0.8, 0.8); } for (const [x, y] of [[9, 3], [-7, 4]]) { q.fillStyle = "#c62a24"; q.beginPath(); q.arc(x, y, 1.9, 0, 6.283); q.fill(); } }
});
}
function sgTreeShadow(kind: string) {
const T = SG_TREE[kind];
return sgSpr("sht_" + kind, -24, -24, 100, 48, (q) => sgSoft(q, kind === "busk" ? 0.24 : 0.3, 3.5, (g) => {
const o = sgSh(0, 0, T.hc); 
if (kind === "gran") { const tip = sgSh(0, 0, T.h); g.moveTo(-9, 1); g.lineTo(tip[0], tip[1]); g.lineTo(9, 4); g.closePath(); g.moveTo(o[0] + T.rx, o[1]); g.ellipse(o[0], o[1] + 1, T.rx, T.ry, 0, 0, 6.283); return; }
g.moveTo(-2, 0); g.lineTo(o[0] - 2, o[1]); g.lineTo(o[0] + 2, o[1] + 1); g.lineTo(2, 1); g.closePath(); g.moveTo(o[0] + T.rx, o[1]); g.ellipse(o[0], o[1], T.rx, T.ry, 0, 0, 6.283);
}));
}
function sgCropSpr(k: string, stage: number) {
return sgSpr("cr_" + k + stage, -16, -44, 32, 50, (q) => {
const r = sgRng(k.length * 13 + stage);
if (stage === 0) { q.strokeStyle = "#4d9a32"; q.lineWidth = 1.3; q.beginPath(); q.moveTo(0, 0); q.lineTo(0, -6); q.stroke(); q.fillStyle = "#86d65a"; q.beginPath(); q.ellipse(-3, -6.5, 3.4, 1.7, -0.5, 0, 6.283); q.ellipse(3, -7, 3.4, 1.7, 0.5, 0, 6.283); q.fill(); return; }
if (stage === 1) { for (let i = 0; i < 6; i++) { const a = -1.2 + (i / 5) * 2.4, l = 9 + r() * 4; q.strokeStyle = i % 2 ? "#3f8f2a" : "#5fb43e"; q.lineWidth = 2.2; q.beginPath(); q.moveTo(0, 0); q.quadraticCurveTo(Math.sin(a) * l * 0.4, -l * 0.7, Math.sin(a) * l, -l * Math.cos(a) * 0.9); q.stroke(); } return; }
if (k === "vete") { for (let i = 0; i < 9; i++) { const x = (i - 4) * 1.6, top = -24 - r() * 5, lean = (i - 4) * 0.7; q.strokeStyle = "#c49432"; q.lineWidth = 1.1; q.beginPath(); q.moveTo(x * 0.5, 0); q.quadraticCurveTo(x, top * 0.5, x + lean, top); q.stroke(); for (let s = 0; s < 5; s++) { const yy = top + s * 1.9; q.fillStyle = s % 2 ? "#e8bd4a" : "#f6d672"; q.beginPath(); q.ellipse(x + lean - 0.9, yy, 1.1, 1.6, -0.4, 0, 6.283); q.ellipse(x + lean + 0.9, yy + 0.8, 1.1, 1.6, 0.4, 0, 6.283); q.fill(); } q.strokeStyle = "rgba(240,210,120,.8)"; q.lineWidth = 0.4; q.beginPath(); q.moveTo(x + lean, top); q.lineTo(x + lean - 1, top - 5); q.moveTo(x + lean, top); q.lineTo(x + lean + 1.4, top - 4.5); q.stroke(); } return; }
if (k === "morot") { q.fillStyle = "#3a2410"; q.beginPath(); q.ellipse(0, 0, 6, 2.4, 0, 0, 6.283); q.fill(); q.fillStyle = "#f08a24"; q.beginPath(); q.ellipse(0, -1, 3.6, 2.2, 0, 0, 6.283); q.fill(); q.fillStyle = "#ffb060"; q.fillRect(-1.6, -2.4, 1.4, 1); for (let i = 0; i < 7; i++) { const a = -1.1 + (i / 6) * 2.2, l = 13 + r() * 5; const ex = Math.sin(a) * l, ey = -Math.cos(a) * l; q.strokeStyle = "#3d8a2a"; q.lineWidth = 1.1; q.beginPath(); q.moveTo(0, -2); q.quadraticCurveTo(ex * 0.3, ey * 0.6, ex, ey); q.stroke(); for (let s = 0.35; s < 1; s += 0.16) { q.fillStyle = s > 0.7 ? "#7ccc4e" : "#4fa236"; q.beginPath(); q.ellipse(ex * s * 0.9 + (ex * 0.3) * (1 - s) * 0.4, ey * s, 2.2, 1, a + 1.2, 0, 6.283); q.ellipse(ex * s * 0.9 - 1.2, ey * s + 0.6, 2, 0.9, a - 1.2, 0, 6.283); q.fill(); } } return; }
if (k === "jordgubbe") { for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283, x = Math.cos(a) * 6, y = -4 + Math.sin(a) * 3; for (let l = 0; l < 3; l++) { const la = a + (l - 1) * 0.8; q.fillStyle = l === 1 ? "#4ea33a" : "#3d8a2e"; q.beginPath(); q.ellipse(x + Math.cos(la) * 2.6, y - 2 + Math.sin(la) * 1.6, 2.8, 2, la, 0, 6.283); q.fill(); } } for (const [x, y] of [[-5, -1], [4, -2], [0, 1], [6, 1]]) { q.fillStyle = sgRadial(q, x - 0.8, y - 1, 3.4, "#ff6a5a", "#c01a24"); q.beginPath(); q.moveTo(x - 2.4, y - 2); q.quadraticCurveTo(x, y - 3.4, x + 2.4, y - 2); q.quadraticCurveTo(x + 1.8, y + 2, x, y + 3); q.quadraticCurveTo(x - 1.8, y + 2, x - 2.4, y - 2); q.fill(); q.fillStyle = "#ffe27a"; for (let s = 0; s < 4; s++) q.fillRect(x - 1.4 + (s % 2) * 2, y - 1 + Math.floor(s / 2) * 1.8, 0.6, 0.6); q.fillStyle = "#3f8f2a"; q.fillRect(x - 1.2, y - 3, 2.4, 0.9); } q.fillStyle = "#fff"; q.beginPath(); q.arc(-1, -8, 1.6, 0, 6.283); q.fill(); q.fillStyle = "#f6d34a"; q.beginPath(); q.arc(-1, -8, 0.6, 0, 6.283); q.fill(); return; }
if (k === "majs") { q.strokeStyle = "#5a9a36"; q.lineWidth = 2; q.beginPath(); q.moveTo(0, 0); q.lineTo(0.5, -38); q.stroke(); for (let i = 0; i < 6; i++) { const y = -6 - i * 5.5, s = i % 2 ? 1 : -1; q.strokeStyle = i % 2 ? "#4c9a32" : "#6cb848"; q.lineWidth = 1.8; q.beginPath(); q.moveTo(0, y); q.quadraticCurveTo(s * 8, y - 6, s * 13, y + 1); q.stroke(); } q.fillStyle = "#5aa03a"; q.beginPath(); q.ellipse(3.4, -20, 2.8, 6, 0.25, 0, 6.283); q.fill(); q.fillStyle = "#f6cf3a"; q.beginPath(); q.ellipse(3.8, -22, 2.1, 4.6, 0.25, 0, 6.283); q.fill(); q.fillStyle = "rgba(200,140,20,.55)"; for (let s = 0; s < 8; s++) q.fillRect(2.8 + (s % 2) * 1.4, -25.5 + Math.floor(s / 2) * 1.9, 0.7, 0.7); q.strokeStyle = "#d9b25a"; q.lineWidth = 0.7; q.beginPath(); for (let s = -2; s <= 2; s++) { q.moveTo(0.5, -38); q.lineTo(0.5 + s * 2, -43 + Math.abs(s)); } q.stroke(); return; }
if (k === "solros") { q.strokeStyle = "#4c8f2e"; q.lineWidth = 2; q.beginPath(); q.moveTo(0, 0); q.quadraticCurveTo(1, -16, 0, -30); q.stroke(); for (const [y, s] of [[-10, -1], [-17, 1]]) { q.fillStyle = "#4fa236"; q.beginPath(); q.ellipse(s * 5, y, 5, 3, s * 0.5, 0, 6.283); q.fill(); } q.save(); q.translate(0, -32); q.scale(1, 0.92); for (let i = 0; i < 14; i++) { q.rotate(6.283 / 14); q.fillStyle = i % 2 ? "#ffd02a" : "#f6b21a"; q.beginPath(); q.ellipse(0, -7.5, 2.1, 4.2, 0, 0, 6.283); q.fill(); } q.fillStyle = sgRadial(q, -1, -1, 6, "#8a5a24", "#3a2210"); q.beginPath(); q.arc(0, 0, 5, 0, 6.283); q.fill(); q.fillStyle = "rgba(255,210,120,.35)"; for (let s = 0; s < 10; s++) { const a = s * 2.4, d = (s / 10) * 4; q.fillRect(Math.cos(a) * d, Math.sin(a) * d, 0.7, 0.7); } q.restore(); return; }
q.fillStyle = "#5a3a22"; q.fillRect(-1.2, -14, 2.4, 14); sgCanopy(q, r, 0, -20, 8, 5, 8, ["#a6dc6e", "#5fae45", "#2c6a2a", "#265a22"], 5.5); for (let i = 0; i < 6; i++) { const x = (r() - 0.5) * 14, y = -20 + (r() - 0.5) * 10; q.fillStyle = sgRadial(q, x - 0.5, y - 0.5, 2.2, "#ff7a6a", "#b81d1d"); q.beginPath(); q.arc(x, y, 1.8, 0, 6.283); q.fill(); }
});
}
function sgAkerSpr() {
return sgSpr("aker", -36, -12, 72, 50, (q) => {
const w = SG_TX.wood();
sgBox(q, 0.04, 0.04, 0.96, 0.96, 0, 5, w, w, sgIsoPat(q, SG_TX.pine(), 60), 0.3, 0);
sgFill(q, sgTop(0.11, 0.11, 0.89, 0.89, 5.1), sgIsoPat(q, SG_TX.soil(), 96));
const a = sgTop(0.11, 0.11, 0.89, 0.89, 5.1); q.strokeStyle = "rgba(30,15,5,.55)"; q.lineWidth = 1.4; q.beginPath(); q.moveTo(a[3][0], a[3][1]); q.lineTo(a[0][0], a[0][1]); q.lineTo(a[1][0], a[1][1]); q.stroke();
q.strokeStyle = "rgba(255,240,210,.35)"; q.lineWidth = 0.8; const b = sgTop(0.04, 0.04, 0.96, 0.96, 5); q.beginPath(); q.moveTo(b[3][0], b[3][1]); q.lineTo(b[2][0], b[2][1]); q.lineTo(b[1][0], b[1][1]); q.stroke();
});
}
function sgDecoSpr(k: string) {
return sgSpr("dk_" + k, -60, -110, 120, 185, (q) => {
const c = sgP(0.5, 0.5);
if (k === "brunn") {
const st = SG_TX.stone(); sgCyl(q, c, 15, 7.5, 0, 12, sgFlatPat(q, st, 1 / 4)); sgCylShade(q, c, 15, 7.5, 0, 12, 0.45);
q.fillStyle = "#a59c8c"; q.beginPath(); q.ellipse(c[0], c[1] - 12, 15, 7.5, 0, 0, 6.283); q.fill(); q.fillStyle = sgRadial(q, c[0], c[1] - 12, 11, "#16384e", "#2f6a8e"); q.beginPath(); q.ellipse(c[0], c[1] - 12, 11, 5.4, 0, 0, 6.283); q.fill();
for (const s of [-1, 1]) { const gr = q.createLinearGradient(c[0] + s * 13 - 2, 0, c[0] + s * 13 + 2, 0); gr.addColorStop(0, "#9a6a3e"); gr.addColorStop(1, "#4f3218"); q.fillStyle = gr; q.fillRect(c[0] + s * 13 - 1.8, c[1] - 38, 3.6, 28); }
q.strokeStyle = "#5a3a1e"; q.lineWidth = 1.8; q.beginPath(); q.moveTo(c[0] - 13, c[1] - 30); q.lineTo(c[0] + 13, c[1] - 30); q.stroke(); q.strokeStyle = "#cbb68c"; q.lineWidth = 0.6; q.beginPath(); q.moveTo(c[0] + 2, c[1] - 30); q.lineTo(c[0] + 2, c[1] - 19); q.stroke();
q.fillStyle = "#7a5230"; q.fillRect(c[0] - 1, c[1] - 20, 6, 5); q.fillStyle = "#2e2e30"; q.fillRect(c[0] - 1, c[1] - 20, 6, 1);
q.beginPath(); q.moveTo(c[0] - 19, c[1] - 35); q.lineTo(c[0], c[1] - 48); q.lineTo(c[0] + 19, c[1] - 35); q.lineTo(c[0] + 17, c[1] - 33); q.lineTo(c[0], c[1] - 45); q.lineTo(c[0] - 17, c[1] - 33); q.closePath(); q.fillStyle = "#4a2e18"; q.fill();
q.beginPath(); q.moveTo(c[0] - 18, c[1] - 36); q.lineTo(c[0], c[1] - 48); q.lineTo(c[0] + 6, c[1] - 44); q.lineTo(c[0] - 11, c[1] - 32); q.closePath(); q.fillStyle = sgFlatPat(q, SG_TX.rWood(), 1 / 5); q.fill();
q.beginPath(); q.moveTo(c[0] + 18, c[1] - 36); q.lineTo(c[0], c[1] - 48); q.lineTo(c[0] + 6, c[1] - 44); q.lineTo(c[0] + 23, c[1] - 32); q.closePath(); q.fillStyle = sgFlatPat(q, SG_TX.rWood(), 1 / 5); q.fill(); q.fillStyle = "rgba(20,10,30,.35)"; q.fill();
return;
}
if (k === "bikupa") {
for (const [x, y] of [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]]) { const p = sgP(x, y); q.fillStyle = "#4f3218"; q.fillRect(p[0] - 1, p[1] - 6, 2, 6); }
sgBox(q, 0.22, 0.22, 0.78, 0.78, 5, 15, "#f2e6c2", "#f2e6c2", null, 0.25, 0, false); sgBox(q, 0.22, 0.22, 0.78, 0.78, 15, 25, "#f4c84a", "#f4c84a", null, 0.25, 0, false);
sgFaceL(q, 0.22, 0.78, 0.78, (f, len) => { f.fillStyle = "rgba(0,0,0,.25)"; f.fillRect(0, -15.6, len, 1.2); f.fillStyle = "#2a1a0a"; f.fillRect(len / 2 - 5, -7.5, 10, 2); });
sgBox(q, 0.17, 0.17, 0.83, 0.83, 25, 28, "#8a5a32", "#8a5a32", "#a8744a", 0.3, 0, false);
return;
}
if (k === "blomlada") {
const w = SG_TX.wood(); sgBox(q, 0.14, 0.28, 0.86, 0.72, 0, 9, w, w, null, 0.3, 0); sgFill(q, sgTop(0.18, 0.32, 0.82, 0.68, 9), "#4a2e18");
const r = sgRng(4); const fl: [number, number, string][] = []; for (let i = 0; i < 13; i++) fl.push([0.2 + r() * 0.6, 0.34 + r() * 0.32, ["#e8344a", "#f6d34a", "#9a5ae0", "#ffffff", "#ff8a3a"][i % 5]]); fl.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
for (const [x, y, col] of fl) { const p = sgP(x, y, 9); q.strokeStyle = "#3f8f2a"; q.lineWidth = 1; q.beginPath(); q.moveTo(p[0], p[1]); q.lineTo(p[0], p[1] - 6); q.stroke(); q.fillStyle = "#4fa236"; q.beginPath(); q.ellipse(p[0] - 2, p[1] - 3, 2, 1, -0.5, 0, 6.283); q.fill(); q.fillStyle = col; for (let s = 0; s < 5; s++) { const a = s * 1.256; q.beginPath(); q.arc(p[0] + Math.cos(a) * 1.7, p[1] - 7 + Math.sin(a) * 1.4, 1.3, 0, 6.283); q.fill(); } q.fillStyle = "#f6d34a"; q.beginPath(); q.arc(p[0], p[1] - 7, 0.9, 0, 6.283); q.fill(); }
return;
}
if (k === "bank") {
const w = SG_TX.pine();
for (const x of [0.2, 0.78]) { sgBox(q, x, 0.5, x + 0.05, 0.66, 0, 9, "#4f3218", "#4f3218", null, 0.3, 0); }
for (const x of [0.2, 0.78]) sgBox(q, x, 0.44, x + 0.05, 0.49, 0, 24, "#5a3a1e", "#5a3a1e", null, 0.3, 0);
sgBox(q, 0.16, 0.44, 0.86, 0.48, 14, 23, w, w, "#c8955c", 0.25, 0, false);
sgFaceL(q, 0.16, 0.86, 0.48, (f, len) => { f.fillStyle = "rgba(0,0,0,.3)"; f.fillRect(0, -18.8, len, 0.9); });
sgBox(q, 0.16, 0.5, 0.86, 0.68, 9, 11, w, w, sgIsoPat(q, w, 40), 0.25, 0, false);
return;
}
if (k === "lykta") {
q.fillStyle = sgRadial(q, c[0], c[1] - 48, 30, "rgba(255,220,130,.35)", "rgba(255,220,130,0)"); q.beginPath(); q.arc(c[0], c[1] - 48, 30, 0, 6.283); q.fill();
sgBox(q, 0.42, 0.42, 0.58, 0.58, 0, 4, "#3a3a3e", "#3a3a3e", "#55555a", 0.3, 0);
const gr = q.createLinearGradient(c[0] - 1.5, 0, c[0] + 1.5, 0); gr.addColorStop(0, "#5a5a60"); gr.addColorStop(1, "#1d1d20"); q.fillStyle = gr; q.fillRect(c[0] - 1.4, c[1] - 42, 2.8, 38);
q.fillStyle = "#26262a"; q.beginPath(); q.moveTo(c[0] - 6, c[1] - 42); q.lineTo(c[0] + 6, c[1] - 42); q.lineTo(c[0] + 5, c[1] - 44); q.lineTo(c[0] - 5, c[1] - 44); q.closePath(); q.fill();
q.fillStyle = sgRadial(q, c[0], c[1] - 49, 7, "#fff6d0", "#f0a030"); q.fillRect(c[0] - 4.5, c[1] - 54, 9, 10); q.strokeStyle = "#26262a"; q.lineWidth = 1; q.strokeRect(c[0] - 4.5, c[1] - 54, 9, 10); q.beginPath(); q.moveTo(c[0], c[1] - 54); q.lineTo(c[0], c[1] - 44); q.stroke();
q.fillStyle = "#26262a"; q.beginPath(); q.moveTo(c[0] - 7, c[1] - 54); q.lineTo(c[0], c[1] - 60); q.lineTo(c[0] + 7, c[1] - 54); q.closePath(); q.fill(); q.fillRect(c[0] - 1, c[1] - 63, 2, 3);
return;
}
if (k === "damm") {
const C = sgP(1, 1), r = sgRng(8);
const pts: SgPt[] = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283, rr = 0.78 + Math.sin(a * 3 + 1) * 0.06 + r() * 0.04; pts.push(sgP(1 + Math.cos(a) * rr, 1 + Math.sin(a) * rr)); }
sgFill(q, pts.map((p) => [C[0] + (p[0] - C[0]) * 1.12, C[1] + (p[1] - C[1]) * 1.12] as SgPt), "#b8a582");
sgPath(q, pts); const gr = q.createLinearGradient(C[0] - 40, C[1] - 20, C[0] + 40, C[1] + 20); gr.addColorStop(0, "#7cc4e4"); gr.addColorStop(0.45, "#3d8fc0"); gr.addColorStop(1, "#2a6d9c"); q.fillStyle = gr; q.fill();
q.save(); q.clip(); q.fillStyle = "rgba(0,30,60,.25)"; q.beginPath(); q.ellipse(C[0] - 4, C[1] - 6, 40, 16, 0, 0, 6.283); q.fill(); q.fillStyle = sgRadial(q, C[0] + 8, C[1] + 4, 26, "rgba(160,220,245,.5)", "rgba(0,0,0,0)"); q.fillRect(C[0] - 50, C[1] - 30, 100, 60); q.restore();
for (let i = 0; i < 24; i++) { const p = pts[i], j = r(); q.fillStyle = sgRgba(150 + j * 50, 146 + j * 46, 134 + j * 40); q.beginPath(); q.ellipse(p[0], p[1] - 1, 4 + r() * 2.5, 2.6 + r() * 1.2, 0, 0, 6.283); q.fill(); q.fillStyle = "rgba(255,255,255,.3)"; q.beginPath(); q.ellipse(p[0] - 1, p[1] - 2.4, 2, 1, 0, 0, 6.283); q.fill(); q.fillStyle = "rgba(0,0,0,.2)"; q.beginPath(); q.ellipse(p[0] + 1, p[1] + 0.8, 3.5, 1, 0, 0, 3.15); q.fill(); }
for (const [x, y] of [[0.8, 1.2], [1.3, 0.85], [1.1, 1.35]]) { const p = sgP(x, y); q.fillStyle = "#3f9a3a"; q.beginPath(); q.ellipse(p[0], p[1], 5, 2.4, 0, 0.4, 6.0); q.lineTo(p[0], p[1]); q.fill(); q.fillStyle = "rgba(255,255,255,.25)"; q.beginPath(); q.ellipse(p[0] - 1, p[1] - 0.6, 2.4, 0.9, 0, 0, 6.283); q.fill(); }
const fp = sgP(1.3, 0.85); q.fillStyle = "#ff9ac2"; for (let s = 0; s < 6; s++) { const a = s * 1.047; q.beginPath(); q.ellipse(fp[0] + Math.cos(a) * 1.6, fp[1] - 1.5 + Math.sin(a) * 0.9, 1.4, 0.8, a, 0, 6.283); q.fill(); } q.fillStyle = "#ffe27a"; q.beginPath(); q.arc(fp[0], fp[1] - 1.5, 0.8, 0, 6.283); q.fill();
const rp = sgP(0.35, 0.45); for (let i = 0; i < 9; i++) { const x = rp[0] + (i - 4) * 2.2, h = 12 + r() * 9; q.strokeStyle = i % 2 ? "#5f9a3a" : "#7cb24a"; q.lineWidth = 1.2; q.beginPath(); q.moveTo(x, rp[1]); q.quadraticCurveTo(x + 1, rp[1] - h * 0.6, x + (i - 4) * 0.6, rp[1] - h); q.stroke(); if (i % 3 === 1) { q.fillStyle = "#6b4226"; sgRR(q, x - 1.2, rp[1] - h - 1, 2.4, 6, 1.2); q.fill(); } }
return;
}
if (k === "stang") {
const gr = q.createLinearGradient(c[0] - 2, 0, c[0] + 2, 0); gr.addColorStop(0, "#c89a62"); gr.addColorStop(1, "#6a4428"); q.fillStyle = gr; q.fillRect(c[0] - 1.8, c[1] - 92, 3.6, 92);
const leaf = (x: number, y: number, s: number) => { q.fillStyle = sgHash2(Math.round(x * 10), Math.round(y * 10), 2) > 0.5 ? "#3f8f3a" : "#5fb048"; q.beginPath(); q.ellipse(x, y, 2.4 * s, 1.5 * s, (x + y) % 3, 0, 6.283); q.fill(); };
for (let y = 4; y < 90; y += 2.2) { leaf(c[0] + Math.sin(y * 0.9) * 2, c[1] - y, 1); }
q.strokeStyle = "#6a4428"; q.lineWidth = 2.2; q.beginPath(); q.moveTo(c[0] - 18, c[1] - 70); q.lineTo(c[0] + 18, c[1] - 70); q.stroke();
for (let x = -18; x <= 18; x += 2.4) leaf(c[0] + x, c[1] - 70 + Math.sin(x) * 0.8, 0.9);
for (const s of [-1, 1]) { const wx = c[0] + s * 16, wy = c[1] - 58; for (let a = 0; a < 6.283; a += 0.42) leaf(wx + Math.cos(a) * 7, wy + Math.sin(a) * 8, 0.85); for (let a = 0.3; a < 6.283; a += 1.3) { q.fillStyle = ["#ffffff", "#f6d34a", "#e8344a"][Math.round(a) % 3]; q.beginPath(); q.arc(wx + Math.cos(a) * 7, wy + Math.sin(a) * 8, 1.3, 0, 6.283); q.fill(); } q.strokeStyle = s < 0 ? "#2f6fd0" : "#f6c81a"; q.lineWidth = 1.2; q.beginPath(); q.moveTo(wx, wy + 8); q.quadraticCurveTo(wx + s * 2, wy + 16, wx - s, wy + 22); q.stroke(); }
for (let a = 0; a < 6.283; a += 0.5) leaf(c[0] + Math.cos(a) * 4, c[1] - 92 + Math.sin(a) * 4, 0.8);
return;
}
if (k === "dalahast") {
sgBox(q, 0.25, 0.3, 0.75, 0.7, 0, 5, SG_TX.wood(), SG_TX.wood(), sgIsoPat(q, SG_TX.pine(), 60), 0.3, 0);
q.drawImage(sgImg(new Map(), "dalahast", 120), c[0] - 17, c[1] - 5 - 36, 34, 34);
return;
}
});
}
const SG_DECO_H: Record<string, number> = { brunn: 48, bikupa: 28, blomlada: 16, bank: 24, lykta: 62, damm: 6, stang: 92, dalahast: 36 };
function sgDecoShadow(k: string) {
const h = SG_DECO_H[k] || 20;
return sgSpr("shd_" + k, -40, -10, 110, 60, (q) => sgSoft(q, 0.28, 3, (g) => {
if (k === "lykta" || k === "stang") { const a = sgP(0.47, 0.5), b = sgSh(0.5, 0.5, h); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1] - 1); g.lineTo(b[0] + 1, b[1] + 1.5); g.lineTo(a[0] + 2, a[1] + 1); g.closePath(); if (k === "stang") { const m = sgSh(0.5, 0.5, 70); g.moveTo(m[0] - 14, m[1] - 2); g.lineTo(m[0] + 14, m[1] - 2); g.lineTo(m[0] + 14, m[1] + 1); g.lineTo(m[0] - 14, m[1] + 1); g.closePath(); } return; }
if (k === "brunn") { sgPoly(g, sgHull([...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i / 8) * 6.283; return sgP(0.5 + Math.cos(a) * 0.33, 0.5 + Math.sin(a) * 0.33); }), ...[0, 1, 2, 3].map((i) => { const a = (i / 4) * 6.283; return sgSh(0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3, 46); })])); return; }
if (k === "damm") return;
sgPoly(g, sgBoxHull(0.22, 0.3, 0.78, 0.72, h));
}));
}
function sgSmallSpr(k: string) {
return sgSpr("sm_" + k, -14, -24, 28, 30, (q) => {
const r = sgRng(k.length * 17 + k.charCodeAt(0));
if (k.startsWith("tuft")) { const n = 6 + Math.floor(r() * 4); for (let i = 0; i < n; i++) { const a = -0.9 + (i / (n - 1)) * 1.8 + (r() - 0.5) * 0.3, l = 5 + r() * 5; const gr = q.createLinearGradient(0, 0, 0, -l); gr.addColorStop(0, "#3f8a2c"); gr.addColorStop(1, k === "tuft2" ? "#b8dc72" : "#8fd05a"); q.strokeStyle = gr; q.lineWidth = 1.1; q.beginPath(); q.moveTo((i - n / 2) * 0.5, 0); q.quadraticCurveTo(Math.sin(a) * l * 0.3, -l * 0.6, Math.sin(a) * l * 0.9, -l * Math.cos(a)); q.stroke(); } return; }
if (k === "daisy" || k === "smor" || k === "klocka") { for (let f = 0; f < 3; f++) { const x = (f - 1) * 4 + (r() - 0.5) * 2, h = 6 + r() * 5; q.strokeStyle = "#4a9a32"; q.lineWidth = 0.8; q.beginPath(); q.moveTo(x * 0.5, 0); q.quadraticCurveTo(x, -h * 0.5, x, -h); q.stroke();
if (k === "daisy") { q.fillStyle = "#fff"; for (let s = 0; s < 8; s++) { const a = s * 0.785; q.beginPath(); q.ellipse(x + Math.cos(a) * 1.5, -h + Math.sin(a) * 1, 1.1, 0.5, a, 0, 6.283); q.fill(); } q.fillStyle = "#f6c81a"; q.beginPath(); q.arc(x, -h, 0.8, 0, 6.283); q.fill(); }
else if (k === "smor") { q.fillStyle = "#ffd51a"; q.beginPath(); q.arc(x, -h, 1.4, 0, 6.283); q.fill(); q.fillStyle = "rgba(255,255,255,.6)"; q.fillRect(x - 0.7, -h - 0.8, 0.6, 0.6); }
else { q.fillStyle = "#5a6ae0"; q.beginPath(); q.moveTo(x - 1.4, -h + 2.4); q.quadraticCurveTo(x, -h - 1, x + 1.4, -h + 2.4); q.lineTo(x, -h + 1.8); q.closePath(); q.fill(); } }
q.fillStyle = "#4fa236"; q.beginPath(); q.ellipse(-2, -1, 2.4, 1, -0.3, 0, 6.283); q.ellipse(2.5, -1.2, 2.4, 1, 0.3, 0, 6.283); q.fill(); return; }
if (k === "klover") { for (let c = 0; c < 4; c++) { const x = (r() - 0.5) * 10, y = -1 - r() * 3; for (let l = 0; l < 3; l++) { const a = l * 2.09 - 1.57; q.fillStyle = l === 0 ? "#3f8f2e" : "#4fa23a"; q.beginPath(); q.arc(x + Math.cos(a) * 1.3, y + Math.sin(a) * 0.8, 1.3, 0, 6.283); q.fill(); } } q.fillStyle = "#fff"; q.beginPath(); q.arc(1, -6, 1.6, 0, 6.283); q.fill(); q.fillStyle = "rgba(230,190,220,.8)"; q.beginPath(); q.arc(1, -5.4, 0.9, 0, 6.283); q.fill(); return; }
if (k === "sten") { for (let s = 0; s < 3; s++) { const x = (s - 1) * 3.5 + r(), rx = 1.6 + r() * 1.8; q.fillStyle = "rgba(0,0,0,.25)"; q.beginPath(); q.ellipse(x + 0.6, 0.4, rx, rx * 0.5, 0, 0, 6.283); q.fill(); q.fillStyle = sgRadial(q, x - 0.6, -rx * 0.5, rx * 1.4, "#d6d0c4", "#8a8478"); q.beginPath(); q.ellipse(x, -rx * 0.3, rx, rx * 0.65, 0, 0, 6.283); q.fill(); } return; }
if (k === "ormbunke") { for (let i = 0; i < 5; i++) { const a = -1.1 + i * 0.55, l = 9 + r() * 3, ex = Math.sin(a) * l, ey = -Math.cos(a) * l * 0.8; q.strokeStyle = "#3f7f2a"; q.lineWidth = 0.9; q.beginPath(); q.moveTo(0, 0); q.quadraticCurveTo(ex * 0.4, ey * 0.8, ex, ey); q.stroke(); for (let s = 0.25; s < 1; s += 0.15) { q.fillStyle = "#5aa03a"; q.beginPath(); q.ellipse(ex * s, ey * s + (ex * 0.4 - ex) * 0, 1.8 * (1.1 - s), 0.8, a + 1.3, 0, 6.283); q.fill(); } } return; }
if (k === "svamp") { q.fillStyle = "#f4efe4"; q.fillRect(-0.9, -4, 1.8, 4); q.fillStyle = "#e0302a"; q.beginPath(); q.ellipse(0, -4, 3.4, 2.2, 0, Math.PI, 0); q.fill(); q.fillStyle = "#fff"; q.fillRect(-1.6, -5.4, 0.8, 0.8); q.fillRect(1, -5, 0.8, 0.8); return; }
if (k === "vass") { for (let i = 0; i < 8; i++) { const x = (i - 4) * 1.6, h = 12 + r() * 9; q.strokeStyle = i % 2 ? "#5f9a3a" : "#86b850"; q.lineWidth = 1.1; q.beginPath(); q.moveTo(x, 0); q.quadraticCurveTo(x + 1, -h * 0.6, x + (i - 4) * 0.5, -h); q.stroke(); if (i % 3 === 1) { q.fillStyle = "#6b4226"; sgRR(q, x - 1.1, -h - 1, 2.2, 5.5, 1.1); q.fill(); } } return; }
});
}

/* ---- landskap ---- */
type SgScen = { x: number; y: number; k: string; s: number };
let SG_SCEN: SgScen[] | null = null, SG_TUFT: SgScen[] | null = null;
const sgRivN = (x: number) => SG_N + 0.35 + 0.18 * Math.sin(x * 0.55) + 0.1 * Math.sin(x * 1.3 + 2);
const sgRivF = (x: number) => SG_N + 2.55 + 0.22 * Math.sin(x * 0.45 + 1);
function sgScenery() {
if (SG_SCEN && SG_TUFT) return { sc: SG_SCEN, tf: SG_TUFT };
const sc: SgScen[] = [], tf: SgScen[] = [], r = sgRng(77);
const road = (y: number) => y > -2.3 && y < 0.35, river = (x: number, y: number) => y > sgRivN(x) - 0.6 && y < sgRivF(x) + 0.5;
for (let ty = -9; ty < SG_N + 10; ty++) for (let tx = -9; tx < SG_N + 10; tx++) {
const inside = tx >= 0 && ty >= 0 && tx < SG_N && ty < SG_N;
if (!inside) {
const nearEdge = tx > -2 && tx < SG_N + 1 && ty > -3 && ty < SG_N + 1 && !(ty < -2);
const dens = tx < -1 || tx > SG_N || ty < -2 || ty > SG_N + 3 ? 0.62 : nearEdge ? 0.12 : 0.4;
const x = tx + 0.15 + r() * 0.7, y = ty + 0.15 + r() * 0.7;
if (!road(y) && !river(x, y) && r() < dens) { const v = r(); sc.push({ x, y, k: v < 0.46 ? "gran" : v < 0.72 ? "ek" : v < 0.9 ? "bjork" : "busk", s: 0.8 + r() * 0.5 }); }
else if (!road(y) && !river(x, y) && r() < 0.3) sc.push({ x, y, k: "busk", s: 0.7 + r() * 0.5 });
if (r() < 0.75) { const X = tx + r(), Y = ty + r(); if (!river(X, Y) && !(Y > -1.7 && Y < -0.1)) tf.push({ x: X, y: Y, k: ["tuft", "tuft2", "ormbunke", "tuft", "klocka", "daisy", "svamp", "sten"][Math.floor(r() * 8)], s: 0.8 + r() * 0.5 }); }
} else {
if (tx <= 3 && ty >= 1 && ty <= 7) continue;
const n = r() < 0.6 ? 2 : 1;
for (let i = 0; i < n; i++) { const v = r(); const k = v < 0.5 ? "tuft" : v < 0.62 ? "tuft2" : v < 0.72 ? "klover" : v < 0.8 ? "daisy" : v < 0.87 ? "smor" : v < 0.92 ? "klocka" : v < 0.95 ? "sten" : ""; if (k) tf.push({ x: tx + 0.1 + r() * 0.8, y: ty + 0.1 + r() * 0.8, k, s: 0.75 + r() * 0.45 }); }
}
}
for (let x = -9; x < SG_N + 10; x += 0.55 + r() * 0.8) { for (const [y, o] of [[sgRivN(x) - 0.12, 0], [sgRivF(x) + 0.12, 1]]) { if (r() < 0.55) sc.push({ x, y: y as number, k: o ? "vass" : r() < 0.5 ? "vass" : "sten2", s: 0.8 + r() * 0.5 }); } }
for (let x = -9; x < SG_N + 10; x += 0.4 + r() * 0.5) { for (const y of [-0.02 - r() * 0.15, -1.75 - r() * 0.2]) if (r() < 0.7) tf.push({ x, y, k: r() < 0.7 ? "tuft" : "tuft2", s: 0.9 + r() * 0.4 }); }
SG_SCEN = sc; SG_TUFT = tf; return { sc, tf };
}
let SG_MOT: HTMLCanvasElement | null = null;
function sgMottle() {
if (SG_MOT) return SG_MOT;
const W = 340, H = 200, c = document.createElement("canvas"); c.width = W; c.height = H;
const g = c.getContext("2d")!, im = g.createImageData(W, H), d = im.data;
const vn = (x: number, y: number, s: number) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf); const a = sgHash2(xi, yi, s), b = sgHash2(xi + 1, yi, s), cc = sgHash2(xi, yi + 1, s), e = sgHash2(xi + 1, yi + 1, s); return a + (b - a) * u + (cc - a) * w + (a - b - cc + e) * u * w; };
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
const wx = -1360 + i * 8, wy = -360 + j * 8, n = vn(i / 13, j / 13, 1) * 0.6 + vn(i / 5, j / 5, 2) * 0.3 + vn(i / 2.3, j / 2.3, 3) * 0.1 - 0.5;
const tx = (wx / 32 + wy / 16) / 2, ty = (wy / 16 - wx / 32) / 2, out = Math.max(0, -tx - 0.5, -ty - 2.5, tx - SG_N - 0.5, ty - SG_N - 3);
const f = Math.min(1, out / 2.5) * 0.45, dark = Math.max(0, Math.min(1, -n * 1.3 + f)), sun = Math.max(0, Math.min(1, n * 1.2)) * (1 - f * 2), k = (j * W + i) * 4;
if (dark > sun) { d[k] = 28; d[k + 1] = 70; d[k + 2] = 22; d[k + 3] = dark * 150; } else { d[k] = 225; d[k + 1] = 240; d[k + 2] = 130; d[k + 3] = sun * 95; }
}
g.putImageData(im, 0, 0); SG_MOT = c; return c;
}
/* ---- staket ---- */
type SgFence = { a: SgPt; b: SgPt; col: string };
function sgFenceDraw(g: SgCtx, ax: number, ay: number, bx: number, by: number, col: string, al: number) {
const post = (x: number, y: number) => { const e = 0.04, h = 17; g.globalAlpha = al; sgFill(g, [sgP(x - e, y + e, 0), sgP(x + e, y + e, 0), sgP(x + e, y + e, h), sgP(x - e, y + e, h)], col); sgFill(g, [sgP(x + e, y + e, 0), sgP(x + e, y - e, 0), sgP(x + e, y - e, h), sgP(x + e, y + e, h)], col); sgFill(g, [sgP(x + e, y + e, 0), sgP(x + e, y - e, 0), sgP(x + e, y - e, h), sgP(x + e, y + e, h)], "rgba(40,20,30,.28)"); sgFill(g, [sgP(x - e, y + e, h), sgP(x + e, y + e, h), sgP(x + e, y - e, h), sgP(x, y, h + 3)], "#fffdf6"); g.globalAlpha = 1; };
const rail = (z: number) => { g.globalAlpha = al; sgFill(g, [sgP(ax, ay, z), sgP(bx, by, z), sgP(bx, by, z - 2.4), sgP(ax, ay, z - 2.4)], col); g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 0.6; const p = sgP(ax, ay, z), q = sgP(bx, by, z); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); g.strokeStyle = "rgba(60,40,30,.35)"; g.lineWidth = 0.6; const p2 = sgP(ax, ay, z - 2.4), q2 = sgP(bx, by, z - 2.4); g.beginPath(); g.moveTo(p2[0], p2[1]); g.lineTo(q2[0], q2[1]); g.stroke(); g.globalAlpha = 1; };
const backFirst = ax + ay <= bx + by;
post(backFirst ? ax : bx, backFirst ? ay : by); rail(8); rail(14.5); post(backFirst ? bx : ax, backFirst ? by : ay);
}
function sgFenceShadow(g: SgCtx, f: SgFence) {
const [ax, ay] = f.a, [bx, by] = f.b; g.strokeStyle = "rgba(24,45,14,.26)"; g.lineCap = "round";
g.lineWidth = 2.2; for (const z of [8, 14.5]) { const p = sgSh(ax, ay, z), q = sgSh(bx, by, z); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
g.lineWidth = 2.6; for (const [x, y] of [[ax, ay], [bx, by]]) { const p = sgP(x, y), q = sgSh(x, y, 18); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
}
function sgFences(objs: SgO[]): (SgFence & { al: number })[] {
const out: (SgFence & { al: number })[] = [], st = new Map<string, number>();
for (const o of objs) if (o.k === "staket") st.set(o.x + "," + o.y, o.id === -5 ? 0.7 : 1);
for (const o of objs) {
if (!sgPen(o.k)) continue;
const d = sgDef(o.k), col = "#f4ead4", al = o.id === -5 ? 0.7 : 1;
for (let i = 0; i < d.w; i++) { out.push({ a: [o.x + i, o.y], b: [o.x + i + 1, o.y], col, al }); out.push({ a: [o.x + i, o.y + d.h], b: [o.x + i + 1, o.y + d.h], col, al }); }
for (let j = 0; j < d.h; j++) { out.push({ a: [o.x, o.y + j], b: [o.x, o.y + j + 1], col, al }); if (j !== Math.floor(d.h / 2)) out.push({ a: [o.x + d.w, o.y + j], b: [o.x + d.w, o.y + j + 1], col, al }); }
}
for (const [key, al] of st) {
const [x, y] = key.split(",").map(Number), cx = x + 0.5, cy = y + 0.5, col = "#ecdcb8";
const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => st.has(x + dx + "," + (y + dy)));
if (!nb.length) { out.push({ a: [x + 0.05, cy], b: [x + 0.95, cy], col, al }); continue; }
for (const [dx, dy] of nb) out.push({ a: [cx, cy], b: [cx + dx * 0.5, cy + dy * 0.5], col, al });
if (nb.length === 1) out.push({ a: [cx, cy], b: [cx - nb[0][0] * 0.45, cy - nb[0][1] * 0.45], col, al });
}
return out;
}
/* ---- djur ---- */
function sgWand(o: SgO, t: number): SgPt { const ph = o.id * 1.7, u = Math.sin(t * 0.42 + ph) * 0.24, w = Math.cos(t * 0.33 + ph * 1.3) * 0.24; return [sgWX(u, w), sgWY(u, w)]; }
const sgObjH = (o: SgO) => { const d = sgDef(o.k); if (o.k === "aker") return o.c ? 26 : 8; if (SG_ANI[o.k]) return o.k === "hona" ? 26 : 38; if (d.cat === "hus") return o.k === "kvarn" ? 110 : 72; if (o.k === "appeltrad") return 64; if (o.k === "skogstrad") return 84; if (o.k === "stenblock") return 28; if (o.k === "staket") return 20; return SG_DECO_H[o.k] || 20; };
function sgPick(objs: SgO[], wx: number, wy: number, t: number): SgO | null {
let best: SgO | null = null, bd = -1e9;
for (const o of objs) {
if (sgFlat(o.k)) continue;
const d = sgDef(o.k); let ox = 0, oy = 0;
if (SG_ANI[o.k]) { const p = sgWand(o, t); ox = p[0]; oy = p[1]; }
const L = sgWX(o.x, o.y + d.h) + ox, R = sgWX(o.x + d.w, o.y) + ox, top = sgWY(o.x, o.y) - sgObjH(o) + oy, bot = sgWY(o.x + d.w, o.y + d.h) + oy, cx = sgWX(o.x + d.w, o.y + d.h) + ox;
if (wx < L - 3 || wx > R + 3 || wy < top - 4 || wy > bot + 3) continue;
const low = wx < cx ? sgWY(o.x, o.y + d.h) + oy + (wx - L) * 0.5 : bot - (wx - cx) * 0.5;
if (wy > low + 4) continue;
const dep = o.x + d.w + o.y + d.h + (SG_ANI[o.k] ? 0.5 : 0); if (dep > bd) { bd = dep; best = o; }
}
return best;
}
function sgPickFixed(wx: number, wy: number): string {
const inPrism = (x0: number, y0: number, x1: number, y1: number, h: number) => { const L = sgWX(x0, y1), R = sgWX(x1, y0), cx = sgWX(x1, y1), bot = sgWY(x1, y1); if (wx < L || wx > R || wy < sgWY(x0, y0) - h) return false; const low = wx < cx ? sgWY(x0, y1) + (wx - L) * 0.5 : bot - (wx - cx) * 0.5; return wy <= low; };
if (inPrism(1, 2, 3, 7, 82) || inPrism(4, 2, 5, 3, 100)) return "lada";
if (inPrism(6, 2, 8, 3, 72)) return "order";
return "";
}

/* ---- huvudritning ---- */
type SgItem = { x0: number; y0: number; x1: number; y1: number; p: number; f: () => void };
function sgDepthCmp(a: SgItem, b: SgItem) {
const yo = a.y0 < b.y1 - 1e-4 && b.y0 < a.y1 - 1e-4, xo = a.x0 < b.x1 - 1e-4 && b.x0 < a.x1 - 1e-4;
if (yo && a.x1 <= b.x0 + 1e-4) return -1; if (yo && b.x1 <= a.x0 + 1e-4) return 1;
if (xo && a.y1 <= b.y0 + 1e-4) return -1; if (xo && b.y1 <= a.y0 + 1e-4) return 1;
return a.x0 + a.x1 + a.y0 + a.y1 - (b.x0 + b.x1 + b.y0 + b.y1) || a.p - b.p;
}
function sgCylShadowSpr(key: string, r: number, h: number) {
return sgSpr("shc_" + key, -50, -30, 140, 80, (q) => sgSoft(q, 0.3, 4.5, (g) => { const pts: SgPt[] = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; pts.push(sgP(Math.cos(a) * r, Math.sin(a) * r)); pts.push(sgSh(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75, h)); } sgPoly(g, sgHull(pts)); }));
}
function sgBoardShadow() {
return sgSpr("sh_board", -30, -10, 140, 70, (q) => sgSoft(q, 0.28, 3, (g) => { const Y = 0.62; sgPoly(g, [sgSh(0.04, Y, 30), sgSh(1.96, Y, 30), sgSh(1.96, Y, 62), sgSh(0.04, Y, 62)]); for (const x of [0.2, 1.75]) { const a = sgP(x, Y), b = sgSh(x, Y, 30); g.moveTo(a[0] - 1, a[1]); g.lineTo(b[0] - 1, b[1]); g.lineTo(b[0] + 2, b[1] + 1); g.lineTo(a[0] + 2, a[1] + 1); g.closePath(); } }));
}
function sgDrawFarm(g: SgCtx, W: number, H: number, dpr: number, cam: SgCam, v: SgView, imgs: Map<string, HTMLCanvasElement>, t: number) {
const z = cam.z;
g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - cam.x * z), dpr * (H / 2 - cam.y * z));
g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.lineJoin = "round"; g.lineCap = "round";
const vx0 = cam.x - W / 2 / z, vy0 = cam.y - H / 2 / z, vx1 = cam.x + W / 2 / z, vy1 = cam.y + H / 2 / z;
const vis = (x: number, y: number, m: number) => x > vx0 - m && x < vx1 + m && y > vy0 - 12 && y < vy1 + m * 1.8;
const px = Math.max(32, Math.min(256, Math.round(64 * z * dpr)));
g.fillStyle = sgIsoPat(g, SG_TX.grass(), 96); g.fillRect(vx0 - 2, vy0 - 2, vx1 - vx0 + 4, vy1 - vy0 + 4);
g.drawImage(sgMottle(), -1360, -360, 340 * 8, 200 * 8);
// väg
sgFill(g, [sgP(-10, -1.75), sgP(SG_N + 10, -1.75), sgP(SG_N + 10, -0.05), sgP(-10, -0.05)], sgIsoPat(g, SG_TX.road(), 96));
const line = (y: number, w: number, col: string) => { const a = sgP(-10, y), b = sgP(SG_N + 10, y); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
line(-0.62, 5, "rgba(105,80,50,.22)"); line(-1.18, 5, "rgba(105,80,50,.22)"); line(-1.75, 7, "rgba(95,75,40,.25)"); line(-0.05, 7, "rgba(95,75,40,.25)"); line(-1.75, 2, "rgba(70,95,35,.35)"); line(-0.05, 2, "rgba(70,95,35,.35)");
// å
const xs: number[] = []; for (let x = -10; x <= SG_N + 10.01; x += 0.5) xs.push(x);
const bank: SgPt[] = xs.map((x) => sgP(x, sgRivN(x) - 0.3)).concat(xs.slice().reverse().map((x) => sgP(x, sgRivF(x) + 0.32)));
sgFill(g, bank, sgIsoPat(g, SG_TX.sand(), 96));
const water: SgPt[] = xs.map((x) => sgP(x, sgRivN(x))).concat(xs.slice().reverse().map((x) => sgP(x, sgRivF(x))));
const A0 = sgP(cam.x / 32, SG_N + 0.35), nx = -0.447, ny = 0.894;
const wg = g.createLinearGradient(A0[0] - 30 * nx, A0[1] - 30 * ny, A0[0] + 50 * nx, A0[1] + 50 * ny); wg.addColorStop(0, "#7cc6e6"); wg.addColorStop(0.3, "#3f92c4"); wg.addColorStop(0.65, "#2b76aa"); wg.addColorStop(1, "#58aed6");
sgFill(g, water, "#3a8cc0"); sgPath(g, water); g.save(); g.clip(); g.fillStyle = wg; g.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
g.lineWidth = 1.4;
for (let k = 0; k < 70; k++) { const sx = ((k * 2.37 + t * 0.32) % (SG_N + 20)) - 10, lane = 0.15 + sgHash2(k, 3) * 0.7, y = sgRivN(sx) + (sgRivF(sx) - sgRivN(sx)) * lane, a = sgP(sx, y), b = sgP(sx + 0.5, y), al = 0.45 * Math.sin((((k * 2.37 + t * 0.32) % (SG_N + 20)) / (SG_N + 20)) * Math.PI * 9) ** 2; if (!vis(a[0], a[1], 40)) continue; g.strokeStyle = "rgba(235,250,255," + al.toFixed(3) + ")"; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
for (let k = 0; k < 26; k++) { const sx = sgHash2(k, 9) * (SG_N + 20) - 10, y = sgRivN(sx) + (sgRivF(sx) - sgRivN(sx)) * (0.2 + sgHash2(k, 4) * 0.6), p = sgP(sx, y), al = Math.max(0, Math.sin(t * 2.2 + k * 1.7)); if (al < 0.2 || !vis(p[0], p[1], 20)) continue; g.fillStyle = "rgba(255,255,255," + (al * 0.85).toFixed(3) + ")"; g.beginPath(); g.moveTo(p[0] - 3 * al, p[1]); g.lineTo(p[0], p[1] - 1.4); g.lineTo(p[0] + 3 * al, p[1]); g.lineTo(p[0], p[1] + 1.4); g.closePath(); g.fill(); }
g.restore();
g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1.3; g.beginPath(); xs.forEach((x, i) => { const p = sgP(x, sgRivN(x) + 0.04); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke();
g.strokeStyle = "rgba(70,50,25,.35)"; g.lineWidth = 2; g.beginPath(); xs.forEach((x, i) => { const p = sgP(x, sgRivF(x)); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke();
// tuvor och blommor
const sc = sgScenery();
for (const q of sc.tf) { const p = sgP(q.x, q.y); if (vis(p[0], p[1], 16)) sgBlit(g, sgSmallSpr(q.k), p[0], p[1], 1, q.s); }
// rutnät i byggläge
if (v.grid) { g.strokeStyle = "rgba(255,255,255,.2)"; g.lineWidth = 0.9; g.beginPath(); for (let i = 1; i < SG_N; i++) { const a = sgP(1, i), b = sgP(SG_N - 1, i), c = sgP(i, 1), e = sgP(i, SG_N - 1); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.moveTo(c[0], c[1]); g.lineTo(e[0], e[1]); } g.stroke(); }
// låst mark
SG_EXP.forEach((e, i) => { if (v.exp & (1 << i)) return; sgDiamond(g, e.x0, e.y0, e.x1 - e.x0 + 1, e.y1 - e.y0 + 1); g.fillStyle = "rgba(40,70,20,.26)"; g.fill(); g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 2; g.setLineDash([8, 6]); g.stroke(); g.setLineDash([]); });
// objektlistor
const gh = v.ghost, all: SgO[] = v.objs.filter((o) => !(gh && gh.id === o.id));
if (gh) all.push({ id: -5, k: gh.k, x: gh.x, y: gh.y, c: "", t: 0, j: -1 });
const alOf = (o: SgO) => (o.id === -5 ? 0.75 : 1);
const paths = new Set<string>(); for (const o of all) if (o.k === "grusvag") paths.add(o.x + "," + o.y);
for (const o of all) {
const d = sgDef(o.k); g.globalAlpha = alOf(o);
if (o.k === "grusvag") {
sgDiamond(g, o.x, o.y); g.fillStyle = sgIsoPat(g, SG_TX.gravel(), 96); g.fill();
const ed: [number, number, number, number, number, number][] = [[0, -1, o.x, o.y, o.x + 1, o.y], [1, 0, o.x + 1, o.y, o.x + 1, o.y + 1], [0, 1, o.x, o.y + 1, o.x + 1, o.y + 1], [-1, 0, o.x, o.y, o.x, o.y + 1]];
for (const [dx, dy, ax, ay, bx, by] of ed) { if (paths.has(o.x + dx + "," + (o.y + dy))) continue; const a = sgP(ax, ay), b = sgP(bx, by); g.strokeStyle = "rgba(95,75,40,.35)"; g.lineWidth = 3; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.strokeStyle = "rgba(70,110,35,.5)"; g.lineWidth = 1.2; g.stroke(); }
} else if (sgPen(o.k)) {
sgDiamond(g, o.x, o.y, d.w, d.h, 1); g.fillStyle = o.k === "svinhage" ? sgIsoPat(g, SG_TX.mud(), 96) : sgIsoPat(g, SG_TX.pen(), 96); g.fill();
if (o.k === "honsgard" || o.k === "hasthage") { for (let i = 0; i < 5; i++) { const p = sgP(o.x + 0.4 + sgHash2(o.x + i, o.y, 3) * (d.w - 0.8), o.y + 0.4 + sgHash2(o.y, o.x + i, 4) * (d.h - 0.8)); g.fillStyle = "rgba(150,110,65,.45)"; g.beginPath(); g.ellipse(p[0], p[1], 9 + i, 4.5, 0, 0, 6.283); g.fill(); } }
sgDiamond(g, o.x, o.y, d.w, d.h, 3); g.strokeStyle = "rgba(40,60,20,.14)"; g.lineWidth = 4; g.stroke();
}
g.globalAlpha = 1;
}
// skuggor
const fences = sgFences(all);
const shAt = (s: SgSp, x: number, y: number, sc = 1) => sgBlit(g, s, sgWX(x, y), sgWY(x, y), 1, sc);
if (vis(sgWX(2, 4), sgWY(2, 4), 200)) { shAt(sgShadowSpr("barn", 0, 0, 2, 5, 72), 1, 2); shAt(sgCylShadowSpr("silo", 0.45, 96), 4.5, 2.5); shAt(sgBoardShadow(), 6, 2); }
for (const o of all) {
const d = sgDef(o.k), p = sgP(o.x, o.y); if (!vis(p[0], p[1], 160)) continue;
if (o.k === "kvarn") shAt(sgCylShadowSpr("kvarn", 0.75, 120), o.x + 1, o.y + 1);
else if (d.cat === "hus") shAt(sgShadowSpr("hus", 0.1, 0.1, 1.9, 1.9, 64), o.x, o.y);
else if (o.k === "appeltrad") shAt(sgTreeShadow("apel"), o.x + 0.5, o.y + 0.5);
else if (o.k === "skogstrad") shAt(sgTreeShadow(SG_TREE[o.c] ? o.c : "gran"), o.x + 0.5, o.y + 0.5);
else if (o.k === "stenblock") { const p2 = sgP(o.x + 0.5, o.y + 0.5); g.fillStyle = "rgba(22,42,12,.28)"; g.beginPath(); g.ellipse(p2[0] + 6, p2[1] + 3, 25, 10, 0, 0, 6.283); g.fill(); }
else if (o.k === "aker") shAt(sgShadowSpr("aker", 0.04, 0.04, 0.96, 0.96, 6, 0.22), o.x, o.y);
else if (o.k === "honsgard") shAt(sgShadowSpr("coop", 0.12, 0.1, 1.27, 1.1, 26), o.x, o.y);
else if (SG_DECO_H[o.k] && o.k !== "damm") shAt(sgDecoShadow(o.k), o.x, o.y);
}
for (const q of sc.sc) { if (q.k === "vass" || q.k === "sten2") continue; const p = sgP(q.x, q.y); if (vis(p[0], p[1], 120)) sgBlit(g, sgTreeShadow(q.k), p[0], p[1], 1, q.s); }
for (const f of fences) sgFenceShadow(g, f);
// fotavtryck: spöke, hovring
if (gh) { const d = sgDef(gh.k); for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) { sgDiamond(g, gh.x + i, gh.y + j, 1, 1, 1.5); g.fillStyle = gh.ok ? "rgba(90,225,70,.42)" : "rgba(240,60,55,.45)"; g.fill(); } sgDiamond(g, gh.x, gh.y, d.w, d.h); g.strokeStyle = gh.ok ? "#2fa52f" : "#d02a2a"; g.lineWidth = 2.6; g.stroke(); }
if (v.hover && !gh) { sgDiamond(g, v.hover[0], v.hover[1]); g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2; g.stroke(); }
// djupsorterad lista
const list: SgItem[] = [];
const bubble = (cx: number, cy: number, k: string, p: number, bob: number) => {
if (p >= 1) { const yy = cy + bob; g.fillStyle = "#fff"; g.strokeStyle = "#e9c27a"; g.lineWidth = 1.5; sgRR(g, cx - 15, yy - 30, 30, 26, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(cx - 4, yy - 5); g.lineTo(cx, yy + 1); g.lineTo(cx + 4, yy - 5); g.fillStyle = "#fff"; g.fill(); g.drawImage(sgImg(imgs, k, px), cx - 11, yy - 28, 22, 22); }
else if (p > 0) { g.fillStyle = "#fff"; g.beginPath(); g.arc(cx, cy - 14, 9, 0, 6.283); g.fill(); g.strokeStyle = "#7ed957"; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy - 14, 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); g.stroke(); }
else { g.globalAlpha = 0.92; g.fillStyle = "#fff"; g.beginPath(); g.arc(cx, cy - 14, 10, 0, 6.283); g.fill(); g.strokeStyle = "#f0a821"; g.lineWidth = 1.5; g.stroke(); g.drawImage(sgImg(imgs, k, px), cx - 7, cy - 21, 14, 14); g.globalAlpha = 1; }
};
const drawObj = (o: SgO, al: number) => {
const d = sgDef(o.k), a = sgP(o.x, o.y), cx = sgWX(o.x + d.w / 2, o.y + d.h / 2), cy = sgWY(o.x + d.w / 2, o.y + d.h / 2), front = sgWY(o.x + d.w, o.y + d.h);
if (v.sel === o.id) { sgDiamond(g, o.x, o.y, d.w, d.h); g.strokeStyle = "#ffe14d"; g.lineWidth = 3.5; g.stroke(); }
if (o.k === "aker") {
sgBlit(g, sgAkerSpr(), a[0], a[1], al);
if (o.c) {
const cr = SG_CROPS.find((c) => c.k === o.c)!, pr = Math.max(0, Math.min(1, (v.now - o.t) / (cr.s * 1000))), st = pr >= 1 ? 2 : pr < 0.35 ? 0 : 1, spr = sgCropSpr(o.c, st);
for (const [u, w] of [[0.28, 0.3], [0.72, 0.3], [0.5, 0.5], [0.28, 0.72], [0.72, 0.72]]) {
const X = sgWX(o.x + u, o.y + w), Y = sgWY(o.x + u, o.y + w) - 5;
g.save(); g.translate(X, Y); if (st === 2 && (o.c === "vete" || o.c === "majs" || o.c === "solros")) g.transform(1, 0, Math.sin(t * 1.7 + u * 5 + w * 3 + o.id) * 0.09, 1, 0, 0);
sgBlit(g, spr, 0, 0, al, st === 0 ? 0.7 + pr : st === 1 ? 0.55 + 0.45 * pr : o.c === "vete" ? 0.9 : 0.85); g.restore();
}
if (pr < 1) { g.fillStyle = "rgba(0,0,0,.4)"; sgRR(g, cx - 15, front - 4, 30, 5, 2.5); g.fill(); g.fillStyle = "#ffd34a"; sgRR(g, cx - 15, front - 4, 30 * pr, 5, 2.5); g.fill(); }
}
return;
}
const an = SG_ANI[o.k];
if (an) {
const p = sgWand(o, t), ph = o.id * 1.7, flip = Math.cos(t * 0.42 + ph) < 0 ? -1 : 1, bob = Math.abs(Math.sin(t * 5 + ph)) * 1.2, size = o.k === "hona" ? 30 : 44;
g.fillStyle = "rgba(22,42,12,.32)"; g.beginPath(); g.ellipse(cx + p[0] + 2.5, cy + p[1] + 1, size * 0.3, size * 0.11, 0, 0, 6.283); g.fill();
g.save(); g.translate(cx + p[0], cy + p[1] - bob * 0.4); g.scale(flip, 1); g.globalAlpha = al; g.drawImage(sgImg(imgs, "an_" + o.k, px), -size / 2, -size * 0.88, size, size); g.restore(); g.globalAlpha = 1;
if (an.out && o.id !== -5) bubble(cx + p[0] + 12, cy + p[1] - (o.k === "hona" ? 22 : 32), o.t ? an.out : an.eat, o.t ? Math.max(0.01, Math.min(1, (v.now - o.t) / (an.s * 1000))) : 0, Math.sin(t * 3 + ph) * 2);
return;
}
if (d.cat === "hus") {
sgBlit(g, sgBuildSpr(o.k), a[0], a[1], al);
if (o.k === "kvarn") sgBlades(g, a[0], a[1], t * (o.j >= 0 ? 1.6 : 0.45), al);
if (o.k === "bageri") { const ch = sgP(o.x + 1.37, o.y + 0.57, 70); for (let i = 0; i < 5; i++) { const ph = (t * (o.j >= 0 ? 0.45 : 0.22) + i / 5) % 1; g.fillStyle = "rgba(235,235,235," + (0.45 * (1 - ph)).toFixed(3) + ")"; g.beginPath(); g.arc(ch[0] + ph * 10 + Math.sin(ph * 6 + i) * 2, ch[1] - ph * 30, 2.5 + ph * 6, 0, 6.283); g.fill(); } }
const rec = SG_PROD[o.k]; if (rec && o.id !== -5) { const r = o.j >= 0 ? rec[o.j] : null; bubble(cx + 26, cy - 52, r ? r.o : rec[0].o, r ? Math.max(0.01, Math.min(1, (v.now - o.t) / (r.s * 1000))) : 0, Math.sin(t * 3) * 2); }
return;
}
if (o.k === "skogstrad" || o.k === "stenblock") {
const hp = v.hits ? v.hits[o.id] : undefined, jit = hp !== undefined ? Math.sin(t * 46) * 1.5 : 0;
if (o.k === "skogstrad") sgBlit(g, sgTreeSpr(SG_TREE[o.c] ? o.c : "gran", o.id % 3), cx + jit, cy, al); else sgBlit(g, sgRockSpr(o.c, o.id % 3), cx + jit, cy + 3, al);
if (hp !== undefined) { g.fillStyle = "rgba(0,0,0,.45)"; sgRR(g, cx - 17, front - 6, 34, 7, 3.5); g.fill(); g.fillStyle = o.k === "skogstrad" ? "#8fd14f" : "#ffd34a"; sgRR(g, cx - 16, front - 5, 32 * Math.min(1, hp), 5, 2.5); g.fill(); }
return;
}
if (o.k === "appeltrad") { sgBlit(g, sgTreeSpr("apel", 1), cx, cy, al); return; }
if (o.k === "staket") return;
sgBlit(g, sgDecoSpr(o.k), a[0], a[1], al);
if (o.k === "bikupa") { g.fillStyle = "#2a2010"; for (let i = 0; i < 4; i++) { const bx = cx + Math.sin(t * 2.6 + i * 1.6) * 12, by = cy - 30 + Math.cos(t * 3.4 + i) * 6; g.fillStyle = "#f6c81a"; g.beginPath(); g.ellipse(bx, by, 1.6, 1.1, 0, 0, 6.283); g.fill(); g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.ellipse(bx - 0.6, by - 1.2, 1, 0.6, 0, 0, 6.283); g.fill(); } }
if (o.k === "damm") { for (let k = 0; k < 3; k++) { const al2 = Math.max(0, Math.sin(t * 2 + k * 2.1)); if (al2 < 0.3) continue; const p = sgP(o.x + 0.7 + k * 0.3, o.y + 1.1 - k * 0.2); g.fillStyle = "rgba(255,255,255," + al2.toFixed(2) + ")"; g.beginPath(); g.moveTo(p[0] - 3 * al2, p[1]); g.lineTo(p[0], p[1] - 1.3); g.lineTo(p[0] + 3 * al2, p[1]); g.lineTo(p[0], p[1] + 1.3); g.closePath(); g.fill(); } }
};
for (const o of all) {
if (o.k === "grusvag") continue;
const d = sgDef(o.k), p = sgP(o.x, o.y); if (!vis(p[0], p[1], 200)) continue;
if (sgPen(o.k)) {
if (o.k === "honsgard") list.push({ x0: o.x + 0.12, y0: o.y + 0.1, x1: o.x + 1.27, y1: o.y + 1.1, p: 0, f: () => sgBlit(g, sgCoop(), p[0], p[1], alOf(o)) });
else list.push({ x0: o.x + 0.18, y0: o.y + 0.4, x1: o.x + 0.82, y1: o.y + 0.62, p: 0, f: () => sgBlit(g, sgTrough(), p[0], p[1], alOf(o)) });
continue;
}
if (SG_ANI[o.k]) list.push({ x0: o.x + 0.25, y0: o.y + 0.25, x1: o.x + 0.75, y1: o.y + 0.75, p: 2, f: () => drawObj(o, alOf(o)) });
else list.push({ x0: o.x, y0: o.y, x1: o.x + d.w, y1: o.y + d.h, p: 1, f: () => drawObj(o, alOf(o)) });
}
for (const f of fences) { const a = sgP(f.a[0], f.a[1]); if (!vis(a[0], a[1], 60)) continue; list.push({ x0: Math.min(f.a[0], f.b[0]) - 0.02, y0: Math.min(f.a[1], f.b[1]) - 0.02, x1: Math.max(f.a[0], f.b[0]) + 0.02, y1: Math.max(f.a[1], f.b[1]) + 0.02, p: 3, f: () => sgFenceDraw(g, f.a[0], f.a[1], f.b[0], f.b[1], f.col, f.al) }); }
for (const q of sc.sc) { const p = sgP(q.x, q.y); if (!vis(p[0], p[1], 110)) continue; list.push({ x0: q.x - 0.25, y0: q.y - 0.25, x1: q.x + 0.25, y1: q.y + 0.25, p: 0, f: () => q.k === "vass" ? sgBlit(g, sgSmallSpr("vass"), p[0], p[1], 1, q.s * 1.3) : q.k === "sten2" ? sgBlit(g, sgSmallSpr("sten"), p[0], p[1], 1, q.s * 1.8) : sgBlit(g, sgTreeSpr(q.k, Math.floor(q.x * 7 + q.y * 3) % 3), p[0], p[1], 1, q.s) }); }
if (vis(sgWX(2, 4), sgWY(2, 4), 260)) {
list.push({ x0: 1, y0: 2, x1: 3, y1: 7, p: 1, f: () => { const p = sgP(1, 2); sgBlit(g, sgBarn(), p[0], p[1]); } });
list.push({ x0: 4, y0: 2, x1: 5, y1: 3, p: 1, f: () => { const p = sgP(4, 2); sgBlit(g, sgSilo(), p[0], p[1]); } });
list.push({ x0: 6, y0: 2.55, x1: 8, y1: 2.7, p: 1, f: () => { const p = sgP(6, 2); sgBlit(g, sgBoard(), p[0], p[1]); } });
}
sgDrawActors(g, v, t, list, vis);
list.sort(sgDepthCmp).forEach((e) => e.f());
sgDrawPops(g, v, imgs, px);
// skyltar för låst mark
SG_EXP.forEach((e, i) => {
if (v.exp & (1 << i)) return;
const cx = sgWX((e.x0 + e.x1 + 1) / 2, (e.y0 + e.y1 + 1) / 2), cy = sgWY((e.x0 + e.x1 + 1) / 2, (e.y0 + e.y1 + 1) / 2);
g.fillStyle = "rgba(0,0,0,.18)"; sgRR(g, cx - 50, cy - 13, 104, 32, 10); g.fill(); g.fillStyle = "rgba(255,248,232,.96)"; sgRR(g, cx - 52, cy - 16, 104, 32, 10); g.fill();
g.fillStyle = "#7a3a10"; g.font = "900 14px system-ui, sans-serif"; g.textAlign = "center"; g.fillText("🔒 Köp mark", cx, cy + 5);
});
g.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* ---- bonden, arbetare, sten ---- */
type SgActV = { x: number; y: number; k: string; dir: number; ph: number; sw: number; mv: boolean };
type SgPopV = { x: number; y: number; s: string; l: number; ic: string };
const SG_LOOK: Record<string, { sh: string; sh2: string; pa: string; hat: string; skin: string; tool: string }> = {
far: { sh: "#d8403a", sh2: "#fff1e0", pa: "#3d6db5", hat: "straw", skin: "#f2c9a0", tool: "" },
sk: { sh: "#c8372d", sh2: "#5a1410", pa: "#4a4f5a", hat: "mossa", skin: "#e8b98f", tool: "yxa" },
st: { sh: "#a8aeb6", sh2: "#2f5fa8", pa: "#6b5236", hat: "hjalm", skin: "#f2c9a0", tool: "hacka" },
dr: { sh: "#f2ead2", sh2: "#7a5a3a", pa: "#7a5a3a", hat: "gron", skin: "#f5d0b0", tool: "hink" },
};
function sgPerson(g: SgCtx, X: number, Y: number, a: SgActV, t: number) {
const L = SG_LOOK[a.k] || SG_LOOK.far, step = a.mv ? Math.sin(a.ph) : 0, bob = a.mv ? Math.abs(Math.cos(a.ph)) * 1.6 : Math.sin(t * 2 + X) * 0.4;
g.fillStyle = "rgba(22,42,12,.34)"; g.beginPath(); g.ellipse(X + 1.5, Y + 0.5, 9, 3.6, 0, 0, 6.283); g.fill();
g.save(); g.translate(X, Y - bob); g.scale(a.dir < 0 ? -1 : 1, 1);
// ben
g.lineCap = "round"; g.lineWidth = 3.6;
g.strokeStyle = L.pa; g.beginPath(); g.moveTo(-2.6, -12); g.lineTo(-2.6 + step * 3, -1.5); g.moveTo(2.6, -12); g.lineTo(2.6 - step * 3, -1.5); g.stroke();
g.fillStyle = "#3a2616"; g.beginPath(); g.ellipse(-2.6 + step * 3 + 0.8, -0.8, 2.6, 1.5, 0, 0, 6.283); g.ellipse(2.6 - step * 3 + 0.8, -0.8, 2.6, 1.5, 0, 0, 6.283); g.fill();
// bakre arm
g.strokeStyle = L.sh; g.lineWidth = 3.2; g.beginPath(); g.moveTo(-5, -23); g.lineTo(-6 - step * 2.5, -14); g.stroke();
// kropp
const bg = g.createLinearGradient(-7, 0, 7, 0); bg.addColorStop(0, L.sh); bg.addColorStop(1, sgShade(L.sh, -0.25)); g.fillStyle = bg; sgRR(g, -6.5, -27, 13, 16, 4.5); g.fill();
if (a.k === "far" || a.k === "sk") { g.strokeStyle = a.k === "far" ? "rgba(255,240,220,.55)" : "rgba(60,10,8,.55)"; g.lineWidth = 0.9; g.beginPath(); for (const yy of [-23, -19, -15]) { g.moveTo(-6, yy); g.lineTo(6, yy); } for (const xx of [-3, 1, 4.5]) { g.moveTo(xx, -26.5); g.lineTo(xx, -11.5); } g.stroke(); }
if (a.k === "far") { g.fillStyle = L.pa; sgRR(g, -5.2, -19, 10.4, 8.5, 2); g.fill(); g.strokeStyle = L.pa; g.lineWidth = 1.8; g.beginPath(); g.moveTo(-3.6, -19); g.lineTo(-3.4, -26.5); g.moveTo(3.6, -19); g.lineTo(3.4, -26.5); g.stroke(); g.fillStyle = "#ffd34a"; g.beginPath(); g.arc(-3.4, -24.5, 0.9, 0, 6.283); g.arc(3.4, -24.5, 0.9, 0, 6.283); g.fill(); }
if (a.k === "st") { g.fillStyle = L.sh2; sgRR(g, -6.5, -27, 4.6, 15.5, 2); g.fill(); sgRR(g, 1.9, -27, 4.6, 15.5, 2); g.fill(); }
if (a.k === "dr") { g.fillStyle = L.sh2; sgRR(g, -5.5, -18, 11, 7, 2); g.fill(); }
// huvud
g.fillStyle = L.skin; g.beginPath(); g.arc(0.5, -31.5, 5.4, 0, 6.283); g.fill();
g.fillStyle = "#2a1a10"; g.beginPath(); g.arc(3, -32, 0.75, 0, 6.283); g.fill();
g.fillStyle = "rgba(230,110,100,.45)"; g.beginPath(); g.arc(3.4, -29.8, 1.3, 0, 6.283); g.fill();
if (L.hat === "straw") { g.fillStyle = "#d9b04a"; g.beginPath(); g.ellipse(0.5, -35, 9.5, 2.8, 0, 0, 6.283); g.fill(); g.fillStyle = "#f0d27a"; g.beginPath(); g.ellipse(0.5, -35.6, 8.6, 2.2, 0, 0, 6.283); g.fill(); g.fillStyle = "#e8c35e"; sgRR(g, -3.8, -41, 8.6, 6, 2.5); g.fill(); g.fillStyle = "#c8372d"; g.fillRect(-3.8, -37.2, 8.6, 1.5); }
else if (L.hat === "mossa") { g.fillStyle = "#3a3a3e"; g.beginPath(); g.arc(0.5, -33.5, 5.6, Math.PI, 0); g.fill(); g.fillStyle = "#c8372d"; g.fillRect(-5.1, -34, 11.2, 1.8); g.beginPath(); g.arc(0.5, -39.5, 1.6, 0, 6.283); g.fill(); }
else if (L.hat === "hjalm") { g.fillStyle = "#f0a830"; g.beginPath(); g.arc(0.5, -33.5, 6, Math.PI, 0); g.fill(); g.fillRect(-6.5, -34, 14, 1.8); }
else { g.fillStyle = "#3f9e2f"; g.beginPath(); g.arc(0.5, -34, 5.4, Math.PI, 0); g.fill(); g.fillStyle = "#2f7a22"; g.beginPath(); g.ellipse(3.5, -34, 5, 1.4, 0, 0, 6.283); g.fill(); }
// främre arm + verktyg
const ang = a.sw >= 0 ? -2.4 + Math.sin(a.sw * Math.PI) * 2.9 : 0.25 + step * 0.4;
g.save(); g.translate(4.5, -23); g.rotate(ang);
g.strokeStyle = L.sh; g.lineWidth = 3.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 9); g.stroke();
g.fillStyle = L.skin; g.beginPath(); g.arc(0, 9.5, 1.8, 0, 6.283); g.fill();
if (L.tool === "yxa" || (a.k === "far" && a.sw >= 0)) { g.strokeStyle = "#8a5a2b"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, 6); g.lineTo(0, 19); g.stroke(); g.fillStyle = "#c3c9d0"; g.beginPath(); g.moveTo(-0.5, 15); g.lineTo(6, 13.5); g.lineTo(6.5, 20); g.lineTo(-0.5, 19); g.closePath(); g.fill(); g.fillStyle = "#fff"; g.fillRect(5.2, 14, 1, 5.6); }
else if (L.tool === "hacka") { g.strokeStyle = "#8a5a2b"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, 6); g.lineTo(0, 20); g.stroke(); g.strokeStyle = "#6b7178"; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-7, 17); g.quadraticCurveTo(0, 21.5, 7, 17); g.stroke(); }
else if (L.tool === "hink") { g.strokeStyle = "#5a5f66"; g.lineWidth = 0.9; g.beginPath(); g.arc(0, 12, 3.4, Math.PI, 0); g.stroke(); g.fillStyle = "#9aa3ad"; g.beginPath(); g.moveTo(-3.6, 12); g.lineTo(3.6, 12); g.lineTo(2.8, 18); g.lineTo(-2.8, 18); g.closePath(); g.fill(); }
g.restore();
g.restore();
}
function sgShade(hex: string, f: number) { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)))); return "rgb(" + c.join(",") + ")"; }
function sgRockSpr(c: string, v: number) {
return sgSpr("rk_" + c + v, -34, -44, 68, 52, (q) => {
const r = sgRng(v * 53 + c.length * 11 + 3), pts: SgPt[] = [], n = 11, rx = 22 + r() * 4, ry = 11 + r() * 2, h = 20 + r() * 8;
for (let i = 0; i < n; i++) { const a = Math.PI + (i / (n - 1)) * Math.PI, k = 0.85 + r() * 0.25; pts.push([Math.cos(a) * rx * k, -2 + Math.sin(a) * h * k]); }
q.beginPath(); q.moveTo(-rx, -2); pts.forEach((p) => q.lineTo(p[0], p[1])); q.lineTo(rx, -2); q.ellipse(0, -2, rx, ry * 0.55, 0, 0, Math.PI); q.closePath();
const base = c === "granit" ? ["#d8c8c0", "#a89088", "#6e5a55"] : ["#c2c8ce", "#8f969e", "#5c636b"];
const gr = q.createLinearGradient(-rx, -h, rx * 0.6, 4); gr.addColorStop(0, base[0]); gr.addColorStop(0.5, base[1]); gr.addColorStop(1, base[2]); q.fillStyle = gr; q.fill();
q.strokeStyle = "rgba(40,40,45,.35)"; q.lineWidth = 1; q.stroke();
q.save(); q.clip();
q.strokeStyle = "rgba(50,50,55,.35)"; q.lineWidth = 1.1; q.beginPath(); for (let i = 0; i < 3; i++) { const x = (r() - 0.5) * rx * 1.4, y = -h * (0.2 + r() * 0.6); q.moveTo(x, y); q.lineTo(x + (r() - 0.5) * 10, y + 6 + r() * 5); } q.stroke();
q.fillStyle = "rgba(255,255,255,.28)"; q.beginPath(); q.ellipse(-rx * 0.3, -h * 0.75, rx * 0.4, h * 0.16, -0.3, 0, 6.283); q.fill();
if (c === "granit") { for (let i = 0; i < 26; i++) { q.fillStyle = ["#f6eeea", "#4a3a38", "#e8a0a0"][i % 3]; q.fillRect((r() - 0.5) * rx * 1.8, -r() * h, 1.2, 1.2); } }
else { for (let i = 0; i < 5; i++) { q.fillStyle = i % 2 ? "#6fae4a" : "#8fc65a"; q.beginPath(); q.ellipse((r() - 0.5) * rx * 1.2, -h * (0.55 + r() * 0.4), 4 + r() * 4, 2 + r() * 1.5, 0, 0, 6.283); q.fill(); } }
q.restore();
q.fillStyle = "#7cbf4e"; for (let i = 0; i < 6; i++) { const x = (r() - 0.5) * rx * 2; q.beginPath(); q.moveTo(x - 1.5, 2); q.lineTo(x, -4 - r() * 3); q.lineTo(x + 1.5, 2); q.fill(); }
});
}
function sgDrawActors(g: SgCtx, v: SgView, t: number, list: SgItem[], vis: (x: number, y: number, m: number) => boolean) {
for (const a of v.act || []) { const X = sgWX(a.x, a.y), Y = sgWY(a.x, a.y); if (!vis(X, Y, 60)) continue; list.push({ x0: a.x - 0.12, y0: a.y - 0.12, x1: a.x + 0.12, y1: a.y + 0.12, p: 2, f: () => sgPerson(g, X, Y, a, t) }); }
}
function sgDrawPops(g: SgCtx, v: SgView, imgs: Map<string, HTMLCanvasElement>, px: number) {
for (const p of v.pops || []) {
const k = Math.min(1, p.l), X = sgWX(p.x, p.y), Y = sgWY(p.x, p.y) - 48 - (1.4 - p.l) * 30;
g.globalAlpha = Math.max(0, Math.min(1, p.l * 2)); g.font = "900 15px system-ui, sans-serif"; g.textAlign = "left";
const w = g.measureText(p.s).width + 26; g.fillStyle = "rgba(255,250,235,.95)"; sgRR(g, X - w / 2, Y - 13, w, 22, 11); g.fill(); g.strokeStyle = "#e9c27a"; g.lineWidth = 1.5; g.stroke();
g.drawImage(sgImg(imgs, p.ic, px), X - w / 2 + 3, Y - 11, 18, 18); g.fillStyle = "#5a3a14"; g.fillText(p.s, X - w / 2 + 22, Y + 3.5); g.globalAlpha = 1; void k;
}
}

/* ---------- Huvudkomponent ---------- */
const SG_CSS = "@keyframes sgPop{0%{transform:scale(.6);opacity:0}100%{transform:scale(1);opacity:1}}@keyframes sgPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}";
type SgTab = "farm" | "puzzle" | "order" | "lada";
type SgMode = { m: "play" } | { m: "build" } | { m: "place"; k: string; x: number; y: number; id: number } | { m: "move"; id: number };
type SgSheet = { t: "plot"; id: number } | { t: "bld"; id: number } | null;
type SgActor = { id: number; k: string; x: number; y: number; tx: number; ty: number; dir: number; ph: number; sw: number; mv: boolean; task: number; hits: number; cd: number; st: string; use: boolean };
/* ---- Skördegården: multiplayer, chatt och byteshandel ---- */
const SG_MP_QUICK = ["👋 Hej!", "🪵 Behöver trä", "🪨 Behöver sten", "🤝 Vill någon byta?", "😄 Snygg gård!"];
function SgMpUi({ mp, sv }: { mp: SgMpHandle | null; sv: SgSave }) {
  const [, setTick] = useState(0);
  const [open, setOpen] = useState<"" | "chat" | "trade">("");
  const [ttab, setTtab] = useState(0);
  const [text, setText] = useState("");
  const [editName, setEditName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [peer, setPeer] = useState("");
  const [gk, setGk] = useState("tra"), [gq, setGq] = useState(1), [wk, setWk] = useState("sten"), [wq, setWq] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!mp) return; mp.onChange = () => setTick((t) => t + 1); return () => { if (mp.onChange) mp.onChange = null; }; }, [mp]);
  useEffect(() => { if (open === "chat" && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; });
  if (!mp) return null;
  if (open === "chat" && mp.unread) mp.unread = 0;
  if (open === "trade" && mp.tradeUnread) mp.tradeUnread = 0;
  const items = Object.keys(SG_IT);
  const owned = items.filter((k) => (sv.inv[k] || 0) > 0);
  const gkOk = owned.includes(gk) ? gk : owned[0] || "";
  const have = gkOk ? sv.inv[gkOk] || 0 : 0;
  const gqOk = Math.max(1, Math.min(Math.max(1, have), gq));
  const wkOk = wk === "" ? "" : wk === gkOk ? (items.find((k) => k !== gkOk) || "") : wk;
  const wqOk = wkOk === "" ? 0 : Math.max(1, Math.min(999, wq));
  const peers = [...mp.peers.values()];
  const peerOk = peers.some((p) => p.id === peer) ? peer : peers[0]?.id || "";
  const n = peers.length + 1;
  const lbl = (k: string, q: number) => q > 0 ? q + " " + (SG_IT[k] ? SG_IT[k][0] : k) : "ingenting (gåva)";
  const give: [string, number] = [gkOk, gqOk], want: [string, number] = [wkOk || gkOk, wqOk];
  const board = [...mp.board.values()].sort((a, b) => b.at - a.at);
  const incoming = [...mp.incoming.values()];
  const outgoing = [...mp.outgoing.values()];
  const small: CSSProperties = { border: "none", borderRadius: 14, background: "rgba(255,248,232,.96)", color: "#5a3a14", fontWeight: 900, fontSize: 11, width: 52, padding: "5px 0 4px", boxShadow: "0 2px 0 rgba(0,0,0,.15)", fontFamily: "inherit", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 1, position: "relative", lineHeight: "13px" };
  const badge = (v: number, tid: string) => v > 0 ? <span data-testid={tid} style={{ position: "absolute", top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, background: "#e53935", color: "#fff", fontSize: 11, fontWeight: 900, display: "grid", placeItems: "center", border: "2px solid #fff", padding: "0 3px", boxSizing: "border-box" }}>{v > 9 ? "9+" : v}</span> : null;
  const sel: CSSProperties = { flex: 1, minWidth: 0, border: "2px solid #e0c48e", borderRadius: 10, padding: "6px 4px", fontFamily: "inherit", fontWeight: 800, fontSize: 14, color: "#5a3a14", background: "#fff" };
  const num: CSSProperties = { width: 58, border: "2px solid #e0c48e", borderRadius: 10, padding: "6px 4px", fontFamily: "inherit", fontWeight: 900, fontSize: 15, color: "#5a3a14", background: "#fff", textAlign: "center" };
  const card: CSSProperties = { background: "#fff", borderRadius: 14, border: "2px solid #f0d9a8", padding: "8px 10px", marginBottom: 8 };
  const sheet: CSSProperties = { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "80%", zIndex: 7, background: "linear-gradient(#fffaf0,#f6e6c2)", borderTop: "3px solid #c99b5a", borderRadius: "18px 18px 0 0", boxShadow: "0 -4px 14px rgba(0,0,0,.18)", padding: "10px 10px 12px", boxSizing: "border-box", display: "flex", flexDirection: "column", animation: "sgPop .2s ease-out", touchAction: "pan-y" };
  const head = (title: string, close: string) => <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}><div style={{ flex: 1, fontWeight: 900, fontSize: 16, color: "#7a3a10" }}>{title}</div><span style={{ fontSize: 12, fontWeight: 800, color: "#3f9e2f" }}>● {n} online</span><button type="button" aria-label={close} onClick={() => { setOpen(""); setEditName(false); }} style={{ ...sgBtn("#efe2c4", "#7a3a10"), padding: "4px 11px", fontSize: 16 }}>×</button></div>;
  const goodsRow = (label: string, k: string, setK: (v: string) => void, q: number, setQ: (v: number) => void, opts: string[], gift: boolean, max: number, tid: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
      <div style={{ width: 74, fontWeight: 900, fontSize: 13, color: "#7a3a10", flexShrink: 0 }}>{label}</div>
      <select data-testid={tid + "-item"} value={k} onChange={(e) => setK(e.target.value)} style={sel}>
        {gift && <option value="">Gåva (0)</option>}
        {opts.map((o) => <option key={o} value={o}>{SG_IT[o][0]}{!gift ? " (har " + (sv.inv[o] || 0) + ")" : ""}</option>)}
        {!gift && opts.length === 0 && <option value="">Ladan är tom</option>}
      </select>
      <input data-testid={tid + "-qty"} type="number" inputMode="numeric" min={k === "" ? 0 : 1} max={max} disabled={k === ""} value={k === "" ? 0 : q} onChange={(e) => { const v = Math.floor(Number(e.target.value) || 1); setQ(Math.max(1, Math.min(max, v))); }} style={num} />
    </div>
  );
  const tradeForm = (direct: boolean) => (
    <div style={card}>
      {goodsRow("Du ger", gkOk, setGk, gqOk, setGq, owned, false, Math.max(1, have), "sg-give")}
      {goodsRow("Du vill ha", wkOk, setWk, wqOk, setWq, items.filter((k) => k !== gkOk), true, 999, "sg-want")}
      <button type="button" data-testid={direct ? "sg-send-offer" : "sg-post-offer"} disabled={!gkOk || (direct && !peerOk)} onClick={() => { if (direct) mp.offer(peerOk, give, want); else mp.post(give, want); }} style={{ ...sgBtn(gkOk && (!direct || peerOk) ? "linear-gradient(#7ed957,#3f9e2f)" : "#cfc6b4"), width: "100%", padding: "9px 10px", fontSize: 15 }}>{direct ? "Skicka bytesförslag" : "Lägg ut annons"}</button>
      {!gkOk && <div style={{ fontSize: 12, fontWeight: 700, color: "#8a6a3e", marginTop: 5, textAlign: "center" }}>Hugg träd, hacka sten eller skörda först – du kan bara ge sådant du har.</div>}
    </div>
  );
  return (
    <>
      <div style={{ position: "absolute", left: 8, top: 10, display: open ? "none" : "flex", flexDirection: "column", gap: 6, zIndex: 5 }}>
        <div data-testid="sg-online" title={mp.connected ? "Ansluten" : "Ansluter…"} style={{ ...small, cursor: "default", background: "rgba(40,60,25,.85)", color: "#fff", padding: "4px 0" }}><span><span style={{ color: mp.connected ? "#7ed957" : "#ffcf3a" }}>●</span> {n}</span><span style={{ fontSize: 10 }}>online</span></div>
        <button type="button" data-testid="sg-trade-btn" aria-label="Öppna handel" onClick={() => { setOpen("trade"); mp.tradeUnread = 0; if (incoming.length) setTtab(0); }} style={small}><span style={{ fontSize: 17 }}>🤝</span>Handel{badge(mp.tradeUnread || incoming.length, "sg-trade-badge")}</button>
        <button type="button" data-testid="sg-chat-btn" aria-label="Öppna chatten" onClick={() => { setOpen("chat"); mp.unread = 0; }} style={small}><span style={{ fontSize: 17 }}>💬</span>Chatt{badge(mp.unread, "sg-chat-unread")}</button>
      </div>
      {open === "chat" && <div data-testid="sg-chat-panel" style={sheet} onPointerDown={(e) => e.stopPropagation()}>
        {head("Chatt – Skördegården", "Stäng chatten")}
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, fontSize: 13, fontWeight: 800, color: "#5a3a14" }}>
          {editName ? <><input value={nameDraft} maxLength={16} onChange={(e) => setNameDraft(e.target.value)} style={{ ...sel, fontSize: 14 }} /><button type="button" onClick={() => { mp.setName(nameDraft); setEditName(false); }} style={{ ...sgBtn("linear-gradient(#7ed957,#3f9e2f)"), padding: "5px 10px", fontSize: 13 }}>Spara</button></>
            : <>Du heter <span style={{ color: mp.color }}>{mp.name}</span><button type="button" onClick={() => { setNameDraft(mp.name); setEditName(true); }} style={{ ...sgBtn("#fff", "#7a3a10"), padding: "3px 9px", fontSize: 12 }}>Byt namn</button></>}
        </div>
        <div ref={listRef} data-testid="sg-chat-list" style={{ flex: 1, minHeight: 90, maxHeight: 240, overflowY: "auto", background: "#fff", borderRadius: 12, border: "2px solid #f0d9a8", padding: "6px 8px", marginBottom: 6 }}>
          {mp.chat.length === 0 && <div style={{ color: "#8a6a3e", fontSize: 13, fontWeight: 700 }}>Inga meddelanden än – säg hej till de andra bönderna!</div>}
          {mp.chat.map((c) => <div key={c.key} style={{ fontSize: 14, lineHeight: "19px", marginBottom: 3, color: c.kind === "sys" ? "#8a6a3e" : "#2b1d0c", fontStyle: c.kind === "sys" ? "italic" : undefined, wordBreak: "break-word" }}>{c.kind === "chat" ? <><b style={{ color: c.color }}>{c.name}{c.id === mp.id ? " (du)" : ""}:</b> {c.text}</> : c.text}</div>)}
        </div>
        <div style={{ display: "flex", gap: 5, overflowX: "auto", touchAction: "pan-x", marginBottom: 6, paddingBottom: 2 }}>{SG_MP_QUICK.map((q) => <button key={q} type="button" onClick={() => mp.sendChat(q)} style={{ flexShrink: 0, border: "2px solid #e0c48e", borderRadius: 12, background: "#fff", padding: "4px 9px", fontWeight: 800, fontSize: 13, fontFamily: "inherit", color: "#5a3a14", cursor: "pointer", whiteSpace: "nowrap" }}>{q}</button>)}</div>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { mp.sendChat(text); setText(""); } }} style={{ display: "flex", gap: 6 }}>
          <input data-testid="sg-chat-input" value={text} maxLength={120} placeholder="Skriv meddelande..." onChange={(e) => setText(e.target.value)} style={{ ...sel, fontSize: 16 }} />
          <button type="submit" data-testid="sg-chat-send" style={{ ...sgBtn("linear-gradient(#7ed957,#3f9e2f)"), padding: "8px 14px", fontSize: 15 }}>Skicka</button>
        </form>
      </div>}
      {open === "trade" && <div data-testid="sg-trade-panel" style={sheet} onPointerDown={(e) => e.stopPropagation()}>
        {head("Handel – byt med andra bönder", "Stäng handel")}
        <div style={{ display: "flex", background: "#c99b5a", borderRadius: 12, padding: 3, marginBottom: 8, flexShrink: 0 }}>{["Direktbyte", "Bytestavla"].map((t, j) => <button key={t} type="button" data-testid={"sg-trade-tab-" + j} onClick={() => setTtab(j)} style={{ flex: 1, border: "none", borderRadius: 10, padding: "7px 0", fontWeight: 900, fontSize: 14, fontFamily: "inherit", background: ttab === j ? "#fff8e8" : "transparent", color: ttab === j ? "#7a3a10" : "#fff8e8", cursor: "pointer" }}>{t}{j === 1 && board.length > 0 ? " (" + board.length + ")" : ""}</button>)}</div>
        <div style={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
          {incoming.map((t) => { const ok = t.want[1] === 0 || (sv.inv[t.want[0]] || 0) >= t.want[1], wait = mp.waiting.has(t.tradeId); return (
            <div key={t.tradeId} data-testid="sg-incoming" style={{ ...card, background: "#fff6d6", border: "2px solid #f0b429" }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: "#b5651d", textTransform: "uppercase" }}>Inkommande byte</div>
              <div style={{ fontWeight: 800, fontSize: 14, color: "#2b1d0c", margin: "3px 0 6px" }}><b style={{ color: t.fromColor }}>{t.fromName}</b> erbjuder {lbl(t.give[0], t.give[1])} mot {lbl(t.want[0], t.want[1])}</div>
              {!ok && <div style={{ fontSize: 12, fontWeight: 800, color: "#c0392b", marginBottom: 5 }}>Du har bara {sv.inv[t.want[0]] || 0} {SG_IT[t.want[0]] ? SG_IT[t.want[0]][0].toLowerCase() : ""}</div>}
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" data-testid="sg-accept" disabled={!ok || wait} onClick={() => mp.accept(t.tradeId)} style={{ ...sgBtn(ok && !wait ? "linear-gradient(#7ed957,#3f9e2f)" : "#cfc6b4"), flex: 1, padding: "8px 8px", fontSize: 14 }}>{wait ? "Byter…" : "Acceptera byte"}</button>
                <button type="button" data-testid="sg-decline" disabled={wait} onClick={() => mp.decline(t.tradeId)} style={{ ...sgBtn("#fff", "#a33"), padding: "8px 12px", fontSize: 14 }}>Neka</button>
              </div>
            </div>); })}
          {ttab === 0 && <>
            <div style={{ fontWeight: 900, fontSize: 13, color: "#7a3a10", margin: "2px 2px 5px" }}>Online-bönder</div>
            {peers.length === 0 && <div style={{ ...card, fontSize: 13, fontWeight: 700, color: "#8a6a3e" }}>Inga andra bönder är online just nu. Dela länken med en vän eller lägg ut en annons på bytestavlan!</div>}
            {peers.length > 0 && <div data-testid="sg-peers" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>{peers.map((p) => <button key={p.id} type="button" data-testid="sg-peer" onClick={() => setPeer(p.id)} style={{ border: peerOk === p.id ? "2px solid #3f9e2f" : "2px solid #e0c48e", background: peerOk === p.id ? "#e3f6d6" : "#fff", borderRadius: 12, padding: "5px 10px", fontWeight: 900, fontSize: 13, fontFamily: "inherit", color: p.color, cursor: "pointer" }}>{p.name} <span style={{ color: "#3f9e2f", fontSize: 11 }}>Nivå {p.level}</span></button>)}</div>}
            {peers.length > 0 && tradeForm(true)}
            {outgoing.map((t) => <div key={t.tradeId} data-testid="sg-outgoing" style={{ ...card, display: "flex", alignItems: "center", gap: 6 }}><div style={{ flex: 1, fontSize: 13, fontWeight: 800, color: "#5a3a14" }}>Väntar på {mp.peers.get(t.to || "")?.name || "bonden"}: du ger {lbl(t.give[0], t.give[1])} mot {lbl(t.want[0], t.want[1])}</div><button type="button" onClick={() => mp.cancel(t.tradeId)} style={{ ...sgBtn("#fff", "#a33"), padding: "5px 9px", fontSize: 12 }}>Avbryt</button></div>)}
          </>}
          {ttab === 1 && <>
            {tradeForm(false)}
            <div style={{ fontWeight: 900, fontSize: 13, color: "#7a3a10", margin: "2px 2px 5px" }}>Öppna annonser</div>
            {board.length === 0 && <div style={{ ...card, fontSize: 13, fontWeight: 700, color: "#8a6a3e" }}>Inga annonser just nu.</div>}
            {board.map((t) => { const mine = t.from === mp.id, ok = t.want[1] === 0 || (sv.inv[t.want[0]] || 0) >= t.want[1], wait = mp.waiting.has(t.tradeId); return (
              <div key={t.tradeId} data-testid="sg-listing" style={{ ...card, display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12, fontWeight: 900, color: t.fromColor }}>{mine ? "Din annons" : t.fromName}</div><div style={{ fontSize: 14, fontWeight: 800, color: "#2b1d0c" }}>Ger {lbl(t.give[0], t.give[1])} → Söker {lbl(t.want[0], t.want[1])}</div></div>
                {mine ? <button type="button" onClick={() => mp.cancel(t.tradeId)} style={{ ...sgBtn("#fff", "#a33"), padding: "6px 9px", fontSize: 12 }}>Ta bort</button>
                  : <button type="button" data-testid="sg-take" disabled={!ok || wait} onClick={() => mp.accept(t.tradeId)} style={{ ...sgBtn(ok && !wait ? "linear-gradient(#ffd75a,#f0a821)" : "#cfc6b4", "#5a3a14"), padding: "7px 10px", fontSize: 13 }}>{wait ? "Byter…" : ok ? "Byt nu" : "Saknar"}</button>}
              </div>); })}
          </>}
        </div>
      </div>}
    </>
  );
}

const sgNature = (k: string) => k === "skogstrad" || k === "stenblock";
const SG_NATURE_MSG = "Träd och stenar kan inte flyttas – hugg ner dem istället!";
function Skordegarden({ onBack }: { onBack: () => void }) {
const [sv, setSvRaw] = useState<SgSave>(() => sgV6(sgLoad()));
const [crew, setCrew] = useState(false);
const actors = useRef<SgActor[]>([]), pops = useRef<SgPopV[]>([]), regrowT = useRef(0);
useEffect(() => { sgStore(ref.current); }, []);
const ref = useRef(sv);
const [tab, setTab] = useState<SgTab>("farm");
const [now, setNow] = useState(Date.now());
const [sheet, setSheet] = useState<SgSheet>(null);
const [toast, setToast] = useState<{ m: string; id: number } | null>(null);
const [mode, setModeRaw] = useState<SgMode>({ m: "play" });
const modeRef = useRef<SgMode>(mode);
const [buildCat, setBuildCat] = useState<SgCat>("aker");
const [seg, setSeg] = useState(0);
const setMode = (m: SgMode) => { modeRef.current = m; setModeRaw(m); };
useEffect(() => { const h = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(h); }, []);
useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), 2300); return () => clearTimeout(h); }, [toast]);
useEffect(() => { if (ref.current.xp === 0 && ref.current.coins === 80) setToast({ m: "Välkommen! Dra för att se hela gården. Tryck Bygg för att placera saker.", id: 1 }); }, []);
const say = (m: string) => setToast({ m, id: Date.now() });
const mut = (f: (s: SgSave) => string | false | void) => {
const s: SgSave = JSON.parse(JSON.stringify(ref.current)), l0 = sgLvl(s.xp), m = f(s);
if (m === false) return false;
const l1 = sgLvl(s.xp);
ref.current = s; setSvRaw(s); sgStore(s);
if (l1 > l0) { s.coins += 25 * l1; ref.current = s; setSvRaw({ ...s }); sgStore(s); say("Ny gårdsnivå " + l1 + "! +" + 25 * l1 + " mynt"); } else if (m) say(m);
return true;
};
const add = (s: SgSave, k: string, q: number) => { s.inv[k] = (s.inv[k] || 0) + q; };
const [mpH, setMpH] = useState<SgMpHandle | null>(null);
const mpRef = useRef<SgMpHandle | null>(null);
const bubbleEl = useRef<HTMLDivElement>(null), bubbleTx = useRef<HTMLSpanElement>(null);
const mpHooks = useRef({ mut, say }); mpHooks.current = { mut, say };
useEffect(() => {
const h = startSkordegardenMultiplayer({
inv: () => ref.current.inv,
apply: (delta) => mpHooks.current.mut((s) => { for (const [k, q] of Object.entries(delta)) if (!SG_IT[k] || !Number.isFinite(q) || (s.inv[k] || 0) + q < 0) return false; for (const [k, q] of Object.entries(delta)) s.inv[k] = (s.inv[k] || 0) + q; return ""; }) === true,
toast: (m) => mpHooks.current.say(m),
level: () => sgLvl(ref.current.xp),
label: (k) => (SG_IT[k] ? SG_IT[k][0] : k),
valid: (k) => !!SG_IT[k],
});
mpRef.current = h; setMpH(h);
return () => { h.dispose(); if (mpRef.current === h) mpRef.current = null; };
}, []);
const has = (s: SgSave, it: [string, number][]) => it.every(([k, q]) => (s.inv[k] || 0) >= q);
const crop = (k: string) => SG_CROPS.find((c) => c.k === k)!;
const lvl = sgLvl(sv.xp);
const obj = (id: number) => ref.current.objs.find((o) => o.id === id);
const harvest = (id: number) => { const o = obj(id); if (!o || !o.c) return; const k = o.c, q = 2 + (Math.random() < 0.25 ? 1 : 0); mut((s) => { const p = s.objs.find((e) => e.id === id)!; p.c = ""; p.t = 0; add(s, k, q); s.xp += crop(k).x; pop(p.x + 0.5, p.y + 0.5, "+" + q + " " + SG_IT[k][0], k); return "+" + q + " " + SG_IT[k][0].toLowerCase(); }); };
const pop = (x: number, y: number, s: string, ic: string) => { pops.current.push({ x, y, s, l: 1.4, ic }); if (pops.current.length > 14) pops.current.shift(); };
const useObj = (id: number) => {
const o = obj(id); if (!o) return;
const t = Date.now();
if (o.k === "aker") {
if (!o.c) return setSheet({ t: "plot", id });
const left = crop(o.c).s * 1000 - (t - o.t);
if (left > 0) return say(SG_IT[o.c][0] + " växer – " + sgT(left) + " kvar");
return harvest(id);
}
const an = SG_ANI[o.k];
if (an) {
const nm = sgDef(o.k).n;
if (!an.out) return say(nm + "en gnäggar glatt! 🐴".replace(" 🐴", ""));
if (!o.t) { if ((ref.current.inv[an.eat] || 0) < 1) return say(nm + " behöver 1 " + SG_IT[an.eat][0].toLowerCase()); mut((s) => { s.inv[an.eat]--; s.objs.find((e) => e.id === id)!.t = t; return nm + " äter – snart " + SG_IT[an.out][0].toLowerCase() + "!"; }); }
else if (t - o.t >= an.s * 1000) mut((s) => { const a = s.objs.find((e) => e.id === id)!; a.t = 0; add(s, an.out, 1); pop(a.x + 0.5, a.y + 0.5, "+1 " + SG_IT[an.out][0], an.out); s.xp += an.x; return "+1 " + SG_IT[an.out][0].toLowerCase(); });
else say(nm + " är klar om " + sgT(an.s * 1000 - (t - o.t)));
return;
}
if (SG_PROD[o.k]) return setSheet({ t: "bld", id });
};
const far = () => { let a = actors.current.find((q) => q.id === 0); if (!a) { const p = (ref.current as SgSave6).far || [7.5, 8.5]; a = { id: 0, k: "far", x: p[0], y: p[1], tx: p[0], ty: p[1], dir: 1, ph: 0, sw: -1, mv: false, task: -1, hits: 0, cd: 0, st: "Vilar", use: false }; actors.current.unshift(a); } return a; };
const standAt = (a: SgActor, o: SgO) => { const d = sgDef(o.k); a.tx = Math.max(1.2, Math.min(SG_N - 1.3, o.x + d.w + 0.22)); a.ty = Math.max(1.2, Math.min(SG_N - 1.3, o.y + d.h * 0.5 + 0.1)); };
const walkTo = (x: number, y: number) => { const a = far(); a.task = -1; a.hits = 0; a.sw = -1; a.use = false; a.tx = x; a.ty = y; a.st = "Promenerar"; };
const tapObj = (id: number) => {
const o = obj(id); if (!o) return; const a = far();
if (o.k === "skogstrad" || o.k === "stenblock") { if (sgLocked(o.x, o.y, ref.current.exp)) return say("Köp marken först"); actors.current.forEach((b) => { if (b.id && b.task === id) { b.task = -1; b.hits = 0; b.sw = -1; } }); a.task = id; a.hits = 0; a.sw = -1; a.use = false; standAt(a, o); a.st = o.k === "skogstrad" ? "Går till trädet" : "Går till stenen"; return; }
if (o.k === "aker" || SG_ANI[o.k]) { a.task = id; a.hits = 0; a.sw = -1; a.use = true; standAt(a, o); a.st = "Går dit"; return; }
standAt(a, o); a.task = -1; useObj(id);
};
const wkName = (k: string) => k === "far" ? "Bonden" : SG_WK[k as SgWk].n;
const ready6 = (s: SgSave, o: SgO, k: string, t: number) => {
if (k === "sk") return o.k === "skogstrad"; if (k === "st") return o.k === "stenblock";
if (o.k === "aker") return !!o.c && t - o.t >= crop(o.c).s * 1000;
const an = SG_ANI[o.k]; return !!an && !!an.out && (o.t ? t - o.t >= an.s * 1000 : (s.inv[an.eat] || 0) > 0);
};
const finish = (a: SgActor, o: SgO) => {
const t = Date.now(), id = o.id;
if (o.k === "skogstrad" || o.k === "stenblock") { const tr = o.k === "skogstrad", q = 2 + (Math.random() < 0.4 ? 1 : 0), it = tr ? "tra" : "sten"; mut((s) => { s.objs = s.objs.filter((e) => e.id !== id); add(s, it, q); s.xp += 2; if (!a.id) (s as SgSave6).far = [a.x, a.y]; }); pop(o.x + 0.5, o.y + 0.5, "+" + q + " " + SG_IT[it][0], it); return; }
if (a.use) { useObj(id); return; }
if (o.k === "aker" && o.c && t - o.t >= crop(o.c).s * 1000) { const k = o.c, q = 2 + (Math.random() < 0.25 ? 1 : 0); mut((s) => { const p = s.objs.find((e) => e.id === id); if (!p) return false; p.c = ""; p.t = 0; add(s, k, q); s.xp += crop(k).x; }); pop(o.x + 0.5, o.y + 0.5, "+" + q + " " + SG_IT[k][0], k); return; }
const an = SG_ANI[o.k]; if (!an || !an.out) return;
if (o.t && t - o.t >= an.s * 1000) { mut((s) => { const p = s.objs.find((e) => e.id === id); if (!p) return false; p.t = 0; add(s, an.out, 1); s.xp += an.x; }); pop(o.x + 0.5, o.y + 0.5, "+1 " + SG_IT[an.out][0], an.out); }
else if (!o.t && (ref.current.inv[an.eat] || 0) > 0) mut((s) => { const p = s.objs.find((e) => e.id === id); if (!p) return false; s.inv[an.eat]--; p.t = t; });
};
const tick = (dt: number) => {
const s = ref.current as SgSave6, A = actors.current, t = Date.now(); far();
const wk = s.wk || [];
for (const w of wk) if (!A.some((q) => q.id === w.id)) { const x = 6.5 + Math.random() * 3, y = 8 + Math.random() * 2; A.push({ id: w.id, k: w.k, x, y, tx: x, ty: y, dir: 1, ph: Math.random() * 6, sw: -1, mv: false, task: -1, hits: 0, cd: 0.3 + Math.random(), st: "Vilar", use: false }); }
for (let i = A.length - 1; i >= 0; i--) if (A[i].id && !wk.some((w) => w.id === A[i].id)) A.splice(i, 1);
for (const a of A) {
let o = a.task >= 0 ? s.objs.find((e) => e.id === a.task) : undefined;
if (a.task >= 0 && (!o || (a.id && !ready6(s, o, a.k, t)))) { a.task = -1; a.hits = 0; a.sw = -1; a.cd = 0.6; o = undefined; }
if (a.id && a.task < 0 && (a.cd -= dt) <= 0) {
const claimed = new Set(A.filter((b) => b !== a && b.task >= 0).map((b) => b.task)); let best: SgO | undefined, bd = 1e9;
for (const e of s.objs) { if (claimed.has(e.id) || sgLocked(e.x, e.y, s.exp) || !ready6(s, e, a.k, t)) continue; const dd = Math.hypot(e.x + 0.5 - a.x, e.y + 0.5 - a.y); if (dd < bd) { bd = dd; best = e; } }
if (best) { a.task = best.id; a.hits = 0; a.use = false; standAt(a, best); o = best; a.st = "Går till " + (best.k === "skogstrad" ? "skogen" : best.k === "stenblock" ? "stenblocket" : best.k === "aker" ? "åkern" : sgDef(best.k).n.toLowerCase()); }
else { a.cd = 2 + Math.random() * 2; a.tx = 5.5 + Math.random() * 6; a.ty = 7.5 + Math.random() * 3; a.st = "Väntar på jobb"; }
}
const dx = a.tx - a.x, dy = a.ty - a.y, dist = Math.hypot(dx, dy);
if (dist > 0.04) { const sp = Math.min(dist, (a.id ? 1.7 : 2.6) * dt); a.x += (dx / dist) * sp; a.y += (dy / dist) * sp; a.ph += dt * 11; a.mv = true; a.sw = -1; if (Math.abs(dx - dy) > 0.01) a.dir = dx - dy > 0 ? 1 : -1; }
else {
if (a.mv && !a.id && a.task < 0) mut((q) => { (q as SgSave6).far = [Math.round(a.x * 10) / 10, Math.round(a.y * 10) / 10]; });
a.mv = false;
if (o && a.task >= 0) {
const d = sgDef(o.k); a.dir = sgWX(o.x + d.w / 2, o.y + d.h / 2) < sgWX(a.x, a.y) ? -1 : 1;
if (o.k === "skogstrad" || o.k === "stenblock") { a.st = o.k === "skogstrad" ? "Hugger träd" : "Hackar sten"; a.sw = a.sw < 0 ? 0 : a.sw + dt * (a.id ? 1.5 : 1.9); if (a.sw >= 1) { a.sw = 0; a.hits++; if (a.hits >= 3) { const oo = o; a.task = -1; a.hits = 0; a.sw = -1; a.cd = 0.4; finish(a, oo); } } }
else { a.sw = a.sw < 0 ? 0 : a.sw + dt * 2.2; if (a.sw >= 1) { const oo = o; a.st = "Skördar"; a.task = -1; a.sw = -1; a.cd = 0.4; finish(a, oo); } }
} else if (!a.id && a.st !== "Vilar" && a.task < 0) a.st = "Vilar";
}
}
pops.current = pops.current.filter((p) => (p.l -= dt) > 0);
regrowT.current += dt; if (regrowT.current > 25) { regrowT.current = 0; mut((q) => (sgRegrow(q) ? undefined : false)); }
};
const hire = (k: SgWk) => mut((s) => { const q = s as SgSave6, w = q.wk || (q.wk = []), n = w.filter((e) => e.k === k).length; if (n >= 3) { say("Max 3 " + SG_WK[k].n.toLowerCase() + "ar"); return false; } const c = SG_WK[k].c[n]; if (s.coins < c) { say("Inte tillräckligt med mynt (" + c + ")"); return false; } s.coins -= c; w.push({ id: s.nid++, k }); return SG_WK[k].n + " anställd! Hen börjar jobba direkt."; });
const plant = (id: number, k: string, all: boolean) => {
const c = crop(k), t = Date.now();
const ok = mut((s) => { let n = 0; s.objs.forEach((p) => { if (p.k !== "aker" || p.c || (!all && p.id !== id)) return; if (s.seeds > 0) s.seeds--; else if (s.coins >= c.c) s.coins -= c.c; else return; p.c = k; p.t = t; n++; }); if (!n) { say("Inte tillräckligt med mynt"); return false; } return "Planterade " + n + " × " + SG_IT[k][0].toLowerCase(); });
if (ok) setSheet(null);
};
const boost = () => { if (sv.boost < 1) return say("Vinn pusselnivåer med 3 stjärnor för Skördeboost!"); mut((s) => { const o = Date.now() - 1e8; s.boost--; s.objs.forEach((p) => { if (p.t) p.t = o; }); return "Skördeboost! Allt är klart att skörda."; }); };
const ripe = sv.objs.filter((o) => o.k === "aker" && o.c && now - o.t >= crop(o.c).s * 1000);
const harvestAll = () => mut((s) => { let n = 0; s.objs.forEach((o) => { if (o.k === "aker" && o.c && Date.now() - o.t >= crop(o.c).s * 1000) { const q = 2 + (Math.random() < 0.25 ? 1 : 0); add(s, o.c, q); s.xp += crop(o.c).x; o.c = ""; o.t = 0; n++; } }); return "Skördade " + n + " åkrar!"; });
const onWin = (n: number, st: number, got: number[]): SgRw => {
const p = ref.current.best[n - 1] || 0, rw: SgRw = { c: 25 + n * 5 + st * 10, s: Math.max(0, st - p), f: 2 + (st === 3 ? 1 : 0), b: (st === 3 && p < 3) || (n % 5 === 0 && !p) ? 1 : 0, x: 10 + n * 2, g: [] };
got.forEach((q, k) => { const a = Math.min(6, Math.floor(q / 6)); if (a > 0) rw.g.push([SG_TK[k], a]); });
mut((s) => { s.coins += rw.c; s.stars += rw.s; s.seeds += rw.f; s.boost += rw.b; s.xp += rw.x; rw.g.forEach(([k, q]) => add(s, k, q)); s.best[n - 1] = Math.max(p, st); });
return rw;
};
const ready = sv.ord.filter((o) => has(sv, o.it)).length;

/* ---- canvas, kamera, pekare ---- */
const cv = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null);
const cam = useRef<SgCam>({ x: sgWX(5.5, 5.5), y: sgWY(5.5, 5.5) + 10, z: 0.9 });
const camInit = useRef(false);
const view = useRef({ hover: null as [number, number] | null });
const ptrs = useRef(new Map<number, { x: number; y: number }>());
const drag = useRef({ sx: 0, sy: 0, cx: 0, cy: 0, moved: false, pinch: 0, pz: 1, wx: 0, wy: 0, ghostDrag: false, multi: false });
const imgs = useRef(new Map<string, HTMLCanvasElement>());
const api = useRef({ tapObj, say, tick }); api.current = { tapObj, say, tick };
const zLim = (): [number, number] => { const w = wrap.current, W = w ? w.clientWidth : 400; return [Math.max(0.35, W / 2300), 2]; };
const clampCam = () => { const c = cam.current, w = wrap.current; if (!w || !w.clientWidth) return; const [a, b] = zLim(); c.z = Math.max(a, Math.min(b, c.z)); const hw = w.clientWidth / 2 / c.z, hh = w.clientHeight / 2 / c.z, X0 = -1150, X1 = 1150, Y0 = -230, Y1 = 1130; c.x = hw * 2 >= X1 - X0 ? 0 : Math.max(X0 + hw, Math.min(X1 - hw, c.x)); c.y = hh * 2 >= Y1 - Y0 ? (Y0 + Y1) / 2 : Math.max(Y0 + hh, Math.min(Y1 - hh, c.y)); };
const zoomAt = (f: number, sx?: number, sy?: number) => { const c = cam.current, el = cv.current, [a, b] = zLim(), nz = Math.max(a, Math.min(b, c.z * f)); if (el && sx !== undefined && sy !== undefined) { const r = el.getBoundingClientRect(), ox = sx - r.left - r.width / 2, oy = sy - r.top - r.height / 2; c.x += ox / c.z - ox / nz; c.y += oy / c.z - oy / nz; } c.z = nz; clampCam(); };
const zoomBy = (f: number) => zoomAt(f);
useEffect(() => {
if (tab !== "farm") return;
let raf = 0, last = 0;
const loop = (ts: number) => {
const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0; last = ts; api.current.tick(dt);
const c = cv.current, w = wrap.current;
if (c && w) {
const W = w.clientWidth, H = w.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
const s = ref.current, m = modeRef.current;
const ghost: SgGhost = m.m === "place" ? { k: m.k, x: m.x, y: m.y, id: m.id, ok: sgFits(s, m.k, m.x, m.y, m.id) } : null;
clampCam();
sgDrawFarm(c.getContext("2d")!, W, H, dpr, cam.current, { objs: s.objs, exp: s.exp, ghost, sel: m.m === "move" ? m.id : -1, move: m.m === "move", now: Date.now(), hover: view.current.hover, grid: m.m !== "play", act: actors.current.map((a) => ({ x: a.x, y: a.y, k: a.k, dir: a.dir, ph: a.ph, sw: a.sw, mv: a.mv })), pops: pops.current, hits: Object.fromEntries(actors.current.filter((a) => a.task >= 0 && a.sw >= 0 && !a.use).map((a) => [a.task, (a.hits + a.sw) / 3])) }, imgs.current, ts / 1000);
}
const bEl = bubbleEl.current, b = mpRef.current?.bubble, fa = actors.current.find((a) => a.id === 0);
if (bEl && c && w) {
if (b && performance.now() < b.until && fa) {
const z = cam.current.z, sx = w.clientWidth / 2 + (sgWX(fa.x, fa.y) - cam.current.x) * z, sy = w.clientHeight / 2 + (sgWY(fa.x, fa.y) - cam.current.y) * z - 46 * z - 6;
if (bubbleTx.current && bubbleTx.current.textContent !== b.text) bubbleTx.current.textContent = b.text;
bEl.style.display = "block"; bEl.style.transform = "translate(" + Math.round(sx) + "px," + Math.round(sy) + "px) translate(-50%,-100%)";
} else if (bEl.style.display !== "none") bEl.style.display = "none";
}
raf = requestAnimationFrame(loop);
};
raf = requestAnimationFrame(loop);
return () => cancelAnimationFrame(raf);
}, [tab]);
const toWorld = (cx: number, cy: number) => { const r = cv.current!.getBoundingClientRect(), c = cam.current; return { x: (cx - r.left - r.width / 2) / c.z + c.x, y: (cy - r.top - r.height / 2) / c.z + c.y }; };
const toTile = (cx: number, cy: number): [number, number] => { const w = toWorld(cx, cy), u = w.x / (SG_TW / 2), v = w.y / (SG_TH / 2); return [Math.floor((u + v) / 2), Math.floor((v - u) / 2)]; };
const objAt = (tx: number, ty: number) => {
const s = ref.current; let best: SgO | null = null, bd = -1e9;
for (const o of s.objs) { const d = sgDef(o.k); if (tx >= o.x && tx < o.x + d.w && ty >= o.y && ty < o.y + d.h) { const pr = sgFlat(o.k) ? o.x + o.y - 100 : o.x + d.w + o.y + d.h; if (pr > bd) { bd = pr; best = o; } } }
return best;
};
const clampGhost = (k: string, tx: number, ty: number) => { const d = sgDef(k); return [Math.max(0, Math.min(SG_N - 1 - d.w, tx)), Math.max(0, Math.min(SG_N - 1 - d.h, ty))] as [number, number]; };
const pDown = (e: PointerEvent<HTMLCanvasElement>) => {
(e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
const d = drag.current;
if (ptrs.current.size >= 2) { const [a, b] = [...ptrs.current.values()]; d.pinch = Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)); d.pz = cam.current.z; const w = toWorld((a.x + b.x) / 2, (a.y + b.y) / 2); d.wx = w.x; d.wy = w.y; d.moved = true; d.multi = true; d.ghostDrag = false; return; }
d.sx = e.clientX; d.sy = e.clientY; d.cx = cam.current.x; d.cy = cam.current.y; d.moved = false; d.multi = false; d.ghostDrag = false;
const m = modeRef.current;
if (m.m === "place") { const [tx, ty] = toTile(e.clientX, e.clientY), df = sgDef(m.k); if (tx >= m.x - 1 && tx <= m.x + df.w && ty >= m.y - 1 && ty <= m.y + df.h) d.ghostDrag = true; }
};
const rebase = () => { const d = drag.current, rest = [...ptrs.current.values()][0]; if (rest) { d.sx = rest.x; d.sy = rest.y; d.cx = cam.current.x; d.cy = cam.current.y; } };
const pMove = (e: PointerEvent<HTMLCanvasElement>) => {
if (!ptrs.current.has(e.pointerId)) { if (e.pointerType === "mouse") { const [tx, ty] = toTile(e.clientX, e.clientY); view.current.hover = sgInMap(tx, ty) ? [tx, ty] : null; } return; }
ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
const d = drag.current;
if (ptrs.current.size >= 2) { const [a, b] = [...ptrs.current.values()], dist = Math.hypot(a.x - b.x, a.y - b.y), [lo, hi] = zLim(), nz = Math.max(lo, Math.min(hi, (d.pz * dist) / d.pinch)), r = cv.current!.getBoundingClientRect(), mx = (a.x + b.x) / 2 - r.left - r.width / 2, my = (a.y + b.y) / 2 - r.top - r.height / 2; cam.current.z = nz; cam.current.x = d.wx - mx / nz; cam.current.y = d.wy - my / nz; clampCam(); return; }
const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
if (!d.moved && Math.hypot(dx, dy) > 8) d.moved = true;
if (!d.moved) return;
const m = modeRef.current;
if (d.ghostDrag && m.m === "place") { const [tx, ty] = toTile(e.clientX, e.clientY), df = sgDef(m.k), [gx, gy] = clampGhost(m.k, tx - Math.floor((df.w - 1) / 2), ty - Math.floor((df.h - 1) / 2)); if (gx !== m.x || gy !== m.y) setMode({ ...m, x: gx, y: gy }); return; }
cam.current.x = d.cx - dx / cam.current.z; cam.current.y = d.cy - dy / cam.current.z; clampCam();
};
const pUp = (e: PointerEvent<HTMLCanvasElement>) => {
const had = ptrs.current.delete(e.pointerId), d = drag.current;
if (!had) return;
if (ptrs.current.size > 0) { rebase(); return; }
if (d.moved || d.multi) { d.multi = false; return; }
const [tx, ty] = toTile(e.clientX, e.clientY), m = modeRef.current, s = ref.current, w = toWorld(e.clientX, e.clientY);
const pick = () => sgPick(s.objs, w.x, w.y, performance.now() / 1000) || objAt(tx, ty);
if (m.m === "place") {
if (d.ghostDrag) return;
const df = sgDef(m.k), [gx, gy] = clampGhost(m.k, tx - Math.floor((df.w - 1) / 2), ty - Math.floor((df.h - 1) / 2));
setMode({ ...m, x: gx, y: gy }); return;
}
if (m.m === "move") {
const o = pick(); if (o) { if (sgNature(o.k)) { say(SG_NATURE_MSG); return; } setMode({ m: "place", k: o.k, x: o.x, y: o.y, id: o.id }); return; }
const i = SG_EXP.findIndex((e, j) => !(s.exp & (1 << j)) && tx >= e.x0 && tx <= e.x1 && ty >= e.y0 && ty <= e.y1); if (i >= 0) buyLand(i); return;
}
if (m.m === "play") { const hit = actors.current.find((a) => { const X = sgWX(a.x, a.y), Y = sgWY(a.x, a.y); return Math.abs(w.x - X) < 11 && w.y > Y - 44 && w.y < Y + 5; }); if (hit) { say(wkName(hit.k) + ": " + hit.st.toLowerCase()); return; } }
const o = pick();
if (o) { if (m.m === "build") { if (sgNature(o.k)) { say(SG_NATURE_MSG); return; } setMode({ m: "place", k: o.k, x: o.x, y: o.y, id: o.id }); return; } return tapObj(o.id); }
const fx = sgPickFixed(w.x, w.y); if (fx === "lada") return setTab("lada"); if (fx === "order") return setTab("order");
const i = SG_EXP.findIndex((e, j) => !(s.exp & (1 << j)) && tx >= e.x0 && tx <= e.x1 && ty >= e.y0 && ty <= e.y1);
if (i >= 0) return buyLand(i);
if (m.m === "play" && sgInMap(tx, ty) && !sgBlockedBase(tx, ty)) walkTo(tx + 0.5, ty + 0.5);
};
const buyLand = (i: number) => { const e = SG_EXP[i]; if (lvl < e.l) return say("Ny mark låses upp på gårdsnivå " + e.l); if (sv.coins < e.c) return say("Inte tillräckligt med mynt"); if (sv.stars < e.st) return say("Du behöver fler stjärnor – spela pussel!"); mut((s) => { s.coins -= e.c; s.stars -= e.st; s.exp |= 1 << i; s.xp += 20; return "Ny mark köpt! Nu kan du bygga där."; }); };
const startPlace = (k: string) => {
const d = sgDef(k), s = ref.current;
if (lvl < d.l) return say("Låses upp på gårdsnivå " + d.l);
if (s.coins < d.c) return say("Inte tillräckligt med mynt");
if (s.stars < d.st) return say("Du behöver fler stjärnor – spela pussel!");
{ const [mt, ms] = sgMat(k); if ((s.inv.tra || 0) < mt || (s.inv.sten || 0) < ms) return say("Du behöver " + mt + " trä och " + ms + " sten – hugg skog och sten!"); }
const r = cv.current!.getBoundingClientRect();
let [tx, ty] = toTile(r.left + r.width / 2, r.top + r.height / 2 - 30);
[tx, ty] = clampGhost(k, tx - Math.floor((d.w - 1) / 2), ty - Math.floor((d.h - 1) / 2));
if (!sgFits(s, k, tx, ty)) { let found = false; for (let rad = 1; rad < 10 && !found; rad++) for (let dx = -rad; dx <= rad && !found; dx++) for (let dy = -rad; dy <= rad && !found; dy++) if (sgFits(s, k, tx + dx, ty + dy)) { tx += dx; ty += dy; found = true; } }
setTab("farm"); setMode({ m: "place", k, x: tx, y: ty, id: -1 });
};
const confirmPlace = () => {
const m = modeRef.current; if (m.m !== "place") return;
const s = ref.current, d = sgDef(m.k);
if (!sgFits(s, m.k, m.x, m.y, m.id)) return say("Där får det inte plats – flytta till en grön ruta");
if (m.id >= 0 && sgNature(m.k)) { setMode({ m: "move", id: -1 }); return say(SG_NATURE_MSG); }
if (m.id >= 0) { mut((q) => { const p = q.objs.find((z) => z.id === m.id)!; p.x = m.x; p.y = m.y; return d.n + " flyttad!"; }); setMode({ m: "move", id: -1 }); return; }
{ const [mt, ms] = sgMat(m.k); if ((s.inv.tra || 0) < mt || (s.inv.sten || 0) < ms) return say("Inte tillräckligt med trä/sten"); }
mut((q) => { const [mt, ms] = sgMat(m.k); q.inv.tra = (q.inv.tra || 0) - mt; q.inv.sten = (q.inv.sten || 0) - ms; q.coins -= d.c; q.stars -= d.st; q.objs.push({ id: q.nid++, k: m.k, x: m.x, y: m.y, c: "", t: 0, j: -1 }); q.xp += d.cat === "deko" ? 2 : 5; return d.n + " placerad!"; });
if (m.k === "grusvag" || m.k === "staket" || m.k === "aker") { const nx = m.x + 1; if (ref.current.coins >= d.c && ref.current.stars >= d.st && (ref.current.inv.tra || 0) >= sgMat(m.k)[0] && (ref.current.inv.sten || 0) >= sgMat(m.k)[1] && sgFits(ref.current, m.k, nx, m.y)) setMode({ ...m, x: nx }); else setMode({ m: "build" }); }
else setMode({ m: "build" });
};
const cancelMode = () => { const m = modeRef.current; if (m.m === "place" && m.id >= 0) setMode({ m: "move", id: -1 }); else if (m.m === "place" || m.m === "move") setMode({ m: m.m === "place" ? "build" : "play" }); else setMode({ m: "play" }); };
const storeSel = () => { const m = modeRef.current; if (m.m !== "move" || m.id < 0) return; const o = obj(m.id); if (!o) return; const d = sgDef(o.k), back = Math.round(d.c / 2); mut((s) => { s.objs = s.objs.filter((z) => z.id !== o.id); s.coins += back; return d.n + " såld för " + back + " mynt"; }); setMode({ m: "move", id: -1 }); };
const sellPlaced = () => { const m = modeRef.current; if (m.m !== "place" || m.id < 0) return; const o = obj(m.id); if (!o) return; const d = sgDef(o.k), back = Math.round(d.c / 2); mut((s) => { s.objs = s.objs.filter((z) => z.id !== o.id); s.coins += back; return d.n + " såld för " + back + " mynt"; }); setMode({ m: "move", id: -1 }); };
const pickUp = () => { const m = modeRef.current; if (m.m !== "move" || m.id < 0) return; const o = obj(m.id); if (o && sgNature(o.k)) return say(SG_NATURE_MSG); if (o) setMode({ m: "place", k: o.k, x: o.x, y: o.y, id: o.id }); };

const pill = (k: string, v: number) => <div style={{ display: "flex", alignItems: "center", gap: 3, background: "rgba(255,255,255,.93)", borderRadius: 14, padding: "3px 9px 3px 3px", fontWeight: 900, fontSize: 14, color: "#5a3a14", boxShadow: "0 2px 0 rgba(0,0,0,.12)" }}><SgIcon k={k} s={22} />{v}</div>;
const chip = (k: string, q: number | string, ok?: boolean) => <div key={k} style={{ display: "flex", alignItems: "center", gap: 2, background: ok === undefined ? "#fff" : ok ? "#e3f6d6" : "#fde3e0", borderRadius: 10, padding: "2px 7px 2px 2px", fontWeight: 800, fontSize: 13, color: "#5a3a14" }}><SgIcon k={k} s={22} />{q}</div>;
const panel: CSSProperties = { position: "absolute", inset: 0, overflowY: "auto", touchAction: "pan-y", padding: "12px 12px 24px", boxSizing: "border-box" };
const card: CSSProperties = { background: "#fff8e8", borderRadius: 16, boxShadow: "0 3px 0 rgba(120,70,20,.16)", border: "2px solid #f0d9a8", padding: 12, marginBottom: 10 };
const h2: CSSProperties = { fontWeight: 900, fontSize: 21, color: "#7a3a10", margin: "2px 4px 10px", textShadow: "0 1px 0 #fff" };
const price = (d: SgDef, k = "") => { const [mt, ms] = sgMat(k); return <span style={{ display: "inline-flex", alignItems: "center", gap: 1, flexWrap: "wrap", justifyContent: "center" }}>{d.c > 0 && <><SgIcon k="mynt" s={15} />{d.c}</>}{d.st > 0 && <><SgIcon k="stjarna" s={15} />{d.st}</>}{mt > 0 && <><SgIcon k="tra" s={15} />{mt}</>}{ms > 0 && <><SgIcon k="sten" s={15} />{ms}</>}{!d.c && !d.st && !mt && !ms && "Gratis"}</span>; };
const cats: [SgCat, string][] = [["aker", "Åkrar"], ["djur", "Djur"], ["hage", "Hagar"], ["hus", "Byggnader"], ["deko", "Dekor"]];
const buildItems = (cat: SgCat) => Object.keys(SG_DEF).filter((k) => SG_DEF[k].cat === cat).map((k) => { const d = SG_DEF[k], lk = lvl < d.l, ic = SG_ANI[k] ? "an_" + k : k; return (
<button key={k} type="button" onClick={() => startPlace(k)} style={{ flex: "0 0 auto", width: 84, border: "2px solid #f0d9a8", borderRadius: 14, background: "#fff", padding: "6px 4px", fontFamily: "inherit", cursor: "pointer", opacity: lk ? 0.55 : 1, textAlign: "center" }}>
<div style={{ display: "flex", justifyContent: "center" }}><SgIcon k={ic} s={40} /></div>
<div style={{ fontWeight: 900, fontSize: 12, color: "#5a3a14", whiteSpace: "nowrap" }}>{d.n}</div>
<div style={{ fontSize: 11, fontWeight: 800, color: "#8a6a3e", display: "flex", justifyContent: "center" }}>{lk ? "Nivå " + d.l : price(d, k)}</div>
</button>); });
const sh = sheet, shObj = sh ? sv.objs.find((o) => o.id === sh.id) : undefined;
const emptyPlots = sv.objs.filter((p) => p.k === "aker" && !p.c).length;
const tabs: [SgTab, string, string][] = [["farm", "ladan", "Gården"], ["puzzle", "jordgubbe", "Pussel"], ["order", "tavla", "Beställningar"], ["lada", "lada", "Lada/Butik"]];
const hudBtn: CSSProperties = { ...sgBtn("#fff8e8", "#5a3a14"), padding: "8px 12px", fontSize: 14, display: "flex", alignItems: "center", gap: 5 };
const selObj = mode.m === "move" && mode.id >= 0 ? sv.objs.find((o) => o.id === mode.id) : undefined;
const ghostOk = mode.m === "place" && sgFits(sv, mode.k, mode.x, mode.y, mode.id);
return (
<div style={{ position: "fixed", inset: 0, width: "100%", height: "100%", overflow: "hidden", touchAction: "none", display: "flex", flexDirection: "column", fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", background: "#8fd06a", userSelect: "none", WebkitUserSelect: "none", WebkitTapHighlightColor: "transparent" } as CSSProperties}>
<style>{SG_CSS}</style>
<div style={{ display: "flex", alignItems: "center", gap: 6, padding: "calc(env(safe-area-inset-top) + 8px) 10px 8px", background: "linear-gradient(#7cc6ee,#a6daf3)", borderBottom: "3px solid #fff8e8", zIndex: 3 }}>
<button type="button" onClick={onBack} style={{ border: "none", borderRadius: 14, background: "#fff", color: "#2f5a1e", fontWeight: 900, fontSize: 15, padding: "7px 11px", boxShadow: "0 2px 0 rgba(0,0,0,.15)", fontFamily: "inherit", cursor: "pointer", flexShrink: 0 }}>‹ Spel</button>
<div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
<div style={{ width: 30, height: 30, borderRadius: 15, background: "linear-gradient(#7ed957,#3f9e2f)", border: "2px solid #fff", color: "#fff", fontWeight: 900, fontSize: 15, display: "grid", placeItems: "center", boxShadow: "0 2px 0 rgba(0,0,0,.15)" }}>{lvl}</div>
<div style={{ width: 34, height: 7, borderRadius: 4, background: "rgba(0,0,0,.18)", overflow: "hidden" }}><div style={{ height: "100%", width: Math.min(100, ((sv.xp - sgNeed(lvl)) / (sgNeed(lvl + 1) - sgNeed(lvl))) * 100) + "%", background: "#ffcf3a" }} /></div>
</div>
<div style={{ flex: 1, display: "flex", justifyContent: "flex-end", gap: 5, minWidth: 0 }}>{pill("mynt", sv.coins)}{pill("stjarna", sv.stars)}{pill("tra", sv.inv.tra || 0)}{pill("sten", sv.inv.sten || 0)}</div>
</div>
<div style={{ flex: 1, position: "relative", minHeight: 0 }}>
<div ref={wrap} style={{ position: "absolute", inset: 0, display: tab === "farm" ? "block" : "none" }}>
<canvas ref={cv} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", cursor: "grab" }}
onPointerDown={pDown} onPointerMove={pMove} onPointerUp={pUp} onPointerCancel={(e) => { ptrs.current.delete(e.pointerId); drag.current.moved = true; rebase(); }}
onWheel={(e) => zoomAt(e.deltaY < 0 ? 1.1 : 0.9, e.clientX, e.clientY)} />
<div style={{ position: "absolute", right: 10, top: 10, display: "flex", flexDirection: "column", gap: 6 }}>
{([["+", 1.25], ["−", 0.8]] as [string, number][]).map(([l, f]) => <button key={l} type="button" onClick={() => zoomBy(f)} style={{ ...sgBtn("#fff8e8", "#5a3a14"), width: 42, height: 42, padding: 0, fontSize: 24, borderRadius: 21 }}>{l}</button>)}
<button type="button" onClick={() => { cam.current = { x: sgWX(5.5, 5.5), y: sgWY(5.5, 5.5) + 10, z: 0.9 }; }} title="Hem" style={{ ...sgBtn("#fff8e8", "#5a3a14"), width: 42, height: 42, padding: 0, borderRadius: 21, display: "grid", placeItems: "center" }}><SgIcon k="ladan" s={24} /></button>
</div>
{mode.m === "play" && crew && <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 4, background: "linear-gradient(#fffaf0,#f6e6c2)", borderTop: "3px solid #c99b5a", padding: "8px 8px 10px", animation: "sgPop .2s ease-out", boxSizing: "border-box" }}>
<div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7 }}><div style={{ flex: 1, fontWeight: 900, fontSize: 15, color: "#7a3a10" }}>Arbetare – de jobbar åt dig</div><button type="button" onClick={() => setCrew(false)} style={{ ...sgBtn("#efe2c4", "#7a3a10"), padding: "6px 12px", fontSize: 13 }}>Klar</button></div>
<div style={{ display: "flex", gap: 7, overflowX: "auto", touchAction: "pan-x", paddingBottom: 2 }}>{(Object.keys(SG_WK) as SgWk[]).map((k) => { const W = SG_WK[k], n = ((sv as SgSave6).wk || []).filter((e) => e.k === k).length, full = n >= 3, c = W.c[Math.min(n, 2)]; return <div key={k} style={{ flex: "0 0 auto", width: 112, border: "2px solid #f0d9a8", borderRadius: 14, background: "#fff", padding: "6px 5px", textAlign: "center", boxSizing: "border-box" }}><div style={{ display: "flex", justifyContent: "center" }}><SgIcon k={W.ic} s={40} /></div><div style={{ fontWeight: 900, fontSize: 12, color: "#5a3a14" }}>{W.n} <span style={{ color: "#3f9e2f" }}>{n}/3</span></div><div style={{ fontSize: 10, fontWeight: 700, color: "#8a6a3e", minHeight: 26, lineHeight: "13px" }}>{W.d}</div><button type="button" onClick={() => hire(k)} style={{ ...sgBtn(full ? "#cfc6b4" : "linear-gradient(#ffd75a,#f0a821)", "#5a3a14"), padding: "5px 8px", fontSize: 12, marginTop: 3, display: "inline-flex", alignItems: "center", gap: 2 }}>{full ? "Fullt" : <>Anställ <SgIcon k="mynt" s={14} />{c}</>}</button></div>; })}</div>
<div style={{ marginTop: 6, fontSize: 12, fontWeight: 700, color: "#7a5a2e", display: "flex", flexWrap: "wrap", gap: "2px 10px" }}>{actors.current.map((a) => <span key={a.id}>{wkName(a.k)}: {a.st.toLowerCase()}</span>)}</div>
</div>}
{mode.m === "play" && !crew && <div style={{ position: "absolute", left: 10, bottom: 10, display: "flex", gap: 8, flexWrap: "wrap", maxWidth: "70%" }}>
<button type="button" onClick={() => setMode({ m: "build" })} style={{ ...sgBtn("linear-gradient(#ffd75a,#f0a821)", "#5a3a14"), display: "flex", alignItems: "center", gap: 5 }}><SgIcon k="staket" s={22} />Bygg</button>
<button type="button" onClick={() => { setMode({ m: "move", id: -1 }); say("Tryck på något du vill flytta"); }} style={hudBtn}>Flytta</button>
<button type="button" onClick={() => setCrew(true)} style={{ ...sgBtn("linear-gradient(#8fd0ff,#3d8fd8)"), padding: "8px 12px", fontSize: 14, display: "flex", alignItems: "center", gap: 4 }}><SgIcon k="wk_sk" s={22} />Arbetare</button>
{ripe.length > 1 && <button type="button" onClick={harvestAll} style={{ ...sgBtn("linear-gradient(#7ed957,#3f9e2f)"), padding: "9px 12px", fontSize: 14 }}>Skörda allt ({ripe.length})</button>}
</div>}
{mode.m === "play" && <button type="button" onClick={boost} style={{ ...hudBtn, position: "absolute", right: 10, bottom: 10, padding: "5px 10px 5px 5px" }}><SgIcon k="boost" s={30} />× {sv.boost}</button>}
{mode.m === "build" && <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, background: "linear-gradient(#fffaf0,#f6e6c2)", borderTop: "3px solid #c99b5a", padding: "8px 8px 10px", animation: "sgPop .2s ease-out", boxSizing: "border-box" }}>
<div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 7 }}>
<div style={{ flex: 1, minWidth: 0, fontWeight: 900, fontSize: 15, color: "#7a3a10", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingLeft: 2 }}>Bygg och placera</div>
<button type="button" onClick={() => { setMode({ m: "move", id: -1 }); say("Tryck på något du vill flytta"); }} style={{ ...sgBtn("#fff", "#7a3a10"), padding: "6px 12px", fontSize: 13, flexShrink: 0 }}>Flytta</button>
<button type="button" onClick={() => setMode({ m: "play" })} style={{ ...sgBtn("#efe2c4", "#7a3a10"), padding: "6px 12px", fontSize: 13, flexShrink: 0 }}>Klar</button>
</div>
<div style={{ display: "flex", gap: 5, overflowX: "auto", touchAction: "pan-x", marginBottom: 7, paddingBottom: 2, minWidth: 0 }}>{cats.map(([c, n]) => <button key={c} type="button" onClick={() => setBuildCat(c)} style={{ flexShrink: 0, border: "none", borderRadius: 12, padding: "6px 11px", fontWeight: 900, fontSize: 13, fontFamily: "inherit", background: buildCat === c ? "#c99b5a" : "#efe2c4", color: buildCat === c ? "#fff" : "#7a5a2e", cursor: "pointer", whiteSpace: "nowrap" }}>{n}</button>)}</div>
<div style={{ display: "flex", gap: 8, overflowX: "auto", touchAction: "pan-x", paddingBottom: 2 }}>{buildItems(buildCat)}</div>
</div>}
{mode.m === "place" && <div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)", bottom: 12, display: "flex", gap: 8, alignItems: "center", background: "rgba(255,248,232,.96)", borderRadius: 18, padding: "8px 10px", boxShadow: "0 4px 0 rgba(0,0,0,.15)", maxWidth: "96%" }}>
<div style={{ fontWeight: 900, color: "#5a3a14", fontSize: 14, whiteSpace: "nowrap" }}>{sgDef(mode.k).n}{mode.id < 0 && <span style={{ marginLeft: 4, fontSize: 12, display: "inline-flex" }}>{price(sgDef(mode.k), mode.k)}</span>}</div>
<button type="button" onClick={confirmPlace} style={{ ...sgBtn(ghostOk ? "linear-gradient(#7ed957,#3f9e2f)" : "#cfc6b4"), padding: "8px 14px", fontSize: 18 }}>✓</button>
{mode.id >= 0 && <button type="button" onClick={sellPlaced} style={{ ...sgBtn("#fff", "#a33"), padding: "8px 10px", fontSize: 13 }}>Sälj</button>}
<button type="button" onClick={cancelMode} style={{ ...sgBtn("linear-gradient(#ff8a80,#d8433a)"), padding: "8px 14px", fontSize: 18 }}>✕</button>
</div>}
{mode.m === "place" && <div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)", bottom: 82, background: "rgba(60,35,10,.82)", color: "#fff", fontWeight: 800, fontSize: 13, padding: "6px 12px", borderRadius: 12, pointerEvents: "none", whiteSpace: "nowrap", maxWidth: "94%", overflow: "hidden", textOverflow: "ellipsis" }}>Tryck eller dra för att välja plats</div>}
{mode.m === "move" && <div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)", bottom: 12, display: "flex", gap: 8, alignItems: "center", background: "rgba(255,248,232,.96)", borderRadius: 18, padding: "8px 10px", boxShadow: "0 4px 0 rgba(0,0,0,.15)", maxWidth: "96%" }}>
<div style={{ fontWeight: 900, color: "#5a3a14", fontSize: 14 }}>{selObj ? sgDef(selObj.k).n + ": tryck på ny plats" : "Flytta: tryck på det du vill flytta"}</div>
{selObj && <button type="button" onClick={pickUp} style={{ ...sgBtn("linear-gradient(#ffd75a,#f0a821)", "#5a3a14"), padding: "7px 10px", fontSize: 13 }}>Lyft</button>}
{selObj && <button type="button" onClick={storeSel} style={{ ...sgBtn("#fff", "#a33"), padding: "7px 10px", fontSize: 13 }}>Sälj</button>}
<button type="button" onClick={() => setMode({ m: "play" })} style={{ ...sgBtn("#efe2c4", "#7a3a10"), padding: "7px 12px", fontSize: 13 }}>Klar</button>
</div>}
<div ref={bubbleEl} data-testid="sg-bubble" style={{ position: "absolute", left: 0, top: 0, display: "none", pointerEvents: "none", zIndex: 4, willChange: "transform" }}>
<div style={{ background: "#fff", color: "#2b1d0c", fontWeight: 800, fontSize: 14, lineHeight: "18px", padding: "7px 11px", borderRadius: 14, border: "2px solid #5a3a14", boxShadow: "0 3px 0 rgba(0,0,0,.18)", maxWidth: 190, width: "max-content", textAlign: "center", wordBreak: "break-word", WebkitFontSmoothing: "antialiased" } as CSSProperties}><span ref={bubbleTx} data-sg-bubble-text="1" /></div>
<div style={{ width: 0, height: 0, margin: "-2px auto 0", borderLeft: "8px solid transparent", borderRight: "8px solid transparent", borderTop: "10px solid #5a3a14" }} />
</div>
<SgMpUi mp={mpH} sv={sv} />
</div>
<div style={{ position: "absolute", inset: 0, display: tab === "puzzle" ? "block" : "none" }}><SgPuzzle best={sv.best} active={tab === "puzzle"} onWin={onWin} toFarm={() => setTab("farm")} /></div>
{tab === "order" && <div style={{ ...panel, background: "linear-gradient(#f3dfb4,#e2c28d)" }}>
<div style={{ maxWidth: 560, margin: "0 auto" }}>
<div style={h2}>Beställningstavla</div>
{sv.ord.map((o, j) => { const ok = has(sv, o.it), [nm] = SG_PPL[o.w % SG_PPL.length]; return (
<div key={o.id} style={{ ...card, display: "flex", gap: 10, alignItems: "center", animation: "sgPop .3s ease-out" }}>
<SgFace w={o.w} />
<div style={{ flex: 1, minWidth: 0 }}>
<div style={{ fontWeight: 900, color: "#5a3a14", fontSize: 15 }}>{nm} <span style={{ fontWeight: 600, color: "#8a6a3e", fontSize: 13 }}>vill ha</span></div>
<div style={{ display: "flex", gap: 4, flexWrap: "wrap", margin: "5px 0" }}>{o.it.map(([k, q]) => chip(k, (sv.inv[k] || 0) + "/" + q, (sv.inv[k] || 0) >= q))}</div>
<div style={{ display: "flex", gap: 6, fontSize: 13, fontWeight: 800, color: "#7a5a2e", alignItems: "center" }}><SgIcon k="mynt" s={18} />{o.c}<span style={{ color: "#3f9e2f" }}>+{o.x} XP</span></div>
</div>
<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
<button type="button" disabled={!ok} onClick={() => mut((s) => { o.it.forEach(([k, q]) => { s.inv[k] -= q; }); s.coins += o.c; s.xp += o.x; s.ord[j] = sgOrder(s); return "Levererat! +" + o.c + " mynt"; })} style={{ ...sgBtn(ok ? "linear-gradient(#7ed957,#3f9e2f)" : "#cfc6b4"), padding: "9px 12px", fontSize: 14 }}>Leverera</button>
<button type="button" onClick={() => mut((s) => { s.ord[j] = sgOrder(s); })} style={{ ...sgBtn("#fff", "#8a5a2b"), padding: "5px 10px", fontSize: 12 }}>Byt</button>
</div>
</div>); })}
<div style={{ textAlign: "center", fontSize: 13, color: "#7a5a2e", fontWeight: 700 }}>Tips: blåbär och extra skörd får du i Skördepussel.</div>
</div>
</div>}
{tab === "lada" && <div style={{ ...panel, background: "linear-gradient(#f3dfb4,#e2c28d)" }}>
<div style={{ maxWidth: 560, margin: "0 auto" }}>
<div style={{ display: "flex", background: "#c99b5a", borderRadius: 14, padding: 3, marginBottom: 12 }}>{["Lada", "Butik"].map((t, j) => <button key={t} type="button" onClick={() => setSeg(j)} style={{ flex: 1, border: "none", borderRadius: 11, padding: "9px 0", fontWeight: 900, fontSize: 15, fontFamily: "inherit", background: seg === j ? "#fff8e8" : "transparent", color: seg === j ? "#7a3a10" : "#fff8e8", cursor: "pointer" }}>{t}</button>)}</div>
<div style={{ ...card, display: "flex", gap: 10, alignItems: "center", fontWeight: 800, color: "#5a3a14", fontSize: 14 }}><SgIcon k="fro" s={30} />Frön: {sv.seeds}<span style={{ fontWeight: 600, color: "#8a6a3e", fontSize: 12 }}>(gratis plantering)</span></div>
{seg === 0 ? <div>
<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(98px,1fr))", gap: 8 }}>
{Object.keys(SG_IT).filter((k) => (sv.inv[k] || 0) > 0).map((k) => <div key={k} style={{ ...card, marginBottom: 0, padding: 8, textAlign: "center" }}><div style={{ display: "flex", justifyContent: "center" }}><SgIcon k={k} s={40} /></div><div style={{ fontWeight: 800, fontSize: 13, color: "#5a3a14" }}>{SG_IT[k][0]}</div><div style={{ fontWeight: 900, fontSize: 18, color: "#7a3a10" }}>{sv.inv[k]}</div><button type="button" onClick={() => mut((s) => { s.inv[k]--; s.coins += SG_IT[k][1]; })} style={{ ...sgBtn("#fff3c4", "#7a5a2e"), padding: "4px 8px", fontSize: 12 }}>Sälj +{SG_IT[k][1]}</button></div>)}
</div>
{Object.values(sv.inv).every((v) => !v) && <div style={{ textAlign: "center", color: "#7a5a2e", fontWeight: 700 }}>Ladan är tom – dags att skörda!</div>}
</div> : <div>
{cats.map(([c, n]) => <div key={c}><div style={{ fontWeight: 900, color: "#7a3a10", margin: "6px 4px" }}>{n}</div>
{Object.keys(SG_DEF).filter((k) => SG_DEF[k].cat === c).map((k) => { const d = SG_DEF[k], lk = lvl < d.l, cnt = sv.objs.filter((o) => o.k === k).length; return (
<div key={k} style={{ ...card, display: "flex", gap: 10, alignItems: "center", padding: 8 }}>
<SgIcon k={SG_ANI[k] ? "an_" + k : k} s={36} />
<div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 900, color: "#5a3a14", fontSize: 15 }}>{d.n}{cnt > 0 && <span style={{ fontWeight: 700, color: "#8a6a3e", fontSize: 12 }}> · {cnt} på gården</span>}</div><div style={{ fontSize: 12, color: "#8a6a3e", fontWeight: 600 }}>{lk ? "Låses upp på nivå " + d.l : SG_ANI[k] ? (SG_ANI[k].out ? "Äter " + SG_IT[SG_ANI[k].eat][0].toLowerCase() + ", ger " + SG_IT[SG_ANI[k].out][0].toLowerCase() : "Sällskapsdjur") : SG_PROD[k] ? SG_PROD[k].map((r) => SG_IT[r.o][0]).join(", ") : d.w + "×" + d.h + " rutor"}</div></div>
<button type="button" onClick={() => startPlace(k)} style={{ ...sgBtn(lk ? "#cfc6b4" : "linear-gradient(#ffd75a,#f0a821)", "#5a3a14"), padding: "7px 10px", fontSize: 13, display: "flex", alignItems: "center", gap: 3 }}>Placera {price(d)}</button>
</div>); })}
</div>)}
<div style={{ fontWeight: 900, color: "#7a3a10", margin: "6px 4px" }}>Mark</div>
{SG_EXP.map((e, i) => { const owned = !!(sv.exp & (1 << i)), lk = lvl < e.l; return <div key={i} style={{ ...card, display: "flex", gap: 10, alignItems: "center", padding: 8 }}><SgIcon k="aker" s={36} /><div style={{ flex: 1 }}><div style={{ fontWeight: 900, color: "#5a3a14" }}>Utöka gården {i + 1}</div><div style={{ fontSize: 12, color: "#8a6a3e", fontWeight: 600 }}>{lk ? "Låses upp på nivå " + e.l : "Mer byggbar mark"}</div></div>{owned ? <span style={{ fontWeight: 900, color: "#3f9e2f", fontSize: 13 }}>Köpt</span> : <button type="button" onClick={() => buyLand(i)} style={{ ...sgBtn(lk ? "#cfc6b4" : "linear-gradient(#ffd75a,#f0a821)", "#5a3a14"), padding: "7px 10px", fontSize: 13, display: "flex", gap: 3, alignItems: "center" }}>{e.c > 0 && <><SgIcon k="mynt" s={18} />{e.c}</>}{e.st > 0 && <><SgIcon k="stjarna" s={18} />{e.st}</>}</button>}</div>; })}
</div>}
</div>
</div>}
{sh && shObj && <div style={{ position: "absolute", inset: 0, background: "rgba(40,20,5,.45)", zIndex: 4, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onPointerDown={(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
<div onClick={(e) => e.stopPropagation()} style={{ background: "#fff8e8", width: "100%", maxWidth: 560, borderRadius: "22px 22px 0 0", padding: "14px 14px 20px", boxSizing: "border-box", maxHeight: "78%", overflowY: "auto", touchAction: "pan-y", animation: "sgPop .25s ease-out" }}>
<div style={{ display: "flex", alignItems: "center", marginBottom: 10 }}><div style={{ ...h2, margin: 0, flex: 1 }}>{sh.t === "plot" ? "Plantera" : sgDef(shObj.k).n}</div><button type="button" onClick={() => setSheet(null)} style={{ ...sgBtn("#efe2c4", "#7a3a10"), padding: "5px 12px" }}>Stäng</button></div>
{sh.t === "plot" ? <div>
<div style={{ fontSize: 13, fontWeight: 700, color: "#8a6a3e", marginBottom: 8 }}>{sv.seeds > 0 ? "Du har " + sv.seeds + " frön – de används först (gratis)." : "Välj gröda. Frön vinner du i pusslet."}</div>
<div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>{SG_CROPS.map((c) => { const lk = lvl < c.l; return <button key={c.k} type="button" disabled={lk} onClick={() => plant(sh.id, c.k, false)} style={{ border: "2px solid #f0d9a8", borderRadius: 14, background: lk ? "#eee6d6" : "#fff", padding: "8px 4px", fontFamily: "inherit", cursor: lk ? "default" : "pointer", opacity: lk ? 0.55 : 1 }}><div style={{ display: "flex", justifyContent: "center" }}><SgIcon k={c.k} s={38} /></div><div style={{ fontWeight: 900, fontSize: 13, color: "#5a3a14" }}>{SG_IT[c.k][0]}</div><div style={{ fontSize: 11, color: "#8a6a3e", fontWeight: 700 }}>{lk ? "Nivå " + c.l : sgT(c.s * 1000) + " · " + (sv.seeds > 0 ? "frö" : c.c + " mynt")}</div></button>; })}</div>
{emptyPlots > 1 && <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}><span style={{ fontSize: 13, fontWeight: 800, color: "#5a3a14" }}>Alla {emptyPlots} tomma:</span>{SG_CROPS.filter((c) => c.l <= lvl).map((c) => <button key={c.k} type="button" onClick={() => plant(sh.id, c.k, true)} style={{ ...sgBtn("#fff3c4", "#5a3a14"), padding: "3px 8px 3px 3px", display: "flex", alignItems: "center", gap: 2, fontSize: 12 }}><SgIcon k={c.k} s={22} />{SG_IT[c.k][0]}</button>)}</div>}
</div> : shObj.j >= 0 ? (() => { const r = SG_PROD[shObj.k][shObj.j], p = Math.max(0, Math.min(1, (now - shObj.t) / (r.s * 1000))); return <div style={{ textAlign: "center" }}><div style={{ display: "flex", justifyContent: "center" }}><SgIcon k={r.o} s={64} /></div><div style={{ fontWeight: 900, color: "#5a3a14", margin: "4px 0 8px" }}>{SG_IT[r.o][0]}</div><div style={{ height: 12, borderRadius: 6, background: "#efe2c4", overflow: "hidden", margin: "0 20px 10px" }}><div style={{ height: "100%", width: p * 100 + "%", background: "linear-gradient(90deg,#7ed957,#3f9e2f)" }} /></div>{p >= 1 ? <button type="button" style={sgBtn("linear-gradient(#7ed957,#3f9e2f)")} onClick={() => { const id = sh.id; mut((s) => { s.objs.find((e) => e.id === id)!.j = -1; add(s, r.o, 1); s.xp += r.x; return "+1 " + SG_IT[r.o][0].toLowerCase(); }); setSheet(null); }}>Hämta</button> : <div style={{ fontWeight: 800, color: "#8a6a3e" }}>Klar om {sgT(r.s * 1000 - (now - shObj.t))}</div>}</div>; })()
: <div>{(SG_PROD[shObj.k] || []).map((r, j) => { const ok = has(sv, r.i); return <div key={r.o} style={{ ...card, display: "flex", gap: 10, alignItems: "center" }}><SgIcon k={r.o} s={42} /><div style={{ flex: 1 }}><div style={{ fontWeight: 900, color: "#5a3a14" }}>{SG_IT[r.o][0]} <span style={{ fontSize: 12, color: "#8a6a3e" }}>· {sgT(r.s * 1000)}</span></div><div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>{r.i.map(([k, q]) => chip(k, (sv.inv[k] || 0) + "/" + q, (sv.inv[k] || 0) >= q))}</div></div><button type="button" disabled={!ok} onClick={() => { const id = sh.id; mut((s) => { r.i.forEach(([a, q]) => { s.inv[a] -= q; }); const b = s.objs.find((e) => e.id === id)!; b.j = j; b.t = Date.now(); return sgDef(shObj.k).n + " arbetar…"; }); setSheet(null); }} style={{ ...sgBtn(ok ? "linear-gradient(#7ed957,#3f9e2f)" : "#cfc6b4"), padding: "8px 12px", fontSize: 14 }}>Starta</button></div>; })}</div>}
</div>
</div>}
{toast && <div key={toast.id} style={{ position: "absolute", top: 10, left: "50%", transform: "translateX(-50%)", background: "rgba(60,35,10,.9)", color: "#fff", fontWeight: 800, fontSize: 14, padding: "9px 14px", borderRadius: 14, zIndex: 6, maxWidth: "calc(100% - 130px)", textAlign: "center", pointerEvents: "none", animation: "sgPop .25s ease-out" }}>{toast.m}</div>}
</div>
<div style={{ display: "flex", justifyContent: "center", background: "linear-gradient(#fffaf0,#f1deb5)", borderTop: "3px solid #c99b5a", paddingBottom: "env(safe-area-inset-bottom)", zIndex: 3 }}>
{tabs.map(([t, ic, lb]) => <button key={t} type="button" onClick={() => { setTab(t); setSheet(null); if (t !== "farm") setMode({ m: "play" }); }} style={{ flex: 1, maxWidth: 200, border: "none", background: tab === t ? "rgba(255,207,58,.45)" : "transparent", padding: "7px 0 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 2, fontFamily: "inherit", fontWeight: 900, fontSize: 12, color: tab === t ? "#7a3a10" : "#8a6a3e", cursor: "pointer", position: "relative", borderRadius: "12px 12px 0 0" }}>
<div style={{ transform: tab === t ? "scale(1.12)" : undefined, transition: "transform .2s" }}><SgIcon k={ic} s={30} /></div>{lb}
{t === "order" && ready > 0 && <span style={{ position: "absolute", top: 4, right: "calc(50% - 26px)", background: "#e53935", color: "#fff", borderRadius: 9, minWidth: 18, height: 18, fontSize: 11, display: "grid", placeItems: "center", border: "2px solid #fff" }}>{ready}</span>}
</button>)}
</div>
</div>
);
}

function MenuArtSkord() {
  return (
    <svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true" style={{ display: "block" }}>
      <rect width="64" height="64" rx="16" fill="#8fd3f4" />
      <circle cx="50" cy="13" r="7" fill="#ffe066" />
      <path d="M0 34Q16 28 32 33T64 31V64H0Z" fill="#8cc46f" />
      <path d="M0 40H64V64H0Z" fill="#7cc35a" />
      <path d="M8 42V27L19 19L30 27V42Z" fill="#c8372d" />
      <path d="M5.5 28L19 17L32.5 28L30.5 30L19 21L7.5 30Z" fill="#7a2a22" />
      <path d="M15 42V33H23V42Z" fill="#fff" /><path d="M16.2 42V34.2H21.8V42Z" fill="#a82a22" />
      <rect x="34" y="40" width="24" height="16" rx="4" fill="#8b5a32" />
      <path d="M37 45H55M37 50H55" stroke="#6d4323" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M46 33C40.5 30 38 25 39 21.5C40 18.5 43.5 18 46 19C48.5 18 52 18.5 53 21.5C54 25 51.5 30 46 33Z" fill="#e3203a" />
      <path d="M46 20.5L42.5 17.5L45 17.6L44 15L46 16.8L48 15L47 17.6L49.5 17.5Z" fill="#2f9e44" />
      <circle cx="43.5" cy="23" r=".7" fill="#ffe38a" /><circle cx="48.5" cy="23" r=".7" fill="#ffe38a" /><circle cx="46" cy="27" r=".7" fill="#ffe38a" />
      <path d="M8 58C10 52 14 50 18 50C22 50 24 53 24 58Z" fill="#fffaf0" /><circle cx="10" cy="51" r="3" fill="#fffaf0" /><path d="M8 48.5q1-2 2-.5q1-2 2 0Z" fill="#e53935" />
    </svg>
  );
}

export type Pick = "menu" | "fjader" | "rav" | "lykt" | "skord";
export default function App({ pick, setPick, gameKey, top }: { pick: Pick; setPick: (p: Pick) => void; gameKey: number; top?: ReactNode }) {
  if (pick === "fjader") {
    return (
      <div style={{ position: "relative", width: "100%", height: "100vh", minHeight: 520 }}>
        <Fjaderflykt key={gameKey} />
        <button
          type="button"
          onClick={() => setPick("menu")}
          style={{
            position: "absolute",
            top: 10,
            left: 10,
            zIndex: 5,
            border: "none",
            borderRadius: 12,
            background: "rgba(255,255,255,0.92)",
            color: "#1d3b2a",
            fontSize: 15,
            fontWeight: 700,
            padding: "8px 12px",
          }}
        >
          Spel
        </button>
      </div>
    );
  }
  if (pick === "rav") {
    return (
      <div style={{ position: "relative", width: "100%", height: "100vh", minHeight: 520 }}>
        <Ravstigen key={gameKey} />
        <button
          type="button"
          onClick={() => setPick("menu")}
          style={{
            position: "absolute",
            top: 36,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 5,
            border: "none",
            borderRadius: 12,
            background: "rgba(255,255,255,0.92)",
            color: "#1d2b4a",
            fontSize: 15,
            fontWeight: 700,
            padding: "8px 12px",
          }}
        >
          Spel
        </button>
      </div>
    );
  }
  if (pick === "lykt") {
    return (
      <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, width: "100%", height: "100%", overflow: "hidden", touchAction: "none" }}>
        <Lyktdalen key={gameKey} onBack={() => setPick("menu")} />
      </div>
    );
  }
  if (pick === "skord") {
    return (
      <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, width: "100%", height: "100%", overflow: "hidden", touchAction: "none" }}>
        <Skordegarden key={gameKey} onBack={() => setPick("menu")} />
      </div>
    );
  }
  return (
    <div
      style={{
        position: "relative",
        overflow: "hidden",
        background: "transparent",
        padding: "18px 14px 22px",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
        boxSizing: "border-box",
        color: "#1d2b4a",
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 0,
          pointerEvents: "none",
          background: "linear-gradient(180deg,#6fb6ea 0%,#a9d8f5 38%,#f6d9a8 78%,#e9c48c 100%)",
        }}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMax slice"
        style={{ position: "fixed", left: 0, right: 0, bottom: 0, width: "100%", height: 260, pointerEvents: "none", zIndex: 0 }}
      >
        <circle cx="330" cy="70" r="46" fill="#ffd98a" opacity="0.35" />
        <circle cx="330" cy="70" r="26" fill="#ffe7a8" opacity="0.9" />
        <path d="M0 150 L60 95 L110 140 L170 80 L240 145 L300 105 L360 140 L400 115 V260 H0 Z" style={{ fill: "#6f93b8" }} opacity="0.75" />
        <path d="M0 180 Q80 140 170 172 T400 160 V260 H0 Z" fill="#5f8a62" opacity="0.8" />
        <path d="M0 215 Q120 185 230 210 T400 200 V260 H0 Z" fill="#3f6b45" />
        <path d="M20 214 L30 184 L40 214 Z M34 216 L46 178 L58 216 Z M340 210 L352 176 L364 210 Z M354 214 L364 186 L374 214 Z" fill="#2b4a33" />
      </svg>
      <div style={{ position: "relative", zIndex: 1, width: "100%", maxWidth: 440, margin: "0 auto" }}>
        {top}
        <div style={{ textAlign: "center", marginBottom: 14 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: "#1f3d5c", opacity: 0.85 }}>
            <span style={{ width: 22, height: 2, background: "#1f3d5c", opacity: 0.5, borderRadius: 2 }} />
            Fyra spel att välja mellan
            <span style={{ width: 22, height: 2, background: "#1f3d5c", opacity: 0.5, borderRadius: 2 }} />
          </div>
          <div style={{ fontSize: 32, fontWeight: 900, lineHeight: "38px", marginTop: 2, color: "#17324f", textShadow: "0 1px 0 rgba(255,255,255,0.6)" }}>Välj spel</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <MenuCard
            title="Fjäderflykt"
            tagline="Flyg mellan rören och slå ditt rekord."
            badges={["Flygspel", "Rekordjakt"]}
            accent="#d9741a"
            tint="#fdebd6"
            art={<MenuArtFjader />}
            onClick={() => setPick("fjader")}
          />
          <MenuCard
            title="Rävstigen"
            tagline="Hoppa, spring och samla mynt genom 100 nivåer."
            badges={["Plattform", "100 nivåer"]}
            accent="#c4532a"
            tint="#fbe3d8"
            art={<MenuArtRav />}
            onClick={() => setPick("rav")}
          />
          <MenuCard
            title="Lyktdalen"
            tagline="Hugg ved, fiska, smid och kämpa i ett 3D-äventyr."
            badges={["Äventyr · 3D", "Uppdrag"]}
            accent="#2f5a3a"
            tint="#dfeadb"
            art={<MenuArtLykt />}
            onClick={() => setPick("lykt")}
          />
          <MenuCard
            title="Skördegården"
            tagline="Matcha bär och grödor, bygg din gård och leverera beställningar."
            badges={["Pussel · Gård", "36 nivåer"]}
            accent="#c8372d"
            tint="#fde6dc"
            art={<MenuArtSkord />}
            onClick={() => setPick("skord")}
          />
        </div>
        <div style={{ textAlign: "center", fontSize: 12.5, color: "#2a4360", marginTop: 14, fontWeight: 700 }}>
          Tryck på ett spel för att börja
        </div>
      </div>
    </div>
  );
}


