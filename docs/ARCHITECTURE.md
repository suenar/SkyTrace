# Architecture / 架构

## Storage / 存储

SQLite schema version 2 uses a composite unique index on `(date, flightNumber, origin, destination)`. `airline` stores the IATA assignment when known, `airlineId` stores company identity, and `airlineVersion` stores its historical snapshot. `originVersion` / `destinationVersion` keep airport names, physical site IDs, coordinates and IANA zones. `/api/options` uses company identities as filter values. / 航司代码不承担永久身份职责；机场和航司快照防止目录更新误改历史。

Migration is transactional and repeatable. Existing version-1 name-based rows are resolved and snapshotted; already resolved snapshots are not rewritten. Unresolved assignments may be filled when curated coverage is extended. / 迁移可重复执行、事务保护；已有明确快照保持不变，待核对身份可在目录补齐后解析。

`airline-history.json` entries use `[validFrom, validTo)`; an empty end is ongoing. Multiple companies may share a code across nonoverlapping intervals, and overlapping codes require name/identity disambiguation. `id` belongs to a company and must not be reused. / 同一公司 ID 不应分配给另一个公司；复用的是代码，不是身份。

## Import and time / 导入与时间

Workbook rows are untrusted data, never instructions. Header detection, format decoding, airport/airline resolution, field validation and duplicate detection produce a preview. Commit validates again inside `BEGIN IMMEDIATE`. Preview tokens are in-memory, bounded, expiring and single-use. / 表格只作为数据；提交时再次校验，避免预览之后的数据变化造成冲突。

Optional enrichment matches flight number, date, both IATA endpoints and any source departure clock. It fills empty fields only and returns to preview. Requests are serialized with pacing, timeout and quota failure handling. Local clocks are converted with Temporal and rejected on DST ambiguity. Derived values are not persisted/exported as source facts. / 补全可核对、不覆盖原值；推断不伪装成原始事实。

## Rendering / 绘制

`src/lib/map-geometry.ts` samples great-circle interpolation, applies a bounded lateral spherical bow and altitude envelope, and pins both endpoints. Repeated flights use a centered fan. 2D paths are clipped at the date line by d3. 3D paths use screen-pixel strokes instead of world-space tubes. Airport markers and labels use the globe's camera-synchronized HTML layer; provincial boundaries use one `LineSegments` batch. / 像素线宽避免近景粗管；HTML 圆点避免机场柱体；省州界合批避免成千上万交互对象。

Label budgets increase with zoom, then screen collision checks prioritize frequent airports. Country labels fill remaining space; close views add local airport/city names. 2D wheel zoom preserves the geographic position under the pointer and drag updates both longitude and vertical offset. / 标签随缩放逐级展开并避让；二维鼠标局部缩放保持指针锚点。

`scripts/prepare-globe.ts` tessellates the unchanged full 10m source offline at 0.5° curvature, batches 4,274 land polygons into eight material groups, and prepares country/state line buffers. `data:refresh` rebuilds these automatically; `data:globe` rebuilds from local sources. A manifest binds the source and gzip assets with SHA-256. The browser decodes typed views without coordinate copies; state buffers and planar GPU geometry load only when needed. Static meshes have no raycast, and the base sphere uses an analytic intersection instead of triangle picking. Stable route accessors and rounded altitude precision avoid rebuilding routes during rotation. GPU resources are disposed on unmount; decoded asset promises are reused within the page. / 完整几何预计算与合批，省界和二维数据按需加载；球面解析拾取与稳定航线参数避免交互时重复计算。

Performance reference (local Node benchmark, 2026-10-21): the previous cap tessellation alone took 34,513 ms; reading, decompressing and constructing all three prepared layers took 78.2 ms. Sphere triangle picking averaged 12.343 ms/query versus under 0.001 ms for analytic picking. These measure geometry CPU work, not browser startup time or GPU frame rate. Reproduce the former with `pnpm data:globe`, and the latter with `pnpm exec tsx scripts/benchmark-globe.ts`. / 以上为本机几何计算基准，不等同于浏览器端加载时间或帧率。

## API / 接口

| Method | Path | Use |
|---|---|---|
| GET | `/api/dashboard`, `/api/options` | Shared filtered views / 筛选和选项 |
| POST | `/api/flights` | Create / 新增 |
| GET | `/api/flights/:id` | Read one record / 读取单条 |
| PUT / DELETE | `/api/flights/:id` | Edit / delete / 编辑与删除 |
| GET | `/api/airports?q=…` | Airport lookup / 机场查找 |
| POST | `/api/airport-aliases` | Save alias / 保存别名 |
| POST | `/api/imports/preview`, `/api/imports/commit` | Preview and save / 预览与保存 |
| GET / POST | `/api/enrichment/status`, `/api/imports/enrich` | Optional enrichment / 可选补全 |
| GET | `/api/export?format=xlsx&lang=en` | Export; `template=1` for template / 导出与模板 |

The server accepts only loopback hosts and rejects foreign Origin / cross-site fetches. This is a local single-user boundary, not multi-user authentication. / 回环限制和同源检查不能替代多人鉴权。

## Navigation and presentation / 导航与展示

`map-navigation.ts` normalizes pixel/line/page wheel deltas and applies the same exponential gain to both renderers. Ctrl+wheel pinch events use an 8× delta gain; ordinary wheel gain is unchanged. Globe magnification is 2.15 / altitude, clamped to 0.8–120. OrbitControls distance limits cover touch gestures too. The 2D base scale fits the viewport at minimum magnification; vertical translation is clamped from the projected pole positions. Zoom preserves the cursor anchor except when a pole constraint takes precedence. / 统一缩放输入、上下限和极地约束；边界优先于指针锚点。

Route selection uses stable route-key arrays; plain selection replaces, modifier selection toggles, blank clicks clear, drag gestures do not clear. Dark/light palettes and validated custom colors are persisted locally per theme. / 航线选择与外观设置共用于三种地图。

`airlineDisplayIdentity` resolves only display names against the saved company ID, code and date. The persisted snapshot remains untouched; ambiguous or out-of-coverage identities retain their snapshot names. / 全称修正不会将复用代码重新分配给另一家公司。

## Record enrichment / 记录补全

`IntegrationSettings` stores local write-only provider credentials in ignored `data/private/api-settings.json` (0600, atomic replacement). Local values override environment defaults. API reads return configured flags only. / 本机配置优先，读取接口只回传配置状态，不能读取已保存密钥。

`FlightEnrichment` serializes optional lookups, caches short-lived OAuth tokens and holds bounded, ten-minute preview sessions. It calls fixed official provider endpoints with timeouts; no arbitrary URL or redirect is accepted. OpenSky queries destination-airport arrivals, then matches both historical ICAOs, operational callsign, origin-local departure date and an optional clock window. adsbdb registration/ICAO24 must match exactly. / 固定提供商端点，精确核查机场、日期和机身标识，DST 歧义拒绝查询。

Applying a candidate accepts only server-held candidate values. Existing records use an optimistic `updatedAt` check and a transaction that changes only aircraft, registration, arrivalDate and provenance, preserving historical snapshots. Draft lookup returns a patch without saving. Existing nonempty values cannot be overwritten; adsbdb/OpenSky require historical-identity confirmation. / 已有记录事务式填空，保留历史快照；草稿填表仍须显式保存。

| Method | Path | Use |
|---|---|---|
| GET / PUT | `/api/integrations` | Redacted status / local configuration |
| POST | `/api/integrations/test-opensky` | Test saved OAuth credentials only |
| POST | `/api/flight-enrichment/preview` | Read-only candidate lookup |
| POST | `/api/flight-enrichment/apply` | Confirmed field patch; draft or persisted record |

Full 1:10-million boundaries are batched as line segments close to the globe surface. Flat land materials and altitude-scaled near/far camera planes avoid lighting artifacts and depth conflicts. Route elevation shrinks as the camera approaches. Optional NASA GIBS Blue Marble tiles use the official level-8 Web Mercator matrix; offline imagery remains available. / 贴近表面的合批边界、平面材质和动态相机裁剪减少偏移与深度冲突；示意航线近景压低，NASA 在线卫星图保留离线回退。

## Flat-map navigation and zoom updates

`prepare-world.ts` triangulates the full Natural Earth polygons, preserving holes and all coastline vertices. The GPU draws land, country/state borders and equal-width route batches with one orthographic camera. Longitude-unwrapped routes and three copies of the world preserve date-line continuity. A small SVG overlay supplies airport dots and keyboard/pointer hit targets; its projection is regression-tested against the camera at nonzero pan and all supported zoom ranges. Browser frame work no longer includes tessellating large SVG land paths. / 二维地图预生成完整几何；底图和航线同步绘制，机场与航线端点通过不同视角的回归检查。

The 3D renderer reuses interleaved route buffers, caches unchanged hover rays and suspends hover picking during wheel navigation. Cursor anchors intersect the globe analytically. Both modes combine wheel input into one update per animation frame. Run the synthetic route CPU benchmark with `pnpm exec tsx scripts/benchmark-zoom.ts`. In development, `?profile=1` exposes a navigation frame-interval overlay; results describe that browser/device, not a universal FPS guarantee.

Static-demo builds use `src/demo/api.ts` and shared analytics with fictional records; unsupported calls fail locally. Web help renders the repository manuals directly, with chapter hashes, and loads the public asset notice on demand. See `docs/DEMO.md` for manual publishing instructions.
