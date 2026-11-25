import React from 'react';

// The top of a page: the same on every page (a title, one short line, and the buttons on the right). No box and no big icon.
export const PageHeader: React.FC<{ title: string; subtitle?: React.ReactNode; children?: React.ReactNode }> = ({ title, subtitle, children }) => (
  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 print:hidden">
    <div className="min-w-0 sm:flex-1 sm:basis-72">
      <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{title}</h1>
      {subtitle && <p className="text-sm text-slate-500 mt-1 max-w-2xl">{subtitle}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2 max-w-full">{children}</div>}
  </div>
);
