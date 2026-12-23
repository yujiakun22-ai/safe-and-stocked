import Phaser from 'phaser';
import type { ContainerKind, ItemId } from '../data/items';

export const ITEM_ICON_URLS: Record<ItemId, string> = {} as Record<ItemId, string>;

interface PixelCtx {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  px: (x: number, y: number, w: number, h: number, color: string) => void;
  box: (x: number, y: number, w: number, h: number, fill: string, stroke?: string) => void;
}

function makeCanvas(w: number, h: number): PixelCtx {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const px = (x: number, y: number, rw: number, rh: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(rw), Math.floor(rh));
  };

  const box = (x: number, y: number, rw: number, rh: number, fill: string, stroke = '#1b1410') => {
    px(x, y, rw, rh, stroke);
    if (rw > 2 && rh > 2) {
      px(x + 1, y + 1, rw - 2, rh - 2, fill);
    }
  };

  return { canvas, ctx, px, box };
}

function registerCanvas(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) {
    scene.textures.remove(key);
  }
  scene.textures.addCanvas(key, canvas);
}

// ==================== 24 High-Detail Big-Pixel Item Icons (24x24) ====================
function drawItemIcon(id: ItemId): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(24, 24);
  const O = '#1b1410';

  switch (id) {
    case 'iced_cola': {
      // Twin frosty bright red cola cans
      for (const ox of [3, 12]) {
        box(ox, 4, 9, 17, '#d92b2b', O);
        px(ox + 1, 5, 7, 2, '#d3e1ec'); // silver top rim
        px(ox + 2, 5, 3, 1, '#ffffff');
        px(ox + 2, 8, 2, 11, '#ff6969'); // glossy highlight
        px(ox + 1, 12, 7, 2, '#fff2eb'); // classic white wave stripe
        px(ox + 6, 8, 2, 11, '#9c1919'); // shadow side
        px(ox + 2, 19, 5, 1, '#b5c7d4'); // bottom rim
      }
      // Ice frost glints
      px(2, 6, 1, 1, '#a8ecff');
      px(21, 9, 1, 1, '#a8ecff');
      px(11, 3, 2, 1, '#d9f7ff');
      break;
    }

    case 'orange_juice': {
      // Tall sunlit juice carton
      box(6, 5, 12, 16, '#f79824', O);
      box(7, 2, 10, 4, '#fff4df', O); // gable top
      px(9, 2, 4, 2, '#5cb54d'); // green cap
      px(7, 7, 10, 4, '#fff8eb'); // upper label
      px(9, 12, 6, 6, '#ffbd38'); // orange circle
      px(10, 13, 4, 4, '#ff771c');
      px(12, 11, 2, 1, '#4ca647'); // leaf
      px(7, 6, 2, 14, '#ffd078'); // shine
      break;
    }

    case 'beef_rolls': {
      // White foam tray packed with marbled red-and-cream beef rolls
      box(2, 6, 20, 14, '#e6edf2', O);
      px(3, 17, 18, 2, '#bac8d4');
      for (const ox of [4, 9, 14]) {
        box(ox, 8, 6, 9, '#c93636', '#5e1717');
        px(ox + 1, 9, 4, 1, '#ffe6d9'); // rich marbling!
        px(ox + 1, 11, 3, 1, '#ffd5c2');
        px(ox + 2, 13, 3, 1, '#ffe6d9');
        px(ox + 1, 15, 2, 1, '#f29e96');
      }
      // Plastic wrap specular diagonal
      px(5, 7, 2, 1, '#ffffff');
      px(15, 7, 3, 1, '#ffffff');
      break;
    }

    case 'shrimp_paste': {
      // Frosted tray with pink shrimp & green garnish
      box(2, 6, 20, 14, '#d9eef5', O);
      for (const [sx, sy] of [
        [5, 9],
        [11, 8],
        [15, 11],
        [7, 13],
      ]) {
        px(sx, sy, 4, 3, '#ff7f7a');
        px(sx + 1, sy, 2, 1, '#ffd4c9');
        px(sx + 3, sy + 2, 2, 2, '#e65550');
      }
      px(11, 14, 3, 2, '#54b859'); // scallion/parsley garnish
      break;
    }

    case 'luncheon_meat': {
      // Iconic blue & gold rectangular luncheon meat tin
      box(3, 5, 18, 15, '#426b9c', O);
      px(4, 6, 16, 2, '#c8d6e0'); // silver lid edge
      px(9, 6, 5, 1, '#ffffff');
      box(5, 10, 14, 8, '#f0c46c', '#2c4669'); // warm gold label
      px(7, 12, 10, 4, '#e88b8b'); // pink ham slice graphic
      px(8, 13, 6, 1, '#ffc4c4');
      break;
    }

    case 'frozen_dumplings': {
      // Clear frosty bag with plump white dumplings
      box(4, 3, 16, 18, '#a7d6eb', O);
      px(5, 4, 14, 3, '#2d75a8'); // top header band
      px(8, 5, 8, 1, '#ffe89c');
      for (const [dx, dy] of [
        [6, 9],
        [12, 9],
        [7, 14],
        [13, 14],
      ]) {
        px(dx, dy, 5, 4, '#fff8eb');
        px(dx + 1, dy - 1, 3, 1, '#e8d8be');
        px(dx + 1, dy + 3, 3, 1, '#d4c3a7');
      }
      break;
    }

    case 'self_hotpot': {
      // Stacked red spicy self-heating hotpot box
      box(3, 6, 18, 14, '#d43628', O);
      px(4, 7, 16, 3, '#f7c948'); // lid rim
      box(6, 11, 12, 7, '#291c18', '#7a1911'); // pot illustration
      px(7, 12, 10, 4, '#e85b2c'); // spicy broth
      px(8, 12, 2, 2, '#5cc95c'); // veggies
      px(12, 13, 3, 2, '#ffcf87'); // beef slice
      px(9, 4, 1, 2, '#ffffff'); // steam
      px(14, 3, 1, 3, '#ffffff');
      break;
    }

    case 'hotpot_base': {
      // Rich red butter hotpot soup base packet
      box(4, 4, 16, 17, '#9e1b1b', O);
      px(5, 5, 14, 2, '#e6b03c');
      box(6, 8, 12, 9, '#d93829', '#5e0f0f');
      px(8, 10, 8, 5, '#f7cb52'); // golden emblem
      px(10, 11, 4, 3, '#b81d1d'); // chili center
      break;
    }

    case 'rice_sack': {
      // Plump beige vacuum-packed rice sack
      box(4, 4, 16, 17, '#e8d4ad', O);
      px(6, 2, 12, 3, '#c7ab7c'); // gathered top tie
      px(8, 4, 8, 1, '#9e3226'); // red seal cord
      px(5, 10, 14, 5, '#c94134'); // classic red brand stripe
      px(8, 11, 8, 3, '#fff4d9');
      px(10, 12, 4, 1, '#8c281e');
      px(5, 17, 14, 3, '#cbb38a'); // bottom shading
      break;
    }

    case 'cooking_oil': {
      // Golden peanut oil jug with red cap & handle
      box(5, 6, 13, 15, '#f2b830', O);
      box(9, 2, 5, 4, '#d93628', O); // red cap
      px(17, 8, 3, 8, '#d99a1e'); // handle
      px(18, 10, 1, 4, '#1b1410');
      px(7, 8, 2, 10, '#ffe48a'); // oil gloss
      box(7, 11, 9, 5, '#fff5dc', '#b37517');
      px(9, 13, 5, 1, '#d93628');
      break;
    }

    case 'instant_noodles': {
      // Bulk cardboard box of braised beef instant noodles
      box(2, 6, 20, 14, '#c78f54', O);
      px(3, 7, 18, 2, '#deb07a');
      px(10, 7, 4, 12, '#a66e3a'); // center tape
      box(4, 11, 16, 6, '#cc3328', '#732119'); // red noodle banner
      px(6, 13, 12, 2, '#ffe078');
      break;
    }

    case 'canned_peach': {
      // Glass jar packed with sunny golden yellow peaches
      box(6, 5, 12, 16, '#c7e8f5', O);
      box(7, 2, 10, 4, '#e04f3e', O); // checkered red lid
      px(9, 3, 2, 2, '#fff5e6');
      px(13, 3, 2, 2, '#fff5e6');
      px(7, 8, 10, 11, '#ffaf2e'); // peach syrup
      px(8, 9, 4, 4, '#ffd466'); // peach half 1
      px(12, 13, 4, 4, '#ffd466'); // peach half 2
      px(7, 7, 1, 12, '#ffffff'); // glass reflection
      break;
    }

    case 'potato_chips': {
      // Puffy green-and-gold crispy potato chip bag
      box(5, 3, 14, 18, '#46a343', O);
      px(6, 4, 12, 2, '#d9e33b'); // top crimp
      px(6, 18, 12, 2, '#d9e33b'); // bottom crimp
      px(8, 8, 8, 7, '#f7d348'); // golden chip emblem
      px(10, 10, 4, 3, '#e09a24');
      px(6, 6, 2, 10, '#78cf6b'); // sheen
      break;
    }

    case 'luosifen': {
      // Vibrant orange & purple Luosifen pack
      box(3, 4, 18, 16, '#6e3291', O);
      px(4, 5, 16, 4, '#f05a28');
      px(6, 10, 12, 7, '#fff2d1');
      px(8, 11, 8, 4, '#d92f26'); // spicy bowl
      px(10, 12, 4, 1, '#ffcf54');
      break;
    }

    case 'chocolate_bar': {
      // Unwrapped rich dark chocolate bar
      box(5, 3, 14, 18, '#6e3b8c', O); // purple wrapper
      box(6, 4, 12, 9, '#4a2618', O); // dark cocoa squares
      px(7, 5, 4, 3, '#693926');
      px(12, 5, 5, 3, '#693926');
      px(7, 9, 4, 3, '#5c3120');
      px(12, 9, 5, 3, '#5c3120');
      px(6, 13, 12, 2, '#d6dee6'); // silver foil tear
      break;
    }

    case 'cat_food': {
      // Orange kibble bag with cute cat ears emblem
      box(4, 3, 16, 18, '#e3832b', O);
      px(5, 4, 14, 3, '#b85614');
      // Pixel cat head icon
      px(8, 9, 8, 7, '#fff4de');
      px(8, 8, 2, 2, '#fff4de'); // left ear
      px(14, 8, 2, 2, '#fff4de'); // right ear
      px(10, 11, 1, 2, '#1b1410');
      px(13, 11, 1, 2, '#1b1410');
      px(11, 13, 2, 1, '#eb7171'); // pink nose
      break;
    }

    case 'cat_can': {
      // Squat gold tuna cat food tin
      box(4, 8, 16, 12, '#e8b343', O);
      px(5, 9, 14, 2, '#d5e2eb'); // silver pull lid
      px(7, 13, 8, 4, '#3b7cb8'); // fish body
      px(15, 13, 2, 4, '#2a5c8a'); // fish tail
      px(8, 14, 1, 1, '#ffffff');
      break;
    }

    case 'game_cart': {
      // Classic retro game cartridge
      box(4, 3, 16, 18, '#6e7e91', O);
      px(5, 4, 14, 2, '#96a8bd');
      px(17, 4, 2, 2, '#1b1410'); // notched corner
      box(6, 7, 12, 9, '#2b88c9', '#24303d'); // bright sticker art
      px(7, 12, 10, 3, '#56bf5c'); // green hills
      px(14, 8, 2, 2, '#ffe066'); // sun
      px(7, 17, 10, 2, '#4a5766'); // pins groove
      break;
    }

    case 'water_case': {
      // Blue 6-pack crate brimming with ice-blue mineral water bottles
      box(2, 7, 20, 14, '#2f6aa8', O);
      px(3, 12, 18, 8, '#235182');
      for (const ox of [4, 10, 16]) {
        box(ox, 4, 4, 9, '#9be4ff', '#1c446b');
        px(ox + 1, 3, 2, 2, '#2d8be0'); // blue bottle cap
        px(ox + 1, 6, 1, 5, '#ffffff'); // water glint
      }
      px(5, 15, 14, 2, '#4e91d4'); // crate handle slot
      break;
    }

    case 'water_jug': {
      // Giant 5L crystal pure water barrel
      box(5, 5, 14, 16, '#6bc8f5', O);
      box(9, 2, 6, 4, '#246eb8', O); // big blue cap
      px(7, 7, 3, 11, '#c9f3ff'); // liquid sparkle
      px(6, 11, 12, 4, '#2f82cf'); // horizontal grip band
      px(8, 12, 8, 2, '#e6f9ff');
      break;
    }

    case 'gas_can': {
      // Classic bright red steel gasoline jerrycan
      box(4, 5, 16, 16, '#c92e28', O);
      px(6, 3, 7, 3, '#c92e28'); // carry handle
      px(7, 4, 5, 1, '#1b1410');
      box(14, 2, 4, 4, '#f2c338', O); // yellow pour nozzle
      // X-emboss
      px(7, 9, 2, 2, '#911c17');
      px(15, 9, 2, 2, '#911c17');
      px(10, 12, 4, 3, '#911c17');
      px(7, 16, 2, 2, '#911c17');
      px(15, 16, 2, 2, '#911c17');
      break;
    }

    case 'battery_pack': {
      // Heavy portable power station with glowing cyan LED bars
      box(3, 6, 18, 14, '#36414d', O);
      px(6, 3, 12, 3, '#586778'); // top handle
      px(8, 4, 8, 2, '#1b1410');
      box(5, 9, 14, 5, '#19222b', '#1b1410'); // screen
      px(6, 10, 9, 3, '#4ef2ff'); // full charge bar!
      px(16, 10, 2, 3, '#ffe066'); // lightning indicator
      px(6, 16, 3, 2, '#e89632'); // AC socket
      px(11, 16, 3, 2, '#e89632');
      break;
    }

    case 'medkit': {
      // Crisp white hard-shell first-aid kit with bold red cross
      box(3, 6, 18, 14, '#eef3f7', O);
      px(8, 3, 8, 3, '#d9342b'); // handle
      px(9, 4, 6, 2, '#1b1410');
      px(10, 9, 4, 8, '#d92e2e'); // vertical bar
      px(8, 11, 8, 4, '#d92e2e'); // horizontal bar
      px(4, 18, 16, 1, '#b8c6d1');
      break;
    }

    case 'alarm_clock': {
      // Classic twin-bell golden brass alarm clock
      box(5, 7, 14, 13, '#e8b03c', O);
      box(5, 4, 5, 4, '#f5cc64', O); // left bell
      box(14, 4, 5, 4, '#f5cc64', O); // right bell
      px(11, 5, 2, 2, '#b88224'); // hammer
      box(7, 9, 10, 9, '#fff7e6', '#7a5418'); // clock face
      px(11, 10, 2, 4, '#1b1410'); // minute hand
      px(11, 13, 4, 1, '#d92e2e'); // hour hand
      px(6, 20, 2, 2, '#7a5418'); // legs
      px(16, 20, 2, 2, '#7a5418');
      break;
    }
  }

  return canvas;
}

// ==================== 4-Tier Dynamic Safe House Furniture Sprites ====================
function drawDryShelf(tier: 0 | 1 | 2 | 3): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(64, 72);
  const O = '#1b1410';

  // Metal frame posts & back shadow
  box(2, 4, 60, 66, '#2b2420', O);
  px(2, 4, 4, 66, '#6e7680');
  px(58, 4, 4, 66, '#6e7680');

  // 4 horizontal steel planks
  const ys = [16, 32, 48, 64];
  for (const y of ys) {
    box(3, y, 58, 5, '#8a939e', O);
    px(4, y + 1, 56, 1, '#b6c0cc');
  }

  // Tier 1+: Rice sacks on top + a few cans
  if (tier >= 1) {
    box(7, 3, 22, 13, '#e8d4ad', O);
    px(10, 8, 16, 3, '#c73e32');
    box(8, 22, 9, 10, '#cc3a2b', O);
    box(18, 22, 9, 10, '#e8b343', O);
    box(9, 37, 16, 11, '#c78f54', O);
  }
  // Tier 2+: Middle shelves heavily stocked with cans, oil, noodles
  if (tier >= 2) {
    box(31, 3, 24, 13, '#d9c196', O);
    px(35, 8, 16, 3, '#c73e32');
    box(29, 21, 9, 11, '#426b9c', O);
    box(39, 21, 9, 11, '#f2b830', O);
    box(49, 22, 7, 10, '#e04f3e', O);
    box(27, 37, 16, 11, '#c78f54', O);
    px(29, 41, 12, 3, '#cc3328');
    box(9, 53, 12, 11, '#ffaf2e', O);
    box(23, 53, 12, 11, '#ffaf2e', O);
  }
  // Tier 3 (OVERFLOWING!): Packed edge-to-edge + extra boxes stacked high
  if (tier >= 3) {
    box(45, 36, 12, 12, '#e8d4ad', O);
    box(37, 52, 10, 12, '#c78f54', O);
    box(48, 52, 9, 12, '#d93628', O);
    // Warm golden sparkle glints
    px(14, 1, 2, 2, '#ffe875');
    px(48, 2, 2, 2, '#ffe875');
  }

  return canvas;
}

function drawFreezer(tier: 0 | 1 | 2 | 3): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(64, 76);
  const O = '#1b1410';

  // Commercial stainless silver double-door shell
  box(2, 2, 60, 72, '#99aebf', O);
  px(4, 4, 56, 5, '#cddce8'); // top header
  px(5, 65, 54, 7, '#647787'); // bottom compressor grill
  for (let gx = 8; gx < 56; gx += 4) {
    px(gx, 67, 2, 3, '#2b3640');
  }

  // Twin glass doors
  const doors = [6, 33];
  for (const dx of doors) {
    box(dx, 11, 25, 52, tier > 0 ? '#2b4a63' : '#1d2d3b', '#334657');
    // Internal frosty top LED glow
    px(dx + 1, 12, 23, 3, tier > 0 ? '#d9f7ff' : '#587891');
    // 4 internal glass wire shelves
    for (const sy of [23, 35, 47, 59]) {
      px(dx + 1, sy, 23, 2, '#8faec4');
    }
    // Door handle bar
    px(dx === 6 ? dx + 21 : dx + 2, 28, 2, 16, '#dbe8f2');
  }

  // Visible colorful stocked goods inside the frosted glass doors!
  if (tier >= 1) {
    // Some red cola cans on top shelf, beef tray on 2nd
    for (const cx of [9, 14, 19]) {
      px(cx, 16, 4, 7, '#d92b2b');
      px(cx + 1, 16, 2, 1, '#ffffff');
    }
    px(9, 27, 12, 7, '#e6edf2');
    px(10, 28, 10, 5, '#d14343');
    px(11, 29, 8, 1, '#ffe4d4');
  }
  if (tier >= 2) {
    // Right door stocked too: orange juice + beef rolls + luncheon meat
    for (const cx of [36, 41, 46, 51]) {
      px(cx, 16, 4, 7, cx > 44 ? '#f79824' : '#d92b2b');
    }
    px(36, 27, 18, 7, '#e6edf2');
    px(37, 28, 16, 5, '#cc3939');
    px(38, 29, 14, 1, '#ffe4d4');
    for (const lx of [9, 17, 36, 44]) {
      px(lx, 39, 7, 8, '#4770a3');
      px(lx + 1, 41, 5, 4, '#f0c46c');
    }
  }
  if (tier >= 3) {
    // Packed completely full down to bottom hotpot shelf + sparkling frost glow!
    for (const cx of [24, 51]) {
      px(cx, 16, 4, 7, '#d92b2b');
    }
    px(22, 27, 6, 7, '#ff8c85');
    for (const hx of [9, 18, 36, 45]) {
      px(hx, 50, 8, 9, hx % 2 === 0 ? '#d93829' : '#3d994c');
      px(hx + 1, 51, 6, 2, '#f7cb48');
    }
    // Cold diagonal glass glint
    px(10, 15, 2, 10, 'rgba(255,255,255,0.45)');
    px(39, 15, 2, 10, 'rgba(255,255,255,0.45)');
    px(54, 5, 3, 2, '#7ef5ff'); // bright cool LED dot
  }

  return canvas;
}

function drawSnackShelf(tier: 0 | 1 | 2 | 3): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(48, 72);
  const O = '#1b1410';

  // Cozy warm oak display rack
  box(2, 4, 44, 66, '#5c3c24', O);
  px(4, 6, 40, 62, '#3d2717');
  for (const y of [22, 42, 62]) {
    box(3, y, 42, 5, '#9e6c41', O);
    px(4, y + 1, 40, 1, '#c7905b');
  }

  if (tier >= 1) {
    box(6, 10, 10, 12, '#46a343', O); // chips
    box(18, 10, 10, 12, '#6e3291', O); // luosifen
    box(6, 29, 12, 13, '#e3832b', O); // cat food
  }
  if (tier >= 2) {
    box(30, 10, 10, 12, '#e65832', O);
    box(20, 31, 10, 11, '#e8b343', O); // cat can
    box(32, 31, 9, 11, '#e8b343', O);
    box(7, 49, 12, 13, '#6e7e91', O); // game cart
  }
  if (tier >= 3) {
    box(21, 49, 10, 13, '#4a2618', O); // chocolate
    box(33, 49, 9, 13, '#d93b2b', O);
    px(22, 2, 3, 2, '#ffe875');
  }

  return canvas;
}

function drawWaterZone(tier: 0 | 1 | 2 | 3): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(64, 54);
  const O = '#1b1410';

  // Floor wooden pallet base
  box(2, 26, 60, 26, '#7a5838', O);
  for (let x = 6; x < 58; x += 10) {
    px(x, 28, 7, 22, '#966d46');
  }

  const drawBlueCrate = (x: number, y: number) => {
    box(x, y, 26, 20, '#2f6aa8', O);
    for (let bx = x + 3; bx < x + 22; bx += 5) {
      px(bx, y - 3, 4, 8, '#9be4ff');
      px(bx + 1, y - 4, 2, 2, '#2d8be0');
    }
    px(x + 4, y + 12, 18, 3, '#4e91d4');
  };

  if (tier >= 1) {
    drawBlueCrate(6, 24);
  }
  if (tier >= 2) {
    drawBlueCrate(33, 24);
    box(10, 8, 16, 18, '#6bc8f5', O); // big 5L jug stacked!
    px(15, 5, 6, 3, '#246eb8');
    px(12, 10, 3, 12, '#d4f6ff');
  }
  if (tier >= 3) {
    drawBlueCrate(33, 8);
    px(48, 3, 2, 2, '#b8f2ff');
    px(20, 3, 2, 2, '#b8f2ff');
  }

  return canvas;
}

function drawHardwareRack(tier: 0 | 1 | 2 | 3): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(64, 54);
  const O = '#1b1410';

  box(2, 6, 60, 46, '#2b2a28', O);
  box(3, 26, 58, 5, '#807668', O);
  box(3, 46, 58, 5, '#807668', O);

  if (tier >= 1) {
    // Red gas jerrycan
    box(7, 11, 14, 15, '#c92e28', O);
    px(15, 8, 4, 3, '#f2c338');
    // Brass alarm clock
    box(25, 14, 11, 12, '#e8b03c', O);
    px(27, 16, 7, 7, '#fff7e6');
  }
  if (tier >= 2) {
    // Glowing portable battery pack
    box(39, 12, 18, 14, '#36414d', O);
    px(42, 15, 10, 4, '#4ef2ff');
    // First-aid medkit
    box(8, 32, 18, 14, '#eef3f7', O);
    px(15, 35, 4, 8, '#d92e2e');
    px(13, 37, 8, 4, '#d92e2e');
  }
  if (tier >= 3) {
    box(29, 31, 14, 15, '#c92e28', O);
    box(45, 32, 12, 14, '#36414d', O);
    px(47, 35, 8, 4, '#4ef2ff');
    px(50, 3, 2, 2, '#ffe875');
  }

  return canvas;
}

// ==================== World Tiles, Props & Characters ====================
function drawWoodFloor(): HTMLCanvasElement {
  const { canvas, px } = makeCanvas(32, 32);
  px(0, 0, 32, 32, '#996a42');
  // Plank seams & subtle grain
  px(0, 7, 32, 1, '#754d2d');
  px(0, 15, 32, 1, '#754d2d');
  px(0, 23, 32, 1, '#754d2d');
  px(0, 31, 32, 1, '#754d2d');
  px(12, 0, 1, 7, '#754d2d');
  px(24, 8, 1, 7, '#754d2d');
  px(6, 16, 1, 7, '#754d2d');
  px(20, 24, 1, 7, '#754d2d');
  // Warm highlight streaks
  px(2, 2, 8, 1, '#ad7b4e');
  px(15, 10, 7, 1, '#ad7b4e');
  px(10, 19, 10, 1, '#ad7b4e');
  px(3, 26, 9, 1, '#ad7b4e');
  return canvas;
}

function drawHotpotTable(): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(56, 44);
  const O = '#1b1410';
  // Cozy low wooden table
  box(3, 8, 50, 30, '#8f5d34', O);
  px(5, 10, 46, 24, '#a67042');
  px(6, 38, 6, 5, '#59361c'); // legs
  px(44, 38, 6, 5, '#59361c');

  // Portable induction burner & bubbling hotpot!
  box(17, 11, 22, 20, '#343b42', O);
  box(19, 12, 18, 16, '#c73a2b', '#1b1410'); // rich spicy broth
  px(21, 14, 14, 12, '#e3552d');
  // Floating toppings (greens, beef, tofu, mushrooms)
  px(23, 16, 3, 3, '#58c454');
  px(29, 15, 4, 3, '#ffe4c7');
  px(24, 21, 4, 3, '#f79c7e');
  px(30, 20, 3, 3, '#58c454');
  px(27, 18, 2, 2, '#fff5d6');

  // Two cute dipping bowls & chopsticks
  box(8, 19, 7, 7, '#f2e8d5', O);
  box(41, 19, 7, 7, '#f2e8d5', O);
  px(10, 21, 3, 3, '#c78c48');
  px(43, 21, 3, 3, '#d95436');
  px(10, 29, 8, 1, '#3d2412');
  return canvas;
}

function drawOrangeCat(frame: 0 | 1): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(28, 22);
  const O = '#1b1410';
  // Curled sleeping / happy orange tabby cat
  box(4, 7 + frame, 18, 12 - frame, '#e88b35', O);
  px(7, 9 + frame, 2, 5, '#bf6019'); // tabby stripes
  px(11, 8 + frame, 2, 6, '#bf6019');
  px(15, 9 + frame, 2, 5, '#bf6019');
  // Cute round head
  box(16, 4 + frame, 10, 9, '#f29b44', O);
  px(17, 2 + frame, 2, 3, '#e88b35'); // ears
  px(23, 2 + frame, 2, 3, '#e88b35');
  px(18, 8 + frame, 2, 1, '#1b1410'); // smiling closed eyes
  px(22, 8 + frame, 2, 1, '#1b1410');
  px(20, 9 + frame, 2, 1, '#f59898'); // tiny pink nose
  // Fluffy curled tail
  px(2, 14, 4, 3, '#f29b44');
  px(2, 15, 2, 2, '#fff0d6');
  return canvas;
}

function drawPlayer(step: 0 | 1): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(28, 36);
  const O = '#1b1410';
  // Shadow
  px(6, 32, 16, 3, 'rgba(0,0,0,0.32)');
  // Boots
  box(8, 28 + (step === 0 ? 0 : -1), 5, 5, '#473326', O);
  box(15, 28 + (step === 1 ? 0 : -1), 5, 5, '#473326', O);
  // Warm trousers
  box(8, 23, 12, 6, '#4d5d73', O);
  // Cozy rust-orange knit sweater (matches concept art!)
  box(6, 13, 16, 11, '#cf6a29', O);
  px(8, 15, 12, 2, '#e3813d'); // knit rib highlight
  px(9, 19, 10, 2, '#b05119');
  // Hands
  px(4, 17, 3, 4, '#ffd9b3');
  px(21, 17, 3, 4, '#ffd9b3');
  // Head & messy brown hair
  box(7, 3, 14, 11, '#ffd9b3', O);
  box(6, 2, 16, 6, '#593722', O);
  px(6, 6, 3, 4, '#593722');
  px(19, 6, 3, 4, '#593722');
  // Cute friendly eyes
  px(10, 9, 2, 2, '#1b1410');
  px(16, 9, 2, 2, '#1b1410');
  px(9, 11, 2, 1, '#f29b8a'); // warm cheek blush
  px(17, 11, 2, 1, '#f29b8a');
  return canvas;
}

function drawCart(fill: 0 | 1 | 2): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(28, 24);
  const O = '#1b1410';
  // Wire basket frame
  box(4, 7, 20, 12, fill === 0 ? 'rgba(180,200,220,0.35)' : '#526578', O);
  px(2, 6, 4, 2, '#d93829'); // red handlebar
  // Wheels
  px(7, 19, 4, 4, '#1b1410');
  px(18, 19, 4, 4, '#1b1410');
  if (fill >= 1) {
    // Half pile of groceries
    box(6, 8, 7, 8, '#d92b2b', O); // cola pack
    box(14, 9, 8, 7, '#e8d4ad', O); // rice sack
  }
  if (fill >= 2) {
    // Piled sky-high mountain of supplies!
    box(8, 3, 9, 7, '#46a343', O); // chips
    box(16, 4, 7, 7, '#6bc8f5', O); // water
    box(5, 5, 6, 5, '#f0c46c', O); // canned goods
  }
  return canvas;
}

function drawZombie(step: 0 | 1): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(28, 36);
  const O = '#161c17';
  px(6, 32, 16, 3, 'rgba(0,0,0,0.38)');
  box(8, 28 + (step === 0 ? 0 : -1), 5, 5, '#2d3330', O);
  box(15, 28 + (step === 1 ? 0 : -1), 5, 5, '#2d3330', O);
  box(8, 22, 12, 7, '#3b4a59', O);
  // Tattered olive-brown jacket
  box(6, 13, 16, 10, '#5c5344', O);
  px(9, 15, 4, 4, '#434a3c');
  // Outstretched zombie arms
  px(2, 15 + step, 5, 4, '#7d9e6b');
  px(21, 15 + (1 - step), 5, 4, '#7d9e6b');
  // Pale green head
  box(7, 3, 14, 11, '#85ab71', O);
  px(7, 3, 14, 3, '#333b30');
  px(10, 8, 2, 2, '#1b1410');
  px(16, 8, 2, 2, '#1b1410');
  px(12, 11, 4, 2, '#3d2424');
  return canvas;
}

function drawPorchBox(): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(30, 28);
  const O = '#1b1410';
  px(3, 24, 24, 3, 'rgba(0,0,0,0.35)');
  box(3, 4, 24, 21, '#c9935b', O);
  px(4, 5, 22, 6, '#deb07a'); // top face
  px(13, 4, 4, 21, '#f2d479'); // bright yellow shipping tape
  box(6, 13, 6, 5, '#fff6e6', '#7a522b'); // barcode label
  px(7, 15, 4, 1, '#332820');
  return canvas;
}

function drawSteelDoor(): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(28, 76);
  const O = '#14191f';
  box(2, 2, 24, 72, '#5a6875', O);
  px(5, 5, 18, 66, '#718291');
  // Rivets & steel cross bars
  box(4, 16, 20, 5, '#46535e', O);
  box(4, 55, 20, 5, '#46535e', O);
  // Vault locking wheel
  box(8, 31, 12, 12, '#323c45', O);
  px(13, 32, 2, 10, '#cfdce8');
  px(9, 36, 10, 2, '#cfdce8');
  // Warm peephole glow
  px(12, 24, 4, 4, '#ffd978');
  return canvas;
}

function drawMarketAisle(kind: ContainerKind, empty: boolean): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(80, 44);
  const O = '#1b1410';
  const headerColors: Record<ContainerKind, string> = {
    freezer: '#3c99c9',
    dry: '#d4822a',
    snack: '#9c4db8',
    water: '#2b70ba',
    hardware: '#bf4234',
  };

  box(2, 2, 76, 40, empty ? '#2d333b' : '#4a535e', O);
  px(4, 4, 72, 6, headerColors[kind]); // colorful supermarket aisle banner!
  px(4, 20, 72, 3, '#7b8694');
  px(4, 36, 72, 4, '#7b8694');

  if (!empty) {
    const palette: Record<ContainerKind, string[]> = {
      freezer: ['#d92b2b', '#e6edf2', '#f79824', '#4770a3'],
      dry: ['#e8d4ad', '#f2b830', '#cc3328', '#ffaf2e'],
      snack: ['#46a343', '#6e3291', '#e3832b', '#e8b343'],
      water: ['#6bc8f5', '#9be4ff', '#2f6aa8', '#6bc8f5'],
      hardware: ['#c92e28', '#36414d', '#eef3f7', '#e8b03c'],
    };
    const cols = palette[kind];
    for (let i = 0; i < 8; i++) {
      const x = 6 + i * 9;
      box(x, 11, 7, 9, cols[i % cols.length], O);
      box(x, 24, 7, 12, cols[(i + 2) % cols.length], O);
    }
  } else {
    // Scattered lone empty box
    px(14, 28, 10, 7, '#5c4d3e');
    px(54, 13, 8, 6, '#4c545e');
  }

  return canvas;
}

function drawWallLamp(): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(20, 24);
  box(6, 2, 8, 5, '#4f433a', '#1b1410');
  box(4, 7, 12, 12, '#ffe082', '#9e621f');
  px(7, 9, 6, 7, '#fff9db');
  return canvas;
}

function drawPottedPlant(): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(24, 28);
  const O = '#1b1410';
  box(6, 17, 12, 9, '#b85c37', O);
  px(5, 15, 14, 3, '#cf6c44');
  // Lush pixel leaves
  box(8, 5, 8, 10, '#449e48', O);
  box(3, 8, 7, 7, '#58ba5c', O);
  box(14, 8, 7, 7, '#37823a', O);
  return canvas;
}

function drawOverturnedCart(): HTMLCanvasElement {
  const { canvas, px, box } = makeCanvas(38, 28);
  const O = '#182028';
  box(6, 8, 22, 14, '#5a6b7d', O);
  px(9, 11, 16, 8, '#303b47');
  px(12, 11, 2, 8, '#7b8d9e');
  px(18, 11, 2, 8, '#7b8d9e');
  px(28, 12, 6, 3, '#9c2d2d');
  px(7, 4, 4, 4, '#222a33');
  px(22, 4, 4, 4, '#222a33');
  return canvas;
}

export function generateAllPixelTextures(scene: Phaser.Scene): void {
  // 1. Register all 24 high-detail item icons for both Phaser & DOM close-up inspector
  const allItemIds: ItemId[] = [
    'iced_cola',
    'orange_juice',
    'beef_rolls',
    'shrimp_paste',
    'luncheon_meat',
    'frozen_dumplings',
    'self_hotpot',
    'hotpot_base',
    'rice_sack',
    'cooking_oil',
    'instant_noodles',
    'canned_peach',
    'potato_chips',
    'luosifen',
    'chocolate_bar',
    'cat_food',
    'cat_can',
    'game_cart',
    'water_case',
    'water_jug',
    'gas_can',
    'battery_pack',
    'medkit',
    'alarm_clock',
  ];

  for (const id of allItemIds) {
    const c = drawItemIcon(id);
    registerCanvas(scene, `item_${id}`, c);
    ITEM_ICON_URLS[id] = c.toDataURL('image/png');
  }

  // 2. Register 4-tier storage furniture sprites
  const tiers: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3];
  for (const t of tiers) {
    registerCanvas(scene, `container_dry_${t}`, drawDryShelf(t));
    registerCanvas(scene, `container_freezer_${t}`, drawFreezer(t));
    registerCanvas(scene, `container_snack_${t}`, drawSnackShelf(t));
    registerCanvas(scene, `container_water_${t}`, drawWaterZone(t));
    registerCanvas(scene, `container_hardware_${t}`, drawHardwareRack(t));
  }

  // 3. Register supermarket aisle sprites (full & empty)
  const kinds: ContainerKind[] = ['freezer', 'dry', 'snack', 'water', 'hardware'];
  for (const k of kinds) {
    registerCanvas(scene, `market_${k}_full`, drawMarketAisle(k, false));
    registerCanvas(scene, `market_${k}_empty`, drawMarketAisle(k, true));
  }

  // 4. Register world props & characters
  registerCanvas(scene, 'wood_floor', drawWoodFloor());
  registerCanvas(scene, 'hotpot_table', drawHotpotTable());
  registerCanvas(scene, 'orange_cat_0', drawOrangeCat(0));
  registerCanvas(scene, 'orange_cat_1', drawOrangeCat(1));
  registerCanvas(scene, 'player_0', drawPlayer(0));
  registerCanvas(scene, 'player_1', drawPlayer(1));
  registerCanvas(scene, 'cart_0', drawCart(0));
  registerCanvas(scene, 'cart_1', drawCart(1));
  registerCanvas(scene, 'cart_2', drawCart(2));
  registerCanvas(scene, 'zombie_0', drawZombie(0));
  registerCanvas(scene, 'zombie_1', drawZombie(1));
  registerCanvas(scene, 'porch_box', drawPorchBox());
  registerCanvas(scene, 'steel_door', drawSteelDoor());
  registerCanvas(scene, 'wall_lamp', drawWallLamp());
  registerCanvas(scene, 'potted_plant', drawPottedPlant());
  registerCanvas(scene, 'overturned_cart', drawOverturnedCart());
}
