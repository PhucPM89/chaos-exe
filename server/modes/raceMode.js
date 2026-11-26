import { RACE_TRAPS, WORLD } from '../../shared/constants.js';
import {
  BaseMode,
  clamp,
  dist,
  fromPhysXY,
  getPlayerScale,
  getSpeedMult,
  RAPIER,
  round1,
  S,
  toPhysXY,
} from './baseMode.js';

const BASE_PLATFORMS = [
  { x: 45, y: 790, w: 230, h: 32, kind: 'solid' },
  { x: 1525, y: 790, w: 230, h: 32, kind: 'solid' },
  { x: 700, y: 840, w: 400, h: 28, kind: 'solid' },
  { x: 410, y: 690, w: 185, h: 24, kind: 'solid' },
  { x: 1205, y: 690, w: 185, h: 24, kind: 'solid' },
  { x: 810, y: 540, w: 180, h: 22, kind: 'solid' },
];

const START_POS = { x: 135, y: 740 };
const GOAL_POS = { x: 1645, y: 740, r: 38 };

export class RaceMode extends BaseMode {
  constructor(room, durationSec) {
    super(room, durationSec);
    this.goal = GOAL_POS;
    this.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
    this.platformMap = new Map(); // colliderHandle -> kind

    for (const pl of BASE_PLATFORMS) {
      this.createPlatformCollider(pl);
    }
    // Side walls so runners stay in bounds
    for (const wx of [-(WORLD.WIDTH * S) / 2 - 0.5, (WORLD.WIDTH * S) / 2 + 0.5]) {
      const rb = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(wx, 14, 0));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 18, 2), rb);
    }

    this.subPhase = 'BUILD';
    this.heat = 1;
    this.maxHeats = Math.max(4, Math.round(durationSec / 40));
    this.subTimer = 11;
    this.traps = [];
    this.projectiles = [];
    this.nextProjId = 1;
    this.trapToolFor = new Map();
    this.placedThisHeat = new Set();
    this.players = new Map();
    this.finishOrder = [];
    this.trapKillsThisHeat = [];

    let idx = 0;
    for (const p of room.players.values()) {
      const sx = 95 + (idx % 4) * 34;
      idx++;
      const st3 = toPhysXY(sx, START_POS.y);
      const rb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(st3.x, st3.y, 0)
          .lockRotations()
          .enabledTranslations(true, true, false)
      );
      const col = this.world.createCollider(
        RAPIER.ColliderDesc.ball(14 * S).setFriction(0.0).setRestitution(0.1).setDensity(1.5),
        rb
      );
      this.players.set(p.id, {
        id: p.id,
        rb,
        colHandle: col.handle,
        x: sx,
        y: START_POS.y,
        vx: 0,
        vy: 0,
        onGround: true,
        coyoteTimer: 0,
        jumpBufferTimer: 0,
        r: 14,
        jumpsLeft: 2,
        alive: true,
        finished: false,
        ghostX: START_POS.x,
        ghostY: START_POS.y,
        ghostCd: 0,
        blurredUntil: 0,
        jumpWasDown: false,
      });
    }
    this.assignBuildTools();
  }

  createPlatformCollider(rect) {
    const pos = toPhysXY(rect.x + rect.w / 2, rect.y + rect.h / 2);
    const rb = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, 0));
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid((rect.w * S) / 2, (rect.h * S) / 2, 1.0)
        .setFriction(rect.kind === 'ice' ? 0.02 : 0.4)
        .setRestitution(0.05),
      rb
    );
    this.platformMap.set(col.handle, rect.kind);
  }

  assignBuildTools() {
    this.placedThisHeat.clear();
    this.trapKillsThisHeat = [];
    this.finishOrder = [];
    this.projectiles = [];
    for (const p of this.room.players.values()) {
      const pool = this.heat === 1 ? RACE_TRAPS.filter((t) => t.id !== 'saw') : RACE_TRAPS;
      const tool = pool[Math.floor(Math.random() * pool.length)];
      this.trapToolFor.set(p.id, tool);
    }
  }

  startRunHeat() {
    this.subPhase = 'RUN';
    this.subTimer = 28;
    for (const ps of this.players.values()) {
      const sx = START_POS.x + (Math.random() * 24 - 12);
      const st3 = toPhysXY(sx, START_POS.y);
      ps.rb.setEnabled(true);
      ps.rb.setTranslation({ x: st3.x, y: st3.y, z: 0 }, true);
      ps.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      ps.x = sx;
      ps.y = START_POS.y;
      ps.alive = true;
      ps.finished = false;
      ps.jumpsLeft = 2;
    }
    this.pushEvent('banner', { text: `LƯỢT ${this.heat}/${this.maxHeats}: CHẠY VỀ ĐÍCH!` });
  }

  placeTrap(playerId, x, y) {
    if (this.subPhase !== 'BUILD') return;
    if (this.placedThisHeat.has(playerId)) return;
    const tool = this.trapToolFor.get(playerId);
    if (!tool) return;

    const px = clamp(Math.round(x / 20) * 20, 260, WORLD.WIDTH - 340);
    const py = clamp(Math.round(y / 20) * 20, 180, WORLD.HEIGHT - 140);
    if (dist(px, py, START_POS.x, START_POS.y) < 130 || dist(px, py, GOAL_POS.x, GOAL_POS.y) < 130) {
      this.pushEvent('banner', { text: 'KHÔNG THỂ ĐẶT SÁT ĐIỂM XUẤT PHÁT / ĐÍCH!' });
      return;
    }

    const trap = {
      id: `${this.heat}_${playerId}`,
      ownerId: playerId,
      kind: tool.id,
      x: px,
      y: py,
      w: tool.id === 'saw' ? 50 : tool.id === 'turret' ? 44 : 145,
      h: tool.id === 'saw' ? 50 : tool.id === 'turret' ? 44 : 24,
      fireCd: 1.0,
      dir: px > WORLD.WIDTH / 2 ? -1 : 1,
    };
    this.traps.push(trap);
    if (['platform', 'ice', 'boost', 'bounce'].includes(trap.kind)) {
      this.createPlatformCollider(trap);
    }
    this.placedThisHeat.add(playerId);
    this.pushEvent('trapPlace', { x: px, y: py, kind: tool.id });
  }

  handleAction(playerId, payload) {
    if (payload?.type === 'placeTrap') {
      this.placeTrap(playerId, payload.x, payload.y);
    }
  }

  finishHeat() {
    const mult = this.phase === 3 ? 2 : 1;
    if (this.finishOrder.length > 0) {
      for (const tk of this.trapKillsThisHeat) {
        this.addScore(tk.killerId, 25 * mult);
      }
    } else {
      this.pushEvent('banner', { text: 'KHÔNG AI VỀ ĐÍCH — HỦY ĐIỂM BẪY!' });
    }

    if (this.heat < this.maxHeats) {
      this.heat++;
      this.subPhase = 'BUILD';
      this.subTimer = 11;
      let idx = 0;
      for (const ps of this.players.values()) {
        const sx = 65 + (idx % 4) * 32;
        idx++;
        const st3 = toPhysXY(sx, START_POS.y);
        ps.rb.setEnabled(true);
        ps.rb.setTranslation({ x: st3.x, y: st3.y, z: 0 }, true);
        ps.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        ps.x = sx;
        ps.y = START_POS.y;
        ps.alive = true;
        ps.finished = false;
      }
      this.assignBuildTools();
      this.pushEvent('banner', { text: `LƯỢT ${this.heat}: ĐẶT BẪY LÊN BẢN ĐỒ!` });
    } else {
      this.elapsed = this.duration;
    }
  }

  killRunner(ps, killerId = null) {
    if (!ps.alive || ps.finished) return;
    ps.alive = false;
    ps.rb.setEnabled(false);
    ps.ghostX = ps.x;
    ps.ghostY = clamp(ps.y, 100, WORLD.HEIGHT - 80);
    const st = this.stats.get(ps.id);
    if (st) st.deaths++;
    if (killerId && killerId !== ps.id) {
      this.trapKillsThisHeat.push({ killerId });
      const ks = this.stats.get(killerId);
      if (ks) ks.kills++;
    }
    this.pushEvent('hit', { x: ps.x, y: ps.y, targetId: ps.id });
  }

  update(dt, inputs) {
    this.elapsed += dt;
    this.updatePhase();
    this.subTimer -= dt;

    if (this.subPhase === 'BUILD') {
      for (const p of this.room.players.values()) {
        if (p.isBot && !this.placedThisHeat.has(p.id) && this.subTimer < 9) {
          this.placeTrap(p.id, 380 + Math.random() * (WORLD.WIDTH - 760), 440 + Math.random() * 360);
        }
      }
      if (this.subTimer <= 0 || this.placedThisHeat.size >= this.players.size) {
        this.startRunHeat();
      }
      return;
    }

    const glitch = this.room.activeGlitch.id;
    const leaderId = this.room.getLeaderId();
    const speedMult = getSpeedMult(glitch);

    // Turrets fire
    for (const tr of this.traps) {
      if (tr.kind === 'turret') {
        tr.fireCd -= dt;
        if (tr.fireCd <= 0) {
          tr.fireCd = 1.8;
          this.projectiles.push({
            id: this.nextProjId++,
            x: tr.x + tr.w / 2,
            y: tr.y + tr.h / 2,
            vx: tr.dir * 420,
            r: 9,
            ownerId: tr.ownerId,
            life: 4.0,
          });
        }
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      if (pr.life <= 0 || pr.x < 0 || pr.x > WORLD.WIDTH) {
        this.projectiles.splice(i, 1);
      }
    }

    for (const [id, ps] of this.players.entries()) {
      const rp = this.room.players.get(id);
      const input = inputs.get(id) || {};
      ps.r = 14 * getPlayerScale(rp, glitch, leaderId);

      if (!ps.alive || ps.finished) {
        const pulse = this.handleGhostInput(ps, input, dt);
        if (pulse) {
          this.pushEvent('ghostPulse', { x: pulse.x, y: pulse.y, actorId: id });
          for (const other of this.players.values()) {
            if (!other.alive || other.finished || other.id === id) continue;
            const d = dist(pulse.x, pulse.y, other.x, other.y);
            if (d < 130 && d > 0.1) {
              other.rb.applyImpulse({ x: ((other.x - pulse.x) / d) * 4, y: 2.5, z: 0 }, true);
            }
          }
        }
        continue;
      }

      const pos = ps.rb.translation();
      const vel = ps.rb.linvel();

      // Ground raycast check with 120ms Coyote Time & 120ms Jump Buffer
      const groundRay = new RAPIER.Ray({ x: pos.x, y: pos.y, z: 0 }, { x: 0, y: -1, z: 0 });
      const groundHit = this.world.castRay(groundRay, ps.r * S + 0.14, true, undefined, undefined, undefined, ps.rb);
      ps.onGround = Boolean(groundHit && vel.y <= 0.6);
      ps.vx = vel.x;
      ps.vy = vel.y;
      ps.coyoteTimer = ps.onGround ? 0.12 : Math.max(0, (ps.coyoteTimer || 0) - dt);

      let onIce = glitch === 'SLIPPERY';
      if (groundHit && vel.y <= 0.5) {
        ps.jumpsLeft = 2;
        const kind = this.platformMap.get(groundHit.collider.handle);
        if (kind === 'ice') onIce = true;
        if (kind === 'boost') {
          ps.rb.setLinvel({ x: Math.min(12, vel.x + 16 * dt), y: vel.y, z: 0 }, true);
        }
        if (kind === 'bounce') {
          ps.rb.setLinvel({ x: vel.x, y: 19.2, z: 0 }, true);
          ps.jumpsLeft = 1;
          this.pushEvent('jump', { x: ps.x, y: ps.y });
        }
      }

      const maxVx = 10.6 * speedMult;
      let targetVx = vel.x;
      if (input.left) targetVx -= (onIce ? 16 : 56) * dt;
      else if (input.right) targetVx += (onIce ? 16 : 56) * dt;
      else targetVx *= Math.pow(onIce ? 0.94 : 0.72, dt * 30);
      targetVx = clamp(targetVx, -maxVx, maxVx);

      let nextVy = vel.y;
      const jumpPressed = Boolean(input.up || input.dash);
      if (jumpPressed && !ps.jumpWasDown) {
        ps.jumpBufferTimer = 0.12;
      } else {
        ps.jumpBufferTimer = Math.max(0, (ps.jumpBufferTimer || 0) - dt);
      }
      ps.jumpWasDown = jumpPressed;

      if (ps.jumpBufferTimer > 0 && (ps.coyoteTimer > 0 || ps.jumpsLeft > 0)) {
        nextVy = 14.2;
        ps.jumpBufferTimer = 0;
        if (ps.coyoteTimer > 0) {
          ps.coyoteTimer = 0;
          ps.jumpsLeft = 1;
        } else {
          ps.jumpsLeft = Math.max(0, ps.jumpsLeft - 1);
        }
        this.pushEvent('jump', { x: ps.x, y: ps.y });
      }

      ps.rb.setLinvel({ x: targetVx, y: nextVy, z: 0 }, true);
    }

    this.world.timestep = dt;
    this.world.step();

    for (const [id, ps] of this.players.entries()) {
      if (!ps.alive || ps.finished) continue;
      const t = ps.rb.translation();
      const p2 = fromPhysXY(t.x, t.y);
      ps.x = p2.x;
      ps.y = p2.y;

      if (ps.y > WORLD.HEIGHT - 22) {
        this.killRunner(ps, null);
        continue;
      }
      for (const tr of this.traps) {
        if (tr.kind === 'saw' && dist(ps.x, ps.y, tr.x + tr.w / 2, tr.y + tr.h / 2) < ps.r + tr.w * 0.44) {
          this.killRunner(ps, tr.ownerId);
          break;
        }
      }
      if (!ps.alive) continue;

      for (const pr of this.projectiles) {
        if (dist(ps.x, ps.y, pr.x, pr.y) < ps.r + pr.r) {
          this.killRunner(ps, pr.ownerId);
          break;
        }
      }
      if (!ps.alive) continue;

      if (dist(ps.x, ps.y, GOAL_POS.x, GOAL_POS.y) < ps.r + GOAL_POS.r) {
        ps.finished = true;
        ps.rb.setEnabled(false);
        this.finishOrder.push(id);
        const mult = this.phase === 3 ? 2 : 1;
        const firstBonus = this.finishOrder.length === 1 ? 30 : 0;
        this.addScore(id, (100 + firstBonus) * mult);
        const st = this.stats.get(id);
        if (st) st.goals++;
        const rp = this.room.players.get(id);
        this.pushEvent('goal', { x: GOAL_POS.x, y: GOAL_POS.y, name: rp?.name });
      }
    }

    const allDone = Array.from(this.players.values()).every((ps) => !ps.alive || ps.finished);
    if (allDone || this.subTimer <= 0) {
      this.finishHeat();
    }
  }

  getSnapshotFor(playerId) {
    return {
      mode: 'race',
      elapsed: this.elapsed,
      duration: this.duration,
      phase: this.phase,
      subPhase: this.subPhase,
      subTimer: Math.max(0, this.subTimer),
      heat: this.heat,
      maxHeats: this.maxHeats,
      platforms: BASE_PLATFORMS,
      traps: this.traps,
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        x: round1(p.x),
        y: round1(p.y),
        vx: p.vx,
        r: p.r,
      })),
      start: START_POS,
      goal: GOAL_POS,
      buildTool: this.trapToolFor.get(playerId) || null,
      hasPlaced: this.placedThisHeat.has(playerId),
      players: Array.from(this.players.values()).map((ps) => {
        const rp = this.room.players.get(ps.id);
        return {
          id: ps.id,
          name: rp?.name,
          color: rp?.color,
          character: rp?.character,
          x: round1(ps.x),
          y: round1(ps.y),
          vx: Number((ps.vx || 0).toFixed(2)),
          vy: Number((ps.vy || 0).toFixed(2)),
          onGround: Boolean(ps.onGround),
          r: round1(ps.r),
          alive: ps.alive,
          finished: ps.finished,
          ghostX: round1(ps.ghostX),
          ghostY: round1(ps.ghostY),
          ghostCd: Number(ps.ghostCd.toFixed(1)),
          blurred: (ps.blurredUntil || 0) > this.elapsed,
          score: this.scores.get(ps.id) || 0,
        };
      }),
    };
  }
}
