import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

function buildPreviewHtml(readmeHtmlLight, readmeHtmlDark) {
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Phong Phan — GitHub Profile Cards Preview</title>
  <style>
    :root {
      --bg: #0d1117;
      --surface: #161b22;
      --border: #30363d;
      --text: #e6edf3;
      --muted: #8b949e;
      --accent: #2f81f7;
    }
    html[data-theme="light"] {
      --bg: #ffffff;
      --surface: #f6f8fa;
      --border: #d0d7de;
      --text: #1f2328;
      --muted: #656d76;
      --accent: #0969da;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 64px;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
    }
    .toolbar {
      max-width: 896px;
      margin: 0 auto 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .title { font-size: 14px; font-weight: 600; color: var(--text); }
    .sub { font-size: 12px; color: var(--muted); }
    .controls { display: flex; gap: 8px; }
    button {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      padding: 6px 12px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    button.active {
      border-color: var(--accent);
      color: var(--accent);
    }
    .gh-frame {
      max-width: 896px;
      margin: 0 auto;
      border: 1px solid var(--border);
      border-radius: 6px;
      overflow: hidden;
      background: var(--bg);
    }
    .gh-header {
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--surface);
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      color: var(--muted);
    }
    .gh-header strong { color: var(--text); }
    .gh-body { padding: 24px 32px; }
    .readme-block img {
      display: inline-block;
      vertical-align: top;
      border-radius: 0;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0;
      margin-bottom: 10px;
    }
    .row-full { margin-bottom: 10px; }
    .row-full img { width: 100%; height: auto; display: block; }
    .row-half a, .row-half > img { width: 49%; display: block; }
    .row-half img { width: 100%; height: auto; display: block; }
    .row-quarter a { width: 23.5%; display: block; }
    .row-quarter img { width: 100%; height: auto; display: block; }
    .mode-light { display: none; }
    html[data-theme="light"] .mode-dark { display: none; }
    html[data-theme="light"] .mode-light { display: block; }
    .dual-wrap {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      max-width: 1840px;
      margin: 0 auto;
    }
    .hidden { display: none !important; }
    .dual-col {
      border: 1px solid var(--border);
      border-radius: 6px;
      overflow: hidden;
    }
    .dual-col.light-bg { background: #ffffff; color: #1f2328; }
    .dual-col.dark-bg { background: #0d1117; color: #e6edf3; }
    .dual-col .gh-body { padding: 18px 20px; }
    @media (max-width: 1100px) {
      .dual-wrap { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <div class="title">phongphanq089 / README.md — Local Preview (896px GitHub width)</div>
      <div class="sub">Animated SVG cards · Loop 12s · Pure CSS keyframes · Embedded JetBrains Mono subset</div>
    </div>
    <div class="controls">
      <button id="btn-dark" class="active">Dark mode</button>
      <button id="btn-light">Light mode</button>
      <button id="btn-both">Side by side</button>
    </div>
  </div>

  <div id="single-view" class="gh-frame">
    <div class="gh-header"><strong>phongphanq089</strong> / README.md</div>
    <div class="gh-body">
      <div class="mode-dark">${readmeHtmlDark}</div>
      <div class="mode-light">${readmeHtmlLight}</div>
    </div>
  </div>

  <div id="dual-view" class="dual-wrap hidden">
    <div class="dual-col light-bg">
      <div class="gh-header" style="background:#f6f8fa;color:#656d76;border-color:#d0d7de;"><strong style="color:#1f2328;">Light mode</strong> · phongphanq089 / README.md</div>
      <div class="gh-body">${readmeHtmlLight}</div>
    </div>
    <div class="dual-col dark-bg">
      <div class="gh-header" style="background:#161b22;color:#8b949e;border-color:#30363d;"><strong style="color:#e6edf3;">Dark mode</strong> · phongphanq089 / README.md</div>
      <div class="gh-body">${readmeHtmlDark}</div>
    </div>
  </div>

  <script>
    const html = document.documentElement;
    const single = document.getElementById('single-view');
    const dual = document.getElementById('dual-view');
    const bDark = document.getElementById('btn-dark');
    const bLight = document.getElementById('btn-light');
    const bBoth = document.getElementById('btn-both');
    function setActive(btn) {
      [bDark, bLight, bBoth].forEach((b) => b.classList.toggle('active', b === btn));
    }
    bDark.onclick = () => { html.setAttribute('data-theme', 'dark'); single.classList.remove('hidden'); dual.classList.add('hidden'); setActive(bDark); };
    bLight.onclick = () => { html.setAttribute('data-theme', 'light'); single.classList.remove('hidden'); dual.classList.add('hidden'); setActive(bLight); };
    bBoth.onclick = () => { single.classList.add('hidden'); dual.classList.remove('hidden'); setActive(bBoth); };
  </script>
</body>
</html>`;
}

function buildMarkup(config, mode) {
  const img = (name, alt) => `<img src="/profile/cards/${name}-${mode}.svg" alt="${alt}" />`;
  const projects = (config.projects || []).slice(0, 4);
  const links = config.links || [];
  let projectHtml = '';
  if (projects.length === 1) {
    projectHtml = `
      <div class="row-full">${img('projects-heading', 'Projects heading')}</div>
      <div class="row-full"><a href="${projects[0].url || '#'}" target="_blank" rel="noreferrer">${img('project-1', projects[0].name)}</a></div>`;
  } else if (projects.length > 1) {
    const rows = [];
    for (let i = 0; i < projects.length; i += 2) {
      const pair = projects
        .slice(i, i + 2)
        .map((p, j) => `<a href="${p.url || '#'}" target="_blank" rel="noreferrer">${img(`project-${i + j + 1}`, p.name)}</a>`)
        .join('');
      rows.push(`<div class="row row-half">${pair}</div>`);
    }
    projectHtml = `<div class="row-full">${img('projects-heading', 'Projects heading')}</div>${rows.join('')}`;
  }
  return `
    <div class="row-full">${img('banner', `${config.fullName} quote banner`)}</div>
    <div class="row-full">${img('header', `${config.fullName} header card`)}</div>
    <div class="row-full">${img('about', `About ${config.fullName} git log`)}</div>
    <div class="row-full">${img('stack', `Tech stack of ${config.fullName}`)}</div>
    <div class="row row-half">
      <a>${img('stats', 'GitHub stats')}</a>
      <a>${img('languages', 'Top languages')}</a>
    </div>
    <div class="row-full">${img('streak', 'Contribution streak and calendar')}</div>
    ${projectHtml}
    <div class="row row-quarter">
      ${links.map((l, i) => `<a href="${l.url}" target="_blank" rel="noreferrer">${img(`link-${i + 1}`, l.label)}</a>`).join('')}
    </div>
    <div class="row-full">${img('footer', 'git push origin main footer')}</div>
  `;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      const config = JSON.parse(await fs.readFile(path.join(__dirname, 'config.json'), 'utf8'));
      const html = buildPreviewHtml(buildMarkup(config, 'light'), buildMarkup(config, 'dark'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    const safeRel = path.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, '');
    const filePath = path.join(ROOT, safeRel);
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}/`);
});
