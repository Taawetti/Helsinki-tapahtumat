// Kide.app-tapahtuman kategoriat.
//
// MIKSI. Lähde leimasi JOKAISEN tapahtuman luokkiin ['Yöelämä', 'Klubi'], koska
// Kide on opiskelijabileiden lippukauppa. Sieltä myydään kuitenkin myös retkiä,
// työpajoja, sitsejä ja vuosikokouksia, ja kaikki ne näkyivät Yöelämä-
// kategoriassa: "Helsinki Christmas Market Visit", "Pottery Workshop",
// "Lapland Arctic Adventure", "CANCELLED: A group trip with the tutors"
// (omistaja 3.12.2026: Googlesta haulla "yöelämä helsinki tänään" tullut näki
// aivan vääriä tapahtumia). Mitattu samana päivänä: viikon 72 yöelämäksi
// luokitellusta tapahtumasta yli puolet oli tätä.
//
// SÄÄNTÖ: bileiksi tunnistetaan kahdesta merkistä, joista kumpikin riittää.
//  1. Otsikko sanoo sen: party, bileet, disko, rave, club, DJ, appro, jatkot…
//  2. Alkaa myöhään (klo 21.00 tai myöhemmin, tai aamuyöllä): Kiden kautta
//     myytävä kello 22 alkava tapahtuma on käytännössä aina klubi-ilta
//     ("ALL OF PITBULL / 5.12. MALJA HELSINKI", "Bobby's Unofficial Reception").
// Muut jäävät ilman yöelämäluokkaa. Ne näkyvät yhä sovelluksessa, mutta eivät
// Yöelämässä eivätkä klubinostoissa (lib/event-classify PROGRAM_CAT).

import { helsinkiMinutesOfDay } from './helsinki-time'

const STUDENT_KEYWORDS = ['yliopisto', 'opiskelij', 'ainejärjestö', 'kilta', 'teekkar', 'hyyryläinen', 'hyy ', 'tky', 'aky', 'oty', 'osy', 'fuksi', 'appro', 'sitsit', 'sitsi']

function onOpiskelija(text: string): boolean {
  const lower = text.toLowerCase()
  return STUDENT_KEYWORDS.some((kw) => lower.includes(kw))
}

/** Otsikon bilesana. Sananalku-/sanarajat estävät osumat yhdyssanan keskelle
 *  (discord, travel). "night" yksin EI riitä ("Bingo Night", "Movie Night"). */
export const KIDE_BILEOTSIKKO =
  /party|bileet|bilei|disko|disco(?!rd|very)|(?<![a-zåäö])rave(?![a-zåäö])|(?<![a-zåäö])club(?:bing)?(?![a-zåäö])|klubi|nightclub|yökerho|(?<![a-zåäö])djs?(?![a-zåäö])|(?<![a-zåäö])appro(?![a-zåäö])|jatkot|after\s?party|fiesta|carnaval|karnevaal/i

const MYOHAAN_ALKAEN_MIN = 21 * 60
const AAMUYO_ASTI_MIN = 5 * 60

/** Onko Kide-tapahtuma bileet: otsikon bilesana tai myöhäinen alku. */
export function kideOnBileet(title: string, startTime: string): boolean {
  if (KIDE_BILEOTSIKKO.test(title)) return true
  try {
    const min = helsinkiMinutesOfDay(startTime)
    // Tasan 00.00 on useimmiten "kellonaikaa ei ilmoitettu", ei keskiyön alku.
    return min >= MYOHAAN_ALKAEN_MIN || (min > 0 && min < AAMUYO_ASTI_MIN)
  } catch {
    return false
  }
}

export function kideKategoriat(title: string, venue: string, startTime: string): string[] {
  const cats: string[] = kideOnBileet(title, startTime) ? ['Yöelämä', 'Klubi'] : []
  if (onOpiskelija(title) || onOpiskelija(venue)) cats.push('Opiskelijat')
  return cats
}
