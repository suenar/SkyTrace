# SkyTrace user guide

[简体中文](USER_GUIDE.zh-CN.md) · [Developer README](../README.md)

## Start and choose a language

After installing dependencies, run `python3 start.py --database ./data/my-flights.sqlite` in the project and open http://127.0.0.1:3000. Run `python3 stop.py` when you finish. To switch profiles, stop the service and start it with another database path. An existing file is loaded. A new path creates an empty journal. The database path defaults to `data/skytrace.sqlite` unless you set `SKYTRACE_DB`.

On the original development Mac, the launcher can use the existing Codex Node runtime even if the terminal has no `node` on PATH. See the [README](../README.md) for fresh installations.

Use **Language / 语言** at the top right. Your browser remembers your language choice, and changing it keeps your current filters.

Use the sun/moon button at the top right for day or night mode. Use the adjacent **Theme color** button to choose Pine, Ocean, Plum or Amber for text, frames, backgrounds and maps. The browser saves both preferences. **User guide** in the sidebar opens this manual with chapter navigation. Context links in forms open the relevant chapter in a new tab, keeping your draft intact.

Double-click the generated `dist-demo/SkyTrace-demo.html` to browse fictional maps, statistics, flight timelines and records offline. Use the full local application for importing, editing, exporting and configuring APIs.

Your records are in the local SQLite database. The application has no user accounts or remote synchronization. Keep the server bound to localhost.

## Import records

1. Select **Import** and choose a `.csv`, `.xls` or `.xlsx` file. Maximum: 10 MB and 10,000 nonempty rows.
2. Review **Ready**, **Duplicates**, **Excluded tickets** and **Needs review**. Previewing does not save flights. Completed and upcoming itinerary sheets are recognized; invalid-ticket sheets and refunded / replaced tickets are excluded.
3. Correct invalid rows in the source, or add an **Airport alias**, then preview again. Valid rows can be imported while invalid rows remain excluded.
4. Select **Import … records**. The app rechecks duplicates in one database transaction.

The unique key is departure local date, flight number, origin IATA and destination IATA. Reimporting never overwrites an existing flight. Use **Edit** to correct it. A preview expires after ten minutes and can be committed only once.

Download a template from the import dialog, or use `test/sample.csv`. English templates use field names such as `date`, `flightNumber`, `airline`, `origin`, `destination`. Chinese headers and the corresponding English field names are both accepted. Source sheet names, notes and ticket text are preserved rather than translated.

## Airport and airline identifiers

Airport input accepts IATA codes (PEK), ICAO codes (ZBAA), exact catalogue names and saved aliases. Add unfamiliar local-language spellings under **Airport aliases**. Unknown or ambiguous matches are reported; coordinates are never invented.

Airport location and name follow the flight date. TAO's Liuting and Jiaodong sites are distinct; URC's Diwopu and Tianshan names refer to the same site. The historical catalogue is limited. The editor displays historical names, time zones and notes. Existing records keep snapshots until explicitly edited and saved.

Enter an airline's two-character code or supported company name. The interface uses the curated full airline name (without corporate suffixes); old imported abbreviations remain accepted aliases. Display corrections do not rewrite the stored company identity. A separate stable company identity protects against historical code reuse. The current curated assignments start in 2015. Unknown dates/operators or overlapping code-only matches remain **unresolved**; use an unambiguous company name and extend the sourced catalogue if necessary. Alliance is resolved conservatively by date; **Alliance override** lets you correct a specific flight.

## Times and arrival dates

- **Departure date/time** is local to the origin; **arrival time** is local to the destination. Do not convert the workbook clocks yourself.
- IANA time zones handle winter/summer time. Mainland Chinese flight clocks use Asia/Shanghai, including URC.
- Enter an explicit local arrival date whenever you know it. If omitted, SkyTrace checks dates from departure day −1 to +2 and infers only one positive elapsed duration up to 24 hours. Crossing the date line can mean an earlier local arrival date.
- Repeated or nonexistent DST times remain unknown. Enter actual duration to resolve them. The app does not silently pick one DST offset.
- **≈** marks estimated distance or inferred arrival date. Missing distance uses the airports' great-circle distance, not the drawn curved line. Missing aircraft / registration stays unknown.

## Maps and filters

The atlas, Statistics and Flight journal share filters. Completed flights are shown by default. Change status to see planned or cancelled flights. Destination country / continent filters refer to the arrival airport.

| View / control | Operation |
|---|---|
| 3D globe | Drag to rotate and scroll to zoom. Press Play to start automatic rotation or Pause to stop it. Plain and static satellite basemaps. |
| World map | Drag in any direction; scroll to zoom around the pointer. Longitude wraps across the date line. |
| Airport network | Click a curved connection to inspect its flights. |
| Airport dots | Zoom with the wheel or +/−. Land dots keep the same on-screen size and spacing as the view adds or removes points. Drag after zooming in, use Reset to fit the world, or select an airport to see its routes and flights. |
| Layers | Country, state/province, continent or land-only boundaries; repeated-route display mode. |
| Reset | Restore the default viewpoint. |
| Fullscreen map | Expand the map within the window; use the inward-arrow **Exit fullscreen** button or Escape to return. |

Both geographic views use the same wheel/trackpad gain and bounded zoom range (0.8–120× relative magnification). Pinch gestures have a separate 8× input gain; ordinary scrolling keeps its existing speed. Route heights flatten near the surface, and the camera remains above them. The world map fits the poles at minimum zoom and clamps vertical dragging after zoom, including after resizing. Use **Reset** to recover the default view.

Click blank map space or **Clear selection** to clear selected routes. **⌘ + click** on macOS or **Ctrl + click** on Windows/Linux adds/removes a route; a plain click selects one. The sidebar shows flights for all selected routes. Keyboard users can focus a 2D/network route and press Enter/Space, with the same modifiers. Dragging does not clear selection.

Under **Layers → Map theme**, choose **Match day/night mode**, **Dark** or **Light** for the map’s brightness. The app’s theme color applies in all three settings. Change the route color swatches for destination continents and use **Reset colors for this theme** to restore defaults. The browser stores separate route colors for light and dark maps. Satellite imagery uses the source’s original colors.

Route **color means destination continent**, as shown in the legend. A→B and B→A are different routes. Hover to inspect direction, click for associated flights. Curves are schematic, continuous airport connections. Routes behind the globe or beyond the viewport are naturally hidden.

Repeated routes can be merged at equal width, weighted by flight count, or displayed as separate gently fanned curves. Width is controlled in pixels with modest zoom adjustment; airport dots remain small at close zoom. Zooming reveals more airport codes, country names and finally nearby city/airport names, subject to overlap avoidance. Hidden labels remain available by hovering the airport dot.

### Satellite imagery and boundary detail

**Layers → Globe basemap → High-resolution satellite · NASA online** uses keyless NASA GIBS tiles loaded for the visible area. It is a static August 2004 Blue Marble composite, not live imagery. The maximum tile level is 8; it does not resolve runways or buildings. Use the offline-imagery fallback if loading is slow. The service receives requested tile locations, not your flight table or API credentials. Plain and offline-satellite modes do not require this service.

The flat map renders land, boundaries and routes in one GPU scene, keeping them aligned during pan and zoom. The plain globe uses prepared local geometry instead of calculating all land meshes when opened. State borders load when selected, and switching views reuses data within the page. Zoom reuses route buffers and coalesces wheel input per frame. Boundary detail, gesture gain and the maximum zoom range are unchanged.

Country/state borders use full Natural Earth 1:10-million geometry without the earlier extra simplification. The scale does not mean ten-metre accuracy. Surface alignment reduces parallax, but source generalization, coastlines and imagery dates can still differ. This is not survey or precise legal-boundary data.

## Statistics and editing

The bottom of **Statistics** shows the selected flights by month. Expand a flight to view its aircraft details and local times. Choose a route in the **Popular routes** card to view its flights on the atlas.

Statistics show flight count, distance, known flight duration, physical airport sites, countries/regions and continents. Category percentages use the number of filtered flights; country and continent categories use destinations, while footprint totals use both endpoints. Unknown values remain in the denominator. Click a year to filter it.

Category bars shade from the theme color across each chart. Annual bars use one color. Category cards have the same height, and long lists scroll inside the card. Use **Main model** or **Variant** beside the aircraft heading to update the list and category count. **Main model** groups Boeing B737 MAX8 under Boeing B737 and keeps unrecognized names as entered. **Variant** counts the full aircraft names from the records.

Annual flights and total flight time stay at the top. Drag a three-line handle to reorder the category cards below. The other cards shift as you drag. Hold the pointer near the top or bottom of the screen to scroll the page during a drag. You can also focus the handle and press the arrow keys. The browser saves the card order and aircraft view.

Open **Flight journal** or a recent-flight card to edit. The journal offers search, pagination and per-row edit/delete. Saving an existing flight keeps the current page. If the edit removes that page from the filtered results, the journal shows the last available page. Deletion requires confirmation. Restore a deleted flight by importing it again if you retained the source file.

## API settings and existing-record verification

Open **Data management → Batch flight lookup** and choose a provider to look for missing aircraft types and registrations across all completed flights. On narrow screens, open the same tool from **Flight journal**. Start the batch once, then review each candidate and confirm the fields to save. Skip a record, retry it, or end the batch at any point. A lookup error pauses the batch on that record. Ending the batch preserves updates you already confirmed.

1. Open **Flight journal → API settings**. Load OpenSky's downloaded credential JSON or enter Client ID / Client Secret, then save. Do not enter your login username/password. **Test saved OpenSky credentials** tests the saved credentials only.
2. Enter your AeroDataBox RapidAPI key and plan history window if needed. Saving takes effect without restart, including import previews. Blank inputs keep saved credentials; removal buttons clear the local provider configuration. adsbdb needs no key.
3. Use a row's **Verify and enrich details** action, choose a provider and **Query and preview**. If OpenSky cannot establish the operational callsign, enter a known ICAO callsign; do not guess. Codeshares and operational callsigns can differ from the commercial flight number.
4. Check candidate airports, date, observation times, ICAO24 and aircraft details. Select empty fields to fill; existing values are displayed but preserved. OpenSky/adsbdb require historical-identity confirmation before applying. Changed records, expired previews or ambiguous matches require a fresh lookup.

OpenSky requests use the destination ICAO and a UTC window of at most two days, then match both endpoints, callsign and the origin-local departure date. Observation timestamps are not actual takeoff/landing times. A supplied departure clock also constrains the match. Missing coverage returns no result without modifying the flight.

## Look up an aircraft by registration

In **Add flight / Edit**, enter a registration and choose **Query and preview → adsbdb**, or query from an existing row. Registration alone is sufficient; the rest of the draft can remain incomplete. Results show type, manufacturer, ICAO type, airframe address and current owner when supplied by the source. Select fields and confirm historical identity to fill the form; **Save** is still required to persist the draft.

adsbdb is a current aircraft directory. It does not establish that a registration belonged to the same airframe on the flight date; registration and transponder identities may change or be reused. This release does not invent aircraft age or a complete lifetime history. Manual editing remains available when lookup fails.

## Import lookup and privacy

Import preview retains **AeroDataBox Look up details**: at most ten rows per request, matched by number/date/both airports and any supplied departure clock. Filled rows still require import confirmation. This release uses OpenSky/adsbdb for individual review and add/edit forms.

The panel’s **Queries and privacy** link opens this chapter. OpenSky receives airport/time windows; adsbdb receives airline codes, candidate ICAO24 addresses or an entered registration; AeroDataBox receives flight number/date and may consume plan credits. Names, ticket numbers and notes are never sent. Credentials stay in `data/private/api-settings.json` on the local backend and are never returned by the API. Git ignores this file; keep any configuration backup private. Quotas and historical coverage depend on the service. Small live OpenSky tests succeeded for some coverage; AeroDataBox remains primarily mock-tested.

## Export, backup and corrections

**Export** on the journal downloads the current filtered rows as CSV, XLS or XLSX. Reset filters and select all statuses for a complete tabular export. Derived distance/duration remain blank in exports so that reimporting does not turn estimates into source facts. Manual/API fields and provenance are exported.

Changes are committed to SQLite as soon as an edit, deletion or import succeeds. For a full backup, run `python3 stop.py` and copy the database file you selected at startup. The file also contains aliases and historical snapshots. For a backup while running, use SQLite’s online backup tooling. Keep your database, `.env` and personal exports private. Share the static demo with fictional records.

Historical corrections are maintained in `data/airport-history.json` and `data/airline-history.json`. Refreshing public data does not automatically overwrite existing airport rows or flight snapshots. Review changes and explicitly edit affected flights; see the developer README and data-source notes before broad migrations.

## Data access and software license

See the [Open-source and free flight APIs](FLIGHT_DATA_APIS.md) for free access, historical registration coverage and aircraft-age/history limitations. Imported API details retain a source note; qualifying personal flight records and general API caches have different retention terms.

SkyTrace code is available under [PolyForm Noncommercial 1.0.0](../LICENSE). Commercial use outside its permitted purposes requires separate authorization. Geographic assets retain their own permissions and attribution, listed in [map notices](../public/geo/NOTICE.md).
