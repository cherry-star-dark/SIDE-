import React, { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './collaborative-workspace-28.css';

type Props = { companyId: number; companyName: string };
type CalendarEvent = { id: string; title: string; description: string; event_type: string; starts_at: string; ends_at: string | null; all_day: boolean; created_by: string };
const eventLabels: Record<string,string> = { meeting: 'Reunión', deadline: 'Fecha límite', milestone: 'Hito', reminder: 'Recordatorio' };
const pad = (value: number) => String(value).padStart(2, '0');
const toLocalInput = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

export default function WorkspaceCalendar28({ companyId, companyName }: Props) {
  const [organizationId, setOrganizationId] = useState('');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [cursor, setCursor] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(() => new Date());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState('meeting');
  const [startsAt, setStartsAt] = useState(() => toLocalInput(new Date(Date.now()+60*60*1000)));
  const [endsAt, setEndsAt] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [userId, setUserId] = useState('');
  const [canWork, setCanWork] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const range = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first); start.setDate(first.getDate()-first.getDay()); start.setHours(0,0,0,0);
    const end = new Date(start); end.setDate(start.getDate()+42); end.setHours(0,0,0,0);
    return { start, end };
  }, [cursor]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const orgId = await getSupabaseOrganizationId(companyId);
      const [eventResult,userResult,permissionResult] = await Promise.all([
        supabase.from('side_28_calendar_events').select('id,title,description,event_type,starts_at,ends_at,all_day,created_by')
          .eq('organization_id', orgId).gte('starts_at', range.start.toISOString()).lt('starts_at', range.end.toISOString()).order('starts_at'),
        supabase.rpc('side_current_user_id'),
        supabase.rpc('side_28_is_workspace_editor', { p_organization_id: orgId }),
      ]);
      if (eventResult.error) throw new Error(`No se pudo consultar el calendario. Ejecuta la migración SIDE 2.8.3: ${eventResult.error.message}`);
      if (userResult.error) throw userResult.error;
      if (permissionResult.error) throw permissionResult.error;
      setOrganizationId(orgId); setUserId(String(userResult.data || '')); setCanWork(Boolean(permissionResult.data)); setEvents((eventResult.data || []) as CalendarEvent[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cargar el calendario.'); }
    finally { setLoading(false); }
  }, [companyId, range]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!organizationId) return undefined;
    const channel = supabase.channel(`side-28-calendar-${organizationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'side_28_calendar_events', filter: `organization_id=eq.${organizationId}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, load]);

  const days = useMemo(() => Array.from({ length: 42 }, (_, index) => {
    const date = new Date(range.start); date.setDate(range.start.getDate()+index); return date;
  }), [range]);
  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const item of events) {
      const key = new Date(item.starts_at).toDateString();
      map.set(key, [...(map.get(key) || []), item]);
    }
    return map;
  }, [events]);
  const selectedEvents = eventsByDay.get(selectedDay.toDateString()) || [];

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !userId || title.trim().length<2) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const start = new Date(startsAt);
      const end = endsAt ? new Date(endsAt) : null;
      if (end && end < start) throw new Error('La hora de término no puede ser anterior al inicio.');
      const { error: insertError } = await supabase.from('side_28_calendar_events').insert({
        organization_id: organizationId, title: title.trim(), description: description.trim(), event_type: eventType,
        starts_at: start.toISOString(), ends_at: end?.toISOString() || null, all_day: allDay, created_by: userId,
      });
      if (insertError) throw insertError;
      setTitle(''); setDescription(''); setEndsAt(''); await load(); setNotice('Evento agregado al calendario empresarial.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el evento.'); }
    finally { setBusy(false); }
  }

  async function deleteEvent(item: CalendarEvent) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: deleteError } = await supabase.from('side_28_calendar_events').delete().eq('id',item.id);
      if (deleteError) throw deleteError;
      await load(); setNotice('Evento eliminado.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo eliminar el evento.'); }
    finally { setBusy(false); }
  }

  const monthLabel = cursor.toLocaleDateString('es-MX',{month:'long',year:'numeric'});
  if (loading) return <section className="card workspace28-loading"><CalendarDays/> Cargando calendario…</section>;

  return <section className="workspace28">
    <header className="workspace28-hero"><div><span className="workspace28-eyebrow">CALENDARIO EMPRESARIAL</span><h1>{companyName}</h1><p>Reuniones, fechas límite, hitos y recordatorios de la organización.</p></div><button type="button" className="secondary" onClick={() => void load()} disabled={busy}><RefreshCw size={15}/> Actualizar</button></header>
    {error && <p className="notice error-notice" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}
    <div className="workspace28-calendar-grid">
      <section className="card workspace28-panel workspace28-calendar-panel">
        <div className="workspace28-calendar-head"><div><span className="workspace28-eyebrow">AGENDA DE LA EMPRESA</span><h2>{monthLabel}</h2></div><div className="workspace28-calendar-controls"><button type="button" className="secondary small" onClick={() => setCursor(new Date(cursor.getFullYear(),cursor.getMonth()-1,1))} aria-label="Mes anterior"><ChevronLeft size={16}/></button><button type="button" className="secondary small" onClick={() => {const now=new Date();setCursor(new Date(now.getFullYear(),now.getMonth(),1));setSelectedDay(now);}} >Hoy</button><button type="button" className="secondary small" onClick={() => setCursor(new Date(cursor.getFullYear(),cursor.getMonth()+1,1))} aria-label="Mes siguiente"><ChevronRight size={16}/></button></div></div>
        <div className="workspace28-calendar-weekdays">{['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'].map(day=><span key={day}>{day}</span>)}</div>
        <div className="workspace28-calendar-days">{days.map(day=>{const dayEvents=eventsByDay.get(day.toDateString())||[];const isCurrent=day.getMonth()===cursor.getMonth();const isSelected=day.toDateString()===selectedDay.toDateString();return <button type="button" key={day.toISOString()} className={`workspace28-calendar-day ${isCurrent?'':'muted-day'} ${isSelected?'selected':''}`} onClick={() => {setSelectedDay(day);setStartsAt(toLocalInput(new Date(day.getFullYear(),day.getMonth(),day.getDate(),9,0)));}}><b>{day.getDate()}</b>{dayEvents.slice(0,2).map(row=><i key={row.id} title={row.title}>{row.title}</i>)}{dayEvents.length>2&&<small>+{dayEvents.length-2} más</small>}</button>;})}</div>
      </section>
      <section className="card workspace28-panel workspace28-agenda-panel">
        <div className="section-title"><Clock3/><h2>{selectedDay.toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long'})}</h2></div>
        <div className="workspace28-event-list">{selectedEvents.map(item=><article key={item.id}><div><b>{item.title}</b><span>{eventLabels[item.event_type]||item.event_type} · {item.all_day?'Todo el día':new Date(item.starts_at).toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit'})}</span>{item.description&&<small>{item.description}</small>}</div>{(item.created_by===userId && canWork)&&<button type="button" className="danger small" disabled={busy} onClick={() => void deleteEvent(item)} aria-label={`Eliminar ${item.title}`}><Trash2 size={14}/></button>}</article>)}{!selectedEvents.length&&<p className="muted">No hay eventos programados para este día.</p>}</div>
        {canWork && <form className="workspace28-form" onSubmit={createEvent}><h3>Agregar evento</h3><label>Título<input required minLength={2} maxLength={180} value={title} onChange={event=>setTitle(event.target.value)} placeholder="Ej. Reunión semanal"/></label><label>Tipo<select value={eventType} onChange={event=>setEventType(event.target.value)}>{Object.entries(eventLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><label>Inicio<input required type="datetime-local" value={startsAt} onChange={event=>setStartsAt(event.target.value)}/></label><label>Término (opcional)<input type="datetime-local" value={endsAt} onChange={event=>setEndsAt(event.target.value)}/></label><label>Descripción<textarea value={description} onChange={event=>setDescription(event.target.value)} maxLength={5000}/></label><label className="workspace28-check"><input type="checkbox" checked={allDay} onChange={event=>setAllDay(event.target.checked)}/> Todo el día</label><button type="submit" disabled={busy||!title.trim()}><Plus size={15}/> Guardar evento</button></form>}
        {!canWork && <p className="workspace28-readonly-note">Tu acceso es de solo consulta. Puedes consultar el calendario, pero no agregar ni eliminar eventos.</p>}
      </section>
    </div>
  </section>;
}
