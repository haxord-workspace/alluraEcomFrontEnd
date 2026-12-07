import React, { useEffect, useState } from 'react';

const SESSION_KEY = 'allura_intro_shown';

const HOLD_MS = 700;
const FADE_OUT_MS = 550;
const REDUCED_HOLD_MS = 150;
const REDUCED_FADE_OUT_MS = 200;
/** Hard ceiling so the overlay can never stay stuck, whatever else goes wrong */
const SAFETY_TIMEOUT_MS = 4000;

type Phase = 'hold' | 'out' | 'done';

export const INTRO_VISIBILITY_EVENT = 'allura:intro-visibility';
let introVisible = false;
export const isLogoIntroVisible = (): boolean => introVisible;

const setIntroVisible = (next: boolean) => {
  if (introVisible === next) return;
  introVisible = next;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(INTRO_VISIBILITY_EVENT, { detail: next }));
  }
};

/**
 * Decides once, synchronously, whether this session should see the intro: only on the
 * very first page of the session, and only if that page is the home page. Any other
 * entry route (a product page, an ad link) marks the session as decided without showing
 * it, so navigating to "/" later in the same session never triggers it either.
 *
 * This mirrors (and must stay in sync with) the inline script in index.html, which uses the
 * same sessionStorage key to decide — before any JS loads — whether to paint the static boot
 * logo screen or the plain header/background placeholder. By the time this component mounts,
 * that pre-paint screen is already showing the logo (if this returns true) or isn't (if it
 * returns false), so there is nothing left to "enter" here — only the hold + fade-out below.
 */
const computeShouldShow = (): boolean => {
  try {
    if (typeof window === 'undefined') return false;
    if (sessionStorage.getItem(SESSION_KEY)) return false;
    const isHome = window.location.pathname === '/';
    sessionStorage.setItem(SESSION_KEY, '1');
    return isHome;
  } catch {
    // Storage unavailable (private mode, blocked, etc.) — skip rather than risk it getting stuck
    return false;
  }
};

export const LogoIntroOverlay: React.FC = () => {
  const [shouldShow] = useState(computeShouldShow);
  const [reducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [phase, setPhase] = useState<Phase>('hold');

  useEffect(() => {
    if (!shouldShow) {
      setIntroVisible(false);
      return;
    }
    setIntroVisible(true);
    const holdMs = reducedMotion ? REDUCED_HOLD_MS : HOLD_MS;
    const fadeOutMs = reducedMotion ? REDUCED_FADE_OUT_MS : FADE_OUT_MS;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setPhase('out'), holdMs));
    timers.push(window.setTimeout(() => { setPhase('done'); setIntroVisible(false); }, holdMs + fadeOutMs));
    timers.push(window.setTimeout(() => { setPhase('done'); setIntroVisible(false); }, SAFETY_TIMEOUT_MS));
    return () => {
      timers.forEach(clearTimeout);
      setIntroVisible(false);
    };
  }, [shouldShow, reducedMotion]);

  if (!shouldShow || phase === 'done') return null;

  return (
    <div
      className={`fixed inset-0 z-[9999] bg-white flex items-center justify-center transition-opacity ${
        phase === 'out' ? 'opacity-0' : 'opacity-100'
      }`}
      style={{ transitionDuration: `${reducedMotion ? REDUCED_FADE_OUT_MS : FADE_OUT_MS}ms` }}
      aria-hidden="true"
    >
      <img
        src="/allura-logo.png"
        alt=""
        className="w-36 sm:w-48 h-auto object-contain"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    </div>
  );
};
