import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { mediaSource, safeUrl } from "./prideUtils";
import "./PridePublicPage.css";
import "./PrideGallery.css";

const EMPTY = [];
const API = "https://singspacebackend.onrender.com";
const FLAGS = [
  ["Rainbow Pride", "#e40303", "#ff8c00", "#ffed00", "#008026", "#004dff", "#750787"],
  ["Transgender Pride", "#5bcefa", "#f5a9b8", "#ffffff", "#f5a9b8", "#5bcefa"],
  ["Bisexual Pride", "#d60270", "#d60270", "#9b4f96", "#0038a8", "#0038a8"],
  ["Pansexual Pride", "#ff218c", "#ffd800", "#21b1ff"],
  ["Nonbinary Pride", "#fff430", "#ffffff", "#9c59d1", "#2c2c2c"],
  ["Lesbian Pride", "#d52d00", "#ff9a56", "#ffffff", "#d362a4", "#a30262"],
];

function Icon({ name, ...props }) {
  const paths = {
    power: <><path d="M12 3v9" /><path d="M6.5 5.7a8 8 0 1 0 11 0" /></>,
    play: <path d="m8 5 11 7-11 7Z" />,
    back: <path d="m14 6-6 6 6 6" />,
    next: <path d="m10 6 6 6-6 6" />,
    expand: <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />,
    tv: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="m8 2 4 4 4-4" /></>,
    search: <><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" /></>,
    external: <><path d="M14 3h7v7m0-7L10 14" /><path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></>,
  };
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] || paths.tv}</svg>;
}

function PrideFlags() {
  return <div className="pg-flags" aria-label="Celebrating LGBTQ+ identities">
    {FLAGS.map(([name, ...colors]) => <span className="pg-flag" key={name} role="img" aria-label={name} title={name}>{colors.map((color, i) => <i key={i} style={{ backgroundColor: color }} />)}</span>)}
  </div>;
}

function BrandImage({ urls, name, className = "" }) {
  const [failed, setFailed] = useState([]);
  const source = urls.map(safeUrl).find(url => url && !failed.includes(url));
  return <span className={`pg-brand-image ${className}`}>
    {source ? <img src={source} alt="" loading="lazy" onError={() => setFailed(list => [...list, source])} /> : <span aria-hidden="true">{String(name || "Pride").trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("")}</span>}
  </span>;
}

function Thumbnail({ video }) {
  const url = safeUrl(video.thumbnail_url);
  const [failed, setFailed] = useState("");
  return <span className="pg-thumbnail">{url && failed !== url ? <img src={url} alt="" loading="lazy" onError={() => setFailed(url)} /> : <Icon name="tv" />}<span className="pg-thumbnail-play"><Icon name="play" width="12" height="12" /></span></span>;
}

function Photo({ item }) {
  const [failed, setFailed] = useState("");
  const url = safeUrl(item.url);
  return <figure className="pp-media-card">
    {failed === url ? <div className="pg-photo-error"><Icon name="tv" /><p>This image could not load.</p><a className="pp-text-link" href={url} target="_blank" rel="noopener noreferrer">Open original image ↗</a></div> : <a href={url} target="_blank" rel="noopener noreferrer"><img className="pp-gallery-photo" src={url} alt={item.caption || "Pride community image"} loading="lazy" onError={() => setFailed(url)} /></a>}
    {item.caption && <figcaption className="pp-media-copy">{item.caption}</figcaption>}
  </figure>;
}

// Uses the center's supplied gallery data. No nationwide feed or extra API request.
export default function PrideGallery({ videos = EMPTY, images = EMPTY, loading = false, error = "", onRetry, brand }) {
  const [mode, setMode] = useState("videos");
  const centerId = brand?.id;
  const slug = brand?.slug;
  const ownerKey = centerId != null ? `id:${centerId}` : slug ? `slug:${slug}` : "";
  const [photoState, setPhotoState] = useState({ key: "", items: [], loading: false, error: "" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!ownerKey) return;
    const controller = new AbortController();
    setPhotoState({ key: ownerKey, items: [], loading: true, error: "" });
    const path = centerId != null ? `/api/pride/${encodeURIComponent(centerId)}/gallery` : `/api/pride/slug/${encodeURIComponent(slug)}/gallery`;
    (async () => {
      try {
        const response = await fetch(API + path, { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load the photo gallery.");
        const items = await response.json();
        if (!Array.isArray(items)) throw new Error("Invalid gallery response.");
        if (!controller.signal.aborted) setPhotoState({ key: ownerKey, items, loading: false, error: "" });
      } catch (err) {
        if (!controller.signal.aborted) setPhotoState({ key: ownerKey, items: [], loading: false, error: err.message });
      }
    })();
    return () => controller.abort();
  }, [ownerKey, centerId, slug, revision]);
  const publicVideos = useMemo(() => {
    const seen = new Set();
    return (Array.isArray(videos) ? videos : EMPTY).filter(video => {
      if (!video || video.is_active === false || video.is_active === 0 || video.is_archived === true || video.is_archived === 1) return false;
      const owner = video.pride_id ?? video.pride_center_id;
      if (centerId != null && owner != null && String(owner) !== String(centerId)) return false;
      const key = String(video.id ?? video.video_url ?? "");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map(video => ({ ...video, galleryKey: String(video.id ?? video.video_url) }));
  }, [videos, centerId]);
  const photos = useMemo(() => {
    const seen = new Set();
    return [...(Array.isArray(images) ? images : EMPTY), ...(photoState.key === ownerKey ? photoState.items : EMPTY)].flatMap(item => {
      if (!item || (item.media_type && item.media_type !== "image")) return [];
      if (centerId != null && item.pride_id != null && String(item.pride_id) !== String(centerId)) return [];
      const url = safeUrl(item.media_url || item.url);
      if (!url || seen.has(url)) return [];
      seen.add(url);
      return [{ ...item, url }];
    });
  }, [images, photoState, ownerKey, centerId]);
  const photosLoading = !!ownerKey && (photoState.key !== ownerKey || photoState.loading);
  const photoError = photoState.key === ownerKey ? photoState.error : "";
  return <section className="pg-gallery" aria-label="Pride gallery">
    <div className="pp-section-heading"><div><p className="pp-eyebrow">From the community</p><h2>Stories worth sharing.</h2></div>
      <div className="pp-switch" aria-label="Gallery view">{[["videos", "Pride TV"], ["images", "Photo Gallery"]].map(([key, label]) => <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}>{label}</button>)}</div>
    </div>
    {mode === "videos" ? <GalleryTV key={String(centerId ?? brand?.name ?? "gallery")} videos={publicVideos} brand={brand} loading={loading} error={error} onRetry={onRetry} /> : <><p className="pp-eyebrow">Community photos · {photos.length} images</p>{photosLoading && <p role="status">Loading photos…</p>}{photoError && <p role="alert">{photoError} <button type="button" onClick={() => setRevision(v => v + 1)}>Retry</button></p>}{photos.length ? <div className="pp-media-grid">{photos.map((item, index) => <Photo key={`${item.url}-${index}`} item={item} />)}</div> : !photosLoading && !photoError && <p className="pp-empty">No images have been added yet.</p>}</>}
  </section>;
}

function GalleryTV({ videos, brand, loading, error, onRetry }) {
  const uid = useId();
  const shellRef = useRef(null);
  const videoRef = useRef(null);
  const [activeKey, setActiveKey] = useState(null);
  const [power, setPower] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(6);
  const [attempt, setAttempt] = useState(0);
  const [playerError, setPlayerError] = useState("");
  const [status, setStatus] = useState("");
  const [theater, setTheater] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const index = Math.max(0, videos.findIndex(video => video.galleryKey === activeKey));
  const current = videos[index];
  const source = current ? mediaSource(current.video_url, current.video_type) : null;
  const original = safeUrl(current?.video_url) || safeUrl(source?.url);
  const title = current?.title || "Community video";
  const centerName = brand?.name || current?.pride_center_name || "Your community";
  const brandUrls = [brand?.logo_url, brand?.image_url];
  const playable = source?.kind === "direct" || source?.kind === "embed";
  const available = !!current && !loading && !error;
  const filtered = videos.filter(video => `${video.title || ""} ${video.description || ""}`.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => { setLimit(6); }, [query]);
  useEffect(() => { setPlayerError(""); setStatus(""); }, [current?.galleryKey, current?.video_url, attempt]);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  function select(video) {
    setActiveKey(video.galleryKey);
    setPower(true);
    setPlayerError("");
    setStatus("");
    setAttempt(value => value + 1);
  }
  function next(direction) { if (videos.length) select(videos[(index + direction + videos.length) % videos.length]); }
  function togglePower() { setPower(value => !value); setStatus(""); }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === shellRef.current) await document.exitFullscreen();
      else if (shellRef.current?.requestFullscreen) await shellRef.current.requestFullscreen();
      else { setTheater(true); setStatus("Expanded view enabled. You can also use the video's fullscreen control."); }
    } catch { setTheater(true); setStatus("Expanded view enabled. Use the video's own fullscreen control if available."); }
  }
  // Autoplay remains a browser choice; the native controls are always available.
  function startNative(event) {
    const promise = event.currentTarget.play();
    if (promise?.catch) promise.catch(() => setStatus("Press play in the video controls to begin."));
  }

  let screen;
  if (loading) screen = <div className="pg-idle" role="status"><BrandImage urls={brandUrls} name={centerName} /><h3>Tuning into your community…</h3><p>Loading Pride TV videos.</p></div>;
  else if (error) screen = <div className="pg-idle" role="alert"><Icon name="tv" /><h3>Let’s reconnect.</h3><p>{error}</p>{onRetry && <button type="button" onClick={onRetry}>Try again</button>}</div>;
  else if (!current) screen = <div className="pg-idle"><BrandImage urls={brandUrls} name={centerName} /><h3>Your spotlight is ready.</h3><p>Community videos will appear here as they’re shared.</p></div>;
  else if (!power) screen = <div className="pg-idle pg-welcome"><BrandImage urls={brandUrls} name={centerName} /><span className="pg-overline">Every story. Every color.</span><h3>Find your pride.<br /><em>Press play.</em></h3><button type="button" className="pg-primary" onClick={() => select(current)}><Icon name="play" /> Turn on Pride TV</button></div>;
  else if (playerError) screen = <div className="pg-idle" role="alert"><h3>Let’s try another way.</h3><p>{playerError}</p><div className="pg-error-actions"><button type="button" onClick={() => select(current)}>Retry video</button>{original && <a href={original} target="_blank" rel="noopener noreferrer">Open original ↗</a>}</div></div>;
  else if (!playable) screen = <div className="pg-idle"><Icon name="external" /><h3>{source ? "Watch on the original website." : "This video is unavailable."}</h3><p>{source ? "This provider opens its videos in a separate tab." : "Choose another community story below."}</p>{original && <a className="pg-primary" href={original} target="_blank" rel="noopener noreferrer">Open video <Icon name="external" /></a>}</div>;
  else if (source.kind === "embed") screen = <iframe key={`${current.galleryKey}:${source.url}:${attempt}`} src={source.url} title={title} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" onError={() => setPlayerError("The embedded player could not load. You can watch on the original website.")} />;
  else screen = <video ref={videoRef} key={`${current.galleryKey}:${source.url}:${attempt}`} controls playsInline preload="metadata" src={source.url} poster={safeUrl(current.thumbnail_url) || undefined} aria-label={title} onLoadedData={startNative} onError={() => setPlayerError("The video could not load or its format is unsupported.")} onEnded={() => setStatus(videos.length > 1 ? "That’s a wrap. Choose Next video for another story." : "That’s a wrap. Replay with the video controls whenever you like.")} />;

  return <div className={`pg-tv ${theater ? "pg-theater" : ""}`}>
    <header className="pg-heading"><div><p className="pg-overline">Your community channel</p><h3>Pride<span>TV</span><i aria-hidden="true" /></h3><p>Big pride. Local stories. A place to belong.</p></div><span className="pg-powered">Powered by Encorbit</span></header>
    <div className="pg-broadcast"><span>{centerName}</span><span>{videos.length} video{videos.length === 1 ? "" : "s"}</span></div>
    <div className="pg-layout">
      <div className="pg-stage">
        <div className="pg-television" ref={shellRef}>
          <div className="pg-tv-label"><span><i className={power && available ? "is-on" : ""} aria-hidden="true" /> Pride TV · {centerName}</span><span>CH {String(index + 1).padStart(2, "0")}</span></div>
          <div className="pg-screen">{screen}</div>
          <div className="pg-now"><span className="pg-now-badge">{power ? "Selected" : "Up first"}</span><div><strong>{current ? title : "Your next community story"}</strong><small>{current ? `${index + 1} of ${videos.length} · ${source?.kind === "embed" ? "Embedded player" : source?.kind === "direct" ? "Community video" : "External video"}` : "Every story adds a little more color."}</small></div>{original && <a href={original} target="_blank" rel="noopener noreferrer" aria-label={`Open original: ${title}`} title="Open original video"><Icon name="external" /></a>}</div>
          <div className="pg-remote">
            <button type="button" className={`pg-power ${power ? "is-on" : ""}`} disabled={!available} onClick={togglePower} aria-label={power ? "Turn Pride TV off" : "Turn Pride TV on"} aria-pressed={power}><Icon name="power" /></button>
            <div className="pg-rocker"><span>Video</span><div><button type="button" disabled={!available || videos.length < 2} onClick={() => next(-1)} aria-label="Previous video"><Icon name="back" /></button><button type="button" disabled={!available || videos.length < 2} onClick={() => next(1)} aria-label="Next video"><Icon name="next" /></button></div></div>
            <div className="pg-display"><button type="button" aria-pressed={theater} onClick={() => setTheater(value => !value)} aria-label={theater ? "Exit expanded view" : "Expand TV layout"}><Icon name="tv" /></button><button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit fullscreen TV" : "Fullscreen TV"}><Icon name="expand" /></button></div>
          </div>
          <div className="pg-tv-foot"><span className="pg-speaker" aria-hidden="true" /><span>Loud. Proud. Connected.</span><button type="button" onClick={() => { setPower(false); setStatus(""); }}>Welcome screen</button></div>
        </div>
        <p className="pg-status" role="status" aria-live="polite">{status || (power && playable ? "Use the player’s controls for playback, sound, and captions. If it won’t play, open the original video." : "Pick a story. Make yourself at home.")}</p>
        {current?.description && <details key={current.galleryKey} className="pg-details"><summary>About this video</summary><p>{current.description}</p></details>}
      </div>
      <aside className="pg-guide" aria-labelledby={`${uid}-guide`}>
        <div className="pg-guide-heading"><div><p className="pg-overline">On this channel</p><h4 id={`${uid}-guide`}>Community stories</h4></div><Icon name="tv" /></div>
        <div className="pg-center"><BrandImage urls={brandUrls} name={centerName} /><span><small>Celebrating</small><strong>{centerName}</strong></span></div>
        <label className="pg-search"><Icon name="search" /><input type="search" aria-label="Search community videos" placeholder="Find a story…" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <div className="pg-program-heading"><span>The lineup</span><span>{filtered.length} video{filtered.length === 1 ? "" : "s"}</span></div>
        <div className="pg-lineup">
          {!loading && !error && filtered.slice(0, limit).map(video => <button type="button" className={`pg-channel ${current?.galleryKey === video.galleryKey ? "is-active" : ""}`} key={video.galleryKey} aria-pressed={current?.galleryKey === video.galleryKey} aria-label={`Play ${video.title || "community video"}`} onClick={() => select(video)}><Thumbnail video={video} /><span><small>{current?.galleryKey === video.galleryKey ? "Selected story" : "Community story"}</small><strong>{video.title || "Community video"}</strong></span></button>)}
          {loading ? <p className="pg-guide-note">Loading the lineup…</p> : error ? <p className="pg-guide-note">The lineup will return when videos reconnect.</p> : !filtered.length ? <div className="pg-guide-empty"><p>{query ? "No stories match that search." : "New stories are on their way."}</p>{query && <button type="button" onClick={() => setQuery("")}>Clear search</button>}</div> : null}
        </div>
        {!loading && !error && filtered.length > limit && <button type="button" className="pg-more" onClick={() => setLimit(value => value + 6)}>More stories ({filtered.length - limit}) <Icon name="next" /></button>}
        <p className="pg-guide-note">Made for belonging. Built for connection.</p>
      </aside>
    </div>
    <footer className="pg-footer"><PrideFlags /><span>Every story adds a little more color.</span></footer>
  </div>;
}
