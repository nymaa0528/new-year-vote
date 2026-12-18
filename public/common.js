export async function api(method, path, body) {
  const isFile = body instanceof Blob
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body && !isFile ? { 'content-type': 'application/json' } : {},
      body: isFile ? body : body && JSON.stringify(body),
    })
  } catch {
    throw new Error('Сервертэй холбогдсонгүй. Wi-Fi холболтоо шалгана уу.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Алдаа гарлаа. Дахин оролдоно уу.'), { status: res.status })
  return data
}

/** DOM элемент үүсгэнэ. Текстийг зөвхөн node болгож нэмдэг тул HTML тарихгүй. */
export function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children.flat().filter((c) => c != null && c !== false))
  return el
}

/** Санал бүрийг гацуурын нэг бөмбөлгөөр харуулсан үр дүн */
export function resultRows(results) {
  const max = Math.max(1, ...results.map((r) => r.votes))
  return results.map((r) => {
    const row = h(
      'li',
      { className: r.votes === max ? 'result lead' : 'result' },
      h('span', { className: 'result-text' }, r.image && h('img', { src: `/images/${r.image}`, alt: '' }), r.text),
      h('span', { className: 'result-votes' }, String(r.votes)),
      h('span', { className: 'balls' }, Array.from({ length: r.votes }, () => h('i'))),
    )
    row.style.setProperty('--max', max)
    return row
  })
}
