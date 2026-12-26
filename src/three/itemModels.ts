import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ItemId } from '../data/items';
import { mergeStaticSubtree } from './batching';
import { markShared, markSubtreeShared } from './dispose';
import {
  getAntibioticsLabelTexture,
  getBeefMarbleTexture,
  getCardboardTexture,
  getColaLabelTexture,
  getHazardStripeTexture,
  getHotpotBrothTexture,
  getLuncheonLabelTexture,
} from './materials';

const itemTexCache = new Map<string, THREE.CanvasTexture>();

function makeItemTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const existing = itemTexCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  markShared(tex);
  itemTexCache.set(key, tex);
  return tex;
}

function getN95BoxTexture(): THREE.CanvasTexture {
  return makeItemTex('item_n95_box', 192, 160, (ctx, w, h) => {
    ctx.fillStyle = '#f4fbfb';
    ctx.fillRect(0, 0, w, h);

    // Clinical-teal top & bottom stripes
    ctx.fillStyle = '#159c9c';
    ctx.fillRect(0, 0, w, 30);
    ctx.fillStyle = '#4ad4cc';
    ctx.fillRect(0, 30, w, 7);
    ctx.fillStyle = '#148a8c';
    ctx.fillRect(0, h - 18, w, 18);

    // Crisp N95 badge & airflow shield graphic
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('PROTECT', 16, 21);

    ctx.fillStyle = '#0e6f73';
    ctx.font = '900 44px sans-serif';
    ctx.fillText('N95', 16, 92);

    // Teal respirator filter shield icon on right
    ctx.fillStyle = '#1cb5ad';
    ctx.beginPath();
    ctx.roundRect(122, 52, 52, 54, 14);
    ctx.fill();
    ctx.strokeStyle = '#e8ffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(134, 72);
    ctx.quadraticCurveTo(148, 62, 162, 72);
    ctx.moveTo(134, 86);
    ctx.quadraticCurveTo(148, 76, 162, 86);
    ctx.stroke();

    // Subtle clinical specification bars
    ctx.fillStyle = '#8cc7c4';
    ctx.fillRect(16, 112, 88, 7);
    ctx.fillRect(16, 125, 62, 5);
  });
}

function getVitaminLabelTexture(): THREE.CanvasTexture {
  return makeItemTex('item_vitamin_label', 256, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffd43b');
    grad.addColorStop(0.55, '#ffa21a');
    grad.addColorStop(1, '#ff7b14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Crisp cream top & bottom framing bands
    ctx.fillStyle = '#fff6dc';
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h - 14, w, 14);

    // Center hero panel (u = 0.5 -> rotated toward front-right)
    ctx.fillStyle = '#fff9e6';
    ctx.beginPath();
    ctx.roundRect(54, 22, 148, 84, 12);
    ctx.fill();

    // Cheerful citrus sun burst behind text
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.arc(128, 64, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d9480f';
    ctx.font = '900 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VITA', 128, 57);
    ctx.fillStyle = '#f06500';
    ctx.font = '900 30px sans-serif';
    ctx.fillText('C+D', 128, 92);

    // Side mini citrus slices
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(24, 64, 14, 0, Math.PI * 2);
    ctx.arc(232, 64, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff922b';
    ctx.beginPath();
    ctx.arc(24, 64, 9, 0, Math.PI * 2);
    ctx.arc(232, 64, 9, 0, Math.PI * 2);
    ctx.fill();
  });
}

function getDisinfectantLabelTexture(): THREE.CanvasTexture {
  return makeItemTex('item_disinfectant_label', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f5fbff';
    ctx.fillRect(0, 0, w, h);

    // Crisp sky-blue top/bottom wave borders
    ctx.fillStyle = '#2494eb';
    ctx.fillRect(0, 0, w, 18);
    ctx.fillStyle = '#73ccff';
    ctx.fillRect(0, 18, w, 8);
    ctx.fillStyle = '#1f83d6';
    ctx.fillRect(0, h - 16, w, 16);

    // Center hero panel (u = 0.5)
    // Clinical blue cross badge
    ctx.fillStyle = '#1a85e6';
    ctx.beginPath();
    ctx.roundRect(74, 38, 44, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(91, 46, 10, 28);
    ctx.fillRect(82, 55, 28, 10);

    // Crisp "75%" alcohol purity callout
    ctx.fillStyle = '#1462ad';
    ctx.font = '900 30px sans-serif';
    ctx.fillText('75%', 126, 67);
    ctx.fillStyle = '#5ca9e6';
    ctx.fillRect(126, 76, 56, 7);
    ctx.fillRect(126, 88, 38, 5);
  });
}

function getPetCareBoxTexture(): THREE.CanvasTexture {
  return makeItemTex('item_pet_care_box', 160, 160, (ctx, w, h) => {
    // Soft pastel mint-and-cream veterinary carton
    ctx.fillStyle = '#fff9ee';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#6fd6b0';
    ctx.fillRect(0, 0, w, 26);
    ctx.fillStyle = '#a4ebd0';
    ctx.fillRect(0, 26, w, 8);
    ctx.fillStyle = '#6fd6b0';
    ctx.fillRect(0, h - 22, w, 22);

    // Big adorable coral-orange heart in center
    const cx = w / 2;
    const cy = 84;
    ctx.fillStyle = '#ff9242';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 36);
    ctx.bezierCurveTo(cx - 52, cy + 8, cx - 50, cy - 34, cx - 22, cy - 34);
    ctx.bezierCurveTo(cx - 8, cy - 34, cx, cy - 22, cx, cy - 14);
    ctx.bezierCurveTo(cx, cy - 22, cx + 8, cy - 34, cx + 22, cy - 34);
    ctx.bezierCurveTo(cx + 50, cy - 34, cx + 52, cy + 8, cx, cy + 36);
    ctx.fill();

    // Cute cream cat paw inside the heart!
    ctx.fillStyle = '#fff8ea';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 10, 15, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [px, py] of [
      [-15, -6],
      [-5, -13],
      [6, -13],
      [16, -6],
    ]) {
      ctx.beginPath();
      ctx.arc(cx + px, cy + py, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Little mint sparkles
    ctx.fillStyle = '#59c79f';
    ctx.beginPath();
    ctx.arc(24, 54, 4, 0, Math.PI * 2);
    ctx.arc(136, 54, 4, 0, Math.PI * 2);
    ctx.fill();
  });
}

function getSolarCellTexture(): THREE.CanvasTexture {
  return makeItemTex('item_solar_cell', 256, 256, (ctx, w, h) => {
    // Deep sapphire silicon gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0a1f47');
    grad.addColorStop(0.5, '#123873');
    grad.addColorStop(1, '#09224d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle photovoltaic crystalline sheen bands
    ctx.fillStyle = 'rgba(84, 215, 255, 0.08)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(0, i * 44, w, 18);
    }

    // Crisp cyan solar-cell grid lines (4 columns x 6 rows)
    const cols = 4;
    const rows = 6;
    const cw = w / cols;
    const rh = h / rows;

    // Fine vertical silver busbars inside each cell
    ctx.strokeStyle = 'rgba(130, 232, 255, 0.35)';
    ctx.lineWidth = 1.5;
    for (let c = 0; c < cols; c++) {
      const bx1 = c * cw + cw * 0.33;
      const bx2 = c * cw + cw * 0.67;
      ctx.beginPath();
      ctx.moveTo(bx1, 0);
      ctx.lineTo(bx1, h);
      ctx.moveTo(bx2, 0);
      ctx.lineTo(bx2, h);
      ctx.stroke();
    }

    // Bright cyan-silver cell dividers
    ctx.strokeStyle = '#6ce8ff';
    ctx.lineWidth = 3;
    for (let c = 1; c < cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, h);
      ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * rh);
      ctx.lineTo(w, r * rh);
      ctx.stroke();
    }

    // Chamfered diamond nodes at intersections (signature monocrystalline PV look!)
    ctx.fillStyle = '#c4f5ff';
    for (let c = 1; c < cols; c++) {
      for (let r = 1; r < rows; r++) {
        const ix = c * cw;
        const iy = r * rh;
        ctx.beginPath();
        ctx.moveTo(ix, iy - 5);
        ctx.lineTo(ix + 5, iy);
        ctx.lineTo(ix, iy + 5);
        ctx.lineTo(ix - 5, iy);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Crisp inner perimeter highlight
    ctx.strokeStyle = 'rgba(156, 238, 255, 0.65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  });
}

const itemMatCache = new Map<string, THREE.MeshStandardMaterial>();

function serializeExtraMatKey(extra: Partial<THREE.MeshStandardMaterialParameters>): string {
  const keys = Object.keys(extra) as (keyof THREE.MeshStandardMaterialParameters)[];
  if (keys.length === 0) return '';
  keys.sort();
  const parts: string[] = [];
  for (const k of keys) {
    const v = extra[k];
    if (v === undefined) continue;
    if (v instanceof THREE.Texture) {
      parts.push(`${k}:tex:${v.uuid}`);
    } else if (v instanceof THREE.Color) {
      parts.push(`${k}:col:${v.getHexString()}`);
    } else if (typeof v === 'object' && v !== null) {
      return '__nocache__';
    } else {
      parts.push(`${k}:${String(v)}`);
    }
  }
  return parts.join(',');
}

function mat(
  color: number,
  roughness = 0.42,
  metalness = 0.06,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {}
): THREE.MeshStandardMaterial {
  const extraKey = serializeExtraMatKey(extra);
  if (extraKey === '__nocache__') {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  }
  const key = `${color}|${roughness}|${metalness}|${extraKey}`;
  const cached = itemMatCache.get(key);
  if (cached) return cached;

  const created = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  markShared(created);
  itemMatCache.set(key, created);
  return created;
}

function pruneEmptySubgroups(root: THREE.Object3D): void {
  for (let i = root.children.length - 1; i >= 0; i--) {
    const child = root.children[i];
    pruneEmptySubgroups(child);
    if (child.type === 'Group' && child.children.length === 0 && !child.name) {
      root.remove(child);
    }
  }
}

const itemPrototypeCache = new Map<ItemId, THREE.Group>();

/**
 * Returns a lightweight cloned hierarchy sharing cached BufferGeometries & Materials
 * for each of the 38 hoardable supplies (zero per-call GPU allocation & zero leaks!).
 */
export function createItemModel(id: ItemId): THREE.Group {
  let proto = itemPrototypeCache.get(id);
  if (!proto) {
    proto = buildItemPrototype(id);
    mergeStaticSubtree(proto, { markAsShared: true });
    pruneEmptySubgroups(proto);
    markSubtreeShared(proto);
    itemPrototypeCache.set(id, proto);
  }
  return proto.clone(true);
}

function buildItemPrototype(id: ItemId): THREE.Group {
  const g = new THREE.Group();

  switch (id) {
    case 'iced_cola': {
      // Sleek 3-pack of glossy red aluminum cola cans with metallic rims
      const canMat = new THREE.MeshStandardMaterial({
        map: getColaLabelTexture(),
        roughness: 0.2,
        metalness: 0.35,
      });
      const rimMat = mat(0xdde8f2, 0.22, 0.85);
      const offsets: [number, number][] = [
        [-0.17, 0.08],
        [0.17, 0.08],
        [0, -0.15],
      ];
      for (const [ox, oz] of offsets) {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.44, 18), canMat);
        body.position.set(ox, 0.22, oz);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.145, 0.04, 18), rimMat);
        top.position.set(ox, 0.45, oz);
        const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.13, 0.03, 18), rimMat);
        bot.position.set(ox, 0.015, oz);
        g.add(body, top, bot);
      }
      break;
    }

    case 'orange_juice': {
      const cartonMat = mat(0xff9b26, 0.36, 0.04);
      const whiteMat = mat(0xfff7eb, 0.42, 0.02);
      const body = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.48, 0.32, 3, 0.04), cartonMat);
      body.position.y = 0.24;
      const top = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 4), whiteMat);
      top.rotation.y = Math.PI / 4;
      top.position.y = 0.54;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 12), mat(0x52b84d, 0.35));
      cap.position.set(0.07, 0.56, 0.07);
      const orange = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), mat(0xff7714, 0.3));
      orange.position.set(0, 0.24, 0.14);
      g.add(body, top, cap, orange);
      break;
    }

    case 'beef_rolls': {
      // Glossy white foam tray packed with 6 luscious marbled wagyu beef rolls!
      const tray = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.1, 0.52, 3, 0.04), mat(0xf2f6fa, 0.28, 0.05));
      tray.position.y = 0.05;
      g.add(tray);

      const beefMat = new THREE.MeshStandardMaterial({
        map: getBeefMarbleTexture(),
        roughness: 0.32,
        metalness: 0.04,
      });
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.19, 14), beefMat);
          roll.rotation.x = Math.PI / 2;
          roll.position.set(-0.2 + c * 0.2, 0.15, -0.11 + r * 0.22);
          g.add(roll);
        }
      }
      // Subtle glossy cling-wrap sheen dome
      const wrap = new THREE.Mesh(
        new RoundedBoxGeometry(0.66, 0.18, 0.5, 2, 0.05),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.18,
          roughness: 0.08,
          metalness: 0.05,
        })
      );
      wrap.position.y = 0.16;
      g.add(wrap);
      break;
    }

    case 'shrimp_paste': {
      const tray = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.1, 0.5, 3, 0.04), mat(0xd8eef7, 0.26));
      tray.position.y = 0.05;
      g.add(tray);
      const shrimpMat = mat(0xff8078, 0.3, 0.05);
      for (let i = 0; i < 4; i++) {
        const torus = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.042, 10, 14, Math.PI * 1.4), shrimpMat);
        torus.rotation.x = Math.PI / 2;
        torus.rotation.z = i * 1.1;
        torus.position.set(i % 2 === 0 ? -0.14 : 0.14, 0.13, i < 2 ? -0.1 : 0.1);
        g.add(torus);
      }
      const garnish = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mat(0x52bd58, 0.5));
      garnish.position.set(0, 0.15, 0);
      g.add(garnish);
      break;
    }

    case 'luncheon_meat': {
      const labelMat = new THREE.MeshStandardMaterial({
        map: getLuncheonLabelTexture(),
        roughness: 0.28,
        metalness: 0.35,
      });
      const body = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.38, 0.38, 3, 0.05), labelMat);
      body.position.y = 0.19;
      const lid = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.04, 0.36, 2, 0.02), mat(0xd7e3ed, 0.22, 0.85));
      lid.position.y = 0.39;
      const pull = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 8, 12), mat(0xeaf2f8, 0.2, 0.9));
      pull.rotation.x = Math.PI / 2;
      pull.position.set(0.14, 0.42, 0);
      g.add(body, lid, pull);
      break;
    }

    case 'frozen_dumplings': {
      const pouch = new THREE.Mesh(
        new RoundedBoxGeometry(0.58, 0.48, 0.24, 4, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xaad9f0, transparent: true, opacity: 0.72, roughness: 0.22, metalness: 0.04 })
      );
      pouch.position.y = 0.24;
      const band = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.11, 0.25, 2, 0.03), mat(0x2d74a8, 0.38));
      band.position.y = 0.44;
      g.add(pouch, band);
      const dumpMat = mat(0xfff7e6, 0.48);
      for (const [dx, dy] of [
        [-0.12, 0.16],
        [0.12, 0.16],
        [-0.1, 0.3],
        [0.1, 0.3],
      ]) {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), dumpMat);
        d.scale.set(1.25, 0.8, 0.7);
        d.position.set(dx, dy, 0.02);
        g.add(d);
      }
      break;
    }

    case 'self_hotpot': {
      const box = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.34, 0.5, 3, 0.05), mat(0xd93829, 0.32));
      box.position.y = 0.17;
      const lid = new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.07, 0.52, 2, 0.03), mat(0xf7c948, 0.32));
      lid.position.y = 0.36;
      const broth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.03, 18),
        new THREE.MeshStandardMaterial({ map: getHotpotBrothTexture(), roughness: 0.22, emissive: 0x3b0b04 })
      );
      broth.position.set(0, 0.4, 0);
      g.add(box, lid, broth);
      break;
    }

    case 'hotpot_base': {
      const pack = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.52, 0.18, 4, 0.06), mat(0xa81c1c, 0.34));
      pack.position.y = 0.26;
      const crest = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.22, 0.2, 2, 0.03), mat(0xf5c342, 0.28, 0.3));
      crest.position.y = 0.27;
      g.add(pack, crest);
      break;
    }

    case 'rice_sack': {
      // Sculpted plump burlap pillow sack with crimson band!
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 16), mat(0xe8d4ad, 0.78));
      sack.scale.set(1.12, 0.78, 0.88);
      sack.position.y = 0.25;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.36, 0.12, 18), mat(0xc93b2e, 0.6));
      band.scale.set(1.06, 1, 0.86);
      band.position.y = 0.24;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.1, 14), mat(0xd4ba8a, 0.8));
      neck.position.y = 0.52;
      g.add(sack, band, neck);
      break;
    }

    case 'cooking_oil': {
      const jug = new THREE.Mesh(
        new RoundedBoxGeometry(0.4, 0.5, 0.3, 4, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xf5b82e, roughness: 0.14, metalness: 0.08, opacity: 0.88, transparent: true })
      );
      jug.position.y = 0.25;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 14), mat(0xd93228, 0.32));
      cap.position.y = 0.54;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 12, Math.PI), mat(0xe8a820, 0.3));
      handle.rotation.z = -Math.PI / 2;
      handle.position.set(0.18, 0.3, 0);
      g.add(jug, cap, handle);
      break;
    }

    case 'instant_noodles': {
      const box = new THREE.Mesh(
        new RoundedBoxGeometry(0.64, 0.42, 0.46, 3, 0.04),
        new THREE.MeshStandardMaterial({ map: getCardboardTexture(), roughness: 0.72 })
      );
      box.position.y = 0.21;
      const stripe = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.13, 0.48, 2, 0.02), mat(0xcf3227, 0.4));
      stripe.position.y = 0.17;
      g.add(box, stripe);
      break;
    }

    case 'canned_peach': {
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.22, 0.44, 18),
        new THREE.MeshStandardMaterial({ color: 0xd9f2ff, transparent: true, opacity: 0.42, roughness: 0.1, metalness: 0.06 })
      );
      jar.position.y = 0.22;
      const syrup = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.36, 16), mat(0xffb52e, 0.25));
      syrup.position.y = 0.2;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 18), mat(0xe34c3b, 0.36));
      lid.position.y = 0.47;
      g.add(syrup, jar, lid);
      break;
    }

    case 'potato_chips': {
      const bag = new THREE.Mesh(new THREE.SphereGeometry(0.29, 16, 14), mat(0x47ab44, 0.32));
      bag.scale.set(0.95, 1.15, 0.52);
      bag.position.y = 0.31;
      const topCrimp = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.07, 0.08, 2, 0.02), mat(0xe6e03e, 0.35));
      topCrimp.position.y = 0.6;
      const emblem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 14), mat(0xffd747, 0.3));
      emblem.rotation.x = Math.PI / 2;
      emblem.position.set(0, 0.31, 0.14);
      g.add(bag, topCrimp, emblem);
      break;
    }

    case 'luosifen': {
      const bag = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.5, 0.2, 4, 0.07), mat(0x733299, 0.38));
      bag.position.y = 0.25;
      const topBar = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.14, 0.21, 2, 0.03), mat(0xf25b29, 0.36));
      topBar.position.y = 0.42;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.05, 14), mat(0xffe9b5, 0.4));
      bowl.rotation.x = Math.PI / 2;
      bowl.position.set(0, 0.22, 0.1);
      g.add(bag, topBar, bowl);
      break;
    }

    case 'chocolate_bar': {
      const wrap = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.32, 0.14, 3, 0.03), mat(0x703991, 0.34));
      wrap.position.y = 0.16;
      const choco = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.32, 0.11, 2, 0.02), mat(0x4a2515, 0.32));
      choco.position.y = 0.42;
      const foil = new THREE.Mesh(new RoundedBoxGeometry(0.47, 0.06, 0.15, 2, 0.01), mat(0xdde4ec, 0.2, 0.8));
      foil.position.y = 0.32;
      g.add(wrap, choco, foil);
      break;
    }

    case 'cat_food': {
      const bag = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.56, 0.26, 4, 0.08), mat(0xe8862e, 0.45));
      bag.position.y = 0.28;
      // Cute sculpted cat head badge
      const face = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), mat(0xfff4de, 0.4));
      face.scale.set(1.1, 0.95, 0.4);
      face.position.set(0, 0.28, 0.12);
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.09, 4), mat(0xfff4de, 0.4));
      earL.position.set(-0.08, 0.38, 0.12);
      const earR = earL.clone();
      earR.position.x = 0.08;
      g.add(bag, face, earL, earR);
      break;
    }

    case 'cat_can': {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 18), mat(0xebb542, 0.28, 0.45));
      can.position.y = 0.11;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 18), mat(0xdce6f0, 0.2, 0.85));
      top.position.y = 0.23;
      const fish = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), mat(0x3a7ec2, 0.3));
      fish.scale.set(1.4, 0.7, 0.4);
      fish.position.set(0, 0.11, 0.22);
      g.add(can, top, fish);
      break;
    }

    case 'game_cart': {
      const shell = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.54, 0.12, 3, 0.03), mat(0x7c8ea3, 0.36, 0.22));
      shell.position.y = 0.27;
      const sticker = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.28, 0.13, 2, 0.02), mat(0x3096de, 0.25));
      sticker.position.y = 0.31;
      const sun = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), mat(0xffe066, 0.2, 0, { emissive: 0x664d00 }));
      sun.position.set(0.08, 0.36, 0.06);
      g.add(shell, sticker, sun);
      break;
    }

    case 'water_case': {
      // Sparkling blue crate packed with 6 glossy translucent mineral water bottles!
      const crate = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.22, 0.48, 3, 0.04), mat(0x2c6eb3, 0.36));
      crate.position.y = 0.11;
      g.add(crate);
      const bottleMat = new THREE.MeshStandardMaterial({
        color: 0x99e6ff,
        transparent: true,
        opacity: 0.78,
        roughness: 0.12,
        metalness: 0.08,
      });
      const capMat = mat(0x2079d4, 0.28);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const bx = -0.2 + c * 0.2;
          const bz = -0.11 + r * 0.22;
          const b = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.34, 12), bottleMat);
          b.position.set(bx, 0.26, bz);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.05, 10), capMat);
          cap.position.set(bx, 0.45, bz);
          g.add(b, cap);
        }
      }
      break;
    }

    case 'water_jug': {
      const jug = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.25, 0.48, 18),
        new THREE.MeshStandardMaterial({ color: 0x6fd0ff, transparent: true, opacity: 0.8, roughness: 0.12, metalness: 0.06 })
      );
      jug.position.y = 0.24;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.12, 18), mat(0x287ed4, 0.32));
      band.position.y = 0.24;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.09, 14), mat(0x1f62b5, 0.3));
      cap.position.y = 0.52;
      g.add(jug, band, cap);
      break;
    }

    case 'gas_can': {
      const can = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.28, 3, 0.05), mat(0xd42d26, 0.28, 0.25));
      can.position.y = 0.25;
      const handle = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.1, 0.08, 2, 0.02), mat(0xb8221c, 0.3));
      handle.position.set(-0.06, 0.54, 0);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 12), mat(0xf5c83b, 0.3));
      spout.rotation.z = -0.35;
      spout.position.set(0.16, 0.54, 0);
      g.add(can, handle, spout);
      break;
    }

    case 'battery_pack': {
      const body = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.42, 0.36, 3, 0.05), mat(0x36424f, 0.42, 0.32));
      body.position.y = 0.21;
      const handle = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.09, 0.08, 2, 0.02), mat(0x556475, 0.4, 0.4));
      handle.position.y = 0.46;
      // Glowing cyan charge bar that triggers Bloom!
      const screen = new THREE.Mesh(
        new RoundedBoxGeometry(0.38, 0.11, 0.04, 2, 0.01),
        new THREE.MeshStandardMaterial({ color: 0x5ef6ff, emissive: 0x2fd8ff, emissiveIntensity: 1.4, roughness: 0.15 })
      );
      screen.position.set(0, 0.28, 0.18);
      g.add(body, handle, screen);
      break;
    }

    case 'medkit': {
      const body = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.4, 0.28, 3, 0.05), mat(0xf4f8fc, 0.26, 0.05));
      body.position.y = 0.2;
      const handle = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.08, 0.08, 2, 0.02), mat(0xd9322b, 0.3));
      handle.position.y = 0.43;
      const crossV = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.24, 0.04, 1, 0.01), mat(0xe02828, 0.3));
      crossV.position.set(0, 0.2, 0.14);
      const crossH = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.09, 0.04, 1, 0.01), mat(0xe02828, 0.3));
      crossH.position.set(0, 0.2, 0.14);
      g.add(body, handle, crossV, crossH);
      break;
    }

    case 'alarm_clock': {
      const brass = mat(0xebb43d, 0.24, 0.72);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 20), brass);
      body.rotation.x = Math.PI / 2;
      body.position.y = 0.25;
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.17, 20), mat(0xfff8eb, 0.35));
      face.rotation.x = Math.PI / 2;
      face.position.y = 0.25;
      const bellL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), brass);
      bellL.position.set(-0.16, 0.45, 0);
      const bellR = bellL.clone();
      bellR.position.x = 0.16;
      const hand1 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.02), mat(0x1f1916));
      hand1.position.set(0, 0.29, 0.09);
      const hand2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.02), mat(0xd92b2b));
      hand2.position.set(0.04, 0.25, 0.095);
      g.add(body, face, bellL, bellR, hand1, hand2);
      break;
    }

    case 'hydro_veggies': {
      // Crisp frosty hydroponic produce tray bursting with two lush ruffled butterhead lettuce heads!
      const tray = new THREE.Mesh(
        new RoundedBoxGeometry(0.64, 0.13, 0.48, 3, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xddf7ee, transparent: true, opacity: 0.78, roughness: 0.16, metalness: 0.04 })
      );
      tray.position.y = 0.065;
      g.add(tray);

      const leafOuter = mat(0x36b54a, 0.44);
      const leafMid = mat(0x5fd95b, 0.38);
      const leafCore = mat(0xaef279, 0.35);
      const dewMat = new THREE.MeshStandardMaterial({ color: 0xe6fbff, roughness: 0.05, metalness: 0.12 });

      for (const lx of [-0.15, 0.15]) {
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), leafCore);
        core.scale.set(1.0, 0.88, 1.0);
        core.position.set(lx, 0.24, 0);
        g.add(core);

        for (let p = 0; p < 6; p++) {
          const ang = (p / 6) * Math.PI * 2 + (lx > 0 ? 0.35 : 0);
          const r = p % 2 === 0 ? 0.13 : 0.11;
          const petal = new THREE.Mesh(
            new THREE.SphereGeometry(0.095, 12, 10),
            p % 2 === 0 ? leafOuter : leafMid
          );
          petal.scale.set(1.18, 0.78, 0.85);
          petal.position.set(lx + Math.cos(ang) * r, 0.19 + (p % 2) * 0.06, Math.sin(ang) * r);
          petal.rotation.y = -ang;
          petal.rotation.z = 0.25;
          g.add(petal);
        }

        // Sparkling crisp water droplet highlight
        const dew = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), dewMat);
        dew.position.set(lx + 0.04, 0.34, 0.06);
        g.add(dew);
      }
      break;
    }

    case 'fresh_strawberry': {
      // Cozy pastel berry punnet overflowing with glossy ruby-red greenhouse strawberries!
      const punnet = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.2, 0.48, 3, 0.04), mat(0xf5e9d4, 0.58));
      punnet.position.y = 0.1;
      const rim = new THREE.Mesh(new RoundedBoxGeometry(0.65, 0.045, 0.51, 2, 0.02), mat(0xebd2b0, 0.52));
      rim.position.y = 0.2;
      g.add(punnet, rim);

      const berryMat = mat(0xe81e36, 0.18, 0.05);
      const calyxMat = mat(0x34a846, 0.45);
      const seedMat = mat(0xffe791, 0.4);
      const coords: [number, number, number][] = [
        [-0.17, 0.26, -0.09],
        [0.0, 0.29, -0.1],
        [0.17, 0.26, -0.09],
        [-0.14, 0.27, 0.1],
        [0.05, 0.31, 0.08],
        [0.19, 0.25, 0.1],
      ];
      for (const [bx, by, bz] of coords) {
        const berry = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), berryMat);
        berry.scale.set(0.95, 1.15, 0.95);
        berry.position.set(bx, by, bz);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.06, 5), calyxMat);
        cap.position.set(bx, by + 0.11, bz);
        cap.rotation.x = Math.PI;
        const seed1 = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), seedMat);
        seed1.position.set(bx + 0.04, by + 0.01, bz + 0.082);
        const seed2 = seed1.clone();
        seed2.position.set(bx - 0.035, by - 0.03, bz + 0.08);
        g.add(berry, cap, seed1, seed2);
      }
      break;
    }

    case 'antibiotics': {
      // Crisp emerald-white pharmacy box paired with a glossy foil 3D capsule blister pack!
      const boxMat = new THREE.MeshStandardMaterial({
        map: getAntibioticsLabelTexture(),
        roughness: 0.28,
        metalness: 0.06,
      });
      const carton = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.36, 0.22, 3, 0.04), boxMat);
      carton.position.set(-0.04, 0.18, -0.06);
      g.add(carton);

      // Leaning silver foil blister tray with 4 glossy two-tone antibiotic capsules
      const blisterGroup = new THREE.Group();
      blisterGroup.position.set(0.1, 0.22, 0.14);
      blisterGroup.rotation.x = -0.24;
      blisterGroup.rotation.y = -0.18;

      const foil = new THREE.Mesh(
        new RoundedBoxGeometry(0.36, 0.28, 0.03, 2, 0.01),
        mat(0xdce6ee, 0.22, 0.78)
      );
      blisterGroup.add(foil);

      const capGreen = mat(0x20b57c, 0.22, 0.05);
      const capCream = mat(0xfffaf0, 0.22, 0.05);
      for (const [cx, cy] of [
        [-0.08, 0.065],
        [0.08, 0.065],
        [-0.08, -0.065],
        [0.08, -0.065],
      ]) {
        const halfA = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.04, 6, 10), capGreen);
        halfA.rotation.z = Math.PI / 2;
        halfA.position.set(cx - 0.02, cy, 0.026);
        const halfB = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.04, 6, 10), capCream);
        halfB.rotation.z = Math.PI / 2;
        halfB.position.set(cx + 0.02, cy, 0.026);
        blisterGroup.add(halfA, halfB);
      }
      g.add(blisterGroup);
      break;
    }

    case 'toilet_paper': {
      // Iconic 4-roll thick white toilet paper value bundle inside sleek translucent wrap + top carry handle!
      const paperMat = mat(0xfcfbf6, 0.66, 0.02);
      const coreMat = mat(0xb89068, 0.75);
      const offsets: [number, number][] = [
        [-0.15, -0.13],
        [0.15, -0.13],
        [-0.15, 0.13],
        [0.15, 0.13],
      ];
      for (const [rx, rz] of offsets) {
        const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.38, 18), paperMat);
        roll.position.set(rx, 0.2, rz);
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.392, 12), coreMat);
        core.position.set(rx, 0.2, rz);
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.398, 10), mat(0x5c4734, 0.9));
        hole.position.set(rx, 0.2, rz);
        g.add(roll, core, hole);
      }

      // Soft sky-blue outer wrapper film & brand band + top carry loop
      const wrap = new THREE.Mesh(
        new RoundedBoxGeometry(0.62, 0.42, 0.56, 3, 0.06),
        new THREE.MeshStandardMaterial({ color: 0xcceeff, transparent: true, opacity: 0.24, roughness: 0.14, metalness: 0.04 })
      );
      wrap.position.y = 0.21;
      const band = new THREE.Mesh(new RoundedBoxGeometry(0.635, 0.11, 0.575, 2, 0.03), mat(0x4ea9e8, 0.36));
      band.position.y = 0.17;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 14, Math.PI), mat(0x7cc4f5, 0.34));
      handle.position.set(0, 0.42, 0);
      g.add(wrap, band, handle);
      break;
    }

    case 'shampoo_set': {
      // Boutique spa caddy holding two glossy aromatic peach & mint pump dispenser bottles!
      const tray = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.07, 0.36, 3, 0.03), mat(0xe8d5bc, 0.55));
      tray.position.y = 0.035;
      g.add(tray);

      const pumpMat = mat(0xfffaf2, 0.24, 0.08);
      const goldMat = mat(0xe8c06b, 0.22, 0.78);
      const labelMat = mat(0xfff7ec, 0.4);

      // Left tall peach-blossom body wash pump bottle
      const body1 = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.42, 0.2, 4, 0.06), mat(0xff9c8a, 0.22, 0.06));
      body1.position.set(-0.14, 0.27, 0);
      const lbl1 = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.2, 0.21, 2, 0.01), labelMat);
      lbl1.position.set(-0.14, 0.26, 0);
      const ring1 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.05, 14), goldMat);
      ring1.position.set(-0.14, 0.5, 0);
      const stem1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.09, 10), pumpMat);
      stem1.position.set(-0.14, 0.56, 0);
      const nozzle1 = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.035, 0.04, 2, 0.01), pumpMat);
      nozzle1.position.set(-0.1, 0.6, 0);

      // Right medium mint-botanical shampoo pump bottle
      const body2 = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.125, 0.36, 18), mat(0x74d1b4, 0.22, 0.06));
      body2.position.set(0.15, 0.24, 0);
      const lbl2 = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.126, 0.16, 18), labelMat);
      lbl2.position.set(0.15, 0.23, 0);
      const ring2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.045, 14), goldMat);
      ring2.position.set(0.15, 0.44, 0);
      const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.08, 10), pumpMat);
      stem2.position.set(0.15, 0.5, 0);
      const nozzle2 = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.032, 0.038, 2, 0.01), pumpMat);
      nozzle2.position.set(0.11, 0.535, 0);

      g.add(body1, lbl1, ring1, stem1, nozzle1, body2, lbl2, ring2, stem2, nozzle2);
      break;
    }

    case 'fluffy_towel': {
      // Plush spa stack of folded thick cotton bath towels topped with a ribbon-tied rolled hand towel!
      const creamCotton = mat(0xfff1dc, 0.85);
      const peachCotton = mat(0xf7bfa3, 0.84);
      const trimMat = mat(0xdba084, 0.8);
      const ribbonMat = mat(0x63b590, 0.42);

      const bottomTowel = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.15, 0.48, 4, 0.06), creamCotton);
      bottomTowel.position.y = 0.075;
      const bottomTrim = new THREE.Mesh(new RoundedBoxGeometry(0.63, 0.03, 0.49, 2, 0.01), trimMat);
      bottomTrim.position.y = 0.075;

      const midTowel = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.15, 0.45, 4, 0.06), peachCotton);
      midTowel.position.y = 0.22;
      midTowel.rotation.y = 0.06;

      const rolled = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.44, 18), creamCotton);
      rolled.rotation.z = Math.PI / 2;
      rolled.position.set(0, 0.39, 0);
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.116, 0.07, 18), ribbonMat);
      ribbon.rotation.z = Math.PI / 2;
      ribbon.position.set(0, 0.39, 0);
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), ribbonMat);
      bow.scale.set(1.3, 0.7, 0.7);
      bow.position.set(0, 0.5, 0.04);

      g.add(bottomTowel, bottomTrim, midTowel, rolled, ribbon, bow);
      break;
    }

    case 'n95_mask': {
      // Clean white & clinical-teal respirator box + folded dome mask with dual charcoal valves & soft ear loops
      const boxGroup = new THREE.Group();
      boxGroup.position.set(-0.1, 0, -0.1);
      boxGroup.rotation.y = 0.12;

      const boxMat = new THREE.MeshStandardMaterial({
        map: getN95BoxTexture(),
        roughness: 0.28,
        metalness: 0.05,
      });
      const carton = new THREE.Mesh(new RoundedBoxGeometry(0.45, 0.44, 0.18, 3, 0.032), boxMat);
      carton.position.y = 0.22;
      const topTrim = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.048, 0.19, 2, 0.014), mat(0x16a3a1, 0.32));
      topTrim.position.y = 0.43;
      boxGroup.add(carton, topTrim);
      g.add(boxGroup);

      // Molded 3D dome respirator resting cleanly in front-right
      const maskGroup = new THREE.Group();
      maskGroup.position.set(0.11, 0.194, 0.12);
      maskGroup.rotation.y = -0.22;
      maskGroup.rotation.x = -0.32;

      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 14), mat(0xf6fbfc, 0.34, 0.04));
      dome.scale.set(1.12, 0.94, 0.68);
      maskGroup.add(dome);

      // Clinical-teal comfort face-seal rim
      const sealRim = new THREE.Mesh(new THREE.TorusGeometry(0.158, 0.024, 10, 22), mat(0x1db8b2, 0.4));
      sealRim.scale.set(1.1, 0.92, 0.72);
      sealRim.position.z = -0.032;
      maskGroup.add(sealRim);

      // Brushed-aluminum moldable nose bridge clip
      const noseBridge = new THREE.Mesh(
        new RoundedBoxGeometry(0.092, 0.024, 0.03, 2, 0.008),
        mat(0xd3e0eb, 0.22, 0.85)
      );
      noseBridge.position.set(0, 0.118, 0.072);
      noseBridge.rotation.x = -0.36;
      maskGroup.add(noseBridge);

      // Dual charcoal filter valves mounted cleanly on left & right cheeks
      const charcoalMat = mat(0x46525e, 0.4, 0.34);
      const grillMat = mat(0x27313b, 0.48, 0.28);
      const tealRingMat = mat(0x22c7be, 0.32, 0.1);
      for (const side of [-1, 1]) {
        const valveGroup = new THREE.Group();
        valveGroup.position.set(side * 0.088, -0.015, 0.094);
        valveGroup.rotation.y = side * 0.36;

        const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.046, 16), charcoalMat);
        housing.rotation.x = Math.PI / 2;
        const accentRing = new THREE.Mesh(new THREE.TorusGeometry(0.049, 0.009, 8, 16), tealRingMat);
        accentRing.position.z = 0.02;
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 14), grillMat);
        core.rotation.x = Math.PI / 2;
        const louver = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.012, 0.054), charcoalMat);

        valveGroup.add(housing, accentRing, core, louver);
        maskGroup.add(valveGroup);
      }

      // Soft elastic ear loops curving gracefully on both sides
      const loopMat = mat(0xdbf2f0, 0.65, 0.02);
      const earLoopL = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 8, 16, Math.PI * 1.15), loopMat);
      earLoopL.position.set(-0.165, 0.01, -0.035);
      earLoopL.rotation.z = Math.PI * 0.42;
      earLoopL.rotation.y = 0.25;

      const earLoopR = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 8, 16, Math.PI * 1.15), loopMat);
      earLoopR.position.set(0.165, 0.01, -0.035);
      earLoopR.rotation.z = -Math.PI * 0.58;
      earLoopR.rotation.y = -0.25;

      maskGroup.add(earLoopL, earLoopR);
      g.add(maskGroup);
      break;
    }

    case 'vitamin_pack': {
      // Glossy translucent amber pharmacy bottle + bright tangerine lid + "VITA C+D" wrap label + 2 cute capsule pills
      const bottleGroup = new THREE.Group();
      bottleGroup.position.set(-0.08, 0, -0.02);

      const amberGlass = new THREE.MeshStandardMaterial({
        color: 0xb84808,
        roughness: 0.1,
        metalness: 0.08,
        transparent: true,
        opacity: 0.82,
      });

      // Warm golden inner vitamin fill visible through the translucent amber glass
      const innerFill = new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.14, 0.25, 16), mat(0xffa724, 0.26));
      innerFill.position.y = 0.165;
      bottleGroup.add(innerFill);
      for (const [tx, tz] of [
        [-0.06, 0.04],
        [0.055, 0.05],
        [0.0, -0.055],
      ]) {
        const tablet = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), mat(0xffca3a, 0.22));
        tablet.scale.set(1.15, 0.75, 1.0);
        tablet.position.set(tx, 0.305, tz);
        bottleGroup.add(tablet);
      }

      // Amber glass silhouette
      const baseBevel = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.165, 0.04, 22), amberGlass);
      baseBevel.position.y = 0.02;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.34, 22), amberGlass);
      body.position.y = 0.21;
      const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.185, 0.07, 22), amberGlass);
      shoulder.position.y = 0.415;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.045, 18), amberGlass);
      neck.position.y = 0.47;
      bottleGroup.add(baseBevel, body, shoulder, neck);

      // Vibrant yellow-orange "VITA C+D" wrap label
      const labelMat = new THREE.MeshStandardMaterial({
        map: getVitaminLabelTexture(),
        roughness: 0.28,
        metalness: 0.04,
      });
      const label = new THREE.Mesh(new THREE.CylinderGeometry(0.189, 0.189, 0.225, 24, 1, true), labelMat);
      label.position.y = 0.21;
      label.rotation.y = Math.PI + 0.32;
      bottleGroup.add(label);

      // Bright tangerine ribbed safety cap
      const lidMat = mat(0xff6b14, 0.24, 0.04);
      const ribMat = mat(0xff8e3c, 0.28, 0.04);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.142, 0.092, 20), lidMat);
      lid.position.y = 0.532;
      const lidTop = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.142, 0.016, 20), lidMat);
      lidTop.position.y = 0.585;
      bottleGroup.add(lid, lidTop);
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.072, 0.016), ribMat);
        rib.position.set(Math.cos(ang) * 0.141, 0.532, Math.sin(ang) * 0.141);
        rib.rotation.y = -ang;
        bottleGroup.add(rib);
      }
      g.add(bottleGroup);

      // Helper to build a glossy two-tone capsule pill resting cleanly on y = 0
      const addCapsule = (px: number, pz: number, rotY: number, colA: number, colB: number) => {
        const cap = new THREE.Group();
        cap.position.set(px, 0.046, pz);
        cap.rotation.y = rotY;
        const matA = mat(colA, 0.16, 0.06);
        const matB = mat(colB, 0.16, 0.06);

        const cylA = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.056, 14), matA);
        cylA.rotation.z = Math.PI / 2;
        cylA.position.x = -0.028;
        const domeA = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), matA);
        domeA.position.x = -0.056;

        const cylB = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.056, 14), matB);
        cylB.rotation.z = Math.PI / 2;
        cylB.position.x = 0.028;
        const domeB = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), matB);
        domeB.position.x = 0.056;

        cap.add(cylA, domeA, cylB, domeB);
        g.add(cap);
      };

      addCapsule(0.19, 0.12, 0.42, 0xff6a1a, 0xffeb7a);
      addCapsule(0.21, -0.05, -0.68, 0xffb824, 0xfffaf0);
      break;
    }

    case 'disinfectant': {
      // Tall clinical pearl-white & sky-blue trigger spray bottle with crisp blue cross badge & translucent liquid sheen
      const pearlMat = mat(0xf4faff, 0.22, 0.05);
      const skyMat = mat(0x2292eb, 0.24, 0.08);
      const lightSkyMat = mat(0x5ec2ff, 0.26, 0.06);

      // Lower translucent reservoir showing sparkling disinfectant liquid sheen
      const reservoir = new THREE.Mesh(
        new THREE.CylinderGeometry(0.155, 0.165, 0.25, 20),
        new THREE.MeshStandardMaterial({
          color: 0x7ad6ff,
          transparent: true,
          opacity: 0.68,
          roughness: 0.08,
          metalness: 0.08,
        })
      );
      reservoir.position.y = 0.125;

      const liquidCore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.132, 0.14, 0.21, 18),
        mat(0xa0e8ff, 0.16, 0.04, { emissive: 0x0b3552, emissiveIntensity: 0.25 })
      );
      liquidCore.position.y = 0.115;

      // Crisp wrap-around medical spray label
      const label = new THREE.Mesh(
        new THREE.CylinderGeometry(0.163, 0.168, 0.165, 22, 1, true),
        new THREE.MeshStandardMaterial({ map: getDisinfectantLabelTexture(), roughness: 0.26, metalness: 0.04 })
      );
      label.position.y = 0.145;
      label.rotation.y = Math.PI + 0.32;

      // Upper clinical pearl-white tapered torso & waist ring
      const waistBand = new THREE.Mesh(new THREE.CylinderGeometry(0.159, 0.159, 0.032, 20), skyMat);
      waistBand.position.y = 0.255;

      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.155, 0.195, 20), pearlMat);
      torso.position.y = 0.352;

      // Raised 3D clinical blue cross emblem on upper chest
      const crossHolder = new THREE.Group();
      crossHolder.position.y = 0.345;
      crossHolder.rotation.y = 0.32;
      const crossTilt = new THREE.Group();
      crossTilt.position.set(0, 0, 0.132);
      crossTilt.rotation.x = -0.25;
      const crossV = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.105, 0.018, 2, 0.006), skyMat);
      const crossH = new THREE.Mesh(new RoundedBoxGeometry(0.105, 0.036, 0.018, 2, 0.006), skyMat);
      crossTilt.add(crossV, crossH);
      crossHolder.add(crossTilt);

      // Neck & threaded blue collar
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.095, 0.065, 16), pearlMat);
      neck.position.y = 0.475;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.048, 16), skyMat);
      collar.position.y = 0.515;

      // Ergonomic trigger spray head oriented for an unmistakable silhouette in both shelf & 3/4 views
      const headGroup = new THREE.Group();
      headGroup.position.y = 0.54;
      headGroup.rotation.y = -0.62;

      const hood = new THREE.Mesh(new RoundedBoxGeometry(0.104, 0.102, 0.23, 3, 0.035), pearlMat);
      hood.position.set(0, 0.052, 0.032);

      const topRidge = new THREE.Mesh(new RoundedBoxGeometry(0.066, 0.03, 0.185, 2, 0.012), lightSkyMat);
      topRidge.position.set(0, 0.098, 0.022);

      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.035, 0.055, 8), skyMat);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(0, 0.052, 0.162);

      const orifice = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.058, 10), pearlMat);
      orifice.rotation.x = Math.PI / 2;
      orifice.position.set(0, 0.052, 0.163);

      const triggerStem = new THREE.Mesh(new RoundedBoxGeometry(0.034, 0.125, 0.04, 2, 0.014), skyMat);
      triggerStem.position.set(0, -0.025, 0.12);
      triggerStem.rotation.x = -0.38;

      const triggerHook = new THREE.Mesh(new RoundedBoxGeometry(0.034, 0.036, 0.052, 2, 0.012), skyMat);
      triggerHook.position.set(0, -0.072, 0.145);
      triggerHook.rotation.x = 0.34;

      headGroup.add(hood, topRidge, nozzle, orifice, triggerStem, triggerHook);
      g.add(liquidCore, reservoir, label, waistBand, torso, crossHolder, neck, collar, headGroup);
      break;
    }

    case 'pet_care_kit': {
      // Adorable mint-and-cream veterinary nutrition paste tube + matching tiny heart-paw box + mini dropper
      const mintMat = mat(0x6dd6b0, 0.34, 0.04);
      const softMintMat = mat(0xe6faf1, 0.32, 0.03);
      const creamMat = mat(0xfff6e5, 0.34, 0.03);
      const orangeCatMat = mat(0xff9238, 0.3, 0.04);
      const innerEarMat = mat(0xffc7b5, 0.45);

      // Heart-paw veterinary carton on back-left
      const boxGroup = new THREE.Group();
      boxGroup.position.set(-0.12, 0, -0.06);
      boxGroup.rotation.y = 0.18;

      const carton = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.4, 0.22, 3, 0.038), creamMat);
      carton.position.y = 0.2;
      const topCap = new THREE.Mesh(new RoundedBoxGeometry(0.395, 0.068, 0.235, 2, 0.016), mintMat);
      topCap.position.y = 0.38;

      const frontArt = new THREE.Mesh(
        new RoundedBoxGeometry(0.33, 0.3, 0.018, 2, 0.01),
        new THREE.MeshStandardMaterial({ map: getPetCareBoxTexture(), roughness: 0.32, metalness: 0.03 })
      );
      frontArt.position.set(0, 0.185, 0.106);

      // Cute sculpted orange-cat ear tabs peeking from box header
      for (const sx of [-0.095, 0.095]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.082, 4), orangeCatMat);
        ear.position.set(sx, 0.445, 0.01);
        ear.rotation.y = Math.PI / 4;
        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.052, 4), innerEarMat);
        inner.position.set(sx, 0.44, 0.026);
        inner.rotation.y = Math.PI / 4;
        boxGroup.add(ear, inner);
      }
      boxGroup.add(carton, topCap, frontArt);
      g.add(boxGroup);

      // Mint-and-cream squeeze nutrition paste tube standing cleanly on its wide flip-cap at front-right
      const tubeGroup = new THREE.Group();
      tubeGroup.position.set(0.17, 0, 0.08);
      tubeGroup.rotation.y = -0.26;

      const flipCap = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.084, 16), creamMat);
      flipCap.position.y = 0.042;
      const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.068, 0.072, 18), mintMat);
      shoulder.position.y = 0.118;

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.104, 0.255, 18), softMintMat);
      body.scale.set(1.05, 1.0, 0.62);
      body.position.y = 0.272;

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.123, 0.114, 0.115, 18), mintMat);
      band.scale.set(1.06, 1.0, 0.65);
      band.position.y = 0.268;

      // Sculpted orange cat paw print right on front of the tube
      const pawPad = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), orangeCatMat);
      pawPad.scale.set(1.15, 0.88, 0.36);
      pawPad.position.set(0, 0.255, 0.078);
      tubeGroup.add(pawPad);
      for (const [tx, ty] of [
        [-0.036, 0.305],
        [0, 0.322],
        [0.036, 0.305],
      ]) {
        const toe = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), orangeCatMat);
        toe.scale.set(1.0, 1.0, 0.55);
        toe.position.set(tx, ty, 0.078);
        tubeGroup.add(toe);
      }

      const crimp = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.048, 0.034, 2, 0.012), mat(0x58c49e, 0.36));
      crimp.position.y = 0.408;

      tubeGroup.add(flipCap, shoulder, body, band, crimp);
      g.add(tubeGroup);

      // Tiny companion deworming dropper vial at front-left
      const vial = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.038, 0.11, 14),
        new THREE.MeshStandardMaterial({ color: 0xbaf2de, transparent: true, opacity: 0.78, roughness: 0.15, metalness: 0.04 })
      );
      vial.position.set(-0.24, 0.055, 0.125);
      const vialNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.032, 12), creamMat);
      vialNeck.position.set(-0.24, 0.125, 0.125);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 10), orangeCatMat);
      bulb.scale.set(0.95, 1.25, 0.95);
      bulb.position.set(-0.24, 0.165, 0.125);
      g.add(vial, vialNeck, bulb);
      break;
    }

    case 'solar_module': {
      // Sleek foldable tri-panel deep-sapphire photovoltaic solar array with silver frames, kickstand & emerald LED
      const frameMat = mat(0xd0dce8, 0.24, 0.84);
      const backMat = mat(0x273340, 0.48, 0.38);
      const hingeMat = mat(0x364352, 0.36, 0.65);
      const cellMat = new THREE.MeshStandardMaterial({
        map: getSolarCellTexture(),
        roughness: 0.14,
        metalness: 0.42,
        emissive: 0x072342,
        emissiveIntensity: 0.38,
      });

      const panelW = 0.22;
      const panelH = 0.42;
      const panelD = 0.03;

      const buildPanel = () => {
        const pg = new THREE.Group();
        const frame = new THREE.Mesh(new RoundedBoxGeometry(panelW, panelH, panelD, 2, 0.008), frameMat);
        const backing = new THREE.Mesh(new THREE.BoxGeometry(panelW - 0.026, panelH - 0.026, 0.012), backMat);
        backing.position.z = -0.011;
        const wafer = new THREE.Mesh(new THREE.BoxGeometry(panelW - 0.026, panelH - 0.026, 0.01), cellMat);
        wafer.position.z = 0.012;
        pg.add(frame, backing, wafer);
        return pg;
      };

      // Tilted array pivot positioned so center panel bottom rim rests cleanly on y = 0
      const arrayPivot = new THREE.Group();
      arrayPivot.position.set(0, 0.195, 0.045);
      arrayPivot.rotation.x = -0.48;

      const centerPanel = buildPanel();
      arrayPivot.add(centerPanel);

      // Left foldable wing hinged at x = -0.114
      const leftHinge = new THREE.Group();
      leftHinge.position.set(-(panelW / 2 + 0.006), 0, 0);
      leftHinge.rotation.y = 0.24;
      const leftPanel = buildPanel();
      leftPanel.position.x = -(panelW / 2 + 0.006);
      leftHinge.add(leftPanel);
      arrayPivot.add(leftHinge);

      // Right foldable wing hinged at x = +0.114
      const rightHinge = new THREE.Group();
      rightHinge.position.set(panelW / 2 + 0.006, 0, 0);
      rightHinge.rotation.y = -0.24;
      const rightPanel = buildPanel();
      rightPanel.position.x = panelW / 2 + 0.006;
      rightHinge.add(rightPanel);
      arrayPivot.add(rightHinge);

      // Mechanical hinge knuckles along both seams
      for (const hx of [-(panelW / 2 + 0.006), panelW / 2 + 0.006]) {
        for (const hy of [-0.12, 0.12]) {
          const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.068, 10), hingeMat);
          knuckle.position.set(hx, hy, 0);
          arrayPivot.add(knuckle);
        }
      }

      // Top charge-status controller pod + glowing emerald LED indicator (triggers Bloom!)
      const ledPod = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.044, 0.036, 2, 0.008), backMat);
      ledPod.position.set(0, panelH / 2 + 0.016, 0.005);
      const ledGlowMat = new THREE.MeshStandardMaterial({
        color: 0x5cffaa,
        emissive: 0x1ee87a,
        emissiveIntensity: 1.85,
        roughness: 0.12,
      });
      const ledMain = new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.018, 0.016, 2, 0.006), ledGlowMat);
      ledMain.position.set(-0.022, panelH / 2 + 0.016, 0.02);
      const ledDot1 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), ledGlowMat);
      ledDot1.position.set(0.028, panelH / 2 + 0.016, 0.021);
      const ledDot2 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), ledGlowMat);
      ledDot2.position.set(0.052, panelH / 2 + 0.016, 0.021);
      arrayPivot.add(ledPod, ledMain, ledDot1, ledDot2);

      // Rear power junction box
      const junction = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.11, 0.042, 2, 0.01), backMat);
      junction.position.set(0, -0.02, -0.032);
      arrayPivot.add(junction);

      g.add(arrayPivot);

      // Brushed aluminum A-frame rear kickstand leg grounded cleanly on y = 0
      const strutGeo = new THREE.BoxGeometry(0.022, 0.34, 0.022);
      for (const sx of [-0.07, 0.07]) {
        const strut = new THREE.Mesh(strutGeo, frameMat);
        strut.position.set(sx, 0.16, -0.11);
        strut.rotation.x = 0.56;
        g.add(strut);
      }
      const footBar = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.024, 0.032, 2, 0.008), backMat);
      footBar.position.set(0, 0.012, -0.195);
      g.add(footBar);
      break;
    }

    case 'armor_plate': {
      // Heavy beveled gunmetal steel reinforcement slab with raised X-brace ribs, 6 gleaming bolts & hazard stripe
      const gunmetalMat = mat(0x475361, 0.35, 0.8);
      const darkSteelMat = mat(0x343e49, 0.42, 0.74);
      const ribSteelMat = mat(0x5b6a7a, 0.3, 0.84);
      const boltChromeMat = mat(0xe0ebf5, 0.16, 0.94);
      const hazardMat = new THREE.MeshStandardMaterial({
        map: getHazardStripeTexture(),
        roughness: 0.38,
        metalness: 0.2,
      });

      // Heavy forged steel bottom anchor footing resting cleanly on y = 0
      const baseFoot = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.044, 0.23, 2, 0.012), darkSteelMat);
      baseFoot.position.y = 0.022;
      g.add(baseFoot);

      // Upright beveled steel armor slab with slight hero lean
      const plateGroup = new THREE.Group();
      plateGroup.position.set(0, 0.282, 0);
      plateGroup.rotation.x = -0.1;

      const slab = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.48, 0.092, 3, 0.026), gunmetalMat);
      const recess = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.38, 0.1, 2, 0.014), darkSteelMat);
      plateGroup.add(slab, recess);

      // Raised heavy X-brace reinforcement ribs across the face
      const ribA = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.066, 0.032, 2, 0.01), ribSteelMat);
      ribA.position.z = 0.056;
      ribA.rotation.z = 0.62;
      const ribB = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.066, 0.032, 2, 0.01), ribSteelMat);
      ribB.position.z = 0.056;
      ribB.rotation.z = -0.62;

      // Central welded diamond gusset hub
      const hub = new THREE.Mesh(new RoundedBoxGeometry(0.135, 0.135, 0.042, 2, 0.012), ribSteelMat);
      hub.position.z = 0.062;
      hub.rotation.z = Math.PI / 4;
      const hubRivet = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.028, 6), boltChromeMat);
      hubRivet.rotation.x = Math.PI / 2;
      hubRivet.position.z = 0.084;
      plateGroup.add(ribA, ribB, hub, hubRivet);

      // 6 gleaming metallic hex bolts with washers along left & right reinforcement edges
      for (const bx of [-0.238, 0.238]) {
        for (const by of [0.16, 0.0, -0.16]) {
          const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.014, 12), darkSteelMat);
          washer.rotation.x = Math.PI / 2;
          washer.position.set(bx, by, 0.052);
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.028, 6), boltChromeMat);
          bolt.rotation.x = Math.PI / 2;
          bolt.position.set(bx, by, 0.06);
          plateGroup.add(washer, bolt);
        }
      }

      // Crisp yellow-black diagonal hazard corner stripe badge + lower warning bumper
      const cornerHazard = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.072, 0.026, 2, 0.006), hazardMat);
      cornerHazard.position.set(0.115, 0.188, 0.056);
      const lowerHazard = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.066, 0.028, 2, 0.006), hazardMat);
      lowerHazard.position.set(0, -0.184, 0.056);
      plateGroup.add(cornerHazard, lowerHazard);

      // Rear welded cross-bar stiffener for 360-degree solidity
      const backBar = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.07, 0.03, 2, 0.008), ribSteelMat);
      backBar.position.set(0, 0, -0.052);
      plateGroup.add(backBar);

      g.add(plateGroup);
      break;
    }

    case 'repair_toolbox': {
      // Classic chunky fire-engine-red steel cantilever toolbox with silver clasps, rounded handle & peeking tools
      const redSteel = mat(0xdc2620, 0.24, 0.36);
      const deepRed = mat(0xb51b16, 0.28, 0.36);
      const chromeMat = mat(0xe6eff8, 0.14, 0.92);
      const darkGrip = mat(0x262c33, 0.54, 0.18);
      const yellowGrip = mat(0xffcf24, 0.24, 0.06);

      // Lower steel bin resting cleanly on y = 0
      const lowerBin = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.23, 0.36, 3, 0.034), redSteel);
      lowerBin.position.y = 0.115;

      // Stepped cantilever middle trim & shadowed top interior cavity
      const midRim = new THREE.Mesh(new RoundedBoxGeometry(0.635, 0.036, 0.375, 2, 0.012), deepRed);
      midRim.position.y = 0.23;
      const cavity = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.09, 0.11), darkGrip);
      cavity.position.set(0, 0.275, 0);

      // Dual cantilever top flaps framing the tool peek slot
      const backFlap = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.105, 0.145, 3, 0.026), redSteel);
      backFlap.position.set(0, 0.29, -0.095);
      const frontFlap = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.098, 0.14, 3, 0.026), redSteel);
      frontFlap.position.set(0, 0.282, 0.095);

      g.add(lowerBin, midRim, cavity, backFlap, frontFlap);

      // Gleaming silver cantilever linkage bars on both left & right sides
      for (const sx of [-0.315, 0.315]) {
        for (const sz of [-0.075, 0.075]) {
          const link = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.12, 0.032, 2, 0.006), chromeMat);
          link.position.set(sx, 0.23, sz);
          link.rotation.x = sz > 0 ? -0.28 : 0.28;
          g.add(link);
        }
      }

      // Dual front silver latch clasps + center embossed metal nameplate
      for (const lx of [-0.18, 0.18]) {
        const clasp = new THREE.Mesh(new RoundedBoxGeometry(0.068, 0.112, 0.028, 2, 0.008), chromeMat);
        clasp.position.set(lx, 0.232, 0.182);
        const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.082, 0.028, 0.034, 2, 0.006), chromeMat);
        buckle.position.set(lx, 0.265, 0.186);
        g.add(clasp, buckle);
      }
      const badge = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.056, 0.018, 2, 0.006), chromeMat);
      badge.position.set(0, 0.125, 0.182);
      g.add(badge);

      // Rounded top carry handle with chrome posts & ergonomic dark grip
      for (const px of [-0.145, 0.145]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.15, 10), chromeMat);
        post.position.set(px, 0.405, 0);
        const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 12), chromeMat);
        ferrule.rotation.z = Math.PI / 2;
        ferrule.position.set(px * 0.92, 0.478, 0);
        g.add(post, ferrule);
      }
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.22, 8, 12), darkGrip);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(0, 0.478, 0);
      g.add(grip);

      // Peeking gleaming chrome open-end wrench on the left-top side
      const wrenchGroup = new THREE.Group();
      wrenchGroup.position.set(-0.19, 0.34, 0.015);
      wrenchGroup.rotation.z = 0.4;
      wrenchGroup.rotation.y = 0.18;

      const shank = new THREE.Mesh(new RoundedBoxGeometry(0.042, 0.16, 0.018, 2, 0.006), chromeMat);
      const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.019, 8, 14, Math.PI * 1.42), chromeMat);
      jaw.position.y = 0.095;
      jaw.rotation.z = Math.PI * 0.78;
      wrenchGroup.add(shank, jaw);
      g.add(wrenchGroup);

      // Peeking chunky yellow screwdriver handle on the right-top side
      const driverGroup = new THREE.Group();
      driverGroup.position.set(0.2, 0.345, 0.015);
      driverGroup.rotation.z = -0.36;
      driverGroup.rotation.y = -0.18;

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.12, 10), chromeMat);
      shaft.position.y = -0.02;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.026, 12), darkGrip);
      collar.position.y = 0.04;
      const handleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.125, 12), yellowGrip);
      handleBody.position.y = 0.105;
      const handleCap = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), yellowGrip);
      handleCap.position.y = 0.168;
      driverGroup.add(shaft, collar, handleBody, handleCap);
      g.add(driverGroup);
      break;
    }

    case 'decor_materials': {
      // Cozy DIY renovation bundle: stacked warm-oak timber planks tied with brass straps,
      // mini terracotta paint bucket with cream drip, brass wall sconce & glowing mini LED coil!
      const oakA = mat(0xc4874d, 0.56, 0.04);
      const oakB = mat(0xb3763e, 0.58, 0.04);
      const oakC = mat(0xd19559, 0.54, 0.04);
      const brassMat = mat(0xebb94d, 0.22, 0.86);
      const terracottaMat = mat(0xd96643, 0.42, 0.06);
      const creamPaintMat = mat(0xfff5e0, 0.15, 0.04);
      const wireSilver = mat(0xd6e0ea, 0.22, 0.84);

      // 1. Stacked warm-oak timber planks tied with brass straps (back-center)
      const plankGeo = new THREE.BoxGeometry(0.58, 0.066, 0.155);
      const plankDefs: [number, number, number, THREE.Material][] = [
        [-0.03, 0.033, -0.01, oakA],
        [-0.03, 0.033, -0.17, oakB],
        [-0.03, 0.101, -0.01, oakC],
        [-0.03, 0.101, -0.17, oakA],
        [-0.01, 0.169, -0.09, oakB],
      ];
      for (const [px, py, pz, m] of plankDefs) {
        const plank = new THREE.Mesh(plankGeo, m);
        plank.position.set(px, py, pz);
        g.add(plank);
      }

      // Two gleaming brass tie straps with top buckles binding the timber stack
      for (const sx of [-0.19, 0.13]) {
        const strap = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.142, 0.33, 2, 0.008), brassMat);
        strap.position.set(sx, 0.071, -0.09);
        const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.052, 0.024, 0.052, 2, 0.006), brassMat);
        buckle.position.set(sx, 0.146, -0.09);
        g.add(strap, buckle);
      }

      // 2. Mini terracotta paint bucket with glossy cream paint drip (front-left)
      const bucketGroup = new THREE.Group();
      bucketGroup.position.set(-0.18, 0, 0.135);

      const pail = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.102, 0.205, 18), terracottaMat);
      pail.position.y = 0.1025;
      const pailRim = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.011, 8, 18), wireSilver);
      pailRim.rotation.x = Math.PI / 2;
      pailRim.position.y = 0.205;
      const paintPool = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.106, 0.018, 16), creamPaintMat);
      paintPool.position.y = 0.198;

      // Glossy cream paint drips spilling cheerfully down the front of the terracotta pail
      const dripCap = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), creamPaintMat);
      dripCap.scale.set(1.45, 0.65, 0.72);
      dripCap.position.set(0.025, 0.202, 0.108);
      const dripLong = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.062, 6, 10), creamPaintMat);
      dripLong.position.set(0.025, 0.148, 0.114);
      const dripShort = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.036, 6, 10), creamPaintMat);
      dripShort.position.set(0.065, 0.168, 0.096);

      const bail = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.007, 6, 16, Math.PI), wireSilver);
      bail.position.set(0, 0.185, 0);
      bail.rotation.x = 0.9;

      bucketGroup.add(pail, pailRim, paintPool, dripCap, dripLong, dripShort, bail);
      g.add(bucketGroup);

      // 3. Cute brass wall sconce with glowing frosted globe perched atop the oak lumber
      const sconceGroup = new THREE.Group();
      sconceGroup.position.set(-0.02, 0.202, -0.09);

      const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.022, 16), brassMat);
      backplate.position.y = 0.011;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.072, 10), brassMat);
      stem.position.set(0, 0.052, 0.012);
      stem.rotation.x = 0.22;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.024, 0.038, 14), brassMat);
      cup.position.set(0, 0.095, 0.024);

      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.068, 14, 12),
        new THREE.MeshStandardMaterial({
          color: 0xfff5d6,
          emissive: 0xffc65c,
          emissiveIntensity: 1.55,
          roughness: 0.18,
        })
      );
      globe.position.set(0, 0.155, 0.028);
      sconceGroup.add(backplate, stem, cup, globe);
      g.add(sconceGroup);

      // 4. Glowing mini warm-amber LED strip coil on compact spool (front-right)
      const coilGroup = new THREE.Group();
      coilGroup.position.set(0.18, 0, 0.12);

      const spoolMat = mat(0x3a322c, 0.52, 0.18);
      const ledCoilMat = new THREE.MeshStandardMaterial({
        color: 0xffe285,
        emissive: 0xffa824,
        emissiveIntensity: 1.65,
        roughness: 0.18,
      });

      const spoolBot = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.02, 18), spoolMat);
      spoolBot.position.y = 0.01;
      const spoolCore = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.105, 14), spoolMat);
      spoolCore.position.y = 0.062;
      const spoolTop = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.02, 18), spoolMat);
      spoolTop.position.y = 0.114;
      coilGroup.add(spoolBot, spoolCore, spoolTop);

      for (const cy of [0.036, 0.062, 0.088]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.015, 8, 20), ledCoilMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = cy;
        coilGroup.add(ring);
      }

      const ledTail = new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.014, 0.02, 2, 0.005), ledCoilMat);
      ledTail.position.set(0.07, 0.022, 0.082);
      ledTail.rotation.y = -0.45;
      coilGroup.add(ledTail);
      g.add(coilGroup);
      break;
    }

    default: {
      const _exhaustive: never = id;
      void _exhaustive;
      break;
    }
  }

  // Prune shadow-casting on tiny miniature stocked items (massive shadow-pass speedup with zero visual loss)
  g.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
    }
  });

  return g;
}
