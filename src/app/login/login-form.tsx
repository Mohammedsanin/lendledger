"use client";

import { useFormState } from "react-dom";
import { signIn } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { Card, CardContent, Field, Input } from "@/components/ui/primitives";

export function LoginForm() {
  const [error, action] = useFormState(signIn, null);
  return (
    <Card>
      <CardContent className="pt-5">
        <form action={action} className="space-y-4">
          <Field label="Email">
            <Input name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label="Password">
            <Input name="password" type="password" autoComplete="current-password" required />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <SubmitButton className="w-full" pendingText="Signing in…">
            Sign in
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
