"use client";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { PageHeader, Card, Field, Input, Button, StatusBadge, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { setUser } from "@/store";

export default function Profile() {
  const user = useSelector((s) => s.auth.user);
  const dispatch = useDispatch();
  const toast = useToast();
  const [f, setF] = useState({ name: "", guardianName: "", guardianMobile: "" });
  const [pw, setPw] = useState({ current: "", next: "" });
  useEffect(() => { setF({ name: user.name, guardianName: user.guardianName || "", guardianMobile: user.guardianMobile || "" }); }, [user]);
  const save = async () => {
    try { await api.patch("/student/profile", f); const me = await api.get("/auth/me"); dispatch(setUser(me.user)); toast.success("Profile saved"); } catch (e) { toast.error(e); }
  };
  const change = async () => {
    try { await api.post("/auth/change-password", pw); setPw({ current: "", next: "" }); toast.success("Password changed. Other sessions were signed out."); } catch (e) { toast.error(e); }
  };
  return (
    <>
      <PageHeader title="Profile" />
      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h3 className="font-semibold mb-4">Personal & academic details</h3>
          <div className="space-y-4">
            <Field label="Full name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="profile-name" /></Field>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-grey text-xs">Email</p><p>{user.email}</p></div>
              <div><p className="text-grey text-xs">Mobile</p><p>{user.mobile}</p></div>
              <div><p className="text-grey text-xs">School</p><p>{user.school?.displayName || "Independent learner"}</p></div>
              <div><p className="text-grey text-xs">Board · Year</p><p>{user.board || "—"} · {user.academicYear || "—"}</p></div>
              <div><p className="text-grey text-xs">Account status</p><StatusBadge status={user.status} /></div>
            </div>
            <Field label="Parent / guardian name"><Input value={f.guardianName} onChange={(e) => setF({ ...f, guardianName: e.target.value })} data-testid="profile-guardian-name" /></Field>
            <Field label="Parent / guardian mobile"><Input value={f.guardianMobile} onChange={(e) => setF({ ...f, guardianMobile: e.target.value })} data-testid="profile-guardian-mobile" /></Field>
            <Button onClick={save} data-testid="profile-save">Save</Button>
          </div>
        </Card>
        <Card>
          <h3 className="font-semibold mb-4">Change password</h3>
          <div className="space-y-4">
            <Field label="Current password"><Input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} data-testid="pw-current" /></Field>
            <Field label="New password"><Input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} data-testid="pw-next" /></Field>
            <Button variant="secondary" onClick={change} data-testid="pw-submit">Update password</Button>
          </div>
        </Card>
      </div>
    </>
  );
}
