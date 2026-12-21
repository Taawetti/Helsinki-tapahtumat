import { NextRequest, NextResponse } from 'next/server'
import type { Restaurant } from '@/lib/types'
import { GET as ravintolatGET } from '@/app/api/restaurants/route'
import { iltaEhdotus } from '@/lib/ilta-ehdotus'

// "Tee tästä ilta" (lib/ilta-ehdotus): ruokapaikka ennen tapahtumaa ja baari
// sen jälkeen. Oma kevyt reitti, koska infokortti näkyy myös Googlesta
// tulevalle kävijälle: koko ravintolalistan (2,2 Mt) lataaminen selaimeen
// kahden rivin takia olisi kohtuutonta. Vastaus on muutama kilotavu.
//
// Ravintolat luetaan /api/restaurants-reitin omasta käsittelijästä (sama data
// ja samat välimuistikerrokset), ei verkon yli.
//
// GET /api/ilta?lat=60.1876&lon=24.9432&alku=2026-12-18T19:00:00+02:00[&loppu=…]

export const maxDuration = 30

const luku = (s: string | null) => { const n = Number(s); return s !== null && s !== '' && Number.isFinite(n) ? n : null }
const aika = (s: string | null) => (s && !Number.isNaN(Date.parse(s)) ? s : null)

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const lat = luku(p.get('lat')), lon = luku(p.get('lon')), alku = aika(p.get('alku'))
  if (lat === null || lon === null || !alku || lat < 59 || lat > 61 || lon < 23 || lon > 27) {
    return NextResponse.json({ error: 'lat, lon ja alku vaaditaan' }, { status: 400 })
  }
  let restaurants: Restaurant[] = []
  try {
    const vastaus = await ravintolatGET(new NextRequest(new URL('/api/restaurants', req.nextUrl.origin)))
    if (vastaus.ok) restaurants = ((await vastaus.json()) as { restaurants?: Restaurant[] }).restaurants ?? []
  } catch {
    // ravintoladata ei saatavilla → ei ehdotusta (502 alla)
  }
  if (restaurants.length === 0) return NextResponse.json({ error: 'ravintoladata ei saatavilla' }, { status: 502 })

  const ehdotus = iltaEhdotus(
    { startTime: alku, endTime: aika(p.get('loppu')) ?? undefined, location: { lat, lon } } as Parameters<typeof iltaEhdotus>[0],
    restaurants, Date.now(),
  )
  return NextResponse.json(ehdotus ?? { ruoka: [], juoma: [] }, {
    // Sama tapahtuma → sama osoite → reunavälimuisti vastaa. Lyhyt aika, koska
    // "ehtiikö syömään" riippuu kellosta.
    headers: { 'Cache-Control': 'public, max-age=120, s-maxage=600, stale-while-revalidate=1800' },
  })
}
