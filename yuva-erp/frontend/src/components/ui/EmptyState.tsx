import React from 'react';
import type { LucideIcon } from 'lucide-react';

// What a list shows when it holds nothing: a small picture, one line, what to do next (and, when there is one, the button for it)
export const EmptyState: React.FC<{ icon: LucideIcon; title: string; hint?: React.ReactNode; children?: React.ReactNode }> = ({ icon: Icon, title, hint, children }) => (
  <div className="px-4 py-12 text-center">
    <Icon aria-hidden="true" className="w-8 h-8 mx-auto mb-2 text-ui-disabled" />
    <p className="text-sm font-semibold text-ui-text">{title}</p>
    {hint && <p className="mt-1 text-xs text-ui-muted">{hint}</p>}
    {children && <div className="mt-3 flex justify-center gap-2">{children}</div>}
  </div>
);
