// Game Master "Habits" tab: switch habits on and off, pause them until a date, change weekly
// targets, and set holidays. Saved per boy as player.plan (see habitList in the engine).
import { useState } from 'preact/hooks';
import * as D from '../../engine/dates.js';
import * as E from '../../engine/engine.js';
import { HABITS } from '../../content/habits.js';
import { KIDS } from '../../content/family.js';
import { StatIcon } from '../../ui/components.jsx';

const KID_NAMES = { kaelen: 'Kaelen', xavier: 'Xavier' };
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

function freqText(h, target) {
  const f = h.freq;
  if (f.type === 'daily') return 'Every day';
  if (f.type === 'days') return f.days.map((d) => SHORT_DAYS[d]).join(' and ');
  if (f.type === 'roster') return 'Every second night (Bix roster)';
  return `${target} ${target === 1 ? 'time' : 'times'} a week${f.days ? ` (${f.days.map((d) => SHORT_DAYS[d]).join(', ')})` : ''}`;
}

export function HabitsPage({ players, actions, run, busy }) {
  const [pid, setPid] = useState(KIDS[0]);
  const [both, setBoth] = useState(true);
  const [open, setOpen] = useState(null);
  const [hol, setHol] = useState({ label: '', from: '', to: '' });
  const p = players[pid];
  if (!p) return <p className="panel muted">{KID_NAMES[pid]} hasn't started yet.</p>;
  const today = D.today();
  const targets = both ? KIDS.filter((id) => players[id]) : [pid];
  const who = both ? 'both boys' : KID_NAMES[pid];
  const save = (fn) => run(() => actions.updatePlan(targets, fn), `Saved for ${who}`);
  const setHabit = (id, patch) => save((plan) => {
    const cur = { ...(plan.habits[id] || {}) };
    for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === '') delete cur[k]; else cur[k] = v; }
    plan.habits[id] = cur;
    return plan;
  });
  const holidays = (p.plan?.holidays || []).filter((x) => x.to >= D.addDays(today, -7));
  const nowHol = E.inHoliday(p, today);
  const canAdd = hol.from && hol.to && hol.from <= hol.to;

  const row = (h) => {
    const s = p.plan?.habits?.[h.id] || {};
    const on = E.habitOn(p, h);
    const target = s.target || h.freq.target;
    const waiting = on && s.startOn && s.startOn > today;
    const differs = both && KIDS.some((id) => players[id] && (E.habitOn(players[id], h) !== on || (players[id].plan?.habits?.[h.id]?.startOn || '') !== (s.startOn || '') || (players[id].plan?.habits?.[h.id]?.target || h.freq.target) !== target));
    const status = !on ? 'Off' : waiting ? `Paused until ${short(s.startOn)}` : freqText(h, target);
    return (
      <div key={h.id} className="panel stack" style={{ gap: 10, opacity: on ? 1 : 0.75 }}>
        <div className="row" style={{ gap: 10 }}>
          <StatIcon stat={h.stat} size={26} />
          <div className="grow">
            <p style={{ fontWeight: 700 }}>{h.name}{h.sub && h.id !== 'feedBix' ? <span className="muted" style={{ fontWeight: 400 }}> ({h.sub})</span> : null}</p>
            <p className="muted" style={{ fontSize: 14 }}>{status}{h.kind === 'approved' && on ? ` · +${h.coins} koins when approved` : ''}{differs ? ' · different for each boy' : ''}</p>
          </div>
          <label className="switch" aria-label={`${h.name} ${on ? 'on' : 'off'}`}>
            <input type="checkbox" role="switch" checked={on} disabled={busy} onChange={() => setHabit(h.id, { on: !on })} />
          </label>
        </div>
        {on && (open === h.id ? (
          <div className="stack" style={{ gap: 10, borderTop: '2px dashed var(--line)', paddingTop: 10 }}>
            <div className="row wrap" style={{ gap: 10, alignItems: 'flex-end' }}>
              <label className="field" style={{ flex: '1 1 160px' }}>Pause until (starts again on)
                <input type="date" value={s.startOn || ''} min={today} disabled={busy} onChange={(e) => setHabit(h.id, { startOn: e.currentTarget.value || undefined })} />
              </label>
              {s.startOn && <button type="button" className="btn small" disabled={busy} onClick={() => setHabit(h.id, { startOn: undefined })}>Start now</button>}
            </div>
            {h.freq.type === 'weekly' && (
              <div className="row" style={{ gap: 10 }}>
                <span className="grow" style={{ fontWeight: 700 }}>Times a week</span>
                <button type="button" className="iconbtn" aria-label="Fewer" disabled={busy || target <= 1} onClick={() => setHabit(h.id, { target: target - 1 })}>−</button>
                <strong style={{ minWidth: 24, textAlign: 'center', fontSize: 20 }}>{target}</strong>
                <button type="button" className="iconbtn" aria-label="More" disabled={busy || target >= 7} onClick={() => setHabit(h.id, { target: target + 1 })}>+</button>
              </div>
            )}
            <button type="button" className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(null)}>Done</button>
          </div>
        ) : (
          <button type="button" className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(h.id)}>{h.freq.type === 'weekly' ? 'Pause or change times a week' : 'Pause until a date'}</button>
        ))}
      </div>
    );
  };

  return (
    <>
      <section className="card tight stack">
        <div className="row wrap" style={{ justifyContent: 'space-between' }}>
          <h2 className="display" style={{ fontSize: 24 }}>Habits</h2>
          <div className="seg" role="group" aria-label="Which boy">
            {KIDS.map((id) => <button key={id} type="button" aria-pressed={pid === id} style={pid === id ? { background: 'var(--sun)' } : undefined} onClick={() => setPid(id)}>{KID_NAMES[id]}</button>)}
          </div>
        </div>
        <label className="row panel" style={{ minHeight: 52 }}>
          <input type="checkbox" checked={both} onChange={(e) => setBoth(e.currentTarget.checked)} style={{ width: 24, height: 24 }} />
          <span>Change both boys at once</span>
        </label>
        <p className="muted" style={{ fontSize: 14 }}>Showing {KID_NAMES[pid]}'s settings. Changes save straight away{both ? ' for both boys' : ` for ${KID_NAMES[pid]} only`}. A habit that's off or paused is never asked about and can't be missed.</p>
        {nowHol && <p className="panel" style={{ background: 'var(--leaf-soft)' }}>{KID_NAMES[pid]} is on holiday ({nowHol.label}) until {short(nowHol.to)}, so nothing below is due right now.</p>}
      </section>

      <section className="card tight stack">
        <h2 className="kicker">Daytime habits</h2>
        {HABITS.filter((h) => h.when === 'today').map(row)}
        <h2 className="kicker">Evening jobs (ticked next day)</h2>
        {HABITS.filter((h) => h.when === 'lastNight').map(row)}
      </section>

      <section className="card tight stack">
        <h2 className="display" style={{ fontSize: 24 }}>Holidays</h2>
        <p className="muted" style={{ fontSize: 14 }}>On holiday no jobs or habits are due and nothing can be missed. Streaks wait, stats don't fade and there's no Sunday check-up roll. Reading still earns koins, they still get a daily choice card, and they can do a Food Adventure every day.</p>
        {holidays.length ? holidays.map((x) => (
          <div key={x.from + x.to} className="row panel">
            <div className="grow"><p style={{ fontWeight: 700 }}>{x.label}</p><p className="muted" style={{ fontSize: 14 }}>{short(x.from)} to {short(x.to)}{x.from <= today && today <= x.to ? ' · on now' : x.to < today ? ' · finished' : ''}</p></div>
            <button type="button" className="btn small" disabled={busy} onClick={() => save((plan) => { plan.holidays = plan.holidays.filter((y) => !(y.from === x.from && y.to === x.to)); return plan; })}>Remove</button>
          </div>
        )) : <p className="panel muted">No holidays set.</p>}
        <div className="panel stack" style={{ gap: 8 }}>
          <p style={{ fontWeight: 700 }}>Add a holiday</p>
          <label className="field">Name<input type="text" maxLength={30} value={hol.label} placeholder="Like Camping trip" onInput={(e) => setHol({ ...hol, label: e.currentTarget.value })} /></label>
          <div className="cols2">
            <label className="field">First day<input type="date" value={hol.from} onChange={(e) => setHol({ ...hol, from: e.currentTarget.value, to: hol.to && hol.to < e.currentTarget.value ? e.currentTarget.value : hol.to })} /></label>
            <label className="field">Last day<input type="date" value={hol.to} min={hol.from || undefined} onChange={(e) => setHol({ ...hol, to: e.currentTarget.value })} /></label>
          </div>
          <button type="button" className="btn primary small" style={{ alignSelf: 'flex-start' }} disabled={busy || !canAdd} onClick={async () => { await save((plan) => { plan.holidays.push({ from: hol.from, to: hol.to, label: hol.label.trim() || 'Holiday' }); return plan; }); setHol({ label: '', from: '', to: '' }); }}>Add holiday{both ? ' for both' : ''}</button>
        </div>
      </section>
    </>
  );
}
