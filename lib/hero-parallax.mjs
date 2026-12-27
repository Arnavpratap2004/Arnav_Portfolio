// Preserve the hero's authored 0…1000px parallax curves, but use the
// document's actual native scroll position. On fast orientation + anchor
// returns, Framer's shared scroll observation could briefly keep the old
// maximum translation at scrollY=0, clipping the compact title. This
// subscription is event-driven, coalesced, and idle outside the range.
export function bindHeroScroll(win, publish) {
  const doc = win.document;
  let previous = null, frame = null, disposed = false;
  const value = () => Number.isFinite(win.scrollY) ? Math.max(0, Math.min(1000, win.scrollY)) : 0;
  const stopFrame = () => {
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
  };
  const sync = () => {
    if (disposed) return;
    const next = value();
    if (next !== previous) { previous = next; publish(next); }
  };
  const update = () => {
    if (disposed || doc.hidden) return;
    const next = value();
    // A return to the original top is authoritative immediately, including
    // the resize/anchor race that previously obscured the first line.
    if (next === 0) { stopFrame(); sync(); return; }
    if (next === previous || frame !== null) return;
    frame = win.requestAnimationFrame(() => { frame = null; sync(); });
  };
  const refresh = () => { stopFrame(); if (!doc.hidden) sync(); };
  win.addEventListener('scroll', update, { passive: true });
  win.addEventListener('resize', refresh, { passive: true });
  win.addEventListener('pageshow', refresh);
  doc.addEventListener('visibilitychange', refresh);
  sync();
  return () => {
    disposed = true;
    stopFrame();
    win.removeEventListener('scroll', update);
    win.removeEventListener('resize', refresh);
    win.removeEventListener('pageshow', refresh);
    doc.removeEventListener('visibilitychange', refresh);
  };
}
