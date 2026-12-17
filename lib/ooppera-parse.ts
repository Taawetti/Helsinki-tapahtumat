// Kansallisoopperan ja -baletin NÄYTÖSKALENTERI: PUHDAS, fixture-testattava
// (scripts/test-categories.ts).
//
// Lähde: https://oopperabaletti.fi/wp-json/ooppera/events?page=N (talon oman
// kalenterisivun rajapinta, todettu 16.12.2026). 20 näytöstä / sivu tästä
// päivästä eteenpäin aikajärjestyksessä, n. 55 kt ja 1 s / sivu. Jokainen rivi
// on YKSI NÄYTÖS:
//   { id: 321528, title: "Oopperan ja Baletin Joulu", link: ".../ohjelmisto/…/",
//     excerpt: "…", meta: "Konsertti", location: "Päänäyttämö",
//     status: "some_left" | "buy" | "full" | "free" | "upcoming",
//     price: 74 | false, buy_link: "https://shop…" | false,
//     start_date: "2026-12-16 19:00" (tai "…:00" sekunneilla),
//     title_override: "", media: { image_landscape, image_landscape_srcset, … } }
//
// MIKSI: vanha lähde (wp/v2/production, 1 Mt, 3–7 s kuuden sekunnin
// aikarajalla) antoi tuotannosta vain SARJAN ALKUPÄIVÄN klo 18 arviona ja
// saman tunnisteen kaikille (base64-alku "https://oopp…"). Pähkinänsärkijän
// kymmenen näytöstä näkyi yhtenä rivinä väärällä kellonajalla tai ei
// ollenkaan, ja hitaalla vastauksella koko talo putosi listasta.

import type { Event } from './types'
import { helsinkiISO } from './helsinki-time'
import { decodeEntities } from './postbar-parse'

export const OOPPERA_SIVUN_KOKO = 20

export interface OopperaRivi {
  id?: number | string
  title?: string
  title_override?: string
  link?: string
  excerpt?: string
  meta?: string
  location?: string
  status?: string
  price?: number | string | false | null
  buy_link?: string | false | null
  start_date?: string
  media?: { image_landscape?: string | null; image_landscape_srcset?: string | null } | null
}

/** "2026-12-16 19:00" / "2027-01-13 15:00:00" → osat, tai null. */
export function oopperanAika(s: string | undefined): { y: number; kk: number; pv: number; h: number; min: number; paiva: string } | null {
  const m = (s ?? '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
  if (!m) return null
  const [y, kk, pv, h, min] = m.slice(1).map(Number)
  if (!(kk >= 1 && kk <= 12 && pv >= 1 && pv <= 31 && h <= 23 && min <= 59)) return null
  return { y, kk, pv, h, min, paiva: `${m[1]}-${m[2]}-${m[3]}` }
}

/** Kuvan leveys, jota tavoitellaan: riittää puhelimen isoon korttiin
 *  (390 px × 2–3) mutta ei ole 3840 px:n alkuperäinen. */
const KUVAN_TAVOITE = 1024

/** srcset-listasta lähinnä tavoitetta oleva vähintään 768 px leveä kuva;
 *  muuten levein. Pelkkä image_landscape on 382 px:n pikkukuva. */
export function oopperanKuva(media: OopperaRivi['media']): string | null {
  const ehdokkaat = (media?.image_landscape_srcset ?? '')
    .split(',')
    .map((osa) => osa.trim().match(/^(\S+)\s+(\d+)w$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ url: m[1], w: Number(m[2]) }))
  if (ehdokkaat.length === 0) return media?.image_landscape || null
  const riittavat = ehdokkaat.filter((k) => k.w >= 768)
  if (riittavat.length === 0) return ehdokkaat.sort((a, b) => b.w - a.w)[0].url
  return riittavat.sort((a, b) => Math.abs(a.w - KUVAN_TAVOITE) - Math.abs(b.w - KUVAN_TAVOITE) || a.w - b.w)[0].url
}

/** Oopperatalon omat tilat. Muu paikka (Musiikkitalo, Tekniikan museo) on
 *  talon ulkopuolella, ja se näytetään omalla nimellään: tuntematon uusi
 *  sali näkyy mieluummin nimellään kuin ohjaa väärään osoitteeseen. */
const TALON_TILA = /näyttämö|alminsali|lämpiö|alfonsin aula/i

const ULKOPUOLISET: Record<string, string> = {
  'musiikkitalo': 'Mannerheimintie 13 A',
  'tekniikan museo': 'Viikintie 1',
}

/** Talon luokka → sovelluksen kategoriat. 'Teatteri' ja 'Konsertti' ovat
 *  lib/event-classify PROGRAM_CAT -taulun täsmänimiä: ne tekevät näytöksestä
 *  rakenteisesti esittävää taidetta tai konsertin, jolloin se kelpaa
 *  nostoihin ilman tekstin avainsanoja. 'Lapset' on lib/audience
 *  KIDS_CATEGORY_REGEX -signaali (Taikatuokio, minioopperat). */
const LUOKAT: Record<string, string[]> = {
  'ooppera': ['Ooppera', 'Teatteri'],
  'nykyooppera': ['Ooppera', 'Teatteri'],
  'baletti': ['Baletti', 'Tanssi', 'Teatteri'],
  'nykytanssi': ['Nykytanssi', 'Tanssi', 'Teatteri'],
  'konsertti': ['Klassinen musiikki', 'Konsertti'],
  'lapsille': ['Lapset', 'Kulttuuri'],
}
/** Luokat, jotka eivät kerro lajia: niitä ei näytetä kortin rivillä. */
const EI_LAJIA = new Set(['muuta', 'maksuttomat', ''])

/** Yksi näytös → Event, tai null jos riviltä puuttuu tunniste, nimi tai aika. */
export function oopperaTapahtuma(r: OopperaRivi): Event | null {
  const aika = oopperanAika(r.start_date)
  const otsikko = decodeEntities((r.title_override || r.title || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
  if (!aika || !otsikko || r.id == null || !r.link) return null

  const tila = (r.location ?? '').replace(/\s+/g, ' ').trim()
  const talossa = !tila || TALON_TILA.test(tila)
  const paikka = talossa
    ? { name: 'Kansallisooppera', streetAddress: 'Helsinginkatu 58', city: 'Helsinki' }
    : { name: tila, streetAddress: ULKOPUOLISET[tila.toLowerCase()] ?? '', city: 'Helsinki' }

  const luokka = (r.meta ?? '').trim().toLowerCase()
  const ilmainen = r.status === 'free' || luokka === 'maksuttomat'
  const hinta = typeof r.price === 'number' ? r.price : Number(r.price)
  const loppu = r.status === 'full'

  const esittely = decodeEntities((r.excerpt ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
  // LYHYTKUVAUS ON ASIARIVI, EI ESITTELYTEKSTI. Luokittelu ja kohdeyleisö-
  // sääntö (lib/event-classify, lib/audience) lukevat otsikon ja
  // lyhytkuvauksen. Talon esittelyteksti lyhytkuvauksena pudotti illan
  // päänäytökset nostoista: "koko perheen jouluspektaakkeli" (Oopperan ja
  // Baletin Joulu) ja "perinne perheen ja ystävien kesken" (Pähkinänsärkijä)
  // tulkittiin lastentapahtumiksi ja jälkimmäinen sanasta "perinne" museoksi.
  // Esittely näkyy infokortissa (description).
  const laji = EI_LAJIA.has(luokka) ? '' : (r.meta ?? '').trim()
  const lyhyt = [laji || 'Kansallisooppera ja -baletti', talossa ? tila : (laji ? 'Kansallisooppera ja -baletti' : '')].filter(Boolean).join(' · ')
  const kuvaus = [
    esittely,
    talossa && tila ? `Sali: ${tila}.` : '',
    loppu ? 'Tämä näytös on loppuunmyyty.' : '',
  ].filter(Boolean).join('\n\n')

  return {
    id: `ooppera-${r.id}`,
    title: otsikko,
    shortDescription: lyhyt,
    description: kuvaus,
    startTime: helsinkiISO(aika.y, aika.kk, aika.pv, aika.h, aika.min),
    endTime: null,
    location: paikka,
    image: oopperanKuva(r.media),
    isFree: ilmainen,
    price: !ilmainen && Number.isFinite(hinta) && hinta > 0 ? `${hinta} €` : null,
    ...(loppu ? { soldOut: true } : {}),
    ticketUrl: typeof r.buy_link === 'string' && r.buy_link.startsWith('http') ? r.buy_link : r.link,
    infoUrl: r.link,
    categories: LUOKAT[luokka] ?? ['Kulttuuri'],
    source: 'linked-events',
  }
}

/** Rajapinnan sivu → tapahtumat (kelvottomat rivit pois). */
export function parseOopperaSivu(json: unknown): Event[] {
  const rivit = (json as { events?: unknown } | null)?.events
  if (!Array.isArray(rivit)) throw new Error('vastauksessa ei ole events-listaa')
  return rivit.map((r) => oopperaTapahtuma(r as OopperaRivi)).filter((e): e is Event => e !== null)
}

/** Tarvitaanko seuraava sivu: sivu oli täysi ja sen viimeinen näytös on
 *  vielä haetun välin sisällä (rivit ovat aikajärjestyksessä). */
export function oopperaJatkuu(json: unknown, end: string): boolean {
  const rivit = (json as { events?: OopperaRivi[] } | null)?.events
  if (!Array.isArray(rivit) || rivit.length < OOPPERA_SIVUN_KOKO) return false
  const vika = oopperanAika(rivit[rivit.length - 1]?.start_date)
  return !vika || vika.paiva <= end
}
