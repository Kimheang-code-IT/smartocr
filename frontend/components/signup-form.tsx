"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AuthMediaPanel } from "@/components/auth-media-panel";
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
import { useSession } from "@/lib/session";
import { ROUTES } from "@/lib/config/env";

/**
 * Signup screen adapted from the installed `signup-04` block with demo
 * validation and OAuth labelled demo-only (never a real flow).
 */
export function SignupForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { signup } = useSession();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [error, setError] = React.useState<string | undefined>(undefined);
  const [pending, setPending] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    const failure = await signup(name, email, password);
    if (failure) {
      setPending(false);
      setError(failure);
      return;
    }
    toast.success("Account created — welcome to SmartOCR");
  };

  return (
    <div className={cn("flex flex-col gap-3", className)} {...props}>
      <Card className="overflow-hidden p-0">
        <CardContent className="grid p-0 md:grid-cols-2">
          <form className="p-5 md:p-6" onSubmit={handleSubmit} noValidate>
            <FieldGroup className="gap-4 **:data-[slot=field]:gap-2">
              <div className="flex flex-col items-center gap-1 text-center">
                <h1 className="text-xl font-bold">Create your account</h1>
                <p className="text-sm text-balance text-muted-foreground">
                  Set up your SmartOCR workspace
                </p>
              </div>
              <Field>
                <FieldLabel htmlFor="name">Full name</FieldLabel>
                <Input
                  id="name"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.currentTarget.value)}
                  required
                  aria-invalid={!!error}
                />
              </Field>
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
                <Field className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="password">Password</FieldLabel>
                    <PasswordInput
                      id="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.currentTarget.value)}
                      required
                      aria-invalid={!!error}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="confirm-password">Confirm password</FieldLabel>
                    <PasswordInput
                      id="confirm-password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.currentTarget.value)}
                      required
                      aria-invalid={!!error}
                    />
                  </Field>
                </Field>
                <FieldDescription>Must be at least 8 characters long.</FieldDescription>
                {error ? <FieldError>{error}</FieldError> : null}
              </Field>
              <Field>
                <Button type="submit" disabled={pending}>
                  {pending ? "Creating account…" : "Create Account"}
                </Button>
              </Field>
              <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">
                Or continue with
              </FieldSeparator>
              <AuthSocialButtons action="Sign up" />
              <FieldDescription className="text-center">
                Already have an account? <Link href={ROUTES.login}>Sign in</Link>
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
