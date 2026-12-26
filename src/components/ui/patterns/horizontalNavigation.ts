import type { KeyboardEvent } from 'react';

/** Follow the visible button order and leave browser shortcuts (e.g. Alt+Left) alone. */
export function navigateButtonRow(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
  if (!(event.target instanceof HTMLButtonElement)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button:enabled'));
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  let next: number;
  switch (event.key) {
    case 'ArrowRight': next = (index + 1) % buttons.length; break;
    case 'ArrowLeft': next = (index + buttons.length - 1) % buttons.length; break;
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    default: return;
  }
  event.preventDefault();
  if (next === index) return;
  buttons[next].focus({ preventScroll: true });
  buttons[next].click();
}
