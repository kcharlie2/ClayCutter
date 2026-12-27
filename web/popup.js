// Shows the picture for an input in a popup beside it: on hover with a mouse, on
// focus from the keyboard, and on tap or drag on a touch screen.

const $ = id => document.getElementById(id);
const GAP = 12, EDGE = 8;

/**
 * @param pictures.has   says if there is a picture for an input
 * @param pictures.draw  returns it as { title, view, sentence, svg }. For a choice under "Make a" the id is '' and the type comes second
 */
export function createPopup(form, pictures) {
  const box = $('guide');
  let shown = null, timer = 0, touch = false; // shown: { id, type, anchor }

  // The input that a part of the form belongs to, and what to place the popup beside.
  function find(target) {
    const anchor = target.closest?.('[data-field], .check, .seg label');
    if (!anchor) return null;
    const field = anchor.closest('[data-field]');
    if (field) return pictures.has(field.dataset.field) ? { id: field.dataset.field, anchor: field } : null;
    const radio = anchor.querySelector('input[type=radio]');
    if (radio?.name === 'type') return { id: '', type: radio.value, anchor };
    const id = radio ? { size: 'x', scale: 'scale' }[radio.value] : anchor.querySelector('input').id;
    return pictures.has(id) ? { id, anchor } : null;
  }
  function show(next) {
    clearTimeout(timer);
    if (!next) return hide();
    shown = next; refresh();
  }
  function hide() { clearTimeout(timer); shown = null; box.hidden = true; }
  /** Redraws the picture with the settings in use. */
  function refresh() {
    if (!shown) return;
    if (!shown.anchor.offsetParent) return hide(); // the input has gone, for example after changing the type
    const g = pictures.draw(shown.id, shown.type);
    $('guide-title').textContent = g.title;
    $('guide-view').textContent = g.view;
    $('guide-art').innerHTML = g.svg; // drawn from numbers and fixed words only
    $('guide-text').textContent = g.sentence;
    box.hidden = false;
    place();
  }
  function place() {
    if (!shown) return;
    const a = shown.anchor.getBoundingClientRect(), panel = $('fields').getBoundingClientRect(), bar = $('bar').getBoundingClientRect();
    if (a.bottom < Math.max(panel.top, 0) || a.top > Math.min(bar.top, innerHeight)) { box.hidden = true; return; } // scrolled out of sight
    box.hidden = false;
    const beside = innerWidth - panel.right >= 340, w = Math.min(400, beside ? innerWidth - panel.right - GAP - EDGE : innerWidth - 2 * EDGE);
    box.style.width = `${w}px`;
    box.classList.toggle('beside', beside);
    const h = box.offsetHeight, middle = (a.top + a.bottom) / 2, fit = (y, end) => Math.max(EDGE, Math.min(y, end - h - EDGE));
    let x = panel.right + GAP, y = fit(middle - h / 2, innerHeight);
    if (!beside) { // under the input, or above it where there is more room
      const floor = Math.min(bar.top, innerHeight), above = a.top, below = floor - a.bottom;
      x = (innerWidth - w) / 2; y = below >= h + EDGE || below >= above ? a.bottom + 4 : Math.max(EDGE, a.top - h - 4);
    }
    box.style.left = `${x}px`; box.style.top = `${y}px`;
    box.style.setProperty('--tip', `${Math.max(14, Math.min(middle - y, h - 14))}px`);
  }

  const mouse = e => e.pointerType === 'mouse';
  const over = e => box.contains(e.target) || !!find(e.target);
  addEventListener('pointerover', e => {
    if (!mouse(e) || e.buttons) return; // a slider being dragged keeps its picture
    if (box.contains(e.target)) return clearTimeout(timer);
    const next = form.contains(e.target) ? find(e.target) : null;
    if (next?.anchor === shown?.anchor) return next && clearTimeout(timer);
    clearTimeout(timer);
    timer = setTimeout(() => show(next), next && !shown ? 200 : 120); // passing over does not flash
  });
  document.documentElement.addEventListener('pointerleave', e => { if (mouse(e) && !e.buttons) hide(); });
  addEventListener('pointerup', e => { if (mouse(e) && shown) { const t = document.elementFromPoint(e.clientX, e.clientY); if (!t || !over({ target: t })) hide(); } });
  addEventListener('pointerdown', e => { touch = !mouse(e); if (touch && !over(e)) hide(); });
  addEventListener('keydown', e => { touch = false; if (e.key === 'Escape') hide(); });
  form.addEventListener('click', e => { if (touch) show(find(e.target)); });
  form.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) show(find(e.target)); });
  form.addEventListener('focusout', e => { if (!touch && !form.contains(e.relatedTarget)) hide(); });
  form.addEventListener('input', e => { const next = find(e.target); if (next && next.anchor !== shown?.anchor) show(next); });
  addEventListener('scroll', place, { capture: true, passive: true });
  addEventListener('resize', place);
  return { refresh, hide };
}
