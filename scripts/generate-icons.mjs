import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icons');

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distance to a rounded rectangle centered at (0.5, 0.5)
function sdRoundedBox(px, py, halfW, halfH, radius) {
  const dx = Math.abs(px - 0.5) - halfW + radius;
  const dy = Math.abs(py - 0.5) - halfH + radius;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - radius;
}

// Distance from point (px, py) to segment (ax, ay)-(bx, by)
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const cx = ax + t * vx;
  const cy = ay + t * vy;
  return Math.hypot(px - cx, py - cy);
}

// Colors aligned with Hyeonse Design System (#1d4ed8 primary blue, #faf9f6 warm paper)
const BG_TOP = [0x1d, 0x4e, 0xd8];
const BG_BOT = [0x1e, 0x3a, 0x8a];
const BORDER = [0x17, 0x2e, 0x6e];
const PAPER = [0xfa, 0xf9, 0xf6];
const ACCENT_RING = [0x93, 0xc5, 0xfd];

function samplePixel(nx, ny, size) {
  // CWS recommends 16px margin on 128px (96x96 artwork); use tighter margin on 16px for crispness
  const pad = size >= 128 ? 0.125 : size >= 48 ? 0.08 : 0.04;
  const half = 0.5 - pad;
  const radius = half * 0.42;

  const dBox = sdRoundedBox(nx, ny, half, half, radius);
  if (dBox > 0) {
    return [0, 0, 0, 0];
  }

  // Subtle vertical gradient inside the QA badge
  const t = Math.max(0, Math.min(1, (ny - pad) / (1 - 2 * pad)));
  let r = BG_TOP[0] + (BG_BOT[0] - BG_TOP[0]) * t;
  let g = BG_TOP[1] + (BG_BOT[1] - BG_TOP[1]) * t;
  let b = BG_TOP[2] + (BG_BOT[2] - BG_TOP[2]) * t;

  // Crisp inner bevel/border on larger icons
  const borderWidth = size >= 48 ? 0.025 : 0;
  if (borderWidth > 0 && dBox > -borderWidth) {
    r = BORDER[0];
    g = BORDER[1];
    b = BORDER[2];
  }

  // Subtle geometric lens/ring arc around checkmark for 48px and 128px
  if (size >= 48) {
    const distCenter = Math.hypot(nx - 0.5, ny - 0.5);
    const ringRadius = half * 0.72;
    const ringThickness = 0.018;
    if (Math.abs(distCenter - ringRadius) <= ringThickness) {
      const alpha = 0.28;
      r = r * (1 - alpha) + ACCENT_RING[0] * alpha;
      g = g * (1 - alpha) + ACCENT_RING[1] * alpha;
      b = b * (1 - alpha) + ACCENT_RING[2] * alpha;
    }
  }

  // Bold geometric QA checkmark centered in the tile
  const scale = half / 0.375;
  const x1 = 0.5 - 0.165 * scale;
  const y1 = 0.5 + 0.015 * scale;
  const x2 = 0.5 - 0.045 * scale;
  const y2 = 0.5 + 0.135 * scale;
  const x3 = 0.5 + 0.175 * scale;
  const y3 = 0.5 - 0.125 * scale;
  const stroke = (size <= 16 ? 0.068 : 0.056) * scale;

  const dCheck = Math.min(
    distToSegment(nx, ny, x1, y1, x2, y2),
    distToSegment(nx, ny, x2, y2, x3, y3),
  );

  if (dCheck <= stroke) {
    return [PAPER[0], PAPER[1], PAPER[2], 255];
  }

  return [Math.round(r), Math.round(g), Math.round(b), 255];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4; // 4x4 SSAA
  const total = samples * samples;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let aSum = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const nx = (x + (sx + 0.5) / samples) / size;
          const ny = (y + (sy + 0.5) / samples) / size;
          const [sr, sg, sb, sa] = samplePixel(nx, ny, size);
          const wf = sa / 255;
          rSum += sr * wf;
          gSum += sg * wf;
          bSum += sb * wf;
          aSum += sa;
        }
      }

      const idx = (y * size + x) * 4;
      const avgA = aSum / total;
      if (avgA > 0) {
        const wTotal = aSum / 255;
        rgba[idx] = Math.round(rSum / wTotal);
        rgba[idx + 1] = Math.round(gSum / wTotal);
        rgba[idx + 2] = Math.round(bSum / wTotal);
        rgba[idx + 3] = Math.round(avgA);
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return encodePngRgba(size, size, rgba);
}

await mkdir(outDir, { recursive: true });
for (const size of [16, 48, 128]) {
  const png = renderIcon(size);
  const filePath = join(outDir, `icon-${size}.png`);
  await writeFile(filePath, png);
  console.log(`Generated ${filePath} (${png.length} bytes)`);
}
