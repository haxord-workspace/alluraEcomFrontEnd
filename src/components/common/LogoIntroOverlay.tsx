import React, { useEffect, useState } from 'react';

const SESSION_KEY = 'allura_intro_shown';

const FADE_IN_MS = 450;
const HOLD_MS = 700;
const FADE_OUT_MS = 550;
const REDUCED_FADE_MS = 250;
const REDUCED_HOLD_MS = 150;
const REDUCED_FADE_OUT_MS = 200;
/** Hard ceiling so the overlay can never stay stuck, whatever else goes wrong */
const SAFETY_TIMEOUT_MS = 4000;

type Phase = 'in' | 'hold' | 'out' | 'done';

/**
 * Decides once, synchronously, whether this session should see the intro: only on the
 * very first page of the session, and only if that page is the home page. Any other
 * entry route (a product page, an ad link) marks the session as decided without showing
 * it, so navigating to "/" later in the same session never triggers it either.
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
  const [phase, setPhase] = useState<Phase>('in');

  useEffect(() => {
    if (!shouldShow) return;
    const timers: number[] = [];
    if (reducedMotion) {
      timers.push(window.setTimeout(() => setPhase('out'), REDUCED_FADE_MS + REDUCED_HOLD_MS));
      timers.push(window.setTimeout(() => setPhase('done'), REDUCED_FADE_MS + REDUCED_HOLD_MS + REDUCED_FADE_OUT_MS));
    } else {
      timers.push(window.setTimeout(() => setPhase('hold'), FADE_IN_MS));
      timers.push(window.setTimeout(() => setPhase('out'), FADE_IN_MS + HOLD_MS));
      timers.push(window.setTimeout(() => setPhase('done'), FADE_IN_MS + HOLD_MS + FADE_OUT_MS));
    }
    timers.push(window.setTimeout(() => setPhase('done'), SAFETY_TIMEOUT_MS));
    return () => timers.forEach(clearTimeout);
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
        className={`w-36 sm:w-48 h-auto object-contain ${reducedMotion ? 'allura-intro-logo-reduced' : 'allura-intro-logo'}`}
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    </div>
  );
};
