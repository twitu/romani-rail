# Romani Rail

Find every place you can reach on **one night train** in India. Go to sleep on the train, wake up in a new city, spend the day, and pick the next night.

The whole app runs in the browser. There is no server and no database. `npm run build` makes a static folder (`dist/`) that you can host anywhere.

## How it works

- `scripts/build_data.py` turns the community [Indian Railways GTFS feed](https://github.com/Neo2308/indianrailways-gtfs) (refreshed May and Aug 2026) into one JSON file, `public/data/rail.json` (about 1.8 MB, 0.6 MB gzipped).
- `src/engine.ts` answers "where can I sleep my way to?" in the browser. It tracks day rollovers, running days, and how many hours you sleep aboard (23:00 to 05:00).
- `src/map.ts` draws the answer with MapLibre GL on free OpenFreeMap tiles. No API key is needed.
- `src/plan.ts` plans a route from one city to another, hopping through cities by night train (beam search over the overnight graph, weekday-aware). Each hop arrives in the morning and leaves the same evening.
- Trips, plans, dates and night rules are kept in the URL hash, so a link restores the whole view.

## Run it

```sh
npm install
npm run dev        # development
npm test           # engine tests
npm run build      # static site in dist/
npm run data       # re-download the feed and rebuild public/data/rail.json
```

## Known limits

- The feed has no coach classes. "Likely to have berths" is a guess from train number, name and distance.
- Only regular year-round trains are included. Dated special trains are dropped.
- Routes join stops with straight lines, not the real track.
- Timetables change: confirm on the official railway site before you book.
- The upstream feed states no licence. Settle that before you publish a public copy.
- Optional live status uses your own [Railcore](https://railcore.tech) key, pasted in About and stored in your browser. Their terms ask that keys stay on servers, and CORS is undocumented, so it may fail.

The first version (2017 data, Leaflet, sql.js) is kept in `legacy-2017/`. The case for open railway data is in `docs/why-railway-data.md`. Decisions are in `docs/decisions.md`.
