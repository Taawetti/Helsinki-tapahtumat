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
