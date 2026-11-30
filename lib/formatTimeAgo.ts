/**
 * Formats a timestamp into a concise relative time string (e.g. "just now", "5m ago", "2h ago", "3d ago").
 * Falls back to `fallback` (e.g. static `timeAgoText` on demo items) when `createdAt` is missing or invalid.
 */
export function formatTimeAgo(createdAt?: string | Date, fallback = ''): string {
  if (!createdAt) return fallback;

  const date = createdAt instanceof Date ? createdAt : new Date(createdAt);
  if (Number.isNaN(date.getTime())) return fallback;

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'just now';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}
