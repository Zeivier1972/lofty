/**
 * Soft background music for the webinar waiting room, made in the browser
 * with the Web Audio API: no audio file, no license, nothing to download.
 *
 * A slow four-chord pad (Cmaj7, Am7, Fmaj7, G6) with a gentle bell note on
 * each chord. Browsers only allow sound after a tap, so it starts from a
 * button and stops when the presentation begins.
 */
const CHORDS: number[][] = [
  [48, 55, 64, 71], // Cmaj7
  [45, 52, 60, 67], // Am7
  [41, 48, 57, 64], // Fmaj7
  [43, 50, 59, 64], // G6
]
const BELLS = [76, 72, 69, 74]
const CHORD_SECS = 8

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

export type WaitingMusic = { stop: () => void }

export function startWaitingMusic(volume = 0.12): WaitingMusic | null {
  const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext
  if (!Ctx) return null
  const ctx: AudioContext = new Ctx()
  const master = ctx.createGain()
  master.gain.value = 0
  master.gain.linearRampToValueAtTime(volume, ctx.currentTime + 2)
  const filter = ctx.createBiquadFilter()
  filter.type = "lowpass"
  filter.frequency.value = 1400
  filter.connect(master)
  master.connect(ctx.destination)

  let step = 0
  let nextAt = ctx.currentTime + 0.1

  const note = (freq: number, at: number, dur: number, peak: number, type: OscillatorType) => {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + Math.min(2.5, dur / 3))
    g.gain.linearRampToValueAtTime(0, at + dur)
    o.connect(g)
    g.connect(filter)
    o.start(at)
    o.stop(at + dur + 0.1)
  }

  const schedule = () => {
    while (nextAt < ctx.currentTime + CHORD_SECS * 2) {
      const i = step % CHORDS.length
      for (const m of CHORDS[i]) {
        note(hz(m), nextAt, CHORD_SECS + 2, 0.06, "sine")
        note(hz(m) * 1.003, nextAt, CHORD_SECS + 2, 0.025, "triangle")
      }
      note(hz(BELLS[i]), nextAt + 1, 3.5, 0.05, "sine")
      note(hz(BELLS[(i + 2) % 4]), nextAt + 5, 3, 0.035, "sine")
      nextAt += CHORD_SECS
      step++
    }
  }
  schedule()
  const timer = window.setInterval(schedule, 4000)

  return {
    stop: () => {
      window.clearInterval(timer)
      try {
        master.gain.cancelScheduledValues(ctx.currentTime)
        master.gain.setValueAtTime(master.gain.value, ctx.currentTime)
        master.gain.linearRampToValueAtTime(0, ctx.currentTime + 1)
        window.setTimeout(() => ctx.close().catch(() => {}), 1200)
      } catch { ctx.close().catch(() => {}) }
    },
  }
}
