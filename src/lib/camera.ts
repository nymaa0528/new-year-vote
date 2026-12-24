import { useEffect, useState } from 'react'

const RTC: RTCConfiguration = { iceServers: [] }

type Signal = {
  type: string
  id?: number
  to?: number
  from?: number
  viewers?: number[]
  publisher?: boolean
  showing?: boolean
  live?: boolean
  sdp?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit | null
}

function socketUrl(role: 'camera' | 'screen') {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${protocol}://${location.host}/camera-signal?role=${role}`
}

async function addIce(pc: RTCPeerConnection, candidate: RTCIceCandidateInit | null | undefined, pending: RTCIceCandidateInit[]) {
  if (!candidate) return
  if (!pc.remoteDescription) pending.push(candidate)
  else await pc.addIceCandidate(candidate)
}

async function flushIce(pc: RTCPeerConnection, pending: RTCIceCandidateInit[]) {
  for (const candidate of pending.splice(0)) await pc.addIceCandidate(candidate)
}

function queuedMessages(ws: WebSocket, handle: (message: Signal) => Promise<void>) {
  let chain = Promise.resolve()
  ws.onmessage = (event) => {
    chain = chain.then(() => handle(JSON.parse(String(event.data)) as Signal)).catch(() => {})
  }
}

export function publishCamera(stream: MediaStream, onStatus: (status: 'waiting' | 'live') => void) {
  const peers = new Map<number, { pc: RTCPeerConnection; pending: RTCIceCandidateInit[] }>()
  let ws: WebSocket | null = null
  let closed = false
  let retry = 0

  const send = (message: object) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message))
  }

  const live = () => [...peers.values()].some((peer) => peer.pc.connectionState === 'connected')

  async function offerTo(id: number) {
    if (closed) return
    peers.get(id)?.pc.close()
    const pc = new RTCPeerConnection(RTC)
    const pending: RTCIceCandidateInit[] = []
    peers.set(id, { pc, pending })
    for (const track of stream.getTracks()) pc.addTrack(track, stream)
    const waitingIce: RTCIceCandidateInit[] = []
    let offerSent = false
    pc.onicecandidate = (event) => {
      if (!event.candidate) return
      if (!offerSent) waitingIce.push(event.candidate.toJSON())
      else send({ type: 'ice', to: id, candidate: event.candidate })
    }
    pc.onconnectionstatechange = () => {
      onStatus(live() ? 'live' : 'waiting')
      if (peers.get(id)?.pc === pc && pc.connectionState === 'failed') void offerTo(id)
    }
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    if (closed || peers.get(id)?.pc !== pc) return
    send({ type: 'offer', to: id, sdp: pc.localDescription })
    offerSent = true
    for (const candidate of waitingIce) send({ type: 'ice', to: id, candidate })
  }

  function connect() {
    ws = new WebSocket(socketUrl('camera'))
    ws.onopen = () => onStatus(live() ? 'live' : 'waiting')
    queuedMessages(ws, async (message) => {
      if (closed) return
      if (message.type === 'hello' && message.viewers) {
        for (const id of message.viewers) await offerTo(id)
        onStatus(live() ? 'live' : 'waiting')
      }
      if (message.type === 'viewer-joined' && message.id) await offerTo(message.id)
      if (message.type === 'viewer-left' && message.id) {
        peers.get(message.id)?.pc.close()
        peers.delete(message.id)
        onStatus(live() ? 'live' : 'waiting')
      }
      if (message.type === 'answer' && message.from && message.sdp) {
        const peer = peers.get(message.from)
        if (!peer) return
        await peer.pc.setRemoteDescription(message.sdp)
        await flushIce(peer.pc, peer.pending)
      }
      if (message.type === 'ice' && message.from) {
        const peer = peers.get(message.from)
        if (peer) await addIce(peer.pc, message.candidate, peer.pending)
      }
    })
    ws.onclose = () => {
      for (const peer of peers.values()) peer.pc.close()
      peers.clear()
      onStatus('waiting')
      if (!closed) retry = window.setTimeout(connect, 1000)
    }
  }

  connect()
  return {
    stop() {
      closed = true
      clearTimeout(retry)
      ws?.close()
      for (const peer of peers.values()) peer.pc.close()
    },
    show(live: boolean) {
      send({ type: 'showing', live })
    },
  }
}

export function watchCamera(onStream: (stream: MediaStream | null) => void, onShowing: (showing: boolean) => void) {
  let ws: WebSocket | null = null
  let pc: RTCPeerConnection | null = null
  let pending: RTCIceCandidateInit[] = []
  let earlyIce: RTCIceCandidateInit[] = []
  let closed = false
  let retry = 0
  let offerWait = 0
  let offerPoll = 0
  let publisherPresent = false
  let haveStream = false

  const send = (message: object) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message))
  }

  function requestOffer() {
    if (!closed && publisherPresent && !haveStream) send({ type: 'need-offer' })
  }

  function armOfferRequest() {
    clearTimeout(offerWait)
    offerWait = window.setTimeout(requestOffer, 800)
  }

  function reset() {
    pc?.close()
    pc = null
    pending = []
    earlyIce = []
    haveStream = false
    onStream(null)
  }

  function connect() {
    ws = new WebSocket(socketUrl('screen'))
    queuedMessages(ws, async (message) => {
      if (closed) return
      if (message.type === 'publisher-left') {
        publisherPresent = false
        onShowing(false)
        reset()
      }
      if (message.type === 'publisher-joined') {
        publisherPresent = true
        onShowing(true)
        armOfferRequest()
      }
      if (message.type === 'hello') {
        publisherPresent = Boolean(message.publisher)
        onShowing(Boolean(message.publisher && message.showing))
        if (publisherPresent) armOfferRequest()
        else reset()
      }
      if (message.type === 'showing') onShowing(Boolean(message.live))
      if (message.type === 'offer' && message.sdp) {
        pc?.close()
        pc = new RTCPeerConnection(RTC)
        pending = []
        const heldIce = earlyIce
        earlyIce = []
        pc.ontrack = (trackEvent) => {
          const stream = trackEvent.streams[0] ?? new MediaStream([trackEvent.track])
          haveStream = true
          trackEvent.track.onended = () => {
            haveStream = false
            onStream(null)
            armOfferRequest()
          }
          onStream(stream)
        }
        pc.onconnectionstatechange = () => {
          if (pc?.connectionState === 'failed') {
            reset()
            armOfferRequest()
          }
        }
        pc.onicecandidate = (iceEvent) => {
          if (iceEvent.candidate) send({ type: 'ice', candidate: iceEvent.candidate })
        }
        await pc.setRemoteDescription(message.sdp)
        await flushIce(pc, pending)
        await flushIce(pc, heldIce)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        send({ type: 'answer', sdp: pc.localDescription })
      }
      if (message.type === 'ice') {
        if (pc) await addIce(pc, message.candidate, pending)
        else if (message.candidate) earlyIce.push(message.candidate)
      }
    })
    ws.onclose = () => {
      publisherPresent = false
      onShowing(false)
      reset()
      if (!closed) retry = window.setTimeout(connect, 1000)
    }
  }

  offerPoll = window.setInterval(requestOffer, 2000)
  connect()
  return () => {
    closed = true
    clearTimeout(retry)
    clearTimeout(offerWait)
    clearInterval(offerPoll)
    ws?.close()
    reset()
    onShowing(false)
  }
}

export function useWinnerCamera(enabled: boolean) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [showing, setShowing] = useState(false)
  useEffect(() => {
    if (!enabled) return
    return watchCamera(setStream, setShowing)
  }, [enabled])
  return showing ? stream : null
}
