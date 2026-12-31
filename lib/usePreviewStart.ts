import { useCallback, useState } from "react";

// Leave the static form disabled until it mounts in the visitor's browser.
export function usePreviewStart() {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const formRef = useCallback((form: HTMLFormElement | null) => {
    if (form) setStartedAt(Date.now());
  }, []);
  return { startedAt, formRef };
}
