import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CHARACTERS } from '/shared/constants.js';

const loader = new GLTFLoader();
const modelCache = new Map();
const loadingPromises = new Map();

export function loadCharacterModel(characterId) {
  if (modelCache.has(characterId)) return Promise.resolve(modelCache.get(characterId));
  if (loadingPromises.has(characterId)) return loadingPromises.get(characterId);

  const ch = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
  const p = new Promise((resolve) => {
    loader.load(
      `/assets/models/${ch.model}`,
      (gltf) => {
        applyEquipmentFilter(gltf.scene, ch.id);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const size = new THREE.Vector3();
        box.getSize(size);
        const normScale = size.y > 0.01 ? 1.24 / size.y : 0.62;

        const clips = new Map();
        for (const clip of gltf.animations || []) {
          clips.set(clip.name, clip);
        }
        const entry = { scene: gltf.scene, normScale, clips };
        modelCache.set(ch.id, entry);
        resolve(entry);
      },
      undefined,
      () => resolve(null)
    );
  });
  loadingPromises.set(characterId, p);
  return p;
}

export function preloadCharacters() {
  return Promise.all(CHARACTERS.map((c) => loadCharacterModel(c.id)));
}

const KEEP_EQUIP = {
  knight: new Set(['Round_Shield', '1H_Sword']),
  mage: new Set(['1H_Wand', 'Spellbook']),
  rogue: new Set(['Knife']),
  barbarian: new Set(['1H_Axe', 'Barbarian_Round_Shield']),
  ranger: new Set(['1H_Crossbow']),
  skeleton: new Set([]),
};

const ALL_EQUIP_NAMES = new Set([
  '1H_Sword_Offhand',
  'Badge_Shield',
  'Rectangle_Shield',
  'Round_Shield',
  'Spike_Shield',
  '1H_Sword',
  '2H_Sword',
  'Spellbook',
  'Spellbook_open',
  '1H_Wand',
  '2H_Staff',
  'Knife_Offhand',
  '1H_Crossbow',
  '2H_Crossbow',
  'Knife',
  'Throwable',
  '1H_Axe_Offhand',
  'Barbarian_Round_Shield',
  '1H_Axe',
  '2H_Axe',
  'Mug',
]);

// Weapons held in right handslot.r that should swap out for the Arena Blaster
const RIGHT_HAND_WEAPONS = new Set(['1H_Sword', '1H_Axe', 'Knife', '1H_Wand', '1H_Crossbow']);

function applyEquipmentFilter(scene, charId) {
  const keep = KEEP_EQUIP[charId] || new Set();
  scene.traverse((obj) => {
    if (ALL_EQUIP_NAMES.has(obj.name)) {
      obj.visible = keep.has(obj.name);
    }
  });
}

function pickClip(clips, candidates) {
  for (const name of candidates) {
    if (clips.has(name)) return clips.get(name);
  }
  return clips.values().next().value || null;
}

function createBlasterMesh() {
  const gun = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.16, 0.44),
    new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.65, roughness: 0.25 })
  );
  body.position.set(0, 0, 0.18);
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.25, 10),
    new THREE.MeshStandardMaterial({ color: '#00f5d4', emissive: '#00f5d4', emissiveIntensity: 1.4 })
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, 0.44);
  gun.add(body, barrel);
  gun.userData.barrelMat = barrel.material;
  return gun;
}

export function createCharacterRig(characterId = 'knight', colorHex = '#00f5d4') {
  const root = new THREE.Group();
  const modelHolder = new THREE.Group();
  root.add(modelHolder);

  const primary = new THREE.Color(colorHex);

  const ringMat = new THREE.MeshStandardMaterial({
    color: primary,
    emissive: primary,
    emissiveIntensity: 0.42,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const floorRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), ringMat);
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = 0.03;
  root.add(floorRing);

  const alertRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.6, 0.05, 8, 28),
    new THREE.MeshStandardMaterial({ color: '#ff4d6d', emissive: '#ff4d6d', emissiveIntensity: 1.4 })
  );
  alertRing.rotation.x = Math.PI / 2;
  alertRing.position.y = 0.14;
  alertRing.visible = false;
  root.add(alertRing);

  const blaster = createBlasterMesh();
  blaster.position.set(0.32, 0.72, 0.3);
  blaster.visible = false;
  root.add(blaster);

  const dizzyGroup = new THREE.Group();
  dizzyGroup.position.y = 1.48;
  dizzyGroup.visible = false;
  const starGeo = new THREE.OctahedronGeometry(0.11, 0);
  const starMat = new THREE.MeshBasicMaterial({ color: '#ffd166' });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(starGeo, starMat);
    const a = (i / 3) * Math.PI * 2;
    s.position.set(Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38);
    dizzyGroup.add(s);
  }
  root.add(dizzyGroup);

  const rig = {
    root,
    modelHolder,
    floorRing,
    alertRing,
    blaster,
    dizzyGroup,
    characterId,
    colorHex,
    mixer: null,
    clips: null,
    currentAction: null,
    currentClipName: '',
    modelReady: false,
    hasInitializedPos: false,
    prevX: 0,
    prevZ: 0,
    smoothSpeed: 0,
    isMoving: false,
    targetYaw: 0,
    lastRaceYaw: Math.PI / 2,
    actionTimer: 0,
    actionClips: null,
    hitFlashTimer: 0,
    wasFlashing: false,
    squashTimer: 0,
    wasAirborne: false,
    wasGhost: false,
  };

  const attachLoadedModel = () => {
    const def = modelCache.get(characterId);
    if (!def) return false;
    while (modelHolder.children.length > 0) modelHolder.remove(modelHolder.children[0]);

    const cloned = SkeletonUtils.clone(def.scene);
    applyEquipmentFilter(cloned, characterId);
    cloned.scale.setScalar(def.normScale);
    cloned.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material) {
          obj.material = obj.material.clone();
          obj.userData.baseEmissive = obj.material.emissive ? obj.material.emissive.clone() : new THREE.Color(0);
        }
      }
    });

    // Attach blaster directly to the skeleton's right hand bone so it moves with animations!
    const handSlot = cloned.getObjectByName('handslot.r');
    if (handSlot) {
      handSlot.add(blaster);
      blaster.scale.setScalar(1 / def.normScale);
      blaster.position.set(-0.08, 0.02, 0);
      blaster.rotation.set(0, Math.PI / 2, 0);
    }

    modelHolder.add(cloned);

    rig.mixer = new THREE.AnimationMixer(cloned);
    rig.clips = def.clips;
    rig.modelReady = true;

    const idleClip = pickClip(def.clips, ['Idle', 'Unarmed_Idle', '2H_Melee_Idle']);
    if (idleClip) {
      const act = rig.mixer.clipAction(idleClip);
      act.play();
      rig.currentAction = act;
      rig.currentClipName = idleClip.name;
    }
    return true;
  };

  if (!attachLoadedModel()) {
    const fallback = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.3, 0.65, 6, 12),
      new THREE.MeshStandardMaterial({ color: primary, roughness: 0.3 })
    );
    fallback.position.y = 0.7;
    fallback.castShadow = true;
    modelHolder.add(fallback);
    loadCharacterModel(characterId).then(() => attachLoadedModel());
  }

  return rig;
}

export function triggerRigAction(rig, kind) {
  if (!rig) return;
  if (kind === 'shoot') {
    rig.actionTimer = 0.22;
    rig.actionClips = ['1H_Ranged_Shoot', 'Throw'];
  } else if (kind === 'hit') {
    rig.actionTimer = 0.24;
    rig.actionClips = ['Hit_A', 'Hit_B'];
    rig.hitFlashTimer = 0.16;
  } else if (kind === 'strike') {
    rig.actionTimer = 0.34;
    rig.actionClips = ['Unarmed_Melee_Attack_Punch_A', '1H_Melee_Attack_Chop'];
  }
}

function fadeToClip(rig, candidates, timeScale = 1.0, fade = 0.14) {
  if (!rig.mixer || !rig.clips) return;
  const clip = pickClip(rig.clips, candidates);
  if (!clip || clip.name === rig.currentClipName) return;

  const nextAct = rig.mixer.clipAction(clip);
  nextAct.reset();
  nextAct.timeScale = timeScale;
  nextAct.fadeIn(fade).play();
  if (rig.currentAction) rig.currentAction.fadeOut(fade);
  rig.currentAction = nextAct;
  rig.currentClipName = clip.name;
}

export function animateCharacterRig(rig, opts, dt) {
  dt = Math.max(0, dt || 0);
  const {
    x = 0,
    y = 0,
    z = 0,
    vx = null,
    vz = null,
    yaw = null,
    scale = 1,
    hasWeapon = false,
    hasLaser = false,
    isGhost = false,
    airborne = false,
    alert = false,
    dimRing = false,
    isMe = false,
    cheer = false,
    time = 0,
  } = opts;

  const targetY = y + (isGhost ? 0.45 + Math.sin(time * 4) * 0.14 : 0);

  if (!rig.hasInitializedPos || Math.hypot(x - rig.root.position.x, z - rig.root.position.z) > 6.5) {
    rig.root.position.set(x, targetY, z);
    rig.prevX = x;
    rig.prevZ = z;
    rig.hasInitializedPos = true;
  } else {
    const smooth = 1 - Math.exp(-32 * dt);
    rig.root.position.x += (x - rig.root.position.x) * smooth;
    rig.root.position.y += (targetY - rig.root.position.y) * smooth;
    rig.root.position.z += (z - rig.root.position.z) * smooth;
  }

  // Prefer server velocity for rock-solid animation state; fall back to EMA positional speed
  let speed = 0;
  let moveX = 0;
  let moveZ = 0;
  if (vx !== null && vz !== null) {
    moveX = vx;
    moveZ = vz;
    speed = Math.hypot(vx, vz);
  } else if (dt > 0.001) {
    const dx = rig.root.position.x - rig.prevX;
    const dz = rig.root.position.z - rig.prevZ;
    const instSpeed = Math.hypot(dx, dz) / dt;
    rig.smoothSpeed = rig.smoothSpeed * 0.75 + instSpeed * 0.25;
    speed = rig.smoothSpeed;
    moveX = dx / dt;
    moveZ = dz / dt;
  }
  rig.prevX = rig.root.position.x;
  rig.prevZ = rig.root.position.z;

  // Hysteresis prevents Run<->Idle flicker between 30Hz ticks
  if (speed > 0.65) rig.isMoving = true;
  else if (speed < 0.25) rig.isMoving = false;

  rig.root.scale.setScalar(scale);

  if (yaw !== null) {
    rig.targetYaw = yaw;
  } else if (rig.isMoving && speed > 0.4) {
    rig.targetYaw = Math.atan2(moveX, moveZ);
  }

  let diff = rig.targetYaw - rig.root.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  rig.root.rotation.y += diff * (1 - Math.exp(-20 * dt));

  rig.actionTimer = Math.max(0, rig.actionTimer - dt);
  rig.hitFlashTimer = Math.max(0, rig.hitFlashTimer - dt);
  rig.squashTimer = Math.max(0, rig.squashTimer - dt);

  if (rig.wasAirborne && !airborne) {
    rig.squashTimer = 0.2;
  }
  rig.wasAirborne = airborne;

  if (!rig.wasGhost && isGhost) {
    rig.squashTimer = 0.25;
  }
  rig.wasGhost = isGhost;

  // Squash & stretch + forward sprint lean
  if (rig.squashTimer > 0) {
    const sq = Math.sin((rig.squashTimer / 0.2) * Math.PI) * 0.22;
    rig.modelHolder.scale.set(1 + sq, 1 - sq * 0.85, 1 + sq);
  } else if (airborne && !isGhost) {
    rig.modelHolder.scale.set(0.92, 1.12, 0.92);
  } else {
    rig.modelHolder.scale.set(1, 1, 1);
  }
  rig.modelHolder.rotation.x = rig.isMoving && !airborne && !hasWeapon ? 0.12 : 0;

  if (rig.mixer) {
    if (cheer) {
      fadeToClip(rig, ['Cheer', 'Idle']);
    } else if (rig.actionTimer > 0 && rig.actionClips) {
      fadeToClip(rig, rig.actionClips, 1.35, 0.06);
    } else if (airborne && !isGhost) {
      fadeToClip(rig, ['Jump_Idle', 'Jump_Start', 'Idle'], 1.0, 0.08);
    } else if (rig.isMoving) {
      if (hasWeapon && speed > 0.4) {
        // Directional strafe / backward run relative to aim yaw
        const aimX = Math.sin(rig.targetYaw);
        const aimZ = Math.cos(rig.targetYaw);
        const fwd = (moveX * aimX + moveZ * aimZ) / speed;
        const side = (moveX * aimZ - moveZ * aimX) / speed;
        if (fwd < -0.45) {
          fadeToClip(rig, ['Walking_Backwards', 'Running_B', 'Running_A'], 1.25);
        } else if (side > 0.5) {
          fadeToClip(rig, ['Running_Strafe_Left', 'Running_B'], 1.1);
        } else if (side < -0.5) {
          fadeToClip(rig, ['Running_Strafe_Right', 'Running_B'], 1.1);
        } else {
          fadeToClip(rig, ['Running_B', 'Running_A'], 1.1);
        }
      } else {
        fadeToClip(rig, ['Running_A', 'Running_B'], 1.1);
      }
    } else if (hasWeapon) {
      fadeToClip(rig, ['1H_Ranged_Aiming', 'Idle']);
    } else {
      fadeToClip(rig, ['Idle', 'Unarmed_Idle']);
    }
    rig.mixer.update(dt);
  }

  rig.blaster.visible = hasWeapon && !isGhost;
  if (rig.blaster.userData.barrelMat) {
    const c = hasLaser ? '#ffd166' : '#00f5d4';
    rig.blaster.userData.barrelMat.color.set(c);
    rig.blaster.userData.barrelMat.emissive.set(c);
  }

  const flashing = rig.hitFlashTimer > 0;
  rig.modelHolder.traverse((obj) => {
    if (RIGHT_HAND_WEAPONS.has(obj.name)) {
      const keep = KEEP_EQUIP[rig.characterId];
      obj.visible = !hasWeapon && Boolean(keep?.has(obj.name));
    }
    if (obj.isMesh && obj.material) {
      obj.material.transparent = isGhost;
      obj.material.opacity = isGhost ? 0.36 : 1;
      if (obj.material.emissive && (flashing || rig.wasFlashing)) {
        if (flashing) {
          obj.material.emissive.set('#ff6b6b');
          obj.material.emissiveIntensity = 0.85;
        } else if (obj.userData.baseEmissive) {
          obj.material.emissive.copy(obj.userData.baseEmissive);
          obj.material.emissiveIntensity = 1;
        }
      }
    }
  });
  rig.wasFlashing = flashing;

  rig.floorRing.visible = !dimRing;
  rig.floorRing.material.opacity = isMe ? 0.95 : 0.45;
  rig.alertRing.visible = alert;
  rig.dizzyGroup.visible = alert && !isGhost;
  if (alert) {
    rig.alertRing.scale.setScalar(1 + Math.sin(time * 12) * 0.12);
    rig.dizzyGroup.rotation.y = time * 6;
    rig.modelHolder.rotation.z = Math.sin(time * 14) * 0.18;
  } else {
    rig.modelHolder.rotation.z = 0;
  }
}
