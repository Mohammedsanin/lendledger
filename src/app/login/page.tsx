import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1 text-center">
          <div className="mx-auto mb-3 grid size-10 place-items-center rounded-xl bg-primary/15 text-lg font-bold text-primary">L</div>
          <h1 className="text-xl font-semibold">LendLedger</h1>
          <p className="text-sm text-muted-foreground">Sign in with your admin account</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
