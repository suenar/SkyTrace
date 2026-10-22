# Data sources / 数据来源

Project code uses PolyForm Noncommercial 1.0.0. Bundled third-party data retains its own terms; see [map notices](../public/geo/NOTICE.md). / 项目代码采用非商用许可，第三方基础数据保留各自条款，不被重新许可。

| Resource / 资源 | Source and terms / 来源与条款 | Processing / 处理 |
|---|---|---|
| Airports / 机场 | [OurAirports data](https://ourairports.com/data/), public domain / 公共领域 | Keep IATA-coded airports; derive time zone; retain ICAO, coordinates and country. / 保留带 IATA 的机场、ICAO、坐标、国家并派生时区。 |
| Countries / 国界 | [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/), public domain | Official [1:10m admin-0](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip), full geometry, selected properties and 5-decimal coordinates. / 官方 1:1000 万数据，保留几何，精简属性，坐标保留五位小数。 |
| Provinces / 省州界 | [Natural Earth admin-1 lines](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces_lines.zip), public domain | Full 1:10m lines, remove empty geometries and round coordinates to 5 decimals; no line simplification. / 完整 1:1000 万线条，移除空几何并保留五位小数，不做额外折线简化。 |
| Satellite / 卫星 | [NASA SVS Blue Marble, item 2915](https://svs.gsfc.nasa.gov/2915/), under [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/); full credit in [NOTICE](../public/geo/NOTICE.md) | Unmodified official 2048 × 1024 PNG, suitable for factual map display with attribution and no endorsement. / 官方原始静态 PNG，信息展示使用，保留署名，不暗示官方背书。 |
| Online satellite / 在线卫星 | [NASA GIBS Blue Marble metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/BlueMarble_NextGeneration.json), NASA Earth Observatory / MODIS; NASA media guidelines | Static August 2004 composite, Web Mercator WMTS through level 8; requested on demand, tiles not bundled. / 2004 年 8 月静态合成，最高 8 级，按需请求，不打包在线卫星图。 |
| Time zone lookup / 时区匹配 | [geo-tz](https://github.com/evansiroky/node-geo-tz) and [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder#licenses); © OpenStreetMap contributors | Boundary data is ODbL; code is MIT. Derived time-zone assignments in `data/airports.json` are supplied under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). CN clocks are explicitly corrected to Asia/Shanghai. / 边界数据为 ODbL，代码为 MIT；派生时区字段遵循 ODbL，中国大陆航班统一修正为北京时间。 |
| Time conversion / 时间换算 | [IANA tz database](https://www.iana.org/time-zones), Node/ICU + Temporal | Historical DST rules; runtime updates can update tz rules. / 历史冬夏令时；运行环境更新可能更新时区规则。 |

`data/sources.json` records URLs, hashes, download dates and package distribution where applicable. `scripts/fetch-data.ts` is the reproducible transformation. The source airport CSV is fetched through the jsDelivr mirror if needed. Package versions are pinned in `pnpm-lock.yaml`. Preserve attribution and upstream terms when redistributing data. / 来源清单记录 URL、哈希、日期与包分发版本，处理脚本可重建数据。重新分发时保留署名及原始条款。

## Historical overrides / 历史修正

- **TAO:** transition to Jiaodong on 2021-08-12, with separate Liuting/Jiaodong site IDs. Sources: [Qingdao government notice](https://www.qingdao.gov.cn/zwgk/xxgk/jtys/ywfl/ysgl/202107/t20210712_3171203.shtml), [CAAC transition report](https://www.caac.gov.cn/XWZX/HYDT/202108/t20210813_208858.html). / 2021-08-12 转场，两个物理地点独立。
- **URC:** same site, renamed from Diwopu to Tianshan. March 2025 is the approval announcement; this app uses 2025-07-10 as the operational display-name boundary based on the tower report. Sources: [Xinjiang government](https://www.xinjiang.gov.cn/xinjiang/dzdt/202503/5de7cdd487264add8957044b74632d28.shtml), [Xinjiang ATC operational report](https://www.ccaonline.cn/zhuanqu/新疆空管局/kgjdt/1090256.html). / 同址更名，区分审批日期与运行名称切换，显示采用 7 月 10 日，不宣称是唯一法律生效日。
- Dates such as 1900 in historical overrides are coverage sentinels, not airport opening dates. Other airports currently use catalogue locations unless a sourced override is added. / 1900 等日期为覆盖区间哨兵，不代表机场启用时间；其他机场目前按目录地点处理。
- Airlines are a small curated list, not a redistributed IATA coding database. The identity model supports reused and concurrently ambiguous designators; [IATA's official lookup](https://www.iata.org/codes/) documents controlled duplicates. Current assignments have a 2015 coverage start and an open end unless a sourced termination is known. / 航司不是完整 IATA 商业数据库；模型支持复用及同日歧义，当前维护范围自 2015 年起，已知结束时才填写截止日期。
- Alliance coverage is deliberately limited to the curated airlines from 2015 onwards; China Southern switches out of SkyTeam from 2019. Other historical changes require explicit maintenance or per-flight overrides. / 联盟覆盖有限，不能用于推断全部历史航司；可逐条覆盖。

## Optional flight API / 可选航班 API

[AeroDataBox pricing](https://aerodatabox.com/pricing/) and [API specification](https://doc.aerodatabox.com/docs/openapi-rapidapi-v1.json) describe provider-dependent quotas, historical windows and aircraft fields. This implementation uses the RapidAPI flight-number/date endpoint. No API key or provider response is bundled. AeroDataBox remains mock-tested. / 配额、历史窗口、机型与注册号取决于提供商；仓库不包含 key 或真实行程响应，AeroDataBox 仍以合成响应测试。

[Aviationstack plans](https://aviationstack.com/pricing) and [Flightradar24 flight-summary documentation](https://fr24api.flightradar24.com/docs/endpoints/flight-summary) were reviewed as alternatives, but are not integrated. Free live-flight access should not be presented as free historical-flight access. / 两者已作为候选调研但未集成，免费实时查询不等于免费历史查询。

## Display conventions / 展示规则

Natural Earth boundaries and airport country/continent assignments are used as source classifications, not jurisdictional claims. 3D / 2D route curves deliberately bend for readability; great-circle distance is calculated independently. / 边界与机场国家、大洲使用来源分类；视觉曲线为可读性弯曲，里程独立按大圆计算。

## Review · 2026-10-19 / 本轮复核

Map texture now comes directly from NASA SVS; no sample image of uncertain provenance remains. Natural Earth permits redistribution in public-domain form. Third-party terms survive the project license change. / 地球贴图已直接替换为 NASA 官方来源；Natural Earth 为公共领域，随仓库分发时保留来源说明。

Airline display-name corrections are sourced per entry in `data/airline-history.json` (`nameSource`): Air China, China Eastern, China Southern, United, ANA and Beijing Capital. Full passenger-facing names omit corporate suffixes; older spellings remain aliases. / 航司采用完整展示名称，省略“股份有限公司”等法人后缀；旧简称仍作为输入别名。

See [flight / aircraft API review](FLIGHT_DATA_APIS.md) for free-plan limitations, aircraft age/history fields and retention rules. / 免费接口、机龄与历史数据的范围、保存限制见专项调研。

## OpenSky / adsbdb · 2026-10-20

[OpenSky REST](https://openskynetwork.github.io/opensky-api/rest.html#authentication) uses OAuth2 client credentials. Small user-authorized tests verified token exchange and airport-arrival queries: coverage varied by airport/date. The app matches observed callsign, both estimated airports and local departure date before looking up ICAO24 via [adsbdb](https://github.com/mrjackwills/adsbdb). Its keyless aircraft endpoint provides current registration/type/manufacturer/owner, not historical identity or manufacture dates. No raw private itinerary response or credential is redistributed. / 已获用户授权的小样本验证 OAuth2 和机场到达查询，覆盖随机场日期变化。adsbdb 只用于航空公司代码核对及单机资料，不复制其 callsign 航路数据库，不把当前归属当作历史证明。公开仓库不保存私人响应或密钥。

Natural Earth is cartographically generalized even at 1:10-million scale. NASA imagery has its own spatial resolution and acquisition date; more detailed outlines do not make either source survey-grade. / 更细粒度仍不等于测绘精度，边界绘制时的简化和影像年代差异应保留说明。
