import turningUrl from '../../assets/trophy/trophy.webp'
import stillUrl from '../../assets/trophy/trophy-still.webp'

/** Манай болор цом, тэнхлэгээ тойрон 8 секундэд нэг эргэнэ. scripts/trophy доторх 3D загвараас гаргасан. */
export function Trophy({ className }: { className: string }) {
  return (
    <picture className={className}>
      <source media="(prefers-reduced-motion: reduce)" srcSet={stillUrl} />
      <img src={turningUrl} alt="" width="600" height="1200" />
    </picture>
  )
}
