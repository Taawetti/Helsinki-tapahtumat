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
import { suodataNakyma, jarjestaNakyma, type NakymanSuodatus } from './nakyman-suodatus'
import { rakennaSyote, syotteenTapahtumat } from './syote'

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
export function ensiruudunSiemen(taysi: readonly Event[], nyt: number, o: { iltaAlkaen?: number; syote?: boolean } = {}): Event[] {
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
  // SYÖTE (puhelimen etusivu, lib/syote): sen kortit valitaan samasta datasta
  // kuin nostot, joten ne kuuluvat siemeneen samasta syystä. Ilman tätä syöte
  // piirtyisi ensin 50 ensimmäisestä tapahtumasta ja järjestyisi uudelleen
  // kävijän silmien edessä. Koosteet eivät ole siemenessä: ne piirretään vasta
  // koko datasta (rakennaSyote koosteet: false osittaisella datalla).
  const syoteKortit: Event[] = []
  if (o.syote) {
    syoteKortit.push(...syotteenTapahtumat(rakennaSyote(tulevat, { koosteet: false })))
    if (o.iltaAlkaen !== undefined) {
      syoteKortit.push(...syotteenTapahtumat(rakennaSyote(tulevat.filter((e) => new Date(e.startTime).getTime() >= o.iltaAlkaen!), { koosteet: false })))
    }
  }
  const mukana = new Set<string>()
  const out: Event[] = []
  for (const e of [...voittajat, ...poiminnat, ...iltaVoittajat, ...syoteKortit, ...tulevat.slice(0, SIEMENEN_KOKO)]) {
    if (mukana.has(e.id)) continue
    mukana.add(e.id)
    out.push(kevenna(e))
  }
  // SAMAAN AIKAAN ALKAVIEN KESKINÄINEN JÄRJESTYS = koko datan järjestys.
  // Poimintajärjestyksessä (voittajat, poiminnat, syöte, alku) tasa-aikaiset
  // päätyivät siemeneen eri järjestyksessä kuin koko listassa, ja valitseHeron
  // tasapisteet ratkeavat syötejärjestyksellä: viiden noston kohdalla ero ei
  // osunut, mutta syötteen 45 kortissa klo 19.00 alkavia on kymmeniä ja kaksi
  // korttia vaihtoi paikkaa, kun koko data saapui (testi "syöte: kortit
  // siemenestä = kortit koko datasta").
  const paikka = new Map(tulevat.map((e, i) => [e.id, i]))
  return out.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime() || (paikka.get(a.id) ?? 0) - (paikka.get(b.id) ?? 0))
}

/** Hakee koosteen omasta rajapinnasta ja rakentaa siemenen. null = kooste ei
 *  vastannut ajoissa tai oli tyhjä → kutsuja käyttää LinkedEvents-siementä. */
export async function haeEnsiruudunSiemen(origin: string, params: URLSearchParams, nyt: number, o: { iltaAlkaen?: number; syote?: boolean } = {}): Promise<{ events: Event[]; total: number } | null> {
  const kooste = await haeKooste(origin, params)
  if (!kooste) return null
  const events = ensiruudunSiemen(kooste.events, nyt, o)
  return events.length > 0 ? { events, total: kooste.total } : null
}

// ── Suodatettu laskeutumissivu (aihepiiri, kaupunginosa, hinta) ─────────────
//
// Aihepiirisivu avautuu viikkoikkunaan suodatin päällä. Selain lataa koko
// viikon (noin 1 200 tapahtumaa, 1,6 Mt) ja näyttää niistä yhden aihepiirin:
// hitaalla puhelimella oikea lista tuli 6 s kohdalla (mitattu 3.12.2026).
// Sitä ennen sivu näytti joko LinkedEvents-siemenen osumat viikon VÄÄRÄSTÄ
// päästä (siemen on laskevassa aikajärjestyksessä) tai pelkät korttien paikat.
// Palvelin valitsee nyt listan ensimmäiset kortit koko viikon datasta samalla
// säännöllä ja järjestyksellä kuin selain (lib/nakyman-suodatus): kortit ovat
// heti oikeat ja pysyvät, loput täydentyvät perään.

/** Montako korttia suodatetun sivun siemeneen: selaimen ensimmäinen
 *  renderöintierä (HomeClient NAYTTO_ERA = 40) riittää ensimmäisiin
 *  ruudullisiin, ja 24 pitää HTML:n kevyenä. */
export const SUODATETUN_SIEMENEN_KOKO = 24

/** Suodatetun näkymän ensimmäiset kortit täydestä listasta, näyttöjärjestyksessä. */
export function suodatettuSiemen(taysi: readonly Event[], nyt: number, suodatus: NakymanSuodatus, n = SUODATETUN_SIEMENEN_KOKO): Event[] {
  const tulevat = taysi.filter((e) => onTulossa(e, nyt))
  return jarjestaNakyma(suodataNakyma(tulevat, suodatus), false, suodatus.vibes).slice(0, n).map(kevenna)
}

// YKSI HAKU PER OSOITE. Käännös ja ISR renderöivät kymmeniä laskeutumissivuja
// rinnakkain, ja jokainen pyysi saman 1,6 Mt koosteen itse: paikallisessa
// tuotantokäännöksessä (3.12.2026) osa hauista aikakatkesi ja sivut
// julkaistiin tyhjällä siemenellä. Nextin fetch-välimuisti ei yhdistä
// SAMANAIKAISIA pyyntöjä (eikä tallenna yli 2 Mt vastauksia — hakuikkunan
// ensimmäinen sivu on 1,9 Mt), joten käynnissä oleva ja juuri valmistunut haku
// jaetaan tässä. Epäonnistunutta tulosta ei säilytetä.
const KOOSTE_MUISTI_MS = 60_000
const koosteet = new Map<string, { t: number; p: Promise<{ events: Event[]; total: number } | null> }>()

async function haeKoosteKerran(url: string): Promise<{ events: Event[]; total: number } | null> {
  // Kaksi yritystä: kylmä reunavälimuisti vastasi mitatusti 6,8 s:ssa.
  for (let yritys = 1; yritys <= 2; yritys++) {
    try {
      const res = await fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(25_000) })
      if (!res.ok) continue
      const data = (await res.json()) as { events?: Event[]; total?: number }
      const events = data.events ?? []
      if (events.length > 0) return { events, total: data.total ?? events.length }
    } catch { /* seuraava yritys */ }
  }
  return null
}

/** Yhden koosteikkunan koko vastaus, jaettuna samassa prosessissa: sivun oma
 *  lista (lib/sivun-kooste) ja sovellusnäkymän siemen pyytävät saman osoitteen
 *  ja saavat saman haun, ei kahta. */
export function haeKooste(origin: string, params: URLSearchParams): Promise<{ events: Event[]; total: number } | null> {
  const url = `${origin}/api/events?${params}`
  const nyt = Date.now()
  for (const [k, v] of koosteet) if (nyt - v.t > KOOSTE_MUISTI_MS) koosteet.delete(k)
  const osuma = koosteet.get(url)
  if (osuma) return osuma.p
  const p = haeKoosteKerran(url)
  koosteet.set(url, { t: nyt, p })
  void p.then((r) => { if (!r && koosteet.get(url)?.p === p) koosteet.delete(url) })
  return p
}

/** null = kooste ei vastannut → kutsuja jättää siemenen tyhjäksi (korttien
 *  paikat), EI palaa LinkedEvents-siemeneen: sen osumat olivat väärät kortit. */
export async function haeSuodatettuSiemen(origin: string, params: URLSearchParams, nyt: number, suodatus: NakymanSuodatus): Promise<{ events: Event[]; total: number } | null> {
  const kooste = await haeKooste(origin, params)
  if (!kooste) return null
  return { events: suodatettuSiemen(kooste.events, nyt, suodatus), total: kooste.total }
}

// ── Hakuun avautuva sivu (paikan ohjelma, Joulu Helsingissä) ────────────────
//
// Nämä sivut avaavat sovelluksen hakusana valmiina. Siemen tuli paikan omasta
// lähteestä tai LinkedEventsistä, ja valmis hakutulos erosi siitä: sama keikka
// eri otsikolla ja kellonajalla (Tavastia: paikan "Blues Pills & Graveyard
// Tour 2026 klo 19" → kalenterin "Blues Pills, Graveyard klo 20"), tai lista
// kasvoi 55:stä 270:een (joulu). Siemen rakennetaan nyt samoista koostesivuista
// joita selaimen haku lukee, samalla hakusäännöllä: ensimmäiset 30 päivää ovat
// heti lopullisessa muodossaan ja loput täydentyvät listan perään.

/** Montako 10 päivän koostesivua hakusiemeneen (3 = 30 päivää). Koko 90
 *  päivän haku olisi noin 12 Mt jäsennettävää jokaisella sivun uusinnalla. */
export const HAKUSIEMENEN_SIVUJA = 3
/** Hakusiemenen katto: sama 60 riviä kuin sivujen omilla siemenillä oli.
 *  Ilman kattoa joulusivun HTML kasvoi 319 → 757 kt (kaikki 30 päivän osumat). */
export const HAKUSIEMENEN_KOKO = 60

/** Hakutulosten alku täysistä koostesivuista: aikajärjestys, ei toistoa. */
export function hakuSiemen(sivut: readonly (readonly Event[])[], nyt: number, hakusana: string): Event[] {
  const mukana = new Set<string>()
  const kaikki: Event[] = []
  for (const sivu of sivut) for (const e of sivu) {
    if (mukana.has(e.id)) continue
    mukana.add(e.id)
    kaikki.push(e)
  }
  const tulevat = kaikki.filter((e) => onTulossa(e, nyt))
  return jarjestaNakyma(suodataNakyma(tulevat, { haku: hakusana }), true).slice(0, HAKUSIEMENEN_KOKO).map(kevenna)
}

/** @param sivunParams  rakentaa sivun n hakuparametrit (lib/events-fetch
 *  tapahtumaHakuParams hakuikkunalle) — sama osoite kuin selaimen haulla.
 *  null, jos yksikin sivu jäi saamatta: vajaa siemen näyttäisi aukon. */
export async function haeHakuSiemen(origin: string, sivunParams: (sivu: number) => URLSearchParams, nyt: number, hakusana: string, sivuja = HAKUSIEMENEN_SIVUJA): Promise<Event[] | null> {
  const koosteet = await Promise.all(Array.from({ length: sivuja }, (_, i) => haeKooste(origin, sivunParams(i + 1))))
  // Tyhjä myöhempi sivu on mahdollinen (hiljainen jakso) — vain ensimmäisen
  // sivun puuttuminen tarkoittaa, ettei kooste vastannut.
  if (!koosteet[0]) return null
  const events = hakuSiemen(koosteet.map((k) => k?.events ?? []), nyt, hakusana)
  return events.length > 0 ? events : null
}
