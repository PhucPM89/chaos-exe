import { ARENA_CARDS, CHARACTERS, COLORS, EMOTES, MODES, WORLD } from '/shared/constants.js';
import { sfx } from '/js/audio.js';
import { HomeBackdrop3D } from '/js/3d/homeBackdrop.js';
import { LobbyPreview3D } from '/js/3d/lobbyPreview.js';
import { PodiumPreview3D } from '/js/3d/podiumPreview.js';
import { SceneManager3D, toWorldXY, toWorldXZ } from '/js/3d/sceneManager.js';
import { renderArena3D } from '/js/3d/renderArena3D.js';
import { renderHeist3D } from '/js/3d/renderHeist3D.js';
import { renderRace3D } from '/js/3d/renderRace3D.js';
import { renderStealth3D } from '/js/3d/renderStealth3D.js';
import { SnapshotBuffer } from '/js/net/snapshotBuffer.js';

const socket = io();

const screens = {
  home: document.getElementById('screen-home'),
  lobby: document.getElementById('screen-lobby'),
  roulette: document.getElementById('screen-roulette'),
  game: document.getElementById('screen-game'),
  summary: document.getElementById('screen-summary'),
};

const els = {
  toast: document.getElementById('toast'),
  inputName: document.getElementById('input-name'),
  inputCode: document.getElementById('input-code'),
  btnCreate: document.getElementById('btn-create'),
  btnJoin: document.getElementById('btn-join'),
  homeError: document.getElementById('home-error'),
  lobbyCode: document.getElementById('lobby-code'),
  lobbyCount: document.getElementById('lobby-count'),
  lobbyPlayers: document.getElementById('lobby-players'),
  lobbyNameInput: document.getElementById('lobby-name-input'),
  btnRename: document.getElementById('btn-rename'),
  btnCopyLink: document.getElementById('btn-copy-link'),
  hostBotControls: document.getElementById('host-bot-controls'),
  btnAddBot: document.getElementById('btn-add-bot'),
  btnRemoveBot: document.getElementById('btn-remove-bot'),
  lobby3dStage: document.getElementById('lobby-3d-stage'),
  previewCharName: document.getElementById('preview-char-name'),
  previewCharDesc: document.getElementById('preview-char-desc'),
  pickerChars: document.getElementById('picker-characters'),
  pickerColors: document.getElementById('picker-colors'),
  selectedModesCount: document.getElementById('selected-modes-count'),
  durationOptions: document.getElementById('duration-options'),
  modeToggles: document.getElementById('mode-toggles'),
  btnStart: document.getElementById('btn-start'),
  waitHostMsg: document.getElementById('wait-host-msg'),
  lobbyError: document.getElementById('lobby-error'),
  rouletteRound: document.getElementById('roulette-round-label'),
  rouletteGenrePill: document.getElementById('roulette-genre-pill'),
  rouletteName: document.getElementById('roulette-mode-name'),
  rouletteDesc: document.getElementById('roulette-mode-desc'),
  rouletteGlitchName: document.getElementById('roulette-glitch-name'),
  rouletteGlitchDesc: document.getElementById('roulette-glitch-desc'),
  rouletteControls: document.getElementById('roulette-controls'),
  rouletteProgress: document.getElementById('roulette-progress'),
  rouletteCountdown: document.getElementById('roulette-countdown'),
  btnSkipRoulette: document.getElementById('btn-skip-roulette'),
  threeStage: document.getElementById('three-stage'),
  labelOverlay: document.getElementById('label-overlay'),
  hudMode: document.getElementById('hud-mode'),
  hudGlitch: document.getElementById('hud-glitch'),
  hudPhase: document.getElementById('hud-phase'),
  hudTimer: document.getElementById('hud-timer'),
  hudScoreboard: document.getElementById('hud-scoreboard'),
  subHud: document.getElementById('sub-hud'),
  buildCard: document.getElementById('build-card'),
  buildHeat: document.getElementById('build-heat'),
  buildTimer: document.getElementById('build-timer'),
  buildSwatch: document.getElementById('build-swatch'),
  buildToolName: document.getElementById('build-tool-name'),
  buildToolDesc: document.getElementById('build-tool-desc'),
  buildHint: document.getElementById('build-hint'),
  ghostBanner: document.getElementById('ghost-banner'),
  killFeed: document.getElementById('kill-feed'),
  btnHelp: document.getElementById('btn-help'),
  btnMute: document.getElementById('btn-mute'),
  customCrosshair: document.getElementById('custom-crosshair'),
  hitmarker: document.getElementById('hitmarker'),
  helpModal: document.getElementById('help-modal'),
  helpModeTitle: document.getElementById('help-mode-title'),
  helpModeDesc: document.getElementById('help-mode-desc'),
  helpModeControls: document.getElementById('help-mode-controls'),
  activeCards: document.getElementById('active-cards'),
  statusName: document.getElementById('status-name'),
  statusScore: document.getElementById('status-score'),
  statusHpFill: document.getElementById('status-hp-fill'),
  dashTrack: document.getElementById('dash-track'),
  statusDashFill: document.getElementById('status-dash-fill'),
  coreSlots: document.getElementById('core-slots'),
  statusSub: document.getElementById('status-sub'),
  banner: document.getElementById('game-banner'),
  draftModal: document.getElementById('draft-modal'),
  draftTimer: document.getElementById('draft-timer'),
  draftCards: document.getElementById('draft-cards'),
  summaryBadge: document.getElementById('summary-badge'),
  summaryTitle: document.getElementById('summary-title'),
  podium3dStage: document.getElementById('podium-3d-stage'),
  summaryTitles: document.getElementById('summary-titles'),
  summaryStandings: document.getElementById('summary-standings'),
  summaryUnderdog: document.getElementById('summary-underdog'),
  podiumActions: document.getElementById('podium-actions'),
  btnReturnLobby: document.getElementById('btn-return-lobby'),
  summaryTimerWrap: document.getElementById('summary-timer-wrap'),
  summaryProgress: document.getElementById('summary-progress'),
  btnSkipSummary: document.getElementById('btn-skip-summary'),
  summaryNextMsg: document.getElementById('summary-next-msg'),
};

let homeBackdrop = new HomeBackdrop3D(document.getElementById('home-3d-bg'));
let scene3D = null;
let lobbyPreview = null;
let podiumPreview = null;

function getScene3D() {
  if (!scene3D) scene3D = new SceneManager3D(els.threeStage, els.labelOverlay);
  return scene3D;
}
function getLobbyPreview() {
  if (!lobbyPreview) lobbyPreview = new LobbyPreview3D(els.lobby3dStage);
  return lobbyPreview;
}
function getPodiumPreview() {
  if (!podiumPreview) podiumPreview = new PodiumPreview3D(els.podium3dStage);
  return podiumPreview;
}

const MODE_3D = {
  arena: (sm, snap, id, t, dt) => renderArena3D(sm, snap, id, t, dt, mousePos),
  race: (sm, snap, id, t, dt) => renderRace3D(sm, snap, id, t, dt, mousePos),
  stealth: renderStealth3D,
  heist: renderHeist3D,
};

let myId = null;
let roomState = null;
let latestSnapshot = null;
const snapBuffer = new SnapshotBuffer();
let mousePos = { x: WORLD.WIDTH / 2, y: WORLD.HEIGHT / 2 };
const inputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  action: false,
  dash: false,
  mouseX: WORLD.WIDTH / 2,
  mouseY: WORLD.HEIGHT / 2,
};

let toastTimer = null;
let bannerTimer = null;
let lastDraftStamp = '';
let lastTickSec = -1;
let lastSummaryState = '';
let stateDurationTotal = 5500;

function showToast(text) {
  els.toast.textContent = text;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2000);
}

function showScreen(key) {
  Object.values(screens).forEach((s) => s.classList.remove('active'));
  screens[key]?.classList.add('active');
  if (homeBackdrop) homeBackdrop.active = key === 'home';
  if (lobbyPreview) lobbyPreview.active = key === 'lobby';
  if (podiumPreview) podiumPreview.active = key === 'summary' && roomState?.state === 'PODIUM';
  if (key === 'home' && homeBackdrop) homeBackdrop.resize();
  if (key === 'lobby') {
    const lp = getLobbyPreview();
    lp.active = true;
    lp.resize();
  }
  if (key === 'game') getScene3D().resize();
  if (key !== 'game') {
    els.customCrosshair.classList.add('hidden');
    els.threeStage.classList.remove('arena-aim');
    els.helpModal.classList.add('hidden');
  }
  if (key === 'summary' && podiumPreview) podiumPreview.resize();
}

function showBanner(text) {
  els.banner.textContent = text;
  els.banner.classList.remove('hidden');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => els.banner.classList.add('hidden'), 2600);
}

function pushKillFeed(text, color = '#ffd166') {
  const item = document.createElement('div');
  item.className = 'kill-item';
  item.style.borderColor = color;
  item.textContent = text;
  els.killFeed.prepend(item);
  while (els.killFeed.children.length > 4) els.killFeed.lastChild.remove();
  setTimeout(() => item.remove(), 4000);
}

const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom) {
  els.inputCode.value = urlRoom.toUpperCase();
  els.inputName.focus();
}

CHARACTERS.forEach((ch) => {
  const btn = document.createElement('button');
  btn.className = 'char-card';
  btn.dataset.character = ch.id;
  btn.innerHTML = `
    <span class="char-badge" style="background:${ch.defaultColor}">${ch.name[0]}</span>
    <div>
      <strong>${ch.name}</strong>
      <span>${ch.title}</span>
    </div>
  `;
  btn.onclick = () => socket.emit('updateProfile', { character: ch.id, color: ch.defaultColor });
  els.pickerChars.appendChild(btn);
});

COLORS.forEach((color) => {
  const btn = document.createElement('button');
  btn.className = 'pick-btn';
  btn.style.background = color;
  btn.dataset.color = color;
  btn.onclick = () => socket.emit('updateProfile', { color });
  els.pickerColors.appendChild(btn);
});

Object.values(MODES).forEach((m) => {
  const btn = document.createElement('button');
  btn.className = 'mode-toggle active';
  btn.dataset.mode = m.id;
  btn.innerHTML = `<strong>${m.name}</strong><span>${m.genre}</span>`;
  btn.onclick = () => {
    if (!roomState || !isHost()) return;
    const current = new Set(roomState.settings.selectedModes);
    if (current.has(m.id) && current.size > 1) current.delete(m.id);
    else current.add(m.id);
    socket.emit('updateSettings', { selectedModes: Array.from(current) });
  };
  els.modeToggles.appendChild(btn);
});

function isHost() {
  return roomState?.players?.find((p) => p.id === myId)?.isHost;
}

els.btnCreate.onclick = () => {
  sfx.ensureCtx();
  const name = els.inputName.value.trim() || 'Chủ Phòng';
  socket.emit('createRoom', { name }, (res) => {
    if (!res?.ok) {
      els.homeError.textContent = res?.error || 'Không tạo được phòng.';
      return;
    }
    myId = res.playerId;
    roomState = res.room;
    renderRoomUI();
  });
};

els.btnJoin.onclick = () => {
  sfx.ensureCtx();
  const name = els.inputName.value.trim() || 'Người Chơi';
  const code = els.inputCode.value.trim().toUpperCase();
  if (!code) {
    els.homeError.textContent = 'Nhập mã phòng 4 ký tự nhé!';
    return;
  }
  socket.emit('joinRoom', { code, name }, (res) => {
    if (!res?.ok) {
      els.homeError.textContent = res?.error || 'Lỗi vào phòng.';
      return;
    }
    myId = res.playerId;
    roomState = res.room;
    renderRoomUI();
  });
};

els.btnCopyLink.onclick = () => {
  if (!roomState) return;
  const link = `${window.location.origin}?room=${roomState.code}`;
  navigator.clipboard?.writeText(link);
  showToast(`Đã copy link phòng ${roomState.code}!`);
};

els.btnAddBot.onclick = () => socket.emit('manageBot', { action: 'add' });
els.btnRemoveBot.onclick = () => socket.emit('manageBot', { action: 'remove' });
els.btnRename.onclick = () => {
  const newName = els.lobbyNameInput.value.trim();
  if (newName) {
    socket.emit('updateProfile', { name: newName });
    showToast(`Đã đổi tên thành ${newName}`);
  }
};
els.lobbyNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') els.btnRename.click();
});
els.btnHelp.onclick = () => els.helpModal.classList.toggle('hidden');
els.helpModal.onclick = (e) => {
  if (e.target === els.helpModal) els.helpModal.classList.add('hidden');
};

els.durationOptions.querySelectorAll('.pill').forEach((pill) => {
  pill.onclick = () => {
    if (!isHost()) return;
    socket.emit('updateSettings', { roundDuration: Number(pill.dataset.dur) });
  };
});

els.btnStart.onclick = () => {
  els.lobbyError.textContent = '';
  socket.emit('startMatch', null, (res) => {
    if (res?.error) els.lobbyError.textContent = res.error;
  });
};

els.btnReturnLobby.onclick = () => socket.emit('returnLobby');
els.btnSkipRoulette.onclick = () => socket.emit('skipWait');
els.btnSkipSummary.onclick = () => socket.emit('skipWait');

els.btnMute.onclick = () => {
  sfx.muted = !sfx.muted;
  els.btnMute.textContent = sfx.muted ? '🔇' : '🔊';
};

document.querySelectorAll('.emote-btn').forEach((btn) => {
  btn.onclick = () => socket.emit('emote', { key: Number(btn.dataset.emote) });
});

function renderRoomUI() {
  if (!roomState) return;
  const host = isHost();
  const me = roomState.players.find((p) => p.id === myId);

  if (roomState.state !== 'ROUND_END' && roomState.state !== 'PODIUM') {
    lastSummaryState = '';
  }

  if (roomState.state === 'LOBBY') {
    showScreen('lobby');
    els.lobbyCode.textContent = roomState.code;
    els.lobbyCount.textContent = roomState.players.length;
    els.selectedModesCount.textContent = `${roomState.settings.selectedModes.length} vòng`;
    els.lobbyPlayers.innerHTML = '';
    roomState.players.forEach((p) => {
      const charDef = CHARACTERS.find((c) => c.id === p.character);
      const li = document.createElement('li');
      li.className = `player-item ${p.id === myId ? 'is-me' : ''}`;
      li.innerHTML = `
        <div class="player-identity">
          <span class="avatar-dot" style="background:${p.color}">${(p.name || 'P')[0].toUpperCase()}</span>
          <div>
            <div>${p.name}</div>
            <div class="muted" style="font-size:11px;">${charDef?.name || p.character}</div>
          </div>
        </div>
        <span class="role-tag ${p.isHost ? 'host' : ''}">${p.isHost ? '👑 CHỦ PHÒNG' : p.isBot ? '🤖 BOT' : 'SẴN SÀNG'}</span>
      `;
      els.lobbyPlayers.appendChild(li);
    });

    if (me) {
      const charDef = CHARACTERS.find((c) => c.id === me.character) || CHARACTERS[0];
      els.previewCharName.textContent = `${charDef.name} — ${charDef.title}`;
      els.previewCharDesc.textContent = charDef.tagline;
      if (document.activeElement !== els.lobbyNameInput) els.lobbyNameInput.value = me.name;
      getLobbyPreview().setCharacter(me.character, me.color);
    }

    els.hostBotControls.classList.toggle('hidden', !host);
    els.btnStart.classList.toggle('hidden', !host);
    els.waitHostMsg.classList.toggle('hidden', host);

    els.pickerChars.querySelectorAll('.char-card').forEach((b) => {
      b.classList.toggle('selected', b.dataset.character === me?.character);
    });
    els.pickerColors.querySelectorAll('.pick-btn').forEach((b) => {
      b.classList.toggle('selected', b.dataset.color === me?.color);
    });

    els.durationOptions.querySelectorAll('.pill').forEach((pill) => {
      pill.classList.toggle('active', Number(pill.dataset.dur) === roomState.settings.roundDuration);
      pill.disabled = !host;
    });
    els.modeToggles.querySelectorAll('.mode-toggle').forEach((btn) => {
      btn.classList.toggle('active', roomState.settings.selectedModes.includes(btn.dataset.mode));
      btn.disabled = !host;
    });
  } else if (roomState.state === 'ROULETTE') {
    showScreen('roulette');
    stateDurationTotal = 5500;
    const mode = roomState.nextMode || Object.values(MODES)[0];
    els.rouletteRound.textContent = `VÒNG ${roomState.roundIndex + 1} / ${roomState.totalRounds}`;
    els.rouletteGenrePill.textContent = mode.genre.toUpperCase();
    els.rouletteGenrePill.style.background = mode.accent || '#ffd166';
    els.rouletteName.textContent = mode.name;
    els.rouletteDesc.textContent = mode.tagline;
    els.rouletteGlitchName.textContent = roomState.glitch?.name || 'Bình thường';
    els.rouletteGlitchDesc.textContent = roomState.glitch?.desc || '';
    els.rouletteControls.textContent = mode.controls;
    els.btnSkipRoulette.classList.toggle('hidden', !host);
    latestSnapshot = null;
    snapBuffer.reset();
    lastTickSec = -1;
    els.draftModal.classList.add('hidden');
    els.killFeed.innerHTML = '';
    els.activeCards.innerHTML = '';
  } else if (roomState.state === 'PLAYING') {
    showScreen('game');
    const modeId = roomState.currentModeId || roomState.settings.selectedModes[roomState.roundIndex] || 'arena';
    const mode = MODES[modeId];
    if (mode) {
      els.hudMode.textContent = mode.name;
      els.helpModeTitle.textContent = mode.name;
      els.helpModeDesc.textContent = `${mode.tagline} (${roomState.glitch?.name}: ${roomState.glitch?.desc})`;
      els.helpModeControls.textContent = `Điều khiển: ${mode.controls}`;
    }
    const isArena = modeId === 'arena';
    els.threeStage.classList.toggle('arena-aim', isArena);
    els.customCrosshair.classList.toggle('hidden', !isArena);
    els.hudGlitch.textContent = `Glitch: ${roomState.glitch?.name || ''}`;
  } else if (roomState.state === 'ROUND_END' || roomState.state === 'PODIUM') {
    showScreen('summary');
    stateDurationTotal = 9000;
    const s = roomState.summary;
    const isPodium = roomState.state === 'PODIUM';
    if (lastSummaryState !== roomState.state) {
      lastSummaryState = roomState.state;
      sfx.fanfare();
    }

    els.summaryBadge.textContent = isPodium ? 'CHUNG CUỘC' : `KẾT THÚC VÒNG ${s.roundNumber}/${s.totalRounds}`;
    els.summaryTitle.textContent = isPodium ? '🏆 VINH DANH NHÀ VÔ ĐỊCH' : s.mode.name;

    els.summaryTitles.innerHTML = '';
    (s.titles || []).forEach((t) => {
      const chip = document.createElement('span');
      chip.className = 'title-chip';
      chip.innerHTML = `<strong style="color:${t.color}">${t.player}</strong> • ${t.title}`;
      els.summaryTitles.appendChild(chip);
    });

    const sorted = isPodium
      ? [...s.standings].sort((a, b) => b.totalScore - a.totalScore)
      : s.standings;

    els.podium3dStage.classList.toggle('hidden', !isPodium);
    if (isPodium) {
      const pp = getPodiumPreview();
      pp.active = true;
      pp.resize();
      pp.setWinners(sorted);
    }

    const medals = ['🥇', '🥈', '🥉'];
    els.summaryStandings.innerHTML = '';
    sorted.forEach((row, idx) => {
      const div = document.createElement('div');
      div.className = `standing-row ${idx === 0 ? 'rank-1' : ''}`;
      div.innerHTML = `
        <div class="player-identity">
          <strong>${medals[idx] || `#${idx + 1}`}</strong>
          <span class="swatch" style="background:${row.color}"></span>
          <span>${row.name}</span>
        </div>
        <div>
          <span class="muted" style="margin-right:10px;">Vòng: ${row.roundScore}đ (+${row.awardedMatchPoints})</span>
          <strong style="color:var(--gold)">Tổng: ${row.totalScore}đ</strong>
        </div>
      `;
      els.summaryStandings.appendChild(div);
    });

    if (s.underdogGift && !isPodium) {
      els.summaryUnderdog.classList.remove('hidden');
      els.summaryUnderdog.innerHTML = `<strong>⚡ Trợ Giúp Top Dưới:</strong> ${s.underdogGift.playerName} nhận thẻ <em>${s.underdogGift.card.name}</em> (${s.underdogGift.card.desc})`;
    } else {
      els.summaryUnderdog.classList.add('hidden');
    }

    els.podiumActions.classList.toggle('hidden', !(isPodium && host));
    els.summaryTimerWrap.classList.toggle('hidden', isPodium);
    els.btnSkipSummary.classList.toggle('hidden', isPodium || !host);
    els.summaryNextMsg.classList.toggle('hidden', isPodium);
  }
}

socket.on('roomState', (data) => {
  roomState = data;
  renderRoomUI();
});

socket.on('emote', (em) => {
  sfx.emote(em.pitch);
  const target = latestSnapshot?.players?.find((p) => p.id === em.playerId);
  if (target && latestSnapshot) {
    if (latestSnapshot.mode === 'race') {
      const p = toWorldXY(target.x, target.y);
      getScene3D().spawnFloatingLabel(p.x, p.y + 1.6, 0, em.label, em.color);
    } else {
      const p = toWorldXZ(target.x, target.y);
      getScene3D().spawnFloatingLabel(p.x, 2.2, p.z, em.label, em.color);
    }
  } else {
    showBanner(`${em.name}: ${em.label}`);
  }
});

const CORE_COLOR_MAP = { BLUE: '#4cc9f0', GOLD: '#ffd166', DIAMOND: '#e0aaff', BOMB: '#ff4d6d' };

socket.on('gameState', ({ snapshot, events }) => {
  latestSnapshot = snapshot;
  snapBuffer.push(snapshot);

  const rem = Math.max(0, Math.ceil(snapshot.duration - snapshot.elapsed));
  if (rem <= 5 && rem > 0 && rem !== lastTickSec) {
    lastTickSec = rem;
    sfx.tick();
  }
  const mins = String(Math.floor(rem / 60)).padStart(2, '0');
  const secs = String(Math.ceil(rem % 60)).padStart(2, '0');
  els.hudTimer.textContent = `${mins}:${secs}`;
  els.hudPhase.textContent =
    snapshot.phase === 3 ? 'OVERTIME x2!' : snapshot.phase === 2 ? 'GIAI ĐOẠN 2' : 'GIAI ĐOẠN 1';

  const topPlayers = [...(snapshot.players || [])].sort((a, b) => b.score - a.score).slice(0, 4);
  els.hudScoreboard.innerHTML = topPlayers
    .map((p, idx) => `<span class="mini-score-pill" style="border-color:${p.color}">#${idx + 1} ${p.name}: <strong>${p.score}</strong></span>`)
    .join('');

  const me = snapshot.players?.find((p) => p.id === myId);
  const isGhostNow = Boolean(
    me && !me.alive && (snapshot.mode === 'arena' || snapshot.mode === 'stealth' || (snapshot.mode === 'race' && snapshot.subPhase === 'RUN'))
  );
  els.ghostBanner.classList.toggle('hidden', !isGhostNow);

  if (me) {
    els.statusName.textContent = me.name;
    els.statusName.style.color = me.color;
    els.statusScore.textContent = `${me.score}đ`;

    els.dashTrack.classList.toggle('hidden', snapshot.mode !== 'arena');
    els.coreSlots.classList.toggle('hidden', snapshot.mode !== 'heist');

    if (snapshot.mode === 'arena') {
      const pct = Math.max(0, Math.min(100, (me.hp / me.maxHp) * 100));
      els.statusHpFill.style.width = `${pct}%`;
      const dashReady = Math.max(0, Math.min(100, (1 - (me.dashCd || 0) / 2.0) * 100));
      els.statusDashFill.style.width = `${dashReady}%`;
      els.statusSub.textContent = me.alive
        ? `HP ${me.hp}/${me.maxHp} • ${me.dashCd > 0 ? `Dash ${me.dashCd}s` : 'Dash sẵn sàng'}`
        : `Hồn ma (${me.ghostCd}s)`;
      const counts = new Map();
      (me.cards || []).forEach((cid) => counts.set(cid, (counts.get(cid) || 0) + 1));
      els.activeCards.innerHTML = Array.from(counts.entries())
        .map(([cid, n]) => {
          const def = ARENA_CARDS.find((c) => c.id === cid);
          return `<span class="card-pill">${def?.name || cid}${n > 1 ? ` x${n}` : ''}</span>`;
        })
        .join('');
    } else {
      els.activeCards.innerHTML = '';
      if (snapshot.mode === 'stealth') {
        els.statusHpFill.style.width = `${(snapshot.myHackProgress || 0) * 100}%`;
        els.statusSub.textContent =
          snapshot.myHackProgress > 0
            ? `Đang hack: ${Math.round(snapshot.myHackProgress * 100)}%`
            : snapshot.myStrikeCd > 0
            ? `Đấm hồi: ${snapshot.myStrikeCd}s`
            : 'Click/Space để Đấm bắt người thật';
      } else if (snapshot.mode === 'heist') {
        els.statusHpFill.style.width = `${Math.min(100, (me.carrying?.length || 0) * 25)}%`;
        els.coreSlots.innerHTML = [0, 1, 2, 3]
          .map((slot) => {
            const item = me.carrying?.[slot];
            const bg = item ? CORE_COLOR_MAP[item.kind] : 'rgba(255,255,255,0.06)';
            return `<span class="core-slot" style="background:${bg}"></span>`;
          })
          .join('');
        els.statusSub.textContent = `Mang ${me.carrying?.length || 0}/4 lõi • Đẩy: ${me.pushCd > 0 ? `${me.pushCd}s` : 'Sẵn sàng'}`;
      } else if (snapshot.mode === 'race') {
        els.statusHpFill.style.width = snapshot.subPhase === 'BUILD' ? '100%' : me.finished ? '100%' : me.alive ? '65%' : '0%';
        els.statusSub.textContent =
          snapshot.subPhase === 'BUILD'
            ? `Lượt ${snapshot.heat}/${snapshot.maxHeats} • Đặt bẫy trước khi chạy`
            : me.finished
            ? 'Đã về đích!'
            : me.alive
            ? `Lượt ${snapshot.heat}/${snapshot.maxHeats} • Đang chạy đua`
            : `Hồn ma (${me.ghostCd}s)`;
      }
    }
  }

  // Dedicated Race Build Card
  if (snapshot.mode === 'race' && snapshot.subPhase === 'BUILD') {
    els.buildCard.classList.remove('hidden');
    els.buildHeat.textContent = `${snapshot.heat}/${snapshot.maxHeats}`;
    els.buildTimer.textContent = `${Math.ceil(snapshot.subTimer)}s`;
    if (snapshot.buildTool) {
      els.buildSwatch.style.background = snapshot.buildTool.color;
      els.buildToolName.textContent = snapshot.buildTool.name;
      els.buildToolDesc.textContent = snapshot.buildTool.desc;
    }
    els.buildHint.textContent = snapshot.hasPlaced
      ? '✅ Đã đặt xong! Chờ mọi người hoàn tất...'
      : 'Click lên vùng trống trên bản đồ để đặt (tránh 2 vòng đỏ)';
  } else {
    els.buildCard.classList.add('hidden');
  }

  const bombHeld = me?.carrying?.find((c) => c.kind === 'BOMB');
  if (snapshot.mode === 'race' && snapshot.subPhase === 'RUN') {
    els.subHud.classList.remove('hidden');
    els.subHud.textContent = `LƯỢT ${snapshot.heat}/${snapshot.maxHeats} • CHẠY VỀ ĐÍCH! (${Math.ceil(snapshot.subTimer)}s)`;
  } else if (snapshot.mode === 'stealth' && snapshot.blackout) {
    els.subHud.classList.remove('hidden');
    els.subHud.textContent = '🌑 CÚP ĐIỆN! CẨN THẬN SAU LƯNG!';
  } else if (snapshot.mode === 'heist' && bombHeld) {
    els.subHud.classList.remove('hidden');
    els.subHud.textContent = `💣 BOM NỔ SAU ${bombHeld.bombTimer}s — CHẠY VÀO KHO ĐỊCH!`;
  } else {
    els.subHud.classList.add('hidden');
  }

  if (snapshot.draft && !snapshot.draft.picked) {
    els.draftModal.classList.remove('hidden');
    els.draftTimer.textContent = Math.ceil(snapshot.draft.remaining);
    const stamp = snapshot.draft.choices.map((c) => c.id).join(',');
    if (stamp !== lastDraftStamp) {
      lastDraftStamp = stamp;
      els.draftCards.innerHTML = '';
      snapshot.draft.choices.forEach((card) => {
        const btn = document.createElement('button');
        btn.className = 'draft-card';
        btn.innerHTML = `<strong>${card.name}</strong><span>${card.desc}</span>`;
        btn.onclick = () => {
          sfx.cardPick();
          socket.emit('modeAction', { type: 'pickCard', cardId: card.id });
          els.draftModal.classList.add('hidden');
        };
        els.draftCards.appendChild(btn);
      });
    }
  } else {
    els.draftModal.classList.add('hidden');
    lastDraftStamp = '';
  }

  const isSide = snapshot.mode === 'race';
  const mapPos = (sx, sy) => (isSide ? { ...toWorldXY(sx, sy), z: 0 } : { x: toWorldXZ(sx, sy).x, y: 0.4, z: toWorldXZ(sx, sy).z });

  for (const ev of events || []) {
    const s3 = getScene3D();
    if (ev.type === 'banner') showBanner(ev.text);
    else if (ev.type === 'shoot') {
      sfx.shoot();
      if (ev.ownerId) s3.triggerPlayerAction(ev.ownerId, 'shoot');
      const p = mapPos(ev.x, ev.y);
      s3.spawnMuzzleFlash(p.x, 0, p.z, ev.angle || 0, ev.isLaser ? '#ffd166' : '#00f5d4');
    } else if (ev.type === 'hit') {
      sfx.hit();
      if (ev.attackerId === myId) {
        sfx.hitmarker();
        els.hitmarker.classList.add('flash');
        setTimeout(() => els.hitmarker.classList.remove('flash'), 110);
      }
      if (ev.targetId) s3.triggerPlayerAction(ev.targetId, 'hit');
      const p = mapPos(ev.x, ev.y);
      if (ev.dmg) s3.spawnFloatingLabel(p.x, 1.8, p.z, `-${ev.dmg}`, '#ff4d6d');
      s3.spawnParticles(p.x, p.y, p.z, '#ff4d6d', 10, 4.5);
      s3.triggerShake(0.25);
    } else if (ev.type === 'strike') {
      sfx.jump();
      if (ev.actorId) s3.triggerPlayerAction(ev.actorId, 'strike');
    } else if (ev.type === 'kill') {
      sfx.explosion();
      const p = mapPos(ev.x, ev.y);
      s3.spawnParticles(p.x, p.y, p.z, ev.color || '#ffd166', 22, 7);
      s3.spawnShockwave(p.x, isSide ? p.y : 0.05, p.z, ev.color || '#ffd166', 3.5);
      pushKillFeed(`${ev.killerName} hạ ${ev.victimName}`, ev.color || '#ffd166');
      s3.triggerShake(0.5);
    } else if (ev.type === 'explosion') {
      sfx.explosion();
      const p = mapPos(ev.x, ev.y);
      s3.spawnParticles(p.x, p.y, p.z, ev.color || '#ff9f1c', 28, 8);
      s3.spawnShockwave(p.x, 0.05, p.z, ev.color || '#ff9f1c', 4.8);
      s3.triggerShake(0.75);
    } else if (ev.type === 'jump') {
      sfx.jump();
    } else if (ev.type === 'goal') {
      sfx.goal();
      const p = mapPos(ev.x, ev.y);
      s3.spawnParticles(p.x, p.y, p.z, '#00f5d4', 18, 6);
      if (ev.name) pushKillFeed(ev.name, '#00f5d4');
    } else if (ev.type === 'alarm') {
      sfx.alarm();
      const p = mapPos(ev.x, ev.y);
      s3.spawnFloatingLabel(p.x, 2.0, p.z, ev.name || 'LỘ RỒI!', '#ff4d6d');
      pushKillFeed(`BÁO ĐỘNG: ${ev.name}`, '#ff4d6d');
    } else if (ev.type === 'ghostPulse') {
      sfx.hit();
      const p = mapPos(ev.x, ev.y);
      s3.spawnShockwave(p.x, 0.05, p.z, '#a8b2d1', 3.8);
    } else if (ev.type === 'dash') {
      const p = mapPos(ev.x, ev.y);
      s3.spawnParticles(p.x, p.y, p.z, ev.color || '#fff', 7, 3);
    }
  }
});

function update3DMouse(e) {
  if (!scene3D) return;
  if (!els.customCrosshair.classList.contains('hidden')) {
    els.customCrosshair.style.left = `${e.clientX}px`;
    els.customCrosshair.style.top = `${e.clientY}px`;
  }
  const isSide = latestSnapshot?.mode === 'race';
  mousePos = scene3D.getMouseWorldOnPlane(e.clientX, e.clientY, isSide);
  inputState.mouseX = mousePos.x;
  inputState.mouseY = mousePos.y;
}

els.threeStage.addEventListener('mousemove', update3DMouse);
els.threeStage.addEventListener('mousedown', (e) => {
  sfx.ensureCtx();
  update3DMouse(e);
  if (latestSnapshot?.mode === 'race' && latestSnapshot.subPhase === 'BUILD') {
    socket.emit('modeAction', { type: 'placeTrap', x: mousePos.x, y: mousePos.y });
    return;
  }
  inputState.action = true;
});
window.addEventListener('mouseup', () => {
  inputState.action = false;
});

const KEY_MAP = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'dash',
};

window.addEventListener('keydown', (e) => {
  if (document.activeElement?.tagName === 'INPUT') return;
  if (e.code === 'Tab' && roomState?.state === 'PLAYING') {
    e.preventDefault();
    els.helpModal.classList.toggle('hidden');
    return;
  }
  if (EMOTES[e.key] && roomState?.state === 'PLAYING') {
    socket.emit('emote', { key: Number(e.key) });
    return;
  }
  const prop = KEY_MAP[e.code];
  if (prop) {
    if (e.code === 'Space') e.preventDefault();
    inputState[prop] = true;
  }
});

window.addEventListener('keyup', (e) => {
  const prop = KEY_MAP[e.code];
  if (prop) inputState[prop] = false;
});

window.addEventListener('resize', () => {
  if (homeBackdrop) homeBackdrop.resize();
  if (scene3D) scene3D.resize();
  if (lobbyPreview) lobbyPreview.resize();
  if (podiumPreview) podiumPreview.resize();
});

document.body.dataset.appReady = 'true';

setInterval(() => {
  if (roomState?.state === 'PLAYING') {
    socket.emit('input', inputState);
  }
  if (roomState?.stateEndsAt) {
    const msLeft = Math.max(0, roomState.stateEndsAt - Date.now());
    const secs = Math.ceil(msLeft / 1000);
    const pct = Math.min(100, (msLeft / stateDurationTotal) * 100);
    if (roomState.state === 'ROULETTE') {
      els.rouletteCountdown.textContent = `Vào trận sau ${secs}s...`;
      els.rouletteProgress.style.width = `${pct}%`;
    } else if (roomState.state === 'ROUND_END') {
      els.summaryNextMsg.textContent = `Vòng tiếp theo sau ${secs}s...`;
      els.summaryProgress.style.width = `${pct}%`;
    }
  }
}, 1000 / WORLD.TICK_RATE);

let lastFrame = performance.now();
function frameLoop(now) {
  const dt = Math.max(0, Math.min(0.05, (now - lastFrame) / 1000));
  lastFrame = now;
  if (roomState?.state === 'PLAYING') {
    const renderSnap = snapBuffer.sample(now) || latestSnapshot;
    if (renderSnap) {
      getScene3D().renderFrame(now / 1000, dt, MODE_3D[renderSnap.mode], renderSnap, myId);
    }
  }
  requestAnimationFrame(frameLoop);
}
requestAnimationFrame(frameLoop);
