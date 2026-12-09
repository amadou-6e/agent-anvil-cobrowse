/** Owner-authored feedback, bounded to the lifetime of the sharing grant. */
class FeedbackHistory {
  /** Start an empty store without disk persistence or automatic recording. */
  constructor() { this.sequence = 0; this.items = []; this.generation = 0; }

  /** Save a note with selection-time context; never retain editable values or HTML. */
  add(selection, note, context) {
    if (typeof note !== 'string' || !note.trim() || note.length > 4000) throw new Error('invalid_text');
    const { events, ...state } = context;
    const item = { sequence: ++this.sequence, time: new Date().toISOString(),
      note: note.trim(), ...selection, context: state, eventSequences: events.map(event => event.sequence) };
    this.items.push(item);
    // Bound aggregate image data below the transport limit while retaining useful notes.
    let bytes = this.items.reduce((size, note) => size + (note.image?.data.length || 0), 0);
    for (const note of this.items) {
      if (bytes <= 8 * 1024 * 1024) break;
      if (note.image) { bytes -= note.image.data.length; delete note.image; note.imageStatus = 'evicted'; }
    }
    if (this.items.length > 20) this.items.shift();
    return item;
  }

  /** Incremental, non-acknowledging reads preserve feedback for every connected agent. */
  list(after = 0, history = { events: [] }) {
    if (!Number.isSafeInteger(after) || after < 0) throw new Error('invalid_event_reference');
    return { latestSequence: this.sequence,
      historyGap: after < this.sequence && after + 1 < (this.items[0]?.sequence ?? this.sequence + 1),
      feedback: this.items.filter(item => item.sequence > after).map(({ eventSequences, context, ...item }) => {
        const events = history.events.filter(event => eventSequences.includes(event.sequence));
        return { ...item, context: { ...context, historyGap: context.historyGap || events.length < eventSequences.length, events } };
      }) };
  }

  /** Delete notes on owner request or revocation. */
  clear() { this.items = []; this.generation++; }
}

/** Install a temporary owner selection overlay in the existing isolated world. */
function selectFeedback(binding, remove = false) {
  const key = '__cobrowse_feedback_cleanup__';
  globalThis[key]?.();
  if (remove) return;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:auto;cursor:crosshair';
  const root = host.attachShadow({ mode: 'closed' });
  const hint = document.createElement('div');
  hint.textContent = 'CoBrowse feedback: click an element, or right-drag to select an area. Esc cancels.';
  hint.style.cssText = 'position:absolute;bottom:60px;left:16px;padding:12px;background:#202124;color:white;border-radius:8px;font:14px system-ui';
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;box-sizing:border-box;border:2px solid #8b5cf6;background:#8b5cf622;display:none;pointer-events:none';
  root.append(hint, box);
  document.documentElement.append(host);
  const targetAt = event => {
    const toolbar = document.getElementById('__cobrowse_toolbar__')?.getBoundingClientRect();
    if (toolbar && event.clientX >= toolbar.left && event.clientX < toolbar.right &&
      event.clientY >= toolbar.top && event.clientY < toolbar.bottom) return undefined;
    return document.elementsFromPoint(event.clientX, event.clientY).find(element => element !== host &&
      !element.closest('#__cobrowse_sharing_frame__,#__cobrowse_toolbar__,#__cobrowse_login_progress__'));
  };
  let drag;
  let completion;
  const point = event => ({
    x: Math.max(0, Math.min(innerWidth, event.clientX)),
    y: Math.max(0, document.getElementById('__cobrowse_toolbar__')?.getBoundingClientRect().bottom || 0,
      Math.min(innerHeight, event.clientY)),
  });
  const area = event => {
    const end = point(event);
    return { x: Math.min(drag.x, end.x), y: Math.min(drag.y, end.y),
      width: Math.abs(end.x - drag.x), height: Math.abs(end.y - drag.y) };
  };
  const draw = rect => Object.assign(box.style, { display: 'block', left: rect.x + 'px', top: rect.y + 'px', width: rect.width + 'px', height: rect.height + 'px' });
  const move = event => {
    if (!event.isTrusted || completion) return;
    if (drag) {
      if (event.pointerId === drag.pointerId) {
        if (!(event.buttons & 2)) { drag = undefined; box.style.display = 'none'; }
        else draw(area(event));
      }
      return;
    }
    const rect = targetAt(event)?.getBoundingClientRect();
    if (rect) draw(rect);
    else box.style.display = 'none';
  };
  const stop = event => { if (event.isTrusted) { event.preventDefault(); event.stopImmediatePropagation(); } };
  const submit = selection => {
    globalThis[key]();
    globalThis[binding](JSON.stringify({ kind: 'feedback_selected', selection: {
      origin: location.origin, title: document.title.slice(0, 160), ...selection } }));
  };
  const down = event => {
    if (!event.isTrusted) return;
    stop(event);
    if (event.button !== 2 || drag || completion || !targetAt(event)) return;
    drag = { ...point(event), pointerId: event.pointerId };
    host.setPointerCapture(event.pointerId);
    draw(area(event));
  };
  const up = event => {
    if (!event.isTrusted) return;
    stop(event);
    if (event.button !== 2 || !drag || event.pointerId !== drag.pointerId) return;
    const rect = area(event);
    drag = undefined;
    if (rect.width < 4 || rect.height < 4) { box.style.display = 'none'; return; }
    // Consume the release's compatibility/context-menu events before removing the overlay.
    completion = setTimeout(() => submit({ kind: 'area', rect }), 0);
  };
  const cancelDrag = event => {
    if (!event.isTrusted || !drag || event.pointerId !== drag.pointerId) return;
    stop(event); drag = undefined; box.style.display = 'none';
  };
  const click = event => {
    if (!event.isTrusted) return;
    stop(event);
    if (event.button !== 0 || drag || completion) return;
    const element = targetAt(event);
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const field = element.closest('input,textarea,select,[contenteditable]') || element.querySelector('input,textarea,select,[contenteditable]');
    const selection = { kind: 'element',
      element: { tag: element.tagName.toLowerCase(), label: field ? '[field]' : (element.getAttribute('aria-label') || element.textContent || '').trim().slice(0, 160) },
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } };
    submit(selection);
  };
  const keydown = event => {
    if (event.isTrusted && event.key === 'Escape') {
      stop(event); globalThis[key]();
      globalThis[binding](JSON.stringify({ kind: 'feedback_cancelled' }));
    }
  };
  const blocked = ['mousedown', 'mouseup', 'dblclick', 'contextmenu', 'auxclick'];
  for (const type of blocked) window.addEventListener(type, stop, true);
  window.addEventListener('click', click, true);
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointercancel', cancelDrag, true);
  window.addEventListener('lostpointercapture', cancelDrag, true);
  window.addEventListener('keydown', keydown, true);
  globalThis[key] = () => {
    clearTimeout(completion);
    for (const type of blocked) window.removeEventListener(type, stop, true);
    window.removeEventListener('click', click, true);
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointercancel', cancelDrag, true);
    window.removeEventListener('lostpointercapture', cancelDrag, true);
    window.removeEventListener('keydown', keydown, true);
    host.remove(); delete globalThis[key];
  };
}

module.exports = { FeedbackHistory, selectFeedback };
