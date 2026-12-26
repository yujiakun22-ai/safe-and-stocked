import * as THREE from 'three';
import { markShared } from './dispose';

const textureCache = new Map<string, THREE.CanvasTexture>();

function makeTex(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const existing = textureCache.get(key);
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
  textureCache.set(key, tex);
  return tex;
}

export function getWoodFloorTexture(): THREE.CanvasTexture {
  return makeTex(
    'wood_floor_pbr',
    512,
    512,
    (ctx, w, h) => {
      const planks = 8;
      const ph = h / planks;
      const palette = ['#c8965d', '#bd8a52', '#d2a067', '#b5824a', '#c39057'];

      for (let i = 0; i < planks; i++) {
        const y = i * ph;
        ctx.fillStyle = palette[i % palette.length];
        ctx.fillRect(0, y, w, ph);

        // Soft wood grain streaks
        for (let g = 0; g < 18; g++) {
          ctx.fillStyle = g % 2 === 0 ? 'rgba(255,238,206,0.08)' : 'rgba(98,58,24,0.08)';
          ctx.fillRect(0, y + ((g * 7 + i * 5) % (ph - 4)), w, 2 + (g % 2));
        }

        // Plank horizontal bevel groove
        ctx.fillStyle = 'rgba(84, 52, 24, 0.28)';
        ctx.fillRect(0, y + ph - 2, w, 2);
        ctx.fillStyle = 'rgba(255, 240, 212, 0.18)';
        ctx.fillRect(0, y, w, 1.5);

        // Staggered vertical plank joint
        const jointX = ((i * 197 + 90) % (w - 80)) + 40;
        ctx.fillStyle = 'rgba(84, 52, 24, 0.28)';
        ctx.fillRect(jointX, y, 2, ph);
      }
    },
    2,
    2
  );
}

export function getConcreteWallTexture(): THREE.CanvasTexture {
  return makeTex('concrete_wall', 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#efe8da');
    grad.addColorStop(0.55, '#e5ddcd');
    grad.addColorStop(1, '#d8cfbe');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft warm matte clay plaster speckles
    for (let i = 0; i < 420; i++) {
      const x = (i * 73) % w;
      const y = (i * 137) % h;
      const r = 4 + (i % 14);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,244,0.08)' : 'rgba(136,122,104,0.055)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine warm architectural plaster panel seams
    ctx.strokeStyle = 'rgba(128,116,98,0.16)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(4, 4, w - 8, h / 2 - 6);
    ctx.strokeRect(4, h / 2 + 2, w - 8, h / 2 - 6);
  });
}

export function getCobbleStreetTexture(): THREE.CanvasTexture {
  return makeTex(
    'cobble_street',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#7a828c';
      ctx.fillRect(0, 0, w, h);

      const rows = 6;
      const cols = 4;
      const rw = w / cols;
      const rh = h / rows;
      const stoneTones = ['#b6afa3', '#aaa397', '#c0b9ad', '#a29b90', '#b1aaa0'];

      for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : rw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * rw + offset;
          const y = r * rh;
          ctx.fillStyle = stoneTones[Math.abs(r * 13 + c * 29) % stoneTones.length];
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, rw - 6, rh - 6, 5);
          ctx.fill();

          // Soft warm matte stone bevel rim
          ctx.strokeStyle = 'rgba(255, 248, 236, 0.2)';
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      }
    },
    1,
    2
  );
}

export function getMarketTileTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeTex(
    isApoc ? 'market_tile_apoc' : 'market_tile_pre',
    256,
    256,
    (ctx, w, h) => {
      const c1 = isApoc ? '#26323e' : '#e6dfd1';
      const c2 = isApoc ? '#1f2a35' : '#d6cebe';
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.fillStyle = ((x + y) / step) % 2 === 0 ? c1 : c2;
          ctx.fillRect(x, y, step, step);
          ctx.strokeStyle = isApoc ? 'rgba(10,16,24,0.45)' : 'rgba(120,105,85,0.2)';
          ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
        }
      }
    },
    3,
    2
  );
}

export function getWovenRugTexture(): THREE.CanvasTexture {
  return makeTex('woven_rug', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c8aa80';
    ctx.fillRect(0, 0, w, h);

    // Outer warm border
    ctx.strokeStyle = '#7b5836';
    ctx.lineWidth = 16;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Inner cozy stitched motif
    ctx.strokeStyle = '#a86b42';
    ctx.lineWidth = 5;
    ctx.strokeRect(26, 26, w - 52, h - 52);

    // Soft woven yarn texture
    for (let y = 32; y < h - 32; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(255,244,224,0.16)' : 'rgba(92,58,30,0.1)';
      ctx.fillRect(32, y, w - 64, 2);
    }
  });
}

export function getHazardStripeTexture(): THREE.CanvasTexture {
  return makeTex('hazard_stripe', 256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#25292e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e5a92e';
    for (let x = -h; x < w + h; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 16, h);
      ctx.lineTo(x + 16 + h * 0.65, 0);
      ctx.lineTo(x + h * 0.65, 0);
      ctx.closePath();
      ctx.fill();
    }
  });
}

export function getColaLabelTexture(): THREE.CanvasTexture {
  return makeTex('cola_label', 128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#a61414');
    grad.addColorStop(0.35, '#e82b2b');
    grad.addColorStop(0.6, '#ff4747');
    grad.addColorStop(1, '#9c1212');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Sleek classic white ribbon wave
    ctx.strokeStyle = 'rgba(255,250,245,0.92)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.52);
    ctx.bezierCurveTo(w * 0.3, h * 0.34, w * 0.7, h * 0.72, w, h * 0.48);
    ctx.stroke();

    // Sparkling cold condensation droplets
    for (let i = 0; i < 28; i++) {
      const dx = (i * 37 + 11) % w;
      const dy = (i * 53 + 17) % h;
      ctx.fillStyle = 'rgba(230,250,255,0.65)';
      ctx.beginPath();
      ctx.arc(dx, dy, 1.5 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function getBeefMarbleTexture(): THREE.CanvasTexture {
  return makeTex('beef_marble', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#cc393d';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffece3';
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      ctx.lineWidth = 3 + (i % 3);
      ctx.beginPath();
      const y = (i / 16) * h;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.33, y + (i % 2 ? 12 : -10), w * 0.66, y + (i % 2 ? -12 : 10), w, y + 4);
      ctx.stroke();
    }
  });
}

export function getLuncheonLabelTexture(): THREE.CanvasTexture {
  return makeTex('luncheon_label', 128, 96, (ctx, w, h) => {
    ctx.fillStyle = '#2d4c7a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e5b84b';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 12, w, 12);
    // Warm golden center plate with pink meat graphic
    ctx.fillStyle = '#f5cf72';
    ctx.beginPath();
    ctx.roundRect(14, 20, w - 28, h - 40, 8);
    ctx.fill();
    ctx.fillStyle = '#eb8488';
    ctx.beginPath();
    ctx.roundRect(26, 30, w - 52, h - 60, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,230,230,0.65)';
    ctx.fillRect(34, 38, w - 76, 6);
  });
}

export function getHotpotBrothTexture(): THREE.CanvasTexture {
  return makeTex('hotpot_broth', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, w * 0.5);
    grad.addColorStop(0, '#ff6d2e');
    grad.addColorStop(0.55, '#d9351e');
    grad.addColorStop(1, '#8c190d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Floating scallions, tofu, beef slices & glossy chili oil bubbles
    const items = [
      { x: 96, y: 96, r: 22, c: '#ffe8cc' },
      { x: 162, y: 112, r: 24, c: '#f27c72' },
      { x: 114, y: 158, r: 19, c: '#5cc756' },
      { x: 158, y: 164, r: 16, c: '#fff5de' },
      { x: 132, y: 116, r: 14, c: '#6bd95f' },
    ];
    for (const it of items) {
      ctx.fillStyle = it.c;
      ctx.beginPath();
      ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = 'rgba(255, 224, 150, 0.55)';
      ctx.beginPath();
      ctx.arc((i * 59 + 30) % 210 + 22, (i * 83 + 40) % 210 + 22, 4 + (i % 4), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function getCardboardTexture(): THREE.CanvasTexture {
  return makeTex('cardboard_box', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c99762';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) {
      ctx.fillStyle = 'rgba(92,55,24,0.08)';
      ctx.fillRect(0, y, w, 2);
    }
    // Packing tape stripe
    ctx.fillStyle = '#edd07b';
    ctx.fillRect(w * 0.43, 0, w * 0.14, h);
    // White shipping barcode sticker
    ctx.fillStyle = '#fff8eb';
    ctx.fillRect(14, 18, 38, 28);
    ctx.fillStyle = '#3d3128';
    for (let bx = 18; bx < 48; bx += 4) {
      ctx.fillRect(bx, 24, 2, 16);
    }
  });
}

export function getAntibioticsLabelTexture(): THREE.CanvasTexture {
  return makeTex('antibiotics_label', 128, 96, (ctx, w, h) => {
    // Crisp clinical white pharmacy carton
    ctx.fillStyle = '#f4faf8';
    ctx.fillRect(0, 0, w, h);

    // Emerald medical top & bottom stripes
    ctx.fillStyle = '#1fa876';
    ctx.fillRect(0, 0, w, 18);
    ctx.fillStyle = '#38d399';
    ctx.fillRect(0, 18, w, 6);
    ctx.fillStyle = '#17875e';
    ctx.fillRect(0, h - 10, w, 10);

    // Bold medical cross badge on left
    ctx.fillStyle = '#e53935';
    ctx.fillRect(22, 34, 10, 32);
    ctx.fillRect(11, 45, 32, 10);

    // Stylized pill capsule graphic + dosage bars on right
    ctx.fillStyle = '#24b47e';
    ctx.beginPath();
    ctx.roundRect(56, 36, 26, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1fa876';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(70, 36, 24, 12, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#7ba89b';
    ctx.fillRect(56, 56, 54, 5);
    ctx.fillRect(56, 66, 38, 4);
  });
}

export function getSecurityMonitorTexture(): THREE.CanvasTexture {
  return makeTex('security_monitor', 256, 160, (ctx, w, h) => {
    // Deep emerald-cyan CRT security feed background
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.65);
    grad.addColorStop(0, '#104a42');
    grad.addColorStop(1, '#051f1e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 4-camera CCTV quad divider grid
    ctx.strokeStyle = 'rgba(110, 255, 220, 0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.beginPath();
    ctx.moveTo(w / 2, 4);
    ctx.lineTo(w / 2, h - 4);
    ctx.moveTo(4, h / 2);
    ctx.lineTo(w - 4, h / 2);
    ctx.stroke();

    // Subtle rain street / doorway silhouettes inside the 4 camera panes
    ctx.fillStyle = 'rgba(92, 245, 200, 0.22)';
    ctx.fillRect(18, 36, 32, 34);
    ctx.fillRect(68, 28, 22, 42);
    ctx.fillRect(148, 30, 44, 40);
    ctx.fillRect(28, 104, 56, 36);
    ctx.fillRect(160, 98, 24, 42);
    ctx.beginPath();
    ctx.arc(172, 92, 10, 0, Math.PI * 2);
    ctx.fill();

    // Glowing REC dot + camera corner labels
    ctx.fillStyle = '#ff4d5a';
    ctx.beginPath();
    ctx.arc(18, 16, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#9effe2';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('CAM-01 DOOR', 28, 20);
    ctx.fillText('CAM-02 STRT', w / 2 + 10, 20);
    ctx.fillText('CAM-03 GATE', 12, h / 2 + 18);
    ctx.fillText('CAM-04 HALL', w / 2 + 10, h / 2 + 18);

    // Subtle CRT scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1.5);
    }
  });
}

export function getRadioDialTexture(): THREE.CanvasTexture {
  return makeTex('radio_dial', 256, 96, (ctx, w, h) => {
    // Glowing emerald backlit shortwave receiver scale
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0d3d29');
    grad.addColorStop(0.5, '#196e46');
    grad.addColorStop(1, '#0c3322');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Glowing horizontal frequency band lines
    ctx.strokeStyle = 'rgba(135, 255, 185, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 34);
    ctx.lineTo(w - 14, 34);
    ctx.moveTo(14, 62);
    ctx.lineTo(w - 14, 62);
    ctx.stroke();

    // Frequency graduation ticks
    for (let x = 18; x <= w - 18; x += 10) {
      const major = (x - 18) % 30 === 0;
      ctx.fillStyle = major ? '#c4ffdc' : 'rgba(140, 255, 190, 0.65)';
      ctx.fillRect(x, major ? 20 : 26, 2, major ? 16 : 9);
      ctx.fillRect(x, 62, 2, major ? 14 : 8);
    }

    // Glowing amber tuning needle
    ctx.fillStyle = '#ff9d3b';
    ctx.fillRect(w * 0.62, 10, 4, h - 20);

    // Mini band text
    ctx.fillStyle = '#d4ffe6';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('SW1  5.8   7.2   9.6  12.4 MHz', 18, 52);
  });
}
