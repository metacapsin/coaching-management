// The design system: the colours of both themes can be read, and the shared pieces do what they promise.
import { readFileSync, readdirSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Inbox } from 'lucide-react';
import { Dialog } from '../components/ui/Dialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Field } from '../components/ui/Field';
import { ModalShell } from '../components/ui/ModalShell';
import { Select } from '../components/ui/Pickers';

afterEach(cleanup);

const css = readFileSync('src/theme.css', 'utf8').replace(/\r\n/g, '\n');
const tokens = (selector: string): Record<string, string> => {
  const body = css.slice(css.indexOf(`\n${selector} {\n`) + 1).split('\n}')[0];
  return Object.fromEntries([...body.matchAll(/--ui-([a-z0-9-]+): (#[0-9a-f]{6});/g)].map(m => [m[1], m[2]]));
};
const light = tokens(':root');
const dark = { ...light, ...tokens(':root.dark') };

const brightness = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [high, low] = [brightness(a), brightness(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

describe.each([
  ['light', light],
  ['dark', dark]
])('the %s colours', (_name, t) => {
  it('every text colour can be read on the page, on a card and on a soft box (4.5 : 1 or more)', () => {
    const weak: string[] = [];
    for (const text of ['text', 'text-2', 'muted'])
      for (const ground of ['bg', 'surface', 'surface-2', 'fill'])
        if (!(contrast(t[text], t[ground]) >= 4.5)) weak.push(`${text} on ${ground}: ${contrast(t[text], t[ground]).toFixed(2)}`);
    expect(weak).toEqual([]);
  });

  it('the colours that mean something can be read on the page and on a card', () => {
    const weak: string[] = [];
    for (const text of ['success', 'warning', 'danger', 'info', 'brand-text'])
      for (const ground of ['bg', 'surface'])
        if (!(contrast(t[text], t[ground]) >= 4.5)) weak.push(`${text} on ${ground}: ${contrast(t[text], t[ground]).toFixed(2)}`);
    expect(weak).toEqual([]);
  });

  it('white words on the blue buttons can be read', () => {
    expect(contrast('#ffffff', t['brand-solid'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ffffff', t['brand-hover'])).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the shared pieces', () => {
  it('Field joins the name to a box and to a drop-down, and says an error', () => {
    render(
      <>
        <Field label="Phone" error="Enter 10 digits.">
          <input />
        </Field>
        <Field label="Batch">
          <Select value="a" onChange={() => {}}>
            <option value="a">Batch A</option>
          </Select>
        </Field>
      </>
    );
    const phone = screen.getByLabelText('Phone');
    expect(phone.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').id).toBe(phone.getAttribute('aria-describedby'));
    expect(screen.getByLabelText('Batch').textContent).toContain('Batch A');
  });

  it('EmptyState says what is missing and keeps its button', () => {
    const add = vi.fn();
    render(
      <EmptyState icon={Inbox} title="No book yet" hint="Add the first one.">
        <button onClick={add}>Add book</button>
      </EmptyState>
    );
    expect(screen.getByText('No book yet')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add book' }));
    expect(add).toHaveBeenCalledOnce();
  });

  it('a pop-up takes the focus, closes with Esc and gives the focus back', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const close = vi.fn();
    const view = render(
      <ModalShell title="Edit" onClose={close}>
        <p>Body</p>
      </ModalShell>
    );
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Edit' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('a hand-made pop-up is announced, and Esc closes it only when it is told to', () => {
    const close = vi.fn();
    const view = render(
      <Dialog label="Long form" className="fixed inset-0">
        <input aria-label="Typed" />
      </Dialog>
    );
    expect(screen.getByRole('dialog', { name: 'Long form' }).getAttribute('aria-modal')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    view.rerender(
      <Dialog label="Delete this?" onEscape={close} className="fixed inset-0">
        <p>Sure?</p>
      </Dialog>
    );
    expect(close).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('a pop-up leaves the focus in a box that asked for it', () => {
    render(
      <ModalShell title="Add" onClose={() => {}}>
        <input aria-label="Name" autoFocus />
      </ModalShell>
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));
  });
});

// dark mode turns the colour of a class around, but not the colours of a fade: a pale fade stays pale under pale words
describe('boxes in dark mode', () => {
  it('no screen has a pale colour fade as its ground', () => {
    const files = (readdirSync('src/components', { recursive: true }) as string[]).filter(f => f.endsWith('.tsx'));
    expect(files.length).toBeGreaterThan(50);
    const pale = files.filter(f => /(?<![\w-])(?:from|via|to)-[a-z]+-(?:50|100)(?![\w/])/.test(readFileSync(`src/components/${f}`, 'utf8')));
    expect(pale).toEqual([]);
  });
});
