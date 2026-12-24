import type { ReactNode } from 'react'

type Props = { title: string; count: number; total: number; qr: string; url: string; alt: string; fileName: string; children?: ReactNode }

/** QR, хаяг, хэдэн хүн оролцсон нэг дор */
export function SharePanel({ title, count, total, qr, url, alt, fileName, children }: Props) {
  return (
    <section className="panel share">
      <img src={qr} alt={alt} />
      <div>
        <h2>{title}</h2>
        <p className="share-count"><b>{count}</b>{total > 0 && ` / ${total} хүн`}</p>
        {total > 0 && <progress value={count} max={total} aria-label={title} />}
        <div className="share-links">
          <a href={url} target="_blank">{url}</a>
          <a href={qr} download={fileName}>QR зургийг татах</a>
          {children}
        </div>
      </div>
    </section>
  )
}
