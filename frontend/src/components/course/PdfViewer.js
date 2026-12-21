"use client";
// PDF.js viewer: every page rendered crisply on canvas, lazy per page, zoom, page navigation, loading/error states.
import { useCallback, useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut, ChevronUp, ChevronDown, Download, Maximize2, RefreshCw, Loader2, AlertTriangle } from "lucide-react";
import { cx } from "@/components/ui";

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import("pdfjs-dist/build/pdf.min.mjs").then((m) => { m.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"; return m; });
  return pdfjsPromise;
}

function Page({ doc, num, scale, onVisible, root }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const [size, setSize] = useState(null);
  const [shown, setShown] = useState(num <= 2);
  useEffect(() => { doc.getPage(num).then((p) => { const v = p.getViewport({ scale: 1 }); setSize({ w: v.width, h: v.height }); }); }, [doc, num]);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { setShown(true); if (e.intersectionRatio > 0.4) onVisible(num); } }), { root: root.current, rootMargin: "600px 0px", threshold: [0, 0.4] });
    io.observe(el);
    return () => io.disconnect();
  }, [num, onVisible, root]);
  useEffect(() => {
    if (!shown || !size) return;
    let task; let cancelled = false;
    doc.getPage(num).then((p) => {
      if (cancelled) return;
      const ratio = window.devicePixelRatio || 1;
      const v = p.getViewport({ scale: scale * ratio });
      const c = canvas.current; if (!c) return;
      c.width = Math.floor(v.width); c.height = Math.floor(v.height);
      task = p.render({ canvasContext: c.getContext("2d"), viewport: v });
      task.promise.catch(() => {});
    });
    return () => { cancelled = true; task?.cancel(); };
  }, [doc, num, scale, shown, size]);
  const w = size ? size.w * scale : 600; const h = size ? size.h * scale : 800;
  return (
    <div ref={wrap} data-page={num} className="mx-auto bg-white shadow-md relative" style={{ width: w, height: h }} data-testid={`pdf-page-${num}`}>
      <canvas ref={canvas} style={{ width: w, height: h }} className="block" />
      <span className="absolute bottom-1 right-2 text-[10px] text-gray-400">{num}</span>
    </div>
  );
}

export default function PdfViewer({ src, downloadHref, title }) {
  const root = useRef(null);
  const [doc, setDoc] = useState(null);
  const [state, setState] = useState("loading");
  const [err, setErr] = useState(null);
  const [scale, setScale] = useState(null);
  const [page, setPage] = useState(1);
  const [jump, setJump] = useState("1");
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let alive = true; let loadingTask;
    setState("loading"); setDoc(null); setErr(null); setPage(1); setJump("1");
    loadPdfjs().then(async (pdfjs) => {
      loadingTask = pdfjs.getDocument({ url: src, withCredentials: true });
      const d = await loadingTask.promise;
      if (!alive) return;
      const first = await d.getPage(1);
      const width = (root.current?.clientWidth || 800) - 32;
      setScale(Math.min(2, Math.max(0.5, width / first.getViewport({ scale: 1 }).width)));
      setDoc(d); setState("ready");
    }).catch((e) => { if (!alive) return; setErr(e?.status === 403 ? "You don't have access to this document." : e?.status === 401 ? "Your session has expired. Please sign in again." : "The document could not be loaded. Check your connection and retry."); setState("error"); });
    return () => { alive = false; loadingTask?.destroy(); };
  }, [src, attempt]);

  const onVisible = useCallback((n) => { setPage(n); setJump(String(n)); }, []);
  const goTo = (n) => {
    if (!doc) return;
    const p = Math.min(doc.numPages, Math.max(1, n));
    root.current?.querySelector(`[data-page="${p}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setPage(p); setJump(String(p));
  };
  const fit = async () => { if (!doc) return; const p = await doc.getPage(page); setScale(((root.current?.clientWidth || 800) - 32) / p.getViewport({ scale: 1 }).width); };
  // Download via fetch → Blob so the file is saved intact (and errors are shown instead of a broken file).
  const download = async () => {
    setDownloading(true);
    try {
      const r = await fetch(downloadHref, { credentials: "include" });
      if (!r.ok) throw new Error(r.status === 403 ? "Downloading is not allowed for this document" : "Download failed, please retry");
      const blob = await r.blob();
      const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") || "")?.[1] || `${title || "document"}.pdf`;
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { setErr(e.message); }
    setDownloading(false);
  };

  const tb = "p-1.5 rounded-md hover:bg-gray-100 disabled:opacity-40";
  return (
    <div className="rounded-lg overflow-hidden border border-gray-200 bg-gray-100 text-gray-900" data-testid="pdf-viewer">
      <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 bg-white border-b border-gray-200 text-sm">
        <button className={tb} disabled={!doc || page <= 1} onClick={() => goTo(page - 1)} aria-label="Previous page" data-testid="pdf-prev-page"><ChevronUp className="w-4 h-4" /></button>
        <button className={tb} disabled={!doc || page >= (doc?.numPages || 1)} onClick={() => goTo(page + 1)} aria-label="Next page" data-testid="pdf-next-page"><ChevronDown className="w-4 h-4" /></button>
        <form onSubmit={(e) => { e.preventDefault(); goTo(Number(jump) || 1); }} className="flex items-center gap-1">
          <input value={jump} onChange={(e) => setJump(e.target.value.replace(/\D/g, ""))} className="w-10 text-center border border-gray-300 rounded px-1 py-0.5" aria-label="Page number" data-testid="pdf-page-input" />
          <span className="text-gray-500" data-testid="pdf-page-count">/ {doc?.numPages || "–"}</span>
        </form>
        <span className="mx-1 h-5 w-px bg-gray-200" />
        <button className={tb} disabled={!doc} onClick={() => setScale((s) => Math.max(0.4, +(s - 0.15).toFixed(2)))} aria-label="Zoom out" data-testid="pdf-zoom-out"><ZoomOut className="w-4 h-4" /></button>
        <span className="w-12 text-center tabular-nums" data-testid="pdf-zoom-level">{scale ? Math.round(scale * 100) : 100}%</span>
        <button className={tb} disabled={!doc} onClick={() => setScale((s) => Math.min(4, +(s + 0.15).toFixed(2)))} aria-label="Zoom in" data-testid="pdf-zoom-in"><ZoomIn className="w-4 h-4" /></button>
        <button className={tb} disabled={!doc} onClick={fit} aria-label="Fit width" data-testid="pdf-fit-width"><Maximize2 className="w-4 h-4" /></button>
        {downloadHref && <button onClick={download} disabled={downloading} className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-brand text-white text-xs font-medium hover:bg-brand-hover disabled:opacity-60" data-testid="pdf-download">{downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}Download</button>}
      </div>
      <div ref={root} className="h-[70vh] overflow-auto p-4 space-y-4" data-testid="pdf-scroll">
        {state === "loading" && <div className="h-full flex items-center justify-center text-gray-500 gap-2" data-testid="pdf-loading"><Loader2 className="w-5 h-5 animate-spin" />Loading document…</div>}
        {state === "error" && <div className="h-full flex flex-col items-center justify-center text-center gap-3" data-testid="pdf-error"><AlertTriangle className="w-6 h-6 text-amber-600" /><p className="text-sm max-w-sm">{err}</p><button onClick={() => setAttempt((a) => a + 1)} className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-md border border-gray-300 bg-white hover:bg-gray-50" data-testid="pdf-retry"><RefreshCw className="w-4 h-4" />Retry</button></div>}
        {state === "ready" && doc && scale && [...Array(doc.numPages)].map((_, i) => <Page key={i} doc={doc} num={i + 1} scale={scale} onVisible={onVisible} root={root} />)}
      </div>
      {state === "ready" && err && <p className={cx("px-3 py-2 text-xs bg-amber-50 text-amber-800")} data-testid="pdf-download-error">{err}</p>}
    </div>
  );
}
