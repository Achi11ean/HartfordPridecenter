import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { usePrideAuth } from "./PrideAuthContext";
import "./PrideManageGallery.css";
import PrideVideoPlayer from "./PrideVideoPlayer";

const API = "https://singspacebackend.onrender.com/api/pride-dashboard/gallery";
const MAX_BYTES = 10 * 1024 * 1024;
export default function PrideManageGallery({ onUnauthorized }) {
  const { token, prideId, loaded, isAdmin } = usePrideAuth();
  if (!loaded || !token || !isAdmin || !prideId) return null;
  return <MediaWorkspace key={`${prideId}:${token}`} token={token} prideId={prideId} onUnauthorized={onUnauthorized} />;
}
function ImageLinkPreview({ url }) {
  const [failed, setFailed] = useState(false);
  return failed ? <p role="status">Image preview unavailable. Check the direct link.</p> : <img src={url} alt="Photo preview" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
function GalleryWorkspace({ token, prideId, onUnauthorized }) {
  const [items, setItems] = useState([]);
  const [files, setFiles] = useState([]);
  const [urls, setUrls] = useState("");
  const [source, setSource] = useState("upload");
  const links = [...new Set(urls.split(/\r?\n/).map(u => u.trim()).filter(Boolean))];
  const validLink = value => {
    try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && value.length <= 1000; }
    catch { return false; }
  };
  const [caption, setCaption] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState("");
  const input = useRef(null);
  const lifetime = useRef(null);
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);
  async function api(path = "", options = {}, signal = lifetime.current?.signal) {
    const response = await fetch(API + path, { ...options, signal, headers: { Authorization: `Bearer ${token}`, ...options.headers } });
    if (response.status === 401) unauthorized.current?.();
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    return data;
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    api("", {}, controller.signal).then(data => {
      if (!controller.signal.aborted) setItems(Array.isArray(data) ? data.filter(i => i.media_type === "image") : []);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, revision]);
  function choose(event) {
    const selected = Array.from(event.target.files || []);
    setError(""); setNotice("");
    if (selected.length > 20 || selected.some(f => !["image/jpeg", "image/png", "image/webp"].includes(f.type) || f.size > MAX_BYTES)) {
      setError("Choose up to 20 JPEG, PNG or WebP images, each under 10 MB."); setFiles([]); event.target.value = ""; return;
    }
    setFiles(selected);
  }
  async function upload(event) {
    event.preventDefault();
    const pending = source === "upload" ? files : links;
    if (busy || !pending.length) return;
    if (source === "url" && (links.length > 20 || links.some(u => !validLink(u)))) {
      setError("Enter up to 20 valid HTTPS image URLs, one per line."); return;
    }
    const signal = lifetime.current.signal;
    setBusy(true); setError(""); setNotice("");
    const failed = []; let count = 0; let lastError = "";
    try {
      for (const entry of pending) {
        if (signal.aborted) break;
        try {
          let item;
          if (source === "upload") {
            const body = new FormData();
            body.append("file", entry); body.append("caption", caption.trim());
            item = await api("/upload", { method: "POST", body }, signal);
          } else {
            item = await api("/url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ media_url: entry, caption: caption.trim() }) }, signal);
          }
          if (!signal.aborted) { setItems(prev => [item, ...prev]); count++; }
        } catch (err) { if (signal.aborted) break; failed.push(entry); lastError = err.message; }
      }
      if (!signal.aborted) {
        if (source === "upload") { setFiles(failed); if (input.current) input.current.value = ""; }
        else setUrls(failed.join("\n"));
        if (lastError) setError(lastError);
        setNotice(`${count} photo${count === 1 ? "" : "s"} published.${failed.length ? ` ${failed.length} failed; retry to publish those.` : ""}`);
        if (!failed.length) setCaption("");
      }
    } finally { if (!signal.aborted) setBusy(false); }
  }
  async function modify(item, remove = false) {
    if (busy || (remove && !window.confirm("Remove this photo from the public gallery?"))) return;
    const signal = lifetime.current.signal;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api(`/${item.id}`, remove ? { method: "DELETE" } : { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caption: draft.trim() }) }, signal);
      if (!signal.aborted) { setItems(prev => remove ? prev.filter(i => i.id !== item.id) : prev.map(i => i.id === item.id ? result : i)); setEditing(null); setNotice(remove ? "Photo removed." : "Caption saved."); }
    } catch (err) { if (!signal.aborted) setError(err.message); } finally { if (!signal.aborted) setBusy(false); }
  }
  return <section className="pmg">
    <form className="pmg-upload" onSubmit={upload}>
      <div className="pmg-actions" role="group" aria-label="Photo source">
        <button type="button" className={source === "upload" ? "pmg-primary" : ""} aria-pressed={source === "upload"} disabled={busy} onClick={() => {setSource("upload");setError("");setNotice("");}}>↑ Upload photos</button>
        <button type="button" className={source === "url" ? "pmg-primary" : ""} aria-pressed={source === "url"} disabled={busy} onClick={() => {setSource("url");setError("");setNotice("");}}>＋ Image URLs</button>
      </div>
      <div hidden={source !== "upload"}>
        <label className="pmg-file">Choose photos<input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={choose} disabled={busy} /></label>
        <small>JPEG, PNG or WebP · 10 MB per photo · up to 20 at a time</small>
        {files.length > 0 && <p>{files.length} selected · {files.map(f => f.name).join(", ")}</p>}
      </div>
      {source === "url" && <>
        <label>Image URLs<textarea rows={4} value={urls} onChange={e => setUrls(e.target.value)} disabled={busy} placeholder="https://example.com/photo.jpg" /></label>
        <small>Paste direct HTTPS image links, one per line. Up to 20 at a time.</small>
        {links.length > 0 && <div className="pmg-grid">{links.slice(0,20).map(url => <article key={url}>{validLink(url) ? <ImageLinkPreview url={url} /> : <p>Invalid image URL</p>}</article>)}</div>}
      </>}
      <label>Caption for selected photos (optional)<input value={caption} onChange={e => setCaption(e.target.value)} maxLength={300} disabled={busy} /></label>
      <button className="pmg-primary" disabled={busy || loading || (source === "upload" ? !files.length : !links.length || links.length > 20 || links.some(u => !validLink(u)))}>{busy ? "Working…" : `Publish ${source === "upload" ? files.length || "" : links.length || ""} photos`.replace(/  /g, " ")}</button>
    </form>
    {error && <p role="alert" className="pmg-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="pmg-heading"><strong>Published photos · {items.length}</strong><button type="button" disabled={busy || loading} onClick={() => setRevision(v => v + 1)}>Refresh</button></div>
    {loading ? <p role="status">Loading photos…</p> : !items.length ? <p>No photos yet.</p> : <div className="pmg-grid">{items.map(item => <article key={item.id}><img src={item.media_url} alt={item.caption || "Pride community photo"} loading="lazy" />{editing === item.id ? <><input aria-label="Edit caption" value={draft} maxLength={300} onChange={e => setDraft(e.target.value)} disabled={busy}/><div className="pmg-actions"><button disabled={busy} onClick={() => modify(item)}>Save</button><button disabled={busy} onClick={() => setEditing(null)}>Cancel</button></div></> : <><p>{item.caption || "No caption"}</p><div className="pmg-actions"><button disabled={busy} onClick={() => { setEditing(item.id); setDraft(item.caption || ""); }}>Edit</button><button disabled={busy} onClick={() => modify(item, true)}>Remove</button></div></>}</article>)}</div>}
  </section>;
}

function MediaWorkspace(props) {
  const [tab, setTab] = useState('photos');
  return <section className="pmg pmg-media">
    <header className="pmg-studio-header"><span>YOUR COMMUNITY, IN COLOR</span><h2>The Pride media studio.</h2><p>Make a little room for your biggest moments.</p></header>
    <div className="pmg-destinations" role="group" aria-label="Media destination">
      <button type="button" className="pmg-destination pmg-photos" aria-pressed={tab === 'photos'} onClick={() => setTab('photos')}><span aria-hidden="true">▧</span><span><strong>PridePortraits</strong><small>Your community photo collection</small></span></button>
      <button type="button" className="pmg-destination pmg-tv" aria-pressed={tab === 'videos'} onClick={() => setTab('videos')}><span aria-hidden="true">▣</span><span><strong>Pride TV</strong><small>Publish, preview & share your stories</small></span></button>
    </div>
    <p className="pmg-public"><Link to={`/pride/${encodeURIComponent(props.prideId)}`}>View public Pride TV &amp; gallery ↗</Link></p>
    <div hidden={tab !== 'photos'}><GalleryWorkspace {...props} /></div>
    <div hidden={tab !== 'videos'}><VideoWorkspace {...props} active={tab === 'videos'} /></div>
  </section>;
}

const VIDEO_API = 'https://singspacebackend.onrender.com/api/pride-dashboard/videos';
const NEW_VIDEO = {title:'', description:'', video_url:'', thumbnail_url:'', video_type:'direct'};
function VideoWorkspace({token, onUnauthorized, active}) {
  const [videos, setVideos] = useState([]);
  const [previewId, setPreviewId] = useState(null);
  const [previewDraft, setPreviewDraft] = useState(null);
  useEffect(() => {if (!active) {setPreviewId(null);setPreviewDraft(null);}}, [active]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState(NEW_VIDEO);
  const lifetime = useRef(null);
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;
  useEffect(() => { const controller = new AbortController(); lifetime.current = controller; return () => controller.abort(); }, []);
  async function api(path='', options={}, signal=lifetime.current?.signal) {
    const response = await fetch(VIDEO_API + path, {...options, signal, headers:{Authorization:`Bearer ${token}`, ...options.headers}});
    if (response.status === 401 && !signal?.aborted) unauthorized.current?.();
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    return data;
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    api('', {}, controller.signal).then(data => {if (!controller.signal.aborted) setVideos(Array.isArray(data) ? data : []);}).catch(err => {if (!controller.signal.aborted) setError(err.message);}).finally(() => {if (!controller.signal.aborted) setLoading(false);});
    return () => controller.abort();
  }, [token, revision]);
  function edit(video) {
    setPreviewDraft(null); setPreviewId(null);
    setEditing(video ? video.id : 'new');
    setDraft(video ? Object.fromEntries(Object.keys(NEW_VIDEO).map(key => [key, video[key] ?? ''])) : {...NEW_VIDEO});
    setError(''); setNotice('');
  }
  async function mutate(id, method, body, message, close=false) {
    if (busy || loading) return;
    const signal = lifetime.current.signal;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api(id == null ? '' : `/${id}`, {method, ...(body ? {headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : {})}, signal);
      if (signal.aborted) return;
      setVideos(prev => method === 'DELETE' ? prev.filter(v => v.id !== id) : id == null ? [result,...prev] : prev.map(v => v.id === id ? result : v));
      if (close || (method === 'DELETE' && editing === id)) setEditing(null);
      setNotice(message);
    } catch (err) {if (!signal.aborted) setError(err.message);} finally {if (!signal.aborted) setBusy(false);}
  }
  function save(event) {
    event.preventDefault();
    const original = videos.find(v => v.id === editing);
    const payload = {...draft};
    // Keep legacy links/types untouched when only metadata changes.
    if (original && draft.video_url === original.video_url && draft.video_type === original.video_type) {delete payload.video_url; delete payload.video_type;}
    mutate(editing === 'new' ? null : editing, editing === 'new' ? 'POST' : 'PATCH', payload, editing === 'new' ? 'Video published to Pride TV.' : 'Video updated.', true);
  }
  const change = key => event => {setPreviewDraft(null);setDraft(prev => ({...prev, [key]:event.target.value}));};
  return <section className="pmg-video-workspace">
    <div className="pmg-heading"><strong>Pride TV · {videos.length} videos</strong><div className="pmg-video-buttons"><button type="button" disabled={busy || loading} onClick={() => setRevision(v => v+1)}>Refresh</button><button type="button" className="pmg-video-primary" disabled={busy || loading} onClick={() => edit(null)}>+ Add video</button></div></div>
    <p>Give your community a front-row seat. Preview a link here before publishing.</p>
    {editing !== null && <form className="pmg-upload pmg-video-form" onSubmit={save}>
      <strong>{editing === 'new' ? 'Publish a video' : 'Edit video'}</strong>
      <label>Title<input required maxLength={250} value={draft.title} onChange={change('title')} disabled={busy}/></label>
      <label>Video link<input required maxLength={2000} value={draft.video_url} onChange={change('video_url')} disabled={busy} placeholder="YouTube, Instagram, Facebook or direct video URL"/></label>
      <label>Video type<select value={draft.video_type} onChange={change('video_type')} disabled={busy}><option value="direct">Auto detect / Direct video</option><option value="youtube">YouTube</option><option value="instagram">Instagram</option><option value="facebook">Facebook</option>{draft.video_type === 'embed' && <option value="embed">Existing embed</option>}</select></label>
      <label>Description<textarea maxLength={10000} rows={3} value={draft.description} onChange={change('description')} disabled={busy}/></label>
      <label>Thumbnail URL (optional)<input type="url" maxLength={1000} value={draft.thumbnail_url} onChange={change('thumbnail_url')} disabled={busy}/></label>
      <button type="button" disabled={!draft.video_url.trim()} onClick={() => {setPreviewId(null);setPreviewDraft({...draft});}}>▶ Test video link</button>
      {active && previewDraft && <PrideVideoPlayer key={previewDraft.video_url} video={previewDraft}/>}
      <div className="pmg-video-buttons"><button className="pmg-video-primary" disabled={busy || loading}>{busy ? 'Saving…' : 'Save video'}</button><button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button></div>
    </form>}
    {error && <p role="alert" className="pmg-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {loading ? <p role="status">Loading Pride TV…</p> : !videos.length ? <p>No videos yet.</p> : <div className="pmg-video-list">{videos.map(video => <article key={video.id}>
      <div className="pmg-video-thumb">{video.thumbnail_url ? <img src={video.thumbnail_url} alt="" loading="lazy"/> : <span aria-hidden="true">▶</span>}</div>
      <div className="pmg-video-info"><strong>{video.title}</strong><small>{video.is_archived ? 'Archived' : video.is_active ? 'Published on Pride TV' : 'Hidden'} · {video.video_type}</small>{video.description && <p>{video.description}</p>}
      <div className="pmg-video-buttons"><button type="button" onClick={() => {setPreviewDraft(null);setPreviewId(previewId === video.id ? null : video.id);}}>{previewId === video.id ? "Close preview" : "▶ Play preview"}</button><button disabled={busy} onClick={() => edit(video)}>Edit</button><button disabled={busy || video.is_archived} onClick={() => mutate(video.id,'PATCH',{is_active:!video.is_active},video.is_active ? 'Video hidden.' : 'Video published.')}>{video.is_active ? 'Hide' : 'Publish'}</button><button disabled={busy} onClick={() => mutate(video.id,'PATCH',{is_archived:!video.is_archived},video.is_archived ? 'Video restored.' : 'Video archived.')}>{video.is_archived ? 'Restore' : 'Archive'}</button><button className="pmg-delete" disabled={busy} onClick={() => {if (window.confirm('Permanently remove this video from Pride TV?')) mutate(video.id,'DELETE',null,'Video removed.');}}>Delete</button></div></div>
      {active && previewId === video.id && <div className="pmg-inline-preview"><PrideVideoPlayer key={`${video.id}:${video.video_url}`} video={video}/></div>}
    </article>)}</div>}
  </section>;
}
