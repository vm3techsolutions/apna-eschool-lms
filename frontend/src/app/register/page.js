"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDispatch } from "react-redux";
import { CheckCircle2 } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import { Button, Field, Input, Tabs, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { setUser } from "@/store";

function RegisterInner() {
  const sp = useSearchParams();
  const [mode, setMode] = useState(sp.get("mode") === "school" ? "school" : "independent");
  const [f, setF] = useState({ name: "", email: "", mobile: "", password: "", schoolCode: "", className: "" });
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const dispatch = useDispatch();
  const router = useRouter();
  const toast = useToast();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const body = { ...f, schoolCode: mode === "school" ? f.schoolCode : null, className: mode === "school" ? f.className : null };
      const r = await api.post("/auth/register", body);
      if (r.status === "ACTIVE") { dispatch(setUser(r.user)); router.replace("/student"); }
      else setPending(r.message);
    } catch (err) { toast.error(err); }
    setBusy(false);
  };

  if (pending) return (
    <AuthLayout title="Request sent">
      <div className="text-center py-6" data-testid="register-pending"><CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" /><p className="mt-4">{pending}</p></div>
    </AuthLayout>
  );

  return (
    <AuthLayout title="Create your account" subtitle="Learn independently, or join your school with its school code.">
      <Tabs testid="register-mode" value={mode} onChange={setMode} tabs={[{ value: "independent", label: "Independent student" }, { value: "school", label: "Join my school" }]} />
      <form onSubmit={submit} className="space-y-4" data-testid="register-form">
        <Field label="Full name"><Input required value={f.name} onChange={set("name")} data-testid="register-name" /></Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Email"><Input required type="email" value={f.email} onChange={set("email")} data-testid="register-email" /></Field>
          <Field label="Mobile"><Input required value={f.mobile} onChange={set("mobile")} placeholder="10 digits" data-testid="register-mobile" /></Field>
        </div>
        {mode === "school" && (
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="School code" hint="Ask your school office (e.g. AES10234)"><Input required value={f.schoolCode} onChange={(e) => setF({ ...f, schoolCode: e.target.value.toUpperCase() })} data-testid="register-school-code" /></Field>
            <Field label="Your class"><Input value={f.className} onChange={set("className")} placeholder="Class 10" data-testid="register-class" /></Field>
          </div>
        )}
        <Field label="Password" hint="At least 8 characters with a letter and a number"><Input required type="password" value={f.password} onChange={set("password")} data-testid="register-password" /></Field>
        <Button type="submit" variant="brand" size="lg" className="w-full" loading={busy} data-testid="register-submit">{mode === "school" ? "Send request to my school" : "Create account"}</Button>
      </form>
    </AuthLayout>
  );
}
export default function Register() { return <Suspense><RegisterInner /></Suspense>; }
