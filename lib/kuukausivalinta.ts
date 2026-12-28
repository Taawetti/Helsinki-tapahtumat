// Kokonaisen kuukauden valinta päivävalikosta (puhelimen syöte-etusivu).
//
// Omistaja 28.12.2026: "en saa valittua sovelluksesta nyt esim tammikuuta
// kokonaan ja sen tapahtumia, vain yksi päivä kerrallaan. tämä pitää muuttaa".
// Valikossa oli pikavalinnat viikkoon asti ja kalenteri, josta sai yhden
// päivän. Kuukausi on aikaväli ('range'): alku on kuukauden ensimmäinen päivä
// tai tämä päivä, jos kuukausi on jo käynnissä, ja loppu kuukauden viimeinen.
//
// Puhtaita funktioita: päivät ovat VVVV-KK-PP-merkkijonoja Helsingin ajassa,
// kutsuja antaa tämän päivän (lib/helsinki-time helsinkiToday).

import { helsinkiDateOf, helsinkiISO } from './helsinki-time'

/** Kuukausien nimet kiinteinä tauluina (ei Intl: Safarin ja Noden muotoilut
 *  eroavat, ks. lib/helsinki-time). */
export const KUUKAUDET = {
  fi: ['Tammikuu', 'Helmikuu', 'Maaliskuu', 'Huhtikuu', 'Toukokuu', 'Kesäkuu', 'Heinäkuu', 'Elokuu', 'Syyskuu', 'Lokakuu', 'Marraskuu', 'Joulukuu'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
} as const

const pp = (n: number) => String(n).padStart(2, '0')

/** Edellisenä iltana alkanut tapahtuma, joka loppuu aikavälin ensimmäisen
 *  päivän aamuyönä (ennen klo 6). Palvelin palauttaa aikaväliin kaiken, mikä
 *  osuu siihen edes hetken, joten tammikuun listaan tulivat uudenvuodenaaton
 *  bileet "to 31.12. klo 23.00" (mitattu 28.12.2026: 8 tapahtumaa). Tulevan
 *  kuukauden listassa ne ovat väärässä paikassa. Pitkä tapahtuma, joka jatkuu
 *  kuukauden puolella aamun yli, jää listaan. */
export function valuuEdelliseltaIllalta(startTime: string, endTime: string | null | undefined, alku: string): boolean {
  if (!startTime || !endTime || helsinkiDateOf(startTime) >= alku) return false
  const [y, m, d] = alku.split('-').map(Number)
  return Date.parse(endTime) <= Date.parse(helsinkiISO(y, m, d, 6, 0))
}

/** Kuukauden viimeinen päivä; m on 0–11. Lasketaan UTC:ssä, koska kyse on
 *  pelkästä kalenterista eikä kellonajasta. */
export function kuukaudenPituus(y: number, m: number): number {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
}

/** Kuukauden aikaväli tästä päivästä katsottuna. null = kuukausi on jo mennyt. */
export function kuukausiVali(y: number, m: number, tanaan: string): { alku: string; loppu: string } | null {
  const eka = `${y}-${pp(m + 1)}-01`
  const loppu = `${y}-${pp(m + 1)}-${pp(kuukaudenPituus(y, m))}`
  if (loppu < tanaan) return null
  return { alku: eka < tanaan ? tanaan : eka, loppu }
}

/** Onko valittu aikaväli kokonainen kuukausi (tai käynnissä olevan kuukauden
 *  loppuosa)? Palauttaa vuoden ja kuukauden (0–11), muuten null. Näin
 *  päivänappi voi näyttää "Tammikuu" eikä "1.1.–31.1.". */
export function valittuKuukausi(alku: string, loppu: string, tanaan: string): { y: number; m: number } | null {
  if (!alku || !loppu || alku === loppu) return null
  const [y, kk] = loppu.split('-').map(Number)
  if (!y || !kk) return null
  const vali = kuukausiVali(y, kk - 1, tanaan)
  return vali && vali.alku === alku && vali.loppu === loppu ? { y, m: kk - 1 } : null
}

/** Tämä kuukausi ja seuraava: päivävalikon pikavalinnat. */
export function pikaKuukaudet(tanaan: string): { y: number; m: number }[] {
  const [y, kk] = tanaan.split('-').map(Number)
  const m = kk - 1
  const seuraava = m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }
  // Kuukauden viimeisenä päivänä "tämä kuukausi" olisi sama kuin Tänään.
  return kuukaudenPituus(y, m) === Number(tanaan.split('-')[2]) ? [seuraava] : [{ y, m }, seuraava]
}
