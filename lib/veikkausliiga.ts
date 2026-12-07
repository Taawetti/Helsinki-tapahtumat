// Veikkausliigan (jalkapallo) Helsingin kotiottelut: seurat, kentät ja
// ottelulistan jäsennys. Haku on reitissä app/api/sports.
//
// KOTIKENTÄT (tarkistettu 7.12.2026 liigan omista otteluennakoista, kausi
// 2026, kaikki 32 kotiottelua):
//  - HJK pelaa Bolt Arenalla. Taulukossa luki Olympiastadion: jokainen HJK:n
//    kotiottelu näkyi sovelluksessa ja kartalla väärällä stadionilla.
//  - IF Gnistan pelaa Oulunkylässä Markku.fi Areenalla (aiemmin Mustapekka
//    Areena, Käskynhaltijantie 11). Taulukossa luki Bolt Arena: kortti ohjasi
//    katsojan 5,5 km väärään paikkaan.
// Kentän nimi on sponsorinimi ja voi vaihtua: tarkista ennen kauden alkua
// (huhtikuu) osoitteesta veikkausliiga.com → ottelu → Ennakko.
//
// VAIHEET. Ottelulista näyttää oletuksena vain runkosarjan (22 kierrosta,
// päättyy elokuun lopussa). Syksyn mestaruussarja ja karsintasarja ovat
// omilla sivuillaan (?group=2, ?group=3). Aiemmin haettiin vain oletussivu,
// joten syys–marraskuun ottelut puuttuivat kokonaan: kaudella 2026 kymmenen
// Helsingin kotiottelua, mm. HJK–KuPS 25.10. (9 502 katsojaa).

export interface Kotikentta { venueName: string; address: string; ticketUrl: string; lat: number; lon: number }

export const HELSINGIN_SEURAT: Record<string, Kotikentta> = {
  'HJK': {
    venueName: 'Bolt Arena',
    // Urheilukatu 5 Olympiastadionin vieressä (Nominatim 4.10.2026 ja 7.12.2026).
    address: 'Urheilukatu 5',
    ticketUrl: 'https://www.hjk.fi/lipunmyynti',
    lat: 60.1876,
    lon: 24.9227,
  },
  'IF Gnistan': {
    venueName: 'Markku.fi Areena',
    // Oulunkylän liikuntapuisto (Nominatim 7.12.2026).
    address: 'Käskynhaltijantie 11',
    // Seuran oma lippukauppa, johon gnistan.fi:n "Matsiliput" vie (omistaja
    // avasi ja vahvisti 7.12.2026). Vanha ifgnistan.fi ei ole enää olemassa.
    ticketUrl: 'https://gnistan.tmtickets.fi/',
    lat: 60.2347,
    lon: 24.9625,
  },
}

/** Ottelulistan vaiheet: runkosarja, mestaruussarja, karsintasarja. */
export const VAIHEET = [1, 2, 3] as const

export function ottelulistanOsoite(vuosi: number, vaihe: number): string {
  return `https://www.veikkausliiga.com/tilastot/${vuosi}/veikkausliiga/ottelut/?group=${vaihe}`
}

export interface Ottelu { date: string; time: string; homeTeam: string; awayTeam: string }

function parseFinnishDate(text: string): string | null {
  const m = text.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/)
  if (!m) return null
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

/** Ottelut ottelulistan HTML:stä. Päivä on vain päivän ensimmäisellä
 *  rivillä; saman päivän muut rivit perivät sen. */
export function jasennaOttelut(html: string): Ottelu[] {
  const taulut = html.match(/<table[^>]*>[\s\S]*?<\/table>/g)
  if (!taulut) return []
  const ottelut: Ottelu[] = []
  for (const taulu of taulut) {
    const rivit = taulu.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []
    let paiva: string | null = null
    for (const rivi of rivit) {
      const solut = rivi.replace(/<[^>]+>/g, '|').split('|').map((c) => c.trim()).filter((c) => c && !c.includes('&'))
      for (const solu of solut) {
        const d = parseFinnishDate(solu)
        if (d) { paiva = d; break }
      }
      if (!paiva) continue
      const ottelu = solut.find((c) => c.includes(' - ') && /^[A-ZÄÖIF]/.test(c) && c.length < 60)
      if (!ottelu) continue
      const i = ottelu.indexOf(' - ')
      const time = solut.find((c) => /^\d{2}:\d{2}$/.test(c)) ?? '18:00'
      ottelut.push({ date: paiva, time, homeTeam: ottelu.slice(0, i).trim(), awayTeam: ottelu.slice(i + 3).trim() })
    }
  }
  return poistaTuplat(ottelut)
}

/** Sama ottelu (päivä + joukkueet) vain kerran. */
export function poistaTuplat(ottelut: Ottelu[]): Ottelu[] {
  const nahty = new Set<string>()
  return ottelut.filter((m) => {
    const avain = `${m.date}|${m.homeTeam}|${m.awayTeam}`
    if (nahty.has(avain)) return false
    nahty.add(avain)
    return true
  })
}

/** Kuukaudet, joina kausi on käynnissä (huhti–marraskuu): silloin lähteen
 *  virhe kerrotaan, muulloin tyhjä lista on oikea vastaus. */
export function kausiKaynnissa(kk: number): boolean {
  return kk >= 4 && kk <= 11
}

/** Syksyn vaiheiden sivut ovat olemassa viimeistään syyskuussa. Sitä ennen
 *  niiden puuttuminen ei ole virhe. */
export function vaiheVaaditaan(vaihe: number, kk: number): boolean {
  return vaihe === 1 || (kk >= 9 && kk <= 11)
}
