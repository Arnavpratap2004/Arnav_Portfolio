/** Reconcile native video playback with visibility and access preferences.
 * The existing moon-walk movie/poster and section composition are unchanged. */
export function syncBackdrop(video, {visible, hidden, still, save, ready}, onFailed) {
  if (!visible || hidden || still || save || !ready) { if (!video.paused) video.pause(); return 'poster'; }
  if (!video.paused) return 'running';
  try { Promise.resolve(video.play()).catch(onFailed); } catch { onFailed(); }
  return 'requested';
}
