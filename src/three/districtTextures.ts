import * as THREE from 'three';
import type { ShopBuildingDef, ShopFloorStyle } from '../data/locations';
import { markShared } from './dispose';
import { getMarketTileTexture } from './materials';

const districtTexCache = new Map<string, THREE.CanvasTexture>();

export function makeDistrictTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const existing = districtTexCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  markShared(tex);
  districtTexCache.set(key, tex);
  return tex;
}

export function getAsphaltRoadTexture(isApoc: boolean, repeatX = 4): THREE.CanvasTexture {
  return makeDistrictTex(
    `district_asphalt_${isApoc ? 'apoc' : 'pre'}_${repeatX}`,
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isApoc ? '#535e6b' : '#65707d';
      ctx.fillRect(0, 0, w, h);

      // Subtle matte clay mineral road grain
      for (let i = 0; i < 900; i++) {
        const x = (i * 97) % w;
        const y = (i * 53) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(38,46,56,0.06)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Clean painted gutter edge lines near curbs
      ctx.fillStyle = isApoc ? 'rgba(216, 224, 234, 0.24)' : 'rgba(248, 243, 232, 0.38)';
      ctx.fillRect(0, 6, w, 4);
      ctx.fillRect(0, h - 10, w, 4);

      // Crisp butter-yellow dashed center lane markings
      ctx.fillStyle = isApoc ? '#e0bf58' : '#f2c84b';
      const dashW = 54;
      const gap = 38;
      for (let x = 18; x < w; x += dashW + gap) {
        ctx.beginPath();
        ctx.roundRect(x, h * 0.5 - 5, dashW, 10, 3);
        ctx.fill();
      }
    },
    repeatX,
    1
  );
}

export function getAsphaltPlainTexture(isApoc: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  return makeDistrictTex(
    `district_asphalt_plain_${isApoc ? 'apoc' : 'pre'}_${repeatX}x${repeatY}`,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isApoc ? '#535e6b' : '#65707d';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) {
        const x = (i * 89) % w;
        const y = (i * 61) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(38,46,56,0.06)';
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.strokeStyle = isApoc ? 'rgba(210, 220, 230, 0.14)' : 'rgba(250, 244, 234, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    },
    repeatX,
    repeatY
  );
}

export function getSidewalkTexture(isApoc: boolean, repeatX = 14, repeatY = 1): THREE.CanvasTexture {
  return makeDistrictTex(
    `district_sidewalk_${isApoc ? 'apoc' : 'pre'}_${repeatX}x${repeatY}`,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isApoc ? '#647180' : '#c6b8a2';
      ctx.fillRect(0, 0, w, h);

      const cols = 4;
      const rows = 4;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        const shift = r % 2 === 0 ? 0 : cw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + shift;
          const y = r * ch;
          const v = isApoc ? 118 + ((r * 17 + c * 23) & 11) : 210 + ((r * 19 + c * 13) & 11);
          ctx.fillStyle = isApoc
            ? `rgb(${v}, ${v + 12}, ${v + 24})`
            : `rgb(${v + 10}, ${v}, ${v - 16})`;
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, cw - 6, ch - 6, 4);
          ctx.fill();

          ctx.strokeStyle = isApoc ? 'rgba(220, 228, 238, 0.18)' : 'rgba(255, 250, 240, 0.34)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    },
    repeatX,
    repeatY
  );
}

export function getCrossStreetCobbleTexture(isApoc: boolean, repeatX = 2, repeatY = 8): THREE.CanvasTexture {
  return makeDistrictTex(
    `district_cross_cobble_${isApoc ? 'apoc' : 'pre'}_${repeatX}x${repeatY}`,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isApoc ? '#5e6b79' : '#bfb09a';
      ctx.fillRect(0, 0, w, h);

      const rows = 8;
      const cols = 4;
      const cw = w / cols;
      const ch = h / rows;

      for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : cw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + offset;
          const y = r * ch;
          const shade = isApoc ? 114 + ((r * 13 + c * 29) & 13) : 204 + ((r * 17 + c * 19) & 13);
          const warmAccent = !isApoc && (r + c) % 5 === 0;
          ctx.fillStyle = isApoc
            ? `rgb(${shade}, ${shade + 11}, ${shade + 22})`
            : warmAccent
              ? `rgb(${shade + 16}, ${shade - 30}, ${shade - 52})`
              : `rgb(${shade + 11}, ${shade + 1}, ${shade - 15})`;
          ctx.beginPath();
          ctx.roundRect(x + 2.5, y + 2.5, cw - 5, ch - 5, 4);
          ctx.fill();
        }
      }

      // Subtle central decorative stone / terracotta runner band
      ctx.fillStyle = isApoc ? 'rgba(212, 222, 232, 0.16)' : 'rgba(224, 158, 118, 0.24)';
      ctx.fillRect(w * 0.44, 0, w * 0.12, h);
    },
    repeatX,
    repeatY
  );
}

export function getPlazaTileTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(
    `district_plaza_tile_${isApoc ? 'apoc' : 'pre'}`,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isApoc ? '#616e7d' : '#c4b199';
      ctx.fillRect(0, 0, w, h);

      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = isApoc
            ? alt
              ? '#8391a0'
              : '#758392'
            : alt
              ? '#e4d8c6'
              : '#d5c6b1';
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, step - 6, step - 6, 6);
          ctx.fill();

          ctx.strokeStyle = isApoc ? 'rgba(226, 234, 242, 0.18)' : 'rgba(255, 250, 242, 0.34)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Warm matte terracotta diamond inlays at tile intersections
      ctx.fillStyle = isApoc ? 'rgba(186, 154, 130, 0.42)' : 'rgba(216, 132, 96, 0.58)';
      for (let y = 64; y < h; y += 64) {
        for (let x = 64; x < w; x += 64) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-5, -5, 10, 10);
          ctx.restore();
        }
      }
    },
    3,
    3
  );
}

export function getShopFloorTexture(style: ShopFloorStyle, isApoc: boolean): THREE.CanvasTexture {
  if (style === 'market') {
    return getMarketTileTexture(isApoc);
  }

  if (style === 'pharmacy') {
    return makeDistrictTex(
      `district_floor_pharmacy_${isApoc ? 'apoc' : 'pre'}`,
      256,
      256,
      (ctx, w, h) => {
        const c1 = isApoc ? '#8fb0a8' : '#eef9f4';
        const c2 = isApoc ? '#81a29a' : '#dff2ea';
        const step = 64;
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            ctx.fillStyle = ((x + y) / step) % 2 === 0 ? c1 : c2;
            ctx.fillRect(x, y, step, step);
            ctx.strokeStyle = isApoc ? 'rgba(220, 238, 232, 0.22)' : 'rgba(74, 156, 126, 0.18)';
            ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
          }
        }
        ctx.fillStyle = isApoc ? 'rgba(205, 232, 222, 0.32)' : 'rgba(84, 182, 142, 0.24)';
        for (let y = 64; y < h; y += 64) {
          for (let x = 64; x < w; x += 64) {
            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      },
      3,
      3
    );
  }

  if (style === 'hardware') {
    return makeDistrictTex(
      `district_floor_hardware_${isApoc ? 'apoc' : 'pre'}`,
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = isApoc ? '#7b8590' : '#b7bcc2';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 480; i++) {
          const x = (i * 83) % w;
          const y = (i * 47) % h;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,242,0.08)' : 'rgba(42,48,56,0.07)';
          ctx.fillRect(x, y, 4, 2);
        }
        ctx.strokeStyle = isApoc ? 'rgba(54, 62, 72, 0.34)' : 'rgba(92, 98, 108, 0.28)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, w - 2, h - 2);
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2, h);
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();

        ctx.fillStyle = isApoc ? 'rgba(224, 174, 72, 0.52)' : 'rgba(235, 178, 66, 0.62)';
        ctx.fillRect(8, 12, w - 16, 5);
        ctx.fillRect(8, h - 17, w - 16, 5);
      },
      2,
      2
    );
  }

  if (style === 'outdoor') {
    return makeDistrictTex(
      `district_floor_outdoor_${isApoc ? 'apoc' : 'pre'}`,
      256,
      256,
      (ctx, w, h) => {
        // Matte coastal slate-blue camp deck tiles with crisp rubber grip pattern
        ctx.fillStyle = isApoc ? '#647b8a' : '#8ea6b5';
        ctx.fillRect(0, 0, w, h);

        const step = 64;
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            ctx.fillStyle = ((x + y) / step) % 2 === 0
              ? isApoc ? '#6e8696' : '#9ab2c1'
              : isApoc ? '#5d7483' : '#859dad';
            ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
            // Matte grip tread dots
            ctx.fillStyle = isApoc ? 'rgba(216, 232, 240, 0.2)' : 'rgba(240, 248, 252, 0.28)';
            ctx.fillRect(x + 12, y + 12, 10, 4);
            ctx.fillRect(x + 38, y + 38, 10, 4);
          }
        }
        ctx.strokeStyle = isApoc ? 'rgba(214, 230, 238, 0.24)' : 'rgba(232, 244, 250, 0.32)';
        ctx.lineWidth = 2;
        ctx.strokeRect(2, 2, w - 4, h - 4);
      },
      3,
      3
    );
  }

  if (style === 'diner') {
    return makeDistrictTex(
      `district_floor_diner_${isApoc ? 'apoc' : 'pre'}`,
      256,
      256,
      (ctx, w, h) => {
        // Cozy retro pastel terracotta & warm cream checkerboard diner tiles
        const c1 = isApoc ? '#a89c90' : '#f5ead9';
        const c2 = isApoc ? '#94776e' : '#de9c86';
        const step = 64;
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            ctx.fillStyle = ((x + y) / step) % 2 === 0 ? c1 : c2;
            ctx.fillRect(x, y, step, step);
            ctx.strokeStyle = isApoc ? 'rgba(78, 62, 58, 0.18)' : 'rgba(148, 96, 78, 0.16)';
            ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
          }
        }
      },
      3,
      3
    );
  }

  if (style === 'pet') {
    return makeDistrictTex(
      `district_floor_pet_${isApoc ? 'apoc' : 'pre'}`,
      256,
      256,
      (ctx, w, h) => {
        // Warm honey-oak wooden cafe planks with subtle paw-print accents
        const planks = 6;
        const ph = h / planks;
        const pal = isApoc
          ? ['#9a8570', '#8f7b67', '#a48e78', '#877460']
          : ['#ddb688', '#d3aa7b', '#e4bf93', '#cba172'];
        for (let i = 0; i < planks; i++) {
          const y = i * ph;
          ctx.fillStyle = pal[i % pal.length];
          ctx.fillRect(0, y, w, ph);
          ctx.fillStyle = isApoc ? 'rgba(58,46,36,0.28)' : 'rgba(130,88,52,0.22)';
          ctx.fillRect(0, y + ph - 2, w, 2);
          const jointX = ((i * 113 + 45) % (w - 40)) + 20;
          ctx.fillRect(jointX, y, 2, ph);
        }
        // Subtle adorable paw-print tile stamp
        ctx.fillStyle = isApoc ? 'rgba(238, 222, 190, 0.24)' : 'rgba(142, 92, 50, 0.16)';
        const drawPaw = (px: number, py: number) => {
          ctx.beginPath();
          ctx.arc(px, py, 7, 0, Math.PI * 2);
          ctx.fill();
          for (const [dx, dy] of [[-8, -8], [0, -11], [8, -8]]) {
            ctx.beginPath();
            ctx.arc(px + dx, py + dy, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
        };
        drawPaw(64, 72);
        drawPaw(190, 196);
      },
      3,
      3
    );
  }

  // 'bath': Pastel Scandinavian lavender-cream spa terrazzo ceramic tiles
  return makeDistrictTex(
    `district_floor_bath_${isApoc ? 'apoc' : 'pre'}`,
    256,
    256,
    (ctx, w, h) => {
      const c1 = isApoc ? '#8c849e' : '#f5effa';
      const c2 = isApoc ? '#807892' : '#eadff5';
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.fillStyle = ((x + y) / step) % 2 === 0 ? c1 : c2;
          ctx.fillRect(x, y, step, step);
          ctx.strokeStyle = isApoc ? 'rgba(226, 218, 240, 0.2)' : 'rgba(155, 128, 184, 0.18)';
          ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
        }
      }
      // Subtle pastel terrazzo flecks
      const flecks = isApoc ? ['#d8c0ed', '#a6d2e8', '#f0d8a8'] : ['#c494e6', '#85c4e0', '#f0b290'];
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = flecks[i % flecks.length];
        ctx.globalAlpha = isApoc ? 0.3 : 0.34;
        ctx.fillRect((i * 73 + 11) % w, (i * 41 + 19) % h, 4, 3);
      }
      ctx.globalAlpha = 1;
    },
    3,
    3
  );
}

export function getSignboardTexture(shop: ShopBuildingDef, isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(`shop_sign_${shop.id}_${isApoc ? 'apoc' : 'pre'}`, 512, 144, (ctx, w, h) => {
    const enamelMap: Record<ShopBuildingDef['id'], { border: string; title: string; sub: string; pill: string }> = {
      supermarket: { border: '#e69838', title: '#3b322a', sub: '#ffffff', pill: '#e69838' },
      pharmacy: { border: '#4ab888', title: '#254037', sub: '#ffffff', pill: '#4ab888' },
      hardware: { border: '#d9783b', title: '#3d3028', sub: '#ffffff', pill: '#d9783b' },
      outdoor_depot: { border: '#4d9ec2', title: '#253947', sub: '#ffffff', pill: '#4d9ec2' },
      snack_mart: { border: '#df6258', title: '#422929', sub: '#ffffff', pill: '#df6258' },
      pet_cafe: { border: '#e8a43e', title: '#473422', sub: '#ffffff', pill: '#e8a43e' },
      bath_living: { border: '#9c74cc', title: '#392d47', sub: '#ffffff', pill: '#9c74cc' },
    };
    const pal = enamelMap[shop.id];

    // Clean matte milk-white / warm porcelain enamel toy plaque (ZERO neon glow!)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, isApoc ? '#eceae4' : '#fcfaf5');
    grad.addColorStop(1, isApoc ? '#dddad2' : '#f3eee4');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 18);
    ctx.fill();

    // Crisp solid painted enamel border
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 14);
    ctx.stroke();

    // Subtle inner craft hairline
    ctx.strokeStyle = 'rgba(72, 62, 52, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(20, 20, w - 40, h - 40, 8);
    ctx.stroke();

    // Tactile painted toy corner pins
    ctx.fillStyle = pal.border;
    for (const [rx, ry] of [
      [28, 28],
      [w - 28, 28],
      [28, h - 28],
      [w - 28, h - 28],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp charcoal main title (ZERO shadowBlur!)
    ctx.fillStyle = pal.title;
    ctx.font = '900 44px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shop.signTitle, w * 0.5, h * 0.41);

    // Clean matte enamel subtitle badge
    ctx.font = '800 18px ui-monospace, SFMono-Regular, Menlo, sans-serif';
    const pillW = Math.min(w - 86, Math.max(230, ctx.measureText(shop.signSub).width + 36));
    const pillH = 30;
    ctx.fillStyle = pal.pill;
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - pillW * 0.5, h * 0.77 - pillH * 0.5, pillW, pillH, 15);
    ctx.fill();

    ctx.fillStyle = pal.sub;
    ctx.fillText(shop.signSub, w * 0.5, h * 0.78);
  });
}

export function getArchwaySignTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  isApoc: boolean,
  key: string
): THREE.CanvasTexture {
  return makeDistrictTex(`arch_sign_${key}_${isApoc ? 'apoc' : 'pre'}`, 512, 128, (ctx, w, h) => {
    const borderHex =
      key === 'cross_north'
        ? isApoc ? '#5c8ea6' : '#4a98ba'
        : key === 'cross_south'
          ? isApoc ? '#b86c52' : '#de7249'
          : accentHex;

    // Clean matte cream enamel archway banner (ZERO dark neon box!)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, isApoc ? '#eae8e2' : '#fcfaf5');
    grad.addColorStop(1, isApoc ? '#dcd9d1' : '#f2ece0');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 16);
    ctx.fill();

    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 12);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(72, 64, 56, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(19, 19, w - 38, h - 38, 7);
    ctx.stroke();

    // Crisp charcoal typography (ZERO shadowBlur!)
    ctx.fillStyle = '#323840';
    ctx.font = '900 40px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w * 0.5, h * 0.4);

    // Clean matte enamel subtitle pill
    ctx.font = '800 17px ui-monospace, SFMono-Regular, Menlo, sans-serif';
    const pillW = Math.min(w - 80, Math.max(210, ctx.measureText(subtitle).width + 32));
    const pillH = 26;
    ctx.fillStyle = borderHex;
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - pillW * 0.5, h * 0.77 - pillH * 0.5, pillW, pillH, 13);
    ctx.fill();

    ctx.fillStyle = '#fffdf8';
    ctx.fillText(subtitle, w * 0.5, h * 0.78);
  });
}

export function getAwningStripeTexture(colorA: string, colorB: string, key: string): THREE.CanvasTexture {
  return makeDistrictTex(`awning_${key}`, 256, 128, (ctx, w, h) => {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(i * sw, 0, sw + 1, h);
    }
    ctx.fillStyle = 'rgba(55,40,28,0.14)';
    ctx.fillRect(0, h - 12, w, 12);
  });
}

export function getCheckpointSignTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(`checkpoint_sign_${isApoc ? 'apoc' : 'pre'}`, 384, 96, (ctx, w, h) => {
    const borderHex = isApoc ? '#5c8c7e' : '#d9983d';

    // Crisp painted cream wooden-enamel mountain checkpoint signboard
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, isApoc ? '#ebe9e3' : '#fcfaf5');
    grad.addColorStop(1, isApoc ? '#dcdad2' : '#f2ece0');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 14);
    ctx.fill();

    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 10);
    ctx.stroke();

    ctx.fillStyle = '#313940';
    ctx.font = '900 28px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⛰️ 山顶安全屋盘山道', w * 0.5, h * 0.4);

    ctx.fillStyle = isApoc ? '#3c6e60' : '#b5721d';
    ctx.font = '800 15px ui-monospace, SFMono-Regular, Menlo, sans-serif';
    ctx.fillText('HILLTOP SAFE HOUSE · CHECKPOINT', w * 0.5, h * 0.76);
  });
}

export function getHilltopBeamAlphaTexture(): THREE.CanvasTexture {
  return makeDistrictTex('district_hilltop_beam_alpha', 32, 128, (bctx) => {
    const bgrad = bctx.createLinearGradient(0, 0, 0, 128);
    bgrad.addColorStop(0.0, '#ffffff');
    bgrad.addColorStop(0.2, '#c0c0c0');
    bgrad.addColorStop(0.58, '#424242');
    bgrad.addColorStop(0.88, '#0f0f0f');
    bgrad.addColorStop(1.0, '#000000');
    bctx.fillStyle = bgrad;
    bctx.fillRect(0, 0, 32, 128);
  });
}
