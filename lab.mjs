import {limits, pockets, replayDozens, shadowDecision} from './motor106.mjs';

export const VERSION = 'E V1.1.0 LAB';
export const INITIAL_BANK = 600;
export const TARGET = 5;
export const groupRules = mode => ({warmup: pockets(mode).length, start: 10, floor: mode === 'US' ? 3 : 2});

function ledger() {
  return {net: 0, exposure: 0, bets: 0, hits: 0, exhaustions: 0,
    peak: 0, minimum: 0, maxDrawdown: 0, capitalRequired: 0};
}

function settle(account, bet, delta, hit, exhausted = false) {
  account.capitalRequired = Math.max(account.capitalRequired, bet.exposure - account.net);
  account.net += delta;
  account.exposure += bet.exposure;
  account.bets += 1;
  account.hits += Number(hit);
  account.exhaustions += Number(exhausted);
  account.peak = Math.max(account.peak, account.net);
  account.minimum = Math.min(account.minimum, account.net);
  account.maxDrawdown = Math.max(account.maxDrawdown, account.peak - account.net);
}

export function replayLab(hist, mode, {neuralActive = false, capital = INITIAL_BANK, playDozens = true} = {}) {
  if (mode !== 'US' && mode !== 'EU') throw Error('Tipo de rueda inválido.');
  if (capital !== null && (!Number.isSafeInteger(capital) || capital < 0)) throw Error('Caja inválida.');
  const numbers = pockets(mode);
  const lastSeen = new Map(numbers.map(number => [number, 0]));
  if (hist.some(number => !lastSeen.has(number))) throw Error('Historial incompatible con la rueda.');

  const rules = groupRules(mode);
  const base = playDozens ? replayDozens(hist, mode, limits, neuralActive ? shadowDecision : undefined) : null;
  const summaries = {dozen: ledger(), ausentes: ledger(), combined: ledger()};
  const rows = [];
  let group = [];
  let started = false;
  let losses = 0;
  let cycles = 0;
  let stopped = null;
  let conflicts = 0;
  let shadowHits = 0;

  function propose(observed, dozen) {
    let additions = [];
    if (observed >= rules.warmup && (!started || group.length === rules.floor)) {
      const ranked = numbers.filter(number => started || observed - lastSeen.get(number) >= rules.warmup)
        .sort((a, b) => lastSeen.get(a) - lastSeen.get(b));
      if (started || ranked.length > rules.floor) {
        additions = ranked.filter(number => !group.includes(number)).slice(0, rules.start - group.length);
        group = [...group, ...additions];
        started = true;
        cycles += 1;
      }
    }
    const unit = group.length ? Math.ceil((losses + TARGET) / (36 - group.length)) : 0;
    const candidate = unit ? {nums: [...group], unit, exposure: unit * group.length} : null;
    const requested = dozen || candidate;
    const family = dozen ? 'dozen' : candidate ? 'ausentes' : null;
    const cash = capital === null ? null : capital + summaries.combined.net;
    const insufficient = !stopped && requested && cash !== null && requested.exposure > cash
      ? {spin: observed + 1, family, exposure: requested.exposure, cash, deficit: requested.exposure - cash} : null;
    const blocked = stopped ?? insufficient;
    const activeFamily = blocked ? null : family;
    const bet = blocked ? null : requested;
    const stakes = Object.fromEntries((bet?.nums ?? []).map(number => [number, bet.unit]));
    return {family: activeFamily, requested: {dozen, ausentes: candidate}, stakes, cash, blocked, insufficient,
      proposals: {dozen: activeFamily === 'dozen' ? dozen : null, ausentes: activeFamily === 'ausentes' ? candidate : null},
      ausentes: {observed, nums: [...group], losses, cycles, additions, floor: rules.floor}};
  }

  for (let i = 0; i < hist.length; i++) {
    const original = base?.rows[i];
    const before = propose(i, original?.bets[0] ?? null);
    stopped ??= before.insufficient;
    const {dozen, ausentes} = before.proposals;
    const actual = hist[i];
    const groupMatch = group.includes(actual);
    const shadowHit = Boolean(dozen && groupMatch);
    const hitDozen = dozen?.nums.includes(actual) ?? false;
    const hitAusentes = Boolean(ausentes && groupMatch);
    const exhaustion = Boolean(dozen && original.closed.some(closed => closed.outcome === 'Venció'));
    const deltaDozen = dozen ? original.delta : 0;
    const deltaAusentes = ausentes ? (hitAusentes ? 36 * ausentes.unit : 0) - ausentes.exposure : 0;
    const delta = {dozen: deltaDozen, ausentes: deltaAusentes, combined: deltaDozen + deltaAusentes};

    if (dozen) settle(summaries.dozen, dozen, deltaDozen, hitDozen, exhaustion);
    if (ausentes) {
      settle(summaries.ausentes, ausentes, deltaAusentes, hitAusentes);
      losses = hitAusentes ? 0 : losses + ausentes.exposure;
    }
    const bet = dozen || ausentes;
    if (bet) settle(summaries.combined, bet, delta.combined, hitDozen || hitAusentes, exhaustion);
    if (dozen && before.requested.ausentes) conflicts += 1;
    if (shadowHit) shadowHits += 1;
    if (groupMatch) group = group.filter(number => number !== actual);
    lastSeen.set(actual, i + 1);
    rows.push({spin: i + 1, actual, family: before.family, requested: before.requested, proposals: before.proposals,
      stakes: before.stakes, delta, lossesAfter: losses, ausentes: before.ausentes, shadowHit,
      hits: {dozen: hitDozen, ausentes: hitAusentes}, exhausted: {dozen: exhaustion},
      balances: {dozen: summaries.dozen.net, ausentes: summaries.ausentes.net, combined: summaries.combined.net},
      cashAfter: capital === null ? null : capital + summaries.combined.net, stopped, ...(original?.photo && {photo: original.photo})});
  }

  const pending = propose(hist.length, base?.bets[0] ?? null);
  return {base, rows, pending, summaries, rules, conflicts, shadowHits, stopped};
}
