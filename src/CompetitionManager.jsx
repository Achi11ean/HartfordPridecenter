import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";



// Adjust these five import paths to match the context files in your project.

import { useAuth } from "./AuthContext";

import { useArtistAuth } from "./ArtistContext";

import { useEventAuth } from "./EventContext";

import { useOrganizerAdmin } from "./OrganizerAdminContext";

import { PrideAuthContext } from "./PrideAuthContext";



// Mount inside the matching dashboard provider, e.g. <CompetitionManager ownerRole="host" />.

export default function CompetitionManager({ ownerRole, ...props }) {

  const Screen = ownerScreens[ownerRole];

  return <div className="ecm"><style>{styles}</style><div className="ecmo-shell">

    {Object.hasOwn(ownerScreens, ownerRole) ? <Screen {...props} /> :

      <Status>Open competitions from your host, venue, artist, organizer, or Pride dashboard.</Status>}

  </div></div>;

}



function HostManager(props) {

  const account = useAuth();

  return <Workspace {...props} token={account?.authToken} />;

}

function ArtistManager(props) {

  const account = useArtistAuth();

  return <Workspace {...props} token={account?.artistToken} />;

}

function VenueManager(props) {

  const account = useEventAuth();

  return <Workspace {...props} token={account?.eventToken} />;

}

function OrganizerManager(props) {

  const account = useOrganizerAdmin();

  if (account.loadingAuth) return <Status>Verifying organizer session…</Status>;

  if (account.authError) return <div><Status>{account.authError}</Status><button onClick={() => account.refreshOrganizer().catch(() => {})}>Retry verification</button></div>;

  if (account.isAuthenticated && !account.isApproved) return <Status>Your organizer account is awaiting approval.</Status>;

  return <Workspace apiOrigin={account.apiBase} {...props} token={account.token} />;

}

function PrideManager(props) {

  const account = useContext(PrideAuthContext);

  return <Workspace {...props} token={account.token} />;

}

const sections = ["Overview", "Contestants", "Judges", "Criteria", "Dates", "Crowd voting", "Results"];

const ownerScreens = { host: HostManager, artist: ArtistManager, venue: VenueManager, organizer: OrganizerManager, pride: PrideManager };



function Workspace({ token, ...props }) {

  return <OwnerWorkspace key={token || "signed-out"} token={token} {...props} />;

}

function OwnerWorkspace({ token, apiOrigin = "https://singspacebackend.onrender.com", publicBase = "/judges", onSignIn }) {

  const [cid,open] = useState(null);

  const origin = apiOrigin.replace(/\/+$/, "");

  const api = useCallback(async (path, { jwt, method = "GET", body, signal } = {}) => {

    const url = origin + (path === "@directory" ? "/api/EncorbitUsers" : "/api/encorbit-judges" + path);

    const headers = {};

    if (jwt) headers.Authorization = /^Bearer\s/i.test(jwt) ? jwt : "Bearer " + jwt;

    if (body !== undefined) headers["Content-Type"] = "application/json";

    const res = await fetch(url, { method, headers, body:body === undefined ? undefined : JSON.stringify(body), signal, cache:"no-store" });

    if (!res.ok) {

      const data = await res.json().catch(() => ({}));

      throw new Error(data.error || "Request failed (" + res.status + ").");

    }

    return res.json();

  }, [origin]);

  const mount = publicBase.replace(/\/+$/, "");

  const services = useMemo(() => ({ api, token, mount, onSignIn }), [api, token, mount, onSignIn]);

  return <Services.Provider value={services}>

    {!token ? <LoginMessage/> : cid ? <Owner key={cid} cid={cid} back={() => open(null)} /> : <OwnerList open={open} />}

  </Services.Provider>;

}





const Services = createContext(null);

const useServices = () => useContext(Services);



function useLoad(path, jwt) {

  const { api } = useServices();

  const [version, setVersion] = useState(0);

  const [state, setState] = useState(null);

  const reload = useCallback(() => setVersion(v => v + 1), []);

  useEffect(() => {

    if (!path) return;

    const controller = new AbortController();

    api(path, { jwt, signal: controller.signal }).then(

      data => { if (!controller.signal.aborted) setState({ path, jwt, api, data }); },

      error => { if (!controller.signal.aborted) setState({ path, jwt, api, error: error.message }); }

    );

    return () => controller.abort();

  }, [api, path, jwt, version]);

  useEffect(() => {

    if (!path) return;

    const refresh = () => { if (document.visibilityState !== "hidden") reload(); };

    window.addEventListener("focus", refresh);

    document.addEventListener("visibilitychange", refresh);

    return () => {

      window.removeEventListener("focus", refresh);

      document.removeEventListener("visibilitychange", refresh);

    };

  }, [path, reload]);

  const current = path && state?.path === path && state?.jwt === jwt && state?.api === api ? state : {};

  return { ...current, reload };

}



function useAction() {

  const [message, setMessage] = useState("");

  const [busy, setBusy] = useState(false);

  const locked = useRef(false);

  async function run(fn) {

    if (locked.current) return;

    locked.current = true;

    setBusy(true);

    setMessage("");

    try { await fn(); }

    catch (e) { setMessage(e.message || "Please try again."); }

    finally { locked.current = false; setBusy(false); }

  }

  return { run, busy, message, setMessage };

}



function Status({ children }) {

  return children ? <p className="ecmo-notice" role="status">{children}</p> : null;

}

function Wait({ state }) {

  return <><Status>{state.error || "Loading…"}</Status>{state.error && <button onClick={state.reload}>Retry</button>}</>;

}

function Field({ label, children }) {

  return <label className="ecmo-field"><span>{label}</span>{children}</label>;

}

function Toggle({ label, value, set, hint }) {

  return <label className="ecmo-toggle"><input type="checkbox" checked={Boolean(value)}

    onChange={e => set(e.target.checked)} /><span>{label}{hint && <small>{hint}</small>}</span></label>;

}

function CalendarDate({ value }) {

  return value ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })

    .format(new Date(value + "T12:00:00")) : null;

}

function DateMenu({ dates, value, set, overall = false }) {

  return <Field label="Competition date"><select value={value} onChange={e => set(e.target.value)}>

    {overall && <option value="all">All available dates</option>}

    {dates.map(d => <option key={d.id} value={d.id}>{d.title ? d.title + " · " : ""}<CalendarDate value={d.day} /></option>)}

  </select></Field>;

}

function Dialog({ title, close, children }) {

  const ref = useRef(null);

  const id = useId();

  useEffect(() => {

    const node = ref.current;

    node.showModal();

    return () => { if (node.open) node.close(); };

  }, []);

  return <dialog className="ecmo-dialog" aria-labelledby={id} ref={ref} onCancel={e => {e.preventDefault(); close();}}>

    <div className="ecmo-row"><h2 id={id}>{title}</h2><button type="button" className="ecmo-plain" onClick={close} aria-label="Close">×</button></div>

    {children}</dialog>;

}

function LoginMessage() {

  const { onSignIn } = useServices();

  return <div className="ecmo-notice">Sign in to Encorbit to continue. {onSignIn &&

    <button className="ecmo-text" onClick={onSignIn}>Sign in</button>}</div>;

}

function Cover({ c, children }) {

  return <header className="ecmo-cover">{c.image && <img alt="" className="ecmo-cover-image" src={c.image} />}

    <div><h1>{c.title}</h1>{c.description && <p>{c.description}</p>}{children}</div></header>;

}

function PersonName({ p }) {

  return <div className="ecmo-person">{p.image && <img src={p.image} alt="" loading="lazy" />}

    <div><strong>{p.name}</strong>{p.bio && <small>{p.bio}</small>}</div></div>;

}

function NavButton({ children, to, secondary }) {

  return <a className={secondary ? "ecmo-button ecmo-secondary" : "ecmo-button"} href={to}>{children}</a>;

}



function Text({ draft, set, name, label, type = "text", required = false, multiline = false, ...rest }) {

  const props = { value: draft[name] ?? "", onChange: e => set(name, e.target.value), required, ...rest };

  return <Field label={label}>{multiline ? <textarea {...props} /> : <input type={type} {...props} />}</Field>;

}

function Choices({ items, chosen, change, label }) {

  return <fieldset><legend>{label}</legend>{items.length === 0 && <p>No entries available.</p>}

    {items.map(item => <Toggle key={item.id} label={item.title || item.label} value={chosen.includes(item.id)}

      set={on => change(on ? [...chosen, item.id] : chosen.filter(i => i !== item.id))} />)}</fieldset>;

}

function Directory({ select, selected }) {

  const { token } = useServices();

  const profiles = useLoad("@directory", token);

  const [term, setTerm] = useState("");

  if (!profiles.data) return <WaitDirectory state={profiles} />;

  const entries = Object.entries(profiles.data).filter(([key, p]) => !key.startsWith("pride_admin:") &&

    (key + " " + (p.name || "")).toLowerCase().includes(term.toLowerCase()));

  return <><Field label="Search Encorbit profiles"><input value={term} onChange={e => setTerm(e.target.value)} placeholder="Name or account type" /></Field>

    <Field label="Matching profile"><select required value={selected || ""} onChange={e => select(e.target.value)}>

      <option value="">Select a profile</option>{entries.slice(0, 100).map(([key, p]) =>

        <option key={key} value={key}>{p.name} · {key}</option>)}</select></Field>

    {entries.length > 100 && <small>Showing 100 matches. Enter more of the name to narrow the list.</small>}</>;

}

function WaitDirectory({ state }) { return <Status>{state.error || "Loading profiles…"}</Status>; }



function Editor({ category, record, c, close, saved }) {

  const { api, token } = useServices();

  const action = useAction();

  const isPerson = category === "contestant" || category === "judge";

  const isNew = !record;

  const competition = category === "competition";

  const date = category === "date";

  const criterion = category === "criterion";

  const [mode, setMode] = useState(record?.profile_key ? "profile" : "manual");

  const [draft, update] = useState(() => ({

    active: true, default_for_dates: true, maximum: 10, visibility: "private",

    specific_dates: false, dates: [], criteria: null, applications_open: false, anonymous: false,

    crowd_enabled: false, allow_updates: false, ...record, linkText: (record?.links || []).join("\n"),

    pin: "", revoke: false

  }));

  const set = (name, value) => update(prev => ({ ...prev, [name]: value }));

  const input = (name, label, props = {}) => <Text {...{ draft, set, name, label }} {...props} />;

  const toggle = (name, label, hint) => <Toggle label={label} value={draft[name]} set={v => set(name, v)} hint={hint} />;

  const endpoint = competition ? "/owner" + (isNew ? "" : "/" + c.id) :

    "/owner/" + c.id + "/" + (isPerson ? "people" : date ? "dates" : "criteria") + (isNew ? "" : "/" + record.id);

  async function submit() {

    let payload;

    const pick = keys => Object.fromEntries(keys.filter(k => draft[k] !== undefined).map(k => [k, draft[k]]));

    if (competition) payload = pick(["title","image","description","active","applications_open","contest_code","crowd_code",

      "crowd_enabled","allow_updates","anonymous", ...(isNew ? ["day"] : [])]);

    if (date) payload = pick(["day","title","description","active","visibility","criteria"]);

    if (criterion) payload = pick(["title","description","active","default_for_dates","maximum"]);

    if (isPerson) {

      payload = { kind: category, ...pick(["specific_dates","dates","private_notes"]) };

      if (mode === "profile" && isNew) {

        if (!draft.profile_key) throw new Error("Select an Encorbit profile.");

        payload.profile_key = draft.profile_key;

      }

      if (mode === "manual") Object.assign(payload, pick(["name","bio","image"]));

      if (category === "judge") {

        payload.links = draft.linkText.split("\n").map(x => x.trim()).filter(Boolean);

        if (draft.revoke) payload.pin = null;

        else if (draft.pin) payload.pin = draft.pin;

      }

    }

    const result = await api(endpoint, { jwt: token, method: isNew ? "POST" : "PATCH", body: payload });

    saved(result);

  }

  const title = competition && isNew ? "Create competition" : competition && !isNew ? "Competition settings" : (isNew ? "Add " : "Edit ") + category;

  return <Dialog title={title} close={close}><form onSubmit={e => {e.preventDefault(); action.run(submit);}}>

    {(competition || criterion) && input("title", "Title", { required: true, maxLength: 180 })}

    {(date || (competition && isNew)) && input("day", isNew && competition ? "First competition date" : "Date", { type: "date", required: true })}

    {date && input("title", "Round name")}

    {(competition || date || criterion) && input("description", "Description", { multiline: true })}

    {competition && input("image", "Competition image URL", { type: "url" })}

    {competition && <details open={isNew ? undefined : true}><summary>Registration, voting and judging settings</summary>{toggle("applications_open","Open applications")}{input("contest_code","Contest code (optional)")}

      {toggle("crowd_enabled","Open crowd voting")}{input("crowd_code","Crowd code", { required: draft.crowd_enabled })}

      {toggle("anonymous","Anonymous judging","Show a separate set of judge labels on each date. You can still review the names.")}

      {toggle("allow_updates","Allow judges to update submitted ballots")}</details>}

    {criterion && <>{input("maximum","Maximum points", { type:"number", min:"0.01", max:"9999999", step:"0.01", required:true })}

      {toggle("default_for_dates","Include on the default scorecard")}</>}

    {(competition || criterion || date) && toggle("active","Active")}

    {date && <><Field label="Release results to"><select value={draft.visibility} onChange={e => set("visibility",e.target.value)}>

      <option value="private">Owner only</option><option value="contestants">Registered contestants on this date</option>

      <option value="public">Everyone</option></select></Field>

      {record?.fixed ? <p>Scoring has started. This date uses its saved scorecard.</p> : <>

        <Toggle label="Use a date-specific scorecard" value={draft.criteria !== null}

          set={on => set("criteria", on ? c.criteria.filter(k => k.active && k.default_for_dates).map(k => k.id) : null)} />

        {draft.criteria !== null && <Choices label="Criteria for this date" items={c.criteria.filter(k => k.active || draft.criteria.includes(k.id))}

          chosen={draft.criteria} change={v => set("criteria",v)} />}</>}</>}

    {isPerson && <>{isNew && <Field label="Registration method"><select value={mode} onChange={e => setMode(e.target.value)}>

      <option value="manual">Enter manually</option><option value="profile">Link an Encorbit profile</option></select></Field>}

      {mode === "profile" ? (isNew ? <Directory select={v => set("profile_key",v)} selected={draft.profile_key} /> :

        <p>{record.name} · {record.profile_key}</p>) : <>{input("name","Name", { required: true })}{input("image","Image URL",{type:"url"})}

        {input("bio","Bio or description",{multiline:true})}</>}

      {input("private_notes","Owner’s private notes",{multiline:true})}

      {category === "judge" && <>{input("linkText","External links (one URL per line)",{multiline:true})}

        {record?.login_handle && <p>Assigned login <b>{record.login_handle}</b> · PIN {record.pin_enabled ? "enabled" : "revoked"}</p>}

        {input("pin", isNew ? "Assign PIN" : "New PIN (leave blank to keep current access)",{type:"password", autoComplete:"new-password",

          inputMode:"numeric", pattern:"[0-9]{6,12}", maxLength:12, placeholder:"6–12 digits", disabled:draft.revoke})}

        {!isNew && toggle("revoke","Revoke PIN and active judge sessions")}</>}

      {toggle("specific_dates","Assign to specific dates","Leave off to include this person on every date.")}

      {draft.specific_dates && <Choices label="Assigned dates" chosen={draft.dates} change={v => set("dates",v)}

        items={c.dates.map(d => ({id:d.id, label:<>{d.title} <CalendarDate value={d.day}/></>}))} />}</>}

    <Status>{action.message}</Status><div className="ecmo-actions"><button type="button" className="ecmo-secondary" onClick={close}>Cancel</button>

      <button disabled={action.busy}>{action.busy ? "Saving…" : "Save"}</button></div></form></Dialog>;

}



function Results({ c, audience = "public", refreshCompetition }) {

  const { token } = useServices();

  const jwt = audience === "public" ? null : token;

  const prefix = audience === "owner" ? "/owner/" + c.id : "/" + c.id + (audience === "contestant" ? "/contestant" : "");

  const access = useLoad(audience === "contestant" ? prefix + "/results" : null, jwt);

  const available = audience === "contestant" ? (access.data?.dates || []) : c.dates;

  const dates = available.filter(d => audience === "owner" || d.visibility === "public" ||

    (audience === "contestant" && d.visibility === "contestants"));

  const [selection, setCurrent] = useState("");

  const current = selection === "all" || dates.some(d => String(d.id) === selection) ? selection : String(dates[0]?.id || "all");

  const path = prefix + "/results" + (current === "all" ? "" : "/" + current);

  const state = useLoad(dates.length ? path : null, jwt);

  const result = state.data;

  if (audience === "contestant" && !access.data) return <Wait state={access} />;

  return <section className="ecmo-panel"><div className="ecmo-row"><h2>Results</h2><button className="ecmo-text" onClick={() => {refreshCompetition?.();access.reload();state.reload();}}>Refresh results</button></div>{dates.length === 0 ?

    <p>Results haven’t been released.</p> : <>

    <DateMenu dates={dates} value={current} set={setCurrent} overall />

    {!result ? <Wait state={state} /> : <>

      {result.provisional && <Status>Scoring is in progress. Rankings are provisional.</Status>}

      {current !== "all" && <div className="ecmo-winners"><div><small>Official judges’ winner</small><strong>{result.official_winners.join(" · ") || "Awaiting scores"}</strong></div>

        <div><small>Crowd favorite</small><strong>{result.crowd_favorites.join(" · ") || "No votes yet"}</strong></div></div>}

      {current === "all" && <p>Each scored date counts equally toward the competition percentage.</p>}

      <div className="ecmo-scroll"><table><thead><tr><th>Rank</th><th>Contestant</th><th>Official score</th>

        <th>{current === "all" ? "Dates scored" : "Ballots"}</th><th>Crowd votes</th></tr></thead><tbody>

        {result.contestants.map(p => <tr key={p.id}><td>{p.rank ?? "—"}</td><td>{p.name}</td><td>{p.percent == null ? "—" : p.percent + "%"}</td>

          <td>{current === "all" ? p.scored_dates + "/" + p.eligible_dates : p.received + "/" + p.expected}</td><td>{p.votes}</td></tr>)}</tbody></table></div>

      {!result.contestants.length && <p>No contestants for these dates.</p>}

      {current !== "all" && result.contestants.filter(p => p.ballots.length).map(p => <details key={p.id}><summary>{p.name} · Score breakdown</summary>

        <p>Total points {p.total} · Average per judge {p.average}</p>

        {p.ballots.map((b, i) => <article key={i} className="ecmo-ballot"><h3>{b.judge}{audience === "owner" && c.anonymous ? " · " + b.alias : ""}</h3>

          {b.judge_profile && (b.judge_profile.bio || b.judge_profile.image || b.judge_profile.links.length > 0) &&

            <div className="ecmo-person">{b.judge_profile.image && <img src={b.judge_profile.image} alt="" />}

              <div>{b.judge_profile.bio}{b.judge_profile.links.map((url, n) => <a key={n} href={url} target="_blank" rel="noopener noreferrer"> Judge link {n + 1}</a>)}</div></div>}

          <ul>{result.criteria.map(k => <li key={k.id}>{k.title} <b>{b.scores[k.id]} / {k.maximum}</b></li>)}</ul>

          {b.feedback && <p>{b.feedback}</p>}{b.private_notes && <p><b>Private notes</b> {b.private_notes}</p>}</article>)}</details>)}

      {result.voting_activity && <details><summary>Crowd voting activity</summary>

        {result.voting_activity.length === 0 && <p>No votes on this date.</p>}

        {result.voting_activity.map((v, i) => <p key={i}>{v.contestant} · {new Date(v.at).toLocaleString()}</p>)}</details>}

      {result.progress && <details><summary>Judge submission progress</summary>{result.progress.map(p =>

        <p key={p.judge_id}>{p.name} · {p.received} of {p.expected} ballots</p>)}</details>}

    </>}</>}</section>;

}



function OwnerList({ open }) {

  const { token, mount } = useServices();

  const state = useLoad(token ? "/owner" : null, token);

  const [create, setCreate] = useState(false);



  return <><header className="ecmo-heading"><h1>Your competitions</h1>

    {token && state.data && <button onClick={() => setCreate(true)}>Create competition</button>}</header>

    {!token ? <LoginMessage /> : !state.data ? <Wait state={state} /> : <div className="ecmo-grid">

      {state.data.map(c => <button className="ecmo-card" key={c.id} onClick={() => open(c.id)}>

        {c.image && <img className="ecmo-card-image" src={c.image} alt="" />}<small>{c.active ? "Active" : "Inactive"}</small><h2>{c.title}</h2>

        <span>Manage competition →</span></button>)}

      {!state.data.length && <p>You haven’t created a competition yet.</p>}</div>}

    {create && <Editor category="competition" close={() => setCreate(false)} saved={v => open(v.id)} />}</>;

}



function Owner({ cid, back }) {

  const { token, api, mount } = useServices();

  const state = useLoad(token ? "/owner/" + cid : null, token);

  const [tab, setTab] = useState("Overview");

  const [search,setSearch] = useState("");

  const [editor,setEditor] = useState(null);

  const [removing,setRemoving] = useState(null);

  const action = useAction();

  if (!token) return <LoginMessage />;

  if (!state.data) return <Wait state={state} />;

  const c = state.data;

  const personTab = tab === "Judges" || tab === "Contestants";

  const category = tab === "Judges" ? "judge" : tab === "Contestants" ? "contestant" : tab === "Criteria" ? "criterion" : "date";

  const records = personTab ? c.people.filter(p => p.kind === category) : tab === "Criteria" ? c.criteria : c.dates;

  function edit(category, record) { setEditor({category,record}); }

  async function remove() {

    const segment = personTab ? "people" : "dates";

    await api("/owner/" + cid + "/" + segment + "/" + removing.id, { method:"DELETE", jwt:token });

    setRemoving(null); state.reload();

  }

  return <><button type="button" className="ecmo-text ecmo-back" onClick={back}>← Your competitions</button><Cover c={c} />

    <label className="ecmo-mobile-menu">Manage section<select value={tab} onChange={e => {setTab(e.target.value); setSearch("");}}>{sections.map(section => <option key={section}>{section}</option>)}</select></label>

    <nav className="ecmo-tabs" aria-label="Competition management">{sections.map(t =>

      <button key={t} aria-current={tab === t ? "page" : undefined} onClick={() => {setTab(t);setSearch("");}}>{t}</button>)}</nav>

    {tab === "Overview" ? <section className="ecmo-panel"><div className="ecmo-row"><h2>Competition settings</h2>

      <button className="ecmo-secondary" onClick={() => edit("competition",c)}>Edit settings</button></div>

      <dl>{[["Competition",c.active ? "Active":"Inactive"],["Anonymous judging",c.anonymous?"On":"Off"],

        ["Applications",c.applications_open?"Open":"Closed"],["Contest code",c.contest_code || "Open link"],

        ["Crowd voting",c.crowd_enabled?"Open":"Closed"],["Crowd code",c.crowd_code || "None"],

        ["Ballot updates",c.allow_updates?"Allowed":"Locked after submission"]].map(([k,v]) =>

        <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>

      <div className="ecmo-actions"><NavButton to={mount + "/" + cid}>Competition page</NavButton>

        <NavButton secondary to={mount + "/" + cid + "/judge"}>Judge sign-in page</NavButton></div></section>

    : tab === "Results" ? <Results c={c} refreshCompetition={state.reload} audience="owner" />

    : tab === "Crowd voting" ? <><section className="ecmo-panel"><div className="ecmo-row"><h2>Crowd voting</h2>

      <button className="ecmo-secondary" onClick={() => edit("competition",c)}>Voting settings</button></div>

      <p>{c.crowd_enabled ? "Voting is open." : "Voting is closed."} {c.crowd_code && <>Crowd code <b>{c.crowd_code}</b>.</>}</p>

      <NavButton to={mount + "/" + cid + "/crowd"} secondary>Audience voting page</NavButton></section><Results c={c} refreshCompetition={state.reload} audience="owner" /></>

    : <section className="ecmo-panel"><div className="ecmo-row"><h2>{tab}</h2><button onClick={() => edit(category,null)}>Add {category}</button></div>

      {!records.length && <p>No {tab.toLowerCase()} added yet.</p>}

      {personTab && records.length > 5 && <Field label={"Search " + tab.toLowerCase()}><input type="search" value={search} onChange={e => setSearch(e.target.value)}/></Field>}

      {personTab && search && records.length > 5 && !records.some(p => p.name.toLowerCase().includes(search.toLowerCase())) && <Status>No matching names.</Status>}

      {records.filter(item => !personTab || records.length <= 5 || item.name.toLowerCase().includes(search.toLowerCase())).map(item => <div className="ecmo-record" key={item.id}><div>{personTab ? <><PersonName p={item} />

        <small>{item.specific_dates ? item.dates.length + " selected date(s)" : "All dates"}{item.profile_key && " · " + item.profile_key}</small>

        {item.kind === "judge" && <small>Assigned login {item.login_handle} · PIN {item.pin_enabled ? "enabled" : "revoked"}</small>}</>

        : tab === "Dates" ? <><strong>{item.title || "Competition date"}</strong><small><CalendarDate value={item.day} /> · {item.visibility} results · {item.active?"Active":"Inactive"}</small></>

        : <><strong>{item.title}</strong><small>{item.maximum} points · {item.active?"Active":"Inactive"} · {item.default_for_dates?"Default scorecard":"Selected dates"}</small></>}

        </div><div className="ecmo-actions"><button className="ecmo-secondary" onClick={() => edit(category,item)}>Edit</button>

          {tab !== "Criteria" && <button className="ecmo-text" onClick={() => {action.setMessage("");setRemoving(item);}}>Remove</button>}</div></div>)}</section>}

    {editor && <Editor {...editor} c={c} close={() => setEditor(null)} saved={() => {setEditor(null);state.reload();}} />}

    {removing && <Dialog title={"Remove " + (removing.name || removing.title || "date") + "?"} close={() => setRemoving(null)}>

      <Status>{action.message}</Status><div className="ecmo-actions"><button className="ecmo-secondary" onClick={() => setRemoving(null)}>Cancel</button>

        <button disabled={action.busy} onClick={() => action.run(remove)}>Remove</button></div></Dialog>}</>;

}



const styles = `.ecm { --ecmo-ink:#181923; --ecmo-muted:#555464; --ecmo-gold:#f2d196; --ecmo-line:#ded9ce; min-height:100vh; color:var(--ecmo-ink); background:#f7f5f0; font-family:"DM Sans",system-ui,sans-serif; line-height:1.5; }

.ecm *, .ecm *::before, .ecm *::after { box-sizing:border-box; }

.ecmo-shell { width:min(1080px,100%); margin:auto; padding:0 clamp(16px,4vw,52px) 72px; }

.ecmo-brandbar { padding:18px 0; border-bottom:1px solid var(--ecmo-line); margin-bottom:24px; }

.ecm .ecmo-brandbar a { font:700 1.35rem Georgia,serif; color:#292338; letter-spacing:-.035em; text-decoration:none; }

.ecmo-brandbar span { color:#78561a; margin-left:3px; font-style:italic; }

.ecm h1,.ecm h2,.ecm h3 { margin:0; line-height:1.16; color:inherit; }

.ecm h1,.ecm h2 { font-family:"DM Serif Text",Georgia,serif; font-weight:500; }

.ecm h1 { font-size:clamp(2.25rem,6vw,4rem); letter-spacing:-.045em; }

.ecm h2 { font-size:clamp(1.55rem,3.5vw,2.25rem); letter-spacing:-.035em; }

.ecm h3 { font-size:1.1rem; }

.ecm p { margin:10px 0 16px; white-space:pre-line; }

.ecm a { color:#634821; }

.ecm small { display:block; color:var(--ecmo-muted); font-size:.86rem; }

.ecm .ecmo-cover { isolation:isolate; position:relative; overflow:hidden; padding:clamp(28px,5vw,64px); color:#fff9ed; background:radial-gradient(ellipse at 88% 110%,#54405b,transparent 55%),#202030; border-radius:18px; margin:14px 0 20px; }

.ecmo-cover p { margin:10px 0 0; max-width:65ch; color:#eee4d6; }

.ecmo-cover .ecmo-cover-image { position:absolute; inset:0; z-index:-1; width:100%; height:100%; object-fit:cover; opacity:.22; }

.ecmo-heading,.ecmo-row,.ecmo-record,.ecmo-toolbar,.ecmo-actions { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }

.ecmo-heading,.ecmo-row,.ecmo-record { justify-content:space-between; }

.ecmo-heading { margin:26px 0; }.ecmo-actions { margin:14px 0 0; }

.ecmo-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr)); gap:16px; align-items:start; }

.ecmo-panel,.ecmo-card { background:white; border:1px solid var(--ecmo-line); border-radius:14px; padding:clamp(18px,3vw,32px); margin:16px 0; min-width:0; }

.ecmo-card { display:block; text-decoration:none; }.ecmo-card h2 { margin:10px 0; }.ecmo-card-image { width:100%; height:135px; object-fit:cover; border-radius:8px; }

.ecmo-narrow { max-width:660px; margin-inline:auto; }

.ecm button,.ecm .ecmo-button { appearance:none; width:auto; font-family:inherit; font-weight:600; font-size:.94rem; line-height:1.25; border:1px solid transparent; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; min-height:44px; padding:10px 17px; color:#261d11; background:var(--ecmo-gold); border-radius:8px; text-decoration:none; }

.ecm button:hover:not(:disabled),.ecm .ecmo-button:hover { filter:brightness(.95); }

.ecm button:disabled { opacity:.55; cursor:default; }

.ecm .ecmo-secondary { background:#fcfaf6; color:#322a24; border-color:#c9bfaf; }

.ecm .ecmo-text,.ecm .ecmo-plain { background:transparent; color:#614423; text-decoration:underline; }

.ecm .ecmo-plain { text-decoration:none; font-size:1.6rem; }

.ecm :focus-visible { outline:3px solid #98631b; outline-offset:3px; }

.ecmo-tabs { display:flex; gap:4px; overflow-x:auto; padding:4px 2px; border-bottom:1px solid var(--ecmo-line); }

.ecmo-tabs button { white-space:nowrap; background:transparent; color:#4a4754; border-radius:7px 7px 0 0; }

.ecmo-tabs button[aria-current] { color:#30253d; background:#e9e4ed; border-bottom-color:#735773; }

.ecmo-field,.ecm fieldset { display:block; margin:14px 0; }.ecmo-field>span,.ecm legend { font-weight:650; }

.ecm input:not([type=checkbox]):not([type=radio]),.ecm textarea,.ecm select { display:block; width:100%; min-height:44px; background:#fff; color:#24242d; border:1px solid #aaa6a1; border-radius:7px; padding:9px 11px; font:inherit; margin-top:5px; }

.ecm textarea { min-height:76px; resize:vertical; }.ecm input[type=checkbox],.ecm input[type=radio] { width:19px; height:19px; accent-color:#55425b; flex:none; }

.ecm fieldset { border:1px solid var(--ecmo-line); border-radius:8px; padding:10px 14px; min-width:0; }.ecm legend { padding:0 5px; }

.ecmo-toggle,.ecmo-select-person { display:flex; align-items:center; gap:10px; min-height:44px; margin:4px 0; cursor:pointer; }

.ecmo-record { border-top:1px solid var(--ecmo-line); padding:15px 0; }.ecmo-record:first-of-type { margin-top:14px; }.ecmo-record .ecmo-actions { margin:0; }

.ecmo-notice { background:#f1edef; border-left:3px solid #836582; border-radius:4px; padding:10px 14px; color:#352a38; }

.ecm dl { display:grid; grid-template-columns:minmax(7.5rem,1fr) 2fr; gap:8px 12px; }.ecm dt { color:var(--ecmo-muted); }.ecm dd { margin:0; font-weight:600; }

.ecmo-dialog { width:min(550px,calc(100vw - 24px)); max-height:88vh; overflow:auto; border:1px solid #cfc6b8; border-radius:16px; padding:24px; color:var(--ecmo-ink); background:white; }

.ecmo-dialog::backdrop { background:rgb(21 19 30 / 56%); }

.ecmo-public-nav { margin:12px 0 20px; }.ecmo-person { display:flex; align-items:center; gap:10px; }.ecmo-person img,.ecmo-avatar { width:44px; height:44px; object-fit:cover; border-radius:50%; }

.ecmo-winners { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr)); gap:12px; margin:14px 0; }.ecmo-winners>div { background:#f4efe5; border-radius:8px; padding:16px; }.ecmo-winners strong { display:block; font-size:1.24rem; }

.ecmo-scroll { overflow:auto; }.ecm table { width:100%; border-collapse:collapse; font-variant-numeric:tabular-nums; }.ecm th,.ecm td { text-align:left; padding:10px 8px; border-bottom:1px solid var(--ecmo-line); }.ecm th { color:#514958; font-size:.9rem; }

.ecm details { margin-top:15px; }.ecm summary { cursor:pointer; font-weight:650; padding:8px 0; }.ecmo-ballot { padding:16px 0; border-top:1px solid var(--ecmo-line); }.ecmo-ballot li { margin:5px 0; }.ecmo-ballot li b { margin-left:8px; }

.ecm .ecmo-back { display:inline-block; margin:0 0 2px; }.ecm strong,.ecm h1,.ecm h2,.ecm h3,.ecm p,.ecm dd { overflow-wrap:anywhere; }

@media(max-width:580px) { .ecmo-shell { padding-inline:14px; }.ecmo-tabs button { padding-inline:12px; }.ecmo-panel { padding:17px; }.ecmo-dialog { padding:18px; }.ecmo-row { align-items:flex-start; }.ecmo-toolbar { align-items:flex-end; }.ecmo-toolbar .ecmo-field { flex:1; }.ecm .ecmo-actions { gap:7px; } }



.ecm { min-height:0; border-radius:14px; } .ecm .ecmo-shell { padding:clamp(12px,2.5vw,28px); }

.ecm button.ecmo-card { display:block; text-align:left; width:100%; background:white; padding:18px; border:1px solid var(--ecmo-line); }

.ecm .ecmo-cover { padding:clamp(16px,3vw,32px); }

.ecm .ecmo-heading { margin:0 0 12px; } .ecm .ecmo-heading h1,.ecm .ecmo-cover h1 { font-size:clamp(1.65rem,4vw,2.75rem); }

.ecm .ecmo-record { gap:8px; } .ecm .ecmo-tabs { scrollbar-width:thin; } .ecm input,.ecm select,.ecm textarea { max-width:100%; }

.ecmo-mobile-menu { display:none; }

@media(max-width:600px) { .ecm .ecmo-tabs { display:none; } .ecmo-mobile-menu { display:block; font-weight:600; } .ecm .ecmo-panel { margin:10px 0; } .ecm .ecmo-toolbar { align-items:stretch; } .ecm .ecmo-dialog form>.ecmo-actions { position:sticky; bottom:-18px; background:white; padding:10px 0; justify-content:flex-end; } }`;
