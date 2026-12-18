"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  Loader2,
  Mail,
  Mic,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import { StatCard } from "@/components/app/page-header";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { initials } from "@/lib/utils";

interface AdminSummary {
  total_users: number;
  total_students: number;
  total_admins: number;
  active_users: number;
  total_resumes: number;
  total_completed_tests: number;
  total_coding_sessions: number;
  total_completed_interviews: number;
}

interface PrepUserRow {
  id: number;
  username: string;
  email: string;
  full_name: string;
  phone: string;
  role: string;
  is_admin: boolean;
  is_active: boolean;
  date_joined: string | null;
  last_login: string | null;
  profile: {
    designation?: string;
    location?: string;
    education?: string;
    skills?: string;
    bio?: string;
  };
  stats: {
    resumes_count: number;
    latest_resume_score: number | null;
    completed_tests_count: number;
    total_tests_count: number;
    avg_test_score: number | null;
    completed_coding_count: number;
    total_coding_count: number;
    avg_coding_score: number | null;
    completed_interviews_count: number;
    total_interviews_count: number;
    avg_interview_score: number | null;
  };
  resumes_preview: Array<{
    id: number;
    original_filename: string;
    file_type: string;
    resume_score: number;
    uploaded_at: string | null;
    has_file: boolean;
  }>;
}

interface ResumeDoc {
  id: number;
  original_filename: string;
  file_type: string;
  file_size_bytes?: number;
  extraction_method?: string;
  has_file: boolean;
  uploaded_at: string | null;
  extracted_skills?: string[];
  extracted_education?: unknown[];
  extracted_projects?: unknown[];
  raw_text?: string;
  resume_score: number;
  parsed_data?: {
    full_name?: string;
    email?: string;
    phone?: string;
    location?: string;
    professional_summary?: string;
    technical_skills?: string[];
    ats_analysis?: { overall_score?: number; keyword_match_pct?: number };
    jd_analysis?: {
      match_score?: number;
      target_role?: string;
      matched_skills?: string[];
      missing_skills?: string[];
      summary?: string;
    };
  } | null;
}

interface TestRecord {
  id: number;
  category: string;
  status: string;
  sections?: string[];
  difficulty: string;
  score: number;
  raw_marks?: number;
  max_marks?: number;
  accuracy: number;
  correct_answers: number;
  total_questions: number;
  duration_seconds?: number;
  weak_topics?: string[];
  submitted_at?: string | null;
  started_at?: string | null;
}

interface CodingSessionRecord {
  id: number;
  difficulty: string;
  status: string;
  total_score: number;
  started_at?: string | null;
  problems?: Array<{ id: number; title: string; difficulty: string; topic: string }>;
}

interface CodingSubRecord {
  id: number;
  problem_title: string;
  problem_difficulty: string;
  language: string;
  verdict: string;
  passed_cases: number;
  total_cases: number;
  score: number;
  created_at?: string | null;
}

interface InterviewRecord {
  id: number;
  interview_type: string;
  status: string;
  target_company?: string;
  target_role?: string;
  difficulty: string;
  overall_score: number;
  technical_score: number;
  communication_score: number;
  confidence_score: number;
  feedback?: string;
  resume_filename?: string;
  started_at?: string | null;
}

interface UserDossier {
  user: PrepUserRow;
  resumes: ResumeDoc[];
  completed_tests: TestRecord[];
  coding_sessions: CodingSessionRecord[];
  coding_submissions: CodingSubRecord[];
  interviews: InterviewRecord[];
}

interface AttemptAudit {
  attempt: TestRecord & { username: string };
  answers: Array<{
    id: number;
    section: string;
    topic: string;
    difficulty: string;
    question_text: string;
    selected_option: string;
    correct_option: string;
    is_correct: boolean;
    marks_awarded: number;
    time_spent_seconds: number;
  }>;
}

const fmtDate = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const fmtBytes = (bytes?: number) => {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const scoreTone = (val: number | null | undefined) => {
  if (val === null || val === undefined) return "secondary";
  if (val >= 75) return "default";
  if (val >= 50) return "secondary";
  return "destructive";
};

function toStringList(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : typeof item === "object" && item !== null && "name" in item ? String((item as { name: unknown }).name).trim() : String(item ?? "").trim()))
      .filter(Boolean);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return toStringList(parsed);
      } catch {
        // Fallback to delimiter split below
      }
    }
    return trimmed
      .split(/[,;\n|]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).flatMap((v) => toStringList(v));
  }
  return [];
}

export function InterviewStudentsPanel({ initialSearch = "" }: { initialSearch?: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [users, setUsers] = useState<PrepUserRow[]>([]);
  const [search, setSearch] = useState(initialSearch);
  const [roleFilter, setRoleFilter] = useState<"all" | "student" | "admin">("student");
  const [docFilter, setDocFilter] = useState<"all" | "yes" | "no">("all");
  const [testFilter, setTestFilter] = useState<"all" | "yes" | "no">("all");

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dossier, setDossier] = useState<UserDossier | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);
  const [activeTab, setActiveTab] = useState<"documents" | "tests" | "coding" | "interviews">("documents");

  const [expandedTextId, setExpandedTextId] = useState<number | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ResumeDoc | null>(null);
  const [auditModal, setAuditModal] = useState<AttemptAudit | null>(null);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [togglingUser, setTogglingUser] = useState(false);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({
        role: roleFilter,
        has_documents: docFilter,
        has_completed_tests: testFilter,
      });
      if (search.trim()) qs.set("search", search.trim());
      const res = await fetch(`/api/admin/prep/users?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.detail || "Could not load interview preparation students.");
      }
      setSummary(data.summary || null);
      const list: PrepUserRow[] = data.users || [];
      setUsers(list);
      setSelectedId((prev) => (prev && list.some((u) => u.id === prev) ? prev : list[0]?.id ?? null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch student directory.");
    } finally {
      setLoading(false);
    }
  }, [roleFilter, docFilter, testFilter, search]);

  useEffect(() => {
    const t = setTimeout(loadDirectory, 180);
    return () => clearTimeout(t);
  }, [loadDirectory]);

  const loadDossier = useCallback(async (userId: number) => {
    setLoadingDossier(true);
    try {
      const res = await fetch(`/api/admin/prep/users/${userId}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setDossier(data);
        setExpandedTextId(null);
      }
    } finally {
      setLoadingDossier(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) {
      loadDossier(selectedId);
    } else {
      setDossier(null);
    }
  }, [selectedId, loadDossier]);

  const handleToggleActive = async (target: PrepUserRow) => {
    setTogglingUser(true);
    try {
      const res = await fetch(`/api/admin/prep/users/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !target.is_active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.detail || "Could not update account status.");
        return;
      }
      await loadDirectory();
      await loadDossier(target.id);
    } finally {
      setTogglingUser(false);
    }
  };

  const openAttemptAudit = async (attemptId: number) => {
    setLoadingAudit(true);
    try {
      const res = await fetch(`/api/admin/prep/test-attempts/${attemptId}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.ok && data) setAuditModal(data);
    } finally {
      setLoadingAudit(false);
    }
  };

  const selectedDocCount = dossier?.resumes?.length ?? 0;
  const selectedTestCount = dossier?.completed_tests?.length ?? 0;
  const selectedCodingCount = dossier?.coding_sessions?.length ?? 0;
  const selectedInterviewCount = dossier?.interviews?.length ?? 0;

  const isPreviewPdf = useMemo(() => {
    if (!previewDoc) return false;
    return (
      previewDoc.file_type?.toLowerCase().includes("pdf") ||
      previewDoc.original_filename?.toLowerCase().endsWith(".pdf")
    );
  }, [previewDoc]);

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <StatCard label="Students" value={summary?.total_students ?? 0} hint={`${summary?.total_users ?? 0} total`} icon={GraduationCap} />
        <StatCard label="Active accounts" value={summary?.active_users ?? 0} icon={Users} />
        <StatCard label="Uploaded docs" value={summary?.total_resumes ?? 0} hint="Resumes & CVs" icon={FileText} />
        <StatCard label="Tests completed" value={summary?.total_completed_tests ?? 0} icon={ClipboardCheck} />
        <StatCard label="Coding sessions" value={summary?.total_coding_sessions ?? 0} icon={Code2} />
        <StatCard label="AI interviews" value={summary?.total_completed_interviews ?? 0} icon={Mic} />
      </div>

      {/* Filters bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3.5 shadow-xs">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student name, email, skills, or filename..."
            className="h-9 rounded-full pl-9"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as "all" | "student" | "admin")}
          className="h-9 rounded-full border bg-background px-3 text-sm"
          aria-label="Filter by role"
        >
          <option value="student">Students only</option>
          <option value="all">All roles</option>
          <option value="admin">Admins only</option>
        </select>

        <select
          value={docFilter}
          onChange={(e) => setDocFilter(e.target.value as "all" | "yes" | "no")}
          className="h-9 rounded-full border bg-background px-3 text-sm"
          aria-label="Filter by uploaded documents"
        >
          <option value="all">Any document status</option>
          <option value="yes">Has uploaded documents</option>
          <option value="no">No documents uploaded</option>
        </select>

        <select
          value={testFilter}
          onChange={(e) => setTestFilter(e.target.value as "all" | "yes" | "no")}
          className="h-9 rounded-full border bg-background px-3 text-sm"
          aria-label="Filter by completed assessments"
        >
          <option value="all">Any test activity</option>
          <option value="yes">Has completed assessments</option>
          <option value="no">No completed assessments</option>
        </select>

        <Button type="button" variant="outline" size="sm" onClick={loadDirectory} className="rounded-full">
          <RefreshCw className={loading ? "animate-spin" : ""} /> Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Main split workspace: Students table on left, full student & document dossier on right */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border bg-card shadow-xs xl:col-span-5">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <p className="text-sm font-semibold">Directory ({users.length})</p>
            <span className="text-xs text-muted-foreground">Select a student to inspect</span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading students...
            </div>
          ) : users.length === 0 ? (
            <div className="px-6 py-14 text-center text-sm text-muted-foreground">
              No students match your current filter. Students appear here automatically once they open{" "}
              <span className="font-medium text-foreground">Interview preparation</span>.
            </div>
          ) : (
            <div className="max-h-[680px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Student</TableHead>
                    <TableHead className="text-right">Docs</TableHead>
                    <TableHead className="text-right pr-4">Tests</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => {
                    const active = u.id === selectedId;
                    return (
                      <TableRow
                        key={u.id}
                        onClick={() => setSelectedId(u.id)}
                        className={`cursor-pointer transition-colors ${active ? "bg-primary/8" : "hover:bg-muted/40"}`}
                      >
                        <TableCell className="pl-4">
                          <div className="flex items-center gap-3">
                            <Avatar className="size-8 shrink-0">
                              <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                                {initials(u.full_name || u.username)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-medium">{u.full_name || u.username}</span>
                                {u.is_admin && <Badge variant="secondary" className="text-[10px]">Admin</Badge>}
                                {!u.is_active && <Badge variant="destructive" className="text-[10px]">Disabled</Badge>}
                              </div>
                              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          <Badge variant={u.stats.resumes_count > 0 ? "outline" : "secondary"}>
                            {u.stats.resumes_count}
                          </Badge>
                        </TableCell>
                        <TableCell className="pr-4 text-right font-mono text-xs">
                          <span className="font-medium">{u.stats.completed_tests_count}</span>
                          {u.stats.avg_test_score !== null && (
                            <span className="ml-1 text-muted-foreground">({u.stats.avg_test_score}%)</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        {/* Right: Detailed Student & Uploaded Documents Dossier */}
        <div className="rounded-2xl border bg-card p-5 shadow-xs xl:col-span-7">
          {!selectedId ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Select a student from the left to view uploaded resumes, ATS & JD scores, test answers, coding submissions, and AI mock interviews.
            </div>
          ) : loadingDossier && !dossier ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading student dossier...
            </div>
          ) : dossier ? (
            <div className="space-y-5">
              {/* Student Profile Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
                <div className="flex items-start gap-3">
                  <Avatar className="size-11">
                    <AvatarFallback className="bg-primary/15 text-sm font-semibold text-primary">
                      {initials(dossier.user.full_name || dossier.user.username)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">{dossier.user.full_name || dossier.user.username}</h2>
                      <Badge variant={dossier.user.is_admin ? "secondary" : "outline"}>
                        {dossier.user.is_admin ? "Admin" : "Student"}
                      </Badge>
                      <Badge variant={dossier.user.is_active ? "outline" : "destructive"}>
                        {dossier.user.is_active ? "Active" : "Disabled"}
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><Mail className="size-3.5" /> {dossier.user.email}</span>
                      {dossier.user.phone && <span className="inline-flex items-center gap-1"><Phone className="size-3.5" /> {dossier.user.phone}</span>}
                      <span>Joined {fmtDate(dossier.user.date_joined)}</span>
                      <span>Last login {fmtDate(dossier.user.last_login)}</span>
                    </div>
                    {(dossier.user.profile?.designation || dossier.user.profile?.education) && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {[dossier.user.profile.designation, dossier.user.profile.education, dossier.user.profile.location]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                </div>

                {!dossier.user.is_admin && (
                  <Button
                    type="button"
                    size="sm"
                    variant={dossier.user.is_active ? "outline" : "default"}
                    disabled={togglingUser}
                    onClick={() => handleToggleActive(dossier.user)}
                    className="rounded-full"
                  >
                    {dossier.user.is_active ? <><UserX /> Disable access</> : <><UserCheck /> Enable access</>}
                  </Button>
                )}
              </div>

              {/* Detail Tabs */}
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "documents", label: `Uploaded Documents (${selectedDocCount})`, icon: FileText },
                  { id: "tests", label: `Completed Tests (${selectedTestCount})`, icon: ClipboardCheck },
                  { id: "coding", label: `Coding Arena (${selectedCodingCount})`, icon: Code2 },
                  { id: "interviews", label: `AI Interviews (${selectedInterviewCount})`, icon: Mic },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <Button
                      key={t.id}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      onClick={() => setActiveTab(t.id as typeof activeTab)}
                      className="rounded-full"
                    >
                      <Icon /> {t.label}
                    </Button>
                  );
                })}
              </div>

              {/* TAB 1: UPLOADED DOCUMENTS */}
              {activeTab === "documents" && (
                <div className="space-y-3">
                  {dossier.resumes.length === 0 ? (
                    <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                      This student has not uploaded any resume documents yet.
                    </div>
                  ) : (
                    dossier.resumes.map((doc) => {
                      const atsScore = Math.round(doc.parsed_data?.ats_analysis?.overall_score ?? doc.resume_score ?? 0);
                      const jdScore = doc.parsed_data?.jd_analysis?.match_score;
                      const parsedSkills = toStringList(doc.parsed_data?.technical_skills);
                      const skills = parsedSkills.length > 0 ? parsedSkills : toStringList(doc.extracted_skills);
                      const missingSkills = toStringList(doc.parsed_data?.jd_analysis?.missing_skills);
                      return (
                        <div key={doc.id} className="rounded-xl border p-4 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-sm">{doc.original_filename || `Resume #${doc.id}`}</span>
                                <Badge variant="outline" className="uppercase text-[10px]">{doc.file_type || "file"}</Badge>
                                <Badge variant={scoreTone(atsScore)}>ATS {atsScore}%</Badge>
                                {typeof jdScore === "number" && (
                                  <Badge variant={scoreTone(jdScore)}>JD Match {Math.round(jdScore)}%</Badge>
                                )}
                              </div>
                              <p className="mt-1 text-xs text-muted-foreground">
                                Uploaded {fmtDate(doc.uploaded_at)}
                                {doc.file_size_bytes ? ` · ${fmtBytes(doc.file_size_bytes)}` : ""}
                                {doc.parsed_data?.full_name ? ` · Candidate: ${doc.parsed_data.full_name}` : ""}
                                {doc.parsed_data?.jd_analysis?.target_role ? ` · Target JD: ${doc.parsed_data.jd_analysis.target_role}` : ""}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {doc.has_file && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setPreviewDoc(doc)}
                                    className="rounded-full"
                                  >
                                    <Eye /> View file
                                  </Button>
                                  <Button asChild size="sm" variant="outline" className="rounded-full">
                                    <a href={`/api/admin/prep/resumes/${doc.id}/download`} download={doc.original_filename}>
                                      <Download /> Download
                                    </a>
                                  </Button>
                                </>
                              )}
                              {doc.raw_text && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setExpandedTextId(expandedTextId === doc.id ? null : doc.id)}
                                  className="rounded-full"
                                >
                                  {expandedTextId === doc.id ? "Hide extracted text" : "Inspect text"}
                                </Button>
                              )}
                            </div>
                          </div>

                          {doc.parsed_data?.professional_summary && (
                            <p className="text-xs leading-relaxed text-muted-foreground">
                              {doc.parsed_data.professional_summary}
                            </p>
                          )}

                          {skills.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {skills.slice(0, 18).map((s, idx) => (
                                <Badge key={`${idx}-${s}`} variant="secondary" className="text-[11px] font-normal">
                                  {s}
                                </Badge>
                              ))}
                              {skills.length > 18 && (
                                <span className="self-center text-xs text-muted-foreground">+{skills.length - 18} more</span>
                              )}
                            </div>
                          )}

                          {missingSkills.length > 0 && (
                            <div className="rounded-lg bg-muted/40 p-2.5 text-xs">
                              <span className="font-medium">JD skills to bridge: </span>
                              <span className="text-muted-foreground">
                                {missingSkills.join(", ")}
                              </span>
                            </div>
                          )}

                          {expandedTextId === doc.id && doc.raw_text && (
                            <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-muted/30 p-3 font-mono text-xs leading-relaxed">
                              {doc.raw_text}
                            </pre>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB 2: COMPLETED TESTS */}
              {activeTab === "tests" && (
                <div className="space-y-3">
                  {dossier.completed_tests.length === 0 ? (
                    <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                      No aptitude or technical tests recorded for this student yet.
                    </div>
                  ) : (
                    dossier.completed_tests.map((t) => (
                      <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm capitalize">{t.category} assessment #{t.id}</span>
                            <Badge variant="outline" className="capitalize text-[10px]">{t.difficulty}</Badge>
                            <Badge variant={scoreTone(t.score)}>Score {t.score}%</Badge>
                            <Badge variant="secondary">Accuracy {t.accuracy}%</Badge>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {t.correct_answers}/{t.total_questions} correct · Marks {t.raw_marks ?? 0}/{t.max_marks ?? 0} · Submitted {fmtDate(t.submitted_at || t.started_at)}
                          </p>
                          {toStringList(t.weak_topics).length > 0 && (
                            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                              Needs focus: {toStringList(t.weak_topics).join(", ")}
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={loadingAudit}
                          onClick={() => openAttemptAudit(t.id)}
                          className="rounded-full"
                        >
                          <ShieldCheck /> Inspect answers
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 3: CODING ARENA */}
              {activeTab === "coding" && (
                <div className="space-y-4">
                  {dossier.coding_sessions.length === 0 && dossier.coding_submissions.length === 0 ? (
                    <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                      No coding sessions or submissions recorded yet.
                    </div>
                  ) : (
                    <>
                      {dossier.coding_sessions.map((cs) => (
                        <div key={cs.id} className="rounded-xl border p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm">Coding Session #{cs.id}</span>
                              <Badge variant="outline" className="capitalize">{cs.difficulty}</Badge>
                              <Badge variant={scoreTone(cs.total_score)}>Score {cs.total_score}%</Badge>
                            </div>
                            <span className="text-xs text-muted-foreground">{fmtDate(cs.started_at)}</span>
                          </div>
                          {cs.problems && cs.problems.length > 0 && (
                            <p className="mt-1.5 text-xs text-muted-foreground">
                              Problems: {cs.problems.map((p) => p.title).join(", ")}
                            </p>
                          )}
                        </div>
                      ))}

                      {dossier.coding_submissions.length > 0 && (
                        <div className="overflow-hidden rounded-xl border">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Problem</TableHead>
                                <TableHead>Language</TableHead>
                                <TableHead>Verdict</TableHead>
                                <TableHead className="text-right">Cases</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {dossier.coding_submissions.map((sub) => (
                                <TableRow key={sub.id}>
                                  <TableCell className="font-medium text-xs">{sub.problem_title}</TableCell>
                                  <TableCell className="text-xs uppercase">{sub.language}</TableCell>
                                  <TableCell>
                                    <Badge variant={sub.verdict === "accepted" ? "default" : "secondary"} className="text-[10px]">
                                      {sub.verdict}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="text-right font-mono text-xs">
                                    {sub.passed_cases}/{sub.total_cases}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* TAB 4: AI INTERVIEWS */}
              {activeTab === "interviews" && (
                <div className="space-y-3">
                  {dossier.interviews.length === 0 ? (
                    <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                      No AI mock interviews taken by this student yet.
                    </div>
                  ) : (
                    dossier.interviews.map((iv) => (
                      <div key={iv.id} className="rounded-xl border p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm capitalize">
                              {iv.interview_type} · {iv.target_role || "General Role"}
                            </span>
                            {iv.target_company && <Badge variant="outline">{iv.target_company}</Badge>}
                            <Badge variant={scoreTone(iv.overall_score)}>Overall {iv.overall_score}%</Badge>
                          </div>
                          <span className="text-xs text-muted-foreground">{fmtDate(iv.started_at)}</span>
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                          <span>Technical: <strong className="text-foreground">{iv.technical_score}%</strong></span>
                          <span>Communication: <strong className="text-foreground">{iv.communication_score}%</strong></span>
                          <span>Confidence: <strong className="text-foreground">{iv.confidence_score}%</strong></span>
                          {iv.resume_filename && <span>Resume used: {iv.resume_filename}</span>}
                        </div>
                        {iv.feedback && (
                          <p className="rounded-lg bg-muted/40 p-2.5 text-xs leading-relaxed text-muted-foreground">
                            {iv.feedback}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate font-semibold">{previewDoc.original_filename}</p>
                <p className="text-xs text-muted-foreground">Uploaded {fmtDate(previewDoc.uploaded_at)}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant="outline" className="rounded-full">
                  <a href={`/api/admin/prep/resumes/${previewDoc.id}/download`} download={previewDoc.original_filename}>
                    <Download /> Download
                  </a>
                </Button>
                <Button asChild size="sm" variant="outline" className="rounded-full">
                  <a href={`/api/admin/prep/resumes/${previewDoc.id}/download?inline=1`} target="_blank" rel="noreferrer">
                    <ExternalLink /> New tab
                  </a>
                </Button>
                <Button type="button" size="icon" variant="ghost" onClick={() => setPreviewDoc(null)}>
                  <X className="size-4" />
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-muted/20 p-4">
              {isPreviewPdf ? (
                <iframe
                  title={previewDoc.original_filename}
                  src={`/api/admin/prep/resumes/${previewDoc.id}/download?inline=1`}
                  className="h-[72vh] w-full rounded-xl border bg-white"
                />
              ) : (
                <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-xl border bg-card p-4 font-mono text-xs leading-relaxed">
                  {previewDoc.raw_text || "Inline preview is available for PDF files. Use Download above to open the original document."}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Question-by-Question Test Audit Modal */}
      {auditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div>
                <p className="font-semibold capitalize">
                  {auditModal.attempt.category} Attempt #{auditModal.attempt.id} — {auditModal.attempt.username}
                </p>
                <p className="text-xs text-muted-foreground">
                  Score {auditModal.attempt.score}% · Accuracy {auditModal.attempt.accuracy}% ({auditModal.attempt.correct_answers}/{auditModal.attempt.total_questions})
                </p>
              </div>
              <Button type="button" size="icon" variant="ghost" onClick={() => setAuditModal(null)}>
                <X className="size-4" />
              </Button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {auditModal.answers.map((ans, idx) => (
                <div key={ans.id} className="rounded-xl border p-3.5 text-sm space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Q{idx + 1} · {ans.section || "General"} {ans.topic ? `(${ans.topic})` : ""}
                    </span>
                    {ans.is_correct ? (
                      <Badge variant="outline" className="gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-3.5" /> Correct ({ans.marks_awarded})
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="gap-1">
                        <XCircle className="size-3.5" /> Wrong ({ans.marks_awarded})
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm font-medium">{ans.question_text}</p>
                  <p className="text-xs text-muted-foreground">
                    Student answer: <strong className="uppercase text-foreground">{ans.selected_option || "Skipped"}</strong> · Correct answer:{" "}
                    <strong className="uppercase text-foreground">{ans.correct_option}</strong>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
