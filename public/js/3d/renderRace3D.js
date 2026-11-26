import * as THREE from 'three';
import { WORLD } from '/shared/constants.js';
import { animateCharacterRig, S, toWorldXY } from '/js/3d/sceneManager.js';

function createTrapMesh(kind) {
  if (kind === 'saw') {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: '#ff4d6d', emissive: '#ff4d6d', emissiveIntensity: 0.65, metalness: 0.5 })
    );
    disc.rotation.x = Math.PI / 2;
    const teeth = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.98, 0.12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.75 })
    );
    const teeth2 = teeth.clone();
    teeth2.rotation.z = Math.PI / 4;
    g.add(disc, teeth, teeth2);
    return g;
  }
  if (kind === 'turret') {
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.92, 0.92),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.35, metalness: 0.25 })
    );
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 0.7, 10),
      new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7 })
    );
    barrel.rotation.z = Math.PI / 2;
    barrel.position.x = 0.48;
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.2 })
    );
    eye.position.set(0, 0.25, 0.44);
    g.add(base, barrel, eye);
    return g;
  }
  if (kind === 'bounce') {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(2.75, 0.35, 1.4),
      new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#4ade80', emissiveIntensity: 0.45 })
    );
    const coil = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.1, 8, 20),
      new THREE.MeshStandardMaterial({ color: '#bbf7d0', emissive: '#86efac', emissiveIntensity: 0.6 })
    );
    coil.rotation.x = Math.PI / 2;
    coil.position.y = 0.22;
    g.add(plate, coil);
    return g;
  }
  const colors = {
    platform: '#38bdf8',
    ice: '#bae6fd',
    boost: '#facc15',
  };
  return new THREE.Mesh(
    new THREE.BoxGeometry(2.75, 0.5, 1.4),
    new THREE.MeshStandardMaterial({
      color: colors[kind] || '#38bdf8',
      emissive: colors[kind] || '#38bdf8',
      emissiveIntensity: kind === 'boost' ? 0.45 : 0.12,
      roughness: kind === 'ice' ? 0.08 : 0.4,
      metalness: kind === 'ice' ? 0.25 : 0.15,
    })
  );
}

export function renderRace3D(sm, snap, myId, time, dt, mousePos) {
  const state = sm.modeGroup.userData;
  if (!state.init) {
    state.init = true;
    state.trapMeshes = new Map();
    state.projPool = [];

    // Volcanic magma trench below course
    state.lava = new THREE.Mesh(
      new THREE.BoxGeometry(WORLD.WIDTH * S + 18, 0.7, 10),
      new THREE.MeshStandardMaterial({
        color: '#7f1d1d',
        emissive: '#ea580c',
        emissiveIntensity: 0.55,
        roughness: 0.45,
      })
    );
    state.lava.position.set(0, -0.25, 0);
    sm.modeGroup.add(state.lava);

    // Base platforms with crisp top trim
    const platMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.3 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#38bdf8', emissiveIntensity: 0.22 });
    for (const pl of snap.platforms || []) {
      const pos = toWorldXY(pl.x + pl.w / 2, pl.y + pl.h / 2);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(pl.w * S, pl.h * S, 1.8), platMat);
      mesh.position.set(pos.x, pos.y, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const top = new THREE.Mesh(new THREE.BoxGeometry(pl.w * S, 0.08, 1.84), trimMat);
      top.position.y = (pl.h * S) / 2;
      mesh.add(top);
      sm.modeGroup.add(mesh);
    }

    // Start Pad
    const stPos = toWorldXY(snap.start.x, snap.start.y);
    const startPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.95, 0.2, 20),
      new THREE.MeshStandardMaterial({ color: '#00f5d4', emissive: '#00f5d4', emissiveIntensity: 0.55 })
    );
    startPad.position.set(stPos.x, stPos.y - 0.65, 0);
    sm.modeGroup.add(startPad);

    // 3D Goal Archway + Rotating Trophy Crystal
    const gPos = toWorldXY(snap.goal.x, snap.goal.y);
    const archGroup = new THREE.Group();
    archGroup.position.set(gPos.x, gPos.y - 0.6, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.4, roughness: 0.25 });
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.3, 10), postMat);
    postL.position.set(-0.9, 1.15, 0);
    const postR = postL.clone();
    postR.position.x = 0.9;
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.42, 0.18),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 0.45 })
    );
    banner.position.set(0, 2.2, 0);
    archGroup.add(postL, postR, banner);
    sm.modeGroup.add(archGroup);

    state.goalCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.52, 0),
      new THREE.MeshStandardMaterial({ color: '#ffd166', emissive: '#ffd166', emissiveIntensity: 1.0 })
    );
    state.goalCrystal.position.set(gPos.x, gPos.y + 0.35, 0);
    sm.modeGroup.add(state.goalCrystal);

    // Build preview ghost
    state.preview = new THREE.Mesh(
      new THREE.BoxGeometry(2.75, 0.5, 1.4),
      new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.55 })
    );
    state.preview.visible = false;
    sm.modeGroup.add(state.preview);

    // Safe-zone forbidden rings visible only during BUILD phase
    const forbidMat = new THREE.MeshBasicMaterial({
      color: '#ff4d6d',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
    });
    state.forbidStart = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.25, 36), forbidMat);
    state.forbidStart.position.set(stPos.x, stPos.y, 0.2);
    state.forbidGoal = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.25, 36), forbidMat);
    state.forbidGoal.position.set(gPos.x, gPos.y, 0.2);
    sm.modeGroup.add(state.forbidStart, state.forbidGoal);
  }

  state.goalCrystal.rotation.y = time * 2.4;
  state.lava.position.y = -0.25 + Math.sin(time * 2.2) * 0.08;

  for (const tr of snap.traps || []) {
    let tm = state.trapMeshes.get(tr.id);
    if (!tm) {
      tm = createTrapMesh(tr.kind);
      const pos = toWorldXY(tr.x + tr.w / 2, tr.y + tr.h / 2);
      tm.position.set(pos.x, pos.y, 0);
      if (['platform', 'ice', 'boost', 'bounce'].includes(tr.kind)) {
        tm.scale.set((tr.w * S) / 2.75, 1, 1);
      } else if (tr.kind === 'saw') {
        tm.scale.setScalar((tr.w * S) / 1.0);
      }
      if (tr.kind === 'turret' && tr.dir < 0) tm.rotation.y = Math.PI;
      sm.modeGroup.add(tm);
      state.trapMeshes.set(tr.id, tm);
    }
    if (tr.kind === 'saw') tm.rotation.z = time * 7;
  }

  const projs = snap.projectiles || [];
  while (state.projPool.length < projs.length) {
    const pm = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#ff9f1c', emissive: '#ff9f1c', emissiveIntensity: 1.4 })
    );
    sm.modeGroup.add(pm);
    state.projPool.push(pm);
  }
  for (let i = 0; i < state.projPool.length; i++) {
    const pm = state.projPool[i];
    pm.visible = i < projs.length;
    if (pm.visible) {
      const pos = toWorldXY(projs[i].x, projs[i].y);
      pm.position.set(pos.x, pos.y, 0);
    }
  }

  const showBuildGuides = snap.subPhase === 'BUILD' && !snap.hasPlaced && snap.buildTool;
  state.forbidStart.visible = snap.subPhase === 'BUILD';
  state.forbidGoal.visible = snap.subPhase === 'BUILD';

  if (showBuildGuides && mousePos) {
    const px = Math.max(260, Math.min(WORLD.WIDTH - 340, Math.round(mousePos.x / 20) * 20));
    const py = Math.max(180, Math.min(WORLD.HEIGHT - 140, Math.round(mousePos.y / 20) * 20));
    const tooClose =
      Math.hypot(px - snap.start.x, py - snap.start.y) < 130 ||
      Math.hypot(px - snap.goal.x, py - snap.goal.y) < 130;
    const w = snap.buildTool.id === 'saw' ? 50 : snap.buildTool.id === 'turret' ? 44 : 145;
    const h = snap.buildTool.id === 'saw' ? 50 : snap.buildTool.id === 'turret' ? 44 : 24;
    const wp = toWorldXY(px + w / 2, py + h / 2);
    state.preview.visible = true;
    state.preview.position.set(wp.x, wp.y, 0);
    state.preview.scale.set((w * S) / 2.75, (h * S) / 0.5, 1);
    state.preview.material.color.set(tooClose ? '#ff4d6d' : snap.buildTool.color);
  } else {
    state.preview.visible = false;
  }

  const activeIds = new Set();
  let playerIdx = 0;
  for (const p of snap.players || []) {
    activeIds.add(p.id);
    const isMe = p.id === myId;
    const rig = sm.getOrCreateRig(p.id, p.character || 'knight', p.color);
    const useGhost = !p.alive || p.finished;
    const sx = useGhost ? p.ghostX : p.x;
    const sy = useGhost ? p.ghostY : p.y;
    const wp = toWorldXY(sx, sy);

    // Face movement direction instead of moonwalking!
    if ((p.vx || 0) < -0.35) rig.lastRaceYaw = -Math.PI / 2;
    else if ((p.vx || 0) > 0.35) rig.lastRaceYaw = Math.PI / 2;

    animateCharacterRig(
      rig,
      {
        x: wp.x,
        y: wp.y - 0.38,
        z: 0,
        vx: p.vx || 0,
        vz: 0,
        yaw: snap.subPhase === 'BUILD' ? Math.PI / 2 : rig.lastRaceYaw,
        scale: p.r / 14,
        airborne: !useGhost && !p.onGround && snap.subPhase === 'RUN',
        isGhost: useGhost,
        cheer: p.finished,
        isMe,
        time,
      },
      dt
    );

    const staggerY = snap.subPhase === 'BUILD' ? playerIdx * 0.55 : 0;
    playerIdx++;
    sm.updateLabel(
      p.id,
      new THREE.Vector3(rig.root.position.x, rig.root.position.y + 1.55 + staggerY, 0),
      useGhost ? (p.finished ? `${p.name} (Về Đích)` : `${p.name} (Ma)`) : p.name,
      p.color,
      isMe
    );
  }
  sm.pruneRigs(activeIds);
  sm.frameSideCourse();
}
