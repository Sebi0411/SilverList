/** Moves focus into a pop-up when it opens, and back to where it was when it closes. */
function holdFocus(el: HTMLElement | null) {
  if (!el) return;
  const before = document.activeElement;
  if (!el.contains(before)) el.focus({ preventScroll: true });
  return () => {
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  };
}

/** Props that make a pop-up panel a modal dialog for keyboards and screen readers. */
export function dialogProps(label: string) {
  return {
    ref: holdFocus,
    role: 'dialog',
    'aria-modal': true,
    'aria-label': label,
    tabIndex: -1,
    style: { outline: 'none' },
  } as const;
}
