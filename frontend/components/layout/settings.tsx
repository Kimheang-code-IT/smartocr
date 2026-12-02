"use client";

import * as React from "react";

// ── Settings system (provider + single dialog) ─────────────────────────────
// One file: SettingsProvider/useSettings (context) + SettingsDialog (UI).

import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { useTheme } from "next-themes";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  DatabaseIcon,
  File02Icon,
  Globe02Icon,
  NotificationIcon,
  PaintBoardIcon,
  Settings05Icon,
  Shield02Icon,
  CodeIcon,
  UserAccountIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { getApi, useMockQuery } from "@/lib/api/api-client";
import { resetDemoData } from "@/lib/mock/db";
import { useSession } from "@/lib/session";
import { useAssistant } from "@/components/assistant/assistant-context";
import { formatDateTime } from "@/lib/formatters";
import { ROUTES } from "@/lib/config/env";
import type { Preferences } from "@/lib/types";
import Link from "next/link";

/**
 * Settings dialog adapted from the installed `sidebar-13` block (internal
 * sidebar + centered modal). One dialog, opened from the main sidebar and
 * the profile menu; no standalone settings route (spec §10).
 */

const SECTIONS = [
  { id: "profile", label: "Profile", icon: <HugeiconsIcon icon={UserAccountIcon} strokeWidth={2} /> },
  { id: "account", label: "Account & Security", icon: <HugeiconsIcon icon={Shield02Icon} strokeWidth={2} /> },
  { id: "appearance", label: "Appearance", icon: <HugeiconsIcon icon={PaintBoardIcon} strokeWidth={2} /> },
  { id: "language", label: "Language & Region", icon: <HugeiconsIcon icon={Globe02Icon} strokeWidth={2} /> },
  { id: "notifications", label: "Notifications", icon: <HugeiconsIcon icon={NotificationIcon} strokeWidth={2} /> },
  { id: "documents", label: "Document Preferences", icon: <HugeiconsIcon icon={File02Icon} strokeWidth={2} /> },
  { id: "developer", label: "Developer & API", icon: <HugeiconsIcon icon={CodeIcon} strokeWidth={2} /> },
  { id: "privacy", label: "Privacy & Data", icon: <HugeiconsIcon icon={DatabaseIcon} strokeWidth={2} /> },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

export function SettingsDialog() {
  const { setOpen, initialSection } = useSettings();
  const [section, setSection] = React.useState<SectionId>((initialSection as SectionId) ?? "profile");
  const { data: prefs, loading } = useMockQuery(() => getApi().preferences.get(), []);
  // The editable draft is derived from saved prefs until the user edits,
  // which avoids seeding state in effects and makes Cancel trivial.
  const [draftOverride, setDraftOverride] = React.useState<Preferences | null>(null);
  const [confirmClose, setConfirmClose] = React.useState(false);
  const [confirmReset, setConfirmReset] = React.useState(false);
  const { theme, setTheme } = useTheme();

  const prefsValue = prefs ?? null;
  const draft = draftOverride ?? prefsValue;
  const dirty =
    !!prefsValue && !!draft && JSON.stringify(prefsValue) !== JSON.stringify(draft);

  const handleOpenChange = (next: boolean) => {
    if (!next && dirty) {
      setConfirmClose(true);
      return;
    }
    setOpen(next);
  };

  const save = async () => {
    if (!draft) return;
    const saved = await getApi().preferences.set(draft);
    setDraftOverride(saved);
    toast.success("Settings saved");
  };

  const cancel = () => {
    setDraftOverride(null);
  };

  const currentLabel = SECTIONS.find((s) => s.id === section)?.label ?? "Settings";

  return (
    <>
      <Dialog open onOpenChange={handleOpenChange}>
        <DialogContent className="overflow-hidden p-0 md:max-h-135 md:max-w-180 lg:max-w-205">
          <DialogTitle className="sr-only">Settings</DialogTitle>
          <DialogDescription className="sr-only">
            Configure your SmartOCR preferences.
          </DialogDescription>
          <SidebarProvider className="items-start">
            <Sidebar collapsible="none" className="hidden md:flex">
              <SidebarHeader className="p-2">
                <div className="flex items-center gap-2 px-2 py-1 text-sm font-medium">
                  <HugeiconsIcon icon={Settings05Icon} strokeWidth={2} className="size-4" />
                  Settings
                </div>
              </SidebarHeader>
              <SidebarContent>
                <SidebarGroup>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {SECTIONS.map((item) => (
                        <SidebarMenuItem key={item.id}>
                          <SidebarMenuButton
                            isActive={section === item.id}
                            onClick={() => setSection(item.id)}
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              </SidebarContent>
            </Sidebar>
            <main className="flex h-130 min-w-0 flex-1 flex-col overflow-hidden">
              <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
                {/* Mobile section picker — the internal sidebar is hidden on small screens */}
                <Select value={section} onValueChange={(v) => setSection((v ?? "profile") as SectionId)}>
                  <SelectTrigger className="md:hidden" size="sm" aria-label="Settings section">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SECTIONS.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Breadcrumb className="hidden md:flex">
                  <BreadcrumbList>
                    <BreadcrumbItem>
                      <BreadcrumbLink render={<button type="button" onClick={() => setSection("profile")} />}>
                        Settings
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem>
                      <BreadcrumbPage>{currentLabel}</BreadcrumbPage>
                    </BreadcrumbItem>
                  </BreadcrumbList>
                </Breadcrumb>
                <div className="ml-auto flex items-center gap-2">
                  {dirty ? (
                    <>
                      <Button variant="ghost" size="sm" onClick={cancel}>
                        Cancel
                      </Button>
                      <Button size="sm" onClick={() => void save()}>
                        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-4" />
                        Save changes
                      </Button>
                    </>
                  ) : null}
                </div>
              </header>
              <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 pt-4">
                {loading || !draft ? (
                  <p className="text-sm text-muted-foreground">Loading preferences…</p>
                ) : section === "profile" ? (
                  <ProfileSection />
                ) : section === "account" ? (
                  <AccountSection />
                ) : section === "appearance" ? (
                  <FieldGroup className="max-w-xl">
                    <Field>
                      <FieldLabel>Theme</FieldLabel>
                      <Select value={theme ?? "system"} onValueChange={(v) => setTheme(v ?? "system")}>
                        <SelectTrigger aria-label="Theme">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="light">Light</SelectItem>
                          <SelectItem value="dark">Dark</SelectItem>
                          <SelectItem value="system">System</SelectItem>
                        </SelectContent>
                      </Select>
                      <FieldDescription>
                        Applied immediately through the app theme provider.
                      </FieldDescription>
                    </Field>
                  </FieldGroup>
                ) : section === "language" ? (
                  <FieldGroup className="max-w-xl">
                    <Field>
                      <FieldLabel htmlFor="pref-locale">Language</FieldLabel>
                      <Select
                        value={draft.locale}
                        onValueChange={(v) => setDraftOverride({ ...draft, locale: v as Preferences["locale"] })}
                      >
                        <SelectTrigger id="pref-locale" aria-label="Language">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="en">English</SelectItem>
                          <SelectItem value="km" disabled>
                            ភាសាខ្មែរ (Khmer)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FieldDescription>
                        Khmer is supported architecturally (Unicode filenames, fonts, sorting),
                        but translations are not added in this milestone.
                      </FieldDescription>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="pref-tz">Time zone</FieldLabel>
                      <Select
                        value={draft.timezone}
                        onValueChange={(v) => setDraftOverride({ ...draft, timezone: v ?? "UTC" })}
                      >
                        <SelectTrigger id="pref-tz" aria-label="Time zone">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="UTC">UTC (default)</SelectItem>
                          <SelectItem value="Asia/Phnom_Penh">Asia/Phnom_Penh</SelectItem>
                        </SelectContent>
                      </Select>
                      <FieldDescription>
                        Timestamps are stored in UTC; localized rendering arrives with the
                        FastAPI milestone.
                      </FieldDescription>
                    </Field>
                  </FieldGroup>
                ) : section === "notifications" ? (
                  <FieldGroup className="max-w-xl">
                    <Field>
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <FieldLabel htmlFor="pref-email-notifications">
                            Email notifications
                          </FieldLabel>
                          <FieldDescription>
                            Notify me when OCR jobs finish or fail.
                          </FieldDescription>
                        </div>
                        <Switch
                          id="pref-email-notifications"
                          checked={draft.emailNotifications}
                          onCheckedChange={(checked) => setDraftOverride({ ...draft, emailNotifications: checked })}
                        />
                      </div>
                      <FieldDescription>
                        Email delivery is not connected yet.
                      </FieldDescription>
                    </Field>
                  </FieldGroup>
                ) : section === "documents" ? (
                  <FieldGroup className="max-w-xl">
                    <Field>
                      <FieldLabel htmlFor="pref-default-view">
                        Default Documents view
                      </FieldLabel>
                      <Select
                        value={draft.defaultDocumentsView}
                        onValueChange={(v) =>
                          setDraftOverride({ ...draft, defaultDocumentsView: v as Preferences["defaultDocumentsView"] })
                        }
                      >
                        <SelectTrigger id="pref-default-view" aria-label="Default Documents view">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="list">List</SelectItem>
                          <SelectItem value="grid">Grid</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <FieldLabel htmlFor="pref-ocr-autorun">Run OCR on upload</FieldLabel>
                          <FieldDescription>Queue OCR automatically for new uploads.</FieldDescription>
                        </div>
                        <Switch
                          id="pref-ocr-autorun"
                          checked={draft.ocrAutoRunOnUpload}
                          onCheckedChange={(checked) => setDraftOverride({ ...draft, ocrAutoRunOnUpload: checked })}
                        />
                      </div>
                    </Field>
                    <Field>
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <FieldLabel htmlFor="pref-sample-captions">Show sample-data captions</FieldLabel>
                          <FieldDescription>
                            Keep sample-data captions visible on simulated metrics.
                          </FieldDescription>
                        </div>
                        <Switch
                          id="pref-sample-captions"
                          checked={draft.showSampleCaptions}
                          onCheckedChange={(checked) => setDraftOverride({ ...draft, showSampleCaptions: checked })}
                        />
                      </div>
                    </Field>
                  </FieldGroup>
                ) : section === "developer" ? (
                  <FieldGroup className="max-w-xl">
                    <Field>
                      <FieldLabel>Developer platform</FieldLabel>
                      <FieldDescription>
                        Explore the OCR API reference, API keys and usage in the developer
                        console.
                      </FieldDescription>
                      <div>
                        <Button variant="outline" size="sm" render={<Link href={ROUTES.apiKeys} onClick={() => setOpen(false)} />}>
                          Open API platform
                        </Button>
                      </div>
                    </Field>
                    <Field>
                      <FieldLabel>Reset workspace data</FieldLabel>
                      <FieldDescription>
                        Restores the seeded records (documents, folders, jobs, keys, chats).
                        Uploaded browser files cannot be restored.
                      </FieldDescription>
                      <div>
                        <Button variant="destructive" size="sm" onClick={() => setConfirmReset(true)}>
                          Reset workspace data…
                        </Button>
                      </div>
                    </Field>
                  </FieldGroup>
                ) : (
                  <PrivacySection />
                )}
              </div>
            </main>
          </SidebarProvider>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved settings?</AlertDialogTitle>
            <AlertDialogDescription>
              You have unsaved preference changes. Closing now discards them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                cancel();
                setConfirmClose(false);
                setOpen(false);
              }}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset all workspace data?</AlertDialogTitle>
            <AlertDialogDescription>
              Documents, folders, jobs, API keys and conversations return to their seeded
              records. This action does not touch any real backend.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                resetDemoData();
                setDraftOverride(null);
                setConfirmReset(false);
                toast.success("Workspace data reset to seeded records");
              }}
            >
              Reset workspace data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ProfileSection() {
  const { session } = useSession();
  return (
    <FieldGroup className="max-w-xl">
      <Field>
        <FieldLabel htmlFor="profile-name">Full name</FieldLabel>
        <Input id="profile-name" value={session?.user.name ?? ""} readOnly />
        <FieldDescription>
          Profile editing arrives with real accounts.
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="profile-email">Email</FieldLabel>
        <Input id="profile-email" value={session?.user.email ?? ""} readOnly />
      </Field>
      <Field>
        <FieldLabel>Role</FieldLabel>
        <p className="text-sm capitalize text-muted-foreground">{session?.user.role}</p>
        <FieldDescription>
          Roles are simulated for UX and are not actual authorization.
        </FieldDescription>
      </Field>
    </FieldGroup>
  );
}

function AccountSection() {
  const { session } = useSession();
  return (
    <FieldGroup className="max-w-xl">
      <Field>
        <FieldLabel>Signed in</FieldLabel>
        <p className="text-sm text-muted-foreground">
          {session ? `Since ${formatDateTime(session.signInAt)}` : "Not signed in"}
        </p>
      </Field>
      <Field>
        <FieldLabel>Sign-in provider</FieldLabel>
        <p className="text-sm text-muted-foreground">Password sign-in — OAuth/OIDC not connected yet.</p>
        <FieldDescription>
          Production login will use OAuth 2.0/OIDC.
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel>Password</FieldLabel>
        <p className="text-sm text-muted-foreground">
          Password change is disabled — no credentials are stored client-side.
        </p>
      </Field>
    </FieldGroup>
  );
}

function PrivacySection() {
  return (
    <FieldGroup className="max-w-xl">
      <Field>
        <FieldLabel>Data storage</FieldLabel>
        <p className="text-sm text-muted-foreground">
          Workspace data lives in a local in-memory repository in your browser tab and
          resets to the seeded records on refresh. No real personal data, documents or secrets are
          stored or transmitted.
        </p>
      </Field>
      <Field>
        <FieldLabel>Data deletion</FieldLabel>
        <p className="text-sm text-muted-foreground">
          Deleting items moves them to the demo trash; “Delete forever” only removes mock
          records. Use “Reset workspace data” (Developer & API) to restore the seeds.
        </p>
      </Field>
    </FieldGroup>
  );
}

/**
 * Hosts the ONE centered Settings dialog (sidebar-13 pattern) opened from
 * the main sidebar and the profile menu — there is no standalone settings
 * route (spec §10). Opening it dismisses the global assistant sheet first
 * (which keeps its draft), and the dialog mounts fresh so the requested
 * section is always honoured.
 */

interface SettingsContextValue {
  open: boolean;
  openSettings: (section?: string) => void;
  setOpen: (open: boolean) => void;
  initialSection: string;
}

const SettingsContext = React.createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpenState] = React.useState(false);
  const [initialSection, setInitialSection] = React.useState("profile");
  const { setOpen: setAssistantOpen } = useAssistant();

  const setOpen = React.useCallback((next: boolean) => {
    if (next) {
      // Avoid the assistant sheet and settings dialog overlaying each other.
      setAssistantOpen(false);
    }
    setOpenState(next);
  }, [setAssistantOpen]);

  const openSettings = React.useCallback(
    (section?: string) => {
      setInitialSection(section ?? "profile");
      setOpen(true);
    },
    [setOpen],
  );

  const value: SettingsContextValue = { open, openSettings, setOpen, initialSection };

  return (
    <SettingsContext.Provider value={value}>
      {children}
      {open ? <SettingsDialog /> : null}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = React.useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside SettingsProvider");
  return ctx;
}

