import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  buildEmbeddedFontCss,
  getIconSvgMarkup,
  PIXEL_FONT_5X7,
  buildPortraitMatrix,
  loadSignatureDataUri,
} from './lib/assets.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(ROOT, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');

const LOOP_SECONDS = 12;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 7);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapText(text, maxChars) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if (!line) line = w;
    else if ((line + ' ' + w).length <= maxChars) line += ' ' + w;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function formatNum(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function buildSampleData(username) {
  const rng = mulberry32(20261222);
  const today = new Date('2026-12-22T00:00:00Z');
  const days = [];
  const totalDays = 371; // 53 weeks * 7

  for (let i = totalDays - 1; i >= 0; i--) {
    const dt = new Date(today.getTime() - i * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    const dow = dt.getUTCDay();
    const isStreakWindow = i >= 120 && i <= 140; // crisp 21-day longest streak
    const isCurrentWindow = i <= 6; // 7-day current streak
    let count = 0;
    let level = 0;

    if (isStreakWindow) {
      count = 2 + Math.floor(rng() * 8);
    } else if (isCurrentWindow) {
      count = 1 + Math.floor(rng() * 6);
    } else {
      const activeProb = dow === 0 || dow === 6 ? 0.38 : 0.68;
      if (rng() < activeProb) {
        count = 1 + Math.floor(Math.pow(rng(), 1.6) * 10);
      }
    }

    if (count === 0) level = 0;
    else if (count <= 2) level = 1;
    else if (count <= 4) level = 2;
    else if (count <= 7) level = 3;
    else level = 4;

    days.push({ date: iso, count, level });
  }

  const weeks = [];
  for (let w = 0; w < 53; w++) {
    weeks.push(days.slice(w * 7, w * 7 + 7));
  }

  const totalContributions = days.reduce((s, d) => s + d.count, 0);

  let longest = { count: 0, start: null, end: null };
  let run = { count: 0, start: null, end: null };
  for (const d of days) {
    if (d.count > 0) {
      if (run.count === 0) run.start = d.date;
      run.count += 1;
      run.end = d.date;
      if (run.count > longest.count) longest = { ...run };
    } else {
      run = { count: 0, start: null, end: null };
    }
  }

  let current = { count: 0, start: null, end: null };
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) {
      if (!current.end) current.end = days[i].date;
      current.start = days[i].date;
      current.count += 1;
    } else break;
  }

  return {
    isSample: true,
    username,
    followers: 42,
    stats: {
      commits: 842,
      pullRequests: 64,
      issues: 28,
      stars: 136,
      repos: 24,
    },
    languages: [
      { name: 'TypeScript', percent: 48, color: '#3178C6' },
      { name: 'React / TSX', percent: 24, color: '#1D5CFF' },
      { name: 'CSS / Tailwind', percent: 15, color: '#38BDF8' },
      { name: 'JavaScript', percent: 8, color: '#F7DF1E' },
      { name: 'HTML', percent: 5, color: '#E34F26' },
    ],
    calendar: {
      totalContributions,
      weeks,
      days,
      streaks: { current, longest },
    },
  };
}

function allocate100Squares(languages) {
  const top = languages.slice(0, 5);
  const sumPct = top.reduce((s, l) => s + l.percent, 0) || 1;
  const scaled = top.map((l) => {
    const exact = (l.percent / sumPct) * 100;
    const base = Math.floor(exact);
    return { ...l, exact, cells: base, rem: exact - base };
  });
  let used = scaled.reduce((s, l) => s + l.cells, 0);
  const sortedByRem = [...scaled].sort((a, b) => b.rem - a.rem);
  let i = 0;
  while (used < 100 && sortedByRem.length > 0) {
    sortedByRem[i % sortedByRem.length].cells += 1;
    used += 1;
    i += 1;
  }
  const flat = [];
  for (const l of scaled) {
    for (let k = 0; k < l.cells; k++) flat.push(l);
  }
  return { legend: scaled, cells: flat.slice(0, 100) };
}

function sampleBadgeSvg(x, y, theme) {
  return `
  <g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="92" height="22" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    <rect x="7" y="7" width="8" height="8" rx="2" fill="${theme.accent}"/>
    <text x="20" y="15" font-size="10" font-weight="700" fill="${theme.muted}">Sample data</text>
  </g>`;
}

async function wrapSvg({ width, height, theme, title, textForFont, css, body }) {
  const fontCss = await buildEmbeddedFontCss(textForFont + ' ' + title);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>${fontCss}
    svg { font-family: 'JetBrains Mono', monospace; }
    text { font-family: 'JetBrains Mono', monospace; }
    ${css}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
      .sweep, .pre-noise { display: none !important; }
    }
  </style>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="14" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>
  ${body}
</svg>`;
}

// ---------------------------------------------------------------------------
// Card 0: Quote & Lotus Banner (1280 x 300)
// ---------------------------------------------------------------------------

async function renderBanner(config, theme, mode) {
  const W = 1280;
  const H = 300;
  const isDark = mode === 'dark';
  const lines = config.quote?.lines || [
    'Before you can be great, you must first be good.',
    'Before being good, you must accept being bad.',
    'And before being bad, you must allow yourself to start.',
  ];
  const author = config.quote?.author || config.fullName || 'Phong Phan';
  const textForFont = `“ ${lines.join(' ')} ${author}`;

  // Palette tuned specifically for the botanical lotus scene in dark & light themes
  const padDark = isDark ? '#1D3E2D' : '#3C6E52';
  const padMid = isDark ? '#2D5A40' : '#4E8666';
  const padLight = isDark ? '#447A5A' : '#6DA383';
  const padVein = isDark ? '#6EA380' : '#2D543D';
  const stemColor = isDark ? '#3E7352' : '#4A7C5E';
  const glowCenter = isDark ? '#E88AA8' : '#F2A3BE';
  const leafShadow = isDark ? '#06090F' : '#CBD7EA';
  const blueTop = isDark ? '#7EA6FF' : '#4A7DF7';
  const blueBot = isDark ? '#2E4E9E' : '#1E46B8';
  const whiteTop = isDark ? '#F5F7FA' : '#FFFFFF';
  const whiteBot = isDark ? '#AEB8C7' : '#CBD5E1';
  const firefly = isDark ? '#FFD87A' : '#D99B26';
  const sigColor = isDark ? '#F4F7FC' : '#0B132B';
  const quoteMarkColor = isDark ? theme.accent : theme.accent;
  const sigAsset = await loadSignatureDataUri(config.quote?.signature, ROOT, sigColor);
  const sigW = sigAsset ? Math.round((sigAsset.width / sigAsset.height) * 54) : 222;
  const sigH = 54;

  const quoteEls = lines
    .map(
      (ln, i) =>
        `<text class="q-line" style="animation-delay:${(0.12 + i * 0.16).toFixed(2)}s" x="96" y="${96 + i * 36}" font-size="19" font-style="italic" font-weight="400" letter-spacing="0.15" fill="${theme.text}">${esc(ln)}</text>`
    )
    .join('\n    ');

  const css = `
    .q-line {
      animation: qFade ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes qFade {
      0%, 2% { opacity: 0; transform: translateY(6px); }
      10%, 88% { opacity: 1; transform: translateY(0); }
      96%, 100% { opacity: 0; transform: translateY(6px); }
    }
    .sig-reveal {
      animation: sigFade ${LOOP_SECONDS}s cubic-bezier(0.25, 0.8, 0.25, 1) infinite both;
    }
    @keyframes sigFade {
      0%, 8% { opacity: 0; transform: translateX(-10px); }
      22%, 88% { opacity: 1; transform: translateX(0); }
      96%, 100% { opacity: 0; transform: translateX(-10px); }
    }
    .lotus-sway {
      transform-origin: 1068px 236px;
      animation: sway 6s ease-in-out infinite alternate;
    }
    @keyframes sway {
      0% { transform: rotate(-1.6deg); }
      100% { transform: rotate(1.6deg); }
    }
    .mini-bob {
      animation: bob 4.5s ease-in-out infinite alternate;
    }
    @keyframes bob {
      0% { transform: translateY(0px); }
      100% { transform: translateY(-3.5px); }
    }
    .firefly {
      animation: glow 3.6s ease-in-out infinite alternate;
    }
    @keyframes glow {
      0% { opacity: 0.22; transform: translateY(0px); }
      100% { opacity: 0.95; transform: translateY(-6px); }
    }
    .dew {
      animation: dewPulse 4s ease-in-out infinite alternate;
    }
    @keyframes dewPulse {
      0% { opacity: 0.65; }
      100% { opacity: 1; }
    }
  `;

  const body = `
  <defs>
    <radialGradient id="lotus-halo-${mode}" cx="50%" cy="45%" r="55%">
      <stop offset="0%" stop-color="${glowCenter}" stop-opacity="${isDark ? '0.16' : '0.20'}"/>
      <stop offset="55%" stop-color="${padMid}" stop-opacity="${isDark ? '0.08' : '0.06'}"/>
      <stop offset="100%" stop-color="${theme.card}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="petal-front-${mode}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#F6B8C9"/>
      <stop offset="55%" stop-color="#D97C98"/>
      <stop offset="100%" stop-color="#9A4260"/>
    </linearGradient>
    <linearGradient id="petal-mid-${mode}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#EBA3B9"/>
      <stop offset="65%" stop-color="#B95D7A"/>
      <stop offset="100%" stop-color="#742C45"/>
    </linearGradient>
    <linearGradient id="petal-back-${mode}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#D188A0"/>
      <stop offset="100%" stop-color="#5E2339"/>
    </linearGradient>
    <linearGradient id="blue-petal-${mode}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${blueTop}"/>
      <stop offset="100%" stop-color="${blueBot}"/>
    </linearGradient>
    <linearGradient id="white-petal-${mode}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${whiteTop}"/>
      <stop offset="100%" stop-color="${whiteBot}"/>
    </linearGradient>
    <radialGradient id="pad-grad-${mode}" cx="35%" cy="30%" r="75%">
      <stop offset="0%" stop-color="${padLight}"/>
      <stop offset="55%" stop-color="${padMid}"/>
      <stop offset="100%" stop-color="${padDark}"/>
    </radialGradient>
    <linearGradient id="subtle-grid-fade-${mode}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.06"/>
      <stop offset="40%" stop-color="${theme.accent}" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <!-- Subtle atmospheric wash -->
  <ellipse cx="1058" cy="152" rx="220" ry="140" fill="url(#lotus-halo-${mode})"/>
  <rect x="2" y="2" width="380" height="${H - 4}" rx="12" fill="url(#subtle-grid-fade-${mode})"/>

  <!-- Tiny pixel squares bridging to the contribution-graph language -->
  <g opacity="${isDark ? '0.55' : '0.45'}">
    <rect x="44" y="28" width="8" height="8" rx="2" fill="${theme.squares[2]}"/>
    <rect x="56" y="28" width="8" height="8" rx="2" fill="${theme.squares[4]}"/>
    <rect x="68" y="28" width="8" height="8" rx="2" fill="${theme.squares[1]}"/>
  </g>

  <!-- Left: Opening quote mark + poetic quote -->
  <text x="54" y="106" font-size="60" font-weight="700" font-style="italic" fill="${quoteMarkColor}" opacity="${isDark ? '0.8' : '0.7'}">“</text>
  ${quoteEls}

  <!-- Handwritten signature: Phong Phan -->
  ${
    sigAsset
      ? `<image class="sig-reveal" x="92" y="200" width="${sigW}" height="${sigH}" href="${sigAsset.uri}" preserveAspectRatio="xMinYMid meet"/>`
      : `<text class="sig-reveal" x="96" y="238" font-size="22" font-style="italic" font-weight="700" fill="${sigColor}">${esc(author)}</text>`
  }
  <text x="96" y="274" font-size="11" letter-spacing="1.4" fill="${theme.muted}" opacity="0.75">MINDSET · @${esc(config.username)}</text>

  <!-- Right: Botanical Lotus Scene -->
  <g transform="translate(0, 0)">
    <!-- Soft water shadow reflections -->
    <ellipse cx="998" cy="264" rx="56" ry="13" fill="${leafShadow}" opacity="0.55"/>
    <ellipse cx="1116" cy="266" rx="52" ry="12" fill="${leafShadow}" opacity="0.55"/>

    <!-- Back tall stem & lotus leaf pad -->
    <path d="M 1002 198 C 1000 152, 998 112, 996 72" stroke="${stemColor}" stroke-width="4.2" stroke-linecap="round" fill="none"/>
    <ellipse cx="996" cy="54" rx="44" ry="20" fill="url(#pad-grad-${mode})" stroke="${padVein}" stroke-width="0.7" opacity="0.92"/>
    <g stroke="${padVein}" stroke-width="0.7" opacity="0.55">
      <line x1="996" y1="54" x2="958" y2="52"/>
      <line x1="996" y1="54" x2="966" y2="41"/>
      <line x1="996" y1="54" x2="996" y2="35"/>
      <line x1="996" y1="54" x2="1026" y2="41"/>
      <line x1="996" y1="54" x2="1034" y2="52"/>
      <line x1="996" y1="54" x2="1022" y2="68"/>
      <line x1="996" y1="54" x2="972" y2="68"/>
    </g>

    <!-- Foreground left cleft lily pad -->
    <path d="M 978 214 L 892 214 A 86 29 0 1 1 898 225 Z" fill="url(#pad-grad-${mode})" stroke="${padVein}" stroke-width="0.8"/>
    <g stroke="${padVein}" stroke-width="0.7" opacity="0.5">
      <line x1="978" y1="214" x2="916" y2="196"/>
      <line x1="978" y1="214" x2="956" y2="187"/>
      <line x1="978" y1="214" x2="1008" y2="187"/>
      <line x1="978" y1="214" x2="1050" y2="198"/>
      <line x1="978" y1="214" x2="1062" y2="218"/>
      <line x1="978" y1="214" x2="1014" y2="240"/>
      <line x1="978" y1="214" x2="942" y2="239"/>
    </g>
    <!-- Dewdrop shimmering on left pad -->
    <circle class="dew" cx="980" cy="222" r="4" fill="#CFE8D9" opacity="0.88"/>
    <circle cx="978.8" cy="220.6" r="1.4" fill="#FFFFFF"/>

    <!-- Foreground right cleft lily pad -->
    <path d="M 1072 232 L 1018 232 A 56 20 0 1 1 1022 240 Z" fill="url(#pad-grad-${mode})" stroke="${padVein}" stroke-width="0.7"/>
    <g stroke="${padVein}" stroke-width="0.6" opacity="0.48">
      <line x1="1072" y1="232" x2="1032" y2="218"/>
      <line x1="1072" y1="232" x2="1072" y2="213"/>
      <line x1="1072" y1="232" x2="1114" y2="220"/>
      <line x1="1072" y1="232" x2="1122" y2="238"/>
      <line x1="1072" y1="232" x2="1068" y2="250"/>
    </g>

    <!-- Main blooming pink lotus (gently swaying) -->
    <g class="lotus-sway">
      <path d="M 1068 238 C 1068 198, 1068 172, 1068 148" stroke="${stemColor}" stroke-width="4.6" stroke-linecap="round" fill="none"/>
      <g transform="translate(1068, 134)">
        <!-- Back petals -->
        <path d="M 0 16 C -26 -14, -46 -32, -26 -54 C -10 -34, -4 -14, 0 16 Z" fill="url(#petal-back-${mode})"/>
        <path d="M 0 16 C 26 -14, 46 -32, 26 -54 C 10 -34, 4 -14, 0 16 Z" fill="url(#petal-back-${mode})"/>
        <!-- Side outer petals -->
        <path d="M 0 18 C -40 10, -68 -8, -60 -32 C -36 -22, -16 -6, 0 18 Z" fill="url(#petal-mid-${mode})"/>
        <path d="M 0 18 C 40 10, 68 -8, 60 -32 C 36 -22, 16 -6, 0 18 Z" fill="url(#petal-mid-${mode})"/>
        <!-- Inner glowing center -->
        <ellipse cx="0" cy="-6" rx="18" ry="12" fill="#B6C66A"/>
        <g fill="#F4D35E">
          <circle cx="-8" cy="-10" r="1.4"/><circle cx="-3" cy="-13" r="1.4"/><circle cx="3" cy="-13" r="1.4"/><circle cx="8" cy="-10" r="1.4"/>
          <circle cx="-11" cy="-5" r="1.2"/><circle cx="-5" cy="-7" r="1.3"/><circle cx="0" cy="-9" r="1.4"/><circle cx="5" cy="-7" r="1.3"/><circle cx="11" cy="-5" r="1.2"/>
        </g>
        <!-- Front layered petals -->
        <path d="M 0 20 C -26 6, -42 -14, -32 -42 C -14 -24, -6 -4, 0 20 Z" fill="url(#petal-front-${mode})"/>
        <path d="M 0 20 C 26 6, 42 -14, 32 -42 C 14 -24, 6 -4, 0 20 Z" fill="url(#petal-front-${mode})"/>
        <path d="M 0 22 C -18 4, -20 -26, 0 -58 C 20 -26, 18 4, 0 22 Z" fill="url(#petal-front-${mode})"/>
      </g>
    </g>

    <!-- Small royal-blue lotus (left) -->
    <g class="mini-bob" style="animation-delay:0.4s" transform="translate(888, 224)">
      <path d="M 0 8 C -18 2, -28 -8, -22 -18 C -10 -12, -4 -2, 0 8 Z" fill="url(#blue-petal-${mode})"/>
      <path d="M 0 8 C 18 2, 28 -8, 22 -18 C 10 -12, 4 -2, 0 8 Z" fill="url(#blue-petal-${mode})"/>
      <path d="M 0 9 C -10 -2, -10 -16, 0 -28 C 10 -16, 10 -2, 0 9 Z" fill="url(#blue-petal-${mode})"/>
      <circle cx="0" cy="0" r="3" fill="#E8F0A8"/>
    </g>

    <!-- Small pink lotus bud on right pad -->
    <g class="mini-bob" style="animation-delay:1.1s" transform="translate(1078, 218)">
      <path d="M 0 8 C -14 2, -20 -6, -15 -14 C -6 -9, -2 -2, 0 8 Z" fill="url(#petal-mid-${mode})"/>
      <path d="M 0 8 C 14 2, 20 -6, 15 -14 C 6 -9, 2 -2, 0 8 Z" fill="url(#petal-mid-${mode})"/>
      <path d="M 0 8 C -8 -2, -8 -12, 0 -22 C 8 -12, 8 -2, 0 8 Z" fill="url(#petal-front-${mode})"/>
      <circle cx="0" cy="0" r="2.6" fill="#E6D87A"/>
    </g>

    <!-- Small pearl-white lotus (right) -->
    <g class="mini-bob" style="animation-delay:1.8s" transform="translate(1162, 224)">
      <path d="M 0 8 C -17 2, -26 -8, -20 -18 C -9 -12, -4 -2, 0 8 Z" fill="url(#white-petal-${mode})"/>
      <path d="M 0 8 C 17 2, 26 -8, 20 -18 C 9 -12, 4 -2, 0 8 Z" fill="url(#white-petal-${mode})"/>
      <path d="M 0 9 C -10 -2, -10 -15, 0 -26 C 10 -15, 10 -2, 0 9 Z" fill="url(#white-petal-${mode})"/>
      <circle cx="0" cy="0" r="2.8" fill="#B9C97E"/>
    </g>

    <!-- Soft warm glowing fireflies -->
    <g fill="${firefly}">
      <circle class="firefly" style="animation-delay:0s" cx="956" cy="118" r="2.6"/>
      <circle class="firefly" style="animation-delay:0.8s" cx="1146" cy="136" r="2.1"/>
      <circle class="firefly" style="animation-delay:1.6s" cx="1028" cy="96" r="1.8"/>
      <circle class="firefly" style="animation-delay:2.2s" cx="1126" cy="84" r="1.6"/>
      <circle class="firefly" style="animation-delay:2.9s" cx="916" cy="164" r="1.7"/>
    </g>
  </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: `${author} — Quote Banner`,
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 1: Header (1280 x 420)
// ---------------------------------------------------------------------------

async function renderHeader(config, theme, mode, portrait) {
  const W = 1280;
  const H = 420;
  const isDark = mode === 'dark';

  // Left: 40x40 rounded-square portrait grid
  const pSize = 40;
  const cell = 7.2;
  const gap = 1.2;
  const step = cell + gap;
  const gridPx = pSize * step - gap;
  const px0 = 46;
  const py0 = Math.round((H - gridPx) / 2);

  const ramp = theme.portrait;
  const portraitRects = [];
  for (let y = 0; y < pSize; y++) {
    for (let x = 0; x < pSize; x++) {
      let level = portrait.matrix[y][x];
      if (isDark) {
        if (portrait.isPhoto) {
          // Flip shades in dark mode so highlights stay bright and shadows stay dark
          level = 6 - level;
        } else if (level === 0 && x >= 5 && x <= 34 && y >= 5 && y <= 34) {
          level = 6; // luminous PP core in dark mode
        }
      }
      if (portrait.isPhoto && config.avatar?.vignette) {
        // Soft radial fade towards the card's empty background (0) in both themes
        const dx = (x - 19.5) / 18.5;
        const dy = (y - 20.5) / 20.0;
        const r = Math.hypot(dx, dy);
        if (r > 0.72) {
          const t = Math.min(1, (r - 0.72) / 0.52);
          level = Math.round(level * (1 - t * t));
        }
      }
      if (level === 0) {
        portraitRects.push(
          `<rect x="${(px0 + x * step).toFixed(1)}" y="${(py0 + y * step).toFixed(1)}" width="${cell}" height="${cell}" rx="2" fill="${theme.squares[0]}" opacity="0.55"/>`
        );
      } else {
        const wave = ((x + y) / (pSize * 2)) * 1.4;
        portraitRects.push(
          `<rect class="p-sq" style="animation-delay:${wave.toFixed(2)}s" x="${(px0 + x * step).toFixed(1)}" y="${(py0 + y * step).toFixed(1)}" width="${cell}" height="${cell}" rx="2" fill="${ramp[level]}"/>`
        );
      }
    }
  }

  // Right: Architectural PP brand monogram showcase on precision engineering grid
  const panelX = 438;
  const panelY = 72;
  const panelW = 796;
  const panelH = 224;
  const gridStep = 18;
  const gridLineColor = isDark ? '#1B2842' : '#DDE6F5';
  const tickColor = isDark ? '#3D68C4' : '#7AA0F0';
  const logoFill = isDark ? '#F4F7FC' : '#0B132B';
  const logoAccentFill = isDark ? '#4D82FF' : '#0040FF';

  // Exact vector proportions from Phong Phan's geometric PP mark (viewBox 1000 x 500)
  // Using evenodd fill rule for crisp sharp-left / pill-right inner counters
  const outerPPath =
    'M 0 0 H 890 A 110 110 0 0 1 1000 110 V 114 A 110 110 0 0 1 890 224 H 224 V 500 H 0 Z ' +
    'M 262 74 H 834 A 28 28 0 0 1 862 102 A 28 28 0 0 1 834 130 H 262 Z';
  const innerPPath =
    'M 244 244 H 890 A 106 106 0 0 1 996 350 A 106 106 0 0 1 890 456 H 558 V 500 H 244 Z ' +
    'M 558 323 H 856 A 27 27 0 0 1 883 350 A 27 27 0 0 1 856 377 H 558 Z';

  const statusText = config.status || 'Open to select collaborations';
  const statusPillW = Math.max(180, statusText.length * 7.4 + 34);
  const badge = `@${config.username}  ·  ${config.location}`;
  const siteUrl = (config.links?.[0]?.handle || 'byphongphan.com').replace(/^https?:\/\//, '');
  const textForFont = `${config.fullName} ${config.role} ${config.location} ${statusText} ${badge} ${siteUrl} PP @·0123456789`;

  const css = `
    .p-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: pPop ${LOOP_SECONDS}s cubic-bezier(0.22,1,0.36,1) infinite both;
    }
    @keyframes pPop {
      0% { opacity: 0.15; transform: scale(0.35); }
      10%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0.15; transform: scale(0.35); }
    }
    .pp-outer {
      transform-box: fill-box;
      transform-origin: left center;
      animation: ppSlideOuter ${LOOP_SECONDS}s cubic-bezier(0.22,1,0.36,1) infinite both;
    }
    @keyframes ppSlideOuter {
      0%, 2% { opacity: 0; transform: translateX(-16px) scale(0.97); }
      12%, 86% { opacity: 1; transform: translateX(0) scale(1); }
      96%, 100% { opacity: 0; transform: translateX(-16px) scale(0.97); }
    }
    .pp-inner {
      transform-box: fill-box;
      transform-origin: right center;
      animation: ppSlideInner ${LOOP_SECONDS}s cubic-bezier(0.22,1,0.36,1) infinite both;
      animation-delay: 0.14s;
    }
    @keyframes ppSlideInner {
      0%, 2% { opacity: 0; transform: translateX(16px) scale(0.97); }
      14%, 86% { opacity: 1; transform: translateX(0) scale(1); }
      96%, 100% { opacity: 0; transform: translateX(16px) scale(0.97); }
    }
    .sweep {
      animation: sweepMove ${LOOP_SECONDS}s ease-in-out infinite;
    }
    @keyframes sweepMove {
      0%, 18% { transform: translateX(-260px); opacity: 0; }
      28% { opacity: 0.55; }
      48% { transform: translateX(${panelW + 260}px); opacity: 0; }
      100% { transform: translateX(${panelW + 260}px); opacity: 0; }
    }
    .pulse-dot {
      animation: dotPulse 2.4s ease-in-out infinite alternate;
    }
    @keyframes dotPulse {
      0% { opacity: 0.55; }
      100% { opacity: 1; }
    }
    .meta-fade {
      animation: mFade ${LOOP_SECONDS}s ease infinite both;
    }
    @keyframes mFade {
      0%, 6% { opacity: 0; transform: translateY(6px); }
      18%, 84% { opacity: 1; transform: translateY(0); }
      96%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    <defs>
      <pattern id="engGrid-${mode}" width="${gridStep}" height="${gridStep}" patternUnits="userSpaceOnUse">
        <path d="M ${gridStep} 0 L 0 0 0 ${gridStep}" fill="none" stroke="${gridLineColor}" stroke-width="0.9"/>
      </pattern>
      <radialGradient id="heroGlow-${mode}" cx="50%" cy="50%" r="60%">
        <stop offset="0%" stop-color="${theme.accent}" stop-opacity="${isDark ? '0.18' : '0.10'}"/>
        <stop offset="100%" stop-color="${theme.card}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="sweepGrad-${mode}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="${isDark ? '0.26' : '0.52'}"/>
        <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="ppInnerGrad-${mode}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${logoAccentFill}"/>
        <stop offset="100%" stop-color="${isDark ? '#1D5CFF' : '#002BB8'}"/>
      </linearGradient>
      <clipPath id="panelClip-${mode}">
        <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="12"/>
      </clipPath>
    </defs>

    <!-- Subtle divider between portrait and hero brand panel -->
    <line x1="406" y1="40" x2="406" y2="${H - 40}" stroke="${theme.border}" stroke-width="1" stroke-dasharray="4 6"/>

    <!-- Top handle & status pill -->
    <g class="meta-fade">
      <rect x="${panelX}" y="36" width="8" height="8" rx="2" fill="${theme.accent}"/>
      <text x="${panelX + 16}" y="44" font-size="13" font-weight="700" fill="${theme.muted}">${esc(badge)}</text>
      <rect x="${panelX + panelW - statusPillW}" y="27" width="${statusPillW}" height="26" rx="13" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <circle class="pulse-dot" cx="${panelX + panelW - statusPillW + 14}" cy="40" r="4" fill="${isDark ? '#38D996' : '#10B981'}"/>
      <text x="${panelX + panelW - statusPillW + 25}" y="44" font-size="11.5" font-weight="700" fill="${theme.text}">${esc(statusText)}</text>
    </g>

    <!-- Left 40x40 Portrait -->
    <g>${portraitRects.join('')}</g>

    <!-- Right Architectural PP Monogram Panel -->
    <g clip-path="url(#panelClip-${mode})">
      <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="12" fill="${isDark ? '#070B13' : '#EEF3FC'}"/>
      <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" fill="url(#engGrid-${mode})"/>
      <ellipse cx="${panelX + panelW / 2}" cy="${panelY + panelH / 2}" rx="340" ry="110" fill="url(#heroGlow-${mode})"/>

      <!-- Corner registration crosshairs -->
      <g stroke="${tickColor}" stroke-width="1.2" opacity="0.6">
        <path d="M ${panelX + 14} ${panelY + 22} h 12 M ${panelX + 20} ${panelY + 16} v 12"/>
        <path d="M ${panelX + panelW - 26} ${panelY + 22} h 12 M ${panelX + panelW - 20} ${panelY + 16} v 12"/>
        <path d="M ${panelX + 14} ${panelY + panelH - 22} h 12 M ${panelX + 20} ${panelY + panelH - 28} v 12"/>
        <path d="M ${panelX + panelW - 26} ${panelY + panelH - 22} h 12 M ${panelX + panelW - 20} ${panelY + panelH - 28} v 12"/>
      </g>

      <!-- Centered razor-sharp geometric PP mark -->
      <g transform="translate(${panelX + 216}, ${panelY + 21}) scale(0.364)">
        <path class="pp-outer" d="${outerPPath}" fill="${logoFill}" fill-rule="evenodd"/>
        <path class="pp-inner" d="${innerPPath}" fill="url(#ppInnerGrad-${mode})" fill-rule="evenodd"/>
      </g>

      <!-- Diagonal specular sheen sweep -->
      <rect class="sweep" x="${panelX}" y="${panelY - 20}" width="180" height="${panelH + 40}" transform="skewX(-18)" fill="url(#sweepGrad-${mode})"/>
    </g>
    <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="12" fill="none" stroke="${theme.border}" stroke-width="1.2"/>

    <!-- Name, Role & Website underneath -->
    <g class="meta-fade">
      <text x="${panelX}" y="338" font-size="28" font-weight="700" letter-spacing="-0.4" fill="${theme.text}">${esc(config.fullName)}</text>
      <text x="${panelX + panelW}" y="336" text-anchor="end" font-size="13" font-weight="700" fill="${theme.accent}">${esc(siteUrl)}</text>
      <line x1="${panelX}" y1="354" x2="${panelX + panelW}" y2="354" stroke="${theme.border}" stroke-width="1"/>
      <text x="${panelX}" y="378" font-size="15" font-weight="400" fill="${theme.muted}">${esc(config.role)}</text>
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: `${config.fullName} — ${config.role}`,
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 2: About (git log --graph) (1280 x auto)
// ---------------------------------------------------------------------------

function formatRelativeOrShortDate(iso) {
  if (!iso) return '';
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = Date.now();
  const diffDays = Math.floor((now - d.getTime()) / 86400000);
  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return '1d ago';
  if (diffDays < 30) return `${diffDays}d ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

async function renderAbout(config, data, theme) {
  const W = 1280;
  const liveCommits = Array.isArray(data?.recentCommits) && data.recentCommits.length > 0;
  const commits = liveCommits ? data.recentCommits.slice(0, 4) : (config.about || []);
  const rowH = 52;
  const topY = 82;
  const H = topY + commits.length * rowH + 30;
  const lineH = Math.max(0, (commits.length - 1) * rowH);
  const headingRight = liveCommits ? 'RECENT COMMITS' : 'ABOUT';

  let textForFont = `$ git log --graph --oneline --decorate main (HEAD -> main) ${headingRight}`;
  const rows = commits.map((c, i) => {
    const hash = c.sha ? c.sha.slice(0, 7) : shortHash(`${c.message}:${c.date}`);
    const y = topY + i * rowH + 22;
    const isHead = i === 0;
    const delay = 0.25 + i * 0.28;
    const dateLabel = liveCommits
      ? `${c.repo ? c.repo + ' · ' : ''}${formatRelativeOrShortDate(c.date)}`
      : c.date;
    const maxMsgLen = liveCommits ? (isHead ? 54 : 68) : 78;
    const msg = c.message.length > maxMsgLen ? c.message.slice(0, maxMsgLen - 1).trimEnd() + '…' : c.message;
    textForFont += ` ${hash} ${msg} ${dateLabel}`;
    return `
    <g class="commit-row" style="animation-delay:${delay.toFixed(2)}s">
      <rect x="52" y="${y - 12}" width="16" height="16" rx="4" fill="${isHead ? theme.accent : theme.squares[3]}" stroke="${theme.card}" stroke-width="2"/>
      ${isHead ? `<rect x="56" y="${y - 8}" width="8" height="8" rx="2" fill="${theme.card}"/>` : ''}
      <text x="92" y="${y}" font-size="15" font-weight="700" fill="${theme.accent}">${esc(hash)}</text>
      ${isHead ? `<text x="172" y="${y}" font-size="14" font-weight="700" fill="${theme.squares[4]}">(HEAD -&gt; main)</text>` : ''}
      <text x="${isHead ? 314 : 172}" y="${y}" font-size="15" font-weight="400" fill="${theme.text}">${esc(msg)}</text>
      <text x="${W - 44}" y="${y}" text-anchor="end" font-size="13" font-weight="400" fill="${theme.muted}">${esc(dateLabel)}</text>
    </g>`;
  });

  const css = `
    .branch-line {
      stroke-dasharray: ${lineH + 10};
      stroke-dashoffset: ${lineH + 10};
      animation: drawLine ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes drawLine {
      0%, 2% { stroke-dashoffset: ${lineH + 10}; }
      22%, 85% { stroke-dashoffset: 0; }
      95%, 100% { stroke-dashoffset: ${lineH + 10}; }
    }
    .commit-row {
      animation: rowIn ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes rowIn {
      0%, 4% { opacity: 0; transform: translateX(-8px); }
      14%, 85% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  const body = `
    <text x="44" y="42" font-size="14" font-weight="700" fill="${theme.accent}">$ git log --graph --oneline --decorate</text>
    <text x="${W - 44}" y="42" text-anchor="end" font-size="12" font-weight="400" fill="${theme.muted}">${esc(headingRight)}</text>
    <line x1="44" y1="58" x2="${W - 44}" y2="58" stroke="${theme.border}" stroke-width="1"/>
    <line class="branch-line" x1="60" y1="${topY + 18}" x2="60" y2="${topY + 18 + lineH}" stroke="${theme.squares[2]}" stroke-width="3" stroke-linecap="round"/>
    ${rows.join('')}
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: `About ${config.fullName} — git log`,
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 3: Stack (8 square tiles per row) (1280 x auto)
// ---------------------------------------------------------------------------

async function renderStack(config, theme) {
  const W = 1280;
  const items = config.stack || [];
  const cols = items.length === 21 ? 7 : Math.min(8, Math.max(1, items.length));
  const rowsCount = Math.ceil(items.length / cols);
  const padX = 44;
  const gap = 14;
  const tileW = Math.floor((W - padX * 2 - gap * (cols - 1)) / cols);
  const tileH = 102;
  const topY = 78;
  const H = topY + rowsCount * tileH + (rowsCount - 1) * gap + 34;

  let textForFont = 'STACK & TOOLS';
  const tiles = items.map((item, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = padX + c * (tileW + gap);
    const y = topY + r * (tileH + gap);
    const delay = 0.08 + idx * 0.06;
    textForFont += ` ${item.name}`;
    const icon = getIconSvgMarkup(item.icon, 30, theme.accent);
    const label = item.name.length > 17 ? item.name.slice(0, 16) + '…' : item.name;
    const fontSize = label.length > 13 ? 11 : 12;
    return `
    <g class="tile" style="animation-delay:${delay.toFixed(2)}s">
      <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <g transform="translate(${x + Math.round((tileW - 30) / 2)}, ${y + 22})">${icon}</g>
      <text x="${x + tileW / 2}" y="${y + 80}" text-anchor="middle" font-size="${fontSize}" font-weight="700" fill="${theme.text}">${esc(label)}</text>
    </g>`;
  });

  const css = `
    .tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: flipIn ${LOOP_SECONDS}s cubic-bezier(0.22,1,0.36,1) infinite both;
    }
    @keyframes flipIn {
      0%, 2% { opacity: 0; transform: scaleX(0.15) scaleY(0.85); }
      12%, 85% { opacity: 1; transform: scaleX(1) scaleY(1); }
      95%, 100% { opacity: 0; transform: scaleX(0.15) scaleY(0.85); }
    }
  `;

  const body = `
    <rect x="44" y="30" width="10" height="10" rx="2.5" fill="${theme.accent}"/>
    <text x="64" y="40" font-size="14" font-weight="700" fill="${theme.text}">STACK &amp; TOOLS</text>
    <text x="${W - 44}" y="40" text-anchor="end" font-size="12" font-weight="400" fill="${theme.muted}">${items.length} technologies</text>
    <line x1="44" y1="56" x2="${W - 44}" y2="56" stroke="${theme.border}" stroke-width="1"/>
    ${tiles.join('')}
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: `${config.fullName} — Tech Stack`,
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 4: Stats (half width 630 x 320) — towers of stacked blocks (log scale)
// ---------------------------------------------------------------------------

async function renderStats(config, data, theme) {
  const W = 630;
  const H = 320;
  const metrics = [
    { label: 'Commits', value: data.stats.commits },
    { label: 'PRs', value: data.stats.pullRequests },
    { label: 'Issues', value: data.stats.issues },
    { label: 'Stars', value: data.stats.stars },
    { label: 'Repos', value: data.stats.repos },
  ];

  const maxLog = Math.max(...metrics.map((m) => Math.log10(m.value + 1)), 1);
  const maxBlocks = 10;
  const blockW = 58;
  const blockH = 12;
  const blockGap = 4;
  const baseY = 266;
  const startX = 64;
  const colGap = 108;

  let textForFont = 'GITHUB STATS Sample data';
  const towers = metrics.map((m, idx) => {
    const cx = startX + idx * colGap;
    const count = Math.max(1, Math.round((Math.log10(m.value + 1) / maxLog) * maxBlocks));
    const blocks = [];
    for (let b = 0; b < maxBlocks; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      if (b < count) {
        const shadeIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, count - 1)) * 3));
        const delay = 0.08 + idx * 0.12 + b * 0.07;
        blocks.push(
          `<rect class="blk" style="animation-delay:${delay.toFixed(2)}s" x="${cx}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[shadeIdx]}"/>`
        );
      } else {
        blocks.push(
          `<rect x="${cx}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[0]}" opacity="0.45"/>`
        );
      }
    }
    const valY = baseY - count * (blockH + blockGap) - 10;
    const valStr = formatNum(m.value);
    textForFont += ` ${m.label} ${valStr}`;
    return `
      ${blocks.join('')}
      <text class="val-pop" style="animation-delay:${(0.2 + idx * 0.12 + count * 0.07).toFixed(2)}s" x="${cx + blockW / 2}" y="${valY}" text-anchor="middle" font-size="14" font-weight="700" fill="${theme.text}">${esc(valStr)}</text>
      <text x="${cx + blockW / 2}" y="${baseY + 22}" text-anchor="middle" font-size="12" font-weight="400" fill="${theme.muted}">${esc(m.label)}</text>
    `;
  });

  const css = `
    .blk {
      transform-box: fill-box;
      transform-origin: bottom;
      animation: blkDrop ${LOOP_SECONDS}s cubic-bezier(0.22,1,0.36,1) infinite both;
    }
    @keyframes blkDrop {
      0%, 2% { opacity: 0; transform: translateY(-18px) scaleY(0.7); }
      12%, 85% { opacity: 1; transform: translateY(0) scaleY(1); }
      95%, 100% { opacity: 0; transform: translateY(-18px) scaleY(0.7); }
    }
    .val-pop {
      animation: vPop ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes vPop {
      0%, 6% { opacity: 0; }
      16%, 85% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <rect x="34" y="28" width="10" height="10" rx="2.5" fill="${theme.accent}"/>
    <text x="54" y="38" font-size="14" font-weight="700" fill="${theme.text}">GITHUB STATS</text>
    ${data.isSample ? sampleBadgeSvg(W - 126, 22, theme) : `<text x="${W - 34}" y="38" text-anchor="end" font-size="11" fill="${theme.muted}">log scale</text>`}
    <line x1="34" y1="54" x2="${W - 34}" y2="54" stroke="${theme.border}" stroke-width="1"/>
    ${towers.join('')}
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: 'GitHub Stats',
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 5: Languages (half width 630 x 320) — 10x10 square waffle grid
// ---------------------------------------------------------------------------

async function renderLanguages(data, theme) {
  const W = 630;
  const H = 320;
  const { legend, cells } = allocate100Squares(data.languages);

  const cell = 17;
  const gap = 4;
  const step = cell + gap;
  const gx0 = 36;
  const gy0 = 78;

  const rects = cells.map((lang, idx) => {
    const r = Math.floor(idx / 10);
    const c = idx % 10;
    const delay = 0.04 + idx * 0.015;
    return `<rect class="lang-sq" style="animation-delay:${delay.toFixed(2)}s" x="${gx0 + c * step}" y="${gy0 + r * step}" width="${cell}" height="${cell}" rx="3.5" fill="${lang.color}"/>`;
  });

  let textForFont = 'LANGUAGES 1 square = 1% Sample data';
  const legendItems = legend.map((l, idx) => {
    const y = 96 + idx * 38;
    const pctStr = `${l.cells}%`;
    textForFont += ` ${l.name} ${pctStr}`;
    return `
    <g class="leg-item" style="animation-delay:${(0.3 + idx * 0.12).toFixed(2)}s">
      <rect x="282" y="${y - 12}" width="14" height="14" rx="3.5" fill="${l.color}"/>
      <text x="308" y="${y}" font-size="14" font-weight="700" fill="${theme.text}">${esc(l.name)}</text>
      <text x="${W - 36}" y="${y}" text-anchor="end" font-size="14" font-weight="700" fill="${theme.muted}">${esc(pctStr)}</text>
      <line x1="282" y1="${y + 12}" x2="${W - 36}" y2="${y + 12}" stroke="${theme.border}" stroke-width="1" opacity="0.6"/>
    </g>`;
  });

  const css = `
    .lang-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqIn ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes sqIn {
      0%, 2% { opacity: 0; transform: scale(0.25); }
      10%, 85% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.25); }
    }
    .leg-item {
      animation: legIn ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes legIn {
      0%, 5% { opacity: 0; transform: translateX(8px); }
      16%, 85% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(8px); }
    }
  `;

  const body = `
    <rect x="34" y="28" width="10" height="10" rx="2.5" fill="${theme.accent}"/>
    <text x="54" y="38" font-size="14" font-weight="700" fill="${theme.text}">LANGUAGES</text>
    ${data.isSample ? sampleBadgeSvg(W - 126, 22, theme) : `<text x="${W - 34}" y="38" text-anchor="end" font-size="11" fill="${theme.muted}">1 sq = 1%</text>`}
    <line x1="34" y1="54" x2="${W - 34}" y2="54" stroke="${theme.border}" stroke-width="1"/>
    <g>${rects.join('')}</g>
    <g>${legendItems.join('')}</g>
    <text x="36" y="302" font-size="11" fill="${theme.muted}">10 x 10 grid · each square = 1%</text>
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: 'Top Languages',
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 6: Streak + Full Year Contribution Graph (1280 x 268)
// ---------------------------------------------------------------------------

async function renderStreak(data, theme) {
  const W = 1280;
  const H = 268;
  const cal = data.calendar;
  const longest = cal.streaks.longest;
  const current = cal.streaks.current;

  const cell = 12;
  const gap = 3;
  const step = cell + gap;
  const gx0 = 44;
  const gy0 = 96;

  const longestDates = [];
  const rects = [];
  cal.weeks.forEach((week, wi) => {
    week.forEach((day, di) => {
      const x = gx0 + wi * step;
      const y = gy0 + di * step;
      const inLongest =
        longest.start && longest.end && day.date >= longest.start && day.date <= longest.end;
      rects.push(
        `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${theme.squares[day.level]}"/>`
      );
      if (inLongest) {
        longestDates.push({ x, y, date: day.date });
      }
    });
  });

  // Highlight longest streak squares sequentially one day at a time
  const streakOverlays = longestDates.map((d, idx) => {
    const delay = 0.5 + idx * 0.08;
    return `<rect class="streak-hi" style="animation-delay:${delay.toFixed(2)}s" x="${d.x}" y="${d.y}" width="${cell}" height="${cell}" rx="2.5" fill="${theme.accent}" stroke="${theme.text}" stroke-width="1"/>`;
  });

  const statX = 876;
  const totalStr = formatNum(cal.totalContributions);
  const curRange = current.start ? `${formatShortDate(current.start)} - ${formatShortDate(current.end)}` : '—';
  const longRange = longest.start ? `${formatShortDate(longest.start)} - ${formatShortDate(longest.end)}` : '—';
  const textForFont = `CONTRIBUTION STREAK Total Current Longest days Less More Sample data ${totalStr} ${current.count} ${longest.count} ${curRange} ${longRange}`;

  const css = `
    .streak-hi {
      transform-box: fill-box;
      transform-origin: center;
      animation: sHi ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes sHi {
      0%, 8% { opacity: 0; transform: scale(0.4); }
      14%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.4); }
    }
  `;

  const legendSwatches = theme.squares
    .map((c, i) => `<rect x="${708 + i * 16}" y="220" width="12" height="12" rx="2.5" fill="${c}"/>`)
    .join('');

  const body = `
    <rect x="44" y="28" width="10" height="10" rx="2.5" fill="${theme.accent}"/>
    <text x="64" y="38" font-size="14" font-weight="700" fill="${theme.text}">CONTRIBUTION STREAK</text>
    ${data.isSample ? sampleBadgeSvg(W - 136, 22, theme) : `<text x="${W - 44}" y="38" text-anchor="end" font-size="12" fill="${theme.muted}">Past 53 weeks</text>`}
    <line x1="44" y1="54" x2="${W - 44}" y2="54" stroke="${theme.border}" stroke-width="1"/>

    <g>${rects.join('')}</g>
    <g>${streakOverlays.join('')}</g>

    <text x="670" y="231" text-anchor="end" font-size="11" fill="${theme.muted}">Less</text>
    ${legendSwatches}
    <text x="794" y="231" font-size="11" fill="${theme.muted}">More</text>

    <line x1="852" y1="74" x2="852" y2="${H - 30}" stroke="${theme.border}" stroke-width="1" stroke-dasharray="4 5"/>

    <!-- Total -->
    <text x="${statX}" y="96" font-size="11" font-weight="700" fill="${theme.muted}">TOTAL</text>
    <text x="${statX}" y="128" font-size="30" font-weight="700" fill="${theme.text}">${esc(totalStr)}</text>
    <text x="${statX + 115}" y="124" font-size="12" fill="${theme.muted}">contributions</text>

    <!-- Current Streak -->
    <text x="${statX}" y="166" font-size="11" font-weight="700" fill="${theme.muted}">CURRENT STREAK</text>
    <text x="${statX}" y="196" font-size="24" font-weight="700" fill="${theme.accent}">${current.count} days</text>
    <text x="${statX + 165}" y="195" font-size="12" fill="${theme.muted}">${esc(curRange)}</text>

    <!-- Longest Streak -->
    <text x="${statX}" y="226" font-size="11" font-weight="700" fill="${theme.muted}">LONGEST STREAK</text>
    <text x="${statX}" y="248" font-size="20" font-weight="700" fill="${theme.text}">${longest.count} days</text>
    <text x="${statX + 165}" y="247" font-size="12" fill="${theme.muted}">${esc(longRange)}</text>
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: 'Contribution Streak and Calendar',
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 7: Projects heading + 4 half-width cards
// ---------------------------------------------------------------------------

async function renderProjectsHeading(config, theme) {
  const W = 1280;
  const H = 68;
  const count = (config.projects || []).length;
  const subtitle = count === 1 ? '1 live project' : `${count} repositories & systems`;
  const textForFont = `SELECTED WORK ${subtitle}`;
  const squares = Array.from({ length: 6 }, (_, i) => {
    const shade = i < 2 ? 4 : i < 4 ? 3 : 2;
    return `<rect class="ph-sq" style="animation-delay:${(i * 0.1).toFixed(2)}s" x="${W - 44 - (6 - i) * 16}" y="28" width="12" height="12" rx="3" fill="${theme.squares[shade]}"/>`;
  }).join('');

  const css = `
    .ph-sq { animation: phPop ${LOOP_SECONDS}s ease-out infinite both; }
    @keyframes phPop {
      0%, 4% { opacity: 0.2; }
      16%, 86% { opacity: 1; }
      96%, 100% { opacity: 0.2; }
    }
  `;

  const body = `
    <rect x="44" y="29" width="10" height="10" rx="2.5" fill="${theme.accent}"/>
    <text x="64" y="39" font-size="15" font-weight="700" fill="${theme.text}">SELECTED WORK</text>
    <text x="210" y="39" font-size="12" fill="${theme.muted}">${esc(subtitle)}</text>
    ${squares}
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: 'Selected Work',
    textForFont,
    css,
    body,
  });
}

async function renderProjectCard(project, index, theme, fullWidth = false) {
  const W = fullWidth ? 1280 : 630;
  const H = fullWidth ? 176 : 204;
  const padX = fullWidth ? 44 : 32;
  const lines = wrapText(project.description, fullWidth ? 115 : 52).slice(0, fullWidth ? 2 : 3);
  const delay = 0.08 + index * 0.12;
  let textForFont = `${project.name} ${project.status || ''} ${project.language} ${lines.join(' ')} ${(project.tags || []).join(' ')}`;

  const descEls = lines
    .map(
      (ln, i) =>
        `<text x="${padX}" y="${(fullWidth ? 78 : 90) + i * 22}" font-size="13.5" fill="${theme.muted}">${esc(ln)}</text>`
    )
    .join('');

  // Tag chips
  const tagY = fullWidth ? 126 : 156;
  let tx = padX;
  const tagEls = (project.tags || []).slice(0, 3).map((tag) => {
    const tw = Math.max(54, tag.length * 7.6 + 20);
    const el = `
      <rect x="${tx}" y="${tagY}" width="${tw}" height="24" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <text x="${tx + tw / 2}" y="${tagY + 16}" text-anchor="middle" font-size="11" font-weight="700" fill="${theme.text}">${esc(tag)}</text>`;
    tx += tw + 8;
    return el;
  });

  const statusText = project.status || 'Open';
  const statusW = Math.max(56, statusText.length * 7.5 + 18);

  const css = `
    .proj-in {
      animation: prIn ${LOOP_SECONDS}s ease-out infinite both;
      animation-delay: ${delay.toFixed(2)}s;
    }
    @keyframes prIn {
      0%, 2% { opacity: 0; transform: translateY(6px); }
      12%, 85% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    <g class="proj-in">
      <rect x="${padX}" y="29" width="10" height="10" rx="2.5" fill="${theme.accent}"/>
      <text x="${padX + 18}" y="39" font-size="18" font-weight="700" fill="${theme.text}">${esc(project.name)}</text>
      <rect x="${W - padX - statusW}" y="22" width="${statusW}" height="22" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <text x="${W - padX - statusW / 2}" y="37" text-anchor="middle" font-size="11" font-weight="700" fill="${theme.accent}">${esc(statusText)}</text>

      ${descEls}
      ${tagEls.join('')}

      <circle cx="${W - padX - 86}" cy="${tagY + 12}" r="5" fill="${project.languageColor || theme.accent}"/>
      <text x="${W - padX - 75}" y="${tagY + 16}" font-size="12" font-weight="700" fill="${theme.muted}">${esc(project.language)}</text>
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: `${project.name} — ${project.description}`,
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 8: Link button card (305 x 84)
// ---------------------------------------------------------------------------

async function renderLinkCard(link, index, theme) {
  const W = 305;
  const H = 84;
  const icon = getIconSvgMarkup(link.icon, 26, theme.accent);
  const textForFont = `${link.label} ${link.handle}`;
  const delay = 0.08 + index * 0.1;

  const css = `
    .lnk-in {
      animation: lkIn ${LOOP_SECONDS}s ease-out infinite both;
      animation-delay: ${delay.toFixed(2)}s;
    }
    @keyframes lkIn {
      0%, 2% { opacity: 0; transform: scale(0.95); }
      12%, 85% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.95); }
    }
  `;

  const body = `
    <g class="lnk-in">
      <rect x="20" y="20" width="44" height="44" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <g transform="translate(29, 29)">${icon}</g>
      <text x="80" y="38" font-size="15" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>
      <text x="80" y="58" font-size="12" fill="${theme.muted}">${esc(link.handle)}</text>
    </g>
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: `${link.label}: ${link.handle}`,
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// Card 9: Footer (1280 x 88)
// ---------------------------------------------------------------------------

async function renderFooter(theme) {
  const W = 1280;
  const H = 88;
  const blocks = 28;
  const bx0 = 330;
  const bStep = 20;
  const textForFont = '$ git push origin main Everything up-to-date';

  const bar = Array.from({ length: blocks }, (_, i) => {
    const delay = 0.15 + i * 0.06;
    const shade = i === blocks - 1 ? 4 : i % 3 === 0 ? 3 : 2;
    return `
      <rect x="${bx0 + i * bStep}" y="36" width="14" height="16" rx="3" fill="${theme.squares[0]}"/>
      <rect class="f-sq" style="animation-delay:${delay.toFixed(2)}s" x="${bx0 + i * bStep}" y="36" width="14" height="16" rx="3" fill="${theme.squares[shade]}"/>
    `;
  }).join('');

  const css = `
    .f-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: fPop ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes fPop {
      0%, 2% { opacity: 0; transform: scale(0.3); }
      10%, 85% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.3); }
    }
    .f-done {
      animation: fDone ${LOOP_SECONDS}s ease-out infinite both;
    }
    @keyframes fDone {
      0%, 16% { opacity: 0; }
      26%, 85% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <text x="44" y="50" font-size="15" font-weight="700" fill="${theme.accent}">$ git push origin main</text>
    <g>${bar}</g>
    <text class="f-done" x="${W - 44}" y="50" text-anchor="end" font-size="14" font-weight="700" fill="${theme.text}">Everything up-to-date</text>
  `;

  return wrapSvg({
    width: W,
    height: H,
    theme,
    title: 'git push origin main — Everything up-to-date',
    textForFont,
    css,
    body,
  });
}

// ---------------------------------------------------------------------------
// README.md generator (<picture> prefers-color-scheme)
// ---------------------------------------------------------------------------

function pictureTag(baseName, alt, width, prefix = './profile/cards') {
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="${prefix}/${baseName}-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="${prefix}/${baseName}-light.svg" />
  <img alt="${esc(alt)}" src="${prefix}/${baseName}-light.svg" width="${width}" />
</picture>`;
}

function buildReadme(config, prefix = './profile/cards') {
  const p = (config.projects || []).slice(0, 4);
  const l = config.links || [];
  const projectRows = [];
  if (p.length === 1) {
    projectRows.push(`<p align="center">
<a href="${esc(p[0].url || '#')}">${pictureTag('project-1', `${p[0].name}: ${p[0].description || ''}`, '100%', prefix)}</a>
</p>`);
  } else {
    for (let i = 0; i < p.length; i += 2) {
      const pair = p
        .slice(i, i + 2)
        .map((proj, j) => `<a href="${esc(proj.url || '#')}">${pictureTag(`project-${i + j + 1}`, `${proj.name}: ${proj.description || ''}`, '49%', prefix)}</a>`)
        .join('\n');
      projectRows.push(`<p align="center">\n${pair}\n</p>`);
    }
  }

  const projectSection =
    p.length > 0
      ? `\n<p align="center">\n${pictureTag('projects-heading', 'Selected work heading', '100%', prefix)}\n</p>\n\n${projectRows.join('\n\n')}\n`
      : '';

  return `<p align="center">
${pictureTag('banner', `${config.quote?.lines?.join(' ') || ''} — ${config.quote?.author || config.fullName}`, '100%', prefix)}
</p>

<p align="center">
${pictureTag('header', `${config.fullName} — ${config.role}`, '100%', prefix)}
</p>

<p align="center">
${pictureTag('about', `About ${config.fullName} — git log`, '100%', prefix)}
</p>

<p align="center">
${pictureTag('stack', `Tech stack of ${config.fullName}`, '100%', prefix)}
</p>

<p align="center">
${pictureTag('stats', `${config.fullName} GitHub stats`, '49%', prefix)}
${pictureTag('languages', `${config.fullName} top languages`, '49%', prefix)}
</p>

<p align="center">
${pictureTag('streak', `${config.fullName} contribution streak and calendar`, '100%', prefix)}
</p>
${projectSection}
<p align="center">
${l.map((item, i) => `<a href="${esc(item.url)}">${pictureTag(`link-${i + 1}`, `${item.label} (${item.handle})`, '23%', prefix)}</a>`).join('\n')}
</p>

<p align="center">
${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%', prefix)}
</p>
`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  let data;
  try {
    data = JSON.parse(await fs.readFile(DATA_PATH, 'utf8'));
    console.log('[render] Loaded live GitHub data from profile/data/github.json.');
  } catch {
    data = buildSampleData(config.username);
    console.log('[render] No profile/data/github.json found — using sample data (with "Sample data" labels).');
  }

  const portrait = await buildPortraitMatrix(config, ROOT);
  await fs.mkdir(CARDS_DIR, { recursive: true });

  const jobs = [];
  for (const mode of ['light', 'dark']) {
    const theme = config.palette[mode];
    const save = async (name, svgPromise) => {
      const svg = await svgPromise;
      await fs.writeFile(path.join(CARDS_DIR, `${name}-${mode}.svg`), svg, 'utf8');
    };

    jobs.push(save('banner', renderBanner(config, theme, mode)));
    jobs.push(save('header', renderHeader(config, theme, mode, portrait)));
    jobs.push(save('about', renderAbout(config, data, theme)));
    jobs.push(save('stack', renderStack(config, theme)));
    jobs.push(save('stats', renderStats(config, data, theme)));
    jobs.push(save('languages', renderLanguages(data, theme)));
    jobs.push(save('streak', renderStreak(data, theme)));
    const activeProjects = (config.projects || []).slice(0, 4);
    if (activeProjects.length > 0) {
      jobs.push(save('projects-heading', renderProjectsHeading(config, theme)));
      const fullWidthProj = activeProjects.length === 1;
      activeProjects.forEach((proj, i) => {
        jobs.push(save(`project-${i + 1}`, renderProjectCard(proj, i, theme, fullWidthProj)));
      });
    }
    (config.links || []).slice(0, 4).forEach((lnk, i) => {
      jobs.push(save(`link-${i + 1}`, renderLinkCard(lnk, i, theme)));
    });
    jobs.push(save('footer', renderFooter(theme)));
  }

  await Promise.all(jobs);

  const readme = buildReadme(config, './profile/cards');
  await fs.writeFile(path.join(ROOT, 'README.md'), readme, 'utf8');

  // Sync README markup into workspace phongphan.md with correct relative card paths
  const phongphanMd = buildReadme(config, './github-profile-phongphan/profile/cards');
  await fs.writeFile(path.join(WORKSPACE_ROOT, 'phongphan.md'), phongphanMd, 'utf8');

  console.log(`[render] Generated ${jobs.length} SVG cards in profile/cards/, README.md, and synced ../phongphan.md.`);
}

main().catch((err) => {
  console.error('[render] Failed:', err);
  process.exit(1);
});
