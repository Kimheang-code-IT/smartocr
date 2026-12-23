"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * Forgot-password screen: intentionally minimal in the demo. Submitting
 * explains that no email service is connected (spec §4.1 honesty rule).
 */
export function ForgotPasswordForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const [email, setEmail] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.includes("@")) {
      toast.error("Enter a valid email address to continue.");
      return;
    }
    setSubmitted(true);
    toast.info("Password reset email is not connected", {
      description: "In production this would send an OIDC password-reset link.",
    });
  };

  return (
    <div className={cn("mx-auto flex w-full max-w-sm flex-col gap-6", className)} {...props}>
      <Card className="p-6">
        <CardContent>
          <FieldGroup>
            <h1 data-slot="card-title" className="font-heading font-medium text-xl">
              Reset your password
            </h1>
            <CardDescription>
              Enter your account email and we would send a reset link. The email service
              is not connected yet.
            </CardDescription>
            <form onSubmit={handleSubmit} noValidate>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="reset-email">Email</FieldLabel>
                  <Input
                    id="reset-email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.currentTarget.value)}
                    required
                  />
                  <FieldDescription>
                    {submitted
                      ? "A real reset email would be sent here."
                      : "Submitting shows what would happen; nothing is sent."}
                  </FieldDescription>
                </Field>
                <Field>
                  <Button type="submit" className="w-full">
                    Send reset link
                  </Button>
                </Field>
                <FieldDescription className="text-center">
                  Remembered it? <Link href="/login">Back to sign in</Link>
                </FieldDescription>
              </FieldGroup>
            </form>
          </FieldGroup>
        </CardContent>
      </Card>
    </div>
  );
}
