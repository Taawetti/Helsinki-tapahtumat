// Jääkiekon Liiga: HIFK:n ja Jokerien kotiottelut liiga.fi:n rajapinnasta.
// Muunnos ja taustat: lib/liiga.

import { NextRequest, NextResponse } from 'next/server'
import { LIIGA_API, liigakausi, liiganKotiottelut, liigaTapahtumaksi, type LiigaOttelu } from '@/lib/liiga'

// Kauden ohjelma on 2,4 Mt (menneiden pelien maalitapahtumineen), eikä Nextin
// fetch-välimuisti tallenna yli 2 Mt vastauksia. Muistiin jää vain Helsingin
// kotiotteluiden karsittu lista, ja vain ONNISTUNEESTA hausta (tyhjää tai
// virhettä ei saa jäädä palvelemaan, ks. fetch-cache-poisoning).
const MUISTI_MS = 6 * 60 * 60 * 1000
let muisti: { t: number; kausi: number; rivit: LiigaOttelu[] } | null = null

async function haeKausi(kausi: number): Promise<LiigaOttelu[]> {
  const sarjat = ['runkosarja', 'playoffs']
  const tulokset = await Promise.allSettled(sarjat.map(async (sarja) => {
    const res = await fetch(`${LIIGA_API}?tournament=${sarja}&season=${kausi}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
      headers: { 'User-Agent': 'Mita-tanaan/1.0 (+https://mitatanaan.fi)' },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = (await res.json()) as unknown
    if (!Array.isArray(data)) throw new Error('vastaus ei ole lista')
    return data as LiigaOttelu[]
  }))
  // Runkosarjan on onnistuttava; pudotuspelien lista on tyhjä tai puuttuu
  // suurimman osan kaudesta.
  if (tulokset[0].status !== 'fulfilled') throw tulokset[0].reason
  const kaikki = tulokset.flatMap((t) => (t.status === 'fulfilled' ? t.value : []))
  // Vain Helsingin kotiottelut muistiin (544 rivistä noin 60).
  return kaikki.filter((o) => liigaTapahtumaksi(o) !== null).map((o) => ({
    id: o.id, start: o.start, serie: o.serie, buyTicketsUrl: o.buyTicketsUrl,
    homeTeam: { teamName: o.homeTeam?.teamName }, awayTeam: { teamName: o.awayTeam?.teamName },
    iceRink: o.iceRink ? { name: o.iceRink.name, streetAddress: o.iceRink.streetAddress, city: o.iceRink.city, latitude: o.iceRink.latitude, longitude: o.iceRink.longitude } : null,
  }))
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const start = searchParams.get('start') || new Date().toISOString().split('T')[0]
  const end = searchParams.get('end') || start
  const alku = new Date(start).getTime() - 3 * 60 * 60 * 1000 // Helsingin vuorokausi UTC:nä
  const loppu = new Date(end).getTime() + 24 * 60 * 60 * 1000
  if (Number.isNaN(alku) || Number.isNaN(loppu)) return NextResponse.json({ events: [] })

  const kausi = liigakausi(new Date())
  try {
    if (!muisti || muisti.kausi !== kausi || Date.now() - muisti.t > MUISTI_MS) {
      const rivit = await haeKausi(kausi)
      // Kesätauolla (touko–elokuu) tyhjä lista on oikea tulos, ei virhe.
      muisti = { t: Date.now(), kausi, rivit }
    }
    return NextResponse.json({ events: liiganKotiottelut(muisti.rivit, alku, loppu) })
  } catch (err) {
    console.error('[liiga] haku epäonnistui:', String(err))
    // Vanha onnistunut lista on parempi kuin ei mitään.
    if (muisti && muisti.kausi === kausi) return NextResponse.json({ events: liiganKotiottelut(muisti.rivit, alku, loppu) })
    // EI hiljaista tyhjää: 502 → lähdevarasto merkitsee lähteen pettäneeksi ja
    // vika näkyy valvonnassa. Vanha reitti palautti aina 200 + tyhjä lista, ja
    // rikkinäinen lähde näytti terveeltä.
    return NextResponse.json({ events: [], virhe: 'liiga.fi ei vastannut' }, { status: 502 })
  }
}
