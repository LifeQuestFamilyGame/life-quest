import { describe, it, expect } from 'vitest';
import * as E from '../src/engine/engine.js';
import * as R from '../src/engine/rules.js';
import * as D from '../src/engine/dates.js';
import { FAMILY_PLAYERS } from '../src/content/family.js';

const KAELEN = FAMILY_PLAYERS[0];
const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };

function weekDocs(days) { return Object.fromEntries(Object.entries(days)); }

describe('levels', () => {
  it('maps XP to levels and chapters', () => {
    expect(R.levelInfo(0)).toMatchObject({ level: 1, chapter: 1, weeklyCap: 600 });
    expect(R.levelInfo(350)).toMatchObject({ level: 2 });
    expect(R.levelInfo(3499)).toMatchObject({ level: 10, chapter: 1 });
    expect(R.levelInfo(3500)).toMatchObject({ level: 11, chapter: 2, weeklyCap: 700 });
  });
  it('classifies rolls', () => {
    expect(R.band(2)).toBe('disaster');
    expect(R.band(5)).toBe('setback');
    expect(R.band(8)).toBe('normal');
    expect(R.band(11)).toBe('good');
    expect(R.band(12)).toBe('lucky');
  });
});

describe('dates', () => {
  it('finds Monday and Sunday', () => {
    expect(D.weekStart('2026-11-04')).toBe('2026-11-02');
    expect(D.weekStart('2026-11-08')).toBe('2026-11-02');
    expect(D.weekEnd('2026-11-02')).toBe('2026-11-08');
    expect(D.weekday('2026-11-08')).toBe(0);
  });
});

describe('check-in', () => {
  it('pays XP now and sends approved habits to parents', () => {
    const p = E.newPlayer(KAELEN, '2026-11-02');
    const date = '2026-11-02'; // Monday: tennis day
    const due = E.dueToday(p, date, {});
    expect(due.map((x) => x.h.id)).toEqual(['teethAm', 'piano', 'homework', 'reading', 'tennis', 'bike', 'brushBix']);
    const answers = Object.fromEntries(due.map((x) => [x.h.id, 'done']));
    const { player, report } = E.applyCheckin({ player: p, date, todayDoc: null, prevDoc: null, weekDays: {}, answers });
    expect(report.claims.map((c) => c.habitId)).toEqual(['piano', 'homework', 'reading', 'tennis', 'bike', 'brushBix']);
    expect(report.xp).toBe(5 + 15 + 15 + 10 + 15 + 15 + 10);
    expect(player.wallet).toBe(0);
    expect(player.stats.health).toBe(41);
  });

  it('turns a "not today" into a miss when the weekly target can no longer be reached', () => {
    const p = E.newPlayer(KAELEN, '2026-11-02');
    const date = '2026-11-07'; // Saturday, piano 0 of 5 done
    const due = E.dueToday(p, date, {});
    const piano = due.find((x) => x.h.id === 'piano');
    expect(piano.prog.mustToday).toBe(true);
    const { report } = E.applyCheckin({ player: p, date, todayDoc: null, prevDoc: null, weekDays: {}, answers: { piano: 'skip' } });
    expect(report.missed.map((h) => h.id)).toContain('piano');
  });

  it('shows feeding Bix only on his turn', () => {
    const k = E.newPlayer(KAELEN, '2026-11-01');
    const x = E.newPlayer(FAMILY_PLAYERS[1], '2026-11-01');
    const kHas = E.dueLastNight(k, '2026-11-02', null).some((i) => i.h.id === 'feedBix');
    const xHas = E.dueLastNight(x, '2026-11-02', null).some((i) => i.h.id === 'feedBix');
    expect(kHas).not.toBe(xHas);
  });
});

describe('rolls', () => {
  it('Habit Roll: everything done gets +1 and the safety net', () => {
    const p = E.newPlayer(KAELEN, '2026-11-02');
    const report = { date: '2026-11-02', done: [{ id: 'teethAm', stat: 'health', events: 'teeth', name: 'Brush teeth' }], missed: [] };
    const { result } = E.habitRoll(p, report, seq([0]), [1, 1]);
    expect(result.total).toBe(3);
    expect(result.band).toBe('setback');
    expect(result.note).toBeTruthy();
    expect(result.statDelta).toBe(0);
  });

  it('Story roll: right choice on the spelling test', () => {
    const p = E.newPlayer(KAELEN, '2026-11-02');
    const { player, result } = E.makeChoice({ player: p, date: '2026-11-02', cardId: '1.10', key: 'B', forced: [4, 4] });
    expect(result.roll.total).toBe(9);
    expect(result.roll.band).toBe('good');
    expect(result.text).toBe('18 out of 20 and a stamp in your book.');
    expect(player.week.pendingSunday).toBe(15);
    expect(result.xp).toBe(35);
    expect(player.stats.brains).toBe(42);
    expect(player.seeds.length).toBe(1);
  });

  it('Story roll: tempting choice can go badly and adds a risk token', () => {
    const p = E.newPlayer(KAELEN, '2026-11-02');
    const { player, result } = E.makeChoice({ player: p, date: '2026-11-02', cardId: '1.27', key: 'A', forced: [1, 1] });
    expect(result.coinsNow).toBe(10);
    expect(result.roll.band).toBe('disaster');
    expect(result.cost).toBe(200);
    expect(player.risk.money).toBe(1);
    expect(player.wallet).toBe(10 - 200);
  });

  it('Door cards stay locked until the stat is high enough', () => {
    const p = E.newPlayer(KAELEN, '2026-11-02');
    const card = E.CARD_BY_ID['1.08'];
    expect(E.optionLocked(p, card, card.options.find((o) => o.key === 'B'))).toBe(true);
  });

  it('Door cards are only dealt once the stat is high enough', () => {
    const p = E.newPlayer(KAELEN, '2026-11-02');
    for (let i = 0; i < 200; i++) expect(E.CARD_BY_ID[E.drawCard(p, '2026-11-02').cardId].kind).not.toBe('door');
    p.stats.health = 60;
    expect(E.drawCard(p, '2026-11-02').cardId).toBe('1.08');
    const skip = E.makeChoice({ player: p, date: '2026-11-02', cardId: '1.08', key: 'A', forced: [3, 4] }).player;
    expect(E.CARD_BY_ID[E.drawCard(skip, '2026-11-03').cardId].kind).not.toBe('door');
    expect(E.drawCard(skip, '2026-11-09').cardId).toBe('1.08');
    const go = E.makeChoice({ player: p, date: '2026-11-02', cardId: '1.08', key: 'B', forced: [3, 4] }).player;
    expect(E.CARD_BY_ID[E.drawCard(go, '2026-11-20').cardId].id).not.toBe('1.08');
  });

  it('The dojo card unlocks martial arts, or comes back next week', () => {
    const p = E.newPlayer(KAELEN, '2026-11-02');
    const yes = E.makeChoice({ player: p, date: '2026-11-02', cardId: '1.09', key: 'B', forced: [3, 4] });
    expect(yes.player.unlocked.martial).toBe(true);
    expect(yes.player.badges).toContain('White Belt');
    expect(yes.result.xp).toBeGreaterThanOrEqual(50);
    const no = E.makeChoice({ player: E.queueCard(p, '1.09', '2026-11-02'), date: '2026-11-02', cardId: '1.09', key: 'A', forced: [3, 4] });
    expect(no.player.deck.queue).toEqual([{ cardId: '1.09', due: '2026-11-09', bonusXp: 30 }]);
    expect(no.player.risk.health).toBe(0);
  });
});

describe('fairer cracks (12 Nov 2026)', () => {
  it('caps cracks at -2 on a roll and heals one per good choice', () => {
    expect(R.riskMod(5)).toBe(-2);
    const p = E.newPlayer(KAELEN, '2026-11-02');
    p.risk.heart = 3;
    expect(E.goodChoice(p, 'heart', '2026-11-02')).toBe(true);
    expect(p.risk.heart).toBe(2);
  });
  it('applies the re-score once, as changes on top of whatever the player has now', () => {
    const p = E.newPlayer(KAELEN, '2026-11-01');
    Object.assign(p.stats, { health: 30, brains: 19, heart: 25 });
    Object.assign(p.risk, { health: 6, heart: 5, brains: 2 });
    p.wallet = 157;
    const once = E.applyFixes(p, '2026-11-13');
    expect(once.applied).toEqual(['rescore-2026-11-12']);
    expect(once.player.stats).toMatchObject({ health: 35, brains: 39, heart: 48, money: 40 });
    expect(once.player.risk).toMatchObject({ health: 2, heart: 3, brains: 0 });
    expect(once.player.wallet).toBe(207);
    expect(once.player.messages[0].text).toMatch(/fairer/);
    const twice = E.applyFixes(once.player, '2026-11-13');
    expect(twice.applied).toEqual([]);
    expect(twice.player.stats).toEqual(once.player.stats);
    expect(E.applyFixes(E.newPlayer(KAELEN, '2026-11-20'), '2026-11-20').applied).toEqual([]);
  });
});

describe('parent bonus', () => {
  it('can add XP, koins, a stat and a badge', () => {
    const p = E.newPlayer(KAELEN, '2026-11-01');
    const r = E.giveBonus(p, { xp: 60, coins: 50, stat: 'health', badge: 'Survival Scout', note: 'Survival training', by: 'Dad', date: '2026-11-12' });
    expect(r.player.xp).toBe(60);
    expect(r.player.wallet).toBe(50);
    expect(r.player.stats.health).toBe(42);
    expect(r.player.badges).toContain('Survival Scout');
    expect(r.player.messages[0].text).toBe('Dad: Survival training +60 XP, +50 koins, +2 Health, and the Survival Scout badge');
  });
});

describe('a perfect week', () => {
  it('earns roughly the designed koins and hits the cap', () => {
    let p = E.newPlayer(KAELEN, '2026-11-02');
    const days = {};
    const rng = seq([0.5, 0.2, 0.7, 0.9, 0.1, 0.4]);
    let xpByDay = [];
    for (let i = 0; i < 7; i++) {
      const date = D.addDays('2026-11-02', i);
      const before = p.xp;
      const due = [...E.dueToday(p, date, days), ...E.dueLastNight(p, date, days[D.addDays(date, -1)])];
      const answers = Object.fromEntries(due.map((x) => [x.h.id, 'done']));
      const ci = E.applyCheckin({ player: p, date, todayDoc: days[date], prevDoc: days[D.addDays(date, -1)], weekDays: days, answers });
      p = ci.player; days[date] = ci.todayDoc; days[D.addDays(date, -1)] = ci.prevDoc;
      for (const c of ci.report.claims) p = E.approveClaim(p, c, { by: 'Dad', date }).player;
      p = E.habitRoll(p, ci.report, rng, [3, 4]).player;
      if (D.isSunday(date)) {
        p = E.payday({ player: p, date }).player;
        p = E.deposit(p, Math.ceil(p.week.earned * 0.25), date).player;
        const cu = E.checkup({ player: p, date, weekDays: days, rng, forcedRolls: [[3, 4], [3, 4], [3, 4], [3, 4]] });
        console.log('week summary', cu.result.summary.earned, 'over cap', cu.result.summary.overCap, cu.result.rolls.map((r) => r.band));
        expect(cu.result.summary.earned).toBeLessThanOrEqual(600);
        p = cu.player;
      } else {
        const card = E.drawCard(p, date, rng);
        const c = E.CARD_BY_ID[card.cardId];
        const key = E.optionLocked(p, c, c.options.find((o) => o.key === 'B')) ? 'A' : 'B';
        p = E.makeChoice({ player: p, date, cardId: card.cardId, key, forced: [3, 4] }).player;
      }
      p = E.completeSession(p, date).player;
      xpByDay.push(p.xp - before);
    }
    const avg = xpByDay.reduce((a, b) => a + b, 0) / 7;
    expect(avg).toBeGreaterThan(80);
    expect(avg).toBeLessThan(140);
    expect(p.streak.count).toBe(7);
    expect(p.streak.shields).toBe(1);
    expect(p.week.start).toBe('2026-11-09');
  });
});

describe('New Year 2027: habit plans, holidays and comeback quests', () => {
  // A boy as he stands on 1 Jan 2027, after the New Year fix.
  const newYear = () => {
    const p = E.newPlayer(KAELEN, '2026-11-01');
    p.stats.brains = 0; p.risk.brains = 6;
    p.lastGood = { health: '2026-12-31', brains: '2026-12-20', money: '2026-12-31', heart: '2026-12-31' };
    p.lastFade = { ...p.lastGood };
    p.fixes = ['rescore-2026-11-12']; // the real players already had this one
    return E.applyFixes(p, '2027-01-01').player;
  };

  it('applies the New Year fix once: Brains cracks cleared, plan and Bali holiday set, quest started', () => {
    const p = newYear();
    expect(p.fixes).toContain('new-year-2027');
    expect(p.risk.brains).toBe(0);
    expect(p.plan.holidays).toEqual([{ from: '2027-01-03', to: '2027-01-14', label: 'Bali' }]);
    expect(p.quests.brains).toMatchObject({ progress: 0, need: 5 });
    expect(E.applyFixes(p, '2027-01-02').applied).toEqual([]);
  });

  it('leaves homework, tennis and swimming out until their dates, and counts music and reading', () => {
    const p = newYear();
    const ids = (date) => E.dueToday(p, date, {}).map((x) => x.h.id);
    expect(ids('2027-01-01')).toEqual(['teethAm', 'piano', 'reading', 'bike', 'brushBix']);
    // First Monday of February: homework and swimming are back, tennis stays off.
    expect(ids('2027-02-01')).toEqual(['teethAm', 'piano', 'homework', 'reading', 'swimming', 'bike', 'brushBix']);
    const reading = E.habitList(p).find((h) => h.id === 'reading');
    expect(reading).toMatchObject({ kind: 'approved', coins: 10 });
  });

  it('on holiday offers only reading, which can be skipped without a miss, and no evening jobs', () => {
    const p = newYear();
    const date = '2027-01-05';
    const due = E.dueToday(p, date, {});
    expect(due.map((x) => x.h.id)).toEqual(['reading']);
    expect(due[0].optional).toBe(true);
    expect(E.dueLastNight(p, date, null)).toEqual([]);
    const { report, player } = E.applyCheckin({ player: p, date, todayDoc: null, prevDoc: null, weekDays: {}, answers: { reading: 'skip' } });
    expect(report.missed).toEqual([]);
    expect(player.risk).toEqual(p.risk);
    expect(E.habitRoll(player, report, Math.random).result).toBeNull();
  });

  it('holiday reading pays koins on approval and fills the Brains comeback quest', () => {
    let p = newYear();
    for (let i = 0; i < 5; i++) {
      const date = D.addDays('2027-01-04', i);
      const ci = E.applyCheckin({ player: p, date, todayDoc: null, prevDoc: null, weekDays: {}, answers: { reading: 'done' } });
      expect(ci.report.claims.map((c) => c.habitId)).toEqual(['reading']);
      p = ci.player;
    }
    expect(p.badges).toContain('Brains Comeback');
    expect(p.stats.brains).toBeGreaterThanOrEqual(15); // +1 a day and +10 for the quest
    expect(p.quests.brains).toMatchObject({ progress: 0 }); // still under 30, so a new quest starts
  });

  it('only counts one quest day per day', () => {
    let p = newYear();
    const date = '2027-01-15';
    p = E.applyCheckin({ player: p, date, todayDoc: null, prevDoc: null, weekDays: {}, answers: { piano: 'done', reading: 'done' } }).player;
    expect(p.quests.brains.progress).toBe(1);
  });

  it('freezes the streak over holiday days they skip, without using shields', () => {
    let p = newYear();
    p.streak = { count: 46, best: 46, last: '2027-01-02', shields: 0, paused: false };
    const r = E.completeSession(p, '2027-01-15');
    expect(r.events.reset).toBe(false);
    expect(r.player.streak.count).toBe(47);
  });

  it('does not fade stats during the holiday', () => {
    const p = newYear();
    p.stats.health = 80; p.lastGood.health = '2027-01-02'; p.lastFade.health = '2027-01-02';
    const health = (date) => E.applyFade(p, date).filter((f) => f.stat === 'health');
    expect(health('2027-01-14')).toEqual([]);
    expect(health('2027-01-17')).toEqual([{ stat: 'health', by: 1 }]);
  });

  it('skips check-up rolls on a holiday Sunday but still pays interest', () => {
    const p = newYear();
    p.week = { ...p.week, start: '2027-01-04' };
    p.bank = 1000;
    const cu = E.checkup({ player: p, date: '2027-01-10', weekDays: {}, rng: Math.random });
    expect(cu.result.holiday).toBe(true);
    expect(cu.result.rolls).toEqual([]);
    expect(cu.result.interest).toBe(20);
  });

  it('shrinks weekly targets in a week cut short by the holiday', () => {
    const p = newYear();
    const piano = E.habitList(p).find((h) => h.id === 'piano');
    expect(E.weeklyTarget(p, piano, '2027-01-15')).toBe(2); // Fri-Sun only: 5 x 3/7
    expect(E.weeklyTarget(p, piano, '2027-01-18')).toBe(5);
    const due = E.dueToday(p, '2027-01-16', {}).find((x) => x.h.id === 'piano');
    expect(due.prog).toMatchObject({ target: 2, needed: 2, daysLeft: 2, mustToday: true });
  });

  it('allows a Food Adventure every day on holiday and once a week otherwise', () => {
    let p = newYear();
    p = E.foodClaim(p, { food: 'Nasi goreng', rating: 'Yum', date: '2027-01-05' }).player;
    expect(E.foodUsed(p, '2027-01-05')).toBe(true);
    expect(E.foodUsed(p, '2027-01-06')).toBe(false);
    p = E.foodClaim(p, { food: 'Sate', rating: 'Yum', date: '2027-01-06' }).player;
    p = E.foodClaim(p, { food: 'Kiwi', rating: 'Okay', date: '2027-01-19' }).player;
    expect(() => E.foodClaim(p, { food: 'Fig', rating: 'Okay', date: '2027-01-21' })).toThrow();
  });

  it('saves plans from the Habits page with sensible limits', () => {
    const p0 = newYear();
    const p = E.setPlan(p0, { habits: { ...p0.plan.habits, climbing: { on: true, target: 12 }, teethAm: { target: 3 }, nope: { on: true } }, holidays: [{ from: '2027-04-10', to: '2027-04-01' }, { from: '2027-04-05', to: '2027-04-12', label: 'Easter' }] });
    expect(p.plan.habits.climbing).toEqual({ on: true, target: 7 });
    expect(p.plan.habits.teethAm).toBeUndefined();
    expect(p.plan.habits.nope).toBeUndefined();
    expect(p.plan.holidays).toEqual([{ from: '2027-04-05', to: '2027-04-12', label: 'Easter' }]);
    expect(E.dueToday(p, '2027-01-01', {}).map((x) => x.h.id)).toContain('climbing');
    expect(E.dueToday(p, '2027-01-01', {}).map((x) => x.h.id)).not.toContain('homework');
  });
});
