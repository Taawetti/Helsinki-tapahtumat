// Teattereiden omat kuvat lippukaupan pikkukuvien tilalle.
//
// ONGELMA (mitattu 16.12.2026, kooste 16.–25.12.): 43 tapahtumalla ainoa kuva
// oli lippu.fi:n 222×222 px:n listakuva, ja 37 niistä oli teatteriesityksiä
// (Helsingin Kaupunginteatteri ja Lilla Teatern 18, Kansallisteatteri 5,
// loput pienempiä näyttämöitä). Syötteessä ne näkyvät pieninä kehyskuvina.
//
// MISTÄ ISOMPI KUVA. EI lippukaupasta: lippu.fi:n ja Eventimin robots.txt
// kieltää haut, ja app/api/lippu pysyy siksi yhdessä kyselyssä (ks. sen
// kommentti). Kuvapalvelimella ei myöskään ole isompaa versiota samasta
// tiedostosta (kokeiltu 12 kokoa, kaikki 404). Teatterin OMA sivu sen sijaan
// on julkinen ohjelmistosivu, jonka robots.txt sallii:
//   - hkt.fi/esitykset/ listaa jokaisen esityksen nimen ja kuvan
//     (<article class="show--list-item"> … <img src="…-360x248.jpg" alt="Nimi">);
//     samasta kuvasta on 1024 px:n versio (…-1024x704.jpg, 100–240 kt).
//     Yksi sivu, 150 kt, haetaan kerran vuorokaudessa.
//   - kansallisteatteri.fi/esitys/<nimi> kertoo og:image-kuvan (1200×630):
//     haku on app/api/theatre-reitissä, tässä vain jäsennin.
//
// Tässä tiedostossa on vain puhdas logiikka (testit scripts/test-categories.ts).
// Verkkohaku ja välimuisti: lib/teatterikuvat-haku.ts.

import { parempiKuva } from './kuvakoko'
import { decodeEntities } from './postbar-parse'

export const HKT_OHJELMISTO = 'https://hkt.fi/esitykset/'

/** Otsikko vertailumuotoon: pienet kirjaimet, tarkkeet ja välimerkit pois.
 *  "Kaksitoista Lahjaa Joulupukille" = "Kaksitoista lahjaa Joulupukille",
 *  "No-No" = "no-no", "När Baba Faller I Poolen Är Kl. 23.47" = sivun asu. */
export function otsikkoAvain(otsikko: string): string {
  return otsikko
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export interface HktEsitys {
  otsikko: string
  /** Kuvaehdokkaat parhaasta alkaen: 1024 px:n versio, sitten alkuperäinen. */
  kuvat: string[]
  sivu: string
}

/** WordPressin pienennetystä kuvasta (…-360x248.jpg) 1024 px:n versio ja
 *  alkuperäinen. Korkeus lasketaan pikkukuvan suhteesta; jos teema on
 *  rajannut pikkukuvan eri suhteeseen, osoite ei osu ja alkuperäinen kelpaa. */
export function hktKuvaehdokkaat(src: string): string[] {
  const m = src.match(/^(.*)-(\d+)x(\d+)(\.\w+)$/)
  if (!m) return [src]
  const [, alku, w, h, paate] = m
  const korkeus = Math.round((1024 * Number(h)) / Number(w))
  // 360×248 on rajattu 1600×1100:sta: oikea korkeus on 704, laskettu 705.
  const ehdokkaat = new Set([`${alku}-1024x${Math.round((1024 * 1100) / 1600)}${paate}`, `${alku}-1024x${korkeus}${paate}`, `${alku}${paate}`])
  return [...ehdokkaat]
}

export function parseHktOhjelmisto(html: string): HktEsitys[] {
  const out: HktEsitys[] = []
  for (const m of html.matchAll(/<article class="show--list-item">([\s\S]*?)<\/article>/g)) {
    const lohko = m[1]
    const sivu = lohko.match(/<a href="(https:\/\/hkt\.fi\/esitykset\/[^"]+)"/)?.[1]
    const img = lohko.match(/<img\b[^>]*>/)?.[0] ?? ''
    const src = img.match(/\bsrc="(https:\/\/[^"]+)"/)?.[1]
    const nimi = lohko.match(/<h2[^>]*>\s*(?:<a[^>]*>)?\s*([^<]+)/)?.[1] ?? img.match(/\balt="([^"]*)"/)?.[1]
    const otsikko = decodeEntities(nimi ?? '').replace(/\s+/g, ' ').trim()
    if (!sivu || !src || !otsikko) continue
    out.push({ otsikko, kuvat: hktKuvaehdokkaat(src), sivu })
  }
  return out
}

/** Sivun ensimmäinen oma og:image (teeman oletuskuva ohitetaan). */
export function parseOgKuva(html: string): string | null {
  for (const m of html.matchAll(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/g)) {
    const u = decodeEntities(m[1])
    if (/^https:\/\//.test(u) && !/\/themes\//.test(u)) return u
  }
  return null
}

/** Helsingin Kaupunginteatterin näyttämöt (myös Lilla Teatern ja Studio Pasila). */
const HKT_PAIKKA = /kaupunginteatteri|lilla teatern|studio pasila|arena-näyttämö/i
const HKT_LINKKI = /helsingin-kaupunginteatteri|hkt\.fi/i

interface Kuvallinen {
  title: string
  image: string | null
  infoUrl?: string | null
  location?: { name?: string | null } | null
}

/** Vaihtaa Kaupunginteatterin esitysten pikkukuvan (tai puuttuvan kuvan)
 *  teatterin omaan kuvaan. Osuma vaatii SAMAN otsikon ja teatterin
 *  näyttämön tai lippulinkin: pelkkä otsikko ei riitä ("Frozen" voi olla
 *  muukin tapahtuma). Palauttaa vaihdettujen määrän. */
export function paivitaHktKuvat(events: Kuvallinen[], kuvat: ReadonlyMap<string, string>): number {
  if (kuvat.size === 0) return 0
  let n = 0
  for (const e of events) {
    if (!HKT_PAIKKA.test(e.location?.name ?? '') && !HKT_LINKKI.test(e.infoUrl ?? '')) continue
    const kuva = kuvat.get(otsikkoAvain(e.title))
    if (kuva && parempiKuva(e.image, kuva)) { e.image = kuva; n++ }
  }
  return n
}
