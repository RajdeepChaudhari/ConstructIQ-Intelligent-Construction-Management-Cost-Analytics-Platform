import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Bell } from 'lucide-react';
import { toast } from 'sonner';

export default function Notifications({ api }) {
  const [open, setOpen] = useState(false), [settings, setSettings] = useState(false);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: async () => (await api.get('/notifications')).data, refetchInterval: 60000 });
  useEffect(() => {
    const token = localStorage.getItem('cq-token');
    if (!token) return;
    const socket = io({ auth: { token }, path: '/socket.io' });
    socket.on('notifications:changed', () => { void qc.invalidateQueries({ queryKey: ['notifications'] }); });
    socket.on('connect_error', () => { void qc.invalidateQueries({ queryKey: ['notifications'] }); });
    return () => socket.disconnect();
  }, [qc]);
  async function read(id) {
    try { await api.post('/notifications/read', id ? { id } : {}); await qc.invalidateQueries({ queryKey: ['notifications'] }); }
    catch { toast.error('Could not update notifications'); }
  }
  async function toggle(kind, value) {
    try { await api.patch('/notifications/preferences', { ...q.data.preferences, [kind]: value }); await qc.invalidateQueries({ queryKey: ['notifications'] }); }
    catch { toast.error('Could not save preferences'); }
  }
  return <div className="notification-wrap"><button className="notification-button" aria-label={`Notifications, ${q.data?.unread || 0} unread`} aria-expanded={open} onClick={() => setOpen(!open)}><Bell size={19}/>{q.data?.unread > 0 && <span>{q.data.unread > 99 ? '99+' : q.data.unread}</span>}</button>
    {open && <section className="notification-panel"><div className="notification-head"><strong>Notifications</strong><button onClick={() => setOpen(false)}>Close</button></div>
      <div className="notification-actions"><button onClick={() => read()}>Mark all read</button><button onClick={() => setSettings(!settings)}>{settings ? 'Show alerts' : 'Preferences'}</button></div>
      {settings ? Object.entries(q.data?.preferences || {}).map(([kind, enabled]) => <label className="preference" key={kind}><input type="checkbox" checked={enabled} onChange={e => toggle(kind, e.target.checked)}/> {kind}</label>) : q.isLoading ? <p>Loading notifications…</p> : q.isError ? <p>Could not load notifications.</p> : !q.data?.items.length ? <p>No active notifications.</p> : q.data.items.map(n => <div className={`notification-item ${n.readAt ? '' : 'unread'}`} key={n.id}><Link to={n.path} onClick={() => { void read(n.id); setOpen(false); }}><strong>{n.title}</strong><small>{n.message}</small></Link><small>{new Date(n.createdAt).toLocaleString('en-IN')}</small></div>)}
    </section>}
  </div>;
}
