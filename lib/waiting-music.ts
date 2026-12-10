/**
 * Soft background music for the webinar waiting room, made in the browser:
 * no audio file, no license, nothing to download.
 *
 * A slow four-chord pad (Cmaj7, Am7, Fmaj7, G6) with gentle bell notes is
 * rendered once, offline, into a 32-second WAV loop and played through a
 * plain <audio> element. An <audio> element (unlike live Web Audio) still
 * plays on an iPhone with the silent switch on, and `play()` can run right
 * inside the tap because the loop is rendered ahead of time.
 */
const CHORDS: number[][] = [
  [48, 55, 64, 71], // Cmaj7
  [45, 52, 60, 67], // Am7
  [41, 48, 57, 64], // Fmaj7
  [43, 50, 59, 64], // G6
]
const BELLS = [76, 72, 69, 74]
const CHORD_SECS = 8
const RATE = 22050

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

/** Renders the loop and returns an object URL for a WAV file, or null. */
export async function renderWaitingMusic(): Promise<string | null> {
  const Off = (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext
  if (!Off) return null
  const secs = CHORD_SECS * CHORDS.length
  const ctx: OfflineAudioContext = new Off(2, RATE * secs, RATE)
  const master = ctx.createGain()
  master.gain.value = 1.6
  const filter = ctx.createBiquadFilter()
  filter.type = "lowpass"
  filter.frequency.value = 1800
  filter.connect(master)
  master.connect(ctx.destination)

  const note = (freq: number, at: number, dur: number, peak: number, type: OscillatorType, pan = 0) => {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + Math.min(2.5, dur / 3))
    g.gain.linearRampToValueAtTime(0, at + dur)
    o.connect(g)
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = pan
      g.connect(p); p.connect(filter)
    } else g.connect(filter)
    o.start(at)
    o.stop(at + dur + 0.05)
  }

  // Each chord overlaps into the next; the last one also rings into the
  // first second so the loop point is smooth.
  for (let i = 0; i < CHORDS.length; i++) {
    const at = i * CHORD_SECS
    CHORDS[i].forEach((m, k) => {
      const pan = (k - 1.5) / 3
      note(hz(m), at, CHORD_SECS + 1.5, 0.11, "sine", pan)
      note(hz(m) * 1.004, at, CHORD_SECS + 1.5, 0.04, "triangle", -pan)
    })
    note(hz(BELLS[i]), at + 1, 3.5, 0.09, "sine", 0.3)
    note(hz(BELLS[(i + 2) % 4]), at + 5, 3, 0.07, "sine", -0.3)
  }
  const buf = await ctx.startRendering()
  return URL.createObjectURL(toWav(buf))
}

function toWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels, len = buf.length
  const data = new DataView(new ArrayBuffer(44 + len * ch * 2))
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)) }
  str(0, "RIFF"); data.setUint32(4, 36 + len * ch * 2, true); str(8, "WAVE")
  str(12, "fmt "); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true)
  data.setUint32(24, buf.sampleRate, true); data.setUint32(28, buf.sampleRate * ch * 2, true)
  data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true)
  str(36, "data"); data.setUint32(40, len * ch * 2, true)
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c))
  let o = 44
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, chans[c][i]))
    data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2
  }
  return new Blob([data], { type: "audio/wav" })
}
