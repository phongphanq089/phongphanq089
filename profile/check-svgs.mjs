import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CARDS_DIR = path.join(__dirname, 'cards');

async function validateSvg(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  const name = path.basename(filePath);
  const errors = [];

  if (!raw.startsWith('<svg ') && !raw.startsWith('<?xml')) {
    errors.push('Does not start with <svg> or <?xml');
  }
  if (!raw.trimEnd().endsWith('</svg>')) {
    errors.push('Does not end with </svg>');
  }
  if (/<script[\s>]/i.test(raw)) {
    errors.push('Contains forbidden <script> tag');
  }
  if (/:hover\b/i.test(raw)) {
    errors.push('Contains forbidden :hover CSS rule');
  }
  if (/url\(\s*['"]?https?:/i.test(raw) || /<image[^>]+href=['"]https?:/i.test(raw)) {
    errors.push('Contains external HTTP(S) resource reference');
  }
  if (!/font-src|data:font\/woff2;base64,/i.test(raw)) {
    errors.push('Missing embedded base64 JetBrains Mono woff2 font');
  }
  if (!/prefers-reduced-motion:\s*reduce/i.test(raw)) {
    errors.push('Missing prefers-reduced-motion media query');
  }
  if (!/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(raw)) {
    errors.push('Missing SVG xmlns attribute');
  }

  // Lightweight tag balance check (excluding self-closing & declarations/comments)
  const stripped = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '<style></style>');
  const tagRegex = /<\/?([a-zA-Z][\w:-]*)(?:\s[^>]*)?(\/?)>/g;
  const stack = [];
  let match;
  while ((match = tagRegex.exec(stripped)) !== null) {
    const isClose = match[0].startsWith('</');
    const tag = match[1];
    const selfClose = match[0].trimEnd().endsWith('/>');
    if (selfClose) continue;
    if (!isClose) {
      stack.push(tag);
    } else {
      const top = stack.pop();
      if (top !== tag) {
        errors.push(`Unbalanced tag: expected </${top}>, found </${tag}>`);
        break;
      }
    }
  }
  if (stack.length > 0 && errors.every((e) => !e.startsWith('Unbalanced'))) {
    errors.push(`Unclosed tags remaining: ${stack.slice(-5).join(', ')}`);
  }

  return { name, bytes: Buffer.byteLength(raw, 'utf8'), errors };
}

async function main() {
  const entries = (await fs.readdir(CARDS_DIR)).filter((f) => f.endsWith('.svg')).sort();
  if (entries.length === 0) {
    console.error('[check] No SVG files found in profile/cards.');
    process.exit(1);
  }

  let failed = 0;
  let totalBytes = 0;
  for (const file of entries) {
    const result = await validateSvg(path.join(CARDS_DIR, file));
    totalBytes += result.bytes;
    if (result.errors.length > 0) {
      failed += 1;
      console.error(`FAIL ${result.name} (${(result.bytes / 1024).toFixed(1)} KB): ${result.errors.join('; ')}`);
    } else {
      console.log(`PASS ${result.name} (${(result.bytes / 1024).toFixed(1)} KB)`);
    }
  }

  console.log(`\nChecked ${entries.length} SVG cards (${(totalBytes / 1024).toFixed(1)} KB total).`);
  if (failed > 0) {
    console.error(`${failed} card(s) failed validation.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
