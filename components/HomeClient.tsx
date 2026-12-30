'use client'

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { Fragment, useState, useCallback, useMemo, useEffect, useRef, useSyncExternalStore, useDeferredValue } from 'react'
import { Loader2, Heart, Bell, Plus, ChevronLeft, ChevronDown, Search, Download, Ellipsis, X, House, Utensils, Map as KarttaKuvake, CalendarDays } from 'lucide-react'
import { Event, Activity, Restaurant, DateFilter, PriceFilter, VIBES, NEIGHBORHOODS, NEIGHBORHOOD_INESSIVE } from '@/lib/types'
import { getEventVibes } from '@/lib/event-classify'
import { haversineKm, getDateRange, formatTime, tuntematonAika } from '@/lib/utils'
import { TERRACE_REGEX } from '@/lib/nightlife'
import { valitseHero, valitsePoiminnat, poimintaJarjestys, jarjestaKeikkalista } from '@/lib/picks'
import { onTulossa } from '@/lib/tulevat'
import { suodataNakyma, jarjestaNakyma } from '@/lib/nakyman-suodatus'
import { ryhmitaSarjat, type Sarjaryhma } from '@/lib/tapahtumaperhe'
import SarjaKortti from '@/components/SarjaKortti'
import TapahtumaRivi, { SarjaRivi, RiviSkeletonit } from '@/components/TapahtumaRivi'
import { ALUEET, etsiAlue } from '@/lib/alueet'
import { lajivalikonLaatat, type Laatta } from '@/lib/lajivalikko'
import MuseoOsio from '@/components/MuseoOsio'
import { helsinkiDateOf, helsinkiToday, helsinkiMinutesOfDay, paivaOtsikkoLyhyt, paivaOtsikkoPitka } from '@/lib/helsinki-time'
import { KUUKAUDET, valittuKuukausi, valuuEdelliseltaIllalta } from '@/lib/kuukausivalinta'
import { useTaaksepain } from '@/hooks/useTaaksepain'
import { Logo } from '@/components/Logo'
import { track } from '@/lib/track'
import { subscribeInstall, getInstallPrompt, getInstallPromptServer, isInstalled, naytaAsennuskehote, detectPlatform, PLAY_URL, kirjaaPlaySiirtyma, merkitseTapahtumaAvattu } from '@/lib/install'
import { canBuyTickets } from '@/lib/tickets'
import { useFavorites } from '@/contexts/FavoritesContext'
import { useEvents, preloadEventsCache } from '@/hooks/useEvents'
import { useTranslatedEvents } from '@/hooks/useTranslatedEvents'
import { useTaydennettyTapahtuma } from '@/hooks/useTaydennettyTapahtuma'
import { tapahtumaHakuParams } from '@/lib/events-fetch'
import { useGeolocation } from '@/hooks/useGeolocation'
import { getCategoryScores } from '@/lib/preferences'
import EventCard from '@/components/EventCard'
import HeroSwiper from '@/components/HeroSwiper'
import TulossaNosto from '@/components/TulossaNosto'
import type { Nosto } from '@/lib/nostot'
import EventDetailPanel from '@/components/EventDetailPanel'
import SuunnitelmaView from '@/components/SuunnitelmaView'
import SearchBar from '@/components/SearchBar'
import PosterCard from '@/components/PosterCard'
import InstallBanner from '@/components/InstallBanner'
import InstallSheet from '@/components/InstallSheet'
import VibePanel from '@/components/VibePanel'
import Syote from '@/components/Syote'
import { AVAA_VALILEHTI_AVAIN } from '@/lib/avaa-valilehti'
import { rakennaSeuraavaksi, alkaenHetki, valittavatTunnit, type AlkaenKlo } from '@/lib/syote'
import { esikatseluNyt } from '@/lib/esikatselukello'
import PaivaSheet from '@/components/PaivaSheet'
import DatePicker from '@/components/DatePicker'
import EiTiedaModal, { EiTiedaMode } from '@/components/EiTiedaModal'
import GuideInlineView, { GUIDE_META, naytettavatOppaat, type GuideSlug, type GuidePayload } from '@/components/GuideInlineView'
import JarjestajaForm from '@/components/JarjestajaForm'
import LanguageSwitch, { useLanguageSwitch } from '@/components/LanguageSwitch'
import { ListSheet } from '@/components/BottomSheet'
import type { DateFilterKey } from '@/lib/map-date-filter'
import { haversineMeters } from '@/lib/group'
import ToastHost from '@/components/ToastHost'
import { KIINNOSTAVAT_ELEMENTTI_ID } from '@/lib/kiinnostavat'
import { tilaaSuunnitelma, lueSuunnitelma } from '@/lib/suunnitelma'
import { useLanguage } from '@/contexts/LanguageContext'
import type { TranslationKey } from '@/lib/i18n'
import { VENUE_PAGES } from '@/lib/venue-pages'
import { HELSINKI_NIGHTCLUBS } from '@/lib/helsinki-nightclubs'

const MapView = dynamic(() => import('@/components/MapView'), { ssr: false })
// Tab views are code-split: each only mounts when its tab is opened, so the
// ~250 KB opening_hours library (restaurants/activities/ideas) and the views
// themselves stay out of the initial bundle.
const RestaurantsView = dynamic(() => import('@/components/RestaurantsView'), { ssr: false })
import { SUB_TO_DB } from '@/lib/restaurant-subcats'
const IdeaView = dynamic(() => import('@/components/IdeaView'), { ssr: false })
// Uutta Helsingissä välilehtenä — sama sisältö kuin /uutta-helsingissa-sivulla,
// mutta navigointi pysyy näkyvissä (omistajan linjaus)
const UuttaView = dynamic(() => import('@/components/UuttaView'), { ssr: false })

// ── KARTAN OSIOKONTEKSTI (omistaja 8.9.2026) ───────────────────────────────
// Kartta avautuu siihen mitä käyttäjä oli katsomassa: ravintolaosiosta
// ravintolataso valintoineen, oppaasta oppaan kohteet, tapahtumista
// aihepiirivalinta. Ennen tätä MapViewn tasot olivat kovakoodatut
// (events: true, muut false), joten kartta näytti aina tapahtumia.
//
// Kartta on VAIN NÄKYMÄ: siemenet menevät yhteen suuntaan, eikä kartalla
// tehty valinta muuta listaa (omistajan linjaus).

/** MapViewn EVENT_SUBS-avaimet. Listan aihepiiri näytetään kartan omassa
 *  pillerissä vain jos kartta tuntee sen; muuten kartalle annetaan valmiiksi
 *  suodatettu tapahtumalista. */
// Kartan ryhmät = listan aihepiirit (MapView EVENT_SUBS = Ilmaiseksi + VIBES).
// Lista oli vanhentunut (8 ryhmää, 'lapset'→'perhe'): Stand up- tai Museo-
// listasta kartalle tullessa kartan chip väitti "Kaikki", ja Lapset & perhe
// osoitti ryhmään jota kartta ei tunne (30.9.2026, HANDOFF-kartta-v2 §1/§5).
const KARTAN_RYHMAT: readonly string[] = ['ilmainen', 'keikka', 'yoelama', 'baari', 'urheilu', 'standup', 'museo', 'lapset', 'tyopaja', 'teatteri', 'taide', 'festivaali', 'underground']

/** VIBES-id → kartan ryhmä silloin kun nimet eroavat (nyt samat avaimet). */
const VIBE_KARTAN_RYHMAKSI: Record<string, string> = {}

/** RestaurantsView'n välilehti → kartan REST_SUBS-avain (sama kuin
 *  TYPE_TABS.dbType, RestaurantsView.tsx:36-41). */
const REST_VALILEHTI_KARTALLE: Record<string, string> = {
  ruokapaikat: 'ravintola', kahvilat: 'kahvila', baarit: 'baari', yokerhot: 'yokerho',
}

/** Nämä eivät ole alaluokkia vaan näkymiä (Suosituimmat-landing / selaa
 *  kaikki), joten niistä ei tule kartalle alasuodatinta. */
const REST_EI_ALALUOKKA: readonly string[] = ['all', 'kaikki', 'suosituimmat']

/** Opas → kartan taso ja kategoria. Saunat, kirpputorit ja museot ovat
 *  kartalla samaa dataa kuin oppaassa (lib/guide-data → /api/activities +
 *  data/secondhand.json). Terassit ovat ravintoladatan kattoterasseja
 *  (9 paikkaa, subCategories ['katto'], type 'baari').
 *  Pubivisoista ja jamit-oppaasta EI ole karttavastinetta: visapaikoille ei
 *  ole kerrosta ja jamit on pelkkiä tapahtumia — niistä kartta avautuu
 *  tapahtumatasolle kuten ennenkin. */
const OPAS_KARTALLE: Record<string, { layers: { events: boolean; restaurants: boolean; activities: boolean }; actCat?: string; restType?: string; restCuisine?: string }> = {
  saunat:            { layers: { events: false, restaurants: false, activities: true }, actCat: 'sauna' },
  kirpputorit:       { layers: { events: false, restaurants: false, activities: true }, actCat: 'kirpputori' },
  'ilmaiset-museot': { layers: { events: false, restaurants: false, activities: true }, actCat: 'museo' },
  terassit:          { layers: { events: false, restaurants: true,  activities: false }, restType: 'baari', restCuisine: 'katto' },
  // Pubivisapaikat ovat kartalla omana opaskategoriana (MapView PUBIVISAT,
  // data/pubivisa-koordinaatit.json) — elävällä listalla ei ole koordinaatteja.
  pubivisat:         { layers: { events: false, restaurants: false, activities: true }, actCat: 'pubivisa' },
  // Jamit on pelkkiä TAPAHTUMIA (oppaassa ei ole paikkoja): kartalle jää
  // tapahtumataso, ja kartta hakee jamit-oppaan tapahtumat itse (opasSlug).
  jamit:             { layers: { events: true,  restaurants: false, activities: false } },
  joulukonsertit:    { layers: { events: true,  restaurants: false, activities: false } },
}

interface EmptyStateProps {
  keyword: string
  activeVibes: string[]
  activeCategories: string[]
  priceFilter: PriceFilter
  dateFilter: DateFilter
  onClear: () => void
  onDateChange: (d: DateFilter) => void
}

// ── Koti: kategoriaruudukon 8 laattaa (design 1-koti.png) ─────────────────
// tint = RGB-tripletti radial-hehkulle — korttien sävyt vaihtelevat tarkoituksella
const HOME_GRID_TILES: { id: string; tint: string }[] = [
  { id: 'keikka',      tint: '255,107,107' },
  { id: 'yoelama',     tint: '175,130,255' },
  { id: 'standup',     tint: '95,217,166'  },
  { id: 'urheilu',     tint: '95,150,255'  },
  { id: 'baari',       tint: '232,192,106' },
  { id: 'underground', tint: '160,160,190' },
  { id: 'teatteri',    tint: '175,130,255' },
  { id: 'taide',       tint: '232,192,106' },
]

function EmptyState({ keyword, activeVibes, activeCategories, priceFilter, dateFilter, onClear, onDateChange }: EmptyStateProps) {
  const { t } = useLanguage()
  const hasFilters = keyword || activeVibes.length > 0 || activeCategories.length > 0 || priceFilter !== 'all'
  const isNarrowDate = dateFilter === 'today' || dateFilter === 'tonight'

  let emoji = '🏙'
  let heading = t('discover.no_events')
  let sub = t('discover.no_events_sub')

  if (keyword) {
    emoji = '🔍'
    heading = `${t('discover.no_results')} "${keyword}"`
    sub = t('discover.no_results_sub')
  } else if (priceFilter === 'free' && isNarrowDate) {
    emoji = '🎁'
    heading = t('discover.no_free_today')
    sub = t('discover.no_free_today_sub')
  } else if (activeVibes.length > 0 || activeCategories.length > 0) {
    emoji = '🎯'
    heading = t('discover.no_filter_match')
    sub = t('discover.no_filter_sub')
  } else if (isNarrowDate) {
    emoji = '📅'
    heading = t('discover.quiet_today')
    sub = t('discover.quiet_sub')
  }

  return (
    <div className="flex flex-col items-center py-24 text-center gap-4">
      <span className="text-5xl">{emoji}</span>
      <div>
        <p className="text-white/50 font-bold text-base">{heading}</p>
        <p className="text-white/25 text-sm mt-1">{sub}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2 mt-1">
        {isNarrowDate && (
          <button
            onClick={() => onDateChange('week')}
            className="text-sm font-bold px-4 py-2 rounded-xl border border-white/10 text-white/50 hover:text-white hover:border-white/25 transition-all"
          >
            {t('discover.expand_week')}
          </button>
        )}
        {hasFilters && (
          <button
            onClick={onClear}
            className="text-sm font-bold px-4 py-2 rounded-xl border border-purple-500/30 text-purple-400/70 hover:text-purple-300 hover:border-purple-500/50 transition-all"
          >
            {t('common.clear_filters')}
          </button>
        )}
      </div>
    </div>
  )
}

// ── Event category helpers ────────────────────────────────
function matchesText(e: Event, pattern: RegExp): boolean {
  return pattern.test([e.title, e.shortDescription, ...e.categories].join(' ').toLowerCase())
}

const isSurprise = (e: Event) => matchesText(e, /sauna|melont|jooga|silent|pop.?up|taikur|sirkus|impro|flash|yömelont|saunavene/)
const isTerrace = (e: Event) => {
  const month = new Date().getMonth() + 1
  if (month < 6 || month > 8) return false
  return matchesText(e, TERRACE_REGEX)
}
function isAlkaaPian(e: Event): boolean {
  const ms = new Date(e.startTime).getTime() - Date.now()
  return ms > 0 && ms < 3 * 60 * 60 * 1000
}

type AppMode = 'discover' | 'idea' | 'map' | 'favorites' | 'restaurants' | 'uutta' | 'suunnitelma'
type ListStyle = 'feed' | 'grid'

interface PreloadedDateRange {
  start: string
  end: string
  events: Event[]
  total: number
}

// Module flag: the tonight seed parses Dates over the whole preloaded array,
// so run it once per page load instead of on every re-render.
let tonightSeeded = false

export default function HomeClient({
  preloadedData,
  initialGuide,
  initialGuideData,
  initialVibes,
  initialHood,
  initialPriceFilter,
  initialMode,
  initialDateFilter,
  initialEvent,
  initialSearch,
  initialSearchSeed,
  initialRestaurantFilter,
  poistunutTapahtuma,
  initialNostot,
  heroAsHeading = true,
  syote = false,
  syoteOdottaaKokoDataa = false,
}: {
  /** "✦ Tulossa" — kärkinostot (lib/nostot), palvelimella haettu joka
   *  renderillä (myös jaetun linkin ja laskeutumissivujen kautta tultaessa),
   *  jotta kortti on etusivunäkymässä heti kun käyttäjä päätyy siihen. */
  initialNostot?: Nosto[]
  /** SEO-sivu (esim. /saunat) avaa saman sovellusnäkymän kuin oppaan
   *  klikkaus etusivulla, mutta data on esiladattu palvelimella jotta
   *  Googlelle lähtevä HTML sisältää listan. Omistajan linjaus 26.8.2026:
   *  hakutuloksesta tuleva laskeutuu samaan näkymään ja voi jatkaa
   *  sovelluksen käyttöä normaalisti. */
  initialGuide?: GuideSlug
  initialGuideData?: GuidePayload
  /** Laskeutumissivu avaa sovelluksen valmiiksi tällä tunnelmasuodattimella
   *  (esim. /tapahtumat/keikka → 'keikka'). Sama tila kuin jos käyttäjä
   *  painaisi tunnelmasirua itse, joten hän voi jatkaa normaalisti: poistaa
   *  suodattimen, vaihtaa päivää tai hakea. */
  initialVibes?: string[]
  /** Kaupunginosasivu (esim. /tapahtumat/kallio) avaa sovelluksen valmiiksi
   *  tällä kaupunginosasuodattimella — sama tila kuin sirun painallus. */
  initialHood?: string | null
  /** Ilmaistapahtumien sivu avaa sovelluksen hintasuodatin päällä. */
  initialPriceFilter?: PriceFilter
  /** Laskeutumissivu voi avata sovelluksen muuhun kuin tapahtumanäkymään —
   *  /uutta-helsingissa avaa 'uutta'-välilehden, joka on sen sovellusvastine. */
  initialMode?: AppMode
  /** Laskeutumissivun päiväikkuna. Kategoriasivut käyttävät 'week':iä eivätkä
   *  oletusta 'today', koska kapealla tunnelmalla (esim. työpaja) yksi päivä on
   *  usein tyhjä ja laskeutuja näkisi tyhjän näkymän. Viikko on jo esiladattu
   *  eikä siitä tule lisäkuormaa. */
  initialDateFilter?: DateFilter
  /** Jaettu tapahtumalinkki (/e/[id]): sovellus avautuu tämän tapahtuman
   *  infopaneeli VALMIIKSI auki, ilman animaatiota, taustalla normaali
   *  etusivu. Kun vastaanottaja sulkee paneelin tai pyyhkäisee taaksepäin,
   *  hän on jo sovelluksessa (useTaaksepain-kerros kuoriutuu ensin).
   *  Aiemmin linkki laskeutui erilliselle sivulle, josta sovellukseen pääsi
   *  vain "← Kaikki tapahtumat" -linkistä (omistaja 28.9.2026). */
  initialEvent?: Event | null
  /** OHJELMASIVU (/ohjelma/[venue], 5.11.2026): sovellus avautuu paikan
   *  hakusana valmiina — sama tila kuin infokortin "Paikan kaikki
   *  tapahtumat" -napista (showVenueEvents). Omistajan linjaus: hakukoneesta
   *  tuleva laskeutuu itse sovellukseen eikä erilliselle listasivulle, jotta
   *  hän jatkaa siitä. Ohjelmallinen hakusana ei kirjaudu hakumittariin. */
  initialSearch?: string
  /** Palvelimella haettu paikan oma lista hakusanalle: näkyy hakutuloksina
   *  heti — myös Googlen näkemässä HTML:ssä — kunnes selaimen 90 pv haku on
   *  valmis, jonka jälkeen sovelluksen oma tulos korvaa sen. Ilman tätä
   *  laskeutuja näkisi pelkän latausmerkin siihen asti (kylmä hakuikkuna on
   *  mitatusti 10–25 s). */
  initialSearchSeed?: Event[]
  /** YÖKERHOSIVU (/yokerhot, 5.11.2026): sovellus avautuu Ravintolat-
   *  välilehden Yökerhot-tyyppiin — sama tila kuin jos käyttäjä napauttaisi
   *  sen itse. Yökerhot ovat paikkoja, eivät tapahtumia, joten Yöelämä-
   *  tapahtumasuodatin oli väärä laskeutumistila (omistaja). Vaatii
   *  initialMode 'restaurants'. */
  initialRestaurantFilter?: { restType: string; subCat: string }
  /** POISTUNUT TAPAHTUMA (/e/<id>, 6.11.2026): kalenteri on poistanut
   *  tapahtuman, jonka jakolinkki tai hakutulos toi kävijän tänne. Ennen
   *  kävijä näki virhesivun ja lähti (mitattu: "Helsingin Joulunavaus",
   *  13 avausta Googlesta). Nyt sovellus avautuu ja kertoo mitä tapahtui;
   *  nimi on viimeisin tunnettu (lib/poistunut-tapahtuma), ja sillä haetaan
   *  (initialSearch) — samanniminen tai synonyymi löytyy usein toisesta
   *  lähteestä. Ilman nimeä etusivu. */
  poistunutTapahtuma?: { nimi: string | null }
  /** Laskeutumissivu tuo OMAN h1:nsä (esim. "Saunat Helsingissä"), joten
   *  sovelluksen koristeellinen kaupunkiotsikko ei saa olla h1 — muuten
   *  jokaisen laskeutumissivun vahvin otsikkosignaali Googlelle olisi sama
   *  sana "HELSINKI" ja 50 sivua näyttäisi keskenään samalta. Mitattu
   *  26.8.2026: /saunat tuotti kaksi h1:tä, joista ensimmäinen oli HELSINKI.
   *  Etusivulla otsikko on aito h1 eikä tähän kosketa. */
  heroAsHeading?: boolean
  /** SYÖTE-ETUSIVU (16.12.2026). Puhelimella (< 768 px) etusivu on isojen
   *  korttien syöte (components/Syote) ja yläosassa on yksi nappirivi: päivä,
   *  lajit, kartta. Nostokortti, lajiruudukko, päivänappirivi, Lista/Kartta-
   *  kytkin ja poimintaruudukko jäävät työpöydälle. Tosi vain varsinaisella
   *  etusivulla (HomeShell); laskeutumissivut ovat ennallaan.
   *  Erottelu on CSS:llä (md:), ei JavaScriptillä: palvelin ei tiedä ruudun
   *  leveyttä, ja eri puu palvelimella ja selaimessa olisi hydraatiovirhe. */
  syote?: boolean
  /** Jaetun tapahtumalinkin sivu: siemen on pelkkä LinkedEvents-siemen, joten
   *  syöte näyttää korttien paikat, kunnes koko data on tullut (ks. HomeShell). */
  syoteOdottaaKokoDataa?: boolean
  preloadedData: {
    today: PreloadedDateRange
    tomorrow: PreloadedDateRange
    weekend: PreloadedDateRange
    week: PreloadedDateRange
    /** Palvelimen kello esirenderöinnin hetkellä (ms). Ensimmäisen renderin
     *  "nyt" sekä palvelimella että selaimessa — ks. nowTs. */
    luotu?: number
  }
}) {
  // Pre-seed in-memory cache for today/tomorrow/weekend/week.
  // Guard: compare server-computed dates (UTC on Vercel) with client local dates.
  // If they mismatch (Helsinki midnight–3 AM window, UTC+3 vs UTC), skip that filter —
  // it falls through to the normal two-phase fetch automatically.
  // Seeds are marked STALE on purpose: they are a LinkedEvents-only slice (and
  // the upstream feed is flaky), so the full 40-source fan-out must always
  // revalidate in the background. A "fresh" seed used to skip that entirely,
  // leaving users stuck on partial data with no freshness badge and no way
  // to tell anything was missing.
  for (const [filter, data] of [
    ['today',    preloadedData.today],
    ['tomorrow', preloadedData.tomorrow],
    ['weekend',  preloadedData.weekend],
    ['week',     preloadedData.week],
  ] as [DateFilter, PreloadedDateRange][]) {
    if (data.events.length === 0) continue
    const localRange = getDateRange(filter)
    if (localRange.start === data.start && localRange.end === data.end) {
      preloadEventsCache(
        new URLSearchParams({ start: data.start, end: data.end, page: '1', municipality: 'helsinki' }).toString(),
        data.events,
        data.total,
        // eslint-disable-next-line react-hooks/purity -- tahmean cache-siemenen aikaleima lasketaan tarkoituksella renderissä ennen ekaa paintia
        Date.now() - 6 * 60 * 1000,
      )
    }
  }
  // Seed 'tonight' from today's preloaded data — same day filtered by the 17:00
  // cutoff, so the evening default paints instantly. Seeded deliberately stale:
  // the full 40-source fan-out revalidates in the background right away, since
  // the preloaded set is LinkedEvents-only and misses the nightlife long tail.
  // Client-only + once per load: avoids per-render Date parsing and keeps the
  // server-side module cache untouched.
  if (typeof window !== 'undefined' && !tonightSeeded && preloadedData.today.events.length > 0) {
    // eslint-disable-next-line react-hooks/globals -- "kerran per lataus" -vahti: refiä ei saa kirjoittaa renderissä ja efekti ehtisi ekan paintin jälkeen
    tonightSeeded = true
    const tonightRange = getDateRange('tonight')
    if (tonightRange.startAfter && tonightRange.start === preloadedData.today.start && tonightRange.end === preloadedData.today.end) {
      const cutoff = new Date(tonightRange.startAfter).getTime()
      const tonightEvents = preloadedData.today.events.filter(e => new Date(e.startTime).getTime() >= cutoff)
      if (tonightEvents.length > 0) {
        const tonightParams = new URLSearchParams({ start: tonightRange.start, end: tonightRange.end, page: '1', municipality: 'helsinki' })
        tonightParams.set('startAfter', tonightRange.startAfter)
        // eslint-disable-next-line react-hooks/purity -- tahmean cache-siemenen aikaleima lasketaan tarkoituksella renderissä ennen ekaa paintia
        preloadEventsCache(tonightParams.toString(), tonightEvents, tonightEvents.length, Date.now() - 6 * 60 * 1000)
      }
    }
  }
  const { lang, t } = useLanguage()
  const { favorites, count: favCount } = useFavorites()
  const [mode, setMode] = useState<AppMode>(initialMode ?? 'discover')
  // Kartta/Suosikit ovat "toisen tason" sivuja (yläpalkin pyöreät napit) —
  // ‹-paluunappi palaa sivulle jolta tultiin
  const [pageBack, setPageBack] = useState<AppMode>('discover')
  const [dateFilter, setDateFilter] = useState<DateFilter>(initialDateFilter ?? 'today')
  // Päivärivin rullaus. Laskeutumissivu voi avata muun kuin ensimmäisen päivän
  // (esim. /tapahtumat/keikka → 'week'), ja rivi on kapealla ruudulla leveämpi
  // kuin näkymä: mitattu 26.8.2026 iPhone-leveydellä rivi 712 px, näkymä 420 px,
  // joten valittu "Viikko" jäi oikealle näkymättömiin. Laskeutuja näki rivin
  // jossa MIKÄÄN ei ollut valittuna — se näyttää rikkinäiseltä, vaikka suodatin
  // oli päällä. Rullataan valittu näkyviin kerran mountissa; käyttäjän omat
  // valinnat eivät rullaa riviä, koska hän näkee jo painamansa sirun.
  const dateStripRef = useRef<HTMLDivElement | null>(null)
  // Mobiilin päivächippirivi (HANDOFF-mobiili §2): aktiivinen chip keskelle
  // näkyviin samalla säännöllä kuin työpöydän pilleririvi (efekti alla,
  // customDaten määrittelyn jälkeen).
  const mobiiliChipitRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!initialDateFilter || initialDateFilter === 'today') return
    const strip = dateStripRef.current
    const active = strip?.querySelector<HTMLElement>('[data-active-date="1"]')
    if (!strip || !active) return
    // Suora scrollLeft eikä scrollIntoView: jälkimmäinen rullaisi myös sivua.
    strip.scrollLeft = Math.max(0, active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2)
  }, [initialDateFilter])
  const [municipality, setMunicipality] = useState('helsinki')
  const [activeCategories, setActiveCategories] = useState<string[]>([])
  const [activeVibes, setActiveVibes] = useState<string[]>(initialVibes ?? [])
  const [keyword, setKeyword] = useState(initialSearch ?? '')
  // VIIVÄSTETTY HAKUSANA (4.11.2026): hakukenttä saa keywordin heti, kaikki
  // muu (suodatus, järjestely, ehdotukset, näkymän valinta) lukee hakua.
  // React piirtää näppäinpainalluksen ensin ja laskee raskaan osan perässä
  // keskeytettävästi, joten kirjaimet eivät pätki vaikka 90 pv aineisto
  // (n. 6 800 tapahtumaa) on muistissa. Mitattu ennen: 70–100 ms per merkki.
  const haku = useDeferredValue(keyword)
  /** Koodista asetettu hakusana (paikan tapahtumat), ei käyttäjän
   *  näppäimistöltä — ks. hakumittauksen efekti alla. Talletetaan ARVO eikä
   *  pelkkä lippu: jos hakusanaksi asetetaan se mikä siellä jo on, React ei
   *  muuta tilaa eikä efekti aja, ja pelkkä lippu jäisi päälle syömään
   *  käyttäjän SEURAAVAN oikean haun. Näin käy tavallisella polulla, jossa
   *  käyttäjä kirjoittaa paikan nimen ja napauttaa hakuehdotusten paikkariviä. */
  // Ohjelmasivun alkuhaku (initialSearch) on ohjelmallinen samalla tavalla.
  const alkuHaku = initialSearch?.trim() ?? ''
  const ohjelmallinenHaku = useRef<string | null>(alkuHaku || null)
  // Poistuneen tapahtuman ilmoituksen sulkeminen (✕). Alkuarvo sama
  // palvelimella ja selaimessa → ei hydraatioeroa.
  const [poistoIlmoitusSuljettu, setPoistoIlmoitusSuljettu] = useState(false)
  // 90 pv hakuikkuna aukeaa vasta 2 merkistä: yksi merkki osuu lähes
  // kaikkeen (mitattu 6.9.2026: "k" = 4875/4975 tapahtumaa) eikä kukaan
  // hae yhdellä kirjaimella — kylmä 90 pv haku maksaa 25 s ja 5,3 Mt.
  // Alle kynnyksen hakusana suodattaa valittua päiväikkunaa normaalisti.
  const hakuIkkuna = haku.trim().length >= 2

  // Haku mitataan VASTA kun kirjoittaminen loppuu. Jokaisen näppäimen
  // kirjaaminen tuottaisi roskaa ("k", "ke", "kei", "keik"…) ja kymmenkertaisen
  // datamäärän. Alle kolmen merkin hakuja ei kirjata lainkaan — ne eivät kerro
  // mitään siitä mitä ihmiset etsivät.
  //
  // OHJELMALLINEN HAKU EI OLE HAKU. showVenueEvents asettaa hakusanaksi paikan
  // nimen, jotta lista rajautuu — käyttäjä ei kirjoittanut mitään. Ennen
  // 13.9.2026 nämä kirjautuivat "Haku"-mittariin paikannimin, ja kun
  // "Paikan kaikki tapahtumat" nousi infokortin päänapiksi, niitä olisi tullut
  // selvästi enemmän. Mittari kertoo nyt vain siitä mitä ihmiset oikeasti
  // hakevat; siirtymällä on oma tyyppinsä (venue_events).
  useEffect(() => {
    const ohjelmallinen = ohjelmallinenHaku.current
    ohjelmallinenHaku.current = null
    const kw = haku.trim()
    // alkuHaku myös suoraan: kehitystilan kaksoisajo (StrictMode) kuluttaa
    // refin ensimmäisellä kierroksella, eikä laskeutumissivun hakusana saa
    // silti kirjautua hakuna.
    if (kw === ohjelmallinen || (alkuHaku && kw === alkuHaku) || kw.length < 3) return
    const t = setTimeout(() => track('search', { label: kw.slice(0, 60) }), 1200)
    return () => clearTimeout(t)
  }, [haku, alkuHaku])

  // Taustalta paluun tuoreutus: iOS palauttaa kotivalikkosovelluksen nukkuvan
  // istunnon muistista ILMAN sivulatausta, joten sekä sovelluskoodi että
  // tapahtumadata voivat olla päiviä vanhoja (omistajan havainto 6.9.2026:
  // alapalkin korjaus ei näkynyt asennetussa sovelluksessa). Yli 6 h tauon
  // jälkeen ladataan puhtaalta pöydältä — suunnitelma ja suosikit säilyvät
  // localStoragessa, ja niin pitkän tauon jälkeen sisältökin on vanhentunut.
  useEffect(() => {
    const RAJA_MS = 6 * 60 * 60 * 1000
    let piilotettu = 0
    const tarkista = () => {
      if (piilotettu && Date.now() - piilotettu > RAJA_MS) window.location.reload()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') piilotettu = Date.now()
      else tarkista()
    }
    // pageshow persisted kattaa bfcache-palautuksen selaimessa
    const onPageshow = (e: PageTransitionEvent) => { if (e.persisted) tarkista() }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pageshow', onPageshow)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onPageshow)
    }
  }, [])
  const [listStyle, setListStyle] = useState<ListStyle>('feed')
  const [priceFilter, setPriceFilter] = useState<PriceFilter>(initialPriceFilter ?? 'all')
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(initialEvent ?? null)
  // Kategoriaruudukon otsikon elementti: tapahtumasivulla (/e/) pelkkä teksti,
  // muualla h2. Peruste ruudukon kohdalla.
  const GridOtsikko = initialEvent ? 'div' : 'h2'
  // Kartan kevyt rivi (kuukausipaketti ilman kuvauksia) täydennetään paneeliin
  // avattaessa — ks. lib/tapahtumat-kevyt ja hooks/useTaydennettyTapahtuma.
  const { event: paneelinTapahtuma, kuvausLatautuu } = useTaydennettyTapahtuma(selectedEvent, municipality)
  // Jaetun linkin avaus mitataan omana pintanaan — kertoo kuinka moni jaettu
  // tapahtuma oikeasti avataan (vrt. grid/picks/search alla).
  useEffect(() => {
    if (initialEvent) track('event_open', { surface: 'share', eventId: initialEvent.id, label: initialEvent.title, meta: initialEvent.categories?.[0] })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- vain kerran sivun avauksessa
  }, [])

  // Tapahtuman avaus mitataan PINNAN mukaan: sama tapahtuma voi aueta
  // ruudukosta, poiminnoista, hausta, herosta, kartalta, Ideasta, oppaasta tai
  // paikan listalta. Pelkkä "avattiin" ei kertoisi mikä osio tuottaa
  // klikkaukset — juuri se on se tieto jota tässä haetaan.
  //
  // useMemo eikä uusi funktio joka renderillä: lapsikomponentit saavat pysyvän
  // viitteen, joten mittaus ei aiheuta ylimääräisiä uudelleenrenderöintejä.
  const avaa = useMemo(() => {
    const tee = (surface: string) => (e: Event) => {
      track('event_open', { surface, eventId: e.id, label: e.title, meta: e.categories?.[0] })
      // Asennuskehote saa tulla vasta, kun kävijä on itse avannut tapahtuman
      // (lib/install kehotteenAika). Jaetun linkin valmiiksi avaama kortti ei laske.
      merkitseTapahtumaAvattu()
      setSelectedEvent(e)
    }
    return {
      grid: tee('grid'), picks: tee('picks'), search: tee('search'), hero: tee('hero'),
      map: tee('map'), idea: tee('idea'), guide: tee('guide'), venue: tee('venue'),
      eitieda: tee('eitieda'), plan: tee('plan'), promo: tee('promo'), feed: tee('feed'),
    }
  }, [])
  const [showFilters, setShowFilters] = useState(false)
  // Alavalikon korostus seuraa laskeutumistilaa: Ravintolat- tai Uutta-
  // välilehteen avautuva sivu korostaa sen välilehden, ei Tapahtumia.
  const [mobileTab, setMobileTab] = useState<'discover' | 'idea' | 'map' | 'favorites' | 'restaurants' | 'uutta' | 'suunnitelma'>(
    initialMode === 'restaurants' || initialMode === 'uutta' ? initialMode : 'discover',
  )
  const [customDate, setCustomDate] = useState('')
  const [customDateEnd, setCustomDateEnd] = useState('')
  // Mobiilin päivächipit (HANDOFF-mobiili §2): aktiivinen chip näkyviin joka
  // vaihdolla — rivi on vaakavieritettävä, ja "Viikonloppu" jäi aiemmin
  // ruudun ulkopuolelle (omistaja 31.8.2026). Vain kun rivi on renderöity
  // (alle 768 px); työpöydällä ref on null.
  useEffect(() => {
    const strip = mobiiliChipitRef.current
    const active = strip?.querySelector<HTMLElement>('[data-active-date="1"]')
    if (!strip || !active) return
    strip.scrollLeft = Math.max(0, active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2)
  }, [dateFilter, customDate])
  const [showEiTieda, setShowEiTieda] = useState(false)
  const [eiTiedaMode, setEiTiedaMode] = useState<EiTiedaMode>('general')
  const [showJarjestajaForm, setShowJarjestajaForm] = useState(false)
  const [showVibePanel, setShowVibePanel] = useState(false)
  // Syöte-etusivun yläosa: päivävalikko, haun avaus suurennuslasista ja
  // yläosan liuku piiloon alaspäin selatessa (omistaja 16.12.2026: napit
  // "häiritsevät myös kun scrollaa feediä"). Ylöspäin selaus tuo sen takaisin.
  const [paivaSheet, setPaivaSheet] = useState(false)
  const [hakuAuki, setHakuAuki] = useState(false)
  const [ylaPiilossa, setYlaPiilossa] = useState(false)
  useEffect(() => {
    if (!syote) return
    let viime = window.scrollY
    let odottaa = false
    const onScroll = () => {
      if (odottaa) return
      odottaa = true
      requestAnimationFrame(() => {
        odottaa = false
        const y = window.scrollY
        const d = y - viime
        if (y < 80) setYlaPiilossa(false)
        else if (d > 14) setYlaPiilossa(true)
        else if (d < -14) setYlaPiilossa(false)
        if (Math.abs(d) > 14 || y < 80) viime = y
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [syote])
  useEffect(() => {
    if (hakuAuki) document.querySelector<HTMLInputElement>('#mobiilihaku input')?.focus()
  }, [hakuAuki])
  // Mobiilin bottom sheetit (HANDOFF-mobiili §1, §2, §9): ⋯-valikko,
  // Kaupunginosat, Oppaat. Työpöydällä samat toiminnot ovat pudotusvalikoina.
  const [sheet, setSheet] = useState<'more' | 'hoods' | 'guides' | 'install' | null>(null)
  // Alanavin Suunnitelma-merkki (§4): askelten määrä suoraan varastosta.
  const suunnitelmaAskeleita = useSyncExternalStore(tilaaSuunnitelma, lueSuunnitelmaMaara, nolla)
  const kieli = useLanguageSwitch()
  const asennus = useInstallAction()
  // Kaupunginosavalikko etusivulla — footerin linkkilista siirrettiin tänne
  // näkyville (omistaja: "tuolta alhaalta pienellä kukaan ei käytä niitä")
  const [showHoodMenu, setShowHoodMenu] = useState(false)
  // Kaupunginosasuodatin: valinta EI vie erilliselle sivulle vaan suodattaa
  // tapahtumat tässä näkymässä ("Tapahtumat Kalliossa") — omistajan linjaus.
  const [hoodFilter, setHoodFilter] = useState<string | null>(initialHood ?? null)
  // Oppaat-valikko: vertikaalisivut (Saunat, Terassit…) eivät ansaitse omia
  // välilehtiä mutta footerissa niitä ei kukaan nähnyt — pilleri kategorioiden
  // alla on niiden koti.
  const [showGuideMenu, setShowGuideMenu] = useState(false)
  // Avoinna oleva opas ETUSIVUN SISÄLLÄ (omistaja 25.8.: oppaat eivät saa
  // viedä pois etusivunäkymästä — sama linjaus kuin kaupunginosilla).
  const [guideView, setGuideView] = useState<GuideSlug | null>(initialGuide ?? null)
  // Koti: avoinna oleva kategoria (ruudukko/aihepiirit) — null = etusivu
  const [koCat, setKoCat] = useState<string | null>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  // Hakuruudukon renderöintiraja: ilman rajaa lyhyt hakusana mounttasi
  // tuhansia PosterCardeja kerralla (mitattu 6.9.2026: "ke" = 2685 korttia,
  // ~70 000 DOM-solmua "k":lla) ja jokainen näppäinpainallus diffasi koko
  // ruudukon — se oli haun jumin pääsyy. Sentinel kasvattaa rajaa
  // vieritettäessä; tuloslaskuri näyttää silti koko osumamäärän.
  const NAYTTO_ERA = 40
  const [nayttoRaja, setNayttoRaja] = useState(NAYTTO_ERA)
  /** Avattu festivaalisarja (SarjaKortti): ruudukko näyttää sen näytökset
   *  yksittäin. Oma tila eikä hakusana — hakusana vaihtaisi 90 pv pikahakuun,
   *  jossa lippu.fi-lähdettä ei ole (HCF: 0 tulosta, mitattu 23.9.2026). */
  const [avattuSarja, setAvattuSarja] = useState<Sarjaryhma | null>(null)
  const avaaSarja = useCallback((r: Sarjaryhma) => { setAvattuSarja(r); window.scrollTo({ top: 0, behavior: 'smooth' }) }, [])
  // Sarja sulkeutuu kun päivä, kategoria tai hakusana vaihtuu — muuten vanha
  // lista jäisi näkyviin väärän valinnan alle.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- nollaus valinnan vaihtuessa; ei kaskadia (yksi setState, riippuu vain syötteistä)
  useEffect(() => { setAvattuSarja(null) }, [dateFilter, customDate, koCat, haku])
  // Kategorian avaus/vaihto vie aina listan alkuun — muuten näkymä jää
  // etusivun scrollikohtaan ja lista aukeaa "puolesta välistä"
  useEffect(() => {
    if (koCat || guideView) window.scrollTo(0, 0)
  }, [koCat, guideView])

  // Välilehden vaihto (Tapahtumat → Idea/Ravintolat/Uutta/Kartta/Suosikit)
  // vie näkymän alkuun. Näkymät vaihtuvat samalla sivulla, joten ilman tätä
  // selaimen vierityskohta säilyy ja uusi välilehti aukeaa keskeltä tai
  // alalaidasta — mitattu mobiililla 25.8.2026.
  // prevMode-vertailu: EI scrollata mountissa, jottei selaimen palauttama
  // paluuvieritys (back-navigointi) mene rikki.
  const prevModeRef = useRef(mode)
  useEffect(() => {
    if (prevModeRef.current === mode) return
    prevModeRef.current = mode
    window.scrollTo(0, 0)
  }, [mode])

  // (Poistettu käyttämätön isEvening-tila 5.9.2026: sitä ei lukenut mikään,
  // ja se luki LAITTEEN kelloa — jos iltapainotus palaa, tunti on luettava
  // helsinkiNow():sta.)


  // ── Unified search: lazy-load activities + restaurants on first keystroke ──
  const [allActivities, setAllActivities] = useState<Activity[]>([])
  const [allRestaurants, setAllRestaurants] = useState<Restaurant[]>([])
  const searchDataLoaded = useRef(false)

  useEffect(() => {
    if (!hakuIkkuna || searchDataLoaded.current) return
    searchDataLoaded.current = true
    fetch('/api/activities').then(r => r.json()).then(d => setAllActivities(d?.activities ?? [])).catch(() => {})
    fetch('/api/restaurants').then(r => r.json()).then(d => setAllRestaurants(d?.restaurants ?? [])).catch(() => {})
  }, [haku])



  // "Paikan kaikki tapahtumat" — käytetään sekä tapahtumakortista että haun
  // keikkapaikkariviltä. KAIKKI TULEVAT: hakusana avaa 90 pv hakuikkunan
  // (useEvents: hakuIkkuna → 'search'), joten erillistä ikkunanvaihtoa EI
  // tehdä. Aiempi setDateFilter('month') ei vaikuttanut venue-näkymään
  // lainkaan (hakusana ohitti sen) mutta JÄI PÄÄLLE hakukentän tyhjennyksen
  // jälkeen: kategoria näytti kuukauden tapahtumia ja mobiilivalikko väitti
  // "Tänään" (omistajan havainto 6.9.2026). Käyttäjän oma päivävalinta
  // säilyy nyt koskemattomana.
  const showVenueEvents = useCallback((name: string) => {
    ohjelmallinenHaku.current = name.trim()
    setSelectedEvent(null)
    setHoodFilter(null)
    setKeyword(name)
    setActiveVibes([])
    setActiveCategories([])
    setPriceFilter('all')
    setMode('discover')
    setMobileTab('discover')
    setKoCat(null)
    window.scrollTo(0, 0)
  }, [])


  // Ravintolaosion valinta talteen, jotta kartta voi avautua samaan tilaan.
  // RestaurantsView raportoi tämän ylös (onSuodatinMuutos) — tila on siellä
  // sisäistä, eikä sitä nosteta kokonaan tänne turhaan.
  // Oppaan tapahtuma-id:t kartalle. GuideInlineView raportoi ne kun lista on
  // ladattu; kartta näyttää täsmälleen samat tapahtumat (id-liitos), koska
  // pelkkä sanaportti osuu liian laajasti (terassiportti myös "puisto"/"ranta").
  // Laskeutumissivu (initialRestaurantFilter) avaa suoraan tietyn tyypin.
  const [restSuodatin, setRestSuodatin] = useState<{ restType: string; subCat: string }>(initialRestaurantFilter ?? { restType: 'ruokapaikat', subCat: 'all' })

  const [jumpToRestaurant, setJumpToRestaurant] = useState<{ id: string } | undefined>()

  const handleSelectRestaurant = useCallback((id: string) => {
    setKeyword('')
    setMode('restaurants')
    setMobileTab('restaurants')
    setJumpToRestaurant({ id })
  }, [])

  const [mapTarget, setMapTarget] = useState<{ lat: number; lon: number; name: string; type?: 'event' | 'restaurant' | 'activity' } | null>(null)
  const [pushEnabled, setPushEnabled] = useState(false)
  const geo = useGeolocation() // korttien etäisyyslaskuun (jos sijainti jo sallittu)

  // SSR-SIEMEN (4.11.2026, CLS/LCP): ensimmäinen renderi piirtää esiladatun
  // ikkunan suoraan propsista — palvelimella JA selaimessa — jotta HTML
  // sisältää noston, heron ja ruudukon valmiina eikä hydraatio siirrä mitään.
  // Välimuistin siemennys (yllä) tarkistaa päivän; tämä EI tarkista tahallaan:
  // palvelimen ja selaimen ensimmäisen renderin on oltava identtiset myös
  // keskiyön ympärillä (vanhentunut lista vaihtuu mountin haussa). Ikkuna on
  // sama kuin useEventsin dateFilter mountissa (alla).
  const alkuIkkuna: DateFilter | null = initialMode === 'map' ? null : initialMode === 'idea' ? 'today' : (initialDateFilter ?? 'today')
  const alkuData = alkuIkkuna === 'today' || alkuIkkuna === 'tomorrow' || alkuIkkuna === 'weekend' || alkuIkkuna === 'week' ? preloadedData[alkuIkkuna] : null
  // Ohjelmasivu avautuu HAKUIKKUNAAN (initialSearch), ei päiväikkunaan:
  // päivän siemen olisi väärän ikkunan dataa, ja hakutilan siemen on
  // initialSearchSeed (ks. siemennetyt alla).
  const alkuSiemen = !initialSearch && alkuData && alkuData.events.length > 0 ? { events: alkuData.events, total: alkuData.total } : null

  const { events: rawEvents, loading, fetchingFull, osittainen: osittainenHaku, vaihtumassa, error, hasMore, generatedAt, sources, loadMore, lataaLoputSivut } = useEvents({
    // Idea-näkymä on aina "tänään" — ei riipu Discoverin päivävalinnasta (muuten
    // esim. "Huomenna" tyhjentäisi Idea-deckin tapahtumat). Ei muuta tallennettua
    // dateFilteriä, joten Discoveriin palatessa käyttäjän valinta säilyy.
    // HAKU IRTI PÄIVÄVALINNASTA (omistaja 25.8.2026): hakusana katsoo 90 pv
    // eteenpäin, jotta artistin kaikki tulevat keikat löytyvät. Muuttaa VAIN
    // haun aikaikkunan — käyttäjän oma päivävalinta säilyy tilassa ja palaa
    // voimaan heti kun hakukenttä tyhjennetään.
    dateFilter: mode === 'map' ? 'month' : mode === 'idea' ? 'today' : hakuIkkuna ? 'search' : dateFilter,
    customDate, customDateEnd, keyword: haku, municipality, activeCategories, bbox: '',
    nearbyCoords: null,
    alkuSiemen,
  })

  // Tapahtumien OMA sisältö (otsikko, kuvaus) tulee lähteistä suomeksi, eikä
  // englanninkielistä vastinetta ole olemassa — mitattu LinkedEventsista, vain
  // 6 %:lla on name.en. Käännös tehdään siis itse ja välimuistitetaan.
  // Suomeksi tämä palauttaa listan koskemattomana. Kytkentä on tässä, koska
  // KAIKKI näkymät (kortit, kartta, Idea, infopaneeli) saavat tapahtumansa
  // tämän saman listan kautta.
  // KÄÄNNÖS VAIN NÄKYVILLE HAKUTULOKSILLE (omistaja 4.11.2026). Hakutilassa
  // lista on koko 90 pv ikkuna; käännettäväksi annetaan vain ruudulla oleva
  // viipale (discoverEvents.slice(0, nayttoRaja)), joka tiedetään vasta kun
  // suodatus on laskettu käännetystä listasta — siksi tila + effekti, yksi
  // ylimääräinen renderöinti. Muissa näkymissä kuten ennen (koko ikkuna),
  // koska etusivun nostot ja rivit lukevat listaa muualtakin kuin ruudukosta.
  const [kaannettavat, setKaannettavat] = useState<string | null>(null)
  // Haku kesken: ensimmäinen sivu lataa tai sivut 2…N ovat vielä tulossa.
  // Tyhjä tila odottaa tätä (ks. EmptyState alempana).
  const hakuKesken = hakuIkkuna && !error && (loading || fetchingFull || hasMore)
  // Syötteen aikaväli (päivävalikon kuukausinappi): kaikki sivut ladataan, ja
  // näkymä on osittainen, kunnes ne ovat tulleet (ks. effekti alempana).
  const syotteenVali = syote && dateFilter === 'range' && !hakuIkkuna && mode !== 'map' && mode !== 'idea'
  const osittainen = osittainenHaku || (syotteenVali && !error && (hasMore || fetchingFull))
  // Tapahtumamäärää ei näytetä, kun lista on vajaa TAI vielä edellisen
  // päivävalinnan lista (hooks/useEvents vaihtumassa): luku olisi väärä.
  const lukuOdottaa = osittainen || vaihtumassa
  // Kuukauden poiminnat tehdään koko kuukaudesta. Jos ensimmäiset 10 päivää
  // näytettäisiin heti, kärkikortit vaihtuisivat pari sekuntia myöhemmin, kun
  // loput sivut saapuvat (mitattu: ensimmäinen kortti 8.1. → 23.1.). Siksi
  // odotetaan koko dataa enintään 3 s luurankona; sen jälkeen näytetään se,
  // mitä on (kylmä palvelin voi rakentaa sivuja 6–16 s).
  const valiAvain = syotteenVali ? `${customDate}|${customDateEnd}` : ''
  const [valiOdotettu, setValiOdotettu] = useState('')
  useEffect(() => {
    if (!valiAvain) return
    const ajastin = setTimeout(() => setValiOdotettu(valiAvain), 3000)
    return () => clearTimeout(ajastin)
  }, [valiAvain])
  const valiOdottaa = syotteenVali && osittainen && valiOdotettu !== valiAvain
  // OHJELMASIVUN SIEMEN (initialSearchSeed): paikan palvelimella haettu
  // lista täydentää hakutuloksia kunnes haku on valmis. Yhdistetään id:llä,
  // joten jo saapuneet samat rivit eivät tuplaannu; haun valmistuttua siemen
  // putoaa pois ja sovelluksen oma tulos jää — sama lopputila kuin "Paikan
  // kaikki tapahtumat" -napin jälkeen. Vain alkuperäiselle hakusanalle: kun
  // käyttäjä muuttaa hakua, paikan lista ei saa jäädä sotkemaan tuloksia.
  // Palvelimella ja selaimen ensimmäisessä renderissä tila on sama (haku
  // kesken, ei rivejä), joten HTML sisältää paikan kortit ilman hydraatioeroa.
  //
  // HAUN AIKANA NÄYTETÄÄN PELKKÄ SIEMEN (3.12.2026). Aiemmin keskeneräisen
  // haun rivit yhdistettiin siemeneen sitä mukaa kuin sivuja saapui: sama
  // keikka näkyi hetken kahtena korttina eri lähteistä (Tavastia: paikan oma
  // "Blues Pills & Graveyard Tour 2026" ja kalenterin "Blues Pills,
  // Graveyard"), lista kävi 29 → 35 → 29 ja kortit hyppivät. Nyt paikan oma
  // lista pysyy paikallaan ja vaihtuu kerran, kun koko haku on valmis.
  const siemennetyt = useMemo(() => {
    if (!initialSearchSeed?.length || !hakuKesken || haku.trim() !== alkuHaku) return rawEvents
    return initialSearchSeed
  }, [rawEvents, initialSearchSeed, hakuKesken, haku, alkuHaku])
  const events = useTranslatedEvents(siemennetyt, lang, hakuIkkuna ? (kaannettavat ?? '') : null)

  const localSearchHits = useMemo(() => {
    if (!haku || haku.length < 2) return { venues: [], activities: [], restaurants: [] }
    const kw = haku.toLowerCase()
    // Hakuehdotusten omat lyhytmuodot kolmelle luokalle: cat.*-avaimet ovat
    // kartan/oppaiden yhteinen kategoriasanasto ('Näköalapaikka', 'Tori & halli',
    // 'Muu'), mutta hakurivi on aina käyttänyt tiiviimpiä muotoja. Omat avaimet
    // pitävät molemmat ennallaan.
    const ACT_LABEL: Record<string, string> = {
      sauna: `🧖 ${t('cat.sauna')}`, museo: `🏛 ${t('cat.museo')}`, nahtavyys: `🌄 ${t('cat.nahtavyys')}`,
      galleria: `🖼 ${t('cat.galleria')}`, nakopaikka: `🔭 ${t('search.act_nakopaikka')}`, uimaranta: `🏖 ${t('cat.uimaranta')}`,
      puisto: `🌳 ${t('cat.puisto')}`, markkina: `🛍 ${t('search.act_markkina')}`, urheilu: `⚽ ${t('cat.urheilu')}`, muu: `✨ ${t('search.act_muu')}`,
    }
    const REST_EMOJI: Record<string, string> = {
      ravintola: '🍽', kahvila: '☕', baari: '🍺', pikaruoka: '🍟', muu: '🍴',
    }
    // TAPAHTUMAPAIKAT: paikan nimen kirjoittaminen tarjoaa suoraan "selaa
    // paikan tapahtumia" (omistaja: ravintolaehdotus vei Bar Loosen kortille
    // eikä keikkoja päässyt katsomaan). Osumat ladatuista tapahtumista +
    // ohjelmasivullisista keikkapaikoista.
    const venueCounts = new Map<string, number>()
    for (const e of events) {
      const n = e.location?.name?.trim()
      if (n && n.toLowerCase().includes(kw)) venueCounts.set(n, (venueCounts.get(n) ?? 0) + 1)
    }
    // Tunnetut keikkapaikat myös ILMAN ladattuja tapahtumia: "tänään"-ikkuna
    // ei sisällä Bar Loosen torstain keikkaa, mutta rivin valinta avaa
    // kuukauden ikkunan jossa ne ovat (mitattu: ehdotus puuttui kokonaan).
    for (const v of [...VENUE_PAGES, ...HELSINKI_NIGHTCLUBS]) {
      if (v.name.toLowerCase().includes(kw) && ![...venueCounts.keys()].some((n) => n.toLowerCase() === v.name.toLowerCase())) {
        venueCounts.set(v.name, 0)
      }
    }
    const venues = [...venueCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => ({ id: name, name, sub: count > 0 ? `📅 ${count} ${t('discover.events_count')}` : t('search.venue_events') }))
    return {
      venues,
      activities: allActivities
        .filter(a => a.name.toLowerCase().includes(kw) || a.description?.toLowerCase().includes(kw))
        .slice(0, 4)
        .map(a => ({ id: a.id, name: a.name, sub: ACT_LABEL[a.category] ?? '✨' })),
      restaurants: allRestaurants
        .filter(r =>
          r.name.toLowerCase().includes(kw) ||
          r.description?.toLowerCase().includes(kw) ||
          r.cuisines?.some(c => c.toLowerCase().includes(kw))
        )
        .slice(0, 4)
        // description on Googlen/OSM:n raakateksti (usein suomeksi) — jätetään
        // sellaisenaan; vain PUUTTUVAN tilalle tulee käännetty tyyppinimi,
        // ei raakaa tunnistetta ('yokerho').
        .map(r => ({ id: r.id, name: r.name, sub: `${REST_EMOJI[r.type] ?? '🍴'} ${r.description || t(`rest.type.${r.type}`)}` })),
    }
  }, [haku, allActivities, allRestaurants, events, t])

  const handleRangeChange = useCallback((start: string, end: string) => {
    setCustomDate(start)
    setCustomDateEnd(end)
    setDateFilter(start ? 'range' : 'today')
  }, [])

  // (Infinite scroll -observer siirretty discoverEvents-määrittelyn jälkeen:
  // se kasvattaa nyt myös renderöintirajaa, joka riippuu osumamäärästä.)

  const handleVibeToggle = useCallback((id: string) => {
    if (id === 'kaikki') {
      // Toggle: if already active → back to default picks grid, else → list of all events
      setActiveVibes((prev) => prev.includes('kaikki') ? [] : ['kaikki'])
      return
    }
    // Selecting a specific vibe deselects 'kaikki'
    setActiveVibes((prev) => {
      const without = prev.filter((v) => v !== 'kaikki')
      const paalle = !without.includes(id)
      // Vain PÄÄLLE kytkeminen mitataan. Pois kytkeminen ei kerro
      // kiinnostuksesta, ja molemmat samana lukuna tekisi luvusta hyödyttömän.
      if (paalle) track('category', { label: id })
      return paalle ? [...without, id] : without.filter((v) => v !== id)
    })
    // Map "ilmainen" vibe to price filter
    if (id === 'ilmainen') {
      setPriceFilter((p) => p === 'free' ? 'all' : 'free')
    }
  }, [])

  const handleCategoryToggle = useCallback((id: string) => {
    setActiveCategories((prev) => prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id])
  }, [])

  const clearFilters = useCallback(() => {
    // Hakusana säilyy, kun jokin MUU suodatin on päällä: tyhjän tilan
    // "Tyhjennä suodattimet" pyyhki myös haun, joten ilmaiset-laskeutumis-
    // sivulla (hinta "ilmainen" valmiiksi päällä) haun tuloksia ei saanut
    // koskaan näkyviin (omistaja 4.11.2026). Pelkkä hakusana tyhjenee kuten
    // ennen — silloin se on ainoa suodatin.
    const muitaSuodattimia = activeVibes.some((v) => v !== 'kaikki') || activeCategories.length > 0
      || priceFilter !== 'all' || !!customDate || !!customDateEnd
    setActiveCategories([]); setActiveVibes([])
    if (!muitaSuodattimia) setKeyword('')
    setDateFilter('today'); setMunicipality('helsinki')
    setPriceFilter('all'); setCustomDate(''); setCustomDateEnd('')
    setKoCat(null) // palauta etusivulle, ei jää orpoa fokusnäkymää
  }, [activeVibes, activeCategories.length, priceFilter, customDate, customDateEnd])

  // PALUU ETUSIVULLE (omistaja 5.11.2026): laskeutumissivu avaa sovelluksen
  // hakutilaan tai suodattimeen, eikä kävijä löytänyt reittiä sovelluksen
  // etusivulle — logo ja hakutilan "← Etusivulle" -nappi vievät nyt sinne ja
  // palauttavat KAIKEN oletukseen (haku, suodattimet, päivä, opas, paneeli,
  // välilehti).
  const palaaEtusivulle = useCallback(() => {
    setKeyword(''); setActiveCategories([]); setActiveVibes([]); setPriceFilter('all'); setHoodFilter(null)
    setCustomDate(''); setCustomDateEnd(''); setDateFilter('today'); setGuideView(null); setSelectedEvent(null)
    setMode('discover'); setMobileTab('discover'); setKoCat(null)
    window.scrollTo(0, 0)
  }, [])

  const handleShowOnMap = useCallback((lat: number, lon: number, name: string, type?: 'event' | 'restaurant' | 'activity') => {
    // Mittaus myös syvälinkeistä: aiemmin vain yläpalkin ikoni laski
    // map_open-tapahtumia, joten kartan käyttö aliarvioitui tilastoissa.
    track('map_open', { label: 'map', meta: 'show_on_map' })
    setMapTarget({ lat, lon, name, type })
    // Muista lähtösivu, jotta kartan ‹-paluunappi palaa oikeaan näkymään
    setMode((prev) => {
      if (prev !== 'map' && prev !== 'favorites') setPageBack(prev)
      return 'map'
    })
    setMobileTab('map')
  }, [])

  // Tekemistä-välilehti poistettiin (omistajan päätös) — haun
  // aktiviteettivalinta avaa paikan KARTALLA, jonne aktiviteettiselailu
  // muutenkin kuuluu. Data ja /api/activities säilyvät ennallaan.
  const handleSelectActivity = useCallback((id: string) => {
    setKeyword('')
    const a = allActivities.find((x) => x.id === id)
    if (a?.lat && a?.lon) {
      handleShowOnMap(a.lat, a.lon, a.name, 'activity')
    } else {
      setMode('map')
      setMobileTab('map')
    }
  }, [allActivities, handleShowOnMap])

  // Check if user already has an active push subscription
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.ready.then(async (reg) => {
      const sub = await reg.pushManager.getSubscription()
      setPushEnabled(!!sub)
    }).catch(() => {})
  }, [])

  const handleBellClick = async () => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return
    const reg = await navigator.serviceWorker.ready
    const existing = await reg.pushManager.getSubscription()
    if (existing) {
      // Unsubscribe
      await existing.unsubscribe()
      await fetch('/api/subscribe', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: existing.endpoint }) })
      setPushEnabled(false)
      return
    }
    if (typeof Notification === 'undefined') return
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') return
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    })
    const scores = getCategoryScores()
    const topCats = Object.entries(scores)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([cat]) => cat)
      .join(',')
    await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...sub.toJSON(), preferredCategories: topCats }),
    })
    setPushEnabled(true)
  }

  // Local notification: alert about today's events after 8h gap
  useEffect(() => {
    if (typeof window === 'undefined' || !events.length) return
    const ask = async () => {
      // iPhonen Safarissa Notification on olemassa vain kotinäytölle asennetussa
      // sovelluksessa. Ilman tätä jokainen Safari-lataus heitti ReferenceErrorin
      // (todettu WebKitillä 26.11.2026).
      if (typeof Notification === 'undefined') return
      if (Notification.permission === 'default') return // don't auto-ask, user must click bell
      if (Notification.permission !== 'granted') return
      const last = Number(localStorage.getItem('hki-notif-ts') || 0)
      if (Date.now() - last < 8 * 60 * 60 * 1000) return
      localStorage.setItem('hki-notif-ts', String(Date.now()))
      new Notification(t('notif.app_title'), {
        body: `${events.length} ${t('notif.events_today')}`,
        icon: '/icon-192.png',
        tag: 'hki-daily',
      })
    }
    ask()
  }, [events.length, t])

  // KÄYTÖSSÄ MOLEMMISSA NAVIGAATIOISSA — mobiilin alapalkissa ja työpöydän
  // yläpalkissa. Työpöytä kutsui aiemmin setModea suoraan eikä kirjannut
  // mitään, joten osiotilasto oli tosiasiassa vain mobiilikäyttäjien tilasto
  // (havaittu 28.8.2026). Yksi funktio molemmille, jotta ne eivät voi ajautua
  // erilleen uudestaan.
  /** Mistä syötteestä Uutta Helsingissä avattiin kortilla; null = näkymä
   *  avattiin välilehdestä tai omalta sivultaan (ks. avaaUutta alla). */
  const [uuttaLahde, setUuttaLahde] = useState<'discover' | 'restaurants' | null>(null)
  const handleTab = useCallback((tab: typeof mobileTab) => {
    // Osiot ovat React-tilaa, eivät osoitteita, joten sivulatausmittaus ei näe
    // niitä lainkaan. Tämä on ainoa tapa tietää mitä osiota käytetään.
    track('section', { label: tab })
    setUuttaLahde(null)
    setMobileTab(tab)
    if (tab === 'discover') {
      setMode('discover'); setKoCat(null)
      // Aktiivisen Tapahtumat-välilehden uusi napautus = etusivulle: tyhjentää
      // haun (laskeutumissivun hakutila) ja rullaa ylös, kuten sovelluksissa
      // yleensä (omistaja 5.11.2026: hakutilasta ei löytynyt pois).
      if (tab === mobileTab) { setKeyword(''); window.scrollTo(0, 0) }
    }
    else if (tab === 'idea') setMode('idea')
    else if (tab === 'map') setMode('map')
    else if (tab === 'favorites') setMode('favorites')
    else if (tab === 'restaurants') setMode('restaurants')
    else if (tab === 'uutta') setMode('uutta')
    else if (tab === 'suunnitelma') setMode('suunnitelma')
  }, [mobileTab])

  // Kartta/Suosikit avataan yläpalkin pyöreistä napeista TAI discover-näkymän
  // Lista⇄Kartta-kytkimestä; muistetaan mistä tultiin niin ‹-paluunappi vie
  // takaisin oikealle sivulle. src kertoo mittauksessa sisäänkäynnin.
  /** Kartta avattiin alavalikosta: se näyttää AINA tapahtumat, myös
   *  Ravintolat-välilehdeltä tultaessa (omistaja 16.12.2026: "haluan että
   *  siinä on aina tapahtuma ekana"). Ravintolat saa kartalle kartan omasta
   *  valikosta (Näytä myös) tai ravintolan infokortin Kartalla-napista. */
  const [karttaNavista, setKarttaNavista] = useState(false)
  const openOverlayMode = useCallback((m: 'map' | 'favorites', src?: string) => {
    track(m === 'map' ? 'map_open' : 'section', { label: m, meta: src })
    setKarttaNavista(m === 'map' && src === 'nav')
    setMode((prev) => {
      if (prev !== 'map' && prev !== 'favorites') setPageBack(prev)
      return m
    })
    setMobileTab(m)
  }, [])

  const goBack = useCallback(() => {
    setMode(pageBack)
    setMobileTab(pageBack as typeof mobileTab)
  }, [pageBack])

  // Uutta Helsingissä avataan puhelimella valikoista (Lajit ja ravintoloiden
  // Selaa), ei alavalikosta. Muistetaan kummasta näkymästä tultiin,
  // jotta ←-nappi ja paluuele vievät takaisin sinne ja alavalikko korostaa
  // sen välilehden. Tila (uuttaLahde) on määritelty handleTabin yllä.
  const avaaUutta = useCallback((lahde: 'discover' | 'restaurants') => {
    track('section', { label: 'uutta', meta: lahde === 'discover' ? 'lajit' : 'selaa' })
    setUuttaLahde(lahde)
    setMode('uutta')
    setMobileTab('uutta')
    window.scrollTo(0, 0)
  }, [])
  const suljeUutta = useCallback(() => {
    const lahde = uuttaLahde ?? 'discover'
    setUuttaLahde(null)
    setMode(lahde)
    setMobileTab(lahde)
  }, [uuttaLahde])

  // Selaimen paluuele / Androidin paluunappi kuorii näkymiä yksi kerrallaan
  // (hooks/useTaaksepain): välilehti → kartta → opas/kategoria → haku.
  // Suodattimet (päivä, aihepiiri, hinta) EIVÄT ole paluuaskelia — vain
  // "ruudulta tuntuvat" tilat. Paneelit ja modaalit rekisteröityvät itse.
  useTaaksepain(mobileTab !== 'discover', () => { setMode('discover'); setMobileTab('discover'); setKoCat(null) })
  useTaaksepain(mode === 'map', goBack)
  useTaaksepain(mode === 'uutta' && uuttaLahde !== null, suljeUutta)

  // Fonttikokeilu (app/globals.css): osoitteen ?fontti=a|b|0 valitsee
  // vaihtoehdon ja jää voimaan istunnon ajaksi, jotta sovellusta voi selata.
  useEffect(() => {
    const t0 = setTimeout(() => {
      try {
        const p = new URLSearchParams(window.location.search).get('fontti')
        if (p === 'a' || p === 'b' || p === '0') sessionStorage.setItem('mt-fontti', p)
        const valinta = sessionStorage.getItem('mt-fontti')
        if (valinta) document.documentElement.dataset.fontti = valinta
      } catch { /* privaattitila */ }
    }, 0)
    return () => clearTimeout(t0)
  }, [])

  // Jaetun suunnitelman "Avaa sovelluksessa" (components/JaettuSuunnitelma)
  // jättää kertakäyttöisen merkin: sovellus aukeaa suoraan Suunnitelma-
  // välilehdelle, jossa kaverin kopio jo odottaa. Luetaan timeout-callbackissa
  // mountin jälkeen: ensimmäinen piirto on sama kuin palvelimella.
  useEffect(() => {
    const t0 = setTimeout(() => {
      try {
        if (sessionStorage.getItem(AVAA_VALILEHTI_AVAIN) !== 'suunnitelma') return
        sessionStorage.removeItem(AVAA_VALILEHTI_AVAIN)
        setMode('suunnitelma')
        setMobileTab('suunnitelma')
        track('section', { label: 'suunnitelma', meta: 'jaettu' })
      } catch { /* privaattitila */ }
    }, 0)
    return () => clearTimeout(t0)
  }, [])
  useTaaksepain(!!guideView, () => setGuideView(null))
  useTaaksepain(!!koCat, () => setKoCat(null))
  useTaaksepain(hakuIkkuna, () => setKeyword(''))
  // Kellonaikavalinta päivänapin valikosta (puhelimen syöte, lib/syote
  // rakennaSeuraavaksi): "Nyt" tai tasatunti, josta alkaen tapahtumat
  // näytetään kellon mukaan. Valinta kuuluu sille näkymälle, jossa se tehtiin:
  // kun päivä vaihtuu mitä tahansa reittiä, valinta raukeaa itsestään.
  // Paluuele poistaa valinnan.
  const [alkaen, setAlkaen] = useState<{ klo: AlkaenKlo; nakyma: string } | null>(null)
  const nakymaAvain = `${dateFilter}|${customDate}|${customDateEnd}`
  const yksiPaiva = dateFilter === 'today' || dateFilter === 'tonight' || dateFilter === 'tomorrow'
    || (dateFilter === 'custom' && !!customDate && (!customDateEnd || customDateEnd === customDate))
  const alkaenKlo = alkaen && alkaen.nakyma === nakymaAvain && yksiPaiva ? alkaen.klo : null
  useTaaksepain(alkaenKlo !== null, () => setAlkaen(null))

  // Menneet piiloon: päättynyt tapahtuma ei kuulu millekään listalle.
  // Ilman endTimeä tapahtuma lasketaan käynnissä olevaksi 3 h alusta (sama
  // sääntö kuin "Nyt menossa"). Ensimmäisen renderin "nyt" on PALVELIMEN
  // kello esirenderöinnin hetkellä (preloadedData.luotu): sama luku
  // palvelimella ja selaimessa → ei hydraatioristiriitaa, ja SSR-siemenestä
  // piirretty lista (ks. alkuSiemen) on jo karsittu menneistä. Mountissa
  // vaihdetaan selaimen kelloon (ISR-sivu voi olla minuutteja vanha).
  const [nowTs, setNowTs] = useState<number | null>(preloadedData.luotu ?? null)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- nowTs asetetaan mountissa SSR-hydraatioristiriidan välttämiseksi (vrt. kommentti yllä)
  useEffect(() => { setNowTs(esikatseluNyt()) }, [])
  // TAUSTALTA PALUU (30.12.2026, omistaja: tapahtumamäärän pitää pitää paikkansa).
  // nowTs asetettiin vain mountissa, joten iltapäivällä avattu ja illalla
  // uudelleen esiin otettu sovellus näytti yhä iltapäivän luvun ja jo
  // päättyneet tapahtumat (alle 6 h tauolla sivua ei ladata uudestaan, ks.
  // tuoreutus ylempänä). Vähintään 10 min tauon jälkeen kello päivitetään;
  // lyhyellä sovelluksen vaihdolla ei, ettei syötteen järjestys elä sormen
  // alla. Jos Helsingin päivä on vaihtunut, "Tänään" tarkoittaa eri päivää
  // ja sivu ladataan uudestaan.
  useEffect(() => {
    const TAUKO_MS = 10 * 60 * 1000
    const avausPaiva = helsinkiToday()
    let piilotettu = 0
    const onNakyvyys = () => {
      if (document.visibilityState === 'hidden') { piilotettu = Date.now(); return }
      if (helsinkiToday() !== avausPaiva) { window.location.reload(); return }
      if (piilotettu && Date.now() - piilotettu >= TAUKO_MS) setNowTs(esikatseluNyt())
    }
    document.addEventListener('visibilitychange', onNakyvyys)
    return () => document.removeEventListener('visibilitychange', onNakyvyys)
  }, [])
  const upcomingEvents = useMemo(() => {
    if (!nowTs) return events
    // Sääntö on lib/tulevat: palvelimen siemen (lib/ensiruudun-siemen)
    // karsii samalla funktiolla, jotta nostot eivät vaihdu hydraatiossa.
    const tulossa = events.filter((e) => onTulossa(e, nowTs))
    // Tulevan kuukauden lista (päivävalikon kuukausinappi): edellisen illan
    // aamuyöhön jatkuvat bileet pois, ks. lib/kuukausivalinta.
    const tulevaKuu = customDate > helsinkiToday() && !!customDateEnd && !!valittuKuukausi(customDate, customDateEnd, helsinkiToday())
    return tulevaKuu ? tulossa.filter((e) => !valuuEdelliseltaIllalta(e.startTime, e.endTime, customDate)) : tulossa
  }, [events, nowTs, customDate, customDateEnd])

// Vibe-based client filter on top of API results
  // Sääntö on lib/nakyman-suodatus: palvelimen siemen (lib/ensiruudun-siemen)
  // suodattaa samalla funktiolla, jotta laskeutumissivun ensimmäiset kortit
  // ovat valmiin listan alku.
  const filteredEvents = useMemo(
    () => suodataNakyma(upcomingEvents, { haku, vibes: activeVibes, categories: activeCategories, price: priceFilter, hood: hoodFilter }),
    [upcomingEvents, activeCategories, activeVibes, priceFilter, haku, hoodFilter],
  )

  // Suodatetut listat (kaupunginosa, aihepiiri, hinta) samaan poiminta-
  // järjestykseen kuin etusivu (omistaja 24.9.2026, Kallion lista). HAKU
  // pysyy aikajärjestyksessä: hakija etsii tiettyä tapahtumaa, ei kuratointia.
  const discoverEvents = useMemo(() => jarjestaNakyma(filteredEvents, hakuIkkuna, activeVibes), [filteredEvents, hakuIkkuna, activeVibes])
  // Ruudulla olevien hakutulosten id:t käännöskoukulle (ks. kaannettavat yllä).
  const nakyvatAvain = useMemo(
    () => (hakuIkkuna ? discoverEvents.slice(0, nayttoRaja).map((e) => e.id).join(',') : null),
    [discoverEvents, nayttoRaja, hakuIkkuna],
  )
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- käännettävä joukko johdetaan suodatetusta listasta
    setKaannettavat(nakyvatAvain)
  }, [nakyvatAvain])

  // Renderöintiraja alkuun aina kun suodatus vaihtuu — muuten uusi haku
  // perisi edellisen vierityksen kasvattaman rajan.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- raja nollataan suodattimien vaihtuessa
    setNayttoRaja(NAYTTO_ERA)
  }, [haku, activeVibes, activeCategories, priceFilter, hoodFilter])

  // Infinite scroll: sentinel kasvattaa ENSIN renderöintirajaa (osumia on jo
  // muistissa enemmän kuin ruudulla) ja hakee palvelimelta lisää vasta kun
  // kaikki ladatut ovat näkyvissä.
  //
  // EI SEURAAVAA SIVUA TÄYDEN HAUN AIKANA (4.11.2026). Jatkosivu haetaan
  // kahdessa vaiheessa (hooks/useEvents): pikatulos näyttää sivun ensimmäisen
  // päivän ja täysi haku tuo loput. Pikatuloksen jälkeen loading on jo false,
  // ja kun hakutulos on lyhyt, sentinel on heti näkyvissä → loadMore käynnisti
  // seuraavan sivun, ja uusi fetchEvents KESKEYTTI edellisen sivun täyden
  // haun. Sivulle jäi vain yksi päivä. Mitattu paikallisella tuotantobuildilla
  // (kylmät sivut, 5–10 s): sivuista 2–8 saapui vain pikatulos. Tuotannossa
  // reunavälimuisti vastaa alle sekunnissa, joten sama kilpajuoksu näkyy vain
  // kylmillä sivuilla — ja koosteen sivurajauksen jälkeen se pudottaisi myös
  // ulkoisten lähteiden rivit (ennen ne tulivat kaikki sivulla 1).
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        if (nayttoRaja < discoverEvents.length) setNayttoRaja((r) => r + NAYTTO_ERA)
        else if (hasMore && !loading && !fetchingFull) loadMore()
      },
      { rootMargin: '200px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, loading, fetchingFull, loadMore, nayttoRaja, discoverEvents.length])

  // KOKO AIKAVÄLI SYÖTTEESEEN (28.12.2026). Päivävalikon kuukausinappi valitsee
  // jopa 31 päivän välin, ja palvelin jakaa sen 10 päivän sivuihin. Syötteen
  // alla ei ole sentineliä, joten ilman tätä tammikuun näkymässä olivat vain
  // 1.–10.1. tapahtumat ja poiminnat tehtiin niistä (mitattu: 470 tapahtumaa
  // noin 1 900:sta, viimeinen kortti 3.1.). Loput sivut haetaan rinnakkain kuten
  // hakuikkunassa; sinä aikana näkymä on osittainen (ei lukumäärää, ei
  // koosteita, ei "Näytä kaikki" -nappia), ks. osittainen yllä.
  useEffect(() => {
    if (!syotteenVali || !hasMore || loading || fetchingFull || error) return
    lataaLoputSivut()
  }, [syotteenVali, hasMore, loading, fetchingFull, error, lataaLoputSivut])

  // HAKU LATAA KAIKKI SIVUT ITSE (omistaja 4.11.2026). Sentinel elää vain
  // tuloslistan alla, joten kun 90 pv haun ensimmäisellä sivulla (10 pv) ei
  // ollut yhtään osumaa, tyhjä tila piirtyi ilman sentineliä eikä sivuja 2–10
  // haettu koskaan: "cory henry" (29.11., sivu 3) antoi "Ei tuloksia" myös
  // etusivulla. Ennen koosteen sivurajausta ulkoisen lähteen kopio sivulla 1
  // peitti tämän. Hakutilassa seuraava sivu haetaan aina kun sivuja on
  // jäljellä, osumista riippumatta — ei kesken haun eikä virheen jälkeen
  // (virheellä sivunumero kasvaisi loputtomiin). Tyhjä tila odottaa, kunnes
  // kaikki sivut on käyty (hakuKesken).
  // Sivut 2…N rinnakkain (hooks/useEvents lataaLoputSivut), ei sivu kerrallaan.
  useEffect(() => {
    if (!hakuIkkuna || !hasMore || loading || fetchingFull || error) return
    lataaLoputSivut()
  }, [hakuIkkuna, hasMore, loading, fetchingFull, error, lataaLoputSivut])

  // Base events for the picks grid — date/keyword filtered but NOT vibe/category filtered
  // so rows always show content even when a specific vibe is active
  const baseEvents = useMemo(
    () => [...upcomingEvents].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()),
    [upcomingEvents]
  )

  // Kellonajasta alkaen (puhelimen syöte): syötteen omat kortit kellon mukaan
  // (lib/syote rakennaSeuraavaksi). Kun tältä päivältä alkaa enää vähän,
  // lista jatkuu huomiseen: huominen haetaan vasta silloin, samalla osoitteella
  // kuin Huomenna-päivänappi (esiladattu, hooks/useEvents esilataaNaapurit).
  const [huominen, setHuominen] = useState<Event[] | null>(null)
  const [huominenEpaonnistui, setHuominenEpaonnistui] = useState(false)
  const tamaPaiva = !customDate && (dateFilter === 'today' || dateFilter === 'tonight')
  const nakymanPaiva = getDateRange(dateFilter, customDate, customDateEnd).start
  const seuraavaksi = useMemo(
    () => (syote && alkaenKlo !== null && nowTs
      ? rakennaSeuraavaksi(baseEvents, huominen, alkaenHetki(alkaenKlo, nakymanPaiva, nowTs), { jatka: tamaPaiva, koosteet: !osittainen })
      : null),
    [syote, alkaenKlo, nakymanPaiva, nowTs, baseEvents, huominen, tamaPaiva, osittainen],
  )
  const kaipaaHuomista = !!seuraavaksi?.kaipaaHuomista && !loading
  const huominenHaussa = kaipaaHuomista && !huominen && !huominenEpaonnistui
  useEffect(() => {
    if (!huominenHaussa) return
    let peruttu = false
    fetch(`/api/events?${tapahtumaHakuParams({ dateFilter: 'tomorrow', page: 1, municipality })}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { events?: Event[] }) => { if (!peruttu) setHuominen(d.events ?? []) })
      .catch(() => { if (!peruttu) setHuominenEpaonnistui(true) })
    return () => { peruttu = true }
  }, [huominenHaussa, municipality])
  const valitseAlkaen = useCallback((klo: AlkaenKlo | null) => {
    if (klo !== null) {
      // Tuore kello: sovellus on voinut olla auki tunteja.
      setNowTs(esikatseluNyt())
      setHuominenEpaonnistui(false)
      track('category', { surface: 'syote', label: `alkaen:${klo}` })
    }
    setAlkaen(klo === null ? null : { klo, nakyma: nakymaAvain })
    setPaivaSheet(false)
    window.scrollTo(0, 0)
  }, [nakymaAvain])
  /** Valikon tunnit; null = näkymä kattaa monta päivää, kellonaikaa ei kysytä. */
  const alkaenTunnit = useMemo(
    () => (yksiPaiva && nowTs
      ? valittavatTunnit({ tanaan: tamaPaiva, ilta: dateFilter === 'tonight', nytMinuutit: helsinkiMinutesOfDay(new Date(nowTs).toISOString()) })
      : null),
    [yksiPaiva, nowTs, tamaPaiva, dateFilter],
  )
  const kloTeksti = (h: number) => `${h}${lang === 'en' ? ':' : '.'}00`
  const alkaenTeksti = alkaenKlo === null ? '' : alkaenKlo === 'nyt' ? t('feed.time_from_now') : t('feed.time_from').replace('{klo}', kloTeksti(alkaenKlo))

  // "✦ ILLAN NOSTOT" — pyyhkäisyheron 5 nostoa. Portti on lib/picksissä,
  // koska iltapushi käyttää TÄSMÄLLEEN samaa: tässä komponentissa toistettu
  // portti oli ajautunut erilleen pushin portista, ja hero päästi tapahtuman
  // sisään pelkällä avainsanapisteellä (omistajan bugi 9.9.2026:
  // kirjaston äänitysopastus "Äänityksen perusteet Bändi- ja laulustudiossa"
  // sai keikkapisteet studion nimestä). Sisäänpääsy on nyt rakenteinen ja
  // nightlifeScore on enää lajitteluavain — ks. lib/picks.
  const heroGigs = useMemo(() => valitseHero(baseEvents, 5), [baseEvents])


  // "Parhaat poiminnat" -kärki etusivun ison ruudukon oletukseksi (korvaa
  // vanhat vaakakarusellit). Kuratointi lokaalisti kiinnostavaksi: kuvalliset,
  // keikat, festarit ja isot jutut kärkeen; pubivisa-spam (196 samaa) pohjalle
  // ja rajattu max 2:een; heron 5 nostoa pois ettei sama toistu. Cap ~18.
  // Valinta on lib/picksissä (valitsePoiminnat): palvelimen siemen
  // (lib/ensiruudun-siemen) laskee samat poiminnat koko datasta, jotta ruudukko
  // ei vaihdu kun selain saa loput lähteet.
  const bestPicks = useMemo(() => valitsePoiminnat(baseEvents, heroGigs), [baseEvents, heroGigs])

  // "⏰ Seuraavaksi" — puhdas aikajärjestys (omistaja 6.9.2026): "kello on
  // 19.30, mihin ehdin vielä?". Kaksi lohkoa: seuraavaksi ALKAVAT alkamis-
  // järjestyksessä (näkymän lupaus, siksi ensin) ja NYT KÄYNNISSÄ olevat.
  // Ajattomat (koko päivän) rivit käynnissä-lohkon hännille — ne eivät "ala".
  // Pubivisarykelmiä EI karsita: tämä näkymä lupaa aikajärjestystä, ei
  // kuratointia (poiminnat hoitavat sen).
  const seuraavaksiJako = useMemo(() => {
    if (koCat !== 'seuraavaksi' || !nowTs) return null
    const alkavat: Event[] = []
    const kaynnissa: Event[] = []
    for (const e of baseEvents) {
      if (tuntematonAika(e.startTime)) { kaynnissa.push(e); continue }
      if (new Date(e.startTime).getTime() > nowTs) alkavat.push(e)
      else kaynnissa.push(e)
    }
    alkavat.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
    kaynnissa.sort((a, b) => {
      const ta = tuntematonAika(a.startTime) ? 1 : 0
      const tb = tuntematonAika(b.startTime) ? 1 : 0
      if (ta !== tb) return ta - tb
      return new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    })
    return { alkavat, kaynnissa }
  }, [koCat, baseEvents, nowTs])

  /** "25 min päästä" / "2h 10min päästä" — yli vuorokauden päähän pelkkä päivä. */
  const alkaaTeksti = useCallback((e: Event): string | undefined => {
    if (!nowTs) return undefined
    const min = Math.round((new Date(e.startTime).getTime() - nowTs) / 60000)
    if (min <= 0) return undefined
    if (min < 60) return `${min} ${t('spontaani.min_away')}`
    if (min < 24 * 60) {
      const h = Math.floor(min / 60)
      const m = min % 60
      return `${h}h${m > 0 ? ` ${m}min` : ''} ${t('spontaani.away')}`
    }
    return undefined // päivämerkintä hoituu kortin päiväprefiksillä muissa ikkunoissa
  }, [nowTs, t])

  // Puhelimen Lajit-valikon laatat: lajit ja oppaat samassa ruudukossa.
  const lajivalikko = useMemo(() => {
    const { karki, loput } = lajivalikonLaatat(VIBES.map((x) => x.id), naytettavatOppaat())
    const laatta = (l: Laatta) => {
      if (l.tyyppi === 'opas') {
        const g = GUIDE_META[l.slug as GuideSlug]
        return { avain: `opas:${l.slug}`, emoji: g.emoji, nimi: t(g.titleKey) }
      }
      if (l.id === 'ilmainen') return { avain: 'laji:ilmainen', emoji: '🎁', nimi: t('discover.free_events') }
      const vb = VIBES.find((x) => x.id === l.id)
      return { avain: `laji:${l.id}`, emoji: vb?.emoji ?? '', nimi: vb ? t(vb.tKey as TranslationKey) : l.id }
    }
    return { karki: karki.map(laatta), loput: loput.map(laatta) }
  }, [t])

  /** Näkymä kattaa useita päiviä (viikonloppu, viikko, väli): kortin ja
   *  rivin kellonaikalapussa näkyy myös päivä. */
  const montaPaivaa = !(dateFilter === 'today' || dateFilter === 'tonight' || dateFilter === 'tomorrow' || (dateFilter === 'custom' && !customDateEnd))

  // Kategorian pystylista (koCat): ruudukon/aihepiirin napautus avaa tämän
  const koCatEvents = useMemo(() => {
    if (!koCat) return []
    // Sama järjestys kuin "Parhaat poiminnat": ykköskori ennen kakkoskoria
    // (omistaja 4.9.2026: kirjaston ukulelejamit ei Keikka-listan kärkeen),
    // korien sisällä poimintapisteet (omistaja 24.9.2026: klo 12.30
    // ompelupaja ei kategorian kärkeen), tasapisteillä aika. lib/picks.
    const koriJarjestys = (lista: Event[]) => [...lista].sort(poimintaJarjestys)
    if (koCat === 'seuraavaksi') return seuraavaksiJako ? [...seuraavaksiJako.alkavat, ...seuraavaksiJako.kaynnissa] : []
    if (koCat === 'kaikki') return koriJarjestys(baseEvents)           // "Kaikki" — koko lista
    if (koCat === 'ilmainen') return koriJarjestys(baseEvents.filter((e) => e.isFree))
    if (!VIBES.some((v) => v.id === koCat)) return []
    const kategorian = baseEvents.filter((e) => getEventVibes(e).includes(koCat))
    // Keikka-lista paikan koon mukaan, saman artistin toistot ja klubi-illat
    // keikkojen jälkeen (lib/picks jarjestaKeikkalista, omistaja 9.12.2026).
    return koCat === 'keikka' ? jarjestaKeikkalista(kategorian) : koriJarjestys(kategorian)
  }, [koCat, baseEvents, seuraavaksiJako])

  // ── Kartan osiokonteksti ────────────────────────────────────────────────
  // pageBack kertoo mistä osiosta kartta avattiin (openOverlayMode).
  // Syvälinkki (mapTarget) osoittaa yhteen pisteeseen ja sytyttää oman
  // tasonsa MapViewssa, joten se ohittaa osiokontekstin.
  const karttaKonteksti = useMemo((): {
    initialLayers?: { events: boolean; restaurants: boolean; activities: boolean }
    initialEventGroup?: string | null
    initialRestType?: string | null
    initialRestCuisine?: string | null
    initialActCat?: string | null
  } => {
    if (mapTarget) return {}

    if (pageBack === 'restaurants' && !karttaNavista) {
      return {
        initialLayers: { events: false, restaurants: true, activities: false },
        initialRestType: REST_VALILEHTI_KARTALLE[restSuodatin.restType] ?? 'ravintola',
        // Listan UI-avain → kartan/datan avain (olut→craft_beer jne.), muuten
        // kartan pilleri ja suodatin eivät osuisi mihinkään.
        initialRestCuisine: REST_EI_ALALUOKKA.includes(restSuodatin.subCat)
          ? null
          : (SUB_TO_DB[restSuodatin.subCat] ?? restSuodatin.subCat),
      }
    }

    // Opas avautuu discoverin sisällä, eikä openOverlayMode tyhjennä sitä —
    // siksi vaaditaan myös että kartta avattiin discoverista, jottei vanha
    // opasvalinta ohjaa karttaa Uutta-osiosta tultaessa.
    const opas = pageBack === 'discover' && guideView ? OPAS_KARTALLE[guideView] : undefined
    if (opas) {
      return {
        initialLayers: opas.layers,
        initialActCat: opas.actCat ?? null,
        initialRestType: opas.restType ?? null,
        initialRestCuisine: opas.restCuisine ?? null,
      }
    }

    // Tapahtumaosio: näytetään listan aihepiiri kartan omassa pillerissä,
    // jotta käyttäjä näkee millä suodattimella katsoo ja voi vaihtaa sitä.
    // activeVibes tulee laskeutumissivuilta (esim. /yokerhot → yoelama),
    // koCat käyttäjän omasta valinnasta. Hintasuodatin 'free' vastaa kartan
    // ilmainen-ryhmää.
    const valinta = (koCat && koCat !== 'kaikki' && koCat !== 'seuraavaksi' ? koCat : null)
      ?? activeVibes[0]
      ?? (priceFilter === 'free' ? 'ilmainen' : null)
    const ryhma = valinta ? (VIBE_KARTAN_RYHMAKSI[valinta] ?? valinta) : null
    return ryhma && KARTAN_RYHMAT.includes(ryhma) ? { initialEventGroup: ryhma } : {}
  }, [mapTarget, pageBack, karttaNavista, guideView, restSuodatin, koCat, activeVibes, priceFilter])

  // Kartalle menevä tapahtumadata. Kun listan aihepiiriä EI voi ilmaista
  // kartan suodattimella (standup, museo, työpaja, festivaali, underground,
  // "Seuraavaksi"), kartta saa valmiiksi suodatetun listan — muuten se
  // näyttäisi kaikki tapahtumat vaikka lista näyttää yhtä aihepiiriä.
  // Kartan tuntemilla ryhmillä annetaan suodattamaton lista ja kartta
  // suodattaa itse, jotta käyttäjä voi vaihtaa ryhmää kartalla ilman että
  // pinnit loppuvat.
  // Tapahtumatason nimike kun se on rajattu oppaan tapahtumiin.
  /** Mistä oppaasta kartalle tullaan — kartta hakee aiheen sisällön itse. */
  const karttaOpasSlug = !mapTarget && pageBack === 'discover' && guideView ? guideView : undefined

  const karttaTapahtumat = useMemo(() => {
    if (mapTarget) return filteredEvents
    if (!koCat) return filteredEvents
    const ryhma = VIBE_KARTAN_RYHMAKSI[koCat] ?? koCat
    if (KARTAN_RYHMAT.includes(ryhma)) return filteredEvents
    return koCatEvents
  }, [mapTarget, koCat, filteredEvents, koCatEvents])

  // Kartalla tehty päivä-/aihepiirivalinta kirjoitetaan listaan VASTA kun
  // kartalta poistutaan (HANDOFF-kartta-v2 §5: "valinta pysyy myös listassa").
  // Ei heti: koCat rekisteröi paluupinoon oman kerroksensa, ja kartalla tehty
  // valinta olisi tuottanut ylimääräisen paluuaskeleen ennen kartan sulkua.
  // Kartta itse näyttää valinnan heti omassa tilassaan.
  /** Kartan sijaintiluvan antama paikka — tapahtumapaneeli näyttää sen
   *  perusteella etäisyyden (HANDOFF-kartta-v2 §7). */
  const [karttaSijainti, setKarttaSijainti] = useState<[number, number] | null>(null)
  const karttaValintaRef = useRef<{ dateFilter?: DateFilterKey; customDate?: string; eventGroup?: string | null } | null>(null)
  const karttaValinta = useCallback((v: { dateFilter?: DateFilterKey; customDate?: string; eventGroup?: string | null }) => {
    karttaValintaRef.current = { ...(karttaValintaRef.current ?? {}), ...v }
  }, [])
  useEffect(() => {
    if (mode === 'map') return
    const v = karttaValintaRef.current
    if (!v) return
    karttaValintaRef.current = null
    // setState timeout-callbackissa (React Compiler: ei synkronista setStateä efektissä).
    const t0 = setTimeout(() => {
      if (v.dateFilter) { setDateFilter(v.dateFilter); setCustomDate(v.dateFilter === 'custom' ? (v.customDate ?? '') : ''); setCustomDateEnd('') }
      if (v.eventGroup !== undefined) { setActiveVibes([]); setActiveCategories([]); setPriceFilter('all'); setKoCat(v.eventGroup) }
    }, 0)
    return () => clearTimeout(t0)
  }, [mode])

  // Tyhjä kategorialista → "Ei tapahtumia valitulla päivällä" + TULEVAT
  // kuukauden ikkunasta (omistaja 6.9.2026: tyhjä sivu ei kerro mitään —
  // näytetään mitä on tulossa). null = haku kesken / ei tarvita.
  const [koCatTulevat, setKoCatTulevat] = useState<Event[] | null>(null)
  useEffect(() => {
    if (!koCat || loading || fetchingFull || koCatEvents.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- nollaus kun täydennystä ei tarvita
      setKoCatTulevat(null)
      return
    }
    let peruttu = false
    // Sama osoite kuin kartan kuukausihaku (kevyt muoto, lib/events-fetch
    // lisää kentat=kartta) → osuu reunavälimuistiin ja lämmitykseen. Kortit
    // eivät tarvitse kuvausta; paneeli täydentää sen avattaessa.
    fetch(`/api/events?${tapahtumaHakuParams({ dateFilter: 'month', page: 1, municipality })}`)
      .then((r) => r.json())
      .then((d: { events?: Event[] }) => {
        if (peruttu) return
        const nyt = Date.now()
        let evs = (d.events ?? []).filter((e) => {
          const alku = new Date(e.startTime).getTime()
          if (alku > nyt) return true
          return !!e.endTime && new Date(e.endTime).getTime() >= nyt
        })
        if (koCat === 'ilmainen') evs = evs.filter((e) => e.isFree)
        else if (koCat !== 'kaikki' && koCat !== 'seuraavaksi') evs = evs.filter((e) => getEventVibes(e).includes(koCat))
        evs.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
        setKoCatTulevat(evs.slice(0, 24))
      })
      .catch(() => { if (!peruttu) setKoCatTulevat([]) })
    return () => { peruttu = true }
  }, [koCat, koCatEvents.length, loading, fetchingFull, municipality])

  // "Parhaat poiminnat" -otsikko elää aikavälin mukaan: Illan / Huomisen /
  // Viikon / Viikonlopun / oma väli "25.–27.7. parhaat poiminnat".
  // Poistuneen tapahtuman ilmoitus näkyy (ks. JSX): syöte-etusivulla se on
  // otsikkolohkon ainoa puhelimella näkyvä osa.
  const poistoIlmoitusNakyy = !!poistunutTapahtuma && !poistoIlmoitusSuljettu && (poistunutTapahtuma.nimi ? haku.trim() === alkuHaku : !hakuIkkuna)
  // Syöte-etusivun päivänapin teksti: valinta näkyy napissa itsessään.
  // Kokonainen kuukausi (päivävalikon kuukausinapit): nimi päivämäärävälin tilalle.
  const kuukausiValittu = customDate && customDateEnd ? valittuKuukausi(customDate, customDateEnd, helsinkiToday()) : null
  const kuukaudenNimi = kuukausiValittu ? KUUKAUDET[lang === 'en' ? 'en' : 'fi'][kuukausiValittu.m] : null
  const paivaNappi = (() => {
    const fmt = (d: string) => { const p = d.split('-'); return `${parseInt(p[2], 10)}.${parseInt(p[1], 10)}.` }
    if (kuukaudenNimi) return kuukaudenNimi
    if (customDate) return customDateEnd && customDateEnd !== customDate ? `${fmt(customDate)}–${fmt(customDateEnd)}` : fmt(customDate)
    if (dateFilter === 'tonight') return t('date.tonight_short')
    if (dateFilter === 'tomorrow') return t('date.tomorrow')
    if (dateFilter === 'weekend') return t('date.weekend')
    if (dateFilter === 'week') return t('date.week_short')
    if (dateFilter === 'month') return t('date.month')
    return t('date.today')
  })()
  const picksHeading = (() => {
    if (dateFilter === 'today' || dateFilter === 'tonight') return t('discover.picks_today')
    if (dateFilter === 'tomorrow') return t('discover.picks_tomorrow')
    if (dateFilter === 'weekend') return t('discover.picks_weekend')
    if (dateFilter === 'week') return t('discover.picks_week')
    // "Tammikuun parhaat poiminnat": suomessa genetiivi (kaikki päättyvät -kuu).
    if (kuukaudenNimi) return `${lang === 'en' ? kuukaudenNimi : kuukaudenNimi + 'n'} ${t('discover.picks_suffix')}`
    if (customDate) {
      const fmt = (d: string) => { const p = d.split('-'); return `${parseInt(p[2], 10)}.${parseInt(p[1], 10)}.` }
      const range = customDateEnd && customDateEnd !== customDate ? `${fmt(customDate)}–${fmt(customDateEnd)}` : fmt(customDate)
      return `${range} ${t('discover.picks_suffix')}`
    }
    return t('discover.picks_generic')
  })()

  // 'kaikki' counts as 0 — it's "show all", not a real filter selection
  const activeCount = activeVibes.filter(v => v !== 'kaikki').length + activeCategories.length + (priceFilter !== 'all' ? 1 : 0)

  // Suodatinpalkin teksti: näytä KAIKKI aktiiviset suodattimet. Pelkän
  // ensimmäisen aihepiirin näyttäminen piilotti esim. hintasuodattimen —
  // "Stand up · 1 tapahtumaa" ilman selitystä, kun 🎁 Ilmainen oli päällä.
  // ('ilmainen'-vibe kartoittuu hintasuodattimeen → hintachip edustaa sitä.)
  const activeFilterLabel = [
    ...activeVibes
      .filter((v) => v !== 'kaikki' && v !== 'ilmainen')
      .map((v) => { const vb = VIBES.find((x) => x.id === v); return vb ? `${vb.emoji} ${t(vb.tKey as TranslationKey)}` : v }),
    ...(priceFilter === 'free' ? [`🎁 ${t('common.free')}`] : priceFilter === 'paid' ? [t('filter.paid_label')] : []),
  ].join(' · ') || t('common.filters')

  // Freshness badge counts — hoisted so the ok/fail split lives in one place
  const okSourceCount = sources.filter(s => s.ok).length
  const failedSourceCount = sources.length - okSourceCount

  const handleQuickAction = useCallback((id: string) => {
    switch (id) {
      case 'ei-tieda':
        setEiTiedaMode('general')
        setShowEiTieda(true)
        break
      case 'treffi':
        setEiTiedaMode('treffi')
        setShowEiTieda(true)
        break
      case 'ilmainen':
        setPriceFilter(p => p === 'free' ? 'all' : 'free')
        break
      case 'keikka':
        setActiveVibes(p => p.includes('keikka') ? p.filter(v => v !== 'keikka') : [...p, 'keikka'])
        break
      case 'outo':
        setActiveVibes(['tyopaja'])
        break
      case 'halpa':
        setPriceFilter(p => p === 'free' ? 'all' : 'free')
        break
      case 'viela-ehtii':
        setDateFilter('tonight')
        setCustomDate('')
        break
      case 'iltasuunnitelma':
        document.getElementById('iltasuunnitelma')?.scrollIntoView({ behavior: 'smooth' })
        break
    }
  }, [])

  // Kaupunginosavalikon lista — sama sisältö pillerissä ja suodatusotsikossa.
  const hoodMenuList = (
    <>
      {/* näkymätön tausta sulkee valikon ulkopuolelta klikattaessa */}
      <button className="fixed inset-0 z-40 cursor-default" aria-label={t('common.close')}
        onClick={() => setShowHoodMenu(false)} />
      <div className="absolute z-50 mt-2 left-0 sm:left-1/2 sm:-translate-x-1/2 w-60 max-h-80 overflow-y-auto rounded-2xl p-1.5"
        style={{ background: 'rgba(18,18,22,.98)', border: '1px solid rgba(255,255,255,.12)', boxShadow: '0 18px 44px -12px rgba(0,0,0,.85)' }}>
        {NEIGHBORHOODS.map((n) => (
          <button key={n.id} type="button"
            onClick={() => { setHoodFilter(n.id); setShowHoodMenu(false); window.scrollTo(0, 0) }}
            className="w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-bold text-white/75 hover:text-white hover:bg-white/6 transition-colors">
            {/* Pelkkä nimi: emoji ja "baarit · keikat · indie" -kuvaus poistettu
                (omistaja 24.9.2026: kuvat ja olettamat pois — ei voi tietää mitä
                kaupunginosassa on tekemistä). */}
            <span className="min-w-0">
              {t('discover.events_in')} {lang === 'en' ? n.name : (NEIGHBORHOOD_INESSIVE[n.id] ?? n.name)}
            </span>
          </button>
        ))}
      </div>
    </>
  )

  return (
    <div className={`min-h-screen text-white pb-[calc(80px_+_env(safe-area-inset-bottom,0px))] md:pb-0 ${syote ? 'teema-mv' : ''}`} style={{ background: '#0a0a0c' }}>
      {/* ── HEADER ── */}
      {/* Karttanäkymässä yläpalkki on puhelimella piilossa: kartta täyttää
          ruudun (16.12.2026). Pois pääsee alavalikosta tai paluueleellä. */}
      <header className={`sticky top-0 z-30 border-b border-white/5 ${mode === 'map' ? 'hidden md:block' : ''} ${syote ? 'syote-yla' : ''} ${syote && ylaPiilossa && (mode === 'discover' || mode === 'restaurants') && !hakuAuki && !keyword ? 'piilossa' : ''}`} style={{ background: 'rgba(10,10,12,0.96)', backdropFilter: 'blur(20px)' }}>
        {/* ── Mobile header row 1: logo + actions ── */}
        {/* HANDOFF-mobiili §1 (24.9.2026): kuudesta 31 px napista jäi kaksi
            44 px nappia — ♥ Suosikit ja ⋯. Kieli, Lisää tapahtuma,
            Päiväilmoitukset ja Lataa sovellus ovat ⋯-valikon riveinä
            (ListSheet alla); Kartta-nappi poistui, koska Lista⇄Kartta-kytkin
            kattaa sen. Työpöydän rivi alla on ennallaan. */}
        <div className="md:hidden flex items-center justify-between px-4 pt-2.5 pb-1.5">
          <button onClick={palaaEtusivulle}
            aria-label={t('nav.home')} className="flex items-center gap-2 min-h-11 py-2">
            {/* Merkki tulee nimen PERÄÄN — se on nimen kysymysmerkki, ei
                erillinen ikoni. Aiemmin tässä oli indigo-laatta jossa luki M. */}
            <Logo size={16} />
          </button>
          <div className={`flex items-center ${syote ? 'gap-0.5' : 'gap-2'}`}>
            {/* Syöte-etusivu: haku on suurennuslasi, kenttä aukeaa alle. */}
            {syote && (
              <button
                onClick={() => setHakuAuki((a) => !a)}
                aria-label={t('feed.search')}
                aria-expanded={hakuAuki || !!keyword}
                // Syötteen ylärivi: pelkät ohuet kuvakkeet ilman kehystettyä
                // laatikkoa (omistaja 18.12.2026: "niin tyylikäs kuin olla voi").
                // Osuma-alue on yhä 44 px.
                className="w-11 h-11 flex items-center justify-center transition-colors"
                style={{ color: hakuAuki || keyword ? 'var(--kor-vaalea2)' : '#fff' }}
              >
                <Search size={23} strokeWidth={1.75} />
              </button>
            )}
            <button
              onClick={() => openOverlayMode('favorites')}
              title={t('fav.title')}
              aria-label={t('fav.title')}
              className={syote ? 'relative w-11 h-11 flex items-center justify-center transition-colors' : 'relative w-11 h-11 rounded-[14px] border flex items-center justify-center transition-all'}
              style={syote ? { color: mode === 'favorites' ? 'var(--kor-vaalea2)' : '#fff' } : {
                borderColor: mode === 'favorites' || favCount > 0 ? 'rgba(var(--kor-rgb),.45)' : 'rgba(255,255,255,.08)',
                background: mode === 'favorites' ? 'rgba(var(--kor-rgb),.15)' : favCount > 0 ? 'rgba(var(--kor-rgb),.08)' : 'rgba(255,255,255,.04)',
                color: 'var(--kor)',
              }}
            >
              {syote ? <Heart size={23} strokeWidth={1.75} /> : <Heart size={20} fill={favCount > 0 ? 'var(--kor)' : 'none'} />}
              {favCount > 0 && (
                <span className={`absolute ${syote ? 'top-[3px] right-[1px]' : '-top-[5px] -right-[5px]'} min-w-[18px] h-[18px] px-[5px] rounded-full text-[10px] font-black flex items-center justify-center text-white`} style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>{favCount}</span>
              )}
            </button>
            <button
              onClick={() => setSheet('more')}
              aria-label={t('more.title')}
              aria-haspopup="dialog"
              className={syote ? 'w-11 h-11 -mr-2 flex items-center justify-center text-white' : 'w-11 h-11 rounded-[14px] border border-white/8 bg-white/4 flex items-center justify-center text-white/70 transition-all'}
            >
              {syote ? <Ellipsis size={23} strokeWidth={1.75} /> : <Ellipsis size={20} />}
            </button>
          </div>
        </div>
        {/* ── Mobile header row 2: search (48 px, 14 px kulmat) ── */}
        <div id="mobiilihaku" className={`${syote && !hakuAuki && !keyword ? 'hidden' : 'md:hidden'} px-4 pb-3`}>
          <SearchBar
            size="lg"
            value={keyword}
            onChange={(v) => { setKeyword(v); if (v) { setMode('discover'); setMobileTab('discover'); setKoCat(null); setGuideView(null) } }}
            venueHits={localSearchHits.venues}
            activityHits={localSearchHits.activities}
            restaurantHits={localSearchHits.restaurants}
            onSelectVenue={showVenueEvents}
            onSelectActivity={handleSelectActivity}
            onSelectRestaurant={handleSelectRestaurant}
          />
        </div>
        {/* ── Syöte-etusivun nappirivi: päivä · lajit (kartta siirtyi
            alavalikkoon 16.12.2026) ──
            Korvaa puhelimella viiden päivänapin rivin, Lista/Kartta-kytkimen
            ja lajiruudukon (omistajan valinta 16.12.2026: "yksi nappirivi"). */}
        {syote && mode === 'discover' && !hakuIkkuna && (
          <div className="md:hidden flex gap-2 px-4 pb-2.5">
            {(() => {
              const paivaValittu = !!customDate || dateFilter !== 'today' || alkaenKlo !== null
              const lajiValittu = !!koCat
              const tyyli = (on: boolean) => on
                ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }
                : { background: 'transparent', border: '1px solid rgba(255,255,255,.16)', color: '#fff' }
              // Matalammat ja kevyemmät (18.12.2026): 40 px, 14 px, paino 500.
              const luokka = 'min-w-0 h-10 px-2.5 rounded-full text-[14px] font-semibold flex items-center justify-center gap-1'
              const vibe = VIBES.find((x) => x.id === koCat)
              return (
                <>
                  <button onClick={() => { setNowTs(esikatseluNyt()); setPaivaSheet(true) }} aria-haspopup="dialog" className={`${luokka} flex-1`} style={tyyli(paivaValittu)}>
                    {/* Kellonaika valittuna nappi näyttää sen: "Tänään 19.00" ei mahdu
                        (katkesi muotoon "Tänään 1…"), ja päivä näkyy otsikosta. */}
                    <span className="truncate">{alkaenKlo === null ? paivaNappi : `⏰ ${alkaenKlo === 'nyt' ? t('feed.time_now') : kloTeksti(alkaenKlo)}`}</span><ChevronDown size={16} className="shrink-0 opacity-70" />
                  </button>
                  <button onClick={() => setShowVibePanel(true)} aria-haspopup="dialog" className={`${luokka} flex-1`} style={tyyli(lajiValittu)}>
                    <span className="truncate">{vibe ? `${vibe.emoji} ${t(vibe.tKey as TranslationKey)}` : koCat === 'ilmainen' ? t('common.free') : t('feed.categories')}</span><ChevronDown size={16} className="shrink-0 opacity-70" />
                  </button>
                </>
              )
            })()}
          </div>
        )}

        {/* ── Desktop header: single row ── */}
        {/* max-w-7xl (ei 6xl): mitattu 24.9.2026 — 1152 px rivillä hakukenttä jäi
            124 px:iin (1024 px:ssä 74 px) eikä kirjoitettua tekstiä nähnyt. Emojit
            välilehdissä vasta xl:stä (säästää ~130 px kapeilla), hakukentällä
            vähimmäisleveys ja tulosvalikko omassa 380 px leveydessään. */}
        <div className="hidden md:flex max-w-7xl mx-auto px-4 py-3 items-center gap-3">
          <button onClick={palaaEtusivulle} aria-label={t('nav.home')} className="shrink-0 flex items-center gap-2">
            <Logo size={15} className="shrink-0" />
          </button>

          <div className="flex gap-0.5 bg-white/5 rounded-xl p-1">
            {/* IDEA-VÄLILEHTI POISTETTU VALIKOISTA (omistaja 16.12.2026: "idea sivu
                on nyt ehkä turha kun on tämä syöte"). Mitattu 16.11.–15.12.2026,
                2 228 käyntiä: sivu avattiin 63 kertaa, sieltä avattiin tapahtuma
                5 kertaa ja "Kiinnostaa" painettiin kerran. Näkymän koodi
                (IdeaView, mode 'idea') on tallessa; palautus = lisää 'idea'
                tähän ja alanavin listaan. */}
            {(['discover', 'restaurants', 'uutta', 'suunnitelma'] as AppMode[]).map((m) => (
              <button key={m} onClick={() => handleTab(m as typeof mobileTab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${mode === m ? 'text-white' : 'text-white/35 hover:text-white/65'}`}
                style={mode === m ? { background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' } : {}}>
                <span className="hidden xl:inline">{m === 'discover' ? '🏠' : m === 'idea' ? '🎲' : m === 'restaurants' ? '🍽' : m === 'uutta' ? '🆕' : '🗓'} </span>
                {m === 'discover' ? t('nav.home') : m === 'idea' ? t('nav.idea') : m === 'restaurants' ? t('nav.restaurants') : m === 'uutta' ? t('nav.uutta') : t('nav.suunnitelma')}
              </button>
            ))}
          </div>

          <div className="flex-1 min-w-[200px] max-w-lg">
            <SearchBar
            value={keyword}
            onChange={(v) => { setKeyword(v); if (v) { setMode('discover'); setMobileTab('discover'); setKoCat(null); setGuideView(null) } }}
            venueHits={localSearchHits.venues}
            activityHits={localSearchHits.activities}
            restaurantHits={localSearchHits.restaurants}
            onSelectVenue={showVenueEvents}
            onSelectActivity={handleSelectActivity}
            onSelectRestaurant={handleSelectRestaurant}
          />
          </div>

          <LanguageSwitch />
          <button
            onClick={handleBellClick}
            title={pushEnabled ? t('nav.notif_off') : t('nav.notif_on')}
            className={`shrink-0 p-2 rounded-xl border transition-all ${pushEnabled ? 'border-[color:var(--kor)]/60 bg-[color:var(--kor)]/15 text-[color:var(--kor-vaalea)]' : 'border-white/8 text-white/40 bg-white/4 hover:text-white/70'}`}
          >
            <Bell size={15} />
          </button>

          <InstallHeaderButton />
          <button
            onClick={() => openOverlayMode('map')}
            title={t('nav.map')}
            className={`relative shrink-0 p-2 rounded-xl border transition-all ${mode === 'map' ? 'border-[color:var(--kor)]/60 bg-[color:var(--kor)]/15' : 'border-white/8 bg-white/4 hover:text-white/70'}`}
          >
            <span className="text-[15px] leading-none">🗺</span>
          </button>

          <button
            onClick={() => openOverlayMode('favorites')}
            title={t('fav.title')}
            className={`relative shrink-0 p-2 rounded-xl border transition-all ${mode === 'favorites' ? 'border-[color:var(--kor)]/60 bg-[color:var(--kor)]/15' : 'border-white/8 bg-white/4 hover:text-white/70'}`}
          >
            <Heart size={15} fill={favCount > 0 ? 'var(--kor)' : 'none'} style={{ color: 'var(--kor)' }} />
            {favCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[9px] font-black flex items-center justify-center text-white" style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>{favCount}</span>
            )}
          </button>

          {/* Järjestäjän sisäänkäynti. Pelkkä "+" ei kertonut kenellekään mitä
              napista tapahtuu (omistaja 25.8.2026) — työpöydällä tilaa on, joten
              teksti on mukana. Mobiilissa sama toiminto on tekstillisenä
              painikkeena sisällön lopussa, koska yläpalkki on jo täynnä. */}
          <button onClick={() => setShowJarjestajaForm((p) => !p)}
            title={t('form.add_event_cta')}
            aria-label={t('form.add_event_cta')}
            className={`relative shrink-0 flex items-center gap-1.5 p-2 xl:pl-2.5 xl:pr-3 rounded-xl border text-[12.5px] font-bold transition-all ${showJarjestajaForm ? 'border-[color:var(--kor)]/60 bg-[color:var(--kor)]/15 text-[color:var(--kor-vaalea)]' : 'border-white/8 text-white/55 bg-white/4 hover:text-white/85'}`}>
            <Plus size={15} strokeWidth={2.5} />
            {/* Teksti vasta xl:stä (1280 px) ylöspäin. Mitattu 768 px:llä (25.8.):
                teksti kasvatti yläpalkin 877 px:iin ja sivu sai vaakavierityksen;
                mitattu 1024 px:llä (24.9.2026): lg-teksti + 200 px hakukenttä
                vuotivat yhä yli. Rivi on nowrap eikä shrink-0-nappi anna periksi,
                joten teksti piilotetaan kapealla ja tilalle jää sisällön
                tekstillinen painike (alempana, xl:hidden). */}
            <span className="hidden xl:inline whitespace-nowrap">{t('form.add_event_cta')}</span>
          </button>
        </div>

      </header>

      {/* ══ FAVORITES ══ */}
      {mode === 'favorites' && (
        <main className="max-w-2xl mx-auto px-4 pt-4 pb-24 space-y-4">
          {/* Heading + ‹ back */}
          <div className="flex items-center gap-3">
            <button onClick={goBack} aria-label={t('common.back')}
              className="shrink-0 w-11 h-11 md:w-[34px] md:h-[34px] rounded-full flex items-center justify-center border transition-all border-white/10 bg-white/8 hover:bg-white/14">
              <ChevronLeft size={18} className="text-white" />
            </button>
            <Heart size={22} fill="currentColor" style={{ color: 'var(--kor)' }} />
            <h1 className="font-black text-white leading-none" style={{ fontSize: 'clamp(1.6rem,5vw,2.4rem)', letterSpacing: '-0.03em' }}>
              {t('fav.title')}
            </h1>
            <span className="text-white/35 text-sm font-bold">· {favCount} {t('fav.saved_count')}</span>
          </div>

          {favorites.length === 0 ? (
            <div className="flex flex-col items-center py-20 gap-4 text-center">
              <Heart size={48} className="text-white/8" />
              <p className="text-white/30 font-bold">{t('fav.empty')}</p>
              <p className="text-white/15 text-sm">{t('fav.hint')}</p>
              <button onClick={() => { setMode('discover'); setMobileTab('discover'); setKoCat(null) }}
                className="px-5 py-2.5 rounded-full text-sm font-black text-white"
                style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>
                {t('fav.browse')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {[...favorites]
                .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
                .map((e) => {
                  const isToday = helsinkiDateOf(e.startTime) === helsinkiToday()
                  const timeStr = tuntematonAika(e.startTime) ? '' : new Date(e.startTime).toLocaleTimeString(lang === 'fi' ? 'fi-FI' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Helsinki' })
                  const dateStr = isToday ? t('date.today') : new Date(e.startTime).toLocaleDateString(lang === 'fi' ? 'fi-FI' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Helsinki' })
                  // div+role, EI <button>: rivin sisällä on <a>-lippulinkki, ja
                  // interaktiivinen elementti interaktiivisen sisällä on
                  // kielletty (a11y-auditointi 5.9.2026).
                  return (
                    <div key={e.id} onClick={() => avaa.venue(e)}
                      role="button" tabIndex={0}
                      onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); avaa.venue(e) } }}
                      className="w-full text-left rounded-2xl overflow-hidden flex gap-0 transition-all active:scale-[.99] cursor-pointer"
                      style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.07)' }}>
                      {e.image && (
                        <div className="relative shrink-0 w-28" style={{ aspectRatio: '3/4' }}>
                          <img src={e.image} alt={e.title} className="absolute inset-0 w-full h-full object-cover" />
                        </div>
                      )}
                      <div className="flex-1 p-4 space-y-1.5 min-w-0">
                        <div className="flex items-start gap-2 justify-between">
                          <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: 'rgba(var(--kor-rgb),.12)', color: 'var(--kor-vaalea)' }}>
                            {dateStr} {timeStr}
                          </span>
                          {e.isFree && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 shrink-0">{t('common.free_badge')}</span>
                          )}
                        </div>
                        <h3 className="font-black text-white text-sm leading-tight line-clamp-2" style={{ letterSpacing: '-0.01em' }}>{e.title}</h3>
                        {e.location?.name && (
                          <p className="text-white/35 text-xs truncate">{e.location.name}</p>
                        )}
                        {!e.isFree && e.price && (
                          <p className="text-white/30 text-xs">{e.price}</p>
                        )}
                        {(e.ticketUrl || e.infoUrl) && (
                          <a href={e.ticketUrl ?? e.infoUrl ?? '#'} target="_blank" rel="noopener noreferrer"
                            onClick={ev => {
                              ev.stopPropagation()
                              track(canBuyTickets(e) ? 'ticket_click' : 'external_click',
                                { surface: 'venue', eventId: e.id, label: e.title })
                            }}
                            className="inline-block text-[11px] font-black px-3 py-1 rounded-full text-white"
                            style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>
                            {canBuyTickets(e) ? `${t('detail.buy_tickets')} →` : `${t('common.more_info')} →`}
                          </a>
                        )}
                      </div>
                    </div>
                  )
                })}
            </div>
          )}
        </main>
      )}

      {/* ══ DISCOVER ══ */}
      {mode === 'discover' && (
        <main className="max-w-6xl mx-auto px-4 pt-5 pb-20 space-y-5">

          {/* City headline. mobiili-cq: otsikko skaalautuu sarakkeen (cqw) eikä
              ikkunan mukaan alle 768 px (HANDOFF-mobiili §2). */}
          <div className={`mobiili-cq ${syote && !poistoIlmoitusNakyy ? 'hidden md:block' : ''}`}>
            {(() => {
              // Sama ulkoasu kummassakin tapauksessa — vaihtuu vain elementti.
              const HeroTag = heroAsHeading ? 'h1' : 'div'
              return (
                <HeroTag className={`${syote ? 'hidden md:block ' : ''}font-black text-white leading-none select-none text-[clamp(2.8rem,12cqw,8rem)] md:text-[clamp(2.8rem,12vw,8rem)]`}
                  style={{ letterSpacing: '-0.04em' }}>
                  {municipality.toUpperCase()}
                  {/* SEO (5.11.2026): H1 oli pelkkä kaupungin nimi. Näkymätön
                      jatko kertoo hakukoneelle sivun aiheen; ulkoasu ei muutu. */}
                  {heroAsHeading && <span className="sr-only"> – {t('seo.h1_suffix')}</span>}
                </HeroTag>
              )
            })()}
            {/* MOBIILI: yksi alarivi vihreällä pisteellä — "{päivä} · {n}
                tapahtumaa tänään". Korvaa erillisen tilarivin heron yläpuolella
                (se on alla hidden md:flex). */}
            <p className={`${syote ? 'hidden' : 'md:hidden flex'} mt-1.5 items-center gap-2 text-[12px] font-bold uppercase`} style={{ color: 'rgba(255,255,255,.45)', letterSpacing: '.06em' }}>
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: '#5fd9a6', boxShadow: '0 0 8px rgba(95,217,166,.8)', animation: 'pulse-glow 2s ease-in-out infinite' }} />
              <span className="min-w-0 truncate">
                {/* Numeerinen kuukausi: "torstai 24. syyskuuta · 233 tapahtumaa tänään"
                    ei mahtunut 390 px:iin (mitattu 24.9.2026). */}
                {/* Kiinteät nimet (lib/helsinki-time), ei toLocaleDateString:
                    Safarin ICU antoi "torstai 5.11." ja palvelin "torstaina
                    5.11." → hydraatiovirhe joka Safari-latauksella (5.11.2026). */}
                {paivaOtsikkoLyhyt(new Date(), lang === 'en' ? 'en' : 'fi')}
                {lukuOdottaa && !haku
                  ? ` · ${t('discover.fetching_short')}`
                  : !loading && baseEvents.length > 0 && !haku
                    ? ` · ${baseEvents.length} ${dateFilter === 'today' || dateFilter === 'tonight' ? t('discover.events_today') : t('discover.events_count')}`
                    : ''}
              </span>
            </p>
            <p className="hidden md:block text-white/18 text-[11px] font-bold tracking-[0.3em] uppercase mt-1">
              {paivaOtsikkoPitka(new Date(), lang === 'en' ? 'en' : 'fi')}
              {/* Tuoreusleima: tapahtumamäärä ja kellonaika. Lähdemäärä ja
                  /lahteet-linkki POISTETTU julkisesta näkymästä (omistaja
                  3.9.2026: käyttäjän ei kuulu nähdä lähteitä eikä niiden
                  määrää). Lähteiden terveys valvotaan admin-puolella ja
                  UptimeRobot-kanarialla — "vajaa data ei saa olla
                  näkymätöntä" pätee yhä, mutta omistajalle, ei kävijälle. */}
              {fetchingFull ? (
                <span className="normal-case tracking-normal">{' · '}{t('discover.updating_sources')}</span>
              ) : generatedAt && sources.length > 1 ? (
                // Vain kellonaika. Tässä oli myös rajapinnan total ("201
                // tapahtumaa"), joka laskettiin ennen päivärajausta ja oli eri
                // luku kuin alla oleva tilarivi ("47 tapahtumaa tänään", omistaja
                // 30.12.2026: määrän pitää pitää paikkansa). Määrä kerrotaan
                // yhdessä paikassa: tilarivillä, samasta listasta kuin näkymä.
                <span className="normal-case tracking-normal">
                  {' · '}{t('discover.updated_at')} {formatTime(generatedAt, lang)}
                </span>
              ) : null}
            </p>
            {/* Näkyvä esittelylause kokeiltiin 5.11.2026 ja poistettiin samana
                päivänä (omistaja: puoliturha, vei puhelimella kaksi riviä
                päivävalintojen yltä). Hakukoneelle riittävät otsikko,
                kuvaus, h1-jatke "tapahtumat tänään" ja rakenteinen tieto. */}
            {/* Poistuneen tapahtuman ilmoitus (ks. poistunutTapahtuma). Näkyy
                niin kauan kuin kävijä on laskeutumistilassa: nimellä haettaessa
                alkuperäinen haku, ilman nimeä etusivu ennen omaa hakua. */}
            {poistoIlmoitusNakyy && poistunutTapahtuma && (
              <div role="status" className={`${syote ? 'md:mt-3' : 'mt-3'} flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 max-w-xl`}
                style={{ background: 'rgba(255,190,90,.07)', border: '1px solid rgba(255,190,90,.22)' }}>
                <span aria-hidden className="text-[14px] leading-5 shrink-0">ℹ️</span>
                <p className="text-[12.5px] md:text-[13px] leading-snug flex-1 min-w-0" style={{ color: 'rgba(255,255,255,.78)' }}>
                  {poistunutTapahtuma.nimi
                    ? t('event_removed.named').replace('{nimi}', `”${poistunutTapahtuma.nimi}”`)
                    : t('event_removed.unnamed')}
                  {' '}
                  <span style={{ color: 'rgba(255,255,255,.5)' }}>
                    {poistunutTapahtuma.nimi ? t('event_removed.search_hint') : t('event_removed.today_hint')}
                  </span>
                </p>
                <button onClick={() => setPoistoIlmoitusSuljettu(true)} aria-label={t('common.close')}
                  className="shrink-0 text-[13px] leading-5 px-1 -mr-1 rounded transition-colors hover:text-white"
                  style={{ color: 'rgba(255,255,255,.45)' }}>
                  ✕
                </button>
              </div>
            )}
          </div>

          {/* Date strip — PIILOSSA haun aikana: haku katsoo 90 pv eteenpäin,
              joten korostettu "Tänään" antaisi väärän kuvan siitä mitä
              tuloksissa näkyy (omistaja 25.8.2026). Valinta säilyy tilassa ja
              palaa näkyviin kun hakukenttä tyhjennetään. */}
          {!hakuIkkuna && (
          <div className={`${syote ? 'hidden md:flex' : 'flex'} flex-col md:flex-row md:items-center gap-2`}>
          {/* MOBIILI (HANDOFF-mobiili §2, 24.9.2026): päivächipit vaaka-
              vieritettävänä rivinä 44 px pillereinä + 📅-chip, ja Lista⇄Kartta
              koko leveyden kytkimenä alla. Korvaa päivä-pudotusvalikon
              (MobileDateMenu, 31.8.) ja erillisen kalenteri-ikonin. Aktiivinen
              chip vieritetään näkyviin (mobiiliChipitRef). Työpöydällä
              pilleririvi säilyy ennallaan. */}
          <div ref={mobiiliChipitRef} className={`${syote ? 'hidden' : 'flex md:hidden'} gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 pb-0.5 items-center min-w-0`}>
            {([
              { d: 'today' as DateFilter, label: t('date.today') },
              { d: 'tonight' as DateFilter, label: '🌙 ' + t('date.tonight_short') },
              { d: 'tomorrow' as DateFilter, label: t('date.tomorrow') },
              { d: 'weekend' as DateFilter, label: '🎉 ' + t('date.weekend') },
              { d: 'week' as DateFilter, label: t('date.week_short') },
            ]).map(({ d, label }) => {
              const on = dateFilter === d && !customDate && !customDateEnd
              return (
                <button key={d} data-active-date={on ? '1' : undefined}
                  onClick={() => { setDateFilter(d); setCustomDate(''); setCustomDateEnd('') }}
                  className={`shrink-0 h-11 px-[18px] rounded-full text-[14px] font-black whitespace-nowrap transition-all ${on ? 'text-white' : 'text-white/70'}`}
                  style={on
                    ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)', boxShadow: '0 4px 16px -4px rgba(var(--kor-hehku-rgb),.4)' }
                    : { background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.1)' }}>
                  {label}
                </button>
              )
            })}
            {/* 📅-chip avaa nykyisen kalenterin; valittu päivä näkyy chipin tekstinä.
                Kuukausi-ikkuna (laskeutumissivuilta) näytetään omana aktiivisena chippinä. */}
            {dateFilter === 'month' && !customDate && (
              <span className="shrink-0 h-11 px-[18px] rounded-full text-[14px] font-black text-white flex items-center" style={{ background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }}>📅 {t('date.month')}</span>
            )}
            <DatePicker chip size="md" value={customDate} valueEnd={customDateEnd} onChangeRange={handleRangeChange} onChange={(v) => { setCustomDate(v); setCustomDateEnd(''); setDateFilter(v ? 'custom' : 'today') }} />
          </div>
          <div ref={dateStripRef} className="hidden md:flex gap-2 overflow-x-auto scrollbar-none -ml-4 pl-4 items-center flex-1 min-w-0">
            {([
              { d: 'today' as DateFilter, label: t('date.today') },
              { d: 'tonight' as DateFilter, label: '🌙 ' + t('date.tonight_short') },
              { d: 'tomorrow' as DateFilter, label: t('date.tomorrow') },
              { d: 'weekend' as DateFilter, label: '🎉 ' + t('date.weekend') },
              { d: 'week' as DateFilter, label: t('date.week_short') },
            ]).map(({ d, label }) => {
              const isActive = dateFilter === d && !customDate && !customDateEnd
              return (
                <button key={d} data-active-date={isActive ? '1' : undefined}
                  onClick={() => { setDateFilter(d); setCustomDate(''); setCustomDateEnd('') }}
                  className={`shrink-0 px-4 py-2 rounded-full text-sm font-black transition-all ${
                    isActive ? 'text-white' : 'text-white/35 bg-white/5 hover:bg-white/8 hover:text-white/65'
                  }`}
                  style={isActive ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)', boxShadow: '0 4px 16px -4px rgba(var(--kor-hehku-rgb),.4)' } : {}}>
                  {label}
                </button>
              )
            })}
            <DatePicker size="md" value={customDate} valueEnd={customDateEnd} onChangeRange={handleRangeChange} onChange={(v) => { setCustomDate(v); setCustomDateEnd(''); setDateFilter(v ? 'custom' : 'today') }} />
          </div>
          {/* Lista⇄Kartta-kytkin — kartta on saman suodatetun listan
              näkymätila, ei erillinen piilossa oleva sivu (omistaja 8/2026).
              Kiinteä peukalovyöhykkeellä päivärivin oikeassa reunassa. */}
          <div className={syote ? 'hidden md:block md:shrink-0' : 'contents'}>
            <ListMapToggle view="list" onMap={() => openOverlayMode('map', 'toggle')} />
          </div>
          </div>
          )}

          {/* Aktiivinen filtteripalkki — ilmestyy kun kategoria valittu */}
          {(activeVibes.length > 0 || activeCategories.length > 0 || priceFilter !== 'all') && (
            <div className="flex items-center justify-between px-4 py-2.5 rounded-2xl"
              style={{ background: 'rgba(var(--kor-rgb),.08)', border: '1px solid rgba(var(--kor-rgb),.2)' }}>
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-black text-[13px]" style={{ color: 'var(--kor-vaalea)' }}>
                  {activeFilterLabel}
                </span>
                {/* Osittaisella datalla (siemen/pikatulos) lukumäärä on väärä:
                    "Yöelämä · 4 tapahtumaa" vaihtui 3 s päästä 147:ksi
                    (3.12.2026). Näytetään luku vasta kun kaikki lähteet ovat tulleet. */}
                {osittainen || loading ? (
                  <HakuKesken />
                ) : (
                  <span className="text-[12px]" style={{ color: 'rgba(255,255,255,.3)' }}>
                    · {discoverEvents.length} {t('discover.events_count')}
                  </span>
                )}
              </div>
              <button
                onClick={clearFilters}
                className="text-[12px] font-black flex-shrink-0 ml-3 px-3 py-1 rounded-full transition-all"
                style={{ color: 'rgba(255,255,255,.4)', border: '1px solid rgba(255,255,255,.1)' }}
              >
                {t('discover.exit_search')}
              </button>
            </div>
          )}


          {/* ── Loading skeleton — näkyy vain kun tapahtumia ei vielä ole ── */}
          {loading && baseEvents.length === 0 && (
            <div className="space-y-5">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 13, height: 13, borderRadius: '50%', border: '1.5px solid rgba(var(--kor-rgb),.2)', borderTopColor: 'var(--kor)', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />
                <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,.55)', letterSpacing: '-0.01em' }}>{t('discover.loading_events')}</span>
              </div>
              {[0, 1, 2].map(i => (
                <div key={i} className="space-y-3">
                  <div className="h-4 rounded-lg skeleton-shimmer" style={{ width: 80 + i * 24 }} />
                  <div className="flex gap-3 overflow-x-auto scrollbar-none -mx-4 px-4">
                    {[0, 1, 2, 3].map(j => (
                      <div key={j} className="shrink-0 w-40 rounded-[18px] skeleton-shimmer" style={{ aspectRatio: '3/4', flexShrink: 0 }} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ═══ KATEGORIAN PYSTYLISTA (koCat) — ← Takaisin + rikkaat kortit ═══ */}
          {/* ═══ OPAS ETUSIVUN SISÄLLÄ (guideView) ═══ */}
          {guideView && !koCat && !haku && !hoodFilter && activeVibes.length === 0 && activeCategories.length === 0 && priceFilter === 'all' && (
            <GuideInlineView slug={guideView} initialSlug={initialGuide} initialData={initialGuideData} onBack={() => setGuideView(null)}
              onSwitch={setGuideView} onEventClick={avaa.guide} />
          )}

          {koCat && !guideView && !haku && !hoodFilter && activeVibes.length === 0 && activeCategories.length === 0 && priceFilter === 'all' && (
            <section className="space-y-4">
              <div className="flex items-center gap-3">
                <button onClick={() => setKoCat(null)}
                  className="shrink-0 flex items-center gap-1.5 h-11 px-4 text-[14px] md:h-auto md:px-3.5 md:py-2 md:text-[13px] rounded-full font-black text-white/85 md:text-white/70 hover:text-white transition-all"
                  style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
                  ← {t('common.back')}
                </button>
                <h2 className="font-black text-white text-[19px] leading-none" style={{ letterSpacing: '-0.02em' }}>
                  {koCat === 'seuraavaksi'
                    ? `⏰ ${t('next.pill')}`
                    : koCat === 'kaikki'
                    ? `📋 ${t('discover.all_events')}`
                    : koCat === 'ilmainen'
                    ? `🎁 ${t('discover.free_events')}`
                    : `${VIBES.find(v => v.id === koCat)?.emoji ?? ''} ${(() => { const vb = VIBES.find(v => v.id === koCat); return vb ? t(vb.tKey as TranslationKey) : '' })()}`}
                </h2>
                {/* Haku kesken (pikatulos näkyvissä): EI lukumäärää kuin valmiina —
                    "· 3" muuttui "· 19":ksi sekuntien päästä (omistaja 24.9.2026). */}
                {lukuOdottaa && koCatEvents.length > 0 ? (
                  <HakuKesken />
                ) : !((loading || fetchingFull) && koCatEvents.length === 0) && (
                  <span className="text-white/30 text-[13px] font-bold">· {koCatEvents.length}</span>
                )}
              </div>
              {(loading || fetchingFull) && koCatEvents.length === 0 ? (
                /* Haku kesken (esim. päivävalinnan vaihto) — skeleton eikä
                   ennenaikainen "Ei tuloksia" */
                <div className="space-y-4">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 13, height: 13, borderRadius: '50%', border: '1.5px solid rgba(var(--kor-rgb),.2)', borderTopColor: 'var(--kor)', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,.55)', letterSpacing: '-0.01em' }}>{t('discover.loading_events')}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[0, 1, 2, 3].map(i => (
                      <div key={i} className="rounded-2xl skeleton-shimmer" style={{ aspectRatio: '3/4' }} />
                    ))}
                  </div>
                </div>
              ) : koCatEvents.length === 0 ? (
                <div className="space-y-6">
                  <div className="flex flex-col items-center pt-12 pb-2 text-center gap-3">
                    <span className="text-4xl">🫥</span>
                    <p className="text-white/40 font-bold">{t('discover.no_filter_match')}</p>
                    <p className="text-white/20 text-sm">{t('discover.quiet_sub')}</p>
                  </div>
                  {/* Tulevat samasta kategoriasta — PosterCard näyttää
                      päivämerkin, joten "milloin" näkyy suoraan kortista. */}
                  {koCatTulevat === null ? (
                    <div className="flex justify-center py-4">
                      <Loader2 size={18} className="animate-spin text-white/30" />
                    </div>
                  ) : koCatTulevat.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="font-black text-white text-[16px]" style={{ letterSpacing: '-0.01em' }}>
                        {t('discover.upcoming_title')}
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-start">
                        {koCatTulevat.map((e) => (
                          <PosterCard key={e.id} event={e} onClick={avaa.grid}
                            distance={geo.coords && e.location?.lat && e.location?.lon
                              ? haversineKm(geo.coords.lat, geo.coords.lon, e.location.lat, e.location.lon)
                              : undefined} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : koCat === 'seuraavaksi' && seuraavaksiJako ? (
                /* Aikajärjestysnäkymä: ALKAVAT ensin (näkymän lupaus), sitten
                   käynnissä olevat. Kellonajan perässä "25 min päästä". */
                <div className="space-y-6">
                  {seuraavaksiJako.alkavat.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="font-black text-white text-[16px]" style={{ letterSpacing: '-0.01em' }}>
                        {t('next.upcoming')}
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-start">
                        {seuraavaksiJako.alkavat.map((e) => (
                          <EventCard key={e.id} event={e} onClick={avaa.grid} aikaLisa={alkaaTeksti(e)}
                            distance={geo.coords && e.location?.lat && e.location?.lon
                              ? haversineKm(geo.coords.lat, geo.coords.lon, e.location.lat, e.location.lon)
                              : undefined} />
                        ))}
                      </div>
                    </div>
                  )}
                  {seuraavaksiJako.kaynnissa.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="font-black text-white/70 text-[16px]" style={{ letterSpacing: '-0.01em' }}>
                        {t('next.ongoing')}
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-start">
                        {seuraavaksiJako.kaynnissa.map((e) => (
                          <EventCard key={e.id} event={e} onClick={avaa.grid}
                            distance={geo.coords && e.location?.lat && e.location?.lon
                              ? haversineKm(geo.coords.lat, geo.coords.lon, e.location.lat, e.location.lon)
                              : undefined} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                {/* PUHELIMEN SYÖTE-ETUSIVU: tiiviit rivit ruudukon tilalla
                    (components/TapahtumaRivi). Ruudukko jää työpöydälle ja
                    hakusivuille (/tapahtumat/keikka), joihin kosketaan vasta
                    Search Console -vertailun jälkeen. */}
                {syote && (
                  <div className="md:hidden -mt-1">
                    {avattuSarja && (
                      <div className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 mb-1 border border-[#f59e0b]/40 bg-[#f59e0b]/10">
                        <p className="text-white font-black text-[15px]">🎪 {avattuSarja.nimi} <span className="text-white/50 font-semibold">· {avattuSarja.tapahtumat.length} {t('series.shows')}</span></p>
                        <button type="button" onClick={() => setAvattuSarja(null)} aria-label={t('common.close')}
                          className="text-white/60 text-[16px] font-bold w-11 h-11 rounded-lg">✕</button>
                      </div>
                    )}
                    {(avattuSarja ? avattuSarja.tapahtumat : ryhmitaSarjat(koCatEvents)).map((r) => (
                      'tyyppi' in r
                        ? <SarjaRivi key={r.avain} ryhma={r} onOpen={avaaSarja} />
                        : <TapahtumaRivi key={r.id} event={r} onOpen={avaa.grid} naytaPaiva={montaPaivaa} />
                    ))}
                    {osittainen && !avattuSarja && <RiviSkeletonit n={3} />}
                  </div>
                )}
                {/* Responsiivinen ruudukko: 2 mobiili · 3 tabletti · 4 desktop */}
                <div className={`${syote ? 'hidden md:grid' : 'grid'} grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-start`}>
                  {/* Festivaalisarja eri paikoissa (HCF 2026: 11 näytöstä/pv) yhtenä
                      korttina — ei hakusanan ollessa päällä, koska silloin käyttäjä
                      on jo sarjan sisällä ja haluaa nähdä näytökset. */}
                  {avattuSarja && (
                    <div className="col-span-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3 border border-[#f59e0b]/40 bg-[#f59e0b]/10">
                      <p className="text-white font-black text-[14px]">🎪 {avattuSarja.nimi} <span className="text-white/50 font-semibold">· {avattuSarja.tapahtumat.length} {t('series.shows')}</span></p>
                      <button type="button" onClick={() => setAvattuSarja(null)} aria-label={t('common.close')}
                        className="text-white/60 hover:text-white text-sm font-bold px-2 py-1 rounded-lg hover:bg-white/10">✕</button>
                    </div>
                  )}
                  {(avattuSarja ? avattuSarja.tapahtumat : haku ? koCatEvents : ryhmitaSarjat(koCatEvents)).map((r) => (
                    'tyyppi' in r ? (
                      <SarjaKortti key={r.avain} ryhma={r} onOpen={avaaSarja} />
                    ) : (
                      <EventCard key={r.id} event={r} onClick={avaa.grid}
                        distance={geo.coords && r.location?.lat && r.location?.lon
                          ? haversineKm(geo.coords.lat, geo.coords.lon, r.location.lat, r.location.lon)
                          : undefined} />
                    )
                  ))}
                  {osittainen && !avattuSarja && <KorttiSkeletonit n={4} />}
                </div>
                </>
              )}
              {/* Museo on ainoa peruskategoria jossa PAIKAT kuuluvat tapahtumien
                  perään (omistaja 23.9.2026) — ks. components/MuseoOsio. */}
              {koCat === 'museo' && !haku && <MuseoOsio />}
            </section>
          )}

          {/* ═══ ETUSIVU (koFront) — hero → ruudukko → kompaktit rivit → aihepiirit ═══ */}
          {!koCat && !guideView && !haku && !hoodFilter && activeVibes.length === 0 && activeCategories.length === 0 && priceFilter === 'all' && (
            <>
              {/* Tilarivi: vihreä pulssipiste + päivän tapahtumamäärä */}
              {/* Mobiilissa sama tieto on HELSINKI-otsikon alarivillä (§2). */}
              {!loading && baseEvents.length > 0 && !haku && (
                <div className="hidden md:flex items-center gap-2 -mb-1">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: '#5fd9a6', boxShadow: '0 0 8px rgba(95,217,166,.8)', animation: 'pulse-glow 2s ease-in-out infinite' }} />
                  {/* Osittaisella datalla luku olisi siemenen koko ("80 tapahtumaa
                      tänään" → 215). Rivi pysyy paikallaan, jotta mikään ei hypi. */}
                  <span className="text-[13px] font-bold" style={{ color: 'rgba(255,255,255,.55)' }}>
                    {lukuOdottaa
                      ? t('discover.fetching_short')
                      : `${baseEvents.length} ${dateFilter === 'today' || dateFilter === 'tonight' ? t('discover.events_today') : t('discover.events_count')}`}
                  </span>
                </div>
              )}

              {/* "✦ TULOSSA": kärkinosto ennen heroa (omistaja 27.10.2026, ansaintamalli).
                  Esiladattu palvelimella, joten näkyy heti — ei odota tapahtumahakua. */}
              {initialNostot && initialNostot.length > 0 && (
                syote
                  ? <div className="hidden md:block"><TulossaNosto nostot={initialNostot} onOpen={avaa.promo} /></div>
                  : <TulossaNosto nostot={initialNostot} onOpen={avaa.promo} />
              )}

              {/* SYÖTE (puhelin): otsikko + isot kortit parhaasta alkaen.
                  ✦ Tulossa -nosto on syötteen sisällä toisen kortin jälkeen,
                  jotta ensimmäinen ruutu on päivän vahvin tapahtuma. */}
              {syote && (
                <div className="md:hidden">
                  {(() => {
                    const SyoteTag = heroAsHeading ? 'h1' : 'h2'
                    const tanaan = dateFilter === 'today' || dateFilter === 'tonight'
                    return (
                      <div className="pb-1">
                        {/* Kaupunki näkyviin ensimmäiseen ruutuun (omistaja 30.12.2026):
                            somesta tuleva kävijä ei muuten näe, että kyse on Helsingistä.
                            Tavallinen kappale, EI otsikko: h1 on alla (ks. heroAsHeading). */}
                        <p data-kaupunki className="text-[11px] font-black uppercase tracking-[.2em] mb-1" style={{ color: 'rgba(255,255,255,.62)' }}>Helsinki</p>
                        <SyoteTag className="text-[16px] font-bold text-white">
                          <span aria-hidden style={{ color: 'var(--kor)' }}>✦ </span>{picksHeading}
                          {heroAsHeading && <span className="sr-only"> – {t('feed.h1_place')} – {t('seo.h1_suffix')}</span>}
                        </SyoteTag>
                        {/* Vain määrä (omistaja 30.12.2026): päivä lukee jo päivänapissa
                            ja otsikossa. Luku on sama lista, jonka "Näytä kaikki" avaa
                            (baseEvents). Vähimmäiskorkeus pitää rivin paikallaan, kun
                            luku vielä puuttuu (lataus), ettei syöte hypähdä. */}
                        <p className="text-[13px] font-medium mt-0.5 min-h-[1.5em]" style={{ color: 'rgba(255,255,255,.62)' }}>
                          {lukuOdottaa || loading
                            ? t('discover.fetching_short')
                            : baseEvents.length > 0
                              ? `${baseEvents.length} ${tanaan ? t('discover.events_today') : t('discover.events_count')}`
                              : ''}
                        </p>
                        {/* Kellonaikavalinta näkyy vain, kun se on päällä: valinta
                            tehdään päivänapin valikosta, ja tästä sen saa pois. */}
                        {alkaenKlo !== null && (
                          <button type="button" onClick={() => valitseAlkaen(null)} aria-label={`${alkaenTeksti}. ${t('feed.time_clear')}`}
                            className="mt-3 h-11 pl-4 pr-3 rounded-full text-[16px] font-black text-white inline-flex items-center gap-2"
                            style={{ background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)' }}>
                            <span>⏰ {alkaenTeksti}</span><X size={18} className="shrink-0 opacity-80" aria-hidden />
                          </button>
                        )}
                      </div>
                    )
                  })()}
                  {loading || (syoteOdottaaKokoDataa && osittainen) || valiOdottaa ? (
                    <div aria-hidden className="pt-3">
                      {[0, 1].map((i) => (
                        <div key={i} className="pb-7">
                          <div className="-mx-4 aspect-[4/3] animate-pulse" style={{ background: 'rgba(255,255,255,.05)' }} />
                          <div className="h-6 w-2/3 rounded-lg mt-4 animate-pulse" style={{ background: 'rgba(255,255,255,.07)' }} />
                          <div className="h-5 w-1/3 rounded-lg mt-2 animate-pulse" style={{ background: 'rgba(255,255,255,.05)' }} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Syote
                      key={alkaenKlo === null ? 'parhaat' : `alkaen-${alkaenKlo}`}
                      seuraavaksi={seuraavaksi}
                      huominenHaussa={huominenHaussa}
                      tyhjaTeksti={tamaPaiva ? undefined : t('feed.time_empty')}
                      events={baseEvents}
                      osittainen={osittainen}
                      onOpen={avaa.feed}
                      onNaytaKaikki={() => { setKoCat('kaikki'); window.scrollTo(0, 0) }}
                      naytaPaiva={montaPaivaa}
                      tanaan={tamaPaiva ? helsinkiToday() : undefined}
                      valiin={initialNostot && initialNostot.length > 0 ? <TulossaNosto nostot={initialNostot} onOpen={avaa.promo} /> : undefined}
                      kuvatOdottavat={!!selectedEvent}
                    />
                  )}
                </div>
              )}

              {/* HERO: 🎸 Illan keikat — pyyhkäistävä, 5 nostoa */}
              {!loading && (syote ? <div className="hidden md:block"><HeroSwiper events={heroGigs} onOpen={avaa.hero} eiKuvaaPuhelimella /></div> : <HeroSwiper events={heroGigs} onOpen={avaa.hero} />)}

              {/* Kategoriaruudukko */}
              {!loading && baseEvents.length > 0 && (
                <section className={syote ? 'hidden md:block' : undefined}>
                  <div className="flex items-baseline justify-between mb-3">
                    {/* Otsikko elää päivävalinnan mukana — "Tapahtumat tänään"
                        Huomenna-suodattimella oli virhe */}
                    {/* Tapahtumasivulla (/e/, initialEvent) sama teksti ilman
                        otsikkoelementtiä: Googlen mukaan 52 tapahtumasivua kilpaili
                        haulla "helsinki tapahtumat tänään" (Search Console
                        11.12.2026), koska jokaisella oli otsikko "Tapahtumat
                        tänään". Ulkoasu on täsmälleen sama. */}
                    <GridOtsikko className="font-black text-white text-[18px]" style={{ letterSpacing: '-0.02em' }}>
                      {/* Illalla-suodattimella "Tapahtumat illalla" (HANDOFF-mobiili §2;
                          sama otsikkoelementti työpöydällä). */}
                      {t(dateFilter === 'today' ? 'discover.grid_title'
                        : dateFilter === 'tonight' ? 'discover.grid_title_tonight'
                        : dateFilter === 'tomorrow' ? 'discover.grid_title_tomorrow'
                        : dateFilter === 'weekend' ? 'discover.grid_title_weekend'
                        : dateFilter === 'week' ? 'discover.grid_title_week'
                        : 'discover.grid_title_generic')}
                    </GridOtsikko>
                    <span className="hidden md:inline text-[12px] font-bold text-white/30">{t('discover.grid_sub')}</span>
                  </div>
                  {/* MOBIILI (HANDOFF-mobiili §2): 7 kategoriaa + 8. ruutu "+6 lisää",
                      joka avaa aihepiiripaneelin — se korvaa "Kaikki aihepiirit"
                      -pillerin. Työpöydällä 8. ruutu on Taide kuten ennen. */}
                  <div className="grid grid-cols-4 gap-2">
                    {HOME_GRID_TILES.map(({ id, tint }, i) => {
                      const vibe = VIBES.find(v => v.id === id)
                      if (!vibe) return null
                      const viimeinen = i === HOME_GRID_TILES.length - 1
                      return (
                        <button key={id} onClick={() => setKoCat(id)}
                          className={`${viimeinen ? 'hidden md:flex' : 'flex'} flex-col items-center justify-center gap-2 md:gap-1.5 min-h-[84px] md:min-h-0 rounded-[16px] py-4 px-1 transition-transform active:scale-95`}
                          style={{
                            background: `radial-gradient(120% 100% at 50% 0%, rgba(${tint},.16), rgba(255,255,255,.03) 70%)`,
                            border: '1px solid rgba(255,255,255,.07)',
                          }}>
                          <span className="text-[28px] md:text-[26px] leading-none">{vibe.emoji}</span>
                          <span className="text-[12px] md:text-[11px] font-black text-white/85 text-center leading-tight">{t(vibe.tKey as TranslationKey)}</span>
                        </button>
                      )
                    })}
                    <button onClick={() => setShowVibePanel(true)}
                      aria-label={t('discover.all_vibes')}
                      className="flex md:hidden flex-col items-center justify-center gap-2 min-h-[84px] rounded-[16px] py-4 px-1 transition-transform active:scale-95"
                      style={{ background: 'rgba(var(--kor-rgb),.08)', border: '1.5px dashed rgba(var(--kor-rgb),.45)' }}>
                      {/* +N = aihepiiripaneelin laatat (VIBES + Ilmaiseksi) miinus näkyvät 7 */}
                      <span className="text-[24px] leading-none font-black" style={{ color: 'var(--kor-vaalea)' }}>+{VIBES.length + 1 - (HOME_GRID_TILES.length - 1)}</span>
                      <span className="text-[12px] font-black text-center leading-tight" style={{ color: 'var(--kor-vaalea)' }}>{t('discover.more_tiles')}</span>
                    </button>
                  </div>
                  {/* "Kaikki tapahtumat"- ja "Ilmaiseksi"-leveät napit POISTETTU
                      (omistaja 25.8.): Ilmaiseksi on aihepiiripaneelin tiili,
                      koko listan avaa paneelin "Näytä kaikki tapahtumat". */}
                </section>
              )}

              {/* 🎨 Kaikki aihepiirit + 📍 Kaupunginosat — HETI kategorioiden
                  alla, jotta ne näkee ilman koko sivun vieritystä (omistajan
                  pyyntö). Kaupunginosa suodattaa tapahtumat tässä näkymässä,
                  ei vie erilliselle sivulle. */}
              {/* MOBIILI (HANDOFF-mobiili §2): kaksi rinnakkaista 52 px nappia,
                  jotka avaavat bottom sheetin (ListSheet alla). Korvaa kolme
                  pilleriä ja niiden pudotusvalikot; Kaikki aihepiirit on
                  ruudukon "+6 lisää" -laatassa. */}
              {!loading && baseEvents.length > 0 && (
                <div className={`${syote ? 'hidden' : 'grid md:hidden'} grid-cols-2 gap-2.5`}>
                  <button onClick={() => setSheet('hoods')} aria-haspopup="dialog"
                    className="flex items-center justify-center gap-2 h-[52px] rounded-[16px] text-[15px] font-black text-white transition-transform active:scale-[.98]"
                    style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
                    <span className="text-[18px] leading-none">📍</span>{t('discover.neighborhoods')}
                  </button>
                  <button onClick={() => setSheet('guides')} aria-haspopup="dialog"
                    className="flex items-center justify-center gap-2 h-[52px] rounded-[16px] text-[15px] font-black text-white transition-transform active:scale-[.98]"
                    style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
                    <span className="text-[18px] leading-none">🧭</span>{t('discover.guides')}
                  </button>
                </div>
              )}
              {!loading && baseEvents.length > 0 && (
                <div className="hidden md:flex justify-center gap-1 sm:gap-2 pt-1 flex-nowrap sm:flex-wrap">
                  <div className="relative">
                    <button onClick={() => { setShowGuideMenu(false); setShowHoodMenu((v) => !v) }}
                      className="flex items-center gap-1 sm:gap-2 px-2 py-2.5 text-[11px] sm:px-5 sm:py-3 sm:text-[13.5px] rounded-full font-black text-white transition-all active:scale-95"
                      style={{ background: 'rgba(255,255,255,.07)', border: '1px solid rgba(255,255,255,.12)' }}>
                      📍 {t('discover.neighborhoods')}
                      <span className="text-white/40">▾</span>
                    </button>
                    {showHoodMenu && hoodMenuList}
                  </div>
                  {/* Kaikki aihepiirit KESKELLÄ (omistaja 3.9.2026) — täysi nimi. */}
                  <button onClick={() => setShowVibePanel(true)}
                    className="flex items-center gap-1 sm:gap-2 px-2 py-2.5 text-[11px] sm:px-5 sm:py-3 sm:text-[13.5px] rounded-full font-black text-white transition-all active:scale-95"
                    style={{ background: 'rgba(255,255,255,.07)', border: '1px solid rgba(255,255,255,.12)' }}>
                    🎨 {t('discover.all_vibes')}
                    <span className="text-white/40">▾</span>
                  </button>
                  <div className="relative">
                    <button onClick={() => { setShowHoodMenu(false); setShowGuideMenu((v) => !v) }}
                      className="flex items-center gap-1 sm:gap-2 px-2 py-2.5 text-[11px] sm:px-5 sm:py-3 sm:text-[13.5px] rounded-full font-black text-white transition-all active:scale-95"
                      style={{ background: 'rgba(255,255,255,.07)', border: '1px solid rgba(255,255,255,.12)' }}>
                      🧭 {t('discover.guides')}
                      <span className="text-white/40">▾</span>
                    </button>
                    {showGuideMenu && (
                      <>
                        <button className="fixed inset-0 z-40 cursor-default" aria-label={t('common.close')}
                          onClick={() => setShowGuideMenu(false)} />
                        <div className="absolute z-50 mt-2 right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 w-56 rounded-2xl p-1.5"
                          style={{ background: 'rgba(18,18,22,.98)', border: '1px solid rgba(255,255,255,.12)', boxShadow: '0 18px 44px -12px rgba(0,0,0,.85)' }}>
                          {/* Yökerhot EI kuulu tähän — se on jo etusivun
                              Yöelämä-kategoria ja Ravintolat-välilehden tyyppi
                              (omistajan huomio: tuplakama). */}
                          {/* Oppaat avautuvat ETUSIVUN SISÄLLÄ (ei /saunat-navigointia) —
                              SEO-sivut säilyvät Googlelle, valikko pitää käyttäjän tässä. */}
                          {naytettavatOppaat().map((slug) => {
                            const g = GUIDE_META[slug]
                            return (
                              <button key={slug}
                                onClick={() => {
                                  track('guide_open', { label: slug })
                                  setGuideView(slug); setShowGuideMenu(false)
                                }}
                                className="w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-bold text-white/75 hover:text-white hover:bg-white/6 transition-colors">
                                <span className="text-base leading-none">{g.emoji}</span>
                                <span className="min-w-0">
                                  {t(g.titleKey)}
                                  <span className="block text-[10.5px] font-medium text-white/35 truncate">{t(g.subKey)}</span>
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}


              {/* ⏰ Seuraavaksi-banneri — MÄÄRÄNPÄÄ, ei valikko: siksi oma
                  koko leveyden muoto eikä pilleri ▾-valikkorivissä (omistaja
                  6.9.2026: pilleririvistä oppii "näistä aukeaa valikko", ja
                  suoraan näkymään vievä nappi rikkoi sen). */}
              {/* Parhaat poiminnat — iso ruudukko (korvaa vaakakarusellit). Otsikko
                  elää aikavälin mukaan; sisältö kuratoitu (kuvalliset/keikat/festarit). */}
              {!loading && bestPicks.length > 0 && (
                <section className={syote ? 'hidden md:block' : undefined}>
                  <div className="flex items-center md:items-baseline gap-2 mb-3">
                    <h2 className="font-black text-white text-[19px] md:text-[18px]" style={{ letterSpacing: '-0.02em' }}>
                      {picksHeading}
                    </h2>
                    <span className="text-[14px]" style={{ color: 'var(--kor-vaalea)' }}>✦</span>
                    {osittainen && <HakuKesken />}
                    {/* Seuraavaksi — pieni linkki otsikon oikealla (omistaja
                        6.9.2026): ei saa sekoittua ▾-valikkopillereihin.
                        Mobiilissa 44 px napautusalue (HANDOFF-mobiili §2). */}
                    <button onClick={() => { setShowHoodMenu(false); setShowGuideMenu(false); setKoCat('seuraavaksi'); window.scrollTo(0, 0) }}
                      className="ml-auto shrink-0 min-h-11 md:min-h-0 py-2.5 md:py-0 text-[14px] md:text-[13px] font-black transition-colors hover:brightness-125"
                      style={{ color: 'var(--kor-vaalea)' }}>
                      ⏰ {t('next.pill')} →
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-start">
                    {avattuSarja && (
                      <div className="col-span-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3 border border-[#f59e0b]/40 bg-[#f59e0b]/10">
                        <p className="text-white font-black text-[14px]">🎪 {avattuSarja.nimi} <span className="text-white/50 font-semibold">· {avattuSarja.tapahtumat.length} {t('series.shows')}</span></p>
                        <button type="button" onClick={() => setAvattuSarja(null)} aria-label={t('common.close')}
                          className="text-white/60 hover:text-white text-sm font-bold px-2 py-1 rounded-lg hover:bg-white/10">✕</button>
                      </div>
                    )}
                    {(avattuSarja ? avattuSarja.tapahtumat : ryhmitaSarjat(bestPicks)).map((r) => (
                        'tyyppi' in r ? (
                          <SarjaKortti key={r.avain} ryhma={r} onOpen={avaaSarja} />
                        ) : (
                          <EventCard key={r.id} event={r} onClick={avaa.picks}
                        distance={geo.coords && r.location?.lat && r.location?.lon
                          ? haversineKm(geo.coords.lat, geo.coords.lon, r.location.lat, r.location.lon)
                          : undefined} />
                        )
                      ))}
                    {osittainen && !avattuSarja && <KorttiSkeletonit n={4} />}
                  </div>
                </section>
              )}

              {/* Vaihe 2 kesken: sama sanamuoto kuin listojen otsikoissa */}
              {fetchingFull && baseEvents.length > 0 && (
                <div className="flex items-center justify-center gap-2 py-3">
                  <Loader2 size={14} className="animate-spin text-white/30" />
                  <span className="text-white/30 text-[13px]">{t('discover.fetching_all')}</span>
                </div>
              )}

            </>
          )}

          {/* Kaupunginosaotsikko: "Tapahtumat Kalliossa" + vaihto ja poisto —
              näkymä pysyy tapahtumasivuna, vain kaupunginosa vaihtuu. */}
          {hoodFilter && (
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="font-black text-white text-[22px]" style={{ letterSpacing: '-0.02em' }}>
                📍 {t('discover.events_in')} {lang === 'en'
                  ? (etsiAlue(hoodFilter)?.nimiEn ?? NEIGHBORHOODS.find((n) => n.id === hoodFilter)?.name ?? '')
                  : (etsiAlue(hoodFilter)?.inessiivi ?? NEIGHBORHOOD_INESSIVE[hoodFilter] ?? '')}
              </h2>
              {osittainen && discoverEvents.length > 0 ? (
                <HakuKesken />
              ) : !loading && !fetchingFull && (
                <span className="text-[13px] font-bold text-white/35">{discoverEvents.length}</span>
              )}
              <div className="relative">
                <button onClick={() => (etsiAlue(hoodFilter) ? setSheet('hoods') : setShowHoodMenu((v) => !v))}
                  className="text-[12px] font-bold px-3 py-1.5 rounded-full transition-colors"
                  style={{ background: 'rgba(255,255,255,.06)', color: 'rgba(255,255,255,.6)', border: '1px solid rgba(255,255,255,.1)' }}>
                  {t('common.change')}
                </button>
                {showHoodMenu && hoodMenuList}
              </div>
              <button onClick={() => { setHoodFilter(null); setShowHoodMenu(false) }}
                aria-label={t('discover.clear_hood')}
                className="text-[12px] font-bold px-3 py-1.5 rounded-full transition-colors"
                style={{ background: 'rgba(255,255,255,.06)', color: 'rgba(255,255,255,.6)', border: '1px solid rgba(255,255,255,.1)' }}>
                ✕
              </button>
            </div>
          )}

          {/* Suodatetun näkymän lataustila: vaihe 1 on ohi (skeleton poissa)
              mutta täysi haku kesken eikä osumia vielä ole — ilman tätä
              paikkahaku ("Paikan kaikki tapahtumat") näytti 2–3 s tyhjää. */}
          {(haku || hoodFilter || activeVibes.length > 0 || activeCategories.length > 0 || priceFilter !== 'all') && discoverEvents.length === 0 && (loading || fetchingFull || hakuKesken || osittainen) && (
            <div className="flex items-center justify-center gap-2 py-10">
              <div style={{ width: 13, height: 13, borderRadius: '50%', border: '1.5px solid rgba(var(--kor-rgb),.2)', borderTopColor: 'var(--kor)', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,.55)' }}>{t('discover.loading_events')}</span>
            </div>
          )}
          {/* Korttien paikat näkyviin latauksen ajaksi: aihepiirisivulle (esim.
              /tapahtumat/yoelama) Googlesta tullut näki muuten 2–3 s lähes
              tyhjän ruudun. Sama ruudukko kuin tuloksilla, joten sisältö ei hypi. */}
          {!haku && (hoodFilter || activeVibes.length > 0 || activeCategories.length > 0 || priceFilter !== 'all') && discoverEvents.length === 0 && (loading || osittainen) && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-start">
              <KorttiSkeletonit n={8} />
            </div>
          )}

          {/* ── Flat grid — näkyy kun hakusana, kategoria, vibe tai Nyt menossa valittu ── */}
          {(haku || hoodFilter || activeVibes.length > 0 || activeCategories.length > 0 || priceFilter !== 'all') && discoverEvents.length > 0 && (
            <section>
              {/* Hakuotsikko: kertoo että tulokset ovat KAIKILTA tulevilta
                  päiviltä, ei valitulta päivältä — muuten laskuri ja
                  päivävalinta jäisivät ristiriitaisiksi. */}
              {haku && (
                <div className="flex items-baseline gap-2 mb-3 flex-wrap">
                  <h2 className="font-black text-white text-[18px]" style={{ letterSpacing: '-0.02em' }}>
                    &quot;{haku}&quot;
                  </h2>
                  {/* Luku vasta kun kaikki sivut on haettu: "55 tulevaa tapahtumaa"
                      vaihtui 270:ksi kesken lukemisen (/joulu-helsingissa, 3.12.2026). */}
                  {hakuKesken || osittainen || fetchingFull ? (
                    <HakuKesken />
                  ) : (
                    <span className="text-[13px] font-bold text-white/40">
                      {discoverEvents.length} {discoverEvents.length === 1 ? t('discover.upcoming_event') : t('discover.upcoming_events')}
                    </span>
                  )}
                  {/* Selkeä reitti etusivulle (omistaja 5.11.2026): hakutilaan
                      laskeutunut ei löytänyt pois. Teksti nimeää kohteen, ei
                      mekanismia ("Etusivulle", ei "Poistu hausta"), koska Googlesta
                      tullut ei tiedä olevansa haussa — ja nappi tekee saman kuin
                      logo: koko näkymä oletukseen. */}
                  <button onClick={palaaEtusivulle}
                    className="text-[12px] font-black flex-shrink-0 ml-auto px-3 py-1 rounded-full transition-all"
                    style={{ color: 'rgba(255,255,255,.4)', border: '1px solid rgba(255,255,255,.1)' }}>
                    {t('discover.to_home')}
                  </button>
                </div>
              )}
              {/* Puhelimen syöte-etusivu: hakutulokset samoina riveinä kuin
                  lajinäkymä. Haku kattaa useita päiviä, joten päivä näkyy. */}
              {syote && (
                <div className="md:hidden -mt-1">
                  {discoverEvents.slice(0, nayttoRaja).map((e) => (
                    <TapahtumaRivi key={e.id} event={e} onOpen={avaa.search} naytaPaiva={!!haku || montaPaivaa} />
                  ))}
                </div>
              )}
              <div className={`${syote ? 'hidden md:grid' : 'grid'} grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-start`}>
                {discoverEvents.slice(0, nayttoRaja).map(e => (
                  <PosterCard key={e.id} event={e} onClick={avaa.search}
                    distance={geo.coords && e.location?.lat && e.location?.lon
                      ? haversineKm(geo.coords.lat, geo.coords.lon, e.location.lat, e.location.lon)
                      : undefined} />
                ))}
                {osittainen && discoverEvents.length > 0 && <KorttiSkeletonit n={4} />}
              </div>
              <div ref={sentinelRef} className="h-1" />
              {(loading || fetchingFull || hakuKesken) && <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-white/30" /></div>}
            </section>
          )}

          {/* ── Virhetila: haku epäonnistui — ei harhaanjohtavaa "ei tapahtumia" -tilaa ── */}
          {!loading && !fetchingFull && error && (
            <div className="rounded-2xl p-6 text-center space-y-3 my-6" style={{ background: 'rgba(255,80,80,.06)', border: '1px solid rgba(255,80,80,.2)' }}>
              <p className="text-4xl">📡</p>
              <p className="text-white font-black text-lg">{t('discover.load_error')}</p>
              <p className="text-white/50 text-sm font-semibold">{error}</p>
              <button onClick={() => window.location.reload()}
                className="rounded-xl px-5 py-3 font-black text-white"
                style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>
                {t('common.retry')}
              </button>
            </div>
          )}

          {/* ── Nyt menossa: tyhjä tila — ilman tätä alue jäisi selittämättä tyhjäksi ── */}
          {/* Tyhjä tila: kun jokin suodatin (haku/kaupunginosa/aihepiiri/hinta) on
              päällä, ratkaisee SUODATETTU tulos — muuten "Ei tuloksia haulle X"
              ei näkyisi koskaan, koska pakassa on aina tapahtumia. */}
          {!loading && !fetchingFull && !hakuKesken && !osittainen && !error && !koCat && !guideView &&
            ((haku || hoodFilter || activeVibes.length > 0 || activeCategories.length > 0 || priceFilter !== 'all')
              ? discoverEvents.length === 0
              : baseEvents.length === 0) && (
            <EmptyState
              keyword={haku}
              activeVibes={activeVibes}
              activeCategories={activeCategories}
              priceFilter={priceFilter}
              dateFilter={hakuIkkuna ? 'search' : dateFilter}
              onClear={clearFilters}
              onDateChange={(d) => { setDateFilter(d); setCustomDate('') }}
            />
          )}


          {/* JÄRJESTÄJÄN SISÄÄNKÄYNTI MOBIILISSA. Yläpalkissa toiminto on vain
              "+"-ikonina. Mitattu 390 px:n leveydellä: rivillä on brändi (115 px)
              ja viisi painiketta (203 px), joten vapaata on 40 px kun teksti
              vaatisi ~90 px. Omistajan vaatimus 25.8.2026: "jos ei mahdu niin
              asetella selkeästi että lisää tapahtuma" — tässä se on tekstinä.
              Yläpalkin nappi näyttää tekstin vasta xl:stä ylöspäin, joten tämä
              on näkyvissä siihen asti — mutta VAIN md–xl (iPad, kapea läppäri):
              alle 768 px sama toiminto on ⋯-valikon tekstirivinä "Lisää
              tapahtuma" (HANDOFF-mobiili §1, 24.9.2026), eikä samaa
              kontrollia näytetä kahdesti. */}
          <button
            onClick={() => setShowJarjestajaForm(true)}
            className="hidden md:flex xl:hidden w-full items-center justify-center gap-2 py-3.5 rounded-2xl text-[13.5px] font-black text-white/70 border transition-all active:scale-[.99]"
            style={{ background: 'rgba(255,255,255,.04)', borderColor: 'rgba(255,255,255,.09)' }}
          >
            <Plus size={16} strokeWidth={2.5} />
            {t('form.add_event_cta')}
          </button>

          {/* Uutiskirjelomake POISTETTU näkyvistä (omistaja 2.9.2026: 0 tilausta
              30 päivässä ~2 700 kävijällä — "vanhanaikainen tähän sovellukseen").
              Push-ilmoitukset ovat tämän sovelluksen uutiskirje. Taustaputket
              (tilaus-API, peruutuslinkit, Brevo) jäävät: kannassa on yksi
              tilaaja jonka peruutuslinkin pitää toimia, ja paluu on yksi
              import-rivi jos mieli muuttuu. */}

        </main>
      )}

      {/* ══ IDEA ══ */}
      {mode === 'idea' && (
        <IdeaView
          nostot={initialNostot}
          events={filteredEvents}
          onShowOnMap={(lat, lon, name, type) => handleShowOnMap(lat, lon, name, type)}
          onEventClick={avaa.idea}
        />
      )}

      {/* ══ MAP ══ */}
      {mode === 'map' && (
        <main className="md:px-2 md:pt-2 pb-0">
          {/* Lista⇄Kartta-rivi vain työpöydällä: puhelimella kartta on
              alavalikon välilehti. */}
          <div className="hidden md:flex items-center gap-3 px-2 pb-2">
            {/* Paluunuoli VAIN työpöydällä (omistaja 24.9.2026): mobiilissa se on
                turha — alanavi ja paluuele (useTaaksepain) hoitavat paluun, ja
                nuoli työnsi koko leveyden Lista⇄Kartta-kytkimen ruudun yli. */}
            <button onClick={goBack} aria-label={t('common.back')}
              className="hidden md:flex shrink-0 w-[34px] h-[34px] rounded-full items-center justify-center border transition-all border-white/10 bg-white/8 hover:bg-white/14">
              <ChevronLeft size={18} className="text-white" />
            </button>
            {/* Sama Lista⇄Kartta-kytkin kuin discover-näkymässä — takaisin
                listaan pääsee yhdellä napautuksella, ei vain ‹-napilla. */}
            <ListMapToggle view="map" onList={goBack} />
          </div>
          <MapView events={karttaTapahtumat} eventsLoading={loading || fetchingFull} onEventClick={avaa.map} mapTarget={mapTarget} onTargetConsumed={() => setMapTarget(null)} {...karttaKonteksti} opasSlug={karttaOpasSlug}
            onKarttaValinta={karttaValinta} onUserPos={setKarttaSijainti}
            initialDateFilter={
              // Listan päivävalinta tulee mukaan karttaan: kartta näyttää
              // samat tapahtumat. Kartta tuntee nyt myös tonight ja weekend
              // (8.9.2026), joten ne välitetään sellaisenaan — aiemmin ne
              // litistyivät today/week-ikkunoihin ja illan rajaus katosi.
              // 'range' ja 'search' eivät ole kartan käsitteitä → custom /
              // kuukausi. Syvälinkki (mapTarget) avaa kuukauden, jotta
              // kohdepinni varmasti näkyy.
              mapTarget ? 'month'
              // Jamit-opas näyttää 30 päivän ikkunan, joten kartalle sama —
              // muuten listan "Tänään" rajaisi kartan lähes tyhjäksi.
              : guideView === 'jamit' ? 'month'
              : dateFilter === 'tonight' ? 'tonight'
              : dateFilter === 'tomorrow' ? 'tomorrow'
              : dateFilter === 'weekend' ? 'weekend'
              : dateFilter === 'week' ? 'week'
              : dateFilter === 'month' ? 'month'
              : dateFilter === 'custom' || dateFilter === 'range' ? 'custom'
              : 'today'
            }
            initialCustomDate={(dateFilter === 'custom' || dateFilter === 'range') && !mapTarget ? customDate : ''} />
        </main>
      )}

      {/* ══ RESTAURANTS ══ */}
      {mode === 'restaurants' && <RestaurantsView onShowOnMap={(lat, lon, name) => handleShowOnMap(lat, lon, name, 'restaurant')} jumpToId={jumpToRestaurant?.id} jumpToKey={jumpToRestaurant} onSuodatinMuutos={setRestSuodatin} alkuValinta={restSuodatin} otsikkoH2={!heroAsHeading} syote={syote}
        onAvaaUutta={syote ? () => avaaUutta('restaurants') : undefined} />}

      {/* ══ ACTIVITIES ══ */}
      {/* ══ UUTTA HELSINGISSÄ ══ */}
      {mode === 'uutta' && <UuttaView onTakaisin={uuttaLahde ? suljeUutta : undefined} rajaus={uuttaLahde === 'restaurants' ? 'ruoka' : undefined} />}

      {/* ══ SUUNNITELMA ══ */}
      {mode === 'suunnitelma' && <SuunnitelmaView onAvaaTapahtuma={avaa.plan} onSiirryOsioon={handleTab} />}

      {/* ── MOBILE NAV ── */}
      {/* HANDOFF-mobiili §4: 80 px + safe-area (korkeus KASVAA safe-arealla,
          jotta iPhonen kotipalkki ei syö napeista mitään), ikoni 22 px,
          teksti 11 px / 800, Suunnitelma-välilehdessä askelten lukumäärä. */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-white/7"
        style={{ background: 'rgba(10,10,12,0.94)', backdropFilter: 'blur(18px)', height: 'calc(80px + env(safe-area-inset-bottom, 0px))', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {/* KARTTA UUTTA-VÄLILEHDEN TILALLA (omistaja 16.12.2026). Uutta: "se on
            hyvä mutta siellä ei uusiudu hirveän usein" (noin 10 kohdetta
            kuukaudessa; 16.11.–16.12.2026 välilehden avasi 22 kävijää noin
            1 400:sta, eikä kukaan palannut toisena päivänä). Se avataan nyt
            valikoista: Lajit (tapahtumat) ja Selaa (ravintolat); syötteen
            kortti kokeiltiin ja hylättiin. Kartan sisältö vaihtuu joka päivä,
            ja alavalikosta se aukeaa joka välilehdeltä tapahtumilla
            (karttaNavista); paluuele vie takaisin lähtövälilehdelle. */}
        <div className="grid grid-cols-4 h-full">
          {([
            // VIIVAKUVAKKEET EMOJIEN TILALLA (malli, omistaja 16.12.2026:
            // "useissa kännykkäsovelluksissa ei ole tällaisia, esim.
            // Instagram"). Emojit (🏠 🍽 🗺 🗓) piirtää puhelin itse, joten ne
            // näyttivät erilaisilta eri puhelimissa, toivat ruudun pysyvimpään
            // kohtaan omat värinsä eivätkä voineet näyttää valintaa. Nämä
            // ovat samaa sarjaa kuin yläpalkin suurennuslasi ja sydän.
            // Valittu: sininen, paksumpi viiva ja ohut liukuviiva yläreunassa.
            // Ravintolat-välilehden poistoa kokeiltiin mallina 18.12.2026, ja
            // omistaja päätti pitää sen (21.12.2026: "jätetään ravintolat
            // välilehti").
            { tab: 'discover' as const,     Kuvake: House,         labelKey: 'nav.home'        },
            { tab: 'restaurants' as const,   Kuvake: Utensils,      labelKey: 'nav.restaurants' },
            { tab: 'map' as const,           Kuvake: KarttaKuvake,  labelKey: 'map.toggle_map'  },
            { tab: 'suunnitelma' as const,   Kuvake: CalendarDays,  labelKey: 'nav.suunnitelma' },
          ] as const).map(({ tab, Kuvake, labelKey }) => {
            // Valikosta avattu Uutta korostaa välilehden, josta sinne tultiin.
            const isActive = (mobileTab === 'uutta' && uuttaLahde ? uuttaLahde : mobileTab) === tab
            return (
              <button key={tab} onClick={() => { if (tab !== 'map') handleTab(tab); else if (mode !== 'map') openOverlayMode('map', 'nav') }}
                aria-current={isActive ? 'page' : undefined}
                className="relative flex flex-col items-center justify-center gap-[6px] transition-all"
                style={{ color: isActive ? 'var(--kor-vaalea)' : 'rgba(255,255,255,0.6)' }}>
                {isActive && <span aria-hidden className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-8 rounded-full" style={{ background: 'var(--rengas)' }} />}
                <span className="relative leading-none">
                  <Kuvake aria-hidden size={25} strokeWidth={isActive ? 2.3 : 1.7} />
                  {tab === 'suunnitelma' && suunnitelmaAskeleita > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-[5px] rounded-full text-[10px] font-black flex items-center justify-center text-white"
                      style={{ background: 'var(--kor-nappi)', color: 'var(--kor-nappi-teksti)' }}>
                      {suunnitelmaAskeleita}
                    </span>
                  )}
                </span>
                {/* Skaalautuva koko: 5 suomenkielistä sanaa on ahdas rivi, ja
                    iPhonen näytön zoomaus / Safarin sivuzoomi kutistaa loogista
                    leveyttä — kiinteä koko leikkasi "Suunnitelma"-sanan
                    (omistajan havainto 6.9.2026). clamp pitää tekstin lokerossaan;
                    yläraja 11 px HANDOFFin mukaan. */}
                <span className="font-extrabold whitespace-nowrap" style={{ fontSize: 'clamp(9px, 2.9vw, 11px)', letterSpacing: '-0.01em' }}>{t(labelKey)}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {/* Aihepiiripaneeli — valinta avaa kategorian pystylistan (koCat) */}
      <VibePanel
        open={showVibePanel}
        active={koCat ? [koCat] : []}
        onToggle={(id) => {
          // Lajien käyttö tilastoihin: ennen tätä napautuksia ei kirjattu,
          // joten valikon järjestystä ei voinut perustaa käyttöön.
          if (id !== 'kaikki') track('category', { surface: 'lajit', label: id })
          setKoCat(id === 'kaikki' ? null : id)
          setShowVibePanel(false)
        }}
        puhelin={syote ? {
          ...lajivalikko,
          onOpas: (slug) => { track('guide_open', { surface: 'lajit', label: slug }); setShowVibePanel(false); setKoCat(null); setGuideView(slug as GuideSlug) },
        } : undefined}
        onClear={() => setKoCat(null)}
        onClose={() => setShowVibePanel(false)}
        onShowAll={() => { setKoCat('kaikki'); setShowVibePanel(false) }}
        alaosa={syote ? (
          // Kaupunginosat ja Uutta ovat lajivalikon alaosassa (omistajan
          // valinta 16.12.2026: "kaikki napin taakse"). Oppaat-nappi poistui:
          // oppaat ovat laattoina lajien joukossa (lib/lajivalikko).
          <div className="grid grid-cols-2 gap-2.5 md:hidden">
            <button onClick={() => { setShowVibePanel(false); setSheet('hoods') }} aria-haspopup="dialog"
              className="col-span-2 flex items-center gap-2.5 h-[52px] px-4 rounded-[16px] text-[15px] font-black text-white"
              style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
              <span className="text-[18px] leading-none">📍</span>{t('discover.neighborhoods')}
              <span aria-hidden className="ml-auto opacity-60">→</span>
            </button>
            {/* Uutta Helsingissä: oma rivi eikä lajiruutu, koska se avaa toisen
                näkymän eikä rajaa päivän tapahtumia (omistaja 16.12.2026). */}
            <button onClick={() => { setShowVibePanel(false); avaaUutta('discover') }}
              className="col-span-2 flex items-center gap-2.5 h-[52px] px-4 rounded-[16px] text-[15px] font-black text-white"
              style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)' }}>
              <span className="text-[18px] leading-none">🆕</span>{t('uutta.title')}
              <span aria-hidden className="ml-auto opacity-60">→</span>
            </button>
          </div>
        ) : undefined}
      />
      {syote && (
        <PaivaSheet open={paivaSheet} onClose={() => setPaivaSheet(false)} dateFilter={dateFilter} customDate={customDate} customDateEnd={customDateEnd}
          onKuukausi={(alku, loppu) => { handleRangeChange(alku, loppu); setPaivaSheet(false); window.scrollTo(0, 0) }}
          alkaen={alkaenKlo} tunnit={alkaenTunnit} naytaNyt={tamaPaiva} onAlkaen={valitseAlkaen}
          onPika={(d) => { setDateFilter(d); setCustomDate(''); setCustomDateEnd(''); setPaivaSheet(false); window.scrollTo(0, 0) }}
          onPaiva={(pv) => { setCustomDate(pv); setCustomDateEnd(''); setDateFilter('custom'); setPaivaSheet(false); window.scrollTo(0, 0) }} />
      )}

      {/* Mobiilin bottom sheetit (HANDOFF-mobiili §1, §2, §9). Renderöidään
          vain kun tarvitaan — ListSheet on aina DOM:issa auki/kiinni-
          animaation takia, mutta kolme suljettua sheetiä on halpa. */}
      <ListSheet open={sheet === 'more'} onClose={() => setSheet(null)} title={t('more.title')}
        rivit={[
          { id: 'lang', emoji: '🌐', title: t('more.lang'), sub: t('more.lang_sub'), onClick: () => { setSheet(null); kieli.handle() } },
          { id: 'add', emoji: '➕', title: t('form.add_event_cta'), sub: t('more.add_event_sub'), onClick: () => { setSheet(null); setShowJarjestajaForm(true) } },
          { id: 'notif', emoji: '🔔', title: t('more.notif_title'), sub: pushEnabled ? t('more.notif_sub_on') : t('more.notif_sub'), active: pushEnabled, onClick: () => { setSheet(null); void handleBellClick() } },
          // Asennettuna rivi puuttuu — sama sääntö kuin yläpalkin napilla.
          // Rivi AVAA ASENNUSLEVYN (InstallSheet) eikä reititä /lataa-sivulle:
          // levyn sulku + router.push samassa tikissä hävitti siirtymän
          // (paluupinon back() ehti ennen pushStatea; mitattu tuotannosta
          // 4.10.2026, "painoi asenna sovellus, ei tullut ohjeita"). Levystä
          // levyyn siirtyminen on paluupinon jonossa turvallista.
          ...(asennus.installed ? [] : [{ id: 'install', emoji: '📲', title: t('dl.nav'), sub: t('more.install_sub'), onClick: () => setSheet('install') }]),
        ]} />
      <InstallSheet open={sheet === 'install'} onClose={() => setSheet(null)} />
      <ListSheet open={sheet === 'hoods'} onClose={() => setSheet(null)} title={t('discover.neighborhoods')}
        rivit={syote
          // Syöte-etusivu: 14 kaupunginosaa tiivistettynä 7 alueeksi, joiden
          // rajat eivät mene päällekkäin (lib/alueet). Toinen rivi kertoo,
          // mitä alue sisältää (paikannimiä, ei olettamia sisällöstä).
          ? ALUEET.map((a) => ({
            id: a.id, title: lang === 'en' ? a.nimiEn : a.nimi, sub: a.sisaltaa, active: hoodFilter === a.id,
            onClick: () => { track('category', { surface: 'alueet', label: a.id }); setSheet(null); setKoCat(null); setGuideView(null); setHoodFilter(a.id); window.scrollTo(0, 0) },
          }))
          : NEIGHBORHOODS.map((n) => ({
            // Vain nimi (omistaja 24.9.2026: ei kuvia eikä olettamia sisällöstä).
            id: n.id, title: n.name, active: hoodFilter === n.id,
            onClick: () => { setSheet(null); setHoodFilter(n.id); window.scrollTo(0, 0) },
          }))} />
      <ListSheet open={sheet === 'guides'} onClose={() => setSheet(null)} title={t('discover.guides')}
        rivit={naytettavatOppaat().map((slug) => {
          const g = GUIDE_META[slug]
          return {
            id: slug, emoji: g.emoji, title: t(g.titleKey), sub: t(g.subKey), active: guideView === slug,
            // Sama mittaus kuin työpöydän valikossa; opas avautuu etusivun sisällä.
            onClick: () => { track('guide_open', { label: slug }); setSheet(null); setGuideView(slug) },
          }
        })} />
      {/* Toast "✓ Lisätty suunnitelmaan" + Näytä (HANDOFF-mobiili §5): Näytä
          sulkee paneelin ja avaa Suunnitelma-välilehden. Osiovaihto purkaa
          myös Ravintolat-/opasnäkymän omat paneelit. */}
      <ToastHost onToiminto={(tyyppi) => {
        if (tyyppi === 'nayta-suunnitelma') { setSelectedEvent(null); handleTab('suunnitelma') }
        // Idea-sivun "✓ Lisätty Kiinnostaviin" → Näytä vierittää listaan
        // (section-elementin scroll-mt pitää otsikon kiinteän yläpalkin alla).
        else if (tyyppi === 'nayta-kiinnostavat') {
          document.getElementById(KIINNOSTAVAT_ELEMENTTI_ID)?.scrollIntoView({
            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
            block: 'start',
          })
        }
      }} />

      <EventDetailPanel event={paneelinTapahtuma} kuvausLatautuu={kuvausLatautuu} onClose={() => setSelectedEvent(null)}
        onShowVenueEvents={showVenueEvents} avattuHeti={!!initialEvent}
        etaisyysKm={karttaSijainti && selectedEvent?.location?.lat != null && selectedEvent.location.lon != null
          ? haversineMeters(karttaSijainti[0], karttaSijainti[1], selectedEvent.location.lat, selectedEvent.location.lon) / 1000
          : null}/>
      <InstallBanner korttiAuki={!!selectedEvent} />

      {showEiTieda && (
        <EiTiedaModal
          events={filteredEvents}
          mode={eiTiedaMode}
          onClose={() => setShowEiTieda(false)}
          onSelect={(e) => { avaa.eitieda(e); setShowEiTieda(false) }}
        />
      )}

      {showJarjestajaForm && (
        <JarjestajaForm onClose={() => setShowJarjestajaForm(false)} />
      )}
    </div>
  )
}

// ── Pysyvä latausnappi yläpalkissa ──────────────────────────────────────────
// Omistaja 1.9.2026: asennusmahdollisuuden pitää olla esillä KOKO AJAN, ei
// vain silloin kun selain sattuu tarjoamaan asennuskehotteen. Nappi näkyy
// aina paitsi jo asennetussa sovelluksessa. Jos selain tukee suoraa
// asennusta, nappi avaa kehotteen heti; muuten se vie /lataa-sivulle, jossa
// on laitekohtaiset ohjeet (iPhonelle asennus on AINA käsin Jaa-valikosta —
// Apple ei tarjoa asennus-APIa, joten suoraa nappia ei voi olla olemassa).
const alwaysFalse = () => false
const nolla = () => 0
const lueSuunnitelmaMaara = () => lueSuunnitelma().askeleet.length

/** Asennustoiminto hookkina työpöydän yläpalkin napille (HANDOFF-mobiili §1).
 *  Mobiilin ⋯-valikon rivi avaa InstallSheetin (ks. rivi), joten tätä ei
 *  kutsuta avoimen levyn alta — /lataa-siirtymä on täällä turvallinen. */
function useInstallAction() {
  const { lang } = useLanguage()
  const router = useRouter()
  const prompt = useSyncExternalStore(subscribeInstall, getInstallPrompt, getInstallPromptServer)
  const installed = useSyncExternalStore(subscribeInstall, isInstalled, alwaysFalse)

  async function install() {
    // Jaettu kehote (lib/install): tyhjentää tapahtuman käytön jälkeen,
    // kirjaa hyväksynnän. null = kehotetta ei ole → ohjesivu.
    // Android (esim. tabletti työpöytänäkymässä): Play-kauppaan. iPhone ja
    // iPad eivät tule tähän haaraan (lib/install).
    if (detectPlatform() === 'android') {
      kirjaaPlaySiirtyma('header')
      window.open(PLAY_URL, '_blank', 'noopener')
      return
    }
    if (prompt && (await naytaAsennuskehote('header')) !== null) return
    router.push(lang === 'en' ? '/en/download' : '/lataa')
  }
  return { installed, install }
}

function InstallHeaderButton() {
  const { t } = useLanguage()
  const { installed, install: handleClick } = useInstallAction()
  if (installed) return null

  return (
    <button onClick={handleClick} title={t('dl.nav')} aria-label={t('dl.nav')}
      className="relative p-2 rounded-xl border transition-all border-white/8 bg-white/4 text-white/40 hover:text-white/70">
      <Download size={15} />
    </button>
  )
}

// Mobiilin päivä-PUDOTUSVALIKKO (MobileDateMenu, 31.8.2026) poistettiin
// 24.9.2026: HANDOFF-mobiili §2 palautti vaakavieritettävän chippirivin 44 px
// pillereinä, ja aktiivinen chip vieritetään näkyviin (mobiiliChipitRef) —
// se oli alkuperäisen pilleririvin ongelma ("Viikonloppu jäi ruudun
// ulkopuolelle").

// ── Haku kesken -merkinnät ──────────────────────────────────────────────────
// Pikatulos (LinkedEvents, 1. päivä) näkyy väliaikana ennen täyttä hakua (46
// lähdettä). Ilman näitä käyttäjä luki "· 3" lopullisena, ehti selata pois ja
// lista hyppäsi "· 19":ään sekuntien päästä (omistaja 24.9.2026). Sama
// sanamuoto ja skeleton joka listalla, jotta tila tunnistetaan kaikkialla.
function HakuKesken() {
  const { t } = useLanguage()
  // Lyhyt sana: otsikkorivillä ("← Takaisin · 🎸 Keikka · …") pitkä teksti
  // rivittyi 390 px:ssä kahdelle riville (mitattu 24.9.2026).
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-bold whitespace-nowrap" style={{ color: 'var(--kor-vaalea)' }} aria-live="polite">
      <Loader2 size={12} className="animate-spin" />
      {t('discover.fetching_short')}
    </span>
  )
}

function KorttiSkeletonit({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="rounded-2xl skeleton-shimmer" style={{ aspectRatio: '3/4' }} aria-hidden />
      ))}
    </>
  )
}

// ── Lista⇄Kartta-kytkin ─────────────────────────────────────────────────────
// Kartta on saman suodatetun listan näkymätila, ei erillinen piilossa oleva
// sivu (omistajan päätös 8/2026: kartan löydettävyys mobiilissa). Sama
// komponentti discover-näkymän päivärivissä ja karttamoodin ylätunnisteessa.
// Aktiivisen puolen napilla ei ole käsittelijää — se on tila, ei toiminto.
function ListMapToggle({ view, onList, onMap }: {
  view: 'list' | 'map'
  onList?: () => void
  onMap?: () => void
}) {
  const { t } = useLanguage()
  // Mobiilissa koko leveyden segmenttikytkin (2 × 42 px, HANDOFF-mobiili §2),
  // työpöydällä kompakti pilleri kuten ennen.
  return (
    <div className="flex w-full min-w-0 md:w-auto md:shrink-0 rounded-full p-[3px] md:p-0.5 border border-white/10" style={{ background: 'rgba(255,255,255,0.05)' }}>
      {([['list', '📋', 'map.toggle_list'], ['map', '🗺', 'map.toggle_map']] as const).map(([v, emoji, key]) => (
        <button key={v}
          onClick={v === 'list' ? onList : onMap}
          className={`flex-1 md:flex-none h-[42px] md:h-auto px-3 md:py-1.5 rounded-full text-[14px] md:text-xs font-black transition-all whitespace-nowrap ${view === v ? 'text-white' : 'text-white/55 md:text-white/40 hover:text-white/70'}`}
          style={view === v ? { background: 'var(--valittu)', color: 'var(--valittu-teksti)', border: 'var(--valittu-kehys)', boxShadow: '0 2px 10px -2px rgba(var(--kor-hehku-rgb),.5)' } : {}}>
          {emoji} {t(key)}
        </button>
      ))}
    </div>
  )
}
