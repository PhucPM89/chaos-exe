import * as THREE from 'three';
import { animateCharacterRig, S, toWorldXZ } from '/js/3d/sceneManager.js';

export function renderStealth3D(sm, snap, myId, time, dt) {
  const state = sm.modeGroup.userData;
  if (!state.init) {
    state.init = true;
    state.terminals = new Map();

    const wallMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.25 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#7b61ff', emissive: '#7b61ff', emissiveIntensity: 0.28 });
    for (const w of snap.walls || []) {
      const pos = toWorldXZ(w.x + w.w / 2, w.y + w.h / 2);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w * S, 1.6, w.h * S), wallMat);
      mesh.position.set(pos.x, 0.8, pos.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w.w * S + 0.06, 0.1, w.h * S + 0.06), trimMat);
      cap.position.y = 0.8;
      mesh.add(cap);
      sm.modeGroup.add(mesh);
    }

    for (const t of snap.terminals || []) {
      const pos = toWorldXZ(t.x, t.y);
      const group = new THREE.Group();
      group.position.set(pos.x, 0.05, pos.z);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.08, 10, 28),
        new THREE.MeshStandardMaterial({ color: '#2a3454', emissive: '#2a3454', emissiveIntensity: 0.2 })
      );
      ring.rotation.x = Math.PI / 2;
      const holo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 1.3, 14, 1, true),
        new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.25, side: THREE.DoubleSide })
      );
      holo.position.y = 0.7;
      group.add(ring, holo);
      group.userData = { ring, holo };
      sm.modeGroup.add(group);
      state.terminals.set(t.id, group);
    }

    // Dynamic Hack Progress Ring on floor
    state.hackRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.15, 32),
      new THREE.MeshBasicMaterial({ color: '#00f5d4', side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    state.hackRing.rotation.x = -Math.PI / 2;
    state.hackRing.position.y = 0.06;
    state.hackRing.visible = false;
    sm.modeGroup.add(state.hackRing);
  }

  for (const t of snap.terminals || []) {
    const g = state.terminals.get(t.id);
    if (!g) continue;
    const { ring, holo } = g.userData;
    ring.material.color.set(t.active ? '#ffd166' : '#334155');
    ring.material.emissive.set(t.active ? '#ffd166' : '#0f172a');
    ring.material.emissiveIntensity = t.active ? 0.9 : 0.1;
    holo.visible = t.active;
    holo.rotation.y = time * 2;
  }

  if (snap.blackout) {
    sm.sun.intensity = 0.08;
    sm.hemi.intensity = 0.1;
    sm.scene.environmentIntensity = 0.06;
    sm.blackoutLight.intensity = 6.0;
  } else {
    sm.sun.intensity = 1.85;
    sm.hemi.intensity = 0.85;
    sm.scene.environmentIntensity = 0.55;
    sm.blackoutLight.intensity = 0;
  }

  const activeIds = new Set();

  for (const n of snap.npcs || []) {
    activeIds.add(n.id);
    const rig = sm.getOrCreateRig(n.id, n.character || 'knight', n.color);
    const wp = toWorldXZ(n.x, n.y);
    animateCharacterRig(
      rig,
      { x: wp.x, y: 0, z: wp.z, vx: n.vx || 0, vz: n.vz || 0, scale: 0.95, dimRing: snap.blackout, time },
      dt
    );
    sm.updateLabel(n.id, new THREE.Vector3(wp.x, 1.7, wp.z), '', n.color, false, false);
  }

  let mePos = null;
  for (const p of snap.players || []) {
    activeIds.add(p.id);
    const isMe = p.id === myId;
    const rig = sm.getOrCreateRig(p.id, p.character || 'knight', p.color);
    if (!p.alive) {
      const gp = toWorldXZ(p.ghostX, p.ghostY);
      animateCharacterRig(rig, { x: gp.x, y: 0, z: gp.z, isGhost: true, isMe, time }, dt);
      sm.updateLabel(
        p.id,
        new THREE.Vector3(gp.x, 2.0, gp.z),
        isMe ? `MA (Space phá: ${p.ghostCd}s)` : `${p.name} (Ma)`,
        '#a8b2d1',
        isMe
      );
      continue;
    }

    const wp = toWorldXZ(p.x, p.y);
    if (isMe) {
      mePos = wp;
      sm.blackoutLight.position.set(wp.x, 2.4, wp.z);
    }
    animateCharacterRig(
      rig,
      {
        x: wp.x,
        y: 0,
        z: wp.z,
        vx: p.vx || 0,
        vz: p.vz || 0,
        scale: p.r / 14,
        alert: p.exposed,
        dimRing: Boolean(snap.blackout && !isMe && !p.exposed),
        isMe,
        time,
      },
      dt
    );

    const showTag = isMe || p.exposed;
    sm.updateLabel(
      p.id,
      new THREE.Vector3(rig.root.position.x, 1.55, rig.root.position.z),
      p.exposed ? `BÁO ĐỘNG: ${p.name}!` : 'BẠN',
      p.exposed ? '#ff4d6d' : '#ffd166',
      isMe,
      showTag
    );
  }

  if (snap.myHackProgress > 0 && mePos) {
    state.hackRing.visible = true;
    state.hackRing.position.set(mePos.x, 0.06, mePos.z);
    state.hackRing.scale.setScalar(0.8 + snap.myHackProgress * 0.55);
  } else {
    state.hackRing.visible = false;
  }

  sm.pruneRigs(activeIds);
  sm.frameTopDownArena(mePos ? mePos.x : 0, mePos ? mePos.z : 0, 0.04);
}
