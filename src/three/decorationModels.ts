import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { DecorationId } from '../data/decorations';
import { mergeStaticSubtree } from './batching';
import { markShared } from './dispose';

const decorTexCache = new Map<string, THREE.CanvasTexture>();

function makeDecorTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const existing = decorTexCache.get(key);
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
  decorTexCache.set(key, tex);
  return tex;
}

const decorMatCache = new Map<string, THREE.MeshStandardMaterial>();
const decorLambertCache = new Map<string, THREE.MeshLambertMaterial>();

function serializeDecorExtraKey(extra: Record<string, unknown>): string {
  const keys = Object.keys(extra);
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
  roughness = 0.46,
  metalness = 0.05,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {}
): THREE.MeshStandardMaterial {
  const extraKey = serializeDecorExtraKey(extra as Record<string, unknown>);
  if (extraKey === '__nocache__') {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  }
  const key = `${color}|${roughness}|${metalness}|${extraKey}`;
  const cached = decorMatCache.get(key);
  if (cached) return cached;

  const created = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  markShared(created);
  decorMatCache.set(key, created);
  return created;
}

function lambertMat(
  color: number,
  extra: Partial<THREE.MeshLambertMaterialParameters> = {}
): THREE.MeshLambertMaterial {
  const extraKey = serializeDecorExtraKey(extra as Record<string, unknown>);
  if (extraKey === '__nocache__') {
    return new THREE.MeshLambertMaterial({ color, ...extra });
  }
  const key = `lam|${color}|${extraKey}`;
  const cached = decorLambertCache.get(key);
  if (cached) return cached;

  const created = new THREE.MeshLambertMaterial({ color, ...extra });
  markShared(created);
  decorLambertCache.set(key, created);
  return created;
}

// ==================== Procedural Canvas Textures ====================

function getPersianRugTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_rug_persian', 512, 384, (ctx, w, h) => {
    // Rich wine-burgundy velvet base
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 24, w * 0.5, h * 0.5, w * 0.62);
    grad.addColorStop(0, '#8d1f2d');
    grad.addColorStop(0.65, '#6e1421');
    grad.addColorStop(1, '#520d17');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle woven pile grain
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,220,175,0.045)' : 'rgba(20,5,8,0.08)';
      ctx.fillRect(0, y, w, 2);
    }

    // Concentric ornate Persian border bands
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.strokeStyle = '#1b354a';
    ctx.lineWidth = 22;
    ctx.strokeRect(32, 32, w - 64, h - 64);

    ctx.strokeStyle = '#f2d084';
    ctx.lineWidth = 4;
    ctx.strokeRect(46, 46, w - 92, h - 92);

    // Repeating diamond border motifs along the navy band
    ctx.fillStyle = '#e8b956';
    for (let x = 44; x <= w - 44; x += 26) {
      for (const y of [32, h - 32]) {
        ctx.beginPath();
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x + 7, y);
        ctx.lineTo(x, y + 6);
        ctx.lineTo(x - 7, y);
        ctx.closePath();
        ctx.fill();
      }
    }
    for (let y = 58; y <= h - 58; y += 26) {
      for (const x of [32, w - 32]) {
        ctx.beginPath();
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x + 7, y);
        ctx.lineTo(x, y + 6);
        ctx.lineTo(x - 7, y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Ornate golden corner spandrels
    const corners: [number, number][] = [
      [54, 54],
      [w - 54, 54],
      [54, h - 54],
      [w - 54, h - 54],
    ];
    for (const [cx, cy] of corners) {
      ctx.fillStyle = '#d89d3c';
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#244b5e';
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7df9d';
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Central grand diamond lotus medallion
    const mx = w * 0.5;
    const my = h * 0.5;
    const drawDiamond = (rx: number, ry: number, fill: string, stroke?: string) => {
      ctx.beginPath();
      ctx.moveTo(mx, my - ry);
      ctx.lineTo(mx + rx, my);
      ctx.lineTo(mx, my + ry);
      ctx.lineTo(mx - rx, my);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    };
    drawDiamond(112, 78, '#1e3f52', '#e8b956');
    drawDiamond(82, 56, '#9c2231', '#f7df9d');
    drawDiamond(48, 32, '#e8b956');
    drawDiamond(22, 15, '#fff0c7');

    // Medallion floral pendants left & right
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#e8b956';
      ctx.beginPath();
      ctx.arc(mx + dir * 134, my, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8b1e2c';
      ctx.beginPath();
      ctx.arc(mx + dir * 134, my, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getCreamGridRugTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_rug_cream_grid', 512, 384, (ctx, w, h) => {
    ctx.fillStyle = '#f7efe1';
    ctx.fillRect(0, 0, w, h);

    const cols = 8;
    const rows = 6;
    const cw = (w - 36) / cols;
    const ch = (h - 36) / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isOat = (r + c) % 2 === 1;
        ctx.fillStyle = isOat ? '#dfcaa9' : '#fbf4e7';
        ctx.beginPath();
        ctx.roundRect(18 + c * cw + 2, 18 + r * ch + 2, cw - 4, ch - 4, 8);
        ctx.fill();
      }
    }

    // Soft tufted shag yarn texture dots
    for (let i = 0; i < 1100; i++) {
      const x = (i * 97 + 13) % w;
      const y = (i * 59 + 29) % h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,245,0.28)' : 'rgba(148,118,84,0.12)';
      ctx.beginPath();
      ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm stitched cream piping border
    ctx.strokeStyle = '#cdb088';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  });
}

function getMatchaRugTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_rug_matcha', 512, 512, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = '#537e43';
    ctx.fillRect(0, 0, w, h);

    // Layered organic mossy matcha rings
    const rings: [number, string][] = [
      [250, '#446b37'],
      [216, '#5c8a4a'],
      [172, '#78a85c'],
      [126, '#94c070'],
      [82, '#699951'],
      [42, '#b0d686'],
    ];
    for (const [r, col] of rings) {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let a = 0; a <= 48; a++) {
        const theta = (a / 48) * Math.PI * 2;
        const wobble = Math.sin(theta * 5 + r * 0.04) * 9 + Math.cos(theta * 3) * 6;
        const rx = cx + Math.cos(theta) * (r + wobble);
        const ry = cy + Math.sin(theta) * (r + wobble);
        if (a === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Plush moss tuft stippling
    for (let i = 0; i < 1400; i++) {
      const ang = i * 2.39996;
      const rad = Math.sqrt(i / 1400) * 242;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(215, 245, 170, 0.24)' : 'rgba(34, 62, 26, 0.16)';
      ctx.beginPath();
      ctx.arc(x, y, 2.4 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getIndustrialRugTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_rug_industrial', 512, 384, (ctx, w, h) => {
    // Bold yellow-black hazard stripe outer frame
    ctx.fillStyle = '#1e2329';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = '#ebb028';
    for (let x = -h; x < w + h; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 22, h);
      ctx.lineTo(x + 22 + h, 0);
      ctx.lineTo(x + h, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Heavy dark rubber anti-slip core
    ctx.fillStyle = '#252c35';
    ctx.beginPath();
    ctx.roundRect(36, 36, w - 72, h - 72, 16);
    ctx.fill();
    ctx.strokeStyle = '#475362';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Embossed diamond-plate tread marks
    ctx.fillStyle = 'rgba(155, 178, 204, 0.14)';
    for (let y = 56; y < h - 56; y += 26) {
      for (let x = 56; x < w - 56; x += 26) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(((x + y) % 52 === 0 ? 1 : -1) * Math.PI * 0.25);
        ctx.fillRect(-7, -2.2, 14, 4.4);
        ctx.restore();
      }
    }

    // Crisp tactical stencil badge
    ctx.strokeStyle = 'rgba(235, 176, 40, 0.72)';
    ctx.lineWidth = 3;
    ctx.strokeRect(w * 0.27, h * 0.37, w * 0.46, h * 0.26);
    ctx.fillStyle = '#f2c14e';
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SAFE ZONE // 01', w * 0.5, h * 0.5);
  });
}

function getStarryRugTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_rug_starry', 512, 384, (ctx, w, h) => {
    // Deep celestial indigo-violet velvet
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, w * 0.62);
    grad.addColorStop(0, '#272663');
    grad.addColorStop(0.55, '#191a45');
    grad.addColorStop(1, '#10112e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle starry nebula clouds
    const neb = ctx.createRadialGradient(w * 0.32, h * 0.36, 8, w * 0.32, h * 0.36, 130);
    neb.addColorStop(0, 'rgba(130, 108, 255, 0.24)');
    neb.addColorStop(1, 'rgba(130, 108, 255, 0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);

    // Delicate gold celestial double border
    ctx.strokeStyle = '#e5be62';
    ctx.lineWidth = 5;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = 'rgba(229, 190, 98, 0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, w - 60, h - 60);

    // Golden celestial orbit rings
    ctx.strokeStyle = 'rgba(240, 205, 118, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.5, 135, 92, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Central radiant golden crescent moon
    ctx.fillStyle = '#f8d36d';
    ctx.beginPath();
    ctx.arc(w * 0.48, h * 0.5, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#23235a';
    ctx.beginPath();
    ctx.arc(w * 0.515, h * 0.475, 42, 0, Math.PI * 2);
    ctx.fill();

    // Helper for 4-point golden stars
    const drawStar = (sx: number, sy: number, r: number, col = '#ffe89e') => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.quadraticCurveTo(sx, sy, sx + r, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy + r);
      ctx.quadraticCurveTo(sx, sy, sx - r, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy - r);
      ctx.closePath();
      ctx.fill();
    };

    const bigStars: [number, number, number][] = [
      [w * 0.57, h * 0.47, 18],
      [110, 102, 16],
      [402, 106, 15],
      [118, 286, 15],
      [396, 278, 17],
      [256, 70, 12],
      [256, 314, 12],
      [74, 192, 11],
      [438, 192, 11],
    ];
    for (const [sx, sy, sr] of bigStars) drawStar(sx, sy, sr);

    // Scattered tiny stardust dots
    for (let i = 0; i < 85; i++) {
      const sx = 38 + ((i * 113 + 21) % (w - 76));
      const sy = 38 + ((i * 71 + 17) % (h - 76));
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,240,185,0.85)' : 'rgba(180,210,255,0.65)';
      ctx.beginPath();
      ctx.arc(sx, sy, 1.4 + (i % 2) * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getRetroPosterTexture(variant: 'beach' | 'hotpot' | 'cat'): THREE.CanvasTexture {
  return makeDecorTex(`decor_poster_${variant}`, 256, 340, (ctx, w, h) => {
    // Warm cream museum matte border
    ctx.fillStyle = '#f6ecd9';
    ctx.fillRect(0, 0, w, h);

    const px = 16;
    const py = 16;
    const pw = w - 32;
    const ph = h - 54;

    if (variant === 'beach') {
      const sky = ctx.createLinearGradient(0, py, 0, py + ph);
      sky.addColorStop(0, '#ff8f5e');
      sky.addColorStop(0.5, '#ffd07b');
      sky.addColorStop(0.68, '#3f8ea6');
      sky.addColorStop(1, '#e8be7d');
      ctx.fillStyle = sky;
      ctx.fillRect(px, py, pw, ph);

      // Glowing vintage sun
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.arc(w * 0.5, py + ph * 0.42, 46, 0, Math.PI * 2);
      ctx.fill();

      // Stylized palm silhouette
      ctx.strokeStyle = '#292c3d';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(px + 28, py + ph);
      ctx.quadraticCurveTo(px + 54, py + ph * 0.62, px + 80, py + ph * 0.36);
      ctx.stroke();

      ctx.fillStyle = '#292c3d';
      for (const ang of [-2.4, -1.7, -0.8, 0.1, 0.7]) {
        ctx.beginPath();
        ctx.ellipse(px + 80 + Math.cos(ang) * 28, py + ph * 0.36 + Math.sin(ang) * 16, 28, 8, ang, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#3b2c23';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SUNSET BAY', w * 0.5, h - 14);
    } else if (variant === 'hotpot') {
      const bg = ctx.createLinearGradient(0, py, 0, py + ph);
      bg.addColorStop(0, '#c73a2b');
      bg.addColorStop(1, '#851b15');
      ctx.fillStyle = bg;
      ctx.fillRect(px, py, pw, ph);

      // Golden sunburst rays
      ctx.fillStyle = '#f5c65c';
      ctx.beginPath();
      ctx.arc(w * 0.5, py + ph * 0.45, 74, 0, Math.PI * 2);
      ctx.fill();

      // Cozy steaming red pot graphic
      ctx.fillStyle = '#2a2220';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, py + ph * 0.56, 62, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff5c26';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, py + ph * 0.53, 50, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe9bd';
      ctx.beginPath();
      ctx.arc(w * 0.44, py + ph * 0.51, 10, 0, Math.PI * 2);
      ctx.arc(w * 0.56, py + ph * 0.55, 11, 0, Math.PI * 2);
      ctx.fill();

      // Rising steam curls
      ctx.strokeStyle = '#fff5dc';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (const sx of [w * 0.38, w * 0.5, w * 0.62]) {
        ctx.beginPath();
        ctx.moveTo(sx, py + ph * 0.34);
        ctx.quadraticCurveTo(sx + 12, py + ph * 0.24, sx - 6, py + ph * 0.14);
        ctx.stroke();
      }
      ctx.fillStyle = '#3b2c23';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STAY STOCKED', w * 0.5, h - 14);
    } else {
      ctx.fillStyle = '#24344d';
      ctx.fillRect(px, py, pw, ph);

      // Warm golden moon
      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.arc(w * 0.62, py + 62, 34, 0, Math.PI * 2);
      ctx.fill();

      // Chubby orange cat silhouette
      ctx.fillStyle = '#f0923c';
      ctx.beginPath();
      ctx.arc(w * 0.48, py + ph * 0.68, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w * 0.48, py + ph * 0.45, 36, 0, Math.PI * 2);
      ctx.fill();
      // Ears
      ctx.beginPath();
      ctx.moveTo(w * 0.32, py + ph * 0.38);
      ctx.lineTo(w * 0.36, py + ph * 0.24);
      ctx.lineTo(w * 0.46, py + ph * 0.35);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w * 0.64, py + ph * 0.38);
      ctx.lineTo(w * 0.6, py + ph * 0.24);
      ctx.lineTo(w * 0.5, py + ph * 0.35);
      ctx.fill();

      // Happy eyes
      ctx.fillStyle = '#1f1916';
      ctx.beginPath();
      ctx.arc(w * 0.42, py + ph * 0.44, 4, 0, Math.PI * 2);
      ctx.arc(w * 0.54, py + ph * 0.44, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3b2c23';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('COZY PURR', w * 0.5, h - 14);
    }
  });
}

function getPegboardTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_pegboard', 256, 160, (ctx, w, h) => {
    ctx.fillStyle = '#38424f';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#526072';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Crisp perforated peg holes grid
    ctx.fillStyle = '#181e26';
    for (let y = 18; y <= h - 18; y += 16) {
      for (let x = 18; x <= w - 18; x += 16) {
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function getColaSignTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_cola_sign', 512, 256, (ctx, w, h) => {
    // Glossy classic crimson retro enamel red
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#e32b2b');
    grad.addColorStop(0.5, '#c4181c');
    grad.addColorStop(1, '#940e14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // White diner pinstripe border
    ctx.strokeStyle = '#fff5e4';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(14, 14, w - 28, h - 28, 36);
    ctx.stroke();

    // Sweeping iconic white soda wave ribbon
    ctx.strokeStyle = 'rgba(255, 248, 236, 0.94)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(34, h * 0.72);
    ctx.bezierCurveTo(w * 0.34, h * 0.56, w * 0.64, h * 0.88, w - 34, h * 0.66);
    ctx.stroke();

    // Retro typography
    ctx.fillStyle = '#fff9ee';
    ctx.font = '900 72px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(70, 0, 0, 0.5)';
    ctx.shadowBlur = 10;
    ctx.fillText('ICE COLA', w * 0.5, h * 0.42);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#ffe28a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('★  REFRESHINGLY STOCKED  ★', w * 0.5, h * 0.84);
  });
}

function getNeonStockedTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_neon_stocked', 512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#111626';
    ctx.fillRect(0, 0, w, h);

    // Soft ambient neon halos baked onto backing acrylic
    const glowPink = ctx.createRadialGradient(w * 0.5, h * 0.34, 10, w * 0.5, h * 0.34, 190);
    glowPink.addColorStop(0, 'rgba(255, 72, 188, 0.42)');
    glowPink.addColorStop(1, 'rgba(255, 72, 188, 0)');
    ctx.fillStyle = glowPink;
    ctx.fillRect(0, 0, w, h);

    const glowCyan = ctx.createRadialGradient(w * 0.5, h * 0.72, 10, w * 0.5, h * 0.72, 210);
    glowCyan.addColorStop(0, 'rgba(56, 236, 255, 0.42)');
    glowCyan.addColorStop(1, 'rgba(56, 236, 255, 0)');
    ctx.fillStyle = glowCyan;
    ctx.fillRect(0, 0, w, h);

    // Hot-pink glowing "FULL"
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 84px "Trebuchet MS", sans-serif';
    ctx.shadowColor = '#ff38b8';
    ctx.shadowBlur = 24;
    ctx.strokeStyle = '#ff6ad0';
    ctx.lineWidth = 8;
    ctx.strokeText('FULL', w * 0.5, h * 0.33);
    ctx.fillStyle = '#ffe8f8';
    ctx.fillText('FULL', w * 0.5, h * 0.33);

    // Electric-cyan glowing "STOCK"
    ctx.font = '900 82px "Trebuchet MS", sans-serif';
    ctx.shadowColor = '#18e8ff';
    ctx.shadowBlur = 26;
    ctx.strokeStyle = '#5cf2ff';
    ctx.lineWidth = 8;
    ctx.strokeText('STOCK', w * 0.5, h * 0.72);
    ctx.fillStyle = '#e8ffff';
    ctx.fillText('STOCK', w * 0.5, h * 0.72);
    ctx.shadowBlur = 0;
  });
}

function getCorduroyTexture(): THREE.CanvasTexture {
  return makeDecorTex(
    'decor_corduroy_caramel',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#d4793c';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 6) {
        ctx.fillStyle = 'rgba(255, 224, 185, 0.14)';
        ctx.fillRect(x, 0, 2, h);
        ctx.fillStyle = 'rgba(92, 40, 12, 0.18)';
        ctx.fillRect(x + 3, 0, 2, h);
      }
    },
    2,
    2
  );
}

function getPlaidBlanketTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_plaid_blanket', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f2e4cc';
    ctx.fillRect(0, 0, w, h);
    const step = 48;
    for (let i = 0; i < w; i += step) {
      ctx.fillStyle = 'rgba(186, 52, 42, 0.42)';
      ctx.fillRect(i, 0, 16, h);
      ctx.fillRect(0, i, w, 16);
      ctx.fillStyle = 'rgba(46, 94, 72, 0.36)';
      ctx.fillRect(i + 24, 0, 8, h);
      ctx.fillRect(0, i + 24, w, 8);
    }
  });
}

function getSisalRopeTexture(): THREE.CanvasTexture {
  return makeDecorTex(
    'decor_sisal_rope',
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#d6b685';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) {
        ctx.fillStyle = 'rgba(255, 240, 210, 0.25)';
        ctx.fillRect(0, y, w, 3);
        ctx.fillStyle = 'rgba(112, 82, 42, 0.28)';
        ctx.fillRect(0, y + 5, w, 2);
        // Diagonal braid hatch
        ctx.strokeStyle = 'rgba(130, 96, 52, 0.22)';
        ctx.lineWidth = 1.5;
        for (let x = 0; x < w; x += 12) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 6, y + 7);
          ctx.stroke();
        }
      }
    },
    1,
    3
  );
}

function getArcadeScreenTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_arcade_screen', 256, 256, (ctx, w, h) => {
    // Deep CRT pixel-art midnight screen
    ctx.fillStyle = '#0c1029';
    ctx.fillRect(0, 0, w, h);

    // Top HUD score bar
    ctx.fillStyle = '#ffe552';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('1UP 99800   HI 99990', 16, 26);

    // Pixelated glowing neon platforms
    const platforms: [number, number, number, string][] = [
      [22, 210, 212, '#2ef2ff'],
      [34, 152, 82, '#ff48b0'],
      [140, 134, 86, '#ff48b0'],
      [76, 86, 102, '#62ff8e'],
    ];
    for (const [px, py, pw, col] of platforms) {
      ctx.fillStyle = col;
      ctx.fillRect(px, py, pw, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(px, py, pw, 3);
    }

    // Cute pixel hero sprite + collectible cans + stars
    ctx.fillStyle = '#ff9838';
    ctx.fillRect(58, 126, 20, 24);
    ctx.fillStyle = '#ffe0b5';
    ctx.fillRect(60, 114, 16, 12);

    ctx.fillStyle = '#ff384c';
    ctx.fillRect(166, 112, 16, 20);
    ctx.fillStyle = '#fff066';
    ctx.fillRect(118, 62, 16, 16);

    // Retro pixel invader icon
    ctx.fillStyle = '#7dff66';
    ctx.fillRect(178, 56, 26, 14);
    ctx.fillRect(184, 48, 14, 8);
    ctx.fillStyle = '#0c1029';
    ctx.fillRect(184, 60, 4, 4);
    ctx.fillRect(194, 60, 4, 4);

    // Subtle CRT scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    for (let y = 0; y < h; y += 5) {
      ctx.fillRect(0, y, w, 2);
    }
  });
}

function getArcadeMarqueeTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_arcade_marquee', 256, 80, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#ff2e92');
    grad.addColorStop(0.5, '#ff8e2b');
    grad.addColorStop(1, '#26e8ff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#181330';
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 10);
    ctx.fill();

    ctx.fillStyle = '#fff59d';
    ctx.font = '900 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STOCK HERO', w * 0.5, h * 0.52);
  });
}

function getMonsteraLeafTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_monstera_leaf', 128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Heart-shaped lush emerald leaf with signature monstera splits
    ctx.fillStyle = '#257d42';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 10);
    ctx.bezierCurveTo(w * 0.94, 24, w * 0.96, 84, w * 0.5, 120);
    ctx.bezierCurveTo(w * 0.04, 84, w * 0.06, 24, w * 0.5, 10);
    ctx.closePath();
    ctx.fill();

    // Lighter emerald highlights & central midrib vein
    ctx.strokeStyle = '#62bd6d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 16);
    ctx.lineTo(w * 0.5, 114);
    ctx.stroke();

    // Signature monstera leaf fenestration slits
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    for (const [y1, y2] of [
      [40, 48],
      [64, 72],
      [88, 94],
    ]) {
      ctx.beginPath();
      ctx.moveTo(w * 0.12, y1);
      ctx.lineTo(w * 0.36, y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.88, y1);
      ctx.lineTo(w * 0.64, y2);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  });
}

function getMushroomSwirlTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_mushroom_swirl', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#fff5e2';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(235, 186, 120, 0.42)';
    ctx.lineWidth = 10;
    for (let x = -60; x < w + 60; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 22, h * 0.35, x - 18, h * 0.7, x + 16, h);
      ctx.stroke();
    }
  });
}

function getSwingCushionTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_swing_cushion_stripe', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#faf0dc';
    ctx.fillRect(0, 0, w, h);

    // Warm caramel-and-cream cottage outdoor canvas stripes
    const stripeW = 32;
    for (let x = 0; x < w; x += stripeW * 2) {
      ctx.fillStyle = '#d47c42';
      ctx.fillRect(x, 0, stripeW, h);
      ctx.fillStyle = '#b9602b';
      ctx.fillRect(x + 3, 0, 3, h);
      ctx.fillRect(x + stripeW - 6, 0, 3, h);
    }

    // Subtle woven linen grain
    for (let y = 0; y < h; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(255, 250, 240, 0.14)' : 'rgba(95, 52, 24, 0.08)';
      ctx.fillRect(0, y, w, 2);
    }
  });
}

function getUmbrellaStripeTexture(): THREE.CanvasTexture {
  return makeDecorTex('decor_umbrella_cream_stripe', 512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#fdf5e5';
    ctx.fillRect(0, 0, w, h);

    // 12 crisp alternating cream & warm café-caramel panels around radial UV
    const panels = 12;
    const pw = w / panels;
    for (let i = 0; i < panels; i++) {
      const px = i * pw;
      ctx.fillStyle = i % 2 === 0 ? '#fdf4e2' : '#d8824b';
      ctx.fillRect(px, 0, pw + 0.5, h);

      // Fine stitched piping seam between canopy gores
      ctx.fillStyle = 'rgba(130, 74, 38, 0.22)';
      ctx.fillRect(px, 0, 2, h);
    }

    // Warm golden-cream trim band along the lower umbrella hem
    ctx.fillStyle = '#f6e7c9';
    ctx.fillRect(0, h - 28, w, 28);
    ctx.fillStyle = '#c46c38';
    ctx.fillRect(0, h - 32, w, 5);
    ctx.fillStyle = '#e7be72';
    ctx.fillRect(0, h - 8, w, 8);
  });
}

// ==================== Main Model Factory ====================

/**
 * Builds high-craft stylized blind-box/toy 3D models for all 24 safe-house & hilltop estate decorations.
 * - Rugs: flat cozy rugs resting cleanly on y = 0 (height ~0.03)
 * - Wall: centered around (0, 0, 0) with back flush at z = 0 facing +Z
 * - Furniture & Accents: resting cleanly on y = 0 facing +Z
 */
export function createDecorationModel(id: DecorationId, isActive = true): THREE.Group {
  const g = new THREE.Group();
  let isRug = false;

  switch (id) {
    // ==================== RUGS (5) ====================
    case 'rug_persian': {
      isRug = true;
      const body = new THREE.Mesh(
        new RoundedBoxGeometry(2.44, 0.03, 1.82, 2, 0.013),
        new THREE.MeshStandardMaterial({
          map: getPersianRugTexture(),
          roughness: 0.86,
          metalness: 0.04,
        })
      );
      body.position.y = 0.015;
      g.add(body);

      // Gold-cream knotted tassels along both short ends
      const tasselMat = mat(0xebd29a, 0.88);
      for (const sx of [-1.255, 1.255]) {
        for (let i = 0; i < 11; i++) {
          const tz = -0.8 + (i / 10) * 1.6;
          const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.095, 6), tasselMat);
          tassel.rotation.z = Math.PI / 2;
          tassel.position.set(sx, 0.012, tz);
          g.add(tassel);
        }
      }
      break;
    }

    case 'rug_cream_grid': {
      isRug = true;
      const body = new THREE.Mesh(
        new RoundedBoxGeometry(2.38, 0.034, 1.76, 3, 0.015),
        new THREE.MeshStandardMaterial({
          map: getCreamGridRugTexture(),
          roughness: 0.92,
          metalness: 0.01,
        })
      );
      body.position.y = 0.017;
      g.add(body);
      break;
    }

    case 'rug_matcha': {
      isRug = true;
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.18, 0.034, 36),
        new THREE.MeshStandardMaterial({
          map: getMatchaRugTexture(),
          roughness: 0.92,
          metalness: 0.02,
        })
      );
      disc.position.y = 0.017;
      g.add(disc);

      // Soft plush mossy sculpted accents around the outer perimeter
      const puffColors = [0x6e9e54, 0x87b867, 0x568242, 0x99c976];
      const puffCoords: [number, number, number][] = [
        [-0.68, -0.52, 0.24],
        [0.72, -0.42, 0.21],
        [0.54, 0.62, 0.25],
        [-0.62, 0.56, 0.2],
      ];
      puffCoords.forEach(([px, pz, r], idx) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(puffColors[idx], 0.94));
        puff.scale.set(1.15, 0.14, 0.95);
        puff.position.set(px, 0.028, pz);
        g.add(puff);
      });
      break;
    }

    case 'rug_industrial': {
      isRug = true;
      const pad = new THREE.Mesh(
        new RoundedBoxGeometry(2.34, 0.032, 1.72, 2, 0.012),
        new THREE.MeshStandardMaterial({
          map: getIndustrialRugTexture(),
          roughness: 0.58,
          metalness: 0.14,
        })
      );
      pad.position.y = 0.016;
      g.add(pad);

      // Subtle steel corner rivets
      const boltMat = mat(0x9aa8b8, 0.3, 0.8);
      for (const bx of [-1.02, 1.02]) {
        for (const bz of [-0.72, 0.72]) {
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.014, 10), boltMat);
          bolt.position.set(bx, 0.035, bz);
          g.add(bolt);
        }
      }
      break;
    }

    case 'rug_starry': {
      isRug = true;
      const body = new THREE.Mesh(
        new RoundedBoxGeometry(2.46, 0.032, 1.84, 3, 0.014),
        new THREE.MeshStandardMaterial({
          map: getStarryRugTexture(),
          roughness: 0.78,
          metalness: 0.1,
        })
      );
      body.position.y = 0.016;
      g.add(body);

      // Subtle antique gold corner tassels
      const goldMat = mat(0xe8c468, 0.5, 0.35);
      for (const sx of [-1.22, 1.22]) {
        for (const sz of [-0.9, 0.9]) {
          const knot = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), goldMat);
          knot.scale.set(1.2, 0.5, 1.2);
          knot.position.set(sx, 0.02, sz);
          g.add(knot);
        }
      }
      break;
    }

    // ==================== WALL (5) ====================
    case 'wall_poster_retro': {
      const walnut = mat(0x5c3a23, 0.52, 0.08);
      const specs: { x: number; w: number; h: number; variant: 'beach' | 'hotpot' | 'cat' }[] = [
        { x: -0.62, w: 0.5, h: 0.74, variant: 'beach' },
        { x: 0, w: 0.58, h: 0.88, variant: 'hotpot' },
        { x: 0.62, w: 0.5, h: 0.74, variant: 'cat' },
      ];
      for (const s of specs) {
        const frame = new THREE.Mesh(new RoundedBoxGeometry(s.w, s.h, 0.06, 2, 0.015), walnut);
        frame.position.set(s.x, 0, 0.03);
        const print = new THREE.Mesh(
          new THREE.PlaneGeometry(s.w - 0.075, s.h - 0.075),
          new THREE.MeshStandardMaterial({
            map: getRetroPosterTexture(s.variant),
            roughness: 0.42,
            metalness: 0.02,
          })
        );
        print.position.set(s.x, 0, 0.064);
        g.add(frame, print);
      }

      // Miniature warm brass gallery light bar above center frame
      const brass = mat(0xd8aa4c, 0.26, 0.75);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 8), brass);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(0, 0.5, 0.05);
      const lampHood = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.042, 0.06, 2, 0.015), brass);
      lampHood.position.set(0, 0.51, 0.1);
      const lampStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.016, 0.03),
        mat(0xfff4d4, 0.2, 0, { emissive: 0xffce70, emissiveIntensity: 1.7 })
      );
      lampStrip.position.set(0, 0.486, 0.1);
      g.add(arm, lampHood, lampStrip);
      break;
    }

    case 'wall_pegboard': {
      // Tactical perforated metal pegboard back flush at z = 0
      const board = new THREE.Mesh(
        new RoundedBoxGeometry(1.74, 1.06, 0.05, 2, 0.015),
        new THREE.MeshStandardMaterial({
          map: getPegboardTexture(),
          roughness: 0.48,
          metalness: 0.42,
        })
      );
      board.position.set(0, 0, 0.025);
      g.add(board);

      // Stylized wrench on left
      const steel = mat(0xb8c7d6, 0.25, 0.82);
      const wrenchShaft = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.42, 0.03, 2, 0.01), steel);
      wrenchShaft.position.set(-0.58, 0.08, 0.075);
      const wrenchGrip = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.2, 0.042, 2, 0.015), mat(0xe6732c, 0.45));
      wrenchGrip.position.set(-0.58, -0.05, 0.08);
      const wrenchHead = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.024, 8, 12, Math.PI * 1.45), steel);
      wrenchHead.rotation.z = 0.8;
      wrenchHead.position.set(-0.58, 0.3, 0.075);
      g.add(wrenchShaft, wrenchGrip, wrenchHead);

      // Tactical flashlight with subtle glowing cyan lens
      const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.34, 12), mat(0x252c36, 0.38, 0.6));
      torchBody.position.set(-0.28, 0.14, 0.085);
      const torchHead = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.042, 0.08, 12), mat(0x3a4656, 0.32, 0.7));
      torchHead.position.set(-0.28, 0.33, 0.085);
      const torchLens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.044, 0.018, 12),
        mat(0xd8fcff, 0.15, 0, { emissive: 0x62ecff, emissiveIntensity: 1.9 })
      );
      torchLens.position.set(-0.28, 0.375, 0.085);
      g.add(torchBody, torchHead, torchLens);

      // Mini metal utility shelf with screwdrivers & yellow tape roll
      const shelf = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.036, 0.13, 2, 0.01), mat(0x526072, 0.4, 0.65));
      shelf.position.set(0.28, -0.22, 0.09);
      const tape = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.03, 10, 16), mat(0xf2c238, 0.35));
      tape.position.set(0.14, -0.12, 0.1);
      const boxTool = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.13, 0.09, 2, 0.02), mat(0xd93a32, 0.38));
      boxTool.position.set(0.42, -0.14, 0.1);
      g.add(shelf, tape, boxTool);

      // Colorful pinned reminder sticky notes
      const note1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.01), mat(0xffe46b, 0.65));
      note1.position.set(0.12, 0.24, 0.058);
      note1.rotation.z = -0.09;
      const note2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.01), mat(0x95f2b9, 0.65));
      note2.position.set(0.4, 0.18, 0.058);
      note2.rotation.z = 0.08;
      const pinMat = mat(0xe63b3b, 0.3);
      const pin1 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), pinMat);
      pin1.position.set(0.12, 0.32, 0.07);
      const pin2 = pin1.clone();
      pin2.position.set(0.4, 0.26, 0.07);
      g.add(note1, note2, pin1, pin2);

      // Brass key hook & tactical keys
      const keyMat = mat(0xe8bd52, 0.25, 0.78);
      for (const kx of [0.64, 0.72]) {
        const keyRing = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 6, 10), keyMat);
        keyRing.position.set(kx, 0.22, 0.078);
        const keyBlade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.008), keyMat);
        keyBlade.position.set(kx, 0.15, 0.078);
        g.add(keyRing, keyBlade);
      }
      break;
    }

    case 'wall_cola_sign': {
      // Chrome marquee bezel housing flush at z = 0
      const chrome = mat(0xdde8f2, 0.22, 0.85);
      const casing = new THREE.Mesh(new RoundedBoxGeometry(1.78, 0.96, 0.09, 3, 0.05), chrome);
      casing.position.set(0, 0, 0.045);

      const faceTex = getColaSignTexture();
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(1.64, 0.82),
        new THREE.MeshStandardMaterial({
          map: faceTex,
          emissiveMap: faceTex,
          emissive: 0xffd2cc,
          emissiveIntensity: 0.42,
          roughness: 0.24,
          metalness: 0.12,
        })
      );
      face.position.set(0, 0, 0.093);
      g.add(casing, face);

      // Ring of glowing warm diner marquee bulbs (Bloom!)
      const bulbGeo = new THREE.SphereGeometry(0.032, 10, 8);
      const bulbMat = mat(0xfff8dc, 0.14, 0, { emissive: 0xffcf66, emissiveIntensity: 2.7 });
      for (let i = 0; i < 7; i++) {
        const bx = -0.75 + (i / 6) * 1.5;
        for (const by of [-0.43, 0.43]) {
          const b = new THREE.Mesh(bulbGeo, bulbMat);
          b.position.set(bx, by, 0.102);
          g.add(b);
        }
      }
      for (const bx of [-0.84, 0.84]) {
        for (const by of [-0.18, 0.18]) {
          const b = new THREE.Mesh(bulbGeo, bulbMat);
          b.position.set(bx, by, 0.102);
          g.add(b);
        }
      }
      break;
    }

    case 'wall_fairy_canopy': {
      // Slim warm wood top mounting rod
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.84, 12), mat(0x7c5334, 0.55));
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, 0.52, 0.04);
      g.add(rod);

      // Soft translucent ivory sheer drape panels behind the copper strands
      const gauzeMat = new THREE.MeshStandardMaterial({
        color: 0xfff5e4,
        transparent: true,
        opacity: 0.22,
        roughness: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const drape = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 1.02), gauzeMat);
      drape.position.set(0, 0.0, 0.022);
      g.add(drape);

      // Cascading copper-wire fairy waterfall strands + twinkling bulbs
      const wireMat = mat(0xb87a4a, 0.4, 0.65);
      const fairyGroup = new THREE.Group();
      fairyGroup.name = 'decor_fairy_lights';
      fairyGroup.userData.noMerge = true;

      const bulbGeo = new THREE.SphereGeometry(0.026, 8, 8);
      const starGeo = new THREE.OctahedronGeometry(0.046, 0);
      const warmMat = mat(0xfff8df, 0.15, 0, { emissive: 0xffc660, emissiveIntensity: 3.1 });
      const peachMat = mat(0xfff0d8, 0.15, 0, { emissive: 0xffa85c, emissiveIntensity: 2.7 });

      const strands = 9;
      for (let i = 0; i < strands; i++) {
        const t = i / (strands - 1);
        const sx = -0.82 + t * 1.64;
        const strandLen = 0.72 + Math.sin(t * Math.PI) * 0.34 + (i % 2 === 0 ? 0.08 : -0.06);
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, strandLen, 5), wireMat);
        wire.position.set(sx, 0.52 - strandLen * 0.5, 0.055);
        g.add(wire);

        const bulbCount = 4 + (i % 2);
        for (let b = 0; b < bulbCount; b++) {
          const frac = (b + 0.65) / bulbCount;
          const by = 0.52 - frac * strandLen;
          const isTipStar = b === bulbCount - 1 && i % 2 === 0;
          const mesh = new THREE.Mesh(isTipStar ? starGeo : bulbGeo, b % 2 === 0 ? warmMat : peachMat);
          mesh.position.set(sx + Math.sin(frac * 4 + i) * 0.015, by, 0.068);
          mesh.userData.phase = i * 0.9 + b * 1.3;
          fairyGroup.add(mesh);
        }
      }
      g.add(fairyGroup);
      break;
    }

    case 'wall_neon_stocked': {
      // Smoky dark acrylic backing panel flush at z = 0
      const acrylic = new THREE.Mesh(
        new RoundedBoxGeometry(1.86, 0.98, 0.04, 2, 0.02),
        new THREE.MeshStandardMaterial({
          color: 0x101524,
          transparent: true,
          opacity: 0.84,
          roughness: 0.18,
          metalness: 0.12,
        })
      );
      acrylic.position.set(0, 0, 0.02);
      g.add(acrylic);

      // 4 Chrome corner standoffs
      const boltMat = mat(0xd2dfec, 0.2, 0.88);
      for (const bx of [-0.84, 0.84]) {
        for (const by of [-0.4, 0.4]) {
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.06, 10), boltMat);
          bolt.rotation.x = Math.PI / 2;
          bolt.position.set(bx, by, 0.032);
          g.add(bolt);
        }
      }

      const neonGroup = new THREE.Group();
      neonGroup.name = 'decor_neon_glow';
      neonGroup.userData.noMerge = true;

      // Crisp glowing "FULL STOCK" neon lettering face
      const neonTex = getNeonStockedTexture();
      const signFace = new THREE.Mesh(
        new THREE.PlaneGeometry(1.68, 0.82),
        new THREE.MeshStandardMaterial({
          map: neonTex,
          emissiveMap: neonTex,
          emissive: 0xffffff,
          emissiveIntensity: 2.3,
          roughness: 0.15,
        })
      );
      signFace.position.set(0, 0, 0.045);
      neonGroup.add(signFace);

      // 3D Glass neon border tubes (Hot Pink top/left + Electric Cyan bottom/right)
      const pinkTubeMat = mat(0xffdff5, 0.12, 0, { emissive: 0xff3cb8, emissiveIntensity: 3.1 });
      const cyanTubeMat = mat(0xdffeff, 0.12, 0, { emissive: 0x26ecff, emissiveIntensity: 3.1 });

      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.72, 10), pinkTubeMat);
      topBar.rotation.z = Math.PI / 2;
      topBar.position.set(0, 0.44, 0.072);

      const leftBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.84, 10), pinkTubeMat);
      leftBar.position.set(-0.88, 0, 0.072);

      const botBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.72, 10), cyanTubeMat);
      botBar.rotation.z = Math.PI / 2;
      botBar.position.set(0, -0.44, 0.072);

      const rightBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.84, 10), cyanTubeMat);
      rightBar.position.set(0.88, 0, 0.072);

      // Mini neon star accent beads flanking FULL
      const sparkL = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), cyanTubeMat);
      sparkL.position.set(-0.66, 0.18, 0.076);
      const sparkR = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), pinkTubeMat);
      sparkR.position.set(0.66, 0.18, 0.076);

      neonGroup.add(topBar, leftBar, botBar, rightBar, sparkL, sparkR);
      g.add(neonGroup);
      break;
    }

    // ==================== FURNITURE (6) ====================
    case 'furn_cozy_sofa': {
      const woodMat = mat(0x7c5130, 0.55);
      const cordMat = new THREE.MeshStandardMaterial({
        map: getCorduroyTexture(),
        roughness: 0.84,
        metalness: 0.02,
      });

      // 4 Splayed solid oak feet
      for (const fx of [-0.62, 0.62]) {
        for (const fz of [-0.3, 0.3]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.028, 0.14, 10), woodMat);
          leg.position.set(fx, 0.07, fz);
          g.add(leg);
        }
      }

      // Base upholstered frame
      const base = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.22, 0.86, 4, 0.08), cordMat);
      base.position.set(0, 0.22, 0);

      // Two plump cloud seat cushions
      for (const cx of [-0.34, 0.34]) {
        const seat = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.22, 0.72, 4, 0.09), cordMat);
        seat.position.set(cx, 0.4, 0.05);
        g.add(seat);
      }

      // Pillowy twin backrest cushions
      const backFrame = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.58, 0.24, 4, 0.09), cordMat);
      backFrame.position.set(0, 0.6, -0.32);
      for (const cx of [-0.33, 0.33]) {
        const backPill = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.46, 0.24, 4, 0.1), cordMat);
        backPill.position.set(cx, 0.68, -0.22);
        backPill.rotation.x = -0.1;
        g.add(backPill);
      }

      // Chunky cloud armrests
      for (const ax of [-0.71, 0.71]) {
        const arm = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.44, 0.84, 4, 0.1), cordMat);
        arm.position.set(ax, 0.48, 0.01);
        g.add(arm);
      }

      // Contrasting sage-mint & buttercream throw pillows
      const pillowMint = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.3, 0.14, 4, 0.06), mat(0x7cb89a, 0.86));
      pillowMint.position.set(-0.46, 0.64, -0.02);
      pillowMint.rotation.set(-0.22, 0.36, 0.14);

      const pillowCream = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 14), mat(0xf7ead0, 0.88));
      pillowCream.scale.set(1.12, 1.0, 0.52);
      pillowCream.position.set(0.42, 0.62, 0.02);
      pillowCream.rotation.set(-0.18, -0.32, -0.1);

      // Draped cozy tartan plaid throw blanket over right arm
      const plaidMat = new THREE.MeshStandardMaterial({
        map: getPlaidBlanketTexture(),
        roughness: 0.9,
      });
      const blanketTop = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.08, 0.56, 3, 0.03), plaidMat);
      blanketTop.position.set(0.7, 0.71, 0.04);
      const blanketSide = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.44, 0.52, 3, 0.025), plaidMat);
      blanketSide.position.set(0.84, 0.48, 0.04);
      blanketSide.rotation.z = 0.08;

      g.add(base, backFrame, pillowMint, pillowCream, blanketTop, blanketSide);
      break;
    }

    case 'furn_cat_tree': {
      const birch = mat(0xe3c396, 0.58);
      const plush = mat(0xfaf2e3, 0.92);
      const sisalMat = new THREE.MeshStandardMaterial({
        map: getSisalRopeTexture(),
        roughness: 0.92,
      });

      // Heavy plush base platform
      const base = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.09, 0.9, 3, 0.03), birch);
      base.position.set(0, 0.045, 0);
      const basePad = new THREE.Mesh(new RoundedBoxGeometry(0.98, 0.035, 0.82, 2, 0.015), plush);
      basePad.position.set(0, 0.095, 0);
      g.add(base, basePad);

      // 3 Sisal scratching posts
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.52, 16), sisalMat);
      postL.position.set(-0.32, 0.34, 0.14);

      const postMain = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 1.38, 16), sisalMat);
      postMain.position.set(-0.08, 0.78, -0.14);

      const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.94, 16), sisalMat);
      postR.position.set(0.32, 0.55, 0.1);
      g.add(postL, postMain, postR);

      // Mid-level cozy enclosed cat house cubby on left
      const cubby = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.44, 0.48, 3, 0.05), birch);
      cubby.position.set(-0.32, 0.78, 0.14);
      const doorway = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 16), mat(0x2e221b, 0.9));
      doorway.rotation.x = Math.PI / 2;
      doorway.position.set(-0.32, 0.74, 0.37);
      // Cute cat-ear silhouette notches above doorway
      for (const ex of [-0.1, 0.1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.1, 4), mat(0x2e221b, 0.9));
        ear.position.set(-0.32 + ex, 0.86, 0.38);
        g.add(ear);
      }
      const cubbyRoofPad = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.045, 0.44, 2, 0.02), plush);
      cubbyRoofPad.position.set(-0.32, 1.02, 0.14);
      g.add(cubby, doorway, cubbyRoofPad);

      // Cozy acrylic space capsule bowl on right mid-high tier
      const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.038, 10, 22), birch);
      capRing.rotation.x = Math.PI / 2;
      capRing.position.set(0.32, 1.03, 0.1);
      const capDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({
          color: 0xe6f7ff,
          transparent: true,
          opacity: 0.48,
          roughness: 0.08,
          metalness: 0.05,
        })
      );
      capDome.position.set(0.32, 1.03, 0.1);
      const capCushion = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.05, 16), mat(0xf5b378, 0.9));
      capCushion.position.set(0.32, 0.87, 0.1);
      g.add(capRing, capDome, capCushion);

      // Top plush lookout perch (y ~ 1.48)
      const topDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.07, 24), birch);
      topDeck.position.set(-0.08, 1.47, -0.14);
      const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 12, 24), plush);
      topRim.rotation.x = Math.PI / 2;
      topRim.position.set(-0.08, 1.54, -0.14);
      const topPillow = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 20), mat(0xf6c98e, 0.9));
      topPillow.position.set(-0.08, 1.52, -0.14);
      g.add(topDeck, topRim, topPillow);

      // Dangling spring pom-pom toy (animated!)
      const pomPivot = new THREE.Group();
      pomPivot.name = 'decor_cat_pompom';
      pomPivot.userData.noMerge = true;
      pomPivot.position.set(0.14, 1.44, 0.04);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.28, 6), mat(0xd8c4a6, 0.8));
      cord.position.y = -0.14;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), mat(0xf29242, 0.9));
      pom.position.y = -0.29;
      pomPivot.add(cord, pom);
      g.add(pomPivot);
      break;
    }

    case 'furn_vinyl_player': {
      const walnut = mat(0x633b22, 0.46, 0.06);
      const walnutDark = mat(0x472916, 0.54, 0.06);
      const brass = mat(0xe3b856, 0.25, 0.78);

      // 4 Mid-century splayed walnut legs with brass feet
      const legCoords: [number, number][] = [
        [-0.5, -0.22],
        [0.5, -0.22],
        [-0.5, 0.22],
        [0.5, 0.22],
      ];
      for (const [lx, lz] of legCoords) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.02, 0.26, 10), walnut);
        leg.position.set(lx, 0.13, lz);
        leg.rotation.z = lx < 0 ? -0.12 : 0.12;
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.055, 10), brass);
        tip.position.set(lx * 1.03, 0.028, lz);
        g.add(leg, tip);
      }

      // Open mid-century console cabinet (truly hollow left LP cubby + right speaker bay!)
      const cabBottom = new THREE.Mesh(new RoundedBoxGeometry(1.22, 0.065, 0.56, 2, 0.02), walnut);
      cabBottom.position.set(0, 0.27, 0);
      const cabTop = new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.065, 0.58, 2, 0.02), walnut);
      cabTop.position.set(0, 0.77, 0);
      const cabBack = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.5, 0.05, 2, 0.015), walnutDark);
      cabBack.position.set(0, 0.52, -0.255);
      const cabLeft = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.5, 0.56, 2, 0.015), walnut);
      cabLeft.position.set(-0.58, 0.52, 0);
      const cabDivider = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.5, 0.54, 2, 0.015), walnut);
      cabDivider.position.set(0.18, 0.52, 0);
      const speakerBox = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.5, 0.56, 2, 0.02), walnut);
      speakerBox.position.set(0.4, 0.52, 0);
      g.add(cabBottom, cabTop, cabBack, cabLeft, cabDivider, speakerBox);

      // Vintage speaker grille on right bay
      const speakerGrille = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.4, 0.035, 2, 0.015), mat(0xc8b28e, 0.85));
      speakerGrille.position.set(0.4, 0.52, 0.285);
      const speakerTrim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 18), brass);
      speakerTrim.position.set(0.4, 0.52, 0.308);
      g.add(speakerGrille, speakerTrim);

      // Curated colorful standing LP vinyl record sleeves inside the open left cubby!
      const sleeveColors = [0xd94336, 0xf2be42, 0x3a8fb5, 0x62b073, 0xeb7f42, 0x8f56b8, 0xf2e3c6, 0x2d4e78, 0xd96682];
      for (let i = 0; i < sleeveColors.length; i++) {
        const sleeve = new THREE.Mesh(
          new RoundedBoxGeometry(0.044, 0.38, 0.4, 1, 0.006),
          mat(sleeveColors[i], 0.48)
        );
        sleeve.position.set(-0.49 + i * 0.072, 0.495, 0.04 + (i % 2) * 0.025);
        sleeve.rotation.z = i === sleeveColors.length - 1 ? -0.14 : 0;
        g.add(sleeve);
      }

      // Turntable plinth on top deck
      const deck = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.09, 0.48, 3, 0.025), mat(0x282d35, 0.34, 0.35));
      deck.position.set(-0.12, 0.84, 0);
      const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.22, 0.025, 24), mat(0xcad5e0, 0.24, 0.8));
      platter.position.set(-0.18, 0.895, 0);

      // Spinning vinyl record disc (named for DecorationRenderer!)
      const discGroup = new THREE.Group();
      discGroup.name = 'decor_vinyl_disc';
      discGroup.userData.noMerge = true;
      discGroup.position.set(-0.18, 0.914, 0);
      const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 26), mat(0x14171c, 0.16, 0.32));
      const label = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.015, 18), mat(0xf2763b, 0.36));
      const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.032, 10), brass);
      spindle.position.y = 0.01;
      // Visible ivory sheen mark on vinyl so spinning is immediately obvious
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.014, 0.014), mat(0xffe7aa, 0.3));
      mark.position.set(0.11, 0.003, 0);
      discGroup.add(vinyl, label, spindle, mark);

      // Chrome tonearm + cartridge
      const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.045, 12), brass);
      armBase.position.set(0.15, 0.905, -0.12);
      const toneArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 8), mat(0xe3ebf2, 0.2, 0.88));
      toneArm.rotation.x = Math.PI / 2;
      toneArm.rotation.z = isActive ? 0.42 : 0.08;
      toneArm.position.set(isActive ? 0.09 : 0.14, 0.935, 0.01);

      // Propped translucent acrylic dust lid
      const lid = new THREE.Mesh(
        new RoundedBoxGeometry(0.75, 0.025, 0.46, 2, 0.01),
        new THREE.MeshStandardMaterial({
          color: 0xdff2ff,
          transparent: true,
          opacity: 0.26,
          roughness: 0.08,
        })
      );
      lid.position.set(-0.12, 1.07, -0.34);
      lid.rotation.x = -1.02;

      // Brass control knobs + glowing power LED
      for (const kz of [-0.08, 0.06]) {
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.036, 12), brass);
        knob.position.set(0.42, 0.82, kz);
        g.add(knob);
      }
      const led = new THREE.Mesh(
        new THREE.SphereGeometry(0.018, 8, 8),
        isActive
          ? mat(0xffeec2, 0.15, 0, { emissive: 0xffa638, emissiveIntensity: 2.6 })
          : mat(0x4a3d33, 0.5)
      );
      led.position.set(0.42, 0.82, 0.17);

      g.add(deck, platter, discGroup, armBase, toneArm, lid, led);
      break;
    }

    case 'furn_telescope': {
      const walnut = mat(0x6e4326, 0.5, 0.08);
      const brass = mat(0xe2b349, 0.22, 0.82);
      const brassDark = mat(0x9e7526, 0.34, 0.76);

      // 3 Splayed walnut tripod legs meeting at y = 0 with brass feet
      const hubY = 1.04;
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2 + Math.PI / 6;
        const footX = Math.cos(ang) * 0.42;
        const footZ = Math.sin(ang) * 0.42;

        const legVec = new THREE.Vector3(-footX, hubY, -footZ);
        const len = legVec.length();
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.034, len, 10), walnut);
        leg.position.set(footX * 0.5, hubY * 0.5, footZ * 0.5);
        leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), legVec.clone().normalize());

        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), brassDark);
        foot.position.set(footX, 0.03, footZ);
        g.add(leg, foot);
      }

      // Mid-tripod brass spreader shelf
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.022, 3), brassDark);
      tray.position.set(0, 0.48, 0);
      tray.rotation.y = Math.PI / 6;
      g.add(tray);

      // Equatorial brass pivot head + counterweight
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.14, 14), brassDark);
      hub.position.set(0, hubY, 0);
      const yoke = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), brass);
      yoke.position.set(0, hubY + 0.11, 0);
      const cwRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8), brassDark);
      cwRod.position.set(0.11, hubY + 0.04, 0);
      cwRod.rotation.z = -0.8;
      const cwWeight = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 12), brass);
      cwWeight.position.set(0.18, hubY - 0.02, 0);
      cwWeight.rotation.z = -0.8;
      g.add(hub, yoke, cwRod, cwWeight);

      // Main gleaming brass optical barrel angled heroically skyward (+Z, +Y)
      const scopeGroup = new THREE.Group();
      scopeGroup.position.set(0, hubY + 0.18, 0);
      scopeGroup.rotation.x = -0.52;

      const mainTube = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.065, 0.96, 20), brass);
      mainTube.rotation.x = Math.PI / 2;
      mainTube.position.z = 0.08;

      const dewShield = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.092, 0.24, 20), brass);
      dewShield.rotation.x = Math.PI / 2;
      dewShield.position.z = 0.62;

      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.088, 0.02, 20),
        mat(0x54b2ff, 0.08, 0.25, { emissive: 0x1a5c9e, emissiveIntensity: 0.65 })
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.z = 0.72;

      // Brass trim bands
      for (const bz of [-0.14, 0.22, 0.5]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.014, 8, 20), brassDark);
        ring.position.z = bz;
        scopeGroup.add(ring);
      }

      // Eyepiece + diagonal prism at back
      const focusTube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.16, 12), brassDark);
      focusTube.rotation.x = Math.PI / 2;
      focusTube.position.z = -0.44;
      const eyepiece = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.11, 12), mat(0x232931, 0.35, 0.5));
      eyepiece.position.set(0, 0.055, -0.5);

      // Parallel mini finder scope on brass brackets
      const finder = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.38, 12), brass);
      finder.rotation.x = Math.PI / 2;
      finder.position.set(0, 0.14, 0.1);
      for (const fz of [-0.02, 0.2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 8), brassDark);
        post.position.set(0, 0.1, fz);
        scopeGroup.add(post);
      }

      scopeGroup.add(mainTube, dewShield, lens, focusTube, eyepiece, finder);
      g.add(scopeGroup);
      break;
    }

    case 'furn_fireplace': {
      const iron = mat(0x2b313b, 0.48, 0.55);
      const stone = mat(0x5a5552, 0.82, 0.06);
      const brick = mat(0x9c4836, 0.84, 0.04);
      const walnut = mat(0x6b4125, 0.48, 0.08);

      // Raised stone hearth slab
      const hearth = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.12, 0.78, 2, 0.025), stone);
      hearth.position.set(0, 0.06, 0.02);

      // Recessed brick & cast-iron surround
      const backBody = new THREE.Mesh(new RoundedBoxGeometry(1.22, 1.08, 0.24, 2, 0.03), iron);
      backBody.position.set(0, 0.64, -0.2);

      for (const px of [-0.46, 0.46]) {
        const pillar = new THREE.Mesh(new RoundedBoxGeometry(0.32, 1.06, 0.54, 2, 0.03), brick);
        pillar.position.set(px, 0.64, 0.02);
        const ironTrim = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.92, 0.46, 2, 0.015), iron);
        ironTrim.position.set(px * 0.66, 0.58, 0.06);
        g.add(pillar, ironTrim);
      }
      const lintel = new THREE.Mesh(new RoundedBoxGeometry(1.26, 0.2, 0.58, 2, 0.03), brick);
      lintel.position.set(0, 1.06, 0.02);

      // Chunky walnut wood mantel shelf
      const mantel = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.11, 0.68, 3, 0.03), walnut);
      mantel.position.set(0, 1.2, 0.04);

      // Cast-iron chimney flue rising cleanly at back
      const flue = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.34, 16), iron);
      flue.position.set(0, 1.4, -0.14);

      // Cute miniature mantel decor (brass candlestick + potted mini succulent)
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.14, 10), mat(0xfff1d2, 0.5));
      candle.position.set(-0.46, 1.32, 0.12);
      const candleHolder = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 12), mat(0xdfa844, 0.28, 0.72));
      candleHolder.position.set(-0.46, 1.265, 0.12);
      const miniPot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.1, 12), mat(0xc76942, 0.72));
      miniPot.position.set(0.45, 1.3, 0.12);
      const miniPlant = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat(0x52a85a, 0.6));
      miniPlant.position.set(0.45, 1.39, 0.12);
      g.add(candle, candleHolder, miniPot, miniPlant);

      // Dark firebox interior + glowing ember bed + split logs
      const fireboxBack = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.76, 0.06),
        isActive
          ? mat(0x3a1c14, 0.85, 0, { emissive: 0x6b2208, emissiveIntensity: 0.7 })
          : mat(0x211d1d, 0.92)
      );
      fireboxBack.position.set(0, 0.52, -0.07);

      const emberBed = new THREE.Mesh(
        new RoundedBoxGeometry(0.54, 0.08, 0.34, 2, 0.02),
        isActive
          ? mat(0xff6b26, 0.6, 0, { emissive: 0xff4c12, emissiveIntensity: 2.2 })
          : mat(0x2e2827, 0.95)
      );
      emberBed.position.set(0, 0.16, 0.08);

      const logMat = mat(0x593720, 0.88);
      for (const [lx, ly, lz, rz, ry] of [
        [-0.08, 0.24, 0.1, 0.22, 0.25],
        [0.09, 0.25, 0.08, -0.26, -0.3],
        [0, 0.21, 0.16, 0.04, 0.06],
      ]) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.42, 10), logMat);
        log.rotation.set(0, ry, Math.PI / 2 + rz);
        log.position.set(lx, ly, lz);
        g.add(log);
      }

      // Wrought-iron low fender bars across hearth front
      for (let i = -2; i <= 2; i++) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 6), iron);
        bar.position.set(i * 0.13, 0.23, 0.3);
        g.add(bar);
      }
      const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.58, 8), iron);
      topRail.rotation.z = Math.PI / 2;
      topRail.position.set(0, 0.33, 0.3);
      g.add(topRail);

      // Animated sculpted flame group named 'decor_flame' (hidden when !isActive)
      const flameGroup = new THREE.Group();
      flameGroup.name = 'decor_flame';
      flameGroup.userData.noMerge = true;
      flameGroup.position.set(0, 0.28, 0.1);
      flameGroup.visible = isActive;

      const outerFlameMat = mat(0xff6b24, 0.2, 0, {
        emissive: 0xff4f14,
        emissiveIntensity: 2.7,
        transparent: true,
        opacity: 0.92,
      });
      const innerFlameMat = mat(0xffe570, 0.15, 0, {
        emissive: 0xffc633,
        emissiveIntensity: 3.3,
      });

      const flameSpecs: [number, number, number, number, THREE.Material][] = [
        [0, 0.18, 0, 0.13, outerFlameMat],
        [-0.14, 0.14, 0.02, 0.095, outerFlameMat],
        [0.14, 0.15, -0.01, 0.1, outerFlameMat],
        [0, 0.13, 0.03, 0.08, innerFlameMat],
        [-0.08, 0.1, 0.04, 0.06, innerFlameMat],
        [0.08, 0.11, 0.03, 0.06, innerFlameMat],
      ];
      for (const [fx, fy, fz, rad, fmat] of flameSpecs) {
        const tongue = new THREE.Mesh(new THREE.ConeGeometry(rad, rad * 2.7, 10), fmat);
        tongue.position.set(fx, fy, fz);
        tongue.castShadow = false;
        flameGroup.add(tongue);
      }
      g.add(hearth, backBody, lintel, mantel, flue, fireboxBack, emberBed, flameGroup);
      // Warm glow is driven by emissive flames + bloom and SafeHouse's shared room PointLight (zero extra PointLight / zero shader recompile!)
      break;
    }

    case 'furn_arcade': {
      const cabBody = mat(0x21294a, 0.38, 0.2);
      const cabTrim = mat(0x36ebff, 0.25, 0.15, { emissive: 0x16b8d9, emissiveIntensity: 0.85 });
      const darkPanel = mat(0x141928, 0.45, 0.28);

      // Lower upright pedestal body
      const lower = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.84, 0.8, 3, 0.035), cabBody);
      lower.position.set(0, 0.42, -0.02);

      // Upper monitor & marquee tower
      const upper = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.9, 0.66, 3, 0.035), cabBody);
      upper.position.set(0, 1.24, -0.09);

      // Overhanging marquee top canopy
      const canopy = new THREE.Mesh(new RoundedBoxGeometry(1.02, 0.26, 0.78, 3, 0.03), cabBody);
      canopy.position.set(0, 1.59, -0.01);

      // Bright cyan T-molding side accent stripes
      for (const sx of [-0.505, 0.505]) {
        const strip = new THREE.Mesh(new RoundedBoxGeometry(0.024, 1.66, 0.04, 1, 0.008), cabTrim);
        strip.position.set(sx, 0.84, 0.34);
        g.add(strip);
      }

      // Glowing top marquee lightbox ("STOCK HERO")
      const marqueeTex = getArcadeMarqueeTexture();
      const marquee = new THREE.Mesh(
        new RoundedBoxGeometry(0.88, 0.2, 0.04, 2, 0.012),
        new THREE.MeshStandardMaterial({
          map: marqueeTex,
          emissiveMap: marqueeTex,
          emissive: 0xffffff,
          emissiveIntensity: 1.85,
          roughness: 0.2,
        })
      );
      marquee.position.set(0, 1.58, 0.38);

      // Recessed CRT bezel + glowing animated screen named 'decor_arcade_screen'
      const bezel = new THREE.Mesh(new RoundedBoxGeometry(0.88, 0.58, 0.08, 2, 0.02), darkPanel);
      bezel.position.set(0, 1.18, 0.22);
      bezel.rotation.x = -0.18;

      const screenTex = getArcadeScreenTexture();
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.48),
        new THREE.MeshStandardMaterial({
          map: screenTex,
          emissiveMap: screenTex,
          emissive: 0xffffff,
          emissiveIntensity: isActive ? 1.6 : 0.85,
          roughness: 0.14,
        })
      );
      screen.name = 'decor_arcade_screen';
      screen.userData.noMerge = true;
      screen.position.set(0, 1.18, 0.268);
      screen.rotation.x = -0.18;

      // Sloped 2-player control deck + joysticks + micro-switch buttons
      const deck = new THREE.Mesh(new RoundedBoxGeometry(1.02, 0.14, 0.36, 3, 0.025), darkPanel);
      deck.position.set(0, 0.84, 0.32);
      deck.rotation.x = 0.16;

      // 2 Joysticks (crimson + cyan ball tops)
      const stickColors = [0xff3b52, 0x38ecff];
      [-0.31, 0.11].forEach((jx, idx) => {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 8), mat(0xdce6f0, 0.2, 0.85));
        shaft.position.set(jx, 0.94, 0.34);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), mat(stickColors[idx], 0.18, 0.1));
        ball.position.set(jx, 0.99, 0.34);
        g.add(shaft, ball);
      });

      // 6 Colorful arcade buttons
      const btnColors = [0xffe042, 0x52ff88, 0xff52b8, 0xffe042, 0x52ff88, 0xff52b8];
      const btnX = [-0.18, -0.12, -0.06, 0.24, 0.3, 0.36];
      btnX.forEach((bx, idx) => {
        const btn = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.024, 0.022, 10),
          mat(btnColors[idx], 0.22, 0.05, { emissive: btnColors[idx], emissiveIntensity: 0.45 })
        );
        btn.position.set(bx, 0.91 + (idx % 2) * 0.008, 0.32 + (idx % 2) * 0.05);
        g.add(btn);
      });

      // Front metal coin door with twin glowing red coin return slots
      const coinDoor = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.42, 0.04, 2, 0.015), darkPanel);
      coinDoor.position.set(0, 0.38, 0.39);
      const coinSlotMat = mat(0xff8078, 0.2, 0, { emissive: 0xff3b26, emissiveIntensity: 2.3 });
      for (const cx of [-0.09, 0.09]) {
        const slot = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.1, 0.02, 1, 0.005), coinSlotMat);
        slot.position.set(cx, 0.44, 0.412);
        g.add(slot);
      }

      g.add(lower, upper, canopy, marquee, bezel, screen, deck, coinDoor);
      break;
    }

    case 'furn_yard_swing': {
      // Footprint ~1.5 x 1.0 x 1.72m — warm cedar A-frame timber swing with swinging seat (ZERO PointLights!)
      const cedar = lambertMat(0xb67847);
      const cedarDark = lambertMat(0x84522e);
      const cedarLight = lambertMat(0xcf9361);
      const bronze = lambertMat(0x4b423a);
      const hemp = lambertMat(0xd9bd8c);
      const stripeCushionMat = lambertMat(0xffffff, { map: getSwingCushionTexture() });
      const pillowSage = lambertMat(0x7cb48a);
      const pillowCream = lambertMat(0xfaf0dc);
      const vineStem = lambertMat(0x3f8446);
      const leafBright = lambertMat(0x5eb85d);
      const leafDeep = lambertMat(0x3b8a47);
      const blossomPink = lambertMat(0xffa6c2);
      const blossomGold = lambertMat(0xffe178);
      const blossomCream = lambertMat(0xfff7e6);

      // Helper to orient a timber post from p0 to p1
      const addTimberBeam = (
        parent: THREE.Object3D,
        p0: THREE.Vector3,
        p1: THREE.Vector3,
        radiusTop: number,
        radiusBot: number,
        material: THREE.Material,
        radialSegs = 8
      ) => {
        const dir = new THREE.Vector3().subVectors(p1, p0);
        const len = dir.length();
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBot, len, radialSegs), material);
        mesh.position.addVectors(p0, p1).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        parent.add(mesh);
        return mesh;
      };

      // 1. Sturdy left & right cedar A-frame trusses
      for (const sx of [-0.66, 0.66]) {
        const apex = new THREE.Vector3(sx, 1.6, 0);
        const frontFoot = new THREE.Vector3(sx, 0.03, 0.45);
        const backFoot = new THREE.Vector3(sx, 0.03, -0.45);

        addTimberBeam(g, frontFoot, apex, 0.038, 0.044, cedar);
        addTimberBeam(g, backFoot, apex, 0.038, 0.044, cedar);

        // Ground timber foot pads
        for (const fz of [-0.45, 0.45]) {
          const pad = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.046, 0.14, 1, 0.015), cedarDark);
          pad.position.set(sx, 0.023, fz);
          g.add(pad);
        }

        // Low side runner & mid A-brace crossbars
        const lowRunner = new THREE.Mesh(new RoundedBoxGeometry(0.068, 0.055, 0.88, 1, 0.014), cedarDark);
        lowRunner.position.set(sx, 0.08, 0);
        const midBrace = new THREE.Mesh(new RoundedBoxGeometry(0.065, 0.06, 0.56, 1, 0.014), cedar);
        midBrace.position.set(sx, 0.66, 0);
        g.add(lowRunner, midBrace);

        // Diagonal corner knee-brace up to top crossbeam
        const innerX = sx > 0 ? sx - 0.18 : sx + 0.18;
        addTimberBeam(
          g,
          new THREE.Vector3(sx, 1.36, 0),
          new THREE.Vector3(innerX, 1.58, 0),
          0.026,
          0.026,
          cedarDark
        );

        // Bronze corner A-frame apex bracket collar
        const apexCap = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.12, 0.13, 1, 0.018), bronze);
        apexCap.position.set(sx, 1.59, 0);
        g.add(apexCap);
      }

      // 2. Top cedar crossbeam & subtle decorative pergola cap ridge (height ~1.72m)
      const topBeam = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.095, 0.105, 2, 0.022), cedar);
      topBeam.position.set(0, 1.59, 0);
      const ridgeCap = new THREE.Mesh(new RoundedBoxGeometry(1.58, 0.042, 0.16, 2, 0.016), cedarDark);
      ridgeCap.position.set(0, 1.66, 0);
      const ridgeCrest = new THREE.Mesh(new RoundedBoxGeometry(1.54, 0.032, 0.085, 1, 0.012), cedarLight);
      ridgeCrest.position.set(0, 1.695, 0);
      g.add(topBeam, ridgeCap, ridgeCrest);

      // Dual bronze suspension eyebolts under top crossbeam (y = 1.55)
      for (const rx of [-0.41, 0.41]) {
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.03, 10), bronze);
        collar.position.set(rx, 1.545, 0);
        const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 6, 12), bronze);
        eyeRing.position.set(rx, 1.52, 0);
        g.add(collar, eyeRing);
      }

      // 3. Climbing flower vine touches (small accents/foliage: noShadowCast = true!)
      const vineCurveL = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.67, 0.18, 0.41),
        new THREE.Vector3(-0.71, 0.65, 0.25),
        new THREE.Vector3(-0.64, 1.15, 0.15),
        new THREE.Vector3(-0.67, 1.58, 0.06),
        new THREE.Vector3(-0.35, 1.67, 0.06),
      ]);
      const vineTube = new THREE.Mesh(new THREE.TubeGeometry(vineCurveL, 18, 0.014, 6, false), vineStem);
      vineTube.userData.noShadowCast = true;
      g.add(vineTube);

      const foliageClusters: [number, number, number, number, boolean][] = [
        [-0.7, 0.46, 0.32, 0.068, false],
        [-0.64, 0.88, 0.21, 0.075, true],
        [-0.69, 1.24, 0.13, 0.072, false],
        [-0.67, 1.62, 0.08, 0.085, true],
        [-0.5, 1.68, 0.07, 0.075, false],
        [-0.32, 1.66, 0.08, 0.065, true],
        [0.64, 1.63, 0.07, 0.078, true],
        [0.48, 1.68, 0.07, 0.065, false],
        [0.68, 1.32, -0.09, 0.064, false],
      ];
      for (const [fx, fy, fz, r, bright] of foliageClusters) {
        const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), bright ? leafBright : leafDeep);
        tuft.position.set(fx, fy, fz);
        tuft.userData.noShadowCast = true;
        g.add(tuft);
      }

      const swingBlossoms: [number, number, number, THREE.Material][] = [
        [-0.73, 0.52, 0.34, blossomPink],
        [-0.61, 0.94, 0.24, blossomGold],
        [-0.71, 1.31, 0.16, blossomCream],
        [-0.64, 1.67, 0.11, blossomPink],
        [-0.44, 1.71, 0.09, blossomGold],
        [-0.28, 1.69, 0.1, blossomPink],
        [0.62, 1.69, 0.1, blossomPink],
        [0.46, 1.71, 0.09, blossomCream],
        [0.71, 1.36, -0.06, blossomGold],
      ];
      for (const [bx, by, bz, bMat] of swingBlossoms) {
        const flower = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), bMat);
        flower.scale.set(1.1, 0.72, 1.1);
        flower.position.set(bx, by, bz);
        flower.userData.noShadowCast = true;
        g.add(flower);
      }

      // 4. Named suspended pendulum group: decor_swing_seat (pivoted at top beam y = 1.55!)
      const swingSeat = new THREE.Group();
      swingSeat.name = 'decor_swing_seat';
      swingSeat.position.set(0, 1.55, 0);

      // Dual hemp suspension ropes + V-harness + knots
      for (const rx of [-0.41, 0.41]) {
        const upperRope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 8), hemp);
        upperRope.position.set(rx, -0.31, 0);
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), hemp);
        knot.scale.set(1.0, 1.3, 1.0);
        knot.position.set(rx, -0.61, 0);
        swingSeat.add(upperRope, knot);

        addTimberBeam(
          swingSeat,
          new THREE.Vector3(rx, -0.61, 0),
          new THREE.Vector3(rx, -1.01, 0.19),
          0.011,
          0.011,
          hemp,
          7
        );
        addTimberBeam(
          swingSeat,
          new THREE.Vector3(rx, -0.61, 0),
          new THREE.Vector3(rx, -1.01, -0.18),
          0.011,
          0.011,
          hemp,
          7
        );
      }

      // Slatted wooden bench seat frame (local y = -1.02 -> world y = 0.53)
      for (const sx of [-0.41, 0.41]) {
        const sideRail = new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.055, 0.46, 1, 0.012), cedarDark);
        sideRail.position.set(sx, -1.02, 0.01);
        const armPostF = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.2, 7), cedarDark);
        armPostF.position.set(sx, -0.92, 0.19);
        const armRest = new THREE.Mesh(new RoundedBoxGeometry(0.052, 0.036, 0.44, 1, 0.012), cedar);
        armRest.position.set(sx, -0.82, 0);
        swingSeat.add(sideRail, armPostF, armRest);
      }

      // 4 Slatted cedar seat planks
      for (let i = 0; i < 4; i++) {
        const sz = -0.15 + i * 0.105;
        const slat = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.028, 0.088, 1, 0.008), cedarLight);
        slat.position.set(0, -1.01, sz);
        swingSeat.add(slat);
      }

      // Tilted cedar slatted backrest
      const backGroup = new THREE.Group();
      backGroup.position.set(0, -0.83, -0.2);
      backGroup.rotation.x = -0.15;
      for (const sx of [-0.39, 0, 0.39]) {
        const upright = new THREE.Mesh(new RoundedBoxGeometry(0.042, 0.38, 0.038, 1, 0.01), cedarDark);
        upright.position.set(sx, 0, -0.015);
        backGroup.add(upright);
      }
      for (let i = 0; i < 3; i++) {
        const backSlat = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.075, 0.026, 1, 0.008), cedar);
        backSlat.position.set(0, -0.1 + i * 0.105, 0.006);
        backGroup.add(backSlat);
      }
      swingSeat.add(backGroup);

      // Caramel-cream striped seat cushion, back cushion & cozy throw pillows
      const seatCushion = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.082, 0.41, 2, 0.032), stripeCushionMat);
      seatCushion.position.set(0, -0.955, 0.015);
      const backCushion = new THREE.Mesh(new RoundedBoxGeometry(0.74, 0.27, 0.078, 2, 0.03), stripeCushionMat);
      backCushion.position.set(0, -0.79, -0.145);
      backCushion.rotation.x = -0.15;

      const throwPillowL = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.21, 0.095, 2, 0.038), pillowSage);
      throwPillowL.position.set(-0.24, -0.83, -0.055);
      throwPillowL.rotation.set(-0.22, 0.34, 0.14);

      const throwPillowR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), pillowCream);
      throwPillowR.scale.set(1.12, 1.0, 0.5);
      throwPillowR.position.set(0.24, -0.84, -0.05);
      throwPillowR.rotation.set(-0.2, -0.3, -0.12);

      swingSeat.add(seatCushion, backCushion, throwPillowL, throwPillowR);

      // Batch rigid pendulum seat internals cleanly while preserving swingSeat as a noMerge pivot
      swingSeat.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      mergeStaticSubtree(swingSeat);
      swingSeat.userData.noMerge = true;
      g.add(swingSeat);
      break;
    }

    case 'furn_tea_pavilion': {
      // Footprint ~1.55 x 1.55 x 2.05m — cozy round tea table, 2 cedar stools, celadon tea set, striped umbrella & steam!
      const cedar = lambertMat(0xb67a48);
      const cedarDark = lambertMat(0x82502c);
      const cedarLight = lambertMat(0xcf9460);
      const bronze = lambertMat(0x4a423a);
      const brass = lambertMat(0xd9ae52);
      const cushionCream = lambertMat(0xf9eed8);
      const trayRattan = lambertMat(0xcda66e);
      const celadon = lambertMat(0x80bfa8);
      const celadonLight = lambertMat(0xa5d8c5);
      const teaLiquid = lambertMat(0x82b850);
      const mochiMatcha = lambertMat(0x70ad58);
      const mochiPink = lambertMat(0xf5a8b8);
      const umbrellaMat = lambertMat(0xffffff, {
        map: getUmbrellaStripeTexture(),
        side: THREE.DoubleSide,
      });

      // 1. Cozy wooden round tea table (height 0.62m)
      const baseFootA = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.065, 0.11, 1, 0.018), cedarDark);
      baseFootA.position.y = 0.0325;
      const baseFootB = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.065, 0.58, 1, 0.018), cedarDark);
      baseFootB.position.y = 0.0325;
      const baseHub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.09, 14), cedarDark);
      baseHub.position.y = 0.065;
      const tableColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, 0.5, 14), cedar);
      tableColumn.position.y = 0.34;
      const tabletop = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.45, 0.056, 22), cedarLight);
      tabletop.position.y = 0.6;
      const tableTrim = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.018, 8, 22), cedarDark);
      tableTrim.rotation.x = Math.PI / 2;
      tableTrim.position.y = 0.614;
      const poleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.025, 12), bronze);
      poleCollar.position.y = 0.635;
      g.add(baseFootA, baseFootB, baseHub, tableColumn, tabletop, tableTrim, poleCollar);

      // 2. Two compact low cedar stools with cream seat cushions
      const stoolCoords: [number, number, number][] = [
        [-0.59, 0.15, 0.22],
        [0.59, -0.15, -2.92],
      ];
      for (const [sx, sz, sRot] of stoolCoords) {
        const stool = new THREE.Group();
        stool.position.set(sx, 0, sz);
        stool.rotation.y = sRot;

        for (let i = 0; i < 3; i++) {
          const ang = (i / 3) * Math.PI * 2 + 0.35;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.35, 8), cedarDark);
          leg.position.set(Math.cos(ang) * 0.125, 0.17, Math.sin(ang) * 0.125);
          leg.rotation.z = Math.cos(ang) * 0.12;
          leg.rotation.x = -Math.sin(ang) * 0.12;
          stool.add(leg);
        }
        const stretcher = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.012, 6, 16), cedarDark);
        stretcher.rotation.x = Math.PI / 2;
        stretcher.position.y = 0.13;
        const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.168, 0.045, 16), cedar);
        stoolSeat.position.y = 0.355;
        const stoolPad = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.162, 0.036, 16), cushionCream);
        stoolPad.position.y = 0.39;
        stool.add(stretcher, stoolSeat, stoolPad);
        g.add(stool);
      }

      // 3. Woven tea tray, celadon teapot, 2 teacups & mini tea-snack plate (small accents: noShadowCast!)
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.2, 0.02, 18), trayRattan);
      tray.position.set(0.08, 0.638, 0.13);
      tray.userData.noShadowCast = true;
      const trayRim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.012, 6, 18), cedarDark);
      trayRim.rotation.x = Math.PI / 2;
      trayRim.position.set(0.08, 0.65, 0.13);
      trayRim.userData.noShadowCast = true;
      g.add(tray, trayRim);

      // Celadon teapot offset cleanly from center pole
      const potX = 0.08;
      const potZ = 0.14;
      const potBody = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 12), celadon);
      potBody.scale.set(1.06, 0.82, 1.06);
      potBody.position.set(potX, 0.71, potZ);
      potBody.userData.noShadowCast = true;

      const potLid = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.022, 12), celadonLight);
      potLid.position.set(potX, 0.772, potZ);
      potLid.userData.noShadowCast = true;

      const potKnob = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), celadonLight);
      potKnob.position.set(potX, 0.79, potZ);
      potKnob.userData.noShadowCast = true;

      const potSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.024, 0.085, 8), celadon);
      potSpout.position.set(potX - 0.085, 0.725, potZ + 0.03);
      potSpout.rotation.z = 0.92;
      potSpout.rotation.y = 0.35;
      potSpout.userData.noShadowCast = true;

      const potHandle = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.011, 6, 12, Math.PI * 1.15), cedarDark);
      potHandle.position.set(potX + 0.075, 0.72, potZ - 0.025);
      potHandle.rotation.y = 0.35;
      potHandle.rotation.z = -Math.PI * 0.55;
      potHandle.userData.noShadowCast = true;

      g.add(potBody, potLid, potKnob, potSpout, potHandle);

      // 2 Matching celadon teacups on tiny wooden coasters
      const cupPositions: [number, number][] = [
        [-0.16, 0.21],
        [0.24, -0.02],
      ];
      for (const [cx, cz] of cupPositions) {
        const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.058, 0.012, 12), cedarDark);
        coaster.position.set(cx, 0.634, cz);
        coaster.userData.noShadowCast = true;

        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.03, 0.052, 12), celadonLight);
        cup.position.set(cx, 0.664, cz);
        cup.userData.noShadowCast = true;

        const tea = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.008, 10), teaLiquid);
        tea.position.set(cx, 0.686, cz);
        tea.userData.noShadowCast = true;

        g.add(coaster, cup, tea);
      }

      // Tiny snack saucer with 2 soft wagashi mochi sweets
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.015, 14), cushionCream);
      plate.position.set(-0.14, 0.636, -0.15);
      plate.userData.noShadowCast = true;
      const mochi1 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), mochiMatcha);
      mochi1.scale.set(1.1, 0.7, 1.1);
      mochi1.position.set(-0.165, 0.658, -0.14);
      mochi1.userData.noShadowCast = true;
      const mochi2 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), mochiPink);
      mochi2.scale.set(1.1, 0.7, 1.1);
      mochi2.position.set(-0.115, 0.658, -0.16);
      mochi2.userData.noShadowCast = true;
      g.add(plate, mochi1, mochi2);

      // 4. Tall cream-striped canvas sunshade umbrella (height ~2.05m, width ~1.54m)
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.94, 12), cedarDark);
      pole.position.y = 1.0;
      const tiltRing = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.055, 10), brass);
      tiltRing.position.y = 1.46;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.075, 10), cedar);
      hub.position.y = 1.75;
      g.add(pole, tiltRing, hub);

      // 8 slender wooden ribs fanning under the umbrella canopy
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.72, 6), cedar);
        rib.position.set(Math.cos(ang) * 0.34, 1.73, Math.sin(ang) * 0.34);
        rib.rotation.z = Math.PI / 2 - 0.16;
        rib.rotation.y = -ang;
        rib.userData.noShadowCast = true;
        g.add(rib);
      }

      // Main 12-sided striped canvas umbrella canopy + hanging valance + vented wind cap + finial
      const canopyCone = new THREE.Mesh(new THREE.ConeGeometry(0.77, 0.31, 12, 1, true), umbrellaMat);
      canopyCone.position.y = 1.845;
      const valance = new THREE.Mesh(new THREE.CylinderGeometry(0.77, 0.785, 0.085, 12, 1, true), umbrellaMat);
      valance.position.y = 1.648;
      const windCap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.088, 12), umbrellaMat);
      windCap.position.y = 1.985;
      const topFinial = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), brass);
      topFinial.scale.set(1.0, 1.35, 1.0);
      topFinial.position.y = 2.042;
      g.add(canopyCone, valance, windCap, topFinial);

      // 5. Named animated steam wisp group: decor_tea_steam (3 tiny translucent soft spheres above teapot!)
      const steamGroup = new THREE.Group();
      steamGroup.name = 'decor_tea_steam';
      steamGroup.userData.noMerge = true;
      steamGroup.position.set(potX, 0.81, potZ);

      const steamRadii = [0.032, 0.038, 0.028];
      for (let i = 0; i < steamRadii.length; i++) {
        const steamMat = new THREE.MeshLambertMaterial({
          color: 0xfffdf8,
          emissive: 0xfff4e0,
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        });
        steamMat.userData.noDedupe = true;
        const wisp = new THREE.Mesh(new THREE.SphereGeometry(steamRadii[i], 10, 8), steamMat);
        wisp.position.set((i - 1) * 0.015, i * 0.09, 0);
        wisp.userData.noShadowCast = true;
        wisp.userData.noShadowReceive = true;
        steamGroup.add(wisp);
      }
      g.add(steamGroup);
      break;
    }

    // ==================== ACCENTS (6) ====================
    case 'acc_monstera': {
      const terracotta = mat(0xc96c45, 0.68, 0.04);
      const soilMat = mat(0x3a281d, 0.95);
      const stemMat = mat(0x2e7538, 0.55);

      // Terracotta saucer & planter pot
      const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.045, 20), terracotta);
      saucer.position.y = 0.0225;
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.175, 0.36, 20), terracotta);
      pot.position.y = 0.21;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.032, 10, 22), terracotta);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.38;
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.03, 18), soilMat);
      soil.position.y = 0.365;
      g.add(saucer, pot, rim, soil);

      // Lush arching glossy Monstera leaves with fenestration cutouts
      const leafMat = new THREE.MeshStandardMaterial({
        map: getMonsteraLeafTexture(),
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.34,
        metalness: 0.04,
      });

      const leafConfigs: [number, number, number, number][] = [
        [0, 0.58, 0.42, 0.34],
        [1.05, 0.54, 0.5, 0.36],
        [2.15, 0.62, 0.36, 0.38],
        [3.15, 0.5, 0.56, 0.34],
        [4.25, 0.56, 0.46, 0.36],
        [5.3, 0.46, 0.58, 0.32],
        [0.55, 0.72, 0.24, 0.35],
      ];
      for (const [ang, height, tilt, leafSize] of leafConfigs) {
        const branch = new THREE.Group();
        branch.position.set(0, 0.36, 0);
        branch.rotation.y = ang;

        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, height, 8), stemMat);
        stem.position.set(0, height * 0.46, Math.sin(tilt) * height * 0.28);
        stem.rotation.x = tilt * 0.75;

        const leaf = new THREE.Mesh(new THREE.PlaneGeometry(leafSize, leafSize * 1.08), leafMat);
        leaf.position.set(0, height * 0.88, Math.sin(tilt) * height * 0.68);
        leaf.rotation.x = -Math.PI * 0.34 + tilt * 0.4;
        branch.add(stem, leaf);
        g.add(branch);
      }
      break;
    }

    case 'acc_lucky_cat': {
      // Plush crimson brocade cushion base
      const cushion = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.11, 0.54, 4, 0.045), mat(0xc4252d, 0.78));
      cushion.position.y = 0.055;
      const goldTrim = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.025, 0.56, 2, 0.01), mat(0xe8bd48, 0.35, 0.55));
      goldTrim.position.y = 0.055;
      // Solar panel strip in front of cushion
      const solar = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.045, 0.02, 1, 0.005), mat(0x1a2842, 0.18, 0.6));
      solar.position.set(0, 0.055, 0.27);
      g.add(cushion, goldTrim, solar);

      // Glossy ceramic plump orange-and-cream Maneki-neko body
      const ceramicOrange = mat(0xf29a41, 0.2, 0.08);
      const ceramicCream = mat(0xfff5e4, 0.18, 0.06);
      const collarRed = mat(0xd92929, 0.32);
      const goldMat = mat(0xf2c242, 0.22, 0.78);

      const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 16), ceramicCream);
      body.scale.set(1.06, 1.05, 0.96);
      body.position.y = 0.29;
      const backPatch = new THREE.Mesh(new THREE.SphereGeometry(0.222, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), ceramicOrange);
      backPatch.rotation.x = -0.65;
      backPatch.position.set(0, 0.31, -0.02);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 16), ceramicCream);
      head.scale.set(1.14, 0.96, 0.98);
      head.position.set(0, 0.54, 0.01);
      const capOrange = new THREE.Mesh(new THREE.SphereGeometry(0.214, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), ceramicOrange);
      capOrange.scale.set(1.13, 0.96, 0.98);
      capOrange.position.set(0, 0.55, 0);

      // Pointed porcelain ears with pink inner triangles
      for (const sx of [-0.14, 0.14]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.14, 4), ceramicOrange);
        ear.position.set(sx, 0.72, 0.01);
        ear.rotation.z = sx < 0 ? 0.24 : -0.24;
        g.add(ear);
      }

      // Red collar + gleaming gold bell
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.028, 10, 18), collarRed);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.42, 0.02);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), goldMat);
      bell.position.set(0, 0.39, 0.21);

      // Golden oval koban lucky coin held on belly by left paw
      const koban = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.024, 16), goldMat);
      koban.scale.set(0.82, 1, 1.25);
      koban.rotation.x = Math.PI / 2;
      koban.position.set(-0.04, 0.27, 0.22);
      const leftPaw = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), ceramicCream);
      leftPaw.scale.set(0.9, 1.15, 0.9);
      leftPaw.position.set(-0.14, 0.29, 0.175);

      // Happy squinting smiling eyes & rosy cheeks
      const ink = mat(0x1f1713, 0.2);
      for (const sx of [-0.085, 0.085]) {
        const eyeArc = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 6, 10, Math.PI), ink);
        eyeArc.position.set(sx, 0.54, 0.215);
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), mat(0xff8e94, 0.4));
        cheek.scale.set(1.2, 0.65, 0.3);
        cheek.position.set(sx * 1.48, 0.5, 0.198);
        g.add(eyeArc, cheek);
      }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), mat(0xff7886, 0.35));
      nose.position.set(0, 0.51, 0.222);

      // Animated waving right paw named 'decor_lucky_paw'
      const pawPivot = new THREE.Group();
      pawPivot.name = 'decor_lucky_paw';
      pawPivot.userData.noMerge = true;
      pawPivot.position.set(0.18, 0.42, 0.06);
      const pawArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.13, 8, 12), ceramicCream);
      pawArm.position.set(0.02, 0.11, 0.02);
      const pawPad = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), mat(0xff9aa6, 0.4));
      pawPad.scale.set(1, 0.9, 0.4);
      pawPad.position.set(0.02, 0.17, 0.072);
      pawPivot.add(pawArm, pawPad);

      g.add(body, backPatch, head, capOrange, collar, bell, koban, leftPaw, nose, pawPivot);
      break;
    }

    case 'acc_aroma_lamp': {
      const marble = mat(0xf2ebe0, 0.32, 0.06);
      const brass = mat(0xe3b652, 0.22, 0.82);

      // Round travertine marble base
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.065, 24), marble);
      base.position.y = 0.0325;
      const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.014, 8, 24), brass);
      baseRing.rotation.x = Math.PI / 2;
      baseRing.position.y = 0.062;

      // Brushed brass arched stem rising from back and curving over candle
      const stemCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.06, -0.2),
        new THREE.Vector3(0, 0.46, -0.22),
        new THREE.Vector3(0, 0.72, -0.1),
        new THREE.Vector3(0, 0.68, 0.02),
      ]);
      const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 22, 0.018, 10, false), brass);

      // Glowing translucent amber glass shade dome (Bloom!)
      const shadeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.06, 14), brass);
      shadeCap.position.set(0, 0.67, 0.02);

      const amberShade = new THREE.Mesh(
        new THREE.SphereGeometry(0.185, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        new THREE.MeshStandardMaterial({
          color: 0xffb347,
          emissive: 0xff881c,
          emissiveIntensity: 1.85,
          transparent: true,
          opacity: 0.86,
          roughness: 0.16,
          side: THREE.DoubleSide,
        })
      );
      amberShade.position.set(0, 0.51, 0.02);
      amberShade.castShadow = false;

      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 12, 10),
        mat(0xfff9de, 0.1, 0, { emissive: 0xffe494, emissiveIntensity: 3.4 })
      );
      bulb.position.set(0, 0.58, 0.02);

      // Scented frosted glass jar candle resting below on marble base
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.11, 0.19, 18),
        new THREE.MeshStandardMaterial({
          color: 0xffe4d4,
          transparent: true,
          opacity: 0.72,
          roughness: 0.25,
        })
      );
      jar.position.set(0, 0.16, 0.03);
      const wax = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 0.14, 16),
        mat(0xfff0d4, 0.32, 0, { emissive: 0xffb25e, emissiveIntensity: 0.65 })
      );
      wax.position.set(0, 0.145, 0.03);
      const label = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.08, 0.01, 1, 0.004), mat(0xfffaf0, 0.5));
      label.position.set(0, 0.16, 0.145);

      g.add(base, baseRing, stem, shadeCap, amberShade, bulb, jar, wax, label);
      break;
    }

    case 'acc_mushroom_lamp': {
      const brass = mat(0xe3b856, 0.24, 0.8);
      const swirlTex = getMushroomSwirlTexture();
      const milkGlassGlow = new THREE.MeshStandardMaterial({
        map: swirlTex,
        color: 0xfff7e6,
        emissive: 0xffcb78,
        emissiveIntensity: 1.5,
        roughness: 0.22,
        metalness: 0.02,
      });

      // Slim brushed-brass plinth foot at y = 0
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 24), brass);
      foot.position.y = 0.02;

      // Sculpted cream milk-glass mushroom stem
      const lowerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.17, 0.44, 24), milkGlassGlow);
      lowerStem.position.y = 0.26;
      const neckCollar = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.018, 10, 22), brass);
      neckCollar.rotation.x = Math.PI / 2;
      neckCollar.position.y = 0.48;

      // Wide plush glowing cream glass mushroom dome cap (Bloom!)
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
        milkGlassGlow
      );
      cap.scale.set(1.0, 0.88, 1.0);
      cap.position.y = 0.49;

      // Rounded luminous underside diffuser plate so it radiates warm glow downward
      const underside = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.13, 0.06, 24),
        mat(0xfff8e2, 0.18, 0, { emissive: 0xffdb8a, emissiveIntensity: 2.35 })
      );
      underside.position.y = 0.51;

      // Cute brass finial button on very top of mushroom cap
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), brass);
      finial.position.y = 0.79;

      g.add(foot, lowerStem, neckCollar, cap, underside, finial);
      break;
    }

    case 'acc_stone_lantern': {
      // Footprint ~0.58 x 0.58 x 1.08m — sculpted Japanese Yukimi granite lantern on mossy plinth (ZERO PointLights!)
      const granite = lambertMat(0x8d959e);
      const graniteLight = lambertMat(0xa5adb5);
      const graniteDark = lambertMat(0x6e767f);
      const mossDeep = lambertMat(0x4c7e47);
      const mossSoft = lambertMat(0x6aa05a);

      // 1. Stepped hexagonal mossy granite plinth (y = 0..0.09)
      const plinthLower = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.285, 0.065, 6), graniteDark);
      plinthLower.position.y = 0.0325;
      const plinthUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.24, 0.035, 6), granite);
      plinthUpper.position.y = 0.08;
      g.add(plinthLower, plinthUpper);

      // Sculpted organic moss tufts & smooth pebbles around the plinth
      const mossPatches: [number, number, number, number, boolean][] = [
        [-0.21, 0.065, 0.14, 0.068, false],
        [0.19, 0.06, -0.15, 0.072, true],
        [0.06, 0.072, 0.22, 0.056, true],
        [-0.14, 0.068, -0.19, 0.058, false],
      ];
      for (const [mx, my, mz, mr, bright] of mossPatches) {
        const patch = new THREE.Mesh(new THREE.DodecahedronGeometry(mr, 0), bright ? mossSoft : mossDeep);
        patch.scale.set(1.25, 0.52, 1.15);
        patch.position.set(mx, my, mz);
        g.add(patch);
      }

      // 2. Iconic 3-legged arched Yukimi pedestal (y = 0.08..0.41)
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2 + Math.PI / 6;
        const legCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(ang) * 0.175, 0.085, Math.sin(ang) * 0.175),
          new THREE.Vector3(Math.cos(ang) * 0.155, 0.23, Math.sin(ang) * 0.155),
          new THREE.Vector3(Math.cos(ang) * 0.082, 0.4, Math.sin(ang) * 0.082),
        ]);
        const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 10, 0.038, 7, false), granite);
        g.add(leg);
      }

      // 3. Carved hexagonal lotus middle shelf (chudai, y = 0.39..0.49)
      const shelfCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.115, 0.045, 6), graniteDark);
      shelfCollar.position.y = 0.41;
      const shelfDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.165, 0.07, 6), graniteLight);
      shelfDeck.position.y = 0.46;
      g.add(shelfCollar, shelfDeck);

      // 4. Carved open-lattice hexagonal firebox (hibukuro, y = 0.49..0.74)
      const boxBaseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.172, 0.026, 6), graniteDark);
      boxBaseRing.position.y = 0.505;
      const boxTopRing = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.162, 0.03, 6), graniteDark);
      boxTopRing.position.y = 0.728;
      g.add(boxBaseRing, boxTopRing);

      // 6 carved stone corner pillars + delicate horizontal lattice window mullions (aligned to hex vertices!)
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const px = Math.cos(ang) * 0.142;
        const pz = Math.sin(ang) * 0.142;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.22, 6), granite);
        pillar.position.set(px, 0.615, pz);
        g.add(pillar);

        const nextAng = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
        const midAng = ang + Math.PI / 6;
        const mx = (px + Math.cos(nextAng) * 0.142) * 0.5;
        const mz = (pz + Math.sin(nextAng) * 0.142) * 0.5;
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.018, 0.016), graniteDark);
        mullion.position.set(mx, 0.615, mz);
        mullion.rotation.y = Math.PI / 2 - midAng;
        g.add(mullion);
      }

      // Named glowing golden core: decor_lantern_core (noMerge + noDedupe for blackout/blood_moon boost!)
      const coreMat = new THREE.MeshLambertMaterial({
        color: 0xfff5d4,
        emissive: 0xffb844,
        emissiveIntensity: 1.85,
      });
      coreMat.userData.noDedupe = true;
      const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.195, 6), coreMat);
      lanternCore.name = 'decor_lantern_core';
      lanternCore.userData.noMerge = true;
      lanternCore.userData.noShadowCast = true;
      lanternCore.userData.noShadowReceive = true;
      lanternCore.position.set(0, 0.615, 0);
      g.add(lanternCore);

      // 5. Broad curved Yukimi pagoda roof (kasa, y = 0.74..0.95) & lotus finial (hoju -> y = 1.08m)
      const roofLower = new THREE.Mesh(new THREE.ConeGeometry(0.295, 0.115, 6), granite);
      roofLower.position.y = 0.79;
      const roofUpper = new THREE.Mesh(new THREE.ConeGeometry(0.205, 0.125, 6), graniteLight);
      roofUpper.position.y = 0.885;
      g.add(roofLower, roofUpper);

      // 6 sculpted upturned eave rib scrolls aligned with hex pagoda corners
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const ribTip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), graniteLight);
        ribTip.position.set(Math.cos(ang) * 0.275, 0.748, Math.sin(ang) * 0.275);
        g.add(ribTip);
      }

      // Cozy touch of velvety green moss perched on one roof slope
      const roofMoss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.058, 0), mossSoft);
      roofMoss.scale.set(1.2, 0.42, 0.9);
      roofMoss.position.set(-0.11, 0.84, 0.09);
      roofMoss.rotation.z = 0.35;
      g.add(roofMoss);

      // Carved lotus pedestal & jewel finial (hoju)
      const lotusDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.032, 8), graniteDark);
      lotusDisc.position.y = 0.952;
      const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), graniteLight);
      finialOrb.position.y = 0.998;
      const finialTip = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.068, 8), graniteLight);
      finialTip.position.y = 1.048;
      g.add(lotusDisc, finialOrb, finialTip);
      break;
    }

    case 'acc_wind_chime': {
      // Footprint ~0.95 x 0.45 x 1.62m — dainty garden trellis arch with climbing blossoms & glass furin chimes!
      const cedar = lambertMat(0xba804c);
      const cedarDark = lambertMat(0x885732);
      const cedarLight = lambertMat(0xd49c68);
      const soilMat = lambertMat(0x4b3424);
      const vineStem = lambertMat(0x408648);
      const leafBright = lambertMat(0x63be62);
      const leafDeep = lambertMat(0x3f8f4b);
      const blossomPink = lambertMat(0xff9ec0);
      const blossomGold = lambertMat(0xffdf6b);
      const blossomLavender = lambertMat(0xbfa0f8);
      const blossomCream = lambertMat(0xfff7e6);
      const cordMat = lambertMat(0xe8d7b7);
      const brass = lambertMat(0xe0b554);

      // 1. Twin compact cedar planter box bases at x = ±0.35 (total width ~0.92m)
      for (const sx of [-0.35, 0.35]) {
        const planter = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.24, 0.3, 1, 0.018), cedarDark);
        planter.position.set(sx, 0.12, 0);
        const planterRim = new THREE.Mesh(new RoundedBoxGeometry(0.245, 0.036, 0.325, 1, 0.012), cedar);
        planterRim.position.set(sx, 0.242, 0);
        const soil = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.26), soilMat);
        soil.position.set(sx, 0.248, 0);
        g.add(planter, planterRim, soil);

        // Double-post wooden trellis side columns (y = 0.22..1.24)
        for (const sz of [-0.08, 0.08]) {
          const post = new THREE.Mesh(new RoundedBoxGeometry(0.036, 1.04, 0.036, 1, 0.008), cedar);
          post.position.set(sx, 0.73, sz);
          g.add(post);
        }

        // 4 horizontal trellis rungs + subtle crisscross slats
        for (const ry of [0.44, 0.68, 0.92, 1.14]) {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.18), cedarLight);
          rung.position.set(sx, ry, 0);
          g.add(rung);
        }
        for (const ry of [0.56, 0.8, 1.03]) {
          const diagA = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.22, 0.018), cedarLight);
          diagA.position.set(sx, ry, 0);
          diagA.rotation.x = 0.56;
          const diagB = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.22, 0.018), cedarLight);
          diagB.position.set(sx, ry, 0);
          diagB.rotation.x = -0.56;
          g.add(diagA, diagB);
        }
      }

      // 2. Graceful semicircular garden trellis arch (center y = 1.24, radius 0.35 -> apex y = 1.61m)
      for (const sz of [-0.08, 0.08]) {
        const archRail = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.022, 8, 22, Math.PI), cedar);
        archRail.position.set(0, 1.24, sz);
        g.add(archRail);
      }

      // 5 radial wooden cross-battens tying front & back arch rails
      for (let i = 1; i <= 5; i++) {
        const ang = (i / 6) * Math.PI;
        const bx = Math.cos(ang) * 0.35;
        const by = 1.24 + Math.sin(ang) * 0.35;
        const batten = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.22), cedarLight);
        batten.position.set(bx, by, 0);
        batten.rotation.z = ang - Math.PI / 2;
        g.add(batten);
      }

      // Horizontal chime-hanger crossbar under the arch (y = 1.37)
      const hangerBar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.66, 8), cedarDark);
      hangerBar.rotation.z = Math.PI / 2;
      hangerBar.position.set(0, 1.37, 0);
      g.add(hangerBar);

      // 3. Climbing vines & cheerful blossoms wreathing both pillars and arch crown
      const leftVine = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.36, 0.25, 0.06),
        new THREE.Vector3(-0.4, 0.65, 0.1),
        new THREE.Vector3(-0.34, 1.05, 0.09),
        new THREE.Vector3(-0.28, 1.44, 0.09),
        new THREE.Vector3(-0.04, 1.59, 0.08),
      ]);
      const rightVine = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.36, 0.25, -0.04),
        new THREE.Vector3(0.4, 0.68, 0.07),
        new THREE.Vector3(0.35, 1.12, 0.1),
        new THREE.Vector3(0.24, 1.49, 0.09),
        new THREE.Vector3(0.05, 1.6, 0.07),
      ]);
      g.add(
        new THREE.Mesh(new THREE.TubeGeometry(leftVine, 18, 0.012, 6, false), vineStem),
        new THREE.Mesh(new THREE.TubeGeometry(rightVine, 18, 0.012, 6, false), vineStem)
      );

      const archLeaves: [number, number, number, number, boolean][] = [
        [-0.38, 0.42, 0.1, 0.064, true],
        [-0.4, 0.78, 0.11, 0.072, false],
        [-0.36, 1.16, 0.11, 0.075, true],
        [-0.25, 1.48, 0.1, 0.078, false],
        [-0.08, 1.6, 0.09, 0.072, true],
        [0.09, 1.6, 0.09, 0.07, false],
        [0.27, 1.47, 0.1, 0.075, true],
        [0.37, 1.14, 0.11, 0.072, false],
        [0.4, 0.74, 0.09, 0.068, true],
        [0.37, 0.38, 0.06, 0.06, false],
      ];
      for (const [lx, ly, lz, r, bright] of archLeaves) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), bright ? leafBright : leafDeep);
        puff.position.set(lx, ly, lz);
        g.add(puff);
      }

      const archBlossoms: [number, number, number, THREE.Material][] = [
        [-0.42, 0.48, 0.13, blossomPink],
        [-0.37, 0.85, 0.14, blossomGold],
        [-0.39, 1.22, 0.14, blossomLavender],
        [-0.23, 1.54, 0.13, blossomPink],
        [-0.04, 1.63, 0.12, blossomCream],
        [0.14, 1.61, 0.12, blossomGold],
        [0.31, 1.48, 0.13, blossomPink],
        [0.41, 1.08, 0.14, blossomCream],
        [0.39, 0.66, 0.12, blossomLavender],
      ];
      for (const [bx, by, bz, bMat] of archBlossoms) {
        const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), bMat);
        blossom.scale.set(1.12, 0.75, 1.12);
        blossom.position.set(bx, by, bz);
        g.add(blossom);
      }

      // 4. Named suspended chime cluster: decor_chime_bells (colorful glass furin bells + tanzaku paper strips!)
      const chimeGroup = new THREE.Group();
      chimeGroup.name = 'decor_chime_bells';
      chimeGroup.userData.noMerge = true;
      chimeGroup.position.set(0, 1.37, 0);

      const furinSpecs: {
        x: number;
        cordLen: number;
        glassHex: number;
        emissiveHex: number;
        rimHex: number;
        paperHex: number;
      }[] = [
        { x: -0.17, cordLen: 0.14, glassHex: 0x82e8ff, emissiveHex: 0x3ec8e8, rimHex: 0xfff3c8, paperHex: 0xdcf7ff },
        { x: 0, cordLen: 0.2, glassHex: 0xffa6b8, emissiveHex: 0xff6b8c, rimHex: 0xfff5dc, paperHex: 0xffdfe8 },
        { x: 0.17, cordLen: 0.12, glassHex: 0xffe47a, emissiveHex: 0xf0ba3c, rimHex: 0xfff8e2, paperHex: 0xfff4cf },
      ];

      for (const spec of furinSpecs) {
        const bellUnit = new THREE.Group();
        bellUnit.position.set(spec.x, 0, 0);

        // Top hanging cord from crossbar to glass dome crown
        const topCord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, spec.cordLen, 5), cordMat);
        topCord.position.y = -spec.cordLen * 0.5;
        bellUnit.add(topCord);

        // Translucent painted glass furin bell dome
        const bellY = -spec.cordLen - 0.048;
        const glassMat = lambertMat(spec.glassHex, {
          emissive: spec.emissiveHex,
          emissiveIntensity: 0.42,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
        });
        const glassDome = new THREE.Mesh(
          new THREE.SphereGeometry(0.062, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.72),
          glassMat
        );
        glassDome.position.y = bellY;
        const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.049, 0.007, 6, 14), lambertMat(spec.rimHex));
        rimRing.rotation.x = Math.PI / 2;
        rimRing.position.y = bellY - 0.036;

        // Inner clapper bead & lower silk thread + fluttering tanzaku paper strip
        const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), brass);
        clapper.position.y = bellY - 0.034;

        const lowerThread = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.09, 5), cordMat);
        lowerThread.position.y = bellY - 0.08;

        const paperMat = lambertMat(spec.paperHex, { side: THREE.DoubleSide });
        const paperStrip = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.165, 0.004), paperMat);
        paperStrip.position.y = bellY - 0.195;

        // Delicate decorative coral brushstroke accent bar on the paper strip
        const paperAccent = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.006), lambertMat(spec.emissiveHex));
        paperAccent.position.y = bellY - 0.135;

        bellUnit.add(glassDome, rimRing, clapper, lowerThread, paperStrip, paperAccent);
        chimeGroup.add(bellUnit);
      }

      g.add(chimeGroup);
      break;
    }
  }

  const skipShadowCast = isRug || id.startsWith('wall_') || id.startsWith('acc_');
  g.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (skipShadowCast) {
        obj.castShadow = false;
        obj.receiveShadow = !obj.userData.noShadowReceive;
      } else {
        // Keep emissive flame/glass domes and small accents/foliage/steam shadow-clean
        const m = obj.material as (THREE.MeshStandardMaterial | THREE.MeshLambertMaterial) | undefined;
        const isTransparentGlow = Boolean(m?.transparent && (m?.emissiveIntensity ?? 0) > 1.0);
        obj.castShadow = !isTransparentGlow && !obj.userData.noShadowCast;
        obj.receiveShadow = !obj.userData.noShadowReceive;
      }
    }
  });

  // Batch static sub-meshes per decoration while preserving all animated named children (noMerge)
  mergeStaticSubtree(g);

  return g;
}
