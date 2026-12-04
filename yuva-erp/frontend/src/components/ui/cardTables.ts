import { useEffect } from 'react';

// On a phone a wide list had to be pushed sideways to be read (the buttons at its end could not even be seen). There every row becomes a card
// (theme.css, "table[data-cards]"): all its facts one under another, each with the name of its column. This writes those names on the cells,
// for every list of the app, also the ones that appear later (a tab, a pop-up).
// Left as they are: a table of one or two columns (it fits), a grid with a heading on each row, a very wide grid (days of a month),
// and a table that asks for it with data-keep.
export function labelTables(root: ParentNode): void {
  root.querySelectorAll('table').forEach(table => {
    if (table.hasAttribute('data-keep')) return;
    const heads = [...table.querySelectorAll(':scope > thead > tr:last-child > th')].map(th => (th.textContent || '').trim());
    if (heads.length < 3 || heads.length > 10 || table.querySelector(':scope > tbody > tr > th')) return;
    if (!table.hasAttribute('data-cards')) table.setAttribute('data-cards', '');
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
    const watch = new MutationObserver(() => {
      if (!waiting) waiting = window.setTimeout(run, 30);
    });
    watch.observe(document.body, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      window.clearTimeout(waiting);
    };
  }, []);
}
