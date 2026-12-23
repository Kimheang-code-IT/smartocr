"use client";

import * as React from "react";
import { Download, FileX, History, Trash2, UserX } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useReauth } from "@/components/settings/reauth";
import {
  PrefsGate,
  SectionHeader,
  SettingGroup,
  SettingRow,
  UnsupportedNote,
  useSavePreference,
} from "@/components/settings/shared";
import { errorMessageOf, getApi } from "@/lib/api/api-client";
import { downloadTextFile } from "@/lib/formatters";
import { usePreferences, useT } from "@/lib/preferences";
import { RETENTION_DAYS, TRASH_RETENTION_DAYS, type RetentionDays, type TrashRetentionDays } from "@/lib/preferences-schema";
import { useSession } from "@/lib/session";

type Destructive = "history" | "documents" | "account" | null;

const retentionLabel = (days: number) => (days === 0 ? "Until I delete them" : days === 365 ? "1 year" : `${days} days`);

export function PrivacySection() {
  return (
    <PrefsGate>
      <PrivacyForm />
    </PrefsGate>
  );
}

function PrivacyForm() {
  const t = useT();
  const { prefs } = usePreferences();
  const { session, endLocally } = useSession();
  const save = useSavePreference();
  const { withReauth, dialog } = useReauth();
  const [confirm, setConfirm] = React.useState<Destructive>(null);
  const [typedEmail, setTypedEmail] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const p = prefs.privacy;
  const email = session?.user.email ?? "";

  const exportData = async () => {
    setBusy("export");
    try {
      const data = await getApi().account.exportData();
      downloadTextFile(`smartocr-my-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
      toast.success("Your data was exported");
    } catch (err) {
      toast.error(errorMessageOf(err));
    } finally {
      setBusy(null);
    }
  };

  const run = async (kind: Exclude<Destructive, null>) => {
    setConfirm(null);
    setBusy(kind);
    try {
      if (kind === "history") {
        const result = await withReauth("Confirm your password to clear your OCR history.", (token) =>
          getApi().account.clearOcrHistory(token),
        );
        if (result) toast.success(`Cleared ${result.removed} finished OCR run${result.removed === 1 ? "" : "s"}`);
      } else if (kind === "documents") {
        const result = await withReauth("Confirm your password to delete your documents.", (token) =>
          getApi().account.deleteOwnDocuments(token),
        );
        if (result) toast.success(`Deleted ${result.removed} document${result.removed === 1 ? "" : "s"} you own`);
      } else {
        const done = await withReauth("Confirm your password to delete your account.", async (token) => {
          await getApi().account.deleteAccount({ confirmEmail: typedEmail }, token);
          return true;
        });
        if (done) {
          toast.success("Your account was deleted");
          endLocally();
        }
      }
    } catch (err) {
      toast.error(errorMessageOf(err));
    } finally {
      setBusy(null);
      setTypedEmail("");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <SectionHeader
        title={t("settings.privacy")}
        description="What SmartOCR keeps about you, and how to export or delete it. Actions here only affect your own data."
      />

      <SettingGroup title="Data use">
        <SettingRow
          label="Product analytics"
          htmlFor="pref-analytics"
          description="SmartOCR doesn't collect analytics yet. This records your choice so none is collected without your consent."
        >
          <Switch id="pref-analytics" checked={p.analytics} onCheckedChange={(checked) => void save({ privacy: { analytics: checked } })} />
        </SettingRow>
        <SettingRow label="Keep OCR history" htmlFor="pref-ocr-retention" description="Finished OCR runs on your documents older than this are removed.">
          <Select value={String(p.ocrHistoryDays)} onValueChange={(v) => v && void save({ privacy: { ocrHistoryDays: Number(v) as RetentionDays } })}>
            <SelectTrigger id="pref-ocr-retention" className="w-48">
              <SelectValue>{(v: string) => retentionLabel(Number(v))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {RETENTION_DAYS.map((days) => (
                <SelectItem key={days} value={String(days)}>
                  {retentionLabel(days)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow label="Empty my trash after" htmlFor="pref-trash-retention" description="Documents you moved to the trash are deleted for good after this.">
          <Select value={String(p.trashDays)} onValueChange={(v) => v && void save({ privacy: { trashDays: Number(v) as TrashRetentionDays } })}>
            <SelectTrigger id="pref-trash-retention" className="w-48">
              <SelectValue>{(v: string) => retentionLabel(Number(v))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {TRASH_RETENTION_DAYS.map((days) => (
                <SelectItem key={days} value={String(days)}>
                  {retentionLabel(days)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="Your data">
        <SettingRow label="Export my data" description="Profile, preferences, sign-in history and the list of your documents and OCR runs, as JSON.">
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void exportData()}>
            {busy === "export" ? <Spinner className="size-4" /> : <Download className="size-4" aria-hidden />}
            Export
          </Button>
        </SettingRow>
        <SettingRow label="Clear my OCR history" description="Removes finished OCR runs on documents you own. The documents stay.">
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setConfirm("history")}>
            {busy === "history" ? <Spinner className="size-4" /> : <History className="size-4" aria-hidden />}
            Clear…
          </Button>
        </SettingRow>
        <SettingRow label="Delete my documents" description="Permanently deletes documents you own. Documents other members own are not affected.">
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setConfirm("documents")}>
            {busy === "documents" ? <Spinner className="size-4" /> : <FileX className="size-4" aria-hidden />}
            Delete…
          </Button>
        </SettingRow>
        <SettingRow label="Delete my account" description="Signs you out everywhere and removes your profile and preferences. This can't be undone.">
          <Button size="sm" variant="destructive" disabled={busy !== null} onClick={() => setConfirm("account")}>
            {busy === "account" ? <Spinner className="size-4" /> : <UserX className="size-4" aria-hidden />}
            Delete account…
          </Button>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="Policies">
        <SettingRow label="Privacy Policy" description="Not published yet. It will be linked here before public launch.">
          <Button size="sm" variant="ghost" disabled>
            Not available
          </Button>
        </SettingRow>
        <SettingRow label="Terms of Service" description="Not published yet. It will be linked here before public launch.">
          <Button size="sm" variant="ghost" disabled>
            Not available
          </Button>
        </SettingRow>
      </SettingGroup>

      <UnsupportedNote>
        Some records are kept even after deletion: audit logs (security), invoices and payments (billing and tax law).
        They are never included in these actions.
      </UnsupportedNote>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => (!open ? (setConfirm(null), setTypedEmail("")) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "history" ? "Clear your OCR history?" : confirm === "documents" ? "Delete your documents?" : "Delete your account?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "history"
                ? "Finished OCR runs on documents you own are removed. You'll need to run OCR again to see results."
                : confirm === "documents"
                  ? "Every document you own is permanently deleted, including those in the trash. Shared documents owned by other members stay."
                  : "Your profile, preferences and sessions are deleted and you're signed out. Documents you own stay in the workspace for its owners. If you're the only owner, transfer ownership first."}{" "}
              You&apos;ll confirm your password next.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirm === "account" ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="confirm-delete-email" className="text-sm">
                Type <span className="font-mono">{email}</span> to confirm
              </label>
              <Input
                id="confirm-delete-email"
                autoComplete="off"
                value={typedEmail}
                onChange={(event) => setTypedEmail(event.target.value)}
              />
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={confirm === "account" && typedEmail.trim().toLowerCase() !== email.toLowerCase()}
              onClick={() => confirm && void run(confirm)}
            >
              <Trash2 className="size-4" aria-hidden />
              {confirm === "history" ? "Clear history" : confirm === "documents" ? "Delete documents" : "Delete account"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {dialog}
    </div>
  );
}
