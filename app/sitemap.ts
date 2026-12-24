import type { MetadataRoute } from 'next'
import { VIBES, NEIGHBORHOODS } from '@/lib/types'
import { supabase, DbFestival } from '@/lib/supabase'
import { FESTIVALS_STATIC } from '@/lib/festivals-data'
import { VENUE_PAGES } from '@/lib/venue-pages'
import { LE_MAX_PAGE_SIZE } from '@/lib/linked-events'
import { helsinkiToday } from '@/lib/helsinki-time'
import { kasinTulevat } from '@/lib/kasin-lisatyt'

// SIVUKARTTA LUODAAN JOKA PYYNNÖLLÄ. Ilman tätä kartta on tuotannossa
// staattinen tiedosto, joka uusiutuu vain julkaisun yhteydessä — vaikka
// käännösloki näyttää sille "Revalidate 1h". Todettu 26.11.2026: kartan
// lastmod oli edelleen 24.11. julkaisun kellonaika, Vercel vastasi HIT ja
// last-modified-otsakkeella kuin tiedostolle (vertaa /pubivisat: STALE ja
// uusiutuu), ja 641 osoitteesta 147 oli jo menneitä (noindex) tai poistuneita
// (404). Search Console varoitti niistä samana päivänä.
// Karttaa hakevat lähinnä hakurobotit muutaman kerran päivässä, joten seitsemän
// rinnakkaista LinkedEvents-kutsua per pyyntö on halpa hinta tuoreudesta.
// HUOM: force-dynamic poistaa myös fetch-välimuistin (Nextin ohje:
// caching-without-cache-components), eli alla oleva `next.revalidate` ei
// tässä reitissä enää vaikuta.
export const dynamic = 'force-dynamic'

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://mitatanaan.fi'
const LE_BASE = 'https://api.hel.fi/linkedevents/v1'

// Montako päivää eteenpäin sivukartalle kerätään tapahtumasivuja.
//
// 7 → 21 päivää 24.12.2026. Aiempi perustelu ("ikkunan pituus ei ratkaise
// kattavuutta, tuoreus ratkaisee") piti paikkansa kattavuudesta, mutta ei
// AJOITUKSESTA: tapahtumasivu tuli kartalle vasta viikkoa ennen tapahtumaa,
// vaikka sitä haetaan nimellä jo viikkoja aiemmin (keikat, joulukonsertit).
// Googlen robotti haki mitatusti 7–25 tapahtumasivua päivässä (15.–22.12.2026),
// joten viikossa se ei ehdi kuin osaan. Kolme viikkoa antaa jokaiselle sivulle
// kolminkertaisen ajan tulla haetuksi ennen kuin tapahtuma on ohi.
// Mitattu 24.12.2026: 7 pv = 177 osoitetta, 21 pv = 825 (jouluviikko, hiljainen).
const SITEMAP_DAYS = 21
// LinkedEvents-kyselyt lähtevät seitsemän päivän erissä, eli samalla
// kuormalla kuin ennen: kolme erää peräkkäin (mitattu yhteensä ~7 s). Kartan
// hakee robotti, jolle sekunnit eivät merkitse; kalenterin rajapinnalle 21
// yhtäaikaista kyselyä joka pyynnöllä merkitsisi.
const SITEMAP_ERA = 7

async function fetchUpcomingLinkedEventIds(): Promise<string[]> {
  // PÄIVÄPALASTELU. Aiemmin tämä pyysi yhtä sivua page_size=200 ilman
  // lajittelua ja sai hiljaa 100 (LinkedEventsin kova katto). Koska `start=`
  // osuu myös vuosia käynnissä olleisiin riveihin ja oletusjärjestys nostaa ne
  // kärkeen, sivukartalle päätyi ~100 id:tä joista osa oli jo menneitä.
  //
  // Yhden aluekyselyn sivuttaminen EI sovi tähän, vaikka se tuottaisi enemmän
  // URLeja. 30 päivän Helsinki-kysely löytää mitatusti 3990 osumaa eli 40
  // sivua. Kun siitä haetaan laskevassa järjestyksessä 20 sivua, saadaan 2000
  // URLia — mutta ne kattoivat mitatusti vain päivät 3.9.–21.9., eli ikkunan
  // KAUKAISIMMAN pään. Seuraavat 12 päivää puuttuivat kokonaan, ja juuri niitä
  // päiviä käyttäjät hakevat. Enemmän URLeja väärästä päästä on huonompi
  // sivukartta kuin vähemmän URLeja oikeasta.
  //
  // Päiväkysely osuu oikeaan päähän ja on sama kuvio jota /api/events käyttää:
  // laskeva järjestys nostaa sinä päivänä alkavat kärkeen ja käynnissä olevat
  // vanhat rivit painuvat alle.
  //
  // TIETOINEN RAJAUS: yksi sivu per päivä = enintään 100 id:tä päivältä.
  // Vilkkaimpina päivinä alkavia on mitattu ~170, joten osa jää pois. Se on
  // sivukartalle hyväksyttävä — tässä ei ole kyse tapahtumien näyttämisestä
  // käyttäjälle vaan indeksoitavien URLien tarjoamisesta Googlelle, ja tulos on
  // silti moninkertainen entiseen nähden eikä sisällä vanhentuneita.
  // Helsingin päivä, ei UTC:n — klo 00–03 UTC-päivä on vielä eilinen, jolloin
  // sivukartta olisi listannut eilisen ja jättänyt viimeisen päivän pois.
  const first = helsinkiToday()
  const nyt = Date.now()
  const anchor = new Date(`${first}T12:00:00Z`).getTime()
  const days = Array.from({ length: SITEMAP_DAYS }, (_, i) =>
    new Date(anchor + i * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
  )

  const haePaiva = async (day: string): Promise<string[]> => {
    try {
      const url = `${LE_BASE}/event/?${new URLSearchParams({
        start: day,
        end: day,
        language: 'fi',
        division: 'helsinki',
        page: '1',
        page_size: String(LE_MAX_PAGE_SIZE),
        sort: '-start_time',
        format: 'json',
      })}`
      const res = await fetch(url, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) })
      if (!res.ok) return []
      const data = (await res.json()) as { data?: { id: string; start_time?: string; event_status?: string }[] }
      // Vain sinä päivänä ALKAVAT — käynnissä olevat vanhat rivit pois.
      // Peruttuja/lykättyjä ei indeksoida (sama sääntö kuin events-reitissä).
      return (data.data ?? [])
        .filter((e) => e.start_time?.slice(0, 10) === day)
        // Jo alkanut tapahtuma on /e/-sivulla noindex (jaettu-sivu: isPast =
        // alkamisaika ohitettu). Kartalla se olisi Googlelle ristiriita:
        // "indeksoi tämä" ja sivulla "älä indeksoi".
        .filter((e) => new Date(e.start_time ?? 0).getTime() > nyt)
        .filter((e) => e.event_status !== 'EventCancelled' && e.event_status !== 'EventPostponed')
        .map((e) => e.id)
        .filter(Boolean)
    } catch {
      return []
    }
  }

  const perDay: string[][] = []
  for (let i = 0; i < days.length; i += SITEMAP_ERA) {
    perDay.push(...(await Promise.all(days.slice(i, i + SITEMAP_ERA).map(haePaiva))))
  }

  return [...new Set(perDay.flat())]
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()

  // Festivaali-URL:t — staattinen lista + Supabase
  const festivalIds = new Set<string>(FESTIVALS_STATIC.map(f => f.id))
  if (supabase) {
    try {
      const { data } = await supabase.from('festivals').select('id').eq('active', true)
      if (data) (data as Pick<DbFestival, 'id'>[]).forEach(f => festivalIds.add(f.id))
    } catch { /* jatketaan staattisella listalla */ }
  }

  // Linked Events -tapahtumat seuraaville SITEMAP_DAYS päivälle (vain Helsinki)
  const linkedEventIds = await fetchUpcomingLinkedEventIds()

  return [
    {
      url: BASE,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 1,
    },
    // ── ENGLANNINKIELINEN PUU ────────────────────────────────────────────
    // Oma URL jokaiselle, jotta turisti voi löytää palvelun englanniksi —
    // kielikytkin yksin ei näy Googlelle. Prioriteetit mitatun hakuvolyymin
    // mukaan (DataForSEO 26.8.2026, maailmanlaajuinen kk-volyymi):
    //   sauna helsinki 8 100 · helsinki bars 2 900 · helsinki events 2 400
    //   helsinki nightlife 2 400 · helsinki festivals 1 900 · concerts 1 600
    // Kaikki matalalla tai keskitason kilpailulla — siksi näihin kannattaa
    // panostaa, toisin kuin "things to do in helsinki" (18 100 mutta KOVA
    // kilpailu ja väärä hakuaikomus: se koskee nähtävyyksiä, ei menoja).
    {
      url: `${BASE}/en`,
      lastModified: now,
      changeFrequency: 'hourly' as const,
      priority: 0.9,
    },
    { url: `${BASE}/en/saunas`,              lastModified: now, changeFrequency: 'weekly' as const,  priority: 0.88 },
    { url: `${BASE}/en/nightclubs`,          lastModified: now, changeFrequency: 'weekly' as const,  priority: 0.85 },
    { url: `${BASE}/en/events-today`,        lastModified: now, changeFrequency: 'hourly' as const,  priority: 0.85 },
    { url: `${BASE}/en/events-this-weekend`, lastModified: now, changeFrequency: 'daily' as const,   priority: 0.82 },
    { url: `${BASE}/en/terraces`,            lastModified: now, changeFrequency: 'weekly' as const,  priority: 0.78 },
    { url: `${BASE}/en/new-in-helsinki`,     lastModified: now, changeFrequency: 'daily' as const,   priority: 0.75 },
    { url: `${BASE}/en/free-events`,         lastModified: now, changeFrequency: 'daily' as const,   priority: 0.75 },
    { url: `${BASE}/en/pub-quizzes`,         lastModified: now, changeFrequency: 'weekly' as const,  priority: 0.72 },
    { url: `${BASE}/en/flea-markets`,        lastModified: now, changeFrequency: 'weekly' as const,  priority: 0.7 },
    { url: `${BASE}/en/free-museums`,        lastModified: now, changeFrequency: 'weekly' as const,  priority: 0.7 },
    { url: `${BASE}/en/christmas-concerts`,  lastModified: now, changeFrequency: 'daily' as const,   priority: 0.75 },
    { url: `${BASE}/en/jam-sessions`,        lastModified: now, changeFrequency: 'weekly' as const,  priority: 0.7 },
    // Sovelluksen asennussivut — indeksoitavia mutta puuttuivat kartasta.
    { url: `${BASE}/lataa`,                  lastModified: now, changeFrequency: 'monthly' as const, priority: 0.5 },
    { url: `${BASE}/en/download`,            lastModified: now, changeFrequency: 'monthly' as const, priority: 0.5 },
    // Aikaperusteinen SEO-laskeutumissivut — korkean hakuvolyymin termit
    { url: `${BASE}/tapahtumat/tanaan`,     lastModified: now, changeFrequency: 'hourly' as const, priority: 0.95 },
    { url: `${BASE}/tapahtumat/viikonloppu`, lastModified: now, changeFrequency: 'daily' as const,  priority: 0.92 },
    { url: `${BASE}/tapahtumat/ilmaiset`,   lastModified: now, changeFrequency: 'daily' as const,  priority: 0.90 },
    // Pakka-sivu — ryhmien yhteinen swaippaus, korkea sitoutumisprioriteetti
    { url: `${BASE}/pakka`,    lastModified: now, changeFrequency: 'daily' as const,  priority: 0.9 },
    // Julkinen lähdeterveyden sivu + tuleva raporttisivu (URL valmiiksi indeksiin)
    { url: `${BASE}/raportti`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.6 },
    // Järjestäjien laskeutumissivu — sai oman canonicalin, mutta puuttui
    // sivukartasta eikä siihen ole sisäistä linkkiä, joten Google ei löytäisi sitä.
    { url: `${BASE}/ohjelma-ilmoittajalle`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.7 },
    // Vertikaalin laskeutumissivut — yöelämä, visat, terassit
    { url: `${BASE}/yokerhot`,  lastModified: now, changeFrequency: 'weekly' as const, priority: 0.85 },
    { url: `${BASE}/pubivisat`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.85 },
    { url: `${BASE}/terassit`,  lastModified: now, changeFrequency: 'daily' as const,  priority: 0.80 },
    { url: `${BASE}/uutta-helsingissa`, lastModified: now, changeFrequency: 'daily' as const, priority: 0.85 },
    { url: `${BASE}/saunat`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.85 },
    { url: `${BASE}/kirpputorit`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.8 },
    { url: `${BASE}/jamit`, lastModified: now, changeFrequency: 'daily' as const, priority: 0.8 },
    { url: `${BASE}/joulukonsertit`, lastModified: now, changeFrequency: 'daily' as const, priority: 0.8 },
    // Joulu Helsingissä — joulunavaus ja kaikki joulun tapahtumat (6.11.2026)
    { url: `${BASE}/joulu-helsingissa`, lastModified: now, changeFrequency: 'daily' as const, priority: 0.8 },
    { url: `${BASE}/ilmaiset-museot`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.8 },
    // Keikkapaikkojen ohjelmasivut — "tavastia ohjelma" -tyyppiset haut
    ...VENUE_PAGES.map((v) => ({
      url: `${BASE}/ohjelma/${v.slug}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.82,
    })),
    // Kategoriasivut — yksi per VIBE
    ...VIBES.map((v) => ({
      url: `${BASE}/tapahtumat/${v.id}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
    // Kaupunginosasivut
    ...NEIGHBORHOODS.map((n) => ({
      url: `${BASE}/tapahtumat/${n.id}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.75,
    })),
    // Festivaalisivut — indeksoidaan Googlelle nimihauilla
    ...[...festivalIds].map((id) => ({
      url: `${BASE}/tapahtuma/${id}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.85,
    })),
    // Käsin lisätyt tulevat tapahtumat (lib/kasin-lisatyt) — oma sivu heti,
    // vaikka tapahtuma olisi kuukausien päässä.
    ...kasinTulevat().map((e) => ({
      url: `${BASE}/e/${encodeURIComponent(e.id)}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    // Linked Events -tapahtumasivut — yksilölliset URL:t Google rich results -hakua varten
    ...linkedEventIds.map((id) => ({
      url: `${BASE}/e/${encodeURIComponent(id)}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.7,
    })),
  ]
}
