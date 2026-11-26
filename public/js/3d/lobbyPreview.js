import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { animateCharacterRig, createCharacterRig } from '/js/3d/characters.js';

export class LobbyPreview3D {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
    this.camera.position.set(0, 1.45, 3.8);
    this.camera.lookAt(0, 0.8, 0);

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
    const key = new THREE.DirectionalLight('#fff8e7', 1.7);
    key.position.set(2.5, 4, 3);
    key.castShadow = true;
    const rim = new THREE.DirectionalLight('#7b61ff', 0.9);
    rim.position.set(-2.5, 2, -2.5);
    this.scene.add(hemi, key, rim);

    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.05, 0.18, 28),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.45, roughness: 0.3 })
    );
    ped.position.y = -0.09;
    ped.receiveShadow = true;
    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.035, 8, 32),
      new THREE.MeshStandardMaterial({ color: '#00f5d4', emissive: '#00f5d4', emissiveIntensity: 1.0 })
    );
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.y = 0.01;
    this.scene.add(ped, pedRing);
    this.pedRing = pedRing;

    this.rig = null;
    this.charKey = '';
    this.active = true;
    this.userYaw = 0;
    this.dragging = false;
    this.lastDragX = 0;

    const dom = this.renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastDragX = e.clientX;
      dom.style.cursor = 'grabbing';
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.userYaw += (e.clientX - this.lastDragX) * 0.015;
      this.lastDragX = e.clientX;
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
      dom.style.cursor = 'grab';
    });

    this.resize();
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  resize() {
    const w = this.container.clientWidth || 260;
    const h = this.container.clientHeight || 260;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setCharacter(characterId, color) {
    const key = `${characterId}_${color}`;
    if (key === this.charKey) return;
    this.charKey = key;
    if (this.rig) this.scene.remove(this.rig.root);
    this.rig = createCharacterRig(characterId, color);
    this.scene.add(this.rig.root);
    this.pedRing.material.color.set(color);
    this.pedRing.material.emissive.set(color);
  }

  loop = (now) => {
    requestAnimationFrame(this.loop);
    if (!this.active || !this.rig) return;
    const dt = Math.max(0, Math.min(0.05, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const t = now / 1000;
    animateCharacterRig(
      this.rig,
      {
        x: 0,
        y: 0,
        z: 0,
        yaw: this.userYaw + (this.dragging ? 0 : Math.sin(t * 0.7) * 0.45),
        cheer: true,
        isMe: true,
        time: t,
      },
      dt
    );
    this.renderer.render(this.scene, this.camera);
  };
}
