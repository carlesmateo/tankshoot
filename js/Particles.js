'use strict';

/**
 * Particle explosion spawned when a UFO is destroyed.
 * Creates N low-poly box shards that fly outward with gravity.
 */
class ParticleSystem {
  constructor(scene, position, hexColor) {
    this.scene = scene;
    this.age = 0;
    this.maxAge = 1.8;
    this.meshes = [];

    const count = 24;
    const mat = new THREE.MeshBasicMaterial({ color: hexColor });
    const geo = new THREE.BoxGeometry(0.45, 0.45, 0.45);

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(position);

      // Random outward velocity
      mesh.userData.vel = new THREE.Vector3(
        (Math.random() - 0.5) * 22,
        Math.random() * 18 + 4,
        (Math.random() - 0.5) * 22
      );
      mesh.userData.spin = new THREE.Vector3(
        Math.random() * 6,
        Math.random() * 6,
        Math.random() * 6
      );
      this.meshes.push(mesh);
      scene.add(mesh);
    }

    // Brief flash
    this.light = new THREE.PointLight(hexColor, 6, 25);
    this.light.position.copy(position);
    scene.add(this.light);

    // Secondary white flash
    this.flash = new THREE.PointLight(0xffffff, 12, 15);
    this.flash.position.copy(position);
    scene.add(this.flash);
  }

  update(delta) {
    this.age += delta;
    const t = this.age / this.maxAge; // 0 → 1

    for (const mesh of this.meshes) {
      const v = mesh.userData.vel;
      mesh.position.x += v.x * delta;
      mesh.position.y += v.y * delta - 9.8 * this.age * delta;
      mesh.position.z += v.z * delta;

      const s = mesh.userData.spin;
      mesh.rotation.x += s.x * delta;
      mesh.rotation.y += s.y * delta;
      mesh.rotation.z += s.z * delta;

      const scale = Math.max(0, 1 - t);
      mesh.scale.setScalar(scale);
    }

    // Fade the lights quickly
    const flashFade = Math.max(0, 1 - t * 5);
    this.flash.intensity = 12 * flashFade;
    this.light.intensity = 6 * Math.max(0, 1 - t * 2);
  }

  isDead() { return this.age >= this.maxAge; }

  destroy() {
    for (const mesh of this.meshes) this.scene.remove(mesh);
    this.scene.remove(this.light);
    this.scene.remove(this.flash);
    this.meshes.length = 0;
  }
}
