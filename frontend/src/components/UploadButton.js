"use client";
import { useState } from "react";
import { Upload } from "lucide-react";
import { useToast } from "./ui";
import { api } from "@/lib/api";

export default function UploadButton({ kind, onDone, testid, label = "Upload" }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 text-sm cursor-pointer hover:bg-gray-50" data-testid={testid}>
      <Upload className="w-4 h-4" />{busy ? "Uploading…" : label}
      <input type="file" className="hidden" onChange={async (e) => { const file = e.target.files[0]; if (!file) return; setBusy(true); try { onDone((await api.upload(kind, file)).url); } catch (err) { toast.error(err); } setBusy(false); }} />
    </label>
  );
}

