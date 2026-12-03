import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSubstitution, applySubstitutions } from "../docs/v2/js/substitutions.js";

const DAY = "2026-12-03";
const BELLS = { midweek: ["8:10-8:50", "9:10-9:50", "10:00-10:40", "10:50-11:30", "11:40-12:20", "12:30-13:10", "13:20-14:00", "14:10-14:50", "15:00-15:40", "15:50-16:30"] };
const lesson = (periods, summary, extra = {}) => ({ date: DAY, dayType: "midweek", periods, summary, location: "310.", teachers: ["O.Sorochynska"], groups: [], start: `${DAY}T08:10:00+02:00`, end: `${DAY}T08:50:00+02:00`, ...extra });
const sub = (period, text, kind = "change") => ({ date: DAY, period, text, kind });

test("parses a subject, teacher and room change", () => {
  const parsed = parseSubstitution(sub("8 - 9", "(Svešval.(B1)- krievu val.) ➔ Svešval. I (B2) - angļu val. - Aizvietošana: (Sorochynska Olha) ➔ Krastiņa Sanita, Mainīt kabinetu: (310.) ➔ 213., Priekšmeta maiņa"));
  assert.deepEqual([parsed.from, parsed.to, parsed.subject, parsed.isSubjectChange, parsed.teacher, parsed.room, parsed.isCancelled],
    [8, 9, "Svešval. I (B2) - angļu val.", true, "Krastiņa Sanita", "213.", false]);
});

test("parses the +teacher, +room form", () => {
  const parsed = parseSubstitution(sub("4", "(Pusdienas) ➔ Grupas stunda - +Bērziņa Inga, +104."));
  assert.deepEqual([parsed.subject, parsed.teacher, parsed.room], ["Grupas stunda", "Bērziņa Inga", "104."]);
});

test("changed lesson replaces the original in its slot", () => {
  const out = applySubstitutions([lesson("8.", "Svešval.(B1)- krievu val.")], [sub("8", "(Svešval.(B1)- krievu val.) ➔ Literatūra I - Aizvietošana: (Sorochynska Olha) ➔ Eiklone Anitra, Mainīt kabinetu: (310.) ➔ 354., Priekšmeta maiņa")], BELLS);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].subKind, out[0].summary, out[0].location, out[0].teachers, out[0].original.summary], ["change", "Literatūra I", "354.", ["Eiklone Anitra"], "Svešval.(B1)- krievu val."]);
});

test("room-only change keeps the subject name", () => {
  const out = applySubstitutions([lesson("9.", "Grupas stunda")], [sub("9", "Grupas stunda - Skolotājs: Bērziņa Inga, Mainīt kabinetu: (222.) ➔ 105., Kabineta maiņa")], BELLS);
  assert.deepEqual([out[0].subKind, out[0].summary, out[0].location], ["change", "Grupas stunda", "105."]);
});

test("cancelled lesson stays in its slot marked cancelled", () => {
  const out = applySubstitutions([lesson("3.", "Svešval.(B1)- krievu val.")], [sub("3", "Svešval.(B1)- krievu val. - (Sorochynska Olha), (310.), stunda nenotiek")], BELLS);
  assert.deepEqual([out.length, out[0].subKind, out[0].summary], [1, "cancel", "Svešval.(B1)- krievu val."]);
});

test("group substitution only touches that group's lesson", () => {
  const events = [lesson("2.", "Programmēšana (1.grupa)", { groups: ["1.grupa"] }), lesson("2.", "Programmēšana (2.grupa)", { groups: ["2.grupa"] })];
  const out = applySubstitutions(events, [sub("2", "2.grupa: Programmēšana - (Čerkovskis Artjoms), (207.), 2.pusgr. stunda nenotiek")], BELLS);
  assert.deepEqual(out.map(e => e.subKind), [undefined, "cancel"]);
});

test("only the named lesson in a shared slot is cancelled", () => {
  const events = [lesson("1.", "Programmas koda rakstīšana"), lesson("1.", "Grupas stunda")];
  const out = applySubstitutions(events, [sub("1", "Grupas stunda - (Bērziņa Inga), (105.), stunda nenotiek")], BELLS);
  assert.deepEqual(out.map(e => e.subKind), [undefined, "cancel"]);
});

test("N.grupa matches Group N lessons and no-op changes stay unmarked", () => {
  const events = [lesson("3.", "Svešval. I (B2) - angļu val. (Group 1)", { groups: ["Group 1"] }), lesson("3.", "Svešval. I (B2) - angļu val. (Group 2)", { groups: ["Group 2"] }), lesson("5.", "Pusdienas")];
  const out = applySubstitutions(events, [sub("3", "2.grupa: Svešval. I (B2) - angļu val. - (Sorochynska Olha), (310.), 2.pusgr. stunda nenotiek"), sub("5", "(Sabiedr.un cilv. droš. (1.l.)) ➔ Pusdienas - (Pizika Aiva), (104.)")], BELLS);
  assert.deepEqual(out.map(e => e.subKind), [undefined, "cancel", undefined]);
});

test("added lesson gets a slot from the bell table", () => {
  const out = applySubstitutions([lesson("2.", "Fizika I")], [sub("1", "Grupas stunda - Added, Skolotājs: Bērziņa Inga, Kabinets: 104.", "add")], BELLS);
  const added = out.find(e => e.subKind === "add");
  assert.deepEqual([added.summary, added.location, added.start, added.end, out.length], ["Grupas stunda", "104.", `${DAY}T08:10:00+02:00`, `${DAY}T08:50:00+02:00`, 2]);
});

test("menu picks the day's image and flags older ones as stale", async () => {
  globalThis.location = { href: "https://example.test/v2/" };
  const { pickMenu } = await import("../docs/v2/js/menu.js");
  const items = [{ date: "2026-12-01", image: "https://cdn.test/a.jpg" }, { date: "2026-12-03", image: "menu/b.jpg" }, { date: "2026-12-02", image: "javascript:alert(1)" }];
  assert.deepEqual(pickMenu(items, "2026-12-03"), { date: "2026-12-03", image: "https://example.test/data/menu/b.jpg", isStale: false });
  assert.deepEqual(pickMenu(items, "2026-12-02"), { date: "2026-12-01", image: "https://cdn.test/a.jpg", isStale: true });
  assert.equal(pickMenu(items, "2026-12-20"), null);
  assert.equal(pickMenu([], "2026-12-03"), null);
});
