"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { errorCodeOf, errorMessageOf, getApi } from "@/lib/api/api-client";
import type { ReauthGrant } from "@/lib/types";

/**
 * Password confirmation for sensitive actions (email change, sign out other
 * devices, deleting data, deleting the account).
 *
 * `withReauth(action)` runs `action(token)` with a fresh grant from the API.
 * Without a valid grant it asks for the password first; if the server still
 * answers `reauth_required` the grant is dropped and the user is asked
 * again. The grant lives only in memory and expires after a few minutes.
 */
export function useReauth() {
  const grant = React.useRef<ReauthGrant | null>(null);
  const pending = React.useRef<{ run: (token: string) => Promise<void>; cancel: () => void } | null>(null);
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");

  const withReauth = React.useCallback(
    <T,>(why: string, action: (token: string) => Promise<T>): Promise<T | undefined> => {
      const ask = () =>
        new Promise<T | undefined>((resolve, reject) => {
          pending.current = {
            // The action's result or error goes back to the caller.
            run: (token) => action(token).then(resolve, reject),
            cancel: () => resolve(undefined),
          };
          setReason(why);
          setOpen(true);
        });

      const current = grant.current;
      if (current && new Date(current.expiresAt).getTime() - Date.now() > 15_000) {
        return action(current.token).catch((error: unknown) => {
          if (errorCodeOf(error) !== "reauth_required") throw error;
          grant.current = null;
          return ask();
        });
      }
      return ask();
    },
    [],
  );

  const dialog = (
    <ReauthDialog
      open={open}
      reason={reason}
      onCancel={() => {
        setOpen(false);
        pending.current?.cancel();
        pending.current = null;
      }}
      onConfirmed={async (next) => {
        grant.current = next;
        const job = pending.current;
        pending.current = null;
        setOpen(false);
        await job?.run(next.token);
      }}
    />
  );

  return { withReauth, dialog };
}

function ReauthDialog({
  open,
  reason,
  onCancel,
  onConfirmed,
}: {
  open: boolean;
  reason: string;
  onCancel: () => void;
  onConfirmed: (grant: ReauthGrant) => Promise<void>;
}) {
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const close = () => {
    setPassword("");
    setError(null);
    onCancel();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await getApi().account.reauthenticate(password);
      setPassword("");
      // Errors from the protected action itself surface in the caller.
      await onConfirmed(next).catch(() => undefined);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4" aria-hidden />
              Confirm it&apos;s you
            </DialogTitle>
            <DialogDescription>{reason || "Enter your password to continue."}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="reauth-password" className="text-sm font-medium">
              Password
            </label>
            <Input
              id="reauth-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "reauth-error" : undefined}
            />
            {error ? (
              <p id="reauth-error" role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner className="size-4" /> : null}
              Confirm
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
