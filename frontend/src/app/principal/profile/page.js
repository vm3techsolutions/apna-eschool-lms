"use client";
import { PageHeader, Card, Loading, ErrorBox, Badge } from "@/components/ui";
import { useGetQuery } from "@/store";

export default function SchoolProfile() {
  const { data, isLoading, error } = useGetQuery("/principal/school");
  return (
    <>
      <PageHeader title="School profile" subtitle="Branding, colours, domain and activation are managed by Apna E-School." />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <Card className="max-w-3xl" data-testid="school-profile">
          <div className="flex items-center gap-4">
            <img src={data.logoUrl} alt="" className="w-16 h-16 rounded-xl border border-gray-100" />
            <div><p className="font-heading text-xl font-bold">{data.name}</p><p className="text-sm text-grey">School code <b data-testid="school-code">{data.code}</b> · {data.subdomain}.apnaeschool.com</p></div>
          </div>
          <dl className="grid sm:grid-cols-2 gap-4 mt-6 text-sm">
            {[["Address", data.address], ["Contact number", data.phone], ["Email", data.email], ["Website", data.website || "—"], ["Board", data.boards.join(", ")], ["Medium", data.medium], ["Academic year", data.academicYear]].map(([k, v]) => <div key={k}><dt className="text-xs text-grey">{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <div className="flex flex-wrap gap-2 mt-6">
            {data.signatureMissing && <Badge tone="pending">Principal signature missing — certificates can't be issued yet</Badge>}
            <Badge tone="info">{data.canEdit ? "Profile editing enabled by Admin" : "Profile editing is managed by Apna E-School"}</Badge>
          </div>
        </Card>
      )}
    </>
  );
}
