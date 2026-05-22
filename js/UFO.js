'use strict';

/**
 * Enemy UFO — low-poly saucer with a glowing dome and tractor beam.
 * Three movement patterns: orbit, figure-8, and chase.
 */
class UFO {
  // Palette of UFO accent colors
  static COLORS = [0x00e5ff, 0x76ff03, 0xe040fb, 0xff6d00, 0xffab00];

  constructor(scene, wave) {
    this.scene = scene;
    this.wave = wave;
    this.group = new THREE.Group();
    this.hitRadius = 4.5;
    this._dead = false;

    this.speed = 4 + wave * 0.8;
    this.color = UFO.COLORS[Math.floor(Math.random() * UFO.COLORS.length)];

    // Flight height and movement params
    this.height = 18 + Math.random() * 22;
    this.bobAmp = 1.5;
    this.bobFreq = 1.2 + Math.random() * 0.8;
    this.orbitRadius = 35 + Math.random() * 55;
    this.orbitAngle = Math.random() * Math.PI * 2;
    this.time = Math.random() * 100;

    // Pick a movement pattern (weighted toward more interesting ones at higher waves)
    const roll = Math.random();
    if (roll < 0.4) this.pattern = 0;       // orbit center
    else if (roll < 0.72) this.pattern = 1; // figure-8
    else this.pattern = 2;                  // chase tank

    // Spawn outside the play area
    const spawnAngle = Math.random() * Math.PI * 2;
    this.group.position.set(
      Math.cos(spawnAngle) * 200,
      this.height,
      Math.sin(spawnAngle) * 200
    );

    this._buildMesh();
    scene.add(this.group);
  }

  _buildMesh() {
    const col = this.color;

    // ── Hull (flat disc) ──────────────────────────────────────────────────
    const hullGeo = new THREE.CylinderGeometry(3, 2.4, 0.9, 8);
    const hullMat = new THREE.MeshLambertMaterial({ color: 0x556677, flatShading: true });
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.castShadow = true;
    this.group.add(hull);

    // ── Rim ring ─────────────────────────────────────────────────────────
    const rimGeo = new THREE.TorusGeometry(2.8, 0.35, 4, 10);
    const rimMat = new THREE.MeshLambertMaterial({
      color: col, emissive: col, emissiveIntensity: 0.7, flatShading: true
    });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    this.group.add(rim);

    // ── Dome (top half-sphere) ────────────────────────────────────────────
    const domeGeo = new THREE.SphereGeometry(1.9, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const domeMat = new THREE.MeshLambertMaterial({
      color: col, emissive: col, emissiveIntensity: 0.5, flatShading: true
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.y = 0.45;
    this.group.add(dome);

    // ── Underside panel ───────────────────────────────────────────────────
    const panelGeo = new THREE.CylinderGeometry(1.5, 1.5, 0.25, 6);
    const panelMat = new THREE.MeshLambertMaterial({ color: 0x334455, flatShading: true });
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.y = -0.55;
    this.group.add(panel);

    // ── Blinking lights around rim ────────────────────────────────────────
    const blinkGeo = new THREE.SphereGeometry(0.22, 4, 4);
    const blinkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this._blinkMeshes = [];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const blink = new THREE.Mesh(blinkGeo, blinkMat);
      blink.position.set(Math.cos(angle) * 2.7, -0.15, Math.sin(angle) * 2.7);
      blink.userData.phase = i / 8;
      this.group.add(blink);
      this._blinkMeshes.push(blink);
    }

    // ── Tractor beam (translucent cone downward) ──────────────────────────
    const beamGeo = new THREE.CylinderGeometry(0.3, 2.2, 6, 6, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: col, transparent: true, opacity: 0.08, side: THREE.DoubleSide
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = -3.5;
    this.group.add(beam);

    // ── Glow point light ─────────────────────────────────────────────────
    this._glow = new THREE.PointLight(col, 2.5, 22);
    this._glow.position.y = -1;
    this.group.add(this._glow);
  }

  update(delta, tankPos) {
    if (this._dead) return;
    this.time += delta;

    // ── Movement patterns ─────────────────────────────────────────────────
    switch (this.pattern) {
      case 0: {
        // Circular orbit around world center
        this.orbitAngle += this.speed * 0.04 * delta;
        this.group.position.x = Math.cos(this.orbitAngle) * this.orbitRadius;
        this.group.position.z = Math.sin(this.orbitAngle) * this.orbitRadius;
        break;
      }
      case 1: {
        // Lemniscate (figure-8)
        const t = this.time * this.speed * 0.04;
        this.group.position.x = Math.sin(t) * this.orbitRadius;
        this.group.position.z = Math.sin(t * 2) * this.orbitRadius * 0.5;
        break;
      }
      case 2: {
        // Chase: approach tank, then orbit it
        const dx = tankPos.x - this.group.position.x;
        const dz = tankPos.z - this.group.position.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist > 22) {
          this.group.position.x += (dx / dist) * this.speed * delta;
          this.group.position.z += (dz / dist) * this.speed * delta;
        } else {
          // Orbit the tank
          this.orbitAngle += this.speed * 0.06 * delta;
          this.group.position.x = tankPos.x + Math.cos(this.orbitAngle) * 22;
          this.group.position.z = tankPos.z + Math.sin(this.orbitAngle) * 22;
        }
        break;
      }
    }

    // Vertical bobbing
    this.group.position.y = this.height + Math.sin(this.time * this.bobFreq) * this.bobAmp;

    // Spin the saucer
    this.group.rotation.y += delta * 1.2;

    // Blink the rim lights
    for (const m of this._blinkMeshes) {
      const on = Math.sin(this.time * 6 + m.userData.phase * Math.PI * 2) > 0.3;
      m.visible = on;
    }

    // Pulse glow
    this._glow.intensity = 2 + Math.sin(this.time * 4) * 0.6;
  }

  destroy() {
    if (this._dead) return;
    this._dead = true;
    this.scene.remove(this.group);
  }
}
