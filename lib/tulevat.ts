// Onko tapahtuma tulossa tai käynnissä hetkellä `nyt`. Yksi sääntö sekä
// selaimen listoille (components/HomeClient upcomingEvents) että palvelimen
// siemenelle (lib/ensiruudun-siemen) — jos ne eroaisivat, siemenen nostot
// vaihtuisivat heti kun selain laskee ne itse.
//
// Päättynyt tapahtuma ei kuulu millekään listalle. Ilman loppuaikaa tapahtuma
// lasketaan käynnissä olevaksi 3 h alusta (sama sääntö kuin "Nyt menossa").

import type { Event } from './types'
import { tuntematonAika } from './utils'
import { helsinkiDateOf, helsinkiToday } from './helsinki-time'

export function onTulossa(e: Pick<Event, 'startTime' | 'endTime'>, nyt: number): boolean {
  const startTs = new Date(e.startTime).getTime()
  if (startTs > nyt) return true
  if (e.endTime) return new Date(e.endTime).getTime() >= nyt
  // Ajaton tapahtuma (00.00-sentinel, esim. lippu.fi:n päivätarkkuus) on
  // "koko päivän" — 3 h sääntö olisi piilottanut sen jo aamuyöllä.
  if (tuntematonAika(e.startTime)) return helsinkiDateOf(e.startTime) >= helsinkiToday()
  return nyt - startTs < 3 * 60 * 60 * 1000
}
