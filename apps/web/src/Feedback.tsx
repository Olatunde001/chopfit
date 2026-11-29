import { useState, type FormEvent } from 'react';
import { APP_VERSION, getConfig } from './config.ts';
import { Icon } from './icons.tsx';

const CATEGORIES = ['Something is broken', 'A food is missing or wrong', 'Idea or request', 'General feedback'] as const;

export function Feedback({ tab }: { tab: string }) {
  const FEEDBACK_WHATSAPP = getConfig().feedbackWhatsapp;
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>(CATEGORIES[3]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setNote(null);
    if (message.trim().length < 3) {
      setError('Write a few words about what you noticed.');
      return;
    }
    setError(null);
    const text = `ChopFit feedback (${category})\n${message.trim()}\n\nScreen: ${tab}. Version ${APP_VERSION}.`;
    if (FEEDBACK_WHATSAPP) {
      window.open(`https://wa.me/${FEEDBACK_WHATSAPP}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
      setNote('WhatsApp opened with your message. Tap send there to finish.');
    } else {
      try {
        await navigator.clipboard.writeText(text);
        setNote('Copied. Paste it to the person who shared ChopFit with you.');
      } catch {
        setNote('Select and copy your message, then send it to the person who shared ChopFit with you.');
      }
    }
    setMessage('');
  }

  return (
    <section className="card feedback">
      {!open ? (
        <button className="secondary" type="button" onClick={() => setOpen(true)}>
          <Icon name="chat" size={18} /> Send feedback
        </button>
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <h2>Send feedback</h2>
          <label htmlFor="fb-cat">What is it about?</label>
          <select id="fb-cat" value={category} onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <label htmlFor="fb-msg" className="fb-label">Your message</label>
          <textarea id="fb-msg" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What happened, or what would help you?" />
          {error && <p className="error" role="alert">{error}</p>}
          {note && <p className="hint" role="status">{note}</p>}
          <button className="primary" type="submit">{FEEDBACK_WHATSAPP ? 'Send on WhatsApp' : 'Copy feedback'}</button>
        </form>
      )}
    </section>
  );
}
