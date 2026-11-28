import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CELL_PARTS,
  CRAFTING_RECIPES,
  GENETIC_TRAITS,
  ORGANISM_DEFINITIONS,
  aggregateBiomeTelemetry,
  applyCellPartSelection,
  canAffordRecipe,
  classifyBiome,
  computeDynamicPopulationCapacities,
  computeEffectiveStats,
  computeMatingCallReadiness,
  deductRecipeCost,
  evaluateEvolutionEligibility,
  resolveActiveDiet,
  resolveLineageInheritanceOnDeath,
  stepSurvivalVitals,
} from './biology';
import { GenesisAudio } from './audio';
import {
  type AnimatedCreatureRig,
  type WildlifeKind,
  buildPlayerMorphology,
  buildWildlifeMesh,
} from './creatures';
import { CONTINENT_ANCHORS, PETRI_RADIUS, PETRI_Y, WATER_LEVEL, WORLD_RADIUS, groundHeightAt } from './terrainMath';
import { computeCameraSteerVector, computeIslandCompass, normalizeAngleDiff } from './steering';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  CellPartId,
  DevSettings,
  FeedingProgress,
  GamePhase,
  HudSnapshot,
  InventoryCounts,
  LineageId,
  ModalPanel,
  OrganismFormId,
  PlantCloneSummary,
  PlantSeedKind,
  PopulationSlotState,
  SocietyState,
  StructureKind,
  SurvivalVitals,
  TeleportSpot,
} from './types';
import { buildPlantedFloraGroup, buildWorldEnvironment, type WorldEnvironment } from './world';

interface NutrientNode {
  mesh: THREE.Mesh;
  kind:
    | 'plant_cell'
    | 'mineral'
    | 'meat_chunk'
    | 'spore'
    | 'dna'
    | 'driftwood'
    | 'flint'
    | 'fruit'
    | 'basalt'
    | 'resin';
  inPetri: boolean;
  active: boolean;
  respawnTimer: number;
  transient?: boolean;
  basePos: THREE.Vector3;
  phase: number;
}

interface WildlifeActor {
  id: number;
  kind: WildlifeKind;
  habitat: 'petri' | 'water' | 'land';
  rig: ReturnType<typeof buildWildlifeMesh>;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  home: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  state: 'patrol' | 'flee' | 'telegraph' | 'lunge' | 'ko';
  stateTimer: number;
  cooldown: number;
  flashTimer: number;
  lungeDir: THREE.Vector3;
  orbitAngle: number;
  scale: number;
}

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface PlacedStructure {
  kind: StructureKind;
  mesh: THREE.Group;
  pos: THREE.Vector3;
}

interface PlantCloneNode {
  id: number;
  formId: OrganismFormId;
  pos: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  driftVel: THREE.Vector3;
  rig: AnimatedCreatureRig;
  root: THREE.Group;
}

interface PlantedFloraNode {
  kind: PlantSeedKind;
  pos: THREE.Vector3;
  mesh: THREE.Group;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scaleVec = new THREE.Vector3();
const _colorA = new THREE.Color();

export class GenesisEngine {
  private mount: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private world: WorldEnvironment;
  private textures: ProceduralTextureSet;
  private audio = new GenesisAudio();
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;

  private playerRig: AnimatedCreatureRig;
  private playerRoot = new THREE.Group();
  private playerPos = new THREE.Vector3(0, PETRI_Y + 0.45, 0);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI * 0.78;
  private playerPitch = 0;
  private playerRoll = 0;
  private playerSquash = 1;
  private playerHitFlash = 0;

  private camPos = new THREE.Vector3(0, PETRI_Y + 22, 0.02);
  private camLook = new THREE.Vector3(0, PETRI_Y, 0);
  private cameraYaw = Math.PI * 0.78;
  private cameraPitch = 0.42;
  private camDistance = 8.4;
  private petriCamHeight = 26;
  private currentFov = 60;
  private trauma = 0;
  private wasUnderWater = false;

  // Game & Biological State
  private phase: GamePhase = 'title';
  private activeModal: ModalPanel = 'none';
  private formId: OrganismFormId = 'microbe_prokaryote';
  private lineage: LineageId = 'undecided';
  private generation = 1;
  private traits: string[] = [];
  private cellParts: CellPartId[] = [];
  private feeding: FeedingProgress = {
    plantCellsEaten: 0,
    meatChunksEaten: 0,
    mineralsAbsorbed: 0,
    dnaOrbsCollected: 0,
    stageSurvivalSec: 0,
  };
  private growthFactor = 0.72;
  private lastYaw = Math.PI * 0.78;
  private turnRateSmoothed = 0;
  private queuedDash = false;
  private queuedStrike = false;
  private queuedGather = false;
  private meatChunkGeo!: THREE.BufferGeometry;
  private meatChunkMat!: THREE.MeshStandardMaterial;
  private vitals: SurvivalVitals;
  private inventory: InventoryCounts = {
    driftwood: 0,
    flint: 0,
    kelpFiber: 0,
    tropicalFruit: 0,
    basaltStone: 0,
    amberResin: 0,
  };
  private hasSpear = false;
  private hasAxe = false;
  private selectedBuild: StructureKind | null = null;
  private buildRotation = 0;
  private buildPreview: THREE.Group | null = null;
  private placedStructures: PlacedStructure[] = [];
  private isRooted = false;
  private isGliding = false;
  private plantClones: PlantCloneNode[] = [];
  private activeCloneId: number | null = null;
  private nextCloneId = 1;
  private selectedPlantSeed: PlantSeedKind = 'sea_moss';
  private plantedFlora: PlantedFloraNode[] = [];
  private society: SocietyState | null = null;
  private population: Record<OrganismFormId, PopulationSlotState>;

  private dev: DevSettings = {
    fly: false,
    noClip: false,
    godMode: false,
    superSpeed: false,
  };
  private devOpen = false;

  private survivalSeconds = 0;
  private bestBiomass = 0;
  private nutrientsEaten = 0;
  private creaturesDefeated = 0;
  private structuresBuilt = 0;
  private deathReason: string | null = null;
  private alertText: string | null = null;
  private alertTimer = 0;

  private dashCooldown = 0;
  private attackCooldown = 0;
  private hitstopTimer = 0;
  private deathBeatTimer = 0;

  private nutrients: NutrientNode[] = [];
  private wildlife: WildlifeActor[] = [];
  private particles: ParticleSlot[] = [];
  private particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;
  private wakes: Array<{ active: boolean; pos: THREE.Vector3; yaw: number; life: number; maxLife: number; scale: number }> = [];
  private wakeMesh: THREE.InstancedMesh;
  private wakeCursor = 0;
  private playerWakeTimer = 0;

  private heldKeys = new Set<string>();
  private justPressed = new Set<string>();
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private frameId = 0;
  private disposed = false;
  private lastTimeMs = performance.now();
  private elapsed = 0;
  private hudTimer = 0;
  private resizeObserver: ResizeObserver;

  constructor(mount: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.mount = mount;
    this.onHudUpdate = onHudUpdate;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(1, mount.clientWidth || window.innerWidth);
    const height = Math.max(1, mount.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x0c425c, 0.009);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x0c425c);

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.15, 950);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(0x6ec9d9, 0x082029, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe9c7, 1.65);
    this.sunLight.position.set(120, 175, 95);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    const d = 160;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x3ba8bd, 0.45);
    rimLight.position.set(-90, 45, -95);
    this.scene.add(rimLight);

    // Subtle GPU-only HDR bloom + vignette + ACES OutputPass (high threshold so sand/coral never glare)
    if (!this.isSoftwareGl) {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
        0.14,
        0.35,
        0.94
      );
      composer.addPass(bloomPass);
      const vignettePass = new ShaderPass(VignetteShader);
      vignettePass.uniforms['offset'].value = 1.08;
      vignettePass.uniforms['darkness'].value = 0.92;
      composer.addPass(vignettePass);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloomPass;
    }

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildWorldEnvironment(this.textures, this.isSoftwareGl);
    this.scene.add(this.world.root);

    this.population = computeDynamicPopulationCapacities(32, {
      microbe_prokaryote: 10,
      microbe_specialized: 6,
      plankton_micro: 6,
      plankton_colonial: 4,
      eukaryote_colonial: 4,
      multi_simple: 4,
      animal_chordate: 4,
      fish_jawed: 4,
      trans_tiktaalik: 3,
      beast_bird: 2,
      beast_dinosaur: 1,
      beast_bear: 1,
      human_primate: 2,
      human_sapiens: 1,
      plant_microbe: 5,
      plant_algae: 4,
      plant_kelp: 3,
      plant_angiosperm: 1,
    });

    this.vitals = this.createFreshVitals('microbe_prokaryote');
    this.playerRig = buildPlayerMorphology('microbe_prokaryote', this.textures, this.isSoftwareGl, this.cellParts);
    const startDef = ORGANISM_DEFINITIONS[this.formId];
    this.playerRig.group.scale.setScalar(startDef.baseStats.scale * this.growthFactor);
    this.playerRoot.add(this.playerRig.group);
    this.playerRoot.position.copy(this.playerPos);
    this.scene.add(this.playerRoot);

    const pGeo = new THREE.SphereGeometry(0.13, 6, 5);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, 180);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < 180; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 1,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _colorA.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Trailing water-wake crescent ripples for Primordial Tidepool swimmers
    const wakeGeo = new THREE.RingGeometry(0.52, 0.68, 20, 1, Math.PI * 0.12, Math.PI * 0.76);
    wakeGeo.rotateX(-Math.PI / 2);
    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0xc2f2fa,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.wakeMesh = new THREE.InstancedMesh(wakeGeo, wakeMat, 72);
    this.wakeMesh.frustumCulled = false;
    for (let i = 0; i < 72; i++) {
      this.wakes.push({
        active: false,
        pos: new THREE.Vector3(),
        yaw: 0,
        life: 0,
        maxLife: 0.85,
        scale: 1,
      });
      _mat4.makeScale(0, 0, 0);
      this.wakeMesh.setMatrixAt(i, _mat4);
    }
    this.wakeMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.wakeMesh);

    this.spawnNutrientsAndResources();
    this.spawnWildlife();
    this.seedAmbientParticles();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(mount);

    document.body.dataset.state = this.phase;
    this.updateAtmosphere(0.016);
    this.updateCamera(0.016);
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.pushHudSnapshot();
    this.scheduleNextTick();
  }

  private createFreshVitals(formId: OrganismFormId, dnaCarry = 0): SurvivalVitals {
    const stats = computeEffectiveStats(formId, this.traits, this.cellParts);
    return {
      health: stats.maxHealth,
      maxHealth: stats.maxHealth,
      energy: stats.maxEnergy,
      maxEnergy: stats.maxEnergy,
      hunger: stats.maxHunger,
      maxHunger: stats.maxHunger,
      oxygen: 100,
      temperature: 25,
      dna: dnaCarry,
      biomass: 10,
    };
  }

  private spawnDroppedMeatChunk(origin: THREE.Vector3, inPetri: boolean) {
    if (!this.meatChunkGeo || !this.meatChunkMat) return;
    const count = 2;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = 0.55 + Math.random() * 0.7;
      const pos = new THREE.Vector3(
        origin.x + Math.cos(a) * dist,
        inPetri ? PETRI_Y + 0.45 : origin.y + 0.25,
        origin.z + Math.sin(a) * dist
      );
      const mesh = new THREE.Mesh(this.meatChunkGeo, this.meatChunkMat);
      mesh.position.copy(pos);
      mesh.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      this.scene.add(mesh);
      this.nutrients.push({
        mesh,
        kind: 'meat_chunk',
        inPetri,
        active: true,
        respawnTimer: 0,
        transient: true,
        basePos: pos.clone(),
        phase: Math.random() * 6.28,
      });
    }
  }

  private spawnNutrientsAndResources() {
    const plantCellGeo = new THREE.SphereGeometry(0.24, 12, 10);
    const mineralGeo = new THREE.DodecahedronGeometry(0.68, 0);
    const sporeGeo = new THREE.IcosahedronGeometry(0.26, 1);
    const dnaGeo = new THREE.OctahedronGeometry(0.35, 0);
    this.meatChunkGeo = new THREE.DodecahedronGeometry(0.26, 1);
    this.meatChunkGeo.scale(1.25, 0.78, 0.92);
    const woodGeo = new THREE.CylinderGeometry(0.14, 0.18, 1.45, 7);
    woodGeo.rotateZ(Math.PI / 2);
    const flintGeo = new THREE.DodecahedronGeometry(0.36, 0);
    const fruitGeo = new THREE.SphereGeometry(0.28, 10, 8);
    const basaltGeo = new THREE.DodecahedronGeometry(0.42, 1);
    const resinGeo = new THREE.OctahedronGeometry(0.32, 1);

    const plantCellMat = new THREE.MeshStandardMaterial({
      color: 0x45d16c,
      emissive: 0x165428,
      emissiveIntensity: 0.34,
      roughness: 0.32,
    });
    const mineralMat = new THREE.MeshStandardMaterial({
      color: 0xaabcc4,
      emissive: 0x223842,
      emissiveIntensity: 0.22,
      roughness: 0.28,
      metalness: 0.16,
    });
    this.meatChunkMat = new THREE.MeshStandardMaterial({
      color: 0xd9433d,
      emissive: 0x5c1410,
      emissiveIntensity: 0.32,
      roughness: 0.36,
    });
    const sporeMat = new THREE.MeshStandardMaterial({
      color: 0xd9ad4e,
      emissive: 0x5c3a08,
      emissiveIntensity: 0.32,
      roughness: 0.3,
    });
    const dnaMat = new THREE.MeshStandardMaterial({
      color: 0x4cc7bd,
      emissive: 0x135952,
      emissiveIntensity: 0.38,
      roughness: 0.24,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x704e30, roughness: 0.88 });
    const flintMat = new THREE.MeshStandardMaterial({ color: 0x5a6269, roughness: 0.45, metalness: 0.18 });
    const fruitMat = new THREE.MeshStandardMaterial({ color: 0xd44b3d, roughness: 0.4 });
    const basaltMat = new THREE.MeshStandardMaterial({ color: 0x353b40, roughness: 0.85 });
    const resinMat = new THREE.MeshStandardMaterial({
      color: 0xd68924,
      emissive: 0x4a2804,
      emissiveIntensity: 0.28,
      roughness: 0.22,
    });

    // A. Deep Primordial Soup Microcosm: Green Plant Cells, Oversized Quartz Minerals, DNA Orbs & Crimson Meat Chunks (PETRI_RADIUS = 110)
    for (let i = 0; i < 155; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 3.0 + ((i * 5.7) % (PETRI_RADIUS - 6));
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = PETRI_Y + 0.45;
      let kind: NutrientNode['kind'] = 'plant_cell';
      let geo: THREE.BufferGeometry = plantCellGeo;
      let mat: THREE.Material = plantCellMat;
      if (i % 6 === 0) {
        kind = 'mineral';
        geo = mineralGeo;
        mat = mineralMat;
      } else if (i % 5 === 0) {
        kind = 'dna';
        geo = dnaGeo;
        mat = dnaMat;
      } else if (i % 11 === 0) {
        kind = 'meat_chunk';
        geo = this.meatChunkGeo;
        mat = this.meatChunkMat;
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      if (kind === 'mineral') {
        const ms = 0.96 + (i % 4) * 0.08;
        mesh.scale.set(ms, ms * 0.82, ms);
      }
      this.scene.add(mesh);
      this.nutrients.push({
        mesh,
        kind,
        inPetri: true,
        active: true,
        respawnTimer: 0,
        basePos: new THREE.Vector3(x, y, z),
        phase: i * 0.7,
      });
    }

    // B. Underwater Plant Cells, Micro-Spores, Meat Chunks & DNA Strands across 560m Multi-Continent Ocean
    for (let i = 0; i < 150; i++) {
      const isDna = i % 4 === 0;
      const isPlant = i % 3 === 1;
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 126 + ((i * 39.7) % 320);
      const x = i < 20 ? 26 + Math.cos(i * 1.35) * (6 + i * 1.5) : Math.cos(ang) * rad;
      const z = i < 20 ? 152 + Math.sin(i * 1.35) * (6 + i * 1.5) : Math.sin(ang) * rad;
      const floorH = groundHeightAt(x, z);
      if (floorH > -1.2) continue;
      const y = Math.min(-1.2, floorH + 1.5 + (i % 5) * 1.25);

      const kind: NutrientNode['kind'] = isDna ? 'dna' : isPlant ? 'plant_cell' : 'spore';
      const mesh = new THREE.Mesh(
        isDna ? dnaGeo : isPlant ? plantCellGeo : sporeGeo,
        isDna ? dnaMat : isPlant ? plantCellMat : sporeMat
      );
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.nutrients.push({
        mesh,
        kind,
        inPetri: false,
        active: true,
        respawnTimer: 0,
        basePos: new THREE.Vector3(x, y, z),
        phase: i * 0.7,
      });
    }

    // C. Three-Continent Gatherables (Central Volcanic, Western Emerald Jungle, Eastern Basalt Highland + Reef Atolls)
    const anchors = [
      { cx: CONTINENT_ANCHORS.centralVolcanic.x, cz: CONTINENT_ANCHORS.centralVolcanic.z, minR: 12, spanR: 108, count: 95 },
      { cx: CONTINENT_ANCHORS.westernJungle.x, cz: CONTINENT_ANCHORS.westernJungle.z, minR: 10, spanR: 92, count: 45 },
      { cx: CONTINENT_ANCHORS.easternBasalt.x, cz: CONTINENT_ANCHORS.easternBasalt.z, minR: 10, spanR: 92, count: 45 },
    ];
    let resIdx = 0;
    for (const band of anchors) {
      for (let j = 0; j < band.count; j++) {
        const ang = (j * 1.91 + resIdx * 0.37) % (Math.PI * 2);
        const rad = band.minR + ((j * 17.3) % band.spanR);
        const x = band.cx + Math.cos(ang) * rad;
        const z = band.cz + Math.sin(ang) * rad;
        const floorH = groundHeightAt(x, z);
        if (floorH < 0.55) continue;

        const bucket = resIdx % 5;
        resIdx++;
        const kind: NutrientNode['kind'] =
          bucket === 0 ? 'driftwood' : bucket === 1 ? 'flint' : bucket === 2 ? 'fruit' : bucket === 3 ? 'basalt' : 'resin';
        const geo =
          kind === 'driftwood'
            ? woodGeo
            : kind === 'flint'
              ? flintGeo
              : kind === 'fruit'
                ? fruitGeo
                : kind === 'basalt'
                  ? basaltGeo
                  : resinGeo;
        const mat =
          kind === 'driftwood'
            ? woodMat
            : kind === 'flint'
              ? flintMat
              : kind === 'fruit'
                ? fruitMat
                : kind === 'basalt'
                  ? basaltMat
                  : resinMat;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, floorH + 0.25, z);
        mesh.rotation.y = ang;
        this.scene.add(mesh);
        this.nutrients.push({
          mesh,
          kind,
          inPetri: false,
          active: true,
          respawnTimer: 0,
          basePos: new THREE.Vector3(x, floorH + 0.25, z),
          phase: resIdx,
        });
      }
    }
  }

  private spawnWildlife() {
    let nextId = 1;
    const addActor = (
      kind: WildlifeKind,
      habitat: WildlifeActor['habitat'],
      x: number,
      y: number,
      z: number,
      scale = 1
    ) => {
      const rig = buildWildlifeMesh(kind);
      rig.group.position.set(x, y, z);
      rig.group.scale.setScalar(scale);
      this.scene.add(rig.group);
      const maxHp =
        kind === 'paramecium' || kind === 'copepod'
          ? 16
          : kind === 'rotifer'
            ? 24
            : kind === 'shore_crab'
              ? 28
              : kind === 'medusa' || kind === 'ammonite'
                ? 44
                : kind === 'monitor_lizard'
                  ? 55
                  : kind === 'viper_eel' || kind === 'angler'
                    ? 70
                    : kind === 'island_boar' || kind === 'reef_shark'
                      ? 95
                      : 280;
      this.wildlife.push({
        id: nextId++,
        kind,
        habitat,
        rig,
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(),
        home: new THREE.Vector3(x, y, z),
        yaw: Math.random() * Math.PI * 2,
        hp: maxHp,
        maxHp,
        state: 'patrol',
        stateTimer: 0,
        cooldown: 0,
        flashTimer: 0,
        lungeDir: new THREE.Vector3(0, 0, -1),
        orbitAngle: Math.random() * Math.PI * 2,
        scale,
      });
    };

    // 1. Primordial Tidepool Micro-Life (Paramecia, Spotted Swimmers, Radiolarian Wheels, Predatory Ciliates across PETRI_RADIUS = 72)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 7 + (i % 5) * 11;
      addActor('paramecium', 'petri', Math.cos(a) * r, PETRI_Y + 0.45, Math.sin(a) * r, 0.98);
    }
    for (let i = 0; i < 9; i++) {
      const a = 0.4 + (i / 9) * Math.PI * 2;
      const r = 11 + (i % 4) * 12;
      addActor('amoeba_blob', 'petri', Math.cos(a) * r, PETRI_Y + 0.45, Math.sin(a) * r, 1.15);
    }
    for (let i = 0; i < 6; i++) {
      const a = 1.1 + (i / 6) * Math.PI * 2;
      const r = 14 + (i % 3) * 14;
      addActor('diatom', 'petri', Math.cos(a) * r, PETRI_Y + 0.45, Math.sin(a) * r, 1.05);
    }
    for (let i = 0; i < 5; i++) {
      const a = 0.7 + (i / 5) * Math.PI * 2;
      addActor('rotifer', 'petri', Math.cos(a) * (18 + (i % 3) * 14), PETRI_Y + 0.45, Math.sin(a) * (18 + (i % 3) * 14), 1.12);
    }

    // 2. Marine Reef & Trench Life
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const rad = 136 + (i % 4) * 22;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = Math.min(-2.2, groundHeightAt(x, z) + 2.6);
      addActor('copepod', 'water', x, y, z, 0.95);
    }

    for (let i = 0; i < 14; i++) {
      const ang = 0.4 + (i / 14) * Math.PI * 2;
      const rad = 148 + (i % 3) * 26;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = Math.min(-3.5, groundHeightAt(x, z) + 3.6);
      addActor('medusa', 'water', x, y, z, 1.05);
    }

    for (let i = 0; i < 8; i++) {
      const ang = 0.25 + (i / 8) * Math.PI * 2;
      const rad = 165 + (i % 2) * 24;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = Math.min(-3.0, groundHeightAt(x, z) + 2.5);
      addActor('ammonite', 'water', x, y, z, 1.15);
    }

    const eelSpots: Array<[number, number]> = [
      [-32, 168],
      [98, 134],
      [-148, 38],
      [114, -148],
      [-112, -142],
      [196, -52],
      [-192, 114],
      [24, 245],
      [220, 62],
      [-76, 210],
    ];
    for (const [ex, ez] of eelSpots) {
      const y = Math.min(-3.2, groundHeightAt(ex, ez) + 2.4);
      addActor('viper_eel', 'water', ex, y, ez, 1.1);
    }

    const sharkSpots: Array<[number, number]> = [
      [148, 42],
      [-144, 68],
      [82, -162],
      [-94, -168],
      [182, -110],
      [48, 224],
    ];
    for (const [sx, sz] of sharkSpots) {
      const y = Math.min(-4.2, groundHeightAt(sx, sz) + 3.6);
      addActor('reef_shark', 'water', sx, y, sz, 1.25);
    }

    const anglerSpots: Array<[number, number]> = [
      [0, -295],
      [285, 65],
      [-285, -80],
      [90, 295],
    ];
    for (const [ax, az] of anglerSpots) {
      const y = Math.min(-16, groundHeightAt(ax, az) + 4.5);
      addActor('angler', 'water', ax, y, az, 1.3);
    }

    // 4 Giant Abyssal Leviathons patrolling outer trenches
    addActor('leviathon', 'water', 0, -18, -280, 1.7);
    addActor('leviathon', 'water', -275, -19, 82, 1.8);
    addActor('leviathon', 'water', 265, -18, 145, 1.65);
    addActor('leviathon', 'water', -110, -19, 275, 1.7);

    // 3. Island Terrestrial Wildlife (Shore Crabs, Island Boars, Monitor Lizards across Main & Outer Islands)
    let placedLand = 0;
    for (let i = 0; i < 420 && placedLand < 28; i++) {
      const ang = (i * 2.399) % (Math.PI * 2);
      const rad = i < 280 ? 18 + ((i * 13.7) % 105) : 140 + ((i * 19.1) % 112);
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const h = groundHeightAt(x, z);
      if (h < 1.0 || h > 28) continue;

      if (h < 3.6 && placedLand % 3 === 0) {
        addActor('shore_crab', 'land', x, h + 0.15, z, 1.15);
      } else if (h >= 3.6 && placedLand % 2 === 0) {
        addActor('island_boar', 'land', x, h + 0.15, z, 1.1);
      } else {
        addActor('monitor_lizard', 'land', x, h + 0.15, z, 1.15);
      }
      placedLand++;
    }
  }

  private seedAmbientParticles() {
    for (let i = 0; i < 90; i++) {
      this.spawnParticle(
        new THREE.Vector3(
          this.playerPos.x + (Math.random() - 0.5) * 28,
          this.playerPos.y + (Math.random() - 0.5) * 3,
          this.playerPos.z + (Math.random() - 0.5) * 28
        ),
        new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.12 + Math.random() * 0.18, (Math.random() - 0.5) * 0.25),
        4 + Math.random() * 4,
        0.48 + Math.random() * 0.35,
        i % 3 === 0 ? 0xe6bf68 : 0x8ad8de
      );
    }
  }

  private spawnParticle(pos: THREE.Vector3, vel: THREE.Vector3, maxLife: number, size: number, hexColor: number) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.life = maxLife;
    p.maxLife = maxLife;
    p.size = size;
    p.color.setHex(hexColor);
  }

  private spawnBurst(origin: THREE.Vector3, count: number, speed: number, hexColor: number, size = 0.85) {
    for (let i = 0; i < count; i++) {
      _vecA
        .set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.spawnParticle(origin, _vecA, 0.45 + Math.random() * 0.45, size, hexColor);
    }
  }

  // Public Lifecycle & Actions called from React UI
  public startGame() {
    this.audio.unlock();
    if (this.phase === 'gameover') {
      this.respawnNextGeneration();
      return;
    }
    this.phase = 'playing';
    this.activeModal = 'none';
    this.audio.setPaused(false);
    this.heldKeys.clear();
    this.justPressed.clear();
    document.body.dataset.state = 'playing';
    this.renderImmediate(true);
    this.pushHudSnapshot();
  }

  private clearPlantColonyState() {
    for (const clone of this.plantClones) {
      this.scene.remove(clone.root);
    }
    this.plantClones = [];
    this.activeCloneId = null;
    this.nextCloneId = 1;
    for (const pf of this.plantedFlora) {
      this.scene.remove(pf.mesh);
    }
    this.plantedFlora = [];
    this.selectedPlantSeed = 'sea_moss';
  }

  private ensurePrimaryPlantClone() {
    if (this.lineage !== 'plant') return;
    if (this.plantClones.length > 0 && this.activeCloneId != null) {
      const active = this.plantClones.find((c) => c.id === this.activeCloneId);
      if (active) {
        active.formId = this.formId;
        active.pos.copy(this.playerPos);
        active.yaw = this.playerYaw;
        active.hp = this.vitals.health;
        active.maxHp = this.vitals.maxHealth;
      }
      return;
    }

    const id = this.nextCloneId++;
    const rig = buildPlayerMorphology(this.formId, this.textures, this.isSoftwareGl, this.cellParts);
    rig.group.scale.setScalar(ORGANISM_DEFINITIONS[this.formId].baseStats.scale);
    const root = new THREE.Group();
    root.add(rig.group);
    root.visible = false; // active clone uses playerRoot
    this.scene.add(root);

    this.plantClones.push({
      id,
      formId: this.formId,
      pos: this.playerPos.clone(),
      yaw: this.playerYaw,
      hp: this.vitals.health,
      maxHp: this.vitals.maxHealth,
      driftVel: new THREE.Vector3(),
      rig,
      root,
    });
    this.activeCloneId = id;
  }

  public budPlantClone(): boolean {
    if (this.phase !== 'playing') return false;
    if (this.lineage !== 'plant') {
      this.setAlert('Only Plant organisms can split wind-carried clones.');
      return false;
    }
    if (this.plantClones.length >= 8) {
      this.setAlert('Colony clone limit reached (8 active plants).');
      return false;
    }
    const cost = 35;
    if (!this.dev.godMode && this.vitals.energy < cost) {
      this.setAlert(`Need ${cost} Energy to bud a wind-carried clone.`);
      return false;
    }

    this.ensurePrimaryPlantClone();
    if (!this.dev.godMode) this.vitals.energy = Math.max(0, this.vitals.energy - cost);

    const windAngle = this.elapsed * 0.14 + this.plantClones.length * 0.85;
    const offX = Math.cos(windAngle) * 3.4;
    const offZ = Math.sin(windAngle) * 3.4;
    const spawnX = THREE.MathUtils.clamp(this.playerPos.x + offX, -(WORLD_RADIUS - 14), WORLD_RADIUS - 14);
    const spawnZ = THREE.MathUtils.clamp(this.playerPos.z + offZ, -(WORLD_RADIUS - 14), WORLD_RADIUS - 14);
    const def = ORGANISM_DEFINITIONS[this.formId];
    const floorY = groundHeightAt(spawnX, spawnZ);
    const spawnY = def.isMicrocosm
      ? PETRI_Y + 0.45
      : def.canLeaveWater && floorY > WATER_LEVEL
        ? floorY + 0.15
        : Math.min(-0.9, Math.max(floorY + 1.0, this.playerPos.y));

    const id = this.nextCloneId++;
    const rig = buildPlayerMorphology(this.formId, this.textures, this.isSoftwareGl, this.cellParts);
    rig.group.scale.setScalar(def.baseStats.scale);
    const root = new THREE.Group();
    root.add(rig.group);
    root.position.set(spawnX, spawnY, spawnZ);
    this.scene.add(root);

    this.plantClones.push({
      id,
      formId: this.formId,
      pos: new THREE.Vector3(spawnX, spawnY, spawnZ),
      yaw: this.playerYaw,
      hp: this.vitals.maxHealth,
      maxHp: this.vitals.maxHealth,
      driftVel: new THREE.Vector3(Math.cos(windAngle) * 2.2, 0, Math.sin(windAngle) * 2.2),
      rig,
      root,
    });

    this.vitals.biomass += 8;
    this.bestBiomass = Math.max(this.bestBiomass, this.vitals.biomass);
    this.audio.playNutrientPickup(true);
    this.spawnBurst(new THREE.Vector3(spawnX, spawnY, spawnZ), 14, 4.2, 0x72e69a, 0.9);
    this.setAlert(`Wind carried Clone #${id} (${def.name})! Press [G] to switch control.`);
    this.renderImmediate(false);
    this.pushHudSnapshot();
    return true;
  }

  public switchToPlantClone(targetId?: number) {
    if (this.lineage !== 'plant' || this.plantClones.length < 2) {
      if (this.lineage === 'plant') {
        this.setAlert('Bud another clone with [V] before switching!');
      }
      return;
    }
    this.ensurePrimaryPlantClone();

    const curIdx = this.plantClones.findIndex((c) => c.id === this.activeCloneId);
    const curClone = curIdx >= 0 ? this.plantClones[curIdx] : this.plantClones[0];
    let nextClone: PlantCloneNode | undefined;
    if (targetId != null) {
      nextClone = this.plantClones.find((c) => c.id === targetId);
    } else {
      nextClone = this.plantClones[(Math.max(0, curIdx) + 1) % this.plantClones.length];
    }
    if (!nextClone || nextClone.id === curClone.id) return;

    curClone.formId = this.formId;
    curClone.pos.copy(this.playerPos);
    curClone.yaw = this.playerYaw;
    curClone.hp = this.vitals.health;
    curClone.maxHp = this.vitals.maxHealth;
    curClone.root.position.copy(curClone.pos);
    curClone.root.rotation.set(0, curClone.yaw, 0);
    curClone.root.visible = true;

    this.activeCloneId = nextClone.id;
    nextClone.root.visible = false;
    const formChanged = this.formId !== nextClone.formId;
    this.formId = nextClone.formId;
    if (formChanged) {
      this.rebuildPlayerMesh();
    }
    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    this.vitals.maxHealth = stats.maxHealth;
    this.vitals.health = Math.max(1, Math.min(stats.maxHealth, nextClone.hp));
    this.vitals.maxEnergy = stats.maxEnergy;
    this.vitals.maxHunger = stats.maxHunger;

    this.playerPos.copy(nextClone.pos);
    this.playerYaw = nextClone.yaw;
    this.playerVel.set(0, 0, 0);
    this.isRooted = false;
    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.rotation.set(0, this.playerYaw, 0, 'YXZ');
    this.wasUnderWater = this.playerPos.y < WATER_LEVEL - 0.15;
    this.snapCameraToPlayer();

    this.audio.playDash();
    this.spawnBurst(this.playerPos, 10, 3.5, 0x8ef2a8, 0.8);
    this.setAlert(`Switched control to Clone #${nextClone.id} (${ORGANISM_DEFINITIONS[this.formId].name})`);
    this.renderImmediate(true);
    this.pushHudSnapshot();
  }

  public selectPlantSeed(seed: PlantSeedKind) {
    if (this.lineage !== 'plant') return;
    const stage = ORGANISM_DEFINITIONS[this.formId].stage;
    if (seed === 'sea_moss' && stage < 3) {
      this.setAlert('Sea Moss unlocks at Wind-Drift Algae (P3).');
      return;
    }
    if (seed === 'kelp_stalk' && stage < 4) {
      this.setAlert('Tall Kelp unlocks at Aquatic Kelp Grove (P4).');
      return;
    }
    if (seed === 'island_flora' && stage < 5) {
      this.setAlert('Island Vegetation unlocks at Coastal Bryophyte Moss (P5).');
      return;
    }
    this.selectedPlantSeed = seed;
    const label = seed === 'sea_moss' ? 'Sea Moss' : seed === 'kelp_stalk' ? 'Tall Kelp' : 'Island Vegetation';
    this.setAlert(`Seed Ready: ${label} — Press [F] to plant`);
    this.pushHudSnapshot();
  }

  public plantFloraAtPlayer(): boolean {
    if (this.phase !== 'playing' || this.lineage !== 'plant') return false;
    const stage = ORGANISM_DEFINITIONS[this.formId].stage;
    let seed = this.selectedPlantSeed;
    if (seed === 'island_flora' && stage < 5) seed = stage >= 4 ? 'kelp_stalk' : 'sea_moss';
    if (seed === 'kelp_stalk' && stage < 4) seed = 'sea_moss';

    if (stage < 3) {
      this.setAlert('Evolve to Wind-Drift Algae (P3) to plant Sea Moss!');
      return false;
    }
    if (this.playerPos.y > 160) {
      this.setAlert('Emerge into the ocean before planting coastal & reef flora.');
      return false;
    }

    const groundY = groundHeightAt(this.playerPos.x, this.playerPos.z);
    if (seed === 'sea_moss' && groundY > 0.35) {
      this.setAlert('Sea Moss must be planted on the seafloor or shallow shoals.');
      return false;
    }
    if (seed === 'kelp_stalk' && groundY > -0.9) {
      this.setAlert('Tall Kelp must be rooted underwater on the reef floor.');
      return false;
    }
    if (seed === 'island_flora' && groundY < 0.35) {
      this.setAlert('Island Vegetation must be planted on dry beaches or continental terrain.');
      return false;
    }
    if (!this.dev.godMode && this.vitals.energy < 12) {
      this.setAlert('Need 12 Energy to plant seeds.');
      return false;
    }

    if (!this.dev.godMode) this.vitals.energy = Math.max(0, this.vitals.energy - 12);
    if (this.plantedFlora.length >= 120) {
      const oldest = this.plantedFlora.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }

    const mesh = buildPlantedFloraGroup(seed);
    mesh.position.set(this.playerPos.x, groundY - 0.05, this.playerPos.z);
    mesh.rotation.y = this.elapsed * 0.7;
    this.scene.add(mesh);
    this.plantedFlora.push({ kind: seed, pos: mesh.position.clone(), mesh });

    this.vitals.dna += 6;
    this.vitals.biomass += 5;
    this.bestBiomass = Math.max(this.bestBiomass, this.vitals.biomass);
    this.audio.playNutrientPickup(false);
    this.spawnBurst(mesh.position, 10, 3.2, 0x5ce07f, 0.8);
    const label = seed === 'sea_moss' ? 'Sea Moss' : seed === 'kelp_stalk' ? 'Tall Kelp' : 'Island Vegetation';
    this.setAlert(`Planted ${label} (+6 DNA, +5 Biomass)!`);
    this.pushHudSnapshot();
    return true;
  }

  public restartFresh() {
    this.audio.unlock();
    this.formId = 'microbe_prokaryote';
    this.lineage = 'undecided';
    this.generation = 1;
    this.traits = [];
    this.cellParts = [];
    this.feeding = {
      plantCellsEaten: 0,
      meatChunksEaten: 0,
      mineralsAbsorbed: 0,
      dnaOrbsCollected: 0,
      stageSurvivalSec: 0,
    };
    this.growthFactor = 0.72;
    this.inventory = { driftwood: 0, flint: 0, kelpFiber: 0, tropicalFruit: 0, basaltStone: 0, amberResin: 0 };
    this.hasSpear = false;
    this.hasAxe = false;
    this.selectedBuild = null;
    this.clearBuildPreview();
    this.clearPlantColonyState();
    this.isRooted = false;
    this.isGliding = false;
    this.society = null;
    this.survivalSeconds = 0;
    this.nutrientsEaten = 0;
    this.creaturesDefeated = 0;
    this.deathReason = null;
    this.playerPos.set(0, PETRI_Y + 0.45, 0);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = Math.PI * 0.78;
    this.lastYaw = this.playerYaw;
    this.turnRateSmoothed = 0;
    this.playerPitch = 0;
    this.playerRoll = 0;
    this.cameraYaw = Math.PI * 0.78;
    this.cameraPitch = 0.42;
    this.petriCamHeight = 26;
    this.wasUnderWater = false;
    this.currentFov = 60;
    this.camera.fov = 60;
    this.camera.updateProjectionMatrix();
    this.rebuildPlayerMesh();
    this.vitals = this.createFreshVitals('microbe_prokaryote', 0);
    this.phase = 'playing';
    this.activeModal = 'none';
    this.audio.setPaused(false);
    this.heldKeys.clear();
    this.snapCameraToPlayer();
    document.body.dataset.state = 'playing';
    this.pushHudSnapshot();
  }

  public respawnNextGeneration() {
    const inherited = resolveLineageInheritanceOnDeath({
      formId: this.formId,
      lineage: this.lineage,
      generation: this.generation,
      traits: this.traits,
      cellParts: this.cellParts,
      population: this.population,
    });
    this.population = inherited.populationAfterDeath;
    this.formId = inherited.respawnFormId;
    this.generation = inherited.nextGeneration;
    this.traits = inherited.inheritedTraits;
    this.cellParts = inherited.inheritedCellParts;
    this.deathReason = null;

    this.placePlayerInHabitat(this.formId);
    this.vitals = this.createFreshVitals(this.formId, Math.round(this.vitals.dna * 0.5));
    this.phase = 'playing';
    this.activeModal = 'none';
    this.audio.setPaused(false);
    document.body.dataset.state = 'playing';
    this.setAlert(`Generation ${this.generation} inherited ${ORGANISM_DEFINITIONS[this.formId].name} lineage`);
    this.pushHudSnapshot();
  }

  private findMainIslandBeach(): THREE.Vector3 {
    for (let rad = 138; rad >= 72; rad -= 2) {
      const tx = Math.cos(1.18) * rad;
      const tz = Math.sin(1.18) * rad;
      const th = groundHeightAt(tx, tz);
      if (th >= 1.4 && th <= 3.6) {
        return new THREE.Vector3(tx, th + 0.28, tz);
      }
    }
    return new THREE.Vector3(42, Math.max(1.6, groundHeightAt(42, 92) + 0.28), 92);
  }

  private snapCameraToPlayer() {
    if (this.playerPos.y > 160) {
      this.camPos.set(this.playerPos.x, PETRI_Y + this.petriCamHeight, this.playerPos.z + 0.02);
      this.camLook.set(this.playerPos.x, PETRI_Y, this.playerPos.z);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    const horizDist = Math.cos(this.cameraPitch) * this.camDistance;
    const vertDist = Math.sin(this.cameraPitch) * this.camDistance + 0.9;
    this.camPos.set(
      this.playerPos.x + Math.sin(this.cameraYaw) * horizDist,
      this.playerPos.y + vertDist,
      this.playerPos.z + Math.cos(this.cameraYaw) * horizDist
    );
    if (!this.dev.noClip && this.playerPos.y < 160) {
      const floorAtCam = groundHeightAt(this.camPos.x, this.camPos.z);
      if (this.camPos.y < floorAtCam + 1.0) this.camPos.y = floorAtCam + 1.0;
    }
    this.camLook.set(this.playerPos.x, this.playerPos.y + 0.5, this.playerPos.z);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private placePlayerInHabitat(formId: OrganismFormId) {
    const def = ORGANISM_DEFINITIONS[formId];
    if (def.isMicrocosm) {
      this.playerPos.set(0, PETRI_Y + 0.45, 0);
      this.petriCamHeight = 25;
    } else if (def.canLeaveWater) {
      this.playerPos.copy(this.findMainIslandBeach());
      this.cameraYaw = Math.atan2(this.playerPos.x - 16, this.playerPos.z + 22);
      this.playerYaw = this.cameraYaw;
      this.cameraPitch = 0.22;
    } else {
      this.playerPos.set(26, def.maxDepthMeters != null ? -4.2 : -6.5, 146);
      this.cameraYaw = Math.PI * 0.85;
      this.playerYaw = this.cameraYaw;
      this.cameraPitch = 0.22;
    }
    this.playerVel.set(0, 0, 0);
    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.rotation.set(0, this.playerYaw, 0, 'YXZ');
    this.wasUnderWater = this.playerPos.y < WATER_LEVEL - 0.15;
    this.snapCameraToPlayer();
  }

  public openModal(modal: ModalPanel) {
    if (this.phase === 'title' || this.phase === 'gameover') return;
    this.activeModal = modal;
    this.phase = modal === 'none' ? 'playing' : 'paused';
    this.audio.setPaused(this.phase === 'paused');
    if (this.phase === 'paused') {
      document.exitPointerLock?.();
    }
    this.heldKeys.clear();
    this.justPressed.clear();
    this.dragging = false;
    document.body.dataset.state = this.phase;
    this.pushHudSnapshot();
  }

  public openCellEditor() {
    if (this.phase === 'playing') {
      this.audio.playNutrientPickup(true);
      this.openModal('cell_editor');
    } else if (this.activeModal === 'cell_editor') {
      this.openModal('none');
    }
  }

  public equipCellPart(partId: CellPartId): { ok: boolean; reason?: string } {
    const part = CELL_PARTS[partId];
    if (!part) return { ok: false, reason: 'Unknown cell part.' };
    if (this.cellParts.includes(partId)) {
      return { ok: false, reason: 'Already attached to organism.' };
    }
    const era = ORGANISM_DEFINITIONS[this.formId].era;
    if (era < part.minEra) {
      this.setAlert(`Requires Era ${part.minEra} to unlock ${part.name}.`);
      return { ok: false, reason: `Requires Era ${part.minEra}.` };
    }
    if (!this.dev.godMode && this.vitals.dna < part.dnaCost) {
      this.setAlert(`Need ${part.dnaCost} DNA for ${part.name}.`);
      return { ok: false, reason: 'Insufficient DNA.' };
    }

    if (!this.dev.godMode) {
      this.vitals.dna -= part.dnaCost;
    }
    this.cellParts = applyCellPartSelection(this.cellParts, partId);
    this.rebuildPlayerMesh();

    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    this.vitals.maxHealth = stats.maxHealth;
    this.vitals.health = Math.min(stats.maxHealth, this.vitals.health + 14);
    this.vitals.maxEnergy = stats.maxEnergy;
    this.vitals.energy = Math.min(stats.maxEnergy, this.vitals.energy + 18);
    this.vitals.biomass += 6;
    this.bestBiomass = Math.max(this.bestBiomass, this.vitals.biomass);

    this.audio.playEvolution();
    this.spawnBurst(this.playerPos, 14, 4.2, 0x5ff5e6, 0.85);
    const activeDiet = resolveActiveDiet(ORGANISM_DEFINITIONS[this.formId].diet, this.cellParts);
    const dietText =
      activeDiet === 'chemosynthetic'
        ? 'Minerals'
        : activeDiet === 'photosynthetic'
          ? 'Sunlight & Plants'
          : activeDiet === 'herbivore'
            ? 'Plants Only'
            : activeDiet === 'carnivore'
              ? 'Meat & Prey'
              : 'Plants & Meat';
    this.setAlert(`Added ${part.name} (Diet: ${dietText})`);
    this.renderImmediate(false);
    this.pushHudSnapshot();
    return { ok: true };
  }

  public triggerDash() {
    if (this.phase === 'playing') this.queuedDash = true;
  }

  public triggerPrimaryAction() {
    if (this.phase === 'playing') this.queuedStrike = true;
  }

  public triggerEatOrGather() {
    if (this.phase === 'playing') this.queuedGather = true;
  }

  public toggleMute(): boolean {
    this.audio.setMuted(!this.audio.muted);
    this.pushHudSnapshot();
    return this.audio.muted;
  }

  // === DEVELOPER MENU API ===
  public toggleDevPanel() {
    this.devOpen = !this.devOpen;
    if (this.devOpen) {
      document.exitPointerLock?.();
      this.dragging = false;
      this.heldKeys.clear();
    }
    this.pushHudSnapshot();
  }

  public setDevSetting(key: keyof DevSettings, value: boolean) {
    this.dev[key] = value;
    this.setAlert(`DEV: ${key} ${value ? 'ENABLED' : 'disabled'}`);
    this.pushHudSnapshot();
  }

  public devSkipToForm(targetForm: OrganismFormId) {
    const def = ORGANISM_DEFINITIONS[targetForm];
    const wasMicro = ORGANISM_DEFINITIONS[this.formId].isMicrocosm;
    const prevSlot = this.population[this.formId];
    if (prevSlot && prevSlot.occupied > 0) prevSlot.occupied -= 1;
    const nextSlot = this.population[targetForm];
    if (nextSlot && nextSlot.occupied < nextSlot.capacity) nextSlot.occupied += 1;

    if (def.lineage !== 'plant') {
      this.clearPlantColonyState();
    }

    this.formId = targetForm;
    this.lineage = def.lineage;
    this.isRooted = false;
    this.growthFactor = 1.0;
    this.rebuildPlayerMesh();

    if (
      def.isMicrocosm ||
      wasMicro ||
      (!def.canLeaveWater && this.playerPos.y > WATER_LEVEL) ||
      this.playerPos.y > 160
    ) {
      this.placePlayerInHabitat(targetForm);
    }

    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    this.vitals.maxHealth = stats.maxHealth;
    this.vitals.health = stats.maxHealth;
    this.vitals.maxEnergy = stats.maxEnergy;
    this.vitals.energy = stats.maxEnergy;
    this.vitals.maxHunger = stats.maxHunger;
    this.vitals.hunger = stats.maxHunger;

    if (this.lineage === 'plant') {
      this.ensurePrimaryPlantClone();
      if (def.stage >= 5) this.selectedPlantSeed = 'island_flora';
      else if (def.stage >= 4) this.selectedPlantSeed = 'kelp_stalk';
      else this.selectedPlantSeed = 'sea_moss';
    }

    this.audio.playEvolution();
    this.spawnBurst(this.playerPos, 20, 5.0, 0xe8a838, 1.1);
    this.setAlert(`DEV Skipped to ${def.name} (${def.stageCode})`);
    this.renderImmediate(true);
    this.pushHudSnapshot();
  }

  public devGrantResources() {
    this.vitals.dna += 150;
    this.vitals.biomass += 80;
    this.bestBiomass = Math.max(this.bestBiomass, this.vitals.biomass);
    this.vitals.health = this.vitals.maxHealth;
    this.vitals.energy = this.vitals.maxEnergy;
    this.vitals.hunger = this.vitals.maxHunger;
    this.vitals.oxygen = 100;
    this.inventory = {
      driftwood: this.inventory.driftwood + 25,
      flint: this.inventory.flint + 25,
      kelpFiber: this.inventory.kelpFiber + 25,
      tropicalFruit: this.inventory.tropicalFruit + 25,
      basaltStone: this.inventory.basaltStone + 25,
      amberResin: this.inventory.amberResin + 25,
    };
    this.audio.playNutrientPickup(true);
    this.setAlert('DEV: +150 DNA, +80 Size, +25 All Materials');
    this.pushHudSnapshot();
  }

  public devTeleport(spot: TeleportSpot) {
    this.playerVel.set(0, 0, 0);
    if (spot === 'petri_dish') {
      this.playerPos.set(0, PETRI_Y + 0.45, 0);
      this.cameraYaw = Math.PI * 0.78;
      this.cameraPitch = 0.42;
    } else if (spot === 'coral_canyon') {
      this.playerPos.set(26, -7.5, 152);
      this.cameraYaw = Math.PI * 0.85;
      this.cameraPitch = 0.22;
    } else if (spot === 'main_beach') {
      this.playerPos.copy(this.findMainIslandBeach());
      this.cameraYaw = Math.atan2(this.playerPos.x - 16, this.playerPos.z + 22);
      this.playerYaw = this.cameraYaw;
      this.cameraPitch = 0.2;
    } else if (spot === 'jungle_plateau') {
      const y = groundHeightAt(-48, 30) + 0.5;
      this.playerPos.set(-48, y, 30);
      this.cameraYaw = Math.atan2(-48 - 16, 30 + 22);
      this.playerYaw = this.cameraYaw;
    } else if (spot === 'volcanic_spire') {
      const y = groundHeightAt(16, -22) + 0.8;
      this.playerPos.set(16, y, -22);
    } else if (spot === 'western_jungle') {
      const y = groundHeightAt(CONTINENT_ANCHORS.westernJungle.x, CONTINENT_ANCHORS.westernJungle.z) + 0.6;
      this.playerPos.set(CONTINENT_ANCHORS.westernJungle.x, y, CONTINENT_ANCHORS.westernJungle.z);
      this.cameraYaw = Math.atan2(CONTINENT_ANCHORS.westernJungle.x, CONTINENT_ANCHORS.westernJungle.z);
      this.playerYaw = this.cameraYaw;
    } else if (spot === 'eastern_basalt') {
      const y = groundHeightAt(CONTINENT_ANCHORS.easternBasalt.x, CONTINENT_ANCHORS.easternBasalt.z) + 0.6;
      this.playerPos.set(CONTINENT_ANCHORS.easternBasalt.x, y, CONTINENT_ANCHORS.easternBasalt.z);
      this.cameraYaw = Math.atan2(CONTINENT_ANCHORS.easternBasalt.x, CONTINENT_ANCHORS.easternBasalt.z);
      this.playerYaw = this.cameraYaw;
    } else if (spot === 'abyssal_trench') {
      this.playerPos.set(CONTINENT_ANCHORS.abyssalTrench.x, -18, CONTINENT_ANCHORS.abyssalTrench.z);
    }
    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.rotation.set(0, this.playerYaw, 0, 'YXZ');
    this.wasUnderWater = this.playerPos.y < WATER_LEVEL - 0.15;
    this.updateAtmosphere(0.5);
    this.snapCameraToPlayer();
    this.renderImmediate(true);
    this.setAlert(`DEV Teleported to ${spot.replace(/_/g, ' ')}`);
    this.pushHudSnapshot();
  }

  public evolveTo(targetForm: OrganismFormId): { ok: boolean; reason?: string } {
    const check = evaluateEvolutionEligibility({
      currentForm: this.formId,
      targetForm,
      dna: this.vitals.dna,
      biomass: this.vitals.biomass,
      feeding: this.feeding,
      creaturesDefeated: this.creaturesDefeated,
      cellParts: this.cellParts,
      playerY: this.playerPos.y,
      population: this.population,
    });
    if (!check.ok) {
      this.setAlert(check.reason ?? 'Cannot evolve yet.');
      return { ok: false, reason: check.reason };
    }

    const wasMicro = ORGANISM_DEFINITIONS[this.formId].isMicrocosm;
    const targetDef = ORGANISM_DEFINITIONS[targetForm];
    const prevSlot = this.population[this.formId];
    if (prevSlot && prevSlot.occupied > 0) prevSlot.occupied -= 1;
    const nextSlot = this.population[targetForm];
    if (nextSlot) nextSlot.occupied += 1;

    this.vitals.dna -= targetDef.dnaRequirement;
    this.formId = targetForm;
    this.lineage = targetDef.lineage;
    this.isRooted = false;
    this.growthFactor = 0.78;
    this.feeding.stageSurvivalSec = 0;
    this.rebuildPlayerMesh();

    // Emerging from the 2D Primordial Soup Microcosm into the 3D Ocean Coral Canyon!
    if (wasMicro && !targetDef.isMicrocosm) {
      this.placePlayerInHabitat(targetForm);
    }

    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    this.vitals.maxHealth = stats.maxHealth;
    this.vitals.health = stats.maxHealth;
    this.vitals.maxEnergy = stats.maxEnergy;
    this.vitals.energy = stats.maxEnergy;
    this.vitals.maxHunger = stats.maxHunger;
    this.vitals.hunger = Math.max(this.vitals.hunger, stats.maxHunger * 0.85);
    this.vitals.biomass += 22;
    this.bestBiomass = Math.max(this.bestBiomass, this.vitals.biomass);

    if (this.lineage === 'plant') {
      this.ensurePrimaryPlantClone();
      if (targetDef.stage >= 5) this.selectedPlantSeed = 'island_flora';
      else if (targetDef.stage >= 4) this.selectedPlantSeed = 'kelp_stalk';
      else this.selectedPlantSeed = 'sea_moss';
    }

    this.audio.playEvolution();
    this.spawnBurst(this.playerPos, 24, 5.5, 0xe8a838, 1.2);
    this.setAlert(
      wasMicro && !targetDef.isMicrocosm
        ? `Evolved into ${targetDef.name} — Emerged into the 3D Coral Ocean!`
        : targetForm === 'trans_tiktaalik'
          ? `Evolved into ${targetDef.name} — Deep Seas (>7.5m) Now Locked!`
          : `Evolved into ${targetDef.name} (${targetDef.stageCode})!`
    );
    this.openModal('none');
    this.renderImmediate(true);
    return { ok: true };
  }

  public unlockTrait(traitId: string): { ok: boolean; reason?: string } {
    if (this.traits.includes(traitId)) {
      return { ok: false, reason: 'Trait already active in genome.' };
    }
    const trait = GENETIC_TRAITS.find((t) => t.id === traitId);
    if (!trait) return { ok: false, reason: 'Unknown trait.' };
    if (this.vitals.dna < trait.dnaCost) {
      this.setAlert(`Need ${trait.dnaCost} DNA for ${trait.name}.`);
      return { ok: false, reason: 'Insufficient DNA.' };
    }

    this.vitals.dna -= trait.dnaCost;
    this.traits.push(traitId);
    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    this.vitals.maxHealth = stats.maxHealth;
    this.vitals.health = Math.min(stats.maxHealth, this.vitals.health + 15);
    this.vitals.maxEnergy = stats.maxEnergy;
    this.audio.playNutrientPickup(true);
    this.setAlert(`Unlocked ${trait.name}`);
    this.pushHudSnapshot();
    return { ok: true };
  }

  public craftRecipe(recipeId: string): boolean {
    const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    if (recipe.requiredLineage !== 'any' && recipe.requiredLineage !== this.lineage) {
      this.setAlert(`Requires ${recipe.requiredLineage} lineage.`);
      return false;
    }
    if (!canAffordRecipe(this.inventory, recipe)) {
      this.setAlert('Need more gathered materials.');
      return false;
    }

    this.inventory = deductRecipeCost(this.inventory, recipe);
    if (recipe.resultType === 'tool_spear') {
      this.hasSpear = true;
      this.audio.playEvolution();
      this.setAlert('Crafted Flint Spear! Click or [J] to strike.');
    } else if (recipe.resultType === 'tool_axe') {
      this.hasAxe = true;
      this.audio.playEvolution();
      this.setAlert('Crafted Basalt Cleaver Axe! +24 Cleave & +1 Land Gather.');
    } else if (recipe.resultType === 'consumable_ration') {
      this.vitals.hunger = Math.min(this.vitals.maxHunger, this.vitals.hunger + 40);
      this.vitals.health = Math.min(this.vitals.maxHealth, this.vitals.health + 22);
      this.audio.playNutrientPickup(true);
      this.setAlert('Consumed Berry & Kelp Ration.');
    } else if (recipe.resultType === 'consumable_salve') {
      this.vitals.health = Math.min(this.vitals.maxHealth, this.vitals.health + 60);
      this.vitals.energy = Math.min(this.vitals.maxEnergy, this.vitals.energy + 35);
      this.vitals.oxygen = Math.min(100, this.vitals.oxygen + 20);
      this.audio.playNutrientPickup(true);
      this.setAlert('Applied Amber Resin Salve.');
    } else {
      this.selectBuildPiece(recipe.resultType);
      this.openModal('none');
      this.setAlert(`Placement Ready: Click or [F] to place ${recipe.name}, [T] to rotate.`);
    }
    this.pushHudSnapshot();
    return true;
  }

  public formSociety(name: string) {
    const clean = name.trim().slice(0, 24) || 'Genesis Pact';
    const kind: SocietyState['kind'] =
      this.lineage === 'animal' ? 'Pack' : this.lineage === 'plant' ? 'Colony' : 'Clan';
    this.society = {
      id: `soc-${Date.now()}`,
      name: clean,
      kind,
      leaderName: `Gen-${this.generation} Founder`,
      memberCount: 1,
      territoryMarkers: this.placedStructures.filter((s) => s.kind === 'territory_marker').length,
      allianceName: null,
    };
    this.audio.playEvolution();
    this.setAlert(`Founded ${kind}: ${clean}`);
    this.pushHudSnapshot();
  }

  public returnToTitle() {
    this.phase = 'title';
    this.activeModal = 'none';
    this.audio.setPaused(false);
    document.body.dataset.state = 'title';
    this.pushHudSnapshot();
  }

  private rebuildPlayerMesh() {
    this.playerRoot.remove(this.playerRig.group);
    this.playerRig = buildPlayerMorphology(this.formId, this.textures, this.isSoftwareGl, this.cellParts);
    const def = ORGANISM_DEFINITIONS[this.formId];
    const scale = def.baseStats.scale * (def.isMicrocosm ? this.growthFactor : 1);
    this.playerRig.group.scale.setScalar(scale);
    this.playerRoot.add(this.playerRig.group);
  }

  private renderImmediate(snapCamera: boolean) {
    if (this.disposed) return;
    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.rotation.set(0, this.playerYaw, 0, 'YXZ');
    this.updateAtmosphere(0.05);
    if (snapCamera) {
      this.snapCameraToPlayer();
    } else {
      this.updateCamera(0.016);
    }
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private selectBuildPiece(kind: StructureKind | null) {
    this.selectedBuild = kind;
    this.clearBuildPreview();
    if (!kind) return;
    this.buildPreview = this.createStructureMesh(kind, true);
    this.scene.add(this.buildPreview);
  }

  private clearBuildPreview() {
    if (this.buildPreview) {
      this.scene.remove(this.buildPreview);
      this.buildPreview = null;
    }
  }

  private createStructureMesh(kind: StructureKind, isPreview: boolean): THREE.Group {
    const g = new THREE.Group();
    const matWood = new THREE.MeshStandardMaterial({
      color: kind === 'spore_node' || kind === 'bloom_spire' ? 0x3b7a4a : kind === 'stone_hearth' || kind === 'brazier' ? 0x43494f : 0x7a5634,
      roughness: 0.82,
      transparent: isPreview,
      opacity: isPreview ? 0.55 : 1,
    });
    const matAccent = new THREE.MeshStandardMaterial({
      color:
        kind === 'spore_node' || kind === 'bloom_spire'
          ? 0xe8b84b
          : kind === 'campfire' || kind === 'stone_hearth' || kind === 'brazier'
            ? 0xeb6a24
            : 0x4d3520,
      emissive:
        kind === 'spore_node' || kind === 'bloom_spire'
          ? 0x6b4d0c
          : kind === 'campfire' || kind === 'stone_hearth' || kind === 'brazier'
            ? 0x992e08
            : 0x000000,
      emissiveIntensity: kind === 'campfire' || kind === 'stone_hearth' || kind === 'brazier' || kind === 'spore_node' || kind === 'bloom_spire' ? 0.55 : 0,
      roughness: 0.55,
      transparent: isPreview,
      opacity: isPreview ? 0.55 : 1,
    });

    if (kind === 'foundation') {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.35, 3.6), matWood);
      deck.position.y = 0.18;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.14, 3.75), matAccent);
      trim.position.y = 0.08;
      g.add(deck, trim);
    } else if (kind === 'wall') {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.5, 0.34), matWood);
      wall.position.y = 1.25;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.25, 0.44), matAccent);
      beam.position.y = 2.45;
      g.add(wall, beam);
    } else if (kind === 'thatch_roof') {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.35, 4), matWood);
      roof.position.y = 2.65;
      roof.rotation.y = Math.PI / 4;
      for (const [px, pz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 6), matAccent);
        post.position.set(px, 1.1, pz);
        g.add(post);
      }
      g.add(roof);
    } else if (kind === 'watchtower') {
      for (const [px, pz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 5.4, 7), matAccent);
        post.position.set(px, 2.7, pz);
        g.add(post);
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.28, 3.1), matWood);
      deck.position.y = 4.4;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.7, 3.15), matAccent);
      rail.position.y = 4.85;
      g.add(deck, rail);
    } else if (kind === 'storage_crate') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.1), matWood);
      box.position.y = 0.55;
      const strap = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.18, 1.16), matAccent);
      strap.position.y = 0.72;
      g.add(box, strap);
    } else if (kind === 'stone_hearth') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.3, 0.65, 8), matWood);
      base.position.y = 0.32;
      const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 1.6, 8), matWood);
      hood.position.y = 1.4;
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 6), matAccent);
      fire.position.y = 0.85;
      g.add(base, hood, fire);
    } else if (kind === 'campfire') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), matWood);
        stone.position.set(Math.cos(a) * 0.65, 0.18, Math.sin(a) * 0.65);
        g.add(stone);
      }
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 6), matAccent);
      flame.position.y = 0.45;
      g.add(flame);
    } else if (kind === 'brazier') {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.2, 8), matWood);
      pillar.position.y = 1.1;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.3, 0.4, 8), matWood);
      bowl.position.y = 2.25;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.95, 6), matAccent);
      flame.position.y = 2.65;
      g.add(pillar, bowl, flame);
    } else if (kind === 'spore_node') {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 1.5, 8), matWood);
      stalk.position.y = 0.75;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), matAccent);
      bulb.position.y = 1.65;
      g.add(stalk, bulb);
    } else if (kind === 'bloom_spire') {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.55, 3.6, 9), matWood);
      stalk.position.y = 1.8;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 10), matAccent);
      crown.position.y = 3.8;
      g.add(stalk, crown);
    } else {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 2.6, 8), matWood);
      post.position.y = 1.3;
      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), matAccent);
      crest.position.y = 2.7;
      g.add(post, crest);
    }

    return g;
  }

  private setAlert(msg: string) {
    this.alertText = msg;
    this.alertTimer = 3.2;
  }

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'F9' || e.code === 'Backquote') {
      e.preventDefault();
      this.toggleDevPanel();
      return;
    }

    if (e.code === 'Tab') {
      e.preventDefault();
      if (this.phase === 'playing') this.openModal('evolution');
      else if (this.activeModal === 'evolution') this.openModal('none');
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.devOpen) {
        this.devOpen = false;
        this.pushHudSnapshot();
        return;
      }
      if (this.phase === 'playing') this.openModal('pause');
      else if (this.phase === 'paused') this.openModal('none');
      return;
    }

    if (e.code === 'KeyK') {
      this.openCellEditor();
      return;
    }

    if (e.code === 'KeyB') {
      if (this.phase === 'playing') this.openModal('crafting');
      else if (this.activeModal === 'crafting') this.openModal('none');
      return;
    }

    if (e.code === 'KeyC') {
      if (this.phase === 'playing') this.openModal('society');
      else if (this.activeModal === 'society') this.openModal('none');
      return;
    }

    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (this.phase !== 'playing') return;

    if (!this.heldKeys.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.heldKeys.add(e.code);

    if (e.code === 'Space') {
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private onWindowBlur = () => {
    this.heldKeys.clear();
    this.justPressed.clear();
    this.dragging = false;
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.heldKeys.clear();
      this.justPressed.clear();
      this.dragging = false;
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing' || this.devOpen) return;
    this.audio.unlock();
    const inPetri = this.playerPos.y > 160;
    if (e.button === 0) {
      if (this.selectedBuild && this.buildPreview) {
        this.placeSelectedStructure();
        return;
      }
      if (inPetri) return;
      this.dragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (document.pointerLockElement !== this.renderer.domElement) {
        try {
          this.renderer.domElement.requestPointerLock?.();
        } catch {
          // Fallback to drag-look
        }
      }
    } else if (e.button === 2) {
      this.justPressed.add('KeyJ');
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.phase !== 'playing' || this.devOpen || this.playerPos.y > 160) return;
    const isLocked = document.pointerLockElement === this.renderer.domElement;
    if (!isLocked && !this.dragging) return;

    const dx = isLocked ? e.movementX : e.clientX - this.lastPointerX;
    const dy = isLocked ? e.movementY : e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.cameraYaw -= dx * 0.0045;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * 0.004, -0.58, 0.96);
  };

  private onPointerUp = () => {
    this.dragging = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.playerPos.y > 160) {
      this.petriCamHeight = THREE.MathUtils.clamp(this.petriCamHeight + e.deltaY * 0.015, 14, 42);
    } else {
      this.camDistance = THREE.MathUtils.clamp(this.camDistance + e.deltaY * 0.01, 4.0, 24);
    }
  };

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(1, this.mount.clientWidth || window.innerWidth);
    const height = Math.max(1, this.mount.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
    }
    this.renderImmediate(false);
  }

  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick();
      });
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick() {
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    if (this.alertTimer > 0) {
      this.alertTimer -= dt;
      if (this.alertTimer <= 0) this.alertText = null;
    }

    this.world.update(this.elapsed);

    if (this.phase === 'title') {
      this.updateTitleShowcase(dt);
    } else if (this.phase === 'playing') {
      if (this.deathBeatTimer > 0) {
        this.deathBeatTimer -= dt;
        if (this.deathBeatTimer <= 0) {
          this.phase = 'gameover';
          document.body.dataset.state = 'gameover';
          this.pushHudSnapshot();
        }
      } else if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.stepGameplay(dt);
      }
    }

    this.updateAtmosphere(dt);
    this.updateParticles(dt);
    this.updateWakes(dt);
    this.updateCamera(dt);
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.pushHudSnapshot();
    }

    this.justPressed.clear();
    this.scheduleNextTick();
  }

  private updateTitleShowcase(dt: number) {
    // Live Deep Primordial Soup microscope pan framing the Primitive Prokaryote
    this.playerPos.set(
      Math.sin(this.elapsed * 0.35) * 1.6,
      PETRI_Y + 0.45,
      Math.cos(this.elapsed * 0.28) * 1.4
    );
    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.rotation.set(0, Math.PI * 0.78 + Math.sin(this.elapsed * 0.25) * 0.35, 0);
    this.playerRig.animate(this.elapsed, 2.0, false, false, false, 0.25);
    this.world.updateMicrocosmParallax(this.elapsed, this.camera.position.x, this.camera.position.z, 0.05);
    this.stepWildlife(dt, false);
  }

  private stepPlantClonesAndWind(dt: number) {
    if (this.lineage !== 'plant' || this.plantClones.length === 0) return;
    const windX = Math.cos(this.elapsed * 0.14) * 1.25;
    const windZ = Math.sin(this.elapsed * 0.11) * 1.05;

    for (const clone of this.plantClones) {
      if (clone.id === this.activeCloneId) {
        clone.pos.copy(this.playerPos);
        clone.yaw = this.playerYaw;
        clone.hp = this.vitals.health;
        clone.maxHp = this.vitals.maxHealth;
        clone.formId = this.formId;
        continue;
      }

      const cDef = ORGANISM_DEFINITIONS[clone.formId];
      // Aquatic algae & seed-cores drift gently with wind & currents
      if (!cDef.canLeaveWater) {
        clone.driftVel.x = THREE.MathUtils.lerp(clone.driftVel.x, windX, 1 - Math.exp(-1.5 * dt));
        clone.driftVel.z = THREE.MathUtils.lerp(clone.driftVel.z, windZ, 1 - Math.exp(-1.5 * dt));
        clone.pos.x += clone.driftVel.x * dt;
        clone.pos.z += clone.driftVel.z * dt;
        if (cDef.isMicrocosm) {
          const mr = Math.hypot(clone.pos.x, clone.pos.z);
          if (mr > PETRI_RADIUS - 3) {
            const k = (PETRI_RADIUS - 3) / mr;
            clone.pos.x *= k;
            clone.pos.z *= k;
          }
          clone.pos.y = PETRI_Y + 0.45;
        } else {
          const r = Math.hypot(clone.pos.x, clone.pos.z);
          if (r > WORLD_RADIUS - 14) {
            const k = (WORLD_RADIUS - 14) / r;
            clone.pos.x *= k;
            clone.pos.z *= k;
          }
          const fY = groundHeightAt(clone.pos.x, clone.pos.z);
          clone.pos.y = Math.min(-0.85, Math.max(fY + 0.9, clone.pos.y));
        }
      }

      clone.root.position.copy(clone.pos);
      clone.root.rotation.set(0, clone.yaw, 0);
      clone.rig.animate(this.elapsed + clone.id, 1.5, false, false, false, 0);

      // Each living colony clone trickles passive solar DNA
      this.vitals.dna += 0.18 * dt;
    }
  }

  private stepGameplay(dt: number) {
    this.survivalSeconds += dt;
    this.feeding.stageSurvivalSec += dt;
    const def = ORGANISM_DEFINITIONS[this.formId];
    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    const inPetri = this.playerPos.y > 160;
    const floorY = inPetri ? PETRI_Y : groundHeightAt(this.playerPos.x, this.playerPos.z);
    const isUnderWater = !inPetri && this.playerPos.y < WATER_LEVEL - 0.15;

    if (!inPetri && !this.dev.fly && this.wasUnderWater !== isUnderWater) {
      this.wasUnderWater = isUnderWater;
      this.spawnBurst(this.playerPos, 16, 5.2, 0xc8eef7, 0.85);
      this.audio.playStrike(false);
    }

    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    // Physical Growth Scaling in the Primordial Soup Microcosm
    if (def.isMicrocosm) {
      const targetGrowth = THREE.MathUtils.clamp(
        0.72 + Math.min(0.46, (this.vitals.biomass / Math.max(24, def.dnaRequirement + 24)) * 0.42),
        0.72,
        1.18
      );
      this.growthFactor = THREE.MathUtils.lerp(this.growthFactor, targetGrowth, 1 - Math.exp(-3 * dt));
      this.playerRig.group.scale.setScalar(def.baseStats.scale * this.growthFactor);
    }

    // Plant RTS Clone & Seed Keys
    if (this.lineage === 'plant') {
      this.ensurePrimaryPlantClone();
      if (this.justPressed.has('KeyV')) this.budPlantClone();
      if (this.justPressed.has('KeyG')) this.switchToPlantClone();
      if (this.justPressed.has('Digit1')) this.selectPlantSeed('sea_moss');
      if (this.justPressed.has('Digit2')) this.selectPlantSeed('kelp_stalk');
      if (this.justPressed.has('Digit3')) this.selectPlantSeed('island_flora');
    }

    if (def.canRoot && this.justPressed.has('KeyR')) {
      this.isRooted = !this.isRooted;
      this.audio.playNutrientPickup(false);
      this.setAlert(this.isRooted ? 'Root network anchored — absorbing nutrients & sunlight' : 'Roots retracted');
    }

    if (this.selectedBuild && this.justPressed.has('KeyT')) {
      this.buildRotation += Math.PI / 4;
    }

    const gatherTrigger = this.justPressed.has('KeyF') || this.queuedGather;
    this.queuedGather = false;
    if (gatherTrigger) {
      if (this.selectedBuild) {
        this.placeSelectedStructure();
      } else if (this.lineage === 'plant') {
        this.plantFloraAtPlayer();
      } else {
        this.tryGatherNearby();
      }
    }

    const strikeTrigger = this.justPressed.has('KeyJ') || this.queuedStrike;
    this.queuedStrike = false;
    if (strikeTrigger) {
      if (!def.canAttack) {
        this.setAlert('Plant organisms cannot attack — use [V] Wind Clone or [F] Plant Flora!');
      } else {
        this.performStrike(
          stats.attackDamage + (this.hasSpear ? 18 : 0) + (this.hasAxe ? 24 : 0),
          def.attackStyle
        );
      }
    }

    let moveForward = 0;
    let moveRight = 0;
    let moveUp = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) moveForward += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) moveForward -= 1;
    if (this.heldKeys.has('KeyD')) moveRight += 1;
    if (this.heldKeys.has('KeyA')) moveRight -= 1;
    if (inPetri) {
      if (this.heldKeys.has('ArrowRight')) moveRight += 1;
      if (this.heldKeys.has('ArrowLeft')) moveRight -= 1;
    } else {
      if (this.heldKeys.has('ArrowRight')) this.cameraYaw -= 2.1 * dt;
      if (this.heldKeys.has('ArrowLeft')) this.cameraYaw += 2.1 * dt;
      if (this.heldKeys.has('KeyE')) moveUp += 1;
      if (this.heldKeys.has('KeyQ')) moveUp -= 1;
    }

    const dashTrigger =
      (this.justPressed.has('Space') || this.justPressed.has('ShiftLeft') || this.queuedDash) &&
      this.dashCooldown <= 0;
    this.queuedDash = false;
    let isDashing = false;
    if (dashTrigger && !this.isRooted && (this.vitals.energy >= stats.dashCost || this.dev.godMode || this.dev.fly)) {
      isDashing = true;
      this.dashCooldown = 0.65;
      if (!this.dev.godMode) this.vitals.energy = Math.max(0, this.vitals.energy - stats.dashCost);
      this.playerSquash = 1.24;
      this.audio.playDash();

      if (!this.dev.fly && !inPetri && !isUnderWater && def.canLeaveWater && (this.playerPos.y <= floorY + 0.45 || def.canGlide)) {
        this.playerVel.y = def.canGlide ? 10.5 : 8.5;
      } else {
        const pitchAim = isUnderWater || this.dev.fly ? -this.cameraPitch * 0.65 : 0;
        _vecA
          .set(
            -Math.sin(this.playerYaw) * Math.cos(pitchAim),
            inPetri ? 0 : Math.sin(pitchAim) + moveUp * 0.4,
            -Math.cos(this.playerYaw) * Math.cos(pitchAim)
          )
          .normalize();
        this.playerVel.addScaledVector(_vecA, stats.baseSpeed * (this.dev.superSpeed ? 2.6 : 1.4));
      }
      this.spawnBurst(this.playerPos, 9, 4.2, 0xa8eaf5, 0.75);
    }

    const speedBoost = this.dev.superSpeed ? 3.0 : 1.0;
    const is3DFree = (isUnderWater || this.dev.fly) && !inPetri;
    const inputLen = Math.hypot(moveForward, moveRight);

    if (inPetri && !this.dev.fly) {
      // Smooth 2D Plane Swimming Controls in Deep Primordial Soup
      if (inputLen > 0) {
        const inv = 1 / inputLen;
        const sx = moveRight * inv;
        const sz = -moveForward * inv;
        const accel = 44 * speedBoost;
        this.playerVel.x += sx * accel * dt;
        this.playerVel.z += sz * accel * dt;
        const targetYaw = Math.atan2(-sx, -sz);
        const diff = normalizeAngleDiff(targetYaw, this.playerYaw);
        this.playerYaw += diff * (1 - Math.exp(-12 * stats.turnRateMult * dt));
      }
      this.playerVel.y = 0;
    } else if ((inputLen > 0 || (is3DFree && moveUp !== 0)) && !this.isRooted) {
      const steer = computeCameraSteerVector({
        cameraYaw: this.cameraYaw,
        cameraPitch: this.cameraPitch,
        moveForward,
        moveRight,
        moveUp,
        isUnderWater: is3DFree,
      });

      if (steer.x !== 0 || steer.y !== 0 || steer.z !== 0) {
        const accel = (this.dev.fly ? 75 : is3DFree ? 44 : 40) * speedBoost;
        this.playerVel.x += steer.x * accel * dt;
        this.playerVel.z += steer.z * accel * dt;
        if (is3DFree) {
          this.playerVel.y += steer.y * accel * 0.9 * dt;
        }
      }

      if (steer.horizLen > 0.05) {
        const targetYaw = Math.atan2(-steer.x, -steer.z);
        const diff = normalizeAngleDiff(targetYaw, this.playerYaw);
        this.playerYaw += diff * (1 - Math.exp(-11 * stats.turnRateMult * dt));
        this.playerRoll = THREE.MathUtils.lerp(
          this.playerRoll,
          THREE.MathUtils.clamp(-diff * 0.45, -0.35, 0.35),
          1 - Math.exp(-8 * dt)
        );
      }
    } else {
      this.playerRoll = THREE.MathUtils.lerp(this.playerRoll, 0, 1 - Math.exp(-8 * dt));
    }

    // Wind drift carrying buoyant aquatic Plant stages along ocean currents
    if (!inPetri && !this.isRooted && def.lineage === 'plant' && !def.canLeaveWater) {
      const windX = Math.cos(this.elapsed * 0.14) * 1.45;
      const windZ = Math.sin(this.elapsed * 0.11) * 1.25;
      this.playerVel.x += windX * dt * 2.4;
      this.playerVel.z += windZ * dt * 2.4;
    }

    if (this.dev.fly || inPetri || isUnderWater) {
      this.isGliding = false;
      const drag = Math.exp(-(this.dev.fly ? 5.2 : 4.6) * dt);
      this.playerVel.multiplyScalar(drag);
      const targetPitch = inPetri ? 0 : THREE.MathUtils.clamp(this.playerVel.y * 0.07, -0.6, 0.6);
      this.playerPitch = THREE.MathUtils.lerp(this.playerPitch, targetPitch, 1 - Math.exp(-8 * dt));
    } else {
      const isAirborne = this.playerPos.y > floorY + 0.35;
      const flightCap = Math.max(WATER_LEVEL, floorY) + stats.maxFlightHeight;
      if (def.canGlide && (isAirborne || this.heldKeys.has('Space')) && (this.vitals.energy > 5 || this.dev.godMode)) {
        if (this.heldKeys.has('Space') && this.playerPos.y < flightCap) {
          this.isGliding = true;
          this.playerVel.y = Math.min(9.5, this.playerVel.y + 32 * stats.glideLift * dt);
          if (!this.dev.godMode) this.vitals.energy = Math.max(0, this.vitals.energy - 5.5 * dt);
        } else if (isAirborne) {
          this.isGliding = true;
          this.playerVel.y = Math.max(-2.4 / stats.glideLift, this.playerVel.y - 6.5 * dt);
          if (!this.dev.godMode) this.vitals.energy = Math.max(0, this.vitals.energy - 2.0 * dt);
        } else {
          this.isGliding = false;
          this.playerVel.y -= 22 * dt;
        }
      } else {
        this.isGliding = false;
        this.playerVel.y -= 22 * dt;
      }
      const groundDrag = Math.exp(-(isAirborne ? 1.4 : 6.8) * dt);
      this.playerVel.x *= groundDrag;
      this.playerVel.z *= groundDrag;
      this.playerPitch = THREE.MathUtils.lerp(this.playerPitch, 0, 1 - Math.exp(-10 * dt));
    }

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const maxHoriz = stats.baseSpeed * (this.isGliding ? 1.45 : 1.15) * speedBoost;
    if (horizSpeed > maxHoriz && !isDashing) {
      const k = maxHoriz / horizSpeed;
      this.playerVel.x *= k;
      this.playerVel.z *= k;
    }

    if (this.isRooted && !this.dev.fly) {
      this.playerVel.set(0, 0, 0);
    }

    this.playerPos.addScaledVector(this.playerVel, dt);

    if (inPetri && horizSpeed > 0.9) {
      this.playerWakeTimer -= dt;
      if (this.playerWakeTimer <= 0) {
        this.playerWakeTimer = isDashing ? 0.06 : 0.14;
        this.spawnWake(this.playerPos.x, PETRI_Y + 0.1, this.playerPos.z, this.playerYaw, 0.95 * this.growthFactor);
      }
    }

    // Boundaries & Deep-Sea Restriction
    if (!this.dev.noClip) {
      if (inPetri) {
        const pr = Math.hypot(this.playerPos.x, this.playerPos.z);
        if (pr > PETRI_RADIUS - 2.5) {
          const clampK = (PETRI_RADIUS - 2.5) / pr;
          this.playerPos.x *= clampK;
          this.playerPos.z *= clampK;
        }
        if (!this.dev.fly) {
          this.playerPos.y = PETRI_Y + 0.45;
        }
      } else {
        const rad = Math.hypot(this.playerPos.x, this.playerPos.z);
        if (rad > WORLD_RADIUS - 8) {
          const clampK = (WORLD_RADIUS - 8) / rad;
          this.playerPos.x *= clampK;
          this.playerPos.z *= clampK;
        }

        const newFloor = groundHeightAt(this.playerPos.x, this.playerPos.z);
        const minClearance = isUnderWater ? 0.85 : 0.05;
        if (!this.dev.fly && this.playerPos.y < newFloor + minClearance) {
          this.playerPos.y = newFloor + minClearance;
          if (this.playerVel.y < 0) this.playerVel.y = 0;
        }

        if (!this.dev.fly && !def.canLeaveWater && this.playerPos.y > WATER_LEVEL + 0.35) {
          this.playerPos.y = WATER_LEVEL + 0.35;
          if (this.playerVel.y > 0) this.playerVel.y = -1;
        }

        if (!this.dev.fly && def.maxDepthMeters != null && this.playerPos.y < -def.maxDepthMeters) {
          this.playerPos.y = Math.max(-def.maxDepthMeters - 0.6, this.playerPos.y);
          this.playerVel.y = Math.max(this.playerVel.y, 4.5);
          if (!this.alertText || !this.alertText.includes('Deep-sea lock')) {
            this.setAlert(`Deep-sea lock: ${def.name} cannot dive past ${def.maxDepthMeters}m!`);
          }
        }
      }
    }

    // Compute smooth turnRate so flagella/cilia wave in sync with steering direction & speed
    const yawDiff = normalizeAngleDiff(this.playerYaw, this.lastYaw);
    this.lastYaw = this.playerYaw;
    const rawTurnRate = yawDiff / Math.max(0.005, dt);
    this.turnRateSmoothed = THREE.MathUtils.lerp(
      this.turnRateSmoothed,
      THREE.MathUtils.clamp(rawTurnRate, -8, 8),
      1 - Math.exp(-10 * dt)
    );

    this.playerSquash = THREE.MathUtils.lerp(this.playerSquash, 1, 1 - Math.exp(-10 * dt));
    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.rotation.set(this.playerPitch, this.playerYaw, this.playerRoll, 'YXZ');
    const invSq = 1 / Math.sqrt(Math.max(0.2, this.playerSquash));
    this.playerRoot.scale.set(invSq, invSq, this.playerSquash);

    if (this.playerHitFlash > 0) {
      this.playerHitFlash -= dt;
      this.playerRig.setHitFlash(this.playerHitFlash > 0);
    }

    this.playerRig.animate(
      this.elapsed,
      horizSpeed,
      isDashing || this.dashCooldown > 0.3,
      this.isGliding,
      this.isRooted,
      this.turnRateSmoothed
    );
    if (inPetri) {
      const focusProgress = THREE.MathUtils.clamp(
        ((def.stage - 1) / 6) * 0.72 + (this.growthFactor - 0.72) * 0.5 + stats.visionRangeBonus * 0.85,
        0,
        1
      );
      this.world.updateMicrocosmParallax(this.elapsed, this.camera.position.x, this.camera.position.z, focusProgress);
    }
    this.stepPlantClonesAndWind(dt);

    const targetFov = isDashing || this.dashCooldown > 0.35 || this.isGliding || this.dev.superSpeed ? 66.5 : 60;
    const nextFov = THREE.MathUtils.lerp(this.currentFov, targetFov, 1 - Math.exp(-8 * dt));
    if (Math.abs(nextFov - this.camera.fov) > 0.05) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    } else {
      this.currentFov = nextFov;
    }

    const nearCampfire = this.placedStructures.some(
      (s) => (s.kind === 'campfire' || s.kind === 'stone_hearth' || s.kind === 'bloom_spire') && s.pos.distanceTo(this.playerPos) < 8.5
    );
    const stepRes = stepSurvivalVitals(this.vitals, {
      dt,
      formId: this.formId,
      traits: this.traits,
      cellParts: this.cellParts,
      isMoving: horizSpeed > 0.5 || Math.abs(this.playerVel.y) > 0.5,
      isSprintingOrDashing: isDashing || this.dashCooldown > 0.35,
      isUnderWater,
      isRooted: this.isRooted,
      y: this.playerPos.y,
      nearCampfire,
    });
    this.vitals = stepRes.vitals;
    if (this.dev.godMode) {
      this.vitals.health = this.vitals.maxHealth;
      this.vitals.energy = this.vitals.maxEnergy;
      this.vitals.hunger = this.vitals.maxHunger;
      this.vitals.oxygen = 100;
    }
    this.audio.updateDepthTone(inPetri ? -4 : this.playerPos.y);

    if (!this.dev.godMode && stepRes.deathReason) {
      this.triggerDeath(stepRes.deathReason);
      return;
    }

    this.stepNutrients(dt);
    this.stepWildlife(dt, !this.dev.godMode);
    this.updateBuildPreview();
  }

  private stepNutrients(dt: number) {
    const def = ORGANISM_DEFINITIONS[this.formId];
    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    const collectRadius = Math.max(1.25, 1.85 * def.baseStats.scale * (def.isMicrocosm ? this.growthFactor : 1));
    for (const node of this.nutrients) {
      if (!node.active) {
        if (node.transient) continue;
        node.respawnTimer -= dt;
        if (node.respawnTimer <= 0) {
          node.active = true;
          node.mesh.visible = true;
        }
        continue;
      }

      if (
        node.kind === 'plant_cell' ||
        node.kind === 'mineral' ||
        node.kind === 'meat_chunk' ||
        node.kind === 'spore' ||
        node.kind === 'dna'
      ) {
        node.mesh.position.y = node.basePos.y + Math.sin(this.elapsed * 1.9 + node.phase) * 0.18;
        node.mesh.rotation.y += dt * (node.kind === 'dna' ? 1.8 : node.kind === 'mineral' ? 0.35 : 0.75);

        if (node.mesh.position.distanceTo(this.playerPos) < collectRadius) {
          node.active = false;
          node.mesh.visible = false;
          if (node.transient) {
            this.scene.remove(node.mesh);
          } else {
            node.respawnTimer = 15;
          }
          this.nutrientsEaten += 1;

          if (node.kind === 'dna') {
            this.feeding.dnaOrbsCollected += 1;
            this.vitals.dna += 12;
            this.vitals.biomass += 8;
            this.vitals.energy = Math.min(this.vitals.maxEnergy, this.vitals.energy + 18);
            this.audio.playNutrientPickup(true);
            this.spawnBurst(node.mesh.position, 10, 3.6, 0x4cc7bd, 0.8);
          } else if (node.kind === 'plant_cell') {
            this.feeding.plantCellsEaten += 1;
            const mult = stats.herbivoreYieldMult;
            this.vitals.hunger = Math.min(this.vitals.maxHunger, this.vitals.hunger + Math.round(16 * mult));
            this.vitals.energy = Math.min(this.vitals.maxEnergy, this.vitals.energy + Math.round(14 * mult));
            this.vitals.dna += Math.round(6 * mult);
            this.vitals.biomass += Math.round(4 * mult);
            this.audio.playNutrientPickup(false);
            this.spawnBurst(node.mesh.position, 8, 3.0, 0x45d16c, 0.65);
          } else if (node.kind === 'meat_chunk') {
            this.feeding.meatChunksEaten += 1;
            const mult = stats.carnivoreYieldMult;
            this.vitals.hunger = Math.min(this.vitals.maxHunger, this.vitals.hunger + Math.round(24 * mult));
            this.vitals.energy = Math.min(this.vitals.maxEnergy, this.vitals.energy + Math.round(16 * mult));
            this.vitals.health = Math.min(this.vitals.maxHealth, this.vitals.health + 8);
            this.vitals.dna += Math.round(10 * mult);
            this.vitals.biomass += Math.round(7 * mult);
            this.audio.playNutrientPickup(true);
            this.spawnBurst(node.mesh.position, 9, 3.4, 0xd9433d, 0.72);
          } else if (node.kind === 'mineral') {
            this.feeding.mineralsAbsorbed += 1;
            const mult = stats.chemoYieldMult;
            this.vitals.hunger = Math.min(this.vitals.maxHunger, this.vitals.hunger + Math.round(14 * mult));
            this.vitals.energy = Math.min(this.vitals.maxEnergy, this.vitals.energy + Math.round(18 * mult));
            this.vitals.dna += Math.round(7 * mult);
            this.vitals.biomass += Math.round(5 * mult);
            this.audio.playNutrientPickup(false);
            this.spawnBurst(node.mesh.position, 8, 3.0, 0xaabcc4, 0.68);
          } else {
            this.vitals.hunger = Math.min(this.vitals.maxHunger, this.vitals.hunger + 16);
            this.vitals.energy = Math.min(this.vitals.maxEnergy, this.vitals.energy + 14);
            this.vitals.dna += 5;
            this.vitals.biomass += 4;
            this.audio.playNutrientPickup(false);
            this.spawnBurst(node.mesh.position, 6, 2.8, 0xd9ad4e, 0.65);
          }
          this.bestBiomass = Math.max(this.bestBiomass, this.vitals.biomass);
        }
      }
    }
  }

  private tryGatherNearby() {
    const def = ORGANISM_DEFINITIONS[this.formId];
    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    const yieldAmount = 1 + stats.gatherYieldBonus + (this.hasAxe ? 1 : 0);

    for (const node of this.nutrients) {
      if (!node.active) continue;
      if (
        node.kind === 'plant_cell' ||
        node.kind === 'mineral' ||
        node.kind === 'meat_chunk' ||
        node.kind === 'spore' ||
        node.kind === 'dna'
      )
        continue;
      if (node.mesh.position.distanceTo(this.playerPos) < 4.0) {
        node.active = false;
        node.mesh.visible = false;
        node.respawnTimer = 26;

        if (node.kind === 'fruit') {
          if (def.canCraftAndBuild || def.lineage === 'plant') {
            this.inventory.tropicalFruit += yieldAmount;
            this.setAlert(`Gathered +${yieldAmount} Tropical Fruit`);
          } else {
            this.vitals.hunger = Math.min(this.vitals.maxHunger, this.vitals.hunger + 24);
            this.vitals.dna += 6;
            this.setAlert('Consumed Coastal Fruit (+24 Hunger, +6 DNA)');
          }
        } else if (node.kind === 'driftwood') {
          this.inventory.driftwood += yieldAmount;
          this.inventory.kelpFiber += 1;
          this.setAlert(`Gathered +${yieldAmount} Driftwood & +1 Fiber`);
        } else if (node.kind === 'flint') {
          this.inventory.flint += yieldAmount;
          this.setAlert(`Gathered +${yieldAmount} Flint`);
        } else if (node.kind === 'basalt') {
          this.inventory.basaltStone += yieldAmount;
          this.setAlert(`Gathered +${yieldAmount} Basalt Stone`);
        } else if (node.kind === 'resin') {
          this.inventory.amberResin += yieldAmount;
          this.setAlert(`Gathered +${yieldAmount} Amber Resin`);
        }

        this.audio.playStrike(false);
        this.spawnBurst(node.mesh.position, 8, 3.2, 0xc9af82, 0.75);
        this.pushHudSnapshot();
        return;
      }
    }
    this.setAlert('No gatherable island resources within reach.');
  }

  private performStrike(damage: number, attackStyle: 'bite' | 'swoop_talon' | 'maul' | 'spear' | 'none' = 'bite') {
    if (this.attackCooldown > 0 || damage <= 0 || attackStyle === 'none') return;
    this.attackCooldown = attackStyle === 'swoop_talon' ? 0.42 : 0.48;
    this.playerSquash = 1.18;
    this.audio.playStrike(damage >= 30);

    if (attackStyle === 'swoop_talon') {
      _vecA.set(-Math.sin(this.playerYaw), -0.35, -Math.cos(this.playerYaw)).normalize();
      this.playerVel.addScaledVector(_vecA, 15.5);
      this.spawnBurst(this.playerPos, 10, 4.5, 0xf2c27a, 0.75);
    }

    const reachMult = attackStyle === 'swoop_talon' ? 5.2 : attackStyle === 'maul' ? 5.4 : 4.5;
    for (const actor of this.wildlife) {
      if (actor.state === 'ko') continue;
      const dist = actor.pos.distanceTo(this.playerPos);
      if (dist < reachMult * actor.scale) {
        actor.hp -= damage;
        actor.flashTimer = 0.08;
        this.hitstopTimer = 0.04;
        this.trauma = Math.min(1, this.trauma + (attackStyle === 'maul' ? 0.36 : 0.28));
        this.spawnBurst(actor.pos, 12, 4.8, 0xe88a55, 0.85);

        if (actor.hp <= 0) {
          actor.state = 'ko';
          actor.stateTimer = 0.45;
          this.creaturesDefeated += 1;
          this.spawnDroppedMeatChunk(actor.pos, actor.habitat === 'petri');
          const dnaGain =
            actor.kind === 'paramecium' || actor.kind === 'amoeba_blob' || actor.kind === 'diatom'
              ? 8
              : actor.kind === 'rotifer'
                ? 14
                : actor.kind === 'copepod'
                  ? 14
                  : actor.kind === 'shore_crab'
                    ? 18
                    : actor.kind === 'medusa' || actor.kind === 'ammonite'
                      ? 20
                      : actor.kind === 'viper_eel' || actor.kind === 'monitor_lizard'
                        ? 28
                        : actor.kind === 'reef_shark' || actor.kind === 'island_boar' || actor.kind === 'angler'
                          ? 42
                          : 75;
          this.vitals.dna += dnaGain;
          this.vitals.hunger = Math.min(this.vitals.maxHunger, this.vitals.hunger + 16);
          this.vitals.biomass += Math.round(dnaGain * 0.75);
          this.bestBiomass = Math.max(this.bestBiomass, this.vitals.biomass);
          this.audio.playNutrientPickup(true);
          this.setAlert(`Defeated ${actor.kind.replace('_', ' ')} (+${dnaGain} DNA & dropped Meat Chunks!)`);
        }
        return;
      }
    }
  }

  private stepWildlife(dt: number, canAttackPlayer: boolean) {
    let activeLungers = 0;
    for (const w of this.wildlife) {
      if (w.state === 'telegraph' || w.state === 'lunge') activeLungers++;
    }

    const playerInPetri = this.playerPos.y > 160;
    for (const w of this.wildlife) {
      if (w.cooldown > 0) w.cooldown -= dt;
      if (w.flashTimer > 0) {
        w.flashTimer -= dt;
        w.rig.setFlash(w.flashTimer > 0);
      }

      if (w.state === 'ko') {
        w.stateTimer -= dt;
        w.rig.group.rotation.z += dt * 4.5;
        w.rig.group.scale.multiplyScalar(0.94);
        if (w.stateTimer <= 0) {
          w.hp = w.maxHp;
          w.state = 'patrol';
          w.pos.copy(w.home);
          w.rig.group.rotation.set(0, w.yaw, 0);
          w.rig.group.scale.setScalar(w.scale);
        }
        continue;
      }

      const distToPlayer = w.pos.distanceTo(this.playerPos);
      if (distToPlayer > 85 && w.kind !== 'leviathon') {
        w.orbitAngle += dt * 0.35;
        w.pos.x = w.home.x + Math.cos(w.orbitAngle) * 5;
        w.pos.z = w.home.z + Math.sin(w.orbitAngle) * 5;
        w.rig.group.position.copy(w.pos);
        continue;
      }

      const canEngage = canAttackPlayer && (w.habitat === 'petri') === playerInPetri;

      if (
        w.kind === 'paramecium' ||
        w.kind === 'amoeba_blob' ||
        w.kind === 'diatom' ||
        w.kind === 'copepod' ||
        w.kind === 'ammonite' ||
        w.kind === 'shore_crab'
      ) {
        if (canEngage && distToPlayer < 8.5) {
          _vecA.subVectors(w.pos, this.playerPos).normalize();
          w.vel.lerp(_vecA.multiplyScalar(7.2), 1 - Math.exp(-6 * dt));
        } else {
          w.orbitAngle += dt * 0.8;
          _vecA
            .set(w.home.x + Math.cos(w.orbitAngle) * 5 - w.pos.x, 0, w.home.z + Math.sin(w.orbitAngle) * 5 - w.pos.z)
            .normalize()
            .multiplyScalar(3.2);
          w.vel.lerp(_vecA, 1 - Math.exp(-3 * dt));
        }
      } else if (w.kind === 'medusa') {
        w.pos.y = w.home.y + Math.sin(this.elapsed * 1.1 + w.id) * 1.4;
        const pulsing = canEngage && distToPlayer < 4.5;
        w.rig.animate(this.elapsed + w.id, pulsing);
        if (pulsing && w.cooldown <= 0) {
          w.cooldown = 1.6;
          this.applyDamageToPlayer(12, 'Cnidarian neurotoxin sting');
        }
      } else if (
        w.kind === 'rotifer' ||
        w.kind === 'viper_eel' ||
        w.kind === 'reef_shark' ||
        w.kind === 'angler' ||
        w.kind === 'island_boar' ||
        w.kind === 'monitor_lizard'
      ) {
        const aggroDist = w.kind === 'rotifer' ? 7.5 : w.kind === 'reef_shark' ? 18 : 13;
        const lungeSpeed = w.kind === 'rotifer' ? 9.5 : w.kind === 'reef_shark' ? 20 : 16.5;
        const dmg = w.kind === 'rotifer' ? 9 : w.kind === 'reef_shark' || w.kind === 'angler' ? 24 : w.kind === 'island_boar' ? 20 : 16;

        if (w.state === 'patrol') {
          w.orbitAngle += dt * 0.55;
          _vecA
            .set(w.home.x + Math.cos(w.orbitAngle) * 7.5 - w.pos.x, 0, w.home.z + Math.sin(w.orbitAngle) * 7.5 - w.pos.z)
            .normalize()
            .multiplyScalar(4.4);
          w.vel.lerp(_vecA, 1 - Math.exp(-4 * dt));
          if (canEngage && distToPlayer < aggroDist && w.cooldown <= 0 && activeLungers < 2) {
            w.state = 'telegraph';
            w.stateTimer = 0.55;
            w.lungeDir.subVectors(this.playerPos, w.pos).normalize();
            this.audio.playPredatorTelegraph();
            this.setAlert(`${w.kind.replace('_', ' ')} coiled — evade!`);
          }
        } else if (w.state === 'telegraph') {
          w.vel.multiplyScalar(0.85);
          w.stateTimer -= dt;
          if (w.stateTimer <= 0) {
            w.state = 'lunge';
            w.stateTimer = 0.48;
            w.vel.copy(w.lungeDir).multiplyScalar(lungeSpeed);
          }
        } else if (w.state === 'lunge') {
          w.stateTimer -= dt;
          if (canEngage && distToPlayer < 2.4) {
            this.applyDamageToPlayer(dmg, `${w.kind.replace('_', ' ')} strike`);
            w.stateTimer = 0;
          }
          if (w.stateTimer <= 0) {
            w.state = 'patrol';
            w.cooldown = 2.6;
          }
        }
      } else {
        // Leviathon sweeping pelagic patrol
        w.orbitAngle += dt * 0.1;
        const targetX = Math.cos(w.orbitAngle) * 265;
        const targetZ = Math.sin(w.orbitAngle) * 265;
        _vecA
          .set(targetX - w.pos.x, Math.sin(this.elapsed * 0.5) * 1.8 - (w.pos.y + 18), targetZ - w.pos.z)
          .normalize()
          .multiplyScalar(14.5);
        w.vel.lerp(_vecA, 1 - Math.exp(-2.5 * dt));
        if (canEngage && distToPlayer < 6.4 && w.cooldown <= 0) {
          w.cooldown = 2.2;
          this.applyDamageToPlayer(36, 'Crushed by Abyssal Leviathon');
        }
      }

      if (w.kind !== 'medusa') {
        w.pos.addScaledVector(w.vel, dt);
        if (w.habitat === 'petri') {
          const pr = Math.hypot(w.pos.x, w.pos.z);
          if (pr > PETRI_RADIUS - 1.5) {
            const k = (PETRI_RADIUS - 1.5) / pr;
            w.pos.x *= k;
            w.pos.z *= k;
          }
          w.pos.y = PETRI_Y + 0.45;
        } else if (w.habitat === 'land') {
          w.pos.y = Math.max(0.4, groundHeightAt(w.pos.x, w.pos.z) + 0.1);
        } else {
          const minY = groundHeightAt(w.pos.x, w.pos.z) + 1.1;
          w.pos.y = Math.min(-1.2, Math.max(minY, w.pos.y));
        }

        if (w.vel.lengthSq() > 0.1) {
          w.yaw = Math.atan2(-w.vel.x, -w.vel.z);
          if (w.habitat === 'petri' && ((w.id + Math.floor(this.elapsed * 5)) % 9 === 0)) {
            this.spawnWake(w.pos.x, PETRI_Y + 0.08, w.pos.z, w.yaw, w.scale * 0.9);
          }
        }
        w.rig.animate(this.elapsed + w.id, w.state === 'telegraph');
      }

      w.rig.group.position.copy(w.pos);
      w.rig.group.rotation.y = w.yaw;
    }
  }

  private applyDamageToPlayer(amount: number, reason: string) {
    if (this.dev.godMode) return;
    const stats = computeEffectiveStats(this.formId, this.traits, this.cellParts);
    const mitigated = Math.max(1, Math.round(amount * (1 - stats.armorReduction)));
    this.vitals.health = Math.max(0, this.vitals.health - mitigated);
    this.playerHitFlash = 0.09;
    this.hitstopTimer = 0.045;
    this.trauma = Math.min(1, this.trauma + 0.52);
    this.audio.playDamage();
    this.spawnBurst(this.playerPos, 14, 5.2, 0xe85a4a, 0.9);
    this.pushHudSnapshot();

    if (this.vitals.health <= 0) {
      this.triggerDeath(reason);
    }
  }

  private triggerDeath(reason: string) {
    this.deathReason = reason;
    this.deathBeatTimer = 0.45;
    document.exitPointerLock?.();
    this.dragging = false;
    this.heldKeys.clear();
    this.justPressed.clear();
    this.pushHudSnapshot();
  }

  private updateBuildPreview() {
    if (!this.buildPreview || !this.selectedBuild) return;
    _vecA.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw)).multiplyScalar(4.4);
    const tx = this.playerPos.x + _vecA.x;
    const tz = this.playerPos.z + _vecA.z;
    const ty = groundHeightAt(tx, tz);
    this.buildPreview.position.set(tx, ty, tz);
    this.buildPreview.rotation.y = this.buildRotation;
  }

  private placeSelectedStructure() {
    if (!this.selectedBuild || !this.buildPreview) return;
    const pos = this.buildPreview.position.clone();
    if (pos.y < -0.2 && this.selectedBuild !== 'territory_marker') {
      this.setAlert('Structures must be placed on dry island terrain.');
      return;
    }

    const mesh = this.createStructureMesh(this.selectedBuild, false);
    mesh.position.copy(pos);
    mesh.rotation.y = this.buildRotation;
    this.scene.add(mesh);
    this.placedStructures.push({ kind: this.selectedBuild, mesh, pos });
    this.structuresBuilt += 1;

    if (this.selectedBuild === 'storage_crate') {
      this.inventory.driftwood += 3;
      this.inventory.flint += 2;
      this.inventory.kelpFiber += 2;
    }
    if (this.society && this.selectedBuild === 'territory_marker') {
      this.society.territoryMarkers += 1;
    }

    this.audio.playStrike(true);
    this.spawnBurst(pos, 14, 4.0, 0xd6b06b, 0.95);
    this.setAlert(`Constructed ${this.selectedBuild.replace('_', ' ')}!`);
    this.selectBuildPiece(null);
    this.pushHudSnapshot();
  }

  private updateAtmosphere(dt: number) {
    const y = this.camera.position.y;
    if (y > 160) {
      // Rich cerulean-teal Spore-style primordial tidepool fluid atmosphere
      _colorA.setHex(0x0c425c);
      this.fog.color.lerp(_colorA, 1 - Math.exp(-6 * dt));
      this.fog.density = THREE.MathUtils.lerp(this.fog.density, 0.0085, 1 - Math.exp(-6 * dt));
      this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, 1.08, 1 - Math.exp(-5 * dt));
    } else if (y < WATER_LEVEL) {
      const depthT = THREE.MathUtils.clamp(-y / 28, 0, 1);
      _colorA.setHex(0x0e5969).lerp(new THREE.Color(0x03131c), depthT);
      this.fog.color.lerp(_colorA, 1 - Math.exp(-5 * dt));
      this.fog.density = THREE.MathUtils.lerp(this.fog.density, 0.011 + depthT * 0.017, 1 - Math.exp(-5 * dt));
      this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, 0.85 - depthT * 0.32, 1 - Math.exp(-4 * dt));
    } else {
      _colorA.setHex(0x74b5cc);
      this.fog.color.lerp(_colorA, 1 - Math.exp(-5 * dt));
      this.fog.density = THREE.MathUtils.lerp(this.fog.density, 0.0018, 1 - Math.exp(-5 * dt));
      this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, 1.05, 1 - Math.exp(-4 * dt));
    }
    (this.scene.background as THREE.Color).copy(this.fog.color);
  }

  private updateParticles(dt: number) {
    let any = false;
    const inPetri = this.playerPos.y > 160;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        if (i < 85 && (inPetri || this.playerPos.y < WATER_LEVEL)) {
          p.active = true;
          p.pos.set(
            this.playerPos.x + (Math.random() - 0.5) * (inPetri ? 22 : 46),
            inPetri
              ? PETRI_Y + 0.15 + Math.random() * 2.2
              : Math.min(-0.6, this.playerPos.y + (Math.random() - 0.5) * 14),
            this.playerPos.z + (Math.random() - 0.5) * (inPetri ? 22 : 46)
          );
          p.vel.set((Math.random() - 0.5) * 0.22, 0.16 + Math.random() * 0.18, (Math.random() - 0.5) * 0.22);
          p.maxLife = 4 + Math.random() * 4;
          p.life = p.maxLife;
          p.size = 0.45 + Math.random() * 0.3;
          p.color.setHex(i % 3 === 0 ? 0xe0b863 : 0x7fd4db);
        } else {
          continue;
        }
      }

      any = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }

      p.pos.addScaledVector(p.vel, dt);
      const s = p.size * Math.sin((p.life / p.maxLife) * Math.PI);
      _scaleVec.set(s, s, s);
      _mat4.compose(p.pos, _quat.identity(), _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (any) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnWake(x: number, y: number, z: number, yaw: number, scale: number) {
    const w = this.wakes[this.wakeCursor];
    this.wakeCursor = (this.wakeCursor + 1) % this.wakes.length;
    w.active = true;
    w.pos.set(x, y, z);
    w.yaw = yaw;
    w.life = 0.85;
    w.maxLife = 0.85;
    w.scale = scale;
  }

  private updateWakes(dt: number) {
    let any = false;
    for (let i = 0; i < this.wakes.length; i++) {
      const w = this.wakes[i];
      if (!w.active) continue;
      any = true;
      w.life -= dt;
      if (w.life <= 0) {
        w.active = false;
        _mat4.makeScale(0, 0, 0);
        this.wakeMesh.setMatrixAt(i, _mat4);
        continue;
      }
      const t = 1 - w.life / w.maxLife;
      const s = w.scale * (0.75 + t * 1.45);
      _quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), w.yaw);
      _scaleVec.set(s, 1, s);
      _mat4.compose(w.pos, _quat, _scaleVec);
      this.wakeMesh.setMatrixAt(i, _mat4);
    }
    if (any) {
      this.wakeMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateCamera(dt: number) {
    const inPetri = this.playerPos.y > 160;
    if (inPetri) {
      if (this.phase === 'title') {
        // Overhead 2D microscope lens framing the microcosm on the right 2/3 of viewport
        _vecB.set(this.playerPos.x - 2.6, PETRI_Y + 19.5, this.playerPos.z + 0.02);
        _vecC.set(this.playerPos.x - 2.6, PETRI_Y, this.playerPos.z);
        this.camera.position.copy(_vecB);
        this.camera.lookAt(_vecC);
        return;
      }

      _vecB.set(this.playerPos.x, PETRI_Y + this.petriCamHeight, this.playerPos.z + 0.02);
      _vecC.set(this.playerPos.x, PETRI_Y, this.playerPos.z);
      const smooth2D = 1 - Math.exp(-12 * dt);
      this.camPos.lerp(_vecB, smooth2D);
      this.camLook.lerp(_vecC, smooth2D);
      this.camera.position.copy(this.camPos);
      if (this.trauma > 0) {
        const shake = this.trauma * this.trauma * 0.35;
        this.camera.position.x += (Math.random() - 0.5) * shake;
        this.camera.position.z += (Math.random() - 0.5) * shake;
        this.trauma = Math.max(0, this.trauma - dt * 1.8);
      }
      this.camera.lookAt(this.camLook);
      return;
    }

    const horizDist = Math.cos(this.cameraPitch) * this.camDistance;
    const vertDist = Math.sin(this.cameraPitch) * this.camDistance + 0.9;

    _vecB.set(
      this.playerPos.x + Math.sin(this.cameraYaw) * horizDist,
      this.playerPos.y + vertDist,
      this.playerPos.z + Math.cos(this.cameraYaw) * horizDist
    );

    if (!this.dev.noClip && this.playerPos.y < 160) {
      const floorAtCam = groundHeightAt(_vecB.x, _vecB.z);
      if (_vecB.y < floorAtCam + 0.9) {
        _vecB.y = floorAtCam + 0.9;
      }
    }

    const smoothK = 1 - Math.exp(-12 * dt);
    this.camPos.lerp(_vecB, smoothK);
    _vecC.set(this.playerPos.x, this.playerPos.y + 0.5, this.playerPos.z);
    this.camLook.lerp(_vecC, smoothK);

    this.camera.position.copy(this.camPos);
    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma * 0.45;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
    }
    this.camera.lookAt(this.camLook);
  }

  private pushHudSnapshot() {
    const r = Math.hypot(this.playerPos.x, this.playerPos.z);
    const biome = classifyBiome(this.playerPos.y, r);
    const inPetriDish = this.playerPos.y > 160;
    const compass = computeIslandCompass(this.playerPos.x, this.playerPos.z);
    const clonedPop = {} as Record<OrganismFormId, PopulationSlotState>;
    for (const k of Object.keys(this.population) as OrganismFormId[]) {
      clonedPop[k] = { ...this.population[k] };
    }

    const plantCloneSummaries: PlantCloneSummary[] = this.plantClones.map((c) => ({
      id: c.id,
      formId: c.formId,
      biomeLabel: classifyBiome(c.pos.y, Math.hypot(c.pos.x, c.pos.z)).label,
      hp: Math.round(c.hp),
      maxHp: Math.round(c.maxHp),
      isActive: c.id === this.activeCloneId,
    }));

    const biomeTelemetry = aggregateBiomeTelemetry({
      player: { y: this.playerPos.y, radialDistance: r },
      actors: this.wildlife.map((w) => ({
        y: w.pos.y,
        radialDistance: Math.hypot(w.pos.x, w.pos.z),
        active: w.state !== 'ko',
      })),
      nutrients: this.nutrients.map((n) => ({
        y: n.basePos.y,
        radialDistance: Math.hypot(n.basePos.x, n.basePos.z),
        active: n.active,
        isResource:
          n.kind === 'driftwood' ||
          n.kind === 'flint' ||
          n.kind === 'fruit' ||
          n.kind === 'basalt' ||
          n.kind === 'resin',
      })),
      onlyActiveBiomes: true,
    });

    const era = ORGANISM_DEFINITIONS[this.formId].era;
    const matingCallReady = computeMatingCallReadiness(this.vitals.dna, this.cellParts, era);
    const nextEvolutionReady = (Object.keys(ORGANISM_DEFINITIONS) as OrganismFormId[]).some((targetForm) => {
      const tDef = ORGANISM_DEFINITIONS[targetForm];
      if (!tDef.prerequisiteForms.includes(this.formId)) return false;
      return evaluateEvolutionEligibility({
        currentForm: this.formId,
        targetForm,
        dna: this.vitals.dna,
        biomass: this.vitals.biomass,
        feeding: this.feeding,
        creaturesDefeated: this.creaturesDefeated,
        cellParts: this.cellParts,
        playerY: this.playerPos.y,
        population: this.population,
      }).ok;
    });

    this.onHudUpdate({
      phase: this.phase,
      activeModal: this.activeModal,
      formId: this.formId,
      lineage: this.lineage,
      generation: this.generation,
      biome: biome.id,
      biomeLabel: biome.label,
      depthMeters: inPetriDish ? 0 : Math.round(-this.playerPos.y),
      islandCompass: inPetriDish ? 'Primordial Soup' : compass.label,
      islandDistanceMeters: inPetriDish ? 0 : compass.distanceMeters,
      inPetriDish,
      vitals: { ...this.vitals },
      traits: [...this.traits],
      cellParts: [...this.cellParts],
      feeding: { ...this.feeding },
      growthFactor: this.growthFactor,
      matingCallReady,
      nextEvolutionReady,
      inventory: { ...this.inventory },
      hasSpear: this.hasSpear,
      hasAxe: this.hasAxe,
      selectedBuild: this.selectedBuild,
      isRooted: this.isRooted,
      isGliding: this.isGliding,
      plantClones: plantCloneSummaries,
      activeCloneId: this.activeCloneId,
      selectedPlantSeed: this.selectedPlantSeed,
      plantedFloraCount: this.plantedFlora.length,
      population: clonedPop,
      society: this.society ? { ...this.society } : null,
      alertText: this.alertText,
      muted: this.audio.muted,
      survivalSeconds: Math.round(this.survivalSeconds),
      bestBiomass: Math.round(this.bestBiomass),
      nutrientsEaten: this.nutrientsEaten,
      creaturesDefeated: this.creaturesDefeated,
      structuresBuilt: this.structuresBuilt,
      deathReason: this.deathReason,
      dev: { ...this.dev },
      devOpen: this.devOpen,
      biomeTelemetry,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);

    this.world.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }
}
