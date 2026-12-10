/**
 * Upbeat Latin background music for the webinar waiting room, made in the
 * browser: no audio file, no license, nothing to download.
 *
 * Eight bars at 100 BPM: a dembow beat (kick, snare, shaker), a clave, a
 * syncopated bass and a piano montuno over Am, F, C, G. It is rendered once,
 * offline, into a WAV loop and played through a plain <audio> element, which
 * (unlike live Web Audio) still plays on an iPhone with the silent switch on,
 * and can start right inside the tap because the loop is ready ahead of time.
 */
const BPM = 100
const BARS = 8
const RATE = 32000
const S16 = 60 / BPM / 4 // one sixteenth note, in seconds

// Am, F, C, G, twice: [bass root, chord tones for the piano]
const PROGRESSION: [number, number[]][] = [
  [45, [69, 72, 76]], // Am
  [41, [69, 72, 77]], // F
  [48, [67, 72, 76]], // C
  [43, [67, 71, 74]], // G
]
// Son clave 3-2, in sixteenths over two bars.
const CLAVE = [0, 6, 12, 20, 24]
// Dembow snare hits within a bar (sixteenths).
const SNARE = [3, 6, 11, 14]
// Piano montuno stabs within a bar (sixteenths) and which chord voicing.
const MONTUNO: [number, number][] = [[0, 0], [3, 1], [6, 0], [8, 1], [10, 0], [12, 1], [14, 0]]
// Bass tumbao: [sixteenth, interval from root]
const BASS: [number, number][] = [[0, 0], [6, 0], [10, 7], [12, 12], [14, 7]]

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

/** Renders the loop and returns an object URL for a WAV file, or null. */
export async function renderWaitingMusic(): Promise<string | null> {
  const Off = (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext
  if (!Off) return null
  const secs = BARS * 16 * S16
  const ctx: OfflineAudioContext = new Off(2, Math.ceil(RATE * secs), RATE)
  const out = ctx.createGain()
  out.gain.value = 1
  out.connect(ctx.destination)

  // One second of white noise, reused for snare and shaker.
  const noise = ctx.createBuffer(1, RATE, RATE)
  const nd = noise.getChannelData(0)
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1

  const pan = (node: AudioNode, value: number): AudioNode => {
    if (!ctx.createStereoPanner) return node
    const p = ctx.createStereoPanner(); p.pan.value = value
    node.connect(p); return p
  }
  const env = (at: number, attack: number, peak: number, decay: number) => {
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(peak, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
    return g
  }
  const tone = (freq: number, at: number, type: OscillatorType, peak: number, decay: number, p = 0, attack = 0.005) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq
    const g = env(at, attack, peak, decay)
    o.connect(g); pan(g, p).connect(out)
    o.start(at); o.stop(at + attack + decay + 0.05)
  }
  const kick = (at: number) => {
    const o = ctx.createOscillator(); o.type = "sine"
    o.frequency.setValueAtTime(130, at)
    o.frequency.exponentialRampToValueAtTime(45, at + 0.12)
    const g = env(at, 0.003, 0.9, 0.28)
    o.connect(g); g.connect(out)
    o.start(at); o.stop(at + 0.35)
  }
  const hiss = (at: number, type: BiquadFilterType, f: number, peak: number, decay: number, p = 0) => {
    const src = ctx.createBufferSource(); src.buffer = noise
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f
    const g = env(at, 0.002, peak, decay)
    src.connect(flt); flt.connect(g); pan(g, p).connect(out)
    src.start(at, Math.random() * 0.5, decay + 0.05)
  }

  for (let bar = 0; bar < BARS; bar++) {
    const t0 = bar * 16 * S16
    const [root, chord] = PROGRESSION[bar % PROGRESSION.length]
    const at = (s: number) => t0 + s * S16

    for (let b = 0; b < 16; b += 4) kick(at(b))
    for (const s of SNARE) { hiss(at(s), "bandpass", 1800, 0.45, 0.12); tone(220, at(s), "triangle", 0.15, 0.06) }
    for (let s = 0; s < 16; s += 2) hiss(at(s) + (s % 4 === 2 ? 0.01 : 0), "highpass", 7000, s % 4 === 2 ? 0.16 : 0.08, 0.05, 0.4)
    for (const c of CLAVE) {
      const s = c - (bar % 2) * 16
      if (s >= 0 && s < 16) tone(1750, at(s), "sine", 0.22, 0.05, -0.35)
    }
    for (const [s, interval] of BASS) {
      tone(hz(root + interval - 12), at(s), "triangle", 0.5, 0.22)
      tone(hz(root + interval - 12), at(s), "sine", 0.35, 0.25)
    }
    for (const [s, voice] of MONTUNO) {
      const notes = voice === 0 ? chord : [chord[0] + 12, chord[1], chord[2]]
      notes.forEach((m, k) => {
        tone(hz(m), at(s), "triangle", 0.085, 0.18, (k - 1) * 0.25)
        tone(hz(m) * 2, at(s), "sine", 0.03, 0.12, (k - 1) * 0.25)
      })
    }
  }

  const buf = await ctx.startRendering()
  // Normalise so it is clearly audible without clipping.
  let peak = 0
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]))
  }
  if (peak > 0) {
    const k = 0.85 / peak
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c)
      for (let i = 0; i < d.length; i++) d[i] *= k
    }
  }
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
