import React, { useEffect, useRef, useState } from 'react';

// The dim page of a pop-up. It says it is a pop-up (for a screen reader), takes the keyboard focus (a box inside that asks for the focus
// keeps it) and gives the focus back to the button when it closes. `onEscape`: Esc closes it (only where nothing typed gets lost).
export const Dialog: React.FC<React.HTMLAttributes<HTMLDivElement> & { label: string; onEscape?: () => void }> = ({ label, onEscape, className = '', children, ...rest }) => {
  const frame = useRef<HTMLDivElement>(null);
  const [cameFrom] = useState(() => (typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)));

  useEffect(() => {
    if (frame.current && !frame.current.contains(document.activeElement)) frame.current.focus();
    return () => {
      if (cameFrom?.isConnected) cameFrom.focus();
    };
  }, [cameFrom]);

  useEffect(() => {
    if (!onEscape) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onEscape]);

  return (
    <div {...rest} ref={frame} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className={`ui-dialog ${className} focus:outline-none`}>
      {children}
    </div>
  );
};
