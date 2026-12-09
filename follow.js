/** Bounded, ephemeral click history; screenshots are evidence, never proof of intent. */
class ClickHistory {
  /** Own a capture function and limits without starting recording. */
  constructor(capture, { limit = 20, bytes = 24 * 1024 * 1024, onChanged = () => {} } = {}) {
    this.capture = capture;this.onChanged=onChanged;
    this.limit = limit;
    this.bytes = bytes;
    this.events = [];
    this.sequence = 0;
    this.generation = 0;
    this.active = false;
    this.pending = 0;
    this.chain = Promise.resolve();
  }

  /** Pause without deleting already captured evidence. */
  pause() { this.active = false; this.generation++; }

  /** Delete retained evidence and cancel pending capture publication. */
  clear() { this.pause(); this.events = []; }

  /** Publish only metadata; image retrieval is deliberately separate and bounded. */
  list(after = 0) {
    return { recording: this.active, latestSequence: this.sequence,
      oldestSequence: this.events[0]?.sequence ?? this.sequence + 1,
      historyGap: after < this.sequence && after + 1 < (this.events[0]?.sequence ?? this.sequence + 1),
      events: this.events.filter(event => event.sequence > after).map(({ image, ...event }) => event) };
  }

  /** Record delivered clicks best-effort, with explicit gaps when capture cannot keep up. */
  record(metadata) {
    if (!this.active) return;
    const event = { ...metadata, sequence: ++this.sequence, receivedAt: new Date().toISOString(), status: 'pending' };
    this.events.push(event);this.onChanged();
    this.trim();
    if (this.pending >= 3) { event.status = 'capture_skipped_busy'; return; }
    this.pending++;
    const generation = this.generation;
    this.chain = this.chain.then(async () => {
      if (!this.active || generation !== this.generation) { event.status = 'capture_cancelled'; return; }
      await new Promise(resolve => setTimeout(resolve, 250));
      if (!this.active || generation !== this.generation) { event.status = 'capture_cancelled'; return; }
      try {
        const image = await this.capture(event);
        if (!this.active || generation !== this.generation) { event.status = 'capture_cancelled'; return; }
        event.image = image;
        event.capturedAt = new Date().toISOString();
        event.status = 'captured';
        event.laterClicksBeforeCapture = this.sequence - event.sequence;
      } catch (_) { event.status = 'capture_unavailable'; }
      this.trim();
    }).finally(() => { this.pending--;this.onChanged(); });
  }

  /** Evict oldest complete records until both count and image budgets hold. */
  trim() {
    const size = () => this.events.reduce((sum, event) => sum + (event.image?.data.length || 0), 0);
    while (this.events.length > this.limit || size() > this.bytes) this.events.shift();
  }
}

/** Install one fixed click listener; never collect input values or key events. */
function followClicks(origin, binding, enabled) {
  const key = '__cobrowse_follow_cleanup__';
  globalThis[key]?.();
  if (!enabled || !['http:', 'https:'].includes(location.protocol)) return;
  const listener = event => {
    if (!event.isTrusted || !['http:', 'https:'].includes(location.protocol)) return;
    const eventPath = event.composedPath();
    if (eventPath.some(item => item instanceof Element && ['__cobrowse_toolbar__', '__cobrowse_sharing_frame__'].includes(item.id))) return;
    const node = eventPath.find(item => item instanceof Element);
    if (!node) return;
    const target = node.closest('button,a,input,textarea,select,[role="button"]') || node;
    const protectedField = target.matches('input,textarea,[contenteditable]');
    globalThis[binding](JSON.stringify({
      time: new Date().toISOString(), origin: location.origin,
      tag: target.tagName.toLowerCase(), type: target.getAttribute('type') || '',
      label: protectedField ? '[field]' : (target.getAttribute('aria-label') || target.textContent || '').trim().slice(0, 160),
      x: Math.round(event.clientX), y: Math.round(event.clientY), button: event.button, devicePixelRatio,
    }));
  };
  document.addEventListener('click', listener, true);
  globalThis[key] = () => { document.removeEventListener('click', listener, true); delete globalThis[key]; };
}

module.exports = { ClickHistory, followClicks };
