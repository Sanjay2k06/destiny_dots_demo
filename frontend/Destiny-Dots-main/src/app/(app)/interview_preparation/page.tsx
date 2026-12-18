import type { Metadata } from "next";
import { DestinyPrepEmbed } from "@/components/interview/destiny-prep-embed";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Interview Preparation" };

export default async function InterviewPreparationPage() {
  await requireUser("/interview_preparation");

  return <DestinyPrepEmbed />;
}
