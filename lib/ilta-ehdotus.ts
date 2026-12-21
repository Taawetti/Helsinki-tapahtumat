// "Tee tästä ilta": tapahtuman infokortin loppuun ruokapaikka ennen tapahtumaa
// ja baari sen jälkeen. Puhdasta logiikkaa (testit scripts/test-categories.ts);
// reitti app/api/ilta, näkymä components/IltaEhdotus.
//
// MIKSI (omistaja 18.12.2026): "ihminen ei jaksa keksiä enää nykyään vaan hänen
// pitää saada helppo ratkaisu nopeasti". Sovellus ei tunne käyttäjää, mutta
// tuntee tilanteen: mihin tapahtumaan hän on menossa, missä se on ja milloin se
// alkaa. Siitä saa valmiin illan kysymättä mitään.
//
// MIKSI INFOKORTISSA eikä etusivulla. Mitattu 16.11.–15.12.2026: etusivu oli
// 392 sivulatausta 2 228:sta. Useimmat tulevat Googlesta suoraan yhden
// tapahtuman sivulle, ja sen infokortti on ainoa ruutu, jonka he näkevät.
//
// EHDOT ovat tiukemmat kuin suunnitelmasivun listassa, koska huono ehdotus on
// pahempi kuin ei ehdotusta: paikka on auki juuri silloin, enintään 10 min
// kävely, vähintään 4 tähteä ja 100 arvostelua. Aukioloiltaan tuntematonta
// paikkaa ei ehdoteta lainkaan.
//
// JÄRJESTYS on arvosanan luotettavuus (lib/credibility: arvosana ja
// arvostelumäärä yhdessä), ei pelkkä tähtiluku: samalla arvosanalla enemmän
// arvosteltu paikka on varmempi ehdotus. Kävelymatka vähentää pisteitä.

import type { Event, Restaurant } from './types'
import { alkuTunti, aikaEnnen, paikkaPooli, type PaikkaEhdotus } from './suunnitelma-rakennin'
import { DUR_H, TRAVEL_BUFFER_H } from './group-scheduler'
import { helsinkiDateOf } from './helsinki-time'
import { isOutsideTargetAudience } from './audience'
import { getEventVibes } from './event-classify'
import { credibilityScore } from './credibility'
import { isOpenAt } from './opening-hours'

/** Ilta alkaa: tätä aikaisemmin alkavalle tapahtumalle ei ehdoteta iltaa. */
export const ILTA_ALKAA_H = 15
/** Vaihtoehtoja kumpaankin kohtaan ("Näytä toinen"). */
export const ILTA_VAIHTOEHTOJA = 3
export const ILTA_KAVELY_MAX = 10
/** Ehdotukseen vaadittu arvostelumäärä (listassa riittää 30). */
export const ILTA_ARVOSTELUJA_VAHINTAAN = 100
/** Kävelyminuutin hinta luotettavuuspisteissä (asteikko 0–1): 10 min = 0,06. */
const KAVELYN_PAINO = 0.006
/** Ruoka ennen tapahtumaa ehdotetaan vain, jos sinne ehtii: ruokailun pitää
 *  alkaa vähintään näin pitkän ajan päästä. */
export const RUOKAAN_EHTII_H = 0.25
/** Tapahtuman kesto, kun lähde ei kerro loppuaikaa (sama kuin suunnitelmassa). */
const OHJELMAN_KESTO_H = DUR_H.program

export interface IltaEhdotus { ruoka: PaikkaEhdotus[]; juoma: PaikkaEhdotus[] }

/** Seinäkellon hetki Date-oliona niin, että sen omat getterit (viikonpäivä,
 *  tunti) antavat Helsingin ajan millä tahansa palvelimella: aukiolokirjasto
 *  lukee nimenomaan niitä. Yli 24 tunnin arvo siirtyy seuraavalle päivälle. */
export function seinakello(paiva: string, h: number): Date {
  const d = new Date(`${paiva}T12:00:00`)
  // Minuutteina, jotta negatiivinen tunti (edellisen illan puoli) menee oikein.
  d.setHours(0, Math.round(h * 60), 0, 0)
  return d
}

/** Sopiiko tapahtuma illan rungoksi: tunnettu kellonaika illalla tai yöllä,
 *  sijainti tiedossa, ei peruttu eikä jo alkanut. */
export function sopiiIllaksi(e: Pick<Event, 'startTime' | 'startTimeApprox' | 'location'>, nyt: number): boolean {
  const h = alkuTunti(e.startTime)
  if (h === null || e.startTimeApprox) return false
  if (e.location?.lat == null || e.location?.lon == null) return false
  if (new Date(e.startTime).getTime() <= nyt) return false
  return h >= ILTA_ALKAA_H || h < 3
}

/** Onko tapahtuma sellainen, jonka ympärille ilta rakennetaan. Lohko ei kuulu
 *  kirjaston lastenkerholle tai työpajalle: mitattu 18.12.2026, ilman tätä
 *  "Jatkot: baari" tarjottiin tapahtumille "Tasty Snack -välipalaharrastus
 *  3.–6.-luokkalaisille" ja "Tapaa museokoira Rudi". Sama kohderyhmäsääntö
 *  kuin nostoissa (lib/audience), ja lisäksi lasten tapahtumat ja kirjastot
 *  pois kokonaan. Tarvitsee koko tapahtuman, joten tämä tarkistetaan
 *  selaimessa ennen hakua (components/IltaEhdotus). */
export function illanKohderyhmaa(e: Event): boolean {
  if (isOutsideTargetAudience(e)) return false
  const lajit = getEventVibes(e)
  if (lajit.includes('lapset') || lajit.includes('tyopaja')) return false
  return !/kirjasto|library|bibliotek/i.test(e.location?.name ?? '')
}

/** Tapahtuman loppu desimaalitunteina alkupäivän seinäkellossa (voi ylittää
 *  24): alku + kaksi tuntia.
 *
 *  LÄHTEEN LOPPUAIKAA EI KÄYTETÄ, vaikka se olisi tiedossa. Suunnitelman
 *  sovitin (lib/suunnitelma sovitaAjat) laskee tapahtuman kestoksi aina kaksi
 *  tuntia, ja lohkon pitää näyttää samat ajat kuin suunnitelma. Ensimmäinen
 *  versio luki loppuajan lähteestä: konsertti loppui klo 20.10, baari
 *  tarkistettiin auki olevaksi klo 20.25, mutta suunnitelma vei sinne klo
 *  21.21 ja merkitsi paikan kiinni olevaksi, koska se sulkeutui klo 22
 *  (21.12.2026). */
export function loppuTunti(e: Pick<Event, 'startTime'>): number | null {
  const alku = alkuTunti(e.startTime)
  return alku === null ? null : alku + OHJELMAN_KESTO_H
}

/** Ehdotukset tapahtuman ympärille. null = tapahtuma ei sovi illan rungoksi.
 *  Tyhjät listat = lähellä ei ole ehdot täyttävää paikkaa. */
export function iltaEhdotus(
  e: Pick<Event, 'startTime' | 'endTime' | 'startTimeApprox' | 'location'>,
  restaurants: readonly Restaurant[],
  nyt: number,
): IltaEhdotus | null {
  if (!sopiiIllaksi(e, nyt)) return null
  const paiva = helsinkiDateOf(e.startTime)
  const alku = alkuTunti(e.startTime)!
  // Aamuyön tapahtuma (klo 00–03): ruoka-aika lasketaan edellisen illan
  // puolelta, eli negatiivinen tunti, jonka seinakello siirtää eiliselle.
  const lahella = { lat: e.location!.lat, lon: e.location!.lon }
  // AUKI KOKO KÄYNNIN AJAN, ei vain saapuessa. Julkaisupäivänä 21.12.2026
  // jatkoiksi ehdotettiin baaria, joka sulkeutui alle tunnin päästä
  // saapumisesta: suunnitelman sovitin (lib/suunnitelma sovitaAjat) vaatii
  // tunnin aukiolon ja merkitsi askeleen kiinni olevaksi. `pysy` on käynnin
  // pituus tunteina pisimmän sallitun kävelyn jälkeen.
  const parhaat = (laji: 'ruoka' | 'drinkit', h: number, pysy: number): PaikkaEhdotus[] =>
    paikkaPooli(restaurants, { laji, hetki: seinakello(paiva, h), lahella })
      .filter((x) => x.auki && (x.kavelyMin ?? 0) <= ILTA_KAVELY_MAX && (x.r.reviewCount ?? 0) >= ILTA_ARVOSTELUJA_VAHINTAAN)
      .filter((x) => isOpenAt(x.r.openingHours, seinakello(paiva, h + pysy)) === true)
      .map((x) => ({ ...x, luotettavuus: credibilityScore(x.r.googleRating, x.r.reviewCount) - (x.kavelyMin ?? 0) * KAVELYN_PAINO }))
      .sort((a, b) => b.luotettavuus - a.luotettavuus || (b.r.reviewCount ?? 0) - (a.r.reviewCount ?? 0))
      .slice(0, ILTA_VAIHTOEHTOJA)
      .map(({ r, kavelyMin }) => ({ r, kavelyMin }))

  // Ruoka: pöytään ILTA_KAVELY_MAX:n mukaan lasketulla hetkellä, jotta jokainen
  // ehdokas ehtii. Ei ehdoteta, jos ruokailun pitäisi olla jo käynnissä.
  const ruokaH = aikaEnnen(alku, DUR_H.food, ILTA_KAVELY_MAX)
  const ehtii = new Date(e.startTime).getTime() - nyt >= (alku - ruokaH + RUOKAAN_EHTII_H) * 3_600_000
  const ruoka = ehtii ? parhaat('ruoka', ruokaH, DUR_H.food - 0.25) : []

  const loppu = loppuTunti(e)!
  const juoma = parhaat('drinkit', loppu + TRAVEL_BUFFER_H, ILTA_KAVELY_MAX / 60 + 1)
  return { ruoka, juoma }
}
