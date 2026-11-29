/**
 * The sundial at the table (DESIGN.md section 38). A map built with a sundial carries, in its scene
 * flags, how many gems burn and the gems in the order the shadow has to rest on them (the GM's
 * secret). The shadow is a tile pivoting on the tower; it stands on the hour of the world clock
 * (XII at midnight and noon), so the clock button, a rest or combat rounds move it too. Each gem has
 * a hidden light; the gate to the stair is a locked door wall.
 *
 * The GM cranks the machine here: one crank turns the world clock an hour per numeral, forward or
 * back, and the shadow passes every numeral on the way. The next gem in order lights when the shadow
 * comes to it; a gem out of turn, once one burns, throws the machine back to the hour the party began
 * at (nothing happens while none burns yet). The first crank marks that hour as the start, and the
 * wheel never turns back past it. The frozen cast moves with the machine: a crank forward is a round
 * they live through (where they stand, their HP and their conditions are remembered in the scene
 * flag `rewind`), a crank back takes the last such round away from them (they walk back, wounds
 * close, conditions lift); reset takes the clock, the gems and the frozen back to the start. The gate
 * is the GM's to open by hand (right-click the door) when the table gets there; the crank never
 * touches it. No companion needed.
 */

import { MODULE_ID } from "./lib.js";
import { clockLabel, hourSeconds, hoursIntoDay } from "./clock.js";

export const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** The shadow tile's rotation (degrees, clockwise, 0 at XII). */
export function shadowRotation(numeral) {
  return (((numeral % 12) + 12) % 12) * 30;
}

const wrap = (n) => ((((n - 1) % 12) + 12) % 12) + 1;

/** The numeral the world clock puts the shadow on: the hour of the day, XII at midnight and at noon. */
export function numeralNow() {
  return wrap(Math.floor(hoursIntoDay()));
}

/** What happens when the shadow rests on `numeral` with `progress` gems lit: lit, done, wrong (start over) or none. */
export function shadowRests(gems, progress, numeral) {
  const i = gems.findIndex((g) => wrap(g.numeral) === wrap(numeral));
  if (i < 0 || i < progress) return { progress, event: "none" };
  if (i === progress) {
    const p = progress + 1;
    return { progress: p, event: p === gems.length ? "done" : "lit" };
  }
  // A gem out of turn: nothing while the sequence has not begun, otherwise everything starts over.
  return progress ? { progress: 0, event: "wrong" } : { progress, event: "none" };
}

/** The sundial of a scene, or undefined. */
export function sundialOf(scene = canvas?.scene) {
  return scene?.getFlag(MODULE_ID, "sundial");
}

/** Whole hours the clock stands past the hour the party began at (0 before the first crank). */
export function hoursSinceStart(sd) {
  return sd?.start ? Math.floor((game.time.worldTime - sd.start.worldTime) / hourSeconds() + 1e-6) : 0;
}

/** Marks here and now as where the party began: the wheel never turns back past it, and reset returns here. */
export async function markStart(scene = canvas?.scene) {
  const sd = sundialOf(scene);
  if (!sd) throw new Error("this scene has no sundial");
  await scene.setFlag(MODULE_ID, "sundial", { ...sd, start: { worldTime: game.time.worldTime, numeral: numeralNow() } });
  return sundialOf(scene).start;
}

/** Forgets where the party began (the next crank marks a new start). */
export async function clearStart(scene = canvas?.scene) {
  const sd = sundialOf(scene);
  if (!sd) throw new Error("this scene has no sundial");
  await scene.setFlag(MODULE_ID, "sundial", { ...sd, start: null });
}

/** The frozen (the map's cast tokens) as they stand: where, how hurt, under what conditions. */
function castState(scene) {
  return scene.tokens.filter((t) => t.getFlag(MODULE_ID, "cast")).map((t) => {
    const a = t.actor;
    const hp = a?.system?.attributes?.hp;
    return {
      id: t.id, x: t.x, y: t.y, rotation: t.rotation, elevation: t.elevation, hidden: t.hidden,
      hp: hp ? { value: hp.value, temp: hp.temp } : null,
      effects: a ? ownEffects(a).map((e) => e.toObject()) : [],
    };
  });
}

/**
 * An actor's effects that are really stored on it: dnd5e adds derived ones (Bloodied, Encumbered) that
 * exist in no database and can be neither deleted nor re-created. Stored means in the token's own
 * delta or on the base actor (an unlinked token), or in the actor's source (a linked one).
 */
function ownEffects(actor) {
  const t = actor.token;
  const sources = t && !t.actorLink ? [...(t.delta?._source?.effects ?? []), ...(t.baseActor?._source?.effects ?? [])] : (actor._source?.effects ?? []);
  const stored = new Set(sources.map((e) => e._id));
  return actor.effects.filter((e) => stored.has(e.id) && !/^dnd5e(bloodied|encumbered)/.test(e.id));
}

/** Puts the frozen back as a remembered round had them. Returns how many tokens it touched. */
async function restoreCast(scene, tokens) {
  const moves = [];
  for (const s of tokens ?? []) {
    const t = scene.tokens.get(s.id);
    if (!t) continue;
    moves.push({ _id: t.id, x: s.x, y: s.y, rotation: s.rotation, elevation: s.elevation, hidden: s.hidden });
    if (!t.actor) continue;
    if (s.hp) await t.actor.update({ "system.attributes.hp.value": s.hp.value, "system.attributes.hp.temp": s.hp.temp });
    // An unlinked token gets a fresh synthetic actor after an update: read it again.
    const now = ownEffects(t.actor).map((e) => e.id);
    if (now.length) await t.actor.deleteEmbeddedDocuments("ActiveEffect", now);
    if (s.effects?.length) await t.actor.createEmbeddedDocuments("ActiveEffect", s.effects, { keepId: true });
  }
  if (moves.length) await scene.updateEmbeddedDocuments("Token", moves);
  return moves.length;
}

/** Remembers the frozen as they stand now: the round a crank forward gives them starts from here. */
async function remember(scene) {
  const past = scene.getFlag(MODULE_ID, "rewind") ?? [];
  await scene.setFlag(MODULE_ID, "rewind", [...past, { at: numeralNow(), tokens: castState(scene) }]);
}

/** Takes the last remembered round away from the frozen. Returns how many tokens it touched (0: nothing to take back). */
export async function rewind(scene = canvas?.scene) {
  const past = scene?.getFlag(MODULE_ID, "rewind") ?? [];
  if (!past.length) return 0;
  await scene.setFlag(MODULE_ID, "rewind", past.slice(0, -1));
  return restoreCast(scene, past[past.length - 1].tokens);
}

function standing(scene, event = "none") {
  return { shadow: numeralNow(), progress: sundialOf(scene)?.progress ?? 0, event };
}

/**
 * Turns the machine `steps` numerals on (negative: back): the world clock moves an hour per numeral
 * and the shadow passes every numeral on the way, each one counted against the gems. One crank is one
 * round of the frozen whatever its length: forward remembers them, back takes the last round away.
 * The first crank marks the start; the wheel never turns back past it. Returns the new standing.
 */
export async function crank(steps = 1, scene = canvas?.scene) {
  let sd = sundialOf(scene);
  if (!sd) {
    ui.notifications.warn("Map Maker: this scene has no sundial.");
    return undefined;
  }
  if (!game.user.isGM) {
    ui.notifications.warn("Map Maker: only the GM turns the machine.");
    return undefined;
  }
  const n = Math.trunc(Number(steps || 0));
  if (!n) return standing(scene);
  if (!sd.start) {
    await markStart(scene);
    sd = sundialOf(scene);
  }
  const dir = Math.sign(n);
  let count = Math.abs(n);
  if (dir < 0) {
    const room = hoursSinceStart(sd);
    if (room <= 0) {
      ui.notifications.warn("Sundial: the wheel will not turn back past the hour the party began.");
      return standing(scene, "floor");
    }
    count = Math.min(count, room);
  }
  let back = 0;
  if (dir > 0) await remember(scene);
  else back = await rewind(scene);
  let progress = sd.progress ?? 0;
  let event = "none";
  let numeral = numeralNow();
  for (let i = 0; i < count; i++) {
    await game.time.advance(dir * hourSeconds());
    numeral = numeralNow();
    const r = shadowRests(sd.gems, progress, numeral);
    progress = r.progress;
    // A gem out of turn throws the brake: the clock, the gems and the frozen go back to the start.
    if (r.event === "wrong") return resetSundial(scene, "wrong");
    if (r.event !== "none") event = r.event;
  }
  const out = await setShadow({ shadow: numeral, progress }, scene, event);
  if (dir < 0) ui.notifications.info(back ? "The frozen walk back a round: wounds close, conditions lift." : "The frozen have no round to take back.");
  return out;
}

/**
 * Puts the shadow on `shadow` (a numeral) with `progress` gems lit, on the scene: the tile turns and
 * the first `progress` gems show their light. The gate is left as the GM set it. (The clock takes the
 * tile back to its own hour at the next change of world time.)
 */
export async function setShadow({ shadow, progress }, scene = canvas?.scene, event = "set") {
  const sd = sundialOf(scene);
  if (!sd) throw new Error("this scene has no sundial");
  const numeral = wrap(shadow ?? numeralNow());
  const lit = Math.max(0, Math.min(sd.gems.length, Number(progress ?? 0)));
  const tiles = scene.tiles.filter((t) => t.getFlag(MODULE_ID, "sundial")?.shadow).map((t) => ({ _id: t.id, rotation: shadowRotation(numeral) }));
  if (tiles.length) await scene.updateEmbeddedDocuments("Tile", tiles);
  const lights = scene.lights.filter((l) => l.getFlag(MODULE_ID, "sundial")?.gem !== undefined).map((l) => {
    const f = l.getFlag(MODULE_ID, "sundial");
    const order = f.order ?? sd.gems.findIndex((g) => g.numeral === f.gem) + 1;
    return { _id: l.id, hidden: !(order >= 1 && order <= lit) };
  });
  if (lights.length) await scene.updateEmbeddedDocuments("AmbientLight", lights);
  const done = lit >= sd.gems.length;
  await scene.setFlag(MODULE_ID, "sundial", { ...sd, shadow: numeral, progress: lit });
  const gem = sd.gems[lit - 1];
  const said = {
    lit: `The ${gem?.color ?? ""} gem burns steady (${lit} of ${sd.gems.length}).`,
    done: "Every gem burns steady: the puzzle is solved.",
    wrong: "A gem out of turn: the gems go dark and the machine throws itself back to the hour the party began, the frozen as they found them.",
    none: lit ? `${lit} of ${sd.gems.length} steady.` : "The gems stay dark.",
    set: done ? "Every gem burns steady." : lit ? `${lit} of ${sd.gems.length} steady.` : "The gems are dark.",
  }[event] ?? "";
  ui.notifications.info(`Sundial: the shadow rests on ${ROMAN[numeral - 1]} (${clockLabel()}). ${said}`);
  return { shadow: numeral, progress: lit, event };
}

/** Back to the start: the clock at the hour the party began, the gems dark, the frozen as the party found them. */
export async function resetSundial(scene = canvas?.scene, event = "set") {
  const sd = sundialOf(scene);
  if (!sd) throw new Error("this scene has no sundial");
  const past = scene.getFlag(MODULE_ID, "rewind") ?? [];
  if (past.length) {
    await restoreCast(scene, past[0].tokens);
    await scene.unsetFlag(MODULE_ID, "rewind");
  }
  if (sd.start && game.time.worldTime !== sd.start.worldTime) await game.time.advance(sd.start.worldTime - game.time.worldTime);
  return setShadow({ shadow: numeralNow(), progress: 0 }, scene, event);
}

/** Keeps every sundial's shadow on the world clock's hour: the clock button, a rest and combat rounds move it too. */
export function registerSundialClock() {
  const follow = async () => {
    if (!game.user?.isGM || game.users.activeGM?.id !== game.user.id) return;
    const rot = shadowRotation(numeralNow());
    for (const scene of game.scenes) {
      if (!scene.getFlag(MODULE_ID, "sundial")) continue;
      const tiles = scene.tiles.filter((t) => t.getFlag(MODULE_ID, "sundial")?.shadow && t.rotation !== rot).map((t) => ({ _id: t.id, rotation: rot }));
      if (tiles.length) await scene.updateEmbeddedDocuments("Tile", tiles).catch((e) => console.warn(`${MODULE_ID} | sundial shadow on ${scene.name}`, e));
    }
  };
  Hooks.on("updateWorldTime", follow);
  Hooks.once("ready", follow);
}

/** A small window for the GM: back and forward a numeral, the clock, the standing, the gems in order, the secret, reset. */
export function sundialDialog() {
  const sd = sundialOf();
  if (!sd) return ui.notifications.warn("Map Maker: open the sundial's map first.");
  const Base = foundry.applications.api.ApplicationV2;
  class SundialWindow extends Base {
    static DEFAULT_OPTIONS = { id: "gmm-sundial", classes: ["gmm-sundial"], window: { title: "Sundial", resizable: false }, position: { width: 340 } };
    async _renderHTML() {
      const d = sundialOf();
      if (!d) return `<p>No sundial on this scene.</p>`;
      const lit = d.progress ?? 0;
      const numeral = numeralNow();
      const room = hoursSinceStart(d);
      const atFloor = !!d.start && room <= 0;
      const row = `<div class="gmm-sundial-row" style="display:flex;align-items:center;justify-content:space-between;gap:8px"><button type="button" data-steps="-1" ${atFloor ? "disabled" : ""} title="${atFloor ? "The party began at this hour: the wheel turns no further back" : "Crank back one numeral: the clock an hour back, the frozen take back a round"}">&larr; back</button><span>shadow on <b style="font-size:1.3em">${ROMAN[numeral - 1]}</b></span><button type="button" data-steps="1" title="Crank forward one numeral: the clock an hour on, the frozen live a round">forward &rarr;</button></div>`;
      const gems = d.gems.map((g, i) => `<span style="color:${i < lit ? "#e8c84a" : "#777"}">${i + 1}. ${g.color} ${ROMAN[g.numeral - 1]}${i < lit ? " (lit)" : ""}</span>`).join(" &middot; ");
      const state = lit >= d.gems.length ? "solved" : `${lit} of ${d.gems.length} steady`;
      const rounds = (canvas?.scene?.getFlag(MODULE_ID, "rewind") ?? []).length;
      const began = d.start ? `began on ${ROMAN[d.start.numeral - 1]}, ${room} hour${room === 1 ? "" : "s"} ago` : "not begun: the first crank marks the start";
      return `<section class="gmm-sundial-body" style="padding:6px 8px;display:flex;flex-direction:column;gap:6px">${row}<p style="margin:4px 0 0;font-size:0.9em">Clock ${clockLabel()}; ${began}.</p><p style="margin:0">${gems}</p><p style="margin:0;font-size:0.9em">${state}. The gate is yours to open (right-click the door).</p><p style="margin:0;font-size:0.9em">${rounds} round${rounds === 1 ? "" : "s"} of the frozen remembered; back takes the last one away (place, HP, conditions).</p><p style="margin:0;font-size:0.85em;opacity:0.8">Secret: the shadow must come to them in that order, forward or back; every numeral it passes counts. A gem out of turn (once one burns) throws the machine back to the start by itself.</p><div style="display:flex;justify-content:space-between;gap:6px"><button type="button" data-start="1" title="Mark here and now as where the party began: the wheel never turns back past it, reset returns here">start here</button><button type="button" data-reset="1" title="The clock back at the hour the party began, gems dark, the frozen as the party found them">reset</button></div></section>`;
    }
    _replaceHTML(html, content) {
      content.innerHTML = html;
      content.querySelectorAll("button[data-steps]").forEach((b) => b.addEventListener("click", async () => {
        await crank(Number(b.dataset.steps));
        this.render();
      }));
      content.querySelector("button[data-reset]")?.addEventListener("click", async () => {
        await resetSundial();
        this.render();
      });
      content.querySelector("button[data-start]")?.addEventListener("click", async () => {
        await markStart();
        ui.notifications.info(`Sundial: the party began here, on ${ROMAN[numeralNow() - 1]} (${clockLabel()}).`);
        this.render();
      });
    }
  }
  const win = new SundialWindow();
  win.render({ force: true });
  return win;
}

/** The "Sundial" macro in the macro directory, made once, so the GM can crank from the hotbar. */
export async function ensureSundialMacro() {
  if (!game.user.isGM || game.macros.find((m) => m.getFlag(MODULE_ID, "sundial"))) return;
  await Macro.create({
    name: "Sundial",
    type: "script",
    img: "icons/svg/clockwork.svg",
    scope: "global",
    command: `game.modules.get("${MODULE_ID}").api.sundial.dialog();`,
    flags: { [MODULE_ID]: { sundial: true } },
  });
  ui.notifications.info("Map Maker: a Sundial macro is in the macro directory; drag it to the hotbar to crank the shadow.");
}
