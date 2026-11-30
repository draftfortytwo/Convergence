'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUp, CheckCircle, WarningCircle, Sparkle } from '@phosphor-icons/react';
import type { TranscriptItem } from '@/lib/assistant/run';
import type { DraftView } from '@/lib/view/state';
import { Rich } from '@draft42/convergence-kit/react';

type Focus = { page: string; block: string } | { global: string } | undefined;

const SUGGESTIONS = ['Fix a typo on a page', 'Add a new person', 'Change a date', 'Make a new page'];

/**
 * The conversation with the assistant. Sends a message, then streams the
 * reply, one line per action, and a fresh draft snapshot after each edit.
 */
export default function Chat({ site, initial, ready, onDraft }: {
  site: string;
  initial: TranscriptItem[];
  ready: boolean;
  onDraft: (view: DraftView, focus: Focus) => void;
}) {
  const [items, setItems] = useState<TranscriptItem[]>(initial);
  const [streaming, setStreaming] = useState('');
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setItems(initial); }, [initial]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }); }, [items, streaming]);

  async function send(message: string) {
    message = message.trim();
    if (!message || busy) return;
    setText('');
    setBusy(true);
    setItems(xs => [...xs, { kind: 'user', text: message }]);
    let buffer = '';
    const flush = () => {
      const t = buffer.trim();
      buffer = '';
      setStreaming('');
      if (t) setItems(xs => [...xs, { kind: 'assistant', text: t }]);
    };
    try {
      const res = await fetch(`/sites/${site}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
      if (!res.ok || !res.body) {
        const msg = res.status === 401 ? 'You’ve been signed out. Sign in again.' : (await res.text()) || 'Something went wrong.';
        setItems(xs => [...xs, { kind: 'activity', text: msg, error: true }]);
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        pending += value;
        const frames = pending.split('\n\n');
        pending = frames.pop() ?? '';
        for (const f of frames) {
          if (!f.startsWith('data: ')) continue;
          const ev = JSON.parse(f.slice(6));
          if (ev.type === 'text') { buffer += ev.delta; setStreaming(buffer); }
          else if (ev.type === 'activity') { flush(); setItems(xs => [...xs, { kind: 'activity', text: ev.text, error: ev.error }]); }
          else if (ev.type === 'draft') onDraft(ev.view, ev.focus);
          else if (ev.type === 'error') { flush(); setItems(xs => [...xs, { kind: 'activity', text: ev.message, error: true }]); }
        }
      }
      flush();
    } catch {
      flush();
      setItems(xs => [...xs, { kind: 'activity', text: 'Lost the connection. Your draft is saved; try again.', error: true }]);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  return (
    <div className="chat">
      <div className="chat-list" ref={list} aria-live="polite">
        {items.length === 0 && !busy && (
          <div className="chat-empty">
            <Sparkle size={22} weight="duotone" />
            <p>Tell me what to change, in your own words. I’ll draft it, you check the preview, then publish.</p>
            {ready && <div className="chips">{SUGGESTIONS.map(s => <button key={s} className="chip" onClick={() => { setText(s); input.current?.focus(); }}>{s}</button>)}</div>}
          </div>
        )}
        {items.map((it, i) => it.kind === 'activity'
          ? <div key={i} className={`chat-activity${it.error ? ' chat-activity--error' : ''}`}>{it.error ? <WarningCircle size={14} /> : <CheckCircle size={14} />}{it.text}</div>
          : <div key={i} className={`bubble bubble--${it.kind}`}>{it.kind === 'assistant' ? <Prose text={it.text} /> : it.text}</div>)}
        {streaming && <div className="bubble bubble--assistant"><Prose text={streaming} /></div>}
        {busy && !streaming && <div className="chat-typing" aria-label="Working"><span /><span /><span /></div>}
      </div>
      {!ready && <div className="notice notice--error" style={{ margin: '0 16px 12px' }}><WarningCircle size={16} weight="bold" /><div>The assistant isn’t set up yet: add <code>ANTHROPIC_API_KEY</code> to the editor’s environment.</div></div>}
      <form className="chat-input" onSubmit={e => { e.preventDefault(); send(text); }}>
        <textarea
          ref={input}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
          placeholder={busy ? 'Working…' : 'What would you like to change?'}
          rows={2}
          maxLength={4000}
          disabled={!ready}
          aria-label="Message"
        />
        <button className="send" disabled={!ready || busy || !text.trim()} aria-label="Send"><ArrowUp size={18} weight="bold" /></button>
      </form>
    </div>
  );
}

/** Assistant replies as paragraphs, with bold, italic and links rendered like the kit's inline rich text. */
function Prose({ text }: { text: string }) {
  return <>{text.split(/\n{2,}/).map((p, i) => <p key={i}><Rich text={p} link={(_h, c, k) => <span key={k}>{c}</span>} /></p>)}</>;
}
