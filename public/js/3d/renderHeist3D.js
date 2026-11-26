import * as THREE from 'three';
import { WORLD } from '/shared/constants.js';
import { animateCharacterRig, S, toWorldXZ } from '/js/3d/sceneManager.js';

const CORE_COLORS = {
  BLUE: '#4cc9f0',
  GOLD: '#ffd166',
  DIAMOND: '#e0aaff',
  BOMB: '#ff4d6d',
};

export function renderHeist3D(sm, snap, myId, time, dt) {
  const state = sm.modeGroup.userData;
  if (!state.init) {
    state.init = true;
    state.wallMeshes = [];
    state.bases = new Map();
    state.cores = [];
    state.carriedMeshes = [];
    state.vaultOrbs = [];

    const wallMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.3 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#38bdf8', emissiveIntensity: 0.22 });
    for (const w of snap.walls || []) {
      const pos = toWorldXZ(w.x + w.w / 2, w.y + w.h / 2);
      const m = new THREE.Mesh(new THREE.BoxGeometry(w.w * S, 1.35, w.h * S), wallMat);
      m.position.set(pos.x, 0.675, pos.z);
      m.castShadow = true;
      m.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w.w * S + 0.06, 0.1, w.h * S + 0.06), trimMat);
      cap.position.y = 0.68;
      m.add(cap);
      sm.modeGroup.add(m);
      state.wallMeshes.push(m);
    }

    const centerRing = new THREE.Mesh(
      new THREE.RingGeometry(3.1, 3.3, 40),
      new THREE.MeshBasicMaterial({ color: '#00f5d4', side: THREE.DoubleSide, transparent: true, opacity: 0.32 })
    );
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.y = 0.03;
    sm.modeGroup.add(centerRing);
  }

  const wallsVisible = (snap.walls || []).length > 0;
  state.wallMeshes.forEach((m) => (m.visible = wallsVisible));

  // Bases & visual vault orbs
  let orbCursor = 0;
  for (const b of snap.bases || []) {
    let bm = state.bases.get(b.ownerId);
    if (!bm) {
      const pos = toWorldXZ(b.x, b.y);
      const grp = new THREE.Group();
      grp.position.set(pos.x, 0.04, pos.z);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r * S, b.r * S, 0.12, 24),
        new THREE.MeshStandardMaterial({
          color: b.color,
          emissive: b.color,
          emissiveIntensity: 0.28,
          transparent: true,
          opacity: 0.45,
        })
      );
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(b.r * S, 0.07, 8, 28),
        new THREE.MeshStandardMaterial({ color: b.color, emissive: b.color, emissiveIntensity: 0.7 })
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.08;
      grp.add(disc, rim);
      sm.modeGroup.add(grp);
      bm = grp;
      state.bases.set(b.ownerId, bm);
    }

    const showCount = Math.min(8, b.count);
    for (let k = 0; k < showCount; k++) {
      if (state.vaultOrbs.length <= orbCursor) {
        const vo = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.16, 0),
          new THREE.MeshStandardMaterial({ color: '#ffd166', emissive: '#ffd166', emissiveIntensity: 0.7 })
        );
        sm.modeGroup.add(vo);
        state.vaultOrbs.push(vo);
      }
      const vo = state.vaultOrbs[orbCursor++];
      vo.visible = true;
      const ang = (k / Math.max(1, showCount)) * Math.PI * 2 + time * 0.6;
      vo.position.set(bm.position.x + Math.cos(ang) * 0.6, 0.25, bm.position.z + Math.sin(ang) * 0.6);
      vo.rotation.y = time * 1.5;
    }

    sm.updateLabel(
      `base_${b.ownerId}`,
      new THREE.Vector3(bm.position.x, 0.15, bm.position.z + 1.75),
      `${b.ownerId === myId ? 'NHÀ BẠN' : b.name} • ${b.total}đ (${b.count})`,
      b.color,
      b.ownerId === myId
    );
  }
  for (let i = orbCursor; i < state.vaultOrbs.length; i++) state.vaultOrbs[i].visible = false;

  // Floor cores
  const cores = snap.cores || [];
  while (state.cores.length < cores.length) {
    const cm = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.34, 0),
      new THREE.MeshStandardMaterial({ color: '#4cc9f0', emissive: '#4cc9f0', emissiveIntensity: 0.9 })
    );
    cm.castShadow = true;
    sm.modeGroup.add(cm);
    state.cores.push(cm);
  }
  for (let i = 0; i < state.cores.length; i++) {
    const cm = state.cores[i];
    cm.visible = i < cores.length;
    if (cm.visible) {
      const c = cores[i];
      const pos = toWorldXZ(c.x, c.y);
      const col = CORE_COLORS[c.kind] || '#4cc9f0';
      cm.position.set(pos.x, 0.45 + Math.sin(time * 4 + i) * 0.12, pos.z);
      cm.rotation.y = time * 2.5;
      cm.material.color.set(col);
      cm.material.emissive.set(col);
      cm.scale.setScalar(c.kind === 'BOMB' ? 1.15 + Math.sin(time * 12) * 0.14 : 1);
    }
  }

  const activeIds = new Set();
  for (const b of snap.bases || []) activeIds.add(`base_${b.ownerId}`);

  let carriedCount = 0;
  let mePos = null;
  for (const p of snap.players || []) {
    activeIds.add(p.id);
    const isMe = p.id === myId;
    const rig = sm.getOrCreateRig(p.id, p.character || 'knight', p.color);
    const wp = toWorldXZ(p.x, p.y);
    if (isMe) mePos = wp;

    animateCharacterRig(
      rig,
      { x: wp.x, y: 0, z: wp.z, vx: p.vx || 0, vz: p.vz || 0, scale: p.r / 15, alert: p.stunned, isMe, time },
      dt
    );

    const hasBomb = (p.carrying || []).some((c) => c.kind === 'BOMB');
    sm.updateLabel(
      p.id,
      new THREE.Vector3(rig.root.position.x, 1.55, rig.root.position.z),
      hasBomb ? `${p.name} (BOM!)` : p.name,
      hasBomb ? '#ff4d6d' : p.color,
      isMe
    );

    (p.carrying || []).forEach((item, idx) => {
      if (state.carriedMeshes.length <= carriedCount) {
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.16, 0),
          new THREE.MeshStandardMaterial({ color: '#ffd166', emissive: '#ffd166', emissiveIntensity: 1.2 })
        );
        sm.modeGroup.add(orb);
        state.carriedMeshes.push(orb);
      }
      const orb = state.carriedMeshes[carriedCount++];
      orb.visible = true;
      const col = CORE_COLORS[item.kind] || '#4cc9f0';
      orb.material.color.set(col);
      orb.material.emissive.set(col);
      const ang = time * 3 + idx * 1.6;
      orb.position.set(
        rig.root.position.x + Math.cos(ang) * 0.46,
        1.55 + idx * 0.18,
        rig.root.position.z + Math.sin(ang) * 0.46
      );
    });
  }

  for (let i = carriedCount; i < state.carriedMeshes.length; i++) {
    state.carriedMeshes[i].visible = false;
  }
  sm.pruneRigs(activeIds);
  sm.frameTopDownArena(mePos ? mePos.x : 0, mePos ? mePos.z : 0, 0.04);
}
