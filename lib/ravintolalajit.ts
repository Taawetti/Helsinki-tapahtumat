// Ravintolat-välilehden lajit (alakategoriat) ja sääntö, jolla paikka kuuluu
// lajiin. Puhdasta dataa ja logiikkaa (testit scripts/test-categories.ts).
//
// Olivat components/RestaurantsView-tiedostossa. Siirretty 16.12.2026, koska
//  - suunnitelmasivun ravintolalista tarvitsee samat keittiölajit samassa
//    järjestyksessä (lib/suunnitelma-rakennin), eikä se saa tuoda koko
//    Ravintolat-näkymää mukanaan, ja
//  - tekstivarapolun virheet pitää voida testata ("ale" osui nimiin
//    Aleksanterin piha, Fairytale, Kalevan Krouvi).

import type { Restaurant } from './types'
import type { TranslationKey } from './i18n'
import { SUB_TO_DB } from './restaurant-subcats'

export type RestType = 'ruokapaikat' | 'kahvilat' | 'baarit' | 'yokerhot'

export const SUB_CATS: Record<RestType, { id: string; tKey: TranslationKey; emoji: string }[]> = {
  // Järjestys on myös NÄKYVYYSJÄRJESTYS: kategorialaatoista näytetään
  // oletuksena 8 ensimmäistä (etusivun kaava), loput avautuvat napista.
  // Kasvis POISTETTU 3.9.2026 (omistaja; mitattu: kategoriassa oli tasan
  // 1 ravintola) — lähi-itä nostettiin kärkeen sen tilalle (31 paikkaa).
  ruokapaikat: [
    // Suosituimmat ja Michelin ovat KATEGORIOITA (omistaja 3.9.2026):
    // laskeutumissivun 60 kortin seinä muuttui laataksi, ja Michelin on oma
    // hakuaikomuksensa (29 paikkaa: 6 tähteä, 3 Bib, 20 oppaassa — mitattu).
    { id: 'suosituimmat',   tKey: 'restaurants.most_popular', emoji: '⭐' },
    { id: 'michelin',       tKey: 'restaurants.cat_michelin', emoji: '🏵️' },
    { id: 'japanese',       tKey: 'cuisine.japanese',       emoji: '🍣' },
    { id: 'pizza',          tKey: 'cuisine.pizza',          emoji: '🍕' },
    { id: 'italian',        tKey: 'cuisine.italian',        emoji: '🍝' },
    { id: 'asian',          tKey: 'cuisine.asian',          emoji: '🍜' },
    { id: 'middle_eastern', tKey: 'cuisine.middle_eastern', emoji: '🧆' },
    { id: 'awarded',        tKey: 'cuisine.awarded',        emoji: '🏆' },
    { id: 'nordisk',        tKey: 'cuisine.nordisk',        emoji: '🇫🇮' },
    { id: 'burger',         tKey: 'cuisine.burger',         emoji: '🍔' },
    { id: 'seafood',        tKey: 'cuisine.seafood',        emoji: '🐟' },
    { id: 'steak',          tKey: 'cuisine.steak',          emoji: '🥩' },
    { id: 'indian',         tKey: 'cuisine.indian',         emoji: '🍛' },
    { id: 'mexican',        tKey: 'cuisine.mexican',        emoji: '🌮' },
    { id: 'african',        tKey: 'cuisine.african',        emoji: '🌍' },
  ],
  // Kahvilalajit karsittu neljään 16.12.2026 (omistajan hyväksymä ehdotus).
  // Mitattu: 626 kahvilasta 541 ei ollut missään lajissa, ja Boheemit (25),
  // Brunssi (5) ja Erikoiskahvilat (4) olivat joko makuasioita tai lähes
  // tyhjiä. Näkyviin jäivät lajit, joille on selvä peruste: Klassikot,
  // Konditoriat (ent. "Ranskalaiset": leiman säännöstö on patisserie,
  // konditoria, croissant, joten nimi vastaa nyt sisältöä) ja Paahtimot.
  // Leimat boheemit, erikois ja brunssi SÄILYVÄT tietokannassa; ne vain eivät
  // näy valikossa. Kartan kahvilasuodatin (MapView REST_TYPE_ALASUBIT) näyttää
  // samat kolme.
  kahvilat: [
    { id: 'suosituimmat', tKey: 'restaurants.most_popular',     emoji: '⭐' },
    { id: 'klassikot',    tKey: 'restaurants.sub_klassikot',    emoji: '🎩' },
    { id: 'ranskalaiset', tKey: 'restaurants.sub_ranskalaiset', emoji: '🍰' },
    { id: 'paahtimo',     tKey: 'restaurants.sub_paahtimo',     emoji: '🔥' },
  ],
  baarit: [
    { id: 'suosituimmat', tKey: 'restaurants.most_popular', emoji: '⭐' },
    { id: 'cocktail', tKey: 'restaurants.sub_cocktail', emoji: '🍸' },
    { id: 'olut',     tKey: 'restaurants.sub_olut',     emoji: '🍺' },
    // Pubit lisätty 17.12.2026 (omistajan valinta). Olutbaarit on paikoille,
    // joissa olut on pääasia (Kaisla, Bier-Bier, omistajan nimeämät); Pubit
    // kerää korttelibaarit ja irkkupubit. Ilman sitä 150 arvostelluimmasta
    // baarista 26 tunnettua pubia (Molly Malone's, Roskapankki, Sirdie) ei
    // ollut missään lajissa. Kantaleima on 'pubi'.
    { id: 'pubi',     tKey: 'restaurants.sub_pubi',     emoji: '🍻' },
    { id: 'viini',    tKey: 'restaurants.sub_viini',    emoji: '🍷' },
    { id: 'urheilu',  tKey: 'restaurants.sub_urheilu',  emoji: '🏟' },
  ],
  yokerhot: [
    { id: 'suosituimmat', tKey: 'restaurants.most_popular', emoji: '⭐' },
    { id: 'klubi',   tKey: 'restaurants.sub_klubi',   emoji: '🎉' },
    { id: 'karaoke', tKey: 'restaurants.sub_karaoke', emoji: '🎤' },
    { id: 'tekno',   tKey: 'restaurants.sub_tekno',   emoji: '🎧' },
    { id: 'katto',   tKey: 'restaurants.sub_katto',   emoji: '🌃' },
  ],
}

/** Ruokapaikkojen lajit, jotka ovat keittiöitä (r.cuisineCategories), SUB_CATS-
 *  järjestyksessä. Suosituimmat, Michelin ja Palkitut ovat koosteita, eivät
 *  keittiöitä. */
const EI_KEITTIO = new Set(['suosituimmat', 'michelin', 'awarded'])
export const KEITTIOLAJIT = SUB_CATS.ruokapaikat.filter((c) => !EI_KEITTIO.has(c.id))
/** Baarien lajit ilman Suosituimmat-koostetta (suunnitelmasivun lajirivi). */
export const BAARILAJIT = SUB_CATS.baarit.filter((c) => c.id !== 'suosituimmat')

// Name-based overrides that are always definitive regardless of subCategories
const NAME_OVERRIDES: Record<string, RegExp> = {
  karaoke: /karaoke/i,
  tekno:   /tekno|techno/i,
  klubi:   /klubi|nightclub/i,
}

/** Olutbaarin tekstivarapolku (paikat, joilla ei ole kantaleimaa).
 *
 *  Lyhyet sanat vaativat SANARAJAN. Ennen sääntö oli
 *  /olut|craft.beer|ipa|lager|ale|pint|taproom/, ja "ale" osui nimien sisään:
 *  Aleksanterin piha, Fairytale, Pub Aleksis K., Kalevan Krouvi ja
 *  U. Kaleva Bar olivat Olut-listalla (mitattu 16.12.2026: 5 osumaa, kaikki
 *  vääriä). Samaa lajia olevat riskit korjattu samalla:
 *   - "ipa" osuisi sanoihin kuten Kipa tai tulipalo,
 *   - "pint" sanoihin pinta ja Pintxos (One Pint Pub ja Bar PintStop ovat
 *     oikeita osumia ja säilyvät),
 *   - "olut" sanaan Absolut. */
const OLUT_TEKSTI = /(?<!abs)olut|craft.beer|\bipa\b|\blager\b|\bale\b|\bpint(?!a|xo)|taproom/

/** Pubin tekstivarapolku: vain NIMESTÄ (kuvauksessa "pub" on usein Googlen
 *  yleisluokka). "public" ei ole pubi, "Public House" on. */
const PUBI_NIMI = /\bpub\b|\bpubi\b|public house|\bkrouvi\b|kapakka/

export function matchesSubCat(r: Restaurant, restType: RestType, sub: string): boolean {
  if (sub === 'all') return true
  // Suosituimmat on kaikkien tyyppien kategoria: koko pooli, kuratointi on
  // järjestys + katkaisu (TOP_PICKS) selausnäkymässä.
  if (sub === 'suosituimmat') return true

  // ruokapaikat uses cuisine categories — no change needed
  if (restType === 'ruokapaikat') {
    if (sub === 'awarded') return !!r.featured
    // Michelin: oppaan paikat — tähdet, Bib Gourmand, Green tai valikoima.
    if (sub === 'michelin') return !!(r.michelinStars || r.bibGourmand || r.greenMichelin || r.michelinRecommended)
    return r.cuisineCategories.includes(sub)
  }

  const name = r.name.toLowerCase()

  // Name-based overrides always win — "Karaoke Bar X" is always karaoke
  if (NAME_OVERRIDES[sub]?.test(name)) return true

  // Supabase sub_categories is authoritative when present
  const dbKey = SUB_TO_DB[sub] ?? sub
  if (r.subCategories && r.subCategories.length > 0) {
    return r.subCategories.includes(dbKey)
  }

  // Fallback text matching for venues not yet enriched
  const text = `${name} ${r.description}`.toLowerCase()
  if (restType === 'kahvilat') {
    if (sub === 'klassikot') return /klassikko|perintei|1\d{3}|vanha|café fa/.test(text)
    if (sub === 'ranskalaiset') return /ranskala|croque|baguette|patisserie|pâtisserie/.test(text)
    if (sub === 'boheemit') return /boheemi|kirjasto|kirja|luova|indie|alternative/.test(text)
    if (sub === 'erikois') return /specialty|specialt|single.origin|pour.over|v60|aeropress/.test(text)
    if (sub === 'paahtimo') return /paahtim|roastery|paahto/.test(text)
    if (sub === 'brunssi') return /brunssi|brunch/.test(text)
  }
  if (restType === 'baarit') {
    if (sub === 'cocktail') return /cocktail|drinkki|mixolog/.test(text) || r.cuisineCategories.includes('cocktail')
    if (sub === 'olut') return OLUT_TEKSTI.test(text) || r.cuisineCategories.includes('craft_beer')
    if (sub === 'pubi') return PUBI_NIMI.test(name)
    if (sub === 'viini') return /viini|wine|viinikellari|vinoteca/.test(text)
    if (sub === 'urheilu') return /sport|urheilu|hockey|futis|liiga/.test(text)
  }
  if (restType === 'yokerhot') {
    if (sub === 'katto') return /katto|roof|sky/.test(text)
  }
  return false
}
