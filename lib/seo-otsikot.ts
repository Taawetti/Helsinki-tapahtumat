// Laskeutumissivujen hakutulosotsikot (title) ja näkyvät pääotsikot (H1).
//
// MIKSI (11.12.2026, Search Consolen kolmen kuukauden data: 62 700
// näyttökertaa, 1 031 klikkausta). Tarkistus kaikista 152 sivusta:
//  - 81 laskeutumissivulla ainoa H1 oli piilotettu (sr-only) ja monessa oli
//    emoji. Google lukee piilotetun tekstin, mutta antaa näkyvälle otsikolle
//    enemmän painoa, ja sivulla ei ollut yhtään näkyvää pääotsikkoa.
//  - 90 titleä oli yli 60 merkkiä, koska juurilayoutin pohja lisää loppuun
//    " | Mitä tänään Helsinki" (23 merkkiä). Google näyttää noin 60 merkkiä ja
//    katkaisi juuri sen osan, joka kertoo sivun sisällön.
//  - Kategoriasivujen title oli muotoa "Keikka Helsinki – tapahtumat":
//    yksikkö, eikä mitään mitä hakija etsii. /tapahtumat/keikka oli sijalla 35.
//
// PERIAATE. Titlen alku pysyy hakumuodossa "X Helsinki" (sillä sivut jo
// sijoittuvat: /pubivisat 7,7, /tapahtumat/yoelama 10,9), loppu kertoo mitä
// sivulla on. Brändiä ei toisteta titlessä: Google näyttää sivuston nimen
// hakutuloksessa titlen yläpuolella erikseen. H1 on luontevaa suomea.

/** Googlen näyttämä titlen pituus merkkeinä (käytännön raja). */
export const TITLEN_ENIMMAISPITUUS = 60

export interface KategorianOtsikot {
  /** Hakutulosotsikko ilman brändiä, enintään 60 merkkiä. */
  title: string
  /** Sivulla näkyvä pääotsikko. */
  h1: string
}

/** Aihepiirisivut /tapahtumat/<vibe>. Avain on VIBES-tunniste. */
export const KATEGORIAN_OTSIKOT: Record<string, KategorianOtsikot> = {
  keikka:      { title: 'Keikat Helsinki – tämän viikon keikat ja konsertit', h1: 'Keikat Helsingissä' },
  yoelama:     { title: 'Yöelämä Helsinki – klubit ja bileet tänään ja viikonloppuna', h1: 'Yöelämä Helsingissä' },
  baari:       { title: 'Baarit ja pubit Helsinki – tapahtumat ja teemaillat', h1: 'Baarien ja pubien tapahtumat Helsingissä' },
  urheilu:     { title: 'Urheilu Helsinki – ottelut ja urheilutapahtumat', h1: 'Urheilutapahtumat Helsingissä' },
  standup:     { title: 'Stand up Helsinki – tämän viikon stand up -keikat', h1: 'Stand up Helsingissä' },
  museo:       { title: 'Museot Helsinki – näyttelyt ja museotapahtumat', h1: 'Museoiden tapahtumat Helsingissä' },
  lapset:      { title: 'Lasten tapahtumat Helsinki – tekemistä perheille', h1: 'Lasten ja perheiden tapahtumat Helsingissä' },
  tyopaja:     { title: 'Harrastukset ja kurssit Helsinki – työpajat tällä viikolla', h1: 'Harrastukset ja kurssit Helsingissä' },
  teatteri:    { title: 'Teatteri ja tanssi Helsinki – tämän viikon esitykset', h1: 'Teatteri ja tanssi Helsingissä' },
  taide:       { title: 'Taide Helsinki – näyttelyt ja avajaiset', h1: 'Taide ja näyttelyt Helsingissä' },
  festivaali:  { title: 'Festivaalit Helsinki – tulevat festivaalit', h1: 'Festivaalit Helsingissä' },
  underground: { title: 'Underground Helsinki – klubit ja keikat', h1: 'Underground Helsingissä' },
}

/** Aihepiirisivun otsikot; tuntemattomalle tunnisteelle vanha yleinen muoto. */
export function kategorianOtsikot(id: string, label: string): KategorianOtsikot {
  return KATEGORIAN_OTSIKOT[id] ?? { title: `${label} Helsinki – tapahtumat`, h1: `${label} Helsingissä` }
}

/** Festivaali- ja suurtapahtumasivun title: nimi ja päivät aina, paikka vain
 *  jos kokonaisuus mahtuu 60 merkkiin.
 *
 *  Automaattisesti löydetyillä riveillä paikkakenttä on usein lause tai koko
 *  osoite, ja title venyi jopa 134 merkkiin: "John Smith Rock Festival –
 *  18.7.2026 – soisi vain helvetin hyvä musiikki", "EuroSafety – 8.9.–10.9.2026
 *  – the industry is heading". Paikaksi kelpaa vain lyhyt nimi. */
export function festivaalinTitle(nimi: string, paivat: string, paikka: string | null | undefined): string {
  const perus = paivat ? `${nimi} – ${paivat}` : nimi
  const p = (paikka ?? '').trim()
  // Paikan nimi alkaa isolla kirjaimella tai numerolla ("the industry is
  // heading" ja "ilmoitetaan myöhemmin" eivät), eikä ole kokonaan versaalilla
  // kirjoitettu lause ("TAPAHTUMA JÄRJESTETÄÄN").
  const kelpoPaikka = p.length > 0 && p.length <= 28 && !/[.!?]$/.test(p) && p.split(/\s+/).length <= 4 &&
    /^[A-ZÅÄÖ0-9]/.test(p) && !(p.includes(' ') && p === p.toUpperCase())
  const kokonaan = `${perus} – ${p}`
  return kelpoPaikka && kokonaan.length <= TITLEN_ENIMMAISPITUUS ? kokonaan : perus
}

// ── Keikkapaikkojen ohjelmasivut /ohjelma/<paikka> ───────────────────────────
// Search Console 3 kk (11.12.2026): 30 ohjelmasivua, 6 901 näyttökertaa, 40
// klikkausta, sijoitus 12,9. Hakijat kirjoittavat paikan nimen ja yhden
// näistä sanoista (näyttökerroilla painotettuna): keikat 842, ohjelma 751,
// tänään 723, tapahtumat 457, ohjelmisto 199, konsertit 66. Esimerkkejä:
// "storyville ohjelma tänään" (349, sijoitus 9,3, 0 klikkausta), "semifinal
// keikat" (288), "kansallisteatteri ohjelmisto" (104), "malmitalo tapahtumat"
// (103). Vanha title oli joka paikalle "X ohjelma & keikat" — myös
// Kansallisteatterille ja Oodille.

export type PaikanTyyppi = 'keikka' | 'teatteri' | 'konsertti' | 'kulttuuritalo'

/** Ohjelmasivun paikan tyyppi. Jokaisella lib/venue-pages VENUE_PAGES-rivillä
 *  on oltava tyyppi (testi valvoo), jotta uusi paikka saa oikeat hakusanat. */
export const PAIKAN_TYYPPI: Record<string, PaikanTyyppi> = {
  tavastia: 'keikka', semifinal: 'keikka', kaiku: 'keikka', 'on-the-rocks': 'keikka', storyville: 'keikka',
  korjaamo: 'keikka', 'g-livelab': 'keikka', apollo: 'keikka', maxine: 'keikka', 'post-bar': 'keikka',
  siltanen: 'keikka', lepakkomies: 'keikka', juttutupa: 'keikka', tiivistamo: 'keikka', kulttuuritalo: 'keikka',
  kansallisteatteri: 'teatteri', kaupunginteatteri: 'teatteri', 'tanssin-talo': 'teatteri',
  musiikkitalo: 'konsertti', 'finlandia-talo': 'konsertti', savoy: 'konsertti',
  malmitalo: 'kulttuuritalo', vuotalo: 'kulttuuritalo', stoa: 'kulttuuritalo', kanneltalo: 'kulttuuritalo',
  caisa: 'kulttuuritalo', annantalo: 'kulttuuritalo', oodi: 'kulttuuritalo', kaapelitehdas: 'kulttuuritalo',
  messukeskus: 'kulttuuritalo',
}

const PAIKAN_SANAT: Record<PaikanTyyppi, { pitka: string; lyhyt: string; h1: string; monikko: string }> = {
  keikka:        { pitka: 'keikat ja ohjelma – tänään ja tulevat',     lyhyt: 'keikat ja ohjelma',       h1: 'Keikat ja ohjelma',       monikko: 'keikat' },
  teatteri:      { pitka: 'ohjelmisto – esitykset tänään ja tulevat',  lyhyt: 'ohjelmisto ja esitykset', h1: 'Ohjelmisto ja esitykset', monikko: 'esitykset' },
  konsertti:     { pitka: 'konsertit ja ohjelma – tänään ja tulevat',  lyhyt: 'konsertit ja ohjelma',    h1: 'Konsertit ja ohjelma',    monikko: 'konsertit' },
  kulttuuritalo: { pitka: 'tapahtumat ja ohjelma – tänään ja tulevat', lyhyt: 'tapahtumat ja ohjelma',   h1: 'Tapahtumat ja ohjelma',   monikko: 'tapahtumat' },
}

export interface OhjelmasivunOtsikot { tyyppi: PaikanTyyppi; title: string; h1Lisa: string; monikko: string }

/** Ohjelmasivun title ja pääotsikon täsmennys. Pitkänimisellä paikalla
 *  ("Kulttuuritehdas Korjaamo") title lyhenee, jotta se mahtuu 60 merkkiin. */
export function ohjelmasivunOtsikot(slug: string, nimi: string): OhjelmasivunOtsikot {
  const tyyppi = PAIKAN_TYYPPI[slug] ?? 'kulttuuritalo'
  const s = PAIKAN_SANAT[tyyppi]
  const pitka = `${nimi} ${s.pitka}`
  return { tyyppi, title: pitka.length <= TITLEN_ENIMMAISPITUUS ? pitka : `${nimi} ${s.lyhyt}`, h1Lisa: s.h1, monikko: s.monikko }
}

export interface OhjelmanRivi { title: string; startTime: string; startTimeApprox?: boolean }
export interface OhjelmanTilanne { tanaan: OhjelmanRivi[]; seuraava: OhjelmanRivi | null; yhteensa: number }

/** Mitä paikassa on tänään ja mikä on seuraava tapahtuma. paivaOf antaa
 *  aikaleiman Helsingin päivän (lib/helsinki-time helsinkiDateOf); se annetaan
 *  parametrina, jotta funktio pysyy puhtaana. */
export function ohjelmanTilanne(rivit: readonly OhjelmanRivi[], tanaan: string, paivaOf: (iso: string) => string): OhjelmanTilanne {
  const jarj = [...rivit].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  const tulevat = jarj.filter((r) => paivaOf(r.startTime) >= tanaan)
  return {
    tanaan: tulevat.filter((r) => paivaOf(r.startTime) === tanaan),
    seuraava: tulevat.find((r) => paivaOf(r.startTime) > tanaan) ?? null,
    yhteensa: tulevat.length,
  }
}

const lyhenna = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n - 1).trimEnd()}…`)

/** Ohjelmasivun hakutuloskuvaus. Vastaa suoraan hakuun "X ohjelma tänään":
 *  tämän päivän esiintyjät kellonaikoineen, tai seuraava tapahtuma, kun
 *  tänään ei ole ohjelmaa. kello ja paivays muotoilevat aikaleiman
 *  (lib/helsinki-time); arvioitua aikaa (startTimeApprox) ei näytetä. */
export function ohjelmanKuvaus(
  nimi: string, monikko: string, t: OhjelmanTilanne, perus: string,
  kello: (iso: string) => string, paivays: (iso: string) => string,
): string {
  const maara = `${t.yhteensa} ${t.yhteensa === 1 ? 'tapahtuma' : 'tapahtumaa'} seuraavan 60 päivän aikana`
  if (t.tanaan.length > 0) {
    // kello() palauttaa tyhjän, kun kellonaikaa ei tiedetä (koko päivän
    // tapahtuma tai lähteen 00.00): silloin näytetään vain nimi.
    const aika = (r: OhjelmanRivi) => { const k = r.startTimeApprox ? '' : kello(r.startTime); return k ? ` klo ${k}` : '' }
    const osat = t.tanaan.slice(0, 3).map((r) => `${lyhenna(r.title, 38)}${aika(r)}`)
    const lisaa = t.tanaan.length > 3 ? ` ja ${t.tanaan.length - 3} muuta` : ''
    const alku = `${nimi} tänään: ${osat.join(', ')}${lisaa}.`
    const koko = `${alku} Tulevat ${monikko}: ${maara}.`
    return koko.length <= 160 ? koko : lyhenna(alku, 160)
  }
  if (t.seuraava) {
    const alku = `${nimi}: seuraavaksi ${paivays(t.seuraava.startTime)} ${lyhenna(t.seuraava.title, 44)}.`
    const koko = `${alku} Tulevat ${monikko}: ${maara}.`
    return koko.length <= 160 ? koko : lyhenna(alku, 160)
  }
  return perus
}

// ── Pubivisat /pubivisat ─────────────────────────────────────────────────────
// Search Console 3 kk: "pubivisa helsinki" 249 näyttökertaa (sijoitus 7,3),
// "pubivisat helsinki" 174, "musavisa helsinki" 132, "pubivisa helsinki
// lauantai" 91, "...tänään" 67, "...perjantai" 60, "tietovisat helsinki" 52.
// Hakija kysyy siis usein tiettyä viikonpäivää tai musavisaa.

export interface VisaRivi { name: string; weekday: number; hour: number; minute: number; kuvaus?: string | null }

/** Musiikkivisa: nimi tai kuvaus sanoo sen. "ripaus musiikkia" yleisvisan
 *  kuvauksessa ei riitä. */
export const MUSAVISA = /musavisa|musiikkivisa|musiikkiaihei|musiikkipainott|music quiz|levyraati/i
export const onMusavisa = (v: VisaRivi): boolean => MUSAVISA.test(`${v.name} ${v.kuvaus ?? ''}`)

const VIIKONPAIVA_SIN = ['sunnuntaisin', 'maanantaisin', 'tiistaisin', 'keskiviikkoisin', 'torstaisin', 'perjantaisin', 'lauantaisin']
export const VIIKONPAIVA_NA = ['sunnuntaina', 'maanantaina', 'tiistaina', 'keskiviikkona', 'torstaina', 'perjantaina', 'lauantaina']

/** Hakutuloskuvaus viikon luvuilla. Ei sanaa "tänään": sivu päivittyy kerran
 *  vuorokaudessa, joten päiväkohtainen väite olisi osan ajasta väärä. */
export function pubivisojenKuvaus(visat: readonly VisaRivi[], perus: string): string {
  if (visat.length === 0) return perus
  const paivittain = [0, 0, 0, 0, 0, 0, 0]
  for (const v of visat) if (v.weekday >= 0 && v.weekday <= 6) paivittain[v.weekday]++
  const vilkkain = paivittain.indexOf(Math.max(...paivittain))
  const musa = visat.filter(onMusavisa).length
  return `Helsingissä on ${visat.length} pubivisaa viikossa, eniten ${VIIKONPAIVA_SIN[vilkkain]} (${paivittain[vilkkain]}).` +
    ` Tietovisat${musa > 0 ? ' ja musavisat' : ''} päivä kerrallaan: baarit, kellonajat ja osoitteet.`
}
