import { NextRequest, NextResponse } from 'next/server'
import { Event } from '@/lib/types'
import https from 'node:https'
import tls from 'node:tls'
import { HELSINGIN_SEURAT, VAIHEET, ottelulistanOsoite, jasennaOttelut, poistaTuplat, kausiKaynnissa, vaiheVaaditaan, type Ottelu } from '@/lib/veikkausliiga'

// Veikkausliiga (Finnish football) match schedule
// Server-rendered HTML from veikkausliiga.com — no API key needed.
// Seurat, kotikentät ja jäsennys: lib/veikkausliiga.

// VARMENNEKETJU. veikkausliiga.com lähettää vain oman varmenteensa ilman
// myöntäjän välivarmennetta. Selain ja curl hakevat puuttuvan lenkin itse,
// Node ei: fetch kaatui joka kerta virheeseen UNABLE_TO_VERIFY_LEAF_SIGNATURE
// (lokissa noin 270 kertaa päivässä, todettu 7.12.2026), ja reitti palautti
// hiljaa tyhjän listan. Välivarmenne annetaan siksi mukaan itse. Se on
// ZeroSSL:n julkinen "ECC DV SSL CA 2" (voimassa 23.9.2035 asti), jonka
// allekirjoittaja on Noden luottama Sectigo-juuri — tarkistettu ennen
// lisäämistä. Jos sivusto vaihtaa myöntäjää, haku epäonnistuu äänekkäästi (502).
const VALIVARMENNE = `-----BEGIN CERTIFICATE-----
MIIDNTCCArugAwIBAgIRAMThxbsA8CePNHvk+F1j/MowCgYIKoZIzj0EAwMwXzEL
MAkGA1UEBhMCR0IxGDAWBgNVBAoTD1NlY3RpZ28gTGltaXRlZDE2MDQGA1UEAxMt
U2VjdGlnbyBQdWJsaWMgU2VydmVyIEF1dGhlbnRpY2F0aW9uIFJvb3QgRTQ2MB4X
DTI1MDkyNDAwMDAwMFoXDTM1MDkyMzIzNTk1OVowRjELMAkGA1UEBhMCQVQxFTAT
BgNVBAoTDFplcm9TU0wgR21iSDEgMB4GA1UEAxMXWmVyb1NTTCBFQ0MgRFYgU1NM
IENBIDIwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAATjn4qR1IOXAceCMsej8Qyr
4PrFw+PwjPm2vrAfijBj4u2C++Y3pZqpeLi1z05b2owKKJzQk1AtL+m1fEoFeDka
o4IBbzCCAWswHwYDVR0jBBgwFoAU0SLaTFnxS18mOKqd1u7rDcP7qWEwHQYDVR0O
BBYEFJRFn9pRR3HVc66sHasIchJtrXxiMA4GA1UdDwEB/wQEAwIBhjASBgNVHRMB
Af8ECDAGAQH/AgEAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMBMGA1UdIAQMMAowCAYG
Z4EMAQIBMFQGA1UdHwRNMEswSaBHoEWGQ2h0dHA6Ly9jcmwuc2VjdGlnby5jb20v
U2VjdGlnb1B1YmxpY1NlcnZlckF1dGhlbnRpY2F0aW9uUm9vdEU0Ni5jcmwwgYQG
CCsGAQUFBwEBBHgwdjBPBggrBgEFBQcwAoZDaHR0cDovL2NydC5zZWN0aWdvLmNv
bS9TZWN0aWdvUHVibGljU2VydmVyQXV0aGVudGljYXRpb25Sb290RTQ2LnA3YzAj
BggrBgEFBQcwAYYXaHR0cDovL29jc3Auc2VjdGlnby5jb20wCgYIKoZIzj0EAwMD
aAAwZQIwXKxxvuUkvPftBuaOFx73U3FxmFtKxP1Fd/+8Jq/ut2XgDrJ1vEUDdJb3
iSDXVe9AAjEA8iUwhrRHdZrIWqfgGmDMBbuXRZ4GoQbLpwxgcPhKo3OZR7SecTp4
juWAOpuawM2n
-----END CERTIFICATE-----
`

function fetchHtml(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      ca: [...tls.rootCertificates, VALIVARMENNE],
      timeout: 8000,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Helsinki-Tapahtumat/1.0)' },
    }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); return }
      const palat: Buffer[] = []
      res.on('data', (p: Buffer) => palat.push(p))
      res.on('end', () => resolve(Buffer.concat(palat).toString('utf8')))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('aikakatkaisu')))
    req.on('error', reject)
  })
}

async function scrapeVeikkausliiga(nyt = new Date()): Promise<Ottelu[]> {
  const vuosi = nyt.getFullYear()
  const kk = nyt.getUTCMonth() + 1
  const osat = await Promise.all(VAIHEET.map(async (vaihe) => {
    try {
      return jasennaOttelut(await fetchHtml(ottelulistanOsoite(vuosi, vaihe)))
    } catch (e) {
      // Runkosarja vaaditaan aina, syksyn vaiheet syyskuusta alkaen
      // (lib/veikkausliiga vaiheVaaditaan). Muuten puuttuva sivu ohitetaan.
      if (vaiheVaaditaan(vaihe, kk)) throw e
      console.warn(`[sports] vaihe ${vaihe} ei vastannut:`, String(e))
      return []
    }
  }))
  return poistaTuplat(osat.flat())
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const start = searchParams.get('start') || new Date().toISOString().split('T')[0]
  const end = searchParams.get('end') || start
  const keyword = searchParams.get('keyword')?.toLowerCase() || ''

  try {
    const matches = await scrapeVeikkausliiga()

    const startTs = new Date(start).getTime()
    const endTs = new Date(end).getTime() + 24 * 60 * 60 * 1000

    let events: Event[] = matches
      .filter((m) => {
        const venue = HELSINGIN_SEURAT[m.homeTeam]
        if (!venue) return false
        const ts = new Date(`${m.date}T${m.time}:00`).getTime()
        return ts >= startTs && ts <= endTs
      })
      .map((m, i): Event => {
        const venue = HELSINGIN_SEURAT[m.homeTeam]!
        return {
          id: `sports-vl-${m.date}-${m.homeTeam.replace(/\s/g, '')}-${i}`,
          title: `${m.homeTeam} – ${m.awayTeam}`,
          shortDescription: `Veikkausliiga · ${venue.venueName}`,
          description: `Veikkausliiga-ottelu. ${m.homeTeam} isännöi joukkuetta ${m.awayTeam} ${venue.venueName}lla.`,
          startTime: `${m.date}T${m.time}:00`,
          endTime: null,
          location: {
            name: venue.venueName,
            streetAddress: venue.address,
            city: 'Helsinki',
            lat: venue.lat,
            lon: venue.lon,
          },
          image: null,
          isFree: false,
          price: null,
          ticketUrl: venue.ticketUrl,
          infoUrl: ottelulistanOsoite(Number(m.date.slice(0, 4)), 1),
          categories: ['Urheilu', 'Jalkapallo'],
          source: 'linked-events',
        }
      })

    if (keyword) {
      events = events.filter(
        (e) =>
          e.title.toLowerCase().includes(keyword) ||
          e.location?.name?.toLowerCase().includes(keyword)
      )
    }

    return NextResponse.json({ events })
  } catch (err) {
    console.error('Sports error:', err)
    // Kauden ulkopuolella (joulu–maaliskuu) sivua ei välttämättä ole, eikä
    // otteluita pelata: tyhjä lista on silloin oikea vastaus. Kaudella virhe
    // kerrotaan (502), jotta lähdevarasto ja valvonta näkevät rikkinäisen
    // lähteen — aiemmin reitti palautti aina 200 + tyhjä lista.
    if (kausiKaynnissa(new Date().getUTCMonth() + 1)) return NextResponse.json({ events: [], virhe: 'veikkausliiga.com ei vastannut' }, { status: 502 })
    return NextResponse.json({ events: [] })
  }
}
