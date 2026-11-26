import { CHARACTERS, COLORS, WORLD } from '../../shared/constants.js';
import {
  addArenaBoundaryWalls,
  addStaticWallXZ,
  BaseMode,
  createTopDownPlayerBody,
  dist,
  fromPhysXZ,
  getPlayerScale,
  getSpeedMult,
  RAPIER,
  resolveCircleRect,
  round1,
  steerTopDownBody,
  toPhysXZ,
} from './baseMode.js';

const HALL_WALLS = [
  { x: 340, y: 220, w: 220, h: 32 },
  { x: 1240, y: 220, w: 220, h: 32 },
  { x: 340, y: 808, w: 220, h: 32 },
  { x: 1240, y: 808, w: 220, h: 32 },
  { x: 820, y: 440, w: 160, h: 160 },
  { x: 220, y: 430, w: 36, h: 200 },
  { x: 1544, y: 430, w: 36, h: 200 },
];

const TERMINAL_SPOTS = [
  { id: 0, x: 180, y: 160 },
  { id: 1, x: WORLD.WIDTH - 180, y: 160 },
  { id: 2, x: 180, y: WORLD.HEIGHT - 160 },
  { id: 3, x: WORLD.WIDTH - 180, y: WORLD.HEIGHT - 160 },
  { id: 4, x: WORLD.WIDTH / 2, y: 150 },
  { id: 5, x: WORLD.WIDTH / 2, y: WORLD.HEIGHT - 150 },
];

export class StealthMode extends BaseMode {
  constructor(room, durationSec) {
    super(room, durationSec);
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    addArenaBoundaryWalls(this.world);
    for (const w of HALL_WALLS) addStaticWallXZ(this.world, w, 1.8, 0.05, 0.2);

    this.players = new Map();
    this.npcs = [];
    this.activeTerminals = new Set([0, 3]);
    this.terminalProgress = new Map();
    this.blackoutUntil = 0;
    this.nextBlackoutAt = 38;

    for (const p of room.players.values()) {
      const pos = this.randomOpenPos();
      const rb = createTopDownPlayerBody(this.world, pos.x, pos.y, 14, 3.0);
      this.players.set(p.id, {
        id: p.id,
        rb,
        x: pos.x,
        y: pos.y,
        r: 14,
        alive: true,
        respawnTimer: 0,
        strikeCd: 0,
        exposedUntil: 0,
        ghostX: pos.x,
        ghostY: pos.y,
        ghostCd: 0,
        blurredUntil: 0,
      });
    }

    const playerLooks = Array.from(room.players.values()).map((p) => ({
      color: p.color,
      character: p.character,
    }));
    for (let i = 0; i < 48; i++) {
      const pos = this.randomOpenPos();
      const look =
        playerLooks.length > 0 && Math.random() < 0.78
          ? playerLooks[i % playerLooks.length]
          : { color: COLORS[i % COLORS.length], character: CHARACTERS[i % CHARACTERS.length].id };
      const rb = createTopDownPlayerBody(this.world, pos.x, pos.y, 14, 3.0);
      this.npcs.push({
        id: `npc_${i}`,
        rb,
        x: pos.x,
        y: pos.y,
        r: 14,
        color: look.color,
        character: look.character,
        dirX: 0,
        dirY: 0,
        stateTimer: Math.random() * 2.5,
        paused: Math.random() < 0.35,
      });
    }
  }

  randomOpenPos() {
    for (let k = 0; k < 20; k++) {
      const x = 90 + Math.random() * (WORLD.WIDTH - 180);
      const y = 90 + Math.random() * (WORLD.HEIGHT - 180);
      const dummy = { x, y, r: 24 };
      let blocked = false;
      for (const w of HALL_WALLS) {
        if (resolveCircleRect({ ...dummy }, w)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { x, y };
    }
    return { x: 400, y: 370 };
  }

  rotateTerminal(termId) {
    this.activeTerminals.delete(termId);
    const closed = TERMINAL_SPOTS.filter((t) => !this.activeTerminals.has(t.id));
    if (closed.length > 0) {
      const next = closed[Math.floor(Math.random() * closed.length)];
      this.activeTerminals.add(next.id);
    }
  }

  update(dt, inputs) {
    this.elapsed += dt;
    this.updatePhase();

    if (this.phase >= 2 && this.elapsed >= this.nextBlackoutAt) {
      this.blackoutUntil = this.elapsed + 10;
      this.nextBlackoutAt = this.elapsed + 40;
      this.pushEvent('banner', { text: 'CÚP ĐIỆN TOÀN SẢNH — CẨN THẬN SAU LƯNG!' });
    }

    // Drive NPCs smoothly via Rapier steering
    for (const npc of this.npcs) {
      npc.stateTimer -= dt;
      if (npc.stateTimer <= 0) {
        npc.paused = Math.random() < 0.35;
        npc.stateTimer = npc.paused ? 0.8 + Math.random() * 1.4 : 1.4 + Math.random() * 2.4;
        if (!npc.paused) {
          const ang = Math.random() * Math.PI * 2;
          npc.dirX = Math.cos(ang);
          npc.dirY = Math.sin(ang);
        }
      }
      const speed = npc.paused ? 0 : 5.4;
      steerTopDownBody(npc.rb, npc.paused ? 0 : npc.dirX, npc.paused ? 0 : npc.dirY, speed, 28, dt);
    }

    const glitch = this.room.activeGlitch.id;
    const leaderId = this.room.getLeaderId();
    const steerAccel = glitch === 'SLIPPERY' ? 14 : 44;

    for (const [id, ps] of this.players.entries()) {
      const rp = this.room.players.get(id);
      const input = inputs.get(id) || {};
      ps.r = 14 * getPlayerScale(rp, glitch, leaderId);

      if (!ps.alive) {
        ps.respawnTimer -= dt;
        const pulse = this.handleGhostInput(ps, input, dt);
        if (pulse) this.applyGhostPulse(pulse, id, this.players.values(), 145, 220);
        if (ps.respawnTimer <= 0) {
          const pos = this.randomOpenPos();
          const p3 = toPhysXZ(pos.x, pos.y);
          ps.rb.setEnabled(true);
          ps.rb.setTranslation({ x: p3.x, y: 0.5, z: p3.z }, true);
          ps.x = pos.x;
          ps.y = pos.y;
          ps.alive = true;
          ps.exposedUntil = 0;
        }
        continue;
      }

      ps.rb.setLinearDamping(glitch === 'SLIPPERY' ? 0.8 : 2.8);
      const speed = 5.8 * getSpeedMult(glitch);
      let mx = 0;
      let mz = 0;
      if (input.left) mx -= 1;
      if (input.right) mx += 1;
      if (input.up) mz -= 1;
      if (input.down) mz += 1;
      steerTopDownBody(ps.rb, mx, mz, speed, steerAccel, dt);

      // Hack active terminals
      let hackingTerm = null;
      for (const tid of this.activeTerminals) {
        const t = TERMINAL_SPOTS[tid];
        if (dist(ps.x, ps.y, t.x, t.y) < 46) {
          hackingTerm = tid;
          break;
        }
      }
      if (hackingTerm !== null) {
        const cur = this.terminalProgress.get(id);
        const prog = cur && cur.termId === hackingTerm ? cur.progress + dt : dt;
        if (prog >= 2.2) {
          this.terminalProgress.delete(id);
          const pts = this.phase === 3 ? 160 : 80;
          this.addScore(id, pts);
          const st = this.stats.get(id);
          if (st) st.goals++;
          this.rotateTerminal(hackingTerm);
          this.pushEvent('goal', {
            x: TERMINAL_SPOTS[hackingTerm].x,
            y: TERMINAL_SPOTS[hackingTerm].y,
            name: `${rp?.name} +${pts}`,
          });
        } else {
          this.terminalProgress.set(id, { termId: hackingTerm, progress: prog });
        }
      } else {
        this.terminalProgress.delete(id);
      }

      // Strike / Accuse
      ps.strikeCd = Math.max(0, ps.strikeCd - dt);
      if ((input.action || input.dash) && ps.strikeCd <= 0) {
        ps.strikeCd = this.phase === 3 ? 4.0 : 5.5;
        this.pushEvent('strike', { actorId: id, x: ps.x, y: ps.y });
        let hitTarget = null;
        let bestD = 54;
        for (const other of this.players.values()) {
          if (!other.alive || other.id === id) continue;
          const d = dist(ps.x, ps.y, other.x, other.y);
          if (d < bestD) {
            bestD = d;
            hitTarget = other;
          }
        }

        if (hitTarget) {
          const victimScore = this.scores.get(hitTarget.id) || 0;
          const stolen = Math.max(40, Math.round(victimScore * 0.3));
          this.addScore(hitTarget.id, -stolen);
          this.addScore(id, stolen + 30);
          hitTarget.alive = false;
          hitTarget.rb.setEnabled(false);
          hitTarget.respawnTimer = 4.0;
          hitTarget.ghostX = hitTarget.x;
          hitTarget.ghostY = hitTarget.y;
          const stA = this.stats.get(id);
          const stV = this.stats.get(hitTarget.id);
          if (stA) stA.kills++;
          if (stV) stV.deaths++;
          this.pushEvent('kill', {
            x: hitTarget.x,
            y: hitTarget.y,
            killerName: rp?.name,
            victimName: this.room.players.get(hitTarget.id)?.name,
            color: rp?.color,
          });
        } else {
          let hitNpc = null;
          for (const npc of this.npcs) {
            if (dist(ps.x, ps.y, npc.x, npc.y) < 52) {
              hitNpc = npc;
              break;
            }
          }
          if (hitNpc) {
            ps.exposedUntil = this.elapsed + 5.0;
            this.addScore(id, -20);
            const st = this.stats.get(id);
            if (st) st.mistakes++;
            this.pushEvent('alarm', { x: ps.x, y: ps.y, name: rp?.name });
          } else {
            this.pushEvent('dash', { x: ps.x, y: ps.y, color: '#a8b2d1' });
          }
        }
      }
    }

    this.world.timestep = dt;
    this.world.step();

    for (const ps of this.players.values()) {
      if (!ps.alive) continue;
      const t = ps.rb.translation();
      const v = ps.rb.linvel();
      const p2 = fromPhysXZ(t.x, t.z);
      ps.x = p2.x;
      ps.y = p2.y;
      ps.vx = v.x;
      ps.vz = v.z;
    }
    for (const npc of this.npcs) {
      const t = npc.rb.translation();
      const v = npc.rb.linvel();
      const p2 = fromPhysXZ(t.x, t.z);
      npc.x = p2.x;
      npc.y = p2.y;
      npc.vx = v.x;
      npc.vz = v.z;
    }
  }

  getSnapshotFor(playerId) {
    const me = this.players.get(playerId);
    const prog = this.terminalProgress.get(playerId);
    return {
      mode: 'stealth',
      elapsed: this.elapsed,
      duration: this.duration,
      phase: this.phase,
      walls: HALL_WALLS,
      blackout: this.blackoutUntil > this.elapsed,
      terminals: TERMINAL_SPOTS.map((t) => ({
        ...t,
        active: this.activeTerminals.has(t.id),
      })),
      myHackProgress: prog ? Number((prog.progress / 2.2).toFixed(2)) : 0,
      myStrikeCd: me ? Number(me.strikeCd.toFixed(1)) : 0,
      npcs: this.npcs.map((n) => ({
        id: n.id,
        x: round1(n.x),
        y: round1(n.y),
        vx: Number((n.vx || 0).toFixed(2)),
        vz: Number((n.vz || 0).toFixed(2)),
        r: n.r,
        color: n.color,
        character: n.character,
      })),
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
          alive: ps.alive,
          exposed: ps.exposedUntil > this.elapsed,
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
