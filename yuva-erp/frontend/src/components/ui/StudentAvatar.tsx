import React, { useState } from 'react';

// The photo of a student. With no photo (or a broken link) the initials are shown on a blue circle.
export const StudentAvatar: React.FC<{ name: string; src?: string; className: string }> = ({ name, src, className }) => {
  const [bad, setBad] = useState('');
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return src && bad !== src ? (
    <img src={src} alt={name} onError={() => setBad(src)} className={`${className} object-cover`} />
  ) : (
    <div aria-hidden="true" className={`${className} bg-blue-100 text-blue-700 font-bold flex items-center justify-center`}>{initials}</div>
  );
};
