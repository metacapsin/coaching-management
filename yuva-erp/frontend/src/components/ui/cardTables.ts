import { useEffect } from 'react';

// On a phone a wide list had to be pushed sideways to be read (the buttons at its end could not even be seen). There every row becomes a card
// (theme.css, "table[data-cards]"): all its facts one under another, each with the name of its column. This writes those names on the cells,
// for every list of the app, also the ones that appear later (a tab, a pop-up).
// Left as they are: a table of one or two columns (it fits), a grid with a heading on each row, a very wide grid (days of a month),
// and a table that asks for it with data-keep.
// A phone (below 640 px) always gets cards. A phone held sideways or a small tablet (below 1024 px) gets them for a list that does not fit its box.
// A computer screen keeps its tables.
function asCards(table: HTMLTableElement, screen: number): boolean {
  if (screen < 640) return true;
  const box = table.parentElement;
  if (screen >= 1024 || !box) return false;
  // measured as a table; the box keeps its height meanwhile, so the page does not jump
  const height = box.style.minHeight;
  box.style.minHeight = `${box.offsetHeight}px`;
  table.removeAttribute('data-cards');
  const wide = table.offsetWidth > box.clientWidth + 8;
  box.style.minHeight = height;
  return wide;
}

export function labelTables(root: ParentNode, screen: number = window.innerWidth): void {
  root.querySelectorAll('table').forEach(table => {
    if (table.hasAttribute('data-keep')) return;
    const heads = [...table.querySelectorAll(':scope > thead > tr:last-child > th')].map(th => (th.textContent || '').trim());
    if (heads.length < 3 || heads.length > 10 || table.querySelector(':scope > tbody > tr > th')) return;
    table.toggleAttribute('data-cards', asCards(table, screen));
    table.querySelectorAll(':scope > tbody > tr, :scope > tfoot > tr').forEach(row => {
      let column = 0;
      [...row.children].forEach(cell => {
        const span = (cell as HTMLTableCellElement).colSpan || 1;
        const label = span > 1 ? '' : heads[column] || '';
        if (cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label);
        column += span;
      });
    });
  });
}

export function useCardTables(): void {
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    let waiting = 0;
    const run = () => {
      waiting = 0;
      labelTables(document.body);
    };
    run();
    // (only new or removed elements are watched: writing the names on the cells does not call this again)
    const later = () => {
      if (!waiting) waiting = window.setTimeout(run, 30);
    };
    const watch = new MutationObserver(later);
    watch.observe(document.body, { childList: true, subtree: true });
    // the phone is turned or the window is made smaller
    window.addEventListener('resize', later);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', later);
      window.clearTimeout(waiting);
    };
  }, []);
}
