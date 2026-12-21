"use client";
// S3 upload with client-side validation, progress, preview and replace. The server re-validates the real file.
import { useRef, useState } from "react";
import { Upload, RefreshCw, X, FileText, Film, AlertTriangle } from "lucide-react";
import { useToast, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const RULES = {
  THUMBNAIL: { accept: "image/jpeg,image/png,image/webp", types: ["image/jpeg", "image/png", "image/webp"], max: 5 * 1024 * 1024, hint: "JPG, PNG or WebP · up to 5 MB · 16:9 works best" },
  PDF: { accept: "application/pdf", types: ["application/pdf"], max: 100 * 1024 * 1024, hint: "PDF · up to 100 MB" },
  VIDEO: { accept: "video/mp4,video/webm", types: ["video/mp4", "video/webm"], max: 2 * 1024 * 1024 * 1024, hint: "MP4 or WebM · up to 2 GB" },
};
const mb = (b) => `${(b / 1024 / 1024).toFixed(b > 10 * 1024 * 1024 ? 0 : 1)} MB`;

function readVideoDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); resolve(Number.isFinite(v.duration) ? Math.round(v.duration) : null); };
    v.onerror = () => resolve(null);
    v.src = URL.createObjectURL(file);
  });
}

// value: { assetId, name, previewUrl } | null
export default function MediaUpload({ kind, value, onChange, testid, disabled }) {
  const rule = RULES[kind];
  const input = useRef(null);
  const [pct, setPct] = useState(null);
  const [err, setErr] = useState(null);
  const toast = useToast();

  const pick = async (file) => {
    setErr(null);
    if (!file) return;
    if (!rule.types.includes(file.type)) return setErr(`Wrong file type. ${rule.hint}`);
    if (file.size > rule.max) return setErr(`File is ${mb(file.size)}. ${rule.hint}`);
    const durationSec = kind === "VIDEO" ? await readVideoDuration(file) : null;
    setPct(0);
    try {
      const a = await api.uploadMedia(kind, file, { durationSec, onProgress: setPct });
      onChange({ assetId: a.id, name: a.originalName, durationSec: a.durationSec, previewUrl: a.url });
      toast.success("Uploaded");
    } catch (e) { setErr(errorMessage(e)); }
    setPct(null);
    if (input.current) input.current.value = "";
  };

  const busy = pct !== null;
  return (
    <div data-testid={testid}>
      {value?.assetId || value?.previewUrl ? (
        <div className="flex items-center gap-3 rounded-lg border border-gray-200 p-2">
          {kind === "THUMBNAIL" ? <img src={value.previewUrl} alt="Course thumbnail" className="w-32 aspect-video object-cover rounded-md bg-gray-100" data-testid={`${testid}-preview`} />
            : <span className="w-10 h-10 rounded-md bg-brand-light text-brand flex items-center justify-center">{kind === "PDF" ? <FileText className="w-5 h-5" /> : <Film className="w-5 h-5" />}</span>}
          <div className="min-w-0 flex-1"><p className="text-sm font-medium truncate" data-testid={`${testid}-name`}>{value.name || "Current file"}</p>{value.durationSec ? <p className="text-xs text-grey">{Math.floor(value.durationSec / 60)}m {value.durationSec % 60}s</p> : null}</div>
          <button type="button" disabled={busy || disabled} onClick={() => input.current?.click()} className="text-xs inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-300 hover:bg-gray-50" data-testid={`${testid}-replace`}><RefreshCw className="w-3.5 h-3.5" />Replace</button>
          <button type="button" disabled={busy || disabled} onClick={() => onChange(null)} aria-label="Remove file" className="p-1.5 rounded-md hover:bg-gray-100" data-testid={`${testid}-remove`}><X className="w-4 h-4" /></button>
        </div>
      ) : (
        <button type="button" disabled={busy || disabled} onClick={() => input.current?.click()} className={cx("w-full border-2 border-dashed rounded-lg px-4 py-5 text-sm flex flex-col items-center gap-1 transition-colors", err ? "border-red-300 bg-red-50" : "border-gray-300 hover:border-brand hover:bg-brand-light/40")} data-testid={`${testid}-pick`}>
          <Upload className="w-5 h-5 text-brand" /><span className="font-medium">{busy ? "Uploading…" : "Choose file to upload"}</span><span className="text-xs text-grey">{rule.hint}</span>
        </button>
      )}
      {busy && <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden" data-testid={`${testid}-progress`}><div className="h-full bg-brand transition-[width] duration-200" style={{ width: `${pct}%` }} /></div>}
      {err && <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1" data-testid={`${testid}-error`}><AlertTriangle className="w-3.5 h-3.5" />{err}</p>}
      <input ref={input} type="file" accept={rule.accept} className="hidden" onChange={(e) => pick(e.target.files?.[0])} data-testid={`${testid}-input`} />
    </div>
  );
}
