"use client";

import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Upload, X, CircleAlert, File } from "lucide-react";
import { UPLOAD_LIMITS } from "@/lib/config/env";
import { getApi } from "@/lib/api/api-client";
import { fileExtension, formatBytes } from "@/lib/formatters";
import type { Document } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Upload flow (spec §5.5): drag & drop + file picker, accepted extension and
 * 10 MB cap, per-file progress and explicit errors, optional auto-OCR queue.
 * Browser files live as in-memory object URLs only; refresh loses them and
 * the dialog says so.
 */

type PendingFile = {
  id: string;
  file: File;
  objectUrl: string;
  error?: string;
  progress: number;
  uploaded?: Document;
};

function validateFile(file: File): string | undefined {
  const ext = fileExtension(file.name);
  if (!ext) return "Files without an extension are not accepted.";
  if (!UPLOAD_LIMITS.acceptedExtensions.includes(ext as never)) {
    return `“.${ext}” is not supported. Accepted: ${UPLOAD_LIMITS.acceptedExtensions.join(", ")}.`;
  }
  if (file.size > UPLOAD_LIMITS.maxFileBytes) {
    return `Exceeds the ${formatBytes(UPLOAD_LIMITS.maxFileBytes)} demo limit (${formatBytes(file.size)}).`;
  }
  return undefined;
}

function toPending(files: File[]): PendingFile[] {
  return files.map((file) => ({
    id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    objectUrl: URL.createObjectURL(file),
    error: validateFile(file),
    progress: 0,
  }));
}

export function UploadDialog({
  open,
  onOpenChange,
  parentId,
  defaultAutoRun,
  initialFiles,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parentId: string | null;
  defaultAutoRun: boolean;
  /** Files dropped onto the Documents page; remount (key) to apply new ones. */
  initialFiles?: File[];
}) {
  const [pendingFiles, setPendingFiles] = React.useState<PendingFile[]>(() =>
    initialFiles?.length
      ? toPending(initialFiles.slice(0, UPLOAD_LIMITS.maxFilesPerBatch))
      : [],
  );
  const [autoRun, setAutoRun] = React.useState(defaultAutoRun);
  const [uploading, setUploading] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const addFiles = React.useCallback((files: FileList | File[]) => {
    setPendingFiles((prev) => {
      const remaining = UPLOAD_LIMITS.maxFilesPerBatch - prev.length;
      if (remaining <= 0) {
        toast.warning(`Up to ${UPLOAD_LIMITS.maxFilesPerBatch} files per batch (demo limit).`);
        return prev;
      }
      const incoming = Array.from(files);
      if (incoming.length > remaining) {
        toast.warning(
          `Showing the first ${remaining} file(s) — up to ${UPLOAD_LIMITS.maxFilesPerBatch} files per batch (demo limit).`,
        );
      }
      return [...prev, ...toPending(incoming.slice(0, remaining))];
    });
  }, []);

  // Reset the queue each time the dialog opens (state adjusted during render).
  const [lastOpen, setLastOpen] = React.useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setPendingFiles([]);
      setAutoRun(defaultAutoRun);
    }
  }

  const removeFile = (id: string) => {
    setPendingFiles((prev) => {
      const found = prev.find((f) => f.id === id);
      if (found) URL.revokeObjectURL(found.objectUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const startUpload = async () => {
    const valid = pendingFiles.filter((f) => !f.error);
    if (valid.length === 0) {
      toast.error("No valid files to upload. Remove the rejected files first.");
      return;
    }
    setUploading(true);
    const uploadedDocs: Document[] = [];
    try {
      for (const entry of valid) {
        // Simulated, deterministic progress so states are visible.
        for (const step of [35, 70, 100]) {
          await new Promise((r) => setTimeout(r, 120));
          setPendingFiles((prev) =>
            prev.map((f) => (f.id === entry.id ? { ...f, progress: step } : f)),
          );
        }
        try {
          const doc = await getApi().documents.upload({
            name: entry.file.name,
            mimeType: entry.file.type,
            sizeBytes: entry.file.size,
            parentId,
            source: "upload",
            objectUrl: entry.objectUrl,
          });
          uploadedDocs.push(doc);
          setPendingFiles((prev) =>
            prev.map((f) => (f.id === entry.id ? { ...f, uploaded: doc } : f)),
          );
          if (autoRun) {
            await getApi().ocr.start(doc.id);
          }
        } catch (err) {
          setPendingFiles((prev) =>
            prev.map((f) =>
              f.id === entry.id
                ? { ...f, error: err instanceof Error ? err.message : "Upload failed." }
                : f,
            ),
          );
        }
      }
      const failed = valid.length - uploadedDocs.length;
      if (uploadedDocs.length > 0) {
        toast.success(
          `${uploadedDocs.length} file(s) uploaded to the demo library${autoRun ? " — OCR queued" : ""}.`,
        );
        if (failed > 0) {
          toast.warning(`${failed} file(s) could not be uploaded — see the list for reasons.`);
        }
        onOpenChange(false);
      } else if (failed > 0) {
        toast.error("Uploads failed — check the errors shown for each file.");
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload files</DialogTitle>
          <DialogDescription>
            Accepted: {UPLOAD_LIMITS.acceptedExtensions.join(", ")} up to{" "}
            {formatBytes(UPLOAD_LIMITS.maxFileBytes)} each. Files chosen from your device
            preview for this session only and are lost on refresh.
          </DialogDescription>
        </DialogHeader>

        <div
          className={cn(
            "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
            dragActive ? "border-primary bg-primary/5" : "border-border",
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
          }}
          role="button"
          tabIndex={0}
          aria-label="Add files by dropping them here or pressing Enter to browse"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
        >
          <Upload className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">Drop files here or click to browse</p>
          <p className="text-xs text-muted-foreground">
            Sample documents stay available after refresh; device files are session-only.
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="sr-only"
            aria-hidden
            tabIndex={-1}
            accept={UPLOAD_LIMITS.acceptedExtensions.map((e) => `.${e}`).join(",")}
            onChange={(e) => {
              if (e.currentTarget.files?.length) addFiles(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
        </div>

        {pendingFiles.length > 0 ? (
          <div className="max-h-48 space-y-2 overflow-y-auto">
            {pendingFiles.map((entry) => (
              <div key={entry.id} className="rounded-xl border p-2.5">
                <div className="flex items-center gap-2">
                  <File className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-sm">{entry.file.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatBytes(entry.file.size)}
                  </span>
                  {entry.uploaded ? (
                    <span className="shrink-0 text-xs text-emerald-600 dark:text-emerald-400">
                      Done
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${entry.file.name}`}
                      onClick={() => removeFile(entry.id)}
                    >
                      <X className="size-3" />
                    </Button>
                  )}
                </div>
                {entry.error ? (
                  <p className="mt-1 flex items-start gap-1 text-xs text-red-600 dark:text-red-400">
                    <CircleAlert className="mt-0.5 size-3 shrink-0" />
                    {entry.error}
                  </p>
                ) : (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={entry.uploaded ? 100 : entry.progress} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-150"
                      style={{ width: `${entry.uploaded ? 100 : entry.progress}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Switch id="upload-auto-ocr" checked={autoRun} onCheckedChange={setAutoRun} />
            <label htmlFor="upload-auto-ocr" className="text-sm">
              Run OCR after upload
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={uploading}>
            Cancel
          </Button>
          <Button onClick={() => void startUpload()} disabled={uploading || pendingFiles.every((f) => f.error)}>
            {uploading ? "Uploading…" : `Upload ${pendingFiles.filter((f) => !f.error).length || ""} file(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

