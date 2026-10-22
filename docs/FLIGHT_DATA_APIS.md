# Open-source and free flight APIs / 开源与免费航班查询 API

Reviewed 2026-10-19–20. Official documentation plus user-authorized OpenSky/adsbdb sample calls on October 20; no paid subscription or bulk lookup. / 核查日期：2026-10-19 至 20；依据官方资料，并于 20 日使用用户已授权的 OpenSky 凭据和小样本测试，未付费或批量查询。

此页介绍开源资料库、提供免费额度的查询服务，并列出部分付费服务供比较。免费查询不代表服务代码开源。 / This page covers open data directories and free-tier services, with paid services for comparison. Free API access does not imply open-source service code.

## Findings / 结论

There are limited free routes, but no verified, unrestricted free API that reliably resolves arbitrary historical flight numbers worldwide to the actual aircraft and its complete lifetime history. Free website/app views do not establish API access or redistribution rights. / 有限额免费途径，但没有查证到“任意历史日期 + 全球航班号 → 实际注册号 + 完整机身履历”的稳定、无限免费 API。网页可免费查看部分信息，不等于存在同等免费 API 或允许复制数据库。

| Provider | Free access and fit / 免费范围与适用性 |
|---|---|
| **AeroDataBox** | The official [pricing](https://aerodatabox.com/pricing/) lists a RapidAPI free plan; API.Market offers a 7-day, 400-unit trial, and direct ADS-B contributors can earn credits. Units are not requests. History is plan/coverage dependent (the published direct plans show 180/365 days); do not assume those windows for a marketplace free account. / 最接近现有导入流程的候选；免费额度与历史窗口需在实际订阅页确认，不能承诺补齐多年记录。 |
| **OpenSky Network** | [REST API](https://openskynetwork.github.io/opensky-api/rest.html) has free quotas (standard account: 4,000 daily credits per endpoint bucket) and historical flight queries by time/airport/ICAO24. It does not directly resolve a commercial flight number to a tail number. / 可尝试“机场 + 时间 → 呼号 / ICAO24 → 机身资料”的间接候选匹配，仍依赖接收覆盖、呼号与航班号关联及历史身份验证，不能把候选自动当作确定执飞机。注册用户采用 OAuth2。 |
| **adsbdb** | Public, keyless [aircraft lookup](https://www.adsbdb.com/) accepts registration or Mode-S and returns type, manufacturer and owner. It has rate limits; its schema has no manufacture/first-flight date. / 可免费补充已知注册号的基本机身资料；不能按某日航班号查实际执飞机，不能直接提供机龄。其 callsign 航路查询没有日期维度；航路数据另有限制复制的条款，不能整库搬入项目。 |
| **FAA registry** | Free [downloadable registration data](https://www.faa.gov/licenses_certificates/aircraft_certification/aircraft_registry/releasable_aircraft_download) with [schema](https://registry.faa.gov/database/ardata.pdf), including manufacture year and serial number. / 免费数据下载，不是全球航班查询 API；适合美国注册飞机，以制造年份估算机龄，不能证明某天某航班执飞关系。注销记录也不等于完整运营、租赁或维修履历。 |
| **aviationstack** | [Free plan](https://aviationstack.com/pricing): 100 monthly requests for real-time flights; historical flights are a paid feature. / 免费实时接口不能解决旧行程注册号回填；历史查询为付费功能。 |
| **Flightradar24 API** | [Flight Summary](https://fr24api.flightradar24.com/docs/endpoints/flight-summary) supports flight-number/date filters and `reg`, with summaries from 2022-06-01 (plan limits apply). [Subscriptions](https://fr24api.flightradar24.com/subscriptions-and-credits) are separate from website/app subscriptions. [Free sandbox](https://fr24api.flightradar24.com/docs/endpoints/overview) returns static samples; normal API data has a 30-day retention rule. / 能满足技术查询，但不是免费历史 API；长期保存个人数据库还需处理存储授权，不能只比较价格。 |

## Aircraft age and history / 机龄与机身历史

AeroDataBox's [official schema](https://doc.aerodatabox.com/docs/openapi-rapidapi-v1.json) documents `/aircrafts/{searchBy}/{searchParam}`, registration history, and `/all` to return every aircraft associated with a reused registration. Aircraft fields include nullable `ageYears`, `rolloutDate`, `firstFlightDate`, `deliveryDate`, serial number and registration history. These are separate from the flight lookup. / AeroDataBox 另有单架飞机及注册历史接口；注册号也会复用，应查询所有候选并核对有效期、厂家序列号或稳定机身 ID，不能把默认返回的当前飞机套给历史航班。能否取得某架飞机的制造/首飞资料、历史字段，取决于数据库及套餐；现版尚未接入机龄功能。

Store dated evidence, not a permanently fixed “age”: distinguish manufacture date, first-flight date and delivery date; show age at the flight date or today explicitly. A year-only source supports an approximate age, not an exact anniversary. Registration changes, operator changes and airworthiness/maintenance history are different datasets. / 机龄应从有来源的制造或首飞日期计算，并明确“乘机时”或“现在”；交付时间不能直接代替制造时间。只有年份时标注约数，不生成精确日期；注册号变更不能当作完整维护履历。

## Recommendation for this release / 本版处理

Version 0.3 integrates OpenSky candidate verification and adsbdb registration lookup alongside AeroDataBox. Credentials are configured in the journal; saved records and add/edit forms support previewed, fill-empty-only enrichment. Live tests confirmed OAuth and one exact local-date candidate from an international arrival sample, while another airport window had no coverage. Nothing was written to the user’s flights during testing. / 0.3 已集成 OpenSky 候选核查与 adsbdb 注册号查询，保留 AeroDataBox；记录页可配置凭据、预览并只填空缺。实测一个国际机场样本得到唯一当地日期匹配，另一个机场窗口无覆盖，测试未修改用户记录。没有接入私有 App 端点或爬取绕过机制。

[AeroDataBox terms §5.8](https://aerodatabox.com/terms) distinguish reference identifiers and genuine user records from a general API cache. The default cache limit is seven days, while qualifying personal trip records have a retention exception. Free/trial usage requires source attribution. This local personal journal can fit the user-record purpose, but public datasets or reused/shared lookup caches cannot assume that exception. / 个人行程记录与通用缓存的保存权限不同；本应用仅为本人行程补全，不发布 API 返回数据，保留来源。公开仓库只含代码和许可明确的基础数据。具体订阅协议仍需匹配实际用途。

## Matching and evidence / 匹配与证据

OpenSky `/flights/arrival` takes destination ICAO and a UTC window of at most two days. The app matches both estimated airport codes, operational callsign, origin-local date and (when present) a departure-clock window of −30 to +180 minutes. A trusted callsign override is available for nonnumeric or codeshare cases. Otherwise the airline's dated identity and adsbdb's current name/code must agree before deriving an ICAO callsign. Ambiguous/no matches remain unresolved. Observed first/last-seen timestamps are not copied as scheduled or actual departure/arrival times. / 先核对历史航司身份再确定呼号；呼号不确定时可填写有依据的值。ADS-B 首末观测不当作起降时刻，不用于静默修正时区或到达日期。

The ICAO24-to-registration result comes from the **current** adsbdb directory. Each candidate includes source, query time and warnings; the user must confirm historical identity before applying empty fields. The UI preserves conflicting existing values. Current owner/manufacturer/type are preview evidence, not a dated ownership history. No age is derived without a supported manufacture/first-flight date. / 当前注册号映射需要人工核对乘机日期归属，冲突原值保留；制造商、机型和当前所有者不能替代制造年份或完整历史。

OAuth tokens are held only in server memory; stored credentials are write-only through the local API and excluded from Git. Preview sessions expire after ten minutes, are single-use, and reject records modified after preview. Provider errors do not write flight data. / 令牌仅存内存，密钥不回传，预览十分钟有效且只能应用一次，记录改变即拒绝过期结果。
