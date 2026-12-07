import { describe, it, expect } from 'vitest';
import { labelTables } from '../components/ui/cardTables';

const page = (html: string) => {
  const box = document.createElement('div');
  box.innerHTML = html;
  labelTables(box, 360); // a phone
  return box;
};

describe('lists on a phone: every cell gets the name of its column', () => {
  it('writes the names, also behind a cell that covers two columns', () => {
    const box = page(
      '<table><thead><tr><th>Student</th><th>Batch</th><th>Amount</th><th>Actions</th></tr></thead>' +
        '<tbody><tr><td>Aman</td><td>A</td><td>100</td><td>View</td></tr><tr><td colspan="2">Total</td><td>100</td><td></td></tr></tbody></table>'
    );
    const cells = [...box.querySelectorAll('td')].map(c => c.getAttribute('data-label'));
    expect(box.querySelector('table')!.hasAttribute('data-cards')).toBe(true);
    expect(cells).toEqual(['Student', 'Batch', 'Amount', 'Actions', '', 'Amount', 'Actions']);
  });

  it('keeps the table on a computer screen', () => {
    const box = document.createElement('div');
    box.innerHTML = '<table data-cards><thead><tr><th>a</th><th>b</th><th>c</th></tr></thead><tbody><tr><td>1</td><td>2</td><td>3</td></tr></tbody></table>';
    labelTables(box, 1440);
    expect(box.querySelector('table')!.hasAttribute('data-cards')).toBe(false);
  });

  it('leaves a small table, a grid with headings on the rows and a table that asks to stay', () => {
    const small = page('<table><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody><tr><td>Fee</td><td>1</td></tr></tbody></table>');
    const grid = page('<table><thead><tr><th></th><th>Mon</th><th>Tue</th></tr></thead><tbody><tr><th>9 am</th><td>x</td><td>y</td></tr></tbody></table>');
    const keep = page('<table data-keep><thead><tr><th>a</th><th>b</th><th>c</th></tr></thead><tbody><tr><td>1</td><td>2</td><td>3</td></tr></tbody></table>');
    for (const box of [small, grid, keep]) expect(box.querySelector('table')!.hasAttribute('data-cards')).toBe(false);
  });
});
