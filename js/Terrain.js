'use strict';

/**
 * Static world geometry: ground, trees, and distant mountains.
 * All meshes use flat-shaded Lambert materials for the low-poly look.
 */
class Terrain {
  constructor(scene) {
    this.scene = scene;
    this._buildGround();
    this._buildMountains();
    this._buildTrees();
    this._buildCraters();
  }

  _lambertFlat(color) {
    return new THREE.MeshLambertMaterial({ color, flatShading: true });
  }

  _buildGround() {
    const SIZE = 420;
    const SEGS = 48;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEGS, SEGS);
    geo.rotateX(-Math.PI / 2);

    // Randomly raise vertices to form gentle rolling hills.
    // The central 35-unit disc is kept flat for the tank spawn area.
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const d = Math.sqrt(x * x + z * z);
      if (d > 35) {
        const hill = (Math.random() - 0.5) * 4.5;
        pos.setY(i, hill);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    // Vertex colours — Halo-style vivid outdoor greens
    const palette = [
      new THREE.Color(0x4a8c28),   // medium vivid green
      new THREE.Color(0x3a7c1c),   // slightly darker
      new THREE.Color(0x5aaa34),   // bright highlight
      new THREE.Color(0x62a830),   // warm light green
      new THREE.Color(0x3a7020),   // olive shade
    ];
    const colors = [];
    for (let i = 0; i < pos.count; i++) {
      const c = palette[Math.floor(Math.random() * palette.length)];
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  _buildMountains() {
    // Ring of jagged peaks around the perimeter
    const count = 22;
    const palette = [0x6a7a7e, 0x7a8c90, 0x8a9c9e, 0x5a6a72, 0x9aacae];
    const snowMat = this._lambertFlat(0xeef4f8);

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = 185 + Math.random() * 45;
      const height = 40 + Math.random() * 70;
      const radius = 22 + Math.random() * 28;
      const sides = 5 + Math.floor(Math.random() * 4);

      const geo = new THREE.ConeGeometry(radius, height, sides);

      // Jagged vertices
      const pos = geo.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        if (pos.getY(j) < height * 0.88) {
          pos.setX(j, pos.getX(j) * (0.75 + Math.random() * 0.5));
          pos.setZ(j, pos.getZ(j) * (0.75 + Math.random() * 0.5));
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();

      const color = palette[Math.floor(Math.random() * palette.length)];
      const mat = this._lambertFlat(color);
      const peak = new THREE.Mesh(geo, mat);
      peak.position.set(Math.cos(angle) * dist, height / 2 - 6, Math.sin(angle) * dist);
      peak.castShadow = true;
      this.scene.add(peak);

      // Snow cap for taller mountains
      if (height > 65) {
        const capGeo = new THREE.ConeGeometry(radius * 0.28, height * 0.18, sides);
        const cap = new THREE.Mesh(capGeo, snowMat);
        cap.position.set(
          Math.cos(angle) * dist,
          height - 6,
          Math.sin(angle) * dist
        );
        this.scene.add(cap);
      }
    }
  }

  _buildTrees() {
    const trunkMat = this._lambertFlat(0x6b3c1a);
    const leafPalette = [0x2e8020, 0x3a9c2a, 0x4aac34, 0x26701a, 0x50a030];

    for (let i = 0; i < 120; i++) {
      const x = (Math.random() - 0.5) * 340;
      const z = (Math.random() - 0.5) * 340;

      // Keep clear of center and very edge
      const d = Math.sqrt(x * x + z * z);
      if (d < 38 || d > 175) continue;

      const group = new THREE.Group();
      group.position.set(x, 0, z);

      const trunkH = 2.5 + Math.random() * 2.5;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.28, trunkH, 5),
        trunkMat
      );
      trunk.position.y = trunkH / 2;
      trunk.castShadow = true;
      group.add(trunk);

      // 2-3 stacked cones for foliage
      const levels = 2 + Math.floor(Math.random() * 2);
      const leafColor = leafPalette[Math.floor(Math.random() * leafPalette.length)];
      const leafMat = this._lambertFlat(leafColor);

      for (let l = 0; l < levels; l++) {
        const r = 1.6 - l * 0.3 + Math.random() * 0.3;
        const h = 2.2 + Math.random() * 0.8;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), leafMat);
        cone.position.y = trunkH + l * 1.4 + 0.4;
        cone.castShadow = true;
        group.add(cone);
      }

      this.scene.add(group);
    }
  }

  _buildCraters() {
    // Decorative craters scattered around the battlefield
    const mat = this._lambertFlat(0x3a5828);
    for (let i = 0; i < 18; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 130;
      const r = 4 + Math.random() * 8;
      const geo = new THREE.CylinderGeometry(r, r * 0.7, 0.6, 8);
      const crater = new THREE.Mesh(geo, mat);
      crater.position.set(
        Math.cos(angle) * dist,
        -0.3,
        Math.sin(angle) * dist
      );
      crater.receiveShadow = true;
      this.scene.add(crater);
    }
  }
}
