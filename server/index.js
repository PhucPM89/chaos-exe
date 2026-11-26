import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { CHARACTERS, COLORS, WORLD } from '../shared/constants.js';
import { initPhysics } from './modes/baseMode.js';
import { RoomManager } from './roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(rootDir, 'public')));
app.use('/shared', express.static(path.join(rootDir, 'shared')));
app.use('/vendor/three', express.static(path.join(rootDir, 'node_modules/three/build')));
app.use('/vendor/three-jsm', express.static(path.join(rootDir, 'node_modules/three/examples/jsm')));

const roomManager = new RoomManager(io);

io.on('connection', (socket) => {
  socket.on('createRoom', ({ name }, cb) => {
    const { room, player } = roomManager.createRoom(socket.id, name);
    socket.join(room.code);
    cb?.({ ok: true, playerId: player.id, room: room.serializeRoom() });
    room.broadcastRoomState();
  });

  socket.on('joinRoom', ({ code, name }, cb) => {
    const res = roomManager.joinRoom(code, socket.id, name);
    if (res.error) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    socket.join(res.room.code);
    cb?.({ ok: true, playerId: res.player.id, room: res.room.serializeRoom() });
    res.room.broadcastRoomState();
  });

  socket.on('updateProfile', ({ name, color, character, shape }) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || room.state !== 'LOBBY') return;
    const p = room.players.get(socket.id);
    if (!p) return;
    if (typeof name === 'string' && name.trim()) p.name = name.trim().slice(0, 14);
    if (COLORS.includes(color)) p.color = color;
    const charId = character || shape;
    if (CHARACTERS.some((c) => c.id === charId)) p.character = charId;
    room.broadcastRoomState();
  });

  socket.on('updateSettings', ({ roundDuration, selectedModes }) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || room.state !== 'LOBBY') return;
    if (room.getHostId() !== socket.id) return;
    if ([20, 120, 180, 240].includes(roundDuration)) {
      room.settings.roundDuration = roundDuration;
    }
    if (Array.isArray(selectedModes) && selectedModes.length > 0) {
      room.settings.selectedModes = selectedModes.filter((m) => ['arena', 'race', 'stealth', 'heist'].includes(m));
    }
    room.broadcastRoomState();
  });

  socket.on('manageBot', ({ action }) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || room.getHostId() !== socket.id) return;
    if (action === 'add') room.addBot();
    else if (action === 'remove') room.removeBot();
  });

  socket.on('startMatch', (_, cb) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || room.getHostId() !== socket.id) return;
    const res = room.startMatch();
    cb?.(res);
  });

  socket.on('returnLobby', () => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || room.getHostId() !== socket.id) return;
    room.state = 'LOBBY';
    room.modeInstance = null;
    room.broadcastRoomState();
  });

  socket.on('skipWait', () => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || room.getHostId() !== socket.id) return;
    room.skipWait();
  });

  socket.on('input', (inputState) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || room.state !== 'PLAYING') return;
    room.inputs.set(socket.id, inputState || {});
  });

  socket.on('modeAction', (payload) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || room.state !== 'PLAYING' || !room.modeInstance?.handleAction) return;
    room.modeInstance.handleAction(socket.id, payload);
  });

  socket.on('emote', ({ key }) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) return;
    room.triggerEmote(socket.id, key);
  });

  socket.on('disconnect', () => {
    roomManager.leaveRoom(socket.id);
  });
});

await initPhysics();

const TICK_MS = 1000 / WORLD.TICK_RATE;
let lastTime = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  roomManager.tickAll(dt);
}, TICK_MS);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`CHAOS.EXE server running at http://localhost:${PORT}`);
});
