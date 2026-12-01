import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient.js";

import MunicipalDashboard from "./MunicipalDashboard";

import {
  Leaf, LayoutDashboard, ScanLine, BookOpen, MapPin, ClipboardList,
  Recycle, Gift, BarChart3, MessageCircle, Settings, Bell, Search,
  Menu, X, ArrowUpRight, ArrowRight, UploadCloud, Camera, CheckCircle2,
  Clock3, MapPinned, Truck, Users, TrendingUp, ShieldCheck, Sparkles,
  Image as ImageIcon, ChevronRight, CircleHelp, LogOut, UserRound,
  FileText, PackageCheck, LocateFixed, Send, Plus, Filter, Download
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

const initialReports = [];

const centres = [
  {name:"CleanLoop Recycling Hub", area:"Vijay Nagar, Indore", accepts:"Plastic · Paper · Metal", distance:"1.8 km"},
  {name:"Green Earth E-Waste Point", area:"AB Road, Indore", accepts:"E-Waste · Batteries", distance:"3.2 km"},
  {name:"Narmada Material Recovery Centre", area:"Palasia, Indore", accepts:"Glass · Plastic · Paper", distance:"4.6 km"}
];

function App() {
  const [active, setActive] = useState("Overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [role, setRole] = useState("Citizen");
  const [notice, setNotice] = useState("");
  const [reports, setReports] = useState(() => {
    try { return JSON.parse(localStorage.getItem("ecosort_citizen_reports") || "[]"); }
    catch { return initialReports; }
  });

  useEffect(() => {
    localStorage.setItem("ecosort_citizen_reports", JSON.stringify(reports));
  }, [reports]);
  const [scanFile, setScanFile] = useState(null);
  const [scanResult, setScanResult] = useState(false);
  const [reportText, setReportText] = useState("");
  const [reportArea, setReportArea] = useState("");
  const [reportImage, setReportImage] = useState(null);
  const [chat, setChat] = useState([
    {from:"bot", text:"Hi! I’m Eco Assistant. Ask me how to sort or dispose of a waste item."}
  ]);
  const [chatInput, setChatInput] = useState("");
  const [search, setSearch] = useState("");

  const pageTitle = active;

  const notify = (msg) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3000);
  };

  async function addReport(e) {
    e.preventDefault();

    if (!reportText.trim() || !reportArea.trim()) {
      return notify("Please add a description and location.");
    }

    if (reportImage && reportImage.size > 5 * 1024 * 1024) {
      return notify("Image must be smaller than 5 MB.");
    }

    try {
      let imagePath = null;

      if (reportImage) {
        const extension = reportImage.name.split(".").pop().toLowerCase();
        const filePath = `reports/${Date.now()}-${crypto.randomUUID()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from("waste-images")
          .upload(filePath, reportImage, {
            contentType: reportImage.type,
            upsert: false
          });

        if (uploadError) throw uploadError;

        imagePath = filePath;
      }

      const { error } = await supabase
        .from("waste_reports")
        .insert([{
          category: "Waste issue",
          description: reportText.trim(),
          location: reportArea.trim(),
          image_url: imagePath,
          status: "Pending"
        }]);

      if (error) throw error;

      const newReport = {
        id: `ECO-${Date.now()}`,
        type: reportText.trim(),
        area: reportArea.trim(),
        date: "Just now",
        status: "Pending"
      };

      setReports(prev => [newReport, ...prev]);
      setReportText("");
      setReportArea("");
      setReportImage(null);
      setActive("Collection Requests");

      notify("Your waste report was submitted successfully!");

    } catch (error) {
      console.error("Report submission error:", error);
      notify(error.message || "Report submission failed.");
    }
  }

  async function sendChat(e) {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const question = chatInput.trim();
    setChat(prev => [...prev, { from: "user", text: question }, { from: "bot", text: "Thinking..." }]);
    setChatInput("");
    try {
      const { data, error } = await supabase.functions.invoke("eco-assistant", {
  body: { message: question }
});
      if (error) throw error;
      setChat(prev => [...prev.slice(0, -1), { from: "bot", text: data?.answer || "I could not generate an answer. Please try again." }]);
    } catch (error) {
      const fallback = "I’m having trouble reaching the AI service right now. For safety, keep batteries, chemicals, medicines and e-waste separate and use authorised collection points.";
      setChat(prev => [...prev.slice(0, -1), { from: "bot", text: `${fallback} (${error.message || "AI service unavailable"})` }]);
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
            onClick={() => notify("You are viewing a frontend preview.")}
          >
            <CircleHelp size={18}/>Help & support
          </button>

        </div>

        <div className="profile-mini">
          <div className="avatar">AS</div>
          <div>
            <b>Alex Sharma</b>
            <span>Citizen account · Preview</span>
          </div>
          <button onClick={() => notify("Profile settings will be connected later.")}>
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
              onClick={() => notify("You're all caught up.")}
            >
              <Bell size={18}/><i/>
            </button>

            <div className="top-avatar">AS</div>

          </div>

        </header>

        <div className="content">

          {/* MUNICIPAL OFFICER DASHBOARD */}
          {active === "Municipal Dashboard" && (
            <MunicipalDashboard/>
          )}

          {active === "Overview" && (
            <Overview setActive={setActive} reports={reports}/>
          )}

          {active === "AI Waste Scanner" && (
            <Scanner
              scanFile={scanFile}
              setScanFile={setScanFile}
              scanResult={scanResult}
              setScanResult={setScanResult}
              notify={notify}
            />
          )}

          {active === "Segregation Guide" && <Guide/>}

          {active === "Report Waste" && (
            <ReportForm
              reportText={reportText}
              setReportText={setReportText}
              reportArea={reportArea}
              setReportArea={setReportArea}
              reportImage={reportImage}
              setReportImage={setReportImage}
              addReport={addReport}
            />
          )}

          {active === "Collection Requests" && (
            <Requests reports={reports} setActive={setActive}/>
          )}

          {active === "Recycling Centres" && (
            <Centres
              search={search}
              setSearch={setSearch}
              filtered={filteredCentres}
            />
          )}

          {active === "Partner Network" && <Partners/>}

          {active === "Rewards & Coupons" && <Rewards/>}

          {active === "Sustainability" && <Sustainability/>}

          {active === "Eco Assistant" && (
            <Assistant
              chat={chat}
              chatInput={chatInput}
              setChatInput={setChatInput}
              sendChat={sendChat}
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
        <div className="toast">
          <CheckCircle2 size={18}/>{notice}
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

function Overview({setActive,reports}) {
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
          <p>A snapshot of activity in this browser session.</p>
        </div>
        <span className="period-pill">All time <ChevronRight size={14}/></span>
      </div>

      <div className="stats-grid">
        <Stat icon={Recycle} label="Waste sorted" value="24.6 kg" delta="+12% this month" color="green"/>
        <Stat icon={ClipboardList} label="Reports submitted" value={reports.length.toString().padStart(2,"0")} delta="1 awaiting review" color="orange"/>
        <Stat icon={Gift} label="Eco points earned" value="1,240" delta="240 points this month" color="purple"/>
        <Stat icon={Leaf} label="CO₂ saved" value="8.2 kg" delta="Estimated impact" color="blue"/>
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
          <ReportTable reports={reports.slice(0,3)}/>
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
            <span>{r.id} · {r.area}</span>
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

function Scanner({scanFile,setScanFile,scanResult,setScanResult,notify}) {
  const [preview,setPreview] = useState("");
  const [loading,setLoading] = useState(false);
  const [result,setResult] = useState(null);
  const [error,setError] = useState("");

  function choose(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("Please select an image file.");
    if (f.size > 5 * 1024 * 1024) return setError("Image must be smaller than 5 MB.");
    setScanFile(f);
    setPreview(URL.createObjectURL(f));
    setScanResult(false); setResult(null); setError("");
  }

  async function analyse() {
    if (!scanFile) return;
    setLoading(true); setError(""); setResult(null);
    try {
      const base64 = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(scanFile);
      });
      const { data, error: invokeError } = await supabase.functions.invoke("classify-waste", {
        body: { imageBase64: base64, mimeType: scanFile.type }
      });
      if (invokeError) throw invokeError;
      if (!data?.category) throw new Error(data?.error || "No classification returned.");
      setResult(data); setScanResult(true); notify("Waste image analysed successfully.");
    } catch (err) {
      setError(err.message || "Could not analyse image. Check the AI backend setup.");
    } finally { setLoading(false); }
  }

  return (
    <>
      <PageHeading eyebrow="AI-POWERED IDENTIFICATION" title="AI Waste Scanner" desc="Upload a photo to identify the material and learn how to dispose of it responsibly."/>
      <div className="scanner-layout">
        <div className="panel scanner-panel">
          <div className="panel-head"><div><h3>Upload waste image</h3><p>Use a clear photo with one main item in focus.</p></div><span className="secure-label"><ShieldCheck size={14}/> Secure processing</span></div>
          <label className="upload-zone">
            {preview ? <img src={preview} alt="Selected waste"/> : <><div className="upload-icon"><UploadCloud size={27}/></div><b>Drop your image here</b><span>or click to browse from your device</span><small>PNG, JPG or WEBP · Max 5 MB</small></>}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={choose}/>
          </label>
          <div className="upload-actions">
            <button className="btn primary" disabled={!scanFile || loading} onClick={analyse}><ScanLine size={16}/>{loading ? "Analysing..." : "Analyse image"}</button>
            <button className="btn outline" onClick={() => {setScanFile(null);setPreview("");setScanResult(false);setResult(null);setError("");}}>Clear</button>
          </div>
          {error && <div className="preview-warning">{error}</div>}
          <div className="notice-box"><ShieldCheck size={17}/><span><b>Privacy:</b> Image is sent to the configured Supabase Edge Function for analysis and is not saved as a scan by this feature.</span></div>
        </div>
        <div className="panel result-panel">
          <div className="panel-head"><div><h3>Analysis result</h3><p>AI-generated identification and disposal advice.</p></div><div className="result-badge">AI SCAN</div></div>
          {result ? <div className="empty-result" style={{textAlign:"left"}}>
            <div className="result-empty-icon"><Recycle size={28}/></div><h3>{result.category}</h3>
            <p><b>Confidence:</b> {Math.round((result.confidence || 0)*100)}%</p>
            <p>{result.reasoning}</p><p><b>How to dispose:</b> {result.disposal_guidance}</p>
            {result.safety_note && <p><b>Safety:</b> {result.safety_note}</p>}
          </div> : <div className="empty-result"><div className="result-empty-icon"><ScanLine size={28}/></div><h3>{loading ? "Analysing your image..." : "Ready when you are"}</h3><p>{loading ? "The AI model is examining the uploaded item." : "Upload a waste image and select Analyse image to get the classification."}</p></div>}
          <div className="result-foot"><span><Clock3 size={14}/> Usually a few seconds</span><span><ShieldCheck size={14}/> Secure processing</span></div>
        </div>
      </div>
      <div className="section-title-row"><div><h2>What can EcoSort identify?</h2><p>Seven waste categories supported by the project.</p></div></div><CategoryGrid/>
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

function ReportForm({reportText,setReportText,reportArea,setReportArea,reportImage,setReportImage,addReport}) {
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
            Issue type / description *
            <textarea
              value={reportText}
              onChange={e => setReportText(e.target.value)}
              placeholder="e.g. Garbage pile near the community park..."
              required
              rows="4"
            />
          </label>

          <label>
            Location / area *
            <input
              value={reportArea}
              onChange={e => setReportArea(e.target.value)}
              placeholder="Street, landmark or area name"
              required
            />
          </label>

          <label>
            Attach an image <span className="optional">(optional · Max 5 MB)</span>

            <div className="file-field">
              <ImageIcon/>
              <span>{reportImage ? reportImage.name : "Choose a waste image"}</span>

              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={e => setReportImage(e.target.files?.[0] || null)}
              />
            </div>

            {reportImage && (
              <button
                type="button"
                className="text-button"
                onClick={() => setReportImage(null)}
              >
                Remove image
              </button>
            )}
          </label>

          <div className="form-note">
            <ShieldCheck size={16}/>
            Your waste report is securely saved in the EcoSort AI database.
          </div>

          <button className="btn primary" type="submit">
            Submit report <ArrowRight size={16}/>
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
            <div><b>Team assigned</b><span>A municipal team can be assigned.</span></div>
          </div>

          <div className="process-step">
            <div className="step-no">03</div>
            <div><b>Issue resolved</b><span>Track progress until completion.</span></div>
          </div>

          <div className="form-note">
            <ShieldCheck size={16}/>
            Reports are stored in the database and can be managed through the Municipal Officer Portal.
          </div>
        </div>
      </div>
    </>
  );
}

function Requests({reports,setActive}) {
  return (
    <>
      <PageHeading
        eyebrow="YOUR ACTIVITY"
        title="Collection requests & reports"
        desc="Follow the progress of waste issues submitted from your account."
        action={
          <button className="btn primary" onClick={() => setActive("Report Waste")}>
            New report <Plus size={16}/>
          </button>
        }
      />

      <div className="stats-grid compact">
        <Stat icon={ClipboardList} label="Total reports" value={reports.length} delta="Reports in this session" color="green"/>
        <Stat icon={Clock3} label="Awaiting action" value={reports.filter(r => r.status !== "Resolved").length} delta="Pending or in review" color="orange"/>
        <Stat icon={CheckCircle2} label="Resolved" value={reports.filter(r => r.status === "Resolved").length} delta="Marked complete" color="blue"/>
        <Stat icon={Truck} label="Assigned" value={reports.filter(r => r.status === "Assigned").length} delta="Team allocated" color="purple"/>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>All reports</h3>
            <p>Latest updates appear at the top.</p>
          </div>
          <button className="btn outline small">
            <Filter size={15}/> Filter
          </button>
        </div>

        <ReportTable reports={reports}/>
      </div>
    </>
  );
}

function Centres({search,setSearch,filtered}) {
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
                    onClick={() => alert("Map and directions will be connected in a future integration.")}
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

function Partners() {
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
            onClick={() => alert("Partner registration will be enabled with Supabase.")}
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
              onClick={() => alert("Partner details will be available after backend integration.")}
            >
              View details <ArrowUpRight size={14}/>
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function Rewards() {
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
              onClick={() => alert("Reward redemption will be connected to the backend.")}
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

function Assistant({chat,chatInput,setChatInput,sendChat}) {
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
              <span><i/> Preview mode · AI integration pending</span>
            </div>
          </div>

          <div className="chat-messages">
            {chat.map((m,i) => (
              <div className={`chat-message ${m.from}`} key={i}>
                <div className="message-avatar">
                  {m.from === "bot" ? <Leaf size={15}/> : <UserRound size={15}/>}
                </div>
                <p>{m.text}</p>
              </div>
            ))}
          </div>

          <form className="chat-compose" onSubmit={sendChat}>
            <input
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              placeholder="Ask about a waste item..."
            />
            <button className="btn primary" type="submit"><Send size={16}/></button>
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
            <button key={q} onClick={() => setChatInput(q)}>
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
