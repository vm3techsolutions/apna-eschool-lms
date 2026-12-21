"use client";
// Course details with dependent Board → Medium → Class selection (options come from master data mappings).
import { useMemo } from "react";
import { Field, Input, Textarea, Select, Toggle, cx } from "@/components/ui";
import { useGetQuery } from "@/store";
import MediaUpload from "./MediaUpload";

export function useCurriculumOptions() {
  const { data, isLoading, error } = useGetQuery("/admin/curriculum/options");
  return { opts: data, isLoading, error };
}

export function dependentLists(opts, board, medium) {
  if (!opts) return { mediums: [], classes: [] };
  const b = opts.boards.find((x) => x.name === board);
  const mIds = new Set(opts.maps.filter((m) => m.boardId === b?.id).map((m) => m.mediumId));
  const mediums = opts.mediums.filter((m) => mIds.has(m.id));
  const md = mediums.find((x) => x.name === medium);
  const cIds = new Set(opts.maps.filter((m) => m.boardId === b?.id && m.mediumId === md?.id).map((m) => m.classId));
  const classes = opts.classes.filter((c) => cIds.has(c.id) && c.grade != null).sort((x, y) => x.grade - y.grade);
  return { mediums, classes };
}

export default function CourseDetailsForm({ value: d, onChange, opts }) {
  const set = (patch) => onChange({ ...d, ...patch });
  const { mediums, classes } = useMemo(() => dependentLists(opts, d.board, d.medium), [opts, d.board, d.medium]);
  const changeBoard = (board) => {
    const next = dependentLists(opts, board, d.medium);
    const medium = next.mediums.some((m) => m.name === d.medium) ? d.medium : "";
    const allowed = dependentLists(opts, board, medium).classes.map((c) => c.grade);
    set({ board, medium, classes: d.classes.filter((g) => allowed.includes(g)) });
  };
  const changeMedium = (medium) => {
    const allowed = dependentLists(opts, d.board, medium).classes.map((c) => c.grade);
    set({ medium, classes: d.classes.filter((g) => allowed.includes(g)) });
  };
  const invalid = d.classes.filter((g) => !classes.some((c) => c.grade === g));
  return (
    <div className="grid sm:grid-cols-2 gap-4" data-testid="course-details-form">
      <Field label="Course title" className="sm:col-span-2"><Input value={d.title} onChange={(e) => set({ title: e.target.value })} data-testid="course-title-input" /></Field>
      <Field label="Description" hint="Shown on the course page and in the student preview" className="sm:col-span-2"><Textarea rows={4} value={d.description} onChange={(e) => set({ description: e.target.value })} data-testid="course-description" /></Field>
      <Field label="1. Board"><Select placeholder="Select board" value={d.board} onChange={(e) => changeBoard(e.target.value)} options={(opts?.boards || []).map((b) => b.name)} data-testid="course-board" /></Field>
      <Field label="2. Medium" hint={d.board && !mediums.length ? "No medium is mapped to this board yet (Master data → Board · Medium · Class)" : undefined}>
        <Select placeholder={d.board ? "Select medium" : "Select a board first"} disabled={!d.board} value={d.medium || ""} onChange={(e) => changeMedium(e.target.value)} options={mediums.map((m) => m.name)} data-testid="course-medium" />
      </Field>
      <Field label="3. Class(es)" className="sm:col-span-2" hint={!d.medium ? "Select board and medium first" : !classes.length ? "No class is mapped to this board and medium" : undefined} error={invalid.length ? `Class ${invalid.join(", ")} is no longer offered for this board/medium — untick it` : undefined}>
        <div className="flex flex-wrap gap-1.5" data-testid="course-classes">
          {classes.map((c) => { const on = d.classes.includes(c.grade); return (
            <label key={c.id} className={cx("text-xs border rounded-md px-2.5 py-1.5 cursor-pointer select-none transition-colors", on ? "border-brand bg-brand-light text-brand-ink" : "border-gray-200 hover:bg-gray-50")}>
              <input type="checkbox" className="sr-only" checked={on} onChange={(e) => set({ classes: e.target.checked ? [...d.classes, c.grade].sort((a, b) => a - b) : d.classes.filter((x) => x !== c.grade) })} data-testid={`course-class-${c.grade}`} />{c.name}
            </label>); })}
          {invalid.map((g) => <button type="button" key={`bad-${g}`} onClick={() => set({ classes: d.classes.filter((x) => x !== g) })} className="text-xs border border-red-300 bg-red-50 text-red-700 rounded-md px-2.5 py-1.5">Class {g} ✕</button>)}
        </div>
      </Field>
      <Field label="Course thumbnail" className="sm:col-span-2">
        <MediaUpload kind="THUMBNAIL" testid="course-thumbnail-upload" value={d.thumbnailAssetId || d.thumbnail ? { assetId: d.thumbnailAssetId, previewUrl: d.thumbnailAssetId ? `/api/media/thumb/${d.thumbnailAssetId}` : d.thumbnail, name: d.thumbnailAssetId ? "Uploaded thumbnail" : "Current thumbnail" } : null}
          onChange={(a) => set(a ? { thumbnailAssetId: a.assetId, thumbnail: null } : { thumbnailAssetId: null, thumbnail: null })} />
      </Field>
      <Field label="Educator"><Input value={d.educatorName || ""} onChange={(e) => set({ educatorName: e.target.value })} data-testid="course-educator" /></Field>
      <Field label="Visibility"><Select value={d.visibility} onChange={(e) => set({ visibility: e.target.value })} options={[{ value: "GLOBAL", label: "Global (public catalogue)" }, { value: "SCHOOL", label: "School-only" }]} data-testid="course-visibility" /></Field>
      <Field label="Educator bio" className="sm:col-span-2"><Input value={d.educatorBio || ""} onChange={(e) => set({ educatorBio: e.target.value })} data-testid="course-educator-bio" /></Field>
      <div className="sm:col-span-2"><Toggle checked={d.isFree} onChange={(v) => set({ isFree: v })} label="Free course" data-testid="course-free" /></div>
      {!d.isFree && <>
        <Field label="List price (₹)"><Input type="number" min="0" value={d.listPrice} onChange={(e) => set({ listPrice: Math.max(0, Math.round(Number(e.target.value) || 0)) })} data-testid="course-list-price" /></Field>
        <Field label="Offer price (₹)" error={d.offerPrice > d.listPrice ? "Offer price cannot exceed list price" : undefined}><Input type="number" min="0" value={d.offerPrice} onChange={(e) => set({ offerPrice: Math.max(0, Math.round(Number(e.target.value) || 0)) })} data-testid="course-offer-price" /></Field>
        <Field label="GST"><Select value={d.gstMode} onChange={(e) => set({ gstMode: e.target.value })} options={[{ value: "INCLUDED", label: "Included in price" }, { value: "EXTRA", label: "Extra" }]} data-testid="course-gst" /></Field>
      </>}
      <Field label="Validity (days)" hint="Leave empty for lifetime access"><Input type="number" min="1" value={d.validityDays || ""} onChange={(e) => set({ validityDays: e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : null })} data-testid="course-validity" /></Field>
      <Field label="Video completion threshold (%)" hint="A video counts as completed after the student has actually watched this share of it (50–100)">
        <Input type="number" min="50" max="100" value={d.completionThreshold} onChange={(e) => set({ completionThreshold: Math.min(100, Math.max(50, Math.round(Number(e.target.value) || 90))) })} data-testid="course-completion-threshold" />
      </Field>
    </div>
  );
}
