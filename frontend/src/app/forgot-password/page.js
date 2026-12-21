"use client";
import Link from "next/link";
import { useState } from "react";
import AuthLayout from "@/components/AuthLayout";
import { Button, Field, Input, useToast } from "@/components/ui";
import { api } from "@/lib/api";

export default function Forgot() {
  const [id, setId] = useState("");
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { setR(await api.post("/auth/forgot-password", { identifier: id })); } catch (err) { toast.error(err); }
    setBusy(false);
  };
  return (
    <AuthLayout title="Reset password" subtitle="Enter your email or mobile.">
      {r ? (
        <div className="text-sm space-y-3" data-testid="forgot-result">
          <p>{r.message}</p>
          {r.devLink && <p className="text-xs bg-brand-light rounded-lg p-3">Preview only: the email could not be delivered, so here is the link: <Link className="text-[#D95E00] underline" href={r.devLink} data-testid="forgot-dev-link">open reset link</Link></p>}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" data-testid="forgot-form">
          <Field label="Email or mobile"><Input value={id} onChange={(e) => setId(e.target.value)} data-testid="forgot-identifier" /></Field>
          <Button type="submit" variant="brand" className="w-full" loading={busy} data-testid="forgot-submit">Send reset link</Button>
        </form>
      )}
    </AuthLayout>
  );
}
