-- Separate ElevenLabs voiceover fields per shot so video clips stay strictly foley-only

alter table public.ad_shots
  add column if not exists voiceover_text text not null default '',
  add column if not exists voiceover_path text,
  add column if not exists voiceover_status text not null default 'pending'
    check (voiceover_status in ('pending', 'generating', 'ready', 'failed')),
  add column if not exists voiceover_error text,
  add column if not exists voiceover_duration_sec numeric(5,2);
