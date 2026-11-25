import React, { useState } from 'react';
import { cleanName, NAME_WARNING } from '../utils/names';
import type { NameKind } from '../utils/names';

/** The red line under a name box. */
export const NameWarning: React.FC<{ kind: NameKind }> = ({ kind }) => (
  <p role="alert" className="text-xs text-rose-600 mt-1">
    {NAME_WARNING[kind]}
  </p>
);

/** For a box with its own frame (an icon inside it...): `filter` takes what was typed and gives back what is allowed; `warning` is the red
 * line to put under the box. It stays until the next typing that has only allowed characters. */
export function useNameFilter(kind: NameKind = 'person') {
  const [bad, setBad] = useState(false);
  const filter = (typed: string) => {
    const good = cleanName(typed, kind);
    setBad(good !== typed);
    return good;
  };
  return { filter, warning: bad ? <NameWarning kind={kind} /> : null };
}

/** An input for a name: numbers / symbols that the name cannot have are not written, and a red line under the box says why. */
export const NameInput: React.FC<React.InputHTMLAttributes<HTMLInputElement> & { kind?: NameKind }> = ({ kind = 'person', onChange, ...rest }) => {
  const { filter, warning } = useNameFilter(kind);
  return (
    <>
      <input
        type="text"
        {...rest}
        onChange={e => {
          const good = filter(e.target.value);
          if (good !== e.target.value) e.target.value = good;
          onChange?.(e);
        }}
      />
      {warning}
    </>
  );
};
