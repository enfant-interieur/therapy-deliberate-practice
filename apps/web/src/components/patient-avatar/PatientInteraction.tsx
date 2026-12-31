import type { ReactNode } from "react";
import { NarrationContext, type Narration } from "./narration";

// The optional scene can control the same player even though the prompt and
// response form remain independent of the scene's loading and visibility.
export function PatientInteraction({
  narration,
  children,
}: {
  narration: Narration;
  children: ReactNode;
}) {
  return (
    <NarrationContext value={narration}>
      <div className="practice-conversation min-w-0">{children}</div>
    </NarrationContext>
  );
}
