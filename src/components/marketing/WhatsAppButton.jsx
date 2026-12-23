import React, { useEffect, useRef, useState } from 'react';

// Set this to false to show the “available soon” notice instead of opening a chat.
export const WHATSAPP_ENABLED = true;
// Digits only, with the country code.
export const WHATSAPP_NUMBER = '923311367234';

const DEFAULT_WHATSAPP_MESSAGE = 'Assalamualaikum, I need help with DukaanOS. I have a question about my subscription or payment.';

function chatUrl(number, message) {
  const digits = String(number || '').replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(message || DEFAULT_WHATSAPP_MESSAGE)}`;
}

export default function WhatsAppButton({ planName = '', message = '' }) {
  const composedMessage = message || (
    planName
      ? `Assalamualaikum, I need help with DukaanOS. I have a question about my ${planName} subscription or payment.`
      : DEFAULT_WHATSAPP_MESSAGE
  );
  const href = WHATSAPP_ENABLED ? chatUrl(WHATSAPP_NUMBER, composedMessage) : '';
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const className = 'group fixed z-40 bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#128C7E] sm:bottom-6 sm:right-6';
  const body = (
    <>
      {open && (
        <span role="status" className="absolute bottom-full right-0 mb-3 w-60 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium leading-5 text-slate-900 shadow-[0_12px_32px_rgba(15,23,42,0.12)]">
          WhatsApp support will be available soon!
        </span>
      )}
      <span className={`pointer-events-none absolute right-full top-1/2 mr-3 -translate-y-1/2 whitespace-nowrap rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 shadow-md transition duration-200 ${open ? 'hidden' : 'translate-x-1 opacity-0 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100'}`}>
        Chat with us
      </span>
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_10px_28px_rgba(18,140,126,0.35)] transition duration-200 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:shadow-[0_14px_32px_rgba(18,140,126,0.42)] sm:h-14 sm:w-14">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6 fill-current sm:h-7 sm:w-7">
          <path d="M20.5 3.5A11 11 0 0 0 2.1 17.2L1 23l6-1.6A11 11 0 0 0 20.5 3.5zm-8.5 17a9.1 9.1 0 0 1-4.6-1.3l-.3-.2-3.6.9.9-3.5-.2-.3A9.1 9.1 0 1 1 12 20.5zm5-6.8c-.3-.1-1.6-.8-1.8-.9s-.4-.1-.6.1-.7.9-.8 1-.3.2-.6.1a7.4 7.4 0 0 1-2.2-1.4 8.2 8.2 0 0 1-1.5-1.9c-.2-.3 0-.4.1-.6l.4-.5.2-.3a.5.5 0 0 0 0-.5c-.1-.1-.6-1.4-.8-1.9s-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4.1c.6.2 1.1.4 1.5.6a3.6 3.6 0 0 0 1.7.1 2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.6-.3z" />
        </svg>
      </span>
    </>
  );

  if (href) {
    return (
      <a ref={rootRef} className={className} href={href} target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp">
        {body}
      </a>
    );
  }

  return (
    <button
      ref={rootRef}
      type="button"
      className={className}
      aria-label="Chat with us"
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
    >
      {body}
    </button>
  );
}
