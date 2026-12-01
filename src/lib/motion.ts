export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const EASE_IRIS = 'cubic-bezier(0.16, 1, 0.3, 1)';

export function animateRiseIn(
  element: HTMLElement | null,
  delayMs = 0,
  durationMs = 460
): Animation | null {
  if (!element || prefersReducedMotion() || typeof element.animate !== 'function') {
    return null;
  }
  return element.animate(
    [
      { opacity: 0, transform: 'translateY(12px)' },
      { opacity: 1, transform: 'translateY(0px)' },
    ],
    {
      duration: durationMs,
      delay: delayMs,
      easing: EASE_IRIS,
      fill: 'both',
    }
  );
}

export function animateOrbIrisReveal(
  element: HTMLElement | null,
  delayMs = 80
): Animation | null {
  if (!element || prefersReducedMotion() || typeof element.animate !== 'function') {
    return null;
  }
  return element.animate(
    [
      {
        opacity: 0,
        transform: 'scale(0.92)',
        clipPath: 'circle(0% at 50% 50%)',
      },
      {
        opacity: 1,
        transform: 'scale(1)',
        clipPath: 'circle(75% at 50% 50%)',
      },
    ],
    {
      duration: 720,
      delay: delayMs,
      easing: EASE_IRIS,
      fill: 'both',
    }
  );
}

export function animateStaggerChildren(
  container: HTMLElement | null,
  selector = '[data-iris-animate]',
  baseDelayMs = 60,
  stepMs = 55
): Animation[] {
  if (!container || prefersReducedMotion()) return [];
  const items = Array.from(container.querySelectorAll<HTMLElement>(selector));
  const running: Animation[] = [];
  items.forEach((el, idx) => {
    const anim = animateRiseIn(el, baseDelayMs + idx * stepMs, 420);
    if (anim) running.push(anim);
  });
  return running;
}
