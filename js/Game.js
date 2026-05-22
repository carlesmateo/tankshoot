'use strict';

/**
 * Game — creates the Three.js scene, manages the game loop, wave spawning,
 * collision detection, scoring, and all input handling.
 *
 * Pointer-lock is used for mouse aiming so the cursor doesn't drift off-screen.
 * While locked, movementX/Y accumulate into tank.worldTurretAngle and
 * tank.elevation.  Clicking the canvas requests lock; Escape releases it.
 *
 * WAVE SPAWNING SAFETY NOTE:
 * The first UFO of each wave is pushed synchronously so that this.ufos.length > 0
 * by the time the next animation frame runs.  Without this, a rAF could fire
 * between "_wavePending = false" and the first setTimeout(0) callback, see an
 * empty ufos array, and accidentally start the next wave early.
 * _pendingUFOSpawns tracks UFOs still queued so the wave-clear check only
 * triggers after ALL UFOs for that wave have appeared (and been destroyed).
 */
class Game {
  constructor() {
    // ── DOM refs ─────────────────────────────────────────────────────────
    this.canvas = document.createElement('canvas');
    document.body.appendChild(this.canvas);

    this._scoreEl      = document.getElementById('score-val');
    this._waveEl       = document.getElementById('wave-val');
    this._livesEl      = document.getElementById('lives-val');
    this._overlay      = document.getElementById('overlay');
    this._overlayBtn   = document.getElementById('overlay-btn');
    this._waveMsg      = document.getElementById('wave-msg');
    this._gameoverEl   = document.getElementById('gameover');
    this._finalScoreEl = document.getElementById('final-score');
    this._hitFlash     = document.getElementById('hit-flash');

    // ── Three.js core ─────────────────────────────────────────────────────
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x5e8fc9);          // bright sky blue fallback
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x9ec0e0, 200, 900); // light blue horizon haze

    this.camera = new THREE.PerspectiveCamera(
      62, window.innerWidth / window.innerHeight, 0.1, 1200
    );
    this.camera.position.set(0, 12, 18);
    this.clock = new THREE.Clock();

    // ── Game state ────────────────────────────────────────────────────────
    this.score    = 0;
    this.lives    = 3;
    this.wave     = 0;
    this.gameOver = false;
    this.started  = false;
    this.paused   = true;

    this._wavePending       = false;
    this._pendingUFOSpawns  = 0;   // UFOs queued but not yet pushed
    this._waveMsgTimer      = 0;

    // ── Entity lists ──────────────────────────────────────────────────────
    this.bullets   = [];
    this.ufos      = [];
    this.particles = [];
    this.keys      = {};

    // ── Build the world ───────────────────────────────────────────────────
    this._setupLighting();
    this._setupSky();
    this.terrain = new Terrain(this.scene);
    this.tank    = new Tank(this.scene);
    this._createAimReticle();

    // ── Wire up events ────────────────────────────────────────────────────
    this._setupInput();
    window.addEventListener('resize', () => this._onResize());

    // ── Start render loop ─────────────────────────────────────────────────
    this._animate();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Scene setup
  // ─────────────────────────────────────────────────────────────────────────

  _setupLighting() {
    // Strong white ambient — base fill so every surface is readable
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.2));

    // Hemisphere: vivid blue sky overhead, warm green bouncing up from ground
    this.scene.add(new THREE.HemisphereLight(0x4488ff, 0x55aa22, 1.1));

    // Primary sun — bright warm directional, casts sharp shadows
    const sun = new THREE.DirectionalLight(0xfff5cc, 2.6);
    sun.position.set(100, 200, 50);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near   = 1;
    sun.shadow.camera.far    = 600;
    const s = 220;
    sun.shadow.camera.left   = -s;
    sun.shadow.camera.right  =  s;
    sun.shadow.camera.top    =  s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.bias = -0.001;
    this.scene.add(sun);
    this.scene.add(sun.target);

    // Soft fill from the opposite side — prevents harsh black shadow faces
    const fill = new THREE.DirectionalLight(0x99bbff, 0.65);
    fill.position.set(-80, 40, -80);
    this.scene.add(fill);
  }

  _setupSky() {
    // ── Gradient sky dome (vertex-coloured, rendered inside-out) ─────────
    // Deep blue at zenith → pale hazy blue at horizon, like a Halo skybox
    const skyGeo  = new THREE.SphereGeometry(900, 18, 10);
    const topCol  = new THREE.Color(0x1155bb);
    const horizCol= new THREE.Color(0x88c0e0);
    const skyPos  = skyGeo.attributes.position;
    const sCols   = [];
    for (let i = 0; i < skyPos.count; i++) {
      const t = (skyPos.getY(i) + 900) / 1800;       // 0 = nadir → 1 = zenith
      const c = horizCol.clone().lerp(topCol, Math.max(0, t));
      sCols.push(c.r, c.g, c.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCols, 3));
    this.scene.add(new THREE.Mesh(skyGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })
    ));

    // ── Sun disc ─────────────────────────────────────────────────────────
    const sunMesh = new THREE.Mesh(
      new THREE.CircleGeometry(22, 12),
      new THREE.MeshBasicMaterial({ color: 0xfffce0 })
    );
    sunMesh.position.set(300, 420, -500);
    sunMesh.lookAt(0, 0, 0);
    this.scene.add(sunMesh);

    // Sun outer glow
    const corona = new THREE.Mesh(
      new THREE.CircleGeometry(44, 12),
      new THREE.MeshBasicMaterial({ color: 0xffeeaa, transparent: true, opacity: 0.22 })
    );
    corona.position.copy(sunMesh.position);
    corona.lookAt(0, 0, 0);
    this.scene.add(corona);

    // ── Low-poly cloud clusters ──────────────────────────────────────────
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const cloudDefs = [
      [120, 90, -300], [-200, 80, -280], [280, 72, 160],
      [-160, 100, 250], [55, 88, 330], [-310, 75, -110],
      [210, 110, -170], [-90, 96, -360], [0, 115, -200],
    ];
    for (const [cx, cy, cz] of cloudDefs) {
      const cloud = new THREE.Group();
      const puffs = 4 + Math.floor(Math.random() * 4);
      for (let p = 0; p < puffs; p++) {
        const w = 22 + Math.random() * 28;
        const h = 10 + Math.random() * 14;
        const puff = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, w * 0.65),
          cloudMat
        );
        puff.position.set(
          (Math.random() - 0.5) * 55,
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 35
        );
        cloud.add(puff);
      }
      cloud.position.set(cx, cy, cz);
      this.scene.add(cloud);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Aim reticle
  // ─────────────────────────────────────────────────────────────────────────

  _createAimReticle() {
    // Small sphere at the aim point — visible from any camera angle
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x00ff88 });
    this._aimDot = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), dotMat);

    // Outer ring that billboards toward the camera each frame
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00ff88, side: THREE.DoubleSide, transparent: true, opacity: 0.75
    });
    this._aimRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.95, 12), ringMat);

    // Soft glow attached to the dot
    this._aimGlow = new THREE.PointLight(0x00ff88, 1.5, 6);
    this._aimDot.add(this._aimGlow);

    this.scene.add(this._aimDot);
    this.scene.add(this._aimRing);
  }

  _updateAimReticle() {
    const hidden = this.paused || this.gameOver;
    this._aimDot.visible  = !hidden;
    this._aimRing.visible = !hidden;
    if (hidden) return;

    const dir  = this.tank.getFireDirection();
    const muzz = this.tank.getMuzzlePosition();

    // Cast the aim ray and snap to any UFO it nearly passes through
    let aimDist  = 80;
    let onTarget = false;
    for (const ufo of this.ufos) {
      const toUFO = ufo.group.position.clone().sub(muzz);
      const along = toUFO.dot(dir);         // projection onto aim ray
      if (along > 1 && along < 250) {
        const closest = muzz.clone().addScaledVector(dir, along);
        if (closest.distanceTo(ufo.group.position) < ufo.hitRadius + 3) {
          aimDist  = along;
          onTarget = true;
          break;
        }
      }
    }

    const aimPos = muzz.clone().addScaledVector(dir, aimDist);
    this._aimDot.position.copy(aimPos);
    this._aimRing.position.copy(aimPos);
    this._aimRing.lookAt(this.camera.position);  // billboard ring toward camera

    // Green = free aim, red = locked onto a UFO
    const col = onTarget ? 0xff3322 : 0x00ff88;
    this._aimDot.material.color.setHex(col);
    this._aimRing.material.color.setHex(col);
    this._aimGlow.color.setHex(col);
    this._aimGlow.intensity = onTarget ? 3.5 : 1.5;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Input
  // ─────────────────────────────────────────────────────────────────────────

  _setupInput() {
    document.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'Space') { e.preventDefault(); this._tryShoot(); }
    });
    document.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

    // Mouse movement accumulates aim while pointer is locked
    document.addEventListener('mousemove', (e) => {
      if (!document.pointerLockElement || this.gameOver) return;
      const sens = 0.0025;
      this.tank.worldTurretAngle -= e.movementX * sens;
      this.tank.elevation        -= e.movementY * sens;
      this.tank.elevation = Math.max(-0.06, Math.min(Math.PI * 0.44, this.tank.elevation));
    });

    // Left click: if not locked → request lock; if locked → shoot
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (!document.pointerLockElement) {
        this.canvas.requestPointerLock();
      } else {
        this._tryShoot();
      }
    });

    // Overlay button
    this._overlayBtn.addEventListener('click', () => {
      this.canvas.requestPointerLock();
    });

    // Pointer lock state changes
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === this.canvas) {
        this._overlay.classList.add('hidden');
        this.paused = false;
        if (!this.started) {
          this.started = true;
          this._nextWave();
        }
      } else {
        if (!this.gameOver) {
          this._overlay.classList.remove('hidden');
          this._overlayBtn.textContent = 'RESUME';
          this.paused = true;
        }
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Shooting
  // ─────────────────────────────────────────────────────────────────────────

  _tryShoot() {
    if (this.paused || this.gameOver || !this.tank.canShoot()) return;
    this.tank.startCooldown();
    const dir = this.tank.getFireDirection();
    const pos = this.tank.getMuzzlePosition();
    this.bullets.push(new Bullet(this.scene, pos, dir));
    this._muzzleFlash(pos);
  }

  _muzzleFlash(position) {
    const flash = new THREE.PointLight(0xffcc44, 8, 14);
    flash.position.copy(position);
    this.scene.add(flash);
    setTimeout(() => this.scene.remove(flash), 80);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Wave management
  // ─────────────────────────────────────────────────────────────────────────

  _nextWave() {
    if (this._wavePending) return;
    this._wavePending = true;
    this.wave++;
    this._waveEl.textContent = this.wave;
    const delay = this.wave === 1 ? 900 : 3000;
    setTimeout(() => {
      this._showWaveMsg(`WAVE ${this.wave}`);
      this._spawnWave();       // first UFO pushed synchronously (see note in file header)
      this._wavePending = false;
    }, delay);
  }

  _spawnWave() {
    const count = 4 + this.wave * 2;
    this._pendingUFOSpawns = count - 1; // remaining async spawns

    // First UFO spawns RIGHT NOW so ufos.length > 0 before next rAF tick
    this.ufos.push(new UFO(this.scene, this.wave));

    for (let i = 1; i < count; i++) {
      setTimeout(() => {
        this._pendingUFOSpawns = Math.max(0, this._pendingUFOSpawns - 1);
        if (!this.gameOver) this.ufos.push(new UFO(this.scene, this.wave));
      }, i * 500);
    }
  }

  _showWaveMsg(text) {
    this._waveMsg.textContent = text;
    this._waveMsg.classList.remove('hidden');
    this._waveMsgTimer = 2.5;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Collision detection
  // ─────────────────────────────────────────────────────────────────────────

  _checkCollisions() {
    const tankPos = this.tank.group.position;

    // Bullets vs UFOs — iterate both lists backward so splice is safe
    for (let bi = this.bullets.length - 1; bi >= 0; bi--) {
      const bullet = this.bullets[bi];
      if (bullet.isDead()) continue;

      let hit = false;
      for (let ui = this.ufos.length - 1; ui >= 0; ui--) {
        const ufo  = this.ufos[ui];
        const dist = bullet.mesh.position.distanceTo(ufo.group.position);
        if (dist < ufo.hitRadius + 2.5) {
          this._killUFO(ufo, ui);
          bullet.destroy();
          this.bullets.splice(bi, 1);
          hit = true;
          break;
        }
      }
      if (hit) continue;

      // Remove dead bullets that missed
      if (bullet.isDead()) {
        bullet.destroy();
        this.bullets.splice(bi, 1);
      }
    }

    // UFOs that dive too close to the tank deal damage
    for (let ui = this.ufos.length - 1; ui >= 0; ui--) {
      const ufo = this.ufos[ui];
      const dx  = ufo.group.position.x - tankPos.x;
      const dz  = ufo.group.position.z - tankPos.z;
      if (Math.sqrt(dx * dx + dz * dz) < 5.5 && ufo.group.position.y < 12) {
        this._killUFO(ufo, ui);
        this._loseLife();
      }
    }
  }

  _killUFO(ufo, idx) {
    this.particles.push(new ParticleSystem(this.scene, ufo.group.position.clone(), ufo.color));
    ufo.destroy();
    this.ufos.splice(idx, 1);
    this._addScore(100 * this.wave);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Score / lives
  // ─────────────────────────────────────────────────────────────────────────

  _addScore(pts) {
    this.score += pts;
    this._scoreEl.textContent = this.score.toLocaleString();
  }

  _loseLife() {
    this.lives = Math.max(0, this.lives - 1);
    this._livesEl.textContent = '♥'.repeat(this.lives) + '♡'.repeat(3 - this.lives);

    // Brief red flash
    this._hitFlash.classList.add('active');
    setTimeout(() => this._hitFlash.classList.remove('active'), 220);

    if (this.lives === 0) this._endGame();
  }

  _endGame() {
    this.gameOver = true;
    document.exitPointerLock();
    this._finalScoreEl.textContent =
      `Score: ${this.score.toLocaleString()}  |  Waves survived: ${this.wave}`;
    this._gameoverEl.classList.remove('hidden');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Camera
  // ─────────────────────────────────────────────────────────────────────────

  _updateCamera() {
    const tankPos = this.tank.group.position;
    const tankRot = this.tank.group.rotation.y;

    // Sit behind and above the tank hull, lerp smoothly
    const target = new THREE.Vector3(
      tankPos.x + Math.sin(tankRot) * 16,
      tankPos.y + 9,
      tankPos.z + Math.cos(tankRot) * 16
    );
    this.camera.position.lerp(target, 0.08);
    this.camera.lookAt(tankPos.x, tankPos.y + 1.8, tankPos.z);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Main loop
  // ─────────────────────────────────────────────────────────────────────────

  _update(delta) {
    if (this.gameOver || this.paused) return;

    // Wave message countdown
    if (this._waveMsgTimer > 0) {
      this._waveMsgTimer -= delta;
      if (this._waveMsgTimer <= 0) this._waveMsg.classList.add('hidden');
    }

    // Tank
    this.tank.update(delta, this.keys);

    // Bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      this.bullets[i].update(delta);
      if (this.bullets[i].isDead()) {
        this.bullets[i].destroy();
        this.bullets.splice(i, 1);
      }
    }

    // UFOs
    const tankPos = this.tank.group.position;
    for (const ufo of this.ufos) ufo.update(delta, tankPos);

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update(delta);
      if (this.particles[i].isDead()) {
        this.particles[i].destroy();
        this.particles.splice(i, 1);
      }
    }

    // Collisions
    this._checkCollisions();

    // Wave cleared? (all UFOs dead AND no more pending spawns)
    if (this.started && !this._wavePending &&
        this.ufos.length === 0 && this._pendingUFOSpawns <= 0) {
      this._nextWave();
    }

    // Camera
    this._updateCamera();

    // Aim reticle (after camera so billboard lookAt uses fresh camera position)
    this._updateAimReticle();
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const delta = Math.min(this.clock.getDelta(), 0.05); // cap at 50 ms
    this._update(delta);
    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}
