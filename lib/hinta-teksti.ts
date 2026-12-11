// Lähteen hintakentän teksti näytettävään muotoon.
//
// MIKSI. Kaupungin tapahtumakalenterissa (LinkedEvents) hintakenttään on
// toisinaan kirjoitettu lippukaupan osoite. Kortissa luki silloin
// "Liput alk. https://www.ticketmaster.fi/artist/hifk-lippuja/90363"
// (mitattu 11.12.2026: HIFK:n kotiottelut, Pepe Willberg 80, Raskasta Joulua;
// 4 tapahtumaa 1 406:sta kymmenen päivän ikkunassa). Osoite ei ole hinta.
//
// SÄÄNTÖ. Osoite poistetaan tekstistä. Jos jäljelle jää numero ("25 €
// https://…"), loppu on hinta. Jos ei jää ("Liput: https://…"), hintaa ei
// ole: kortti näyttää pelkän lippunapin, jonka osoite tulee lähteen omasta
// lippulinkkikentästä. Teksti ilman osoitetta ("Vapaaehtoinen maksu")
// palautuu sellaisenaan.

const OSOITE = /(?:https?:\/\/|www\.)\S+/gi

export function hintaTeksti(raaka: string | null | undefined): string | null {
  const teksti = (raaka ?? '').trim()
  if (!teksti) return null
  const ilman = teksti.replace(OSOITE, ' ')
  if (ilman === teksti) return teksti
  const loppu = ilman.replace(/\s+/g, ' ').replace(/[\s:;,–-]+$/, '').trim()
  return /\d/.test(loppu) ? loppu : null
}
