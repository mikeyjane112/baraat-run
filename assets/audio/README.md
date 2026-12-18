# Baraat Run — Dhol Audio Assets (Phase 6, analysis/edit)

> **License status: CLEARED — CC BY 3.0.** "DHOL BEAT.wav" by Johnny
> Kalsi / The Dhol Foundation is licensed under Creative Commons
> Attribution 3.0 Unported; commercial use + remix allowed with credit,
> license link and changes notice. Attribution lives in
> `AUDIO-CREDITS.md` (repo root), a short credit ships in the game's
> How to Play footer, and the stretched loop + one-shots below are
> embedded in the game (Phase 6 integration, 2026-12-18).

## Source

- "DHOL BEAT.wav" — Johnny Kalsi / The Dhol Foundation, via Wikimedia Commons:
  <https://commons.wikimedia.org/wiki/File:DHOL_BEAT.wav>
- Original WAV downloaded from
  <https://upload.wikimedia.org/wikipedia/commons/0/09/DHOL_BEAT.wav>
  (verified reachable; the Ogg transcode was not needed).
- Source file: 8,209,798 bytes (7.9 MiB), **92.71 s, mono, 44.1 kHz, 16-bit PCM**,
  4,088,526 samples.
- Levels (ffmpeg `astats` / `loudnorm`): peak **−0.67 dBFS**, RMS **−17.99 dBFS**,
  integrated loudness **−16.80 LUFS**, true peak −0.67 dBTP, LRA 7.8 LU
  (LRA is inflated by the silent gaps between demo segments — see below).
- Tools used: ffmpeg 8.1.2 (`astats`, `loudnorm`, libopus, libmp3lame),
  Python 3.12 + numpy 1.26 / scipy 1.11 (no librosa available; onset envelope =
  spectral flux from STFT, hop 512 samples ≈ 11.6 ms; tempo = autocorrelation
  of that envelope; onsets refined to ~1 ms by log-RMS jump search).

## What the recording actually is

Not one continuous take: a **demo reel of separate beats** separated by
~2.7 s of digital silence. Sound segments (silence = RMS < −60 dBFS):

| Segment (s) | Dur (s) | RMS (dB) | Peak (dB) | Character |
|---|---:|---:|---:|---|
| 0.00–10.94 | 10.94 | −15.5 | −0.7 | **Main groove, loudest/cleanest — loop source** |
| 13.63–24.57 | 10.94 | −16.9 | −1.3 | Same groove, slightly softer |
| 27.27–28.66 | 1.39 | −16.0 | −3.9 | Fast fill (~0.17 s strokes) |
| 29.99–35.48 | 5.49 | −17.2 | −2.0 | Same groove, half length |
| 38.18–49.11 | 10.93 | −16.6 | −1.6 | Same groove, timing drifts more |
| 51.82–55.09 | 3.27 | −17.3 | −0.8 | Sparse hits → **one-shot source (dha/tilli)** |
| 57.28–58.65 | 1.37 | −14.9 | −0.8 | Fast fill, loud |
| 60.01–70.93 | 10.92 | −17.6 | −3.6 | Same groove after a fill intro, quieter peaks |
| 73.63–76.35 | 2.72 | −16.9 | −2.7 | Sparser variation |
| 79.09–84.56 | 5.47 | −17.5 | −3.5 | Slower-feel variation → **dagga one-shot source** |
| 87.30–92.71 | 5.41 | −16.8 | −3.1 | Slower-feel variation |

Per-5 s RMS of the opening is steady (−15.7, −15.4 dB for 0–10 s); there is no
build/drop inside the main groove — intensity changes only *between* segments.
Note the file starts mid-stroke (first sample already at 0.23 FS), so the very
first hit is truncated; loops were cut from later cycles.

## Tempo / beat grid

The main groove is an **8-matra keherwa cycle**: each matra is a stroke pair —
a tilli (treble) stroke, then a dha (combined) stroke **~119 ms later** —
and the pair repeats every **0.3409 s**.

- Onset-envelope autocorrelation peaks: 0.340 s (r=0.67), 0.681 s (0.61),
  1.022 s (0.66), 1.364 s (0.67), 2.727 s (0.60) — i.e. matra, 2, 3, 4 and
  8-matra cycle all lock.
- Linear fit of dha onsets over the opening 10.94 s: period **0.34088 s**,
  residual σ = 3.6 ms (very steady, human but click-tight).
- **Tempo: 176.0 BPM per matra = 88.0 BPM quarter-note** (2 matra per quarter,
  4/4 bar = 1.3635 s, 8-matra cycle = 2 bars = 2.727 s). For gameplay
  `beatPhase`, use the matra grid (176 BPM) or quarter grid (88 BPM) —
  constants for the extracted loop are below.
- Stroke character per matra within the cycle (low-band <250 Hz vs high-band
  >2 kHz energy, tilli/dha): matra 0–1 bright tilli + full dha
  (L−H ≈ −5/+4 dB), matra 2–3 softer/rounder, matra 4 quiet tilli
  (peak −3.8 dB) + treble-leaning dha, matra 5 full again, matra 6 early
  **dagga** bass stroke (L−H ≈ +7 dB, ~70 ms early — the cycle's signature
  push), matra 7 rounder tilli + full dha. This 8-matra pattern repeats
  audibly identically for 4 cycles in the opening segment, which is what
  makes a clean multi-bar loop possible.

## Extracted loop (primary asset)

Cut from the opening segment, cycles 2–3 (the steadiest, best boundary match):

- **Source cut: 2.9490 s → 8.4030 s** (samples 130,050 → 370,572 @ 44.1 kHz),
  i.e. 8 ms before the cycle-start tilli onset at 2.957 s to 8 ms before the
  equivalent onset at 8.411 s. 16 matra = **4 bars**.
- **Length: 240,522 samples = 5.45401 s** @ 44.1 kHz.
  Implied tempo: matra = 5.45401/16 = **0.340876 s → 176.02 BPM**;
  quarter = **88.01 BPM**; bar = 1.36350 s.
- First tilli onset sits at **+8 ms** in the file; dha ≈ +127 ms; matra *k*
  onset ≈ 0.008 + k·0.340876 s (human timing ±8 ms around grid).
- Boundary: cut-point search over 4–20 ms pre-roll minimised sample jump +
  derivative mismatch (raw jump −0.0005 FS), then a **5 ms equal-power
  crossfade** blended the head with the natural continuation tail from after
  the cut, so the loop join is literally the recording's own continuation.
- Gain: −0.33 dB → **peak −1.00 dBFS, RMS −15.84 dBFS, −15.86 LUFS
  integrated, LRA 0.7 LU** (very steady). Not pushed to −14 LUFS because
  that would need limiting the dha transients; add gain in the mixer instead.
- A 2-bar version (one 8-matra cycle, 2.9450→5.6710 s, 120,217 samples,
  2.72601 s, 176.08/88.04 BPM) is also provided if size ever matters more
  than variety — the 4-bar loop is preferred (the dagga push at matra 6/14
  lands less often, feels less mechanical).

### Seam quality after encoding (measured, decode → 44.1 kHz)

Lossy codecs see silence outside the file, which smears the boundary:
direct-loop files decode with a seam sample-jump of **0.0122 FS (Opus)** /
**0.0097 FS (MP3)** vs a median in-tail sample step of 0.0014 — a possible
faint tick every 5.45 s. The **`-wrap` files fix this**: they carry 100 ms
of wraparound context on each side (tail prepended, head appended) so the
codec encodes the join properly. After trimming the padding in code, seam
jump drops ~10× to **0.0011 FS (Opus)** / **0.0007 FS (MP3)** — below the
natural sample steps in the decay tail; effectively click-free.

**Recommended integration (wrap file + trim):**

```js
const buf = await ctx.decodeAudioData(bytes);        // dhol-loop-4bar-wrap.mp3/.opus
const sr = ctx.sampleRate;
const start = Math.round(0.100 * sr);                // skip 100 ms wrap head
const len   = Math.round(5.454014 * sr);             // exact loop length
const loop  = ctx.createBuffer(1, len, sr);
loop.copyToChannel(buf.getChannelData(0).subarray(start, start + len), 0);
// source.loop = true; gain ~0.7 (decoded Opus peak hits 0.0 dBFS, MP3 −0.43)
// beatPhase: matraDur = 5.454014/16 = 0.340876 s, first onset at +0.008 s
// phase = ((ctx.currentTime - startTime - 0.008) / 0.340876) mod 16
```

MP3-wrap is the safest primary (universal `decodeAudioData` support incl.
Safari, best measured fidelity: corr 0.994 vs master, error RMS −34.4 dB);
Opus-wrap is ~20 % smaller (corr 0.988, error −32.0 dB) if feature-detected.
The non-wrap files are drop-in `loop=true` with no trimming, at the cost of
the faint seam tick above.

Size check vs budget: 4-bar MP3-wrap = 45,810 B → ~61 KB base64;
Opus-wrap = 36,298 B → ~48 KB base64. Current `dist/index.html` is 278 KB,
so either keeps dist ≈ 326–339 KB, well under the 450 KB ceiling.

## One-shots

Each: 5 ms pre-roll, 2 ms fade-in, shaped fade-out, peak-normalised to
−1.00 dBFS (original peaks/gains noted — scale playback gain down if you
want the recording's natural balance: dha 1.0, tilli ~0.85, dagga ~0.65;
use 1.0 for accent punch).

| File | Source onset | Length | Character (L−H) | Orig. peak → gain |
|---|---|---:|---|---|
| `dhol-dha` | 54.517 s (isolated last hit before silence, natural 0.55 s decay to −59 dB) | 0.55 s / 24,255 smp | +1.3 dB, full combined stroke | −0.84 dB → −0.16 dB |
| `dhol-tilli` | 54.177 s | 0.30 s / 13,230 smp | −6.9 dB, bright treble | −1.62 dB → +0.62 dB |
| `dhol-dagga` | 79.634 s | 0.24 s / 10,584 smp | +7.4 dB, pure bass (window ends before next stroke at +251 ms) | −3.60 dB → +2.60 dB |

Caveat: no perfectly isolated dagga exists in the recording (bass strokes are
always followed within ~250 ms), so `dhol-dagga` is a tight window with a
40 ms fade — fine as a layered accent, slightly short as a solo hit.
One-shot onset sits at +5 ms in each file. Decoded MP3/Opus lengths match
the masters sample-exactly (ffmpeg gapless trim; browsers may add a few ms
of encoder delay — inaudible for accents, don't use one-shots as the
metronome).

## Stretched loop actually embedded (Phase 6 integration)

The 176.02 BPM groove was pitch-preserved time-stretched (rubberband)
to a **162 BPM native tempo** so in-game `playbackRate = bpm/162`
(144–174 BPM gameplay, menu 148) stays within 0.89–1.08:

- **`dhol-loop-4bar-wrap-162.mp3`** — 49,781 B, 64 kbps mono MP3,
  6.143 s including wrap context. Constants baked into
  `src/dholloop.js` (generated by `tools/make-dholloop.js`, base64):
  `bpm 162, beats 16, loopDur 5.9259 s, wrapHead 0.10865 s` (trim
  after decode, loop the exact window), `firstTilli +0.0087 s`,
  `dhaOffset +0.138 s` (beatPhase 0; tilli→dha ≈129 ms stretched).
  Matra = 0.37037 s. Loudness −16.75 LUFS, true peak −0.11 dBTP;
  in-game loop gain 0.85 into the music gate (ducking/menu level
  apply), small 0.08 reverb send.
- One-shots embedded alongside: `dhol-dha.mp3` (5,059 B),
  `dhol-tilli.mp3` (2,969 B), `dhol-dagga.mp3` (2,551 B), layered on
  bank/venue (dha), blast (dagga), join/wah (tilli).
- Decode failure anywhere = synth keherwa fallback forever; synth
  core strokes switch off while the sample plays, manjira/clap/
  crowd/riff layers stay (−3 dB). Dist grew 277 → ~362 KB (gate
  raised 280 → 450 KB).

## Preview

`dhol-preview.mp3` (**regenerated 2026-12-18 from the stretched
162 BPM loop**: 24.70 s, 96 kbps mono, −16.8 LUFS, TP −0.72 dB):
wrap head trimmed, loop repeated 4× (starts 0 / 5.93 / 11.85 /
17.78 s), plain for two repeats, then layered accents at matra
boundaries (dha on cycle starts at gain 0.35, tilli on matra 4 at
0.25, dagga on the matra-6/14 push at 0.45), closing dha + fade.
This is the file for Pratik to judge the actual in-game tempo/groove.
**Not for embedding** (297 KB).

## Files

| File | Bytes | Format |
|---|---:|---|
| `dhol-loop-4bar-wrap-162.mp3` | 49,781 | MP3 64 kbps mono — **embedded** (162 BPM stretch, trim 108.65 ms) |
| `dhol-loop-4bar-wrap.mp3` | 45,810 | MP3 64 kbps mono — original-tempo wrap (trim 100 ms) |
| `dhol-loop-4bar-wrap.opus` | 36,298 | Opus 48 kbps mono (trim 100 ms) |
| `dhol-loop-4bar.mp3` | 44,138 | MP3 64 kbps mono, direct-loop |
| `dhol-loop-4bar.opus` | 35,155 | Opus 48 kbps mono, direct-loop |
| `dhol-loop-2bar-wrap.mp3` | 24,076 | MP3 64 kbps mono (trim 100 ms) |
| `dhol-loop-2bar-wrap.opus` | 19,114 | Opus 48 kbps mono (trim 100 ms) |
| `dhol-loop-2bar.mp3` | 22,404 | MP3 64 kbps mono, direct-loop |
| `dhol-loop-2bar.opus` | 17,891 | Opus 48 kbps mono, direct-loop |
| `dhol-dha.mp3` / `.opus` | 5,059 / 3,272 | 64 / 48 kbps mono |
| `dhol-tilli.mp3` / `.opus` | 2,969 / 2,146 | 64 / 48 kbps mono |
| `dhol-dagga.mp3` / `.opus` | 2,551 / 1,771 | 64 / 48 kbps mono |
| `dhol-preview.mp3` | 297,214 | MP3 96 kbps mono, listening only (162 BPM) |

WAV masters were kept in scratch only (481 KB for the loop) — re-extract
from the source timestamps above if a re-encode is ever needed.

## Recommendation: hybrid (loop + one-shot accents) — IMPLEMENTED Phase 6

- **Loop alone** gives the real baraat groove with human timing and the
  matra-6 dagga push that a synth/sequencer would flatten — but it's static:
  no intensity response to gameplay, and the 5.45 s cycle becomes familiar.
- **One-shots alone** (sequencing dha/tilli/dagga) would lose the groove:
  the tilli→dha 119 ms pairing, room decay overlap and micro-timing *are*
  the feel, and the dagga sample is too short to carry a pattern solo.
- **Hybrid**: 4-bar loop as the bed (gain ~0.7), one-shots layered for game
  events — dha on venue-bank / dancer-join, tilli on near-miss/collect,
  dagga on blast — quantised to the matra grid above (schedule at next
  0.340876 s boundary + 8 ms offset) so accents land *in* the groove.
  Total embed cost: loop MP3-wrap + 3 one-shot MP3s ≈ 56 KB raw / ~75 KB
  base64 → dist ≈ 353 KB. Still comfortably under budget.
