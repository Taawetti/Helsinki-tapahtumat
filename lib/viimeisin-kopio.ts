// Tapahtumasivun viimeisin tunnettu kopio (vain palvelinkoodiin).
//
// MIKSI. /e/<id> hakee LinkedEvents-tapahtuman suoraan kaupungin
// rajapinnasta. Kun rajapinta ei vastaa, sivu antoi virheen 500: tapahtuma
// ei näkynyt kävijälle, ja Google kirjasi "Palvelinvirhe (5xx)" (Search
// Console -ilmoitus 7.12.2026; lokissa 81 virhettä 31 sivulta 4.12. klo
// 15.13–16.15). Omistaja 7.12.2026: "tämähän on katastrofi jos niitä ei näy".
//
// MITEN. Jokaisen onnistuneen haun jälkeen tapahtuma tallennetaan talteen.
// Katkon aikana sivu näytetään kopiosta: samat tiedot kuin viimeksi, sama
// osoite, sivu pysyy hakukoneille tavallisena omana sivunaan.
//
// MISSÄ. Sama taulu kuin jakolinkkien tilannekuvilla (jaetut_tapahtumat),
// mutta OMALLA avaimella "kopio:<id>". Jakohetken tilannekuva luetaan myös
// silloin, kun kalenteri vastaa "ei ole" (404), ja se avaa sivun
// noindex-jakolinkkinä. Jos automaattinen kopio käyttäisi samaa avainta,
// jokainen kalenterista kadonnut tapahtuma jäisi näkyviin ikuisesti. Kopio
// luetaan siksi VAIN katkon aikana (app/e/[id]/jaettu-sivu ratkaise).
//
// RAJA. Sivu, jota ei ole avattu kertaakaan ennen katkoa, antaa yhä virheen:
// kopiota ei ole. Google yrittää 5xx-sivua myöhemmin uudelleen.

import type { Event } from './types'
import { supabaseAdmin } from './supabase'
import { normalisoiAjat } from './event-page'
import { helsinkiDateOf } from './helsinki-time'

export const KOPION_ETULIITE = 'kopio:'

export function kopionAvain(id: string): string {
  return `${KOPION_ETULIITE}${id}`
}

export function onKopionAvain(id: string): boolean {
  return id.startsWith(KOPION_ETULIITE)
}

/** Sama palvelininstanssi tallentaa saman tapahtuman enintään näin usein.
 *  Sivu renderöidään uudelleen tunnin välein; tieto muuttuu harvoin. */
export const KOPION_VALI_MS = 6 * 60 * 60 * 1000
/** Muistin yläraja: instanssi ei kerää tunnisteita loputtomiin. */
const MUISTIN_KOKO = 5000

const tallennettu = new Map<string, number>()

/** Pitääkö kopio tallentaa nyt. Merkitsee tunnisteen tallennetuksi. */
export function kopioTarpeen(id: string, nyt: number, muisti: Map<string, number> = tallennettu): boolean {
  const viimeksi = muisti.get(id)
  if (viimeksi !== undefined && nyt - viimeksi < KOPION_VALI_MS) return false
  if (muisti.size >= MUISTIN_KOKO) muisti.clear()
  muisti.set(id, nyt)
  return true
}

/** Tallentaa lähteestä juuri haetun tapahtuman. Ei koskaan heitä: kopion
 *  tallennus ei saa kaataa sivua. */
export async function tallennaViimeisinKopio(ev: Event, nyt = Date.now()): Promise<void> {
  if (!supabaseAdmin || !ev.id || !ev.title || !ev.startTime) return
  if (!kopioTarpeen(ev.id, nyt)) return
  try {
    const { error } = await supabaseAdmin
      .from('jaetut_tapahtumat')
      .upsert(
        { id: kopionAvain(ev.id), paiva: helsinkiDateOf(ev.startTime), tapahtuma: ev, jaettu_at: new Date(nyt).toISOString() },
        { onConflict: 'id' },
      )
    if (error) {
      tallennettu.delete(ev.id)
      console.warn('[e] kopion tallennus:', error.message)
    }
  } catch (e) {
    tallennettu.delete(ev.id)
    console.warn('[e] kopion tallennus:', String(e))
  }
}

/** Viimeisin tunnettu kopio; null jos sitä ei ole tai taulu ei vastaa. */
export async function lueViimeisinKopio(id: string): Promise<Event | null> {
  if (!supabaseAdmin) return null
  try {
    const { data, error } = await supabaseAdmin
      .from('jaetut_tapahtumat').select('tapahtuma').eq('id', kopionAvain(id)).maybeSingle()
    if (error || !data?.tapahtuma) return null
    const ev = data.tapahtuma as Partial<Event>
    if (ev.id !== id || typeof ev.title !== 'string' || typeof ev.startTime !== 'string') return null
    return normalisoiAjat(ev as Event)
  } catch {
    return null
  }
}
