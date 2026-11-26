import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { animateCharacterRig, createCharacterRig } from '/js/3d/characters.js';

export class PodiumPreview3D {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 2.1, 0.1, 40);
    this.camera.position.set(0, 2.1, 6.2);
    this.camera.lookAt(0, 1.0, 0);

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.75;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#dbeafe', '#1e1b4b', 0.9);
    const key = new THREE.DirectionalLight('#fff8e7', 1.8);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    this.scene.add(hemi, key);

    // 3 pedestals: #2 left, #1 center, #3 right
    const specs = [
      { x: -1.65, h: 0.65, color: '#cbd5e1' },
      { x: 0, h: 1.05, color: '#fbbf24' },
      { x: 1.65, h: 0.42, color: '#d97706' },
    ];
    this.pedestalTops = [];
    for (const s of specs) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.25, s.h, 1.25),
        new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.4, roughness: 0.3 })
      );
      box.position.set(s.x, s.h / 2, 0);
      box.receiveShadow = true;
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.1, 1.3),
        new THREE.MeshStandardMaterial({ color: s.color, emissive: s.color, emissiveIntensity: 0.35 })
      );
      top.position.y = s.h / 2 + 0.05;
      box.add(top);
      this.scene.add(box);
      this.pedestalTops.push({ x: s.x, y: s.h + 0.1 });
    }

    // Confetti particles
    this.confetti = [];
    const confColors = ['#00f5d4', '#ff4d6d', '#ffd166', '#7b61ff', '#80ed99'];
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.1, 0.02),
        new THREE.MeshBasicMaterial({ color: confColors[i % confColors.length] })
      );
      m.position.set((Math.random() - 0.5) * 6, 1 + Math.random() * 3.5, (Math.random() - 0.5) * 2);
      m.userData.speed = 0.7 + Math.random() * 1.1;
      this.scene.add(m);
      this.confetti.push(m);
    }

    this.winners = [];
    this.active = false;
    this.lastTime = performance.now();
    this.resize();
    this.loop(this.lastTime);
  }

  resize() {
    const w = this.container.clientWidth || 560;
    const h = this.container.clientHeight || 240;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setWinners(standings) {
    for (const w of this.winners) this.scene.remove(w.rig.root);
    this.winners = [];
    // Order: #2 on left (index 0), #1 on center (index 1), #3 on right (index 2)
    const order = [standings[1], standings[0], standings[2]];
    order.forEach((entry, slot) => {
      if (!entry) return;
      const rig = createCharacterRig(entry.character || 'knight', entry.color || '#00f5d4');
      this.scene.add(rig.root);
      this.winners.push({ rig, spot: this.pedestalTops[slot], isFirst: slot === 1 });
    });
  }

  loop = (now) => {
    requestAnimationFrame(this.loop);
    if (!this.active) return;
    const dt = Math.max(0, Math.min(0.05, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const t = now / 1000;

    for (const w of this.winners) {
      animateCharacterRig(
        w.rig,
        {
          x: w.spot.x,
          y: w.spot.y,
          z: 0,
          yaw: Math.sin(t * 1.2) * 0.25,
          scale: w.isFirst ? 0.92 : 0.78,
          cheer: true,
          isMe: w.isFirst,
          time: t,
        },
        dt
      );
    }

    for (const c of this.confetti) {
      c.position.y -= c.userData.speed * dt;
      c.rotation.x += dt * 4;
      c.rotation.y += dt * 3;
      if (c.position.y < 0) c.position.y = 4.2;
    }

    this.renderer.render(this.scene, this.camera);
  };
}
