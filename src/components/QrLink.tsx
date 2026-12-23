type Props = { qr: string; url: string; alt: string; fileName: string }

export function QrLink({ qr, url, alt, fileName }: Props) {
  return (
    <>
      <img src={qr} alt={alt} />
      <a href={url} target="_blank">{url}</a>
      <a href={qr} download={fileName}>QR зургийг татах</a>
    </>
  )
}
