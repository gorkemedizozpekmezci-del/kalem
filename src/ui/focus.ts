/**
 * Safari, and Firefox on a Mac, do not focus a button that is clicked. Dialogs return the focus to
 * where it was, and would lose it there.
 */
export function focusClickedButtons() {
  document.addEventListener(
    'click',
    ({ target }) => {
      const button = target instanceof Element ? target.closest('button') : null;
      if (button && button !== document.activeElement) button.focus({ preventScroll: true });
    },
    true,
  );
}
