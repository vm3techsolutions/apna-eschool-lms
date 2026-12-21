"use client";
import { useMemo, useState } from "react";
import { PageHeader, Table, Loading, ErrorBox, Button, Input, Select, Tabs, StatusBadge, Card, Field, cx, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";

const TYPES = ["BOARD", "MEDIUM", "CLASS", "SUBJECT", "EXAM", "LANGUAGE", "STREAM", "STATE"];
const LABEL = { BOARD: "Boards", MEDIUM: "Mediums", CLASS: "Classes", SUBJECT: "Subjects", EXAM: "Exams", LANGUAGE: "Languages", STREAM: "Streams", STATE: "States", MAP: "Board · Medium · Class" };

// Which mediums each board offers and which classes each board+medium offers (drives course forms).
function CurriculumMap() {
  const { data, isLoading, error } = useGetQuery("/admin/curriculum-map");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [boardId, setBoardId] = useState("");
  const [mediumId, setMediumId] = useState("");
  const [sel, setSel] = useState(null);
  const toast = useToast();
  const current = useMemo(() => new Set((data?.maps || []).filter((m) => m.boardId === boardId && m.mediumId === mediumId).map((m) => m.classId)), [data, boardId, mediumId]);
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const chosen = sel || current;
  const mediumsFor = (bid) => new Set(data.maps.filter((m) => m.boardId === bid).map((m) => m.mediumId));
  const save = async () => {
    const r = await mutate({ url: "/admin/curriculum-map", method: "PUT", body: { boardId, mediumId, classIds: [...chosen] } });
    if (r.error) toast.error(r.error); else { toast.success("Combinations saved"); setSel(null); }
  };
  return (
    <Card data-testid="curriculum-map">
      <p className="text-sm text-grey mb-4">Pick a board and medium, then tick the classes offered. A medium only appears for a board once at least one class is ticked. Course forms only offer these combinations.</p>
      <div className="grid sm:grid-cols-2 gap-4 max-w-xl">
        <Field label="Board"><Select placeholder="Select board" value={boardId} onChange={(e) => { setBoardId(e.target.value); setSel(null); }} options={data.boards.map((b) => ({ value: b.id, label: b.name }))} data-testid="map-board" /></Field>
        <Field label="Medium"><Select placeholder={boardId ? "Select medium" : "Select a board first"} disabled={!boardId} value={mediumId} onChange={(e) => { setMediumId(e.target.value); setSel(null); }} options={data.mediums.map((m) => ({ value: m.id, label: `${m.name}${mediumsFor(boardId).has(m.id) ? " ✓" : ""}` }))} data-testid="map-medium" /></Field>
      </div>
      {boardId && mediumId && <>
        <div className="flex flex-wrap gap-1.5 mt-4" data-testid="map-classes">
          {[...data.classes].sort((a, b) => (a.grade ?? 0) - (b.grade ?? 0)).map((c) => { const on = chosen.has(c.id); return (
            <label key={c.id} className={cx("text-xs border rounded-md px-2.5 py-1.5 cursor-pointer select-none", on ? "border-brand bg-brand-light text-brand-ink" : "border-gray-200 hover:bg-gray-50")}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => { const n = new Set(chosen); on ? n.delete(c.id) : n.add(c.id); setSel(n); }} data-testid={`map-class-${c.grade}`} />{c.name}
            </label>); })}
        </div>
        <Button className="mt-4" variant="brand" disabled={!sel} loading={saving} onClick={save} data-testid="map-save">Save combinations</Button>
      </>}
    </Card>
  );
}

function MasterData() {
  const [type, setType] = useState("BOARD");
  const { data = [], isLoading, error } = useGetQuery({ url: "/admin/master", params: { type } }, { skip: type === "MAP" });
  const [mutate] = useMutateMutation();
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const toast = useToast();
  const run = async (a, ok) => { const r = await mutate(a); r.error ? toast.error(r.error) : toast.success(ok); return r; };
  const add = async () => {
    const r = await run({ url: "/admin/master", method: "POST", body: { type, name, ...(type === "CLASS" ? { grade: Number(grade) } : {}) } }, "Added");
    if (!r.error) { setName(""); setGrade(""); }
  };
  return (
    <>
      <PageHeader title="Master data" subtitle="Deactivated values disappear from new forms but stay on historical records." />
      <Tabs testid="master-tabs" value={type} onChange={setType} tabs={[...TYPES, "MAP"].map((t) => ({ value: t, label: LABEL[t] }))} />
      {type === "MAP" ? <CurriculumMap /> : <>
        <div className="flex gap-2 max-w-lg mb-4">
          <Input placeholder={`New ${LABEL[type].toLowerCase().replace(/e?s$/, "")}`} value={name} onChange={(e) => setName(e.target.value)} data-testid="master-new-name" />
          {type === "CLASS" && <Input type="number" min="0" className="max-w-[110px]" placeholder="Number" value={grade} onChange={(e) => setGrade(e.target.value)} data-testid="master-new-grade" />}
          <Button disabled={!name || (type === "CLASS" && grade === "")} onClick={add} data-testid="master-add">Add</Button>
        </div>
        <ErrorBox error={error} />
        {isLoading ? <Loading /> : <Table testid="master-table" rows={data} columns={[
          { key: "sortOrder", label: "#" }, { key: "name", label: "Name" },
          ...(type === "CLASS" ? [{ key: "grade", label: "Class no." }] : []),
          { key: "active", label: "Status", render: (r) => <StatusBadge status={r.active ? "ACTIVE" : "INACTIVE"} /> },
          { key: "a", label: "", render: (r) => <Button size="sm" variant="secondary" onClick={() => run({ url: `/admin/master/${r.id}`, method: "PATCH", body: { active: !r.active } }, "Updated")} data-testid="master-toggle">{r.active ? "Deactivate" : "Reactivate"}</Button> },
        ]} />}
      </>}
    </>
  );
}
export default MasterData;
