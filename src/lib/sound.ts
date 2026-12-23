import applauseUrl from '../assets/sounds/applause.mp3'
import awardTitleUrl from '../assets/sounds/award-title.mp3'
import drumrollUrl from '../assets/sounds/drumroll.wav'
import tickUrl from '../assets/sounds/tick.wav'
import winnerUrl from '../assets/sounds/winner.mp3'

const REVEAL_APPLAUSE_S = 10
const TEST_S = 5
const AWARD_TITLE_LEVEL = 0.7

type Voice = { source: AudioBufferSourceNode; gain: GainNode }

/**
 * Тайзны дуу: “Ая явуулах” дарахад ая (эсвэл бөмбөр), ялагч гарахад баярын дохио, алга ташилт.
 * Хөтөч хуудсан дээр нэг удаа дарах хүртэл дуу гаргахгүй, тиймээс unlock() хэрэгтэй.
 */
function createSound() {
  const ctx = new AudioContext()
  const master = ctx.createGain()
  // Баярын дохио, алга ташилт давхцахад дуу хагарахаас сэргийлнэ
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -6, knee: 6, ratio: 12, attack: 0.003, release: 0.2 })
  master.connect(limiter).connect(ctx.destination)

  const load = (url: string): Promise<AudioBuffer | null> =>
    fetch(url).then((r) => r.arrayBuffer()).then((data) => ctx.decodeAudioData(data)).catch(() => null)
  const drums = load(drumrollUrl)
  const winnerMusic = load(winnerUrl)
  const claps = load(applauseUrl)
  const awardTitleMusic = load(awardTitleUrl)
  let tickBuffer: AudioBuffer | null = null
  load(tickUrl).then((buffer) => (tickBuffer = buffer))

  let musicUrl = ''
  let music: Promise<AudioBuffer | null> = Promise.resolve(null)
  let themeUrl = ''
  let theme: Promise<AudioBuffer | null> = Promise.resolve(null)
  let themeVoice: Voice | null = null
  let themeTurn = 0
  let awardTitleVoice: Voice | null = null
  let awardTitleTurn = 0
  let suspenseVoice: Voice | null = null
  let suspenseTurn = 0
  let effectsTurn = 0
  const effects = new Set<Voice>()

  // Дуу түгжээтэй байхад дарааллаад хожим гэнэт дуугарахаас сэргийлнэ
  const isLocked = () => ctx.state !== 'running'

  function play(buffer: AudioBuffer, level: number, offset = 0): Voice {
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    source.buffer = buffer
    gain.gain.value = level
    source.connect(gain).connect(master)
    source.start(0, offset)
    return { source, gain }
  }

  function fadeOut({ source, gain }: Voice, seconds: number) {
    gain.gain.cancelScheduledValues(ctx.currentTime)
    gain.gain.setTargetAtTime(0, ctx.currentTime, seconds / 3)
    source.stop(ctx.currentTime + seconds)
  }

  async function playEffect(loading: Promise<AudioBuffer | null>, level: number, { seconds = Infinity, spread = 0, fadeIn = 0 } = {}) {
    if (isLocked()) return
    const mine = effectsTurn
    const buffer = await loading
    if (!buffer || mine !== effectsTurn) return
    const voice = play(buffer, level, Math.random() * spread)
    effects.add(voice)
    voice.source.onended = () => effects.delete(voice)
    const at = ctx.currentTime
    if (fadeIn) {
      voice.gain.gain.setValueAtTime(0, at)
      voice.gain.gain.linearRampToValueAtTime(level, at + fadeIn)
    }
    if (seconds !== Infinity) {
      voice.gain.gain.setValueAtTime(level, at + seconds * 0.55)
      voice.gain.gain.linearRampToValueAtTime(0, at + seconds)
      voice.source.stop(at + seconds)
    }
  }

  function stop() {
    suspenseTurn++
    if (suspenseVoice) fadeOut(suspenseVoice, 0.25)
    suspenseVoice = null
  }

  return {
    unlock: () => ctx.resume(),
    isLocked,
    setVolume: (percent: number) => void master.gain.setTargetAtTime(percent / 100, ctx.currentTime, 0.05),
    load(url: string) {
      if (url === musicUrl) return
      musicUrl = url
      music = url ? load(url) : Promise.resolve(null)
    },
    async suspense() {
      stop()
      const mine = suspenseTurn
      const custom = await music
      const buffer = custom ?? (await drums)
      if (!buffer || mine !== suspenseTurn) return // ачаалж байх зуур дараагийн алхам руу шилжсэн
      suspenseVoice = play(buffer, custom ? 0.9 : 0.25)
      suspenseVoice.source.loop = true
      if (!custom) {
        suspenseVoice.gain.gain.setValueAtTime(0.25, ctx.currentTime)
        suspenseVoice.gain.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 7)
      }
    },
    stop,
    /** Нууц агентын ая: дэлгэц солигдтол тасралтгүй давтагдана */
    loadTheme(url: string) {
      if (url === themeUrl) return
      themeUrl = url
      theme = url ? load(url) : Promise.resolve(null)
    },
    async startTheme() {
      const mine = ++themeTurn
      const buffer = await theme
      if (!buffer || mine !== themeTurn) return
      themeVoice = play(buffer, 0.9)
      themeVoice.source.loop = true
    },
    stopTheme() {
      themeTurn++
      if (themeVoice) fadeOut(themeVoice, 1)
      themeVoice = null
    },
    /** Номинацийн нэр дэлгэц дээр байхад сүрлэг ая давтагдана */
    async startAwardTitle() {
      const mine = ++awardTitleTurn
      const buffer = await awardTitleMusic
      if (!buffer || mine !== awardTitleTurn) return
      awardTitleVoice = play(buffer, 0)
      awardTitleVoice.source.loop = true
      awardTitleVoice.gain.gain.setValueAtTime(0, ctx.currentTime)
      awardTitleVoice.gain.gain.linearRampToValueAtTime(AWARD_TITLE_LEVEL, ctx.currentTime + 0.3)
    },
    stopAwardTitle() {
      awardTitleTurn++
      if (awardTitleVoice) fadeOut(awardTitleVoice, 1.5)
      awardTitleVoice = null
    },
    /** Нэр дэвшигч бүрийг танилцуулахад */
    applause: () => void playEffect(claps, 0.7, { seconds: 3.5, spread: 6, fadeIn: 0.3 }),
    reveal() {
      stop()
      playEffect(winnerMusic, 0.85)
      playEffect(claps, 0.8, { seconds: REVEAL_APPLAUSE_S, spread: 3, fadeIn: 0.8 })
    },
    /** Дараагийн шагнал, горим руу шилжихэд өмнөх ялагчийн дуу үргэлжлэхгүй */
    hush() {
      effectsTurn++
      for (const voice of effects) fadeOut(voice, 0.6)
      effects.clear()
    },
    /** Хүрдний заагч хадаас мөргөх чимээ */
    tick() {
      if (isLocked() || !tickBuffer) return
      play(tickBuffer, 0.6).source.playbackRate.value = 0.94 + Math.random() * 0.12
    },
    test: () => void playEffect(winnerMusic, 0.85, { seconds: TEST_S }),
  }
}

export type Sound = ReturnType<typeof createSound>

let shared: Sound | null = null
/** Хуудсанд ганц AudioContext байна */
export const getSound = () => (shared ??= createSound())
