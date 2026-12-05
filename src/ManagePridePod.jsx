import React, { useState } from "react";
import { Plus, Pencil, Trash2, Search, X, Headphones, Upload, ExternalLink } from "lucide-react";
import { POD_API, PROFILE_LABELS, podRequest, safePodUrl, usePodDebounce, usePodResource } from "./podApi";
import { PodCover, PodDialog, PodError, PodLoading, PodPager } from "./PodShared";
import "./EncorbitPod.css";

const ownerKey = owner => `${owner.profile_type}:${owner.profile_id}`;
function ProfilePicker({ apiBase, token, roles, onSelect, selected = [], fixedRole, label = "Link an owner" }) {
  const [role, setRole] = useState(fixedRole || roles[0] || "artist");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const search = usePodDebounce(q);
  const path = `/manage/profiles?${new URLSearchParams({ type: role, q: search, page, per_page: 8 })}`;
  const { data, error, loading } = usePodResource(apiBase, path, token, revision, open);
  return <div className="ep-profile-picker"><div className="ep-picker-controls">{!fixedRole && <label><span className="ep-sr">Profile type</span><select value={role} onChange={e => { setRole(e.target.value); setPage(1); setOpen(true); }}>{roles.map(value => <option key={value} value={value}>{PROFILE_LABELS[value]}</option>)}</select></label>}<label className="ep-search"><Search size={16} /><span className="ep-sr">{label}</span><input placeholder={`${label}: name or ID`} value={q} onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setPage(1); setOpen(true); }} /></label><button type="button" className="ep-btn" onClick={() => setOpen(!open)}>{open ? "Close" : "Browse"}</button></div>
    {open && <div className="ep-profile-results">{error ? <PodError message={error} retry={() => setRevision(v => v + 1)} /> : loading ? <p role="status">Finding profiles…</p> : !data?.items?.length ? <p>No matching profiles.</p> : data.items.map(owner => <button type="button" key={ownerKey(owner)} disabled={selected.some(value => ownerKey(value) === ownerKey(owner))} onClick={() => { onSelect(owner); setOpen(false); }}><span><strong>{owner.name}</strong><small>{PROFILE_LABELS[owner.profile_type]} · #{owner.profile_id}</small></span><Plus size={17} /></button>)}<PodPager page={page} pages={data?.pages || 0} onChange={setPage} /></div>}
  </div>;
}
const fresh = () => ({ title: "", description: "", category: "", topic: "", format: "audio", cover_url: "", pride_id: null, is_published: false, is_featured: false, links: [{ label: "", url: "" }], owners: [] });
function PodcastForm({ item, session, apiBase, token, onSaved, onClose, onUploadCover }) {
  const [form, setForm] = useState(() => item ? { ...item, links: (item.links || []).map(link => ({ ...link })), owners: [...(item.owners || [])] } : fresh());
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  
  function change(key, value) { setDirty(true); setForm(old => ({ ...old, [key]: value })); }
  function close() { if (busy || uploading) return; if (!dirty || window.confirm("Discard your unsaved podcast changes?")) onClose(); }
  function linkChange(index, key, value) { change("links", form.links.map((link, i) => i === index ? { ...link, [key]: value } : link)); }
  async function upload(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) { setError("Choose a JPG, PNG or WebP image up to 8 MB."); return; }
    setUploading(true); setError("");
    try { const url = await onUploadCover(file); if (typeof url !== "string" || !safePodUrl(url)) throw new Error("The uploader must return a secure image URL."); change("cover_url", url); }
    catch (err) { setError(err.message || "Artwork could not upload."); }
    finally { setUploading(false); }
  }
  async function submit(event) {
    event.preventDefault();
    if (busy || uploading) return;
    setError("");
    const links = form.links.map(link => ({ label: link.label.trim(), url: link.url.trim() })).filter(link => link.label || link.url);
    if (links.some(link => !link.label.trim() || !link.url.trim())) { setError("Give every listening link a platform name and URL."); return; }
    if (links.some(link => !safePodUrl(link.url))) { setError("Use a valid HTTPS URL for every listening link."); return; }
    if (new Set(links.map(link => link.url)).size !== links.length) { setError("Remove duplicate listening links."); return; }
    if (form.cover_url.trim() && !safePodUrl(form.cover_url.trim())) { setError("Use a valid HTTPS cover image URL."); return; }
    if (form.is_published && !links.length) { setError("Add a listening link before publishing."); return; }
    const body = Object.fromEntries(["title", "description", "category", "topic", "format", "cover_url", "is_published", "is_featured"].map(key => [key, form[key]]));
    body.links = links;
    body.owners = form.owners.map(({ profile_type, profile_id }) => ({ profile_type, profile_id }));
    // The backend assigns pride_id from the authenticated Pride account.
    body.owners = body.owners.filter(owner => owner.profile_type !== "admin");
    setBusy(true);
    try { await podRequest(apiBase, item ? `/manage/${item.id}` : "/manage", { token, method: item ? "PATCH" : "POST", body, version: item?.version }); onSaved(item ? "Podcast updated." : "Podcast created."); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <PodDialog title={item ? "Edit podcast" : "Create podcast"} onClose={close} busy={busy || uploading} wide><form className="ep-editor" onSubmit={submit}>
    <span className="ep-eyebrow">THE CREATOR DESK</span><h2>{item ? "Fine-tune your show." : "Give a voice a stage."}</h2><p className="ep-muted">A great cover. A little context. A conversation worth finding.</p>
    <fieldset disabled={busy || uploading} className="ep-form-fields"><div className="ep-edit-grid"><div className="ep-cover-editor"><PodCover item={form} /><label>Cover image URL<input type="url" pattern="https://.*" placeholder="https://…" maxLength={2000} value={form.cover_url} onChange={e => change("cover_url", e.target.value)} /></label>{onUploadCover && <label className="ep-btn ep-upload"><Upload size={16} /> Upload artwork<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>}<small>Square artwork looks best. Your existing Cloudinary image URL works here.</small></div><div className="ep-field-stack"><label>Podcast title<input required maxLength={200} value={form.title} onChange={e => change("title", e.target.value)} placeholder="A name worth remembering" /></label><div className="ep-fields-two"><label>Category<input required list="ep-pod-categories" maxLength={80} value={form.category} onChange={e => change("category", e.target.value)} placeholder="Choose or create" /><datalist id="ep-pod-categories">{(session.categories || []).map(category => <option key={category} value={category} />)}</datalist></label><label>Format<select value={form.format} onChange={e => change("format", e.target.value)}><option value="audio">Audio</option><option value="video">Video</option><option value="mixed">Audio & video</option></select></label></div><label>Topic<input required maxLength={160} value={form.topic} onChange={e => change("topic", e.target.value)} placeholder="e.g. Queer creativity & local culture" /></label><label>Description<textarea required maxLength={10000} rows={5} value={form.description} onChange={e => change("description", e.target.value)} placeholder="What is the show about? What will listeners love?" /></label></div></div>
    <section className="ep-form-section"><div className="ep-section-heading"><div><h3>Listen on</h3><p>Spotify, Apple Podcasts, YouTube, Podserve, or another listening destination.</p></div><button type="button" className="ep-btn" disabled={form.links.length >= 12} onClick={() => change("links", [...form.links, { label: "", url: "" }])}><Plus size={16} /> Add link</button></div>{form.links.map((link, index) => <div className="ep-link-row" key={index}><label><span className="ep-sr">Platform {index + 1}</span><input maxLength={80} placeholder="Platform / label" value={link.label} onChange={e => linkChange(index, "label", e.target.value)} /></label><label><span className="ep-sr">Listening URL {index + 1}</span><input type="url" pattern="https://.*" maxLength={2000} placeholder="https://…" value={link.url} onChange={e => linkChange(index, "url", e.target.value)} /></label><button type="button" className="ep-icon" aria-label={`Remove listening link ${index + 1}`} onClick={() => change("links", form.links.filter((_, i) => i !== index))}><X size={17} /></button></div>)}</section>
    <section className="ep-form-section"><h3>Voices behind the show</h3><p className="ep-muted">Link one or more profile owners. These credits do not grant editing access.</p><div className="ep-selected-owners">{form.owners.map(owner => <span key={ownerKey(owner)}><span>{owner.name}<small>{PROFILE_LABELS[owner.profile_type]}</small></span><button type="button" className="ep-icon" aria-label={`Remove owner ${owner.name}`} onClick={() => change("owners", form.owners.filter(value => ownerKey(value) !== ownerKey(owner)))}><X size={14} /></button></span>)}</div>{form.owners.length < 12 && <ProfilePicker apiBase={apiBase} token={token} roles={(session.owner_types || []).filter(role => role !== "admin")} selected={form.owners} onSelect={owner => change("owners", [...form.owners, owner])} />}</section>

    <div className="ep-publish-options"><label><input type="checkbox" checked={form.is_published} onChange={e => change("is_published", e.target.checked)} /><span><strong>Publish podcast</strong><small>Make this show visible in EncorbitPod.</small></span></label><label><input type="checkbox" checked={form.is_featured} onChange={e => change("is_featured", e.target.checked)} /><span><strong>Feature this show</strong><small>Give it a place near the front of the collection.</small></span></label></div>
    </fieldset>{uploading && <p role="status">Uploading artwork…</p>}{error && <PodError message={error} />}<div className="ep-form-actions"><button type="button" className="ep-btn" disabled={busy || uploading} onClick={close}>Cancel</button><button type="submit" className="ep-primary" disabled={busy || uploading}>{busy ? "Saving…" : form.is_published ? "Save & publish" : "Save draft"}</button></div>
  </form></PodDialog>;
}
function EditLoader({ id, apiBase, token, onClose, ...props }) {
  const [revision, setRevision] = useState(0);
  const { data, loading, error } = usePodResource(apiBase, `/manage/${id}`, token, revision);
  if (!loading && !error && data) return <PodcastForm item={data} apiBase={apiBase} token={token} onClose={onClose} {...props} />;
  return <PodDialog title="Load podcast editor" onClose={onClose}>{loading ? <PodLoading compact /> : <PodError message={error} retry={() => setRevision(v => v + 1)} />}</PodDialog>;
}
function DeletePodcast({ item, apiBase, token, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() { setBusy(true); try { await podRequest(apiBase, `/manage/${item.id}`, { token, method: "DELETE", version: item.version }); onDeleted(); } catch (err) { setError(err.message); } finally { setBusy(false); } }
  return <PodDialog title="Delete podcast" onClose={onClose} busy={busy}><div className="ep-delete-dialog"><span className="ep-eyebrow">REMOVE FROM THE COLLECTION</span><h2>Delete “{item.title}”?</h2><p>This permanently deletes this podcast entry, its credits and listening links. The original show on its listening platforms stays available.</p>{error && <PodError message={error} />}<div className="ep-form-actions"><button className="ep-btn" disabled={busy} onClick={onClose}>Keep podcast</button><button className="ep-primary" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete podcast"}</button></div></div></PodDialog>;
}
export default function ManagePridePod({ token, authToken, prideId, apiBase = POD_API, onUploadCover }) {
  const activeToken = token || authToken;
  const activePrideId = Number(prideId);
  if (!activeToken || !Number.isSafeInteger(activePrideId) || activePrideId <= 0) return <div className="ep ep-manager"><PodError message="Sign in to a valid Pride administrator account to manage podcasts." /></div>;
  return <PridePodcastWorkspace key={`${activePrideId}:${activeToken}`} token={activeToken} prideId={activePrideId} apiBase={apiBase} onUploadCover={onUploadCover} />;
}
function PridePodcastWorkspace({ token, prideId, apiBase, onUploadCover }) {
  const [revision, setRevision] = useState(0);
  const session = usePodResource(apiBase, "/manage/session", token, revision, !!token);
  const [q, setQ] = useState("");
  const search = usePodDebounce(q);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState("");
  const allowed = !!session.data && session.data.is_admin === false && Number(session.data.pride_id) === prideId;
  const result = usePodResource(apiBase, `/manage?${new URLSearchParams({ q: search, status, page, per_page: 12, pride_id: prideId })}`, token, revision, !!token && allowed);
  const saved = message => { setEditing(null); setNotice(message); setRevision(v => v + 1); };
  if (!token) return <div className="ep ep-manager"><PodError message="Please sign in as a Pride admin to manage podcasts." /></div>;
  if (session.loading) return <div className="ep"><PodLoading /></div>;
  if (session.error || !allowed) return <div className="ep ep-manager"><PodError message={session.error || "This session does not belong to this Pride administrator account. Staff cannot manage podcasts."} retry={() => setRevision(v => v + 1)} /></div>;
  return <section className="ep ep-manager"><div className="ep-section-heading"><div><span className="ep-eyebrow">PRIDE POD / CREATOR DESK</span><h1>Your Pride. Your voices.</h1><p className="ep-muted">Create and manage podcasts for your Pride community.</p></div><button className="ep-primary" onClick={() => setEditing("new")}><Plus size={18} /> New podcast</button></div><div className="ep-toolbar"><label className="ep-search"><Search size={18} /><span className="ep-sr">Search managed podcasts</span><input type="search" placeholder="Find a podcast…" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} /></label><label className="ep-select"><span className="ep-sr">Publication status</span><select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option></select></label></div><p className="ep-notice" role="status">{notice}</p>
    {result.loading ? <PodLoading compact /> : result.error ? <PodError message={result.error} retry={() => setRevision(v => v + 1)} /> : !result.data?.items?.length ? <div className="ep-empty"><Headphones size={36} /><h2>{q || status ? "No matching shows." : "Your next conversation starts here."}</h2><p>{q || status ? "Try another search or status." : "Create your first podcast and connect its creators."}</p>{page > 1 && <button className="ep-btn" onClick={() => setPage(1)}>Back to first page</button>}</div> : <div className="ep-manage-list">{result.data.items.map(item => <article key={item.id} className="ep-manage-card"><PodCover item={item} /><div className="ep-manage-info"><div className="ep-row"><span className={`ep-status ${item.is_published ? "is-live" : ""}`}>{item.is_published ? "Published" : "Draft"}</span>{item.is_featured && <span className="ep-feature-label">Featured</span>}</div><h2>{item.title}</h2><p>{item.category} · {item.topic}</p><small>{`Pride #${prideId}`} · {(item.owners || []).map(owner => owner.name).join(", ") || "No owner credits"}</small></div><div className="ep-manage-actions"><button className="ep-btn" onClick={() => setEditing(item.id)}><Pencil size={15} /> Edit</button><button className="ep-icon ep-danger" aria-label={`Delete ${item.title}`} onClick={() => setDeleting(item)}><Trash2 size={17} /></button></div></article>)}</div>}
    <PodPager page={page} pages={result.data?.pages || 0} onChange={setPage} />
    {editing === "new" && <PodcastForm session={{ ...session.data, owner_types: (session.data.owner_types || []).filter(role => role !== "admin") }} apiBase={apiBase} token={token} onClose={() => setEditing(null)} onSaved={saved} onUploadCover={onUploadCover} />}
    {typeof editing === "number" && <EditLoader id={editing} session={{ ...session.data, owner_types: (session.data.owner_types || []).filter(role => role !== "admin") }} apiBase={apiBase} token={token} onClose={() => setEditing(null)} onSaved={saved} onUploadCover={onUploadCover} />}
    {deleting && <DeletePodcast item={deleting} apiBase={apiBase} token={token} onClose={() => setDeleting(null)} onDeleted={() => { setDeleting(null); setNotice("Podcast deleted."); setPage(1); setRevision(v => v + 1); }} />}
  </section>;
}
