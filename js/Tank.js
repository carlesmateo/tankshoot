'use strict';

/**
 * Player-controlled tank.
 *
 * Aiming uses pointer-lock: mouse X/Y movement accumulates into
 * worldTurretAngle (horizontal, world-space) and elevation (vertical).
 * The turret Group's local Y rotation is kept equal to
 *   worldTurretAngle − tankBody.rotation.y
 * so the turret always faces the player's intended world direction even
 * while the hull is turning.
 */
class Tank {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();

    // Physics
    this.moveSpeed = 11;
    this.turnSpeed = 1.9;

    // Aiming state (world-space)
    this.worldTurretAngle = 0; // radians, Y axis, world space
    this.elevation = 0.28;     // radians above horizontal (clamped 0..PI*0.45)

    // Shoot cooldown
    this.cooldown = 0;
    this.cooldownTime = 0.28;

    this._buildMesh();
    scene.add(this.group);
  }

  _buildMesh() {
    // Colour palette
    const C_HULL    = 0x1e3f5c;
    const C_TRACK   = 0x0f1520;
    const C_TURRET  = 0x16304a;
    const C_CANNON  = 0x0d2035;
    const C_WHEEL   = 0x080d14;
    const C_ACCENT  = 0x2a5578;

    const lambertFlat = (color) =>
      new THREE.MeshLambertMaterial({ color, flatShading: true });

    // ── Hull body ─────────────────────────────────────────────────────────
    const hullGeo = new THREE.BoxGeometry(3.2, 1.0, 5.0);
    const hull = new THREE.Mesh(hullGeo, lambertFlat(C_HULL));
    hull.position.y = 0.85;
    hull.castShadow = true;
    this.group.add(hull);

    // Hull front slope (decorative wedge)
    const wedgeGeo = new THREE.BoxGeometry(3.2, 0.6, 1.0);
    const wedge = new THREE.Mesh(wedgeGeo, lambertFlat(C_ACCENT));
    wedge.position.set(0, 0.65, -2.8);
    wedge.rotation.x = -0.28;
    wedge.castShadow = true;
    this.group.add(wedge);

    // ── Tracks (left & right) ─────────────────────────────────────────────
    const trackGeo = new THREE.BoxGeometry(0.72, 0.78, 5.4);
    for (const side of [-1, 1]) {
      const track = new THREE.Mesh(trackGeo, lambertFlat(C_TRACK));
      track.position.set(side * 1.96, 0.39, 0);
      track.castShadow = true;
      this.group.add(track);

      // Tread bumps
      const bumpGeo = new THREE.BoxGeometry(0.74, 0.14, 0.28);
      const bumpMat = lambertFlat(0x161a22);
      for (let z = -2.4; z <= 2.4; z += 0.56) {
        const bump = new THREE.Mesh(bumpGeo, bumpMat);
        bump.position.set(side * 1.96, 0.78, z);
        this.group.add(bump);
      }
    }

    // Wheels (cylinders peeking from track sides)
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.75, 7);
    for (const side of [-1, 1]) {
      for (let z = -2.1; z <= 2.1; z += 1.05) {
        const wheel = new THREE.Mesh(wheelGeo, lambertFlat(C_WHEEL));
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * 2.36, 0.38, z);
        this.group.add(wheel);
      }
    }

    // ── Turret base ring ─────────────────────────────────────────────────
    const baseGeo = new THREE.CylinderGeometry(1.35, 1.5, 0.5, 8);
    const base = new THREE.Mesh(baseGeo, lambertFlat(C_ACCENT));
    base.position.y = 1.6;
    base.castShadow = true;
    this.group.add(base);

    // ── Turret group (rotates horizontally) ──────────────────────────────
    this.turret = new THREE.Group();
    this.turret.position.y = 1.6;
    this.group.add(this.turret);

    const turretGeo = new THREE.BoxGeometry(2.0, 0.85, 2.2);
    const turretMesh = new THREE.Mesh(turretGeo, lambertFlat(C_TURRET));
    turretMesh.position.y = 0.42;
    turretMesh.castShadow = true;
    this.turret.add(turretMesh);

    // Side armour plates
    for (const side of [-1, 1]) {
      const plateGeo = new THREE.BoxGeometry(0.22, 0.6, 2.0);
      const plate = new THREE.Mesh(plateGeo, lambertFlat(C_ACCENT));
      plate.position.set(side * 1.11, 0.42, 0);
      this.turret.add(plate);
    }

    // ── Cannon pivot (rotates vertically) ────────────────────────────────
    this.cannonPivot = new THREE.Group();
    this.cannonPivot.position.set(0, 0.42, 0);
    this.turret.add(this.cannonPivot);

    // Cannon barrel — a 6-sided cylinder pointing toward -Z
    const barrelGeo = new THREE.CylinderGeometry(0.14, 0.18, 4.4, 6);
    const barrel = new THREE.Mesh(barrelGeo, lambertFlat(C_CANNON));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = -2.4; // muzzle at z ≈ -4.6 from pivot
    barrel.castShadow = true;
    this.cannonPivot.add(barrel);

    // Mantlet (blocky piece where barrel meets turret)
    const mantletGeo = new THREE.BoxGeometry(0.7, 0.55, 0.5);
    const mantlet = new THREE.Mesh(mantletGeo, lambertFlat(C_ACCENT));
    mantlet.position.z = -0.8;
    this.cannonPivot.add(mantlet);

    // Invisible marker at the muzzle tip — used to get world position
    this.muzzleMarker = new THREE.Object3D();
    this.muzzleMarker.position.set(0, 0, -4.65);
    this.cannonPivot.add(this.muzzleMarker);

    // ── Antenna ──────────────────────────────────────────────────────────
    const antGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.1, 4);
    const ant = new THREE.Mesh(antGeo, lambertFlat(C_ACCENT));
    ant.position.set(0.7, 1.0, 0.5);
    this.turret.add(ant);

    // ── Headlights ───────────────────────────────────────────────────────
    const lensGeo = new THREE.BoxGeometry(0.5, 0.35, 0.12);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffcc });
    for (const x of [-0.9, 0.9]) {
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(x, 0.72, -2.62);
      this.group.add(lens);
    }
    const headlight = new THREE.SpotLight(0xffeeaa, 1.5, 35, Math.PI / 9, 0.7);
    headlight.position.set(0, 1.2, -2.6);
    headlight.target.position.set(0, 0, -30);
    this.group.add(headlight);
    this.group.add(headlight.target);
  }

  // Called every frame by Game
  update(delta, keys) {
    // ── Hull movement ─────────────────────────────────────────────────────
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(this.group.rotation);

    if (keys['KeyW'] || keys['ArrowUp'])
      this.group.position.addScaledVector(forward, this.moveSpeed * delta);
    if (keys['KeyS'] || keys['ArrowDown'])
      this.group.position.addScaledVector(forward, -this.moveSpeed * delta);
    if (keys['KeyA'] || keys['ArrowLeft'])
      this.group.rotation.y += this.turnSpeed * delta;
    if (keys['KeyD'] || keys['ArrowRight'])
      this.group.rotation.y -= this.turnSpeed * delta;

    // Clamp to terrain bounds
    const B = 160;
    this.group.position.x = Math.max(-B, Math.min(B, this.group.position.x));
    this.group.position.z = Math.max(-B, Math.min(B, this.group.position.z));
    this.group.position.y = 0;

    // ── Turret / cannon aiming ────────────────────────────────────────────
    // worldTurretAngle is updated by Game via mousemove; just apply here.
    this.turret.rotation.y = this.worldTurretAngle - this.group.rotation.y;
    this.cannonPivot.rotation.x = this.elevation;

    // ── Shoot cooldown ────────────────────────────────────────────────────
    if (this.cooldown > 0) this.cooldown -= delta;
  }

  canShoot() { return this.cooldown <= 0; }

  startCooldown() { this.cooldown = this.cooldownTime; }

  /** Direction the cannon faces in world space. */
  getFireDirection() {
    const h = this.worldTurretAngle;
    const v = this.elevation;
    const cosV = Math.cos(v);
    return new THREE.Vector3(
      -Math.sin(h) * cosV,
       Math.sin(v),
      -Math.cos(h) * cosV
    ).normalize();
  }

  /** World position of the muzzle tip. */
  getMuzzlePosition() {
    const pos = new THREE.Vector3();
    this.muzzleMarker.getWorldPosition(pos);
    return pos;
  }
}
