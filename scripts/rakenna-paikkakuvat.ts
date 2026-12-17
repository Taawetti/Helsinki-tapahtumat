// Kokoaa data/paikkakuvat.json: paikan kuva tapahtumille, joilla ei ole omaa
// kuvaa. Säännöt ja perustelut: lib/paikkakuvat.ts.
//
// Käyttö:  npx tsx scripts/rakenna-paikkakuvat.ts [palvelimen osoite]
//          (oletus https://mitatanaan.fi; paikallisesti http://localhost:3111)
//
// Mitä tekee:
//  1. Hakee seuraavan 30 päivän tapahtumat ja ravintola- ja baaritiedot.
//  2. Jokaiselle kuvattomalle tapahtumapaikalle etsii saman paikan tiedoista
//     (valitsePaikka) ja käyttää sen kuvaa.
//     Jos tiedoissa ei ole kuvaa, katsoo vielä suoraan omasta kuvavarastosta
//     (sha1(paikan avain).webp): juuri haettu Google-kuva on varastossa heti,
//     mutta ravintolatietojen päivittäinen tilannekuva näyttää sen vasta
//     seuraavana päivänä.
//  3. Lisää käsin hyväksytyt kuvat (PAIKKOJEN_KUVAT); ne voittavat.
//  4. Kirjoittaa tuloksen ja tulostaa, kuinka moni kuvaton sai kuvan, mitkä
//     paikat jäivät ilman ja mitkä kuvat EIVÄT ole omasta kuvavarastosta:
//     katso ne silmällä ja lisää kelvottomat listaan EI_PAIKAN_KUVAA.
//
// Aja uudelleen, kun kuvattomien kärkeen tulee uusia paikkoja. Tulos on
// tavallinen tiedosto versionhallinnassa: muutoksen näkee diffistä.

import { writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { Event, Restaurant } from '../lib/types'
import { paikkaAvain, valitsePaikka, onOmaKuva, PAIKKOJEN_KUVAT, EI_PAIKAN_KUVAA } from '../lib/paikkakuvat'

const PALVELIN = (process.argv[2] ?? 'https://mitatanaan.fi').replace(/\/$/, '')
const paiva = (d: Date) => d.toISOString().slice(0, 10)

async function haeJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(180_000) })
  if (!r.ok) throw new Error(`${url} → ${r.status}`)
  return r.json() as Promise<T>
}

async function main() {
  const alku = new Date(), loppu = new Date(Date.now() + 29 * 864e5)
  const tapahtumat: Event[] = []
  for (let sivu = 1; sivu <= 4; sivu++) {
    const d = await haeJson<{ events?: Event[]; hasMore?: boolean }>(`${PALVELIN}/api/events?start=${paiva(alku)}&end=${paiva(loppu)}&page=${sivu}&municipality=helsinki`)
    tapahtumat.push(...(d.events ?? []))
    if (!d.hasMore) break
  }
  const { restaurants = [] } = await haeJson<{ restaurants?: Restaurant[] }>(`${PALVELIN}/api/restaurants`)

  // Kuvattomat paikat: nimi → montako tapahtumaa, ja paikan koordinaatit.
  const paikat = new Map<string, { nimi: string; n: number; lat?: number; lon?: number }>()
  let kuvattomia = 0
  for (const e of tapahtumat) {
    if (e.image) continue
    kuvattomia++
    const nimi = e.location?.name?.trim()
    if (!nimi) continue
    const avain = paikkaAvain(nimi)
    if (!avain) continue
    const p = paikat.get(avain) ?? { nimi, n: 0 }
    p.n++
    if (p.lat == null && e.location?.lat != null && e.location?.lon != null) { p.lat = e.location.lat; p.lon = e.location.lon }
    paikat.set(avain, p)
  }

  // Oman kuvavaraston osoitepohja luetaan mistä tahansa varastokuvasta.
  const esimerkki = restaurants.find((r) => r.image && onOmaKuva(r.image))?.image ?? ''
  const varasto = esimerkki ? esimerkki.slice(0, esimerkki.indexOf('/venue-images/') + '/venue-images/'.length) : ''
  const varastossa = async (nimi: string): Promise<string | null> => {
    if (!varasto) return null
    const url = `${varasto}${createHash('sha1').update(nimi.toLowerCase().trim()).digest('hex')}.webp`
    try { const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) }); return r.ok ? url : null } catch { return null }
  }
  const hylatyt = new Set(EI_PAIKAN_KUVAA.map(paikkaAvain))
  const kuvat: Record<string, string> = {}
  const lahde: Record<string, string> = {}
  // Käsin hyväksytyt kuvat ensin: ne voittavat automaattiset.
  for (const [nimi, kuva] of Object.entries(PAIKKOJEN_KUVAT)) { kuvat[paikkaAvain(nimi)] = kuva; lahde[paikkaAvain(nimi)] = 'käsin hyväksytty' }
  const ilman: { nimi: string; n: number }[] = []
  const jono = [...paikat.entries()].sort((a, b) => b[1].n - a[1].n)
  for (const [avain, p] of jono) {
    if (kuvat[avain]) continue
    const osuma = valitsePaikka(p, restaurants)
    if (osuma?.image && /^https:\/\//.test(osuma.image) && !hylatyt.has(paikkaAvain(osuma.name)) && !hylatyt.has(avain)) {
      kuvat[avain] = osuma.image
      lahde[avain] = onOmaKuva(osuma.image) ? 'oma kuvavarasto' : 'omat tiedot, ulkopuolinen kuva'
      continue
    }
    if (osuma && !osuma.image && !hylatyt.has(paikkaAvain(osuma.name)) && !hylatyt.has(avain)) {
      const kuva = await varastossa(osuma.name)
      if (kuva) { kuvat[avain] = kuva; lahde[avain] = 'oma kuvavarasto'; continue }
    }
    ilman.push({ nimi: p.nimi, n: p.n })
  }

  const jarjestetty = Object.fromEntries(Object.entries(kuvat).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(join(__dirname, '..', 'data', 'paikkakuvat.json'), JSON.stringify({ paivitetty: paiva(new Date()), kuvat: jarjestetty }, null, 1) + '\n')

  const katettu = jono.filter(([a]) => kuvat[a]).reduce((n, [, p]) => n + p.n, 0)
  const laji = (l: string) => Object.values(lahde).filter((x) => x === l).length
  console.log(`tapahtumia ${tapahtumat.length}, kuvattomia ${kuvattomia}, kuvattomien paikkoja ${paikat.size}`)
  console.log(`kuva ${Object.keys(kuvat).length} paikalle: omasta kuvavarastosta ${laji('oma kuvavarasto')}, omista tiedoista ulkopuolinen kuva ${laji('omat tiedot, ulkopuolinen kuva')}, käsin hyväksytty ${laji('käsin hyväksytty')}`)
  console.log(`kuvattomista tapahtumista sai paikan kuvan ${katettu} / ${kuvattomia}`)
  console.log('TARKISTA SILMÄLLÄ (ei omasta kuvavarastosta):', Object.entries(lahde).filter(([, l]) => l === 'omat tiedot, ulkopuolinen kuva').map(([a]) => a).join(', ') || '-')
  console.log('ilman kuvaa jääneet, yleisimmät:', ilman.slice(0, 25).map((p) => `${p.nimi} ${p.n}`).join(' | '))
}
main().catch((e) => { console.error(e); process.exit(1) })
