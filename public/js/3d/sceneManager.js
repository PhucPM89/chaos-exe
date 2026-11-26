import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { WORLD } from '/shared/constants.js';
import { animateCharacterRig, createCharacterRig, triggerRigAction } from '/js/3d/characters.js';

export const S = 1 / 40;
export const HALF_W = (WORLD.WIDTH * S) / 2;
export const HALF_H = (WORLD.HEIGHT * S) / 2;

export function toWorldXZ(sx, sy) {
  return { x: sx * S - HALF_W, z: sy * S - HALF_H };
}

export function toWorldXY(sx, sy) {
  return { x: sx * S - HALF_W, y: (WORLD.HEIGHT - sy) * S };
}

function createFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#24314f';
  g.fillRect(0, 0, 256, 256);

  g.fillStyle = '#2c3b5e';
  g.fillRect(6, 6, 118, 118);
  g.fillRect(132, 132, 118, 118);

  g.fillStyle = '#202b45';
  g.fillRect(132, 6, 118, 118);
  g.fillRect(6, 132, 118, 118);

  g.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  g.lineWidth = 2;
  g.strokeRect(2, 2, 252, 252);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 13);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SceneManager3D {
  constructor(container, labelOverlay) {
    this.container = container;
    this.labelOverlay = labelOverlay;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#131d38');
    this.scene.fog = new THREE.FogExp2('#131d38', 0.0052);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 220);
    this.camera.position.set(0, 29, 20);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);

    // Environment map for rich commercial PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    // Post-processing pipeline with subtle selective UnrealBloomPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.35, 0.96);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Three-point stylized lighting
    const hemi = new THREE.HemisphereLight('#dbeafe', '#1e1b4b', 0.85);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight('#fffbeb', 1.85);
    this.sun.position.set(18, 34, 20);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 95;
    const d = 30;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);

    const rim = new THREE.DirectionalLight('#818cf8', 0.75);
    rim.position.set(-18, 14, -18);
    this.scene.add(rim);

    // Dynamic spotlight for Stealth Blackout
    this.blackoutLight = new THREE.PointLight('#ffd166', 0, 14, 1.3);
    this.scene.add(this.blackoutLight);

    // Backdrop floating stylized towers
    this.backdropGroup = new THREE.Group();
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#1e2c4f',
      roughness: 0.45,
      emissive: '#38bdf8',
      emissiveIntensity: 0.14,
    });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const dist = 32 + (i % 3) * 5;
      const hP = 6 + (i % 4) * 3.5;
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, hP, 2.2), pillarMat);
      p.position.set(Math.cos(ang) * dist, -4 + (i % 3), Math.sin(ang) * dist * 0.68);
      p.userData.baseY = p.position.y;
      p.userData.phase = i * 0.7;
      this.backdropGroup.add(p);
    }
    this.scene.add(this.backdropGroup);

    // Arena floating island
    this.floorGroup = new THREE.Group();
    const floorTex = createFloorTexture();
    const islandGeo = new THREE.BoxGeometry(WORLD.WIDTH * S + 1.2, 1.2, WORLD.HEIGHT * S + 1.2);
    const islandMat = [
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: '#0f172a' }),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 }),
    ];
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.y = -0.6;
    island.receiveShadow = true;
    this.floorGroup.add(island);

    // Glowing perimeter rails
    const railMat = new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      emissive: '#00f5d4',
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const rw = WORLD.WIDTH * S;
    const rh = WORLD.HEIGHT * S;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.4, 0.28, 0.22), railMat);
    topRail.position.set(0, 0.14, -rh / 2);
    const botRail = topRail.clone();
    botRail.position.z = rh / 2;
    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, rh + 0.4), railMat);
    leftRail.position.set(-rw / 2, 0.14, 0);
    const rightRail = leftRail.clone();
    rightRail.position.x = rw / 2;
    this.floorGroup.add(topRail, botRail, leftRail, rightRail);
    this.scene.add(this.floorGroup);

    this.modeGroup = new THREE.Group();
    this.scene.add(this.modeGroup);

    this.actorsGroup = new THREE.Group();
    this.scene.add(this.actorsGroup);

    this.vfxGroup = new THREE.Group();
    this.scene.add(this.vfxGroup);

    this.playerRigs = new Map();
    this.labelEls = new Map();
    this.pendingLabels = [];
    this.particles = [];
    this.rings = [];
    this.shake = 0;
    this.raycaster = new THREE.Raycaster();
    this.planeXZ = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.planeXY = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    this.hemi = hemi;
    this.currentModeKey = null;
    this.camTarget = new THREE.Vector3(0, 0.25, 0);
    this.camPos = new THREE.Vector3(0, 29, 20);
    this.baseCamPos = new THREE.Vector3(0, 29, 20);
  }

  frameTopDownArena(focusX = 0, focusZ = 0, follow = 0.04) {
    const aspect = Math.max(0.8, this.camera.aspect || 16 / 9);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfV = Math.tan(fovRad / 2);
    const tanHalfH = tanHalfV * aspect;

    const hw = HALF_W + 1.8;
    const hd = HALF_H + 1.8;
    const tilt = THREE.MathUtils.degToRad(56);
    const cosA = Math.cos(tilt);
    const sinA = Math.sin(tilt);

    const distH = hd * cosA + hw / tanHalfH;
    const distV = hd * cosA + (hd * sinA) / tanHalfV;
    const camDist = Math.max(distH, distV) * 1.1;

    const tx = focusX * follow;
    const tz = focusZ * follow;
    this.camTarget.set(tx, 0.25, tz + 0.6);
    this.camPos.set(tx, camDist * sinA, tz + 0.6 + camDist * cosA);
  }

  frameSideCourse() {
    const aspect = Math.max(0.8, this.camera.aspect || 16 / 9);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfV = Math.tan(fovRad / 2);
    const tanHalfH = tanHalfV * aspect;

    const halfCourseW = HALF_W + 1.5;
    const halfCourseH = 11.8;
    const camDist = Math.max(halfCourseW / tanHalfH, halfCourseH / tanHalfV) * 1.04;

    this.camTarget.set(0, 10.2, 0);
    this.camPos.set(0, 11.4, camDist);
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  getMouseWorldOnPlane(clientX, clientY, isSideView = false) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    const plane = isSideView ? this.planeXY : this.planeXZ;
    if (this.raycaster.ray.intersectPlane(plane, hit)) {
      if (isSideView) {
        return { x: (hit.x + HALF_W) / S, y: WORLD.HEIGHT - hit.y / S };
      }
      return { x: (hit.x + HALF_W) / S, y: (hit.z + HALF_H) / S };
    }
    return { x: WORLD.WIDTH / 2, y: WORLD.HEIGHT / 2 };
  }

  clearModeObjects() {
    while (this.modeGroup.children.length > 0) {
      this.modeGroup.remove(this.modeGroup.children[0]);
    }
    this.modeGroup.userData = {};
    for (const rig of this.playerRigs.values()) {
      this.actorsGroup.remove(rig.root);
    }
    this.playerRigs.clear();
    this.labelOverlay.innerHTML = '';
    this.labelEls.clear();
  }

  getOrCreateRig(id, character, color) {
    let entry = this.playerRigs.get(id);
    if (!entry || entry.character !== character || entry.color !== color) {
      if (entry) this.actorsGroup.remove(entry.rig.root);
      const rig = createCharacterRig(character, color);
      this.actorsGroup.add(rig.root);
      entry = { rig, character, color };
      this.playerRigs.set(id, entry);
    }
    return entry.rig;
  }

  pruneRigs(activeIds) {
    for (const [id, entry] of this.playerRigs.entries()) {
      if (!activeIds.has(id)) {
        this.actorsGroup.remove(entry.rig.root);
        this.playerRigs.delete(id);
      }
    }
    for (const [id, el] of this.labelEls.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.labelEls.delete(id);
      }
    }
  }

  spawnParticles(wx, wy, wz, color = '#ffd166', count = 14, speed = 6) {
    const geo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 })
      );
      m.position.set(wx, wy, wz);
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * speed;
      this.vfxGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: (0.4 + Math.random() * 0.8) * speed,
        vz: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
      });
    }
  }

  spawnShockwave(wx, wy, wz, color = '#00f5d4', maxScale = 3.2) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.5, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(wx, wy + 0.05, wz);
    this.vfxGroup.add(m);
    this.rings.push({ mesh: m, life: 0.35, maxLife: 0.35, maxScale });
  }

  spawnMuzzleFlash(wx, wy, wz, angle = 0, color = '#00f5d4') {
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
    );
    flash.position.set(wx + Math.cos(angle) * 0.65, wy + 0.82, wz + Math.sin(angle) * 0.65);
    this.vfxGroup.add(flash);
    this.rings.push({ mesh: flash, life: 0.09, maxLife: 0.09, maxScale: 0.8 });
  }

  triggerPlayerAction(playerId, kind) {
    const entry = this.playerRigs.get(playerId);
    if (entry) triggerRigAction(entry.rig, kind);
  }

  spawnFloatingLabel(wx, wy, wz, text, color = '#ffd166') {
    const el = document.createElement('div');
    el.className = 'float-3d-text';
    el.textContent = text;
    el.style.color = color;
    this.labelOverlay.appendChild(el);
    this.rings.push({
      isText: true,
      el,
      pos: new THREE.Vector3(wx, wy, wz),
      life: 1.35,
      maxLife: 1.35,
    });
  }

  triggerShake(amount = 0.4) {
    this.shake = Math.max(this.shake, amount);
  }

  updateLabel(id, worldPos, text, color, isMe, visible = true) {
    this.pendingLabels.push({ id, worldPos: worldPos.clone(), text, color, isMe, visible });
  }

  flushLabels() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    for (const item of this.pendingLabels) {
      let el = this.labelEls.get(item.id);
      if (!el) {
        el = document.createElement('div');
        el.className = `nameplate-3d ${item.isMe ? 'is-me' : ''}`;
        this.labelOverlay.appendChild(el);
        this.labelEls.set(item.id, el);
      }
      if (!item.visible) {
        el.style.display = 'none';
        continue;
      }
      const p = item.worldPos.project(this.camera);
      if (p.z > 1 || Math.abs(p.x) > 1.03 || Math.abs(p.y) > 1.03) {
        el.style.display = 'none';
        continue;
      }
      const sx = Math.max(95, Math.min(w - 95, (p.x * 0.5 + 0.5) * w));
      const sy = Math.max(88, Math.min(h - 70, (-p.y * 0.5 + 0.5) * h));
      el.style.display = 'block';
      el.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy}px)`;
      el.style.borderColor = item.color;
      el.textContent = item.text;
    }
    this.pendingLabels.length = 0;
  }

  updateVfx(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.vy -= 14 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.08, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.rotation.x += dt * 6;
      pt.mesh.rotation.y += dt * 6;
      pt.mesh.material.opacity = Math.max(0, pt.life / pt.maxLife);
      if (pt.life <= 0) {
        this.vfxGroup.remove(pt.mesh);
        pt.mesh.material.dispose();
        this.particles.splice(i, 1);
      }
    }

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.isText) {
        r.pos.y += dt * 1.4;
        const p = r.pos.clone().project(this.camera);
        const sx = Math.max(105, Math.min(w - 105, (p.x * 0.5 + 0.5) * w));
        const sy = Math.max(92, Math.min(h - 76, (-p.y * 0.5 + 0.5) * h));
        r.el.style.transform = `translate(-50%, -50%) translate(${sx}px, ${sy}px)`;
        r.el.style.opacity = String(Math.min(1, r.life / 0.4));
        if (r.life <= 0) {
          r.el.remove();
          this.rings.splice(i, 1);
        }
      } else {
        const t = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(1 + t * r.maxScale);
        r.mesh.material.opacity = Math.max(0, 1 - t);
        if (r.life <= 0) {
          this.vfxGroup.remove(r.mesh);
          r.mesh.geometry.dispose();
          r.mesh.material.dispose();
          this.rings.splice(i, 1);
        }
      }
    }
  }

  renderFrame(time, dt, modeRenderer, snapshot, myId) {
    for (const p of this.backdropGroup.children) {
      p.position.y = p.userData.baseY + Math.sin(time * 0.8 + p.userData.phase) * 0.6;
    }

    if (snapshot && modeRenderer) {
      if (this.currentModeKey !== snapshot.mode) {
        this.clearModeObjects();
        this.currentModeKey = snapshot.mode;
        this.floorGroup.visible = snapshot.mode !== 'race';
        this.blackoutLight.intensity = 0;
        this.sun.intensity = 1.85;
        this.hemi.intensity = 0.85;
        this.scene.environmentIntensity = 0.65;
      }
      modeRenderer(this, snapshot, myId, time, dt);
    }

    this.updateVfx(dt);

    const camAlpha = 1 - Math.exp(-9 * dt);
    this.baseCamPos.lerp(this.camPos, camAlpha);
    this.camera.position.copy(this.baseCamPos);

    let shakeRoll = 0;
    const lookTarget = this.camTarget.clone();
    if (this.shake > 0.008) {
      const sx = (Math.sin(time * 58) + Math.cos(time * 83) * 0.5) * this.shake * 0.55;
      const sy = (Math.cos(time * 67) + Math.sin(time * 91) * 0.5) * this.shake * 0.45;
      this.camera.position.x += sx;
      this.camera.position.y += sy;
      lookTarget.x += sx * 0.35;
      lookTarget.y += sy * 0.25;
      shakeRoll = Math.sin(time * 49) * this.shake * 0.014;
      this.shake *= Math.pow(0.015, dt);
    } else {
      this.shake = 0;
    }

    this.camera.lookAt(lookTarget);
    if (shakeRoll !== 0) this.camera.rotateZ(shakeRoll);
    this.camera.updateMatrixWorld();
    this.flushLabels();
    this.composer.render();
  }
}

export { animateCharacterRig };
