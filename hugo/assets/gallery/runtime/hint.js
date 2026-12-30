// How to move, in the words of the visitor's device, until they first do.

export function createHint(canvas, isTouch) {
  const hint = document.getElementById("gallery-hint");
  const lines = (isTouch ? hint.dataset.touch : hint.dataset.pointer).split("\n");
  const slots = hint.querySelectorAll("span");
  if (lines.length !== slots.length) {
    throw new Error(`gallery hint has ${lines.length} lines for ${slots.length} gestures`);
  }
  lines.forEach((line, index) => { slots[index].textContent = line; });

  // Never over a painting looked at closely (a visitor arriving from a link
  // lands in front of one): it waits until they step back. Gone for good at
  // the first move of any kind away from a painting: a tap or click, a key, a scroll.
  let isDismissed = false;
  let isFocused = false;
  const show = () => { hint.hidden = isDismissed || isFocused; };
  const dismiss = () => {
    if (isFocused) return;
    isDismissed = true;
    show();
  };
  show();
  canvas.addEventListener("pointerdown", dismiss);
  canvas.addEventListener("wheel", dismiss, { passive: true });
  window.addEventListener("keydown", dismiss);

  return {
    focusChanged(artwork) {
      isFocused = Boolean(artwork);
      show();
    },
  };
}
