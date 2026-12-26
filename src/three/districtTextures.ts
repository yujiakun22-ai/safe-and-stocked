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
      ctx.fillStyle = isApoc ? '#19222d' : '#2a323e';
      ctx.fillRect(0, 0, w, h);

      // Subtle mineral asphalt grain
      for (let i = 0; i < 900; i++) {
        const x = (i * 97) % w;
        const y = (i * 53) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(8,12,18,0.08)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Gutter edge lines near curbs
      ctx.fillStyle = isApoc ? 'rgba(130, 175, 215, 0.16)' : 'rgba(220, 214, 198, 0.24)';
      ctx.fillRect(0, 6, w, 4);
      ctx.fillRect(0, h - 10, w, 4);

      // Dashed yellow center lane markings
      ctx.fillStyle = isApoc ? '#b89437' : '#f2c144';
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
      ctx.fillStyle = isApoc ? '#1b2531' : '#2d3642';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) {
        const x = (i * 89) % w;
        const y = (i * 61) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(8,12,18,0.08)';
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.strokeStyle = isApoc ? 'rgba(120, 170, 210, 0.1)' : 'rgba(255, 240, 215, 0.08)';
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
      ctx.fillStyle = isApoc ? '#263342' : '#4a5564';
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
          const v = isApoc ? 46 + ((r * 17 + c * 23) & 15) : 96 + ((r * 19 + c * 13) & 15);
          ctx.fillStyle = isApoc
            ? `rgb(${v}, ${v + 12}, ${v + 24})`
            : `rgb(${v + 12}, ${v + 8}, ${v})`;
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, cw - 6, ch - 6, 4);
          ctx.fill();

          ctx.strokeStyle = isApoc ? 'rgba(130, 200, 255, 0.16)' : 'rgba(255, 240, 214, 0.12)';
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
      ctx.fillStyle = isApoc ? '#212d3b' : '#4a433d';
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
          const shade = isApoc ? 42 + ((r * 13 + c * 29) & 15) : 106 + ((r * 17 + c * 19) & 17);
          const warmAccent = !isApoc && (r + c) % 5 === 0;
          ctx.fillStyle = isApoc
            ? `rgb(${shade}, ${shade + 13}, ${shade + 25})`
            : warmAccent
              ? `rgb(${shade + 24}, ${shade + 8}, ${shade - 8})`
              : `rgb(${shade + 10}, ${shade + 4}, ${shade - 4})`;
          ctx.beginPath();
          ctx.roundRect(x + 2.5, y + 2.5, cw - 5, ch - 5, 4);
          ctx.fill();
        }
      }

      // Subtle central decorative stone runner band
      ctx.fillStyle = isApoc ? 'rgba(92, 196, 255, 0.14)' : 'rgba(255, 204, 128, 0.18)';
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
      ctx.fillStyle = isApoc ? '#233040' : '#594b42';
      ctx.fillRect(0, 0, w, h);

      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = isApoc
            ? alt
              ? '#2e3e52'
              : '#273547'
            : alt
              ? '#8c7663'
              : '#786454';
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, step - 6, step - 6, 6);
          ctx.fill();

          ctx.strokeStyle = isApoc ? 'rgba(120, 200, 255, 0.14)' : 'rgba(255, 218, 168, 0.18)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Warm terracotta diamond inlays at tile intersections
      ctx.fillStyle = isApoc ? 'rgba(255, 168, 92, 0.25)' : 'rgba(255, 146, 86, 0.42)';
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
        const c1 = isApoc ? '#1f3b3a' : '#e6f7f1';
        const c2 = isApoc ? '#193132' : '#d5efe6';
        const step = 64;
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            ctx.fillStyle = ((x + y) / step) % 2 === 0 ? c1 : c2;
            ctx.fillRect(x, y, step, step);
            ctx.strokeStyle = isApoc ? 'rgba(77, 240, 160, 0.16)' : 'rgba(42, 148, 114, 0.18)';
            ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
          }
        }
        ctx.fillStyle = isApoc ? 'rgba(77, 240, 160, 0.22)' : 'rgba(54, 186, 132, 0.24)';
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
        ctx.fillStyle = isApoc ? '#262b33' : '#585c63';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 480; i++) {
          const x = (i * 83) % w;
          const y = (i * 47) % h;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,245,230,0.04)' : 'rgba(15,18,22,0.08)';
          ctx.fillRect(x, y, 4, 2);
        }
        ctx.strokeStyle = 'rgba(20, 24, 30, 0.42)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, w - 2, h - 2);
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2, h);
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();

        ctx.fillStyle = isApoc ? 'rgba(224, 152, 52, 0.42)' : 'rgba(245, 184, 58, 0.52)';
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
        // Rugged slate-teal expedition rubber deck tiles with technical grid lines
        ctx.fillStyle = isApoc ? '#1a2b36' : '#3a4e5c';
        ctx.fillRect(0, 0, w, h);

        const step = 64;
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            ctx.fillStyle = ((x + y) / step) % 2 === 0
              ? isApoc ? '#1e3240' : '#415969'
              : isApoc ? '#182834' : '#364b59';
            ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
            // Rubber grip tread dots
            ctx.fillStyle = isApoc ? 'rgba(77, 228, 255, 0.14)' : 'rgba(165, 225, 245, 0.18)';
            ctx.fillRect(x + 12, y + 12, 10, 4);
            ctx.fillRect(x + 38, y + 38, 10, 4);
          }
        }
        ctx.strokeStyle = isApoc ? 'rgba(77, 228, 255, 0.22)' : 'rgba(130, 215, 240, 0.25)';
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
        // Cozy retro terracotta & warm cream checkerboard convenience diner tiles
        const c1 = isApoc ? '#3b2528' : '#f2e4d0';
        const c2 = isApoc ? '#261d24' : '#d67862';
        const step = 64;
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            ctx.fillStyle = ((x + y) / step) % 2 === 0 ? c1 : c2;
            ctx.fillRect(x, y, step, step);
            ctx.strokeStyle = isApoc ? 'rgba(255, 130, 110, 0.14)' : 'rgba(110, 56, 42, 0.18)';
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
          ? ['#3f3227', '#382c22', '#47382b', '#332820']
          : ['#cfa272', '#c49564', '#d8ad7d', '#bc8c5c'];
        for (let i = 0; i < planks; i++) {
          const y = i * ph;
          ctx.fillStyle = pal[i % pal.length];
          ctx.fillRect(0, y, w, ph);
          ctx.fillStyle = isApoc ? 'rgba(15,10,6,0.4)' : 'rgba(105,65,32,0.28)';
          ctx.fillRect(0, y + ph - 2, w, 2);
          const jointX = ((i * 113 + 45) % (w - 40)) + 20;
          ctx.fillRect(jointX, y, 2, ph);
        }
        // Subtle adorable paw-print tile stamp
        ctx.fillStyle = isApoc ? 'rgba(255, 202, 87, 0.16)' : 'rgba(130, 78, 36, 0.15)';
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
      const c1 = isApoc ? '#2e273d' : '#f2eaf8';
      const c2 = isApoc ? '#262034' : '#e5d8f2';
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.fillStyle = ((x + y) / step) % 2 === 0 ? c1 : c2;
          ctx.fillRect(x, y, step, step);
          ctx.strokeStyle = isApoc ? 'rgba(213, 140, 255, 0.16)' : 'rgba(145, 110, 178, 0.2)';
          ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
        }
      }
      // Subtle pastel terrazzo flecks
      const flecks = isApoc ? ['#d58cff', '#7dd8ff', '#ffe299'] : ['#b77ce6', '#72bfe0', '#f0a680'];
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = flecks[i % flecks.length];
        ctx.globalAlpha = isApoc ? 0.26 : 0.34;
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
    const bgMap: Record<ShopBuildingDef['id'], [string, string]> = {
      supermarket: ['#2d3b52', '#1e2736'],
      pharmacy: ['#13473d', '#0d2e28'],
      hardware: ['#3d2c22', '#2a201b'],
      outdoor_depot: ['#183c4f', '#102836'],
      snack_mart: ['#542127', '#36161b'],
      pet_cafe: ['#523920', '#362616'],
      bath_living: ['#3d2c57', '#261b38'],
    };
    const bgTop = bgMap[shop.id][isApoc ? 1 : 0];

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, bgTop);
    grad.addColorStop(1, '#121822');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 16);
    ctx.fill();

    // Glowing accent neon border
    ctx.strokeStyle = shop.accentHex;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 12);
    ctx.stroke();

    // Subtle inner hairline
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(18, 18, w - 36, h - 36, 8);
    ctx.stroke();

    // Main title
    ctx.fillStyle = '#fffaf0';
    ctx.font = '900 46px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = shop.accentHex;
    ctx.shadowBlur = 14;
    ctx.fillText(shop.signTitle, w * 0.5, h * 0.44);

    // Subtitle
    ctx.shadowBlur = 6;
    ctx.fillStyle = shop.accentHex;
    ctx.font = '800 21px ui-monospace, SFMono-Regular, Menlo, sans-serif';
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
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, isApoc ? '#1a1f2e' : '#33222b');
    grad.addColorStop(1, '#121620');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 14);
    ctx.fill();

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 10);
    ctx.stroke();

    ctx.fillStyle = '#fff9eb';
    ctx.font = '900 42px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = accentHex;
    ctx.shadowBlur = 16;
    ctx.fillText(title, w * 0.5, h * 0.42);

    ctx.shadowBlur = 6;
    ctx.fillStyle = accentHex;
    ctx.font = '800 19px ui-monospace, SFMono-Regular, Menlo, sans-serif';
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
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, h - 12, w, 12);
  });
}

export function getCheckpointSignTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(`checkpoint_sign_${isApoc ? 'apoc' : 'pre'}`, 384, 96, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, isApoc ? '#1a2634' : '#243447');
    grad.addColorStop(1, '#101720');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 12);
    ctx.fill();

    ctx.strokeStyle = isApoc ? '#4ef2ff' : '#ffbe55';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 10);
    ctx.stroke();

    ctx.fillStyle = '#fff9eb';
    ctx.font = '900 30px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⛰️ 山顶安全屋盘山道', w * 0.5, h * 0.42);

    ctx.fillStyle = isApoc ? '#78f6ff' : '#ffd275';
    ctx.font = '800 16px ui-monospace, SFMono-Regular, Menlo, sans-serif';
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
