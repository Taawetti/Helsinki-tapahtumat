// Omistajan hyväksymien baarilajien kirjoitus kantaan
// (venue_ratings.sub_categories). Lista: data/baarilajit-hyvaksytyt.json.
//
// TAUSTA (17.12.2026): 530 baarista vain 100 oli missään lajissa, koska leima
// vaati tekstitodisteen paikan nimestä (scripts/korjaa-alakategoriat.ts).
// Omistaja kävi 150 arvostelluinta baaria läpi rivi riviltä ja hyväksyi
// lisäykset ja poistot. Uusi leima 'pubi' = Ravintolat-välilehden Pubit.
//
// Ajo on TOISTETTAVA: uusi leimajoukko = (kannan nykyiset + lisättävät) ilman
// poistettavia, joten toinen ajo ei muuta mitään. Vain sub_categories-sarake
// kirjoitetaan. Sovellus näkee muutoksen tunnin sisällä (rikastusvälimuisti).
//
// Ajo: npx tsx scripts/kirjoita-baarilajit.ts [--dry]

import { readFileSync } from 'node:fs'

for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/)
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!
const H = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }
const DRY = process.argv.includes('--dry')

interface Muutos { avain: string; nimi: string; lisaa: string[]; poista: string[] }
const { muutokset } = JSON.parse(readFileSync('data/baarilajit-hyvaksytyt.json', 'utf8')) as { muutokset: Muutos[] }

;(async () => {
  let muutettu = 0, ennallaan = 0, virhe = 0
  for (const m of muutokset) {
    const haku = await fetch(`${SB_URL}/rest/v1/venue_ratings?select=venue_key,sub_categories&venue_key=eq.${encodeURIComponent(m.avain)}`, { headers: H })
    const rivit = (await haku.json()) as { venue_key: string; sub_categories: string[] | null }[]
    if (!haku.ok || !Array.isArray(rivit) || rivit.length !== 1) { virhe++; console.error(`  rivi puuttuu tai ei yksikäsitteinen: ${m.avain} (${Array.isArray(rivit) ? rivit.length : haku.status})`); continue }
    const vanhat = Array.isArray(rivit[0].sub_categories) ? rivit[0].sub_categories : []
    const uudet = [...new Set([...vanhat, ...m.lisaa])].filter((s) => !m.poista.includes(s))
    if (JSON.stringify(uudet) === JSON.stringify(vanhat)) { ennallaan++; continue }
    console.log(`  ${m.nimi}: [${vanhat.join(', ')}] → [${uudet.join(', ')}]`)
    if (DRY) { muutettu++; continue }
    const res = await fetch(`${SB_URL}/rest/v1/venue_ratings?venue_key=eq.${encodeURIComponent(m.avain)}`, {
      method: 'PATCH',
      headers: { ...H, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ sub_categories: uudet }),
    })
    if (res.ok) muutettu++
    else { virhe++; console.error(`  patch ${res.status}: ${m.avain}`) }
  }
  console.log(`${DRY ? 'KUIVAHARJOITUS' : 'VALMIS'}: muutettu ${muutettu}, ennallaan ${ennallaan}, virheitä ${virhe} (paikkoja ${muutokset.length})`)
  if (virhe) process.exit(1)
})()
