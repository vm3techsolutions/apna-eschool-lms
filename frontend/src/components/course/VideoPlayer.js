"use client";
// Video lesson with reliable progress tracking for <video> files, YouTube and Vimeo embeds.
// Only continuous playback is reported as watched segments; seeks start a new segment. Segments are queued in
// localStorage until the server acknowledges them, so refreshes, network drops and expired sessions lose nothing.
import { useEffect, useRef, useState } from "react";
import { Loader2, AlertTriangle, RefreshCw } from "lucide-react";
import { cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtTime } from "@/lib/curriculumDoc";

const SPEEDS = [0.5, 1, 1.25, 1.5, 2];
const lsKey = (id) => `aes-progress-queue:${id}`;

function useTracker({ resourceId, enabled, onSaved, onAuthError }) {
  const s = useRef(null);
  if (!s.current || s.current.id !== resourceId) {
    let pending = [];
    try { pending = JSON.parse(localStorage.getItem(lsKey(resourceId)) || "[]"); } catch { pending = []; }
    s.current = { id: resourceId, segStart: null, lastT: null, pending, pos: 0, dur: 0, dirty: pending.length > 0, inflight: false, again: false };
  }
  const persist = () => { try { const st = s.current; st.pending.length ? localStorage.setItem(lsKey(st.id), JSON.stringify(st.pending.slice(-500))) : localStorage.removeItem(lsKey(st.id)); } catch { /* storage full/blocked */ } };
  const cut = () => { const st = s.current; if (st.segStart != null && st.lastT > st.segStart + 0.2) st.pending.push([+st.segStart.toFixed(1), +st.lastT.toFixed(1)]); if (st.segStart != null) st.segStart = st.lastT; persist(); };
  const tick = (t, dur, playing, rate = 1) => {
    const st = s.current;
    if (!Number.isFinite(t)) return;
    st.pos = t; if (dur && Number.isFinite(dur)) st.dur = dur; st.dirty = true;
    if (!playing) { cut(); st.segStart = null; return; }
    if (st.segStart == null) { st.segStart = t; st.lastT = t; return; }
    const dt = t - st.lastT;
    if (dt < -0.5 || dt > 3 * Math.max(1, rate) + 1.5) { cut(); st.segStart = t; st.lastT = t; return; } // seek or stall jump
    st.lastT = Math.max(st.lastT, t);
  };
  const flush = async ({ ended = false, beacon = false } = {}) => {
    const st = s.current;
    if (!enabled) return;
    cut();
    if (!st.dirty && !st.pending.length && !ended) return;
    const body = { resourceId: st.id, positionSec: Math.round(st.pos), durationSec: st.dur ? Math.round(st.dur) : null, segments: st.pending.slice(0, 500), ended, clientTs: Date.now() };
    if (beacon && navigator.sendBeacon) { navigator.sendBeacon("/api/student/progress", new Blob([JSON.stringify(body)], { type: "application/json" })); return; } // replay-safe: server merges ranges
    if (st.inflight) { st.again = true; return; }
    st.inflight = true; st.dirty = false;
    const sent = body.segments.length;
    try {
      const r = await api.post("/student/progress", body);
      st.pending.splice(0, sent); persist();
      onSaved?.(r);
    } catch (e) {
      st.dirty = true;
      if (e?.response?.status === 401) onAuthError?.();
    } finally {
      st.inflight = false;
      if (st.again) { st.again = false; flush(); }
    }
  };
  useEffect(() => {
    if (!enabled) return;
    const iv = setInterval(() => flush(), 10000);
    const hide = () => { if (document.visibilityState === "hidden") flush({ beacon: true }); };
    const leave = () => flush({ beacon: true });
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    window.addEventListener("online", () => flush());
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", leave); flush(); }; // flush on lesson change / navigation
  }, [resourceId, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return { tick, flush };
}

function loadScript(src, globalName) {
  if (typeof window === "undefined") return Promise.reject();
  if (window[globalName]) return Promise.resolve(window[globalName]);
  window.__aesScripts ||= {};
  if (!window.__aesScripts[src]) {
    window.__aesScripts[src] = new Promise((resolve, reject) => {
      if (globalName === "YT") { const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); }; }
      const el = document.createElement("script"); el.src = src; el.async = true;
      el.onload = () => { if (globalName !== "YT") resolve(window[globalName]); };
      el.onerror = () => reject(new Error("Player failed to load"));
      document.head.appendChild(el);
    });
  }
  return window.__aesScripts[src];
}

function EmbedPlayer({ embedUrl, startAt, tracker, title }) {
  const host = useRef(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    let poll; let player; let dead = false;
    const yt = /youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/.exec(embedUrl || "");
    const vimeo = /player\.vimeo\.com\/video\/(\d+)/.exec(embedUrl || "");
    if (yt) {
      loadScript("https://www.youtube.com/iframe_api", "YT").then((YT) => {
        if (dead) return;
        const div = document.createElement("div"); host.current.innerHTML = ""; host.current.appendChild(div);
        player = new YT.Player(div, {
          host: "https://www.youtube-nocookie.com", videoId: yt[1], width: "100%", height: "100%",
          playerVars: { start: Math.floor(startAt || 0), rel: 0, modestbranding: 1, playsinline: 1, origin: window.location.origin },
          events: {
            onReady: () => { poll = setInterval(() => { try { tracker.tick(player.getCurrentTime(), player.getDuration(), player.getPlayerState() === 1, player.getPlaybackRate()); } catch { /* player gone */ } }, 500); },
            onStateChange: (e) => { if (e.data === 2) tracker.flush(); if (e.data === 0) { tracker.tick(player.getDuration(), player.getDuration(), false); tracker.flush({ ended: true }); } },
            onError: () => setErr("This video can't be played right now."),
          },
        });
      }).catch(() => setErr("The video player could not load. Check your connection."));
    } else if (vimeo) {
      loadScript("https://player.vimeo.com/api/player.js", "Vimeo").then((Vimeo) => {
        if (dead) return;
        host.current.innerHTML = `<iframe src="${embedUrl}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen style="width:100%;height:100%;border:0" title="video"></iframe>`;
        player = new Vimeo.Player(host.current.querySelector("iframe"));
        player.ready().then(() => { if (startAt) player.setCurrentTime(startAt).catch(() => {}); });
        poll = setInterval(() => { Promise.all([player.getCurrentTime(), player.getDuration(), player.getPaused(), player.getPlaybackRate()]).then(([t, d, paused, rate]) => tracker.tick(t, d, !paused, rate)).catch(() => {}); }, 1000);
        player.on("pause", () => tracker.flush());
        player.on("ended", () => tracker.flush({ ended: true }));
      }).catch(() => setErr("The video player could not load. Check your connection."));
    } else setErr("Unsupported video link.");
    return () => { dead = true; clearInterval(poll); try { player?.destroy?.(); } catch { /* noop */ } };
  }, [embedUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="aspect-video rounded-lg bg-white/5 flex items-center justify-center text-gray-300 text-sm gap-2" data-testid="video-error"><AlertTriangle className="w-5 h-5 text-amber-400" />{err}</div>;
  return <div ref={host} className="w-full aspect-video rounded-lg overflow-hidden bg-black" data-testid="course-player-embed" title={title} />;
}

// source: async () => ({ kind: "file"|"embed", url, embedUrl }); track=false for admin preview.
export default function VideoPlayer({ res, source, initial, track, threshold, onSaved, onAuthError }) {
  const ref = useRef(null);
  const [src, setSrc] = useState(null);
  const [err, setErr] = useState(null);
  const [speed, setSpeed] = useState(1);
  const [reload, setReload] = useState(0);
  const retried = useRef(false);
  const tracker = useTracker({ resourceId: res.id, enabled: track, onSaved, onAuthError });
  const resumeAt = initial?.positionSec && !(initial.completed && initial.durationSec && initial.positionSec >= initial.durationSec - 3) ? initial.positionSec : 0;

  useEffect(() => {
    let alive = true; setErr(null); setSrc(null); retried.current = false;
    source().then((s) => alive && setSrc(s)).catch((e) => alive && setErr(e?.response?.status === 403 ? "You don't have access to this lesson." : e?.response?.status === 401 ? "Your session has expired. Please sign in again." : e?.response?.data?.detail || "This video is unavailable right now."));
    return () => { alive = false; };
  }, [res.id, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="aspect-video rounded-lg bg-white/5 flex flex-col items-center justify-center text-gray-300 text-sm gap-3" data-testid="video-error"><AlertTriangle className="w-6 h-6 text-amber-400" /><p>{err}</p><button onClick={() => setReload((x) => x + 1)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-black text-xs font-medium" data-testid="video-retry"><RefreshCw className="w-3.5 h-3.5" />Retry</button></div>;
  if (!src) return <div className="aspect-video rounded-lg bg-white/5 flex items-center justify-center text-gray-400 gap-2" data-testid="video-loading"><Loader2 className="w-5 h-5 animate-spin" />Loading video…</div>;
  const footer = (
    <div className="flex flex-wrap items-center gap-2 mt-3" data-testid="speed-controls">
      {src.kind === "file" && <>
        <span className="text-xs text-gray-400">Speed</span>
        {SPEEDS.map((x) => <button key={x} onClick={() => { setSpeed(x); if (ref.current) ref.current.playbackRate = x; }} data-testid={`speed-${x}`} className={cx("text-xs px-2.5 py-1 rounded-md transition-colors", speed === x ? "bg-brand text-white" : "bg-white/10 text-gray-200 hover:bg-white/20")}>{x}×</button>)}
      </>}
      {track && <span className="text-xs text-gray-400 ml-auto" data-testid="video-threshold-hint">Completes after watching {threshold}%{resumeAt > 0 ? ` · resumed at ${fmtTime(resumeAt)}` : ""}</span>}
    </div>
  );
  if (src.kind === "embed") return <div><EmbedPlayer embedUrl={src.embedUrl} startAt={resumeAt} tracker={tracker} title={res.title} />{footer}</div>;
  return (
    <div>
      <video ref={ref} key={`${res.id}-${src.url}`} src={src.url} controls controlsList="nodownload" playsInline preload="metadata" className="w-full aspect-video rounded-lg bg-black" data-testid="course-player-video"
        onContextMenu={(e) => e.preventDefault()}
        onLoadedMetadata={(e) => { const v = e.currentTarget; if (resumeAt && resumeAt < v.duration - 2) v.currentTime = resumeAt; v.playbackRate = speed; tracker.tick(v.currentTime, v.duration, false); }}
        onTimeUpdate={(e) => { const v = e.currentTarget; tracker.tick(v.currentTime, v.duration, !v.paused && !v.seeking && v.readyState > 2, v.playbackRate); }}
        onSeeking={(e) => { const v = e.currentTarget; tracker.tick(v.currentTime, v.duration, false); }}
        onWaiting={(e) => { const v = e.currentTarget; tracker.tick(v.currentTime, v.duration, false); }}
        onPause={(e) => { const v = e.currentTarget; tracker.tick(v.currentTime, v.duration, false); tracker.flush(); }}
        onEnded={(e) => { const v = e.currentTarget; tracker.tick(v.duration, v.duration, true, v.playbackRate); tracker.tick(v.duration, v.duration, false); tracker.flush({ ended: true }); }}
        onError={() => { if (!retried.current) { retried.current = true; const at = ref.current?.currentTime || 0; source().then((s) => { setSrc(s); setTimeout(() => { if (ref.current) ref.current.currentTime = at; }, 300); }).catch(() => setErr("This video is unavailable right now.")); } else setErr("This video could not be played. Check your connection and retry."); }} />
      {footer}
    </div>
  );
}
