#!/usr/bin/env node
// Deterministic 3D DEM Terrain Route Flyover Renderer (MapLibre GL + OpenFreeMap + AWS Terrarium DEM).
// Zero API keys. Renders high-relief tilted 3D terrain + animated glowing route spline to 9:16 H.264 MP4.
//   node scripts/render-map-clip.mjs --out public/doc-assets/chenab-bridge-wind/map_dem.mp4 [--duration 10]
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (k, d = null) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};

const outAbs = path.resolve(ROOT, arg('--out', 'public/doc-assets/chenab-bridge-wind/map_dem.mp4'));
const specPath = arg('--spec');
const width = Number(arg('--width', '720'));
const height = Number(arg('--height', '1280'));
const fps = Number(arg('--fps', '30'));
const duration = Number(arg('--duration', '10.5'));

const DEFAULT_SPEC = {
  styleUrl: 'https://tiles.openfreemap.org/styles/fiord',
  exaggeration: 1.9,
  accent: '#FF6B2B',
  route: [
    [74.9349, 32.9830], // Katra
    [74.8759, 33.0912], // Reasi
    [74.8953, 33.1411], // Bakkal
    [74.88306, 33.15083], // Chenab Rail Bridge (359m)
    [74.8720, 33.1620], // Kauri
    [74.8860, 33.2150], // Dugga
    [74.9900, 33.2700], // Sangaldan approach
  ],
  markers: [
    { name: 'Katra', coord: [74.9349, 32.9830], kind: 'station' },
    { name: 'Reasi', coord: [74.8759, 33.0912], kind: 'station' },
    { name: 'Bakkal', coord: [74.8953, 33.1411], kind: 'station' },
    { name: 'Chenab Bridge · 359 m', coord: [74.88306, 33.15083], kind: 'hero' },
    { name: 'Kauri', coord: [74.8720, 33.1620], kind: 'station' },
  ],
  keyframes: [
    { t: 0.0, center: [74.902, 33.070], zoom: 11.1, pitch: 46, bearing: -24 },
    { t: 0.5, center: [74.888, 33.136], zoom: 12.1, pitch: 50, bearing: -14 },
    { t: 1.0, center: [74.883, 33.153], zoom: 12.6, pitch: 49, bearing: 8 },
  ],
};

const spec = specPath ? { ...DEFAULT_SPEC, ...JSON.parse(readFileSync(path.resolve(ROOT, specPath), 'utf8')) } : DEFAULT_SPEC;

const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="stylesheet" href="/maplibre-gl.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #070d19; overflow: hidden; }
    .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left { display: none !important; }
    .attrib {
      position: fixed; left: 18px; bottom: 18px; z-index: 20;
      font: 600 13px/1.25 Inter, system-ui, sans-serif; color: rgba(203,213,225,0.72);
      background: rgba(6,9,19,0.55); padding: 5px 10px; border-radius: 6px;
      letter-spacing: 0.01em;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="attrib">DEM: AWS Terrarium / Copernicus · Map: OpenStreetMap & OpenFreeMap</div>
  <script type="module">
    import * as maplibregl from '/maplibre-gl.mjs';
    const SPEC = ${JSON.stringify(spec)};

    const resp = await fetch(SPEC.styleUrl);
    const style = await resp.json();

    // Trim heavy micro-detail vector layers & village label clutter so 3D DEM + corridor stations stay sharp on CPU
    style.layers = (style.layers || []).filter((l) => !/building|poi|aeroway|park|cemetery|track|path|service|bridge_minor|place_village|place_hamlet|place_suburb|place_other|mountain_peak/.test(l.id));

    // Separate maxzoom for 3D DEM mesh (z13) and hillshade FBO (z12) cuts SwiftShader readback cost in half
    style.sources = style.sources || {};
    style.sources.terrarium_hs = {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 12
    };
    style.sources.terrarium = {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 13
    };
    style.terrain = { source: 'terrarium', exaggeration: SPEC.exaggeration || 2.25 };

    // Enhance atmospheric depth & crisp mountain ridge relief shading
    const firstSymbol = (style.layers || []).find((l) => l.type === 'symbol')?.id;
    const hillshade = {
      id: 'terrain-hillshade',
      type: 'hillshade',
      source: 'terrarium_hs',
      paint: {
        'hillshade-illumination-direction': 315,
        'hillshade-exaggeration': 0.96,
        'hillshade-shadow-color': '#020617',
        'hillshade-highlight-color': '#BAE6FD',
        'hillshade-accent-color': '#1E3A8A'
      }
    };
    if (firstSymbol) {
      const idx = style.layers.findIndex((l) => l.id === firstSymbol);
      style.layers.splice(idx, 0, hillshade);
    } else {
      style.layers.push(hillshade);
    }

    const map = new maplibregl.Map({
      container: 'map',
      style,
      center: SPEC.keyframes[0].center,
      zoom: SPEC.keyframes[0].zoom,
      pitch: SPEC.keyframes[0].pitch,
      bearing: SPEC.keyframes[0].bearing,
      maxPitch: 85,
      interactive: false,
      fadeDuration: 0,
      pixelRatio: 1,
      canvasContextAttributes: { preserveDrawingBuffer: true, antialias: false },
    });

    await new Promise((resolve) => map.once('load', resolve));

    if (typeof map.setSky === 'function') {
      try {
        map.setSky({
          'sky-color': '#0B162C',
          'sky-horizon-color': '#1E3A5F',
          'horizon-color': '#172554',
          'fog-color': '#091122',
          'sky-horizon-blend': 0.55,
          'horizon-fog-blend': 0.75,
        });
      } catch {}
    }

    // Resample route polyline smoothly so progress draws continuously without vertex jumps
    function samplePolyline(pts, steps = 160) {
      const segs = [];
      let total = 0;
      for (let i = 1; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        segs.push({ a: pts[i - 1], b: pts[i], d });
        total += d;
      }
      const out = [];
      for (let s = 0; s <= steps; s++) {
        let target = (s / steps) * total;
        let pt = pts[pts.length - 1];
        for (const seg of segs) {
          if (target <= seg.d + 1e-12) {
            const u = seg.d > 0 ? target / seg.d : 0;
            pt = [seg.a[0] + (seg.b[0] - seg.a[0]) * u, seg.a[1] + (seg.b[1] - seg.a[1]) * u];
            break;
          }
          target -= seg.d;
        }
        out.push(pt);
      }
      return out;
    }
    const denseRoute = samplePolyline(SPEC.route, 180);

    map.addSource('rail-route-bg', {
      type: 'geojson',
      data: { type: 'Feature', geometry: { type: 'LineString', coordinates: denseRoute } },
    });
    map.addSource('rail-route-active', {
      type: 'geojson',
      data: { type: 'Feature', geometry: { type: 'LineString', coordinates: denseRoute.slice(0, 2) } },
    });
    map.addSource('rail-head', {
      type: 'geojson',
      data: { type: 'Feature', geometry: { type: 'Point', coordinates: denseRoute[0] } },
    });
    map.addSource('rail-markers', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: SPEC.markers.map((m) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: m.coord },
          properties: { name: m.name, kind: m.kind },
        })),
      },
    });

    map.addLayer({
      id: 'rail-bg-line',
      type: 'line',
      source: 'rail-route-bg',
      paint: { 'line-color': 'rgba(248, 250, 252, 0.25)', 'line-width': 4, 'line-dasharray': [2, 2] },
    });
    map.addLayer({
      id: 'rail-glow-line',
      type: 'line',
      source: 'rail-route-active',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': SPEC.accent || '#FF6B2B', 'line-width': 16, 'line-blur': 12, 'line-opacity': 0.55 },
    });
    map.addLayer({
      id: 'rail-core-line',
      type: 'line',
      source: 'rail-route-active',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#FDBA74', 'line-width': 5.5 },
    });
    map.addLayer({
      id: 'rail-head-halo',
      type: 'circle',
      source: 'rail-head',
      paint: { 'circle-radius': 18, 'circle-color': SPEC.accent || '#FF6B2B', 'circle-opacity': 0.35, 'circle-blur': 0.6 },
    });
    map.addLayer({
      id: 'rail-head-dot',
      type: 'circle',
      source: 'rail-head',
      paint: { 'circle-radius': 7, 'circle-color': '#FFFFFF', 'circle-stroke-width': 3, 'circle-stroke-color': SPEC.accent || '#FF6B2B' },
    });
    map.addLayer({
      id: 'station-dots',
      type: 'circle',
      source: 'rail-markers',
      paint: {
        'circle-radius': ['case', ['==', ['get', 'kind'], 'hero'], 9, 5],
        'circle-color': ['case', ['==', ['get', 'kind'], 'hero'], '#F97316', '#38BDF8'],
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#090D16',
      },
    });
    const styleFont = style.layers.find((l) => Array.isArray(l.layout?.['text-font']))?.layout?.['text-font'] || ['Noto Sans Regular'];
    map.addLayer({
      id: 'station-labels',
      type: 'symbol',
      source: 'rail-markers',
      filter: ['!=', ['get', 'kind'], 'hero'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': styleFont,
        'text-size': 13,
        'text-offset': [0, -1.25],
        'text-anchor': 'bottom',
        'text-allow-overlap': false,
        'text-padding': 6,
      },
      paint: {
        'text-color': '#E2E8F0',
        'text-halo-color': 'rgba(6, 9, 19, 0.92)',
        'text-halo-width': 2.5,
      },
    });
    map.addLayer({
      id: 'hero-label',
      type: 'symbol',
      source: 'rail-markers',
      filter: ['==', ['get', 'kind'], 'hero'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': styleFont,
        'text-size': 17,
        'text-offset': [0, -1.4],
        'text-anchor': 'bottom',
        'text-allow-overlap': true,
        'text-ignore-placement': false,
      },
      paint: {
        'text-color': '#FDBA74',
        'text-halo-color': 'rgba(6, 9, 19, 0.96)',
        'text-halo-width': 3.0,
      },
    });

    const lerp = (a, b, u) => a + (b - a) * u;
    const smoothstep = (u) => u * u * (3 - 2 * u);

    window.__setProgress = async (uRaw, waitTiles = false) => {
      const u = Math.max(0, Math.min(1, uRaw));
      const kfs = SPEC.keyframes;
      let k0 = kfs[0], k1 = kfs[kfs.length - 1];
      for (let i = 0; i < kfs.length - 1; i++) {
        if (u >= kfs[i].t && u <= kfs[i + 1].t) { k0 = kfs[i]; k1 = kfs[i + 1]; break; }
      }
      const span = Math.max(1e-5, k1.t - k0.t);
      const e = smoothstep((u - k0.t) / span);
      map.jumpTo({
        center: [lerp(k0.center[0], k1.center[0], e), lerp(k0.center[1], k1.center[1], e)],
        zoom: lerp(k0.zoom, k1.zoom, e),
        pitch: lerp(k0.pitch, k1.pitch, e),
        bearing: lerp(k0.bearing, k1.bearing, e),
      });

      const routeU = Math.min(1, u * 1.05);
      const count = Math.max(2, Math.round(routeU * (denseRoute.length - 1)) + 1);
      const slice = denseRoute.slice(0, count);
      map.getSource('rail-route-active').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: slice } });
      map.getSource('rail-head').setData({ type: 'Feature', geometry: { type: 'Point', coordinates: slice[slice.length - 1] } });

      if (waitTiles) {
        for (let tries = 0; tries < 40; tries++) {
          if (map.loaded() && map.areTilesLoaded()) break;
          await new Promise((r) => setTimeout(r, 100));
        }
      } else {
        await new Promise((r) => setTimeout(r, 10));
      }
      map._render();
      return true;
    };

    window.__snapFrame = () => map.getCanvas().toDataURL('image/jpeg', 0.94);

    // Warm initial camera cleanly
    await window.__setProgress(0, true);
    window.__MAP_READY = true;
  </script>
</body>
</html>`;

const distDir = path.join(ROOT, 'node_modules/maplibre-gl/dist');
const server = createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  const rel = urlPath.replace(/^\/+/, '');
  const f = path.join(distDir, rel);
  if (f.startsWith(distDir) && existsSync(f)) {
    const ext = path.extname(f);
    res.writeHead(200, { 'Content-Type': ext === '.css' ? 'text/css' : 'application/javascript' });
    res.end(readFileSync(f));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const url = `http://127.0.0.1:${port}/`;

mkdirSync(path.dirname(outAbs), { recursive: true });
const totalFrames = Math.round(duration * fps);
const tmpFrames = mkdtempSync(path.join(os.tmpdir(), 'map-dem-'));

console.log(`• rendering 3D DEM flyover (${width}x${height} @ ${fps}fps -> 30fps, ${totalFrames} frames) from ${url}`);

const pyScript = `
import sys, os, base64
from playwright.sync_api import sync_playwright

url, out_dir, w, h, n = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
    )
    page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
    page.on("pageerror", lambda e: print("PAGEERR:", e, file=sys.stderr))
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function("window.__MAP_READY === true", timeout=45000)

    # Pre-warm corridor tiles across key camera waypoints once
    for warm in [0.35, 0.7, 1.0, 0.0]:
        page.evaluate("(u) => window.__setProgress(u, true)", warm)
    print("  tiles pre-warmed, capturing frames...", flush=True)

    for i in range(n):
        u = i / max(1, n - 1)
        page.evaluate("(u) => window.__setProgress(u, false)", u)
        data_url = page.evaluate("() => window.__snapFrame()")
        raw = base64.b64decode(data_url.split(",", 1)[1])
        with open(os.path.join(out_dir, f"f_{i:05d}.jpg"), "wb") as f:
            f.write(raw)
        if i % 5 == 0 or i == n - 1:
            print(f"  map frame {i+1}/{n}", flush=True)
    browser.close()
`;

try {
  const pyStatus = await new Promise((resolve, reject) => {
    const child = spawn('python3', ['-c', pyScript, url, tmpFrames, String(width), String(height), String(totalFrames)], {
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
  if (pyStatus !== 0) process.exit(pyStatus);

  const vfFilters = [];
  if (fps < 30) vfFilters.push('framerate=fps=30');
  if (width < 720) vfFilters.push('scale=720:1280:flags=lanczos');
  const ff = spawnSync(
    'ffmpeg',
    [
      '-y', '-loglevel', 'error',
      '-framerate', String(fps),
      '-i', path.join(tmpFrames, 'f_%05d.jpg'),
      ...(vfFilters.length ? ['-vf', vfFilters.join(',')] : []),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      outAbs,
    ],
    { stdio: 'inherit' },
  );
  if (ff.status !== 0) process.exit(ff.status || 1);
  console.log(`✓ rendered ${path.relative(ROOT, outAbs)}`);
} finally {
  rmSync(tmpFrames, { recursive: true, force: true });
  server.close();
}
