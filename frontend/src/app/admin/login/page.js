"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDispatch } from "react-redux";
import { ShieldCheck } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import { Button, Field, Input, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { setUser, apiSlice } from "@/store";

export default function AdminLogin() {
  const [f, setF] = useState({ email: "", password: "" });
  const [ch, setCh] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const dispatch = useDispatch();
  const router = useRouter();
  const toast = useToast();

  const step1 = async (e) => {
    e.preventDefault(); setBusy(true);
    try { setCh(await api.post("/auth/admin/login", f)); } catch (err) { toast.error(err); }
    setBusy(false);
  };
  const step2 = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const { user } = await api.post("/auth/admin/verify-otp", { challengeId: ch.challengeId, code });
      dispatch(apiSlice.util.resetApiState()); dispatch(setUser(user)); router.replace("/admin");
    } catch (err) { toast.error(err); }
    setBusy(false);
  };

  return (
    <AuthLayout title="Admin console" subtitle="Platform staff only. Two-step verification is mandatory.">
      {!ch ? (
        <form onSubmit={step1} className="space-y-4" data-testid="admin-login-form">
          <Field label="Work email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="admin-login-email" /></Field>
          <Field label="Password"><Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="admin-login-password" /></Field>
          <Button type="submit" variant="brand" size="lg" className="w-full" loading={busy} data-testid="admin-login-submit">Continue</Button>
          <button type="button" className="text-xs text-[#D95E00]" onClick={() => setF({ email: "superadmin@apnaeschool.com", password: "Demo@1234" })} data-testid="demo-superadmin">Fill demo Super Admin</button>
        </form>
      ) : (
        <form onSubmit={step2} className="space-y-4" data-testid="admin-otp-form">
          <div className="flex gap-3 items-start rounded-lg bg-brand-light border border-brand-border p-4 text-sm">
            <ShieldCheck className="w-5 h-5 text-brand shrink-0" />
            <div>{ch.emailSent ? <span data-testid="admin-otp-sent-to">We sent a 6-digit code to {ch.sentTo}.</span> : <span>We couldn't email your code.</span>}{ch.devOtp && <p className="mt-1 text-xs">Preview only: the email could not be delivered, so your code is <b data-testid="admin-dev-otp">{ch.devOtp}</b></p>}</div>
          </div>
          <Field label="Verification code"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} data-testid="admin-otp-input" /></Field>
          <Button type="submit" variant="brand" size="lg" className="w-full" loading={busy} data-testid="admin-otp-submit">Verify & sign in</Button>
        </form>
      )}
    </AuthLayout>
  );
}
