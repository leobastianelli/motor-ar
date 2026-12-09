import Link from "next/link";
import type { CSSProperties } from "react";
import "@/app/campeones.css";
import { HCode, HTitle } from "@/components/home-parts";
import { fmtDayNum, fmtMonthLong } from "@/lib/format";
import type { Champion, Series } from "@/lib/types";

// Campeones de la temporada (src/lib/campeones.mjs). Sólo se dibuja lo que los datos dicen: nunca "campeón" sin una carga con fuente o una tabla
// terminada y al día.

/** "25 de octubre": el día en que se definió (un día sin hora es un día argentino). */
const diaLargo = (iso: string) => {
  const t = iso.length === 10 ? `${iso}T12:00:00-03:00` : iso;
  return `${fmtDayNum(t)} de ${fmtMonthLong(t)}`;
};

const claseName = (series: Series, clase?: string) => (clase ? (series.classes?.find((c) => c.id === clase)?.name ?? clase) : undefined);

/** El nombre del campeón, con enlace a su ficha si la tenemos. */
function Nombre({ champion }: { champion: Champion }) {
  return champion.driverSlug ? <Link href={`/pilotos/${champion.driverSlug}`}>{champion.driver}</Link> : <>{champion.driver}</>;
}

/** Dónde y cuándo se definió: "Se consagró en la fecha 12 en Rosario · 25 de octubre". Lo que no sabemos, no se dice. */
function dondeYCuando(c: Champion) {
  // Derivado de la tabla sólo sabemos que terminó primero al cierre: pudo asegurarse el título antes, así que no se dice "se consagró".
  if (c.origen === "tabla") return c.round ? `Campeón al cierre de la temporada, tras la fecha ${c.round}${c.city ? ` en ${c.city}` : ""}` : "Campeón al cierre de la temporada";
  const donde = c.round ? `Se consagró en la fecha ${c.round}${c.city ? ` en ${c.city}` : ""}` : "";
  const cuando = diaLargo(c.decidedAt);
  return donde ? `${donde} · ${cuando}` : `Definido el ${cuando}`;
}

/** La franja de la página de una categoría: un renglón por campeonato (uno solo, o uno por clase). */
export function ChampionBand({ champions, series }: { champions: Champion[]; series: Series }) {
  if (champions.length === 0) return null;
  return (
    <section className="section-block champion-band" aria-label={`Campeón ${champions[0].year} de ${series.name}`} style={{ "--cat": series.color } as CSSProperties}>
      <p className="champion-kicker">Campeón {champions[0].year}</p>
      <ul>
        {champions.map((c) => {
          const clase = claseName(series, c.clase);
          return (
            <li key={`${c.seriesId}-${c.clase ?? ""}`}>
              <h2>
                <Nombre champion={c} />
                <span>
                  , campeón {c.year} de {series.name}
                  {clase ? ` · ${clase}` : ""}
                </span>
              </h2>
              <p>
                {dondeYCuando(c)}
                {c.anticipado ? " · se definió antes de la última fecha" : ""}
                {c.team ? ` · ${c.team}` : ""}
              </p>
              <p className="champion-source">
                {c.origen === "manual" && c.source ? (
                  <>
                    Fuente:{" "}
                    <a href={c.source.url} target="_blank" rel="noreferrer">
                      {c.source.name}
                    </a>
                  </>
                ) : (
                  "Primero en la tabla del campeonato tras la última fecha de la temporada."
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Campeón 2026 de TC Pista": la insignia de la ficha de un piloto (con la clase, si la categoría las tiene). */
export function ChampionBadges({ champions, seriesById }: { champions: Champion[]; seriesById: Record<string, Series> }) {
  const items = champions.filter((c) => seriesById[c.seriesId]);
  if (items.length === 0) return null;
  return (
    <ul className="champion-badges" aria-label="Títulos">
      {items.map((c) => {
        const s = seriesById[c.seriesId];
        const clase = claseName(s, c.clase);
        return (
          <li key={`${c.seriesId}-${c.clase ?? ""}`} style={{ "--cat": s.color } as CSSProperties}>
            <Link href={`/categorias/${s.id}`}>
              Campeón {c.year} de {s.name}
              {clase ? ` · ${clase}` : ""}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** La sección de la portada: categoría → campeón, con enlace a cada una. Sólo con al menos un campeón decidido. */
export function HomeChampions({ champions, seriesById }: { champions: Champion[]; seriesById: Record<string, Series> }) {
  const items = champions.filter((c) => seriesById[c.seriesId]);
  if (items.length === 0) return null;
  return (
    <section key="campeones" id="campeones" className="home-section home-champions" aria-labelledby="campeones-title">
      <HTitle id="campeones-title" title={`Campeones ${items[0].year}`} />
      <ul className="home-champion-list">
        {items.map((c) => {
          const s = seriesById[c.seriesId];
          const clase = claseName(s, c.clase);
          return (
            <li key={`${c.seriesId}-${c.clase ?? ""}`}>
              <HCode series={s} href={`/categorias/${s.id}`} />
              <span className="home-champion-cat">
                {s.name}
                {clase ? ` · ${clase}` : ""}
              </span>
              <b className="home-champion-name">
                <Nombre champion={c} />
              </b>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
