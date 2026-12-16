// Puhelimen Lajit-valikon laatat: yhdeksän näkyvissä, loput "Näytä kaikki"
// -napin takana samassa valikossa.
//
// MIKSI. Valikossa oli 13 lajilaattaa ja niiden alla erillinen Oppaat-nappi.
// Omistaja 16.12.2026: lajeja on liikaa ("tästä tulee ehkä ähky"), ja oppaat
// "ovat olleet todella suosittuja ja ne ovat piilossa tuolla napin takana".
// Mitattu 30 päivältä: Pubivisat-oppaalla oli hakusivun kautta 82 kävijää,
// mutta sovelluksen Oppaat-napista sen avasi 3 kävijää (kaikki oppaat
// yhteensä 6 kävijää, 14 avausta). Käyttäjälle "Pubivisat" ja "Keikka" ovat
// sama asia, mitä haluan tehdä, joten ne ovat samassa ruudukossa.
//
// KÄRJEN VALINTA on omistajan: Ilmaiseksi, Keikka, Festivaalit ("yöelämä
// voisi vaihtaa festivaaleihin"), Stand up, Teatteri, Lapset sekä oppaat
// Pubivisat ja Jamit. Yhdeksäs paikka on kausiopas (Joulukonsertit
// 15.10.–26.12., ks. naytettavatOppaat); kauden ulkopuolella Yöelämä.
// Lajien napautuksia ei ole kirjattu tilastoihin ennen tätä, joten järjestys
// ei perustu käyttöön: track('category', { surface: 'lajit' }) kerää sen.

export type Laatta = { tyyppi: 'laji'; id: string } | { tyyppi: 'opas'; slug: string }

export const KARKI_LAJIT = ['ilmainen', 'keikka', 'festivaali', 'standup', 'teatteri', 'lapset'] as const
export const KARKI_OPPAAT = ['pubivisat', 'jamit'] as const
export const KAUSIOPAS = 'joulukonsertit'
/** Yhdeksäs laatta, kun kausiopas ei ole näkyvissä. */
export const VARALAJI = 'yoelama'

/** @param lajit lajien tunnukset valikon järjestyksessä (VIBES), ilman Ilmaiseksi-laattaa
 *  @param oppaat näytettävät oppaat (kausiopas mukana vain kaudellaan) */
export function lajivalikonLaatat(lajit: readonly string[], oppaat: readonly string[]): { karki: Laatta[]; loput: Laatta[] } {
  const karki: Laatta[] = [
    ...KARKI_LAJIT.filter((id) => id === 'ilmainen' || lajit.includes(id)).map((id) => ({ tyyppi: 'laji' as const, id })),
    ...KARKI_OPPAAT.filter((s) => oppaat.includes(s)).map((slug) => ({ tyyppi: 'opas' as const, slug })),
    oppaat.includes(KAUSIOPAS) ? { tyyppi: 'opas' as const, slug: KAUSIOPAS } : { tyyppi: 'laji' as const, id: VARALAJI },
  ]
  const karjessa = new Set(karki.map((l) => (l.tyyppi === 'laji' ? `laji:${l.id}` : `opas:${l.slug}`)))
  const loput: Laatta[] = [
    ...lajit.filter((id) => !karjessa.has(`laji:${id}`)).map((id) => ({ tyyppi: 'laji' as const, id })),
    ...oppaat.filter((s) => !karjessa.has(`opas:${s}`)).map((slug) => ({ tyyppi: 'opas' as const, slug })),
  ]
  return { karki, loput }
}

/** Ravintoloiden Selaa-valikossa näkyvissä olevien lajilaattojen määrä; loput
 *  avautuvat napista. Järjestys on SUB_CATS-listan (omistajan 3.9.2026
 *  linjaama: Suosituimmat ja Michelin kärjessä). */
export const RAVINTOLALAJEJA_NAKYVISSA = 6
