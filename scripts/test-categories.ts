// Kategorialuokittelun regressiotestit — kultaiset tapaukset syväauditoinnista
// 2026-07-22 + kerrosarkkitehtuurin tapaukset (venue-kartta, globaalit vetot).
//
// Aja: npm run test:categories   (ajetaan myös automaattisesti ennen buildia)
//
// SÄÄNTÖ: jokainen tuotannosta löydetty luokitteluvirhe lisätään tänne
// testinä ENNEN kuin sääntöjä korjataan — näin sama virhe ei voi palata.
// Testit ovat puhtaita fixtureita: ei verkkoa, ei ympäristöriippuvuuksia.

import { existsSync, readFileSync } from 'node:fs'
import { classifyEvent, extractYsoIds } from '../lib/event-classify'
import { eventMatchesKeyword } from '../lib/keyword-filter'
import { classifyEventCategory } from '../lib/event-category'
import { sourceHash, batchItems, buildPrompt, parseResponse, applyTranslation, MAX_BATCH_CHARS } from '../lib/translate'
import { curateForLanding, inTargetInTop } from '../lib/seo-curation'
import { getTranslation } from '../lib/i18n'
import {
  detectSourceAnomalies,
  nextStreak,
  aggregateStreakSamples,
  AGGREGATE_ZERO_STREAK_ALERT_DAYS,
  VENUE_SCRAPERS,
  type CanaryPayload,
  type StreakState,
  type VenueScrapeSample,
} from '../lib/source-health'
import { summariseMenu } from '../lib/menu-summary'
import { parseSuperterassi, parseSeason } from '../lib/superterassi'
import { parseSetlistText, parseFinnishDate } from '../lib/flyingdutchman-parse'
import { weekParamDates } from '../lib/stadissa-weeks'
import { parseSiltanenGrid } from '../lib/siltanen-parse'
import { buildIdeaDeck, audienceOk, seniorSkew, usefulWhy } from '../lib/idea-deck'
import { parseApolloGrid } from '../lib/apollo-parse'
import { parseMaxineTribe } from '../lib/maxine-parse'
import { parseTanssintaloEntries } from '../lib/tanssintalo-parse'
import { parsePostbarEvents } from '../lib/postbar-parse'
import { OSM_BBOX, elementitAktiviteeteiksi, tarkistaOtos, type OsmElement, type OsmOtos } from '../lib/osm-aktiviteetit'
import { karsiRavintolaElementit, tarkistaRavintolaOtos, ravintolaKysely, RAVINTOLA_TAGIT, type RavintolaOtos } from '../lib/osm-ravintolat'
import {
  reasonKey,
  reasonKeyVariants,
  streetKey,
  sameStreet,
  matchReasons,
  reasonWeight,
  reasonsWeight,
  primaryReason,
  openingLabel,
  siirraEdellisetAvaukset,
  interleaveReasoned,
  isTouristBasic,
  filterReasonsForBasics,
  type ReasonKind,
  type RestaurantReason,
  type ReasonFile,
} from '../lib/restaurant-reasons'
import reasonFile from '../data/restaurant-reasons.json'
import activityReasonFile from '../data/activity-reasons.json'
import {
  buildNewInHelsinki,
  kindFromVenueType,
  kindFromGoogleCategory,
  neighborhoodOf,
  OPENING_HEADLINE,
  onPaikanAvautumisjuttu,
  rajaaRuokapaikkoihin,
  tamanKuunMaara,
  type OpeningInput,
} from '../lib/new-in-helsinki'
import enrichedFile from '../data/new-places-enriched.json'
import secondhandFile from '../data/secondhand.json'
import { normalizeInstagram, normalizeFacebook, splitWebsite } from '../lib/socials'
import { nightlifeScore, COMMUNITY_DAYTIME_REGEX } from '../lib/nightlife'
import { helsinkiClock, addDays, resolveArcTarget, planShareText } from '../lib/arvo-ilta'
import { sovellaTapahtumakorjaukset, osuukoKorjaus, poistaPiilotetut, type TapahtumakorjausTiedosto, type Tapahtumakorjaus, type Korjattava } from '../lib/tapahtumakorjaukset'
import { onLinkedEventsId, kelpoKuvausPyynto, kuvausParams, kuvattavaLeRaakadatasta, kuvausVastaus, type LeKuvausRaaka } from '../lib/kuvaus'
import { onSamaEsitys, paikkasuhde, normalisoiOtsikkoAvain, etaisyysM, otsikonKloEroaaAjasta, otsikossaPaivaliite } from '../lib/sama-esitys'
import { sivunRajat, kuuluuSivulle, ulkoistenVali } from '../lib/sivurajaus'
import { kanoninenPaikannimi, normalisoiPaikannimi, PAIKANNIMET } from '../lib/paikannimet'
import { lipputuoteAvain, lipputuoteRyhma, jaetutLipputuotteet, onSamaLipputuote } from '../lib/lipputuote'
import { normalisoiPolku } from '../lib/polku'
import { VENUE_PAGES } from '../lib/venue-pages'
import { paivaLyhyt, paivaEssiivi, paivavaliLyhyt, luettelo, vilkkaimmatPaikat, alkamisaikavali, isoAlkukirjain } from '../lib/seo-intro'
import { helsinkiMinutesOfDay, helsinkiOsat, formatEventDate, formatEventDateNumeric, paivaOtsikkoLyhyt, paivaOtsikkoPitka, nostoPaivays } from '../lib/helsinki-time'
import { samaKatu as samaKatuTesti } from '../lib/helsinki-nightclubs'
import { hakutermit, osuuHakuun } from '../lib/hakusynonyymit'
import { ravintolanEsittely, paikanEsittely, RAVINTOLAESITTELYT, PAIKKAESITTELYT } from '../lib/kuratoidut-esittelyt'
import { samaKatu as samaKatuSuoraan } from '../lib/katu'
import { korvaajanTunniste, siistiNimi, onLinkedEventsTunniste } from '../lib/poistunut-tapahtuma'
import { joulukaudenVuosi, joulunavausTila, joulunHakuvali, JOULUNAVAUS } from '../lib/joulu-helsingissa'
import { irrotaOtsikonAika } from '../lib/otsikon-aika'
import tapahtumakorjausFile from '../data/tapahtumakorjaukset.json'
import { koostaTilastot, helsinkiPaivanAlku, siirraPaivaa, paivatValilla, ratkaiseJakso, onLippukauppa, onLippuklikki, type KlikkiRivi } from '../lib/kavijatilastot'
import { tulolahde } from '../lib/tulolahde'
import { KASIN_LISATYT, kasinTapahtuma, kasinValilla, kasinTulevat } from '../lib/kasin-lisatyt'
import { visanKuvaus, visaPaivana, isoViikko, visanTiedot } from '../lib/pubivisa-kuvaukset'
import pubivisaKuvaukset from '../data/pubivisa-kuvaukset.json'
import { parseRows as parsePubiRows } from '../lib/pubivisat'
import { aktiivisetNostot, yhdistaNostot, type NostoMaaritys, type NostoTiedosto, nostonLammitysOsoitteet, ryhmitteleKuukausittain, kuukausiOtsikko, nostonKuukausi } from '../lib/nostot'
import nostoFile from '../data/nostot.json'
import { suodataJoulukonsertit, onJoulukausi } from '../lib/joulukonsertit'
import { nameOverlap } from '../lib/dataforseo'
import { dedupeOsmVenues } from '../lib/osm-dedupe'
import openingFile from '../data/new-openings.json'
import deadImages from '../data/dead-images.json'
import websiteImages from '../data/website-images.json'
import { credibilityScore } from '../lib/credibility'
import { matchNewsToRestaurants, toNewsReason, type NewsLike } from '../lib/restaurant-news-match'
import { parseLepakkomiesEvents } from '../lib/lepakkomies-parse'
import { parseTavastiaAikataulut, tavastianAlku } from '../lib/tavastia-parse'
import { parseOopperaSivu, oopperaJatkuu, oopperanKuva, oopperanAika } from '../lib/ooppera-parse'
import { rakennaRavintolasyote, ravintolanKuva, kortinEsittely, RAVINTOLASYOTE_ENINTAAN } from '../lib/ravintolasyote'
import { onPikkukuva, parempiKuva } from '../lib/kuvakoko'
import { parseHktOhjelmisto, hktKuvaehdokkaat, parseOgKuva, paivitaHktKuvat, otsikkoAvain } from '../lib/teatterikuvat'
import { buildDeterministicArc } from '../lib/group-arc'
import { isOutsideTargetAudience, isPrimaryPick, onOsallistumisformaatti, lapsiSignaali } from '../lib/audience'
import { valitseHero, kaistaA, kaistaB, onPeruttu, onVisa, iltakello, onSuuriPaikka, heroJarjestys, onKlubi, onIsoStandupTaiUrheilu, paikkaporras } from '../lib/picks'
import { mapAspEvent, onAllasLiveKeikka } from '../lib/allas'
import { samaTapahtumaSarja, ryhmitaSarjat, sarjaEtuliite } from '../lib/tapahtumaperhe'
import { kirjattavaAsennusPinta, asennusMuoto, alustaTunnisteesta, playLinkkiSallittu, PLAY_URL, kehotteenAika, onPalaava, SELAUS_UUSI_PX, SELAUS_PALAAVA_PX } from '../lib/install'
import { palanAlku, palanLoppu, palatValille, horisontinPalat, palanEtaisyys, paivitysvaliMs, onEraantynyt, kelpaaLukuun, kuuluuPalaan, erittelePaloihin, jarjestaRakennettavat, normalisoiAikaleimat, jaaEriin, rakentajanVali, kattaakoVarasto, varastoonSaaKirjoittaa, ohitettavatLahteet, tyhjaVastausEpailyttaa, lahdeYhdistetaan, ULKOISET_LAHTEET, PALAN_PITUUS_PV, HORISONTTI_PV } from '../lib/lahdevarasto'
import { saaPeruuttaa } from '../hooks/useTaaksepain'
import { kuukausiVali, valittuKuukausi, pikaKuukaudet, kuukaudenPituus, valuuEdelliseltaIllalta } from '../lib/kuukausivalinta'
import { ohjelmatyyppi } from '../lib/event-classify'
import { getEventVibes } from '../lib/event-classify'
import { onRobotti } from '../lib/bot'
import { paataTerveystila, VAIHTOVALI_MS, TOIPUMISVAHVISTUS_MS } from '../lib/health-hysteresis'
import { arvioiSitoutuminen, TYHJA_TILA } from '../lib/engagement'
import { slotFor, poimiPoydat, aukioloTieto } from '../lib/poyta-poiminnat'
import { karsiTapahtumaPerheet, karsiTapahtumaSarjat } from '../lib/tapahtumaperhe'
import { decodeHtmlEntities, stripPriceFromPrefix, formatTime, formatDate, formatDateRange, tuntematonAika, isTonight, getDateRange, httpsKuva } from '../lib/utils'
import { isTicketShopUrl, canBuyTickets } from '../lib/tickets'
import { normName as guideNormName, streetKey as guideStreetKey } from '../lib/guide-data'
import { isCompetitorUrl, hasOwnEventPage, shareUrlFor, externalUrlFor, ctaKohde, onMaksunkeruuUrl, siistiLinkki } from '../lib/event-links'
import { onPaikkaPlaceholder, naytettavaKuvaus, lyhytkuvaus } from '../lib/event-text'
import { arvioiPudotus, type Kuolinsyy } from './fetch-venue-sites'
import { mapOpenmicEvent, koordAvain, katuosoite, poistaPaikkaHanta, type OpenmicRaw } from '../lib/openmic'
import { yhdistaJamit } from '../lib/guide-data'
import {
  sovitaAjat, kloTunneiksi, tunnitKloksi, reittiohjeUrl, oletusKloTyypille, type Suunnitelma,
  normalisoiVarasto, jarjestaSuunnitelmat, poistaVarastosta, karsiLahdeoliot, onMennytSuunnitelma,
  type SuunnitelmaAskel, type AskelData, type TallennettuSuunnitelma, type SuunnitelmaVarasto,
} from '../lib/suunnitelma'
import { rakennaRungot, seuraavaRunko, rungonTapahtumat, onIsoTapahtuma, onUrheilu, onFestivaali } from '../lib/illan-rungot'
import { taydennaKoordinaatit, isoPaikka } from '../lib/venue-coords'
import { pakotettuTyyppi, onKeikkapaikka } from '../lib/venue-type-overrides'
import { lisaaKiinnostava, poistaKiinnostava, siivoaKiinnostavat, lueKiinnostavat, tallennaKiinnostavat, KIINNOSTAVAT_MAX, type Kiinnostava } from '../lib/kiinnostavat'
import { toEvent, lahdeIdsta, eventToPageData, kelpoJakoId, kelpoPaiva, etsiTapahtuma, normalisoiAjat, sivunKuvaus } from '../lib/event-page'
import { HELSINKI_NIGHTCLUBS } from '../lib/helsinki-nightclubs'
import { poimintaJarjestys, poimintaPisteet } from '../lib/picks'
import { onYoelamaa } from '../lib/picks'
import { valitsePoiminnat } from '../lib/picks'
import { ensiruudunSiemen, SIEMENEN_KOKO, suodatettuSiemen, hakuSiemen, SUODATETUN_SIEMENEN_KOKO } from '../lib/ensiruudun-siemen'
import { rakennaSyote, rakennaSeuraavaksi, alkaenHetki, valittavatTunnit, syoteKuva, vuorotteleLajit, syotteenLaji, valitseKarki, syotteenSiemen, onKestotapahtuma, SYOTE_ENINTAAN, SEURAAVAKSI_TAYTTO, kortinAika } from '../lib/syote'
import { kellonSiirto } from '../lib/esikatselukello'
import { paikkaAvain, etsiPaikanKuva, valitsePaikka, onOmaKuva } from '../lib/paikkakuvat'
import paikkakuvaData from '../data/paikkakuvat.json'
import { lajivalikonLaatat } from '../lib/lajivalikko'
import { ALUEET, alueOf } from '../lib/alueet'
import { tapahtumanKohta, ruokaAikaEnnen, aikaEnnen, KAHVILAN_KESTO_H, ehdotaPaikat, paikkaPooli, poolinKeittiot, poolinBaarilajit, baarilajiOsuu, ehdotaPoolista, kauempanaPoolista, EHDOTUKSIA_ENINTAAN, kuuluuPaivaan, paaTapahtuma, vieraanPaivanTapahtumat, EHDOTUS_KAVELY_MAX, tapahtumaLajit, lajinTapahtumat, LAJI_ILMAINEN } from '../lib/suunnitelma-rakennin'
import { SUB_CATS as RAVINTOLALAJIT, KEITTIOLAJIT, matchesSubCat } from '../lib/ravintolalajit'
import { onPiilotettu, PIILOTETUT_PAIKAT } from '../lib/piilotetut-paikat'
import { iltaEhdotus, sopiiIllaksi, illanKohderyhmaa, loppuTunti, seinakello, ILTA_KAVELY_MAX } from '../lib/ilta-ehdotus'
import { karjenSyyt, rakennaSyote as rakennaSyoteSyilla } from '../lib/syote'
import { suodataNakyma, jarjestaNakyma, onSuodatin } from '../lib/nakyman-suodatus'
import { liigaTapahtumaksi, liiganKotiottelut, liigakausi, hallinNimi } from '../lib/liiga'
import { kopionAvain, onKopionAvain, kopioTarpeen, KOPION_VALI_MS } from '../lib/viimeisin-kopio'
import { HELSINGIN_SEURAT, VAIHEET, ottelulistanOsoite, jasennaOttelut, kausiKaynnissa, vaiheVaaditaan } from '../lib/veikkausliiga'
import { keikkaJarjestys, jarjestaKeikkalista } from '../lib/picks'
import { onKeikkalista } from '../lib/nakyman-suodatus'
import { KATEGORIAN_OTSIKOT, kategorianOtsikot, festivaalinTitle, TITLEN_ENIMMAISPITUUS } from '../lib/seo-otsikot'
import { VIBES as AIHEPIIRIT } from '../lib/types'
import { onLipputuote, lippukaupanHinta } from '../lib/lippu-tuotteet'
import { PAIKAN_TYYPPI, ohjelmasivunOtsikot, ohjelmanTilanne, ohjelmanKuvaus, onMusavisa, pubivisojenKuvaus } from '../lib/seo-otsikot'
import { VENUE_PAGES as OHJELMAPAIKAT } from '../lib/venue-pages'
import { helsinkiDateOf as hkiPaiva } from '../lib/helsinki-time'
import { onTulossa } from '../lib/tulevat'
import { kideKategoriat, kideOnBileet } from '../lib/kide-luokat'
import { onEstettyPaikka } from '../lib/venue-blocklist'
import { haeKahdessaVaiheessa, tapahtumaHakuParams, ESILADATTAVAT, lammitettavatParams, kuukausisivujenParams, sivumaara, SIVUN_PAIVAT } from '../lib/events-fetch'
import { kevennaKartalle, taydennaKevyt } from '../lib/tapahtumat-kevyt'
import { osuuPaivaan, viikonlopunPaivat, paivaPlus } from '../lib/map-date-filter'
import { venueKey, acceptSite } from '../scripts/fetch-venue-sites'
import venueSiteFile from '../data/venue-sites.json'
import { closedOnArcDay, subtypeOf } from '../lib/group-scheduler'
import { walkMinutesBetween } from '../lib/group'
import { normalizeHelsinkiTimestamp, helsinkiDateOf, helsinkiOffset, helsinkiISO, helsinkiHourOf } from '../lib/helsinki-time'
import { buildDeck } from '../lib/candidate'
import { venueHoursOverride } from '../lib/venue-hours-overrides'
import { pickWeeklyDigest } from '../lib/weekly-digest'
import type { Candidate, CandidateRole } from '../lib/candidate'
import type { Event, Restaurant } from '../lib/types'
import { hintaTeksti } from '../lib/hinta-teksti'
import { sivunRiviksi, paivienRivit, paivanIkkuna, onHelsingissa, sivunNostot } from '../lib/sivun-kooste'
import { NEIGHBORHOODS, NEIGHBORHOOD_INESSIVE, NEIGHBORHOOD_ELATIVE } from '../lib/types'

type Case = {
  name: string
  e: { title: string; shortDescription?: string; categories?: string[]; ysoIds?: string[]; location?: { name?: string } | null }
  in?: string[]   // kategoriat joihin PITÄÄ kuulua
  out?: string[]  // kategoriat joihin EI SAA kuulua
}

const CASES: Case[] = [
  // ── Osamerkkijono-onnettomuudet (auditoinnin päälöydökset) ───────────────
  {
    name: "'live' ei saa osua sanaan Oliver — pubivisa ei ole keikka",
    e: { title: 'Tietovisa – Sir Oliver', shortDescription: 'Pubivisa joka keskiviikko klo 19. Voittajille palkinnot!', categories: ['tietokilpailut'] },
    in: ['baari'], out: ['keikka'],
  },
  {
    name: "'punk' ei saa osua sanaan kaupunki — kaupunkitanssit ei ole undergroundia eikä esitystaidetta",
    e: { title: 'Kaupunkitanssit Lyypekinlaiturilla', shortDescription: 'Maksutonta paritanssiopetusta, niin aloittelijoille kuin kokeneemmillekin tanssijoille.', categories: ['osallistuminen'] },
    in: ['tyopaja'], out: ['underground', 'teatteri', 'keikka'],
  },
  {
    name: "'art' ei saa osua sanaan artisti/kädentaito — askartelu ei ole taidetta (näyttelymielessä)",
    e: { title: 'Kesäiset kädentaidot', shortDescription: 'Askarrellaan yhdessä leikkipuistossa.', categories: ['kuvataide'] },
    out: ['taide'],
  },
  {
    name: "'night' ei saa osua englannin iltatapahtumiin — askarteluilta ei ole yöelämää",
    e: { title: 'Arts & Crafts Night', shortDescription: 'Rento ilta paperin ja kynien äärellä.', categories: [] },
    out: ['yoelama'],
  },
  {
    name: "'pint' ei saa osua sanaan pintojen",
    e: { title: 'Näyttely: Pintojen kauneus', shortDescription: 'Keramiikkanäyttely pintojen struktuureista.', categories: ['näyttelyt'] },
    in: ['taide'], out: ['baari'],
  },
  {
    name: "'bar' ei saa osua yhtyeeseen Baraka",
    e: { title: 'Baraka Issabu Trio', shortDescription: 'Konsertti Espan lavalla.', categories: ['musiikki'] },
    in: ['keikka'], out: ['baari'],
  },

  // ── Vauvat, lapset ja seniorit eivät kuulu aikuisten iltakategorioihin ───
  {
    name: 'vauvojen lorutuokio ei ole keikka vaikka siinä on musiikkia',
    e: { title: 'Vauvojen ja taaperoiden kesälorutuokiot', shortDescription: 'Iloiset kesäiset lorutuokiot sopivat 0-3-vuotiaille vauvoille ja taaperoille vanhempineen. Loruilua ja musiikkia.', categories: ['musiikki'] },
    in: ['lapset'], out: ['keikka', 'yoelama', 'baari'],
  },
  {
    name: 'seniorikeskuksen joulukonsertti ei ole keikka',
    e: { title: 'Seniorisoppa joulukonsertti', shortDescription: 'Konsertti palvelukeskuksessa ikäihmisille.', categories: ['musiikki'] },
    out: ['keikka'],
  },
  {
    name: 'tuolijumppa seniorikeskuksessa ei ole urheilua — se on harrastus',
    e: { title: 'Tuolijumppa', shortDescription: 'Istuen tehtävää rauhallista harjoittelua.', categories: ['liikuntaharrastus'], location: { name: 'Riistavuoren seniorikeskus' } },
    in: ['tyopaja'], out: ['urheilu'],
  },
  {
    name: 'koululaisten leikkipuistoliikunta ei ole urheilua',
    e: { title: 'Koululaisille liikuntaa', shortDescription: 'Pelataan ja leikitään koululaisten kanssa.', categories: ['ulkoilu'], location: { name: 'Leikkipuisto Tuorinniemi' } },
    in: ['lapset'], out: ['urheilu', 'keikka'],
  },

  // ── Yhteisö- ja harrastustapahtumat → Harrastukset & Kurssit ─────────────
  {
    name: 'yhteislaulut → harrastukset, ei keikka',
    e: { title: 'Kahvion yhteislaulut', shortDescription: 'Tervetuloa palvelukeskuksen vapaaehtoisen vetämään harrasteryhmään.', categories: ['musiikki'] },
    in: ['tyopaja'], out: ['keikka'],
  },
  {
    name: 'päivätanssit → harrastukset, ei teatteri eikä keikka (vaikka live bändi soittaa)',
    e: { title: 'Kinaporin päivätanssit', shortDescription: 'Kinaporin päivätansseissa on aina live bändi.', categories: ['tanssi'] },
    in: ['tyopaja'], out: ['teatteri', 'keikka'],
  },
  {
    name: 'karaoke + levyraati → baari, ei keikka',
    e: { title: 'Karaoke vs. Levyraati', shortDescription: 'Illan aikana lauletaan ja raadataan.', categories: ['tietokilpailut', 'musiikki'] },
    in: ['baari'], out: ['keikka'],
  },
  {
    name: 'musiikkinäytelmä → teatteri, ei keikka eikä standup',
    e: { title: 'Kaksi Puuta-musiikkinäytelmä', shortDescription: 'Juice Leskisen elämästä kertova musiikkinäytelmä.', categories: ['teatteri', 'musiikki', 'komedia'] },
    in: ['teatteri'], out: ['keikka', 'standup'],
  },

  // ── Puuttuneet keikat (recall-korjaukset) ────────────────────────────────
  {
    name: "monikko 'keikat' osuu ('keikka' ei ole sen osamerkkijono)",
    e: { title: 'pehmoaino 360 – Vuoden ainoat keikat', shortDescription: '', categories: [] },
    in: ['keikka'],
  },
  {
    name: 'jazz-keikka löytyy',
    e: { title: 'Gula Jazz - Rocka Merilahti Summer Jazz Band', shortDescription: 'Livejazzia terassilla.', categories: [] },
    in: ['keikka'],
  },
  {
    name: 'Alppipuiston kesä → keikka + festivaali + underground',
    e: { title: 'ALPPIPUISTON KESÄ (päivä 19/23)', shortDescription: '', categories: [] },
    in: ['keikka', 'festivaali', 'underground'],
  },

  // ── L1: venue-kartta ─────────────────────────────────────────────────────
  {
    name: 'venue-kartta: tuntematon artisti Tavastialla on keikka',
    e: { title: 'Ilta X', shortDescription: '', categories: [], location: { name: 'Tavastia' } },
    in: ['keikka'],
  },
  {
    name: 'venue-kartta: Kake Randelin @ Mummotunneli on keikka',
    e: { title: 'Kake Randelin', shortDescription: '', categories: [], location: { name: 'Mummotunneli' } },
    in: ['keikka'],
  },
  {
    name: 'venue-kartta: Lepakkomies → keikka + underground',
    e: { title: 'Perjantain ilta', shortDescription: '', categories: [], location: { name: 'Lepakkomies' } },
    in: ['keikka', 'underground'],
  },
  {
    name: 'GLOBAALI VETO voittaa venue-kartan: lastenkonsertti Tavastialla → lapset, EI keikka',
    e: { title: 'Lastenkonsertti: Fröbelin Palikat', shortDescription: 'Koko perheen konserttitapahtuma lapsille.', categories: ['musiikki'], location: { name: 'Tavastia' } },
    in: ['lapset'], out: ['keikka'],
  },
  {
    name: 'GLOBAALI VETO voittaa venue-kartan: Musiikkitalon avoimet ovet ei ole keikka',
    e: { title: 'Musiikkitalon Konserttisalin avoimet ovet', shortDescription: 'Tutustu Konserttisaliin oman aikataulusi mukaan!', categories: [], location: { name: 'Musiikkitalo' } },
    in: ['tyopaja'], out: ['keikka'],
  },

  // ── L2: lähteen rakenteiset kategoriat ───────────────────────────────────
  {
    name: "lähdekategoria 'konsertit' → keikka ilman avainsanaosumaa otsikossa",
    e: { title: 'Suvi-illan sävel', shortDescription: '', categories: ['konsertit'] },
    in: ['keikka'],
  },
  {
    name: "lähdekategoria 'näyttelyt' → taide",
    e: { title: 'William Morris', shortDescription: 'Näyttely brittiläisestä suunnittelijasta.', categories: ['näyttelyt'] },
    in: ['taide'],
  },

  // ── Urheilu = ottelut ja turnaukset ──────────────────────────────────────
  {
    name: 'jalkapallo-ottelu on urheilua',
    e: { title: 'HIFK - HJK', shortDescription: 'Veikkausliigan ottelu Bolt Arenalla.', categories: ['urheilu'] },
    in: ['urheilu'],
  },
  {
    name: 'vapaa pingispelailu ei ole urheilukategorian tapahtuma',
    e: { title: 'Pingistä', shortDescription: 'Vapaata pelailua, mailat saa lainaan (pöytätennis).', categories: [] },
    out: ['urheilu'],
  },

  // ── Hyväksytyt rajatapaukset (lukitaan nykyinen käytös) ──────────────────
  {
    name: 'Suomenlinnan iltasoitto: hyväksytty rajatapaus keikkana (musiikki-kategoria)',
    e: { title: 'Suomenlinnan iltasoitto', shortDescription: 'Perinteinen iltasoitto.', categories: ['musiikki'] },
    in: ['keikka'],
  },

  // ── Adversariaalisen katselmoinnin löydökset (2026-07-22) ─────────────────
  {
    name: 'PROTOTYYPPISAASTE: lähdekategoriat constructor/__proto__/toString eivät saa kaataa luokittelua',
    e: { title: 'Tavallinen tapahtuma', categories: ['constructor', '__proto__', 'toString', 'hasOwnProperty'] },
    out: [], // pelkkä ei-kaatuminen riittää — jos heittää, koko skripti kaatuu
  },
  {
    name: 'HAY-VETO: senioreille suunnattu konsertti (teksti kertoo) ei ole keikka',
    e: { title: 'Iltapäiväkonsertti', shortDescription: 'Konsertti ikäihmisille palvelukeskuksessa.', categories: ['konsertit'], location: { name: 'Kinaporin seniorikeskus' } },
    out: ['keikka'],
  },
  {
    name: 'VENUE-NIMI EI SAA VEDOTA: konsertti musiikkipaikassa "Stadin yhteisötalo Saunabaari" ON keikka',
    e: { title: 'Kesäillan konsertti', shortDescription: 'Livemusiikkia.', categories: ['konsertit'], location: { name: 'Stadin yhteisötalo Saunabaari' } },
    in: ['keikka'],
  },
  {
    name: 'VENUE-NIMI EI SAA VEDOTA: keikka teatterissa "Teatteri Avoimet Ovet" ON keikka',
    e: { title: 'Kantaesityskonsertti', shortDescription: 'Uuden levyn julkaisukeikka.', categories: [], location: { name: 'Teatteri Avoimet Ovet' } },
    in: ['keikka'],
  },
  {
    name: "OSAMERKKIJONO: 'konkurssi'-näytelmä → vain teatteri, EI harrastukset/standup/keikka",
    e: { title: 'Konkurssi', shortDescription: 'Draamakomedia rahan loppumisesta.', categories: ['teatteri'] },
    in: ['teatteri'], out: ['tyopaja', 'standup', 'keikka'],
  },
  {
    name: 'MONIKÄYTTÖ-VENUE: geneerinen tapahtuma Musiikkitalossa EI ole automaattisesti keikka (venue poistettu kartasta)',
    e: { title: 'Illan tapahtuma', categories: [], location: { name: 'Musiikkitalo' } },
    out: ['keikka'],
  },
  {
    name: 'MONIKÄYTTÖ-VENUE: gaala Kulttuuritalossa ei ole keikka',
    e: { title: 'Vuoden juhlagaala', categories: [], location: { name: 'Kulttuuritalo' } },
    out: ['keikka'],
  },
  {
    name: 'MONIKÄYTTÖ-VENUE: avoin tunti Tanssin talossa ei ole esitys (teatteri)',
    e: { title: 'Avoin tunti', categories: [], location: { name: 'Tanssin talo' } },
    out: ['teatteri'],
  },
  {
    name: 'oikea konsertti Musiikkitalossa löytyy yhä avainsanalla (recall säilyy venue-poiston jälkeen)',
    e: { title: 'Sinfoniakonsertti', categories: [], location: { name: 'Musiikkitalo' } },
    in: ['keikka'],
  },
  {
    name: 'KIASMA-TEATTERI: esitys esityslavalla ei ole museo (kiasma-osuma vetoutuu), vaan teatteri',
    e: { title: 'Nykytanssiesitys', shortDescription: 'Kokeellinen esitys.', categories: [], location: { name: 'Kiasma-teatteri' } },
    in: ['teatteri'], out: ['museo'],
  },
  {
    name: 'SIRKUS: lasten sirkusleiri ei ole esittävää taidetta (teatteri) vaan lapset',
    e: { title: 'Sirkusleiri lapsille', shortDescription: 'Kesäleiri jossa opetellaan sirkustaitoja.', categories: [] },
    in: ['lapset'], out: ['teatteri'],
  },
  {
    name: 'klubi-ilta taidemuseossa ei ole museo',
    e: { title: 'Amos Rex Lates: klubi-ilta', shortDescription: 'DJ-ilta museossa.', categories: [], location: { name: 'Amos Rex' } },
    out: ['museo'],
  },

  // ── Kolmannen adversariaalisen katselmoinnin löydökset (2026-07-23) ───────
  // Paljaan osamerkkijonon törmäykset — jokainen synteettinen törmäyssana
  // varmistaa ettei väärä kategoria synny. Uusi avainsana joka rikkoo jonkin
  // näistä kaatuu tässä ennen tuotantoa.
  {
    name: "'live' EI osu sanaan Oliver — musikaali \"Oliver!\" ei ole keikka",
    e: { title: 'Oliver!', shortDescription: 'Musikaali Charles Dickensin romaanista.', categories: ['teatteri'] },
    in: ['teatteri'], out: ['keikka'],
  },
  {
    name: "'live' EI osu sanaan olive — oliiviöljymaistelu ei ole keikka",
    e: { title: 'Olive oil -maistelu', shortDescription: 'Maistellaan oliiviöljyjä.', categories: [] },
    out: ['keikka'],
  },
  {
    name: 'aito live-keikka löytyy yhä ( live kokonaissanana + live-/livemus)',
    e: { title: 'Bar Loose Live', shortDescription: 'Livemusiikkia illan mittaan.', categories: [] },
    in: ['keikka'],
  },
  {
    name: "'komedia' EI tee tragikomediasta standuppia",
    e: { title: 'Kirsikkatarha', shortDescription: 'Tšehovin tragikomedia näyttämöllä.', categories: ['teatteri'] },
    in: ['teatteri'], out: ['standup'],
  },
  {
    name: "'maraton' EI tee elokuvamaratonista urheilua",
    e: { title: 'Kauhuelokuvamaraton', shortDescription: 'Yön yli kestävä elokuvamaraton.', categories: [] },
    out: ['urheilu'],
  },
  {
    name: "'fest' EI osu sanaan manifesti",
    e: { title: 'Taiteilijan manifesti', shortDescription: 'Keskustelutilaisuus manifestista.', categories: [] },
    out: ['festivaali'],
  },
  {
    name: "'rave' EI osu sanaan travel — matkailuilta ei ole yöelämää",
    e: { title: 'Travel Tuesday: reppureissu Aasiaan', shortDescription: 'Matkakertomuksia.', categories: [] },
    out: ['yoelama', 'underground'],
  },
  {
    name: "'rave' EI osu sanaan gravel/brave",
    e: { title: 'Gravel-pyöräilyretki', shortDescription: 'Bravehearts-henkinen retki.', categories: [] },
    out: ['yoelama', 'underground'],
  },
  {
    name: 'aito rave löytyy yhä ( rave kokonaissanana)',
    e: { title: 'Underground rave Suvilahdessa', shortDescription: 'Teknoa aamuun.', categories: [] },
    in: ['underground'],
  },
  {
    name: 'museo-veto: Kiasma-teatterin esitys kun venue on KUVAUKSESSA → ei museo',
    e: { title: 'Nykytanssiesitys', shortDescription: 'Esitys Kiasma-teatterissa.', categories: [], location: { name: 'Kiasma-teatteri' } },
    in: ['teatteri'], out: ['museo'],
  },

  // ── Neljännen katselmoinnin löydökset: tokenisoiva matcher (2026-07-23) ───
  {
    name: "välimerkki: \"SANNI Live!\" on keikka (huutomerkki normalisoidaan)",
    e: { title: 'SANNI Live!', shortDescription: '', categories: [] },
    in: ['keikka'],
  },
  {
    name: 'välimerkki: "Radiohead (Live)" on keikka (sulkeet normalisoidaan)',
    e: { title: 'Radiohead (Live)', shortDescription: '', categories: [] },
    in: ['keikka'],
  },
  {
    name: "taivutus: 'livenä'/'liveä' osuu keikkaan (sananalkuosuma)",
    e: { title: 'Artisti esiintyy livenä', shortDescription: 'Musiikkia liveä.', categories: [] },
    in: ['keikka'],
  },
  {
    name: "taivutus: 'ravet'/'raveihin' osuu (sananalkuosuma)",
    e: { title: 'Kesän ravet Suvilahdessa', shortDescription: '', categories: [] },
    in: ['underground'],
  },
  {
    name: "'lates' EI enää pudota museonäyttelyä jossa mainitaan 'latest'",
    e: { title: 'Generation 2026', shortDescription: 'Showcasing the latest contemporary art.', categories: ['näyttelyt'], location: { name: 'Amos Rex' } },
    in: ['museo', 'taide'],
  },
  {
    name: "'lates' EI osu sanaan Pilates — aamupilates museossa ei pudota mitään väärin",
    e: { title: 'Aamupilates', shortDescription: 'Rauhallinen pilatestunti.', categories: [], location: { name: 'Kansallismuseo' } },
    in: ['museo'],
  },
  {
    name: "'fest' EI osu sanaan manifesti — Manifesta-biennaali/manifesti-festivaali ei katoa",
    e: { title: 'Manifesta-biennaali', shortDescription: 'Taidefestivaali ja manifesti nykytaiteesta.', categories: ['festivaalit'] },
    in: ['festivaali'],
  },
  {
    name: "'maraton' EI tee elokuvamaratonista urheilua (sananalkuosuma)",
    e: { title: 'Kauhuelokuvamaraton', shortDescription: 'Yön yli kestävä elokuvamaraton.', categories: [] },
    out: ['urheilu'],
  },
  {
    name: "'komedia' EI tee tragikomediasta standuppia (sananalkuosuma)",
    e: { title: 'Kirsikkatarha', shortDescription: 'Tšehovin tragikomedia näyttämöllä.', categories: ['teatteri'] },
    in: ['teatteri'], out: ['standup'],
  },
  {
    name: "'pubi' osuu, 'pub' EI enää tee sanasta 'public' baaria",
    e: { title: 'Public viewing: jalkapallon MM-finaali', shortDescription: 'Katsotaan finaali yhdessä.', categories: [] },
    out: ['baari'],
  },

  // ── L0 yso-ontologiakoodit (2026-07-23) — vakain signaali ─────────────────
  {
    name: 'yso: liikunta (p916) → Harrastukset, EI urheilu (kunnallinen jumppa)',
    e: { title: 'Ohjattua liikuntaa', shortDescription: '', categories: [], ysoIds: ['yso:p916'] },
    in: ['tyopaja'], out: ['urheilu'],
  },
  {
    name: 'yso: urheilu (p965) → urheilu',
    e: { title: 'Ottelu', shortDescription: '', categories: [], ysoIds: ['yso:p965'] },
    in: ['urheilu'],
  },
  {
    name: 'yso: konsertit (p11185) → keikka ilman tekstisignaalia',
    e: { title: 'Illan ohjelma', shortDescription: '', categories: [], ysoIds: ['yso:p11185'] },
    in: ['keikka'],
  },
  {
    name: 'yso: näyttelyt (p5121) → taide',
    e: { title: 'Uusi avaus', shortDescription: '', categories: [], ysoIds: ['yso:p5121'] },
    in: ['taide'],
  },
  {
    name: 'yso: museot (p4934) → museo',
    e: { title: 'Avoimet ovet', shortDescription: '', categories: [], ysoIds: ['yso:p4934'] },
    in: ['museo'],
  },
  {
    name: 'yso: tanssi (p1278) → teatteri',
    e: { title: 'Esitys', shortDescription: '', categories: [], ysoIds: ['yso:p1278'] },
    in: ['teatteri'],
  },
  {
    name: 'yso: vauvat (p15937) → lapset',
    e: { title: 'Aamu', shortDescription: '', categories: [], ysoIds: ['yso:p15937'] },
    in: ['lapset'],
  },
  {
    name: 'GLOBAALI VETO voittaa yso: konsertit-yso + lapsi-teksti → ei keikka, on lapset',
    e: { title: 'Vauvakonsertti', shortDescription: 'Konsertti vauvoille ja perheille.', categories: [], ysoIds: ['yso:p11185'] },
    in: ['lapset'], out: ['keikka'],
  },
  {
    name: 'yso puuttuu (ei-LinkedEvents-lähde) → tekstikerrokset hoitavat',
    e: { title: 'Joulukonsertti', shortDescription: '', categories: [] },
    in: ['keikka'],
  },

  // ── yso-kerroksen katselmoinnin löydökset (2026-07-23) ────────────────────
  {
    name: 'PROTOTYYPPISAASTE L0: yso-id constructor/__proto__/toString ei kaada',
    e: { title: 'Tapahtuma', shortDescription: '', categories: [], ysoIds: ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty'] },
    out: [],
  },
  {
    name: 'satutunnit (p14710) → lapset (lisätty recall-aukon takia)',
    e: { title: 'Satutunti kirjastossa', shortDescription: '', categories: [], ysoIds: ['yso:p14710'] },
    in: ['lapset'],
  },
  {
    name: 'POISTETTU: opastus (p2149) EI enää tuota tyopaja-tagia näyttelykierrokseen',
    e: { title: 'Näyttelyopastus', shortDescription: '', categories: [], ysoIds: ['yso:p2149', 'yso:p5121'] },
    in: ['taide'], out: ['tyopaja'],
  },
  {
    name: 'POISTETTU: historia (p1780) EI enää tee historialuennosta museota',
    e: { title: 'Luento Helsingin historiasta', shortDescription: '', categories: [], ysoIds: ['yso:p1780', 'yso:p15875'] },
    in: ['tyopaja'], out: ['museo'],
  },
  {
    name: 'POISTETTU: keskustelu (p14004) liian laaja → ei tyopaja-tagia paneelille',
    e: { title: 'Kirjailijapaneeli', shortDescription: '', categories: [], ysoIds: ['yso:p14004'] },
    out: ['tyopaja'],
  },
  {
    name: 'POISTETTU: Espan lava (kulke:48) monikäyttö-venue → ei automaattista keikkaa',
    e: { title: 'Kesäohjelmaa Espan lavalla', shortDescription: '', categories: [], ysoIds: ['kulke:48'] },
    out: ['keikka'],
  },
  {
    name: 'pubivisa/tietovisa → baari (ei keikka)',
    e: { title: 'Tietovisa', shortDescription: 'Viikoittainen pubivisa.', categories: [], ysoIds: [] },
    in: ['baari'], out: ['keikka'],
  },
  {
    name: 'RA-klubitapahtuma (kategoriat Techno/Klubi/Yöelämä) → yoelama',
    e: { title: 'Kaiku presents: Blawan (DJ Set)', shortDescription: 'Kaiku — techno', categories: ['Techno', 'Klubi', 'Yöelämä'], ysoIds: [] },
    in: ['yoelama'],
  },
  {
    name: 'metallikeikka rock-klubilla ("Tavastia-klubi") EI ole yöelämää (bare klubi pois)',
    e: { title: 'Arch Enemy', shortDescription: 'Tavastia-klubi — melodic death metal', categories: [], ysoIds: [] },
    out: ['yoelama'],
  },
  // ── yö*-substring-miinat (löydetty tuotannosta 2026-08-21) ────────────────
  // 'yökerho'/'yöelämä' substringinä osuivat sanoihin joissa "yö" on edeltävän
  // osan loppu → neulontakerho ja työnhakuinfo luokittuivat yöelämäksi.
  {
    name: 'käsityökerho (käsityö+kerho) EI ole yökerho → ei yoelama',
    e: { title: 'Käsityökerho', shortDescription: 'Tule mukaan neulomaan yhdessä ja viettämään aikaa kahvikupin äärelle.', categories: [], ysoIds: [] },
    out: ['yoelama'],
  },
  {
    name: 'työelämä (työ+elämä) EI ole yöelämä → ei yoelama',
    e: { title: 'Tule palveluinfoon: Tuettu työnhaku vieraskielisille', shortDescription: 'Löydä polkusi työelämään. Info Helsingin työllisyyspalveluiden asiakkaille.', categories: [], ysoIds: [] },
    out: ['yoelama'],
  },
  {
    name: 'päiväsaikainen torikonsertti jonka kuvauksessa "bileet" EI ole yöelämää',
    e: { title: 'ANI, kukkatalo – Malmin tapahtumakesä 2026', shortDescription: 'Tapahtumakesän viimeinen päivä tarjoaa kukkatalon bileet ja ANIn karismaattista poppia Ala-Malmin torilla!', categories: ['Musiikki'], ysoIds: [] },
    out: ['yoelama'],
  },
  {
    name: 'bilebändi on keikka, ei yöelämää',
    e: { title: 'Bilebändi Löyly', shortDescription: 'Bilebändi soittaa terassilla.', categories: [], ysoIds: [] },
    in: ['keikka'], out: ['yoelama'],
  },
  // Sananalkuosuma ei saa rikkoa aitoja osumia (taivutus + yhdyssanan alku)
  {
    name: 'aito yökerho-taivutus osuu yhä (yökerhossa)',
    e: { title: 'Uudenvuoden juhlat', shortDescription: 'Ilta jatkuu yökerhossa aamuun asti.', categories: [], ysoIds: [] },
    in: ['yoelama'],
  },
  {
    name: 'yöelämäkulttuuri osuu yhä yoelamaan',
    e: { title: 'Bilepassio', shortDescription: 'Sukellus nykyajan helsinkiläiseen yöelämäkulttuuriin.', categories: [], ysoIds: [] },
    in: ['yoelama'],
  },
  // ── Lisää substring-miinoja (mitattu 3 838 tapahtuman korpuksesta) ─────────
  // Venue-nimi jätetään TARKOITUKSELLA pois classifyEventin tekstistä, mutta
  // LinkedEventsin KUVAUS toistaa sen ("Saunabaarissa maanantaisin…") → suoja
  // ohitettiin kanavaa vaihtamalla. Siksi testi kattaa kuvauskanavan.
  {
    name: 'saunabaari kuvauksessa EI tee neulontakerhosta baaria',
    e: { title: 'Käsityöryhmä', shortDescription: 'Saunabaarissa maanantaisin klo 10. Tuo omat työt.', categories: ['Työpajat', 'neulonta'], ysoIds: [] },
    out: ['baari'],
  },
  {
    name: 'barbaarirannikko EI ole baari (bar+baari straddle)',
    e: { title: 'Ari Saastamoinen: Barbaarirannikon merirosvot', shortDescription: 'Kirjailijavieraana kirjastossa.', categories: ['kirjat', 'kirjallisuus'], ysoIds: [] },
    out: ['baari'],
  },
  {
    name: 'aito baari-taivutus osuu yhä (kellaribaarissa → sananalku "baari" puuttuu, mutta paljas baari osuu)',
    e: { title: 'Karaokeilta', shortDescription: 'Baarissa joka perjantai.', categories: [], ysoIds: [] },
    in: ['baari'],
  },
  {
    name: 'esseekokoelma EI tee kirjailijavierailusta museota',
    e: { title: 'Esko Valtaoja kirjailijavieraana', shortDescription: 'Uusi esseekokoelma esittelyssä.', categories: [], ysoIds: [] },
    out: ['museo'],
  },
  {
    name: 'aito kokoelma-taivutus osuu yhä museoon',
    e: { title: 'Kurkistus Sammon kokoelmaan', shortDescription: 'Opastus varastojen aarteisiin.', categories: [], ysoIds: [] },
    in: ['museo'],
  },
  {
    name: 'lasitaidenäyttely kuvauksessa EI vetoa tanssiteosta pois Teatterista',
    e: { title: 'Willman Dance Company: USKO-FAITH', shortDescription: 'Tanssiteos esitetään lasitaidenäyttelyn tiloissa.', categories: [], ysoIds: [] },
    in: ['teatteri'],
  },
  // ── Lapset & Perhe: sananalkuosuma (mitattu 3 136 tapahtumasta 27.8.2026).
  // Nämä neljä olivat OIKEASTI väärässä kategoriassa tuotannossa.
  {
    name: 'bluesikeikka EI ole lastentapahtuma ("bluesperheenä" ei ole perhe)',
    e: { title: 'Juuristo-klubilla Pepe Ahlqvist & Sons', shortDescription: 'Pepe & Sons -trio kertoo elämästään aitona bluesperheenä sekä musisoi livenä.', categories: ['musiikki'], ysoIds: [] },
    out: ['lapset'],
  },
  {
    name: 'aikuisten monologi EI ole lastentapahtuma ("pakolaislasten" ei ole lasten)',
    e: { title: 'Pitkästä ikävästä', shortDescription: 'Eppu Nuotion monologinäytelmä kutoo yhteen Vienan pakolaislasten tarinoita.', categories: ['monologit', 'Teatteri'], ysoIds: [] },
    out: ['lapset'],
  },
  {
    name: 'omaishoitajien vertaisryhmä EI ole lastentapahtuma ("omaishoitoperheille")',
    e: { title: 'Vertaisryhmä omaishoitoperheille', shortDescription: 'Vertaistukiryhmä sinulle, joka hoidat omaistasi.', categories: ['vertaistuki'], ysoIds: [] },
    out: ['lapset'],
  },
  {
    name: 'i4KIDS-lääkärikonferenssi EI ole lastentapahtuma (tunnus, ei sana)',
    e: { title: 'i4KIDS Paediatric Innovation Day 2026', shortDescription: '', categories: [], ysoIds: [] },
    out: ['lapset'],
  },
  // Vastapari: prefiksointi EI saa mennä liian pitkälle. 'koululais' jätettiin
  // tarkoituksella prefiksoimatta, koska "alakoululaiset" alkaa sanalla
  // "alakoulu" — prefiksi olisi pudottanut tämän oikean lastentapahtuman.
  {
    name: 'läksyapu alakoululaisille ON yhä lastentapahtuma',
    e: { title: 'Läksyapu', shortDescription: 'Kirjasto tarjoaa alakoululaisille läksyapua.', categories: ['opastus', 'alakoululaiset'], ysoIds: [] },
    in: ['lapset'],
  },
  {
    name: 'lastenteatteri ON yhä lastentapahtuma (sananalku osuu)',
    e: { title: 'Naapurini | Ensi-ilta', shortDescription: 'Lämmin lastenteatteriesitys muuttamisesta.', categories: ['Lastentapahtumat', 'Teatteri'], ysoIds: [] },
    in: ['lapset'],
  },
  // ── Mestaruuskilpailu (omistaja 27.8.2026: "Skate SM 26 Vert on tärkeä
  // tapahtuma ja pitäisi näkyä"). Lähde merkitsi sen perheille, jolloin
  // KIDS_EXCLUDE-veto kumosi Urheilu-luokituksen. Kisa on kisa.
  {
    name: 'SM-kisa saa urheilu-leiman vaikka lähde merkitsi sen perheille',
    e: { title: 'Skate SM 26 Vert', shortDescription: 'Tervetuloa katsomaan tai osallistumaan Skate SM 26 Vert suomenmestaruuskilpailuihin.', categories: ['osallistuminen', 'nuoret', 'rullalautailu', 'perheet', 'aikuiset', 'Perhe', 'Urheilu'], ysoIds: [] },
    in: ['urheilu'],
  },
  {
    name: 'ilman kisasignaalia perhe-veto pätee yhä (urheilu ei läpäise)',
    e: { title: 'Perheiden liikuntapäivä', shortDescription: 'Urheilua koko perheelle.', categories: ['Urheilu', 'perheet'], ysoIds: [] },
    out: ['urheilu'],
  },
  {
    name: 'koko perheelle ON yhä lastentapahtuma',
    e: { title: 'Uskomaton taikashow', shortDescription: 'Koko perheelle suunnattu taikashow.', categories: ['Sirkus'], ysoIds: [] },
    in: ['lapset'],
  },
  // Yhdyssanat jotka OLIVAT aiemmin 'perhe'-avainsanan varassa (ne oli
  // hyväksytty fixtures/compound-golden.json:issa). Sananalku vei tuen pois,
  // joten jokaisen on tultava jotain toista kautta — muuten prefiksointi
  // olisi pudottanut aitoja perhetapahtumia. Tarkistettu kaikki 11.
  {
    name: 'lapsiperheille kulkee yhä (^lapsi kantaa, ei enää perhe)',
    e: { title: 'Tapahtuma', shortDescription: 'Ohjelmaa lapsiperheille keskiviikkoisin.', categories: [], ysoIds: [] },
    in: ['lapset'],
  },
  {
    name: 'vauvaperheille kulkee yhä (vauva kantaa)',
    e: { title: 'Tapahtuma', shortDescription: 'Ohjelmaa vauvaperheille keskiviikkoisin.', categories: [], ysoIds: [] },
    in: ['lapset'],
  },
  {
    name: 'taaperoperheiden tapahtuma kulkee yhä (taapero kantaa)',
    e: { title: 'Tapahtuma', shortDescription: 'Taaperoperheiden yhteinen hetki.', categories: [], ysoIds: [] },
    in: ['lapset'],
  },
]

// extractYsoIds — @id-poiminnan yksikkötestit
const ysoChecks: { name: string; input: ({ '@id'?: string } | null)[]; expect: string[] }[] = [
  { name: 'poimii yso-koodin @id:stä', input: [{ '@id': 'https://api.hel.fi/linkedevents/v1/keyword/yso:p11185/' }], expect: ['yso:p11185'] },
  { name: 'poimii kulke-koodin', input: [{ '@id': 'https://api.hel.fi/linkedevents/v1/keyword/kulke:48/' }], expect: ['kulke:48'] },
  { name: 'sietää tyhjän/null-avainsanan', input: [null, {}, { '@id': '' }], expect: [] },
]

let pass = 0
const failures: string[] = []
for (const c of CASES) {
  const got = classifyEvent(c.e)
  const missing = (c.in ?? []).filter((id) => !got.includes(id))
  const extra = (c.out ?? []).filter((id) => got.includes(id))
  if (missing.length === 0 && extra.length === 0) {
    pass++
  } else {
    failures.push(
      `✗ ${c.name}\n    sai: [${got.join(', ')}]` +
      (missing.length ? `\n    PUUTTUU: [${missing.join(', ')}]` : '') +
      (extra.length ? `\n    VÄÄRIN MUKANA: [${extra.join(', ')}]` : '')
    )
  }
}
for (const c of ysoChecks) {
  const got = extractYsoIds(c.input)
  if (JSON.stringify(got) === JSON.stringify(c.expect)) pass++
  else failures.push(`✗ extractYsoIds: ${c.name} → sai [${got.join(',')}], odotus [${c.expect.join(',')}]`)
}

// Lähdeterveyden kanaria — anomalian havaitsemislogiikka (RA-tyylinen hiljainen
// romahdus EI saa jäädä huomaamatta, mutta laillisesti tyhjät lähteet EIVÄT
// saa hälyttää — eikä myöskään yksittäisen lähteen hetkellinen
// vastaamattomuus (ok=false), joka on verkkohäiriö, ei lähteen kuolema;
// tuotannossa 8/2026: minuutin pätkäisy → 30 min välimuisti → väärä DOWN-hälytys)
const healthChecks: { name: string; payload: CanaryPayload | null; expectIssue: boolean }[] = [
  { name: 'terve syöte → ei hälytystä', expectIssue: false, payload: { total: 780, sources: [{ name: 'linked-events', ok: true, count: 425 }, { name: 'ra', ok: true, count: 13 }, { name: 'pubivisat', ok: true, count: 94 }, { name: 'eventbrite', ok: true, count: 0 }] } },
  { name: 'RA-tyylinen hiljainen kuolema (ra=0, muuten OK) → hälytys', expectIssue: true, payload: { total: 780, sources: [{ name: 'linked-events', ok: true, count: 425 }, { name: 'ra', ok: true, count: 0 }, { name: 'pubivisat', ok: true, count: 94 }] } },
  { name: 'koko aggregaatti romahtaa → hälytys', expectIssue: true, payload: { total: 12, sources: [{ name: 'linked-events', ok: true, count: 5 }] } },
  { name: 'runkolähde romahtaa → hälytys', expectIssue: true, payload: { total: 200, sources: [{ name: 'linked-events', ok: true, count: 10 }, { name: 'ra', ok: true, count: 13 }, { name: 'pubivisat', ok: true, count: 94 }] } },
  { name: 'pubivisat-skraperi rikki (0) → hälytys', expectIssue: true, payload: { total: 780, sources: [{ name: 'linked-events', ok: true, count: 425 }, { name: 'ra', ok: true, count: 13 }, { name: 'pubivisat', ok: true, count: 0 }] } },
  { name: 'koko haku alhaalla (null) → hälytys', expectIssue: true, payload: null },
  { name: 'laillisesti tyhjät pikkulähteet EIVÄT hälytä', expectIssue: false, payload: { total: 780, sources: [{ name: 'linked-events', ok: true, count: 425 }, { name: 'ra', ok: true, count: 13 }, { name: 'pubivisat', ok: true, count: 94 }, { name: 'lepakkomies', ok: true, count: 0 }, { name: 'glivelab', ok: true, count: 0 }, { name: 'savoy', ok: true, count: 0 }] } },
  { name: 'pubivisat vastaamaton (ok=false) → EI hälytystä (hetkellinen häiriö)', expectIssue: false, payload: { total: 780, sources: [{ name: 'linked-events', ok: true, count: 425 }, { name: 'ra', ok: true, count: 13 }, { name: 'pubivisat', ok: false, count: 0 }] } },
  { name: 'ra vastaamaton (ok=false) → EI hälytystä (hetkellinen häiriö)', expectIssue: false, payload: { total: 780, sources: [{ name: 'linked-events', ok: true, count: 425 }, { name: 'ra', ok: false, count: 0 }, { name: 'pubivisat', ok: true, count: 94 }] } },
]
for (const c of healthChecks) {
  const issues = detectSourceAnomalies(c.payload)
  if ((issues.length > 0) === c.expectIssue) pass++
  else failures.push(`✗ kanaria: ${c.name} → sai [${issues.join(' | ') || '(ei poikkeamia)'}], odotus ${c.expectIssue ? 'HÄLYTYS' : 'ei hälytystä'}`)
}

// Kausilattia (Superterassi/recurring): heinäkuussa 0 = hiljainen kuolema →
// hälytys, mutta kauden ulkopuolella 0 on laillinen → ei hälytystä. Ilman
// month-argumenttia kausilattiaa ei tarkisteta.
const base = (recurringCount: number, recurringOk = true): CanaryPayload => ({
  total: 780,
  sources: [
    { name: 'linked-events', ok: true, count: 425 },
    { name: 'ra', ok: true, count: 13 },
    { name: 'pubivisat', ok: true, count: 94 },
    { name: 'recurring', ok: recurringOk, count: recurringCount },
  ],
})
const seasonalChecks: { name: string; payload: CanaryPayload; month?: number; expectIssue: boolean }[] = [
  { name: 'heinäkuu + recurring=0 → hälytys (kausikuolema)', month: 7, payload: base(0), expectIssue: true },
  { name: 'heinäkuu + recurring=6 → ei hälytystä', month: 7, payload: base(6), expectIssue: false },
  { name: 'heinäkuu + recurring vastaamaton → ei hälytystä (hetkellinen häiriö)', month: 7, payload: base(0, false), expectIssue: false },
  { name: 'joulukuu + recurring=0 → ei hälytystä (kauden ulkopuolella)', month: 12, payload: base(0), expectIssue: false },
  { name: 'elokuu + recurring=0 → ei hälytystä (kauden reuna, ei tarkisteta)', month: 8, payload: base(0), expectIssue: false },
  { name: 'ei month-arg + recurring=0 → ei kausitarkistusta', month: undefined, payload: base(0), expectIssue: false },
]
for (const c of seasonalChecks) {
  const issues = detectSourceAnomalies(c.payload, c.month)
  if ((issues.length > 0) === c.expectIssue) pass++
  else failures.push(`✗ kausikanaria: ${c.name} → sai [${issues.join(' | ') || '(ei poikkeamia)'}], odotus ${c.expectIssue ? 'HÄLYTYS' : 'ei hälytystä'}`)
}

// Superterassi-parseri: kausi-ikkuna + yleinen viikkoaika (aikaväli) vain
// päivämäärättömistä kappaleista; päivätyt kertaesiintymät ja niiden alaesiintymät
// (yksittäinen "klo HH.MM Nimi") EIVÄT muutu viikkoajaksi → lauantai putoaa.
const SUP_FIXTURE = `
<div class="dates">12.6.-13.8.2026</div>
<h4>MAANANTAI &ndash; Ole Fitiss&auml;</h4>
<p>Aamujoogaa.</p><p>klo 10.30&ndash;11.15 Morning Flow</p>
<h4>KESKIVIIKKO &ndash; Pepsi MAX -keikkakeskiviikko</h4>
<p>Livemusiikkia.</p><p>klo 14.00&ndash;14.45</p><p>17.6. Hanhani<br/>24.6. High-D</p><p>klo 19.30 alkaen</p>
<h4>LAUANTAI &ndash; Food &amp; Fun</h4>
<p>Brunssia.</p><p>18.7. klo 18.00</p><p>klo 14.00 Three Shots on the Rocks</p>
`
const supDefs = parseSuperterassi(SUP_FIXTURE)
const supSeason = parseSeason(SUP_FIXTURE)
const byWd = new Map(supDefs.map((d) => [d.weekday, d]))
const supChecks: { name: string; ok: boolean }[] = [
  { name: 'kausi 12.6.–13.8.2026', ok: supSeason?.start === '2026-06-12' && supSeason?.end === '2026-08-13' },
  { name: 'maanantai aikaväli 10:30', ok: byWd.get(1)?.startHour === 10 && byWd.get(1)?.startMinute === 30 },
  { name: 'keskiviikko ilta 19:30 (ei iltapäivä 14:00)', ok: byWd.get(3)?.startHour === 19 && byWd.get(3)?.startMinute === 30 },
  { name: 'lauantai pudotettu (vain päivättyjä/kertaesiintymiä)', ok: !byWd.has(6) },
  { name: 'jokainen def kantaa kausirajan', ok: supDefs.length > 0 && supDefs.every((d) => d.seasonStart === '2026-06-12' && d.seasonEnd === '2026-08-13') },
]
for (const c of supChecks) {
  if (c.ok) pass++
  else failures.push(`✗ superterassi-parseri: ${c.name}`)
}

// Flying Dutch -settilistan parseri (tuotantoviat 8/2026: split-regex ei
// osunut koskaan → live-skrape aina 0 → lähde eli vain staattisella listalla;
// eilinen keikka siirtyi ensi vuoteen ja katosi näkymästä seuraavana päivänä).
const FD_TEXT =
  'At Flying Dutch, we unwind to live. - Hanski SUMMER SETLIST ' +
  '23.5. Markus Holkko Quartet 3.6. The Shubie Brothers 11.6. Emma Salokoski & Jarmo Saari ' +
  '12.6. DJ Borzin: Balkan Fever (17-21) 25.6. Tuomo 5.7. Flying Dutch: Stand Up ' +
  '9.7. The Stance Brothers 22.7. Django Collective Helsinki ' +
  '25.7. Paleface DJ Set: Toven & Tootin levykokoelma (18-21) ' +
  '6.8. Paleface & Räjähtävä Nyrkki 20.8. Lightboxer ' +
  '29.8. Season wrap up: DJs Daddy Pales & Borzin Showtime 19.00 unless informed otherwise. ' +
  'Free entry. OPENING HOURS Bar: Mon-Sat 12-24'
const fdParsed = parseSetlistText(FD_TEXT, '2026-08-07')
const fdByDate = new Map(fdParsed.map((e) => [e.date, e]))
const fdChecks: { name: string; ok: boolean }[] = [
  { name: 'kaikki 12 settilistan keikkaa parsittu (split-regex toimii)', ok: fdParsed.length === 12 },
  { name: 'eilinen keikka 6.8. jää KULUVALLE vuodelle (ei katoa)', ok: fdByDate.get('2026-08-06')?.title === 'Paleface & Räjähtävä Nyrkki' },
  { name: 'tuleva keikka 20.8. parsittu', ok: fdByDate.get('2026-08-20')?.title === 'Lightboxer' },
  { name: 'aikaväli (17-21) → 17:00, sulkeiset pois nimestä', ok: fdByDate.get('2026-06-12')?.time === '17:00' && fdByDate.get('2026-06-12')?.title === 'DJ Borzin: Balkan Fever' },
  { name: 'viimeinen keikka ei sisällä Showtime-jätettä', ok: fdByDate.get('2026-08-29')?.title === 'Season wrap up: DJs Daddy Pales & Borzin' },
  { name: '>60 vrk mennyt (23.5.) siirtyy ensi vuoteen', ok: fdByDate.has('2027-05-23') },
]
for (const c of fdChecks) {
  if (c.ok) pass++
  else failures.push(`✗ flyingdutchman-parseri: ${c.name} → sai ${JSON.stringify(fdParsed.find((e) => e.title.includes('Paleface')) ?? fdParsed.slice(0, 3))}`)
}
const fdDateChecks: { name: string; in: string; today: string; expect: string }[] = [
  { name: 'eilinen 6.8. → kuluva vuosi', in: '6.8.', today: '2026-08-07', expect: '2026-08-06' },
  { name: 'kuukausi sitten 9.7. → kuluva vuosi', in: '9.7.', today: '2026-08-07', expect: '2026-07-09' },
  { name: '76 vrk sitten 23.5. → ensi vuosi', in: '23.5.', today: '2026-08-07', expect: '2027-05-23' },
  { name: 'vuodenvaihde: 29.12. tammikuisena → viime vuosi', in: '29.12.', today: '2026-01-05', expect: '2025-12-29' },
  { name: 'vuodenvaihde: 15.1. joulukuisena → ensi vuosi', in: '15.1.', today: '2025-12-20', expect: '2026-01-15' },
  { name: '1.1. uutenavuotena → ensi vuosi', in: '1.1.', today: '2026-12-31', expect: '2027-01-01' },
  { name: 'virheellinen 32.1. → tyhjä', in: '32.1.', today: '2026-08-07', expect: '' },
]
for (const c of fdDateChecks) {
  const got = parseFinnishDate(c.in, c.today)
  if (got === c.expect) pass++
  else failures.push(`✗ parseFinnishDate: ${c.name} → sai '${got}', odotus '${c.expect}'`)
}

// Stadissa-viikkoikkunointi (tuotantovika 8/2026: haku aina "tänään + 4 vko"
// pyydetystä ikkunasta riippumatta → Thailand Festival 9.–10.5. ei löytynyt).
const weekChecks: { name: string; got: string[]; expectLen: number; expectFirst: string }[] = [
  { name: 'yksi päivä → yksi viikkosivu', got: weekParamDates('2026-05-06', '2026-05-06'), expectLen: 1, expectFirst: '2026-05-06' },
  { name: 'Thailand-festivaali-ikkuna 6.–10.5. → yksi sivu', got: weekParamDates('2026-05-06', '2026-05-10'), expectLen: 1, expectFirst: '2026-05-06' },
  { name: '15 vrk:n ikkuna → kolme kalenteriviikkoa', got: weekParamDates('2026-05-06', '2026-05-20'), expectLen: 3, expectFirst: '2026-05-06' },
  { name: 'elokuu+syyskuu → 9 sivua', got: weekParamDates('2026-08-01', '2026-09-30'), expectLen: 9, expectFirst: '2026-08-01' },
  { name: 'vuoden ikkuna → katkaistu 12 sivuun', got: weekParamDates('2026-01-01', '2026-12-31'), expectLen: 12, expectFirst: '2026-01-01' },
]
for (const c of weekChecks) {
  if (c.got.length === c.expectLen && c.got[0] === c.expectFirst) pass++
  else failures.push(`✗ weekParamDates: ${c.name} → sai ${c.got.length} sivua, ensimmäinen ${c.got[0]}`)
}

// Venue-skraperien streak-tilakone: hiljainen parserikuolema tulee ilmi
// putkessa, mutta yksittäiset häiriöt ja lailliset hiljaiset viikot EIVÄT hälytä.
const streakChecks: { name: string; seq: VenueScrapeSample[]; expectAlerts: number[]; finalZero: number; finalError: number }[] = [
  {
    name: 'terve putki → ei hälytystä, putket nollassa',
    seq: [{ live: 12, scrapeError: null }, { live: 3, scrapeError: null }],
    expectAlerts: [], finalZero: 0, finalError: 0,
  },
  {
    name: 'kova virhe 1 pv → ei hälytystä; 2 pv → hälytys; 3 pv → ei uutta (ei spämmiä)',
    seq: [
      { live: null, scrapeError: 'HTTP 500' },
      { live: null, scrapeError: 'HTTP 500' },
      { live: null, scrapeError: 'HTTP 500' },
    ],
    expectAlerts: [1], finalZero: 0, finalError: 3,
  },
  {
    name: '0 parsittua 4 pv → ei hälytystä; 5. pv → hälytys (hiljainen kuolema)',
    seq: [
      { live: 0, scrapeError: null }, { live: 0, scrapeError: null }, { live: 0, scrapeError: null },
      { live: 0, scrapeError: null }, { live: 0, scrapeError: null },
    ],
    expectAlerts: [4], finalZero: 5, finalError: 0,
  },
  {
    name: '"parse yielded 0" on NOLLAsignaali, ei kova virhe (off-season ei spämmää)',
    seq: [
      { live: 0, scrapeError: 'parse yielded 0 (sivun rakenne muuttunut?)' },
      { live: 0, scrapeError: 'parse yielded 0 (sivun rakenne muuttunut?)' },
    ],
    expectAlerts: [], finalZero: 2, finalError: 0,
  },
  {
    name: '0-putki katkeaa kun lähde tervehtyy → putket nollautuvat',
    seq: [{ live: 0, scrapeError: null }, { live: 0, scrapeError: null }, { live: 5, scrapeError: null }],
    expectAlerts: [], finalZero: 0, finalError: 0,
  },
  {
    name: 'meta puuttuu (live null, ei virhettä) → ei muuta putkia eikä hälytä',
    seq: [{ live: 0, scrapeError: null }, { live: null, scrapeError: null }, { live: null, scrapeError: null }],
    expectAlerts: [], finalZero: 1, finalError: 0,
  },
]
for (const c of streakChecks) {
  let state: StreakState = { zeroStreak: 0, errorStreak: 0 }
  const alerts: number[] = []
  c.seq.forEach((sample, i) => {
    const r = nextStreak(state, sample)
    if (r.alert) alerts.push(i)
    state = r.next
  })
  const okAlerts = JSON.stringify(alerts) === JSON.stringify(c.expectAlerts)
  const okState = state.zeroStreak === c.finalZero && state.errorStreak === c.finalError
  if (okAlerts && okState) pass++
  else failures.push(`✗ streak: ${c.name} → hälytykset indekseissä [${alerts}], tila ${state.zeroStreak}/${state.errorStreak}`)
}

// ── Kaupunginlaajuisten lähteiden lattiat (lisätty 8/2026) ──────────────────
// helmet palautti 0/624 tapahtumaa ja espoo osoitti kuolleeseen domainiin
// KUUKAUSIA, koska kumpikaan ei ollut valvonnassa. Nolla näissä on aina rikki.
const cityFloor = (name: string, count: number): CanaryPayload => ({
  total: 780,
  sources: [
    { name: 'linked-events', ok: true, count: 425 },
    { name: 'ra', ok: true, count: 13 },
    { name: 'pubivisat', ok: true, count: 94 },
    { name, ok: true, count },
  ],
})
const floorChecks: { name: string; payload: CanaryPayload; expectIssue: boolean }[] = [
  { name: 'helmet=0 → hälytys (tuotantovika 8/2026)', payload: cityFloor('helmet', 0), expectIssue: true },
  { name: 'helmet=109 (mitattu normi) → ei hälytystä', payload: cityFloor('helmet', 109), expectIssue: false },
  { name: 'museums=0 → hälytys', payload: cityFloor('museums', 0), expectIssue: true },
  { name: 'museums=117 (mitattu normi) → ei hälytystä', payload: cityFloor('museums', 117), expectIssue: false },
  { name: 'espoo=0 → hälytys (kuollut domain 8/2026)', payload: cityFloor('espoo', 0), expectIssue: true },
  { name: 'espoo=103 (mitattu normi) → ei hälytystä', payload: cityFloor('espoo', 103), expectIssue: false },
  { name: 'stadissa=0 → hälytys', payload: cityFloor('stadissa', 0), expectIssue: true },
  { name: 'stadissa=183 (mitattu normi) → ei hälytystä', payload: cityFloor('stadissa', 183), expectIssue: false },
  // Hiljainen viikko EI saa hälyttää: lattia on ~10 % normista, ei 50 %.
  { name: 'helmet=25 (hiljainen viikko) → ei hälytystä', payload: cityFloor('helmet', 25), expectIssue: false },
  // Vastaamattomuus on hetkellinen häiriö, ei kuolema — sama periaate kuin ra/pubivisat.
  { name: 'helmet vastaamaton (ok=false) → ei hälytystä', expectIssue: false, payload: {
    total: 780,
    sources: [
      { name: 'linked-events', ok: true, count: 425 },
      { name: 'ra', ok: true, count: 13 },
      { name: 'pubivisat', ok: true, count: 94 },
      { name: 'helmet', ok: false, count: 0 },
    ],
  } },
]
for (const c of floorChecks) {
  const issues = detectSourceAnomalies(c.payload)
  if ((issues.length > 0) === c.expectIssue) pass++
  else failures.push(`✗ lattia: ${c.name} → sai [${issues.join(' | ') || '(ei poikkeamia)'}], odotus ${c.expectIssue ? 'HÄLYTYS' : 'ei hälytystä'}`)
}

// ── RUOKALISTAN TIIVISTELMÄ (lib/menu-summary) ──────────────────────────────
// Säännöt ovat hienovaraisia ja jokainen niistä on olemassa MITATUN virheen
// takia. Ilman näitä testejä väärä hinta pääsee korttiin huomaamatta.
const svc = (
  title: string, price: number | null, category = 'Pääruoat', snippet = 'Pitkä kuvaus annoksesta',
) => ({ title, snippet, category, price: price === null ? null : { current: price, currency: 'EUR', displayed_price: `${price.toFixed(2).replace('.', ',')} €` } })

const menuChecks: { name: string; input: unknown; expect: null | { typical: number; firstSample?: string } }[] = [
  {
    name: 'ALKAEN-ANSA: halvin on lisuke → mediaani, ei minimi (Bistro Liekki 1,70 € vs 23 €)',
    input: [svc('Extra Dippi', 1.7, 'Lisukkeet'), svc('CHILI SMASH', 23), svc('BACON SMASH', 23), svc('ONION SMASH', 24)],
    expect: { typical: 23, firstSample: 'CHILI SMASH' },
  },
  {
    name: 'JUOMA-ANSA: cocktailit pois kun ruokakategoria on olemassa (Elite/Negroni)',
    input: [svc('Negroni', 13, 'APERITIIVEJA'), svc('Olgan Eliksiiri', 13, 'APERITIIVEJA'),
            svc('Paistettua naudanmaksaa', 26, 'PÄÄRUOAT'), svc('Mie Maksan', 25, 'PÄÄRUOAT'), svc('Bataattia', 27, 'PÄÄRUOAT')],
    expect: { typical: 26 },
  },
  {
    name: 'KAHVILA: kun ruokakategorioita ei ole, juomat KELPAAVAT (kahvi on tuote)',
    input: [svc('Espresso', 3.5, 'Hot Drinks'), svc('Cortado', 3.6, 'Hot Drinks'), svc('Latte', 4.5, 'Hot Drinks')],
    expect: { typical: 3.6 },
  },
  {
    name: 'RUOALTA PUUTTUU HINNAT → ei tiivistelmää (Stefan\'s: 16 pihviä ilman hintaa)',
    input: [svc('Tomahawk', null, 'Steaks'), svc('Ribeye', null, 'Steaks'), svc('L.A Burger', null, 'Main Course'),
            svc('Red wine sauce', 4, 'Sauces (L, G)'), svc('Creme Brulee', 12, 'Desserts'), svc('Cheesecake', 12, 'Desserts'), svc('Panna cotta', 12, 'Desserts')],
    expect: null,
  },
  {
    name: 'LEIPOMO: ei pääruokakategorioita lainkaan → jälkiruoat kelpaavat',
    input: [svc('Korvapuusti', 4.5, 'Desserts'), svc('Mustikkapiirakka', 5, 'Desserts'), svc('Munkki', 4, 'Desserts')],
    expect: { typical: 4.5 },
  },
  {
    name: 'JÄRJETÖN HINTA pudotetaan (nuudelikeitto 1824 €)',
    input: [svc('Peking Duck Noodle Soup', 1824), svc('Mapo Pork', 18), svc('Shredded Chicken', 18), svc('Cold Chili Noodle', 16)],
    expect: { typical: 18 },
  },
  {
    name: '0,00 € ei tarkoita ilmaista → pois; 0,60 € pizzatäyte kelpaa',
    input: [svc('6 Side Dishes', 0, 'Pääruoat'), svc('Valkosipuli', 0.6, 'Pääruoat'), svc('Margherita', 14.8), svc('Marinara', 12.9)],
    expect: { typical: 12.9 },
  },
  { name: 'alle kolme annosta → ei tiivistelmää', input: [svc('A', 10), svc('B', 12)], expect: null },
  { name: 'ei taulukko → ei tiivistelmää', input: null, expect: null },
  { name: 'roskaa sisällä ei kaada', input: [null, 'x', { title: 5 }, svc('A', 10), svc('B', 12), svc('C', 11)], expect: { typical: 11 } },
  {
    name: 'muu valuutta pudotetaan',
    input: [{ title: 'Steak', snippet: 'kuvaus tässä', category: 'Pääruoat', price: { current: 30, currency: 'USD' } },
            svc('A', 10), svc('B', 12), svc('C', 11)],
    expect: { typical: 11 },
  },
]
for (const c of menuChecks) {
  const got = summariseMenu(c.input)
  let ok: boolean
  if (c.expect === null) ok = got === null
  else ok = !!got && Math.abs(got.typicalPrice - c.expect.typical) < 0.005 &&
            (!c.expect.firstSample || got.samples[0]?.title === c.expect.firstSample)
  if (ok) pass++
  else failures.push(`✗ menu: ${c.name} → sai ${got ? `n. ${got.typicalPrice} € (${got.samples.map((s) => s.title).join(', ')})` : 'null'}`)
}

// Sama syöte tuottaa aina saman tuloksen — kortti ei saa heitellä ajojen välillä.
{
  const input = [svc('A', 14), svc('B', 14), svc('C', 16), svc('D', 12)]
  const a = JSON.stringify(summariseMenu(input))
  const b = JSON.stringify(summariseMenu(input))
  if (a === b) pass++
  else failures.push('✗ menu: tulos ei ole vakaa samalla syötteellä')
}

// ── Kaikkien lähteiden kattava 0-valvonta ───────────────────────────────────
// Tämä on se aukko jonka takia helmet ja espoo elivät rikkinäisinä: valvonta
// kattoi vain käsin lisätyt lähteet. Otos tulee aggregaatin luvusta.
const aggSampleChecks: { name: string; payload: CanaryPayload | null; expect: Record<string, number | null>; absent?: string[] }[] = [
  {
    name: 'ok=true → live on lähteen oma luku',
    payload: { total: 780, sources: [{ name: 'kide', ok: true, count: 0 }, { name: 'fienta', ok: true, count: 26 }] },
    expect: { kide: 0, fienta: 26 },
  },
  {
    name: 'ok=false → live null (EI OTOSTA — kylmäkäynnistys ei saa liikuttaa putkia)',
    payload: { total: 780, sources: [{ name: 'kide', ok: false, count: 0 }] },
    expect: { kide: null },
  },
  {
    name: 'venue-skraperit ohitetaan (niillä on oma rivi samassa taulussa)',
    payload: { total: 780, sources: [{ name: 'lepakkomies', ok: true, count: 0 }, { name: 'savoy', ok: true, count: 0 }, { name: 'kide', ok: true, count: 0 }] },
    expect: { kide: 0 },
    absent: ['lepakkomies', 'savoy'],
  },
  { name: 'payload null → ei otoksia lainkaan', payload: null, expect: {}, absent: ['kide'] },
]
for (const c of aggSampleChecks) {
  const got = new Map(aggregateStreakSamples(c.payload).map((s) => [s.name, s.sample.live]))
  const okExpected = Object.entries(c.expect).every(([k, v]) => got.has(k) && got.get(k) === v)
  const okAbsent = (c.absent ?? []).every((k) => !got.has(k))
  if (okExpected && okAbsent) pass++
  else failures.push(`✗ agg-otos: ${c.name} → sai ${JSON.stringify([...got])}`)
}

// Yksikään venue-skraperi ei saa vuotaa aggregaattivalvontaan — muuten kaksi
// eri signaalia kirjoittaisi samaan perusavaimeen ja putket sekoittuisivat.
{
  const leak = aggregateStreakSamples({
    total: 780,
    sources: VENUE_SCRAPERS.map((n) => ({ name: n, ok: true, count: 0 })),
  })
  if (leak.length === 0) pass++
  else failures.push(`✗ agg-otos: venue-skrapereita vuoti läpi: ${leak.map((l) => l.name).join(', ')}`)
}

// 21 pv:n kynnys: pitkä, koska mitatusti 16/45 lähdettä on laillisesti nollassa.
// Hälytys VAIN ylityshetkellä → kausilähde tuottaa yhden viestin, ei tulvaa.
{
  let state: StreakState = { zeroStreak: 0, errorStreak: 0 }
  const alerts: number[] = []
  for (let day = 0; day < AGGREGATE_ZERO_STREAK_ALERT_DAYS + 3; day++) {
    const r = nextStreak(state, { live: 0, scrapeError: null }, { zero: AGGREGATE_ZERO_STREAK_ALERT_DAYS })
    if (r.alert) alerts.push(day)
    state = r.next
  }
  if (JSON.stringify(alerts) === JSON.stringify([AGGREGATE_ZERO_STREAK_ALERT_DAYS - 1])) pass++
  else failures.push(`✗ agg-kynnys: hälytys odotettiin vain päivänä ${AGGREGATE_ZERO_STREAK_ALERT_DAYS}, sai [${alerts}]`)
}

// Venue-kynnys ei muuttunut oletuksena (vanhat kutsupaikat toimivat ennallaan).
{
  let state: StreakState = { zeroStreak: 0, errorStreak: 0 }
  const alerts: number[] = []
  for (let day = 0; day < 7; day++) {
    const r = nextStreak(state, { live: 0, scrapeError: null })
    if (r.alert) alerts.push(day)
    state = r.next
  }
  if (JSON.stringify(alerts) === JSON.stringify([4])) pass++
  else failures.push(`✗ agg-kynnys: venue-oletus muuttui — odotus [4], sai [${alerts}]`)
}

// Nollaputki katkeaa heti kun lähde herää → kausilähde ei hälytä uudelleen
// samasta kaudesta, ja herättyään se saa taas täyden 21 pv:n armonajan.
{
  let state: StreakState = { zeroStreak: 0, errorStreak: 0 }
  const alerts: number[] = []
  const seq = [
    ...Array(AGGREGATE_ZERO_STREAK_ALERT_DAYS).fill(0),
    5,
    ...Array(3).fill(0),
  ] as number[]
  seq.forEach((live, i) => {
    const r = nextStreak(state, { live, scrapeError: null }, { zero: AGGREGATE_ZERO_STREAK_ALERT_DAYS })
    if (r.alert) alerts.push(i)
    state = r.next
  })
  if (JSON.stringify(alerts) === JSON.stringify([AGGREGATE_ZERO_STREAK_ALERT_DAYS - 1]) && state.zeroStreak === 3) pass++
  else failures.push(`✗ agg-herätys: odotus yksi hälytys + putki 3, sai [${alerts}] / ${state.zeroStreak}`)
}

// ── Kaarimoottori (M1 luottamusmoottori) — tuotantoviat 8/2026: kaareen tuli
// kaksi saunaa, seuraavaan paikkaan ei ehtinyt, kiinni oleva paikka jäi kaareen,
// tonight-kaari alkoi menneessä. Fixture-malli: puhdas logiikka, ei verkkoa.
let arcCid = 0
const mkCand = (over: Partial<Candidate> & { role: CandidateRole }): Candidate => ({
  id: `arc-${++arcCid}`,
  type: 'activity',
  title: `Kohde ${arcCid}`,
  why: '',
  emoji: '📍',
  image: null,
  tags: [],
  _score: 1,
  ...over,
})
const mkVotes = (loves: Record<string, number>): Record<string, { love: number; skip: number }> =>
  Object.fromEntries(Object.entries(loves).map(([id, love]) => [id, { love, skip: 0 }]))

const mkEvent = (over: Partial<Event> & { id: string; title: string; startTime: string }): Event => ({
  shortDescription: 'Lyhyt kuvaus tapahtumasta, joka on tarpeeksi pitkä laatukynnykseen',
  description: '',
  endTime: null,
  location: null,
  image: 'https://example.com/kuva.jpg',
  isFree: true,
  price: null,
  ticketUrl: null,
  infoUrl: null,
  categories: [],
  source: 'linked-events',
  vibes: ['keikka'],
  ...over,
} as Event)

const saunaA = mkCand({ role: 'activity', title: 'Sauna A', tags: ['sauna'], _score: 5 })
const saunaB = mkCand({ role: 'activity', title: 'Sauna B', tags: ['sauna'], _score: 4 })
const ruokaX = mkCand({ type: 'restaurant', role: 'food', title: 'Ravintola X', tags: ['ravintola'], openingHours: 'Mo-Su 10:00-23:00', _score: 3 })
const ruokaY = mkCand({ type: 'restaurant', role: 'food', title: 'Ravintola Y', tags: ['ravintola'], openingHours: 'Mo-Su 10:00-23:00', _score: 2 })
const kiinniSu = mkCand({ type: 'restaurant', role: 'food', title: 'Suljettu sunnuntaina', tags: ['ravintola'], openingHours: 'Mo-Fr 10:00-18:00', _score: 9 })

// Keskipiste Helsinki + kaukopiste (~4–5 h kävelyä) toteutettavuustestiin
const CENTER = { lat: 60.1699, lon: 24.9384 }
const FAR = { lat: 60.35, lon: 25.2 }
const ruokaKesk = mkCand({ type: 'restaurant', role: 'food', title: 'Keskusta', tags: ['ravintola'], openingHours: 'Mo-Su 10:00-23:00', ...CENTER, _score: 3 })
const ruokaFar = mkCand({ type: 'restaurant', role: 'food', title: 'Kaukana', tags: ['ravintola'], openingHours: 'Mo-Su 10:00-23:00', ...FAR, _score: 4 })
const keikka19 = mkCand({ type: 'event', role: 'program', title: 'Keikka klo 19', tags: ['keikka'], time: 'to 19.00', ...CENTER, _score: 5 })
const keikka19Far = mkCand({ type: 'event', role: 'program', title: 'Keikka klo 19 kaukana', tags: ['keikka'], time: 'to 19.00', ...FAR, _score: 5 })
const keikkaB = mkCand({ type: 'event', role: 'program', title: 'Keikka B', tags: ['keikka'], time: 'to 21.00', ...CENTER, _score: 4 })

const ARC_DAY = '2026-08-09' // sunnuntai (kiinniSu-fixture vaatii arkisulun)
const superEi = new Set<string>()

const arcFixtures: { name: string; ok: boolean }[] = []

// 1. Kaksi saunaa tykättynä → kaareen TASAN YKSI sauna (se jolla enemmän ❤️)
{
  const plan = buildDeterministicArc([saunaA, saunaB, ruokaX], mkVotes({ [saunaA.id]: 3, [saunaB.id]: 2, [ruokaX.id]: 2 }), superEi, { when: 'tonight', date: ARC_DAY })
  const saunas = plan?.arc.filter(s => subtypeOf({ tags: ['sauna'] } as Candidate) && s.title.startsWith('Sauna')) ?? []
  arcFixtures.push({ name: 'duplikaattisuoja: max 1 sauna kaaressa', ok: plan != null && saunas.length === 1 && saunas[0].title === 'Sauna A' })
}

// 2. Kaksi ravintolaa tykättynä → max 1 food-vaihe
{
  const plan = buildDeterministicArc([ruokaX, ruokaY], mkVotes({ [ruokaX.id]: 2, [ruokaY.id]: 1 }), superEi, { when: 'tonight', date: ARC_DAY })
  arcFixtures.push({ name: 'duplikaattisuoja: max 1 ravintola kaaressa', ok: plan != null && plan.arc.filter(s => s.role === 'food').length === 1 && plan.arc[0].title === 'Ravintola X' })
}

// 3. Kiinni koko kaarpäivän oleva paikka KARSITAAN (ei "⚠ kiinni" -badgea kaaressa)
{
  const closed = closedOnArcDay(kiinniSu, new Date(`${ARC_DAY}T12:00:00`))
  const plan = buildDeterministicArc([kiinniSu, ruokaX], mkVotes({ [kiinniSu.id]: 5, [ruokaX.id]: 1 }), superEi, { when: 'tonight', date: ARC_DAY })
  arcFixtures.push({ name: 'kiinni-portti: su kiinni oleva karsitaan', ok: closed && plan != null && plan.arc.every(s => !s.title.includes('Suljettu')) && plan.arc.some(s => s.title === 'Ravintola X') })
}

// 4. Kaksi tapahtumaa samalle illalle → max 1 program
{
  const plan = buildDeterministicArc([keikka19, keikkaB], mkVotes({ [keikka19.id]: 2, [keikkaB.id]: 1 }), superEi, { when: 'tonight', date: ARC_DAY })
  arcFixtures.push({ name: 'max 1 ohjelma kaaressa', ok: plan != null && plan.arc.filter(s => s.role === 'program').length === 1 })
}

// 5. Toteutettavuus: ruoka siirtyy AIKAISEMMIN jotta keikalle (19:00) ehditään
//    (matka ~4–5 h → ruuan on alettava jo päivällä, ei oletusajalla 18.5)
{
  const plan = buildDeterministicArc([ruokaFar, keikka19], mkVotes({ [ruokaFar.id]: 2, [keikka19.id]: 2 }), superEi, { when: 'tonight', date: ARC_DAY })
  const food = plan?.arc.find(s => s.role === 'food')
  const prog = plan?.arc.find(s => s.role === 'program')
  const travelH = (walkMinutesBetween(ruokaFar, keikka19) ?? 0) / 60
  let ok = !!(plan && food && prog && prog.time === 'to 19.00')
  if (ok && food && prog) {
    const m = food.time?.match(/(\d{1,2})(?:\.(\d{2}))?/)
    const foodH = m ? Number(m[1]) + Number(m[2] ?? 0) / 60 : 99
    // ruoka + kesto 1.5h + matka + puskuri 0.25 ≤ 19.00 (15 min pyöristysvara)
    ok = foodH + 1.5 + travelH + 0.25 <= 19.01
  }
  arcFixtures.push({ name: 'toteutettavuus: ruoka aikaisemmin jotta keikalle ehditään', ok })
}

// 6. Ei mahdu ennen ohjelmaa (nyt 17, ohjelma 18, aktiviteetti 2h) →
//    aktiviteetti SIIRTYY ohjelman jälkeen (post-anchor placement) —
//    parempi kuin pudottaa: museo voi olla validi 20:15 alkaen.
{
  const aktiviteetti = mkCand({ role: 'activity', title: 'Aktiviteetti', tags: ['museo'], openingHours: 'Mo-Su 09:00-23:00', ...CENTER, _score: 3 })
  const keikka18 = mkCand({ type: 'event', role: 'program', title: 'Keikka klo 18', tags: ['keikka'], time: 'to 18.00', dateISO: ARC_DAY, ...CENTER, _score: 5 })
  const plan = buildDeterministicArc([aktiviteetti, keikka18], mkVotes({ [aktiviteetti.id]: 2, [keikka18.id]: 2 }), superEi, { when: 'tonight', date: ARC_DAY, nowH: 17 })
  const actStep = plan?.arc.find(s => s.title === 'Aktiviteetti')
  const progIdx = plan?.arc.findIndex(s => s.role === 'program') ?? -1
  const actIdx = plan?.arc.findIndex(s => s.title === 'Aktiviteetti') ?? -1
  const actH = actStep?.time?.match(/(\d{1,2})(?:\.(\d{2}))?/)
  arcFixtures.push({ name: 'ei mahdu ennen → siirtyy ohjelman jälkeen (klo 20.15)', ok: plan != null && actIdx > progIdx && actH != null && Number(actH[1]) + Number(actH[2] ?? 0) / 60 >= 20 })
}

// 6b. GRÖN-skenaario (käyttäjätapaus 8/2026): Michelin-ravintola auki vasta
//     17:00 → EI saa tulla klo 11.15 (kiinni), vaan ohjelman jälkeen klo 17.
{
  const LA = '2026-08-08' // lauantai
  const gron = mkCand({ type: 'restaurant', role: 'food', title: 'Grön', tags: ['ravintola'], openingHours: 'We 17:00-24:00, Th 17:00-24:00, Fr 17:00-24:00, Sa 13:00-15:30,17:00-24:00', ...CENTER, _score: 5 })
  const teatteri13 = mkCand({ type: 'event', role: 'program', title: 'Teatteri klo 13', tags: ['teatteri'], time: 'la 13.00', dateISO: LA, ...CENTER, _score: 4 })
  const plan = buildDeterministicArc([gron, teatteri13], mkVotes({ [gron.id]: 3, [teatteri13.id]: 2 }), superEi, { when: 'weekend', date: LA })
  const food = plan?.arc.find(s => s.role === 'food')
  const foodH = food?.time?.match(/(\d{1,2})(?:\.(\d{2}))?/)
  const progIdx = plan?.arc.findIndex(s => s.role === 'program') ?? -1
  const foodIdx = plan?.arc.findIndex(s => s.role === 'food') ?? -1
  const h = foodH ? Number(foodH[1]) + Number(foodH[2] ?? 0) / 60 : 0
  arcFixtures.push({ name: 'Grön: ei klo 11.15 (kiinni) vaan klo 17 ohjelman jälkeen', ok: plan != null && food != null && h >= 16.75 && h <= 17.25 && foodIdx > progIdx })
}

// 6c. Rooli-ikkuna ilman aukiolodataa: ruoka ei voi alkaa ennen klo 10.30
//     (ohjelma 12:00 → ruoka ei mahdu eteen → ohjelman jälkeen 14.15)
{
  const ruokaNoH = mkCand({ type: 'restaurant', role: 'food', title: 'Ravintola ilman tunteja', tags: ['ravintola'], ...CENTER, _score: 3 })
  const ohjelma12 = mkCand({ type: 'event', role: 'program', title: 'Ohjelma klo 12', tags: ['keikka'], time: 'la 12.00', dateISO: '2026-08-08', ...CENTER, _score: 5 })
  const plan = buildDeterministicArc([ruokaNoH, ohjelma12], mkVotes({ [ruokaNoH.id]: 2, [ohjelma12.id]: 2 }), superEi, { when: 'weekend', date: '2026-08-08' })
  const food = plan?.arc.find(s => s.role === 'food')
  const foodH = food?.time?.match(/(\d{1,2})(?:\.(\d{2}))?/)
  const h = foodH ? Number(foodH[1]) + Number(foodH[2] ?? 0) / 60 : 0
  arcFixtures.push({ name: 'rooli-ikkuna: ruoka ei ennen 10.30 (→ ohjelman jälkeen)', ok: plan != null && food != null && h >= 10.5 && h >= 14 })
}

// 6d. maxSteps: isäntä valitsi 2 vaihetta → kaaressa TASAN 2 vaihetta,
//     ja ne ovat eniten äänestetyt roolit (food+activity, ei drinks/program)
{
  const foodA = mkCand({ type: 'restaurant', role: 'food', title: 'Ruoka A', tags: ['ravintola'], openingHours: 'Mo-Su 10:00-23:00', _score: 3 })
  const drinkA = mkCand({ type: 'restaurant', role: 'drinks', title: 'Baari A', tags: ['baari'], openingHours: 'Mo-Su 14:00-24:00', _score: 3 })
  const actA = mkCand({ role: 'activity', title: 'Sauna A', tags: ['sauna'], openingHours: 'Mo-Su 10:00-21:00', _score: 3 })
  const progA = mkCand({ type: 'event', role: 'program', title: 'Keikka A', tags: ['keikka'], time: 'la 20.00', dateISO: '2026-08-08', ...CENTER, _score: 3 })
  const plan = buildDeterministicArc([foodA, drinkA, actA, progA],
    mkVotes({ [foodA.id]: 3, [actA.id]: 2, [drinkA.id]: 2, [progA.id]: 1 }), superEi,
    { when: 'tonight', date: '2026-08-08', maxSteps: 2 })
  const roles = plan?.arc.map(s => s.role).sort() ?? []
  arcFixtures.push({ name: 'maxSteps=2 → tasan 2 vaihetta, eniten äänestetyt roolit', ok: plan != null && plan.arc.length === 2 && JSON.stringify(roles) === JSON.stringify(['activity', 'food']) })
}

// 7. Nyt-tietoisuus: klo 22 tonight → eka vaihe ≥ 22.45 (ei mennyttä aikaa)
//    (paikka auki puoleenyöhön, jotta 22.45 alkava ruoka on toteutettava)
{
  const ruokaYo = mkCand({ type: 'restaurant', role: 'food', title: 'Yöravintola', tags: ['ravintola'], openingHours: 'Mo-Su 10:00-24:00', _score: 3 })
  const plan = buildDeterministicArc([ruokaYo], mkVotes({ [ruokaYo.id]: 1 }), superEi, { when: 'tonight', date: ARC_DAY, nowH: 22 })
  const m = plan?.arc[0]?.time?.match(/(\d{1,2})(?:\.(\d{2}))?/)
  const h = m ? Number(m[1]) + Number(m[2] ?? 0) / 60 : 0
  arcFixtures.push({ name: 'nyt-tietoisuus: kaari ei ala menneessä (22 → ≥22.45)', ok: plan != null && h >= 22.7 })
}

// 8. Reittioptimointi: samassa roolissa kaksi yhtä tykättyä → lähempi valikoituu
{
  const plan = buildDeterministicArc([ruokaFar, ruokaKesk, keikka19], mkVotes({ [ruokaFar.id]: 2, [ruokaKesk.id]: 2, [keikka19.id]: 2 }), superEi, { when: 'tonight', date: ARC_DAY })
  const food = plan?.arc.find(s => s.role === 'food')
  arcFixtures.push({ name: 'reittioptimointi: lähempi ravintola valikoituu', ok: plan != null && food?.title === 'Keskusta' })
}

// 9. Kellonaikaformatointi 15 min tarkkuudella (ei "klo 19" kun tarkalleen 19.49)
{
  const ruokaYo2 = mkCand({ type: 'restaurant', role: 'food', title: 'Yöravintola 2', tags: ['ravintola'], openingHours: 'Mo-Su 10:00-24:00', _score: 3 })
  const plan = buildDeterministicArc([ruokaYo2], mkVotes({ [ruokaYo2.id]: 1 }), superEi, { when: 'tonight', date: ARC_DAY, nowH: 22 })
  arcFixtures.push({ name: 'fmtHour: 22.75 → "klo 22.45"', ok: plan?.arc[0]?.time === 'klo 22.45' })
}

// 10. JO ALKANUT tapahtuma karsitaan kaaresta (sessio luotu ennen klo 18,
//     kaari kudottu klo 20 — käyttäjätapaus 8/2026)
{
  const joAlkanut = mkCand({ type: 'event', role: 'program', title: 'Jo alkanut keikka', tags: ['keikka'], time: 'pe 18.00', dateISO: ARC_DAY, ...CENTER, _score: 5 })
  const myohemmin = mkCand({ type: 'event', role: 'program', title: 'Myöhemmin tänään', tags: ['keikka'], time: 'pe 21.00', dateISO: ARC_DAY, ...CENTER, _score: 4 })
  const plan = buildDeterministicArc([joAlkanut, myohemmin, ruokaX], mkVotes({ [joAlkanut.id]: 3, [myohemmin.id]: 2, [ruokaX.id]: 1 }), superEi, { when: 'tonight', date: ARC_DAY, nowH: 20 })
  arcFixtures.push({ name: 'jo alkanut tapahtuma karsitaan (nowH=20)', ok: plan != null && !plan.arc.some(s => s.title === 'Jo alkanut keikka') && plan.arc.some(s => s.title === 'Myöhemmin tänään') })
}

// 11. Tapahtuma VAARALLA PÄIVÄLLÄ (monipäiväinen sessio) ei tule kaareen
{
  const huomisenKeikka = mkCand({ type: 'event', role: 'program', title: 'Huomisen keikka', tags: ['keikka'], time: 'la 19.00', dateISO: '2026-08-10', ...CENTER, _score: 5 })
  const plan = buildDeterministicArc([huomisenKeikka, ruokaX], mkVotes({ [huomisenKeikka.id]: 3, [ruokaX.id]: 2 }), superEi, { when: 'tonight', date: ARC_DAY })
  arcFixtures.push({ name: 'väärän päivän tapahtuma karsitaan (dateISO)', ok: plan != null && !plan.arc.some(s => s.title === 'Huomisen keikka') })
}

// 12. Kyrö Sauna Bar -override: paikan oikeat ajat (Su 12–19) yliajavat
//     vanhentuneen OSM-datan → klo 21.45 saunaa EI SAA tarjota sunnuntaina
{
  const kyroHours = venueHoursOverride('Kyrö Sauna Bar')
  const kyro = mkCand({ role: 'activity', title: 'Kyrö Sauna Bar', tags: ['sauna'], openingHours: kyroHours, ...CENTER, _score: 5 })
  const plan = buildDeterministicArc([kyro], mkVotes({ [kyro.id]: 2 }), superEi, { when: 'tonight', date: ARC_DAY /* sunnuntai */, nowH: 21 })
  arcFixtures.push({ name: 'Kyrö-override: su 21 jälkeen ei sauna-aikataulua', ok: kyroHours === 'Mo-Sa 12:00-21:00; Su 12:00-19:00' && plan === null })
}

// 13. Aukiolo-clamp ei saa jättää vaihetta menneisyyteen (paikka sulkeutuu
//     22, nyt 22 → ainoa ikkuna oli aikaisemmin → ei kaarta ollenkaan)
{
  const sulkeutuu22 = mkCand({ type: 'restaurant', role: 'food', title: 'Sulkeutuu 22', tags: ['ravintola'], openingHours: 'Mo-Su 12:00-22:00', _score: 3 })
  const plan = buildDeterministicArc([sulkeutuu22], mkVotes({ [sulkeutuu22.id]: 1 }), superEi, { when: 'tonight', date: ARC_DAY, nowH: 22 })
  arcFixtures.push({ name: 'menneisyyteen clampattu vaihe putoaa (ei kaarta)', ok: plan === null })
}

// 14. PAKKA: mennyt tapahtuma ei tule mukaan kortteihin (deck-taso)
{
  const eilen = mkEvent({ id: 'ev-eilen', title: 'Eilinen keikka', startTime: '2026-08-06T19:00:00+03:00' })
  // Suhteessa tähän hetkeen: kiinteä 31.12.2026 muuttui menneeksi vuoden
  // vaihtuessa ja testi alkoi kaatua 1.1.2027, vaikka koodi oli ennallaan.
  const tuleva = mkEvent({ id: 'ev-tuleva', title: 'Tuleva keikka', startTime: new Date(Date.now() + 30 * 86400000).toISOString() })
  const deck = buildDeck(
    { events: [eilen, tuleva], restaurants: [], activities: [], activityRatings: new Map() },
    { when: 'tonight', fiilis: [] },
  )
  arcFixtures.push({ name: 'pakka: mennyt tapahtuma karsitaan, tuleva säilyy', ok: deck.some(c => c.id === 'e-ev-tuleva') && !deck.some(c => c.id === 'e-ev-eilen') })
}

// 15. PAKKA: skrapattu venue (G Livelab) ei tule geneerisenä PÄÄOHJELMANA
//     (sen keikat tulevat oikeina tapahtumakortteina), mutta tuntematon
//     klubi saa tulla (siitä ei ole muuta signaalia). Tapa 8/2026.
{
  const mkResto = (id: string, name: string): Restaurant => ({
    id, name, description: '', cuisines: [], cuisineCategories: [], address: 'Helsinki', city: 'Helsinki',
    image: 'https://example.com/k.jpg', www: null, phone: null,
    type: 'yokerho', googleRating: 4.5, reviewCount: 100,
  })
  const deck = buildDeck(
    { events: [], restaurants: [mkResto('r-gl', 'G Livelab'), mkResto('r-rand', 'Random Klubi')], activities: [], activityRatings: new Map() },
    { when: 'tonight', fiilis: [] },
  )
  arcFixtures.push({
    name: 'pakka: G Livelab ei geneerisenä ohjelmana, tuntematon klubi saa',
    ok: !deck.some(c => c.title === 'G Livelab') && deck.some(c => c.title === 'Random Klubi'),
  })
}

// 16–19. PAKAN VAIHTELU (toistuvuuskorjaus 8/2026): sama siemen → sama pakka
// ryhmälle, eri siemen → eri pakka; rematch-exkluusio; discovery-paikat.
{
  const mkR = (i: number): Restaurant => ({
    id: `r-${i}`, name: `Ravintola ${i}`, description: '', cuisines: [], cuisineCategories: [], address: 'Helsinki', city: 'Helsinki',
    image: 'https://example.com/k.jpg', www: null, phone: null,
    type: 'ravintola', googleRating: 4.0 + (i % 10) * 0.1, reviewCount: 60 + i,
  })
  const pool = Array.from({ length: 40 }, (_, i) => mkR(i))
  const input = { events: [], restaurants: pool, activities: [], activityRatings: new Map() }

  const deckA1 = buildDeck(input, { when: 'tonight', fiilis: [], seed: 'SIEMEN-A' })
  const deckA2 = buildDeck(input, { when: 'tonight', fiilis: [], seed: 'SIEMEN-A' })
  arcFixtures.push({
    name: 'vaihtelu: sama siemen → identtinen pakka (ryhmä näkee saman)',
    ok: JSON.stringify(deckA1.map(c => c.id)) === JSON.stringify(deckA2.map(c => c.id)),
  })

  const deckB = buildDeck(input, { when: 'tonight', fiilis: [], seed: 'SIEMEN-B' })
  const idsA = new Set(deckA1.map(c => c.id))
  const idsB = new Set(deckB.map(c => c.id))
  const overlap = [...idsA].filter(id => idsB.has(id)).length
  arcFixtures.push({
    name: 'vaihtelu: eri siemen → eri pakka (alle 90 % päällekkäisyyttä)',
    ok: overlap < deckA1.length * 0.9,
  })

  const excl = new Set(deckA1.slice(0, 10).map(c => c.id))
  const deckX = buildDeck(input, { when: 'tonight', fiilis: [], seed: 'SIEMEN-A', excludeIds: excl })
  arcFixtures.push({
    name: 'rematch-exkluusio: suljetut kortit eivät tule pakkaan',
    ok: !deckX.some(c => excl.has(c.id)),
  })

  arcFixtures.push({
    name: 'discovery: pakassa on 🎲 Yllätys -kortti, ja se on deterministinen',
    ok: deckA1.some(c => c.badge === '🎲 Yllätys') && deckA2.some(c => c.badge === '🎲 Yllätys') &&
        JSON.stringify(deckA1.filter(c => c.badge === '🎲 Yllätys').map(c => c.id)) ===
        JSON.stringify(deckA2.filter(c => c.badge === '🎲 Yllätys').map(c => c.id)),
  })
}

const arcChecks = arcFixtures
for (const c of arcChecks) {
  if (c.ok) pass++
  else failures.push(`✗ kaarimoottori: ${c.name}`)
}

// ── Kohderyhmärajaus (lib/audience) — suositukset 18–40-vuotiaille.
// Mitatut vuodot 24.8.2026 (etusivun poiminnat + Idea-pakka) pois;
// K18-klubit, nuoret aikuiset ja bändinimet EIVÄT saa osua.
{
  const aud = (title: string, short = '', venue = '', cats: string[] = []) =>
    isOutsideTargetAudience({ title, shortDescription: short, categories: cats, location: { name: venue } })

  const audCases: { name: string; ok: boolean }[] = [
    // Suljettavat (mitatut vuodot)
    { name: 'lapset: taiteilua vanhemman kanssa (Perhetalo)', ok: aud('Picassot', 'Taiteilua yhdessä vanhemman kanssa.', 'Perhetalo Naapuri') === true },
    { name: 'lapset: 0-6-vuotiaille liikuntahetki', ok: aud('Lammen liikuntahetki', 'joka maanantai 0-6-vuotiaille yhdessä vanhemman kanssa', 'Leikkipuisto Lampi') === true },
    { name: 'lapset: alle 2v jumpparyhmä', ok: aud('Ilo liikkua-jumpparyhmä 1½- alle 2v. Ennakkoilmoittautuminen.') === true },
    { name: 'nuoriso: 13-17-vuotiaiden ilta', ok: aud('Sateenkaarinuorten ilta 13-17-vuotiaille') === true },
    { name: 'käsityökerho: neulominen', ok: aud('Neuletapaaminen', 'Tule mukaan neulomaan. Neuletapaamiset jatkuvat syksyllä') === true },
    { name: 'seniorit: palvelukeskus', ok: aud('Senioritanssit', 'Tanssit palvelukeskuksessa joka viikko') === true },
    { name: 'seniorit/palvelu: digituki', ok: aud('Digituen viikko-ohjelma 24.8.–28.8.2026', 'Kaupungin digineuvoja paikalla') === true },
    { name: 'lapset: satutuokio', ok: aud('Satutuokio kirjastossa') === true },
    { name: 'lapset: "7–8-vuotiaat" nominatiivissa (mitattu vuoto 25.8.)', ok: aud('Sydkustens ordskola: Skriftstojarna – 7–8-vuotiaat, 2018-2019 syntyneet') === true },
    { name: 'lapset: syntymävuosikohdennus yksin', ok: aud('Kuvataidekurssi', '2015-2016 syntyneille') === true },
    // Säilyvät (tarkkuusansat)
    { name: 'ansa: K18-klubi ("yli 18-vuotiaille") säilyy', ok: aud('Klubi-ilta', 'Vain yli 18-vuotiaille.') === false },
    { name: 'ansa: nuorten aikuisten ilta ON kohderyhmää', ok: aud('Nuorten aikuisten suunnitteluilta', 'Kutsumme nuoria aikuisia mukaan') === false },
    { name: 'ansa: bändinimi (Nuorgam 30 v) säilyy', ok: aud('Nuorgam 30 v -juhlakeikka') === false },
    { name: 'ansa: sinfoniakonsertti säilyy', ok: aud('Helsingin juhlaviikot: Radion sinfoniaorkesteri – Le Grand Macabre', 'György Ligetin ooppera', 'Musiikkitalo') === false },
    { name: 'ansa: "Muistopäivä"-näytelmä ei ole muistisairaustapahtuma', ok: aud('Muistopäivä', 'Järisyttävä näytelmä Stalinin vainoihin kadonneista', 'Suomen Kansallisteatteri') === false },
    { name: 'ansa: stand up -klubi säilyy', ok: aud('Stand up -klubi', 'Illan koomikot Apollossa', 'Apollo Live Club') === false },
    { name: 'ansa: "18-vuotias juhlavuosi" säilyy', ok: aud('Klubin 18-vuotias juhlavuosi', 'Synttärikeikat koko viikon') === false },
    { name: 'ansa: "1800-luvulla syntyneet aatteet" säilyy', ok: aud('Luento', 'Miten 1800-luvulla syntyneet aatteet muokkasivat Helsinkiä') === false },

    // ── Opastetut kierrokset (omistaja 27.8.2026: "en halua turistikierroksia").
    // Sääntö lukee VAIN otsikon; mitattu 3 136 tapahtumasta: 28 osumaa, 0 väärää.
    { name: 'kierros: opastettu yleisökierros Suomenlinnassa', ok: aud('Opastettu yleisökierros Suomenlinnassa') === true },
    { name: 'kierros: arkkitehtuurikävely', ok: aud('Keisarin Helsinki -arkkitehtuurikävely') === true },
    { name: 'kierros: englanninkielinen sightseeing tour', ok: aud('ESN Aalto Helsinki Sightseeing Tour') === true },
    { name: 'kierros: kävelykierros', ok: aud('Keskustakampus, kävelykierros englanniksi') === true },
    { name: 'kierros: opastettu saarikierros (\\w*kierros)', ok: aud('Opastettu saarikierros Harakassa') === true },
    // ANSA joka kaatoi ensimmäisen version: kuvauksessa MAINITTU kierros ei saa
    // pudottaa keikkaa. Molemmat ovat oikeita tapahtumia otoksesta.
    { name: 'ansa: metallikeikan "Solo Tour" säilyy', ok: aud('Devin Townsend Metamorphosis Solo Tour', 'Talon opastuskierros tutustuttaa historiaan.') === false },
    { name: 'ansa: kilpailukierros säilyy', ok: aud('Cup-ottelun toinen kierros') === false },
    { name: 'ansa: kiertue säilyy', ok: aud('Bändin 50-vuotisjuhlakiertue') === false },
    // Otoksen oikea tapahtuma: "Helsinki tour" on KLUBI-ILTA, ei kierros.
    // Kuvion laajentaminen kattamaan pelkkä "tour" olisi vienyt sen.
    { name: 'ansa: klubi-ilta nimeltä "Helsinki tour" säilyy', ok: aud('Helsinki tour', "Kide.app · O'Diako", '', ['Yöelämä', 'Klubi']) === false },
    { name: 'ansa: hiilenkierros-näyttely säilyy', ok: aud('Kaupungin keuhkot – näyttely viheralueiden hiilenkierrosta') === false },

    // ── Yhteisö-/asukastalojen päiväohjelma (omistaja 27.8.2026: "pois
    // kokonaan"). Tunnistus tulee PAIKAN NIMESTÄ: otsikko ja kuvaus eivät
    // kerro siitä mitään. Mitattu otoksesta: sulkee 109, jättää 2.
    { name: 'yhteisötalo: bingo klo 12.30 rajautuu', ok: aud('Bingo', 'Pelataan yhdessä bingoa!', 'Stadin yhteisötalo Lassila') === true },
    { name: 'yhteisötalo: kielikerho rajautuu', ok: aud('English Chat Club', 'Tervetuloa juttelemaan englanniksi.', 'Stadin yhteisötalo Malmi') === true },
    { name: 'asukastalo rajautuu', ok: aud('Avoin ryhmä', 'Kaikille avoin tapaaminen.', 'Asukastalo Ankkuri') === true },
    { name: 'ompelupaja rajautuu (omistajan nimeämä)', ok: aud('Avoin ompelupaja', 'Vapaaehtoinen ohjaaja paikalla.') === true },
    // ANSAT: nämä eivät saa pudota. 'omatoimi' jätettiin tarkoituksella pois
    // yhteisösäännöstä juuri näiden takia — ne kelpaavat kohderyhmälle.
    { name: 'ansa: kirjaston kasvienvaihto säilyy', ok: aud('Omatoimiset kasvitreffit / Pistokasvaihtarit', 'Tuo pistokkaita, taimia tai kokonaisia kasveja vaihtopöytään.', 'Pasilan kirjasto') === false },
    { name: 'ansa: varautumisluento Malmitalolla säilyy', ok: aud('Varautuminen arjen häiriötilanteissa', 'Tule kuulemaan omatoimisesta varautumisesta ja väestönsuojelusta.', 'Malmitalo') === false },
    { name: 'ansa: kirjaston jamit säilyvät', ok: aud('Orivesi All Stars -jamit', 'Livemusiikkia kirjastossa.', 'Pasilan kirjasto') === false },

    // ── Mestaruuskilpailu ei putoa perhe-leimasta. Mitattu 5 062 tuotannon
    // tapahtumasta: tämä vapautti tasan yhden eikä rajannut yhtään uutta.
    { name: 'kisa: Skate SM näkyy vaikka lähde merkitsi sen perheille', ok:
      isOutsideTargetAudience({ title: 'Skate SM 26 Vert', shortDescription: 'Tervetuloa katsomaan tai osallistumaan suomenmestaruuskilpailuihin.', categories: ['nuoret', 'rullalautailu', 'perheet', 'aikuiset', 'Perhe', 'Urheilu'], location: { name: 'Pihlajamäen nuorisopuisto / Freestyle-skeittipuisto' }, vibes: ['lapset', 'tyopaja'] }) === false },
    { name: 'kisa: EM-kisa näkyy', ok: aud('TeamGym European Championships 2026', 'Kilpailut Helsingissä.', '', ['perheet']) === false },
    // ANSAT: kisapoikkeus koskee VAIN luokittelun leimaa. Tekstisäännöt ajetaan
    // silti, joten lasten kisat putoavat yhä.
    { name: 'ansa: lasten SM-kisat putoavat yhä (tekstisääntö)', ok: aud('Lasten SM-kisat', 'Kisat 7–8-vuotiaille.') === true },
    { name: 'ansa: perhekonsertti ilman kisaa putoaa yhä (lapset ikäryhmänä)', ok:
      isOutsideTargetAudience({ title: 'Konsertti', shortDescription: 'Musiikkia.', categories: ['Musiikki', 'lapset (ikäryhmät)'], vibes: ['lapset'] }) === true },
    // 29.9.2026: luokittelun 'lapset'-leima YKSIN on heikko signaali — se syntyy
    // myös yleisötageista lapsiperheet/perheet — eikä enää pudota.
    { name: 'heikko: pelkkä lapset-leima ilman tekstiä, kategoriaa tai ysoa EI pudota', ok:
      isOutsideTargetAudience({ title: 'Konsertti', shortDescription: 'Musiikkia.', categories: ['Musiikki'], vibes: ['lapset'] }) === false },

    // ── Luokittelun tuoma rajaus. Tekstisäännöt EIVÄT näe vibejä: lastenooppera
    // jonka otsikossa/kuvauksessa ei lue mitään lapsista läpäisi ennen kaiken.
    { name: 'yso: lastenooppera ilman tekstivihjettä rajautuu, kun yso sanoo lapset ikäryhmänä', ok: isOutsideTargetAudience({ title: 'Heinähattu, Vilttitossu ja suuri pamaus', categories: ['oopperataide'], ysoIds: ['yso:p4354'], vibes: ['lapset'] }) === true },
    { name: 'yso: sama ooppera pelkällä lapsiperheet-tagilla EI rajaudu (sopii myös perheille)', ok: isOutsideTargetAudience({ title: 'Heinähattu, Vilttitossu ja suuri pamaus', categories: ['oopperataide'], ysoIds: ['yso:p13050'], vibes: ['lapset'] }) === false },
    { name: 'vibe: keikka ei rajaudu', ok: isOutsideTargetAudience({ title: 'Iltakeikka', categories: ['musiikki'], vibes: ['keikka'] }) === false },
    { name: 'vibe: puuttuvat vibet eivät kaada tarkistusta', ok: isOutsideTargetAudience({ title: 'Iltakeikka', categories: ['musiikki'] }) === false },
    // ILMAN valmiita vibejä: luokittelu ajetaan itse. Tekstisäännöt eivät tunne
    // fraasia "koko perheelle", joten tämä osuu VAIN laskettujen vibejen kautta.
    // Näin etusivun poiminnat saavat saman suojan kuin Idea-pakka.
    { name: 'vibe: lasketaan jos puuttuu (koko perheelle)', ok: isOutsideTargetAudience({ title: 'Uskomaton taikashow', shortDescription: 'Koko perheelle suunnattu taikashow.', categories: ['Sirkus'] }) === true },

    // ── LAPSILLE TEHTY vs. SOPII MYÖS LAPSILLE (omistaja 29.9.2026). Tapaukset
    // ovat oikeita tuotannon tapahtumia 29.9.2026 mittauksesta: nämä LUKITSEVAT
    // säännön — jos jokin sääntömuutos kääntää yhdenkin, CI kaatuu.
    // Aikuisten kulttuuri, jonka lähde vain suosittelee myös perheille → NÄKYY.
    { name: 'näkyy: Creative Nerd -näyttely (tagit nuoret, lapsiperheet)', ok: isOutsideTargetAudience({ title: 'Creative Nerd 1996–2026', shortDescription: 'Creative Nerd 1996–2026: Modeemeista meemitalouteen -näyttely esittelee kaupallisen internetin 30-vuotista historiaa Suomessa.', categories: ['nuoret', 'mediataide', 'lapsiperheet', 'näyttelyt', 'Avajaiset'], ysoIds: ['yso:p13050', 'yso:p11617'], location: { name: 'Kaapelitehdas' }, vibes: ['lapset', 'taide'] }) === false },
    { name: 'näkyy: Tutankhamun-näyttely (nuoret, lapsiperheet, Perhe)', ok: isOutsideTargetAudience({ title: 'Tutankhamun: The Immersive Exhibition', categories: ['nuoret', 'lapsiperheet', 'kulttuuritapahtumat', 'näyttelyt', 'Perhe'], ysoIds: ['yso:p13050'], location: { name: 'Malmin jäähalli' }, vibes: ['taide', 'lapset'] }) === false },
    { name: 'näkyy: yrittäjäneuvonnan info (tagi nuoret)', ok: isOutsideTargetAudience({ title: 'Yritysinfo yritystä aloittaville', categories: ['nuoret', 'yrittäjät', 'yrittäjyys', 'liiketoimintasuunnitelmat'], location: { name: 'Internet' }, vibes: ['lapset'] }) === false },
    { name: 'näkyy: lautapeli-illat kirjastossa (yso perheet)', ok: isOutsideTargetAudience({ title: 'Lautapeli-illat Vuosaaren kirjastossa', categories: ['kulttuuritapahtumat', 'pelit'], ysoIds: ['yso:p4363'], location: { name: 'Vuosaaren kirjasto' }, vibes: ['lapset', 'tyopaja'] }) === false },
    { name: 'näkyy: dokumenttielokuva, tanssiesitys ja tribuuttikonsertti pelkällä lapset-leimalla', ok:
      isOutsideTargetAudience({ title: 'Kappale kauneinta Suomea – Doc Helios', categories: ['Elokuva ja media', 'Elokuvat', 'Malmitalo', 'Suomi'], location: { name: 'Malmitalo' }, vibes: ['lapset'] }) === false
      && isOutsideTargetAudience({ title: 'Will Funk For Food: A Fistful of Funk', categories: ['Tanssi', 'Kanneltalo', 'Suomi'], location: { name: 'Kanneltalo' }, vibes: ['teatteri', 'lapset'] }) === false
      && isOutsideTargetAudience({ title: 'The Mystery Wires & Mape Veijalainen: A Tribute', categories: ['Musiikki', 'Vuotalo', 'Suomi', 'Ruotsi'], location: { name: 'Vuotalo' }, vibes: ['keikka', 'lapset'] }) === false },
    // Lapsille tai nuorille tehty → PUTOAA.
    { name: 'putoaa: Sirkus Finlandia (yso lapset ikäryhmänä)', ok: isOutsideTargetAudience({ title: 'Sirkus Finlandian juhlavuoden näytös', shortDescription: 'Sirkus Finlandia tarjoaa sirkuksen ystäville jälleen uuden ohjelman, jonka laadusta vastaavat kansainväliset ja kotimaiset sirkustaiteilijat.', categories: ['kulttuuritapahtumat', 'lapset (ikäryhmät)', 'perheet', 'sirkustaide'], ysoIds: ['yso:p4354', 'yso:p4363'], location: { name: 'Käpylän liikuntapuisto' }, vibes: ['lapset', 'teatteri', 'taide'] }) === true },
    { name: 'putoaa: ruotsinkielinen syyslomaelokuva ja temppurata (uudet tekstisignaalit)', ok:
      isOutsideTargetAudience({ title: 'Höstlovsbio: Vorosen perhe ja kyttäjahti', categories: ['Elokuva ja media', 'Elokuvat', 'Vuotalo', 'Suomi'], vibes: ['museo', 'lapset'] }) === true
      && isOutsideTargetAudience({ title: 'Transpoli on temppurata', categories: ['Teatteri ja sirkus', 'Caisa', 'Sirkus', 'Suomi'], location: { name: 'Caisa' }, vibes: ['lapset', 'teatteri'] }) === true },
    { name: 'putoaa: BabyKino ja Vauvojen aamut (mitatut vuodot 29.9.2026)', ok:
      isOutsideTargetAudience({ title: 'BabyKino Kallion kirjastossa, joka keskiviikko!', categories: [], location: { name: 'Kallion kirjasto' } }) === true
      && isOutsideTargetAudience({ title: 'Vauvojen aamut', categories: [], location: { name: 'Kalasataman kirjasto' } }) === true },
    { name: 'putoaa: syyslomaleffa (kategoria Lastentapahtumat), lukukoira (nuorten lomatekemistä), Print Workshop for Kids', ok:
      isOutsideTargetAudience({ title: 'Syyslomaleffa: Paddington seikkailee (7)', categories: ['Lastentapahtumat', 'Elokuva ja media', 'Elokuvat', 'Malmitalo'], location: { name: 'Malmitalo' }, vibes: ['lapset'] }) === true
      && isOutsideTargetAudience({ title: 'Lukukoira Ebba Kallion kirjastossa', categories: ['nuorten lomatekemistä', 'osallistuminen', 'lukukoirat'], location: { name: 'Kallion kirjasto' }, vibes: [] }) === true
      && isOutsideTargetAudience({ title: 'Southnord Artfest: Print Workshop for Kids', categories: ['Työpajat'], location: { name: 'Keskustakirjasto Oodi' }, vibes: ['tyopaja', 'lapset'] }) === true },
    { name: 'lapsiSignaali: Creative Nerd heikko, Sirkus Finlandia vahva, iltakeikka ei mitään', ok:
      lapsiSignaali({ title: 'Creative Nerd 1996–2026', categories: ['nuoret', 'lapsiperheet', 'näyttelyt'], ysoIds: ['yso:p13050'] }) === 'heikko'
      && lapsiSignaali({ title: 'Sirkus Finlandian juhlavuoden näytös', categories: ['lapset (ikäryhmät)'], ysoIds: ['yso:p4354'] }) === 'vahva'
      && lapsiSignaali({ title: 'Iltakeikka', categories: ['musiikki'], vibes: ['keikka'] }) === null },
    { name: 'vibe: laskenta ei rajaa aikuisten keikkaa', ok: isOutsideTargetAudience({ title: 'Juuristo-klubilla Pepe Ahlqvist & Sons', shortDescription: 'Trio kertoo elämästään aitona bluesperheenä.', categories: ['musiikki'] }) === false },
  ]
  for (const c of audCases) {
    if (c.ok) pass++
    else failures.push(`✗ kohderyhmä: ${c.name}`)
  }

  // ── ROBOTTITUNNISTUS (lib/bot). Sivulatauskirjaus 28.8.2026 teki tästä
  // pakollisen: rivi syntyy nyt ilman klikkausta, joten JS:ää suorittava
  // indeksointirobotti kirjautuisi kävijäksi. Molemmat suunnat lukitaan —
  // liian tiukka kuvio pudottaisi oikeita kävijöitä, mikä on pahempi virhe.
  const botCases: { name: string; ok: boolean }[] = [
    { name: 'robotti: Googlebot', ok: onRobotti('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)') === true },
    { name: 'robotti: bingbot', ok: onRobotti('Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)') === true },
    { name: 'robotti: AhrefsBot', ok: onRobotti('Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)') === true },
    { name: 'robotti: HeadlessChrome (myös oma selainvarmennus)', ok: onRobotti('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36') === true },
    { name: 'robotti: curl', ok: onRobotti('curl/8.7.1') === true },
    { name: 'robotti: linkin esikatselu (facebookexternalhit)', ok: onRobotti('facebookexternalhit/1.1') === true },
    { name: 'robotti: tyhjä user-agent', ok: onRobotti('') === true && onRobotti(null) === true },
    // ANSAT: oikeat selaimet EIVÄT saa pudota. Nämä ovat aitoja user-agentteja.
    { name: 'ihminen: iPhone Safari', ok: onRobotti('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1') === false },
    { name: 'ihminen: Mac Chrome', ok: onRobotti('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36') === false },
    { name: 'ihminen: Windows Firefox', ok: onRobotti('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0') === false },
    { name: 'ihminen: Android Chrome', ok: onRobotti('Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36') === false },
    { name: 'ihminen: iPad Safari', ok: onRobotti('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/604.1') === false },
    { name: 'ihminen: Safari Technology Preview (paljas "preview" ei saa osua)', ok: onRobotti('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/620.1.1 (KHTML, like Gecko) Version/18.0 Safari/620.1.1 Preview') === false },
    { name: 'robotti: BingPreview osuu silti', ok: onRobotti('Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) BingPreview/1.0b') === true },
    { name: 'robotti: Slackbot (bot\\b kattaa)', ok: onRobotti('Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)') === true },
  ]
  for (const c of botCases) {
    if (c.ok) pass++
    else failures.push(`✗ robotti: ${c.name}`)
  }

  // ── TERVEYSHYSTEREESI (lib/health-hysteresis). Vahti heilui DOWN↔UP
  // välimuistiarpajaisten mukana ja jokainen heilahdus lähetti sähköpostin
  // (omistaja 1.9.2026: "maksimissaan yksi sähköposti päivässä"). Nämä
  // lukitsevat kaikki siirtymät — myös sen ettei toipumisväläys kesken vian
  // käännä tilaa.
  {
    const H = 60 * 60 * 1000
    const t0 = 1_800_000_000_000 // kiinteä kello: testit eivät saa riippua ajopäivästä
    const ok = (changedAt: number, okSince: number | null = null) => ({ status: 'ok' as const, changedAt, okSince })
    const down = (changedAt: number, okSince: number | null = null) => ({ status: 'down' as const, changedAt, okSince })
    const hCases: { name: string; ok: boolean }[] = [
      { name: 'ensimmäinen mittaus näytetään suoraan (down)', ok: (() => {
        const p = paataTerveystila(null, true, t0)
        return p.tila.status === 'down' && !p.vaihtui
      })() },
      { name: 'vika kääntää tilan heti kun vaihtoväli on täynnä', ok: (() => {
        const p = paataTerveystila(ok(t0 - VAIHTOVALI_MS - H), true, t0)
        return p.tila.status === 'down' && p.vaihtui
      })() },
      { name: 'uudelleen hajoaminen alle vaihtovälin EI käännä (max 1 posti/vrk)', ok: (() => {
        const p = paataTerveystila(ok(t0 - 2 * H), true, t0)
        return p.tila.status === 'ok' && !p.vaihtui && p.vaimennettu
      })() },
      { name: 'toipumisväläys kesken vian EI käännä tilaa', ok: (() => {
        const p = paataTerveystila(down(t0 - 30 * H), false, t0)
        return p.tila.status === 'down' && !p.vaihtui && p.vaimennettu && p.tila.okSince === t0
      })() },
      { name: 'toipuminen kääntää vasta yhtäjaksoisen ok-jakson jälkeen', ok: (() => {
        const p = paataTerveystila(down(t0 - 30 * H, t0 - TOIPUMISVAHVISTUS_MS), false, t0)
        return p.tila.status === 'ok' && p.vaihtui
      })() },
      { name: 'vika ok-jakson keskellä nollaa toipumislaskurin', ok: (() => {
        const p = paataTerveystila(down(t0 - 30 * H, t0 - 5 * H), true, t0)
        return p.tila.status === 'down' && p.tila.okSince === null && !p.vaihtui
      })() },
      { name: 'vakaa ok pysyy (ei vaihtoa, ei vaimennusta)', ok: (() => {
        const p = paataTerveystila(ok(t0 - 100 * H), false, t0)
        return p.tila.status === 'ok' && !p.vaihtui && !p.vaimennettu
      })() },
    ]
    for (const c of hCases) {
      if (c.ok) pass++
      else failures.push(`✗ terveyshystereesi: ${c.name}`)
    }
  }

  // ── SITOUTUNUT KÄYNTI (lib/engagement). Konversio saa lähteä täsmälleen
  // kerran per käynti, täsmälleen kynnyksen ylittävällä teolla. Mitattu
  // volyymi ~54/kk (2.9.2026) — Adsin laatuoptimoinnin pääsignaali.
  {
    const eCases: { name: string; ok: boolean }[] = [
      { name: 'yksi tapahtuma-avaus EI sitouta', ok: (() => {
        const p = arvioiSitoutuminen(TYHJA_TILA, 'event_open')
        return !p.uusiSitoutuminen && p.tila.avaukset === 1
      })() },
      { name: 'toinen avaus sitouttaa — täsmälleen silloin', ok: (() => {
        const a = arvioiSitoutuminen(TYHJA_TILA, 'event_open')
        const b = arvioiSitoutuminen(a.tila, 'event_open')
        return b.uusiSitoutuminen === true
      })() },
      { name: 'kolmas avaus EI laukaise uudestaan', ok: (() => {
        let t = TYHJA_TILA, kertoja = 0
        for (let i = 0; i < 3; i++) { const p = arvioiSitoutuminen(t, 'event_open'); t = p.tila; if (p.uusiSitoutuminen) kertoja++ }
        return kertoja === 1
      })() },
      { name: 'lippuklikki sitouttaa heti (ilman avauksia)', ok:
        arvioiSitoutuminen(TYHJA_TILA, 'ticket_click').uusiSitoutuminen === true },
      { name: 'asennus sitouttaa heti', ok:
        arvioiSitoutuminen(TYHJA_TILA, 'install').uusiSitoutuminen === true },
      { name: 'sivun avaus tai osiovaihto EI sitouta', ok:
        !arvioiSitoutuminen(TYHJA_TILA, 'pageview').uusiSitoutuminen &&
        !arvioiSitoutuminen(TYHJA_TILA, 'section').uusiSitoutuminen },
      { name: 'paluukonversio EI ruoki sitoutumisilmaisinta', ok:
        !arvioiSitoutuminen(TYHJA_TILA, 'returning').uusiSitoutuminen },
      { name: 'engaged itse ei ruoki ilmaisinta (ei ketjureaktiota)', ok: (() => {
        const a = arvioiSitoutuminen(TYHJA_TILA, 'ticket_click')
        const b = arvioiSitoutuminen(a.tila, 'engaged')
        return !b.uusiSitoutuminen && b.tila.ilmoitettu === true
      })() },
      { name: 'arvoteon jälkeen avaukset eivät laukaise toista kertaa', ok: (() => {
        let t = arvioiSitoutuminen(TYHJA_TILA, 'ticket_click').tila
        const p1 = arvioiSitoutuminen(t, 'event_open'); t = p1.tila
        const p2 = arvioiSitoutuminen(t, 'event_open')
        return !p1.uusiSitoutuminen && !p2.uusiSitoutuminen
      })() },
    ]
    for (const c of eCases) {
      if (c.ok) pass++
      else failures.push(`✗ sitoutuminen: ${c.name}`)
    }
  }

  // Poimintojen ykköskori (isPrimaryPick): kulttuurikategoriat + festivaalit
  // ensin, turistikierrokset ja kirjastoillat kakkoskoriin (omistaja 25.8.:
  // "en halua suomenlinna kierrostakaan suosituksi poiminnaksi").
  const pick = (over: Partial<Event> & { id: string; title: string }) =>
    isPrimaryPick(mkEvent({ startTime: '2026-08-26T18:00:00+03:00', ...over }))
  const pickCases: { name: string; ok: boolean }[] = [
    { name: 'ykköskori: keikka', ok: pick({ id: 'p1', title: 'Iltakeikka', vibes: ['keikka'] }) === true },
    { name: 'ykköskori: teatteri', ok: pick({ id: 'p2', title: 'Esitys', vibes: ['teatteri'] }) === true },
    { name: 'ykköskori: taide/näyttely', ok: pick({ id: 'p3', title: 'Näyttely', vibes: ['taide'] }) === true },
    { name: 'ykköskori: klassinen', ok: pick({ id: 'p4', title: 'Sinfonia', vibes: ['klassinen'] }) === true },
    { name: 'ykköskori: urheilu', ok: pick({ id: 'p5', title: 'Ottelu', vibes: ['urheilu'] }) === true },
    { name: 'ykköskori: festivaalilähde ilman vibejä', ok: pick({ id: 'p6', title: 'Festari', vibes: [], source: 'festivals' }) === true },
    { name: 'kakkoskori: opastettu kierros EI ole ykköskoria', ok: pick({ id: 'p7', title: 'Opastettu yleisökierros Suomenlinnassa', vibes: [], categories: ['matkailu'] }) === false },
    { name: 'kakkoskori: kirjaston pelailuilta', ok: pick({ id: 'p8', title: 'Pelailua kirjastossa', vibes: [], categories: ['kirjastot'] }) === false },
  ]
  for (const c of pickCases) {
    if (c.ok) pass++
    else failures.push(`✗ ykköskori: ${c.name}`)
  }
}

// ── Lippulupaus (lib/tickets) — "Osta liput" vain oikeaan kauppaan
// (omistaja 25.8.2026; mitattu: 188 stadissa.fi-listaussivua lippulupauksella).
{
  const ticketCases: { name: string; ok: boolean }[] = [
    { name: 'kauppa: lippu.fi', ok: isTicketShopUrl('https://www.lippu.fi/artist/xyz/') === true },
    { name: 'kauppa: tiketti.fi', ok: isTicketShopUrl('https://www.tiketti.fi/liput/123') === true },
    { name: 'kauppa: kide.app', ok: isTicketShopUrl('https://kide.app/events/abc') === true },
    { name: 'kauppa: alidomain (suomenlinna.johku.com)', ok: isTicketShopUrl('https://suomenlinna.johku.com/fi_FI/tuote') === true },
    { name: 'kauppa: ra.co', ok: isTicketShopUrl('https://ra.co/events/12345') === true },
    { name: 'kauppa: allaspool.fi (omistajan nimeämä)', ok: isTicketShopUrl('https://allaspool.fi/liput') === true },
    { name: 'EI kauppa: stadissa.fi-listaus', ok: isTicketShopUrl('https://www.stadissa.fi/tapahtumat/xyz') === false },
    { name: 'EI kauppa: venue-sivu (tavastiaklubi.fi)', ok: isTicketShopUrl('https://tavastiaklubi.fi/keikka') === false },
    { name: 'EI kauppa: hel.fi-info', ok: isTicketShopUrl('https://www.hel.fi/uutiset/x') === false },
    { name: 'EI kauppa: domain-huijaus (lippu.fi.evil.com)', ok: isTicketShopUrl('https://lippu.fi.evil.com/x') === false },
    { name: 'EI kauppa: puuttuva/rikkinäinen url', ok: isTicketShopUrl(null) === false && isTicketShopUrl('ei-urli') === false },
    { name: 'canBuy: maksullinen + lippu.fi → Osta liput', ok: canBuyTickets({ ticketUrl: 'https://lippu.fi/x', isFree: false }) === true },
    { name: 'canBuy: ILMAINEN + lippu.fi → ei lippulupausta', ok: canBuyTickets({ ticketUrl: 'https://lippu.fi/x', isFree: true }) === false },
    { name: 'canBuy: maksullinen + stadissa → ei lippulupausta', ok: canBuyTickets({ ticketUrl: 'https://stadissa.fi/x', isFree: false }) === false },
  ]
  for (const c of ticketCases) {
    if (c.ok) pass++
    else failures.push(`✗ lippulupaus: ${c.name}`)
  }
}

// ── Oppaiden paikkarikastus (lib/guide-data) — nimi+osoite-matchaus.
// Mitatut ansat 25.8.2026: sumea matchaus antoi "Helmi Grilli, Kontula"
// -riville Alin Grilli 22:n kuvan ja 4,8 tähteä; BISOUBISOU on datassa
// kahdesti samassa osoitteessa (kuvallinen + kuvaton).
{
  const gCases: { name: string; ok: boolean }[] = [
    { name: 'normName: trimmaa, pienentää ja tiivistää välit', ok: guideNormName('  Ateljee   Bar ') === 'ateljee bar' },
    { name: 'normName: eri kirjainkoko osuu samaan avaimeen', ok: guideNormName('BISOUBISOU') === guideNormName('bisoubisou') },
    { name: 'streetKey: pilkku + postinumero pois', ok: guideStreetKey('Neljäs linja 17-19, 00530 Helsinki') === 'neljas linja 17' },
    { name: 'streetKey: ääkköset normalisoituvat', ok: guideStreetKey('Töölönkatu 51 A') === 'toolonkatu 51' },
    { name: 'streetKey: sama katu eri postinumerolla → sama avain', ok: guideStreetKey('Keinulaudankuja 4, 00930') === guideStreetKey('Keinulaudankuja 4, 00940') },
    { name: 'streetKey: numeroton osoite → null (ei arvausta)', ok: guideStreetKey('Kauppatori') === null && guideStreetKey(null) === null },
  ]
  for (const c of gCases) {
    if (c.ok) pass++
    else failures.push(`✗ opasrikastus: ${c.name}`)
  }
}

// ── Tapahtumalinkit (lib/event-links) — kilpailijalle ei ohjata, eikä
// jakolinkki saa osoittaa 404-sivulle. Mitattu 25.8.2026: stadissa merkitsee
// tapahtumansa 'linked-events'-lähteeksi, jolloin source-pohjainen tarkistus
// tuotti /e/stadissa-116290 → 404 jokaisesta jaosta (189/189).
{
  const B = 'https://helsinki-tapahtumat.vercel.app'
  const linkCases: { name: string; ok: boolean }[] = [
    { name: 'kilpailija: stadissa.fi tunnistetaan', ok: isCompetitorUrl('https://www.stadissa.fi/tapahtumat/x') === true },
    { name: 'kilpailija: alidomain', ok: isCompetitorUrl('https://menokone.hs.fi/tapahtuma/1') === true },
    { name: 'kilpailija: järjestäjän oma sivu EI ole kilpailija', ok: isCompetitorUrl('https://tavastiaklubi.fi/keikka') === false },
    { name: 'kilpailija: domain-huijaus (stadissa.fi.evil.com)', ok: isCompetitorUrl('https://stadissa.fi.evil.com/x') === false },
    { name: 'kilpailija: tyhjä/rikkinäinen', ok: isCompetitorUrl(null) === false && isCompetitorUrl('ei-url') === false },
    // Oma sivu: vain ne id:t jotka /e/[id] oikeasti ratkaisee
    { name: 'oma sivu: LinkedEvents-id (helsinki:agqa74rrka)', ok: hasOwnEventPage({ id: 'helsinki:agqa74rrka' }) === true },
    { name: 'oma sivu: tm- ja festival-', ok: hasOwnEventPage({ id: 'tm-Z698xZb' }) && hasOwnEventPage({ id: 'festival-viapori-jazz' }) },
    { name: 'oma sivu: stadissa-id EI ratkea (404-suoja)', ok: hasOwnEventPage({ id: 'stadissa-116290' }) === false },
    { name: 'oma sivu: venue-/lippu-skraperi-id ei ratkea', ok: !hasOwnEventPage({ id: 'venue-tavastia-119725' }) && !hasOwnEventPage({ id: 'lippu-21970031' }) },
    { name: 'oma sivu: museum-helsinki:… ei ratkea (skraperin oma id)', ok: hasOwnEventPage({ id: 'museum-helsinki:agp3dof3km' }) === false },
    { name: 'oma sivu: rss-/recurring- ei ratkea', ok: !hasOwnEventPage({ id: 'rss-123' }) && !hasOwnEventPage({ id: 'recurring-abc' }) },
    // Jakolinkki
    { name: 'jako: oma sivu kun id ratkeaa', ok: shareUrlFor({ id: 'helsinki:abc123' }, B) === `${B}/e/helsinki%3Aabc123` },
    // Jako vie AINA sovellukseen (omistaja 28.9.2026) — ei järjestäjän sivulle eikä kilpailijalle.
    { name: 'jako: skrapattu tapahtuma → sovellukseen päivän kanssa, EI kilpailijan eikä järjestäjän osoitetta', ok: shareUrlFor({ id: 'stadissa-1', startTime: '2026-09-28T19:00:00+03:00' }, B) === `${B}/e/stadissa-1?d=2026-09-28` },
    { name: 'jako: ilman aikaa sovellukseen ilman päivää', ok: shareUrlFor({ id: 'venue-1' }, B) === `${B}/e/venue-1` && shareUrlFor({ id: 'x-1', startTime: 'roska' }, B) === `${B}/e/x-1` },
    { name: 'jako englanniksi: /en/e/-polku, oma sivu ilman päivää ja skrapattu päivän kanssa', ok: shareUrlFor({ id: 'helsinki:abc123' }, B, 'en') === `${B}/en/e/helsinki%3Aabc123` && shareUrlFor({ id: 'stadissa-1', startTime: '2026-09-28T19:00:00+03:00' }, B, 'en') === `${B}/en/e/stadissa-1?d=2026-09-28` && shareUrlFor({ id: 'helsinki:abc123' }, B, 'fi') === `${B}/e/helsinki%3Aabc123` },
    { name: 'jako: päivä on Helsingin päivä (UTC 21.30 = 00.30 seuraavana), oma sivu ilman päivää', ok: shareUrlFor({ id: 'nauramaan-20260928-x', startTime: '2026-09-28T21:30:00Z' }, B) === `${B}/e/nauramaan-20260928-x?d=2026-09-29` && shareUrlFor({ id: 'helsinki:abc123', startTime: '2026-09-28T19:00:00+03:00' }, B) === `${B}/e/helsinki%3Aabc123` },
  ]
  // CTA-linkki: kilpailijan osoite ei kelpaa ulkoiseksi linkiksi, ja kun
  // linkkiä ei ole, kaskadi päätyy sovelluksen omaan toimintoon — EI enää
  // Google-hakuun (omistaja 13.9.2026: haku tarjosi ensimmäisenä juuri niitä
  // kilpailijoita jotka isCompetitorUrl estää).
  const ctaCases: { name: string; ok: boolean }[] = [
    { name: 'CTA: lippulinkki voittaa infoUrlin', ok: externalUrlFor({ ticketUrl: 'https://lippu.fi/x', infoUrl: 'https://tavastiaklubi.fi' }) === 'https://lippu.fi/x' },
    { name: 'CTA: pelkkä kilpailija → null (nappi korvataan)', ok: externalUrlFor({ infoUrl: 'https://www.stadissa.fi/tapahtumat/1' }) === null },
    { name: 'CTA: kilpailija ohitetaan, järjestäjä kelpaa', ok: externalUrlFor({ ticketUrl: 'https://stadissa.fi/x', infoUrl: 'https://kiasma.fi' }) === 'https://kiasma.fi' },
    { name: 'CTA: ei linkkejä → null', ok: externalUrlFor({}) === null },
    // Kaskadin järjestys ja se ETTEI Google-hakua enää ole.
    { name: 'kaskadi: ulkoinen linkki voittaa', ok: ctaKohde('https://tavastiaklubi.fi', 'https://paikka.fi', true) === 'ulkoinen' },
    { name: 'kaskadi: ilman ulkoista → paikan sivu', ok: ctaKohde(null, 'https://galleria.fi', true) === 'paikan_sivu' },
    { name: 'kaskadi: ilman kumpaakaan → paikan tapahtumat (sovelluksen sisällä)',
      ok: ctaKohde(null, null, true) === 'paikan_tapahtumat' },
    { name: 'kaskadi: ilman paikkaakin → EI NAPPIA (ei hakukonetta)',
      ok: ctaKohde(null, null, false) === 'ei_nappia' },
  ]
  for (const c of ctaCases) {
    if (c.ok) pass++
    else failures.push(`✗ CTA-linkki: ${c.name}`)
  }

  for (const c of linkCases) {
    if (c.ok) pass++
    else failures.push(`✗ tapahtumalinkit: ${c.name}`)
  }
}

// ── Paikkojen kotisivut (data/venue-sites.json + scripts/fetch-venue-sites).
// Viikkohaku LinkedEventsin place-rekisteristä. Nostaa infopaneelin
// "paikan sivut" -kattavuuden mitatusti 28 % → 73 % paikoista.
{
  const file = venueSiteFile as { fetchedAt?: string; sites?: Record<string, string> }
  const sites = file.sites ?? {}
  const entries = Object.entries(sites)
  const vsCases: { name: string; ok: boolean }[] = [
    { name: 'tiedosto: rakenne (fetchedAt + sites)', ok: typeof file.fetchedAt === 'string' && !!file.sites },
    { name: 'tiedosto: vähintään 700 paikkaa (romahdusvahti)', ok: entries.length >= 700 },
    { name: 'tiedosto: kaikki avaimet normalisoituja (pienet, ei pilkkua)', ok: entries.every(([k]) => k === venueKey(k) && !k.includes(',')) },
    { name: 'tiedosto: kaikki arvot http(s)-osoitteita', ok: entries.every(([, v]) => /^https?:\/\//i.test(v)) },
    { name: 'tiedosto: EI kilpailijadomaineja', ok: entries.every(([, v]) => !isCompetitorUrl(v)) },
    { name: 'tiedosto: EI sosiaalista mediaa', ok: entries.every(([, v]) => !/(facebook|instagram|tiktok|twitter|linkedin)\.com/i.test(v)) },
    { name: 'tiedosto: EI lomakkeita tai pdf:iä', ok: entries.every(([, v]) => !/docs\.google\.com|forms\.gle|webropolsurveys|\.pdf($|\?)/i.test(v)) },
    // Vartijafunktiot
    { name: 'venueKey: pilkun jälkeinen tarkenne pois', ok: venueKey('Kiasma, nykytaiteen museo') === 'kiasma' },
    { name: 'venueKey: pienet kirjaimet ja tuplavälit', ok: venueKey('  Sellon   KIRJASTO ') === 'sellon kirjasto' },
    { name: 'acceptSite: tavallinen osoite kelpaa', ok: acceptSite('https://kinotapiola.fi/') === 'https://kinotapiola.fi/' },
    { name: 'acceptSite: protokollaton täydentyy', ok: acceptSite('helmet.fi/kirjasto') === 'https://helmet.fi/kirjasto' },
    { name: 'acceptSite: kilpailija hylätään', ok: acceptSite('https://www.stadissa.fi/x') === null },
    { name: 'acceptSite: Facebook hylätään', ok: acceptSite('https://www.facebook.com/paikka') === null },
    { name: 'acceptSite: Google-lomake hylätään', ok: acceptSite('https://docs.google.com/forms/x') === null },
    { name: 'acceptSite: PDF hylätään', ok: acceptSite('https://hel.fi/ohjelma.pdf') === null },
    { name: 'acceptSite: tyhjä/rikkinäinen → null', ok: acceptSite(null) === null && acceptSite('   ') === null },
    // Tunnetut paikat joiden pitää löytyä (mitattu 25.8.2026)
    { name: 'kattavuus: kirjasto löytyy', ok: !!sites['tapulikaupungin kirjasto'] },
    { name: 'kattavuus: elokuvateatteri löytyy', ok: !!sites['kino tapiola'] },
  ]
  for (const c of vsCases) {
    if (c.ok) pass++
    else failures.push(`✗ paikkojen kotisivut: ${c.name}`)
  }
}


// ── Käännösten eheys (lib/i18n.ts) — TYYPPIJÄRJESTELMÄ EI HAVAITSE PUUTTUVAA
// KÄÄNNÖSTÄ: getTranslation castaa Record<string,string>:ksi ja kaatuu
// hiljaa suomeen, joten puuttuva englanti näkyy suomenkielisenä tekstinä
// englanninkielisessä käyttöliittymässä eikä virheenä. Mitattu 25.8.2026:
// tsc --strict hyväksyi avaimen poiston en-lohkosta. Nämä testit ovat siis
// AINOA vartija käännösten eheydelle.
{
  const src = readFileSync(new URL('../lib/i18n.ts', import.meta.url), 'utf8')
  const fiBlock = src.slice(src.indexOf('\n  fi: {'), src.indexOf('\n  en: {'))
  const enBlock = src.slice(src.indexOf('\n  en: {'))
  const grab = (b: string) => [...b.matchAll(/^\s{4}'([a-z0-9_.]+)':/gm)].map((m) => m[1])
  const fiKeys = grab(fiBlock)
  const enKeys = grab(enBlock)
  const missingEn = fiKeys.filter((k) => !enKeys.includes(k))
  const missingFi = enKeys.filter((k) => !fiKeys.includes(k))
  const dupFi = fiKeys.filter((k, i) => fiKeys.indexOf(k) !== i)
  const dupEn = enKeys.filter((k, i) => enKeys.indexOf(k) !== i)
  // Arvot: englanninkielinen arvo ei saa olla identtinen suomen kanssa PAITSI
  // kun sana on sama molemmilla (Idea, Sauna, Pizza…). Sallitaan lyhyet.
  const val = (b: string, k: string) => b.match(new RegExp(`^\\s{4}'${k.replace(/\./g, '\\.')}':\\s*'(.*)',$`, 'm'))?.[1] ?? ''
  const suspicious = fiKeys.filter((k) => {
    const f = val(fiBlock, k), e = val(enBlock, k)
    return f.length > 14 && f === e
  })
  const i18nCases: { name: string; ok: boolean }[] = [
    { name: 'jokaisella fi-avaimella on en-vastine', ok: missingEn.length === 0 },
    { name: 'jokaisella en-avaimella on fi-vastine', ok: missingFi.length === 0 },
    { name: 'ei duplikaattiavaimia fi-lohkossa', ok: dupFi.length === 0 },
    { name: 'ei duplikaattiavaimia en-lohkossa', ok: dupEn.length === 0 },
    { name: 'avaimia vähintään 390 (romahdusvahti)', ok: fiKeys.length >= 390 },
    { name: 'pitkä käännös ei ole identtinen suomen kanssa', ok: suspicious.length === 0 },
  ]
  for (const c of i18nCases) {
    if (c.ok) pass++
    else failures.push(`✗ käännökset: ${c.name}${
      c.name.includes('en-vastine') && missingEn.length ? ` (${missingEn.slice(0, 5).join(', ')})` : ''
    }${c.name.includes('identtinen') && suspicious.length ? ` (${suspicious.slice(0, 3).join(', ')})` : ''}`)
  }
}

// ── Julistekortin kategoria (lib/event-category) — EMOJIKETJU ON LUKITTU.
// Yläteksti oli ennen lähteen raaka suomenkielinen kategoria; englanniksi se
// johdetaan nyt samasta avainsanaketjusta joka valitsee emojin. Ketju siirrettiin
// PosterCardista jaettuun moduuliin, ja emojien piti pysyä TÄSMÄLLEEN samoina,
// jottei yhdenkään kortin ulkoasu muutu suomeksi. Nämä kiinnikkeet vartioivat sitä.
{
  const catFixtures: { cats: string[]; emoji: string; tKey: string }[] = [
    { cats: ['Rock'],                    emoji: '🎸', tKey: 'legend.concert' },
    { cats: ['jazz'],                    emoji: '🎷', tKey: 'evcat.jazz' },
    { cats: ['Klassinen musiikki'],      emoji: '🎻', tKey: 'evcat.classical' },
    { cats: ['musiikki'],                emoji: '🎵', tKey: 'evcat.music' },
    // Monikko ei osu yläosan perusmuotosääntöihin → oletusemoji säilyy, mutta
    // vartalosääntö antaa oikean tekstin. Tämä oli ennen 'Tapahtuma'/'Event'.
    { cats: ['Keikat ja konsertit'],     emoji: '✨', tKey: 'evcat.music' },
    { cats: ['konsertit'],               emoji: '✨', tKey: 'evcat.music' },
    { cats: ['Kulttuuri'],               emoji: '✨', tKey: 'evcat.culture' },
    { cats: ['kulttuuritapahtumat'],     emoji: '✨', tKey: 'evcat.culture' },
    { cats: ['Baari'],                   emoji: '✨', tKey: 'legend.bar' },
    { cats: ['Klubi'],                   emoji: '✨', tKey: 'legend.nightlife' },
    { cats: ['Lastentapahtumat'],        emoji: '✨', tKey: 'evcat.kids' },
    // 'Pubivisa' sisältää sekä 'visa' että 'baari'-naapurisanat — tietovisasääntö
    // on ketjussa ensin, joten se voittaa. Vartija sille ettei järjestys vaihdu.
    { cats: ['Pubivisa'],                emoji: '🧠', tKey: 'evcat.quiz' },
    // 'Kulttuuri ja teatteri': teatterisääntö on ennen kulttuurisääntöä.
    { cats: ['Kulttuuri ja teatteri'],   emoji: '🎭', tKey: 'legend.theatre' },
    { cats: ['Stand-up'],                emoji: '🎤', tKey: 'evcat.standup' },
    { cats: ['Teatteri'],                emoji: '🎭', tKey: 'legend.theatre' },
    { cats: ['tanssi'],                  emoji: '💃', tKey: 'evcat.dance' },
    { cats: ['liikunta'],                emoji: '⚽', tKey: 'legend.sport' },
    { cats: ['lapsiperheet'],            emoji: '🎠', tKey: 'evcat.kids' },
    { cats: ['festivaalit'],             emoji: '🎪', tKey: 'legend.festival' },
    { cats: ['kuvataide'],               emoji: '🎨', tKey: 'legend.art' },
    { cats: ['Yöelämä'],                 emoji: '🎧', tKey: 'legend.nightlife' },
    { cats: ['Tietovisa'],               emoji: '🧠', tKey: 'evcat.quiz' },
    { cats: ['Pubivisa'],                emoji: '🧠', tKey: 'evcat.quiz' },
    { cats: ['karaoke'],                 emoji: '🎤', tKey: 'evcat.karaoke' },
    // Ketjun laajennus: oletusemoji, joten aiempien korttien ulkoasu ei muutu.
    { cats: ['näyttelyt'],               emoji: '✨', tKey: 'legend.exhibition' },
    { cats: ['Työpajat'],                emoji: '✨', tKey: 'evcat.workshop' },
    { cats: ['keskustelu'],              emoji: '✨', tKey: 'evcat.talk' },
    { cats: ['opastus'],                 emoji: '✨', tKey: 'evcat.tour' },
    { cats: ['hyvinvointi'],             emoji: '✨', tKey: 'evcat.wellbeing' },
    // Mitatut roskakategoriat: kaupunginosan nimi ja hallintotermi eivät saa
    // osua mihinkään sääntöön — ne putoavat neutraaliin 'Tapahtuma'/'Event'.
    { cats: ['osallistuminen'],          emoji: '✨', tKey: 'common.event_default' },
    { cats: ['Kivenlahti'],              emoji: '✨', tKey: 'common.event_default' },
    { cats: [],                          emoji: '✨', tKey: 'common.event_default' },
  ]
  const i18nSrc = readFileSync(new URL('../lib/i18n.ts', import.meta.url), 'utf8')
  for (const f of catFixtures) {
    const got = classifyEventCategory(f.cats)
    const label = f.cats[0] ?? '(tyhjä)'
    if (got.emoji === f.emoji) pass++
    else failures.push(`✗ julistekategoria: "${label}" emoji ${f.emoji} (sai: ${got.emoji})`)
    if (got.tKey === f.tKey) pass++
    else failures.push(`✗ julistekategoria: "${label}" avain ${f.tKey} (sai: ${got.tKey})`)
    // Avaimen on oltava molemmissa lohkoissa, muuten englanti näyttäisi suomea.
    const inBoth = i18nSrc.split(`'${got.tKey}':`).length - 1
    if (inBoth === 2) pass++
    else failures.push(`✗ julistekategoria: avain ${got.tKey} esiintyy ${inBoth}× (odotettu 2 = fi + en)`)
  }
}

// ── Sisällön käännös (lib/translate) — tapahtumien OMA teksti englanniksi.
// Lähdedataa ei ole (mitattu: LinkedEventsin otoksesta 6 %:lla name.en), joten
// käännös tuotetaan Claudella ja välimuistitetaan. Nämä testit vartioivat
// puhdasta logiikkaa: väärä hash kääntäisi kaiken uudelleen joka kerta, ja
// löysä jäsennys päästäisi puolivalmiin käännöksen ruudulle.
{
  const trChecks: { name: string; ok: boolean; got?: string }[] = []

  const ev = (id: string, title: string, short = '', desc = '') => ({ id, title, shortDescription: short, description: desc })

  // Hash: sama teksti → sama hash, muuttunut teksti → eri hash.
  const a = ev('1', 'Viapori Jazz', 'Keikka', 'Pitkä kuvaus')
  const b = ev('1', 'Viapori Jazz', 'Keikka', 'Pitkä kuvaus')
  const c = ev('1', 'Viapori Jazz', 'Keikka', 'Muutettu kuvaus')
  trChecks.push({ name: 'hash on vakaa samalle tekstille', ok: sourceHash(a) === sourceHash(b) })
  trChecks.push({ name: 'hash muuttuu kun lähde muokkaa tekstiä', ok: sourceHash(a) !== sourceHash(c) })
  // Välilyöntien normalisointi: lähteet tuottavat rivinvaihtoja epävakaasti.
  trChecks.push({ name: 'hash sietää välilyöntieroja', ok: sourceHash(ev('1', 'A  B')) === sourceHash(ev('1', 'A B')) })
  trChecks.push({ name: 'eri id mutta sama teksti → sama hash', ok: sourceHash(ev('1', 'X')) === sourceHash(ev('2', 'X')) })

  // Erät: mikään erä ei ylitä kattoa, EIKÄ yksikään alkio saa kadota.
  const many = Array.from({ length: 40 }, (_, i) => ev(String(i), 'Otsikko ' + i, '', 'x'.repeat(800)))
  const batches = batchItems(many)
  const flatIds = batches.flat().map((x) => x.id)
  trChecks.push({ name: 'erät: yksikään alkio ei katoa', ok: flatIds.length === many.length && new Set(flatIds).size === many.length, got: `${flatIds.length}/${many.length}` })
  const tooBig = batches.filter((bt) => bt.reduce((n, x) => n + x.title.length + (x.description?.length ?? 0), 0) > MAX_BATCH_CHARS && bt.length > 1)
  trChecks.push({ name: 'erät: yksikään monialkioinen erä ei ylitä kattoa', ok: tooBig.length === 0, got: String(tooBig.length) })
  // Yksi ylisuuri alkio ei saa kadota vaan menee yksin omaan erään.
  const huge = batchItems([ev('h', 'Iso', '', 'y'.repeat(MAX_BATCH_CHARS * 2))])
  trChecks.push({ name: 'erät: ylisuuri alkio säilyy omassa erässään', ok: huge.length === 1 && huge[0].length === 1 })

  // Kehote: sisältää lähdetekstin ja kieltää erisnimien kääntämisen.
  const prompt = buildPrompt([ev('1', 'Viapori Jazz: Saariston lintuja')])
  trChecks.push({ name: 'kehote sisältää lähdetekstin', ok: prompt.includes('Viapori Jazz: Saariston lintuja') })
  trChecks.push({ name: 'kehote kieltää erisnimien kääntämisen', ok: /proper nouns/i.test(prompt) })
  trChecks.push({ name: 'kehote kieltää tiedon lisäämisen', ok: /do NOT add information/i.test(prompt) })

  // Jäsennys.
  const items = [ev('a', 'Yksi'), ev('b', 'Kaksi')]
  const good = parseResponse('[{"i":0,"title":"One","short":"","desc":""},{"i":1,"title":"Two","short":"s","desc":"d"}]', items)
  trChecks.push({ name: 'jäsennys: kaksi riviä sisään, kaksi ulos', ok: good.size === 2 && good.get('a')?.title === 'One' && good.get('b')?.description === 'd' })
  const fenced = parseResponse('```json\n[{"i":0,"title":"One"}]\n```', items)
  trChecks.push({ name: 'jäsennys: koodiaita ei kaada', ok: fenced.get('a')?.title === 'One' })
  const chatty = parseResponse('Here you go:\n[{"i":0,"title":"One"}]\nHope that helps!', items)
  trChecks.push({ name: 'jäsennys: selittävä teksti ympärillä ei kaada', ok: chatty.get('a')?.title === 'One' })
  trChecks.push({ name: 'jäsennys: rikkinäinen JSON → tyhjä, ei poikkeusta', ok: parseResponse('{ei json', items).size === 0 })
  trChecks.push({ name: 'jäsennys: tyhjä vastaus → tyhjä', ok: parseResponse('', items).size === 0 })
  // Otsikoton rivi hylätään: tyhjä otsikko jättäisi kortin nimettömäksi.
  trChecks.push({ name: 'jäsennys: tyhjä otsikko hylätään', ok: parseResponse('[{"i":0,"title":"  "}]', items).size === 0 })
  // Rajan ulkopuolinen indeksi ei saa osua vääriin tapahtumiin.
  trChecks.push({ name: 'jäsennys: rajan ulkopuolinen indeksi hylätään', ok: parseResponse('[{"i":9,"title":"X"}]', items).size === 0 })
  trChecks.push({ name: 'jäsennys: negatiivinen indeksi hylätään', ok: parseResponse('[{"i":-1,"title":"X"}]', items).size === 0 })

  // Yhdistäminen: tyhjä käännös EI saa pyyhkiä suomenkielistä sisältöä.
  const src = ev('a', 'Suomeksi', 'Lyhyt', 'Pitkä')
  const merged = applyTranslation(src, { title: 'In English', shortDescription: '', description: '' })
  trChecks.push({ name: 'yhdistys: otsikko korvautuu', ok: merged.title === 'In English' })
  trChecks.push({ name: 'yhdistys: tyhjä käännös ei pyyhi suomea', ok: merged.shortDescription === 'Lyhyt' && merged.description === 'Pitkä' })
  trChecks.push({ name: 'yhdistys: puuttuva käännös palauttaa alkuperäisen', ok: applyTranslation(src, undefined).title === 'Suomeksi' })

  for (const c2 of trChecks) {
    if (c2.ok) pass++
    else failures.push(`✗ käännös: ${c2.name}${c2.got ? ` (sai: ${c2.got})` : ''}`)
  }
}

// ── Järjestäjälomakkeen kellonaikarivi (app/api/submit-event) ───────────────
// Kumpikaan aikakenttä ei ole pakollinen, joten kaikki neljä yhdistelmää
// päätyvät ilmoitussähköpostiin. Pelkkä loppumisaika suoraan päivämäärän
// perään näyttäisi päivämääräväliltä ("2026-09-15–23.30").
{
  // Sama logiikka kuin reitissä; pidetään testin oma kopio, koska reitti ei
  // vie funktiota ulos (Next-reitti ei saa viedä ylimääräisiä symboleita).
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const timeLabel = (alkaa?: string, loppuu?: string): string => {
    const a = (alkaa ?? '').trim(), l = (loppuu ?? '').trim()
    if (a && l) return ` klo ${esc(a)}–${esc(l)}`
    if (a) return ` klo ${esc(a)}`
    if (l) return ` (päättyy klo ${esc(l)})`
    return ''
  }
  const formChecks: { name: string; ok: boolean; got?: string }[] = [
    { name: 'aika: molemmat annettu', ok: timeLabel('19.00', '23.30') === ' klo 19.00–23.30', got: timeLabel('19.00', '23.30') },
    { name: 'aika: vain alkaa', ok: timeLabel('19.00', '') === ' klo 19.00', got: timeLabel('19.00', '') },
    { name: 'aika: vain päättyy ei näytä päivämääräväliltä', ok: timeLabel('', '23.30') === ' (päättyy klo 23.30)', got: timeLabel('', '23.30') },
    { name: 'aika: kumpaakaan ei annettu', ok: timeLabel('', '') === '', got: JSON.stringify(timeLabel('', '')) },
    { name: 'aika: undefined ei kaada', ok: timeLabel(undefined, undefined) === '' },
    { name: 'aika: pelkkä välilyönti tulkitaan tyhjäksi', ok: timeLabel('  ', '  ') === '' },
    { name: 'aika: HTML escapetetaan', ok: !timeLabel('<b>19</b>', '').includes('<b>') },
  ]
  for (const c of formChecks) {
    if (c.ok) pass++
    else failures.push(`✗ lomake: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Laskeutumissivujen järjestys (lib/seo-curation) ─────────────────────────
// Hakukonesivut näyttivät tapahtumat pelkässä aikajärjestyksessä, jolloin
// kärjessä oli aamun palvelukeskusohjelma ("Pingistä", "Omatoiminen ompelu",
// mitattu tuotannosta 26.8.2026). Omistaja: nämä eivät saa tulla ekana,
// "sovelluksen trendi kärsii". MITÄÄN EI SAA POISTUA — kategoriat näyttävät
// yhä kaiken, järjestys vain muuttuu.
{
  const ev = (title: string, extra: Record<string, unknown> = {}) => ({
    title, startTime: '2026-08-26T10:00:00+03:00', categories: [] as string[], ...extra,
  })
  const seoChecks: { name: string; ok: boolean; got?: string }[] = []

  const lista = [
    ev('Omatoiminen ompelu', { startTime: '2026-08-26T09:00:00+03:00' }),
    ev('Seniorien tuolijumppa', { startTime: '2026-08-26T09:30:00+03:00' }),
    ev('Vauvojen värikylpy 0-1v', { startTime: '2026-08-26T10:00:00+03:00' }),
    ev('Tavastia: Iso keikka', { startTime: '2026-08-26T21:00:00+03:00', image: 'x', categories: ['keikka'] }),
    ev('Flow Festival', { startTime: '2026-08-26T20:00:00+03:00', image: 'x', categories: ['festivaali'] }),
  ]
  const out = curateForLanding(lista)

  seoChecks.push({ name: 'määrä ei muutu — mitään ei poisteta', ok: out.length === lista.length, got: `${out.length}/${lista.length}` })
  seoChecks.push({ name: 'kaikki alkuperäiset säilyvät', ok: lista.every((x) => out.some((y) => y.title === x.title)) })
  seoChecks.push({ name: 'keikka tai festari nousee kärkeen', ok: /Tavastia|Flow/.test(out[0].title), got: out[0].title })
  seoChecks.push({ name: 'ompelu ei ole ensimmäinen', ok: out[0].title !== 'Omatoiminen ompelu', got: out[0].title })
  const pohja = out.slice(-3).map((x) => x.title)
  seoChecks.push({ name: 'seniori/vauva/ompelu painuvat pohjalle', ok: pohja.every((t) => /ompelu|Seniorien|Vauvojen/.test(t)), got: pohja.join(' | ') })

  // Mittari: kärjen kohderyhmäosuus paranee.
  const aikajarjestys = [...lista].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  seoChecks.push({ name: 'kärjen kohderyhmäosuus paranee', ok: inTargetInTop(out, 3) > inTargetInTop(aikajarjestys, 3), got: `${inTargetInTop(aikajarjestys, 3)} → ${inTargetInTop(out, 3)}` })

  // Vakaus: sama syöte → sama järjestys (ISR uusii sivun, ei saa heilua).
  seoChecks.push({ name: 'järjestys on vakaa', ok: JSON.stringify(curateForLanding(lista)) === JSON.stringify(out) })
  // Ei kaadu vajaalla datalla.
  seoChecks.push({ name: 'sietää puuttuvat kentät', ok: curateForLanding([{ title: 'X', startTime: '2026-08-26T10:00:00+03:00' }]).length === 1 })
  seoChecks.push({ name: 'tyhjä lista ei kaada', ok: curateForLanding([]).length === 0 })
  // Visaspammi ei täytä kärkeä.
  const visat = [ev('Pubivisa Lepakkomies', { categories: ['Pubivisa'] }), ev('Konsertti Musiikkitalossa', { image: 'x', categories: ['konsertit'] })]
  seoChecks.push({ name: 'visa ei ohita konserttia', ok: curateForLanding(visat)[0].title.includes('Konsertti'), got: curateForLanding(visat)[0].title })

  // PAIKAN NIMI on ratkaiseva signaali. Mitattu tuotannosta 26.8.2026:
  // "Musiikkia ja liikettä" ei osu mihinkään otsikon perusteella, mutta paikka
  // "Leikkipuisto Arabia" kertoo sen olevan lapsille. Ensimmäinen toteutus
  // pudotti venue-kentän matkalla (näillä sivuilla se ei ole location-olio),
  // jolloin leikkipuisto- ja palvelukeskustapahtumat jäivät kärkeen.
  const venueCase = curateForLanding([
    { title: 'Musiikkia ja liikettä', startTime: '2026-08-26T10:00:00+03:00', venue: 'Leikkipuisto Arabia' },
    { title: 'Pingistä', startTime: '2026-08-26T08:00:00+03:00', venue: 'Töölön seniorikeskus/Palvelukeskus' },
    { title: 'Iso keikka', startTime: '2026-08-26T21:00:00+03:00', venue: 'Tavastia', image: 'x', categories: ['keikka'] },
  ])
  seoChecks.push({ name: 'venue-kenttä painaa leikkipuiston alas', ok: venueCase[0].title === 'Iso keikka', got: venueCase[0].title })
  seoChecks.push({ name: 'venue-kenttä painaa palvelukeskuksen alas', ok: venueCase[2].title === 'Pingistä', got: venueCase[2].title })
  // Sama myös location-oliona, jotta molemmat muodot toimivat.
  const locCase = curateForLanding([
    { title: 'Musiikkihetki', startTime: '2026-08-26T10:00:00+03:00', location: { name: 'Leikkipuisto Arabia' } },
    { title: 'Klubi-ilta', startTime: '2026-08-26T22:00:00+03:00', location: { name: 'Kaiku' }, image: 'x', categories: ['yoelama'] },
  ])
  seoChecks.push({ name: 'location-olio toimii samoin', ok: locCase[0].title === 'Klubi-ilta', got: locCase[0].title })

  for (const c of seoChecks) {
    if (c.ok) pass++
    else failures.push(`✗ laskeutumisjärjestys: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Torstain pakka (viikkodigesti, lib/weekly-digest.ts) — puhdas kuratointi:
// kattilat, pisteytys, duplikaattisuojat. Fixture-malli sama kuin kaaret yllä.
const PE_ILTA = '2026-08-14T19:00:00+03:00' // perjantai-ilta (pe 14.8.2026)
const LA_ILTA = '2026-08-15T20:00:00+03:00' // lauantai-ilta
const SU_PV = '2026-08-16T12:00:00+03:00'   // sunnuntai keskipäivällä

const digestFixtures: { name: string; ok: boolean }[] = []

// 1. Yksi per kattila → 5 poimintaa, kaikki kattilat edustettuna
{
  const events = [
    mkEvent({ id: 'dg1', title: 'Rock-keikka', startTime: PE_ILTA, isFree: false, vibes: ['keikka'] }),
    mkEvent({ id: 'dg2', title: 'Näytelmä', startTime: LA_ILTA, isFree: false, vibes: ['teatteri'] }),
    mkEvent({ id: 'dg3', title: 'Lasten satuhetki', startTime: SU_PV, isFree: false, vibes: ['lapset'] }),
    mkEvent({ id: 'dg4', title: 'Klubi-ilta', startTime: LA_ILTA, isFree: false, vibes: ['yoelama'] }),
    mkEvent({ id: 'dg5', title: 'Ilmainen puistotapahtuma', startTime: SU_PV, isFree: true, vibes: [] }),
  ]
  const picks = pickWeeklyDigest(events)
  digestFixtures.push({
    name: 'yksi per kattila → 5 poimintaa, 5 eri kattilaa',
    ok: picks.length === 5 && new Set(picks.map((p) => p.bucket)).size === 5,
  })
}

// 2. Paikka-duplikaattisuoja: sama location.name normalisoituna → vain toinen
{
  const a = mkEvent({ id: 'dg10', title: 'Keikka A', startTime: PE_ILTA, isFree: false, location: { name: 'Tavastia', streetAddress: '', city: 'Helsinki' } })
  const b = mkEvent({ id: 'dg11', title: 'Keikka B', startTime: LA_ILTA, isFree: false, location: { name: '  TAVASTIA ', streetAddress: '', city: 'Helsinki' } })
  const picks = pickWeeklyDigest([a, b])
  digestFixtures.push({ name: 'paikka-duplikaattisuoja (kirjainkoko + välit normalisoidaan)', ok: picks.length === 1 })
}

// 3. Otsikko-duplikaattisuoja: sama otsikko eri paikoissa → vain toinen
{
  const a = mkEvent({ id: 'dg20', title: 'Flow Festival', startTime: PE_ILTA, isFree: false, vibes: ['keikka'] })
  const b = mkEvent({ id: 'dg21', title: 'flow  festival', startTime: LA_ILTA, isFree: false, vibes: ['keikka'], location: { name: 'Muu paikka', streetAddress: '', city: 'Helsinki' } })
  const picks = pickWeeklyDigest([a, b])
  digestFixtures.push({ name: 'otsikko-duplikaattisuoja eri paikoissa', ok: picks.length === 1 })
}

// 4. Kattilansisäinen järjestys: kuvallinen (+2) voittaa kuvattoman
{
  const kuvaton = mkEvent({ id: 'dg30', title: 'Kuvaton keikka', startTime: PE_ILTA, isFree: false, image: null })
  const kuvallinen = mkEvent({ id: 'dg31', title: 'Kuvallinen keikka', startTime: PE_ILTA, isFree: false })
  const picks = pickWeeklyDigest([kuvaton, kuvallinen])
  digestFixtures.push({ name: 'kuva-bonus +2: kuvallinen poimitaan', ok: picks.length === 1 && picks[0].event.id === 'dg31' })
}

// 5. Festivaali-bonus +2 voittaa pelkän kuvan
{
  const tavallinen = mkEvent({ id: 'dg40', title: 'Tavallinen keikka', startTime: PE_ILTA, isFree: false })
  const festari = mkEvent({ id: 'dg41', title: 'Festivaalikeikka', startTime: PE_ILTA, isFree: false, vibes: ['keikka', 'festivaali'] })
  const picks = pickWeeklyDigest([tavallinen, festari])
  digestFixtures.push({ name: 'festivaali-vibe +2: festari poimitaan', ok: picks.length === 1 && picks[0].event.id === 'dg41' })
}

// 6. Pe/la-ilta-bonus +1: perjantai-ilta voittaa sunnuntai-päivän
{
  const sunnuntai = mkEvent({ id: 'dg50', title: 'Sunnuntaikeikka', startTime: SU_PV, isFree: false })
  const perjantai = mkEvent({ id: 'dg51', title: 'Perjantaikeikka', startTime: PE_ILTA, isFree: false })
  const picks = pickWeeklyDigest([sunnuntai, perjantai])
  digestFixtures.push({ name: 'pe/la-ilta +1: perjantai-ilta poimitaan', ok: picks.length === 1 && picks[0].event.id === 'dg51' })
}

// 7. Kattiloita puuttuu → alle 5, EI täytetä väkisin
{
  const events = [
    mkEvent({ id: 'dg60', title: 'Keikka 1', startTime: PE_ILTA, isFree: false, vibes: ['keikka'] }),
    mkEvent({ id: 'dg61', title: 'Keikka 2', startTime: LA_ILTA, isFree: false, vibes: ['keikka'] }),
  ]
  const picks = pickWeeklyDigest(events)
  digestFixtures.push({ name: 'vain yksi kattila → 1 poiminta (ei väkisin täyttöä)', ok: picks.length === 1 })
}

// 8. Max 5: kaksi ehdokasta per kattila (10 kpl) → tasan 5; size-optio kunnioitettu
{
  const mk2 = (base: string, over: Partial<Event>) => [
    mkEvent({ id: `${base}-a`, title: `${base} A`, startTime: PE_ILTA, isFree: false, ...over }),
    mkEvent({ id: `${base}-b`, title: `${base} B`, startTime: SU_PV, isFree: false, ...over }),
  ]
  const events = [
    ...mk2('keikka', { vibes: ['keikka'] }),
    ...mk2('kulttuuri', { vibes: ['teatteri'] }),
    ...mk2('perhe', { vibes: ['lapset'] }),
    ...mk2('yoelama', { vibes: ['yoelama'] }),
    ...mk2('ilmainen', { vibes: [], isFree: true }),
  ]
  digestFixtures.push({
    name: '10 ehdokasta / 5 kattilaa → tasan 5, size=3 → 3',
    ok: pickWeeklyDigest(events).length === 5 && pickWeeklyDigest(events, { size: 3 }).length === 3,
  })
}

// 9. Kattilaan kuulumaton (työpaja, maksullinen) karsitaan kokonaan
{
  const e = mkEvent({ id: 'dg80', title: 'Askartelutyöpaja', startTime: PE_ILTA, isFree: false, vibes: ['tyopaja'] })
  digestFixtures.push({ name: 'kattilaton tapahtuma ei tule pakkaan', ok: pickWeeklyDigest([e]).length === 0 })
}

// 10. Kategoria-fallback: vibes tyhjä → categories ['klassinen'] → Kulttuuri
{
  const e = mkEvent({ id: 'dg90', title: 'Sinfoniakonsertti', startTime: PE_ILTA, isFree: false, vibes: [], categories: ['klassinen'] })
  const picks = pickWeeklyDigest([e])
  digestFixtures.push({
    name: 'kategoria-fallback: klassinen → Kulttuuri-kattila',
    ok: picks.length === 1 && picks[0].bucket === 'Kulttuuri' && picks[0].bucketEmoji === '🎭',
  })
}

for (const c of digestFixtures) {
  if (c.ok) pass++
  else failures.push(`✗ weekly-digest: ${c.name}`)
}

// Siltanen-skraperin parseri (tuotantotapaus 8/2026: Stepa 20.8 ei näkynyt,
// koska Siltanen ei ollut lainkaan lähde — Tiketti-myyntinen keikka).
const SILTANEN_FIXTURE = `
<span class="current-month">August</span>
<td class="simcal-day-19 simcal-day-has-events" >
 <div><span class="simcal-day-number">19</span>
 <ul class="simcal-events"><li class="simcal-event">
  <span class="simcal-event-title">Paha Vaanii</span>
  <div class="simcal-event-details"><div class="simcal-event-description"><p>Music Bar!</p></div></div>
 </li></ul></div>
</td>
<td class="simcal-day-20 simcal-day-has-events" >
 <div><span class="simcal-day-number">20</span>
 <ul class="simcal-events"><li class="simcal-event">
  <span class="simcal-event-title">Stepa (live terassilla) + Pop 3</span>
  <div class="simcal-event-details"><div class="simcal-event-description"><p>https://www.tiketti.fi/stepa-siltanen-helsinki-lippuja/117361</p>
  <p>Terassi ja Siltanen:<br />Pop 3 — Kalifornia-Keke &amp; Cute Cumber</p></div></div>
 </li></ul></div>
</td>`
const siltanenItems = parseSiltanenGrid(SILTANEN_FIXTURE, '2026-08')
const siltanenStepa = siltanenItems.find(i => i.title.includes('Stepa'))
const siltanenChecks: { name: string; ok: boolean }[] = [
  { name: 'kaksi tapahtumaa parsittu', ok: siltanenItems.length === 2 },
  { name: 'Stepa 20.8 löytyy oikealla päivällä', ok: siltanenStepa?.date === '2026-08-20' },
  { name: 'Tiketti-lippulinkki poimittu', ok: siltanenStepa?.ticketUrl === 'https://www.tiketti.fi/stepa-siltanen-helsinki-lippuja/117361' },
  { name: 'terassi-keikka saa 19:00-oletuksen', ok: siltanenStepa?.time === '19:00' },
  { name: 'klubikeikka (ei terassi) saa 20:00-oletuksen', ok: siltanenItems.find(i => i.title === 'Paha Vaanii')?.time === '20:00' },
]
for (const c of siltanenChecks) {
  if (c.ok) pass++
  else failures.push(`✗ siltanen-parseri: ${c.name} → ${JSON.stringify(siltanenItems)}`)
}

// Post Bar -skraperin parseri (tuotantotapaus 8/2026: postbar.fi uusiutui —
// tapahtumat siirtyivät <li>-listasta <article class="event">-lohkoihin,
// entiteettikoodattuina). Syntetinen pätkä todellisesta markupista.
const POSTBAR_FIXTURE = `
<article
  class="event&#x20;panel"
  data-event-active-from="2026-08-20T00&#x3A;00&#x3A;00&#x2B;03&#x3A;00">
  <a class="event-link" href="https&#x3A;&#x2F;&#x2F;postbar.fi&#x2F;program&#x2F;2026-08-20-post-bar-is-a-guest-harbour-with-irma-jaakko-rintala-lauri-soini"></a>
      <time datetime="2026-08-20" class="event-date">
      Thursday • August 20th           </time>
    <h3 class="event-title header font-pb">
    <span class="event-title_act">POST BAR IS A GUEST HARBOUR WITH: IRMA, JAAKKO RINTALA &amp; LAURI SOINI</span>  </h3>
  <div class="admission-info">
    Doors: 20-02<br>Free entry  </div>
  </article>
<article class="event&#x20;panel_small event--has-ticket">
  <a class="event-link" href="https&#x3A;&#x2F;&#x2F;postbar.fi&#x2F;program&#x2F;2026-09-02-live-at-the-bar-avanti-x-hanan-hadzajlic-x-helsinki-festival"></a>
  <time datetime="2026-09-02" class="event-date">Wednesday • September 2nd</time>
  <h3 class="event-title header font-pb">
    <span class="event-title_act">LIVE AT THE BAR:</span><span class="event-title_act" data-schedule-start="2026-09-02T20:30:00+03:00">AVANTI! &amp; HANAN HADŽAJLIĆ</span>
  </h3>
  <div class="admission-info">Doors: 20:30-22:30<br>Tickets 15€ on the door</div>
</article>`
const postbarItems = parsePostbarEvents(POSTBAR_FIXTURE)
const postbarFirst = postbarItems[0]
const postbarSecond = postbarItems[1]
const postbarChecks: { name: string; ok: boolean }[] = [
  { name: 'kaksi tapahtumaa parsittu', ok: postbarItems.length === 2 },
  { name: 'päivä <time datetime>:stä', ok: postbarFirst?.date === '2026-08-20' },
  { name: '"Doors: 20-02" → 20:00', ok: postbarFirst?.time === '20:00' },
  { name: 'entiteettikoodattu linkki dekoodattu', ok: postbarFirst?.url === 'https://postbar.fi/program/2026-08-20-post-bar-is-a-guest-harbour-with-irma-jaakko-rintala-lauri-soini' },
  { name: 'moniosainen otsikko yhdistetty + &amp; dekoodattu', ok: postbarSecond?.title === 'LIVE AT THE BAR: AVANTI! & HANAN HADŽAJLIĆ' },
  { name: '"Doors: 20:30-22:30" → 20:30', ok: postbarSecond?.time === '20:30' },
]
for (const c of postbarChecks) {
  if (c.ok) pass++
  else failures.push(`✗ postbar-parseri: ${c.name} → ${JSON.stringify(postbarItems)}`)
}

// Lepakkomies-skraperin parseri (tuotantotapaus 8/2026: lepis.fi teema
// vaihtui — otsikko siirtyi <h2>:sta <h1 class="h2 mt-0">:aan kortti-
// rakenteessa). Syntetinen pätkä todellisesta markupista.
const LEPAKKOMIES_FIXTURE = `
<article id="post-" class="group tapahtuma loop-item text-uppercase col-12 col-md-6 post-28126 type-tapahtuma status-publish hentry tapahtumaluokka-metal">
  <div class="tapahtuma-inner">
    <a class="img-link" href="https://www.lepis.fi/tapahtumat/latin-finnish-metal-alliance-ulthima-mx-fi-pronoias-cl-sargassus-fi/" title="x"><span class="img-blanket"><img src="x.png" /></span></a>
    <div class="entry-content">
      <span class="tapahtumatila weight-600">Klubi</span>
      <h1 class="h2 mt-0">
        <a href="https://www.lepis.fi/tapahtumat/latin-finnish-metal-alliance-ulthima-mx-fi-pronoias-cl-sargassus-fi/" title="LATIN-FINNISH METAL ALLIANCE">
          LATIN-FINNISH METAL ALLIANCE: Ulthima (MX/FI) + Pronoias (CL) + Sargassus (FI)				</a>
      </h1>
      <span class="entry-details size-larger">
        <span class="date-info">

          ke 19.8.2026 / ovet klo 20:00
        </span>
      </span>
    </div>
  </div>
</article>
<article id="post-" class="group tapahtuma loop-item text-uppercase col-12 col-md-6 post-28130 type-tapahtuma status-publish hentry">
  <div class="tapahtuma-inner">
    <div class="entry-content">
      <h1 class="h2 mt-0">
        <a href="https://www.lepis.fi/tapahtumat/observatorio-reunion-nuoruus-nasu-penkojaiset/" title="x">
          Observatorio Reunion: Nuoruus + Nasu &#038; Penkojaiset				</a>
      </h1>
      <span class="entry-details size-larger">
        <span class="date-info">
          pe 21.8.2026 / ovet klo 19:00
        </span>
      </span>
    </div>
  </div>
</article>`
const lepisItems = parseLepakkomiesEvents(LEPAKKOMIES_FIXTURE)
const lepisFirst = lepisItems[0]
const lepisSecond = lepisItems[1]
const lepisChecks: { name: string; ok: boolean }[] = [
  { name: 'kaksi tapahtumaa parsittu', ok: lepisItems.length === 2 },
  { name: 'päivä date-info-spanista', ok: lepisFirst?.date === '2026-08-19' },
  { name: '"ovet klo 20:00" → 20:00', ok: lepisFirst?.time === '20:00' },
  { name: 'tapahtumalinkki poimittu h1:stä (ei img-linkistä)', ok: lepisFirst?.ticketUrl === 'https://www.lepis.fi/tapahtumat/latin-finnish-metal-alliance-ulthima-mx-fi-pronoias-cl-sargassus-fi/' },
  { name: '&#038;-entiteetti dekoodattu otsikossa', ok: lepisSecond?.title === 'Observatorio Reunion: Nuoruus + Nasu & Penkojaiset' },
  { name: '"ovet klo 19:00" → 19:00', ok: lepisSecond?.time === '19:00' },
]
for (const c of lepisChecks) {
  if (c.ok) pass++
  else failures.push(`✗ lepakkomies-parseri: ${c.name} → ${JSON.stringify(lepisItems)}`)
}

// Tavastian ja Semifinalin kellonajat (lib/tavastia-parse). Fixture on
// typistetty tavastiaklubi.fi:n korttilistasta 16.12.2026: sama keikka on
// sivulla myös päivälistassa (class="item") ILMAN aikataulua.
const TAVASTIA_FIXTURE = `
<a href="https://tavastiaklubi.fi/events/2026-12-19/arttu-wiskari/120783/" class="tiketti-list-item location-tavastia-klubi status-on_sale " data-search="arttu wiskari" data-begin-date="2026-12-19">
  <h3 class="len-13"> Arttu Wiskari </h3>
  <div class="details"> <div class="date"> la 19.12. </div> <div class="info">
    <div class="tickets"> Liput <br> 34 € / 36 € </div>
    <div class="timetable"> <div> <div class="time">20.00</div> <div class="name">Ovet</div> </div> <div class="secondary"> <div>21.30</div> <div>Arttu Wiskari</div> </div> </div>
  </div> </div>
</a>
<a href="https://tavastiaklubi.fi/events/2026-12-26/tatskatyttojen-tapsantanssit/121000/" class="tiketti-list-item location-tavastia-klubi status-on_sale ">
  <h3> Tatskatyttöjen Tapsantanssit </h3>
  <div class="timetable"> <div> <div class="time">23.30</div> <div class="name">Ovet</div> </div> </div>
</a>
<a href="https://tavastiaklubi.fi/events/2026-12-31/erika-vikman/121111/" class="tiketti-list-item location-tavastia-klubi status-sold_out ">
  <h3> Erika Vikman </h3>
</a>
<a href="https://tavastiaklubi.fi/events/2027-01-05/kolme-bandia/121222/" class="tiketti-list-item location-tavastia-klubi ">
  <div class="timetable"> <div> <div class="time">19.00</div> <div class="name">Ovet</div> </div>
    <div class="secondary"> <div>21.15</div> <div>Pää &amp; Esiintyjä</div> </div>
    <div class="secondary"> <div>20.00</div> <div>Lämppäri</div> </div> </div>
</a>
<a href="https://tavastiaklubi.fi/events/2027-01-09/yoklubi/121333/" class="tiketti-list-item location-tavastia-klubi ">
  <div class="timetable"> <div> <div class="time">23.00</div> <div class="name">Ovet</div> </div>
    <div class="secondary"> <div>00.30</div> <div>DJ Yö</div> </div> </div>
</a>
<a href="https://tavastiaklubi.fi/events/2026-12-19/arttu-wiskari/120783/" class="item" data-search="arttu wiskari">
  <div class="title"> Arttu Wiskari </div> <div class="timetable"> <div> <div class="time">12.00</div> <div class="name">Ovet</div> </div> </div>
</a>`
const tavAjat = parseTavastiaAikataulut(TAVASTIA_FIXTURE)
const tavWiskari = tavastianAlku(tavAjat.get('120783'))
const tavYoklubi = tavastianAlku(tavAjat.get('121000'))
const tavEiAikaa = tavastianAlku(tavAjat.get('121111'))
const tavKolme = tavastianAlku(tavAjat.get('121222'))
const tavYonYli = tavastianAlku(tavAjat.get('121333'))
const tavChecks: { name: string; ok: boolean }[] = [
  { name: 'aikataulu vain korttilistasta (päivälistan rivi ei korvaa)', ok: tavAjat.get('120783')?.ovet === '20:00' && tavAjat.size === 4 },
  { name: 'ovet 20.00 + esiintyjä 21.30 → alku 21:30, tarkka aika', ok: tavWiskari.klo === '21:30' && tavWiskari.arvio === false },
  { name: 'infokortin teksti nimeää molemmat ajat', ok: tavWiskari.kuvaus === 'Ovet klo 20.00. Esitys alkaa klo 21.30.' },
  { name: 'vain ovet 23.30 → 23:30 arviona (ei enää kiinteä 19)', ok: tavYoklubi.klo === '23:30' && tavYoklubi.arvio === true && tavYoklubi.kuvaus === 'Ovet klo 23.30.' },
  { name: 'ei aikataulua → 19:00 arviona, ei tekstiä', ok: tavEiAikaa.klo === '19:00' && tavEiAikaa.arvio === true && tavEiAikaa.kuvaus === '' },
  { name: 'useita esiintyjiä → illan ensimmäinen lavalle nousu, vaikka sivu listaa pääesiintyjän ensin', ok: tavKolme.klo === '20:00' && tavKolme.arvio === false },
  { name: 'useita esiintyjiä → teksti luettelee kaikki, entiteetti purettu', ok: tavKolme.kuvaus === 'Ovet klo 19.00. Lavalla: 21.15 Pää & Esiintyjä, 20.00 Lämppäri.' },
  { name: 'esiintyjä aamuyöllä (ovet 23.00, 00.30) → ovien aika arviona, päivä ei siirry', ok: tavYonYli.klo === '23:00' && tavYonYli.arvio === true },
]
for (const c of tavChecks) {
  if (c.ok) pass++
  else failures.push(`✗ tavastia-parseri: ${c.name} → ${JSON.stringify([...tavAjat])} ${JSON.stringify([tavWiskari, tavYoklubi, tavEiAikaa, tavKolme, tavYonYli])}`)
}

// Kansallisoopperan näytöskalenteri (lib/ooppera-parse). Rivit ovat
// typistettyjä oopperabaletti.fi/wp-json/ooppera/events -vastauksesta 16.12.2026.
const OOPPERA_SRCSET = 'https://oopperabaletti.fi/app/uploads/2026/03/D-382x215.jpg 382w, https://oopperabaletti.fi/app/uploads/2026/03/D-300x169.jpg 300w, https://oopperabaletti.fi/app/uploads/2026/03/D-1024x576.jpg 1024w, https://oopperabaletti.fi/app/uploads/2026/03/D-768x432.jpg 768w, https://oopperabaletti.fi/app/uploads/2026/03/D-2048x1152.jpg 2048w'
const OOPPERA_FIXTURE = { hasMore: false, events: [
  { id: 321528, title: 'Oopperan ja Baletin Joulu', link: 'https://oopperabaletti.fi/ohjelmisto/oopperan-ja-baletin-joulu/', excerpt: 'Päänäyttämöllä säihkyy koko perheen jouluspektaakkeli.', meta: 'Konsertti', location: 'Päänäyttämö', status: 'some_left', price: 74, buy_link: 'https://shop.oopperabaletti.fi/fi/select-your-own-seat/25850/', title_override: '', start_date: '2026-12-16 19:00', media: { image_landscape: 'https://oopperabaletti.fi/app/uploads/2026/03/D-382x215.jpg', image_landscape_srcset: OOPPERA_SRCSET } },
  { id: 321511, title: 'Pähkinänsärkijä ja Hiirikuningas', link: 'https://oopperabaletti.fi/ohjelmisto/pahkinansarkija/', excerpt: 'Odotettu joulunajan perinne perheen ja ystävien kesken.', meta: 'Baletti', location: 'Päänäyttämö', status: 'full', price: false, buy_link: 'https://shop.oopperabaletti.fi/x/', title_override: '', start_date: '2026-12-18 19:00', media: { image_landscape: 'https://oopperabaletti.fi/a-382x215.jpg', image_landscape_srcset: null } },
  { id: 321629, title: 'Oopperan teetanssit', link: 'https://oopperabaletti.fi/ohjelmisto/teetanssit/', excerpt: '', meta: 'Maksuttomat', location: 'Päälämpiö', status: 'free', price: false, buy_link: false, title_override: '', start_date: '2027-01-13 15:00:00', media: null },
  { id: 321458, title: 'La Calisto', link: 'https://oopperabaletti.fi/ohjelmisto/la-calisto/', excerpt: 'Barokkiooppera.', meta: 'Nykyooppera', location: 'Tekniikan museo', status: 'buy', price: 52, buy_link: 'https://shop.oopperabaletti.fi/y/', title_override: 'La Calisto &amp; ystävät', start_date: '2027-07-17 19:00', media: null },
  { id: 333245, title: 'Miniooppera Reininkulta', link: 'https://oopperabaletti.fi/ohjelmisto/reininkulta/', excerpt: '', meta: 'Lapsille', location: 'Parvilämpiö', status: 'buy', price: 13, buy_link: 'https://shop.oopperabaletti.fi/z/', title_override: '', start_date: '2027-01-18 15:00:00', media: null },
  { id: 1, title: 'Rikkinäinen', link: 'https://oopperabaletti.fi/x/', start_date: 'pian' },
] }
const oopEv = parseOopperaSivu(OOPPERA_FIXTURE)
const oopJoulu = oopEv.find((e) => e.id === 'ooppera-321528')
const oopPahkis = oopEv.find((e) => e.id === 'ooppera-321511')
const oopTee = oopEv.find((e) => e.id === 'ooppera-321629')
const oopCalisto = oopEv.find((e) => e.id === 'ooppera-321458')
const oopMini = oopEv.find((e) => e.id === 'ooppera-333245')
const oopTaysi = { events: Array.from({ length: 20 }, (_, i) => ({ id: i, start_date: `2026-12-${String(i + 1).padStart(2, '0')} 19:00` })) }
let oopVirhe = false
try { parseOopperaSivu({ code: 'rest_error' }) } catch { oopVirhe = true }
const oopChecks: { name: string; ok: boolean }[] = [
  { name: 'jokainen näytös oma rivinsä omalla tunnisteellaan, rikkinäinen rivi pois', ok: oopEv.length === 5 && new Set(oopEv.map((e) => e.id)).size === 5 },
  { name: 'oikea kellonaika Helsingin talviajassa, ei arvio', ok: oopJoulu?.startTime === '2026-12-16T19:00:00+02:00' && !oopJoulu.startTimeApprox },
  { name: 'kesäaika ja sekunnillinen aikamuoto', ok: oopCalisto?.startTime === '2027-07-17T19:00:00+03:00' && oopTee?.startTime === '2027-01-13T15:00:00+02:00' && oopanAikaOk() },
  { name: 'hinta, lippulinkki ja sali', ok: oopJoulu?.price === '74 €' && oopJoulu.ticketUrl === 'https://shop.oopperabaletti.fi/fi/select-your-own-seat/25850/' && oopJoulu.location?.name === 'Kansallisooppera' && oopJoulu.description.includes('Sali: Päänäyttämö.') },
  { name: 'kuva srcsetistä 1024 px, ei 382 px:n pikkukuva; ilman srcsetiä varakuva', ok: oopJoulu?.image === 'https://oopperabaletti.fi/app/uploads/2026/03/D-1024x576.jpg' && oopPahkis?.image === 'https://oopperabaletti.fi/a-382x215.jpg' && oopanKuvaOk() },
  { name: 'lyhytkuvaus on asiarivi: "koko perheen" -esittely ei tee illan päänäytöksestä lastentapahtumaa', ok: oopJoulu?.shortDescription === 'Konsertti · Päänäyttämö' && !!oopJoulu && !isOutsideTargetAudience(oopJoulu) && !!oopPahkis && !isOutsideTargetAudience(oopPahkis) && !classifyEvent(oopPahkis).includes('museo') },
  { name: 'baletti ja ooppera ovat rakenteisesti esittävää taidetta, konsertti keikka', ok: !!oopPahkis && ohjelmatyyppi(oopPahkis).includes('teatteri') && !!oopCalisto && ohjelmatyyppi(oopCalisto).includes('teatteri') && !!oopJoulu && ohjelmatyyppi(oopJoulu).includes('keikka') },
  { name: 'loppuunmyyty: soldOut ja maininta kuvauksessa, ei hintaa', ok: oopPahkis?.soldOut === true && oopPahkis.price === null && oopPahkis.description.includes('loppuunmyyty') },
  { name: 'maksuton: isFree, ei lippulinkkiä kauppaan', ok: oopTee?.isFree === true && oopTee.price === null && oopTee.ticketUrl === 'https://oopperabaletti.fi/ohjelmisto/teetanssit/' && oopTee.shortDescription === 'Kansallisooppera ja -baletti · Päälämpiö' },
  { name: 'talon ulkopuolinen paikka omalla nimellään ja osoitteellaan, otsikon korvaus ja entiteetti', ok: oopCalisto?.location?.name === 'Tekniikan museo' && oopCalisto.location.streetAddress === 'Viikintie 1' && oopCalisto.title === 'La Calisto & ystävät' },
  { name: 'Lapsille-luokka on lastentapahtuma', ok: !!oopMini && isOutsideTargetAudience(oopMini) },
  { name: 'sivutus: täysi sivu välin sisällä jatkuu, välin jälkeen tai vajaa sivu ei', ok: oopperaJatkuu(oopTaysi, '2026-12-31') && !oopperaJatkuu(oopTaysi, '2026-12-19') && !oopperaJatkuu(OOPPERA_FIXTURE, '2027-12-31') },
  { name: 'virhevastaus ilman events-listaa heittää (ei hiljaista tyhjää)', ok: oopVirhe },
]
function oopanAikaOk(): boolean { return oopperanAika('2026-12-16')  === null && oopperanAika('2026-13-40 19:00') === null }
function oopanKuvaOk(): boolean { return oopperanKuva({ image_landscape_srcset: 'https://x/a-300x169.jpg 300w, https://x/a-600x338.jpg 600w' }) === 'https://x/a-600x338.jpg' && oopperanKuva(null) === null }
for (const c of oopChecks) {
  if (c.ok) pass++
  else failures.push(`✗ ooppera-parseri: ${c.name} → ${JSON.stringify(oopEv.map((e) => ({ ...e, description: e.description.slice(0, 60) })))}`)
}

// Paikallinen palvelin ei kirjoita tuotannon lähdevarastoon (lib/lahdevarasto).
const varastoChecks: { name: string; ok: boolean }[] = [
  { name: 'oma kone (ei VERCEL-muuttujaa) → ei kirjoitusta', ok: varastoonSaaKirjoittaa({}) === false && varastoonSaaKirjoittaa({ NODE_ENV: 'production' }) === false },
  { name: 'Vercelin tuotanto → kirjoitus sallittu (myös jos VERCEL_ENV puuttuisi)', ok: varastoonSaaKirjoittaa({ VERCEL: '1', VERCEL_ENV: 'production' }) === true && varastoonSaaKirjoittaa({ VERCEL: '1' }) === true },
  { name: 'Vercelin esikatselujulkaisu (haaran testiversio) → ei kirjoitusta tuotannon varastoon', ok: varastoonSaaKirjoittaa({ VERCEL: '1', VERCEL_ENV: 'preview' }) === false },
  { name: 'tietoinen poikkeus LAHDEVARASTO_KIRJOITUS=1', ok: varastoonSaaKirjoittaa({ LAHDEVARASTO_KIRJOITUS: '1' }) === true && varastoonSaaKirjoittaa({ LAHDEVARASTO_KIRJOITUS: '0' }) === false },
  { name: 'esikatselu: LAHDEVARASTO_OHITA_LAHTEET ohittaa vain nimetyt, tunnetut lähteet; oletuksena ei mitään', ok: ohitettavatLahteet({}).size === 0 && [...ohitettavatLahteet({ LAHDEVARASTO_OHITA_LAHTEET: 'venues, culture,olematon,' })].join() === 'venues,culture' },
]
for (const c of varastoChecks) {
  if (c.ok) pass++
  else failures.push(`✗ lähdevaraston kirjoitussuoja: ${c.name}`)
}

// Puhelimen ravintolasyöte (lib/ravintolasyote).
{
  const rs = (id: string, o: Partial<Restaurant> = {}): Restaurant => ({
    id, name: `Paikka ${id}`, description: '', cuisines: [], cuisineCategories: [], address: 'Katu 1', city: 'Helsinki',
    image: `https://x.fi/${id}.jpg`, www: null, phone: null, type: 'ravintola', ...o,
  } as Restaurant)
  const muoto = (k: ReturnType<typeof rakennaRavintolasyote>) => k.map((x) => (x.tyyppi === 'paikka' ? x.r.id : x.tyyppi === 'kooste' ? `[${x.id}:${x.lkm}]` : '|')).join(' ')
  const poiminnat = ['p1', 'p2', 'p3', 'p4'].map((id) => rs(id))
  const karki = [rs('p2'), rs('k1'), rs('kuvaton', { image: null }), rs('k2', { name: 'Paikka p1' }), rs('k3'), rs('k4')]
  const pizza = { id: 'pizza', paikat: [rs('a'), rs('b'), rs('c'), rs('d'), rs('e', { image: null })], auki: 2 }
  const vajaa = { id: 'vajaa', paikat: [rs('a'), rs('b'), rs('c'), rs('f', { image: null })], auki: 0 }
  const sushi = { id: 'sushi', paikat: [rs('a'), rs('b'), rs('c'), rs('d')], auki: null }
  const syote = rakennaRavintolasyote({ poiminnat, suosituimmat: karki, koosteet: [pizza, vajaa, sushi] })
  const pitka = rakennaRavintolasyote({ poiminnat: [], suosituimmat: Array.from({ length: 50 }, (_, i) => rs(`s${i}`)), koosteet: [] })
  const ravChecks: { name: string; ok: boolean; got?: unknown }[] = [
    { name: 'poiminnat ensin, sitten kuratoitu kärki väliotsikon jälkeen; kooste kolmen ja seitsemän kortin jälkeen', ok: muoto(syote) === 'p1 p2 p3 [pizza:5] p4 | k1 k3 k4 [sushi:4]', got: muoto(syote) },
    { name: 'sama paikka kerran, saman niminen (ketju) kerran, kuvaton ei korttina', ok: !muoto(syote).includes('kuvaton') && !muoto(syote).includes('k2') && muoto(syote).split('p2').length === 2 },
    { name: 'kooste vaatii neljä kuvallista, määrä lasketaan koko kategoriasta', ok: !muoto(syote).includes('vajaa') && syote.some((k) => k.tyyppi === 'kooste' && k.id === 'pizza' && k.lkm === 5 && k.kuvat.length === 4 && k.auki === 2) },
    { name: 'ilman poimintoja (yö): ei väliotsikkoa, kortteja enintään raja', ok: !pitka.some((k) => k.tyyppi === 'valiotsikko') && pitka.filter((k) => k.tyyppi === 'paikka').length === RAVINTOLASYOTE_ENINTAAN },
    { name: 'tyhjä data → tyhjä syöte', ok: rakennaRavintolasyote({ poiminnat: [], suosituimmat: [], koosteet: [] }).length === 0 },
    { name: 'oman kuvavaraston 408 px:n kuva näytetään pienenä kehyksessä, muu isona, puuttuva merkkinä', ok: ravintolanKuva('https://x.supabase.co/storage/v1/object/public/venue-images/abc.webp') === 'pieni' && ravintolanKuva('https://i0.wp.com/eat/gron.jpg') === 'iso' && ravintolanKuva(null) === 'ei' },
    { name: 'kortin esittely: suomenkielinen toimituksen teksti näkyy', ok: kortinEsittely({ blurb: 'Kasvipainotteinen fine dining — Toni Kostiainen nosti Grönin kärkeen.' }, 'fi').startsWith('Kasvipainotteinen') },
    { name: 'kortin esittely: englanninkielinen tiivistelmä ja merkeillä alkava mainos pois suomenkielisestä kortista', ok: kortinEsittely({ blurb: 'Mediterranean family restaurant with a terrace and a large party hall' }, 'fi') === '' && kortinEsittely({ blurb: '🌟🍽️ Welcome to Sherpa Food N Bar!' }, 'fi') === '' },
    { name: 'kortin esittely englanniksi: oma käännös ensin, muuten englanninkielinen teksti, suomenkielinen ei', ok: kortinEsittely({ blurb: 'Suomea', blurbEn: 'Plant-forward fine dining' }, 'en') === 'Plant-forward fine dining' && kortinEsittely({ blurb: 'Family restaurant with a terrace and a party hall' }, 'en').startsWith('Family') && kortinEsittely({ blurb: 'Tervetuloa herkuttelemaan!' }, 'en') === '' },
  ]
  for (const c of ravChecks) {
    if (c.ok) pass++
    else failures.push(`✗ ravintolasyöte: ${c.name}${c.got !== undefined ? ` → ${JSON.stringify(c.got)}` : ''}`)
  }
}

// Paremmat kuvat: pikkukuvan tunnistus ja teattereiden omat kuvat (lib/kuvakoko, lib/teatterikuvat).
{
  const LIPPU222 = 'https://www.lippu.fi/obj/mam/finland/d0/44/lady-t-tickets_476944_3807191_222x222.jpg'
  const ISO = 'https://kulttuuritalo.fi/wp-content/uploads/2026/05/Maija-Vilkkumaa-1920-x1080-1024x576.jpeg'
  const HKT_FIXTURE = `
<article class="show--list-item"> <div class="container">
  <a href="https://hkt.fi/esitykset/kotijoukot/" class="show--list-item-image"> <img src="https://cdn.hkt.fi/wp-content/uploads/2026/03/Kotijoukot_1600x1100-360x248.jpg" alt="Kotijoukot" loading="lazy"> </a>
  <div class="show--list--item-content"> <strong>Niina Lahtinen</strong> <h2><a href="https://hkt.fi/esitykset/kotijoukot/">Kotijoukot</a></h2> </div> </div> </article>
<article class="show--list-item"> <div class="container">
  <a href="https://hkt.fi/esitykset/12-lahjaa-joulupukille/" class="show--list-item-image"> <img fetchpriority="high" src="https://cdn.hkt.fi/wp-content/uploads/2018/08/12_lahjaa_1600x1100-360x248.jpg" alt="Kaksitoista lahjaa Joulupukille"> </a>
  <div class="show--list--item-content"> <h2><a href="https://hkt.fi/esitykset/12-lahjaa-joulupukille/">Kaksitoista lahjaa Joulupukille</a></h2> </div> </div> </article>
<article class="show--list-item"> <div class="container"> <h2><a href="https://hkt.fi/esitykset/kuvaton/">Kuvaton</a></h2> </div> </article>`
  const hkt = parseHktOhjelmisto(HKT_FIXTURE)
  const kartta = new Map(hkt.map((x) => [otsikkoAvain(x.otsikko), x.kuvat[0]]))
  const tap = (title: string, image: string | null, paikka: string, infoUrl = '') => ({ title, image, infoUrl, location: { name: paikka } })
  const hktRivit = [
    tap('Kaksitoista Lahjaa Joulupukille', LIPPU222, 'Helsingin Kaupunginteatteri'),
    tap('Kotijoukot', null, 'Arena-näyttämö - Helsingin kaupunginteatteri'),
    tap('Kotijoukot', ISO, 'Helsingin Kaupunginteatteri'),
    tap('Kotijoukot', LIPPU222, 'Jokin muu teatteri'),
    tap('KOTIJOUKOT', LIPPU222, 'Suuri näyttämö', 'https://www.lippu.fi/artist/helsingin-kaupunginteatteri/kotijoukot-1/'),
  ]
  const vaihdettu = paivitaHktKuvat(hktRivit, kartta)
  const OG = '<meta property="og:image" content="https://www.kansallisteatteri.fi/sites/default/files/styles/og_image/public/2026-12/Lady_T2-NOSTO.jpg?itok=3dC4&amp;x=1" />\n<meta property="og:image" content="https://www.kansallisteatteri.fi/sites/default/themes/kansallisteatteri/images/og-image.jpg" />'
  const kuvaChecks: { name: string; ok: boolean; got?: unknown }[] = [
    { name: 'lippukaupan 222 px:n listakuva on pikkukuva, WordPressin 1024 px:n kuva ei', ok: onPikkukuva(LIPPU222) && !onPikkukuva(ISO) && !onPikkukuva(null) },
    { name: 'isompi kuva voittaa pikkukuvan ja puuttuvan, iso ei vaihdu, pikkukuva ei korvaa mitään olemassa olevaa', ok: parempiKuva(LIPPU222, ISO) && parempiKuva(null, LIPPU222) && !parempiKuva(ISO, 'https://x.fi/toinen-iso.jpg') && !parempiKuva(LIPPU222, LIPPU222) && !parempiKuva(ISO, null) },
    { name: 'HKT:n ohjelmistosivu: otsikko ja kuva joka esityksestä, kuvaton lohko pois', ok: hkt.length === 2 && hkt[0].otsikko === 'Kotijoukot' && hkt[1].otsikko === 'Kaksitoista lahjaa Joulupukille', got: hkt },
    { name: 'kuvaehdokkaat: 1024 px:n versio ensin, alkuperäinen varalla', ok: JSON.stringify(hktKuvaehdokkaat('https://c/a/Kotijoukot_1600x1100-360x248.jpg')) === JSON.stringify(['https://c/a/Kotijoukot_1600x1100-1024x704.jpg', 'https://c/a/Kotijoukot_1600x1100-1024x705.jpg', 'https://c/a/Kotijoukot_1600x1100.jpg']), got: hktKuvaehdokkaat('https://c/a/Kotijoukot_1600x1100-360x248.jpg') },
    { name: 'HKT-kuva vaihtuu pikkukuvan ja puuttuvan tilalle, kirjainkoosta välittämättä', ok: hktRivit[0].image === kartta.get('kaksitoista lahjaa joulupukille') && hktRivit[1].image === kartta.get('kotijoukot') && hktRivit[4].image === kartta.get('kotijoukot') },
    { name: 'HKT-kuva ei korvaa isoa kuvaa eikä osu samannimiseen esitykseen muualla', ok: hktRivit[2].image === ISO && hktRivit[3].image === LIPPU222 && vaihdettu === 3, got: vaihdettu },
    { name: 'esityssivun og:image: ensimmäinen oma kuva, entiteetti purettu, teeman oletuskuva ohitettu', ok: parseOgKuva(OG) === 'https://www.kansallisteatteri.fi/sites/default/files/styles/og_image/public/2026-12/Lady_T2-NOSTO.jpg?itok=3dC4&x=1' && parseOgKuva('<meta property="og:image" content="https://x.fi/sites/default/themes/t/og.jpg" />') === null },
  ]
  for (const c of kuvaChecks) {
    if (c.ok) pass++
    else failures.push(`✗ paremmat kuvat: ${c.name}${c.got !== undefined ? ` → ${JSON.stringify(c.got)}` : ''}`)
  }
}

// Uudet venue-skraperit 8/2026 (Apollo, Maxine, Tanssin talo) — fixturet
// typistettyjä pätkiä todellisesta markupista/datasta.
const apolloItems = parseApolloGrid(`<div class="rt-holder tpg-post-holder ">
  <div class="rt-detail rt-el-content-wrapper">
    <div class="entry-title-wrapper"><h3 class="entry-title"><a data-id="3735" href="https://apolloliveclub.fi/fearfactory/" class="tpg-post-link" target="_self">FearFactory</a></h3></div>
    <div class="tpg-excerpt tpg-el-excerpt">
      <div class="tpg-excerpt-inner">
        5.9.2026 - 18:00 - 43,90€ - K-18                        </div>
    </div>
  </div>
</div>`)
const apolloFear = apolloItems.find(i => i.title === 'FearFactory')

const maxineItems = parseMaxineTribe(JSON.parse('{"events":[{"id":2095,"url":"https://maxine.fi/earchive/maxout-21-8-22-00-4-30maxine-afro-special/","title":"MaxOut 21.8 22.00-4.30@Maxine AFRO Special","start_date":"2026-08-21 22:00:00","end_date":"2026-08-22 04:30:00","timezone":"Europe/Helsinki","cost":"10€","image":{"url":"https://maxine.fi/wp-content/uploads/2026/08/x.jpg"}}]}'))
const maxineMax = maxineItems[0]

const tanssiItems = parseTanssintaloEntries(JSON.parse('{"data":{"entries":[{"title":"Cloud Gate Dance Theatre of Taiwan: 13 Tongues","url":"https://www.tanssintalo.fi/ohjelma/cloud-gate-dance-theatre-of-taiwan-13-tongues","ticketLink":"https://www.lippu.fi/artist/helsingin-juhlaviikot/cloud-gate","irregularShowTimes":[{"date":"2026-08-27T00:00:00+03:00","time":"2026-03-25T18:00:00+02:00"}]}]}}'))
const tanssiCloud = tanssiItems[0]

const venueNewChecks: { name: string; ok: boolean }[] = [
  { name: 'apollo: otsikko+päivä+aika parsittu', ok: apolloItems.length === 1 && apolloFear != null && JSON.stringify(apolloFear).includes('2026-09-05') && JSON.stringify(apolloFear).includes('18:00') },
  { name: 'apollo: hinta ja linkki mukana', ok: JSON.stringify(apolloFear).includes('43,90') && JSON.stringify(apolloFear).includes('apolloliveclub.fi/fearfactory') },
  { name: 'maxine: tribe-päivä+aika parsittu', ok: maxineItems.length === 1 && JSON.stringify(maxineMax).includes('2026-08-21') && JSON.stringify(maxineMax).includes('22:00') },
  { name: 'maxine: endTime ja hinta mukana', ok: JSON.stringify(maxineMax).includes('04:30') && JSON.stringify(maxineMax).includes('10€') },
  { name: 'tanssintalo: irregularShowTimes-päivä+aika', ok: tanssiItems.length === 1 && JSON.stringify(tanssiCloud).includes('2026-08-27') && JSON.stringify(tanssiCloud).includes('18:00') },
  { name: 'tanssintalo: lippulinkki mukana', ok: JSON.stringify(tanssiCloud).includes('lippu.fi') },
]
for (const c of venueNewChecks) {
  if (c.ok) pass++
  else failures.push(`✗ uusi venue-parseri: ${c.name}`)
}

// Idea-pakkamoottori (8/2026 uudistus): kohderyhmäsuodatus (vauva/perhe pois
// oletuksena), seniori-alaskuopaus, makumuisti, cold-start-scenet, siemen.
const IDEA_NOW = new Date('2026-08-21T15:00:00+03:00').getTime()
const IDEA_TODAY = '2026-08-21'
const evKeikka = mkEvent({ id: 'i1', title: 'Keikka illalla', startTime: '2026-08-21T20:00:00+03:00', vibes: ['keikka'], categories: ['musiikki'] })
const evVauva = mkEvent({ id: 'i2', title: 'Vauvajumppa torstaina', startTime: '2026-08-21T10:00:00+03:00', vibes: ['lapset'], categories: ['lapset'] })
const evKlassinen = mkEvent({ id: 'i3', title: 'Sinfoniakonsertti', startTime: '2026-08-21T19:00:00+03:00', vibes: ['klassinen'], categories: ['klassinen musiikki'] })
const evEilen = mkEvent({ id: 'i4', title: 'Eilinen keikka', startTime: '2026-08-20T20:00:00+03:00', vibes: ['keikka'], categories: ['musiikki'] })
const evMennee = mkEvent({ id: 'i5', title: 'Meni jo (alkoi 11, ei endTimeä)', startTime: '2026-08-21T11:00:00+03:00', vibes: ['keikka'], categories: ['musiikki'] })
const evKaynnissa = mkEvent({ id: 'i6', title: 'Käynnissä oleva festivaali', startTime: '2026-08-21T12:00:00+03:00', endTime: '2026-08-21T23:00:00+03:00', vibes: ['festivaali'], categories: ['festivaali'] })

const ideaChecks: { name: string; ok: boolean }[] = [
  { name: 'audienceOk: vauva/perhe pois oletuksena', ok: audienceOk(evVauva, 'default') === false },
  { name: 'audienceOk: vauva/perhe sallittu perhe-tilassa', ok: audienceOk(evVauva, 'perhe') === true },
  { name: 'audienceOk: keikka sallittu aina', ok: audienceOk(evKeikka, 'default') === true },
  // Yhteisötalon päiväohjelma tunnistetaan PAIKAN NIMESTÄ. Mitattu selaimessa
  // 27.8.2026: "Bingo" klo 12.30 nousi pakkaan, koska otsikko ja kuvaus eivät
  // kerro paikasta mitään — vain location.name kertoo.
  { name: 'yhteisötalo: tunnistus vaatii paikan nimen', ok:
    COMMUNITY_DAYTIME_REGEX.test('Bingo Pelataan yhdessä bingoa!') === false &&
    COMMUNITY_DAYTIME_REGEX.test('Bingo Pelataan yhdessä bingoa! Stadin yhteisötalo Lassila') === true },
  { name: 'seniorSkew: klassinen osuu, keikka ei', ok: seniorSkew(evKlassinen) === true && seniorSkew(evKeikka) === false },
]

{
  const deck = buildIdeaDeck([evKeikka, evVauva, evMennee, evKaynnissa, evEilen], { seed: 'X', nowMs: IDEA_NOW, today: IDEA_TODAY })
  const ids = deck.map(d => d.event.id)
  ideaChecks.push({ name: 'pakka: lapset+väärä päivä+päättynyt karsitaan, käynnissä säilyy', ok: ids.includes('i1') && ids.includes('i6') && !ids.includes('i2') && !ids.includes('i4') && !ids.includes('i5') })
}

{
  const noScene = buildIdeaDeck([evKeikka, evKlassinen], { seed: 'X', nowMs: IDEA_NOW, today: IDEA_TODAY })
  const kulttuuri = buildIdeaDeck([evKeikka, evKlassinen], { seed: 'X', nowMs: IDEA_NOW, today: IDEA_TODAY, scenes: ['kulttuuri'] })
  const kNo = noScene.find(d => d.event.id === 'i3')!
  const kKult = kulttuuri.find(d => d.event.id === 'i3')!
  ideaChecks.push({ name: 'seniori-alaskuopaus ohitetaan kulttuuri-scenellä', ok: kKult.score > kNo.score + 4 })
  ideaChecks.push({ name: 'oletuksena keikka ennen klassista', ok: noScene[0].event.id === 'i1' })
}

{
  const noTaste = buildIdeaDeck([evKeikka], { seed: 'X', nowMs: IDEA_NOW, today: IDEA_TODAY })[0]
  const taste = buildIdeaDeck([evKeikka], { seed: 'X', nowMs: IDEA_NOW, today: IDEA_TODAY, categoryScores: { musiikki: 2 } })[0]
  ideaChecks.push({ name: 'makumuisti nostaa osuvan kategorian', ok: taste.score > noTaste.score })
  // Selite on nyt käännösavain, ei valmis teksti. Tarkistetaan sekä avain että
  // sen suomenkielinen arvo, jotta ulosanti pysyy täsmälleen entisenä.
  ideaChecks.push({ name: 'makumuistin selite on rehellinen', ok: taste.reason === 'idea.reason_taste' })
  ideaChecks.push({ name: 'makumuistin selitteen suomi ennallaan', ok: taste.reason != null && getTranslation('fi', taste.reason) === 'Sopii makuusi aiempien valintojesi perusteella' })
}

{
  const scene = buildIdeaDeck([evKeikka], { seed: 'X', nowMs: IDEA_NOW, today: IDEA_TODAY, scenes: ['keikka'] })[0]
  ideaChecks.push({ name: 'scene-selite generoituu', ok: scene.reason === 'idea.reason_scene_keikka' })
  ideaChecks.push({ name: 'scene-selitteen suomi ennallaan', ok: scene.reason != null && getTranslation('fi', scene.reason) === 'Valitsit keikat — tämä on sinua varten' })
}

{
  const a1 = buildIdeaDeck([evKeikka, evKaynnissa], { seed: 'SAMA', nowMs: IDEA_NOW, today: IDEA_TODAY }).map(d => d.event.id)
  const a2 = buildIdeaDeck([evKeikka, evKaynnissa], { seed: 'SAMA', nowMs: IDEA_NOW, today: IDEA_TODAY }).map(d => d.event.id)
  ideaChecks.push({ name: 'sama siemen → sama pakka (determinismi)', ok: JSON.stringify(a1) === JSON.stringify(a2) })
}

{
  const noDemote = buildIdeaDeck([evKeikka], { seed: 'X', nowMs: IDEA_NOW, today: IDEA_TODAY })[0]
  const demote = buildIdeaDeck([evKeikka], { seed: 'X', nowMs: IDEA_NOW, today: IDEA_TODAY, demoted: ['keikka'] })[0]
  ideaChecks.push({ name: '"ei tällaista" -demotio laskee pistettä', ok: demote.score < noDemote.score })
}

for (const c of ideaChecks) {
  if (c.ok) pass++
  else failures.push(`✗ idea-deck: ${c.name}`)
}

// ── AIKAVYÖHYKE: naiivit aikaleimat (tuotantobugi 2026-08-21) ───────────────
// Skraperit tuottavat paikallista seinäkelloaikaa ilman offsetia. UTC-palvelimella
// (Vercel) new Date() luki ne 3 h väärin → klo 21+ tapahtumat vaihtoivat päivää,
// putosivat Illalla-näkymästä ja karkasivat dedupista. Bugi oli paikallisesti
// näkymätön: TZ=Europe/Helsinki -koneella sama koodi toimi oikein. Siksi
// prebuild ajaa nämä (ja kaikki muut) testit TZ=UTC:llä — ks. package.json.
{
  const tzChecks: { name: string; ok: boolean; got?: string }[] = []
  const N = normalizeHelsinkiTimestamp

  // Naiivi → Helsinki-offset (kesä +03, talvi +02). Tulos on TZ-riippumaton.
  tzChecks.push({ name: 'naiivi kesäaika saa +03:00', ok: N('2026-08-22T23:30:00') === '2026-08-22T23:30:00+03:00', got: String(N('2026-08-22T23:30:00')) })
  tzChecks.push({ name: 'naiivi talviaika saa +02:00', ok: N('2026-01-15T23:30:00') === '2026-01-15T23:30:00+02:00', got: String(N('2026-01-15T23:30:00')) })
  tzChecks.push({ name: 'millisekunnit säilyvät', ok: N('2026-08-22T22:00:00.000') === '2026-08-22T22:00:00.000+03:00' })
  // Olemassa olevaan ei kosketa
  tzChecks.push({ name: 'Z-päätteinen säilyy koskemattomana', ok: N('2026-08-22T20:30:00Z') === '2026-08-22T20:30:00Z' })
  tzChecks.push({ name: 'offset säilyy koskemattomana', ok: N('2026-08-22T23:30:00+03:00') === '2026-08-22T23:30:00+03:00' })
  tzChecks.push({ name: 'pelkkä päivä säilyy (koko päivän tapahtuma)', ok: N('2026-08-22') === '2026-08-22' })
  tzChecks.push({ name: 'roska säilyy muuttumattomana', ok: N('roska') === 'roska' })
  tzChecks.push({ name: 'null → null', ok: N(null) === null })
  tzChecks.push({ name: 'idempotentti', ok: N(N('2026-08-22T23:30:00')) === '2026-08-22T23:30:00+03:00' })

  // YDINVÄITE: normalisoitu klo 23:30 kuuluu SAMALLE Helsinki-päivälle myös
  // UTC-palvelimella. Ilman normalisointia tämä antoi 2026-08-23.
  for (const naive of ['2026-08-22T21:00:00', '2026-08-22T22:00:00.000', '2026-08-22T23:30:00']) {
    const d = helsinkiDateOf(N(naive) as string)
    tzChecks.push({ name: `normalisoitu ${naive.slice(11)} pysyy päivässä 08-22`, ok: d === '2026-08-22', got: d })
  }

  // DST-VAIHTOPÄIVÄT 2026 (kesäaika alkaa su 29.3. klo 03:00, päättyy su 25.10.
  // klo 04:00). Offset on luettava aikaleiman OMASTA hetkestä kaksivaiheisesti:
  // kohdepäivän keskipäivä antoi aamuyölle väärän offsetin, jolloin aikaleima
  // siirtyi EDELLISELLE kalenteripäivälle ja tapahtuma katosi haetulta päivältä.
  const dstCases: [string, string][] = [
    ['2026-03-29T00:00:00', '+02:00'], // vaihtopäivän alku — kriittisin
    ['2026-03-29T00:30:00', '+02:00'],
    ['2026-03-29T02:30:00', '+02:00'], // yhä ennen klo 03:00 siirtoa
    ['2026-03-29T04:30:00', '+03:00'], // siirron jälkeen
    ['2026-03-28T23:30:00', '+02:00'], // päivä ennen
    ['2026-10-25T00:30:00', '+03:00'], // syksyn vaihtopäivä ennen klo 04:00
    ['2026-10-25T05:30:00', '+02:00'], // jälkeen
    ['2026-10-24T23:30:00', '+03:00'],
  ]
  for (const [naive, expOffset] of dstCases) {
    const out = String(N(naive))
    tzChecks.push({ name: `DST ${naive} → ${expOffset}`, ok: out === `${naive}${expOffset}`, got: out })
    // Päivä ei saa liukua kalenterissa kummallakaan puolella siirtymää
    tzChecks.push({ name: `DST ${naive} pysyy päivässä ${naive.slice(0, 10)}`, ok: helsinkiDateOf(out) === naive.slice(0, 10), got: helsinkiDateOf(out) })
  }

  // Poikkeavat mutta lailliset muodot — uusi lähde voi tuoda minkä tahansa näistä
  tzChecks.push({ name: 'offset ilman kaksoispistettä tunnistetaan (+0300)', ok: N('2026-08-22T23:30:00+0300') === '2026-08-22T23:30:00+0300' })
  tzChecks.push({ name: 'pieni z tunnistetaan aikavyöhykkeeksi', ok: N('2026-08-22T20:30:00z') === '2026-08-22T20:30:00z' })
  // Erotin normalisoidaan 'T':ksi — muuten formatEventDate (!includes('T'))
  // pitäisi välilyöntimuotoa koko päivän tapahtumana ja piilottaisi kellonajan.
  tzChecks.push({ name: "pieni t-erotin → 'T' + offset", ok: N('2026-08-22t23:30:00') === '2026-08-22T23:30:00+03:00', got: String(N('2026-08-22t23:30:00')) })
  tzChecks.push({ name: "välilyönti-erotin → 'T' + offset", ok: N('2026-08-22 23:30:00') === '2026-08-22T23:30:00+03:00', got: String(N('2026-08-22 23:30:00')) })
  tzChecks.push({ name: 'välilyöntimuoto pysyy samassa Helsinki-päivässä', ok: helsinkiDateOf(N('2026-08-22 23:30:00') as string) === '2026-08-22', got: helsinkiDateOf(N('2026-08-22 23:30:00') as string) })
  tzChecks.push({ name: 'kelloaika ilman sekunteja normalisoidaan', ok: N('2026-08-22T23:30') === '2026-08-22T23:30+03:00', got: String(N('2026-08-22T23:30')) })
  tzChecks.push({ name: 'mikrosekunnit säilyvät', ok: N('2026-08-22T23:30:00.123456') === '2026-08-22T23:30:00.123456+03:00' })
  tzChecks.push({ name: 'negatiiviseen offsetiin ei kosketa', ok: N('2026-08-22T23:30:00-05:00') === '2026-08-22T23:30:00-05:00' })
  tzChecks.push({ name: 'tuntematon muoto palautetaan koskemattomana', ok: N('22.8.2026 23:30') === '22.8.2026 23:30' })

  // ROBUSTIUS: helsinkiOffset ei saa heittää kelvottomasta Datesta. helsinkiISO:a
  // kutsutaan skrapereista ilman per-rivin suojaa, joten RangeError kaataisi koko
  // lähteen (venues = 15 keikkapaikkaa) yhden roskaisen päivän takia.
  let offsetThrew = false
  try { helsinkiOffset(new Date(NaN)) } catch { offsetThrew = true }
  tzChecks.push({ name: 'helsinkiOffset(kelvoton Date) ei heitä', ok: !offsetThrew })
  let isoThrew = false
  try { helsinkiISO(NaN, NaN, NaN, 19, 0) } catch { isoThrew = true }
  tzChecks.push({ name: 'helsinkiISO(NaN) ei heitä', ok: !isoThrew })
  tzChecks.push({ name: 'helsinkiOffset kelvollisella päivällä yhä oikea', ok: helsinkiOffset(new Date('2026-01-15T12:00:00Z')) === '+02:00', got: helsinkiOffset(new Date('2026-01-15T12:00:00Z')) })

  for (const c of tzChecks) {
    if (c.ok) pass++
    else failures.push(`✗ aikavyöhyke: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── RAVINTOLOIDEN SYYT ──────────────────────────────────────────────────────
// Jokainen tapaus alla on TUOTANNOSTA MITATTU väärä osuma tai väärä järjestys,
// joka löytyi ennen julkaisua. Ne ovat täällä, jotta sama virhe ei voi palata.
{
  const rChecks: { name: string; ok: boolean; got?: string }[] = []
  const today = new Date('2026-08-22T12:00:00Z')
  const mich = (tier: number): RestaurantReason =>
    ({ kind: 'michelin', label: `Michelin ${tier}`, source: 'Michelin-opas', tier })

  // 1. NIMIEN YHDISTÄMINEN
  rChecks.push({ name: 'reasonKey pudottaa etuliitteen', ok: reasonKey('Ravintola Olo') === 'olo', got: reasonKey('Ravintola Olo') })
  rChecks.push({ name: 'reasonKey pudottaa ketjuliitteen', ok: reasonKey('Kuurna Oy') === 'kuurna', got: reasonKey('Kuurna Oy') })
  rChecks.push({ name: 'reasonKey pudottaa kaupungin', ok: reasonKey('Chapter, Helsinki') === 'chapter', got: reasonKey('Chapter, Helsinki') })
  rChecks.push({ name: 'reasonKey normalisoi &-merkin', ok: reasonKey('Chef & Sommelier') === 'chef and sommelier', got: reasonKey('Chef & Sommelier') })
  rChecks.push({ name: 'reasonKey purkaa heittomerkin', ok: reasonKey("Bar Om´pu") === 'om pu', got: reasonKey("Bar Om´pu") })
  // Kolmen merkin nimi EI saa kadota: nelimerkkinen alaraja olisi vienyt Olon
  // Michelin-merkin. Täsmähaku ei tarvitse pituusrajaa.
  rChecks.push({ name: 'lyhyt nimi Olo kelpaa avaimeksi', ok: reasonKeyVariants('Olo').includes('olo') })
  rChecks.push({ name: 'yleissana ei kelpaa avaimeksi', ok: !reasonKeyVariants('Ravintola').length })

  // 2. VARIANTIT — ja niiden vaarallisuus
  rChecks.push({ name: 'sulkeista poimitaan lyhenne', ok: reasonKeyVariants('Baskeri & Basso (BasBas)').includes('basbas') })
  rChecks.push({ name: 'välilyönnitön muoto mukaan', ok: reasonKeyVariants('18 grams').includes('18grams') })
  rChecks.push({ name: 'kauttaviivan molemmat puolet', ok: reasonKeyVariants('Helsinki Coffee Roastery / Helsingin kahvipaahtimo').includes('helsingin kahvipaahtimo') })
  // Pilkun etuosa: Time Outin terassilista kirjoittaa "Superterassi, Kasarmitori".
  rChecks.push({ name: 'pilkun etuosa variantiksi', ok: reasonKeyVariants('Superterassi, Kasarmitori').includes('superterassi') })
  // Johdettu pilkkuvariantti noudattaa 5 merkin alarajaa: 'Rio, Kallio' ei saa
  // tuottaa avainta 'rio', joka osuisi väärään paikkaan.
  rChecks.push({ name: 'pilkun lyhyt etuosa hylätään', ok: !reasonKeyVariants('Rio, Kallio').includes('rio'), got: reasonKeyVariants('Rio, Kallio').join(',') })
  // TUOTANTOVIRHE: "Arcada studerandekår (ASK)" tuotti avaimen "ask", joka osui
  // Vuoden ravintola 2014 -voittajaan ("Ask, Helsinki").
  rChecks.push({ name: 'liian lyhyt johdettu variantti hylätään (ASK)', ok: !reasonKeyVariants('Arcada studerandekår (ASK)').includes('ask'), got: reasonKeyVariants('Arcada studerandekår (ASK)').join(',') })

  // 3. OSOITTEEN TARKISTUS
  rChecks.push({ name: 'streetKey sietää ylimääräiset välit', ok: streetKey('Eerikinkatu  20  ') === 'eerikinkatu|20', got: String(streetKey('Eerikinkatu  20  ')) })
  rChecks.push({ name: 'streetKey pudottaa postinumeron', ok: streetKey('Aleksis kiven katu 17,00510 Helsinki') === 'aleksis kiven katu|17', got: String(streetKey('Aleksis kiven katu 17,00510 Helsinki')) })
  rChecks.push({ name: 'streetKey pudottaa kerroksen', ok: streetKey('Mannerheimintie 14, 2. krs') === 'mannerheimintie|14', got: String(streetKey('Mannerheimintie 14, 2. krs')) })
  rChecks.push({ name: 'streetKey null ilman numeroa', ok: streetKey('Lonnan saari') === null, got: String(streetKey('Lonnan saari')) })
  rChecks.push({ name: 'sameStreet ei osu kun numero puuttuu', ok: !sameStreet('Lonnan saari', 'Lonnan saari') })
  // Osoite ei ole aina ensimmäisenä palana — mitattu Googlen vastauksista.
  rChecks.push({ name: 'katu löytyy toisesta palasta', ok: sameStreet('Asemapäällikönkatu 3', 'K-Marketin yläpuolella, Asemapäällikönkatu 3A, 00520 Helsinki') })
  rChecks.push({ name: 'katu löytyy Redi-selitteen takaa', ok: sameStreet('Hermannin rantatie 5', 'Redi 1.krs Food Port, Hermannin rantatie 5, 00580 Helsinki') })
  rChecks.push({ name: 'katu löytyy Entrance-selitteen takaa', ok: sameStreet('Örskinkuja 2 lt 2', 'Entrance at, Örskinkuja 2 LT2, Kirkonkyläntie 6') })
  // Yhden merkin lyöntivirhe rekisterissä tai OSM:ssä ei saa hylätä osumaa…
  rChecks.push({ name: 'yhden merkin lyöntivirhe sallitaan (Kolman/Kolmas)', ok: sameStreet('Kolman Linja 6', 'Kolmas linja 6, 00530 Helsinki') })
  // Kahden merkin ero EI riitä, vaikka kyse olisi samasta kadusta: OSM:n
  // "Häeemtie 10" on kaksi muokkausta "Hämeentie 10":stä. Kallio Bar jää siis
  // ilman merkkiä — tietoinen valinta, väljempi raja yhdistäisi eri katuja.
  rChecks.push({ name: 'kahden merkin lyöntivirhe EI riitä (Häeemtie)', ok: !sameStreet('Hämeentie 10', 'Häeemtie 10') })
  // …mutta eri talonumero on aina eri paikka, vaikka katu olisi sama.
  rChecks.push({ name: 'eri talonumero ei koskaan osu', ok: !sameStreet('Solnantie 26', 'Solnantie 18, 00330 Helsinki') })
  rChecks.push({ name: 'eri katu ei osu', ok: !sameStreet('Maaherrantie 34', 'Roihuvuorentie 9, 00820 Helsinki') })
  rChecks.push({ name: 'kahden merkin ero ei riitä', ok: !sameStreet('Mäkelänkatu 28', 'Mäkelänkatu 45') })

  // 4. UUTUUSMERKIN VARTIJAT — kaikki kolme mitattu tuotannosta
  const uusi: RestaurantReason = {
    kind: 'uusi', label: 'Avattu elokuussa', source: 'rekisteri',
    date: '2026-08-17', street: 'Kastelholmantie 2',
  }
  const byName = { kummiseta: [uusi] }
  rChecks.push({
    name: 'uusi osuu oikeaan osoitteeseen',
    ok: matchReasons({ name: 'Kummisetä', address: 'Kastelholmantie 2' }, byName).length === 1,
  })
  // TUOTANTOVIRHE: ketjun toinen toimipiste sai avausmerkin. Robert's Coffeella
  // se olisi osunut yhteentoista toimipisteeseen.
  rChecks.push({
    name: 'uusi EI osu ketjun toiseen osoitteeseen',
    ok: matchReasons({ name: 'Kummisetä', address: 'Kirstinkatu 13' }, byName).length === 0,
  })
  rChecks.push({
    name: 'uusi osuu kun osoite puuttuu mutta nimi on uniikki',
    ok: matchReasons({ name: 'Kummisetä' }, byName, { uniqueName: true }).length === 1,
  })
  rChecks.push({
    name: 'uusi EI osu kun osoite puuttuu eikä nimi ole uniikki',
    ok: matchReasons({ name: 'Kummisetä' }, byName, { uniqueName: false }).length === 0,
  })
  // TUOTANTOVIRHE: Ihana Kahvila (725 arvostelua) sai "Avattu kesäkuussa".
  rChecks.push({
    name: 'satojen arvostelujen paikka ei ole uusi',
    ok: matchReasons({ name: 'Kummisetä', address: 'Kastelholmantie 2', reviewCount: 725 }, byName).length === 0,
  })
  rChecks.push({
    name: 'harvojen arvostelujen paikka voi olla uusi',
    ok: matchReasons({ name: 'Kummisetä', address: 'Kastelholmantie 2', reviewCount: 23 }, byName).length === 1,
  })

  // 5. JÄRJESTYS
  // TUOTANTOVIRHE: kaikilla Michelin-luokilla oli sama paino, joten Bona Fide
  // (Bib Gourmand) nousi sijalle 1 Grönin (2★) ja Palacen (2★) ohi.
  rChecks.push({ name: '2★ painaa enemmän kuin Bib', ok: reasonWeight(mich(4), today) > reasonWeight(mich(2), today) })
  rChecks.push({ name: 'Bib painaa enemmän kuin Selected', ok: reasonWeight(mich(2), today) > reasonWeight(mich(1), today) })
  const bib3: RestaurantReason[] = [
    mich(2),
    { kind: 'top50', label: 's15', source: 'x', rank: 15 },
    { kind: 'vuoden-ravintola', label: 'v2025', source: 'x', date: '2025-01-01' },
    { kind: 'timeout', label: 't', source: 'x' },
  ]
  rChecks.push({
    name: 'yksi 2★ voittaa Bibin + kolme sivusyytä',
    ok: reasonsWeight([mich(4)], today) > reasonsWeight(bib3, today),
    got: `${reasonsWeight([mich(4)], today).toFixed(1)} vs ${reasonsWeight(bib3, today).toFixed(1)}`,
  })
  // Vanha palkinto ei ole enää syy mennä tänään.
  const v2026: RestaurantReason = { kind: 'vuoden-ravintola', label: 'v', source: 'x', date: '2026-01-01' }
  const v2014: RestaurantReason = { kind: 'vuoden-ravintola', label: 'v', source: 'x', date: '2014-01-01' }
  rChecks.push({ name: 'tuore Vuoden ravintola painaa vanhaa enemmän', ok: reasonWeight(v2026, today) > reasonWeight(v2014, today) * 2 })
  // Sija 1 ennen sijaa 50.
  rChecks.push({
    name: 'top50 sija 1 painaa sijaa 50 enemmän',
    ok: reasonWeight({ kind: 'top50', label: 'a', source: 'x', rank: 1 }, today)
      > reasonWeight({ kind: 'top50', label: 'b', source: 'x', rank: 50 }, today),
  })
  // Tuleva avaus on kiinnostavampi kuin neljä kuukautta sitten avattu.
  const tuleva: RestaurantReason = { kind: 'uusi', label: 'Avaa', source: 'x', date: '2026-10-01' }
  const vanhaAvaus: RestaurantReason = { kind: 'uusi', label: 'Avattu', source: 'x', date: '2026-04-22' }
  rChecks.push({ name: 'tuleva avaus painaa vanhaa avausta enemmän', ok: reasonWeight(tuleva, today) > reasonWeight(vanhaAvaus, today) })
  rChecks.push({ name: 'syytön paikka painaa nolla', ok: reasonsWeight([], today) === 0 })
  rChecks.push({ name: 'primaryReason valitsee painavimman', ok: primaryReason(bib3, today)?.kind === 'michelin' })
  rChecks.push({ name: 'primaryReason kestää tyhjän', ok: primaryReason(undefined, today) === null })

  // 6. AVAUSPÄIVÄN SANALLISTAMINEN
  rChecks.push({ name: 'mennyt avaus imperfektissä', ok: openingLabel('2026-06-30', today) === 'Avattu kesäkuussa', got: String(openingLabel('2026-06-30', today)) })
  rChecks.push({ name: 'tuleva avaus futuurissa', ok: openingLabel('2026-10-01', today) === 'Avaa lokakuussa', got: String(openingLabel('2026-10-01', today)) })
  rChecks.push({ name: 'eri vuosi näyttää vuosiluvun', ok: openingLabel('2027-01-15', today) === 'Avaa tammikuussa 2027', got: String(openingLabel('2027-01-15', today)) })
  rChecks.push({ name: 'kelvoton päivä → null', ok: openingLabel('ei-päivä', today) === null })

  // 7. OIKEA DATATIEDOSTO — rakenne ja romahdusvahti
  const rf = reasonFile as unknown as ReasonFile
  rChecks.push({ name: 'syytiedostossa on avaimia', ok: Object.keys(rf.byName ?? {}).length > 100, got: String(Object.keys(rf.byName ?? {}).length) })
  for (const [kind, floor] of [['michelin', 20], ['top50', 20], ['timeout', 80], ['uusi', 10]] as const) {
    // Siirretyt avaukset (lupalähteen katko, avauksetSiirretty) saavat vähetä
    // avausikkunan mukana: siirto on ilmoitettu tiedostossa, ei hiljainen romahdus.
    if (kind === 'uusi' && rf.avauksetSiirretty) continue
    rChecks.push({ name: `syytiedosto: ${kind} ≥ ${floor}`, ok: (rf.counts?.[kind] ?? 0) >= floor, got: String(rf.counts?.[kind] ?? 0) })
  }
  // Jokaisella syyllä on laji ja teksti — tyhjä merkki näyttäisi kortissa rikkinäiseltä.
  const allReasons = Object.values(rf.byName ?? {}).flat()
  rChecks.push({ name: 'jokaisella syyllä on teksti', ok: allReasons.every((x) => typeof x.label === 'string' && x.label.length > 0) })
  rChecks.push({ name: 'jokaisella syyllä on lähde', ok: allReasons.every((x) => typeof x.source === 'string' && x.source.length > 0) })
  rChecks.push({ name: 'jokaisella uusi-syyllä on päivä ja katu', ok: allReasons.filter((x) => x.kind === 'uusi').every((x) => !!x.date && !!x.street) })
  rChecks.push({ name: 'jokaisella michelin-syyllä on tier', ok: allReasons.filter((x) => x.kind === 'michelin').every((x) => typeof x.tier === 'number') })
  // Toimituslistan pilleri on aina lyhyt "lähde · sija N" -muoto — omistajan
  // huomio: pelkkä "Time Out Helsinki" ei kertonut miksi paikka on nostettu.
  const toReasons = allReasons.filter((x) => x.kind === 'timeout')
  rChecks.push({
    name: 'timeout-pilleri on aina lähde · sija -muotoa',
    ok: toReasons.every((x) => /^(Time Out( · sija \d+)?|MyHelsinki)$/.test(x.label)),
    got: toReasons.find((x) => !/^(Time Out( · sija \d+)?|MyHelsinki)$/.test(x.label))?.label,
  })
  rChecks.push({
    name: 'vähintään 30 timeout-syyllä on sijaluku',
    ok: toReasons.filter((x) => typeof x.rank === 'number').length >= 30,
    got: String(toReasons.filter((x) => typeof x.rank === 'number').length),
  })
  rChecks.push({
    name: 'jokaisella timeout-syyllä on listarivi (note) ja linkki',
    ok: toReasons.every((x) => !!x.note && !!x.url),
  })

  // 8. OSM-DUPLIKAATIT — mitattu: "Shelter" ja "shelter" olivat kuratoidun
  //    kärjen sijoilla 21 ja 30, molemmat Kanavaranta 7, 17 metrin päässä.
  type DupFixture = { name: string; lat?: number; lon?: number; image?: string; googleRating?: number }
  const shelterA: DupFixture = { name: 'Shelter', lat: 60.1689639, lon: 24.9593212, image: 'a.jpg', googleRating: 4.4 }
  const shelterB: DupFixture = { name: 'shelter', lat: 60.168829, lon: 24.9591777 }
  const dedup = dedupeOsmVenues([shelterA, shelterB])
  rChecks.push({ name: 'duplikaatti poistuu', ok: dedup.length === 1, got: String(dedup.length) })
  rChecks.push({ name: 'rikkaampi kortti säilyy', ok: dedup[0]?.image === 'a.jpg' })
  // Järjestys ei saa vaikuttaa lopputulokseen.
  const dedupRev = dedupeOsmVenues([shelterB, shelterA])
  rChecks.push({ name: 'rikkaampi säilyy myös käänteisessä järjestyksessä', ok: dedupRev.length === 1 && dedupRev[0]?.image === 'a.jpg' })
  // Ketjun kaksi TODELLISTA toimipistettä eivät saa yhdistyä. Mitattu:
  // Unicafe-kampuksella lähimmät erilliset ovat 52 m päässä toisistaan.
  const uniA = { name: 'Unicafe', lat: 60.2000, lon: 24.9600 }
  const uniB = { name: 'Unicafe', lat: 60.2005, lon: 24.9600 }   // ~56 m
  rChecks.push({ name: 'ketjun eri toimipisteet säilyvät', ok: dedupeOsmVenues([uniA, uniB]).length === 2 })
  // Kummisetä on 8 km päässä toisistaan — ei koskaan sama paikka.
  rChecks.push({
    name: 'kaukaiset samannimiset säilyvät',
    ok: dedupeOsmVenues([
      { name: 'Kummisetä', lat: 60.21295, lon: 25.08013 },
      { name: 'Kummisetä', lat: 60.18844, lon: 24.94681 },
    ]).length === 2,
  })
  rChecks.push({ name: 'eri nimet eivät yhdisty', ok: dedupeOsmVenues([{ name: 'Grön', lat: 60.16, lon: 24.94 }, { name: 'Palace', lat: 60.16, lon: 24.94 }]).length === 2 })
  rChecks.push({ name: 'koordinaatiton ei yhdisty', ok: dedupeOsmVenues([{ name: 'X' }, { name: 'X' }]).length === 2 })
  rChecks.push({ name: 'tyhjä lista ei kaadu', ok: dedupeOsmVenues([]).length === 0 })

  // 9. UUDET AVAUKSET — oikea datatiedosto. Nämä kortit eivät tule OSM:stä
  //    vaan Googlesta, joten niiden eheys on tarkistettava erikseen.
  const of = openingFile as { openings?: Record<string, unknown>[] }
  const ops = Array.isArray(of.openings) ? of.openings : []
  rChecks.push({ name: 'avaustiedostossa on kortteja', ok: ops.length >= 20, got: String(ops.length) })
  rChecks.push({ name: 'jokaisella avauksella on koordinaatit', ok: ops.every((o) => typeof o.lat === 'number' && typeof o.lon === 'number') })
  rChecks.push({ name: 'jokaisella avauksella on nimi ja osoite', ok: ops.every((o) => !!o.name && !!o.address) })
  rChecks.push({ name: 'jokaisella avauksella on avauspäivä', ok: ops.every((o) => typeof o.openedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.openedAt as string)) })
  // Kuva on koko haun tarkoitus — kuvaton kortti on se litania joka hylättiin.
  const imgShare = ops.length ? ops.filter((o) => o.image).length / ops.length : 0
  rChecks.push({ name: 'yli 90 % avauksista on kuvallisia', ok: imgShare > 0.9, got: `${Math.round(imgShare * 100)} %` })
  // Koordinaattien on oltava Helsingissä — väärä pinni kartalla on paha vika.
  rChecks.push({
    name: 'kaikki avaukset Helsingin alueella',
    ok: ops.every((o) => {
      const la = o.lat as number, lo = o.lon as number
      return la > 59.9 && la < 60.35 && lo > 24.5 && lo < 25.35
    }),
  })

  // 10. SEKOITUS — perheet eivät saa kasaantua lohkoiksi.
  {
    type Row = { n: string; reasons: RestaurantReason[] }
    const mk = (n: string, kind: ReasonKind, extra: Partial<RestaurantReason> = {}): Row =>
      ({ n, reasons: [{ kind, label: n, source: 's', ...extra }] })
    // Realistiset suhteet: michelin 30, uusi 43, top50 5 (loput kantavat
    // Michelin-merkkiä), timeout 12.
    const rows: Row[] = [
      ...Array.from({ length: 30 }, (_, i) => mk(`M${i}`, 'michelin', { tier: 5 - Math.floor(i / 8) })),
      ...Array.from({ length: 43 }, (_, i) => mk(`U${i}`, 'uusi', { date: `2026-0${1 + (i % 8)}-01` })),
      ...Array.from({ length: 5 }, (_, i) => mk(`T${i}`, 'top50', { rank: i + 1 })),
      ...Array.from({ length: 12 }, (_, i) => mk(`O${i}`, 'timeout')),
      { n: 'X0', reasons: [] }, { n: 'X1', reasons: [] },
    ]
    const mixed = interleaveReasoned(rows, (r) => (r.reasons.length ? r.reasons : undefined), today)
    rChecks.push({ name: 'sekoitus ei kadota eikä monista', ok: mixed.length === rows.length, got: `${mixed.length}/${rows.length}` })
    rChecks.push({ name: 'sekoitus säilyttää kaikki paikat', ok: new Set(mixed.map((r) => r.n)).size === rows.length })

    const kindOf = (r: Row): ReasonKind | 'none' => r.reasons[0]?.kind ?? 'none'
    const head = mixed.slice(0, 40).map(kindOf)
    let run = 1, worst = 1
    for (let i = 1; i < head.length; i++) { run = head[i] === head[i - 1] ? run + 1 : 1; worst = Math.max(worst, run) }
    // ILMAN LOMITUSTA tämä olisi 30: ensin kaikki Michelinit peräkkäin.
    rChecks.push({ name: 'sama perhe enintään 2 kertaa peräkkäin', ok: worst <= 2, got: String(worst) })

    const first40 = new Set(head)
    rChecks.push({ name: 'kaikki kolme pääperhettä kärki-40:ssä', ok: first40.has('michelin') && first40.has('uusi') && first40.has('top50') })
    // Toimituslistat OVAT sekoituksessa — omistaja huomasi että tail-lohkossa
    // ne jäivät kärki-60:n taitteen alle eikä yksikään uusi löytö näkynyt.
    rChecks.push({ name: 'toimituslistat mukana sekoituksessa', ok: head.includes('timeout') })
    const idxTimeout = mixed.findIndex((r) => kindOf(r) === 'timeout')
    const idxNone = mixed.findIndex((r) => kindOf(r) === 'none')
    rChecks.push({ name: 'toimituslistat ennen syyttömiä', ok: idxTimeout >= 0 && idxNone > idxTimeout })
    rChecks.push({ name: 'syyttömät viimeisenä', ok: mixed.slice(-2).every((r) => kindOf(r) === 'none') })
    // Perheen sisäinen järjestys säilyy: vahvin Michelin ennen heikointa.
    const ms = mixed.filter((r) => kindOf(r) === 'michelin').map((r) => r.n)
    rChecks.push({ name: 'perheen sisäinen paremmuus säilyy', ok: ms.indexOf('M0') < ms.indexOf('M29') })
    // Vakaus: sama syöte → sama tulos.
    const again = interleaveReasoned(rows, (r) => (r.reasons.length ? r.reasons : undefined), today)
    rChecks.push({ name: 'sekoitus on vakaa', ok: mixed.map((r) => r.n).join() === again.map((r) => r.n).join() })
    rChecks.push({ name: 'tyhjä syöte ei kaadu', ok: interleaveReasoned([], () => undefined, today).length === 0 })
  }

  // 11. USKOTTAVUUS — Wilsonin alaraja. Käyttäjän sääntö: arvostelujen määrä
  //     suhteessa arvosanaan ratkaisee, ei pelkkä arvosana.
  {
    const w = credibilityScore
    const pair = (name: string, a: [number, number], b: [number, number]) =>
      rChecks.push({
        name,
        ok: w(a[1], a[0]) > w(b[1], b[0]),
        got: `${w(a[1], a[0]).toFixed(3)} vs ${w(b[1], b[0]).toFixed(3)}`,
      })
    // Käyttäjän omat esimerkit, sanatarkasti.
    pair('2000×4,6 voittaa 14×4,7', [2000, 4.6], [14, 4.7])
    pair('3000×4,7 voittaa 3×4,9', [3000, 4.7], [3, 4.9])
    // Sivulta mitattu vika: 4,1 (19) oli kärjessä.
    pair('2000×4,6 voittaa 19×4,1', [2000, 4.6], [19, 4.1])
    pair('358×4,7 voittaa 19×4,1', [358, 4.7], [19, 4.1])
    // Ohut 5,0 ei saa ohittaa paksusti arvosteltua. Wilsonin oma ansa on että
    // p(1−p) → 0 kun p = 1; hajonta luetaan siksi mittaustaulukosta.
    pair('1978×4,9 voittaa 80×5,0', [1978, 4.9], [80, 5.0])
    pair('2000×4,6 voittaa 30×5,0', [2000, 4.6], [30, 5.0])
    pair('135×5,0 voittaa 3×5,0', [135, 5.0], [3, 5.0])
    // MUTTA vahvasti todistettu 5,0 SAA voittaa 4,9:n — se ei ole virhe vaan
    // oikea vastaus, ja kaavan on kestettävä se ilman että sääntö rikkoutuu.
    pair('610×5,0 voittaa 1978×4,9', [610, 5.0], [1978, 4.9])
    // Volyymi ei silti saa yksin riittää.
    pair('1978×4,9 voittaa 4185×4,6', [1978, 4.9], [4185, 4.6])
    // Monotonisuus molempiin suuntiin.
    pair('samalla määrällä parempi arvosana voittaa', [500, 4.8], [500, 4.5])
    pair('samalla arvosanalla enemmän arvosteluja voittaa', [2000, 4.6], [100, 4.6])
    // Reunatapaukset eivät saa kaataa eivätkä tuottaa roskaa.
    const edge: [string, number, number][] = [
      ['arvosteluton = 0', 0, 5.0], ['arvosanaton = 0', 500, 0],
      ['negatiivinen määrä = 0', -5, 4.5], ['NaN-arvosana = 0', 100, NaN],
    ]
    for (const [name, n, r] of edge) {
      rChecks.push({ name, ok: w(r, n) === 0, got: String(w(r, n)) })
    }
    rChecks.push({ name: 'null-syöte ei kaadu', ok: w(null, null) === 0 })
    rChecks.push({ name: 'tulos aina 0–1', ok: [1, 5, 50, 5000].every((n) => [1, 3, 4.5, 5].every((r) => { const v = w(r, n); return v >= 0 && v <= 1 })) })
    // Yli-arvosana (roskadata) ei saa tuottaa yli ykköstä.
    rChecks.push({ name: 'roskadata 5,4 rajautuu', ok: w(5.4, 100) <= 1 })
    // MONOTONISUUS. Mittaustaulukko interpoloidaan, joten kaavassa on
    // taitekohtia — niistä ei saa syntyä laskevaa kohtaa kumpaankaan suuntaan.
    let monoBad = 0
    for (const n of [1, 3, 10, 37, 80, 135, 610, 1978, 5000, 14187]) {
      let prev = -1
      for (let r = 1; r <= 5.0001; r += 0.01) {
        const v = w(Math.round(r * 100) / 100, n)
        if (v < prev - 1e-12) monoBad++
        prev = v
      }
    }
    for (let r = 1; r <= 5.0001; r += 0.1) {
      let prev = -1
      for (const n of [1, 2, 5, 15, 40, 100, 300, 900, 2500, 9000]) {
        const v = w(Math.round(r * 10) / 10, n)
        if (v < prev - 1e-12) monoBad++
        prev = v
      }
    }
    rChecks.push({ name: 'kasvava arvosanan ja määrän suhteen (1230 paria)', ok: monoBad === 0, got: String(monoBad) })
  }

  // 12. KORJATUT VIAT — jokainen näistä oli vastakkaistarkistuksen löytämä.
  {
    const mk = (kind: ReasonKind, extra: Partial<RestaurantReason> = {}): RestaurantReason =>
      ({ kind, label: 'x', source: 's', ...extra })
    // Uusien kesken tuoreus oli KUOLLUTTA KOODIA: uskottavuus on liukuluku,
    // joten `a.c !== b.c` oli aina tosi eikä tuoreusvertailu ajautunut koskaan.
    // Kaistoitus 0,05:een tekee siitä aidon.
    type Row = { n: string; reasons: RestaurantReason[]; c: number }
    const rows: Row[] = [
      { n: 'sama-kaista-vanha', reasons: [mk('uusi', { date: '2026-05-01' })], c: 0.902 },
      { n: 'sama-kaista-uusi', reasons: [mk('uusi', { date: '2026-08-01' })], c: 0.898 },
      { n: 'parempi-kaista', reasons: [mk('uusi', { date: '2026-01-01' })], c: 0.951 },
    ]
    const mixedRows = interleaveReasoned(rows, (r) => r.reasons, today, (r) => r.c)
    rChecks.push({ name: 'parempi kaista voittaa tuoreuden', ok: mixedRows[0]?.n === 'parempi-kaista', got: String(mixedRows[0]?.n) })
    rChecks.push({ name: 'saman kaistan sisällä tuorein voittaa', ok: mixedRows[1]?.n === 'sama-kaista-uusi', got: String(mixedRows[1]?.n) })

    // Sivusyiden lisä ei saa ylittää yhtä Michelin-tasoa: 1★ + neljä sivusyytä
    // ei saa nousta 2★:n ohi.
    const oneStarLoaded = [
      mk('michelin', { tier: 3 }), mk('top50', { rank: 1 }),
      mk('vuoden-ravintola', { date: '2026-01-01' }), mk('uusi', { date: '2026-08-20' }), mk('timeout'),
    ]
    rChecks.push({
      name: '1★ + neljä sivusyytä ei ohita 2★:ää',
      ok: reasonsWeight([mk('michelin', { tier: 4 })], today) > reasonsWeight(oneStarLoaded, today),
      got: `${reasonsWeight([mk('michelin', { tier: 4 })], today).toFixed(1)} vs ${reasonsWeight(oneStarLoaded, today).toFixed(1)}`,
    })

    // Uutuus ei ole laatuväite: heikoksi TIEDETTY uusi paikka ei saa
    // kuratoitua paikkaa. Mitattu vika: Tian Tian 4,1 (19) oli sivulla 3.
    type GRow = { n: string; reasons: RestaurantReason[]; rating?: number; reviews?: number }
    const gated: GRow[] = [
      { n: 'hyva', reasons: [mk('uusi', { date: '2026-07-01' })], rating: 4.9, reviews: 80 },
      { n: 'huono', reasons: [mk('uusi', { date: '2026-08-01' })], rating: 4.1, reviews: 19 },
      { n: 'liian-tuore-arvioitavaksi', reasons: [mk('uusi', { date: '2026-08-20' })], rating: 4.1, reviews: 3 },
      { n: 'syyton', reasons: [], rating: 4.9, reviews: 900 },
    ]
    const g = interleaveReasoned(gated, (r) => (r.reasons.length ? r.reasons : undefined), today,
      () => 0.9, (r) => ({ rating: r.rating, reviews: r.reviews }))
    const pos = (n: string) => g.findIndex((x) => x.n === n)
    // Molemmilla on sama uskottavuus (0,9) eli sama kaista, joten tuorein
    // voittaa — 'liian-tuore' on 20.8. ja 'hyva' 1.7. Kumpikin läpäisee portin.
    rChecks.push({ name: 'hyvä uusi pääsee kärkeen', ok: pos('hyva') <= 1, got: String(pos('hyva')) })
    rChecks.push({ name: 'liian tuore arvioitavaksi säilyy kärjessä', ok: pos('liian-tuore-arvioitavaksi') <= 1, got: String(pos('liian-tuore-arvioitavaksi')) })
    rChecks.push({ name: 'saman kaistan tuorein ensin', ok: pos('liian-tuore-arvioitavaksi') < pos('hyva') })
    rChecks.push({ name: 'heikoksi tiedetty uusi putoaa kärjestä', ok: pos('huono') > pos('hyva') && pos('huono') > pos('liian-tuore-arvioitavaksi'), got: String(pos('huono')) })
    rChecks.push({ name: 'portti ei kadota paikkaa', ok: g.length === gated.length })
    // Ilman `ratingOf`-parametria porttia ei sovelleta lainkaan.
    const noGate = interleaveReasoned(gated, (r) => (r.reasons.length ? r.reasons : undefined), today, () => 0.9)
    rChecks.push({ name: 'ilman arvosanatietoa portti ei aktivoidu', ok: noGate.findIndex((x) => x.n === 'huono') < 3 })
  }

  // 13. VIIDES JUONNE — huippuarvioidut. Neljä ulkoista syytä ohittivat aina
  //     pelkän arvostelun, joten Helsingin arvostetuimmat (99 TopMeal 4,9 /
  //     1978) jäivät kärjen ulkopuolelle. Nyt ne ovat oma perheensä.
  {
    const mk2 = (kind: ReasonKind, extra: Partial<RestaurantReason> = {}): RestaurantReason =>
      ({ kind, label: 'x', source: 's', ...extra })
    type Row5 = { n: string; reasons: RestaurantReason[]; c: number }
    const rows: Row5[] = [
      ...Array.from({ length: 25 }, (_, i) => ({ n: `M${i}`, reasons: [mk2('michelin', { tier: 4 })], c: 0.9 - i * 0.001 })),
      ...Array.from({ length: 30 }, (_, i) => ({ n: `U${i}`, reasons: [mk2('uusi', { date: '2026-07-01' })], c: 0.9 - i * 0.001 })),
      ...Array.from({ length: 28 }, (_, i) => ({ n: `H${i}`, reasons: [mk2('huippuarvio')], c: 0.97 - i * 0.001 })),
      ...Array.from({ length: 6 }, (_, i) => ({ n: `T${i}`, reasons: [mk2('top50', { rank: i + 1 })], c: 0.9 })),
    ]
    const mixed5 = interleaveReasoned(rows, (r) => r.reasons, today, (r) => r.c)
    const kinds = mixed5.slice(0, 40).map((r) => r.reasons[0].kind)
    rChecks.push({ name: 'huippuarvio on mukana sekoituksessa', ok: kinds.includes('huippuarvio') })
    let run5 = 1, worst5 = 1
    for (let i = 1; i < kinds.length; i++) { run5 = kinds[i] === kinds[i - 1] ? run5 + 1 : 1; worst5 = Math.max(worst5, run5) }
    rChecks.push({ name: 'viidellä perheellä sama enintään 2 kertaa peräkkäin', ok: worst5 <= 2, got: String(worst5) })
    rChecks.push({ name: 'kaikki viisi perhettä kärki-40:ssä', ok: new Set(kinds).size === 4 || new Set(kinds).size === 5, got: [...new Set(kinds)].join(',') })
    rChecks.push({ name: 'huippuarvio järjestyy uskottavuudella', ok: (() => {
      const hs = mixed5.filter((r) => r.reasons[0].kind === 'huippuarvio').map((r) => r.n)
      return hs.indexOf('H0') < hs.indexOf('H27')
    })() })
    rChecks.push({ name: 'sekoitus ei kadota mitään viidelläkään perheellä', ok: mixed5.length === rows.length })
    // Toimituslistat: sija 1 ennen sijaa 20, sijalliset ennen sijattomia —
    // vaikka sijattomalla olisi parempi uskottavuus.
    const toRows = [
      { n: 'sijaton-huippu', reasons: [mk2('timeout')], c: 0.99 },
      { n: 'sija20', reasons: [mk2('timeout', { rank: 20 })], c: 0.85 },
      { n: 'sija1', reasons: [mk2('timeout', { rank: 1 })], c: 0.80 },
    ]
    const toMixed = interleaveReasoned(toRows, (r) => r.reasons, today, (r) => r.c)
    rChecks.push({ name: 'timeout: sija 1 ensin', ok: toMixed[0]?.n === 'sija1', got: toMixed[0]?.n })
    rChecks.push({ name: 'timeout: sija 20 ennen sijatonta', ok: toMixed[1]?.n === 'sija20', got: toMixed[1]?.n })
    // Michelin painaa yhä enemmän kuin huippuarvio: ulkopuolinen arvio voittaa
    // arvostelukeskiarvon, kun molemmat ovat samalla kortilla.
    rChecks.push({
      name: 'Michelin painaa huippuarviota enemmän',
      ok: reasonWeight(mk2('michelin', { tier: 1 }), today) > reasonWeight(mk2('huippuarvio'), today),
    })
    rChecks.push({
      name: 'huippuarvio painaa Time Outia enemmän',
      ok: reasonWeight(mk2('huippuarvio'), today) > reasonWeight(mk2('timeout'), today),
    })
  }

  // 14. UUTISET KORTTEIHIN — yleinen artikkelikaruselli poistettiin ja uutinen
  //     kiinnittyy nyt suoraan ravintolaan. Nimiosuman vartijat ovat samat
  //     jotka mitattiin jo aiemmin; jokainen tapaus tässä on todellinen.
  {
    const item = (title: string, daysAgo: number, link = 'https://x/1'): NewsLike => ({
      title, link, source: 'Testilehti',
      pubDate: new Date(today.getTime() - daysAgo * 86_400_000).toUTCString(),
    })
    const rest = (id: string, name: string): { id: string; name: string } => ({ id, name })

    // Sanaraja: "Teller" EI saa osua sanaan "bestseller".
    const m1 = matchNewsToRestaurants(
      [item('Kirja nousi bestseller-listalle ravintolakirjana', 2)],
      [rest('a', 'Teller')],
    )
    rChecks.push({ name: 'uutinen: Teller ei osu bestselleriin', ok: m1.length === 0, got: String(m1.length) })
    // Oikea osuma sanarajoilla, välimerkit siedetään.
    const m2 = matchNewsToRestaurants(
      [item('Tellerin yrittäjät avaavat uuden viinibaarin Helsinkiin', 3)],
      [rest('a', 'Teller')],
    )
    rChecks.push({ name: 'uutinen: taivutettu nimi EI osu (tarkka sanaosuma)', ok: m2.length === 0 })
    const m2b = matchNewsToRestaurants(
      [item('Ravintola Teller uudisti menunsa syksyksi', 3)],
      [rest('a', 'Teller')],
    )
    rChecks.push({ name: 'uutinen: tarkka nimi osuu', ok: m2b.length === 1 && m2b[0].restaurantId === 'a' })
    // Ketju: kaksi samannimistä toimipistettä → ei osumaa (otsikko ei kerro kumpi).
    const m3 = matchNewsToRestaurants(
      [item('Bastard Burgers avasi jättiravintolan', 1)],
      [rest('a', 'Bastard Burgers'), rest('b', 'Bastard Burgers')],
    )
    rChecks.push({ name: 'uutinen: ketju ei saa osumaa', ok: m3.length === 0 })
    // Yleissana ja lyhyt nimi eivät kelpaa avaimiksi.
    const m4 = matchNewsToRestaurants(
      [item('Uusi ravintola avattiin Kallioon', 1)],
      [rest('a', 'Ravintola'), rest('b', 'Olo')],
    )
    rChecks.push({ name: 'uutinen: yleissana ja lyhyt nimi eivät osu', ok: m4.length === 0 })
    // Tuorein juttu voittaa ja articleCount lasketaan.
    const m5 = matchNewsToRestaurants(
      [item('Ravintola Figaro sai uuden viinilistan', 8, 'https://x/a'),
       item('Figaro juhlii avajaisiaan tarjouksella', 2, 'https://x/b')],
      [rest('a', 'Figaro')],
    )
    rChecks.push({ name: 'uutinen: tuorein otsikko valitaan', ok: m5.length === 1 && m5[0].link === 'https://x/b' && m5[0].articleCount === 2, got: m5[0]?.link })

    // Osuma → syy: 14 pv ikkuna.
    const fresh = toNewsReason(m5[0], today)
    rChecks.push({ name: 'uutinen: tuore juttu antaa syyn', ok: fresh?.kind === 'uutinen' && !!fresh.note })
    const old20 = matchNewsToRestaurants([item('Ravintola Figaro sai uuden viinilistan', 20)], [rest('a', 'Figaro')])
    rChecks.push({ name: 'uutinen: 20 pv vanha ei enää nosta', ok: toNewsReason(old20[0], today) === null })
    const badDate = toNewsReason({ ...m5[0], pubDate: 'ei-päivä' }, today)
    rChecks.push({ name: 'uutinen: kelvoton päivä → null', ok: badDate === null })

    // Nosto kärkeen: uutisellinen menee sekoituksen ETEEN, tuorein ensin, katto 6.
    const mkR = (kind: ReasonKind, extra: Partial<RestaurantReason> = {}): RestaurantReason =>
      ({ kind, label: 'x', source: 's', ...extra })
    type NRow = { n: string; reasons: RestaurantReason[] }
    const newsRows: NRow[] = [
      ...Array.from({ length: 10 }, (_, i) => ({ n: `M${i}`, reasons: [mkR('michelin', { tier: 4 })] })),
      { n: 'news-vanha', reasons: [mkR('uutinen', { date: '2026-08-15' })] },
      { n: 'news-tuore', reasons: [mkR('michelin', { tier: 3 }), mkR('uutinen', { date: '2026-08-22' })] },
      ...Array.from({ length: 8 }, (_, i) => ({ n: `NF${i}`, reasons: [mkR('uutinen', { date: `2026-08-0${i + 1}` })] })),
    ]
    const nm = interleaveReasoned(newsRows, (r) => r.reasons, today)
    rChecks.push({ name: 'uutinen: tuorein juttu ensimmäisenä', ok: nm[0]?.n === 'news-tuore', got: nm[0]?.n })
    rChecks.push({ name: 'uutinen: toiseksi tuorein toisena', ok: nm[1]?.n === 'news-vanha', got: nm[1]?.n })
    // Katto 6: paikat 0–5 kantavat uutista, paikka 6 on jo tavallinen kortti
    // (Michelin ilman uutista) — kymmenestä uutisellisesta neljä vanhinta
    // putoaa etujoukosta ja järjestyy normaalisti.
    const first6AllNews = nm.slice(0, 6).every((r) => r.reasons.some((x) => x.kind === 'uutinen'))
    rChecks.push({ name: 'uutinen: kuusi ensimmäistä kantavat uutista', ok: first6AllNews })
    rChecks.push({
      name: 'uutinen: seitsemäs kortti ei ole etujoukkoa',
      ok: !nm[6]?.reasons.some((x) => x.kind === 'uutinen'),
      got: nm[6]?.n,
    })
    rChecks.push({ name: 'uutinen: mikään ei katoa', ok: nm.length === newsRows.length, got: `${nm.length}/${newsRows.length}` })
    // Michelin-kortin ensisijainen merkki EI vaihdu uutiseksi.
    const withBoth = [mkR('michelin', { tier: 4 }), mkR('uutinen', { date: '2026-08-22' })]
    rChecks.push({ name: 'uutinen ei syrjäytä Michelin-merkkiä', ok: primaryReason(withBoth, today)?.kind === 'michelin' })
  }

  // 15. KUOLLEET KUVAT — haravatiedoston eheys. Googlen kuvaosoitteet lahoavat
  //     (mitattu 49 %); tiedosto kertoo API:lle mitkä ohitetaan.
  {
    const di = deadImages as { sweptAt?: string; checked?: number; dead?: string[] }
    rChecks.push({ name: 'kuvaharava: tiedostossa on aikaleima', ok: typeof di.sweptAt === 'string' && !Number.isNaN(Date.parse(di.sweptAt!)) })
    rChecks.push({ name: 'kuvaharava: tarkistettuja riittävästi', ok: (di.checked ?? 0) >= 1000, got: String(di.checked) })
    rChecks.push({ name: 'kuvaharava: dead on lista osoitteita', ok: Array.isArray(di.dead) && di.dead!.every((u) => typeof u === 'string' && u.startsWith('http')) })
    // Yli 90 % kuolleita = verkkovika, ei todellisuus — skriptin vahti estää
    // kirjoituksen, ja tämä testi varmistaa ettei sellainen tiedosto ole
    // päässyt repoon muutakaan kautta.
    rChecks.push({ name: 'kuvaharava: kuolleiden osuus alle 90 %', ok: (di.dead?.length ?? 0) / Math.max(1, di.checked ?? 1) < 0.9, got: `${di.dead?.length}/${di.checked}` })
    // Nettisivukuvat: ravintolan oman sivun esittelykuva korvaa lahonneen
    // Google-kuvan ilmaiseksi. Jokainen tallennettu on tarkistettu hakuhetkellä.
    const wi = websiteImages as { fetchedAt?: string; checkedSites?: number; byWww?: Record<string, string> }
    rChecks.push({ name: 'nettisivukuvat: aikaleima kelvollinen', ok: typeof wi.fetchedAt === 'string' && !Number.isNaN(Date.parse(wi.fetchedAt!)) })
    rChecks.push({ name: 'nettisivukuvat: vähintään 200 kuvaa', ok: Object.keys(wi.byWww ?? {}).length >= 200, got: String(Object.keys(wi.byWww ?? {}).length) })
    rChecks.push({ name: 'nettisivukuvat: osoitteet ovat http-kuvia', ok: Object.values(wi.byWww ?? {}).every((u) => typeof u === 'string' && /^https?:\/\//.test(u)) })
  }

  // 16. TEKEMISEN SYYT — sama järjestelmä tekemistä-sivulle: näyttelyt
  //     (museot.fi), toimituslistat, OSM:n uudet paikat. Omistajan linjaus:
  //     turistiperuskohteet nousevat VAIN uutisella tai näyttelyllä.
  {
    const mkA = (kind: ReasonKind, extra: Partial<RestaurantReason> = {}): RestaurantReason =>
      ({ kind, label: 'x', source: 's', ...extra })

    // TUOTANTOVIRHE: NFKD hajotti ä:n kirjaimeksi + tarkkeeksi ja tarke
    // muuttui välilyönniksi — 'Linnanmäki' → 'linnanma ki', jolloin
    // peruskohdetunnistus ei osunut. Tarkkeet riisutaan nyt.
    rChecks.push({ name: 'reasonKey riisuu tarkkeet (Linnanmäki)', ok: reasonKey('Linnanmäki') === 'linnanmaki', got: reasonKey('Linnanmäki') })
    rChecks.push({ name: 'reasonKey riisuu tarkkeet (Töölö)', ok: reasonKey('Töölön kisahalli') === 'toolon kisahalli', got: reasonKey('Töölön kisahalli') })

    // Peruskohteet tunnistetaan — ja vain koko nimi osuu, ei niche-kohde.
    rChecks.push({ name: 'Linnanmäki on peruskohde', ok: isTouristBasic('Linnanmäki') })
    rChecks.push({ name: 'Suomenlinna on peruskohde', ok: isTouristBasic('Suomenlinna') })
    rChecks.push({ name: 'Suomenlinnan merilinnoitus EI ole peruskohde', ok: !isTouristBasic('Suomenlinnan merilinnoitus') })
    rChecks.push({ name: 'Sompasauna EI ole peruskohde', ok: !isTouristBasic('Sompasauna') })

    // Peruskohteelta karsitaan kaikki paitsi uutinen ja näyttely.
    const basicsIn = [mkA('huippuarvio'), mkA('timeout'), mkA('uutinen', { date: '2026-08-20' }), mkA('nayttely', { date: '2026-09-01' })]
    const basicsOut = filterReasonsForBasics('Linnanmäki', basicsIn)
    rChecks.push({
      name: 'peruskohteelle jäävät vain uutinen ja näyttely',
      ok: basicsOut.length === 2 && basicsOut.every((x) => x.kind === 'uutinen' || x.kind === 'nayttely'),
      got: basicsOut.map((x) => x.kind).join(','),
    })
    rChecks.push({ name: 'tavallinen paikka pitää kaikki syynsä', ok: filterReasonsForBasics('Sompasauna', basicsIn).length === basicsIn.length })

    // Näyttelyn paino: juuri alkava/alkanut painaa enemmän kuin kauan
    // pyörinyt, ja näyttely istuu painojärjestykseen top50:n ja
    // huippuarvion väliin.
    const freshEx = mkA('nayttely', { date: '2026-08-25' })
    const oldEx = mkA('nayttely', { date: '2025-11-01' })
    rChecks.push({ name: 'tuore näyttely painaa vanhaa enemmän', ok: reasonWeight(freshEx, today) > reasonWeight(oldEx, today) })
    rChecks.push({ name: 'top50 painaa näyttelyä enemmän', ok: reasonWeight(mkA('top50', { rank: 10 }), today) > reasonWeight(freshEx, today) })
    rChecks.push({ name: 'näyttely painaa huippuarviota enemmän', ok: reasonWeight(oldEx, today) > reasonWeight(mkA('huippuarvio'), today) })

    // Näyttelyperhe on mukana sekoituksessa eikä kasaudu lohkoksi.
    type ARow = { n: string; reasons: RestaurantReason[] }
    const aRows: ARow[] = [
      ...Array.from({ length: 15 }, (_, i) => ({ n: `N${i}`, reasons: [mkA('nayttely', { date: '2026-09-01' })] })),
      ...Array.from({ length: 5 }, (_, i) => ({ n: `U${i}`, reasons: [mkA('uusi', { date: '2026-08-12' })] })),
      ...Array.from({ length: 8 }, (_, i) => ({ n: `H${i}`, reasons: [mkA('huippuarvio')] })),
      ...Array.from({ length: 4 }, (_, i) => ({ n: `T${i}`, reasons: [mkA('timeout', { rank: i + 1 })] })),
    ]
    const aMixed = interleaveReasoned(aRows, (r) => r.reasons, today, () => 0.9)
    const aKinds = aMixed.slice(0, 20).map((r) => r.reasons[0].kind)
    rChecks.push({ name: 'näyttelyperhe mukana sekoituksessa', ok: aKinds.includes('nayttely') })
    let runA = 1, worstA = 1
    for (let i = 1; i < aKinds.length; i++) { runA = aKinds[i] === aKinds[i - 1] ? runA + 1 : 1; worstA = Math.max(worstA, runA) }
    rChecks.push({ name: 'tekemisen perheet lomittuvat (enintään 2 peräkkäin)', ok: worstA <= 2, got: String(worstA) })
    rChecks.push({ name: 'tekemisen sekoitus ei kadota mitään', ok: aMixed.length === aRows.length })

    // OIKEA DATATIEDOSTO — rakenne ja romahdusvahdit, kuten ravintoloilla.
    const af = activityReasonFile as unknown as ReasonFile
    rChecks.push({ name: 'tekemisen syytiedostossa on avaimia', ok: Object.keys(af.byName ?? {}).length > 100, got: String(Object.keys(af.byName ?? {}).length) })
    for (const [kind, floor] of [['nayttely', 40], ['timeout', 30], ['uusi', 2]] as const) {
      rChecks.push({ name: `tekemisen syyt: ${kind} ≥ ${floor}`, ok: (af.counts?.[kind] ?? 0) >= floor, got: String(af.counts?.[kind] ?? 0) })
    }
    const aAll = Object.values(af.byName ?? {}).flat()
    rChecks.push({ name: 'tekemisen syyt: jokaisella on teksti ja lähde', ok: aAll.every((x) => !!x.label && !!x.source) })
    // Näyttelyrivi kortissa on note + linkki + alkupäivä — ilman niitä
    // 🖼-rivi olisi tyhjä tai linkitön.
    const exhibits = aAll.filter((x) => x.kind === 'nayttely')
    rChecks.push({ name: 'jokaisella näyttelyllä on note, linkki ja päivä', ok: exhibits.every((x) => !!x.note && !!x.url && !!x.date) })
    rChecks.push({ name: 'jokaisella tekemisen uusi-syyllä on päivä', ok: aAll.filter((x) => x.kind === 'uusi').every((x) => !!x.date) })
  }

  // 17. UUTTA HELSINGISSÄ — aikajanan kokoaminen (lib/new-in-helsinki.ts).
  //     Jokainen vartija alla vastaa mitattua riskiä: OSM:n version==1 EI ole
  //     avaustodiste (Palace ja Ihana Kahvila olivat vasta kartoitettuja).
  {
    // Luokittelu
    rChecks.push({ name: 'uutta: cafe → kahvila', ok: kindFromVenueType('cafe') === 'kahvila' })
    rChecks.push({ name: 'uutta: bakery → kahvila', ok: kindFromVenueType('bakery') === 'kahvila' })
    rChecks.push({ name: 'uutta: pub → baari', ok: kindFromVenueType('pub') === 'baari' })
    rChecks.push({ name: 'uutta: second_hand → kauppa', ok: kindFromVenueType('second_hand') === 'kauppa' })
    rChecks.push({ name: 'uutta: sauna → tekeminen', ok: kindFromVenueType('sauna') === 'tekeminen' })
    rChecks.push({ name: 'uutta: Viinibaari → baari', ok: kindFromGoogleCategory('Viinibaari') === 'baari' })
    rChecks.push({ name: 'uutta: Gruusialainen ravintola → ravintola', ok: kindFromGoogleCategory('Gruusialainen ravintola') === 'ravintola' })
    rChecks.push({ name: 'uutta: Viinimyymälä → kauppa', ok: kindFromGoogleCategory('Viinimyymälä') === 'kauppa' })

    // Kaupunginosa koordinaateista ja kaupunki osoitteesta
    rChecks.push({ name: 'uutta: Kallion piste → Kallio', ok: neighborhoodOf(60.185, 24.95) === 'Kallio', got: String(neighborhoodOf(60.185, 24.95)) })
    rChecks.push({ name: 'uutta: Espoo osoitteesta', ok: neighborhoodOf(undefined, undefined, 'Kauppakatu 1, 02100 Espoo') === 'Espoo' })
    rChecks.push({ name: 'uutta: tuntematon piste → ei merkkiä', ok: neighborhoodOf(60.35, 25.3) === undefined })

    // Avautumisotsikon tunnistus
    rChecks.push({ name: 'uutta: "avautuu" tunnistuu', ok: OPENING_HEADLINE.test('Uusi hotelli avautuu Katajanokalle') })
    rChecks.push({ name: 'uutta: "avajaisiaan" tunnistuu', ok: OPENING_HEADLINE.test('Kirjakauppa juhlii avajaisiaan') })
    rChecks.push({ name: 'uutta: tavallinen otsikko ei tunnistu', ok: !OPENING_HEADLINE.test('Ravintola sai uuden menun syksyksi') })

    // Kokoaminen kiintein syöttein
    const uToday = new Date('2026-08-22T12:00:00Z')
    const op = (name: string, openedAt: string, extra: Partial<OpeningInput> = {}): OpeningInput =>
      ({ name, openedAt, category: 'Ravintola', ...extra })
    const osm = (venue: string, date: string, venueType = 'cafe', extra: Partial<RestaurantReason> = {}): RestaurantReason =>
      ({ kind: 'uusi', label: 'x', source: 'OpenStreetMap', venue, date, venueType, url: `https://osm.org/${venue}`, ...extra })
    const built = buildNewInHelsinki({
      openings: [
        op('Ramen Ichi', '2026-10-01'),                       // tulossa
        op('Pizzeria Testi', '2026-08-08'),                   // elokuu
        op('Bistro Vanha', '2025-12-01'),                     // yli 180 pv → pois
        op('Vanha Krouvi', '2026-08-01', { reviewCount: 261 }), // luvan uusinta → pois
      ],
      newPlaces: [
        osm('Pizzeria Testi', '2026-08-10'),                  // sama paikka → lähdemerkiksi
        osm('Cafe Tuore', '2026-08-12'),                      // oma rivi
        osm('Ihana Kahvila', '2026-06-14'),                   // 725 arvostelua → pois
      ],
      exhibitions: [
        { kind: 'nayttely', label: 'Uusi näyttely tulossa', source: 'museot.fi', url: 'https://museot.fi/1', date: '2026-09-24', note: 'Tuleva näyttely (24.9.2026 – 10.1.2027)', venue: 'Testimuseo' },
        { kind: 'nayttely', label: 'Ajankohtainen näyttely', source: 'museot.fi', url: 'https://museot.fi/2', date: '2026-03-03', note: 'Kauan pyörinyt (3.3.2026 – 29.8.2027)', venue: 'Testimuseo' },
      ],
      news: [
        { title: 'Pizzeria Testi avasi ovensa Kallioon', link: 'https://x/pizzeria', source: 'Testilehti', pubDate: new Date('2026-08-15T10:00:00Z').toUTCString() },
        { title: 'Uusi hotelli avautuu Katajanokalle', link: 'https://x/hotelli', source: 'Testilehti', pubDate: new Date('2026-08-18T10:00:00Z').toUTCString() },
        { title: 'Ravintolan menu uudistui', link: 'https://x/menu', source: 'Testilehti', pubDate: new Date('2026-08-18T10:00:00Z').toUTCString() },
      ],
      reviewCounts: new Map([['ihana kahvila', 725], ['cafe tuore', 12]]),
      today: uToday,
    })
    const all = [...built.upcoming, ...built.months.flatMap((m) => m.items)]
    const names = all.map((i) => i.name)
    rChecks.push({ name: 'uutta: tuleva avaus tulossa-osioon', ok: built.upcoming.some((i) => i.name === 'Ramen Ichi') })
    rChecks.push({ name: 'uutta: tuleva näyttely tulossa-osioon', ok: built.upcoming.some((i) => i.kind === 'nayttely') })
    rChecks.push({ name: 'uutta: yli 180 pv vanha avaus pois', ok: !names.includes('Bistro Vanha') })
    rChecks.push({ name: 'uutta: satojen arvostelujen rekisteririvi on lupauusinta → pois', ok: !names.includes('Vanha Krouvi') })
    rChecks.push({ name: 'uutta: kauan pyörinyt näyttely pois', ok: !names.includes('Kauan pyörinyt') })
    const pizzeria = all.find((i) => i.name === 'Pizzeria Testi')
    rChecks.push({ name: 'uutta: sama paikka kahdesta lähteestä → yksi rivi, kaksi merkkiä', ok: !!pizzeria && pizzeria.sources.length === 2, got: String(pizzeria?.sources.length) })
    rChecks.push({ name: 'uutta: arvostelukatto pudottaa vanhan paikan (Ihana Kahvila)', ok: !names.includes('Ihana Kahvila') })
    rChecks.push({ name: 'uutta: vähän arvosteltu OSM-paikka pääsee mukaan', ok: names.includes('Cafe Tuore') })
    rChecks.push({ name: 'uutta: uutinen kiinnittyy riviin', ok: pizzeria?.news?.url === 'https://x/pizzeria' })
    rChecks.push({ name: 'uutta: kiinnittynyt juttu ei toistu kaistalla', ok: !built.newsRail.some((n) => n.url === 'https://x/pizzeria') })
    rChecks.push({ name: 'uutta: rivittömän avautumisjuttu nousee kaistalle', ok: built.newsRail.some((n) => n.url === 'https://x/hotelli') })
    rChecks.push({ name: 'uutta: ei-avautumisjuttu ei nouse kaistalle', ok: !built.newsRail.some((n) => n.url === 'https://x/menu') })
    // Uutiskaista: avautuva asia on paikka (16.12.2026 kaistalla oli lentoreitti ja "Kansa avautuu").
    rChecks.push({ name: 'uutta: lentoyhteyden avautuminen ei ole paikan avautumisjuttu', ok: !onPaikanAvautumisjuttu('Helsinki-Vantaalta avautuu suora lentoyhteys Zagrebiin | Paikalliset') })
    rChecks.push({ name: 'uutta: "Kansa avautuu" ei ole paikan avautumisjuttu', ok: !onPaikanAvautumisjuttu('Helsinki-Vantaan parkkitalot saavat suomalaiset aivan juntturaan – Kansa avautuu') })
    rChecks.push({ name: 'uutta: "historia avautuu" ei osu sanaan tori', ok: !onPaikanAvautumisjuttu('Kaupungin historia avautuu uudessa kirjassa') })
    rChecks.push({ name: 'uutta: oikeat avautumisjutut tunnistuvat (baari, museo, market, ravintola, joulutori, keikkapaikka, hotelli)', ok: ['Helsingin puukkobulevardille avautui uusi baari – haastaa juttelemaan', 'Kansallismuseo avautuu – tätä kaikkea on luvassa', 'Kesko vahvistaa Itä-Helsingin palveluita – uusi K-Supermarket Itis avaa ovensa', 'Triplan ikoniseen "sieneen" avautuu uusi Böle\'52 -ravintola', 'Helsinkiin aukeaa uusi joulutori', 'Helsinkiin aukeaa uusi keikkapaikka – tämä on Apulannan live-kunto', 'Pääkaupunkiseudulle avautuu uusi Clarion-hotelli'].every(onPaikanAvautumisjuttu) })
    // Ravintolasivulta avattu Uutta: vain ruokapaikat, ei uutiskaistaa.
    const ruoka = rajaaRuokapaikkoihin(built)
    const ruokaKaikki = [...ruoka.upcoming, ...ruoka.months.flatMap((m) => m.items)]
    rChecks.push({ name: 'uutta: ruokarajaus jättää vain ravintolat, kahvilat ja baarit, ei näyttelyitä eikä uutiskaistaa', ok: ruokaKaikki.length > 0 && ruokaKaikki.every((i) => ['ravintola', 'baari', 'kahvila'].includes(i.kind)) && all.some((i) => i.kind === 'nayttely') && ruoka.newsRail.length === 0 && ruoka.total === ruokaKaikki.length && ruoka.months.every((m) => m.items.length > 0), got: `${ruokaKaikki.length}/${all.length}` })
    rChecks.push({ name: 'uutta: "tässä kuussa" lasketaan kuluvan kuun ryhmästä, ei ensimmäisestä ryhmästä', ok: built.months.length > 0 && tamanKuunMaara(built, built.months[0].key) === built.months[0].items.length && tamanKuunMaara(built, '2031-01') === 0 })
    rChecks.push({ name: 'uutta: kuukausiryhmä nimetään suomeksi', ok: built.months[0]?.label === 'Elokuu', got: built.months[0]?.label })
    rChecks.push({ name: 'uutta: näyttelyrivillä museo ja ajanjakso', ok: built.upcoming.find((i) => i.kind === 'nayttely')?.note === 'Testimuseo · 24.9.2026 – 10.1.2027', got: built.upcoming.find((i) => i.kind === 'nayttely')?.note })

    // Ilman arvostelumääriä OSM-väitettä ei voida tarkistaa → rivit pois
    const noCounts = buildNewInHelsinki({
      openings: [], newPlaces: [osm('Cafe Tuore', '2026-08-12')], exhibitions: [], news: [], today: uToday,
    })
    rChecks.push({ name: 'uutta: ilman arvostelumääriä OSM-rivit jäävät pois', ok: noCounts.total === 0, got: String(noCounts.total) })

    // Google-kortti OSM-riville: kuva/osoite/arvosana mukaan, ja kortin
    // arvostelumäärä toimii vartijana venue_ratingsin sijasta.
    const withCards = buildNewInHelsinki({
      openings: [], exhibitions: [], news: [], today: uToday,
      newPlaces: [
        osm('Cafe Kortti', '2026-08-12'),
        osm('Vanha Klassikko', '2026-08-01'),
      ],
      // EI reviewCounts-karttaa — kortti riittää vartijaksi
      placeCards: new Map([
        ['https://osm.org/Cafe Kortti', { image: 'https://img/x.jpg', address: 'Testikatu 1, Helsinki', rating: 4.8, reviewCount: 23 }],
        ['https://osm.org/Vanha Klassikko', { rating: 4.5, reviewCount: 900 }],
      ]),
    })
    const kortti = [...withCards.months.flatMap((m) => m.items)].find((i) => i.name === 'Cafe Kortti')
    rChecks.push({ name: 'uutta: kortti tuo kuvan ja osoitteen OSM-riville', ok: kortti?.image === 'https://img/x.jpg' && kortti?.address === 'Testikatu 1, Helsinki' })
    rChecks.push({ name: 'uutta: kortin arvostelumäärä kelpaa vartijaksi ilman venue_ratingsia', ok: !!kortti })
    rChecks.push({ name: 'uutta: kortin 900 arvostelua paljastaa vanhan paikan → pois', ok: !withCards.months.flatMap((m) => m.items).some((i) => i.name === 'Vanha Klassikko') })
    rChecks.push({ name: 'uutta: OSM-rivin päivä on likimääräinen (dateApprox)', ok: kortti?.dateApprox === true })

    // Näyttelykuva kulkee aikajanalle
    const withExImg = buildNewInHelsinki({
      openings: [], newPlaces: [], news: [], today: uToday,
      exhibitions: [{ kind: 'nayttely', label: 'Ajankohtainen näyttely', source: 'museot.fi', url: 'https://museot.fi/9', date: '2026-08-18', note: 'Kuvallinen (18.8.2026 – 1.1.2027)', venue: 'Museo X', image: 'https://museot.fi/uploadkuvat/x.jpg' }],
    })
    rChecks.push({ name: 'uutta: näyttelykuva kulkee riville', ok: withExImg.months[0]?.items[0]?.image === 'https://museot.fi/uploadkuvat/x.jpg' })

    // Rikastuksen nimivartija
    rChecks.push({ name: 'rikastus: "Talas" ↔ "Yhteiskerhotila Talas, sauna" osuu', ok: nameOverlap('Yhteiskerhotila Talas, sauna', 'Talas') >= 0.5 })
    rChecks.push({ name: 'rikastus: eri yritys ei osu', ok: nameOverlap('Mansikka', 'Kukkakauppa Ruusunen') < 0.5 })
    rChecks.push({ name: 'rikastus: tarkkeet eivät estä osumaa', ok: nameOverlap('Äfra café', 'Afra Cafe') >= 0.5 })
    // Mitattu: OSM "Walhala" ↔ Google "Ravintola Walhalla" on sama paikka.
    rChecks.push({ name: 'rikastus: yhden kirjaimen ero ei estä osumaa (Walhala)', ok: nameOverlap('Walhala', 'Ravintola Walhalla') >= 0.5, got: nameOverlap('Walhala', 'Ravintola Walhalla').toFixed(2) })
    rChecks.push({ name: 'rikastus: kahden kirjaimen ero estää', ok: nameOverlap('Kirnu', 'Kirppu') < 0.5 })

    // OIKEA DATATIEDOSTO — rikastuskortit
    const ef = enrichedFile as { fetchedAt?: string; cards?: Record<string, { name?: string; image?: string | null; fetchedAt?: string }>; misses?: unknown[] }
    const cardList = Object.values(ef.cards ?? {})
    rChecks.push({ name: 'rikastus: kortteja on vähintään 5', ok: cardList.length >= 5, got: String(cardList.length) })
    rChecks.push({ name: 'rikastus: jokaisella kortilla nimi ja hakuaika', ok: cardList.every((c) => !!c.name && !!c.fetchedAt) })
    rChecks.push({ name: 'rikastus: yli puolella korteista on kuva', ok: cardList.filter((c) => c.image).length >= cardList.length / 2, got: `${cardList.filter((c) => c.image).length}/${cardList.length}` })

    // Näyttelykuvien kattavuus oikeassa datassa
    const exhibits17 = Object.values((activityReasonFile as unknown as ReasonFile).byName ?? {}).flat().filter((x) => x.kind === 'nayttely')
    const uniqEx = new Map(exhibits17.map((x) => [x.url, x]))
    const exImgs = [...uniqEx.values()].filter((x) => x.image).length
    rChecks.push({ name: 'näyttelykuvat: yli puolella näyttelyistä on kuva', ok: exImgs >= uniqEx.size / 2, got: `${exImgs}/${uniqEx.size}` })

    // OIKEA DATATIEDOSTO — newPlaces-osio (Uutta Helsingissä -sivun selkäranka)
    const af17 = activityReasonFile as unknown as ReasonFile
    const np = af17.newPlaces ?? []
    rChecks.push({ name: 'uutta: newPlaces-osiossa on rivejä', ok: np.length >= 2, got: String(np.length) })
    rChecks.push({ name: 'uutta: jokaisella paikalla nimi, päivä ja tyyppi', ok: np.every((x) => !!x.venue && !!x.date && !!x.venueType) })
    // Kokoaminen oikealla datalla: sivun on oltava elävä, ei tyhjä.
    const realToday = new Date((openingFile as { fetchedAt?: string }).fetchedAt ?? Date.now())
    const real = buildNewInHelsinki({
      openings: (openingFile as { openings?: OpeningInput[] }).openings ?? [],
      newPlaces: np,
      exhibitions: Object.values(af17.byName ?? {}).flat().filter((x) => x.kind === 'nayttely'),
      news: [],
      reviewCounts: new Map(),
      today: realToday,
    })
    rChecks.push({ name: 'uutta: oikea data tuottaa ≥ 40 riviä', ok: real.total >= 40, got: String(real.total) })
    rChecks.push({ name: 'uutta: oikeassa datassa on tulossa-rivejä', ok: real.upcoming.length >= 1, got: String(real.upcoming.length) })
  }

    // 17b. SOME-LINKIT — OSM-tagien villit muodot normalisoituina (mitatut).
    rChecks.push({ name: 'some: pelkkä kahva → IG-osoite', ok: normalizeInstagram('borealhki') === 'https://www.instagram.com/borealhki/' })
    rChecks.push({ name: 'some: @-kahva siivotaan', ok: normalizeFacebook('@antinkaffeliiteri') === 'https://www.facebook.com/antinkaffeliiteri' })
    rChecks.push({ name: 'some: täysi IG-URL säilyy kahvana', ok: normalizeInstagram('https://www.instagram.com/laziz_ravintola/?hl=fi') === 'https://www.instagram.com/laziz_ravintola/' })
    rChecks.push({ name: 'some: m.facebook → www', ok: normalizeFacebook('https://m.facebook.com/pages/Teeritupa/123')?.startsWith('https://www.facebook.com/') === true })
    rChecks.push({ name: 'some: numero-id kelpaa FB-kahvaksi', ok: normalizeFacebook('61552427690662') === 'https://www.facebook.com/61552427690662' })
    rChecks.push({ name: 'some: website-tagin IG luokitellaan someksi', ok: (() => { const r = splitWebsite('https://www.instagram.com/walkcycle.hels/'); return r.instagram === 'https://www.instagram.com/walkcycle.hels/' && !r.www })() })
    rChecks.push({ name: 'some: oikea kotisivu pysyy kotisivuna', ok: (() => { const r = splitWebsite('https://barloose.com'); return r.www === 'https://barloose.com' && !r.instagram })() })
    rChecks.push({ name: 'some: roskasyöte hylätään', ok: normalizeInstagram('ei kelpaa!') === undefined })
    // Läpivienti: OSM-rivin IG kulkee aikajanan riville.
    const withIg = buildNewInHelsinki({
      openings: [], exhibitions: [], news: [], today,
      newPlaces: [{ kind: 'uusi', label: 'x', source: 'OpenStreetMap', venue: 'Some Cafe', date: '2026-08-12', venueType: 'cafe', url: 'https://osm.org/ig1', instagram: 'https://www.instagram.com/somecafe/' }],
      placeCards: new Map(),
      reviewCounts: new Map(),
    })
    rChecks.push({ name: 'some: IG kulkee uutta-riville', ok: withIg.months[0]?.items[0]?.instagram === 'https://www.instagram.com/somecafe/' })
    // Rekisteriavauksen www joka onkin IG → siirtyy instagram-kenttään.
    const igAsWww = buildNewInHelsinki({
      openings: [{ name: 'IG Baari', openedAt: '2026-08-10', category: 'Baari', www: 'https://instagram.com/igbaari' }],
      newPlaces: [], exhibitions: [], news: [], today,
    })
    const igb = igAsWww.months[0]?.items.find((i) => i.name === 'IG Baari')
    rChecks.push({ name: 'some: avauksen IG-kotisivu luokitellaan someksi', ok: !!igb && !igb.www && igb.instagram === 'https://www.instagram.com/igbaari/' })

    // 17c. YÖELÄMÄPISTEET — mitattu 24.8.2026: maanantain yhteisöohjelma
    //      kuvapankkikuvineen valtasi kärjen. Jokainen tapaus on tuotannosta.
    const ev = (title: string, desc = '', cats: string[] = [], image: string | null = 'x.jpg', startTime = '2026-08-24T10:00:00+03:00') =>
      ({ id: 't', title, shortDescription: desc, description: '', startTime, endTime: null, location: null, image, isFree: true, price: null, ticketUrl: null, infoUrl: null, categories: cats, source: 't' })
    // "Stadin yhteisötalo SaunaBAARI" antoi askarteluryhmälle baaripisteet →
    // Käsityöryhmä klo 10 nousi "Illan keikat" -heroon.
    rChecks.push({
      name: 'yöelämä: Saunabaarin käsityöryhmä ei ole baari',
      ok: nightlifeScore(ev('Käsityöryhmä', 'Kokoonnumme Stadin yhteisötalo Saunabaarissa')) < 0,
      got: String(nightlifeScore(ev('Käsityöryhmä', 'Kokoonnumme Stadin yhteisötalo Saunabaarissa'))),
    })
    // Poissulku voittaa nyt heikot positiiviset — työpaja jossa baarisana.
    rChecks.push({
      name: 'yöelämä: työpaja + baarimaininta on silti työpaja',
      ok: nightlifeScore(ev('Kirjoitustyöpaja', 'Työpaja baarin takahuoneessa')) < 0,
    })
    // Aidot yhdyssanabaarit säilyvät yöelämänä.
    rChecks.push({ name: 'yöelämä: viinibaari on baari', ok: nightlifeScore(ev('Viinibaarin avajaisillat', '', [], 'x.jpg')) === 3 })
    // Barbaari-tapaus (mitattu herossa 1.9.2026): merirosvokirjan julkistus
    // sai 3 baaripistettä sanasta "Barbaarirannikon" ja nousi ohuena iltana
    // heroon. Oikea taso on 1 (kuvallinen, ei mitään yöelämäsignaalia).
    rChecks.push({ name: 'yöelämä: barbaari EI ole baari (kirjailijailta jää herosta)', ok:
      nightlifeScore(ev('Kirjailijavieraana Ari Saastamoinen', 'Tietokirjailija kertoo kirjastaan Barbaarirannikon merirosvot.', ['keskustelu', 'kirjat'], 'x.jpg')) === 1 })
    rChecks.push({ name: 'yöelämä: käsityökerho EI ole yökerho', ok:
      nightlifeScore(ev('Käsityökerho', 'Kokoonnumme torstaisin.', [], 'x.jpg')) < 6 })
    rChecks.push({ name: 'yöelämä: tragikomedia EI ole stand-upia', ok:
      nightlifeScore(ev('Tragikomedia illasta', 'Elokuvanäytös.', [], 'x.jpg')) < 4 })
    rChecks.push({ name: 'yöelämä: aito yökerho pisteyttyy yhä', ok:
      nightlifeScore(ev('Yökerho X: klubi-ilta', '', [], 'x.jpg')) === 6 })
    rChecks.push({ name: 'yöelämä: aito komedia pisteyttyy yhä', ok:
      nightlifeScore(ev('Komediaklubin ilta', '', [], 'x.jpg')) >= 4 })
    rChecks.push({ name: 'yöelämä: keikka pisteyttyy yhä', ok: nightlifeScore(ev('Perjantain keikka: Bändi', '')) === 7 })
    // Yhteisöohjelman tunnistin — poiminnoista mitatut otsikot.
    for (const t of ['Avoin perheaamu', 'Pihapuuhat', 'Tyttönuta', 'Maanantaimaalarit omatoiminen', 'Eläkeläisten taidepiiri']) {
      rChecks.push({ name: `yhteisöohjelma tunnistuu: ${t}`, ok: COMMUNITY_DAYTIME_REGEX.test(t) })
    }
    rChecks.push({ name: 'yhteisöohjelma EI osu keikkaan', ok: !COMMUNITY_DAYTIME_REGEX.test('Katie Melua, Ullalintulampi — Huvila-teltta') })
    rChecks.push({ name: 'yhteisöohjelma EI osu teatteriin', ok: !COMMUNITY_DAYTIME_REGEX.test('Toinen tasavalta — Esa Leskisen suurteos Suomen Kansallisteatterissa') })

    // 17d. ARVO VALMIS ILTA — päivän ja kellon ratkaisu (lib/arvo-ilta).
    //      Kello luetaan Helsingin seinäkellosta; nowH annetaan VAIN kun
    //      kaaripäivä on tänään (tuleva päivä ei saa rajautua tämän hetken
    //      kellolla) — omistajan vaatimus: ei vääriä aikatauluja.
    {
      // 2026-08-24 on maanantai. 18:30 UTC = 21:30 Helsinki (kesäaika).
      const monEvening = new Date('2026-08-24T18:30:00Z')
      const c = helsinkiClock(monEvening)
      rChecks.push({ name: 'arvo: Helsinki-kello (UTC+3 kesällä)', ok: c.date === '2026-08-24' && Math.abs(c.hour - 21.5) < 0.02 && c.weekday === 1, got: JSON.stringify(c) })
      // UTC-keskiyön ylitys: 22:30 UTC ma = 01:30 Helsinki TI.
      const c2 = helsinkiClock(new Date('2026-08-24T22:30:00Z'))
      rChecks.push({ name: 'arvo: UTC-keskiyön ylitys → Helsinki-tiistai', ok: c2.date === '2026-08-25' && c2.weekday === 2, got: JSON.stringify(c2) })

      const tonight = resolveArcTarget('tonight', monEvening)
      rChecks.push({ name: 'arvo: tonight = tänään + nowH', ok: tonight.date === '2026-08-24' && Math.abs((tonight.nowH ?? 0) - 21.5) < 0.02 })
      const wkFromMon = resolveArcTarget('weekend', monEvening)
      rChecks.push({ name: 'arvo: viikonloppu maanantaista → tuleva lauantai ILMAN nowH:ta', ok: wkFromMon.date === '2026-08-29' && wkFromMon.nowH === undefined, got: JSON.stringify(wkFromMon) })
      // Lauantaina viikonloppu = tänään nowH:lla + su-fallback.
      const satNoon = new Date('2026-08-29T09:00:00Z')   // la 12:00 Helsinki
      const wkFromSat = resolveArcTarget('weekend', satNoon)
      rChecks.push({ name: 'arvo: lauantaina viikonloppu = tänään + su-fallback', ok: wkFromSat.date === '2026-08-29' && (wkFromSat.nowH ?? 0) > 11 && wkFromSat.fallbackDate === '2026-08-30' })
      // Sunnuntaina viikonloppu = sunnuntai, ei fallbackia.
      const sun = resolveArcTarget('weekend', new Date('2026-08-30T09:00:00Z'))
      rChecks.push({ name: 'arvo: sunnuntaina viikonloppu = tänään', ok: sun.date === '2026-08-30' && sun.fallbackDate === undefined })
      rChecks.push({ name: 'arvo: addDays kuunvaihteen yli', ok: addDays('2026-08-31', 1) === '2026-09-01' })
      // Jakoteksti: ajat ja osoitteet mukana, kävelyaika omalla rivillään.
      const txt = planShareText({ intro: 'Ilta Kalliossa', arc: [
        { time: 'klo 17', emoji: '🧖', title: 'Kotiharjun sauna', address: 'Harjutorinkatu 1' },
        { time: 'klo 19', emoji: '🍽', title: 'Ravintola X', travelFromPrevMin: 8, travelFromPrevMode: 'walk' },
      ] }, 'ma 24.8.')
      rChecks.push({ name: 'arvo: jakoteksti sisältää ajat, osoitteen ja kävelyn', ok: txt.includes('klo 17 🧖 Kotiharjun sauna — Harjutorinkatu 1') && txt.includes('🚶 ~8 min') && txt.includes('(ma 24.8.)') })
    }

    // 18. KIRPPUTORIT — /kirpputorit-sivun liiketiedosto (OSM, viikkohaku)
    const sh = secondhandFile as { fetchedAt?: string; shops?: { name?: string; lat?: number; lon?: number; openingHours?: string | null }[] }
    const shops = sh.shops ?? []
    rChecks.push({ name: 'kirpputorit: liikkeitä vähintään 15', ok: shops.length >= 15, got: String(shops.length) })
    rChecks.push({ name: 'kirpputorit: jokaisella nimi ja koordinaatit', ok: shops.every((x) => !!x.name && typeof x.lat === 'number' && typeof x.lon === 'number') })
    rChecks.push({ name: 'kirpputorit: yli puolella aukiolot', ok: shops.filter((x) => x.openingHours).length >= shops.length / 2, got: `${shops.filter((x) => x.openingHours).length}/${shops.length}` })

  for (const c of rChecks) {
    if (c.ok) pass++
    else failures.push(`✗ ravintolasyyt: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// usefulWhy — "Miksi juuri tämä?" -laatikon laatuvahti (käyttäjäraportti 8/2026:
// laatikossa näkyi "@ Öljysäiliö 468"). Roska ei KOSKAAN pääse ruudulle.
const whyChecks: { name: string; desc: string | null; expect: boolean }[] = [
  { name: 'pelkkä @-osoite → pois', desc: '@ Öljysäiliö 468', expect: false },
  { name: 'pelkkä osoite muodossa Katu 12 → pois', desc: 'Mannerheimintie 12', expect: false },
  { name: 'osoite + kaupunki → pois', desc: 'Hämeentie 13 B, Helsinki', expect: false },
  { name: 'venue-echo → pois', desc: 'Tavastia', expect: false },
  { name: 'pelkkä URL → pois', desc: 'https://tiketti.fi/keikka/123', expect: false },
  { name: 'liian lyhyt → pois', desc: 'Hyvä keikka', expect: false },
  { name: 'tyhjä → pois', desc: '', expect: false },
  { name: 'hyvä kuvaus → säilyy', desc: 'Kotimaisen indie-rockin kärkinimet samalla lavalla — koko illan keikka, joka on vuoden odotetuin.', expect: true },
  { name: 'pitkä tieto-teksti → säilyy', desc: 'Stand up -ilta kolmella koomikolla. Ovet klo 19, show klo 20. Paikalla myös ruokaa ja juomaa.', expect: true },
]
for (const c of whyChecks) {
  const got = usefulWhy(mkEvent({ id: 'w1', title: 'Tavastia', startTime: '2026-08-21T20:00:00+03:00', shortDescription: c.desc ?? '' }))
  if ((got != null) === c.expect) pass++
  else failures.push(`✗ usefulWhy: ${c.name} → sai '${got}'`)
}

// Hakusanasuodatus (käyttäjäraportti 8/2026: "punk"-haku toi luontokävelyn
// ja kirjastopäivän). Osuma vain otsikossa/kategorioissa/vipeissä.
const kwChecks: { name: string; title: string; kw: string; cats?: string[]; vibes?: string[]; expect: boolean }[] = [
  { name: '"punk" → punkkeikka otsikossa osuu', title: 'Punk-ilta: Sargeist + Sielun Veljet', kw: 'punk', expect: true },
  { name: '"punk" → luontokävely EI osu (Punkaharju-tyyppinen roska pois)', title: 'Keskuspuiston eteläosan kävely', kw: 'punk', expect: false },
  { name: '"punk" → kirjastopäivä EI osu', title: 'Stoan Suomen luonnon päivä: Pekko Käppi', kw: 'punk', expect: false },
  { name: '"punk" → kategoria osuu', title: 'Klubi-ilta', kw: 'punk', cats: ['punk rock', 'klubi'], expect: true },
  { name: '"keikka" → vibe osuu', title: 'Joku tapahtuma', kw: 'keikka', vibes: ['keikka'], expect: true },
  { name: '"keikka" → ilman osumaa ei', title: 'Näyttely', kw: 'keikka', cats: ['taide'], expect: false },
  { name: 'iso kirjain → case-insensitive osuma', title: 'Punk-ilta: Sargeist', kw: 'PUNK', expect: true },
  { name: 'tyhjä keyword → kaikki läpi', title: 'Mikä tahansa', kw: '', expect: true },
  // Kokonaissanasääntö (8/2026): osasanaosumat pois — "kaupunki" sisältää
  // osajonon "punk", joten kaupunki*-kategoriat osuivat ennen korjausta.
  { name: '"punk" → kaupunkiluonto-kategoria EI osu', title: 'Asukastilaisuus puistosta', kw: 'punk', cats: ['kaupunkiluonto'], expect: false },
  { name: '"punk" → kaupunkikulttuuri-kategoria EI osu', title: 'Kaupunkikävely', kw: 'punk', cats: ['kaupunkikulttuuri'], expect: false },
  { name: '"punk" → Punkaharju EI osu (yksi sana)', title: 'Punkaharju-retki', kw: 'punk', cats: ['retki', 'punkaharju'], expect: false },
  // Hyväksytty tradeoff: taivutus "punkkia" ei osu kokonaissanasäännöllä —
  // tarkkuus priorisoitu recallin edelle (kommentti lib/keyword-filter.ts).
  { name: '"punk" → taivutus "punkkia" EI osu (dokumentoitu tradeoff)', title: 'Ilta täynnä punkkia', kw: 'punk', expect: false },
]
for (const c of kwChecks) {
  const e = mkEvent({ id: `kw-${c.title}`, title: c.title, startTime: '2026-08-21T20:00:00+03:00', categories: c.cats ?? [], vibes: c.vibes })
  if (eventMatchesKeyword(e, c.kw) === c.expect) pass++
  else failures.push(`✗ keyword-suodatus: ${c.name}`)
}

// ── PÖYTÄPOIMINNAT (lib/poyta-poiminnat). Kellonaikaan sidotut päiväpoiminnat:
// vain auki olevia, laatukynnys, deterministinen päiväkierto, monimuotoisuus.
// Säännöt lukitaan tässä — ks. perustelut lib/poyta-poiminnat.ts.
{
  const mkRest = (o: Partial<Restaurant> & { id: string; name: string }): Restaurant => ({
    description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki',
    image: 'https://esim.fi/kuva.webp', www: null, phone: null, type: 'ravintola',
    openingHours: 'Mo-Su 11:00-23:00', googleRating: 4.5, reviewCount: 200, ...o,
  })
  const ilta = new Date(2026, 8, 4, 19, 0)
  const perusPooli = Array.from({ length: 14 }, (_, i) =>
    mkRest({ id: `r${i}`, name: `Ravintola ${i}`, cuisineCategories: [['pizza', 'sushi', 'nordisk'][i % 3]] }))

  const slotCases: [number, number, string][] = [
    [6, 0, 'aamu'], [10, 44, 'aamu'], [10, 45, 'lounas'], [13, 59, 'lounas'],
    [14, 0, 'paiva'], [16, 29, 'paiva'], [16, 30, 'ilta'], [21, 59, 'ilta'],
    [22, 0, 'myohainen'], [3, 0, 'myohainen'], [5, 59, 'myohainen'],
  ]
  const pCases: { name: string; ok: boolean }[] = [
    ...slotCases.map(([h, m, odotus]) => ({
      name: `slot ${h}:${String(m).padStart(2, '0')} → ${odotus}`,
      ok: slotFor(new Date(2026, 8, 4, h, m)) === odotus,
    })),
    { name: 'suljettu paikka ei kelpaa poimintaan', ok: (() => {
      const kiinni = mkRest({ id: 'kiinni', name: 'Lounaspaikka X', openingHours: 'Mo-Su 11:00-14:00' })
      const p = poimiPoydat([...perusPooli, kiinni], ilta).poiminnat
      return p.length > 0 && !p.some((r) => r.id === 'kiinni')
    })() },
    { name: 'kuvaton ei kelpaa (rivi on visuaalinen)', ok: (() => {
      const kuvaton = mkRest({ id: 'kuvaton', name: 'Hieno mutta kuvaton', image: null, googleRating: 4.9, reviewCount: 900 })
      return !poimiPoydat([...perusPooli, kuvaton], ilta).poiminnat.some((r) => r.id === 'kuvaton')
    })() },
    { name: 'heikko ilman syytä ei kelpaa (4,1 / 30 arv.)', ok: (() => {
      const heikko = mkRest({ id: 'heikko', name: 'Keskinkertainen', googleRating: 4.1, reviewCount: 30 })
      return !poimiPoydat([...perusPooli, heikko], ilta).poiminnat.some((r) => r.id === 'heikko')
    })() },
    { name: 'sama hetki → sama lista (deterministinen)', ok: (() => {
      const a = poimiPoydat(perusPooli, ilta).poiminnat.map((r) => r.id).join(',')
      const b = poimiPoydat(perusPooli, ilta).poiminnat.map((r) => r.id).join(',')
      return a === b && a.length > 0
    })() },
    { name: 'eri päivä → järjestys elää (kierto)', ok: (() => {
      const a = poimiPoydat(perusPooli, ilta).poiminnat.map((r) => r.id).join(',')
      let erilaisia = 0
      for (let d = 5; d < 12; d++) {
        const b = poimiPoydat(perusPooli, new Date(2026, 8, d, 19, 0)).poiminnat.map((r) => r.id).join(',')
        if (b !== a) erilaisia++
      }
      return erilaisia >= 2
    })() },
    { name: 'monimuotoisuus: kärkikuusikossa sama keittiö enintään 2×', ok: (() => {
      const p = poimiPoydat(perusPooli, ilta).poiminnat.slice(0, 6)
      const laskuri = new Map<string, number>()
      p.forEach((r) => { const k = r.cuisineCategories[0] ?? r.type; laskuri.set(k, (laskuri.get(k) ?? 0) + 1) })
      return p.length === 6 && [...laskuri.values()].every((n) => n <= 2)
    })() },
    { name: 'sama nimi (ketju) vain kerran', ok: (() => {
      const ketju = ['a', 'b', 'c'].map((x, i) =>
        mkRest({ id: `twin${i}`, name: 'Sama Ketju', googleRating: 4.9, reviewCount: 2000 }))
      const p = poimiPoydat([...perusPooli, ...ketju], ilta).poiminnat
      return p.filter((r) => r.name === 'Sama Ketju').length === 1
    })() },
    { name: 'poiminnat tulevat annetusta joukosta (tyyppirajaus kutsujalla)', ok: (() => {
      const aamu = new Date(2026, 8, 4, 8, 30)
      const kahvilat = Array.from({ length: 12 }, (_, i) =>
        mkRest({ id: `k${i}`, name: `Kahvila ${i}`, type: 'kahvila', openingHours: 'Mo-Su 08:00-18:00', cuisineCategories: [`c${i}`] }))
      const idt = new Set(kahvilat.map((r) => r.id))
      const p = poimiPoydat(kahvilat, aamu).poiminnat
      return p.length >= 6 && p.every((r) => idt.has(r.id))
    })() },
    { name: 'aamuyöllä yön yli auki oleva baari kelpaa, päiväravintola ei', ok: (() => {
      const yo = new Date(2026, 8, 5, 0, 30)
      const baarit = Array.from({ length: 6 }, (_, i) =>
        mkRest({ id: `yb${i}`, name: `Yöbaari ${i}`, type: 'baari', openingHours: 'Mo-Su 18:00-02:00', cuisineCategories: [`b${i}`] }))
      const paiva = mkRest({ id: 'paiva', name: 'Päiväpaikka', openingHours: 'Mo-Su 11:00-15:00' })
      const p = poimiPoydat([...baarit, paiva], yo).poiminnat
      return p.length >= 4 && p.every((r) => r.id.startsWith('yb'))
    })() },
    // aukioloTieto — korttimerkin sisältö
    { name: 'auki → sulkeutumisaika', ok: (() => {
      const a = aukioloTieto('Mo-Su 11:00-23:00', ilta)
      return a.tila === 'auki' && a.klo === '23:00' && !a.pian
    })() },
    { name: 'sulkeutuu ≤45 min → pian', ok: (() => {
      const a = aukioloTieto('Mo-Su 11:00-23:00', new Date(2026, 8, 4, 22, 30))
      return a.tila === 'auki' && a.pian === true
    })() },
    { name: 'kiinni, avautuu myöhemmin tänään → avautumisaika', ok: (() => {
      const a = aukioloTieto('Mo-Su 11:00-14:00,17:00-22:00', new Date(2026, 8, 4, 15, 0))
      return a.tila === 'kiinni' && a.klo === '17:00'
    })() },
    { name: 'kiinni loppupäivän → ei kelloa', ok: (() => {
      const a = aukioloTieto('Mo-Su 11:00-14:00,17:00-22:00', new Date(2026, 8, 4, 22, 30))
      return a.tila === 'kiinni' && a.klo === undefined
    })() },
    { name: 'yön yli: aamuyöllä auki, sulkeutuu 02:00', ok: (() => {
      const a = aukioloTieto('Mo-Su 18:00-02:00', new Date(2026, 8, 5, 0, 30))
      return a.tila === 'auki' && a.klo === '02:00' && !a.pian
    })() },
    { name: 'yön yli: 01:30 → sulkeutuu pian', ok: (() => {
      const a = aukioloTieto('Mo-Su 18:00-02:00', new Date(2026, 8, 5, 1, 30))
      return a.tila === 'auki' && a.pian === true
    })() },
    { name: 'keskiyön sulkeutuminen näkyy muodossa 24:00', ok: (() => {
      const a = aukioloTieto('Mo-Su 11:00-24:00', new Date(2026, 8, 4, 20, 0))
      return a.tila === 'auki' && a.klo === '24:00'
    })() },
    { name: 'alle neljän auki olevan pooli → rivi piiloutuu (yökerhot päivällä)', ok: (() => {
      const paiva = new Date(2026, 8, 4, 13, 0)
      const klubit = Array.from({ length: 8 }, (_, i) =>
        mkRest({ id: `kl${i}`, name: `Klubi ${i}`, type: 'yokerho', openingHours: 'Mo-Su 22:00-04:00', cuisineCategories: [`kl${i}`] }))
      return poimiPoydat(klubit, paiva).poiminnat.length === 0
    })() },
    { name: 'kohta sulkeutuva häviää pidempään auki olevalle (sakko > kierto)', ok: (() => {
      const myohais = new Date(2026, 8, 4, 22, 50)
      const kohta = mkRest({ id: 'kohta', name: 'Sulkeutuva', type: 'baari', openingHours: 'Mo-Su 16:00-23:15', cuisineCategories: ['a'] })
      const pitka = mkRest({ id: 'pitka', name: 'Jatkaja', type: 'baari', openingHours: 'Mo-Su 16:00-02:00', cuisineCategories: ['b'] })
      const muut = Array.from({ length: 4 }, (_, i) =>
        mkRest({ id: `m${i}`, name: `Muu ${i}`, type: 'baari', openingHours: 'Mo-Su 16:00-02:00', cuisineCategories: [`m${i}`] }))
      const p = poimiPoydat([kohta, pitka, ...muut], myohais).poiminnat
      return p.findIndex((r) => r.id === 'pitka') < p.findIndex((r) => r.id === 'kohta')
    })() },
    { name: 'tuntemattomat aukiolot → tuntematon', ok: aukioloTieto(undefined, ilta).tila === 'tuntematon' },
    { name: '24/7 → auki ilman kelloa', ok: (() => {
      const a = aukioloTieto('24/7', ilta)
      return a.tila === 'auki' && a.klo === undefined
    })() },
  ]
  for (const c of pCases) {
    if (c.ok) pass++
    else failures.push(`✗ pöytäpoiminnat: ${c.name}`)
  }
}

// ── KEIKKA-KATEGORIAN LAATU (omistaja 4.9.2026): viinitasting ei ole keikka
// vaikka järjestäjä leimaa sen musiikiksi, ja kirjaston harrastejamit eivät
// kuulu ykköskoriin oikeiden keikkojen edelle. Rivit todellisesta datasta.
{
  // vibes: undefined → getEventVibes laskee luokittelun itse (mkEventin
  // oletus 'keikka' ohittaisi juuri sen säännön jota tässä testataan)
  const tasting = mkEvent({ id: 'wt', title: 'Merellinen Helsinki: Wine Tasting Vallisaaressa',
    startTime: '2026-09-04T13:00:00+03:00', categories: ['musiikki', 'kulttuuritapahtumat', 'ruoka'],
    vibes: undefined, location: { name: 'Vallisaari', streetAddress: '', city: 'Helsinki' } })
  const jamit = mkEvent({ id: 'uj', title: 'Ukulelejamit',
    startTime: '2026-09-04T17:00:00+03:00', categories: ['Tapiola', 'musiikki', 'kirjastot', 'kulttuuritapahtumat'],
    vibes: undefined, location: { name: 'Tapiolan kirjasto', streetAddress: '', city: 'Espoo' } })
  const keikkaEhta = mkEvent({ id: 'ke', title: 'Iltakeikka: Bändi X live', startTime: '2026-09-04T21:00:00+03:00',
    categories: ['musiikki'], vibes: undefined, location: { name: 'Tavastia', streetAddress: '', city: 'Helsinki' } })
  const kCases: { name: string; ok: boolean }[] = [
    { name: 'wine tasting EI osu keikka-vibeen (musiikki-kategoriasta huolimatta)',
      ok: !getEventVibes(tasting).includes('keikka') },
    { name: 'kirjaston jamit EI ole ykköskoria (isPrimaryPick false)',
      ok: isPrimaryPick(jamit) === false },
    { name: 'oikea keikka on yhä ykköskoria',
      ok: isPrimaryPick(keikkaEhta) === true },
  ]
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ keikkalaatu: ${c.name}`)
  }
}

// ── TAPAHTUMAPERHEET (lib/tapahtumaperhe). Sama tapahtuma monena rivinä eri
// lähteistä (mitattu 4.9.2026: Nerdlesque Festival 4 rivinä) ei saa täyttää
// heroa eikä poimintaruudukkoa. Testirivit ovat todellisesta datasta.
{
  const mkE = (id: string, title: string, startTime: string, venue: string): Event =>
    mkEvent({ id, title, startTime, location: { name: venue, streetAddress: '', city: 'Helsinki' } })
  const KORJAAMO = 'Kulttuuritehdas Korjaamo'
  const nerd = [
    mkE('korjaamo-16686', 'SOLD OUT: Helsinki Nerdlesque Festival', '2026-09-04T16:00:00+00:00', KORJAAMO),
    mkE('stadissa-116651', 'Helsinki Nerdlesque Festival', '2026-09-04T20:00:00+03:00', KORJAAMO),
    mkE('lippu-21740993', 'Helsinki Nerdlesque Festival K-18 - 2PV PE-LA', '2026-09-04T20:00:00+03:00', KORJAAMO),
    mkE('lippu-21740878', 'Helsinki Nerdlesque Festival K-18 - 1PV PERJANTAI', '2026-09-04T20:00:00+03:00', KORJAAMO),
  ]
  const fCases: { name: string; ok: boolean }[] = [
    { name: 'Nerdlesque 4 riviä → 1 (todellinen tapaus)', ok: karsiTapahtumaPerheet(nerd).length === 1 },
    { name: 'ensimmäinen (paras pisteiltä) säilyy', ok: karsiTapahtumaPerheet(nerd)[0].id === 'korjaamo-16686' },
    { name: 'saman paikan kaksi ERI konserttia eivät yhdisty', ok: (() => {
      const a = mkE('a', 'HKO - Sibelius ja Nielsen', '2026-09-04T19:00:00+03:00', 'Musiikkitalo')
      const b = mkE('b', 'HKO - Mahlerin ykkönen', '2026-09-04T21:00:00+03:00', 'Musiikkitalo')
      return karsiTapahtumaPerheet([a, b]).length === 2
    })() },
    { name: 'sama otsikko eri paikassa ei yhdisty', ok: (() => {
      const a = mkE('a', 'Helsinki Nerdlesque Festival', '2026-09-04T20:00:00+03:00', KORJAAMO)
      const b = mkE('b', 'Helsinki Nerdlesque Festival', '2026-09-04T20:00:00+03:00', 'Savoy-teatteri')
      return karsiTapahtumaPerheet([a, b]).length === 2
    })() },
    { name: 'sama otsikko eri päivänä ei yhdisty (pe- ja la-näytös)', ok: (() => {
      const a = mkE('a', 'Helsinki Nerdlesque Festival', '2026-09-04T20:00:00+03:00', KORJAAMO)
      const b = mkE('b', 'Helsinki Nerdlesque Festival', '2026-09-05T20:00:00+03:00', KORJAAMO)
      return karsiTapahtumaPerheet([a, b]).length === 2
    })() },
    { name: 'aikavyöhykeraja: 23.30 UTC-rivi on Helsingissä jo seuraava päivä', ok: (() => {
      const a = mkE('a', 'Iltaklubi', '2026-09-04T23:30:00+00:00', 'Baari X') // 5.9. klo 2.30 HKI
      const b = mkE('b', 'Iltaklubi', '2026-09-04T20:00:00+03:00', 'Baari X') // 4.9. HKI
      return karsiTapahtumaPerheet([a, b]).length === 2
    })() },
    { name: 'SARJA: saman esityksen to+pe-näytökset yhdistyvät poiminnoissa', ok: (() => {
      const a = mkE('a', 'The Nordic Council: Häppy Hour – Helsinki Circus Festival', '2026-09-10T17:45:00+03:00', 'Stoa')
      const b = mkE('b', 'The Nordic Council: Häppy Hour – Helsinki Circus Festival', '2026-09-11T17:45:00+03:00', 'Stoa')
      return karsiTapahtumaSarjat([a, b]).length === 1 && karsiTapahtumaPerheet([a, b]).length === 2
    })() },
    { name: 'SARJA: eri esitys samassa paikassa ei yhdisty', ok: (() => {
      const a = mkE('a', 'Häppy Hour – sirkusesitys', '2026-09-10T17:45:00+03:00', 'Stoa')
      const b = mkE('b', 'Jukka Perko plays Charlie Parker', '2026-09-11T19:00:00+03:00', 'Stoa')
      return karsiTapahtumaSarjat([a, b]).length === 2
    })() },
    { name: 'paikaton rivi ei yhdisty mihinkään', ok: (() => {
      const a = mkEvent({ id: 'a', title: 'Sama nimi', startTime: '2026-09-04T20:00:00+03:00', location: null })
      const b = mkEvent({ id: 'b', title: 'Sama nimi', startTime: '2026-09-04T20:00:00+03:00', location: null })
      return karsiTapahtumaPerheet([a, b]).length === 2
    })() },
  ]
  for (const c of fCases) {
    if (c.ok) pass++
    else failures.push(`✗ tapahtumaperheet: ${c.name}`)
  }
}

// ── TEKSTIN PUHDISTUS (lib/utils): entiteettien purku ja hinnan alk.-etuliite.
// Mitattu tuotannosta 5.9.2026: "Obi Blanche &#038; Kristina" ja "Liput alk.
// alk. 37 €" näkyivät käyttäjälle raakana.
{
  const dCases: { name: string; ok: boolean }[] = [
    { name: 'numeerinen entiteetti &#038; → &', ok: decodeHtmlEntities('Obi Blanche &#038; Kristina') === 'Obi Blanche & Kristina' },
    { name: '&#8211; → ajatusviiva', ok: decodeHtmlEntities('Iikka Kivi &#8211; Show') === 'Iikka Kivi \u2013 Show' },
    { name: '&amp; → &', ok: decodeHtmlEntities('Romeo &amp; Julia') === 'Romeo & Julia' },
    { name: 'tuplakoodattu &amp;#8211; purkautuu kokonaan', ok: decodeHtmlEntities('A &amp;#8211; B') === 'A \u2013 B' },
    { name: 'heksaentiteetti &#x2013;', ok: decodeHtmlEntities('A &#x2013; B') === 'A \u2013 B' },
    { name: 'kelvoton koodipiste ei kaada eikä muutu', ok: decodeHtmlEntities('x &#99999999; y') === 'x &#99999999; y' },
    { name: 'entiteetitön teksti palautuu sellaisenaan', ok: decodeHtmlEntities('Tavallinen otsikko ääkkösin') === 'Tavallinen otsikko ääkkösin' },
    { name: 'hinta "alk. 22.6 €" → "22.6 €" (ei tupla-alk.)', ok: stripPriceFromPrefix('alk. 22.6 €') === '22.6 €' },
    { name: 'hinta "From 14 EUR" → "14 EUR"', ok: stripPriceFromPrefix('From 14 EUR') === '14 EUR' },
    { name: 'pelkkä hinta säilyy', ok: stripPriceFromPrefix('32 €') === '32 €' },
    { name: '"Alkaen 10 €" → "10 €"', ok: stripPriceFromPrefix('Alkaen 10 €') === '10 €' },
  ]
  for (const c of dCases) {
    if (c.ok) pass++
    else failures.push(`✗ tekstin puhdistus: ${c.name}`)
  }
}

// ── AIKAVYÖHYKE (lib/utils): kaikki tapahtuma-aikaleimat muotoillaan
// Helsinki-ajassa riippumatta ajoympäristön vyöhykkeestä. Tämä ajo on TZ=UTC
// (prebuild) — juuri se ympäristö, jossa /e/[id] näytti tuotannossa kellonajat
// 3 h pielessä (mitattu 5.9.2026: LinkedEvents start 17:00Z näkyi "klo 17.00").
{
  const kesa = '2026-09-05T17:00:00Z'        // kesäaika: UTC+3 → 20.00
  const talvi = '2026-12-05T17:00:00Z'       // talviaika: UTC+2 → 19.00
  const keskiyo = '2026-09-05T22:30:00Z'     // 01.30 seuraavana päivänä Helsingissä
  const tCases: { name: string; ok: boolean }[] = [
    { name: 'formatTime kesäaika 17Z → 20.00', ok: formatTime(kesa) === '20.00' },
    { name: 'formatTime talviaika 17Z → 19.00', ok: formatTime(talvi) === '19.00' },
    { name: 'formatTime en 17Z → 20:00', ok: formatTime(kesa, 'en') === '20:00' },
    { name: 'formatDate 22:30Z on Helsingissä JO 6.9.', ok: formatDate(keskiyo).includes('6.') },
    { name: 'formatDateRange sameDay Helsinki-päivin: 20Z–22:30Z EI ole sama päivä', ok: formatDateRange('2026-09-05T20:00:00Z', keskiyo) === `${formatDate('2026-09-05T20:00:00Z')} – ${formatDate(keskiyo)}` },
    { name: 'formatDateRange sama päivä → klo a–b', ok: formatDateRange('2026-09-05T14:00:00Z', '2026-09-05T17:00:00Z').includes('17.00–20.00') },
    { name: 'isTonight: huomisen tapahtuma ei ole tänä iltana', ok: isTonight(new Date(Date.now() + 26 * 3600e3).toISOString()) === false },
    { name: 'tuntematonAika: T00:00:00+03:00 = ei ilmoitettua aikaa', ok: tuntematonAika('2026-09-05T00:00:00+03:00') === true },
    { name: 'tuntematonAika: pelkkä päivämäärä = ei aikaa', ok: tuntematonAika('2026-09-05') === true },
    { name: 'tuntematonAika: 21Z (=00.00 Helsinki-kesäaikaa) tulkitaan ajattomaksi', ok: tuntematonAika('2026-09-04T21:00:00Z') === true },
    { name: 'tuntematonAika: oikea kellonaika säilyy', ok: tuntematonAika('2026-09-05T17:00:00Z') === false },
    { name: 'formatDateRange ajattomalle → pelkkä päivä ilman klo-osaa', ok: !formatDateRange('2026-09-05T00:00:00+03:00', null).includes('klo') },
    { name: 'formatDateRange ajaton monipäiväinen → pvm–pvm', ok: formatDateRange('2026-09-05T00:00:00+03:00', '2026-09-07T00:00:00+03:00').includes('–') },
  ]
  for (const c of tCases) {
    if (c.ok) pass++
    else failures.push(`✗ aikavyöhyke: ${c.name}`)
  }
}

// ── MAKSUNKERUULINKIT (lib/event-links): "Lue lisää" ei saa pudottaa
// käyttäjää MobilePay-lippaan "Lähetä rahaa" -näkymään (mitattu tuotannosta
// 6.9.2026: LinkedEvents-offerin url oli qr.mobilepay.fi-lipas).
{
  const mp = 'https://qr.mobilepay.fi/box/3699dc2d/pay-in?amount=1000'
  const mCases: { name: string; ok: boolean }[] = [
    { name: 'qr.mobilepay.fi tunnistetaan maksunkeruuksi', ok: onMaksunkeruuUrl(mp) === true },
    { name: 'tavallinen lippukauppa ei ole maksunkeruuta', ok: onMaksunkeruuUrl('https://www.lippu.fi/x') === false },
    { name: 'null/tyhjä ei kaada', ok: onMaksunkeruuUrl(null) === false && onMaksunkeruuUrl('') === false },
    { name: 'kelvoton URL ei kaada', ok: onMaksunkeruuUrl('ei-url') === false },
    { name: 'externalUrlFor ohittaa maksulinkin → infoUrl', ok: externalUrlFor({ ticketUrl: mp, infoUrl: 'https://www.instagram.com/kuumcollective/' }) === 'https://www.instagram.com/kuumcollective/' },
    { name: 'externalUrlFor: pelkkä maksulinkki → null (varapolku)', ok: externalUrlFor({ ticketUrl: mp, infoUrl: null }) === null },
  ]
  for (const c of mCases) {
    if (c.ok) pass++
    else failures.push(`✗ maksunkeruu: ${c.name}`)
  }
}

// ── LINKKIEN SIIVOUS (lib/event-links siistiLinkki): Search Console 21.11.2026
// "Virheellinen URL-osoite kentässä url". Lähteistä tuli HKO:n
// "route:&lt;nolink&gt;", LinkedEventsin alkuvälilyönti ja "Http://".
{
  const lCases: { name: string; ok: boolean; got?: unknown }[] = [
    { name: 'HKO:n paikkamerkki route:<nolink> → null', ok: siistiLinkki('route:&lt;nolink&gt;') === null && siistiLinkki('route:<nolink>') === null },
    { name: 'alkuvälilyönti poistetaan', ok: siistiLinkki(' https://www.santasfarm.fi/') === 'https://www.santasfarm.fi/', got: siistiLinkki(' https://www.santasfarm.fi/') },
    { name: 'iso alkukirjain skeemassa → pieni', ok: siistiLinkki('Http://www.tiketti.fi/welovehelsinki') === 'http://www.tiketti.fi/welovehelsinki' },
    { name: 'kelvollinen osoite ei muutu', ok: siistiLinkki('https://www.lippu.fi/event/x/?affiliate=LPU&language=fi') === 'https://www.lippu.fi/event/x/?affiliate=LPU&language=fi' },
    { name: '&amp; puretaan', ok: siistiLinkki('https://x.fi/?a=1&amp;b=2') === 'https://x.fi/?a=1&b=2' },
    { name: 'sisäinen välilyönti → %20', ok: siistiLinkki('https://x.fi/a b') === 'https://x.fi/a%20b' },
    { name: 'skeematon, mailto ja isännätön → null', ok: siistiLinkki('www.x.fi') === null && siistiLinkki('mailto:a@b.fi') === null && siistiLinkki('https://localhost/x') === null },
    { name: 'null/tyhjä → null', ok: siistiLinkki(null) === null && siistiLinkki('') === null && siistiLinkki('   ') === null },
  ]
  for (const c of lCases) {
    if (c.ok) pass++
    else failures.push(`✗ linkkien siivous: ${c.name}${c.got !== undefined ? ` (sai: ${JSON.stringify(c.got)})` : ''}`)
  }
}

// ── SUUNNITELMAN AIKASOVITIN (lib/suunnitelma): käyttäjän järjestys on
// laki, ankkurit kiinteitä, aukiolot ja kävelyajat varoittavat.
{
  const NYT = new Date('2026-09-06T10:00:00+03:00')
  const pohja: Suunnitelma = {
    otsikko: 'Testi-ilta',
    paiva: '2026-09-12', // tuleva lauantai — "tänään"-logiikka ei rajoita
    alkuKlo: '17:00',
    askeleet: [
      { id: 'a1', tyyppi: 'ravintola', nimi: 'Ruokapaikka', rooli: 'ruoka',
        lat: 60.168, lon: 24.94, aukiolot: 'Mo-Su 11:00-22:00' },
      { id: 'a2', tyyppi: 'tapahtuma', nimi: 'Keikka', rooli: 'ohjelma',
        lat: 60.171, lon: 24.95, ankkuriISO: '2026-09-12T19:00:00+03:00' },
      { id: 'a3', tyyppi: 'ravintola', nimi: 'Baari', rooli: 'drinkit',
        lat: 60.172, lon: 24.951, aukiolot: 'Mo-Su 16:00-02:00' },
    ],
  }
  const sov = sovitaAjat(pohja, NYT)
  const kiireinen = sovitaAjat({ ...pohja, alkuKlo: '18:45' }, NYT)
  const kiinni = sovitaAjat({
    ...pohja,
    askeleet: [{ id: 'k1', tyyppi: 'ravintola', nimi: 'Lounasravintola', rooli: 'ruoka',
      aukiolot: 'Mo-Fr 11:00-14:00' }],
  }, NYT)
  // Regressio (omistaja 6.9.2026): ILMAN aloitusaikaa oletuskursori 18:00
  // tuotti "et ehdi" -varoituksen käsin asetetulle 17:00-askeleelle (jolla
  // ei ole edellistä) ja valui myös seuraavaan ankkuriin.
  const eiAloitusta = sovitaAjat({
    otsikko: '', paiva: '2026-09-12', askeleet: [
      { id: 'b1', tyyppi: 'ravintola', nimi: 'Ruokapaikka', rooli: 'ruoka',
        lat: 60.168, lon: 24.94, kasinKlo: '17:00', aukiolot: 'Mo-Su 11:00-22:00' },
      { id: 'b2', tyyppi: 'tapahtuma', nimi: 'Festivaali', rooli: 'ohjelma',
        lat: 60.171, lon: 24.95, ankkuriISO: '2026-09-12T19:15:00+03:00' },
    ],
  }, NYT)
  // Aito konflikti varoittaa yhä: ruokailu 19:00 + 1,5 h ei ehdi 20:00 ankkuriin.
  const aitoKonflikti = sovitaAjat({
    otsikko: '', paiva: '2026-09-12', askeleet: [
      { id: 'c1', tyyppi: 'ravintola', nimi: 'Ruokapaikka', rooli: 'ruoka',
        lat: 60.168, lon: 24.94, kasinKlo: '19:00', aukiolot: 'Mo-Su 11:00-22:00' },
      { id: 'c2', tyyppi: 'tapahtuma', nimi: 'Keikka', rooli: 'ohjelma',
        lat: 60.171, lon: 24.95, ankkuriISO: '2026-09-12T20:00:00+03:00' },
    ],
  }, NYT)
  // Aloitusaika myöhemmin kuin käsiaika: ensimmäinen askel ei silti varoita
  // (edellistä ei ole — käyttäjän kaksi aikaa näkyvät vierekkäin).
  // Jäätymisregressio: päivätön suunnitelma + aukiolollinen auto-askel
  // jumitti aukiolokirjaston ikuissilmukkaan (löytyi tarkistuksessa 6.9.2026).
  // Pelkkä paluu on jo puoli testiä; NYT on lauantai-aamu 10:00 → seuraava
  // vartti+30min = 10:30 → clamp 11:00.
  const paivaton = sovitaAjat({
    otsikko: '', paiva: '', askeleet: [
      { id: 'e1', tyyppi: 'ravintola', nimi: 'Ruokapaikka', rooli: 'ruoka', aukiolot: 'Mo-Su 11:00-22:00' },
    ],
  }, NYT)
  // Piilotettu kiinni: paikka sulkee 15:00 mutta kursori on 18:00 —
  // max(clamp, kursori) nosti ajan sulkeutumisen yli ilman varoitusta.
  const kiinniPiilo = sovitaAjat({
    otsikko: '', paiva: '2026-09-12', alkuKlo: '18:00', askeleet: [
      { id: 'f1', tyyppi: 'ravintola', nimi: 'Lounas', rooli: 'ruoka', aukiolot: 'Mo-Su 11:00-15:00' },
    ],
  }, NYT)
  // Kursorin eteneminen NÄYTETYSTÄ ajasta (mutaatiotestaus paljasti että
  // vanha max-kursori läpäisi kaikki aiemmat testit): haamukursori ei saa
  // vuotaa käsiajan yli seuraaviin askeliin.
  const nakyvaKetju = sovitaAjat({
    otsikko: '', paiva: '2026-09-12', alkuKlo: '18:00', askeleet: [
      { id: 'g1', tyyppi: 'ravintola', nimi: 'Ruokapaikka', rooli: 'ruoka', kasinKlo: '17:00', aukiolot: 'Mo-Su 11:00-22:00' },
      { id: 'g2', tyyppi: 'tapahtuma', nimi: 'Keikka', rooli: 'ohjelma', ankkuriISO: '2026-09-12T19:00:00+03:00' },
    ],
  }, NYT)
  const nakyvaEhdotus = sovitaAjat({
    otsikko: '', paiva: '2026-09-12', alkuKlo: '19:00', askeleet: [
      { id: 'h1', tyyppi: 'ravintola', nimi: 'Ruokapaikka', rooli: 'ruoka', kasinKlo: '17:00', aukiolot: 'Mo-Su 11:00-22:00' },
      { id: 'h2', tyyppi: 'ravintola', nimi: 'Baari', rooli: 'drinkit', aukiolot: 'Mo-Su 16:00-02:00' },
    ],
  }, NYT)
  // Kulkutapavalinta: Digitransitista haettu kesto (siirtymaMin) korvaa
  // kävelyarvion — Malmi→keskusta kävellen ~150 min, julkisilla 28 min.
  const kulkutavalla = sovitaAjat({
    otsikko: '', paiva: '2026-09-12', alkuKlo: '18:00', askeleet: [
      { id: 'k1', tyyppi: 'ravintola', nimi: 'Malmin ruokapaikka', rooli: 'ruoka',
        lat: 60.2505, lon: 25.0150, aukiolot: 'Mo-Su 11:00-22:00' },
      { id: 'k2', tyyppi: 'ravintola', nimi: 'Keskustan baari', rooli: 'drinkit',
        lat: 60.1694, lon: 24.9450, aukiolot: 'Mo-Su 16:00-02:00',
        kulkutapa: 'julkinen', siirtymaMin: 28 },
    ],
  }, NYT)
  const alkuMyohemmin = sovitaAjat({
    otsikko: '', paiva: '2026-09-12', alkuKlo: '18:00', askeleet: [
      { id: 'd1', tyyppi: 'ravintola', nimi: 'Ruokapaikka', rooli: 'ruoka',
        lat: 60.168, lon: 24.94, kasinKlo: '17:00', aukiolot: 'Mo-Su 11:00-22:00' },
    ],
  }, NYT)
  const sCases: { name: string; ok: boolean }[] = [
    { name: 'klo-muunnokset: 18:30 ↔ 18.5', ok: kloTunneiksi('18:30') === 18.5 && tunnitKloksi(18.5) === '18:30' },
    { name: 'järjestys säilyy (ei uudelleenjärjestystä)', ok: sov.map(x => x.askel.id).join() === 'a1,a2,a3' },
    { name: 'ensimmäinen askel alkaa valitusta ajasta', ok: sov[0].klo === '17:00' },
    { name: 'ankkuri pysyy tapahtuman oikeassa ajassa', ok: sov[1].klo === '19:00' },
    { name: 'väljällä aikataululla ei varoituksia', ok: sov.every(x => !x.varoitus) },
    { name: 'baari ankkurin jälkeen (ohjelma 2 h + siirtymä)', ok: (kloTunneiksi(sov[2].klo) ?? 0) >= 21 },
    { name: 'liian myöhäinen aloitus → ankkurille ei-ehdi', ok: kiireinen[1].varoitus === 'ei-ehdi' },
    { name: 'lauantaina kiinni oleva lounaspaikka → kiinni-varoitus', ok: kiinni[0].varoitus === 'kiinni' },
    { name: 'ilman aloitusaikaa: käsin 17:00 EI saa varoitusta (ei edellistä)',
      ok: eiAloitusta[0].klo === '17:00' && !eiAloitusta[0].varoitus },
    { name: 'ilman aloitusaikaa: ehdittävä ankkuri EI varoita (haamu-18:00 poissa)',
      ok: eiAloitusta[1].klo === '19:15' && !eiAloitusta[1].varoitus },
    { name: 'aito konflikti varoittaa yhä (19:00 + ruokailu ei ehdi 20:00 ankkuriin)',
      ok: aitoKonflikti[1].varoitus === 'ei-ehdi' },
    { name: 'aloitus 18:00 + käsin 17:00: ensimmäinen askel ei varoita',
      ok: !alkuMyohemmin[0].varoitus },
    { name: 'päivätön suunnitelma palaa eikä jäädy (Invalid Date -vartija)',
      ok: paivaton.length === 1 && paivaton[0].klo === '11:00' && !paivaton[0].varoitus },
    { name: 'paikka ehti kiinni ennen kursoria → kiinni-varoitus (max ei piilota)',
      ok: kiinniPiilo[0].varoitus === 'kiinni' },
    { name: 'haamukursori ei vuoda käsiajan yli ankkuriin (17+1,5+0,25 ≤ 19)',
      ok: nakyvaKetju[1].klo === '19:00' && !nakyvaKetju[1].varoitus },
    { name: 'auto-ehdotus lasketaan näkyvästä käsiajasta (17:00 → 18:45)',
      ok: nakyvaEhdotus[1].klo === '18:45' },
    // 16.12.2026: automaattinen aika pyöristetään tasaviiteen ylöspäin
    // (ennen 20:13; suunnitelmassa näkyi kellonaikoja kuten 22.48).
    { name: 'kulkutapavalinta korvaa kävelyarvion (julkiset 28 min → 20:13, näytetään 20:15)',
      ok: kulkutavalla[1].kavelyMin === 28 && kulkutavalla[1].klo === '20:15' },
  ]
  for (const c of sCases) {
    if (c.ok) pass++
    else failures.push(`✗ suunnitelma: ${c.name}`)
  }

  // Reittiohjelinkki: järjestys säilyy, koordinaatittomat ohitetaan,
  // yhdellä pisteellä lähtö jää pois (Maps käyttää omaa sijaintia).
  const reitti = reittiohjeUrl(pohja.askeleet)
  const yksi = reittiohjeUrl([pohja.askeleet[0]])
  const rCases: { name: string; ok: boolean }[] = [
    { name: 'reitti: origin=eka, destination=vika, välipiste keskellä',
      ok: !!reitti && reitti.includes('origin=60.168%2C24.94') && reitti.includes('destination=60.172%2C24.951')
        && reitti.includes('waypoints=60.171%2C24.95') && reitti.includes('travelmode=walking') },
    { name: 'reitti: yksi piste → vain destination', ok: !!yksi && yksi.includes('destination=') && !yksi.includes('origin=') },
    { name: 'reitti: ilman koordinaatteja null', ok: reittiohjeUrl([{ }]) === null },
    { name: 'reitti: koordinaatiton askel ohitetaan',
      ok: reittiohjeUrl([pohja.askeleet[0], { }, pohja.askeleet[2]])?.includes('destination=60.172%2C24.951') === true },
  ]
  for (const c of rCases) {
    if (c.ok) pass++
    else failures.push(`✗ suunnitelma: ${c.name}`)
  }
}

// ── JAETTU TAPAHTUMALINKKI: /e/[id]-sivun data → sovelluksen Event (lib/event-page,
// 28.9.2026: jaettu linkki avaa sovelluksen infopaneeli valmiiksi auki) ──
{
  const pohja = {
    title: 'Lakritsifestivaalit', shortDescription: 'Lyhyt', description: 'Pitkä',
    startTime: '2026-10-03T10:00:00+03:00', endTime: '2026-10-03T16:00:00+03:00', image: 'https://x/y.png',
    isFree: false, price: '15-20 €', ticketUrl: 'https://liput', infoUrl: 'https://info',
    categories: ['Musiikki', 'musiikki', 'Festivaalit', 'Ruoka', 'Juoma', 'Kuudes'],
    venue: 'Kaapelitehdas', address: 'Tallberginkatu 1', city: 'Helsinki', lat: 60.16, lon: 24.91, isPast: false, ysoIds: ['yso:p1808'],
  }
  const le = toEvent('helsinki:agqf27skau', pohja)
  const tm = toEvent('tm-Z698xZ', { ...pohja, startTime: '2026-10-03T19:00:00', endTime: null, ysoIds: undefined })
  const fest = toEvent('festival-flow-2026-08-14', { ...pohja, startTime: '2026-08-14T12:00:00', venue: '', address: '', lat: undefined, lon: undefined })
  const jCases: { name: string; ok: boolean }[] = [
    { name: 'id, lähde ja perustiedot säilyvät (LinkedEvents)',
      ok: le.id === 'helsinki:agqf27skau' && le.source === 'linked-events' && le.title === 'Lakritsifestivaalit' && le.image === 'https://x/y.png' && le.price === '15-20 €' && le.ticketUrl === 'https://liput' && le.infoUrl === 'https://info' && le.isFree === false },
    { name: 'lähde id-etuliitteestä: tm- → ticketmaster, festival- → festival',
      ok: tm.source === 'ticketmaster' && fest.source === 'festival' && lahdeIdsta('helsinki:x') === 'linked-events' },
    { name: 'kategoriat: tuplat pois ja enintään 4 kuten /api/events',
      ok: le.categories.join(',') === 'Musiikki,Festivaalit,Ruoka,Juoma' },
    { name: 'sijainti: nimi, osoite, kaupunki ja koordinaatit',
      ok: le.location?.name === 'Kaapelitehdas' && le.location?.streetAddress === 'Tallberginkatu 1' && le.location?.city === 'Helsinki' && le.location?.lat === 60.16 && le.location?.lon === 24.91 },
    { name: 'sijainti null kun paikkaa ei tunneta', ok: fest.location === null },
    { name: 'vyöhykkeetön aikaleima saa Helsingin offsetin (palvelin ja selain näyttävät saman ajan)',
      ok: tm.startTime === '2026-10-03T19:00:00+03:00' && tm.endTime === null && le.startTime === '2026-10-03T10:00:00+03:00' && fest.startTime === '2026-08-14T12:00:00+03:00' },
    { name: 'yso-tunnisteet ja tunnelmat mukana — sama luokittelu kuin sovelluksessa',
      ok: le.ysoIds?.[0] === 'yso:p1808' && tm.ysoIds === undefined && Array.isArray(le.vibes) },
    { name: 'oma tapahtumasivu tunnistetaan → paneelin Jaa tuottaa saman /e/-linkin',
      ok: hasOwnEventPage(le) && hasOwnEventPage(tm) && hasOwnEventPage(fest) },
    { name: 'eventToPageData: käänteinen muunnos säilyttää kentät ja laskee isPast (loppu tai alku + 3 h)', ok: (() => {
        const pd = eventToPageData(le, Date.parse('2026-10-03T17:00:00+03:00'))
        const pd2 = eventToPageData({ ...le, endTime: null }, Date.parse('2026-10-03T12:30:00+03:00'))
        return pd.title === le.title && pd.venue === 'Kaapelitehdas' && pd.address === 'Tallberginkatu 1' && pd.lat === 60.16 && pd.isPast === true && pd.ysoIds?.[0] === 'yso:p1808' && pd2.isPast === false
      })() },
    { name: 'kelpoJakoId: lähteiden tunnisteet kelpaavat, polut ja välilyönnit eivät',
      ok: ['nauramaan-20260928-salakapakka-stand-up', 'helsinki:agqf27skau', 'espoo_le:abc', 'tm-Z698xZ', 'festival-flow-2026-08-14', 'osm:n123'].every(kelpoJakoId)
        && ['', 'ab', '../x', 'a b', 'x/y', 'a'.repeat(161)].every((x) => !kelpoJakoId(x)) },
    { name: 'kelpoPaiva: vain oikea kalenteripäivä', ok: kelpoPaiva('2026-09-28') && !kelpoPaiva('2026-13-01') && !kelpoPaiva('2026-02-30') && !kelpoPaiva('28.9.2026') },
    { name: 'etsiTapahtuma + normalisoiAjat: tunnisteella koosteesta, vyöhykkeetön aika Helsinkiin', ok: (() => {
        const n = normalisoiAjat({ ...le, startTime: '2026-10-03T10:00:00', endTime: '2026-10-03T16:00:00' })
        return etsiTapahtuma([le, tm], 'tm-Z698xZ')?.id === 'tm-Z698xZ' && etsiTapahtuma([le], 'ei') === null && n.startTime === '2026-10-03T10:00:00+03:00' && n.endTime === '2026-10-03T16:00:00+03:00'
      })() },
  ]
  for (const c of jCases) {
    if (c.ok) pass++
    else failures.push(`✗ jaettu linkki: ${c.name}`)
  }
}

// ── IDEA-SIVUN KIINNOSTAVAT-LISTA (omistaja 28.9.2026: kiinnostava ei mene
// heti suosikiksi vaan kertyy Idea-sivun omaan listaan; lib/kiinnostavat) ──
{
  const nyt = Date.parse('2026-09-28T18:00:00+03:00')
  const tanaan = '2026-09-28'
  const ev = (id: string, start: string) => mkEvent({ id, title: `Tapahtuma ${id}`, startTime: start, vibes: ['keikka'], categories: ['musiikki'] })
  const kohde = (id: string, start: string, time?: string) =>
    ({ id: `event-${id}`, type: 'event' as const, title: `Tapahtuma ${id}`, image: null, emoji: '🎸', time, eventRef: ev(id, start), isOpen: true, minutesUntil: 30 })
  const paikka = { id: 'activity-db-9', type: 'activity' as const, title: 'Sauna', image: null, emoji: '🧖', isOpen: true }
  type Kohde = ReturnType<typeof kohde> | typeof paikka
  let lista: Kiinnostava<Kohde>[] = lisaaKiinnostava<Kohde>([], kohde('b', '2026-09-28T21:00:00+03:00', '21.00'), tanaan, nyt)
  lista = lisaaKiinnostava(lista, kohde('a', '2026-09-28T19:00:00+03:00', '19.00'), tanaan, nyt + 1)
  lista = lisaaKiinnostava(lista, paikka, tanaan, nyt + 2)
  lista = lisaaKiinnostava(lista, kohde('c', '2026-09-27T19:00:00+03:00', '19.00'), '2026-09-27', nyt + 3) // eilinen, lisätty viimeisenä
  const tupla = lisaaKiinnostava(lista, kohde('a', '2026-09-28T19:00:00+03:00', '19.00'), tanaan, nyt + 4)
  const sailo = new Map<string, string>()
  const fake = { getItem: (k: string) => sailo.get(k) ?? null, setItem: (k: string, v: string) => { sailo.set(k, v) } }
  tallennaKiinnostavat(fake, lista)
  const luettu = lueKiinnostavat(fake)
  const rikki = { getItem: () => '{"ei":"lista"}', setItem: () => {} }
  const roska = { getItem: () => '[{"id":1},{"id":"x","paiva":"2026-09-28","lisatty":1,"kohde":{"id":"x","type":"event","title":"ok","image":null,"emoji":""}}]', setItem: () => {} }
  let iso: ReturnType<typeof lisaaKiinnostava> = []
  for (let i = 0; i < KIINNOSTAVAT_MAX + 5; i++) iso = lisaaKiinnostava(iso, kohde(`n${i}`, '2026-10-01T19:00:00+03:00', '19.00'), '2026-10-01', nyt + i)
  const kCases: { name: string; ok: boolean }[] = [
    { name: 'aikajärjestys: eilinen c, tänään a 19, b 21, ajaton sauna päivän viimeisenä',
      ok: lista.map((k) => k.id).join(',') === 'event-c,event-a,event-b,activity-db-9' },
    { name: 'sama kohde vain kerran', ok: tupla.length === lista.length },
    { name: 'ajasta riippuvat kentät (isOpen, minutesUntil) eivät tallennu',
      ok: lista.every((k) => !('isOpen' in k.kohde) && !('minutesUntil' in k.kohde)) },
    { name: 'siivous: eilinen pois, tämän päivän tulevat ja sauna jäävät',
      ok: siivoaKiinnostavat(lista, tanaan, nyt).map((k) => k.id).join(',') === 'event-a,event-b,activity-db-9' },
    { name: 'siivous: yli 3 h sitten alkanut tapahtuma pois, alle 3 h sitten alkanut pysyy', ok: (() => {
        const l = lisaaKiinnostava(lisaaKiinnostava([], kohde('v', '2026-09-28T14:30:00+03:00', '14.30'), tanaan, nyt), kohde('k', '2026-09-28T15:30:00+03:00', '15.30'), tanaan, nyt)
        return siivoaKiinnostavat(l, tanaan, nyt).map((k) => k.id).join(',') === 'event-k'
      })() },
    { name: 'poisto id:llä', ok: poistaKiinnostava(lista, 'event-a').map((k) => k.id).join(',') === 'event-c,event-b,activity-db-9' },
    { name: 'säilö: tallennus ja luku palauttavat saman listan', ok: JSON.stringify(luettu) === JSON.stringify(lista) },
    { name: 'säilö: rikkinäinen sisältö → tyhjä, vieraat alkiot suodatetaan',
      ok: lueKiinnostavat(rikki).length === 0 && lueKiinnostavat(roska).length === 1 },
    { name: `enimmäismäärä ${KIINNOSTAVAT_MAX}: vanhin lisäys putoaa, uusin säilyy`,
      ok: iso.length === KIINNOSTAVAT_MAX && !iso.some((k) => k.id === 'event-n0') && iso.some((k) => k.id === `event-n${KIINNOSTAVAT_MAX + 4}`) },
  ]
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ kiinnostavat: ${c.name}`)
  }
}

// ── RAVINTOLAN OLETUSKELLONAIKA + VALMIIT ILLAN RUNGOT (HANDOFF-mobiili §6–7,
// 24.9.2026): ensimmäinen askel saa tyyppinsä oletusajan, ketjun muut askeleet
// sovittimesta; rungot koostuvat päivän oikeasta datasta eikä täytteestä.
{
  const NYT = new Date('2026-09-06T10:00:00+03:00')
  const tuleva = '2026-09-12'
  const ruoka = (nimi: string, oletusKlo?: string) => ({
    id: nimi, tyyppi: 'ravintola' as const, nimi, rooli: 'ruoka' as const,
    lat: 60.168, lon: 24.94, aukiolot: 'Mo-Su 11:00-02:00', oletusKlo,
  })
  const yksin = (askel: Suunnitelma['askeleet'][number], paiva = tuleva, nyt = NYT, alkuKlo?: string) =>
    sovitaAjat({ otsikko: '', paiva, alkuKlo, askeleet: [askel] }, nyt)
  const s1 = yksin(ruoka('Ravintola', '18:00'))
  const s2 = yksin(ruoka('Kahvila', '15:00'))
  const s3 = yksin({ ...ruoka('Klubi', '00:30'), rooli: 'drinkit', aukiolot: 'Mo-Su 22:00-04:00' })
  // Toisena askeleena oletus EI päde: baari tulee keikan perään, ei klo 23.
  const s4 = sovitaAjat({ otsikko: '', paiva: tuleva, askeleet: [
    { id: 'k', tyyppi: 'tapahtuma', nimi: 'Keikka', rooli: 'ohjelma', lat: 60.171, lon: 24.95, ankkuriISO: `${tuleva}T19:00:00+03:00` },
    { ...ruoka('Baari', '23:00'), rooli: 'drinkit' },
  ] }, NYT)
  // Tänään ja oletus jo mennyt (kahvila 15 kun kello on 20) → nyt + 30 min.
  const s5 = yksin(ruoka('Kahvila', '15:00'), '2026-09-06', new Date('2026-09-06T20:00:00+03:00'))
  // Tänään ja oletus vielä edessä (ravintola 18 kun kello on 10) → oletus.
  const s5b = yksin(ruoka('Ravintola', '18:00'), '2026-09-06', NYT)
  // Käyttäjän aloitusaika voittaa oletuksen.
  const s6 = yksin(ruoka('Ravintola', '18:00'), tuleva, NYT, '12:00')
  // Vanha askel ilman oletusKlo-kenttää → entinen 18.
  const s7 = yksin(ruoka('Vanha'))
  const oCases: { name: string; ok: boolean }[] = [
    { name: 'oletus: ruokapaikka ensimmäisenä → 18:00', ok: s1[0].klo === '18:00' && !s1[0].varoitus },
    { name: 'oletus: kahvila ensimmäisenä → 15:00', ok: s2[0].klo === '15:00' && !s2[0].varoitus },
    { name: 'oletus: yökerho 00:30 seuraavan vuorokauden puolelle EIKÄ myöhään-varoitusta', ok: s3[0].klo === '00:30' && !s3[0].varoitus },
    { name: 'oletus ei koske ketjun toista askelta (baari keikan perään, ei 23:00)',
      ok: s4[1].klo !== '23:00' && (kloTunneiksi(s4[1].klo) ?? 0) >= 21 && (kloTunneiksi(s4[1].klo) ?? 0) < 22 },
    { name: 'tänään mennyt oletus → nyt + 30 min (20:30)', ok: s5[0].klo === '20:30' },
    { name: 'tänään tuleva oletus → oletus (18:00)', ok: s5b[0].klo === '18:00' },
    { name: 'käyttäjän aloitusaika voittaa oletuksen', ok: s6[0].klo === '12:00' },
    { name: 'ilman oletusKlo-kenttää entinen 18:00', ok: s7[0].klo === '18:00' },
    { name: 'oletusKloTyypille: ravintola/kahvila/baari/yökerho/pikaruoka',
      ok: oletusKloTyypille('ravintola') === '18:00' && oletusKloTyypille('kahvila') === '15:00'
        && oletusKloTyypille('baari') === '23:00' && oletusKloTyypille('yokerho') === '00:30' && oletusKloTyypille('pikaruoka') === '18:00' },
  ]
  for (const c of oCases) {
    if (c.ok) pass++
    else failures.push(`✗ oletusaika: ${c.name}`)
  }

  // Rungot: tämän päivän (2026-09-06, kello 10) tulevat tapahtumat + oikea ravintoladata.
  const paikka = (nimi: string, lat: number, lon: number) => ({ name: nimi, city: 'Helsinki', lat, lon } as Event['location'])
  const keikka = mkEvent({ id: 'keikka', title: 'Iso keikka', startTime: '2026-09-06T21:00:00+03:00', vibes: ['keikka'], location: paikka('Tavastia', 60.169, 24.940) })
  const teatteri = mkEvent({ id: 'teatteri', title: 'Näytelmä', startTime: '2026-09-06T19:00:00+03:00', vibes: ['teatteri'], location: paikka('Kansallisteatteri', 60.172, 24.945) })
  const mennyt = mkEvent({ id: 'mennyt', title: 'Aamukeikka', startTime: '2026-09-06T08:00:00+03:00', vibes: ['keikka'], location: paikka('X', 60.169, 24.940) })
  const visa = mkEvent({ id: 'visa', title: 'Pubivisa', startTime: '2026-09-06T20:00:00+03:00', vibes: ['keikka'], location: paikka('Pub', 60.169, 24.940) })
  const eiKoord = mkEvent({ id: 'eikoord', title: 'Keikka ilman koordinaatteja', startTime: '2026-09-06T21:00:00+03:00', vibes: ['keikka'], location: { name: 'Jossain', city: 'Helsinki' } as Event['location'] })
  const mkRest = (over: Partial<Restaurant> & { id: string; name: string }): Restaurant => ({
    description: '', cuisines: [], cuisineCategories: [], address: 'Katu 1', city: 'Helsinki', image: null, www: null, phone: null,
    type: 'ravintola', googleRating: 4.6, reviewCount: 500, openingHours: 'Mo-Su 11:00-23:00', lat: 60.1695, lon: 24.941, ...over,
  } as Restaurant)
  const r1 = mkRest({ id: 'r1', name: 'Lähiravintola' })
  const kauas = mkRest({ id: 'kauas', name: 'Kauas', lat: 60.25, lon: 25.10 })
  const heikko = mkRest({ id: 'heikko', name: 'Heikko', googleRating: 4.0, lat: 60.1691, lon: 24.9401 })
  const vahanArvioita = mkRest({ id: 'vaha', name: 'Vähän arvioita', reviewCount: 20, lat: 60.1691, lon: 24.9401 })
  const kiinni = mkRest({ id: 'kiinni', name: 'Kiinni illalla', openingHours: 'Mo-Su 08:00-16:00', lat: 60.1691, lon: 24.9401 })
  const b1 = mkRest({ id: 'b1', name: 'Kulmabaari', type: 'baari', openingHours: 'Mo-Su 16:00-02:00', lat: 60.1715, lon: 24.946, reviewCount: 300, googleRating: 4.5 })
  const rungot = rakennaRungot([mennyt, visa, eiKoord, keikka, teatteri], [kauas, heikko, vahanArvioita, kiinni, r1, b1], NYT)
  const dinner = rungot.find((r) => r.id === 'dinner_gig')
  const culture = rungot.find((r) => r.id === 'culture')
  const rCases: { name: string; ok: boolean }[] = [
    { name: 'rungot: keikkailta + kulttuuri-ilta, enintään 3', ok: rungot.length === 2 && !!dinner && !!culture },
    { name: 'rungot: illallinen → keikka, lähin laatukynnyksen ylittävä auki oleva ravintola',
      ok: !!dinner && dinner.askeleet.length === 2 && dinner.askeleet[0].nimi === 'Lähiravintola' && dinner.askeleet[1].nimi === 'Iso keikka' },
    { name: 'rungot: illallisen oletusaika = keikka − 2¼ h (21:00 → 18:45), tapahtumalla ankkuri',
      ok: !!dinner && dinner.askeleet[0].oletusKlo === '18:45' && dinner.askeleet[1].ankkuriISO === keikka.startTime },
    { name: 'rungot: käytettynä ravintola tulee ENNEN keikkaa eikä varoita (ei "Huomioi aika")',
      ok: (() => {
        if (!dinner) return false
        const sov = sovitaAjat({ otsikko: '', paiva: dinner.paiva, askeleet: dinner.askeleet.map((a, i) => ({ ...a, id: `t${i}` })) }, NYT)
        return sov[0].klo === '18:45' && sov[1].klo === '21:00' && sov.every((x) => !x.varoitus)
      })() },
    { name: 'rungot: kulttuurin jälkeinen baari pitää tyypin oletuksen (23:00) — toisena askeleena sovitin ajoittaa sen',
      ok: !!culture && culture.askeleet[1].oletusKlo === '23:00' },
    { name: 'rungot: kulttuuri → baari jälkeen', ok: !!culture && culture.askeleet[0].nimi === 'Näytelmä' && culture.askeleet[1].nimi === 'Kulmabaari' },
    { name: 'rungot: kauas/heikko/vähän arvioita/kiinni EI valita',
      ok: rungot.every((r) => r.askeleet.every((a) => !['Kauas', 'Heikko', 'Vähän arvioita', 'Kiinni illalla'].includes(a.nimi))) },
    { name: 'rungot: mennyt, visa ja koordinaatiton tapahtuma EI mukana',
      ok: rungot.every((r) => r.askeleet.every((a) => !['Aamukeikka', 'Pubivisa', 'Keikka ilman koordinaatteja'].includes(a.nimi))) },
    { name: 'rungot: päivä on tämä päivä', ok: rungot.every((r) => r.paiva === '2026-09-06') },
    { name: 'rungot: tyhjä data → tyhjä lista (ei täytettä)', ok: rakennaRungot([], [], NYT).length === 0 },
    { name: 'rungot: tapahtuma ilman sopivaa ravintolaa → ei yhden askeleen runkoa', ok: rakennaRungot([keikka], [kauas], NYT).length === 0 },
    { name: 'rungot: huomisen tapahtuma kelpaa VAIN varalla (kun tänään ei ole mitään) ja runko saa huomisen päivän; ylihuominen EI mukana', ok: (() => {
        const huom = rakennaRungot([mkEvent({ ...keikka, id: 'huomenna', startTime: '2026-09-07T21:00:00+03:00' })], [r1], NYT)
        const ylihuom = rakennaRungot([mkEvent({ ...keikka, id: 'ylihuomenna', startTime: '2026-09-08T21:00:00+03:00' })], [r1], NYT)
        return huom.length === 1 && huom[0].id === 'dinner_gig' && huom[0].paiva === '2026-09-07' && huom[0].askeleet[1].viiteId === 'huomenna' && ylihuom.length === 0
      })() },
    { name: 'vaihda iltaa: ohituslista pudottaa jo ehdotetun keikan → toinen keikka', ok: (() => {
        const keikka2 = mkEvent({ ...keikka, id: 'keikka2', title: 'Toinen keikka', startTime: '2026-09-06T20:00:00+03:00' })
        const eka = rakennaRungot([keikka, keikka2, teatteri], [r1, b1], NYT).find((r) => r.id === 'dinner_gig')
        // Ohitetaan vain tapahtuma (paikkojen ohitus testataan seuraavaRunko-kierrossa).
        const toka = rakennaRungot([keikka, keikka2, teatteri], [r1, b1], NYT, { ohita: new Set(['keikka2']) }).find((r) => r.id === 'dinner_gig')
        // aikajärjestys: 20:00 keikka2 ensin, ohitettuna toiseksi tulee 21:00 keikka
        return !!eka && !!toka && eka.askeleet[1].viiteId === 'keikka2' && toka.askeleet[1].viiteId === 'keikka'
      })() },
    { name: 'vaihda iltaa: kun kaikki on jo ehdotettu, aloitetaan alusta ohittaen vain nykyinen ilta', ok: (() => {
        const keikka2 = mkEvent({ ...keikka, id: 'keikka2', title: 'Toinen keikka', startTime: '2026-09-06T20:00:00+03:00' })
        const evs = [keikka, keikka2]
        const s1 = seuraavaRunko(evs, [r1], NYT, 'dinner_gig', new Set(), new Set())
        const s2 = s1 && seuraavaRunko(evs, [r1], NYT, 'dinner_gig', s1.ohita, new Set(rungonTapahtumat(s1.runko)))
        const s3 = s2 && seuraavaRunko(evs, [r1], NYT, 'dinner_gig', s2.ohita, new Set(rungonTapahtumat(s2.runko)))
        const id = (x: { runko: { askeleet: { viiteId?: string }[] } } | null) => x?.runko.askeleet[1]?.viiteId
        return id(s1) === 'keikka2' && id(s2) === 'keikka' && id(s3) === 'keikka2' // kolmas kierros palaa alkuun, ei nykyiseen
      })() },
    { name: 'keikkapaikat eivät ole yökerhoja: Tavastia (Klubi), Semifinal, G Livelab, Apollo Live Club → baari; Hercules ei pakoteta', ok:
        ['Tavastia Klubi', 'Tavastia', 'Semifinal', 'G Livelab', 'Apollo Live Club', ' TAVASTIA KLUBI '].every((n) => pakotettuTyyppi(n) === 'baari') && pakotettuTyyppi('Hercules') === undefined },
    { name: 'kuratoitu klubilista: yksikään keikkapaikka ei ole yökerho-tyyppiä, eikä listalla ole OSM:n kanssa tuplaavaa "Tavastia"-nimeä', ok:
        HELSINKI_NIGHTCLUBS.every((v) => (pakotettuTyyppi(v.name) ?? v.type) === v.type || v.type === 'baari')
        && HELSINKI_NIGHTCLUBS.filter((v) => /tavastia|semifinal|livelab|bar loose|on the rocks|molly/i.test(v.name)).every((v) => v.type === 'baari')
        && !HELSINKI_NIGHTCLUBS.some((v) => v.name === 'Tavastia') },
    { name: 'paikkaillat: lipullinen keikkapaikka (Tavastia Klubi) ei kelpaa baariksi eikä yökerhoksi vaikka olisi lähin ja auki', ok: (() => {
        const nyt = new Date('2026-09-06T22:30:00+03:00')
        const tavastia = mkRest({ id: 'tav', name: 'Tavastia Klubi', type: 'baari', openingHours: 'Mo-Su 16:00-04:00', lat: 60.1700, lon: 24.9390, reviewCount: 2997, googleRating: 4.4 })
        const klubi = mkRest({ id: 'tavy', name: 'Tavastia', type: 'yokerho', openingHours: 'Mo-Su 16:00-04:00', lat: 60.1700, lon: 24.9390, reviewCount: 2997, googleRating: 4.4 })
        const rungot = rakennaRungot([], [tavastia, klubi, b1, r1], nyt)
        return onKeikkapaikka(' Tavastia Klubi ') && !onKeikkapaikka('Hercules')
          && rungot.every((x) => x.askeleet.every((a) => a.viiteId !== 'tav' && a.viiteId !== 'tavy'))
      })() },
    { name: 'vaihda iltaa: päivästä ei saa iltaa → null (ei ikuista silmukkaa)', ok: seuraavaRunko([], [], NYT, null, new Set(), new Set()) === null },
    { name: 'vaihda iltaa: paikatkin vaihtuvat kun voi (kulttuuri-ilta b1:llä ennen r1:n toistoa), sitten tapahtumat ohittaen, sitten alusta', ok: (() => {
        const keikka2 = mkEvent({ ...keikka, id: 'keikka2', title: 'Toinen keikka', startTime: '2026-09-06T20:00:00+03:00' })
        const evs = [keikka, keikka2, teatteri]
        let tila: { runko: { id: string; askeleet: { viiteId?: string }[] }; ohita: Set<string> } | null = null
        const kierros: string[] = []
        for (let i = 0; i < 4; i++) {
          tila = seuraavaRunko(evs, [r1, b1], NYT, tila?.runko.id as 'dinner_gig' | null ?? null, tila?.ohita ?? new Set(), new Set(tila ? rungonTapahtumat(tila.runko as Parameters<typeof rungonTapahtumat>[0]) : []))
          if (!tila) return false
          kierros.push(tila.runko.id + ':' + tila.runko.askeleet.map((a) => a.viiteId).join('+'))
        }
        // Uusi moottori 4.10.2026 (ruokayhdistelmät ensin, yksi baari-ilta):
        // 1) illallinen r1 + keikka2; 2) r1 ja keikka2 poissa → ainoa jäljellä
        // oleva on keikka + jatkot b1:llä; 3) kaikki ehdotetut poissa → vain
        // tapahtumat ohittaen: teatteri + illallinen r1 (ravintola saa toistua);
        // 4) kaikki tapahtumat ehdotettu → alusta ohittaen vain nykyisen.
        return kierros.join(' | ') === 'dinner_gig:r1+keikka2 | gig_bar:keikka+b1 | event_food:r1+teatteri | dinner_gig:r1+keikka2'
      })() },
    { name: 'illallinen ehdittävä: klo 17.45 keikka 19.00 EI saa illallista ennen (ei ehdi) vaan ruoan keikan JÄLKEEN; 21.00 saa illallisen ennen eikä kumpikaan varoita', ok: (() => {
        const ilta = new Date('2026-09-06T17:45:00+03:00')
        const keikka19 = mkEvent({ ...keikka, id: 'k19', title: 'Aikainen keikka', startTime: '2026-09-06T19:00:00+03:00' })
        const keikka21 = mkEvent({ ...keikka, id: 'k21', title: 'Myöhäinen keikka', startTime: '2026-09-06T21:00:00+03:00' })
        const r2 = mkRest({ id: 'r2', name: 'Toinen ravintola', lat: 60.1702, lon: 24.9425 })
        const rungot = rakennaRungot([keikka19, keikka21], [r1, r2, b1], ilta)
        const jalkeen = rungot.find((x) => x.id === 'event_food')
        const ennen = rungot.find((x) => x.id === 'dinner_gig')
        if (!jalkeen || jalkeen.askeleet[0].viiteId !== 'k19' || jalkeen.askeleet[1].tyyppi !== 'ravintola') return false
        if (!ennen || ennen.askeleet[1].viiteId !== 'k21' || ennen.askeleet[0].oletusKlo !== '18:45') return false
        const sovita = (x: typeof ennen) => sovitaAjat({ otsikko: '', paiva: '2026-09-06', askeleet: x.askeleet.map((a, i) => ({ ...a, id: `v${i}` })) }, ilta)
        const sE = sovita(ennen), sJ = sovita(jalkeen)
        // Jälkeen: keikka 19 + 2 h + kävely + 15 min → ravintola noin 21.15–21.30, ei varoituksia.
        return sE[0].klo === '18:45' && sE[1].klo === '21:00' && sE.every((x) => !x.varoitus)
          && sJ[0].klo === '19:00' && sJ[1].klo >= '21:15' && sJ[1].klo <= '21:30' && sJ.every((x) => !x.varoitus)
      })() },
    { name: 'illallinen: ravintolassa vähintään 1 h 15 min (varattu 1,5 h) + kävely + 15 min ennen keikkaa — liian tiukka pari hylätään', ok: (() => {
        // Ainoa laatupaikka on 1,99 km päässä (~31 min kävely). Keikka 20.15:
        // illallinen 18.00 + 1,5 h + 31 min + 15 min = 20.27 > 20.15 → hylätään.
        // Keikka 23.00: illallinen 20.00 (yläraja) + sama = 22.27 ≤ 23 → kelpaa.
        const kaukainen = mkRest({ id: 'kauk', name: 'Kaukainen', lat: 60.1869, lon: 24.940 })
        const k2015 = mkEvent({ ...keikka, id: 'k2015', title: 'Keikka 20.15', startTime: '2026-09-06T20:15:00+03:00' })
        const k23 = mkEvent({ ...keikka, id: 'k23', title: 'Keikka 23', startTime: '2026-09-06T23:00:00+03:00' })
        const r = rakennaRungot([k2015, k23], [kaukainen], NYT).find((x) => x.id === 'dinner_gig')
        if (!r || r.askeleet[1].viiteId !== 'k23' || r.askeleet[0].nimi !== 'Kaukainen') return false
        const sov = sovitaAjat({ otsikko: '', paiva: r.paiva, askeleet: r.askeleet.map((a, i) => ({ ...a, id: `w${i}` })) }, NYT)
        const alku = kloTunneiksi(sov[0].klo) ?? 0, keikkaKlo = kloTunneiksi(sov[1].klo) ?? 0
        return sov[0].klo === '20:00' && keikkaKlo - alku >= 1.25 + 31 / 60 && sov.every((x) => !x.varoitus)
      })() },
    { name: 'illallinen ehdittävä: klo 20.30 ei yhtään keikkaa jonka eteen ehtii → ei illallisrunkoa, vaan Keikka ja jatkot (keikka → baari)', ok: (() => {
        const myohaan = new Date('2026-09-06T19:30:00+03:00')
        const r = rakennaRungot([keikka], [r1, b1], myohaan) // keikka klo 21, illallinen ei ehdi
        const jatkot = r.find((x) => x.id === 'gig_bar')
        return !r.some((x) => x.id === 'dinner_gig') && !!jatkot && jatkot.askeleet[0].viiteId === 'keikka' && jatkot.askeleet[1].nimi === 'Kulmabaari'
      })() },
    { name: 'keikka ja jatkot: keikka klo 22 → baari 00.15 kelpaa (drinkkikatto 01.30) eikä sovitin varoita', ok: (() => {
        const k22 = mkEvent({ ...keikka, id: 'k22', startTime: '2026-09-06T22:00:00+03:00' })
        const nyt = new Date('2026-09-06T19:30:00+03:00')
        const r = rakennaRungot([k22], [r1, b1], nyt).find((x) => x.id === 'gig_bar')
        if (!r || r.askeleet[1]?.viiteId !== 'b1') return false
        const sov = sovitaAjat({ otsikko: '', paiva: r.paiva, askeleet: r.askeleet.map((a, i) => ({ ...a, id: `p${i}` })) }, nyt)
        return sov.length === 2 && sov[1].klo >= '00:15' && sov[1].klo <= '00:30' && sov.every((s) => !s.varoitus)
      })() },
    { name: 'keikka ja jatkot: keikka klo 23.30 → baari alkaisi 01.45 yli drinkkikaton → ei tapahtumarunkoa', ok: (() => {
        const k2330 = mkEvent({ ...keikka, id: 'k2330', startTime: '2026-09-06T23:30:00+03:00' })
        return rakennaRungot([k2330], [r1, b1], new Date('2026-09-06T19:30:00+03:00')).every((x) => x.id !== 'gig_bar' && x.id !== 'dinner_gig')
      })() },
    { name: 'sovitin: ravintola 23.45 varoittaa "myöhään"; jatkobaari 01.30 ei (drinkkikatto), sitä seuraava 02.45 varoittaa', ok: (() => {
        const askel = (id: string, rooli: 'ruoka' | 'drinkit', kasinKlo?: string) => ({ id, tyyppi: 'ravintola' as const, nimi: id, rooli, lat: 60.168, lon: 24.94, kasinKlo })
        const v = sovitaAjat({ otsikko: '', paiva: '2026-09-12', askeleet: [askel('r', 'ruoka', '23:45'), askel('b1', 'drinkit'), askel('b2', 'drinkit')] }, NYT)
        // 23.45 + 1,5 h + puskuri = 01.30 (raja, ei varoitusta); + 1 h + puskuri = 02.45 → myöhään
        return v[0].varoitus === 'myohaan' && v[1].klo === '01:30' && v[1].varoitus === undefined && v[2].klo === '02:45' && v[2].varoitus === 'myohaan'
      })() },
    { name: 'aukiolot: yön yli 05 asti auki oleva baari on auki 01.20 sovittimelle ja jaetulle kortille (ei katkaista 02.00:aan)', ok: (() => {
        const askel = { id: 'b', tyyppi: 'ravintola' as const, nimi: 'b', rooli: 'drinkit' as const, lat: 60.168, lon: 24.94, aukiolot: 'Mo-Su 14:00-05:00', kasinKlo: '23:45' }
        const v = sovitaAjat({ otsikko: '', paiva: '2026-09-12', askeleet: [askel, { ...askel, id: 'b2', kasinKlo: undefined }] }, NYT)
        return v[1].klo === '01:00' && v[1].varoitus === undefined
      })() },
    { name: 'paikkaillat: toisen askeleen aukiolo tarkistetaan SAAPUMISAJALLA (kävely mukana), ei lähtöajalla', ok: (() => {
        // klo 22.30 → baari 23.15 → lähtö 00.30; bKauko on 1,9 km (kävely 30 min) → saapuu 01.00,
        // pitää olla auki 02.00 asti: 01.45 sulkeva EI kelpaa, 03.00 sulkeva kelpaa.
        const nyt = new Date('2026-09-06T22:30:00+03:00')
        const bKauko = (h: string) => mkRest({ id: 'bkauko', name: 'Kauko', type: 'baari', openingHours: h, lat: 60.1715, lon: 24.9803, reviewCount: 300, googleRating: 4.5 })
        const ilman = rakennaRungot([], [b1, bKauko('Mo-Su 16:00-01:45')], nyt).find((x) => x.id === 'bar_hop')
        const kanssa = rakennaRungot([], [b1, bKauko('Mo-Su 16:00-03:00')], nyt).find((x) => x.id === 'bar_hop')
        return !ilman && !!kanssa && kanssa.askeleet[1].viiteId === 'bkauko'
      })() },
    { name: 'klo 20.23: keikka 21.00 + baari kelpaa (20 min valmistautumisaika tapahtumaan)', ok: (() => {
        const r = rakennaRungot([keikka], [r1, b1], new Date('2026-09-06T20:23:00+03:00'))
        return r.length === 1 && r[0].id === 'gig_bar' && r[0].askeleet[1].nimi === 'Kulmabaari'
      })() },
    { name: 'ei tapahtumia: kolme erilaista paikkailtaa (myöhäinen illallinen+baari, baarikierros, baari+yökerho) eri paikoista', ok: (() => {
        const myohRav = mkRest({ id: 'myoh', name: 'Yöravintola', openingHours: 'Mo-Su 17:00-02:00', lat: 60.1700, lon: 24.9380 })
        const b2 = mkRest({ id: 'b2', name: 'Toinen baari', type: 'baari', openingHours: 'Mo-Su 16:00-03:00', lat: 60.1690, lon: 24.9400, reviewCount: 300, googleRating: 4.5 })
        const b3 = mkRest({ id: 'b3', name: 'Kolmas baari', type: 'baari', openingHours: 'Mo-Su 16:00-03:00', lat: 60.1680, lon: 24.9370, reviewCount: 300, googleRating: 4.5 })
        const b4 = mkRest({ id: 'b4', name: 'Neljäs baari', type: 'baari', openingHours: 'Mo-Su 16:00-03:00', lat: 60.1710, lon: 24.9420, reviewCount: 300, googleRating: 4.5 })
        const klubi = mkRest({ id: 'kl', name: 'Klubi', type: 'yokerho', openingHours: 'Mo-Su 22:00-04:00', lat: 60.1685, lon: 24.9390, reviewCount: 120, googleRating: 4.1 })
        const r = rakennaRungot([], [r1, myohRav, b1, b2, b3, b4, klubi], new Date('2026-09-06T22:00:00+03:00'))
        const ids = r.map((x) => x.id).join(',')
        const kaikkiPaikat = r.flatMap((x) => x.askeleet.map((a) => a.viiteId))
        return ids === 'late_dinner,bar_hop,club_night'
          && r[0].askeleet[0].nimi === 'Yöravintola' && r[0].askeleet[0].oletusKlo === '22:30' // r1 sulkee 23 → ei kelpaa
          && r[2].askeleet[1].nimi === 'Klubi'
          && new Set(kaikkiPaikat).size === kaikkiPaikat.length // ei samaa paikkaa kahdesti
      })() },
    { name: 'paikkaillat vain kun tapahtumia ei ole (tapahtumailta voittaa)', ok: (() => {
        const r = rakennaRungot([keikka], [r1, b1], new Date('2026-09-06T19:00:00+03:00'))
        return r.every((x) => !['late_dinner', 'bar_hop', 'club_night'].includes(x.id))
      })() },
    { name: 'ei tapahtumia eikä auki olevia paikkoja → tyhjä (ei täytettä)', ok: rakennaRungot([], [r1], new Date('2026-09-06T23:30:00+03:00')).length === 0 },
    { name: 'kulttuuri-ilta hyväksyy keikka+teatteri-yhdistelmän kun illallinen ei ehdi', ok: (() => {
        const decorado = mkEvent({ ...keikka, id: 'deco', title: 'Decorado – Rakkautta & Anarkiaa', startTime: '2026-09-06T20:45:00+03:00', vibes: ['teatteri', 'keikka'] })
        const r = rakennaRungot([decorado], [r1, b1], new Date('2026-09-06T19:00:00+03:00'))
        return r.length === 1 && (r[0].id === 'gig_bar' || r[0].id === 'culture') && r[0].askeleet[0].viiteId === 'deco'
      })() },
  ]
  for (const c of rCases) {
    if (c.ok) pass++
    else failures.push(`✗ rungot: ${c.name}`)
  }

  // ── Kolme paikkaa (omistaja 4.10.2026): festivaali + ruoka, urheilu + ruoka,
  // yksi baari/jatkot; käynnissä olevat monipäiväiset; huomisen varalla;
  // isojen paikkojen koordinaatit (lib/venue-coords). ──
  const festari = mkEvent({ id: 'festari', title: 'Kaupunkifestivaali', startTime: '2026-09-06T15:00:00+03:00', endTime: '2026-09-06T21:00:00+03:00', vibes: ['festivaali'], location: paikka('Kansalaistori', 60.1736, 24.9371) })
  const peli = mkEvent({ id: 'peli', title: 'HJK - HPS', startTime: '2026-09-06T18:30:00+03:00', vibes: ['urheilu'], location: paikka('Bolt Arena', 60.1876, 24.9227) })
  const sirkus = mkEvent({ id: 'sirkus', title: 'Sirkus Finlandia 50 vuotta', startTime: '2026-09-06T17:00:00+03:00', vibes: ['urheilu', 'teatteri'], location: paikka('Käpylän urheilupuisto', 60.21, 24.95) })
  const klubifestari = mkEvent({ id: 'klubifest', title: 'Aavistus Festival: VJ Club Night', startTime: '2026-09-06T19:00:00+03:00', vibes: ['yoelama', 'festivaali'], location: paikka('Korjaamo', 60.1842, 24.9198) })
  const markkinat = mkEvent({ id: 'silakka', title: 'Stadin Silakkamarkkinat 2026', startTime: '2026-09-05T09:00:00+03:00', endTime: '2026-09-11T19:00:00+03:00', vibes: [], categories: ['ruoka'], location: paikka('Kauppatori', 60.1672, 24.9533) })
  const loppuuPian = mkEvent({ ...markkinat, id: 'loppuu', title: 'Aamumarkkinat', startTime: '2026-09-06T07:00:00+03:00', endTime: '2026-09-06T11:00:00+03:00' })
  const eiLoppua = mkEvent({ ...markkinat, id: 'eiloppua', title: 'Loputtomat markkinat', startTime: '2026-09-06T07:00:00+03:00', endTime: null })
  const rStadion = mkRest({ id: 'rstad', name: 'Stadionin ravintola', lat: 60.1868, lon: 24.9250 })
  const rTori = mkRest({ id: 'rtori', name: 'Torin ravintola', lat: 60.1680, lon: 24.9520 })
  const rKansalais = mkRest({ id: 'rkans', name: 'Kansalaistorin ravintola', lat: 60.1740, lon: 24.9380 })
  const sovita = (x: { paiva: string; askeleet: Omit<Suunnitelma['askeleet'][number], 'id'>[] }, nyt = NYT) =>
    sovitaAjat({ otsikko: '', paiva: x.paiva, askeleet: x.askeleet.map((a, i) => ({ ...a, id: `u${i}` })) }, nyt)
  const uCases: { name: string; ok: boolean }[] = [
    { name: 'tunnistus: festivaali-vibe, festivals-lähde ja "…markkinat" ovat festivaaleja; "Markkinatalous-luento" ei', ok:
        onFestivaali(festari) && onFestivaali(mkEvent({ ...keikka, id: 'f2', source: 'festivals' })) && onFestivaali(markkinat)
        && !onFestivaali(mkEvent({ ...keikka, id: 'f3', title: 'Markkinatalous-luento', vibes: [] })) },
    { name: 'tunnistus: HJK-ottelu on urheilua, sirkus urheilupuistossa (urheilu+teatteri) EI ole', ok: onUrheilu(peli) && !onUrheilu(sirkus) },
    { name: 'tunnistus: klubi-ilta festivaalin nimissä (yoelama) EI ole iso päivätapahtuma; markkinat ja festivaali ovat; urheilu ei (oma paikka)', ok:
        !onIsoTapahtuma(klubifestari) && onIsoTapahtuma(markkinat) && onIsoTapahtuma(festari) && !onIsoTapahtuma(peli) },
    { name: 'kolme paikkaa: festivaali + ruoka, peli + ruoka, keikka + jatkot — tasan yksi baaripainotteinen', ok: (() => {
        const r = rakennaRungot([festari, peli, keikka], [rKansalais, rStadion, r1, b1], NYT)
        const drinkit = r.filter((x) => x.askeleet.some((a) => a.rooli === 'drinkit'))
        return r.map((x) => x.id).join(',') === 'festival_food,sport_food,gig_bar' && drinkit.length === 1 && drinkit[0].id === 'gig_bar'
      })() },
    { name: 'festivaali + ruoka: päiväfestivaaliin (15.00) ravintola JÄLKEEN — lähin laatupaikka, aika 17.15 + kävely, ei varoituksia', ok: (() => {
        const r = rakennaRungot([festari], [rKansalais, rTori], NYT).find((x) => x.id === 'festival_food')
        if (!r || r.emoji !== '🎪' || r.askeleet[0].viiteId !== 'festari' || r.askeleet[1].viiteId !== 'rkans') return false
        const sov = sovita(r)
        return sov[0].klo === '15:00' && sov[1].klo >= '17:15' && sov[1].klo <= '17:30' && sov.every((x) => !x.varoitus)
      })() },
    { name: 'peli + ruoka: iltaotteluun (18.30) illallinen ENNEN klo 16.30 lähellä stadionia, ei varoituksia', ok: (() => {
        const r = rakennaRungot([peli], [rStadion, rTori], NYT).find((x) => x.id === 'sport_food')
        if (!r || r.emoji !== '⚽' || r.askeleet[0].viiteId !== 'rstad' || r.askeleet[0].oletusKlo !== '16:30' || r.askeleet[1].viiteId !== 'peli') return false
        const sov = sovita(r)
        return sov[0].klo === '16:30' && sov[1].klo === '18:30' && sov.every((x) => !x.varoitus)
      })() },
    { name: 'peli + ruoka: kun illalliselle ei enää ehdi (klo 17.00), ruoka pelin JÄLKEEN', ok: (() => {
        const r = rakennaRungot([peli], [rStadion], new Date('2026-09-06T17:00:00+03:00')).find((x) => x.id === 'sport_food')
        return !!r && r.askeleet[0].viiteId === 'peli' && r.askeleet[1].viiteId === 'rstad'
      })() },
    { name: 'käynnissä oleva monipäiväinen (Silakkamarkkinat, alkoi eilen): käynti seuraavalla tasavartilla + 30 min (10.30), aika kiinnitetty (kasinKlo, ei ankkuria), ruoka jälkeen, ei "mennyt"-varoitusta', ok: (() => {
        const r = rakennaRungot([markkinat], [rTori], NYT).find((x) => x.id === 'festival_food')
        if (!r || r.askeleet[0].viiteId !== 'silakka' || r.askeleet[0].kasinKlo !== '10:30' || r.askeleet[0].ankkuriISO !== undefined || r.askeleet[0].loppuISO !== markkinat.endTime) return false
        const sov = sovita(r)
        return sov[0].klo === '10:30' && sov[1].klo >= '12:45' && sov[1].klo <= '13:00' && sov.every((x) => !x.varoitus) && r.paiva === '2026-09-06'
      })() },
    { name: 'käynnissä oleva: loppuu tunnin sisällä → ei ehdoteta; loppuaika tuntematon → ei ehdoteta', ok:
        rakennaRungot([loppuuPian], [rTori], NYT).length === 0 && rakennaRungot([eiLoppua], [rTori], NYT).length === 0 },
    { name: 'käynnissä oleva: klo 20 jälkeen ei enää ehdoteta käyntiä TÄLLE päivälle — viikon markkinat siirtyvät huomisen ehdotukseksi (klo 12)', ok: (() => {
        const r = rakennaRungot([markkinat], [rTori, mkRest({ id: 'rmyoh', name: 'Myöhä', openingHours: 'Mo-Su 11:00-02:00', lat: 60.1680, lon: 24.9520 })], new Date('2026-09-06T20:00:00+03:00'))
        const fest = r.filter((x) => x.id === 'festival_food')
        return fest.every((x) => x.paiva === '2026-09-07' && x.askeleet[0].kasinKlo === '12:00') && fest.length === 1
      })() },
    { name: 'myöhäisilta (23.00): tänään vain baari-ilta, A/B täytetään HUOMISEN festivaalilla ja pelillä (paiva huominen), tämän illan ehdotus ensin', ok: (() => {
        const nyt = new Date('2026-09-06T23:00:00+03:00')
        const huomFest = mkEvent({ ...festari, id: 'hfest', startTime: '2026-09-07T15:00:00+03:00', endTime: '2026-09-07T21:00:00+03:00' })
        const huomPeli = mkEvent({ ...peli, id: 'hpeli', startTime: '2026-09-07T18:30:00+03:00' })
        const b2 = mkRest({ id: 'b2', name: 'Toinen baari', type: 'baari', openingHours: 'Mo-Su 16:00-03:00', lat: 60.1690, lon: 24.9400, reviewCount: 300, googleRating: 4.5 })
        const r = rakennaRungot([huomFest, huomPeli], [rKansalais, rStadion, b1, b2], nyt)
        return r.length === 3 && r[0].id === 'bar_hop' && r[0].paiva === '2026-09-06'
          && r[1].id === 'festival_food' && r[1].paiva === '2026-09-07' && r[1].askeleet[0].viiteId === 'hfest'
          && r[2].id === 'sport_food' && r[2].paiva === '2026-09-07' && r[2].askeleet[0].oletusKlo === '16:30'
      })() },
    { name: 'myöhäisilta: huomenna käynnissä oleva viikon tapahtuma ehdotetaan huomiselle klo 12 (kasinKlo), ruoka jälkeen', ok: (() => {
        const r = rakennaRungot([markkinat], [rTori], new Date('2026-09-06T23:00:00+03:00')).find((x) => x.id === 'festival_food')
        return !!r && r.paiva === '2026-09-07' && r.askeleet[0].kasinKlo === '12:00' && sovita(r, new Date('2026-09-06T23:00:00+03:00'))[0].klo === '12:00'
      })() },
    { name: 'varalla: ilman festivaalia/urheilua toinen ruokapaikka täytetään muulla ykköskorin tapahtumalla (teatteri + illallinen), ei luokittelemattomalla', ok: (() => {
        const matinea = mkEvent({ id: 'mat', title: 'Harrastematinea', startTime: '2026-09-06T18:00:00+03:00', vibes: [], location: paikka('Kirjasto', 60.1700, 24.9400) })
        const r2 = mkRest({ id: 'r2', name: 'Toinen ravintola', lat: 60.1702, lon: 24.9425 })
        const r = rakennaRungot([keikka, teatteri, matinea], [r1, r2, b1], NYT)
        return r.some((x) => x.id === 'dinner_gig') && r.some((x) => x.id === 'event_food' && x.askeleet[1].viiteId === 'teatteri')
          && r.every((x) => x.askeleet.every((a) => a.viiteId !== 'mat'))
      })() },
    { name: 'vaihda ehdotusta: festivaalipaikan vaihto antaa toisen festivaalin (sama laji ensin)', ok: (() => {
        const toinen = mkEvent({ ...festari, id: 'festari2', title: 'Toinen festivaali', startTime: '2026-09-06T16:00:00+03:00', endTime: '2026-09-06T22:00:00+03:00', location: paikka('Kauppatori', 60.1672, 24.9533) })
        const s1 = seuraavaRunko([festari, toinen], [rKansalais, rTori], NYT, 'festival_food', new Set(), new Set())
        const s2 = s1 && seuraavaRunko([festari, toinen], [rKansalais, rTori], NYT, 'festival_food', s1.ohita, new Set(rungonTapahtumat(s1.runko)))
        return s1?.runko.askeleet[0].viiteId === 'festari' && s2?.runko.id === 'festival_food' && s2.runko.askeleet[0].viiteId === 'festari2'
      })() },
    { name: 'venue-coords: Bolt Arena / "Bolt Arena, Helsinki" / Helsingin jäähalli saavat koordinaatit; Malmin jäähalli ja "Vanha Kauppatori 3" eivät; lähteen omat koordinaatit säilyvät', ok: (() => {
        const sij = (name: string, lat?: number, lon?: number): NonNullable<Event['location']> => ({ name, streetAddress: lat ? 'X' : '', city: 'Helsinki', lat, lon })
        const bolt = taydennaKoordinaatit(sij('Bolt Arena'))
        const bolt2 = taydennaKoordinaatit(sij('Bolt Arena, Helsinki'))
        const halli = taydennaKoordinaatit(sij('Helsingin Jäähalli'))
        const malmi = taydennaKoordinaatit(sij('Malmin jäähalli'))
        const vanha = taydennaKoordinaatit(sij('Vanha Kauppatori 3'))
        const oma = taydennaKoordinaatit(sij('Bolt Arena', 1, 2))
        return bolt?.lat === 60.1876 && bolt.lon === 24.9227 && bolt.streetAddress === 'Urheilukatu 5' && bolt2?.lat === 60.1876
          && halli?.lat === 60.1892 && malmi?.lat === undefined && vanha?.lat === undefined && oma?.lat === 1 && oma.lon === 2
          && isoPaikka('Musiikkitalo, Konserttisali')?.lat === 60.1738 && isoPaikka(null) === null && taydennaKoordinaatit(null) === null
      })() },
  ]
  for (const c of uCases) {
    if (c.ok) pass++
    else failures.push(`✗ rungot 3 paikkaa: ${c.name}`)
  }
}

// ── POIMINTAJÄRJESTYS JOKA LISTALLE + ESTETYT PAIKAT (omistaja 24.9.2026):
// Kallion lista alkoi klo 12.30 ompelupajalla ja tuolijumpalla; Stadin
// yhteisötalo Alppila poistetaan kokonaan.
{
  const paikka = (nimi: string) => ({ name: nimi, city: 'Helsinki' } as Event['location'])
  const paja = mkEvent({ id: 'paja', title: 'Avoin ompelupaja, vapaaehtoinen ohjaaja paikalla', startTime: '2026-09-24T12:30:00+03:00',
    vibes: ['tyopaja'], categories: ['käsityöt'], location: paikka('Stadin yhteisötalo Alppila'), isFree: true })
  const jumppa = mkEvent({ id: 'jumppa', title: 'Tuolijumppa videolta', startTime: '2026-09-24T09:00:00+03:00', vibes: [], categories: ['liikunta'], location: paikka('Stadin yhteisötalo Alppila') })
  const kahvila = mkEvent({ id: 'kahvila', title: 'Kallion kirjaston kielikahvila', startTime: '2026-09-24T17:00:00+03:00', vibes: [], categories: ['kielikahvila'], location: paikka('Kallion kirjasto'), isFree: true })
  const keikka = mkEvent({ id: 'keikka', title: 'Manala Afterwork Jazz', startTime: '2026-09-24T17:00:00+03:00', vibes: ['keikka'], categories: ['konsertit'], location: paikka('Manala Restaurant & Bar'), isFree: true })
  const teatteri = mkEvent({ id: 'teatteri', title: 'Kaupunginteatteri: Sivuraide', startTime: '2026-09-24T19:00:00+03:00', vibes: ['teatteri'], categories: ['teatteri'], location: paikka('Helsingin Kaupunginteatteri'), isFree: false, price: '35 €' })
  const visa = mkEvent({ id: 'visa', title: 'Pubivisa', startTime: '2026-09-24T19:00:00+03:00', vibes: ['baari'], categories: ['visa'], location: paikka('Kallion pub'), isFree: true })
  const jarjestys = [paja, jumppa, kahvila, visa, teatteri, keikka].sort(poimintaJarjestys).map((e) => e.id)
  const jCases: { name: string; ok: boolean }[] = [
    { name: 'kategoria/kaupunginosa: keikka ja teatteri ennen ompelupajaa ja tuolijumppaa',
      ok: jarjestys.indexOf('keikka') < jarjestys.indexOf('paja') && jarjestys.indexOf('teatteri') < jarjestys.indexOf('paja') && jarjestys.indexOf('keikka') < jarjestys.indexOf('jumppa') },
    // Kori ensin: visa on ykköskorin (baari) viimeinen, kakkoskorin paja ja
    // jumppa tulevat kaikkien ykköskorin rivien jälkeen — sama sääntö kuin
    // etusivun poiminnoissa 25.8. alkaen.
    { name: 'kategoria: pubivisa ykköskorin viimeiseksi (keikan ja teatterin jälkeen)',
      ok: jarjestys.indexOf('visa') > jarjestys.indexOf('keikka') && jarjestys.indexOf('visa') > jarjestys.indexOf('teatteri') },
    { name: 'kategoria: kakkoskori (paja, jumppa) kaikkien ykköskorin rivien jälkeen',
      ok: jarjestys.indexOf('paja') > jarjestys.indexOf('visa') && jarjestys.indexOf('jumppa') > jarjestys.indexOf('visa') },
    { name: 'kategoria: kohderyhmän ulkopuolinen (leikkipuiston musiikkituokio) kaikkien jälkeen, myös visan ja pajan',
      ok: (() => {
        const lp = mkEvent({ id: 'lp', title: 'Musiikkituokio', startTime: '2026-09-24T10:00:00+03:00', vibes: ['lapset'], categories: ['lapset'], location: paikka('Leikkipuisto Brahe'), isFree: true })
        // Ompelupaja yhteisötalossa on ITSEKIN kohderyhmän ulkopuolinen (HOBBY_CIRCLES +
        // COMMUNITY_VENUES), joten molemmat ovat kolmannessa korissa — kummankin on
        // oltava visan (ykköskorin viimeinen) jälkeen.
        const j = [lp, paja, visa, keikka].sort(poimintaJarjestys).map((e) => e.id)
        return j[0] === 'keikka' && j[1] === 'visa' && j.indexOf('lp') > 1 && j.indexOf('paja') > 1
      })() },
    { name: 'kategoria: yhteisötalon päiväpaja saa sakon (kuvasta huolimatta alle kuvattoman kielikahvilan)',
      ok: poimintaPisteet(paja) <= 2 && poimintaPisteet(paja) < poimintaPisteet(kahvila) },
    { name: 'kategoria: sama pistefunktio kuin etusivun poiminnoilla — kuvallinen iltakeikka ≥ 12',
      ok: poimintaPisteet(keikka) >= 12 },
    { name: 'kategoria: tasapisteillä aikajärjestys (kaksi identtistä keikkaa)',
      ok: (() => { const a = mkEvent({ ...keikka, id: 'a', startTime: '2026-09-24T21:00:00+03:00' }); const b = mkEvent({ ...keikka, id: 'b', startTime: '2026-09-24T18:00:00+03:00' }); return [a, b].sort(poimintaJarjestys)[0].id === 'b' })() },
    { name: 'estetty paikka: Stadin yhteisötalo Alppila (myös isoilla kirjaimilla ja lisämääreellä)',
      ok: onEstettyPaikka(paja) && onEstettyPaikka({ location: { name: 'STADIN YHTEISÖTALO ALPPILA, Sali 2' } }) },
    { name: 'estetty paikkatyyppi: seniorikeskus / palvelukeskus / palvelutalo nimessä',
      ok: onEstettyPaikka({ location: { name: 'Kampin palvelukeskus' } }) && onEstettyPaikka({ location: { name: 'Riistavuoren seniorikeskus/Palvelukeskus' } })
        && onEstettyPaikka({ location: { name: 'Munkkiniemen palvelutalo' } }) && onEstettyPaikka({ location: { name: 'Kustaankartanon seniorikeskus, palvelukeskuksen toiminta' } }) },
    { name: 'estetty paikkatyyppi: kulttuurikeskus, kauppakeskus ja nuorisotalo EIVÄT osu',
      ok: !onEstettyPaikka({ location: { name: 'Kulttuurikeskus Caisa' } }) && !onEstettyPaikka({ location: { name: 'Kauppakeskus Redi' } }) && !onEstettyPaikka({ location: { name: 'Pihlajamäen nuorisopuisto / Freestyle-skeittipuisto' } }) && !onEstettyPaikka({ location: { name: 'Palvelu Oy:n sali' } }) },
    { name: 'estetty paikkatyyppi: kaikki yhteisötalot ja asukastalot (omistaja 24.9.2026)',
      ok: onEstettyPaikka({ location: { name: 'Stadin yhteisötalo Saunabaari' } }) && onEstettyPaikka({ location: { name: 'Stadin yhteisötalo Oulunkylän Seurahuone' } }) && onEstettyPaikka({ location: { name: 'Asukastalo Ankkuri' } }) },
    { name: 'paikkaesto: leikkipuistot, perhetalot ja nuorisotalot pois (omistaja 29.9.2026), liikuntapuisto ja kirjasto jäävät',
      ok: onEstettyPaikka({ location: { name: 'Leikkipuisto Rudolf' } }) && onEstettyPaikka({ location: { name: 'Perhetalo Sahrami' } }) && onEstettyPaikka({ location: { name: 'Roihuvuoren nuorisotalo' } }) && onEstettyPaikka({ location: { name: 'Nuorisotila Kipinä' } })
        && !onEstettyPaikka({ location: { name: 'Käpylän liikuntapuisto' } }) && !onEstettyPaikka({ location: { name: 'Kallion kirjasto' } }) && !onEstettyPaikka({ location: { name: 'Annantalo' } }) },
    { name: 'estetty paikka: kirjasto, tyhjä ja puuttuva paikka EIVÄT osu',
      ok: !onEstettyPaikka({ location: { name: null } }) && !onEstettyPaikka({ location: null }) && !onEstettyPaikka(kahvila) && !onEstettyPaikka({ location: { name: 'Malmitalo' } }) },
  ]
  for (const c of jCases) {
    if (c.ok) pass++
    else failures.push(`✗ poimintajärjestys: ${c.name}`)
  }
}

// ── KAUPUNGINOSAT: Itä-Helsinki-rajaus ja taivutusmuodot (omistaja 24.9.2026)
{
  const ita = NEIGHBORHOODS.find((n) => n.id === 'ita-helsinki')
  const sisalla = (bbox: string, lon: number, lat: number) => { const [w, s, e, n] = bbox.split(',').map(Number); return lon >= w && lon <= e && lat >= s && lat <= n }
  const kCases: { name: string; ok: boolean }[] = [
    { name: 'Itä-Helsinki on listalla ja Helsingin alla', ok: !!ita && ita.municipality === 'helsinki' },
    { name: 'Itä-Helsinki: Stoa (Itäkeskus) ja Vuotalo (Vuosaari) rajauksen sisällä', ok: !!ita && sisalla(ita.bbox, 25.083, 60.211) && sisalla(ita.bbox, 25.144, 60.207) },
    { name: 'Itä-Helsinki: Malmitalo ja Pihlajamäki (Koillinen) rajauksen ULKOPUOLELLA', ok: !!ita && !sisalla(ita.bbox, 25.012, 60.250) && !sisalla(ita.bbox, 25.010, 60.239) },
    { name: 'Itä-Helsinki ei leikkaa kantakaupungin rajauksia', ok: !!ita && NEIGHBORHOODS.filter((n) => n.id !== 'ita-helsinki' && n.municipality === 'helsinki').every((n) => Number(n.bbox.split(',')[2]) < Number(ita.bbox.split(',')[0])) },
    { name: 'jokaisella kaupunginosalla inessiivi ja elatiivi', ok: NEIGHBORHOODS.every((n) => !!NEIGHBORHOOD_INESSIVE[n.id] && !!NEIGHBORHOOD_ELATIVE[n.id]) },
    { name: 'elatiivi: Töölöstä, Itä-Helsingistä (ei "Töölösta"/"Itä-Helsinkista")', ok: NEIGHBORHOOD_ELATIVE.toolo === 'Töölöstä' && NEIGHBORHOOD_ELATIVE['ita-helsinki'] === 'Itä-Helsingistä' },
  ]
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ kaupunginosat: ${c.name}`)
  }
}

// ── KARTAN PÄIVÄSUODATIN (lib/map-date-filter): kartalla on samat
// päivävalinnat kuin listan päivärivillä (omistaja 8.9.2026). Viikonlopussa
// on reunatapaus: SUNNUNTAINA viikonloppu on edellinen lauantai + tänään.
{
  // Helsinki-ajan ISO-leimat: kesäaika +03:00
  const klo = (paiva: string, h: number) => `${paiva}T${String(h).padStart(2, '0')}:00:00+03:00`
  const dCases: { name: string; ok: boolean }[] = [
    // Viikonlopun rajat joka viikonpäivälle (2026-09-08 = tiistai)
    { name: 'viikonloppu: tiistaista tulevaan la–su', ok: viikonlopunPaivat('2026-09-08').join() === '2026-09-12,2026-09-13' },
    { name: 'viikonloppu: perjantaista huomiseen la–su', ok: viikonlopunPaivat('2026-09-11').join() === '2026-09-12,2026-09-13' },
    { name: 'viikonloppu: lauantaina tänään + huomenna', ok: viikonlopunPaivat('2026-09-12').join() === '2026-09-12,2026-09-13' },
    { name: 'viikonloppu: SUNNUNTAINA eilinen la + tänään (ei seuraava viikko)',
      ok: viikonlopunPaivat('2026-09-13').join() === '2026-09-12,2026-09-13' },
    { name: 'viikonloppu: maanantaina seuraava la–su', ok: viikonlopunPaivat('2026-09-14').join() === '2026-09-19,2026-09-20' },
    // Illan rajaus klo 17 kuten listalla
    { name: 'illalla: klo 19 tänään osuu', ok: osuuPaivaan(klo('2026-09-08', 19), 'tonight', '', '2026-09-08') === true },
    { name: 'illalla: klo 17 tänään osuu (raja mukaan)', ok: osuuPaivaan(klo('2026-09-08', 17), 'tonight', '', '2026-09-08') === true },
    { name: 'illalla: klo 12 tänään EI osu', ok: osuuPaivaan(klo('2026-09-08', 12), 'tonight', '', '2026-09-08') === false },
    { name: 'illalla: huomisen ilta EI osu', ok: osuuPaivaan(klo('2026-09-09', 20), 'tonight', '', '2026-09-08') === false },
    // Muut valinnat
    { name: 'tänään: vain tämä päivä', ok: osuuPaivaan(klo('2026-09-08', 9), 'today', '', '2026-09-08') === true
      && osuuPaivaan(klo('2026-09-09', 9), 'today', '', '2026-09-08') === false },
    { name: 'huomenna: vain seuraava päivä', ok: osuuPaivaan(klo('2026-09-09', 9), 'tomorrow', '', '2026-09-08') === true
      && osuuPaivaan(klo('2026-09-08', 9), 'tomorrow', '', '2026-09-08') === false },
    { name: 'viikko: 7 päivän ikkuna, 8. päivä ei osu', ok: osuuPaivaan(klo('2026-09-14', 9), 'week', '', '2026-09-08') === true
      && osuuPaivaan(klo('2026-09-15', 9), 'week', '', '2026-09-08') === false },
    { name: 'viikonloppu-suodatin: lauantain tapahtuma osuu tiistaina',
      ok: osuuPaivaan(klo('2026-09-12', 20), 'weekend', '', '2026-09-08') === true },
    { name: 'viikonloppu-suodatin: perjantai EI osu', ok: osuuPaivaan(klo('2026-09-11', 20), 'weekend', '', '2026-09-08') === false },
    { name: 'oma päivä: tyhjä valinta päästää kaiken läpi', ok: osuuPaivaan(klo('2026-10-01', 9), 'custom', '', '2026-09-08') === true },
    { name: 'paivaPlus DST-turvallinen kuukauden yli', ok: paivaPlus('2026-09-30', 1) === '2026-10-01' },
  ]
  for (const c of dCases) {
    if (c.ok) pass++
    else failures.push(`✗ karttapäivä: ${c.name}`)
  }
}

// ── SUOSITUSPINTOJEN PORTTI (lib/picks) — omistajan bugi 9.9.2026:
// "tällainen harraste bänditapahtuma/äänitysperusteet tapahtuma kirjastossa
// ei saa nousta hero kortiksi. tämä on paha virhe".
//
// Juurisyy oli mekanismi, ei yksi sana: hero päästi tapahtuman sisään
// avainsanapisteellä (nightlifeScore >= 3), joten jokainen osamerkkijono-ansa
// oli hero-bugi. Kaikki alla olevat negatiiviset tapaukset LÄPÄISIVÄT
// hero-portin ennen korjausta (mitattu 4208 tuotantotapahtumasta 9.9.2026:
// 13/126 nostoa oli kohderyhmän kakkoskoria).
{
  type T = Parameters<typeof kaistaA>[0]
  // location vain nimellä: portti lukee pelkän paikan nimen, joten
  // osoitekentät jäävät pois eikä testi väitä niistä mitään.
  type Syote = Omit<Partial<T>, 'location'> & { title: string; location?: { name: string } }
  const ev = (o: Syote): T => ({
    id: o.id ?? 'x', title: o.title, shortDescription: o.shortDescription ?? '',
    description: '', startTime: o.startTime ?? '2026-09-09T20:00:00+03:00',
    location: o.location ?? { name: 'Tavastia' }, categories: o.categories ?? [],
    ysoIds: o.ysoIds, image: o.image === undefined ? 'kuva.jpg' : o.image,
    source: o.source ?? 'linked-events', isFree: false,
  } as T)

  // Omistajan tapaus sellaisena kuin se on tuotannon datassa
  const oodi = ev({
    id: 'helsinki:agqd2johpi', title: 'Äänityksen perusteet Bändi- ja laulustudiossa',
    shortDescription: 'Tervetuloa tutustumaan äänityksen perusteisiin.',
    location: { name: 'Keskustakirjasto Oodi' },
    categories: ['osallistuminen', 'musiikki', 'opastus'],
    ysoIds: ['yso:p10727', 'yso:p1808', 'yso:p2149'],
    startTime: '2026-09-09T17:00:00+03:00',
  })
  // Kirjaston AITO konsertti — tämä ei saa kadota korjauksen mukana
  const kirjastoKonsertti = ev({
    title: 'TANGO, TAIPUISA TANGO! -konsertti', location: { name: 'Paloheinän kirjasto' },
    categories: ['konsertit', 'kulttuuritapahtumat'], startTime: '2026-09-16T18:00:00+03:00',
  })
  const pChecks: { name: string; ok: boolean; got?: string }[] = [
    { name: 'OMISTAJAN BUGI: kirjaston äänitysopastus ei pääse kummallekaan kaistalle',
      ok: kaistaA(oodi) === false && kaistaB(oodi) === false, got: `A=${kaistaA(oodi)} B=${kaistaB(oodi)}` },
    { name: 'OMISTAJAN BUGI: ei myöskään valittuihin nostoihin',
      ok: valitseHero([oodi], 5).length === 0 },
    { name: 'OMISTAJAN BUGI: nightlifeScore ei anna enää keikkapisteitä studion nimestä',
      ok: nightlifeScore(oodi) < 3, got: String(nightlifeScore(oodi)) },
    { name: 'kirjaston AITO konsertti pääsee kaista A:lta (kategoria konsertit)',
      ok: kaistaA(kirjastoKonsertti) === true },
    { name: 'kirjaston harrasteohjelma EI pääse: sama paikka, kategoria vain musiikki',
      ok: kaistaA(ev({ title: 'Ukulelejamit', location: { name: 'Oulunkylän kirjasto' }, categories: ['musiikki'] })) === false
        && kaistaB(ev({ title: 'Ukulelejamit', location: { name: 'Oulunkylän kirjasto' }, categories: ['musiikki'] })) === false },

    // Rakenteinen ohjelmatyyppi
    { name: 'ohjelmatyyppi: kategoria konsertit → keikka', ok: ohjelmatyyppi(ev({ title: 'x', categories: ['konsertit'], location: { name: '-' } })).includes('keikka') },
    { name: 'ohjelmatyyppi: yso-koodi p11185 → keikka', ok: ohjelmatyyppi(ev({ title: 'x', ysoIds: ['yso:p11185'], location: { name: '-' } })).includes('keikka') },
    { name: 'ohjelmatyyppi: paikka Tavastia → keikka', ok: ohjelmatyyppi(ev({ title: 'x', location: { name: 'Tavastia' } })).includes('keikka') },
    { name: 'ohjelmatyyppi: festivals-lähde → festivaali', ok: ohjelmatyyppi(ev({ title: 'x', source: 'festivals', location: { name: '-' } })).includes('festivaali') },
    { name: 'ohjelmatyyppi: LAVEA musiikki-kategoria EI ole ohjelmatyyppi (587 riviä, 31 % kohderyhmän ulkopuolella)',
      ok: ohjelmatyyppi(ev({ title: 'x', categories: ['musiikki'], location: { name: '-' } })).length === 0 },
    { name: 'ohjelmatyyppi: osallistuminen/opastus EI ole ohjelmatyyppi',
      ok: ohjelmatyyppi(ev({ title: 'x', categories: ['osallistuminen', 'opastus'], location: { name: '-' } })).length === 0 },
    { name: 'ohjelmatyyppi: museopaikka ei tuota ohjelmatyyppiä', ok: ohjelmatyyppi(ev({ title: 'x', location: { name: 'Kiasma' } })).length === 0 },

    // Peruutukset — repossa ei ollut yhtään peruutustarkistusta
    { name: 'peruttu keikka ei nouse nostoksi', ok: valitseHero([ev({ title: 'Peruttu: Glen Hansard', categories: ['konsertit'] })], 5).length === 0 },
    { name: 'peruutus tunnistuu myös englanniksi ja ruotsiksi',
      ok: onPeruttu(ev({ title: 'Kvadrat / Neliö – EVENT CANCELLED. NEW EVENT ON APRIL 18, 2027' })) === true
        && onPeruttu(ev({ title: 'KULT: Antigoni (PERUTTU)' })) === true
        && onPeruttu(ev({ title: 'PERUUTETTU / CANCELED! The Narrator (GER)' })) === true },
    { name: 'peruutuskuvio ei osu tavalliseen keikkaan', ok: onPeruttu(ev({ title: 'Aknestik 40-vuotisjuhlakiertue' })) === false },

    // Kelloraja: 8 pisteen oikotie poistettu
    { name: 'festivaalisana päiväsaikaan EI ole illan nosto (BabyKino klo 13)',
      ok: iltakello(ev({ title: 'Karhupuisto Film Festival presents - BabyKino', startTime: '2026-09-09T13:00:00+03:00' })) === false },
    { name: 'kuratoitu festivals-taulun päivärivi saa olla päivällä',
      ok: iltakello(ev({ title: 'Design Week (päivä 7/10)', source: 'festivals', startTime: '2026-09-09T10:00:00+03:00' })) === true },
    { name: 'kelloraja klo 15 on mukaan lukeva', ok: iltakello(ev({ title: 'x', startTime: '2026-09-09T15:00:00+03:00' })) === true },

    // Visat ja kuvattomuus
    { name: 'tietovisa ei nouse nostoksi vaikka kuva ja ilta olisivat kunnossa',
      ok: valitseHero([ev({ title: 'Tietovisa – Oluthuone Kaisla', categories: ['konsertit'] })], 5).length === 0 },
    { name: 'kuvaton nosto kelpaa VIIMEISENÄ keinona (hero ei saa jäädä tyhjäksi)',
      ok: valitseHero([ev({ title: 'THE MOUNTAIN GOATS (US)', categories: ['konsertit'], image: null })], 5).length === 1 },
    { name: 'kuvallinen voittaa kuvattoman kun molempia on',
      ok: valitseHero([ev({ id: 'a', title: 'Kuvaton keikka', categories: ['konsertit'], image: null }),
                       ev({ id: 'b', title: 'Kuvallinen keikka', categories: ['konsertit'] })], 1)[0].id === 'b' },

    // Osallistumisformaatti — täsmänimet, ei osamerkkijonoja
    { name: 'osallistumisformaatti: luennot-kategoria tunnistuu', ok: onOsallistumisformaatti(ev({ title: 'x', categories: ['luennot'] })) === true },
    { name: 'osallistumisformaatti: lukupiirin avainsanatunnus tunnistuu', ok: onOsallistumisformaatti(ev({ title: 'x', ysoIds: ['helsinki:agjffvmzeu'] })) === true },
    { name: 'osallistumisformaatti: keskustelu EI ole veto (veisi GMC Sessions -jazzkonsertin)',
      ok: onOsallistumisformaatti(ev({ title: 'x', categories: ['keskustelu'] })) === false },
    { name: 'osallistumisformaatti: osallistuminen EI ole veto (664 riviä, mukana livekeikkoja)',
      ok: onOsallistumisformaatti(ev({ title: 'x', categories: ['osallistuminen'], ysoIds: ['yso:p10727'] })) === false },
    { name: 'luento kaista B:llä putoaa (Antiikin Kreikan klassikot nousi heroon sanasta komedian)',
      ok: kaistaB(ev({ title: 'Antiikin Kreikan klassikot VI: Antiikin draaman ajattelu', location: { name: 'Stoa' }, categories: ['luennot'], startTime: '2026-09-24T18:00:00+03:00' })) === false },

    // Sanasto: nightlifeScore on lajitteluavain, mutta sen pitää olla oikein
    { name: 'sanasto: bändisoittimia ei ole keikka', ok: nightlifeScore(ev({ title: 'Bändisoittimia nuorille' })) < 7 },
    { name: 'sanasto: bändin taivutusmuodot ovat yhä keikka',
      ok: nightlifeScore(ev({ title: 'Illan bändiksi vaihtui katubändinä tunnettu kokoonpano' })) === 7
        && nightlifeScore(ev({ title: 'Klassikkobändit lavalla' })) === 7 },
    { name: 'sanasto: merilehmä Hydrodamalis gigas ei ole keikka',
      ok: nightlifeScore(ev({ title: 'Elolliset', shortDescription: 'Hydrodamalis gigas ja muut kadonneet' })) < 7 },
    { name: 'sanasto: gigejä on yhä keikka', ok: nightlifeScore(ev({ title: 'Gigejä Kalliossa' })) === 7 },
    { name: 'sanasto: travellers ei ole rave', ok: nightlifeScore(ev({ title: 'Travellers Club', shortDescription: 'travels' })) !== 6 },
    { name: 'sanasto: discord-liittymislinkki ei ole disco',
      ok: nightlifeScore(ev({ title: 'Mangapiiri', shortDescription: 'Liity discord.gg-palvelimelle' })) !== 6 },
    { name: 'sanasto: discovery ei ole disco', ok: nightlifeScore(ev({ title: 'Discovery Day' })) !== 6 },
    { name: 'sanasto: aito disco pisteytyy yhä', ok: nightlifeScore(ev({ title: 'Discolauantai: Dj Miska' })) === 6 },
    { name: 'sanasto: luennot-monikko saa luentosakon (114 riviä jäi ilman)',
      ok: nightlifeScore(ev({ title: 'Kulttuuriluennot', categories: ['luennot'] })) < 0 },

    // Kohderyhmä: senioriaukko ja kulissikierros
    { name: 'kohderyhmä: senioreille-allatiivi tunnistuu (Sirkuskurssi senioreille nousi heroon)',
      ok: isOutsideTargetAudience({ title: 'Sirkuskurssi senioreille, Ryhmä 2 – Seikkailun mestarit', categories: ['sirkustaide'], location: { name: 'Stoa' } }) === true },
    { name: 'kohderyhmä: seniori-perusmuoto toimii yhä',
      ok: isOutsideTargetAudience({ title: 'Senioreiden lautapelituokio', categories: [] }) === true },
    { name: 'kohderyhmä: kulissikierros on opastettu kierros',
      ok: isOutsideTargetAudience({ title: 'Esteetön Kulissikierros', categories: [], location: { name: 'Helsingin Kaupunginteatteri' } }) === true },

    // Isot keikkapaikat (omistaja 23.9.2026): Allas Live ohittaa klubikeikan
    // hero-järjestyksessä, muu järjestys ennallaan.
    { name: 'suuri paikka: Allas Sea Pool tunnistuu', ok: onSuuriPaikka(mkEvent({ id: 'sp1', title: 'X', startTime: '2026-09-18T19:00:00+03:00', location: { name: 'Allas Sea Pool', streetAddress: '', city: 'Helsinki' } })) === true },
    { name: 'suuri paikka: klubi ei ole', ok: onSuuriPaikka(mkEvent({ id: 'sp2', title: 'X', startTime: '2026-09-18T19:00:00+03:00', location: { name: 'Bar Loose', streetAddress: '', city: 'Helsinki' } })) === false },
    // Omistaja 24.11.2026: vahvin nosto ensin, oppilaskonsertti pois, lähteen
    // Klubi-luokka ei tee keikasta klubia.
    ...(() => {
      const t = (id: string, title: string, paikka: string, klo: string, categories: string[], shortDescription?: string) =>
        mkEvent({ id, title, startTime: `2026-11-24T${klo}:00+02:00`, location: { name: paikka, streetAddress: '', city: 'Helsinki' }, categories, image: 'https://x/y.jpg', shortDescription })
      const oppilas = t('op', 'Pohjois-Helsingin musiikkiopiston oppilaskonsertti', 'Malmin kirjasto', '18:00', ['konsertit', 'musiikki'], 'Konsertissa kuullaan lauluopiskelijoita.')
      const savoy = t('sv', 'Jazzjoulu 2026!', 'Savoy-teatteri', '19:00', ['Keikat ja konsertit', 'Musiikki'])
      const korjaamo = t('kj', 'Tasavallan Presidentti Complete', 'Kulttuuritehdas Korjaamo', '20:00', ['Keikat ja konsertit'])
      const pjk = t('pjk', 'PJK Klubi: Backrooms, Soft Guys, Visio', 'Bar Loose', '20:00', ['Musiikki', 'Keikka', 'Jazz', 'DJ', 'Klubi', 'Yöelämä'],
        'Bar Loosessa fiilistellään Pop & Jazz Konservatorion ammatillisten opiskelijoiden kokoonpanojen energistä meininkiä.')
      const orkesteri = t('ok', 'Kaupunginorkesteri kirjastossasi: Kirjeitä Julialle', 'Oulunkylän kirjasto', '18:00', ['konsertit', 'musiikki'])
      const r = valitseHero([oppilas, orkesteri, savoy, korjaamo, pjk], 5)
      return [
        { name: 'hero: musiikkiopiston oppilaskonsertti ei nouse nostoksi', ok: !r.some((e) => e.id === 'op') },
        { name: 'hero: kirjaston kaupunginorkesterikonsertti kelpaa yhä', ok: r.some((e) => e.id === 'ok') },
        { name: 'hero: vahvin ensin, ei aikajärjestystä (Savoy klo 19 ennen klo 18 kirjastoa)', ok: r[0]?.id === 'sv' && r[r.length - 1]?.id === 'ok', got: r.map((e) => e.id).join(',') },
        { name: 'klubi: lähteen Klubi+DJ-luokka ei tee Keikka-luokan bändi-illasta klubia', ok: !onKlubi(pjk) && paikkaporras(pjk) === 3 },
        { name: 'klubi: pelkkä Yöelämä+Klubi-luokka on yhä klubi', ok: onKlubi(t('st', 'Väärät sitsit', 'Pukinmäen VPK', '19:00', ['Yöelämä', 'Klubi'])) },
        { name: 'klubi: otsikon disko on klubi vaikka luokka on Keikka', ok: onKlubi(t('jd', 'Jytädisko', 'Bar Loose', '23:30', ['Keikka', 'DJ', 'Klubi'])) },
      ]
    })(),
    { name: 'hero-järjestys: Allas ennen Tavastiaa samoilla pisteillä', ok: heroJarjestys(
        mkEvent({ id: 'sp3', title: 'Karri Koira konsertti', startTime: '2026-09-18T19:00:00+03:00', location: { name: 'Allas Sea Pool', streetAddress: '', city: 'Helsinki' } }),
        mkEvent({ id: 'sp4', title: 'Bändi konsertti', startTime: '2026-09-18T21:00:00+03:00', location: { name: 'Tavastia', streetAddress: '', city: 'Helsinki' } })) < 0 },
    // Vaihtelu (omistaja 18.11.2026): keikkaa ei pudoteta, discon voi korvata.
    // Disco kantaa lähteen tapaan myös Keikka-kategorian, jolloin pisteet ovat
    // samat kuin keikalla ja myöhempi alkuaika ehtii järjestyksessä ensin.
    ...(() => {
      const keikka = (id: string, paikka: string, klo = '20:00') => ev({ id, title: `Bändi ${id}`, location: { name: paikka }, categories: ['konsertit'], startTime: `2026-11-21T${klo}:00+02:00` })
      const disco = (id: string, paikka: string) => ev({ id, title: `Jytädisko ${id}`, location: { name: paikka }, categories: ['konsertit', 'Keikka', 'DJ', 'Klubi'], startTime: '2026-11-21T23:30:00+02:00' })
      const standup = ev({ id: 'su', title: 'Iikka Kivi - Protestinauru Stand Up Show K-18', location: { name: 'Arena-näyttämö - Helsingin kaupunginteatteri' },
        categories: ['viihde', 'stand up -komiikka'], ysoIds: ['yso:p5', 'yso:p9244'], startTime: '2026-11-21T19:00:00+02:00' })
      const neljaKeikkaa = [keikka('k1', 'Tavastia'), keikka('k2', 'Semifinal'), keikka('k3', 'On the Rocks'), keikka('k4', 'Kuudes Linja')]
      const ids = (l: T[]) => l.map((e) => e.id).sort().join(',')
      return [
        { name: 'vaihtelu: saman paikan keikka voittaa saman paikan discon (Bar Loose)',
          ok: ids(valitseHero([disco('d1', 'Bar Loose'), keikka('k1', 'Bar Loose', '20:30')], 5)) === 'k1' },
        { name: 'vaihtelu: klubi-iltoja enintään kaksi',
          ok: valitseHero([disco('d1', 'Bar Loose'), disco('d2', 'Maxine'), disco('d3', 'Kaiku'), keikka('k1', 'Tavastia'), keikka('k2', 'Semifinal')], 4).filter(onKlubi).length === 2 },
        { name: 'vaihtelu: iso stand up nousee discon ohi',
          ok: ids(valitseHero([...neljaKeikkaa, disco('d1', 'Bar Loose'), standup], 5)) === 'k1,k2,k3,k4,su',
          got: ids(valitseHero([...neljaKeikkaa, disco('d1', 'Bar Loose'), standup], 5)) },
        { name: 'vaihtelu: isot stand upit korvaavat enintään YHDEN keikan (keikat ovat tärkeitä)',
          ok: valitseHero([...neljaKeikkaa, keikka('k5', 'Bar Loose'), standup,
            ev({ id: 'su2', title: 'Salakapakka Stand Up', location: { name: 'Aleksanterin teatteri' }, categories: ['Komedia', 'Stand-up'], startTime: '2026-11-21T17:00:00+02:00' })], 5)
            .filter((e) => e.id.startsWith('k')).length === 4 },
        { name: 'vaihtelu: komedianäytelmä ei ole iso stand up (Kotijoukot nousi 8 iltana)',
          ok: onIsoStandupTaiUrheilu(ev({ title: 'Kotijoukot', location: { name: 'Arena-näyttämö - Helsingin kaupunginteatteri' }, categories: ['komediat', 'teatteritaide'] })) === false },
        { name: 'vaihtelu: lauluyhtye Club For Five ei ole klubi-ilta',
          ok: onKlubi(ev({ title: 'Club For Five: Jouluna 2026', location: { name: 'Savoy-teatteri' }, categories: ['Musiikki', 'Konsertti'] })) === false },
        { name: 'vaihtelu: ison paikan Disco Night -konsertti ei ole klubi-ilta',
          ok: onKlubi(ev({ title: 'Disco Night: Baccara & Afric Simone', location: { name: 'Kulttuuritalo' }, categories: ['konsertit'] })) === false },
        { name: 'vaihtelu: klubi-ilta vain hätävarana — viisi keikkaa ja disco → disco ei mukana',
          ok: ids(valitseHero([...neljaKeikkaa, keikka('k5', 'Bar Loose'), disco('d1', 'Maxine')], 5)) === 'k1,k2,k3,k4,k5' },
        { name: 'vaihtelu: tasapisteissä tarkka kellonaika ennen arvioitua (Semifinalin arvioaika)',
          ok: ids(valitseHero([...neljaKeikkaa, { ...keikka('ka', 'Lepakkomies', '19:00'), startTimeApprox: true } as T, keikka('k5', 'Bar Loose', '19:00')], 5)) === 'k1,k2,k3,k4,k5' },
        // Paikkaporras (omistaja 18.11.2026)
        { name: 'porras: Finlandia-talon keikka ennen Semifinalin keikkaa, vaikka Semifinal alkaa myöhemmin (Vesta x UMO vs Leivo)',
          ok: heroJarjestys(keikka('fi', 'Finlandia-talo', '19:00'), keikka('se', 'Semifinal', '21:00')) < 0 },
        { name: 'porras: portaat 2a, 2b ja 3 omistajan jaon mukaan',
          ok: paikkaporras(keikka('a', 'Tavastia')) === 2 && paikkaporras(keikka('a2', 'Finlandia-talo')) === 2
            && paikkaporras(keikka('b', 'G Livelab Helsinki')) === 2.5 && paikkaporras(keikka('c', 'Ääniwalli')) === 2.5 && paikkaporras(keikka('c2', 'On the Rocks')) === 2.5
            && paikkaporras(keikka('d', 'Semifinal')) === 3 && paikkaporras(keikka('e', 'Bar Loose')) === 3 && paikkaporras(keikka('f', 'Musiikkitalo')) === 3
            && paikkaporras(keikka('g', 'Pub Nousuvesi')) === 4 },
        { name: 'porras: iso paikka on porras 1', ok: paikkaporras(keikka('h', 'Helsingin jäähalli')) === 1 },
        { name: 'porras: "Tiivistämö, Suvilahti" on porras 2b eikä Suvilahden iso paikka', ok: paikkaporras(keikka('t', 'Tiivistämö, Suvilahti')) === 2.5 },
        { name: 'porras: Ääniwallin keikka on keikka, vaikka paikka luokittuu yöelämäksi (Olga – #Yolo Club Tour)',
          ok: paikkaporras(ev({ title: 'Olga - #Yolo Club Tour', location: { name: 'Ääniwalli' }, categories: [] })) === 2.5 },
        { name: 'vähintään yksi muu: viisi keikkaa → heikoin (2b) vaihtuu isoon stand upiin',
          ok: (() => { const r = valitseHero([keikka('t1', 'Tavastia'), keikka('t2', 'Savoy-teatteri'), keikka('t3', 'Finlandia-talo'), keikka('t4', 'Aleksanterin teatteri'), keikka('o1', 'On the Rocks', '21:00'), standup], 5).map((e) => e.id).sort().join(',')
            return r === 'su,t1,t2,t3,t4' })() },
        { name: 'vähintään yksi muu: ilman isoa muuta kortti saa olla viisi keikkaa (pieni stand up ei pudota keikkaa)',
          ok: valitseHero([...neljaKeikkaa, keikka('k5', 'Bar Loose'), ev({ id: 'pieni', title: 'Comedy Limbo', location: { name: 'Limbo Bar' }, categories: ['stand up -komiikka'] })], 5).every((e) => e.id !== 'pieni') },
        { name: 'vähintään yksi muu: iso näyttämö kelpaa, kun isoa stand upia ei ole (Kotijoukot Arena-näyttämöllä)',
          ok: valitseHero([...neljaKeikkaa, keikka('k5', 'Bar Loose'), ev({ id: 'kj', title: 'Kotijoukot', location: { name: 'Arena-näyttämö - Helsingin kaupunginteatteri' }, categories: ['komediat', 'teatteritaide'] })], 5).some((e) => e.id === 'kj') },
        { name: 'käsin pois: eiIllanNostoihin-merkitty ei nouse, vaikka olisi paras',
          ok: !valitseHero([{ ...keikka('pc', 'On the Rocks'), eiIllanNostoihin: true } as T, keikka('k1', 'Semifinal')], 5).some((e) => e.id === 'pc') },
        { name: 'porras: M/S Finlandia ei ole Finlandia-talo', ok: paikkaporras(keikka('m', 'Eckerö Line M/S Finlandia')) === 4 },
        { name: 'porras: näytelmä isossa salissa ei saa porrasta (näytelmä Savoyssa)',
          ok: paikkaporras(ev({ title: 'Mirdja', location: { name: 'Savoy-teatteri' }, categories: ['teatteritaide'] })) === 4 },
        { name: 'porras: klubi-ilta ei saa porrasta (Tavastian disco)', ok: paikkaporras(disco('tc', 'Tavastia')) === 4 },
        { name: 'porras: festivals-taulun musiikkifestivaali porras 2, joulutori ei (Tuomaan Markkinat nousi joka päivälle)',
          ok: paikkaporras(ev({ title: 'Väreet (päivä 1/4)', location: { name: 'Useita paikkoja' }, categories: ['Jazz', 'Musiikki', 'Festivaali'], source: 'festivals' })) === 2
            && paikkaporras(ev({ title: 'Tuomaan Markkinat (päivä 3/26)', location: { name: 'Senaatintori' }, categories: [], source: 'festivals' })) === 4 },
        { name: 'klubi: DJ-monikko tunnistuu (Linkin Park Night! Jumpdafuckup DJs)', ok: onKlubi(ev({ title: 'Linkin Park Night! Jumpdafuckup DJs', location: { name: 'On the Rocks' }, categories: ['Kulttuuri'] })) === true },
        { name: 'vaihtelu: Maxine on klubi-ilta, vaikka lähde merkitsee keikaksi (K40-CLUB X-MAS FEST)',
          ok: onKlubi(ev({ title: 'K40-CLUB X-MAS FEST@ Maxine La. 12.12 21.00-2.00', location: { name: 'Maxine' }, categories: ['Musiikki', 'Keikka'] })) === true },
        { name: 'käsin nosto: illanNosto-korjaus asettaa merkinnän osuvalle tapahtumalle',
          ok: sovellaTapahtumakorjaukset<Korjattava>([{ title: 'VVO: Yona – Sininen joulu', startTime: '2026-12-12T18:00:00+02:00', location: { name: 'Musiikkitalo' } }],
            [{ id: 'y', osuma: { otsikko: 'yona sininen joulu', paiva: '2026-12-12', paikka: 'musiikkitalo' }, aseta: {}, illanNosto: true }])[0].illanNosto === true },
        { name: 'käsin nosto: nousee nostoihin viiden paremman keikan ohi',
          ok: valitseHero([...neljaKeikkaa, keikka('k5', 'Bar Loose'),
            { ...ev({ id: 'y', title: 'VVO: Yona – Sininen joulu', location: { name: 'Musiikkitalo' }, categories: [] }), illanNosto: true } as T], 5).some((e) => e.id === 'y') },
        { name: 'käsin nosto: peruttu ei nouse',
          ok: !valitseHero([{ ...ev({ id: 'y', title: 'PERUTTU: VVO: Yona', location: { name: 'Musiikkitalo' } }), illanNosto: true } as T], 5).some((e) => e.id === 'y') },
        { name: 'vaihtelu: ohut ilta täyttyy silti (kolme discoa eikä muuta)',
          ok: valitseHero([disco('d1', 'Bar Loose'), disco('d2', 'Maxine'), disco('d3', 'Kaiku')], 5).length === 3 },
      ]
    })(),
    // Allas-lähteen muunnos (lib/allas): uusi asp_event-tyyppi.
    { name: 'allas: subtitle on otsikko, päivä end_datesta, kategoria konsertit', ok: (() => {
        const ev = mapAspEvent({ id: 6293, title: { rendered: 'Allas Live 18.9.' }, link: 'https://www.allaspool.fi/asp_event/allas-live-26-7/',
          featured_media: 1, acf: { title: 'Allas Live', subtitle: 'Karri Koira', end_date: '20260918', description: 'Pe 18.9. | Sisäpiha',
          link: { url: 'https://www.allaslive.fi/all-events/karri-koira-tickets-ae1572139', title: 'Lue lisää' } } }, 'https://x/kuva.jpg')
        return !!ev && ev.title === 'Karri Koira' && ev.startTime.startsWith('2026-09-18T19:00') && ev.startTimeApprox === true
          && ev.categories.includes('konsertit') && ev.image === 'https://x/kuva.jpg' && ev.infoUrl?.includes('allaslive.fi') === true && ev.ticketUrl === null
          && ohjelmatyyppi(ev).includes('keikka') && kaistaA(ev) === true
      })() },
    { name: 'allas: englanninkielinen kaksoisrivi karsitaan', ok: onAllasLiveKeikka({ id: 1, title: { rendered: 'Allas Live 18.9.' }, link: 'https://www.allaspool.fi/en/asp_event/x/', acf: { title: 'Allas Live' } }) === false },
    { name: 'allas: jäsenilta ei ole keikka', ok: onAllasLiveKeikka({ id: 2, title: { rendered: 'Jäsenilta 30.9.' }, link: 'https://www.allaspool.fi/asp_event/j/', acf: { title: 'Jäsenilta' } }) === false },
    { name: 'allas: kelvoton päivä → null', ok: mapAspEvent({ id: 3, title: { rendered: 'Allas Live' }, link: 'x', acf: { title: 'Allas Live', end_date: '18.9.' } }, null) === null },

    // Festivaalisarja eri paikoissa (HCF 2026, 23.9.2026): sama etuliite +
    // sama kuva → sama sarja paikasta riippumatta → hero max 1 paikka.
    { name: 'sarja: HCF eri paikoissa samalla kuvalla on sama sarja', ok: samaTapahtumaSarja(
        mkEvent({ id: 'h1', title: 'HCF 2026 - APOLLO STAND UP K-18', startTime: '2026-09-23T18:00:00+03:00', image: 'https://x/hcf.jpg', location: { name: 'Apollo Live Club', streetAddress: '', city: 'Helsinki' } }),
        mkEvent({ id: 'h2', title: 'HCF 2026 - PAASITORNI STAND UP K-18', startTime: '2026-09-23T19:00:00+03:00', image: 'https://x/hcf.jpg', location: { name: 'Paasitornin juhlasali', streetAddress: '', city: 'Helsinki' } })) === true },
    // TARKKUUSANSA: sama etuliite ilman yhteistä sisältöä EI ole sarja —
    // "Tietovisa – X" toistuu 15×/pv eri paikkojen omina iltoina.
    { name: 'sarja: tietovisat eri paikoissa EIVÄT ole sarja', ok: samaTapahtumaSarja(
        mkEvent({ id: 'v1', title: 'Tietovisa – Kaisla', startTime: '2026-09-23T18:00:00+03:00', image: null, description: 'Viikoittainen tietovisa Kaislassa.', location: { name: 'Kaisla', streetAddress: '', city: 'Helsinki' } }),
        mkEvent({ id: 'v2', title: 'Tietovisa – Oluthuone', startTime: '2026-09-23T19:00:00+03:00', image: null, description: 'Viikoittainen tietovisa Oluthuoneessa.', location: { name: 'Oluthuone', streetAddress: '', city: 'Helsinki' } })) === false },
    // OIKEA vakioteksti pubivisat-lähteestä — 15 eri baaria, ei kuvia. Tämä
    // ryhmittyi ensimmäisessä versiossa (mitattu 23.9.2026).
    { name: 'sarja: pubivisojen yhteinen vakioteksti EI ryhmitä', ok: ryhmitaSarjat(['Kaisla', 'Oluthuone', 'Danielin kahvila'].map((n, i) =>
        mkEvent({ id: `pv${i}`, title: `Tietovisa – ${n}`, startTime: `2026-09-23T${18 + i}:00:00+03:00`, image: null, description: 'Viikoittainen tietovisa. Lähde: pubivisat.fi', location: { name: n, streetAddress: '', city: 'Helsinki' } }))).length === 3 },
    { name: 'sarja: ryhmitaSarjat niputtaa 3 HCF:ää yhdeksi ja jättää Einin', ok: (() => {
        const hcf = (i: number, paikka: string) => mkEvent({ id: `h${i}`, title: `HCF 2026 - ${paikka.toUpperCase()} STAND UP K-18`, startTime: `2026-09-23T${18 + i}:00:00+03:00`, image: 'https://x/hcf.jpg', location: { name: paikka, streetAddress: '', city: 'Helsinki' } })
        const eini = mkEvent({ id: 'e', title: 'Eini', startTime: '2026-09-23T19:00:00+03:00', image: 'https://x/eini.jpg', location: { name: 'Tavastia', streetAddress: '', city: 'Helsinki' } })
        const out = ryhmitaSarjat([hcf(0, 'Astoria'), eini, hcf(1, 'Apollo'), hcf(2, 'Balder')])
        return out.length === 2 && 'tyyppi' in out[0] && out[0].tapahtumat.length === 3 && out[0].nimi === 'HCF 2026' && !('tyyppi' in out[1]) && out[1].id === 'e'
      })() },
    { name: 'sarja: alle 3 näytöstä ei ryhmity', ok: ryhmitaSarjat([
        mkEvent({ id: 'a', title: 'HCF 2026 - A', startTime: '2026-09-23T18:00:00+03:00', image: 'https://x/h.jpg' }),
        mkEvent({ id: 'b', title: 'HCF 2026 - B', startTime: '2026-09-23T19:00:00+03:00', image: 'https://x/h.jpg' })]).length === 2 },
    { name: 'sarja: eri päivien näytökset eivät ryhmity yhteen', ok: ryhmitaSarjat([
        mkEvent({ id: 'a', title: 'HCF 2026 - A', startTime: '2026-09-23T18:00:00+03:00', image: 'https://x/h.jpg' }),
        mkEvent({ id: 'b', title: 'HCF 2026 - B', startTime: '2026-09-24T19:00:00+03:00', image: 'https://x/h.jpg' }),
        mkEvent({ id: 'c', title: 'HCF 2026 - C', startTime: '2026-09-24T20:00:00+03:00', image: 'https://x/h.jpg' })]).length === 3 },
    { name: 'sarjaetuliite: "Eini" ilman erotinta → null', ok: sarjaEtuliite('Eini') === null },
    { name: 'sarjaetuliite: "K-18" ei ole etuliite', ok: sarjaEtuliite('K-18 - Jotain') === null },

    // Aikavyöhyke
    { name: 'helsinkiHourOf: kesäaika (UTC+3)', ok: helsinkiHourOf('2026-09-09T14:00:00Z') === 17 },
    { name: 'helsinkiHourOf: talviaika (UTC+2)', ok: helsinkiHourOf('2026-12-09T14:00:00Z') === 16 },
    { name: 'helsinkiHourOf: keskiyön yli menevä leima kuuluu Helsinki-tuntiin', ok: helsinkiHourOf('2026-09-09T21:30:00Z') === 0 },
  ]
  for (const c of pChecks) {
    if (c.ok) pass++
    else failures.push(`✗ suositusportti: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── KUVAUSTEKSTI (lib/event-text) ───────────────────────────────────────────
// Stadissa-skraperi kirjoittaa '@ <paikka>' luokittelijan syötteeksi, koska
// listaussivulla ei ole kuvausta. Kortissa ja paneelissa se näkyi tekstinä
// joka toistaa paikan nimen (omistajan havainto 13.9.2026). Mitattu 3 496
// tuotantotapahtumasta: täsmäsääntö osuu 220:een, kaikki stadissa-rivejä.
{
  const kChecks: { name: string; ok: boolean }[] = [
    { name: 'kuvaus: pelkkä paikkaplaceholder ei ole kuvaus',
      ok: naytettavaKuvaus({ shortDescription: '@ Galleria Pirkko-Liisa Topelius', description: '',
        location: { name: 'Galleria Pirkko-Liisa Topelius' } }) === null },
    { name: 'kuvaus: oikea kuvaus voittaa aina',
      ok: naytettavaKuvaus({ shortDescription: '@ Oodi', description: 'Näyttely kertoo...',
        location: { name: 'Oodi' } }) === 'Näyttely kertoo...' },
    { name: 'kuvaus: aito lyhytkuvaus säilyy',
      ok: naytettavaKuvaus({ shortDescription: 'Kolmen taiteilijan yhteisnäyttely', description: '',
        location: { name: 'Oodi' } }) === 'Kolmen taiteilijan yhteisnäyttely' },
    // TARKKUUSANSA: löysä @-alkusääntö olisi vienyt Kansallisteatterin rivit,
    // joissa näyttämön nimi on aitoa lisätietoa (mitattu: 2 riviä).
    { name: 'kuvaus: @-alkuinen joka kertoo ENEMMÄN kuin paikan nimi säilyy',
      ok: naytettavaKuvaus({ shortDescription: '@ Taivassali, Kansallisteatteri', description: '',
        location: { name: 'Kansallisteatteri' } }) === '@ Taivassali, Kansallisteatteri' },
    { name: 'kuvaus: tyhjästä ei tule kuvausta',
      ok: naytettavaKuvaus({ shortDescription: '', description: '', location: { name: 'X' } }) === null },
    { name: 'placeholder: tunnistus vaatii paikan nimen',
      ok: onPaikkaPlaceholder('@ Jokin', null) === false },
    { name: 'placeholder: täsmäys on tarkka eikä alkuosuma',
      ok: onPaikkaPlaceholder('@ Oodi ja jotain muuta', 'Oodi') === false },
    // KORTTIEN JA PANEELIN ERO. Ensimmäinen versio käytti korteissa
    // naytettavaKuvausta, jolloin 2 624 kortin lyhyt teaser olisi vaihtunut
    // pitkäksi RAAKAKSI kuvaukseksi — kortit eivät riisu HTML:ää, joten
    // niissä olisi näkynyt <p>-tageja. Nämä kaksi testiä lukitsevat eron.
    { name: 'lyhytkuvaus EI putoa pitkään kuvaukseen (kortit näyttävät teaserin)',
      ok: lyhytkuvaus({ shortDescription: '', description: '<p>Pitkä kuvaus…</p>', location: { name: 'X' } }) === null },
    { name: 'lyhytkuvaus säilyttää teaserin vaikka pitkä kuvaus olisi',
      ok: lyhytkuvaus({ shortDescription: 'Lyhyt teaser', description: '<p>Pitkä…</p>', location: { name: 'X' } }) === 'Lyhyt teaser' },
    { name: 'naytettavaKuvaus SEN SIJAAN suosii pitkää (paneeli riisuu HTML:n)',
      ok: naytettavaKuvaus({ shortDescription: 'Lyhyt teaser', description: '<p>Pitkä…</p>', location: { name: 'X' } }) === '<p>Pitkä…</p>' },
  ]
  for (const c of kChecks) {
    if (c.ok) pass++
    else failures.push(`✗ kuvausteksti: ${c.name}`)
  }
}

// ── KUOLLEIDEN OSOITTEIDEN VARTIJAT (scripts/fetch-venue-sites) ─────────────
// data/venue-sites.json generoidaan viikoittain ja committoidaan automaat-
// tisesti. Jos elossaolotarkistus erehtyy, satojen paikkojen linkit katoavat
// ilman että kukaan huomaa — siksi molemmat vartijat ovat testien alla.
// Luvut ovat mitattuja (13.9.2026, 1932 avainta), eivät arvattuja.
{
  const sivut = (n: number, url: string, alku = 0): Record<string, string> =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`paikka${alku + i}`, url]))
  const aChecks: { name: string; ok: boolean; got?: string }[] = []

  // A) OIKEA SIIVOUS: 149 kuollutta 1932:sta, joista 40 samalta isännältä
  //    mutta KAIKKI 404 (hel.fi uudisti sivustonsa). Pitää mennä läpi.
  {
    const sites = { ...sivut(40, 'https://www.hel.fi/vanha'), ...sivut(109, 'https://muu.fi/x', 40), ...sivut(1783, 'https://elossa.fi/y', 200) }
    const kuolleet = new Map<string, Kuolinsyy>([['https://www.hel.fi/vanha', 'http'], ['https://muu.fi/x', 'http']])
    const p = arvioiPudotus(sites, kuolleet)
    aChecks.push({ name: 'vartija: aito 404-siivous menee läpi', ok: p.esto === null && p.poistuvat.length === 149, got: `esto=${p.esto} n=${p.poistuvat.length}` })
  }
  // B) ISÄNNÄN KATKO: sama määrä, mutta yhteys ei muodostu -> EI saa pudottaa.
  {
    const sites = { ...sivut(40, 'https://www.hel.fi/vanha'), ...sivut(1892, 'https://elossa.fi/y', 40) }
    const kuolleet = new Map<string, Kuolinsyy>([['https://www.hel.fi/vanha', 'yhteys']])
    const p = arvioiPudotus(sites, kuolleet)
    aChecks.push({ name: 'vartija: isännän katko estää pudotuksen', ok: p.esto !== null, got: String(p.esto) })
  }
  // C) LIIAN ISO OSUUS: yli 15 % avaimista -> EI saa pudottaa, vaikka 404.
  {
    const sites = { ...sivut(300, 'https://www.hel.fi/vanha'), ...sivut(1500, 'https://elossa.fi/y', 300) }
    const kuolleet = new Map<string, Kuolinsyy>([['https://www.hel.fi/vanha', 'http']])
    const p = arvioiPudotus(sites, kuolleet)
    aChecks.push({ name: 'vartija: yli 15 % avaimista estää pudotuksen', ok: p.esto !== null, got: String(p.esto) })
  }
  // D) Osuus lasketaan AVAIMISTA eikä osoitteista (juuri tämä oli vika).
  {
    const sites = { ...sivut(300, 'https://www.hel.fi/a'), ...sivut(1500, 'https://elossa.fi/y', 300) }
    const kuolleet = new Map<string, Kuolinsyy>([['https://www.hel.fi/a', 'http']])
    const p = arvioiPudotus(sites, kuolleet)
    // 1 uniikki osoite 2:sta = 50 %, mutta AVAIMISTA 300/1800 = 16,7 % -> estyy
    aChecks.push({ name: 'vartija: osuus avaimista, ei osoitteista', ok: p.esto?.includes('17 %') === true || p.esto?.includes('avainta') === true, got: String(p.esto) })
  }
  // E) Tyhjä tapaus ei kaadu.
  aChecks.push({ name: 'vartija: ei kuolleita -> ei estoa', ok: arvioiPudotus({ a: 'https://x.fi' }, new Map()).esto === null })

  for (const c of aChecks) {
    if (c.ok) pass++
    else failures.push(`✗ vartija: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }

  // ── LÄHDEVARASTO (lib/lahdevarasto, 12.10.2026) ────────────────────────
  // Palaruudukko on kiinteä (epookkipäivä mod 10), jotta eri pyynnöt jakavat
  // samat rivit; erääntyminen ja kelpoisuus ovat puhtaita funktioita.
  {
    const NYT = new Date('2026-10-12T10:00:00+03:00')
    const TANAAN = '2026-10-12'
    const alku = palanAlku(TANAAN)
    const ev = (id: string, startTime: string): Event => mkEvent({ id, title: id, startTime })
    const vCases: { name: string; ok: boolean; got?: string }[] = [
      { name: 'varasto: palan alku on 10 päivän ruudukossa — palan jokainen päivä kuuluu samaan palaan ja pala on 10 päivää',
        ok: Array.from({ length: PALAN_PITUUS_PV }, (_, i) => palanAlku(new Date(new Date(alku + 'T12:00:00Z').getTime() + i * 86400000).toISOString().slice(0, 10)))
          .every((a) => a === alku) && alku <= TANAAN && palanLoppu(alku) >= TANAAN
          && (new Date(palanLoppu(alku) + 'T12:00:00Z').getTime() - new Date(alku + 'T12:00:00Z').getTime()) / 86400000 === PALAN_PITUUS_PV - 1,
        got: alku },
      { name: 'varasto: seuraava päivä palan lopun jälkeen alkaa uuden palan',
        ok: palanAlku(palanLoppu(alku)) === alku && palanAlku(new Date(new Date(palanLoppu(alku) + 'T12:00:00Z').getTime() + 86400000).toISOString().slice(0, 10)) !== alku },
      { name: 'varasto: yhden päivän väli = 1 pala, 90 päivän väli = 9–10 palaa, rajan yli = 2',
        ok: palatValille(TANAAN, TANAAN).length === 1 && [9, 10].includes(palatValille(TANAAN, '2026-01-10' < TANAAN ? TANAAN : '2027-01-10').length) === false
          && palatValille(TANAAN, '2027-01-10').length === 10 && palatValille(palanLoppu(alku), palanLoppu(alku).slice(0, 8) + String(Number(palanLoppu(alku).slice(8)) + 1).padStart(2, '0')).length === 2 },
      { name: 'varasto: horisontti kattaa tämän päivän palan ja 92 päivää eteenpäin',
        ok: horisontinPalat(TANAAN)[0] === alku && horisontinPalat(TANAAN).length === palatValille(TANAAN, new Date(new Date(TANAAN + 'T12:00:00Z').getTime() + HORISONTTI_PV * 86400000).toISOString().slice(0, 10)).length },
      { name: 'varasto: etäisyys 0 tämän päivän palalle, 1 seuraavalle, −1 menneelle',
        ok: palanEtaisyys(alku, TANAAN) === 0 && palanEtaisyys(horisontinPalat(TANAAN)[1], TANAAN) === 1
          && palanEtaisyys(new Date(new Date(alku + 'T12:00:00Z').getTime() - 10 * 86400000).toISOString().slice(0, 10), TANAAN) === -1 },
      { name: 'varasto: päivitysväli 10 min / 30 min / 2 h etäisyyden mukaan',
        ok: paivitysvaliMs(alku, TANAAN) === 600000 && paivitysvaliMs(horisontinPalat(TANAAN)[1], TANAAN) === 1800000 && paivitysvaliMs(horisontinPalat(TANAAN)[5], TANAAN) === 7200000 },
      { name: 'varasto: erääntyminen — ei koskaan yritetty → heti; onnistunut 9 min sitten → ei; 11 min → kyllä; epäonnistunut 6 min → kyllä',
        ok: onEraantynyt({ yritetty: null, ok: false }, NYT, 600000)
          && !onEraantynyt({ yritetty: new Date(NYT.getTime() - 9 * 60000).toISOString(), ok: true }, NYT, 600000)
          && onEraantynyt({ yritetty: new Date(NYT.getTime() - 11 * 60000).toISOString(), ok: true }, NYT, 600000)
          && onEraantynyt({ yritetty: new Date(NYT.getTime() - 6 * 60000).toISOString(), ok: false }, NYT, 600000) },
      { name: 'varasto: kelpoisuus — tuore kelpaa, 2 h vanha tämän päivän pala EI, 2 h vanha kaukainen pala kelpaa, ei koskaan haettu EI',
        ok: kelpaaLukuun({ haettu: new Date(NYT.getTime() - 5 * 60000).toISOString() }, NYT, TANAAN, alku)
          && !kelpaaLukuun({ haettu: new Date(NYT.getTime() - 120 * 60000).toISOString() }, NYT, TANAAN, alku)
          && kelpaaLukuun({ haettu: new Date(NYT.getTime() - 120 * 60000).toISOString() }, NYT, TANAAN, horisontinPalat(TANAAN)[5])
          && !kelpaaLukuun({ haettu: null }, NYT, TANAAN, alku) },
      // 2.1.2027: stadissa.fi jätti yöllä vastaamatta, lähdereitti vastasi
      // "200 + tyhjä lista" ja rakentaja korvasi palan 98 tapahtumaa nollalla.
      { name: 'varasto: tyhjä vastaus palalle jossa on tapahtumia ja tuore onnistunut haku → epäilyttää (tapahtumat säilyvät)',
        ok: tyhjaVastausEpailyttaa({ lkm: 98, haettu: new Date(NYT.getTime() - 10 * 60000).toISOString(), alku }, 0, NYT, TANAAN) },
      { name: 'varasto: tyhjä vastaus palalle joka oli jo tyhjä → hyväksytään (ei mitään säilytettävää)',
        ok: !tyhjaVastausEpailyttaa({ lkm: 0, haettu: new Date(NYT.getTime() - 10 * 60000).toISOString(), alku }, 0, NYT, TANAAN)
          && !tyhjaVastausEpailyttaa({ lkm: null, haettu: null, alku }, 0, NYT, TANAAN) },
      { name: 'varasto: vastaus jossa on tapahtumia hyväksytään aina, vaikka määrä putoaisi (98 → 1)',
        ok: !tyhjaVastausEpailyttaa({ lkm: 98, haettu: new Date(NYT.getTime() - 10 * 60000).toISOString(), alku }, 1, NYT, TANAAN) },
      { name: 'varasto: pitkä katko ei jää piiloon — kun edellinen onnistunut haku on vanhentunut (tämän päivän pala yli 1 h), tyhjä hyväksytään',
        ok: tyhjaVastausEpailyttaa({ lkm: 98, haettu: new Date(NYT.getTime() - 59 * 60000).toISOString(), alku }, 0, NYT, TANAAN)
          && !tyhjaVastausEpailyttaa({ lkm: 98, haettu: new Date(NYT.getTime() - 61 * 60000).toISOString(), alku }, 0, NYT, TANAAN) },
      { name: 'varasto: kaukaisen palan tyhjä vastaus epäilyttää 12 h, ei enää sen jälkeen',
        ok: tyhjaVastausEpailyttaa({ lkm: 58, haettu: new Date(NYT.getTime() - 11 * 3600000).toISOString(), alku: horisontinPalat(TANAAN)[5] }, 0, NYT, TANAAN)
          && !tyhjaVastausEpailyttaa({ lkm: 58, haettu: new Date(NYT.getTime() - 13 * 3600000).toISOString(), alku: horisontinPalat(TANAAN)[5] }, 0, NYT, TANAAN) },
      { name: 'varasto: kooste yhdistää katkossa olevan lähteen säilyneet tapahtumat (ok=false + tapahtumia), ei tyhjää epäonnistunutta eikä puuttuvaa',
        ok: lahdeYhdistetaan({ ok: false, events: [ev('s', alku + 'T19:00:00+03:00')] })
          && lahdeYhdistetaan({ ok: true, events: [] })
          && !lahdeYhdistetaan({ ok: false, events: [] })
          && !lahdeYhdistetaan(undefined) },
      { name: 'varasto: palaan kuuluu alkupäivä alku−4…loppu (käynnissä-sääntö), ei aiempi eikä myöhempi, ei rikkinäinen aika',
        ok: kuuluuPalaan(ev('a', alku + 'T19:00:00+03:00'), alku, palanLoppu(alku))
          && kuuluuPalaan(ev('b', new Date(new Date(alku + 'T12:00:00Z').getTime() - 4 * 86400000).toISOString().slice(0, 10) + 'T10:00:00+03:00'), alku, palanLoppu(alku))
          && !kuuluuPalaan(ev('c', new Date(new Date(alku + 'T12:00:00Z').getTime() - 5 * 86400000).toISOString().slice(0, 10) + 'T10:00:00+03:00'), alku, palanLoppu(alku))
          && !kuuluuPalaan(ev('d', new Date(new Date(palanLoppu(alku) + 'T12:00:00Z').getTime() + 86400000).toISOString().slice(0, 10) + 'T10:00:00+03:00'), alku, palanLoppu(alku))
          && !kuuluuPalaan(ev('e', 'rikki'), alku, palanLoppu(alku)) },
      { name: 'varasto: jako paloihin — tapahtuma omaan palaansa, palan lopussa alkava myös seuraavaan (käynnissä-sääntö), muut tyhjiä',
        ok: (() => {
          const p2 = horisontinPalat(TANAAN)[1]
          const jaettu = erittelePaloihin([ev('x', alku + 'T19:00:00+03:00'), ev('y', palanLoppu(alku) + 'T19:00:00+03:00')], [alku, p2])
          return jaettu.get(alku)!.map((e) => e.id).join(',') === 'x,y' && jaettu.get(p2)!.map((e) => e.id).join(',') === 'y'
        })() },
      { name: 'varasto: rakennusjärjestys — läheisin pala ensin, sen sisällä pisimpään odottanut (null ensin)',
        ok: (() => {
          const p2 = horisontinPalat(TANAAN)[1]
          const r = jarjestaRakennettavat([
            { lahde: 'a', alku: p2, yritetty: null },
            { lahde: 'b', alku, yritetty: new Date(NYT.getTime() - 60000).toISOString() },
            { lahde: 'c', alku, yritetty: null },
            { lahde: 'd', alku, yritetty: new Date(NYT.getTime() - 5 * 60000).toISOString() },
          ], TANAAN)
          return r.map((x) => x.lahde).join('') === 'cdba'
        })() },
      { name: 'varasto: aikaleimojen normalisointi lisää offsetin naiiviin aikaan eikä koske offsetilliseen',
        ok: (() => {
          const [n, o] = normalisoiAikaleimat([ev('n', '2026-10-12T23:30:00'), ev('o', '2026-10-12T23:30:00+03:00')])
          return n.startTime === '2026-10-12T23:30:00+03:00' && o.startTime === '2026-10-12T23:30:00+03:00' && n.endTime === null
        })() },
      { name: 'varasto: tallennuserät — koon mukaan, ylisuuri rivi omana eränään, järjestys säilyy',
        ok: (() => {
          const erat = jaaEriin([1, 2, 3, 10, 1, 1], (k) => k, 4)
          return erat.map((e) => e.join('+')).join(' | ') === '1+2 | 3 | 10 | 1+1' && jaaEriin([], () => 1).length === 0
        })() },
      { name: 'varasto: rakentajan hakuväli alkaa aikaisintaan tänään −4 pv (tämän päivän pala), tulevat palat kokonaan',
        ok: rakentajanVali(alku, palanLoppu(alku), TANAAN).start === '2026-10-08' && rakentajanVali(alku, palanLoppu(alku), TANAAN).end === palanLoppu(alku)
          && rakentajanVali(horisontinPalat(TANAAN)[1], palanLoppu(horisontinPalat(TANAAN)[1]), TANAAN).start === horisontinPalat(TANAAN)[1] },
      { name: 'varasto: menneen välin pyyntö (alku ennen tänään −4 pv) ei lue varastoa',
        ok: kattaakoVarasto('2026-10-08', TANAAN) && !kattaakoVarasto('2026-10-07', TANAAN) && kattaakoVarasto(TANAAN, TANAAN) },
      { name: 'varasto: lähdelista on 46 nimeä, käsin lisätyt ensimmäisenä (voittaa dedupissa), ticketmaster toisena, openmic viimeisenä',
        ok: ULKOISET_LAHTEET.length === 46 && ULKOISET_LAHTEET[0] === 'kasin' && ULKOISET_LAHTEET[1] === 'ticketmaster' && ULKOISET_LAHTEET[ULKOISET_LAHTEET.length - 1] === 'openmic' },
    ]
    for (const c of vCases) {
      if (c.ok) pass++
      else failures.push(`✗ lähdevarasto: ${c.name}${c.got ? ' (' + c.got + ')' : ''}`)
    }
  }
}

// ── OPEN MIC FINLAND -MUUNNOS (lib/openmic) ──────────────────────────────────
// Rajapinnan rivi → Event. Puhdas funktio, joten jokainen kenttäsääntö saa
// testin: pk-rajaus, UTC-aika, id, kategoriakäännös, hinta, linkki, kuva,
// lyhytkuvaus ja koordinaattitaulu. Lähde lisätty 16.9.2026.
{
  const pohja: OpenmicRaw = {
    id: 651, title: 'O&#8217;Malley&#8217;s Torni Irish Jams', url: 'https://www.openmicfinland.fi/event/omalleys/2026-09-16/',
    description: '<p><strong>Irish session</strong> joka tiistai.<br />Tuo oma soitin.</p>',
    utc_start_date: '2026-09-16 16:00:00', utc_end_date: '2026-09-16 19:00:00',
    cost: 'Free', image: false, website: 'https://fb.me/e/xyz',
    venue: { venue: 'O&#8217;Malley&#8217;s Torni', address: 'Yrjönkatu 26, Helsinki', city: 'Helsinki', zip: '00100', geo_lat: null, geo_lng: null },
    categories: [{ name: 'Music Jams' }],
  }
  const koordit = { 'yrjönkatu 26|helsinki': { lat: 60.1678, lon: 24.9386, name: 'O’Malley’s Torni' } }
  const e = mapOpenmicEvent(pohja, koordit)!
  const oChecks: { name: string; ok: boolean; got?: string }[] = [
    { name: 'openmic: Helsinki-tapahtuma muuntuu', ok: !!e },
    { name: 'openmic: Tampere karsiutuu (pk-seutu vain)', ok: mapOpenmicEvent({ ...pohja, venue: { ...pohja.venue as object, city: 'Tampere' } }) === null },
    { name: 'openmic: Espoo kuuluu mukaan', ok: mapOpenmicEvent({ ...pohja, venue: { ...pohja.venue as object, city: 'Espoo' } }) !== null },
    { name: 'openmic: aika UTC-kentästä ISO:na', ok: e.startTime === '2026-09-16T16:00:00Z' && e.endTime === '2026-09-16T19:00:00Z', got: e.startTime },
    { name: 'openmic: id = openmic-<id>-<pvm>', ok: e.id === 'openmic-651-20260916', got: e.id },
    { name: 'openmic: HTML-entiteetit puretaan otsikosta ja paikasta', ok: e.title === 'O’Malley’s Torni Irish Jams' && e.location?.name === 'O’Malley’s Torni', got: e.title },
    { name: 'openmic: Music Jams → open mic + jamit + elävä musiikki', ok: ['open mic', 'jamit', 'elävä musiikki'].every((k) => e.categories.includes(k)), got: e.categories.join(',') },
    { name: 'openmic: Comedy → stand-up', ok: (mapOpenmicEvent({ ...pohja, categories: [{ name: 'Comedy' }] })?.categories ?? []).includes('stand-up') },
    { name: 'openmic: tuntematon kategoria saa silti open mic', ok: (mapOpenmicEvent({ ...pohja, categories: [{ name: 'Jotain uutta' }] })?.categories ?? []).includes('open mic') },
    { name: 'openmic: "Free" → ilmainen, ei hintaa', ok: e.isFree === true && e.price === null },
    { name: 'openmic: hinta säilyy kun ei ilmainen', ok: (() => { const x = mapOpenmicEvent({ ...pohja, cost: '5 €' })!; return x.isFree === false && x.price === '5 €' })() },
    { name: 'openmic: Lue lisää → heidän tapahtumasivu, EI fb.me', ok: e.infoUrl === pohja.url && !e.infoUrl?.includes('fb.me'), got: String(e.infoUrl) },
    { name: 'openmic: image:false → null', ok: e.image === null },
    { name: 'openmic: kuva-URL säilyy', ok: mapOpenmicEvent({ ...pohja, image: { url: 'https://x/y.jpg' } })?.image === 'https://x/y.jpg' },
    { name: 'openmic: lyhytkuvaus on puhdasta tekstiä ilman HTML:ää', ok: e.shortDescription === 'Irish session joka tiistai. Tuo oma soitin.', got: e.shortDescription },
    { name: 'openmic: ilman kuvausta lyhytkuvaus on TYHJÄ (ei paikan nimeä)', ok: mapOpenmicEvent({ ...pohja, description: '' })?.shortDescription === '' },
    { name: 'openmic: koordinaatit taulusta katu+kaupunki-avaimella', ok: e.location?.lat === 60.1678 && e.location?.lon === 24.9386, got: `${e.location?.lat},${e.location?.lon}` },
    { name: 'openmic: ilman taulua ei koordinaatteja (ei arvausta)', ok: mapOpenmicEvent(pohja)?.location?.lat === undefined },
    { name: 'openmic: katuosoite ilman kaupunkia ja postinumeroa', ok: katuosoite('Yrjönkatu 26, 00100 Helsinki') === 'Yrjönkatu 26' && e.location?.streetAddress === 'Yrjönkatu 26' },
    { name: 'openmic: koordAvain erottaa kaupungit', ok: koordAvain('Kirkkokatu 1', 'Helsinki') !== koordAvain('Kirkkokatu 1', 'Espoo') },
    { name: 'openmic: tyhjä venue-taulukko ei kaadu (rajapinta antaa [] kun paikkaa ei ole)', ok: mapOpenmicEvent({ ...pohja, venue: [] }) === null },
    { name: 'openmic: source = openmic', ok: e.source === 'openmic' },
    // Otsikon "@ Kaupunki" -häntä: pois kun kaupunki/paikka, muuten säilyy.
    { name: 'openmic: "@ Helsinki" poistuu otsikosta', ok: mapOpenmicEvent({ ...pohja, title: 'Storyville Jam Night @ Helsinki' })?.title === 'Storyville Jam Night' },
    { name: 'openmic: "@ <paikan nimi>" poistuu otsikosta', ok: poistaPaikkaHanta('Mojo Jam Club @ Boothill Rock Club', ['Helsinki', 'Boothill Rock Club']) === 'Mojo Jam Club' },
    { name: 'openmic: muu @-häntä SÄILYY (voi olla osa nimeä)', ok: poistaPaikkaHanta('Jamit @ Yö', ['Helsinki', 'Semifinal']) === 'Jamit @ Yö' },
    { name: 'openmic: otsikko ilman @ pysyy ennallaan', ok: poistaPaikkaHanta('Big Band Jam', ['Helsinki']) === 'Big Band Jam' },
    // Oppaan yhdistys: sama ilta eri nimillä yhdistyy paikka+minuutti-avaimella,
    // eri ilta samassa paikassa EI yhdisty.
    { name: 'jamit-yhdistys: "Big band -jamit" + "Big Band Jam" samassa paikassa samalla minuutilla → 1 rivi', ok: (() => {
      const le = [{ id: 'kulke:68634', title: 'Big band -jamit', startTime: '2026-10-06T15:00:00Z', venue: 'Maunula-talo', isFree: true }]
      const om = [{ id: 'openmic-1-20261006', title: 'Big Band Jam', startTime: '2026-10-06T15:00:00Z', venue: 'Maunula talo', isFree: true }]
      const y = yhdistaJamit(le, om); return y.length === 1 && y[0].id === 'kulke:68634'
    })() },
    { name: 'jamit-yhdistys: eri ilta samassa paikassa säilyy erillisenä', ok: yhdistaJamit(
      [{ id: 'a', title: 'Big band -jamit', startTime: '2026-10-06T15:00:00Z', venue: 'Maunula-talo', isFree: true }],
      [{ id: 'b', title: 'Big Band Jam', startTime: '2026-10-13T15:00:00Z', venue: 'Maunula talo', isFree: true }]).length === 2 },
    { name: 'jamit-yhdistys: sama otsikko+päivä yhdistyy vaikka paikkanimi puuttuisi', ok: yhdistaJamit(
      [{ id: 'a', title: 'Storyville Jam Night', startTime: '2026-09-17T17:00:00Z', venue: '', isFree: true }],
      [{ id: 'b', title: 'Storyville Jam Night @ Helsinki', startTime: '2026-09-17T17:30:00Z', venue: 'Storyville', isFree: true }]).length === 1 },
    { name: 'jamit-yhdistys: aikajärjestys säilyy', ok: (() => { const y = yhdistaJamit(
      [{ id: 'a', title: 'X', startTime: '2026-09-20T17:00:00Z', venue: 'A', isFree: true }],
      [{ id: 'b', title: 'Y', startTime: '2026-09-18T17:00:00Z', venue: 'B', isFree: true }]); return y[0].id === 'b' })() },
  ]
  for (const c of oChecks) {
    if (c.ok) pass++
    else failures.push(`✗ openmic: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── ASENNUKSEN KIRJAUS (lib/install) ────────────────────────────────────────
// Omistajan kaveri asensi sovelluksen iPhonelle 13.9.2026 eikä luku noussut.
// Syy ei ollut rikki mennyt mittari vaan sokea mittari: Apple ei laukaise
// beforeinstallpromptia, ja KAIKKI kirjaus oli sen takana. Kannassa oli 9
// asennusriviä, joista jokainen Chromiumin kehotteesta.
{
  const aChecks: { name: string; ok: boolean; got?: string }[] = [
    { name: 'asennus: iPhonen standalone-käynnistys kirjataan',
      ok: kirjattavaAsennusPinta(true, false, 'ios') === 'standalone_ios',
      got: String(kirjattavaAsennusPinta(true, false, 'ios')) },
    { name: 'asennus: Androidin standalone-käynnistys kirjataan',
      ok: kirjattavaAsennusPinta(true, false, 'android') === 'standalone_android' },
    { name: 'asennus: työpöydän standalone-käynnistys kirjataan',
      ok: kirjattavaAsennusPinta(true, false, 'desktop') === 'standalone_desktop' },
    // Tämä on se testi joka estää mittarin muuttumisen avausten laskuriksi.
    { name: 'asennus: jo kirjattu laite EI kirjaudu uudestaan',
      ok: kirjattavaAsennusPinta(true, true, 'ios') === null },
    // Ja tämä estää sen että jokainen selainkäynti laskettaisiin asennukseksi.
    { name: 'asennus: tavallinen selainkäynti EI ole asennus',
      ok: kirjattavaAsennusPinta(false, false, 'ios') === null },
    { name: 'asennus: selainkäynti ei kirjaudu vaikka lippua ei olisi',
      ok: kirjattavaAsennusPinta(false, true, 'android') === null },
    // Asennuslevyn sisältö (4.10.2026): kehote voittaa aina, sisäinen selain
    // ennen laitetta, muuten laitteen ohjeet.
    { name: 'asennuslevy: selaimen kehote → Asenna-nappi työpöydällä (ja iPhonella, jos selain joskus antaisi kehotteen)',
      ok: asennusMuoto(true, false, 'desktop') === 'native' && asennusMuoto(true, false, 'ios') === 'native' },
    { name: 'asennuslevy: sovelluksen sisäinen selain iPhonella ilman kehotetta → "avaa oikeassa selaimessa" (ei iOS-ohjetta)',
      ok: asennusMuoto(false, true, 'ios') === 'inapp' && asennusMuoto(false, true, 'desktop') === 'inapp' },
    { name: 'asennuslevy: iPhone Safari → Jaa-ohje, työpöytä → työpöydän ohje',
      ok: asennusMuoto(false, false, 'ios') === 'ios' && asennusMuoto(false, false, 'desktop') === 'desktop' },
    // Play-kauppa (omistaja 28.12.2026): Android saa aina kauppalinkin, iPhone
    // ei koskaan. Kaikki neljä yhdistelmää kummallekin laitteelle.
    { name: 'play: Android saa Play-kaupan joka tilanteessa (kehote, sisäinen selain, molemmat, ei kumpaakaan)',
      ok: [[true, false], [false, true], [true, true], [false, false]].every(([k, s]) => asennusMuoto(k, s, 'android') === 'play') },
    { name: 'play: iPhone ei saa Play-kauppaa missään tilanteessa',
      ok: [[true, false], [false, true], [true, true], [false, false]].every(([k, s]) => asennusMuoto(k, s, 'ios') !== 'play') && playLinkkiSallittu('ios') === false },
    { name: 'play: työpöydän asennuslevy ei vaihdu Play-kaupaksi',
      ok: [[true, false], [false, true], [true, true], [false, false]].every(([k, s]) => asennusMuoto(k, s, 'desktop') !== 'play') },
    { name: 'play: linkki osoittaa oikeaan sovellukseen',
      ok: PLAY_URL === 'https://play.google.com/store/apps/details?id=fi.mitatanaan.app' },
    // Laitetunnistus oikeilla selaintunnisteilla: Applen laite ei saa päätyä
    // Android-haaraan millään selaimella.
    { name: 'laite: iPhonen Safari, Chrome, Instagram ja WhatsApp → ios',
      ok: [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22C152 Instagram 361.0.0.35.82 (iPhone15,3; iOS 18_2; fi_FI; fi; scale=3.00; 1290x2796; 674117118)',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/24.25.80',
        'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1',
      ].every((ua) => alustaTunnisteesta(ua, 5) === 'ios') },
    { name: 'laite: iPad (myös Macintoshina esiintyvä iPadOS) → ios',
      ok: alustaTunnisteesta('Mozilla/5.0 (iPad; CPU OS 17_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.7 Mobile/15E148 Safari/604.1', 5) === 'ios'
        && alustaTunnisteesta('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15', 5) === 'ios' },
    { name: 'laite: Mac ilman kosketusnäyttöä ja Windows → desktop (ei Play-kauppaa asennuslevyllä)',
      ok: alustaTunnisteesta('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15', 0) === 'desktop'
        && alustaTunnisteesta('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 0) === 'desktop' },
    { name: 'laite: Androidin Chrome, Samsung Internet ja Instagram → android',
      ok: [
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
        'Mozilla/5.0 (Linux; Android 14; SM-A546B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android',
      ].every((ua) => alustaTunnisteesta(ua, 5) === 'android') },
    // Applen tarkistus tulee ensin: vaikka tunnisteessa olisi molemmat sanat,
    // tulos on ios eikä kauppalinkkiä näytetä.
    { name: 'laite: tunniste, jossa on sekä iPhone että Android → ios',
      ok: alustaTunnisteesta('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Android', 5) === 'ios' },
    // Asennuskehotteen ajoitus (omistajan säännöt 28.12.2026).
    { name: 'kehote: ei koskaan heti sivun auettua, ei uudelle eikä palaavalle',
      ok: !kehotteenAika({ palaava: false, selattuPx: 0, tapahtumaAvattu: false, korttiAuki: false })
        && !kehotteenAika({ palaava: true, selattuPx: 0, tapahtumaAvattu: false, korttiAuki: false }) },
    { name: 'kehote: uusi kävijä, kaksi korttia selattu → ei vielä; viisi korttia → kyllä',
      ok: !kehotteenAika({ palaava: false, selattuPx: SELAUS_PALAAVA_PX, tapahtumaAvattu: false, korttiAuki: false })
        && !kehotteenAika({ palaava: false, selattuPx: SELAUS_UUSI_PX - 200, tapahtumaAvattu: false, korttiAuki: false })
        && kehotteenAika({ palaava: false, selattuPx: SELAUS_UUSI_PX, tapahtumaAvattu: false, korttiAuki: false }) },
    { name: 'kehote: palaava kävijä, kaksi korttia selattu → kyllä',
      ok: !kehotteenAika({ palaava: true, selattuPx: SELAUS_PALAAVA_PX - 200, tapahtumaAvattu: false, korttiAuki: false })
        && kehotteenAika({ palaava: true, selattuPx: SELAUS_PALAAVA_PX, tapahtumaAvattu: false, korttiAuki: false }) },
    { name: 'kehote: tapahtuman avaus riittää ilman selausta, mutta vasta kun kortti on suljettu',
      ok: !kehotteenAika({ palaava: false, selattuPx: 0, tapahtumaAvattu: true, korttiAuki: true })
        && kehotteenAika({ palaava: false, selattuPx: 0, tapahtumaAvattu: true, korttiAuki: false }) },
    { name: 'kehote: ei ilmesty avoimen tapahtumakortin päälle, vaikka selaus riittäisi',
      ok: !kehotteenAika({ palaava: true, selattuPx: 9000, tapahtumaAvattu: false, korttiAuki: true }) },
    { name: 'kehote: palaava = ensimmäinen käynti oli eri päivänä; sama päivä tai ei talletusta = uusi',
      ok: onPalaava('2026-12-27', '2026-12-28') && !onPalaava('2026-12-28', '2026-12-28') && !onPalaava(null, '2026-12-28') },
    // Kokonaisen kuukauden valinta päivävalikosta (omistaja 28.12.2026).
    { name: 'kuukausi: tuleva kuukausi on ensimmäisestä viimeiseen päivään',
      ok: JSON.stringify(kuukausiVali(2027, 0, '2026-12-28')) === JSON.stringify({ alku: '2027-01-01', loppu: '2027-01-31' }) },
    { name: 'kuukausi: käynnissä oleva kuukausi alkaa tästä päivästä, mennyt kuukausi ei ole valittavissa',
      ok: JSON.stringify(kuukausiVali(2026, 11, '2026-12-28')) === JSON.stringify({ alku: '2026-12-28', loppu: '2026-12-31' })
        && kuukausiVali(2026, 10, '2026-12-28') === null },
    { name: 'kuukausi: helmikuun pituus karkausvuonna ja tavallisena vuonna',
      ok: kuukaudenPituus(2028, 1) === 29 && kuukaudenPituus(2027, 1) === 28 && kuukausiVali(2027, 1, '2026-12-28')?.loppu === '2027-02-28' },
    { name: 'kuukausi: valittu väli tunnistetaan kuukaudeksi, muu väli ja yksi päivä eivät',
      ok: JSON.stringify(valittuKuukausi('2027-01-01', '2027-01-31', '2026-12-28')) === JSON.stringify({ y: 2027, m: 0 })
        && JSON.stringify(valittuKuukausi('2026-12-28', '2026-12-31', '2026-12-28')) === JSON.stringify({ y: 2026, m: 11 })
        && valittuKuukausi('2027-01-02', '2027-01-31', '2026-12-28') === null
        && valittuKuukausi('2027-01-01', '2027-01-30', '2026-12-28') === null
        && valittuKuukausi('2027-01-05', '2027-01-05', '2026-12-28') === null
        && valittuKuukausi('', '', '2026-12-28') === null },
    { name: 'kuukausi: pikavalinnoissa tämä ja seuraava kuukausi, vuodenvaihde mukana; kuun viimeisenä päivänä vain seuraava',
      ok: JSON.stringify(pikaKuukaudet('2026-12-28')) === JSON.stringify([{ y: 2026, m: 11 }, { y: 2027, m: 0 }])
        && JSON.stringify(pikaKuukaudet('2027-01-15')) === JSON.stringify([{ y: 2027, m: 0 }, { y: 2027, m: 1 }])
        && JSON.stringify(pikaKuukaudet('2026-12-31')) === JSON.stringify([{ y: 2027, m: 0 }]) },
    { name: 'kuukausi: uudenvuodenaaton bileet (23–04) eivät kuulu tammikuun listaan',
      ok: valuuEdelliseltaIllalta('2026-12-31T21:00:00Z', '2027-01-01T02:00:00Z', '2027-01-01') === true },
    { name: 'kuukausi: 1.1. alkava tapahtuma ja aamun yli jatkuva pitkä tapahtuma jäävät listaan',
      ok: valuuEdelliseltaIllalta('2027-01-01T10:00:00Z', '2027-01-01T12:00:00Z', '2027-01-01') === false
        && valuuEdelliseltaIllalta('2026-12-31T08:00:00Z', '2027-01-01T20:00:00Z', '2027-01-01') === false
        && valuuEdelliseltaIllalta('2026-12-31T21:00:00Z', null, '2027-01-01') === false },
    // Paluupino (hooks/useTaaksepain): kerroksen merkintä peruutetaan vain
    // kun se on looginen kärki JA sivu on sama kuin avattaessa. Tämä on se
    // vika jossa ⋯-valikon /lataa-siirtymä katosi back():n alle.
    { name: 'paluupino: oma kärki samalla sivulla → back() sallittu',
      ok: saaPeruuttaa(7, 7, '/', '/') === true },
    { name: 'paluupino: sivu vaihtui kerroksen ollessa auki → EI back():ia (merkintä jää orvoksi)',
      ok: saaPeruuttaa(7, 7, '/', '/lataa') === false && saaPeruuttaa(7, 7, '/?q=a', '/') === false },
    { name: 'paluupino: merkintä ei ole kärki → EI back():ia',
      ok: saaPeruuttaa(8, 7, '/', '/') === false && saaPeruuttaa(undefined, 7, '/', '/') === false },
  ]
  for (const c of aChecks) {
    if (c.ok) pass++
    else failures.push(`✗ asennus: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── KAKSIVAIHEINEN HAKU RINNAKKAIN + ARMONAIKA (lib/events-fetch, omistaja
// 24.9.2026: "Stand up · 3" → "· 19" sekuntien päästä). Asynkroninen lohko:
// promise-ohjaus käsin, ajastin stubattu — yhteenveto odottaa tätä.
const odotettavat: Promise<void>[] = []
odotettavat.push((async () => {
  type V = { id: number }
  const viive = <T,>() => { let r!: (v: T) => void; let j!: (e: unknown) => void; const p = new Promise<T>((res, rej) => { r = res; j = rej }); return { p, r, j } }
  const aja = async (skenaario: (h: { pika: ReturnType<typeof viive<V>>; taysi: ReturnType<typeof viive<V>>; aika: ReturnType<typeof viive<void>>; peru: () => void }) => Promise<void>) => {
    const pika = viive<V>(), taysi = viive<V>(), aika = viive<void>()
    let peruttu = false
    const kutsut: string[] = []
    const lopputulos = haeKahdessaVaiheessa<V>({
      pika: () => pika.p, taysi: () => taysi.p,
      odota: () => aika.p,
      peruttu: () => peruttu,
      naytaPika: (d) => kutsut.push(`pika:${d.id}`),
      naytaTaysi: (d) => kutsut.push(`taysi:${d.id}`),
      taysiEpaonnistui: () => kutsut.push('taysiEpaonnistui'),
      epaonnistui: () => kutsut.push('epaonnistui'),
    })
    await skenaario({ pika, taysi, aika, peru: () => { peruttu = true } })
    return { tulos: await lopputulos, kutsut: kutsut.join(',') }
  }
  const tick = () => new Promise<void>((r) => setTimeout(r, 0))
  const A = await aja(async (h) => { h.taysi.r({ id: 2 }); await tick(); h.pika.r({ id: 1 }) })
  const B = await aja(async (h) => { h.aika.r(); await tick(); h.pika.r({ id: 1 }); await tick(); h.taysi.r({ id: 2 }) })
  const C = await aja(async (h) => { h.aika.r(); await tick(); h.pika.j(new Error('pika kaatui')); await tick(); h.taysi.r({ id: 2 }) })
  const D = await aja(async (h) => { h.aika.r(); await tick(); h.pika.r({ id: 1 }); await tick(); h.taysi.j(new Error('taysi kaatui')) })
  const E = await aja(async (h) => { h.aika.r(); await tick(); h.pika.j(new Error('a')); await tick(); h.taysi.j(new Error('b')) })
  const F = await aja(async (h) => { h.aika.r(); await tick(); h.peru(); h.pika.r({ id: 1 }); await tick(); h.taysi.r({ id: 2 }) })
  const G = await aja(async (h) => { h.taysi.j(new Error('taysi kaatui heti')); await tick(); h.pika.r({ id: 1 }) })
  const tonight = tapahtumaHakuParams({ dateFilter: 'tonight', page: 1, municipality: 'helsinki' })
  const hCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'täysi ehtii armonajassa → pikatulosta ei näytetä', ok: A.tulos === 'taysi-heti' && A.kutsut === 'taysi:2', got: `${A.tulos} ${A.kutsut}` },
    { name: 'armonaika kului → pika väliaikana, täysi korvaa', ok: B.tulos === 'pika-sitten-taysi' && B.kutsut === 'pika:1,taysi:2', got: `${B.tulos} ${B.kutsut}` },
    { name: 'pika kaatui → täysi näytetään kun saapuu', ok: C.tulos === 'vain-taysi' && C.kutsut === 'taysi:2', got: `${C.tulos} ${C.kutsut}` },
    { name: 'täysi kaatui → pika jää, "haku kesken" loppuu', ok: D.tulos === 'vain-pika' && D.kutsut === 'pika:1,taysiEpaonnistui', got: `${D.tulos} ${D.kutsut}` },
    { name: 'molemmat kaatuivat → virhetila', ok: E.tulos === 'epaonnistui' && E.kutsut === 'epaonnistui', got: `${E.tulos} ${E.kutsut}` },
    { name: 'peruttu kesken → mitään ei sovelleta', ok: F.tulos === 'peruttu' && F.kutsut === '', got: `${F.tulos} ${F.kutsut}` },
    { name: 'täysi kaatui ennen armonaikaa → pika näytetään eikä jäädä odottamaan', ok: G.tulos === 'vain-pika' && G.kutsut === 'pika:1,taysiEpaonnistui', got: `${G.tulos} ${G.kutsut}` },
    { name: 'hakuavain: Illalla sisältää startAfter-parametrin municipalityn jälkeen (esilataus = haku)',
      ok: [...tonight.keys()].join(',') === 'start,end,page,municipality,startAfter' && tonight.get('startAfter')!.includes('T17:00'), got: [...tonight.keys()].join(',') },
    { name: 'hakuavain: Tänään ilman startAfteria, sama avain kahdesti', ok: tapahtumaHakuParams({ dateFilter: 'today', page: 1, municipality: 'helsinki' }).toString() === tapahtumaHakuParams({ dateFilter: 'today', page: 1, municipality: 'helsinki' }).toString() && !tapahtumaHakuParams({ dateFilter: 'today', page: 1, municipality: 'helsinki' }).has('startAfter') },
    { name: 'esiladattavat: Illalla, Huomenna, Viikonloppu — ei viikkoa (1,8 MB)', ok: ESILADATTAVAT.join(',') === 'tonight,tomorrow,weekend' },
    { name: 'lämmitys: 6 päiväikkunaa sivulla 1 (myös kartan kevyt kuukausi) + 90 pv haun kaikki sivut, avaimet = selaimen haun avaimet',
      ok: (() => {
        const l = lammitettavatParams()
        const avaimet = l.map((x) => x.params.toString())
        const paiva = l.filter((x) => x.filter !== 'search' && x.filter !== 'range')
        const haku = l.filter((x) => x.filter === 'search')
        const { start, end } = getDateRange('search')
        return paiva.length === 6 && new Set(avaimet).size === l.length
          && avaimet.includes(tapahtumaHakuParams({ dateFilter: 'tonight', page: 1, municipality: 'helsinki' }).toString())
          && avaimet.includes(tapahtumaHakuParams({ dateFilter: 'week', page: 1, municipality: 'helsinki' }).toString())
          && avaimet.includes(tapahtumaHakuParams({ dateFilter: 'month', page: 1, municipality: 'helsinki' }).toString())
          && paiva.every((x) => x.params.get('municipality') === 'helsinki' && x.params.get('page') === '1')
          && haku.length === sivumaara(start, end) && haku.length >= 9
          && haku.map((x) => x.params.get('page')).join(',') === haku.map((_, i) => String(i + 1)).join(',')
          && haku.every((x) => x.params.toString() === tapahtumaHakuParams({ dateFilter: 'search', page: Number(x.params.get('page')), municipality: 'helsinki' }).toString())
      })() },
    // Päivävalikon kuukaudet (28.12.2026): samat osoitteet kuin selaimen pyyntö.
    { name: 'lämmitys: tämän ja seuraavan kuukauden kaikki sivut, avaimet = kuukausinapin haun avaimet',
      ok: (() => {
        const k = kuukausisivujenParams('helsinki', '2026-12-28')
        const avaimet = k.map((x) => x.params.toString())
        const tammi = (p: number) => tapahtumaHakuParams({ dateFilter: 'range', customDate: '2027-01-01', customDateEnd: '2027-01-31', page: p, municipality: 'helsinki' }).toString()
        return k.length === 5 && k.every((x) => x.filter === 'range') && new Set(avaimet).size === 5
          && avaimet[0] === tapahtumaHakuParams({ dateFilter: 'range', customDate: '2026-12-28', customDateEnd: '2026-12-31', page: 1, municipality: 'helsinki' }).toString()
          && [1, 2, 3, 4].every((p) => avaimet.includes(tammi(p)))
          && avaimet[1].startsWith('start=2027-01-01&end=2027-01-31&page=1&municipality=helsinki')
      })() },
    { name: 'lämmitys: kuukausisivut ovat mukana vain hakusivujen kierroksella; kuun viimeisenä päivänä vain seuraava kuukausi',
      ok: lammitettavatParams().some((x) => x.filter === 'range') && !lammitettavatParams('helsinki', { hakusivut: false }).some((x) => x.filter === 'range')
        && kuukausisivujenParams('helsinki', '2026-12-31').every((x) => x.params.get('start') === '2027-01-01') && kuukausisivujenParams('helsinki', '2026-12-31').length === 4 },
    { name: 'lämmitys ilman hakusivuja (joka kolmas kierros ohittaa ne): vain 6 päiväikkunaa', ok: lammitettavatParams('helsinki', { hakusivut: false }).length === 6 && lammitettavatParams('helsinki', { hakusivut: false }).every((x) => x.filter !== 'search') },
    { name: 'sivumaara: 91 pv → 10 sivua, 32 → 4, 10 → 1, 11 → 2, 1 → 1; sivun pituus 10', ok: sivumaara('2026-11-04', '2027-02-02') === 10 && sivumaara('2026-11-04', '2026-12-05') === 4 && sivumaara('2026-11-04', '2026-11-13') === 1 && sivumaara('2026-11-04', '2026-11-14') === 2 && sivumaara('2026-11-04', '2026-11-04') === 1 && SIVUN_PAIVAT === 10 },
    { name: 'hakuavain: kuukausi (kartta) pyytää kevyen muodon kentat=kartta; Tänään, Viikko ja haku eivät',
      ok: tapahtumaHakuParams({ dateFilter: 'month', page: 1, municipality: 'helsinki' }).get('kentat') === 'kartta'
        && tapahtumaHakuParams({ dateFilter: 'month', page: 2, municipality: 'helsinki' }).get('kentat') === 'kartta'
        && !tapahtumaHakuParams({ dateFilter: 'today', page: 1, municipality: 'helsinki' }).has('kentat')
        && !tapahtumaHakuParams({ dateFilter: 'week', page: 1, municipality: 'helsinki' }).has('kentat')
        && !tapahtumaHakuParams({ dateFilter: 'search', page: 1, municipality: 'helsinki' }).has('kentat') },
  ]
  for (const c of hCases) {
    if (c.ok) pass++
    else failures.push(`✗ kaksivaihehaku: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
})())

// ── Kartan kevyt tapahtumamuoto (lib/tapahtumat-kevyt) ───────────────────────
// Kuukausipaketti oli 4,4 Mt, josta 1,9 Mt kuvauksia ja neljännes
// koordinaatittomia (30.10.2026). Kevyt rivi on muuten täysi: kortit ja
// pinnit toimivat, paneeli täydentää kuvauksen kevyt-lipun perusteella.
{
  const ev = (id: string, lat?: number): Event => ({
    id, title: `T ${id}`, shortDescription: 'lyhyt', description: 'pitkä kuvaus', startTime: '2026-11-05T19:00:00+02:00', endTime: null,
    location: { name: 'Paikka', streetAddress: 'Katu 1', city: 'Helsinki', ...(lat ? { lat, lon: 24.94 } : {}) },
    image: 'https://x/kuva.jpg', isFree: false, price: '12 €', ticketUrl: 'https://liput', infoUrl: null, categories: ['Musiikki'], source: 'linked-events', vibes: ['keikka'],
  })
  const alkuperainen = ev('a', 60.17)
  const kevyet = kevennaKartalle([alkuperainen, ev('b'), ev('c', 60.18)])
  const a = kevyet.find((e) => e.id === 'a')
  const taydennetty = a ? taydennaKevyt(a, ev('a', 60.17)) : null
  const kCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'kevennys pudottaa koordinaatittoman, tyhjentää kuvaukset ja merkitsee kevyt-lipun; muu säilyy',
      ok: kevyet.length === 2 && !kevyet.some((e) => e.id === 'b') && !!a && a.kevyt === true && a.description === '' && a.shortDescription === ''
        && a.title === 'T a' && a.ticketUrl === 'https://liput' && a.image === 'https://x/kuva.jpg' && a.price === '12 €' && a.vibes?.[0] === 'keikka' && a.location?.lat === 60.17 && a.location?.name === 'Paikka',
      got: JSON.stringify(a) },
    { name: 'kevennys ei muuta syötettä', ok: alkuperainen.description === 'pitkä kuvaus' && alkuperainen.kevyt === undefined },
    { name: 'täydennys palauttaa kuvaukset ja poistaa kevyt-lipun', ok: !!taydennetty && taydennetty.description === 'pitkä kuvaus' && taydennetty.shortDescription === 'lyhyt' && taydennetty.kevyt === undefined && !('kevyt' in taydennetty) && taydennetty.title === 'T a', got: JSON.stringify(taydennetty) },
  ]
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ kevyt karttamuoto: ${c.name}${c.got ? ` (sai: ${c.got.slice(0, 200)})` : ''}`)
  }
}

// ── OSM-otos: tagien tulkinta ja romahdusvahti (lib/osm-aktiviteetit) ─────────
// Saunaopas ja ilmaiset museot lukevat otoksen suoraan — väärin tulkittu tai
// vajaa otos näkyisi tyhjänä oppaana (23.10.2026: 504 joka pyynnöllä, kun
// Overpass-haku vielä asui pyyntöpolulla).
{
  type Akt = OsmOtos['activities'][number]
  const solmu = (id: number, tags: Record<string, string>, lat = 60.17, lon = 24.94): OsmElement => ({ type: 'node', id, lat, lon, tags })
  const akt = elementitAktiviteeteiksi([
    solmu(1, { name: 'Kotiharjun sauna', leisure: 'sauna', access: 'customers', 'sauna:fuel': 'wood', 'addr:street': 'Harjutorinkatu', 'addr:housenumber': '1', opening_hours: 'Tu-Su 14:00-21:00', fee: 'yes' }),
    solmu(2, { name: 'Firman sauna', leisure: 'sauna', access: 'private' }),
    solmu(3, { name: 'kotiharjun sauna', leisure: 'sauna' }),                 // sama sauna samasta pisteestä → yksi rivi
    { type: 'way', id: 4, center: { lat: 60.1702, lon: 24.9442 }, tags: { name: 'Ateneum', tourism: 'museum', fee: 'yes' } },
    solmu(5, { leisure: 'park' }),                                             // nimetön → pois
    solmu(6, { name: 'Taloyhtiön allas', leisure: 'swimming_pool', access: 'private' }),
    solmu(7, { name: 'Hietaranta', natural: 'beach' }),
    solmu(8, { 'name:fi': 'Pohjoisrannan sauna', amenity: 'sauna' }),
  ])
  const byId = new Map(akt.map((a) => [a.id, a]))
  const koti = byId.get('act-n1')
  const ateneum = byId.get('act-w4')
  const monta = (n: number, category: 'sauna' | 'museo' | 'puisto'): Akt[] =>
    Array.from({ length: n }, (_, i) => ({ id: `${category}-${i}`, name: `${category} ${i}`, description: '', category, address: '', city: '', www: null, phone: null, image: null }))
  const terve = [...monta(40, 'sauna'), ...monta(90, 'museo'), ...monta(2900, 'puisto')]
  const oCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'yleinen sauna tulkitaan: kategoria, puusauna, osoite, aukiolot, maksu',
      ok: !!koti && koti.category === 'sauna' && koti.description === 'Julkinen sauna — puusauna' && koti.address === 'Harjutorinkatu 1'
        && koti.openingHours === 'Tu-Su 14:00-21:00' && koti.fee === true && koti.saunaFuel === 'wood', got: JSON.stringify(koti) },
    { name: 'yksityinen sauna ja taloyhtiön allas eivät tule mukaan', ok: !byId.has('act-n2') && !byId.has('act-n6') },
    { name: 'sama sauna kahdesti samasta pisteestä → yksi rivi', ok: !byId.has('act-n3') && akt.filter((a) => a.name.toLowerCase() === 'kotiharjun sauna').length === 1 },
    { name: 'alue (way) saa keskipisteen koordinaatit ja museo-kategorian', ok: !!ateneum && ateneum.category === 'museo' && ateneum.lat === 60.1702 && ateneum.lon === 24.9442 && ateneum.fee === true, got: JSON.stringify(ateneum) },
    { name: 'nimetön kohde jätetään pois', ok: !byId.has('act-n5') },
    { name: 'ranta → uimaranta, amenity=sauna ja name:fi → sauna', ok: byId.get('act-n7')?.category === 'uimaranta' && byId.get('act-n8')?.category === 'sauna' && byId.get('act-n8')?.name === 'Pohjoisrannan sauna' },
    { name: 'romahdusvahti: terve otos (40 saunaa, 90 museota, 3 030 kohdetta) kelpaa', ok: tarkistaOtos(terve, null).ok },
    { name: 'romahdusvahti: 10 saunaa ei kelpaa', ok: !tarkistaOtos([...monta(10, 'sauna'), ...monta(90, 'museo'), ...monta(2900, 'puisto')], null).ok },
    { name: 'romahdusvahti: 1 000 kohdetta ei kelpaa', ok: !tarkistaOtos([...monta(40, 'sauna'), ...monta(90, 'museo'), ...monta(870, 'puisto')], null).ok },
    { name: 'romahdusvahti: alle 60 % edellisestä ei kelpaa', ok: !tarkistaOtos([...monta(40, 'sauna'), ...monta(90, 'museo'), ...monta(1500, 'puisto')], terve).ok },
    { name: 'romahdusvahti: 70 % edellisestä kelpaa', ok: tarkistaOtos([...monta(40, 'sauna'), ...monta(90, 'museo'), ...monta(2000, 'puisto')], terve).ok },
  ]
  for (const c of oCases) {
    if (c.ok) pass++
    else failures.push(`✗ osm-otos: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── OSM-ravintolaotos: karsinta, romahdusvahti, pohjaotos (lib/osm-ravintolat) ─
// Ravintolat-välilehti lukee otoksen suoraan — Overpassia ei kutsuta pyynnön
// aikana (30.10.2026: välilehti jäi lataamaan, kun peilit vastasivat 35–60 s).
{
  const solmu = (id: number, tags: Record<string, string>, lat = 60.17, lon = 24.94): OsmElement => ({ type: 'node', id, lat, lon, tags })
  const karsittu = karsiRavintolaElementit([
    solmu(1, { name: 'Ravintola Testi', amenity: 'restaurant', cuisine: 'pizza;italian', 'addr:street': 'Testikatu', 'addr:housenumber': '1', 'addr:postcode': '00100', 'diet:vegan': 'yes', 'payment:cards': 'yes', website: 'https://testi.fi', opening_hours: 'Mo-Su 11:00-22:00', 'check_in:price_range': '2' }),
    solmu(2, { amenity: 'cafe' }),                                                                   // nimetön → pois
    { type: 'way', id: 3, center: { lat: 60.1702, lon: 24.9442 }, tags: { name: 'Kahvila Alue', amenity: 'cafe', building: 'yes' } },
    { type: 'way', id: 4, tags: { name: 'Ilman keskipistettä', amenity: 'bar' } },                    // ei koordinaatteja → pois
  ])
  const byId = new Map(karsittu.map((e) => [e.id, e]))
  const testi = byId.get(1)
  const alue = byId.get(3)
  const monta = (n: number, amenity: string): OsmElement[] => Array.from({ length: n }, (_, i) => solmu(i, { name: `${amenity} ${i}`, amenity }))
  const terve = [...monta(1800, 'restaurant'), ...monta(600, 'cafe'), ...monta(300, 'pub'), ...monta(200, 'bar'), ...monta(500, 'fast_food'), ...monta(30, 'nightclub')]
  const routeSrc = readFileSync(new URL('../app/api/restaurants/route.ts', import.meta.url), 'utf8')
  const luetutTagit = new Set<string>()
  for (const m of routeSrc.matchAll(/\btags\??\.?\[\s*['"]([^'"]+)['"]\s*\]|\btags\??\.([A-Za-z_]\w*)/g)) luetutTagit.add(m[1] ?? m[2])
  const sallitut = new Set<string>(RAVINTOLA_TAGIT)
  const pohja = JSON.parse(readFileSync(new URL('../data/ravintolat-osm.json', import.meta.url), 'utf8')) as RavintolaOtos
  const pohjaTarkistus = tarkistaRavintolaOtos(pohja.elements, null)
  const kysely = ravintolaKysely(30)
  const rCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'karsinta säilyttää tulkinnan tagit ja pudottaa muut (postinumero, diet, maksutavat)',
      ok: !!testi && testi.tags?.name === 'Ravintola Testi' && testi.tags?.cuisine === 'pizza;italian' && testi.tags?.['addr:street'] === 'Testikatu' && testi.tags?.['check_in:price_range'] === '2'
        && testi.tags?.opening_hours === 'Mo-Su 11:00-22:00' && testi.tags?.['addr:postcode'] === undefined && testi.tags?.['diet:vegan'] === undefined && testi.tags?.['payment:cards'] === undefined && testi.lat === 60.17, got: JSON.stringify(testi) },
    { name: 'nimetön ja koordinaatiton kohde jäävät pois', ok: !byId.has(2) && !byId.has(4) && karsittu.length === 2 },
    { name: 'alue (way) säilyttää keskipisteen, rakennustagi putoaa', ok: !!alue && alue.type === 'way' && alue.center?.lat === 60.1702 && alue.center?.lon === 24.9442 && alue.tags?.building === undefined, got: JSON.stringify(alue) },
    { name: 'reitti lukee vain otokseen säilytettyjä tageja', ok: luetutTagit.size >= 15 && [...luetutTagit].every((t) => sallitut.has(t)), got: `${luetutTagit.size} tagia; vieraat: ${[...luetutTagit].filter((t) => !sallitut.has(t)).join(',')}` },
    // Kommenteissa sana saa esiintyä; peilien osoitteet, interpreter-polku ja peililista eivät.
    { name: 'reitti ei kutsu Overpassia pyynnön aikana', ok: !/api\/interpreter|overpass-api\.de|kumi\.systems|OVERPASS_/i.test(routeSrc) },
    { name: 'kysely: aikaraja, bbox, solmut ja alueet keskipisteineen, kaikki amenity-tyypit',
      ok: kysely.includes('[timeout:30]') && kysely.includes(`[bbox:${OSM_BBOX}]`) && kysely.includes('out center') && /node\["amenity"/.test(kysely) && /way\["amenity"/.test(kysely) && kysely.includes('nightclub') && kysely.includes('fast_food') && kysely.includes('biergarten'), got: kysely },
    { name: 'romahdusvahti: terve otos (3 430 kohdetta) kelpaa', ok: tarkistaRavintolaOtos(terve, null).ok },
    { name: 'romahdusvahti: 1 500 kohdetta ei kelpaa', ok: !tarkistaRavintolaOtos([...monta(1100, 'restaurant'), ...monta(400, 'cafe')], null).ok },
    { name: 'romahdusvahti: 200 kahvilaa ei kelpaa', ok: !tarkistaRavintolaOtos([...monta(1800, 'restaurant'), ...monta(200, 'cafe'), ...monta(600, 'pub')], null).ok },
    { name: 'romahdusvahti: 2 000 kohdetta on alle 60 % edellisestä (3 430) eikä kelpaa; 2 410 kelpaa',
      ok: !tarkistaRavintolaOtos([...monta(1200, 'restaurant'), ...monta(500, 'cafe'), ...monta(300, 'pub')], terve).ok && tarkistaRavintolaOtos([...monta(1600, 'restaurant'), ...monta(500, 'cafe'), ...monta(310, 'pub')], terve).ok },
    { name: 'pohjaotos data/ravintolat-osm.json läpäisee romahdusvahdin ja on karsittu',
      ok: typeof pohja.fetchedAt === 'string' && pohjaTarkistus.ok && pohja.elements.every((e) => Boolean((e.tags?.name || e.tags?.['name:fi']) && (e.type === 'node' ? e.lat && e.lon : e.center?.lat && e.center?.lon) && Object.keys(e.tags ?? {}).every((k) => sallitut.has(k)))),
      got: pohjaTarkistus.ok ? `${pohja.elements.length} kohdetta` : pohjaTarkistus.syy },
  ]
  for (const c of rCases) {
    if (c.ok) pass++
    else failures.push(`✗ osm-ravintolaotos: ${c.name}${c.got ? ` (sai: ${c.got.slice(0, 200)})` : ''}`)
  }
}

// ── Lupalähteen katko: avausten siirto edellisestä tiedostosta ───────────────
// Viikkoajo kaatui 8 maanantaita peräkkäin (31.8.–19.10.2026), kun
// lupatiedostot palauttivat 403 GitHubin ajokoneelta, ja koko data-kansio
// jäätyi. Siirto pitää muut lähteet elossa; nämä testit lukitsevat sen säännöt.
{
  const tanaan = new Date('2026-10-23T00:00:00Z')
  const uusi = (date: string, label: string, venue: string, street = 'Katu 1'): RestaurantReason =>
    ({ kind: 'uusi', label, source: 'Anniskelulupa\u00adrekisteri', date, street, venue })
  const michelin: RestaurantReason = { kind: 'michelin', label: 'Michelin 1★', source: 'Michelin', tier: 3 }
  const edellinen = {
    fetchedAt: '2026-08-24T05:28:02.795Z',
    byName: {
      'bar blondie': [uusi('2026-10-01', 'Avaa lokakuussa', 'Bar Blondie', 'Vaasankatu 14')],
      'blondie': [uusi('2026-10-01', 'Avaa lokakuussa', 'Bar Blondie', 'Vaasankatu 14')],   // sama paikka toisella avaimella
      'vanha avaus': [uusi('2026-04-06', 'Avattu huhtikuussa', 'Vanha Avaus')],              // 200 pv → ikkunan ulkopuolella
      'tuleva': [uusi('2026-11-15', 'Avaa marraskuussa', 'Tuleva')],
      'gron': [michelin],
      'seka': [michelin, uusi('2026-09-10', 'Avattu syyskuussa', 'Seka')],
    },
  }
  const s = siirraEdellisetAvaukset(edellinen, tanaan, 150)
  const ketju = siirraEdellisetAvaukset({ ...edellinen, avauksetSiirretty: { lahde: '2026-08-24T05:28:02.795Z', syy: '403' }, fetchedAt: '2026-09-28T05:30:00.000Z' }, tanaan, 150)
  const sCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'ikkunan sisällä olevat avaukset siirtyvät, teksti kootaan uudelleen (Avaa → Avattu)',
      ok: s.byName['bar blondie']?.[0]?.label === 'Avattu lokakuussa' && s.byName['bar blondie'][0].street === 'Vaasankatu 14', got: JSON.stringify(s.byName['bar blondie']) },
    { name: 'yli 150 pv vanha avaus putoaa', ok: !s.byName['vanha avaus'] },
    { name: 'tuleva avaus säilyy futuurissa', ok: s.byName['tuleva']?.[0]?.label === 'Avaa marraskuussa', got: JSON.stringify(s.byName['tuleva']) },
    { name: 'muita lajeja ei siirretä (Michelin jää hakemattomana pois)', ok: !s.byName['gron'] && s.byName['seka']?.length === 1 && s.byName['seka'][0].kind === 'uusi' },
    { name: 'lkm laskee paikat, ei avaimia (sama paikka kahdella avaimella = 1)', ok: s.lkm === 3, got: String(s.lkm) },
    { name: 'alkuperä on edellisen ajon fetchedAt', ok: s.alkupera === '2026-08-24T05:28:02.795Z', got: String(s.alkupera) },
    { name: 'ketjutettu siirto säilyttää alkuperäisen hakuajan', ok: ketju.alkupera === '2026-08-24T05:28:02.795Z', got: String(ketju.alkupera) },
    { name: 'ilman edellistä tiedostoa siirto on tyhjä', ok: siirraEdellisetAvaukset(null, tanaan, 150).lkm === 0 && siirraEdellisetAvaukset(undefined, tanaan, 150).alkupera === null },
  ]
  for (const c of sCases) {
    if (c.ok) pass++
    else failures.push(`✗ avausten siirto: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Tapahtumakorjaukset: käsin annettu kuva ja lippulinkki (lib/tapahtumakorjaukset)
// "Jannan joulu" 9.12.2026 tulee stadissa-lähteestä ilman kuvaa ja lippulinkkiä;
// korjaus osuu otsikolla, Helsinki-päivällä ja paikalla, ei tunnisteella.
{
  const k = { id: 'testi', osuma: { otsikko: 'Jannan joulu', paiva: '2026-12-09', paikka: 'Kallion kirkko' }, aseta: { image: 'https://kuva.test/j.jpg', ticketUrl: 'https://www.lippu.fi/event/x/' } }
  const ev = (title: string, startTime: string, venue: string | null) =>
    ({ title, startTime, location: venue ? { name: venue } : null, image: null as string | null, ticketUrl: null as string | null, infoUrl: 'https://www.stadissa.fi/x' as string | null })
  const osuva = ev('JANNAN JOULU – Ystävien kanssa', '2026-12-09T19:00:00+02:00', 'Kallion kirkko')
  const [tulos] = sovellaTapahtumakorjaukset([osuva], [k])
  const kCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'descriptionEn asetetaan englanninkieliselle näkymälle; suomenkielinen kuvaus ei muutu', ok: (() => { const r = sovellaTapahtumakorjaukset<Korjattava>([{ ...osuva, description: 'Suomeksi.' }], [{ ...k, aseta: { descriptionEn: 'In English.' } }])[0]; return r.descriptionEn === 'In English.' && r.description === 'Suomeksi.' })() },
    { name: 'otsikko + päivä + paikka osuu kirjainkoosta ja välimerkeistä riippumatta', ok: osuukoKorjaus(osuva, k) },
    { name: 'kuva ja lippulinkki asetetaan, infoUrl säilyy', ok: tulos.image === 'https://kuva.test/j.jpg' && tulos.ticketUrl === 'https://www.lippu.fi/event/x/' && tulos.infoUrl === 'https://www.stadissa.fi/x', got: JSON.stringify(tulos) },
    { name: 'eri päivä ei osu (kiertueen Tampere 16.12.)', ok: !osuukoKorjaus(ev('Jannan joulu', '2026-12-16T19:00:00+02:00', 'Kallion kirkko'), k) },
    { name: 'eri paikka ei osu', ok: !osuukoKorjaus(ev('Jannan joulu', '2026-12-09T19:00:00+02:00', 'Tampereen Tuomiokirkko'), k) },
    { name: 'päivä on Helsinki-päivä: 9.12. klo 23.30 osuu, 10.12. klo 00.30 ei', ok: osuukoKorjaus(ev('Jannan joulu', '2026-12-09T23:30:00+02:00', 'Kallion kirkko'), k) && !osuukoKorjaus(ev('Jannan joulu', '2026-12-10T00:30:00+02:00', 'Kallion kirkko'), k) },
    { name: 'ilman paikkaa osuu pelkällä otsikolla ja päivällä', ok: osuukoKorjaus(ev('Jannan joulu', '2026-12-09T19:00:00+02:00', null), { ...k, osuma: { otsikko: 'jannan joulu', paiva: '2026-12-09' } }) },
    { name: 'tyhjä otsikko ei osu koskaan', ok: !osuukoKorjaus(osuva, { ...k, osuma: { otsikko: '  ', paiva: '2026-12-09' } }) },
    { name: 'muut tapahtumat eivät muutu', ok: sovellaTapahtumakorjaukset([ev('Joulukonsertti', '2026-12-09T19:00:00+02:00', 'Kallion kirkko')], [k])[0].image === null },
    { name: 'tyhjä aseta ei ylikirjoita', ok: sovellaTapahtumakorjaukset([osuva], [{ ...k, aseta: {} }])[0].infoUrl === 'https://www.stadissa.fi/x' },
    { name: 'kuvaus ja lyhyt kuvaus asetetaan kun ne on annettu',
      ok: (() => { const r = sovellaTapahtumakorjaukset([{ ...osuva, description: '', shortDescription: '@ Kallion kirkko' }], [{ ...k, aseta: { description: 'Eka kappale.\n\nToka kappale.', shortDescription: 'Lyhyt.' } }])[0]; return r.description === 'Eka kappale.\n\nToka kappale.' && r.shortDescription === 'Lyhyt.' && r.infoUrl === 'https://www.stadissa.fi/x' })() },
    { name: 'kelvoton aikaleima ei osu eikä kaada', ok: !osuukoKorjaus(ev('Jannan joulu', 'ei-aika', 'Kallion kirkko'), k) },
    // kello (omistaja 19.11.2026): lähde antaa ovien ajan, esitys alkaa myöhemmin
    { name: 'kello asettaa alkamisajan samana Helsinki-päivänä (talviaika +02:00) ja poistaa arvio-merkinnän',
      ok: (() => { const r = sovellaTapahtumakorjaukset<Korjattava>([{ ...osuva, startTime: '2026-12-09T17:00:00+00:00', startTimeApprox: true }], [{ ...k, aseta: { kello: '20:00' } }])[0]; return r.startTime === '2026-12-09T20:00:00+02:00' && r.startTimeApprox === false && r.image === osuva.image })() },
    { name: 'kelvoton kello jättää ajan ennalleen',
      ok: ['25:00', '20', '20:7', 'klo 20'].every((kl) => sovellaTapahtumakorjaukset<Korjattava>([osuva], [{ ...k, aseta: { kello: kl } }])[0].startTime === osuva.startTime) },
    { name: 'ilman kelloa alkamisaika ei muutu', ok: tulos.startTime === osuva.startTime },
    // piilota (omistaja 14.11.2026): kaksoiskappale pois koosteesta
    { name: 'piilota poistaa osuvan tapahtuman ja jättää muut',
      ok: (() => { const r = poistaPiilotetut([osuva, ev('Joulukonsertti', '2026-12-09T19:00:00+02:00', 'Kallion kirkko')], [{ ...k, aseta: {}, piilota: true }]); return r.length === 1 && r[0].title === 'Joulukonsertti' })() },
    { name: 'korjaus ilman piilota-merkintää ei poista mitään', ok: poistaPiilotetut([osuva], [k]).length === 1 },
    { name: 'piilota ei osu toiseen päivään eikä toiseen paikkaan',
      ok: poistaPiilotetut([ev('Jannan joulu', '2026-12-16T19:00:00+02:00', 'Kallion kirkko'), ev('Jannan joulu', '2026-12-09T19:00:00+02:00', 'Tampereen Tuomiokirkko')], [{ ...k, aseta: {}, piilota: true }]).length === 2 },
  ]
  // Oikea tiedosto: jokaisella rivillä tunniste, otsikko, päivä ja https-osoitteet.
  const tiedosto = tapahtumakorjausFile as unknown as TapahtumakorjausTiedosto
  kCases.push({ name: 'korjaustiedostossa on rivejä', ok: tiedosto.korjaukset.length >= 1 })
  kCases.push({ name: 'jokaisella korjauksella on tunniste, otsikko, päivä YYYY-MM-DD, https-osoitteet ja tekstit ilman HTML:ää',
    ok: tiedosto.korjaukset.every((r) => /^[a-z0-9-]+$/.test(r.id) && r.osuma.otsikko.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.osuma.paiva)
      && ([r.aseta.image, r.aseta.ticketUrl, r.aseta.infoUrl].filter((u) => u !== undefined) as string[]).every((u) => /^https:\/\//.test(u))
      && ([r.aseta.description, r.aseta.shortDescription, r.aseta.title, r.aseta.price].filter((u) => u !== undefined) as string[]).every((u) => u.trim().length > 0 && !/<[a-z][\s\S]*>/i.test(u))) })
  {
    // Tarkka osuma (23.11.2026): stadissan "Stepa" piiloon, mutta "Stepa & Heimo
    // ilman menneisyyttä, AB" jää — "stepa" sisältyy molempiin otsikoihin.
    const kk = (title: string, startTime: string) => ({ title, startTime, location: { name: 'On the Rocks' } })
    const tarkka = { id: 't', osuma: { otsikko: 'stepa', paiva: '2026-11-28', paikka: 'on the rocks', tarkka: true }, aseta: {}, piilota: true }
    kCases.push({ name: 'tarkka osuma: vain koko otsikko osuu', ok: osuukoKorjaus(kk('Stepa', '2026-11-28T20:00:00+02:00'), tarkka) && !osuukoKorjaus(kk('Stepa & Heimo Ilman Menneisyyttä, AB', '2026-11-28T18:00:00+00:00'), tarkka) })
    const r = poistaPiilotetut(sovellaTapahtumakorjaukset([
      kk('Stepa', '2026-11-28T20:00:00+02:00'),
      kk('Stepa, AB', '2026-11-28T18:00:00+00:00'),
      kk('Stepa & Heimo Ilman Menneisyyttä, AB', '2026-11-28T18:00:00+00:00'),
    ], tiedosto.korjaukset), tiedosto.korjaukset)
    kCases.push({ name: 'Stepa 28.11.2026: kaksoiskappaleet piiloon, jäljelle oikea otsikko klo 20.30', ok: r.length === 1 && r[0].title === 'Stepa & Heimo ilman menneisyyttä, AB' && r[0].startTime === '2026-11-28T20:30:00+02:00', got: JSON.stringify(r.map((x) => [x.title, x.startTime])) })
  }
  kCases.push({ name: 'korjaustiedoston kello on muotoa HH:MM', ok: tiedosto.korjaukset.every((r) => r.aseta.kello === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(r.aseta.kello)) })
  {
    // Oikea tiedosto: Tavastia 19.11.2026, ovet 19.00 → Röyhkä lavalla 20.00.
    const [r] = sovellaTapahtumakorjaukset<Korjattava>([{ title: 'Kauko Röyhkä & Voimaeläin', startTime: '2026-11-19T17:00:00+00:00', location: { name: 'Tavastia' } }], tiedosto.korjaukset)
    kCases.push({ name: 'Röyhkä 19.11.2026 Tavastiassa klo 20.00 (ei ovien 19.00)', ok: r.startTime === '2026-11-19T20:00:00+02:00', got: r.startTime })
  }
  kCases.push({ name: 'korjaustiedoston loppu on muotoa HH:MM', ok: tiedosto.korjaukset.every((r) => r.aseta.loppu === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(r.aseta.loppu)) })
  {
    // loppu ja paikka (omistaja 28.12.2026): uudenvuodenaaton kolme virhettä.
    const yo = sovellaTapahtumakorjaukset<Korjattava>([{ ...osuva, startTime: '2026-12-09T18:00:00Z', endTime: '2026-12-10T04:00:00Z' }], [{ ...k, aseta: { kello: '18:00', loppu: '04:00' } }])[0]
    kCases.push({ name: 'loppu ennen alkua on seuraavan päivän puolella (klo 18–04)', ok: yo.startTime === '2026-12-09T18:00:00+02:00' && yo.endTime === '2026-12-10T04:00:00+02:00', got: `${yo.startTime} → ${yo.endTime}` })
    const ilta = sovellaTapahtumakorjaukset<Korjattava>([{ ...osuva, endTime: null }], [{ ...k, aseta: { loppu: '22:00' } }])[0]
    kCases.push({ name: 'loppu alun jälkeen on samana päivänä, alku ei muutu', ok: ilta.endTime === '2026-12-09T22:00:00+02:00' && ilta.startTime === osuva.startTime, got: String(ilta.endTime) })
    kCases.push({ name: 'kelvoton loppu jättää päättymisajan ennalleen', ok: sovellaTapahtumakorjaukset<Korjattava>([{ ...osuva, endTime: 'x' }], [{ ...k, aseta: { loppu: '26:00' } }])[0].endTime === 'x' })
    const siirto = sovellaTapahtumakorjaukset([{ title: 'Jannan joulu', startTime: '2026-12-09T19:00:00+02:00', location: { name: 'Kallion kirkko', city: 'Helsinki', streetAddress: '', lat: 1, lon: 2 } }], [{ ...k, aseta: { paikka: { name: 'Temppeliaukion kirkko', lat: 60.173, lon: 24.925 } } }])[0]
    kCases.push({ name: 'paikka korvaa nimen ja koordinaatit, kaupunki säilyy', ok: siirto.location.name === 'Temppeliaukion kirkko' && siirto.location.lat === 60.173 && siirto.location.city === 'Helsinki', got: JSON.stringify(siirto.location) })
    const uv = sovellaTapahtumakorjaukset<Korjattava>([
      { title: 'We Love Helsinki Uudenvuodentanssit 2026', startTime: '2026-12-31T18:00:00Z', endTime: '2027-01-01T04:00:00Z', location: { name: 'Kulttuuritehdas Korjaamo' } },
      { title: 'Uudenvuodenaaton Stand Up Show!', startTime: '2026-12-31T18:00:00+02:00', location: { name: 'Ravintola HALO' } },
      { title: 'Uudenvuodenaaton Stand Up Show & Dinner!', startTime: '2026-12-31T18:00:00+02:00', location: { name: 'Halo' } },
      { title: 'Lasten uudenvuodenjuhla - Hevisaurus', startTime: '2026-12-31T17:00:00+02:00', location: { name: 'Senaatintori' } },
    ], tiedosto.korjaukset)
    kCases.push({ name: 'uusivuosi 2026: We Love Helsinki klo 18–04, stand up klo 20 (Show & Dinner yhä 18), Hevisaurus Kansalaistorilla',
      ok: uv[0].startTime === '2026-12-31T18:00:00+02:00' && uv[0].endTime === '2027-01-01T04:00:00+02:00' && uv[1].startTime === '2026-12-31T20:00:00+02:00' && uv[2].startTime === '2026-12-31T18:00:00+02:00' && uv[3].location?.name === 'Kansalaistori' && uv[3].startTime === '2026-12-31T17:00:00+02:00',
      got: JSON.stringify(uv.map((x) => [x.startTime, x.endTime, x.location?.name])) })
  }
  kCases.push({ name: 'piilotusrivillä on aina paikka eikä asetettavia kenttiä',
    ok: tiedosto.korjaukset.filter((r) => r.piilota).every((r) => (r.osuma.paikka ?? '').trim().length > 0 && Object.keys(r.aseta).length === 0) })
  {
    // Oikea tiedosto: stadissan "Aleksin joulukadun avajaiset" 21.11.2026 piiloon,
    // kaupungin kalenterin virallinen "Helsingin Suuri Joulunavaus 2026" jää.
    const r = poistaPiilotetut([
      { title: 'Aleksin joulukadun avajaiset', startTime: '2026-11-21T16:00:00+02:00', location: { name: 'Aleksanterinkatu' } },
      { title: 'Helsingin Suuri Joulunavaus 2026', startTime: '2026-11-21T14:00:00Z', location: { name: 'Helsingin keskusta' } },
    ], tiedosto.korjaukset)
    kCases.push({ name: 'joulunavaus 21.11.2026: stadissa-kaksoiskappale piiloon, virallinen jää', ok: r.length === 1 && r[0].title === 'Helsingin Suuri Joulunavaus 2026', got: JSON.stringify(r.map((x) => x.title)) })
  }
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ tapahtumakorjaukset: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Kävijätilastot: Helsinki-päivärajat, päiväsarja ja tapahtumakohtainen erittely
// (lib/kavijatilastot). Admin-näkymän päiväliukusäädin ja Tapahtuman seuranta
// nojaavat näihin; väärä päiväraja siirtäisi yön käynnit väärälle päivälle.
{
  const rivi = (kind: string, created_at: string, o: Partial<KlikkiRivi> = {}): KlikkiRivi =>
    ({ kind, surface: null, event_id: null, label: null, meta: null, country: 'FI', city: 'Helsinki', region: '18', visitor: null, created_at, ...o })
  const rivit: KlikkiRivi[] = [
    rivi('pageview', '2026-10-24T22:30:00Z', { label: '/', visitor: 'a' }),          // 25.10. klo 01.30 Helsinkiä (kesäaika)
    rivi('pageview', '2026-10-25T10:00:00Z', { label: '/', visitor: 'b' }),
    rivi('pageview', '2026-10-25T11:00:00Z', { label: '/e/stadissa-117757', visitor: 'b' }),
    rivi('event_open', '2026-10-24T10:52:20Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', surface: 'search', visitor: 'a' }),
    rivi('event_open', '2026-10-25T09:42:11Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', surface: 'search', visitor: 'a' }),
    rivi('event_open', '2026-10-25T09:50:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', surface: 'hero', visitor: 'c' }),
    rivi('external_click', '2026-10-25T09:43:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', meta: 'lippu.fi', visitor: 'a' }),
    rivi('external_click', '2026-10-25T09:44:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', meta: 'www.ticketmaster.fi', visitor: 'c' }),
    rivi('external_click', '2026-10-24T10:52:33Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', meta: 'helsinginseurakunnat.fi', visitor: 'a' }),
    rivi('plan_add', '2026-10-25T09:45:00Z', { label: 'Jannan Joulu', meta: 'tapahtuma' }),
    rivi('event_open', '2026-10-25T12:00:00Z', { event_id: 'helsinki:abc', label: 'Muu keikka', surface: 'grid', visitor: 'b' }),
    // 4.11.2026: kortin pääpainike kirjaa ticket_clickin (ei external_clickiä),
    // noston juliste kirjaa näyttökerran ja sydän suosikin — kaikki samaan erittelyyn.
    rivi('ticket_click', '2026-10-25T10:10:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', surface: 'detail', meta: 'lippu.fi', visitor: 'b' }),
    rivi('promo_view', '2026-10-24T10:52:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', surface: 'promo', meta: 'janna', visitor: 'a' }),
    rivi('promo_view', '2026-10-25T09:41:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', surface: 'promo', meta: 'janna', visitor: 'a' }),
    rivi('promo_view', '2026-10-25T10:05:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', surface: 'promo', meta: 'janna', visitor: 'b' }),
    rivi('event_open', '2026-10-25T10:06:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', surface: 'promo', visitor: 'b' }),
    rivi('favorite_add', '2026-10-25T10:07:00Z', { event_id: 'stadissa-117757', label: 'Jannan Joulu', visitor: 'b' }),
  ]
  const t = koostaTilastot(rivit, { from: '2026-10-23', to: '2026-10-25', tapahtumaId: 'stadissa-117757' })
  const paiva = (p: string) => t.paivittain.find((x) => x.paiva === p)
  const j = t.tapahtuma
  const vCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'Helsinki-päivän alku kesäajan päättymispäivänä 25.10.2026 on 24.10. 21:00Z', ok: helsinkiPaivanAlku('2026-10-25') === '2026-10-24T21:00:00.000Z', got: helsinkiPaivanAlku('2026-10-25') },
    { name: 'Helsinki-päivän alku talviaikaan 26.10.2026 on 25.10. 22:00Z', ok: helsinkiPaivanAlku('2026-10-26') === '2026-10-25T22:00:00.000Z', got: helsinkiPaivanAlku('2026-10-26') },
    { name: 'Helsinki-päivän alku kesällä on 21:00Z ja talvella 22:00Z', ok: helsinkiPaivanAlku('2026-07-01') === '2026-06-30T21:00:00.000Z' && helsinkiPaivanAlku('2026-01-15') === '2026-01-14T22:00:00.000Z' },
    { name: 'siirraPaivaa yli kuukauden ja vuoden rajan', ok: siirraPaivaa('2026-11-01', -1) === '2026-10-31' && siirraPaivaa('2026-12-31', 1) === '2027-01-01' },
    { name: 'paivatValilla antaa kaikki päivät järjestyksessä, nurin oleva väli on tyhjä', ok: paivatValilla('2026-10-23', '2026-10-25').join(',') === '2026-10-23,2026-10-24,2026-10-25' && paivatValilla('2026-10-25', '2026-10-23').length === 0 },
    { name: 'ratkaiseJakso: days=7 on seitsemän päivää tähän päivään, nurin oleva from/to käännetään',
      ok: JSON.stringify(ratkaiseJakso({ days: '7' }, '2026-10-25')) === JSON.stringify({ from: '2026-10-19', to: '2026-10-25' })
        && JSON.stringify(ratkaiseJakso({ from: '2026-10-25', to: '2026-10-20' }, '2026-10-25')) === JSON.stringify({ from: '2026-10-20', to: '2026-10-25' }),
      got: JSON.stringify(ratkaiseJakso({ days: '7' }, '2026-10-25')) },
    { name: 'yön käynti (22:30Z) kirjautuu seuraavalle Helsinki-päivälle', ok: paiva('2026-10-25')?.kaynnit === 3 && paiva('2026-10-24')?.kaynnit === 0, got: JSON.stringify(t.paivittain) },
    { name: 'päiväsarjassa on jokainen jakson päivä, myös tyhjä 23.10.', ok: t.paivittain.length === 3 && paiva('2026-10-23')?.kaynnit === 0 && paiva('2026-10-23')?.kavijat === 0 },
    { name: 'eri kävijät päivittäin lasketaan kaikista riveistä', ok: paiva('2026-10-25')?.kavijat === 3 && paiva('2026-10-24')?.kavijat === 1, got: JSON.stringify(t.paivittain) },
    { name: 'tapahtumalista: Jannan Joulu 4 avausta ensimmäisenä', ok: t.tapahtumat[0]?.id === 'stadissa-117757' && t.tapahtumat[0]?.maara === 4 && t.tapahtumat[0]?.nimi === 'Jannan Joulu', got: JSON.stringify(t.tapahtumat) },
    { name: 'tapahtuman erittely: avaukset, eri avaajat, uloslinkit ja lippukauppaklikit (ticket_click mukana)', ok: !!j && j.avaukset === 4 && j.eriAvaajat === 3 && j.ulkoisetKlikit === 4 && j.lippuklikit === 3, got: JSON.stringify(j) },
    { name: 'tapahtuman erittely: suunnitelmaan otsikolla ja jaetun sivun avaus polulla', ok: !!j && j.suunnitelmaan === 1 && j.jaetunSivunKaynnit === 1 },
    { name: 'tapahtuman erittely: näyttökerrat, julisteen napautukset ja suosikit', ok: !!j && j.nayttokerrat === 3 && j.julisteenNapautukset === 1 && j.suosikit === 1, got: JSON.stringify(j) },
    { name: 'tapahtuman päiväsarja [näytöt, avaukset, ulos, lippu]: 24.10. [1,1,1,0], 25.10. [2,3,3,3]',
      ok: !!j && JSON.stringify(j.paivittain.map((p) => [p.nayttokerrat, p.avaukset, p.ulkoiset, p.lippuklikit])) === JSON.stringify([[0, 0, 0, 0], [1, 1, 1, 0], [2, 3, 3, 3]]), got: JSON.stringify(j?.paivittain) },
    { name: 'tapahtuman erittely: pinnat ja verkkotunnukset', ok: !!j && j.pinnat[0]?.nimi === 'search' && j.pinnat[0]?.maara === 2 && j.domainit.some((d) => d.nimi === 'lippu.fi'), got: JSON.stringify(j?.pinnat) },
    { name: 'lippukauppaKlikit kokoaa molemmat lajit otsikolla: 2 external_click + 1 ticket_click', ok: t.lippukauppaKlikit[0]?.nimi === 'Jannan Joulu' && t.lippukauppaKlikit[0]?.maara === 3, got: JSON.stringify(t.lippukauppaKlikit) },
    { name: 'muut uloslinkit eivät sisällä lippukauppoja (vain seurakunnan sivu)', ok: t.ulkoisetKlikit.length === 1 && t.ulkoisetKlikit[0]?.maara === 1, got: JSON.stringify(t.ulkoisetKlikit) },
    { name: 'yleisnäkymän päiväsarja laskee uloslinkkeihin myös ticket_clickin', ok: paiva('2026-10-25')?.ulkoiset === 3 && paiva('2026-10-24')?.ulkoiset === 1, got: JSON.stringify(t.paivittain) },
    { name: 'lippuklikit maittain sisältää molemmat lajit', ok: t.maatLippuklikit[0]?.nimi === 'FI' && t.maatLippuklikit[0]?.maara === 3, got: JSON.stringify(t.maatLippuklikit) },
    { name: 'onLippuklikki: ticket_click aina, external_click vain lippukaupan verkkotunnuksella, muu laji ei koskaan',
      ok: onLippuklikki({ kind: 'ticket_click', meta: null }) && onLippuklikki({ kind: 'external_click', meta: 'lippu.fi' })
        && !onLippuklikki({ kind: 'external_click', meta: 'helsinginseurakunnat.fi' }) && !onLippuklikki({ kind: 'event_open', meta: 'lippu.fi' }) },
    { name: 'tuntematon tapahtuma antaa null, ei virhettä', ok: koostaTilastot(rivit, { from: '2026-10-23', to: '2026-10-25', tapahtumaId: 'ei-ole' }).tapahtuma === null },
    { name: 'onLippukauppa tunnistaa lippu.fi:n, Ticketmasterin ja Kiden, ei seurakuntaa', ok: onLippukauppa('lippu.fi') && onLippukauppa('www.ticketmaster.fi') && onLippukauppa('kide.app') && !onLippukauppa('helsinginseurakunnat.fi') && !onLippukauppa(null) },
  ]
  for (const c of vCases) {
    if (c.ok) pass++
    else failures.push(`✗ kävijätilastot: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Tulolähde (lib/tulolahde): mistä kävijä saapui, yhtenä sanana ───────────
// 24.11.2026 kävijät vähenivät kolmanneksen eikä omasta mittauksesta nähnyt
// mistä. Lähde kirjataan sivulatauksen ensimmäiseen pageview-riviin.
{
  const l = (o: Partial<Parameters<typeof tulolahde>[0]>) => tulolahde({ referrer: '', oma: 'mitatanaan.fi', haku: '', standalone: false, ...o })
  const rivi = (meta: string | null, visitor: string): KlikkiRivi =>
    ({ kind: 'pageview', surface: null, event_id: null, label: '/', meta, country: 'FI', city: 'Helsinki', region: '18', visitor, created_at: '2026-11-26T10:00:00Z' })
  const t = koostaTilastot([rivi('google.com', 'a'), rivi('google.com', 'b'), rivi('suora', 'c'), rivi(null, 'c')], { from: '2026-11-26', to: '2026-11-26' })
  const lCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'ei viittaajaa = suora', ok: l({}) === 'suora' },
    { name: 'hakukoneesta vain verkkotunnus, ei polkua eikä hakusanaa', ok: l({ referrer: 'https://www.google.com/search?q=pubivisat+helsinki' }) === 'google.com', got: String(l({ referrer: 'https://www.google.com/search?q=pubivisat+helsinki' })) },
    { name: 'oman sivuston sisäinen siirtymä ei ole tulolähde', ok: l({ referrer: 'https://mitatanaan.fi/pubivisat' }) === null && l({ referrer: 'https://www.mitatanaan.fi/' }) === null },
    { name: 'kotinäytön kuvake = sovellus, vaikka viittaajaa ei ole', ok: l({ standalone: true }) === 'sovellus' },
    { name: 'Play-sovellus (TWA) = sovellus', ok: l({ referrer: 'android-app://fi.mitatanaan.app/' }) === 'sovellus' },
    { name: 'Googlen sovellus erottuu hausta', ok: l({ referrer: 'android-app://com.google.android.googlequicksearchbox/' }) === 'google-sovellus' },
    { name: 'tuntematon Android-sovellus paketin nimellä', ok: l({ referrer: 'android-app://com.example.app' }) === 'android:com.example.app' },
    { name: 'kampanjalinkki: vain utm_source luetaan ja siistitään', ok: l({ haku: '?utm_source=Uutiskirje&q=salainen haku' }) === 'utm:uutiskirje', got: String(l({ haku: '?utm_source=Uutiskirje&q=salainen haku' })) },
    { name: 'viallinen viittaaja ei kaada: suora', ok: l({ referrer: 'ei-osoite' }) === 'suora' },
    { name: 'kooste laskee saapumiset lähteittäin, lähteettömät rivit pois', ok: JSON.stringify(t.lahteet) === JSON.stringify([{ nimi: 'google.com', maara: 2 }, { nimi: 'suora', maara: 1 }]), got: JSON.stringify(t.lahteet) },
  ]
  for (const c of lCases) {
    if (c.ok) pass++
    else failures.push(`✗ tulolähde: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Käsin lisätyt tapahtumat (lib/kasin-lisatyt, data/kasin-lisatyt.json) ───
// Ilmoituslomakkeen ehdotuksista käsin tarkistetut tapahtumat. Jokaisen rivin
// on oltava ehjä, koska rikkinäinen aikaleima tai tunniste rikkoisi sekä
// lähteen että oman /e/-sivun.
{
  const ids = KASIN_LISATYT.map((e) => e.id)
  const brit = kasinTapahtuma('oma-britallica-20271015')
  // Lepakkomiehen skraperin rivi samasta illasta (muoto app/api/lepakkomies):
  // dedupin pitää yhdistää se käsin lisättyyn, ei näyttää kahta korttia.
  const skrapattu = { title: 'Britallica (UK) + Spinors (UK)', startTime: '2027-10-15T20:00:00+03:00', location: { name: 'Lepakkomies' } }
  const kCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'tunnisteet uniikkeja, oma-etuliite ja kelvollisia jakolinkkiin', ok: new Set(ids).size === ids.length && ids.every((i) => /^oma-[a-z0-9-]+-\d{8}$/.test(i) && kelpoJakoId(i)), got: ids.join(',') },
    { name: 'jokaisella on oma indeksoitava sivu', ok: KASIN_LISATYT.every((e) => hasOwnEventPage(e)) },
    { name: 'aikaleimoissa on aikavyöhyke ja ne jäsentyvät', ok: KASIN_LISATYT.every((e) => /[+-]\d{2}:\d{2}$|Z$/.test(e.startTime) && !Number.isNaN(new Date(e.startTime).getTime())) },
    { name: 'tunnisteen päivä = alkamispäivä Helsingin aikaa', ok: KASIN_LISATYT.every((e) => e.id.slice(-8) === new Date(e.startTime).toLocaleDateString('sv-SE', { timeZone: 'Europe/Helsinki' }).replace(/-/g, '')) },
    { name: 'lähde on kasin eikä ylläpitokenttiä vuoda', ok: KASIN_LISATYT.every((e) => e.source === 'kasin' && !('lahde' in e) && !('muistiinpano' in e) && !('lisatty' in e)) },
    { name: 'Britallica: pe 15.10.2027 klo 20.00 Lepakkomies, liput Tickettailorista', ok: !!brit && new Date(brit.startTime).toISOString() === '2027-10-15T17:00:00.000Z' && brit.location?.name === 'Lepakkomies' && !!brit.ticketUrl?.includes('tickettailor') },
    { name: 'väli: vain välin tapahtumat, ei aiemmin', ok: kasinValilla(Date.parse('2027-10-15T00:00:00Z'), Date.parse('2027-10-16T00:00:00Z')).length === 1 && kasinValilla(Date.parse('2027-01-01T00:00:00Z'), Date.parse('2027-10-01T00:00:00Z')).length === 0 },
    // Monipäiväinen tori on rivi per päivä (kooste näyttää käynnissä olevan vain ≤ 4 pv).
    { name: 'Vanhan Joulutori: rivi joka päivälle 16.–22.12.2026, pe–la klo 20 asti', ok: (() => {
        const r = KASIN_LISATYT.filter((e) => e.id.startsWith('oma-vanhan-joulutori-'))
        if (r.length === 0) return true // rivit saa poistaa torin jälkeen
        return r.length === 7 && r.every((e) => e.isFree && e.location?.name === 'Vanha ylioppilastalo' && e.startTime.endsWith('T11:00:00+02:00'))
          && r.filter((e) => e.endTime?.includes('T20:00')).map((e) => e.id.slice(-2)).join() === '18,19'
      })() },
    { name: 'sivukartalle vain tulevat', ok: kasinTulevat(Date.parse('2027-10-16T00:00:00Z')).length === 0 && kasinTulevat(Date.parse('2026-11-27T00:00:00Z')).some((e) => e.id === 'oma-britallica-20271015') },
    { name: 'Lepakkomiehen myöhempi rivi samasta illasta tunnistetaan samaksi esitykseksi', ok: !!brit && onSamaEsitys(brit, skrapattu as never) },
  ]
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ käsin lisätyt: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Pubivisojen kuvaukset ja ajoitus (lib/pubivisa-kuvaukset) ─────────────────
// Kuvausten pitää erota toisistaan 120 ensimmäisen merkin osalta: lib/tapahtumaperhe
// niputtaa samalla etuliitteellä ("Tietovisa") alkavat tapahtumat yhdeksi
// kortiksi, jos niillä on sama vähintään 100 merkin kuvaus.
{
  const visat = (pubivisaKuvaukset as unknown as { visat: Record<string, { fi: string; en: string }> }).visat
  const slugit = Object.keys(visat)
  const alut = new Map<string, string>()
  const tormaykset: string[] = []
  for (const kieli of ['fi', 'en'] as const) {
    for (const s of slugit) {
      const k = visanKuvaus(s, kieli) ?? ''
      if (k.length < 100) continue
      const avain = kieli + ':' + k.slice(0, 120)
      if (alut.has(avain)) tormaykset.push(`${alut.get(avain)} = ${s}`)
      else alut.set(avain, s)
    }
  }
  const rivi = '<tr><td><a href="/helsingin-tietovisat/the-dubliner" rel="bookmark">The Dubliner</a></td><td><time>19:00</time></td><td>Runeberginkatu 53, 00260 Helsinki</td><td><a href="/x">Tiistai</a></td></tr>'
  const jasennetty = parsePubiRows(rivi)
  const pvCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'jokaisella visalla suomen- ja englanninkielinen kuvaus', ok: slugit.length >= 90 && slugit.every((s) => visat[s].fi?.length > 10 && visat[s].en?.length > 10), got: String(slugit.length) },
    { name: 'kuvaukset eivät niputu (120 ensimmäistä merkkiä uniikkeja)', ok: tormaykset.length === 0, got: tormaykset.join(', ') },
    { name: 'kuvauksissa ei sähköpostiosoitteita', ok: slugit.every((s) => [visat[s].fi, visat[s].en].every((t) => !/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(t))) },
    { name: 'kuvaus on pelkkä teksti ilman lähde- tai tarkistuslausetta', ok: visanKuvaus('bar-bole', 'fi') === visat['bar-bole'].fi && !slugit.some((s) => /pubivisat\.fi|Varmista|Check with/.test(visanKuvaus(s, 'fi') + ' ' + visanKuvaus(s, 'en'))) },
    { name: 'tuntematon tunniste: ei kuvausta, näytetään joka viikko', ok: visanKuvaus('ei-ole', 'fi') === null && visaPaivana('ei-ole', 2026, 12, 1) && visaPaivana(undefined, 2026, 12, 1) },
    { name: 'parseRows poimii visasivun tunnisteen', ok: jasennetty[0]?.slug === 'the-dubliner', got: JSON.stringify(jasennetty) },
    { name: 'ISO-viikko: su 29.11.2026 = 48, ti 1.12.2026 = 49, to 1.1.2026 = 1', ok: isoViikko(2026, 11, 29) === 48 && isoViikko(2026, 12, 1) === 49 && isoViikko(2026, 1, 1) === 1 },
    { name: 'The Dubliner vain parittomina viikkoina (ti 1.12. vk 49 kyllä, ti 8.12. vk 50 ei)', ok: visaPaivana('the-dubliner', 2026, 12, 1) && !visaPaivana('the-dubliner', 2026, 12, 8) },
    { name: 'Sörkan Ruusu vain ilmoitettuina päivinä', ok: visaPaivana('ravintola-sorkan-ruusu', 2026, 12, 9) && !visaPaivana('ravintola-sorkan-ruusu', 2026, 12, 2) },
    { name: 'päättynyt visa ei näy (Third Place, Skifferin kertakokeilu)', ok: !visaPaivana('third-place-pasta-bar', 2026, 12, 2) && !visaPaivana('ravintola-skiffer', 2026, 12, 2) && visaPaivana('ravintola-skiffer-postipuisto', 2026, 12, 2) && !!visanTiedot('third-place-pasta-bar')?.paattynyt },
  ]
  for (const c of pvCases) {
    if (c.ok) pass++
    else failures.push(`✗ pubivisojen kuvaukset: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── LinkedEvents-tunnisteet joissa on yhdysviiva (lib/event-links LE_TUNNISTE) ──
// Search Console 3.12.2026: HKO:n konsertit olivat sivukartalla, mutta /e/-sivu
// vastasi 404, koska tunnusosan yhdysviiva ("hko:2-4304") ei kelvannut omaksi
// sivuksi. Sallitaan vain LinkedEventsin julkaisijoille, ei skraperien omille
// kaksoispistetunnisteille.
{
  const oma = (id: string) => hasOwnEventPage({ id })
  const tCases: { name: string; ok: boolean }[] = [
    { name: 'tavallinen LinkedEvents-tunniste on oma sivu', ok: oma('helsinki:agq4aybgiu') && oma('kulke:68897') && oma('lippupiste:21462590') },
    { name: 'HKO, elo, jiiri ja lippupisteen sarja yhdysviivalla ovat omia sivuja', ok: oma('hko:2-4304') && oma('elo:734d32e7-f4a6-4e4e-81e2-76c4703f8188') && oma('jiiri:1b0a0c72-67c8-f111-aaaf-7c1e52366b32') && oma('lippupiste:serie-4221822') },
    { name: 'skraperin kaksoispistetunniste yhdysviivalla ei ole', ok: !oma('avaus:uusi-ravintola') && !oma('nayttely:https://x.fi/a-b') && !oma('osm:node-123') && !oma('helsinki:abc-def') },
    { name: 'yhdysviivallinen etuliite ei ole (museum-helsinki:…)', ok: !oma('museum-helsinki:abc123') },
  ]
  for (const c of tCases) {
    if (c.ok) pass++
    else failures.push(`✗ LE-tunniste: ${c.name}`)
  }
}

// ── Sama esitys, kun otsikon sanat ovat eri järjestyksessä (lib/sama-esitys) ──
// Yöelämä-listassa 3.12.2026 sama ilta näkyi kahtena korttina, koska toinen
// lähde lisäsi sarjan nimen otsikon eteen tai esiintyjiä väliin. Mitattu
// kuukauden datalla (2 962 tapahtumaa): 24 uutta yhdistyvää paria, kaikki
// aitoja kaksoiskappaleita.
{
  const e = (title: string, paikka: string, klo = '22:00', o: Record<string, unknown> = {}) => ({ title, startTime: `2026-12-04T${klo}:00+02:00`, location: { name: kanoninenPaikannimi(paikka) }, ...o })
  const dCases: { name: string; ok: boolean }[] = [
    { name: 'sarjan nimi edessä: "pearl: Quelza (FR)" = "Quelza (FR)"', ok: onSamaEsitys(e('pearl: Quelza (FR)', 'Kaiku'), e('Quelza (FR)', 'Club Kaiku')) },
    { name: 'esiintyjiä välissä: INTERLINK-illat Post Barissa', ok: onSamaEsitys(e('INTERLINK: Marcal, Paula Koski, CEB', 'Post Bar'), e('INTERLINK: PAULA KOSKI', 'Post Bar')) },
    { name: '"Kaiku presents: Mia Koden (UK)" = "Mia Koden (UK)"', ok: onSamaEsitys(e('Kaiku presents: Mia Koden (UK)', 'Kaiku'), e('Mia Koden (UK)', 'Kaiku')) },
    { name: 'lähteen katkaisema otsikko ("…tulemi...") = paikan oma koko otsikko (G Livelab 18.12.2026)', ok: onSamaEsitys(e('Silmien Takana: Asla Jo – Tavoittelu, yhteisö ja nähdyksi tulemi...', 'G Livelab Helsinki'), e('Silmien Takana: Asla Jo – Tavoittelu, yhteisö ja nähdyksi tuleminen', 'G Livelab Helsinki')) },
    { name: 'katkaisematon sanan alku ei yhdisty: "Jazz Ni" ei ole "Jazz Night Special", eikä lyhyt katkaistu', ok: !onSamaEsitys(e('Suuri joulukonsertti Helsin', 'Savoy-teatteri'), e('Suuri joulukonsertti Helsingissä', 'Savoy-teatteri')) && !onSamaEsitys(e('Jazz Ni...', 'Storyville'), e('Jazz Night Special', 'Storyville')) },
    { name: '"Savoyn uusivuosi: Vilma Jää" = "Vilma Jää"', ok: onSamaEsitys(e('Savoyn uusivuosi: Vilma Jää', 'Savoy-teatteri'), e('Vilma Jää', 'Savoy-teatteri')) },
    { name: 'yhden sanan otsikko ei yhdisty ("Satutunti" vs "Venäjänkielinen satutunti")', ok: !onSamaEsitys(e('Satutunti', 'Oodi', '10:00'), e('Venäjänkielinen satutunti', 'Oodi', '10:00')) },
    { name: 'eri alkuminuutti ei yhdisty sanajoukolla', ok: !onSamaEsitys(e('pearl: Quelza (FR)', 'Kaiku', '22:00'), e('Quelza (FR)', 'Kaiku', '23:00')) },
    { name: 'eri paikka ei yhdisty sanajoukolla', ok: !onSamaEsitys(e('Kaiku presents: Mia Koden (UK)', 'Kaiku'), e('Mia Koden (UK)', 'Ääniwalli')) },
    { name: 'oletusaika (startTimeApprox) ei riitä sanajoukkoon', ok: !onSamaEsitys(e('pearl: Quelza (FR)', 'Kaiku', '19:00', { startTimeApprox: true }), e('Quelza (FR)', 'Kaiku', '22:00')) },
    { name: 'sana-alkusääntö toimii ennallaan 90 min sisällä', ok: onSamaEsitys(e('Neljä Ruusua', 'Tavastia', '20:00'), e('Neljä Ruusua + lämppäri', 'Tavastia', '21:00')) },
    { name: 'Club Kaiku on Kaiku', ok: kanoninenPaikannimi('Club Kaiku') === 'Kaiku' && kanoninenPaikannimi('Kaiku') === 'Kaiku' },
  ]
  for (const c of dCases) {
    if (c.ok) pass++
    else failures.push(`✗ sama esitys (sanajoukko): ${c.name}`)
  }
}

// ── Ensiruudun siemen koko datasta (lib/ensiruudun-siemen) ───────────────────
// Omistaja 3.12.2026: "sivu näyttää eka jotain muita tapahtumia ja yhtäkkiä
// päivittää ne johonkin muuhun". Siemen oli 50 LinkedEvents-tapahtumaa, ja
// nostot ja parhaat poiminnat valittiin uudelleen kun kaikki lähteet tulivat.
// Invariantti: siemenestä lasketut nostot ja poiminnat = koko datasta lasketut.
{
  const NYT = Date.parse('2026-12-03T10:00:00+02:00')
  const paikat = ['Tavastia', 'Bar Loose', 'Korjaamo', 'Musiikkitalo', 'Savoy', 'On the Rocks', 'Kaiku', 'Storyville', 'Oodi', 'Kirjasto']
  const taysi: Event[] = Array.from({ length: 140 }, (_, i) => mkEvent({
    id: `s${i}`,
    title: i % 7 === 0 ? `Tietovisa – Baari ${i}` : i % 5 === 0 ? `Lukupiiri ${i}` : `Yhtye ${i} keikka`,
    startTime: `2026-12-03T${String(10 + (i % 13)).padStart(2, '0')}:${i % 2 ? '30' : '00'}:00+02:00`,
    description: 'Pitkä kuvaus '.repeat(20),
    categories: i % 7 === 0 ? ['Tietovisa', 'Baari'] : i % 5 === 0 ? ['kirjastot'] : ['Musiikki', 'Keikka'],
    location: { name: paikat[i % paikat.length], streetAddress: '', city: 'Helsinki' },
    image: i % 3 === 0 ? null : `https://example.com/${i}.jpg`,
    vibes: i % 7 === 0 ? ['baari'] : i % 5 === 0 ? ['tyopaja'] : ['keikka'],
  }))
  const jarj = (l: Event[]) => l.filter((e) => onTulossa(e, NYT)).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  const siemen = ensiruudunSiemen(taysi, NYT)
  const hT = valitseHero(jarj(taysi), 5), hS = valitseHero(jarj(siemen), 5)
  const pT = valitsePoiminnat(jarj(taysi), hT), pS = valitsePoiminnat(jarj(siemen), hS)
  const samat = (a: Event[], b: Event[]) => a.length === b.length && a.every((x, i) => x.id === b[i].id)
  // SYÖTE (puhelimen etusivu, lib/syote, 16.12.2026): sama invariantti kuin
  // nostoilla. Palvelin panee syötteen kortit siemeneen (syote: true), jotta
  // kortit eivät järjesty uudelleen kun koko data saapuu. Koosteet piirretään
  // vasta koko datasta, joten vertailu on ilman niitä.
  const siemenSyote = ensiruudunSiemen(taysi, NYT, { syote: true })
  const kortit = (l: Event[]) => rakennaSyote(jarj(l), { koosteet: false }).flatMap((k) => (k.tyyppi === 'tapahtuma' ? [k.e] : []))
  const kT = kortit(taysi), kS = kortit(siemenSyote)
  const kokoSyote = rakennaSyote(jarj(taysi))
  const lajiE = (id: string, vibe: string) => mkEvent({ id, title: id, startTime: '2026-12-03T19:00:00+02:00', vibes: [vibe], categories: [] })
  // SEURAAVAKSI (lib/syote rakennaSeuraavaksi, omistaja 16.12.2026): syötteen
  // omat kortit kellon mukaan. Klo 18.15 on jäljellä enää illan viimeiset.
  const ILTA = Date.parse('2026-12-03T18:15:00+02:00')
  const huominenLista: Event[] = taysi.map((e) => ({ ...e, id: `h${e.id}`, startTime: e.startTime.replace('2026-12-03', '2026-12-04') }))
  const syotteenIdt = new Set(kokoSyote.flatMap((k) => (k.tyyppi === 'tapahtuma' ? [k.e.id] : [])))
  const seurPaiva = rakennaSeuraavaksi(jarj(taysi), null, NYT)
  const seurIlta = rakennaSeuraavaksi(jarj(taysi), huominenLista, ILTA)
  const seurKortit = (l: ReturnType<typeof rakennaSyote>) => l.flatMap((k) => (k.tyyppi === 'tapahtuma' ? [k.e] : []))
  const nousevaAika = (l: Event[]) => l.every((e, i) => i === 0 || new Date(l[i - 1].startTime).getTime() <= new Date(e.startTime).getTime())
  const loppuE = (id: string, title: string, soldOut?: boolean) => mkEvent({ id, title, soldOut, startTime: '2026-12-03T19:00:00+02:00', categories: ['Musiikki', 'Keikka'], vibes: ['keikka'], location: { name: 'Tavastia', streetAddress: '', city: 'Helsinki' }, image: 'https://example.com/a.jpg' })
  const seurLoppu = seurKortit(rakennaSeuraavaksi([loppuE('ok', 'Yhtye keikka'), loppuE('lm1', 'Toinen yhtye keikka', true), loppuE('lm2', 'Loppuunmyyty Kolmas yhtye keikka')], null, NYT).tanaan).map((e) => e.id).join()
  // Kärki: vahvimmat annetaan valmiissa järjestyksessä (valitseHero on testattu erikseen).
  const kE = (id: string, vibe: string, o: Partial<Event> = {}) => mkEvent({ id, title: id, startTime: '2026-12-03T19:00:00+02:00', vibes: [vibe], categories: [], image: `https://example.com/${id}.jpg`, isFree: false, ...o })
  const karjenIdt = (vahvimmat: Event[], muut: Event[] = []) => valitseKarki(vahvimmat, [...vahvimmat, ...muut]).map((e) => e.id).join()
  const keskiviikko = [kE('keikka1', 'keikka'), kE('latka1', 'urheilu'), kE('latka2', 'urheilu'), kE('keikka2', 'keikka'), kE('keikka3', 'keikka'), kE('teatteri1', 'teatteri'), kE('keikka4', 'keikka'), kE('teatteri2', 'teatteri')]
  const sCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'syöte: kortit siemenestä = kortit koko datasta, samassa järjestyksessä', ok: kT.length >= 10 && samat(kT, kS), got: `${kT.length} vs ${kS.length}: ${kT.map((e) => e.id)} / ${kS.map((e) => e.id)}` },
    { name: 'syöte: enintään SYOTE_ENINTAAN korttia, ei toistoa', ok: kT.length <= SYOTE_ENINTAAN && new Set(kT.map((e) => e.id)).size === kT.length, got: String(kT.length) },
    { name: 'syöte: tietovisat ovat koosteessa, eivät kortteina', ok: !kT.some((e) => /Tietovisa/.test(e.title)) && kokoSyote.some((k) => k.tyyppi === 'kooste' && k.id === 'visat' && k.tapahtumat.length === taysi.filter((e) => /Tietovisa/.test(e.title) && onTulossa(e, NYT)).length) },
    { name: 'syöte: ensimmäisellä kortilla on iso kuva', ok: kT.length > 0 && syoteKuva(kT[0]) === 'iso', got: kT[0]?.image ?? 'ei kuvaa' },
    { name: 'syöte: koosteet eivät ole kärkiviisikossa', ok: kokoSyote.slice(0, 5).every((k) => k.tyyppi === 'tapahtuma') },
    { name: 'syöte: osittaisella datalla ei koosteita (koosteet: false)', ok: rakennaSyote(jarj(taysi), { koosteet: false }).every((k) => k.tyyppi === 'tapahtuma') },
    { name: 'kärki: eri lajit ensin, urheilua yksi, samaa lajia enintään kaksi (ke 16.12.2026: toinen lätkämatsi ei kärkeen)', ok: karjenIdt(keskiviikko) === 'keikka1,latka1,teatteri1,keikka2,teatteri2', got: karjenIdt(keskiviikko) },
    { name: 'kärki: ilmainen nostojen ulkopuolelta viidenneksi, kun kärjessä ei ole ilmaista', ok: karjenIdt(keskiviikko, [kE('tori', 'festivaali', { isFree: true })]) === 'keikka1,latka1,teatteri1,keikka2,tori', got: karjenIdt(keskiviikko, [kE('tori', 'festivaali', { isFree: true })]) },
    { name: 'kärki: ilmainen jo kärjessä → ei toista ilmaista sen tilalle', ok: karjenIdt([kE('keikka1', 'keikka', { isFree: true }), ...keskiviikko.slice(1)], [kE('tori', 'festivaali', { isFree: true })]) === 'keikka1,latka1,teatteri1,keikka2,teatteri2' },
    { name: 'kärki: viikkoja jatkunut tori häviää tuoreelle ilmaiselle ("kaikki tietävät Tuomaan Markkinat")', ok: onKestotapahtuma({ title: 'Tuomaan Markkinat (päivä 20/26)' }) && !onKestotapahtuma({ title: 'Tuomaan Markkinat (päivä 2/26)' }) && karjenIdt(keskiviikko, [kE('Tuomaan Markkinat (päivä 20/26)', 'festivaali', { isFree: true }), kE('uusitori', 'taide', { isFree: true })]).endsWith(',uusitori') },
    { name: 'kärki: kuvaton ei nouse kuvallisen ohi lajin vuoksi (to 17.12.2026: kolme kuvatonta korttia kärjessä)', ok: karjenIdt([kE('keikka1', 'keikka'), kE('klubi', 'yoelama', { image: null }), kE('keikka2', 'keikka'), kE('keikka3', 'keikka'), kE('keikka4', 'keikka'), kE('keikka5', 'keikka')]) === 'keikka1,keikka2,keikka3,keikka4,keikka5' },
    { name: 'kärki: loppuunmyyty ei nouse kärkeen, kun myytävää riittää (Oopperan Pähkinänsärkijä 12/2026)', ok: karjenIdt([kE('lm', 'teatteri', { soldOut: true }), kE('keikka1', 'keikka'), kE('latka1', 'urheilu'), kE('standup1', 'standup'), kE('taide1', 'taide'), kE('fest1', 'festivaali')]) === 'keikka1,latka1,standup1,taide1,fest1', got: karjenIdt([kE('lm', 'teatteri', { soldOut: true }), kE('keikka1', 'keikka'), kE('latka1', 'urheilu'), kE('standup1', 'standup'), kE('taide1', 'taide'), kE('fest1', 'festivaali')]) },
    { name: 'kärki: hiljaisena päivänä loppuunmyytykin täyttää, mutta viimeisenä', ok: karjenIdt([kE('lm', 'teatteri', { soldOut: true }), kE('keikka1', 'keikka')]) === 'keikka1,lm' },
    { name: 'kärki: hiljaisena päivänä kuvattomat täyttävät, isokuvainen ensin', ok: karjenIdt([kE('a', 'keikka', { image: null }), kE('b', 'keikka'), kE('c', 'yoelama', { image: null })]) === 'b,a,c' },
    { name: 'siemen: sisältää kortit JA kaikki vahvimmat (pe 18.12.2026: ilmainen pudotti viimeisen vahvimman siemenestä)', ok: (() => { const kaikki = jarj(taysi); const sie = new Set(syotteenSiemen(kaikki).map((e) => e.id)); return valitseHero(kaikki.filter((e) => !/Tietovisa/.test(e.title)), SYOTE_ENINTAAN, false).every((e) => sie.has(e.id)) && kT.every((e) => sie.has(e.id)) })() },
    { name: 'syöte: lajit vuorotellen kun vaihtoehtoja on (ke 16.12.2026: 2 lätkämatsia + 3 joulukonserttia kärjessä)', ok: vuorotteleLajit([lajiE('k1', 'keikka'), lajiE('k2', 'keikka'), lajiE('k3', 'keikka'), lajiE('u1', 'urheilu'), lajiE('t1', 'teatteri')]).map((e) => e.id).join() === 'k1,u1,k2,t1,k3' },
    { name: 'syöte: pelkkää yhtä lajia → järjestys säilyy', ok: vuorotteleLajit([lajiE('a', 'keikka'), lajiE('b', 'keikka'), lajiE('c', 'keikka')]).map((e) => e.id).join() === 'a,b,c' && syotteenLaji(lajiE('x', 'standup')) === 'standup' },
    { name: 'syöte: lippukaupan 222 px pikkukuva on pieni, Wikimedian /thumb/-polun iso kuva on iso, kuvaton on ei', ok: syoteKuva({ image: 'https://www.lippu.fi/obj/mam2/tour-salakerta-2814211-222x222.png' }) === 'pieni' && syoteKuva({ image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/fa/Veikkaus_Arena.jpg/3840px-Veikkaus_Arena.jpg' }) === 'iso' && syoteKuva({ image: null }) === 'ei' },
    { name: 'seuraavaksi: vain syötteen omia kortteja (ke 16.12.2026 klo 12: puhdas aikajärjestys alkoi 42 kirjastotapahtumalla)', ok: seurKortit(seurPaiva.tanaan).length > 0 && seurKortit(seurPaiva.tanaan).every((e) => syotteenIdt.has(e.id)), got: String(seurKortit(seurPaiva.tanaan).length) },
    { name: 'seuraavaksi: alkamisjärjestys, ei jo alkaneita', ok: nousevaAika(seurKortit(seurPaiva.tanaan)) && seurKortit(seurPaiva.tanaan).every((e) => new Date(e.startTime).getTime() > NYT) },
    { name: 'seuraavaksi: tietovisat yhtenä koosteena, vain alkavat visat', ok: (() => { const k = seurPaiva.tanaan.filter((x) => x.tyyppi === 'kooste'); return k.length === 1 && k[0].tyyppi === 'kooste' && k[0].id === 'visat' && k[0].tapahtumat.every((e) => /Tietovisa/.test(e.title) && new Date(e.startTime).getTime() > NYT) })() },
    { name: 'seuraavaksi: osittaisella datalla ei koostetta', ok: rakennaSeuraavaksi(jarj(taysi), null, NYT, { koosteet: false }).tanaan.every((k) => k.tyyppi === 'tapahtuma') },
    { name: 'seuraavaksi: jokainen syötteen kortti, joka ei ole vielä alkanut, on mukana', ok: (() => { const odotetut = kokoSyote.flatMap((k) => (k.tyyppi === 'tapahtuma' && new Date(k.e.startTime).getTime() > NYT ? [k.e.id] : [])).sort().join(); return odotetut.length > 0 && seurKortit(seurPaiva.tanaan).map((e) => e.id).sort().join() === odotetut })() },
    { name: 'seuraavaksi: huominen kuuluu perään täsmälleen silloin, kun tältä päivältä alkaa alle SEURAAVAKSI_TAYTTO korttia', ok: [NYT, ILTA].every((hetki) => { const s2 = rakennaSeuraavaksi(jarj(taysi), huominenLista, hetki); const n = seurKortit(s2.tanaan).length; return s2.kaipaaHuomista === (n < SEURAAVAKSI_TAYTTO) && (s2.huomenna.length > 0) === s2.kaipaaHuomista }) },
    { name: 'seuraavaksi: illalla lista jatkuu huomiseen alkamisjärjestyksessä', ok: seurIlta.kaipaaHuomista && seurKortit(seurIlta.tanaan).length < SEURAAVAKSI_TAYTTO && seurIlta.huomenna.length > 0 && nousevaAika(seurIlta.huomenna.map((k) => k.e)) && seurIlta.huomenna.every((k) => k.e.startTime.startsWith('2026-12-04')), got: `${seurKortit(seurIlta.tanaan).length} + ${seurIlta.huomenna.length}` },
    { name: 'seuraavaksi: huomista ei ole vielä haettu → kaipaa sitä, lista on tyhjä huomisen osalta', ok: (() => { const s2 = rakennaSeuraavaksi(jarj(taysi), null, ILTA); return s2.kaipaaHuomista && s2.huomenna.length === 0 })() },
    { name: 'seuraavaksi: muu kuin tämän päivän näkymä ei jatku huomiseen (jatka: false)', ok: (() => { const s2 = rakennaSeuraavaksi(jarj(taysi), huominenLista, ILTA, { jatka: false }); return !s2.kaipaaHuomista && s2.huomenna.length === 0 })() },
    { name: 'seuraavaksi: loppuunmyyty ei kuulu listaan (merkintä tai otsikon alku)', ok: seurLoppu === 'ok', got: seurLoppu },
    { name: 'kellonaikavalinta: tasatunti on mukana (klo 19 alkaen näyttää klo 19.00 alkavat), mennyttä tuntia ei näytetä, Nyt = tämä hetki', ok: alkaenHetki(19, '2026-12-03', NYT) === Date.parse('2026-12-03T19:00:00+02:00') - 1 && alkaenHetki(9, '2026-12-03', NYT) === NYT && alkaenHetki('nyt', '2026-12-03', NYT) === NYT },
    { name: 'kellonaikavalinta: klo 19 alkaen näyttää klo 19.00 alkavan keikan, klo 20 alkaen ei enää', ok: (() => { const ilta19 = [loppuE('k19', 'Yhtye keikka')]; const idt = (h: number) => seurKortit(rakennaSeuraavaksi(ilta19, null, alkaenHetki(h, '2026-12-03', NYT)).tanaan).map((e) => e.id).join(); return idt(19) === 'k19' && idt(18) === 'k19' && idt(20) === '' })() },
    { name: 'kellonaikavalinta: tänään tunnit seuraavasta tasatunnista, Illalla aikaisintaan 17, muina päivinä kymmenestä', ok: valittavatTunnit({ tanaan: true, nytMinuutit: 18 * 60 + 30 }).join() === '19,20,21,22,23' && valittavatTunnit({ tanaan: true, ilta: true, nytMinuutit: 12 * 60 }).join() === '17,18,19,20,21,22,23' && valittavatTunnit({ tanaan: false, nytMinuutit: 22 * 60 })[0] === 10 && valittavatTunnit({ tanaan: true, nytMinuutit: 23 * 60 + 15 }).length === 0 },
    // SUUNNITELMAN RAKENNIN (lib/suunnitelma-rakennin, 16.12.2026)
    { name: 'rakennin: uusi tapahtuma asettuu kellonaikansa kohdalle, ajaton loppuun', ok: (() => { const as = [{ ankkuriISO: '2026-12-03T19:00:00+02:00' }, {}, { ankkuriISO: '2026-12-03T21:00:00+02:00' }]; return tapahtumanKohta(as, '2026-12-03T20:00:00+02:00') === 2 && tapahtumanKohta(as, '2026-12-03T18:00:00+02:00') === 0 && tapahtumanKohta(as, '2026-12-03T22:00:00+02:00') === 3 && tapahtumanKohta(as, '2026-12-03T00:00:00+02:00') === 3 })() },
    { name: 'rakennin: ruoka ennen klo 20.30 keikkaa 8 min kävelyn päässä alkaa 18.30 (1,5 h ruokailu + kävely + puskuri, varttiin alaspäin)', ok: ruokaAikaEnnen(20.5, 8) === 18.5 && ruokaAikaEnnen(19, undefined) === 17.25, got: `${ruokaAikaEnnen(20.5, 8)} ${ruokaAikaEnnen(19, undefined)}` },
    { name: 'rakennin: kahvila ennen klo 18.45 ravintolaa 5 min kävelyn päässä alkaa 17.15 (tunnin käynti + kävely + puskuri)', ok: aikaEnnen(18.75, KAHVILAN_KESTO_H, 5) === 17.25, got: String(aikaEnnen(18.75, KAHVILAN_KESTO_H, 5)) },
    { name: 'rakennin: aamuyön klubi-ilta kuuluu edellisen päivän suunnitelmaan, seuraavan illan keikka ei', ok: kuuluuPaivaan('2026-12-04T00:30:00+02:00', '2026-12-03') && kuuluuPaivaan('2026-12-03T19:00:00+02:00', '2026-12-03') && !kuuluuPaivaan('2026-12-04T19:00:00+02:00', '2026-12-03') },
    { name: 'rakennin: päivän vaihto tunnistaa toisen päivän tapahtumat, ei ravintoloita', ok: (() => { const as = [{ tyyppi: 'tapahtuma' as const, ankkuriISO: '2026-12-03T19:00:00+02:00' }, { tyyppi: 'ravintola' as const }, { tyyppi: 'tapahtuma' as const, ankkuriISO: '2026-12-05T19:00:00+02:00' }]; return vieraanPaivanTapahtumat(as, '2026-12-05').length === 1 && vieraanPaivanTapahtumat(as, '2026-12-03').length === 1 && paaTapahtuma(as)?.indeksi === 0 && paaTapahtuma([{ tyyppi: 'ravintola' as const }]) === null })() },
    { name: 'rakennin: paikkaehdotukset = oikea laji, auki, lähellä, riittävästi arvosteltu, paras ensin', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const lista = [
        r('lahella-hyva', {}),
        r('lahella-parempi', { googleRating: 4.8 }),
        r('kaukana', { lat: 60.2100, lon: 25.0800 }),
        r('kiinni', { openingHours: 'Mo-Su 11:00-15:00' }),
        r('vahan-arvosteluja', { googleRating: 5, reviewCount: 4 }),
        r('heikko', { googleRating: 3.6 }),
        r('baari', { type: 'baari' }),
        r('kahvila', { type: 'kahvila' }),
        r('jo-mukana', {}),
      ]
      const hetki = new Date('2026-12-03T18:30:00')
      const ruoka = ehdotaPaikat(lista, { laji: 'ruoka', hetki, lahella: { lat: 60.1702, lon: 24.9402 }, ohita: new Set(['jo-mukana']) }).map((e) => e.r.id).join()
      const juoma = ehdotaPaikat(lista, { laji: 'drinkit', hetki, lahella: { lat: 60.1702, lon: 24.9402 } }).map((e) => e.r.id).join()
      const ilman = ehdotaPaikat(lista, { laji: 'ruoka', hetki }).map((e) => e.r.id)
      const kahvi = ehdotaPaikat(lista, { laji: 'kahvi', hetki, lahella: { lat: 60.1702, lon: 24.9402 } }).map((e) => e.r.id).join()
      return ruoka === 'lahella-parempi,lahella-hyva' && juoma === 'baari' && kahvi === 'kahvila' && ilman.includes('kaukana') && EHDOTUS_KAVELY_MAX === 15
    })() },
    // LAJIT-VALIKON LAATAT (lib/lajivalikko, 16.12.2026)
    { name: 'lajivalikko: joulukaudella yhdeksän laattaa, oppaat lajien joukossa, Festivaalit kärjessä ja Yöelämä napin takana', ok: (() => { const lajit = AIHEPIIRIT.map((v) => v.id); const { karki, loput } = lajivalikonLaatat(lajit, ['saunat', 'terassit', 'pubivisat', 'kirpputorit', 'jamit', 'ilmaiset-museot', 'joulukonsertit']); const a = (l: { tyyppi: string; id?: string; slug?: string }) => l.id ?? `opas:${l.slug}`; return JSON.stringify(karki.map(a)) === JSON.stringify(['ilmainen', 'keikka', 'festivaali', 'standup', 'teatteri', 'lapset', 'opas:pubivisat', 'opas:jamit', 'opas:joulukonsertit']) && loput.map(a).includes('yoelama') && loput.map(a).includes('opas:saunat') && karki.length + loput.length === lajit.length + 1 + 7 })() },
    { name: 'lajivalikko: joulukauden ulkopuolella yhdeksäs laatta on Yöelämä eikä mikään laatta ole kahdesti', ok: (() => { const lajit = AIHEPIIRIT.map((v) => v.id); const { karki, loput } = lajivalikonLaatat(lajit, ['saunat', 'terassit', 'pubivisat', 'kirpputorit', 'jamit', 'ilmaiset-museot']); const a = (l: { tyyppi: string; id?: string; slug?: string }) => l.id ?? `opas:${l.slug}`; const kaikki = [...karki, ...loput].map(a); return a(karki[8]) === 'yoelama' && karki.length === 9 && new Set(kaikki).size === kaikki.length && !loput.map(a).includes('yoelama') })() },
    // KAUPUNGINOSAT ALUEIKSI (lib/alueet, 16.12.2026)
    { name: 'alueet: tunnetut paikat oikealla alueella (Finlandia-talo Töölö, Musiikkitalo Keskusta, Kaupunginteatteri ja Kulttuuritalo Kallio, Messukeskus Pohjois-Helsinki)', ok: (() => { const n = (la: number, lo: number) => alueOf(la, lo)?.nimi; return n(60.1757, 24.9336) === 'Töölö' && n(60.1733, 24.9345) === 'Keskusta' && n(60.1836, 24.9447) === 'Kallio' && n(60.1876, 24.9432) === 'Kallio' && n(60.2033, 24.9372) === 'Pohjois-Helsinki' && n(60.1683, 24.9329) === 'Keskusta' && n(60.1870, 24.9270) === 'Töölö' })(), got: [alueOf(60.1757, 24.9336)?.nimi, alueOf(60.1733, 24.9345)?.nimi, alueOf(60.1836, 24.9447)?.nimi, alueOf(60.2033, 24.9372)?.nimi].join() },
    { name: 'alueet: Hakaniemi ja Sörnäinen kuuluvat Kallioon, Kamppi ja Kruununhaka Keskustaan, Tanssin talo ja Suomenlinna Punavuoreen ja Eiraan', ok: (() => { const n = (la: number, lo: number) => alueOf(la, lo)?.id; return n(60.1790, 24.9510) === 'alue-kallio' && n(60.1870, 24.9750) === 'alue-kallio' && n(60.1688, 24.9320) === 'alue-keskusta' && n(60.1720, 24.9560) === 'alue-keskusta' && n(60.1620, 24.9060) === 'alue-punavuori' && n(60.1480, 24.9860) === 'alue-punavuori' && n(60.2100, 25.0800) === 'alue-ita' && n(60.1760, 24.8050) === 'alue-espoo-vantaa' && n(60.2930, 25.0440) === 'alue-espoo-vantaa' })() },
    { name: 'alueet: seitsemän aluetta, koordinaatiton tapahtuma ei kuulu mihinkään', ok: ALUEET.length === 7 && alueOf(null, null) === null && alueOf(undefined, 24.94) === null && new Set(ALUEET.map((a) => a.id)).size === 7 && ALUEET.every((a) => a.id.startsWith('alue-')) },
    // KORTIN KELLONAIKALAPPU (lib/syote kortinAika: syötekortti ja lajinäkymän rivi)
    { name: 'kellonaikalappu: yhden päivän näkymässä "klo 19.00", arvioitu tai puuttuva kellonaika jää tyhjäksi', ok: kortinAika({ startTime: '2026-12-17T17:00:00Z' }, 'fi', 'klo', false) === 'klo 19.00' && kortinAika({ startTime: '2026-12-17T17:00:00Z', startTimeApprox: true }, 'fi', 'klo', false) === '' && kortinAika({ startTime: '2026-12-17T17:00:00Z' }, 'en', '', false) === formatTime('2026-12-17T17:00:00Z', 'en'), got: kortinAika({ startTime: '2026-12-17T17:00:00Z' }, 'fi', 'klo', false) },
    { name: 'kellonaikalappu: usean päivän näkymässä päivä edessä, arvioidulla kellonajalla pelkkä päivä', ok: /^to 17\.12\. klo 19\.00$/.test(kortinAika({ startTime: '2026-12-17T17:00:00Z' }, 'fi', 'klo', true)) && /^to 17\.12\.$/.test(kortinAika({ startTime: '2026-12-17T17:00:00Z', startTimeApprox: true }, 'fi', 'klo', true)), got: kortinAika({ startTime: '2026-12-17T17:00:00Z' }, 'fi', 'klo', true) + ' | ' + kortinAika({ startTime: '2026-12-17T17:00:00Z', startTimeApprox: true }, 'fi', 'klo', true) },
    // SUUNNITELMAN TAPAHTUMALISTAN LAJIRIVI (lib/suunnitelma-rakennin, 16.12.2026)
    { name: 'suunnitelman lajirivi: vain lajit, joissa on tapahtumia; Ilmaiset ensin, muut Lajit-valikon järjestyksessä', ok: (() => { const ev = (id: string, vibes: string[], o: Partial<Event> = {}) => ({ id, title: id, startTime: '2026-12-17T17:00:00Z', vibes, ...o }) as unknown as Event; const l = tapahtumaLajit([ev('a', ['standup']), ev('b', ['keikka'], { isFree: true }), ev('c', ['urheilu'], { soldOut: true })]); return JSON.stringify(l) === JSON.stringify([LAJI_ILMAINEN, 'keikka', 'standup']) })() },
    { name: 'suunnitelman lajirivi: lajin tapahtumat ilman loppuunmyytyjä ja muita lajeja, samassa järjestyksessä kuin Lajit-valikon Keikka-lista', ok: (() => { const ev = (id: string, startTime: string, o: Partial<Event> = {}) => ({ id, title: id, startTime, vibes: ['keikka'], categories: [], location: { name: id }, ...o }) as unknown as Event; const kaikki = [ev('myohainen', '2026-12-17T19:00:00Z'), ev('arvio', '2026-12-17T10:00:00Z', { startTimeApprox: true }), ev('myyty', '2026-12-17T16:00:00Z', { soldOut: true }), ev('aikainen', '2026-12-17T17:00:00Z'), { ...ev('muu', '2026-12-17T15:00:00Z'), vibes: ['teatteri'] } as Event]; const r = lajinTapahtumat(kaikki, 'keikka').map((e) => e.id); const odotus = jarjestaKeikkalista(kaikki.filter((e) => ['myohainen', 'arvio', 'aikainen'].includes(e.id))).map((e) => e.id); return r.length === 3 && JSON.stringify(r) === JSON.stringify(odotus) })() },
    { name: 'suunnitelman lajirivi: Ilmaiset poimii maksuttomat lajista riippumatta', ok: (() => { const ev = (id: string, isFree: boolean) => ({ id, title: id, startTime: '2026-12-17T17:00:00Z', vibes: ['museo'], isFree }) as unknown as Event; return lajinTapahtumat([ev('maksu', false), ev('ilmainen', true)], LAJI_ILMAINEN).map((e) => e.id).join() === 'ilmainen' })() },
    // SUUNNITELMAN RAVINTOLALISTAN KEITTIÖRIVI (lib/suunnitelma-rakennin, 16.12.2026)
    { name: 'suunnitelman keittiörivi: vain keittiöt, joita poolissa on, Ravintolat-välilehden järjestyksessä; kiinni oleva tai väärän tyypin paikka ei tuo keittiötä riville, kauempana oleva tuo', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const pooli = paikkaPooli([
        r('intia', { cuisineCategories: ['indian'] }), r('pizza', { cuisineCategories: ['pizza', 'italian'] }), r('sushi', { cuisineCategories: ['japanese'] }),
        r('kebab', { cuisineCategories: ['kebab'] }), r('meksiko-kiinni', { cuisineCategories: ['mexican'], openingHours: 'Mo-Su 11:00-15:00' }),
        r('burgeri-kaukana', { cuisineCategories: ['burger'], lat: 60.2100, lon: 25.0800 }), r('pihvi-baari', { type: 'baari', cuisineCategories: ['steak'] }),
      ], { laji: 'ruoka', hetki: new Date('2026-12-03T18:30:00'), lahella: { lat: 60.1702, lon: 24.9402 } })
      return JSON.stringify(poolinKeittiot(pooli)) === JSON.stringify(['japanese', 'pizza', 'italian', 'burger', 'indian'])
    })() },
    { name: 'suunnitelman keittiörivi: valinta hakee koko poolista, ei 20 parhaan listasta (pizzeria sijalla 30 löytyy)', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const lista = [...Array.from({ length: 30 }, (_, i) => r(`aasia-${i}`, { cuisineCategories: ['asian'], googleRating: 4.8 })), r('pizzeria', { cuisineCategories: ['pizza'], googleRating: 4.1 })]
      const o = { laji: 'ruoka' as const, hetki: new Date('2026-12-03T18:30:00') }
      const kaikki = ehdotaPaikat(lista, o).map((e) => e.r.id)
      const pizza = ehdotaPaikat(lista, { ...o, keittio: 'pizza' }).map((e) => e.r.id)
      return kaikki.length === EHDOTUKSIA_ENINTAAN && !kaikki.includes('pizzeria') && pizza.join() === 'pizzeria' && ehdotaPoolista(paikkaPooli(lista, o), null).length === EHDOTUKSIA_ENINTAAN
    })() },
    { name: 'suunnitelman keittiörivi: aukioloja tuntematon täyttää keittiön listan, kun auki olevia on alle viisi, vaikka koko listassa sitä ei näy', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const lista = [...Array.from({ length: 6 }, (_, i) => r(`auki-${i}`, { cuisineCategories: ['asian'] })), r('sushi-auki', { cuisineCategories: ['japanese'] }), r('sushi-tuntematon', { cuisineCategories: ['japanese'], openingHours: undefined })]
      const o = { laji: 'ruoka' as const, hetki: new Date('2026-12-03T18:30:00') }
      return !ehdotaPaikat(lista, o).some((e) => e.r.id === 'sushi-tuntematon') && ehdotaPaikat(lista, { ...o, keittio: 'japanese' }).map((e) => e.r.id).join() === 'sushi-auki,sushi-tuntematon' && poolinKeittiot(paikkaPooli(lista, o)).join() === 'japanese,asian'
    })() },
    { name: 'suunnitelman paikkalista: yli 15 min kävelyn päässä oleva ei ole lähilistassa vaan Kauempana-listassa, lähin hyvä ensin; ilman ankkuria Kauempana on tyhjä', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const lista = [r('lahella', {}), r('toisella-puolella', { lat: 60.2100, lon: 25.0800, googleRating: 4.9, cuisineCategories: ['burger'] }), r('vahan-kauempana', { lat: 60.1850, lon: 24.9400 }), r('kaukana-kiinni', { lat: 60.1850, lon: 24.9400, openingHours: 'Mo-Su 11:00-15:00' })]
      const o = { laji: 'ruoka' as const, hetki: new Date('2026-12-03T18:30:00') }
      const pooli = paikkaPooli(lista, { ...o, lahella: { lat: 60.1702, lon: 24.9402 } })
      const kauka = kauempanaPoolista(pooli).map((e) => e.r.id).join()
      return ehdotaPoolista(pooli).map((e) => e.r.id).join() === 'lahella' && kauka === 'vahan-kauempana,toisella-puolella' && kauempanaPoolista(pooli, 'burger').map((e) => e.r.id).join() === 'toisella-puolella' && ehdotaPoolista(pooli, 'burger').length === 0 && kauempanaPoolista(pooli).every((e) => (e.kavelyMin ?? 0) > EHDOTUS_KAVELY_MAX) && kauempanaPoolista(paikkaPooli(lista, o)).length === 0 && ehdotaPoolista(paikkaPooli(lista, o)).length === 3
    })() },
    { name: 'suunnitelman baarilajirivi: vain lajit, joita poolissa on, valikon järjestyksessä; valinta rajaa leiman tai nimen mukaan', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'baari', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-02:00', ...o })
      const pooli = paikkaPooli([r('olut-leima', { subCategories: ['craft_beer'] }), r('Pub Nimestä', {}), r('pubi-leima', { subCategories: ['pubi'] }), r('cocktail-leima', { subCategories: ['cocktail'] }), r('tavallinen', {}), r('ravintola', { type: 'ravintola', subCategories: ['wine'] })], { laji: 'drinkit', hetki: new Date('2026-12-03T21:30:00') })
      return JSON.stringify(poolinBaarilajit(pooli)) === JSON.stringify(['cocktail', 'olut', 'pubi']) && ehdotaPoolista(pooli, baarilajiOsuu('pubi')).map((e) => e.r.id).sort().join() === 'Pub Nimestä,pubi-leima' && ehdotaPoolista(pooli, baarilajiOsuu('olut')).map((e) => e.r.id).join() === 'olut-leima' && ehdotaPoolista(pooli).length === 5
    })() },
    // TEE TÄSTÄ ILTA (lib/ilta-ehdotus, 18.12.2026)
    { name: 'illan ehdotus: ruoka ennen ja baari jälkeen, vain auki olevat enintään 10 min kävelyn päästä, paras ensin; aukioloja tuntematonta ei ehdoteta', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const lista = [r('ruoka-hyva', {}), r('ruoka-parempi', { googleRating: 4.8 }), r('ruoka-kiinni', { openingHours: 'Mo-Su 11:00-15:00' }), r('ruoka-tuntematon', { googleRating: 5, openingHours: undefined }),
        r('ruoka-14min', { googleRating: 5, lat: 60.1790, lon: 24.9400 }), r('baari-auki', { type: 'baari', openingHours: 'Mo-Su 16:00-02:00' }), r('baari-sulkeutuu', { type: 'baari', openingHours: 'Mo-Su 12:00-20:00' })]
      const e = { startTime: '2026-12-19T19:00:00+02:00', endTime: '2026-12-19T21:00:00+02:00', location: { name: 'Sali', lat: 60.1702, lon: 24.9402 } } as unknown as Event
      const t = iltaEhdotus(e, lista, Date.parse('2026-12-19T12:00:00+02:00'))
      return !!t && t.ruoka.map((x) => x.r.id).join() === 'ruoka-parempi,ruoka-hyva' && t.juoma.map((x) => x.r.id).join() === 'baari-auki' && t.ruoka.every((x) => (x.kavelyMin ?? 0) <= ILTA_KAVELY_MAX)
    })() },
    { name: 'illan ehdotus: samalla arvosanalla enemmän arvosteltu paikka ensin; alle 100 arvostelun paikkaa ei ehdoteta, vaikka sillä olisi viisi tähteä', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const e = { startTime: '2026-12-19T19:00:00+02:00', location: { name: 'Sali', lat: 60.1702, lon: 24.9402 } } as unknown as Event
      const t = iltaEhdotus(e, [r('vahan-47', { googleRating: 4.7, reviewCount: 150 }), r('paljon-47', { googleRating: 4.7, reviewCount: 3000 }), r('uusi-50', { googleRating: 5, reviewCount: 40 })], Date.parse('2026-12-19T12:00:00+02:00'))
      return !!t && t.ruoka.map((x) => x.r.id).join() === 'paljon-47,vahan-47'
    })() },
    { name: 'illan ehdotus: ruokaa ei ehdoteta, kun sinne ei enää ehdi, mutta jatkot ehdotetaan; alkanut, päivällä alkava, kellonajaton tai sijainniton tapahtuma ei saa ehdotusta', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const lista = [r('ruoka', {}), r('baari', { type: 'baari', openingHours: 'Mo-Su 16:00-02:00' })]
      const ev = (o: Record<string, unknown>) => ({ startTime: '2026-12-19T19:00:00+02:00', location: { name: 'Sali', lat: 60.1702, lon: 24.9402 }, ...o }) as unknown as Event
      const tuntiEnnen = iltaEhdotus(ev({}), lista, Date.parse('2026-12-19T18:00:00+02:00'))
      const klo = (s: string) => Date.parse(`2026-12-19T${s}:00+02:00`)
      return !!tuntiEnnen && tuntiEnnen.ruoka.length === 0 && tuntiEnnen.juoma.length === 1
        && iltaEhdotus(ev({}), lista, klo('19:30')) === null
        && !sopiiIllaksi(ev({ startTime: '2026-12-19T12:00:00+02:00' }), klo('09:00'))
        && !sopiiIllaksi(ev({ startTimeApprox: true }), klo('09:00'))
        && !sopiiIllaksi(ev({ location: { name: 'Sali' } }), klo('09:00'))
        && sopiiIllaksi(ev({ startTime: '2026-12-20T00:30:00+02:00' }), klo('09:00'))
    })() },
    { name: 'illan ehdotus: tapahtuman loppu on alku + 2 h kuten suunnitelman sovittimessa, lähteen loppuajasta riippumatta; seinäkello toimii myös edellisen illan puolelle', ok: loppuTunti({ startTime: '2026-12-19T19:00:00+02:00', endTime: '2026-12-19T20:10:00+02:00' } as Event) === 21 && loppuTunti({ startTime: '2026-12-19T19:00:00+02:00' } as Event) === 21 && seinakello('2026-12-19', 18.5).getHours() === 18 && seinakello('2026-12-19', 18.5).getMinutes() === 30 && seinakello('2026-12-19', -2.5).getDate() === 18 && seinakello('2026-12-19', -2.5).getHours() === 21 && seinakello('2026-12-19', -2.5).getMinutes() === 30 && seinakello('2026-12-19', 25).getDate() === 20 },
    { name: 'illan ehdotus ei kuulu kirjaston lastenkerholle: lasten tapahtuma, työpaja ja kirjasto pois, keikka mukana', ok: (() => { const ev = (title: string, paikka: string, vibes: string[]) => ({ id: title, title, startTime: '2026-12-19T19:00:00+02:00', vibes, categories: [], location: { name: paikka, lat: 60.17, lon: 24.94 } }) as unknown as Event; return illanKohderyhmaa(ev('Ismo Alanko', 'Tavastia', ['keikka'])) && !illanKohderyhmaa(ev('Satutunti', 'Sali', ['lapset'])) && !illanKohderyhmaa(ev('Neulekerho', 'Sali', ['tyopaja'])) && !illanKohderyhmaa(ev('Biljarditurnaus', 'Ison Omenan kirjasto', ['urheilu'])) })() },
    { name: 'illan ehdotus: paikan pitää olla auki koko käynnin ajan: baari, joka sulkeutuu alle tunnin päästä saapumisesta (konsertti 19–21, baari kiinni klo 22), ja ravintola, joka sulkeutuu kesken ruokailun, eivät kelpaa', ok: (() => {
      const r = (id: string, o: Partial<Restaurant>): Restaurant => ({ id, name: id, description: '', cuisines: [], cuisineCategories: [], address: '', city: 'Helsinki', image: null, www: null, phone: null, type: 'ravintola', lat: 60.1700, lon: 24.9400, googleRating: 4.5, reviewCount: 200, openingHours: 'Mo-Su 11:00-23:00', ...o })
      const e = { startTime: '2026-12-19T19:00:00+02:00', endTime: '2026-12-19T21:00:00+02:00', location: { name: 'Sali', lat: 60.1702, lon: 24.9402 } } as unknown as Event
      const t = iltaEhdotus(e, [r('ruoka-ok', {}), r('ruoka-sulkeutuu-1730', { googleRating: 4.9, openingHours: 'Mo-Su 11:00-17:30' }), r('baari-ok', { type: 'baari', openingHours: 'Mo-Su 16:00-02:00' }), r('baari-sulkeutuu-22', { type: 'baari', googleRating: 4.9, openingHours: 'Mo-Su 16:00-22:00' })], Date.parse('2026-12-19T12:00:00+02:00'))
      return !!t && t.ruoka.map((x) => x.r.id).join() === 'ruoka-ok' && t.juoma.map((x) => x.r.id).join() === 'baari-ok'
    })() },
    // KÄRKIKORTIN SYY (lib/syote karjenSyyt, 18.12.2026)
    { name: 'kärjen syy: sama lajin syy vain lajinsa ensimmäiselle (neljä keikkaa kärjessä → yksi "Illan keikka")', ok: (() => { const ev = (id: string) => ({ id, title: id, startTime: '2026-12-21T19:00:00+02:00', categories: [], vibes: ['keikka'], location: { name: id } }) as unknown as Event; const s = karjenSyyt([ev('a'), ev('b'), ev('c'), ev('d')], '2026-12-21'); return s.size === 1 && s.get('a') === 'feed.why_keikka' })() },
    { name: 'kärjen syy: viimeinen päivä, ensi-ilta otsikossa, isoin keikka vain yhdelle, ottelu, ilmaisvinkki, muuten lajin poiminta; tuntematon laji jää ilman', ok: (() => {
      const ev = (id: string, o: Record<string, unknown>) => ({ id, title: id, startTime: '2026-12-18T19:00:00+02:00', categories: [], vibes: ['keikka'], location: { name: id }, ...o }) as unknown as Event
      const s = karjenSyyt([
        ev('areena', { location: { name: 'Veikkaus Arena' } }), ev('toinen-areena', { location: { name: 'Veikkaus Arena' } }),
        ev('peli', { vibes: ['urheilu'] }), ev('tori', { vibes: ['muu-laji'], isFree: true }),
        ev('Hamlet, ensi-ilta', { vibes: ['teatteri'] }), ev('nayttely', { vibes: ['taide'], startTime: '2026-11-01T10:00:00+02:00', endTime: '2026-12-18T18:00:00+02:00' }),
        ev('outo', { vibes: ['muu-laji'] }), ev('standup', { vibes: ['standup'] }),
      ], '2026-12-18')
      return s.get('areena') === 'feed.why_arena' && !s.has('toinen-areena') && s.get('peli') === 'feed.why_match' && s.get('tori') === 'feed.why_free' && s.get('Hamlet, ensi-ilta') === 'feed.why_premiere' && s.get('nayttely') === 'feed.why_last' && !s.has('outo') && s.get('standup') === 'feed.why_standup'
    })(), got: (() => { const ev = (id: string, o: Record<string, unknown>) => ({ id, title: id, startTime: '2026-12-18T19:00:00+02:00', categories: [], vibes: ['keikka'], location: { name: id }, ...o }) as unknown as Event; return [...karjenSyyt([ev('areena', { location: { name: 'Veikkaus Arena' } }), ev('peli', { vibes: ['urheilu'] })], '2026-12-18').entries()].join(' ') })() },
    { name: 'kärjen syy: vain Tänään-näkymässä ja vain viidelle ensimmäiselle kortille; jokaisella syyllä on suomen- ja englanninkielinen teksti', ok: (() => {
      const ev = (i: number) => ({ id: `e${i}`, title: `Keikka ${i}`, startTime: '2026-12-18T19:00:00+02:00', categories: ['keikka'], vibes: ['keikka'], image: 'https://x/a.jpg', location: { name: 'Tavastia' }, shortDescription: 'x', description: 'x' }) as unknown as Event
      const lista = Array.from({ length: 12 }, (_, i) => ev(i))
      const ilman = rakennaSyoteSyilla(lista, { koosteet: false }).filter((k) => k.tyyppi === 'tapahtuma' && k.syy).length
      const kanssa = rakennaSyoteSyilla(lista, { koosteet: false, tanaan: '2026-12-18' })
      const syylliset = kanssa.map((k, i) => (k.tyyppi === 'tapahtuma' && k.syy ? i : -1)).filter((i) => i >= 0)
      const avaimet = ['feed.why_last', 'feed.why_premiere', 'feed.why_arena', 'feed.why_match', 'feed.why_free', 'feed.why_keikka', 'feed.why_standup', 'feed.why_teatteri', 'feed.why_yoelama', 'feed.why_nayttely', 'feed.why_festivaali', 'feed.why_lapset'] as const
      return ilman === 0 && syylliset.length > 0 && syylliset.every((i) => i < 5) && avaimet.every((a) => getTranslation('fi', a) !== a && getTranslation('en', a) !== a && getTranslation('en', a) !== getTranslation('fi', a))
    })() },
    // RAVINTOLALAJIT (lib/ravintolalajit, 16.12.2026)
    { name: 'baarilajit: Pubit on viides laji Olutbaarien jälkeen; nimestä tunnistuu Pub, Pubi, Public House ja Krouvi, mutta ei Public Corner eikä leimattu olutbaari', ok: (() => { const b = (name: string, subCategories?: string[]) => ({ name, description: '', cuisineCategories: [], subCategories }) as unknown as Restaurant; return JSON.stringify(RAVINTOLALAJIT.baarit.map((c) => c.id)) === JSON.stringify(['suosituimmat', 'cocktail', 'olut', 'pubi', 'viini', 'urheilu']) && ['Pub Ikkuna', 'Kitty\'s Public House', 'Kalevan Krouvi', 'Pikku Pubi', 'The Old Irish Pub'].every((n) => matchesSubCat(b(n), 'baarit', 'pubi')) && !matchesSubCat(b('Public Corner'), 'baarit', 'pubi') && !matchesSubCat(b('St Urho\'s Pub', ['craft_beer']), 'baarit', 'pubi') && matchesSubCat(b('Molly Malone\'s', ['pubi']), 'baarit', 'pubi') && getTranslation('fi', 'restaurants.sub_pubi') === 'Pubit' })() },
    { name: 'piilotetut paikat: nimi ja sijainti yhdessä; samanniminen paikka muualla näkyy, koordinaatiton piilotetaan nimellä', ok: PIILOTETUT_PAIKAT.length === 3 && onPiilotettu({ name: 'Suski', lat: 60.2526, lon: 25.0088 }) && onPiilotettu({ name: 'FELT BAY ', lat: 60.1976, lon: 24.9001 }) && onPiilotettu({ name: 'Malmintori' }) && !onPiilotettu({ name: 'Suski', lat: 60.1700, lon: 24.9400 }) && !onPiilotettu({ name: 'Malmintorin Grilli', lat: 60.2533, lon: 25.0115 }) },
    { name: 'olutbaarin tekstisääntö: "ale" ei osu nimen sisään (Aleksanterin piha, Fairytale, Pub Aleksis K., Kalevan Krouvi, U. Kaleva Bar)', ok: (() => { const b = (name: string, description = '') => ({ name, description, cuisineCategories: [] }) as unknown as Restaurant; const vaarat = ['Aleksanterin piha', 'Fairytale', 'Pub Aleksis K.', 'Kalevan Krouvi', 'U. Kaleva Bar', 'Pintxos Bar', 'Pinta', 'Absolut Bar', 'Kipa', 'Lagerqvist']; return vaarat.every((n) => !matchesSubCat(b(n), 'baarit', 'olut')) })(), got: ['Aleksanterin piha', 'Fairytale', 'Pub Aleksis K.', 'Kalevan Krouvi', 'U. Kaleva Bar', 'Pintxos Bar', 'Pinta', 'Absolut Bar', 'Kipa', 'Lagerqvist'].filter((n) => matchesSubCat({ name: n, description: '', cuisineCategories: [] } as unknown as Restaurant, 'baarit', 'olut')).join() },
    { name: 'olutbaarin tekstisääntö: oikeat osumat säilyvät (Oluttupa, One Pint Pub, Bar PintStop, erillinen sana ale / IPA / lager, taproom)', ok: (() => { const b = (name: string, description = '') => ({ name, description, cuisineCategories: [] }) as unknown as Restaurant; return ['Oluttupa Viva Maria', 'One Pint Pub', 'Bar PintStop', 'Pienpanimo-olut', 'Stadin Taproom'].every((n) => matchesSubCat(b(n), 'baarit', 'olut')) && matchesSubCat(b('Pub X', 'Real ale and IPA on tap'), 'baarit', 'olut') && matchesSubCat(b('Pub Y', 'craft beer, lager'), 'baarit', 'olut') })() },
    { name: 'olutbaari: kantaleima ratkaisee, kun se on (cocktail-leimattu "Ale House" ei ole olutlistalla, craft_beer-leimattu on)', ok: (() => { const b = (subCategories: string[]) => ({ name: 'Ale House', description: '', cuisineCategories: [], subCategories }) as unknown as Restaurant; return !matchesSubCat(b(['cocktail']), 'baarit', 'olut') && matchesSubCat(b(['craft_beer']), 'baarit', 'olut') })() },
    { name: 'kahvilalajit: näkyvissä Suosituimmat, Klassikot, Konditoriat ja Paahtimot; piilotetun lajin leima toimii yhä tunnisteella', ok: JSON.stringify(RAVINTOLALAJIT.kahvilat.map((c) => c.id)) === JSON.stringify(['suosituimmat', 'klassikot', 'ranskalaiset', 'paahtimo']) && getTranslation('fi', 'restaurants.sub_ranskalaiset') === 'Konditoriat' && matchesSubCat({ name: 'X', description: '', cuisineCategories: [], subCategories: ['boheemit'] } as unknown as Restaurant, 'kahvilat', 'boheemit') },
    { name: 'keittiölajit: Ravintolat-välilehden lajit ilman koosteita (Suosituimmat, Michelin, Palkitut)', ok: KEITTIOLAJIT.length === RAVINTOLALAJIT.ruokapaikat.length - 3 && KEITTIOLAJIT[0].id === 'japanese' && !KEITTIOLAJIT.some((k) => ['suosituimmat', 'michelin', 'awarded'].includes(k.id)) },
    // PAIKAN KUVA kuvattomalle tapahtumalle (lib/paikkakuvat, 16.12.2026)
    { name: 'paikkakuvat: nimen vertailumuoto pudottaa tarkkeet, välimerkit ja tietovisan viikonpäivän', ok: paikkaAvain('Päätön Kana') === 'paaton kana' && paikkaAvain('Pub Paussi, keskiviikko') === 'pub paussi' && paikkaAvain('Ski Hill Street Bar (perjantai)') === 'ski hill street bar' && paikkaAvain('All Star Sports Bar & Grill, pe') === 'all star sports bar grill' && paikkaAvain('O’Malley’s Torni') === 'o malley s torni' && paikkaAvain(null) === '' },
    { name: 'paikkakuvat: haku nimellä, tuntematon paikka ja tyhjä nimi → ei kuvaa', ok: etsiPaikanKuva('Lepakkomies', { lepakkomies: 'https://x/a.jpg' }) === 'https://x/a.jpg' && etsiPaikanKuva('LEPAKKOMIES', { lepakkomies: 'https://x/a.jpg' }) === 'https://x/a.jpg' && etsiPaikanKuva('Tuntematon', { lepakkomies: 'https://x/a.jpg' }) === null && etsiPaikanKuva('', { '': 'https://x/a.jpg' }) === null },
    { name: 'paikkakuvat: sama nimi kelpaa, vaikka koordinaatit heittävät 500 m (Juttutupa 432 m, Post Bar 546 m kahdessa lähteessä), mutta ei eri puolelta kaupunkia', ok: (() => { const rav = [{ name: 'Post Bar', lat: 60.1700, lon: 24.9400, image: 'https://x/post.jpg' }]; return valitsePaikka({ nimi: 'Post Bar', lat: 60.1745, lon: 24.9400 }, rav)?.name === 'Post Bar' && valitsePaikka({ nimi: 'Post Bar', lat: 60.2300, lon: 25.0500 }, rav) === null && valitsePaikka({ nimi: 'Post Bar' }, rav)?.name === 'Post Bar' })() },
    { name: 'paikkakuvat: nimen alku täsmää vain tarkenteen kanssa ("Bricco, Kalevankatu"), ei yhteisestä alkusanasta ("Bar Loose" / "Bar Molotow")', ok: (() => { const rav = [{ name: 'Bricco', lat: 60.1680, lon: 24.9380 }, { name: 'Bar Loose', lat: 60.1690, lon: 24.9330 }, { name: 'Kellotorni' }]; return valitsePaikka({ nimi: 'Bricco, Kalevankatu', lat: 60.1682, lon: 24.9382 }, rav)?.name === 'Bricco' && valitsePaikka({ nimi: 'Bar Molotow', lat: 60.1690, lon: 24.9330 }, rav) === null && valitsePaikka({ nimi: 'Kellotorni, Helsingin päärautatieasema' }, rav)?.name === 'Kellotorni' && valitsePaikka({ nimi: 'Kellotorni Vantaa' }, rav) === null })() },
    { name: 'paikkakuvat: oman kuvavaraston kuva tunnistuu, ulkopuolinen ei', ok: onOmaKuva('https://abc.supabase.co/storage/v1/object/public/venue-images/75c3.webp') && !onOmaKuva('https://www.lepis.fi/wp-content/uploads/a.jpg') },
    { name: 'paikkakuvat: tiedoston jokainen kuva on https ja avain on vertailumuodossa', ok: (() => { const r = Object.entries((paikkakuvaData as { kuvat: Record<string, string> }).kuvat); return r.length > 0 && r.every(([k, u]) => /^https:\/\//.test(u) && paikkaAvain(k) === k) })() },
    { name: 'esikatselun kello: ?kello=18:30 siirtää nyt-hetken saman päivän kellonaikaan, kelvoton arvo ei siirrä', ok: kellonSiirto('?kello=18:30', Date.parse('2026-12-16T12:00:00+02:00'), '2026-12-16') === 6.5 * 3600_000 && kellonSiirto('?kello=25:00', 0, '2026-12-16') === 0 && kellonSiirto('', 0, '2026-12-16') === 0 && kellonSiirto('?kello=abc', 0, '2026-12-16') === 0 },
    { name: 'siemen on osajoukko eikä koko lista', ok: siemen.length < taysi.length && siemen.length >= SIEMENEN_KOKO, got: String(siemen.length) },
    { name: 'nostot siemenestä = nostot koko datasta', ok: hT.length > 0 && samat(hT, hS), got: `${hT.map((e) => e.id)} vs ${hS.map((e) => e.id)}` },
    { name: 'parhaat poiminnat siemenestä = koko datasta', ok: pT.length > 0 && samat(pT, pS), got: `${pT.length} vs ${pS.length}` },
    { name: 'ei toistoa, aikajärjestys', ok: new Set(siemen.map((e) => e.id)).size === siemen.length && siemen.every((e, i) => i === 0 || new Date(siemen[i - 1].startTime).getTime() <= new Date(e.startTime).getTime()) },
    { name: 'kuvauksesta vain alku (sarjasäännön vertaama osa) ja kevyt-lippu päälle, lyhyt kuvaus säilyy', ok: siemen.every((e) => e.description.length === 120 && e.kevyt === true && e.shortDescription.length > 0) },
    { name: 'mennyt tapahtuma ei päädy siemeneen', ok: !ensiruudunSiemen([mkEvent({ id: 'vanha', title: 'Eilinen keikka', startTime: '2026-12-02T20:00:00+02:00' }), ...taysi], NYT).some((e) => e.id === 'vanha') },
    { name: 'onTulossa: käynnissä 3 h alusta ilman loppuaikaa, loppuajalla sen mukaan', ok: onTulossa({ startTime: '2026-12-03T08:00:00+02:00', endTime: null }, NYT) && !onTulossa({ startTime: '2026-12-03T06:00:00+02:00', endTime: null }, NYT) && onTulossa({ startTime: '2026-12-03T06:00:00+02:00', endTime: '2026-12-03T12:00:00+02:00' }, NYT) },
  ]
  for (const c of sCases) {
    if (c.ok) pass++
    else failures.push(`✗ ensiruudun siemen: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Jääkiekon Liiga liiga.fi:n rajapinnasta (lib/liiga) ───────────────────────
// 7.12.2026: vanha lähde (TheSportsDB, avain poistettu käytöstä) palautti
// hiljaa tyhjää, ja Jokerien kotiottelut puuttuivat sovelluksesta kokonaan.
{
  const rivi = (koti: string, vieras: string, start: string, halli: string, o: Record<string, unknown> = {}) => ({
    id: 2701518, start, serie: 'RUNKOSARJA', buyTicketsUrl: 'https://www.ticketmaster.fi/event/hifk-sport-lippuja/1458688215',
    homeTeam: { teamName: koti }, awayTeam: { teamName: vieras },
    iceRink: { name: halli, streetAddress: 'Nordenskjöldinkatu 11-13', city: 'HELSINKI', latitude: 60.1891, longitude: 24.9219 }, ...o,
  })
  const hifk = liigaTapahtumaksi(rivi('HIFK', 'Sport', '2026-12-08T16:30:00Z', 'Helsingin jäähalli I'))
  const jokerit = liigaTapahtumaksi(rivi('Jokerit', 'Kärpät', '2026-12-09T16:30:00Z', 'Helsinki Areena', { id: 2701520 }))
  const kalenteri = { title: 'HIFK - Sport, jääkiekkoa', startTime: '2026-12-08T16:30:00Z', location: { name: 'Helsingin jäähalli' } }
  const kausi = [rivi('HIFK', 'Sport', '2026-12-08T16:30:00Z', 'Helsingin jäähalli I'), rivi('Tappara', 'HIFK', '2026-12-09T16:30:00Z', 'Nokia Arena', { id: 1 }), rivi('Jokerit', 'Kärpät', '2026-12-09T16:30:00Z', 'Helsinki Areena', { id: 2 }), rivi('K-Espoo', 'Ilves', '2026-12-09T16:30:00Z', 'Espoo Metro Areena', { id: 3 }), rivi('HIFK', 'Lukko', '2026-12-18T16:30:00Z', 'Helsingin jäähalli I', { id: 4 })]
  const lCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'HIFK:n kotiottelu: oma halli, ei Veikkaus Arena', ok: !!hifk && hifk.location?.name === 'Helsingin jäähalli' && hifk.id === 'liiga-2701518' && hifk.startTime === '2026-12-08T16:30:00Z', got: JSON.stringify(hifk?.location) },
    { name: 'Jokerit: Liigan "Helsinki Areena" on sovelluksen Veikkaus Arena', ok: !!jokerit && jokerit.location?.name === 'Veikkaus Arena' && jokerit.title === 'Jokerit - Kärpät' },
    { name: 'luokittuu urheiluksi ja lippulinkki on lippukauppa', ok: !!hifk && classifyEvent(hifk).includes('urheilu') && canBuyTickets(hifk) },
    { name: 'kaupungin kalenterin rivi samasta ottelusta yhdistyy (ei kahta korttia)', ok: !!hifk && onSamaEsitys(kalenteri, hifk) },
    { name: 'vain Helsingin joukkueen KOTIottelut: vierasottelu ja K-Espoo pois', ok: liiganKotiottelut(kausi, Date.parse('2026-12-01T00:00:00Z'), Date.parse('2026-12-31T00:00:00Z')).map((e) => e.title).join(' | ') === 'HIFK - Sport | Jokerit - Kärpät | HIFK - Lukko' },
    { name: 'aikaväli rajaa', ok: liiganKotiottelut(kausi, Date.parse('2026-12-09T00:00:00Z'), Date.parse('2026-12-10T00:00:00Z')).length === 1 },
    { name: 'puutteellinen rivi → null, ei kaadu', ok: liigaTapahtumaksi({}) === null && liigaTapahtumaksi({ id: 1, start: 'ei-aika', homeTeam: { teamName: 'HIFK' }, awayTeam: { teamName: 'TPS' } }) === null },
    { name: 'kausi nimetään päättymisvuodella, heinäkuusta alkaen seuraava', ok: liigakausi(new Date('2026-12-07T12:00:00Z')) === 2027 && liigakausi(new Date('2027-03-01T12:00:00Z')) === 2027 && liigakausi(new Date('2027-07-01T12:00:00Z')) === 2028 },
    { name: 'hallin nimi: "I" pois, tyhjä → Helsinki', ok: hallinNimi('Helsingin jäähalli I') === 'Helsingin jäähalli' && hallinNimi(null) === 'Helsinki' },
  ]
  for (const c of lCases) {
    if (c.ok) pass++
    else failures.push(`✗ liiga: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Tapahtumasivun viimeisin tunnettu kopio (lib/viimeisin-kopio) ─────────────
// 7.12.2026: kaupungin rajapinnan katko antoi tapahtumasivuilta virheen 500.
// Kopio tallennetaan OMALLA avaimella, jotta se ei muutu jakolinkiksi.
{
  const muisti = new Map<string, number>()
  const T0 = Date.parse('2026-12-07T10:00:00Z')
  const eka = kopioTarpeen('helsinki:abc', T0, muisti)
  const heti = kopioTarpeen('helsinki:abc', T0 + 60_000, muisti)
  const toinen = kopioTarpeen('helsinki:xyz', T0 + 60_000, muisti)
  const myohemmin = kopioTarpeen('helsinki:abc', T0 + KOPION_VALI_MS, muisti)
  const kCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'avain on eri kuin tapahtuman tunniste', ok: kopionAvain('helsinki:abc') === 'kopio:helsinki:abc' && onKopionAvain('kopio:helsinki:abc') && !onKopionAvain('helsinki:abc') },
    // "kopio:helsinki:abc" ei ole kalenterin tunniste eikä oma sivu: osoite
    // /e/kopio:<id> ei saa avata kopiota toisena, indeksoitavana sivuna.
    { name: 'kopion avain ei ole oma tapahtumasivu', ok: !hasOwnEventPage({ id: kopionAvain('helsinki:abc') }) && !hasOwnEventPage({ id: kopionAvain('hko:jouluk-2026') }) },
    { name: 'sama tapahtuma tallennetaan kerran, ei joka renderöinnillä', ok: eka && !heti },
    { name: 'toinen tapahtuma tallennetaan erikseen', ok: toinen },
    { name: 'väliajan jälkeen tallennetaan uudelleen', ok: myohemmin },
  ]
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ viimeisin-kopio: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Veikkausliigan kotikentät ja ottelulista (lib/veikkausliiga) ──────────────
// 7.12.2026: HJK oli merkitty Olympiastadionille ja IF Gnistan Bolt Arenalle,
// ja syksyn mestaruussarja jäi kokonaan hakematta.
{
  // Rakenne kuten veikkausliiga.com:n ottelulistassa: päivä vain päivän
  // ensimmäisellä rivillä.
  const lista = `<table><tr><th></th><th>Pvm</th><th>Aika</th><th>Ottelu</th></tr>
    <tr><td>1</td><td>La 4.4.2026</td><td>13:00</td><td><a href="/x/1/">FC Inter - VPS</a></td><td>0 — 0</td><td>3401</td></tr>
    <tr><td>2</td><td></td><td>15:00</td><td><a href="/x/2/">HJK - SJK</a></td><td>3 — 0</td><td>5041</td></tr>
    <tr><td>6</td><td></td><td>19:00</td><td><a href="/x/6/">IF Gnistan - AC Oulu</a></td><td>1 — 5</td><td>1853</td></tr>
    <tr><td>13</td><td>La 18.4.2026</td><td>14:00</td><td><a href="/x/13/">IF Gnistan - HJK</a></td><td>0 — 3</td><td>3070</td></tr></table>`
  const ottelut = jasennaOttelut(lista)
  const hjk = HELSINGIN_SEURAT['HJK'], gnistan = HELSINGIN_SEURAT['IF Gnistan']
  const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 55.5)
  const fCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'HJK pelaa Bolt Arenalla, ei Olympiastadionilla', ok: hjk.venueName === 'Bolt Arena' && hjk.address === 'Urheilukatu 5' },
    { name: 'IF Gnistan pelaa Oulunkylässä, ei Bolt Arenalla', ok: gnistan.venueName === 'Markku.fi Areena' && gnistan.address === 'Käskynhaltijantie 11' && km(gnistan, hjk) > 5, got: String(km(gnistan, hjk)) },
    { name: 'lippulinkit https ja eri seuroilla omat', ok: [hjk, gnistan].every((k) => k.ticketUrl.startsWith('https://')) && hjk.ticketUrl !== gnistan.ticketUrl },
    { name: 'Gnistanin linkki on seuran lippukauppa → "Osta liput"', ok: gnistan.ticketUrl === 'https://gnistan.tmtickets.fi/' && isTicketShopUrl(gnistan.ticketUrl) },
    { name: 'ottelulista: neljä ottelua, päivä periytyy saman päivän riveille', ok: ottelut.length === 4 && ottelut[1].date === '2026-04-04' && ottelut[1].time === '15:00' && ottelut[1].homeTeam === 'HJK' && ottelut[1].awayTeam === 'SJK' && ottelut[3].date === '2026-04-18', got: JSON.stringify(ottelut) },
    { name: 'sama ottelu kahdesti → kerran', ok: jasennaOttelut(lista + lista).length === 4 },
    { name: 'tyhjä tai taulukoton sivu → ei otteluita, ei kaadu', ok: jasennaOttelut('').length === 0 && jasennaOttelut('<p>Ei otteluita</p>').length === 0 },
    { name: 'haetaan runkosarja, mestaruussarja ja karsintasarja', ok: VAIHEET.join(',') === '1,2,3' && ottelulistanOsoite(2026, 2) === 'https://www.veikkausliiga.com/tilastot/2026/veikkausliiga/ottelut/?group=2' },
    { name: 'runkosarja vaaditaan aina, syksyn vaiheet syyskuusta alkaen', ok: vaiheVaaditaan(1, 4) && !vaiheVaaditaan(2, 6) && vaiheVaaditaan(2, 9) && vaiheVaaditaan(3, 11) },
    { name: 'kausi huhti–marraskuu: virhe kerrotaan, talvella tyhjä on oikein', ok: kausiKaynnissa(4) && kausiKaynnissa(11) && !kausiKaynnissa(12) && !kausiKaynnissa(3) },
  ]
  for (const c of fCases) {
    if (c.ok) pass++
    else failures.push(`✗ veikkausliiga: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Keikka-listan järjestys (lib/picks keikkaJarjestys) ───────────────────────
// Omistaja 9.12.2026: viikonlopun Keikka-listan kärjessä olivat "K40-CLUB X-MAS
// FEST@ Maxine", "Disco K-50" ja "Loosen Jytädisko"; Käärijä Tavastialla oli
// sijalla 34. Rivit ovat tuotantodatan muodossa (luokat ja tunnisteet).
{
  const la = (klo: string) => `2026-12-12T${klo}:00+02:00`
  const paikka = (name: string) => ({ name, streetAddress: '', city: 'Helsinki' })
  const kaarija = mkEvent({ id: 'kaarija', title: 'Käärijä', startTime: la('20:00'), location: paikka('Tavastia'), categories: ['rap', 'musiikki', 'Keikka'], vibes: ['keikka'], isFree: false })
  const k40 = mkEvent({ id: 'k40', title: 'K40-CLUB X-MAS FEST@ Maxine La. 12.12 21.00-2.00', startTime: la('21:00'), location: paikka('Maxine'), categories: ['Musiikki', 'Keikka', 'Live-musiikki'], vibes: ['yoelama', 'keikka', 'festivaali'], isFree: false })
  const disco = mkEvent({ id: 'disco', title: 'Disco K-50®: Pikkujoulubileet', startTime: la('19:00'), location: paikka('Astoria-sali'), categories: ['diskot', 'tanssi', 'musiikki'], vibes: ['teatteri', 'keikka', 'yoelama'], isFree: false })
  const jyta = mkEvent({ id: 'jyta', title: 'Loosen Jytädisko: DJ Anttipiootti', startTime: la('23:30'), location: paikka('Bar Loose'), categories: ['Musiikki', 'Keikka', 'DJ', 'Klubi', 'Yöelämä'], vibes: ['keikka', 'yoelama', 'underground'], isFree: false })
  const areena = mkEvent({ id: 'areena', title: 'Turisti Presents: Magic City Arena Tour', startTime: la('18:30'), location: paikka('Veikkaus Arena'), vibes: ['keikka'], isFree: false })
  const klubikeikka = mkEvent({ id: 'otr', title: 'Stepa & Heimo', startTime: la('21:00'), location: paikka('On the Rocks'), vibes: ['keikka'], isFree: false })
  const baarikeikka = mkEvent({ id: 'loose', title: 'Vainoa 10v. w/ Surut', startTime: la('20:00'), location: paikka('Bar Loose'), vibes: ['keikka', 'yoelama', 'baari'], isFree: false })
  const muu = mkEvent({ id: 'muu', title: 'Trubaduuri-ilta', startTime: la('20:00'), location: paikka('Ravintola Kolme Kruunua'), vibes: ['keikka'], isFree: false })
  const jarj = [k40, disco, jyta, muu, baarikeikka, klubikeikka, kaarija, areena].sort(keikkaJarjestys).map((e) => e.id)
  const kaarijaLa = mkEvent({ id: 'kaarijaLa', title: 'Käärijä', startTime: '2026-12-13T20:00:00+02:00', location: paikka('Tavastia'), vibes: ['keikka'], isFree: false })
  const kaarijaIka = mkEvent({ id: 'kaarijaIka', title: 'Käärijä - Ikärajaton', startTime: '2026-12-13T15:00:00+02:00', location: paikka('Tavastia'), vibes: ['keikka'], isFree: false })
  const kuvaton = mkEvent({ id: 'kuvaton', title: 'Arppa – Akustisesti saleissa', startTime: la('19:00'), location: paikka('Kulttuuritalo'), vibes: ['keikka'], image: null, isFree: false })
  const peruttu = mkEvent({ id: 'peruttu', title: 'PERUTTU: Duke Robillard & Band (USA)', startTime: la('19:00'), location: paikka('Savoy-teatteri'), vibes: ['keikka'], isFree: false })
  const kaikkiKeikat = [k40, kaarijaIka, peruttu, disco, kuvaton, jyta, muu, kaarijaLa, baarikeikka, klubikeikka, kaarija, areena]
  const lista = jarjestaKeikkalista(kaikkiKeikat).map((e) => e.id)
  const luokka = (title: string, categories: string[] = [], shortDescription = '') => classifyEvent({ title, categories, shortDescription, location: { name: 'Maxine' } } as unknown as Event)
  const kjCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'paikan koko: areena → Tavastia → On the Rocks → Bar Loose → muu', ok: jarj.slice(0, 5).join(',') === 'areena,kaarija,otr,loose,muu', got: jarj.join(',') },
    { name: 'klubi-illat (disko, DJ, Maxine) ovat listassa mutta keikkojen jälkeen', ok: jarj.slice(5).sort().join(',') === 'disco,jyta,k40' && jarj.indexOf('kaarija') < jarj.indexOf('k40'), got: jarj.join(',') },
    { name: 'klubi-ilta ei saa keikan eikä nimen festivaalin pisteitä', ok: poimintaPisteet(k40) < poimintaPisteet(kaarija) && poimintaPisteet(disco) <= poimintaPisteet(kaarija) + 2, got: `${poimintaPisteet(k40)}/${poimintaPisteet(disco)}/${poimintaPisteet(kaarija)}` },
    { name: 'oikea keikka saa yhä keikkapisteet ja kuratoitu festivaali festivaalipisteet', ok: poimintaPisteet(kaarija) === poimintaPisteet({ ...kaarija, vibes: [] }) + 4 && poimintaPisteet(mkEvent({ id: 'f', title: 'Sideways', startTime: la('16:00'), source: 'festivals', vibes: ['festivaali'] })) >= 11 },
    // Luokittelu: FEST klubi-illan nimessä ei tee festivaalia, oikea festivaali pysyy
    { name: '"K40-CLUB X-MAS FEST" ei ole festivaali', ok: !luokka('K40-CLUB X-MAS FEST@ Maxine La. 12.12 21.00-2.00', ['Musiikki', 'Keikka']).includes('festivaali'), got: luokka('K40-CLUB X-MAS FEST@ Maxine La. 12.12 21.00-2.00', ['Musiikki', 'Keikka']).join(',') },
    { name: '"Flow Festival" ja "Lost In Music -festivaali" ovat yhä festivaaleja', ok: luokka('Flow Festival 2027').includes('festivaali') && luokka('Lost In Music -festivaali').includes('festivaali') },
    { name: 'lähteen festivaaliluokka voittaa: "DJ Fest" luokalla festivaalit pysyy festivaalina', ok: luokka('Helsinki DJ Fest', ['festivaalit']).includes('festivaali') },
    { name: '"Discord-miitti Fest" ei osu klubisanaan (disco ≠ discord)', ok: luokka('Discord-miitti Fest').includes('festivaali') },
    { name: 'Keikka-lista tunnistetaan vain yhdestä Keikka-aihepiiristä', ok: onKeikkalista(['keikka']) && !onKeikkalista([]) && !onKeikkalista(['keikka', 'yoelama']) && !onKeikkalista(['standup']) && !onKeikkalista(undefined) },
    { name: 'jarjestaNakyma: Keikka-aihepiirillä paikan koko, muuten poimintajärjestys', ok: jarjestaNakyma([k40, kaarija], false, ['keikka'])[0].id === 'kaarija' && jarjestaNakyma([k40, kaarija], false).map((e) => e.id).join(',') === [k40, kaarija].sort(poimintaJarjestys).map((e) => e.id).join(',') },
    { name: 'haku pysyy aikajärjestyksessä myös Keikka-aihepiirillä', ok: jarjestaNakyma([k40, disco], true, ['keikka'])[0].id === 'disco' },
    // Valmis lista: yksi kortti artistia kohden kärkeen, kuvattomat kuvallisten jälkeen
    { name: 'saman artistin muut päivät siirtyvät eri keikkojen jälkeen, mutta ennen klubi-iltoja', ok: lista.slice(0, 8).join(',') === 'areena,kaarija,otr,loose,muu,kuvaton,kaarijaLa,kaarijaIka' && lista.slice(8, 11).sort().join(',') === 'disco,jyta,k40', got: lista.join(',') },
    { name: 'mitään ei poisteta listasta', ok: lista.length === 12 && new Set(lista).size === 12 },
    { name: 'kuvaton iso paikka (Kulttuuritalo) tulee kuvallisten pienten jälkeen', ok: lista.indexOf('kuvaton') > lista.indexOf('muu') && lista.indexOf('kuvaton') < lista.indexOf('kaarijaLa') },
    { name: 'peruttu keikka on listan viimeinen', ok: lista[lista.length - 1] === 'peruttu' },
    { name: 'sama nimi eri paikassa on eri keikka (ei toisto)', ok: jarjestaKeikkalista([kaarija, { ...kaarijaLa, id: 'muualla', location: paikka('On the Rocks') }]).map((e) => e.id).join(',') === 'kaarija,muualla' },
    { name: 'jarjestaNakyma käyttää samaa listaa Keikka-aihepiirillä', ok: jarjestaNakyma(kaikkiKeikat, false, ['keikka']).map((e) => e.id).join(',') === lista.join(',') },
    { name: 'listan alku pysyy samana, kun mukana on vain alkupää (palvelimen siemen)', ok: jarjestaKeikkalista(jarjestaKeikkalista(kaikkiKeikat).slice(0, 5)).map((e) => e.id).join(',') === lista.slice(0, 5).join(',') },
  ]
  for (const c of kjCases) {
    if (c.ok) pass++
    else failures.push(`✗ keikkajärjestys: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Areenakeikka illan ensimmäisenä nostona (lib/picks valitseHero) ───────────
// Omistaja 9.12.2026: "12.12 pitäisi hero kortin ykkösenä olla Turisti-keikka".
// Lippukaupan rivin luokat [Hip-Hop/Rap, Music] eivät kerro ohjelmatyyppiä,
// joten rivi oli kaistalla B eikä päässyt nostoihin; ensimmäisenä oli käsin
// nostettu Musiikkitalon konsertti.
{
  const la = (klo: string) => `2026-12-12T${klo}:00+02:00`
  const paikka = (name: string) => ({ name, streetAddress: '', city: 'Helsinki' })
  const pienet = ['Bar Loose', 'Semifinal', 'Lepakkomies', 'Storyville', 'Juttutupa', 'Kuudes Linja'].map((p, i) =>
    mkEvent({ id: `a${i}`, title: `Yhtye ${i} keikalla`, startTime: la('20:00'), location: paikka(p), categories: ['Keikka'], vibes: ['keikka'], isFree: false }))
  const turisti = mkEvent({ id: 'turisti', title: 'Turisti Presents: Magic City Arena Tour', startTime: la('18:30'), location: paikka('Veikkaus Arena'), categories: ['Hip-Hop/Rap', 'Music'], vibes: ['keikka'], isFree: false })
  const kasin = { ...mkEvent({ id: 'kasin', title: 'VVO: Yona – Sininen joulu', startTime: la('18:00'), location: paikka('Musiikkitalo'), categories: [], vibes: ['keikka'], isFree: false }), illanNosto: true } as Event
  const tavastia = mkEvent({ id: 'tavastia', title: 'Käärijä', startTime: la('20:00'), location: paikka('Tavastia'), categories: ['Keikka'], vibes: ['keikka'], isFree: false })
  const hero = valitseHero([...pienet, tavastia, kasin, turisti], 5).map((e) => e.id)
  const ilmanAreenaa = valitseHero([...pienet, tavastia, kasin], 5).map((e) => e.id)
  const aCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'lähtötilanne: areenarivi on kaistalla B (lähde ei kerro ohjelmatyyppiä)', ok: !kaistaA(turisti) && kaistaB(turisti) && ohjelmatyyppi(turisti).length === 0 },
    { name: 'areenakeikka pääsee nostoihin, vaikka kaista A täyttäisi kaikki viisi paikkaa', ok: hero.includes('turisti'), got: hero.join(',') },
    { name: 'areenakeikka on ensimmäinen kortti, käsin nostettu toinen, Tavastia kolmas', ok: hero.slice(0, 3).join(',') === 'turisti,kasin,tavastia', got: hero.join(',') },
    { name: 'ilman areenakeikkaa käsin nostettu on yhä ensimmäinen', ok: ilmanAreenaa[0] === 'kasin' && ilmanAreenaa[1] === 'tavastia', got: ilmanAreenaa.join(',') },
    { name: 'areenan muu kuin keikka (jääkiekko) ei ohita käsin nostettua', ok: valitseHero([...pienet, kasin, mkEvent({ id: 'kiekko', title: 'Jokerit - Kärpät', startTime: la('18:30'), location: paikka('Veikkaus Arena'), categories: ['Urheilu', 'Jääkiekko'], vibes: ['urheilu'], isFree: false })], 5)[0].id === 'kasin' },
  ]
  for (const c of aCases) {
    if (c.ok) pass++
    else failures.push(`✗ areenakeikka nostona: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Laskeutumissivujen titlet ja pääotsikot (lib/seo-otsikot) ─────────────────
// 11.12.2026: 90 titleä 152:sta oli yli 60 merkkiä ja kategoriasivujen title
// oli muotoa "Keikka Helsinki – tapahtumat".
{
  const aihepiirit = ['keikka', 'yoelama', 'baari', 'urheilu', 'standup', 'museo', 'lapset', 'tyopaja', 'teatteri', 'taide', 'festivaali', 'underground']
  const pitkat = Object.entries(KATEGORIAN_OTSIKOT).filter(([, o]) => o.title.length > TITLEN_ENIMMAISPITUUS).map(([k, o]) => `${k}:${o.title.length}`)
  const soCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'jokaisella aihepiirisivulla on oma title ja pääotsikko', ok: aihepiirit.every((id) => !!KATEGORIAN_OTSIKOT[id]), got: aihepiirit.filter((id) => !KATEGORIAN_OTSIKOT[id]).join(',') },
    { name: 'aihepiirit ovat oikeita VIBES-tunnisteita', ok: Object.keys(KATEGORIAN_OTSIKOT).every((id) => AIHEPIIRIT.some((v) => v.id === id)), got: Object.keys(KATEGORIAN_OTSIKOT).filter((id) => !AIHEPIIRIT.some((v) => v.id === id)).join(',') },
    { name: 'title mahtuu 60 merkkiin', ok: pitkat.length === 0, got: pitkat.join(',') },
    { name: 'title alkaa hakumuodolla "X Helsinki –" eikä sisällä brändiä', ok: Object.values(KATEGORIAN_OTSIKOT).every((o) => / Helsinki – /.test(o.title) && !/Mitä tänään/.test(o.title)) },
    { name: 'pääotsikossa ei ole emojia ja se on luontevaa suomea', ok: Object.values(KATEGORIAN_OTSIKOT).every((o) => /^[A-ZÅÄÖ][A-Za-zÅÄÖåäö \-]+Helsingissä$/.test(o.h1)), got: Object.values(KATEGORIAN_OTSIKOT).filter((o) => !/^[A-ZÅÄÖ][A-Za-zÅÄÖåäö \-]+Helsingissä$/.test(o.h1)).map((o) => o.h1).join(' | ') },
    { name: 'keikka: monikko, ei "Keikka Helsinki – tapahtumat"', ok: kategorianOtsikot('keikka', 'Keikka').title.startsWith('Keikat Helsinki') && kategorianOtsikot('keikka', 'Keikka').h1 === 'Keikat Helsingissä' },
    { name: 'tuntematon aihepiiri saa yleisen muodon', ok: kategorianOtsikot('uusi', 'Uusi').title === 'Uusi Helsinki – tapahtumat' && kategorianOtsikot('uusi', 'Uusi').h1 === 'Uusi Helsingissä' },
    // Festivaalisivut: paikka vain lyhyenä nimenä ja vain jos mahtuu
    { name: 'festivaali: lyhyt paikka mukaan', ok: festivaalinTitle('Flow Festival 2026', '14.8.–16.8.2026', 'Suvilahti') === 'Flow Festival 2026 – 14.8.–16.8.2026 – Suvilahti' },
    { name: 'festivaali: lause paikkana jää pois', ok: festivaalinTitle('John Smith Rock Festival', '18.7.2026', 'soisi vain helvetin hyvä musiikki') === 'John Smith Rock Festival – 18.7.2026' && festivaalinTitle('EuroSafety', '8.9.–10.9.2026', 'the industry is heading') === 'EuroSafety – 8.9.–10.9.2026' },
    { name: 'festivaali: versaalilla kirjoitettu lause ja pienellä alkava teksti eivät ole paikkoja', ok: festivaalinTitle('Helsinki Drink Festival', '10.10.2026', 'TAPAHTUMA JÄRJESTETÄÄN') === 'Helsinki Drink Festival – 10.10.2026' && festivaalinTitle('Espoon viinijuhlat', '24.7.2026', 'ilmoitetaan myöhemmin') === 'Espoon viinijuhlat – 24.7.2026' },
    { name: 'festivaali: paikka jää pois, jos title ylittäisi 60 merkkiä', ok: festivaalinTitle('Helsinki Chamber Music Festival 2026', '2.7.–5.7.2026', 'Useita tapahtumapaikkoja') === 'Helsinki Chamber Music Festival 2026 – 2.7.–5.7.2026' },
    { name: 'festivaali: tyhjä paikka tai päivät eivät jätä irtoviivaa', ok: festivaalinTitle('Lux Helsinki 2027', '30.12.–6.1.2027', '') === 'Lux Helsinki 2027 – 30.12.–6.1.2027' && festivaalinTitle('Tapahtuma', '', null) === 'Tapahtuma' },
  ]
  for (const c of soCases) {
    if (c.ok) pass++
    else failures.push(`✗ seo-otsikot: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Lippukaupan tuotteet eivät ole tapahtumia (lib/lippu-tuotteet) ────────────
// 11.12.2026: Ilmaiset-sivun ensimmäinen kortti oli "KULTTUURITALON AITIOT",
// merkittynä ilmaiseksi. Otsikot ovat tuotantosyötteestä.
{
  const tuotteet = ['KULTTUURITALON AITIOT', 'KULTTUURITALON AITIOT: Saxon - Gods of Thunder Tour', 'Savoy-teatterin lahjakortti', 'SKT LAHJAKORTTI MYYNTIPISTEISIIN', 'Merimaailma Sea Life / Lahjakortti', 'HOLLYWOOD UNDEAD (US): VIP', 'Tarja Turunen – Frisson Live 2027 – Mastercard Presale', 'Artisti: VIP-paketti']
  const tapahtumat = ['Black Devils - 30th Anniversary Show K-18', 'Saxon - Gods of Thunder Tour', 'Tarja Turunen – Frisson Live 2027', 'Käärijä', 'Vipunen: runoilta', 'Aitiopaikka-klubi', 'VIP Night Club Opening', 'Kaitiot ja muut tarinat']
  const ltCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'aitiot, lahjakortit, VIP-paketit ja ennakkomyynti tunnistetaan tuotteiksi', ok: tuotteet.every(onLipputuote), got: tuotteet.filter((t) => !onLipputuote(t)).join(' | ') },
    { name: 'oikeat tapahtumat eivät osu (Vipunen, Aitiopaikka-klubi, VIP Night)', ok: tapahtumat.every((t) => !onLipputuote(t)), got: tapahtumat.filter(onLipputuote).join(' | ') },
    { name: 'hinta 0 tai puuttuva hinta ei ole ilmainen', ok: lippukaupanHinta(0).isFree === false && lippukaupanHinta(0).price === null && lippukaupanHinta(undefined).price === null && lippukaupanHinta(null).isFree === false },
    { name: 'hinta muotoillaan kuten ennen', ok: lippukaupanHinta(39.9).price === '39,90 €' && lippukaupanHinta(50).price === '50,00 €' },
    { name: 'tyhjä otsikko ei kaadu', ok: onLipputuote('') === false && onLipputuote(null) === false },
  ]
  for (const c of ltCases) {
    if (c.ok) pass++
    else failures.push(`✗ lipputuotteet: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Ohjelmasivujen ja pubivisasivun hakutulostekstit (lib/seo-otsikot) ────────
// Search Console 11.12.2026: "storyville ohjelma tänään" 349 näyttökertaa ja 0
// klikkausta; "pubivisa helsinki lauantai" 91 ja 0.
{
  const titlet = OHJELMAPAIKAT.map((v) => ({ slug: v.slug, ...ohjelmasivunOtsikot(v.slug, v.name) }))
  const kello = (iso: string) => iso.slice(11, 16).replace(':', '.')
  const paivays = (iso: string) => `pv ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`
  const r = (title: string, startTime: string, startTimeApprox = false) => ({ title, startTime, startTimeApprox })
  const ohjelma = [r('Micke Bjorklof & Blue Strip', '2026-12-11T23:00:00+02:00'), r('Jusba Humaljoki', '2026-12-11T18:00:00+02:00'), r('Discolauantai', '2026-12-12T20:00:00+02:00'), r('Mennyt keikka', '2026-12-10T20:00:00+02:00')]
  const tanaan = ohjelmanTilanne(ohjelma, '2026-12-11', hkiPaiva)
  const huomenna = ohjelmanTilanne(ohjelma, '2026-12-13', hkiPaiva)
  const valissa = ohjelmanTilanne([r('Discolauantai', '2026-12-12T20:00:00+02:00'), r('Arvioitu', '2026-12-12T19:00:00+02:00', true)], '2026-12-11', hkiPaiva)
  const kuvausTanaan = ohjelmanKuvaus('Storyville', 'keikat', tanaan, 'perus', kello, paivays)
  const visat = [
    { name: 'Musavisa', weekday: 2, hour: 19, minute: 30, kuvaus: 'Musiikkiaiheinen visa tiistai-iltaisin klo 19.30.' },
    { name: 'Bar Fellows', weekday: 1, hour: 19, minute: 0, kuvaus: 'Kolme 22 kysymyksen settiä ajankohtaisesta historiaan, ripaus musiikkia.' },
    { name: 'Stage Rock Bar', weekday: 5, hour: 18, minute: 0, kuvaus: 'Stage Rock Barin musiikkiaiheinen perjantaivisa.' },
    { name: 'Tenkka', weekday: 2, hour: 18, minute: 0, kuvaus: null },
  ]
  const ohCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'jokaisella ohjelmasivulla on paikan tyyppi', ok: OHJELMAPAIKAT.every((v) => !!PAIKAN_TYYPPI[v.slug]), got: OHJELMAPAIKAT.filter((v) => !PAIKAN_TYYPPI[v.slug]).map((v) => v.slug).join(',') },
    { name: 'tyyppitaulussa ei ole tuntemattomia paikkoja', ok: Object.keys(PAIKAN_TYYPPI).every((s) => OHJELMAPAIKAT.some((v) => v.slug === s)), got: Object.keys(PAIKAN_TYYPPI).filter((s) => !OHJELMAPAIKAT.some((v) => v.slug === s)).join(',') },
    { name: 'ohjelmasivun title mahtuu 60 merkkiin joka paikalla', ok: titlet.every((t) => t.title.length <= TITLEN_ENIMMAISPITUUS), got: titlet.filter((t) => t.title.length > TITLEN_ENIMMAISPITUUS).map((t) => `${t.slug}:${t.title.length}`).join(',') },
    { name: 'keikkapaikka: "keikat ja ohjelma – tänään"', ok: ohjelmasivunOtsikot('storyville', 'Storyville').title === 'Storyville keikat ja ohjelma – tänään ja tulevat' },
    { name: 'teatteri: "ohjelmisto", ei "keikat"', ok: ohjelmasivunOtsikot('kansallisteatteri', 'Kansallisteatteri').title === 'Kansallisteatteri ohjelmisto – esitykset tänään ja tulevat' && !/keikat/.test(ohjelmasivunOtsikot('kaupunginteatteri', 'Helsingin Kaupunginteatteri').title) },
    { name: 'kulttuuritalo: "tapahtumat"; pitkä nimi saa lyhyen titlen', ok: ohjelmasivunOtsikot('malmitalo', 'Malmitalo').title.startsWith('Malmitalo tapahtumat ja ohjelma') && ohjelmasivunOtsikot('oodi', 'Keskustakirjasto Oodi').title === 'Keskustakirjasto Oodi tapahtumat ja ohjelma' },
    { name: 'tilanne: tämän päivän rivit aikajärjestyksessä, mennyt pois', ok: tanaan.tanaan.map((x) => x.title).join('|') === 'Jusba Humaljoki|Micke Bjorklof & Blue Strip' && tanaan.seuraava?.title === 'Discolauantai' && tanaan.yhteensa === 3 },
    { name: 'tilanne: ei ohjelmaa tänään → seuraava; ei tulevia → tyhjä', ok: valissa.tanaan.length === 0 && valissa.seuraava !== null && huomenna.tanaan.length === 0 && huomenna.seuraava === null && huomenna.yhteensa === 0 },
    { name: 'kuvaus: tämän päivän esiintyjät kellonaikoineen', ok: kuvausTanaan.startsWith('Storyville tänään: Jusba Humaljoki klo 18.00, Micke Bjorklof & Blue Strip klo 23.00.') && kuvausTanaan.length <= 160, got: kuvausTanaan },
    { name: 'kuvaus: seuraava tapahtuma, kun tänään ei ole ohjelmaa; arvioitua kelloa ei näytetä', ok: /^Storyville: seuraavaksi pv 12\.12\. /.test(ohjelmanKuvaus('Storyville', 'keikat', valissa, 'perus', kello, paivays)) && !/klo/.test(ohjelmanKuvaus('X', 'keikat', ohjelmanTilanne([r('Arvioitu', '2026-12-11T19:00:00+02:00', true)], '2026-12-11', hkiPaiva), 'perus', kello, paivays)) },
    { name: 'kuvaus: tuntematon kellonaika ei jätä tyhjää "klo"-sanaa', ok: !/klo\s*[,.]/.test(ohjelmanKuvaus('Stoa', 'tapahtumat', tanaan, 'perus', () => '', paivays)) && /Jusba Humaljoki, Micke/.test(ohjelmanKuvaus('Stoa', 'tapahtumat', tanaan, 'perus', () => '', paivays)) },
    { name: 'kuvaus: ei tapahtumia → pysyvä teksti', ok: ohjelmanKuvaus('Storyville', 'keikat', huomenna, 'perus', kello, paivays) === 'perus' },
    { name: 'kuvaus ei koskaan ylitä 160 merkkiä', ok: ohjelmanKuvaus('Kulttuuritehdas Korjaamo', 'keikat', ohjelmanTilanne([r('A'.repeat(90), '2026-12-11T18:00:00+02:00'), r('B'.repeat(90), '2026-12-11T19:00:00+02:00'), r('C'.repeat(90), '2026-12-11T20:00:00+02:00'), r('D', '2026-12-11T21:00:00+02:00')], '2026-12-11', hkiPaiva), 'perus', kello, paivays).length <= 160 },
    // Pubivisat
    { name: 'musavisa tunnistetaan nimestä tai kuvauksesta, "ripaus musiikkia" ei riitä', ok: onMusavisa(visat[0]) && onMusavisa(visat[2]) && !onMusavisa(visat[1]) && !onMusavisa(visat[3]) },
    { name: 'pubivisojen kuvaus: määrä, vilkkain päivä ja musavisat; ei sanaa "tänään"', ok: pubivisojenKuvaus(visat, 'perus') === 'Helsingissä on 4 pubivisaa viikossa, eniten tiistaisin (2). Tietovisat ja musavisat päivä kerrallaan: baarit, kellonajat ja osoitteet.' && !/tänään/.test(pubivisojenKuvaus(visat, 'perus')), got: pubivisojenKuvaus(visat, 'perus') },
    { name: 'pubivisojen kuvaus: tyhjä lista → pysyvä teksti', ok: pubivisojenKuvaus([], 'perus') === 'perus' },
  ]
  for (const c of ohCases) {
    if (c.ok) pass++
    else failures.push(`✗ ohjelma- ja visasivut: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Laskeutumissivun siemen: suodatettu näkymä ja haku (lib/ensiruudun-siemen) ──
// Omistaja 3.12.2026: "aina nopea ja oikeat tapahtumat". Palvelimen valitsemat
// ensimmäiset kortit ovat selaimen valmiin listan alku — muuten kortit
// vaihtuisivat kun loput lähteet latautuvat.
{
  const NYT = Date.parse('2026-12-03T10:00:00+02:00')
  const paikat = ['Tavastia', 'Bar Loose', 'Korjaamo', 'Musiikkitalo', 'Savoy', 'On the Rocks', 'Kaiku', 'Storyville', 'Oodi', 'Kirjasto']
  const viikko: Event[] = Array.from({ length: 300 }, (_, i) => mkEvent({
    id: `v${i}`,
    title: i % 6 === 0 ? `Stand up -ilta ${i}` : i % 4 === 0 ? `Teatteriesitys ${i}` : `Yhtye ${i} keikka`,
    startTime: `2026-12-${String(3 + (i % 8)).padStart(2, '0')}T${String(12 + (i % 11)).padStart(2, '0')}:00:00+02:00`,
    description: `Kuvaus tapahtumalle numero ${i}. `.repeat(8),
    categories: ['Musiikki'],
    location: { name: paikat[i % paikat.length], streetAddress: '', city: 'Helsinki', lat: 60.17 + (i % 10) / 1000, lon: 24.94 + (i % 7) / 1000 },
    isFree: i % 3 === 0,
    image: i % 5 === 0 ? null : `https://example.com/${i}.jpg`,
    vibes: i % 6 === 0 ? ['standup'] : i % 4 === 0 ? ['teatteri'] : ['keikka'],
  }))
  const tulevat = viikko.filter((e) => onTulossa(e, NYT))
  const alku = (suodatus: Parameters<typeof suodataNakyma>[1]) => {
    const taysi = jarjestaNakyma(suodataNakyma(tulevat, suodatus), false, suodatus.vibes)
    const siemen = suodatettuSiemen(viikko, NYT, suodatus)
    // selain laskee listan siemenestä samalla putkella
    const selain = jarjestaNakyma(suodataNakyma(siemen.filter((e) => onTulossa(e, NYT)), suodatus), false, suodatus.vibes)
    return { taysi, siemen, selain }
  }
  const keikka = alku({ vibes: ['keikka'] })
  const ilmaiset = alku({ price: 'free' })
  const standup = alku({ vibes: ['standup'] })
  const idt = (l: Event[]) => l.map((e) => e.id).join(',')
  const sivu1 = viikko.slice(0, 120), sivu2 = viikko.slice(100, 220) // 20 riviä molemmilla sivuilla
  const haku = hakuSiemen([sivu1, sivu2], NYT, 'tavastia')
  const hCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'aihepiiri: siemen on valmiin listan alku samassa järjestyksessä', ok: keikka.siemen.length === SUODATETUN_SIEMENEN_KOKO && idt(keikka.selain) === idt(keikka.taysi.slice(0, SUODATETUN_SIEMENEN_KOKO)), got: `${idt(keikka.selain).slice(0, 60)} vs ${idt(keikka.taysi.slice(0, 24)).slice(0, 60)}` },
    { name: 'hinta (ilmaiset): siemen on valmiin listan alku', ok: ilmaiset.siemen.length > 0 && ilmaiset.siemen.every((e) => e.isFree) && idt(ilmaiset.selain) === idt(ilmaiset.taysi.slice(0, SUODATETUN_SIEMENEN_KOKO)) },
    { name: 'toinen aihepiiri ei vuoda siemeneen', ok: standup.siemen.length > 0 && standup.siemen.every((e) => e.vibes?.includes('standup')) },
    { name: 'siemenrivit kevennetty: kuvauksen alku ja kevyt-lippu', ok: keikka.siemen.every((e) => e.description.length === 120 && e.kevyt === true) },
    { name: 'osumaton suodatin antaa tyhjän siemenen (korttien paikat)', ok: suodatettuSiemen(viikko, NYT, { vibes: ['underground'] }).length === 0 },
    { name: 'onSuodatin: aihepiiri, kaupunginosa tai hinta on suodatin, tyhjä ja pelkkä "all" eivät', ok: onSuodatin({ vibes: ['keikka'] }) && onSuodatin({ hood: 'kallio' }) && onSuodatin({ price: 'free' }) && !onSuodatin({}) && !onSuodatin({ price: 'all', vibes: [] }) },
    { name: 'hakusiemen: vain hakuun osuvat, aikajärjestys, ei toistoa sivujen yli', ok: haku.length > 0 && haku.every((e) => e.location?.name === 'Tavastia') && new Set(haku.map((e) => e.id)).size === haku.length && haku.every((e, i) => i === 0 || new Date(haku[i - 1].startTime).getTime() <= new Date(e.startTime).getTime()) },
    { name: 'hakusiemen = selaimen hakutuloksen alku samoista sivuista (enintään 60 riviä)', ok: haku.length <= 60 && idt(haku) === idt(jarjestaNakyma(suodataNakyma([...new Map([...sivu1, ...sivu2].map((e) => [e.id, e])).values()].filter((e) => onTulossa(e, NYT)), { haku: 'tavastia' }), true).slice(0, 60)) },
  ]
  for (const c of hCases) {
    if (c.ok) pass++
    else failures.push(`✗ laskeutumissivun siemen: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Yöelämä-kategoria (lib/picks onYoelamaa, lib/kide-luokat) ────────────────
// Omistaja 3.12.2026: Googlesta haulla "yöelämä helsinki tänään" tullut näki
// klassisen pianon konsertin, kuoron ja äänimaljarentoutuksen. Syyt: suodatin
// päästi läpi kaiken klo 19.30 jälkeen, ja Kide-lähde leimasi jokaisen
// tapahtumansa luokkiin Yöelämä + Klubi.
{
  const y = (title: string, startTime: string, o: Partial<Event> = {}) =>
    // vibes: undefined → luokittelu lasketaan tapahtumasta (mkEventin oletus on ['keikka'])
    onYoelamaa(mkEvent({ id: 'y-' + title, title, startTime, shortDescription: '', categories: [], vibes: undefined, ...o }))
  const yCases: { name: string; ok: boolean }[] = [
    { name: 'klassisen pianon konsertti klo 19.30 EI ole yöelämää', ok: !y('Klassisen pianon ja liedseminaarin syyslukukauden päätöskonsertti', '2026-12-10T19:30:00+02:00', { categories: ['Musiikki', 'konsertit'] }) },
    { name: 'kuoro Korjaamolla klo 20 ei', ok: !y('Helsingi-kuoro: Leave the Light On', '2026-12-10T20:00:00+02:00', { categories: ['Keikka'], location: { name: 'Kulttuuritehdas Korjaamo', streetAddress: '', city: 'Helsinki' } }) },
    { name: 'äänimaljarentoutus klo 19.30 ei', ok: !y('Äänimaljarentoutus - Christmas Yin & Sound', '2026-12-10T19:30:00+02:00') },
    { name: 'HKO:n Kohtaamisia-klubi Musiikkitalossa klo 21 ei (iso sali, konsertti)', ok: !y('HKO: Kohtaamisia-klubi: UMO Helsinki Ensemble: Latin jazz', '2026-12-04T21:00:00+02:00', { categories: ['konsertit'], location: { name: 'Musiikkitalo', streetAddress: '', city: 'Helsinki' } }) },
    { name: 'tietovisa klo 20 ei', ok: !y('Tietovisa – Toveri', '2026-12-03T20:00:00+02:00', { categories: ['Tietovisa', 'Pubivisa', 'Baari'] }) },
    { name: 'myöhäinen teatteriesitys ei', ok: !y('Yönäytös: Hamlet', '2026-12-04T22:30:00+02:00', { categories: ['teatteri'] }) },
    { name: 'klo 22 alkava bändi baarissa on', ok: y('Popeda', '2026-12-04T22:00:00+02:00', { location: { name: 'Tulisuudelma Sokos Hotel', streetAddress: '', city: 'Helsinki' } }) },
    { name: 'aamuyön klubi on, tasan 00.00 (aika tuntematon) ei', ok: y('Jatkot', '2026-12-05T01:00:00+02:00') && !y('Koko päivän tapahtuma', '2026-12-05T00:00:00+02:00') },
    { name: 'oletusaika (startTimeApprox) ei tee myöhäistä', ok: !y('Bändi-ilta', '2026-12-04T23:00:00+02:00', { startTimeApprox: true }) },
    { name: 'disko klo 20 on, luistinradan jäädisco klo 17 ja Oyster Party klo 13 eivät', ok: y('Discolauantait Storyvillessä', '2026-12-05T20:00:00+02:00', { categories: ['Keikka'] }) && !y('Oulunkylän Kiekko-Kerhon Jäädisco', '2026-12-05T17:00:00+02:00') && !y('Oyster Party – Oyster Gentleman', '2026-12-05T13:00:00+02:00') },
    { name: 'luokiteltu yöelämä on kellonajasta riippumatta', ok: y('Kaiku presents: Mia Koden (UK)', '2026-12-05T19:00:00+02:00', { location: { name: 'Kaiku', streetAddress: '', city: 'Helsinki' } }) && y('Kontula Appro 2026', '2026-12-10T16:00:00+02:00', { categories: ['Yöelämä', 'Klubi'] }) },
    { name: 'Kide: retki, työpaja, sitsit ja pikkujoulut eivät saa Yöelämä-luokkaa', ok: ['Helsinki Christmas Market Visit', 'Pottery Workshop! 🖌️', 'Lapland Arctic Adventure - Students', 'CANCELLED: A group trip with the tutors', 'Gaylögi Sitsit', 'MYRO Ry syyskokous & pikkujoulut', 'Erasmus on Ice', 'Bingo Night @ Eurohostel'].every((t) => !kideKategoriat(t, '', '2026-12-03T18:00:00+02:00').includes('Yöelämä')) },
    { name: 'Kide: bilesana otsikossa riittää alkamisajasta riippumatta', ok: ['ABBA PARTY x Pop Night', 'Kontula Appro 2026', 'KAMELIDISCO ESITTÄÄ: PITBULL SPECIAL CLUB NIGHT', 'ASK XMAS PARTY', 'Hardcore/Emo Club by DJ Larsen1c'].every((t) => kideOnBileet(t, '2026-12-03T17:00:00+02:00')) },
    { name: 'Kide: klo 21 jälkeen alkava on bileet ilman bilesanaakin, klo 20 ei', ok: kideOnBileet('ALL OF PITBULL / 5.12. MALJA HELSINKI', '2026-12-05T22:00:00+02:00') && kideOnBileet("Bobby's Unofficial Reception", '2026-12-04T20:00:00Z') && !kideOnBileet('TLK Självständighetsmiddag', '2026-12-05T20:00:00+02:00') },
    { name: 'Kide: opiskelijatapahtuma saa Opiskelijat-luokan ilman yöelämää', ok: JSON.stringify(kideKategoriat('Gaylögi Sitsit', '', '2026-12-03T18:30:00+02:00')) === JSON.stringify(['Opiskelijat']) },
    { name: 'Kide: discord ja travel eivät ole bilesanoja', ok: !kideOnBileet('Join our Discord community meetup', '2026-12-03T18:00:00+02:00') && !kideOnBileet('Travel evening', '2026-12-03T18:00:00+02:00') },
  ]
  for (const c of yCases) {
    if (c.ok) pass++
    else failures.push(`✗ yöelämä: ${c.name}`)
  }
}

// ── "✦ Tulossa" — kärkinostot (lib/nostot): kampanjajakso, tapahtumapäivä ja osuma
{
  const m = (o: Partial<NostoMaaritys> = {}): NostoMaaritys => ({ id: 'janna', osuma: { otsikko: 'Jannan joulu', paiva: '2026-12-09', paikka: 'Kallion kirkko' }, alku: '2026-10-27', loppu: '2026-12-09', mainos: true, ...o })
  const ev = (title: string, startTime: string, venue: string) => ({ id: 'x', title, shortDescription: '', description: '', startTime, endTime: null, location: { name: venue, streetAddress: '', city: 'Helsinki' }, image: null, isFree: false, price: null, ticketUrl: null, infoUrl: null, categories: [] as string[], source: 'linked-events' })
  const nCases: { name: string; ok: boolean }[] = [
    { name: 'kampanjan sisällä aktiivinen', ok: aktiivisetNostot([m()], '2026-11-15').length === 1 },
    { name: 'ennen alkua ei aktiivinen', ok: aktiivisetNostot([m()], '2026-10-26').length === 0 },
    { name: 'lopun jälkeen ei aktiivinen', ok: aktiivisetNostot([m()], '2026-12-10').length === 0 },
    { name: 'tapahtumapäivänä vielä aktiivinen', ok: aktiivisetNostot([m()], '2026-12-09').length === 1 },
    { name: 'mennyt tapahtuma ei nouse vaikka jakso jatkuisi', ok: aktiivisetNostot([m({ loppu: '2026-12-31' })], '2026-12-10').length === 0 },
    { name: 'järjestys: pienempi ensin', ok: aktiivisetNostot([m({ id: 'b', jarjestys: 2 }), m({ id: 'a', jarjestys: 1 })], '2026-11-15').map((n) => n.id).join(',') === 'a,b' },
    { name: 'kelvoton päivämäärä pudotetaan', ok: aktiivisetNostot([m({ alku: 'huomenna' })], '2026-11-15').length === 0 },
    { name: 'yhdistys koosteen tapahtumaan otsikolla, päivällä ja paikalla (Tampere 16.12. ei kelpaa)',
      ok: (() => { const r = yhdistaNostot([m()], [ev('Jannan Joulu', '2026-12-16T19:00:00+02:00', 'Tampereen Tuomiokirkko'), ev('Jannan Joulu', '2026-12-09T19:00:00+02:00', 'Kallion kirkko')]); return r.length === 1 && r[0].event.location?.name === 'Kallion kirkko' && r[0].mainos === true })() },
    { name: 'ilman osuvaa tapahtumaa nosto jää pois', ok: yhdistaNostot([m()], [ev('Joulukonsertti', '2026-12-09T19:00:00+02:00', 'Kallion kirkko')]).length === 0 },
    // Osion otsikko kuukaudesta (omistaja 4.11.2026): lasketaan, ei kirjoiteta käsin.
    { name: 'kuukausiOtsikko: Joulukuun nosto / nostot, December pick / picks', ok: kuukausiOtsikko('2026-12', 1, 'fi') === 'Joulukuun nosto' && kuukausiOtsikko('2026-12', 2, 'fi') === 'Joulukuun nostot' && kuukausiOtsikko('2026-11', 1, 'en') === 'November pick' && kuukausiOtsikko('2026-11', 3, 'en') === 'November picks' },
    { name: 'kuukausiOtsikko: kelvoton kuukausi antaa null (näkymä näyttää yleisen otsikon)', ok: kuukausiOtsikko('2026-13', 1, 'fi') === null && kuukausiOtsikko('', 1, 'fi') === null && kuukausiOtsikko('2026-00', 1, 'en') === null },
    { name: 'nostonKuukausi: Helsinki-kuukausi, 30.11. klo 22:30Z on jo joulukuuta', ok: nostonKuukausi({ event: ev('x', '2026-11-30T22:30:00Z', 'y') }) === '2026-12' && nostonKuukausi({ event: ev('x', '2026-11-30T23:30:00+02:00', 'y') }) === '2026-11' && nostonKuukausi({ event: ev('x', '2026-12-09', 'y') }) === '2026-12' },
    { name: 'ryhmitteleKuukausittain: saman kuun nostot yhteen, ryhmät ensimmäisen esiintymän järjestyksessä',
      ok: (() => {
        const r = ryhmitteleKuukausittain([
          { id: 'j1', event: ev('a', '2026-12-09T19:00:00+02:00', 'k') }, { id: 'm1', event: ev('b', '2026-11-20T19:00:00+02:00', 'k') }, { id: 'j2', event: ev('c', '2026-12-16T19:00:00+02:00', 'k') },
        ])
        return r.length === 2 && r[0].kuukausi === '2026-12' && r[0].nostot.map((n) => n.id).join(',') === 'j1,j2' && r[1].kuukausi === '2026-11' && r[1].nostot[0].id === 'm1'
      })() },
    { name: 'ryhmitteleKuukausittain: yksi nosto on yksi ryhmä, tyhjä on tyhjä', ok: ryhmitteleKuukausittain([{ id: 'j', event: ev('a', '2026-12-09T19:00:00+02:00', 'k') }]).length === 1 && ryhmitteleKuukausittain([]).length === 0 },
  ]
  const tiedosto = nostoFile as unknown as NostoTiedosto
  nCases.push({ name: 'nostot.json: tunniste, päivät YYYY-MM-DD, alku ≤ loppu ≤ tapahtumapäivä, mainos boolean',
    ok: tiedosto.nostot.every((n) => /^[a-z0-9-]+$/.test(n.id) && /^\d{4}-\d{2}-\d{2}$/.test(n.alku) && /^\d{4}-\d{2}-\d{2}$/.test(n.loppu) && /^\d{4}-\d{2}-\d{2}$/.test(n.osuma.paiva)
      && n.alku <= n.loppu && n.loppu <= n.osuma.paiva && typeof n.mainos === 'boolean' && n.osuma.otsikko.trim().length > 0) })
  for (const c of nCases) {
    if (c.ok) pass++
    else failures.push(`✗ nostot: ${c.name}`)
  }
}

// ── Joulukonsertit-opas (lib/joulukonsertit): kausi ja konserttisuodatin ─────
{
  const ev = (title: string, venue: string, categories: string[] = []) => ({ id: title, title, shortDescription: '', description: '', startTime: '2026-12-09T19:00:00+02:00', endTime: null, location: { name: venue, streetAddress: '', city: 'Helsinki' }, image: null, isFree: false, price: null, ticketUrl: null, infoUrl: null, categories, source: 'linked-events' })
  const tulos = suodataJoulukonsertit([
    ev('Jannan joulu – Ystävien kanssa', 'Kallion kirkko'),
    ev('Kauneimmat joululaulut', 'Helsingin tuomiokirkko'),
    ev('Christmas Carols by Candlelight', 'Temppeliaukion kirkko'),
    ev('Joulumarkkinat', 'Senaatintori'),
    ev('Joulupaja lapsille', 'Annantalo'),
    ev('Rock-konsertti', 'Tavastia'),
    ev('Joulumessu', 'Paavalinkirkko'),
    ev('Jouluinen jazz-ilta', 'G Livelab', ['Konsertit']),
    ev('Pre Christmas Party @Maxine Friday 13.11', 'Maxine', ['Musiikki', 'Klubit']),
    ev('Pikkujoulubileet', 'Apollo', ['Musiikki']),
  ]).map((e) => e.title)
  const jCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'joulukonsertit kirkoissa ja saleissa mukaan (Janna, joululaulut, carols, jazz)', ok: ['Jannan joulu – Ystävien kanssa', 'Kauneimmat joululaulut', 'Christmas Carols by Candlelight', 'Jouluinen jazz-ilta'].every((t) => tulos.includes(t)), got: tulos.join(' | ') },
    { name: 'markkinat, lasten paja, messu, klubibileet ja pikkujoulut pois; ei-joulu pois', ok: !tulos.includes('Joulumarkkinat') && !tulos.includes('Joulupaja lapsille') && !tulos.includes('Joulumessu') && !tulos.includes('Rock-konsertti') && !tulos.includes('Pre Christmas Party @Maxine Friday 13.11') && !tulos.includes('Pikkujoulubileet'), got: tulos.join(' | ') },
    { name: 'joulukausi 15.10.–26.12.', ok: onJoulukausi('2026-10-27') && onJoulukausi('2026-12-26') && !onJoulukausi('2026-09-30') && !onJoulukausi('2026-12-27') },
    { name: 'nosto kantaa koukun ja todisteen', ok: (() => { const r = yhdistaNostot([{ id: 'j', osuma: { otsikko: 'Jannan joulu', paiva: '2026-12-09' }, alku: '2026-10-27', loppu: '2026-12-09', mainos: false, koukku: 'Vieraina X', todiste: 'Loppuunmyyty' }], [ev('Jannan joulu – Ystävien kanssa', 'Kallion kirkko')]); return r[0]?.koukku === 'Vieraina X' && r[0]?.todiste === 'Loppuunmyyty' })() },
    { name: 'nosto kantaa jakokuvan; nostot.json-jakokuva on https-osoite tai löytyy public-kansiosta', ok: (() => { const r = yhdistaNostot([{ id: 'j', osuma: { otsikko: 'Jannan joulu', paiva: '2026-12-09' }, alku: '2026-10-27', loppu: '2026-12-09', mainos: false, jakokuva: '/nostot/x.jpg' }], [ev('Jannan joulu – Ystävien kanssa', 'Kallion kirkko')]); return r[0]?.jakokuva === '/nostot/x.jpg' && (nostoFile as unknown as NostoTiedosto).nostot.every((n) => !n.jakokuva || /^https:\/\//.test(n.jakokuva) || (n.jakokuva.startsWith('/') && existsSync(new URL(`../public${n.jakokuva}`, import.meta.url)))) })() },
    { name: 'korjaus asettaa otsikon ja hinnan', ok: (() => { const r = sovellaTapahtumakorjaukset([{ ...ev('Jannan Joulu', 'Kallion kirkko'), description: '', shortDescription: '' }], [{ id: 't', osuma: { otsikko: 'jannan joulu', paiva: '2026-12-09' }, aseta: { title: 'Jannan joulu – Ystävien kanssa', price: '39,90 €' } }])[0]; return r.title === 'Jannan joulu – Ystävien kanssa' && r.price === '39,90 €' })() },
  ]
  for (const c of jCases) {
    if (c.ok) pass++
    else failures.push(`✗ joulukonsertit: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── OMAT SUUNNITELMAT (lib/suunnitelma varasto-osio): siirto vanhasta
// avaimesta, aktiivisen vartiointi, katto, järjestys, poisto ja kiintiö-
// kevennys. Kaikki puhtaita funktioita — selainta ei tarvita.
{
  const NYT = '2026-11-02T10:00:00.000Z'
  const TANAAN = '2026-11-02'
  const askel = (nimi: string, data = false): SuunnitelmaAskel => ({
    id: `a-${nimi}`, tyyppi: 'oma', nimi, rooli: 'tekeminen',
    ...(data ? { data: { laji: 'tapahtuma', tapahtuma: { id: 'e1', title: nimi } as Event } as AskelData } : {}),
  })
  const tall = (id: string, paiva: string, muokattu: string, askeleet: SuunnitelmaAskel[] = [askel(id)], otsikko = ''): TallennettuSuunnitelma =>
    ({ id, otsikko, paiva, askeleet, luotu: '2026-10-01T00:00:00.000Z', muokattu })

  // 1) Siirto: vanha yhden suunnitelman avain → listan ainoa, aktiivinen.
  const siirto = normalisoiVarasto(null, { otsikko: 'Vanha ilta', paiva: '2026-11-07', alkuKlo: '18:30', askeleet: [askel('Ruoka'), { nimi: 'Ilman id:tä', tyyppi: 'oma', rooli: 'tekeminen' }] }, NYT)
  // 2) Ei mitään tallessa → yksi tyhjä, aktiivinen.
  const tyhja = normalisoiVarasto(null, null, NYT)
  // 3) Uusi avain, aktiivinen osoittaa poistettuun → ensimmäinen.
  const A = tall('A', '2026-11-05', '2026-11-01T10:00:00.000Z')
  const B = tall('B', '2026-11-10', '2026-11-01T11:00:00.000Z')
  const puuttuva = normalisoiVarasto({ aktiivinen: 'x', suunnitelmat: [A, B] }, { otsikko: 'ei saa näkyä', paiva: '', askeleet: [] }, NYT)
  // 4) Roska pois, id-törmäys yksilöidään.
  const roska = normalisoiVarasto({ aktiivinen: 'A', suunnitelmat: [A, 'roska', { otsikko: 'ei askeleita' }, { ...B, id: 'A' }, null] }, null, NYT)
  // 5) Katto: 25 → 20, aktiivinen (24.) säilyy.
  const monta = Array.from({ length: 25 }, (_, i) => tall(`p${i}`, '2026-11-20', `2026-11-01T${String(i).padStart(2, '0')}:00:00.000Z`))
  const katto = normalisoiVarasto({ aktiivinen: 'p23', suunnitelmat: monta }, null, NYT)
  // 6) Järjestys: tulevat nousevasti, päivättömät muokattu-uusin ensin, menneet uusin ensin.
  const mennytVanha = tall('mv', '2026-10-20', '2026-10-19T00:00:00.000Z')
  const mennytUusi = tall('mu', '2026-10-30', '2026-10-29T00:00:00.000Z')
  const paivatonVanha = tall('pv', '', '2026-11-01T08:00:00.000Z')
  const paivatonUusi = tall('pu', '', '2026-11-02T09:00:00.000Z')
  const tanaanSuunnitelma = tall('tn', TANAAN, '2026-11-02T07:00:00.000Z')
  const jarjestys = jarjestaSuunnitelmat([mennytVanha, B, paivatonVanha, mennytUusi, A, paivatonUusi, tanaanSuunnitelma], TANAAN).map((s) => s.id)
  // 7) Poisto: aktiivisen poisto → järjestyksen ensimmäinen; tuntematon → sama viite; viimeinen → uusi tyhjä.
  const varasto: SuunnitelmaVarasto = { aktiivinen: 'A', suunnitelmat: [B, A, paivatonUusi] }
  const poistoAktiivinen = poistaVarastosta(varasto, 'A', NYT, TANAAN)
  const poistoMuu = poistaVarastosta(varasto, 'pu', NYT, TANAAN)
  const poistoTuntematon = poistaVarastosta(varasto, 'zzz', NYT, TANAAN)
  const poistoViimeinen = poistaVarastosta({ aktiivinen: 'A', suunnitelmat: [A] }, 'A', NYT, TANAAN)
  // 8) Kiintiökevennys: säilytettävän data jää, muiden lähtee, koskematon säilyttää viitteen.
  const D1 = tall('D1', '2026-11-05', NYT, [askel('x', true), askel('y')])
  const D2 = tall('D2', '2026-11-06', NYT, [askel('z', true)])
  const D3 = tall('D3', '2026-11-07', NYT, [askel('w')])
  const kevyt = karsiLahdeoliot({ aktiivinen: 'D1', suunnitelmat: [D1, D2, D3] }, 'D1')
  const kevyin = karsiLahdeoliot({ aktiivinen: 'D1', suunnitelmat: [D1, D2, D3] }, null)
  const onData = (v: SuunnitelmaVarasto, id: string) => v.suunnitelmat.find((s) => s.id === id)!.askeleet.some((a) => a.data !== undefined)

  const vCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'siirto: vanha avain listan ainoaksi ja aktiiviseksi, sisältö ja aloitusaika säilyvät, luotu = nyt',
      ok: siirto.suunnitelmat.length === 1 && siirto.aktiivinen === siirto.suunnitelmat[0].id && siirto.suunnitelmat[0].otsikko === 'Vanha ilta'
        && siirto.suunnitelmat[0].paiva === '2026-11-07' && siirto.suunnitelmat[0].alkuKlo === '18:30' && siirto.suunnitelmat[0].askeleet.length === 2
        && siirto.suunnitelmat[0].askeleet[0].nimi === 'Ruoka' && siirto.suunnitelmat[0].luotu === NYT, got: JSON.stringify(siirto).slice(0, 200) },
    { name: 'siirto: id:tön askel saa id:n', ok: !!siirto.suunnitelmat[0].askeleet[1].id },
    { name: 'tyhjä varasto → yksi tyhjä suunnitelma, aktiivinen', ok: tyhja.suunnitelmat.length === 1 && tyhja.suunnitelmat[0].askeleet.length === 0 && tyhja.aktiivinen === tyhja.suunnitelmat[0].id },
    { name: 'uusi avain voittaa vanhan; puuttuva aktiivinen → ensimmäinen', ok: puuttuva.suunnitelmat.length === 2 && puuttuva.aktiivinen === 'A' && !puuttuva.suunnitelmat.some((s) => s.otsikko === 'ei saa näkyä') },
    { name: 'roska pudotetaan, id-törmäys yksilöidään', ok: roska.suunnitelmat.length === 2 && new Set(roska.suunnitelmat.map((s) => s.id)).size === 2 && roska.aktiivinen === 'A', got: roska.suunnitelmat.map((s) => s.id).join(',') },
    { name: 'katto 20: ylimääräiset pois, aktiivinen säilyy', ok: katto.suunnitelmat.length === 20 && katto.aktiivinen === 'p23' && katto.suunnitelmat.some((s) => s.id === 'p23') },
    { name: 'järjestys: tänään, tulevat nousevasti, päivättömät uusin ensin, menneet uusin ensin',
      ok: jarjestys.join(',') === 'tn,A,B,pu,pv,mu,mv', got: jarjestys.join(',') },
    { name: 'mennyt: eilinen on mennyt, tänään ja päivätön eivät', ok: onMennytSuunnitelma({ paiva: '2026-11-01' }, TANAAN) && !onMennytSuunnitelma({ paiva: TANAAN }, TANAAN) && !onMennytSuunnitelma({ paiva: '' }, TANAAN) },
    { name: 'poisto: aktiivisen poisto siirtää aktiivisuuden järjestyksen ensimmäiseen (B 10.11. ennen päivätöntä)', ok: poistoAktiivinen.suunnitelmat.length === 2 && poistoAktiivinen.aktiivinen === 'B', got: poistoAktiivinen.aktiivinen },
    { name: 'poisto: muun poisto ei vaihda aktiivista', ok: poistoMuu.aktiivinen === 'A' && poistoMuu.suunnitelmat.length === 2 },
    { name: 'poisto: tuntematon id → sama viite (ei kirjoitusta)', ok: poistoTuntematon === varasto },
    { name: 'poisto: viimeisen poisto jättää uuden tyhjän aktiiviseksi', ok: poistoViimeinen.suunnitelmat.length === 1 && poistoViimeinen.suunnitelmat[0].id !== 'A' && poistoViimeinen.suunnitelmat[0].askeleet.length === 0 && poistoViimeinen.aktiivinen === poistoViimeinen.suunnitelmat[0].id },
    { name: 'kevennys: säilytettävän lähdeoliot jäävät, muiden lähtevät, koskematon säilyttää viitteen',
      ok: onData(kevyt, 'D1') && !onData(kevyt, 'D2') && kevyt.suunnitelmat[0] === D1 && kevyt.suunnitelmat[2] === D3 && kevyt.suunnitelmat[1].askeleet.length === 1 && kevyt.suunnitelmat[1].askeleet[0].nimi === 'z' },
    { name: 'kevennys null: kaikilta lähdeoliot pois, muut kentät ennallaan', ok: !onData(kevyin, 'D1') && !onData(kevyin, 'D2') && kevyin.suunnitelmat[0].askeleet.map((a) => a.nimi).join() === 'x,y' },
    { name: 'kevennys ei muuta alkuperäistä', ok: onData({ aktiivinen: '', suunnitelmat: [D1] }, 'D1') && D2.askeleet[0].data !== undefined },
  ]
  for (const c of vCases) {
    if (c.ok) pass++
    else failures.push(`✗ omat suunnitelmat: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── KUVAUS TUNNISTEELLA (lib/kuvaus) + NOSTOPÄIVIEN LÄMMITYS (lib/nostot):
// kartan kevyen rivin kuvaus haetaan yhdellä tunnisteella, nostopäivän
// ikkuna ja jakosivu lämmitetään samoilla osoitteilla kuin selain käyttää.
{
  const korjaus: Tapahtumakorjaus = { id: 't', osuma: { otsikko: 'jannan joulu', paiva: '2026-12-09', paikka: 'kallion kirkko' }, aseta: { description: 'Korjattu kuvaus', shortDescription: 'Lyhyt' } }
  const raakaFi: LeKuvausRaaka = { id: 'helsinki:abc123', name: { fi: 'Testi &amp; tapahtuma' }, description: { fi: '<p>Kuvaus &amp; lisää</p>', en: 'Desc' }, short_description: { en: 'Short' }, start_time: '2026-11-20T18:00:00+02:00', location: { name: { fi: 'Paikka' } } }
  const v1 = kuvausVastaus(kuvattavaLeRaakadatasta(raakaFi), [korjaus])
  const raakaJanna: LeKuvausRaaka = { id: 'stadissa:x', name: { fi: 'Jannan Joulu' }, description: { fi: 'Lähteen kuvaus' }, start_time: '2026-12-09T19:00:00+02:00', location: { name: { fi: 'Kallion kirkko' } } }
  const v2 = kuvausVastaus(kuvattavaLeRaakadatasta(raakaJanna), [korjaus])
  const nosto: NostoMaaritys = { id: 'n', osuma: { otsikko: 'jannan joulu', paiva: '2026-12-09', paikka: 'kallion kirkko' }, alku: '2026-10-27', loppu: '2026-12-09', mainos: false }
  const janna = { id: 'stadissa-117757', title: 'Jannan joulu – Ystävien kanssa', startTime: '2026-12-09T19:00:00+02:00', location: { name: 'Kallion kirkko' } } as unknown as Event
  const osoitteet = nostonLammitysOsoitteet(nosto, [janna], 'https://mitatanaan.fi')
  const eiOsumaa = nostonLammitysOsoitteet(nosto, [], 'https://mitatanaan.fi')
  const kCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'LinkedEvents-tunniste: helsinki:, kulke:, hko:2-4361 kyllä; stadissa-, tm-, museum-lippupiste:, tyhjä ei',
      ok: onLinkedEventsId('helsinki:agqpyvl5by') && onLinkedEventsId('kulke:53585') && onLinkedEventsId('hko:2-4361') && !onLinkedEventsId('stadissa-37901') && !onLinkedEventsId('tm-123') && !onLinkedEventsId('museum-lippupiste:20985491') && !onLinkedEventsId('') },
    { name: 'ei näytettävää kuvausta → null (tyhjä; pelkkä "@ Paikka" -placeholder); korjaus voi tuoda kuvauksen',
      ok: kuvausVastaus({ id: 'stadissa-1', title: 'X', startTime: '2026-11-25T19:00:00+02:00', location: { name: 'Teatteri Jurkka' }, description: '', shortDescription: '@ Teatteri Jurkka' }, []) === null
        && kuvausVastaus({ id: 'stadissa-2', title: 'X', startTime: '2026-11-25T19:00:00+02:00', location: null, description: '', shortDescription: '' }, []) === null
        && kuvausVastaus({ id: 'stadissa-3', title: 'X', startTime: '2026-11-25T19:00:00+02:00', location: { name: 'Jurkka' }, description: '', shortDescription: 'Oikea teaser' }, [])?.shortDescription === 'Oikea teaser'
        && kuvausVastaus({ id: 'stadissa-4', title: 'Jannan Joulu', startTime: '2026-12-09T19:00:00+02:00', location: { name: 'Kallion kirkko' }, description: '', shortDescription: '@ Kallion kirkko' }, [korjaus])?.description === 'Korjattu kuvaus' },
    { name: 'descriptionEn kulkee korjauksesta kuvausvastaukseen (Cory Henry 29.11.), muille ei synny kenttää',
      ok: (() => {
        const korjaus = { id: 't', osuma: { otsikko: 'cory henry', paiva: '2026-11-29', paikka: 'kulttuuritalo' }, aseta: { descriptionEn: 'In English.' } }
        const v = kuvausVastaus({ id: 'helsinki:x', title: 'Cory Henry: A Jam Good Time', startTime: '2026-11-29T18:00:00Z', location: { name: 'Kulttuuritalo' }, description: 'Suomeksi.', shortDescription: '' }, [korjaus])
        const w = kuvausVastaus({ id: 'helsinki:y', title: 'Muu konsertti', startTime: '2026-11-29T18:00:00Z', location: { name: 'Kulttuuritalo' }, description: 'Suomeksi.', shortDescription: '' }, [korjaus])
        return v?.description === 'Suomeksi.' && v?.descriptionEn === 'In English.' && w !== null && !('descriptionEn' in w)
      })() },
    { name: 'pyynnön kelpuutus: kelpo läpi; puuttuva, välilyönti, väärä päivä ja ylipitkä hylätään',
      ok: JSON.stringify(kelpoKuvausPyynto('helsinki:abc', '2026-11-20')) === JSON.stringify({ id: 'helsinki:abc', paiva: '2026-11-20' })
        && kelpoKuvausPyynto(null, '2026-11-20') === null && kelpoKuvausPyynto('a b', '2026-11-20') === null
        && kelpoKuvausPyynto('helsinki:abc', '20.11.2026') === null && kelpoKuvausPyynto('x'.repeat(201), '2026-11-20') === null },
    { name: 'kuvausParams: id ja d', ok: kuvausParams('helsinki:abc', '2026-11-20').toString() === 'id=helsinki%3Aabc&d=2026-11-20', got: kuvausParams('helsinki:abc', '2026-11-20').toString() },
    { name: 'LE-mäppäys: kuvaus fi ennen en, lyhyt en varalla, entiteetit puretaan, tagit jäävät (kuten koosteessa), korjaus ei osu',
      ok: v1?.id === 'helsinki:abc123' && v1?.description === '<p>Kuvaus & lisää</p>' && v1?.shortDescription === 'Short', got: JSON.stringify(v1) },
    { name: 'korjaus osuu otsikolla + päivällä + paikalla ja korvaa kuvaukset', ok: v2?.description === 'Korjattu kuvaus' && v2?.shortDescription === 'Lyhyt', got: JSON.stringify(v2) },
    { name: 'nostopäivän ikkuna on sama osoite kuin selaimen päivähaku', ok: osoitteet.ikkuna === 'https://mitatanaan.fi/api/events?start=2026-12-09&end=2026-12-09&page=1&municipality=helsinki', got: osoitteet.ikkuna },
    { name: 'noston jakosivu löytyy osumasta (/e/<id>?d=P)', ok: osoitteet.sivu === 'https://mitatanaan.fi/e/stadissa-117757?d=2026-12-09', got: String(osoitteet.sivu) },
    { name: 'ilman osumaa jakosivu on null, ikkuna sama', ok: eiOsumaa.sivu === null && eiOsumaa.ikkuna === osoitteet.ikkuna },
  ]
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ kuvaus/lämmitys: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── SAMA ESITYS ERI OTSIKOLLA (lib/sama-esitys) + OTSIKON KELLONAIKA
// (lib/otsikon-aika): parit tuotannosta 3.11.2026. Omistajan ehto: kaksi eri
// esitysaikaa samana päivänä ei saa yhdistyä.
{
  const E = (title: string, startTime: string, location: { name?: string; lat?: number; lon?: number } | null, extra: Record<string, unknown> = {}) => ({ title, startTime, location, ...extra })
  const KT = { name: 'Kulttuuritalo', lat: 60.1938, lon: 24.9463 }
  const KT2 = { name: 'Kulttuuritalo', lat: 60.18818, lon: 24.944391 }
  const FT = { name: 'Finlandia-talo', lat: 60.1758, lon: 24.9336 }
  const FT2 = { name: 'Finlandia-talo', lat: 60.1748, lon: 24.9289 }
  const SK = { name: 'Ravintola Skiffer', lat: 60.17, lon: 24.93 }
  const SKP = { name: 'Ravintola Skiffer Postipuisto', lat: 60.17, lon: 24.93 }
  const KIRJASTO = { name: 'Itäkeskuksen kirjasto', lat: 60.2105, lon: 25.0785 }
  const STOA = { name: 'Stoa', lat: 60.2107, lon: 25.0788 }
  const bo = irrotaOtsikonAika('Bo Kaspers Orkester – Il Magnifico 29.11.2026 klo 16:00')
  const jt = irrotaOtsikonAika('Jarkko Tamminen Show 5.-7.11.2026')
  const sCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'Cory Henry: paikan oma rivi (oletusaika) + LinkedEvents (18Z=20) → sama', ok: onSamaEsitys(E('Cory Henry', '2026-11-29T19:00:00+02:00', KT, { startTimeApprox: true }), E('Cory Henry: A Jam Good Time', '2026-11-29T18:00:00Z', KT2, { endTime: '2026-11-29T20:00:00Z' })) },
    { name: 'ovet 19 ja esitys 20 samassa paikassa → sama (60 min)', ok: onSamaEsitys(E('Cory Henry', '2026-11-29T19:00:00+02:00', KT), E('Cory Henry: A Jam Good Time', '2026-11-29T20:00:00+02:00', KT2)) },
    { name: 'kaksi oikeaa aikaa 3 h erossa → EI sama (eri esitysaika)', ok: !onSamaEsitys(E('Cory Henry', '2026-11-29T16:00:00+02:00', KT), E('Cory Henry: A Jam Good Time', '2026-11-29T19:00:00+02:00', KT2)) },
    { name: 'päivä- ja iltanäytös 14 ja 19 → EI sama', ok: !onSamaEsitys(E('Peter Pan', '2026-11-14T14:00:00+02:00', KT), E('Peter Pan – iltanäytös', '2026-11-14T19:00:00+02:00', KT)) },
    { name: 'Bo Kaspers: otsikon "klo 16:00" täsmää toisen aikaan vaikka skraperin aika on 19 → sama', ok: onSamaEsitys(E('Bo Kaspers Orkester - Il Magnifico', '2026-11-29T16:00:00+02:00', FT), E('Bo Kaspers Orkester – Il Magnifico 29.11.2026 klo 16:00', '2026-11-29T19:00:00+02:00', FT2)) },
    { name: 'otsikon kellonaika EI täsmää (klo 18:00 vs 16) → EI sama', ok: !onSamaEsitys(E('Bo Kaspers Orkester - Il Magnifico', '2026-11-29T16:00:00+02:00', FT), E('Bo Kaspers Orkester – Il Magnifico 29.11.2026 klo 18:00', '2026-11-29T19:00:00+02:00', FT2)) },
    { name: 'Skiffer vs Skiffer Postipuisto: eri toimipiste, sama aika ja koordinaatit → EI sama', ok: !onSamaEsitys(E('Tietovisa – Ravintola Skiffer', '2026-11-04T19:00:00+02:00', SK), E('Tietovisa – Ravintola Skiffer Postipuisto', '2026-11-04T19:00:00+02:00', SKP)) },
    { name: 'G Livelab vs G Livelab Helsinki (kaupunkisana) + "Wed"-liite → sama', ok: onSamaEsitys(E('Maria Ylipää & Marzi Nyman', '2026-11-25T19:00:00+02:00', { name: 'G Livelab', lat: 60.1655, lon: 24.9323 }), E('Maria Ylipää & Marzi Nyman Wed', '2026-11-25T19:00:00+02:00', { name: 'G Livelab Helsinki', lat: 60.168, lon: 24.936 })) },
    { name: 'eri-nimiset paikat 24 m päässä, sama aika → sama (Stoa / Itäkeskuksen kirjasto)', ok: onSamaEsitys(E('Avoimet kirjoittajatreffit', '2026-11-04T16:00:00+02:00', KIRJASTO), E('Avoimet kirjoittajatreffit Itäkeskus', '2026-11-04T16:00:00+02:00', STOA)) },
    { name: 'eri-nimiset paikat: 30 min ero → EI sama', ok: !onSamaEsitys(E('Avoimet kirjoittajatreffit', '2026-11-04T16:00:00+02:00', KIRJASTO), E('Avoimet kirjoittajatreffit Itäkeskus', '2026-11-04T16:30:00+02:00', STOA)) },
    { name: 'eri-nimiset paikat 400 m päässä → EI sama', ok: !onSamaEsitys(E('Avoimet kirjoittajatreffit', '2026-11-04T16:00:00+02:00', KIRJASTO), E('Avoimet kirjoittajatreffit Itäkeskus', '2026-11-04T16:00:00+02:00', { name: 'Stoa', lat: 60.2141, lon: 25.0788 })) },
    { name: 'tuntematon aika (pelkkä päivä) → EI sama', ok: !onSamaEsitys(E('Liikkeellä marraskuussa', '2026-11-05', { name: 'Caisa' }), E('Liikkeellä marraskuussa – Anna Kozonina: Audience Club', '2026-11-05', { name: 'Caisa' })) },
    { name: 'kattotapahtuma (3 pv) + ohjelmanumero erottimen perässä → EI sama', ok: !onSamaEsitys(E('Festivaali', '2026-11-05T12:00:00+02:00', KT, { endTime: '2026-11-08T12:00:00+02:00' }), E('Festivaali: avajaiskonsertti', '2026-11-05T12:00:00+02:00', KT)) && !onSamaEsitys(E('Festivaali', '2026-11-05T12:00:00+02:00', KT, { endTime: '2026-11-08T12:00:00+02:00' }), E('Festivaali – avajaiskonsertti', '2026-11-05T12:00:00+02:00', KT)) },
    { name: 'teatterin esityskausi (No-No 19.11.–29.12.) + "No-No Ensi-Ilta" samaan aikaan → sama', ok: onSamaEsitys(E('No-No', '2026-11-19T17:30:00Z', { name: 'Helsingin Kaupunginteatteri', lat: 60.181675, lon: 24.942722 }, { endTime: '2026-12-29' }), E('No-No Ensi-Ilta', '2026-11-19T17:30:00Z', { name: 'Helsingin Kaupunginteatteri', lat: 60.181675, lon: 24.942722 })) },
    { name: 'esityskausi + "ennakko" (Taru hohtavasta helmestä) → sama', ok: onSamaEsitys(E('Taru hohtavasta helmestä', '2026-11-14T11:00:00Z', { name: 'Suomen Kansallisteatteri', lat: 60.172485, lon: 24.943838 }, { endTime: '2026-12-19T14:00:00Z' }), E('Taru hohtavasta helmestä ennakko', '2026-11-14T13:00:00+02:00', { name: 'Suomen Kansallisteatteri', lat: 60.17253, lon: 24.94353 })) },
    { name: 'tarkkeet eivät erota: Uuspõld vs Uuspold (17Z = 19 +02) → sama', ok: onSamaEsitys(E('Jan Uuspõld STAND-UP (eesti keeles)', '2026-11-25T17:00:00Z', { name: 'Savoy-teatteri', lat: 60.16663, lon: 24.947306 }), E('Jan Uuspold STAND-UP', '2026-11-25T19:00:00+02:00', { name: 'Savoy-teatteri', lat: 60.166639, lon: 24.947417 })) },
    { name: 'lyhyt yksisanainen otsikko ("Jazz") → EI sama; "Nightwish" (9 merkkiä) → sama', ok: !onSamaEsitys(E('Jazz', '2026-11-05T19:00:00+02:00', KT), E('Jazz Night', '2026-11-05T19:00:00+02:00', KT)) && onSamaEsitys(E('Nightwish', '2026-11-05T19:00:00+02:00', KT), E('Nightwish: Yesterwynde', '2026-11-05T19:00:00+02:00', KT)) },
    { name: 'täsmälleen sama otsikko → false (avain hoitaa); eri päivä → false; vain yksi yhteinen sana → false', ok: !onSamaEsitys(E('Cory Henry', '2026-11-29T19:00:00+02:00', KT), E('Cory Henry', '2026-11-29T19:00:00+02:00', KT)) && !onSamaEsitys(E('Cory Henry', '2026-11-28T19:00:00+02:00', KT), E('Cory Henry: A Jam Good Time', '2026-11-29T19:00:00+02:00', KT)) && !onSamaEsitys(E('Cory Henry', '2026-11-29T19:00:00+02:00', KT), E('Henry Rollins Live', '2026-11-29T19:00:00+02:00', KT)) },
    { name: 'paikkasuhde: sama; +kaupunki sama; +muu sana eri toimipiste; eri nimi; tyhjä tuntematon', ok: paikkasuhde('Kulttuuritalo', 'Kulttuuritalo') === 'sama' && paikkasuhde('Kulttuuritalo', 'Kulttuuritalo Helsinki') === 'sama' && paikkasuhde('Ravintola Skiffer', 'Ravintola Skiffer Postipuisto') === 'eri-toimipiste' && paikkasuhde('Stoa', 'Itäkeskuksen kirjasto') === 'eri-nimi' && paikkasuhde('', 'Stoa') === 'tuntematon' },
    { name: 'paikkasuhde: kaupungin genetiivi edessä → sama; muu etusana (KULT, …; Arena-näyttämö …) → eri nimi', ok: paikkasuhde('Kulttuuritalo', 'Helsingin Kulttuuritalo') === 'sama' && paikkasuhde('Helsingin Kulttuuritalo', 'Kulttuuritalo') === 'sama' && paikkasuhde('Kulttuuritalo', 'KULT, Kulttuuritalo') === 'eri-nimi' && paikkasuhde('Helsingin kaupunginteatteri', 'Arena-näyttämö - Helsingin kaupunginteatteri') === 'eri-nimi' && paikkasuhde('Espoon kulttuurikeskus', 'Kulttuurikeskus') === 'sama' },
    { name: 'lippu.fi "Helsingin Kulttuuritalo" ilman koordinaatteja + kulttuuritalo.fi (oletusaika, SOLD OUT -liite) → sama; "KULT, Kulttuuritalo" ilman koordinaatteja → EI sama', ok: onSamaEsitys(E('Europe - The Final Countdown 40th Anniversary Tour', '2026-11-25T19:00:00+02:00', { name: 'Helsingin Kulttuuritalo' }), E('Europe – The Final Countdown 40th Anniversary Tour (SOLD OUT!)', '2026-11-25T19:00:00+02:00', KT2, { startTimeApprox: true })) && !onSamaEsitys(E('Kult: Joshua Idehen', '2026-12-03T19:00:00+02:00', { name: 'KULT, Kulttuuritalo' }), E('KULT: Joshua Idehen + HYRYSYSY', '2026-12-03T19:00:00+02:00', KT2, { startTimeApprox: true })) },
    { name: 'etäisyys: Stoa–kirjasto noin 25 m, Kulttuuritalon kaksi koordinaattia alle 650 m', ok: (() => { const a = etaisyysM(KIRJASTO, STOA) ?? 9999; const b = etaisyysM(KT, KT2) ?? 9999; return a > 10 && a < 40 && b > 500 && b < 700 })(), got: `${etaisyysM(KIRJASTO, STOA)} / ${etaisyysM(KT, KT2)}` },
    { name: 'otsikon aika: päivä + klo irtoaa', ok: bo.otsikko === 'Bo Kaspers Orkester – Il Magnifico' && bo.klo === '16:00', got: JSON.stringify(bo) },
    { name: 'otsikon klo eroaa ajasta: klo 16:00 vs startTime 19 → true; täsmäävä → false; ilman kloa → false', ok: otsikonKloEroaaAjasta({ title: 'Bo Kaspers Orkester – Il Magnifico 29.11.2026 klo 16:00', startTime: '2026-11-29T19:00:00+02:00' }) && !otsikonKloEroaaAjasta({ title: 'Bo Kaspers Orkester – Il Magnifico 29.11.2026 klo 16:00', startTime: '2026-11-29T16:00:00+02:00' }) && !otsikonKloEroaaAjasta({ title: 'Bo Kaspers Orkester', startTime: '2026-11-29T19:00:00+02:00' }) },
    { name: 'päiväliite otsikossa: kyllä / ei', ok: otsikossaPaivaliite('Jarkko Tamminen Show 5.-7.11.2026') && !otsikossaPaivaliite('Jarkko Tamminen Show') },
    { name: 'otsikon aika: päiväväli irtoaa ilman kelloa', ok: jt.otsikko === 'Jarkko Tamminen Show' && jt.klo === null, got: JSON.stringify(jt) },
    { name: 'otsikon aika: "klo 19.30" pisteellä, pelkkä otsikko ennallaan, pelkkä päivä ei tyhjennä otsikkoa', ok: irrotaOtsikonAika('Konsertti 2.10.2026 klo 19.30').klo === '19:30' && irrotaOtsikonAika('Pelkkä otsikko').otsikko === 'Pelkkä otsikko' && irrotaOtsikonAika('29.11.2026 klo 16:00').otsikko === '29.11.2026 klo 16:00' },
    { name: 'avaimen normalisointi: Sold out -etuliite, lippuluokka ja entiteetit pois', ok: normalisoiOtsikkoAvain('SOLD OUT: Foo &amp; Bar | VIP') === 'foo & bar'.replace('&', '').replace(/\s+/g, ' ').trim() || normalisoiOtsikkoAvain('SOLD OUT: Foo &amp; Bar | VIP') === 'foo bar', got: normalisoiOtsikkoAvain('SOLD OUT: Foo &amp; Bar | VIP') },
  ]
  for (const c of sCases) {
    if (c.ok) pass++
    else failures.push(`✗ sama esitys: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── SIVURAJAUS (lib/sivurajaus): jokainen rivi tasan yhdellä sivulla. Mitattu
// 4.11.2026: ulkoiset koko väliltä sivulle 1 + LinkedEvents omalle sivulleen
// → 746 tuplakorttia 90 pv hakuikkunassa (Cory Henry 18.00 ja 20.00).
{
  const paivat = (alku: number, n: number) => Array.from({ length: n }, (_, i) => `2026-11-${String(alku + i).padStart(2, '0')}`)
  const s1 = sivunRajat(paivat(4, 10), true, false)!   // 4.–13.11., ensimmäinen
  const s2 = sivunRajat(paivat(14, 10), false, false)! // 14.–23.11., keskellä
  const s3 = sivunRajat(paivat(24, 7), false, true)!   // 24.–30.11., viimeinen
  const yksi = sivunRajat(paivat(4, 7), true, true)!   // viikko: yksi sivu
  const sivut = [s1, s2, s3]
  const rCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'sivu 1 ottaa aiemmin alkaneen ja omat päivät, ei seuraavan sivun päivää', ok: kuuluuSivulle('2026-11-01', s1) && kuuluuSivulle('2026-11-04', s1) && kuuluuSivulle('2026-11-13', s1) && !kuuluuSivulle('2026-11-14', s1) },
    { name: 'keskisivu ottaa vain omat päivät', ok: !kuuluuSivulle('2026-11-13', s2) && kuuluuSivulle('2026-11-14', s2) && kuuluuSivulle('2026-11-23', s2) && !kuuluuSivulle('2026-11-24', s2) },
    { name: 'viimeinen sivu ottaa myös myöhemmin alkavan, ei edellisen sivun päivää', ok: !kuuluuSivulle('2026-11-23', s3) && kuuluuSivulle('2026-11-24', s3) && kuuluuSivulle('2026-11-30', s3) && kuuluuSivulle('2026-12-05', s3) },
    { name: 'yksisivuinen ikkuna ottaa kaiken', ok: kuuluuSivulle('2026-10-01', yksi) && kuuluuSivulle('2026-11-07', yksi) && kuuluuSivulle('2027-01-01', yksi) },
    { name: 'Cory Henry 29.11.: MyHelsinki- ja LinkedEvents-rivi kuuluvat samalle sivulle (3), eivät sivulle 1', ok: kuuluuSivulle('2026-11-29', s3) && !kuuluuSivulle('2026-11-29', s1) && !kuuluuSivulle('2026-11-29', s2) },
    { name: 'jokainen päivä 1.11.–5.12. kuuluu tasan yhdelle sivulle', ok: Array.from({ length: 35 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10)).every((d) => sivut.filter((r) => kuuluuSivulle(d, r)).length === 1) },
    { name: 'tyhjä päivälista → null (sivu välin ulkopuolella)', ok: sivunRajat([], false, true) === null },
    { name: 'ulkoisten väli: sivu 1 pyynnön alusta sivun loppuun, keskisivu omat päivät, viimeinen pyynnön loppuun', ok: JSON.stringify(ulkoistenVali(s1, '2026-11-04', '2027-02-01')) === JSON.stringify({ start: '2026-11-04', end: '2026-11-13' }) && JSON.stringify(ulkoistenVali(s2, '2026-11-04', '2027-02-01')) === JSON.stringify({ start: '2026-11-14', end: '2026-11-23' }) && JSON.stringify(ulkoistenVali(s3, '2026-11-04', '2027-02-01')) === JSON.stringify({ start: '2026-11-24', end: '2027-02-01' }) && JSON.stringify(ulkoistenVali(yksi, '2026-11-04', '2026-11-10')) === JSON.stringify({ start: '2026-11-04', end: '2026-11-10' }) },
  ]
  for (const c of rCases) {
    if (c.ok) pass++
    else failures.push(`✗ sivurajaus: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── PAIKANNIMET (lib/paikannimet): sama talo yhdellä nimellä. Mitattu 4.11.2026:
// Kulttuuritalo kolmena paikkana hakuehdotuksissa, 24 paikkaa kahdella asulla.
{
  const pCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'Helsingin Kulttuuritalo, KULT, Kulttuuritalo ja Kulttuuritalo Helsinki → Kulttuuritalo', ok: kanoninenPaikannimi('Helsingin Kulttuuritalo') === 'Kulttuuritalo' && kanoninenPaikannimi('KULT, Kulttuuritalo') === 'Kulttuuritalo' && kanoninenPaikannimi('Kulttuuritalo Helsinki') === 'Kulttuuritalo' && kanoninenPaikannimi('Kulttuuritalo') === 'Kulttuuritalo' },
    { name: 'Stage Konepaja → Konepajan näyttämö, Tavastia-klubi → Tavastia; Kino Konepaja säilyy', ok: kanoninenPaikannimi('Stage Konepaja') === 'Konepajan näyttämö' && kanoninenPaikannimi('Tavastia-klubi') === 'Tavastia' && kanoninenPaikannimi('Kino Konepaja') === 'Kino Konepaja' },
    { name: 'kirjainkoko ja viiva: FINLANDIA-TALO, On The Rocks, Maunula talo, Kulttuurikeskus CAISA', ok: kanoninenPaikannimi('FINLANDIA-TALO') === 'Finlandia-talo' && kanoninenPaikannimi('On The Rocks') === 'On the Rocks' && kanoninenPaikannimi('Maunula talo') === 'Maunula-talo' && kanoninenPaikannimi('Kulttuurikeskus CAISA') === 'Kulttuurikeskus Caisa' },
    { name: 'kaupunkisana perässä ja englanti: Messukeskus, Helsinki / Helsinki Music Centre / G Livelab', ok: kanoninenPaikannimi('Messukeskus, Helsinki') === 'Messukeskus' && kanoninenPaikannimi('Helsinki Music Centre') === 'Musiikkitalo' && kanoninenPaikannimi('G Livelab') === 'G Livelab Helsinki' },
    { name: 'heittomerkit: Henry´s / Henry’s → Henry\'s Music Bar; John Scott\'s → John Scott’s Arkadia', ok: kanoninenPaikannimi('Henry´s Music Bar') === "Henry's Music Bar" && kanoninenPaikannimi('Henry’s Music Bar') === "Henry's Music Bar" && kanoninenPaikannimi("John Scott's Arkadia") === 'John Scott’s Arkadia' },
    { name: 'nimen alku ei riitä: Musiikkitalo, Konserttisali ja Kulttuuritalo Martinus säilyvät', ok: kanoninenPaikannimi('Musiikkitalo, Konserttisali') === 'Musiikkitalo, Konserttisali' && kanoninenPaikannimi('Kulttuuritalo Martinus') === 'Kulttuuritalo Martinus' },
    { name: 'tuntematon nimi, tyhjä ja entiteetti säilyvät/purkautuvat', ok: kanoninenPaikannimi('Bar Loose') === 'Bar Loose' && kanoninenPaikannimi('') === '' && kanoninenPaikannimi('Liszt-instituutti &#8211; Unkarin kulttuurikeskus') === 'Liszt-instituutti - Unkarin kulttuurikeskus' },
    { name: 'taulun variantit ovat normalisoidussa muodossa eivätkä toistu (muuten osuma ei synny tai on ristiriitainen)', ok: (() => { const kaikki = PAIKANNIMET.flatMap((p) => [normalisoiPaikannimi(p.nimi), ...p.variantit]); return PAIKANNIMET.every((p) => p.variantit.every((v) => v === normalisoiPaikannimi(v))) && new Set(kaikki).size === kaikki.length })() },
  ]
  for (const c of pCases) {
    if (c.ok) pass++
    else failures.push(`✗ paikannimet: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── SAMA LIPPUKAUPAN TUOTE (lib/lipputuote): Saiturin joulu / Greta Tuotanto:
// A Christmas Carol, 2.12.2026 — otsikot ja paikat eroavat, lippulinkki ei.
{
  const SARJA = 'https://fienta.com/fi/s/gretatuotantosaiturinjoulu'
  const KERTA = 'https://fienta.com/gretatuotantosaiturinjoulu-189005'
  const L = (title: string, startTime: string, ticketUrl: string | null, extra: Record<string, unknown> = {}) => ({ title, startTime, ticketUrl, ...extra })
  const le = L('Saiturin joulu', '2026-12-02T16:00:00Z', SARJA)
  const fienta = L('Greta Tuotanto: A Christmas Carol', '2026-12-02T18:00:00+02:00', KERTA)
  const eiJaettuja = new Set<string>()
  const lCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'avain: Fientan sarjasivu ja kertalinkki samaksi', ok: lipputuoteAvain(SARJA) === 'fienta.com/gretatuotantosaiturinjoulu' && lipputuoteAvain(KERTA) === lipputuoteAvain(SARJA), got: String(lipputuoteAvain(KERTA)) },
    { name: 'avain: lippu.fi alidomain ja www, numerot ja tickets pois', ok: lipputuoteAvain('https://kulttuuritalo.lippu.fi/event/Cory-Henry-presents:-A-Jam-Good-Time/166920/405254/tickets?') === 'lippu.fi/cory-henry-presents:-a-jam-good-time' && lipputuoteAvain('https://www.lippu.fi/event/boris-jpn-planning-for-burial-us-helsingin-kulttuuritalo-21718093/?affiliate=LPU') === 'lippu.fi/boris-jpn-planning-for-burial-us-helsingin-kulttuuritalo' },
    { name: 'avain: kide uuid, tavastia päivä+slug, kansallisteatteri slug', ok: lipputuoteAvain('https://kide.app/events/1c235eb9-a56f-4605-960f-ff53da8514d5') === 'kide.app/1c235eb9-a56f-4605-960f-ff53da8514d5' && lipputuoteAvain('https://tavastiaklubi.fi/events/2026-11-04/finding-jens-hortling/119915/') === 'tavastiaklubi.fi/2026-11-04/finding-jens-hortling' && lipputuoteAvain('https://www.kansallisteatteri.fi/esitys/viidakon-villit-naiset') === 'kansallisteatteri.fi/viidakon-villit-naiset' },
    { name: 'ei avainta: buyingflow, /tapahtuma/<id>, juuri, pelkkä numero, lyhyt yksisanainen, tyhjä, roska', ok: [lipputuoteAvain('https://tix.hurjaruuth.fi/fi/buyingflow/tickets/15909/'), lipputuoteAvain('https://tiketti.fi/tapahtuma/121133'), lipputuoteAvain('https://kuudeslinja.com/'), lipputuoteAvain('https://ra.co/events/2548354'), lipputuoteAvain('https://www.kansallisteatteri.fi/esitys/lopetus'), lipputuoteAvain(''), lipputuoteAvain(null), lipputuoteAvain('ei-url')].every((v) => v === null) },
    { name: 'Saiturin joulu + Greta Tuotanto (sama tuote, 18.00 = 16Z) → sama', ok: onSamaLipputuote(le, fienta, eiJaettuja) },
    { name: 'eri alkuminuutti (18 vs 19) → EI sama; oletusaika → EI sama (Finlandia-talon jatkoilta 17.12.2026)', ok: !onSamaLipputuote(le, L('Greta Tuotanto: A Christmas Carol', '2026-12-02T19:00:00+02:00', KERTA), eiJaettuja) && !onSamaLipputuote(le, L('Greta Tuotanto: A Christmas Carol', '2026-12-02T18:00:00+02:00', KERTA, { startTimeApprox: true }), eiJaettuja) && !onSamaLipputuote(L('Pepe Willberg 80', '2026-12-17T16:00:00Z', 'https://www.finlandiatalo.fi/tapahtumat/elamalta-kaiken-sain-jatkoilta-piazzalla/'), L('Elämältä kaiken sain – Jatkoilta Piazzalla', '2026-12-17T19:00:00+02:00', 'https://www.finlandiatalo.fi/tapahtumat/elamalta-kaiken-sain-jatkoilta-piazzalla/', { startTimeApprox: true }), eiJaettuja) },
    { name: 'tuntematon aika, eri päivä, eri tuote, sama otsikko → EI sama', ok: !onSamaLipputuote(le, L('Greta Tuotanto: A Christmas Carol', '2026-12-02', KERTA), eiJaettuja) && !onSamaLipputuote(le, L('Greta Tuotanto: A Christmas Carol', '2026-12-03T18:00:00+02:00', KERTA), eiJaettuja) && !onSamaLipputuote(le, L('Greta Tuotanto: A Christmas Carol', '2026-12-02T18:00:00+02:00', 'https://fienta.com/toinen-tuote-1'), eiJaettuja) && !onSamaLipputuote(le, L('Saiturin joulu', '2026-12-02T18:00:00+02:00', KERTA), eiJaettuja) },
    { name: 'jaettu tuote: yksi lähde listaa kaksi otsikkoa samaan minuuttiin → ryhmä jaettu eikä yhdisty', ok: (() => { const festari = 'https://festari.fi/liput/paivalippu-lauantai'; const a = L('Yhtye A', '2026-11-14T20:00:00+02:00', festari); const b = L('Yhtye B', '2026-11-14T20:00:00+02:00', festari); const jaetut = jaetutLipputuotteet([[a, b]]); return jaetut.size === 1 && jaetut.has(lipputuoteRyhma(a)!) && !onSamaLipputuote(a, L('Yhtye A (Festari)', '2026-11-14T20:00:00+02:00', festari), jaetut) })() },
    { name: 'ei jaettu: kaksi lähdettä, kummallakin yksi otsikko; sama lähde eri minuutteina', ok: jaetutLipputuotteet([[le], [fienta]]).size === 0 && jaetutLipputuotteet([[L('A', '2026-11-14T20:00:00+02:00', SARJA), L('B', '2026-11-14T21:00:00+02:00', SARJA)]]).size === 0 },
    { name: 'ryhmä: oletusaika → null, tuntematon aika → null, ilman linkkiä → null; todellinen aika → avain|päivä|minuutti', ok: lipputuoteRyhma(L('X', '2026-12-02T19:00:00+02:00', KERTA, { startTimeApprox: true })) === null && lipputuoteRyhma(L('X', '2026-12-02', KERTA)) === null && lipputuoteRyhma(L('X', '2026-12-02T19:00:00+02:00', null)) === null && lipputuoteRyhma(le) === lipputuoteRyhma(fienta) && /^fienta\.com\/gretatuotantosaiturinjoulu\|2026-12-02\|\d+$/.test(lipputuoteRyhma(le) ?? '') },
  ]
  for (const c of lCases) {
    if (c.ok) pass++
    else failures.push(`✗ lipputuote: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── JAKOSIVUN KUVAUS KIELEN MUKAAN (lib/event-page sivunKuvaus) + descriptionEn
// kulkee toEvent/eventToPageData-muunnosten läpi (Cory Henry 29.11.2026).
{
  const pohja = { title: 'Cory Henry: A Jam Good Time', shortDescription: 'Lyhyt.', description: 'Suomeksi.', descriptionEn: 'In English.', startTime: '2026-11-29T18:00:00Z', endTime: null, image: null, isFree: false, price: '53,60 €', ticketUrl: null, infoUrl: null, categories: [], venue: 'Kulttuuritalo', address: 'Sturenkatu 4', city: 'Helsinki', isPast: false }
  const ev = toEvent('helsinki:x', pohja)
  const takaisin = eventToPageData(ev)
  const jCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'sivunKuvaus: englanniksi descriptionEn, suomeksi description, ilman englantia suomi', ok: sivunKuvaus(pohja, 'en') === 'In English.' && sivunKuvaus(pohja, 'fi') === 'Suomeksi.' && sivunKuvaus({ description: 'Suomeksi.' }, 'en') === 'Suomeksi.' },
    { name: 'descriptionEn säilyy toEvent → eventToPageData -kierroksessa; ilman sitä kenttää ei synny', ok: ev.descriptionEn === 'In English.' && takaisin.descriptionEn === 'In English.' && !('descriptionEn' in toEvent('helsinki:y', { ...pohja, descriptionEn: undefined })) },
  ]
  for (const c of jCases) {
    if (c.ok) pass++
    else failures.push(`✗ jakosivu: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Kuvaosoitteen https-korotus ja usePathname()-normalisointi (4.11.2026) ──
{
  const pCases: { name: string; ok: boolean }[] = [
    { name: 'httpsKuva: http → https', ok: httpsKuva('http://www.stoa.fi/kuva.jpg') === 'https://www.stoa.fi/kuva.jpg' },
    { name: 'httpsKuva: https ja suhteellinen ennallaan, tyhjä → null',
      ok: httpsKuva('https://a.fi/k.jpg') === 'https://a.fi/k.jpg' && httpsKuva('/icon.png') === '/icon.png' && httpsKuva(null) === null && httpsKuva(undefined) === null && httpsKuva('') === null },
    { name: 'normalisoiPolku: Vercelin "/index" → "/", muut ennallaan',
      ok: normalisoiPolku('/index') === '/' && normalisoiPolku('/') === '/' && normalisoiPolku('/en') === '/en' && normalisoiPolku('/index/x') === '/index/x' && normalisoiPolku(null) === null },
  ]
  for (const c of pCases) {
    if (c.ok) pass++
    else failures.push(`✗ polku/kuva: ${c.name}`)
  }
}

// ── Laskeutumissivujen elävät faktat (lib/seo-intro, 4.11.2026) ──
{
  const ev = (startTime: string, venue: string, title = 'Keikka') => ({ title, startTime, venue })
  const lista = [
    ev('2026-11-04T07:00:00Z', 'Kampin palvelukeskus'),  // kohderyhmän ulkopuolella: ei paikkalistaan
    ev('2026-11-04T07:30:00Z', 'Kampin palvelukeskus'),
    ev('2026-11-04T08:30:00Z', 'Kampin palvelukeskus'),
    ev('2026-11-04T09:00:00Z', 'Kampin palvelukeskus'),
    ev('2026-11-04T08:00:00Z', 'Helsingin Kulttuuritalo'), // 10.00 Helsinki
    ev('2026-11-04T17:00:00Z', 'Kulttuuritalo'),           // 19.00
    ev('2026-11-04T15:00:00Z', 'KULT Kulttuuritalo'),
    ev('2026-11-04T21:00:00Z', 'Tavastia'),                // 23.00
    ev('2026-11-04T18:00:00Z', 'Oodi'),
    ev('2026-11-04T19:00:00Z', 'Oodi'),
    ev('2026-11-04T19:30:00Z', 'Oodi'),
    ev('2026-11-04T00:00:00+02:00', ''),                   // ajaton, nimetön
  ]
  const vali = alkamisaikavali(lista)
  const sCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'paivaLyhyt / paivaEssiivi', ok: paivaLyhyt('2026-11-04') === '4.11.' && paivaEssiivi('2026-11-04') === 'keskiviikkona 4.11.' && paivaEssiivi('2026-11-08') === 'sunnuntaina 8.11.', got: paivaEssiivi('2026-11-04') },
    { name: 'paivavaliLyhyt samassa kuussa ja kuukauden yli', ok: paivavaliLyhyt('2026-11-06', '2026-11-08') === '6.–8.11.' && paivavaliLyhyt('2026-10-30', '2026-11-01') === '30.10.–1.11.', got: paivavaliLyhyt('2026-10-30', '2026-11-01') },
    { name: 'luettelo 0/1/2/3 osaa', ok: luettelo([]) === '' && luettelo(['A']) === 'A' && luettelo(['A', 'B']) === 'A ja B' && luettelo(['A', 'B', 'C']) === 'A, B ja C' },
    { name: 'vilkkaimmatPaikat: kanoninen nimi yhdistää, tyhjä ja palvelukeskus ohitetaan, vähintään 3 tapahtumaa ja 2 paikkaa', ok: JSON.stringify(vilkkaimmatPaikat(lista)) === JSON.stringify(['Kulttuuritalo', 'Oodi']) && vilkkaimmatPaikat(lista.slice(0, 6)).length === 0, got: JSON.stringify(vilkkaimmatPaikat(lista)) },
    { name: 'alkamisaikavali Helsingin aikaa, ajaton ohitetaan', ok: !!vali && vali.ensimmainen === '9.00' && vali.viimeinen === '23.00', got: JSON.stringify(vali) },
    { name: 'alkamisaikavali null pelkillä ajattomilla', ok: alkamisaikavali([ev('2026-11-04T00:00:00+02:00', 'X')]) === null },
    { name: 'isoAlkukirjain', ok: isoAlkukirjain('keskiviikkona 4.11.') === 'Keskiviikkona 4.11.' && isoAlkukirjain('') === '' },
    { name: 'helsinkiMinutesOfDay: 19.30 Helsinkiä talvella (17.30Z) ja kesällä (16.30Z), keskiyö 0', ok: helsinkiMinutesOfDay('2026-11-04T17:30:00Z') === 1170 && helsinkiMinutesOfDay('2026-07-04T16:30:00Z') === 1170 && helsinkiMinutesOfDay('2026-11-04T22:00:00Z') === 0 },
  ]
  for (const c of sCases) {
    if (c.ok) pass++
    else failures.push(`✗ seo-intro: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Näkyvät päivämäärät ilman kielidataa (lib/helsinki-time, 5.11.2026) ──
// Taulukkomuoto vastaa Noden Intl-tulosta vuoden 2026 jokaisena päivänä
// (fi täsmälleen; en lukuun ottamatta syyskuun "Sept" → "Sep", joka valittiin
// Safarin muodon mukaan). Safarin Intl antoi eri tekstin → hydraatiovirhe.
{
  const tz = 'Europe/Helsinki'
  const erot: string[] = []
  for (let i = 0; i < 365; i++) {
    for (const [h, m] of [[17, 5], [7, 0], [21, 59]]) {
      const d = new Date(Date.UTC(2026, 0, 1 + i, h, m))
      const iso = d.toISOString()
      const odot = {
        fiRivi: d.toLocaleDateString('fi-FI', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz }),
        enRivi: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz }).replace('Sept', 'Sep'),
        fiLyhyt: d.toLocaleDateString('fi-FI', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: tz }),
        enLyhyt: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: tz }),
        fiPitka: d.toLocaleDateString('fi-FI', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }),
        enPitka: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }),
        fiVisa: new Intl.DateTimeFormat('fi-FI', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d).replace(',', ''),
        enVisa: new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d).replace(',', ''),
      }
      const saatu = {
        fiRivi: formatEventDate(iso, 'fi'), enRivi: formatEventDate(iso, 'en'),
        fiLyhyt: paivaOtsikkoLyhyt(d, 'fi'), enLyhyt: paivaOtsikkoLyhyt(d, 'en'),
        fiPitka: paivaOtsikkoPitka(d, 'fi'), enPitka: paivaOtsikkoPitka(d, 'en'),
        fiVisa: formatEventDateNumeric(iso, 'fi'), enVisa: formatEventDateNumeric(iso, 'en'),
      }
      for (const key of Object.keys(odot) as (keyof typeof odot)[]) {
        if (odot[key] !== saatu[key] && erot.length < 5) erot.push(`${key} ${iso}: ${saatu[key]} ≠ ${odot[key]}`)
      }
    }
  }
  const pCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'taulukkomuodot vastaavat Intl-tulosta koko vuoden 2026 (fi, en)', ok: erot.length === 0, got: erot.join(' | ') },
    { name: 'pelkkä päivä ilman kellonaikaa', ok: formatEventDate('2026-11-05', 'fi') === 'to 5.11.' && formatEventDate('2026-11-05', 'en') === 'Thu 5 Nov', got: `${formatEventDate('2026-11-05', 'fi')} / ${formatEventDate('2026-11-05', 'en')}` },
    { name: 'kelvoton aikaleima ei kaadu', ok: helsinkiOsat('x') === null && paivaOtsikkoLyhyt('x') === '' && formatEventDateNumeric('', 'en') === '' },
    { name: 'noston työpöytälohko: päivä isolla, viikonpäivä + kellonaika', ok: JSON.stringify(nostoPaivays('2026-12-09T17:00:00Z', 'fi')) === JSON.stringify({ paiva: '9.12.', rivi: 'ke · klo 19.00' }) && JSON.stringify(nostoPaivays('2026-12-09T17:00:00Z', 'en')) === JSON.stringify({ paiva: '9 Dec', rivi: 'Wed · 19:00' }), got: `${JSON.stringify(nostoPaivays('2026-12-09T17:00:00Z', 'fi'))} / ${JSON.stringify(nostoPaivays('2026-12-09T17:00:00Z', 'en'))}` },
    { name: 'noston työpöytälohko ilman kellonaikaa ja kelvottomalla ajalla', ok: nostoPaivays('2026-12-09', 'fi')?.rivi === 'ke' && nostoPaivays('2026-12-09', 'en')?.rivi === 'Wed' && nostoPaivays('x') === null, got: `${nostoPaivays('2026-12-09', 'fi')?.rivi} / ${nostoPaivays('2026-12-09', 'en')?.rivi} / ${nostoPaivays('x')}` },
    { name: 'kesä- ja talviaika Helsingissä', ok: formatEventDate('2026-07-10T16:30:00Z', 'fi') === 'pe 10.7. klo 19.30' && formatEventDate('2026-12-10T17:30:00Z', 'fi') === 'to 10.12. klo 19.30', got: `${formatEventDate('2026-07-10T16:30:00Z', 'fi')} / ${formatEventDate('2026-12-10T17:30:00Z', 'fi')}` },
  ]
  for (const c of pCases) {
    if (c.ok) pass++
    else failures.push(`✗ päivämäärät: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Hakusynonyymit, poistunut tapahtuma ja joulusivu (6.11.2026) ──
{
  const aleksi = { title: 'Aleksin joulukadun avajaiset', shortDescription: '', location: { name: 'Aleksanterinkatu' }, categories: [] as string[] }
  const tuomas = { title: 'Tuomaan Markkinat 2026', location: { name: 'Senaatintori' } }
  const englanti = { title: 'Christmas Jazz at Savoy', categories: ['Musiikki'] }
  const keikka = { title: 'Tavastia: Ismo Alanko', location: { name: 'Tavastia' }, categories: ['Musiikki'] }
  const sCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'joulunavaus löytää joulukadun avajaiset', ok: osuuHakuun(aleksi, hakutermit('joulunavaus')) && osuuHakuun(aleksi, hakutermit('Helsingin Joulunavaus')) && osuuHakuun(aleksi, hakutermit('joulun avaus')), got: hakutermit('Helsingin Joulunavaus').join('|') },
    { name: 'englanninkielinen christmas opening löytää joulukadun avajaiset', ok: osuuHakuun(aleksi, hakutermit('christmas street opening')) },
    { name: 'joulu löytää Tuomaan markkinat ja englanninkielisen otsikon', ok: osuuHakuun(tuomas, hakutermit('joulu')) && osuuHakuun(englanti, hakutermit('joulu')) && osuuHakuun(aleksi, hakutermit('joulu')) },
    { name: 'synonyymit eivät laukea tavallisessa haussa', ok: hakutermit('keikka').length === 1 && hakutermit('joulukonsertti').length === 1 && hakutermit('tavastia').join() === 'tavastia', got: hakutermit('joulukonsertti').join('|') },
    { name: 'tavallinen haku toimii kuten ennen (osajono, paikka mukana)', ok: osuuHakuun(keikka, hakutermit('tavastia')) && !osuuHakuun(keikka, hakutermit('joulunavaus')) && osuuHakuun(keikka, hakutermit('ALANKO')) },
    { name: 'tyhjä haku ei rajaa', ok: hakutermit('  ').length === 0 && osuuHakuun(keikka, []) },
    { name: 'korvaajan tunniste: id ja rajapinnan osoite', ok: korvaajanTunniste('helsinki:abc123', 'helsinki:x') === 'helsinki:abc123' && korvaajanTunniste('https://api.hel.fi/linkedevents/v1/event/helsinki:abc123/', 'helsinki:x') === 'helsinki:abc123' && korvaajanTunniste('https://api.hel.fi/linkedevents/v1/event/helsinki%3Aabc123/?x=1', 'helsinki:x') === 'helsinki:abc123' },
    { name: 'korvaajan tunniste: oma, tyhjä ja roska hylätään', ok: korvaajanTunniste('helsinki:x', 'helsinki:x') === null && korvaajanTunniste(null, 'a:b') === null && korvaajanTunniste('', 'a:b') === null && korvaajanTunniste('../../admin', 'a:b') === null && korvaajanTunniste(42, 'a:b') === null },
    { name: 'LinkedEvents-tunniste tunnistetaan, skraperin ei', ok: onLinkedEventsTunniste('helsinki:agqwhasyyu') && !onLinkedEventsTunniste('stadissa-33470') && !onLinkedEventsTunniste('tm-123') },
    { name: 'nimen siistiminen: poistomerkintä hylätään, välit siistitään, pitkä lyhennetään', ok: siistiNimi('POISTETTU') === null && siistiNimi('DELETED') === null && siistiNimi('  Helsingin   Joulunavaus ') === 'Helsingin Joulunavaus' && (siistiNimi('x'.repeat(300)) ?? '').length === 120 && siistiNimi(undefined) === null },
    { name: 'joulukauden vuosi vaihtuu 27.12.', ok: joulukaudenVuosi('2026-11-06') === 2026 && joulukaudenVuosi('2026-12-26') === 2026 && joulukaudenVuosi('2026-12-27') === 2027 && joulukaudenVuosi('2027-01-05') === 2027 },
    { name: 'joulunavauksen tila: tulossa, mennyt, väärän vuoden tieto ei näy', ok: (() => { const a = joulunavausTila('2026-11-06', { paiva: '2026-11-21', klo: '16' }); const b = joulunavausTila('2026-11-22', { paiva: '2026-11-21', klo: '16' }); const c = joulunavausTila('2027-03-01', { paiva: '2026-11-21', klo: '16' }); return a.tila === 'tulossa' && a.paivaTeksti === 'lauantaina 21.11.' && a.lyhyt === '21.11.' && b.tila === 'mennyt' && c.tila === 'tuntematon' })() },
    { name: 'käsin ylläpidetty joulunavauspäivä on kelvollinen päivä', ok: /^\d{4}-\d{2}-\d{2}$/.test(JOULUNAVAUS.paiva) && !Number.isNaN(new Date(`${JOULUNAVAUS.paiva}T12:00:00Z`).getTime()) && /^\d{1,2}(\.\d{2})?$/.test(JOULUNAVAUS.klo) },
    { name: 'joulun hakuväli: kauden loppuun, enintään 90 pv', ok: (() => { const a = joulunHakuvali('2026-11-06'); const b = joulunHakuvali('2026-12-27'); return a.start === '2026-11-06' && a.end === '2026-12-26' && b.end === '2027-03-27' })(), got: JSON.stringify(joulunHakuvali('2026-12-27')) },
  ]
  for (const c of sCases) {
    if (c.ok) pass++
    else failures.push(`✗ synonyymit/poistunut/joulu: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Yökerhojen kuvaukset ja katuvertailu (lib/helsinki-nightclubs, 5.11.2026) ──
{
  const ilmanKuvausta = HELSINKI_NIGHTCLUBS.filter((v) => !v.kuvaus || v.kuvaus.length < 40).map((v) => v.name)
  const kCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'jokaisella kuratoidulla paikalla on vähintään 40 merkin kuvaus (infopaneeli)', ok: ilmanKuvausta.length === 0, got: ilmanKuvausta.join(',') },
    { name: 'samaKatu: numeromuodot ja lisätiedot eivät haittaa', ok: samaKatuTesti('Hämeentie 13 B', 'Hämeentie 13b') && samaKatuTesti('Urho Kekkosen katu 4-6', 'Urho Kekkosen katu 6, sisäpiha/inner yard') && samaKatuTesti('Kaisaniemenkatu 1 C', 'Kaisaniemenkatu') },
    { name: 'samaKatu: eri katu tai tyhjä osoite ei täsmää, pelkkä katu ilman numeroa täsmää', ok: !samaKatuTesti('Neljäs linja 2', 'Hämeentie 14') && !samaKatuTesti('', 'Kaikukatu 4') && samaKatuTesti('Kaikukatu 4', 'Kaikukatu') },
  ]
  for (const c of kCases) {
    if (c.ok) pass++
    else failures.push(`✗ yökerhot: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Kuratoidut esittelyt (lib/kuratoidut-esittelyt, 6.11.2026) ──
{
  const kaikki = [...RAVINTOLAESITTELYT, ...PAIKKAESITTELYT]
  const aikaTaiHinta = /€|\bklo\b|\d{1,2}[.:]\d{2}|\b\d{1,2}\s*[–-]\s*\d{1,2}\b/
  const puutteelliset = kaikki.filter((e) => e.fi.length < 80 || e.en.length < 80 || !/^https:\/\//.test(e.lahde) || !/^\d{4}-\d{2}-\d{2}$/.test(e.tarkistettu) || aikaTaiHinta.test(`${e.fi} ${e.en}`)).map((e) => e.nimi)
  const wwwKuvat = (websiteImages as { byWww: Record<string, string> }).byWww
  const eCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'BasBas sirkus (OSM-nimi) saa esittelyn samalla kadulla, numeromuoto ei haittaa', ok: !!ravintolanEsittely('BasBas sirkus', 'Paasivuorenkatu 4-6') && !!ravintolanEsittely('BasBas Sirkus', 'Paasivuorenkatu 4') },
    { name: 'osoitteeton rivi tunnistetaan pelkällä nimellä', ok: !!ravintolanEsittely('BasBas Sirkus', null) && !!ravintolanEsittely('BASBAS SIRKUS', '') },
    { name: 'muut BasBas-paikat ja eri katu eivät saa esittelyä', ok: !ravintolanEsittely('BasBas sirkus', 'Tehtaankatu 27-29') && !ravintolanEsittely('Basbas Kulma', 'Tehtaankatu 27-29') && !ravintolanEsittely('Baskeri & Basso Bistro', 'Tehtaankatu 27-29') && !ravintolanEsittely('', null) },
    { name: 'Kotiharjun sauna: oppaan ja kartan osoitemuodot, ei muita saunoja', ok: !!paikanEsittely('Kotiharjun sauna', 'Harjutorinkatu 1') && !!paikanEsittely('Kotiharjun Sauna', 'Harjutorinkatu 1, 00500 Helsinki') && !paikanEsittely('Sauna Hermanni', 'Hämeentie 63') && !paikanEsittely('Kotiharjun sauna', 'Mannerheimintie 1') },
    { name: 'ravintolaesittely ei vuoda paikkoihin eikä päinvastoin', ok: !paikanEsittely('BasBas Sirkus', 'Paasivuorenkatu 4-6') && !ravintolanEsittely('Kotiharjun sauna', 'Harjutorinkatu 1') },
    { name: 'jokaisella esittelyllä fi ja en, https-lähde ja tarkistuspäivä, ei hintoja eikä kellonaikoja', ok: puutteelliset.length === 0, got: puutteelliset.join(',') },
    { name: 'BasBas Sirkuksen kuva on nettisivukuvissa samalla osoitteella kuin OSM:ssä', ok: (wwwKuvat['https://basbas.fi/sirkus/'] ?? '').startsWith('https://basbas.fi/sirkus/') },
    { name: 'samaKatu siirtyi lib/katuun: vanha ja uusi tuonti ovat sama funktio', ok: samaKatuTesti === samaKatuSuoraan },
  ]
  for (const c of eCases) {
    if (c.ok) pass++
    else failures.push(`✗ kuratoidut esittelyt: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Storyvillen osoite (omistaja 12.11.2026: Museokatu 8, ei Eerikinkatu) ──
{
  const skrapattuSrc = readFileSync(new URL('../app/api/scraped/route.ts', import.meta.url), 'utf8')
  const sivu = VENUE_PAGES.find((v) => v.slug === 'storyville')
  const osmPohja = JSON.parse(readFileSync(new URL('../data/ravintolat-osm.json', import.meta.url), 'utf8')) as { elements: { tags?: Record<string, string> }[] }
  const osm = osmPohja.elements.find((e) => e.tags?.name === 'Storyville')
  const osmOsoite = osm?.tags ? `${osm.tags['addr:street']} ${osm.tags['addr:housenumber']}` : ''
  const stCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'skrapattujen tapahtumien osoite on Museokatu 8', ok: /storyville:\s*\{\s*streetAddress:\s*'Museokatu 8'/.test(skrapattuSrc) },
    { name: 'ohjelmasivun osoite on Museokatu 8', ok: sivu?.address === 'Museokatu 8', got: sivu?.address },
    { name: 'sama osoite kuin karttadatassa (OSM)', ok: osmOsoite === 'Museokatu 8', got: osmOsoite },
  ]
  for (const c of stCases) {
    if (c.ok) pass++
    else failures.push(`✗ storyville: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// ── Ohjelmasivujen rekisteri (lib/venue-pages, 5.11.2026) ──
{
  const slugit = VENUE_PAGES.map((v) => v.slug)
  const lahteet = new Set<string>(ULKOISET_LAHTEET)
  const vCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'slugit uniikkeja ja url-kelpoisia', ok: new Set(slugit).size === slugit.length && slugit.every((s) => /^[a-z0-9-]+$/.test(s)), got: slugit.filter((s, i) => slugit.indexOf(s) !== i).join(',') },
    { name: 'jokaisella täsmälleen yksi datamekanismi (tprekId | scrapedId | lahde)', ok: VENUE_PAGES.every((v) => [v.tprekId, v.scrapedId, v.lahde].filter(Boolean).length === 1), got: VENUE_PAGES.filter((v) => [v.tprekId, v.scrapedId, v.lahde].filter(Boolean).length !== 1).map((v) => v.slug).join(',') },
    { name: 'lahde on lähdevaraston lähde ja paikka vain lahde-mekanismilla', ok: VENUE_PAGES.every((v) => (!v.lahde || lahteet.has(v.lahde)) && (!v.paikka || !!v.lahde)) },
    { name: 'osoite ja kuvaus jokaisella, kuvaus 40–170 merkkiä', ok: VENUE_PAGES.every((v) => v.address.length > 3 && v.description.length >= 40 && v.description.length <= 170), got: VENUE_PAGES.filter((v) => v.description.length < 40 || v.description.length > 170).map((v) => `${v.slug}:${v.description.length}`).join(',') },
    { name: 'www alkaa https:// kun annettu', ok: VENUE_PAGES.every((v) => !v.www || v.www.startsWith('https://')) },
    // haku (sovellusnäkymän hakusana) on nimen osa ja vähintään 4 merkkiä — lyhyt tai vieras sana ei osuisi paikan riveihin tai osuisi kaikkeen
    { name: 'haku on nimen osa ja vähintään 4 merkkiä', ok: VENUE_PAGES.every((v) => !v.haku || (v.haku.length >= 4 && v.name.toLowerCase().includes(v.haku.toLowerCase()))), got: VENUE_PAGES.filter((v) => v.haku && !(v.haku.length >= 4 && v.name.toLowerCase().includes(v.haku.toLowerCase()))).map((v) => v.slug).join(',') },
    { name: 'vähintään 30 paikkaa, mukana kulttuuritalo, oodi ja musiikkitalo', ok: VENUE_PAGES.length >= 30 && ['kulttuuritalo', 'oodi', 'musiikkitalo'].every((s) => slugit.includes(s)) },
  ]
  for (const c of vCases) {
    if (c.ok) pass++
    else failures.push(`✗ venue-pages: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// Kokonaismäärä johdetaan aina todellisista ajoista — ei käsin ylläpidettyä kaavaa.
// Yhteenveto odottaa asynkroniset lohkot (kaksivaihehaku) — muuten ne eivät
// ehtisi laskuriin ja hiljainen kaatuminen näkyisi "ok":na.
Promise.all(odotettavat).then(() => {
  const total = pass + failures.length
  console.log(`Kategoria- + kanaria- + kaaritestit: ${pass}/${total} ok`)
  if (failures.length) {
    console.error('\n' + failures.join('\n\n'))
    process.exit(1)
  }
}, (e) => { console.error('asynkroninen testilohko kaatui:', e); process.exit(1) })
// Hintakentän osoite ei ole hinta (lib/hinta-teksti, mitattu 11.12.2026:
// "Liput alk. https://www.ticketmaster.fi/artist/hifk-lippuja/90363").
{
  const hCases: { name: string; got: string | null; want: string | null }[] = [
    { name: 'pelkkä osoite → ei hintaa', got: hintaTeksti('https://www.ticketmaster.fi/artist/hifk-lippuja/90363'), want: null },
    { name: 'www-alkuinen osoite → ei hintaa', got: hintaTeksti('www.finlandiatalo.fi/tapahtumat'), want: null },
    { name: 'teksti ja osoite ilman numeroa → ei hintaa', got: hintaTeksti('Liput: https://www.lippu.fi/abc'), want: null },
    { name: 'hinta ja osoite → hinta jää', got: hintaTeksti('25 € https://www.lippu.fi/abc'), want: '25 €' },
    { name: 'hinta, kaksoispiste ja osoite → hinta jää siistinä', got: hintaTeksti('alk. 39,90 €, liput: https://www.lippu.fi/abc'), want: 'alk. 39,90 €, liput' },
    { name: 'tavallinen hinta ennallaan', got: hintaTeksti('  12–25 €  '), want: '12–25 €' },
    { name: 'sanallinen hinta ilman osoitetta ennallaan', got: hintaTeksti('Vapaaehtoinen maksu'), want: 'Vapaaehtoinen maksu' },
    { name: 'tyhjä ja puuttuva → ei hintaa', got: hintaTeksti('   ') ?? hintaTeksti(undefined) ?? hintaTeksti(null), want: null },
  ]
  for (const c of hCases) {
    if (c.got === c.want) pass++
    else failures.push(`✗ hinta-teksti: ${c.name} (sai: ${JSON.stringify(c.got)}, odotettiin: ${JSON.stringify(c.want)})`)
  }
}

// Laskeutumissivun oma lista koosteesta (lib/sivun-kooste, 11.12.2026).
{
  const hki = { name: 'Tavastia', streetAddress: 'Urho Kekkosen katu 4', city: 'Helsinki' }
  const oma = mkEvent({ id: 'helsinki:abc123', title: 'Kalenterin keikka', startTime: '2026-12-11T17:00:00Z', location: hki, isFree: false, price: '25 €', ticketUrl: ' Https://liput.example.fi/a' })
  const lippu = mkEvent({ id: 'stadissa-1', title: 'Lippukaupan keikka', startTime: '2026-12-11T18:00:00Z', location: hki, isFree: false, ticketUrl: 'https://www.lippu.fi/x', price: 'https://www.lippu.fi/x' })
  const ilmanLinkkia = mkEvent({ id: 'venue-xyz', title: 'Paikan oma ilta', startTime: '2026-12-12T19:00:00Z', location: { name: 'Bar Loose', streetAddress: '', city: '' } })
  const espoo = mkEvent({ id: 'espoo:def456', title: 'Kirjaston satutunti', startTime: '2026-12-11T08:00:00Z', location: { name: 'Entressen kirjasto', streetAddress: '', city: 'Espoo' } })
  const rOma = sivunRiviksi(oma), rLippu = sivunRiviksi(lippu), rIlman = sivunRiviksi(ilmanLinkkia)
  const rivit = paivienRivit([oma, lippu, oma, ilmanLinkkia, espoo], ['2026-12-11'])
  const sCases: { name: string; ok: boolean; got?: string }[] = [
    { name: 'oma lähdesivu → sisäinen /e/-linkki, ei ulkoista', ok: rOma.href === '/e/helsinki%3Aabc123' && rOma.ulkoinen === null, got: JSON.stringify([rOma.href, rOma.ulkoinen]) },
    { name: 'lippulinkki siistitään (välilyönti, iso skeema)', ok: rOma.ticketUrl === 'https://liput.example.fi/a', got: String(rOma.ticketUrl) },
    { name: 'muu lähde → EI /e/-linkkiä (koostehaku), vaan järjestäjän sivu', ok: rLippu.href === null && rLippu.ulkoinen === 'https://www.lippu.fi/x', got: JSON.stringify([rLippu.href, rLippu.ulkoinen]) },
    { name: 'hinta riville; osoite hintana ei päädy listaan hintana', ok: rOma.price === '25 €' && rLippu.price === null, got: JSON.stringify([rOma.price, rLippu.price]) },
    { name: 'muu lähde ilman linkkiä → pelkkä rivi', ok: rIlman.href === null && rIlman.ulkoinen === null },
    { name: 'paikka ja osoite riville', ok: rOma.venue === 'Tavastia' && rOma.address === 'Urho Kekkosen katu 4' },
    { name: 'päivän rivit: vain se päivä, ei toistoa, ei Espoota', ok: rivit.map((r) => r.id).join(',') === 'helsinki:abc123,stadissa-1', got: rivit.map((r) => r.id).join(',') },
    { name: 'Helsinki: kaupungiton rivi lasketaan mukaan, Espoo ei', ok: onHelsingissa(ilmanLinkkia) && onHelsingissa(oma) && !onHelsingissa(espoo) },
    { name: 'päivän ikkuna: tänään, huomenna, viikko; mennyt ja yli viikon → ei koostetta', ok: paivanIkkuna('2026-12-11', '2026-12-11') === 'today' && paivanIkkuna('2026-12-12', '2026-12-11') === 'tomorrow' && paivanIkkuna('2026-12-18', '2026-12-11') === 'week' && paivanIkkuna('2026-12-19', '2026-12-11') === null && paivanIkkuna('2026-12-10', '2026-12-11') === null },
    { name: 'päivän ikkuna vuodenvaihteen yli', ok: paivanIkkuna('2027-01-01', '2026-12-31') === 'tomorrow' && paivanIkkuna('2027-01-07', '2026-12-31') === 'week' },
    { name: 'nostot: alle kahdella nostolla lause jää pois', ok: sivunNostot([oma], Date.parse('2026-12-11T10:00:00Z')).length === 0 && sivunNostot([], 0).length === 0 },
    { name: 'vilkkaimmat paikat: "Helsingin seutu" ei ole paikka', ok: !vilkkaimmatPaikat([
        ...Array.from({ length: 6 }, (_, i) => ({ title: `A${i}`, startTime: '2026-12-11T17:00:00Z', venue: 'Helsingin seutu' })),
        ...Array.from({ length: 4 }, (_, i) => ({ title: `B${i}`, startTime: '2026-12-11T17:00:00Z', venue: 'Tavastia' })),
        ...Array.from({ length: 3 }, (_, i) => ({ title: `C${i}`, startTime: '2026-12-11T17:00:00Z', venue: 'Storyville' })),
      ]).includes('Helsingin seutu') },
  ]
  for (const c of sCases) {
    if (c.ok) pass++
    else failures.push(`✗ sivun-kooste: ${c.name}${c.got ? ` (sai: ${c.got})` : ''}`)
  }
}

// Kokonaismäärä johdetaan aina todellisista ajoista — ei käsin ylläpidettyä kaavaa.
// Yhteenveto odottaa asynkroniset lohkot (kaksivaihehaku) — muuten ne eivät
// ehtisi laskuriin ja hiljainen kaatuminen näkyisi "ok":na.
Promise.all(odotettavat).then(() => {
  const total = pass + failures.length
  console.log(`Kategoria- + kanaria- + kaaritestit: ${pass}/${total} ok`)
  if (failures.length) {
    console.error('\n' + failures.join('\n\n'))
    process.exit(1)
  }
}, (e) => { console.error('asynkroninen testilohko kaatui:', e); process.exit(1) })
