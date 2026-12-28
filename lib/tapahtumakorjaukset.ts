// Käsin tehdyt korjaukset yksittäisiin tapahtumiin: kuva, lippulinkki tai
// infolinkki, jota lähde ei anna. Tiedosto data/tapahtumakorjaukset.json,
// sovelletaan /api/events-koosteen lopussa kaikkien lähteiden tapahtumiin.
//
// MIKSI (omistaja 25.10.2026). "Jannan joulu" (Kallion kirkko 9.12.2026) tulee
// stadissa-lähteestä ilman kuvaa ja ilman lippulinkkiä, vaikka liput myydään
// lippu.fi:ssä ja juliste on olemassa. Lähteeseen ei voi kirjoittaa, ja
// lähdevarasto tallentaa lähteen rivit sellaisinaan — ainoa paikka jossa
// korjaus kattaa listan, kartan, heron ja jaetun /e/-sivun (joka lukee
// koosteen) on kooste itse.
//
// OSUMA, EI TUNNISTE. Sama tapahtuma voi tulla eri lähteestä eri tunnisteella
// (dedup valitsee voittajan lähdejärjestyksen mukaan), ja stadissa-tunniste
// vaihtuu jos ilmoitus tehdään uudelleen. Otsikko + Helsinki-päivä + paikka on
// se, minkä ihminen tunnistaa ja mikä pysyy. Vertailu on kirjainkoosta,
// ääkkösistä ja välimerkeistä riippumaton osajonohaku.
//
// KORJAUS EI POISTA MITÄÄN: vain annetut kentät asetetaan. Menneen päivän
// korjaus ei osu mihinkään, joten vanhat rivit ovat vaarattomia — ne voi
// siivota, kun tapahtuma on ohi.
//
// POIKKEUS: piilota (omistaja 14.11.2026). Sama tapahtuma voi tulla kahdesta
// lähteestä niin eri nimillä, ettei dedup tunnista sitä: stadissan "Aleksin
// joulukadun avajaiset" on kaupungin kalenterin "Helsingin Suuri Joulunavaus
// 2026". piilota: true poistaa osuvan rivin koosteesta (poistaPiilotetut);
// muistiinpanoon kirjataan, mikä tapahtuma jää näkyviin. Piilotusrivillä on
// aina paikka, jottei sama otsikko muualla katoa.
//
// illanNosto (omistaja 18.11.2026): illanNosto: true nostaa osuvan tapahtuman
// etusivun "✦ Illan nostot" -kortille (ja iltapushiin) ennen sääntöjen
// valitsemia. Sääntö ei tunnista kaikkea: Musiikkitalo on pienemmällä
// portaalla, koska suurin osa sen konserteista on orkesterikonsertteja, mutta
// kevyen musiikin vierailijan konsertit (Yona, Lyyti) kuuluvat nostoihin.
// eiIllanNostoihin: true on vastakohta: osuva tapahtuma ei nouse nostoihin,
// mutta näkyy listoissa normaalisti (19.11.2026 Hellsingin Pre-Club, kun
// festivaali on nostoissa pe ja la).

import { helsinkiDateOf, helsinkiISO } from './helsinki-time'

export interface Tapahtumakorjaus {
  /** Lyhyt tunniste lokiin ja diffiin, esim. "jannan-joulu-kallion-kirkko-2026-12-09". */
  id: string
  osuma: {
    /** Osajono otsikosta, vähintään yksi sana. */
    otsikko: string
    /** Helsinki-päivä YYYY-MM-DD. */
    paiva: string
    /** Osajono paikan nimestä. Ilman tätä päivän kaikki saman otsikon tapahtumat osuvat. */
    paikka?: string
    /** true = otsikon pitää olla kokonaan tämä (vertailumuodossa), ei vain
     *  sisältää sitä. Tarvitaan, kun kaksoiskappaleen otsikko on oikean
     *  tapahtuman otsikon alkuosa: stadissan "Stepa" vs. On the Rocksin
     *  "Stepa & Heimo ilman menneisyyttä, AB" (23.11.2026). */
    tarkka?: boolean
  }
  aseta: {
    image?: string
    ticketUrl?: string
    infoUrl?: string
    /** Infopaneelin kuvaus (kappaleet tyhjällä rivillä; näytetään whitespace-pre-line). */
    description?: string
    /** Englanninkielisen näkymän kuvaus sellaisenaan (ilmoittajan oma teksti) —
     *  konekäännöstä ei käytetä, kun tämä on annettu. Suomenkielinen näkymä
     *  näyttää edelleen descriptionin. */
    descriptionEn?: string
    /** Yhden rivin kuvaus: kortin alarivi ja jaetun sivun meta description. */
    shortDescription?: string
    /** Otsikko lähteen tilalle, kun lähde kirjoittaa sen vajaana ("Jannan Joulu"
     *  vs. julisteen "Jannan joulu – Ystävien kanssa"). Osuma tehdään
     *  LÄHTEEN otsikolla, joten korjauksen osuma-otsikko ei muutu. */
    title?: string
    /** Lipun hinta tekstinä, esim. "39,90 €" → napissa "Liput alk. 39,90 €". */
    price?: string
    /** Alkamisaika "HH:MM" samana Helsinki-päivänä, kun lähde antaa ovien
     *  aukeamisen eikä esityksen alkua (Tavastia 19.11.2026: ovet 19.00,
     *  Kauko Röyhkä lavalla 20.00). Päivä ei muutu, joten osuma pysyy. */
    kello?: string
    /** Päättymisaika "HH:MM". Jos se ei ole alkamisajan jälkeen samana päivänä,
     *  se on seuraavan päivän puolella (klo 18–04). Tarvitaan, kun lähde on
     *  kirjannut paikallisen ajan UTC:nä: We Love Helsingin uudenvuodentanssit
     *  31.12.2026 näkyivät 20.00–06.00, oikea 18.00–04.00. */
    loppu?: string
    /** Paikka lähteen tilalle, kun lähde antaa väärän (stadissan vanha ilmoitus
     *  "Lasten uudenvuodenjuhla – Hevisaurus" Senaatintorilla, vaikka juhla on
     *  Kansalaistorilla, 28.12.2026). Annetut kentät korvaavat, muut (city)
     *  säilyvät. Osuma tehdään LÄHTEEN paikalla. */
    paikka?: { name: string; streetAddress?: string; lat?: number; lon?: number }
  }
  /** Osuva tapahtuma pois koosteesta kokonaan (kaksoiskappale, jota dedup ei
   *  tunnista). aseta jätetään tyhjäksi. */
  piilota?: boolean
  /** Osuva tapahtuma illan nostoihin käsin (lib/picks valitseHero). */
  illanNosto?: boolean
  /** Osuva tapahtuma POIS illan nostoista (näkyy muualla normaalisti). */
  eiIllanNostoihin?: boolean
  muistiinpano?: string
}

export interface TapahtumakorjausTiedosto {
  korjaukset: Tapahtumakorjaus[]
}

/** Vähimmäismuoto, jonka korjaus tarvitsee — Event täyttää sen. */
export interface Korjattava {
  title: string
  startTime: string
  endTime?: string | null
  location?: { name?: string | null } | null
  image?: string | null
  ticketUrl?: string | null
  infoUrl?: string | null
  description?: string
  descriptionEn?: string
  shortDescription?: string
  price?: string | null
  illanNosto?: boolean
  eiIllanNostoihin?: boolean
  startTimeApprox?: boolean
}

/** "HH:MM" → uusi startTime samana Helsinki-päivänä, tai null jos muoto tai
 *  aikaleima on kelvoton (silloin aika jätetään ennalleen). */
export function korjattuAlku(startTime: string, kello: string): string | null {
  const m = kello.trim().match(/^(\d{1,2})[:.](\d{2})$/)
  if (!m) return null
  const h = Number(m[1]), min = Number(m[2])
  if (h > 23 || min > 59) return null
  let paiva: string
  try { paiva = helsinkiDateOf(startTime) } catch { return null }
  return helsinkiISO(Number(paiva.slice(0, 4)), Number(paiva.slice(5, 7)), Number(paiva.slice(8, 10)), h, min)
}

/** "HH:MM" → endTime: sama Helsinki-päivä kuin alku, tai seuraava päivä jos
 *  kellonaika ei ole alun jälkeen (klo 18–04). null = kelvoton, ei muutosta. */
export function korjattuLoppu(alku: string, kello: string): string | null {
  const sama = korjattuAlku(alku, kello)
  if (!sama) return null
  if (Date.parse(sama) > Date.parse(alku)) return sama
  return korjattuAlku(new Date(Date.parse(alku) + 24 * 3_600_000).toISOString(), kello)
}

/** Vertailumuoto: pienet kirjaimet, ääkköset pelkiksi kirjaimiksi, välimerkit välilyönneiksi. */
export const korjausAvain = (s: string | null | undefined): string =>
  (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

export function osuukoKorjaus(e: Pick<Korjattava, 'title' | 'startTime' | 'location'>, k: Tapahtumakorjaus): boolean {
  const otsikko = korjausAvain(k.osuma.otsikko)
  if (!otsikko) return false
  const avain = korjausAvain(e.title)
  if (k.osuma.tarkka ? avain !== otsikko : !avain.includes(otsikko)) return false
  let paiva: string
  try { paiva = helsinkiDateOf(e.startTime) } catch { return false }
  if (paiva !== k.osuma.paiva) return false
  if (k.osuma.paikka) {
    const paikka = korjausAvain(k.osuma.paikka)
    if (!paikka || !korjausAvain(e.location?.name).includes(paikka)) return false
  }
  return true
}

export function sovellaTapahtumakorjaukset<T extends Korjattava>(events: T[], korjaukset: readonly Tapahtumakorjaus[]): T[] {
  if (korjaukset.length === 0) return events
  return events.map((e) => {
    let tulos = e
    for (const k of korjaukset) {
      if (!osuukoKorjaus(e, k)) continue
      const alku = k.aseta.kello ? korjattuAlku(tulos.startTime, k.aseta.kello) : null
      const loppu = k.aseta.loppu ? korjattuLoppu(alku ?? tulos.startTime, k.aseta.loppu) : null
      tulos = {
        ...tulos,
        ...(k.aseta.image ? { image: k.aseta.image } : {}),
        ...(k.aseta.ticketUrl ? { ticketUrl: k.aseta.ticketUrl } : {}),
        ...(k.aseta.infoUrl ? { infoUrl: k.aseta.infoUrl } : {}),
        ...(k.aseta.description ? { description: k.aseta.description } : {}),
        ...(k.aseta.descriptionEn ? { descriptionEn: k.aseta.descriptionEn } : {}),
        ...(k.aseta.shortDescription ? { shortDescription: k.aseta.shortDescription } : {}),
        ...(k.aseta.title ? { title: k.aseta.title } : {}),
        ...(k.aseta.price ? { price: k.aseta.price } : {}),
        ...(alku ? { startTime: alku, startTimeApprox: false } : {}),
        ...(loppu ? { endTime: loppu } : {}),
        ...(k.aseta.paikka?.name ? { location: { ...(tulos.location ?? {}), ...k.aseta.paikka } } : {}),
        ...(k.illanNosto ? { illanNosto: true } : {}),
        ...(k.eiIllanNostoihin ? { eiIllanNostoihin: true } : {}),
      }
    }
    return tulos
  })
}

/** Koosteesta pois tapahtumat, joihin osuu piilota-korjaus (kaksoiskappaleet). */
export function poistaPiilotetut<T extends Pick<Korjattava, 'title' | 'startTime' | 'location'>>(events: T[], korjaukset: readonly Tapahtumakorjaus[]): T[] {
  const piilotettavat = korjaukset.filter((k) => k.piilota === true)
  if (piilotettavat.length === 0) return events
  return events.filter((e) => !piilotettavat.some((k) => osuukoKorjaus(e, k)))
}
