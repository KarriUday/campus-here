"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function FacultyHodToggle({
  facultyId,
  facultyName,
  initialIsHod,
}: {
  facultyId: string;
  facultyName: string;
  initialIsHod: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isHod, setIsHod] = useState(initialIsHod);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      const next = !isHod;
      const res = await fetch("/api/admin/faculty/hod", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facultyId, isHod: next }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Could not update HOD status",
          description: json.error,
        });
        return;
      }
      setIsHod(next);
      toast({
        tone: "success",
        title: next ? "HOD access granted" : "HOD access removed",
        description: `${facultyName} ${next ? "can now view" : "no longer sees"} the Top 10 Branch Leaderboard.`,
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      size="sm"
      variant={isHod ? "primary" : "secondary"}
      loading={busy}
      onClick={toggle}
    >
      {isHod ? "HOD" : "Grant HOD"}
    </Button>
  );
}
