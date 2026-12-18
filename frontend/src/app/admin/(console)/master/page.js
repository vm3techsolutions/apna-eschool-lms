"use client";
import { useState } from "react";
import { PageHeader, Table, Loading, ErrorBox, Button, Input, Select, Tabs, StatusBadge, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";


const TYPES = ["BOARD", "SUBJECT", "EXAM", "LANGUAGE", "STREAM", "STATE"];

function MasterData() {
  const [type, setType] = useState("BOARD");
  const { data = [], isLoading, error } = useGetQuery({ url: "/admin/master", params: { type } });
  const [mutate] = useMutateMutation();
  const [name, setName] = useState("");
  const toast = useToast();
  const run = async (a, ok) => { const r = await mutate(a); r.error ? toast.error(r.error) : toast.success(ok); return r; };
  return (
    <>
      <PageHeader title="Master data" subtitle="Deactivated values disappear from new forms but stay on historical records." />
      <Tabs testid="master-tabs" value={type} onChange={setType} tabs={TYPES.map((t) => ({ value: t, label: t[0] + t.slice(1).toLowerCase() + "s" }))} />
      <div className="flex gap-2 max-w-md mb-4"><Input placeholder={`New ${type.toLowerCase()}`} value={name} onChange={(e) => setName(e.target.value)} data-testid="master-new-name" /><Button disabled={!name} onClick={async () => { const r = await run({ url: "/admin/master", method: "POST", body: { type, name } }, "Added"); if (!r.error) setName(""); }} data-testid="master-add">Add</Button></div>
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : <Table testid="master-table" rows={data} columns={[
        { key: "sortOrder", label: "#" }, { key: "name", label: "Name" },
        { key: "active", label: "Status", render: (r) => <StatusBadge status={r.active ? "ACTIVE" : "INACTIVE"} /> },
        { key: "a", label: "", render: (r) => <Button size="sm" variant="secondary" onClick={() => run({ url: `/admin/master/${r.id}`, method: "PATCH", body: { active: !r.active } }, "Updated")} data-testid="master-toggle">{r.active ? "Deactivate" : "Reactivate"}</Button> },
      ]} />}
    </>
  );
}
export default MasterData;
