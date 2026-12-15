import type { ReactNode } from "react";
import { useText } from "@/features/store/ui";
import { say } from "./shared";
import type { Message } from "./validation";

// Shared form pieces of the staff catalog screens (products and brands).

export function Feedback({
  error,
  ok,
}: {
  error: Message | null;
  ok?: string;
}) {
  const text = useText();
  if (error)
    return (
      <p
        role="alert"
        className="border border-destructive p-3 text-sm text-destructive"
      >
        {say(text, error)}
      </p>
    );
  if (ok)
    return (
      <p
        role="status"
        className="border-s-4 border-primary bg-accent p-3 text-sm"
      >
        {ok}
      </p>
    );
  return null;
}

export function FieldError({ error }: { error?: Message | undefined }) {
  const text = useText();
  return error ? (
    <span className="block text-xs text-destructive">{say(text, error)}</span>
  ) : null;
}

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: Message | undefined;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-semibold">{label}</span>
      {children}
      <FieldError error={error} />
    </label>
  );
}
