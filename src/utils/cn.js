/**
 * Merges conditional CSS class names cleanly without external dependencies.
 */
export function cn(...classes) {
  return classes.filter(Boolean).join(' ')
}
