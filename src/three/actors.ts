import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ArmorId, WeaponId } from '../data/gear';
import { mergeStaticSubtree } from './batching';
import {
  getCardboardTexture,
  getHazardStripeTexture,
  getHotpotBrothTexture,
  getRadioDialTexture,
  getSecurityMonitorTexture,
  getWovenRugTexture,
} from './materials';

function mat(color: number, roughness = 0.6, metalness = 0.02, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

/**
 * Adorable stylized 3D blind-box toy survivor with knitted beanie, puffy rust-orange jacket,
 * rosy cheeks, and glossy button eyes (inspired by Style B diorama mockup).
 */
export function createToySurvivor(): THREE.Group {
  const g = new THREE.Group();

  // Cozy boots
  const bootMat = mat(0x4a3324, 0.55);
  const legMat = mat(0x485b73, 0.65);
  for (const sx of [-0.15, 0.15]) {
    const boot = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.16, 0.24, 3, 0.05), bootMat);
    boot.position.set(sx, 0.08, 0.03);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.2, 12), legMat);
    leg.position.set(sx, 0.22, 0);
    g.add(boot, leg);
  }

  // Puffy quilted winter rust-orange jacket torso
  const jacketMat = mat(0xd96e2c, 0.52);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 16), jacketMat);
  torso.scale.set(1.02, 1.05, 0.9);
  torso.position.y = 0.54;
  // Fluffy collar rim
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.065, 10, 18), mat(0xe8c79b, 0.72));
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.78;
  g.add(torso, collar);

  // Cute rounded sleeves & mittens
  for (const sx of [-0.33, 0.33]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.18, 8, 12), jacketMat);
    arm.position.set(sx, 0.54, 0.04);
    arm.rotation.z = sx < 0 ? 0.32 : -0.32;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), mat(0xffdcc0, 0.45));
    hand.position.set(sx * 1.08, 0.42, 0.1);
    g.add(arm, hand);
  }

  // Big cute stylized head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 22, 18), mat(0xffdfc2, 0.42));
  head.scale.set(1.06, 0.96, 0.98);
  head.position.y = 1.04;
  g.add(head);

  // Warm brown bangs
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.33, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), mat(0x5c3822, 0.65));
  hair.position.set(0, 1.06, -0.02);
  g.add(hair);

  // Knitted ribbed beanie hat + fluffy pom-pom!
  const beanieMat = mat(0xc79b68, 0.78);
  const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.335, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), beanieMat);
  beanie.position.set(0, 1.11, -0.01);
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.075, 10, 20), mat(0xb58654, 0.8));
  brim.rotation.x = Math.PI / 2;
  brim.position.set(0, 1.14, 0);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), mat(0xdec099, 0.82));
  pom.position.set(0, 1.48, -0.02);
  g.add(beanie, brim, pom);

  // Glossy smiling eyes & rosy blush cheeks
  const eyeMat = mat(0x1f1916, 0.12, 0.1);
  const blushMat = mat(0xff9b90, 0.55);
  for (const sx of [-0.11, 0.11]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), eyeMat);
    eye.position.set(sx, 1.01, 0.295);
    eye.userData.noCastShadow = true;
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), blushMat);
    blush.scale.set(1.2, 0.65, 0.35);
    blush.position.set(sx * 1.45, 0.94, 0.275);
    blush.userData.noCastShadow = true;
    g.add(eye, blush);
  }

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  return mergeStaticSubtree(g);
}

/**
 * Miniature metallic 3D shopping cart whose internal cargo visually stacks up as player hoards!
 */
export function createToyShoppingCart(): { group: THREE.Group; setFillTier: (tier: 0 | 1 | 2) => void } {
  const group = new THREE.Group();
  const chrome = mat(0xc8d8e6, 0.24, 0.82);

  // Basket frame
  const basket = new THREE.Mesh(
    new RoundedBoxGeometry(0.62, 0.36, 0.48, 2, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xaec5d9, transparent: true, opacity: 0.42, roughness: 0.2, metalness: 0.6 })
  );
  basket.position.y = 0.36;
  basket.userData.noCastShadow = true;
  const basePlate = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.05, 0.46, 2, 0.02), chrome);
  basePlate.position.y = 0.18;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.48, 10), mat(0xe03a2d, 0.3));
  handle.rotation.x = Math.PI / 2;
  handle.position.set(-0.34, 0.6, 0);
  group.add(basket, basePlate, handle);

  // 4 Wheels
  const wheelMat = mat(0x222933, 0.55);
  for (const wx of [-0.22, 0.22]) {
    for (const wz of [-0.18, 0.18]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10), wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.07, wz);
      w.userData.noCastShadow = true;
      group.add(w);
    }
  }

  // Dynamic colorful cargo piles (tier 1 & tier 2)
  const cargoTier1 = new THREE.Group();
  const c1 = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.24, 0.2, 2, 0.03), mat(0xd92e2e, 0.28));
  c1.position.set(-0.1, 0.32, -0.06);
  const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), mat(0xe8d4ad, 0.72));
  c2.scale.set(1.1, 0.8, 0.9);
  c2.position.set(0.14, 0.3, 0.06);
  const c3 = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.2, 0.2, 2, 0.03), mat(0x5ec6fa, 0.22));
  c3.position.set(-0.08, 0.3, 0.12);
  cargoTier1.add(c1, c2, c3);

  const cargoTier2 = new THREE.Group();
  const c4 = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.22, 0.2, 2, 0.04), mat(0x4cb047, 0.35));
  c4.position.set(-0.04, 0.54, -0.04);
  const c5 = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.2, 0.22, 2, 0.04), mat(0xf5c542, 0.32));
  c5.position.set(0.15, 0.52, 0.08);
  const c6 = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.16, 0.18, 2, 0.03), mat(0xe86c2c, 0.36));
  c6.position.set(0.02, 0.66, 0.02);
  cargoTier2.add(c4, c5, c6);

  cargoTier1.userData.noMerge = true;
  cargoTier2.userData.noMerge = true;
  group.add(cargoTier1, cargoTier2);

  const setFillTier = (tier: 0 | 1 | 2) => {
    cargoTier1.visible = tier >= 1;
    cargoTier2.visible = tier >= 2;
  };
  setFillTier(0);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  mergeStaticSubtree(group);
  return { group, setFillTier };
}

/**
 * Adorable chubby 3D orange tabby cat sitting right beside the hotpot!
 */
export function createToyOrangeCat(): THREE.Group {
  const g = new THREE.Group();
  const orange = mat(0xf0933c, 0.55);
  const stripe = mat(0xc76318, 0.58);
  const cream = mat(0xfff1d6, 0.52);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 16), orange);
  body.scale.set(1.05, 0.92, 1.15);
  body.position.y = 0.24;
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), cream);
  belly.position.set(0, 0.22, 0.14);
  belly.userData.noCastShadow = true;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 16), orange);
  head.scale.set(1.12, 0.94, 0.96);
  head.position.set(0, 0.52, 0.14);

  // Pointed ears
  for (const sx of [-0.15, 0.15]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.16, 4), orange);
    ear.position.set(sx, 0.72, 0.13);
    ear.rotation.z = sx < 0 ? 0.26 : -0.26;
    g.add(ear);
  }

  // Cute face details
  const eyeMat = mat(0x1f1814, 0.15);
  for (const sx of [-0.09, 0.09]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
    eye.position.set(sx, 0.53, 0.365);
    eye.userData.noCastShadow = true;
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), mat(0xff9c9c, 0.5));
    cheek.scale.set(1.2, 0.65, 0.3);
    cheek.position.set(sx * 1.45, 0.48, 0.34);
    cheek.userData.noCastShadow = true;
    g.add(eye, cheek);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), mat(0xff7d8a, 0.4));
  nose.position.set(0, 0.49, 0.38);
  nose.userData.noCastShadow = true;

  // Back tabby stripes + curved fluffy tail
  for (const sz of [-0.08, 0.02]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.06), stripe);
    st.position.set(0, 0.42, sz);
    st.userData.noCastShadow = true;
    g.add(st);
  }
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.055, 10, 14, Math.PI * 1.15), orange);
  tail.position.set(-0.22, 0.22, -0.2);
  tail.rotation.y = 0.6;
  tail.name = 'cat_tail';
  tail.userData.noMerge = true;

  g.add(body, belly, head, nose, tail);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  return mergeStaticSubtree(g);
}

/**
 * Adorable blind-box 3D Shiba Inu guard dog (阿柴) for the Front Yard!
 * Exposes named `'head'`, `'tail'`, and `'paw_fl' | 'paw_fr' | 'paw_bl' | 'paw_br'` children
 * for lively idle wagging, head-turning, and trotting animation.
 */
export function createToyShibaDog(): THREE.Group {
  const g = new THREE.Group();

  const furMat = mat(0xe09545, 0.54);
  const creamMat = mat(0xfff2dc, 0.52);
  const earInnerMat = mat(0xffd6ce, 0.54);
  const darkMat = mat(0x1e1d20, 0.14, 0.08);
  const highlightMat = mat(0xffffff, 0.1, 0.05, { emissive: 0xffffff, emissiveIntensity: 0.25 });
  const bandanaMat = mat(0xd93838, 0.48);
  const bellMat = mat(0xffd252, 0.32, 0.38, { emissive: 0xffc238, emissiveIntensity: 0.35 });

  // Plump golden-amber Shiba torso + plush warm cream chest & belly
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.215, 12, 10), furMat);
  body.scale.set(0.98, 0.86, 1.32);
  body.position.set(0, 0.275, -0.01);

  const chestBelly = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), creamMat);
  chestBelly.scale.set(0.86, 0.88, 1.05);
  chestBelly.position.set(0, 0.255, 0.105);
  g.add(body, chestBelly);

  // 4 sturdy cute cream-sock paws resting cleanly at y = 0
  const pawSpecs: Array<[string, number, number]> = [
    ['paw_fl', -0.115, 0.145],
    ['paw_fr', 0.115, 0.145],
    ['paw_bl', -0.115, -0.155],
    ['paw_br', 0.115, -0.155],
  ];
  for (const [name, px, pz] of pawSpecs) {
    const paw = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.072, 3, 8), creamMat);
    paw.position.set(px, 0.092, pz);
    paw.name = name;
    paw.userData.noMerge = true;
    g.add(paw);
  }

  // Festive crimson bandana collar + kerchief bib + glowing tiny gold tag bell
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.036, 6, 12), bandanaMat);
  collarRing.rotation.x = Math.PI / 2 + 0.34;
  collarRing.position.set(0, 0.412, 0.155);

  const bandanaBib = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.135, 4), bandanaMat);
  bandanaBib.scale.set(1.15, 1.0, 0.28);
  bandanaBib.rotation.x = Math.PI + 0.14;
  bandanaBib.position.set(0, 0.305, 0.292);

  const goldBell = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), bellMat);
  goldBell.position.set(0, 0.348, 0.334);
  g.add(collarRing, bandanaBib, goldBell);

  // Expressive pivoting Shiba head group (named 'head')
  const headGroup = new THREE.Group();
  headGroup.name = 'head';
  headGroup.position.set(0, 0.455, 0.185);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.188, 12, 10), furMat);
  cranium.scale.set(1.1, 0.93, 0.96);
  cranium.position.set(0, 0.075, 0.015);
  headGroup.add(cranium);

  // Fluffy warm cream Shiba cheeks ("urajiro") & cute round snout
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), creamMat);
    cheek.scale.set(1.12, 0.78, 0.72);
    cheek.position.set(sx * 0.088, 0.025, 0.118);
    headGroup.add(cheek);
  }
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 6), creamMat);
  snout.scale.set(1.05, 0.78, 1.05);
  snout.position.set(0, 0.032, 0.168);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), darkMat);
  nose.scale.set(1.18, 0.85, 0.85);
  nose.position.set(0, 0.056, 0.246);
  headGroup.add(snout, nose);

  // Bright dark glossy eyes + tiny white highlight dots + classic Shiba cream eyebrow dots
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), darkMat);
    eye.position.set(sx * 0.084, 0.092, 0.174);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 4), highlightMat);
    glint.position.set(sx * 0.084 + 0.009, 0.102, 0.197);

    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.021, 6, 6), creamMat);
    brow.scale.set(1.15, 0.82, 0.5);
    brow.position.set(sx * 0.068, 0.146, 0.168);
    brow.rotation.z = sx < 0 ? 0.18 : -0.18;

    headGroup.add(eye, glint, brow);
  }

  // Perky triangular Shiba ears (golden-amber outside, soft cream-pink inside)
  const outerEarGeo = new THREE.ConeGeometry(0.068, 0.135, 4);
  outerEarGeo.rotateY(Math.PI / 4);
  const innerEarGeo = new THREE.ConeGeometry(0.044, 0.092, 4);
  innerEarGeo.rotateY(Math.PI / 4);

  const earAnchors: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const earAnchor = new THREE.Group();
    earAnchor.position.set(sx * 0.122, 0.212, -0.005);
    earAnchor.rotation.set(0.14, sx < 0 ? 0.18 : -0.18, sx < 0 ? 0.28 : -0.28);

    const outerEar = new THREE.Mesh(outerEarGeo, furMat);
    outerEar.scale.set(1.15, 1.0, 0.62);

    const innerEar = new THREE.Mesh(innerEarGeo, earInnerMat);
    innerEar.rotation.x = -0.1;
    innerEar.scale.set(1.05, 0.94, 0.32);
    innerEar.position.set(0, -0.014, 0.019);

    earAnchor.add(outerEar, innerEar);
    headGroup.add(earAnchor);
    earAnchors.push(earAnchor);
  }

  // Curled donut Shiba tail group (named 'tail', pivoted cleanly at rear rump)
  const tailGroup = new THREE.Group();
  tailGroup.name = 'tail';
  tailGroup.position.set(0, 0.355, -0.245);

  const tailArc = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.042, 6, 10, Math.PI * 1.48), furMat);
  tailArc.position.set(0, 0.088, 0.014);
  tailArc.rotation.set(0, Math.PI / 2, -Math.PI * 0.45);

  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 6), creamMat);
  tailTip.position.set(0, 0.08, 0.102);

  tailGroup.add(tailArc, tailTip);
  tailGroup.userData.noMerge = true;

  // Apply shadow flags across the whole dog before static batching
  g.add(headGroup, tailGroup);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });

  // Batch static sub-parts inside 'head' while preserving 'head' as an independently animatable pivot
  mergeStaticSubtree(headGroup);
  for (const anchor of earAnchors) {
    if (anchor.children.length === 0) {
      headGroup.remove(anchor);
    }
  }
  headGroup.userData.noMerge = true;

  return mergeStaticSubtree(g);
}

/**
 * Cute-creepy Pop-Mart stylized miniature 3D toy zombie!
 */
export function createToyZombie(): THREE.Group {
  const g = new THREE.Group();
  const skin = mat(0x88b07b, 0.56);
  const shirt = mat(0x635b52, 0.72);
  const pants = mat(0x3a4859, 0.72);

  for (const sx of [-0.14, 0.14]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.18, 6, 10), pants);
    leg.position.set(sx, 0.16, 0);
    g.add(leg);
  }
  const torso = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.44, 0.28, 3, 0.08), shirt);
  torso.position.y = 0.48;
  g.add(torso);

  // Outstretched zombie toy arms
  for (const sx of [-0.27, 0.27]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.28, 6, 10), skin);
    arm.rotation.x = Math.PI * 0.46;
    arm.position.set(sx, 0.56, 0.22);
    g.add(arm);
  }

  // Big round blind-box zombie head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 16), skin);
  head.scale.set(1.04, 0.96, 0.96);
  head.position.y = 0.96;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(0x303833, 0.72));
  hair.position.set(0, 1.0, -0.02);

  // Expressive hollow eyes + glowing faint pale pupils + cute open "o" mouth
  for (const sx of [-0.12, 0.12]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), mat(0x1e2620, 0.3));
    socket.position.set(sx, 0.95, 0.28);
    socket.userData.noCastShadow = true;
    const glint = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 8),
      mat(0xdfffa8, 0.32, 0, { emissive: 0x86c94d, emissiveIntensity: 0.45 })
    );
    glint.position.set(sx, 0.96, 0.34);
    glint.userData.noCastShadow = true;
    g.add(socket, glint);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mat(0x2b1919, 0.5));
  mouth.scale.set(1.2, 0.85, 0.4);
  mouth.position.set(0, 0.83, 0.3);
  mouth.userData.noCastShadow = true;

  g.add(head, hair, mouth);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  return mergeStaticSubtree(g);
}

/**
 * Nintendo matte-clay chibi Raider / Scavenger trespasser (~1.25m tall, matching createToyZombie).
 * Features charcoal tactical jacket, vivid crimson bandana mask, angled cap (or steel-mint
 * armored helmet + pauldrons when `elite = true`), bulky scavenger backpack, and tilted crowbar.
 * Exposes animatable limb pivots (`head`, `arm_l`, `arm_r`, `leg_l`, `leg_r`) & `userData.animRefs`.
 */
export function createToyRaider(elite = false): THREE.Group {
  const g = new THREE.Group();
  g.name = elite ? 'toy_raider_elite' : 'toy_raider';

  const clayMat = (color: number, extra: Partial<THREE.MeshLambertMaterialParameters> = {}) =>
    new THREE.MeshLambertMaterial({ color, ...extra });

  const skinMat = clayMat(0xf0c7a4);
  const jacketMat = clayMat(elite ? 0x2c3644 : 0x3b4048);
  const vestMat = clayMat(elite ? 0x5c968b : 0x555c66);
  const pantsMat = clayMat(0x2f3846);
  const bootMat = clayMat(0x473326);
  const bandanaMat = clayMat(0xd93842);
  const bandanaDarkMat = clayMat(0xb22833);
  const packMat = clayMat(0x825a3c);
  const packStrapMat = clayMat(0x5e4028);
  const rollMat = clayMat(0xc7b48a);
  const steelMat = clayMat(0x7c8a99);
  const steelDarkMat = clayMat(0x485360);
  const accentMat = clayMat(elite ? 0x76cfb6 : 0xe8b948);
  const eyeMat = clayMat(0x1b191c);
  const browMat = clayMat(0x2a221d);
  const visorMat = clayMat(0xe8a846, { emissive: 0xd17f24, emissiveIntensity: 0.24 });

  // 1. Animatable legs (pivoted at hips y = 0.30, soles rest cleanly at y = 0)
  const makeLeg = (name: string, sx: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.name = name;
    legPivot.position.set(sx, 0.3, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.14, 4, 8), pantsMat);
    thigh.position.set(0, -0.11, 0);
    const boot = new THREE.Mesh(new RoundedBoxGeometry(0.165, 0.135, 0.23, 1, 0.04), bootMat);
    boot.position.set(0, -0.232, 0.028);
    legPivot.add(thigh, boot);

    if (elite) {
      const kneePad = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.085, 0.06, 1, 0.02), accentMat);
      kneePad.position.set(0, -0.12, 0.075);
      kneePad.userData.noCastShadow = true;
      legPivot.add(kneePad);
    }

    legPivot.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = !o.userData.noCastShadow;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(legPivot, { convertToLambert: true });
    legPivot.userData.noMerge = true;
    return legPivot;
  };

  const leftLeg = makeLeg('leg_l', -0.14);
  const rightLeg = makeLeg('leg_r', 0.14);
  g.add(leftLeg, rightLeg);

  // 2. Static Torso, Tactical Vest, Pauldrons & Bulky Brown Scavenger Backpack (merged on root!)
  const torso = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.44, 0.29, 2, 0.08), jacketMat);
  torso.position.set(0, 0.49, 0);
  g.add(torso);

  // Chest harness / armored vest plate
  const chestPlate = new THREE.Mesh(
    new RoundedBoxGeometry(elite ? 0.41 : 0.36, 0.32, 0.315, 1, 0.04),
    vestMat
  );
  chestPlate.position.set(0, 0.51, 0.008);
  g.add(chestPlate);

  // Cross-body scavenger strap & belt buckle
  const belt = new THREE.Mesh(new RoundedBoxGeometry(0.455, 0.08, 0.315, 1, 0.02), packStrapMat);
  belt.position.set(0, 0.33, 0);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.04), accentMat);
  buckle.position.set(0, 0.33, 0.155);
  buckle.userData.noCastShadow = true;
  g.add(belt, buckle);

  // Crimson collar kerchief fold
  const neckBand = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.048, 6, 12), bandanaDarkMat);
  neckBand.rotation.x = Math.PI / 2;
  neckBand.position.set(0, 0.72, 0.01);
  g.add(neckBand);

  // Bulky brown scavenger backpack + rolled bedroll + strapped canteen
  const packMain = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.4, 0.22, 1, 0.05), packMat);
  packMain.position.set(0, 0.52, -0.23);
  const packFlap = new THREE.Mesh(new RoundedBoxGeometry(0.37, 0.12, 0.23, 1, 0.03), packStrapMat);
  packFlap.position.set(0, 0.68, -0.23);
  const packPocket = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.15, 0.08, 1, 0.02), packStrapMat);
  packPocket.position.set(0, 0.44, -0.34);
  packPocket.userData.noCastShadow = true;
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.39, 8), rollMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.76, -0.23);
  g.add(packMain, packFlap, packPocket, bedroll);

  // Elite armored steel-mint shoulder pauldrons & chest trim
  if (elite) {
    for (const sx of [-0.28, 0.28]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), accentMat);
      pauldron.position.set(sx, 0.65, 0.01);
      pauldron.rotation.z = sx < 0 ? 0.42 : -0.42;
      const rim = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.045, 0.22, 1, 0.015), steelDarkMat);
      rim.position.set(sx * 1.03, 0.61, 0.01);
      rim.rotation.z = sx < 0 ? 0.35 : -0.35;
      g.add(pauldron, rim);
    }
  }

  // 3. Animatable Left Arm (bent forward defensively)
  const leftArm = new THREE.Group();
  leftArm.name = 'arm_l';
  leftArm.position.set(-0.27, 0.62, 0.02);
  const lSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.21, 4, 8), jacketMat);
  lSleeve.position.set(-0.02, -0.09, 0.09);
  lSleeve.rotation.set(0.68, 0, 0.24);
  const lGlove = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), steelDarkMat);
  lGlove.position.set(-0.04, -0.19, 0.19);
  lGlove.userData.noCastShadow = true;
  leftArm.add(lSleeve, lGlove);
  leftArm.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  mergeStaticSubtree(leftArm, { convertToLambert: true });
  leftArm.userData.noMerge = true;
  g.add(leftArm);

  // 4. Animatable Right Arm carrying tilted Steel Crowbar / Club
  const rightArm = new THREE.Group();
  rightArm.name = 'arm_r';
  rightArm.position.set(0.27, 0.62, 0.02);
  const rSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.21, 4, 8), jacketMat);
  rSleeve.position.set(0.02, -0.08, 0.11);
  rSleeve.rotation.set(0.88, 0, -0.18);
  const rGlove = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), steelDarkMat);
  rGlove.position.set(0.04, -0.16, 0.22);
  rGlove.userData.noCastShadow = true;

  // Tilted forged steel crowbar (crimson-tipped hook; elite gets reinforced steel-mint warbar!)
  const crowbar = new THREE.Group();
  crowbar.position.set(0.05, -0.14, 0.26);
  crowbar.rotation.set(0.42, -0.12, -0.22);

  const barShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.62, 6), steelMat);
  barShaft.position.set(0, 0.16, 0);
  const barGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 6), packStrapMat);
  barGrip.position.set(0, -0.06, 0);
  const barHook = new THREE.Mesh(
    new THREE.TorusGeometry(0.065, 0.022, 6, 8, Math.PI * 1.15),
    elite ? accentMat : bandanaMat
  );
  barHook.position.set(0, 0.47, 0.055);
  barHook.rotation.y = Math.PI / 2;
  const barTip = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.07, 0.055),
    elite ? accentMat : bandanaMat
  );
  barTip.position.set(0, 0.45, 0.12);
  barTip.rotation.x = 0.5;
  crowbar.add(barShaft, barGrip, barHook, barTip);

  if (elite) {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.044, 0.12, 6), steelDarkMat);
    collar.position.set(0, 0.36, 0);
    crowbar.add(collar);
  }

  rightArm.add(rSleeve, rGlove, crowbar);
  rightArm.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  mergeStaticSubtree(rightArm, { convertToLambert: true });
  rightArm.userData.noMerge = true;
  g.add(rightArm);

  // 5. Animatable Chibi Head (centered at y = 0.96 matching sniper headshot hitbox!)
  const headGroup = new THREE.Group();
  headGroup.name = 'head';
  headGroup.position.set(0, 0.96, 0);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.31, 16, 12), skinMat);
  cranium.scale.set(1.04, 0.96, 0.97);
  headGroup.add(cranium);

  // Vivid crimson bandana mask wrapped over lower face + cute knotted rear tails
  const maskWrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.305, 0.285, 0.19, 14),
    bandanaMat
  );
  maskWrap.position.set(0, -0.075, 0.02);
  const maskPeak = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.2, 4), bandanaMat);
  maskPeak.scale.set(1.15, 1.0, 0.35);
  maskPeak.rotation.x = Math.PI + 0.12;
  maskPeak.position.set(0, -0.155, 0.275);
  maskPeak.userData.noCastShadow = true;
  const maskKnot = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), bandanaDarkMat);
  maskKnot.position.set(0, -0.08, -0.3);
  maskKnot.userData.noCastShadow = true;
  for (const sx of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.14, 0.025), bandanaMat);
    tail.position.set(sx * 0.055, -0.14, -0.34);
    tail.rotation.set(0.45, 0, sx * 0.28);
    tail.userData.noCastShadow = true;
    headGroup.add(tail);
  }
  headGroup.add(maskWrap, maskPeak, maskKnot);

  // Mischievous chibi eyes + angled brows right above the crimson bandana
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), eyeMat);
    eye.position.set(sx * 0.11, 0.045, 0.285);
    eye.userData.noCastShadow = true;
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.028, 0.03), browMat);
    brow.position.set(sx * 0.11, 0.105, 0.288);
    brow.rotation.z = sx < 0 ? -0.24 : 0.24;
    brow.userData.noCastShadow = true;
    headGroup.add(eye, brow);
  }

  // Headgear: angled tactical cap (standard) OR armored steel-mint helmet + goggles (elite)
  if (elite) {
    const helmetDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.342, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      accentMat
    );
    helmetDome.position.set(0, 0.045, -0.01);
    const helmetRim = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.042, 6, 16), steelDarkMat);
    helmetRim.rotation.x = Math.PI / 2;
    helmetRim.position.set(0, 0.095, -0.01);
    const helmetCrest = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.09, 0.36, 1, 0.02), steelDarkMat);
    helmetCrest.position.set(0, 0.37, -0.02);
    // Amber tactical visor goggles resting on helmet brow
    const goggleFrame = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.115, 0.11, 1, 0.03), steelDarkMat);
    goggleFrame.position.set(0, 0.16, 0.28);
    goggleFrame.rotation.x = -0.18;
    const goggleLens = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.075, 0.05, 1, 0.02), visorMat);
    goggleLens.position.set(0, 0.16, 0.325);
    goggleLens.rotation.x = -0.18;
    goggleLens.userData.noCastShadow = true;
    // Mini side radio stub antenna
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.22, 5), steelDarkMat);
    ant.position.set(-0.32, 0.26, -0.04);
    ant.userData.noCastShadow = true;
    headGroup.add(helmetDome, helmetRim, helmetCrest, goggleFrame, goggleLens, ant);
  } else {
    const capGroup = new THREE.Group();
    capGroup.position.set(0, 0.075, -0.01);
    capGroup.rotation.set(-0.08, 0.12, -0.08); // jaunty angled tactical cap!
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.33, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      steelDarkMat
    );
    const capBrim = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.036, 0.24, 1, 0.015), jacketMat);
    capBrim.position.set(0, 0.035, 0.3);
    capBrim.rotation.x = 0.12;
    const capPatch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.03), accentMat);
    capPatch.position.set(0, 0.14, 0.3);
    capPatch.userData.noCastShadow = true;
    capGroup.add(capDome, capBrim, capPatch);
    headGroup.add(capGroup);
  }

  headGroup.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  mergeStaticSubtree(headGroup, { convertToLambert: true });
  headGroup.userData.noMerge = true;
  g.add(headGroup);

  // Set shadows on static root meshes and merge torso/backpack/pauldrons into tight Lambert batches
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.noMerge) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  mergeStaticSubtree(g, { convertToLambert: true });

  g.userData.animRefs = {
    head: headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
  };
  return g;
}

/**
 * Cozy central living mat + cushions + low wooden table + glowing bubbling 3D hotpot!
 */
export function createHotpotTableSet(_withLight = false): { group: THREE.Group; potGlow: THREE.PointLight | null } {
  const group = new THREE.Group();

  // Soft woven carpet
  const rug = new THREE.Mesh(
    new RoundedBoxGeometry(3.2, 0.05, 2.5, 2, 0.02),
    new THREE.MeshStandardMaterial({ map: getWovenRugTexture(), roughness: 0.85 })
  );
  rug.position.y = 0.025;
  rug.userData.noCastShadow = true;
  rug.userData.noMerge = true;
  rug.receiveShadow = true;
  group.add(rug);

  // Two plump floor cushions
  const cushMat = mat(0xd8bc96, 0.82);
  for (const [cx, cz] of [
    [-1.08, 0.15],
    [1.08, 0.15],
  ]) {
    const c = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.18, 0.68, 2, 0.07), cushMat);
    c.position.set(cx, 0.11, cz);
    group.add(c);
  }

  // Low oak dining table
  const wood = mat(0x8c5d36, 0.42);
  const top = new THREE.Mesh(new RoundedBoxGeometry(1.45, 0.1, 1.05, 2, 0.03), wood);
  top.position.y = 0.42;
  group.add(top);
  for (const lx of [-0.58, 0.58]) {
    for (const lz of [-0.38, 0.38]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.4, 10), mat(0x694224, 0.5));
      leg.position.set(lx, 0.2, lz);
      group.add(leg);
    }
  }

  // Induction burner & glowing spicy hotpot!
  const stove = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.08, 0.68, 2, 0.02), mat(0x2a313a, 0.35, 0.45));
  stove.position.y = 0.5;
  stove.userData.noCastShadow = true;
  const potWall = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.29, 0.22, 18), mat(0x46515c, 0.25, 0.78));
  potWall.position.y = 0.62;
  const broth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.31, 0.04, 18),
    new THREE.MeshStandardMaterial({
      map: getHotpotBrothTexture(),
      roughness: 0.3,
      emissive: 0xff6b2e,
      emissiveIntensity: 0.32,
    })
  );
  broth.position.y = 0.72;
  broth.userData.noCastShadow = true;

  // Dipping bowls
  const bowlMat = mat(0xfff5e4, 0.25);
  for (const bx of [-0.52, 0.52]) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.09, 12), bowlMat);
    bowl.position.set(bx, 0.51, 0.15);
    bowl.userData.noCastShadow = true;
    group.add(bowl);
  }

  group.add(stove, potWall, broth);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  mergeStaticSubtree(group);
  return { group, potGlow: null };
}

/**
 * Tactile 3D Express Delivery Cardboard Parcel.
 */
export function createDeliveryParcel(): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new RoundedBoxGeometry(0.68, 0.56, 0.62, 3, 0.04),
    new THREE.MeshStandardMaterial({ map: getCardboardTexture(), roughness: 0.68 })
  );
  box.position.y = 0.28;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  return g;
}

/**
 * 3-tier white steel hydroponic tower with glowing magenta-violet full-spectrum LED bars,
 * lush vivid leafy lettuce heads, and glossy ruby-red greenhouse strawberries!
 */
export function createHydroponicRack(_withLight = false): THREE.Group {
  const g = new THREE.Group();
  const whiteSteel = mat(0xf2f6fa, 0.32, 0.36);
  const trayDark = mat(0x2a3642, 0.45, 0.28);
  const pipeMat = new THREE.MeshStandardMaterial({
    color: 0x8ce8ff,
    transparent: true,
    opacity: 0.72,
    roughness: 0.12,
    metalness: 0.06,
  });

  // Bottom nutrient water reservoir tank
  const basin = new THREE.Mesh(new RoundedBoxGeometry(2.16, 0.32, 0.9, 2, 0.05), mat(0xdbe9f2, 0.35, 0.18));
  basin.position.y = 0.16;
  const waterGlow = new THREE.Mesh(
    new RoundedBoxGeometry(1.94, 0.06, 0.72, 1, 0.02),
    new THREE.MeshStandardMaterial({
      color: 0x8be8f2,
      emissive: 0x56c8d8,
      emissiveIntensity: 0.28,
      roughness: 0.24,
    })
  );
  waterGlow.position.y = 0.32;
  waterGlow.userData.noCastShadow = true;
  g.add(basin, waterGlow);

  // 4 slim white steel upright posts
  const rackH = 2.38;
  for (const px of [-1.02, 1.02]) {
    for (const pz of [-0.4, 0.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, rackH, 10), whiteSteel);
      post.position.set(px, rackH / 2, pz);
      g.add(post);
    }
  }

  // Top canopy crown frame
  const topFrame = new THREE.Mesh(new RoundedBoxGeometry(2.16, 0.09, 0.9, 2, 0.03), whiteSteel);
  topFrame.position.y = rackH;
  g.add(topFrame);

  // Side vertical aqua circulation pipe
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.05, 8), pipeMat);
  pipe.position.set(1.08, 1.25, 0);
  pipe.userData.noCastShadow = true;
  g.add(pipe);

  // Soft warm-white natural daylight grow bars (ZERO magenta neon!)
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xfff8e6,
    emissiveIntensity: 0.45,
    roughness: 0.32,
  });

  const leafOuter = mat(0x36c24d, 0.44);
  const leafBright = mat(0x6fe866, 0.38);
  const leafCore = mat(0xb4f786, 0.36);
  const berryMat = mat(0xf0223c, 0.16, 0.05);
  const cupMat = mat(0xf7fbff, 0.35);

  const tierYs = [0.58, 1.22, 1.86];
  const ledYs = [1.08, 1.72, 2.31];

  tierYs.forEach((ty, tierIdx) => {
    const shelf = new THREE.Mesh(new RoundedBoxGeometry(2.08, 0.12, 0.84, 2, 0.03), whiteSteel);
    shelf.position.y = ty;
    const hydroBed = new THREE.Mesh(new RoundedBoxGeometry(1.92, 0.06, 0.68, 1, 0.02), trayDark);
    hydroBed.position.y = ty + 0.07;
    hydroBed.userData.noCastShadow = true;
    g.add(shelf, hydroBed);

    // 4 lush plant pods per tier
    for (let i = 0; i < 4; i++) {
      const cx = -0.69 + i * 0.46;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.09, 10), cupMat);
      cup.position.set(cx, ty + 0.11, 0);
      cup.userData.noCastShadow = true;
      g.add(cup);

      if (tierIdx < 2) {
        // Plump ruffled leafy lettuce rosettes
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), leafCore);
        core.position.set(cx, ty + 0.25, 0);
        g.add(core);
        for (let p = 0; p < 5; p++) {
          const ang = (p / 5) * Math.PI * 2 + tierIdx * 0.6 + i * 0.4;
          const petal = new THREE.Mesh(
            new THREE.SphereGeometry(0.1, 10, 8),
            p % 2 === 0 ? leafOuter : leafBright
          );
          petal.scale.set(1.2, 0.72, 0.86);
          petal.position.set(cx + Math.cos(ang) * 0.11, ty + 0.22 + (p % 2) * 0.04, Math.sin(ang) * 0.11);
          g.add(petal);
        }
      } else {
        // Top tier: glossy ruby-red greenhouse strawberry bushes!
        for (let p = 0; p < 4; p++) {
          const ang = (p / 4) * Math.PI * 2 + i * 0.5;
          const foliage = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), leafOuter);
          foliage.scale.set(1.15, 0.75, 1.0);
          foliage.position.set(cx + Math.cos(ang) * 0.1, ty + 0.22, Math.sin(ang) * 0.1);
          g.add(foliage);
        }
        // Clusters of glossy strawberries hanging over the front rim
        for (const [bx, by, bz] of [
          [-0.08, 0.28, 0.14],
          [0.08, 0.26, 0.16],
          [0.0, 0.34, 0.04],
          [-0.1, 0.24, -0.1],
        ]) {
          const berry = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), berryMat);
          berry.scale.set(0.92, 1.18, 0.92);
          berry.position.set(cx + bx, ty + by, bz);
          g.add(berry);
        }
      }
    }

    // Overhead warm-white daylight grow light bar
    const housing = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.06, 0.18, 1, 0.02), whiteSteel);
    housing.position.set(0, ledYs[tierIdx], 0);
    const ledStrip = new THREE.Mesh(new RoundedBoxGeometry(1.82, 0.045, 0.1, 1, 0.015), ledMat);
    ledStrip.position.set(0, ledYs[tierIdx] - 0.032, 0);
    ledStrip.userData.noCastShadow = true;
    g.add(housing, ledStrip);
  });

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      const m = o.material as THREE.MeshStandardMaterial | undefined;
      const isEmissive = Boolean(m?.emissive && m.emissive.getHex() !== 0 && m.emissiveIntensity > 0.5);
      const isTinyOrEmissive = Boolean(
        o.userData.noCastShadow || isEmissive || o.geometry instanceof THREE.SphereGeometry
      );
      o.castShadow = !isTinyOrEmissive;
      o.receiveShadow = true;
    }
  });
  return mergeStaticSubtree(g);
}

/**
 * Utility room centerpiece: translucent sparkling blue 1000L IBC water tank in galvanized cage
 * + silent yellow-charcoal diesel generator + cyan glowing LED wall battery meter!
 */
export function createUtilityMachinery(withLight = true): THREE.Group {
  const g = new THREE.Group();

  // ==================== 1. Left: 1000L IBC Water Tank in Galvanized Cage ====================
  const ibcGroup = new THREE.Group();
  ibcGroup.position.set(-0.68, 0, 0.06);

  const palletMat = mat(0x303842, 0.65, 0.35);
  const pallet = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.14, 1.0, 2, 0.02), palletMat);
  pallet.position.y = 0.07;
  ibcGroup.add(pallet);

  // Translucent sparkling blue 1000L inner reservoir + glossy outer polyethylene tank
  const innerWater = new THREE.Mesh(
    new RoundedBoxGeometry(0.92, 0.78, 0.82, 2, 0.07),
    new THREE.MeshStandardMaterial({
      color: 0x62ccf0,
      emissive: 0x3b9cc2,
      emissiveIntensity: 0.2,
      roughness: 0.28,
    })
  );
  innerWater.position.y = 0.56;
  innerWater.userData.noCastShadow = true;

  const tankShell = new THREE.Mesh(
    new RoundedBoxGeometry(1.0, 0.96, 0.88, 2, 0.09),
    new THREE.MeshStandardMaterial({
      color: 0xa6e8ff,
      transparent: true,
      opacity: 0.42,
      roughness: 0.1,
      metalness: 0.08,
    })
  );
  tankShell.position.y = 0.64;

  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.09, 12), mat(0x23528c, 0.36));
  topCap.position.y = 1.15;
  const spigot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 8), mat(0xd4a63f, 0.25, 0.78));
  spigot.rotation.x = Math.PI / 2;
  spigot.position.set(0, 0.26, 0.48);
  spigot.userData.noCastShadow = true;
  ibcGroup.add(innerWater, tankShell, topCap, spigot);

  // Tubular metal protective cage
  const cageMat = mat(0xc4d2de, 0.28, 0.78);
  for (const cx of [-0.52, 0, 0.52]) {
    for (const cz of [-0.46, 0.46]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 6), cageMat);
      bar.position.set(cx, 0.64, cz);
      bar.userData.noCastShadow = true;
      ibcGroup.add(bar);
    }
  }
  for (const cy of [0.32, 0.66, 1.02]) {
    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.032, 0.032), cageMat);
    frontRail.position.set(0, cy, 0.46);
    frontRail.userData.noCastShadow = true;
    const backRail = frontRail.clone();
    backRail.position.z = -0.46;
    backRail.userData.noCastShadow = true;
    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.94), cageMat);
    leftRail.position.set(-0.52, cy, 0);
    leftRail.userData.noCastShadow = true;
    const rightRail = leftRail.clone();
    rightRail.position.x = 0.52;
    rightRail.userData.noCastShadow = true;
    ibcGroup.add(frontRail, backRail, leftRail, rightRail);
  }
  g.add(ibcGroup);

  // ==================== 2. Right: Silent Yellow-Charcoal Diesel Generator ====================
  const genGroup = new THREE.Group();
  genGroup.position.set(0.68, 0, 0.16);

  const charcoal = mat(0x2a313a, 0.52, 0.4);
  const yellow = mat(0xf2ba2b, 0.34, 0.24);
  const chrome = mat(0xd9e3ec, 0.22, 0.85);

  const skid = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.14, 0.76, 1, 0.03), charcoal);
  skid.position.y = 0.07;
  const hood = new THREE.Mesh(new RoundedBoxGeometry(1.08, 0.72, 0.68, 2, 0.06), yellow);
  hood.position.y = 0.5;
  const topLid = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.1, 0.66, 1, 0.03), charcoal);
  topLid.position.y = 0.88;
  const hazardTrim = new THREE.Mesh(
    new RoundedBoxGeometry(1.1, 0.12, 0.7, 1, 0.02),
    new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.52 })
  );
  hazardTrim.position.y = 0.22;

  // Ventilation slats on front panel + exhaust muffler stack on top
  for (let v = 0; v < 4; v++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.04), charcoal);
    slat.position.set(-0.22, 0.4 + v * 0.09, 0.34);
    slat.userData.noCastShadow = true;
    genGroup.add(slat);
  }
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.28, 10), chrome);
  exhaust.position.set(-0.36, 1.04, -0.14);
  const controlBox = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.36, 0.05, 1, 0.015), charcoal);
  controlBox.position.set(0.28, 0.54, 0.34);
  controlBox.userData.noCastShadow = true;
  const statusLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xdffaf0, emissive: 0x68cca4, emissiveIntensity: 0.55 })
  );
  statusLed.position.set(0.28, 0.63, 0.37);
  statusLed.userData.noCastShadow = true;

  genGroup.add(skid, hood, topLid, hazardTrim, exhaust, controlBox, statusLed);
  g.add(genGroup);

  // ==================== 3. Back-Right: Cyan Glowing LED Wall Battery Meter ====================
  const batteryTower = new THREE.Group();
  batteryTower.position.set(0.68, 0, -0.44);

  // Twin steel floor mounting struts so it anchors cleanly even away from walls
  for (const sx of [-0.3, 0.3]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.82, 0.06), charcoal);
    strut.position.set(sx, 0.91, -0.06);
    batteryTower.add(strut);
  }

  const batteryBody = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.96, 0.2, 2, 0.04), mat(0x283442, 0.36, 0.55));
  batteryBody.position.set(0, 1.46, 0.02);
  const bezel = new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.68, 0.05, 1, 0.02), mat(0x141d26, 0.28, 0.4));
  bezel.position.set(0, 1.48, 0.11);
  bezel.userData.noCastShadow = true;
  batteryTower.add(batteryBody, bezel);

  // 5 soft matte mint LED charge level bars
  const cyanLedMat = new THREE.MeshStandardMaterial({
    color: 0xdffaf0,
    emissive: 0x68cca4,
    emissiveIntensity: 0.45,
    roughness: 0.34,
  });
  for (let b = 0; b < 5; b++) {
    const bar = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.075, 0.035, 1, 0.01), cyanLedMat);
    bar.position.set(0, 1.24 + b * 0.115, 0.14);
    bar.userData.noCastShadow = true;
    batteryTower.add(bar);
  }

  if (withLight) {
    const cyanGlow = new THREE.PointLight(0xdaf7ef, 0.5, 4.8, 1.5);
    cyanGlow.position.set(0, 1.48, 0.55);
    batteryTower.add(cyanGlow);
  }
  g.add(batteryTower);

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  return mergeStaticSubtree(g);
}

/**
 * Medbay & Workshop crafting workbench: oiled oak table, glowing warm articulated desk lamp,
 * pegboard & hand tools, plus vintage olive-green shortwave radio with glowing emerald dial screen!
 */
export function createWorkshopStation(_withLight = false): THREE.Group {
  const g = new THREE.Group();
  const steel = mat(0x36404a, 0.46, 0.58);
  const oak = mat(0x9a693d, 0.44, 0.06);
  const brass = mat(0xd9a13b, 0.28, 0.72);
  const chrome = mat(0xd7e2ec, 0.22, 0.85);

  // Workbench legs + lower shelf + thick butcher-block tabletop
  for (const lx of [-0.94, 0.94]) {
    for (const lz of [-0.38, 0.38]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.84, 0.08), steel);
      leg.position.set(lx, 0.42, lz);
      g.add(leg);
    }
  }
  const lowerShelf = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.06, 0.76, 1, 0.02), mat(0x4a5562, 0.55, 0.35));
  lowerShelf.position.y = 0.22;
  const tabletop = new THREE.Mesh(new RoundedBoxGeometry(2.14, 0.11, 0.92, 2, 0.03), oak);
  tabletop.position.y = 0.86;
  g.add(lowerShelf, tabletop);

  // Rear perforated steel pegboard + hanging hand tools
  const pegboard = new THREE.Mesh(new RoundedBoxGeometry(2.02, 0.88, 0.06, 1, 0.02), mat(0x45505c, 0.55, 0.42));
  pegboard.position.set(0, 1.35, -0.41);
  g.add(pegboard);

  // Mounted miniature wrench & screwdriver on pegboard
  const wrench = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.36, 0.03, 1, 0.01), chrome);
  wrench.position.set(-0.34, 1.38, -0.36);
  wrench.rotation.z = 0.2;
  wrench.userData.noCastShadow = true;
  const handleDriver = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.16, 8), mat(0xd93a2b, 0.38));
  handleDriver.position.set(-0.08, 1.46, -0.36);
  handleDriver.userData.noCastShadow = true;
  const shaftDriver = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), chrome);
  shaftDriver.position.set(-0.08, 1.29, -0.36);
  shaftDriver.userData.noCastShadow = true;
  g.add(wrench, handleDriver, shaftDriver);

  // Tabletop red toolbox + brass coil
  const toolbox = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.24, 0.26, 2, 0.03), mat(0xc9352b, 0.34, 0.25));
  toolbox.position.set(-0.18, 1.03, 0.06);
  const tbHandle = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.06, 0.04, 1, 0.01), chrome);
  tbHandle.position.set(-0.18, 1.18, 0.06);
  tbHandle.userData.noCastShadow = true;
  const spool = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.035, 8, 12), brass);
  spool.rotation.x = Math.PI / 2;
  spool.position.set(0.18, 0.95, 0.22);
  spool.userData.noCastShadow = true;
  g.add(toolbox, tbHandle, spool);

  // Left: Warm glowing articulated workshop desk lamp
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.05, 14), steel);
  lampBase.position.set(-0.78, 0.94, -0.1);
  const armLow = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), brass);
  armLow.position.set(-0.82, 1.13, -0.14);
  armLow.rotation.z = 0.25;
  armLow.userData.noCastShadow = true;
  const armTop = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 8), brass);
  armTop.position.set(-0.75, 1.4, -0.06);
  armTop.rotation.z = -0.65;
  armTop.userData.noCastShadow = true;
  const shade = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.18, 14, 1, true),
    mat(0xd99b38, 0.3, 0.45, { side: THREE.DoubleSide })
  );
  shade.position.set(-0.62, 1.46, 0.02);
  shade.rotation.z = -0.3;
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.072, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff8e2, emissive: 0xffd07a, emissiveIntensity: 0.65 })
  );
  lampBulb.position.set(-0.6, 1.4, 0.03);
  lampBulb.userData.noCastShadow = true;
  g.add(lampBase, armLow, armTop, shade, lampBulb);

  // Right: Vintage olive-green shortwave radio with glowing emerald dial screen!
  const radioGroup = new THREE.Group();
  radioGroup.position.set(0.58, 0.915, 0.04);
  radioGroup.rotation.y = -0.16;

  const olive = mat(0x526448, 0.48, 0.3);
  const radioCase = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.38, 0.34, 2, 0.04), olive);
  radioCase.position.y = 0.19;
  const speakerGrille = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.26, 0.03, 1, 0.01), mat(0x2d3629, 0.65, 0.35));
  speakerGrille.position.set(-0.19, 0.19, 0.165);
  speakerGrille.userData.noCastShadow = true;

  // Crisp matte backlit shortwave frequency dial screen
  const dialScreen = new THREE.Mesh(
    new RoundedBoxGeometry(0.36, 0.15, 0.03, 1, 0.01),
    new THREE.MeshStandardMaterial({
      map: getRadioDialTexture(),
      color: 0xd8f5e6,
      emissive: 0x68cca4,
      emissiveIntensity: 0.55,
      roughness: 0.34,
    })
  );
  dialScreen.position.set(0.12, 0.25, 0.168);
  dialScreen.userData.noCastShadow = true;

  // Twin rotary tuning knobs
  for (const kx of [0.02, 0.2]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.05, 10), mat(0x232924, 0.32, 0.45));
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, 0.1, 0.185);
    knob.userData.noCastShadow = true;
    radioGroup.add(knob);
  }

  // Telescoping chrome whip antenna with glowing emerald beacon tip
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.016, 0.72, 6), chrome);
  antenna.position.set(0.26, 0.68, -0.06);
  antenna.rotation.z = -0.22;
  antenna.userData.noCastShadow = true;
  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xff948a, emissive: 0xe8645a, emissiveIntensity: 0.55 })
  );
  tip.position.set(0.34, 1.03, -0.06);
  tip.userData.noCastShadow = true;

  radioGroup.add(radioCase, speakerGrille, dialScreen, antenna, tip);
  radioGroup.userData.noMerge = true;
  g.add(radioGroup);

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  mergeStaticSubtree(g);
  radioGroup.userData.noMerge = false;
  mergeStaticSubtree(radioGroup);
  return g;
}

/**
 * Luxury spa soaking bathtub set: sleek rounded white ceramic tub filled with glowing warm turquoise-blue water,
 * floating soap bubbles & rubber ducky, chrome gooseneck faucet, and backlit glowing vanity mirror!
 */
export function createSpaBathtubSet(_withLight = false): THREE.Group {
  const g = new THREE.Group();
  const ceramic = mat(0xfaf8f5, 0.18, 0.06);
  const chrome = mat(0xe6eff7, 0.14, 0.92);
  const oak = mat(0xb58657, 0.46, 0.05);

  // ==================== 1. Sleek Rounded White Ceramic Soaking Tub ====================
  const tubGroup = new THREE.Group();
  tubGroup.position.set(-0.26, 0, 0.14);

  // Outer sculpted tub basin built with open recessed top
  const tubBottom = new THREE.Mesh(new RoundedBoxGeometry(1.66, 0.16, 0.92, 2, 0.07), ceramic);
  tubBottom.position.y = 0.08;
  const wallFront = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.56, 0.14, 2, 0.06), ceramic);
  wallFront.position.set(0, 0.34, 0.44);
  const wallBack = wallFront.clone();
  wallBack.position.z = -0.44;
  const wallLeft = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.56, 1.0, 2, 0.06), ceramic);
  wallLeft.position.set(-0.8, 0.34, 0);
  const wallRight = wallLeft.clone();
  wallRight.position.x = 0.8;
  tubGroup.add(tubBottom, wallFront, wallBack, wallLeft, wallRight);

  // Soft clear pastel aqua soaking water surface
  const water = new THREE.Mesh(
    new RoundedBoxGeometry(1.48, 0.12, 0.78, 1, 0.04),
    new THREE.MeshStandardMaterial({
      color: 0x86e6eb,
      emissive: 0x4cc4d4,
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.06,
      transparent: true,
      opacity: 0.88,
    })
  );
  water.position.y = 0.49;
  water.userData.noCastShadow = true;
  tubGroup.add(water);

  // Fluffy pearlescent bubble foam clusters + cute yellow rubber ducky!
  const bubbleMat = mat(0xffffff, 0.14, 0.04);
  const bubbles: [number, number, number, number][] = [
    [-0.48, 0.57, -0.14, 0.1],
    [-0.36, 0.59, -0.04, 0.12],
    [-0.56, 0.56, 0.05, 0.085],
    [-0.24, 0.56, -0.18, 0.08],
    [0.36, 0.57, 0.12, 0.1],
    [0.48, 0.56, -0.02, 0.085],
    [0.24, 0.56, 0.18, 0.075],
  ];
  for (const [bx, by, bz, r] of bubbles) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), bubbleMat);
    b.scale.set(1.15, 0.72, 1.1);
    b.position.set(bx, by, bz);
    tubGroup.add(b);
  }

  // Adorable yellow rubber duck floating in the warm turquoise bubbles
  const duckYellow = mat(0xffd93b, 0.25);
  const duckBody = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), duckYellow);
  duckBody.scale.set(1.2, 0.82, 0.95);
  duckBody.position.set(0.08, 0.58, 0.08);
  const duckHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), duckYellow);
  duckHead.position.set(0.01, 0.67, 0.08);
  const duckBeak = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.06, 8), mat(0xff7426, 0.35));
  duckBeak.rotation.z = Math.PI / 2;
  duckBeak.position.set(-0.06, 0.66, 0.08);
  tubGroup.add(duckBody, duckHead, duckBeak);

  // Wooden bath caddy plank with warm glowing scented candle
  const caddy = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.04, 1.06, 1, 0.015), oak);
  caddy.position.set(-0.18, 0.64, 0);
  const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.11, 10), mat(0xfff1dc, 0.45));
  candle.position.set(-0.18, 0.71, 0.24);
  candle.userData.noCastShadow = true;
  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffb852, emissiveIntensity: 0.65 })
  );
  flame.scale.set(0.8, 1.4, 0.8);
  flame.position.set(-0.18, 0.8, 0.24);
  tubGroup.add(caddy, candle, flame);

  // Chrome freestanding gooseneck faucet at the right end of the tub
  const faucetPole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.88, 10), chrome);
  faucetPole.position.set(0.96, 0.44, -0.02);
  const faucetArc = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.026, 8, 12, Math.PI), chrome);
  faucetArc.position.set(0.82, 0.88, -0.02);
  const faucetHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8), chrome);
  faucetHandle.rotation.x = Math.PI / 2;
  faucetHandle.position.set(0.96, 0.72, -0.02);
  faucetHandle.userData.noCastShadow = true;
  tubGroup.add(faucetPole, faucetArc, faucetHandle);
  g.add(tubGroup);

  // ==================== 2. Right-Back: Spa Vanity Cabinet + Backlit Glowing Mirror ====================
  const vanityGroup = new THREE.Group();
  vanityGroup.position.set(0.92, 0, -0.22);

  const cabinet = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.78, 0.52, 2, 0.04), oak);
  cabinet.position.y = 0.39;
  const counterTop = new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.07, 0.56, 1, 0.02), ceramic);
  counterTop.position.y = 0.81;
  const sinkBasin = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.12, 16), ceramic);
  sinkBasin.position.set(0, 0.89, 0.04);
  const sinkFaucet = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.18, 8), chrome);
  sinkFaucet.position.set(0, 0.93, -0.18);
  sinkFaucet.userData.noCastShadow = true;

  // Back support board & backlit glowing halo vanity mirror!
  const mirrorStand = new THREE.Mesh(new RoundedBoxGeometry(0.72, 1.12, 0.06, 1, 0.02), mat(0xe8dfd4, 0.45));
  mirrorStand.position.set(0, 1.4, -0.24);
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.032, 10, 24),
    new THREE.MeshStandardMaterial({
      color: 0xfff6e5,
      emissive: 0xffe0b8,
      emissiveIntensity: 0.55,
      roughness: 0.34,
    })
  );
  haloRing.position.set(0, 1.52, -0.19);
  haloRing.userData.noCastShadow = true;
  const mirrorGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.325, 24),
    new THREE.MeshStandardMaterial({ color: 0xdff2fa, roughness: 0.06, metalness: 0.86 })
  );
  mirrorGlass.position.set(0, 1.52, -0.18);
  mirrorGlass.userData.noCastShadow = true;

  vanityGroup.add(cabinet, counterTop, sinkBasin, sinkFaucet, mirrorStand, haloRing, mirrorGlass);
  g.add(vanityGroup);

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      const isTinyDetail = Boolean(
        o.userData.noCastShadow ||
          o.geometry instanceof THREE.SphereGeometry ||
          o.geometry instanceof THREE.ConeGeometry
      );
      o.castShadow = !isTinyDetail;
      o.receiveShadow = true;
    }
  });
  return mergeStaticSubtree(g);
}

/**
 * Armored wall/pedestal airlock security terminal with glowing emerald-cyan 4-cam CCTV monitor!
 */
export function createSecurityMonitor(_withLight = false): THREE.Group {
  const g = new THREE.Group();
  const armorDark = mat(0x2c343f, 0.44, 0.68);
  const armorMid = mat(0x465261, 0.38, 0.62);

  // Heavy armored pedestal base + yellow-black hazard skirt
  const base = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.16, 0.54, 1, 0.03), armorDark);
  base.position.y = 0.08;
  const hazard = new THREE.Mesh(
    new RoundedBoxGeometry(0.86, 0.1, 0.56, 1, 0.02),
    new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.55 })
  );
  hazard.position.y = 0.2;
  const column = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.86, 0.32, 2, 0.04), armorDark);
  column.position.set(0, 0.64, -0.05);

  // Slanted keypad & biometric lock deck
  const deck = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.14, 0.42, 2, 0.03), armorMid);
  deck.position.set(0, 1.06, 0.06);
  deck.rotation.x = 0.26;
  const keypadGlow = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.03, 0.16, 1, 0.01),
    new THREE.MeshStandardMaterial({ color: 0xdcf7f0, emissive: 0x68cca4, emissiveIntensity: 0.48 })
  );
  keypadGlow.position.set(-0.14, 1.13, 0.12);
  keypadGlow.rotation.x = 0.26;
  keypadGlow.userData.noCastShadow = true;
  const lockBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10),
    new THREE.MeshStandardMaterial({ color: 0xffa696, emissive: 0xe8645a, emissiveIntensity: 0.55 })
  );
  lockBtn.position.set(0.2, 1.13, 0.11);
  lockBtn.rotation.x = 0.26;
  lockBtn.userData.noCastShadow = true;

  // Armored CRT monitor housing + protective top visor hood
  const housing = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.64, 0.38, 2, 0.05), armorMid);
  housing.position.set(0, 1.46, -0.04);
  const visorTop = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.06, 0.2, 1, 0.02), armorDark);
  visorTop.position.set(0, 1.77, 0.16);

  // Crisp matte backlit 4-camera CCTV monitor screen
  const screen = new THREE.Mesh(
    new RoundedBoxGeometry(0.74, 0.46, 0.04, 1, 0.01),
    new THREE.MeshStandardMaterial({
      map: getSecurityMonitorTexture(),
      color: 0xdcf7f0,
      emissive: 0x5cc9a8,
      emissiveIntensity: 0.6,
      roughness: 0.32,
    })
  );
  screen.position.set(0, 1.46, 0.155);
  screen.userData.noCastShadow = true;

  // Top soft-mint status beacon dome
  const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.06, 10), armorDark);
  beaconBase.position.set(0.28, 1.81, -0.02);
  beaconBase.userData.noCastShadow = true;
  const beaconDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.068, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xdffaf0, emissive: 0x68cca4, emissiveIntensity: 0.62 })
  );
  beaconDome.position.set(0.28, 1.87, -0.02);
  beaconDome.userData.noCastShadow = true;

  g.add(base, hazard, column, deck, keypadGlow, lockBtn, housing, visorTop, screen, beaconBase, beaconDome);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !o.userData.noCastShadow;
      o.receiveShadow = true;
    }
  });
  return mergeStaticSubtree(g);
}

export interface SurvivorGearRig {
  setWeapon: (weapon: WeaponId) => void;
  setArmor: (armor: ArmorId) => void;
  setScraped: (scraped: boolean) => void;
  setBlocking: (active: boolean) => void;
  triggerSwing: (weapon: WeaponId) => void;
  triggerParryFlash: () => void;
  triggerArmorHitFlash: (colorHex: number) => void;
  update: (dt: number) => void;
}

/**
 * Attaches live-synced blind-box 3D non-firearm melee weapons, DIY protective armor kits,
 * an active energy block shield dome, parry/armor shock rings, and a cute cheek band-aid to a survivor!
 */
export function attachSurvivorGear(survivor: THREE.Group): SurvivorGearRig {
  const gearRoot = new THREE.Group();
  gearRoot.name = 'survivor_gear_rig';
  survivor.add(gearRoot);

  // ==================== 1. Right-Hand Melee Weapon Pivot ====================
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(-0.37, 0.48, 0.14);
  gearRoot.add(weaponPivot);

  const restRotX = 0.42;
  const restRotY = -0.18;
  const restRotZ = 0.22;
  weaponPivot.rotation.set(restRotX, restRotY, restRotZ);

  // 1A. Wooden Baseball Bat
  const batGroup = new THREE.Group();
  const batGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.24, 10), mat(0x3a2618, 0.72));
  batGrip.position.y = 0.08;
  const batKnob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mat(0x4f3420, 0.65));
  batKnob.position.y = -0.04;
  const batBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.034, 0.62, 12), mat(0xe3b272, 0.42));
  batBarrel.position.y = 0.48;
  const batCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), mat(0xe3b272, 0.42));
  batCap.position.y = 0.79;
  const batStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, 0.065, 12), mat(0xd9382e, 0.35));
  batStripe.position.y = 0.56;
  batGroup.add(batKnob, batGrip, batBarrel, batCap, batStripe);

  // 1B. Heavy Red Firefighter Crowbar
  const crowbarGroup = new THREE.Group();
  const crowRed = mat(0xd6362b, 0.34, 0.52);
  const crowSteel = mat(0xdbe6f0, 0.22, 0.88);
  const crowRubber = mat(0x232a32, 0.78);
  const crowHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.28, 10), crowRubber);
  crowHandle.position.y = 0.08;
  const crowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.68, 8), crowRed);
  crowShaft.position.y = 0.5;
  const crowHook = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 14, Math.PI * 1.05), crowRed);
  crowHook.position.set(0, 0.84, 0.11);
  crowHook.rotation.y = Math.PI / 2;
  const crowClawL = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.13, 0.055, 2, 0.008), crowSteel);
  crowClawL.position.set(-0.028, 0.78, 0.22);
  crowClawL.rotation.x = 0.45;
  const crowClawR = crowClawL.clone();
  crowClawR.position.x = 0.028;
  const crowPryTip = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.08, 0.032, 2, 0.008), crowSteel);
  crowPryTip.position.set(0, -0.07, 0);
  crowbarGroup.add(crowHandle, crowShaft, crowHook, crowClawL, crowClawR, crowPryTip);

  // 1C. High-Voltage Riot Shock Baton
  const batonGroup = new THREE.Group();
  const batonBodyMat = mat(0x273240, 0.36, 0.74);
  const batonGlowMat = new THREE.MeshStandardMaterial({
    color: 0xe8faf4,
    emissive: 0x76d6c2,
    emissiveIntensity: 0.65,
    roughness: 0.32,
  });
  const batonGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.26, 10), mat(0x1b222b, 0.72));
  batonGrip.position.y = 0.08;
  const batonGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.062, 0.05, 12), batonBodyMat);
  batonGuard.position.y = 0.22;
  const batonShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.54, 12), batonBodyMat);
  batonShaft.position.y = 0.51;
  const batonBand1 = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 8, 16), batonGlowMat);
  batonBand1.rotation.x = Math.PI / 2;
  batonBand1.position.y = 0.44;
  const batonBand2 = batonBand1.clone();
  batonBand2.position.y = 0.66;
  const batonHead = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.1, 0.1, 2, 0.02), batonBodyMat);
  batonHead.position.y = 0.81;
  const prongL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.15, 8), batonGlowMat);
  prongL.position.set(-0.045, 0.91, 0);
  const prongR = prongL.clone();
  prongR.position.x = 0.045;
  const sparkCore = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), batonGlowMat);
  sparkCore.position.set(0, 0.94, 0);
  batonGroup.add(batonGrip, batonGuard, batonShaft, batonBand1, batonBand2, batonHead, prongL, prongR, sparkCore);

  batGroup.visible = true;
  crowbarGroup.visible = false;
  batonGroup.visible = false;
  weaponPivot.add(batGroup, crowbarGroup, batonGroup);

  // ==================== 2. Wearable 3D Armor Kits ====================
  // 2A. High-Vis Work Armor Vest
  const workVestGroup = new THREE.Group();
  const vestMat = mat(0xf5a623, 0.52, 0.08);
  const reflectMat = mat(0xeaf8ff, 0.24, 0.25, { emissive: 0x9ce2ff, emissiveIntensity: 0.55 });
  const vestShell = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.345, 0.4, 16), vestMat);
  vestShell.scale.set(1.04, 1, 0.92);
  vestShell.position.y = 0.53;
  const stripeTop = new THREE.Mesh(new THREE.CylinderGeometry(0.338, 0.342, 0.055, 16), reflectMat);
  stripeTop.scale.set(1.04, 1, 0.93);
  stripeTop.position.y = 0.62;
  const stripeBot = new THREE.Mesh(new THREE.CylinderGeometry(0.346, 0.352, 0.055, 16), reflectMat);
  stripeBot.scale.set(1.04, 1, 0.93);
  stripeBot.position.y = 0.44;
  const vestBuckle = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.08, 0.06, 2, 0.015), mat(0x28323e, 0.45, 0.5));
  vestBuckle.position.set(0, 0.53, 0.31);
  workVestGroup.add(vestShell, stripeTop, stripeBot, vestBuckle);
  workVestGroup.visible = false;

  // 2B. Riot Steel Chest Plate + Engineering Riot Helmet Visor
  const riotPlateGroup = new THREE.Group();
  const plateMat = mat(0x303c4d, 0.34, 0.72);
  const plateTrim = mat(0x5daeff, 0.28, 0.5, { emissive: 0x2b7de0, emissiveIntensity: 0.5 });
  const chestPlate = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.42, 0.54, 3, 0.08), plateMat);
  chestPlate.position.y = 0.54;
  const chestBadge = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.14, 0.05, 2, 0.02), plateTrim);
  chestBadge.position.set(0, 0.59, 0.27);
  const riotHelmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.365, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    plateMat
  );
  riotHelmet.position.set(0, 1.13, -0.01);
  const riotVisor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.355, 0.355, 0.2, 16, 1, true, -0.82, 1.64),
    new THREE.MeshStandardMaterial({
      color: 0x8cd6ff,
      emissive: 0x3898e6,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.48,
      roughness: 0.1,
      metalness: 0.2,
      side: THREE.DoubleSide,
    })
  );
  riotVisor.position.set(0, 1.02, 0.02);
  for (const sx of [-0.36, 0.36]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), plateMat);
    pad.scale.set(1.0, 0.72, 1.05);
    pad.position.set(sx, 0.71, 0.02);
    riotPlateGroup.add(pad);
  }
  riotPlateGroup.add(chestPlate, chestBadge, riotHelmet, riotVisor);
  riotPlateGroup.visible = false;

  // 2C. High-Voltage Insulated Riot Tesla Suit (armored vest + helmet + glowing cyan shoulder coils!)
  const teslaSuitGroup = new THREE.Group();
  const teslaDark = mat(0x212d42, 0.3, 0.76);
  const teslaGlow = new THREE.MeshStandardMaterial({
    color: 0xe8faf4,
    emissive: 0x76d6c2,
    emissiveIntensity: 0.65,
    roughness: 0.32,
  });
  const teslaChest = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.44, 0.56, 3, 0.08), teslaDark);
  teslaChest.position.y = 0.54;
  const teslaCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), teslaGlow);
  teslaCore.position.set(0, 0.56, 0.29);
  const teslaHelmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.37, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    teslaDark
  );
  teslaHelmet.position.set(0, 1.13, -0.01);
  const teslaRim = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.022, 8, 22), teslaGlow);
  teslaRim.rotation.x = Math.PI / 2;
  teslaRim.position.set(0, 1.13, -0.01);
  const teslaVisor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.358, 0.358, 0.2, 16, 1, true, -0.82, 1.64),
    new THREE.MeshStandardMaterial({
      color: 0xccf4f2,
      emissive: 0x76d6c2,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.44,
      roughness: 0.18,
      metalness: 0.1,
      side: THREE.DoubleSide,
    })
  );
  teslaVisor.position.set(0, 1.02, 0.02);

  const teslaCoilOrbs: THREE.Mesh[] = [];
  for (const sx of [-0.41, 0.41]) {
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), teslaDark);
    pauldron.scale.set(1.0, 0.72, 1.05);
    pauldron.position.set(sx * 0.9, 0.71, 0.02);
    const coilPost = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.22, 10), teslaDark);
    coilPost.position.set(sx, 0.82, -0.02);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.014, 8, 14), teslaGlow);
    ring1.rotation.x = Math.PI / 2;
    ring1.position.set(sx, 0.82, -0.02);
    const ring2 = ring1.clone();
    ring2.position.y = 0.88;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), teslaGlow);
    orb.position.set(sx, 0.95, -0.02);
    teslaCoilOrbs.push(orb);
    teslaSuitGroup.add(pauldron, coilPost, ring1, ring2, orb);
  }
  teslaSuitGroup.add(teslaChest, teslaCore, teslaHelmet, teslaRim, teslaVisor);
  teslaSuitGroup.visible = false;

  gearRoot.add(workVestGroup, riotPlateGroup, teslaSuitGroup);

  // ==================== 3. Cute Cheek Band-Aid for Light Scrape ====================
  const bandAidGroup = new THREE.Group();
  bandAidGroup.position.set(0.175, 0.94, 0.292);
  bandAidGroup.rotation.set(0.06, 0.52, -0.22);
  const stripA = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.048, 0.018, 2, 0.008), mat(0xffd7b0, 0.65));
  const stripB = new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.15, 0.018, 2, 0.008), mat(0xffd7b0, 0.65));
  const gauze = new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.056, 0.022, 1, 0.005), mat(0xfffaf2, 0.72));
  bandAidGroup.add(stripA, stripB, gauze);
  bandAidGroup.visible = false;
  gearRoot.add(bandAidGroup);

  // ==================== 4. Active Space Block Energy Shield & Parry Flash Ring ====================
  const blockShieldGroup = new THREE.Group();
  blockShieldGroup.position.set(0, 0.68, 0.12);
  const shieldDomeMat = new THREE.MeshBasicMaterial({
    color: 0x6ef2ff,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shieldRimMat = new THREE.MeshBasicMaterial({
    color: 0xfff1a6,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shieldWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.96, 18, 1, true, -0.82, 1.64),
    shieldDomeMat
  );
  const shieldTopRim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.024, 8, 20, 1.64), shieldRimMat);
  shieldTopRim.rotation.x = Math.PI / 2;
  shieldTopRim.rotation.z = Math.PI / 2 - 0.82;
  shieldTopRim.position.y = 0.48;
  const shieldBotRim = shieldTopRim.clone();
  shieldBotRim.position.y = -0.48;
  blockShieldGroup.add(shieldWall, shieldTopRim, shieldBotRim);
  blockShieldGroup.visible = false;
  gearRoot.add(blockShieldGroup);

  const flashRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe46b,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flashRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.92, 28), flashRingMat);
  flashRing.rotation.x = -Math.PI / 2;
  flashRing.position.y = 0.56;
  flashRing.visible = false;
  gearRoot.add(flashRing);

  // Disable shadow casting on small emissive/shield gear parts to stay 60fps
  gearRoot.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });

  // Animation state
  let currentWeapon: WeaponId = 'baseball_bat';
  let isBlocking = false;
  let swingElapsed = 0;
  let swingDuration = 0;
  let flashElapsed = 0;
  let flashDuration = 0;
  let clock = 0;

  return {
    setWeapon(weapon: WeaponId) {
      currentWeapon = weapon;
      batGroup.visible = weapon === 'baseball_bat';
      crowbarGroup.visible = weapon === 'fire_crowbar';
      batonGroup.visible = weapon === 'shock_baton';
    },
    setArmor(armor: ArmorId) {
      workVestGroup.visible = armor === 'work_vest';
      riotPlateGroup.visible = armor === 'riot_plate';
      teslaSuitGroup.visible = armor === 'tesla_suit';
    },
    setScraped(scraped: boolean) {
      bandAidGroup.visible = scraped;
    },
    setBlocking(active: boolean) {
      isBlocking = active;
      blockShieldGroup.visible = active;
    },
    triggerSwing(weapon: WeaponId) {
      this.setWeapon(weapon);
      swingElapsed = 0.0001;
      swingDuration = weapon === 'fire_crowbar' ? 0.38 : weapon === 'shock_baton' ? 0.3 : 0.34;
    },
    triggerParryFlash() {
      flashRingMat.color.setHex(0xffe46b);
      flashElapsed = 0.0001;
      flashDuration = 0.38;
      flashRing.visible = true;
    },
    triggerArmorHitFlash(colorHex: number) {
      flashRingMat.color.setHex(colorHex);
      flashElapsed = 0.0001;
      flashDuration = 0.32;
      flashRing.visible = true;
    },
    update(dt: number) {
      clock += dt;

      // 1. Weapon slash sweep animation or subtle idle / braced stance
      if (swingElapsed > 0) {
        swingElapsed += dt;
        const u = Math.min(1, swingElapsed / swingDuration);
        if (u >= 1) {
          swingElapsed = 0;
          weaponPivot.rotation.set(restRotX, restRotY, restRotZ);
        } else if (u < 0.2) {
          // Quick windup back
          const k = u / 0.2;
          weaponPivot.rotation.set(
            THREE.MathUtils.lerp(restRotX, 0.2, k),
            THREE.MathUtils.lerp(restRotY, -0.95, k),
            THREE.MathUtils.lerp(restRotZ, -0.65, k)
          );
        } else if (u < 0.62) {
          // Explosive forward horizontal sweep across front arc!
          const k = (u - 0.2) / 0.42;
          const ease = 1 - Math.pow(1 - k, 3);
          weaponPivot.rotation.set(
            THREE.MathUtils.lerp(0.2, 1.38, ease),
            THREE.MathUtils.lerp(-0.95, 1.45, ease),
            THREE.MathUtils.lerp(-0.65, 0.95, ease)
          );
        } else {
          // Smooth recoil back to ready pose
          const k = (u - 0.62) / 0.38;
          weaponPivot.rotation.set(
            THREE.MathUtils.lerp(1.38, restRotX, k),
            THREE.MathUtils.lerp(1.45, restRotY, k),
            THREE.MathUtils.lerp(0.95, restRotZ, k)
          );
        }
      } else if (isBlocking) {
        weaponPivot.rotation.set(0.9, 0.72, 0.55);
      } else {
        weaponPivot.rotation.set(
          restRotX + Math.sin(clock * 2.4) * 0.04,
          restRotY,
          restRotZ + Math.cos(clock * 2.4) * 0.03
        );
      }

      // 2. Shock baton spark core pulse
      if (currentWeapon === 'shock_baton') {
        const s = 0.85 + Math.sin(clock * 18) * 0.32;
        sparkCore.scale.setScalar(s);
      }

      // 3. Tesla suit shoulder coil pulse
      if (teslaSuitGroup.visible) {
        const s = 0.9 + Math.sin(clock * 10) * 0.18;
        for (const orb of teslaCoilOrbs) {
          orb.scale.setScalar(s);
        }
      }

      // 4. Active Space block shield breathing pulse
      if (isBlocking) {
        const pulse = 0.98 + Math.sin(clock * 11) * 0.04;
        blockShieldGroup.scale.setScalar(pulse);
        shieldDomeMat.opacity = 0.3 + Math.sin(clock * 14) * 0.07;
      }

      // 5. Parry / Armor hit expanding shockwave ring
      if (flashElapsed > 0) {
        flashElapsed += dt;
        const u = Math.min(1, flashElapsed / flashDuration);
        if (u >= 1) {
          flashElapsed = 0;
          flashRing.visible = false;
        } else {
          flashRing.scale.setScalar(0.8 + u * 2.6);
          flashRingMat.opacity = (1 - u) * 0.88;
        }
      }
    },
  };
}

export interface ZombieCombatOverlay {
  group: THREE.Group;
  setHp: (hp: number, maxHp: number) => void;
  setStunned: (stunned: boolean) => void;
  update: (dt: number) => void;
}

/**
 * Miniature overhead HP bar + orbiting golden stun stars attached to each combat zombie.
 */
export function createZombieCombatOverlay(): ZombieCombatOverlay {
  const group = new THREE.Group();

  // 1. Mini overhead HP bar (hidden while full HP so calm patrol stays clean!)
  const hpGroup = new THREE.Group();
  hpGroup.position.set(0, 1.56, 0);
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x121821, transparent: true, opacity: 0.82, side: THREE.DoubleSide })
  );
  const fillMat = new THREE.MeshBasicMaterial({ color: 0x62f09c, side: THREE.DoubleSide });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.062), fillMat);
  fill.position.z = 0.008;
  hpGroup.add(bg, fill);
  hpGroup.visible = false;

  // 2. Orbiting golden stun stars above head when bonked/parried/zapped!
  const starsGroup = new THREE.Group();
  starsGroup.position.set(0, 1.4, 0);
  const starGeo = new THREE.OctahedronGeometry(0.068, 0);
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfff4b0,
    emissive: 0xffd24d,
    emissiveIntensity: 0.65,
    roughness: 0.32,
  });
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(starGeo, starMat);
    star.position.set(Math.cos(ang) * 0.28, 0, Math.sin(ang) * 0.28);
    star.castShadow = false;
    starsGroup.add(star);
  }
  starsGroup.visible = false;

  group.add(hpGroup, starsGroup);

  let isStunned = false;
  let starClock = 0;

  return {
    group,
    setHp(hp: number, maxHp: number) {
      const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
      hpGroup.visible = ratio > 0 && ratio < 0.999;
      fill.scale.x = Math.max(0.001, ratio);
      fill.position.x = -(1 - ratio) * 0.31;
      if (ratio > 0.6) {
        fillMat.color.setHex(0x62f09c);
      } else if (ratio > 0.34) {
        fillMat.color.setHex(0xffcb47);
      } else {
        fillMat.color.setHex(0xff5a66);
      }
    },
    setStunned(stunned: boolean) {
      isStunned = stunned;
      starsGroup.visible = stunned;
    },
    update(dt: number) {
      // Keep HP bar facing generally SE camera even as zombie rotates
      if (hpGroup.visible && group.parent) {
        hpGroup.rotation.y = -group.parent.rotation.y + Math.PI * 0.09;
        hpGroup.rotation.x = -0.25;
      }
      if (isStunned) {
        starClock += dt * 5.2;
        starsGroup.rotation.y = starClock;
        starsGroup.position.y = 1.4 + Math.sin(starClock * 1.6) * 0.04;
      }
    },
  };
}
