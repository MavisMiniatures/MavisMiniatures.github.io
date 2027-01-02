const envSentryDsn =
  typeof import.meta !== 'undefined' && import.meta.env
    ? String(import.meta.env.VITE_SENTRY_DSN ?? '').trim()
    : '';

const envDiscordInviteUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? String(import.meta.env.VITE_DISCORD_INVITE_URL ?? '').trim()
    : '';

export const CONFIG = {
  SUPABASE_URL: 'https://quvznysxbtiwtaumkyko.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_r_FLYWWB0JAJ8Tj_WJY6gw_GrKx2-Vo',
  STORAGE_BUCKET: 'miniature-images',
  USERNAME_EMAIL_DOMAIN: 'mavis.local',
  IMAGE_MAX_DIMENSION: 1400,
  IMAGE_QUALITY: 0.82,
  THUMBNAIL_MAX_DIMENSION: 400,
  THUMBNAIL_QUALITY: 0.78,
  IMAGE_CACHE_CONTROL: '31536000',
  MAX_MINIATURE_IMAGES: 10,
  UNAPPROVED_MAX_IMAGES: 5,
  AI_FUNCTION_NAME: 'analyze-miniature',
  AUTH_HELPER_FUNCTION_NAME: 'auth-helper',
  AI_IMAGE_MAX_DIMENSION: 1024,
  AI_IMAGE_QUALITY: 0.78,
  PAGE_SIZE: 100,
  USERS_PAGE_SIZE: 25,
  LOAN_HISTORY_PAGE_SIZE: 20,
  LIVE_REFRESH_COOLDOWN_MS: 15000,
  SENTRY_DSN: envSentryDsn,
  // Community Discord invite (#50). Set VITE_DISCORD_INVITE_URL or edit this value;
  // if empty, all Discord links stay hidden.
  DISCORD_INVITE_URL: envDiscordInviteUrl || 'https://discord.gg/EFwB4ncMD',
  APP_RELEASE: 'mavis-miniatures@1.0.0',
};

export const AI_FORBIDDEN_TAGS = [
  'fdm',
  'resin',
  'hard-plastic',
  'painted',
  'unpainted',
  'primed',
  'test',
];

export const CREATURE_TYPES = [
  'Aberration',
  'Beast',
  'Celestial',
  'Construct',
  'Dragon',
  'Elemental',
  'Fey',
  'Fiend',
  'Giant',
  'Humanoid',
  'Monstrosity',
  'Ooze',
  'Plant',
  'Undead',
  'Terrain',
  'Other',
];

export const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];

export const SYSTEMS = [
  'BattleTech',
  'Dungeons and Dragons',
  'Middle-earth Strategy Battle Game',
  'Pathfinder',
  'Star Wars: Legion',
  'Warhammer 40,000',
  'Warhammer Age of Sigmar',
  'Warhammer: The Old World',
  'Homebrew',
  'Other',
];

export const EXCHANGE_PREFERENCES = [
  'local_pickup',
  'local_game_store',
  'willing_to_ship',
  'known_players_only',
];

export const HOBBY_SPECIALTIES = [
  'painter',
  '3d_printer',
  'dm',
  'terrain_builder',
  'sculptor',
  'collector',
];

export const FORUM_CATEGORIES = ['painting', '3d_printing', 'basing_terrain', 'general_qa'];

export const SUGGESTED_TAGS = [
  'painted',
  'unpainted',
  'primed',
  'minion',
  'boss',
  'hero',
  'support',
  'flying',
  'homebrew',
  'group',
  'swarm',
  'human',
  'elf',
  'tabaxi',
  'druid',
  'ranger',
  'rogue',
  'terrain',
];

/**
 * Returns true once Supabase credentials have been filled in.
 */
export function isSupabaseConfigured() {
  const url = (CONFIG.SUPABASE_URL || '').trim();
  const key = (CONFIG.SUPABASE_ANON_KEY || '').trim();
  return (
    url.startsWith('https://') &&
    !url.includes('YOUR_SUPABASE_') &&
    key.length > 0 &&
    !key.includes('YOUR_SUPABASE_')
  );
}
