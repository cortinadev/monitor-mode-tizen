// Generates app/public/icon.png: a 512x512 RGB PNG (a monitor with an HDMI port glyph).
// No dependencies. The PNG is committed; rerun only to change the design:
//   node scripts/generate-icon.mjs
// 512x512 RGB is an assumption: Samsung documents 512x423 for store artwork, not for the
// packaged icon. Check how the launcher renders it on the real TV.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const SIZE = 512;
const SUPERSAMPLE = 4; // 4x4 samples per pixel for anti-aliased edges.

const BACKGROUND = [16, 19, 23];
const FRAME = [228, 231, 235];
const ACCENT = [76, 141, 246];

/** Whether (x, y) lies inside a rounded rectangle, in pixel coordinates. */
function inRoundedRect(x, y, left, top, right, bottom, radius) {
  if (x < left || x > right || y < top || y > bottom) return false;
  const cx = Math.min(Math.max(x, left + radius), right - radius);
  const cy = Math.min(Math.max(y, top + radius), bottom - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

/** Point in convex polygon given clockwise vertices (screen coordinates, y down). */
function inConvexPolygon(x, y, points) {
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    if ((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1) < 0) return false;
  }
  return true;
}

// HDMI connector outline: a wide port with chamfered lower corners, centred in the screen.
const PORT_OUTER = [[181, 212], [331, 212], [331, 238], [309, 260], [203, 260], [181, 238]];
const PORT_INNER = [[192, 223], [320, 223], [320, 234], [305, 249], [207, 249], [192, 234]];

/** Colour of one sample, painted back to front. */
function sample(x, y) {
  let colour = BACKGROUND;
  // Monitor frame: outer rounded rectangle minus the screen.
  if (inRoundedRect(x, y, 88, 112, 424, 352, 24) && !inRoundedRect(x, y, 108, 132, 404, 332, 8)) {
    colour = FRAME;
  }
  // Stand: neck and base.
  if (inRoundedRect(x, y, 240, 352, 272, 396, 0) || inRoundedRect(x, y, 180, 390, 332, 410, 10)) {
    colour = FRAME;
  }
  if (inConvexPolygon(x, y, PORT_OUTER) && !inConvexPolygon(x, y, PORT_INNER)) {
    colour = ACCENT;
  }
  // Contact strip inside the port.
  if (inRoundedRect(x, y, 214, 232, 298, 240, 3)) {
    colour = ACCENT;
  }
  return colour;
}

const stride = SIZE * 3 + 1; // One filter byte per scanline.
const raw = Buffer.alloc(stride * SIZE);
const samples = SUPERSAMPLE * SUPERSAMPLE;
for (let py = 0; py < SIZE; py++) {
  raw[py * stride] = 0; // Filter type: none.
  for (let px = 0; px < SIZE; px++) {
    const sum = [0, 0, 0];
    for (let sy = 0; sy < SUPERSAMPLE; sy++) {
      for (let sx = 0; sx < SUPERSAMPLE; sx++) {
        const c = sample(px + (sx + 0.5) / SUPERSAMPLE, py + (sy + 0.5) / SUPERSAMPLE);
        sum[0] += c[0];
        sum[1] += c[1];
        sum[2] += c[2];
      }
    }
    const offset = py * stride + 1 + px * 3;
    raw[offset] = Math.round(sum[0] / samples);
    raw[offset + 1] = Math.round(sum[1] / samples);
    raw[offset + 2] = Math.round(sum[2] / samples);
  }
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8; // Bit depth.
header[9] = 2; // Colour type: truecolour RGB, no alpha.

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = resolve(import.meta.dirname, '..', 'app', 'public', 'icon.png');
writeFileSync(out, png);
console.log(`Wrote ${out} (${String(png.length)} bytes)`);
