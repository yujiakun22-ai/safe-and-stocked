import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ItemId } from '../data/items';
import {
  getAntibioticsLabelTexture,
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
 * Builds a high-craft stylized 3D blind-box/toy miniature model for each of the 30 hoardable supplies.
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

    case 'hydro_veggies': {
      // Crisp frosty hydroponic produce tray bursting with two lush ruffled butterhead lettuce heads!
      const tray = new THREE.Mesh(
        new RoundedBoxGeometry(0.64, 0.13, 0.48, 3, 0.04),
        new THREE.MeshPhysicalMaterial({ color: 0xddf7ee, transparent: true, opacity: 0.78, roughness: 0.16 })
      );
      tray.position.y = 0.065;
      g.add(tray);

      const leafOuter = mat(0x36b54a, 0.44);
      const leafMid = mat(0x5fd95b, 0.38);
      const leafCore = mat(0xaef279, 0.35);
      const dewMat = new THREE.MeshPhysicalMaterial({ color: 0xe6fbff, roughness: 0.05, metalness: 0.1 });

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
        new THREE.MeshPhysicalMaterial({ color: 0xcceeff, transparent: true, opacity: 0.24, roughness: 0.14 })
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
  }

  g.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return g;
}
