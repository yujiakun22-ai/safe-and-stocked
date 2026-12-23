import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getCardboardTexture, getHotpotBrothTexture, getWovenRugTexture } from './materials';

function mat(color: number, roughness = 0.48, metalness = 0.04, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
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
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), blushMat);
    blush.scale.set(1.2, 0.65, 0.35);
    blush.position.set(sx * 1.45, 0.94, 0.275);
    g.add(eye, blush);
  }

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

/**
 * Miniature metallic 3D shopping cart whose internal cargo visually stacks up as player hoards!
 */
export function createToyShoppingCart(): { group: THREE.Group; setFillTier: (tier: 0 | 1 | 2) => void } {
  const group = new THREE.Group();
  const chrome = mat(0xc8d8e6, 0.24, 0.82);

  // Basket frame
  const basket = new THREE.Mesh(
    new RoundedBoxGeometry(0.62, 0.36, 0.48, 3, 0.04),
    new THREE.MeshPhysicalMaterial({ color: 0xaec5d9, transparent: true, opacity: 0.42, roughness: 0.2, metalness: 0.6 })
  );
  basket.position.y = 0.36;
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
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.07, wz);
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

  group.add(cargoTier1, cargoTier2);

  const setFillTier = (tier: 0 | 1 | 2) => {
    cargoTier1.visible = tier >= 1;
    cargoTier2.visible = tier >= 2;
  };
  setFillTier(0);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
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
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), mat(0xff9c9c, 0.5));
    cheek.scale.set(1.2, 0.65, 0.3);
    cheek.position.set(sx * 1.45, 0.48, 0.34);
    g.add(eye, cheek);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), mat(0xff7d8a, 0.4));
  nose.position.set(0, 0.49, 0.38);

  // Back tabby stripes + curved fluffy tail
  for (const sz of [-0.08, 0.02]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.06), stripe);
    st.position.set(0, 0.42, sz);
    g.add(st);
  }
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.055, 10, 14, Math.PI * 1.15), orange);
  tail.position.set(-0.22, 0.22, -0.2);
  tail.rotation.y = 0.6;
  tail.name = 'cat_tail';

  g.add(body, belly, head, nose, tail);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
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
    const glint = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 8),
      mat(0xdfffa8, 0.2, 0, { emissive: 0x86c94d, emissiveIntensity: 0.9 })
    );
    glint.position.set(sx, 0.96, 0.34);
    g.add(socket, glint);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mat(0x2b1919, 0.5));
  mouth.scale.set(1.2, 0.85, 0.4);
  mouth.position.set(0, 0.83, 0.3);

  g.add(head, hair, mouth);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

/**
 * Cozy central living mat + cushions + low wooden table + glowing bubbling 3D hotpot!
 */
export function createHotpotTableSet(): { group: THREE.Group; potGlow: THREE.PointLight } {
  const group = new THREE.Group();

  // Soft woven carpet
  const rug = new THREE.Mesh(
    new RoundedBoxGeometry(3.2, 0.05, 2.5, 2, 0.02),
    new THREE.MeshStandardMaterial({ map: getWovenRugTexture(), roughness: 0.85 })
  );
  rug.position.y = 0.025;
  rug.receiveShadow = true;
  group.add(rug);

  // Two plump floor cushions
  const cushMat = mat(0xd8bc96, 0.82);
  for (const [cx, cz] of [
    [-1.08, 0.15],
    [1.08, 0.15],
  ]) {
    const c = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.18, 0.68, 4, 0.07), cushMat);
    c.position.set(cx, 0.11, cz);
    c.castShadow = true;
    c.receiveShadow = true;
    group.add(c);
  }

  // Low oak dining table
  const wood = mat(0x8c5d36, 0.42);
  const top = new THREE.Mesh(new RoundedBoxGeometry(1.45, 0.1, 1.05, 3, 0.03), wood);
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
  const potWall = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.29, 0.22, 22), mat(0x46515c, 0.25, 0.78));
  potWall.position.y = 0.62;
  const broth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.31, 0.04, 22),
    new THREE.MeshStandardMaterial({
      map: getHotpotBrothTexture(),
      roughness: 0.22,
      emissive: 0xff5a1f,
      emissiveIntensity: 0.45,
    })
  );
  broth.position.y = 0.72;

  // Dipping bowls
  const bowlMat = mat(0xfff5e4, 0.25);
  for (const bx of [-0.52, 0.52]) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.09, 14), bowlMat);
    bowl.position.set(bx, 0.51, 0.15);
    group.add(bowl);
  }

  const potGlow = new THREE.PointLight(0xff8e3c, 1.45, 4.5, 1.6);
  potGlow.position.set(0, 1.05, 0);

  group.add(stove, potWall, broth, potGlow);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { group, potGlow };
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
