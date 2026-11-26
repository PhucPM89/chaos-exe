import { WORLD } from '../../shared/constants.js';
import {
  addArenaBoundaryWalls,
  addStaticWallXZ,
  BaseMode,
  clamp,
  createTopDownPlayerBody,
  dist,
  fromPhysXZ,
  getPlayerScale,
  getSpeedMult,
  RAPIER,
  round1,
  steerTopDownBody,
} from './baseMode.js';

const HEIST_WALLS = [
  { x: 620, y: 310, w: 44, h: 150 },
  { x: 1136, y: 310, w: 44, h: 150 },
  { x: 620, y: 600, w: 44, h: 150 },
  { x: 1136, y: 600, w: 44, h: 150 },
];

const BASE_SPOTS = [
  { x: 145, y: 145 },
  { x: WORLD.WIDTH - 145, y: 145 },
  { x: 145, y: WORLD.HEIGHT - 145 },
  { x: WORLD.WIDTH - 145, y: WORLD.HEIGHT - 145 },
  { x: WORLD.WIDTH / 2, y: 115 },
  { x: WORLD.WIDTH / 2, y: WORLD.HEIGHT - 115 },
  { x: 140, y: WORLD.HEIGHT / 2 },
  { x: WORLD.WIDTH - 140, y: WORLD.HEIGHT / 2 },
];

export class HeistMode extends BaseMode {
  constructor(room, durationSec) {
    super(room, durationSec);
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    addArenaBoundaryWalls(this.world);
    this.wallBodies = HEIST_WALLS.map((w) => addStaticWallXZ(this.world, w, 1.8, 0.1, 0.35));

    this.players = new Map();
    this.bases = new Map();
    this.cores = [];
    this.spawnTimer = 1.0;
    this.nextCoreId = 1;

    let idx = 0;
    for (const p of room.players.values()) {
      const spot = BASE_SPOTS[idx % BASE_SPOTS.length];
      idx++;
      this.bases.set(p.id, {
        ownerId: p.id,
        x: spot.x,
        y: spot.y,
        r: 56,
        banked: [],
        stealLockUntil: 0,
      });
      const rb = createTopDownPlayerBody(this.world, spot.x, spot.y, 15, 2.5);
      this.players.set(p.id, {
        id: p.id,
        rb,
        x: spot.x,
        y: spot.y,
        r: 15,
        alive: true,
        stunUntil: 0,
        pushCd: 0,
        carrying: [],
        blurredUntil: 0,
      });
    }

    for (let i = 0; i < 8; i++) this.spawnCore();
  }

  spawnCore() {
    if (this.cores.length >= 18) return;
    const roll = Math.random();
    let kind = 'BLUE';
    let value = 15;
    if (this.phase === 3 && roll < 0.28) {
      kind = 'DIAMOND';
      value = 75;
    } else if (roll < 0.22) {
      kind = 'BOMB';
      value = 0;
    } else if (roll < 0.5) {
      kind = 'GOLD';
      value = 40;
    }
    this.cores.push({
      id: this.nextCoreId++,
      x: WORLD.WIDTH / 2 + (Math.random() * 440 - 220),
      y: WORLD.HEIGHT / 2 + (Math.random() * 340 - 170),
      kind,
      value,
      r: 13,
      bombTimer: kind === 'BOMB' ? 8.0 : 0,
    });
  }

  syncBankScores() {
    for (const [pid, base] of this.bases.entries()) {
      this.scores.set(pid, base.banked.reduce((a, b) => a + b, 0));
    }
  }

  explodeBomb(x, y, holderId = null) {
    this.pushEvent('explosion', { x, y, r: 120, color: '#ff4d6d' });
    for (const ps of this.players.values()) {
      const d = dist(x, y, ps.x, ps.y);
      if (d < 120 || ps.id === holderId) {
        ps.stunUntil = this.elapsed + 1.8;
        if (d > 0.1) {
          ps.rb.applyImpulse({ x: ((ps.x - x) / d) * 14, y: 0, z: ((ps.y - y) / d) * 14 }, true);
        }
        if (ps.carrying.length > 0) {
          const dropped = ps.carrying.pop();
          if (dropped.kind !== 'BOMB') {
            this.cores.push({
              id: this.nextCoreId++,
              x: clamp(ps.x + 25, 40, WORLD.WIDTH - 40),
              y: clamp(ps.y + 25, 40, WORLD.HEIGHT - 40),
              kind: dropped.kind,
              value: dropped.value,
              r: 12,
              bombTimer: 0,
            });
          }
        }
      }
    }
    for (const base of this.bases.values()) {
      if (dist(x, y, base.x, base.y) < base.r + 80 && base.banked.length > 0) {
        base.banked.pop();
        if (base.banked.length > 0 && Math.random() < 0.5) base.banked.pop();
      }
    }
    this.syncBankScores();
  }

  update(dt, inputs) {
    this.elapsed += dt;
    this.updatePhase();

    // Disable walls in Overtime
    if (this.phase === 3 && this.wallBodies.length > 0) {
      for (const rb of this.wallBodies) this.world.removeRigidBody(rb);
      this.wallBodies = [];
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.phase === 3 ? 1.4 : 2.2;
      this.spawnCore();
    }

    for (let i = this.cores.length - 1; i >= 0; i--) {
      const c = this.cores[i];
      if (c.kind === 'BOMB') {
        c.bombTimer -= dt;
        if (c.bombTimer <= 0) {
          this.cores.splice(i, 1);
          this.explodeBomb(c.x, c.y);
        }
      }
    }

    const glitch = this.room.activeGlitch.id;
    const leaderId = this.room.getLeaderId();
    const damping = glitch === 'SLIPPERY' ? 0.8 : 2.5;
    const steerAccel = glitch === 'SLIPPERY' ? 14 : 64;

    for (const [id, ps] of this.players.entries()) {
      const rp = this.room.players.get(id);
      const input = inputs.get(id) || {};
      ps.r = 15 * getPlayerScale(rp, glitch, leaderId);
      ps.rb.setLinearDamping(damping);

      for (let bi = ps.carrying.length - 1; bi >= 0; bi--) {
        const item = ps.carrying[bi];
        if (item.kind === 'BOMB') {
          item.bombTimer -= dt;
          if (item.bombTimer <= 0) {
            ps.carrying.splice(bi, 1);
            this.explodeBomb(ps.x, ps.y, id);
          }
        }
      }

      if (ps.stunUntil <= this.elapsed) {
        const carryPenalty = Math.max(0.58, 1 - ps.carrying.length * 0.1);
        const speed = 8.6 * getSpeedMult(glitch) * carryPenalty;
        let mx = 0;
        let mz = 0;
        if (input.left) mx -= 1;
        if (input.right) mx += 1;
        if (input.up) mz -= 1;
        if (input.down) mz += 1;
        steerTopDownBody(ps.rb, mx, mz, speed, steerAccel, dt);
      } else {
        steerTopDownBody(ps.rb, 0, 0, 0, 12, dt);
      }

      ps.pushCd = Math.max(0, ps.pushCd - dt);
      if ((input.action || input.dash) && ps.pushCd <= 0 && ps.stunUntil <= this.elapsed) {
        ps.pushCd = 3.2;
        this.pushEvent('ghostPulse', { x: ps.x, y: ps.y, actorId: id });
        for (const other of this.players.values()) {
          if (other.id === id) continue;
          const d = dist(ps.x, ps.y, other.x, other.y);
          if (d < 120 && d > 0.1) {
            other.rb.applyImpulse({ x: ((other.x - ps.x) / d) * 16, y: 0, z: ((other.y - ps.y) / d) * 16 }, true);
            if (other.carrying.length > 0) {
              const dropped = other.carrying.pop();
              this.cores.push({
                id: this.nextCoreId++,
                x: clamp(other.x + ((other.x - ps.x) / d) * 28, 30, WORLD.WIDTH - 30),
                y: clamp(other.y + ((other.y - ps.y) / d) * 28, 30, WORLD.HEIGHT - 30),
                kind: dropped.kind,
                value: dropped.value,
                r: 12,
                bombTimer: dropped.bombTimer || 0,
              });
            }
          }
        }
      }
    }

    this.world.timestep = dt;
    this.world.step();

    for (const [id, ps] of this.players.entries()) {
      const t = ps.rb.translation();
      const v = ps.rb.linvel();
      const p2 = fromPhysXZ(t.x, t.z);
      ps.x = p2.x;
      ps.y = p2.y;
      ps.vx = v.x;
      ps.vz = v.z;

      const rp = this.room.players.get(id);
      if (ps.stunUntil <= this.elapsed && ps.carrying.length < 4) {
        for (let ci = this.cores.length - 1; ci >= 0; ci--) {
          const c = this.cores[ci];
          if (dist(ps.x, ps.y, c.x, c.y) < ps.r + c.r + 6) {
            ps.carrying.push({ kind: c.kind, value: c.value, bombTimer: c.bombTimer });
            this.cores.splice(ci, 1);
            this.pushEvent('jump', { x: ps.x, y: ps.y });
            if (ps.carrying.length >= 4) break;
          }
        }
      }

      for (const base of this.bases.values()) {
        if (dist(ps.x, ps.y, base.x, base.y) < base.r) {
          if (base.ownerId === id) {
            const nonBombs = ps.carrying.filter((c) => c.kind !== 'BOMB');
            if (nonBombs.length > 0) {
              for (const nb of nonBombs) base.banked.push(nb.value);
              ps.carrying = ps.carrying.filter((c) => c.kind === 'BOMB');
              this.syncBankScores();
              this.pushEvent('goal', { x: base.x, y: base.y, name: `+${nonBombs.reduce((s, c) => s + c.value, 0)}` });
            }
          } else {
            const bombIdx = ps.carrying.findIndex((c) => c.kind === 'BOMB');
            if (bombIdx !== -1) {
              ps.carrying.splice(bombIdx, 1);
              this.explodeBomb(base.x, base.y);
            } else if (base.banked.length > 0 && base.stealLockUntil <= this.elapsed && ps.carrying.length < 4) {
              const val = base.banked.pop();
              base.stealLockUntil = this.elapsed + 2.2;
              ps.carrying.push({
                kind: val >= 75 ? 'DIAMOND' : val >= 40 ? 'GOLD' : 'BLUE',
                value: val,
                bombTimer: 0,
              });
              this.syncBankScores();
              this.pushEvent('alarm', { x: base.x, y: base.y, name: `${rp?.name} TRỘM LÕI!` });
            }
          }
        }
      }
    }
  }

  getSnapshotFor() {
    return {
      mode: 'heist',
      elapsed: this.elapsed,
      duration: this.duration,
      phase: this.phase,
      walls: this.phase < 3 ? HEIST_WALLS : [],
      cores: this.cores.map((c) => ({
        id: c.id,
        x: round1(c.x),
        y: round1(c.y),
        kind: c.kind,
        r: c.r,
        bombTimer: c.kind === 'BOMB' ? Number(c.bombTimer.toFixed(1)) : 0,
      })),
      bases: Array.from(this.bases.values()).map((b) => {
        const rp = this.room.players.get(b.ownerId);
        return {
          ownerId: b.ownerId,
          color: rp?.color,
          name: rp?.name,
          x: b.x,
          y: b.y,
          r: b.r,
          count: b.banked.length,
          total: b.banked.reduce((s, v) => s + v, 0),
        };
      }),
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
          vz: Number((ps.vz || 0).toFixed(2)),
          r: round1(ps.r),
          stunned: ps.stunUntil > this.elapsed,
          pushCd: Number(ps.pushCd.toFixed(1)),
          carrying: ps.carrying.map((c) => ({
            kind: c.kind,
            bombTimer: c.kind === 'BOMB' ? Number(c.bombTimer.toFixed(1)) : 0,
          })),
          blurred: (ps.blurredUntil || 0) > this.elapsed,
          score: this.scores.get(ps.id) || 0,
        };
      }),
    };
  }
}
