import React, { useId } from 'react';

type ControlProps = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean };

// A box with its name above it. The name is joined to the box (a press on the name goes into the box, and a screen reader says the name).
// `children` is ONE control: an input, a textarea, a Select or a DateInput.
export const Field: React.FC<{
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  className?: string;
  children: React.ReactElement<ControlProps>;
}> = ({ label, hint, error, className, children }) => {
  const auto = useId();
  const id = children.props.id ?? auto;
  const noteId = `${id}-note`;
  const note = error || hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="ui-label">
        {label}
      </label>
      {React.cloneElement(children, { id, 'aria-describedby': note ? noteId : children.props['aria-describedby'], ...(error ? { 'aria-invalid': true } : {}) })}
      {note && (
        <p id={noteId} role={error ? 'alert' : undefined} className={error ? 'ui-error' : 'ui-hint'}>
          {note}
        </p>
      )}
    </div>
  );
};
