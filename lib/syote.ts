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
import { valitseHero, onVisa, onPeruttu } from './picks'
import { getEventVibes, ohjelmatyyppi } from './event-classify'
import { helsinkiMinutesOfDay } from './helsinki-time'
import { tuntematonAika } from './utils'

/** Kortin kuva-alue: 'iso' täyttää leveyden, 'pieni' näytetään omassa
 *  koossaan matalammalla alueella, 'ei' saa lajin värin ja merkin. */
export type SyoteKuva = 'iso' | 'pieni' | 'ei'

export interface SyoteTapahtuma { tyyppi: 'tapahtuma'; e: Event; kuva: SyoteKuva }
export type KoosteId = 'visat' | 'ilmaiset' | 'nayttelyt'
export interface SyoteKooste { tyyppi: 'kooste'; id: KoosteId; emoji: string; tapahtumat: Event[] }
export type SyoteKohde = SyoteTapahtuma | SyoteKooste

// Lähteiden pikkukuvat, jotka tunnistaa osoitteesta. Lippu.fi antaa
// tapahtumalistaan 222×222 px:n kuvan; koko leveydelle venytettynä se on
// sumea (omistaja hylkäsi 15.12.2026 pehmeän kuvan saman tien). Muiden
// lähteiden koko selviää vasta ladatessa: kortti korjaa itsensä pieneksi, jos
// kuva osoittautuu kapeaksi (components/SyoteKortti onLoad).
// ('/thumb/' EI ole merkki pienestä: Wikimedian iso areenakuva on polussa
// …/thumb/…/3840px-….)
const PIKKUKUVA = /222x222|[-_]1[05]0x1[05]0|[-_]300x300|[?&]w(?:idth)?=(?:1\d\d|2\d\d)\b/i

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
/** Näin monen vahvimman joukosta haetaan isokuvainen ensimmäiseksi kortiksi. */
export const KARKI = 6
/** Kooste tehdään vasta, kun samaa on näin monta. */
export const KOOSTE_VAHINTAAN = 4
// Koosteiden paikat syötteessä (monennenko kortin jälkeen). Ensimmäinen vasta
// viiden kortin jälkeen, jotta kärki on aina yksittäisiä tapahtumia.
const KOOSTEEN_PAIKKA: Record<KoosteId, number> = { visat: 6, ilmaiset: 16, nayttelyt: 28 }

const ILTA_ALKAA_MIN = 15 * 60
const onNayttely = (e: Event) => { const v = getEventVibes(e); return v.includes('museo') || v.includes('taide') }

/** @param o.koosteet  false = pelkät kortit. Osittaisella datalla (SSR-siemen,
 *    pikatulos) koosteiden lukumäärät olisivat vääriä ja kortit siirtyisivät,
 *    kun koko data saapuu; kortit itse pysyvät samoina, koska palvelin panee
 *    ne siemeneen (lib/ensiruudun-siemen). */
export function rakennaSyote(events: readonly Event[], o: { koosteet?: boolean } = {}): SyoteKohde[] {
  const kelpaa = events.filter((e) => !onPeruttu(e))
  // Tietovisat eivät kilpaile yksittäisistä paikoista: ne ovat koosteessa.
  const visat = kelpaa.filter(onVisa)
  const visaIdt = new Set(visat.map((e) => e.id))

  const nostot = vuorotteleLajit(valitseHero(kelpaa.filter((e) => !visaIdt.has(e.id)), SYOTE_ENINTAAN, false))
  // ENSIMMÄINEN KORTTI ISOLLA KUVALLA. La 19.12.2026 vahvin nosto oli kuvaton
  // (Antti Autio, Kulttuuritalo), jolloin sovelluksen ensimmäinen ruutu olisi
  // ollut pelkkä väripohja. Kärkikuusikon ensimmäinen isokuvainen nousee
  // alkuun; muiden keskinäinen järjestys säilyy.
  const karki = nostot.slice(0, KARKI).findIndex((e) => syoteKuva(e) === 'iso')
  if (karki > 0) nostot.unshift(nostot.splice(karki, 1)[0])
  const mukana = new Set(nostot.map((e) => e.id))
  const kohteet: SyoteKohde[] = nostot.map((e) => ({ tyyppi: 'tapahtuma', e, kuva: syoteKuva(e) }))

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
