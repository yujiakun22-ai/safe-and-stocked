import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ItemId } from '../data/items';
import {
  getBeefMarbleTexture,
  getCardboardTexture,
  getColaLabelTexture,
  getHotpotBrothTexture,
  getLuncheonLabelTexture,
} from './materials';

function mat(color: number, roughness = 0.42, metalness = 0.06, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

/**
 * Builds a high-craft stylized 3D blind-box/toy miniature model for each of the 24 hoardable supplies.
 * All models rest cleanly on y = 0 and fit nicely inside a ~0.75-unit cube for uniform shelf placement
 * and studio 3D thumbnail rendering.
 */
export function createItemModel(id: ItemId): THREE.Group {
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
        new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.18,
          roughness: 0.08,
          metalness: 0.0,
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
        new THREE.MeshPhysicalMaterial({ color: 0xaad9f0, transparent: true, opacity: 0.72, roughness: 0.22 })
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
        new THREE.MeshPhysicalMaterial({ color: 0xf5b82e, roughness: 0.16, transmission: 0.25, opacity: 0.92, transparent: true })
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
        new THREE.MeshPhysicalMaterial({ color: 0xd9f2ff, transparent: true, opacity: 0.42, roughness: 0.1 })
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
      const bottleMat = new THREE.MeshPhysicalMaterial({
        color: 0x99e6ff,
        transparent: true,
        opacity: 0.78,
        roughness: 0.12,
        metalness: 0.05,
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
        new THREE.MeshPhysicalMaterial({ color: 0x6fd0ff, transparent: true, opacity: 0.8, roughness: 0.12 })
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
  }

  g.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return g;
}
