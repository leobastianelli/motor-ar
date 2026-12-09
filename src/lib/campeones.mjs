// Campeones de la temporada. JavaScript puro, sin Next ni alias `@/`, para que `npm test` lo cubra.
//
// Un campeón sale de dos lugares:
//  - "manual": cargado a mano en src/data/manual-overrides.json (`champions`), siempre con fuente. Es lo que vale cuando hay una carga.
//  - "tabla": derivado del campeonato, sólo en el caso seguro (ver `campeonDeLaTabla`). Si hay la menor duda, no se deriva.
// Nunca se dice "campeón" de alguien si los datos no lo dicen.
import { isProvisional } from "./provisorio.mjs";
import { sessionEnd, sessionStatus, dayKey } from "./session-status.mjs";

/**
 * Categorías en las que se admite derivar el campeón de la tabla. El TC queda afuera (Copa de Oro y playoff: el que termina 1.º en la
 * tabla no es necesariamente el campeón) y también las categorías con clases (TN, Córdoba Pista, Car Show, Rally, GT3).
 */
export const SERIES_AUTOMATICAS = ["f1", "f2", "tcr-sa", "f2-arg", "formula-nacional", "tc-pista", "tc-mouras", "tc-pista-mouras", "tc-pick-up", "tc-pista-pick-up", "tc2000"];

const ultimaSesion = (e) => [...e.sessions].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).at(-1);
const finDeFecha = (e) => Math.max(...e.sessions.map(sessionEnd));

/**
 * ¿La temporada de la categoría terminó? Todas las fechas tienen su última sesión pasada y con resultados oficiales.
 * @param {any[]} events fechas de la categoría
 * @param {string} now ISO
 */
export function temporadaCompleta(events, now) {
  if (!events.length) return false;
  return events.every((e) => {
    if (!e.sessions?.length) return false;
    const last = ultimaSesion(e);
    return sessionStatus(last, now) === "done" && Boolean(last.results?.length) && !isProvisional(last);
  });
}

/** Dónde se definió: la última fecha de la categoría que terminó en el día `decidedAt` o antes (la que lo decidió). */
/** Un día sin hora ("2026-10-25") ya es un día argentino; con hora, se pasa a hora argentina. */
const diaDe = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : dayKey(iso));

export function fechaDeConsagracion(events, decidedAt) {
  const dia = diaDe(decidedAt);
  const hasta = [...events]
    .filter((e) => e.sessions?.length && dayKey(new Date(finDeFecha(e) - 1).toISOString()) <= dia)
    .sort((a, b) => finDeFecha(a) - finDeFecha(b))
    .at(-1);
  return hasta ? { eventId: hasta.id, round: hasta.round, city: hasta.circuit?.city, circuit: hasta.circuit?.name } : undefined;
}

/**
 * El campeón de una categoría sin clases a partir de su tabla, o `undefined` si no hay certeza. Se exige:
 *  - la categoría está en `SERIES_AUTOMATICAS`;
 *  - el calendario no figura incompleto y la temporada terminó (ver `temporadaCompleta`);
 *  - la tabla no está atrasada ni oculta, y su última fecha cubre la última fecha de la temporada;
 *  - hay un único 1.º, con más puntos que el 2.º.
 * @param {{ seriesId: string, events: any[], standings: { pos: number, driver: string, team?: string, points: number }[], meta?: any, now: string, year: number }} p
 */
export function campeonDeLaTabla({ seriesId, events, standings, meta = {}, now, year }) {
  if (!SERIES_AUTOMATICAS.includes(seriesId)) return undefined;
  if (meta.incomplete || meta.standingsHidden || meta.clases) return undefined;
  if (!temporadaCompleta(events, now)) return undefined;
  if (!standings?.length) return undefined;
  const ultima = Math.max(...events.map((e) => e.round));
  if (!Number.isFinite(meta.standingsAsOfRound) || meta.standingsAsOfRound < ultima) return undefined;
  const [primero, segundo] = [...standings].sort((a, b) => a.pos - b.pos);
  if (primero.pos !== 1 || (segundo && (segundo.pos === 1 || segundo.points >= primero.points))) return undefined;
  const cierre = [...events].sort((a, b) => finDeFecha(a) - finDeFecha(b)).at(-1);
  return {
    seriesId,
    year,
    driver: primero.driver,
    ...(primero.team ? { team: primero.team } : {}),
    decidedAt: new Date(finDeFecha(cierre)).toISOString(),
    origen: "tabla",
    eventId: cierre.id,
    round: cierre.round,
    city: cierre.circuit?.city,
    circuit: cierre.circuit?.name,
  };
}

/** Clave de un campeonato: la categoría y, si tiene clases, la clase. */
export const claveCampeon = (seriesId, clase) => `${seriesId}${clase ? `/${clase}` : ""}`;

/**
 * Todos los campeones del año: las cargas manuales (siempre ganan) y, para el resto de las categorías habilitadas, el derivado de la tabla.
 * Una carga manual de una categoría con clases no tapa a las otras clases ni a la categoría entera.
 * @param {{ manual?: any[], year: number, now: string, series: { id: string }[], events: any[], standings: Record<string, any[]>, meta?: Record<string, any> }} p
 * @returns {any[]} ordenados por fecha de definición (los más recientes primero)
 */
export function campeonesDelAnio({ manual = [], year, now, series, events, standings, meta = {} }) {
  const out = new Map();
  for (const m of manual) {
    if (m.year !== year) continue;
    if (!m.source?.name || !m.source?.url) continue; // sin fuente no hay campeón (también lo exige un test sobre el archivo)
    const fecha = fechaDeConsagracion(events.filter((e) => e.seriesId === m.seriesId), m.decidedAt);
    out.set(claveCampeon(m.seriesId, m.clase), { ...m, origen: "manual", ...(fecha ?? {}) });
  }
  for (const s of series) {
    if (out.has(claveCampeon(s.id))) continue;
    const auto = campeonDeLaTabla({ seriesId: s.id, events: events.filter((e) => e.seriesId === s.id), standings: standings[s.id] ?? [], meta: meta[s.id], now, year });
    if (auto) out.set(claveCampeon(s.id), auto);
  }
  return [...out.values()].sort((a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt) || a.seriesId.localeCompare(b.seriesId));
}
