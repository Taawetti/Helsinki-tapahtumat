// Suodatetun näkymän sisältö ja järjestys: haku, aihepiiri, kategoria, hinta
// ja kaupunginosa. Asui HomeClientissä (filteredEvents + discoverEvents);
// siirretty tänne 3.12.2026, jotta PALVELIN voi valita laskeutumissivun
// ensimmäiset kortit täsmälleen samalla säännöllä kuin selain
// (lib/ensiruudun-siemen). Kun sääntö on yksi, palvelimen lähettämät kortit
// ovat valmiin listan alku eivätkä vaihdu, kun selain saa loput lähteet.

import type { Event, PriceFilter } from './types'
import { CATEGORIES, NEIGHBORHOODS } from './types'
import { etsiAlue, alueOf } from './alueet'
import { getEventVibes } from './event-classify'
import { hakutermit, osuuHakuun } from './hakusynonyymit'
import { onYoelamaa, poimintaJarjestys, jarjestaKeikkalista } from './picks'

// Finnish concept words → category/title terms that identify matching events.
// Needed because Linked Events full-text search is too permissive.
export const KEYWORD_CONCEPTS: Record<string, string[]> = {
  keikka:      ['musiikki', 'keikka', 'konsertti', 'concert', 'live', 'rock', 'jazz', 'folk', 'pop', 'metal', 'festivaali', 'festival'],
  keikkoja:    ['musiikki', 'keikka', 'konsertti', 'concert', 'live', 'festivaali', 'festival'],
  livekeikka:  ['musiikki', 'keikka', 'konsertti', 'concert', 'live'],
  konsertti:   ['musiikki', 'keikka', 'konsertti', 'concert', 'klassinen', 'orkesteri', 'sinfonia'],
  konsertit:   ['musiikki', 'keikka', 'konsertti', 'concert', 'klassinen', 'orkesteri'],
  festivaali:  ['festivaali', 'festival', 'musiikki', 'keikka'],
}

export interface NakymanSuodatus {
  haku?: string
  vibes?: readonly string[]
  categories?: readonly string[]
  price?: PriceFilter
  hood?: string | null
}

/** Onko jokin suodatin päällä (hakua lukuun ottamatta). */
export function onSuodatin(s: NakymanSuodatus): boolean {
  return !!s.hood || (s.vibes?.length ?? 0) > 0 || (s.categories?.length ?? 0) > 0 || (s.price ?? 'all') !== 'all'
}

/** Suodata tulevat tapahtumat näkymän ehdoilla. Syöte on jo karsittu
 *  menneistä (lib/tulevat onTulossa). */
export function suodataNakyma(tulevat: readonly Event[], s: NakymanSuodatus): Event[] {
  let result = [...tulevat]

  // Keyword concept filter — applied client-side because Linked Events full-text search
  // returns too many false positives (word "keikka" appears in unrelated descriptions).
  if (s.haku) {
    const kw = s.haku.toLowerCase().trim()
    const conceptTerms = KEYWORD_CONCEPTS[kw]
    if (conceptTerms) {
      // Concept search: match against categories + title
      result = result.filter((e) => {
        const haystack = [e.title, e.shortDescription ?? '', ...e.categories].join(' ').toLowerCase()
        return conceptTerms.some((term) => haystack.includes(term))
      })
    } else {
      // Specific search: otsikko, lyhyt kuvaus, paikka ja kategoriat —
      // hakusana TAI sen synonyymit (lib/hakusynonyymit, 6.11.2026:
      // "joulunavaus" löytää myös "Aleksin joulukadun avajaiset").
      const termit = hakutermit(kw)
      result = result.filter((e) => osuuHakuun(e, termit))
    }
  }

  // Vibe filter — 'kaikki' shows all events unfiltered (list mode without keyword filter)
  const activeVibeIds = (s.vibes ?? []).filter((v) => v !== 'ilmainen' && v !== 'kaikki')
  if (activeVibeIds.length > 0) {
    const isNightlife = activeVibeIds.includes('yoelama')
    result = result.filter((e) => {
      // Keskitetty luokitus (venue + lähdekategoriat + avainsanat + vetot) —
      // API laskee valmiiksi, seed-datalle lasketaan lennossa. Lasketaan
      // KERRAN per tapahtuma, ei kertaa/aktiivinen-vibe.
      const vibes = getEventVibes(e)
      const kwMatch = activeVibeIds.some((id) => vibes.includes(id))
      // Yöelämä EI ole "kaikki klo 19.30 jälkeen" (3.12.2026: klassisen
      // pianon konsertti, kuoro ja äänimaljarentoutus näkyivät Googlesta
      // tulleelle yöelämänä). Sääntö on lib/picks onYoelamaa: luokittelu,
      // klubi-ilta tai alku klo 22 jälkeen. Helsinki-aikaa, joten palvelin
      // ja selain osuvat samoihin riveihin.
      return kwMatch || (isNightlife && onYoelamaa(e))
    })
  }

  // Category filter
  const cats = s.categories ?? []
  if (cats.length > 0) {
    const kws = cats.flatMap((id) => CATEGORIES.find((c) => c.id === id)?.keywords ?? [])
    result = result.filter((e) =>
      e.categories.some((cat) => kws.some((kw) => cat.toLowerCase().includes(kw.toLowerCase())))
    )
  }

  if (s.price === 'free') result = result.filter((e) => e.isFree)
  if (s.price === 'paid') result = result.filter((e) => !e.isFree)

  // Kaupunginosa: tapahtuman koordinaatit kaupunginosan rajauksessa — sama
  // bbox jota SEO-sivut käyttävät. Koordinaatiton tapahtuma ei voi osua.
  if (s.hood) {
    // Puhelimen valikon alue (lib/alueet): useita kaupunginosia yhtenä,
    // rajat eivät mene päällekkäin.
    const alue = etsiAlue(s.hood)
    if (alue) result = result.filter((e) => alueOf(e.location?.lat, e.location?.lon)?.id === alue.id)
    const hood = NEIGHBORHOODS.find((n) => n.id === s.hood)
    if (hood) {
      const [minLon, minLat, maxLon, maxLat] = hood.bbox.split(',').map(Number)
      result = result.filter((e) => {
        const la = e.location?.lat, lo = e.location?.lon
        return typeof la === 'number' && typeof lo === 'number' &&
          la >= minLat && la <= maxLat && lo >= minLon && lo <= maxLon
      })
    }
  }

  return result
}

/** Suodatetut listat (kaupunginosa, aihepiiri, hinta) samaan poiminta-
 *  järjestykseen kuin etusivu (omistaja 24.9.2026, Kallion lista). HAKU
 *  pysyy aikajärjestyksessä: hakija etsii tiettyä tapahtumaa, ei kuratointia. */
export function jarjestaNakyma(suodatetut: readonly Event[], hakutila: boolean, vibes: readonly string[] = []): Event[] {
  if (hakutila) return [...suodatetut].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  return onKeikkalista(vibes) ? jarjestaKeikkalista(suodatetut) : [...suodatetut].sort(poimintaJarjestys)
}

/** Onko näkymä Keikka-lista: aihepiiriksi on valittu vain Keikka. Silloin
 *  lista järjestetään paikan koon mukaan (lib/picks jarjestaKeikkalista). */
export function onKeikkalista(vibes: readonly string[] | undefined): boolean {
  return vibes?.length === 1 && vibes[0] === 'keikka'
}
