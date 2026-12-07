# Decisions

- 2026-12-07 Data source is the Neo2308 Indian Railways GTFS feed (refreshed May and Aug 2026), replacing the 2017 data.gov.in sheet. Build script: `scripts/build_data.py`. The repo states no licence, so do not publish or redistribute the built data until the licence question is settled.
- 2026-12-07 Fully client side: static bundle, the timetable ships as one JSON asset, every query runs in the browser. No server.
- 2026-12-07 Class data is not in the feed. "Berths likely" is a guess from train number (first digit 0, 1 or 2), name tokens (chair cars and locals excluded) and distance. Label it as a guess in the UI.
- 2026-12-07 Basemap is OpenFreeMap vector tiles through MapLibre GL (no key). Route lines join stops with straight segments, because the feed has no track geometry.
- 2026-12-07 Live status is optional and bring-your-own-key. Railcore terms forbid keys in browser code, so ship no key and keep the core working without it. CORS for Railcore is not documented.
- 2026-12-07 The old 2017 files live in `legacy-2017/` as the regression oracle for the engine (HWH, 19-22h depart, 6-10h arrive).
- 2026-12-07 Engine checked against the 2017 SQL oracle (HWH, 19-22h depart, 6-10h arrive, 6-10h ride): 10 of 14 new destinations match the old 28. The rest differ because trains changed (13033 moved from 21:25 to 23:35, 12152 no longer calls at Howrah), not because of an engine bug.
- 2026-12-07 Trips never return to a place already slept in, and the weekday filter advances by the arrival day when the user continues a trip.
- 2026-12-07 Data refresh runs monthly in `.github/workflows/refresh-data.yml` and opens a PR. Nothing is pushed or published without the user's say-so.
- 2026-12-07 The berth checkbox only removes trips under 250 km. Chair-car and local trains are already dropped at build time, so the label says so.
- 2026-12-07 `build_data.py` fails below 2,500 kept trains, and its special-train cutoff is the feed horizon minus 60 days, so a stale feed cannot silently empty the app.
- 2026-12-07 Wording: the action is "Hop through {city}", never "Sleep in". A trip is a list of hops, each one night train.
- 2026-12-07 Route planner: from city A to city B in at most 1-4 night hops, a day in each middle city. With no date chosen it tries every start weekday, so each plan is feasible on a real day.
- 2026-12-07 Night rules are touch sliders (leave, arrive, ride) plus a three-week date strip, collapsed by default. On phones the panel is a three-position bottom sheet (peek, half, full).
- 2026-12-07: Each hop of a planned route offers alternate trains ("Change train"). Only trains that keep later hops workable are listed. Choices are not saved in the share hash; "Edit this route" saves them.
