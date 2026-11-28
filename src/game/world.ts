import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  CONTINENT_ANCHORS,
  PETRI_RADIUS,
  PETRI_Y,
  WORLD_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
} from './terrainMath';
import type { ProceduralTextureSet } from './textures';

export interface WorldEnvironment {
  root: THREE.Group;
  waterMesh: THREE.Mesh;
  rayGroup: THREE.Group;
  kelpMesh: THREE.InstancedMesh;
  petriGroup: THREE.Group;
  update: (elapsed: number) => void;
  updateMicrocosmParallax: (elapsed: number, camX: number, camZ: number, focusProgress: number) => void;
  dispose: () => void;
}

function perturbGeometry(geo: THREE.BufferGeometry, amp: number, freq: number): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * freq + y * freq * 0.7) * Math.cos(z * freq - y * freq * 0.5) +
      Math.sin((x + z) * freq * 1.9) * 0.45;
    const scale = 1 + n * amp;
    pos.setXYZ(i, x * scale, y * (1 + n * amp * 0.65), z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildStaghornCoralGeometry(): THREE.BufferGeometry {
  const branches: THREE.BufferGeometry[] = [];
  const specs: Array<[number, number, number, number, number, number, number]> = [
    [0, 0.45, 0, 0, 0, 0.2, 0.92],
    [0.28, 0.78, 0.14, 0.28, -0.5, 0.13, 0.96],
    [-0.26, 0.74, -0.16, -0.25, 0.46, 0.13, 0.92],
    [0.1, 0.98, -0.28, -0.52, 0.12, 0.1, 0.86],
    [-0.14, 0.94, 0.3, 0.48, 0.2, 0.1, 0.86],
    [0.44, 1.12, 0.22, 0.35, -0.78, 0.08, 0.68],
    [-0.42, 1.06, -0.25, -0.35, 0.72, 0.08, 0.68],
  ];
  for (const [x, y, z, rx, rz, r, len] of specs) {
    const cyl = new THREE.CylinderGeometry(r * 0.52, r, len, 9, 2);
    cyl.rotateX(rx);
    cyl.rotateZ(rz);
    cyl.translate(x, y, z);
    branches.push(cyl);
  }
  const merged = mergeGeometries(branches);
  branches.forEach((b) => b.dispose());
  return perturbGeometry(merged, 0.08, 6.5);
}

function buildTableCoralGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.19, 0.34, 0.68, 10);
  stem.translate(0, 0.34, 0);
  const disc1 = new THREE.CylinderGeometry(1.22, 0.74, 0.19, 14);
  disc1.translate(0.1, 0.7, 0);
  const disc2 = new THREE.CylinderGeometry(0.8, 0.48, 0.16, 12);
  disc2.translate(-0.25, 0.92, 0.22);
  const merged = mergeGeometries([stem, disc1, disc2]);
  stem.dispose();
  disc1.dispose();
  disc2.dispose();
  return perturbGeometry(merged, 0.08, 4.2);
}

function buildAnemoneClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.SphereGeometry(0.48, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  base.scale(1.15, 0.55, 1.15);
  parts.push(base);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const ring = i % 2 === 0 ? 0.32 : 0.17;
    const len = 0.55 + (i % 3) * 0.14;
    const tent = new THREE.ConeGeometry(0.055, len, 6);
    tent.translate(0, len * 0.5, 0);
    tent.rotateZ((i % 2 === 0 ? -0.45 : -0.22) * Math.cos(a));
    tent.rotateX((i % 2 === 0 ? 0.45 : 0.22) * Math.sin(a));
    tent.translate(Math.cos(a) * ring, 0.18, Math.sin(a) * ring);
    parts.push(tent);
  }
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

function buildKelpClusterGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 3; b++) {
    const geo = new THREE.PlaneGeometry(0.48, 5.4, 2, 12);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const rotY = (b / 3) * Math.PI * 2;
    const offX = Math.cos(rotY) * 0.24;
    const offZ = Math.sin(rotY) * 0.24;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + 2.7;
      const t = Math.max(0, Math.min(1, y / 5.4));
      const x = pos.getX(i);
      const widthScale = Math.sin(t * Math.PI) * 1.18 + 0.12;
      const lx = x * widthScale + Math.sin(t * Math.PI * 2.4 + b) * 0.25;
      const lz = Math.cos(t * Math.PI * 2.1 + b) * 0.2;
      pos.setXYZ(
        i,
        offX + lx * Math.cos(rotY) - lz * Math.sin(rotY),
        y,
        offZ + lx * Math.sin(rotY) + lz * Math.cos(rotY)
      );
    }
    blades.push(geo);
  }
  const merged = mergeGeometries(blades);
  blades.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

function buildPalmGeometries(): { trunkGeo: THREE.BufferGeometry; frondGeo: THREE.BufferGeometry } {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.32, 2.2, 0.12),
    new THREE.Vector3(0.85, 4.8, 0.25),
    new THREE.Vector3(1.15, 7.0, 0.3),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 12, 0.24, 8, false);

  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const leaf = new THREE.PlaneGeometry(0.95, 3.2, 2, 6);
    const pos = leaf.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k) + 1.6;
      const t = Math.max(0, Math.min(1, y / 3.2));
      const x = pos.getX(k) * Math.sin(t * Math.PI) * 1.05;
      const droop = -Math.pow(t, 1.8) * 1.35;
      pos.setXYZ(k, x, droop + t * 0.35, y);
    }
    leaf.rotateY(a);
    leaf.translate(1.15, 7.05, 0.3);
    fronds.push(leaf);
  }
  const frondGeo = mergeGeometries(fronds);
  fronds.forEach((f) => f.dispose());
  frondGeo.computeVertexNormals();
  return { trunkGeo, frondGeo };
}

function buildTropicalFernGeometry(): THREE.BufferGeometry {
  const leaves: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const blade = new THREE.PlaneGeometry(0.45, 1.5, 2, 5);
    const pos = blade.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k) + 0.75;
      const t = Math.max(0, Math.min(1, y / 1.5));
      const x = pos.getX(k) * Math.sin(t * Math.PI) * 1.1;
      const arc = Math.sin(t * Math.PI * 0.7) * 0.55 - t * t * 0.35;
      pos.setXYZ(k, x, arc + 0.15, y);
    }
    blade.rotateY(a);
    leaves.push(blade);
  }
  const merged = mergeGeometries(leaves);
  leaves.forEach((l) => l.dispose());
  merged.computeVertexNormals();
  return merged;
}

export function buildPlantedFloraGroup(kind: 'sea_moss' | 'kelp_stalk' | 'island_flora'): THREE.Group {
  const group = new THREE.Group();
  if (kind === 'sea_moss') {
    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x3f9653,
      roughness: 0.72,
      emissive: 0x0d2e14,
      emissiveIntensity: 0.14,
    });
    const tuftGeo = new THREE.SphereGeometry(0.45, 10, 8);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const tuft = new THREE.Mesh(tuftGeo, mossMat);
      const r = i === 0 ? 0 : 0.42;
      tuft.position.set(Math.cos(a) * r, 0.14, Math.sin(a) * r);
      tuft.scale.set(1.25, 0.48, 1.15);
      group.add(tuft);
    }
  } else if (kind === 'kelp_stalk') {
    const kelpMat = new THREE.MeshPhysicalMaterial({
      color: 0x2c7d4b,
      roughness: 0.44,
      sheen: 0.5,
      sheenColor: new THREE.Color(0x7be89e),
      side: THREE.DoubleSide,
    });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xd9a83c, roughness: 0.3 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 4.2 + i * 0.5, 7), kelpMat);
      stalk.position.set(Math.cos(a) * 0.22, 2.1, Math.sin(a) * 0.22);
      stalk.rotation.z = Math.cos(a) * 0.12;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.6, 5), kelpMat);
      blade.position.set(Math.cos(a) * 0.34, 3.3 + i * 0.3, Math.sin(a) * 0.34);
      blade.scale.set(0.25, 1, 1);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), bulbMat);
      bulb.position.set(Math.cos(a) * 0.24, 2.5 + i * 0.3, Math.sin(a) * 0.24);
      group.add(stalk, blade, bulb);
    }
  } else {
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x546e38, roughness: 0.78 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b8f3e, roughness: 0.58, side: THREE.DoubleSide });
    const bloomMat = new THREE.MeshStandardMaterial({ color: 0xf0b248, roughness: 0.35 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 1.1, 8), stemMat);
    trunk.position.y = 0.55;
    group.add(trunk);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.45, 5), leafMat);
      frond.position.set(Math.cos(a) * 0.55, 1.05, Math.sin(a) * 0.55);
      frond.rotation.set(0.95 * Math.sin(a), -a, -0.95 * Math.cos(a));
      frond.scale.set(0.4, 1, 1);
      group.add(frond);
    }
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bloomMat);
    flower.position.y = 1.25;
    flower.scale.set(1.2, 0.7, 1.2);
    group.add(flower);
  }
  return group;
}

function createPrimordialFluidTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  // Deep Primordial Ocean ('primordial soup'): dark abyssal blue -> deep teal -> turquoise thermal basin
  const grad = ctx.createRadialGradient(cx, cy, 45, cx, cy, size * 0.68);
  grad.addColorStop(0, '#0f7382');
  grad.addColorStop(0.34, '#0b5670');
  grad.addColorStop(0.68, '#073558');
  grad.addColorStop(1, '#031930');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Swirling primordial currents in rich dark-blue, teal, and turquoise (never washed out white)
  for (let i = 0; i < 52; i++) {
    const px = ((i * 197.3) % 1) * size;
    const py = ((i * 313.7) % 1) * size;
    const rad = 70 + (i % 7) * 34;
    const bGrad = ctx.createRadialGradient(px, py, 8, px, py, rad);
    if (i % 4 === 0) {
      bGrad.addColorStop(0, 'rgba(38, 178, 192, 0.17)');
      bGrad.addColorStop(0.55, 'rgba(18, 120, 148, 0.08)');
      bGrad.addColorStop(1, 'rgba(5, 36, 62, 0)');
    } else if (i % 4 === 1) {
      bGrad.addColorStop(0, 'rgba(42, 186, 134, 0.14)');
      bGrad.addColorStop(0.55, 'rgba(20, 122, 102, 0.06)');
      bGrad.addColorStop(1, 'rgba(5, 36, 62, 0)');
    } else if (i % 4 === 2) {
      bGrad.addColorStop(0, 'rgba(84, 196, 214, 0.11)');
      bGrad.addColorStop(1, 'rgba(5, 36, 62, 0)');
    } else {
      bGrad.addColorStop(0, 'rgba(4, 20, 48, 0.28)');
      bGrad.addColorStop(1, 'rgba(5, 36, 62, 0)');
    }
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft underwater bokeh orbs
  for (let i = 0; i < 65; i++) {
    const px = ((i * 131.9) % 1) * size;
    const py = ((i * 251.3) % 1) * size;
    const rad = 11 + (i % 5) * 9;
    const g = ctx.createRadialGradient(px - rad * 0.2, py - rad * 0.2, 1, px, py, rad);
    g.addColorStop(0, 'rgba(128, 226, 238, 0.15)');
    g.addColorStop(0.7, 'rgba(44, 148, 174, 0.06)');
    g.addColorStop(1, 'rgba(6, 40, 68, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Suspended fine marine snow & micro-spores
  for (let i = 0; i < 640; i++) {
    const px = ((i * 73.13) % 1) * size;
    const py = ((i * 39.77) % 1) * size;
    const rad = 0.8 + (i % 4) * 0.65;
    ctx.fillStyle =
      i % 6 === 0
        ? 'rgba(218, 186, 108, 0.18)'
        : i % 4 === 0
          ? 'rgba(98, 232, 178, 0.16)'
          : 'rgba(148, 224, 240, 0.14)';
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function buildMantaRayRig(): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x223847, roughness: 0.34, metalness: 0.1 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xc2d4dc, roughness: 0.45 });

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), bodyMat);
  core.scale.set(1.2, 0.26, 1.6);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.86, 14, 10), bellyMat);
  belly.position.y = -0.06;
  belly.scale.set(1.1, 0.18, 1.45);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 2.8, 8), bodyMat);
  tail.rotation.x = Math.PI / 2;
  tail.position.z = 2.1;

  const wingGeo = new THREE.ConeGeometry(1.45, 3.2, 6);
  wingGeo.scale(0.14, 1.0, 0.85);
  const wingL = new THREE.Mesh(wingGeo, bodyMat);
  wingL.rotation.z = Math.PI / 2;
  wingL.position.set(-1.55, 0, 0.1);
  const wingR = new THREE.Mesh(wingGeo, bodyMat);
  wingR.rotation.z = -Math.PI / 2;
  wingR.position.set(1.55, 0, 0.1);

  group.add(core, belly, tail, wingL, wingR);
  return {
    group,
    update: (t: number) => {
      wingL.rotation.z = Math.PI / 2 + Math.sin(t * 2.4) * 0.24;
      wingR.rotation.z = -Math.PI / 2 - Math.sin(t * 2.4) * 0.24;
    },
  };
}

function buildSeaTurtleRig(): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x525e39, roughness: 0.58, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x677d4d, roughness: 0.65 });

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.78, 16, 12), shellMat);
  shell.scale.set(0.95, 0.44, 1.25);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), skinMat);
  head.position.set(0, 0.05, -1.05);
  head.scale.set(0.85, 0.8, 1.2);
  const flipGeo = new THREE.BoxGeometry(0.95, 0.08, 0.36);
  const flipL = new THREE.Mesh(flipGeo, skinMat);
  flipL.position.set(-0.78, -0.05, -0.35);
  flipL.rotation.y = 0.4;
  const flipR = new THREE.Mesh(flipGeo, skinMat);
  flipR.position.set(0.78, -0.05, -0.35);
  flipR.rotation.y = -0.4;

  group.add(shell, head, flipL, flipR);
  return {
    group,
    update: (t: number) => {
      flipL.rotation.z = Math.sin(t * 2.8) * 0.32;
      flipR.rotation.z = -Math.sin(t * 2.8) * 0.32;
    },
  };
}

function buildJaggedVentGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.95, 2.75, 5.8, 14, 5, true);
  geo.translate(0, 2.8, 0);
  return perturbGeometry(geo, 0.22, 2.4);
}

/**
 * Helper to generate stratified sampling points across the 3 continents & 4 outer atolls.
 */
function sampleContinentCoord(i: number): [number, number] {
  const bucket = i % 5;
  if (bucket < 2) {
    // Central Primeval Volcanic Continent (16, -22), r up to 122
    const ang = (i * 2.39996) % (Math.PI * 2);
    const rad = 10 + ((i * 14.3) % 114);
    return [16 + Math.cos(ang) * rad, -22 + Math.sin(ang) * rad];
  }
  if (bucket === 2) {
    // Western Emerald Jungle Continent (-245, 45), r up to 96
    const ang = (i * 1.97) % (Math.PI * 2);
    const rad = 6 + ((i * 13.1) % 90);
    return [CONTINENT_ANCHORS.westernJungle.x + Math.cos(ang) * rad, CONTINENT_ANCHORS.westernJungle.z + Math.sin(ang) * rad];
  }
  if (bucket === 3) {
    // Eastern Basalt Highland Continent (255, -35), r up to 92
    const ang = (i * 2.13) % (Math.PI * 2);
    const rad = 6 + ((i * 12.7) % 86);
    return [CONTINENT_ANCHORS.easternBasalt.x + Math.cos(ang) * rad, CONTINENT_ANCHORS.easternBasalt.z + Math.sin(ang) * rad];
  }
  // 4 Outer Atolls
  const atolls: Array<[number, number]> = [
    [168, 178],
    [-168, -172],
    [148, -198],
    [-14, 248],
  ];
  const [ax, az] = atolls[Math.floor(i / 5) % atolls.length];
  const ang = (i * 2.71) % (Math.PI * 2);
  const rad = 4 + ((i * 7.3) % 34);
  return [ax + Math.cos(ang) * rad, az + Math.sin(ang) * rad];
}

export function buildWorldEnvironment(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): WorldEnvironment {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 0. Atmospheric Sky & Ocean Zenith Dome (1250m radius spanning 560m continents cleanly)
  const skyGeo = new THREE.SphereGeometry(1250, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uSunDir: { value: new THREE.Vector3(0.45, 0.65, 0.48).normalize() } },
    ]),
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 abyss = vec3(0.01, 0.07, 0.11);
        vec3 horizon = vec3(0.28, 0.62, 0.74);
        vec3 zenith = vec3(0.34, 0.66, 0.85);
        vec3 col = mix(abyss, horizon, smoothstep(-0.28, 0.04, h));
        col = mix(col, zenith, smoothstep(0.04, 0.65, h));
        float sunGlow = pow(max(dot(normalize(vDir), uSunDir), 0.0), 24.0);
        float sunDisc = smoothstep(0.9965, 0.9993, dot(normalize(vDir), uSunDir));
        col += vec3(0.95, 0.86, 0.7) * (sunGlow * 0.45 + sunDisc * 1.1);
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  root.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // 1. Expanded 1400m Multi-Continent Terrain (Central Volcanic + Western Emerald Jungle + Eastern Basalt Highlands + 4 Atolls)
  const segs = isSoftwareGl ? 160 : 228;
  const size = WORLD_RADIUS * 2.5;
  const terrainGeo = new THREE.PlaneGeometry(size, size, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = groundHeightAt(x, z);
    posAttr.setY(i, h);

    const nearEastBasalt = Math.hypot(x - CONTINENT_ANCHORS.easternBasalt.x, z - CONTINENT_ANCHORS.easternBasalt.z) < 105;
    if (h < -20) {
      c.setHex(0x07121b);
    } else if (h < -5.5) {
      const t = (h + 20) / 14.5;
      c.setHex(0x0d2b38).lerp(new THREE.Color(0x637056), t);
    } else if (h < 2.8) {
      const t = (h + 5.5) / 8.3;
      c.setHex(nearEastBasalt ? 0x625a4c : 0x8a7856).lerp(new THREE.Color(nearEastBasalt ? 0x8c806a : 0xbaa57c), t);
    } else if (h < 22) {
      const t = (h - 2.8) / 19.2;
      c.setHex(nearEastBasalt ? 0x304a2b : 0x265922).lerp(new THREE.Color(nearEastBasalt ? 0x3b443e : 0x1a3d1c), t);
    } else {
      const t = Math.min(1, (h - 22) / 22);
      c.setHex(nearEastBasalt ? 0x34393c : 0x2d3c2b).lerp(new THREE.Color(0x464b4f), t);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  disposables.push(terrainGeo);

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: textures.seabedColor,
    normalMap: textures.seabedNormal,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: textures.seabedRoughness,
    roughness: 0.92,
    metalness: 0.03,
  });

  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    terrainMat.userData.shader = shader;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        float causticPattern(vec2 p, float t) {
          vec2 uv = p * 0.2;
          float c1 = sin(uv.x * 3.1 + t * 1.2 + sin(uv.y * 2.7 - t * 0.9));
          float c2 = cos(uv.y * 3.4 - t * 1.1 + cos(uv.x * 2.9 + t * 1.15));
          float web = 1.0 - abs(c1 + c2) * 0.5;
          return pow(clamp(web, 0.0, 1.0), 4.5);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float slope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);
        float cliffMask = smoothstep(0.18, 0.42, slope);
        float strata = sin(vWorldPos.y * 2.2 + vWorldPos.x * 0.3) * 0.07;
        vec3 basalt = vec3(0.20 + strata, 0.21 + strata, 0.23 + strata);
        diffuseColor.rgb = mix(diffuseColor.rgb, basalt, cliffMask * 0.86);

        float wetBand = 1.0 - smoothstep(-0.2, 1.15, abs(vWorldPos.y - 0.1));
        diffuseColor.rgb *= mix(1.0, 0.72, wetBand * 0.65);

        if (vWorldPos.y < 0.15) {
          float depthFade = smoothstep(-28.0, -0.8, vWorldPos.y);
          float caus = causticPattern(vWorldPos.xz, uTime) * 0.55 + causticPattern(vWorldPos.xz * 1.65 + 4.2, -uTime * 0.8) * 0.35;
          diffuseColor.rgb += vec3(0.085, 0.24, 0.27) * caus * depthFade;
        }`
      );
  };
  disposables.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // 2. Horizon-Spanning Ocean Surface (2800x2800)
  const waterGeo = new THREE.PlaneGeometry(2800, 2800, 104, 104);
  waterGeo.rotateX(-Math.PI / 2);
  disposables.push(waterGeo);

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b5b6b,
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.08,
    metalness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    waterMat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec3 vWaterPos;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float waveA = sin(transformed.x * 0.07 + uTime * 1.3) * 0.2;
        float waveB = cos(transformed.z * 0.09 - uTime * 1.0) * 0.15;
        float waveC = sin((transformed.x + transformed.z) * 0.15 + uTime * 1.8) * 0.08;
        transformed.y += waveA + waveB + waveC;
        vWaterPos = transformed;`
      );
  };
  disposables.push(waterMat);

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.renderOrder = 2;
  root.add(waterMesh);

  // 3. Soft Volumetric Underwater Sunbeams across Coral Canyon & Coastal Shelves
  const rayGroup = new THREE.Group();
  const rayGeo = new THREE.PlaneGeometry(22, 38, 1, 1);
  rayGeo.translate(0, -19, 0);
  disposables.push(rayGeo);

  const rayMat = new THREE.MeshBasicMaterial({
    map: textures.sunbeamMap,
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(rayMat);

  const rayAnchors = [
    [26, 0.2, 152],
    [-28, 0.2, 156],
    [138, 0.2, 92],
    [-144, 0.2, 54],
    [156, 0.2, -72],
    [-132, 0.2, -108],
    [16, 0.2, 204],
  ];
  for (const [rx, ry, rz] of rayAnchors) {
    const shaftA = new THREE.Mesh(rayGeo, rayMat);
    shaftA.position.set(rx, ry, rz);
    shaftA.rotation.set(-0.08, 0.3, 0.14);
    const shaftB = new THREE.Mesh(rayGeo, rayMat);
    shaftB.position.set(rx, ry, rz);
    shaftB.rotation.set(-0.08, 1.87, 0.14);
    rayGroup.add(shaftA, shaftB);
  }
  root.add(rayGroup);

  // 4. Sculpted Reef Boulders, Staghorn, Table, Brain Corals & Anemones across All Continental Shelves
  const boulderGeo = perturbGeometry(new THREE.SphereGeometry(1.5, 24, 16), 0.22, 1.85);
  const stagGeo = buildStaghornCoralGeometry();
  const tableGeo = buildTableCoralGeometry();
  const brainGeo = perturbGeometry(new THREE.SphereGeometry(0.95, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), 0.11, 7.5);
  const anemoneGeo = buildAnemoneClusterGeometry();
  disposables.push(boulderGeo, stagGeo, tableGeo, brainGeo, anemoneGeo);

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    normalMap: textures.coralNormal,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.9,
    metalness: 0.04,
  });
  const coralMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    normalMap: textures.coralNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.65,
    metalness: 0.03,
  });
  disposables.push(rockMat, coralMat);

  const boulderMesh = new THREE.InstancedMesh(boulderGeo, rockMat, 180);
  const stagMesh = new THREE.InstancedMesh(stagGeo, coralMat, 160);
  const tableMesh = new THREE.InstancedMesh(tableGeo, coralMat, 120);
  const brainMesh = new THREE.InstancedMesh(brainGeo, coralMat, 100);
  const anemoneMesh = new THREE.InstancedMesh(anemoneGeo, coralMat, 110);

  const dummy = new THREE.Object3D();
  const coralPalette = [0xb55941, 0xc28f40, 0xa84e6b, 0x347a6a, 0x945b38];
  const rockPalette = [0x424e4c, 0x525950, 0x354043, 0x5c594b];
  const anemonePalette = [0xd47d50, 0xc45a73, 0xd4aa50, 0xb5688c];

  let placedBoulders = 0;
  let placedStag = 0;
  let placedTable = 0;
  let placedBrain = 0;
  let placedAnemone = 0;

  for (
    let i = 0;
    i < 2400 &&
    (placedBoulders < 180 || placedStag < 160 || placedTable < 120 || placedBrain < 100 || placedAnemone < 110);
    i++
  ) {
    const ang = (i * 2.39996) % (Math.PI * 2);
    const rad = 110 + ((i * 41.3) % 315);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const h = groundHeightAt(x, z);
    if (h < -22 || h > -1.3) continue;
    if (Math.hypot(x - 26, z - 152) < 16) continue;

    const bucket = i % 5;
    if (bucket === 0 && placedBoulders < 180) {
      dummy.position.set(x, h - 0.35, z);
      dummy.rotation.set((i % 4) * 0.25, ang, ((i + 1) % 4) * 0.2);
      const s = 1.0 + ((i * 7) % 10) * 0.24;
      dummy.scale.set(s * 1.35, s * 0.82, s * 1.12);
      dummy.updateMatrix();
      boulderMesh.setMatrixAt(placedBoulders, dummy.matrix);
      boulderMesh.setColorAt(placedBoulders, new THREE.Color(rockPalette[placedBoulders % rockPalette.length]));
      placedBoulders++;
    } else if (bucket === 1 && placedStag < 160) {
      dummy.position.set(x, h - 0.1, z);
      dummy.rotation.set((i % 3) * 0.08, ang, 0);
      const s = 0.95 + ((i * 7) % 10) * 0.18;
      dummy.scale.set(s, s * 1.2, s);
      dummy.updateMatrix();
      stagMesh.setMatrixAt(placedStag, dummy.matrix);
      stagMesh.setColorAt(placedStag, new THREE.Color(coralPalette[placedStag % coralPalette.length]));
      placedStag++;
    } else if (bucket === 2 && placedTable < 120) {
      dummy.position.set(x, h - 0.1, z);
      dummy.rotation.set(0.05, ang, -0.05);
      const s = 0.9 + ((i * 5) % 8) * 0.18;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      tableMesh.setMatrixAt(placedTable, dummy.matrix);
      tableMesh.setColorAt(placedTable, new THREE.Color(coralPalette[(placedTable + 2) % coralPalette.length]));
      placedTable++;
    } else if (bucket === 3 && placedBrain < 100) {
      dummy.position.set(x, h - 0.15, z);
      dummy.rotation.set(0.06, ang, 0);
      const s = 0.85 + ((i * 3) % 7) * 0.18;
      dummy.scale.set(s * 1.1, s * 0.9, s);
      dummy.updateMatrix();
      brainMesh.setMatrixAt(placedBrain, dummy.matrix);
      brainMesh.setColorAt(placedBrain, new THREE.Color(coralPalette[(placedBrain + 3) % coralPalette.length]));
      placedBrain++;
    } else if (placedAnemone < 110) {
      dummy.position.set(x, h - 0.05, z);
      dummy.rotation.set(0, ang, 0);
      const s = 0.9 + ((i * 5) % 6) * 0.16;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      anemoneMesh.setMatrixAt(placedAnemone, dummy.matrix);
      anemoneMesh.setColorAt(placedAnemone, new THREE.Color(anemonePalette[placedAnemone % anemonePalette.length]));
      placedAnemone++;
    }
  }
  boulderMesh.count = placedBoulders;
  stagMesh.count = placedStag;
  tableMesh.count = placedTable;
  brainMesh.count = placedBrain;
  anemoneMesh.count = placedAnemone;
  for (const m of [boulderMesh, stagMesh, tableMesh, brainMesh, anemoneMesh]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }
  root.add(boulderMesh, stagMesh, tableMesh, brainMesh, anemoneMesh);

  // 5. Subsurface-Sheen Swaying Kelp Forest (210 clusters)
  const kelpCount = 210;
  const kelpGeo = buildKelpClusterGeometry();
  disposables.push(kelpGeo);
  const kelpMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0.02,
    sheen: 0.55,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color(0x52cf8c),
    side: THREE.DoubleSide,
  });
  kelpMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    kelpMat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hMask = clamp(transformed.y / 5.4, 0.0, 1.0);
        transformed.x += sin(uTime * 1.4 + transformed.y * 0.85) * hMask * 0.32;
        transformed.z += cos(uTime * 1.1 + transformed.y * 0.7) * hMask * 0.24;`
      );
  };
  disposables.push(kelpMat);

  const kelpMesh = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpCount);
  let placedKelp = 0;
  for (let i = 0; i < 1200 && placedKelp < kelpCount; i++) {
    const ang = (i * 1.618) % (Math.PI * 2);
    const rad = 115 + ((i * 33.7) % 290);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const h = groundHeightAt(x, z);
    if (h < -22 || h > -3.2) continue;
    if (Math.hypot(x - 26, z - 152) < 16) continue;

    dummy.position.set(x, h - 0.15, z);
    dummy.rotation.set(0.06, ang, 0.04);
    const s = 0.85 + ((i * 3) % 7) * 0.18;
    dummy.scale.set(s, s * 1.15, s);
    dummy.updateMatrix();
    kelpMesh.setMatrixAt(placedKelp, dummy.matrix);
    kelpMesh.setColorAt(placedKelp, new THREE.Color(i % 2 === 0 ? 0x184c37 : 0x246646));
    placedKelp++;
  }
  kelpMesh.count = placedKelp;
  kelpMesh.instanceMatrix.needsUpdate = true;
  if (kelpMesh.instanceColor) kelpMesh.instanceColor.needsUpdate = true;
  kelpMesh.computeBoundingSphere();
  root.add(kelpMesh);

  // 6. Schooling Reef Fish (120) + Giant Manta Rays + Sea Turtles
  const fishCount = 120;
  const fishTorso = new THREE.ConeGeometry(0.11, 0.36, 7);
  fishTorso.rotateX(Math.PI / 2);
  fishTorso.scale(0.65, 1.05, 1.0);
  const fishTail = new THREE.ConeGeometry(0.1, 0.18, 4);
  fishTail.rotateX(-Math.PI / 2);
  fishTail.scale(0.28, 1.15, 1.0);
  fishTail.translate(0, 0, -0.22);
  const fishBody = mergeGeometries([fishTorso, fishTail]);
  fishTorso.dispose();
  fishTail.dispose();
  disposables.push(fishBody);
  const fishMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.22 });
  disposables.push(fishMat);
  const fishSchool = new THREE.InstancedMesh(fishBody, fishMat, fishCount);
  fishSchool.frustumCulled = false;
  const fishColors = [0xd98032, 0x43b5cc, 0xd9bf52, 0xc95a40];
  for (let i = 0; i < fishCount; i++) {
    fishSchool.setColorAt(i, new THREE.Color(fishColors[i % fishColors.length]));
  }
  if (fishSchool.instanceColor) fishSchool.instanceColor.needsUpdate = true;
  root.add(fishSchool);

  const mantas = [buildMantaRayRig(), buildMantaRayRig(), buildMantaRayRig(), buildMantaRayRig()];
  mantas.forEach((m) => root.add(m.group));
  const turtles = [buildSeaTurtleRig(), buildSeaTurtleRig(), buildSeaTurtleRig(), buildSeaTurtleRig(), buildSeaTurtleRig()];
  turtles.forEach((t) => root.add(t.group));

  // 7. Rich Multi-Continent Terrestrial Flora (Palms, Canopy Trees, Ferns, Boulders across ALL 3 Continents & 4 Atolls)
  const { trunkGeo: palmTrunkGeo, frondGeo: palmFrondGeo } = buildPalmGeometries();
  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x6b4e34,
    bumpMap: textures.barkBump,
    bumpScale: 0.22,
    roughness: 0.9,
  });
  const palmFrondMat = new THREE.MeshStandardMaterial({
    color: 0x35732c,
    roughness: 0.58,
    side: THREE.DoubleSide,
  });
  disposables.push(palmTrunkGeo, palmFrondGeo, palmTrunkMat, palmFrondMat);

  const palmCount = 190;
  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmCount);
  const palmFronds = new THREE.InstancedMesh(palmFrondGeo, palmFrondMat, palmCount);
  let placedPalms = 0;

  for (let i = 0; i < 2200 && placedPalms < palmCount; i++) {
    const [x, z] = sampleContinentCoord(i);
    const h = groundHeightAt(x, z);
    if (h < 1.1 || h > 9.5) continue;

    dummy.position.set(x, h - 0.15, z);
    dummy.rotation.set(0, (i * 1.43) % (Math.PI * 2), 0);
    const s = 0.85 + ((i * 3) % 6) * 0.09;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(placedPalms, dummy.matrix);
    palmFronds.setMatrixAt(placedPalms, dummy.matrix);
    placedPalms++;
  }
  palmTrunks.count = placedPalms;
  palmFronds.count = placedPalms;
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmFronds.instanceMatrix.needsUpdate = true;
  palmTrunks.computeBoundingSphere();
  palmFronds.computeBoundingSphere();
  palmTrunks.castShadow = true;
  palmFronds.castShadow = true;
  root.add(palmTrunks, palmFronds);

  const treeCount = 260;
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 6.4, 8);
  trunkGeo.translate(0, 3.2, 0);
  const crownGeo = perturbGeometry(new THREE.SphereGeometry(2.5, 20, 14), 0.22, 1.7);
  crownGeo.scale(1.25, 0.65, 1.25);
  crownGeo.translate(0, 6.6, 0);
  disposables.push(trunkGeo, crownGeo);

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x63462f,
    bumpMap: textures.barkBump,
    bumpScale: 0.18,
    roughness: 0.92,
  });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  disposables.push(trunkMat, crownMat);

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  let placedTrees = 0;

  for (let i = 0; i < 2400 && placedTrees < treeCount; i++) {
    const [x, z] = sampleContinentCoord(i + 7);
    const h = groundHeightAt(x, z);
    if (h < 5.0 || h > 34) continue;

    dummy.position.set(x, h - 0.2, z);
    dummy.rotation.set(((i % 3) - 1) * 0.08, (i * 1.9) % (Math.PI * 2), (((i + 1) % 3) - 1) * 0.08);
    const s = 0.85 + ((i * 5) % 8) * 0.1;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(placedTrees, dummy.matrix);
    crowns.setMatrixAt(placedTrees, dummy.matrix);
    const inEast = Math.hypot(x - CONTINENT_ANCHORS.easternBasalt.x, z - CONTINENT_ANCHORS.easternBasalt.z) < 98;
    crowns.setColorAt(placedTrees, new THREE.Color(inEast ? 0x425c31 : i % 2 === 0 ? 0x2b662c : 0x3e7d36));
    placedTrees++;
  }
  trunks.count = placedTrees;
  crowns.count = placedTrees;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  trunks.castShadow = true;
  crowns.castShadow = true;
  root.add(trunks, crowns);

  const fernGeo = buildTropicalFernGeometry();
  const fernMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, side: THREE.DoubleSide });
  disposables.push(fernGeo, fernMat);
  const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, 140);
  const landRockMesh = new THREE.InstancedMesh(boulderGeo, rockMat, 120);

  let placedFerns = 0;
  let placedLandRocks = 0;
  for (let i = 0; i < 2200 && (placedFerns < 140 || placedLandRocks < 120); i++) {
    const [x, z] = sampleContinentCoord(i + 19);
    const h = groundHeightAt(x, z);
    if (h < 1.2 || h > 46) continue;

    if (i % 2 === 0 && placedFerns < 140 && h < 28) {
      dummy.position.set(x, h - 0.05, z);
      dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
      const s = 0.8 + (i % 5) * 0.16;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      fernMesh.setMatrixAt(placedFerns, dummy.matrix);
      fernMesh.setColorAt(placedFerns, new THREE.Color(i % 4 === 0 ? 0x3b7d38 : 0x2c6332));
      placedFerns++;
    } else if (placedLandRocks < 120) {
      dummy.position.set(x, h - 0.35, z);
      dummy.rotation.set((i % 3) * 0.25, (i * 1.7) % (Math.PI * 2), 0);
      const s = 0.95 + (i % 6) * 0.24;
      dummy.scale.set(s * 1.3, s * 0.78, s * 1.1);
      dummy.updateMatrix();
      landRockMesh.setMatrixAt(placedLandRocks, dummy.matrix);
      landRockMesh.setColorAt(placedLandRocks, new THREE.Color(i % 2 === 0 ? 0x525754 : 0x454a42));
      placedLandRocks++;
    }
  }
  fernMesh.count = placedFerns;
  landRockMesh.count = placedLandRocks;
  fernMesh.instanceMatrix.needsUpdate = true;
  if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
  landRockMesh.instanceMatrix.needsUpdate = true;
  if (landRockMesh.instanceColor) landRockMesh.instanceColor.needsUpdate = true;
  fernMesh.computeBoundingSphere();
  landRockMesh.computeBoundingSphere();
  root.add(fernMesh, landRockMesh);

  // 8. High-Altitude Cloud Wisps Encircling Continental Peaks
  const cloudGroup = new THREE.Group();
  const cloudGeo = new THREE.SphereGeometry(8.5, 12, 8);
  cloudGeo.scale(2.5, 0.34, 1.35);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf2,
    roughness: 0.96,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  disposables.push(cloudGeo, cloudMat);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const anchor =
      i < 10
        ? CONTINENT_ANCHORS.centralVolcanic
        : i < 14
          ? CONTINENT_ANCHORS.westernJungle
          : CONTINENT_ANCHORS.easternBasalt;
    const puff = new THREE.Mesh(cloudGeo, cloudMat);
    puff.position.set(anchor.x + Math.cos(a) * 52, 42 + (i % 3) * 5.5, anchor.z + Math.sin(a) * 52);
    puff.rotation.y = a + 0.6;
    cloudGroup.add(puff);
  }
  root.add(cloudGroup);

  // 9. Jagged Basalt Hydrothermal Vents (14 deep rift chimneys)
  const ventGeo = buildJaggedVentGeometry();
  const ventMat = new THREE.MeshStandardMaterial({
    color: 0x1b2024,
    normalMap: textures.coralNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.94,
    side: THREE.DoubleSide,
  });
  const ventGlowGeo = new THREE.SphereGeometry(0.55, 10, 8);
  const ventGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd96820,
    emissive: 0x992f08,
    emissiveIntensity: 0.82,
    roughness: 0.35,
  });
  disposables.push(ventGeo, ventMat, ventGlowGeo, ventGlowMat);

  const ventCoords = [
    [52, 188],
    [-58, 196],
    [184, -144],
    [-168, -110],
    [134, 248],
    [-188, 196],
    [248, 118],
    [-32, -320],
    [310, -210],
    [-345, -140],
    [95, -360],
    [-215, -280],
    [45, -395],
    [-110, 345],
  ];
  for (const [vx, vz] of ventCoords) {
    const vh = groundHeightAt(vx, vz);
    const chimney = new THREE.Mesh(ventGeo, ventMat);
    chimney.position.set(vx, vh - 0.5, vz);
    const ember = new THREE.Mesh(ventGlowGeo, ventGlowMat);
    ember.position.set(vx, vh + 4.1, vz);
    root.add(chimney, ember);
  }

  // =========================================================================
  // 10. PRIMORDIAL OCEAN MICROCOSM ('Primordial Soup') AT y = PETRI_Y = 210
  //     Dark-blue / teal / turquoise depths + 3-layer Parallax & Focus Pull
  // =========================================================================
  const petriGroup = new THREE.Group();
  petriGroup.position.set(0, PETRI_Y, 0);

  const fluidTex = createPrimordialFluidTexture();
  const fluidPlaneGeo = new THREE.CircleGeometry(PETRI_RADIUS * 2.8, 64);
  fluidPlaneGeo.rotateX(-Math.PI / 2);
  const fluidPlaneMat = new THREE.MeshBasicMaterial({
    map: fluidTex,
    color: 0x9be2ed,
    fog: false,
  });
  const fluidBackdrop = new THREE.Mesh(fluidPlaneGeo, fluidPlaneMat);
  fluidBackdrop.position.y = -21;

  // Parallax Layer 1 (Deepest, 0.22x camera scroll speed -> high lag 0.78):
  // Out-of-focus colossal microorganisms & giant silhouettes that scale down and sharpen as player grows!
  const bgDeepGroup = new THREE.Group();
  const bgDeepDrifters: Array<{
    grp: THREE.Group;
    baseX: number;
    baseZ: number;
    baseY: number;
    speed: number;
    phase: number;
    baseScale: number;
  }> = [];

  const shadowBodyGeo = new THREE.SphereGeometry(5.5, 16, 12);
  const shadowSpikeGeo = new THREE.ConeGeometry(1.3, 6.2, 6);
  const deepTitanMat = new THREE.MeshBasicMaterial({
    color: 0x1e2c52,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const deepTealMat = new THREE.MeshBasicMaterial({
    color: 0x0b5266,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const deepAlgaMat = new THREE.MeshBasicMaterial({
    color: 0x1a8f5e,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  for (let i = 0; i < 18; i++) {
    const grp = new THREE.Group();
    const ang = (i / 18) * Math.PI * 2 + 0.25;
    const rad = 16 + (i % 5) * 20;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = -14.5 - (i % 4) * 1.4;
    grp.position.set(bx, by, bz);

    if (i % 3 === 0) {
      // Colossal spiked amoeba silhouette
      const body = new THREE.Mesh(shadowBodyGeo, deepTitanMat);
      body.scale.set(1.35, 0.28, 1.0);
      grp.add(body);
      for (let s = 0; s < 8; s++) {
        const sa = (s / 8) * Math.PI * 2;
        const spike = new THREE.Mesh(shadowSpikeGeo, deepTitanMat);
        spike.position.set(Math.cos(sa) * 6.5, 0, Math.sin(sa) * 5.2);
        spike.rotation.z = Math.PI / 2;
        spike.rotation.y = -sa;
        grp.add(spike);
      }
    } else if (i % 3 === 1) {
      // Giant blurred kelp/algal star silhouette
      const core = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 8), deepAlgaMat);
      core.scale.set(1, 0.25, 1);
      grp.add(core);
      for (let r = 0; r < 7; r++) {
        const ra = (r / 7) * Math.PI * 2;
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 4.8, 4, 6), deepAlgaMat);
        arm.position.set(Math.cos(ra) * 4.5, 0, Math.sin(ra) * 4.5);
        arm.rotation.z = Math.PI / 2;
        arm.rotation.y = -ra;
        grp.add(arm);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), deepAlgaMat);
        bulb.position.set(Math.cos(ra) * 7.2, 0, Math.sin(ra) * 7.2);
        bulb.scale.set(1, 0.28, 1);
        grp.add(bulb);
      }
    } else {
      // Huge deep-blue tailed leviathan microbe silhouette
      const body = new THREE.Mesh(shadowBodyGeo, deepTealMat);
      body.scale.set(1.65, 0.28, 0.85);
      grp.add(body);
      const tail = new THREE.Mesh(shadowSpikeGeo, deepTealMat);
      tail.position.set(0, 0, 7.6);
      tail.rotation.x = Math.PI / 2;
      grp.add(tail);
    }

    bgDeepGroup.add(grp);
    bgDeepDrifters.push({
      grp,
      baseX: bx,
      baseZ: bz,
      baseY: by,
      speed: 0.06 + (i % 3) * 0.035,
      phase: i * 1.35,
      baseScale: 1.35 + (i % 3) * 0.25,
    });
  }

  // Parallax Layer 2 (Midground, 0.52x camera scroll speed -> lag 0.48):
  // Out-of-focus giant curled algae, blurred radiolarian glass domes, and soft cyan bokeh mist
  const bgMidGroup = new THREE.Group();
  const mistCanvas = document.createElement('canvas');
  mistCanvas.width = 128;
  mistCanvas.height = 128;
  const mCtx = mistCanvas.getContext('2d')!;
  const mGrad = mCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  mGrad.addColorStop(0, 'rgba(66, 206, 224, 0.2)');
  mGrad.addColorStop(0.5, 'rgba(26, 134, 162, 0.08)');
  mGrad.addColorStop(1, 'rgba(5, 36, 60, 0)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 128, 128);
  const mistTex = new THREE.CanvasTexture(mistCanvas);
  const mistGeo = new THREE.PlaneGeometry(18, 18);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, 34);
  for (let i = 0; i < 34; i++) {
    const a = (i * 2.13) % (Math.PI * 2);
    const r = 8 + ((i * 19.7) % (PETRI_RADIUS + 26));
    dummy.position.set(Math.cos(a) * r, -7.8 - (i % 4) * 1.1, Math.sin(a) * r);
    dummy.rotation.set(0, a, 0);
    const s = 0.85 + (i % 4) * 0.55;
    dummy.scale.set(s * 1.4, 1, s);
    dummy.updateMatrix();
    mistMesh.setMatrixAt(i, dummy.matrix);
  }
  mistMesh.instanceMatrix.needsUpdate = true;
  mistMesh.computeBoundingSphere();
  bgMidGroup.add(mistMesh);

  const fernGroup = new THREE.Group();
  const fernLeafMat = new THREE.MeshStandardMaterial({
    color: 0x3ec470,
    roughness: 0.42,
    emissive: 0x104728,
    emissiveIntensity: 0.22,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const fernLeafGeo = new THREE.SphereGeometry(0.42, 10, 8);
  for (let c = 0; c < 18; c++) {
    const ang = (c / 18) * Math.PI * 2 + 0.5;
    const rad = 12 + (c % 5) * 18;
    const fg = new THREE.Group();
    fg.position.set(Math.cos(ang) * rad, -5.8 - (c % 3) * 1.2, Math.sin(ang) * rad);
    for (let arm = 0; arm < 5; arm++) {
      const aa = (arm / 5) * Math.PI * 2;
      for (let seg = 1; seg <= 6; seg++) {
        const spiralA = aa + seg * 0.24;
        const sr = seg * 0.58;
        const leaf = new THREE.Mesh(fernLeafGeo, fernLeafMat);
        leaf.position.set(Math.cos(spiralA) * sr, 0, Math.sin(spiralA) * sr);
        const ls = 1.25 - seg * 0.13;
        leaf.scale.set(ls * 1.1, 0.3, ls * 0.75);
        leaf.rotation.y = -spiralA;
        fg.add(leaf);
      }
    }
    fernGroup.add(fg);
  }
  bgMidGroup.add(fernGroup);

  const radGeo = new THREE.TorusGeometry(1.25, 0.1, 10, 28);
  radGeo.rotateX(Math.PI / 2);
  const radMat = new THREE.MeshPhysicalMaterial({
    color: 0x7bd3eb,
    roughness: 0.2,
    clearcoat: 0.8,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const radMesh = new THREE.InstancedMesh(radGeo, radMat, 52);
  for (let i = 0; i < 26; i++) {
    const a = (i * 1.87) % (Math.PI * 2);
    const r = 8 + ((i * 16.3) % (PETRI_RADIUS - 4));
    const px = Math.cos(a) * r;
    const py = -4.2 - (i % 3) * 1.1;
    const pz = Math.sin(a) * r;
    const s = 0.85 + (i % 4) * 0.38;
    dummy.position.set(px, py, pz);
    dummy.rotation.set(0.15 * Math.sin(i), i * 0.7, 0.12);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    radMesh.setMatrixAt(i * 2, dummy.matrix);
    dummy.scale.setScalar(s * 0.62);
    dummy.updateMatrix();
    radMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
  }
  radMesh.instanceMatrix.needsUpdate = true;
  radMesh.computeBoundingSphere();
  bgMidGroup.add(radMesh);

  // Parallax Layer 3 (Near subsurface, 0.80x camera scroll speed -> lag 0.20):
  // Rising shimmering bubbles & floating micro-spores
  const bgNearGroup = new THREE.Group();
  const bubbleClusterGeo = new THREE.SphereGeometry(0.42, 12, 10);
  const bubbleClusterMat = new THREE.MeshPhysicalMaterial({
    color: 0x86e0f0,
    roughness: 0.14,
    metalness: 0.04,
    clearcoat: 0.92,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const bubbleCount = 192;
  const bubbleInst = new THREE.InstancedMesh(bubbleClusterGeo, bubbleClusterMat, bubbleCount);
  const bubbleData: Array<{ x: number; y: number; z: number; s: number; phase: number }> = [];
  for (let i = 0; i < bubbleCount; i++) {
    const cluster = Math.floor(i / 4);
    const sub = i % 4;
    const ca = (cluster * 2.39996) % (Math.PI * 2);
    const cr = 5 + ((cluster * 14.7) % (PETRI_RADIUS - 2));
    const sx = Math.cos(ca) * cr + Math.cos(sub * 1.6 + cluster) * (sub === 0 ? 0 : 0.76);
    const sz = Math.sin(ca) * cr + Math.sin(sub * 1.6 + cluster) * (sub === 0 ? 0 : 0.76);
    const sy = -2.4 - (cluster % 4) * 0.55;
    const s = sub === 0 ? 1.25 : 0.65 + (sub % 3) * 0.25;
    bubbleData.push({ x: sx, y: sy, z: sz, s, phase: cluster * 0.9 + sub });
    dummy.position.set(sx, sy, sz);
    dummy.rotation.set(0, ca, 0);
    dummy.scale.set(s, s * 0.45, s);
    dummy.updateMatrix();
    bubbleInst.setMatrixAt(i, dummy.matrix);
  }
  bubbleInst.instanceMatrix.needsUpdate = true;
  bubbleInst.computeBoundingSphere();
  bgNearGroup.add(bubbleInst);

  // Foreground micro-shells on the fluid plane
  const shellGeo = new THREE.ConeGeometry(0.32, 0.72, 10);
  shellGeo.rotateX(Math.PI / 2);
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x9aa8b8,
    roughness: 0.35,
    metalness: 0.14,
  });
  const shellInst = new THREE.InstancedMesh(shellGeo, shellMat, 48);
  for (let i = 0; i < 48; i++) {
    const a = (i * 2.71) % (Math.PI * 2);
    const r = 6 + ((i * 13.9) % (PETRI_RADIUS - 5));
    dummy.position.set(Math.cos(a) * r, -0.35, Math.sin(a) * r);
    dummy.rotation.set(0, a * 1.4, 0);
    const s = 0.75 + (i % 4) * 0.26;
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    shellInst.setMatrixAt(i, dummy.matrix);
  }
  shellInst.instanceMatrix.needsUpdate = true;
  shellInst.computeBoundingSphere();

  petriGroup.add(fluidBackdrop, bgDeepGroup, bgMidGroup, bgNearGroup, shellInst);
  root.add(petriGroup);

  disposables.push(
    fluidTex,
    fluidPlaneGeo,
    fluidPlaneMat,
    shadowBodyGeo,
    shadowSpikeGeo,
    deepTitanMat,
    deepTealMat,
    deepAlgaMat,
    mistTex,
    mistGeo,
    mistMat,
    bubbleClusterGeo,
    bubbleClusterMat,
    fernLeafMat,
    fernLeafGeo,
    radGeo,
    radMat,
    shellGeo,
    shellMat
  );

  return {
    root,
    waterMesh,
    rayGroup,
    kelpMesh,
    petriGroup,
    updateMicrocosmParallax: (elapsed: number, camX: number, camZ: number, focusProgress: number) => {
      const f = THREE.MathUtils.clamp(focusProgress, 0, 1);

      // Multi-layer parallax lag: deeper layers scroll noticeably slower than foreground
      bgDeepGroup.position.x = camX * 0.78;
      bgDeepGroup.position.z = camZ * 0.78;
      bgMidGroup.position.x = camX * 0.48;
      bgMidGroup.position.z = camZ * 0.48;
      bgNearGroup.position.x = camX * 0.2;
      bgNearGroup.position.z = camZ * 0.2;

      // Dynamic Scale & Focus Pull: as the player grows, giant blurred Titans scale down toward peer size and sharpen!
      const titanScaleRatio = THREE.MathUtils.lerp(1.45, 0.56, f);
      const liftY = THREE.MathUtils.lerp(0, 8.2, f);
      deepTitanMat.opacity = THREE.MathUtils.lerp(0.24, 0.58, f);
      deepTealMat.opacity = THREE.MathUtils.lerp(0.26, 0.54, f);
      deepAlgaMat.opacity = THREE.MathUtils.lerp(0.2, 0.48, f);
      fernLeafMat.opacity = THREE.MathUtils.lerp(0.45, 0.78, f);

      for (const bd of bgDeepDrifters) {
        bd.grp.position.x = bd.baseX + Math.sin(elapsed * bd.speed + bd.phase) * 5.2;
        bd.grp.position.z = bd.baseZ + Math.cos(elapsed * bd.speed * 0.85 + bd.phase) * 5.2;
        bd.grp.position.y = bd.baseY + liftY + Math.sin(elapsed * 0.5 + bd.phase) * 0.55;
        bd.grp.rotation.y = elapsed * bd.speed * 0.35 + bd.phase;
        bd.grp.scale.setScalar(bd.baseScale * titanScaleRatio);
      }

      // Rising buoyant bubbles in near layer
      for (let i = 0; i < bubbleCount; i++) {
        const b = bubbleData[i];
        const cycle = ((elapsed * 0.22 + b.phase) % 1);
        const by = b.y + cycle * 2.2;
        const bx = b.x + Math.sin(elapsed * 0.9 + b.phase) * 0.24;
        const bz = b.z + Math.cos(elapsed * 0.8 + b.phase) * 0.24;
        const pulse = b.s * (0.85 + Math.sin(cycle * Math.PI) * 0.3);
        dummy.position.set(bx, by, bz);
        dummy.rotation.set(0, b.phase, 0);
        dummy.scale.set(pulse, pulse * 0.55, pulse);
        dummy.updateMatrix();
        bubbleInst.setMatrixAt(i, dummy.matrix);
      }
      bubbleInst.instanceMatrix.needsUpdate = true;
    },
    update: (elapsed: number) => {
      textures.waterNormal.offset.x = elapsed * 0.018;
      textures.waterNormal.offset.y = elapsed * 0.011;
      fluidTex.offset.x = elapsed * 0.008;
      fluidTex.offset.y = Math.sin(elapsed * 0.08) * 0.025;
      fernGroup.rotation.y = Math.sin(elapsed * 0.05) * 0.04;
      if (terrainMat.userData.shader) terrainMat.userData.shader.uniforms.uTime.value = elapsed;
      if (waterMat.userData.shader) waterMat.userData.shader.uniforms.uTime.value = elapsed;
      if (kelpMat.userData.shader) kelpMat.userData.shader.uniforms.uTime.value = elapsed;
      rayGroup.rotation.y = Math.sin(elapsed * 0.12) * 0.03;
      cloudGroup.rotation.y = elapsed * 0.012;

      for (let i = 0; i < fishCount; i++) {
        const schoolIdx = i % 6;
        const cx =
          schoolIdx === 0
            ? 28
            : schoolIdx === 1
              ? -34
              : schoolIdx === 2
                ? 144
                : schoolIdx === 3
                  ? -152
                  : schoolIdx === 4
                    ? 18
                    : 178;
        const cz =
          schoolIdx === 0
            ? 148
            : schoolIdx === 1
              ? 152
              : schoolIdx === 2
                ? 88
                : schoolIdx === 3
                  ? 72
                  : schoolIdx === 4
                    ? 196
                    : -98;
        const r = 7.5 + (i % 7) * 1.4;
        const ang = elapsed * (0.42 + (i % 4) * 0.07) + i * 0.52;
        const fx = cx + Math.cos(ang) * r;
        const fz = cz + Math.sin(ang) * r;
        const fy = Math.min(-1.4, groundHeightAt(fx, fz) + 2.6 + Math.sin(elapsed * 2 + i) * 0.5);
        dummy.position.set(fx, fy, fz);
        dummy.rotation.set(0, -ang, 0);
        dummy.scale.setScalar(0.9 + (i % 3) * 0.18);
        dummy.updateMatrix();
        fishSchool.setMatrixAt(i, dummy.matrix);
      }
      fishSchool.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < mantas.length; i++) {
        const ang = elapsed * 0.14 + i * (Math.PI * 0.5);
        const rx = Math.cos(ang) * (175 + i * 24);
        const rz = Math.sin(ang) * (165 + i * 22);
        mantas[i].group.position.set(rx, -3.5 + Math.sin(elapsed * 0.7 + i) * 0.8, rz);
        mantas[i].group.rotation.y = -ang;
        mantas[i].update(elapsed + i * 1.3);
      }

      for (let i = 0; i < turtles.length; i++) {
        const ang = -elapsed * 0.12 + i * 1.25;
        const rx = 12 + Math.cos(ang) * (152 + i * 20);
        const rz = 48 + Math.sin(ang) * (145 + i * 18);
        const gy = groundHeightAt(rx, rz);
        turtles[i].group.position.set(rx, Math.min(-1.8, gy + 2.8), rz);
        turtles[i].group.rotation.y = ang + Math.PI;
        turtles[i].update(elapsed + i);
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
