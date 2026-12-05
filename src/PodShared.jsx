import React, { useEffect, useRef, useState } from "react";
import {
  Headphones,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  X,
  Radio,
  RotateCcw,
} from "lucide-react";

import { PROFILE_LABELS, safePodUrl } from "./podApi";
import "./EncorbitPod.css";

// ─── Secure internal profile links ───────────────────

function safeProfilePath(value) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\s\x00-\x1f]/.test(value)
  ) {
    return null;
  }

  return value;
}

// ─── Animated waveform ────────────────────────────────

export function PodWave({ small = false }) {
  return (
    <div
      className={`ep-wave ${small ? "ep-wave-small" : ""}`}
      aria-hidden="true"
    >
      {Array.from({ length: 31 }, (_, i) => (
        <i
          key={i}
          style={{
            "--bar": `${16 + ((i * 17 + 23) % 64)}%`,
            "--delay": `${i * -0.09}s`,
          }}
        />
      ))}
    </div>
  );
}

// ─── Loading experience ───────────────────────────────

export function PodLoading({ compact = false }) {
  return (
    <div
      className={`ep-loading ${
        compact ? "ep-loading-compact" : ""
      }`}
      role="status"
    >
      <div className="ep-loading-orbit">
        <Headphones size={42} strokeWidth={1.3} />
      </div>

      <span className="ep-eyebrow">ENCORBIT POD</span>

      <h2>
        Good company.
        <br />
        <em>One conversation away.</em>
      </h2>

      <PodWave small />

      <p>Tuning into your next favorite…</p>
    </div>
  );
}

// ─── Error messages ───────────────────────────────────

export function PodError({
  message = "Something went wrong. Please try again.",
  retry,
}) {
  return (
    <div className="ep-error" role="alert">
      <p>{message || "Something went wrong."}</p>

      {typeof retry === "function" && (
        <button
          type="button"
          className="ep-btn"
          onClick={retry}
        >
          <RotateCcw size={16} />
          Try again
        </button>
      )}
    </div>
  );
}

// ─── Podcast cover artwork ───────────────────────────

export function PodCover({ item, className = "" }) {
  const url = safePodUrl(item?.cover_url);
  const [brokenUrl, setBrokenUrl] = useState(null);

  const title =
    item?.title || "Your next great conversation";

  return (
    <div className={`ep-cover ${className}`}>
      {url && brokenUrl !== url ? (
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBrokenUrl(url)}
        />
      ) : (
        <div className="ep-cover-art">
          <span className="ep-cover-brand">
            ENCORBIT / POD
          </span>

          <Radio size={52} strokeWidth={1} />

          <strong>{title}</strong>

          <PodWave small />
        </div>
      )}
    </div>
  );
}

// ─── Universal podcast owner profiles ─────────────────

export function PodOwners({ owners = [] }) {
  const profiles = Array.isArray(owners)
    ? owners.filter(
        owner =>
          owner &&
          owner.profile_type &&
          owner.profile_id != null
      )
    : [];

  if (!profiles.length) return null;

  return (
    <div className="ep-owners">
      {profiles.map(owner => {
        const key =
          `${owner.profile_type}:${owner.profile_id}`;

        const name =
          typeof owner.name === "string" &&
          owner.name.trim()
            ? owner.name.trim()
            : "Unavailable profile";

        const label =
          PROFILE_LABELS[owner.profile_type] ||
          owner.profile_type;

        const url = safeProfilePath(owner.url);

        const content = (
          <>
            <span
              className="ep-avatar"
              aria-hidden="true"
            >
              {name.charAt(0).toUpperCase()}
            </span>

            <span>
              {name}
              <small>{label}</small>
            </span>
          </>
        );

        return url ? (
          <a key={key} href={url}>
            {content}
            <ArrowUpRight size={14} />
          </a>
        ) : (
          <span key={key}>{content}</span>
        );
      })}
    </div>
  );
}

// ─── Accessible podcast dialogs ───────────────────────

export function PodDialog({
  title,
  onClose,
  children,
  wide = false,
  busy = false,
}) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);

  closeRef.current = onClose;

  useEffect(() => {
    const element = ref.current;

    if (!element) return;

    const previous = document.activeElement;
    const oldOverflow = document.body.style.overflow;

    if (!element.open) {
      element.showModal();
    }

    document.body.style.overflow = "hidden";

    return () => {
      if (element.open) element.close();

      document.body.style.overflow = oldOverflow;

      if (previous?.isConnected) {
        previous.focus?.();
      }
    };
  }, []);

  function requestClose() {
    if (!busy) closeRef.current?.();
  }

  function handleBackdrop(event) {
    if (busy || event.target !== event.currentTarget) {
      return;
    }

    const rect =
      event.currentTarget.getBoundingClientRect();

    const outside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;

    if (outside) requestClose();
  }

  return (
    <dialog
      ref={ref}
      className={`ep ep-dialog ${
        wide ? "ep-dialog-wide" : ""
      }`}
      aria-label={title || "Podcast dialog"}
      aria-busy={busy}
      onCancel={event => {
        event.preventDefault();
        requestClose();
      }}
      onClick={handleBackdrop}
    >
      <button
        className="ep-icon ep-close"
        type="button"
        aria-label="Close dialog"
        disabled={busy}
        onClick={requestClose}
      >
        <X size={21} />
      </button>

      {children}
    </dialog>
  );
}

// ─── Pagination ───────────────────────────────────────

export function PodPager({
  page = 1,
  pages = 0,
  onChange,
}) {
  const total = Number(pages);
  const current = Number(page);

  if (
    !Number.isInteger(total) ||
    !Number.isInteger(current) ||
    total < 2 ||
    typeof onChange !== "function"
  ) {
    return null;
  }

  return (
    <nav
      className="ep-pager"
      aria-label="Podcast pages"
    >
      <button
        className="ep-btn"
        type="button"
        disabled={current <= 1}
        onClick={() =>
          onChange(Math.max(1, current - 1))
        }
      >
        <ChevronLeft size={16} />
        Previous
      </button>

      <span aria-live="polite">
        {current} / {total}
      </span>

      <button
        className="ep-btn"
        type="button"
        disabled={current >= total}
        onClick={() =>
          onChange(Math.min(total, current + 1))
        }
      >
        Next
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}