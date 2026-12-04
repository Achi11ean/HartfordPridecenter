import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useAuth } from "./AuthContext";

const API = "https://singspacebackend.onrender.com";
const FIELDS = [["name", "Full name", "text"], ["email", "Email address", "email"], ["phone", "Phone number", "tel"], ["interest", "Volunteer interest", "text"]];
const clean = value => String(value ?? "").trim();
function Icon({ name, size = 18 }) {
  const paths = {
    heart: <path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.5a5.5 5.5 0 0 0 0-7.8Z" />,
    users: <><circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-17a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v3"/></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 7 9 6 9-6"/></>,
    phone: <path d="M7 3H4a1 1 0 0 0-1 1c0 9.4 7.6 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2a14 14 0 0 1-7-7l2-2z"/>,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
    edit: <><path d="m15 5 4 4M4 20l5-1L21 7l-4-4L5 15z"/></>,
    trash: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 14-2l1 6M4 12l1 6a8 8 0 0 0 14-2"/></>,
    chat: <path d="M21 11a9 9 0 0 1-9 9H4l-3 2 2-6a9 9 0 1 1 18-5Z"/>,
    check: <path d="m5 12 4 4L19 6"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.heart}</svg>;
}
export default function Volunteers() {
  const { prideId } = useAuth();
  const [volunteers, setVolunteers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [interest, setInterest] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [busy, setBusy] = useState(null);
  const [loadedPride, setLoadedPride] = useState(null);
  const session = useRef(prideId);
  session.current = prideId;
  useEffect(() => {
    setEditingId(null); setBusy(null); setQuery(""); setInterest("");
  }, [prideId]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true); setError("");
    if (!prideId) { setVolunteers([]); setLoadedPride(null); setLoading(false); return () => { active = false; controller.abort(); }; }
    axios.get(`${API}/api/pride/${prideId}/volunteers`, { signal: controller.signal })
      .then(({ data }) => { if (active) { setVolunteers(Array.isArray(data) ? data : []); setLoadedPride(prideId); } })
      .catch(err => { if (active && !axios.isCancel(err)) setError(err.response?.data?.error || "Unable to load volunteer submissions."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [prideId, revision]);
  const records = loadedPride === prideId ? volunteers : [];
  const interests = useMemo(() => [...new Set(records.map(v => clean(v.interest)).filter(Boolean))].sort((a,b) => a.localeCompare(b)), [records]);
  const visible = useMemo(() => records.filter(v => (!interest || clean(v.interest) === interest) && [v.name,v.email,v.phone,v.interest,v.message].some(value => clean(value).toLowerCase().includes(query.trim().toLowerCase()))), [records, interest, query]);
  const refresh = () => setRevision(n => n + 1);
  const openEdit = v => { setEditingId(v.id); setEditForm(Object.fromEntries([...FIELDS.map(([key]) => key), "message"].map(key => [key, clean(v[key])]))); };
  const saveEdit = async e => {
    e.preventDefault(); if (busy !== null || !prideId) return;
    const id = editingId, owner = prideId; setBusy(id);
    try {
      const { data } = await axios.patch(`${API}/volunteers/${id}`, editForm);
      if (session.current !== owner) return;
      setVolunteers(prev => prev.map(v => v.id === id ? { ...v, ...editForm, ...data?.volunteer } : v));
      setEditingId(null); toast.success("Volunteer updated");
    } catch (err) { if (session.current === owner) toast.error(err.response?.data?.error || "Update failed"); }
    finally { if (session.current === owner) setBusy(null); }
  };
  const remove = async v => {
    if (busy !== null || !prideId || !window.confirm(`Remove ${v.name || "this volunteer"}'s submission?`)) return;
    const owner = prideId; setBusy(v.id);
    try {
      await axios.delete(`${API}/volunteers/${v.id}`);
      if (session.current !== owner) return;
      setVolunteers(prev => prev.filter(item => item.id !== v.id));
      if (editingId === v.id) setEditingId(null);
      toast.success("Volunteer submission deleted");
    } catch (err) { if (session.current === owner) toast.error(err.response?.data?.error || "Delete failed"); }
    finally { if (session.current === owner) setBusy(null); }
  };
  return <section className="hpvol" aria-label="Volunteer applications">
    <style>{STYLES}</style>
    <div className="hpvol-intro"><span className="hpvol-intro-icon"><Icon name="heart" size={23}/></span><div><strong>Good things grow together.</strong><p>Connect with the people who want to make a difference.</p></div><button type="button" className="hpvol-btn hpvol-refresh" onClick={refresh} disabled={loading || busy !== null || !prideId}><Icon name="refresh" size={16}/> Refresh</button></div>
    <div className="hpvol-stats">
      {[["users", records.length, "Applications", "#39745b", "#e7f3eb"], ["mail", records.filter(v => clean(v.email) || clean(v.phone)).length, "With contact info", "#426f9e", "#eaf1fb"], ["heart", interests.length, "Interest areas", "#a74470", "#fbeaf1"]].map(([icon,count,label,color,wash]) => <div className="hpvol-stat" key={label} style={{"--stat-color":color,"--stat-wash":wash}}><span className="hpvol-stat-icon"><Icon name={icon}/></span><div><strong>{loading || error ? "—" : count}</strong><span>{label}</span></div></div>)}
    </div>
    {!prideId ? <div className="hpvol-empty" role="status">No Pride organization is connected to this session.</div> : loading ? <div className="hpvol-empty" role="status"><span className="hpvol-spinner"/>Loading volunteer submissions…</div> : error ? <div className="hpvol-empty" role="alert"><strong>{error}</strong><button type="button" className="hpvol-btn" onClick={refresh}>Try again</button></div> : <>
      <div className="hpvol-toolbar"><div className="hpvol-search"><Icon name="search" size={17}/><input aria-label="Search volunteers" placeholder="Search volunteers…" value={query} onChange={e => setQuery(e.target.value)}/></div><select aria-label="Filter by interest" value={interest} onChange={e => setInterest(e.target.value)}><option value="">All interests</option>{interests.map(item => <option key={item} value={item}>{item}</option>)}</select></div>
      <div className="hpvol-list-heading"><h3>Volunteer applications</h3><span aria-live="polite">{visible.length} of {records.length}</span></div>
      {!visible.length ? <div className="hpvol-empty"><span className="hpvol-empty-icon"><Icon name="heart" size={28}/></span><strong>{records.length ? "No matching volunteers" : "Your community starts here"}</strong><p>{records.length ? "Try a different search or interest." : "New volunteer submissions will appear here when community members sign up."}</p>{records.length > 0 && <button type="button" className="hpvol-btn" onClick={() => { setQuery(""); setInterest(""); }}>Clear filters</button>}</div> : <div className="hpvol-grid">{visible.map(v => <article className="hpvol-card" key={v.id}>
        {editingId === v.id ? <form className="hpvol-form" onSubmit={saveEdit}><h4>Edit application</h4><div className="hpvol-fields">{FIELDS.map(([key,label,type]) => <label key={key}>{label}<input type={type} value={editForm[key] || ""} required={key === "name" || key === "email"} onChange={e => setEditForm(prev => ({...prev,[key]:e.target.value}))}/></label>)}</div><label>Volunteer message<textarea rows={4} value={editForm.message || ""} onChange={e => setEditForm(prev => ({...prev,message:e.target.value}))}/></label><div className="hpvol-actions"><button className="hpvol-btn hpvol-primary" type="submit" disabled={busy !== null}><Icon name="check" size={15}/>{busy === v.id ? "Saving…" : "Save changes"}</button><button type="button" className="hpvol-btn" disabled={busy !== null} onClick={() => setEditingId(null)}>Cancel</button></div></form> : <>
          <div className="hpvol-person"><span className="hpvol-avatar">{clean(v.name).split(/\s+/).slice(0,2).map(n => n[0]).join("").toUpperCase() || "?"}</span><div><h4>{v.name || "Unnamed volunteer"}</h4><span>Volunteer applicant</span></div></div>
          <div className="hpvol-interest"><Icon name="heart" size={14}/>{v.interest || "Interest not specified"}</div>
          <div className="hpvol-contact"><div><Icon name="mail"/><div><span>Email</span>{clean(v.email) ? <a href={`mailto:${clean(v.email)}`}>{v.email}</a> : <strong>Not provided</strong>}</div></div><div><Icon name="phone"/><div><span>Phone</span>{clean(v.phone) ? <a href={`tel:${clean(v.phone).replace(/[^\d+]/g, "")}`}>{v.phone}</a> : <strong>Not provided</strong>}</div></div></div>
          {clean(v.message) && <div className="hpvol-message"><span><Icon name="chat" size={15}/>Volunteer message</span><p>{v.message}</p></div>}
          <div className="hpvol-actions"><button type="button" className="hpvol-btn hpvol-edit" disabled={busy !== null} onClick={() => openEdit(v)}><Icon name="edit" size={15}/> Edit application</button><button type="button" className="hpvol-btn hpvol-remove" disabled={busy !== null} onClick={() => remove(v)}><Icon name="trash" size={15}/>{busy === v.id ? "Removing…" : "Remove"}</button></div>
        </>}
      </article>)}</div>}
    </>}
  </section>;
}
const STYLES = `
.hpvol{--vol-green:var(--hpsd-accent,#39745b);--vol-wash:var(--hpsd-wash,#e7f3eb);--vol-ink:var(--hpsd-ink,#322c3c);--vol-muted:var(--hpsd-muted,#6d6576);--vol-border:var(--hpsd-border,#e8e1eb);width:100%;min-width:0;color:var(--vol-ink);font:14px/1.55 Inter,system-ui,sans-serif;color-scheme:light;display:grid;gap:14px}
.hpvol *{box-sizing:border-box}.hpvol h3,.hpvol h4,.hpvol p{margin:0}.hpvol svg{flex-shrink:0}.hpvol button,.hpvol input,.hpvol textarea,.hpvol select{font:inherit}.hpvol button:focus-visible,.hpvol a:focus-visible,.hpvol input:focus-visible,.hpvol textarea:focus-visible,.hpvol select:focus-visible{outline:2px solid var(--vol-green);outline-offset:2px}
.hpvol-intro{display:flex;align-items:center;gap:11px;padding:13px 15px;border:1px solid #dce8dd;border-radius:12px;background:linear-gradient(110deg,#e7f3eb,#fffaf0 75%,#fbeaf1)}.hpvol-intro-icon,.hpvol-empty-icon{display:grid;place-items:center;width:43px;height:43px;border-radius:12px;background:#fff;color:#39745b;flex-shrink:0}.hpvol-intro>div{min-width:0;flex:1}.hpvol-intro strong{font-size:14px;color:#365b48}.hpvol-intro p{font-size:12px;color:var(--vol-muted);margin-top:3px}
.hpvol-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.hpvol-stat{display:flex;align-items:center;gap:10px;min-width:0;padding:12px;border:1px solid var(--vol-border);border-radius:11px;background:linear-gradient(145deg,var(--stat-wash),#fff 90%)}.hpvol-stat-icon{display:grid;place-items:center;width:36px;height:36px;flex-shrink:0;border-radius:10px;background:#fff;color:var(--stat-color)}.hpvol-stat strong{display:block;font-size:24px;line-height:1.1;color:var(--stat-color);font-weight:750}.hpvol-stat div>span{display:block;font-size:11px;color:var(--vol-muted);margin-top:4px;overflow-wrap:anywhere}
.hpvol-toolbar{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,220px);gap:9px}.hpvol-search{display:flex;align-items:center;gap:8px;border:1px solid var(--vol-border);border-radius:9px;padding:0 10px;color:var(--vol-green);background:#fff}.hpvol-search input{border:0!important;background:transparent!important;padding:10px 0!important;min-width:0;width:100%;color:var(--vol-ink)}.hpvol-search:focus-within{border-color:var(--vol-green)}.hpvol select,.hpvol-form input,.hpvol-form textarea{width:100%;min-width:0;padding:9px 10px;border:1px solid #dddfe0;border-radius:8px;background:#fff;color:var(--vol-ink);font-size:13px;min-height:42px}.hpvol input::placeholder{color:#857d89}.hpvol-list-heading{display:flex;align-items:center;justify-content:space-between;gap:10px}.hpvol-list-heading h3{font-size:14px;font-weight:750;color:var(--vol-ink)}.hpvol-list-heading>span{font-size:11px;color:var(--vol-muted)}
.hpvol-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}.hpvol-card{display:flex;flex-direction:column;gap:12px;min-width:0;padding:15px;border:1px solid var(--vol-border);border-top:3px solid #80a990;border-radius:12px;background:linear-gradient(145deg,#f3f8f4,#fff 40%);box-shadow:0 3px 12px #44334906}.hpvol-person{display:flex;align-items:center;gap:10px;min-width:0}.hpvol-avatar{display:grid;place-items:center;width:45px;height:45px;flex-shrink:0;border-radius:13px;background:#e0efe5;border:1px solid #cde2d3;color:#39745b;font-size:16px;font-weight:800}.hpvol-person>div{min-width:0}.hpvol-person h4{font-size:17px;font-weight:750;line-height:1.3;overflow-wrap:anywhere;color:#344b3c}.hpvol-person div>span{font-size:11px;color:var(--vol-muted)}.hpvol-interest{display:flex;align-items:center;gap:6px;align-self:flex-start;max-width:100%;overflow-wrap:anywhere;padding:5px 9px;border-radius:7px;background:var(--vol-wash);color:var(--vol-green);font-size:11px;font-weight:700}
.hpvol-contact{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}.hpvol-contact>div{display:flex;align-items:flex-start;gap:8px;padding:9px 10px;border:1px solid #e9e6eb;border-radius:9px;background:#fff;color:#55769a;min-width:0}.hpvol-contact>div:nth-child(2){color:#39745b}.hpvol-contact>div>div{min-width:0}.hpvol-contact span{display:block;font-size:10px;color:var(--vol-muted);font-weight:650}.hpvol-contact a,.hpvol-contact strong{display:block;font-size:12px;font-weight:600;color:inherit;overflow-wrap:anywhere;text-decoration:none}.hpvol-contact a:hover{text-decoration:underline}.hpvol-message{padding:11px;border-radius:9px;background:#faf8fc;border:1px solid #ece6ef;min-width:0}.hpvol-message>span{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:#75528e}.hpvol-message p{margin-top:6px;font-size:13px;line-height:1.65;color:#554b60;white-space:pre-wrap;overflow-wrap:anywhere}
.hpvol-actions{display:flex;flex-wrap:wrap;gap:7px;padding-top:10px;border-top:1px solid #eee9ef}.hpvol-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;padding:8px 11px;border:1px solid #dfdce3;border-radius:8px;background:#fff;color:#62576c;font-size:12px!important;font-weight:650!important;cursor:pointer;transition:background .15s,border-color .15s}.hpvol-btn:hover{background:#f8f5fa;border-color:#bbaec4}.hpvol-btn:disabled{opacity:.55;cursor:not-allowed}.hpvol-edit,.hpvol-refresh{color:#39745b;border-color:#cce0d1;background:#f3f8f4}.hpvol-edit:hover,.hpvol-refresh:hover{background:#e7f3eb;border-color:#80a990}.hpvol-remove{color:#a34b5a;border-color:#efd9de;background:#fff9fa;margin-left:auto}.hpvol-remove:hover{background:#fbeaf1;border-color:#d5a2ae}.hpvol-primary{background:#39745b;color:#fff;border-color:#39745b}.hpvol-primary:hover{background:#2d6049;border-color:#2d6049}
.hpvol-form{display:grid;gap:12px}.hpvol-form h4{font-size:15px;color:var(--vol-green)}.hpvol-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.hpvol-form label{display:grid;gap:5px;font-size:11px;font-weight:650;color:#62576c;min-width:0}.hpvol-form textarea{resize:vertical}.hpvol-empty{display:grid;justify-items:center;gap:10px;padding:28px 15px;text-align:center;background:#fafcf9;border:1px dashed #d3e3d7;border-radius:12px;color:var(--vol-muted);font-size:13px}.hpvol-empty strong{font-size:16px;color:#39745b}.hpvol-empty p{max-width:380px;font-size:12px}.hpvol-empty-icon{width:54px;height:54px;background:#e7f3eb}.hpvol-spinner{width:23px;height:23px;border:2px solid #dce9df;border-top-color:#39745b;border-radius:50%;animation:hpvol-spin .8s linear infinite}@keyframes hpvol-spin{to{transform:rotate(360deg)}}
@media(min-width:1300px){.hpvol-contact{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:900px){.hpvol-grid{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.hpvol{gap:10px}.hpvol-intro{padding:10px;gap:8px;flex-wrap:wrap}.hpvol-intro-icon{width:34px;height:34px}.hpvol-intro strong{font-size:12px}.hpvol-intro p{font-size:11px}.hpvol-refresh{min-height:36px;padding:6px 8px}.hpvol-stats{gap:6px}.hpvol-stat{flex-direction:column;align-items:flex-start;gap:6px;padding:9px 7px}.hpvol-stat-icon{width:28px;height:28px}.hpvol-stat-icon svg{width:16px;height:16px}.hpvol-stat strong{font-size:21px}.hpvol-stat div>span{font-size:10px;line-height:1.3}.hpvol-toolbar{grid-template-columns:minmax(0,1fr);gap:6px}.hpvol-card{padding:11px;gap:10px}.hpvol-grid{gap:9px}.hpvol-person h4{font-size:16px}.hpvol-btn{min-height:40px}.hpvol-form input,.hpvol-form textarea,.hpvol select,.hpvol-search input{font-size:16px}.hpvol-fields{grid-template-columns:minmax(0,1fr)}}
@media(prefers-reduced-motion:reduce){.hpvol-btn{transition:none}.hpvol-spinner{animation:none}}
`;
