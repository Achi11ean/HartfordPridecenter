import { useEffect, useState } from "react";

export const POD_API =
  "https://singspacebackend.onrender.com/api/podcasts";

export const PROFILE_LABELS = {
  artist: "Artist",
  host: "Host / DJ",
  venue: "Venue",
  organizer: "Organizer",
  patron: "Patron",
  pride: "Pride",
  admin: "Encorbit admin",
  pride_admin: "Pride team member",
};

// ─── Validate external HTTPS URLs ─────────────────────

export function safePodUrl(value) {
  if (
    typeof value !== "string" ||
    /[\\\s\x00-\x1f]/.test(value)
  ) {
    return null;
  }

  try {
    const u = new URL(value);

    return u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      u.hostname
      ? u.href
      : null;
  } catch {
    return null;
  }
}

// ─── Normalize API base ────────────────────────────────

export function podApiBase(base = POD_API) {
  const clean = String(base || POD_API)
    .trim()
    .replace(/\/+$/, "");

  return clean.endsWith("/api/podcasts")
    ? clean
    : `${clean}/api/podcasts`;
}

// ─── Build correct Flask endpoint URLs ─────────────────

export function podApiUrl(base = POD_API, path = "") {
  const root = podApiBase(base);

  const cleanPath = String(path || "")
    .replace(/^\/+/, "");

  // Root endpoint.
  if (!cleanPath) {
    return root;
  }

  // Query-only requests must not introduce a slash.
  if (cleanPath.startsWith("?")) {
    return `${root}${cleanPath}`;
  }

  // Normalize route paths without modifying query values.
  const queryIndex = cleanPath.indexOf("?");

  const route = (
    queryIndex === -1
      ? cleanPath
      : cleanPath.slice(0, queryIndex)
  ).replace(/\/+$/, "");

  const query =
    queryIndex === -1
      ? ""
      : cleanPath.slice(queryIndex);

  return `${root}${route ? `/${route}` : ""}${query}`;
}

// ─── Shared API request handler ────────────────────────

export async function podRequest(
  base,
  path,
  {
    token,
    body,
    method = "GET",
    signal,
    version,
  } = {}
) {
  const controller = new AbortController();
  const cancel = () => controller.abort();

  signal?.addEventListener("abort", cancel, {
    once: true,
  });

  if (signal?.aborted) {
    controller.abort();
  }

  const timer = setTimeout(cancel, 20000);

  try {
    const response = await fetch(
      podApiUrl(base, path),
      {
        method,
        signal: controller.signal,

        headers: {
          Accept: "application/json",

          ...(token
            ? { Authorization: `Bearer ${token}` }
            : {}),

          ...(body != null
            ? { "Content-Type": "application/json" }
            : {}),

          ...(version != null
            ? { "If-Match": String(version) }
            : {}),
        },

        ...(body != null
          ? { body: JSON.stringify(body) }
          : {}),
      }
    );

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const error = new Error(
        data?.error ||
          `Podcasts could not load (${response.status}). Please try again.`
      );

      error.status = response.status;

      throw error;
    }

    if (!data || typeof data !== "object") {
      throw new Error(
        "The podcast server returned an invalid response."
      );
    }

    return data;

  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) {
      throw new Error(
        "The connection timed out. Please try again."
      );
    }

    throw error;

  } finally {
    clearTimeout(timer);

    signal?.removeEventListener("abort", cancel);
  }
}

// ─── Debounced search input ────────────────────────────

export function usePodDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(
      () => setDebounced(value),
      delay
    );

    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

// ─── Session-aware API resource hook ───────────────────

export function usePodResource(
  base,
  path,
  token,
  revision = 0,
  enabled = true
) {
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!enabled) {
      setState(null);
      return;
    }

    const controller = new AbortController();

    const key = {
      base,
      path,
      token,
      revision,
    };

    setState({
      ...key,
      data: null,
      loading: true,
      error: "",
    });

    podRequest(base, path, {
      token,
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({
            ...key,
            data,
            loading: false,
            error: "",
          });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setState({
            ...key,
            data: null,
            loading: false,
            error:
              error.message ||
              "Could not load podcasts.",
          });
        }
      });

    return () => controller.abort();

  }, [base, path, token, revision, enabled]);

  if (!enabled) {
    return {
      data: null,
      loading: false,
      error: "",
    };
  }

  // Never display results belonging to a previous session.
  if (
    !state ||
    state.base !== base ||
    state.path !== path ||
    state.token !== token ||
    state.revision !== revision
  ) {
    return {
      data: null,
      loading: true,
      error: "",
    };
  }

  return {
    data: state.data,
    loading: state.loading,
    error: state.error,
  };
}