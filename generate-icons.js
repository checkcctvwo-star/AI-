/**
 * AI Grammar Tutor — Icon Generator
 * Uses only Node.js built-ins (zlib). No npm packages.
 * Produces: icon16.png, icon48.png, icon128.png
 */

const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const ICONS_DIR = path.join(__dirname, 'icons');

// ── PNG encoder ──────────────────────────────────────────────────────────────

function makePng(w, h, pixels /* Uint8Array, RGBA */) {
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    function u32(n) { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }
    const CRC_TABLE = (() => {
        const t = new Uint32Array(256);
        for (let i = 0; i < 256; i++) { let c = i; for (let j = 0; j < 8; j++)c = c & 1 ? 0xedb88320 ^ (c >>> 1) : (c >>> 1); t[i] = c; }
        return t;
    })();
    function crc(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 0); return (c ^ 0xffffffff) >>> 0; }
    function chunk(tag, data) {
        const t = Buffer.from(tag); const d = Buffer.from(data);
        const cv = u32(crc(Buffer.concat([t, d])));
        return Buffer.concat([u32(d.length), t, d, cv]);
    }

    // IHDR: 8-bit RGB
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 2; // RGB

    // Raw scanlines (filter 0 = None)
    const raw = Buffer.alloc(h * (1 + w * 3));
    for (let y = 0; y < h; y++) {
        raw[y * (1 + w * 3)] = 0;
        for (let x = 0; x < w; x++) {
            const pi = (y * w + x) * 4, ri = y * (1 + w * 3) + 1 + x * 3;
            raw[ri] = pixels[pi]; raw[ri + 1] = pixels[pi + 1]; raw[ri + 2] = pixels[pi + 2];
        }
    }

    return Buffer.concat([
        sig,
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0))
    ]);
}

// ── Icon drawing ─────────────────────────────────────────────────────────────

function drawIcon(size) {
    const px = new Uint8Array(size * size * 4).fill(255); // white bg

    const s = size;

    function setRGB(x, y, r, g, b) {
        x = Math.round(x); y = Math.round(y);
        if (x < 0 || x >= s || y < 0 || y >= s) return;
        const i = (y * s + x) * 4;
        px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    }

    function fillRect(x, y, w, h, r, g, b) {
        for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) setRGB(x + dx, y + dy, r, g, b);
    }

    // Rounded rect background with gradient
    const radius = s * 0.18;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        // Check inside rounded rect
        const cx = Math.max(radius, Math.min(s - 1 - radius, x));
        const cy2 = Math.max(radius, Math.min(s - 1 - radius, y));
        if ((x - cx) ** 2 + (y - cy2) ** 2 > radius * radius) continue;
        // Linear gradient #7c5cfc → #6366f1
        const t = (x + y) / (2 * (s - 1));
        setRGB(x, y,
            Math.round(124 + (99 - 124) * t),
            Math.round(92 + (102 - 92) * t),
            Math.round(252 + (241 - 252) * t)
        );
    }

    if (size <= 16) {
        // For 16px, just draw a simple "A" bar and "I" using pixel shapes
        // White "AI" text area in center
        const m = 3, h2 = size - 6;
        // A - left edge vertical
        fillRect(m, m, 2, h2, 255, 255, 255);
        // A - right edge vertical
        fillRect(m + 6, m, 2, h2, 255, 255, 255);
        // A - top bar
        fillRect(m, m, 8, 2, 255, 255, 255);
        // A - mid bar
        fillRect(m, m + Math.floor(h2 / 2), 8, 2, 255, 255, 255);
        // I
        const ix = m + 10;
        fillRect(ix, m, 3, h2, 255, 255, 255);
        return makePng(size, size, px);
    }

    // For 48px and 128px — use scale factor
    const sc = s / 128;

    function fRect(x, y, w, h) { // white fill
        fillRect(
            Math.round(x * sc), Math.round(y * sc),
            Math.max(1, Math.round(w * sc)), Math.max(1, Math.round(h * sc)),
            255, 255, 255
        );
    }

    // === Letter "A" (left half of icon) ===
    // Based on a 56×72 glyph centered at x=18..74, y=28..100

    // Left leg: column x=18..24, tapers from x=46 at top to x=18 at bottom
    const AX0 = 18, AX1 = 74;   // left / right extremes at bottom
    const AXC = (AX0 + AX1) / 2;    // 46 = x-center at top
    const AY0 = 28, AY1 = 100;  // top / bottom y
    const ATH = 11;              // stroke thickness

    const steps = 80;
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y2 = AY0 + (AY1 - AY0) * t;
        // Left leg x: goes from AXC (t=0) to AX0 (t=1)
        const lx = AXC - (AXC - AX0) * t;
        fRect(lx, y2, ATH, 2);
        // Right leg x: goes from AXC (t=0) to AX1-ATH (t=1)
        const rx = AXC + (AX1 - ATH - AXC) * t;
        fRect(rx, y2, ATH, 2);
    }

    // Crossbar at ~48% down
    const crossY = AY0 + (AY1 - AY0) * 0.48;
    const crossLX = AXC - (AXC - AX0) * 0.48 + ATH;
    const crossRX = AXC + (AX1 - ATH - AXC) * 0.48;
    fRect(crossLX, crossY, crossRX - crossLX, 9);

    // === Letter "I" (right half of icon) ===
    const IXL = 82, IXR = 112, IYT = 28, IYB = 100, IST = 11, ISER = 11;
    const IMX = (IXL + IXR) / 2;

    // Top serif
    fRect(IXL, IYT, IXR - IXL, ISER);
    // Stem
    fRect(IMX - IST / 2, IYT, IST, IYB - IYT);
    // Bottom serif
    fRect(IXL, IYB - ISER, IXR - IXL, ISER);

    return makePng(size, size, px);
}

// ── Write files ───────────────────────────────────────────────────────────────

if (!fs.existsSync(ICONS_DIR)) fs.mkdirSync(ICONS_DIR, { recursive: true });

for (const size of [128, 48, 16]) {
    const buf = drawIcon(size);
    const out = path.join(ICONS_DIR, `icon${size}.png`);
    fs.writeFileSync(out, buf);
    console.log(`✅  icon${size}.png  (${buf.length} bytes)`);
}
console.log('\nDone!');
