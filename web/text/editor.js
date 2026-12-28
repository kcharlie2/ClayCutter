// The text box: plain typing plus bold, italic and underline on any part of the text.
// The browser does the editing, undo and shortcuts; this reads the result back as
// runs, [{ text, b, i, u }].
const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE)$/;
const COMMANDS = { b: 'bold', i: 'italic', u: 'underline' };

/** @param box the editable element. @param bar holds buttons with data-mark b, i and u. @param changed called with the runs */
export function createEditor(box, bar, changed) {
  const buttons = [...bar.querySelectorAll('[data-mark]')];

  function marks(node) {
    const e = node.parentElement, look = getComputedStyle(e); let u = false;
    for (let n = e; n && n !== box; n = n.parentElement) if (n.tagName === 'U' || n.style.textDecorationLine.includes('underline')) u = true;
    return { b: +look.fontWeight >= 600, i: look.fontStyle !== 'normal', u };
  }
  // A browser ends a line with a <br> that only holds the line open.
  const holder = br => { for (let n = br; n !== box; n = n.parentNode) { if (BLOCK.test(n.tagName)) return true; if (n.nextSibling) return false; } return true; };
  function read() {
    const runs = []; let started = false, ended = false; // of the block being read
    const put = (text, m = {}) => {
      const last = runs.at(-1);
      if (last && (text === '\n' || ['b', 'i', 'u'].every(k => !!last[k] === !!m[k]))) last.text += text; else runs.push({ text, ...m });
    };
    const fresh = () => { if (ended) put('\n'); ended = false; started = true; };
    (function walk(parent) {
      for (const n of parent.childNodes) {
        if (n.nodeType === 3) { if (n.data) { fresh(); put(n.data.replace(/\u00a0/g, ' ').replace(/[\u200b\ufeff]/g, ''), marks(n)); } }
        else if (n.nodeName === 'BR') { fresh(); if (!holder(n)) put('\n'); }
        else if (n.nodeType === 1) {
          const block = BLOCK.test(n.tagName);
          if (block && started) ended = true;
          walk(n);
          if (block) ended = started = true;
        }
      }
    })(box);
    return runs.filter(r => r.text);
  }
  function write(runs) {
    box.replaceChildren(...runs.map(r => ['u', 'i', 'b'].reduce((inner, k) => { if (!r[k]) return inner; const e = document.createElement(k); e.append(inner); return e; }, document.createTextNode(r.text))));
    if (runs.at(-1)?.text.endsWith('\n')) box.append(document.createElement('br'));
  }

  const inside = () => { const s = getSelection(); return s.rangeCount > 0 && box.contains(s.anchorNode); };
  function lit() { if (inside()) for (const e of buttons) e.setAttribute('aria-pressed', document.queryCommandState(COMMANDS[e.dataset.mark])); }
  for (const e of buttons) {
    e.addEventListener('mousedown', event => event.preventDefault()); // keeps the selection
    e.addEventListener('click', () => {
      if (!inside()) { box.focus(); getSelection().selectAllChildren(box); } // nothing chosen yet: all of it
      else box.focus();
      document.execCommand('styleWithCSS', false, false);
      document.execCommand(COMMANDS[e.dataset.mark]);
      lit(); changed(read());
    });
  }
  document.addEventListener('selectionchange', lit);
  const insert = (event, data) => { event.preventDefault(); const text = data?.getData('text/plain'); if (text) document.execCommand('insertText', false, text.replace(/\r/g, '')); };
  box.addEventListener('paste', e => insert(e, e.clipboardData));
  box.addEventListener('input', () => { lit(); changed(read()); });
  return { write };
}
