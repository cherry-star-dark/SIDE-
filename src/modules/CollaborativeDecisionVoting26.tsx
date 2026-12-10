import React, { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, MessageSquare, RefreshCw, ShieldCheck, Users, Vote } from 'lucide-react';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import { supabase } from '../lib/supabase';
import './decision-collab-26.css';

type Alternative = { id?: number; title?: string; description?: string };
type PollOption = { id: string; label: string; sort_order?: number };
type PollComment = { id: string; author_email: string; comment_text: string; created_at: string };
type PollResult = {
  outcome: string;
  outcome_label?: string;
  winner_option_id?: string | null;
  winner_label?: string | null;
  votes_cast: number;
  eligible_count: number;
  participation_percent: number;
  options: Array<{ option_id: string; label: string; votes: number; percent: number }>;
  named_votes?: Array<{ voter_email: string; option_label: string; voted_at: string }>;
};
type Poll = {
  id: string;
  title: string;
  description: string;
  voting_rule: 'simple_majority' | 'absolute_majority' | 'unanimous';
  ballot_mode: 'secret' | 'named';
  close_mode: 'all_voted' | 'deadline' | 'manual';
  quorum_percent: number;
  status: 'open' | 'closed' | 'cancelled';
  closes_at: string | null;
  created_at: string;
  eligible_count: number;
  votes_count: number;
  has_voted: boolean;
  can_close: boolean;
  is_eligible: boolean;
  options: PollOption[];
  comments: PollComment[];
  result: PollResult | null;
};

type Props = {
  companyId: number;
  decisionId: number;
  decisionTitle: string;
  alternatives?: Alternative[];
  onUseWinner?: (label: string) => void;
};

const ruleLabels: Record<string, string> = {
  simple_majority: 'Mayoría simple: más del 50 % de los votos emitidos',
  absolute_majority: 'Mayoría absoluta: más del 50 % de los participantes elegibles',
  unanimous: 'Unanimidad: todos los participantes deben elegir la misma opción',
};
const outcomeLabels: Record<string, string> = {
  decision: 'Decisión tomada', tie: 'Empate: se requiere segunda vuelta', no_quorum: 'Sin quórum',
  no_majority: 'No se alcanzó la mayoría requerida', no_unanimity: 'No se alcanzó la unanimidad',
  no_votes: 'Sin votos', no_eligible: 'Sin participantes elegibles',
};
const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : 'Sin fecha límite';

export default function CollaborativeDecisionVoting26({ companyId, decisionId, decisionTitle, alternatives = [], onUseWinner }: Props) {
  const suggestedOptions = useMemo(() => alternatives.map(item => String(item.title || '').trim()).filter(Boolean).slice(0, 6), [alternatives]);
  const [organizationId, setOrganizationId] = useState('');
  const [polls, setPolls] = useState<Poll[]>([]);
  const [title, setTitle] = useState(`Decisión: ${decisionTitle}`);
  const [description, setDescription] = useState('');
  const [optionsText, setOptionsText] = useState(suggestedOptions.length >= 2 ? suggestedOptions.join('\n') : 'Alternativa A\nAlternativa B');
  const [votingRule, setVotingRule] = useState<'simple_majority' | 'absolute_majority' | 'unanimous'>('simple_majority');
  const [ballotMode, setBallotMode] = useState<'secret' | 'named'>('secret');
  const [closeMode, setCloseMode] = useState<'all_voted' | 'deadline' | 'manual'>('all_voted');
  const [deadline, setDeadline] = useState('');
  const [quorum, setQuorum] = useState('50');
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let alive = true;
    getSupabaseOrganizationId(companyId)
      .then(id => { if (alive) setOrganizationId(id); })
      .catch(reason => { if (alive) setError((reason as Error).message || 'No se pudo vincular la organización con Supabase.'); });
    return () => { alive = false; };
  }, [companyId]);

  const loadPolls = useCallback(async () => {
    if (!organizationId || !decisionId) return;
    const { data, error: rpcError } = await supabase.rpc('side_26_list_decision_polls', {
      p_organization_id: organizationId,
      p_decision_id: decisionId,
    });
    if (rpcError) throw new Error(`No se pudieron consultar las votaciones: ${rpcError.message}`);
    setPolls(Array.isArray(data) ? data as Poll[] : []);
  }, [organizationId, decisionId]);

  useEffect(() => {
    if (!organizationId) return;
    loadPolls().catch(reason => setError((reason as Error).message));
  }, [organizationId, loadPolls]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); }
    catch (reason) { setError((reason as Error).message || 'No se pudo completar la operación.'); }
    finally { setBusy(false); }
  }

  async function createPoll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      const optionLabels = optionsText.split('\n').map(value => value.trim()).filter(Boolean);
      if (optionLabels.length < 2 || optionLabels.length > 6) throw new Error('Agrega entre 2 y 6 opciones.');
      if (new Set(optionLabels.map(value => value.toLocaleLowerCase())).size !== optionLabels.length) throw new Error('No repitas nombres de opciones.');
      if (closeMode === 'deadline' && !deadline) throw new Error('Indica la fecha y hora límite de la votación.');
      const closesAt = closeMode === 'deadline' ? new Date(deadline).toISOString() : null;
      const { error: rpcError } = await supabase.rpc('side_26_create_decision_poll', {
        p_organization_id: organizationId,
        p_decision_id: decisionId,
        p_title: title.trim(),
        p_description: description.trim(),
        p_options: optionLabels,
        p_voting_rule: votingRule,
        p_ballot_mode: ballotMode,
        p_close_mode: closeMode,
        p_closes_at: closesAt,
        p_quorum_percent: Number(quorum),
      });
      if (rpcError) throw new Error(rpcError.message);
      setNotice('Votación publicada. Se guardó la lista de participantes elegibles.');
      await loadPolls();
    });
  }

  async function castVote(poll: Poll, option: PollOption) {
    await run(async () => {
      const { error: rpcError } = await supabase.rpc('side_26_cast_decision_vote', { p_poll_id: poll.id, p_option_id: option.id });
      if (rpcError) throw new Error(rpcError.message);
      setNotice('Tu voto quedó registrado. No se puede modificar después de enviarlo.');
      await loadPolls();
    });
  }

  async function addComment(poll: Poll) {
    await run(async () => {
      const value = String(comments[poll.id] || '').trim();
      if (value.length < 3) throw new Error('El comentario debe tener al menos 3 caracteres.');
      const { error: rpcError } = await supabase.rpc('side_26_add_decision_poll_comment', { p_poll_id: poll.id, p_comment: value });
      if (rpcError) throw new Error(rpcError.message);
      setComments(current => ({ ...current, [poll.id]: '' }));
      setNotice('Comentario agregado a la conversación de la decisión.');
      await loadPolls();
    });
  }

  async function closePoll(poll: Poll) {
    if (!window.confirm('¿Cerrar esta votación ahora? Los votos recibidos se conservarán y se calculará el resultado.')) return;
    await run(async () => {
      const { error: rpcError } = await supabase.rpc('side_26_close_decision_poll', { p_poll_id: poll.id });
      if (rpcError) throw new Error(rpcError.message);
      setNotice('Votación cerrada y resultado registrado.');
      await loadPolls();
    });
  }

  const openCount = polls.filter(poll => poll.status === 'open').length;

  return <section className="card decision-collab" aria-labelledby="decision-collab-title">
    <header className="decision-collab-head">
      <div><span className="decision-collab-kicker"><Users size={14}/> TRABAJO COLABORATIVO</span><h3 id="decision-collab-title"><Vote size={20}/> Votación directa del equipo</h3><p>La propuesta se comparte con los miembros activos de la organización. Cada persona elegible puede votar una sola vez.</p></div>
      <button type="button" className="secondary small" onClick={() => void run(loadPolls)} disabled={busy || !organizationId}><RefreshCw size={14}/> Actualizar</button>
    </header>
    <div className="decision-collab-note"><ShieldCheck size={16}/><span>Los votos se registran en Supabase, separados de la copia local del expediente. La lista de participantes se fija al abrir la votación. Los votos secretos no muestran la identidad de quien eligió cada opción.</span></div>
    {!organizationId && <p className="muted">Vinculando esta empresa con su espacio seguro de Supabase…</p>}
    {organizationId && <form className="decision-collab-form" onSubmit={createPoll}>
      <div className="decision-collab-form-title"><b>Crear una votación para este expediente</b><span>{openCount} abierta(s) · {polls.length} total(es)</span></div>
      <label>Título de la votación<input required minLength={3} maxLength={160} value={title} onChange={event => setTitle(event.target.value)}/></label>
      <label>Contexto para los participantes<textarea maxLength={1200} rows={2} value={description} onChange={event => setDescription(event.target.value)} placeholder="Explica qué se debe decidir y qué deben considerar…"/></label>
      <label>Opciones (una por línea)<textarea required rows={Math.min(6, Math.max(2, optionsText.split('\n').length))} value={optionsText} onChange={event => setOptionsText(event.target.value)} placeholder="Alternativa A\nAlternativa B"/></label>
      <div className="decision-collab-fields">
        <label>Regla de decisión<select value={votingRule} onChange={event => setVotingRule(event.target.value as typeof votingRule)}><option value="simple_majority">Mayoría simple</option><option value="absolute_majority">Mayoría absoluta</option><option value="unanimous">Unanimidad</option></select></label>
        <label>Tipo de voto<select value={ballotMode} onChange={event => setBallotMode(event.target.value as typeof ballotMode)}><option value="secret">Secreto</option><option value="named">Nominal (se identifica al votar)</option></select></label>
        <label>Cierre<select value={closeMode} onChange={event => setCloseMode(event.target.value as typeof closeMode)}><option value="all_voted">Cuando todos hayan votado</option><option value="deadline">En fecha y hora límite</option><option value="manual">Cierre manual por responsable</option></select></label>
        {closeMode === 'deadline' && <label>Fecha y hora límite<input type="datetime-local" required value={deadline} onChange={event => setDeadline(event.target.value)}/></label>}
        <label>Quórum mínimo (%)<input type="number" min="0" max="100" step="1" value={quorum} onChange={event => setQuorum(event.target.value)}/></label>
      </div>
      <p className="decision-collab-hint">Participantes: todos los miembros activos de esta organización al momento de publicar. Si hay empate o no se alcanza la mayoría, SIDE no declara una opción ganadora.</p>
      <button type="submit" disabled={busy || !organizationId || title.trim().length < 3 || optionsText.split('\n').filter(line => line.trim()).length < 2 || Number(quorum) < 0 || Number(quorum) > 100}>Publicar votación</button>
    </form>}
    {polls.map(poll => <article className="decision-collab-poll" key={poll.id}>
      <div className="decision-collab-poll-head"><div><span className={`decision-collab-status ${poll.status}`}>{poll.status === 'open' ? 'Abierta' : poll.status === 'closed' ? 'Cerrada' : 'Cancelada'}</span><h4>{poll.title}</h4><p>{poll.description}</p></div><div className="decision-collab-poll-meta"><b>{poll.votes_count}/{poll.eligible_count}</b><span>votos emitidos</span><small>{poll.quorum_percent}% de quórum</small></div></div>
      <div className="decision-collab-meta"><span><Users size={13}/> {poll.eligible_count} participantes elegibles</span><span><CalendarClock size={13}/> {poll.close_mode === 'deadline' ? dateLabel(poll.closes_at) : poll.close_mode === 'all_voted' ? 'Cierra al votar todos' : 'Cierre manual'}</span><span>{ruleLabels[poll.voting_rule]}</span><span>{poll.ballot_mode === 'secret' ? 'Voto secreto' : 'Voto nominal'}</span></div>
      {poll.status === 'open' && poll.is_eligible && !poll.has_voted && <div className="decision-collab-vote"><b>Emite tu voto</b><div className="decision-collab-options">{poll.options.map(option => <button type="button" key={option.id} disabled={busy} onClick={() => void castVote(poll, option)}>{option.label}</button>)}</div></div>}
      {poll.status === 'open' && !poll.is_eligible && <p className="decision-collab-voted">No formas parte del padrón inicial de esta votación; puedes consultar el avance, pero no emitir un voto.</p>}
      {poll.status === 'open' && poll.is_eligible && poll.has_voted && <p className="decision-collab-voted"><CheckCircle2 size={15}/> Tu voto ya está registrado. Espera el cierre para conocer el resultado.</p>}
      {poll.status === 'open' && poll.can_close && <div className="decision-collab-close"><button type="button" className="secondary small" disabled={busy} onClick={() => void closePoll(poll)}>Cerrar votación y calcular resultado</button></div>}
      {poll.status === 'closed' && poll.result && <div className="decision-collab-result"><b>{outcomeLabels[poll.result.outcome] || poll.result.outcome_label || 'Resultado'}</b>{poll.result.winner_label && <strong>Opción seleccionada: {poll.result.winner_label}</strong>}{poll.result.winner_label && onUseWinner && <button type="button" className="secondary small" onClick={() => onUseWinner(poll.result!.winner_label!)}>Pasar la opción ganadora a planificación</button>}<span>Participación: {poll.result.votes_cast}/{poll.result.eligible_count} ({poll.result.participation_percent} %)</span><div className="decision-collab-results">{poll.result.options?.map(option => <div key={option.option_id}><span>{option.label}</span><b>{option.votes} ({option.percent} %)</b></div>)}</div>{poll.result.named_votes?.length ? <details><summary>Ver votos nominales</summary>{poll.result.named_votes.map((vote,index)=><p key={`${vote.voter_email}-${index}`}>{vote.voter_email}: {vote.option_label}</p>)}</details> : poll.ballot_mode === 'secret' ? <small>El voto secreto no revela quién seleccionó cada opción.</small> : null}{poll.result.outcome === 'tie' && <small>Para una segunda vuelta, crea una nueva votación con las opciones empatadas.</small>}</div>}
      <div className="decision-collab-comments"><b><MessageSquare size={15}/> Comentarios del equipo ({poll.comments.length})</b>{poll.comments.map(comment => <div className="decision-collab-comment" key={comment.id}><span>{comment.author_email} · {dateLabel(comment.created_at)}</span><p>{comment.comment_text}</p></div>)}{poll.status === 'open' && poll.is_eligible && <div className="decision-collab-comment-form"><textarea rows={2} maxLength={1000} value={comments[poll.id] || ''} onChange={event => setComments(current => ({ ...current, [poll.id]: event.target.value }))} placeholder="Aporta contexto o una observación para el equipo…"/><button type="button" className="secondary small" disabled={busy || (comments[poll.id] || '').trim().length < 3} onClick={() => void addComment(poll)}>Publicar comentario</button></div>}</div>
    </article>)}
    {organizationId && !polls.length && <p className="muted decision-collab-empty">Todavía no hay votaciones para este expediente. Puedes abrir la primera con las opciones anteriores.</p>}
    {notice && <p className="notice" role="status">{notice}</p>}{error && <p className="notice error-notice" role="alert">{error}</p>}
  </section>;
}
