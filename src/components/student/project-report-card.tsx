"use client";

import { FileText, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";

export type StudentReportSnapshot = {
  filename: string;
  extractedChars: number;
  updatedAt: string;
  textPreview: string;
} | null;

export function ProjectReportCard({
  groupId,
  initialReport,
  aiScoreOutOf50,
}: {
  groupId: string;
  initialReport: StudentReportSnapshot;
  aiScoreOutOf50?: number | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [report, setReport] = useState<StudentReportSnapshot>(initialReport);
  const [file, setFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [uploading, setUploading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!file && !pastedText.trim()) {
      toast({
        tone: "warning",
        title: "No report selected",
        description: "Choose a .pdf/.txt report or paste the report text.",
      });
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.set("groupId", groupId);
      if (file) form.set("file", file);
      if (pastedText.trim()) form.set("text", pastedText.trim());

      const res = await fetch("/api/reports/project", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Report upload failed",
          description: data.error ?? "Could not save project report.",
        });
        return;
      }

      setReport({
        filename: data.report.filename,
        extractedChars: data.report.extractedChars,
        updatedAt: data.report.updatedAt,
        textPreview: pastedText.trim().slice(0, 800),
      });
      setFile(null);
      setPastedText("");
      toast({
        tone: "success",
        title: "Project report saved",
        description: `Extracted ${data.report.extractedChars.toLocaleString()} characters for AI evaluation.`,
      });
      router.refresh();
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card className="mt-6">
      <CardHeader
        title="Project Report Upload (PDF)"
        subtitle="Upload your synopsis or project report PDF. The extracted text is used by HOD & Admin for the 10-criteria AI evaluation."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {report ? (
              <Badge tone="success">Uploaded · {report.filename}</Badge>
            ) : (
              <Badge tone="neutral">Not uploaded yet</Badge>
            )}
            {typeof aiScoreOutOf50 === "number" && (
              <Badge tone="info">AI Score: {aiScoreOutOf50.toFixed(1)} / 50</Badge>
            )}
          </div>
        }
      />
      <CardBody className="space-y-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="border-border-subtle rounded-xl border border-dashed p-4">
            <label className="text-ink flex flex-col gap-2 text-sm font-medium">
              <span>Select Report File (.pdf or .txt, max 10 MB)</span>
              <input
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="text-ink-secondary file:bg-surface file:text-ink hover:file:bg-border-subtle block w-full text-xs file:mr-3 file:rounded-full file:border-0 file:px-4 file:py-2 file:text-xs file:font-medium"
              />
            </label>
            {file && (
              <p className="text-ink-secondary mt-2 flex items-center gap-1.5 text-xs">
                <FileText className="size-3.5" aria-hidden />
                Selected: {file.name} ({Math.round(file.size / 1024)} KB)
              </p>
            )}
          </div>

          <Textarea
            label="Or paste report text (fallback for scanned PDFs)"
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="Paste abstract, methodology, architecture, results, and conclusion if your PDF is scanned..."
            className="min-h-24"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-ink-tertiary text-xs">
              {report
                ? `Last saved: ${report.filename} (${report.extractedChars.toLocaleString()} chars)`
                : "Upload anytime — even after group lock."}
            </p>
            <Button
              type="submit"
              loading={uploading}
              icon={<Upload className="size-3.5" aria-hidden />}
            >
              {report ? "Replace Report" : "Upload Report"}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
