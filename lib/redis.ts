const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, '') || '';
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const REDIS_TIMEOUT_MS = 1500;

export function isRedisConfigured(): boolean {
  return process.env.NODE_ENV === 'production' && Boolean(REDIS_URL && REDIS_TOKEN);
}

async function upstashCommand<T = unknown>(command: (string | number)[]): Promise<T | null> {
  if (!isRedisConfigured()) return null;

  try {
    const res = await fetch(REDIS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${REDIS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      cache: 'no-store',
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    });

    if (!res.ok) return null;
    const json = (await res.json()) as { result?: T; error?: string };
    if (json.error) return null;
    return json.result ?? null;
  } catch {
    return null;
  }
}

/**
 * Fetch and parse a JSON-cached value from Upstash Redis.
 * Returns null on miss, timeout, or misconfiguration.
 */
export async function redisGet<T>(key: string): Promise<T | null> {
  const raw = await upstashCommand<string | null>(['GET', key]);
  if (!raw || typeof raw !== 'string') return null;

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Store a JSON-serializable value in Upstash Redis with a TTL in seconds.
 */
export async function redisSet(key: string, value: unknown, ttlSeconds = 90): Promise<void> {
  try {
    const serialized = JSON.stringify(value);
    await upstashCommand(['SET', key, serialized, 'EX', ttlSeconds]);
  } catch {
    // Ignore serialization or network errors to keep APIs resilient
  }
}

/**
 * Delete one or more exact keys from Upstash Redis.
 */
export async function redisDel(...keys: string[]): Promise<void> {
  const validKeys = keys.filter(Boolean);
  if (validKeys.length === 0) return;
  await upstashCommand(['DEL', ...validKeys]);
}

/**
 * Delete keys matching a glob pattern using SCAN + DEL.
 */
export async function redisDelByPattern(pattern: string): Promise<void> {
  if (!isRedisConfigured() || !pattern) return;

  let cursor = '0';
  let safetyCounter = 0;

  do {
    const scanRes = await upstashCommand<[string, string[]]>([
      'SCAN',
      cursor,
      'MATCH',
      pattern,
      'COUNT',
      100,
    ]);
    if (!scanRes || !Array.isArray(scanRes) || scanRes.length < 2) break;

    cursor = String(scanRes[0]);
    const matchedKeys = scanRes[1] || [];
    if (matchedKeys.length > 0) {
      await redisDel(...matchedKeys);
    }

    safetyCounter += 1;
  } while (cursor !== '0' && safetyCounter < 20);
}

export function getDashboardCacheKey(userEmail: string, groupId?: string | null): string {
  const normalizedEmail = userEmail.trim().toLowerCase();
  const normalizedGroup = groupId && groupId.trim() ? groupId.trim() : 'default';
  return `dash:v1:u:${normalizedEmail}:g:${normalizedGroup}`;
}

export function getHistoryCacheKey(groupId: string, page = 1, limit = 5): string {
  return `hist:v1:g:${groupId.trim()}:p:${page}:l:${limit}`;
}

export const ADMIN_DASHBOARD_CACHE_KEY = 'admin:dash:v1';

/**
 * Invalidate dashboard, history, and admin caches after a mutation.
 */
export async function invalidateDashboardCache(options?: {
  groupId?: string | null;
  userEmail?: string | null;
  invalidateAllUsers?: boolean;
  includeAdmin?: boolean;
}): Promise<void> {
  if (!isRedisConfigured()) return;

  const tasks: Promise<void>[] = [];
  const { groupId, userEmail, invalidateAllUsers, includeAdmin } = options || {};

  if (invalidateAllUsers) {
    tasks.push(redisDelByPattern('dash:v1:u:*'));
  } else if (userEmail) {
    tasks.push(redisDelByPattern(`dash:v1:u:${userEmail.trim().toLowerCase()}:*`));
  }

  if (groupId) {
    const gid = groupId.trim();
    tasks.push(redisDelByPattern(`dash:v1:u:*:g:${gid}`));
    tasks.push(redisDelByPattern('dash:v1:u:*:g:default'));
    tasks.push(redisDelByPattern(`hist:v1:g:${gid}:*`));
  }

  if (includeAdmin) {
    tasks.push(redisDel(ADMIN_DASHBOARD_CACHE_KEY));
  }

  await Promise.allSettled(tasks);
}
