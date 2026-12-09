/** Passive runtime-only metadata. No page content, addresses or raw errors are retained. */
const { performance } = require('node:perf_hooks');
const { inspectLoad } = require('./load-status');
const stages = new Set(['cdp_session', 'targets', 'target_match', 'attach', 'frame', 'enable', 'dispatch', 'readiness']);
const codes = new Set(['ok', 'pending', 'threw', 'timeout', 'none', 'ambiguous', 'rejected', 'not_committed',
  'initial', 'removed', 'not_removed_within', 'late_removed', 'acknowledged', 'superseded', 'reuse', 'close_new', 'dropped']);
const kinds = new Set(['open_seen', 'state_seen', 'close_seen', 'dup_decision', 'close_intent', 'close_dispatched',
  'close_returned', 'close_observed', 'reload_intent', 'reload_dispatched', 'reload_result', 'reveal_intent',
  'reveal_result', 'reconcile_removed', 'track_skipped_closed', 'load_stage']);
const number = value => Number.isFinite(value) && value >= 0 ? Math.min(2147483647, Math.round(value)) : undefined;

/** Project fixed numeric/enumerated fields rather than redact arbitrary page-derived objects. */
function loadMetadata(value, withStages = true) {
  const result = {};
  if (stages.has(value?.stage)) result.stage = value.stage;
  if (codes.has(value?.stage_code)) result.stage_code = value.stage_code;
  for (const key of ['elapsed_ms', 'deadline_ms', 'target_matches']) {
    const safe = number(value?.[key]); if (safe !== undefined) result[key] = key === 'target_matches' ? Math.min(3, safe) : safe;
  }
  if (typeof value?.navigation_dispatched === 'boolean') result.navigation_dispatched = value.navigation_dispatched;
  if (['unknown', 'loading', 'loaded', 'failed'].includes(value?.state)) result.state = value.state;
  if (withStages && Array.isArray(value?.stages)) result.stages = value.stages.slice(0, 8).map(item => loadMetadata(item, false));
  return result;
}

/** Copy only the existing fixed responsiveness counters, never extra provider properties. */
function timingMetadata(value) {
  const result = { operations: {}, event_loop: {}, slow_operations: [] };
  const uptime = number(value?.uptime_ms); if (uptime !== undefined) result.uptime_ms = uptime;
  for (const name of ['refresh', 'persistence', 'open']) {
    const counter = value?.operations?.[name]; if (!counter) continue;
    const safe = {};
    for (const key of ['count', 'last_ms', 'max_ms']) { const n = number(counter[key]); if (n !== undefined) safe[key] = n; }
    if (typeof counter.last_succeeded === 'boolean') safe.last_succeeded = counter.last_succeeded;
    result.operations[name] = safe;
  }
  for (const key of ['max_ms', 'p99_ms']) { const n = number(value?.event_loop?.[key]); if (n !== undefined) result.event_loop[key] = n; }
  for (const sample of (Array.isArray(value?.slow_operations) ? value.slow_operations.slice(-16) : [])) {
    if (!['refresh', 'persistence', 'open'].includes(sample.operation)) continue;
    result.slow_operations.push({ operation: sample.operation, ms: number(sample.ms), at_ms: number(sample.at_ms) });
  }
  return result;
}

/** Observe existing operations only. Snapshot never starts CDP, focuses, reloads or closes. */
function createBrowserDiagnostics({ tabs, identity = () => ({}), responsiveness = () => ({}),
  clock = () => performance.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const started = clock(), ring = new Array(200), pending = new Map();
  let generations = new WeakMap(), loads = new WeakMap(), failures = new WeakMap(), late = new WeakMap();
  let generation = 0, sequence = 0, correlation = 0, disposed = false;
  const time = () => number(clock() - started) || 0;
  const tabGeneration = tab => {
    if (!tab || !['object', 'function'].includes(typeof tab)) return undefined;
    if (!generations.has(tab)) generations.set(tab, ++generation);
    return generations.get(tab);
  };
  const record = (kind, tab, fields = {}) => {
    if (disposed || !kinds.has(kind)) return;
    const event = { seq: ++sequence, t_ms: time(), kind, tab: tabGeneration(tab) };
    for (const key of ['corr', 'candidate']) { const safe = number(fields[key]); if (safe !== undefined) event[key] = safe; }
    if (codes.has(fields.code)) event.code = fields.code;
    if (stages.has(fields.stage)) event.stage = fields.stage;
    ring[(sequence - 1) % 200] = event;
    return event;
  };
  const settleClose = (entry, code) => {
    clearTimer(entry.timer); pending.delete(entry.corr);
    record('close_observed', entry.tab, { corr: entry.corr, code });
    if (code === 'not_removed_within') late.set(entry.tab, entry.corr);
  };
  return {
    record,
    generation: tabGeneration,
    /** Correlate existing close events; a late removal is evidence, not an automatic repair. */
    closed(tab) {
      record('close_seen', tab);
      for (const entry of [...pending.values()]) if (entry.tab === tab) settleClose(entry, 'removed');
      const corr = late.get(tab);
      if (corr !== undefined) { record('close_observed', tab, { corr, code: 'late_removed' }); late.delete(tab); }
    },
    /** Preserve the close promise's result/errors and do not wait for the observation timer. */
    close(tab, invoke) {
      const corr = ++correlation; record('close_intent', tab, { corr });
      if (!disposed) {
        if (pending.size >= 50) settleClose(pending.values().next().value, 'dropped');
        const entry = { corr, tab };
        pending.set(corr, entry);
        entry.timer = setTimer(() => settleClose(entry, tabs().includes(tab) ? 'not_removed_within' : 'removed'), 2000);
        entry.timer?.unref?.();
      }
      record('close_dispatched', tab, { corr });
      let result;
      try { result = invoke(); }
      catch (error) { record('close_returned', tab, { corr, code: 'threw' }); throw error; }
      return Promise.resolve(result).then(value => {
        record('close_returned', tab, { corr, code: 'acknowledged' });
        const entry = pending.get(corr);
        if (entry && !tabs().includes(tab)) settleClose(entry, 'removed');
        return value;
      }, error => { record('close_returned', tab, { corr, code: 'threw' }); throw error; });
    },
    /** Wrap load inspections that would already have happened; record only projected metadata. */
    async inspect(tab, timeout = 4000, destination, reload = false, authorized = () => true) {
      const corr = ++correlation;
      let dispatchRecorded = false;
      if (reload) record('reload_intent', tab, { corr });
      const result = await inspectLoad(tab, timeout, destination, reload, authorized, value => {
        if (disposed) return;
        const safe = loadMetadata(value); loads.set(tab, safe);
        record('load_stage', tab, { corr, code: safe.stage_code, stage: safe.stage });
        if (reload && value.navigation_dispatched && !dispatchRecorded) {
          dispatchRecorded = true; record('reload_dispatched', tab, { corr });
        }
      });
      if (!disposed) {
        const safe = loadMetadata(result); loads.set(tab, { ...safe, navigation_dispatched: result.navigation_dispatched });
        if (safe.stage_code !== 'ok') failures.set(tab, safe);
      }
      if (reload) record('reload_result', tab, { corr, code: result.stage_code, stage: result.stage });
      return result;
    },
    revealStarted(tab) { const corr = ++correlation; record('reveal_intent', tab, { corr }); return corr; },
    revealFinished(tab, corr, succeeded) { record('reveal_result', tab, { corr, code: succeeded ? 'ok' : 'rejected' }); },
    /** Authenticated transport owns access. Only saved metadata and current object membership are read. */
    snapshot(after = 0) {
      if (!Number.isSafeInteger(after) || after < 0) throw new Error('invalid_browser_request');
      const current = disposed ? [] : tabs(), events = [];
      const oldest = Math.max(1, sequence - 199);
      for (let seq = Math.max(oldest, after + 1); seq <= sequence; seq++) events.push({ ...ring[(seq - 1) % 200] });
      const records = current.slice(0, 50).map(tab => {
        const bound = identity(tab) || {}, record = { tab: tabGeneration(tab), in_native_list: true,
          bound_editor_present: bound.bound_editor_present === true };
        if (typeof bound.tab_id === 'string' && /^[0-9a-f-]{36}$/.test(bound.tab_id)) record.tab_id = bound.tab_id;
        if (Number.isInteger(bound.editor_group_column) && bound.editor_group_column >= 1 && bound.editor_group_column <= 9) record.editor_group_column = bound.editor_group_column;
        if (loads.has(tab)) record.last_load = structuredClone(loads.get(tab));
        if (failures.has(tab)) record.last_stage_failure = structuredClone(failures.get(tab));
        return record;
      });
      const result = { version: 1, generated_at_ms: time(), latest_sequence: sequence,
        history_gap: after < oldest - 1, disposed, responsiveness: disposed ? {} : timingMetadata(responsiveness()),
        tabs: records, lifecycle: events, truncated: { tabs_omitted: Math.max(0, current.length - records.length),
          lifecycle_dropped: Math.max(0, oldest - 1 - after), byte_limit: false } };
      // Fixed event/tab caps keep this loop bounded; trim old events first.
      while (Buffer.byteLength(JSON.stringify(result)) > 60000 && (events.length || records.length)) {
        result.truncated.byte_limit = true;
        if (events.length) { events.shift(); result.truncated.lifecycle_dropped++; }
        else { records.pop(); result.truncated.tabs_omitted++; }
      }
      return result;
    },
    dispose() {
      disposed = true;
      for (const entry of pending.values()) clearTimer(entry.timer);
      pending.clear(); ring.fill(undefined); sequence = 0;
      generations = new WeakMap(); loads = new WeakMap(); failures = new WeakMap(); late = new WeakMap();
    },
  };
}
module.exports = { createBrowserDiagnostics, loadMetadata };
