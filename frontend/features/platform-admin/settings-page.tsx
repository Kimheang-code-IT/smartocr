"use client";

import * as React from "react";
import { toast } from "sonner";

import { AdminCard, DraftBadge, MissingApiNotice } from "@/components/admin/admin-ui";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useStoredState } from "@/hooks/use-stored-state";
import { WORKSPACE_ROLE_LABEL } from "@/lib/permissions";
import type { UserRole } from "@/lib/types";
import { isEmail } from "@/lib/validation";

/**
 * /admin/settings — platform settings DRAFT, saved in this browser only.
 * None of these values is enforced until the settings API exists; the page
 * says so instead of pretending the switches work.
 */

type PlatformSettings = {
  platformName: string;
  supportEmail: string;
  allowSignup: boolean;
  defaultInviteRole: UserRole;
  maintenanceMode: boolean;
  maintenanceMessage: string;
};

const SETTINGS_KEY = "smartocr.admin.settings.v1";
const DEFAULTS: PlatformSettings = {
  platformName: "SmartOCR",
  supportEmail: "",
  allowSignup: true,
  defaultInviteRole: "member",
  maintenanceMode: false,
  maintenanceMessage: "",
};

export function AdminSettingsPage() {
  const [saved, setSaved] = useStoredState<PlatformSettings>(SETTINGS_KEY, DEFAULTS);
  // Local form copy; `base` remembers which saved value the form started from.
  const [form, setForm] = React.useState(saved);
  const [base, setBase] = React.useState(saved);
  if (saved !== base) {
    setBase(saved);
    setForm(saved);
  }
  const [touched, setTouched] = React.useState(false);
  const set = <K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const errors = {
    platformName: !form.platformName.trim() ? "Name is required." : null,
    supportEmail: form.supportEmail.trim() && !isEmail(form.supportEmail) ? "Enter a valid email or leave it empty." : null,
    maintenanceMessage:
      form.maintenanceMode && !form.maintenanceMessage.trim() ? "Add the message users should see." : null,
  };
  const invalid = Object.values(errors).some(Boolean);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  return (
    <AppPageLayout>
      <form
        noValidate
        className="flex max-w-3xl flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          setTouched(true);
          if (invalid) {
            toast.error("Fix the highlighted fields first.");
            return;
          }
          setSaved({ ...form, platformName: form.platformName.trim(), supportEmail: form.supportEmail.trim() });
          toast.success("Settings saved as a draft in this browser");
        }}
      >
        <PageHeader
          className="pb-0"
          title={
            <span className="flex items-center gap-2">
              Settings <DraftBadge>Not enforced</DraftBadge>
            </span>
          }
          description="Platform-wide defaults. Saved in this browser until the settings API exists."
          actions={
            <>
              <Button type="button" variant="ghost" disabled={!dirty} onClick={() => setForm(saved)}>
                Discard
              </Button>
              <Button type="submit" disabled={!dirty}>
                Save draft
              </Button>
            </>
          }
        />

        <AdminCard title="General">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={touched && !!errors.platformName}>
              <FieldLabel htmlFor="set-name">Platform name</FieldLabel>
              <Input id="set-name" value={form.platformName} maxLength={60} onChange={(e) => set("platformName", e.currentTarget.value)} />
              {touched && errors.platformName ? <FieldError>{errors.platformName}</FieldError> : null}
            </Field>
            <Field data-invalid={touched && !!errors.supportEmail}>
              <FieldLabel htmlFor="set-support">Support email</FieldLabel>
              <Input
                id="set-support"
                type="email"
                value={form.supportEmail}
                placeholder="Not published yet"
                onChange={(e) => set("supportEmail", e.currentTarget.value)}
              />
              {touched && errors.supportEmail ? <FieldError>{errors.supportEmail}</FieldError> : null}
            </Field>
          </div>
        </AdminCard>

        <AdminCard title="Access">
          <div className="flex flex-col gap-5">
            <label className="flex items-start justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Allow self sign-up</span>
                <span className="block text-xs text-muted-foreground">When off, people can only join by invitation.</span>
              </span>
              <Switch checked={form.allowSignup} onCheckedChange={(v) => set("allowSignup", v)} />
            </label>
            <Field>
              <FieldLabel htmlFor="set-role">Default role for invites</FieldLabel>
              <Select value={form.defaultInviteRole} onValueChange={(v) => v && set("defaultInviteRole", v as UserRole)}>
                <SelectTrigger id="set-role" className="w-48">
                  <SelectValue>{(v: UserRole) => WORKSPACE_ROLE_LABEL[v]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(["member", "viewer"] as UserRole[]).map((r) => (
                    <SelectItem key={r} value={r}>
                      {WORKSPACE_ROLE_LABEL[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>Owner can&apos;t be a default — it must be granted on purpose.</FieldDescription>
            </Field>
          </div>
        </AdminCard>

        <AdminCard title="Maintenance">
          <div className="flex flex-col gap-4">
            <label className="flex items-start justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Maintenance mode</span>
                <span className="block text-xs text-muted-foreground">Show a banner and pause new OCR jobs.</span>
              </span>
              <Switch checked={form.maintenanceMode} onCheckedChange={(v) => set("maintenanceMode", v)} />
            </label>
            <Field data-invalid={touched && !!errors.maintenanceMessage}>
              <FieldLabel htmlFor="set-maint">Banner message</FieldLabel>
              <Textarea
                id="set-maint"
                rows={2}
                maxLength={200}
                disabled={!form.maintenanceMode}
                value={form.maintenanceMessage}
                onChange={(e) => set("maintenanceMessage", e.currentTarget.value)}
              />
              {touched && errors.maintenanceMessage ? <FieldError>{errors.maintenanceMessage}</FieldError> : null}
            </Field>
          </div>
        </AdminCard>

        <MissingApiNotice
          title="Settings are not applied"
          description="Sign-up, invite defaults and maintenance mode must be enforced by the backend. Saving here only keeps a draft in this browser."
          endpoints={["GET /api/v1/admin/settings", "PUT /api/v1/admin/settings"]}
        />
      </form>
    </AppPageLayout>
  );
}
