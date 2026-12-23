"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { AuthSocialButtons } from "@/components/auth-social-buttons";
import { PasswordInput } from "@/components/shared/password-input";
import { AuthMediaPanel } from "@/components/auth-media-panel";
import { RUNTIME } from "@/lib/config/runtime";
import { useSession } from "@/lib/session";
import { APP_NAME, ROUTES } from "@/lib/config/env";

/**
 * Login screen adapted from the installed `login-04` block: SmartOCR
 * branding, demo validation/loading/complete states and OAuth labelled as
 * demo-only (never a real authorization flow, spec §4.1).
 */
export function LoginForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { login } = useSession();
  // Demo accounts are only pre-filled/advertised when demo auth is enabled
  // (development, or an explicit NEXT_PUBLIC_SMARTOCR_DEMO=true build).
  const [email, setEmail] = React.useState(RUNTIME.demoAuth ? "demo@smartocr.local" : "");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | undefined>(undefined);
  const [pending, setPending] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    setPending(true);
    const failure = await login(email, password);
    if (failure) {
      setPending(false);
      setError(failure);
      return;
    }
    // Stay pending: the auth layout now routes the user by role.
    toast.success("Signed in to SmartOCR");
  };

  return (
    <div className={cn("flex flex-col gap-3", className)} {...props}>
      <Card className="overflow-hidden p-0">
        <CardContent className="grid p-0 md:grid-cols-2">
          <form className="p-5 md:p-6" onSubmit={handleSubmit} noValidate>
            <FieldGroup className="gap-4 **:data-[slot=field]:gap-2">
              <div className="flex flex-col items-center gap-1 text-center">
                <h1 className="text-xl font-bold">Welcome back</h1>
                <p className="text-sm text-balance text-muted-foreground">
                  Sign in to your {APP_NAME} workspace
                </p>
              </div>
              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.currentTarget.value)}
                  required
                  aria-invalid={!!error}
                />
              </Field>
              <Field>
                <div className="flex items-center">
                  <FieldLabel htmlFor="password">Password</FieldLabel>
                  <Link
                    href={ROUTES.forgotPassword}
                    className="ml-auto text-sm underline-offset-2 hover:underline"
                  >
                    Forgot your password?
                  </Link>
                </div>
                <PasswordInput
                  id="password"
                  placeholder="Minimum 8 characters"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.currentTarget.value)}
                  required
                  aria-invalid={!!error}
                />
                {error ? (
                  <FieldError>{error}</FieldError>
                ) : RUNTIME.configError ? (
                  <FieldError>{RUNTIME.configError}</FieldError>
                ) : RUNTIME.demoAuth ? (
                  <FieldDescription>
                    Demo: any password of 8+ characters works. Admin: admin@smartocr.local
                  </FieldDescription>
                ) : null}
              </Field>
              <Field>
                <Button type="submit" disabled={pending} className="w-full">
                  {pending ? "Signing in…" : "Sign in"}
                </Button>
              </Field>
              <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">
                Or continue with
              </FieldSeparator>
              <AuthSocialButtons action="Login" />
              <FieldDescription className="text-center">
                Don&apos;t have an account? <Link href={ROUTES.signup}>Sign up</Link>
              </FieldDescription>
            </FieldGroup>
          </form>
          <AuthMediaPanel />
        </CardContent>
      </Card>
      <FieldDescription className="px-4 text-center text-xs text-foreground/70">
        By continuing, you agree to our Terms of Service and Privacy Policy.
      </FieldDescription>
    </div>
  )
}
