import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const entry = path.join(__dirname, 'ui', 'app.js');
const templatePath = path.join(__dirname, 'ui', 'template.html');
const outDir = path.join(rootDir, 'dist');
const outHtml = path.join(outDir, 'board.html');

fs.mkdirSync(outDir, { recursive: true });

const built = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  minify: true,
  charset: 'utf8',
  write: false,
  target: ['es2022'],
  platform: 'browser',
});

const jsCode = built.outputFiles[0].text;
const template = fs.readFileSync(templatePath, 'utf8');
const html = template.replace('/* __APP_BUNDLE__ */', () => jsCode);
fs.writeFileSync(outHtml, html, 'utf8');

const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built ${outHtml} (${sizeKb} KB)`);
