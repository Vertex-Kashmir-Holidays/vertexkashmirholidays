import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authAllowingPending } from "@/lib/auth";
import { isStaff } from "@/lib/rbac";
import { ForceChangePasswordForm } from "@/components/account/ForceChangePasswordForm";

export const metadata: Metadata = { title: "Set your password" };
export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const session = await authAllowingPending();
  if (!session?.user) redirect("/login");

  if (session.user.mfaPending) redirect("/admin/mfa");
  // Already set their own password — nothing forced to do here.
  if (!session.user.mustChangePassword) {
    redirect(isStaff(session.user.role) ? "/admin/dashboard" : "/account");
  }

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold text-foreground sm:text-2xl">
          Set your password
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          You signed in with a temporary password. For your security, please choose a new password.
          You&apos;ll then sign in again with it.
        </p>
      </div>
      <ForceChangePasswordForm />
    </div>
  );
}
