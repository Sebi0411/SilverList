export type ListMode = 'manual' | 'anilist_score';
export type AppTab = ListMode | 'wheel';

export interface WheelEntry {
  id: string;
  label: string;
  color: string;
  weight: number;
  anilist_id?: number;
  cover_url?: string | null;
}

export interface UserProfile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  anilist_id: number | null;
  anilist_username: string | null;
  email?: string | null;
}

export interface TierList {
  id: string;
  title: string;
  mode: ListMode;
  anilist_username: string | null;
  owner_id: string | null;
  is_public: boolean;
  /** Present only for local (demo) lists; cloud share codes live in `tier_list_secrets` and are fetched via owner-only RPC. */
  share_code?: string;
  created_at: string;
  updated_at: string;
}

export interface TierRow {
  id: string;
  list_id: string;
  label: string;
  color: string;
  position: number;
  score_min: number | null;
  score_max: number | null;
}

export interface TierItem {
  id: string;
  list_id: string;
  tier_id: string | null;
  anilist_id: number;
  title: string;
  cover_url: string | null;
  user_score: number;
  watch_status: string | null;
  episodes_watched: number;
  total_episodes: number;
  position: number;
}

export interface Collaborator {
  id: string;
  list_id: string;
  user_id: string | null;
  email: string | null;
  role: 'editor' | 'viewer';
  created_at: string;
}

export interface AniListAnimeEntry {
  anilist_id: number;
  title: string;
  cover_url: string | null;
  user_score: number;
  watch_status: string;
  episodes_watched: number;
  total_episodes: number;
}

export interface PresenceMember {
  clientId: string;
  name: string;
  avatarUrl?: string | null;
  isGuest: boolean;
  color: string;
}
