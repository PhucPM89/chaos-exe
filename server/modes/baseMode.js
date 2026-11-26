import RAPIER_MOD from '@dimforge/rapier3d-compat';
import { WORLD } from '../../shared/constants.js';

export const RAPIER = RAPIER_MOD;
let rapierReady = false;

export async function initPhysics() {
  if (!rapierReady) {
    await RAPIER.init();
    rapierReady = true;
  }
}

export const S = 1 / 40; // 40 server px = 1 physics meter
export const HALF_W = (WORLD.WIDTH * S) / 2;
export const HALF_H = (WORLD.HEIGHT * S) / 2;

export function toPhysXZ(sx, sy) {
  return { x: sx * S - HALF_W, z: sy * S - HALF_H };
}

export function fromPhysXZ(wx, wz) {
  return { x: (wx + HALF_W) / S, y: (wz + HALF_H) / S };
}

export function toPhysXY(sx, sy) {
  return { x: sx * S - HALF_W, y: (WORLD.HEIGHT - sy) * S };
}

export function fromPhysXY(wx, wy) {
  return { x: (wx + HALF_W) / S, y: WORLD.HEIGHT - wy / S };
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function round1(val) {
  return Math.round(val * 10) / 10;
}

export function steerTopDownBody(rb, dirX, dirZ, maxSpeed, maxAccel, dt) {
  const len = Math.hypot(dirX, dirZ);
  const targetVx = len > 0 ? (dirX / len) * maxSpeed : 0;
  const targetVz = len > 0 ? (dirZ / len) * maxSpeed : 0;
  const vel = rb.linvel();
  const curSpd = Math.hypot(vel.x, vel.z);
  const dvx = targetVx - vel.x;
  const dvz = targetVz - vel.z;
  const dvLen = Math.hypot(dvx, dvz);
  if (dvLen < 0.001) return;
  const brakeScale = curSpd > maxSpeed * 1.15 ? 0.55 : 1;
  const maxDv = maxAccel * brakeScale * dt;
  const scale = dvLen > maxDv ? maxDv / dvLen : 1;
  const mass = rb.mass();
  rb.applyImpulse({ x: dvx * scale * mass, y: 0, z: dvz * scale * mass }, true);
}

export function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function circleRectCollide(cx, cy, cr, rx, ry, rw, rh) {
  const closestX = clamp(cx, rx, rx + rw);
  const closestY = clamp(cy, ry, ry + rh);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < cr * cr;
}

export function resolveCircleRect(entity, rect) {
  const closestX = clamp(entity.x, rect.x, rect.x + rect.w);
  const closestY = clamp(entity.y, rect.y, rect.y + rect.h);
  const dx = entity.x - closestX;
  const dy = entity.y - closestY;
  const d2 = dx * dx + dy * dy;
  if (d2 >= entity.r * entity.r) return false;

  if (d2 === 0) {
    const left = entity.x - rect.x;
    const right = rect.x + rect.w - entity.x;
    const top = entity.y - rect.y;
    const bottom = rect.y + rect.h - entity.y;
    const m = Math.min(left, right, top, bottom);
    if (m === left) entity.x = rect.x - entity.r;
    else if (m === right) entity.x = rect.x + rect.w + entity.r;
    else if (m === top) entity.y = rect.y - entity.r;
    else entity.y = rect.y + rect.h + entity.r;
    return true;
  }

  const d = Math.sqrt(d2);
  const overlap = entity.r - d;
  entity.x += (dx / d) * overlap;
  entity.y += (dy / d) * overlap;
  return true;
}

export function addStaticWallXZ(world, rect, height = 2.0, friction = 0.2, restitution = 0.4) {
  const pos = toPhysXZ(rect.x + rect.w / 2, rect.y + rect.h / 2);
  const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, height / 2, pos.z));
  const col = RAPIER.ColliderDesc.cuboid((rect.w * S) / 2, height / 2, (rect.h * S) / 2)
    .setFriction(friction)
    .setRestitution(restitution);
  world.createCollider(col, rb);
  return rb;
}

export function addArenaBoundaryWalls(world) {
  const thickness = 2.0;
  const h = 3.0;
  const specs = [
    [0, 1.5, -HALF_H - thickness / 2, HALF_W + thickness, h / 2, thickness / 2],
    [0, 1.5, HALF_H + thickness / 2, HALF_W + thickness, h / 2, thickness / 2],
    [-HALF_W - thickness / 2, 1.5, 0, thickness / 2, h / 2, HALF_H + thickness],
    [HALF_W + thickness / 2, 1.5, 0, thickness / 2, h / 2, HALF_H + thickness],
  ];
  for (const [x, y, z, hx, hy, hz] of specs) {
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setRestitution(0.4).setFriction(0.1), rb);
  }
}

export function createTopDownPlayerBody(world, sx, sy, radiusPx = 18, damping = 7.5) {
  const pos = toPhysXZ(sx, sy);
  const rb = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, 0.5, pos.z)
      .setLinearDamping(damping)
      .lockRotations()
      .enabledTranslations(true, false, true)
  );
  const col = RAPIER.ColliderDesc.ball(radiusPx * S)
    .setRestitution(0.35)
    .setFriction(0.1)
    .setDensity(1.5);
  world.createCollider(col, rb);
  return rb;
}

export function getPlayerScale(player, glitchId, leaderId) {
  let scale = 1;
  if (glitchId === 'TINY_CHAOS') scale *= 0.78;
  if (glitchId === 'BIG_LEADER' && player.id === leaderId) scale *= 1.35;
  return scale;
}

export function getSpeedMult(glitchId) {
  return glitchId === 'TURBO' ? 1.25 : 1;
}

export function getFriction(glitchId) {
  return glitchId === 'SLIPPERY' ? 0.96 : 0.82;
}

export class BaseMode {
  constructor(room, durationSec) {
    this.room = room;
    this.duration = durationSec;
    this.elapsed = 0;
    this.phase = 1;
    this.events = [];
    this.scores = new Map();
    this.stats = new Map();
    for (const p of room.players.values()) {
      this.scores.set(p.id, 0);
      this.stats.set(p.id, { kills: 0, deaths: 0, goals: 0, mistakes: 0 });
    }
  }

  addScore(playerId, delta) {
    if (!this.scores.has(playerId)) return;
    this.scores.set(playerId, Math.max(0, Math.round(this.scores.get(playerId) + delta)));
  }

  pushEvent(type, payload = {}) {
    this.events.push({ type, ...payload });
  }

  consumeEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  updatePhase() {
    const ratio = this.elapsed / this.duration;
    const prev = this.phase;
    if (ratio >= 0.72) this.phase = 3;
    else if (ratio >= 0.36) this.phase = 2;
    else this.phase = 1;
    if (this.phase !== prev) {
      const msg =
        this.phase === 2
          ? 'GIAI ĐOẠN 2: BIẾN CỐ KÍCH HOẠT!'
          : 'GIAI ĐOẠN 3: OVERTIME — ĐIỂM x2!';
      this.pushEvent('banner', { text: msg, phase: this.phase });
    }
  }

  handleGhostInput(state, input, dt) {
    const speed = 340;
    let dx = 0;
    let dy = 0;
    if (input.left) dx -= 1;
    if (input.right) dx += 1;
    if (input.up) dy -= 1;
    if (input.down) dy += 1;
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      state.ghostX = clamp((state.ghostX ?? state.x) + (dx / len) * speed * dt, 24, WORLD.WIDTH - 24);
      state.ghostY = clamp((state.ghostY ?? state.y) + (dy / len) * speed * dt, 24, WORLD.HEIGHT - 24);
    } else if (input.mouseX != null && input.mouseY != null) {
      const gx = state.ghostX ?? state.x;
      const gy = state.ghostY ?? state.y;
      state.ghostX = clamp(gx + (input.mouseX - gx) * Math.min(1, dt * 8), 24, WORLD.WIDTH - 24);
      state.ghostY = clamp(gy + (input.mouseY - gy) * Math.min(1, dt * 8), 24, WORLD.HEIGHT - 24);
    }

    state.ghostCd = Math.max(0, (state.ghostCd || 0) - dt);
    if ((input.action || input.dash) && state.ghostCd <= 0) {
      state.ghostCd = 3.5;
      return { x: state.ghostX ?? state.x, y: state.ghostY ?? state.y };
    }
    return null;
  }

  applyGhostPulse(origin, actorId, targets, radius = 140, force = 260) {
    this.pushEvent('ghostPulse', { x: origin.x, y: origin.y, actorId });
    for (const t of targets) {
      if (!t.alive || t.id === actorId) continue;
      const d = dist(origin.x, origin.y, t.x, t.y);
      if (d < radius && d > 0.1) {
        const push = (1 - d / radius) * force;
        const nx = (t.x - origin.x) / d;
        const ny = (t.y - origin.y) / d;
        if (t.rb) {
          t.rb.applyImpulse({ x: nx * push * 0.045, y: 0, z: ny * push * 0.045 }, true);
        } else {
          t.vx += nx * push;
          t.vy += ny * push;
        }
        t.blurredUntil = Math.max(t.blurredUntil || 0, this.elapsed + 1.2);
      }
    }
  }
}
