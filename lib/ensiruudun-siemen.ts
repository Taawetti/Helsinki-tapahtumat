// Etusivun ensimmäisen näkymän siemen KOKO datasta.
//
// MIKSI. Palvelin piirsi ensimmäisen näkymän 50 tapahtumasta, jotka tulivat
// pelkästä LinkedEventsistä (lib/fetchInitialEvents). "Illan nostot" valittiin
// niistä, ja kun selain sai kaikki 46 lähdettä, nostot valittiin uudelleen:
// 2–5 korttia vaihtui toisiin kävijän silmien edessä — puhelimella mitatusti
// vasta 7,3 sekunnin kohdalla (3.12.2026). Omistaja: "sivu näyttää eka jotain
// muita tapahtumia ja yhtäkkiä päivittää ne johonkin muuhun, tuntuu bugilta".
//
// RATKAISU. Palvelin hakee saman koosteen kuin selain (/api/events, sama
// osoite → sama reunavälimuistin merkintä), valitsee nostot ja parhaat
// poiminnat SIITÄ ja panee siemeneen voittajat + päivän ensimmäiset tapahtumat. Selain laskee
// nostot siemenestä samalla funktiolla (lib/picks valitseHero) ja saa samat
// kortit; kun täysi data saapuu, voittajat ovat yhä samat eikä mikään vaihdu.
// Jos kooste ei vastaa, käytetään entistä LinkedEvents-siementä.

import type { Event } from './types'
import { valitseHero, valitsePoiminnat } from './picks'
import { onTulossa } from './tulevat'

/** Montako päivän ensimmäistä tapahtumaa siemeneen tulee nostojen lisäksi. */
export const SIEMENEN_KOKO = 50
export const NOSTOJA = 5

/** Kuvauksesta säilytettävä alku. Sarjasääntö (lib/tapahtumaperhe
 *  jaettuSisalto) vertaa kuvausten 120 ensimmäistä merkkiä ja vaatii
 *  vähintään 100 merkin kuvauksen. Kokonaan tyhjennetty kuvaus muutti
 *  poimintoja: sama festivaalisarja eri paikoissa ei enää tunnistunut
 *  sarjaksi, ja siemenestä lasketut poiminnat erosivat koko datan
 *  poiminnoista (testi "parhaat poiminnat siemenestä = koko datasta"). */
export const KUVAUKSEN_ALKU = 120

/** Kevennä rivi HTML:ään: kuvauksesta vain alku (infopaneeli hakee koko
 *  tekstin kevyt-lipun perusteella, hooks/useTaydennettyTapahtuma). Lyhyt
 *  kuvaus SÄILYY, koska nostojen portit ja korttien alarivi lukevat sitä. */
function kevenna(e: Event): Event {
  return e.description.length > KUVAUKSEN_ALKU ? { ...e, description: e.description.slice(0, KUVAUKSEN_ALKU), kevyt: true } : e
}

/** Ensiruudun siemen täydestä tapahtumalistasta: nostojen ja poimintojen
 *  voittajat sekä aikajärjestyksen alku, aikajärjestyksessä, ilman toistoa. */
export function ensiruudunSiemen(taysi: readonly Event[], nyt: number, o: { iltaAlkaen?: number } = {}): Event[] {
  const tulevat = taysi
    .filter((e) => onTulossa(e, nyt))
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  const voittajat = valitseHero(tulevat, NOSTOJA)
  // "Parhaat poiminnat" samasta datasta: puhelimella ruudukko on toisella
  // ruudullisella ja vaihtui sekin, kun se laskettiin ensin osittaisesta.
  const poiminnat = valitsePoiminnat(tulevat, voittajat)
  // "Illalla"-näkymän siemen on tämän päivän siemen rajattuna iltaan
  // (HomeClient: tonight-siemen). Illan omat voittajat mukaan, jotta
  // Illalla-sirun napautus heti latauksen jälkeen ei vaihda kortteja.
  const iltaVoittajat: Event[] = []
  if (o.iltaAlkaen !== undefined) {
    const ilta = tulevat.filter((e) => new Date(e.startTime).getTime() >= o.iltaAlkaen!)
    const iltaNostot = valitseHero(ilta, NOSTOJA)
    iltaVoittajat.push(...iltaNostot, ...valitsePoiminnat(ilta, iltaNostot))
  }
  const mukana = new Set<string>()
  const out: Event[] = []
  for (const e of [...voittajat, ...poiminnat, ...iltaVoittajat, ...tulevat.slice(0, SIEMENEN_KOKO)]) {
    if (mukana.has(e.id)) continue
    mukana.add(e.id)
    out.push(kevenna(e))
  }
  return out.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
}

/** Hakee koosteen omasta rajapinnasta ja rakentaa siemenen. null = kooste ei
 *  vastannut ajoissa tai oli tyhjä → kutsuja käyttää LinkedEvents-siementä. */
export async function haeEnsiruudunSiemen(origin: string, params: URLSearchParams, nyt: number, o: { iltaAlkaen?: number } = {}): Promise<{ events: Event[]; total: number } | null> {
  try {
    const res = await fetch(`${origin}/api/events?${params}`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(12_000) })
    if (!res.ok) return null
    const data = (await res.json()) as { events?: Event[]; total?: number }
    const kaikki = data.events ?? []
    if (kaikki.length === 0) return null
    const events = ensiruudunSiemen(kaikki, nyt, o)
    if (events.length === 0) return null
    return { events, total: data.total ?? kaikki.length }
  } catch {
    return null
  }
}
