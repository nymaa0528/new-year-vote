import { timingSafeEqual } from 'node:crypto'
import { WebSocketServer } from 'ws'
import { readCookie, sha } from './util.js'

const OPEN = 1

export function createCameraHub(adminTokenOf) {
  let publisher = null
  let showing = false
  const viewers = new Map()
  let nextViewerId = 1

  const send = (ws, message) => {
    if (ws?.readyState === OPEN) ws.send(JSON.stringify(message))
  }

  const isAdmin = (req) => {
    const token = adminTokenOf()
    return Boolean(token) && timingSafeEqual(sha(readCookie(req, 'admin')), sha(token))
  }

  function dropPublisher() {
    if (!publisher) return
    publisher = null
    showing = false
    for (const viewer of viewers.values()) send(viewer, { type: 'publisher-left' })
  }

  function setShowing(live) {
    showing = Boolean(live)
    for (const viewer of viewers.values()) send(viewer, { type: 'showing', live: showing })
  }

  function onPublisher(ws) {
    if (publisher && publisher !== ws) {
      const previous = publisher
      publisher = null
      previous.close()
      showing = false
      for (const viewer of viewers.values()) send(viewer, { type: 'publisher-left' })
    }
    publisher = ws
    showing = true
    for (const viewer of viewers.values()) send(viewer, { type: 'publisher-joined' })
    send(ws, { type: 'hello', viewers: [...viewers.keys()] })
    setShowing(true)

    ws.on('message', (raw) => {
      let message
      try {
        message = JSON.parse(String(raw))
      } catch {
        return
      }
      if (message.type === 'showing') setShowing(message.live)
      const viewer = viewers.get(message.to)
      if (viewer && (message.type === 'offer' || message.type === 'ice')) send(viewer, message)
    })
    ws.on('close', () => {
      if (publisher === ws) dropPublisher()
    })
  }

  function onViewer(ws) {
    const id = nextViewerId++
    viewers.set(id, ws)
    send(ws, { type: 'hello', id, publisher: Boolean(publisher), showing })
    if (publisher) send(publisher, { type: 'viewer-joined', id })

    ws.on('message', (raw) => {
      let message
      try {
        message = JSON.parse(String(raw))
      } catch {
        return
      }
      if (message.type === 'need-offer') send(publisher, { type: 'viewer-joined', id })
      if (message.type === 'answer' || message.type === 'ice') send(publisher, { ...message, from: id })
    })
    ws.on('close', () => {
      viewers.delete(id)
      send(publisher, { type: 'viewer-left', id })
    })
  }

  return {
    connected: () => Boolean(publisher && publisher.readyState === OPEN),
    showing: () => Boolean(publisher && publisher.readyState === OPEN && showing),
    attach(server) {
      const wss = new WebSocketServer({
        server,
        path: '/camera-signal',
        verifyClient: ({ req }, done) => done(isAdmin(req)),
      })
      wss.on('connection', (ws, req) => {
        const role = new URL(req.url, 'http://localhost').searchParams.get('role')
        if (role === 'camera') onPublisher(ws)
        else if (role === 'screen') onViewer(ws)
        else ws.close()
      })
    },
  }
}
