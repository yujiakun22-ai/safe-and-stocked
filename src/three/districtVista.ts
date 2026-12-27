import * as THREE from 'three';
import { CABLEWAY_DISTRICT_POS, HOME_GATE_POS } from '../data/locations';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { markShared } from './dispose';
import { getHilltopBeamAlphaTexture } from './districtTextures';

export interface HilltopVistaRefs {
  cliffSnowGroup: THREE.Group;
  hilltopWarmMats: THREE.MeshStandardMaterial[];
  hilltopFenceMats: THREE.MeshStandardMaterial[];
  hilltopSearchlightPivot: THREE.Group;
  hilltopSearchlightConeMat: THREE.MeshBasicMaterial;
  hilltopFencePulses: { mesh: THREE.Mesh; t: number }[];
  cableCarGroup: THREE.Group;
  cableCarCargoMesh: THREE.Group;
  cableCarCurve: THREE.CatmullRomCurve3;
  ridgeMistMeshes: THREE.Mesh[];
  ridgeMistMats: THREE.MeshBasicMaterial[];
  hilltopFenceHalfX: number;
  hilltopFenceHalfZ: number;
}

const AERIAL_TINT_TARGET = new THREE.Color(0xc8e4f5);
const SUMMIT_ORIGIN = new THREE.Vector3(-25.0, 11.2, -8.5);
const SUMMIT_SCALE = 0.72;

let cachedRidgeMistTex: THREE.CanvasTexture | null = null;

function getRidgeMistTexture(): THREE.CanvasTexture {
  if (cachedRidgeMistTex) return cachedRidgeMistTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Soft overlapping organic cloud lobes fading cleanly to transparent at all edges
  const lobes: [number, number, number, number][] = [
    [128, 128, 118, 0.86],
    [90, 118, 74, 0.56],
    [168, 134, 72, 0.54],
    [132, 94, 62, 0.44],
    [122, 162, 60, 0.42],
  ];
  for (const [cx, cy, r, alpha] of lobes) {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    grad.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(2)})`);
    grad.addColorStop(0.55, `rgba(255,255,255,${(alpha * 0.48).toFixed(2)})`);
    grad.addColorStop(0.84, `rgba(255,255,255,${(alpha * 0.12).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  markShared(tex);
  cachedRidgeMistTex = tex;
  return tex;
}

function applyAerialTint(hex: number, amount: number): number {
  if (amount <= 0) return hex;
  const c = new THREE.Color(hex);
  c.lerp(AERIAL_TINT_TARGET, THREE.MathUtils.clamp(amount, 0, 1));
  return c.getHex();
}

function aerialAmountForY(y: number): number {
  return THREE.MathUtils.clamp((y - 2.5) / 11.5, 0, 1) * 0.21;
}

function mat(
  color: number,
  roughness = 0.52,
  metalness = 0.08,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function colorizeGeo<T extends THREE.BufferGeometry>(geom: T, hex: number): T {
  const pos = geom.getAttribute('position');
  const c = new THREE.Color(hex);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geom;
}

interface RibbonSample {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  right: THREE.Vector3;
  width: number;
  t: number;
}

interface PlacedCliffBlock {
  cx: number;
  topY: number;
  cz: number;
  halfW: number;
  halfD: number;
  cosR: number;
  sinR: number;
}

function pushQuad(
  positions: number[],
  colors: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  col: THREE.Color
): void {
  // Two CCW triangles: (a, b, c) and (a, c, d)
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  for (let i = 0; i < 6; i++) {
    colors.push(col.r, col.g, col.b);
  }
}

function buildColoredMesh(
  positions: number[],
  colors: number[],
  material: THREE.Material,
  receiveShadow = true
): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/**
 * Proposal C Downhill-Looking-Up Vista ("Forced-Perspective Canyon Corridor & Cableway"):
 * - Multi-tiered warm-sandstone mountain massif (x ∈ [-38, -13.6], z ∈ [-22, +16.5]) rising to summit (-25.0, +11.2, -8.5)
 * - Soft pale-teal/mint distant horizon mountain silhouettes (x ∈ [-46, -8], z ∈ [-26, -15])
 * - 3-tier cascading turquoise canyon waterfall (y = 10.6 -> 6.8 -> 3.0 -> 0.06) & creek beneath a Stone Arch Bridge (-15.6, 0.35, 3.8)
 * - Continuous 4-hairpin ascending switchback mountain road with solid retaining walls, centerlines, guardrails, convex mirrors & diminishing lamps
 *   (sampled FIRST so every cliff block, moss cap, snow cap & pine enforces strict road-corridor clearance!)
 * - Ascending 4-pylon forced-perspective supply cableway + animated hanging matte-clay supply basket
 * - Distant 0.72x miniature Hilltop Safe House with aerial tinting, warm windows, 2F greenhouse, solar array, fence pulses & sweeping searchlight
 * - Diminishing pines with blizzard snow caps + 2 soft translucent mid-cliff ridge mist sheets
 * ZERO PointLights; all vista meshes castShadow = false and batched via mergeStaticSubtree.
 */
export function buildWestCliffAndHilltopVista(scene: THREE.Scene, isApoc: boolean): HilltopVistaRefs {
  const cliffGroup = new THREE.Group();
  cliffGroup.name = 'district_west_cliff_vista';
  scene.add(cliffGroup);

  const staticCliffGroup = new THREE.Group();
  staticCliffGroup.name = 'district_static_cliff';
  cliffGroup.add(staticCliffGroup);

  const cliffSnowGroup = new THREE.Group();
  cliffSnowGroup.name = 'district_cliff_snow';
  cliffGroup.add(cliffSnowGroup);

  const hilltopWarmMats: THREE.MeshStandardMaterial[] = [];
  const hilltopFenceMats: THREE.MeshStandardMaterial[] = [];
  const hilltopFencePulses: { mesh: THREE.Mesh; t: number }[] = [];

  const cliffVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
  const cliffVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.24 });
  const waterVCMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.06,
    emissive: isApoc ? 0x1d6073 : 0x2a889e,
    emissiveIntensity: 0.14,
  });
  const foamMat = new THREE.MeshLambertMaterial({
    color: isApoc ? 0xddecf4 : 0xf6fcff,
    emissive: 0xcbe8f5,
    emissiveIntensity: 0.1,
  });
  const snowMat = mat(0xf4f9fc, 0.58, 0.02, { emissive: 0xc2ddf0, emissiveIntensity: 0.1 });

  const sandLight = isApoc ? 0xb4aa9c : 0xd6b894;
  const sandMid = isApoc ? 0xa0978b : 0xc3a27d;
  const sandDeep = isApoc ? 0x8b8378 : 0xac8b68;
  const sandWet = isApoc ? 0x73716c : 0x8f775d;
  const mossBaseHex = isApoc ? 0x57994b : 0x72b658;
  const mossBrightHex = isApoc ? 0x62a458 : 0x85c467;

  // =========================================================================
  // 0. SAMPLE 4-HAIRPIN SWITCHBACK ROAD CURVE FIRST FOR STRICT CLEARANCE!
  // =========================================================================
  const gateZ = HOME_GATE_POS.z; // 3.9
  const upVec = new THREE.Vector3(0, 1, 0);

  // Continuous 4-Hairpin Switchback Centerline Curve with generous 2.7m..3.5m leg separation:
  // Gate (-12.9, 0.05, 3.9) -> Stone Arch Bridge (-15.6, 0.42, 3.82) -> HP1 (2.8) -> HP2 (5.8) -> HP3 (8.8) -> HP4 (10.75) -> Summit Gate (-23.2, 11.18, -5.8)
  const roadWaypoints: THREE.Vector3[] = [
    new THREE.Vector3(-12.9, 0.05, gateZ),
    new THREE.Vector3(-14.15, 0.14, 3.88),
    new THREE.Vector3(-15.6, 0.42, 3.82), // Crown over Stone Arch Bridge
    new THREE.Vector3(-17.4, 0.56, 4.05),
    // Leg 1 climbing SW to Hairpin 1 (y = 2.80)
    new THREE.Vector3(-20.4, 1.35, 5.45),
    new THREE.Vector3(-24.2, 2.25, 7.05),
    new THREE.Vector3(-26.85, 2.8, 6.35), // Hairpin 1 apex
    new THREE.Vector3(-26.2, 3.22, 4.45),
    // Leg 2 climbing NE to Hairpin 2 (y = 5.80)
    new THREE.Vector3(-23.2, 4.25, 3.15),
    new THREE.Vector3(-20.4, 5.25, 2.2),
    new THREE.Vector3(-19.55, 5.8, 0.75), // Hairpin 2 apex (clear of Pylon 1 at -17.8, -2.0)
    new THREE.Vector3(-21.35, 6.28, -0.35),
    // Leg 3 climbing WNW to Hairpin 3 (y = 8.80)
    new THREE.Vector3(-24.8, 7.35, -0.15),
    new THREE.Vector3(-28.4, 8.3, -0.45),
    new THREE.Vector3(-30.15, 8.8, -1.85), // Hairpin 3 apex
    new THREE.Vector3(-28.85, 9.25, -3.55),
    // Leg 4 climbing ENE to Hairpin 4 (y = 10.75)
    new THREE.Vector3(-25.8, 9.95, -3.65),
    new THREE.Vector3(-23.5, 10.45, -3.45),
    new THREE.Vector3(-22.75, 10.75, -4.4), // Hairpin 4 apex (clear of Pylon 2 at -21.2, -5.2)
    // Final ascent through Summit Gate (-23.2, 11.18, -5.8) onto summit plateau (y = 11.20)
    new THREE.Vector3(-23.2, 11.19, -5.8),
    new THREE.Vector3(-23.75, 11.28, -6.95),
  ];

  const roadCurve = new THREE.CatmullRomCurve3(roadWaypoints, false, 'centripetal', 0.5);
  const roadSteps = 160;
  const roadSamples: RibbonSample[] = [];

  for (let i = 0; i <= roadSteps; i++) {
    const t = i / roadSteps;
    const pos = roadCurve.getPointAt(t);
    const tan = roadCurve.getTangentAt(t);
    const hTan = new THREE.Vector3(tan.x, 0, tan.z);
    if (hTan.lengthSq() < 1e-5) hTan.set(-1, 0, 0);
    hTan.normalize();
    const right = new THREE.Vector3().crossVectors(hTan, upVec).normalize();
    const width = THREE.MathUtils.lerp(1.75, 1.05, t);
    roadSamples.push({ pos, tan, right, width, t });
  }

  /**
   * Computes the minimum road deck height anywhere the road corridor (±(roadHalfW + pad))
   * overlaps a rotated rectangular footprint (cx, cz, halfW, halfD, rotY).
   * Returns Infinity when completely outside the road corridor.
   */
  const getMinRoadYOverFootprint = (
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    rotY: number,
    pad: number,
    excludeSummitApron = true
  ): number => {
    const cosR = Math.cos(-rotY);
    const sinR = Math.sin(-rotY);
    let minY = Infinity;
    const lastIdx = excludeSummitApron ? roadSteps - 5 : roadSteps;
    for (let i = 0; i <= lastIdx; i++) {
      const s = roadSamples[i];
      const dx = s.pos.x - cx;
      const dz = s.pos.z - cz;
      const lx = dx * cosR - dz * sinR;
      const lz = dx * sinR + dz * cosR;
      const margin = s.width * 0.5 + pad;
      if (Math.abs(lx) <= halfW + margin && Math.abs(lz) <= halfD + margin) {
        if (s.pos.y < minY) minY = s.pos.y;
      }
    }
    return minY;
  };

  // =========================================================================
  // 1. WESTERN DIORAMA PEDESTAL & FOOTHILL MEADOW BASE (strictly x <= -13.65)
  // =========================================================================
  const westBase = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(24.8, 0.72, 38.8, 1, 0.12), 0x667380),
    cliffVCMatte
  );
  westBase.position.set(-26.2, -0.38, -2.8);
  westBase.receiveShadow = true;

  const westTrim = new THREE.Mesh(
    colorizeGeo(new THREE.BoxGeometry(24.9, 0.1, 38.92), isApoc ? 0x7c8a98 : 0x8c98a6),
    cliffVCMatte
  );
  westTrim.position.set(-26.25, -0.07, -2.8);
  westTrim.receiveShadow = true;

  // Foothill alpine grass floor strictly west of Commercial District (x ∈ [-38.2, -13.7])
  const foothillMeadow = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(24.5, 0.08, 38.2, 1, 0.03), mossBaseHex),
    cliffVCMatte
  );
  foothillMeadow.position.set(-25.95, -0.02, -2.8);
  foothillMeadow.receiveShadow = true;
  staticCliffGroup.add(westBase, westTrim, foothillMeadow);

  // =========================================================================
  // 2. TOWERING MULTI-TIERED MOUNTAIN MASSIF (x ∈ [-38, -13.65], z ∈ [-22, +16.5])
  //    Every block overlapping the road corridor is strictly clamped below minRoadY - 0.36
  //    so ZERO cliff blocks, bands, moss caps, or snow caps ever slice the switchback road!
  // =========================================================================
  // Tuple: [cx, topY, cz, width, depth, rotY, baseSandHex, addMossCap, skipRoadClamp?]
  const cliffSpecs: [number, number, number, number, number, number, number, boolean, boolean?][] = [
    // --- TIER 3: HIGH SUMMIT PLATEAU (-25.0, +11.2, -8.5) & TOWERING BACKDROP CRAGS ---
    // Main SafeHouse & Pylon 3 summit plateau (south edge at z = -6.25 so final ramp climbs cleanly onto it!)
    [-25.2, 11.2, -9.15, 7.6, 5.8, 0.0, sandLight, false, true],
    [-29.2, 11.15, -10.0, 4.4, 5.2, 0.04, sandMid, true, true],
    // Summit gate arrival shelf tucked cleanly under (-23.2, 11.19, -5.8)
    [-23.25, 10.94, -6.18, 2.4, 0.95, 0.0, sandLight, false, true],
    // Towering sculpted mountain crags rising behind SafeHouse (NW backdrop)
    [-26.2, 13.8, -15.0, 7.8, 6.0, -0.05, sandLight, true],
    [-32.2, 14.9, -15.8, 7.2, 7.4, 0.06, sandMid, true],
    [-35.6, 13.2, -11.4, 5.2, 6.6, -0.04, sandDeep, true],
    [-20.8, 12.6, -15.4, 6.2, 6.0, 0.05, sandMid, true],
    [-23.2, 11.6, -12.4, 4.6, 3.6, -0.04, sandLight, true], // Upper spring headwall behind Waterfall 1
    [-31.6, 12.2, -19.2, 9.6, 5.2, 0.03, sandLight, true],
    [-22.0, 12.8, -19.4, 8.8, 5.0, -0.05, sandMid, true],

    // --- TIER 2: UPPER-MID CLIFF TERRACES & WEST MOUNTAIN SHOULDER ---
    // West flank cradling Hairpin 3 (-30.15, 8.8, -1.85) cleanly on its outer/back sides
    [-34.6, 10.6, -6.2, 6.6, 7.6, 0.04, sandMid, true],
    [-35.2, 8.6, 0.4, 5.8, 6.8, -0.05, sandDeep, true],
    [-33.6, 6.2, 5.2, 6.4, 5.6, 0.04, sandMid, true],
    // Stepped sandstone pedestals strictly beneath each switchback tier (clamped below minRoadY!)
    [-29.2, 8.3, -2.0, 4.8, 4.2, -0.04, sandLight, true], // Under Hairpin 3
    [-26.0, 8.8, -4.6, 5.6, 2.2, 0.03, sandMid, true], // Between Leg 4 & Summit Plateau
    [-26.2, 6.8, -1.8, 5.2, 2.2, 0.02, sandLight, true], // Between Leg 3 & Leg 4
    [-24.4, 5.2, 1.4, 5.4, 2.0, -0.03, sandMid, true], // Between Leg 2 & Leg 3
    [-23.4, 2.6, 4.9, 5.6, 2.1, 0.03, sandLight, true], // Grassy cliff island between Leg 1 & Leg 2
    [-26.6, 2.3, 6.2, 4.2, 3.2, 0.04, sandMid, false], // Under Hairpin 1
    [-20.0, 5.2, 0.8, 3.2, 2.8, 0.04, sandLight, false], // Under Hairpin 2
    // Pylon 2 dramatic rock spur directly under (-21.2, 7.4, -5.2)
    [-21.2, 7.4, -5.2, 2.35, 2.2, 0.08, sandLight, true, true],
    // Waterfall 1 plunge shelf & Pool 1 rock basin (y = 6.72)
    [-19.5, 6.72, -6.9, 3.4, 3.8, -0.04, sandWet, false, true],
    [-20.4, 10.52, -9.8, 2.8, 2.8, 0.02, sandWet, false, true], // Upper spring stone bed
    // East / North-East canyon wall framing the waterfall ravine (strictly x <= -13.68!)
    [-16.4, 9.8, -14.8, 5.4, 6.8, -0.04, sandMid, true],
    [-15.8, 8.2, -9.8, 4.2, 5.2, 0.05, sandLight, true],
    [-15.4, 6.4, -5.8, 3.4, 4.4, -0.05, sandMid, true],
    [-16.8, 6.6, -8.2, 2.8, 3.2, 0.04, sandDeep, true],
    [-14.75, 4.6, -15.2, 2.0, 7.0, 0.02, sandDeep, true],
    [-14.7, 3.4, -9.2, 1.8, 6.2, -0.03, sandMid, true],

    // --- TIER 1: LOWER CLIFF TERRACES & RAVINE BUTTRESSES ---
    // Pylon 1 cliff spur directly under (-17.8, 3.5, -2.0)
    [-17.8, 3.5, -2.0, 2.3, 2.2, -0.06, sandLight, true, true],
    // Waterfall 2 plunge basin & lower cascade shelf (y = 2.92)
    [-17.3, 2.92, -3.7, 3.4, 3.4, 0.04, sandWet, false, true],
    [-16.0, 2.92, -1.7, 2.4, 2.8, -0.03, sandWet, false, true], // Channel feeding Waterfall 3
    // Lower east ravine buttress (strictly x <= -13.68, clear of Pylon 0 at (-14.2, 0, 1.4)!)
    [-14.65, 3.2, -3.4, 1.7, 3.6, 0.04, sandMid, true],
    [-14.45, 1.9, -0.8, 1.35, 2.2, -0.05, sandLight, true],

    // --- SOUTH-WEST FOOTHILL RIDGE (z ∈ [8.8, 16.0], kept low y = 1.3..2.5 so HP1 stays 100% visible!) ---
    [-32.2, 2.9, 10.8, 7.6, 5.8, -0.04, sandMid, true],
    [-31.6, 2.2, 14.6, 7.8, 3.8, 0.05, sandDeep, true],
    [-23.8, 2.0, 11.2, 6.6, 4.8, 0.04, sandLight, true],
    [-24.4, 1.6, 14.6, 6.8, 3.6, -0.05, sandMid, true],
    // Low grassy creek bank on east side of lower creek (x ∈ [-15.3, -13.7], z ∈ [7.4, 15.8])
    [-14.55, 1.65, 9.6, 1.5, 4.6, 0.03, sandLight, true],
    [-14.65, 1.25, 13.8, 1.7, 4.2, -0.04, sandMid, true],
  ];

  const placedBlocks: PlacedCliffBlock[] = [];

  for (const [bx, rawTopY, bz, bw, bd, ry, rawHex, rawAddMoss, skipRoadClamp] of cliffSpecs) {
    let topY = rawTopY;
    let addMossCap = rawAddMoss;

    if (!skipRoadClamp) {
      const minRoadY = getMinRoadYOverFootprint(bx, bz, bw * 0.53, bd * 0.53, ry, 0.55);
      if (minRoadY < Infinity) {
        topY = Math.min(topY, minRoadY - 0.36);
        // Disable elevated moss/snow cap if the clamped terrace sits closely under the road deck
        if (topY > minRoadY - 0.52) {
          addMossCap = false;
        }
      }
    }

    if (topY < 0.22) continue;

    const bh = topY + 0.08;
    const cy = topY - bh * 0.5;
    const tint = aerialAmountForY(topY);
    const blockHex = applyAerialTint(rawHex, tint);

    const block = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(bw, bh, bd, 1, 0.18), blockHex), cliffVCMatte);
    block.position.set(bx, cy, bz);
    block.rotation.y = ry;
    block.receiveShadow = true;
    staticCliffGroup.add(block);

    placedBlocks.push({
      cx: bx,
      topY: addMossCap ? topY + 0.08 : topY,
      cz: bz,
      halfW: bw * 0.48,
      halfD: bd * 0.48,
      cosR: Math.cos(-ry),
      sinR: Math.sin(-ry),
    });

    // Subtle stratified mid-band stone ledge on tall cliff blocks (only if safely outside/below road)
    if (topY >= 5.5) {
      const bandTopY = topY * 0.52 + 0.16;
      const bandRoadY = skipRoadClamp
        ? Infinity
        : getMinRoadYOverFootprint(bx, bz, bw * 0.54, bd * 0.54, ry, 0.55);
      if (bandTopY <= bandRoadY - 0.3) {
        const bandHex = applyAerialTint(rawHex === sandLight ? sandMid : sandLight, tint * 0.85);
        const band = new THREE.Mesh(
          colorizeGeo(optimizeRoundedBox(bw * 1.03, 0.32, bd * 1.03, 1, 0.09), bandHex),
          cliffVCMatte
        );
        band.position.set(bx, topY * 0.52, bz);
        band.rotation.y = ry;
        band.receiveShadow = true;
        staticCliffGroup.add(band);
      }
    }

    if (addMossCap) {
      const mHex = applyAerialTint(topY > 8.5 ? mossBrightHex : mossBaseHex, tint);
      const moss = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(bw * 0.91, 0.14, bd * 0.91, 1, 0.05), mHex),
        cliffVCMatte
      );
      moss.position.set(bx, topY + 0.02, bz);
      moss.rotation.y = ry;
      moss.receiveShadow = true;
      staticCliffGroup.add(moss);

      const snowCap = new THREE.Mesh(optimizeRoundedBox(bw * 0.93, 0.16, bd * 0.93, 1, 0.06), snowMat);
      snowCap.position.set(bx, topY + 0.06, bz);
      snowCap.rotation.y = ry;
      cliffSnowGroup.add(snowCap);
    }
  }

  const getTerrainTopAt = (x: number, z: number): number => {
    let bestY = 0.02;
    for (const b of placedBlocks) {
      const dx = x - b.cx;
      const dz = z - b.cz;
      const lx = dx * b.cosR - dz * b.sinR;
      const lz = dx * b.sinR + dz * b.cosR;
      if (Math.abs(lx) <= b.halfW && Math.abs(lz) <= b.halfD) {
        if (b.topY > bestY) bestY = b.topY;
      }
    }
    return bestY;
  };

  // --- DISTANT PALE-TEAL / MINT HORIZON MOUNTAIN RIDGE SILHOUETTES (x ∈ [-46, -8], z ∈ [-26, -15]) ---
  const farRidgeSpecs: [number, number, number, number, number, number, number, number][] = [
    [-41.5, -0.2, -20.5, 9.2, 17.6, 5.4, 0x86b8ad, 0.34],
    [-31.0, -0.2, -23.8, 11.4, 19.8, 5.8, 0x95c3bc, 0.42],
    [-19.5, -0.2, -23.2, 9.8, 16.4, 5.4, 0x9ec9c3, 0.46],
    [-11.8, -0.2, -19.6, 7.6, 12.2, 4.6, 0xa4cec9, 0.5],
    [-43.5, -0.2, -12.5, 6.8, 13.6, 5.6, 0x8dbcb1, 0.3],
  ];
  for (const [rx, rBaseY, rz, sx, sy, sz, hex, blend] of farRidgeSpecs) {
    const ridgeHex = applyAerialTint(isApoc ? 0x73989e : hex, blend);
    const geo = new THREE.ConeGeometry(1.0, 1.0, 9, 2);
    const posAttr = geo.getAttribute('position');
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const normY = y + 0.5;
      const bulge = 1.0 + Math.sin(normY * Math.PI) * 0.34;
      const flatTop = normY > 0.9 ? 0.88 : normY;
      posAttr.setXYZ(i, posAttr.getX(i) * sx * bulge, flatTop * sy, posAttr.getZ(i) * sz * bulge);
    }
    geo.computeVertexNormals();
    colorizeGeo(geo, ridgeHex);
    const ridgeMesh = new THREE.Mesh(geo, cliffVCMatte);
    ridgeMesh.position.set(rx, rBaseY, rz);
    ridgeMesh.receiveShadow = false;
    staticCliffGroup.add(ridgeMesh);
  }

  // =========================================================================
  // 3. TURQUOISE CASCADING CANYON WATERFALL & VALLEY CREEK (y = 10.6 -> 6.8 -> 3.0 -> 0.06)
  // =========================================================================
  const waterDeepHex = isApoc ? 0x3b8ea3 : 0x4cb2c9;
  const waterBrightHex = isApoc ? 0x56adc2 : 0x6ecfe0;
  const waterFallHex = isApoc ? 0x63bdd0 : 0x7fdce9;

  const addFoamPuff = (x: number, y: number, z: number, r: number, flat = 0.48) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 5), foamMat);
    puff.position.set(x, y, z);
    puff.scale.set(1.0, flat, 1.0);
    staticCliffGroup.add(puff);
  };

  const addWaterPool = (x: number, y: number, z: number, rx: number, rz: number) => {
    const tint = aerialAmountForY(y) * 0.65;
    const pool = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(1.0, 1.08, 0.14, 14), applyAerialTint(waterDeepHex, tint)),
      waterVCMat
    );
    pool.position.set(x, y - 0.03, z);
    pool.scale.set(rx, 1.0, rz);
    pool.receiveShadow = true;
    staticCliffGroup.add(pool);

    const inner = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.76, 0.8, 0.04, 12), applyAerialTint(waterBrightHex, tint)),
      waterVCMat
    );
    inner.position.set(x, y + 0.045, z);
    inner.scale.set(rx, 1.0, rz);
    staticCliffGroup.add(inner);
  };

  const addWaterRibbon = (points: THREE.Vector3[], width: number, hex: number) => {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
    const segs = Math.max(10, points.length * 6);
    const positions: number[] = [];
    const colors: number[] = [];
    const prevL = new THREE.Vector3();
    const prevR = new THREE.Vector3();
    const curL = new THREE.Vector3();
    const curR = new THREE.Vector3();

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const hTan = new THREE.Vector3(tan.x, 0, tan.z);
      if (hTan.lengthSq() < 1e-5) hTan.set(0, 0, 1);
      hTan.normalize();
      const right = new THREE.Vector3().crossVectors(hTan, upVec).normalize();
      const hw = width * 0.5;
      curL.copy(p).addScaledVector(right, -hw);
      curR.copy(p).addScaledVector(right, hw);

      if (i > 0) {
        const col = new THREE.Color(applyAerialTint(hex, aerialAmountForY(p.y) * 0.6));
        pushQuad(positions, colors, prevL, prevR, curR, curL, col);
      }
      prevL.copy(curL);
      prevR.copy(curR);
    }
    staticCliffGroup.add(buildColoredMesh(positions, colors, waterVCMat, true));
  };

  const addWaterfallDrop = (
    topPos: THREE.Vector3,
    botPos: THREE.Vector3,
    width: number,
    foamCount: number
  ) => {
    const delta = botPos.clone().sub(topPos);
    const len = delta.length();
    const horiz = Math.hypot(delta.x, delta.z);
    const mid = topPos.clone().add(botPos).multiplyScalar(0.5);

    const dropGroup = new THREE.Group();
    dropGroup.position.copy(mid);
    dropGroup.rotation.order = 'YXZ';
    dropGroup.rotation.y = Math.atan2(delta.x, delta.z);
    dropGroup.rotation.x = -Math.atan2(delta.y, Math.max(0.05, horiz));

    const tint = aerialAmountForY(mid.y) * 0.55;
    const sheet = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(width, 0.24, len + 0.18, 1, 0.08), applyAerialTint(waterFallHex, tint)),
      waterVCMat
    );
    dropGroup.add(sheet);

    for (const sx of [-width * 0.28, 0.02, width * 0.27]) {
      const streak = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.28, len * 0.88), foamMat);
      streak.position.set(sx, 0.03, 0);
      dropGroup.add(streak);
    }
    staticCliffGroup.add(dropGroup);

    const dirXZ = new THREE.Vector3(delta.x, 0, delta.z).normalize();
    const perpXZ = new THREE.Vector3(-dirXZ.z, 0, dirXZ.x);
    for (let i = 0; i < foamCount; i++) {
      const u = foamCount === 1 ? 0 : i / (foamCount - 1) - 0.5;
      addFoamPuff(
        topPos.x + perpXZ.x * u * width * 0.78,
        topPos.y + 0.08,
        topPos.z + perpXZ.z * u * width * 0.78,
        0.18 + (i % 2) * 0.05,
        0.55
      );
      addFoamPuff(
        botPos.x + perpXZ.x * u * width * 0.92 + dirXZ.x * (0.14 + (i % 2) * 0.14),
        botPos.y + 0.12,
        botPos.z + perpXZ.z * u * width * 0.92 + dirXZ.z * (0.14 + (i % 2) * 0.14),
        0.26 + (i % 3) * 0.07,
        0.58
      );
    }
  };

  // Upper spring channel (y = 10.60)
  addWaterPool(-21.0, 10.6, -10.3, 1.05, 1.0);
  addWaterRibbon(
    [
      new THREE.Vector3(-21.1, 10.62, -10.3),
      new THREE.Vector3(-20.6, 10.62, -9.5),
      new THREE.Vector3(-20.2, 10.6, -8.8),
    ],
    1.35,
    waterBrightHex
  );
  // Waterfall 1: y = 10.6 -> 6.8
  addWaterfallDrop(new THREE.Vector3(-20.2, 10.6, -8.8), new THREE.Vector3(-19.6, 6.8, -7.7), 1.45, 4);

  // Pool 1 & upper-mid stream (y = 6.80)
  addWaterPool(-19.4, 6.8, -6.9, 1.38, 1.32);
  addWaterRibbon(
    [
      new THREE.Vector3(-19.4, 6.82, -6.9),
      new THREE.Vector3(-18.95, 6.82, -6.2),
      new THREE.Vector3(-18.55, 6.8, -5.55),
    ],
    1.45,
    waterBrightHex
  );
  // Waterfall 2: y = 6.8 -> 3.0
  addWaterfallDrop(new THREE.Vector3(-18.55, 6.8, -5.55), new THREE.Vector3(-17.85, 3.0, -4.55), 1.62, 5);

  // Pool 2 & lower-mid channel winding east of Pylon 1's spur (y = 3.00)
  addWaterPool(-17.45, 3.0, -3.75, 1.42, 1.28);
  addWaterRibbon(
    [
      new THREE.Vector3(-17.45, 3.02, -3.75),
      new THREE.Vector3(-16.45, 3.02, -2.95),
      new THREE.Vector3(-15.95, 3.02, -1.95),
      new THREE.Vector3(-15.85, 3.0, -0.95),
    ],
    1.48,
    waterBrightHex
  );
  // Waterfall 3: y = 3.0 -> 0.06
  addWaterfallDrop(new THREE.Vector3(-15.85, 3.0, -0.95), new THREE.Vector3(-15.8, 0.06, 0.15), 1.72, 5);

  // Plunge Pool 3 & Valley Creek (y = 0.06) passing cleanly beneath Stone Arch Bridge (-15.6, 3.82)
  addWaterPool(-15.85, 0.06, 1.05, 1.15, 1.2);
  const creekPts = [
    new THREE.Vector3(-15.85, 0.065, 1.05),
    new THREE.Vector3(-15.68, 0.065, 2.35),
    new THREE.Vector3(-15.6, 0.065, 3.85),
    new THREE.Vector3(-15.55, 0.065, 5.95),
    new THREE.Vector3(-16.05, 0.065, 9.2),
    new THREE.Vector3(-17.15, 0.065, 12.8),
    new THREE.Vector3(-18.35, 0.065, 16.05),
  ];
  addWaterRibbon(
    creekPts.map((p) => new THREE.Vector3(p.x, 0.03, p.z)),
    2.15,
    sandWet
  );
  addWaterRibbon(creekPts, 1.66, waterDeepHex);
  addWaterRibbon(
    creekPts.map((p) => new THREE.Vector3(p.x, 0.078, p.z)),
    0.82,
    waterBrightHex
  );

  // Cute riverbank pebbles & foam ripples along lower creek
  const bankRocks: [number, number, number, number][] = [
    [-16.8, 0.14, 1.85, 0.34],
    [-14.75, 0.12, 2.25, 0.26],
    [-16.65, 0.16, 5.45, 0.38],
    [-14.58, 0.14, 5.85, 0.32],
    [-16.95, 0.14, 8.6, 0.35],
    [-15.1, 0.15, 9.8, 0.3],
    [-18.2, 0.16, 12.4, 0.4],
    [-16.1, 0.14, 13.5, 0.34],
    [-18.1, 6.95, -7.2, 0.42],
    [-20.6, 6.95, -6.3, 0.38],
    [-16.2, 3.16, -4.1, 0.4],
    [-18.5, 3.16, -3.2, 0.36],
  ];
  for (const [rx, ry, rz, rr] of bankRocks) {
    if (getMinRoadYOverFootprint(rx, rz, rr, rr, 0, 0.35) < ry + rr) continue;
    const rock = new THREE.Mesh(
      colorizeGeo(new THREE.DodecahedronGeometry(rr, 0), applyAerialTint(sandMid, aerialAmountForY(ry))),
      cliffVCMatte
    );
    rock.position.set(rx, ry, rz);
    rock.scale.set(1.2, 0.68, 1.05);
    rock.rotation.set(0.2, rx * 1.7, 0.1);
    rock.receiveShadow = true;
    staticCliffGroup.add(rock);
  }
  addFoamPuff(-15.62, 0.09, 2.9, 0.16, 0.3);
  addFoamPuff(-15.56, 0.09, 5.1, 0.17, 0.3);
  addFoamPuff(-16.12, 0.09, 9.6, 0.18, 0.3);

  // =========================================================================
  // 4. STONE ARCH BRIDGE (-15.6, 0.35, 3.82) + 4-HAIRPIN SWITCHBACK ROAD MESH
  // =========================================================================
  const roadAsphaltHex = isApoc ? 0x535e6b : 0x646f7d;
  const dashHex = isApoc ? 0xe0bf58 : 0xf4cc4c;
  const railSilverHex = 0xdde4ea;
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dd,
    emissive: 0xf7c648,
    emissiveIntensity: 0.56,
    roughness: 0.32,
  });

  // Sculpted Stone Arch Bridge spanning the turquoise creek at (-15.6, 0.35, 3.82)
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(-15.6, 0.0, 3.82);
  const stoneBridgeHex = isApoc ? 0x9b9891 : 0xc8bba7;
  const stoneCopingHex = isApoc ? 0xb4b0a8 : 0xdfd4c2;

  for (const side of [-1, 1]) {
    const abut = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(0.68, 0.54, 2.18, 1, 0.06), stoneBridgeHex),
      cliffVCMatte
    );
    abut.position.set(side * 1.12, 0.19, 0);
    abut.receiveShadow = true;
    bridgeGroup.add(abut);
  }

  const archSpanHalf = 0.88;
  const archSegs = 7;
  for (const faceZ of [-0.99, 0.99]) {
    for (let i = 0; i < archSegs; i++) {
      const a = Math.PI * (0.1 + (i / (archSegs - 1)) * 0.8);
      const ax = Math.cos(a) * archSpanHalf;
      const ay = 0.06 + Math.sin(a) * 0.27;
      const voussoir = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.32, 0.15, 0.2, 1, 0.03), i === 3 ? stoneCopingHex : stoneBridgeHex),
        cliffVCMatte
      );
      voussoir.position.set(ax, ay, faceZ);
      voussoir.rotation.z = a - Math.PI * 0.5;
      voussoir.receiveShadow = true;
      bridgeGroup.add(voussoir);
    }
    for (const spX of [-0.74, 0.74]) {
      const spandrel = new THREE.Mesh(
        colorizeGeo(new THREE.BoxGeometry(0.58, 0.24, 0.16), stoneBridgeHex),
        cliffVCMatte
      );
      spandrel.position.set(spX, 0.28, faceZ);
      spandrel.receiveShadow = true;
      bridgeGroup.add(spandrel);
    }
    const parapet = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(2.55, 0.28, 0.18, 1, 0.04), stoneCopingHex),
      cliffVCMatte
    );
    parapet.position.set(0, 0.54, faceZ);
    parapet.receiveShadow = true;
    bridgeGroup.add(parapet);

    for (const px of [-1.22, 1.22]) {
      const pillar = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.24, 0.48, 0.24, 1, 0.03), stoneCopingHex),
        cliffVCMatte
      );
      pillar.position.set(px, 0.62, faceZ);
      pillar.receiveShadow = true;
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), lampGlowMat);
      lantern.position.set(px, 0.92, faceZ);
      bridgeGroup.add(pillar, lantern);
    }
  }
  const bridgeSlab = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(2.45, 0.14, 1.98, 1, 0.04), stoneBridgeHex),
    cliffVCMatte
  );
  bridgeSlab.position.set(0, 0.34, 0);
  bridgeSlab.receiveShadow = true;
  bridgeGroup.add(bridgeSlab);
  staticCliffGroup.add(bridgeGroup);

  // Build unified road deck, curbs, solid sandstone retaining walls, dashed yellow centerlines & silver guardrails
  const deckPos: number[] = [];
  const deckCol: number[] = [];
  const railPos: number[] = [];
  const railCol: number[] = [];

  const a0 = new THREE.Vector3();
  const a1 = new THREE.Vector3();
  const b0 = new THREE.Vector3();
  const b1 = new THREE.Vector3();
  const c0 = new THREE.Vector3();
  const c1 = new THREE.Vector3();
  const d0 = new THREE.Vector3();
  const d1 = new THREE.Vector3();

  for (let i = 0; i < roadSteps; i++) {
    const s0 = roadSamples[i];
    const s1 = roadSamples[i + 1];
    const hw0 = s0.width * 0.5;
    const hw1 = s1.width * 0.5;
    const midY = (s0.pos.y + s1.pos.y) * 0.5;
    const midX = (s0.pos.x + s1.pos.x) * 0.5;
    const midZ = (s0.pos.z + s1.pos.z) * 0.5;
    const tint = aerialAmountForY(midY);

    const asphaltColor = new THREE.Color(applyAerialTint(roadAsphaltHex, tint * 0.78));
    const curbColor = new THREE.Color(applyAerialTint(isApoc ? 0x8b959f : 0xd5ccbe, tint * 0.8));
    const wallColor = new THREE.Color(applyAerialTint(sandMid, tint));

    // Top asphalt deck (CCW from above => +Y normal)
    a0.copy(s0.pos).addScaledVector(s0.right, -hw0);
    b0.copy(s1.pos).addScaledVector(s1.right, -hw1);
    c0.copy(s1.pos).addScaledVector(s1.right, hw1);
    d0.copy(s0.pos).addScaledVector(s0.right, hw0);
    pushQuad(deckPos, deckCol, a0, d0, c0, b0, asphaltColor);

    // Side deck edges / curbs (outward -right on left edge, +right on right edge)
    const thick = 0.14;
    a1.copy(a0).setY(a0.y - thick);
    b1.copy(b0).setY(b0.y - thick);
    c1.copy(c0).setY(c0.y - thick);
    d1.copy(d0).setY(d0.y - thick);
    pushQuad(deckPos, deckCol, a0, b0, b1, a1, curbColor);
    pushQuad(deckPos, deckCol, d0, d1, c1, c0, curbColor);

    // Solid battered sandstone retaining walls down into terrain (skipping open bridge arch & gate apron!)
    const overBridge = midX > -16.45 && midX < -14.75 && midZ > 2.8 && midZ < 4.9;
    const inGateApron = midX > -13.7;
    if (!overBridge && !inGateApron && midY > 0.25) {
      const drop0 = Math.max(-0.08, s0.pos.y - 4.4);
      const drop1 = Math.max(-0.08, s1.pos.y - 4.4);
      const batter = 0.15;

      // Left side retaining skirt (outward -right & slightly up)
      const wl0 = s0.pos.clone().addScaledVector(s0.right, -(hw0 + batter));
      wl0.y = drop0;
      const wl1 = s1.pos.clone().addScaledVector(s1.right, -(hw1 + batter));
      wl1.y = drop1;
      pushQuad(deckPos, deckCol, a1, b1, wl1, wl0, wallColor);

      // Right side retaining skirt (outward +right & slightly up)
      const wr0 = s0.pos.clone().addScaledVector(s0.right, hw0 + batter);
      wr0.y = drop0;
      const wr1 = s1.pos.clone().addScaledVector(s1.right, hw1 + batter);
      wr1.y = drop1;
      pushQuad(deckPos, deckCol, d1, wr0, wr1, c1, wallColor);
    }

    // Crisp dashed yellow centerline (2 segments on, 1 segment off; CCW from above => +Y normal)
    if (i % 3 !== 2 && i > 2 && i < roadSteps - 2) {
      const dw0 = THREE.MathUtils.lerp(0.055, 0.036, s0.t);
      const dw1 = THREE.MathUtils.lerp(0.055, 0.036, s1.t);
      const dashColor = new THREE.Color(applyAerialTint(dashHex, tint * 0.55));
      a0.copy(s0.pos).addScaledVector(s0.right, -dw0).addScaledVector(upVec, 0.018);
      b0.copy(s1.pos).addScaledVector(s1.right, -dw1).addScaledVector(upVec, 0.018);
      c0.copy(s1.pos).addScaledVector(s1.right, dw1).addScaledVector(upVec, 0.018);
      d0.copy(s0.pos).addScaledVector(s0.right, dw0).addScaledVector(upVec, 0.018);
      pushQuad(deckPos, deckCol, a0, d0, c0, b0, dashColor);
    }

    // Continuous silver guardrails along both sides (skipping gate mouth, bridge parapets & compound mouth)
    const skipRail = midX > -13.95 || overBridge || s0.t > 0.94;
    if (!skipRail) {
      const rScale0 = THREE.MathUtils.lerp(1.0, 0.56, s0.t);
      const rScale1 = THREE.MathUtils.lerp(1.0, 0.56, s1.t);
      const rCol = new THREE.Color(applyAerialTint(railSilverHex, tint * 0.65));
      for (const side of [-1, 1]) {
        const off0 = side * (hw0 - 0.05);
        const off1 = side * (hw1 - 0.05);
        const yBot0 = s0.pos.y + 0.16 * rScale0;
        const yTop0 = s0.pos.y + 0.24 * rScale0;
        const yBot1 = s1.pos.y + 0.16 * rScale1;
        const yTop1 = s1.pos.y + 0.24 * rScale1;

        const p0t = s0.pos.clone().addScaledVector(s0.right, off0);
        p0t.y = yTop0;
        const p1t = s1.pos.clone().addScaledVector(s1.right, off1);
        p1t.y = yTop1;
        const p1b = p1t.clone();
        p1b.y = yBot1;
        const p0b = p0t.clone();
        p0b.y = yBot0;
        pushQuad(railPos, railCol, p0t, p1t, p1b, p0b, rCol);
        pushQuad(railPos, railCol, p0t, p0b, p1b, p1t, rCol);
      }
    }
  }

  staticCliffGroup.add(buildColoredMesh(deckPos, deckCol, cliffVCMatte, true));
  staticCliffGroup.add(buildColoredMesh(railPos, railCol, cliffVCMetal, true));

  // Guardrail upright posts
  for (let i = 5; i < roadSteps - 4; i += 4) {
    const s = roadSamples[i];
    const overBridge = s.pos.x > -16.55 && s.pos.x < -14.65 && s.pos.z > 2.8 && s.pos.z < 4.9;
    if (s.pos.x > -13.95 || overBridge || s.t > 0.94) continue;
    const rScale = THREE.MathUtils.lerp(1.0, 0.54, s.t);
    const postHex = applyAerialTint(railSilverHex, aerialAmountForY(s.pos.y) * 0.6);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(
        colorizeGeo(new THREE.CylinderGeometry(0.024 * rScale, 0.028 * rScale, 0.26 * rScale, 5), postHex),
        cliffVCMetal
      );
      post.position.copy(s.pos).addScaledVector(s.right, side * (s.width * 0.5 - 0.05));
      post.position.y += 0.12 * rScale;
      staticCliffGroup.add(post);
    }
  }

  // Forced-perspective diminishing roadside lamps (1.0x -> 0.78x -> 0.60x -> 0.46x)
  const lampStops: [number, number, number][] = [
    [0.08, 1.0, 1],
    [0.18, 0.92, -1],
    [0.27, 0.84, 1],
    [0.37, 0.78, -1],
    [0.47, 0.72, 1],
    [0.56, 0.66, -1],
    [0.65, 0.6, 1],
    [0.75, 0.55, -1],
    [0.84, 0.5, 1],
    [0.92, 0.46, -1],
  ];
  for (const [lt, lScale, side] of lampStops) {
    const idx = Math.min(roadSteps, Math.round(lt * roadSteps));
    const s = roadSamples[idx];
    const tint = aerialAmountForY(s.pos.y) * 0.75;
    const poleHex = applyAerialTint(0x5d6a78, tint);
    const lampGroup = new THREE.Group();
    lampGroup.position.copy(s.pos).addScaledVector(s.right, side * (s.width * 0.5 + 0.08 * lScale));
    lampGroup.scale.setScalar(lScale);

    const pole = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.032, 0.044, 0.86, 6), poleHex), cliffVCMetal);
    pole.position.y = 0.43;
    const cap = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.11, 0.08, 7), poleHex), cliffVCMetal);
    cap.position.y = 0.9;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 6), lampGlowMat);
    bulb.position.y = 0.84;
    lampGroup.add(pole, cap, bulb);
    staticCliffGroup.add(lampGroup);
  }

  // Tiny Convex Curve Mirrors mounted cleanly on outer curb apex of all 4 Hairpin Turns!
  const mirrorSpecs: [THREE.Vector3, number, number][] = [
    [new THREE.Vector3(-27.72, 2.8, 6.45), 0.78, 0.92], // Hairpin 1
    [new THREE.Vector3(-18.75, 5.8, 0.68), -2.18, 0.78], // Hairpin 2
    [new THREE.Vector3(-30.9, 8.8, -1.92), 0.85, 0.64], // Hairpin 3
    [new THREE.Vector3(-22.05, 10.75, -4.45), -2.25, 0.52], // Hairpin 4
  ];
  for (const [mPos, mYaw, mScale] of mirrorSpecs) {
    const mirrorGroup = new THREE.Group();
    mirrorGroup.position.copy(mPos);
    mirrorGroup.rotation.y = mYaw;
    mirrorGroup.scale.setScalar(mScale);
    const tint = aerialAmountForY(mPos.y) * 0.7;

    const mPole = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.03, 0.036, 0.95, 6), applyAerialTint(0x96a3b0, tint)),
      cliffVCMetal
    );
    mPole.position.y = 0.46;
    const mRim = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 12), applyAerialTint(0xe87b48, tint)),
      cliffVCMatte
    );
    mRim.rotation.x = Math.PI * 0.5;
    mRim.position.set(0, 0.94, 0.02);
    const mLens = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.15, 10, 8), 0xeef7fc), cliffVCMetal);
    mLens.scale.set(1.0, 1.0, 0.35);
    mLens.position.set(0, 0.94, 0.05);
    mirrorGroup.add(mPole, mRim, mLens);
    staticCliffGroup.add(mirrorGroup);
  }

  // Miniature Summit Gate Pillars framing road arrival at (-23.2, 11.18, -5.8)
  const summitGateGroup = new THREE.Group();
  summitGateGroup.position.set(-23.2, 11.18, -5.8);
  summitGateGroup.rotation.y = 0.36;
  const gateStoneHex = applyAerialTint(0xdad2c4, 0.2);
  const gateTrimHex = applyAerialTint(0x6c7a88, 0.2);
  for (const gx of [-0.68, 0.68]) {
    const p = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.22, 0.66, 0.22, 1, 0.03), gateStoneHex), cliffVCMatte);
    p.position.set(gx, 0.33, 0);
    const cap = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.28, 0.08, 0.28), gateTrimHex), cliffVCMetal);
    cap.position.set(gx, 0.68, 0);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), lampGlowMat);
    lantern.position.set(gx, 0.77, 0);
    summitGateGroup.add(p, cap, lantern);
  }
  staticCliffGroup.add(summitGateGroup);

  // =========================================================================
  // 5. ASCENDING 4-PYLON FORCED-PERSPECTIVE SUPPLY CABLEWAY + ANIMATED BASKET
  // =========================================================================
  const pylonDefs: { pos: THREE.Vector3; scale: number }[] = [
    { pos: new THREE.Vector3(-14.2, 0.0, 1.4), scale: 1.0 },
    { pos: new THREE.Vector3(-17.8, 3.5, -2.0), scale: 0.78 },
    { pos: new THREE.Vector3(-21.2, 7.4, -5.2), scale: 0.58 },
    { pos: new THREE.Vector3(-24.0, 11.2, -7.8), scale: 0.44 },
  ];

  const cableDirXZ = new THREE.Vector3(
    pylonDefs[3].pos.x - pylonDefs[0].pos.x,
    0,
    pylonDefs[3].pos.z - pylonDefs[0].pos.z
  ).normalize();
  const cableYaw = Math.atan2(cableDirXZ.x, cableDirXZ.z);
  const cablePerpSW = new THREE.Vector3(-cableDirXZ.z, 0, cableDirXZ.x).normalize();

  const pylonCrossH = 3.05;
  const pylonArmHalf = 0.56;
  const swCableAnchors: THREE.Vector3[] = [];
  const neCableAnchors: THREE.Vector3[] = [];

  for (const { pos, scale } of pylonDefs) {
    const pGroup = new THREE.Group();
    pGroup.position.copy(pos);
    pGroup.rotation.y = cableYaw;
    pGroup.scale.setScalar(scale);

    const tint = aerialAmountForY(pos.y + 1.5);
    const steelHex = applyAerialTint(0x525d68, tint);
    const steelDarkHex = applyAerialTint(0x3e4752, tint);
    const baseHex = applyAerialTint(0xc8c0b4, tint);

    const plinth = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.92, 0.34, 0.92, 1, 0.05), baseHex), cliffVCMatte);
    plinth.position.y = 0.05;
    pGroup.add(plinth);

    const legTopY = 3.22;
    const legBotY = 0.14;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bPt = new THREE.Vector3(sx * 0.34, legBotY, sz * 0.34);
        const tPt = new THREE.Vector3(sx * 0.11, legTopY, sz * 0.11);
        const seg = tPt.clone().sub(bPt);
        const legLen = seg.length();
        const leg = new THREE.Mesh(
          colorizeGeo(new THREE.CylinderGeometry(0.032, 0.044, legLen, 5), steelHex),
          cliffVCMetal
        );
        leg.position.copy(bPt).add(tPt).multiplyScalar(0.5);
        leg.quaternion.setFromUnitVectors(upVec, seg.clone().normalize());
        pGroup.add(leg);
      }
    }

    for (const frac of [0.28, 0.56, 0.82]) {
      const y = THREE.MathUtils.lerp(legBotY, legTopY, frac);
      const hw = THREE.MathUtils.lerp(0.34, 0.11, frac) * 2.02;
      const barX1 = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(hw, 0.042, 0.042), steelDarkHex), cliffVCMetal);
      barX1.position.set(0, y, hw * 0.5);
      const barX2 = barX1.clone();
      barX2.position.z = -hw * 0.5;
      const barZ1 = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.042, 0.042, hw), steelDarkHex), cliffVCMetal);
      barZ1.position.set(hw * 0.5, y, 0);
      const barZ2 = barZ1.clone();
      barZ2.position.x = -hw * 0.5;
      pGroup.add(barX1, barX2, barZ1, barZ2);
    }

    const crossarm = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(pylonArmHalf * 2.38, 0.095, 0.12, 1, 0.02), steelHex),
      cliffVCMetal
    );
    crossarm.position.y = pylonCrossH;
    const crownCap = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.14, 0.28, 4), steelDarkHex), cliffVCMetal);
    crownCap.position.y = legTopY + 0.14;
    crownCap.rotation.y = Math.PI * 0.25;
    pGroup.add(crossarm, crownCap);

    for (const side of [-1, 1]) {
      const brace = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.52, 0.04, 0.04), steelDarkHex), cliffVCMetal);
      brace.position.set(side * 0.3, pylonCrossH - 0.18, 0);
      brace.rotation.z = side * 0.58;
      const sheave = new THREE.Mesh(
        colorizeGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.055, 8), applyAerialTint(0xd8a64c, tint)),
        cliffVCMetal
      );
      sheave.rotation.z = Math.PI * 0.5;
      sheave.position.set(side * pylonArmHalf, pylonCrossH + 0.02, 0);
      pGroup.add(brace, sheave);
    }

    staticCliffGroup.add(pGroup);

    const topCenter = new THREE.Vector3(pos.x, pos.y + pylonCrossH * scale, pos.z);
    swCableAnchors.push(topCenter.clone().addScaledVector(cablePerpSW, pylonArmHalf * scale));
    neCableAnchors.push(topCenter.clone().addScaledVector(cablePerpSW, -pylonArmHalf * scale));
  }

  const buildCatenaryCurve = (anchors: THREE.Vector3[]): THREE.CatmullRomCurve3 => {
    const pts: THREE.Vector3[] = [];
    const sags = [0.24, 0.19, 0.13];
    for (let i = 0; i < anchors.length; i++) {
      pts.push(anchors[i].clone());
      if (i < anchors.length - 1) {
        const mid = anchors[i].clone().add(anchors[i + 1]).multiplyScalar(0.5);
        mid.y -= sags[i] ?? 0.15;
        pts.push(mid);
      }
    }
    return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  };

  const cableCarCurve = buildCatenaryCurve(swCableAnchors);
  const neCableCurve = buildCatenaryCurve(neCableAnchors);
  const cableSteelHex = 0x3b444e;
  for (const cCurve of [cableCarCurve, neCableCurve]) {
    const cableMesh = new THREE.Mesh(
      colorizeGeo(new THREE.TubeGeometry(cCurve, 64, 0.026, 5, false), cableSteelHex),
      cliffVCMetal
    );
    staticCliffGroup.add(cableMesh);
  }

  // Sleek dark-steel loading guide rail & angled transfer chute linking Pylon 0 (-14.2, 0, 1.4)
  // cleanly eastward toward CABLEWAY_DISTRICT_POS (-12.45, 0, 1.45) — 0 PointLights, castShadow = false
  {
    const p0 = pylonDefs[0].pos;
    const chuteSteelDarkHex = 0x39434e;
    const chuteSteelMidHex = 0x4e5a67;
    const chuteRollerHex = 0xd2dce4;
    const chuteGoldHex = 0xe6ac42;

    const chuteGroup = new THREE.Group();
    chuteGroup.name = 'district_cableway_loading_chute';

    // 1. Angled dark-steel roller transfer chute rising gently from lower dock west edge toward Pylon 0
    const chuteStart = new THREE.Vector3(CABLEWAY_DISTRICT_POS.x - 0.62, 0.44, CABLEWAY_DISTRICT_POS.z - 0.03);
    const chuteEnd = new THREE.Vector3(p0.x + 0.12, 1.04, p0.z);
    const chuteDelta = chuteEnd.clone().sub(chuteStart);
    const chuteLen = chuteDelta.length();
    const chuteHoriz = Math.hypot(chuteDelta.x, chuteDelta.z);
    const chuteMid = chuteStart.clone().add(chuteEnd).multiplyScalar(0.5);

    const chuteRamp = new THREE.Group();
    chuteRamp.position.copy(chuteMid);
    chuteRamp.rotation.order = 'YXZ';
    chuteRamp.rotation.y = Math.atan2(chuteDelta.x, chuteDelta.z);
    chuteRamp.rotation.x = -Math.atan2(chuteDelta.y, Math.max(0.05, chuteHoriz));

    const chuteBed = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(0.62, 0.065, chuteLen + 0.1, 1, 0.015), chuteSteelMidHex),
      cliffVCMetal
    );
    chuteBed.receiveShadow = true;
    chuteRamp.add(chuteBed);

    for (const side of [-1, 1]) {
      const sideRail = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.065, 0.16, chuteLen + 0.12, 1, 0.015), chuteSteelDarkHex),
        cliffVCMetal
      );
      sideRail.position.set(side * 0.31, 0.055, 0);
      const accentTrim = new THREE.Mesh(
        colorizeGeo(new THREE.BoxGeometry(0.024, 0.042, chuteLen + 0.02), chuteGoldHex),
        cliffVCMatte
      );
      accentTrim.position.set(side * 0.345, 0.095, 0);
      chuteRamp.add(sideRail, accentTrim);
    }

    const rollerCount = 5;
    for (let i = 0; i < rollerCount; i++) {
      const frac = (i / (rollerCount - 1) - 0.5) * (chuteLen * 0.8);
      const roller = new THREE.Mesh(
        colorizeGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.54, 8), chuteRollerHex),
        cliffVCMetal
      );
      roller.rotation.z = Math.PI * 0.5;
      roller.position.set(0, 0.055, frac);
      chuteRamp.add(roller);
    }
    chuteGroup.add(chuteRamp);

    // Twin grounded dark-steel chute support trestles (strictly zero floating legs)
    for (const frac of [0.28, 0.72]) {
      const pt = chuteStart.clone().lerp(chuteEnd, frac);
      const legH = Math.max(0.28, pt.y - 0.02);
      for (const lz of [-0.26, 0.26]) {
        const leg = new THREE.Mesh(
          colorizeGeo(new THREE.CylinderGeometry(0.032, 0.038, legH, 6), chuteSteelDarkHex),
          cliffVCMetal
        );
        leg.position.set(pt.x, legH * 0.5, pt.z + lz);
        chuteGroup.add(leg);
      }
      const tie = new THREE.Mesh(
        colorizeGeo(new THREE.BoxGeometry(0.05, 0.05, 0.56), chuteSteelDarkHex),
        cliffVCMetal
      );
      tie.position.set(pt.x, legH * 0.52, pt.z);
      chuteGroup.add(tie);
    }

    // 2. Overhead dark-steel loading guide rail linking Pylon 0 transfer collar to lower dock gantry
    const railStart = new THREE.Vector3(p0.x + 0.02, 2.22, p0.z);
    const railEnd = new THREE.Vector3(CABLEWAY_DISTRICT_POS.x - 0.52, 2.22, CABLEWAY_DISTRICT_POS.z - 0.03);
    const railDelta = railEnd.clone().sub(railStart);
    const railLen = railDelta.length();
    const railMid = railStart.clone().add(railEnd).multiplyScalar(0.5);

    const railGroup = new THREE.Group();
    railGroup.position.copy(railMid);
    railGroup.rotation.y = Math.atan2(railDelta.x, railDelta.z);

    const mainBeam = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(0.11, 0.13, railLen + 0.08, 1, 0.015), chuteSteelDarkHex),
      cliffVCMetal
    );
    const lowerTrack = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(0.18, 0.04, railLen + 0.04), chuteSteelMidHex),
      cliffVCMetal
    );
    lowerTrack.position.y = -0.075;
    railGroup.add(mainBeam, lowerTrack);
    chuteGroup.add(railGroup);

    // Diagonal gusset brace & brass transfer guide sheave at Pylon 0 junction
    const braceStart = new THREE.Vector3(p0.x + 0.12, 1.68, p0.z);
    const braceEnd = railStart.clone().lerp(railEnd, 0.36);
    const braceDelta = braceEnd.clone().sub(braceStart);
    const gusset = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.026, 0.028, braceDelta.length(), 6), chuteSteelDarkHex),
      cliffVCMetal
    );
    gusset.position.copy(braceStart).add(braceEnd).multiplyScalar(0.5);
    gusset.quaternion.setFromUnitVectors(upVec, braceDelta.clone().normalize());
    const guidePulley = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.055, 8), chuteGoldHex),
      cliffVCMetal
    );
    guidePulley.rotation.x = Math.PI * 0.5;
    guidePulley.position.set(p0.x + 0.16, 2.13, p0.z + 0.08);
    chuteGroup.add(gusset, guidePulley);

    staticCliffGroup.add(chuteGroup);
  }

  // Animated Hanging Matte-Clay Supply Cable Car Basket
  const cableCarGroup = new THREE.Group();
  cableCarGroup.name = 'district_supply_cable_car';
  cableCarGroup.userData.noMerge = true;
  cliffGroup.add(cableCarGroup);

  const trolleyMat = mat(0x4a5562, 0.44, 0.34);
  const wheelMat = mat(0xdca84e, 0.42, 0.32);
  const basketWoodMat = mat(0xc48b52, 0.72, 0.04);
  const basketTrimMat = mat(0x9a693b, 0.74, 0.05);

  const trolleyPivot = new THREE.Group();
  trolleyPivot.rotation.x = -0.615;
  const carriageBar = new THREE.Mesh(optimizeRoundedBox(0.12, 0.09, 0.46, 1, 0.02), trolleyMat);
  carriageBar.position.set(0, 0.04, 0);
  trolleyPivot.add(carriageBar);
  for (const wz of [-0.15, 0.15]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 10), wheelMat);
    wheel.rotation.z = Math.PI * 0.5;
    wheel.position.set(0, 0.05, wz);
    trolleyPivot.add(wheel);
  }
  cableCarGroup.add(trolleyPivot);

  const hangerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 6), trolleyMat);
  hangerStem.position.set(0, -0.19, 0);
  const hangerCross = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.042, 0.045), trolleyMat);
  hangerCross.position.set(0, -0.4, 0);
  cableCarGroup.add(hangerStem, hangerCross);
  for (const hx of [-0.26, 0.26]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.042), trolleyMat);
    arm.position.set(hx, -0.54, 0);
    cableCarGroup.add(arm);
  }

  const basketBody = new THREE.Mesh(optimizeRoundedBox(0.54, 0.36, 0.68, 1, 0.05), basketWoodMat);
  basketBody.position.set(0, -0.78, 0);
  const basketRim = new THREE.Mesh(optimizeRoundedBox(0.58, 0.065, 0.72, 1, 0.02), basketTrimMat);
  basketRim.position.set(0, -0.61, 0);
  const crateRed = new THREE.Mesh(optimizeRoundedBox(0.22, 0.18, 0.22, 1, 0.03), mat(0xe36b5b, 0.64, 0.04));
  crateRed.position.set(-0.1, -0.54, -0.12);
  const crateMint = new THREE.Mesh(optimizeRoundedBox(0.2, 0.16, 0.24, 1, 0.03), mat(0x69c7a4, 0.62, 0.04));
  crateMint.position.set(0.11, -0.55, 0.11);
  const crateWater = new THREE.Mesh(optimizeRoundedBox(0.18, 0.14, 0.18, 1, 0.03), mat(0x5eb8e0, 0.56, 0.06));
  crateWater.position.set(-0.1, -0.56, 0.16);
  const basketLantern = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), lampGlowMat);
  basketLantern.position.set(0, -0.78, 0.36);
  cableCarGroup.add(basketBody, basketRim, crateRed, crateMint, crateWater, basketLantern);

  // Stacked Matte-Clay Dispatched Cargo Crates (cream, coral, mint, butter-yellow; shown during uphill launch!)
  const cableCarCargoMesh = new THREE.Group();
  cableCarCargoMesh.name = 'district_cable_car_cargo';
  const cargoCrateSpecs: [number, number, number, number, number, number, number, number, number][] = [
    // [x, y, z, w, h, d, rotY, boxHex, strapHex]
    [-0.12, -0.46, 0.17, 0.26, 0.21, 0.24, 0.08, 0xf7f1e3, 0xd8b17b], // Cream
    [0.13, -0.46, 0.16, 0.24, 0.2, 0.24, -0.1, 0xf28d77, 0xfbf5e8], // Coral
    [-0.11, -0.46, -0.17, 0.25, 0.2, 0.24, 0.12, 0x6fd1ab, 0xfbf5e8], // Mint
    [0.12, -0.45, -0.16, 0.25, 0.21, 0.24, -0.09, 0xf7cf5c, 0xd99e2e], // Butter-yellow
    [0.0, -0.29, 0.16, 0.24, 0.17, 0.22, 0.14, 0xf9d86c, 0xfff8e6], // Top butter-yellow parcel
  ];
  for (const [cx, cy, cz, cw, ch, cd, cry, boxHex, strapHex] of cargoCrateSpecs) {
    const crateGrp = new THREE.Group();
    crateGrp.position.set(cx, cy, cz);
    crateGrp.rotation.y = cry;
    const boxMesh = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(cw, ch, cd, 1, 0.03), boxHex),
      cliffVCMatte
    );
    const strap = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(cw + 0.014, ch * 0.22, cd + 0.014), strapHex),
      cliffVCMatte
    );
    strap.position.y = ch * 0.12;
    crateGrp.add(boxMesh, strap);
    cableCarCargoMesh.add(crateGrp);
  }
  mergeStaticSubtree(cableCarCargoMesh, { convertToLambert: true });
  cableCarCargoMesh.userData.noMerge = true;
  cableCarCargoMesh.visible = false;
  cableCarGroup.add(cableCarCargoMesh);

  cableCarGroup.position.copy(cableCarCurve.getPointAt(0));

  // =========================================================================
  // 6. DISTANT 0.72x MINIATURE HILLTOP SAFE HOUSE AT (-25.0, +11.2, -8.5)
  // =========================================================================
  const summitTint = 0.2;
  const summitStatic = new THREE.Group();
  summitStatic.position.copy(SUMMIT_ORIGIN);
  summitStatic.scale.setScalar(SUMMIT_SCALE);
  staticCliffGroup.add(summitStatic);

  const summitSnowSub = new THREE.Group();
  summitSnowSub.position.copy(SUMMIT_ORIGIN);
  summitSnowSub.scale.setScalar(SUMMIT_SCALE);
  cliffSnowGroup.add(summitSnowSub);

  const summitDynamic = new THREE.Group();
  summitDynamic.position.copy(SUMMIT_ORIGIN);
  summitDynamic.scale.setScalar(SUMMIT_SCALE);
  summitDynamic.userData.noMerge = true;
  cliffGroup.add(summitDynamic);

  const hilltopEmissiveGroup = new THREE.Group();
  hilltopEmissiveGroup.position.copy(SUMMIT_ORIGIN);
  hilltopEmissiveGroup.scale.setScalar(SUMMIT_SCALE);
  cliffGroup.add(hilltopEmissiveGroup);

  const grassPad = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(4.85, 0.14, 4.55, 1, 0.04), applyAerialTint(mossBrightHex, summitTint)),
    cliffVCMatte
  );
  grassPad.position.y = 0.05;
  grassPad.receiveShadow = true;
  const summitSnow = new THREE.Mesh(optimizeRoundedBox(4.78, 0.09, 4.48, 1, 0.03), snowMat);
  summitSnow.position.y = 0.11;
  summitStatic.add(grassPad);
  summitSnowSub.add(summitSnow);

  const planterBox = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(0.95, 0.18, 0.56, 1, 0.03), applyAerialTint(0xb8824e, summitTint)),
    cliffVCMatte
  );
  planterBox.position.set(-1.35, 0.18, 1.32);
  const planterCrops = new THREE.Mesh(
    colorizeGeo(new THREE.BoxGeometry(0.82, 0.14, 0.44), applyAerialTint(0x5eb868, summitTint)),
    cliffVCMatte
  );
  planterCrops.position.set(-1.35, 0.28, 1.32);
  const miniPond = new THREE.Mesh(
    colorizeGeo(new THREE.CylinderGeometry(0.46, 0.48, 0.06, 10), applyAerialTint(waterBrightHex, summitTint * 0.6)),
    waterVCMat
  );
  miniPond.position.set(1.38, 0.12, -1.22);
  summitStatic.add(planterBox, planterCrops, miniPond);

  const houseOffset = new THREE.Vector3(-0.42, 0.12, -0.36);
  const houseStatic = new THREE.Group();
  houseStatic.position.copy(houseOffset);
  summitStatic.add(houseStatic);

  const houseEmissive = new THREE.Group();
  houseEmissive.position.copy(houseOffset);
  hilltopEmissiveGroup.add(houseEmissive);

  const houseSnowSub = new THREE.Group();
  houseSnowSub.position.copy(houseOffset);
  summitSnowSub.add(houseSnowSub);

  const roofTrimHex = applyAerialTint(0x6c7a88, summitTint);
  const roofTrim = mat(roofTrimHex, 0.56, 0.18);

  const mainBody = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(2.85, 1.05, 1.95, 1, 0.06), applyAerialTint(0xf2ece0, summitTint)),
    cliffVCMatte
  );
  mainBody.position.y = 0.52;
  mainBody.receiveShadow = true;
  const roofCap = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(2.96, 0.14, 2.06), roofTrimHex), cliffVCMetal);
  roofCap.position.y = 1.08;
  roofCap.receiveShadow = true;
  const woodBase = new THREE.Mesh(
    colorizeGeo(new THREE.BoxGeometry(2.92, 0.18, 2.02), applyAerialTint(0xc99156, summitTint)),
    cliffVCMatte
  );
  woodBase.position.y = 0.12;
  woodBase.receiveShadow = true;
  const miniDoor = new THREE.Mesh(
    colorizeGeo(new THREE.BoxGeometry(0.46, 0.74, 0.08), applyAerialTint(0x707d8a, summitTint)),
    cliffVCMetal
  );
  miniDoor.position.set(0.95, 0.44, 0.98);
  miniDoor.receiveShadow = true;
  houseStatic.add(mainBody, roofCap, woodBase, miniDoor);

  const warmWindowMat = new THREE.MeshStandardMaterial({
    color: 0xfff6df,
    emissive: 0xffd07a,
    emissiveIntensity: 0.48,
    roughness: 0.28,
  });
  warmWindowMat.userData.noDedupe = true;
  warmWindowMat.userData.baseEmissive = 0.48;
  hilltopWarmMats.push(warmWindowMat);

  const southWin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.5, 0.06), warmWindowMat);
  southWin.position.set(-0.32, 0.58, 0.98);
  const eastWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 1.24), warmWindowMat);
  eastWin.position.set(1.43, 0.58, -0.05);
  houseEmissive.add(southWin, eastWin);

  const fairyMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e2,
    emissive: 0xffd573,
    emissiveIntensity: 0.62,
    roughness: 0.28,
  });
  fairyMat.userData.noDedupe = true;
  fairyMat.userData.baseEmissive = 0.62;
  hilltopWarmMats.push(fairyMat);
  const bulbGeo = new THREE.SphereGeometry(0.052, 6, 5);
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(bulbGeo, fairyMat);
    b.position.set(-1.25 + i * 0.5, 1.0, 1.06);
    houseEmissive.add(b);
  }
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(bulbGeo, fairyMat);
    b.position.set(1.5, 1.0, -0.75 + i * 0.5);
    houseEmissive.add(b);
  }

  // 2F Crystal Pastel-Mint Daylight Greenhouse
  const greenFrameHex = applyAerialTint(0x9bd6be, summitTint * 0.85);
  const greenFrame = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(1.58, 0.68, 1.18, 1, 0.04), greenFrameHex),
    cliffVCMatte
  );
  greenFrame.position.set(-0.46, 1.48, -0.22);
  greenFrame.receiveShadow = true;
  const greenGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe8faf4,
    emissive: 0xb8ebd9,
    emissiveIntensity: 0.18,
    transparent: true,
    opacity: 0.66,
    roughness: 0.18,
  });
  greenGlassMat.userData.noDedupe = true;
  greenGlassMat.userData.baseEmissive = 0.18;
  hilltopWarmMats.push(greenGlassMat);
  const greenGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 1.08), greenGlassMat);
  greenGlass.position.set(-0.46, 1.48, -0.22);
  const greenRidge = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.62, 0.1, 0.18), greenFrameHex), cliffVCMatte);
  greenRidge.position.set(-0.46, 1.84, -0.22);
  greenRidge.receiveShadow = true;
  const cropMat = mat(applyAerialTint(0x57b868, summitTint * 0.5), 0.72, 0.02, {
    emissive: 0x3b8f4c,
    emissiveIntensity: 0.08,
  });
  const cropBed = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.72), cropMat);
  cropBed.position.set(-0.46, 1.32, -0.22);
  houseStatic.add(greenFrame, greenRidge, cropBed);
  houseEmissive.add(greenGlass);

  // Rooftop Tilted Solar Panel Array
  const pvCellMat = new THREE.MeshStandardMaterial({
    color: applyAerialTint(0x455c75, summitTint * 0.5),
    emissive: 0x3c5875,
    emissiveIntensity: 0.14,
    roughness: 0.36,
    metalness: 0.32,
  });
  for (let p = 0; p < 2; p++) {
    const panel = new THREE.Group();
    panel.position.set(0.72, 1.24, -0.45 + p * 0.68);
    panel.rotation.x = 0.28;
    const frame = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(0.78, 0.05, 0.52), applyAerialTint(0xdde5ec, summitTint)),
      cliffVCMetal
    );
    frame.receiveShadow = true;
    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.058, 0.44), pvCellMat);
    panel.add(frame, cell);
    houseStatic.add(panel);
  }

  const houseSnow1 = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.1, 2.02), snowMat);
  houseSnow1.position.set(0, 1.18, 0);
  const houseSnow2 = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 1.22), snowMat);
  houseSnow2.position.set(-0.46, 1.88, -0.22);
  houseSnowSub.add(houseSnow1, houseSnow2);

  // 360° Matte Brushed-Mint / Pewter Perimeter Security Fence Ring
  const fenceGlowMat = new THREE.MeshStandardMaterial({
    color: 0xb8d8ce,
    emissive: 0x67c9a6,
    emissiveIntensity: 0.2,
    roughness: 0.42,
    metalness: 0.22,
  });
  fenceGlowMat.userData.noDedupe = true;
  fenceGlowMat.userData.baseEmissive = 0.2;
  hilltopFenceMats.push(fenceGlowMat);

  const fx = 2.25;
  const fz = 2.08;
  const fencePosts: [number, number][] = [
    [-fx, -fz],
    [-0.75, -fz],
    [0.75, -fz],
    [fx, -fz],
    [fx, -0.7],
    [fx, 0.7],
    [fx, fz],
    [-fx, -0.7],
    [-fx, 0.7],
    [-fx, fz],
    [-0.75, fz],
    [0.55, fz],
  ];
  const postMetalHex = applyAerialTint(0x8c96a0, summitTint);
  for (const [px, pz] of fencePosts) {
    const post = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.7, 6), postMetalHex), cliffVCMetal);
    post.position.set(px, 0.45, pz);
    post.receiveShadow = true;
    const ins = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), fenceGlowMat);
    ins.position.set(px, 0.82, pz);
    summitStatic.add(post);
    hilltopEmissiveGroup.add(ins);
  }

  for (const wy of [0.56, 0.78]) {
    const northWire = new THREE.Mesh(new THREE.BoxGeometry(fx * 2, 0.035, 0.035), fenceGlowMat);
    northWire.position.set(0, wy, -fz);
    const westWire = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, fz * 2), fenceGlowMat);
    westWire.position.set(-fx, wy, 0);
    const eastWire = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, fz * 2), fenceGlowMat);
    eastWire.position.set(fx, wy, 0);
    const southLeftWire = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.035, 0.035), fenceGlowMat);
    southLeftWire.position.set(-0.85, wy, fz);
    hilltopEmissiveGroup.add(northWire, westWire, eastWire, southLeftWire);
  }

  const pulseMat = new THREE.MeshStandardMaterial({
    color: 0xf2fcf8,
    emissive: 0x9ef0d2,
    emissiveIntensity: 0.48,
    roughness: 0.3,
  });
  pulseMat.userData.noDedupe = true;
  pulseMat.userData.baseEmissive = 0.48;
  hilltopFenceMats.push(pulseMat);
  for (let i = 0; i < 2; i++) {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 6), pulseMat);
    orb.position.set(-fx, 0.78, -fz);
    orb.userData.noMerge = true;
    summitDynamic.add(orb);
    hilltopFencePulses.push({ mesh: orb, t: i * 0.5 });
  }

  // Mini Hilltop Guard Watchtower + Sweeping Volumetric Searchlight Cone (8.5m world beam through mist!)
  const towerStatic = new THREE.Group();
  towerStatic.position.set(1.92, 0.1, 1.62);
  summitStatic.add(towerStatic);

  const towerEmissive = new THREE.Group();
  towerEmissive.position.set(1.92, 0.1, 1.62);
  hilltopEmissiveGroup.add(towerEmissive);

  const towerLegHex = applyAerialTint(0x9e744c, summitTint);
  for (const lx of [-0.22, 0.22]) {
    for (const lz of [-0.22, 0.22]) {
      const leg = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.025, 0.035, 1.38, 6), towerLegHex), cliffVCMatte);
      leg.position.set(lx, 0.69, lz);
      leg.receiveShadow = true;
      towerStatic.add(leg);
    }
  }
  const booth = new THREE.Mesh(
    colorizeGeo(optimizeRoundedBox(0.68, 0.52, 0.68, 1, 0.04), applyAerialTint(0xc4905a, summitTint)),
    cliffVCMatte
  );
  booth.position.y = 1.56;
  booth.receiveShadow = true;
  const boothRoof = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.8, 0.1, 0.8), roofTrimHex), cliffVCMetal);
  boothRoof.position.y = 1.86;
  boothRoof.receiveShadow = true;
  const boothGlow = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.18, 0.71), warmWindowMat);
  boothGlow.position.y = 1.58;
  towerStatic.add(booth, boothRoof);
  towerEmissive.add(boothGlow);

  const hilltopSearchlightPivot = new THREE.Group();
  hilltopSearchlightPivot.position.set(1.92 + 0.18, 0.1 + 1.46, 1.62 + 0.22);
  hilltopSearchlightPivot.userData.noMerge = true;
  summitDynamic.add(hilltopSearchlightPivot);

  const headGroup = new THREE.Group();
  headGroup.rotation.order = 'YXZ';
  headGroup.rotation.y = 0.64;
  headGroup.rotation.x = 0.62;
  hilltopSearchlightPivot.add(headGroup);

  const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.22, 8), roofTrim);
  lampHousing.rotation.x = Math.PI / 2;
  const lampLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 6),
    new THREE.MeshStandardMaterial({
      color: 0xfff8e2,
      emissive: 0xffd373,
      emissiveIntensity: 0.68,
      roughness: 0.25,
    })
  );
  lampLens.position.set(0, 0, 0.11);
  headGroup.add(lampHousing, lampLens);

  const beamAlphaTex = getHilltopBeamAlphaTexture();
  const coneLen = 8.5 / SUMMIT_SCALE;
  const coneGeo = new THREE.ConeGeometry(1.75, coneLen, 16, 1, true);
  coneGeo.translate(0, -coneLen / 2, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const hilltopSearchlightConeMat = new THREE.MeshBasicMaterial({
    color: 0xffe7a8,
    alphaMap: beamAlphaTex,
    transparent: true,
    opacity: 0.09,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  hilltopSearchlightConeMat.userData.noDedupe = true;
  const coneMesh = new THREE.Mesh(coneGeo, hilltopSearchlightConeMat);
  coneMesh.position.set(0, 0, 0.11);
  headGroup.add(coneMesh);

  // =========================================================================
  // 7. FORCED-PERSPECTIVE ALPINE PINES (grounded directly on placedBlocks, strictly clear of road!)
  // =========================================================================
  // Tuple: [px, pz, scale] — elevation py is queried live from getTerrainTopAt(px, pz) so ZERO pines float!
  const pineCoords: [number, number, number][] = [
    // Foothills & South-West Ridge (1.02x .. 1.10x, clear of HP1 sightline)
    [-14.55, 8.6, 1.08],
    [-14.6, 10.8, 1.04],
    [-14.65, 14.3, 1.1],
    [-21.4, 11.4, 1.04],
    [-24.2, 12.2, 1.02],
    [-22.6, 14.8, 1.08],
    [-26.0, 14.5, 1.04],
    [-30.4, 14.4, 1.02],
    [-14.45, -0.6, 1.02],
    // Mid-Cliff Terraces, Grassy Switchback Islands & Ravine Rim (0.72x .. 0.84x)
    [-32.2, 10.6, 0.84],
    [-34.4, 9.6, 0.82],
    [-33.2, 5.4, 0.8],
    [-31.6, 4.2, 0.78],
    [-23.2, 5.0, 0.78], // Lush island between Leg 1 & Leg 2!
    [-24.6, 1.4, 0.74], // Island between Leg 2 & Leg 3!
    [-14.65, -3.5, 0.78],
    [-14.7, -7.8, 0.75],
    [-15.4, -5.6, 0.74],
    [-15.8, -9.6, 0.7],
    // Upper Cliffs & Summit Plateau Backdrop (0.48x .. 0.62x)
    [-35.0, 0.8, 0.62],
    [-34.2, -4.8, 0.58],
    [-35.4, -7.6, 0.56],
    [-29.6, -8.8, 0.54],
    [-28.8, -11.4, 0.52],
    [-26.8, -11.6, 0.52],
    [-23.6, -11.6, 0.5],
    [-22.2, -12.8, 0.52],
    [-25.2, -14.4, 0.5],
    [-28.2, -15.4, 0.52],
    [-31.8, -14.8, 0.5],
    [-34.6, -11.2, 0.52],
    [-20.4, -14.8, 0.5],
    [-16.4, -14.2, 0.56],
    [-17.4, -12.8, 0.58],
  ];

  for (const [px, pz, scale] of pineCoords) {
    // Strictly skip any tree encroaching on the switchback road corridor
    if (getMinRoadYOverFootprint(px, pz, 0.5 * scale, 0.5 * scale, 0, 0.45, false) < Infinity) {
      continue;
    }
    const py = getTerrainTopAt(px, pz);
    const tint = aerialAmountForY(py);
    const tree = new THREE.Group();
    tree.position.set(px, py - 0.03, pz);
    tree.scale.setScalar(scale);

    const trunk = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.46, 6), applyAerialTint(0x8c6244, tint)),
      cliffVCMatte
    );
    trunk.position.y = 0.23;
    const tier1 = new THREE.Mesh(
      colorizeGeo(new THREE.ConeGeometry(0.46, 0.66, 7), applyAerialTint(0x4d9455, tint)),
      cliffVCMatte
    );
    tier1.position.y = 0.68;
    const tier2 = new THREE.Mesh(
      colorizeGeo(new THREE.ConeGeometry(0.36, 0.58, 7), applyAerialTint(0x5ea864, tint)),
      cliffVCMatte
    );
    tier2.position.y = 1.06;
    const tier3 = new THREE.Mesh(
      colorizeGeo(new THREE.ConeGeometry(0.24, 0.48, 7), applyAerialTint(0x72bd74, tint)),
      cliffVCMatte
    );
    tier3.position.y = 1.4;
    tree.add(trunk, tier1, tier2, tier3);
    tree.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    staticCliffGroup.add(tree);

    const snowCone = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.36, 7), snowMat);
    snowCone.position.set(px, py - 0.03 + 1.5 * scale, pz);
    snowCone.scale.setScalar(scale);
    snowCone.receiveShadow = true;
    cliffSnowGroup.add(snowCone);
  }

  // 2 Soft Translucent Mid-Cliff Ridge Mist Sheets (y = +5.2 and y = +7.4, visible even on clear days!)
  const mistTex = getRidgeMistTexture();
  const ridgeMistMeshes: THREE.Mesh[] = [];
  const ridgeMistMats: THREE.MeshBasicMaterial[] = [];
  const mistSpecs: [number, number, number, number, number][] = [
    [-20.2, 5.2, -1.8, 15.0, 9.6],
    [-23.4, 7.4, -5.8, 16.8, 10.6],
  ];
  for (let i = 0; i < mistSpecs.length; i++) {
    const [mx, my, mz, mw, md] = mistSpecs[i];
    const mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: 0xdceefa,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mistMat.userData.noDedupe = true;
    const mistMesh = new THREE.Mesh(new THREE.PlaneGeometry(mw, md), mistMat);
    mistMesh.rotation.x = -Math.PI * 0.5;
    mistMesh.position.set(mx, my, mz);
    mistMesh.castShadow = false;
    mistMesh.receiveShadow = false;
    mistMesh.renderOrder = 2;
    mistMesh.userData.noMerge = true;
    mistMesh.userData.baseX = mx;
    mistMesh.userData.baseZ = mz;
    cliffGroup.add(mistMesh);
    ridgeMistMeshes.push(mistMesh);
    ridgeMistMats.push(mistMat);
  }

  // Enforce castShadow = false on EVERY vista mesh before batching so zero extra shadow buckets split!
  cliffGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
    }
  });

  // Batch emissive hilltop details cleanly
  mergeStaticSubtree(hilltopEmissiveGroup, { convertToLambert: false });
  hilltopEmissiveGroup.userData.noMerge = true;

  // Batch ALL static mountain massif, far hills, waterfall, bridge, switchback road, pylons, cables, pines & hilltop structure
  mergeStaticSubtree(staticCliffGroup, { convertToLambert: true });

  // Batch ALL blizzard snow-cap meshes into 1 single draw call, hidden until blizzard
  mergeStaticSubtree(cliffSnowGroup, { convertToLambert: true });
  cliffSnowGroup.userData.noMerge = true;
  cliffSnowGroup.visible = false;

  return {
    cliffSnowGroup,
    hilltopWarmMats,
    hilltopFenceMats,
    hilltopSearchlightPivot,
    hilltopSearchlightConeMat,
    hilltopFencePulses,
    cableCarGroup,
    cableCarCargoMesh,
    cableCarCurve,
    ridgeMistMeshes,
    ridgeMistMats,
    hilltopFenceHalfX: fx,
    hilltopFenceHalfZ: fz,
  };
}
