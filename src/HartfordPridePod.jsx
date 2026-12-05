import React, { useEffect, useState } from "react";
import "./HartfordPridePod.css";

function safePodUrl(value) {
  if (typeof value !== "string" || /[\\\s\x00-\x1f]/.test(value)) return null;
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && u.hostname ? u.href : null; } catch { return null; }
}
function podEmbed(value) {
  const safe = safePodUrl(value);
  if (!safe) return null;
  const url = new URL(safe);
  if (url.port && url.port !== "443") return null;
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  if (host === "open.spotify.com") {
    const match = path.match(/^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(show|episode|track|album|playlist|artist)\/([a-zA-Z0-9]+)\/?$/);
    if (match) return { provider: "Spotify", src: `https://open.spotify.com/embed/${match[1]}/${match[2]}`, height: match[1] === "track" ? 152 : 352 };
  }
  if (["music.apple.com", "embed.music.apple.com", "podcasts.apple.com", "embed.podcasts.apple.com"].includes(host)) {
    const podcast = host.includes("podcasts");
    const valid = podcast
      ? /^\/[a-z]{2}\/podcast\/(?:[^/]+\/)?id\d+\/?$/i.test(path)
      : /^\/[a-z]{2}\/(album|song|playlist)\/(?:[^/]+\/)?[^/]+\/?$/i.test(path);
    if (!valid) return null;
    const src = new URL(`https://embed.${podcast ? "podcasts" : "music"}.apple.com${path}`);
    const episode = url.searchParams.get("i");
    if (episode && /^\d+$/.test(episode)) src.searchParams.set("i", episode);
    return { provider: podcast ? "Apple Podcasts" : "Apple Music", src: src.href, height: podcast ? (episode ? 175 : 450) : (episode || path.includes("/song/") ? 175 : 450) };
  }
  if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com", "youtu.be"].includes(host)) {
    const parts = path.split("/").filter(Boolean);
    const video = host === "youtu.be" ? parts[0] : path === "/watch" ? url.searchParams.get("v") : ["embed", "shorts", "live"].includes(parts[0]) ? parts[1] : null;
    const list = url.searchParams.get("list");
    const validList = list && /^[a-zA-Z0-9_-]+$/.test(list);
    let src;
    if (video && /^[a-zA-Z0-9_-]{11}$/.test(video)) src = new URL(`https://www.youtube-nocookie.com/embed/${video}`);
    else if (validList && ["/playlist", "/embed/videoseries", "/watch"].includes(path)) src = new URL("https://www.youtube-nocookie.com/embed/videoseries");
    else return null;
    if (validList) src.searchParams.set("list", list);
    src.searchParams.set("playsinline", "1");
    return { provider: "YouTube", src: src.href, video: true };
  }
  return null;
}

function ShowPlayer({ show }) {
  const links = (Array.isArray(show.links) ? show.links : []).filter(link => safePodUrl(link?.url));
  const players = links.flatMap(link => { const player = podEmbed(link.url); return player ? [{ ...player, url: link.url, label: link.label || player.provider }] : []; });
  const [selected, setSelected] = useState("");
  const active = players.find(p => p.src === selected) || players[0];
  return <article className="hpod-show">
    <div className="hpod-info">
      {safePodUrl(show.cover_url) && <img key={show.cover_url} src={show.cover_url} alt="" onError={e => { e.currentTarget.style.display = "none"; }} />}
      <div><span className="hpod-kicker">{show.category || "Hartford Pride Center"}</span><h3>{show.title}</h3><p>{show.topic}</p></div>
    </div>
    {show.description && <details className="hpod-about"><summary>About this podcast</summary><p>{show.description}</p></details>}
    {!!players.length && <div className="hpod-platforms" role="group" aria-label="Choose listening platform">{players.map((p,i) => <button type="button" key={`${p.src}:${i}`} aria-pressed={p.src === active?.src} onClick={() => setSelected(p.src)}>{p.label}</button>)}</div>}
    {active ? <iframe key={active.src} src={active.src} title={`${show.title} — ${active.provider}`} width="100%" height={active.video ? undefined : active.height} className={active.video ? "hpod-player hpod-video" : "hpod-player"} allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> : <p className="hpod-note">Use a listening link below to open this show.</p>}
    <div className="hpod-links">{links.map((link,i) => <a key={`${link.url}:${i}`} href={safePodUrl(link.url)} target="_blank" rel="noopener noreferrer">Open {link.label || "podcast"} ↗</a>)}</div>
    {active && <p className="hpod-note">Press play in the player above. Availability and sign-in requirements depend on the platform.</p>}
  </article>;
}

// Hartford Pride Center only. No authentication or shared Encorbit UI dependencies.
export default function HartfordPridePod({ apiBase = "https://singspacebackend.onrender.com" }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ loading: true, error: "", data: null });
  const clean = apiBase.replace(/\/+$/, "");
  const endpoint = clean.endsWith("/api/podcasts") ? clean : `${clean.replace(/\/api$/, "")}/api/podcasts`;
  useEffect(() => {
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 30000);
    setState({ loading: true, error: "", data: null });
    (async () => {
      try {
        const response = await fetch(`${endpoint}?pride_id=2&per_page=1&page=${page}&sort=featured`, { signal: controller.signal });
        if (!response.ok) throw new Error("Unable to load podcasts. Please try again.");
        const data = await response.json();
        if (!Array.isArray(data.items) || !Number.isInteger(data.pages)) throw new Error("Unexpected podcast response.");
        if (data.items.some(item => Number(item.pride_id) !== 2)) throw new Error("Unable to verify Hartford’s podcast collection.");
        if (controller.signal.aborted) return;
        if (data.pages > 0 && page > data.pages) { setPage(data.pages); return; }
        setState({ loading: false, error: "", data });
      } catch (error) {
        if (!controller.signal.aborted || timedOut) setState({ loading: false, error: timedOut ? "Loading took too long. Please try again." : error.message, data: null });
      } finally { clearTimeout(timeout); }
    })();
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [endpoint, page, revision]);
  const show = state.data?.items[0];
  return <section className="hpod" aria-label="Hartford Pride Center podcasts">
    <header className="hpod-header"><div><span className="hpod-kicker">HARTFORD PRIDE CENTER</span><h2>Our voices. <em>Our stories.</em></h2></div><span className="hpod-badge">Pride Pod</span></header>
    {state.loading ? <p className="hpod-note" role="status">Finding our latest conversations…</p> : state.error ? <div role="alert"><p>{state.error}</p><button type="button" onClick={() => setRevision(v => v + 1)}>Try again</button></div> : show ? <ShowPlayer key={show.id} show={show} /> : <p className="hpod-note">Our next conversation is on its way. Check back for Hartford Pride podcasts.</p>}
    {!state.loading && !state.error && state.data?.pages > 1 && <nav className="hpod-pager" aria-label="Browse Hartford podcasts"><button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Previous</button><span aria-live="polite">{page} / {state.data.pages}</span><button type="button" disabled={page >= state.data.pages} onClick={() => setPage(p => p + 1)}>Next →</button></nav>}
  </section>;
}
