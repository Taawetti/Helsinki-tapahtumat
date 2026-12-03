// Etusivun palvelinkuori. Jaettu suomenkielisen "/" ja englanninkielisen "/en"
// välillä, jotta molemmat sivut hakevat datan täsmälleen samalla tavalla eikä
// kieliversioiden välille pääse syntymään eroa.

import HomeClient from '@/components/HomeClient'
import type { GuideSlug, GuidePayload } from '@/components/GuideInlineView'
import { fetchInitialEvents } from '@/lib/fetchInitialEvents'
import { haeEnsiruudunSiemen } from '@/lib/ensiruudun-siemen'
import { tapahtumaHakuParams } from '@/lib/events-fetch'
import { getDateRange } from '@/lib/utils'
import { helsinkiToday } from '@/lib/helsinki-time'
import { haeNostot, type NostoTiedosto } from '@/lib/nostot'
import nostoData from '@/data/nostot.json'
import { omaOrigin } from '@/lib/origin'
import type { DateFilter, Event, PriceFilter } from '@/lib/types'

/** @param initialGuide  Avaa sovelluksen suoraan tähän opasnäkymään.
 *  @param initialGuideData  Palvelimella haettu data samalle oppaalle, jotta
 *    Googlelle lähtevä HTML sisältää listan eikä tyhjää kuorta. */
export default async function HomeShell({ initialGuide, initialGuideData, initialVibes, initialHood, initialPriceFilter, initialMode, initialDateFilter, initialEvent, initialSearch, initialSearchSeed, initialRestaurantFilter, poistunutTapahtuma, heroAsHeading }: {
  initialGuide?: GuideSlug
  initialGuideData?: GuidePayload
  /** Jaettu tapahtumalinkki (/e/[id]) avaa sovelluksen tämän tapahtuman
   *  infopaneeli valmiiksi auki — sama näkymä kuin lähettäjällä (omistaja
   *  28.9.2026: jaetusta linkistä pitää olla hyvin pieni kynnys alkaa
   *  käyttää sovellusta). Ks. HomeClient. */
  initialEvent?: Event | null
  /** Ks. HomeClient: ohjelmasivu (/ohjelma/[venue]) avaa sovelluksen paikan
   *  hakusana valmiina, ja palvelimella haettu paikan lista näkyy
   *  hakutuloksina kunnes selaimen 90 pv haku on valmis. */
  initialSearch?: string
  initialSearchSeed?: Event[]
  /** Ks. HomeClient. Kategoriasivu avaa sovelluksen tunnelmasuodatin päällä. */
  initialVibes?: string[]
  initialHood?: string | null
  initialPriceFilter?: PriceFilter
  initialMode?: 'discover' | 'uutta' | 'restaurants'
  /** Ks. HomeClient: laskeutumissivu voi avata Ravintolat-välilehden tiettyyn
   *  tyyppiin (esim. /yokerhot → yökerhot). Vaatii initialMode 'restaurants'. */
  initialRestaurantFilter?: { restType: string; subCat: string }
  /** Ks. HomeClient: jakosivu, jonka tapahtuma on poistettu kalenterista. */
  poistunutTapahtuma?: { nimi: string | null }
  initialDateFilter?: DateFilter
  /** Ks. HomeClient: laskeutumissivu tuo oman h1:nsä, jolloin sovelluksen
   *  kaupunkiotsikko ei saa olla h1. Oletus päätellään laskeutumislipuista:
   *  MIKÄ TAHANSA niistä tarkoittaa laskeutumissivua. Ehdosta puuttui aluksi
   *  initialDateFilter, ja juuri ne neljä sivua jotka välittävät pelkän
   *  päiväsuodattimen (tanaan, viikonloppu ja niiden englanninkieliset
   *  vastineet) saivat kaksi h1:tä — kattava tarkistus paljasti sen. */
  heroAsHeading?: boolean
} = {}) {
  const todayRange    = getDateRange('today')
  const tomorrowRange = getDateRange('tomorrow')
  const weekendRange  = getDateRange('weekend')
  const weekRange     = getDateRange('week')

  // ── MITÄ ESILADATAAN ────────────────────────────────────────────────────
  // Etusivu esilataa kaikki neljä päiväikkunaa, koska käyttäjä voi painaa mitä
  // tahansa siruista heti. Laskeutumissivu avautuu YHTEEN tiettyyn tilaan,
  // joten se tarvitsee vain sen yhden.
  //
  // MIKSI TÄMÄ ON TÄRKEÄÄ. Kun 47 laskeutumissivua muutettiin 26.8.2026
  // avautumaan sovellusnäkymään, jokainen niistä alkoi hakea neljä ikkunaa
  // palvelimella tunnin välein uusiutuen. Se nelinkertaisti palvelintyön
  // sivua kohden, ja samana päivänä Vercelin laskenta-aika loppui kesken
  // (FAIR_USE_LIMITS_EXCEEDED, fluidCpuDuration) ja koko sivusto sulkeutui.
  // Käyttäjä ei menetä mitään: hakemattomat ikkunat haetaan normaalisti
  // selaimessa jos hän vaihtaa päivää, kuten 'month'-ikkunan kanssa on aina
  // tehty. Tyhjä lista ohitetaan välimuistin siemennyksessä (HomeClient),
  // joten se putoaa suoraan tavalliseen hakuun.
  const tarvitaan: DateFilter[] = initialDateFilter
    ? [initialDateFilter]
    : (initialGuide || initialVibes?.length || initialHood || initialMode || initialEvent || initialSearch)
      ? ['today']
      : ['today', 'tomorrow', 'weekend', 'week']

  const tyhja = { events: [], total: 0 }
  const base = omaOrigin()
  // Esirenderöinnin kello: sama luku karsii siemenen menneet tapahtumat täällä
  // ja selaimen ensimmäisessä renderissä (HomeClient nowTs).
  // eslint-disable-next-line react-hooks/purity -- palvelimen kello luetaan tarkoituksella renderissä: sama luku kulkee propsina selaimeen
  const luotu = Date.now()

  // SIEMEN KOKO DATASTA niille ikkunoille, joissa näkyy "Illan nostot"
  // (lib/ensiruudun-siemen): etusivu ja päiväsivut. Aihepiiri-, kaupunginosa-,
  // opas- ja hakusivuilla nostoja ei piirretä, joten niille riittää kevyt
  // LinkedEvents-siemen. Viikkoikkuna jää aina kevyeksi: sen kooste on 1,8 Mt
  // (mitattu 24.9.2026), eikä mikään sivu avaudu nostoineen viikkoon.
  const nostotNakyvat = !(initialGuide || initialVibes?.length || initialHood || initialMode || initialEvent || initialSearch)
  const hae = async (f: DateFilter, start: string, end: string) => {
    if (!tarvitaan.includes(f)) return tyhja
    if (nostotNakyvat && f !== 'week') {
      const params = tapahtumaHakuParams({ dateFilter: f, page: 1, municipality: 'helsinki', bbox: '', activeCategories: [] })
      // Tämän päivän siemeneen myös illan voittajat (Illalla-siru käyttää
      // samaa siementä rajattuna iltaan).
      const ilta = f === 'today' ? getDateRange('tonight').startAfter : undefined
      const taysi = await haeEnsiruudunSiemen(base, params, luotu, ilta ? { iltaAlkaen: new Date(ilta).getTime() } : {})
      if (taysi) return taysi
    }
    return fetchInitialEvents(start, end)
  }

  // "✦ TULOSSA" (lib/nostot) haetaan AINA, myös laskeutumissivuilla ja jaetun
  // linkin avauksessa: käyttäjä päätyy etusivunäkymään sulkemalla paneelin tai
  // napauttamalla logoa ILMAN uutta palvelinrenderiä, ja kortin pitää olla
  // siellä silloinkin. Aiempi rajaus "vain etusivulla" (27.10.2026) jätti
  // jaetun linkin kautta tulleen ilman nostoa heti paneelin suljettuaan —
  // juuri sen käyttäjän, jolle nosto on mainostajalle arvokkain. Haku on
  // välimuistissa 5 min ja kulkee rinnakkain päiväikkunoiden kanssa.
  const [todayData, tomorrowData, weekendData, weekData, nostot] = await Promise.all([
    hae('today',    todayRange.start,    todayRange.end),
    hae('tomorrow', tomorrowRange.start, tomorrowRange.end),
    hae('weekend',  weekendRange.start,  weekendRange.end),
    hae('week',     weekRange.start,     weekRange.end),
    haeNostot(base, (nostoData as NostoTiedosto).nostot, helsinkiToday()),
  ])

  return (
    <HomeClient
      initialGuide={initialGuide}
      initialGuideData={initialGuideData}
      initialVibes={initialVibes}
      initialHood={initialHood}
      initialPriceFilter={initialPriceFilter}
      initialMode={initialMode}
      initialDateFilter={initialDateFilter}
      initialEvent={initialEvent}
      initialSearch={initialSearch}
      initialSearchSeed={initialSearchSeed}
      initialRestaurantFilter={initialRestaurantFilter}
      poistunutTapahtuma={poistunutTapahtuma}
      initialNostot={nostot}
      heroAsHeading={heroAsHeading ?? !(initialGuide || initialVibes?.length || initialHood || initialPriceFilter || initialMode || initialDateFilter || initialEvent || initialSearch)}
      preloadedData={{
        // Esirenderöinnin kello: ensimmäisen renderin "nyt" (HomeClient nowTs).
        luotu,
        today:    { start: todayRange.start,    end: todayRange.end,    events: todayData.events,    total: todayData.total    },
        tomorrow: { start: tomorrowRange.start, end: tomorrowRange.end, events: tomorrowData.events, total: tomorrowData.total },
        weekend:  { start: weekendRange.start,  end: weekendRange.end,  events: weekendData.events,  total: weekendData.total  },
        week:     { start: weekRange.start,     end: weekRange.end,     events: weekData.events,     total: weekData.total     },
      }}
    />
  )
}
