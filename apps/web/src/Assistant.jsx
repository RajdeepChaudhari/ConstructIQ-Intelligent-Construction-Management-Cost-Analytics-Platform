import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';

export default function Assistant({ api }) {
  const [question,setQuestion] = useState(''), [messages,setMessages] = useState([]), [busy,setBusy] = useState(false), [error,setError] = useState('');
  async function ask(text) {
    if (!text.trim() || busy) return;
    const history = messages.slice(-8).map(m => ({ role:m.role, text:m.text.slice(0,1500) }));
    setMessages(old => [...old,{role:'user',text}]); setQuestion(''); setBusy(true); setError('');
    try {
      const { data } = await api.post('/assistant',{question:text,history});
      setMessages(old => [...old,{role:'assistant',text:data.answer,sources:data.sources,provider:data.provider,asOf:data.asOf}]);
    } catch (err) { setError(err.response?.data?.error || 'Could not retrieve an answer.'); }
    finally { setBusy(false); }
  }
  return <section className="panel assistant-panel"><div className="panel-title"><div><h2><Sparkles size={17}/> Business assistant</h2><p>Ask about authorized records. Answers include links to their sources.</p></div></div>
    {!messages.length && <div className="suggestions">{['Which project is over budget?','How much do clients owe?','Which materials are running low?','Forecast project costs'].map(q => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div>}
    <div className="assistant-messages" aria-live="polite">{messages.map((m,i) => <div className={`assistant-message ${m.role}`} key={i}><strong>{m.role === 'user' ? 'You' : 'ConstructIQ'}</strong><p>{m.text}</p>{m.sources?.length > 0 && <div className="source-links">{m.sources.slice(0,12).map((s,j) => <Link key={`${s.type}-${s.id}-${j}`} to={s.path}>{s.label}</Link>)}</div>}{m.asOf && <small>{m.provider === 'local' ? 'Local calculations' : 'Gemini tool selection'} · {new Date(m.asOf).toLocaleString('en-IN')}</small>}</div>)}{busy && <p>Checking your records…</p>}</div>
    {error && <p role="alert">{error}</p>}
    <form className="assistant-form" onSubmit={e => {e.preventDefault(); void ask(question);}}><label className="sr-only" htmlFor="assistant-question">Ask about your business</label><input id="assistant-question" value={question} maxLength={1000} minLength={3} required placeholder="Ask about budgets, payments or stock…" onChange={e => setQuestion(e.target.value)}/><button className="btn primary" disabled={busy}>Ask</button></form>
    <small className="muted block">The assistant reads records and cannot change transactions. Gemini is optional.</small>
  </section>;
}
