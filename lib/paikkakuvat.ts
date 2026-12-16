// Paikan kuva tapahtumalle, jolla ei ole omaa kuvaa.
//
// MIKSI (omistaja 16.12.2026: "voiko kaikille keikkapaikoille ... hakea
// keikkapaikan kuvan jos ei ole bändikuvaa? se voisi olla parempi kuin tuo
// joku kitara"). Mitattu 16.12.2026–14.1.2027: 1 831 tapahtumasta 823 oli
// ilman kuvaa, 249 eri paikassa (Lepakkomies ja Tanssin talo 21, Lapinlahden
// Lähde 13, Juttutupa 12 ...). Kuvaton kortti näytti lajin emojin väripohjalla.
//
// MISTÄ KUVA TULEE (scripts/rakenna-paikkakuvat.ts kokoaa data/paikkakuvat.json):
//  1. Sovelluksen omista ravintola- ja baaritiedoista, kun paikka on siellä
//     kuvan kanssa (Post Bar, Juttutupa, Rymy-Eetu ...).
//  2. Käsin hyväksytystä listasta (PAIKKOJEN_KUVAT alla): paikan omalta
//     sivulta silmällä valittu kuva (Lepakkomies, Taidehalli, Tanssin talo).
//
// KAKSI SÄÄNTÖÄ, JOTKA PITÄVÄT:
//  - Paikan kuva EI ole tapahtuman kuva. Se kulkee omassa kentässään
//    (Event.paikanKuva), joten se ei nosta tapahtumaa syötteen kärkeen
//    (lib/syote valitseKarki vaatii tapahtuman oman ison kuvan) eikä kelpaa
//    muuallakaan tapahtuman kuvaksi.
//  - Kortissa se näytetään pienessä kehyksessä, ei koko leveydellä: viikon
//    seitsemän Lepakkomiehen keikkaa näyttäisivät muuten saman ison kuvan
//    seitsemän kertaa, ja bändin oma kuva erottuu paikan kuvasta.
//
// Tässä tiedostossa on puhdas logiikka (testit scripts/test-categories.ts).

import paikkakuvat from '@/data/paikkakuvat.json'

/** Paikan nimi vertailumuotoon: pienet kirjaimet, tarkkeet ja välimerkit
 *  pois. Tietovisarivien viikonpäivätarkenne putoaa ("Pub Paussi,
 *  keskiviikko", "Ski Hill Street Bar (perjantai)", "All Star, pe"). */
const VIIKONPAIVA = '(?:maanantai|tiistai|keskiviikko|torstai|perjantai|lauantai|sunnuntai|ma|ti|ke|to|pe|la|su)'
const TARKENNE = new RegExp(`(?:,\\s*${VIIKONPAIVA}\\b.*|\\s*\\(${VIIKONPAIVA}\\)\\s*)$`, 'i')
export function paikkaAvain(nimi: string | null | undefined): string {
  return (nimi ?? '')
    .replace(TARKENNE, '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const KUVAT = (paikkakuvat as { kuvat: Record<string, string> }).kuvat

/** Paikan kuva nimen perusteella, tai null. */
export function etsiPaikanKuva(nimi: string | null | undefined, kuvat: Record<string, string> = KUVAT): string | null {
  const k = paikkaAvain(nimi)
  return k ? (kuvat[k] ?? null) : null
}

export interface PaikkaEhdokas { name: string; lat?: number | null; lon?: number | null; image?: string | null; www?: string | null }

const metrit = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180, R = 6371000
  const dp = (b.lat - a.lat) * r, dl = (b.lon - a.lon) * r
  return 2 * R * Math.asin(Math.sqrt(Math.sin(dp / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dl / 2) ** 2))
}

/** Samanniminen paikka saa olla näin kaukana: lähteiden koordinaatit heittävät
 *  (16.12.2026: Juttutupa 432 m, Post Bar 546 m, Lepakkomies 586 m, Siltanen
 *  641 m samasta paikasta kahdessa lähteessä). */
export const SAMA_NIMI_ENINTAAN_M = 2000
/** Nimen alku täsmää ("Bricco, Kalevankatu" = "Bricco"): tiukempi raja. */
export const ALKU_ENINTAAN_M = 1000

/** Etsii tapahtumapaikalle saman paikan ravintola- ja baaritiedoista.
 *  - Sama nimi (vertailumuodossa): kelpaa, ellei etäisyys ole yli 2 km.
 *  - Paikan nimi ALKAA ravintolan nimellä ja jatkuu tarkenteella: kelpaa,
 *    kun ravintolan nimi on vähintään 5 merkkiä ja etäisyys enintään 1 km.
 *    Ilman koordinaatteja vain, kun tarkenne on erotettu pilkulla tai
 *    sulkeilla ("Kellotorni, Helsingin päärautatieasema"): pelkkä yhteinen
 *    alkusana ("Bar Loose" / "Bar Molotow") ei riitä.
 *  Sama nimi voittaa alkutäsmäyksen, lähempi kauemman. */
export function valitsePaikka<T extends PaikkaEhdokas>(
  paikka: { nimi: string; lat?: number | null; lon?: number | null }, ehdokkaat: readonly T[],
): T | null {
  const a = paikkaAvain(paikka.nimi)
  if (a.length < 3) return null
  const sijainti = paikka.lat != null && paikka.lon != null ? { lat: paikka.lat, lon: paikka.lon } : null
  const erotettu = /^[^,(]+[,(]/.test(paikka.nimi)
  let paras: { e: T; sama: boolean; m: number } | null = null
  for (const e of ehdokkaat) {
    const b = paikkaAvain(e.name)
    if (b.length < 3) continue
    const sama = a === b
    const alku = !sama && b.length >= 5 && a.startsWith(`${b} `)
    if (!sama && !alku) continue
    const m = sijainti && e.lat != null && e.lon != null ? metrit(sijainti, { lat: e.lat, lon: e.lon }) : null
    if (m !== null && m > (sama ? SAMA_NIMI_ENINTAAN_M : ALKU_ENINTAAN_M)) continue
    if (m === null && alku && !erotettu) continue
    const ehd = { e, sama, m: m ?? Infinity }
    if (!paras || (ehd.sama && !paras.sama) || (ehd.sama === paras.sama && ehd.m < paras.m)) paras = ehd
  }
  return paras?.e ?? null
}

/** KÄSIN HYVÄKSYTYT KUVAT paikoille, joita ei ole omissa tiedoissa kuvan
 *  kanssa. Jokainen on katsottu silmällä paikan omalta sivulta (16.12.2026):
 *  julkisivu, sali tai rakennus, ei logo eikä yksittäisen tapahtuman juliste.
 *
 *  MIKSI EI AUTOMAATTISTA HAKUA. Kokeilin hakea jokaisen paikan etusivun
 *  jakokuvan (og:image). Yhdeksästä tuloksesta neljä oli kelvottomia: Käpylän
 *  Kylätalon viikko-ohjelma tekstinä, Semifinalin tilalla Tavastian
 *  kuviotausta, logoja. Lisäksi tärkeimmillä keikkapaikoilla ei ollut
 *  jakokuvaa lainkaan (Lepakkomies, Kuudes Linja, Olarin Panimo, Apollo).
 *  Paikan kuva näkyy jokaisessa sen kuvattomassa tapahtumassa, joten väärä
 *  kuva toistuisi kymmeniä kertoja: valinta tehdään käsin.
 *
 *  Kokeiltu ja hylätty: Olarin Panimo (sivulla vain oluttölkkien kuvitusta),
 *  Apollo Live Club ja Siltanen (vain tapahtumajulisteita), Kuudes Linja ja
 *  GTC Cafe (etusivulla ei valokuvia), Kannusali (kaupungin yleiskuva). */
export const PAIKKOJEN_KUVAT: Record<string, string> = {
  'Lepakkomies': 'https://www.lepis.fi/wp-content/uploads/2019/10/tester-27-1024x683.jpg',
  'Taidehalli': 'https://taidehalli.fi/wp-content/uploads/2019/02/MG_9432-1024x682.jpg',
  'Tanssin talo': 'https://images.tanssintalo.fi/production/TANSSIN-TALO-c-Hannu-Rytky-05.jpg?w=800&h=418&q=82&auto=format&fit=crop&dm=1638292248&s=e6bcfe1279b342609468e4cce56c4b51',
  'Lapinlahden Lähde': 'https://lapinlahdenlahde.fi/wp-content/uploads/Lapinlahden-lahde-kuva1-2-2-aerial-1.jpg',
  'Suomen luontokeskus Haltia': 'https://haltia.com/wp-content/uploads/2020/08/haltia.jpg',
  'Sellosali': 'https://admin.espoo.fi/sites/default/files/styles/meta_image/public/2025-01/BESS_27092024_yleis%C3%B62_herokuva.jpg?itok=nIFjwIR5',
}

/** Omien tietojen kuvista kelpaavat automaattisesti vain oman kuvavaraston
 *  valokuvat (paikan oikeita kuvia). Muualta linkitetyt kuvat ovat joskus
 *  logoja tai mainoksia: nämä paikat on katsottu ja hylätty (16.12.2026:
 *  logo, tekstimainos tai paikkaan liittymätön kuva). Skripti tulostaa uudet
 *  ulkopuoliset kuvat tarkistettaviksi. */
export const EI_PAIKAN_KUVAA: readonly string[] = ['Kannel Krouvi', 'Ravintola Mexi', 'Rymy-Eetu', 'Shamrock Vantaa', 'Ukko Munkki']

/** Onko kuva omassa kuvavarastossa (tarkistettu valokuva paikasta). */
export const onOmaKuva = (url: string): boolean => /\/storage\/v1\/object\/public\/venue-images\//.test(url)
