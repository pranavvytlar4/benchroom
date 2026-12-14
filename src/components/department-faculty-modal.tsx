"use client";

import { useEffect } from "react";
import { MailPlus, X } from "lucide-react";
import { motion } from "motion/react";
import { AddFacultyPanel } from "@/components/add-faculty-panel";

interface DepartmentFacultyModalProps {
  organizationId: string;
  departmentId: string;
  departmentLabel: string;
  onClose: () => void;
  onChanged?: () => void;
}

export function DepartmentFacultyModal({
  organizationId,
  departmentId,
  departmentLabel,
  onClose,
  onChanged,
}: DepartmentFacultyModalProps) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Manage department faculty"
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 6 }}
        transition={{ type: "spring", stiffness: 380, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-bg-elev text-ink shadow-[0_24px_70px_-14px_rgba(0,0,0,0.85)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/30 bg-accent/15 text-accent">
              <MailPlus className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                Department Faculty Assignment
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                {departmentLabel} — faculty added here see only this department
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-ink-muted transition hover:bg-bg-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5">
          <AddFacultyPanel
            organizationId={organizationId}
            lockedDepartmentId={departmentId}
            variant="modal"
            onChanged={onChanged}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}
