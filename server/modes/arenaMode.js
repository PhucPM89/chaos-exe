import { ARENA_CARDS, WORLD } from '../../shared/constants.js';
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
  round1,
  S,
  steerTopDownBody,
  toPhysXZ,
} from './baseMode.js';

const ARENA_WALLS = [
  { x: 380, y: 250, w: 150, h: 44 },
  { x: 1270, y: 250, w: 150, h: 44 },
  { x: 380, y: 766, w: 150, h: 44 },
  { x: 1270, y: 766, w: 150, h: 44 },
  { x: 850, y: 210, w: 100, h: 90 },
  { x: 850, y: 760, w: 100, h: 90 },
  { x: 240, y: 480, w: 54, h: 100 },
  { x: 1506, y: 480, w: 54, h: 100 },
];

export class ArenaMode extends BaseMode {
  constructor(room, durationSec) {
    super(room, durationSec);
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    addArenaBoundaryWalls(this.world);
    this.wallBodies = new Set();
    for (const w of ARENA_WALLS) {
      const rb = addStaticWallXZ(this.world, w, 1.8, 0.1, 0.5);
      this.wallBodies.add(rb.handle);
    }

    // Dynamic physics crates players can bump & shoot around
    this.crates = [];
    const crateSpots = [
      [620, 380],
      [1180, 380],
      [620, 680],
      [1180, 680],
    ];
    for (const [cx, cy] of crateSpots) {
      const pos = toPhysXZ(cx, cy);
      const rb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(pos.x, 0.5, pos.z)
          .setLinearDamping(3.5)
          .setAngularDamping(3.5)
          .enabledTranslations(true, false, true)
          .enabledRotations(false, true, false)
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setDensity(2.2).setRestitution(0.5).setFriction(0.25),
        rb
      );
      this.crates.push({ rb, x: cx, y: cy, rotY: 0, hp: 60 });
    }

    this.players = new Map();
    this.bullets = [];
    this.mines = [];
    this.powerup = null;
    this.powerupTimer = 15;
    this.nextDraftAt = Math.min(45, durationSec * 0.28);
    this.draftCount = 0;
    this.drafting = null;
    this.nextBulletId = 1;

    const spawns = [
      [130, 130],
      [WORLD.WIDTH - 130, 130],
      [130, WORLD.HEIGHT - 130],
      [WORLD.WIDTH - 130, WORLD.HEIGHT - 130],
      [WORLD.WIDTH / 2, 110],
      [WORLD.WIDTH / 2, WORLD.HEIGHT - 110],
      [115, WORLD.HEIGHT / 2],
      [WORLD.WIDTH - 115, WORLD.HEIGHT / 2],
    ];
    let idx = 0;
    for (const p of room.players.values()) {
      const sp = spawns[idx % spawns.length];
      idx++;
      const hasShield = p.pendingCard === 'SHIELD_START';
      const rb = createTopDownPlayerBody(this.world, sp[0], sp[1], 15, 2.5);
      this.players.set(p.id, {
        id: p.id,
        rb,
        x: sp[0],
        y: sp[1],
        vx: 0,
        vy: 0,
        r: 15,
        angle: 0,
        hp: hasShield ? 130 : 100,
        maxHp: hasShield ? 130 : 100,
        alive: true,
        respawnTimer: 0,
        fireCd: 0,
        dashCd: 0,
        invulnUntil: 1.5,
        laserUntil: 0,
        cards: [],
        ghostX: sp[0],
        ghostY: sp[1],
        ghostCd: 0,
        blurredUntil: 0,
      });
    }
  }

  hasCard(ps, id) {
    return ps.cards.filter((c) => c === id).length;
  }

  triggerDraft() {
    this.draftCount++;
    const choices = new Map();
    for (const ps of this.players.values()) {
      const pool = [...ARENA_CARDS].sort(() => Math.random() - 0.5).slice(0, 3);
      choices.set(ps.id, pool);
    }
    this.drafting = { endsAt: this.elapsed + 9, choices, picked: new Set() };
    this.bullets = [];
    this.mines = [];
    this.pushEvent('banner', { text: 'CHỌN THẺ ĐỘT BIẾN!', phase: this.phase });
  }

  handleAction(playerId, payload) {
    if (!this.drafting || payload?.type !== 'pickCard') return;
    if (this.drafting.picked.has(playerId)) return;
    const opts = this.drafting.choices.get(playerId);
    const chosen = opts?.find((c) => c.id === payload.cardId);
    if (!chosen) return;
    const ps = this.players.get(playerId);
    if (ps) {
      ps.cards.push(chosen.id);
      this.drafting.picked.add(playerId);
      this.pushEvent('cardPick', { playerId, card: chosen });
    }
  }

  respawnPlayer(ps) {
    const spots = [
      [130, 130],
      [WORLD.WIDTH - 130, 130],
      [130, WORLD.HEIGHT - 130],
      [WORLD.WIDTH - 130, WORLD.HEIGHT - 130],
      [620, 530],
      [1180, 530],
    ];
    const pick = spots[Math.floor(Math.random() * spots.length)];
    const pos = toPhysXZ(pick[0], pick[1]);
    ps.rb.setEnabled(true);
    ps.rb.setTranslation({ x: pos.x, y: 0.5, z: pos.z }, true);
    ps.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ps.x = pick[0];
    ps.y = pick[1];
    ps.hp = ps.maxHp;
    ps.alive = true;
    ps.invulnUntil = this.elapsed + 1.8;
  }

  update(dt, inputs) {
    this.elapsed += dt;
    this.updatePhase();

    if (this.drafting) {
      for (const p of this.room.players.values()) {
        if (p.isBot && !this.drafting.picked.has(p.id)) {
          const opts = this.drafting.choices.get(p.id);
          if (opts?.length) this.handleAction(p.id, { type: 'pickCard', cardId: opts[0].id });
        }
      }
      if (this.elapsed >= this.drafting.endsAt || this.drafting.picked.size >= this.players.size) {
        for (const [pid, opts] of this.drafting.choices.entries()) {
          if (!this.drafting.picked.has(pid) && opts?.length) {
            this.players.get(pid)?.cards.push(opts[0].id);
          }
        }
        this.drafting = null;
        for (const ps of this.players.values()) {
          if (!ps.alive) this.respawnPlayer(ps);
          else {
            ps.hp = ps.maxHp;
            ps.invulnUntil = this.elapsed + 1.2;
          }
        }
      }
      return;
    }

    if (this.draftCount < 2 && this.elapsed >= this.nextDraftAt && this.duration - this.elapsed > 25) {
      this.nextDraftAt += Math.min(50, this.duration * 0.34);
      this.triggerDraft();
      return;
    }

    if (this.phase >= 2 && !this.powerup) {
      this.powerupTimer -= dt;
      if (this.powerupTimer <= 0) {
        const kind = Math.random() < 0.55 ? 'LASER' : 'MEDKIT';
        this.powerup = { x: WORLD.WIDTH / 2, y: WORLD.HEIGHT / 2, kind, r: 20 };
        this.powerupTimer = 20;
        this.pushEvent('banner', {
          text: kind === 'LASER' ? 'SÚNG LASER XUẤT HIỆN GIỮA SÂN!' : 'HỘP HỒI MÁU GIỮA SÂN!',
        });
      }
    }

    const glitch = this.room.activeGlitch.id;
    const leaderId = this.room.getLeaderId();
    const damping = glitch === 'SLIPPERY' ? 0.8 : 2.5;
    const steerAccel = glitch === 'SLIPPERY' ? 14 : 64;

    for (const [id, ps] of this.players.entries()) {
      const rp = this.room.players.get(id);
      const input = inputs.get(id) || {};
      const scale = getPlayerScale(rp, glitch, leaderId);
      ps.r = 15 * scale;

      if (!ps.alive) {
        ps.respawnTimer -= dt;
        const pulse = this.handleGhostInput(ps, input, dt);
        if (pulse) this.applyGhostPulse(pulse, id, this.players.values());
        if (ps.respawnTimer <= 0) this.respawnPlayer(ps);
        continue;
      }

      ps.rb.setLinearDamping(damping);
      const speedCards = this.hasCard(ps, 'SPEED');
      const moveSpeed = 8.4 * getSpeedMult(glitch) * (1 + 0.22 * speedCards) * (this.phase === 3 ? 1.1 : 1);

      let mx = 0;
      let mz = 0;
      if (input.left) mx -= 1;
      if (input.right) mx += 1;
      if (input.up) mz -= 1;
      if (input.down) mz += 1;
      const mlen = Math.hypot(mx, mz);
      steerTopDownBody(ps.rb, mx, mz, moveSpeed, steerAccel, dt);

      if (input.mouseX != null && input.mouseY != null) {
        ps.angle = Math.atan2(input.mouseY - ps.y, input.mouseX - ps.x);
      }

      // Dash impulse
      ps.dashCd = Math.max(0, ps.dashCd - dt);
      if (input.dash && ps.dashCd <= 0) {
        const dashAngle = mlen > 0 ? Math.atan2(mz, mx) : ps.angle;
        ps.rb.applyImpulse({ x: Math.cos(dashAngle) * 14, y: 0, z: Math.sin(dashAngle) * 14 }, true);
        ps.dashCd = Math.max(0.8, 2.0 - 0.35 * speedCards);
        ps.invulnUntil = Math.max(ps.invulnUntil, this.elapsed + 0.25);
        this.pushEvent('dash', { x: ps.x, y: ps.y, color: rp.color });
        if (this.hasCard(ps, 'DASH_BOMB') > 0) {
          this.mines.push({ id: this.nextBulletId++, ownerId: id, x: ps.x, y: ps.y, timer: 1.1, r: 14 });
        }
      }

      // Shoot
      ps.fireCd = Math.max(0, ps.fireCd - dt);
      const rapid = this.hasCard(ps, 'RAPID');
      const hasLaser = ps.laserUntil > this.elapsed;
      const fireDelay = (hasLaser ? 0.14 : 0.34) * Math.pow(0.7, rapid) * (this.phase === 3 ? 0.8 : 1);
      if (input.action && ps.fireCd <= 0) {
        ps.fireCd = fireDelay;
        const triple = this.hasCard(ps, 'TRIPLE');
        const bounce = this.hasCard(ps, 'BOUNCE') * 2;
        const giant = this.hasCard(ps, 'GIANT');
        const count = 1 + triple * 2;
        const spread = 0.22;
        const bSpeed = hasLaser ? 980 : 740;
        const bRadius = (hasLaser ? 7 : 6) * (1 + 0.55 * giant);
        const dmg = (hasLaser ? 26 : 22) + 12 * giant;

        for (let i = 0; i < count; i++) {
          const offset = count === 1 ? 0 : (i - (count - 1) / 2) * spread;
          const ang = ps.angle + offset;
          this.bullets.push({
            id: this.nextBulletId++,
            ownerId: id,
            x: ps.x + Math.cos(ang) * (ps.r + 10),
            y: ps.y + Math.sin(ang) * (ps.r + 10),
            vx: Math.cos(ang) * bSpeed,
            vy: Math.sin(ang) * bSpeed,
            r: bRadius,
            dmg,
            bounces: bounce + (hasLaser ? 1 : 0),
            life: 2.5,
            color: hasLaser ? '#ffd166' : rp.color,
            isLaser: hasLaser,
          });
        }
        // Subtle recoil impulse
        ps.rb.applyImpulse({ x: -Math.cos(ps.angle) * 1.1, y: 0, z: -Math.sin(ps.angle) * 1.1 }, true);
        this.pushEvent('shoot', { x: ps.x, y: ps.y, ownerId: id, angle: ps.angle, isLaser: hasLaser });
      }
    }

    // Step Rapier3D World
    this.world.timestep = dt;
    this.world.step();

    // Sync positions back from Rapier
    for (const ps of this.players.values()) {
      if (!ps.alive) continue;
      const t = ps.rb.translation();
      const v = ps.rb.linvel();
      const p2 = fromPhysXZ(t.x, t.z);
      ps.x = p2.x;
      ps.y = p2.y;
      ps.vx = v.x / S;
      ps.vy = v.z / S;

      const rp = this.room.players.get(ps.id);
      if (this.powerup && dist(ps.x, ps.y, this.powerup.x, this.powerup.y) < ps.r + this.powerup.r) {
        if (this.powerup.kind === 'LASER') {
          ps.laserUntil = this.elapsed + 12;
          this.pushEvent('banner', { text: `${rp.name} NHẶT ĐƯỢC SÚNG LASER!` });
        } else {
          ps.hp = ps.maxHp;
        }
        this.powerup = null;
      }
    }

    for (const cr of this.crates) {
      const t = cr.rb.translation();
      const r = cr.rb.rotation();
      const p2 = fromPhysXZ(t.x, t.z);
      cr.x = p2.x;
      cr.y = p2.y;
      cr.rotY = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.z * r.z));
    }

    // Mines
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.timer -= dt;
      if (m.timer <= 0) {
        this.pushEvent('explosion', { x: m.x, y: m.y, r: 95, color: '#ff9f1c' });
        for (const target of this.players.values()) {
          if (!target.alive || target.id === m.ownerId) continue;
          const d = dist(m.x, m.y, target.x, target.y);
          if (d < 95) {
            this.damagePlayer(target, m.ownerId, 38, (target.x - m.x) / Math.max(1, d), (target.y - m.y) / Math.max(1, d));
          }
        }
        this.mines.splice(i, 1);
      }
    }

    // Bullets with Rapier surface-normal raycast bounce
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }

      const start3 = toPhysXZ(b.x, b.y);
      const stepDist = Math.hypot(b.vx, b.vy) * dt * S;
      const dirLen = Math.hypot(b.vx, b.vy) || 1;
      const dx = b.vx / dirLen;
      const dz = b.vy / dirLen;
      const ray = new RAPIER.Ray({ x: start3.x, y: 0.55, z: start3.z }, { x: dx, y: 0, z: dz });
      const hit = this.world.castRayAndGetNormal(ray, stepDist + b.r * S, true);

      let consumed = false;
      if (hit) {
        const hitBody = hit.collider.parent();
        // Check if hit crate
        const crate = this.crates.find((c) => c.rb.handle === hitBody?.handle);
        if (crate) {
          crate.rb.applyImpulse({ x: dx * 5.5, y: 0, z: dz * 5.5 }, true);
          consumed = true;
        } else if (this.wallBodies.has(hitBody?.handle) || hitBody?.isFixed()) {
          if (b.bounces > 0) {
            const n = hit.normal;
            const dot = dx * n.x + dz * n.z;
            const rdx = dx - 2 * dot * n.x;
            const rdz = dz - 2 * dot * n.z;
            const spd = Math.hypot(b.vx, b.vy);
            b.vx = rdx * spd;
            b.vy = rdz * spd;
            b.bounces--;
          } else {
            consumed = true;
          }
        }
      }

      if (consumed) {
        this.bullets.splice(i, 1);
        continue;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Player hits
      for (const target of this.players.values()) {
        if (!target.alive || target.id === b.ownerId) continue;
        if (target.invulnUntil > this.elapsed) continue;
        if (dist(b.x, b.y, target.x, target.y) < b.r + target.r) {
          this.damagePlayer(target, b.ownerId, b.dmg, dx, dz);
          const owner = this.players.get(b.ownerId);
          if (owner && owner.alive) {
            const vamp = this.hasCard(owner, 'VAMPIRE');
            if (vamp > 0) owner.hp = Math.min(owner.maxHp, owner.hp + 14 * vamp);
          }
          consumed = true;
          break;
        }
      }
      if (consumed) this.bullets.splice(i, 1);
    }
  }

  damagePlayer(target, attackerId, dmg, dirX = 0, dirY = 0) {
    target.hp -= dmg;
    target.rb.applyImpulse({ x: dirX * 5.0, y: 0, z: dirY * 5.0 }, true);
    this.pushEvent('hit', { x: target.x, y: target.y, targetId: target.id, attackerId, dmg: Math.round(dmg) });
    if (target.hp <= 0) {
      target.alive = false;
      target.respawnTimer = 3.2;
      target.ghostX = target.x;
      target.ghostY = target.y;
      target.rb.setEnabled(false);
      const stT = this.stats.get(target.id);
      if (stT) stT.deaths++;

      if (attackerId && attackerId !== target.id) {
        const stA = this.stats.get(attackerId);
        if (stA) stA.kills++;
        const pts = this.phase === 3 ? 200 : 100;
        const bounty = this.room.bountyTargetId === target.id ? 60 : 0;
        this.addScore(attackerId, pts + bounty);
        const attacker = this.room.players.get(attackerId);
        const victim = this.room.players.get(target.id);
        this.pushEvent('kill', {
          x: target.x,
          y: target.y,
          killerName: attacker?.name || 'Ai đó',
          victimName: victim?.name || '',
          color: attacker?.color || '#fff',
        });
      }
    }
  }

  getSnapshotFor(playerId) {
    return {
      mode: 'arena',
      elapsed: this.elapsed,
      duration: this.duration,
      phase: this.phase,
      walls: ARENA_WALLS,
      crates: this.crates.map((c, idx) => ({
        id: idx,
        x: round1(c.x),
        y: round1(c.y),
        rotY: Number(c.rotY.toFixed(2)),
      })),
      powerup: this.powerup,
      bullets: this.bullets.map((b) => ({
        id: b.id,
        x: round1(b.x),
        y: round1(b.y),
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
        r: b.r,
        color: b.color,
        isLaser: b.isLaser,
      })),
      mines: this.mines.map((m) => ({ x: round1(m.x), y: round1(m.y), timer: m.timer })),
      players: Array.from(this.players.values()).map((ps) => {
        const rp = this.room.players.get(ps.id);
        return {
          id: ps.id,
          name: rp?.name,
          color: rp?.color,
          character: rp?.character,
          x: round1(ps.x),
          y: round1(ps.y),
          vx: round1(ps.vx || 0),
          vy: round1(ps.vy || 0),
          r: round1(ps.r),
          angle: Number(ps.angle.toFixed(3)),
          hp: Math.max(0, Math.round(ps.hp)),
          maxHp: ps.maxHp,
          dashCd: Number(ps.dashCd.toFixed(1)),
          alive: ps.alive,
          invuln: ps.invulnUntil > this.elapsed,
          hasLaser: ps.laserUntil > this.elapsed,
          ghostX: round1(ps.ghostX),
          ghostY: round1(ps.ghostY),
          ghostCd: Number(ps.ghostCd.toFixed(1)),
          blurred: (ps.blurredUntil || 0) > this.elapsed,
          score: this.scores.get(ps.id) || 0,
          cardsCount: ps.cards.length,
          cards: ps.id === playerId ? ps.cards : undefined,
        };
      }),
      draft: this.drafting
        ? {
            remaining: Math.max(0, this.drafting.endsAt - this.elapsed),
            picked: this.drafting.picked.has(playerId),
            choices: this.drafting.choices.get(playerId) || [],
          }
        : null,
    };
  }
}
