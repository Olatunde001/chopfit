import { useState, type FormEvent } from 'react';
import { APP_VERSION, getConfig } from './config.ts';
import { Icon } from './icons.tsx';

const CATEGORIES = ['Something is broken', 'A food is missing or wrong', 'Idea or request', 'General feedback'] as const;

export function Feedback({ tab }: { tab: string }) {
  const { feedbackEmail } = getConfig();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>(CATEGORIES[3]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const subject = `ChopFit feedback (${category})`;
  const body = `${message.trim()}\r\n\r\nScreen: ${tab}. Version ${APP_VERSION}.`;

  async function submit(useEmail: boolean) {
    setNote(null);
    if (message.trim().length < 3) {
      setError('Write a few words about what you noticed.');
      return;
    }
    setError(null);

    if (useEmail) {
      const recipient = encodeURIComponent(feedbackEmail).replace(/%40/g, '@');
      window.location.href = `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      return;
    }

    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      setNote(feedbackEmail ? `Copied. Paste it into an email to ${feedbackEmail}.` : 'Copied. Paste it to the person who shared ChopFit with you.');
    } catch {
      setNote('Copy the text from the message box and paste it into your email.');
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void submit(Boolean(feedbackEmail));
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
          {feedbackEmail && (
            <p className="hint">Send to {feedbackEmail}. You can review and send the draft in your email app.</p>
          )}
          <button className="primary" type="submit">{feedbackEmail ? 'Open email draft' : 'Copy feedback'}</button>
          {feedbackEmail && (
            <button className="secondary" type="button" onClick={() => void submit(false)}>Copy feedback</button>
          )}
        </form>
      )}
    </section>
  );
}
