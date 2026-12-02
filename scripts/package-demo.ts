import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { GlobeAssetManifest } from '../shared/globe-assets';
import { airportLandAsset } from '../shared/airport-map';

const out = resolve('dist-demo');
const read = (name: string) => readFile(resolve(out, name));
let html = (await read('index.html')).toString();
const entry = /<script type="module"[^>]* src="([^"]+)"[^>]*><\/script>/;
const stylesheet = /<link rel="stylesheet"[^>]* href="([^"]+)"[^>]*>/;
const scriptPath = html.match(entry)?.[1];
const cssPath = html.match(stylesheet)?.[1];
if (!scriptPath || !cssPath)
  throw new Error('The demo build must have one entry script and stylesheet.');

const manifests = ['geo/globe-manifest.json', 'geo/world-manifest.json'];
const meshFiles = await Promise.all(
  manifests.map(async (name) => {
    const { land, country, province } = JSON.parse(
      (await read(name)).toString(),
    ) as GlobeAssetManifest;
    return [land, country, province].map((part) => `geo/${part.file}`);
  }),
);
const assetNames = [
  ...manifests,
  ...new Set(meshFiles.flat()),
  airportLandAsset,
  'geo/earth-blue-marble.png',
  'geo/NOTICE.md',
];
const assets = await Promise.all(
  assetNames.map(async (name) => {
    const data = (await read(name)).toString('base64');
    return `<script type="application/octet-stream" id="asset-${name}">${data}</script>`;
  }),
);

// Inline the bundled module and assets so local HTML needs neither a module fetch nor file CORS.
const [script, css, icon] = await Promise.all([
  read(scriptPath),
  read(cssPath),
  read('favicon.svg'),
]);
html = html
  .replace(entry, '')
  .replace(stylesheet, () => `<style>${css.toString().replace(/<\/style/gi, '<\\/style')}</style>`)
  .replace(
    /href="[^"]*favicon\.svg"/,
    `href="data:image/svg+xml;base64,${icon.toString('base64')}"`,
  )
  .replace(
    '</body>',
    () =>
      `${assets.join('\n')}\n<script type="module">${script.toString().replace(/<\/script/gi, '<\\/script')}</script>\n</body>`,
  );
await writeFile(resolve(out, 'SkyTrace-demo.html'), html);
