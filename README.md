# Georgios' Map Maker

Builds battle maps for Foundry VTT from a description. Claude interviews you, writes a scene plan, and a deterministic generator assembles the map from your own 2-Minute Tabletop Dungeondraft packs: walls, floors, doors, furniture, clutter and lights. You get 3 versions with different looks, pick one, and build the Foundry scene with walls, doors and lights already placed. You can open any map in Dungeondraft, edit it, save, and your edits come back and survive regeneration.

Design: [DESIGN.md](DESIGN.md). Status of each part: [Status](#status).

## What you need

- Windows PC with Node.js 20+ (tested on Node 24)
- Your 2-Minute Tabletop Dungeondraft packs (tested with Volumes 1 to 12 plus PLUS in `D:\DND Assets`)
- Dungeondraft 1.2.0.1 (for hand edits)
- Foundry VTT v13 or v14 (tested on 14.370), on this PC or hosted
- Claude: Claude Code signed in with your subscription (used through `claude -p`), or an Anthropic API key

## Setup

```powershell
cd georgios-map-maker
npm install
npm run index -- --root "D:\DND Assets"    # about 1 minute the first time, seconds after
npm test                                    # 189 tests
```

`npm run index` writes `data/asset-index.json` and `data/index-report.md` (type coverage and lookalike groups). `data/` lists 2MT asset names; keep it out of public repositories.

The generator also needs the vision tags in `data/asset-tags.json`: what each piece is, which way it faces, where it goes, and which floors, walls and doors suit medieval and gothic maps. They were made once by Claude agents looking at contact sheets (`tools/vision/`); `node tools/vision/merge.mjs` rebuilds the file from the tag batches in `data/vision/`. To tag more packs, add them to `tools/vision/packs.txt`, run `node tools/vision/prepare.mjs <batches> data/vision`, render sheets with `asset-sheet.ts --ids`, tag them with agents following `ROLES.md`, and check each batch with `check.mjs`.

## Run

```powershell
npm run serve                                # claude -p backend, your Claude subscription
$env:GMM_BACKEND="api"; $env:ANTHROPIC_API_KEY="sk-..."; npm run serve   # API backend
```

The companion listens on `http://127.0.0.1:47110` only and writes a token to `data/companion-token.txt`.
Options: `GMM_PORT`, `GMM_MODEL` (for `claude -p`, e.g. `opus` or `sonnet`), `GMM_CLAUDE` (path to claude.exe; by default it finds the one bundled with the VS Code extension), `GMM_DD_EXE` (Dungeondraft path).

In subscription mode the companion removes `ANTHROPIC_API_KEY` from the environment of `claude -p`, because a set key would switch it to API billing.

## Foundry module

The module is in [foundry-module/](foundry-module/). Copy that folder to your Foundry `Data/modules/georgios-map-maker` (already done on this PC; Foundry runs that copy, so copy `scripts/main.js` again after the module changes), enable it in a world, then in **Configure Settings > Georgios' Map Maker** paste the token from `data/companion-token.txt`. The token is stored only in your browser.

Open the panel with the **Map Maker** button in the Scenes sidebar (GM only), or `game.modules.get("georgios-map-maker").api.open()`.

1. Describe the map. Claude may ask a few questions.
2. Click a version to pick it.
3. **Build scene** uploads the render to `Data/georgios-map-maker/` and creates the scene with walls, doors and lights (or updates the scene it made before).
4. Ask for changes in the chat ("remove the chairs from table 3", "keep the bar, re-roll the rest").
5. **Open in Dungeondraft**, edit, save with Ctrl+S: the companion sees the save, locks your edits, and the panel refreshes. **Build scene** again to update Foundry.
6. **Enable packs in Dungeondraft** adds the map's packs to Dungeondraft's active packs (Dungeondraft must be closed; a backup of its config is kept).

### The clock

A bar at the top of the screen shows the time of day to everyone: eight segments of day (from 06:00) and eight of night (from 18:00), 1.5 hours each, with a sun or a moon and the segment's name. Hover over it for the hours. The GM's button at its end moves the clock one segment on; right-click it to go one back. Click the sun or moon to fold the bar down to that icon (and the GM's button), and click it again to unfold. Drag the bar anywhere; double-click it to put it back at the top. Each player's browser keeps its own placement. The clock is Foundry's world time, so dnd5e's calendar, rests and anything else that keeps time move it too.

Every scene's light follows the clock. The darkness level fades to the new segment's over 6 seconds. By day the scene has Global Illumination, so the players see everything in their line of sight (dim light at dawn and dusk, bright light the rest of the day). At night it goes out, and they see their own vision range plus whatever lamps and fires light. The module's lamps and fires come on at dawn, dusk and night and are off in full daylight. Every room has a light (a wall sconce, torch, lantern or candle), hearths, ovens and forges burn, the public buildings (taverns, inns, shops and services, temples, the keep, mansions, the garrison, gatehouses, stables) have a torch by their street door, braziers stand at the city gates and on market squares, lanterns line the piers and bridges, and the streets in town have lamps about every 35 ft (a lantern on a house wall that fronts the street, else a standing torch at the street's edge). Roads out in the country stay dark. Homes, warehouses and the secret dens have no torch outside. Older maps are drawn again with their lights the first time the GM opens them (the companion must be running). A city scene switches at nightfall to a night picture of the city seen from above: the city dimmed to a cold blue, lit windows in most houses, lamps down every street and round the squares, torches on the wall's towers, fires at the gates, lanterns on the piers, the keep and the inns brightest, and a warm haze where the lights crowd. At first light it switches back. The night picture is drawn the first time the GM opens a city scene (about a second to four, by the city's size) and again whenever the city is drawn again. World maps darken less at night, so they stay readable. To keep a scene out of it (a crypt, a dungeon), tick **Darkness Level Lock** in its Scene Configuration (Lighting tab): the clock leaves locked scenes alone.

### The calendar and the weather

The bar also shows the date from the world's calendar (dnd5e's calendar setting; Simplified Gregorian unless you pick another), with an icon for the weather. Hover over the date for the weekday, the season and the weather. Stepping past midnight moves the date on; stepping back over it moves it back.

The GM clicks the date to open **Time and weather**:
- **Skip**: a number of segments, days or weeks, back or forward.
- **Go to**: a day, month and year, and a time of day. Use it once to set the campaign's date (a new world starts on 1 January of year 0).
- **Weather**: "By the season" (the default), or one weather pinned until you set it back.

By the season, every new segment the weather may change, by percentage chances that depend on the season and on the weather now, and it moves a step at a time: clear, overcast, drizzle, rain, thunderstorm on the way up and back down; light snow, snow, blizzard in the cold; mist and fog between clear and overcast; wind and falling leaves in autumn. A clear sky never turns straight to rain or snow, and a blizzard eases to snow first. The dialog and the GM's tooltip on the date show the next segment's chances. Over a long run (my pick of a temperate climate with cold winters, in foundry-module/scripts/weather.js `NEXT`; every row adds up to 100, edit them to change the climate): winter is about a third clear, a quarter overcast, a fifth some kind of snow (blizzards about 1%), the rest mist, fog and drizzle; summer is about 60% clear, with drizzle, rain and thunderstorms 16% of the time; each kind of weather lasts about 2 to 4 hours, a clear spell about 7 to 12. A weather the season has no chances for (snow left over into spring) eases a step toward clear. The active GM's client records the weather of each segment, so every player and every scene shows the same, stepping back brings back the weather you had, and after you pin a weather and set it back to the season, the weather carries on from the one you pinned.

Foundry draws the weather (its own rain, thunderstorm, fog, snow, blizzard and autumn leaves effects, set stronger than Foundry's defaults so they show on a street map; each step heavier than the last: drizzle is short scattered drops, rain long streaks, a thunderstorm dense slanting streaks in a haze; light snow is dim flakes, snow two layers, a blizzard two fast layers in a whiteout; mist a thin haze, fog a thick one) on the module's city scenes, street maps and battle maps; world maps and scenes the module did not make get none. When the weather changes, the old effect fades out and the new one fades in. Snowflakes are drawn at one size everywhere: Foundry sizes them in scene pixels, so on a city scene (ten times coarser than a battle map) they were as big as houses and looked like snow lying on the roofs; the module draws them 3 times smaller there. At night the weather shows mostly near lamps and fires, since Foundry lights it with the map. A scene with its own weather set in Scene Configuration keeps that one. Rain and snow stay out of buildings: each map carries a hidden region named "Indoors (no weather)" with Foundry's Suppress Weather behaviour over its buildings (on an enclosed map, over everything but the approach). Maps built before get the region when the GM loads the world (the companion must be running); a map without it gets no weather. Bad weather dims the day: overcast, fog and rain a little, a thunderstorm or blizzard enough to light the lamps. Night is unchanged. The weather is an overlay only: the maps themselves never change with the season.

## Cities

Cities from Azgaar's Fantasy Map Generator (the azgaar-foundry import) open as scenes:

1. On the world map, open a city's pin and click its **City Map** link (or call `game.modules.get("georgios-map-maker").api.openCity(url, name)`). Confirm, and the companion fetches the city's layout from watabou's Medieval Fantasy City Generator (headless Edge), draws it with your 2MT textures at 25 or 50 ft per square, and opens it for everyone with pins on its places: market, the castle's keep, temple, a tavern by the main gate, the main gate, the docks. It takes about 10 seconds.
2. While the players look at the city, the places build in the background (interiors first). A grey pin turns white when its battle map is ready; double-click it to open the map (Shift + double-click shows it to everyone). In a test, six places were ready in about 100 seconds.
3. To build any other spot, pick **Map an area** in the left toolbar's **Georgios: Maps** group (the map), drag a box on the city scene and confirm. The box shows its size in feet and stops growing at about 390 ft; that area becomes a street-level battle map (real building outlines, cobbled streets, city walls with towers, piers, market stalls, street clutter).
4. Street-level maps show every building from inside: floor, walls, a door and windows, rooms with doors between them, and furniture by room (homes with a hearth, beds and a table; a bar in the tavern; pews in the church; hall, dining room, kitchen and chambers in the keep; stores in warehouses; hay in stables). The city scene keeps its roofs. Street maps built before this change are rebuilt once, the first time the GM opens them.
5. Every city has shops: a blacksmith by a gate, a merchant on the market square, a baker and a butcher near it, a herbalist and a potion maker a walk away, a fishmonger by the water; a city adds an armourer, tailor, cobbler, chandler, potter and carpenter, a large city a jeweller, a bookseller and more. Each shop has a pin with its trade's icon; double-click it for a map of the shop and its street. The shop stands out among the houses: a hanging sign in its trade's colour by the door, its goods on tables out front (meat for the butcher, potions for the potion maker, boots for the cobbler and so on), a doormat, terracotta tiles inside, rugs and cloth in the trade's colour. Inside are its counter, goods and work pieces, the keeper behind the counter and a customer or two by day, and a storeroom behind. Secret places show nothing outside. City scenes opened before shops existed get their shop pins the first time the GM opens them.
6. Cities also have their services, the law and the underworld: a healer by the temple, a watch house by a gate, an alehouse, a beggars' den, a thieves' den and a fence (a pawnshop with contraband in the back), a tannery by the water and a furrier; a city adds an alchemist, a moneylender, an undertaker, a bathhouse, a gaol (its cells locked), a gambling den, a smugglers' den by the sea, a brewery, a shipwright and a stonemason. Noble mansions (one in a town without a castle, three in a city, six in a large one, each named for its house), a garrison by the main gate and stables have their own art on the city scene. The thieves' den, the fence, the gambling den and the smugglers' den are secret: only the GM sees their pins. Inside, people go about their business: patients and a healer, guards in their bunks and at the mess table, prisoners in the cells, thieves and gamblers at their tables, beggars round the fire, nobles at dinner. A city opened before this is drawn again with its mansions and garrison, and gets the new pins, the first time the GM opens it.

Layouts are cached in `data/cities`. Watabou's generators are free to use, generated maps included ([FAQ](https://watabou.github.io/faq.html)).

7. Set pieces: write `set` into a city's `data/cities/<key>.meta.json` and the city gets them the next time the GM opens its scene. `set.sundial` turns the wizard's tower into a sundial puzzle (DESIGN.md section 38): a point on the tower's plot (and a `size` for the plot), three gems on numerals in the order the tower's shadow has to rest on them (the GM's secret), the numeral the shadow starts on, the frozen cast and the GM's notes. The houses round the tower make way for a plaza with a ring of Roman numerals, and the tower is cut open on the plaza map like every building on a street map: the time device, the carved face, the stair behind a locked gate and the cast as hostile tokens. The shadow is a tile pivoting on the tower; the **Sundial** macro (or `api.sundial.crank(1)`) turns it a numeral at a time, lights the gems in their order (a gem out of turn puts them all out) and unlocks the gate when all three burn. The GM's notes go on a page of the city's journal that players cannot read.

## Routes on the world map

On the world map, pick **Route** in the left toolbar's **Georgios: Maps** group (the map) and click towns: the first is the start, the last you clicked is the end, and the ones between are stops on the way. After each click the shortest way along the world's roads, trails and sea lanes is drawn again and its length shown. Right-click takes back the last town; Shift-click starts a new route. The **By land only** toggle beside it keeps routes off boats.

**Route by name** does the same from names: the town to start from (the open scene's town is filled in), towns to pass through in order, and the town to reach. It shows the way in words (miles of each kind, towns, realms and terrain on the way).

The way is drawn on the world map: a red road, an orange trail, a blue sea lane, brown open ground, a green dot at the start, gold dots on the stops and a red one at the end, with a label. The players don't see it unless **The players see it too** is ticked in Route by name (or the GM reveals it from the drawing's HUD). A new way replaces the old one; **Clear the way** in Route by name removes it. The companion must be running.

Other modules can ask too: `api.route({ from, to, via, towns, land, draw, reveal })` returns the way in words and, with `draw`, puts it on the map; `api.clearRoute()`, `api.showRoute()`, `api.here()` (the open scene's town) and `api.drawnRoute()` (the way drawn now, in words) go with it. Georgios Scribbler's assistant uses them: "from here to Zugkatil", "now through Tigh", "how many rations for this route?".

Each realm on the world map has a colour of its own, picked from twelve so that neighbours look clearly different (an invader the DM steered in keeps its own); the colour washes over its land, deepens along its borders and tints its name. A world map drawn again (`world-build --stage render,bundle`) replaces the picture in Foundry the next time the GM loads the world; pins, journals and drawings stay.

## War maps

A plan with a `war` field builds an army's camp or the field between armies from 2MT's camp, siege, battle and sci-fi packs, one square to 5 ft:

```json
{ "id": "sough-war-field", "title": "Sough: the field", "seed": 1183204, "genre": "medieval", "size": { "w": 80, "h": 56 },
  "levels": [{ "id": "ground", "zones": [{ "id": "field", "type": "war.field" }] }],
  "war": { "kind": "field", "machines": 3, "road": "north",
           "sides": [{ "name": "March", "color": "#e07b1a", "edge": "north" }, { "name": "Garanny", "color": "#2e7d32", "edge": "west" }] } }
```

- **Camp** (`"kind": "camp"`, one side; `edge` is where its gate faces): a palisade with real walls, watchtowers and stakes; the general's command tent open to show the war table, the chair and a rug in the army's colour; officers' tents in the colour; rows of canvas tents with fires; a depot, a horse line, archery butts and siege engines inside the gate. About 48 x 40 squares.
- **Field** (`"kind": "field"`, two to four sides with the edge each holds): trampled, burnt, cratered ground; each side's barricade line along its edge with its banners, an engine behind and a burning wreck in front; the dead with their side's shields in its colour; a road out by `road` (else a free edge); and `machines` (0 to 5) standing in glowing craters, cabled together. About 80 x 56 squares.

Send the plan with the companion's `maps.setPlan`, then build the scene as usual (`api.buildScene(id, "v1")`).

## Forest maps

A plan with a `forest` field builds a road through woodland from 2MT's forest packs (Forest Treetop, Fallen Tree, Forest Floor, Bandit Ambush, Dwarven Ranch boulders), one square to 5 ft. Ask the panel for "a forest path ambush" or send the plan yourself:

```json
{ "id": "forest-ambush", "title": "Ambush on the forest road", "seed": 77, "genre": "medieval", "size": { "w": 40, "h": 30 },
  "levels": [{ "id": "ground", "zones": [{ "id": "woods", "type": "wild.forest" }] }],
  "forest": { "trees": "sparse", "wreck": "carriage" } }
```

- **The road** runs edge to edge (`road`: `east-west` or `north-south`, default along the longer side), packed earth painted into the ground with two wheel ruts and worn verges.
- **The woods** (`trees`: `sparse` default, `medium`, `thick`): live trees and about a third dead ones, trunks far enough apart to move and fight between, groves and glades; fallen trunks, hollow logs, stumps, boulders, bushes, thickets, ferns and forest litter. Nothing that blocks sits hidden under a leafy canopy.
- **The wreck** (`wreck`: `carriage`; default none): a coach on its side across the middle of the road, wheels in the air, one wheel torn off and rolled away, the shaft snapped, luggage strewn; bushes, logs and boulders gather along both sides of the road there.
- **In Foundry** every trunk, big boulder and the coach gets a ring of walls that stops movement, sight and light (not sound): real cover. Bushes and logs stay passable, for the GM to rule as half cover or difficult terrain.

## Command line

```powershell
npm run gen -- examples/plans/tavern.json          # 3 versions in data/maps/<plan id>/
npm run render -- data/maps/smugglers-tavern --pps 48 [--lighting] [--grid]
npx tsx packages/companion/src/cli/versions-sheet.ts data/maps/smugglers-tavern
npx tsx packages/companion/src/cli/layout-sheet.ts examples/plans/tavern.json   # floor plans for 9 seeds
npx tsx packages/companion/src/cli/debug-styles.ts medieval chair,bar_counter    # each version's anchor pack and role pools
npx tsx packages/companion/src/cli/asset-sheet.ts --pack "Twilight Tavern" --out data/sheets/tt   # numbered contact sheets
npx tsx packages/companion/src/cli/dump-assets.ts out 1200 "<asset name or id>"  # pull images out of the packs
```

Example plans: [examples/plans/](examples/plans/): smugglers' tavern with a pinned table, roadside inn with three guest rooms, ruined chapel in a graveyard, gothic manor, haunted manor with six rooms, forgotten crypt, graveyard, and the entrance to Dracula's castle (a gallery corridor with a frayed red carpet, a locked gothic gate and two wrecked gates).

What a plan can ask for besides rooms: gates (`via: "gate"`, a `width`, a Foundry `state` of closed, locked or open; their leaves swing open in Foundry), gates blown apart (`broken: "medieval"` or `"scifi"`), doors into the unseen rest of a building (`to: "beyond"`: nothing is drawn behind them, and the map becomes `enclosed`, dark around the walls with an approach only in front of the entrance), corridors with rooms or gates off their left and right walls (`gothic.gallery`, `wall`, `along`), lighting by mood (`mood.lighting`: bright, dim or dark), and colors and wear for a step (`modify` with `color: "crimson"`, `condition: "frayed"`). DESIGN.md section 19 has the details.

## Layout

| Path | What |
|---|---|
| `packages/core` | Pure TypeScript: asset model and taxonomy, scene plan and validation, layout, palettes, furnishing, Dungeondraft map writer, round-trip diff, Foundry scene conversion |
| `packages/companion` | Node: pack reader, indexer, renderer, map store, local server, Claude backends, MCP proxy, Dungeondraft bridge, CLIs |
| `foundry-module` | Foundry VTT module (plain ES modules, no build step) |
| `tools/assets` | Python audit scripts from the design phase |

## Status

Verified on this PC on 2026-11-06:

- Index of the full library: 416 pack files, 404 unique packs, 44,450 textures, 64 s first run.
- Generation: tavern, chapel with graveyard, and manor plans in about 50 ms each; maps render with the real 2MT art.
- A Dungeondraft map written by this code opened in Dungeondraft 1.2.0.1 via its command line; a generated map (roadside inn v2, 25 packs) looks there like our renders. `npx tsx packages/companion/src/cli/dd-open.ts <map>` enables a map's packs and opens it.
- The Foundry module, live in Foundry 14.370 (the Scribbler Test world, migrated from v13 with a backup): the Map Maker button and panel, the token setting, chat with Claude through `claude -p` (questions, plan, previews, a change request), version thumbnails, Build scene (background, grid, 53 walls, 24 lights), a locked gate that the GM opens and whose leaves swing open, walls blocking a token's sight.
- `claude -p` with your subscription drove the tools end to end through the MCP proxy (a full inn built from one message in about 10 s).
- Cities: a city link in a journal opened as a city scene in Foundry 14 (test world, a pin and journal in the Azgaar format), six places built in the background and opened from their pins, and a drawn rectangle built as a street map.
- 189 tests (12 for aged worlds, one for steering, 8 for townsfolk, 3 for clearings in front of enclosed maps, 16 for house interiors, shops and their storefronts, services and their lights, 5 for the clock, 15 for the calendar and weather, 3 for keeping the weather out of buildings), plan validation, cities (parsing, hot spots, plans, street maps, link guard, hip roofs, 2MT house placement and landmarks, places by size and location, ships), determinism, connectivity, no overlaps, overrides, locks through reseed and restart, edits staying in their room, corridors and gates, gates into the unseen beyond, the dark around enclosed maps, mood lighting, wrecked-gate gaps, Foundry conversion (door states, gate animation, windows), module helpers, server auth and limits, hostile packs and maps.

Not yet verified or built:

- The Dracula map and the city street maps have not been opened in Dungeondraft (street maps use roof textures as floor patterns, unchecked there).
- Cities were tested with a stand-in pin and journal, not your Ogeia import; the azgaar-foundry module is marked for Foundry 12 and is untested on 14. Street maps and the city scene build every building from 2MT roof drawings, with landmark art for the temple, keep, tavern, guildhall and warehouses, more places by city size and location (inns, stables, parish chapels, a wizard's tower, lighthouse, windmills, fountains, a gatehouse), ships and boats at the piers and barges on rivers (DESIGN 20); after a new asset library, rerun `npx tsx packages/companion/src/cli/house-outlines.ts`. Markets and docks are dressed, plain streets stay sparse and there are no people; interiors are sized to the building's footprint, not shaped like it. Its gates use a scaled portal texture, a frame at the above-walls layer and stretched carpet pieces; how Dungeondraft draws a scaled portal is unchecked.
- "Open in Dungeondraft" and "Enable packs" from the Foundry panel were not clicked in this test (the same code ran from the command line earlier).
- Generated maps are judged against 2MT's own furnished maps by a vision critic; they don't match them yet (see TASK.md for the latest scores and remaining problems).
- The API backend is written to the current SDK but has not been run (no API key here).
- Multi-level maps, the `.dd2vtt` exact-render path, pre-built building quick-pick and Dungeondraft built-in assets are not implemented.

## Licensing

2-Minute Tabletop assets are CC BY-NC 4.0 and "only intended for private use". This project ships no assets and reads your purchased packs locally; only rendered images go to your own Foundry. Packs that set `allow_3rd_party_mapping_software_to_read` to false are skipped (none of yours do). Keep it free and personal; ask 2-Minute Tabletop before any paid release.

The lion in `assets/lion.svg` is by Lorc, from [game-icons.net](https://game-icons.net), under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
