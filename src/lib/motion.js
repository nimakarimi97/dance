// GSAP animations only run when the user has not asked for reduced motion.
export function canAnimate() {
  return typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Hover tilt only makes sense with a real pointer, not on touch screens.
export function hasHover() {
  return typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches
}
