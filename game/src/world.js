// Ember Isles — the world: sunset sky, sea, volcanic island, town, lighthouse,
// runways and rings, all built with three.js. One clear job: everything the
// camera can see. The flight model owns the numbers; this file only draws them.

import * as THREE from '../vendor/three.module.min.js';
import {
  terrainHeight, runwayGroundHeight, RUNWAYS, VOLCANO, LIGHTHOUSE, TOWN,
  SURVEY_POINTS, RING_RADIUS,
} from './config.js';
import { makeRng, range } from './random.js';

const WORLD_SIZE = 7000;

function skyVertexShader() {
  return `
    varying vec3 vPos;
    void main() {
      vPos = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
}

function skyFragmentShader() {
  return `
    uniform vec3 topColor;
    uniform vec3 midColor;
    uniform vec3 horizonColor;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    varying vec3 vPos;
    void main() {
      vec3 d = normalize(vPos);
      float h = clamp(d.y, -0.08, 1.0);
      vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.22, h));
      col = mix(col, topColor, smoothstep(0.18, 0.65, h));
      float sunAmount = pow(max(dot(d, normalize(sunDir)), 0.0), 90.0);
      float glow = pow(max(dot(d, normalize(sunDir)), 0.0), 6.0);
      col += sunColor * (sunAmount * 0.9 + glow * 0.35);
      gl_FragColor = vec4(col, 1.0);
    }`;
}

const SUNSET_SKY = {
  top: new THREE.Color(0x2c3e6e), mid: new THREE.Color(0xe2607a),
  horizon: new THREE.Color(0xff9a3d), sun: new THREE.Color(0xffd27a),
  fog: new THREE.Color(0xf2a06b), hemiSky: new THREE.Color(0xffb27a),
  hemiGround: new THREE.Color(0x2e4a5a), sunLight: new THREE.Color(0xffb066),
  sunIntensity: 2.4, hemiIntensity: 0.85, water: 0x245e7e,
};
const NIGHT_SKY = {
  top: new THREE.Color(0x050914), mid: new THREE.Color(0x0e1a3a),
  horizon: new THREE.Color(0x2a2a55), sun: new THREE.Color(0x8fa8ff),
  fog: new THREE.Color(0x11182e), hemiSky: new THREE.Color(0x223366),
  hemiGround: new THREE.Color(0x0a0f1e), sunLight: new THREE.Color(0x7d92e8),
  sunIntensity: 0.5, hemiIntensity: 0.4, water: 0x0a2036,
};

export class IslandWorld {
  constructor(scene, seed = 7) {
    this.scene = scene;
    this.rng = makeRng(seed);
    this.ringMeshes = [];
    this.checkpointMeshes = [];
    this.smokePuffs = [];
    this.clouds = [];
    this.time = 0;
    this.mode = 'sunset';
    this.buildSky();
    this.buildLights();
    this.buildSea();
    this.buildTerrain();
    this.buildVolcano();
    this.buildTown();
    this.buildLighthouse();
    this.buildRunways();
    this.buildClouds();
    this.buildStars();
    this.buildRain();
    this.buildSmoke();
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(6000, 24, 16);
    this.skyUniforms = {
      topColor: { value: SUNSET_SKY.top.clone() },
      midColor: { value: SUNSET_SKY.mid.clone() },
      horizonColor: { value: SUNSET_SKY.horizon.clone() },
      sunDir: { value: new THREE.Vector3(-1, 0.14, 0.12).normalize() },
      sunColor: { value: SUNSET_SKY.sun.clone() },
    };
    this.sky = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms, vertexShader: skyVertexShader(),
        fragmentShader: skyFragmentShader(), side: THREE.BackSide, depthWrite: false,
      }),
    );
    this.scene.add(this.sky);
    // The sun itself: a bright disc low in the west.
    const sunGeo = new THREE.CircleGeometry(150, 32);
    this.sunDisc = new THREE.Mesh(
      sunGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, fog: false }),
    );
    this.sunDisc.position.set(-5200, 780, 650);
    this.sunDisc.lookAt(0, 0, 0);
    this.scene.add(this.sunDisc);
    this.scene.fog = new THREE.Fog(SUNSET_SKY.fog, 900, 5200);
  }

  buildLights() {
    this.sunLight = new THREE.DirectionalLight(SUNSET_SKY.sunLight, SUNSET_SKY.sunIntensity);
    this.sunLight.position.set(-2600, 700, 600);
    this.scene.add(this.sunLight);
    this.hemi = new THREE.HemisphereLight(SUNSET_SKY.hemiSky, SUNSET_SKY.hemiGround, SUNSET_SKY.hemiIntensity);
    this.scene.add(this.hemi);
    this.scene.add(new THREE.AmbientLight(0x604050, 0.35));
  }

  buildSea() {
    const geo = new THREE.PlaneGeometry(WORLD_SIZE * 2, WORLD_SIZE * 2);
    this.sea = new THREE.Mesh(
      geo,
      new THREE.MeshPhongMaterial({ color: SUNSET_SKY.water, shininess: 90, specular: 0xff9a50 }),
    );
    this.sea.rotation.x = -Math.PI / 2;
    this.sea.position.y = 0;
    this.scene.add(this.sea);
  }

  terrainColor(x, z, h) {
    const distVolcano = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
    const sand = new THREE.Color(0xe8cf9a);
    const grass = new THREE.Color(0x4f8f3a);
    const deepGrass = new THREE.Color(0x2f6b2a);
    const rock = new THREE.Color(0x7a6a58);
    const volcanic = new THREE.Color(0x3a3230);
    const c = new THREE.Color();
    if (h < 3.5) c.copy(sand);
    else if (h < 55) c.copy(grass).lerp(deepGrass, h / 55);
    else if (h < 140) c.copy(deepGrass).lerp(rock, (h - 55) / 85);
    else c.copy(rock);
    if (distVolcano < VOLCANO.radius) {
      c.lerp(volcanic, (1 - distVolcano / VOLCANO.radius) * 0.85);
    }
    // Gentle patchiness so the ground does not read as flat colour.
    const n = Math.sin(x * 0.021 + z * 0.017) * Math.sin(x * 0.008 - z * 0.011);
    c.offsetHSL(0, 0, n * 0.02);
    return c;
  }

  buildTerrain() {
    const segs = 150;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h);
      const c = this.terrainColor(x, z, h);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.terrain = new THREE.Mesh(geo, mat);
    this.scene.add(this.terrain);
  }

  buildVolcano() {
    const group = new THREE.Group();
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(VOLCANO.radius * 0.72, VOLCANO.height, 24, 4),
      new THREE.MeshLambertMaterial({ color: 0x4a3a34 }),
    );
    cone.position.set(VOLCANO.x, VOLCANO.height / 2 - 6, VOLCANO.z);
    group.add(cone);
    // Glowing crater ring — the volcano is alive.
    const crater = new THREE.Mesh(
      new THREE.TorusGeometry(46, 7, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xff5a1e }),
    );
    crater.rotation.x = Math.PI / 2;
    crater.position.set(VOLCANO.x, VOLCANO.height - 2, VOLCANO.z);
    group.add(crater);
    const craterGlow = new THREE.Mesh(
      new THREE.CircleGeometry(40, 24),
      new THREE.MeshBasicMaterial({ color: 0xff7a2a }),
    );
    craterGlow.rotation.x = -Math.PI / 2;
    craterGlow.position.set(VOLCANO.x, VOLCANO.height - 1, VOLCANO.z);
    group.add(craterGlow);
    this.scene.add(group);
  }

  buildSmoke() {
    const geo = new THREE.SphereGeometry(16, 8, 6);
    const mat = new THREE.MeshLambertMaterial({ color: 0x9a8f88, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 10; i += 1) {
      const puff = new THREE.Mesh(geo, mat);
      puff.position.set(
        VOLCANO.x + range(this.rng, -30, 30),
        VOLCANO.height + i * 22,
        VOLCANO.z + range(this.rng, -30, 30),
      );
      const s = 0.7 + i * 0.28;
      puff.scale.set(s, s * 0.7, s);
      puff.userData.rise = range(this.rng, 6, 12);
      this.smokePuffs.push(puff);
      this.scene.add(puff);
    }
  }

  buildTown() {
    const group = new THREE.Group();
    const wallColors = [0xf2e3c2, 0xe8b48a, 0xdfe8f2, 0xf2d3a0, 0xcfe0b8];
    const roofColors = [0xb8452e, 0x8a4a2e, 0x3e6b8a, 0x6b4a8a];
    for (let i = 0; i < TOWN.houses; i += 1) {
      const a = this.rng() * Math.PI * 2;
      const r = Math.sqrt(this.rng()) * TOWN.spread;
      const x = TOWN.cx + Math.cos(a) * r;
      const z = TOWN.cz + Math.sin(a) * r * 0.8;
      const ground = runwayGroundHeight(x, z);
      if (ground < 2) continue; // keep houses off the beach
      const w = range(this.rng, 10, 18);
      const d = range(this.rng, 10, 16);
      const h = range(this.rng, 7, 13);
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshLambertMaterial({ color: wallColors[i % wallColors.length] }),
      );
      wall.position.set(x, ground + h / 2, z);
      wall.rotation.y = this.rng() * Math.PI;
      group.add(wall);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(w, d) * 0.72, range(this.rng, 4, 7), 4),
        new THREE.MeshLambertMaterial({ color: roofColors[i % roofColors.length] }),
      );
      roof.position.set(x, ground + h + 2.5, z);
      roof.rotation.y = wall.rotation.y + Math.PI / 4;
      group.add(roof);
      // Lit window: a small warm emissive plane on the wall facing the runway.
      const win = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 3),
        new THREE.MeshBasicMaterial({ color: 0xffd27a }),
      );
      win.position.set(x, ground + h * 0.55, z + d / 2 + 0.1);
      group.add(win);
    }
    this.scene.add(group);
  }

  buildLighthouse() {
    const group = new THREE.Group();
    const ground = runwayGroundHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(5, 7, LIGHTHOUSE.height, 12),
      new THREE.MeshLambertMaterial({ color: 0xf2ede2 }),
    );
    tower.position.set(LIGHTHOUSE.x, ground + LIGHTHOUSE.height / 2, LIGHTHOUSE.z);
    group.add(tower);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.6, 6, 12),
      new THREE.MeshLambertMaterial({ color: 0xc23a2e }),
    );
    band.position.set(LIGHTHOUSE.x, ground + LIGHTHOUSE.height * 0.55, LIGHTHOUSE.z);
    group.add(band);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(4, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff2b0 }),
    );
    lamp.position.set(LIGHTHOUSE.x, ground + LIGHTHOUSE.height + 2, LIGHTHOUSE.z);
    group.add(lamp);
    // Rotating beam: a long translucent cone.
    const beamGeo = new THREE.ConeGeometry(9, 190, 12, 1, true);
    beamGeo.rotateZ(-Math.PI / 2);
    beamGeo.translate(95, 0, 0);
    this.beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfff2b0, transparent: true, opacity: 0.22,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    this.beam.position.set(LIGHTHOUSE.x, ground + LIGHTHOUSE.height + 2, LIGHTHOUSE.z);
    group.add(this.beam);
    this.scene.add(group);
  }

  buildRunways() {
    this.runwayLights = [];
    for (const r of Object.values(RUNWAYS)) {
      const group = new THREE.Group();
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(r.length, r.width),
        new THREE.MeshLambertMaterial({ color: 0x2e2e34 }),
      );
      strip.rotation.x = -Math.PI / 2;
      strip.rotation.z = -r.heading + Math.PI / 2;
      strip.position.set(r.cx, r.altitude + 0.4, r.cz);
      group.add(strip);
      // Centreline dashes. Forward is (sin h, -cos h); right is (cos h, sin h).
      for (let d = -r.length / 2 + 20; d < r.length / 2 - 10; d += 34) {
        const dash = new THREE.Mesh(
          new THREE.PlaneGeometry(16, 1.6),
          new THREE.MeshBasicMaterial({ color: 0xf2f2e8 }),
        );
        dash.rotation.x = -Math.PI / 2;
        dash.rotation.z = -r.heading + Math.PI / 2;
        const alongX = Math.sin(r.heading) * d;
        const alongZ = -Math.cos(r.heading) * d;
        dash.position.set(r.cx + alongX, r.altitude + 0.6, r.cz + alongZ);
        group.add(dash);
      }
      // Edge lights: warm dots down both sides, brighter at night.
      const lightGeo = new THREE.SphereGeometry(1.1, 8, 6);
      for (let d = -r.length / 2 + 8; d <= r.length / 2 - 8; d += 30) {
        for (const side of [-1, 1]) {
          const bulb = new THREE.Mesh(
            lightGeo,
            new THREE.MeshBasicMaterial({ color: 0xffc46b }),
          );
          const alongX = Math.sin(r.heading) * d;
          const alongZ = -Math.cos(r.heading) * d;
          const acrossX = Math.cos(r.heading) * side * (r.width / 2 + 3);
          const acrossZ = Math.sin(r.heading) * side * (r.width / 2 + 3);
          bulb.position.set(r.cx + alongX + acrossX, r.altitude + 1.2, r.cz + alongZ + acrossZ);
          group.add(bulb);
          this.runwayLights.push(bulb);
        }
      }
      // Approach light bar: 5 lights on the final approach, 60 m out.
      for (let i = -2; i <= 2; i += 1) {
        const bulb = new THREE.Mesh(
          lightGeo,
          new THREE.MeshBasicMaterial({ color: 0x7dff9a }),
        );
        const out = r.length / 2 + 60;
        const alongX = Math.sin(r.heading) * -out;
        const alongZ = -Math.cos(r.heading) * -out;
        const acrossX = Math.cos(r.heading) * i * 7;
        const acrossZ = Math.sin(r.heading) * i * 7;
        bulb.position.set(r.cx + alongX + acrossX, r.altitude + 1.2, r.cz + alongZ + acrossZ);
        group.add(bulb);
        this.runwayLights.push(bulb);
      }
      this.scene.add(group);
    }
  }

  buildClouds() {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffd9c2, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 16; i += 1) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(this.rng() * 3);
      for (let j = 0; j < puffs; j += 1) {
        const s = range(this.rng, 40, 90);
        const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), mat);
        puff.position.set(range(this.rng, -90, 90), range(this.rng, -8, 8), range(this.rng, -30, 30));
        puff.scale.y = 0.42;
        cloud.add(puff);
      }
      cloud.position.set(
        range(this.rng, -3200, 3600),
        range(this.rng, 380, 620),
        range(this.rng, -2400, 2400),
      );
      cloud.userData.drift = range(this.rng, 2, 6);
      this.clouds.push(cloud);
      this.scene.add(cloud);
    }
  }

  buildStars() {
    const count = 500;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const a = this.rng() * Math.PI * 2;
      const e = range(this.rng, 0.12, 1.4);
      const r = 5600;
      pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
      pos[i * 3 + 1] = Math.sin(e) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xdde6ff, size: 7, sizeAttenuation: false, transparent: true, opacity: 0 }),
    );
    this.scene.add(this.stars);
  }

  buildRain() {
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = range(this.rng, -120, 120);
      pos[i * 3 + 1] = range(this.rng, -40, 80);
      pos[i * 3 + 2] = range(this.rng, -120, 120);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xaac4de, size: 2.2, transparent: true, opacity: 0 }),
    );
    this.scene.add(this.rain);
  }

  /** Build (or rebuild) the ring + checkpoint meshes for a mission definition. */
  setMission(def) {
    for (const m of this.ringMeshes) this.scene.remove(m);
    for (const m of this.checkpointMeshes) this.scene.remove(m);
    this.ringMeshes = [];
    this.checkpointMeshes = [];
    const ringGeo = new THREE.TorusGeometry(RING_RADIUS, 1.8, 10, 40);
    for (const g of def.goals) {
      if (g.kind === 'ring') {
        const mesh = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.95 }),
        );
        mesh.position.set(g.x, g.y, g.z);
        // Rings face along the course, not the camera: face the next goal.
        mesh.userData.baseColor = new THREE.Color(0xffb020);
        this.scene.add(mesh);
        this.ringMeshes.push(mesh);
      } else if (g.kind === 'checkpoint') {
        const marker = new THREE.Group();
        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(14),
          new THREE.MeshBasicMaterial({ color: 0x35d0ff }),
        );
        marker.add(gem);
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(1.2, 1.2, 160, 8, 1, true),
          new THREE.MeshBasicMaterial({ color: 0x35d0ff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
        );
        beam.position.y = -60;
        marker.add(beam);
        marker.position.set(g.x, g.y, g.z);
        this.scene.add(marker);
        this.checkpointMeshes.push(marker);
      }
    }
    // Face each ring toward the previous goal so the course reads as a line.
    const rings = def.goals.filter((g) => g.kind === 'ring');
    rings.forEach((g, i) => {
      const prev = rings[i - 1] ?? { x: 1500, y: 300, z: 420 };
      const mesh = this.ringMeshes[i];
      if (!mesh) return;
      mesh.lookAt(prev.x, prev.y, prev.z);
    });
    this.setMode(def.night ? 'night' : 'sunset');
    this.rain.material.opacity = def.rain ? 0.75 : 0;
  }

  setMode(mode) {
    this.mode = mode;
    const s = mode === 'night' ? NIGHT_SKY : SUNSET_SKY;
    this.skyUniforms.topColor.value.copy(s.top);
    this.skyUniforms.midColor.value.copy(s.mid);
    this.skyUniforms.horizonColor.value.copy(s.horizon);
    this.skyUniforms.sunColor.value.copy(s.sun);
    this.scene.fog.color.copy(s.fog);
    this.sunLight.color.copy(s.sunLight);
    this.sunLight.intensity = s.sunIntensity;
    this.hemi.color.copy(s.hemiSky);
    this.hemi.groundColor.copy(s.hemiGround);
    this.hemi.intensity = s.hemiIntensity;
    this.sea.material.color.setHex(s.water);
    this.sunDisc.material.color.setHex(mode === 'night' ? 0xdde6ff : 0xffe9a8);
    this.sunDisc.position.y = mode === 'night' ? 1600 : 780;
    this.stars.material.opacity = mode === 'night' ? 0.9 : 0;
    for (const bulb of this.runwayLights) {
      bulb.material = bulb.material.clone();
      bulb.material.color.setHex(mode === 'night' ? 0xffe9a8 : 0xffc46b);
    }
  }

  /** Highlight ring i as the next target; passed rings go green and dim. */
  setRingStates(nextIndex, passedCount) {
    this.ringMeshes.forEach((mesh, i) => {
      if (i < passedCount) {
        mesh.material.color.setHex(0x35d07a);
        mesh.material.opacity = 0.35;
        mesh.scale.setScalar(1);
      } else if (i === nextIndex) {
        mesh.material.color.setHex(0xffc020);
        mesh.material.opacity = 1;
        const pulse = 1 + 0.05 * Math.sin(this.time * 5);
        mesh.scale.setScalar(pulse);
      } else {
        mesh.material.color.setHex(0xffb020);
        mesh.material.opacity = 0.95;
        mesh.scale.setScalar(1);
      }
    });
    this.checkpointMeshes.forEach((marker) => {
      marker.children[0].rotation.y = this.time * 1.5;
      marker.children[0].rotation.x = this.time * 0.7;
    });
  }

  /** Chase camera: close behind and slightly below the plane, looking ahead. */
  placeCamera(camera, flight) {
    const fx = Math.sin(flight.heading);
    const fz = -Math.cos(flight.heading);
    const back = 15;
    const up = 4.6;
    const targetX = flight.x - fx * back;
    const targetY = flight.y + up - flight.pitch * 6;
    const targetZ = flight.z - fz * back;
    camera.position.x += (targetX - camera.position.x) * 0.12;
    camera.position.y += (targetY - camera.position.y) * 0.12;
    camera.position.z += (targetZ - camera.position.z) * 0.12;
    camera.lookAt(
      flight.x + fx * 26,
      flight.y + flight.pitch * 18 - 1,
      flight.z + fz * 26,
    );
    camera.rotation.z += flight.roll * 0.12;
  }

  update(dt, flight) {
    this.time += dt;
    for (const puff of this.smokePuffs) {
      puff.position.y += puff.userData.rise * dt;
      if (puff.position.y > VOLCANO.height + 260) {
        puff.position.y = VOLCANO.height + 10;
      }
      puff.position.x += 4 * dt;
    }
    for (const cloud of this.clouds) {
      cloud.position.x += cloud.userData.drift * dt;
      if (cloud.position.x > 3800) cloud.position.x = -3400;
    }
    this.beam.rotation.y = this.time * 0.5;
    if (this.rain.material.opacity > 0 && flight) {
      this.rain.position.set(flight.x, flight.y, flight.z);
      const pos = this.rain.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 1) {
        let y = pos.getY(i) - 130 * dt;
        if (y < -40) y = 80;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
  }
}
