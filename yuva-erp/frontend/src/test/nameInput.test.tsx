import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NameInput } from '../components/ui/NameInput';

afterEach(cleanup);

const Box: React.FC<{ kind?: 'person' | 'title' }> = ({ kind }) => {
  const [v, setV] = useState('');
  return <NameInput kind={kind} aria-label="name" value={v} onChange={e => setV(e.target.value)} />;
};

describe('a name box', () => {
  it('does not take numbers or symbols for a person, and says so in red; the line goes when the typing is good again', () => {
    render(<Box />);
    const input = screen.getByLabelText('name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Ravi' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(input, { target: { value: 'Ravi@' } });
    expect(input.value).toBe('Ravi');
    expect(screen.getByRole('alert').textContent).toContain('Name not valid');
    expect(screen.getByRole('alert').className).toContain('text-rose-600');
    fireEvent.change(input, { target: { value: 'Ravi 5' } });
    expect(input.value).toBe('Ravi ');
    fireEvent.change(input, { target: { value: 'Ravi Kumar' } });
    expect(input.value).toBe('Ravi Kumar');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes numbers, but no symbols, for the name of a batch or a program', () => {
    render(<Box kind="title" />);
    const input = screen.getByLabelText('name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Batch A1' } });
    expect(input.value).toBe('Batch A1');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(input, { target: { value: 'Batch A1#' } });
    expect(input.value).toBe('Batch A1');
    expect(screen.getByRole('alert')).not.toBeNull();
  });
});
