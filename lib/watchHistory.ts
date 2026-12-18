import { getSupabase } from '@/lib/supabase/client';

export const HISTORY_KEY = 'voltarix_history';
export const HISTORY_EVENT = 'voltarix_history_updated';

export interface HistoryEntry {
  storageKey: string;
  id: string;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  title: string;
  posterPath?: string | null;
  landscapePath?: string | null;
  currentTime: number;
  duration: number;
  progressPercent: number;
  updatedAt: number;
}

interface CloudHistoryRow {
  storage_key: string;
  media_id: string;
  media_type: 'movie' | 'tv';
  season: number | null;
  episode: number | null;
  title: string;
  poster_path: string | null;
  landscape_path: string | null;
  current_time_seconds: number;
  duration_seconds: number;
  progress_percent: number;
  updated_at: string;
}

export function makeKey(mediaType: 'movie' | 'tv', id: string | number) {
  return `${mediaType}-${String(id)}`;
}

export function readHistory(): Record<string, HistoryEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function writeHistory(history: Record<string, HistoryEntry>) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  window.dispatchEvent(new Event(HISTORY_EVENT));
}

export function getSortedHistory(): HistoryEntry[] {
  return Object.entries(readHistory())
    .map(([key, item]) => ({
      ...item,
      storageKey: item.storageKey || key,
    }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function resumeHref(item: HistoryEntry): string {
  return item.mediaType === 'movie'
    ? `/watch/${item.id}`
    : `/tv/${item.id}?season=${item.season || 1}&episode=${item.episode || 1}`;
}

function toCloudPayload(userId: string, entry: HistoryEntry) {
  return {
    user_id: userId,
    storage_key: entry.storageKey,
    media_id: String(entry.id),
    media_type: entry.mediaType,
    season: entry.season ?? null,
    episode: entry.episode ?? null,
    title: entry.title,
    poster_path: entry.posterPath ?? null,
    landscape_path: entry.landscapePath ?? null,
    current_time_seconds: Math.max(0, Math.floor(entry.currentTime || 0)),
    duration_seconds: Math.max(0, Math.round(entry.duration || 0)),
    progress_percent: Math.min(100, Math.max(0, Math.round(entry.progressPercent || 0))),
    updated_at: new Date(entry.updatedAt || Date.now()).toISOString(),
  };
}

function fromCloudRow(row: CloudHistoryRow): HistoryEntry {
  return {
    storageKey: row.storage_key,
    id: row.media_id,
    mediaType: row.media_type,
    season: row.season ?? undefined,
    episode: row.episode ?? undefined,
    title: row.title,
    posterPath: row.poster_path,
    landscapePath: row.landscape_path,
    currentTime: row.current_time_seconds,
    duration: row.duration_seconds,
    progressPercent: row.progress_percent,
    updatedAt: new Date(row.updated_at).getTime(),
  };
}

export async function upsertCloudHistoryEntry(entry: HistoryEntry): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const supabase = getSupabase();
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) return;

    const { error } = await supabase
      .from('watch_history')
      .upsert(toCloudPayload(user.id, entry), { onConflict: 'user_id,storage_key' });

    if (error) {
      console.error('Failed to upsert cloud watch history:', error);
    }
  } catch (e) {
    console.error('Cloud watch history error:', e);
  }
}

let activeCloudSync: Promise<void> | null = null;

export async function syncCloudHistory(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (activeCloudSync) return activeCloudSync;

  activeCloudSync = (async () => {
    try {
      const supabase = getSupabase();
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;

      const { data, error } = await supabase
        .from('watch_history')
        .select('*')
        .eq('user_id', user.id);

      if (error || !data) {
        if (error) console.error('Failed to fetch cloud watch history:', error);
        return;
      }

      const localMap = readHistory();
      const mergedMap: Record<string, HistoryEntry> = { ...localMap };
      const toPush: HistoryEntry[] = [];
      let localChanged = false;
      const cloudKeys = new Set<string>();

      for (const rawRow of data as CloudHistoryRow[]) {
        const cloudEntry = fromCloudRow(rawRow);
        cloudKeys.add(cloudEntry.storageKey);
        const localEntry = localMap[cloudEntry.storageKey];

        if (!localEntry || cloudEntry.updatedAt > (localEntry.updatedAt || 0)) {
          mergedMap[cloudEntry.storageKey] = {
            ...cloudEntry,
            landscapePath: cloudEntry.landscapePath || localEntry?.landscapePath || null,
            posterPath: cloudEntry.posterPath || localEntry?.posterPath || null,
          };
          localChanged = true;
        } else if ((localEntry.updatedAt || 0) > cloudEntry.updatedAt) {
          toPush.push({
            ...localEntry,
            storageKey: localEntry.storageKey || cloudEntry.storageKey,
          });
        }
      }

      for (const [key, localEntry] of Object.entries(localMap)) {
        if (!cloudKeys.has(key) && localEntry?.id && localEntry?.mediaType) {
          toPush.push({
            ...localEntry,
            storageKey: localEntry.storageKey || key,
          });
        }
      }

      if (localChanged) {
        writeHistory(mergedMap);
      }

      if (toPush.length > 0) {
        const { error: upsertError } = await supabase
          .from('watch_history')
          .upsert(
            toPush.map((entry) => toCloudPayload(user.id, entry)),
            { onConflict: 'user_id,storage_key' }
          );
        if (upsertError) {
          console.error('Failed to push local watch history to cloud:', upsertError);
        }
      }
    } catch (e) {
      console.error('Watch history sync failed:', e);
    } finally {
      activeCloudSync = null;
    }
  })();

  return activeCloudSync;
}

export async function removeHistoryEntry(storageKey: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const history = readHistory();
  delete history[storageKey];
  writeHistory(history);

  try {
    const supabase = getSupabase();
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) return;

    const { error } = await supabase
      .from('watch_history')
      .delete()
      .eq('user_id', user.id)
      .eq('storage_key', storageKey);

    if (error) {
      console.error('Failed to delete cloud watch history entry:', error);
    }
  } catch (e) {
    console.error('Failed to delete cloud watch history entry:', e);
  }
}
export function getSavedProgressSeconds(
  mediaType: 'movie' | 'tv',
  id: string | number,
  season?: number,
  episode?: number
): number {
  const history = readHistory();
  const key = makeKey(mediaType, id);
  const entry = history[key] || history[String(id)];
  if (!entry) return 0;

  if (mediaType === 'tv') {
    const sameEpisode =
      (entry.season || 1) === (season || 1) &&
      (entry.episode || 1) === (episode || 1);
    if (!sameEpisode) return 0;
  }

  // Only resume if between 15s and 95% watched
  if (entry.currentTime > 15 && entry.progressPercent < 95) {
    return Math.floor(entry.currentTime);
  }

  return 0;
}