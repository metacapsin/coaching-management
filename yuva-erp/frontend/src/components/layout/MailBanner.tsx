import React, { useEffect, useState } from 'react';
import { Mail, X } from 'lucide-react';
import { request } from '../utils/api';
import { useAuth } from '../../Context/AuthContext';

// For the PRINCIPAL only: until the own Gmail of the coaching is connected, every email of the coaching goes out from the account of the
// platform (so the receivers see that address). This bar tells him, and opens the place where he connects his own Gmail.

const key = (id?: string) => `academia_os_mailbanner_${id ?? 'x'}`;
const read = (id?: string): boolean => {
  try {
    return localStorage.getItem(key(id)) === '1';
  } catch {
    return false;
  }
};

export const MailBanner: React.FC<{ onConnect: () => void }> = ({ onConnect }) => {
  const { user } = useAuth();
  const [connected, setConnected] = useState<boolean | null>(null);
  const [hidden, setHidden] = useState(() => read(user?.id));

  useEffect(() => {
    if (user?.role !== 'admin') return;
    let alive = true;
    request<{ connected: boolean }>('GET', '/mail-settings')
      .then(r => alive && setConnected(r.connected))
      .catch(() => alive && setConnected(null));
    return () => {
      alive = false;
    };
  }, [user?.role]);

  if (user?.role !== 'admin' || connected !== false || hidden) return null;

  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(key(user?.id), '1');
    } catch {
      /* it only comes back next time */
    }
  };

  return (
    <div className="mb-5 px-4 py-3 bg-ui-info-soft border border-ui-border rounded-xl text-xs text-ui-text-2 flex items-start gap-3">
      <Mail aria-hidden="true" className="w-4 h-4 shrink-0 mt-2 text-ui-info" />
      <div className="flex-1 min-w-0 flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
        <p className="flex-1 leading-relaxed">
          <b className="text-ui-text">Your emails go out from the AcademiaOS account.</b> Connect your own Gmail, and every email of your coaching (new accounts,
          leave, notices, password codes) shows <b className="text-ui-text">your</b> email address as the sender.
        </p>
        <button onClick={onConnect} className="ui-btn ui-btn-secondary ui-btn-sm self-start md:self-auto shrink-0">
          Connect my Gmail
        </button>
      </div>
      <button onClick={hide} aria-label="Hide" title="Hide" className="p-1.5 mt-0.5 rounded-md text-ui-muted hover:text-ui-text hover:bg-ui-fill">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
