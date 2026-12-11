# Dunwoody High Injury Network: public safety map (demonstration)

A working demonstration of the public map described in City of Dunwoody RFP 26-08, Exhibit A, Task 1.3:
"an interactive, web-hosted map for the public to identify and comment on safety concerns on the High Injury Network."

Built by ChiResearch Technologies, LLC on public data, December 2026. **This is not an official City of Dunwoody site** and has not been reviewed or endorsed by the City.

## What it does

- Shows the nine High Injury Network corridors and three HIN intersections listed in RFP 26-08, Exhibit A, with every fatal crash inside city limits from NHTSA FARS, 2019–2024.
- Lets a resident drop a pin, pick a concern, travel mode and time, and add a comment. Each comment is snapped to its nearest HIN corridor and flagged if it is more than 300 ft off the network. In this demo, comments are kept in the visitor's own browser (localStorage) and are never sent to a server.
- Staff view: a weighted ranking that combines crash and community inputs per mile, illustrating the Task 1.5 prioritization method, plus CSV and GeoJSON export.
- English and Spanish; works on phones; keyboard-reachable controls.

## Data

| Layer | Source | Notes |
|---|---|---|
| HIN corridors | RFP 26-08, Exhibit A (City of Dunwoody 2023 Road Safety Action Plan) | Digitized on U.S. Census TIGER/Line streets between the named limits. 10.4 mi digitized vs 10.1 mi listed; each corridor within 0.2 mi. |
| Fatal crashes | NHTSA FARS, Georgia, 2019–2024, Accident file, via crashapi.nhtsa.dot.gov, read 10 Dec 2026 | 12 crashes / 12 deaths inside city limits. 2024 is NHTSA's first release of that year and may be revised. |
| City limits | U.S. Census Bureau TIGERweb, Incorporated Places, GEOID 1324768 | |
| Base map | © OpenStreetMap contributors (shown in grey) | |

Limits: FARS holds fatal crashes only, so it cannot rank the network on its own. No traffic volumes are used; nothing here is a crash rate.

## Build

`python3 tools/build_data.py` regenerates `hin-data.js` from `data/geometry.json` and `data/crashes.csv`. The site is static: serve the folder with any web server. Leaflet 1.9.4 is vendored under `vendor/leaflet` (BSD-2-Clause, see its LICENSE).
