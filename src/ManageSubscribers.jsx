import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import axios from "axios";
import EmailSubscriber from "./EmailSubscribe";
import { usePrideAuth } from "./PrideAuthContext";

const API = "https://singspacebackend.onrender.com/api/pride-dashboard";
const EMPTY_TYPE = { name: "", description: "", sort_order: 0 };
const typesOf = sub => Array.isArray(sub.subscription_types) ? sub.subscription_types.filter(t => typeof t === "string") : [];
const nameOf = sub => [sub.first_name, sub.last_name].filter(Boolean).join(" ") || "Subscriber";

export default function ManageSubscribers({ token: suppliedToken, authToken, onUnauthorized }) {
  const auth = usePrideAuth();
  const token = suppliedToken || authToken || auth.token;
  const unauthorized = useRef(onUnauthorized || auth.logout);
  unauthorized.current = onUnauthorized || auth.logout;
  if (!token) return <p role="status">Sign in to manage your Pride mailing lists.</p>;
  return <SubscriberDashboard key={token} token={token} onUnauthorized={() => unauthorized.current?.()} />;
}

function SubscriberDashboard({ token, onUnauthorized }) {
  const [pride, setPride] = useState(null);
  const [types, setTypes] = useState([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const [typesError, setTypesError] = useState("");
  const [typesVersion, setTypesVersion] = useState(0);
  const [typeFilter, setTypeFilter] = useState("");
  const [typeForm, setTypeForm] = useState(EMPTY_TYPE);
  const [editingType, setEditingType] = useState(null);
  const [typeBusy, setTypeBusy] = useState(false);
  const typeMutation = useRef(false);
  const typeRequest = useRef(0);
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;
  const headers = React.useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const handleAuth = useCallback(err => { if (err.response?.status === 401) unauthorized.current?.(); }, []);
  const loadTypes = useCallback(async () => {
    const version = ++typeRequest.current;
    setTypesLoading(true); setTypesError("");
    try {
      const { data } = await axios.get(`${API}/subscription-types`, { headers });
      if (version === typeRequest.current) setTypes(Array.isArray(data) ? data : []);
    } catch (err) {
      if (version === typeRequest.current) { setTypesError(err.response?.data?.error || "Could not load subscription types."); handleAuth(err); }
    } finally { if (version === typeRequest.current) setTypesLoading(false); }
  }, [headers, handleAuth]);
  useEffect(() => {
    const controller = new AbortController();
    axios.get(`${API}/me`, { headers, signal: controller.signal }).then(({data}) => {
      if (!controller.signal.aborted) setPride(data.pride);
    }).catch(err => {
      if (!controller.signal.aborted) { setError("Could not verify your Pride dashboard."); handleAuth(err); }
    });
    loadTypes();
    return () => { controller.abort(); typeRequest.current++; };
  }, [headers, handleAuth, loadTypes]);

  const saveType = async (e, row = null) => {
    e?.preventDefault();
    if (typeMutation.current) return;
    typeMutation.current = true; setTypeBusy(true); setTypesError(""); setNotice("");
    try {
      if (row) {
        await axios.patch(`${API}/subscription-types/${row.id}`, { is_active: !row.is_active }, { headers });
      } else {
        const payload = { ...typeForm, name: typeForm.name.trim(), sort_order: Number(typeForm.sort_order) };
        if (editingType) await axios.patch(`${API}/subscription-types/${editingType.id}`, payload, { headers });
        else await axios.post(`${API}/subscription-types`, payload, { headers });
        setEditingType(null); setTypeForm(EMPTY_TYPE);
      }
      setNotice(row ? (row.is_active ? "Subscription type archived." : "Subscription type restored.") : "Subscription type saved.");
      setTypesVersion(v => v + 1);
      await loadTypes();
    } catch (err) {
      setTypesError(err.response?.data?.error || "Could not save the subscription type."); handleAuth(err);
    } finally { typeMutation.current = false; setTypeBusy(false); }
  };
  const id = useId();
  const [subs, setSubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterActive, setFilterActive] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(null);
  const [largeText, setLargeText] = useState(false);
  const requestVersion = useRef(0);
  const mutationPending = useRef(false);
  const currentQuery = useRef("");

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchSubscribers = useCallback(async (email = currentQuery.current) => {
    const version = ++requestVersion.current;
    setLoading(true); setError("");
    try {
      const res = await axios.get(`${API}/subscriptions`, {
        params: email ? { email } : {}, headers,
      });
      if (version === requestVersion.current) setSubs(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      if (version === requestVersion.current) { setError("Could not load subscribers. Please try again."); handleAuth(err); }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [headers, handleAuth]);

  useEffect(() => {
    currentQuery.current = query;
    fetchSubscribers(query);
    return () => { requestVersion.current++; };
  }, [query, fetchSubscribers]);

  const changeSubscriber = async (sub, action) => {
    if (mutationPending.current) return;
    if (action === "delete" && !window.confirm("Delete this subscriber permanently?")) return;
    mutationPending.current = true;
    setBusy({ id: sub.id, action }); setError(""); setNotice("");
    try {
      if (action === "delete") {
        await axios.delete(`${API}/subscriptions/${sub.id}`, { headers });
      } else {
        await axios.patch(`${API}/subscriptions/${sub.id}`, { is_active: !sub.is_active }, { headers });
      }
      setNotice(action === "delete" ? "Subscriber deleted." : sub.is_active ? "Subscriber deactivated." : "Subscriber reactivated.");
      await Promise.all([fetchSubscribers(), loadTypes()]);
    } catch (err) {
      handleAuth(err);
      setError(action === "delete" ? "Could not delete this subscriber. Please try again." : "Could not update this subscriber. Please try again.");
    } finally {
      mutationPending.current = false; setBusy(null);
    }
  };

  const typeNames = new Map(types.map(t => [t.key, t]));
  const filtered = subs.filter(s => (filterActive === "all" || (filterActive === "active" ? s.is_active : !s.is_active)) && (typeFilter === "" || typesOf(s).includes(typeFilter)));
  const searching = search.trim() !== query;

  return (
    <section className={`ms-panel${largeText ? " ms-large" : ""}`} aria-labelledby={`${id}-heading`}>
      <style>{STYLES}</style>
      <header className="ms-header">
        <div><p className="ms-eyebrow">Keep our community connected</p><h2 id={`${id}-heading`}>Email subscribers</h2><p>Manage contacts, interests, and subscription status.</p></div>
        <button className="ms-button" type="button" aria-pressed={largeText} onClick={() => setLargeText(v => !v)}>{largeText ? "A− Standard text" : "A+ Larger text"}</button>
      </header>

      <section className="ms-type-section" aria-labelledby={`${id}-types`}>
        <div className="ms-type-head"><div><p className="ms-eyebrow">Your mailing lists</p><h3 id={`${id}-types`}>Subscription types</h3><p>Create your own categories. Archived types keep their existing subscribers.</p></div><button type="button" className="ms-button" onClick={loadTypes} disabled={typesLoading || typeBusy}>Refresh types</button></div>
        <form className="ms-type-form" onSubmit={saveType}>
          <label className="ms-field"><span>{editingType ? "Edit subscription name" : "New subscription name"}</span><input required maxLength={120} value={typeForm.name} onChange={e => setTypeForm(p => ({...p, name:e.target.value}))} placeholder="e.g. Volunteer opportunities" disabled={typeBusy} /></label>
          <label className="ms-field"><span>Display order</span><input type="number" min={0} max={100000} required value={typeForm.sort_order} onChange={e => setTypeForm(p => ({...p, sort_order:e.target.value}))} disabled={typeBusy}/></label>
          <label className="ms-field ms-type-description"><span>Description (optional)</span><textarea rows={2} maxLength={2000} value={typeForm.description} onChange={e => setTypeForm(p => ({...p, description:e.target.value}))} placeholder="What will subscribers receive?" disabled={typeBusy}/></label>
          <div className="ms-type-buttons"><button className="ms-button ms-primary" disabled={typeBusy || !typeForm.name.trim()}>{typeBusy ? "Saving…" : editingType ? "Save changes" : "+ Create type"}</button>{editingType && <button type="button" className="ms-button" disabled={typeBusy} onClick={() => {setEditingType(null);setTypeForm(EMPTY_TYPE);}}>Cancel edit</button>}</div>
        </form>
        {typesError && <p className="ms-error" role="alert">{typesError}</p>}
        {typesLoading ? <p role="status">Loading mailing lists…</p> : !types.length ? <p className="ms-hint">No subscription types yet. Create your first mailing list above.</p> : <div className="ms-type-grid">{types.map(t => <article key={t.id} className="ms-type-card"><div className="ms-type-title"><strong>{t.name}</strong><span className={`ms-type-status${t.is_active ? "" : " ms-archived"}`}>{t.is_active ? "Active" : "Archived"}</span></div>{t.description && <p>{t.description}</p>}<p className="ms-hint">{t.subscriber_count ?? 0} active subscriber{t.subscriber_count === 1 ? "" : "s"}</p><div className="ms-type-buttons"><button type="button" className="ms-button" disabled={typeBusy} onClick={() => {setEditingType(t);setTypeForm({name:t.name,description:t.description || "",sort_order:t.sort_order ?? 0});}}>Edit</button><button type="button" className="ms-button" disabled={typeBusy} onClick={() => saveType(null,t)}>{t.is_active ? "Archive" : "Restore"}</button></div></article>)}</div>}
      </section>
      <div className="ms-signup">{pride?.id && <EmailSubscriber prideId={pride.id} prideName={pride.name} adminToken={token} typesVersion={typesVersion} onUnauthorized={onUnauthorized} onSubscribed={() => {fetchSubscribers();loadTypes();}} />}</div>

      <div className="ms-toolbar">
        <label className="ms-field" htmlFor={`${id}-search`}><input id={`${id}-search`} type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Enter an email address…" /></label>
        <label className="ms-field" htmlFor={`${id}-filter`}><select id={`${id}-filter`} value={filterActive} onChange={e => setFilterActive(e.target.value)}><option value="all">All subscribers</option><option value="active">Active only</option><option value="inactive">Inactive only</option></select></label>
        <label className="ms-field"><select aria-label="Subscription type" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}><option value="">All subscription types</option>{types.map(t => <option key={t.id} value={t.key}>{t.name}{t.is_active ? "" : " (archived)"}</option>)}</select></label>
        <button className="ms-button" type="button" onClick={() => {fetchSubscribers();loadTypes();}} disabled={loading || searching || !!busy}>Refresh list</button>
      </div>
      <p className="ms-hint">Filter contacts by mailing list, email address or subscription status.</p>
      {error && <div className="ms-error" role="alert">{error}<button type="button" className="ms-button" disabled={loading || !!busy} onClick={() => fetchSubscribers()}>Refresh list</button></div>}
      {notice && <p className="ms-success" role="status">✓ {notice}</p>}

      <div aria-busy={loading || searching}>
        {loading || searching ? <p className="ms-empty" role="status">Loading subscribers…</p> : <>
          <p className="ms-count" role="status">{filtered.length} {filtered.length === 1 ? "subscriber" : "subscribers"}{query ? " matching your email search" : ""}{filterActive !== "all" ? ` · ${filterActive}` : ""}</p>
          {filtered.length ? <div className="ms-grid">
            {filtered.map(sub => {
              const name = nameOf(sub);
              const initials = [sub.first_name, sub.last_name].filter(Boolean).map(n => String(n).slice(0, 1)).join("").toUpperCase() || "@";
              const pending = busy?.id === sub.id;
              return <article key={sub.id} className="ms-card" data-active={sub.is_active ? "true" : "false"} aria-busy={pending}>
                <div className="ms-card-heading"><span className="ms-avatar" aria-hidden="true">{initials}</span><div><h3>{name}</h3><span className="ms-status"><span aria-hidden="true" />{sub.is_active ? "Active" : "Inactive"}</span></div></div>
                <div className="ms-email"><span>Email address</span>{sub.email ? <a href={`mailto:${sub.email}`}>{sub.email}</a> : <p>No email provided</p>}</div>
                <div className="ms-interests"><p>Subscribed to</p><ul>{typesOf(sub).length ? typesOf(sub).map((type, index) => <li key={`${type}-${index}`} data-type={type.toLowerCase()}>{typeNames.get(type)?.name || type.replace(/[_-]/g, " ")}{typeNames.get(type)?.is_active === false ? " (archived)" : ""}</li>) : <li>No interests listed</li>}</ul></div>
                <footer className="ms-actions">
                  <button type="button" className="ms-button ms-toggle" disabled={!!busy} onClick={() => changeSubscriber(sub,"toggle")} aria-label={`${sub.is_active ? "Deactivate" : "Reactivate"} ${name}`}>{pending && busy.action === "toggle" ? "Updating…" : sub.is_active ? "Deactivate" : "Reactivate"}</button>
                  <button type="button" className="ms-button ms-delete" disabled={!!busy} onClick={() => changeSubscriber(sub,"delete")} aria-label={`Delete ${name}`}>{pending && busy.action === "delete" ? "Deleting…" : "Delete"}</button>
                </footer>
              </article>;
            })}
          </div> : !error && <div className="ms-empty"><span className="ms-empty-icon" aria-hidden="true">✉</span><h3>{query || filterActive !== "all" || typeFilter !== "" ? "No matching subscribers" : "No subscribers yet"}</h3><p>{query || filterActive !== "all" || typeFilter !== "" ? "Try a different email or subscription status." : "Use the signup form above to add your first contact."}</p>{(query || filterActive !== "all" || typeFilter !== "") && <button className="ms-button" type="button" onClick={() => {setSearch("");setFilterActive("all");setTypeFilter("");}}>Clear filters</button>}</div>}
        </>}
      </div>
    </section>
  );
}

const STYLES = `
.ms-panel,.ms-panel *{box-sizing:border-box}
.ms-type-section{margin:16px 0;padding:clamp(10px,2vw,16px);border:1px solid #ded5e5;border-radius:10px;background:#fff;min-width:0}
.ms-type-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap}.ms-type-head h3{font-size:20px;margin:2px 0;color:#392f43}.ms-type-head p{margin:0;color:#73617e;font-size:12px}
.ms-type-form{display:grid;grid-template-columns:minmax(0,1fr) minmax(85px,120px);gap:9px;margin:14px 0}.ms-type-description,.ms-type-form>.ms-type-buttons{grid-column:1/-1}.ms-type-buttons{display:flex;flex-wrap:wrap;gap:6px}.ms-button.ms-primary{background:#68467c;color:white;border-color:#68467c}.ms-button.ms-primary:hover:not(:disabled){background:#503560;color:white}
.ms-type-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:8px}.ms-type-card{border:1px solid #e5d9ec;background:#f9f6fb;border-radius:8px;padding:10px;min-width:0;overflow-wrap:anywhere}.ms-type-title{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px}.ms-type-card p{margin:5px 0;font-size:12px}.ms-type-status{border-radius:20px;background:#e7f3eb;color:#326046;padding:2px 7px;font-size:10px;font-weight:700}.ms-type-status.ms-archived{background:#eee8f6;color:#765c83}.ms-type-card .ms-button{min-height:36px;padding:5px 10px}.ms-field textarea{resize:vertical}
@media(max-width:560px){.ms-type-section{padding:10px}.ms-type-form{gap:7px}.ms-type-form .ms-field input,.ms-type-form .ms-field textarea{padding:7px}.ms-type-grid{grid-template-columns:1fr}.ms-toolbar>.ms-field:nth-child(3){grid-column:1/-1;grid-row:2}}

.ms-panel{width:100%;min-width:0;padding:clamp(12px,2vw,22px);background:#f6f3f8;border:1px solid #ded5e5;border-radius:12px;color:#392f43;font:14px/1.6 Inter,ui-sans-serif,system-ui,sans-serif;color-scheme:light}
.ms-header,.ms-toolbar,.ms-grid,.ms-card,.ms-card *,.ms-field,.ms-field *{box-sizing:border-box}
.ms-header :is(h2,p),.ms-card :is(h3,p),.ms-empty :is(h3,p){margin:0}
.ms-header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:15px;border-bottom:1px solid #e1d5e7}
.ms-eyebrow{font-size:10px;letter-spacing:1.4px;font-weight:750;text-transform:uppercase;color:#79578b}
.ms-header h2{font-size:clamp(22px,2.5vw,29px);line-height:1.3;font-weight:750;letter-spacing:-.6px;margin:5px 0}
.ms-header p:last-child{font-size:12px;color:#73617e}.ms-header>.ms-button{flex-shrink:0}
.ms-button{font:700 12px/1.4 Inter,ui-sans-serif,system-ui,sans-serif;min-height:44px;padding:9px 13px;border:1px solid #d1c3dc;border-radius:7px;background:#fff;color:#604671;cursor:pointer;transition:background .18s}
.ms-button:hover:not(:disabled){background:#eee5f5}.ms-button:disabled{opacity:.55;cursor:not-allowed}
.ms-button:focus-visible,.ms-field :is(input,select,textarea):focus-visible,.ms-email a:focus-visible{outline:3px solid #805995;outline-offset:3px}
.ms-signup{margin:16px 0;min-width:0;display:flow-root}
.ms-toolbar{display:grid;grid-template-columns:minmax(0,1fr) minmax(120px,180px) minmax(120px,200px) auto;gap:12px;align-items:end;margin-top:16px}
.ms-field{display:block;min-width:0}.ms-field>span{display:block;font-size:12px;font-weight:750;color:#685173;margin-bottom:5px}
.ms-field :is(input,select,textarea){display:block;width:100%;min-width:0;min-height:46px;padding:10px 12px;border:1px solid #cfc3d9;border-radius:6px;background:#fff;color:#392f43;font:16px/1.5 Inter,ui-sans-serif,system-ui,sans-serif}
.ms-field input::placeholder{color:#80718a}.ms-hint{font-size:11px;color:#73617e;margin:8px 0 14px}.ms-count{font-size:12px;color:#73617e;margin:13px 0}
.ms-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px;align-items:stretch}
.ms-card{--accent:#7ca78f;--tint:#e9f4ed;--ink:#38634b;display:flex;flex-direction:column;min-width:0;background:#fff;border:1px solid #ddd2e5;border-top:3px solid var(--accent);border-radius:10px;padding:16px;box-shadow:0 4px 14px #68457807}
.ms-card[data-active=false]{--accent:#b6a0bd;--tint:#f0eaf4;--ink:#765c83}
.ms-card-heading{display:flex;gap:12px;align-items:center;min-width:0}.ms-card-heading>div{min-width:0}
.ms-avatar{display:grid;place-items:center;flex-shrink:0;width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#f5dfeb,#e9e2f7,#e0f0ed);color:#735382;font-size:16px;font-weight:750}
.ms-card h3{font-size:17px;font-weight:750;line-height:1.4;overflow-wrap:anywhere}
.ms-status{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;background:var(--tint);color:var(--ink);border-radius:20px;font-size:10px;font-weight:750;margin-top:5px}.ms-status>span{width:5px;height:5px;border-radius:50%;background:currentColor}
.ms-email{margin-top:15px;padding:10px 12px;background:#f7f3fa;border:1px solid #ede5f2;border-radius:7px;min-width:0}.ms-email>span,.ms-interests>p{display:block;font-size:10px;font-weight:750;letter-spacing:.6px;color:#73617e;margin-bottom:4px;text-transform:uppercase}.ms-email a{display:inline-block;color:#5e4873;text-decoration:underline;text-underline-offset:3px;font-size:13px;overflow-wrap:anywhere}.ms-email p{font-size:13px;color:#73617e}
.ms-interests{margin:14px 0}.ms-interests ul{display:flex;flex-wrap:wrap;gap:6px;padding:0;margin:6px 0 0;list-style:none}.ms-interests li{font-size:11px;font-weight:650;text-transform:capitalize;padding:3px 8px;border-radius:5px;background:#eee8f6;color:#68527e;overflow-wrap:anywhere}.ms-interests li[data-type=sponsors]{background:#fbefd7;color:#7c5c25}.ms-interests li[data-type=vendors]{background:#f8e4ed;color:#8c4666}.ms-interests li[data-type=general]{background:#e5effa;color:#476582}.ms-interests li[data-type=programs]{background:#e3f2eb;color:#3c6c55}
.ms-actions{display:flex;flex-wrap:wrap;gap:8px;border-top:1px solid #eee6f2;padding-top:12px;margin-top:auto}.ms-toggle{flex:1;background:var(--tint);color:var(--ink);border-color:var(--accent)}.ms-delete{background:#fdf0f4;color:#923b59;border-color:#e8c9d4}.ms-delete:hover:not(:disabled){background:#f7e0e9}
.ms-error,.ms-success{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 14px;border:1px solid #e6bbc9;background:#fceaf0;color:#933954;border-radius:7px;font-size:13px;margin:12px 0;overflow-wrap:anywhere}.ms-success{border-color:#bdd9c7;background:#e7f3eb;color:#326046}
.ms-empty{padding:28px 14px;border:1px dashed #d5c6df;border-radius:8px;text-align:center;color:#73617e;margin:14px 0}.ms-empty-icon{font-size:27px;color:#8d6ca0}.ms-empty h3{font-size:18px;color:#53415f;margin:6px 0}.ms-empty p{font-size:13px}.ms-empty .ms-button{margin-top:12px}
.ms-large .ms-card h3{font-size:21px}.ms-large .ms-email a,.ms-large .ms-email p{font-size:17px}.ms-large .ms-interests li,.ms-large .ms-status{font-size:14px}.ms-large .ms-actions .ms-button{font-size:15px}
@media(max-width:560px){.ms-header{align-items:flex-start;flex-direction:column;gap:10px}.ms-toolbar{grid-template-columns:minmax(0,1fr) auto;gap:9px}.ms-toolbar>.ms-field:first-child{grid-column:1/-1}.ms-card{padding:14px}.ms-panel{padding:12px}}
@media(prefers-reduced-motion:reduce){.ms-button{transition:none}}
`;
