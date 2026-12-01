// Current time for server components. Only call after `connection()` (done in requireRole).
export function nowMs() {
  return Date.now();
}
