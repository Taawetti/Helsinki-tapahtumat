// Jääkiekon Liigan otteluohjelma → Helsingin joukkueiden kotiottelut.
//
// MIKSI OMA RAJAPINTA. Lähde luki aiemmin TheSportsDB:tä ilmaisavaimella "3".
// Avain poistettiin käytöstä ("The old '3' Free Sports API key is permanently
// disabled", HTTP 403), reitti nieli virheen ja palautti hiljaa tyhjän listan:
// kooste näytti "liiga ok, 0 tapahtumaa". Todettu 7.12.2026 — HIFK:n ottelut
// näkyivät yhä kaupungin kalenterin kautta, mutta JOKERIEN KOTIOTTELUT
// PUUTTUIVAT KOKONAAN (kalenterissa niitä ei ole). Vanha muunnos sijoitti
// lisäksi jokaisen ottelun Veikkaus Arenaan, myös HIFK:n jäähallipelit.
//
// liiga.fi:n oma rajapinta (sama jota sarjan sivusto käyttää) antaa viralliset
// alkamisajat, hallin koordinaatteineen ja lippulinkin.

import type { Event } from './types'

export const LIIGA_API = 'https://liiga.fi/api/v2/games'

/** Rajapinnan ottelurivi siltä osin kuin sitä käytetään. */
export interface LiigaOttelu {
  id?: number
  start?: string
  ended?: boolean
  serie?: string
  buyTicketsUrl?: string | null
  homeTeam?: { teamName?: string | null } | null
  awayTeam?: { teamName?: string | null } | null
  iceRink?: { name?: string | null; streetAddress?: string | null; city?: string | null; latitude?: number | null; longitude?: number | null } | null
}

/** Helsingin joukkueet. K-Espoo pelaa Espoossa eikä kuulu Helsingin listaan. */
export const HELSINGIN_JOUKKUEET = ['HIFK', 'Jokerit']

/** Kausi nimetään päättymisvuoden mukaan (syksy 2026 – kevät 2027 = 2027).
 *  Heinäkuusta alkaen haetaan jo seuraava kausi. */
export function liigakausi(nyt: Date): number {
  return nyt.getUTCMonth() >= 6 ? nyt.getUTCFullYear() + 1 : nyt.getUTCFullYear()
}

/** Hallin nimi sovelluksen kirjoitusasuun. "Helsingin jäähalli I" → "Helsingin
 *  jäähalli": kaupungin kalenteri käyttää jälkimmäistä, ja lib/sama-esitys
 *  pitää lisäsanaa eri toimipisteenä — HIFK:n ottelu näkyisi kahtena korttina. */
export function hallinNimi(nimi: string | null | undefined): string {
  const siisti = (nimi ?? '').replace(/\s+I$/, '').trim()
  // Liiga käyttää Pasilan hallista sponsoritonta nimeä; sovelluksessa ja
  // muissa lähteissä sama talo (Areenakuja 1) on Veikkaus Arena.
  if (/^helsinki areena$/i.test(siisti)) return 'Veikkaus Arena'
  return siisti || 'Helsinki'
}

/** Ottelurivi tapahtumaksi; null jos rivi ei ole Helsingin joukkueen kotiottelu
 *  tai siitä puuttuu olennaista. */
export function liigaTapahtumaksi(o: LiigaOttelu): Event | null {
  const koti = o.homeTeam?.teamName?.trim()
  const vieras = o.awayTeam?.teamName?.trim()
  if (!o.id || !o.start || !koti || !vieras) return null
  if (!HELSINGIN_JOUKKUEET.includes(koti)) return null
  if (Number.isNaN(new Date(o.start).getTime())) return null
  const halli = hallinNimi(o.iceRink?.name)
  const lat = o.iceRink?.latitude, lon = o.iceRink?.longitude
  const pudotuspeli = (o.serie ?? '').toUpperCase() !== 'RUNKOSARJA' && !!o.serie
  const liput = typeof o.buyTicketsUrl === 'string' && /^https:\/\//.test(o.buyTicketsUrl) ? o.buyTicketsUrl : null
  return {
    id: `liiga-${o.id}`,
    // Sama muoto kuin kaupungin kalenterissa ("HIFK - Sport, jääkiekkoa"),
    // jotta otsikko on sen sana-alku ja rivit yhdistyvät (lib/sama-esitys).
    title: `${koti} - ${vieras}`,
    shortDescription: `Jääkiekon Liiga${pudotuspeli ? ', pudotuspelit' : ''} · ${halli}`,
    description: `${koti} kohtaa kotihallissaan joukkueen ${vieras} jääkiekon Liigassa${pudotuspeli ? ' pudotuspeleissä' : ''}. Pelipaikka ${halli}.`,
    startTime: o.start,
    endTime: null,
    location: {
      name: halli,
      streetAddress: o.iceRink?.streetAddress ?? '',
      city: 'Helsinki',
      ...(typeof lat === 'number' && typeof lon === 'number' ? { lat, lon } : {}),
    },
    image: null,
    isFree: false,
    price: null,
    ticketUrl: liput,
    infoUrl: 'https://liiga.fi/fi/ottelut',
    categories: ['Urheilu', 'Jääkiekko'],
    source: 'liiga',
  }
}

/** Kauden rivit → Helsingin kotiottelut välillä [alkuMs, loppuMs). */
export function liiganKotiottelut(rivit: readonly LiigaOttelu[], alkuMs: number, loppuMs: number): Event[] {
  const out: Event[] = []
  for (const o of rivit) {
    const e = liigaTapahtumaksi(o)
    if (!e) continue
    const t = new Date(e.startTime).getTime()
    if (t >= alkuMs && t < loppuMs) out.push(e)
  }
  return out.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
}
