// Lähteiden pikkukuvat, jotka tunnistaa osoitteesta.
//
// Lippu.fi antaa tapahtumalistaan 222×222 px:n kuvan; koko leveydelle
// venytettynä se on sumea (omistaja hylkäsi 15.12.2026 pehmeän kuvan saman
// tien). Muiden lähteiden koko selviää vasta ladatessa: syötteen kortti
// korjaa itsensä pieneksi, jos kuva osoittautuu kapeaksi.
// ('/thumb/' EI ole merkki pienestä: Wikimedian iso areenakuva on polussa
// /thumb/ ja 1280 px leveä.)
//
// Käyttäjät: lib/syote (kortin kuva-alue), app/api/events (isompi kuva
// voittaa pikkukuvan, kun sama tapahtuma tulee kahdesta lähteestä),
// lib/teatterikuvat (teatterin oma kuva pikkukuvan tilalle).

export const PIKKUKUVA = /222x222|[-_]1[05]0x1[05]0|[-_]300x300|[?&]w(?:idth)?=(?:1\d\d|2\d\d)\b/i

/** Onko kuvan osoite lähteen pikkukuva (noin 150–300 px)? */
export function onPikkukuva(url: string | null | undefined): boolean {
  return !!url && PIKKUKUVA.test(url)
}

/** Kannattaako `uusi` kuva vaihtaa `vanhan` tilalle: vanhaa ei ole, tai se on
 *  pikkukuva ja uusi ei. Iso kuva ei koskaan vaihdu toiseen. */
export function parempiKuva(vanha: string | null | undefined, uusi: string | null | undefined): boolean {
  if (!uusi) return false
  if (!vanha) return true
  return onPikkukuva(vanha) && !onPikkukuva(uusi)
}
