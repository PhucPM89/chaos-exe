import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { animateCharacterRig, createCharacterRig } from '/js/3d/characters.js';

export class HomeBackdrop3D {
  constructor(container) {
    this.container = container;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 60);
    this.camera.position.set(0, 3.2, 9.5);
    this.camera.lookAt(0, 1.0, 0);

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.7;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#e0f2fe', '#1e1b4b', 0.9);
    const sun = new THREE.DirectionalLight('#fffbeb', 1.7);
    sun.position.set(5, 8, 6);
    sun.castShadow = true;
    this.scene.add(hemi, sun);

    // Floating party island
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 6.2, 0.7, 36),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.25 })
    );
    island.position.y = -0.35;
    island.receiveShadow = true;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(5.65, 0.08, 10, 48),
      new THREE.MeshStandardMaterial({ color: '#00f5d4', emissive: '#00f5d4', emissiveIntensity: 0.55 })
    );
    rim.rotation.x = Math.PI / 2;
    this.scene.add(island, rim);

    // Three animated showcase heroes flanking the center card
    this.actors = [
      { rig: createCharacterRig('knight', '#00f5d4'), x: -3.6, z: 0.4, yaw: 0.45, cheer: true },
      { rig: createCharacterRig('mage', '#7b61ff'), x: 3.6, z: 0.4, yaw: -0.45, cheer: true },
      { rig: createCharacterRig('skeleton', '#ffd166'), x: -2.4, z: -2.3, yaw: 0.25, cheer: false },
      { rig: createCharacterRig('barbarian', '#ff9f1c'), x: 2.5, z: -2.2, yaw: -0.25, cheer: false },
    ];
    this.actors.forEach((a) => this.scene.add(a.rig.root));

    // Floating pastel party cubes
    this.floaters = [];
    const colors = ['#00f5d4', '#ff4d6d', '#ffd166', '#7b61ff', '#80ed99'];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.35, 0.35),
        new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.3 })
      );
      const ang = (i / 14) * Math.PI * 2;
      const rad = 5.5 + (i % 3) * 1.4;
      m.position.set(Math.cos(ang) * rad, 1.2 + (i % 4) * 0.7, Math.sin(ang) * 3 - 2);
      m.userData = { baseY: m.position.y, phase: i * 0.8 };
      this.scene.add(m);
      this.floaters.push(m);
    }

    this.active = true;
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  loop = (now) => {
    requestAnimationFrame(this.loop);
    if (!this.active) return;
    const dt = Math.max(0, Math.min(0.05, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const t = now / 1000;

    for (const a of this.actors) {
      animateCharacterRig(
        a.rig,
        {
          x: a.x,
          y: 0,
          z: a.z,
          yaw: a.yaw + Math.sin(t * 0.8 + a.x) * 0.2,
          cheer: a.cheer,
          scale: 1.05,
          isMe: true,
          time: t,
        },
        dt
      );
    }

    for (const f of this.floaters) {
      f.position.y = f.userData.baseY + Math.sin(t * 1.4 + f.userData.phase) * 0.35;
      f.rotation.x += dt * 0.7;
      f.rotation.y += dt * 0.9;
    }

    this.renderer.render(this.scene, this.camera);
  };
}
