// Kaupunginteatterin ohjelmistosivun kuvien haku ja vuorokauden välimuisti.
// Jäsennys ja säännöt: lib/teatterikuvat.ts.

import { unstable_cache } from 'next/cache'
import { HKT_OHJELMISTO, otsikkoAvain, parseHktOhjelmisto } from './teatterikuvat'

const UA = 'Mita-tanaan/1.0 (+https://mitatanaan.fi)'

async function onKuva(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(4000), cache: 'no-store' })
    return res.ok && (res.headers.get('content-type') ?? '').startsWith('image/')
  } catch { return false }
}

async function haeHktKuvatSuoraan(): Promise<[string, string][]> {
  const res = await fetch(HKT_OHJELMISTO, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000), cache: 'no-store' })
  if (!res.ok) throw new Error('HKT HTTP ' + res.status)
  const esitykset = parseHktOhjelmisto(await res.text())
  // Tyhjä tulos = sivun rakenne muuttui: heitetään, jottei tyhjä jää
  // vuorokaudeksi välimuistiin (pubivisojen oppi 26.10.2026: tarkistamatonta
  // vastausta ei tallenneta).
  if (esitykset.length === 0) throw new Error('HKT: ohjelmistosivulta ei löytynyt esityksiä')
  const parit = await Promise.all(esitykset.map(async (e): Promise<[string, string] | null> => {
    for (const kuva of e.kuvat) if (await onKuva(kuva)) return [otsikkoAvain(e.otsikko), kuva]
    return null
  }))
  return parit.filter((p): p is [string, string] => p !== null)
}

const haeHktKuvatValimuistista = unstable_cache(haeHktKuvatSuoraan, ['hkt-ohjelmiston-kuvat-v1'], { revalidate: 86400, tags: ['events'] })

/** Otsikkoavain → kuva. Virheessä tyhjä: kooste ei saa hidastua eikä kaatua
 *  kuvien takia. `aikarajaMs` rajaa odotuksen kylmällä välimuistilla. */
export async function haeHktKuvat(aikarajaMs = 2500): Promise<Map<string, string>> {
  try {
    const parit = await Promise.race([
      haeHktKuvatValimuistista(),
      new Promise<[string, string][]>((r) => setTimeout(() => r([]), aikarajaMs)),
    ])
    return new Map(parit)
  } catch {
    return new Map()
  }
}
