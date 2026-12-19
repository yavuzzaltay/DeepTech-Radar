import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExternalLink } from "@/components/external-link";

describe("ExternalLink", () => {
  it("renders a hardened anchor for safe public http and https urls", () => {
    render(
      <>
        <ExternalLink href="https://example.com/docs?ref=1">Docs</ExternalLink>
        <ExternalLink href="http://public.example.org/page">Public HTTP</ExternalLink>
      </>,
    );

    const httpsLink = screen.getByRole("link", { name: "Docs" });
    expect(httpsLink).toHaveAttribute("href", "https://example.com/docs?ref=1");
    expect(httpsLink).toHaveAttribute("target", "_blank");
    expect(httpsLink).toHaveAttribute("rel", "noopener noreferrer");

    const httpLink = screen.getByRole("link", { name: "Public HTTP" });
    expect(httpLink).toHaveAttribute("href", "http://public.example.org/page");
  });

  it("falls back to a muted span for unsafe, private, or empty urls", () => {
    const blocked = [
      { label: "JS", href: "javascript:alert(1)" },
      { label: "Data", href: "data:text/html,<script>alert(1)</script>" },
      { label: "Loopback", href: "http://127.0.0.1:8080/admin" },
      { label: "Localhost", href: "http://localhost:3000" },
      { label: "Private10", href: "http://10.0.0.5/internal" },
      { label: "Creds", href: "https://user:pass@example.com" },
      { label: "NullHref", href: null },
      { label: "UndefinedHref", href: undefined },
    ];

    render(
      <div>
        {blocked.map((item) => (
          <ExternalLink key={item.label} href={item.href}>
            {item.label}
          </ExternalLink>
        ))}
      </div>,
    );

    expect(screen.queryAllByRole("link")).toHaveLength(0);
    for (const item of blocked) {
      const node = screen.getByText(item.label);
      expect(node.tagName).toBe("SPAN");
      expect(node).toHaveClass("text-muted");
    }
  });
});
