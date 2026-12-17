// Tapahtuman jako syötteen kortista (jakonuoli sydämen vieressä, omistaja
// 16.12.2026: "samalla tavalla kun instagramissa"). Sama viesti ja sama linkki
// kuin infokortin Jaa-napissa (components/EventDetailPanel): puhelimen oma
// jakovalikko, ja jos selain ei tue sitä, linkki kopioidaan leikepöydälle.

import type { Event } from './types'
import type { TranslationKey } from './i18n'
import { shareUrlFor } from './event-links'
import { formatDate, formatTime, tuntematonAika } from './utils'
import { helsinkiDateOf } from './helsinki-time'
import { naytaToast } from './toast'
import { track } from './track'

type Kaannos = (avain: TranslationKey) => string

/** Jaettava teksti: otsikko, päivä (ja kellonaika, kun se tiedetään), paikka. */
export function jakoteksti(e: Event, lang: 'fi' | 'en', t: Kaannos): string {
  const aikaTiedossa = !e.startTimeApprox && !tuntematonAika(e.startTime)
  const paiva = formatDate(e.startTime, lang) + (aikaTiedossa ? ` ${t('share.at_time')} ${formatTime(e.startTime, lang)}` : '')
  const paikka = e.location?.name ? ` @ ${e.location.name}` : ''
  const ilmainen = e.isFree ? ` 🎁 ${t('common.free_ticket')}` : ''
  return `${e.title}\n${paiva}${paikka}${ilmainen}\n\n${t('share.found_in')}`
}

export async function jaaTapahtuma(e: Event, lang: 'fi' | 'en', t: Kaannos, pinta: string): Promise<void> {
  const url = shareUrlFor(e, 'https://mitatanaan.fi', lang)
  // Jaon tilannekuva palvelimelle, jotta linkki toimii myös tapahtumille,
  // joilla ei ole omaa sivua (app/api/jaa-tapahtuma). Ei saa estää jakoa.
  try {
    fetch('/api/jaa-tapahtuma', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: e.id, d: helsinkiDateOf(e.startTime) }),
    }).catch(() => {})
  } catch { /* jako jatkuu */ }
  track('share', { surface: pinta, eventId: e.id, label: e.title })
  const teksti = jakoteksti(e, lang, t)
  if (typeof navigator !== 'undefined' && navigator.share) {
    try { await navigator.share({ title: e.title, text: teksti, url }) } catch { /* käyttäjä sulki valikon */ }
    return
  }
  try {
    await navigator.clipboard.writeText(`${teksti}\n${url}`)
    naytaToast({ teksti: `✓ ${t('install.link_copied')}` })
  } catch { /* ei leikepöytää */ }
}
