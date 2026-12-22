"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDispatch } from "react-redux";
import AuthLayout from "@/components/AuthLayout";
import { Button, Field, Input, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { setUser, apiSlice, useGetQuery } from "@/store";
import { ROLE_HOME } from "@/lib/format";

const DEMO = [
  ["Student", "student@dpa.edu.in"], ["Independent", "independent@apnaeschool.com"], ["Teacher", "teacher@dpa.edu.in"], ["Principal", "principal@dpa.edu.in"],
];

function LoginInner() {
  const sp = useSearchParams();
  const school = sp.get("school");
  const { data: t } = useGetQuery({ url: "/public/tenant", params: { school } }, { skip: !school });
  const [f, setF] = useState({ identifier: "", password: "" });
  const [busy, setBusy] = useState(false);
  const dispatch = useDispatch();
  const router = useRouter();
  const toast = useToast();

  const submit = async (e) => {
    e?.preventDefault(); setBusy(true);
    try {
      const { user } = await api.post("/auth/login", f);
      dispatch(apiSlice.util.resetApiState());
      dispatch(setUser(user));
      const next = sp.get("next");
      router.replace(next && next.startsWith("/") ? next : ROLE_HOME[user.role]);
    } catch (err) { toast.error(err); }
    setBusy(false);
  };

  return (
    <AuthLayout tenant={t?.tenant} title="Sign in" subtitle="Students, teachers and Principals sign in here.">
      <form onSubmit={submit} className="space-y-4" data-testid="login-form">
        <Field label="Email, mobile or username"><Input autoComplete="username" value={f.identifier} onChange={(e) => setF({ ...f, identifier: e.target.value })} data-testid="login-identifier" /></Field>
        <Field label="Password"><Input type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="login-password" /></Field>
        <div className="flex justify-between text-sm">
          <Link href="/forgot-password" className="text-[#D95E00]" data-testid="login-forgot">Forgot password?</Link>
          <Link href="/register" className="text-[#D95E00]" data-testid="login-register">Create account</Link>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={busy} data-testid="login-submit-button">Sign in</Button>
      </form>
      {/* <div className="mt-8 rounded-xl border border-dashed border-gray-300 p-4" data-testid="demo-accounts">
        <p className="text-xs font-semibold text-grey uppercase tracking-wide">Demo accounts · password Demo@1234</p>
        <div className="flex flex-wrap gap-2 mt-3">
          {DEMO.map(([l, id]) => <button key={id} type="button" onClick={() => setF({ identifier: id, password: "Demo@1234" })} data-testid={`demo-${l.toLowerCase()}`} className="text-xs px-3 py-1.5 rounded-full border border-gray-200 hover:border-brand hover:text-brand-ink">{l}</button>)}
        </div>
        <Link href="/admin/login" className="block text-xs text-[#D95E00] mt-3" data-testid="login-admin-link">Platform Admin console →</Link>
      </div> */}
    </AuthLayout>
  );
}

export default function Login() {
  return <Suspense><LoginInner /></Suspense>;
}
