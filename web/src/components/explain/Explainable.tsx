"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/i18n/LocaleContext";
import { glossaryEntry, type MetricKey } from "@/i18n/metricGlossary";

export interface ScoreLine {
  label: string;
  detail: string;
}

export interface ScoreEvidence {
  label: string;
  href?: string | null;
}

const headings = {
  tr: { what: "Ne ölçer", how: "Nasıl hesaplanır", read: "Nasıl yorumlanır", anatomy: "Canlı skor röntgeni" },
  en: { what: "What it measures", how: "How it is calculated", read: "How to interpret", anatomy: "Live score anatomy" },
} as const;

function placePopover(anchor: DOMRect): CSSProperties {
  const width = Math.min(360, window.innerWidth - 16);
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
  const below = anchor.bottom + 6;
  const flip = below + 280 > window.innerHeight;
  return {
    position: "fixed",
    left,
    top: flip ? Math.max(8, anchor.top - 6) : below,
    transform: flip ? "translateY(-100%)" : undefined,
    width,
    maxHeight: "75vh",
    overflowY: "auto",
    zIndex: 70,
  };
}

function ExplainShell({
  metricKey,
  score,
  breakdown,
  evidence,
  children,
}: {
  metricKey: MetricKey;
  score?: boolean;
  breakdown?: ScoreLine[];
  evidence?: ScoreEvidence[];
  children: ReactNode;
}) {
  const { locale } = useI18n();
  const entry = glossaryEntry(locale, metricKey);
  const copy = headings[locale];
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const show = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) setStyle(placePopover(rect));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPinned(false);
        setOpen(false);
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setPinned(false);
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-explain-key={metricKey}
        data-explain-score={score ? "true" : undefined}
        aria-expanded={open}
        aria-describedby={open ? titleId : undefined}
        className={score ? "num underline decoration-dotted decoration-[#71717A] underline-offset-2" : "inline-flex items-center gap-1 text-left underline decoration-dotted decoration-[#71717A] underline-offset-2"}
        onMouseEnter={show}
        onMouseLeave={() => {
          if (!pinned) setOpen(false);
        }}
        onFocus={show}
        onClick={(event) => {
          event.stopPropagation();
          setPinned((current) => !current);
          show();
        }}
      >
        {children}
        {score ? null : <span aria-hidden className="text-[11px] text-muted">?</span>}
      </button>
      {open
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              id={titleId}
              data-explain-popover={metricKey}
              style={style}
              className="rounded-sm border border-[#3F3F46] bg-[#18181B] p-3 text-left font-sans text-[12px] leading-5 text-[#F4F4F5]"
              onMouseEnter={() => setOpen(true)}
              onMouseLeave={() => {
                if (!pinned) setOpen(false);
              }}
            >
              <p className="mb-1 font-medium text-[#38BDF8]">{entry.title}</p>
              <p><span className="text-[#A1A1AA]">{copy.what}: </span>{entry.whatItMeasures}</p>
              <p className="mt-1"><span className="text-[#A1A1AA]">{copy.how}: </span>{entry.howItsCalculated}</p>
              <p className="mt-1"><span className="text-[#A1A1AA]">{copy.read}: </span>{entry.howToInterpret}</p>
              {breakdown && breakdown.length > 0 ? (
                <div className="mt-2 border-t border-[#3F3F46] pt-2">
                  <p className="mb-1 text-[11px] font-medium text-[#A1A1AA]">{copy.anatomy}</p>
                  <ul className="space-y-1">
                    {breakdown.map((line) => (
                      <li key={`${line.label}-${line.detail}`} className="num flex flex-col border-b border-[#27272A]/60 pb-1 text-[11px] last:border-b-0 last:pb-0">
                        <span className="text-[#A1A1AA]">{line.label}</span>
                        <span className="text-[#F4F4F5]">{line.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {evidence && evidence.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {evidence.map((item) => (
                    <li key={item.label}>
                      {item.href ? (
                        <a href={item.href} target="_blank" rel="noopener noreferrer" className="underline">{item.label}</a>
                      ) : (
                        item.label
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export function ExplainableLabel({ metricKey, children }: { metricKey: MetricKey; children?: ReactNode }) {
  const { locale } = useI18n();
  const entry = glossaryEntry(locale, metricKey);
  return <ExplainShell metricKey={metricKey}>{children ?? entry.title}</ExplainShell>;
}

export function ExplainableScore({
  metricKey,
  breakdown,
  evidence,
  children,
}: {
  metricKey: MetricKey;
  breakdown?: ScoreLine[];
  evidence?: ScoreEvidence[];
  children: ReactNode;
}) {
  return (
    <ExplainShell metricKey={metricKey} score breakdown={breakdown} evidence={evidence}>
      {children}
    </ExplainShell>
  );
}
