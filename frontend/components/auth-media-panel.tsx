import { Image as ImageIcon } from "lucide-react";

/**
 * Right-hand media column of the shadcn `login-04` block, shared by the
 * sign-in and sign-up cards. It stays an image placeholder until the team
 * adds its own artwork (swap the icon for real artwork at that point).
 */
export function AuthMediaPanel() {
  return (
    <div className="relative hidden items-center justify-center bg-muted md:flex" aria-hidden="true">
      <div className="flex size-32 items-center justify-center rounded-full border border-border/70">
        <div className="flex size-12 items-center justify-center rounded-full border border-border/70 bg-background/60">
          <ImageIcon className="size-5 text-muted-foreground" />
        </div>
      </div>
    </div>
  );
}

