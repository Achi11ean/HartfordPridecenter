import React, { useEffect, useState } from "react";
import axios from "axios";
import { motion, AnimatePresence } from "framer-motion";

/* ─────────────────────────────────────────────────────────────
   EMAIL SUBSCRIBE — "Community Poster" restyle
   Flat white panels, 2px black borders, offset shadows,
   flag-color accents, dark text on light backgrounds.
   Subscription types are provided by each Pride.
   ───────────────────────────────────────────────────────────── */

const FLAG = ["#E40303", "#FF8C00", "#FFED00", "#008026", "#004DFF", "#750787"];

const inputClass =
  "w-full rounded-xl border-2 border-[#181310] bg-white p-3 font-semibold text-[#181310] placeholder-[#9a8d84] outline-none focus:ring-4 focus:ring-[#FFED00]";

const API = "https://singspacebackend.onrender.com/api";

export default function EmailSubscribe({ prideId = 2, prideName = "our Pride community", adminToken, typesVersion = 0, onSubscribed, onUnauthorized }) {
  return <EmailSubscribeForm key={`${prideId}:${adminToken || "public"}`} {...{ prideId, prideName, adminToken, typesVersion, onSubscribed, onUnauthorized }} />;
}

function EmailSubscribeForm({ prideId, prideName, adminToken, typesVersion, onSubscribed, onUnauthorized }) {
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    subscription_types: [],
  });

  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);

  // unsubscribe
  const [unsubscribeEmail, setUnsubscribeEmail] = useState("");
  const [unsubscribeStatus, setUnsubscribeStatus] = useState("");
  const [showUnsub, setShowUnsub] = useState(false);
  const [unsubLoading, setUnsubLoading] = useState(false);

  const [options, setOptions] = useState([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const [typesError, setTypesError] = useState("");
  const [retryTypes, setRetryTypes] = useState(0);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setTypesLoading(true);
    setTypesError("");
    if (!prideId) {
      setOptions([]); setTypesLoading(false); return;
    }
    axios.get(adminToken ? `${API}/pride-dashboard/subscription-types` : `${API}/pride/${prideId}/subscription-types`, {
      signal: controller.signal,
      ...(adminToken ? { headers: { Authorization: `Bearer ${adminToken}` } } : {}),
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      const rows = Array.isArray(data) ? data.filter(t => typeof t.key === "string" && t.is_active !== false) : [];
      setOptions(rows);
      const allowed = new Set(rows.map(t => t.key));
      setForm(prev => ({ ...prev, subscription_types: prev.subscription_types.filter(k => allowed.has(k)) }));
    }).catch(err => {
      if (controller.signal.aborted) return;
      setOptions([]);
      setTypesError("Could not load subscription types.");
      if (adminToken && err.response?.status === 401) onUnauthorized?.();
    }).finally(() => { if (!controller.signal.aborted) setTypesLoading(false); });
    return () => controller.abort();
  }, [prideId, adminToken, typesVersion, retryTypes, showForm]);

  const handleCheckbox = (type) => {
    setForm((prev) => {
      if (prev.subscription_types.includes(type)) {
        return {
          ...prev,
          subscription_types: prev.subscription_types.filter((t) => t !== type),
        };
      }
      return {
        ...prev,
        subscription_types: [...prev.subscription_types, type],
      };
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (loading || typesLoading || typesError || !form.subscription_types.length) return;
    setStatus(""); setSubmitError(""); setLoading(true);
    try {
      await axios.post(adminToken ? `${API}/pride-dashboard/subscriptions` : `${API}/pride/${prideId}/subscribe`, form,
        adminToken ? { headers: { Authorization: `Bearer ${adminToken}` } } : {});
      setStatus("success");
      setForm({ first_name: "", last_name: "", email: "", subscription_types: [] });
      onSubscribed?.();
    } catch (err) {
      setStatus("error");
      setSubmitError(err.response?.data?.error || "Something went wrong — please try again.");
      if (adminToken && err.response?.status === 401) onUnauthorized?.();
      if (err.response?.status === 400) setRetryTypes(n => n + 1);
    } finally { setLoading(false); }
  };

  const unsubscribe = async (e) => {
    e.preventDefault();
    if (unsubLoading) return;
    setUnsubLoading(true); setUnsubscribeStatus("");
    try {
      await axios.patch(`${API}/pride/${prideId}/unsubscribe-email`, { email: unsubscribeEmail.trim().toLowerCase() });
      setUnsubscribeStatus("success"); setUnsubscribeEmail("");
    } catch { setUnsubscribeStatus("error"); }
    finally { setUnsubLoading(false); }
  };

  return (
    <div className="mx-auto max-w-3xl text-[#181310]">
      {/* HEADER */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="text-center"
      >
        <h2 className="hpc-display text-2xl sm:text-3xl font-black uppercase tracking-tight">
          Join our email list ✉️
        </h2>

        {/* flag stripe underline */}
        <div
          className="mx-auto mt-3 flex h-1.5 w-28 overflow-hidden rounded-full"
          aria-hidden="true"
        >
          {FLAG.map((c) => (
            <div key={c} className="flex-1" style={{ backgroundColor: c }} />
          ))}
        </div>

        <p className="mx-auto mt-4 max-w-xl text-sm sm:text-base font-semibold leading-relaxed text-[#4a4038]">
          Get the latest from {prideName}. Choose the news, events and opportunities you want to hear about. 🌈
        </p>
      </motion.div>

      {/* TOGGLES */}
      <div className="mt-6 flex flex-row flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => { setShowForm(v => !v); setShowUnsub(false); }}
          className="rounded-xl border-2 border-[#181310] px-5 py-3 text-sm font-black uppercase tracking-wide shadow-[4px_4px_0_#181310] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_#181310] transition-all"
          style={{ backgroundColor: "#FFED00" }}
        >
          {showForm ? "Hide form" : "Subscribe"}
        </button>

        {!adminToken && <><span className="text-sm font-bold text-[#6b5f57]">or</span>

        <button
          type="button"
          onClick={() => { setShowUnsub(v => !v); setShowForm(false); }}
          className="rounded-xl border-2 border-[#181310] bg-white px-5 py-3 text-sm font-black uppercase tracking-wide text-[#E40303] shadow-[4px_4px_0_#181310] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_#181310] transition-all"
        >
          {showUnsub ? "Hide" : "Unsubscribe"}
        </button></>}
      </div>

      {/* SUBSCRIBE FORM */}
      <AnimatePresence>
        {showForm && (
          <motion.form
            key="subscribe-form"
            onSubmit={submit}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.35 }}
            className="mt-8 rounded-2xl border-2 border-[#181310] bg-[#FFFBF2] p-5 sm:p-8 text-left shadow-[6px_6px_0_#181310]"
          >
            {/* first + last name */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-black uppercase tracking-wider text-[#6b5f57]">
                  First name
                </span>
                <input
                  required
                  placeholder="First name"
                  value={form.first_name}
                  onChange={(e) =>
                    setForm({ ...form, first_name: e.target.value })
                  }
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-black uppercase tracking-wider text-[#6b5f57]">
                  Last name
                </span>
                <input
                  required
                  placeholder="Last name"
                  value={form.last_name}
                  onChange={(e) =>
                    setForm({ ...form, last_name: e.target.value })
                  }
                  className={inputClass}
                />
              </label>
            </div>

            {/* email */}
            <label className="mt-4 block">
              <span className="mb-1 block text-xs font-black uppercase tracking-wider text-[#6b5f57]">
                Email address
              </span>
              <input
                required
                type="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) =>
                  setForm({ ...form, email: e.target.value.toLowerCase() })
                }
                className={inputClass}
              />
            </label>

            {/* subscription pills */}
            <div className="mt-6">
              <span className="block text-xs font-black uppercase tracking-wider text-[#6b5f57]">
                I&apos;m interested in
              </span>
              <div className="mt-3 flex flex-wrap gap-2">
                {typesLoading ? <p role="status">Loading subscription options…</p> : typesError ? <div role="alert">{typesError} <button type="button" className="underline" onClick={() => setRetryTypes(n => n + 1)}>Retry</button></div> : !options.length ? <p>No mailing lists are available right now. Please check back soon.</p> : null}
                {!typesLoading && !typesError && options.map((opt, i) => {
                  const active = form.subscription_types.includes(opt.key);
                  const color = FLAG[i % FLAG.length];
                  return (
                    <label
                      key={opt.key}
                      className={`cursor-pointer select-none focus-within:ring-4 focus-within:ring-[#FFED00] rounded-xl border-2 border-[#181310] px-4 py-2 text-sm font-black uppercase tracking-wide transition-all ${
                        active
                          ? "text-white shadow-[3px_3px_0_#181310]"
                          : "bg-white text-[#181310] hover:bg-[#f3ece1]"
                      }`}
                      style={active ? { backgroundColor: color, color: [1, 2].includes(i % FLAG.length) ? "#181310" : "#fff" } : undefined}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => handleCheckbox(opt.key)}
                        className="sr-only" disabled={loading}
                      />
                      {active ? "✓ " : ""}
                      {opt.name}
                      {opt.description && <span className="block text-xs font-medium normal-case tracking-normal">{opt.description}</span>}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* submit */}
            <button
              disabled={loading || typesLoading || !!typesError || !form.subscription_types.length}
              className="mt-8 w-full rounded-xl border-2 border-[#181310] py-3.5 font-black uppercase tracking-wide shadow-[4px_4px_0_#181310] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_#181310] transition-all disabled:opacity-60 disabled:hover:translate-x-0 disabled:hover:translate-y-0 disabled:hover:shadow-[4px_4px_0_#181310]"
              style={{ backgroundColor: "#FFED00" }}
            >
              {loading ? "Joining..." : "Sign me up"}
            </button>

            {/* messages */}
            <AnimatePresence>
              {status === "success" && (
                <motion.p
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  className="mt-4 rounded-xl border-2 border-[#181310] px-4 py-3 text-center font-black text-white"
                  style={{ backgroundColor: "#008026" }}
                >
                  🎉 You are now subscribed!
                </motion.p>
              )}
              {status === "error" && (
                <motion.p
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  className="mt-4 rounded-xl border-2 border-[#181310] px-4 py-3 text-center font-black text-white"
                  style={{ backgroundColor: "#E40303" }}
                >
                  {submitError || "Something went wrong — please try again."}
                </motion.p>
              )}
            </AnimatePresence>
          </motion.form>
        )}
      </AnimatePresence>

      {/* UNSUBSCRIBE */}
      <AnimatePresence>
        {showUnsub && !adminToken && (
          <motion.form
            key="unsubscribe-form"
            onSubmit={unsubscribe}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.35 }}
            className="mt-8 rounded-2xl border-2 border-[#181310] bg-white p-5 sm:p-6 text-left shadow-[6px_6px_0_#181310]"
          >
            <label className="block">
              <span className="mb-1 block text-xs font-black uppercase tracking-wider text-[#6b5f57]">
                Email to unsubscribe
              </span>
              <input
                required
                type="email"
                placeholder="you@example.com"
                value={unsubscribeEmail}
                onChange={(e) => setUnsubscribeEmail(e.target.value)}
                className={inputClass}
              />
            </label>

            <button
              disabled={unsubLoading}
              className="mt-5 w-full rounded-xl border-2 border-[#181310] bg-white py-3.5 font-black uppercase tracking-wide text-[#E40303] shadow-[4px_4px_0_#181310] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_#181310] transition-all disabled:opacity-60"
            >
              {unsubLoading ? "Processing..." : "Unsubscribe"}
            </button>

            {unsubscribeStatus === "success" && (
              <p
                className="mt-4 rounded-xl border-2 border-[#181310] px-4 py-3 text-center font-black text-white"
                style={{ backgroundColor: "#008026" }}
              >
                If this email was subscribed, it has been unsubscribed.
              </p>
            )}

            {unsubscribeStatus === "error" && (
              <p
                className="mt-4 rounded-xl border-2 border-[#181310] px-4 py-3 text-center font-black text-white"
                style={{ backgroundColor: "#E40303" }}
              >
                Something went wrong.
              </p>
            )}
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}