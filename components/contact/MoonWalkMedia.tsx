"use client";

import { useReducedMotion } from "framer-motion";
import { syncBackdrop } from "@/lib/backdrop-playback.mjs";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

interface MoonWalkMediaProps {
  isInView: boolean;
}

/** Network Information is optional. Some implementations expose the values
 * but don't dispatch a usable change event. Never infer Save-Data from absence. */
type NetworkInformation = {
  saveData?: boolean;
  effectiveType?: string;
  addEventListener?: EventTarget["addEventListener"];
  removeEventListener?: EventTarget["removeEventListener"];
};
const MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const WIDTH_QUERY = "(max-width: 767px)";
const WEBP_POSTER = "/moon-walk/moon-walk-poster.webp";
const JPEG_POSTER = "/moon-walk/moon-walk-poster.jpg";
const VIDEO_PATH = "/moon-walk/moon-walk-1080.mp4";

function networkInformation() {
  return typeof navigator === "undefined" ? undefined :
    (navigator as Navigator & { connection?: NetworkInformation }).connection;
}

function shouldSkipVideo(): boolean {
  if (typeof window === "undefined" || window.matchMedia(WIDTH_QUERY).matches) return true;
  const connection = networkInformation();
  return Boolean(connection?.saveData || connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g");
}

/** On an explicit disallow, don't leave a paused video with an active source.
 * Removing src and loading the now-empty element cancels its old resource
 * selection. The independent poster remains visible throughout. */
function releaseVideoSource(video: HTMLVideoElement | null) {
  if (!video) return;
  try { if (!video.paused) video.pause(); } catch { /* Decorative playback is optional. */ }
  try {
    if (video.hasAttribute("src")) {
      video.removeAttribute("src");
      video.load();
    }
  } catch { /* React will still unmount the unavailable video. */ }
}

export function MoonWalkMedia({ isInView }: MoonWalkMediaProps) {
  const shouldReduceMotion = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [posterSrc, setPosterSrc] = useState(WEBP_POSTER);

  useEffect(() => {
    const motion = window.matchMedia(MOTION_QUERY);
    const width = window.matchMedia(WIDTH_QUERY);
    const connection = networkInformation();
    let disposed = false;
    let attachTimer: number | null = null;
    let policyTimer: number | null = null;

    const cancelAttach = () => {
      if (attachTimer !== null) window.clearTimeout(attachTimer);
      attachTimer = null;
    };
    const stopPolicyChecks = () => {
      if (policyTimer !== null) window.clearInterval(policyTimer);
      policyTimer = null;
    };
    const permitted = () => !videoError && !shouldReduceMotion && !motion.matches && !shouldSkipVideo();
    const canAttach = () => !disposed && isInView && !document.hidden && permitted();

    const refresh = () => {
      if (disposed) return;
      const visible = isInView && !document.hidden;
      // A changing readable connection can fail to emit events. Recheck only
      // while Contact is actually visible, and stop entirely with a video error.
      if (visible && !width.matches && !motion.matches && !shouldReduceMotion && networkInformation() && !videoError) {
        if (policyTimer === null) policyTimer = window.setInterval(refresh, 2000);
      } else stopPolicyChecks();

      if (!permitted()) {
        cancelAttach();
        if (videoEnabled || videoRef.current) {
          releaseVideoSource(videoRef.current);
          setVideoEnabled(false);
          setVideoReady(false);
        }
        return;
      }
      if (!visible) {
        cancelAttach();
        // Abort a still-pending attachment; already-mounted ordinary desktop
        // videos are paused by the playback effect, so their valid buffer can
        // be reused when the visitor returns from another section/tab.
        if (!videoEnabled) setVideoEnabled(false);
        return;
      }
      if (videoEnabled) {
        // A render may have suppressed a source during a change that did not
        // emit an event. Don't strand the attachment latch if policy is now OK.
        if (!videoRef.current) setVideoEnabled(false);
        return;
      }
      if (attachTimer !== null) return;

      attachTimer = window.setTimeout(() => {
        attachTimer = null;
        // Width, document visibility, motion and network are fresh reads,
        // not the values captured 180ms before the timer fired.
        if (canAttach()) setVideoEnabled(true);
        else refresh();
      }, 180);
    };

    motion.addEventListener("change", refresh);
    width.addEventListener("change", refresh);
    connection?.addEventListener?.("change", refresh);
    document.addEventListener("visibilitychange", refresh);
    refresh();

    return () => {
      disposed = true;
      cancelAttach();
      stopPolicyChecks();
      motion.removeEventListener("change", refresh);
      width.removeEventListener("change", refresh);
      connection?.removeEventListener?.("change", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [isInView, shouldReduceMotion, videoEnabled, videoError]);

  useEffect(() => {
    const video = videoRef.current;
    if (!videoEnabled || !video) return;

    let active = true;
    const motion = window.matchMedia(MOTION_QUERY);
    const width = window.matchMedia(WIDTH_QUERY);
    const sync = () => syncBackdrop(video, {
      visible: isInView, hidden: document.hidden, still: motion.matches,
      save: shouldSkipVideo(), ready: video.readyState >= 2 && !videoError,
    }, () => { if (active && isInView && !document.hidden) setVideoReady(false); });
    sync();
    video.addEventListener("canplay", sync);
    document.addEventListener("visibilitychange", sync);
    width.addEventListener("change", sync);
    motion.addEventListener("change", sync);
    return () => {
      active = false;
      video.removeEventListener("canplay", sync);
      document.removeEventListener("visibilitychange", sync);
      width.removeEventListener("change", sync);
      motion.removeEventListener("change", sync);
      if (motion.matches || shouldReduceMotion || shouldSkipVideo() || videoError) releaseVideoSource(video);
      else if (!video.paused) video.pause();
    };
  }, [isInView, videoEnabled, videoError, shouldReduceMotion]);
  // A fresh width/network read also closes the small React render/commit
  // window between a timer requesting attachment and a preference change.
  const renderVideo = videoEnabled && !shouldReduceMotion && !videoError && !shouldSkipVideo();
  const showMovie = renderVideo && videoReady;


  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
      <Image
        src={posterSrc}
        onError={() => { if (posterSrc === WEBP_POSTER) setPosterSrc(JPEG_POSTER); }}
        alt=""
        fill
        sizes="100vw"
        // PERF: This section premounts during idle — fetch/decode the full-screen poster then,
        // not as a decode burst when the user scrolls into Contact.
        loading="eager"
        className="object-cover"
        style={{ objectPosition: "center center", opacity: showMovie ? 0.08 : 1, transform: "scale(1.01)" }}
      />

      {renderVideo && (
        <video
          ref={videoRef}
          muted
          loop
          playsInline
          preload="metadata"
          // The independent WebP stage already displays the original first
          // frame. Keep opacity zero until playing; no duplicate JPEG request.
          src={VIDEO_PATH}
          onPlaying={event => {
            if (!isInView || document.hidden || shouldReduceMotion ||
                window.matchMedia(MOTION_QUERY).matches || shouldSkipVideo()) {
              event.currentTarget.pause();
              setVideoReady(false);
            } else setVideoReady(true);
          }}
          onPause={() => setVideoReady(false)}
          onError={event => {
            // Removing an intentionally disallowed source must not latch an
            // error that prevents an otherwise healthy policy recovery.
            if (event.currentTarget.hasAttribute("src")) {
              releaseVideoSource(event.currentTarget);
              setVideoError(true);
              setVideoReady(false);
            }
          }}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out"
          style={{ objectPosition: "center center", opacity: showMovie ? 1 : 0, transform: "scale(1.01)" }}
        />
      )}

      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,12,26,0.40)_0%,rgba(4,12,26,0.25)_50%,rgba(4,12,26,0.50)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(196,216,232,0.14),transparent_30%),linear-gradient(90deg,rgba(4,12,26,0.54)_0%,rgba(4,12,26,0.18)_38%,rgba(4,12,26,0.16)_58%,rgba(4,12,26,0.48)_100%)]" />
    </div>
  );
}
