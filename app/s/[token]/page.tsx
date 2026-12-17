// Jaettu suunnitelma — palvelinrenderöity katselusivu. Snapshot Supabasesta:
// nimet, ajat, osoitteet ja kuvat tallennettiin jakohetkellä, joten linkki
// ei mätäne vaikka alkuperäiset tapahtumat vanhenevat. Ei indeksointiin —
// jaettu suunnitelma on puolijulkinen (linkin tietävät näkevät).
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/supabase'
import { JaettuToiminnot, JaettuAskeleet, type JaettuAskelDTO } from '@/components/JaettuSuunnitelma'

export const dynamic = 'force-dynamic'

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://mitatanaan.fi'

interface Rivi {
  token: string
  otsikko: string | null
  paiva: string | null
  alku_klo: string | null
  askeleet: JaettuAskelDTO[]
}

async function hae(token: string): Promise<Rivi | null> {
  if (!supabaseAdmin || !/^[A-Za-z0-9]{6,16}$/.test(token)) return null
  const { data } = await supabaseAdmin
    .from('jaetut_suunnitelmat')
    .select('token, otsikko, paiva, alku_klo, askeleet')
    .eq('token', token)
    .maybeSingle()
  return (data as Rivi | null) ?? null
}

function paivaTeksti(paiva: string | null): string {
  if (!paiva) return ''
  try {
    return new Date(`${paiva}T12:00:00Z`).toLocaleDateString('fi-FI', {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
    })
  } catch { return paiva }
}

type Props = { params: Promise<{ token: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params
  const rivi = await hae(token)
  if (!rivi) return { title: 'Suunnitelmaa ei löydy', robots: { index: false } }
  const otsikko = rivi.otsikko || 'Suunnitelma'
  const kuvaus = `${paivaTeksti(rivi.paiva)} · ${rivi.askeleet.length} pysähdystä — Mitä tänään`
  // Jakokuvassa näkyvät illan oikeat askeleet (a=kellonaika|nimi), ei
  // pelkkää lukumäärää: kaveri näkee WhatsApp-viestistä, mihin ollaan menossa.
  const askelParametrit = rivi.askeleet.slice(0, 8).map((a) => `&a=${encodeURIComponent(`${a.klo ?? ''}|${a.nimi.slice(0, 60)}`)}`).join('')
  const og = `${BASE}/api/og?malli=suunnitelma&title=${encodeURIComponent(otsikko)}&date=${encodeURIComponent(paivaTeksti(rivi.paiva))}&location=${encodeURIComponent(`${rivi.askeleet.length} pysähdystä`)}${askelParametrit}`
  return {
    title: otsikko,
    description: kuvaus,
    robots: { index: false, follow: false },
    openGraph: { title: otsikko, description: kuvaus, images: [{ url: og, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title: otsikko, description: kuvaus, images: [og] },
  }
}

export default async function JaettuSuunnitelmaSivu({ params }: Props) {
  const { token } = await params
  const rivi = await hae(token)
  if (!rivi) notFound()

  const paiva = (() => { const p = paivaTeksti(rivi.paiva); return p.charAt(0).toUpperCase() + p.slice(1) })()

  // YKSI KORTTI JA YKSI NAPPI (omistaja 16.12.2026). Tämä sivu on usein
  // ensikosketus koko sovellukseen (linkki tulee WhatsAppissa): otsikko, päivä,
  // illan askeleet ja nappi, joka avaa saman suunnitelman sovelluksessa.
  // Tunnuslukumerkit, kartta, reittiohjeet, toinen nappi ja selitystekstit
  // poistuivat; alatunniste on piilossa (components/Footer).
  return (
    <main className="teema-mv min-h-screen text-white" style={{ background: '#0a0a0c' }}>
      <div className="max-w-md mx-auto px-4 py-5 sm:py-10">
        <div className="rounded-[28px] p-5 sm:p-6"
          style={{
            border: '1px solid rgba(255,255,255,.1)',
            background: 'radial-gradient(120% 60% at 15% 0%, rgba(var(--kor-rgb),.22) 0%, rgba(var(--kor-rgb),.06) 45%, rgba(255,255,255,.02) 100%)',
          }}>
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon-192.png?v=4" alt="" width={30} height={30} style={{ borderRadius: 8, border: '1px solid rgba(255,255,255,.16)' }} />
            <span className="text-[15px] font-black text-white/90">Mitä tänään?</span>
          </div>
          <h1 className="font-black text-[30px] leading-[1.1] mt-4" style={{ letterSpacing: '-0.02em' }}>
            {rivi.otsikko || 'Suunnitelma'}
          </h1>
          {rivi.paiva && <p className="font-bold text-[17px] mt-1.5" style={{ color: 'var(--kor-vaalea)' }}>{paiva}</p>}

          <div className="mt-4 mb-5 pt-2" style={{ borderTop: '1px solid rgba(255,255,255,.08)' }}>
            <JaettuAskeleet askeleet={rivi.askeleet} paiva={rivi.paiva} />
          </div>

          <JaettuToiminnot token={rivi.token} otsikko={rivi.otsikko} paiva={rivi.paiva} alkuKlo={rivi.alku_klo} askeleet={rivi.askeleet} />
        </div>
        <p className="text-center text-[14px] font-semibold pt-5 pb-4" style={{ color: 'rgba(255,255,255,.4)' }}>
          Tehty Mitä tänään -sovelluksella
        </p>
      </div>
    </main>
  )
}
