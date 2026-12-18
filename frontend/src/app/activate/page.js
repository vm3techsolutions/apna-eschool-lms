"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AuthLayout from "@/components/AuthLayout";
import { Button, Field, Input, ErrorBox, Loading, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { useGetQuery } from "@/store";

function ActivateInner() {
  const token = useSearchParams().get("token") || "";
  const { data, error, isLoading } = useGetQuery(`/auth/invite/${token}`, { skip: !token });
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const r = await api.post("/auth/invite/accept", { token, password: pw }); toast.success("Password set. Please sign in."); router.replace(r.role === "ADMIN" ? "/admin/login" : "/login"); }
    catch (err) { toast.error(err); }
    setBusy(false);
  };
  return (
    <AuthLayout title="Set your password" subtitle={data ? `${data.name}${data.school ? " · " + data.school : ""}` : "Activate your Apna E-School account"}>
      {!token && <ErrorBox error={{ status: 400, data: { detail: "Missing activation token." } }} />}
      {isLoading && <Loading />}
      <ErrorBox error={error} />
      {data && (
        <form onSubmit={submit} className="space-y-4" data-testid="activate-form">
          <Field label="New password" hint="At least 8 characters with a letter and a number"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="activate-password" /></Field>
          <Button type="submit" variant="brand" size="lg" className="w-full" loading={busy} data-testid="activate-submit">Activate account</Button>
        </form>
      )}
    </AuthLayout>
  );
}
export default function Activate() { return <Suspense><ActivateInner /></Suspense>; }
