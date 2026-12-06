/** Forest maps (core gen/forest.ts): a road through woodland, a toppled coach to ambush from. */

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Catalog, generate, GENRE_SETTINGS, toFoundryScene, validatePlan, ZONE_TYPES, type ScenePlan } from "@gmm/core";
import { loadIndex } from "../src/assets/load";
import { testIndex } from "../../core/test/fixtures";

const forest = (extra: ScenePlan["forest"] = { wreck: "carriage" }, seed = 77): ScenePlan => ({
  id: "test-forest", title: "Forest road", seed, genre: "medieval", size: { w: 40, h: 30 },
  mood: { time: "day", wear: "lived-in" }, versions: { count: 1, picked: "v1" },
  levels: [{ id: "ground", zones: [{ id: "woods", type: "wild.forest" }] }],
  forest: extra,
});

describe("forest map plans", () => {
  it("accepts a forest and refuses broken forest fields", () => {
    expect(validatePlan(forest(), ZONE_TYPES)).toEqual([]);
    expect(validatePlan(forest({}), ZONE_TYPES)).toEqual([]);
    const bad = (f: unknown) => validatePlan({ ...forest(), forest: f as ScenePlan["forest"] }, ZONE_TYPES).map((i) => i.path);
    expect(bad({ trees: "jungle" })).toContain("forest.trees");
    expect(bad({ road: "diagonal" })).toContain("forest.road");
    expect(bad({ wreck: "dragon" })).toContain("forest.wreck");
    expect(bad({ river: true })).toContain("forest.river");
    expect(validatePlan({ ...forest(), war: { kind: "camp", sides: [{ name: "A", color: "#000000" }] } }, ZONE_TYPES).map((i) => i.path)).toContain("forest");
  });

  it("builds without the forest packs, saying what is missing", () => {
    const g = generate(forest(), new Catalog(testIndex(), GENRE_SETTINGS.medieval));
    expect(g.versions).toHaveLength(1);
    expect(g.versions[0]!.notes.join(" ")).toMatch(/trees|coach|ground/);
  });
});

const real = existsSync("data/asset-index.json");
describe.skipIf(!real)("forest maps with the 2MT library", async () => {
  const cat = real ? new Catalog(await loadIndex("data/asset-index.json"), GENRE_SETTINGS.medieval) : (undefined as never);

  it("lays a coach on its side across the road, with cover along both sides and walls on what blocks", () => {
    const v = generate(forest(), cat).versions[0]!;
    const of = (t: string) => v.placed.filter((p) => p.type === t);
    // Live and dead trees, sparse enough to move between: about one per 52 squares.
    expect(of("tree").length).toBeGreaterThanOrEqual(10);
    expect(of("dead_tree").length).toBeGreaterThanOrEqual(2);
    expect(of("tree").length + of("dead_tree").length).toBeLessThanOrEqual(30);
    for (const t of ["log", "stump", "boulder", "bush"]) expect(of(t).length).toBeGreaterThanOrEqual(1);
    // The wreck: the coach, its wheels, the shaft and the luggage.
    expect(of("carriage")).toHaveLength(1);
    expect(of("wheel").length).toBeGreaterThanOrEqual(2);
    expect(v.placed.filter((p) => p.feature === "wreck" && p.type === "chest").length).toBeGreaterThanOrEqual(2);
    // Cover laid for the ambush on both sides of the coach.
    const coach = of("carriage")[0]!;
    const ambush = v.placed.filter((p) => p.feature === "ambush");
    expect(ambush.length).toBeGreaterThanOrEqual(8);
    // Trunks, boulders and the coach block; trunks are one ring each.
    const kinds = (k: string) => (v.blockers ?? []).filter((b) => b.kind === k).length;
    expect(kinds("wreck")).toBe(1);
    expect(kinds("trunk")).toBe(of("tree").length + of("dead_tree").length);
    expect(kinds("rock")).toBeGreaterThanOrEqual(1);
    // No trunk stands on the road or within reach of the coach.
    for (const b of (v.blockers ?? []).filter((x) => x.kind === "trunk")) {
      const c = b.points.reduce((a, p) => [a[0] + p[0] / b.points.length, a[1] + p[1] / b.points.length], [0, 0]);
      expect(Math.hypot(c[0] - (coach.center ?? [coach.x, coach.y])[0], c[1] - (coach.center ?? [coach.x, coach.y])[1])).toBeGreaterThan(3);
    }
    // Nothing outside the map; open sky everywhere.
    expect(v.placed.every((p) => p.x > -3 && p.y > -3 && p.x < 43 && p.y < 33)).toBe(true);
    expect(v.sheltered).toEqual([]);
    // The same plan always gives the same map.
    expect(generate(forest(), cat).versions[0]!.placed.length).toBe(v.placed.length);
  });

  it("builds nothing across the road unless asked", () => {
    const v = generate(forest({}), cat).versions[0]!;
    expect(v.placed.some((p) => p.feature === "wreck" || p.feature === "ambush")).toBe(false);
    expect((v.blockers ?? []).some((b) => b.kind === "wreck")).toBe(false);
  });

  it("gives Foundry closed rings of walls that stop movement and sight but not sound", () => {
    const v = generate(forest(), cat).versions[0]!;
    const scene = toFoundryScene(v.map as Record<string, any>, { name: "Forest", pps: 100, blockers: v.blockers });
    const rings = scene.walls.filter((w) => (w.flags["georgios-map-maker"] as any)?.blocker);
    const points = (v.blockers ?? []).reduce((n, b) => n + b.points.length, 0);
    expect(rings).toHaveLength(points);
    expect(rings.every((w) => w.move === 20 && w.sight === 20 && w.sound === 0 && w.door === 0)).toBe(true);
    // Each ring closes on itself.
    const byRing = new Map<number, typeof rings>();
    for (const w of rings) {
      const i = (w.flags["georgios-map-maker"] as any).ring as number;
      byRing.set(i, [...(byRing.get(i) ?? []), w]);
    }
    for (const ws of byRing.values()) expect([ws.at(-1)!.c[2], ws.at(-1)!.c[3]]).toEqual([ws[0]!.c[0], ws[0]!.c[1]]);
  });
});
