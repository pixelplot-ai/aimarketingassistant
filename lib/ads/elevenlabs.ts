/**
 * Shared ElevenLabs voice types, filter/sort helpers, and v3/v4 audio tag rules.
 */

export const ELEVENLABS_TARGET_MODEL = "eleven_v3" as const
export const ELEVENLABS_DIALOGUE_MODEL = "eleven_v4" as const

export type ElevenLabsSpeechModel =
  | typeof ELEVENLABS_TARGET_MODEL
  | typeof ELEVENLABS_DIALOGUE_MODEL

export interface ElevenLabsVoice {
  voice_id: string
  name: string
  samples?: unknown[]
  category: string
  fine_tuning?: {
    language?: string
    is_allowed_to_fine_tune?: boolean
    finetuning_state?: string
    [key: string]: unknown
  }
  labels: {
    [key: string]: string
  }
  description: string
  preview_url?: string
  available_for_tiers?: string[]
  settings?: {
    stability: number
    similarity_boost: number
    style: number
    use_speaker_boost: boolean
  }
  sharing?: {
    status?: string
    category?: string
    [key: string]: unknown
  }
  high_quality_base_model_ids?: string[]
  verified_languages?: Array<{
    language: string
    locale?: string
    accent?: string
    model_id?: string
    preview_url?: string
  }>
}

export const ELEVENLABS_V3_AUDIO_TAG_LAW = [
  "Voiceover is generated separately with ElevenLabs v4 Text-to-Dialogue. Every non-empty spoken line MUST include 1 English square-bracket performance tag at the start (e.g. [warmly], [reassuring], [curious], [confident], [calmly], [excited], [thoughtful], [softly]).",
  "Put tags strictly in voiceover/spokenLine fields — NEVER in titles, decors, beats, imagePrompts, videoPrompt, or foley audioDirection.",
  "Never stack two tags back-to-back (no '[warmly] [excited]'). Add a 2nd tag only on a longer line with a real emotional turn. Avoid [short pause]/[long pause] inside short lines.",
  "Match the tag to the brand tone and words (never put [sarcastic] or [frustrated] on a calm technical benefit). Keep tags in English even when the ad is in Romanian or another language; they are not spoken aloud and do not count toward word budgets.",
  "Allowed families: emotions [warmly] [reassuring] [curious] [happy] [excited] [thoughtful] [surprised] [sarcastic] [annoyed] [frustrated]; delivery [softly] [whispers] [slowly]; reactions [chuckles] [sighs] [exhales] [clears throat]. Never use visual, music, or SFX tags like [music], [applause], or [standing].",
].join(" ")

export const ELEVENLABS_ENERGETIC_ADDENDUM =
  "ENERGETIC AD PACING: Favor brisk, lively delivery tags ([briskly], [energetic], [upbeat], [confident]) that match the brand tone. NEVER use ellipses (... or …), [slowly], or [short pause] — keep sentences crisp and forward-moving."

export const ELEVENLABS_SPECTACLE_ADDENDUM =
  "VIRAL SPECTACLE PACING: Favor sharp, magnetic, scroll-stopping delivery tags ([curious], [confident], [intrigued], [briskly], [surprised], [excited]) aligned with brand tone. NEVER use dragging ellipses (... or …) or [slowly] — land the opening hook fast and punch the twist/payoff cleanly."

export function isHighTempoCreativeStyle(creativeStyle?: string): boolean {
  return (
    creativeStyle === "energetic_performance" ||
    creativeStyle === "viral_spectacle"
  )
}

export function getElevenLabsAudioTagLaw(creativeStyle?: string): string {
  if (creativeStyle === "viral_spectacle") {
    return `${ELEVENLABS_V3_AUDIO_TAG_LAW} ${ELEVENLABS_SPECTACLE_ADDENDUM}`
  }
  return creativeStyle === "energetic_performance"
    ? `${ELEVENLABS_V3_AUDIO_TAG_LAW} ${ELEVENLABS_ENERGETIC_ADDENDUM}`
    : ELEVENLABS_V3_AUDIO_TAG_LAW
}

/** Remove dragging ellipses on high-tempo ads so ElevenLabs keeps crisp tempo. */
export function normalizeEnergeticVoiceoverText(
  text: string,
  creativeStyle?: string,
): string {
  if (!isHighTempoCreativeStyle(creativeStyle)) return text.trim()
  return text
    .replace(/\s*(?:\.{2,}|…)\s*/g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s{2,}/g, " ")
    .trim()
}

/** Drop [audio tags] so they are not counted as spoken words or sliced mid-tag. */
export function stripElevenLabsAudioTags(text: string): string {
  return text.replace(/\[[^\]\n]{1,40}\]/g, " ").replace(/\s+/g, " ").trim()
}

export function hasElevenLabsAudioTag(text: string): boolean {
  return /\[[^\]\n]{1,40}\]/.test(text)
}

export function countSpokenWords(text: string): number {
  const clean = stripElevenLabsAudioTags(text)
  if (!clean) return 0
  return clean.split(/\s+/).filter(Boolean).length
}

const PREVIEW_TEXT_BY_LANG: Record<string, string> = {
  ro: "[warmly] Aceasta este vocea mea pentru reclama ta comercială.",
  en: "[warmly] This is my voice for your commercial ad.",
  es: "[warmly] Esta es mi voz para tu anuncio comercial.",
  fr: "[warmly] Voici ma voix pour votre spot publicitaire.",
  de: "[warmly] Das ist meine Stimme für Ihren Werbespot.",
  it: "[warmly] Questa è la mia voce per il tuo spot pubblicitario.",
}

export function voicePreviewText(language?: string | null): string {
  const code = (language ?? "en").trim().toLowerCase().split(/[-_]/)[0]
  return PREVIEW_TEXT_BY_LANG[code] ?? PREVIEW_TEXT_BY_LANG.en
}

const EMOTION_KEYWORD_MAP: Record<string, string> = {
  excited: "excited",
  enthusiast: "excited",
  energetic: "energetic",
  calm: "calm",
  "laid-back": "calm",
  reassuring: "calm",
  professional: "professional",
  mature: "professional",
  confident: "professional",
  friendly: "friendly",
  warm: "friendly",
  casual: "friendly",
  serious: "serious",
  playful: "playful",
  quirky: "playful",
  neutral: "neutral",
}

export function getVoicePrimaryLanguage(voice: ElevenLabsVoice): string {
  return (
    voice.labels?.language ||
    voice.fine_tuning?.language ||
    "en"
  ).toLowerCase()
}

export function getVoiceVerifiedLanguages(voice: ElevenLabsVoice): string[] {
  if (!voice.verified_languages?.length) return []
  return voice.verified_languages
    .map((entry) => entry.language?.toLowerCase())
    .filter(Boolean) as string[]
}

export function voiceSupportsVerifiedLanguage(
  voice: ElevenLabsVoice,
  selectedLanguage: string,
): boolean {
  const lang = selectedLanguage.toLowerCase()
  return getVoiceVerifiedLanguages(voice).includes(lang)
}

export function getVoiceLanguageTier(
  voice: ElevenLabsVoice,
  selectedLanguage: string,
): number {
  const lang = selectedLanguage.toLowerCase()
  if (getVoicePrimaryLanguage(voice) === lang) return 0
  if (voiceSupportsVerifiedLanguage(voice, lang)) return 1
  if ((voice.category || "").toLowerCase() === "premade") return 2
  return 3
}

export function isPrimaryVoiceForLanguage(
  voice: ElevenLabsVoice,
  selectedLanguage?: string | null,
): boolean {
  if (!selectedLanguage || selectedLanguage === "all") return false
  return getVoicePrimaryLanguage(voice) === selectedLanguage.toLowerCase()
}

export function isStudioQualityVoice(voice: ElevenLabsVoice): boolean {
  return voice.sharing?.category === "high_quality"
}

export function voiceMatchesSelectedLanguage(
  voice: ElevenLabsVoice,
  selectedLanguage: string,
): boolean {
  const lang = selectedLanguage.toLowerCase()
  if (getVoicePrimaryLanguage(voice) === lang) return true
  if (voiceSupportsVerifiedLanguage(voice, lang)) return true
  if ((voice.category || "").toLowerCase() === "premade") return true
  return false
}

export function filterVoicesBySelectedLanguage(
  voices: ElevenLabsVoice[],
  selectedLanguage?: string | null,
): ElevenLabsVoice[] {
  if (!selectedLanguage || selectedLanguage === "all") return voices
  return voices.filter((voice) =>
    voiceMatchesSelectedLanguage(voice, selectedLanguage),
  )
}

export function getVoiceNativeQualityTier(
  voice: ElevenLabsVoice,
  selectedLanguage?: string | null,
): number {
  const isNative = isPrimaryVoiceForLanguage(voice, selectedLanguage)
  const isHighQuality = isStudioQualityVoice(voice)
  if (isNative && isHighQuality) return 0
  if (isNative) return 1
  if (isHighQuality) return 2
  return 3
}

export function sortVoicesBySelectedLanguage(
  voices: ElevenLabsVoice[],
  selectedLanguage?: string | null,
): ElevenLabsVoice[] {
  const sorted = [...voices]
  if (!selectedLanguage || selectedLanguage === "all") {
    return sorted.sort((a, b) => {
      const diff =
        getVoiceNativeQualityTier(a, selectedLanguage) -
        getVoiceNativeQualityTier(b, selectedLanguage)
      return diff !== 0 ? diff : a.name.localeCompare(b.name)
    })
  }

  return sorted.sort((a, b) => {
    const tierDiff =
      getVoiceLanguageTier(a, selectedLanguage) -
      getVoiceLanguageTier(b, selectedLanguage)
    if (tierDiff !== 0) return tierDiff
    const qualityDiff =
      getVoiceNativeQualityTier(a, selectedLanguage) -
      getVoiceNativeQualityTier(b, selectedLanguage)
    if (qualityDiff !== 0) return qualityDiff
    return a.name.localeCompare(b.name)
  })
}

export function getVoicesForSelectedLanguage(
  voices: ElevenLabsVoice[],
  selectedLanguage?: string | null,
): ElevenLabsVoice[] {
  const filtered = filterVoicesBySelectedLanguage(voices, selectedLanguage)
  if (filtered.length === 0) {
    return sortVoicesBySelectedLanguage(voices, selectedLanguage)
  }
  return sortVoicesBySelectedLanguage(filtered, selectedLanguage)
}

function isProfessionalVoiceClone(voice: ElevenLabsVoice): boolean {
  const category = voice.category?.toLowerCase() || ""
  const description = voice.description?.toLowerCase() || ""
  return (
    category === "professional_voice_clone" ||
    description.includes("professional voice clone") ||
    /\bpvc\b/i.test(description)
  )
}

export function sortVoicesForV3Preference(
  voices: ElevenLabsVoice[],
): ElevenLabsVoice[] {
  if (!voices.length) return voices

  const explicitlyOptimized: ElevenLabsVoice[] = []
  const designedVoices: ElevenLabsVoice[] = []
  const instantClones: ElevenLabsVoice[] = []
  const otherVoices: ElevenLabsVoice[] = []

  for (const voice of voices) {
    if (isProfessionalVoiceClone(voice)) continue
    const hasV3 =
      voice.high_quality_base_model_ids?.includes(ELEVENLABS_TARGET_MODEL) ??
      false
    const category = voice.category?.toLowerCase() || ""
    const description = voice.description?.toLowerCase() || ""

    if (hasV3) {
      explicitlyOptimized.push(voice)
    } else if (
      category === "generated" ||
      category === "professional" ||
      category === "designed" ||
      category === "premade"
    ) {
      designedVoices.push(voice)
    } else if (
      category.includes("clone") ||
      description.includes("instant voice clone") ||
      description.includes("ivc")
    ) {
      instantClones.push(voice)
    } else {
      otherVoices.push(voice)
    }
  }

  const result = [
    ...explicitlyOptimized,
    ...designedVoices,
    ...instantClones,
    ...otherVoices,
  ]
  return result.length > 0 ? result : voices
}

export function detectVoiceEmotion(voice: ElevenLabsVoice): string {
  const fromLabel = (voice.labels?.emotion || "").toLowerCase()
  if (fromLabel) return fromLabel
  const description = voice.description?.toLowerCase() || ""
  for (const [keyword, emotion] of Object.entries(EMOTION_KEYWORD_MAP)) {
    const regex = new RegExp(`\\b${keyword}\\b`, "i")
    if (regex.test(description)) return emotion
  }
  return ""
}

export function voiceMatchesEmotion(
  voice: ElevenLabsVoice,
  emotion: string,
): boolean {
  if (!emotion || emotion === "all") return true
  const voiceEmotion = detectVoiceEmotion(voice)
  if (!voiceEmotion) return true
  return voiceEmotion === emotion.toLowerCase()
}

export function voiceMatchesGender(
  voice: ElevenLabsVoice,
  gender: string,
): boolean {
  if (!gender || gender === "all") return true
  const voiceGender = (voice.labels?.gender || "").toLowerCase()
  if (!voiceGender) return true
  return voiceGender === gender.toLowerCase()
}

export function filterVoicesByEmotionAndGender(
  voices: ElevenLabsVoice[],
  emotion: string,
  gender: string,
): ElevenLabsVoice[] {
  return voices.filter(
    (voice) =>
      voiceMatchesEmotion(voice, emotion) && voiceMatchesGender(voice, gender),
  )
}
