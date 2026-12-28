// Sovelluksen asennus (PWA) — jaettu logiikka.
//
// MIKSI JAETTU. Sama beforeinstallprompt-tapahtuma tarvitaan kahdessa
// paikassa: kelluvassa asennusbannerissa ja latausivulla. Tapahtuma laukeaa
// VAIN KERRAN sivulatausta kohden, joten jos molemmat kuuntelisivat sitä
// erikseen, vain toinen saisi sen kiinni ja toisen painike jäisi kuolleeksi.
// Siksi tapahtuma otetaan talteen moduulitasolla heti kun tämä tiedosto
// ladataan, ja molemmat lukevat samaa talletettua arvoa.

import { track } from './track'

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let saved: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    // preventDefault estää selaimen oman kehotteen, jotta se voidaan näyttää
    // vasta kun käyttäjä painaa meidän painikettamme.
    e.preventDefault()
    saved = e as BeforeInstallPromptEvent
    listeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    saved = null
    listeners.forEach((l) => l())
  })
}

export function subscribeInstall(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => { listeners.delete(onChange) }
}

/** null = selain ei tarjoa ohjelmallista asennusta (esim. iOS Safari, jossa
 *  asennus tehdään aina jakovalikon kautta). */
export function getInstallPrompt(): BeforeInstallPromptEvent | null {
  return saved
}

export function getInstallPromptServer(): BeforeInstallPromptEvent | null {
  return null
}

/** Näyttää selaimen asennuskehotteen ja kirjaa tuloksen — YKSI paikka
 *  bannerille, yläpalkin napille, ⋯-valikon levylle ja latausivulle.
 *
 *  Tapahtuman prompt() saa kutsua vain KERRAN: toinen kutsu samalle
 *  tapahtumalle hylätään. Aiemmin käytetty tapahtuma jäi talteen, joten kun
 *  käyttäjä oli hylännyt bannerin kehotteen ja painoi sitten ⋯-valikon
 *  "Lataa sovellus", kutsu hylättiin hiljaa eikä mitään tapahtunut (todettu
 *  koodista 4.10.2026). Nyt tapahtuma tyhjennetään heti käytön jälkeen ja
 *  kuuntelijoille ilmoitetaan → napit putoavat ohjeisiin, kunnes selain
 *  antaa uuden tapahtuman. null = kehotetta ei ollut (tai se oli jo käytetty). */
export async function naytaAsennuskehote(surface: string): Promise<'accepted' | 'dismissed' | null> {
  const e = saved
  if (!e) return null
  // Tyhjennys ENNEN odotusta: kaksi nopeaa painallusta ei kutsu samaa
  // tapahtumaa kahdesti.
  saved = null
  listeners.forEach((l) => l())
  try {
    await e.prompt()
    const { outcome } = await e.userChoice
    if (outcome === 'accepted') {
      // Merkintä estää saman asennuksen kirjautumisen toiseen kertaan
      // kun sovellus käynnistetään ensimmäisen kerran kotivalikosta.
      merkitseAsennusKirjatuksi()
      track('install', { surface })
    }
    return outcome
  } catch {
    // Jo käytetty tai selaimen estämä kehote: kutsuja näyttää ohjeet.
    return null
  }
}

// ── Google Play (Android) ─────────────────────────────────────────────────
// Sovellus on ollut Play-kaupassa 14.12.2026 alkaen (TWA fi.mitatanaan.app).
// Omistaja 28.12.2026: Android-kävijän asennusnappi vie Play-kauppaan, koska
// lataukset ja arvostelut kertyvät sinne ja kauppa on kävijälle tuttu. Samalla
// omistajan ehto: "voimmeko varmistua siitä että iphone käyttäjä ei vie tuonne
// play kauppaan". SÄÄNTÖ: Play-linkki piirretään vain, kun playLinkkiSallittu
// on tosi, eikä se ole iPhonella tai iPadilla tosi missään tilanteessa
// (scripts/test-categories.ts testaa jokaisen yhdistelmän).
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=fi.mitatanaan.app'

export type AsennusMuoto = 'native' | 'play' | 'ios' | 'inapp' | 'desktop'

/** Mikä sisältö asennuslevylle/bannerille. Android saa aina Play-kaupan
 *  (myös sovelluksen sisäisessä selaimessa, jossa selainasennus ei toimi mutta
 *  kauppalinkki toimii). Muilla: selaimen kehote jos sellainen on, muuten
 *  laitteen ohjeet; sisäisessä selaimessa kehotus avata oikea selain.
 *  Puhdas funktio testejä varten. */
export function asennusMuoto(kehote: boolean, sisainenSelain: boolean, alusta: Platform): AsennusMuoto {
  if (alusta === 'android') return 'play'
  if (kehote) return 'native'
  if (sisainenSelain) return 'inapp'
  return alusta
}

/** Saako tällä laitteella näyttää linkin Play-kauppaan. iPhonella ja iPadilla
 *  ei koskaan, ei edes latausivun Android-välilehdellä. Tietokoneella linkki
 *  näkyy vain Android-ohjeiden yhteydessä (ks. DownloadView). */
export function playLinkkiSallittu(alusta: Platform): boolean {
  return alusta !== 'ios'
}

/** Kirjaa siirtymän Play-kauppaan. EI 'install': oikea asennus kirjautuu
 *  sovelluksen ensimmäisestä käynnistyksestä (standalone_android), joten
 *  napautuksen laskeminen asennukseksi tuplaisi luvun. */
export function kirjaaPlaySiirtyma(pinta: string): void {
  track('external_click', { surface: `play_${pinta}`, label: 'Google Play' })
}

/** Onko sovellus jo asennettu ja avattu omana sovelluksenaan.
 *  standalone-tarkistus kattaa Androidin ja työpöydän; navigator.standalone on
 *  iOS Safarin oma, vanhempi tapa kertoa sama asia. */
export function isInstalled(): boolean {
  if (typeof window === 'undefined') return false
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true
  // Play-kaupan sovellus (TWA): varmistus sen varalle, ettei standalone-kysely
  // täsmää. Play-kehote ei saa näkyä Play-sovelluksen sisällä.
  if (playSovelluksessa()) return true
  return (window.navigator as Navigator & { standalone?: boolean }).standalone === true
}

const TWA_AVAIN = 'twa-v1'

/** Avattiinko sivu Play-kaupan sovelluksesta. TWA:n ensimmäisen sivun
 *  referrer on android-app://<paketti>; tieto talletetaan istunnon ajaksi,
 *  koska seuraavilla sivuilla referrer on jo oma osoite. */
function playSovelluksessa(): boolean {
  try {
    if (document.referrer.startsWith('android-app://fi.mitatanaan.app')) {
      sessionStorage.setItem(TWA_AVAIN, '1')
      return true
    }
    return sessionStorage.getItem(TWA_AVAIN) === '1'
  } catch { return false }
}

export type Platform = 'ios' | 'android' | 'desktop'

/** Karkea laitetunnistus ohjeiden ja asennustavan valintaan. Käyttäjä näkee
 *  latausivulla silti kaikkien laitteiden ohjeet, tämä avaa oikean ensin. */
export function detectPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'desktop'
  return alustaTunnisteesta(navigator.userAgent, typeof document !== 'undefined' ? navigator.maxTouchPoints : 0)
}

/** Laite selaimen tunnisteesta, puhtaana funktiona testejä varten.
 *  JÄRJESTYS ON TAHALLINEN: Applen laite tarkistetaan ENSIN, joten tunniste,
 *  jossa on iPhone, iPad tai iPod, ei voi koskaan päätyä Android-haaraan
 *  (eikä siten Play-kauppaan). 28.12.2026 alkaen arvo ohjaa myös toimintaa:
 *  Android-arvo vaihtaa asennusnapin Play-linkiksi. */
export function alustaTunnisteesta(ua: string, kosketuspisteita: number): Platform {
  // iPadOS esiintyy Macintoshina; kosketuspisteet erottavat sen.
  const iPadOS = /Macintosh/.test(ua) && kosketuspisteita > 1
  if (/iPhone|iPad|iPod/.test(ua) || iPadOS) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}

/** Sovelluksen sisäinen selain (WhatsApp, Instagram, Facebook, Telegram…).
 *  Näissä PWA-asennus EI ole mahdollista lainkaan — ainoa toimiva neuvo on
 *  avata sivu oikeassa selaimessa. Tunnistus on tarkoituksella suppea:
 *  tunnistamatta jäänyt sisäinen selain saa iOS-/latausohjeet, mikä on
 *  vaaraton lopputulos. ('wv' on Androidin WebView-merkintä.) */
export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\/|Snapchat|TikTok|; wv\)/i.test(ua)
}

// ── Asennuksen kirjaus ────────────────────────────────────────────────────
// Apple EI tarjoa asennus-APIa: iPhonella ei tule beforeinstallprompt- eikä
// appinstalled-tapahtumaa, joten sitä HETKEÄ jolloin sivu lisätään
// kotivalikkoon ei voi havaita millään tavalla. Mitattu 13.9.2026 (omistajan
// kaveri asensi sovelluksen iPhonelle eikä luku noussut): kannan 9
// asennusrivistä KAIKKI olivat Chromiumin kehotteesta (banner 8, header 1)
// eikä yhtäkään iPhonelta — mittari ei ollut rikki, se oli sokea.
//
// Ainoa havaittava jälki iOS-asennuksesta on KÄYNNISTYS: standalone-tilassa
// avattu sivu on avattu kotivalikon kuvakkeesta (isInstalled tunnisti tämän
// jo, mutta tietoa käytettiin vain bannerin piilottamiseen). Kirjataan kerran
// laitetta kohden, jotta luku pysyy asennusten lukuna eikä muutu avausten
// luvuksi.
//
// HUOM kaksi tietoista rajoitusta:
//  - iPhone-asennus näkyy vasta kun sovellus AVATAAN kotivalikosta
//  - selainmuistin tyhjennys tai uudelleenasennus voi tuottaa saman laitteen
//    uudestaan; luku on "asennuksia" eikä "asentaneita laitteita"
const KIRJATTU_AVAIN = 'install-counted-v1'

export function asennusJoKirjattu(): boolean {
  try { return localStorage.getItem(KIRJATTU_AVAIN) === '1' } catch { return false }
}

/** Merkitään kirjatuksi MYÖS kehotteen hyväksyessä, jottei Android laskisi
 *  samaa asennusta kahdesti (kehote + ensimmäinen käynnistys). Selaimen ja
 *  asennetun sovelluksen muisti on siellä sama origin. */
export function merkitseAsennusKirjatuksi(): void {
  try { localStorage.setItem(KIRJATTU_AVAIN, '1') } catch { /* privaattitila */ }
}

/** Päätöslogiikka puhtaana: mikä pinta kirjataan, vai ei mitään. Erillään
 *  selaimen APIsta, jotta kaikki kolme haaraa saa testin. */
export function kirjattavaAsennusPinta(
  standalone: boolean, joKirjattu: boolean, alusta: Platform,
): string | null {
  if (!standalone || joKirjattu) return null
  return `standalone_${alusta}`
}

/** Selainkääre: kirjattava pinta tälle laitteelle, tai null. */
export function kirjattavaAsennus(): string | null {
  if (typeof window === 'undefined') return null
  return kirjattavaAsennusPinta(isInstalled(), asennusJoKirjattu(), detectPlatform())
}

// ── Milloin asennuskehote saa tulla ───────────────────────────────────────
// Omistaja 28.12.2026: "tuleeko tuo asenna sovellus ehdotus liian nopeasti ...
// onko se ahdistava uudelle käyttäjälle". Kehote tuli hakusivuilla heti sivun
// auettua, ennen kuin Googlesta tullut kävijä oli nähnyt mitään. Omistajan
// valitsemat säännöt, samat joka sivulla ja joka laitteella:
//   - EI KOSKAAN heti sivun auettua
//   - uusi kävijä: kun hän on itse avannut tapahtuman ja sulkenut sen, TAI
//     selannut noin viiden kortin verran
//   - palaava kävijä (käynyt aiempana päivänä): noin kahden kortin selauksen
//     jälkeen
//   - kehote ei ilmesty avoimen tapahtumakortin päälle
//   - rastista suljettu kehote pysyy poissa 14 päivää (ennallaan, ks. alla)
// ⋯-valikon "Lataa sovellus" -rivi on tarjolla koko ajan näistä riippumatta.
/** Syötekortti on puhelimella noin 520–600 px korkea. */
export const SELAUS_UUSI_PX = 3000
export const SELAUS_PALAAVA_PX = 1200

/** Puhdas sääntö testejä varten. selattuPx = pisin selaus tällä sivulatauksella. */
export function kehotteenAika(t: { palaava: boolean; selattuPx: number; tapahtumaAvattu: boolean; korttiAuki: boolean }): boolean {
  if (t.korttiAuki) return false
  if (t.tapahtumaAvattu) return true
  return t.selattuPx >= (t.palaava ? SELAUS_PALAAVA_PX : SELAUS_UUSI_PX)
}

const AVATTU_AVAIN = 'install-avattu-v1'
let avattuMuisti = false

/** Kävijä avasi tapahtuman itse (ei jaetun linkin valmiiksi avaama kortti).
 *  Tieto säilyy käynnin ajan, myös sivulta toiselle siirryttäessä. */
export function merkitseTapahtumaAvattu(): void {
  if (avattuMuisti) return
  avattuMuisti = true
  try { sessionStorage.setItem(AVATTU_AVAIN, '1') } catch { /* privaattitila: muisti riittää */ }
  listeners.forEach((l) => l())
}

export function onTapahtumaAvattu(): boolean {
  if (avattuMuisti) return true
  try { return sessionStorage.getItem(AVATTU_AVAIN) === '1' } catch { return false }
}

const EKA_PAIVA_AVAIN = 'install-eka-paiva-v1'

/** Puhdas: onko kävijä palaava, kun ensimmäinen käyntipäivä ja tämä päivä
 *  tunnetaan (VVVV-KK-PP). Tyhjä talletus = ensimmäinen käynti. */
export function onPalaava(ekaPaiva: string | null, tanaan: string): boolean {
  return !!ekaPaiva && ekaPaiva !== tanaan
}

/** Selainkääre: tallettaa ensimmäisen käyntipäivän ja kertoo, onko kävijä
 *  käynyt jo aiempana päivänä. Päivä on laitteen oma kalenteripäivä. */
export function palaavaKavija(): boolean {
  const d = new Date()
  const tanaan = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  try {
    const eka = localStorage.getItem(EKA_PAIVA_AVAIN)
    if (!eka) localStorage.setItem(EKA_PAIVA_AVAIN, tanaan)
    return onPalaava(eka, tanaan)
  } catch { return false }
}

// ── Bannerin hiljennys ────────────────────────────────────────────────────
// ✕ hiljentää saapumisbannerin 14 päiväksi. Aiemmin sessionStorage → banneri
// palasi JOKA istunnossa, mikä ärsyttää vakiokävijää joka on jo päättänyt
// olla asentamatta. Pysyvä 📲-nappi yläpalkissa säilyy silti aina.
const DISMISS_KEY = 'install-dismissed-until'
const DISMISS_DAYS = 14

export function isBannerDismissed(): boolean {
  try {
    const v = localStorage.getItem(DISMISS_KEY)
    return !!v && Date.now() < Number(v)
  } catch { return false }
}

export function dismissBanner(): void {
  try { localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_DAYS * 864e5)) } catch { /* privaattitila */ }
}
