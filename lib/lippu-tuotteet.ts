// Lippukaupan (lippu.fi) rivit, jotka eivät ole tapahtumia, ja hinnan tulkinta.
//
// MIKSI (omistaja 11.12.2026: Ilmaiset-sivun ENSIMMÄINEN kortti oli
// "KULTTUURITALON AITIOT", merkittynä ilmaiseksi). Lippukauppa myy samasta
// keikasta useita tuotteita: tavallisen lipun, aitiopaketin, VIP-lisän ja
// ennakkomyynnin. Jokainen tuli sovellukseen omana tapahtumanaan, ja
// tuotteet, joilla ei ole listahintaa (hinta 0 = "kysy hintaa"), merkittiin
// ilmaisiksi.
//
// Mitattu samana päivänä kolmen kuukauden syötteestä: 229 lippukaupan riviä,
// joista 11 oli merkitty ilmaisiksi — kymmenen Kulttuuritalon aitiopakettia ja
// yksi ennakkomyynti. YKSIKÄÄN ei ollut oikeasti ilmainen. Lisäksi listassa
// oli neljä lahjakorttia ja yksi VIP-paketti.

/** Otsikko kertoo, että rivi on lipputuote eikä tapahtuma: aitio, lahjakortti,
 *  VIP-paketti tai ennakkomyynti. Sama keikka on listassa jo tavallisena
 *  lippuna, joten näitä ei näytetä lainkaan. */
export const LIPPUTUOTE_OTSIKOSSA =
  /(?<![a-zåäö])aitio(?:t|paketti|paketit)?(?![a-zåäö])|lahjakort|gift\s?card|presale|pre-sale|ennakkomyyn|(?:^|[\s:–-])VIP(?:[\s-]*(?:paketti|package|upgrade|lippu|liput|ticket|tickets))?\s*$/i

export function onLipputuote(otsikko: string | null | undefined): boolean {
  return !!otsikko && LIPPUTUOTE_OTSIKOSSA.test(otsikko)
}

/** Lippukaupan hinta sovelluksen kenttiin. Hinta 0 tai puuttuva hinta ei ole
 *  ilmainen: lippukaupassa se tarkoittaa, ettei listahintaa ole. */
export function lippukaupanHinta(hinta: number | null | undefined): { isFree: false; price: string | null } {
  return { isFree: false, price: hinta && hinta > 0 ? `${hinta.toFixed(2).replace('.', ',')} €` : null }
}
