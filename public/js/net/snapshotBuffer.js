const MAX_BUFFER = 12;
const INTERP_DELAY_MS = 28;
const MAX_EXTRAP_SEC = 0.028;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let diff = (b || 0) - (a || 0);
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return (a || 0) + diff * t;
}

export class SnapshotBuffer {
  constructor() {
    this.frames = [];
    this.clockOffsetMs = null;
    this.lastMode = null;
    this.lastElapsed = -1;
  }

  reset() {
    this.frames.length = 0;
    this.clockOffsetMs = null;
    this.lastMode = null;
    this.lastElapsed = -1;
  }

  push(snap) {
    if (!snap) return;
    const now = performance.now();
    const serverMs = (snap.elapsed || 0) * 1000;

    if (this.lastMode !== snap.mode || serverMs + 50 < this.lastElapsed) {
      this.frames.length = 0;
      this.clockOffsetMs = null;
    }
    this.lastMode = snap.mode;
    this.lastElapsed = serverMs;

    const measuredOffset = serverMs - now;
    if (this.clockOffsetMs === null || Math.abs(measuredOffset - this.clockOffsetMs) > 250) {
      this.clockOffsetMs = measuredOffset;
    } else {
      // Smooth PLL prevents burst jitter from wobbling the render clock
      this.clockOffsetMs = this.clockOffsetMs * 0.92 + measuredOffset * 0.08;
    }

    this.frames.push({ serverMs, snap });
    if (this.frames.length > MAX_BUFFER) {
      this.frames.shift();
    }
  }

  sample(now = performance.now()) {
    const n = this.frames.length;
    if (n === 0) return null;
    if (n === 1 || this.clockOffsetMs === null) return this.frames[n - 1].snap;

    const targetMs = now + this.clockOffsetMs - INTERP_DELAY_MS;
    if (targetMs <= this.frames[0].serverMs) {
      return this.frames[0].snap;
    }

    const latest = this.frames[n - 1];
    if (targetMs >= latest.serverMs) {
      const extraSec = Math.min(MAX_EXTRAP_SEC, (targetMs - latest.serverMs) / 1000);
      return this.extrapolate(latest.snap, extraSec);
    }

    for (let i = 0; i < n - 1; i++) {
      const a = this.frames[i];
      const b = this.frames[i + 1];
      if (targetMs >= a.serverMs && targetMs <= b.serverMs) {
        const span = Math.max(1, b.serverMs - a.serverMs);
        const alpha = Math.max(0, Math.min(1, (targetMs - a.serverMs) / span));
        return this.interpolate(a.snap, b.snap, alpha, span / 1000);
      }
    }
    return latest.snap;
  }

  extrapolate(snap, dt) {
    if (dt <= 0.0005) return snap;
    const isTopDownXZ = snap.mode !== 'race';
    const pxScale = isTopDownXZ ? 40 : 40; // velocity scaling for Arena vs m/s modes
    return {
      ...snap,
      players: (snap.players || []).map((p) => {
        if (!p.alive && snap.mode !== 'heist') return p;
        // arena sends vx/vy in px/s, heist/stealth/race send vx/(vy|vz) in m/s
        const speedToPx = snap.mode === 'arena' ? 1 : pxScale;
        const vxPx = (p.vx || 0) * speedToPx;
        const vyPx = (snap.mode === 'race' ? -(p.vy || 0) : snap.mode === 'arena' ? p.vy || 0 : p.vz || 0) * speedToPx;
        return {
          ...p,
          x: p.x + vxPx * dt,
          y: p.y + vyPx * dt,
        };
      }),
      bullets: snap.bullets
        ? snap.bullets.map((b) => ({
            ...b,
            x: b.x + (b.vx || 0) * dt,
            y: b.y + (b.vy || 0) * dt,
          }))
        : undefined,
      projectiles: snap.projectiles
        ? snap.projectiles.map((pr) => ({
            ...pr,
            x: pr.x + (pr.vx || 0) * dt,
          }))
        : undefined,
      npcs: snap.npcs
        ? snap.npcs.map((n) => ({
            ...n,
            x: n.x + (n.vx || 0) * 40 * dt,
            y: n.y + (n.vz || 0) * 40 * dt,
          }))
        : undefined,
    };
  }

  interpolate(a, b, t, spanSec) {
    const mapAPlayers = new Map((a.players || []).map((p) => [p.id, p]));
    const players = (b.players || []).map((pb) => {
      const pa = mapAPlayers.get(pb.id);
      if (!pa || Math.hypot(pb.x - pa.x, pb.y - pa.y) > 220) return pb;
      return {
        ...pb,
        x: lerp(pa.x, pb.x, t),
        y: lerp(pa.y, pb.y, t),
        ghostX: pa.ghostX != null && pb.ghostX != null ? lerp(pa.ghostX, pb.ghostX, t) : pb.ghostX,
        ghostY: pa.ghostY != null && pb.ghostY != null ? lerp(pa.ghostY, pb.ghostY, t) : pb.ghostY,
        angle: pb.angle != null ? lerpAngle(pa.angle, pb.angle, t) : pb.angle,
      };
    });

    let bullets = b.bullets;
    if (b.bullets && a.bullets) {
      const mapABullets = new Map(a.bullets.filter((x) => x.id != null).map((x) => [x.id, x]));
      bullets = b.bullets.map((bb) => {
        const ba = bb.id != null ? mapABullets.get(bb.id) : null;
        if (ba && Math.hypot(bb.x - ba.x, bb.y - ba.y) < 180) {
          return { ...bb, x: lerp(ba.x, bb.x, t), y: lerp(ba.y, bb.y, t) };
        }
        // Back-step newborn bullet smoothly instead of popping ahead
        const stepBack = (1 - t) * spanSec;
        return { ...bb, x: bb.x - (bb.vx || 0) * stepBack, y: bb.y - (bb.vy || 0) * stepBack };
      });
    }

    let projectiles = b.projectiles;
    if (b.projectiles && a.projectiles) {
      const mapAProj = new Map(a.projectiles.filter((x) => x.id != null).map((x) => [x.id, x]));
      projectiles = b.projectiles.map((pb) => {
        const pa = pb.id != null ? mapAProj.get(pb.id) : null;
        if (!pa) return pb;
        return { ...pb, x: lerp(pa.x, pb.x, t), y: lerp(pa.y, pb.y, t) };
      });
    }

    let npcs = b.npcs;
    if (b.npcs && a.npcs) {
      const mapANpc = new Map(a.npcs.map((n) => [n.id, n]));
      npcs = b.npcs.map((nb) => {
        const na = mapANpc.get(nb.id);
        if (!na) return nb;
        return { ...nb, x: lerp(na.x, nb.x, t), y: lerp(na.y, nb.y, t) };
      });
    }

    let crates = b.crates;
    if (b.crates && a.crates) {
      crates = b.crates.map((cb, idx) => {
        const ca = a.crates[idx];
        if (!ca) return cb;
        return {
          ...cb,
          x: lerp(ca.x, cb.x, t),
          y: lerp(ca.y, cb.y, t),
          rotY: lerpAngle(ca.rotY || 0, cb.rotY || 0, t),
        };
      });
    }

    let cores = b.cores;
    if (b.cores && a.cores) {
      const mapACore = new Map(a.cores.filter((c) => c.id != null).map((c) => [c.id, c]));
      cores = b.cores.map((cb) => {
        const ca = cb.id != null ? mapACore.get(cb.id) : null;
        if (!ca) return cb;
        return { ...cb, x: lerp(ca.x, cb.x, t), y: lerp(ca.y, cb.y, t) };
      });
    }

    return {
      ...b,
      players,
      bullets,
      projectiles,
      npcs,
      crates,
      cores,
    };
  }
}
