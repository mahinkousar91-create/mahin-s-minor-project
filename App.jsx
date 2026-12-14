import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabaseClient.js";
import MunicipalDashboard from "./MunicipalDashboard.jsx";
import {
  MAX_HISTORY, callFunction, extensionFor, fileToBase64, formatDate,
  shortId, uuid, validateImage
} from "./api.js";

import {
  Leaf, LayoutDashboard, ScanLine, BookOpen, MapPin, ClipboardList,
  Recycle, Gift, BarChart3, MessageCircle, Settings, Bell, Search,
  Menu, X, ArrowUpRight, ArrowRight, UploadCloud, CheckCircle2,
  Clock3, MapPinned, Truck, Users, TrendingUp, ShieldCheck, Sparkles,
  Image as ImageIcon, ChevronRight, CircleHelp, LogOut, UserRound,
  FileText, LocateFixed, Send, Plus, RefreshCw, AlertTriangle, Loader2
} from "lucide-react";

const navGroups = [
  {
    title: "WORKSPACE",
    items: [
      ["Overview", LayoutDashboard],
      ["AI Waste Scanner", ScanLine],
      ["Segregation Guide", BookOpen],
      ["Report Waste", ClipboardList],
      ["Collection Requests", Truck]
    ]
  },
  {
    title: "DISCOVER",
    items: [
      ["Recycling Centres", MapPin],
      ["Partner Network", Recycle],
      ["Rewards & Coupons", Gift]
    ]
  },
  {
    title: "INSIGHTS",
    items: [
      ["Sustainability", BarChart3],
      ["Eco Assistant", MessageCircle]
    ]
  }
];

const categories = [
  {name:"Plastic", color:"#d9f2e5", icon:"♻️", tip:"Rinse containers and place them in dry recyclable waste."},
  {name:"Paper", color:"#fff0d8", icon:"📄", tip:"Keep paper clean and dry. Flatten cardboard boxes."},
  {name:"Glass", color:"#e4edff", icon:"🍾", tip:"Separate glass bottles and handle broken glass carefully."},
  {name:"Metal", color:"#e9e8f4", icon:"🥫", tip:"Empty and rinse cans before recycling."},
  {name:"Organic", color:"#e6f3d9", icon:"🍂", tip:"Compost food scraps and garden waste where possible."},
  {name:"E-Waste", color:"#fce5e5", icon:"🔌", tip:"Never put electronics in household bins; use an authorised collection point."},
  {name:"Hazardous", color:"#ffe8d7", icon:"⚠️", tip:"Keep batteries, chemicals and medical waste separate."}
];

const ISSUE_TYPES = [
  "Garbage pile",
  "Overflowing community bin",
  "Illegal dumping",
  "Plastic waste",
  "Other waste issue"
];

const centres = [
  {name:"CleanLoop Recycling Hub", area:"Vijay Nagar, Indore", accepts:"Plastic · Paper · Metal", distance:"1.8 km"},
  {name:"Green Earth E-Waste Point", area:"AB Road, Indore", accepts:"E-Waste · Batteries", distance:"3.2 km"},
  {name:"Narmada Material Recovery Centre", area:"Palasia, Indore", accepts:"Glass · Plastic · Paper", distance:"4.6 km"}
];

const GREETING = "Hi! I’m Eco Assistant. Ask me how to sort or dispose of a waste item.";

// Shared across React StrictMode's double-invoked effects so we never create
// two anonymous users on first load.
let sessionPromise = null;
function ensureCitizenSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) return session.user;
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      return data.user;
    })().catch(err => { sessionPromise = null; throw err; });
  }
  return sessionPromise;
}

function App() {
  const [active, setActive] = useState("Overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [role, setRole] = useState("Citizen");
  const [notice, setNotice] = useState(null);
  const noticeTimer = useRef(null);

  const [user, setUser] = useState(null);
  const [authError, setAuthError] = useState("");

  const [reports, setReports] = useState([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reportText, setReportText] = useState("");
  const [reportArea, setReportArea] = useState("");
  const [reportType, setReportType] = useState(ISSUE_TYPES[0]);
  const [reportImage, setReportImage] = useState(null);
  const [fileKey, setFileKey] = useState(0);

  const [chat, setChat] = useState([{from:"bot", text:GREETING, greeting:true}]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatStatus, setChatStatus] = useState("ready");
  const [search, setSearch] = useState("");

  const pageTitle = active;

  const notify = useCallback((msg, kind = "success") => {
    window.clearTimeout(noticeTimer.current);
    setNotice({ msg, kind });
    noticeTimer.current = window.setTimeout(() => setNotice(null), kind === "error" ? 5000 : 3500);
  }, []);

  // ---- Citizen identity: persistent anonymous Supabase session -------------
  useEffect(() => {
    let alive = true;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive && session?.user) setUser(session.user);
    });
    ensureCitizenSession()
      .then(u => { if (alive) { setUser(u); setAuthError(""); } })
      .catch(err => {
        if (alive) setAuthError(
          /anonymous/i.test(err.message || "")
            ? "Anonymous sign-ins are disabled in Supabase. Enable them under Authentication → Sign In / Providers."
            : (err.message || "Could not start a secure session.")
        );
      });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  // ---- Citizen reports: only rows owned by this session (also enforced by RLS)
  const loadReports = useCallback(async (silent = false) => {
    if (!user) return;
    if (!silent) setReportsLoading(true);
    const { data, error } = await supabase
      .from("waste_reports")
      .select("id, category, description, location, status, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      setReportsError(error.message);
    } else {
      setReportsError("");
      setReports((data || []).map(r => ({
        id: r.id,
        ref: shortId(r.id),
        category: r.category,
        type: r.description,
        area: r.location,
        date: formatDate(r.created_at),
        status: r.status
      })));
    }
    setReportsLoading(false);
  }, [user]);

  // Keep statuses in sync: initial load + realtime + refetch on focus + slow poll
  useEffect(() => {
    if (!user) return undefined;
    loadReports();

    const channel = supabase
      .channel(`my-reports-${user.id}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "waste_reports", filter: `user_id=eq.${user.id}` },
        () => loadReports(true))
      .subscribe();

    const refresh = () => { if (document.visibilityState === "visible") loadReports(true); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60_000);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, [user, loadReports]);

  function chooseReportImage(file) {
    if (!file) return setReportImage(null);
    const problem = validateImage(file);
    if (problem) {
      setReportImage(null);
      setFileKey(k => k + 1);
      return notify(problem, "error");
    }
    setReportImage(file);
  }

  async function addReport(e) {
    e.preventDefault();
    if (submitting) return;

    const description = reportText.trim();
    const location = reportArea.trim();

    if (description.length < 3 || location.length < 2) {
      return notify("Please add a description and location.", "error");
    }
    if (!user) {
      return notify("Still starting your secure session — please try again in a moment.", "error");
    }
    if (reportImage) {
      const problem = validateImage(reportImage);
      if (problem) return notify(problem, "error");
    }

    setSubmitting(true);
    let uploadedPath = null;

    try {
      const id = uuid();

      if (reportImage) {
        // Private bucket; path is "<user id>/<report id>.<ext>" (extension comes from the
        // verified MIME type, never from the user-supplied filename).
        const path = `${user.id}/${id}.${extensionFor(reportImage.type)}`;
        const { error: uploadError } = await supabase.storage
          .from("waste-images")
          .upload(path, reportImage, { contentType: reportImage.type, upsert: false });
        if (uploadError) throw uploadError;
        uploadedPath = path;
      }

      const { error } = await supabase.from("waste_reports").insert({
        id,
        user_id: user.id,
        category: reportType,
        description,
        location,
        image_url: uploadedPath, // storage object path, not a public URL
        status: "Pending"
      });
      if (error) throw error;

      setReportText("");
      setReportArea("");
      setReportType(ISSUE_TYPES[0]);
      setReportImage(null);
      setFileKey(k => k + 1); // clears the native file input
      await loadReports(true);
      setActive("Collection Requests");
      notify("Your waste report was submitted successfully!");
    } catch (error) {
      console.error("Report submission error:", error);
      if (uploadedPath) {
        // don't leave an orphaned image behind if the DB insert failed
        await supabase.storage.from("waste-images").remove([uploadedPath]).catch(() => {});
      }
      notify(error.message || "Report submission failed. Please try again.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function sendChat(e) {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || chatBusy) return;

    // last 10 real messages, excluding the static greeting and local error bubbles
    const history = chat
      .filter(m => !m.greeting && !m.error)
      .slice(-MAX_HISTORY)
      .map(m => ({ role: m.from === "user" ? "user" : "assistant", text: m.text }));

    setChat(c => [...c, { from: "user", text: q }]);
    setChatInput("");
    setChatBusy(true);
    setChatStatus("thinking");

    try {
      const data = await callFunction(supabase, "eco-chat", { message: q, history });
      const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
      if (!reply) throw new Error("The assistant returned an empty answer. Please try again.");
      setChat(c => [...c, { from: "bot", text: reply }]);
      setChatStatus("ready");
    } catch (err) {
      setChat(c => [...c, { from: "bot", text: err.message || "Something went wrong.", error: true }]);
      setChatStatus("error");
    } finally {
      setChatBusy(false);
    }
  }

  const filteredCentres = useMemo(
    () => centres.filter(c =>
      `${c.name} ${c.area} ${c.accepts}`
        .toLowerCase()
        .includes(search.toLowerCase())
    ),
    [search]
  );

  return (
    <div className="app-shell">

      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>

        <div className="brand">
          <div className="brand-mark"><Leaf size={22}/></div>
          <div>
            <b>EcoSort <span>AI</span></b>
            <small>SMART WASTE MANAGEMENT</small>
          </div>
          <button className="mobile-close" onClick={() => setMobileOpen(false)}>
            <X/>
          </button>
        </div>

        <div className="workspace-pill">
          <span className="online-dot"/>
          Citizen workspace
          <ChevronRight size={14}/>
        </div>

        {navGroups.map(group => (
          <div className="nav-group" key={group.title}>
            <p>{group.title}</p>

            {group.items.map(([label, Icon]) => (
              <button
                key={label}
                className={`nav-item ${active === label ? "active" : ""}`}
                onClick={() => {
                  setActive(label);
                  setMobileOpen(false);
                }}
              >
                <Icon size={18}/>
                <span>{label}</span>
                {label === "Report Waste" && <i className="nav-new"/>}
              </button>
            ))}
          </div>
        ))}

        {/* MUNICIPAL OFFICER PORTAL */}
        <div className="nav-group">
          <p>ADMINISTRATION</p>

          <button
            className={`nav-item ${active === "Municipal Dashboard" ? "active" : ""}`}
            onClick={() => {
              setActive("Municipal Dashboard");
              setMobileOpen(false);
            }}
          >
            <LayoutDashboard size={18}/>
            <span>Municipal Officer Portal</span>
          </button>
        </div>

        <div className="sidebar-bottom">

          <div className="impact-mini">
            <div className="impact-icon"><Leaf size={17}/></div>
            <div>
              <b>Small actions, big impact.</b>
              <span>Every sorted item counts.</span>
            </div>
          </div>

          <button className="nav-item" onClick={() => setActive("Settings")}>
            <Settings size={18}/>Settings
          </button>

          <button
            className="nav-item"
            onClick={() => notify("Need help? Use the Eco Assistant or contact your municipal office.", "info")}
          >
            <CircleHelp size={18}/>Help & support
          </button>

        </div>

        <div className="profile-mini">
          <div className="avatar">GC</div>
          <div>
            <b>Guest Citizen</b>
            <span>Private anonymous session</span>
          </div>
          <button onClick={() => notify("Accounts with email login are planned for a future release.", "info")}>
            <LogOut size={17}/>
          </button>
        </div>

      </aside>

      <main className="main-area">

        <header className="topbar">

          <button className="mobile-menu" onClick={() => setMobileOpen(true)}>
            <Menu/>
          </button>

          <div className="crumb">
            EcoSort AI <span>/</span> <b>{pageTitle}</b>
          </div>

          <div className="top-actions">

            <div className="role-select">
              <span>View as</span>
              <select
                value={role}
                onChange={e => setRole(e.target.value)}
              >
                <option>Citizen</option>
                <option>Municipal Officer</option>
                <option>Recycling Partner</option>
              </select>
            </div>

            <button
              className="icon-button"
              onClick={() => notify("You're all caught up.", "info")}
            >
              <Bell size={18}/><i/>
            </button>

            <div className="top-avatar">GC</div>

          </div>

        </header>

        <div className="content">

          {authError && (
            <div className="preview-warning" role="alert" style={{marginTop:0,marginBottom:16}}>
              {authError}
            </div>
          )}

          {/* MUNICIPAL OFFICER DASHBOARD */}
          {active === "Municipal Dashboard" && (
            <MunicipalDashboard/>
          )}

          {active === "Overview" && (
            <Overview setActive={setActive} reports={reports} loading={reportsLoading}/>
          )}

          {active === "AI Waste Scanner" && (
            <Scanner notify={notify}/>
          )}

          {active === "Segregation Guide" && <Guide/>}

          {active === "Report Waste" && (
            <ReportForm
              reportText={reportText}
              setReportText={setReportText}
              reportArea={reportArea}
              setReportArea={setReportArea}
              reportType={reportType}
              setReportType={setReportType}
              reportImage={reportImage}
              chooseReportImage={chooseReportImage}
              fileKey={fileKey}
              submitting={submitting}
              addReport={addReport}
            />
          )}

          {active === "Collection Requests" && (
            <Requests reports={reports} loading={reportsLoading} error={reportsError} refresh={loadReports} setActive={setActive}/>
          )}

          {active === "Recycling Centres" && (
            <Centres
              search={search}
              setSearch={setSearch}
              filtered={filteredCentres}
              notify={notify}
            />
          )}

          {active === "Partner Network" && <Partners notify={notify}/>}

          {active === "Rewards & Coupons" && <Rewards notify={notify}/>}

          {active === "Sustainability" && <Sustainability/>}

          {active === "Eco Assistant" && (
            <Assistant
              chat={chat}
              chatInput={chatInput}
              setChatInput={setChatInput}
              sendChat={sendChat}
              chatBusy={chatBusy}
              chatStatus={chatStatus}
            />
          )}

          {active === "Settings" && (
            <SettingsPage role={role} setRole={setRole}/>
          )}

        </div>

        <footer className="footer">
          <span>© 2026 EcoSort AI</span>
          <span><span className="preview-dot"/> Citizen reports & officer portal connected</span>
          <span>Building cleaner communities <Leaf size={13}/></span>
        </footer>

      </main>

      {notice && (
        <div className={`toast ${notice.kind}`} role="status">
          {notice.kind === "error" ? <AlertTriangle size={18}/> : <CheckCircle2 size={18}/>}{notice.msg}
        </div>
      )}

    </div>
  );
}

function PageHeading({eyebrow,title,desc,action}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      {action}
    </div>
  );
}

function Overview({setActive,reports,loading}) {
  return (
    <>
      <div className="welcome-banner">
        <div className="welcome-copy">
          <div className="welcome-tag">
            <Sparkles size={14}/> YOUR SUSTAINABILITY JOURNEY
          </div>
          <h1>
            Make every waste choice<br/>
            <em>count for a greener tomorrow.</em>
          </h1>
          <p>Sort smarter, report responsibly, and help build a cleaner community.</p>
          <button className="btn light" onClick={() => setActive("AI Waste Scanner")}>
            Scan your waste <ArrowRight size={16}/>
          </button>
        </div>

        <div className="welcome-art">
          <div className="art-orbit orbit-one"/>
          <div className="art-orbit orbit-two"/>
          <div className="art-leaf"><Leaf size={82}/></div>
          <div className="floating-chip chip-one"><Recycle size={16}/> Reuse more</div>
          <div className="floating-chip chip-two"><SproutIcon/> Grow greener</div>
        </div>
      </div>

      <div className="section-title-row">
        <div>
          <h2>Your impact at a glance</h2>
          <p>Your reports are live; other figures are sample values for now.</p>
        </div>
        <span className="period-pill">All time <ChevronRight size={14}/></span>
      </div>

      <div className="stats-grid">
        <Stat icon={Recycle} label="Waste sorted" value="24.6 kg" delta="Sample value" color="green"/>
        <Stat icon={ClipboardList} label="Reports submitted" value={reports.length.toString().padStart(2,"0")} delta={`${reports.filter(r => r.status !== "Resolved").length} awaiting action`} color="orange"/>
        <Stat icon={Gift} label="Eco points earned" value="1,240" delta="Sample value" color="purple"/>
        <Stat icon={Leaf} label="CO₂ saved" value="8.2 kg" delta="Sample value" color="blue"/>
      </div>

      <div className="dashboard-grid">
        <div className="panel activity-panel">
          <div className="panel-head">
            <div>
              <h3>Recent waste reports</h3>
              <p>Track the status of your community reports.</p>
            </div>
            <button className="text-button" onClick={() => setActive("Collection Requests")}>
              View all <ArrowUpRight size={15}/>
            </button>
          </div>
          {loading && !reports.length
            ? <div className="empty-state">Loading your reports…</div>
            : !reports.length
              ? <div className="empty-state">No reports yet. Report a waste issue to start tracking it here.</div>
              : <ReportTable reports={reports.slice(0,3)}/>}
        </div>

        <div className="panel quick-panel">
          <div className="panel-head">
            <div>
              <h3>Quick actions</h3>
              <p>Take your next step.</p>
            </div>
          </div>

          <QuickAction icon={ScanLine} title="Identify waste" desc="Scan an item with AI" onClick={() => setActive("AI Waste Scanner")}/>
          <QuickAction icon={ClipboardList} title="Report a waste issue" desc="Notify your local team" onClick={() => setActive("Report Waste")}/>
          <QuickAction icon={MapPinned} title="Find recycling centres" desc="Explore nearby drop-off points" onClick={() => setActive("Recycling Centres")}/>
        </div>
      </div>

      <div className="bottom-tip">
        <div className="tip-icon"><Leaf/></div>
        <div>
          <b>Eco tip of the day</b>
          <p>Keep recyclables clean and dry. A quick rinse can help prevent contamination and make recycling more effective.</p>
        </div>
        <span>01 / 07</span>
      </div>
    </>
  );
}

function SproutIcon() {
  return <Leaf size={16}/>;
}

function Stat({icon:Icon,label,value,delta,color}) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${color}`}><Icon size={19}/></div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-delta"><TrendingUp size={13}/>{delta}</div>
    </div>
  );
}

function QuickAction({icon:Icon,title,desc,onClick}) {
  return (
    <button className="quick-action" onClick={onClick}>
      <div className="quick-icon"><Icon size={19}/></div>
      <div><b>{title}</b><span>{desc}</span></div>
      <ChevronRight size={17}/>
    </button>
  );
}

function ReportTable({reports}) {
  return (
    <div className="report-list">
      {reports.map(r => (
        <div className="report-row" key={r.id}>
          <div className="report-symbol"><FileText size={17}/></div>
          <div className="report-info">
            <b>{r.type}</b>
            <span>{r.ref} · {r.area}</span>
          </div>
          <div className="report-date">{r.date}</div>
          <Status status={r.status}/>
        </div>
      ))}
    </div>
  );
}

function Status({status}) {
  return (
    <span className={`status ${status.toLowerCase().replaceAll(" ","-")}`}>
      {status}
    </span>
  );
}

function Scanner({notify}) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  // Create the preview URL from the file and ALWAYS revoke it afterwards (no memory leak)
  useEffect(() => {
    if (!file) { setPreview(""); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(e) {
    const f = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file later
    if (!f) return;
    const problem = validateImage(f);
    if (problem) { setError(problem); return; }
    requestId.current += 1; // ignore any in-flight result for the previous image
    setLoading(false);
    setFile(f);
    setResult(null);
    setError("");
  }

  function clear() {
    requestId.current += 1;
    setFile(null);
    setResult(null);
    setError("");
    setLoading(false);
  }

  async function analyse() {
    if (!file || loading) return;
    const problem = validateImage(file);
    if (problem) return setError(problem);

    const myRequest = ++requestId.current;
    setLoading(true);
    setError("");
    setResult(null);

    try {
      const image = await fileToBase64(file);
      const data = await callFunction(supabase, "scan-waste", { image, mimeType: file.type });
      if (myRequest !== requestId.current) return;
      if (!data || typeof data.category !== "string") throw new Error("The scanner returned an unexpected response.");
      setResult(data);
    } catch (err) {
      if (myRequest !== requestId.current) return;
      setError(err.message || "Scan failed. Please try again.");
    } finally {
      if (myRequest === requestId.current) setLoading(false);
    }
  }

  const meta = result && categories.find(c => c.name === result.category);
  const pct = result ? Math.round((Number(result.confidence) || 0) * 100) : 0;
  const unclear = result && (!meta || pct < 60);

  return (
    <>
      <PageHeading
        eyebrow="AI-POWERED IDENTIFICATION"
        title="AI Waste Scanner"
        desc="Upload a photo to identify the material and learn how to dispose of it responsibly."
      />

      <div className="scanner-layout">
        <div className="panel scanner-panel">
          <div className="panel-head">
            <div>
              <h3>Upload waste image</h3>
              <p>Use a clear photo with one main item in focus.</p>
            </div>
            <span className="secure-label"><ShieldCheck size={14}/> Secure scan</span>
          </div>

          <label className="upload-zone">
            {preview
              ? <img src={preview} alt="Selected waste"/>
              : <>
                  <div className="upload-icon"><UploadCloud size={27}/></div>
                  <b>Drop your image here</b>
                  <span>or click to browse from your device</span>
                  <small>PNG, JPG or WEBP · Max 5 MB</small>
                </>
            }
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={choose} disabled={loading}/>
          </label>

          <div className="upload-actions">
            <button className="btn primary" disabled={!file || loading} onClick={analyse}>
              {loading ? <><Loader2 size={16} className="spin"/> Analysing…</> : <><ScanLine size={16}/> Analyse image</>}
            </button>
            <button className="btn outline" onClick={clear} disabled={loading || (!file && !error)}>Clear</button>
          </div>

          {error && (
            <div className="preview-warning" role="alert" style={{marginTop:0,marginBottom:12}}>{error}</div>
          )}

          <div className="notice-box">
            <ShieldCheck size={17}/>
            <span>
              <b>Good to know:</b> Your image is sent securely to an AI model for analysis and is not saved. AI can make mistakes — double-check batteries, chemicals and medical items with your local authority.
            </span>
          </div>
        </div>

        <div className="panel result-panel">
          <div className="panel-head">
            <div>
              <h3>Analysis result</h3>
              <p>Your waste identification will appear here.</p>
            </div>
            <div className="result-badge">AI SCAN</div>
          </div>

          {loading && (
            <div className="empty-result">
              <div className="result-empty-icon"><Loader2 size={28} className="spin"/></div>
              <h3>Analysing your image…</h3>
              <p>The AI is identifying the material. This usually takes a few seconds.</p>
            </div>
          )}

          {!loading && result && (
            <div className="scan-result">
              <div className="scan-result-top">
                <div className="category-emoji" style={{background: meta?.color || "#eef1ee"}}>{meta?.icon || "❔"}</div>
                <div className="scan-result-title">
                  <span className="eyebrow">DETECTED CATEGORY</span>
                  <h3>{result.category}</h3>
                  <small>{result.identification}</small>
                </div>
                <div className="scan-confidence"><b>{pct}%</b><span>confidence</span></div>
              </div>
              <div className="confidence-bar"><i style={{width:`${pct}%`}}/></div>

              {unclear && (
                <div className="preview-warning" style={{marginTop:12}}>
                  {meta ? "Low confidence — try a clearer, well-lit photo of a single item." : "No clear waste item was detected. Try another photo."}
                </div>
              )}

              <div className="scan-section"><b>Why this category</b><p>{result.reasoning}</p></div>
              <div className="scan-section"><b>How to dispose</b><p>{result.disposal_instructions}</p></div>
              <div className="scan-section"><b>Recycling guidance</b><p>{result.recycling_guidance}</p></div>
            </div>
          )}

          {!loading && !result && (
            <div className="empty-result">
              <div className="result-empty-icon"><ScanLine size={28}/></div>
              <h3>Ready when you are</h3>
              <p>Upload a waste image and press “Analyse image” to get its category, confidence and disposal guidance.</p>
            </div>
          )}

          <div className="result-foot">
            <span><Clock3 size={14}/> Usually a few seconds</span>
            <span><ShieldCheck size={14}/> Processed securely on the server</span>
          </div>
        </div>
      </div>

      <div className="section-title-row">
        <div>
          <h2>What can EcoSort identify?</h2>
          <p>Seven waste categories supported by the project.</p>
        </div>
      </div>

      <CategoryGrid/>
    </>
  );
}

function CategoryGrid() {
  return (
    <div className="category-grid">
      {categories.map(c => (
        <div className="category-card" key={c.name}>
          <div className="category-emoji" style={{background:c.color}}>{c.icon}</div>
          <b>{c.name}</b>
          <span>{c.tip}</span>
        </div>
      ))}
    </div>
  );
}

function Guide() {
  return (
    <>
      <PageHeading
        eyebrow="LEARN TO SORT RIGHT"
        title="Waste segregation guide"
        desc="A practical guide to keeping recyclable, organic and special waste separate."
      />

      <div className="guide-intro">
        <div>
          <span className="eyebrow">THE GOLDEN RULE</span>
          <h2>Clean. Dry. Separate.</h2>
          <p>Good segregation starts at home. Keep different materials apart to improve recovery and reduce contamination.</p>
        </div>
        <div className="guide-illustration">🌱</div>
      </div>

      <CategoryGrid/>

      <div className="panel guide-callout">
        <ShieldCheck/>
        <div>
          <b>Handle special waste with care</b>
          <p>E-waste, batteries, chemicals and medical waste should go to authorised collection channels. Do not mix them with everyday household waste.</p>
        </div>
      </div>
    </>
  );
}

function ReportForm({reportText,setReportText,reportArea,setReportArea,reportType,setReportType,reportImage,chooseReportImage,fileKey,submitting,addReport}) {
  return (
    <>
      <PageHeading
        eyebrow="HELP YOUR COMMUNITY"
        title="Report a waste issue"
        desc="Tell the local team what needs attention. Add clear details so the issue can be located."
      />

      <div className="form-layout">
        <form className="panel form-panel" onSubmit={addReport}>
          <h3>Report details</h3>
          <p className="muted">Fields marked with * are required.</p>

          <label>
            Issue type *
            <select value={reportType} onChange={e => setReportType(e.target.value)} disabled={submitting}>
              {ISSUE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>

          <label>
            Description *
            <textarea
              value={reportText}
              onChange={e => setReportText(e.target.value)}
              placeholder="e.g. Garbage pile near the community park..."
              required
              minLength={3}
              maxLength={1000}
              rows="4"
              disabled={submitting}
            />
          </label>

          <label>
            Location / area *
            <input
              value={reportArea}
              onChange={e => setReportArea(e.target.value)}
              placeholder="Street, landmark or area name"
              required
              minLength={2}
              maxLength={300}
              disabled={submitting}
            />
          </label>

          <label>
            Attach an image <span className="optional">(optional · JPG, PNG or WEBP · Max 5 MB)</span>

            <div className="file-field">
              <ImageIcon/>
              <span>{reportImage ? reportImage.name : "Choose a waste image"}</span>

              <input
                key={fileKey}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={e => chooseReportImage(e.target.files?.[0] || null)}
                disabled={submitting}
              />
            </div>

            {reportImage && (
              <button
                type="button"
                className="text-button"
                disabled={submitting}
                onClick={() => chooseReportImage(null)}
              >
                Remove image
              </button>
            )}
          </label>

          <div className="form-note">
            <ShieldCheck size={16}/>
            Your report and photo are stored securely. Only you and municipal officers can see them.
          </div>

          <button className="btn primary" type="submit" disabled={submitting}>
            {submitting
              ? <><Loader2 size={16} className="spin"/> Submitting…</>
              : <>Submit report <ArrowRight size={16}/></>}
          </button>
        </form>

        <div className="panel process-panel">
          <h3>What happens next?</h3>

          <div className="process-step">
            <div className="step-no">01</div>
            <div><b>Report received</b><span>Your issue is logged for review.</span></div>
          </div>

          <div className="process-step">
            <div className="step-no">02</div>
            <div><b>Team assigned</b><span>A municipal officer marks it In Progress.</span></div>
          </div>

          <div className="process-step">
            <div className="step-no">03</div>
            <div><b>Issue resolved</b><span>Track progress until completion.</span></div>
          </div>

          <div className="form-note">
            <ShieldCheck size={16}/>
            Reports are managed by officers through the Municipal Officer Portal.
          </div>
        </div>
      </div>
    </>
  );
}

function Requests({reports,loading,error,refresh,setActive}) {
  const pending = reports.filter(r => r.status === "Pending").length;
  const inProgress = reports.filter(r => r.status === "In Progress").length;
  const resolved = reports.filter(r => r.status === "Resolved").length;

  return (
    <>
      <PageHeading
        eyebrow="YOUR ACTIVITY"
        title="Collection requests & reports"
        desc="Follow the progress of waste issues submitted from this device."
        action={
          <button className="btn primary" onClick={() => setActive("Report Waste")}>
            New report <Plus size={16}/>
          </button>
        }
      />

      <div className="stats-grid compact">
        <Stat icon={ClipboardList} label="Total reports" value={reports.length} delta="Submitted by you" color="green"/>
        <Stat icon={Clock3} label="Pending" value={pending} delta="Waiting for an officer" color="orange"/>
        <Stat icon={Truck} label="In progress" value={inProgress} delta="Team allocated" color="purple"/>
        <Stat icon={CheckCircle2} label="Resolved" value={resolved} delta="Marked complete" color="blue"/>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>All reports</h3>
            <p>Latest updates appear at the top and refresh automatically.</p>
          </div>
          <button className="btn outline small" onClick={() => refresh()} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""}/> Refresh
          </button>
        </div>

        {error
          ? <div className="preview-warning" role="alert">Could not load your reports: {error}</div>
          : loading && !reports.length
            ? <div className="empty-state">Loading your reports…</div>
            : !reports.length
              ? (
                <div className="empty-state">
                  <b>No reports yet</b>
                  <p>When you report a waste issue, you can track its status here.</p>
                  <button className="btn primary small" onClick={() => setActive("Report Waste")}>
                    Report a waste issue <ArrowRight size={14}/>
                  </button>
                </div>
              )
              : <ReportTable reports={reports}/>}

        <div className="form-note" style={{marginTop:14}}>
          <ShieldCheck size={16}/>
          Reports are linked to this browser’s private session. Clearing your browser data will hide them from this view.
        </div>
      </div>
    </>
  );
}

function Centres({search,setSearch,filtered,notify}) {
  return (
    <>
      <PageHeading
        eyebrow="DROP OFF RESPONSIBLY"
        title="Recycling centre locator"
        desc="Explore recycling drop-off points and check which materials they accept."
      />

      <div className="locator-search">
        <Search size={18}/>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by centre, area or material..."
        />
        <button className="btn outline small" onClick={() => setSearch("")}>Clear</button>
      </div>

      <div className="locator-layout">
        <div className="centre-list">
          {filtered.map(c => (
            <div className="panel centre-card" key={c.name}>
              <div className="centre-icon"><Recycle/></div>

              <div className="centre-content">
                <b>{c.name}</b>
                <span><MapPin size={13}/>{c.area}</span>
                <small>Accepts: {c.accepts}</small>

                <div className="centre-bottom">
                  <span><LocateFixed size={13}/>{c.distance} away · Sample distance</span>
                  <button
                    className="text-button"
                    onClick={() => notify("Map and directions are coming in a future update.", "info")}
                  >
                    Directions <ArrowUpRight size={14}/>
                  </button>
                </div>
              </div>
            </div>
          ))}

          {!filtered.length && (
            <div className="panel empty-state">No centres match your search.</div>
          )}
        </div>

        <div className="map-placeholder">
          <div className="map-grid"/>
          <div className="map-pin pin-a"><MapPin/></div>
          <div className="map-pin pin-b"><MapPin/></div>
          <div className="map-pin pin-c"><MapPin/></div>

          <div className="map-center">
            <MapPinned size={25}/>
            <b>Centre map</b>
            <span>Map integration pending</span>
          </div>

          <div className="map-legend">
            <span><i/> Recycling centre</span>
            <span><i/> Your area</span>
          </div>
        </div>
      </div>

      <div className="preview-warning wide-warning">
        Centre names and distances shown here are illustrative preview content, not verified live listings.
      </div>
    </>
  );
}

function Partners({notify}) {
  return (
    <>
      <PageHeading
        eyebrow="CIRCULAR ECONOMY NETWORK"
        title="Partner network"
        desc="Discover organisations that help recover, reuse and recycle materials."
      />

      <div className="partner-hero">
        <div>
          <span className="eyebrow">WORK TOGETHER FOR A CLEANER PLANET</span>
          <h2>Turn responsible sorting<br/>into real-world impact.</h2>
          <p>Recycling partners can accept sorted material, verify submissions and support community rewards.</p>
          <button
            className="btn light"
            onClick={() => notify("Partner registration is coming soon.", "info")}
          >
            Become a partner <ArrowRight size={16}/>
          </button>
        </div>
        <div className="partner-graphic">🤝</div>
      </div>

      <div className="partner-grid">
        {["GreenLoop Materials","ReNew E-Cycle","EarthKind Compost"].map((n,i) => (
          <div className="panel partner-card" key={n}>
            <div className="partner-logo">{["♻️","🔋","🌿"][i]}</div>
            <span className="verified"><CheckCircle2 size={13}/> Sample partner</span>
            <h3>{n}</h3>
            <p>{["Plastic · Paper · Metal","E-Waste · Batteries","Organic · Garden waste"][i]}</p>
            <button
              className="text-button"
              onClick={() => notify("Partner details are coming soon.", "info")}
            >
              View details <ArrowUpRight size={14}/>
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function Rewards({notify}) {
  return (
    <>
      <PageHeading
        eyebrow="RECOGNISE YOUR IMPACT"
        title="EcoRewards & coupons"
        desc="Earn points for responsible actions and discover rewards from local partners."
      />

      <div className="rewards-hero">
        <div>
          <span className="eyebrow">YOUR REWARD BALANCE</span>
          <h2>1,240 <small>eco points</small></h2>
          <p>Keep sorting, reporting and recycling to grow your impact.</p>
          <div className="progress-track"><i/></div>
          <span className="progress-caption">260 points to your next reward tier</span>
        </div>

        <div className="reward-stamp">
          <Gift size={48}/>
          <span>GOOD<br/>FOR THE<br/>PLANET</span>
        </div>
      </div>

      <div className="section-title-row">
        <div>
          <h2>Available rewards</h2>
          <p>Illustrative rewards for the frontend preview.</p>
        </div>
      </div>

      <div className="reward-grid">
        {[
          {name:"Reusable Starter Kit",points:500,emoji:"🛍️"},
          {name:"Plant a Sapling",points:300,emoji:"🌱"},
          {name:"Eco-friendly Store Coupon",points:800,emoji:"🎟️"}
        ].map(r => (
          <div className="panel reward-card" key={r.name}>
            <div>{r.emoji}</div>
            <b>{r.name}</b>
            <span>{r.points} points</span>
            <button
              className="btn outline small"
              onClick={() => notify("Reward redemption is coming soon.", "info")}
            >
              Redeem <ArrowRight size={14}/>
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function Sustainability() {
  return (
    <>
      <PageHeading
        eyebrow="MEASURE THE DIFFERENCE"
        title="Sustainability dashboard"
        desc="Understand how everyday sorting and community action can contribute to a cleaner city."
      />

      <div className="sustain-hero">
        <div>
          <span className="eyebrow">COMMUNITY IMPACT · PREVIEW</span>
          <h2>Better habits build<br/><em>healthier neighbourhoods.</em></h2>
          <p>These cards are sample values for layout preview. Live metrics will come from verified platform activity.</p>
        </div>
        <div className="sustain-leaf"><Leaf size={86}/></div>
      </div>

      <div className="stats-grid">
        <Stat icon={Recycle} label="Material recovered" value="2.4 t" delta="Sample preview metric" color="green"/>
        <Stat icon={Truck} label="Reports resolved" value="186" delta="Sample preview metric" color="orange"/>
        <Stat icon={Users} label="Active participants" value="1,028" delta="Sample preview metric" color="purple"/>
        <Stat icon={Leaf} label="Estimated CO₂ avoided" value="640 kg" delta="Sample preview metric" color="blue"/>
      </div>

      <div className="panel impact-panel">
        <h3>How your actions help</h3>
        <div className="impact-columns">
          <div><span>01</span><b>Segregate at source</b><p>Keep materials separated before collection.</p></div>
          <div><span>02</span><b>Use trusted channels</b><p>Send special waste to authorised handlers.</p></div>
          <div><span>03</span><b>Close the loop</b><p>Support reuse, repair and recycling.</p></div>
        </div>
      </div>
    </>
  );
}

function Assistant({chat,chatInput,setChatInput,sendChat,chatBusy,chatStatus}) {
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.length, chatBusy]);

  const statusText = {
    ready: "Ready · Powered by Google Gemini",
    thinking: "Thinking…",
    error: "Last request failed · you can try again"
  }[chatStatus];
  const dotClass = chatStatus === "error" ? "err" : "ok";

  return (
    <>
      <PageHeading
        eyebrow="YOUR WASTE-SMART COMPANION"
        title="Eco Assistant"
        desc="Ask practical questions about segregation, recycling and responsible disposal."
      />

      <div className="assistant-layout">
        <div className="panel chat-panel">
          <div className="chat-head">
            <div className="bot-avatar"><Leaf/></div>
            <div>
              <b>Eco Assistant</b>
              <span><i className={dotClass}/> {statusText}</span>
            </div>
          </div>

          <div className="chat-messages" aria-live="polite">
            {chat.map((m,i) => (
              <div className={`chat-message ${m.from}${m.error ? " error" : ""}`} key={i}>
                <div className="message-avatar">
                  {m.from === "bot" ? (m.error ? <AlertTriangle size={15}/> : <Leaf size={15}/>) : <UserRound size={15}/>}
                </div>
                <p>{m.text}</p>
              </div>
            ))}

            {chatBusy && (
              <div className="chat-message bot">
                <div className="message-avatar"><Leaf size={15}/></div>
                <p className="typing"><span/><span/><span/></p>
              </div>
            )}
            <div ref={endRef}/>
          </div>

          <form className="chat-compose" onSubmit={sendChat}>
            <input
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              placeholder={chatBusy ? "Waiting for the assistant…" : "Ask about a waste item..."}
              maxLength={1000}
              disabled={chatBusy}
            />
            <button className="btn primary" type="submit" disabled={chatBusy || !chatInput.trim()} aria-label="Send">
              {chatBusy ? <Loader2 size={16} className="spin"/> : <Send size={16}/>}
            </button>
          </form>
        </div>

        <div className="panel suggested-panel">
          <h3>Try asking</h3>
          {[
            "Can pizza boxes be recycled?",
            "How should I dispose of batteries?",
            "What goes in wet waste?",
            "How do I prepare plastic bottles?"
          ].map(q => (
            <button key={q} disabled={chatBusy} onClick={() => setChatInput(q)}>
              {q}<ArrowUpRight size={14}/>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function SettingsPage({role,setRole}) {
  return (
    <>
      <PageHeading
        eyebrow="PREFERENCES"
        title="Settings"
        desc="Manage your workspace preview preferences."
      />

      <div className="panel settings-panel">
        <h3>Workspace role preview</h3>
        <p className="muted">
          Switch the role selector to preview the platform's different user perspectives. Role-based permissions are enforced by the backend.
        </p>

        <label>
          Preview role
          <select value={role} onChange={e => setRole(e.target.value)}>
            <option>Citizen</option>
            <option>Municipal Officer</option>
            <option>Recycling Partner</option>
          </select>
        </label>

        <div className="preview-warning">
          The role selector is only a visual preview. Municipal Officer access requires the separate authenticated login.
        </div>
      </div>
    </>
  );
}

export default App;
