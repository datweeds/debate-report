'use client';

import { useEffect, useState } from 'react';
import SocietyContactForm from './SocietyContactForm';
import CloseButton from '@/components/ui/CloseButton';

// "Contact the Society Admins": a quiet link that opens the question form in a popup
export default function ContactAdminsLink({ societyId, societyName, loggedIn, accountEmail }: {
  societyId: number;
  societyName: string;
  loggedIn: boolean;
  accountEmail?: string | null;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-blue-400 underline-offset-2 hover:text-blue-300 hover:underline">
        Contact the Society Admins
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="contact-admins-h" onClick={e => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-dr-card p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h2 id="contact-admins-h" className="text-sm font-semibold text-slate-100">Ask {societyName}&apos;s Society Admins a question</h2>
              <CloseButton onClick={() => setOpen(false)} />
            </div>
            <SocietyContactForm societyId={societyId} loggedIn={loggedIn} accountEmail={accountEmail} />
          </div>
        </div>
      )}
    </>
  );
}
