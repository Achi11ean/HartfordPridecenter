// PrideAdminMessages.jsx
// Encorbit support conversation for the currently authenticated PrideAdmin.
// The backend derives PrideAdmin and Pride IDs from the Bearer token; do not
// send IDs from the browser or mix this with the Pride community Messaging tool.

import React, { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  Headset,
  MessageSquareText,
  RefreshCw,
  Send,
} from "lucide-react";
import "./PrideAdminMessages.css";

const DEFAULT_API = "https://singspacebackend.onrender.com";
const WALKTHROUGH_URL = "https://calendar.app.google/FVw1tiMsBTqmGt3B6";
const MESSAGE_LIMIT = 5000;

function sortMessages(payload) {
  const data = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];

  return [...data].sort((a, b) => {
    const aTime = Date.parse(a.created_at || "") || 0;
    const bTime = Date.parse(b.created_at || "") || 0;
    return aTime - bTime || Number(a.id || 0) - Number(b.id || 0);
  });
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function isAdminReply(message) {
  return message.sender_type === "admin" ||
    (message.sender_admin_id != null && message.sender_pride_admin_id == null);
}

function isUnreadAdminReply(message) {
  return isAdminReply(message) &&
    message.recipient_pride_admin_id != null && !message.is_read;
}

export default function PrideAdminMessages({
  token,
  apiBase = DEFAULT_API,
  onUnauthorized,
}) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [newDraft, setNewDraft] = useState("");
  const [replyDraft, setReplyDraft] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadedSuccessfully, setLoadedSuccessfully] = useState(false);
  const endRef = useRef(null);
  const sendLock = useRef(false);
  const markingRead = useRef(false);

  const config = useCallback(
    (signal) => ({
      headers: { Authorization: `Bearer ${token}` },
      ...(signal ? { signal } : {}),
      timeout: 20000,
    }),
    [token]
  );

  const handleRequestError = useCallback((err, fallback) => {
    if (axios.isCancel(err) || err?.code === "ERR_CANCELED") return;
    if (err.response?.status === 401 && typeof onUnauthorized === "function") {
      onUnauthorized();
      return;
    }
    setError(err.response?.data?.error || fallback);
  }, [onUnauthorized]);

  const loadMessages = useCallback(async ({ silent = false, signal } = {}) => {
    if (!token) {
      setLoading(false);
      setError("Your Pride admin session is missing. Please sign in again.");
      return;
    }

    if (silent) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const { data } = await axios.get(`${apiBase}/pride/messages`, config(signal));
      if (signal?.aborted) return;
      setMessages(sortMessages(data));
      setLoadedSuccessfully(true);
    } catch (err) {
      if (!signal?.aborted) {
        handleRequestError(err, "We couldn't load your Pride support conversation.");
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [apiBase, config, handleRequestError, token]);

  // Load only after the PrideAuthContext token is available. A new session
  // remounts the component from PrideDashboard; abort on tab changes/unmount.
  useEffect(() => {
    const controller = new AbortController();
    loadMessages({ signal: controller.signal });
    return () => controller.abort();
  }, [loadMessages]);

  const unread = messages.filter(isUnreadAdminReply).length;
  const hasConversation = messages.length > 0;

  // Mark only *received* replies read, and only after the conversation is opened.
  // This does not mark support messages belonging to a different PrideAdmin.
  useEffect(() => {
    if (!expanded || !unread || !token || markingRead.current) return;
    let active = true;
    markingRead.current = true;

    axios.patch(`${apiBase}/pride/messages/mark-read`, {}, config())
      .then(() => {
        if (active) {
          setMessages((previous) => previous.map((message) =>
            isUnreadAdminReply(message) ? { ...message, is_read: true } : message
          ));
        }
      })
      .catch((err) => {
        if (active) handleRequestError(err, "Couldn't mark support replies as read.");
      })
      .finally(() => { markingRead.current = false; });

    return () => { active = false; };
  }, [apiBase, config, expanded, handleRequestError, token, unread]);

  useEffect(() => {
    if (expanded) endRef.current?.scrollIntoView({ behavior: "auto", block: "nearest" });
  }, [expanded, messages.length]);

  async function sendMessage(event, kind) {
    event.preventDefault();
    if (sendLock.current || !token) return;

    const message = (kind === "new" ? newDraft : replyDraft).trim();
    if (!message) {
      setError("Please enter a support message.");
      return;
    }
    if (message.length > MESSAGE_LIMIT) {
      setError("Messages must be 5,000 characters or fewer.");
      return;
    }

    sendLock.current = true;
    setSending(true);
    setError("");
    setNotice("");
    try {
      // The backend determines pride_id, PrideAdmin identity and support admin.
      const { data } = await axios.post(
        `${apiBase}/pride/messages/send`,
        { message },
        config()
      );

      if (kind === "new") setNewDraft("");
      else setReplyDraft("");
      setExpanded(true);

      if (data?.data) {
        setMessages((previous) => sortMessages({
          data: [...previous.filter((item) => item.id !== data.data.id), data.data],
        }));
      } else {
        await loadMessages({ silent: true });
      }

      setNotice(data?.email_notification_sent === true
        ? "Your message was saved, and your email notification was accepted for delivery."
        : data?.email_notification_sent === false
          ? "Your message was saved in the Encorbit admin inbox. The email notification was not sent, but support can still see it."
          : "Your message was saved in the Encorbit admin inbox."
      );
    } catch (err) {
      handleRequestError(err, "We couldn't send your message. Please try again.");
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  }

  return (
    <section className="prsm-root" aria-label="Pride Support Center">
      <div className="prsm-rainbow" aria-hidden="true" />
      <header className="prsm-top">
        <div className="prsm-header-row">
          <div className="prsm-heading-wrap">
            <span className="prsm-eyebrow">ENCORBIT · PRIDE NETWORK SUPPORT</span>
            <h2 className="prsm-title"><HeartHandshake aria-hidden="true" /> Pride Support Center</h2>
            <p className="prsm-lede">
              Need help with your Pride Center, events, partnerships, outreach,
              platform tools, or Encorbit? Contact our support team and continue
              your private Pride admin conversation here.
            </p>
          </div>
          <div className="prsm-actions">
            <span className="prsm-pill">{hasConversation ? "1 Support Conversation" : "No Conversations Yet"}</span>
            {unread > 0 && <span className="prsm-pill prsm-pill-unread">{unread} unread {unread === 1 ? "reply" : "replies"}</span>}
            <button type="button" className="prsm-ghost-button" onClick={() => loadMessages({ silent: true })} disabled={loading || refreshing || !token}>
              <RefreshCw size={16} aria-hidden="true" className={refreshing ? "prsm-spin" : ""} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
      </header>

      <div className="prsm-main">
        <div className="prsm-walkthrough">
          <div className="prsm-section-icon prsm-section-icon-blue"><CalendarDays size={24} aria-hidden="true" /></div>
          <div className="prsm-section-copy">
            <h3>Need More Than Support?</h3>
            <p>Schedule a one-on-one Encorbit walkthrough, get help with Pride Network features,
              discuss community partnerships, or arrange platform training. Prefer a phone call?
              We can discuss that too.</p>
            <a className="prsm-schedule" href={WALKTHROUGH_URL} target="_blank" rel="noopener noreferrer">
              <CalendarDays size={18} aria-hidden="true" /> Schedule an Encorbit Walkthrough <ArrowRight size={17} aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="prsm-compose">
          <div className="prsm-section-header">
            <div className="prsm-section-icon"><MessageSquareText size={25} aria-hidden="true" /></div>
            <div>
              <h3>Contact Encorbit Support</h3>
              <p>Send a private message as the Pride administrator currently signed in.</p>
            </div>
          </div>
          <form onSubmit={(event) => sendMessage(event, "new")}>
            <label htmlFor="prsm-new-message">Your message</label>
            <textarea id="prsm-new-message" rows={5} maxLength={MESSAGE_LIMIT} value={newDraft} onChange={(event) => setNewDraft(event.target.value)} placeholder="Tell us how we can help your Pride Center…" disabled={sending || !token} required />
            <div className="prsm-compose-footer">
              <span>{newDraft.length.toLocaleString()} / 5,000 characters</span>
              <button type="submit" className="prsm-primary-button" disabled={sending || !newDraft.trim() || !token}>
                <Send size={18} aria-hidden="true" /> {sending ? "Sending…" : hasConversation ? "Send New Message" : "Start Conversation"}
              </button>
            </div>
          </form>
        </div>

        {error && <div className="prsm-feedback prsm-feedback-error" role="alert">{error}</div>}
        {notice && <div className="prsm-feedback prsm-feedback-success" role="status"><CheckCircle2 size={18} aria-hidden="true" />{notice}</div>}

        <div className="prsm-conversations">
          <div className="prsm-list-heading"><h3>Your Support Conversation</h3><span>{messages.length} {messages.length === 1 ? "message" : "messages"}</span></div>
          {loading && !loadedSuccessfully ? (
            <div className="prsm-empty" role="status">Loading your support conversation…</div>
          ) : !hasConversation && !error ? (
            <div className="prsm-empty">
              <Headset size={40} aria-hidden="true" />
              <h4>No Conversations Yet</h4>
              <p>Your messages and any responses from Encorbit Support will appear here.</p>
            </div>
          ) : hasConversation ? (
            <div className="prsm-thread">
              <button type="button" className="prsm-thread-toggle" aria-expanded={expanded} aria-controls="prsm-thread-body" onClick={() => setExpanded((value) => !value)}>
                <span className="prsm-thread-info"><span className="prsm-thread-avatar"><Headset size={22} aria-hidden="true" /></span><span><strong>Encorbit Support Team</strong><small>Your private Pride admin conversation</small></span></span>
                <span className="prsm-thread-meta">{unread > 0 && <b>{unread} unread</b>} {expanded ? <ChevronUp size={19} aria-hidden="true" /> : <ChevronDown size={19} aria-hidden="true" />}</span>
              </button>
              {expanded && <div id="prsm-thread-body">
                <div className="prsm-message-list" aria-label="Support conversation messages">
                  {messages.map((message) => {
                    const fromSupport = isAdminReply(message);
                    return <article className={`prsm-bubble ${fromSupport ? "prsm-bubble-support" : "prsm-bubble-me"}`} key={message.id}>
                      <strong>{fromSupport ? "Encorbit Support" : "You"}</strong>
                      <p>{message.message}</p>
                      <time dateTime={message.created_at || undefined}>{formatDate(message.created_at)}</time>
                    </article>;
                  })}
                  <div ref={endRef} />
                </div>
                <form className="prsm-reply" onSubmit={(event) => sendMessage(event, "reply")}>
                  <label htmlFor="prsm-reply-message">Continue the conversation</label>
                  <div className="prsm-reply-row">
                    <textarea id="prsm-reply-message" rows={2} maxLength={MESSAGE_LIMIT} value={replyDraft} onChange={(event) => setReplyDraft(event.target.value)} disabled={sending || !token} placeholder="Reply to Encorbit Support…" required />
                    <button type="submit" className="prsm-primary-button" disabled={sending || !replyDraft.trim() || !token}><Send size={17} aria-hidden="true" />{sending ? "Sending…" : "Send Reply"}</button>
                  </div>
                  <span className="prsm-counter">{replyDraft.length.toLocaleString()} / 5,000</span>
                </form>
              </div>}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
