import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import emailjs from "@emailjs/browser";
import { useAuth } from "./AuthContext";
import { useArtistAuth } from "./ArtistContext";
import { useOrganizerAdmin } from "./OrganizerAdminContext";
import { usePrideAuth } from "./PrideAuthContext";
const CLOUD_NAME = "dcw0wqlse";
const UPLOAD_PRESET = "karaoke";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const DEFAULT_BASE = "https://singspacebackend.onrender.com";
const PREFIX = "/api/ticketing";
// Create a separate EmailJS receipt template and paste its ID here.
// To Email: {{customer_email}} | From Name: Encorbit
// From Email: your connected service's default sender | Reply To: blank
// Subject: Your Encorbit tickets — {{order_number}}
// HTML body (double braces escape customer text):
// <h2>Your tickets are confirmed!</h2><p>Hello {{customer_name}},</p>
// <p>{{event_name}}<br>{{performance_date}}<br>{{event_timezone}}</p>
// <p>Order: {{order_number}}<br>Total: {{total_amount}}</p>
// <pre style="white-space:pre-wrap;font-family:Arial,sans-serif">{{ticket_summary}}</pre>
// <p>Keep these ticket codes for entry.</p>
const TICKET_EMAIL_SERVICE_ID = "service_ud7473n";
const TICKET_EMAIL_TEMPLATE_ID = "template_cwo77zt";
const TICKET_EMAIL_PUBLIC_KEY = "BDPsT3cNRMnCg-OaU";
// Prevent repeat sends for an order within this loaded page, including in-flight sends.
// Durable cross-device deduplication requires a backend receipt record.
const ticketReceiptRequests = new Map();
async function sendTicketReceipt({ result, api, event, performance, expectedCount }) {
  const orderId = result?.id;
  if (!orderId) throw new Error("The sale response did not include an order ID. Review Orders; do not record the sale again.");
  const receiptKey = `${event.id}:${orderId}`;
  if (ticketReceiptRequests.has(receiptKey)) return ticketReceiptRequests.get(receiptKey);
  const request = (async () => {
    const order = await api(`/orders/${encodeURIComponent(orderId)}`);
    if (String(order?.id) !== String(orderId) ||
        String(order?.performance_id) !== String(performance.id) ||
        order.status === "cancelled") {
      throw new Error("Saved order could not be verified for this performance.");
    }
    const recipient = String(order.customer_email || "").trim();
    if (!recipient) throw new Error("The saved order has no customer email address.");
    const tickets = order.tickets;
    if (!order.order_number || !Array.isArray(tickets) || tickets.length !== expectedCount ||
        tickets.some(t => !t.ticket_code || !["issued", "checked_in"].includes(t.status)) ||
        new Set(tickets.map(t => t.ticket_code)).size !== tickets.length) {
      throw new Error("The saved order does not contain a complete set of issued ticket codes.");
    }
    if (!TICKET_EMAIL_TEMPLATE_ID) throw new Error("Set TICKET_EMAIL_TEMPLATE_ID to your new EmailJS receipt template ID.");
    const summary = tickets.map((ticket, index) => {
      const tier = (performance.tiers || []).find(t => t.id === ticket.tier_id) ||
        (event.tiers || []).find(t => t.id === ticket.tier_id);
      return `${index + 1}. ${tier?.name || "Admission"} — ${ticket.guest_name || order.customer_name || "Guest"}\nConfirmation code: ${ticket.ticket_code}`;
    }).join("\n\n");
    console.info("[TicketEmail] SENDING", { orderId, ticketCount: tickets.length });
    const response = await emailjs.send(TICKET_EMAIL_SERVICE_ID, TICKET_EMAIL_TEMPLATE_ID, {
      customer_email: recipient,
      customer_name: order.customer_name || "Guest",
      event_name: event.title || "Encorbit event",
      performance_date: eventWhen(order.performance || performance),
      event_timezone: event.event_timezone || "",
      order_number: order.order_number,
      total_amount: order.total_amount == null ? "See order details" : amount(order.total_amount),
      ticket_count: tickets.length,
      ticket_summary: `${tickets.length} ticket(s)\n\n${summary}`,
    }, { publicKey: TICKET_EMAIL_PUBLIC_KEY });
    console.info("[TicketEmail] ACCEPTED", { orderId, status: response?.status, text: response?.text });
    return "Confirmation email accepted by EmailJS.";
  })();
  // Keep uncertain failures cached too: never automatically retry a possibly accepted email.
  ticketReceiptRequests.set(receiptKey, request);
  return request;
}

const TicketContext = createContext(null);
const useTickets = () => useContext(TicketContext);
const titleCase = (value) => String(value || "").replace(/_/g, " ");
const amount = (value) =>
  Number(value || 0).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
const field = (name, label, type = "text", extra = {}) => ({
  name,
  label,
  type,
  ...extra,
});
const statusOptions = ["draft", "published", "cancelled", "archived"].map(
  (v) => [v, titleCase(v)],
);
const dateText = (value) => {
  const [y, m, d] = String(value || "").split("-");
  return y && m && d ? `${m}/${d}/${y}` : "Date not set";
};
const timeText = (value) => {
  if (!value) return "";
  const [h, m] = value.split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "AM" : "PM"}`;
};
const eventWhen = (event) =>
  `${dateText(event.event_date)}${event.start_time ? ` · ${timeText(event.start_time)}` : ""}${event.end_time ? ` – ${timeText(event.end_time)}` : ""}`;
const safeLink = (value) => {
  try {
    const u = new URL(value);
    return ["https:", "http:"].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
};
const errorMessage = (error) => {
  if (error.response?.status === 401)
    return "Your session expired. Sign in again to continue.";
  const detail = error.response?.data?.error || error.response?.data?.message;
  if (typeof detail === "string") return detail;
  if (!error.response || error.response.status >= 500)
    return "Could not confirm the request. Refresh and check existing records before retrying a change.";
  return error.message || "The request could not be completed.";
};
const eventFields = [
  field("title", "Event title", "text", { required: true, maxLength: 255 }),
  field("event_date", "Event date", "date", { required: true }),
  field("start_time", "Start time", "clock", { nullable: true }),
  field("end_time", "End time", "clock", { nullable: true }),
  field("event_timezone", "Event timezone (IANA)", "text", {
    required: true,
    defaultValue: "America/New_York",
    maxLength: 100,
  }),
  field("location_text", "Location", "text", {
    maxLength: 300,
    nullable: true,
  }),
  field(
    "max_tickets",
    "Default capacity per date (blank = tier totals)",
    "number",
    {
      nullable: true,
      max: 1000000,
    },
  ),
field("image_url", "Event image", "image", {
  maxLength: 500,
  nullable: true,
}),
  field("description", "Description", "textarea", {
    maxLength: 20000,
    nullable: true,
  }),
  field("sales_enabled", "Enable sales when published", "checkbox", {
    defaultValue: true,
  }),
];
const tierFields = [
  field("name", "Ticket tier name", "text", { required: true, maxLength: 150 }),
  field("price", "Price ($)", "money", {
    required: true,
    defaultValue: "0.00",
  }),
  field("quantity_total", "Total tier capacity", "number", {
    required: true,
    max: 1000000,
  }),
  field("max_per_order", "Maximum per order", "number", {
    required: true,
    defaultValue: 10,
    min: 1,
    max: 100,
  }),
  field("purchase_url", "External purchase link (HTTPS)", "url", {
    maxLength: 1000,
    nullable: true,
  }),
  field("sales_start_at", "Sales open (event local)", "localstamp", {
    nullable: true,
  }),
  field("sales_end_at", "Sales close (event local)", "localstamp", {
    nullable: true,
  }),
  field("description", "Description", "textarea", {
    maxLength: 10000,
    nullable: true,
  }),
  field("is_active", "Active", "checkbox", { defaultValue: true }),
];

// Stable ordering also handles older tiers that share the same display order.
const tierOrder = (tier) => {
  const value = Number(tier.sort_order);
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
};
const orderedTiers = (tiers = []) =>
  [...tiers].sort(
    (a, b) => tierOrder(a) - tierOrder(b) || Number(a.id) - Number(b.id),
  );
const withPerformance = (path, performanceId) =>
  performanceId
    ? `${path}${path.includes("?") ? "&" : "?"}performance_id=${encodeURIComponent(performanceId)}`
    : path;
const performanceLabel = (p) => `${eventWhen(p)} · ${p.status}`;
const scheduleField = field(
  "performances",
  "Performance dates",
  "performances",
  {
    defaultValue: [{ event_date: "", start_time: "", end_time: "" }],
  },
);
const showFields = eventFields.filter(
  (f) => !["event_date", "start_time", "end_time"].includes(f.name),
);
const performanceFields = [
  ...eventFields
    .filter((f) =>
      [
        "event_date",
        "start_time",
        "end_time",
        "max_tickets",
        "sales_enabled",
      ].includes(f.name),
    )
    .map((f) => ({
      ...f,
      label:
        f.name === "max_tickets"
          ? "Capacity for this date (blank = tier totals)"
          : f.name === "sales_enabled"
            ? "Enable sales for this date"
            : f.label,
    })),
  field("status", "Date status", "select", {
    options: ["scheduled", "cancelled", "archived"].map((v) => [
      v,
      titleCase(v),
    ]),
  }),
];
const reusableSettings = tierFields.filter(
  (f) => !["name", "description"].includes(f.name),
);
// Count all allocations, including inactive tiers. Sold tickets are already
// part of quantity_total, so they must not be subtracted a second time.
function tierAllocation(scope, tierId = null) {
  const cap =
    scope.max_tickets == null || scope.max_tickets === ""
      ? null
      : Number(scope.max_tickets);
  const assigned = (scope.tiers || []).reduce(
    (sum, t) => sum + Number(t.quantity_total || 0),
    0,
  );
  const current = (scope.tiers || []).find(
    (t) => String(t.id) === String(tierId),
  );
  const elsewhere = assigned - Number(current?.quantity_total || 0);
  return {
    cap,
    assigned,
    elsewhere,
    left: cap === null ? null : Math.max(0, cap - assigned),
    over: cap === null ? 0 : Math.max(0, assigned - cap),
    max:
      cap === null ? 1000000 : Math.min(1000000, Math.max(0, cap - elsewhere)),
    min: current?.is_template ? 0 : Number(current?.sold_count || 0),
  };
}
function defaultScope(event) {
  return {
    max_tickets: event.default_max_tickets,
    tiers: event.tiers || [],
    label: "Reusable defaults",
  };
}
function tierScopes(event, tier = null, performance = null) {
  if (performance) return [{ ...performance, label: eventWhen(performance) }];
  const dates = !tier
    ? event.performances.filter((p) => p.status === "scheduled")
    : event.performances.length === 1
      ? event.performances
      : [];
  return [
    defaultScope(event),
    ...dates.map((p) => ({ ...p, label: eventWhen(p) })),
  ];
}
function tierLimits(event, tier = null, performance = null) {
  const allocations = tierScopes(event, tier, performance).map((scope) => ({
    ...tierAllocation(scope, tier?.id),
    label: scope.label,
  }));
  return {
    min: Math.max(0, ...allocations.map((a) => a.min)),
    max: Math.min(1000000, ...allocations.map((a) => a.max)),
    allocations,
  };
}
function getTierFields(
  event,
  tier = null,
  allocationOnly = false,
  performance = null,
) {
  const limits = tierLimits(event, tier, performance);
  return (allocationOnly ? reusableSettings : tierFields).map((f) =>
    f.name === "quantity_total"
      ? {
          ...f,
          label: "Tier capacity per date",
          min: limits.min,
          max: limits.max,
          hint: (values) =>
            limits.allocations
              .map((a) => {
                const quantity = Number(values.quantity_total || 0);
                const after =
                  a.cap === null ? null : a.cap - a.elsewhere - quantity;
                return a.cap === null
                  ? `${a.label}: no cap set.`
                  : `${a.label}: ${a.cap} total · ${a.elsewhere} assigned to other tiers · maximum for this tier ${a.max} · ${after < 0 ? `${Math.abs(after)} over the cap` : `${after} left after saving`}.`;
              })
              .join(" "),
        }
      : f,
  );
}
function capacityError(message) {
  const error = new Error(message);
  error.capacityValidation = true;
  throw error;
}
function validateTierQuantity(scope, tierId, quantity, label) {
  const a = tierAllocation(scope, tierId);
  if (!Number.isSafeInteger(quantity) || quantity < 0)
    capacityError("Tier capacity must be a whole number of tickets.");
  if (quantity < a.min)
    capacityError(
      `${label}: capacity cannot be below ${a.min} active tickets.`,
    );
  if (a.cap !== null && a.elsewhere + quantity > a.cap)
    capacityError(
      `${label}: ${a.cap} total tickets, ${a.elsewhere} assigned to other tiers. This tier can have at most ${a.max}; the proposed allocation is ${a.elsewhere + quantity - a.cap} over the cap.`,
    );
}
function validateCap(scope, cap, label) {
  const assigned = tierAllocation(scope).assigned;
  if (cap !== null && Number(cap) < assigned)
    capacityError(
      `${label}: ${assigned} tickets are assigned to tiers. The cap cannot be lower than ${assigned}. Reduce tier allocations first.`,
    );
}
function applyCapacityIssues(event, tierId, ids, fields) {
  const tier = event.tiers.find((t) => t.id === Number(tierId));
  if (!tier) return ["Tier no longer exists. Refresh and try again."];
  const errors = [];
  for (const id of ids) {
    const p = event.performances.find((p) => p.id === Number(id));
    if (!p) {
      errors.push("A selected date no longer exists.");
      continue;
    }
    const existing = p.tiers.find((t) => t.id === Number(tierId));
    // Creating a missing allocation always copies its full defaults, even
    // when quantity_total was unchecked in the selective apply form.
    if (existing && !fields.includes("quantity_total")) continue;
    try {
      validateTierQuantity(
        p,
        tierId,
        Number(tier.quantity_total),
        eventWhen(p),
      );
    } catch (error) {
      errors.push(error.message);
    }
  }
  return errors;
}
async function validateCapacityMutation(
  api,
  path,
  method,
  data,
  contextEventId,
) {
  if (!["POST", "PATCH"].includes(method) || !data) return;
  const eventMatch = path.match(/^\/events\/(\d+)(?:\/(tiers|performances))?$/);
  const dateMatch = path.match(/^\/performances\/(\d+)(?:\/tiers\/(\d+))?$/);
  const tierMatch = path.match(/^\/tiers\/(\d+)(\/apply)?$/);
  if (!eventMatch && !dateMatch && !tierMatch) return;
  let event;
  let performance;
  if (dateMatch) {
    performance = await api(`/performances/${dateMatch[1]}`);
    if (dateMatch[2] && data.quantity_total !== undefined)
      validateTierQuantity(
        performance,
        dateMatch[2],
        Number(data.quantity_total),
        eventWhen(performance),
      );
    else if (!dateMatch[2] && data.max_tickets !== undefined)
      validateCap(performance, data.max_tickets, eventWhen(performance));
    return;
  }
  const id = eventMatch ? eventMatch[1] : contextEventId;
  if (!id)
    capacityError(
      "Refresh the selected event before changing its allocations.",
    );
  event = await api(`/events/${id}`);
  if (eventMatch?.[2] === "tiers" && method === "POST") {
    if (data.quantity_total === undefined)
      capacityError("Enter the capacity to allocate for this tier.");
    for (const scope of tierScopes(event))
      validateTierQuantity(
        scope,
        null,
        Number(data.quantity_total),
        scope.label,
      );
  } else if (eventMatch?.[2] === "performances" && method === "POST") {
    for (const row of data.performances || [data])
      validateCap(
        defaultScope(event),
        row.max_tickets === undefined
          ? event.default_max_tickets
          : row.max_tickets,
        `${dateText(row.event_date)} — new date`,
      );
  } else if (
    eventMatch &&
    !eventMatch[2] &&
    method === "PATCH" &&
    data.max_tickets !== undefined
  ) {
    validateCap(defaultScope(event), data.max_tickets, "Reusable defaults");
    if (event.performances.length === 1)
      validateCap(
        event.performances[0],
        data.max_tickets,
        eventWhen(event.performances[0]),
      );
  } else if (tierMatch?.[2]) {
    const issues = applyCapacityIssues(
      event,
      tierMatch[1],
      data.performance_ids || [],
      data.fields || reusableSettings.map((f) => f.name),
    );
    if (issues.length) capacityError(issues.join(" "));
  } else if (tierMatch && data.quantity_total !== undefined) {
    const tier = event.tiers.find((t) => t.id === Number(tierMatch[1]));
    if (!tier) capacityError("Tier no longer exists. Refresh and try again.");
    for (const scope of tierScopes(event, tier))
      validateTierQuantity(
        scope,
        tier.id,
        Number(data.quantity_total),
        scope.label,
      );
  }
}
function AllocationSummary({ scope, label }) {
  const a = tierAllocation(scope);
  return (
    <section className="utm-card utm-stack">
      <h4>{label}</h4>
      <Stats
        scope="date"
        items={[
          ["Total ticket cap", a.cap ?? "Not set"],
          ["Assigned to tiers", a.assigned],
          ["Left to assign", a.left ?? "No cap"],
        ]}
      />
      {a.over > 0 ? (
        <p className="utm-error" role="alert">
          Tier totals are {a.over} above this cap. Reduce tier capacities or
          increase the cap before adding more.
        </p>
      ) : (
        <p className="utm-info">
          {a.cap === null
            ? "No cap is set. Set a date capacity to limit total tier allocations."
            : a.left === 0
              ? "All tickets are assigned. Reduce another tier’s capacity or increase the cap to allocate more."
              : `${a.left} tickets are available to assign.`}{" "}
          Inactive tiers still count toward the total. Tickets already sold are
          included in their tier capacity.
        </p>
      )}
    </section>
  );
}
function movedTierIds(tiers, tierId, direction) {
  const ordered = orderedTiers(tiers);
  const from = ordered.findIndex((t) => String(t.id) === String(tierId));
  const to = from + direction;
  if (
    ![1, -1].includes(direction) ||
    from < 0 ||
    to < 0 ||
    to >= ordered.length
  )
    return null;
  [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
  return ordered.map((t) => t.id);
}

export default function UniversalTicketManagement({ role, ...props }) {
  if (role === "host") return <HostTicketManagement {...props} />;
  if (role === "artist") return <ArtistTicketManagement {...props} />;
  if (role === "organizer") return <OrganizerTicketManagement {...props} />;
  if (role === "pride") return <PrideTicketManagement {...props} />;
  return (
    <p role="alert">
      Set role to host, artist, organizer, or pride on UniversalTicketManagement.
    </p>
  );
}
export function HostTicketManagement(props) {
  const auth = useAuth();
  return (
    <SessionGate
      {...props}
      role="host"
      token={auth?.authToken}
      ownerId={auth?.hostId}
      label={auth?.djName || "Host"}
    />
  );
}
export function ArtistTicketManagement(props) {
  const auth = useArtistAuth();
  if (auth?.loaded === false)
    return <p role="status">Loading artist session…</p>;
  return (
    <SessionGate
      {...props}
      role="artist"
      token={auth?.artistToken}
      ownerId={auth?.artistId}
      label="Artist"
    />
  );
}
export function OrganizerTicketManagement(props) {
  const auth = useOrganizerAdmin();
  if (auth.loadingAuth)
    return <p role="status">Verifying organizer session…</p>;
  if (auth.authError)
    return (
      <div role="alert">
        {auth.authError}{" "}
        <button
          type="button"
          onClick={() => auth.refreshOrganizer().catch(() => {})}
        >
          Retry
        </button>
      </div>
    );
  if (auth.token && !auth.isApproved)
    return (
      <p role="alert">
        Your organizer account must be approved before you can manage tickets.
      </p>
    );
  return (
    <SessionGate
      {...props}
      apiBase={props.apiBase ?? auth.apiBase}
      role="organizer"
      token={auth.token}
      ownerId={auth.organizerId}
      label={
        auth.organizer?.business_name || auth.organizer?.name || "Organizer"
      }
    />
  );
}
export function PrideTicketManagement(props) {
  const { loaded, token, isAdmin, prideId } = usePrideAuth();
  if (!loaded) return <p role="status">Loading Pride session…</p>;
  if (!token || !prideId)
    return <p role="alert">Sign in as a Pride admin to manage tickets.</p>;
  if (!isAdmin)
    return <p role="alert">Only Pride admins can manage tickets for this center.</p>;

  // A dashboard may supply a multi-center list. If rows lack ownership
  // information, use the center's calendar endpoint instead.
  const events = props.linkableEvents;
  const centerEvents = Array.isArray(events) && events.every(event => event?.pride_id != null)
    ? events.filter(event => String(event.pride_id) === String(prideId))
    : null;
  return (
    <SessionGate
      {...props}
      role="pride"
      token={token}
      ownerId={prideId}
      label="Pride Center"
      linkableEvents={centerEvents}
    />
  );
}

function SessionGate({
  role,
  token,
  ownerId,
  label,
  apiBase = DEFAULT_BASE,
  ...props
}) {
  if (!token || !ownerId)
    return <p role="alert">Sign in as a {role} to manage tickets.</p>;
  return (
    <TicketSession
      key={`${role}:${ownerId}:${token}:${apiBase}`}
      {...props}
      role={role}
      token={token}
      ownerId={ownerId}
      label={label}
      apiBase={apiBase}
    />
  );
}

function TicketSession({
  role,
  token,
  ownerId,
  label,
  apiBase,
  apiClient,
  onUnauthorized,
  getPublicEventUrl,
  linkableEvents = null,
  }) {
  const client = useMemo(() => apiClient || axios.create(), [apiClient]);
  const [tab, setTab] = useState("Events");
  const [eventId, setEventId] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [expired, setExpired] = useState(false);
  const [guide, setGuide] = useState(false);
  const rootRef = useRef(null);
  const alive = useRef(true);
  const pending = useRef(false);
  const validationEvent = useRef(null);
  const setValidationEventId = useCallback((id) => {
    validationEvent.current = id;
  }, []);
  const controllers = useRef(new Set());
  const callbackRef = useRef(onUnauthorized);
  callbackRef.current = onUnauthorized;
  useEffect(() => {
    alive.current = true;
    const activeControllers = controllers.current;
    return () => {
      alive.current = false;
      activeControllers.forEach((c) => c.abort());
      activeControllers.clear();
    };
  }, []);
  const api = useCallback(
async (
  path,
  method = "GET",
  data,
  signal,
  responseType,
  prefix = PREFIX,
) => {
        const controller = new AbortController();
      const abort = () => controller.abort();
      if (signal?.aborted) controller.abort();
      signal?.addEventListener("abort", abort, { once: true });
      controllers.current.add(controller);
      try {
        const result = await client.request({
url: `${apiBase.replace(/\/+$/, "")}${prefix}${path}`,
          method,
          data,
          signal: controller.signal,
          responseType,
          timeout: 25000,
          headers: {
            Authorization: `Bearer ${token.replace(/^Bearer\s+/i, "").trim()}`,
          },
        });
        return result.data;
      } catch (error) {
        if (error.response?.status === 401 && alive.current) {
          setExpired(true);
          setModal(null);
          callbackRef.current?.({ role });
        }
        throw error;
      } finally {
        controllers.current.delete(controller);
        signal?.removeEventListener("abort", abort);
      }
    },
    [client, apiBase, token, role],
  );
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  const mutate = useCallback(
    async (path, method, data, success = "Saved.", afterSaved) => {
      if (pending.current) return false;
      pending.current = true;
      setBusy(true);
      setNotice("");
      setActionError("");
      try {
        await validateCapacityMutation(
          api,
          path,
          method,
          data,
          validationEvent.current,
        );
        // The backend assigns the next sort_order atomically under its event lock.
     const result = await api(path, method, data);

if (
  /^\/events(?:\/\d+)?$/.test(path) &&
  ["POST", "PATCH"].includes(method) &&
  Object.prototype.hasOwnProperty.call(data || {}, "karaoke_event_id")
) {
  const expected = data.karaoke_event_id;
  const hasLink = Object.prototype.hasOwnProperty.call(
    result || {},
    "karaoke_event_id",
  );

  const matches =
    hasLink &&
    (expected === null
      ? result.karaoke_event_id === null
      : String(result.karaoke_event_id) === String(expected));

  if (!matches) {
    const error = new Error(
      "The server did not confirm the requested event link. Refresh and check the saved event. Make sure the updated backend route is deployed.",
    );
    error.linkVerification = true;
    throw error;
  }
}

let completionNotice = success;
        // Receipt errors never turn a committed sale into a failed/uncertain sale.
        if (afterSaved) {
          try {
            completionNotice += ` ${await afterSaved(result)}`;
          } catch (emailError) {
            console.error("[TicketEmail] FAILED_OR_UNCONFIRMED: Sale saved; do not record it again.", {
              orderId: result?.id,
              status: emailError?.status ?? null,
              text: emailError?.text || emailError?.message || String(emailError),
            });
            completionNotice += " Email delivery was not confirmed. Check [TicketEmail] in the console and EmailJS history before retrying. Do not record this sale again.";
          }
        }
        if (!alive.current) return result;
        setModal(null);
        setNotice(completionNotice);
        if (path === "/events" && method === "POST" && result?.id)
          setEventId(result.id);
        refresh();
        return result ?? true;
      } catch (error) {
        const failure = new Error(
         error.capacityValidation || error.linkVerification
  ? error.message
  : errorMessage(error),
        );
        failure.uncertain =
          !error.capacityValidation &&
          (!error.response || error.response.status >= 500);
        throw failure;
      } finally {
        pending.current = false;
        if (alive.current) setBusy(false);
      }
    },
    [api, refresh],
  );
  const moveTier = async (id, tierId, direction) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setNotice("");
    setActionError("");
    try {
      const latest = await api(`/events/${id}`);
      const tierIds = movedTierIds(latest.tiers || [], tierId, direction);
      if (tierIds)
        await api(`/events/${id}/tiers/reorder`, "POST", { tier_ids: tierIds });
      if (alive.current)
        setNotice(
          tierIds
            ? "Ticket tier order saved."
            : "Ticket tier order is up to date.",
        );
      return true;
    } catch (error) {
      if (alive.current) {
        setActionError(
          `Could not confirm the tier order. Review the refreshed list before trying again. ${errorMessage(error)}`,
        );
      }
      return false;
    } finally {
      pending.current = false;
      if (alive.current) {
        refresh();
        setBusy(false);
      }
    }
  };
  const action = async (path, success, data = {}) => {
    try {
      return await mutate(path, "POST", data, success);
    } catch (e) {
      if (alive.current) setActionError(e.message);
      return false;
    }
  };
  const edit = (
    title,
    path,
    fields,
    initial = {},
    method = "PATCH",
    note = "",
  ) => setModal({ kind: "form", title, path, fields, initial, method, note });
  const confirm = (
    title,
    path,
    method = "DELETE",
    note = "This action cannot be undone.",
  ) => setModal({ kind: "confirm", title, path, method, note });
  const ctx = {
      linkableEvents,

    role,
    ownerId,
    setValidationEventId,
    api,
    revision,
    refresh,
    busy,
    edit,
    confirm,
    mutate,
    moveTier,
    action,
    setModal,
    eventId,
    setEventId,
    getPublicEventUrl,
  };
  return (
    <TicketContext.Provider value={ctx}>
      <div className="utm utm-root" ref={rootRef}>
        <style>{styles}</style>
        <header className="utm-hero">
          <div>
            <span className="utm-eyebrow">
              ENCORBIT · {role.toUpperCase()} BOX OFFICE
            </span>
            <h3>{label} — Tickets &amp; guests</h3>
            <p>Your events. Your tickets. A warm welcome for every guest.</p>
          </div>
          <div className="utm-actions">
            <Button onClick={() => setGuide((v) => !v)} aria-expanded={guide}>
              How it works
            </Button>
            <Button disabled={busy || expired} onClick={refresh}>
              ↻ Refresh
            </Button>
          </div>
        </header>
        {expired ? (
          <p className="utm-error" role="alert">
            Your session expired. Sign in again to continue.
          </p>
        ) : (
          <>
            {guide && (
              <section className="utm-card utm-stack">
                <h4>Set up tickets in four steps</h4>
                <ol>
                  <li>Event & Dates: add your event details and dates.</li>
                  <li>Ticket Types: set names, prices and quantities.</li>
                  <li>
                    Date Settings: check each date’s tickets and sales settings.
                  </li>
                  <li>Review & Publish: make your schedule public.</li>
                </ol>
                <p>
                  After publishing, use Orders to record verified sales and
                  Check-in to welcome guests.
                </p>
                <p>
                  Payments and refunds happen through your payment provider.
                  External purchase links do not sync automatically.
                </p>
              </section>
            )}
            <nav className="utm-tabs" aria-label="Ticket management">
              <Button
                active={tab === "Events"}
                disabled={busy}
                onClick={() => setTab("Events")}
              >
                Events &amp; guests
              </Button>
              <Button
                active={tab === "Overview"}
                disabled={busy}
                onClick={() => setTab("Overview")}
              >
                Revenue overview
              </Button>
            </nav>
            {notice && (
              <p className="utm-success" role="status">
                {notice}
              </p>
            )}
            {actionError && (
              <p className="utm-error" role="alert">
                {actionError}
              </p>
            )}
            <fieldset disabled={busy}>
              {tab === "Events" ? <Events /> : <Overview />}
            </fieldset>
          </>
        )}
        {modal && !expired && (
          <Modal
            title={modal.title}
            busy={busy}
            onClose={() => setModal(null)}
            themeRoot={rootRef}
          >
            {modal.kind === "form" && (
              <Editor
                key={`${modal.path}:${modal.title}`}
                fields={modal.fields}
                initial={modal.initial}
                note={modal.note}
                onSubmit={(data) => mutate(modal.path, modal.method, data)}
              />
            )}
            {modal.kind === "create-event" && <CreateTicketEvent />}
            {modal.kind === "confirm" && <Confirmation config={modal} />}
            {modal.kind === "sale" && (
              <NewSale
                eventId={modal.eventId}
                initialPerformanceId={modal.performanceId}
                initialRequest={modal.request}
              />
            )}
            {modal.kind === "import-tier" && (
              <ImportTier eventId={modal.eventId} />
            )}
            {modal.kind === "apply-tier" && (
              <ApplyTier eventId={modal.eventId} tierId={modal.tierId} />
            )}
            {modal.kind === "history" && <History ticketId={modal.ticketId} />}
          </Modal>
        )}
      </div>
    </TicketContext.Provider>
  );
}

const formatPatronPhoneInput = (value) => {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  if (!digits) return "";
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
};
const phoneCaretPosition = (formatted, digitCount) => {
  if (!digitCount) return formatted ? 1 : 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i]) && ++seen === digitCount) return i + 1;
  }
  return formatted.length;
};
function PatronPhoneInput({ value, onChange, required }) {
  const commit = (input, raw, digitCount) => {
    const formatted = formatPatronPhoneInput(raw);
    onChange(formatted);
    input.value = formatted;
    const caret = phoneCaretPosition(formatted, digitCount);
    input.setSelectionRange(caret, caret);
    requestAnimationFrame(() => {
      if (document.activeElement === input)
        input.setSelectionRange(caret, caret);
    });
  };
  return (
    <input
      type="tel"
      inputMode="tel"
      autoComplete="tel-national"
      placeholder="(123) 456-7890"
      value={value}
      required={required}
      maxLength={14}
      pattern={"\\([0-9]{3}\\) [0-9]{3}-[0-9]{4}"}
      title="Enter a 10-digit phone number, or leave blank."
      onChange={(e) => {
        const input = e.currentTarget;
        const before = input.value.slice(
          0,
          input.selectionStart ?? input.value.length,
        );
        commit(input, input.value, before.replace(/\D/g, "").length);
      }}
      onPaste={(e) => {
        e.preventDefault();
        const input = e.currentTarget;
        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? start;
        const pasted = formatPatronPhoneInput(
          e.clipboardData.getData("text"),
        ).replace(/\D/g, "");
        const prefix = input.value.slice(0, start).replace(/\D/g, "");
        const suffix = input.value.slice(end).replace(/\D/g, "");
        commit(
          input,
          (prefix + pasted + suffix).slice(0, 10),
          prefix.length + pasted.length,
        );
      }}
      onKeyDown={(e) => {
        if (
          !["Backspace", "Delete"].includes(e.key) ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey
        )
          return;
        const input = e.currentTarget;
        const start = input.selectionStart ?? 0;
        const end = input.selectionEnd ?? start;
        if (start !== end) return;
        e.preventDefault();
        const digits = input.value.replace(/\D/g, "");
        const before = input.value.slice(0, start).replace(/\D/g, "").length;
        const index = e.key === "Backspace" ? before - 1 : before;
        if (index < 0 || index >= digits.length) return;
        commit(input, digits.slice(0, index) + digits.slice(index + 1), index);
      }}
    />
  );
}

function useRead(path) {
  const { api, revision } = useTickets();
  const [state, setState] = useState({
    path: null,
    data: null,
    loading: true,
    error: "",
  });
  useEffect(() => {
    if (!path) {
      setState({ path, data: null, loading: false, error: "" });
      return;
    }
    const controller = new AbortController();
    let live = true;
    setState((old) => ({
      path,
      data: old.path === path ? old.data : null,
      loading: true,
      error: "",
    }));
    api(path, "GET", undefined, controller.signal)
      .then((data) => {
        if (live) setState({ path, data, loading: false, error: "" });
      })
      .catch((e) => {
        if (live && !controller.signal.aborted)
          setState({
            path,
            data: null,
            loading: false,
            error: errorMessage(e),
          });
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [api, path, revision]);
  return state.path === path ? state : { data: null, loading: true, error: "" };
}
function ReadState({ state, children }) {
  const { refresh } = useTickets();
  if (state.loading && state.data == null)
    return (
      <p role="status" className="utm-empty">
        Loading…
      </p>
    );
  if (state.error)
    return (
      <div role="alert" className="utm-error">
        {state.error} <Button onClick={refresh}>Retry</Button>
      </div>
    );
  return (
    <fieldset disabled={state.loading} aria-busy={state.loading}>
      {children}
    </fieldset>
  );
}
function Button({ children, active, danger, className = "", ...props }) {
  return (
    <button
      type="button"
      className={`utm-button ${active ? "utm-selected" : ""} ${danger ? "utm-danger" : ""} ${className}`}
      aria-pressed={active === undefined ? undefined : active}
      {...props}
    >
      {children}
    </button>
  );
}
function Toggle({ checked = false, onChange, ...props }) {
  return (
    <span className="utm-toggle">
      <input
        {...props}
        className="utm-toggle-input"
        type="checkbox"
        role="switch"
        aria-checked={Boolean(checked)}
        checked={Boolean(checked)}
        onChange={onChange}
      />
      <span className="utm-toggle-track" aria-hidden="true" />
    </span>
  );
}
function Badge({ children }) {
  return <span className="utm-badge">{titleCase(children)}</span>;
}
function Empty({ children }) {
  return <p className="utm-empty">{children}</p>;
}
function Stats({ items, scope = "default", label }) {
  return (
    <div className={`utm-stats utm-stats--${scope}`} aria-label={label}>
      {items.map(([label, value]) => (
        <div key={label}>
          <strong>{value ?? 0}</strong>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
function SelectField({
  label,
  value,
  onChange,
  items,
  required = false,
  disabled = false,
}) {
  return (
    <label className="utm-field">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        disabled={disabled}
      >
        <option value="">Choose…</option>
        {items.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function EventImageField({
  label,
  value,
  onChange,
  onUploadingChange,
  maxLength = 500,
  required = false,
}) {
  const id = useId();
  const inputRef = useRef(null);
  const requestRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [failedPreview, setFailedPreview] = useState("");

  const imageUrl = safeLink(String(value || "").trim());

  useEffect(() => {
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, []);

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";

    if (!file || requestRef.current) return;

    setError("");

    if (
      !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(
        file.type,
      )
    ) {
      setError("Choose a JPG, PNG, WebP, or GIF image.");
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setError("Choose an image smaller than 10 MB.");
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    setUploading(true);
    onUploadingChange(true);

    const timeout = setTimeout(() => controller.abort(), 60000);

    try {
      const body = new FormData();
      body.append("file", file);
      body.append("upload_preset", UPLOAD_PRESET);

      // Separate from the ticket API: never send its Bearer token.
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
        {
          method: "POST",
          body,
          signal: controller.signal,
          credentials: "omit",
        },
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.error?.message || "Image upload failed. Please try again.",
        );
      }

      const uploadedUrl = safeLink(result.secure_url);

      if (!uploadedUrl || !uploadedUrl.startsWith("https://")) {
        throw new Error("Cloudinary did not return a valid image URL.");
      }

      if (uploadedUrl.length > maxLength) {
        throw new Error(
          `The uploaded image URL exceeds the ${maxLength}-character limit.`,
        );
      }

      if (requestRef.current !== controller) return;

      setFailedPreview("");
      onChange(uploadedUrl);
    } catch (err) {
      if (requestRef.current !== controller) return;

      setError(
        err.name === "AbortError"
          ? "The upload timed out. Please try again."
          : err.message || "Could not upload the image.",
      );
    } finally {
      clearTimeout(timeout);

      if (requestRef.current === controller) {
        requestRef.current = null;
        setUploading(false);
        onUploadingChange(false);
      }
    }
  };

  return (
    <div className="utm-field utm-wide">
      <span id={`${id}-label`}>
        {label}
        {required ? " *" : ""}
      </span>

      <div
        className="utm-card utm-stack"
        role="group"
        aria-labelledby={`${id}-label`}
        aria-busy={uploading}
      >
        <div className="utm-actions">
          <Button
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading
              ? "Uploading…"
              : value
                ? "Upload replacement"
                : "Upload image"}
          </Button>

          {value && (
            <Button
              danger
              disabled={uploading}
              onClick={() => {
                onChange("");
                setError("");
                setFailedPreview("");
              }}
            >
              Remove image
            </Button>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          aria-label="Choose event image"
          disabled={uploading}
          onChange={upload}
          style={{ display: "none" }}
        />

        <small>JPG, PNG, WebP, or GIF · maximum 10 MB</small>

        <label className="utm-field" htmlFor={`${id}-url`}>
          <span>Or paste an image link</span>
          <input
            id={`${id}-url`}
            type="url"
            value={value || ""}
            required={required}
            maxLength={maxLength}
            placeholder="https://example.com/event-image.jpg"
            disabled={uploading}
            onChange={(e) => {
              onChange(e.target.value);
              setError("");
              setFailedPreview("");
            }}
          />
        </label>

        {uploading && (
          <p className="utm-info" role="status">
            Uploading your image. Wait for it to finish before saving.
          </p>
        )}

        {error && (
          <p className="utm-error" role="alert">
            {error}
          </p>
        )}

        {imageUrl && failedPreview !== imageUrl && (
          <img
            key={imageUrl}
            src={imageUrl}
            alt="Event image preview"
            referrerPolicy="no-referrer"
            onError={() => setFailedPreview(imageUrl)}
            style={{
              display: "block",
              width: "100%",
              maxHeight: 260,
              objectFit: "contain",
              borderRadius: 10,
              border: "1px solid var(--vd-border, #414766)",
              background: "var(--vd-page, #101424)",
            }}
          />
        )}

        {imageUrl && failedPreview === imageUrl && (
          <small role="status">
            This image could not be previewed. Check that the link points
            directly to a publicly accessible image.
          </small>
        )}
      </div>
    </div>
  );
}

function Editor({ fields, initial = {}, onSubmit, note }) {
  const { busy } = useTickets();
  const uid = useId();
const [imageUploading, setImageUploading] = useState(false);
  const [values, setValues] = useState(() =>
    Object.fromEntries(
      fields.map((f) => [
        f.name,
        f.name === "customer_phone"
          ? formatPatronPhoneInput(initial[f.name])
          : (initial[f.name] ??
            f.defaultValue ??
            (f.type === "checkbox" ? false : "")),
      ]),
    ),
  );

  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [advanced, setAdvanced] = useState(false);

  const numericErrorFor = (f) => {
    if (f.type !== "number") return "";

    const raw = values[f.name];

    if (raw == null || String(raw).trim() === "") {
      return f.required ? `${f.label} is required.` : "";
    }

    const value = Number(raw);
    const min = f.min ?? 0;
    const max = f.max ?? 100000;

    if (!Number.isSafeInteger(value)) {
      return `${f.label} must be a whole number.`;
    }

    if (min > max) {
      return `${f.label} cannot fit within the current event limit. Reduce other tier allocations or increase the overall event limit.`;
    }

    if (value < min) {
      return `${f.label} must be at least ${min}.`;
    }

    if (value > max) {
      return `${f.label} cannot exceed ${max}.`;
    }

    return "";
  };

  const numericError = fields.map(numericErrorFor).find(Boolean);

  const submit = async (e) => {
    e.preventDefault();

if (busy || uncertain || imageUploading) return;
    setError("");

    if (numericError) {
      setAdvanced(true);
      setError(numericError);
      return;
    }

    const data = {};

    for (const f of fields) {
      const v = values[f.name];
      const blank = v == null || (typeof v === "string" && v.trim() === "");

      if (f.name === "customer_phone") {
        data[f.name] = formatPatronPhoneInput(v);
      } else if (blank && f.nullable) {
        data[f.name] = null;
      } else if ((f.type === "number" || f.numeric) && !blank) {
        data[f.name] = Number(v);
      } else {
        data[f.name] = typeof v === "string" ? v.trim() : v;
      }
    }

    if (data.performances) {
      const rows = data.performances;
      if (
        !Array.isArray(rows) ||
        !rows.length ||
        rows.length > 100 ||
        rows.some((p) => !p.event_date)
      ) {
        setError("Add between 1 and 100 performance dates.");
        return;
      }
      const slots = rows.map((p) => `${p.event_date}T${p.start_time || ""}`);
      if (new Set(slots).size !== slots.length) {
        setError("Each performance needs a unique date and start time.");
        return;
      }
      data.performances = rows.map((p) => ({
        event_date: p.event_date,
        start_time: p.start_time || null,
        end_time: p.end_time || null,
      }));
    }
if (data.image_url && !safeLink(data.image_url)) {
  setAdvanced(true);
  setError(
    "Enter a valid HTTP or HTTPS image link without embedded credentials.",
  );
  return;
}
    if (data.purchase_url) {
      try {
        const url = new URL(data.purchase_url);

        if (url.protocol !== "https:" || url.username || url.password) {
          throw new Error();
        }
      } catch {
        setAdvanced(true);
        setError(
          "Purchase links must be valid HTTPS URLs without embedded credentials.",
        );
        return;
      }
    }

    if (
      data.sales_start_at &&
      data.sales_end_at &&
      data.sales_start_at > data.sales_end_at
    ) {
      setAdvanced(true);
      setError("Sales must open before they close.");
      return;
    }

    try {
      await onSubmit(data);
    } catch (e2) {
      setError(e2.message);

      if (e2.uncertain) {
        setUncertain(true);
      }
    }
  };

  const renderField = (f) => {
    const hint = typeof f.hint === "function" ? f.hint(values) : f.hint;

    const fieldError = numericErrorFor(f);
    const hintId = `${uid}-${f.name}-hint`;
    const errorId = `${uid}-${f.name}-error`;

    const describedBy =
      [hint ? hintId : null, fieldError ? errorId : null]
        .filter(Boolean)
        .join(" ") || undefined;

    const set = (value) => {
      setValues((previous) => ({
        ...previous,
        [f.name]: value,
      }));
      setError("");
    };
if (f.type === "image") {
  return (
    <EventImageField
      key={f.name}
      label={f.label}
      value={values[f.name]}
      onChange={set}
      onUploadingChange={setImageUploading}
      maxLength={f.maxLength}
      required={f.required}
    />
  );
}
    if (f.type === "performances") {
      return <ScheduleRows key={f.name} rows={values[f.name]} onChange={set} />;
    }
    if (f.type === "clock" || f.type === "localstamp") {
      return (
        <LocalTimeField
          key={f.name}
          label={f.label}
          value={values[f.name]}
          onChange={set}
          withDate={f.type === "localstamp"}
        />
      );
    }

    if (f.type === "select") {
      return (
        <SelectField
          key={f.name}
          label={f.label}
          value={values[f.name]}
          onChange={set}
          items={f.options}
          required={f.required}
        />
      );
    }

    return (
      <label
        key={f.name}
        className={`utm-field ${
          f.type === "textarea" ? "utm-wide" : ""
        } ${f.type === "checkbox" ? "utm-check" : ""}`}
      >
        <span>
          {f.label}
          {f.required ? " *" : ""}
        </span>

        {f.type === "textarea" ? (
          <textarea
            rows={3}
            value={values[f.name]}
            required={f.required}
            maxLength={f.maxLength}
            aria-describedby={describedBy}
            onChange={(e) => set(e.target.value)}
          />
        ) : f.type === "checkbox" ? (
          <Toggle
            checked={!!values[f.name]}
            onChange={(e) => set(e.target.checked)}
          />
        ) : f.name === "customer_phone" ? (
          <PatronPhoneInput
            value={values[f.name]}
            required={f.required}
            onChange={set}
          />
        ) : (
          <input
            type={f.type === "money" ? "number" : f.type}
            value={values[f.name]}
            required={f.required}
            maxLength={f.maxLength}
            min={
              f.min ??
              (f.type === "money" || f.type === "number" ? 0 : undefined)
            }
            max={
              f.max ??
              (f.type === "money"
                ? "99999999.99"
                : f.type === "number"
                  ? 100000
                  : undefined)
            }
            step={
              f.type === "money"
                ? "0.01"
                : f.type === "number"
                  ? "1"
                  : undefined
            }
            aria-invalid={Boolean(fieldError)}
            aria-describedby={describedBy}
            onChange={(e) => set(e.target.value)}
          />
        )}

        {hint && (
          <small id={hintId} aria-live="polite">
            {hint}
          </small>
        )}

        {fieldError && (
          <small id={errorId} style={{ color: "#ffb7c3" }} aria-live="polite">
            {fieldError}
          </small>
        )}
      </label>
    );
  };

  return (
    <form
      onInvalidCapture={(e) => {
        const details = e.target.closest("details");
        if (details) {
          details.open = true;
          setAdvanced(true);
        }
      }}
      onSubmit={submit}
      className="utm-form"
    >
      {note && <p className="utm-info">{note}</p>}

      <fieldset disabled={busy || uncertain}>
        <div className="utm-form-grid">
          {fields.filter((f) => !f.advanced).map(renderField)}
          {fields.some((f) => f.advanced) && (
            <details
              className="utm-details utm-wide"
              open={
                advanced || fields.some((f) => f.advanced && numericErrorFor(f))
              }
              onToggle={(e) => setAdvanced(e.currentTarget.open)}
            >
              <summary>More settings (optional)</summary>
              <div className="utm-form-grid">
                {fields.filter((f) => f.advanced).map(renderField)}
              </div>
            </details>
          )}
        </div>
      </fieldset>

      {error && (
        <p className="utm-error" role="alert">
          {error}
          {uncertain &&
            " Close this dialog and check existing records before trying again."}
        </p>
      )}

<button
  className="utm-button utm-selected"
  type="submit"
  disabled={
    busy ||
    uncertain ||
    imageUploading ||
    Boolean(numericError)
  }
>
  {imageUploading ? "Uploading image…" : busy ? "Saving…" : "Save"}
</button>
    </form>
  );
}
function Confirmation({ config }) {
  const { mutate, busy } = useTickets();
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  return (
    <div>
      <p>{config.note}</p>
      {error && (
        <p role="alert" className="utm-error">
          {error}
          {uncertain &&
            " Close this dialog and check existing records before trying again."}
        </p>
      )}
      <Button
        danger
        disabled={busy || uncertain}
        onClick={async () => {
          try {
            await mutate(
              config.path,
              config.method,
              config.method === "DELETE" ? undefined : {},
            );
          } catch (e) {
            setError(e.message);
            if (e.uncertain) setUncertain(true);
          }
        }}
      >
        {busy ? "Working…" : "Confirm"}
      </Button>
    </div>
  );
}

function Modal({ title, onClose, busy, children, themeRoot }) {
  const ref = useRef(null);
  const id = useId();
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;
  const theme = useMemo(() => {
    const out = {};
    if (!themeRoot.current) return out;
    const computed = getComputedStyle(themeRoot.current);
    [
      "text",
      "muted",
      "accent",
      "border",
      "surface-solid",
      "page",
      "primary",
      "tint",
    ].forEach((name) => {
      const value = computed.getPropertyValue(`--vd-${name}`);
      if (value) out[`--vd-${name}`] = value;
    });
    return out;
  }, [themeRoot]);
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    const keydown = (e) => {
      if (e.key === "Escape" && !busyRef.current) {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
      if (e.key === "Tab") {
        const nodes = Array.from(
          ref.current.querySelectorAll(
            "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]",
          ),
        ).filter((x) => x.getClientRects().length);
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (!first) {
          e.preventDefault();
          ref.current.focus();
        } else if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", keydown, true);
    return () => {
      document.removeEventListener("keydown", keydown, true);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return createPortal(
    <div
      className="utm utm-scrim"
      style={theme}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        className="utm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        ref={ref}
      >
        <div className="utm-toolbar">
          <h3 id={id}>{title}</h3>
          <Button disabled={busy} aria-label="Close dialog" onClick={onClose}>
            ✕
          </Button>
        </div>
        <div className="utm-dialog-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function LocalTimeField({ label, value, onChange, withDate = false }) {
  const id = useId();
  const enabled = Boolean(value);
  const [date = "", clock = "19:00"] = withDate
    ? String(value || "").split("T")
    : ["", value || "19:00"];
  const [hour = "19", minute = "00"] = clock.split(":");
  const commit = (d, h, m) =>
    onChange(`${withDate ? `${d}T` : ""}${String(h).padStart(2, "0")}:${m}`);
  return (
    <div className="utm-field utm-time">
      <span id={id}>{label}</span>
      <label className="utm-check">
        <span>Set {label.toLowerCase()}</span>
        <Toggle
          checked={enabled}
          onChange={(e) =>
            onChange(e.target.checked ? (withDate ? "T19:00" : "19:00") : "")
          }
        />
      </label>
      {enabled && (
        <div className="utm-clock" role="group" aria-labelledby={id}>
          {withDate && (
            <input
              type="date"
              aria-label={`${label} date`}
              required
              value={date}
              onChange={(e) => commit(e.target.value, hour, minute)}
            />
          )}
          <select
            aria-label={`${label} hour`}
            value={Number(hour) % 12 || 12}
            onChange={(e) =>
              commit(
                date,
                (Number(e.target.value) % 12) + (Number(hour) >= 12 ? 12 : 0),
                minute,
              )
            }
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
          <select
            aria-label={`${label} minute`}
            value={minute}
            onChange={(e) => commit(date, hour, e.target.value)}
          >
            {Array.from({ length: 60 }, (_, i) => (
              <option key={i} value={String(i).padStart(2, "0")}>
                {String(i).padStart(2, "0")}
              </option>
            ))}
          </select>
          <select
            aria-label={`${label} AM or PM`}
            value={Number(hour) < 12 ? "AM" : "PM"}
            onChange={(e) =>
              commit(
                date,
                (Number(hour) % 12) + (e.target.value === "PM" ? 12 : 0),
                minute,
              )
            }
          >
            <option>AM</option>
            <option>PM</option>
          </select>
        </div>
      )}
    </div>
  );
}

const ticketLinkRoles = ["host", "artist", "organizer", "pride"];

async function loadTicketSourceEvents(api, role, ownerId, signal) {
  if (!ticketLinkRoles.includes(role))
    throw new Error("This account cannot link universal ticket events.");

  // The Pride calendar is scoped by center ID and returns an array, like the host route.
  let path = `/api/my-events/${role}`;
  if (role === "host") path = "/karaokeevents";
  if (role === "pride") path = `/api/public/prides/${encodeURIComponent(ownerId)}/events`;
  const data = await api(path, "GET", undefined, signal, undefined, "");
  const hasManagement = role === "artist" || role === "organizer";
  const events = hasManagement ? data?.events : data;

  if (hasManagement && (
    data?.management?.role !== role ||
    String(data?.management?.account_id) !== String(ownerId)
  )) {
    throw new Error("The event list did not match your signed-in account. Refresh your session and try again.");
  }
  if (!Array.isArray(events) || events.some((event) =>
    !event || !Number.isSafeInteger(Number(event.id)) || Number(event.id) <= 0
  )) {
    throw new Error("Your event list returned an unexpected format.");
  }
  if (role === "pride") {
    return events.filter(event => event.pride_id === undefined || String(event.pride_id) === String(ownerId));
  }
  return events;
}

function useTicketSourceEvents() {
  const { api, role, ownerId, linkableEvents, revision } = useTickets();
  const supplied = Array.isArray(linkableEvents);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState({ events: [], loading: true, error: "" });

  useEffect(() => {
    if (supplied) return;
    const controller = new AbortController();
    let live = true;
    setState({ events: [], loading: true, error: "" });
    loadTicketSourceEvents(api, role, ownerId, controller.signal)
      .then((events) => {
        if (live) setState({ events, loading: false, error: "" });
      })
      .catch((error) => {
        if (!live || controller.signal.aborted) return;
        setState({
          events: [],
          loading: false,
          error: error.response || error.isAxiosError
            ? errorMessage(error)
            : error.message,
        });
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [api, role, ownerId, supplied, revision, retry]);

  return {
    events: supplied ? linkableEvents : state.events,
    loading: !supplied && state.loading,
    error: supplied ? "" : state.error,
    retry: () => setRetry((value) => value + 1),
  };
}

function CreateTicketEvent() {
  const { mutate, busy } = useTickets();
  const [sourceId, setSourceId] = useState("");
  const { events, loading, error, retry } = useTicketSourceEvents();

  const selected = events.find(
    (event) => String(event.id) === sourceId,
  );

  const text = (...values) =>
    values.find(
      (value) => typeof value === "string" && value.trim(),
    )?.trim() || "";

  const isRecurring = (event) =>
    [true, 1, "true"].includes(event?.recurring);

  const localDate = (value) =>
    String(value || "").match(
      /^(\d{4}-\d{2}-\d{2})(?:$|T|\s)/,
    )?.[1] || "";

  const localTime = (value) => {
    const match = String(value || "").match(
      /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/,
    );
    return match ? `${match[1]}:${match[2]}` : "";
  };

  const sourceTitle = (event) =>
    text(
      event.title,
      event.event_title,
      event.name,
      event.venue_name,
    ) || `Event #${event.id}`;

  const sourceLabel = (event) => {
    const schedule = isRecurring(event)
      ? [
          text(event.recurrence_pattern) || "Recurring",
          text(event.recurring_day),
        ].filter(Boolean).join(" · ")
      : localDate(event.date || event.event_date);

    return [
      sourceTitle(event),
      text(event.city),
      schedule,
      `#${event.id}`,
    ].filter(Boolean).join(" · ");
  };

  const initial = selected
    ? {
        title: sourceTitle(selected),
        location_text:
          text(selected.location_text, selected.location) ||
          [
            selected.venue_name,
            selected.address,
            selected.city,
            selected.state,
          ]
            .map((value) => text(value))
            .filter(Boolean)
            .join(", "),
        description: text(selected.description, selected.notes),
        image_url: text(selected.image_url),
        event_timezone:
          text(selected.event_timezone, selected.timezone) ||
          "America/New_York",
        performances: [
          {
            // A recurring series needs explicit ticketed occurrence dates.
            event_date: isRecurring(selected)
              ? ""
              : localDate(selected.date || selected.event_date),
            start_time: localTime(selected.start_time),
            end_time: localTime(selected.end_time),
          },
        ],
      }
    : {
        performances: [
          {
            event_date: "",
            start_time: "",
            end_time: "",
          },
        ],
      };

  const fields = [
    ...showFields
      .filter((f) => f.name !== "sales_enabled")
      .map((f) => ({
        ...f,
        advanced: [
          "event_timezone",
          "image_url",
          "description",
        ].includes(f.name),
      })),
    scheduleField,
  ];

  return (
    <div className="utm-stack">
      <label className="utm-field">
        <span>Connect to an existing event</span>

        <select
          value={sourceId}
          disabled={busy || loading}
          onChange={(e) => setSourceId(e.target.value)}
        >
          <option value="">
            {loading
              ? "Loading your events…"
              : "Create a standalone ticketed event"}
          </option>

          {events.map((event) => (
            <option key={event.id} value={String(event.id)}>
              {sourceLabel(event)}
            </option>
          ))}
        </select>
      </label>

      {loading && (
        <p className="utm-info" role="status">
          Loading your events…
        </p>
      )}

      {error && (
        <div className="utm-error" role="alert">
          <p>{error}</p>
          <Button
            disabled={busy}
            onClick={retry}
          >
            Retry loading events
          </Button>
        </div>
      )}

      {!loading && !error && !events.length && (
        <p className="utm-info">
          No events are available to link. Add an event in My Events, then
          reopen this dialog, or create a standalone ticketed event below.
        </p>
      )}

      {selected && (
        <p className="utm-info">
          Details copied from {sourceTitle(selected)}. Review them before
          saving. These tickets will be linked to that public event. Publish
          the ticket event when it is ready to appear publicly. Changing the
          selected event resets the form.
          {isRecurring(selected) &&
            " This is a recurring event: enter each specific date you want to sell tickets for. Dates are not generated automatically."}
        </p>
      )}

      {sourceId && !selected ? (
        <p className="utm-error" role="alert">
          The selected event is no longer available. Choose another event.
        </p>
      ) : (
        <Editor
          key={sourceId || "standalone"}
          fields={fields}
          initial={initial}
          note="Save as a private draft, then add ticket types and publish."
          onSubmit={async (data) => {
            const payload = { ...data };

            if (sourceId) {
              const id = Number(selected?.id);

              if (!Number.isSafeInteger(id) || id <= 0) {
                throw new Error("Choose a valid existing event.");
              }

              payload.karaoke_event_id = id;
            }

            return mutate(
              "/events",
              "POST",
              payload,
              "Ticket event created.",
            );
          }}
        />
      )}
    </div>
  );
}
function Events() {
  const state = useRead("/events");
  
const { eventId, setEventId, edit, setModal } = useTickets();
  const events = state.data || [];
  const selected =
    events.find((e) => String(e.id) === String(eventId))?.id ?? events[0]?.id;
  return (
    <div className="utm-stack">
      <div className="utm-select-action">
        <ReadState state={state}>
          <SelectField
            label="Your ticketed events"
            value={selected || ""}
            onChange={setEventId}
            items={events.map((e) => [
              e.id,
              `${e.title} · ${e.performance_count} date(s) · ${e.status}`,
            ])}
          />
        </ReadState>
<Button
  className="utm-add-guest"
  onClick={() =>
    setModal({
      kind: "create-event",
      title: "Create ticketed event",
    })
  }
>
  ＋ Create event
</Button>
      </div>
      {!state.loading && !state.error && !events.length && (
        <Empty>
          Create your first event to start building its ticket tiers.
        </Empty>
      )}
      {!state.error && selected && (
        <fieldset disabled={state.loading}>
          <EventDetail key={selected} id={selected} />
        </fieldset>
      )}
      {events.length === 250 && (
        <p className="utm-info">The backend returns your latest 250 events.</p>
      )}
    </div>
  );
}
function ScheduleRows({ rows, onChange }) {
  const update = (index, key, value) =>
    onChange(
      rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    );
  return (
    <div className="utm-wide utm-stack">
      <h4>Performance dates</h4>
      <p>
        Add up to 100 dates at once. Times stay local to the event. The same
        date can have multiple start times.
      </p>
      {rows.map((row, i) => (
        <div className="utm-schedule-row utm-stack" key={i}>
          <div className="utm-toolbar">
            <strong>Performance {i + 1}</strong>
            <Button
              disabled={rows.length === 1}
              onClick={() => onChange(rows.filter((_, index) => index !== i))}
              aria-label={`Remove performance ${i + 1}`}
            >
              Remove
            </Button>
          </div>
          <label className="utm-field">
            <span>Date {i + 1} *</span>
            <input
              type="date"
              required
              value={row.event_date}
              onChange={(e) => update(i, "event_date", e.target.value)}
            />
          </label>
          <div className="utm-form-grid">
            <LocalTimeField
              label={`Start time ${i + 1}`}
              value={row.start_time}
              onChange={(value) => update(i, "start_time", value)}
            />
            <LocalTimeField
              label={`End time ${i + 1}`}
              value={row.end_time}
              onChange={(value) => update(i, "end_time", value)}
            />
          </div>
        </div>
      ))}
      <Button
        disabled={rows.length >= 100}
        onClick={() =>
          onChange([
            ...rows,
            {
              event_date: "",
              start_time: rows.at(-1)?.start_time || "",
              end_time: rows.at(-1)?.end_time || "",
            },
          ])
        }
      >
        ＋ Add another date
      </Button>
    </div>
  );
}
function PerformanceSelect({
  performances,
  value,
  onChange,
  label = "Performance date",
  allLabel = "Entire run / tier defaults",
  disabled = false,
}) {
  return (
    <label className="utm-field">
      <span>{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{allLabel}</option>
        {performances.map((p) => (
          <option key={p.id} value={p.id}>
            {performanceLabel(p)}
          </option>
        ))}
      </select>
    </label>
  );
}
const setupSteps = [
  ["Event & Dates", "Set the details and choose when your event happens."],
  ["Ticket Types", "Add tickets such as General Admission or VIP."],
  [
    "Date Settings",
    "Check the ticket quantities and sales settings for each date.",
  ],
  ["Review & Publish", "Review your schedule, then make it public."],
];
function eventLocalMinute(timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}
function performanceEnd(p) {
  let day = p.event_date;
  if (p.end_time && p.start_time && p.end_time < p.start_time) {
    const next = new Date(`${day}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    day = next.toISOString().slice(0, 10);
  }
  return `${day}T${p.end_time || "23:59"}`;
}
function publicationReview(
  event,
  enableSales,
  now = eventLocalMinute(event.event_timezone),
) {
  const issues = [];
  const scheduled = (event.performances || []).filter(
    (p) => p.status === "scheduled",
  );
  if (!event.title?.trim())
    issues.push({ step: 0, text: "Add an event title." });
  if (!scheduled.length)
    issues.push({ step: 0, text: "Add at least one scheduled date." });
  const future = scheduled.filter((p) => performanceEnd(p) >= now);
  if (scheduled.length && !future.length)
    issues.push({
      step: 0,
      text: "All scheduled dates have ended. Add or update a date before publishing.",
    });
  if (tierAllocation(defaultScope(event)).over)
    issues.push({
      step: 1,
      text: "Reusable ticket quantities exceed the default capacity.",
    });
  const dates = scheduled.map((p) => {
    const allocation = tierAllocation(p);
    const active = (p.tiers || []).filter(
      (t) => t.is_active && Number(t.quantity_total) > 0,
    );
    const eligible = active.filter(
      (t) =>
        (!t.sales_end_at || t.sales_end_at >= now) &&
        (!t.sales_start_at || t.sales_start_at <= performanceEnd(p)),
    );
    const ready =
      performanceEnd(p) >= now &&
      p.sales_enabled &&
      eligible.length > 0 &&
      Number(p.remaining_count) > 0;
    if (allocation.over)
      issues.push({
        step: 2,
        text: `${eventWhen(p)}: ticket quantities exceed the cap by ${allocation.over}.`,
      });
    if (performanceEnd(p) >= now && !active.length)
      issues.push({
        step: 2,
        text: `${eventWhen(p)}: add an active ticket type with a quantity greater than zero.`,
      });
    const note =
      performanceEnd(p) < now
        ? "Ended"
        : !p.sales_enabled
          ? "Sales paused for this date"
          : !active.length
            ? "Needs tickets"
            : Number(p.remaining_count) === 0
              ? "No tickets remaining"
              : !eligible.length
                ? "Sales windows have ended or miss this date"
                : eligible.every(
                      (t) => t.sales_start_at && t.sales_start_at > now,
                    )
                  ? "Sales open later"
                  : "Ready for sales";
    return { ...p, reviewNote: note, ready };
  });
  if (enableSales && future.length && !dates.some((p) => p.ready))
    issues.push({
      step: 2,
      text: "No date can accept more sales. Check date sales toggles, remaining tickets and sales windows, or publish with sales paused.",
    });
  return { issues, dates, scheduled };
}
function EventDetail({ id }) {
  const state = useRead(`/events/${id}`);
  const event = state.data;
  const { edit, confirm, getPublicEventUrl, setValidationEventId } =
    useTickets();
  useEffect(() => {
    setValidationEventId(id);
  }, [id, setValidationEventId]);
  const [tab, setTab] = useState("Tickets");
  const [step, setStep] = useState(0);
  const [chosen, setChosen] = useState("");
  const performances = event?.performances || [];
  const performance = performances.find((p) => p.id === Number(chosen));
  const performanceId =
    performance?.id || (performances.length === 1 ? performances[0].id : "");
  let publicUrl = null;
  if (event && getPublicEventUrl) {
    try {
      publicUrl = safeLink(getPublicEventUrl(event));
    } catch {
      /* Hide invalid optional links. */
    }
  }
  const editDetails = () =>
    edit(
      "Event details",
      `/events/${id}`,
      showFields
        .filter((f) => !["max_tickets", "sales_enabled"].includes(f.name))
        .map((f) => ({
          ...f,
          advanced: ["event_timezone", "image_url"].includes(f.name),
        })),
      event,
      "PATCH",
      "Saved details appear on your public event once you publish.",
    );
  return (
    <ReadState state={state}>
      {event && (
        <div className="utm-stack">
          <section className="utm-card utm-event-heading">
            <div>
              <h4>{event.title}</h4>
              <small>
                {performances.length} date{performances.length === 1 ? "" : "s"}{" "}
                · {event.location_text || "Location not set"}
              </small>
            </div>
            <div className="utm-actions">
              <Badge>
                {event.status === "published"
                  ? "Published"
                  : event.status === "draft"
                    ? "Draft · not public yet"
                    : event.status}
              </Badge>
              <Button
                onClick={() => {
                  setTab("Tickets");
                  setStep(3);
                }}
              >
                {event.status === "published"
                  ? "Publishing settings"
                  : "Review & publish"}
              </Button>
            </div>
          </section>
          <nav className="utm-tabs" aria-label="Selected event sections">
            {["Tickets", "Requests", "Orders", "Check-in", "Revenue"].map(
              (t) => (
                <Button key={t} active={tab === t} onClick={() => setTab(t)}>
                  {t}
                </Button>
              ),
            )}
          </nav>
          {tab === "Tickets" ? (
            <TicketSetup
              event={event}
              step={step}
              setStep={setStep}
              editDetails={editDetails}
              publicUrl={publicUrl}
            />
          ) : (
            <>
              <PerformanceSelect
                performances={performances}
                value={performanceId}
                onChange={setChosen}
                allLabel="Entire run — all dates"
              />
              {tab === "Requests" && (
                <PurchaseRequests
                  key={performanceId || "all"}
                  event={event}
                  performanceId={performanceId}
                />
              )}
              {tab === "Orders" && (
                <Orders
                  key={performanceId || "all"}
                  event={event}
                  performanceId={performanceId}
                />
              )}
              {tab === "Check-in" && (
                <CheckIn
                  key={performanceId || "all"}
                  event={event}
                  performanceId={performanceId}
                />
              )}
              {tab === "Revenue" && (
                <EventRevenue
                  key={performanceId || "all"}
                  eventId={id}
                  performanceId={performanceId}
                />
              )}
            </>
          )}
          <details className="utm-details">
            <summary>More event options</summary>
            <div className="utm-stack">
              <Stats
                scope="run"
                items={[
                  ["Tickets sold", event.sold_count],
                  ["Total capacity", event.total_capacity],
                  ["Remaining", event.remaining_count],
                ]}
              />
              <div className="utm-actions">
                <Button
                  onClick={() =>
                    edit(
                      "Event status",
                      `/events/${id}`,
                      [
                        field("status", "Event status", "select", {
                          required: true,
                          options: statusOptions,
                        }),
                      ],
                      event,
                      "PATCH",
                      "Draft hides the event from the public. Cancelling or archiving does not refund payments. Use Review & Publish to check your setup before publishing.",
                    )
                  }
                >
                  Change status / archive
                </Button>
                <Button
                  danger
                  onClick={() =>
                    confirm(
                      "Delete event?",
                      `/events/${id}`,
                      "DELETE",
                      "Events with sales history cannot be deleted. Archive the event instead.",
                    )
                  }
                >
                  Delete event
                </Button>
              </div>
            </div>
          </details>
        </div>
      )}
    </ReadState>
  );
}


function TicketEventLink({ event }) {
  const { role, mutate, busy } = useTickets();
  const { events, loading, error: loadError, retry } = useTicketSourceEvents();

  const savedId =
    event.karaoke_event_id == null
      ? ""
      : String(event.karaoke_event_id);

  const [chosenId, setChosenId] = useState(savedId);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const alive = useRef(true);

  const canLink = ticketLinkRoles.includes(role);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const title = (item) =>
    [
      item.title,
      item.event_title,
      item.name,
      item.venue_name,
    ].find((value) => typeof value === "string" && value.trim())
      || `Event #${item.id}`;

  const label = (item) => {
    const recurring = [true, 1, "true"].includes(item.recurring);

    return [
      title(item),
      item.city,
      recurring ? "Recurring" : item.date || item.event_date,
      `#${item.id}`,
    ].filter(Boolean).join(" · ");
  };

  const current = events.find((item) => String(item.id) === savedId);
  const selected = events.find((item) => String(item.id) === chosenId);
  const changed = chosenId !== savedId;
  const disabled = busy || saving || uncertain;

  const save = async (nextId) => {
    if (lock.current || busy || uncertain || nextId === savedId) return;

    const target = nextId === "" ? null : Number(nextId);

    if (
      target !== null &&
      (
        !canLink ||
        !Number.isSafeInteger(target) ||
        target <= 0 ||
        !events.some((item) => String(item.id) === nextId)
      )
    ) {
      setError("Choose a valid event from the list.");
      return;
    }

    lock.current = true;
    setSaving(true);
    setError("");

    try {
      await mutate(
        `/events/${event.id}`,
        "PATCH",
        { karaoke_event_id: target },
        target === null
          ? "Event link removed."
          : savedId
            ? "Event link changed."
            : "Event linked.",
      );
    } catch (err) {
      if (alive.current) {
        setError(err.message || "Could not save the event link.");
        if (err.uncertain) setUncertain(true);
      }
    } finally {
      lock.current = false;
      if (alive.current) setSaving(false);
    }
  };

  return (
    <section className="utm-card utm-stack">
      <div className="utm-toolbar">
        <div>
          <h4>Linked public event</h4>
          <p>
            {savedId
              ? `Linked to ${current ? title(current) : `Event #${savedId}`}`
              : "No public event linked yet"}
          </p>
        </div>
        <Badge>{savedId ? "Linked" : "Standalone"}</Badge>
      </div>

      {canLink && (
        <label className="utm-field">
          <span>Add or change the event link</span>
          <select
            value={chosenId}
            disabled={disabled || loading}
            onChange={(e) => {
              setChosenId(e.target.value);
              setError("");
            }}
          >
            <option value="">No linked event</option>

            {savedId && !current && (
              <option value={savedId}>
                Current event #{savedId}
                {loading ? " — loading…" : " — not in available list"}
              </option>
            )}

            {events.map((item) => (
              <option key={item.id} value={String(item.id)}>
                {label(item)}
              </option>
            ))}
          </select>
        </label>
      )}

      {loading && <p role="status">Loading your events…</p>}

      {loadError && (
        <div className="utm-error" role="alert">
          <p>{loadError}</p>
          <Button
            disabled={disabled}
            onClick={retry}
          >
            Retry loading events
          </Button>
        </div>
      )}

      {canLink && !loading && !loadError && !events.length && (
        <p className="utm-info">
          No events are available to link. Add one in My Events, then refresh
          this ticket manager.
        </p>
      )}

      {!canLink && (
        <p className="utm-info">
          Linking to public events is available to hosts, artists, organizers,
          and Pride centers.
        </p>
      )}

      <small>
        Choose the public event where these tickets belong. Review the ticket
        title, location and performance dates to make sure they match.
        Published tickets can appear on the linked public event. Changing a
        link does not replace saved ticket details or performance dates.
        Removing the link keeps your tickets and orders.
      </small>

      <div className="utm-actions">
        {canLink && (
          <Button
            className="utm-add-guest"
            disabled={
              disabled ||
              !changed ||
              (chosenId !== "" && (loading || !selected))
            }
            onClick={() => save(chosenId)}
          >
            {saving
              ? "Saving…"
              : chosenId === ""
                ? "Save without link"
                : savedId
                  ? "Save changed link"
                  : "Add event link"}
          </Button>
        )}

        {savedId && (
          <Button
            danger
            disabled={disabled}
            onClick={() => save("")}
          >
            Remove event link
          </Button>
        )}

        {changed && (
          <Button
            disabled={disabled}
            onClick={() => {
              setChosenId(savedId);
              setError("");
            }}
          >
            Cancel change
          </Button>
        )}
      </div>

      {error && (
        <p className="utm-error" role="alert">
          {error}
          {uncertain &&
            " Use Refresh at the top of the dashboard to check the saved link before retrying."}
        </p>
      )}
    </section>
  );
}

function TicketSetup({ event, step, setStep, editDetails, publicUrl }) {
  const { edit } = useTickets();
  const [dateId, setDateId] = useState("");
  const heading = useRef(null);
  const date =
    event.performances.find((p) => p.id === Number(dateId)) ||
    event.performances[0];
  const changeStep = (next) => {
    setStep(next);
  };
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  const completed = [
    event.performances.length > 0,
    event.tiers.length > 0,
    false,
    event.status === "published",
  ];
  return (
    <section className="utm-stack">
      <nav className="utm-setup-steps" aria-label="Ticket setup steps">
        {setupSteps.map(([title], index) => (
          <button
            type="button"
            key={title}
            className={`utm-setup-step ${step === index ? "is-active" : ""}`}
            aria-current={step === index ? "step" : undefined}
            onClick={() => changeStep(index)}
          >
            <span className="utm-setup-number" aria-hidden="true">
              {completed[index] && step !== index ? "✓" : index + 1}
            </span>
            <span>
              <small>Step {index + 1}</small>
              <strong>{title}</strong>
            </span>
          </button>
        ))}
      </nav>
      <div className="utm-step-heading">
        <h4 ref={heading} tabIndex={-1}>
          Step {step + 1}: {setupSteps[step][0]}
        </h4>
        <p>{setupSteps[step][1]}</p>
        {event.status === "published" && (
          <small>
            This event is live. Saved changes update it immediately.
          </small>
        )}
      </div>
       {step === 0 && (
        <>
          <TicketEventLink
            key={`${event.id}:${event.karaoke_event_id ?? "none"}`}
            event={event}
          />

          <section className="utm-card utm-stack">
            <div className="utm-toolbar">
              <div>
                <h4>{event.title}</h4>
                <p>
                  {event.location_text ||
                    "Add a location so guests know where to go."}
                </p>
                <small>{event.event_timezone}</small>
              </div>
              <Button onClick={editDetails}>Edit event details</Button>
            </div>
            {event.description && (
              <details>
                <summary>Event description</summary>
                <p className="utm-description">{event.description}</p>
              </details>
            )}
            <div className="utm-toolbar">
              <small>
                Default capacity for new dates:{" "}
                <strong>{event.default_max_tickets ?? "No cap set"}</strong>
              </small>
              <Button
                onClick={() =>
                  edit(
                    "Default date capacity",
                    `/events/${event.id}`,
                    [showFields.find((f) => f.name === "max_tickets")].map(
                      (f) => ({
                        ...f,
                        min: Math.max(
                          tierAllocation(defaultScope(event)).assigned,
                          event.performances.length === 1
                            ? tierAllocation(event.performances[0]).assigned
                            : 0,
                        ),
                      }),
                    ),
                    { max_tickets: event.default_max_tickets },
                    "PATCH",
                    "This sets the capacity for new dates. For an event with only one date, it also updates that date. Existing dates in a multi-date event keep their own caps.",
                  )
                }
              >
                Set capacity
              </Button>
            </div>
          </section>
          <Performances
            event={event}
            onSelect={(id) => {
              setDateId(String(id));
              changeStep(2);
            }}
          />
        </>
      )}
      {step === 1 && <Tiers event={event} />}
      {step === 2 && (
        <>
          {date ? (
            <>
              <label className="utm-field">
                <span>Choose a date to check</span>
                <select
                  value={date.id}
                  onChange={(e) => setDateId(e.target.value)}
                >
                  {event.performances.map((p) => (
                    <option key={p.id} value={p.id}>
                      {performanceLabel(p)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="utm-card utm-toolbar">
                <div>
                  <strong>{eventWhen(date)}</strong>
                  <small style={{ display: "block" }}>
                    {date.status} ·{" "}
                    {date.sales_enabled
                      ? "Sales enabled for this date"
                      : "Sales paused for this date"}
                  </small>
                </div>
                <Button
                  onClick={() =>
                    edit(
                      "Date availability & capacity",
                      `/performances/${date.id}`,
                      performanceFields
                        .filter((f) =>
                          ["max_tickets", "sales_enabled", "status"].includes(
                            f.name,
                          ),
                        )
                        .map((f) =>
                          f.name === "max_tickets"
                            ? { ...f, min: tierAllocation(date).assigned }
                            : f,
                        ),
                      date,
                      "PATCH",
                      "Only this date changes. The event must also be published with sales enabled to accept sales.",
                    )
                  }
                >
                  Edit availability & capacity
                </Button>
              </div>
              <Tiers key={date.id} event={event} performance={date} />
            </>
          ) : (
            <Empty>Add a performance date in Step 1 first.</Empty>
          )}
          <details className="utm-details">
            <summary>Copy ticket defaults to several dates</summary>
            <p>
              Use this after changing a ticket type in Step 2. Review which
              settings and dates to update.
            </p>
            <ApplyDefaultsButtons event={event} />
          </details>
        </>
      )}
      {step === 3 && (
        <PublishReview
          key={`${event.id}:${event.status}:${event.sales_enabled}`}
          event={event}
          publicUrl={publicUrl}
          onFix={changeStep}
        />
      )}
      <footer className="utm-step-footer">
        <Button disabled={step === 0} onClick={() => changeStep(step - 1)}>
          ← Back
        </Button>
        <small>Step {step + 1} of 4 · changes save when you press Save</small>
        {step < 3 && (
          <Button
            className="utm-add-guest"
            onClick={() => changeStep(step + 1)}
          >
            Next: {setupSteps[step + 1][0]} →
          </Button>
        )}
      </footer>
    </section>
  );
}
function ApplyDefaultsButtons({ event }) {
  const { setModal } = useTickets();
  return (
    <div className="utm-actions">
      {event.tiers.map((t) => (
        <Button
          key={t.id}
          onClick={() =>
            setModal({
              kind: "apply-tier",
              title: `Apply ${t.name} defaults to dates`,
              eventId: event.id,
              tierId: t.id,
            })
          }
        >
          Apply {t.name}
        </Button>
      ))}
    </div>
  );
}
function PublishReview({ event, publicUrl, onFix }) {
  const { api, mutate, busy } = useTickets();
  const [enableSales, setEnableSales] = useState(event.sales_enabled);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);
  const published = event.status === "published";
  const review = publicationReview(event, enableSales);
  const publish = async () => {
    if (lock.current || busy || uncertain || review.issues.length) return;
    lock.current = true;
    setChecking(true);
    setError("");
    try {
      const latest = await api(`/events/${event.id}`);
      const fresh = publicationReview(latest, enableSales);
      if (fresh.issues.length) {
        setError(fresh.issues.map((issue) => issue.text).join(" "));
        return;
      }
      await mutate(
        `/events/${event.id}`,
        "PATCH",
        { status: "published", sales_enabled: Boolean(enableSales) },
        enableSales
          ? "Event and schedule published. Sales follow each date’s availability and ticket windows."
          : "Event and schedule published. Ticket sales are paused.",
      );
    } catch (err) {
      setError(err.message || errorMessage(err));
      if (err.uncertain) setUncertain(true);
    } finally {
      lock.current = false;
      setChecking(false);
    }
  };
  return (
    <div className="utm-stack">
      {published && (
        <p className="utm-success" role="status">
          ✓ Your event and schedule are published.{" "}
          {event.sales_enabled
            ? "Sales follow the settings for each date."
            : "Ticket sales are paused."}
        </p>
      )}
      <section className="utm-card utm-stack">
        <h4>{event.title}</h4>
        <p>
          {event.location_text || "Location not provided"} ·{" "}
          {event.event_timezone}
        </p>
        <div className="utm-review-dates">
          {review.dates.map((p) => (
            <div className="utm-review-date" key={p.id}>
              <div>
                <strong>{eventWhen(p)}</strong>
                <small>
                  {tierAllocation(p).assigned} tickets assigned · cap{" "}
                  {p.max_tickets ?? "not set"}
                </small>
                <small>
                  {p.tiers
                    .filter((t) => t.is_active)
                    .map((t) => `${t.name} ${amount(t.price)}`)
                    .join(" · ") || "No active ticket types"}
                </small>
              </div>
              <Badge>{p.reviewNote}</Badge>
            </div>
          ))}
        </div>
        {event.performances.some((p) => p.status !== "scheduled") && (
          <small>
            Cancelled and archived dates are excluded from the public schedule.
          </small>
        )}
      </section>
      <label className="utm-check utm-card">
        <span>
          <strong>Enable ticket sales</strong>
          <small style={{ display: "block" }}>
            Each date’s sales toggle and ticket sales window still apply.
          </small>
        </span>
        <Toggle
          checked={enableSales}
          disabled={busy || checking || uncertain}
          onChange={(e) => setEnableSales(e.target.checked)}
        />
      </label>
      {review.issues.length > 0 && (
        <section className="utm-card utm-stack">
          <h4>A few things to finish</h4>
          {review.issues.map((issue, i) => (
            <div className="utm-toolbar" key={i}>
              <p>{issue.text}</p>
              <Button onClick={() => onFix(issue.step)}>
                Go to Step {issue.step + 1}
              </Button>
            </div>
          ))}
        </section>
      )}
      <section className="utm-publish-card utm-stack">
        <h4>
          {published
            ? "Update publishing settings"
            : "Ready to make it public?"}
        </h4>
        <p>
          {published
            ? "Your schedule is already public. Save here to update the event’s sales setting."
            : "This publishes your event and its scheduled dates immediately."}{" "}
          {enableSales
            ? "Enabled dates can accept sales when their ticket sales windows allow it."
            : "Guests can see the schedule, but sales stay paused."}
        </p>
        <Button
          className="utm-add-guest"
          disabled={
            busy ||
            checking ||
            uncertain ||
            review.issues.length > 0 ||
            (published && enableSales === event.sales_enabled)
          }
          onClick={publish}
        >
          {checking || busy
            ? "Saving…"
            : published
              ? "Save publishing settings"
              : event.status === "draft"
                ? "Publish event & schedule"
                : "Republish event & schedule"}
        </Button>
        <small>
          External purchase links do not automatically record orders. Verify
          payments before recording sales.
        </small>
      </section>
      {error && (
        <p className="utm-error" role="alert">
          {error}
          {uncertain
            ? " Refresh the event and check its status before trying again."
            : ""}
        </p>
      )}
      {published &&
        (publicUrl ? (
          <a
            className="utm-button"
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open public event ↗
          </a>
        ) : (
          <p className="utm-info">
            Your event is published. A public page link has not been configured
            in this dashboard.
          </p>
        ))}
      <details className="utm-details">
        <summary>Public event reference</summary>
        <code>{event.public_code}</code>
      </details>
    </div>
  );
}

function compactTierFields(...args) {
  return getTierFields(...args).map((f) => ({
    ...f,
    advanced: !["name", "price", "quantity_total", "is_active"].includes(
      f.name,
    ),
  }));
}
function Performances({ event, onSelect }) {
  const { edit, confirm, role } = useTickets();
  return (
    <section className="utm-stack">
      <div className="utm-toolbar">
        <h4>Your event dates</h4>
        <Button
          className="utm-add-guest"
          onClick={() =>
            edit(
              "Add event dates",
              `/events/${event.id}/performances`,
              [scheduleField],
              {
                performances: [
                  {
                    event_date: "",
                    start_time: event.start_time || "",
                    end_time: event.end_time || "",
                  },
                ],
              },
              "POST",
              `New dates copy your ticket defaults. Default capacity: ${event.default_max_tickets ?? "no cap"}. Times use ${event.event_timezone}.`,
            )
          }
        >
          ＋ Add dates
        </Button>
      </div>
      <div className="utm-tier-grid">
        {event.performances.map((p) => (
          <article className="utm-card utm-stack" key={p.id}>
            <div className="utm-toolbar">
              <h4>{eventWhen(p)}</h4>
              <Badge>{p.status}</Badge>
            </div>
            <small>
              Capacity: {p.max_tickets ?? "No cap set"} ·{" "}
              {tierAllocation(p).assigned} assigned to ticket types
            </small>
            <div className="utm-actions">
              <Button
                onClick={() =>
                  edit(
                    "Edit date & time",
                    `/performances/${p.id}`,
                    performanceFields
                      .filter((f) =>
                        [
                          "event_date",
                          "start_time",
                          "end_time",
                          "max_tickets",
                        ].includes(f.name),
                      )
                      .map((f) =>
                        f.name === "max_tickets"
                          ? {
                              ...f,
                              min: tierAllocation(p).assigned,
                              hint: `${tierAllocation(p).assigned} tickets are already assigned to this date.`,
                            }
                          : f,
                      ),
                    p,
                    "PATCH",
                    "Times are local to the event. An end time before the start time means the event ends the next day.",
                  )
                }
              >
                Edit date & time
              </Button>
              <Button onClick={() => onSelect(p.id)}>Ticket settings →</Button>
              <a className="utm-button" style={{textDecoration:"none",background:"#702238",color:"#ffe2a3",borderColor:"#d5a85e"}}
                href={`/universal-ticket-master?role=${encodeURIComponent(role)}&performance=${encodeURIComponent(p.id)}`}>
                🎟 Open door check-in
              </a>
            </div>
            <details className="utm-details">
              <summary>More date options</summary>
              <Button
                danger
                disabled={event.performances.length <= 1}
                onClick={() =>
                  confirm(
                    "Delete date?",
                    `/performances/${p.id}`,
                    "DELETE",
                    "A date with sales history cannot be deleted. Cancel or archive it in Step 3 instead. At least one date must remain.",
                  )
                }
              >
                Delete date
              </Button>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}
function Tiers({ event, performance }) {
  const { edit, confirm, setModal, moveTier, busy } = useTickets();
  const templates = orderedTiers(event.tiers);
  const tiers = orderedTiers(performance ? performance.tiers : event.tiers);
  const missing = performance
    ? templates.filter((t) => !tiers.some((a) => a.id === t.id))
    : [];
  const editTier = (t) => {
    const template = templates.find((item) => item.id === t.id);
    edit(
      performance ? `Edit ${t.name} for this date` : `Edit ${t.name}`,
      performance
        ? `/performances/${performance.id}/tiers/${t.id}`
        : `/tiers/${t.id}`,
      compactTierFields(
        event,
        performance ? t : template,
        Boolean(performance),
        performance || null,
      ),
      performance ? t : template,
      "PATCH",
      performance
        ? "Only this date changes. Other dates keep their ticket settings."
        : event.performances.length === 1
          ? "These settings also update your only performance date."
          : "These are defaults for new dates. Use Step 3 to copy changes to existing dates.",
    );
  };
  return (
    <section className="utm-stack">
      <AllocationSummary
        scope={performance || defaultScope(event)}
        label={
          performance ? "Tickets for this date" : "Default ticket allocation"
        }
      />
      {!performance && (
        <>
          <div className="utm-toolbar">
            <div>
              <h4>Ticket types</h4>
              <p>Choose a name, price and quantity for each type.</p>
            </div>
            <Button
              className="utm-add-guest"
              disabled={tierLimits(event).max === 0}
              onClick={() =>
                edit(
                  "Add ticket type",
                  `/events/${event.id}/tiers`,
                  compactTierFields(event),
                  {},
                  "POST",
                  "The new ticket type is added to every scheduled date. Quantities must fit each date’s capacity.",
                )
              }
            >
              ＋ Add ticket type
            </Button>
          </div>
          <small>
            You can assign up to {tierLimits(event).max} tickets to a new type
            on every scheduled date.
          </small>
          {tierLimits(event).max === 0 && (
            <p className="utm-info">
              A date or the default allocation is full. Reduce a ticket quantity
              or increase the relevant capacity in Step 1 or Step 3.
            </p>
          )}
        </>
      )}
      {!tiers.length && (
        <Empty>
          {performance
            ? "No ticket types are assigned to this date yet."
            : "Add your first ticket type to get started."}
        </Empty>
      )}
      <div className="utm-tier-grid">
        {tiers.map((t) => {
          const position = templates.findIndex((item) => item.id === t.id);
          return (
            <article key={t.id} className="utm-card utm-stack">
              <div className="utm-toolbar">
                <h4>{t.name}</h4>
                <strong className="utm-price">{amount(t.price)}</strong>
              </div>
              <p>
                <strong>{t.quantity_total}</strong> tickets{" "}
                {performance ? "for this date" : "per date"}
                <Badge>{t.is_active ? "Active" : "Inactive"}</Badge>
              </p>
              {performance && (
                <small>
                  {t.sold_count} sold · {t.remaining_count} remaining
                </small>
              )}
              <Button onClick={() => editTier(t)}>
                {performance
                  ? "Edit tickets for this date"
                  : "Edit ticket type"}
              </Button>
              <details className="utm-details">
                <summary>More ticket options</summary>
                <div className="utm-stack">
                  {t.description && <p>{t.description}</p>}
                  <small>
                    Maximum per order: {t.max_per_order} · Sales:{" "}
                    {localStamp(t.sales_start_at) || "Any time"} →{" "}
                    {localStamp(t.sales_end_at) || "No end"}
                  </small>
                  {!performance && (
                    <div
                      className="utm-actions"
                      role="group"
                      aria-label={`Display order for ${t.name}`}
                    >
                      <small>
                        Position {position + 1} of {templates.length}
                      </small>
                      <Button
                        disabled={busy || position <= 0}
                        aria-label={`Move ${t.name} up`}
                        onClick={() => moveTier(event.id, t.id, -1)}
                      >
                        ↑
                      </Button>
                      <Button
                        disabled={busy || position === templates.length - 1}
                        aria-label={`Move ${t.name} down`}
                        onClick={() => moveTier(event.id, t.id, 1)}
                      >
                        ↓
                      </Button>
                    </div>
                  )}
                  {safeLink(t.purchase_url) && (
                    <a
                      className="utm-button"
                      href={safeLink(t.purchase_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Purchase link ↗
                    </a>
                  )}
                  {!performance && (
                    <Button
                      danger
                      onClick={() =>
                        confirm(
                          "Delete ticket type from every date?",
                          `/tiers/${t.id}`,
                          "DELETE",
                          "Ticket types with sales history cannot be deleted. Make their date allocations inactive instead.",
                        )
                      }
                    >
                      Delete ticket type
                    </Button>
                  )}
                </div>
              </details>
            </article>
          );
        })}
      </div>
      {!performance && (
        <details className="utm-details">
          <summary>Reuse tickets from another event</summary>
          <p>
            Copy a saved ticket type, then choose a quantity that fits this
            event.
          </p>
          <Button
            disabled={tierLimits(event).max === 0}
            onClick={() =>
              setModal({
                kind: "import-tier",
                title: "Reuse a ticket type",
                eventId: event.id,
              })
            }
          >
            Choose an existing ticket type
          </Button>
        </details>
      )}
      {missing.length > 0 && (
        <section className="utm-card utm-stack">
          <h4>Ticket types not assigned to this date</h4>
          <div className="utm-actions">
            {missing.map((t) => (
              <Button
                key={t.id}
                onClick={() =>
                  setModal({
                    kind: "apply-tier",
                    title: `Assign ${t.name} to dates`,
                    eventId: event.id,
                    tierId: t.id,
                  })
                }
              >
                Assign {t.name}
              </Button>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}

function ImportTier({ eventId }) {
  const target = useRead(`/events/${eventId}`);
  const state = useRead("/events");
  const [sourceId, setSourceId] = useState("");
  const [sourceTierId, setSourceTierId] = useState("");
  const source = useRead(sourceId ? `/events/${sourceId}` : null);
  const { mutate, busy } = useTickets();
  const selected = source.data?.tiers.find(
    (t) => t.id === Number(sourceTierId),
  );
  return (
    <div className="utm-stack">
      <p className="utm-info">
        Copy a tier owned by this account. Copies are independent; future edits
        do not change the source event. Review dated sales windows before
        selling.
      </p>
      <ReadState state={state}>
        <SelectField
          disabled={busy}
          label="Source event"
          value={sourceId}
          onChange={(value) => {
            setSourceId(value);
            setSourceTierId("");
          }}
          items={(state.data || [])
            .filter((e) => e.id !== eventId)
            .map((e) => [e.id, e.title])}
        />
      </ReadState>
      {target.error && <ReadState state={target} />}
      {sourceId && (
        <ReadState state={source}>
          <SelectField
            disabled={busy}
            label="Tier to reuse"
            value={sourceTierId}
            onChange={setSourceTierId}
            items={(source.data?.tiers || []).map((t) => [t.id, t.name])}
          />
          {source.data && !source.data.tiers.length && (
            <Empty>This event has no tiers to copy.</Empty>
          )}
          {selected && target.data && (
            <Editor
              key={`${sourceId}:${sourceTierId}`}
              fields={[
                tierFields[0],
                getTierFields(target.data).find(
                  (f) => f.name === "quantity_total",
                ),
              ]}
              initial={{
                name: selected.name,
                quantity_total: selected.quantity_total,
              }}
              note="The server copies the saved defaults, including price, purchase link and sales windows, into this show. Choose a unique name and a capacity that fits every scheduled date. The capacity entered here overrides the source capacity."
              onSubmit={(data) =>
                mutate(
                  `/events/${eventId}/tiers`,
                  "POST",
                  { source_tier_id: selected.id, ...data },
                  "Reusable tier copied to this show.",
                )
              }
            />
          )}
        </ReadState>
      )}
      {state.data?.length === 250 && (
        <small>
          The source list contains the latest 250 events returned by the
          backend.
        </small>
      )}
    </div>
  );
}
function ApplyTier({ eventId, tierId }) {
  const state = useRead(`/events/${eventId}`);
  const { mutate, busy } = useTickets();
  const [ids, setIds] = useState([]);
  const [fields, setFields] = useState(reusableSettings.map((f) => f.name));
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const capacityIssues = state.data
    ? applyCapacityIssues(state.data, tierId, ids, fields)
    : [];
  const toggle = (values, value) =>
    values.includes(value)
      ? values.filter((v) => v !== value)
      : [...values, value];
  const submit = async (e) => {
    e.preventDefault();
    if (
      !ids.length ||
      ids.length > 100 ||
      !fields.length ||
      busy ||
      uncertain ||
      capacityIssues.length
    )
      return;
    setError("");
    try {
      await mutate(
        `/tiers/${tierId}/apply`,
        "POST",
        { performance_ids: ids, fields },
        "Tier defaults applied to the selected dates.",
      );
    } catch (error) {
      setError(error.message);
      if (error.uncertain) setUncertain(true);
    }
  };
  return (
    <ReadState state={state}>
      {state.data && (
        <form onSubmit={submit} className="utm-stack">
          <p className="utm-info">
            Copy the saved reusable defaults into selected dates. Checked
            settings overwrite date-specific values. If a date does not have
            this tier yet, all defaults are copied to create it. Existing
            tickets retain their sale-time price.
          </p>
          <fieldset disabled={busy || uncertain} className="utm-stack">
            <h4>Settings to copy</h4>
            <div className="utm-form-grid">
              {reusableSettings.map((f) => (
                <label key={f.name} className="utm-check utm-card">
                  <span>
                    {f.name === "quantity_total"
                      ? "Capacity per date"
                      : f.label}
                  </span>
                  <Toggle
                    checked={fields.includes(f.name)}
                    onChange={() => setFields(toggle(fields, f.name))}
                  />
                </label>
              ))}
            </div>
            <div className="utm-toolbar">
              <h4>Dates ({ids.length} selected)</h4>
              <div className="utm-actions">
                <Button
                  onClick={() =>
                    setIds(
                      state.data.performances
                        .filter((p) => p.status === "scheduled")
                        .slice(0, 100)
                        .map((p) => p.id),
                    )
                  }
                >
                  Select scheduled (up to 100)
                </Button>
                <Button onClick={() => setIds([])}>Clear</Button>
              </div>
            </div>
            <div className="utm-date-choices">
              {state.data.performances.map((p) => (
                <label key={p.id} className="utm-check utm-card">
                  <span>
                    {performanceLabel(p)}
                    <small style={{ display: "block" }}>
                      {tierAllocation(p).assigned} assigned ·{" "}
                      {tierAllocation(p).left ?? "No cap"} left to assign ·{" "}
                      {tierAllocation(p).cap ?? "No"} cap
                    </small>
                  </span>
                  <Toggle
                    checked={ids.includes(p.id)}
                    disabled={!ids.includes(p.id) && ids.length >= 100}
                    onChange={() => setIds(toggle(ids, p.id))}
                  />
                </label>
              ))}
            </div>
            <small>
              Up to 100 dates per request. The backend rejects the whole update
              if a capacity would be below active tickets. Allocation checks
              also require the combined tier capacities to fit each selected
              date’s cap.
            </small>
          </fieldset>
          {capacityIssues.map((issue, index) => (
            <p key={index} className="utm-error" role="alert">
              {issue}
            </p>
          ))}
          {error && (
            <p className="utm-error" role="alert">
              {error}
              {uncertain
                ? " Close this dialog and review date settings before retrying."
                : ""}
            </p>
          )}
          <Button
            type="submit"
            disabled={
              busy ||
              uncertain ||
              !ids.length ||
              !fields.length ||
              capacityIssues.length > 0
            }
          >
            Apply selected settings
          </Button>
        </form>
      )}
    </ReadState>
  );
}

function localStamp(value) {
  if (!value) return "";
  const [date, time] = value.split("T");
  return `${dateText(date)} ${timeText(time)}`;
}

function Pager({ page, total, size, setPage }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="utm-toolbar">
      <small>
        {total} result{total === 1 ? "" : "s"} · Page {page} of {pages}
      </small>
      <div className="utm-actions">
        <Button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Previous
        </Button>
        <Button disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}
function SearchBar({ placeholder, onSearch }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="utm-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(value.trim());
      }}
    >
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        maxLength={100}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button type="submit">Search</Button>
      <Button
        onClick={() => {
          setValue("");
          onSearch("");
        }}
      >
        Clear
      </Button>
    </form>
  );
}
function PurchaseRequests({ event, performanceId }) {
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const { api, edit, setModal, confirm, refresh, busy } = useTickets();
  const [selected, setSelected] = useState([]);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState("");
  const [emailErrors, setEmailErrors] = useState([]);
  const lock = useRef(false);
  const reviewById = useRef(new Map());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    setSelected([]);
    reviewById.current.clear();
  }, [event.id, performanceId, status]);
  const canSend = (r) => ["pending", "contacted"].includes(r.status)
    && r.payment_email_status === "not_sent";
  const needsReview = (r) => ["pending", "contacted"].includes(r.status)
    && (r.payment_email_status || "review") === "review";

  const canSelect = (r) => canSend(r) || needsReview(r);
  const selectionReason = (r) => {
    if (!["pending", "contacted"].includes(r.status)) return "Closed or declined requests cannot receive payment invitations.";
    return {
      accepted: "A payment email was already accepted for this request.",
      sending: "An email attempt is in progress. Refresh and check its status.",
      unconfirmed: "Check your email history before any manual follow-up; the previous delivery is uncertain.",
    }[r.payment_email_status] || "Review this request’s email status before sending.";
  };

  const selectAllPending = async () => {
    if (lock.current || busy) return;
    lock.current = true;
    setWorking(true);
    setEmailErrors([]);
    try {
      const requests = new Map();
      let pages = 1;
      for (let pageNumber = 1; pageNumber <= pages; pageNumber += 1) {
        if (!mounted.current) return;
        setProgress(`Loading pending requests: page ${pageNumber} of ${pages}…`);
        const result = await api(withPerformance(
          `/events/${event.id}/purchase-requests?status=pending&page=${pageNumber}&per_page=100`,
          performanceId,
        ));
        if (!Array.isArray(result.requests) || !Number.isFinite(Number(result.total))) {
          throw new Error("Unexpected request list. Refresh and try again.");
        }
        // Bound this selection pass to the initial page count; deduplicate IDs
        // if requests change while pages are loading. Each send rechecks eligibility.
        if (pageNumber === 1) pages = Math.max(1, Math.ceil(Number(result.total) / 100));
        for (const r of result.requests) {
          const id = String(r.id);
          if (r.status === "pending" && canSelect(r)) {
            requests.set(id, needsReview(r));
          }
        }
        if (!result.requests.length) break;
      }
      if (mounted.current) {
        reviewById.current = requests;
        const ids = [...requests.keys()];
        const reviewCount = [...requests.values()].filter(Boolean).length;
        setSelected(ids);
        setProgress(ids.length
          ? `${ids.length} pending requests selected across all pages. ${reviewCount} require review before sending.`
          : "No selectable pending requests were found for this event/date. Requests with a previous email attempt are excluded.");
      }
    } catch (error) {
      if (mounted.current) setEmailErrors([errorMessage(error)]);
    } finally {
      lock.current = false;
      if (mounted.current) setWorking(false);
    }
  };

  const sendEmails = async (ids, allowReview = false) => {
    const targets = [...new Set(ids.map(String))];
    const reviewTargets = new Set(targets.filter((id) =>
      allowReview || reviewById.current.get(id) !== false,
    ));
    if (lock.current || busy || !targets.length) return;
    const prompt = `Send payment invitations to ${targets.length} selected request(s)? ` +
      (reviewTargets.size
        ? `${reviewTargets.size} older request(s), or requests without email-status information, require review. Confirm that you checked their email history and want to send these invitations. `
        : "") +
      "This invites payment; it does not reserve tickets or record a sale.";
    if (!window.confirm(prompt)) return;
    lock.current = true;
    setWorking(true);
    setEmailErrors([]);
    let accepted = 0;
    let attempted = 0;
    const failures = [];
    try {
      for (const id of targets) {
        if (!mounted.current) break;
        attempted += 1;
        setProgress(`Sending ${attempted} of ${targets.length}… Keep this screen open.`);
        // Remove attempts from selection, including uncertain outcomes.
        setSelected((old) => old.filter((value) => value !== id));
        try {
          const result = await api(
            `/events/${event.id}/purchase-requests/${id}/payment-email`,
            "POST", { allow_review: reviewTargets.has(id) },
          );
          if (result.email_status === "accepted") accepted += 1;
          else failures.push(`Request #${id}: email delivery was not confirmed. Check your mail history; do not resend automatically.`);
        } catch (error) {
          failures.push(`Request #${id}: ${errorMessage(error)}`);
          // Stop on an unknown outcome, auth failure, or rate limit.
          // Explicit validation failures do not stop other selected requests.
          if (!error.response || error.response.status >= 500 ||
              [401, 403, 429].includes(error.response.status)) break;
        }
      }
    } finally {
      lock.current = false;
      if (mounted.current) {
        setWorking(false);
        setProgress(`${accepted} email(s) accepted for sending. ${attempted} of ${targets.length} requests processed. ${targets.length - attempted} not attempted.`);
        setEmailErrors(failures);
        refresh();
      }
    }
  };
  const state = useRead(
    withPerformance(
      `/events/${event.id}/purchase-requests?status=${encodeURIComponent(status)}&page=${page}&per_page=20`,
      performanceId,
    ),
  );
  useEffect(() => {
    if (!state.loading && !state.error && state.data) {
      const lastPage = Math.max(1, Math.ceil(state.data.total / 20));
      if (page > lastPage) setPage(lastPage);
    }
  }, [state.loading, state.error, state.data, page]);
  return (
    <fieldset disabled={working || busy}>
    <section className="utm-stack">
      <div>
        <h4>Ticket purchase requests</h4>
        <p>
          Review requests from your public Box Office. Requests do not reserve
          tickets or collect payment. Choose who receives a payment invitation.
        </p>
      </div>
      <label className="utm-field">
        <span>Request status</span>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All requests</option>
          {["pending", "contacted", "closed", "declined"].map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </select>
      </label>
      <div className="utm-card utm-stack">
        <div className="utm-actions">
          <Button onClick={selectAllPending}>Select all pending</Button>
          <Button disabled={!selected.length} onClick={() => setSelected([])}>Clear selection</Button>
          <Button className="utm-add-guest" disabled={!selected.length}
            onClick={() => sendEmails(selected)}>
            Send payment emails ({selected.length})
          </Button>
        </div>
        <small>
          Select all includes every page for this event and selected date,
          regardless of the status filter above. New and older requests needing
          review are included. Requests with accepted, in-progress, or uncertain
          email attempts are excluded. Each email is sent separately.
        </small>
        <small>
          You can select older requests together. Before sending, confirm that
          you checked their email history. Sending an invitation does not reserve tickets.
        </small>
      </div>
      {progress && <p className="utm-info" role="status">{progress}</p>}
      {emailErrors.map((message, i) => (
        <p className="utm-error" role="alert" key={i}>{message}</p>
      ))}
      <ReadState state={state}>
        {state.data && (
          <>
            <Pager
              page={page}
              setPage={setPage}
              total={state.data.total}
              size={20}
            />
            {!state.data.requests.length && (
              <Empty>No matching purchase requests.</Empty>
            )}
            <div className="utm-tier-grid">
              {state.data.requests.map((r) => {
                const performance = event.performances.find(
                  (p) => p.id === r.performance_id,
                );
                return (
                  <article className="utm-card utm-stack" key={r.id}>
                    <div className="utm-toolbar">
                      <h4>{r.customer_name}</h4>
                      <Badge>{r.status}</Badge>
                    </div>
                    <label className="utm-check">
                      <span>Select for payment email</span>
                      <input
                        type="checkbox"
                        disabled={!canSelect(r)}
                        checked={selected.includes(String(r.id))}
                        onChange={(e) => {
                          const id = String(r.id);
                          const checked = e.target.checked;
                          reviewById.current.set(id, needsReview(r));
                          setSelected((old) => checked
                            ? [...new Set([...old, id])]
                            : old.filter((value) => value !== id));
                        }}
                      />
                    </label>
                    {!canSelect(r) && <small>{selectionReason(r)}</small>}
                    <code>{r.request_number}</code>
                    <small>
                      Payment email: {{
                        not_sent: "Not sent", review: "Older request — review before sending",
                        sending: "Attempt started — check mail history if this persists",
                        accepted: "Accepted by mail server", unconfirmed: "Delivery unconfirmed — check mail history",
                      }[r.payment_email_status || "review"] || "Review email history"}
                    </small>
                    <strong>{eventWhen(r.performance)}</strong>
                    <p>
                      {r.customer_email}
                      <br />
                      {r.customer_phone}
                    </p>
                    <div>
                      {r.items.map((item) => (
                        <p key={item.tier_id}>
                          {item.quantity} × {item.name} ·{" "}
                          {amount(item.unit_price)} each
                        </p>
                      ))}
                    </div>
                    <strong>
                      Requested estimate: {amount(r.estimated_total)}
                    </strong>
                    {r.notes && <p className="utm-description">{r.notes}</p>}
                    <small>
                      Received {new Date(r.created_at).toLocaleString()}
                    </small>
                    <div className="utm-actions">
                      <Button
                        onClick={() =>
                          edit(
                            "Update request status",
                            `/purchase-requests/${r.id}`,
                            [
                              field("status", "Request status", "select", {
                                required: true,
                                options: [
                                  "pending",
                                  "contacted",
                                  "closed",
                                  "declined",
                                ].map((s) => [s, titleCase(s)]),
                              }),
                            ],
                            r,
                            "PATCH",
                            "This changes the inbox status only. It does not email the customer, reserve tickets or record a payment.",
                          )
                        }
                      >
                        Update status
                      </Button>
                      <Button
                        className="utm-add-guest"
                        disabled={
                          !performance?.available_for_sale ||
                          ["closed", "declined"].includes(r.status)
                        }
                        onClick={() =>
                          setModal({
                            kind: "sale",
                            title: "Record verified sale from request",
                            eventId: event.id,
                            performanceId: r.performance_id,
                            request: r,
                          })
                        }
                      >
                        Record verified sale
                      </Button>
                      <Button
                        disabled={!canSend(r) && !needsReview(r)}
                        onClick={() => {
                          reviewById.current.set(String(r.id), needsReview(r));
                          sendEmails([r.id], needsReview(r));
                        }}
                      >
                        {needsReview(r) ? "Review & send payment email" : "Send payment email"}
                      </Button>
                      <Button danger onClick={() => confirm(
                        "Delete purchase request?", `/purchase-requests/${r.id}`, "DELETE",
                        `Permanently delete request ${r.request_number} from ${r.customer_name}? This cannot be undone. Recorded orders and issued tickets will remain. No payment is refunded and no email is sent.`,
                      )}>
                        Delete request
                      </Button>
                    </div>
                    <small>
                      Confirm availability and payment with the customer first.
                      After recording the sale, mark this request closed.
                    </small>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </ReadState>
    </section>
    </fieldset>
  );
}

function Orders({ event, performanceId }) {
  const { setModal } = useTickets();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [orderId, setOrderId] = useState(null);
  return (
    <section className="utm-stack">
      <div className="utm-toolbar">
        <h4>Orders &amp; parties</h4>
        <div className="utm-actions">
          <ExportOrders eventId={event.id} performanceId={performanceId} />
          <Button
            className="utm-add-guest"
            disabled={
              !(performanceId
                ? event.performances.find((p) => p.id === Number(performanceId))
                    ?.available_for_sale
                : event.available_for_sale)
            }
            onClick={() =>
              setModal({
                kind: "sale",
                title: "Record sale & issue tickets",
                eventId: event.id,
                performanceId,
              })
            }
          >
            ＋ Record sale
          </Button>
        </div>
      </div>
      <SearchBar
        placeholder="Find patron, email, phone or order number"
        onSearch={(q) => {
          setQuery(q);
          setOrderId(null);
        }}
      />
      <label className="utm-field">
        <span>Payment status</span>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOrderId(null);
          }}
        >
          <option value="">All payment statuses</option>
          {["paid", "partially_refunded", "refunded"].map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </select>
      </label>
      {orderId && (
        <OrderDetail
          key={orderId}
          id={orderId}
          onClose={() => setOrderId(null)}
          tiers={event.tiers}
          performanceId={performanceId}
        />
      )}
      <OrderList
        key={`${query}:${status}`}
        eventId={event.id}
        performanceId={performanceId}
        query={query}
        status={status}
        onSelect={setOrderId}
      />
    </section>
  );
}
function OrderList({ eventId, performanceId, query, status, onSelect }) {
  const [page, setPage] = useState(1);
  const state = useRead(
    withPerformance(
      `/events/${eventId}/orders?q=${encodeURIComponent(query)}&payment_status=${encodeURIComponent(status)}&page=${page}&per_page=25`,
      performanceId,
    ),
  );
  return (
    <ReadState state={state}>
      {state.data && (
        <>
          <Pager
            page={page}
            setPage={setPage}
            total={state.data.total}
            size={25}
          />
          <div className="utm-tier-grid">
            {state.data.orders.map((o) => (
              <article key={o.id} className="utm-card utm-stack">
                <div className="utm-toolbar">
                  <h4>{o.customer_name}</h4>
                  <strong>{amount(o.total_amount)}</strong>
                </div>
                <small>
                  {o.customer_email ||
                    o.customer_phone ||
                    "No contact information"}
                </small>
                <small>
                  {o.performance
                    ? eventWhen(o.performance)
                    : `Performance #${o.performance_id}`}
                </small>
                <code>{o.order_number}</code>
                <div>
                  <Badge>{o.payment_status}</Badge>
                  <Badge>{o.payment_method}</Badge>
                </div>
                <Button onClick={() => onSelect(o.id)}>
                  View party &amp; tickets
                </Button>
              </article>
            ))}
          </div>
          {!state.data.orders.length && <Empty>No matching orders.</Empty>}
        </>
      )}
    </ReadState>
  );
}
function OrderDetail({ id, onClose, tiers, performanceId }) {
  const state = useRead(`/orders/${id}`);
  const { action, confirm } = useTickets();
  const o = state.data;
  const unused = o?.tickets.filter((t) => t.status === "issued").length || 0;
  return (
    <section className="utm-card utm-stack">
      <div className="utm-toolbar">
        <h4>Party details</h4>
        <Button onClick={onClose}>Close party</Button>
      </div>
      <ReadState state={state}>
        {o && (
          <div className="utm-stack">
            <div>
              <h4>{o.customer_name}</h4>
              <code>{o.order_number}</code>
              <p>
                {o.customer_email} {o.customer_phone}
              </p>
              <p>{o.performance && eventWhen(o.performance)}</p>
              <p>{o.notes}</p>
            </div>
            <div className="utm-actions">
              <Badge>{o.payment_status}</Badge>
              <Badge>{o.payment_method}</Badge>
              <strong>{amount(o.total_amount)} original order</strong>
            </div>
            {o.payment_reference && (
              <p>Payment reference: {o.payment_reference}</p>
            )}
            <Stats
              items={[
                ["Tickets created", o.tickets.length],
                ["Unused", unused],
                [
                  "Checked in",
                  o.tickets.filter((t) => t.status === "checked_in").length,
                ],
              ]}
            />
            {!performanceId && (
              <p className="utm-info">
                Select this party’s performance date above to check in.
              </p>
            )}
            <div className="utm-actions">
              <Button
                disabled={
                  !unused ||
                  !performanceId ||
                  Number(performanceId) !== o.performance_id
                }
                onClick={() =>
                  action(
                    `/orders/${id}/check-in`,
                    "All unused tickets in this party checked in.",
                    { performance_id: Number(performanceId) },
                  )
                }
              >
                Check in entire party ({unused})
              </Button>
              <Button
                danger
                disabled={!unused}
                onClick={() =>
                  confirm(
                    "Record refund for unused tickets?",
                    `/orders/${id}/refund`,
                    "POST",
                    `This marks ${unused} unused ticket(s) refunded and releases their inventory. Checked-in, void and already refunded tickets stay unchanged. Refund money separately through your payment provider.`,
                  )
                }
              >
                Refund unused tickets
              </Button>
            </div>
            <TicketCards
              tickets={o.tickets}
              tiers={tiers}
              performanceId={performanceId}
            />
          </div>
        )}
      </ReadState>
    </section>
  );
}
function TicketCards({ tickets, tiers, performanceId }) {
  const { action, confirm, setModal } = useTickets();
  return (
    <div className="utm-tier-grid">
      {tickets.map((t) => (
        <article className="utm-card utm-stack" key={t.id}>
          <div className="utm-toolbar">
            <h4>{t.guest_name || "Guest"}</h4>
            <Badge>{t.status}</Badge>
          </div>
          <small>
            {tiers.find((tier) => tier.id === t.tier_id)?.name ||
              `Tier #${t.tier_id}`}{" "}
            · {amount(t.price_paid)} · Order #{t.order_id}
          </small>
          <code>{t.ticket_code}</code>
          {t.checked_in_at && (
            <small>
              Checked in {new Date(t.checked_in_at).toLocaleString()}
            </small>
          )}
          <div className="utm-actions">
            {t.status === "issued" && (
              <>
                <Button
                  className="utm-add-guest"
                  disabled={
                    !performanceId || Number(performanceId) !== t.performance_id
                  }
                  onClick={() =>
                    action(
                      `/tickets/${t.id}/check-in`,
                      `${t.guest_name || "Guest"} checked in.`,
                      { performance_id: Number(performanceId) },
                    )
                  }
                >
                  Check in
                </Button>
                <Button
                  danger
                  onClick={() =>
                    confirm(
                      "Record ticket refund?",
                      `/tickets/${t.id}/refund`,
                      "POST",
                      "Mark this unused ticket refunded and release its inventory. This does not transfer money. Complete the payment refund separately.",
                    )
                  }
                >
                  Refund
                </Button>
              </>
            )}
            {t.status === "checked_in" && (
              <Button
                onClick={() =>
                  action(
                    `/tickets/${t.id}/undo-check-in`,
                    "Check-in undone. Ticket can be used again.",
                  )
                }
              >
                Undo check-in
              </Button>
            )}
            <Button
              onClick={() =>
                setModal({
                  kind: "history",
                  title: "Ticket activity",
                  ticketId: t.id,
                })
              }
            >
              History
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}
function CheckIn({ event, performanceId }) {
  const { role } = useTickets();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [tier, setTier] = useState("");
  if (!performanceId)
    return (
      <Empty>
        Select a performance date above to open its check-in roster.
      </Empty>
    );
  return (
    <section className="utm-stack">
      <div className="utm-toolbar"><h4>Welcome your guests</h4>
      <a className="utm-button" style={{textDecoration:"none",background:"#702238",color:"#ffe2a3",borderColor:"#d5a85e"}}
        href={`/universal-ticket-master?role=${encodeURIComponent(role)}&performance=${encodeURIComponent(performanceId)}`}>
        🎟 Open door check-in
      </a></div>
      <ScanCode event={event} performanceId={performanceId} />
      <SearchBar
        placeholder="Find guest, patron or ticket code"
        onSearch={setQuery}
      />
      <div className="utm-form-grid">
        <label className="utm-field">
          <span>Ticket status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {["issued", "checked_in", "refunded", "void"].map((s) => (
              <option key={s} value={s}>
                {titleCase(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="utm-field">
          <span>Ticket tier</span>
          <select value={tier} onChange={(e) => setTier(e.target.value)}>
            <option value="">All tiers</option>
            {event.tiers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Roster
        key={`${query}:${status}:${tier}`}
        event={event}
        performanceId={performanceId}
        query={query}
        status={status}
        tier={tier}
      />
    </section>
  );
}
function Roster({ event, performanceId, query, status, tier }) {
  const [page, setPage] = useState(1);
  const state = useRead(
    withPerformance(
      `/events/${event.id}/tickets?q=${encodeURIComponent(query)}&status=${encodeURIComponent(status)}${tier ? `&tier_id=${encodeURIComponent(tier)}` : ""}&page=${page}&per_page=50`,
      performanceId,
    ),
  );
  return (
    <ReadState state={state}>
      {state.data && (
        <>
          <Pager
            page={page}
            total={state.data.total}
            size={50}
            setPage={setPage}
          />
          <TicketCards
            tickets={state.data.tickets}
            tiers={event.tiers}
            performanceId={performanceId}
          />
          {!state.data.tickets.length && <Empty>No matching guests.</Empty>}
        </>
      )}
    </ReadState>
  );
}
function ScanCode({ event, performanceId }) {
  const { api, action } = useTickets();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const lock = useRef(false);
  const current = useRef(true);
  useEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, []);
  const submit = async (e) => {
    e.preventDefault();
    if (lock.current || !code.trim()) return;
    lock.current = true;
    setReading(true);
    setError("");
    try {
      // The backend /tickets/scan endpoint checks ownership across ALL events.
      // Resolve an exact code inside the selected event before checking it in,
      // so scanning a ticket for another event cannot admit the wrong guest.
      const result = await api(
        withPerformance(
          `/events/${event.id}/tickets?q=${encodeURIComponent(code.trim())}&per_page=100&page=1`,
          performanceId,
        ),
      );
      if (!current.current) return;
      const ticket = result.tickets.find((t) => t.ticket_code === code.trim());
      if (!ticket)
        throw new Error(
          "This ticket code was not found for the selected performance date.",
        );
      if (ticket.status !== "issued")
        throw new Error(
          `This ticket is ${titleCase(ticket.status)} and cannot be checked in.`,
        );
      // Individual endpoint atomically validates ticket status after lookup.
      const saved = await action(
        `/tickets/${ticket.id}/check-in`,
        `${ticket.guest_name || "Guest"} checked in.`,
        { performance_id: Number(performanceId) },
      );
      if (saved && current.current) setCode("");
    } catch (e2) {
      if (current.current)
        setError(
          e2.response || e2.isAxiosError ? errorMessage(e2) : e2.message,
        );
    } finally {
      lock.current = false;
      if (current.current) setReading(false);
    }
  };
  return (
    <form onSubmit={submit} className="utm-card utm-stack">
      <label className="utm-field">
        <span>Scan or paste a ticket code</span>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          maxLength={90}
          required
          placeholder="Raw ticket code · scanner can press Enter"
          disabled={reading}
        />
      </label>
      <small>
        Only tickets for {event.title} on{" "}
        {eventWhen(
          event.performances.find((p) => p.id === Number(performanceId)) || {},
        )}{" "}
        will be admitted. Keyboard scanners and pasted codes are supported.
      </small>
      {error && (
        <p className="utm-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={reading || !code.trim()}>
        {reading ? "Checking ticket…" : "Validate & check in"}
      </Button>
    </form>
  );
}
function History({ ticketId }) {
  const state = useRead(`/tickets/${ticketId}/history`);
  return (
    <ReadState state={state}>
      {state.data?.length ? (
        state.data.map((h) => (
          <div className="utm-list-row" key={h.id}>
            <div>
              <strong>{titleCase(h.action)}</strong>
              <span>
                {h.created_at ? new Date(h.created_at).toLocaleString() : ""}
              </span>
              <small>
                {h.checked_by} · {titleCase(h.method)}
                {h.notes ? ` · ${h.notes}` : ""}
              </small>
            </div>
          </div>
        ))
      ) : (
        <Empty>No activity recorded yet.</Empty>
      )}
    </ReadState>
  );
}

function NewSale({ eventId, initialPerformanceId, initialRequest }) {
  const { busy } = useTickets();
  const state = useRead(`/events/${eventId}`);
  const [chosen, setChosen] = useState(initialPerformanceId || "");
  const event = state.data;
  const performances = event?.performances || [];
  const selectedId =
    chosen || (performances.length === 1 ? performances[0].id : "");
  const performance = performances.find((p) => p.id === Number(selectedId));
  return (
    <ReadState state={state}>
      {event && (
        <div className="utm-stack">
          <PerformanceSelect
            performances={performances}
            value={performance?.id || ""}
            onChange={setChosen}
            disabled={busy}
            label="Performance for this sale"
            allLabel="Choose a performance date…"
          />
          {performance ? (
            <SaleForm
              key={performance.id}
              event={event}
              performance={performance}
              initialRequest={
                initialRequest?.performance_id === performance.id
                  ? initialRequest
                  : null
              }
            />
          ) : (
            <Empty>Choose the date the patron will attend.</Empty>
          )}
        </div>
      )}
    </ReadState>
  );
}
function SaleForm({ event, performance, initialRequest }) {
  const { mutate, busy, api } = useTickets();
  const [patron, setPatron] = useState({
    customer_name: initialRequest?.customer_name || "",
    customer_email: initialRequest?.customer_email || "",
    customer_phone: initialRequest?.customer_phone || "",
    payment_reference: "",
    notes: initialRequest
      ? `Purchase request ${initialRequest.request_number}${initialRequest.notes ? ` — ${initialRequest.notes}` : ""}`
      : "",
  });
  const [method, setMethod] = useState("debit");
  const [quantities, setQuantities] = useState(() =>
    Object.fromEntries(
      (initialRequest?.items || []).map((item) => [
        item.tier_id,
        item.quantity,
      ]),
    ),
  );
  const [names, setNames] = useState({});
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const tiers = performance.tiers.filter(
    (t) => t.on_sale && t.available_for_sale > 0,
  );
  const unavailableRequestedItems = (initialRequest?.items || []).filter(
    (item) => !tiers.some((tier) => tier.id === item.tier_id),
  );
  const items = tiers
    .filter((t) => Number(quantities[t.id]) > 0)
    .map((t) => ({
      tier_id: t.id,
      quantity: Number(quantities[t.id]),
      guest_names: Array.from(
        { length: Number(quantities[t.id]) },
        (_, i) => names[t.id]?.[i]?.trim() || null,
      ),
    }));
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const cents =
    method === "complimentary"
      ? 0
      : items.reduce(
          (sum, item) =>
            sum +
            Math.round(
              Number(tiers.find((t) => t.id === item.tier_id).price) * 100,
            ) *
              item.quantity,
          0,
        );
  const invalid =
    !count ||
    count > 100 ||
    count > performance.available_for_sale ||
    items.some((item) => {
      const tier = tiers.find((t) => t.id === item.tier_id);
      return (
        !Number.isInteger(item.quantity) ||
        item.quantity >
          Math.min(tier.max_per_order, tier.available_for_sale, 100)
      );
    });
  const submit = async (e) => {
    e.preventDefault();
    if (invalid || !confirmed || busy || uncertain) return;
    setError("");
    try {
      await mutate(
        `/events/${event.id}/sales`,
        "POST",
        {
          ...patron,
          performance_id: performance.id,
          customer_name: patron.customer_name.trim(),
          payment_reference: patron.payment_reference.trim() || null,
          payment_method: method,
          items,
        },
        "Order recorded and tickets issued. Find the party in Orders to view its ticket codes.",
        (result) => sendTicketReceipt({ result, api, event, performance, expectedCount: count }),
      );
    } catch (e2) {
      setError(e2.message);
      if (e2.uncertain) setUncertain(true);
    }
  };
  return (
    <form className="utm-form" onSubmit={submit}>
      <strong>
        {eventWhen(performance)} · {event.event_timezone}
      </strong>
      <p className="utm-info">
        Record a payment you have already verified, or issue complimentary
        tickets. This form does not charge a card. Guest names left blank use
        the patron name.
      </p>
      {initialRequest && (
        <p className="utm-info">
          Review the quantities and current prices with the customer before
          recording this sale. The original request did not reserve tickets.
          {unavailableRequestedItems.length > 0 &&
            ` Some requested ticket types are no longer available and have been excluded: ${unavailableRequestedItems.map((item) => item.name || `Ticket type ${item.tier_id}`).join(", ")}.`}
        </p>
      )}
      <fieldset disabled={busy || uncertain}>
        <div className="utm-stack">
          <div className="utm-form-grid">
            <label className="utm-field">
              <span>Patron name *</span>
              <input
                required
                maxLength={200}
                value={patron.customer_name}
                onChange={(e) =>
                  setPatron((p) => ({ ...p, customer_name: e.target.value }))
                }
              />
            </label>
            <label className="utm-field">
              <span>Email for ticket confirmation *</span>
              <input
                required
                type="email"
                maxLength={255}
                value={patron.customer_email}
                onChange={(e) =>
                  setPatron((p) => ({ ...p, customer_email: e.target.value }))
                }
              />
            </label>
            <label className="utm-field">
              <span>Phone</span>
              <PatronPhoneInput
                value={patron.customer_phone}
                onChange={(v) =>
                  setPatron((p) => ({ ...p, customer_phone: v }))
                }
              />
            </label>
            <label className="utm-field">
              <span>Payment method</span>
              <select
                value={method}
                onChange={(e) => {
                  setMethod(e.target.value);
                  setConfirmed(false);
                }}
              >
                {[
                  "debit",
                  "card",
                  "cash",
                  "external",
                  "complimentary",
                  "other",
                ].map((m) => (
                  <option key={m} value={m}>
                    {titleCase(m)}
                  </option>
                ))}
              </select>
            </label>
            <label className="utm-field">
              <span>
                Payment reference{method === "external" ? " *" : " (optional)"}
              </span>
              <input
                required={method === "external"}
                maxLength={200}
                value={patron.payment_reference}
                onChange={(e) =>
                  setPatron((p) => ({
                    ...p,
                    payment_reference: e.target.value,
                  }))
                }
              />
            </label>
            <label className="utm-field">
              <span>Order notes</span>
              <textarea
                maxLength={10000}
                rows={2}
                value={patron.notes}
                onChange={(e) =>
                  setPatron((p) => ({ ...p, notes: e.target.value }))
                }
              />
            </label>
          </div>
          {!tiers.length && (
            <Empty>
              No tiers are currently on sale. Publish the event, enable sales
              and check the tier sale windows.
            </Empty>
          )}
          {tiers.map((t) => {
            const max = Math.min(t.max_per_order, t.available_for_sale, 100);
            const quantity = Number(quantities[t.id]) || 0;
            return (
              <div className="utm-card utm-stack" key={t.id}>
                <div className="utm-toolbar">
                  <div>
                    <h4>{t.name}</h4>
                    <small>
                      {amount(t.price)} each · {t.available_for_sale} available
                    </small>
                  </div>
                  <label className="utm-field">
                    <span>Quantity · {t.name}</span>
                    <input
                      type="number"
                      min={0}
                      max={max}
                      step={1}
                      value={quantities[t.id] ?? 0}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (
                          raw === "" ||
                          (/^\d+$/.test(raw) && Number(raw) <= max)
                        ) {
                          setQuantities((q) => ({ ...q, [t.id]: raw }));
                          setConfirmed(false);
                        }
                      }}
                    />
                  </label>
                </div>
                {quantity > 0 && (
                  <div className="utm-form-grid">
                    {Array.from({ length: quantity }, (_, i) => (
                      <label className="utm-field" key={i}>
                        <span>
                          {t.name} · Guest {i + 1}
                        </span>
                        <input
                          maxLength={200}
                          placeholder={
                            patron.customer_name || "Uses patron name if blank"
                          }
                          value={names[t.id]?.[i] || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            setNames((n) => ({
                              ...n,
                              [t.id]: { ...n[t.id], [i]: value },
                            }));
                          }}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div className="utm-total">
            <span>
              {count} ticket{count === 1 ? "" : "s"} · estimated total
            </span>
            <strong>{amount(cents / 100)}</strong>
          </div>
          <small>
            Server verifies final pricing and availability. Limit: 100 tickets
            per order, within each tier limit and the performance capacity.
          </small>
          {count > performance.available_for_sale && (
            <p className="utm-error">
              The order exceeds the performance’s current available inventory.
            </p>
          )}
          <label className="utm-check utm-card">
            <span>
              {method === "complimentary"
                ? "I confirm these tickets are complimentary."
                : "I verified receipt of the payment shown above."}
            </span>
            <Toggle
              required
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
          </label>
        </div>
      </fieldset>
      {error && (
        <p className="utm-error" role="alert">
          {error}
        </p>
      )}
      {uncertain && (
        <p className="utm-info">
          The outcome is unknown. Close this form, refresh Orders and confirm
          whether this transaction already exists before recording another sale.
        </p>
      )}
      <Button
        type="submit"
        className="utm-add-guest"
        disabled={busy || uncertain || invalid || !confirmed}
      >
        {busy ? "Recording…" : "Record order & issue tickets"}
      </Button>
    </form>
  );
}

function ExportOrders({ eventId, performanceId }) {
  const { api } = useTickets();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const lock = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const download = async () => {
    if (lock.current) return;
    lock.current = true;
    setLoading(true);
    setError("");
    try {
      const blob = await api(
        withPerformance(`/events/${eventId}/orders/export.csv`, performanceId),
        "GET",
        undefined,
        undefined,
        "blob",
      );
      if (!alive.current) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ticket-sales-${eventId}${performanceId ? `-date-${performanceId}` : "-full-run"}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if (alive.current) setError(errorMessage(e));
    } finally {
      lock.current = false;
      if (alive.current) setLoading(false);
    }
  };
  return (
    <div>
      <Button disabled={loading} onClick={download}>
        {loading ? "Preparing…" : "Export orders CSV"}
      </Button>
      {error && (
        <p className="utm-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
function RevenueStats({ data, owner = false }) {
  return (
    <Stats
      items={[
        ["Gross recorded", amount(data.gross_revenue)],
        ["Refunds recorded", amount(data.refunded_amount)],
        ["After refunds", amount(data.net_revenue)],
        ["Potential revenue", amount(data.potential_revenue)],
        ["Remaining potential", amount(data.remaining_potential_revenue)],
        ["Projected sellout", amount(data.projected_sellout_revenue)],
        ["Active tickets", data.tickets_sold],
        [
          owner ? "Remaining capacity" : "Checked in",
          owner ? data.tickets_available : data.tickets_checked_in,
        ],
        [
          owner ? "Events" : "Orders",
          owner ? data.event_count : data.total_orders,
        ],
      ]}
    />
  );
}
function Overview() {
  const state = useRead("/overview");
  return (
    <section className="utm-card utm-stack">
      <h4>Your ticket revenue</h4>
      <p>
        Recorded sales across all your events and performance dates. Amounts are
        before processing fees and expenses.
      </p>
      <ReadState state={state}>
        {state.data && (
          <>
            <RevenueStats data={state.data} owner />
            <p>
              {state.data.performance_count} performance dates across all
              events.
            </p>
            <div className="utm-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Active tickets</th>
                    <th>Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data.events.map((e) => (
                    <tr key={e.id}>
                      <td>{e.title}</td>
                      <td>
                        {e.performance_count} date(s) · from{" "}
                        {dateText(e.event_date)}
                      </td>
                      <td>{e.status}</td>
                      <td>{e.sold_count}</td>
                      <td>{e.remaining_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!state.data.events.length && <Empty>No events yet.</Empty>}
          </>
        )}
      </ReadState>
      <p className="utm-info">
        Potential revenue is an upper bound at current active-tier prices,
        respecting each date’s cap. Remaining potential excludes ended,
        cancelled and archived dates and expired sales windows, but includes
        paused sales that may resume. Projected sellout is revenue after refunds
        plus remaining potential. Remaining capacity includes inventory that is
        not currently on sale. Recorded refunds do not send money back to
        customers. External payment links do not synchronize orders.
      </p>
    </section>
  );
}
function EventRevenue({ eventId, performanceId }) {
  const state = useRead(
    withPerformance(`/events/${eventId}/stats`, performanceId),
  );
  const data = state.data;
  return (
    <section className="utm-card utm-stack">
      <div className="utm-toolbar">
        <h4>{performanceId ? "Selected date revenue" : "Full-run revenue"}</h4>
        <ExportOrders eventId={eventId} performanceId={performanceId} />
      </div>
      <ReadState state={state}>
        {data && (
          <>
            <RevenueStats data={data} />
            <Stats
              items={[
                ["Complimentary active", data.complimentary_tickets],
                ["Remaining", data.remaining_tickets],
                ["On sale now", data.available_for_sale],
              ]}
            />
            <p className="utm-info">
              {data.note} Revenue after recorded refunds is not profit.
            </p>
            <h4>By performance date</h4>
            <div className="utm-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Active</th>
                    <th>After refunds</th>
                    <th>Potential</th>
                    <th>Remaining potential</th>
                    <th>Projected sellout</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.performances || []).map((p) => (
                    <tr key={p.id}>
                      <td>{eventWhen(p)}</td>
                      <td>{p.status}</td>
                      <td>{p.tickets_sold}</td>
                      <td>{amount(p.net_revenue)}</td>
                      <td>{amount(p.potential_revenue)}</td>
                      <td>{amount(p.remaining_potential_revenue)}</td>
                      <td>{amount(p.projected_sellout_revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h4>By ticket tier</h4>
            <div className="utm-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Tier</th>
                    <th>Active</th>
                    <th>Checked in</th>
                    <th>Gross</th>
                    <th>Refunds</th>
                    <th>After refunds</th>
                  </tr>
                </thead>
                <tbody>
                  {data.tiers.map((t) => (
                    <tr key={t.id}>
                      <td>{t.name}</td>
                      <td>{t.sold_count}</td>
                      <td>{t.checked_in_count}</td>
                      <td>{amount(t.gross_revenue)}</td>
                      <td>{amount(t.refunded_amount)}</td>
                      <td>{amount(t.net_revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h4>Sales by day (UTC)</h4>
            <div className="utm-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Orders</th>
                    <th>Gross recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sales_by_day.map((day) => (
                    <tr key={day.day}>
                      <td>{dateText(day.day)}</td>
                      <td>{day.orders}</td>
                      <td>{amount(day.gross_revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </ReadState>
    </section>
  );
}
const styles = `
.utm-schedule-row{padding:12px;border:1px solid #428ea1;border-radius:10px;background:#10313e55}
.utm-date-choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:8px;max-height:340px;overflow-y:auto}
.utm-stats strong{overflow-wrap:anywhere}


.utm .utm-stats-heading{font-size:11px;font-weight:750;letter-spacing:.04em;margin-top:10px}
.utm .utm-stats-heading--run{color:#dfc9ff}.utm .utm-stats-heading--date{color:#9cecff}
.utm-stats.utm-stats--run>div{background:#302044;border-color:#a879d8}.utm-stats.utm-stats--run strong{color:#ead2ff}.utm-stats.utm-stats--run span{color:#e0cdec}
.utm-stats.utm-stats--date>div{background:#10313e;border-color:#3cb5d2}.utm-stats.utm-stats--date strong{color:#8cecff}.utm-stats.utm-stats--date span{color:#d0f1f8}
.utm-stats.utm-stats--date>div:nth-child(2){background:#172e53;border-color:#648ee5}.utm-stats.utm-stats--date>div:nth-child(2) strong{color:#adcaff}
.utm-stats.utm-stats--date>div:nth-child(3){background:#103b30;border-color:#40bf95}.utm-stats.utm-stats--date>div:nth-child(3) strong{color:#8effcf}
.utm-stats.utm-stats--date>div:nth-child(4){background:#3f3017;border-color:#d4a749}.utm-stats.utm-stats--date>div:nth-child(4) strong{color:#ffdb8b}
.utm-date-focus-bar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;margin-bottom:12px;border:1px solid #3cb5d2;border-radius:12px;background:#10313e;color:#e4faff}
.utm-date-focus-bar>div{min-width:0;overflow-wrap:anywhere}.utm-date-focus-bar .utm-eyebrow{color:#9cecff}.utm-date-focus-bar h4{margin-top:3px}

.utm-view-switch{display:inline-flex;gap:4px;padding:4px;border:1px solid var(--vd-border,#414766);border-radius:12px;background:var(--vd-page,#101424)}
.utm-view-switch>.utm-button{min-width:82px}
.utm-ticket-count{display:inline-flex;align-items:center;justify-content:center;gap:7px;width:fit-content;min-width:76px;padding:5px 10px;border:1px solid #5fffd0;border-radius:10px;background:#082d27;color:#91ffe1;box-shadow:0 0 12px #31ffc733}
.utm-ticket-count>strong{font-size:24px;line-height:1.1;font-weight:850;text-shadow:0 0 9px #48ffc680}
.utm-ticket-count>span{font-size:10px;font-weight:700;color:#baffea}
.utm-records td{overflow-wrap:anywhere}
.utm-records--cards{overflow:visible}
.utm-records--cards table,.utm-records--cards tbody{display:block;width:100%}
.utm-records--cards thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.utm-records--cards tbody{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:10px}
.utm-records--cards tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:13px;border:1px solid var(--vd-border,#414766);border-radius:13px;background:var(--vd-surface-solid,#161a2c);min-width:0;align-content:start}
.utm-records--cards td{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0;padding:0;border:0}
.utm-records--cards td::before{content:attr(data-label);font-size:10px;font-weight:750;letter-spacing:.04em;color:var(--vd-accent,#c7baff);text-transform:uppercase}
.utm-records--cards td:first-child,.utm-records--cards td:last-child{grid-column:1/-1}
.utm-records--cards td:first-child>strong{font-size:16px}
.utm-records--cards td:last-child{border-top:1px solid var(--vd-border,#414766);padding-top:9px}
.utm-records--cards td .utm-actions{min-width:0;width:100%}
.utm-records--cards td:last-child>.utm-button{width:100%}
.utm-select-action{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);align-items:end;gap:10px;margin-bottom:12px}.utm-select-action>fieldset,.utm-select-action>.utm-field{min-width:0;width:100%}.utm-select-action>.utm-button{width:100%;min-width:0;min-height:44px;overflow-wrap:anywhere}.utm-select-action select{min-height:44px;text-overflow:ellipsis}.utm-stack>.utm-select-action{margin-bottom:0}
.utm-help-trigger{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin-left:9px;border:1px solid var(--vd-accent,#c7baff);border-radius:50%;font-weight:800;background:var(--vd-tint,#292944);color:var(--vd-accent,#c7baff);cursor:pointer}
.utm-flow-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:14px 0 8px}
.utm-flow-tab{display:flex;align-items:center;text-align:left;gap:10px;border:1px solid var(--vd-border,#414766);border-radius:12px;background:var(--vd-surface-solid,#161a2c);color:var(--vd-text,#f4f4fb);padding:12px;min-width:0;cursor:pointer}
.utm-flow-tab.is-active{border-color:var(--vd-accent,#c7baff);background:var(--vd-tint,#292944)}
.utm-flow-tab strong{font-size:12px;display:block}.utm-flow-tab small{display:block;font-size:10px;margin-top:2px}.utm-step-num{flex-shrink:0;display:grid;place-items:center;border-radius:9px;width:35px;height:35px;font-size:12px;font-weight:800;background:var(--vd-primary,#6554bd);color:white}
.utm-step-description{font-size:12px;margin:0 0 14px!important;color:var(--vd-muted,#b9bfd4)}
.utm-guide{border:1px solid var(--vd-accent,#c7baff);background:var(--vd-surface-solid,#161a2c);border-radius:14px;padding:14px;margin:12px 0}
.utm-guide>p{font-size:12px;margin:9px 0!important}.utm-guide-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}
.utm-guide-grid button{text-align:left;padding:12px;border:1px solid var(--vd-border,#414766);border-radius:10px;background:var(--vd-tint,#292944);color:var(--vd-text,#f4f4fb);cursor:pointer}
.utm-guide-grid strong,.utm-guide-grid span{display:block}.utm-guide-grid span{font-size:12px;margin-top:5px;color:var(--vd-muted,#b9bfd4)}
.utm-revenue-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:10px}.utm-revenue-tile{display:flex;flex-direction:column;gap:5px;border:1px solid var(--vd-border,#414766);border-radius:12px;padding:16px;background:var(--vd-tint,#292944)}
.utm-revenue-tile strong{font-size:clamp(18px,2.4vw,28px);color:var(--vd-accent,#c7baff);overflow-wrap:anywhere}.utm-revenue-tile small,.utm-revenue-tile span{color:var(--vd-muted,#b9bfd4);font-size:11px}
@media(max-width:780px){.utm-flow-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:420px){.utm-flow-tab{padding:9px;gap:7px}.utm-step-num{height:30px;width:30px}.utm-guide-grid,.utm-revenue-grid{grid-template-columns:1fr}}

.utm{color:var(--vd-text,#f4f4fb);font:14px/1.55 system-ui,-apple-system,sans-serif;min-width:0;width:100%;color-scheme:dark}
.utm *{box-sizing:border-box}.utm h3,.utm h4,.utm p{margin:0}.utm h3{font-size:23px;letter-spacing:-.5px;font-weight:750}.utm h4{font-size:16px;font-weight:700}.utm p{color:var(--vd-muted,#b9bfd4)}.utm small{font-size:12px;color:var(--vd-muted,#b9bfd4)}.utm code{font-size:11px;overflow-wrap:anywhere;word-break:break-word}.utm input,.utm select,.utm textarea,.utm button{font:inherit}.utm input,.utm select,.utm textarea{width:100%;min-width:0;border:1px solid var(--vd-border,#414766);border-radius:9px;padding:10px 11px;color:var(--vd-text,#f4f4fb);background:var(--vd-page,#101424);min-height:42px}.utm select option{background:var(--vd-surface-solid,#161a2c);color:var(--vd-text,#f4f4fb)}.utm textarea{resize:vertical}.utm :focus-visible{outline:2px solid var(--vd-accent,#b5abff);outline-offset:3px}.utm button{cursor:pointer}.utm button:disabled{opacity:.45;cursor:not-allowed}.utm fieldset{margin:0;padding:0;border:0;min-width:0}.utm-toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}.utm-toolbar>div:first-child{min-width:0}.utm-toolbar p{font-size:13px;margin-top:4px}.utm-eyebrow{font-size:10px;letter-spacing:.13em;color:var(--vd-accent,#c7baff);font-weight:700}.utm-button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:40px;padding:8px 12px;border-radius:9px;border:1px solid var(--vd-border,#414766);background:var(--vd-tint,#292944);color:var(--vd-text,#f4f4fb);font-weight:650;font-size:12px;white-space:normal;line-height:1.4}.utm-button:hover:not(:disabled){border-color:var(--vd-accent,#c7baff)}.utm-selected{background:var(--vd-primary,#6554bd);border-color:var(--vd-accent,#c7baff);color:#fff;box-shadow:inset 0 -2px 0 #ffffff30}.utm-danger{color:#ffb7c3;background:#62253b55;border-color:#e36a8c66}.utm-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}.utm-tabs .utm-button{flex:1;min-width:85px}.utm-stack,.utm-form{display:flex;flex-direction:column;gap:13px}.utm-card{padding:14px;border:1px solid var(--vd-border,#414766);border-radius:13px;background:var(--vd-surface-solid,#161a2c);min-width:0}.utm-card>.utm-toolbar:last-child{margin-bottom:0}.utm-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.utm-field{display:flex;flex-direction:column;gap:5px;min-width:0;margin:0}.utm-field>span{font-size:12px;font-weight:650;color:var(--vd-text,#f4f4fb)}.utm-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.utm-wide{grid-column:1/-1}.utm-check{flex-direction:row;align-items:center;justify-content:space-between}.utm-check input{width:20px;min-height:20px;accent-color:var(--vd-accent,#b5abff)}.utm-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:12px 0}.utm-stats>div{padding:12px;border-radius:11px;background:var(--vd-tint,#292944);border:1px solid var(--vd-border,#414766)}.utm-stats strong{display:block;font-size:25px;color:var(--vd-accent,#c7baff);line-height:1.2}.utm-stats span{font-size:11px;color:var(--vd-muted,#b9bfd4)}.utm-badge{display:inline-block;font-size:10px;line-height:1.5;padding:3px 7px;margin:3px 5px 0 0;border:1px solid var(--vd-border,#414766);border-radius:99px;background:var(--vd-tint,#292944);color:var(--vd-accent,#d5cbff)}.utm-empty{padding:20px 8px;text-align:center;color:var(--vd-muted,#b9bfd4)}.utm-info,.utm-error,.utm-success{padding:11px 12px;border-radius:10px;font-size:12px;border:1px solid #6993c455;background:#24456533;overflow-wrap:anywhere}.utm p.utm-info{color:var(--vd-text,#f4f4fb)}.utm .utm-error{color:#ffd3dc;border-color:#e56d8b88;background:#63283888}.utm-success{color:#c7ffe9;border-color:#61cb9c77;background:#16553f77;margin-bottom:12px}.utm-list-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid var(--vd-border,#414766)}.utm-list-row:last-child{border:0}.utm-list-row span,.utm-list-row small{display:block}.utm-list-row span{font-size:12px;color:var(--vd-muted,#b9bfd4)}.utm-details{border:1px solid var(--vd-border,#414766);border-radius:10px;padding:10px;margin-top:10px}.utm-details summary{cursor:pointer;font-weight:650;min-height:30px}.utm-details[open]>summary{margin-bottom:10px}.utm-seats{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}.utm-seat-admin{display:flex;gap:2px}.utm-seat-admin>.utm-button{padding:6px 9px}.utm-inventory{padding:12px 0;border-bottom:1px solid var(--vd-border,#414766)}.utm-inventory>div{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.utm-inventory span,.utm-inventory small{font-size:12px}.utm-inventory small{display:block}.utm-inventory progress{width:100%;height:8px;accent-color:var(--vd-accent,#b5abff);margin:8px 0}.utm-scroll{overflow-x:auto;max-width:100%;margin-top:10px}.utm table{width:100%;border-collapse:collapse;text-align:left;font-size:12px}.utm th,.utm td{padding:10px 8px;border-bottom:1px solid var(--vd-border,#414766);vertical-align:top}.utm th{font-size:10px;text-transform:uppercase;color:var(--vd-accent,#c7baff);letter-spacing:.04em}.utm td small,.utm td code{display:block}.utm td .utm-actions{min-width:160px}.utm-total{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px;background:var(--vd-tint,#292944);border-radius:10px}.utm-total strong{font-size:24px;color:var(--vd-accent,#c7baff)}.utm-scrim{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;padding:14px;background:#030611cc;backdrop-filter:blur(6px)}.utm-dialog{width:min(100%,820px);max-height:calc(100dvh - 28px);display:flex;flex-direction:column;border:1px solid var(--vd-border,#414766);border-radius:16px;background:var(--vd-surface-solid,#161a2c);box-shadow:0 30px 100px #0009}.utm-dialog>.utm-toolbar{padding:14px;margin:0;border-bottom:1px solid var(--vd-border,#414766);flex-shrink:0}.utm-dialog-body{padding:14px;overflow-y:auto;overscroll-behavior:contain;min-height:0}.utm-dialog-body .utm-form{gap:14px}
.utm-party{border-left:3px solid var(--vd-accent,#b5abff)}.utm-party .utm-toolbar small{display:block;overflow-wrap:anywhere}.utm-guests{margin-top:12px}
.utm .utm-add-guest{background:#b6ff3b;color:#142200;border:1px solid #d5ff91;font-weight:800;padding:10px 18px;box-shadow:0 0 10px #b6ff3b66,0 0 22px #b6ff3b33}
.utm .utm-add-guest:hover:not(:disabled){background:#ceff7a;border-color:#edffcf;box-shadow:0 0 14px #b6ff3b99,0 0 28px #b6ff3b55}
.utm .utm-add-guest:focus-visible{outline:3px solid #b6ff3b;outline-offset:4px}
.utm .utm-add-guest:disabled{box-shadow:none}
@media(max-width:620px){.utm{font-size:13px}.utm-form-grid{grid-template-columns:1fr}.utm-wide{grid-column:auto}.utm-card{padding:10px}.utm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.utm-list-row{align-items:flex-start;flex-direction:column}.utm-scrim{padding:7px;align-items:flex-end}.utm-dialog{max-height:calc(100dvh - 14px)}.utm-dialog-body{padding:12px 10px max(12px,env(safe-area-inset-bottom))}.utm-button{min-height:44px}.utm-toolbar{gap:9px}.utm h3{font-size:21px}.utm td,.utm th{padding:9px 6px}.utm-tabs .utm-button{padding:8px;min-width:65px}}

.utm-root{width:90%;max-width:none;margin:0 auto;padding:12px 0 24px}
.utm-hero{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px;padding:20px;margin-bottom:14px;border:1px solid #877ce770;border-radius:18px;background:radial-gradient(ellipse at top right,#167e8844,transparent 65%),linear-gradient(120deg,#291d49,#131a30);box-shadow:0 10px 35px #0002}
.utm-hero h3{color:#faf8ff}.utm-hero p{color:#dbd9ed;font-size:13px}.utm-hero .utm-eyebrow{color:#a4f1ec}
.utm-tier-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:10px}
.utm-tier-grid .utm-stats{margin:0}.utm-tier-grid .utm-stats strong{font-size:22px}
.utm-price{font-size:23px;color:#a4f1ec}.utm-description{white-space:pre-wrap;overflow-wrap:anywhere}
.utm-clock{display:flex;gap:6px;flex-wrap:wrap}.utm-clock select{flex:1;min-width:55px}.utm-clock input{flex-basis:100%}
.utm-time .utm-check input{width:20px}.utm-check{display:flex;gap:12px;align-items:center;justify-content:space-between}.utm-check>input{flex-shrink:0;width:20px;min-height:20px}
.utm-search{display:flex;gap:6px}.utm-search input{flex:1}.utm a{color:#c7f6ff;text-decoration:none}.utm code{overflow-wrap:anywhere}.utm small{overflow-wrap:anywhere}.utm a:hover{text-decoration:underline}
.utm ol{padding-left:22px;margin:0}.utm .utm-card>.utm-stats>div:nth-child(2n){background:#10313e;border-color:#3c8b9e}
@media(max-width:620px){.utm-hero{padding:14px}.utm-root{padding-top:6px}.utm-search{flex-wrap:wrap}.utm-search input{flex-basis:100%}.utm-tier-grid{grid-template-columns:1fr}.utm input,.utm select,.utm textarea{font-size:16px}}

/* Small visual switches with a full-size, keyboard-accessible hit area. */
.utm .utm-check{gap:8px;cursor:pointer}
.utm .utm-check.utm-card{padding:4px 10px}
.utm .utm-toggle{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:0 0 44px;width:44px;height:44px;vertical-align:middle}
.utm .utm-toggle .utm-toggle-input{position:absolute;inset:0;z-index:1;display:block;width:44px;height:44px;min-height:44px;margin:0;padding:0;opacity:0;cursor:pointer}
.utm .utm-toggle-track{position:relative;display:block;width:36px;height:22px;border:1px solid #727591;border-radius:999px;background:#30344b;box-shadow:inset 0 1px 3px #0004;pointer-events:none;transition:background .18s ease,border-color .18s ease,box-shadow .18s ease}
.utm .utm-toggle-track::before{content:"";position:absolute;left:3px;top:3px;width:14px;height:14px;border-radius:50%;background:#d9dced;box-shadow:0 1px 3px #0005;transition:transform .18s ease,background .18s ease}
.utm .utm-toggle-input:checked + .utm-toggle-track{background:linear-gradient(120deg,#9c6bf0,#34c9b8);border-color:#9deade;box-shadow:0 0 8px #49d6c733}
.utm .utm-toggle-input:checked + .utm-toggle-track::before{transform:translateX(14px);background:#fff}
.utm .utm-toggle-input:focus-visible + .utm-toggle-track{outline:2px solid var(--vd-accent,#c7baff);outline-offset:3px}
.utm .utm-toggle-input:disabled{cursor:not-allowed}
.utm .utm-toggle-input:disabled + .utm-toggle-track{opacity:.45;box-shadow:none}
@media(prefers-reduced-motion:reduce){.utm .utm-toggle-track,.utm .utm-toggle-track::before{transition:none}}
@media(forced-colors:active){.utm .utm-toggle-track{forced-color-adjust:none;background:Canvas;border-color:ButtonText}.utm .utm-toggle-track::before{background:ButtonText}.utm .utm-toggle-input:checked + .utm-toggle-track{background:Highlight;border-color:Highlight}.utm .utm-toggle-input:checked + .utm-toggle-track::before{background:HighlightText}.utm .utm-toggle-input:focus-visible + .utm-toggle-track{outline-color:Highlight}}

.utm-event-heading{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.utm-setup-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
.utm .utm-setup-step{display:flex;align-items:center;gap:9px;text-align:left;min-width:0;padding:11px 9px;border:1px solid #535776;border-radius:12px;background:#191d32;color:#d8dcef;cursor:pointer}
.utm .utm-setup-step.is-active{background:linear-gradient(120deg,#373059,#163b44);border-color:#90e5d8;box-shadow:0 0 12px #63d9c71a}
.utm-setup-step strong,.utm-setup-step small{display:block}.utm-setup-step strong{font-size:12px;line-height:1.3}.utm-setup-step small{font-size:10px;color:#b7bfd9}
.utm-setup-number{display:grid;place-items:center;flex:0 0 28px;width:28px;height:28px;border-radius:9px;background:#3e4164;color:#f5f4ff;font-weight:800}
.utm .is-active .utm-setup-number{background:#a8efdf;color:#102e2e}
.utm-step-heading{padding:8px 0}.utm-step-heading h4{font-size:19px}.utm-step-heading p{font-size:13px;margin-top:3px}
.utm-step-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;border-top:1px solid #43496a;padding-top:14px;margin-top:4px}
.utm-step-footer small{font-size:11px}.utm-review-dates{display:flex;flex-direction:column;gap:8px}
.utm-review-date{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;padding:10px;border:1px solid #3b5363;border-radius:10px;background:#12303c55}
.utm-review-date small{display:block;margin-top:3px}.utm-publish-card{padding:18px;border:1px solid #78dbc4;border-radius:14px;background:linear-gradient(120deg,#173b36,#242442)}
.utm-publish-card>.utm-button{align-self:flex-start}.utm details summary{cursor:pointer;min-height:36px;display:flex;align-items:center;gap:6px;font-size:12px;font-weight:650}.utm details summary::before{content:"▸"}.utm details[open]>summary::before{content:"▾"}.utm details summary{list-style:none}.utm details summary::-webkit-details-marker{display:none}.utm details[open]>summary{margin-bottom:8px}
@media(max-width:620px){.utm-setup-steps{grid-template-columns:repeat(2,minmax(0,1fr))}.utm-setup-step{min-height:62px}.utm-step-footer small{order:3;flex-basis:100%;text-align:center}.utm-step-footer>.utm-button{flex:1}.utm-publish-card>.utm-button{width:100%}.utm-publish-card{padding:12px}}
`;
