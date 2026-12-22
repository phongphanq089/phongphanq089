import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as si from 'simple-icons';
import sharp from 'sharp';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);
const fontDir = path.join(path.dirname(require.resolve('@fontsource/jetbrains-mono/package.json')), 'files');

let font400Cache = null;
let font700Cache = null;

async function loadBaseFonts() {
  if (!font400Cache) {
    font400Cache = await fs.readFile(path.join(fontDir, 'jetbrains-mono-latin-400-normal.woff2'));
    font700Cache = await fs.readFile(path.join(fontDir, 'jetbrains-mono-latin-700-normal.woff2'));
  }
  return { font400: font400Cache, font700: font700Cache };
}

/**
 * Subset JetBrains Mono (400 & 700) to only the unique characters used in a card.
 * Returns CSS @font-face rules with inline base64 woff2 data URIs.
 */
export async function buildEmbeddedFontCss(textContent) {
  const { font400, font700 } = await loadBaseFonts();
  const uniqueChars = [...new Set((textContent + ' 0123456789.-:>/()->').split(''))].join('');

  const [sub400, sub700] = await Promise.all([
    subsetFont(font400, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(font700, uniqueChars, { targetFormat: 'woff2' }),
  ]);

  const b64400 = Buffer.from(sub400).toString('base64');
  const b64700 = Buffer.from(sub700).toString('base64');

  return `
@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;font-display:swap;src:url(data:font/woff2;base64,${b64400}) format('woff2');}
@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;font-display:swap;src:url(data:font/woff2;base64,${b64700}) format('woff2');}`;
}

/**
 * Custom crisp line icons for brands/symbols absent from simple-icons.
 */
const CUSTOM_ICONS = {
  playwright: {
    type: 'stroke',
    body: '<path d="M5 6.5c2.2 1.2 4.8 1.2 7 0v5.5c0 3.2-1.8 5.6-3.5 6.5C6.8 17.6 5 15.2 5 12V6.5z"/><path d="M12.5 5.2c2.1 1.1 4.4 1.1 6.5 0v5.2c0 3-1.6 5.2-3.25 6.1-.9-.5-1.7-1.2-2.25-2.1"/><circle cx="7.5" cy="10.2" r="0.6" fill="currentColor" stroke="none"/><circle cx="10" cy="10.2" r="0.6" fill="currentColor" stroke="none"/><path d="M7.1 13.4c.8.8 2 .8 2.8 0"/><circle cx="15" cy="9" r="0.6" fill="currentColor" stroke="none"/><circle cx="17.2" cy="9" r="0.6" fill="currentColor" stroke="none"/>',
  },
  linkedin: {
    type: 'stroke',
    body: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10v7"/><path d="M8 7.2v.1"/><path d="M12 17v-7"/><path d="M12 12.2c0-1.5 1.2-2.4 2.5-2.4s2.5.9 2.5 2.4V17"/>',
  },
  globe: {
    type: 'stroke',
    body: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/>',
  },
  mail: {
    type: 'stroke',
    body: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  },
  zustand: {
    type: 'stroke',
    body: '<circle cx="8" cy="7.5" r="2.2"/><circle cx="16" cy="7.5" r="2.2"/><ellipse cx="12" cy="13.5" rx="6.8" ry="5.8"/><circle cx="9.6" cy="12.2" r="0.7" fill="currentColor" stroke="none"/><circle cx="14.4" cy="12.2" r="0.7" fill="currentColor" stroke="none"/><path d="M10.4 15.2c.9.9 2.3.9 3.2 0"/>',
  },
  motion: {
    type: 'stroke',
    body: '<path d="M4 17 8.5 7l2.5 5.5L13.5 7 16 12.5 20 7"/><path d="M16 17l4-5"/>',
  },
  reactnavigation: {
    type: 'stroke',
    body: '<polygon points="12 3 19.8 7.5 19.8 16.5 12 21 4.2 16.5 4.2 7.5"/><polygon points="12 7.5 15.8 12 12 16.5 8.2 12"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  },
};

export function getIconSvgMarkup(slug, size = 24, color = 'currentColor') {
  const key = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1).toLowerCase();
  const siIcon = si[key] || (slug === 'nextdotjs' ? si.siNextdotjs : null) || (slug === 'nodedotjs' ? si.siNodedotjs : null);

  if (siIcon && siIcon.path) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${color}"><path d="${siIcon.path}"/></svg>`;
  }

  const custom = CUSTOM_ICONS[slug.toLowerCase()];
  if (custom) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${custom.body}</svg>`;
  }

  // Fallback minimal square node icon
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1" fill="${color}"/></svg>`;
}

/**
 * 5x7 bitmap pixel font for header short name (uppercase A-Z, 0-9, space, -).
 */
export const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
};

/**
 * Generates a 40x40 matrix of shade indices (0..6).
 * If avatar.path points to an existing image file, reads & crops it with sharp.
 * Otherwise draws the clean pixel-grid PP monogram tile matching Phong Phan's brand.
 */
export async function loadSignatureDataUri(relPath, projectRoot, hexColor = '#FFFFFF') {
  if (!relPath) return null;
  const absPath = path.resolve(projectRoot, relPath);
  try {
    await fs.access(absPath);
    const cleanHex = hexColor.replace('#', '');
    const r = parseInt(cleanHex.slice(0, 2), 16) || 255;
    const g = parseInt(cleanHex.slice(2, 4), 16) || 255;
    const b = parseInt(cleanHex.slice(4, 6), 16) || 255;
    const { data, info } = await sharp(absPath)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const tinted = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i += 4) {
      tinted[i] = r;
      tinted[i + 1] = g;
      tinted[i + 2] = b;
      tinted[i + 3] = data[i + 3];
    }
    const pngBuf = await sharp(tinted, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();

    return {
      uri: `data:image/png;base64,${pngBuf.toString('base64')}`,
      width: info.width,
      height: info.height,
    };
  } catch {
    return null;
  }
}

export async function buildPortraitMatrix(config, projectRoot) {
  const SIZE = 40;
  const relPath = config.avatar?.path?.trim();
  if (relPath) {
    const absPath = path.resolve(projectRoot, relPath);
    try {
      await fs.access(absPath);
      let img = sharp(absPath).rotate();
      const meta = await img.metadata();
      const crop = config.avatar?.crop;
      if (crop && meta.width && meta.height) {
        const minSide = Math.min(meta.width, meta.height);
        const box = Math.max(40, Math.round(minSide * (crop.size ?? 1)));
        const cx = Math.round(meta.width * (crop.cx ?? 0.5));
        const cy = Math.round(meta.height * (crop.cy ?? 0.5));
        const left = Math.max(0, Math.min(meta.width - box, cx - Math.round(box / 2)));
        const top = Math.max(0, Math.min(meta.height - box, cy - Math.round(box / 2)));
        img = img.extract({ left, top, width: box, height: box });
      }
      const { data } = await img
        .resize(SIZE, SIZE, { fit: 'cover', position: 'attention' })
        .grayscale()
        .normalise()
        .linear(1.2, -20)
        .raw()
        .toBuffer({ resolveWithObject: true });

      const matrix = [];
      for (let y = 0; y < SIZE; y++) {
        const row = [];
        for (let x = 0; x < SIZE; x++) {
          const lum = data[y * SIZE + x]; // 0 (dark) .. 255 (bright)
          // Map dark -> 6, bright -> 0 (natural for light mode; inverted for dark mode in renderHeader)
          let level = Math.round(((255 - lum) / 255) * 6);
          if (level < 0) level = 0;
          if (level > 6) level = 6;
          row.push(level);
        }
        matrix.push(row);
      }
      return { matrix, isPhoto: true };
    } catch {
      console.warn(`[render] Could not read avatar at "${relPath}", falling back to monogram grid.`);
    }
  }

  // Stylish rounded-square PP brand mark rendered on a 40x40 grid (7 shades)
  const matrix = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  const P_BITMAP = [
    '11111100',
    '11111110',
    '11000110',
    '11000110',
    '11111110',
    '11111100',
    '11000000',
    '11000000',
    '11000000',
  ];

  // Outer blueprint crosshair rings faintly etched in shade 1
  const cx = 19.5;
  const cy = 19.5;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      // Rounded square tile: [5..34] with corner radius 6
      const inBoxX = x >= 5 && x <= 34;
      const inBoxY = y >= 5 && y <= 34;
      let insideTile = false;
      if (inBoxX && inBoxY) {
        const rx = Math.max(0, Math.abs(dx) - 8.5);
        const ry = Math.max(0, Math.abs(dy) - 8.5);
        insideTile = Math.hypot(rx, ry) <= 6.2;
      }

      if (insideTile) {
        // Subtle directional shading across the blue tile (shades 3..5)
        const diag = (x + y) / (SIZE * 2);
        let shade = diag < 0.4 ? 5 : diag < 0.72 ? 4 : 3;
        // Edge highlight bevel
        if (x === 5 || y === 5 || dist > 16.4) shade = Math.min(6, shade + 1);
        matrix[y][x] = shade;
      } else if (Math.abs(dist - 17.8) < 0.55 || (y === 19 && (x < 5 || x > 34)) || (x === 19 && (y < 5 || y > 34))) {
        matrix[y][x] = 1;
      }
    }
  }

  // Stamp crisp "PP" letters centered inside the tile using shade 0 (cutout) + bright outline
  const scale = 2;
  const startX1 = 8;
  const startX2 = 20;
  const startY = 11;
  for (let r = 0; r < P_BITMAP.length; r++) {
    for (let c = 0; c < P_BITMAP[r].length; c++) {
      if (P_BITMAP[r][c] === '1') {
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const y = startY + r * scale + sy;
            const x1 = startX1 + c * scale + sx;
            const x2 = startX2 + c * scale + sx;
            if (matrix[y]?.[x1] !== undefined) matrix[y][x1] = 0;
            if (matrix[y]?.[x2] !== undefined) matrix[y][x2] = 0;
          }
        }
      }
    }
  }

  return { matrix, isPhoto: false };
}
