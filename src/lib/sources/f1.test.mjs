import assert from "node:assert/strict";
import { test } from "node:test";
import { f1Season, translateRaceName } from "./f1.mjs";

test("traduce un GP normal", () => {
  assert.equal(translateRaceName("Singapore Grand Prix"), "GP de Singapur");
  assert.equal(translateRaceName("Azerbaijan Grand Prix"), "GP de Azerbaiyán");
});

test("una fecha corrida en un país distinto al habitual queda en castellano con la aclaración", () => {
  assert.equal(translateRaceName("Bahrain Grand Prix in Malaysia"), "GP de Baréin (en Malasia)");
});

test("si no reconoce ni el GP ni el país reubicado, devuelve el nombre original sin inventar", () => {
  assert.equal(translateRaceName("Imaginary Grand Prix in Nowhere"), "Imaginary Grand Prix in Nowhere");
});

// --- Tabla del campeonato: robusta ante el límite de Jolpica (429) ---

const entry = (name, points) => ({ position: "1", points: String(points), wins: "1", Driver: { givenName: name, familyName: "X" }, Constructors: [{ name: "Equipo" }] });
const mr = (extra) => ({ MRData: { total: "1", RaceTable: { Races: [] }, StandingsTable: { StandingsLists: [] }, ...extra } });
const raceOf = (round) => ({ round: String(round), raceName: "Australian Grand Prix", date: "2026-03-08", time: "04:00:00Z", Circuit: { circuitName: "C", Location: { locality: "L", country: "Australia" } }, Results: [] });

/** io falso: 3 fechas corridas; `failing` = fechas cuya progresión responde 429. Registra las consultas de progresión. */
function fakeJolpica({ failing = [], requests = [] } = {}) {
  const sleeps = [];
  return {
    sleeps,
    io: {
      sleep: async (ms) => sleeps.push(ms),
      json: async (url) => {
        const m = url.match(/\/2026\/(\d+)\/driverstandings/);
        if (m) {
          requests.push(Number(m[1]));
          if (failing.includes(Number(m[1]))) throw new Error(`No se pudo descargar ${url}: HTTP 429`);
          return mr({ StandingsTable: { StandingsLists: [{ round: m[1], DriverStandings: [entry(`R${m[1]}`, 10 * Number(m[1]))] }] } });
        }
        if (/driverstandings/.test(url)) return mr({ StandingsTable: { StandingsLists: [{ round: "3", DriverStandings: [entry("Final", 99)] }] } });
        if (/\/results\.json/.test(url) || /\/2026\.json/.test(url)) return mr({ RaceTable: { Races: [raceOf(1), raceOf(2), raceOf(3)] } });
        return mr({});
      },
    },
  };
}

test("un 429 en la progresión no pierde la tabla principal fresca", async () => {
  const { io } = fakeJolpica({ failing: [1, 2] });
  const out = await f1Season(io);
  assert.equal(out.meta.f1.standingsAsOfRound, 3);
  assert.equal(out.standings.f1[0].points, 99);
  assert.deepEqual(out.meta.f1.progression.map((p) => p.round), [3]);
});

test("sólo pide las fechas que faltan y conserva las guardadas", async () => {
  const requests = [];
  const { io } = fakeJolpica({ requests });
  const stored = { round: 1, standings: [{ driver: "Guardado", pos: 1, points: 7 }] };
  const out = await f1Season(io, { events: [], standings: {}, meta: { f1: { progression: [stored] } } });
  assert.deepEqual(requests, [2]);
  assert.deepEqual(out.meta.f1.progression.map((p) => p.round), [1, 2, 3]);
  assert.equal(out.meta.f1.progression[0].standings[0].driver, "Guardado");
});

test("reintenta con espera ante un 429 pasajero", async () => {
  const base = fakeJolpica();
  const inner = base.io.json;
  let first = true;
  base.io.json = async (url) => {
    if (/\/2\/driverstandings/.test(url) && first) {
      first = false;
      throw new Error("HTTP 429");
    }
    return inner(url);
  };
  const out = await f1Season(base.io);
  assert.deepEqual(out.meta.f1.progression.map((p) => p.round), [1, 2, 3]);
  assert.ok(base.sleeps.includes(4000));
});
