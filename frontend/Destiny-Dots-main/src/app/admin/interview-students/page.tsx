import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { InterviewStudentsPanel } from "@/components/admin/interview-students-panel";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = {
  title: "Interview Prep Students & Documents",
};

export default async function AdminInterviewStudentsPage(
  props: { searchParams: Promise<{ search?: string }> },
) {
  await requireAdmin();
  const sp = await props.searchParams;
  const initialSearch = typeof sp?.search === "string" ? sp.search : "";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Interview Prep Students & Documents"
        description="Review student accounts, inspect and download uploaded resumes with ATS & Job Description gap analyses, audit completed aptitude tests, and track coding & AI mock interview performance."
        actions={
          <Button asChild variant="outline" size="lg" className="rounded-full">
            <Link href="/admin/users">
              <Users /> Platform users
            </Link>
          </Button>
        }
      />

      <InterviewStudentsPanel initialSearch={initialSearch} />
    </div>
  );
}
