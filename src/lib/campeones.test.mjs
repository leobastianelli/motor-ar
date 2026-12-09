import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { campeonDeLaTabla, campeonesDelAnio, fechaDeConsagracion, SERIES_AUTOMATICAS, temporadaCompleta } from "./campeones.mjs";

const manualFile = JSON.parse(fs.readFileSync(new URL("../data/manual-overrides.json", import.meta.url), "utf8"));

const NOW = "2026-12-09T12:00:00-03:00";
const rows = [{ pos: 1, driver: "A" }];
const evento = (seriesId, round, day, { results = rows, extra = {} } = {}) => ({
  id: `${seriesId}-2026-${round}`,
  seriesId,
  round,
  circuit: { city: `Ciudad ${round}`, name: `Autódromo ${round}` },
  sessions: [
    { kind: "clasificacion", name: "Clasificación", start: `${day}T10:00:00-03:00`, durationMin: 30, timeKnown: true, results: rows },
    { kind: "final", name: "Final", start: `${day}T15:00:00-03:00`, durationMin: 40, timeKnown: true, ...(results ? { results } : {}), ...extra },
  ],
});
const temporada = (seriesId, n = 3) => Array.from({ length: n }, (_, i) => evento(seriesId, i + 1, `2026-0${i + 3}-15`));
const tabla = [
  { pos: 1, driver: "Franco Uno", team: "Equipo X", points: 120 },
  { pos: 2, driver: "Otro Dos", team: "Equipo Y", points: 110 },
];
const meta = (round) => ({ standingsAsOfRound: round });

test("temporada completa: todas las fechas con la última sesión pasada y con resultados", () => {
  assert.equal(temporadaCompleta(temporada("tc-pista"), NOW), true);
  assert.equal(temporadaCompleta([], NOW), false);
});

test("temporada incompleta (una fecha futura o sin resultados): no hay campeón de la tabla", () => {
  const futura = [...temporada("tc-pista", 2), evento("tc-pista", 3, "2027-03-15")];
  assert.equal(campeonDeLaTabla({ seriesId: "tc-pista", events: futura, standings: tabla, meta: meta(3), now: NOW, year: 2026 }), undefined);
  const sinResultados = [...temporada("tc-pista", 2), evento("tc-pista", 3, "2026-11-15", { results: null })];
  assert.equal(campeonDeLaTabla({ seriesId: "tc-pista", events: sinResultados, standings: tabla, meta: meta(3), now: NOW, year: 2026 }), undefined);
  // Un resultado provisorio no alcanza para dar por terminada la temporada.
  const provisoria = [...temporada("tc-pista", 2), evento("tc-pista", 3, "2026-11-15", { extra: { resultsSource: { status: "provisional" } } })];
  assert.equal(campeonDeLaTabla({ seriesId: "tc-pista", events: provisoria, standings: tabla, meta: meta(3), now: NOW, year: 2026 }), undefined);
});

test("calendario incompleto: no hay campeón de la tabla", () => {
  assert.equal(campeonDeLaTabla({ seriesId: "f1", events: temporada("f1"), standings: tabla, meta: { ...meta(3), incomplete: true }, now: NOW, year: 2026 }), undefined);
});

test("tabla atrasada u oculta: no hay campeón", () => {
  const events = temporada("f1");
  assert.equal(campeonDeLaTabla({ seriesId: "f1", events, standings: tabla, meta: meta(2), now: NOW, year: 2026 }), undefined, "llega a la fecha 2 de 3");
  assert.equal(campeonDeLaTabla({ seriesId: "f1", events, standings: [], meta: { ...meta(2), standingsHidden: true }, now: NOW, year: 2026 }), undefined, "oculta");
  assert.equal(campeonDeLaTabla({ seriesId: "f1", events, standings: tabla, meta: {}, now: NOW, year: 2026 }), undefined, "no dice hasta qué fecha llega");
});

test("categoría fuera de la lista (TC, TN, GT3): nunca se deriva", () => {
  for (const id of ["tc", "tn", "gt3", "cordoba-pista", "rally-argentino"]) {
    assert.equal(SERIES_AUTOMATICAS.includes(id), false);
    assert.equal(campeonDeLaTabla({ seriesId: id, events: temporada(id), standings: tabla, meta: meta(3), now: NOW, year: 2026 }), undefined, id);
  }
});

test("empate en puntos en la cima: no se deriva", () => {
  const empate = [tabla[0], { ...tabla[1], points: 120 }];
  assert.equal(campeonDeLaTabla({ seriesId: "f2", events: temporada("f2"), standings: empate, meta: meta(3), now: NOW, year: 2026 }), undefined);
});

test("caso seguro: temporada completa, tabla al día, líder único", () => {
  const c = campeonDeLaTabla({ seriesId: "tc-pista", events: temporada("tc-pista"), standings: tabla, meta: meta(3), now: NOW, year: 2026 });
  assert.equal(c.driver, "Franco Uno");
  assert.equal(c.team, "Equipo X");
  assert.equal(c.origen, "tabla");
  assert.equal(c.round, 3);
  assert.equal(c.city, "Ciudad 3");
  assert.equal(c.eventId, "tc-pista-2026-3");
  assert.equal(c.decidedAt, "2026-05-15T18:40:00.000Z");
});

test("la carga manual gana sobre la tabla", () => {
  const events = temporada("tc-pista");
  const manual = [{ seriesId: "tc-pista", year: 2026, driver: "Manual Campeón", decidedAt: "2026-05-15", source: { name: "ACTC", url: "https://actc.org.ar" } }];
  const out = campeonesDelAnio({ manual, year: 2026, now: NOW, series: [{ id: "tc-pista" }], events, standings: { "tc-pista": tabla }, meta: { "tc-pista": meta(3) } });
  assert.equal(out.length, 1);
  assert.equal(out[0].driver, "Manual Campeón");
  assert.equal(out[0].origen, "manual");
  assert.equal(out[0].round, 3, "la fecha se deduce del día en que se definió");
});

test("sin carga manual ni caso seguro, la lista queda vacía; una carga sin fuente se ignora", () => {
  const sinFuente = [{ seriesId: "tc", year: 2026, driver: "X", decidedAt: "2026-10-25", source: { name: "", url: "" } }];
  assert.deepEqual(campeonesDelAnio({ manual: sinFuente, year: 2026, now: NOW, series: [{ id: "tc" }], events: temporada("tc"), standings: { tc: tabla }, meta: { tc: meta(3) } }), []);
});

test("una carga manual por clase no tapa a las otras clases", () => {
  const manual = [
    { seriesId: "tn", year: 2026, clase: "clase3", driver: "A", decidedAt: "2026-11-15", source: { name: "APAT", url: "https://apat.org.ar" } },
    { seriesId: "tn", year: 2026, clase: "clase2", driver: "B", decidedAt: "2026-11-15", source: { name: "APAT", url: "https://apat.org.ar" } },
  ];
  const out = campeonesDelAnio({ manual, year: 2026, now: NOW, series: [{ id: "tn" }], events: temporada("tn"), standings: {} });
  assert.deepEqual(out.map((c) => c.clase).sort(), ["clase2", "clase3"]);
});

test("una carga de otro año no cuenta", () => {
  const manual = [{ seriesId: "tn", year: 2025, driver: "A", decidedAt: "2025-11-15", source: { name: "APAT", url: "https://apat.org.ar" } }];
  assert.deepEqual(campeonesDelAnio({ manual, year: 2026, now: NOW, series: [], events: [], standings: {} }), []);
});

test("fecha de consagración: la última fecha que terminó ese día o antes (campeón anticipado)", () => {
  const events = temporada("tc2000", 3);
  assert.equal(fechaDeConsagracion(events, "2026-04-15")?.round, 2);
  assert.equal(fechaDeConsagracion(events, "2026-05-16")?.round, 3);
  assert.equal(fechaDeConsagracion(events, "2026-01-01"), undefined);
});

// ——— Toda carga manual de campeones tiene que citar su fuente.
test("todo campeón cargado a mano (manual-overrides.json) tiene fuente https, fecha y piloto", () => {
  for (const [i, c] of (manualFile.champions ?? []).entries()) {
    const label = `champions[${i}] (${c.seriesId})`;
    assert.ok(c.seriesId && c.driver, `${label}: falta seriesId o driver`);
    assert.equal(c.year, 2026, `${label}: year`);
    assert.match(c.decidedAt ?? "", /^\d{4}-\d{2}-\d{2}/, `${label}: decidedAt no es una fecha ISO`);
    assert.ok(c.source?.name && c.source?.url, `${label}: falta "source" completo`);
    assert.match(c.source.url, /^https:\/\//, `${label}: source.url no es https`);
  }
});
