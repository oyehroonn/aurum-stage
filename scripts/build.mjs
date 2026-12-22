import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pages = {
  engine: { title: 'Engine', body: '' },
  deck: { title: 'Deck', body: '<div id="deck"></div>' },
  holo: { title: 'Holo', body: '<div id="holo"></div>' },
  overlay: { title: 'Edge Lights', body: '<canvas class="fill"></canvas>' },
};
const common = {
  absWorkingDir: root,
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'chrome120',
  logLevel: 'info',
};

const notices = [
  'LICENSE',
  'node_modules/three/LICENSE',
  'node_modules/@fontsource/bodoni-moda/LICENSE',
  'node_modules/@fontsource/space-grotesk/LICENSE',
  'node_modules/@fontsource/jetbrains-mono/LICENSE',
]
  .map((file) => readFileSync(resolve(root, file), 'utf8'))
  .join('\n\n');

const shaderCredit =
  'Simplex noise adapted from github.com/ashima/webgl-noise\n' +
  'Copyright (C) 2011 Ashima Arts. MIT license, as above.';
const licenses = notices + '\n' + shaderCredit + '\n';

async function desktop() {
  const app = resolve(root, 'app');
  const outdir = resolve(app, 'build');
  rmSync(outdir, { recursive: true, force: true });
  await build({
    ...common,
    entryPoints: Object.keys(pages).map((name) => `src/entries/${name}.js`),
    outdir,
    loader: { '.woff2': 'file' },
  });
  writeFileSync(resolve(outdir, 'licenses.txt'), licenses);

  for (const [name, page] of Object.entries(pages)) {
    const css = name === 'engine' ? '' : `<link rel="stylesheet" href="build/${name}.css">`;
    const connect = name === 'engine' ? 'connect-src https:' : "connect-src 'none'";
    const policy = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; font-src 'self'; media-src 'self' blob:; ${connect}; base-uri 'none'; form-action 'none'`;
    writeFileSync(
      resolve(app, name + '.html'),
      `<!doctype html>
<html lang="en" class="transparent">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${policy}">
  <title>AURUM ${page.title}</title>
  ${css}
</head>
<body>${page.body}<script src="build/${name}.js"></script></body>
</html>\n`
    );
  }
}

// Keep the browser version portable. No server or external asset folder required.
async function web() {
  const { outputFiles } = await build({
    ...common,
    entryPoints: ['src/entries/web.js'],
    outdir: 'dist-web',
    write: false,
    loader: { '.woff2': 'dataurl' },
  });
  const get = (ext) => outputFiles.find((file) => file.path.endsWith(ext)).text;
  const js = get('.js').replace(/<\/script/gi, '<\\/script');
  const out = resolve(root, 'dist-web');
  mkdirSync(out, { recursive: true });
  writeFileSync(
    resolve(out, 'AURUM-Stage.html'),
    `<!doctype html>
<html lang="en" class="opaque">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>AURUM Stage</title>
  <style>${get('.css')}</style>
</head>
<body><script>${js}</script></body>
</html>
<!--
${licenses}
-->\n`
  );
}

if (!process.argv.includes('--web')) await desktop();
if (!process.argv.includes('--desktop')) await web();
