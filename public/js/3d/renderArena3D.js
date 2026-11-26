import * as THREE from 'three';
import { WORLD } from '/shared/constants.js';
import { animateCharacterRig, S, toWorldXZ } from '/js/3d/sceneManager.js';

function syncPool(parent, pool, count, makeFn) {
  while (pool.length < count) {
    const m = makeFn();
    parent.add(m);
    pool.push(m);
  }
  for (let i = 0; i < pool.length; i++) {
    pool[i].visible = i < count;
  }
}

export function renderArena3D(sm, snap, myId, time, dt, mousePos) {
  const state = sm.modeGroup.userData;
  if (!state.init) {
    state.init = true;
    state.bullets = [];
    state.mines = [];
    state.crates = [];

    // Local player tactical aim sightline
    const aimGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.72, 0),
      new THREE.Vector3(0, 0.72, 2),
    ]);
    state.aimLine = new THREE.Line(
      aimGeo,
      new THREE.LineBasicMaterial({ color: '#00f5d4', transparent: true, opacity: 0.45 })
    );
    state.aimLine.visible = false;
    sm.modeGroup.add(state.aimLine);

    // Center tactical arena ring decal
    const centerDecal = new THREE.Mesh(
      new THREE.RingGeometry(3.4, 3.7, 48),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.25 })
    );
    centerDecal.rotation.x = -Math.PI / 2;
    centerDecal.position.y = 0.02;
    sm.modeGroup.add(centerDecal);

    // Corner beacons
    const beaconGeo = new THREE.CylinderGeometry(0.28, 0.35, 1.8, 12);
    const beaconMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.6, roughness: 0.3 });
    const tipMat = new THREE.MeshStandardMaterial({ color: '#00f5d4', emissive: '#00f5d4', emissiveIntensity: 0.8 });
    const rw = (WORLD.WIDTH * S) / 2 - 0.7;
    const rh = (WORLD.HEIGHT * S) / 2 - 0.7;
    for (const [bx, bz] of [[-rw, -rh], [rw, -rh], [-rw, rh], [rw, rh]]) {
      const b = new THREE.Mesh(beaconGeo, beaconMat);
      b.position.set(bx, 0.9, bz);
      b.castShadow = true;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), tipMat);
      tip.position.y = 1.05;
      b.add(tip);
      sm.modeGroup.add(b);
    }

    const wallMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.35 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#0284c7',
      emissive: '#38bdf8',
      emissiveIntensity: 0.24,
      roughness: 0.25,
    });
    for (const w of snap.walls || []) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w * S, 1.5, w.h * S), wallMat);
      const pos = toWorldXZ(w.x + w.w / 2, w.y + w.h / 2);
      mesh.position.set(pos.x, 0.75, pos.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w.w * S + 0.08, 0.12, w.h * S + 0.08), trimMat);
      cap.position.y = 0.76;
      mesh.add(cap);
      sm.modeGroup.add(mesh);
    }

    // Powerup pedestal & crystal
    state.powerup = new THREE.Group();
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.5, 0),
      new THREE.MeshStandardMaterial({ color: '#ffd166', emissive: '#ffd166', emissiveIntensity: 1.4 })
    );
    crystal.castShadow = true;
    const holoRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.8, 24),
      new THREE.MeshBasicMaterial({ color: '#ffd166', side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    holoRing.rotation.x = -Math.PI / 2;
    holoRing.position.y = -0.75;
    state.powerup.add(crystal, holoRing);
    state.powerup.userData = { crystal, holoRing };
    sm.modeGroup.add(state.powerup);
  }

  // Dynamic Rapier Physics Crates
  const crates = snap.crates || [];
  syncPool(sm.modeGroup, state.crates, crates.length, () => {
    const grp = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 1.0, 1.0),
      new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.55, metalness: 0.15 })
    );
    box.castShadow = true;
    box.receiveShadow = true;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 0.2, 1.04),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 0.35 })
    );
    grp.add(box, band);
    return grp;
  });
  crates.forEach((c, i) => {
    const pos = toWorldXZ(c.x, c.y);
    const m = state.crates[i];
    m.position.set(pos.x, 0.5, pos.z);
    m.rotation.y = c.rotY || 0;
  });

  // Powerup
  if (snap.powerup) {
    const p = toWorldXZ(snap.powerup.x, snap.powerup.y);
    const col = snap.powerup.kind === 'LASER' ? '#ffd166' : '#80ed99';
    state.powerup.visible = true;
    state.powerup.position.set(p.x, 0.8 + Math.sin(time * 4) * 0.16, p.z);
    state.powerup.userData.crystal.rotation.y = time * 2.5;
    state.powerup.userData.crystal.material.color.set(col);
    state.powerup.userData.crystal.material.emissive.set(col);
    state.powerup.userData.holoRing.material.color.set(col);
  } else {
    state.powerup.visible = false;
  }

  // Bullets as elongated directional energy bolts
  const bullets = snap.bullets || [];
  syncPool(sm.modeGroup, state.bullets, bullets.length, () => {
    const m = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.14, 0.36, 4, 8),
      new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff', emissiveIntensity: 1.8 })
    );
    m.rotation.x = Math.PI / 2;
    m.castShadow = true;
    return m;
  });
  bullets.forEach((b, i) => {
    const pos = toWorldXZ(b.x, b.y);
    const m = state.bullets[i];
    m.position.set(pos.x, 0.82, pos.z);
    const ang = Math.atan2(b.vx || 0, b.vy || 0);
    m.rotation.set(Math.PI / 2, 0, -ang);
    m.scale.setScalar((b.r / 6) * 0.95);
    m.material.color.set(b.color);
    m.material.emissive.set(b.color);
  });

  // Mines
  const mines = snap.mines || [];
  syncPool(sm.modeGroup, state.mines, mines.length, () => {
    return new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.36, 0.16, 14),
      new THREE.MeshStandardMaterial({ color: '#ff4d6d', emissive: '#ff4d6d', emissiveIntensity: 1.4 })
    );
  });
  mines.forEach((mn, i) => {
    const pos = toWorldXZ(mn.x, mn.y);
    const m = state.mines[i];
    m.position.set(pos.x, 0.1, pos.z);
    m.material.emissiveIntensity = mn.timer < 0.35 ? 3.0 : 1.1;
  });

  // Players
  const activeIds = new Set();
  let mePos = null;
  for (const p of snap.players || []) {
    activeIds.add(p.id);
    const isMe = p.id === myId;
    const rig = sm.getOrCreateRig(p.id, p.character || 'knight', p.color);
    if (!p.alive) {
      const gp = toWorldXZ(p.ghostX, p.ghostY);
      animateCharacterRig(rig, { x: gp.x, y: 0, z: gp.z, isGhost: true, isMe, time, scale: 0.85 }, dt);
      sm.updateLabel(
        p.id,
        new THREE.Vector3(gp.x, 2.1, gp.z),
        isMe ? `MA (Space phá: ${p.ghostCd}s)` : `${p.name} (Ma)`,
        '#a8b2d1',
        isMe
      );
      continue;
    }

    const wp = toWorldXZ(p.x, p.y);
    if (isMe) mePos = wp;
    const yaw = Math.PI / 2 - (p.angle || 0);
    const visualScale = p.r / 15;
    animateCharacterRig(
      rig,
      {
        x: wp.x,
        y: 0,
        z: wp.z,
        vx: (p.vx || 0) * S,
        vz: (p.vy || 0) * S,
        yaw,
        scale: visualScale,
        hasWeapon: true,
        hasLaser: p.hasLaser,
        isMe,
        time,
      },
      dt
    );
    sm.updateLabel(
      p.id,
      new THREE.Vector3(rig.root.position.x, 1.52 * visualScale, rig.root.position.z),
      `${p.name} • ${p.hp}HP`,
      p.color,
      isMe
    );
  }
  sm.pruneRigs(activeIds);

  const me = (snap.players || []).find((p) => p.id === myId);
  if (me && me.alive && mousePos) {
    const start = toWorldXZ(me.x, me.y);
    const end = toWorldXZ(mousePos.x, mousePos.y);
    const posAttr = state.aimLine.geometry.attributes.position;
    posAttr.setXYZ(0, start.x, 0.72, start.z);
    posAttr.setXYZ(1, end.x, 0.72, end.z);
    posAttr.needsUpdate = true;
    state.aimLine.material.color.set(me.hasLaser ? '#ffd166' : me.color || '#00f5d4');
    state.aimLine.visible = true;
  } else {
    state.aimLine.visible = false;
  }

  sm.frameTopDownArena(mePos ? mePos.x : 0, mePos ? mePos.z : 0, 0.04);
}
