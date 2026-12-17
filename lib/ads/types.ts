import type {
  AdAssetKind,
  AdOmniMode,
  AdProjectStatus,
  AdRenderStatus,
  AdScenePacing,
  AdSceneRole,
  AdShotImageStatus,
  AdShotVoiceoverStatus,
  AdSoundtrackStatus,
  AdShotVideoStatus,
  AdTransitionStyle,
} from "@/lib/ads/constants"
import type {
  AdCharacterPlate,
  AdConcept,
  AdCreativeRecipe,
  AdDecorPlate,
  AdSettings,
  BrandBrief,
  SoundBible,
  VisualBible,
} from "@/lib/ads/schemas"

export interface AdDecorPlateWithUrl extends AdDecorPlate {
  imageUrl: string | null
}

export interface AdCharacterPlateWithUrl extends AdCharacterPlate {
  imageUrl: string | null
}

export interface AdProjectRow {
  id: string
  user_id: string
  source_url: string | null
  title: string
  status: AdProjectStatus
  brand_brief: BrandBrief
  settings: AdSettings
  concept: AdConcept | null
  creative_recipe: AdCreativeRecipe | null
  scene_decors: AdDecorPlate[]
  scene_characters: AdCharacterPlate[]
  visual_bible: VisualBible
  sound_bible: SoundBible
  final_video_path: string | null
  soundtrack_path: string | null
  soundtrack_status: AdSoundtrackStatus
  soundtrack_error: string | null
  soundtrack_duration_sec: number | null
  soundtrack_start_sec: number
  soundtrack_volume: number
  soundtrack_prompt: string | null
  error: string | null
  created_at: string
  updated_at: string
}

export interface AdAssetRow {
  id: string
  project_id: string
  user_id: string
  kind: AdAssetKind
  label: string
  storage_path: string
  source_url: string | null
  mime_type: string
  is_selected: boolean
  sort_order: number
  created_at: string
}

export interface AdAssetWithUrl extends AdAssetRow {
  signed_url: string | null
}

export interface AdSceneRow {
  id: string
  project_id: string
  user_id: string
  order_index: number
  title: string
  role: AdSceneRole
  pacing: AdScenePacing
  narration_goal: string
  decor_id: string | null
  character_ids: string[]
  created_at: string
}

export interface AdShotRow {
  id: string
  scene_id: string
  project_id: string
  user_id: string
  order_index: number
  duration_sec: number
  omni_mode: AdOmniMode
  include_product_photo: boolean
  camera_movement: string
  image_prompt: string
  end_image_prompt: string | null
  image_prompts: string[]
  video_prompt: string
  audio_direction: string
  voiceover_text: string
  voiceover_path: string | null
  voiceover_status: AdShotVoiceoverStatus
  voiceover_error: string | null
  voiceover_duration_sec: number | null
  overlay_text: string
  audio_volume: number
  transition_style: AdTransitionStyle
  transition_duration_sec: number
  ref_asset_ids: string[]
  start_frame_path: string | null
  end_frame_path: string | null
  generated_frame_paths: string[]
  image_status: AdShotImageStatus
  image_error: string | null
  video_path: string | null
  video_status: AdShotVideoStatus
  provider_task_id: string | null
  seed: number | null
  video_error: string | null
  version: number
  created_at: string
  updated_at: string
}

export interface AdShotWithUrls extends AdShotRow {
  start_frame_url: string | null
  end_frame_url: string | null
  generated_frame_urls: string[]
  video_url: string | null
  voiceover_url: string | null
}

export interface AdRenderJobRow {
  id: string
  project_id: string
  user_id: string
  provider: string
  provider_project_id: string | null
  webhook_token: string
  manifest: Record<string, unknown>
  status: AdRenderStatus
  output_path: string | null
  error: string | null
  created_at: string
  updated_at: string
}

export interface AdRenderJobWithUrl extends Omit<AdRenderJobRow, "webhook_token"> {
  output_url: string | null
}

export interface AdProjectDetail {
  project: AdProjectRow & {
    final_video_url: string | null
    soundtrack_url: string | null
  }
  decors: AdDecorPlateWithUrl[]
  characters: AdCharacterPlateWithUrl[]
  assets: AdAssetWithUrl[]
  scenes: Array<AdSceneRow & { shots: AdShotWithUrls[] }>
  latestRenderJob: AdRenderJobWithUrl | null
}
