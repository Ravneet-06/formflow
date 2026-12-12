/**
 * Parse a backend timestamp safely as UTC.
 * If an ISO string lacks an explicit timezone offset (Z or +HH:MM),
 * append "Z" so JavaScript does not misinterpret UTC as local time.
 */
export function parseUtcTimestamp(isoString: string | null | undefined): Date | null {
  if (!isoString || typeof isoString !== "string") return null;
  const trimmed = isoString.trim();
  if (!trimmed) return null;

  const normalized = trimmed.includes(" ") && !trimmed.includes("T")
    ? trimmed.replace(" ", "T")
    : trimmed;

  const hasTimezone = /([Zz]|[+-]\d{2}:?\d{2})$/.test(normalized);
  const date = new Date(hasTimezone ? normalized : `${normalized}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatRelativeDate(isoString: string | null | undefined): string {
  const date = parseUtcTimestamp(isoString);
  if (!date) return "Unknown";

  const diffMs = Date.now() - date.getTime();
  // Clamp small client/server clock skew (< 60s) to "Just now"
  if (diffMs < 60_000) return "Just now";

  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 60) return `${diffMins}m ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatLocalDateTime(isoString: string | null | undefined): string {
  const date = parseUtcTimestamp(isoString);
  if (!date) return "Unknown";

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}
