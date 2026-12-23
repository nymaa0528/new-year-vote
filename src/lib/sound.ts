/**
 * Эцсийн дүнгийн дуу: “Ая явуулах” дарахад ая (эсвэл бөмбөр), ялагч гарахад баярын дохио.
 * Хөтөч хуудсан дээр нэг удаа дарах хүртэл дуу гаргахгүй, тиймээс unlock() хэрэгтэй.
 */
export function createSound() {
  const ctx = new AudioContext()
  const master = ctx.createGain()
  master.connect(ctx.destination)
  let musicUrl = ''
  let music: Promise<AudioBuffer | null> = Promise.resolve(null)
  let playing: { source: AudioBufferSourceNode; gain: GainNode } | null = null
  let turn = 0

  /** 4 секундын давтагдах бөмбөрийн чимээ */
  function drumRoll() {
    const rate = ctx.sampleRate
    const buffer = ctx.createBuffer(1, rate * 4, rate)
    const data = buffer.getChannelData(0)
    const step = Math.floor(rate / 22)
    for (let hit = 0; hit * step < data.length; hit++) {
      const strength = (hit % 2 ? 0.55 : 0.75) * (0.85 + Math.random() * 0.15)
      for (let i = 0; i < step * 3; i++) {
        const t = i / rate
        const sample = (Math.random() * 2 - 1) * Math.exp(-t * 55) * 0.5 + Math.sin(2 * Math.PI * 130 * t) * Math.exp(-t * 28) * 0.5
        data[(hit * step + i) % data.length] += sample * strength * 0.6
      }
    }
    return buffer
  }
  const drums = drumRoll()

  function stop(fade = 0.25) {
    turn++
    if (!playing) return
    const { source, gain } = playing
    playing = null
    gain.gain.cancelScheduledValues(ctx.currentTime)
    gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3)
    source.stop(ctx.currentTime + fade)
  }

  function fanfare() {
    const start = ctx.currentTime + 0.05
    const out = ctx.createGain()
    out.gain.value = 0.22
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 2600
    filter.connect(out).connect(master)
    const note = (frequency: number, at: number, length: number) => {
      for (const detune of [-6, 6]) {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sawtooth'
        osc.frequency.value = frequency
        osc.detune.value = detune
        gain.gain.setValueAtTime(0, start + at)
        gain.gain.linearRampToValueAtTime(0.5, start + at + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, start + at + length)
        osc.connect(gain).connect(filter)
        osc.start(start + at)
        osc.stop(start + at + length)
      }
    }
    for (const at of [0, 0.16, 0.32]) for (const f of [392, 523.25]) note(f, at, 0.2)
    for (const f of [261.63, 523.25, 659.25, 783.99, 1046.5]) note(f, 0.5, 2.6)

    const crash = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = crash.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp((-i / ctx.sampleRate) * 2.6)
    const source = ctx.createBufferSource()
    const high = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    source.buffer = crash
    high.type = 'highpass'
    high.frequency.value = 4000
    gain.gain.value = 0.35
    source.connect(high).connect(gain).connect(master)
    source.start(start + 0.5)
  }

  /** 5 секундын олон хүний алга ташилт: хүн бүр өөрийн хэмнэлээр ташина */
  let claps: AudioBuffer | null = null
  function clapBuffer() {
    const rate = ctx.sampleRate
    const buffer = ctx.createBuffer(1, rate * 5, rate)
    const data = buffer.getChannelData(0)
    const burst = Math.floor(rate * 0.03)
    for (let person = 0; person < 45; person++) {
      const period = 0.2 + Math.random() * 0.12
      const loud = 0.25 + Math.random() * 0.75
      for (let t = Math.random() * period; t < 5; t += period * (0.9 + Math.random() * 0.2)) {
        const start = Math.floor(t * rate)
        let low = 0
        for (let i = 0; i < burst && start + i < data.length; i++) {
          low += ((Math.random() * 2 - 1) - low) * 0.5 // бүдүүн, бага зэрэг дүлий алга
          data[start + i] += low * Math.exp(-i / (rate * 0.006)) * loud * 0.22
        }
      }
    }
    return buffer
  }

  /** Алга ташилт: хурдан эхэлж, сүүлдээ аажмаар намдана */
  function applause(seconds: number, level: number) {
    if (ctx.state !== 'running') return
    claps ??= clapBuffer()
    const at = ctx.currentTime
    const source = ctx.createBufferSource()
    const band = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    source.buffer = claps
    source.loop = seconds > 5
    band.type = 'bandpass'
    band.frequency.value = 1400
    band.Q.value = 0.6
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(level, at + 0.35)
    gain.gain.setValueAtTime(level, at + seconds * 0.55)
    gain.gain.linearRampToValueAtTime(0, at + seconds)
    source.connect(band).connect(gain).connect(master)
    source.start(at, Math.random() * 2)
    source.stop(at + seconds + 0.1)
  }

  return {
    unlock: () => ctx.resume(),
    /** Нэр дэвшигч бүрийг танилцуулахад */
    applause: () => applause(3, 0.7),
    isLocked: () => ctx.state !== 'running',
    stop,
    setVolume: (percent: number) => master.gain.setTargetAtTime(percent / 100, ctx.currentTime, 0.05),
    load(url: string) {
      if (url === musicUrl) return
      musicUrl = url
      music = url
        ? fetch(url).then((r) => r.arrayBuffer()).then((data) => ctx.decodeAudioData(data)).catch(() => null)
        : Promise.resolve(null)
    },
    async suspense() {
      stop()
      const mine = turn
      const custom = await music
      if (mine !== turn) return // ачаалж байх зуур дараагийн алхам руу шилжсэн
      const source = ctx.createBufferSource()
      const gain = ctx.createGain()
      source.buffer = custom ?? drums
      source.loop = true
      gain.gain.setValueAtTime(custom ? 0.9 : 0.25, ctx.currentTime)
      if (!custom) gain.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 7)
      source.connect(gain).connect(master)
      source.start()
      playing = { source, gain }
    },
    /** Хүрдний заагч хадаас мөргөх чимээ */
    tick() {
      if (ctx.state !== 'running') return
      const at = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(1500, at)
      osc.frequency.exponentialRampToValueAtTime(500, at + 0.035)
      gain.gain.setValueAtTime(0.22, at)
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05)
      osc.connect(gain).connect(master)
      osc.start(at)
      osc.stop(at + 0.06)
    },
    test() {
      if (ctx.state === 'running') fanfare()
    },
    reveal() {
      stop()
      // Дуу түгжээтэй байхад дарааллаад хожим гэнэт дуугарахаас сэргийлнэ
      if (ctx.state === 'running') fanfare()
      applause(8, 1)
    },
  }
}

export type Sound = ReturnType<typeof createSound>

let shared: Sound | null = null
/** Хуудсанд ганц AudioContext байна */
export const getSound = () => (shared ??= createSound())
