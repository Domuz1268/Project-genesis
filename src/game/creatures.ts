import * as THREE from 'three';
import type { CellPartId, OrganismFormId } from './types';
import type { ProceduralTextureSet } from './textures';
import { ORGANISM_DEFINITIONS } from './evolution/definitions';

export interface AnimatedCreatureRig {
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  animate: (
    t: number,
    speed: number,
    isDashing: boolean,
    isGliding?: boolean,
    isRooted?: boolean,
    turnRate?: number
  ) => void;
  setHitFlash: (active: boolean) => void;
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
  hitMeshes?: THREE.Mesh[]
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  hitMeshes?.push(mesh);
  return mesh;
}

function buildOrganicHull(profile: Array<[number, number]>, radialSegs = 20): THREE.BufferGeometry {
  const pts = profile.map(([z, r]) => new THREE.Vector2(Math.max(0.002, r), z));
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildSweptFinGeometry(
  span: number,
  rootChord: number,
  tipChord: number,
  sweepBack: number,
  thickness = 0.04
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, rootChord * 0.5);
  shape.quadraticCurveTo(span * 0.45, rootChord * 0.42, span, tipChord * 0.4 - sweepBack);
  shape.quadraticCurveTo(span * 1.04, -tipChord * 0.35 - sweepBack, span * 0.85, -tipChord * 0.55 - sweepBack);
  shape.quadraticCurveTo(span * 0.35, -rootChord * 0.48, 0, -rootChord * 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.45,
    bevelSize: thickness * 0.4,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function addDetailedEyes(
  parent: THREE.Object3D,
  xOff: number,
  yOff: number,
  zOff: number,
  radius: number,
  irisColor = 0xd9a74a
): THREE.Group[] {
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.18, metalness: 0.05 });
  const irisMat = new THREE.MeshStandardMaterial({ color: irisColor, roughness: 0.15, metalness: 0.12 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x090c10, roughness: 0.08, metalness: 0.2 });

  const sockets: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const sock = new THREE.Group();
    sock.position.set(side * xOff, yOff, zOff);
    parent.add(sock);
    addPart(sock, new THREE.SphereGeometry(radius, 12, 10), scleraMat, [0, 0, 0]);
    addPart(sock, new THREE.SphereGeometry(radius * 0.72, 10, 8), irisMat, [side * radius * 0.24, 0, -radius * 0.34]);
    addPart(sock, new THREE.SphereGeometry(radius * 0.44, 10, 8), pupilMat, [side * radius * 0.34, 0, -radius * 0.52]);
    sockets.push(sock);
  }
  return sockets;
}

interface FlagellumChain {
  segments: THREE.Group[];
  sideSign: number;
  phaseOffset: number;
}

function buildFlagellumChain(
  parent: THREE.Object3D,
  anchorPos: [number, number, number],
  mat: THREE.Material,
  segCount = 4,
  segLength = 0.28,
  baseRadius = 0.055,
  sideSign = 0,
  phaseOffset = 0
): FlagellumChain {
  const segments: THREE.Group[] = [];
  let cursor: THREE.Object3D = parent;

  for (let i = 0; i < segCount; i++) {
    const pivot = new THREE.Group();
    if (i === 0) {
      pivot.position.set(anchorPos[0], anchorPos[1], anchorPos[2]);
    } else {
      pivot.position.set(0, 0, segLength * 0.88);
    }
    cursor.add(pivot);

    const rTop = Math.max(0.012, baseRadius * (1 - (i + 1) / (segCount + 1)));
    const rBot = Math.max(0.016, baseRadius * (1 - i / (segCount + 1)));
    const cyl = new THREE.CylinderGeometry(rBot, rTop, segLength, 7);
    cyl.rotateX(Math.PI / 2);
    cyl.translate(0, 0, segLength * 0.46);
    const mesh = new THREE.Mesh(cyl, mat);
    pivot.add(mesh);

    segments.push(pivot);
    cursor = pivot;
  }

  return { segments, sideSign, phaseOffset };
}

function attachCellPartVisuals(
  group: THREE.Group,
  specs: { frontZ: number; rearZ: number; flankX: number; topY: number },
  cellParts: CellPartId[],
  hasChloro: boolean,
  hasNucleus: boolean,
  hitMeshes: THREE.Mesh[]
): (t: number, speed: number, isDashing: boolean, turnRate: number) => void {
  const animCallbacks: Array<(t: number, speed: number, isDashing: boolean, turnRate: number) => void> = [];

  const partBoneMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.34, metalness: 0.08 });
  const spikeMat = new THREE.MeshStandardMaterial({
    color: 0xf4c978,
    roughness: 0.25,
    metalness: 0.14,
    emissive: 0x54380a,
    emissiveIntensity: 0.18,
  });
  const flagellumMat = new THREE.MeshPhysicalMaterial({
    color: 0xb6f5ec,
    roughness: 0.24,
    transparent: true,
    opacity: 0.84,
    emissive: 0x1b5c5e,
    emissiveIntensity: 0.2,
  });
  const ciliaMat = new THREE.MeshStandardMaterial({
    color: 0x8ae8dc,
    roughness: 0.32,
    transparent: true,
    opacity: 0.8,
  });

  // === MOUTH PARTS (anterior -Z) ===
  if (cellParts.includes('mouth_chemo')) {
    const siphonMat = new THREE.MeshStandardMaterial({
      color: 0xe39e3b,
      emissive: 0x5c3408,
      emissiveIntensity: 0.25,
      roughness: 0.28,
    });
    const siphon = addPart(
      group,
      new THREE.CylinderGeometry(0.14, 0.08, 0.3, 12, 1, true),
      siphonMat,
      [0, 0.02, specs.frontZ - 0.12],
      [Math.PI / 2, 0, 0],
      [1, 1, 1],
      hitMeshes
    );
    addPart(group, new THREE.TorusGeometry(0.14, 0.032, 8, 16), siphonMat, [0, 0.02, specs.frontZ - 0.26]);
    animCallbacks.push((t, speed) => {
      const p = 1 + Math.sin(t * (4 + speed * 0.4)) * 0.12;
      siphon.scale.set(p, 1, p);
    });
  }

  if (cellParts.includes('mouth_filter')) {
    const filterBrush: THREE.Mesh[] = [];
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.24;
      const bristle = addPart(
        group,
        new THREE.ConeGeometry(0.026, 0.38, 6),
        ciliaMat,
        [Math.sin(a) * 0.16, 0.02, specs.frontZ - 0.18],
        [-Math.PI / 2, a * 0.9, 0],
        [1, 1, 1],
        hitMeshes
      );
      filterBrush.push(bristle);
    }
    animCallbacks.push((t, speed) => {
      const w = 6.5 + speed * 0.5;
      for (let i = 0; i < filterBrush.length; i++) {
        const baseA = (i - 3) * 0.24;
        filterBrush[i].rotation.y = baseA + Math.sin(t * w + i * 0.45) * 0.22;
      }
    });
  }

  if (cellParts.includes('mouth_proboscis')) {
    const lance = addPart(
      group,
      new THREE.CylinderGeometry(0.022, 0.065, 0.62, 8),
      spikeMat,
      [0, 0.02, specs.frontZ - 0.3],
      [-Math.PI / 2, 0, 0],
      [1, 1, 1],
      hitMeshes
    );
    animCallbacks.push((t, speed, isDashing) => {
      const thrust = isDashing ? 0.16 : Math.sin(t * (5 + speed * 0.5)) * 0.05;
      lance.position.z = specs.frontZ - 0.3 - thrust;
    });
  }

  if (cellParts.includes('mouth_mandible')) {
    const jawMat = new THREE.MeshStandardMaterial({ color: 0xd96143, roughness: 0.3, emissive: 0x451208, emissiveIntensity: 0.2 });
    const jawL = new THREE.Group();
    jawL.position.set(-0.17, 0.03, specs.frontZ - 0.04);
    const jawR = new THREE.Group();
    jawR.position.set(0.17, 0.03, specs.frontZ - 0.04);
    group.add(jawL, jawR);
    addPart(jawL, new THREE.ConeGeometry(0.075, 0.42, 7), jawMat, [-0.04, 0, -0.2], [-Math.PI / 2, 0.28, 0], [1, 1, 0.7], hitMeshes);
    addPart(jawR, new THREE.ConeGeometry(0.075, 0.42, 7), jawMat, [0.04, 0, -0.2], [-Math.PI / 2, -0.28, 0], [1, 1, 0.7], hitMeshes);
    animCallbacks.push((t, speed, isDashing) => {
      const snap = Math.abs(Math.sin(t * (isDashing ? 12 : 4.5 + speed * 0.4))) * (isDashing ? 0.4 : 0.22);
      jawL.rotation.y = -snap;
      jawR.rotation.y = snap;
    });
  }

  // === EYES ===
  if (cellParts.includes('eye_compound')) {
    const stalks: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const st = new THREE.Group();
      st.position.set(side * (specs.flankX * 0.65), specs.topY * 0.85, specs.frontZ * 0.68);
      group.add(st);
      addPart(st, new THREE.CapsuleGeometry(0.036, 0.2, 4, 8), partBoneMat, [side * 0.05, 0.09, -0.04], [-0.25, 0, side * -0.45]);
      const eyeBall = addDetailedEyes(st, 0, 0.18, -0.1, 0.095, 0x5ff5e6);
      eyeBall.forEach((e) => e.scale.setScalar(1.0));
      stalks.push(st);
    }
    animCallbacks.push((t, _speed, _dash, turnRate) => {
      for (let i = 0; i < stalks.length; i++) {
        stalks[i].rotation.y = -turnRate * 0.35 + Math.sin(t * 2.5 + i) * 0.08;
      }
    });
  } else if (cellParts.includes('eye_ocellus')) {
    const eyes = addDetailedEyes(group, specs.flankX * 0.56, specs.topY * 0.92, specs.frontZ * 0.65, 0.078, 0xf2bf4b);
    animCallbacks.push((_t, _speed, _dash, turnRate) => {
      for (const e of eyes) {
        e.rotation.y = -turnRate * 0.25;
      }
    });
  }

  // === FLAGELLA & CILIA (velocity & turn-rate synced) ===
  const chains: FlagellumChain[] = [];
  if (cellParts.includes('flagellum_twin')) {
    chains.push(buildFlagellumChain(group, [-0.17, 0.02, specs.rearZ * 0.9], flagellumMat, 4, 0.3, 0.058, -1, 0));
    chains.push(buildFlagellumChain(group, [0.17, 0.02, specs.rearZ * 0.9], flagellumMat, 4, 0.3, 0.058, 1, Math.PI));
  } else if (cellParts.includes('flagellum_single')) {
    chains.push(buildFlagellumChain(group, [0, 0.02, specs.rearZ * 0.92], flagellumMat, 4, 0.32, 0.062, 0, 0));
  }

  const ciliaOars: THREE.Mesh[] = [];
  if (cellParts.includes('cilia_fringe')) {
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1;
      const idx = i % 4;
      const zOff = specs.frontZ * 0.38 + idx * ((specs.rearZ - specs.frontZ) * 0.24);
      const oar = addPart(
        group,
        new THREE.ConeGeometry(0.024, 0.36, 5),
        ciliaMat,
        [side * specs.flankX * 0.94, 0.01, zOff],
        [0.12, 0, side * -1.32]
      );
      ciliaOars.push(oar);
    }
  }

  if (chains.length > 0 || ciliaOars.length > 0) {
    animCallbacks.push((t, speed, isDashing, turnRate) => {
      const waveFreq = 5.2 + speed * 1.15 + (isDashing ? 7.5 : 0);
      const waveAmp = 0.22 + Math.min(0.28, speed * 0.024) + (isDashing ? 0.16 : 0);
      const turnBend = THREE.MathUtils.clamp(turnRate * 0.32, -0.45, 0.45);

      for (const ch of chains) {
        for (let k = 0; k < ch.segments.length; k++) {
          const seg = ch.segments[k];
          const phase = t * waveFreq - k * 0.72 + ch.phaseOffset;
          const tailMult = 0.65 + k * 0.28;
          seg.rotation.y = Math.sin(phase) * waveAmp * tailMult - turnBend * (0.4 + k * 0.22);
          seg.rotation.x = Math.cos(phase * 0.85) * waveAmp * 0.18;
        }
      }

      for (let i = 0; i < ciliaOars.length; i++) {
        const side = i < 4 ? -1 : 1;
        const oarBoost = 1 + THREE.MathUtils.clamp(turnRate * side * 0.25, -0.45, 0.45);
        ciliaOars[i].rotation.y = Math.sin(t * (waveFreq * 1.1) + (i % 4) * 0.85) * 0.42 * oarBoost;
      }
    });
  }

  // === SPIKES ===
  if (cellParts.includes('spike_anterior')) {
    addPart(group, new THREE.ConeGeometry(0.07, 0.56, 8), spikeMat, [0, 0.04, specs.frontZ - 0.28], [-Math.PI / 2, 0, 0], [1, 1, 1], hitMeshes);
  }
  if (cellParts.includes('spike_lateral')) {
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const zOff = specs.frontZ * 0.32 + idx * ((specs.rearZ - specs.frontZ) * 0.26);
      addPart(
        group,
        new THREE.ConeGeometry(0.055, 0.44, 6),
        spikeMat,
        [side * specs.flankX * 0.92, 0.04, zOff],
        [0, side * 0.38, side * -Math.PI / 2.2],
        [1, 1, 1],
        hitMeshes
      );
    }
  }

  // === INTERNAL ORGANELLES (visible through translucent gel ectoplasm) ===
  const organelles: THREE.Mesh[] = [];
  if (hasChloro) {
    const chMat = new THREE.MeshStandardMaterial({
      color: 0x3be073,
      emissive: 0x105e28,
      emissiveIntensity: 0.38,
      roughness: 0.3,
    });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.5;
      organelles.push(
        addPart(
          group,
          new THREE.SphereGeometry(0.11, 10, 8),
          chMat,
          [Math.cos(a) * specs.flankX * 0.42, 0.04, Math.sin(a) * specs.rearZ * 0.36],
          [0, a, 0],
          [1.3, 0.42, 0.85]
        )
      );
    }
  }

  if (cellParts.includes('org_mitochondria')) {
    const mitoMat = new THREE.MeshStandardMaterial({
      color: 0xf27a3d,
      emissive: 0x6b2608,
      emissiveIntensity: 0.42,
      roughness: 0.3,
    });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 1.1;
      organelles.push(
        addPart(
          group,
          new THREE.CapsuleGeometry(0.055, 0.13, 4, 8),
          mitoMat,
          [Math.cos(a) * specs.flankX * 0.34, 0.05, Math.sin(a) * specs.rearZ * 0.32],
          [Math.PI / 2, a, 0]
        )
      );
    }
  }

  let nucleusCore: THREE.Mesh | null = null;
  if (hasNucleus || cellParts.includes('org_nucleus')) {
    const nucOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0x735ee8,
      emissive: 0x261a66,
      emissiveIntensity: 0.36,
      transparent: true,
      opacity: 0.72,
      roughness: 0.22,
    });
    const nucInnerMat = new THREE.MeshStandardMaterial({
      color: 0xd1b3ff,
      emissive: 0x6338a8,
      emissiveIntensity: 0.45,
      roughness: 0.24,
    });
    nucleusCore = addPart(group, new THREE.SphereGeometry(0.22, 14, 12), nucOuterMat, [0, 0.05, 0.04], [0, 0, 0], [1, 0.56, 1.05]);
    addPart(nucleusCore, new THREE.SphereGeometry(0.11, 10, 8), nucInnerMat, [0, 0.02, 0]);
  }

  return (t, speed, isDashing, turnRate) => {
    for (const cb of animCallbacks) {
      cb(t, speed, isDashing, turnRate);
    }
    for (let i = 0; i < organelles.length; i++) {
      organelles[i].position.y = 0.045 + Math.sin(t * 2.2 + i * 1.4) * 0.025;
      organelles[i].rotation.y += 0.01;
    }
    if (nucleusCore) {
      const p = 1 + Math.sin(t * 2.9) * 0.08;
      nucleusCore.scale.set(p, 0.56, p * 1.05);
    }
  };
}

export function buildPlayerMorphology(
  formId: OrganismFormId,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
  cellParts: CellPartId[] = []
): AnimatedCreatureRig {
  const group = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const baseEmissives = new Map<THREE.Mesh, THREE.Color>();
  const def = ORGANISM_DEFINITIONS[formId];

  const registerEmissive = () => {
    for (const m of hitMeshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && mat.emissive) {
        baseEmissives.set(m, mat.emissive.clone());
      }
    }
  };

  const setHitFlash = (active: boolean) => {
    for (const m of hitMeshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!mat || !mat.emissive) continue;
      if (active) {
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = 1.1;
      } else {
        const orig = baseEmissives.get(m);
        if (orig) mat.emissive.copy(orig);
        mat.emissiveIntensity = mat.userData.baseEmissiveIntensity ?? 0.18;
      }
    }
  };

  // =========================================================================
  // 1. ERAS 1–3: TRANSLUCENT GELATINOUS SOFT-BODY MICROCOSM CELLS
  // =========================================================================
  if (def.isMicrocosm && def.lineage !== 'plant') {
    const isPhoto = formId === 'microbe_photo' || formId === 'eukaryote_photo' || cellParts.includes('org_chloroplast');
    const isPredator = formId === 'microbe_chemo' || formId === 'eukaryote_predator';
    const isColonial = formId === 'plankton_colonial' || formId === 'eukaryote_colonial';
    const isSensory = formId === 'plankton_sensory';

    const bodyTint = isPhoto
      ? 0x45cfa0
      : isPredator
        ? 0xd66b52
        : isSensory
          ? 0x58a8e6
          : isColonial
            ? 0x76b8eb
            : 0x70d6cf;

    const membraneMat = new THREE.MeshPhysicalMaterial({
      color: bodyTint,
      map: textures.cellMembraneMap,
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: isSoftwareGl ? 0.68 : 0.72,
      depthWrite: false,
    });
    const innerRimMat = new THREE.MeshStandardMaterial({
      color: isPredator ? 0xf7a483 : isPhoto ? 0x9cf7c2 : 0xcbfcf7,
      roughness: 0.25,
      emissive: isPredator ? 0x54190c : isPhoto ? 0x104d2a : 0x206d75,
      emissiveIntensity: formId === 'microbe_prokaryote' ? 0.42 : 0.26,
      transparent: true,
      opacity: 0.78,
    });
    innerRimMat.userData.baseEmissiveIntensity = formId === 'microbe_prokaryote' ? 0.42 : 0.26;

    const vacuoleMat = new THREE.MeshStandardMaterial({
      color: isPredator ? 0xf2b544 : 0x94fff0,
      roughness: 0.22,
      emissive: 0x2c6e72,
      emissiveIntensity: 0.34,
      transparent: true,
      opacity: 0.84,
    });

    // Organic amoeba-blob extruded disc or pear hull depending on Era
    const pts = 28;
    const blobShape = new THREE.Shape();
    const elongation = formId === 'microbe_prokaryote' ? 1.15 : 1.38;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const wave =
        Math.sin(a * 3 + 0.5) * (formId === 'microbe_prokaryote' ? 0.15 : 0.08) +
        Math.cos(a * 5 - 0.8) * 0.07;
      const rad = 0.76 + wave;
      const px = Math.cos(a) * rad * 0.88;
      const py = Math.sin(a) * rad * elongation;
      if (i === 0) blobShape.moveTo(px, py);
      else blobShape.lineTo(px, py);
    }
    const blobGeo = new THREE.ExtrudeGeometry(blobShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.09,
      bevelSegments: 2,
      curveSegments: 18,
    });
    blobGeo.rotateX(-Math.PI / 2);
    blobGeo.translate(0, -0.12, 0);
    const bodyShell = addPart(group, blobGeo, membraneMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], hitMeshes);

    // Soft-body oscillating cytoplasmic lobes
    const lobes: THREE.Mesh[] = [];
    const lobeGeo = new THREE.SphereGeometry(0.28, 12, 10);
    const lobeCount = isColonial ? 7 : 5;
    for (let i = 0; i < lobeCount; i++) {
      const a = (i / lobeCount) * Math.PI * 2 + 0.35;
      const r = isColonial ? 0.62 : 0.48;
      lobes.push(
        addPart(
          group,
          lobeGeo,
          innerRimMat,
          [Math.cos(a) * r, 0.02, Math.sin(a) * r * elongation],
          [0, -a, 0],
          [isColonial ? 1.05 : 0.9, 0.36, 0.88],
          hitMeshes
        )
      );
    }

    // Internal subtly moving vacuoles
    const vacuoles: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const vr = 0.2 + (i % 3) * 0.11;
      vacuoles.push(
        addPart(
          group,
          new THREE.SphereGeometry(0.065 + (i % 2) * 0.025, 9, 8),
          vacuoleMat,
          [Math.cos(a) * vr, 0.04, Math.sin(a) * vr * 1.15],
          [0, 0, 0],
          [1, 0.5, 1]
        )
      );
    }

    // Attach unlocked modular Cell Editor parts + organelle animations
    const animateParts = attachCellPartVisuals(
      group,
      { frontZ: -0.82 * (elongation / 1.25), rearZ: 0.82 * (elongation / 1.25), flankX: 0.68, topY: 0.2 },
      cellParts,
      isPhoto,
      def.hasNucleus,
      hitMeshes
    );

    registerEmissive();
    return {
      group,
      hitMeshes,
      setHitFlash,
      animate: (t, speed, isDashing, _g, _r, turnRate = 0) => {
        const freq = 2.8 + speed * 0.38 + (isDashing ? 4.5 : 0);
        const stretchZ = 1 + Math.min(0.22, speed * 0.018) + (isDashing ? 0.22 : 0) + Math.sin(t * freq) * 0.05;
        const squashX = 1 / Math.sqrt(stretchZ);
        bodyShell.scale.set(squashX, 1, stretchZ);

        for (let i = 0; i < lobes.length; i++) {
          const a = (i / lobeCount) * Math.PI * 2 + 0.35;
          const baseR = (isColonial ? 0.58 : 0.45) + Math.sin(t * freq + i * 1.3) * 0.11;
          lobes[i].position.x = Math.cos(a) * baseR * squashX;
          lobes[i].position.z = Math.sin(a) * baseR * elongation * stretchZ;
        }
        for (let i = 0; i < vacuoles.length; i++) {
          const a = (i / 6) * Math.PI * 2 + t * 0.28;
          const vr = 0.2 + (i % 3) * 0.11;
          vacuoles[i].position.x = Math.cos(a) * vr;
          vacuoles[i].position.z = Math.sin(a) * vr * 1.15;
        }
        animateParts(t, speed, isDashing, turnRate);
      },
    };
  }

  // =========================================================================
  // 2. PARALLEL PLANT TREE (P1–P8 — 100% PURE BOTANICAL ANATOMY, ZERO ATTACK)
  // =========================================================================
  if (def.lineage === 'plant') {
    const stemMat = new THREE.MeshStandardMaterial({
      color: formId === 'plant_microbe' ? 0x4ca862 : formId === 'plant_gymnosperm' ? 0x5c3e26 : 0x3b7843,
      bumpMap: textures.barkBump,
      bumpScale: 0.15,
      roughness: 0.68,
      emissive: 0x0b2611,
      emissiveIntensity: 0.14,
    });
    stemMat.userData.baseEmissiveIntensity = 0.14;

    const leafMat = new THREE.MeshPhysicalMaterial({
      color:
        formId === 'plant_algae'
          ? 0x52bd6e
          : formId === 'plant_angiosperm'
            ? 0x4ab558
            : formId === 'plant_gymnosperm'
              ? 0x2e6e40
              : 0x389658,
      roughness: 0.4,
      metalness: 0.02,
      sheen: 0.55,
      sheenColor: new THREE.Color(0x98f2a5),
      emissive: 0x10361a,
      emissiveIntensity: 0.16,
      transparent: formId === 'plant_microbe' || formId === 'plant_colonial' || formId === 'plant_algae',
      opacity: formId === 'plant_microbe' || formId === 'plant_colonial' ? 0.8 : formId === 'plant_algae' ? 0.88 : 1,
      side: THREE.DoubleSide,
    });
    leafMat.userData.baseEmissiveIntensity = 0.16;

    const bladderMat = new THREE.MeshStandardMaterial({
      color: formId === 'plant_angiosperm' ? 0xf59556 : 0xe6b545,
      roughness: 0.28,
      emissive: 0x6b4508,
      emissiveIntensity: 0.26,
    });
    bladderMat.userData.baseEmissiveIntensity = 0.26;

    if (formId === 'plant_microbe' || formId === 'plant_colonial') {
      // P1 Chloroplast Plant-Core / P2 Colonial Volvox Cluster
      const coreCount = formId === 'plant_colonial' ? 7 : 1;
      const spheres: THREE.Mesh[] = [];
      for (let i = 0; i < coreCount; i++) {
        const a = (i / Math.max(1, coreCount - 1)) * Math.PI * 2;
        const r = i === 0 ? 0 : 0.44;
        spheres.push(
          addPart(
            group,
            new THREE.SphereGeometry(i === 0 ? 0.42 : 0.22, 16, 12),
            leafMat,
            [Math.cos(a) * r, 0.08, Math.sin(a) * r],
            [0, 0, 0],
            [1, 0.86, 1],
            hitMeshes
          )
        );
      }
      addPart(group, new THREE.SphereGeometry(0.2, 12, 10), bladderMat, [0, 0.1, 0], [0, 0, 0], [1, 0.85, 1]);
      const petals: THREE.Mesh[] = [];
      const petalGeo = buildSweptFinGeometry(0.75, 0.34, 0.1, 0.1, 0.02);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        petals.push(addPart(group, petalGeo, leafMat, [Math.cos(a) * 0.24, 0.08, Math.sin(a) * 0.24], [0.15, -a, 0.1], [1, 1, 1], hitMeshes));
      }
      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t) => {
          group.rotation.y += formId === 'plant_colonial' ? 0.01 : 0;
          for (let i = 0; i < petals.length; i++) {
            petals[i].rotation.x = 0.15 + Math.sin(t * 2.4 + i) * 0.16;
          }
          for (let i = 0; i < spheres.length; i++) {
            spheres[i].position.y = 0.08 + Math.sin(t * 2.2 + i) * 0.04;
          }
        },
      };
    }

    if (formId === 'plant_algae') {
      const bulbs: THREE.Mesh[] = [];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const r = i === 0 ? 0 : 0.34;
        bulbs.push(addPart(group, new THREE.SphereGeometry(i === 0 ? 0.24 : 0.17, 14, 10), bladderMat, [Math.cos(a) * r, 0.15, Math.sin(a) * r], [0, 0, 0], [1, 0.9, 1], hitMeshes));
      }
      const ribbons: THREE.Mesh[] = [];
      const ribbonGeo = buildSweptFinGeometry(1.45, 0.32, 0.08, 0.18, 0.018);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ribbons.push(addPart(group, ribbonGeo, leafMat, [Math.cos(a) * 0.25, 0.06, Math.sin(a) * 0.25], [0.12, -a, -0.22], [1, 1, 1], hitMeshes));
      }
      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t, speed) => {
          const w = 2.6 + speed * 0.35;
          for (let i = 0; i < ribbons.length; i++) ribbons[i].rotation.x = 0.12 + Math.sin(t * w + i * 0.8) * 0.24;
          for (let i = 0; i < bulbs.length; i++) bulbs[i].position.y = 0.15 + Math.sin(t * 2 + i) * 0.04;
        },
      };
    }

    if (formId === 'plant_kelp' || formId === 'plant_moss') {
      const isMoss = formId === 'plant_moss';
      const mossBase = addPart(group, new THREE.SphereGeometry(0.68, 16, 10), stemMat, [0, -0.08, 0], [0, 0, 0], [1.3, isMoss ? 0.48 : 0.35, 1.3], hitMeshes);
      const stalks: THREE.Group[] = [];
      const bladeGeo = buildSweptFinGeometry(isMoss ? 0.72 : 1.08, 0.32, 0.1, 0.15, 0.02);
      const count = isMoss ? 6 : 5;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const r = i === 0 ? 0 : 0.34;
        const stalkGrp = new THREE.Group();
        stalkGrp.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        group.add(stalkGrp);
        const h = isMoss ? 0.82 + (i % 2) * 0.2 : i === 0 ? 1.85 : 1.35 + (i % 2) * 0.28;
        addPart(stalkGrp, new THREE.CylinderGeometry(0.05, 0.09, h, 8), stemMat, [0, h * 0.5, 0], [0, 0, 0], [1, 1, 1], hitMeshes);
        addPart(stalkGrp, new THREE.SphereGeometry(0.13, 10, 8), bladderMat, [0, h * 0.88, 0]);
        for (let b = 0; b < 3; b++) {
          addPart(stalkGrp, bladeGeo, leafMat, [0, h * (0.35 + b * 0.24), 0], [0.25, a + b * 2.1, -0.35], [0.85, 1, 0.9], hitMeshes);
        }
        stalks.push(stalkGrp);
      }
      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t, speed, _d, _g, isRooted) => {
          const sway = isRooted ? 0.05 : 0.1 + Math.min(0.18, speed * 0.02);
          mossBase.scale.x = isRooted ? 1.5 : 1.3;
          for (let i = 0; i < stalks.length; i++) {
            stalks[i].rotation.z = Math.sin(t * 2.0 + i) * sway;
            stalks[i].rotation.x = Math.cos(t * 1.7 + i) * sway * 0.8;
          }
        },
      };
    }

    // P6 Fern, P7 Seed Conifer, P8 Flowering Angiosperm Grove
    const isConifer = formId === 'plant_gymnosperm';
    const isFlowering = formId === 'plant_angiosperm';
    const stemHull = buildOrganicHull(
      [
        [-0.08, 0.44],
        [0.28, 0.34],
        [0.72, 0.28],
        [1.18, isConifer ? 0.18 : 0.36],
      ],
      18
    );
    stemHull.rotateX(-Math.PI / 2);
    addPart(group, stemHull, stemMat, [0, 0.22, 0], [0, 0, 0], [1, 1, 1], hitMeshes);

    if (isConifer) {
      for (let tier = 0; tier < 3; tier++) {
        addPart(group, new THREE.ConeGeometry(1.05 - tier * 0.26, 0.72, 12), leafMat, [0, 0.95 + tier * 0.42, 0], [0, tier * 0.5, 0], [1, 1, 1], hitMeshes);
      }
    }
    const crownNodes: THREE.Mesh[] = [];
    const crownCount = isFlowering ? 5 : 1;
    for (let i = 0; i < crownCount; i++) {
      const a = (i / Math.max(1, crownCount - 1)) * Math.PI * 2;
      const r = i === 0 ? 0 : 0.65;
      crownNodes.push(
        addPart(group, new THREE.SphereGeometry(i === 0 ? 0.36 : 0.2, 14, 12), bladderMat, [Math.cos(a) * r, isConifer ? 1.95 : 1.38, Math.sin(a) * r], [0, 0, 0], [1.1, 0.72, 1.1], hitMeshes)
      );
    }

    const fronds: THREE.Mesh[] = [];
    const leafGeo = buildSweptFinGeometry(1.38, 0.45, 0.12, 0.22, 0.025);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      fronds.push(addPart(group, leafGeo, leafMat, [Math.cos(a) * 0.25, 1.12 + (i % 2) * 0.12, Math.sin(a) * 0.25], [0.2, -a, -0.32], [1, 1, 1], hitMeshes));
    }
    const roots: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.24, 0.52, Math.sin(a) * 0.24),
        new THREE.Vector3(Math.cos(a) * 0.56, 0.24, Math.sin(a) * 0.56),
        new THREE.Vector3(Math.cos(a) * 0.74, 0.02, Math.sin(a) * 0.74),
      ]);
      roots.push(addPart(group, new THREE.TubeGeometry(rootCurve, 10, 0.07, 8, false), stemMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], hitMeshes));
    }
    registerEmissive();
    return {
      group,
      hitMeshes,
      setHitFlash,
      animate: (t, speed, _d, _g, isRooted) => {
        const sway = isRooted ? 0.05 : 0.12 + Math.min(0.18, speed * 0.025);
        for (let i = 0; i < fronds.length; i++) fronds[i].rotation.x = 0.2 + Math.sin(t * 2.1 + i) * sway;
        for (let i = 0; i < roots.length; i++) roots[i].scale.y = isRooted ? 1.25 : 0.94 + Math.sin(t * 3.2 + i) * 0.06;
      },
    };
  }

  // =========================================================================
  // 3. ERA 4 & ERA 5: MULTICELLULAR, WORM, ARTHROPOD, MOLLUSC, CHORDATE
  // =========================================================================
  if (
    formId === 'multi_simple' ||
    formId === 'multi_softbody' ||
    formId === 'animal_worm' ||
    formId === 'animal_arthropod' ||
    formId === 'animal_mollusc' ||
    formId === 'animal_chordate'
  ) {
    if (formId === 'multi_simple' || formId === 'multi_softbody') {
      const isSoft = formId === 'multi_softbody';
      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: isSoft ? 0x62b8c9 : 0x5bd4b0,
        roughness: 0.22,
        clearcoat: 0.85,
        transparent: true,
        opacity: 0.82,
        emissive: 0x0e3f47,
        emissiveIntensity: 0.2,
      });
      bodyMat.userData.baseEmissiveIntensity = 0.2;
      const ribMat = new THREE.MeshStandardMaterial({ color: 0xe6b85a, roughness: 0.3, emissive: 0x5c3e08, emissiveIntensity: 0.22 });
      const hull = buildOrganicHull(
        [
          [-0.95, 0.08],
          [-0.55, 0.36],
          [0, 0.44],
          [0.58, 0.34],
          [0.95, 0.12],
        ],
        18
      );
      const disc = addPart(group, hull, bodyMat, [0, 0, 0], [0, 0, 0], [isSoft ? 1.28 : 1.15, 0.42, 1], hitMeshes);
      const ribs: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        ribs.push(addPart(group, new THREE.SphereGeometry(0.16, 10, 8), ribMat, [0, 0.08, -0.52 + i * 0.22], [0, 0, 0], [1.75 - Math.abs(i - 2.5) * 0.2, 0.42, 0.55]));
      }
      addDetailedEyes(group, 0.22, 0.14, -0.68, 0.055, 0xf2b544);
      const tail = addPart(group, buildSweptFinGeometry(0.45, 0.38, 0.12, 0.16, 0.02), bodyMat, [0, 0, 0.92], [0, Math.PI / 2, Math.PI / 2]);
      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t, speed, isDashing) => {
          const w = 5.5 + speed * 0.6 + (isDashing ? 5 : 0);
          disc.scale.y = 0.42 + Math.sin(t * w) * 0.06;
          tail.rotation.y = Math.sin(t * w) * 0.42;
          for (let i = 0; i < ribs.length; i++) ribs[i].position.y = 0.08 + Math.sin(t * w - i * 0.6) * 0.04;
        },
      };
    }

    if (formId === 'animal_worm') {
      const segMat = new THREE.MeshStandardMaterial({ color: 0xb85e46, roughness: 0.42, emissive: 0x331008, emissiveIntensity: 0.16 });
      segMat.userData.baseEmissiveIntensity = 0.16;
      const bristleMat = new THREE.MeshStandardMaterial({ color: 0xe8bf68, roughness: 0.35 });
      const segs: THREE.Group[] = [];
      for (let i = 0; i < 8; i++) {
        const g = new THREE.Group();
        g.position.set(0, 0, -0.95 + i * 0.3);
        group.add(g);
        const r = 0.28 - Math.abs(i - 2.5) * 0.025;
        addPart(g, new THREE.SphereGeometry(r, 12, 10), segMat, [0, 0, 0], [0, 0, 0], [1.05, 0.85, 1.15], hitMeshes);
        for (const s of [-1, 1]) {
          addPart(g, new THREE.ConeGeometry(0.03, 0.24, 5), bristleMat, [s * (r + 0.06), 0, 0], [0, 0, s * -1.4]);
        }
        segs.push(g);
      }
      addDetailedEyes(segs[0], 0.14, 0.12, -0.18, 0.045, 0xf2a838);
      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t, speed, isDashing) => {
          const w = 6.5 + speed * 0.7 + (isDashing ? 5 : 0);
          for (let i = 0; i < segs.length; i++) {
            segs[i].position.x = Math.sin(t * w - i * 0.72) * 0.24;
            segs[i].rotation.y = Math.cos(t * w - i * 0.72) * 0.22;
          }
        },
      };
    }

    if (formId === 'animal_arthropod') {
      const chitinMat = new THREE.MeshStandardMaterial({ color: 0x614232, roughness: 0.38, metalness: 0.18 });
      const lobeMat = new THREE.MeshStandardMaterial({ color: 0xc27b48, roughness: 0.48, side: THREE.DoubleSide });
      addPart(group, new THREE.SphereGeometry(0.55, 16, 12), chitinMat, [0, 0.05, -0.35], [0, 0, 0], [1.2, 0.48, 0.95], hitMeshes);
      for (let i = 0; i < 4; i++) {
        addPart(group, new THREE.SphereGeometry(0.45 - i * 0.06, 14, 10), chitinMat, [0, 0.04, 0.12 + i * 0.28], [0, 0, 0], [1.18, 0.42, 0.6], hitMeshes);
      }
      addDetailedEyes(group, 0.38, 0.22, -0.62, 0.08, 0x5ff5e6);
      const arms: THREE.Mesh[] = [];
      for (const s of [-1, 1]) {
        arms.push(addPart(group, new THREE.ConeGeometry(0.08, 0.52, 6), lobeMat, [s * 0.24, -0.02, -0.92], [-Math.PI / 2, s * 0.24, 0], [1, 1, 0.7], hitMeshes));
      }
      const flaps: THREE.Mesh[] = [];
      const flapGeo = buildSweptFinGeometry(0.52, 0.24, 0.08, 0.12, 0.02);
      for (let i = 0; i < 6; i++) {
        const s = i < 3 ? -1 : 1;
        const z = -0.15 + (i % 3) * 0.35;
        flaps.push(addPart(group, flapGeo, lobeMat, [s * 0.42, -0.02, z], [0.1, 0, 0], [s, 1, 1]));
      }
      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t, speed, isDashing) => {
          const w = 7 + speed * 0.6 + (isDashing ? 5 : 0);
          for (let i = 0; i < flaps.length; i++) flaps[i].rotation.z = Math.sin(t * w + i * 0.8) * 0.26;
          arms[0].rotation.y = 0.24 + Math.sin(t * 4.5) * 0.18;
          arms[1].rotation.y = -0.24 - Math.sin(t * 4.5) * 0.18;
        },
      };
    }

    if (formId === 'animal_mollusc') {
      const shellMat = new THREE.MeshStandardMaterial({ color: 0xc2986b, roughness: 0.36, metalness: 0.1 });
      const fleshMat = new THREE.MeshStandardMaterial({ color: 0x994a4c, roughness: 0.48 });
      addPart(group, new THREE.TorusGeometry(0.48, 0.25, 14, 24), shellMat, [0, 0.16, 0.28], [0, Math.PI / 2, 0], [1, 1, 0.88], hitMeshes);
      addPart(group, new THREE.SphereGeometry(0.32, 12, 10), shellMat, [0, 0.16, 0.28], [0, 0, 0], [0.68, 1, 1]);
      addPart(group, new THREE.SphereGeometry(0.34, 14, 10), fleshMat, [0, 0.04, -0.25], [0, 0, 0], [0.95, 0.72, 1.1], hitMeshes);
      addDetailedEyes(group, 0.24, 0.12, -0.45, 0.07, 0xf2d16b);
      const arms: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const a = ((i - 2.5) / 5) * 1.1;
        arms.push(addPart(group, new THREE.ConeGeometry(0.05, 0.72, 7), fleshMat, [Math.sin(a) * 0.2, -0.02, -0.78], [-Math.PI / 2, 0, a]));
      }
      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t, speed) => {
          const w = 4.5 + speed * 0.5;
          for (let i = 0; i < arms.length; i++) arms[i].rotation.x = -Math.PI / 2 + Math.sin(t * w + i) * 0.25;
        },
      };
    }

    // animal_chordate (Notochord Lancelet)
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x62a8be,
      roughness: 0.25,
      clearcoat: 0.85,
      transparent: true,
      opacity: 0.84,
      emissive: 0x0b222e,
      emissiveIntensity: 0.16,
    });
    bodyMat.userData.baseEmissiveIntensity = 0.16;
    const cordMat = new THREE.MeshStandardMaterial({ color: 0xe8c05a, roughness: 0.35, emissive: 0x5c4208, emissiveIntensity: 0.22 });
    const hull = buildOrganicHull(
      [
        [-1.02, 0.05],
        [-0.65, 0.25],
        [-0.12, 0.32],
        [0.45, 0.24],
        [0.98, 0.07],
      ],
      18
    );
    addPart(group, hull, bodyMat, [0, 0, 0], [0, 0, 0], [0.76, 1.0, 1], hitMeshes);
    const chordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.16, -0.82),
      new THREE.Vector3(0, 0.2, 0),
      new THREE.Vector3(0, 0.08, 0.85),
    ]);
    addPart(group, new THREE.TubeGeometry(chordCurve, 14, 0.048, 8, false), cordMat, [0, 0, 0]);
    addDetailedEyes(group, 0.16, 0.08, -0.7, 0.055, 0x73d8e6);
    const tail = new THREE.Group();
    tail.position.set(0, 0, 0.92);
    group.add(tail);
    addPart(tail, buildSweptFinGeometry(0.55, 0.36, 0.1, 0.26, 0.025), cordMat, [0, 0.04, 0.05], [0, Math.PI / 2, Math.PI / 2]);
    registerEmissive();
    return {
      group,
      hitMeshes,
      setHitFlash,
      animate: (t, speed, isDashing) => {
        tail.rotation.y = Math.sin(t * (6 + speed * 0.8 + (isDashing ? 6 : 0))) * 0.4;
      },
    };
  }

  // =========================================================================
  // 4. ERA 6: VERTEBRATES & FISH (Jawless / Jawed / Pelagic Apex)
  // =========================================================================
  if (formId === 'fish_jawless' || formId === 'fish_jawed' || formId === 'fish_pelagic') {
    const isJawless = formId === 'fish_jawless';
    const isPelagic = formId === 'fish_pelagic';

    const bodyMat = new THREE.MeshStandardMaterial({
      color: isPelagic ? 0x3b688c : isJawless ? 0x7a6954 : 0xb54836,
      roughness: 0.32,
      metalness: 0.16,
      emissive: isPelagic ? 0x0b1f33 : 0x240b06,
      emissiveIntensity: 0.14,
    });
    bodyMat.userData.baseEmissiveIntensity = 0.14;
    const finMat = new THREE.MeshStandardMaterial({
      color: isPelagic ? 0x99d9eb : isJawless ? 0xc29e69 : 0xe69f4c,
      roughness: 0.38,
      side: THREE.DoubleSide,
    });

    const hull = buildOrganicHull(
      isPelagic
        ? [
            [-1.35, 0.06],
            [-0.9, 0.38],
            [-0.25, 0.48],
            [0.45, 0.38],
            [1.15, 0.14],
          ]
        : [
            [-1.12, 0.06],
            [-0.75, 0.34],
            [-0.2, 0.42],
            [0.38, 0.34],
            [1.05, 0.1],
          ],
      20
    );
    addPart(group, hull, bodyMat, [0, 0, 0], [0, 0, 0], [0.8, 1.0, 1], hitMeshes);

    if (isJawless) {
      addPart(group, new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), finMat, [0, 0.04, -0.58], [0.22, 0, 0], [1.15, 0.48, 1.25], hitMeshes);
    } else {
      addPart(group, buildSweptFinGeometry(isPelagic ? 0.78 : 0.58, 0.65, 0.16, 0.36, 0.03), finMat, [0, 0.36, -0.1], [0, Math.PI / 2, Math.PI / 2], [1, 1, 1], hitMeshes);
    }

    const pectGeo = buildSweptFinGeometry(isPelagic ? 0.85 : 0.65, 0.42, 0.14, 0.3, 0.025);
    const finL = addPart(group, pectGeo, finMat, [-0.28, -0.1, -0.36], [0, 0, -0.15], [-1, 1, 1], hitMeshes);
    const finR = addPart(group, pectGeo, finMat, [0.28, -0.1, -0.36], [0, 0, 0.15], [1, 1, 1], hitMeshes);
    addDetailedEyes(group, 0.24, 0.1, isPelagic ? -0.9 : -0.76, 0.065, 0xf2a838);

    const tail = new THREE.Group();
    tail.position.set(0, 0, isPelagic ? 1.14 : 1.02);
    group.add(tail);
    addPart(tail, buildSweptFinGeometry(isPelagic ? 0.8 : 0.6, 0.44, 0.12, 0.34, 0.025), finMat, [0, 0.08, 0.05], [0, Math.PI / 2, Math.PI / 2]);
    addPart(tail, buildSweptFinGeometry(isPelagic ? 0.62 : 0.46, 0.36, 0.1, 0.26, 0.025), finMat, [0, -0.06, 0.05], [0, Math.PI / 2, -Math.PI / 2]);

    registerEmissive();
    return {
      group,
      hitMeshes,
      setHitFlash,
      animate: (t, speed, isDashing) => {
        const w = 6 + speed * 0.8 + (isDashing ? 6 : 0);
        tail.rotation.y = Math.sin(t * w) * 0.38;
        finL.rotation.z = -0.15 + Math.sin(t * w * 0.7) * 0.22;
        finR.rotation.z = 0.15 - Math.sin(t * w * 0.7) * 0.22;
      },
    };
  }

  // =========================================================================
  // 5. ERA 7–8 TRANSITION: LOBE-FINNED / TIKTAALIK / AMPHIBIAN / LAND AMNIOTE
  // =========================================================================
  if (
    formId === 'trans_lobe_fish' ||
    formId === 'trans_tiktaalik' ||
    formId === 'trans_amphibian' ||
    formId === 'land_amniote'
  ) {
    const isLobe = formId === 'trans_lobe_fish';
    const isTiktaalik = formId === 'trans_tiktaalik';
    const isAmniote = formId === 'land_amniote';

    const skinMat = new THREE.MeshStandardMaterial({
      color: isAmniote ? 0x6f7c46 : isTiktaalik ? 0x578c8f : isLobe ? 0xb86435 : 0x5c8c64,
      normalMap: textures.coralNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.48,
      metalness: 0.06,
      emissive: 0x0a1c1c,
      emissiveIntensity: 0.1,
    });
    skinMat.userData.baseEmissiveIntensity = 0.1;
    const finMat = new THREE.MeshStandardMaterial({
      color: isAmniote ? 0xa3ad68 : isTiktaalik ? 0xd9b36c : 0xe08f48,
      roughness: 0.42,
      side: THREE.DoubleSide,
    });

    const bodyY = isLobe || isTiktaalik ? 0 : 0.46;
    const hull = buildOrganicHull(
      [
        [-1.18, 0.08],
        [-0.78, 0.3],
        [-0.2, 0.38],
        [0.42, 0.32],
        [0.92, 0.18],
      ],
      18
    );
    addPart(group, hull, skinMat, [0, bodyY, 0], [0, 0, 0], [1.05, 0.72, 1], hitMeshes);

    const skull = new THREE.Group();
    skull.position.set(0, bodyY + 0.06, -1.04);
    group.add(skull);
    addPart(skull, new THREE.SphereGeometry(0.28, 14, 10), skinMat, [0, 0, 0], [0, 0, 0], [1.1, 0.56, 1.35], hitMeshes);
    addDetailedEyes(skull, 0.17, 0.12, -0.14, 0.055, isTiktaalik ? 0x6cd6e8 : 0xf2a738);

    for (let i = 0; i < 4; i++) {
      addPart(
        group,
        buildSweptFinGeometry(isAmniote ? 0.16 : 0.28, 0.24, 0.08, 0.12, 0.025),
        finMat,
        [0, bodyY + 0.24, -0.35 + i * 0.32],
        [0, Math.PI / 2, Math.PI / 2],
        [1, 1, 1],
        hitMeshes
      );
    }

    const legs: THREE.Group[] = [];
    const offsets: Array<[number, number, number]> = [
      [-0.36, bodyY - 0.08, -0.45],
      [0.36, bodyY - 0.08, -0.45],
      [-0.34, bodyY - 0.08, 0.42],
      [0.34, bodyY - 0.08, 0.42],
    ];
    for (const [lx, ly, lz] of offsets) {
      const leg = new THREE.Group();
      leg.position.set(lx, ly, lz);
      group.add(leg);
      const side = lx < 0 ? -1 : 1;
      addPart(leg, new THREE.CapsuleGeometry(0.085, isLobe ? 0.18 : 0.26, 5, 8), skinMat, [side * 0.12, -0.12, 0], [0, 0, side * 0.65], [1, 1, 1], hitMeshes);
      if (isLobe || isTiktaalik) {
        addPart(leg, buildSweptFinGeometry(0.32, 0.22, 0.08, 0.1, 0.025), finMat, [side * 0.18, -0.22, 0], [0.2, 0, side * -0.4], [side, 1, 1]);
      } else {
        addPart(leg, new THREE.SphereGeometry(0.095, 8, 8), finMat, [side * 0.24, -0.34, -0.05], [0, 0, 0], [1.1, 0.4, 1.4]);
      }
      legs.push(leg);
    }

    const tail = new THREE.Group();
    tail.position.set(0, bodyY, 0.88);
    group.add(tail);
    addPart(tail, buildOrganicHull([[0, 0.17], [0.55, 0.1], [1.15, 0.03]], 12), skinMat, [0, 0, 0], [0, 0, 0], [0.85, 0.72, 1], hitMeshes);
    if (isLobe || isTiktaalik) {
      addPart(tail, buildSweptFinGeometry(0.45, 0.36, 0.12, 0.2, 0.025), finMat, [0, 0, 0.95], [0, Math.PI / 2, Math.PI / 2]);
    }

    registerEmissive();
    return {
      group,
      hitMeshes,
      setHitFlash,
      animate: (t, speed, isDashing) => {
        const w = 5.5 + speed * 0.8 + (isDashing ? 5 : 0);
        tail.rotation.y = Math.sin(t * w) * 0.35;
        const amp = 0.28 + Math.min(0.45, speed * 0.04);
        legs[0].rotation.x = Math.sin(t * w) * amp;
        legs[1].rotation.x = -Math.sin(t * w) * amp;
        legs[2].rotation.x = -Math.sin(t * w) * amp;
        legs[3].rotation.x = Math.sin(t * w) * amp;
      },
    };
  }

  // =========================================================================
  // 6. ERA 9–10 ANIMAL AVIAN BRANCH (Feathered Ridge-Bird & Apex Sky Raptor)
  // =========================================================================
  if (formId === 'beast_bird' || formId === 'beast_raptor') {
    const isApex = formId === 'beast_raptor';
    const plumageMat = new THREE.MeshStandardMaterial({ color: isApex ? 0x5c422c : 0x9c8265, roughness: 0.62, metalness: 0.05 });
    const wingFeatherMat = new THREE.MeshStandardMaterial({ color: isApex ? 0x2e221b : 0xc7b195, roughness: 0.56, side: THREE.DoubleSide });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xe6a838, roughness: 0.32, metalness: 0.12 });

    const hull = buildOrganicHull([[-0.72, 0.08], [-0.4, 0.32], [0.05, 0.36], [0.52, 0.2], [0.8, 0.08]], 18);
    addPart(group, hull, plumageMat, [0, 0.72, 0], [0.18, 0, 0], [0.85, 0.92, 1], hitMeshes);

    const head = new THREE.Group();
    head.position.set(0, 1.05, -0.68);
    group.add(head);
    addPart(head, new THREE.SphereGeometry(0.22, 14, 12), plumageMat, [0, 0, 0], [0, 0, 0], [0.92, 0.96, 1.1], hitMeshes);
    addPart(head, new THREE.ConeGeometry(0.08, 0.32, 8), beakMat, [0, -0.04, -0.28], [-Math.PI / 2 + 0.18, 0, 0], [0.85, 1, 0.75], hitMeshes);
    if (isApex) addPart(head, buildSweptFinGeometry(0.32, 0.18, 0.04, 0.25, 0.02), beakMat, [0, 0.16, 0.08], [0, Math.PI / 2, Math.PI / 2]);
    addDetailedEyes(head, 0.14, 0.05, -0.1, 0.05, 0xf2b538);

    const span = isApex ? 2.15 : 1.65;
    const wingGeo = buildSweptFinGeometry(span, 0.95, 0.18, 0.65, 0.028);
    const wingL = addPart(group, wingGeo, wingFeatherMat, [-0.24, 0.85, -0.18], [0.05, 0, 0.12], [-1, 1, 1], hitMeshes);
    const wingR = addPart(group, wingGeo, wingFeatherMat, [0.24, 0.85, -0.18], [0.05, 0, -0.12], [1, 1, 1], hitMeshes);

    const tail = new THREE.Group();
    tail.position.set(0, 0.65, 0.75);
    group.add(tail);
    const fanGeo = buildSweptFinGeometry(0.68, 0.42, 0.2, 0.18, 0.02);
    addPart(tail, fanGeo, wingFeatherMat, [0, 0, 0], [0.1, Math.PI / 2 - 0.25, 0], [0.8, 1, 1]);
    addPart(tail, fanGeo, wingFeatherMat, [0, 0, 0], [0.1, Math.PI / 2 + 0.25, 0], [-0.8, 1, 1]);

    const legL = new THREE.Group();
    legL.position.set(-0.2, 0.48, 0.05);
    const legR = new THREE.Group();
    legR.position.set(0.2, 0.48, 0.05);
    group.add(legL, legR);
    for (const lg of [legL, legR]) {
      addPart(lg, new THREE.CapsuleGeometry(0.06, 0.28, 4, 8), beakMat, [0, -0.2, 0]);
      addPart(lg, new THREE.ConeGeometry(0.05, 0.16, 6), beakMat, [0, -0.4, -0.06], [-Math.PI / 2.2, 0, 0]);
    }

    registerEmissive();
    return {
      group,
      hitMeshes,
      setHitFlash,
      animate: (t, speed, isDashing, isGliding) => {
        const flapFreq = isGliding ? 5.2 : 3.5 + speed * 0.45;
        const flapAmp = isGliding ? 0.34 : isDashing ? 0.42 : Math.min(0.24, 0.08 + speed * 0.02);
        wingL.rotation.z = 0.12 + Math.sin(t * flapFreq) * flapAmp;
        wingR.rotation.z = -0.12 - Math.sin(t * flapFreq) * flapAmp;
        tail.rotation.x = isGliding ? -0.12 : Math.sin(t * 3) * 0.08;
        const stride = isGliding ? 0.4 : Math.min(0.55, speed * 0.06);
        legL.rotation.x = isGliding ? 0.45 : Math.sin(t * 7) * stride;
        legR.rotation.x = isGliding ? 0.45 : -Math.sin(t * 7) * stride;
      },
    };
  }

  // =========================================================================
  // 7. ERA 9–10 ARMORED BEASTS (Reptile, Crested Dinosaur, Dire Bear)
  // =========================================================================
  if (formId === 'beast_reptile' || formId === 'beast_dinosaur' || formId === 'beast_bear') {
    const isDino = formId === 'beast_dinosaur';
    const isBear = formId === 'beast_bear';

    const hideMat = new THREE.MeshStandardMaterial({
      color: isBear ? 0x453226 : isDino ? 0x6e4726 : 0x5c6e3b,
      normalMap: textures.coralNormal,
      normalScale: new THREE.Vector2(isBear ? 0.25 : 0.48, isBear ? 0.25 : 0.48),
      roughness: isBear ? 0.84 : 0.56,
      metalness: 0.06,
    });
    const armorMat = new THREE.MeshStandardMaterial({
      color: isBear ? 0x2b1e16 : isDino ? 0xa35a2a : 0x3b4528,
      roughness: 0.46,
      metalness: 0.14,
    });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xe0d6c3, roughness: 0.28 });

    if (isDino) {
      const hull = buildOrganicHull([[-0.95, 0.16], [-0.5, 0.44], [0.15, 0.48], [0.75, 0.3]], 20);
      addPart(group, hull, hideMat, [0, 1.15, 0], [-0.22, 0, 0], [0.9, 0.98, 1.1], hitMeshes);

      const head = new THREE.Group();
      head.position.set(0, 1.65, -1.15);
      group.add(head);
      addPart(head, new THREE.SphereGeometry(0.32, 16, 12), hideMat, [0, 0, 0], [0, 0, 0], [0.85, 0.78, 1.45], hitMeshes);
      addPart(head, buildSweptFinGeometry(0.45, 0.32, 0.12, 0.2, 0.04), armorMat, [0, 0.22, 0.06], [0, Math.PI / 2, Math.PI / 2]);
      addDetailedEyes(head, 0.2, 0.08, -0.18, 0.06, 0xf29f38);

      for (let i = 0; i < 6; i++) {
        addPart(group, buildSweptFinGeometry(0.32, 0.26, 0.08, 0.16, 0.04), armorMat, [0, 1.48 - i * 0.05, -0.45 + i * 0.26], [0, Math.PI / 2, Math.PI / 2], [1, 1, 1], hitMeshes);
      }

      const tail = new THREE.Group();
      tail.position.set(0, 1.05, 0.78);
      group.add(tail);
      addPart(tail, buildOrganicHull([[0, 0.28], [0.85, 0.16], [1.75, 0.04]], 14), hideMat, [0, 0, 0], [0.1, 0, 0], [0.85, 0.85, 1], hitMeshes);

      const legL = new THREE.Group();
      legL.position.set(-0.34, 0.92, 0.08);
      const legR = new THREE.Group();
      legR.position.set(0.34, 0.92, 0.08);
      group.add(legL, legR);
      for (const lg of [legL, legR]) {
        addPart(lg, new THREE.CapsuleGeometry(0.16, 0.42, 6, 10), hideMat, [0, -0.28, 0], [0.22, 0, 0], [1, 1, 1], hitMeshes);
        addPart(lg, new THREE.CapsuleGeometry(0.11, 0.42, 6, 10), hideMat, [0, -0.68, 0.04], [-0.15, 0, 0], [1, 1, 1], hitMeshes);
        addPart(lg, new THREE.SphereGeometry(0.15, 10, 8), armorMat, [0, -0.88, -0.1], [0, 0, 0], [1.1, 0.45, 1.5]);
      }

      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t, speed) => {
          const w = 4.2 + speed * 0.6;
          const amp = Math.min(0.6, speed * 0.06);
          legL.rotation.x = Math.sin(t * w) * amp;
          legR.rotation.x = -Math.sin(t * w) * amp;
          tail.rotation.y = Math.sin(t * w * 0.7) * 0.25;
        },
      };
    }

    if (isBear) {
      const hull = buildOrganicHull([[-1.02, 0.22], [-0.55, 0.56], [0.05, 0.58], [0.68, 0.44], [0.95, 0.2]], 20);
      addPart(group, hull, hideMat, [0, 0.88, 0], [0, 0, 0], [1.05, 0.95, 1], hitMeshes);
      addPart(group, new THREE.SphereGeometry(0.42, 16, 12), armorMat, [0, 1.15, -0.35], [0, 0, 0], [1.15, 0.72, 1.05], hitMeshes);

      const head = new THREE.Group();
      head.position.set(0, 1.08, -1.06);
      group.add(head);
      addPart(head, new THREE.SphereGeometry(0.32, 16, 12), hideMat, [0, 0, 0], [0, 0, 0], [1.05, 0.92, 1.15], hitMeshes);
      addPart(head, new THREE.CylinderGeometry(0.12, 0.18, 0.34, 10), hideMat, [0, -0.05, -0.28], [Math.PI / 2, 0, 0]);
      for (const s of [-1, 1]) addPart(head, new THREE.SphereGeometry(0.09, 8, 8), armorMat, [s * 0.22, 0.26, 0.05], [0, 0, 0], [1, 1, 0.6]);
      addDetailedEyes(head, 0.16, 0.08, -0.22, 0.05, 0xd49642);

      const legs: THREE.Group[] = [];
      for (const [lx, lz] of [[-0.42, -0.48], [0.42, -0.48], [-0.38, 0.48], [0.38, 0.48]]) {
        const leg = new THREE.Group();
        leg.position.set(lx, 0.68, lz);
        group.add(leg);
        addPart(leg, new THREE.CapsuleGeometry(0.16, 0.44, 6, 10), hideMat, [0, -0.28, 0], [0, 0, 0], [1, 1, 1], hitMeshes);
        addPart(leg, new THREE.SphereGeometry(0.17, 10, 8), armorMat, [0, -0.62, -0.05], [0, 0, 0], [1.15, 0.48, 1.35]);
        for (let c = -1; c <= 1; c++) addPart(leg, new THREE.ConeGeometry(0.025, 0.14, 5), hornMat, [c * 0.05, -0.64, -0.22], [-Math.PI / 2, 0, 0]);
        legs.push(leg);
      }

      registerEmissive();
      return {
        group,
        hitMeshes,
        setHitFlash,
        animate: (t, speed) => {
          const w = 4.5 + speed * 0.6;
          const amp = Math.min(0.55, speed * 0.055);
          legs[0].rotation.x = Math.sin(t * w) * amp;
          legs[1].rotation.x = -Math.sin(t * w) * amp;
          legs[2].rotation.x = -Math.sin(t * w) * amp;
          legs[3].rotation.x = Math.sin(t * w) * amp;
        },
      };
    }

    // Armored Land Reptile
    const hull = buildOrganicHull([[-1.08, 0.1], [-0.65, 0.38], [0, 0.46], [0.6, 0.34], [0.95, 0.18]], 18);
    addPart(group, hull, hideMat, [0, 0.62, 0], [0, 0, 0], [1.18, 0.72, 1], hitMeshes);
    for (let i = 0; i < 6; i++) addPart(group, new THREE.SphereGeometry(0.22, 10, 8), armorMat, [0, 0.92, -0.45 + i * 0.26], [0, 0, 0], [1.45, 0.35, 0.85], hitMeshes);
    const head = new THREE.Group();
    head.position.set(0, 0.74, -1.04);
    group.add(head);
    addPart(head, new THREE.SphereGeometry(0.28, 14, 10), hideMat, [0, 0, 0], [0, 0, 0], [1.1, 0.72, 1.35], hitMeshes);
    for (const s of [-1, 1]) addPart(head, new THREE.ConeGeometry(0.055, 0.28, 6), hornMat, [s * 0.16, 0.18, 0.05], [-0.4, 0, s * -0.2]);
    addDetailedEyes(head, 0.18, 0.08, -0.15, 0.055, 0xf2a738);
    const tail = new THREE.Group();
    tail.position.set(0, 0.6, 0.88);
    group.add(tail);
    addPart(tail, buildOrganicHull([[0, 0.2], [0.65, 0.12], [1.35, 0.04]], 12), armorMat, [0, 0, 0], [0, 0, 0], [0.95, 0.78, 1], hitMeshes);

    const legs: THREE.Group[] = [];
    for (const [lx, lz] of [[-0.44, -0.45], [0.44, -0.45], [-0.42, 0.42], [0.42, 0.42]]) {
      const leg = new THREE.Group();
      leg.position.set(lx, 0.54, lz);
      group.add(leg);
      addPart(leg, new THREE.CapsuleGeometry(0.11, 0.3, 5, 8), hideMat, [0, -0.22, 0], [0, 0, 0], [1, 1, 1], hitMeshes);
      addPart(leg, new THREE.SphereGeometry(0.12, 8, 8), armorMat, [0, -0.46, -0.05], [0, 0, 0], [1.15, 0.42, 1.35]);
      legs.push(leg);
    }

    registerEmissive();
    return {
      group,
      hitMeshes,
      setHitFlash,
      animate: (t, speed) => {
        const w = 4.8 + speed * 0.6;
        const amp = Math.min(0.55, speed * 0.055);
        tail.rotation.y = Math.sin(t * w) * 0.28;
        legs[0].rotation.x = Math.sin(t * w) * amp;
        legs[1].rotation.x = -Math.sin(t * w) * amp;
        legs[2].rotation.x = -Math.sin(t * w) * amp;
        legs[3].rotation.x = Math.sin(t * w) * amp;
      },
    };
  }

  // =========================================================================
  // 8. HUMAN MAMMALIAN & SPINE PROGRESSION (Synapsid Mammal -> Primate -> Hominid -> Sapiens)
  // =========================================================================
  if (formId === 'human_mammal') {
    const furMat = new THREE.MeshStandardMaterial({ color: 0x73533d, roughness: 0.78 });
    const snoutMat = new THREE.MeshStandardMaterial({ color: 0x453124, roughness: 0.62 });
    const hull = buildOrganicHull([[-0.92, 0.14], [-0.48, 0.34], [0.1, 0.36], [0.75, 0.2]], 18);
    addPart(group, hull, furMat, [0, 0.52, 0], [0, 0, 0], [0.85, 0.85, 1], hitMeshes);
    const head = new THREE.Group();
    head.position.set(0, 0.64, -0.92);
    group.add(head);
    addPart(head, new THREE.SphereGeometry(0.24, 14, 10), furMat, [0, 0, 0], [0, 0, 0], [0.9, 0.85, 1.25], hitMeshes);
    addPart(head, new THREE.ConeGeometry(0.1, 0.26, 8), snoutMat, [0, -0.04, -0.26], [-Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) addPart(head, new THREE.SphereGeometry(0.08, 8, 8), furMat, [s * 0.16, 0.2, 0.04], [0, 0, 0], [0.6, 1, 0.7]);
    addDetailedEyes(head, 0.13, 0.06, -0.18, 0.045, 0xd49642);
    const tail = new THREE.Group();
    tail.position.set(0, 0.54, 0.75);
    group.add(tail);
    addPart(tail, new THREE.CylinderGeometry(0.045, 0.065, 0.85, 8), furMat, [0, 0, 0.38], [Math.PI / 2.2, 0, 0]);
    const legs: THREE.Group[] = [];
    for (const [lx, lz] of [[-0.26, -0.4], [0.26, -0.4], [-0.26, 0.4], [0.26, 0.4]]) {
      const leg = new THREE.Group();
      leg.position.set(lx, 0.44, lz);
      group.add(leg);
      addPart(leg, new THREE.CapsuleGeometry(0.08, 0.26, 5, 8), furMat, [0, -0.2, 0], [0, 0, 0], [1, 1, 1], hitMeshes);
      legs.push(leg);
    }
    registerEmissive();
    return {
      group,
      hitMeshes,
      setHitFlash,
      animate: (t, speed) => {
        const w = 5.5 + speed * 0.65;
        const amp = Math.min(0.55, speed * 0.055);
        tail.rotation.y = Math.sin(t * w) * 0.35;
        legs[0].rotation.x = Math.sin(t * w) * amp;
        legs[1].rotation.x = -Math.sin(t * w) * amp;
        legs[2].rotation.x = -Math.sin(t * w) * amp;
        legs[3].rotation.x = Math.sin(t * w) * amp;
      },
    };
  }

  const isPrimate = formId === 'human_primate';
  const isSapiens = formId === 'human_sapiens';

  const skinMat = new THREE.MeshStandardMaterial({
    color: isPrimate ? 0x6b4b35 : isSapiens ? 0xc49470 : 0xa87856,
    roughness: isPrimate ? 0.78 : 0.62,
    metalness: 0.04,
  });
  const wrapMat = new THREE.MeshStandardMaterial({
    color: isPrimate ? 0x473021 : isSapiens ? 0x5c3e27 : 0x4a3524,
    roughness: 0.86,
  });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x7a5638, roughness: 0.74 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d979e, roughness: 0.32, metalness: 0.55 });

  const spineTilt = isPrimate ? 0.52 : isSapiens ? 0 : 0.14;
  const torsoHull = buildOrganicHull([[-0.45, 0.23], [-0.16, 0.28], [0.14, 0.24], [0.42, 0.33], [0.56, 0.21]], 18);
  torsoHull.rotateX(-Math.PI / 2);
  const torso = addPart(group, torsoHull, skinMat, [0, isPrimate ? 0.96 : 1.18, 0], [-spineTilt, 0, 0], [1.06, 1, 0.74], hitMeshes);

  if (!isPrimate) addPart(torso, new THREE.CylinderGeometry(0.28, 0.32, 0.36, 14), wrapMat, [0, -0.34, 0], [0, 0, 0], [1.05, 1, 0.78], hitMeshes);
  if (isSapiens) addPart(torso, new THREE.TorusGeometry(0.27, 0.08, 10, 18), leatherMat, [0, 0.38, 0], [Math.PI / 2, 0, 0], [1.22, 0.82, 0.9], hitMeshes);

  const head = new THREE.Group();
  head.position.set(0, 0.7, -0.04);
  head.rotation.x = spineTilt * 0.85;
  torso.add(head);
  addPart(head, new THREE.SphereGeometry(0.23, 18, 14), skinMat, [0, 0, 0], [0, 0, 0], [0.92, 1.06, 1.02], hitMeshes);
  addPart(head, new THREE.SphereGeometry(0.16, 12, 10), skinMat, [0, -0.1, isPrimate ? -0.14 : -0.08], [0, 0, 0], [0.92, 0.84, isPrimate ? 1.15 : 1.0], hitMeshes);
  addDetailedEyes(head, 0.09, 0.04, -0.19, 0.034, isPrimate ? 0x6b4724 : 0x7d5833);

  if (isPrimate) {
    for (const s of [-1, 1]) addPart(head, new THREE.SphereGeometry(0.085, 8, 8), skinMat, [s * 0.22, 0.02, 0], [0, 0, 0], [0.55, 1, 0.8]);
  } else {
    addPart(head, new THREE.SphereGeometry(0.235, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), wrapMat, [0, 0.02, 0.02], [-0.25, 0, 0], [0.95, 1.02, 1.05]);
  }

  let monkeyTail: THREE.Group | null = null;
  if (isPrimate) {
    monkeyTail = new THREE.Group();
    monkeyTail.position.set(0, -0.34, 0.22);
    torso.add(monkeyTail);
    const tCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.14, 0.52),
      new THREE.Vector3(0, 0.48, 0.96),
      new THREE.Vector3(0, 0.78, 1.15),
    ]);
    addPart(monkeyTail, new THREE.TubeGeometry(tCurve, 14, 0.045, 8, false), skinMat, [0, 0, 0]);
  }

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.4, isPrimate ? 1.24 : 1.5, isPrimate ? -0.18 : 0);
    group.add(shoulder);
    addPart(shoulder, new THREE.SphereGeometry(0.11, 10, 8), skinMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], hitMeshes);
    addPart(shoulder, new THREE.CapsuleGeometry(0.09, isPrimate ? 0.38 : 0.3, 6, 10), skinMat, [side * 0.05, -0.24, 0], [0, 0, side * 0.08], [1, 1, 1], hitMeshes);
    addPart(shoulder, new THREE.CapsuleGeometry(0.075, isPrimate ? 0.36 : 0.28, 6, 10), skinMat, [side * 0.08, -0.58, -0.05], [-0.22, 0, 0], [1, 1, 1], hitMeshes);
    addPart(shoulder, new THREE.SphereGeometry(0.08, 8, 8), skinMat, [side * 0.08, -0.78, -0.1], [0, 0, 0], [0.85, 1.1, 1.15]);
    return shoulder;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.18, isPrimate ? 0.65 : 0.78, isPrimate ? 0.06 : 0);
    group.add(hip);
    addPart(hip, new THREE.CapsuleGeometry(0.115, isPrimate ? 0.24 : 0.32, 6, 10), skinMat, [0, -0.18, 0], [0, 0, 0], [1, 1, 1], hitMeshes);
    addPart(hip, new THREE.CapsuleGeometry(0.09, isPrimate ? 0.26 : 0.34, 6, 10), skinMat, [0, -0.48, 0.02], [0, 0, 0], [1, 1, 1], hitMeshes);
    addPart(hip, new THREE.SphereGeometry(0.095, 10, 8), skinMat, [0, isPrimate ? -0.64 : -0.76, -0.06], [0, 0, 0], [0.9, 0.55, 1.45]);
    return hip;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  if (!isPrimate) {
    addPart(rightArm, new THREE.CylinderGeometry(0.028, 0.034, 1.72, 10), leatherMat, [0.08, -0.68, -0.32], [Math.PI / 2.25, 0, 0]);
    addPart(rightArm, new THREE.ConeGeometry(0.075, 0.3, 8), stoneMat, [0.08, -0.44, -1.16], [-Math.PI / 2 + 0.18, 0, 0]);
  }

  registerEmissive();
  return {
    group,
    hitMeshes,
    setHitFlash,
    animate: (t, speed) => {
      const stride = Math.min(1, speed / 9) * 0.65;
      const phase = t * (4 + speed * 0.7);
      leftLeg.rotation.x = Math.sin(phase) * stride;
      rightLeg.rotation.x = -Math.sin(phase) * stride;
      leftArm.rotation.x = -Math.sin(phase) * stride * 0.85;
      rightArm.rotation.x = Math.sin(phase) * stride * 0.85;
      torso.position.y = (isPrimate ? 0.96 : 1.18) + Math.abs(Math.sin(phase)) * 0.05 * stride;
      if (monkeyTail) monkeyTail.rotation.y = Math.sin(t * 3.5) * 0.32;
    },
  };
}

export type WildlifeKind =
  | 'paramecium'
  | 'amoeba_blob'
  | 'diatom'
  | 'rotifer'
  | 'copepod'
  | 'medusa'
  | 'viper_eel'
  | 'reef_shark'
  | 'ammonite'
  | 'angler'
  | 'leviathon'
  | 'shore_crab'
  | 'island_boar'
  | 'monitor_lizard';

export function buildWildlifeMesh(kind: WildlifeKind): {
  group: THREE.Group;
  animate: (t: number, telegraph: boolean) => void;
  setFlash: (on: boolean) => void;
} {
  const group = new THREE.Group();
  const flashTargets: THREE.Mesh[] = [];

  if (kind === 'paramecium') {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x4fd979,
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.72,
      emissive: 0x104d24,
      emissiveIntensity: 0.22,
      depthWrite: false,
    });
    const orgMat = new THREE.MeshStandardMaterial({ color: 0xaef56c, roughness: 0.28, emissive: 0x2c6e18, emissiveIntensity: 0.25 });
    const ciliaMat = new THREE.MeshStandardMaterial({ color: 0xbaf5d8, roughness: 0.35, transparent: true, opacity: 0.8 });
    const body = addPart(group, new THREE.CapsuleGeometry(0.28, 0.74, 10, 16), mat, [0, 0, 0], [Math.PI / 2, 0, 0], [0.94, 1, 0.48], flashTargets);
    const o1 = addPart(group, new THREE.SphereGeometry(0.11, 10, 8), orgMat, [0.06, 0.04, 0.1], [0, 0, 0], [1, 0.5, 1]);
    const o2 = addPart(group, new THREE.SphereGeometry(0.08, 10, 8), orgMat, [-0.07, 0.04, -0.1], [0, 0, 0], [1, 0.5, 1]);
    addDetailedEyes(group, 0.2, 0.11, -0.34, 0.07, 0x1c2420);
    const flagella: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? -1 : 1;
      const zOff = (i % 2) * 0.26 - 0.1;
      flagella.push(addPart(group, new THREE.ConeGeometry(0.03, 0.42, 6), ciliaMat, [side * 0.24, 0, zOff], [0.15, 0, side * -1.1]));
    }
    const tail = addPart(group, new THREE.ConeGeometry(0.045, 0.58, 6), ciliaMat, [0, 0, 0.68], [Math.PI / 2, 0, 0]);
    return {
      group,
      setFlash: (on) => mat.emissive.setHex(on ? 0xffffff : 0x104d24),
      animate: (t) => {
        const sq = 1 + Math.sin(t * 4.2) * 0.08;
        body.scale.set(0.94 / sq, sq, 0.48);
        o1.position.x = 0.06 + Math.sin(t * 2.5) * 0.03;
        o2.position.x = -0.07 - Math.sin(t * 2.5) * 0.03;
        tail.rotation.y = Math.sin(t * 14) * 0.45;
        for (let i = 0; i < flagella.length; i++) flagella[i].rotation.y = Math.sin(t * 11 + i * 1.4) * 0.38;
      },
    };
  }

  if (kind === 'amoeba_blob') {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x4b74e8,
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.92,
      transparent: true,
      opacity: 0.72,
      emissive: 0x18255c,
      emissiveIntensity: 0.24,
      depthWrite: false,
    });
    const spotMat = new THREE.MeshStandardMaterial({ color: 0x9cd1ff, roughness: 0.26, emissive: 0x284d82, emissiveIntensity: 0.28 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xd6eef7, roughness: 0.32, transparent: true, opacity: 0.85 });
    const rear = addPart(group, new THREE.SphereGeometry(0.46, 16, 12), mat, [0, 0, 0.14], [0, 0, 0], [1.05, 0.42, 1.05], flashTargets);
    addPart(group, new THREE.SphereGeometry(0.28, 14, 10), mat, [0, 0.02, -0.34], [0, 0, 0], [0.95, 0.44, 1.05], flashTargets);
    const organelles: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      organelles.push(addPart(group, new THREE.SphereGeometry(0.085, 8, 8), spotMat, [Math.cos(a) * 0.22, 0.06, 0.14 + Math.sin(a) * 0.2], [0, 0, 0], [1, 0.5, 1]));
    }
    addDetailedEyes(group, 0.24, 0.14, -0.45, 0.085, 0x162447);
    const tail = addPart(group, new THREE.ConeGeometry(0.055, 0.72, 7), tailMat, [0, 0, 0.78], [Math.PI / 2, 0, 0]);
    return {
      group,
      setFlash: (on) => mat.emissive.setHex(on ? 0xffffff : 0x18255c),
      animate: (t) => {
        const sq = 1 + Math.sin(t * 4.2) * 0.1;
        rear.scale.set(1.05 * sq, 0.42, 1.05 / sq);
        tail.rotation.y = Math.sin(t * 10) * 0.44;
        for (let i = 0; i < organelles.length; i++) organelles[i].position.y = 0.06 + Math.sin(t * 3 + i) * 0.025;
      },
    };
  }

  if (kind === 'diatom') {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x52d6aa,
      roughness: 0.2,
      clearcoat: 0.85,
      emissive: 0x124d3b,
      emissiveIntensity: 0.26,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xf2bf4b, roughness: 0.3, emissive: 0x694506, emissiveIntensity: 0.25 });
    addPart(group, new THREE.TorusGeometry(0.38, 0.08, 8, 18), mat, [0, 0.02, 0], [Math.PI / 2, 0, 0], [1, 1, 0.65], flashTargets);
    addPart(group, new THREE.CylinderGeometry(0.18, 0.18, 0.14, 8), coreMat, [0, 0.02, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addPart(group, new THREE.ConeGeometry(0.06, 0.34, 6), mat, [Math.cos(a) * 0.48, 0.02, Math.sin(a) * 0.48], [0, -a, -Math.PI / 2]);
    }
    return {
      group,
      setFlash: (on) => mat.emissive.setHex(on ? 0xffffff : 0x124d3b),
      animate: (t) => {
        group.rotation.y = t * 0.75;
      },
    };
  }

  if (kind === 'rotifer') {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xd95638,
      roughness: 0.2,
      clearcoat: 0.88,
      transparent: true,
      opacity: 0.82,
      emissive: 0x4d1409,
      emissiveIntensity: 0.24,
      depthWrite: false,
    });
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xf7be68, roughness: 0.34 });
    const hull = buildOrganicHull([[-0.68, 0.24], [-0.25, 0.38], [0.35, 0.24], [0.88, 0.06]], 16);
    const body = addPart(group, hull, mat, [0, 0, 0], [0, 0, 0], [1.05, 0.46, 1.05], flashTargets);
    addPart(group, new THREE.SphereGeometry(0.16, 10, 8), spikeMat, [0, 0.05, 0.04], [0, 0, 0], [1, 0.5, 1.2]);
    addDetailedEyes(group, 0.22, 0.14, -0.45, 0.08, 0x261009);
    const jawL = addPart(group, new THREE.ConeGeometry(0.08, 0.38, 6), spikeMat, [-0.16, 0.02, -0.78], [-Math.PI / 2, 0, 0.28]);
    const jawR = addPart(group, new THREE.ConeGeometry(0.08, 0.38, 6), spikeMat, [0.16, 0.02, -0.78], [-Math.PI / 2, 0, -0.28]);
    for (let i = 0; i < 4; i++) {
      const s = i < 2 ? -1 : 1;
      const zOff = (i % 2) * 0.28 - 0.12;
      addPart(group, new THREE.ConeGeometry(0.05, 0.26, 5), spikeMat, [s * 0.36, 0.04, zOff], [0, 0, s * -1.2]);
    }
    return {
      group,
      setFlash: (on) => mat.emissive.setHex(on ? 0xffffff : 0x4d1409),
      animate: (t, telegraph) => {
        mat.emissiveIntensity = telegraph ? 0.78 : 0.24;
        const sq = 1 + Math.sin(t * 5) * 0.06;
        body.scale.set(1.05 * sq, 0.46, 1.05 / sq);
        const snap = Math.abs(Math.sin(t * (telegraph ? 15 : 6))) * 0.32;
        jawL.rotation.z = 0.28 - snap;
        jawR.rotation.z = -0.28 + snap;
      },
    };
  }

  if (kind === 'copepod') {
    const mat = new THREE.MeshStandardMaterial({ color: 0x4eb89e, roughness: 0.34, metalness: 0.06, emissive: 0x0e3d33, emissiveIntensity: 0.18 });
    const finMat = new THREE.MeshStandardMaterial({ color: 0x9de6d5, roughness: 0.45, transparent: true, opacity: 0.78 });
    const hull = buildOrganicHull([[-0.45, 0.06], [-0.2, 0.24], [0.15, 0.2], [0.52, 0.05]], 14);
    addPart(group, hull, mat, [0, 0, 0], [0, 0, 0], [0.9, 0.75, 1], flashTargets);
    const tail = addPart(group, buildSweptFinGeometry(0.32, 0.26, 0.08, 0.12, 0.02), finMat, [0, 0, 0.48], [0, Math.PI / 2, Math.PI / 2]);
    for (const s of [-1, 1]) {
      const ant = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.1, 0.05, -0.38),
        new THREE.Vector3(s * 0.32, 0.08, -0.52),
        new THREE.Vector3(s * 0.48, 0.04, -0.35),
      ]);
      addPart(group, new THREE.TubeGeometry(ant, 8, 0.018, 6, false), finMat, [0, 0, 0]);
    }
    return {
      group,
      setFlash: (on) => mat.emissive.setHex(on ? 0xffffff : 0x0e3d33),
      animate: (t) => {
        tail.rotation.y = Math.sin(t * 14) * 0.45;
      },
    };
  }

  if (kind === 'medusa') {
    const bellMat = new THREE.MeshPhysicalMaterial({ color: 0xe69f3c, roughness: 0.2, metalness: 0.04, emissive: 0x7a3d0a, emissiveIntensity: 0.34, transparent: true, opacity: 0.78, clearcoat: 0.85 });
    const tentacleMat = new THREE.MeshStandardMaterial({ color: 0xe8bc6b, roughness: 0.5, emissive: 0x6b3207, emissiveIntensity: 0.24 });
    const bell = addPart(group, new THREE.SphereGeometry(0.95, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), bellMat, [0, 0.15, 0], [0, 0, 0], [1, 0.82, 1], flashTargets);
    addPart(group, new THREE.SphereGeometry(0.38, 14, 12), tentacleMat, [0, 0.1, 0], [0, 0, 0], [1, 0.75, 1], flashTargets);
    const tentacles: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const tCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.45, 0.05, Math.sin(a) * 0.45),
        new THREE.Vector3(Math.cos(a) * 0.55, -0.75, Math.sin(a) * 0.55),
        new THREE.Vector3(Math.cos(a) * 0.38, -1.55, Math.sin(a) * 0.38),
      ]);
      tentacles.push(addPart(group, new THREE.TubeGeometry(tCurve, 12, 0.032, 6, false), tentacleMat, [0, 0, 0]));
    }
    return {
      group,
      setFlash: (on) => bellMat.emissive.setHex(on ? 0xffffff : 0x7a3d0a),
      animate: (t, telegraph) => {
        const p = 1 + Math.sin(t * (telegraph ? 12 : 3.2)) * (telegraph ? 0.2 : 0.1);
        bell.scale.set(p, 0.82 / Math.sqrt(Math.max(0.4, p)), p);
        bellMat.emissiveIntensity = telegraph ? 0.85 : 0.34;
        for (let i = 0; i < tentacles.length; i++) tentacles[i].rotation.x = Math.sin(t * 2.8 + i) * 0.2;
      },
    };
  }

  if (kind === 'viper_eel') {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x993030, roughness: 0.36, metalness: 0.1, emissive: 0x260606, emissiveIntensity: 0.18 });
    const finMat = new THREE.MeshStandardMaterial({ color: 0xd97d4c, roughness: 0.45 });
    const segs: THREE.Mesh[] = [];
    const head = addPart(group, buildOrganicHull([[-0.55, 0.06], [-0.22, 0.28], [0.15, 0.32]], 14), skinMat, [0, 0, -0.95], [0, 0, 0], [1.1, 0.72, 1], flashTargets);
    segs.push(head);
    addDetailedEyes(head, 0.2, 0.1, -0.22, 0.06, 0xf2b53c);
    for (let i = 0; i < 6; i++) segs.push(addPart(group, new THREE.SphereGeometry(0.28 - i * 0.035, 12, 10), skinMat, [0, 0, -0.45 + i * 0.45], [0, 0, 0], [0.95, 0.85, 1.45], flashTargets));
    addPart(group, buildSweptFinGeometry(0.32, 1.6, 0.25, 0.2, 0.03), finMat, [0, 0.2, 0.45], [0, Math.PI / 2, Math.PI / 2]);
    return {
      group,
      setFlash: (on) => skinMat.emissive.setHex(on ? 0xffffff : 0x260606),
      animate: (t, telegraph) => {
        skinMat.emissive.setHex(telegraph ? 0xd9381e : 0x260606);
        skinMat.emissiveIntensity = telegraph ? 0.75 : 0.18;
        for (let i = 1; i < segs.length; i++) segs[i].position.x = Math.sin(t * (telegraph ? 15 : 6.5) - i * 0.75) * 0.22;
      },
    };
  }

  if (kind === 'reef_shark') {
    const topMat = new THREE.MeshStandardMaterial({ color: 0x4b6373, roughness: 0.3, metalness: 0.12 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xd1dce0, roughness: 0.4 });
    const hull = buildOrganicHull([[-1.55, 0.06], [-1.1, 0.36], [-0.45, 0.56], [0.3, 0.5], [1.1, 0.26], [1.65, 0.1]], 22);
    addPart(group, hull, topMat, [0, 0, 0], [0, 0, 0], [0.88, 0.92, 1], flashTargets);
    addPart(group, hull, bellyMat, [0, -0.1, 0.02], [0, 0, 0], [0.78, 0.68, 0.94]);
    addPart(group, buildSweptFinGeometry(0.85, 0.75, 0.16, 0.42, 0.045), topMat, [0, 0.42, -0.2], [0, Math.PI / 2, Math.PI / 2], [1, 1, 1], flashTargets);
    const pectGeo = buildSweptFinGeometry(1.15, 0.65, 0.16, 0.55, 0.04);
    addPart(group, pectGeo, topMat, [-0.38, -0.22, -0.45], [0, 0, -0.15], [-1, 1, 1], flashTargets);
    addPart(group, pectGeo, topMat, [0.38, -0.22, -0.45], [0, 0, 0.15], [1, 1, 1], flashTargets);
    addDetailedEyes(group, 0.32, 0.08, -1.05, 0.065, 0x1a242b);
    const tail = new THREE.Group();
    tail.position.set(0, 0, 1.5);
    group.add(tail);
    addPart(tail, buildSweptFinGeometry(0.95, 0.5, 0.14, 0.45, 0.035), topMat, [0, 0.1, 0.1], [0, Math.PI / 2, Math.PI / 2]);
    addPart(tail, buildSweptFinGeometry(0.65, 0.45, 0.12, 0.32, 0.035), topMat, [0, -0.05, 0.1], [0, Math.PI / 2, -Math.PI / 2]);
    return {
      group,
      setFlash: (on) => topMat.emissive.setHex(on ? 0xffffff : 0x000000),
      animate: (t, telegraph) => {
        topMat.emissive.setHex(telegraph ? 0x6e1f14 : 0x000000);
        tail.rotation.y = Math.sin(t * (telegraph ? 12 : 4.8)) * 0.36;
      },
    };
  }

  if (kind === 'ammonite') {
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xc29e70, roughness: 0.42, metalness: 0.08 });
    const fleshMat = new THREE.MeshStandardMaterial({ color: 0x8f4c45, roughness: 0.55 });
    addPart(group, new THREE.TorusGeometry(0.45, 0.24, 14, 24), shellMat, [0, 0.15, 0.1], [0, Math.PI / 2, 0], [1, 1, 0.85], flashTargets);
    addPart(group, new THREE.SphereGeometry(0.32, 12, 10), shellMat, [0, 0.15, 0.1], [0, 0, 0], [0.65, 1, 1]);
    addDetailedEyes(group, 0.2, -0.02, -0.32, 0.06, 0xebd896);
    const arms: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const a = ((i - 2.5) / 5) * 1.1;
      arms.push(addPart(group, new THREE.ConeGeometry(0.04, 0.65, 6), fleshMat, [Math.sin(a) * 0.18, -0.08, -0.52], [-Math.PI / 2, 0, a]));
    }
    return {
      group,
      setFlash: (on) => shellMat.emissive.setHex(on ? 0xffffff : 0x000000),
      animate: (t) => {
        for (let i = 0; i < arms.length; i++) arms[i].rotation.x = -Math.PI / 2 + Math.sin(t * 4 + i) * 0.22;
      },
    };
  }

  if (kind === 'angler') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3d, roughness: 0.42, metalness: 0.14 });
    const lureMat = new THREE.MeshStandardMaterial({ color: 0x73ebff, emissive: 0x2ab8d9, emissiveIntensity: 0.9, roughness: 0.2 });
    const hull = buildOrganicHull([[-0.85, 0.28], [-0.35, 0.62], [0.35, 0.5], [1.05, 0.12]], 18);
    addPart(group, hull, bodyMat, [0, 0, 0], [0, 0, 0], [1, 0.95, 1], flashTargets);
    const stalk = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.42, -0.45), new THREE.Vector3(0, 0.95, -0.95), new THREE.Vector3(0, 0.55, -1.35)]);
    addPart(group, new THREE.TubeGeometry(stalk, 12, 0.032, 8, false), bodyMat, [0, 0, 0]);
    const lure = addPart(group, new THREE.SphereGeometry(0.13, 12, 10), lureMat, [0, 0.52, -1.35]);
    addDetailedEyes(group, 0.36, 0.22, -0.62, 0.08, 0xd9ebec);
    const tail = addPart(group, buildSweptFinGeometry(0.65, 0.5, 0.15, 0.2, 0.03), bodyMat, [0, 0, 1.0], [0, Math.PI / 2, Math.PI / 2]);
    return {
      group,
      setFlash: (on) => bodyMat.emissive.setHex(on ? 0xffffff : 0x000000),
      animate: (t, telegraph) => {
        tail.rotation.y = Math.sin(t * 6) * 0.35;
        lure.position.y = 0.52 + Math.sin(t * 3.5) * 0.08;
        lureMat.emissiveIntensity = telegraph ? 1.5 : 0.9;
      },
    };
  }

  if (kind === 'shore_crab') {
    const mat = new THREE.MeshStandardMaterial({ color: 0xb84a2a, roughness: 0.38, metalness: 0.12 });
    addPart(group, new THREE.SphereGeometry(0.45, 16, 12), mat, [0, 0.26, 0], [0, 0, 0], [1.25, 0.5, 0.95], flashTargets);
    addDetailedEyes(group, 0.18, 0.42, -0.35, 0.05, 0x121212);
    const claws: THREE.Mesh[] = [];
    for (const s of [-1, 1]) {
      claws.push(addPart(group, new THREE.SphereGeometry(0.18, 10, 8), mat, [s * 0.56, 0.32, -0.42], [0, s * 0.3, 0], [0.85, 0.7, 1.3], flashTargets));
      for (let l = 0; l < 3; l++) addPart(group, new THREE.CapsuleGeometry(0.035, 0.38, 4, 6), mat, [s * 0.58, 0.14, -0.15 + l * 0.2], [0, 0, s * 0.9]);
    }
    return {
      group,
      setFlash: (on) => mat.emissive.setHex(on ? 0xffffff : 0x000000),
      animate: (t) => {
        claws[0].position.y = 0.32 + Math.sin(t * 5) * 0.06;
        claws[1].position.y = 0.32 + Math.cos(t * 5) * 0.06;
      },
    };
  }

  if (kind === 'island_boar') {
    const furMat = new THREE.MeshStandardMaterial({ color: 0x4f3a2e, roughness: 0.85 });
    const tuskMat = new THREE.MeshStandardMaterial({ color: 0xebe1cc, roughness: 0.3 });
    const hull = buildOrganicHull([[-0.95, 0.16], [-0.55, 0.46], [0.2, 0.52], [0.75, 0.34]], 18);
    addPart(group, hull, furMat, [0, 0.64, 0], [0, 0, 0], [0.88, 0.95, 1], flashTargets);
    addPart(group, new THREE.BoxGeometry(0.1, 0.24, 1.05), furMat, [0, 1.1, -0.1]);
    for (const s of [-1, 1]) addPart(group, new THREE.ConeGeometry(0.05, 0.32, 8), tuskMat, [s * 0.16, 0.58, -0.96], [-Math.PI / 3, 0, s * -0.25]);
    addDetailedEyes(group, 0.22, 0.76, -0.68, 0.055, 0x3b2416);
    const legs: THREE.Mesh[] = [];
    for (const [lx, lz] of [[-0.25, -0.45], [0.25, -0.45], [-0.25, 0.42], [0.25, 0.42]]) {
      legs.push(addPart(group, new THREE.CapsuleGeometry(0.09, 0.4, 4, 8), furMat, [lx, 0.28, lz]));
    }
    return {
      group,
      setFlash: (on) => furMat.emissive.setHex(on ? 0xffffff : 0x000000),
      animate: (t, telegraph) => {
        furMat.emissive.setHex(telegraph ? 0x5c180c : 0x000000);
        const w = telegraph ? 14 : 6;
        legs[0].rotation.x = Math.sin(t * w) * 0.4;
        legs[1].rotation.x = -Math.sin(t * w) * 0.4;
        legs[2].rotation.x = -Math.sin(t * w) * 0.4;
        legs[3].rotation.x = Math.sin(t * w) * 0.4;
      },
    };
  }

  if (kind === 'monitor_lizard') {
    const scaleMat = new THREE.MeshStandardMaterial({ color: 0x5c733d, roughness: 0.56 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0x9fa86a, roughness: 0.65 });
    const hull = buildOrganicHull([[-1.05, 0.12], [-0.65, 0.28], [0.05, 0.34], [0.75, 0.2]], 16);
    addPart(group, hull, scaleMat, [0, 0.34, 0], [0, 0, 0], [0.95, 0.72, 1], flashTargets);
    addPart(group, hull, bellyMat, [0, 0.28, 0], [0, 0, 0], [0.82, 0.5, 0.94]);
    addDetailedEyes(group, 0.16, 0.44, -0.78, 0.05, 0xe39e2b);
    const tail = addPart(group, new THREE.ConeGeometry(0.16, 1.4, 10), scaleMat, [0, 0.3, 1.35], [Math.PI / 2, 0, 0], [0.85, 1, 0.75]);
    const legs: THREE.Mesh[] = [];
    for (const [lx, lz] of [[-0.32, -0.35], [0.32, -0.35], [-0.32, 0.38], [0.32, 0.38]]) {
      legs.push(addPart(group, new THREE.CapsuleGeometry(0.07, 0.3, 4, 8), scaleMat, [lx, 0.2, lz], [0, 0, lx < 0 ? 0.4 : -0.4]));
    }
    return {
      group,
      setFlash: (on) => scaleMat.emissive.setHex(on ? 0xffffff : 0x000000),
      animate: (t) => {
        tail.rotation.y = Math.sin(t * 5) * 0.3;
        legs[0].rotation.x = Math.sin(t * 6) * 0.35;
        legs[1].rotation.x = -Math.sin(t * 6) * 0.35;
        legs[2].rotation.x = -Math.sin(t * 6) * 0.35;
        legs[3].rotation.x = Math.sin(t * 6) * 0.35;
      },
    };
  }

  // Abyssal Leviathon
  const leviMat = new THREE.MeshStandardMaterial({ color: 0x384e61, roughness: 0.32, metalness: 0.14, emissive: 0x06121c, emissiveIntensity: 0.14 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x22303b, roughness: 0.54, metalness: 0.18 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.3, metalness: 0.1 });

  const leviHull = buildOrganicHull([[-3.8, 0.12], [-2.8, 0.85], [-1.2, 1.28], [0.8, 1.15], [2.6, 0.62]], 24);
  addPart(group, leviHull, leviMat, [0, 0, 0], [0, 0, 0], [1, 0.84, 1], flashTargets);
  const horn = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.15, -3.5), new THREE.Vector3(0, 0.3, -4.6), new THREE.Vector3(0, 0.55, -5.6)]);
  addPart(group, new THREE.TubeGeometry(horn, 12, 0.18, 10, false), hornMat, [0, 0, 0]);
  addDetailedEyes(group, 0.65, 0.25, -2.75, 0.16, 0xf2b544);
  for (let i = 0; i < 6; i++) addPart(group, buildSweptFinGeometry(0.95, 0.72, 0.16, 0.35, 0.06), plateMat, [0, 0.92, -1.5 + i * 0.72], [0, Math.PI / 2, Math.PI / 2]);
  const finGeo = buildSweptFinGeometry(2.8, 1.25, 0.3, 1.1, 0.08);
  const flipperL = addPart(group, finGeo, plateMat, [-1.05, -0.35, -0.85], [0.1, 0, 0.18], [-1, 1, 1]);
  const flipperR = addPart(group, finGeo, plateMat, [1.05, -0.35, -0.85], [0.1, 0, -0.18], [1, 1, 1]);
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0, 2.5);
  group.add(tailGroup);
  addPart(tailGroup, buildOrganicHull([[0, 0.62], [1.9, 0.35], [3.8, 0.05]], 16), leviMat, [0, 0, 0], [0, 0, 0], [0.85, 0.85, 1]);
  addPart(tailGroup, buildSweptFinGeometry(1.5, 1.2, 0.24, 0.55, 0.05), plateMat, [0, 0, 3.2], [0, Math.PI / 2, Math.PI / 2]);

  return {
    group,
    setFlash: (on) => leviMat.emissive.setHex(on ? 0xffffff : 0x06121c),
    animate: (t, telegraph) => {
      leviMat.emissive.setHex(telegraph ? 0x8f2912 : 0x06121c);
      tailGroup.rotation.y = Math.sin(t * 2.4) * 0.32;
      flipperL.rotation.z = 0.18 + Math.sin(t * 1.8) * 0.22;
      flipperR.rotation.z = -0.18 - Math.sin(t * 1.8) * 0.22;
    },
  };
}
