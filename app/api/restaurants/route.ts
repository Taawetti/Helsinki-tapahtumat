import { NextRequest, NextResponse } from 'next/server'
import { deriveFlags } from '@/lib/google-attributes'
import { summariseMenu, type MenuSummary } from '@/lib/menu-summary'
import { unstable_cache } from 'next/cache'
import type { Restaurant } from '@/lib/types'
// OSM-ravintolat tulevat VALMIISTA OTOKSESTA (Supabase Storage, varana repoon
// committoitu pohjaotos), ei Overpassista pyynnön aikana. Ks. lib/osm-ravintolat.ts.
import { lueRavintolaOtosVarastosta, type RavintolaOtos, type OsmElement } from '@/lib/osm-ravintolat'
import pohjaOtosData from '@/data/ravintolat-osm.json'
import {
  MICHELIN_STARS,
  BIB_GOURMAND,
  GREEN_MICHELIN,
  MICHELIN_RECOMMENDED,
  RESTAURANT_OF_YEAR,
  CURATED_IMAGES,
  FEATURED_PICKS,
} from '@/lib/restaurant-awards'
import { HELSINKI_NIGHTCLUBS, samaKatu } from '@/lib/helsinki-nightclubs'
import { ravintolanEsittely } from '@/lib/kuratoidut-esittelyt'
import { pakotettuTyyppi as haePakotettuTyyppi } from '@/lib/venue-type-overrides'
import { onPiilotettu } from '@/lib/piilotetut-paikat'
import { supabase } from '@/lib/supabase'
import { matchReasons, reasonsWeight } from '@/lib/restaurant-reasons'
import { dedupeOsmVenues } from '@/lib/osm-dedupe'
import { credibilityScore } from '@/lib/credibility'
import { fetchRestaurantNews } from '@/lib/restaurant-news'
import { matchNewsToRestaurants, toNewsReason } from '@/lib/restaurant-news-match'
import type { ReasonFile } from '@/lib/restaurant-reasons'
// Syyt haetaan viikoittain (scripts/fetch-restaurant-reasons.ts) ja committoidaan
// tiedostoon, joten tässä ei ole verkkokutsua eikä välimuistia — se on mukana
// bundlessa. Uusi data tulee voimaan seuraavassa deployssa, mikä on tarkoitus:
// muutos näkyy gitissä ennen kuin se näkyy käyttäjälle.
import reasonData from '@/data/restaurant-reasons.json'
// Juuri avatut paikat, joita ei vielä ole OpenStreetMapissa. Haetaan samassa
// viikkoajossa (scripts/fetch-new-openings.ts) Googlesta, jotta niillä on kuva
// ja koordinaatit — kuvaton kortti ei kuulu tälle sivulle.
import openingData from '@/data/new-openings.json'
// Kuolleiksi todetut kuvaosoitteet (Googlen lh3-linkit lahoavat — mitattu
// 24.8.2026: 1309/2664 eli 49 % palautti 403). Haravoidaan viikoittain
// (scripts/sweep-dead-images.ts); kuollut osoite ohitetaan, jolloin kortti
// putoaa emoji-laattaan eikä kuvabonus nosta korttia väärin perustein.
import deadImageData from '@/data/dead-images.json'
// Ravintoloiden omilta nettisivuilta haetut esittelykuvat (og:image) —
// ravintolan itse jakoihin valitsema kuva. Ei lahoa kuten Googlen linkit, ja
// viikkoajo päivittää jos sivusto vaihtaa kuvaansa. Ks.
// scripts/fetch-website-images.ts.
import websiteImageData from '@/data/website-images.json'

const DEAD_IMAGES = new Set<string>((deadImageData as { dead?: string[] }).dead ?? [])

const WEBSITE_IMAGES: Record<string, string> =
  (websiteImageData as { byWww?: Record<string, string> }).byWww ?? {}

// ── Cuisine mapping ───────────────────────────────────────

// Maps lowercase OSM cuisine values to category IDs used by the UI filter
const OSM_TO_CATEGORY: Record<string, string> = {
  'nordic': 'nordisk', 'scandinavian': 'nordisk', 'finnish': 'nordisk',
  'new nordic': 'nordisk', 'modern european': 'nordisk',
  'japanese': 'japanese', 'sushi': 'japanese', 'ramen': 'japanese',
  'izakaya': 'japanese', 'tonkatsu': 'japanese', 'udon': 'japanese',
  'pizza': 'pizza',
  'italian': 'italian', 'pasta': 'italian', 'sicilian': 'italian',
  'burger': 'burger', 'american': 'burger', 'bbq': 'burger',
  'asian': 'asian', 'chinese': 'asian', 'thai': 'asian', 'vietnamese': 'asian',
  'korean': 'asian', 'taiwanese': 'asian', 'noodle': 'asian', 'pan asian': 'asian',
  'malaysian': 'asian', 'singaporean': 'asian', 'indonesian': 'asian', 'burmese': 'asian',
  'kebab': 'kebab', 'turkish': 'kebab',
  'middle eastern': 'middle_eastern', 'arabic': 'middle_eastern', 'persian': 'middle_eastern',
  'lebanese': 'middle_eastern', 'shawarma': 'middle_eastern', 'syrian': 'middle_eastern',
  'iranian': 'middle_eastern', 'iraqi': 'middle_eastern', 'jordanian': 'middle_eastern',
  'falafel': 'middle_eastern', 'yemeni': 'middle_eastern',
  'african': 'african', 'ethiopian': 'african', 'eritrean': 'african',
  'somali': 'african', 'moroccan': 'african', 'north african': 'african',
  'west african': 'african', 'tunisian': 'african', 'algerian': 'african',
  'nigerian': 'african', 'kenyan': 'african', 'ghanaian': 'african',
  'indian': 'indian', 'bangladeshi': 'indian', 'nepali': 'indian', 'pakistani': 'indian',
  'sri lankan': 'indian',
  'mediterranean': 'mediterranean', 'greek': 'mediterranean', 'spanish': 'mediterranean',
  'portuguese': 'mediterranean', 'catalan': 'mediterranean', 'french': 'french',
  'vegetarian': 'veggie', 'vegan': 'veggie', 'plant based': 'veggie',
  'seafood': 'seafood', 'fish': 'seafood', 'fish and chips': 'seafood', 'sashimi': 'seafood',
  'coffee shop': 'cafe', 'cake': 'cafe', 'dessert': 'cafe',
  'ice cream': 'cafe', 'bakery': 'cafe', 'brunch': 'cafe',
  'steak': 'steak', 'steak house': 'steak', 'argentinian': 'steak', 'grill': 'steak',
  'mexican': 'mexican', 'tex mex': 'mexican', 'latin american': 'mexican',
}

function parseCuisines(raw: string): string[] {
  if (!raw) return []
  return raw.split(';').map(c => c.trim().replace(/_/g, ' ')).filter(Boolean)
}

function parseCuisineCategories(raw: string): string[] {
  if (!raw) return []
  const cats = new Set<string>()
  for (const c of raw.split(';')) {
    const key = c.trim().replace(/_/g, ' ').toLowerCase()
    const cat = OSM_TO_CATEGORY[key]
    if (cat) cats.add(cat)
  }
  return [...cats]
}

// Infer cuisine category from restaurant name when OSM has no cuisine tag.
// Ordered from most specific to least to avoid false positives.
function inferCuisineFromName(name: string): string[] {
  const n = name.toLowerCase()

  // Japanese
  if (/sushi|ramen|izakaya|yakitori|tempura|tonkatsu|bento|udon|soba|wasabi|gyoza|nigiri|sashimi|teppanyak|sukiyaki|matcha|gaijin|kabuki/.test(n)) return ['japanese']

  // Indian / Nepali / Pakistani / Sri Lankan
  if (/nepal|nepalilainen|nepalese|india(?!n lake)|intia|intialainen|pakistan|banglad|curry\b|tikka|masala|tandoori|biryani|bollywood|maharaja|himalaya|namaste|mantra\b|punjab|mughal|vindaloo|korma|samosa|dosa|naan\b|chapati|raita/.test(n)) return ['indian']

  // Thai / Southeast Asian
  if (/\bthai\b|thailand|thaimaalainen|pad.?thai|tom.?yum|som.?tam|\blaos\b|vietnamese|vietnam|pho\b|banh.?mi|bun.?bo|farang/.test(n)) return ['asian']

  // Chinese / Korean / other Asian
  if (/chinese|kiinalainen|china\b|dim.?sum|peking|beijing|sichuan|szechuan|cantonese|kung.?pao|mandarin|korea|korealainen|bibimbap|bulgogi|kimchi|seoul|golden.?dragon|jade.?garden|wonton|noodle.?house/.test(n)) return ['asian']

  // Pizza (before Italian to catch "pizza" in name)
  if (/\bpizza\b|pizzeria/.test(n)) return ['pizza']

  // Italian
  if (/\btrattoria\b|\bristorante\b|\bosteria\b|\bpasta\b|lasagn|italialainen|\bgelato\b|\bpesto\b|bruschetta|cannoli|tiramisu|prosciutto|antipasto/.test(n)) return ['italian']

  // African
  if (/ethiopi|eritrea|somali|morocc|maroc|tunisian|alger|nigeria|kenyan|ghana|injera|habesha|\baddis\b|lalibela/.test(n)) return ['african']

  // Kebab fast food — checked before Middle Eastern so "Persia Kebab" stays in kebab
  if (/\bkebab\b|döner|doner|gyros|turkkilainen|\bistanbul\b|\bankara\b/.test(n)) return ['kebab']

  // Middle Eastern (proper restaurants: Lebanese, Persian, Arabic, etc.)
  if (/lebanes|libanon|\bpersian\b|\bpersia\b|irania|\bsyrian\b|\biraqi\b|damasc|levant|\bbeirut\b|hummus|falafel|shawarma|\barabic\b|\bturkish\b|mezze|tabbouleh|baklava/.test(n)) return ['middle_eastern']

  // Burger
  if (/burger|hamburgeri|hamburger/.test(n)) return ['burger']

  // Mexican
  if (/mexic|meksiko|\btaco\b|burrito|quesadilla|nacho|cantina|habanero|jalapeño/.test(n)) return ['mexican']

  // Mediterranean / Greek / Spanish
  if (/greek|kreikk|\bhellas\b|taverna|spain|espanja|tapas|paella|iberic|mediterran|välimeri|moussaka/.test(n)) return ['mediterranean']

  // French
  if (/\bbistro\b|brasserie|patisserie|pâtisserie|ranskalainen|\bboulangerie\b|crêperie/.test(n)) return ['french']

  // Seafood
  if (/\bfish\b|kalatalо|kalasto|seafood|lobster|hummer|oyster|shrimp|kalastajatorppa|fisker/.test(n)) return ['seafood']

  // Steak
  if (/steakhouse|steak.?house|pihviravintola/.test(n)) return ['steak']

  // Nordic / Finnish
  if (/nordic|pohjoismainen|skandinaavinen|suomalainen|husmanskost/.test(n)) return ['nordisk']

  // Veggie / Vegan
  if (/\bvegan\b|vegaani|kasvisravintola|vegetarian|plant.?based/.test(n)) return ['veggie']

  return []
}

// ── Price range helpers ───────────────────────────────────

function parsePriceRange(tags?: Record<string, string>): 1 | 2 | 3 | 4 | undefined {
  const raw = tags?.price_level ?? tags?.['check_in:price_range']
  if (raw) {
    const n = parseInt(raw)
    if (n >= 1 && n <= 4) return n as 1 | 2 | 3 | 4
  }
  // Infer from amenity type and cuisine
  const amenity = tags?.amenity
  const cuisine = (tags?.cuisine ?? '').toLowerCase()
  if (amenity === 'fast_food' || amenity === 'food_court') return 1
  if (cuisine.includes('kebab') || cuisine.includes('pizza')) return 1
  if (amenity === 'cafe') return 2
  return undefined
}

// ── Opening hours ─────────────────────────────────────────

function isOpenNow(hours: string): boolean | undefined {
  if (!hours) return undefined
  if (hours === '24/7') return true
  try {
    const now = new Date()
    const dayIdx = now.getDay() // 0=Sun, 1=Mon … 6=Sat
    const cur = now.getHours() * 60 + now.getMinutes()

    // Day abbreviation → day indices
    const D: Record<string, number[]> = {
      Mo: [1], Tu: [2], We: [3], Th: [4], Fr: [5], Sa: [6], Su: [0],
    }
    function expandRange(spec: string): number[] {
      if (D[spec]) return D[spec]
      const m = spec.match(/^([A-Z][a-z])-([A-Z][a-z])$/)
      if (m) {
        const keys = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
        const a = keys.indexOf(m[1]), b = keys.indexOf(m[2])
        if (a >= 0 && b >= 0) {
          const result: number[] = []
          for (let i = a; i <= b; i++) result.push(D[keys[i]][0])
          return result
        }
      }
      return []
    }

    for (const part of hours.split(';')) {
      const m = part.trim().match(/^([\w-]+(?:,[\w-]+)*)\s+(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/)
      if (!m) continue
      const daySpec = m[1], fromStr = m[2], toStr = m[3]
      const days = daySpec.split(',').flatMap(expandRange)
      if (!days.includes(dayIdx)) continue
      const [fh, fm] = fromStr.split(':').map(Number)
      const [th, tm] = toStr.split(':').map(Number)
      const from = fh * 60 + fm
      const to = th * 60 + tm
      if (cur >= from && cur <= (to < from ? to + 1440 : to)) return true
    }
    return false
  } catch {
    return undefined
  }
}

// ── Awards enrichment ─────────────────────────────────────

// Normalize for fuzzy matching: lowercase, strip punctuation, collapse spaces
function normName(n: string): string {
  return n.toLowerCase().replace(/[^a-zäöå0-9]/g, ' ').replace(/\s+/g, ' ').trim()
}

// Common prefixes OSM mappers add to restaurant names
const PREFIX_RE = /^(ravintola|restaurant|bar|cafe|kahvila|bistro|brasserie|gastropub)\s+/

function stripPrefix(n: string): string {
  return n.replace(PREFIX_RE, '').trim()
}

// Match OSM name against an award key. Handles "Ravintola Olo" → "Olo" prefix variants.
// Still avoids substring matching to prevent false awards.
function awardMatch(osmName: string, awardKey: string): boolean {
  const a = normName(osmName)
  const b = normName(awardKey)
  if (a === b) return true
  return stripPrefix(a) === stripPrefix(b)
}

function enrichWithAwards(name: string, result: Partial<Restaurant>): void {
  const starsKey = Object.keys(MICHELIN_STARS).find(k => awardMatch(name, k))
  const stars = starsKey ? MICHELIN_STARS[starsKey] : undefined
  if (stars) {
    result.michelinStars = stars
    result.priceRange = 4
    result.featured = true
    const awards = result.awards ?? []
    awards.push(`${stars === 1 ? '⭐' : stars === 2 ? '⭐⭐' : '⭐⭐⭐'} Michelin ${stars === 1 ? 'tähti' : 'tähteä'} 2025`)
    result.awards = awards
  }
  const bibKey = [...BIB_GOURMAND].find(k => awardMatch(name, k))
  if (bibKey) {
    result.bibGourmand = true
    result.featured = true
    const awards = result.awards ?? []
    awards.push('😊 Bib Gourmand 2025')
    result.awards = awards
  }
  const greenKey = [...GREEN_MICHELIN].find(k => awardMatch(name, k))
  if (greenKey) {
    result.greenMichelin = true
    const awards = result.awards ?? []
    awards.push('🌿 Michelin Green Star')
    result.awards = awards
  }
  const recKey = [...MICHELIN_RECOMMENDED].find(k => awardMatch(name, k))
  if (recKey && !result.michelinStars && !result.bibGourmand) {
    result.michelinRecommended = true
    result.featured = true
  }
  for (const [year, winner] of Object.entries(RESTAURANT_OF_YEAR)) {
    if (awardMatch(name, winner)) {
      const awards = result.awards ?? []
      awards.push(`🏆 Vuoden ravintola ${year}`)
      result.awards = awards
      result.featured = true
    }
  }
  // Kuratoitu toimitusteksti (paras laatu) — voittaa Google-tiivistelmän mergessä
  const pick = FEATURED_PICKS.find(p => awardMatch(name, p.name))
  if (pick) {
    result.blurb = pick.note
    if (pick.noteEn) result.blurbEn = pick.noteEn
  }
}

// ── OpenStreetMap-otos → Restaurant-rivit ─────────────────
// Overpassia EI kutsuta tässä tiedostossa. Otos (karsitut OSM-elementit)
// haetaan päivittäin /api/cron/osm-ravintolat-reitissä Supabase Storageen
// ja luetaan sieltä valmiina; kysely, karsinta ja romahdusvahti ovat
// lib/osm-ravintolat.ts:ssä. Miksi: 30.10.2026 Overpass-peilit vastasivat
// 35–60 s, reitin haku katkesi aikarajaan ja Ravintolat-välilehti jäi
// näyttämään latausrunkoa — sama vika ja sama korjaus kuin aktiviteeteissa
// 23.10. (lib/osm-aktiviteetit.ts).

function osmAmenityToType(amenity?: string): Restaurant['type'] {
  switch (amenity) {
    case 'cafe': return 'kahvila'
    case 'bar': case 'pub': case 'biergarten': return 'baari'
    case 'nightclub': return 'yokerho'
    case 'fast_food': case 'food_court': return 'pikaruoka'
    case 'restaurant': return 'ravintola'
    default: return 'muu'
  }
}

function osmAddress(tags?: Record<string, string>): string {
  if (!tags) return ''
  const street = tags['addr:street'] ?? ''
  const num = tags['addr:housenumber'] ?? ''
  return street ? `${street}${num ? ` ${num}` : ''}` : ''
}

/** Otoksen elementit → Restaurant-rivit. Sama tulkinta kuin aiemmassa
 *  suorassa Overpass-haussa: nimettömät ja koordinaatittomat pois, keittiö
 *  OSM-tagista tai nimestä, palkinnot ja kuratoidut kuvat päälle. Ei muuta
 *  otoksen elementtejä (pohjaotos on moduulitason olio). */
function elementitRavintoloiksi(elements: OsmElement[]): Restaurant[] {
  const results: Restaurant[] = []

  for (const el of elements) {
    const name = el.tags?.name || el.tags?.['name:fi'] || ''
    if (!name) continue
    const lat = el.type === 'node' ? el.lat : el.center?.lat
    const lon = el.type === 'node' ? el.lon : el.center?.lon
    if (!lat || !lon) continue

    const cuisineRaw = el.tags?.cuisine ?? ''
    const osmCats = parseCuisineCategories(cuisineRaw)
    const cuisineCategories = osmCats.length > 0 ? osmCats : inferCuisineFromName(name)
    const partial: Partial<Restaurant> = {
      id: `osm-${el.type[0]}${el.id}`,
      name,
      description: cuisineRaw.replace(/_/g, ' '),
      cuisines: parseCuisines(cuisineRaw),
      cuisineCategories,
      address: osmAddress(el.tags),
      city: el.tags?.['addr:city'] ?? '',
      lat,
      lon,
      image: null,
      www: el.tags?.website ?? el.tags?.url ?? el.tags?.['contact:website'] ?? null,
      phone: el.tags?.phone ?? el.tags?.['contact:phone'] ?? null,
      email: el.tags?.email ?? el.tags?.['contact:email'] ?? null,
      instagram: el.tags?.['contact:instagram'] ?? null,
      type: osmAmenityToType(el.tags?.amenity),
      priceRange: parsePriceRange(el.tags),
      openingHours: el.tags?.opening_hours ?? undefined,
      awards: [],
      outdoorSeating: el.tags?.outdoor_seating === 'yes' || undefined,
      takeaway: el.tags?.takeaway === 'yes' || el.tags?.takeaway === 'only' || undefined,
    }

    enrichWithAwards(name, partial)
    if (!partial.image && CURATED_IMAGES[name]) partial.image = CURATED_IMAGES[name]

    results.push(partial as Restaurant)
  }

  return results
}

// ── Supplement restaurants (not in OSM as restaurant node) ───────────────

function applySupplements(results: Restaurant[]): Restaurant[] {
  // Palace exists in OSM only as a hotel (tourism=hotel), not as amenity=restaurant
  const haspalace = results.some(r => awardMatch(r.name, 'Palace'))
  if (!haspalace) {
    const p: Partial<Restaurant> = {
      id: 'supplement-palace',
      name: 'Palace',
      description: 'finedining',
      cuisines: ['finedining'],
      cuisineCategories: ['nordisk'],
      address: 'Eteläranta 10',
      city: 'Helsinki',
      lat: 60.16617,
      lon: 24.95266,
      image: CURATED_IMAGES['Palace'] ?? null,
      www: 'https://palacerestaurant.fi',
      phone: '+358 9 1345 6780',
      email: null,
      instagram: null,
      type: 'ravintola',
      priceRange: 4,
      openingHours: undefined,
      awards: [],
      outdoorSeating: undefined,
      takeaway: undefined,
    }
    enrichWithAwards('Palace', p)
    results.push(p as Restaurant)
  }

  // Boreal — new 1-star 2026, may not yet be in OSM
  const hasBoreal = results.some(r => awardMatch(r.name, 'Boreal'))
  if (!hasBoreal) {
    const b: Partial<Restaurant> = {
      id: 'supplement-boreal',
      name: 'Boreal',
      description: 'finedining',
      cuisines: ['finedining'],
      cuisineCategories: ['nordisk'],
      address: 'Uudenmaankatu 9',
      city: 'Helsinki',
      lat: 60.1613,
      lon: 24.9432,
      image: CURATED_IMAGES['Boreal'] ?? null,
      www: null,
      phone: null,
      email: null,
      instagram: null,
      type: 'ravintola',
      priceRange: 4,
      openingHours: undefined,
      awards: [],
      outdoorSeating: undefined,
      takeaway: undefined,
    }
    enrichWithAwards('Boreal', b)
    results.push(b as Restaurant)
  }

  // Michelin-listed restaurants that may be missing or misnamed in OSM
  const AWARD_SUPPLEMENTS: Array<{ name: string; address: string; lat: number; lon: number; www?: string; priceRange?: 1|2|3|4 }> = [
    // ── Starred ───────────────────────────────────────────────────────────
    { name: 'Olo',                    address: 'Pohjoisesplanadi 5',   lat: 60.1678, lon: 24.9534, www: 'https://olo-ravintola.fi',          priceRange: 4 },
    { name: 'Finnjävel Salonki',      address: 'Ainonkatu 3',          lat: 60.1657, lon: 24.9312, www: 'https://finnjavel.fi',              priceRange: 4 },
    // ── Bib Gourmand ──────────────────────────────────────────────────────
    { name: 'Nolla',                  address: 'Fredrikinkatu 22',     lat: 60.1628, lon: 24.9364, www: 'https://restaurantnolla.com',       priceRange: 3 },
    { name: '305',                    address: 'Pursimiehenkatu 1',    lat: 60.1585, lon: 24.9267,                                           priceRange: 2 },
    { name: 'Bona Fide',              address: 'Fredrikinkatu 34',     lat: 60.1617, lon: 24.9341,                                           priceRange: 2 },
    // ── Michelin Recommended (The Plate) ──────────────────────────────────
    { name: 'Savoy',                  address: 'Eteläesplanadi 14',    lat: 60.1676, lon: 24.9459, www: 'https://ravintolasavoy.fi',         priceRange: 4 },
    { name: 'Cafe Savoy',             address: 'Eteläesplanadi 14',    lat: 60.1675, lon: 24.9458, www: 'https://cafesavoy.fi',              priceRange: 3 },
    { name: 'Nokka',                  address: 'Kanavaranta 7',        lat: 60.1680, lon: 24.9588, www: 'https://ravintolaNokka.fi',         priceRange: 3 },
    { name: 'Gaijin',                 address: 'Bulevardi 6',          lat: 60.1645, lon: 24.9395, www: 'https://gaijin.fi',                 priceRange: 3 },
    { name: 'Muru',                   address: 'Fredrikinkatu 41',     lat: 60.1602, lon: 24.9365, www: 'https://ravintolaMuru.fi',          priceRange: 3 },
    { name: 'Natura',                 address: 'Eerikinkatu 3',        lat: 60.1638, lon: 24.9386,                                           priceRange: 3 },
    { name: 'Kuurna',                 address: 'Meritullinkatu 6',     lat: 60.1713, lon: 24.9524, www: 'https://kuurna.fi',                 priceRange: 3 },
    { name: 'Flor',                   address: 'Fredrikinkatu 29',     lat: 60.1618, lon: 24.9374,                                           priceRange: 3 },
    { name: 'Le Ankka',               address: 'Pohjoisesplanadi 17',  lat: 60.1692, lon: 24.9481,                                           priceRange: 3 },
    { name: 'Bistro Bardot',          address: 'Erottajankatu 11',     lat: 60.1643, lon: 24.9450,                                           priceRange: 3 },
    { name: 'Shelter',                address: 'Eerikinkatu 3',        lat: 60.1637, lon: 24.9387,                                           priceRange: 3 },
    { name: 'Young Hearts',           address: 'Iso Roobertinkatu 1',  lat: 60.1649, lon: 24.9448,                                           priceRange: 3 },
    { name: 'Vinkkeli',               address: 'Korkeavuorenkatu 27',  lat: 60.1621, lon: 24.9499,                                           priceRange: 2 },
    { name: 'Le Coucou Vert',         address: 'Helsinki',             lat: 60.1680, lon: 24.9422,                                           priceRange: 3 },
    { name: 'Aoi',                    address: 'Pursimiehenkatu 7',    lat: 60.1593, lon: 24.9261,                                           priceRange: 3 },
    { name: 'Boulevard Bar & Seafood',address: 'Bulevardi 6',          lat: 60.1644, lon: 24.9394,                                           priceRange: 3 },
    { name: 'Boon Nam',               address: 'Helsinki',             lat: 60.1680, lon: 24.9422,                                           priceRange: 2 },
    { name: 'Spis',                   address: 'Kasarmikatu 26',       lat: 60.1647, lon: 24.9568, www: 'https://spis.fi',                   priceRange: 3 },
    { name: 'Bistro Ego',             address: 'Helsinki',             lat: 60.1680, lon: 24.9422,                                           priceRange: 2 },
    { name: 'Plein',                  address: 'Annankatu 31',         lat: 60.1618, lon: 24.9402,                                           priceRange: 3 },
    { name: 'Latitude 25',            address: 'Helsinki',             lat: 60.1680, lon: 24.9422,                                           priceRange: 3 },
  ]
  for (const sup of AWARD_SUPPLEMENTS) {
    const existing = results.find(r => awardMatch(r.name, sup.name))
    if (existing) {
      // Kuratoitu hintaluokka myös OSM:stä löytyvälle, jos hinta puuttuu —
      // Google luokittelee fine diningin usein karkeasti vain "moderateksi",
      // ja merge suojaa ≥3-arvot Googlen alennukselta.
      if (sup.priceRange && !existing.priceRange) existing.priceRange = sup.priceRange
      continue
    }
    const entry: Partial<Restaurant> = {
      id: `supplement-${sup.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      name: sup.name,
      description: 'finedining',
      cuisines: [],
      cuisineCategories: ['nordisk'],
      address: sup.address,
      city: 'Helsinki',
      lat: sup.lat,
      lon: sup.lon,
      image: CURATED_IMAGES[sup.name] ?? null,
      www: sup.www ?? null,
      phone: null,
      email: null,
      instagram: null,
      type: 'ravintola',
      priceRange: sup.priceRange,
      openingHours: undefined,
      awards: [],
      outdoorSeating: undefined,
      takeaway: undefined,
    }
    enrichWithAwards(sup.name, entry)
    results.push(entry as Restaurant)
  }

  // Kuratoidut yökerhot (lib/helsinki-nightclubs). OSM:ssä jo oleva paikka saa
  // kuratoidun kuvauksen infopaneeliin (blurb) ja verkkosivun, jos ne
  // puuttuvat (omistaja 5.11.2026: kuvaukset klubien paneeleihin). Pelkkä
  // nimi ei riitä tunnistukseen — sama nimi voi olla eri paikalla — joten
  // vaaditaan sama katu tai osoitteeton OSM-rivi. Toimituksen valinnan teksti
  // (FEATURED_PICKS, asetettu yllä) säilyy; Google-tiivistelmä väistyy
  // myöhemmässä mergessä, koska r.blurb voittaa. OSM:stä puuttuva paikka
  // lisätään kuratoiduilla tiedoilla kuten ennen.
  const nimella = new Map<string, Restaurant[]>()
  for (const r of results) {
    const avain = normName(r.name)
    const lista = nimella.get(avain)
    if (lista) lista.push(r)
    else nimella.set(avain, [r])
  }
  for (const venue of HELSINKI_NIGHTCLUBS) {
    const samat = nimella.get(normName(venue.name)) ?? []
    if (samat.length > 0) {
      for (const r of samat) {
        if (r.address && !samaKatu(r.address, venue.address)) continue
        if (!r.blurb && venue.kuvaus) r.blurb = venue.kuvaus
        if (!r.www && venue.www) r.www = venue.www
      }
      continue  // already in OSM
    }
    results.push({
      id: venue.id,
      name: venue.name,
      description: '',
      cuisines: [],
      cuisineCategories: [],
      address: venue.address,
      city: 'Helsinki',
      lat: venue.lat,
      lon: venue.lon,
      image: null,
      www: venue.www ?? null,
      phone: null,
      email: null,
      instagram: null,
      type: venue.type,
      priceRange: undefined,
      openingHours: undefined,
      awards: [],
      subCategories: venue.subCategories,
      outdoorSeating: undefined,
      takeaway: undefined,
      blurb: venue.kuvaus,
    })
  }

  // Kuratoidut esittelyt (lib/kuratoidut-esittelyt, omistaja 6.11.2026):
  // paikka, jolta puuttuu Googlen tiivistelmä (esim. BasBas Sirkus, "ei
  // Googlessa" 23.10.), saa toimituksen tekstin. FEATURED_PICKS- ja
  // yökerhoteksti (asetettu yllä) säilyvät; Googlen tiivistelmä väistyy
  // myöhemmässä mergessä, koska r.blurb voittaa.
  for (const r of results) {
    if (r.blurb) continue
    const esittely = ravintolanEsittely(r.name, r.address)
    if (esittely) {
      r.blurb = esittely.fi
      r.blurbEn = esittely.en
    }
  }

  return results
}

// ── Otoksen luku + välimuisti ─────────────────────────────
// Otos Storagesta; ilman sitä repoon committoitu pohjaotos. Kumpikaan ei
// kutsu Overpassia, joten kylmä luku kestää sekunnin eikä minuuttia, eikä
// mikään polku enää palauta pelkkiä supplementteja (aiempi 99 paikan
// "varalista" Overpass-katkon ajaksi on poistettu). Tyhjää otosta ei voi
// syntyä: lueRavintolaOtosVarastosta palauttaa null vajaasta otoksesta ja
// pohjaotos on testattu (scripts/test-categories.ts).

const POHJA_OTOS = pohjaOtosData as unknown as RavintolaOtos

export interface OsmTila {
  lista: Restaurant[]
  /** Mistä otos luettiin ja milloin se haettiin Overpassista — mukana
   *  /api/restaurants-vastauksessa, jotta vanhentunut otos huomataan. */
  otos: { fetchedAt: string; lahde: 'varasto' | 'pohja' }
}

async function _haeOsmTila(): Promise<OsmTila> {
  // 10 s: Storage vastaa normaalisti alle sekunnissa; jumiutunut luku ei saa
  // syödä funktion 60 sekunnista enempää, kun pohjaotos on yhtä hyvä vastaus.
  const varasto = await lueRavintolaOtosVarastosta(10_000)
  const otos = varasto ?? POHJA_OTOS
  const lahde = varasto ? 'varasto' as const : 'pohja' as const
  const lista = applySupplements(elementitRavintoloiksi(otos.elements))
  console.log(`[restaurants] otos ${lahde} (${otos.fetchedAt}): ${lista.length} paikkaa`)
  return { lista, otos: { fetchedAt: otos.fetchedAt, lahde } }
}

// v19: Overpass pois pyyntöpolulta; arvo on { lista, otos } (v18 piti pelkkää
// listaa). Tunnisteen 'restaurants' vanhentavat /api/cron (päivittäin) ja
// /api/cron/osm-ravintolat (kun uusi otos on viety Storageen).
// v21 (6.11.2026): kuratoidut esittelyt (lib/kuratoidut-esittelyt) listaan.
const _haeOsmTilaCached = unstable_cache(_haeOsmTila, ['restaurants-osm-v21'], {
  revalidate: 86400,
  tags: ['restaurants'],
})

/** Lista + otoksen alkuperä (GET-vastaukseen ja reunavälimuistin pituuteen). */
export const fetchOSMCachedTila = (): Promise<OsmTila> => _haeOsmTilaCached()

/** Pelkkä lista — venue-site, admin-rikastus ja cron. */
export const fetchOSMCached = async (): Promise<Restaurant[]> => (await _haeOsmTilaCached()).lista

export const fetchPKCached = async () => [] as Restaurant[]

// ── Supabase cuisine enrichment (1 h cache) ───────────────
// Fills in cuisine categories for restaurants OSM + name inference couldn't identify.

interface RestaurantEnrichment {
  cuisineCategories?: string[]
  googleRating?: number
  reviewCount?: number
  subCategories?: string[]
  imageUrl?: string
  googleHours?: string  // OSM-format string derived from Google hours (fresher than OSM)
  priceLevel?: 1 | 2 | 3 | 4  // Google price_level mapped to € scale
  description?: string  // Googlen tiivistelmä paikasta (Maps-esittelyteksti)
  // Lyhyet suodatintunnisteet (terassi, vegaani, …) johdettuna google_raw:sta.
  // Ks. lib/google-attributes.ts FILTER_FLAGS.
  flags?: string[]
  menu?: MenuSummary
}

// Google price_level → € scale. Real data beats the OSM-side heuristics
// (cafe→2, pizza→1) which produce a fictional distribution.
const GOOGLE_PRICE: Record<string, 1 | 2 | 3 | 4> = {
  inexpensive: 1,
  moderate: 2,
  expensive: 3,
  very_expensive: 4,
}

async function _fetchRestaurantEnrichment(): Promise<Record<string, RestaurantEnrichment>> {
  if (!supabase) return {}

  // Supabase returns max 1000 rows per request — paginate to get all.
  // `google_hours` is a newer column; if the migration hasn't run yet the
  // select would error and wipe ALL enrichment, so fall back to the legacy
  // column set on error (deploy order then doesn't matter).
  // google_raw->attributes on JSON-valitsin: se siirtää vain attribuuttilohkon,
  // ei koko 13,5 MB:n saraketta. Mitattu 500 rivillä: 96 kB vs 1838 kB (19×).
  // VAIN FULL_COLSISSA tarkoituksella — jos operaattori jostain syystä pettää,
  // olemassa oleva varapolku pudottaa LEGACY_COLSiin ja rikastus säilyy
  // (ilman lippuja) sen sijaan että koko ravintolalista jäisi rikastamatta.
  const FULL_COLS = 'venue_key, cuisine_categories, google_rating, review_count, sub_categories, main_image, google_hours, price_level, description, google_raw->attributes, google_raw->services'
  const LEGACY_COLS = 'venue_key, cuisine_categories, google_rating, review_count, sub_categories, main_image, price_level, description'
  let cols = FULL_COLS
  const PAGE = 1000
  const allRows: Record<string, unknown>[] = []
  for (let page = 0; ; page++) {
    const resp = await supabase
      .from('venue_ratings')
      .select(cols)
      .order('venue_key') // deterministinen sivutus — ilman tätä rivi voi jäädä väliin sivurajalla
      .range(page * PAGE, (page + 1) * PAGE - 1)
    let rows = resp.data as unknown as Record<string, unknown>[] | null
    if (resp.error && cols === FULL_COLS) {
      // Missing google_hours column — retry without it, permanently
      cols = LEGACY_COLS
      const retry = await supabase
        .from('venue_ratings')
        .select(cols)
        .order('venue_key')
        .range(page * PAGE, (page + 1) * PAGE - 1)
      // LEGACY-haunkin virhe on OIKEA virhe (verkko, Supabase nurin) — heitto
      // estää vajaan kartan päätymisen välimuistiin (ks. vartija alla).
      if (retry.error) throw new Error(`venue_ratings-sivu ${page}: ${retry.error.message}`)
      rows = retry.data as unknown as Record<string, unknown>[] | null
    } else if (resp.error) {
      throw new Error(`venue_ratings-sivu ${page}: ${resp.error.message}`)
    }
    if (!rows || rows.length === 0) break
    allRows.push(...rows)
    if (rows.length < PAGE) break
  }

  // VAJAUSVARTIJA. Kanta on ~3 500 riviä; vajaa haku EI SAA päätyä
  // unstable_cacheen — muuten kortit ovat tunnin ilman kategorioita, kuvia
  // ja arvosanoja (mitattu 4.9.2026: kävijälle näkyi "Cocktail · 2 paikkaa"
  // ja tyhjiä kahvilakategorioita). Heitto ohittaa välimuistin tallennuksen —
  // sama kuvio kuin OSM-haun tyhjävartijassa yllä.
  if (allRows.length < 2000) {
    throw new Error(`venue_ratings-haku vajaa: ${allRows.length} riviä (odotus ~3500)`)
  }

  const map: Record<string, RestaurantEnrichment> = {}
  for (const row of allRows) {
    const entry: RestaurantEnrichment = {}
    if (Array.isArray(row.cuisine_categories) && row.cuisine_categories.length > 0) {
      entry.cuisineCategories = row.cuisine_categories as string[]
    }
    if (row.google_rating) entry.googleRating = row.google_rating as number
    if (row.review_count) entry.reviewCount = row.review_count as number
    if (Array.isArray(row.sub_categories) && row.sub_categories.length > 0) {
      entry.subCategories = row.sub_categories as string[]
    }
    if (row.main_image) entry.imageUrl = row.main_image as string
    if (typeof row.google_hours === 'string' && row.google_hours.trim()) entry.googleHours = row.google_hours as string
    if (typeof row.price_level === 'string' && GOOGLE_PRICE[row.price_level]) entry.priceLevel = GOOGLE_PRICE[row.price_level]
    if (typeof row.description === 'string' && row.description.trim()) entry.description = row.description.trim()
    const attrs = (row.attributes as { available_attributes?: Record<string, string[]> } | null)?.available_attributes
    const flags = deriveFlags(attrs)
    if (flags.length > 0) entry.flags = flags
    const menu = summariseMenu(row.services)
    if (menu) entry.menu = menu
    if (Object.keys(entry).length > 0) map[row.venue_key as string] = entry
  }
  return map
}

const fetchCuisineEnrichmentCached = unstable_cache(
  _fetchRestaurantEnrichment,
  ['restaurant-enrichment-v14'], // v14: ei tiivistelmää jos ruoalta puuttuvat hinnat
  { revalidate: 3600 }
)

// ── JUURI AVATUT, JOITA OSM EI VIELÄ TUNNE ────────────────
//
// Anniskeluluparekisteri tuntee 86 uutta helsinkiläistä ravintolaa, mutta
// OpenStreetMapissa niistä on 12 — kartoittajat ehtivät paikalle viikkoja
// avaamisen jälkeen. Ilman tätä sivulta puuttuisivat juuri kiinnostavimmat
// tulokkaat. Loput kentät haetaan Googlesta viikkoajossa; ks.
// scripts/fetch-new-openings.ts ja sen neljä tarkistusta.

interface RawOpening {
  key: string; name: string; address: string; lat: number; lon: number
  image: string | null; www: string | null; phone: string | null
  category: string | null; cuisineCategories: string[]
  openingHours: string | null; priceLevel: string | null
  googleRating: number | null; reviewCount: number | null
  openedAt: string; fetchedAt: string
}

/** Googlen kategoria → sovelluksen tyyppi. Järjestys ratkaisee: yökerho ennen
 *  baaria, koska "Yökerho ja baari" on yökerho. */
function openingType(category: string | null): Restaurant['type'] {
  const c = (category ?? '').toLowerCase()
  if (/yökerho|nightclub|disco/.test(c)) return 'yokerho'
  if (/kahvila|kahvipaahtimo|konditoria|leipomo|caf[eé]|jäätelö/.test(c)) return 'kahvila'
  if (/baari|pubi|\bbar\b|panimo|brewery/.test(c)) return 'baari'
  return 'ravintola'
}

function newOpeningRestaurants(): Restaurant[] {
  const rows = (openingData as { openings?: RawOpening[] })?.openings
  if (!Array.isArray(rows)) return []
  const out: Restaurant[] = []
  for (const o of rows) {
    if (!o?.name || typeof o.lat !== 'number' || typeof o.lon !== 'number') continue
    out.push({
      // Tunniste erottuu OSM:n omista (`osm-n…`), jotta lähde näkyy id:stä.
      id: `uusi-${o.key.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}`,
      name: o.name,
      // Googlen kategoria on ihmisluettava ja tarkempi kuin OSM:n cuisine-tagi.
      description: o.category ?? '',
      cuisines: o.category ? [o.category] : [],
      cuisineCategories: Array.isArray(o.cuisineCategories) ? o.cuisineCategories : [],
      address: o.address,
      city: 'Helsinki',
      lat: o.lat,
      lon: o.lon,
      image: o.image && !DEAD_IMAGES.has(o.image) ? o.image : null,
      www: o.www,
      phone: o.phone,
      type: openingType(o.category),
      ...(o.priceLevel && GOOGLE_PRICE[o.priceLevel] ? { priceRange: GOOGLE_PRICE[o.priceLevel] } : {}),
      ...(o.openingHours ? { openingHours: o.openingHours, hoursSource: 'google' as const } : {}),
      ...(typeof o.googleRating === 'number' ? { googleRating: o.googleRating } : {}),
      ...(typeof o.reviewCount === 'number' ? { reviewCount: o.reviewCount } : {}),
    })
  }
  return out
}

// ── Route handler ─────────────────────────────────────────

// Kylmä rakennus (otoksen luku Storagesta + rikastus) kestää muutaman
// sekunnin; 60 s on varaa Storagen ja Supabasen hitaimmalle hetkelle. Ennen
// 30.10.2026 tässä odotettiin Overpassia (16–60 s).
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')?.toLowerCase().trim() ?? ''
  const category = req.nextUrl.searchParams.get('category') ?? ''
  const type = req.nextUrl.searchParams.get('type') ?? ''
  const priceMax = parseInt(req.nextUrl.searchParams.get('priceMax') ?? '0') || 0
  const featured = req.nextUrl.searchParams.get('featured') === '1'

  const [osmTila, enrichmentMap] = await Promise.all([
    fetchOSMCachedTila(),
    // Rikastuksen kaatuminen ei saa kaataa koko ravintolalistaa: tämä pyyntö
    // palvellaan ilman rikastusta, ja koska heitto ohitti välimuistin,
    // seuraava pyyntö hakee uudelleen — vika korjaantuu itsestään minuutissa
    // eikä myrkytä tuntia (ks. vajausvartija _fetchRestaurantEnrichmentissä).
    fetchCuisineEnrichmentCached().catch((e): Record<string, RestaurantEnrichment> => {
      console.error('[restaurants] rikastus ohitettu tältä pyynnöltä:', e)
      return {}
    }),
  ])

  // Juuri avatut paikat, joita OSM ei vielä tunne, liitetään mukaan ENNEN
  // duplikaattien poistoa. Näin kun kartoittajat lisäävät paikan myöhemmin,
  // kortti ei kahdennu vaan tietorikkaampi voittaa.
  const osmListRawWithNew = [...osmTila.lista, ...newOpeningRestaurants()]

  // Sama paikka voi olla OSM:ssä kahtena kohteena. Se ei näkynyt 3583 kortin
  // luettelossa, mutta kuratoidussa kärjessä näkyy heti: "Shelter" ja "shelter"
  // olivat sijoilla 21 ja 30, 17 metrin päässä toisistaan. Ks. lib/osm-dedupe.ts.
  const osmList = dedupeOsmVenues(osmListRawWithNew)

  // Count venues per name — chains share one venue_ratings row (keyed by name),
  // so a single Google-hours string must NOT override every outlet's own hours
  // (they differ per location). Only apply Google hours to UNIQUE names.
  const nameCounts = new Map<string, number>()
  for (const r of osmList) {
    const k = r.name.toLowerCase().trim()
    nameCounts.set(k, (nameCounts.get(k) ?? 0) + 1)
  }

  // Apply Supabase enrichment: cuisine categories, Google ratings, sub-categories
  const restaurants_enriched = osmList.map(r => {
    const key = r.name.toLowerCase().trim()
    const enriched = enrichmentMap[key]
    const pakotettuTyyppi = haePakotettuTyyppi(r.name)
    if (!enriched && !pakotettuTyyppi) return r
    const updates: Partial<typeof r> = {}
    if (pakotettuTyyppi) updates.type = pakotettuTyyppi
    if (!enriched) return { ...r, ...updates }
    if (r.cuisineCategories.length === 0 && enriched.cuisineCategories) {
      updates.cuisineCategories = enriched.cuisineCategories
    }
    if (enriched.googleRating) updates.googleRating = enriched.googleRating
    if (enriched.reviewCount) updates.reviewCount = enriched.reviewCount
    if (enriched.subCategories) updates.subCategories = enriched.subCategories
    // Liput koskevat PAIKKAA, eivät nimeä — mutta venue_ratings on nimipohjainen,
    // joten ketjun jokainen toimipiste saisi saman lipun. Sama rajaus kuin
    // aukioloissa ja kuvauksessa: vain uniikkinimiset.
    if (enriched.flags && nameCounts.get(r.name.toLowerCase().trim()) === 1) updates.flags = enriched.flags
    // Ruokalista SALLITAAN myös ketjuille: Subwayn lista on aidosti sama joka
    // toimipisteessä, toisin kuin aukioloajat. Saman nimen toistot karsitaan
    // näkymässä, ei täällä.
    if (enriched.menu) updates.menu = enriched.menu
    if (enriched.imageUrl && !r.image && !DEAD_IMAGES.has(enriched.imageUrl)) updates.image = enriched.imageUrl
    // Real Google price level overrides the OSM heuristics (cafe→2, pizza→1),
    // but hand-curated fine-dining stays: heuristics never produce ≥3, so an
    // existing 3–4 is always Michelin/award-supplement data — Google's coarse
    // "moderate" bucket must not downgrade e.g. Nolla/Nokka/Gaijin back to €€.
    if (enriched.priceLevel && !(r.priceRange && r.priceRange >= 3)) updates.priceRange = enriched.priceLevel
    // Googlen tiivistelmä VAIN uniikkinimisille (ketjut jakavat yhden rivin →
    // väärä kuvaus voisi päätyä väärälle paikalle — sama sääntö kuin aukioloissa).
    // Kuratoitu toimitusteksti (r.blurb) voittaa aina.
    if (enriched.description && !r.blurb && nameCounts.get(r.name.toLowerCase().trim()) === 1) {
      updates.blurb = enriched.description
    }
    // Google opening hours override OSM — OSM restaurant hours are frequently
    // stale (venue open Sundays in OSM but closed per Google). Google wins,
    // but ONLY for unique names (chains share one row → would misapply).
    if (enriched.googleHours && nameCounts.get(r.name.toLowerCase().trim()) === 1) {
      updates.openingHours = enriched.googleHours
      updates.hoursSource = 'google'
    } else if (r.openingHours) {
      updates.hoursSource = 'osm'
    }
    return Object.keys(updates).length > 0 ? { ...r, ...updates } : r
  })

  // Omistajan piilottamat paikat pois ennen mitään muuta (lib/piilotetut-paikat).
  // Suodatus on välimuistikerrosten jälkeen, joten lista vaikuttaa heti
  // julkaisusta ilman välimuistiavaimen vaihtoa.
  let restaurants = restaurants_enriched.filter((r) => !onPiilotettu(r))

  // Kuvien varajärjestys: OSM-kuva → elävä Google-kuva (yllä) → oman
  // NETTISIVUN esittelykuva. Google-kuvista 49 % oli lahonnut (mitattu
  // 24.8.2026), joten tämä kerros pitää kortit kuvallisina ilmaiseksi ja
  // laillisesti siististi — kuva on ravintolan itse jakoihin valitsema.
  restaurants = restaurants.map((r) => {
    if (r.image || !r.www) return r
    const og = WEBSITE_IMAGES[r.www.trim()]
    return og && !DEAD_IMAGES.has(og) ? { ...r, image: og } : r
  })

  if (featured) {
    restaurants = restaurants.filter(r => r.featured)
  }
  if (category && category !== 'all') {
    if (category === 'awarded') {
      restaurants = restaurants.filter(r => r.featured)
    } else {
      restaurants = restaurants.filter(r => r.cuisineCategories.includes(category))
    }
  }
  if (type && type !== 'all') {
    restaurants = restaurants.filter(r => r.type === type)
  }
  if (priceMax > 0) {
    restaurants = restaurants.filter(r => !r.priceRange || r.priceRange <= priceMax)
  }
  if (q) {
    restaurants = restaurants.filter(r =>
      r.name.toLowerCase().includes(q) ||
      r.address.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q)
    )
  }

  // ── SYYT ─────────────────────────────────────────────────────────────────
  // Paikka nousee kärkeen vain jos jollakulla ulkopuolisella on syy nostaa se:
  // Michelin-opas, Suomen 50 parasta, Vuoden ravintola, Time Out tai tuore
  // anniskelulupa. Syytä ei koskaan keksitä täällä — se tulee nimetystä
  // lähteestä linkkeineen. Ks. lib/restaurant-reasons.ts.
  const reasonsToday = new Date()
  const reasonFile = reasonData as unknown as ReasonFile
  restaurants = restaurants.map((r) => {
    const reasons = matchReasons(r, reasonFile.byName, {
      uniqueName: nameCounts.get(r.name.toLowerCase().trim()) === 1,
    })
    return reasons.length ? { ...r, reasons } : r
  })

  // ── HUIPPUARVIOIDUT ───────────────────────────────────────────────────────
  // Neljä muuta syytä tulevat ulkopuolisilta: Michelin, Suomen 50 parasta,
  // Vuoden ravintola, anniskelulupa. Ne kaikki ohittavat pelkän arvostelun,
  // joten kaupungin arvostetuimmat paikat jäivät kokonaan kärjen ulkopuolelle —
  // 99 TopMeal 4,9 (1978 arvostelua) ei mahtunut kuuteenkymmeneen.
  //
  // Se on oma syynsä: tuhat ihmistä on käynyt ja antanut lähes täydet pisteet.
  // Todiste on arvostelut itse, ei ulkopuolinen taho.
  //
  // KEBABPIZZERIAT EIVÄT KELPAA. Omistaja: "en halua sinne pizzakebab
  // paikkoja… tarkoitin kebabpizzerioita jotka eivät ole varsinaisia
  // ravintoloita" — artesaani- ja napolipizza sen sijaan kelpaavat. Ero on
  // datassa selvä ja mitattu: klassisella kebabpizzerialla on OSM:ssä SEKÄ
  // pizza ETTÄ kebab (88 paikkaa: Nemrut pizza kebab, King Kebab, Espital
  // Pizza Kebab, Ravello), kun taas Artesaanipizzaa, La Pinsa Romana, Uuno
  // Pinza ja Alby's Pizzeria ovat pelkkää pizzaa.
  const TOP_RATED_PER_TYPE = 30
  /** Alaraja, jottei harvalukuinen tyyppi saa merkkiä heikoilla paikoilla. */
  const TOP_RATED_MIN = 0.85

  const isKebabPizzeria = (r: Restaurant) => {
    const c = r.cuisineCategories ?? []
    return c.includes('kebab')
  }

  {
    const byType = new Map<string, { r: Restaurant; c: number }[]>()
    for (const r of restaurants) {
      if (r.reasons?.length) continue          // ulkopuolinen syy voittaa aina
      if (r.type === 'pikaruoka' || r.type === 'muu') continue
      if (isKebabPizzeria(r)) continue
      const c = credibilityScore(r.googleRating, r.reviewCount)
      if (c < TOP_RATED_MIN) continue
      const list = byType.get(r.type)
      if (list) list.push({ r, c })
      else byType.set(r.type, [{ r, c }])
    }
    const chosen = new Set<string>()
    for (const list of byType.values()) {
      list.sort((a, b) => b.c - a.c)
      for (const x of list.slice(0, TOP_RATED_PER_TYPE)) chosen.add(x.r.id)
    }
    if (chosen.size) {
      restaurants = restaurants.map((r) =>
        chosen.has(r.id)
          ? {
              ...r,
              reasons: [{
                kind: 'huippuarvio' as const,
                label: 'Helsingin arvostetuimpia',
                source: 'Google-arvostelut',
              }],
            }
          : r,
      )
    }
  }

  // ── UUTISET KORTTEIHIN ────────────────────────────────────────────────────
  // Tuore lehtijuttu paikasta — tarjous, erikoisillallinen, avajaiset — liitetään
  // suoraan sen ravintolan syihin. Yleinen artikkelikaruselli on poistettu:
  // uutinen näkyy vain siinä kortissa jota se koskee, ja nostaa kortin kärkeen
  // (ks. interleaveReasoned) niin kauan kuin juttu on alle 14 pv vanha.
  //
  // try/catch koko lohkon ympärillä: uutisten puuttuminen tai Google Newsin
  // häiriö EI KOSKAAN saa kaataa ravintolalistaa.
  try {
    const news = await fetchRestaurantNews()
    const matches = matchNewsToRestaurants(news, restaurants)
    if (matches.length) {
      const byId = new Map(matches.map((m) => [m.restaurantId, m]))
      restaurants = restaurants.map((r) => {
        const m = byId.get(r.id)
        if (!m) return r
        const reason = toNewsReason(m, reasonsToday)
        if (!reason) return r
        return { ...r, reasons: [...(r.reasons ?? []), reason] }
      })
    }
  } catch {
    // ei uutisia tällä kertaa — lista toimii normaalisti
  }

  // SYNTEETTINEN KORTTI ON OLEMASSA VAIN SYYN TAKIA. Jos `matchReasons` ei anna
  // sille uutuussyytä, se ei kuulu sivulle lainkaan — muuten sinne jäisi
  // satunnainen paikka ilman perustetta. Näin uutuuden vartijat (osoiteosuma,
  // arvostelukatto) pätevät automaattisesti myös näihin kortteihin.
  //
  // Mitattu: "Bar & Night Club Luck Lady" sai luvan 1.9.2026 mutta sillä on 358
  // arvostelua — arvostelukatto pudottaa syyn, ja tämä pudottaa kortin.
  restaurants = restaurants.filter(
    (r) => !r.id.startsWith('uusi-') || r.reasons?.some((x) => x.kind === 'uusi'),
  )

  restaurants.sort((a, b) => {
    // 1. SYY ENNEN KAIKKEA MUUTA. Ilman tätä järjestys oli Google-arvosana,
    //    joka nostaa halvan hyvän ruoan ja hautaa fine diningin — mitattu:
    //    Grön (2★) oli sijalla 269, Nolla sijalla 416, Gaijin sijalla 1323.
    const wa = a.reasons ? reasonsWeight(a.reasons, reasonsToday) : 0
    const wb = b.reasons ? reasonsWeight(b.reasons, reasonsToday) : 0
    if (wa !== wb) return wb - wa
    // 2. Michelin ja kuratoitu nosto.
    const starsA = a.michelinStars ?? 0, starsB = b.michelinStars ?? 0
    if (starsA !== starsB) return starsB - starsA
    const featA = a.featured ? 1 : 0, featB = b.featured ? 1 : 0
    if (featA !== featB) return featB - featA
    // 3. Sitten USKOTTAVUUS — sama mitta kuin näkymässä (lib/credibility.ts),
    //    jottei palvelin ja selain järjestä samaa listaa eri tavalla. Ennen
    //    tässä oli datan täydellisyys (onko osoite, www, puhelin), joka ei
    //    kerro paikasta mitään.
    const ca = credibilityScore(a.googleRating, a.reviewCount)
    const cb = credibilityScore(b.googleRating, b.reviewCount)
    if (cb !== ca) return cb - ca
    // 4. Tasapelissä se josta tiedetään enemmän.
    const complete = (r: Restaurant) =>
      (r.address ? 2 : 0) + (r.www ? 1 : 0) + (r.phone ? 1 : 0) + (r.description ? 1 : 0)
    return complete(b) - complete(a)
  })

  // Build cuisine category distribution for the frontend
  const categoryCount: Record<string, number> = {}
  for (const r of restaurants_enriched) {
    for (const cat of r.cuisineCategories) {
      categoryCount[cat] = (categoryCount[cat] ?? 0) + 1
    }
  }

  return NextResponse.json({
    restaurants,
    total: restaurants.length,
    categoryCount,
    // Otoksen alkuperä ja ikä vianetsintään (sama kenttä kuin /api/activities).
    otos: osmTila.otos,
  }, {
    headers: {
      // NOPEUS (mitattu 4.9.2026): ilman tätä x-vercel-cache oli MISS joka
      // pyynnöllä ja kylmä kutsu (deployn/tunnin jälkeen) kesti 16 s — se osui
      // aina jollekulle käyttäjälle. s-maxage antaa Vercelin reunan palvella
      // vastauksen millisekunneissa ja stale-while-revalidate päivittää sen
      // taustalla, joten kylmä rakennus ei enää koskaan näy kävijälle.
      // max-age=300 antaa selaimen käyttää jo ladattua kopiota — etusivun
      // esilataus ja Ravintolat-välilehden haku eivät lataa 2,3 Mt kahdesti.
      // Tuoreus ei heikkene: rikastus oli jo ennestään tunnin välimuistissa.
      //
      // POHJAOTOS (Storage ei vastannut tai otosta ei vielä ole) on täysi lista
      // mutta päivän tai pari vanhempi: 5 min reunavälimuisti, jotta Storagen
      // toipuminen näkyy pian, eikä selain tallenna sitä. Aiempi 99 paikan
      // Overpass-varalista on poistettu (mitattu 4.10.2026: se eli reunalla
      // 661 s vaikka OSM oli jo toipunut) — nyt mikään polku ei palauta
      // vajaata listaa. Sama periaate kuin /api/activities.
      'Cache-Control': osmTila.otos.lahde === 'pohja'
        ? 'public, max-age=0, s-maxage=300'
        : 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
