# SkyTrace development

Read `docs/DEVELOPMENT_GOALS.md` before changing behavior. Update its acceptance state and change log when requirements change, and keep both README languages and both user guides aligned.

- Preserve the date + flight number + origin IATA + destination IATA database uniqueness constraint.
- Airport identifiers, physical locations and historical names are different concepts. Persist airport-version snapshots. Resolve migrations by the flight's local date.
- Source departure and arrival clocks belong to their respective airports. Use IANA time zones and reject DST ambiguity. Mark inferred arrival dates explicitly.
- Never silently invent aircraft, registrations, coordinates, alliance membership or actual flight tracks. External enrichment is optional, exact-match, fill-empty-only and previewed.
- Add concise English comments to non-obvious data logic. Keep the UI free of implementation details unless they help a user correct data.
- Run type checks, relevant data/API regression tests and the production build after relevant changes. Verify affected UI in a browser.
- Never commit personal exports, real ticket numbers, runtime databases, `.env`, API keys, generated screenshots of personal itineraries, or local caches. Use synthetic test fixtures.
- No deployment or GitHub push is implied by local development. Default to loopback-only single-user operation.
