# SkyTrace

[简体中文](README.zh-CN.md) · [User guide](docs/USER_GUIDE.md) · [Development goals](docs/DEVELOPMENT_GOALS.md)

A local, single-user flight journal with SQLite storage, a bilingual React interface, statistics, and interactive 3D / 2D route maps. Routes are schematic airport connections, not recorded aircraft tracks.

## Static demo

[Preview and publish the demo](docs/DEMO.md) · **108 fictional flights; no personal records or backend required.**

[![Synthetic demo preview](docs/demo-preview.svg)](docs/DEMO.md)

```sh
pnpm build:demo
pnpm preview:demo
```

Open http://127.0.0.1:4173. The showcase supports all three map modes, filters, statistics, read-only records, bilingual web help and day/night themes. After uploading this repository, the manually triggered **Publish static demo** workflow can publish `dist-demo/` to GitHub Pages. Add its resulting live URL here; no site has been deployed yet.

## Run locally

Requires Node.js **24+** and pnpm **11**. No cloud account or map API key is required.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open **http://127.0.0.1:3000**. The server binds to loopback only. The database is created at `data/skytrace.sqlite`. Use the language selector for English or Chinese.

```sh
pnpm build
pnpm start
```

The production server still needs the project files and installed dependencies; `dist/` alone is not the backend. Optional settings are documented in `.env.example`. Copy it to `.env` when needed. On the original development machine, `./scripts/run-local.sh` also locates its bundled Node runtime.

## Features

- CRUD with validation and a database unique key: **departure local date + flight number + origin IATA + destination IATA**.
- CSV / XLS / XLSX import preview, duplicate skipping, row errors, invalid-ticket exclusion, filtered export and templates. `test/sample.csv` contains synthetic records.
- IATA / ICAO / multilingual airport aliases, historical airport snapshots, and separate physical sites for relocations.
- Historical airline identities: two-character IATA assignments have date intervals; company IDs remain distinct when a code is reused. Unknown or ambiguous assignments stay unresolved.
- Shared date, airline identity, alliance, aircraft, airport, destination country / continent, status and text filters.
- Statistics and percentages; 3D plain / satellite globe, pannable 2D map and airport network. Continuous curves, pixel-based line widths, frequency weighting or individual flights, zoom-aware labels, country names and a color legend.
- Matched 2D / 3D wheel zoom gain, bounded magnification, polar pan limits, blank-space deselection and Cmd/Ctrl route multi-selection. Dark/light map themes with saved category colors.
- Official airline display names with backward-compatible import aliases.
- Optional AeroDataBox enrichment during import. It requires your own RapidAPI subscription/key and only fills empty fields after exact matching. Historic availability is plan-dependent. See the [free API and aircraft-history review](docs/FLIGHT_DATA_APIS.md).

## 0.3 map detail and record verification

- Separate, faster pinch gain with unchanged two-finger scrolling; 0.8–120× relative zoom supports a Beijing two-airport view. Route heights and camera clipping adapt at close range.
- The flat map renders land, boundaries and batched routes together on the GPU; pan/zoom updates one camera, preserving alignment.
- Prepared, batched globe geometry preserves full detail; state borders load on demand. Rotation and zoom reuse route buffers; pointer anchors intersect only the globe and wheel events are coalesced per frame.
- Full Natural Earth 1:10-million country/state geometry, with corrected surface offsets and depth precision. This is a cartographic scale, not ten-metre accuracy or survey data.
- Optional, keyless NASA GIBS satellite tiles load on demand. Offline Blue Marble remains available. Online imagery is a static August 2004 composite, not live or runway-scale imagery.
- **Flight journal → API settings** stores local OpenSky OAuth2 / AeroDataBox credentials. Existing rows support candidate review and fill-empty-only updates; add/edit forms accept registration-only adsbdb lookups for aircraft type and manufacturer, without a key.
- OpenSky observations are matched by callsign, both airports and origin-local departure date. Current adsbdb registration ownership does not establish historical flight identity, so confirmation is required. Missing manufacture/first-flight dates do not produce an invented age.

Local settings live in Git-ignored `data/private/api-settings.json` (mode 0600), override `.env`, and are never returned by the HTTP API. A small live sample verified OAuth, variable airport coverage and adsbdb matching; this does not guarantee historical coverage. See the [user guide](docs/USER_GUIDE.md) and [Open-source and free flight APIs](docs/FLIGHT_DATA_APIS.md).

## Interface and web guide

The top-right sun/moon button changes the entire application theme and remembers your choice. Map themes/colors remain independent. Form inputs, native dates/selects and action buttons share consistent sizing. General explanations live in **User guide**, with chapter navigation and direct links from the editor/API panel. Both web languages render the corresponding repository manual.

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

Do not commit personal exports, ticket numbers, runtime databases, `.env` or screenshots containing itineraries. Common private-file paths are ignored; review staged files and commit history before publishing. Full backups require a stopped server or a consistent SQLite backup, not copying a live database without its WAL.

For the initial GitHub upload, use the prepared `github-public` branch and the [publication instructions](docs/PUBLISHING.md). Its independent root commit excludes local development history and personal author metadata. The static showcase uses fictional records; never replace them with a personal database export.

Code: [PolyForm Noncommercial 1.0.0](LICENSE). Use outside the license’s permitted purposes requires separate authorization from the copyright holders. This is source-available software with a noncommercial restriction, not OSI open source. Geographic data has separate attribution and licensing: [Data sources](docs/DATA_SOURCES.md). No GitHub publication or hosted deployment is performed automatically.

The license change applies to this revision. Earlier Git revisions retain their MIT license; this change does not revoke permission already granted for those versions.

Display-name corrections are resolved against the saved company ID, code and flight date. Stored historical identity snapshots are not rewritten. Map assets and redistribution conditions are listed in [map notices](public/geo/NOTICE.md).
