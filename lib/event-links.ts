import { helsinkiDateOf } from './helsinki-time'
// Mihin tapahtumasta saa linkittää ja mihin ei.
//
// 1) OMA TAPAHTUMASIVU: /e/[id] osaa ratkaista vain tietyt id-muodot
//    (app/e/[id]/page.tsx getEventData). Aiemmin tätä pääteltiin source-
//    kentästä, mutta stadissa-lähde merkitsee tapahtumansa 'linked-events'-
//    lähteeksi → /e/stadissa-116290 oli 404 ja JOKAINEN jako sellaisesta
//    tapahtumasta vei rikkinäiselle sivulle (mitattu 25.8.2026: 189/189).
//    Nyt katsotaan id-muotoa, joka on se mitä resolveri oikeasti tukee.
//
// 2) KILPAILIJAT: sovellus ei saa ohjata käyttäjää toiseen Helsinki-
//    tapahtumakalenteriin juuri sillä hetkellä kun tämä on päättämässä
//    lähtevänsä (omistaja 25.8.2026). Jos ainoa tiedossa oleva osoite on
//    kilpailijan, jaetaan oma etusivu — ei koskaan kilpailijan sivua.

/** Kilpailevat tapahtumakalenterit: linkkejä näihin ei jaeta eteenpäin, ja
 *  dedupissa mikä tahansa muu lähde saa korvata näiden osoitteen. */
const COMPETITOR_HOSTS = [
  'stadissa.fi',
  'menokone.hs.fi',
  'meno.hs.fi',
]

export function isCompetitorUrl(url: string | null | undefined): boolean {
  if (!url) return false
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return false
  }
  return COMPETITOR_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))
}

/** Ratkaiseeko /e/[id] tämän tapahtuman? Vastaa app/e/[id]/page.tsx:n
 *  getEventData-reititystä: tm-*, festival-* ja LinkedEventsin "lähde:tunnus"
 *  -muotoiset id:t. Skrapattujen lähteiden id:t (stadissa-*, venue-*, lippu-*)
 *  EIVÄT ratkea — niille ei saa tuottaa crawlattavaa linkkiä eikä jakolinkkiä. */
/** LinkedEvents-tunniste: "helsinki:agqa74rrka" — kirjaimia, kaksoispiste,
 *  tunnus. Yhdysviivallinen ETULIITE (museum-helsinki:…) on skraperin oma id.
 *
 *  Tunnusosassa yhdysviiva sallitaan vain niille julkaisijoille, jotka sitä
 *  LinkedEventsissä käyttävät (mitattu 3.12.2026: hko:2-4304,
 *  elo:<uuid>, jiiri:<uuid>, lippupiste:serie-…). Ilman tätä HKO:n konsertit
 *  olivat sivukartalla mutta /e/-sivu vastasi 404 — Search Console raportoi
 *  ne kohdassa "Ei löydy (404)". Yleistä yhdysviivasääntöä EI käytetä, koska
 *  skrapereilla on omia kaksoispistetunnisteita (avaus:…, nayttely:…, osm:…). */
export const LE_TUNNISTE = /^(?:[a-z_]+:[a-z0-9]+|(?:hko|elo|jiiri|lippupiste):[a-z0-9-]+)$/i

export function hasOwnEventPage(e: { id: string }): boolean {
  const id = e.id
  if (id.startsWith('tm-') || id.startsWith('festival-')) return true
  // Käsin lisätty (lib/kasin-lisatyt): sivu rakennetaan suoraan tietotiedostosta.
  if (id.startsWith('oma-')) return true
  if (id.startsWith('rss-') || id.startsWith('recurring-')) return false
  return LE_TUNNISTE.test(id)
}

/** Lähteen linkki kelvolliseksi verkko-osoitteeksi, tai null.
 *
 *  Search Console 21.11.2026: "Virheellinen URL-osoite kentässä url"
 *  (Tapahtumat: strukturoitu data). Lähteistä tuli kolmenlaista roskaa, joka
 *  päätyi sellaisenaan linkkeihin ja JSON-LD:hen: HKO:n rajapinnan
 *  paikkamerkki "route:&lt;nolink&gt;" ilmaistapahtumilla, LinkedEventsin
 *  välilyönti alussa (" https://www.santasfarm.fi/") ja iso alkukirjain
 *  ("Http://www.tiketti.fi/…"). Välilyönnit pois (sisäiset → %20), skeema
 *  pienellä, &amp; puretaan; kaikki muu kuin http(s)-osoite pisteellisellä
 *  isäntänimellä hylätään, jolloin tapahtuma näkyy ilman rikkinäistä linkkiä. */
export function siistiLinkki(url: string | null | undefined): string | null {
  if (!url) return null
  const u = url.trim().replace(/&amp;/gi, '&').replace(/\s/g, '%20')
  const m = u.match(/^(https?):\/\/([^/?#]+)(.*)$/i)
  if (!m || !m[2].includes('.')) return null
  return `${m[1].toLowerCase()}://${m[2]}${m[3]}`
}

/** Pelkkä maksunkeruulinkki (MobilePay-lippaan pay-in-QR-sivu) ei ole
 *  tapahtuman infosivu eikä lippukauppa — "Lue lisää" ei saa pudottaa
 *  käyttäjää suoraan "Lähetä rahaa lippaaseen" -näkymään (todettu
 *  tuotannosta 6.9.2026: LinkedEvents-järjestäjä oli laittanut offerin
 *  urliksi qr.mobilepay.fi-lippaan; hintateksti "10 € (Mobile Pay)" kertoo
 *  maksutavan jo valmiiksi). */
export function onMaksunkeruuUrl(url: string | null | undefined): boolean {
  if (!url) return false
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    return h === 'qr.mobilepay.fi'
  } catch {
    return false
  }
}

/** Osoite jonka jakaminen ohjaa AINA sovellukseen (omistaja 28.9.2026:
 *  "haluan aina että linkki vie sovellukseen jotta käyttäjä voi alkaa
 *  käyttämään sovellusta"). /e/[id] avaa sovelluksen infokortti valmiiksi
 *  auki. Tapahtumalle jolla on oma lähdesivu (LinkedEvents, Ticketmaster,
 *  festivaali) riittää tunniste; muille mukaan päivä (?d=), jolla sivu
 *  löytää tapahtuman koosteesta, jos jakohetken tilannekuvaa ei ole
 *  (lib/jaettu-tapahtuma). Aiempi versio (25.8.2026) ohjasi muut
 *  järjestäjän sivulle — se oli 404-korjaus, ei tavoite. */
export function shareUrlFor(e: { id: string; startTime?: string | null }, base: string, lang: 'fi' | 'en' = 'fi'): string {
  // Englanninkielinen jakosivu elää /en/e/-polussa (app/en/e), jolloin
  // vastaanottaja saa paneelin ja tekstit englanniksi (omistaja 4.11.2026).
  const polku = `${base}${lang === 'en' ? '/en' : ''}/e/${encodeURIComponent(e.id)}`
  if (hasOwnEventPage(e)) return polku
  let paiva = ''
  try { paiva = e.startTime ? helsinkiDateOf(e.startTime) : '' } catch { paiva = '' }
  return /^\d{4}-\d{2}-\d{2}$/.test(paiva) ? `${polku}?d=${paiva}` : polku
}

/** Tapahtuman ulkoinen linkki, tai null jos ainoa tiedossa oleva veisi
 *  kilpailijalle. Kutsuja näyttää silloin paikan oman sivun tai hakunapin. */
export function externalUrlFor(e: { infoUrl?: string | null; ticketUrl?: string | null }): string | null {
  return [e.ticketUrl, e.infoUrl].find((u) => u && !isCompetitorUrl(u) && !onMaksunkeruuUrl(u)) ?? null
}

/** Mihin infopaneelin päätoiminto vie.
 *
 *  GOOGLE-HAKU POISTETTU 13.9.2026. Se oli tässä viimeisenä oljenkortena
 *  perusteluna että "järjestäjän oma sivu on hakutuloksissa käytännössä aina
 *  kilpailijan listausta ylempänä". Omistaja osoitti sen vääräksi: haulla
 *  "Pirjo Hassinen - Travel Galleria Pirkko-Liisa Topelius Helsinki" tulokset
 *  1 ja 2 olivat HS Menokone ja Stadissa.fi — molemmat juuri ne kalenterit
 *  jotka isCompetitorUrl estää. Nappi siis kiersi oman sääntönsä takaoven
 *  kautta, ja mitattuna se oli suosittu: 52 uloslinkkiklikistä 12 (23 %) meni
 *  google.comiin.
 *
 *  Tilalle EI tullut tyhjää vaan sovelluksen oma toiminto: paikan kaikki
 *  tapahtumat. Se on näille tapahtumille aidosti hyödyllinen — mitattu
 *  3 496 tapahtumasta: tyhjistä korteista 64 % on paikassa jossa on muitakin
 *  tapahtumia — ja käyttäjä jää palveluun sen sijaan että hänet lähetettäisiin
 *  hakuun joka tarjoaa kilpailijaa.
 *
 *  Viimeinen vaihtoehto on EI NAPPIA. Paneelissa on silti aika, paikka,
 *  Kartta, Reittiohjeet ja Lisää suunnitelmaan — kortti ei jää umpikujaksi. */
export type CtaKohde = 'ulkoinen' | 'paikan_sivu' | 'paikan_tapahtumat' | 'ei_nappia'

export function ctaKohde(
  ulkoinen: string | null,
  paikanSivu: string | null,
  paikanTapahtumatSaatavilla: boolean,
): CtaKohde {
  if (ulkoinen) return 'ulkoinen'
  if (paikanSivu) return 'paikan_sivu'
  return paikanTapahtumatSaatavilla ? 'paikan_tapahtumat' : 'ei_nappia'
}
