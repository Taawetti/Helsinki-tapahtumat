// Tavastian ja Semifinalin (tavastiaklubi.fi) listasivun AIKATAULUT: PUHDAS,
// fixture-testattava (scripts/test-categories.ts).
//
// Sivulla sama keikka on kahdessa muodossa (todettu 16.12.2026):
//   1) päivälista  <a href=".../events/2026-12-19/arttu-wiskari/120783/" class="item">
//      josta app/api/venues lukee otsikon, hinnan ja kuvan. Siinä EI ole kellonaikoja.
//   2) korttilista <a href="(sama osoite)" class="tiketti-list-item …">, jossa on
//        <div class="timetable">
//          <div> <div class="time">20.00</div> <div class="name">Ovet</div> </div>
//          <div class="secondary"> <div>21.30</div> <div>Arttu Wiskari</div> </div>
//        </div>
// Ovien aika on lähes jokaisella keikalla, esiintymisaika yleensä vasta
// lähipäivien keikoilla ("Showtime" tai esiintyjän nimi). Aiemmin jokainen
// keikka sai kiinteän klo 19: yöklubi, jonka ovet aukeavat 23.30, näkyi
// alkavan 19.00, ja keikka näytti alkavan ovien aukeamisesta.

import { decodeEntities } from './postbar-parse'

export interface TavastiaAikataulu {
  /** Ovien aukeaminen "HH:MM", jos sivu kertoo sen. */
  ovet: string | null
  /** Lavalle nousut sivun järjestyksessä. */
  esitykset: { klo: string; nimi: string }[]
}

const KORTTI = /<a href="https:\/\/tavastiaklubi\.fi\/events\/\d{4}-\d{2}-\d{2}\/[^/"]+\/(\d+)\/?"[^>]*class="[^"]*tiketti-list-item[^"]*"[\s\S]*?<\/a>/g
const RIVI = /<div[^>]*>\s*(\d{1,2})[.:](\d{2})\s*<\/div>\s*<div[^>]*>\s*([^<]*?)\s*<\/div>/g

function kello(h: string, m: string): string | null {
  const hh = Number(h)
  const mm = Number(m)
  if (!(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59)) return null
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

/** Tapahtuman id (osoitteen viimeinen numero) → aikataulu. Keikat, joilla ei
 *  ole aikataulua, puuttuvat kartasta. */
export function parseTavastiaAikataulut(html: string): Map<string, TavastiaAikataulu> {
  const out = new Map<string, TavastiaAikataulu>()
  for (const m of html.matchAll(KORTTI)) {
    const [lohko, id] = m
    if (out.has(id)) continue
    const i = lohko.indexOf('class="timetable"')
    if (i < 0) continue
    const a: TavastiaAikataulu = { ovet: null, esitykset: [] }
    for (const r of lohko.slice(i).matchAll(RIVI)) {
      const klo = kello(r[1], r[2])
      if (!klo) continue
      const nimi = decodeEntities(r[3]).replace(/\s+/g, ' ').trim()
      if (/^(?:ovet|doors)$/i.test(nimi)) { if (!a.ovet) a.ovet = klo }
      else a.esitykset.push({ klo, nimi })
    }
    if (a.ovet || a.esitykset.length) out.set(id, a)
  }
  return out
}

export interface TavastiaAlku {
  /** Alkamisaika "HH:MM". */
  klo: string
  /** true = aika on ovien aukeaminen tai oletus, ei esityksen alku: toisen
   *  lähteen oikea aika saa voittaa (lib/types startTimeApprox). */
  arvio: boolean
  /** Infokortin teksti, jossa ajat on nimetty ("Ovet klo 19.00. …"). */
  kuvaus: string
}

/** Ovien oletusaika, kun sivu ei kerro mitään (uudet, kaukana olevat keikat). */
export const TAVASTIA_OLETUS = '19:00'

const piste = (klo: string) => klo.replace(':', '.')

/** Mitä kellonaikaa keikalle näytetään.
 *  - Esiintymisaika tiedossa → illan ENSIMMÄINEN lavalle nousu. Se on hetki,
 *    jolloin ohjelma alkaa: pääesiintyjän aikaan tuleva olisi jo missannut
 *    lämppärin, ovien aikaan tuleva odottaisi tunnin tyhjää lavaa.
 *  - Vain ovet tiedossa → ovien aika, merkittynä arvioksi.
 *  - Ei mitään → klo 19 arviona, kuten ennen. */
export function tavastianAlku(a: TavastiaAikataulu | undefined): TavastiaAlku {
  if (!a) return { klo: TAVASTIA_OLETUS, arvio: true, kuvaus: '' }
  const ovet = a.ovet ? `Ovet klo ${piste(a.ovet)}.` : ''
  if (a.esitykset.length === 0) return { klo: a.ovet ?? TAVASTIA_OLETUS, arvio: true, kuvaus: ovet }
  const jarj = [...a.esitykset].sort((x, y) => x.klo.localeCompare(y.klo))
  // Yön yli menevä ilta (ovet 23.30, esiintyjä 00.30): aamuyön aika kuuluu
  // illan loppuun, ei alkuun, joten alku on silloin ovien jälkeinen aika.
  const illan = a.ovet ? jarj.filter((e) => e.klo >= a.ovet!) : jarj
  const eka = (illan.length ? illan : jarj)[0]
  const lavalla = a.esitykset.length === 1
    ? `Esitys alkaa klo ${piste(eka.klo)}.`
    : `Lavalla: ${a.esitykset.map((e) => `${piste(e.klo)} ${e.nimi}`).join(', ')}.`
  // Aamuyön puolelle menevä alku (esim. 00.30) ilman ovien aikaa: päivä olisi
  // epäselvä, joten pidetään oletus ja kerrotaan aika vain tekstissä.
  if (!a.ovet && eka.klo < '05:00') return { klo: TAVASTIA_OLETUS, arvio: true, kuvaus: lavalla }
  if (a.ovet && eka.klo < a.ovet) return { klo: a.ovet, arvio: true, kuvaus: `${ovet} ${lavalla}` }
  return { klo: eka.klo, arvio: false, kuvaus: [ovet, lavalla].filter(Boolean).join(' ') }
}
