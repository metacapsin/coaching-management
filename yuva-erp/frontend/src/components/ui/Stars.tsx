import React from 'react';
import { Star } from 'lucide-react';

// The stars of a review, to be read (1 to 5).
export const Stars: React.FC<{ value: number; className?: string }> = ({ value, className = 'w-4 h-4' }) => (
  <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex gap-0.5 shrink-0">
    {[1, 2, 3, 4, 5].map(n => (
      <Star key={n} aria-hidden="true" className={`${className} ${n <= Math.round(value) ? 'fill-amber-400 text-amber-500' : 'text-ui-disabled'}`} />
    ))}
  </span>
);
