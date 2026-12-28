// Tapahtumahaun kaksi vaihetta RINNAKKAIN + armonaika, ja hakuavaimen
// rakentaminen yhdestä paikasta.
//
// ONGELMA (omistaja 24.9.2026, kuvakaappaus Viikonloppu → Stand up "· 3" →
// hetken päästä "· 19"): päivävalinnan vaihto haki ensin PIKAVAIHEEN (vain
// LinkedEvents, vain aikavälin ensimmäinen päivä) ja piirsi sen kuin
// valmiina; TÄYSI haku (46 lähdettä, koko väli) käynnistyi vasta pikavaiheen
// jälkeen ja korvasi listan 0,4–15 s myöhemmin. Mitattu tuotannosta 24.9.:
// täysi haku lämpimänä 0,3–0,7 s (viikko 2,8 s), kylmänä 8–15 s.
//
// RATKAISU TÄSSÄ: molemmat pyynnöt lähtevät samalla hetkellä. Jos täysi
// tulos ehtii ARMONAJASSA (0,8 s), pikatulosta ei näytetä lainkaan — lista
// ilmestyy kerralla oikeana eikä hypi. Muuten pikatulos näytetään väliaikana
// ja käyttöliittymä kertoo että haku on kesken (HomeClient: "Haetaan kaikista
// lähteistä…" + skeleton-kortit), kunnes täysi tulos korvaa sen.
//
// Puhdas funktio ilman Reactia: ajastin ja hakufunktiot annetaan parametrina,
// jotta logiikka on testattavissa ilman selainta (scripts/test-categories.ts).

import { CATEGORIES, type DateFilter } from './types'
import { getDateRange } from './utils'
import { KENTAT_KARTTA } from './tapahtumat-kevyt'
import { helsinkiToday } from './helsinki-time'
import { kuukausiVali, pikaKuukaudet } from './kuukausivalinta'

/** Armonaika: kuinka kauan täyttä tulosta odotetaan ennen pikatuloksen
 *  näyttämistä. Lämpimän täyden haun p95 oli mitatusti alle 0,8 s;
 *  pikahaku itse kesti lämpimänä 0,2–0,8 s, joten tätä pidempi odotus ei
 *  juuri lisäisi "kerralla oikein" -tapauksia mutta viivästyttäisi kylmän
 *  haun ensimmäistä maalausta. */
export const ARMONAIKA_MS = 800

type Tulos<T> = { ok: true; data: T } | { ok: false; error: unknown }

async function turvallisesti<T>(p: () => Promise<T>): Promise<Tulos<T>> {
  try {
    return { ok: true, data: await p() }
  } catch (error) {
    return { ok: false, error }
  }
}

export type VaiheLopputulos =
  /** Täysi tulos ehti armonajassa — pikatulosta ei näytetty. */
  | 'taysi-heti'
  /** Pikatulos näytettiin väliaikana, täysi korvasi sen. */
  | 'pika-sitten-taysi'
  /** Pikahaku epäonnistui, täysi tulos näytettiin kun se saapui. */
  | 'vain-taysi'
  /** Täysi haku epäonnistui — pikatulos jäi näkyviin. */
  | 'vain-pika'
  /** Molemmat epäonnistuivat. */
  | 'epaonnistui'
  /** Haku peruttiin (uusi suodatin) — mitään ei sovellettu perumisen jälkeen. */
  | 'peruttu'

export interface KaksivaiheOpts<T> {
  pika: () => Promise<T>
  taysi: () => Promise<T>
  /** Näytä pikatulos (haku jatkuu → kutsuja asettaa fetchingFull=true). */
  naytaPika: (data: T) => void
  /** Näytä täysi tulos (haku valmis). */
  naytaTaysi: (data: T) => void
  /** Täysi haku epäonnistui pikatuloksen jälkeen — kutsuja lopettaa "haku kesken" -tilan. */
  taysiEpaonnistui: () => void
  /** Kumpikaan ei tuottanut mitään. */
  epaonnistui: (error: unknown) => void
  /** Onko haku peruttu (AbortController) — tarkistetaan ennen jokaista sovellusta. */
  peruttu: () => boolean
  armonaikaMs?: number
  /** Ajastin — testeissä korvattava. */
  odota?: (ms: number) => Promise<void>
}

const oletusOdota = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export async function haeKahdessaVaiheessa<T>(o: KaksivaiheOpts<T>): Promise<VaiheLopputulos> {
  const odota = o.odota ?? oletusOdota
  const armonaika = o.armonaikaMs ?? ARMONAIKA_MS

  // Molemmat lähtevät heti — ennen tätä täysi haku odotti pikahaun valmistumista.
  const taysiP = turvallisesti(o.taysi)
  const pikaP = turvallisesti(o.pika)

  const eka = await Promise.race([
    taysiP.then((r) => ({ lahde: 'taysi' as const, r })),
    odota(armonaika).then(() => ({ lahde: 'aika' as const })),
  ])
  if (o.peruttu()) return 'peruttu'

  if (eka.lahde === 'taysi' && eka.r.ok) {
    o.naytaTaysi(eka.r.data)
    return 'taysi-heti'
  }

  // Armonaika kului (tai täysi kaatui heti): näytetään pikatulos väliaikana.
  const pika = await pikaP
  if (o.peruttu()) return 'peruttu'
  if (pika.ok) o.naytaPika(pika.data)

  const taysi = await taysiP
  if (o.peruttu()) return 'peruttu'
  if (taysi.ok) {
    o.naytaTaysi(taysi.data)
    return pika.ok ? 'pika-sitten-taysi' : 'vain-taysi'
  }
  if (pika.ok) {
    o.taysiEpaonnistui()
    return 'vain-pika'
  }
  o.epaonnistui(taysi.error ?? pika.error)
  return 'epaonnistui'
}

// ── Hakuavain ────────────────────────────────────────────────────────────────
// Sama rakentaja hakua, välimuistin tarkistusta JA esilatausta varten. Kolme
// erillistä URLSearchParams-rakennusta (fetchEvents, filter-effekti, esilataus)
// eivät saa ajautua eri järjestykseen — muuten esiladattu tulos jää
// käyttämättä, koska avain on eri merkkijono.

export interface HakuAvainOpts {
  dateFilter: DateFilter
  customDate?: string
  customDateEnd?: string
  page: number
  municipality: string
  bbox?: string
  activeCategories?: string[]
}

export function kategoriaAvainsanat(activeCategories: string[] = []): string {
  return activeCategories
    .flatMap((id) => CATEGORIES.find((c) => c.id === id)?.keywords ?? [])
    .join(',')
}

export function tapahtumaHakuParams(o: HakuAvainOpts): URLSearchParams {
  const { start, end, startAfter } = getDateRange(o.dateFilter, o.customDate, o.customDateEnd)
  const params = new URLSearchParams({ start, end, page: String(o.page), municipality: o.municipality })
  if (startAfter) params.set('startAfter', startAfter)
  if (o.bbox) params.set('bbox', o.bbox)
  // keyword EI mene palvelimelle (ks. hooks/useEvents): LinkedEventsin text-haku
  // ei tunne esiintyjänimiä ja pudotti mitatusti koko aineiston.
  const kws = kategoriaAvainsanat(o.activeCategories)
  if (kws) params.set('categories', kws)
  // KUUKAUSI = KARTAN IKKUNA (HomeClient: mode 'map' → 'month'; tyhjän
  // kategorian "tulevat"-täydennys). Kevyt muoto (lib/tapahtumat-kevyt):
  // koordinaatilliset tapahtumat ilman kuvauksia, neljäsosa täyden koosta.
  // Parametri on osa avainta, jotta lämmitys, välimuistin tarkistus ja haku
  // osuvat samaan reunavälimuistin merkintään.
  if (o.dateFilter === 'month') params.set('kentat', KENTAT_KARTTA)
  return params
}

/** Esiladattavat naapuri-ikkunat kun etusivun Tänään-haku on valmis:
 *  ne joihin päivächipit vievät ja jotka mahtuvat yhteensä alle 1 MB:iin.
 *  Viikko (1,8 MB, mitattu 24.9.2026) jätetään pois. */
export const ESILADATTAVAT: readonly DateFilter[] = ['tonight', 'tomorrow', 'weekend']

/** CDN:n lämmitys (app/api/warm): ne ikkunat joihin päivächipit vievät, sekä
 *  kartan kuukausi-ikkuna kevyenä. Kuukausi rakentui kylmänä 7,8 s (mitattu
 *  30.10.2026) eikä ollut listalla, joten kartan avaaja maksoi sen itse.
 *  Reitti antaa kevyelle kuukaudelle 15 min reunavälimuistin, joten 5 min
 *  lämmitys osuu enimmäkseen reunaan eikä rakenna kuukautta joka kerta.
 *  Sama avainrakentaja kuin selaimen haussa — lämmitetty osoite on merkki
 *  merkiltä sama kuin käyttäjän pyyntö, muuten CDN-osuma ei synny. */
export const LAMMITETTAVAT: readonly DateFilter[] = ['today', 'tonight', 'tomorrow', 'weekend', 'week', 'month']

/** Koosteen sivun pituus päivinä (app/api/events DAYS_PER_PAGE lukee tämän).
 *  Selaimen hakuikkuna laskee tästä, montako sivua se hakee rinnakkain. */
export const SIVUN_PAIVAT = 10

/** Montako sivua väli start…end (YYYY-MM-DD, molemmat mukana) tarvitsee —
 *  sama päivälaskenta kuin koosteessa (totalDays). */
export function sivumaara(start: string, end: string): number {
  const paivia = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1)
  return Math.ceil(paivia / SIVUN_PAIVAT)
}

/** Lämmitettävät osoitteet: päivächippien ikkunat sivulla 1 sekä 90 pv
 *  hakuikkunan KAIKKI sivut. Haku oli ainoa lämmittämätön ikkuna: sen 10 sivua
 *  rakentuivat käyttäjälle kylmänä 5–10 s kukin, ja haku valmistui mitatusti
 *  79–102 s (4.11.2026). Lämmitettynä sivu on reunaosuma (~0,3 s), ja reunan
 *  stale-while-revalidate pitää sen heti vastaavana tunnin, vaikka lämmitys
 *  jäisi väliin. LinkedEventsin päiväpalat jakavat fetch-välimuistin muiden
 *  ikkunoiden kanssa, joten lisäkuorma on vain kuukauden ulkopuoliset päivät. */
export function lammitettavatParams(municipality = 'helsinki', o: { hakusivut?: boolean } = {}): { filter: DateFilter; params: URLSearchParams }[] {
  const paivaikkunat = LAMMITETTAVAT.map((filter) => ({ filter, params: tapahtumaHakuParams({ dateFilter: filter, page: 1, municipality }) }))
  if (o.hakusivut === false) return paivaikkunat
  const { start, end } = getDateRange('search')
  const hakusivut = Array.from({ length: sivumaara(start, end) }, (_, i) =>
    ({ filter: 'search' as DateFilter, params: tapahtumaHakuParams({ dateFilter: 'search', page: i + 1, municipality }) }))
  return [...paivaikkunat, ...hakusivut, ...kuukausisivujenParams(municipality)]
}

/** Päivävalikon kuukausinappien välit (tämä ja seuraava kuukausi) kaikkine
 *  sivuineen. Kuukausi valittiin ensimmäisen kerran 28.12.2026, ja kylmänä
 *  tammikuun neljä sivua rakentuivat 6–16 s kukin: näkymä valmistui 20 s:ssa
 *  ja kärkikortit vaihtuivat kesken latauksen. Lämpimänä sama aukesi 0,5 s:ssa.
 *  Lämmitetään samalla kierroksella kuin hakusivut (15 min välein); reuna
 *  tarjoaa sitä vanhemman sivun heti ja päivittää taustalla. Osoite on sama
 *  kuin selaimen pyyntö: 'range' + kuukauden alku ja loppu (lib/kuukausivalinta). */
export function kuukausisivujenParams(municipality = 'helsinki', tanaan: string = helsinkiToday()): { filter: DateFilter; params: URLSearchParams }[] {
  return pikaKuukaudet(tanaan).flatMap(({ y, m }) => {
    const vali = kuukausiVali(y, m, tanaan)
    if (!vali) return []
    return Array.from({ length: sivumaara(vali.alku, vali.loppu) }, (_, i) =>
      ({ filter: 'range' as DateFilter, params: tapahtumaHakuParams({ dateFilter: 'range', customDate: vali.alku, customDateEnd: vali.loppu, page: i + 1, municipality }) }))
  })
}
