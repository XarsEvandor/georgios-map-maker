/**
 * Forest maps: a dirt road winding through open woodland, from 2MT's forest packs. One square is
 * 5 ft. The trees stand far enough apart to move and fight between them: live and dead trees,
 * fallen trunks and hollow logs, stumps, boulders, bushes, ferns and forest litter. Trunks,
 * boulders and the wreck are cover: in Foundry they get walls that stop movement and sight
 * (GeneratedVersion.blockers); bushes and logs stay passable for the GM to rule on.
 *
 * With `wreck: "carriage"` a coach lies on its side across the road at the middle
 * of the map: its wheels in the air, one wheel torn off, the shaft broken, luggage strewn about
 * and the ruts where it skidded. Bushes, logs and boulders gather along both sides of the road
 * there: the cover an ambush is laid from.
 */

import { PX_PER_SQUARE as S, type AssetRecord } from "../assets/model";
import { DDMapBuilder } from "../ddmap/builder";
import type { Vec2 } from "../ddmap/godot";
import type { Catalog } from "./catalog";
import { Cell, Grid, LAYER, makeCtx, place, type Ctx, type Placed } from "./dress";
import type { ElementInfo, GeneratedMap, GeneratedVersion } from "./generate";
import type { Layout } from "./layout";
import { noise2, smoothstep } from "./noise";
import type { ScenePlan } from "./plan";
import { Rng } from "./rng";
import { buildStyles, type Wear } from "./style";

type Vec = [number, number];

/** Something on a forest map that stops movement and sight in Foundry, as a ring of points in squares. */
export interface Blocker {
  points: Vec[];
  kind: "trunk" | "rock" | "wreck";
}

const AMBIENT = { day: "ffffffff", dusk: "ffd2c2a8", night: "ff6a7290" } as const;

/** How close the trees stand: squares of ground per tree, and the least distance between trunks. */
const DENSITY = {
  sparse: { per: 52, gap: 5.4 },
  medium: { per: 36, gap: 4.4 },
  thick: { per: 25, gap: 3.6 },
} as const;
/** The share of the trees that are dead. */
const DEAD_SHARE = 0.3;
/** Half the road's width (squares): room for a coach and a rider beside it. */
const ROAD_HALF = 1.8;
/** Trees' canopies are drawn above everything else on the ground, with a drop shadow. */
const CANOPY = LAYER.overhead - 50;

/** The pieces a forest map is made of, picked by name from the packs that have them. */
function forestKit(cat: Catalog) {
  const ok = (a: AssetRecord) => !a.error && !!a.footprint && cat.packs.get(a.pack)?.readAllowed !== false && !a.colorable;
  const all = cat.index.assets.filter((a) => ok(a));
  const packOf = (a: AssetRecord) => cat.packs.get(a.pack)?.name ?? "";
  const of = (kind: string, name: RegExp, pack?: RegExp) => all.filter((a) => a.kind === kind && name.test(a.name) && (!pack || pack.test(packOf(a)))).sort((a, b) => a.id.localeCompare(b.id));
  const obj = (name: RegExp, pack?: RegExp) => of("object", name, pack);
  const first = (...lists: AssetRecord[][]) => lists.find((l) => l.length)?.[0];
  const terrain = (name: RegExp, pack: RegExp) => cat.index.assets.find((a) => a.kind === "terrain" && !a.error && name.test(a.name) && pack.test(packOf(a)) && cat.packs.get(a.pack)?.readAllowed !== false);
  const TREETOP = /Forest Treetop/, FALLEN = /Fallen Tree Map Assets/, FLOOR = /2M Forest Floor Assets/, AMBUSH = /Bandit Ambush/;
  return {
    ground: {
      grass: terrain(/^Texture - Grass - 10x10$/, /Grass & Road Assets 2$/) ?? terrain(/^Texture_grass$/, /Fort Foul Luck/),
      moss: terrain(/^forestfloor_texture - mossy floor - green 2$/, FLOOR) ?? terrain(/^Lush Grass D - Green - 10x10$/, /Green Hill/),
      dirt: terrain(/^Texture - Dirt - 10x10 - Summer$/, /Grass & Road Assets 2 Plus/) ?? terrain(/^Texture - Dirt - 10x10$/, /Grass & Road Assets 2$/),
      litter: terrain(/^Texture - Dirt - 10x10 - Withered$/, /Grass & Road Assets 2 Plus/) ?? terrain(/^Texture - Dirt - 10x10 - Sodden$/, /Grass & Road Assets 2/),
    },
    live: {
      large: obj(/^Tree - Top-down - (Broadleaf|Coniferous) - Large - Green \d$/, TREETOP),
      medium: obj(/^Tree - Top-down - Broadleaf - Medium - Green \d$/, TREETOP),
      small: obj(/^Tree - Top-down - (Broadleaf|Coniferous) - Small - Green \d$/, TREETOP),
    },
    dead: obj(/^Bare tree - (Large|Medium|Small) [A-C]$/, TREETOP),
    fallen: [...obj(/^Fallen Tree - (Bare [1-7]|Deciduous [1-4]a|Coniferous [12]a)$/, FALLEN), ...obj(/^forestfloor_fallen_tree_(1|2|mossy_green_1)$/, FLOOR)],
    logs: obj(/^Hollow Log [1-4]$/, FALLEN),
    stumps: [...obj(/^Broken Stump [1-6]$/, FALLEN), ...obj(/^forestfloor_tree_stump_\d+_(cut|tree)$/, FLOOR), ...obj(/^Chopped Tree - Base$/, AMBUSH)],
    boulders: obj(/^Boulder (\d|10)$/, /Dwarven Ranch/),
    stones: [...obj(/^Stone Boulder [1-4]$/, /Farmer's Field/), ...obj(/^Rock clusters [1-5]$/, /Lakeside Camp/)],
    bushes: obj(/^Bush Clump [1-4] - Green( 2)?$/, AMBUSH),
    thickets: [...obj(/^forestfloor_thick_foliage_[23]_green_2$/, FLOOR), ...obj(/^Foliage Clump [34] - Green$/, AMBUSH)],
    ferns: [...obj(/^forestfloor_fern_\d_green_\d$/, FLOOR), ...obj(/^forestfloor_foliage_([2-9]|1[0-2])_green_1$/, FLOOR)],
    thorns: obj(/^forestfloor_thorns_[1-3]$/, FLOOR),
    litter: [...obj(/^Forest Debris [1-9]$/, FALLEN), ...obj(/^Sticks [1-4]$/, /Edge of the Woods/), ...obj(/^Upper limb [1-8]$/, TREETOP), ...obj(/^forestfloor_mossy_clump_[1-6]_green_1$/, FLOOR)],
    flowers: obj(/^forestfloor_flowers_[1-6]$/, FLOOR),
    coach: first(obj(/^Carriage - Roomy 1 Roof - Black - 4x7$/, /Caravan Bastion/), obj(/^Carriage - Roomy 1 Roof - (Red|Blue) - 4x7$/, /Caravan Bastion/), obj(/^Carriage1Roof1$/, /Carts Carriages/)),
    wheel: first(obj(/^Chariot Wheel$/, /Desert Racetrack/)),
    brokenWheel: first(obj(/^Wheel 1$/, /Howling Tunnels/), obj(/^Wheel - Large 1 - 1x2$/, /Caravan Bastion/)),
    hitch: first(obj(/^Hitch$/, /Carts Carriages/)),
    yoke: first(obj(/^Yoke$/, /Carts Carriages/)),
    luggage: [...obj(/^Suitcase (Brown|Blue) [1-6] 1x1 ?$/, /Wild West Train Station/), ...obj(/^Chest - Lockbox 2 - Wood$/, /Furniture Map Assets$/), ...obj(/^Chest 1 - Steel$/, /Furniture Map Assets$/), ...obj(/^CargoChest$/, /Carts Carriages/)],
    cargo: [...obj(/^CargoPile$/, /Carts Carriages/), ...obj(/^Sacks$/, /Bandit Camp/), ...obj(/^CargoBarrel$/, /Carts Carriages/)],
  };
}

type Kit = ReturnType<typeof forestKit>;

/** Builds the versions of a forest map. The plan carries the road, the trees and the wreck (plan.forest) and the mood. */
export function generateForest(plan: ScenePlan, cat: Catalog, opts: { date?: Date } = {}): GeneratedMap {
  if (!plan.forest) throw new Error("not a forest plan");
  const { w, h } = plan.size;
  const zone = plan.levels[0]!.zones[0]!;
  const layout: Layout = {
    map: { w, h }, building: { x: 0, y: 0, w: 0, h: 0 }, outline: [], interiorWalls: [], doors: [], windows: [], exterior: {}, front: "south",
    zones: [{ ...zone, rect: { x: 0, y: 0, w, h }, outdoor: true }],
  };
  const rng = new Rng(plan.seed);
  const wear = (plan.mood?.wear ?? "lived-in") as Wear;
  const styles = buildStyles(cat, plan.genre, wear, ["crate", "barrel", "sack", "debris"], plan.versions?.count ?? 1, rng.fork("styles"));
  if (!styles.length) throw new Error("the asset library has no pieces for a forest map");
  const kit = forestKit(cat);
  const versions = styles.map((st) => forestVersion(plan, layout, cat, kit, st, styles, opts));
  return { plan, layout, versions };
}

/** A smooth curve through the points (Catmull-Rom), sampled about every `step` squares. */
function spline(pts: Vec[], step = 0.5): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const c = (a: number, b: number, c2: number, d: number) => 0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t2 + (-a + 3 * b - 3 * c2 + d) * t3);
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** A ring of n points round a centre (an ellipse with radii rx, ry turned by rot), in squares. */
function ring(c: Vec, rx: number, ry: number, rot = 0, n = 8): Vec[] {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs] as Vec;
  });
}

function forestVersion(plan: ScenePlan, layout: Layout, cat: Catalog, kit: Kit, st: ReturnType<typeof buildStyles>[number], styles: ReturnType<typeof buildStyles>, opts: { date?: Date }): GeneratedVersion {
  const forest = plan.forest!;
  const { w, h } = layout.map;
  const b = new DDMapBuilder({ width: w, height: h, ambientLight: AMBIENT[plan.mood?.time ?? "day"], date: opts.date });
  const elements: Record<string, ElementInfo> = {};
  const notes: string[] = [];
  const blockers: Blocker[] = [];
  const use = (a?: AssetRecord) => {
    if (a) b.usePack(cat.manifestFor(a.pack));
    return a;
  };
  const px = (p: readonly [number, number]): Vec2 => [p[0] * S, p[1] * S];
  const grid = new Grid(w, h);
  const ctx: Ctx = makeCtx({ plan, layout, cat, style: st, styles, locked: [] }, grid, `forest:${st.id}`);
  const zoneId = layout.zones[0]!.id;
  const rng = new Rng(`${plan.seed}:${st.id}:forest`);
  const inMap = (p: Vec, m = 0) => p[0] >= m && p[1] >= m && p[0] <= w - m && p[1] <= h - m;
  type PutOpts = { rot?: number; feature: string; role: string; layer?: number; occupy?: "solid" | "clutter" | "low" | "force"; scale?: number; pad?: number };
  const put = (asset: AssetRecord | undefined, at: Vec, o: PutOpts): Placed | undefined => {
    if (!asset || !inMap(at, -0.5)) return undefined;
    return place(ctx, { asset, role: o.role, at, rot: o.rot ?? 0, layer: o.layer ?? LAYER.furniture, zone: zoneId, feature: o.feature, occupy: o.occupy ?? "solid", light: false, ...(o.scale ? { scale: o.scale } : {}), ...(o.pad ? { pad: o.pad } : {}) });
  };
  const any = (list: AssetRecord[]) => (list.length ? rng.pick(list) : undefined);
  const turn = () => rng.range(0, Math.PI * 2);
  const scatter = (list: AssetRecord[], n: number, where: () => Vec | undefined, o: PutOpts, tries = 8) => {
    let placed = 0;
    for (let i = 0; i < n && list.length; i++) {
      for (let t = 0; t < tries; t++) {
        const at = where();
        if (at && put(any(list), at, { ...o, rot: o.rot ?? turn() })) {
          placed++;
          break;
        }
      }
    }
    return placed;
  };

  // ---------------------------------------------------------------------------------------------
  // The road: edge to edge along the map's long side unless the plan says otherwise, swinging
  // gently from side to side, through the middle of the map.
  const eastWest = forest.road ? forest.road === "east-west" : w >= h;
  const L = eastWest ? w : h, D = eastWest ? h : w;
  const P = (u: number, v: number): Vec => (eastWest ? [u, v] : [v, u]);
  const ctrl: Vec[] = [];
  const nCtrl = Math.max(4, Math.round(L / 8));
  for (let i = 0; i <= nCtrl; i++) {
    const u = -2 + ((L + 4) * i) / nCtrl;
    const mid = Math.abs(u - L / 2) < L / nCtrl;
    const v = D / 2 + (mid ? rng.range(-0.6, 0.6) : rng.range(-1, 1) * D * 0.14);
    ctrl.push(P(u, v));
  }
  const road = spline(ctrl, 0.5);
  /** Distance from p to the road's centre line, and the road's direction there. */
  const nearRoad = (p: Vec): { d: number; at: Vec; dir: Vec } => {
    let best = Infinity, at: Vec = road[0]!, dir: Vec = [1, 0];
    for (let i = 0; i + 1 < road.length; i++) {
      const a = road[i]!, c = road[i + 1]!;
      const dx = c[0] - a[0], dy = c[1] - a[1];
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
      const q: Vec = [a[0] + dx * t, a[1] + dy * t];
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best) {
        best = d;
        at = q;
        const l = Math.sqrt(len2);
        dir = [dx / l, dy / l];
      }
    }
    return { d: best, at, dir };
  };
  // Keep the road clear: nothing solid on it (luggage and the wreck go there on purpose).
  for (let y = 0; y < h; y += 0.25) for (let x = 0; x < w; x += 0.25) if (nearRoad([x + 0.125, y + 0.125]).d < ROAD_HALF + 0.2) grid.mark({ x, y, w: 0.25, h: 0.25 }, Cell.Path);
  // The road itself is painted into the ground (below): packed earth with soft verges and two wheel ruts.

  // Where the road runs through the middle of the map: the wreck, and the ambush laid round it.
  const centre = nearRoad(P(L / 2 + rng.range(-L * 0.06, L * 0.06), D / 2));
  const along = centre.dir; // down the road
  const across: Vec = [-along[1], along[0]];
  const at = (s: number, t: number): Vec => [centre.at[0] + along[0] * s + across[0] * t, centre.at[1] + along[1] * s + across[1] * t];
  const angleOf = (v: Vec) => Math.atan2(v[1], v[0]);
  /** The rotation that lays an image's long axis along direction v. */
  const lengthwise = (a: AssetRecord, v: Vec) => {
    const [fw, fh] = a.footprint ?? [1, 1];
    return fh >= fw ? angleOf(v) - Math.PI / 2 : angleOf(v);
  };
  const wreck = forest.wreck === "carriage";
  const killZone: Vec = centre.at;

  // ---------------------------------------------------------------------------------------------
  // The coach on its side across the road: its roof is what shows from above, its wheels stick up
  // along its underside, one wheel is gone and lies in the road, the shaft has snapped off.
  if (wreck) {
    const coach = kit.coach;
    if (!coach) notes.push("no coach art: the road is blocked by the spilled load only");
    const skew = rng.range(0.25, 0.5) * (rng.next() < 0.5 ? -1 : 1);
    const lie: Vec = [Math.cos(angleOf(across) + skew), Math.sin(angleOf(across) + skew)]; // the coach's length
    const side: Vec = [-lie[1], lie[0]]; // its underside points this way
    const cAt = at(rng.range(-0.6, 0.6), rng.range(-0.4, 0.4));
    const body = put(coach, cAt, { rot: coach ? lengthwise(coach, lie) : 0, feature: "wreck", role: "carriage", occupy: "force", layer: LAYER.furniture });
    if (body) {
      const [cw, ch] = coach!.footprint!;
      const len = Math.max(cw, ch), wid = Math.min(cw, ch);
      // The body's outline, a little inside the art.
      const corners = ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([sx, sy]) => [cAt[0] + lie[0] * sx * len * 0.46 + side[0] * sy * wid * 0.46, cAt[1] + lie[1] * sx * len * 0.46 + side[1] * sy * wid * 0.46] as Vec);
      blockers.push({ kind: "wreck", points: corners });
      grid.mark({ x: cAt[0] - len / 2, y: cAt[1] - len / 2, w: len, h: len }, Cell.Solid, true);
      // The wheels still on it, face up along its underside, near either end; one end has lost its wheel.
      const lost = rng.next() < 0.5 ? 1 : -1;
      for (const e of [-1, 1]) {
        const wAt: Vec = [cAt[0] + lie[0] * e * len * 0.33 + side[0] * wid * 0.5, cAt[1] + lie[1] * e * len * 0.33 + side[1] * wid * 0.5];
        if (e === lost) put(kit.brokenWheel, wAt, { rot: turn(), feature: "wreck", role: "wheel", occupy: "force", layer: LAYER.furniture + 10, scale: 1.3 });
        else put(kit.wheel, wAt, { rot: turn(), feature: "wreck", role: "wheel", occupy: "force", layer: LAYER.furniture + 10, scale: 1.7 });
      }
      // The lost wheel, rolled off down the road.
      put(kit.wheel, at(rng.range(6, 8.5) * (rng.next() < 0.5 ? -1 : 1), rng.range(-1, 1)), { rot: turn(), feature: "wreck", role: "wheel", occupy: "force", layer: LAYER.floorClutter + 20, scale: 1.6 });
      // The shaft, snapped off at the front, and the yoke thrown clear.
      const front: Vec = [cAt[0] + lie[0] * lost * -1 * (len / 2 + 1.2), cAt[1] + lie[1] * lost * -1 * (len / 2 + 1.2)];
      put(kit.hitch, front, { rot: angleOf(lie) + rng.range(-0.9, 0.9), feature: "wreck", role: "shaft", occupy: "force", layer: LAYER.floorClutter + 15, scale: 1.2 });
      put(kit.yoke, [front[0] + rng.range(-1.5, 1.5), front[1] + rng.range(-1.5, 1.5)], { rot: turn(), feature: "wreck", role: "shaft", occupy: "force", layer: LAYER.floorClutter + 15 });
    }
    // The luggage and the load, burst open across the road.
    scatter(kit.luggage, 6, () => at(rng.range(-5, 5), rng.range(-ROAD_HALF - 1, ROAD_HALF + 1)), { feature: "wreck", role: "chest", occupy: "clutter", layer: LAYER.floorClutter + 10, scale: 1.35 }, 12);
    scatter(kit.cargo, 3, () => at(rng.range(-4.5, 4.5), rng.range(-ROAD_HALF - 1.5, ROAD_HALF + 1.5)), { feature: "wreck", role: "sack", occupy: "clutter", layer: LAYER.floorClutter + 10, scale: 1.2 }, 12);
  }

  // ---------------------------------------------------------------------------------------------
  // The trees: trunks a fair way apart (so there is room to move and fight between them), thicker
  // in some places than others, none on the road. Canopies may hang over the road's edges.
  const dens = DENSITY[forest.trees ?? "sparse"];
  const nN = noise2((plan.seed * 7 + st.id.length) % 9907);
  const trunks: Array<{ at: Vec; r: number; canopy: number; dead: boolean }> = [];
  const target = Math.round((w * h) / dens.per);
  const kinds: Array<{ list: AssetRecord[]; dead: boolean; size: number }> = [
    { list: kit.live.large, dead: false, size: 1 },
    { list: kit.live.medium, dead: false, size: 0.85 },
    { list: kit.live.small, dead: false, size: 0.7 },
    { list: kit.dead, dead: true, size: 0.9 },
  ];
  for (let t = 0; t < target * 60 && trunks.length < target; t++) {
    const p: Vec = [rng.range(0.5, w - 0.5), rng.range(0.5, h - 0.5)];
    const n = nN(p[0] / 9, p[1] / 9);
    if (rng.next() > 0.35 + 0.8 * n) continue; // groves and glades
    const dead = rng.next() < DEAD_SHARE;
    const kind = dead ? kinds[3]! : rng.weighted(kinds.slice(0, 3), (k) => (k.size === 1 ? 4 : k.size > 0.8 ? 3 : 2));
    if (!kind.list.length) continue;
    const gap = dens.gap * (0.75 + 0.35 * kind.size);
    if (trunks.some((o) => Math.hypot(o.at[0] - p[0], o.at[1] - p[1]) < (gap + dens.gap * (0.75 + 0.35 * (o.r / 0.45))) / 2)) continue;
    if (nearRoad(p).d < ROAD_HALF + 1.4) continue;
    const asset = rng.pick(kind.list);
    const scale = rng.range(0.88, 1.12);
    const canopy = Math.max(...(asset.footprint ?? [4, 4])) * scale * 0.45;
    if (wreck && Math.hypot(p[0] - killZone[0], p[1] - killZone[1]) < 3.6 + canopy) continue;
    const tree = put(asset, p, { rot: turn(), feature: dead ? "dead trees" : "trees", role: dead ? "dead_tree" : "tree", occupy: "force", layer: dead ? LAYER.overhead + 5 : CANOPY + (trunks.length % 5), scale });
    if (!tree) continue;
    const r = (dead ? 0.38 : 0.45) * kind.size + 0.05;
    trunks.push({ at: p, r, canopy, dead });
    grid.mark({ x: p[0] - 0.6, y: p[1] - 0.6, w: 1.2, h: 1.2 }, Cell.Solid);
    blockers.push({ kind: "trunk", points: ring(p, r, r, rng.range(0, 1)) });
  }
  if (trunks.length < target * 0.6) notes.push(`only ${trunks.length} of ${target} trees found room`);
  const underCanopy = (p: Vec) => trunks.some((t) => !t.dead && Math.hypot(t.at[0] - p[0], t.at[1] - p[1]) < t.canopy);

  // ---------------------------------------------------------------------------------------------
  // The ambush: cover along both sides of the road round the wreck (bushes most of all, a log or
  // a boulder here and there), out of the canopies' shade where it can be, facing the road.
  const coverAt = (sideOf: number): Vec => at(rng.range(-11, 11), sideOf * rng.range(ROAD_HALF + 1.6, ROAD_HALF + 6.5));
  const ambush = (sideOf: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const pickCover = rng.weighted([["bush", 6], ["log", 2], ["boulder", 1.5], ["thicket", 1.5]] as const, (x) => x[1])[0];
      for (let t = 0; t < 14; t++) {
        const p = coverAt(sideOf);
        if ((t < 9 || pickCover === "boulder") && underCanopy(p)) continue;
        const { dir } = nearRoad(p);
        let ok: Placed | undefined;
        if (pickCover === "bush") ok = put(any(kit.bushes), p, { rot: turn(), feature: "ambush", role: "bush", occupy: "solid", layer: LAYER.furniture + 20, scale: rng.range(0.95, 1.2) });
        else if (pickCover === "thicket") ok = put(any(kit.thickets), p, { rot: turn(), feature: "ambush", role: "bush", occupy: "solid", layer: LAYER.furniture + 20 });
        else if (pickCover === "log") {
          const a = any([...kit.logs, ...kit.fallen.filter((f) => Math.max(...f.footprint!) <= 6)]);
          if (a) ok = put(a, p, { rot: lengthwise(a, dir) + rng.range(-0.3, 0.3), feature: "ambush", role: "log", occupy: "solid", layer: LAYER.furniture });
        } else {
          const a = any(kit.boulders.filter((x) => Math.min(...x.footprint!) >= 1.6));
          if (a) {
            const rot = turn();
            ok = put(a, p, { rot, feature: "ambush", role: "boulder", occupy: "solid", layer: LAYER.furniture + 10 });
            if (ok) blockers.push({ kind: "rock", points: ring(p, (a.footprint![0] / 2) * 0.72, (a.footprint![1] / 2) * 0.72, rot) });
          }
        }
        if (ok) break;
      }
    }
  };
  if (wreck) {
    ambush(1, 7);
    ambush(-1, 7);
  }

  // ---------------------------------------------------------------------------------------------
  // The rest of the forest floor.
  const anywhere = () => [rng.range(0.5, w - 0.5), rng.range(0.5, h - 0.5)] as Vec;
  const offRoad = (m: number) => () => {
    const p = anywhere();
    return nearRoad(p).d > ROAD_HALF + m ? p : undefined;
  };
  /** Off the road and out from under the leafy canopies (what stands there would be hidden, its wall too). */
  const inTheOpen = (m: number) => () => {
    const p = offRoad(m)();
    return p && !underCanopy(p) ? p : undefined;
  };
  const area = (w * h) / 1200; // 40 x 30 squares = 1
  // Fallen trunks and hollow logs.
  for (let i = 0, n = Math.round(5 * area); i < n; i++) {
    for (let t = 0; t < 20; t++) {
      const p = inTheOpen(1)();
      if (!p) continue;
      const a = any([...kit.fallen, ...kit.logs]);
      if (a && put(a, p, { rot: turn(), feature: "fallen trees", role: "log", occupy: "solid", layer: LAYER.furniture })) break;
    }
  }
  // Boulders (with walls) and smaller stones.
  for (let i = 0, n = Math.round(4 * area); i < n; i++) {
    for (let t = 0; t < 20; t++) {
      const p = inTheOpen(1)();
      const a = any(kit.boulders);
      if (!p || !a) continue;
      const rot = turn();
      if (put(a, p, { rot, feature: "rocks", role: "boulder", occupy: "solid", layer: LAYER.furniture + 10 })) {
        if (Math.min(...a.footprint!) >= 1.6) blockers.push({ kind: "rock", points: ring(p, (a.footprint![0] / 2) * 0.72, (a.footprint![1] / 2) * 0.72, rot) });
        break;
      }
    }
  }
  scatter(kit.stones, Math.round(7 * area), inTheOpen(0.6), { feature: "rocks", role: "rock", occupy: "solid", layer: LAYER.floorClutter + 20 });
  scatter(kit.stumps, Math.round(8 * area), inTheOpen(0.8), { feature: "stumps", role: "stump", occupy: "solid", layer: LAYER.furniture });
  scatter(kit.bushes, Math.round(10 * area), inTheOpen(0.6), { feature: "undergrowth", role: "bush", occupy: "solid", layer: LAYER.furniture + 20 });
  scatter(kit.thickets, Math.round(4 * area), inTheOpen(0.8), { feature: "undergrowth", role: "bush", occupy: "solid", layer: LAYER.furniture + 20 });
  scatter(kit.thorns, Math.round(3 * area), offRoad(0.8), { feature: "undergrowth", role: "plant", occupy: "solid", layer: LAYER.floorClutter + 30 });
  scatter(kit.ferns, Math.round(22 * area), offRoad(0.3), { feature: "undergrowth", role: "plant", occupy: "clutter", layer: LAYER.floorClutter + 30 }, 4);
  scatter(kit.flowers, Math.round(6 * area), offRoad(0.5), { feature: "undergrowth", role: "plant", occupy: "clutter", layer: LAYER.floorClutter + 25 }, 4);
  scatter(kit.litter, Math.round(14 * area), offRoad(0.2), { feature: "litter", role: "debris", occupy: "low", layer: LAYER.floorClutter }, 4);

  // ---------------------------------------------------------------------------------------------
  // Ground (painted last): grass and moss, bare earth along the road's edges, leaf litter under the trees.
  const g = kit.ground;
  const groundTex = [g.grass, g.moss, g.dirt, g.litter].map((t) => use(t)?.res);
  const n1 = noise2(plan.seed % 9973), n2 = noise2((plan.seed * 13) % 9931);
  if (groundTex.some((t) => !t)) notes.push("ground textures missing: plain ground");
  else {
    b.paintTerrain(groundTex as string[], (tx, ty) => {
      const x = (tx + 0.5) / 4, y = (ty + 0.5) / 4;
      const d = nearRoad([x, y]).d;
      const patch = n1(x / 6, y / 6), speck = n2(x / 1.5, y / 1.5);
      // Leaf litter under the leafy trees only (bare branches would show it as a dark blot).
      const shade = Math.max(0, ...trunks.filter((t) => !t.dead).map((t) => 1 - Math.hypot(t.at[0] - x, t.at[1] - y) / (t.canopy * 1.1)));
      // The road: packed earth with a wavering edge, two darker wheel ruts, a worn verge either side.
      const edge = ROAD_HALF + (patch - 0.5) * 0.7;
      const road = 1 - smoothstep(edge - 0.45, edge + 0.35, d);
      const rut = road * (1 - smoothstep(0.08, 0.3, Math.abs(d - 0.85))) * (0.5 + 0.5 * speck);
      const verge = (1 - smoothstep(ROAD_HALF, ROAD_HALF + 1.8, d)) * 0.45 * (1 - road);
      const off = 1 - road;
      const dirt = road * (1 - rut * 0.85) + verge + off * smoothstep(0.72, 0.9, patch) * 0.35 + (speck - 0.5) * 0.08 * off;
      const litter = rut * 0.85 + off * Math.min(0.75, shade * 0.7 + (speck - 0.5) * 0.2);
      const moss = off * Math.max(0, smoothstep(0.35, 0.7, n2(x / 7 + 30, y / 7 + 5)) * 0.7 - verge);
      const grass = Math.max(0, 1 - dirt - litter - moss);
      const parts = [grass, moss, Math.max(0, dirt), Math.max(0, litter)];
      const tot = Math.max(1e-6, parts.reduce((a, c) => a + c, 0));
      return parts.map((p) => (255 * p) / tot) as [number, number, number, number];
    });
  }

  // Objects.
  const placed: Placed[] = ctx.placed;
  for (const p of placed) {
    use(p.asset);
    const id = b.addObject({ at: px([p.x, p.y]), texture: p.asset.res, rotation: p.rotation, scale: p.scale, layer: p.layer, customColor: p.customColor, shadow: p.layer >= 300 && p.layer < 700 });
    elements[id] = { kind: "object", key: p.key, zone: p.zone, feature: p.feature, type: p.type, asset: p.asset.id };
  }
  const byType: Record<string, number> = {};
  for (const p of placed) byType[p.type] = (byType[p.type] ?? 0) + 1;
  notes.push(`${trunks.length} trees (${trunks.filter((t) => t.dead).length} dead), ${forest.trees ?? "sparse"}; road ${eastWest ? "east-west" : "north-south"}${wreck ? "; a coach on its side across the road" : ""}; ${blockers.length} pieces block movement and sight in Foundry`);
  const map = b.build();
  return {
    id: st.id,
    name: wreck ? "Forest road, coach overturned" : "Forest road",
    palette: { anchorPack: st.anchorPack, tone: st.tone, tint: st.tint, floors: {} },
    map, elements, placed, sheltered: [], blockers,
    notes: [...b.warnings, ...ctx.notes, ...notes],
    summary: {
      objects: placed.length,
      lights: 0,
      doors: 0, windows: 0, byType, packs: [...b.manifest.keys()],
    },
  };
}
