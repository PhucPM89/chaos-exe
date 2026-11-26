import {
  CHARACTERS,
  COLORS,
  EMOTES,
  GLITCHES,
  INTERVENTION_CARDS,
  MODES,
  WORLD,
} from '../shared/constants.js';
import { ArenaMode } from './modes/arenaMode.js';
import { HeistMode } from './modes/heistMode.js';
import { RaceMode } from './modes/raceMode.js';
import { StealthMode } from './modes/stealthMode.js';

const MODE_FACTORIES = {
  arena: ArenaMode,
  race: RaceMode,
  stealth: StealthMode,
  heist: HeistMode,
};

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

class Room {
  constructor(code, io) {
    this.code = code;
    this.io = io;
    this.players = new Map(); // id -> { id, name, color, shape, totalScore, isHost, isBot, pendingCard }
    this.inputs = new Map();
    this.state = 'LOBBY'; // LOBBY | ROULETTE | PLAYING | ROUND_END | PODIUM
    this.settings = {
      roundDuration: 180, // 3 minutes default
      selectedModes: ['arena', 'race', 'stealth', 'heist'],
    };
    this.roundIndex = 0;
    this.roundQueue = [];
    this.activeGlitch = GLITCHES[0];
    this.bountyTargetId = null;
    this.modeInstance = null;
    this.stateTimer = 0;
    this.lastRoundSummary = null;
    this.botCounter = 1;
    this.botMemory = new Map();
  }

  getHostId() {
    for (const p of this.players.values()) {
      if (p.isHost) return p.id;
    }
    return null;
  }

  getLeaderId() {
    let bestId = null;
    let bestScore = -1;
    for (const p of this.players.values()) {
      if (p.totalScore > bestScore) {
        bestScore = p.totalScore;
        bestId = p.id;
      }
    }
    return bestId;
  }

  addPlayer(id, name, isBot = false) {
    const usedChars = new Set(Array.from(this.players.values()).map((p) => p.character));
    const charDef =
      CHARACTERS.find((c) => !usedChars.has(c.id)) || CHARACTERS[this.players.size % CHARACTERS.length];
    const usedColors = new Set(Array.from(this.players.values()).map((p) => p.color));
    const color = usedColors.has(charDef.defaultColor)
      ? COLORS.find((c) => !usedColors.has(c)) || charDef.defaultColor
      : charDef.defaultColor;
    const isHost = !isBot && !this.getHostId();
    const player = {
      id,
      name: (name || 'Người Chơi').trim().slice(0, 14) || 'Người Chơi',
      color,
      character: charDef.id,
      totalScore: 0,
      isHost,
      isBot,
      pendingCard: null,
    };
    this.players.set(id, player);
    this.inputs.set(id, {});
    return player;
  }

  removePlayer(id) {
    const wasHost = this.players.get(id)?.isHost;
    this.players.delete(id);
    this.inputs.delete(id);
    this.botMemory.delete(id);
    if (wasHost) {
      for (const p of this.players.values()) {
        if (!p.isBot) {
          p.isHost = true;
          break;
        }
      }
    }
  }

  addBot() {
    if (this.players.size >= 8 || this.state !== 'LOBBY') return;
    const id = `bot_${this.botCounter++}_${Date.now()}`;
    const botNames = ['BOT_MèoBéo', 'BOT_CáChép', 'BOT_CàKhịa', 'BOT_NgáoĐá', 'BOT_LươnLẹo', 'BOT_TrùmCuối'];
    const name = botNames[(this.botCounter - 2) % botNames.length];
    this.addPlayer(id, name, true);
    this.broadcastRoomState();
  }

  removeBot() {
    if (this.state !== 'LOBBY') return;
    const bots = Array.from(this.players.values()).filter((p) => p.isBot);
    if (bots.length > 0) {
      this.removePlayer(bots[bots.length - 1].id);
      this.broadcastRoomState();
    }
  }

  startMatch() {
    if (this.players.size < 2) return { error: 'Cần ít nhất 2 người chơi (hoặc thêm 1 Bot để test)!' };
    const chosen = this.settings.selectedModes.length ? this.settings.selectedModes : ['arena', 'race', 'stealth', 'heist'];
    this.roundQueue = [...chosen];
    this.roundIndex = 0;
    for (const p of this.players.values()) {
      p.totalScore = 0;
      p.pendingCard = null;
    }
    this.beginRoulette();
    return { ok: true };
  }

  beginRoulette() {
    this.state = 'ROULETTE';
    this.stateTimer = 5.5;
    const modeId = this.roundQueue[this.roundIndex];
    this.activeGlitch = GLITCHES[Math.floor(Math.random() * GLITCHES.length)];
    this.bountyTargetId = null;
    for (const p of this.players.values()) {
      if (p.pendingCard === 'BOUNTY_TOP1') {
        this.bountyTargetId = this.getLeaderId();
      }
    }
    this.broadcastRoomState({ nextMode: MODES[modeId], glitch: this.activeGlitch });
  }

  startCurrentRound() {
    const modeId = this.roundQueue[this.roundIndex];
    const Factory = MODE_FACTORIES[modeId];
    this.modeInstance = new Factory(this, this.settings.roundDuration);
    this.state = 'PLAYING';
    for (const p of this.players.values()) p.pendingCard = null;
    this.broadcastRoomState();
  }

  finishCurrentRound() {
    const standings = Array.from(this.players.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        character: p.character,
        roundScore: this.modeInstance.scores.get(p.id) || 0,
        stats: this.modeInstance.stats.get(p.id) || {},
      }))
      .sort((a, b) => b.roundScore - a.roundScore);

    // Convert round ranking to Match Points (100, 75, 55, 40, 30...) + performance bonus
    const rankPoints = [100, 75, 55, 40, 30, 22, 16, 12];
    standings.forEach((entry, idx) => {
      const p = this.players.get(entry.id);
      const award = (rankPoints[idx] ?? 10) + Math.min(40, Math.floor(entry.roundScore / 25));
      entry.awardedMatchPoints = award;
      if (p) p.totalScore += award;
      entry.totalScore = p ? p.totalScore : award;
    });

    // Assign humorous award titles
    const titles = [];
    if (standings[0]) titles.push({ title: 'MVP Vòng Này', player: standings[0].name, color: standings[0].color });
    const mostDeaths = [...standings].sort((a, b) => (b.stats.deaths || 0) - (a.stats.deaths || 0))[0];
    if (mostDeaths && (mostDeaths.stats.deaths || 0) > 0) {
      titles.push({ title: 'Khách Quen Nghĩa Địa', player: mostDeaths.name, color: mostDeaths.color });
    }
    const mostMistakes = [...standings].sort((a, b) => (b.stats.mistakes || 0) - (a.stats.mistakes || 0))[0];
    if (mostMistakes && (mostMistakes.stats.mistakes || 0) > 0) {
      titles.push({ title: 'Thánh Đấm Nhầm Bot', player: mostMistakes.name, color: mostMistakes.color });
    }

    // Grant random intervention card to lowest ranked player if not last round
    const isFinal = this.roundIndex >= this.roundQueue.length - 1;
    let underdogGift = null;
    if (!isFinal && standings.length > 1) {
      const lastEntry = standings[standings.length - 1];
      const underdog = this.players.get(lastEntry.id);
      const card = INTERVENTION_CARDS[Math.floor(Math.random() * INTERVENTION_CARDS.length)];
      if (underdog) {
        underdog.pendingCard = card.id;
        underdogGift = { playerName: underdog.name, card };
      }
    }

    this.lastRoundSummary = {
      roundNumber: this.roundIndex + 1,
      totalRounds: this.roundQueue.length,
      mode: MODES[this.roundQueue[this.roundIndex]],
      standings,
      titles,
      underdogGift,
    };

    this.modeInstance = null;
    this.state = isFinal ? 'PODIUM' : 'ROUND_END';
    this.stateTimer = isFinal ? 9999 : 9.0;
    this.broadcastRoomState();
  }

  updateBotInputs(dt) {
    if (!this.modeInstance) return;
    const modeId = this.roundQueue[this.roundIndex];

    for (const p of this.players.values()) {
      if (!p.isBot) continue;
      let mem = this.botMemory.get(p.id);
      if (!mem) {
        mem = { timer: 0, mx: 1, my: 0, jump: false };
        this.botMemory.set(p.id, mem);
      }
      mem.timer -= dt;
      const ps = this.modeInstance.players?.get(p.id);
      if (!ps) continue;

      if (modeId === 'arena') {
        let target = null;
        let bestD = 9999;
        for (const other of this.modeInstance.players.values()) {
          if (other.id === p.id || !other.alive) continue;
          const d = Math.hypot(other.x - ps.x, other.y - ps.y);
          if (d < bestD) {
            bestD = d;
            target = other;
          }
        }
        if (mem.timer <= 0) {
          mem.timer = 0.6 + Math.random() * 0.9;
          const ang = Math.random() * Math.PI * 2;
          mem.mx = Math.cos(ang);
          mem.my = Math.sin(ang);
        }
        this.inputs.set(p.id, {
          left: mem.mx < -0.25,
          right: mem.mx > 0.25,
          up: mem.my < -0.25,
          down: mem.my > 0.25,
          mouseX: target ? target.x : WORLD.WIDTH / 2,
          mouseY: target ? target.y : WORLD.HEIGHT / 2,
          action: target && bestD < 780,
          dash: Math.random() < 0.02,
        });
      } else if (modeId === 'race') {
        const gx = this.modeInstance.goal?.x || WORLD.WIDTH - 155;
        if (mem.timer <= 0) {
          mem.timer = 0.28 + Math.random() * 0.32;
          mem.jump = ps.onGround && (ps.x > 210 || Math.random() < 0.6);
        }
        this.inputs.set(p.id, {
          right: ps.x < gx,
          left: ps.x > gx + 20,
          up: mem.jump,
          action: !ps.alive && Math.random() < 0.05,
        });
      } else if (modeId === 'stealth') {
        // Walk toward an active terminal
        const activeIds = Array.from(this.modeInstance.activeTerminals || []);
        const snap = this.modeInstance.getSnapshotFor(p.id);
        const term = snap.terminals?.find((t) => activeIds.includes(t.id));
        const tx = term ? term.x : WORLD.WIDTH / 2;
        const ty = term ? term.y : WORLD.HEIGHT / 2;
        const dx = tx - ps.x;
        const dy = ty - ps.y;
        const d = Math.hypot(dx, dy);
        this.inputs.set(p.id, {
          left: d > 20 && dx < -12,
          right: d > 20 && dx > 12,
          up: d > 20 && dy < -12,
          down: d > 20 && dy > 12,
          action: Math.random() < 0.004,
        });
      } else if (modeId === 'heist') {
        const cores = this.modeInstance.cores || [];
        const base = this.modeInstance.bases?.get(p.id);
        let tx = WORLD.WIDTH / 2;
        let ty = WORLD.HEIGHT / 2;
        if (ps.carrying?.length >= 2 && base) {
          tx = base.x;
          ty = base.y;
        } else if (cores.length > 0) {
          const good = cores.find((c) => c.kind !== 'BOMB') || cores[0];
          tx = good.x;
          ty = good.y;
        }
        let enemyClose = false;
        for (const other of this.modeInstance.players.values()) {
          if (other.id !== p.id && Math.hypot(other.x - ps.x, other.y - ps.y) < 105) {
            enemyClose = true;
            break;
          }
        }
        const dx = tx - ps.x;
        const dy = ty - ps.y;
        this.inputs.set(p.id, {
          left: dx < -15,
          right: dx > 15,
          up: dy < -15,
          down: dy > 15,
          action: enemyClose,
        });
      }
    }
  }

  skipWait() {
    if (this.state === 'ROULETTE' || this.state === 'ROUND_END') {
      this.stateTimer = 0;
    }
  }

  tick(dt) {
    if (this.state === 'ROULETTE') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.startCurrentRound();
      }
      return;
    }

    if (this.state === 'ROUND_END') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.roundIndex++;
        this.beginRoulette();
      }
      return;
    }

    if (this.state === 'PLAYING' && this.modeInstance) {
      this.updateBotInputs(dt);
      this.modeInstance.update(dt, this.inputs);

      const events = this.modeInstance.consumeEvents();
      for (const p of this.players.values()) {
        if (p.isBot) continue;
        const sock = this.io.sockets.sockets.get(p.id);
        if (sock) {
          sock.emit('gameState', {
            snapshot: this.modeInstance.getSnapshotFor(p.id),
            events,
          });
        }
      }

      if (this.modeInstance.elapsed >= this.modeInstance.duration) {
        this.finishCurrentRound();
      }
    }
  }

  triggerEmote(playerId, emoteKey) {
    const emote = EMOTES[emoteKey];
    const p = this.players.get(playerId);
    if (!emote || !p) return;
    this.io.to(this.code).emit('emote', {
      playerId,
      name: p.name,
      label: emote.label,
      color: emote.color,
      pitch: emote.pitch,
    });
  }

  serializeRoom(extra = {}) {
    return {
      code: this.code,
      state: this.state,
      settings: this.settings,
      roundIndex: this.roundIndex,
      totalRounds: this.roundQueue.length || this.settings.selectedModes.length,
      currentModeId: this.roundQueue[this.roundIndex] || null,
      stateEndsAt: this.stateTimer > 0 && this.stateTimer < 1000 ? Date.now() + this.stateTimer * 1000 : null,
      glitch: this.activeGlitch,
      bountyTargetId: this.bountyTargetId,
      summary: this.lastRoundSummary,
      players: Array.from(this.players.values()),
      ...extra,
    };
  }

  broadcastRoomState(extra = {}) {
    this.io.to(this.code).emit('roomState', this.serializeRoom(extra));
  }
}

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.playerToRoom = new Map();
  }

  createRoom(socketId, name) {
    let code = generateCode();
    while (this.rooms.has(code)) code = generateCode();
    const room = new Room(code, this.io);
    const player = room.addPlayer(socketId, name, false);
    this.rooms.set(code, room);
    this.playerToRoom.set(socketId, code);
    return { room, player };
  }

  joinRoom(code, socketId, name) {
    const clean = (code || '').trim().toUpperCase();
    const room = this.rooms.get(clean);
    if (!room) return { error: 'Không tìm thấy phòng với mã này!' };
    if (room.state !== 'LOBBY') return { error: 'Trận đấu đã bắt đầu rồi!' };
    if (room.players.size >= 8) return { error: 'Phòng đã đầy (tối đa 8 người)!' };
    const player = room.addPlayer(socketId, name, false);
    this.playerToRoom.set(socketId, clean);
    return { room, player };
  }

  getRoomBySocket(socketId) {
    const code = this.playerToRoom.get(socketId);
    return code ? this.rooms.get(code) : null;
  }

  leaveRoom(socketId) {
    const room = this.getRoomBySocket(socketId);
    this.playerToRoom.delete(socketId);
    if (!room) return;
    room.removePlayer(socketId);
    const hasHuman = Array.from(room.players.values()).some((p) => !p.isBot);
    if (!hasHuman) {
      this.rooms.delete(room.code);
    } else {
      room.broadcastRoomState();
    }
  }

  tickAll(dt) {
    for (const room of this.rooms.values()) {
      room.tick(dt);
    }
  }
}
