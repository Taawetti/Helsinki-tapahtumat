// Pubivisojen infokorttien kuvaukset ja ajoitussäännöt (data/pubivisa-kuvaukset.json).
//
// MIKSI. Pubivisojen kortissa luki joka visalla sama "Viikoittainen tietovisa.
// Lähde: pubivisat.fi" (omistaja 29.11.2026: "etsi pubivisojen infokortteihin
// kuvailut kaikista"). Kuvaukset on kirjoitettu pubivisat.fi:n visasivujen
// tiedoista; avain on visasivun tunniste, jonka parseRows poimii taulukon
// nimilinkistä.
//
// VANHA TIETO. Moni pubivisat.fi-sivu on päivitetty viimeksi 2009–2013.
// Kuvaukseen ei lisätä tarkistuskehotusta (omistaja 29.11.2026: "en halua
// tuota tekstiä"); vanhoilta sivuilta kuvaukseen on siksi otettu vain visan
// muoto, ei vetäjiä, palkintosummia eikä päivämääriä.
//
// AJOITUS. Lähde ilmoittaa vain viikonpäivän. Kun visasivu kertoo enemmän,
// sääntö korjaa esiintymät: paattynyt (ei näytetä), paivat (vain nämä
// päivät) tai viikot (pariton/parillinen ISO-viikko).

import data from '../data/pubivisa-kuvaukset.json'

export interface VisanTiedot {
  fi: string
  en: string
  /** pubivisat.fi-sivun oma päivityspäivä YYYY-MM-DD. */
  paivitetty?: string
  paattynyt?: boolean
  paivat?: string[]
  viikot?: 'pariton' | 'parillinen'
}

const VISAT = (data as unknown as { visat: Record<string, VisanTiedot> }).visat

export function visanTiedot(slug: string | null | undefined): VisanTiedot | null {
  return slug ? VISAT[slug] ?? null : null
}

/** Kortin kuvaus kielellä; null jos kuvausta ei ole. */
export function visanKuvaus(slug: string | null | undefined, kieli: 'fi' | 'en'): string | null {
  const t = visanTiedot(slug)
  if (!t) return null
  return kieli === 'en' ? t.en : t.fi
}

/** ISO-viikon numero (ma–su) kalenteripäivälle. */
export function isoViikko(y: number, kk: number, pv: number): number {
  const d = new Date(Date.UTC(y, kk - 1, pv))
  const viikonpaiva = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - viikonpaiva)
  const vuodenAlku = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - vuodenAlku.getTime()) / 86400000 + 1) / 7)
}

/** Pidetäänkö visa tänä kalenteripäivänä (viikonpäivä on jo tarkistettu). */
export function visaPaivana(slug: string | null | undefined, y: number, kk: number, pv: number): boolean {
  const t = visanTiedot(slug)
  if (!t) return true
  if (t.paattynyt) return false
  const iso = `${y}-${String(kk).padStart(2, '0')}-${String(pv).padStart(2, '0')}`
  if (t.paivat) return t.paivat.includes(iso)
  if (t.viikot) return (isoViikko(y, kk, pv) % 2 === 1) === (t.viikot === 'pariton')
  return true
}
