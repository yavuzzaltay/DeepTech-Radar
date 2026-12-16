import type { ReactNode } from "react";
import { sanitizeExternalUrl } from "@/domain/sanitize";

export function ExternalLink({ href, children }: { href: string | null | undefined; children: ReactNode }) {
  const safe = sanitizeExternalUrl(href);
  if (!safe) return <span className="text-muted">{children}</span>;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer" className="underline decoration-hairline underline-offset-2">
      {children}
    </a>
  );
}
