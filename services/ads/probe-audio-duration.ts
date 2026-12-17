/**
 * Read duration from an MP3 (Xing/CBR) or WAV buffer without ffmpeg,
 * plus exact shot-duration sync rule: roundHalfUp(mp3Sec + 1s).
 */

import { AD_SHOT_MAX_SEC, AD_SHOT_MIN_SEC } from "@/lib/ads/constants"

const MP3_BITRATES: Record<number, number[]> = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
}

const MP3_SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
}

function skipId3v2(buffer: Buffer): number {
  if (buffer.length < 10 || buffer.toString("ascii", 0, 3) !== "ID3") return 0
  const size =
    ((buffer[6] & 0x7f) << 21) |
    ((buffer[7] & 0x7f) << 14) |
    ((buffer[8] & 0x7f) << 7) |
    (buffer[9] & 0x7f)
  return 10 + size
}

function findMp3Frame(buffer: Buffer, start: number): number {
  for (let offset = start; offset + 4 <= buffer.length; offset += 1) {
    if (buffer[offset] === 0xff && (buffer[offset + 1] & 0xe0) === 0xe0) {
      return offset
    }
  }
  return -1
}

function readMp3Frame(
  buffer: Buffer,
  offset: number,
): {
  frameSize: number
  sampleRate: number
  samplesPerFrame: number
  bitrate: number
} | null {
  if (offset + 4 > buffer.length) return null
  const b1 = buffer[offset + 1]
  const b2 = buffer[offset + 2]
  const versionBits = (b1 >> 3) & 0x03
  const layerBits = (b1 >> 1) & 0x03
  const bitrateIndex = (b2 >> 4) & 0x0f
  const sampleRateIndex = (b2 >> 2) & 0x03
  const padding = (b2 >> 1) & 0x01
  if (layerBits !== 1 || bitrateIndex === 0 || bitrateIndex === 15) return null
  if (sampleRateIndex === 3) return null

  const mpeg = versionBits === 3 ? 1 : 2
  const sampleRate = MP3_SAMPLE_RATES[versionBits]?.[sampleRateIndex]
  const bitrate = MP3_BITRATES[mpeg]?.[bitrateIndex]
  if (!sampleRate || !bitrate) return null

  const samplesPerFrame = mpeg === 1 ? 1152 : 576
  const frameSize =
    Math.floor((144 * bitrate * 1000) / sampleRate / mpeg) + padding
  if (frameSize < 4) return null
  return { frameSize, sampleRate, samplesPerFrame, bitrate }
}

function probeMp3DurationSeconds(buffer: Buffer): number | null {
  const frameOffset = findMp3Frame(buffer, skipId3v2(buffer))
  if (frameOffset < 0) return null
  const frame = readMp3Frame(buffer, frameOffset)
  if (!frame) return null

  const channelMode = (buffer[frameOffset + 3] >> 6) & 0x03
  const mpeg1 = frame.samplesPerFrame === 1152
  const sideInfo = mpeg1
    ? channelMode === 3
      ? 17
      : 32
    : channelMode === 3
      ? 9
      : 17
  const xingOffset = frameOffset + 4 + sideInfo
  if (xingOffset + 12 <= buffer.length) {
    const tag = buffer.toString("ascii", xingOffset, xingOffset + 4)
    if (tag === "Xing" || tag === "Info") {
      const flags = buffer.readUInt32BE(xingOffset + 4)
      if (flags & 0x01 && xingOffset + 12 <= buffer.length) {
        const frames = buffer.readUInt32BE(xingOffset + 8)
        if (frames > 0) {
          return (frames * frame.samplesPerFrame) / frame.sampleRate
        }
      }
    }
  }

  const audioBytes = buffer.length - frameOffset
  return (audioBytes * 8) / (frame.bitrate * 1000)
}

function probeWavDurationSeconds(buffer: Buffer): number | null {
  if (buffer.length < 44) return null
  if (buffer.toString("ascii", 0, 4) !== "RIFF") return null
  if (buffer.toString("ascii", 8, 12) !== "WAVE") return null

  let offset = 12
  let byteRate = 0
  let dataBytes = 0
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString("ascii", offset, offset + 4)
    const size = buffer.readUInt32LE(offset + 4)
    const payload = offset + 8
    if (type === "fmt " && payload + 8 <= buffer.length) {
      byteRate = buffer.readUInt32LE(payload + 8)
    } else if (type === "data") {
      dataBytes = size
      break
    }
    offset = payload + size + (size % 2)
  }
  if (byteRate <= 0 || dataBytes <= 0) return null
  return dataBytes / byteRate
}

export function probeAudioDurationSeconds(buffer: Buffer): number | null {
  const wav = probeWavDurationSeconds(buffer)
  if (wav && wav > 0) return Math.round(wav * 100) / 100
  const mp3 = probeMp3DurationSeconds(buffer)
  return mp3 && mp3 > 0 ? Math.round(mp3 * 100) / 100 : null
}

/**
 * Exact shot duration rule from voiceover MP3 length:
 * roundHalfUp(mp3Sec + 1s) — e.g. 3.5s + 1 = 4.5 -> 5s, 3.4s + 1 = 4.4 -> 4s.
 */
export function shotDurationFromVoiceover(mp3DurationSec: number): number {
  const target = mp3DurationSec + 1
  const rounded = Math.floor(target + 0.5)
  return Math.min(AD_SHOT_MAX_SEC, Math.max(AD_SHOT_MIN_SEC, rounded))
}
