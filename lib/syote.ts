// Etusivun syöte (puhelin): mitkä tapahtumat, missä järjestyksessä ja minkä
// kokoisella kuvalla.
//
// MIKSI (omistaja 15.–16.12.2026). Etusivun ensimmäinen ruutu oli valikoita:
// päivänapit, Lista/Kartta, nostokortti ja lajiruudukko ennen ensimmäistäkään
// tapahtumakorttia. Syöte näyttää sisällön heti, isoilla kuvilla ja isolla
// tekstillä, samalla alaspäin selattavalla mekaniikalla johon ihmiset ovat
// tottuneet. Mallia hiottiin viisi kierrosta (~/Documents/MitaTanaan-kokeilut),
// ja tämän tiedoston säännöt ovat niiden lopputulos:
//
//  1. KUVA EI RATKAISE MUKAANPÄÄSYÄ, VAIN KORTIN KUVA-ALUEEN. Ensimmäisessä
//     mallissa syötteeseen pääsi vain isolla kuvalla, ja omistaja huomasi heti
//     että hyviä tapahtumia jäi pois (ke 16.12.2026: 16 korttia 163:sta; Osmo
//     Ikonen G Livelabissa putosi 222 px:n lippukuvan takia). Nyt järjestys
//     tulee valitseHerosta ILMAN kuvavaatimusta ja kuva vaikuttaa vain siihen,
//     piirretäänkö se koko leveydelle vai omassa koossaan.
//  2. LAJIT VUOROTELLEN. Pelkkä nostojärjestys antoi samana päivänä kärkeen
//     kaksi lätkämatsia ja kolme joulukonserttia. Vierekkäin ei tule kahta
//     samaa lajia, jos seuraavien joukossa on muuta.
//  3. MASSALAJIT KOOSTEKORTTEINA. 19 kuvatonta tietovisaa peräkkäin hautaisi
//     kaiken muun. Yksi kortti "19 tietovisaa" avaa ne listana. Sivulle
//     pyyhkäistävä rivi hylättiin: se rikkoi yhtenäisen korttimuodon ja
//     yhden selaussuunnan.
//
// Kaikki tässä on PUHDASTA: sama syöte samasta listasta palvelimella ja
// selaimessa (ei Date.now, ei localStoragea), koska etusivun ensimmäinen
// piirto tulee SSR-siemenestä ja eroava tulos olisi hydraatiovirhe.

import type { Event } from './types'
import { valitseHero, onVisa, onPeruttu, poimintaJarjestys, onAreenakeikka } from './picks'
import { isOutsideTargetAudience } from './audience'
import { getEventVibes, ohjelmatyyppi } from './event-classify'
import { helsinkiMinutesOfDay, helsinkiISO, formatEventDateNumeric, helsinkiDateOf } from './helsinki-time'
import { tuntematonAika, formatTime } from './utils'
import { PIKKUKUVA } from './kuvakoko'

/** Kortin kuva-alue: 'iso' täyttää leveyden, 'pieni' näytetään omassa
 *  koossaan matalammalla alueella, 'ei' saa lajin värin ja merkin. */
export type SyoteKuva = 'iso' | 'pieni' | 'ei'

export interface SyoteTapahtuma { tyyppi: 'tapahtuma'; e: Event; kuva: SyoteKuva; /** Kärkikortin syy (käännösavain), ks. karjenSyyt. */ syy?: SyySelite }
export type KoosteId = 'visat' | 'ilmaiset' | 'nayttelyt'
export interface SyoteKooste { tyyppi: 'kooste'; id: KoosteId; emoji: string; tapahtumat: Event[] }
export type SyoteKohde = SyoteTapahtuma | SyoteKooste

// Lähteiden pikkukuvat tunnistetaan osoitteesta: lib/kuvakoko.

export function syoteKuva(e: Pick<Event, 'image'>): SyoteKuva {
  if (!e.image) return 'ei'
  return PIKKUKUVA.test(e.image) ? 'pieni' : 'iso'
}

/** Leveys, jota kapeampi ladattu kuva piirretään pienenä. */
export const ISON_KUVAN_MINIMI = 600

/** Laji vuorottelua ja kortin lajimerkintää varten: lähteen kertoma
 *  ohjelmatyyppi ensin, muuten luokittelijan ensimmäinen laji. */
export function syotteenLaji(e: Event): string {
  return ohjelmatyyppi(e)[0] ?? getEventVibes(e)[0] ?? 'muu'
}

/** Järjestää uudelleen niin, ettei kahta samaa lajia tule peräkkäin, kun
 *  seuraavien `ikkuna` ehdokkaan joukossa on muuta. Vahvimmat pysyvät
 *  alussa: ehdokas voi nousta enintään ikkunan verran. */
export function vuorotteleLajit(events: readonly Event[], ikkuna = 8): Event[] {
  const jono = [...events]
  const out: Event[] = []
  while (jono.length) {
    const edellinen = out.length ? syotteenLaji(out[out.length - 1]) : null
    const j = jono.slice(0, ikkuna).findIndex((e) => syotteenLaji(e) !== edellinen)
    out.push(jono.splice(j < 0 ? 0 : j, 1)[0])
  }
  return out
}

/** Syötteen yksittäisten korttien enimmäismäärä. Loput löytyvät koosteista,
 *  lajeista, hausta ja koko listasta. */
export const SYOTE_ENINTAAN = 45
/** Kärjen koko: näin monta ensimmäistä korttia valitaan lajisäännöillä. */
export const KARKI = 5
/** Lajien vaihtelu haetaan näin monen vahvimman kuvallisen joukosta. */
export const KARJEN_IKKUNA = 15
/** Samaa lajia kärjessä enintään näin monta (urheilua yksi). */
export const KARJESSA_SAMAA = 2
/** Monta päivää jatkunut päivittäinen tapahtuma: festivaalilähteen rivi
 *  "Tuomaan Markkinat (päivä 20/26)". Kolme ensimmäistä päivää se on uutinen. */
const KESTO = /\(päivä (\d+)\/\d+\)/i
export const onKestotapahtuma = (e: Pick<Event, 'title'>): boolean => { const m = KESTO.exec(e.title); return !!m && Number(m[1]) > 3 }
/** Kooste tehdään vasta, kun samaa on näin monta. */
export const KOOSTE_VAHINTAAN = 4
// Koosteiden paikat syötteessä (monennenko kortin jälkeen). Ensimmäinen vasta
// viiden kortin jälkeen, jotta kärki on aina yksittäisiä tapahtumia.
const KOOSTEEN_PAIKKA: Record<KoosteId, number> = { visat: 6, ilmaiset: 16, nayttelyt: 28 }

const ILTA_ALKAA_MIN = 15 * 60
const onNayttely = (e: Event) => { const v = getEventVibes(e); return v.includes('museo') || v.includes('taide') }

/** KÄRKI: syötteen viisi ensimmäistä korttia.
 *
 *  Useimmat näkevät vain ne. Pelkkä nostojärjestys antoi ke 16.12.2026
 *  kärkeen keikan, lätkämatsin, keikan, lätkämatsin ja keikan; omistajan
 *  käsin valitsema viisikko oli keikka, lätkä, stand up, ooppera ja ilmainen
 *  joulutori, ja se oli selvästi parempi ("parempi nyt tämä seka"). Säännöt
 *  ovat ne, joilla käsin valittiin:
 *   - viisi eri lajia (urheilua siis enintään yksi), vahvimmasta alkaen
 *   - mukana yksi ilmainen, jos hyvä löytyy: se tulee viidenneksi eikä vie
 *     paikkaa vahvimmilta. Ilmainen saa tulla nostojen ulkopuolelta, koska
 *     tori tai avoin tapahtuma ei aina täytä nostojen ehtoja.
 *   - ensimmäisellä kortilla iso kuva (la 19.12.2026 vahvin nosto oli
 *     kuvaton, jolloin sovelluksen ensimmäinen ruutu olisi ollut väripohja)
 *  Kun lajeja on vähemmän kuin viisi, loput paikat täytetään vahvimmilla.
 *
 *  @param vahvimmat  valitseHeron järjestys, vahvin ensin
 *  @param kaikki     kaikki kelvolliset tapahtumat (ilmaisen haku) */
export function valitseKarki(vahvimmat: readonly Event[], kaikki: readonly Event[]): Event[] {
  // KÄRKEEN VAIN ISOLLA KUVALLA JA VAHVIMPIEN JOUKOSTA. Ensimmäinen versio
  // haki viisi eri lajia koko nostolistasta kuvasta välittämättä: to
  // 17.12.2026 kärkeen nousi kolme kuvatonta korttia (klubi-ilta, panimon
  // komediaklubi) Savoyn, Tavastian ja Finlandia-talon kuvallisten iltojen
  // ohi. Laji vaihtelee vain silloin, kun vaihtoehto on oikeasti vahva.
  // LOPPUUNMYYTY EI KUULU KÄRKEEN: viisi ensimmäistä korttia ovat ehdotuksia
  // illalle, ja ehdotus, johon ei pääse, on umpikuja. Oopperan oma kalenteri
  // (lib/ooppera-parse, 16.12.2026) toi listaan joulukuun loppuunmyydyt
  // Pähkinänsärkijät isolla kuvalla. Ne näkyvät syötteessä alempana
  // merkinnällä Loppuunmyyty ja koko listassa kuten ennen.
  const kuvalliset = vahvimmat.filter((e) => syoteKuva(e) === 'iso' && !e.soldOut)
  const karki: Event[] = []
  const lajit = new Set<string>()
  for (const e of kuvalliset.slice(0, KARJEN_IKKUNA)) {
    if (karki.length >= KARKI) break
    const l = syotteenLaji(e)
    if (lajit.has(l)) continue
    lajit.add(l)
    karki.push(e)
  }
  // Lajeja alle viisi vahvimpien joukossa: loput paikat kaikista kuvallisista
  // niin, että samaa lajia on enintään kaksi ja urheilua yksi (ke 16.12.2026
  // toiseksi vahvin täyte olisi ollut illan toinen lätkämatsi).
  const maara = (l: string) => karki.filter((e) => syotteenLaji(e) === l).length
  for (const e of kuvalliset) {
    if (karki.length >= KARKI) break
    const l = syotteenLaji(e)
    if (karki.includes(e) || maara(l) >= (l === 'urheilu' ? 1 : KARJESSA_SAMAA)) continue
    karki.push(e)
  }
  // Hiljainen päivä: ensin kuvalliset lajista välittämättä, viimeisenä
  // keinona kuvattomat.
  for (const e of [...kuvalliset, ...vahvimmat.filter((x) => !x.soldOut), ...vahvimmat]) {
    if (karki.length >= KARKI) break
    if (!karki.includes(e)) karki.push(e)
  }

  if (!karki.some((e) => e.isFree)) {
    const ilmaiset = kaikki
      .filter((e) => e.isFree && !e.soldOut && syoteKuva(e) === 'iso' && !e.startTimeApprox && !tuntematonAika(e.startTime) && !isOutsideTargetAudience(e))
      // Viikkoja jatkunut tori ei ole vinkki ("kaikki tietävät Tuomaan
      // Markkinat", omistaja 15.12.2026): tuore ilmainen ensin.
      .sort((a, b) => Number(onKestotapahtuma(a)) - Number(onKestotapahtuma(b)) || poimintaJarjestys(a, b))
    // Mieluiten laji, jota kärjessä ei vielä ole (viidennen paikka vapautuu).
    const muutLajit = new Set(karki.slice(0, KARKI - 1).map(syotteenLaji))
    const ilmainen = ilmaiset.find((e) => !onKestotapahtuma(e) && !muutLajit.has(syotteenLaji(e))) ?? ilmaiset[0]
    if (ilmainen) {
      if (karki.length >= KARKI) karki[KARKI - 1] = ilmainen
      else karki.push(ilmainen)
    }
  }

  const iso = karki.findIndex((e) => syoteKuva(e) === 'iso')
  if (iso > 0) karki.unshift(karki.splice(iso, 1)[0])
  return karki
}

/** @param o.koosteet  false = pelkät kortit. Osittaisella datalla (SSR-siemen,
 *    pikatulos) koosteiden lukumäärät olisivat vääriä ja kortit siirtyisivät,
 *    kun koko data saapuu; kortit itse pysyvät samoina, koska palvelin panee
 *    ne siemeneen (lib/ensiruudun-siemen). */
function laskeKortit(events: readonly Event[]) {
  const kelpaa = events.filter((e) => !onPeruttu(e))
  // Tietovisat eivät kilpaile yksittäisistä paikoista: ne ovat koosteessa.
  const visat = kelpaa.filter(onVisa)
  const visaIdt = new Set(visat.map((e) => e.id))

  const ehdokkaat = kelpaa.filter((e) => !visaIdt.has(e.id))
  const vahvimmat = valitseHero(ehdokkaat, SYOTE_ENINTAAN, false)
  const karki = valitseKarki(vahvimmat, ehdokkaat)
  const karkiIdt = new Set(karki.map((e) => e.id))
  // Loput lajit vuorotellen. Kärjen viimeinen on jonon alussa vain, jotta
  // sauma ei ala samalla lajilla; se pudotetaan pois (slice).
  const loput = vuorotteleLajit([karki[karki.length - 1], ...vahvimmat.filter((e) => !karkiIdt.has(e.id))].filter(Boolean)).slice(karki.length ? 1 : 0)
  const nostot = [...karki, ...loput].slice(0, SYOTE_ENINTAAN)
  return { kelpaa, visat, visaIdt, vahvimmat, nostot }
}

/** Tapahtumat, jotka palvelimen siemenen pitää sisältää, jotta selain laskee
 *  siemenestä samat kortit kuin koko datasta: kortit JA kaikki vahvimmat.
 *  Pelkät kortit eivät riitä. Kun kärjen ilmainen tuli nostojen ulkopuolelta,
 *  viimeinen vahvin putosi korttirajan yli ja jäi siemenestä pois; selain
 *  täytti sen paikan klubi-illalla, ja järjestys muuttui 14. kortista alkaen,
 *  kun koko data saapui (pe 18.12.2026). valitseHero antaa osajoukosta saman
 *  tuloksen vain, kun osajoukossa on koko sen oma valinta. */
export function syotteenSiemen(events: readonly Event[]): Event[] {
  const { vahvimmat, nostot } = laskeKortit(events)
  const mukana = new Set<string>()
  return [...nostot, ...vahvimmat].filter((e) => (mukana.has(e.id) ? false : (mukana.add(e.id), true)))
}

// ── Kärkikortin syy ─────────────────────────────────────────────────────────
//
// Omistaja 18.12.2026, käyttäjän toive: sovelluksen pitäisi antaa hyvät
// tapahtumat valmiina, "ihminen ei jaksa nykyään etsiä itse". Syöte näytti jo
// illan vahvimmat, mutta kortti ei kertonut, MIKSI juuri se on kärjessä, joten
// se luki listana eikä suosituksena. Viidellä ensimmäisellä kortilla on nyt
// yksi lyhyt rivi, joka kertoo syyn.
//
// SYY ON AINA TOSI JA LASKETTU: se tulee tiedosta, jonka perusteella kortti
// kärkeen valittiin (areenapaikka, kärjen ainoa ottelu, ilmaispaikka, lajinsa
// vahvin), tai lähteen omasta päivämäärästä (viimeinen päivä). Mitään ei
// keksitä, ja kortti ilman syytä jää ilman riviä.

export type SyySelite =
  | 'feed.why_last' | 'feed.why_premiere' | 'feed.why_arena' | 'feed.why_match' | 'feed.why_free'
  | 'feed.why_keikka' | 'feed.why_standup' | 'feed.why_teatteri' | 'feed.why_yoelama'
  | 'feed.why_nayttely' | 'feed.why_festivaali' | 'feed.why_lapset'

const LAJIN_SYY: Record<string, SyySelite> = {
  keikka: 'feed.why_keikka', standup: 'feed.why_standup', teatteri: 'feed.why_teatteri', yoelama: 'feed.why_yoelama',
  museo: 'feed.why_nayttely', taide: 'feed.why_nayttely', festivaali: 'feed.why_festivaali', lapset: 'feed.why_lapset',
}
const ENSI_ILTA = /ensi-?ilta|kantaesitys|premiere/i

/** Kärjen korttien syyt tunnisteen mukaan. Vahvin peruste ensin: viimeinen
 *  päivä, ensi-ilta (otsikossa), illan isoin keikka (vain yhdelle), ottelu,
 *  ilmaisvinkki, muuten lajinsa poiminta.
 *
 *  LAJIN SYY VAIN LAJIN ENSIMMÄISELLE. Hiljaisena päivänä kärki täyttyy
 *  samasta lajista: julkaisupäivänä ma 21.12.2026 neljällä kortilla luki
 *  "Illan keikka", jolloin rivi ei enää sanonut mitään. Lajinsa vahvin saa
 *  rivin, muut jäävät ilman.
 *  @param tanaan  näkymän päivä VVVV-KK-PP */
export function karjenSyyt(karki: readonly Event[], tanaan: string): Map<string, SyySelite> {
  const syyt = new Map<string, SyySelite>()
  let areena = false
  const kaytetyt = new Set<SyySelite>()
  for (const e of karki) {
    const laji = syotteenLaji(e)
    let syy: SyySelite | undefined
    if (e.endTime && helsinkiDateOf(e.endTime) === tanaan && helsinkiDateOf(e.startTime) < tanaan) syy = 'feed.why_last'
    else if (ENSI_ILTA.test(e.title)) syy = 'feed.why_premiere'
    else if (!areena && onAreenakeikka(e)) { syy = 'feed.why_arena'; areena = true }
    else if (laji === 'urheilu') syy = 'feed.why_match'
    else if (e.isFree) syy = 'feed.why_free'
    else {
      const lajin = LAJIN_SYY[laji]
      if (lajin && !kaytetyt.has(lajin)) { syy = lajin; kaytetyt.add(lajin) }
    }
    // Areenakeikka on myös illan keikka: toinen keikka ei saa samaa asemaa.
    if (syy === 'feed.why_arena') kaytetyt.add('feed.why_keikka')
    if (syy) syyt.set(e.id, syy)
  }
  return syyt
}

/** @param o.tanaan  annettuna (yhden päivän Tänään-näkymä) kärkikortit saavat
 *    syyrivin. Muissa näkymissä "Illan ..." ei pitäisi paikkaansa. */
export function rakennaSyote(events: readonly Event[], o: { koosteet?: boolean; tanaan?: string } = {}): SyoteKohde[] {
  const { kelpaa, visat, visaIdt, nostot } = laskeKortit(events)
  const mukana = new Set(nostot.map((e) => e.id))
  const syyt = o.tanaan ? karjenSyyt(nostot.slice(0, KARKI), o.tanaan) : null
  const kohteet: SyoteKohde[] = nostot.map((e) => ({ tyyppi: 'tapahtuma', e, kuva: syoteKuva(e), ...(syyt?.has(e.id) ? { syy: syyt.get(e.id) } : {}) }))

  if (o.koosteet === false) return kohteet

  const aika = (e: Event) => new Date(e.startTime).getTime()
  const ilmaiset = kelpaa
    .filter((e) => e.isFree && !mukana.has(e.id) && !visaIdt.has(e.id) && !tuntematonAika(e.startTime) && helsinkiMinutesOfDay(e.startTime) >= ILTA_ALKAA_MIN)
    .sort((a, b) => aika(a) - aika(b))
  const ilmaisIdt = new Set(ilmaiset.map((e) => e.id))
  const nayttelyt = kelpaa
    .filter((e) => onNayttely(e) && !mukana.has(e.id) && !visaIdt.has(e.id) && !ilmaisIdt.has(e.id))
    .sort((a, b) => aika(a) - aika(b))

  const koosteet: SyoteKooste[] = [
    { tyyppi: 'kooste', id: 'visat', emoji: '🍺', tapahtumat: [...visat].sort((a, b) => aika(a) - aika(b)) },
    { tyyppi: 'kooste', id: 'ilmaiset', emoji: '🎁', tapahtumat: ilmaiset },
    { tyyppi: 'kooste', id: 'nayttelyt', emoji: '🎨', tapahtumat: nayttelyt },
  ]
  // Lopusta alkuun, jotta aiemmat lisäykset eivät siirrä myöhempiä paikkoja.
  for (const k of koosteet.filter((k) => k.tapahtumat.length >= KOOSTE_VAHINTAAN).reverse()) {
    kohteet.splice(Math.min(KOOSTEEN_PAIKKA[k.id], kohteet.length), 0, k)
  }
  return kohteet
}

/** Kaikki syötteen kautta löytyvät tapahtumat (kortit + koosteiden sisältö). */
export function syotteenTapahtumat(kohteet: readonly SyoteKohde[]): Event[] {
  return kohteet.flatMap((k) => (k.tyyppi === 'tapahtuma' ? [k.e] : k.tapahtumat))
}

// ── "Seuraavaksi": syötteen samat kortit kellon mukaan ──────────────────────
//
// MIKSI (omistaja 16.12.2026). Syöte on järjestetty parhaasta alkaen, joten
// "mihin ehdin vielä" vaati selaamista ja kellonaikojen lukemista. Vanha
// ⏰ Seuraavaksi -näkymä (6.9.2026) jäi syötteessä puhelimella piiloon.
//
// MIKSI EI PUHDAS AIKAJÄRJESTYS. Omistajan huoli oli, että aikajärjestys tuo
// esiin "kuvattomia ja huonompia tapahtumia", ja mittaus vahvisti sen:
// ke 16.12.2026 klo 12 seuraavat 42 alkavaa tapahtumaa olivat kirjastojen
// kielikahviloita, satutunteja ja työnhakupajoja, ennen ensimmäistäkään
// konserttia (klo 18). Klo 23.15 lista alkoi torstaiaamun satutuokiolla.
// Siksi TÄSSÄ ON TÄSMÄLLEEN SYÖTTEEN OMA VALIKOIMA (laskeKortit: nostot),
// vain alkamisjärjestyksessä ja ilman jo alkaneita. Seuraavaksi ei siis voi
// näyttää mitään, mitä syötteessä ei ole.
//
// KUN PÄIVÄ LOPPUU KESKEN, lista jatkuu huomiseen otsikon alla.
//
// MISTÄ SE AVATAAN. Ensimmäinen malli oli kytkin "Parhaat ensin / Seuraavaksi"
// syötteen otsikon alla; omistaja hylkäsi sen ("ei ole hyvä nuo eri napit",
// 16.12.2026) ja ehdotti kellonajan valintaa päivänapin valikkoon: etusivu
// pysyy siistinä, ja se joka haluaa etsiä kellon mukaan, löytää sen sieltä.
// Valinta on "Nyt" tai tasatunti (AlkaenKlo), ks. components/PaivaSheet.

/** Kellonaikavalinta: tästä hetkestä tai tasatunnista (0–23) alkaen. */
export type AlkaenKlo = 'nyt' | number

/** Hetki, jonka JÄLKEEN alkavat näytetään. Tasatunti on mukana ("klo 19
 *  alkaen" näyttää klo 19.00 alkavat), mutta mennyttä ei näytetä koskaan.
 *  @param paiva näkymän päivä muodossa VVVV-KK-PP */
export function alkaenHetki(klo: AlkaenKlo, paiva: string, nyt: number): number {
  if (klo === 'nyt') return nyt
  const [v, k, p] = paiva.split('-').map(Number)
  return Math.max(nyt, new Date(helsinkiISO(v, k, p, klo, 0)).getTime() - 1)
}

/** Valikon tunnit. Tänään seuraavasta tasatunnista iltaan (mennyttä tuntia ei
 *  voi valita), muina päivinä aamupäivästä alkaen. "Illalla" alkaa klo 17. */
export function valittavatTunnit(o: { tanaan: boolean; ilta?: boolean; nytMinuutit: number }): number[] {
  const eka = Math.max(o.tanaan ? Math.floor(o.nytMinuutit / 60) + 1 : 10, o.ilta ? 17 : 0)
  return Array.from({ length: Math.max(0, 24 - eka) }, (_, i) => eka + i)
}

/** Kun tältä päivältä alkaa enää alle näin monta, lista jatkuu huomiseen. */
export const SEURAAVAKSI_TAYTTO = 15

export interface Seuraavaksi {
  /** Tämän näkymän tapahtumat, jotka eivät ole vielä alkaneet. */
  tanaan: SyoteKohde[]
  /** Huomisen valikoima alkamisjärjestyksessä (tyhjä, jos ei tarvita tai ei vielä haettu). */
  huomenna: SyoteTapahtuma[]
  /** Tältä päivältä on jäljellä niin vähän, että huominen kuuluu perään. */
  kaipaaHuomista: boolean
}

const alkuMs = (e: Event) => new Date(e.startTime).getTime()
/** Loppuunmyyty: lähteen merkintä tai otsikon alku ("Loppuunmyyty Ina
 *  Forsman: Motown Christmas", Malmitalo). Seuraavaksi vastaa kysymykseen
 *  "mihin ehdin vielä", eikä loppuunmyytyyn ehdi. */
export const onLoppuunmyyty = (e: Event) => !!e.soldOut || /^\s*loppuunmyyty\b/i.test(e.title)
/** Alkaa vasta `nyt` jälkeen, alkamishetki on tiedossa (ei päivätarkkuuden
 *  00.00) ja sinne pääsee vielä. */
const alkaaViela = (e: Event, nyt: number) => !tuntematonAika(e.startTime) && alkuMs(e) > nyt && !onLoppuunmyyty(e)
/** Alkamisjärjestys; samaan aikaan alkavat pysyvät syötteen järjestyksessä
 *  (vahvin ensin), koska Array.sort on vakaa. */
const kellonMukaan = (lista: Event[]) => [...lista].sort((a, b) => alkuMs(a) - alkuMs(b))

/** @param events     näkymän tapahtumat (sama lista kuin rakennaSyote saa)
 *  @param huomenna   huomisen tapahtumat, tai null kun niitä ei ole (vielä) haettu
 *  @param nyt        hetki, jonka jälkeen alkavat näytetään
 *  @param o.jatka    false = näkymä ei ole tämä päivä, huomista ei liitetä
 *  @param o.koosteet false = osittainen data, visat odottavat koko dataa */
export function rakennaSeuraavaksi(
  events: readonly Event[], huomenna: readonly Event[] | null, nyt: number,
  o: { jatka?: boolean; koosteet?: boolean } = {},
): Seuraavaksi {
  const { visat, nostot } = laskeKortit(events)
  const kortit = kellonMukaan(nostot.filter((e) => alkaaViela(e, nyt)))
  const tanaan: SyoteKohde[] = kortit.map((e) => ({ tyyppi: 'tapahtuma', e, kuva: syoteKuva(e) }))

  // Tietovisat yhtenä korttina ensimmäisen visan alkamishetken kohdalla:
  // ke 16.12.2026 klo 18.30 alkavia visoja oli 12, ja ne olisivat täyttäneet
  // klo 19:n kohdan kuvattomilla korteilla.
  if (o.koosteet !== false) {
    const alkavatVisat = kellonMukaan(visat.filter((e) => alkaaViela(e, nyt)))
    if (alkavatVisat.length >= KOOSTE_VAHINTAAN) {
      const eka = alkuMs(alkavatVisat[0])
      const i = kortit.findIndex((e) => alkuMs(e) > eka)
      tanaan.splice(i < 0 ? tanaan.length : i, 0, { tyyppi: 'kooste', id: 'visat', emoji: '🍺', tapahtumat: alkavatVisat })
    }
  }

  const kaipaaHuomista = o.jatka !== false && kortit.length < SEURAAVAKSI_TAYTTO
  const tanaanIdt = new Set(kortit.map((e) => e.id))
  const huomisenKortit = kaipaaHuomista && huomenna
    ? kellonMukaan(laskeKortit(huomenna).nostot.filter((e) => alkaaViela(e, nyt) && !tanaanIdt.has(e.id)))
    : []
  return {
    tanaan,
    huomenna: huomisenKortit.map((e) => ({ tyyppi: 'tapahtuma', e, kuva: syoteKuva(e) })),
    kaipaaHuomista,
  }
}

/** Kortin kellonaikalapun teksti (syötekortti ja lajinäkymän rivi).
 *  Yhden päivän näkymässä pelkkä kellonaika ("klo 19.00"); usean päivän
 *  näkymässä päivä edessä ("la 19.12. klo 20.00"). Ilman tiedettyä
 *  kellonaikaa yhden päivän näkymässä tyhjä, usean päivän näkymässä pelkkä
 *  päivä: arvioitua tai puuttuvaa kellonaikaa ei näytetä tietona. */
export function kortinAika(e: Pick<Event, 'startTime' | 'startTimeApprox'>, lang: 'fi' | 'en', etuliite: string, naytaPaiva: boolean): string {
  const aikaTiedossa = !e.startTimeApprox && !tuntematonAika(e.startTime)
  if (naytaPaiva) {
    const paivaJaAika = formatEventDateNumeric(e.startTime, lang)
    return aikaTiedossa ? paivaJaAika : paivaJaAika.replace(/,?\s+(?:klo|at)\s.*$/, '')
  }
  return aikaTiedossa ? `${etuliite ? `${etuliite} ` : ''}${formatTime(e.startTime, lang)}` : ''
}
