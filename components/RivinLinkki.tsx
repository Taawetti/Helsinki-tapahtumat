import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'

/** Laskeutumissivun listan rivin kääre (lib/sivun-kooste).
 *
 *  Oma tapahtumasivu → sisäinen linkki. Rivi toisesta lähteestä (lippukauppa,
 *  keikkapaikan oma kalenteri) → järjestäjän sivu uuteen välilehteen, tai
 *  pelkkä rivi, jos linkkiä ei ole. Sellaisella rivillä EI ole /e/-linkkiä:
 *  sen osoite laukaisisi koostehaun jokaisella hakukoneen käynnillä.
 *  href undefined = sivun oma kalenterihaku (varapolku): rivillä on aina
 *  oma sivu. */
export default function RivinLinkki({ rivi, className, style, children }: {
  rivi: { id: string; href?: string | null; ulkoinen?: string | null }
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const href = rivi.href === undefined ? `/e/${encodeURIComponent(rivi.id)}` : rivi.href
  if (href) return <Link href={href} className={className} style={style}>{children}</Link>
  if (rivi.ulkoinen) return <a href={rivi.ulkoinen} target="_blank" rel="noopener noreferrer nofollow" className={className} style={style}>{children}</a>
  return <div className={className} style={style}>{children}</div>
}
