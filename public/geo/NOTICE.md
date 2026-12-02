# Map asset notices

These assets retain their upstream terms; the application's noncommercial software license does not relicense them.

- `countries.json` and `provinces.json`: Natural Earth, public-domain geographic data. Commercial use, modification and redistribution are permitted. Source and terms: https://www.naturalearthdata.com/about/terms-of-use/ . Full 1:10-million geometry with property selection and five-decimal coordinate rounding by SkyTrace; source hashes in `data/sources.json`.
- `world-*.bin.gz` and `world-manifest.json`: full-detail planar geometry derived from the same Natural Earth sources, prepared by `scripts/prepare-world.ts`; no additional coordinate simplification. Source and asset SHA-256 hashes are recorded. These derivatives retain public-domain status.
- `airport-land.bin.gz`: a projected land mask sampled from the same public-domain Natural Earth country geometry. Airport dots uses this mask to place evenly spaced points at each zoom. The asset includes the source SHA-256 hash.
- `globe-*.bin.gz` and `globe-manifest.json`: prepared render buffers and label centroids derived from those same full-resolution Natural Earth files, without coordinate simplification. `scripts/prepare-globe.ts` records source and asset SHA-256 hashes in the manifest. These derivatives retain the source's public-domain status.
- `earth-blue-marble.png`: unmodified 2048 × 1024 Blue Marble texture, downloaded directly from NASA SVS, https://svs.gsfc.nasa.gov/2915/ . Asset: https://svs.gsfc.nasa.gov/vis/a000000/a002900/a002915/bluemarble-2048.png . Credit: NASA/Goddard Space Flight Center Scientific Visualization Studio; Reto Stockli (NASA/GSFC) and NASA Earth Observatory.

NASA permits factual educational/informational use, including web pages and computer simulations, subject to its media guidelines: https://www.nasa.gov/nasa-brand-center/images-and-media/ . Preserve attribution; do not imply NASA endorsement. No NASA logo, identifiable person or third-party copyright restriction is attached to this texture on its source page. NASA branding and other third-party materials are not covered by this permission. This project uses the image as a static geographic background, not as a logo or promotional endorsement.

## 中文

地图资源保留上游许可，不受本项目代码的非商用许可重新限制。Natural Earth 国界、省州界数据属于公共领域，允许修改与再分发。卫星贴图为 NASA 官方页面直接下载的原始 PNG，按照 NASA 媒体使用指南用于地理信息展示；保留上述署名，不暗示 NASA 为本项目背书。来源、下载日期和校验值见 `data/sources.json`。图片是静态合成影像，不是实时卫星数据。

## Optional online imagery / 可选在线影像

The globe can request `BlueMarble_NextGeneration` from NASA GIBS. Credit: NASA Earth Observatory / MODIS, Blue Marble (August 2004), served by NASA GIBS. [Layer metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/BlueMarble_NextGeneration.json), [WMTS access documentation](https://nasa-gibs.github.io/gibs-api-docs/access-basics/). Use follows the NASA media guidelines linked above; no endorsement is implied. Tiles are loaded on demand and are not included in the repository. This static product uses the Web Mercator level-8 matrix, with no coverage beyond its approximately ±85° latitude limit.

在线模式使用 NASA GIBS 发布的 2004 年 8 月 Blue Marble 静态产品，遵循上述 NASA 媒体使用规则并保留署名。在线卫星图不随仓库分发，Web Mercator 不覆盖约南北纬 85° 以外区域；可切换离线贴图查看极区。
