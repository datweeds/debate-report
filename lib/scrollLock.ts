// Stops the page behind a pop-up from scrolling. Counted, so pop-ups opened on top of each other
// (a book, then its editor) can close in any order: scrolling comes back when the last one closes.
let locks = 0;
let saved = '';

export function lockScroll(): () => void {
  if (locks++ === 0) { saved = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--locks === 0) document.body.style.overflow = saved;
  };
}
