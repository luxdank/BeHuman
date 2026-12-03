import * as THREE from 'three';

export type SeaFishSpecies = 'salmon' | 'tropical' | 'cod' | 'goldfish';

export interface SeaFishActor {
  id: string;
  species: SeaFishSpecies;
  label: string;
  group: THREE.Group;
  tailPivot: THREE.Group;
  finLeft: THREE.Mesh;
  finRight: THREE.Mesh;
  hitProxy: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  baseDepthY: number;
  yaw: number;
  speed: number;
  swimPhase: number;
  turnOffset: number;
  orbitDir: 1 | -1;
  targetRadius: number;
  hopVelY: number;
  hopOffsetY: number;
  jumpTimer: number;
}

const SPECIES_CONFIG: Record<
  SeaFishSpecies,
  { label: string; body: number; belly: number; fin: number; length: number; height: number }
> = {
  salmon: {
    label: 'Salmão do Mar',
    body: 0xd14b42,
    belly: 0x9aa9b8,
    fin: 0xe67e73,
    length: 0.62,
    height: 0.24,
  },
  tropical: {
    label: 'Peixe-Palhaço',
    body: 0xff7a1a,
    belly: 0xffffff,
    fin: 0xffae52,
    length: 0.44,
    height: 0.24,
  },
  cod: {
    label: 'Bacalhau',
    body: 0xc2a478,
    belly: 0xe5d3b3,
    fin: 0x9c8259,
    length: 0.56,
    height: 0.22,
  },
  goldfish: {
    label: 'Peixe Dourado',
    body: 0xfacc15,
    belly: 0xfef08a,
    fin: 0xf59e0b,
    length: 0.46,
    height: 0.22,
  },
};

const SPECIES_LIST: SeaFishSpecies[] = ['salmon', 'tropical', 'cod', 'goldfish'];

export class SeaFishManager {
  public readonly group = new THREE.Group();
  public readonly fish: SeaFishActor[] = [];
  public readonly hitProxies: THREE.Mesh[] = [];

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private idCounter = 0;
  private respawnTimer = 0;
  private hitMat: THREE.MeshBasicMaterial;
  private eyeMat: THREE.MeshStandardMaterial;

  constructor(private isSoftwareGl: boolean) {
    this.group.name = 'SeaFish';
    this.hitMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    this.eyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.2 }),
    );
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  public spawnInitialSchool(count = 16) {
    for (let i = 0; i < count; i++) {
      const species = SPECIES_LIST[i % SPECIES_LIST.length];
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const radius = 12.8 + (i % 4) * 2.4 + Math.random() * 1.4;
      this.spawnFish(
        species,
        Math.cos(angle) * radius,
        Math.sin(angle) * radius,
        radius,
      );
    }
  }

  public spawnFish(
    species: SeaFishSpecies,
    x: number,
    z: number,
    preferredRadius?: number,
  ): SeaFishActor {
    const id = `fish_${++this.idCounter}`;
    const cfg = SPECIES_CONFIG[species];
    const g = new THREE.Group();
    g.name = `SeaFish_${id}`;

    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: cfg.body,
        emissive: cfg.body,
        emissiveIntensity: 0.16,
        roughness: 0.42,
      }),
    );
    const bellyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: cfg.belly,
        emissive: cfg.belly,
        emissiveIntensity: 0.12,
        roughness: 0.45,
      }),
    );
    const finMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: cfg.fin,
        roughness: 0.5,
      }),
    );

    const body = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.18, cfg.height, cfg.length)),
      bodyMat,
    );
    body.castShadow = !this.isSoftwareGl;
    g.add(body);

    // Contrasting stripe / belly detail
    const stripe = new THREE.Mesh(
      this.trackGeo(
        new THREE.BoxGeometry(
          0.19,
          species === 'tropical' ? cfg.height * 1.02 : cfg.height * 0.42,
          species === 'tropical' ? 0.12 : cfg.length * 0.86,
        ),
      ),
      bellyMat,
    );
    stripe.position.set(0, species === 'tropical' ? 0 : -cfg.height * 0.25, 0);
    g.add(stripe);

    // Dorsal fin
    const dorsal = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.04, 0.1, cfg.length * 0.42)),
      finMat,
    );
    dorsal.position.set(0, cfg.height * 0.5 + 0.04, -0.02);
    g.add(dorsal);

    // Eyes
    const eyeGeo = this.trackGeo(new THREE.BoxGeometry(0.04, 0.05, 0.05));
    [-0.09, 0.09].forEach((ex) => {
      const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
      eye.position.set(ex, 0.03, cfg.length * 0.34);
      g.add(eye);
    });

    // Side pectoral fins
    const sideFinGeo = this.trackGeo(new THREE.BoxGeometry(0.12, 0.04, 0.1));
    const finLeft = new THREE.Mesh(sideFinGeo, finMat);
    finLeft.position.set(-0.14, -0.02, 0.08);
    g.add(finLeft);
    const finRight = new THREE.Mesh(sideFinGeo, finMat);
    finRight.position.set(0.14, -0.02, 0.08);
    g.add(finRight);

    // Tail pivot
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -cfg.length * 0.5);
    const tail = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.05, cfg.height * 0.9, 0.18)),
      finMat,
    );
    tail.position.z = -0.09;
    tailPivot.add(tail);
    g.add(tailPivot);

    const hitProxy = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.7, 0.7, 0.9)),
      this.hitMat,
    );
    hitProxy.userData.fishId = id;
    g.add(hitProxy);

    const baseDepthY = 0.06 + Math.random() * 0.16;
    const orbitDir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    const yaw = Math.atan2(-z, x) + (orbitDir === 1 ? 0 : Math.PI);

    g.position.set(x, baseDepthY, z);
    g.rotation.y = yaw;
    this.group.add(g);
    this.hitProxies.push(hitProxy);

    const actor: SeaFishActor = {
      id,
      species,
      label: cfg.label,
      group: g,
      tailPivot,
      finLeft,
      finRight,
      hitProxy,
      x,
      y: baseDepthY,
      z,
      baseDepthY,
      yaw,
      speed: 1.4 + Math.random() * 0.9,
      swimPhase: Math.random() * Math.PI * 2,
      turnOffset: (Math.random() - 0.5) * 0.3,
      orbitDir,
      targetRadius: preferredRadius ?? Math.max(12.8, Math.min(24.5, Math.hypot(x, z))),
      hopVelY: 0,
      hopOffsetY: 0,
      jumpTimer: 4 + Math.random() * 14,
    };

    this.fish.push(actor);
    return actor;
  }

  public catchFishNear(
    x: number,
    z: number,
    maxDist = 8.5,
  ): { caught: boolean; x: number; y: number; z: number; label: string } | null {
    if (this.fish.length === 0) return null;
    let bestIdx = -1;
    let bestDist = maxDist;
    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      const d = Math.hypot(f.x - x, f.z - z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    // If fisherman is on shore and fish are slightly further out, pick closest sea fish up to 13 units
    if (bestIdx === -1) {
      let fallbackDist = 14.0;
      for (let i = 0; i < this.fish.length; i++) {
        const f = this.fish[i];
        const d = Math.hypot(f.x - x, f.z - z);
        if (d < fallbackDist) {
          fallbackDist = d;
          bestIdx = i;
        }
      }
    }
    if (bestIdx === -1) return null;

    const caught = this.fish[bestIdx];
    const info = {
      caught: true,
      x: caught.x,
      y: Math.max(0.45, caught.y),
      z: caught.z,
      label: caught.label,
    };
    this.group.remove(caught.group);
    const pIdx = this.hitProxies.indexOf(caught.hitProxy);
    if (pIdx !== -1) this.hitProxies.splice(pIdx, 1);
    this.fish.splice(bestIdx, 1);
    return info;
  }

  public triggerJump(fishId: string): SeaFishActor | undefined {
    const f = this.fish.find((item) => item.id === fishId);
    if (!f) return undefined;
    f.hopVelY = 3.2;
    return f;
  }

  public update(
    dt: number,
    elapsed: number,
    stormActive: boolean,
    onBreach?: (x: number, y: number, z: number) => void,
    minSwimRadius = 12.3,
  ) {
    const clampedDt = Math.min(dt, 0.05);
    const maxSwimRadius = Math.max(27, minSwimRadius + 8);

    // Natural ocean fish replenishment so fishing never permanently empties the sea
    if (this.fish.length < 18) {
      this.respawnTimer += clampedDt;
      if (this.respawnTimer >= 7.5) {
        this.respawnTimer = 0;
        const species = SPECIES_LIST[Math.floor(Math.random() * SPECIES_LIST.length)];
        const angle = Math.random() * Math.PI * 2;
        const radius = minSwimRadius + 1.5 + Math.random() * 6;
        this.spawnFish(
          species,
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          radius,
        );
      }
    }

    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      f.swimPhase += clampedDt * (f.speed * 5.2);
      if (f.targetRadius < minSwimRadius + 0.6) {
        f.targetRadius = minSwimRadius + 0.8 + (i % 5) * 1.1;
      }

      // Orbit gently around the island shoreline
      const r = Math.hypot(f.x, f.z) || minSwimRadius + 2;
      const radialAngle = Math.atan2(f.z, f.x);
      const tangentAngle = radialAngle + f.orbitDir * (Math.PI * 0.5);
      const radialError = f.targetRadius - r;
      const steerInward = Math.max(-0.55, Math.min(0.55, radialError * 0.16));
      const desiredYaw =
        Math.atan2(Math.sin(tangentAngle), Math.cos(tangentAngle)) +
        steerInward * f.orbitDir +
        Math.sin(elapsed * 0.7 + f.swimPhase * 0.12) * 0.22;

      let diff = ((desiredYaw - f.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      f.yaw += diff * (1 - Math.exp(-3.5 * clampedDt));

      const moveSpeed = f.speed * (stormActive ? 1.25 : 1.0);
      f.x += Math.sin(f.yaw) * moveSpeed * clampedDt;
      f.z += Math.cos(f.yaw) * moveSpeed * clampedDt;

      // Hard safety boundary outside island coastline
      const newR = Math.hypot(f.x, f.z);
      if (newR < minSwimRadius && newR > 0.01) {
        f.x = (f.x / newR) * minSwimRadius;
        f.z = (f.z / newR) * minSwimRadius;
      } else if (newR > maxSwimRadius) {
        f.x = (f.x / newR) * maxSwimRadius;
        f.z = (f.z / newR) * maxSwimRadius;
      }

      // Occasional playful sea breach jump
      f.jumpTimer -= clampedDt;
      if (f.jumpTimer <= 0 && f.hopOffsetY === 0) {
        f.jumpTimer = 7 + Math.random() * 14;
        f.hopVelY = 2.6 + Math.random() * 0.9;
        onBreach?.(f.x, 0.42, f.z);
      }

      if (f.hopVelY !== 0 || f.hopOffsetY > 0) {
        f.hopVelY -= 8.8 * clampedDt;
        f.hopOffsetY += f.hopVelY * clampedDt;
        if (f.hopOffsetY <= 0) {
          f.hopOffsetY = 0;
          f.hopVelY = 0;
        }
      }

      f.y = f.baseDepthY + Math.sin(elapsed * 2.1 + i) * 0.06 + f.hopOffsetY;
      f.group.position.set(f.x, f.y, f.z);
      f.group.rotation.y = f.yaw;
      f.group.rotation.x =
        f.hopOffsetY > 0.02 ? -Math.max(-0.55, Math.min(0.55, f.hopVelY * 0.16)) : 0;

      // Tail and pectoral fin animation
      f.tailPivot.rotation.y = Math.sin(f.swimPhase) * 0.45;
      const finWave = Math.sin(f.swimPhase * 0.7) * 0.28;
      f.finLeft.rotation.z = finWave;
      f.finRight.rotation.z = -finWave;
    }
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
