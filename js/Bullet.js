'use strict';

/**
 * A single projectile fired from the tank cannon.
 * Travels in a straight line at high speed; dies after maxAge seconds.
 */
class Bullet {
  static GEO = null; // shared geometry

  constructor(scene, position, direction) {
    this.scene = scene;
    this.direction = direction.clone().normalize();
    this.speed = 90;
    this.age = 0;
    this.maxAge = 3.5;
    this._dead = false;

    // Reuse geometry across all bullets
    if (!Bullet.GEO) {
      Bullet.GEO = new THREE.SphereGeometry(0.22, 4, 4);
    }

    const mat = new THREE.MeshBasicMaterial({ color: 0xffee22 });
    this.mesh = new THREE.Mesh(Bullet.GEO, mat);
    this.mesh.position.copy(position);

    // Small point light for a tracer glow
    this.light = new THREE.PointLight(0xffaa00, 3, 8);
    this.mesh.add(this.light);

    scene.add(this.mesh);
  }

  update(delta) {
    this.mesh.position.addScaledVector(this.direction, this.speed * delta);
    this.age += delta;
  }

  isDead() { return this._dead || this.age >= this.maxAge; }

  destroy() {
    if (this._dead) return;
    this._dead = true;
    this.scene.remove(this.mesh);
  }
}
