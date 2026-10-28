'use client';

import { Button } from '../ui/Button';

/**
 * Flips data-theme on <html> and remembers it. The visible icon follows the attribute in CSS, so there is no
 * component state to get out of sync with what the inline script set before first paint.
 */
export function ThemeToggle() {
  function toggle() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('bb_theme', next);
    } catch {
      /* private mode: the choice just lasts for this visit */
    }
  }
  return (
    <Button small variant="ghost" onClick={toggle} aria-label="Toggle light and dark theme" title="Toggle theme">
      <span className="theme-icon-dark" aria-hidden>☀</span>
      <span className="theme-icon-light" aria-hidden>☾</span>
    </Button>
  );
}
