# SkyTrace

[简体中文](README.zh-CN.md) · [User guide](docs/USER_GUIDE.md) · [Development goals](docs/DEVELOPMENT_GOALS.md)

A local, single-user flight journal with SQLite storage, a bilingual React interface, statistics, and interactive 3D / 2D route maps. Routes are schematic airport connections, not recorded aircraft tracks.

## 1.0.0 static demo

[Preview and publish the demo](docs/DEMO.md) · **108 fictional flights.**

[![Synthetic demo preview](docs/demo-preview.svg)](docs/DEMO.md)

Double-click the generated `dist-demo/SkyTrace-demo.html` to open it in your browser. Share that single file for offline browsing of maps, statistics, the flight timeline and read-only records. To regenerate it, run `pnpm build:demo`. On GitHub, a successful **Verify** workflow run provides the `SkyTrace-demo` download. The manual **Publish static demo** workflow publishes the website to GitHub Pages.

## Run locally

Requires Python **3** and Node.js **24+**. The launcher can find the existing Codex Node runtime on the original development Mac even when the terminal has no `node` on PATH. On a fresh checkout, use pnpm **11** to install dependencies once with `pnpm install --frozen-lockfile`.

```sh
python3 start.py --database ./data/my-flights.sqlite
```

Open **http://127.0.0.1:3000** after starting. Run `python3 stop.py` when you finish. The launcher builds the frontend if it is missing and runs the service in the background on loopback. Pass `--port` to choose another port. Omit `--database` to use `SKYTRACE_DB` (see `.env.example`) or the default `data/skytrace.sqlite`. SQLite commits each successful change immediately. After stopping, copy the selected SQLite file to back it up or use it with another checkout.

Use `pnpm dev` for foreground development and `pnpm build` to refresh the production frontend after source changes. `pnpm start` runs a production server in the foreground.

## Features

- CRUD with validation and a database unique key: **departure local date + flight number + origin IATA + destination IATA**.
- The flight journal stays on your current page when you save edits to an existing flight.
- CSV / XLS / XLSX import preview, duplicate skipping, row errors, invalid-ticket exclusion, filtered export and templates. `test/sample.csv` contains synthetic records.
- IATA / ICAO / multilingual airport aliases, historical airport snapshots, and separate physical sites for relocations.
- Historical airline identities: two-character IATA assignments have date intervals; company IDs remain distinct when a code is reused. Unknown or ambiguous assignments stay unresolved.
- Shared date, airline identity, alliance, aircraft, airport, destination country / continent, status and text filters.
- **Statistics** shows annual flights and total flight time above the reorderable charts. Open a popular route on the atlas, switch between main aircraft models and recorded variants, or browse the monthly flight timeline at the bottom.
- 3D plain / satellite globe with automatic rotation, pannable 2D map and airport network. Continuous curves, pixel-based line widths, frequency weighting or individual flights, zoom-aware labels, country names and a color legend.
- **Airport dots** shows the airports in the current filters on a dotted world map. Zoom with the scroll wheel or the +/− buttons. The map adds land dots as needed while keeping their on-screen size and spacing steady. Drag to pan or select an airport to list its routes.
- Matched 2D / 3D wheel zoom gain, bounded magnification, polar pan limits, blank-space deselection and Cmd/Ctrl route multi-selection. Dark/light map themes with saved category colors.
- Official airline display names with backward-compatible import aliases.
- Optional AeroDataBox enrichment during import. It requires your own RapidAPI subscription/key and only fills empty fields after exact matching. Historic availability is plan-dependent. See the [free API and aircraft-history review](docs/FLIGHT_DATA_APIS.md).

## Map detail and record verification

- Separate, faster pinch gain with unchanged two-finger scrolling; 0.8–120× relative zoom supports a Beijing two-airport view. Route heights and camera clipping adapt at close range.
- The flat map renders land, boundaries and batched routes together on the GPU; pan/zoom updates one camera, preserving alignment.
- Prepared, batched globe geometry preserves full detail; state borders load on demand. Rotation and zoom reuse route buffers; pointer anchors intersect only the globe and wheel events are coalesced per frame.
- Full Natural Earth 1:10-million country/state geometry, with corrected surface offsets and depth precision. This is a cartographic scale, not ten-metre accuracy or survey data.
- Optional, keyless NASA GIBS satellite tiles load on demand. Offline Blue Marble remains available. Online imagery is a static August 2004 composite, not live or runway-scale imagery.
- **Flight journal → API settings** stores local OpenSky OAuth2 / AeroDataBox credentials. Existing rows support candidate review and fill-empty-only updates; add/edit forms accept registration-only adsbdb lookups for aircraft type and manufacturer, without a key.
- **Data management → Batch flight lookup** checks aircraft and registration gaps across completed flights using the selected provider. Review each candidate and confirm it before saving.
- OpenSky observations are matched by callsign, both airports and origin-local departure date. Current adsbdb registration ownership does not establish historical flight identity, so confirmation is required. Missing manufacture/first-flight dates do not produce an invented age.

Local settings live in Git-ignored `data/private/api-settings.json` (mode 0600), override `.env`, and are never returned by the HTTP API. A small live sample verified OAuth, variable airport coverage and adsbdb matching; this does not guarantee historical coverage. See the [user guide](docs/USER_GUIDE.md) and [Open-source and free flight APIs](docs/FLIGHT_DATA_APIS.md).

## Interface and web guide

Use the top-right sun/moon button for day or night mode and the adjacent palette button to recolor text, the page, cards, forms and maps. Both preferences are saved in the browser. Under **Layers → Map theme**, choose whether the map follows day/night mode or uses a fixed light or dark appearance. Route colors by destination continent can also be customized there. **User guide** renders the manual in your selected language.

## Development

```sh
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
pnpm run import 'path/to/flights.xls'          # preview only
pnpm run import 'path/to/flights.xls' --commit # save valid rows
pnpm data:world                           # rebuild GPU flat-map assets
pnpm data:globe                           # rebuild globe assets from local public sources
pnpm exec tsx scripts/benchmark-zoom.ts   # synthetic route-update CPU benchmark
pnpm exec tsx scripts/prepare-demo-preview.ts # regenerate the synthetic README illustration
pnpm exec tsx scripts/benchmark-globe.ts  # local geometry loading / picking benchmark
pnpm data:refresh --geometry-only         # refresh map boundaries only
pnpm data:refresh                         # fetch public base data
```

| Directory | Responsibility |
|---|---|
| `server/` | Express API, SQLite migrations, import/export, history, time zones, enrichment |
| `shared/` | Data contracts |
| `src/` | React interface, translations and map geometry |
| `data/` | Public airport catalogue, aliases and curated historical assignments |
| `public/geo/` | Locally served geographic assets |
| `tests/` | Synthetic database, API, DST, import, enrichment and route regressions |

`docs/DEVELOPMENT_GOALS.md` is the acceptance baseline. Update it when requirements change, keep both README / guide languages aligned, and comment non-obvious logic in English. GitHub Actions runs the tests and production build on Node 24.

## Data model and limits

Airport code, physical site and historical name are separate. Flight snapshots prevent catalogue refreshes from moving old flights. TAO relocations and URC naming changes are curated; this is **not** a complete world airport-history database. Aircraft and registration values remain unknown unless supplied or matched by the optional API.

Flight clocks belong to their respective airports. IANA zones include historical DST. Arrival-date inference considers departure date −1 through +2, and accepts only one positive duration up to 24 hours. DST ambiguity stays unresolved. This is a heuristic, not verification of actual flight duration.

Airline history currently covers a curated set from 2015 onwards. Open-ended code assignments reflect the current dataset, not a guarantee about future operations. Extend `data/airline-history.json` with sourced intervals when a code changes hands. Overlapping code assignments require an unambiguous company name/identity. Statistics group known airlines by stable identity, not code alone; unresolved rows are separated by date and source name/code.

Alliance history is also curated, with an explicit per-flight override. Local use needs no network after installation; public-data refresh, online satellite tiles and optional flight enrichment do. Large WebGL dependencies are lazy-loaded. Very large datasets and all possible historical operators are outside this first release's validation scope.

## Privacy and licensing

Do not commit personal exports, ticket numbers, runtime databases, `.env` or screenshots containing itineraries. Common private-file paths are ignored; review staged files and commit history before publishing. Stop the service before copying the selected SQLite file, or use SQLite’s online backup tooling while it is running.

For the initial GitHub upload, use the prepared `github-public` branch and the [publication instructions](docs/PUBLISHING.md). Its independent root commit excludes local development history and personal author metadata. The static showcase uses fictional records; never replace them with a personal database export.

Code: [PolyForm Noncommercial 1.0.0](LICENSE). Use outside the license’s permitted purposes requires separate authorization from the copyright holders. This is source-available software with a noncommercial restriction, not OSI open source. Geographic data has separate attribution and licensing: [Data sources](docs/DATA_SOURCES.md). No GitHub publication or hosted deployment is performed automatically.

The license change applies to this revision. Earlier Git revisions retain their MIT license; this change does not revoke permission already granted for those versions.

Display-name corrections are resolved against the saved company ID, code and flight date. Stored historical identity snapshots are not rewritten. Map assets and redistribution conditions are listed in [map notices](public/geo/NOTICE.md).
