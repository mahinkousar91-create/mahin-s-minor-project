import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient.js";

export default function MunicipalDashboard() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [filter, setFilter] = useState("All");

  async function loadReports() {
    setLoading(true);
    const { data, error } = await supabase.from("waste_reports").select("*").order("created_at", { ascending: false });
    if (error) setMessage(error.message);
    else { setReports(data || []); setMessage(""); }
    setLoading(false);
  }

  async function verifyOfficer(user) {
    const { data: profile, error } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (error || profile?.role !== "municipal_officer") {
      await supabase.auth.signOut();
      setMessage("Access denied. This account is not assigned the Municipal Officer role.");
      return false;
    }
    setSession({ user });
    return true;
  }

  async function login(e) {
    e.preventDefault(); setLoading(true); setMessage("");
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setMessage(error.message);
    else await verifyOfficer(data.user);
    setLoading(false);
  }

  async function saveNewPassword(e) {
    e.preventDefault(); setLoading(true); setMessage("");
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) setMessage(error.message);
    else { setRecoveryMode(false); setResetMode(false); setPassword(""); setMessage("Password updated. You can now log in with your new password."); await supabase.auth.signOut(); }
    setLoading(false);
  }

  async function sendReset(e) {
    e.preventDefault(); setLoading(true); setMessage("");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/`
    });
    setMessage(error ? error.message : "Password reset email sent. Check your inbox and spam folder.");
    setLoading(false);
  }

  async function updateStatus(id, status) {
    setMessage("");
    const { error } = await supabase.from("waste_reports").update({ status }).eq("id", id);
    if (error) setMessage(error.message);
    else { setMessage("Report status updated."); await loadReports(); }
  }

  async function viewImage(path) {
    const { data, error } = await supabase.storage.from("waste-images").createSignedUrl(path, 300);
    if (error) setMessage(error.message);
    else window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function logout() {
    await supabase.auth.signOut(); setSession(null); setReports([]); setPassword("");
  }

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (mounted && data.session) await verifyOfficer(data.session.user);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => { if (session) loadReports(); }, [session]);

  if (!session) return (
    <div style={{maxWidth:460,margin:"55px auto",padding:28,background:"#fff",border:"1px solid #e5ece5",borderRadius:14,boxShadow:"0 8px 30px rgba(24,55,39,.05)"}}>
      <div style={{color:"#26724e",fontWeight:800,fontSize:11,letterSpacing:1.3}}>ECOSORT AI · ADMINISTRATION</div>
      <h2 style={{color:"#203d2d",marginBottom:6}}>{recoveryMode ? "Choose a new password" : resetMode ? "Reset password" : "Municipal Officer Login"}</h2>
      <p style={{color:"#7c8981",fontSize:13}}>{recoveryMode ? "Enter a new password for your officer account." : resetMode ? "We’ll email you a secure password reset link." : "Sign in to review and manage citizen waste reports."}</p>
      <form onSubmit={recoveryMode ? saveNewPassword : resetMode ? sendReset : login}>
        {!recoveryMode && <input type="email" placeholder="Officer email" value={email} onChange={e=>setEmail(e.target.value)} required style={inputStyle}/>}
        {recoveryMode ? <input type="password" placeholder="New password (at least 8 characters)" value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={8} required style={inputStyle}/> : !resetMode && <input type="password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} required style={inputStyle}/>}
        <button type="submit" disabled={loading} style={buttonStyle}>{loading ? "Please wait…" : recoveryMode ? "Update password" : resetMode ? "Send reset link" : "Login"}</button>
      </form>
      {!recoveryMode && <button onClick={()=>{setResetMode(!resetMode);setMessage("");}} style={{border:0,background:"transparent",color:"#26724e",padding:"12px 0",cursor:"pointer",fontSize:12}}>{resetMode ? "Back to login" : "Forgot password?"}</button>}
      {message && <p role="status" style={{fontSize:12,color:message.toLowerCase().includes("sent") || message.toLowerCase().includes("updated") ?"#26724e":"#b45d42",lineHeight:1.5}}>{message}</p>}
    </div>
  );

  const visibleReports = filter === "All" ? reports : reports.filter(r => r.status === filter);
  const count = status => reports.filter(r => r.status === status).length;
  return (
    <div style={{padding:"8px 0"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div><div style={{fontSize:10,color:"#6b9b72",fontWeight:800,letterSpacing:1.3}}>ADMINISTRATION</div><h2 style={{margin:"7px 0",color:"#203d2d"}}>Municipal Officer Dashboard</h2><p style={{margin:0,color:"#849087",fontSize:12}}>Review citizen submissions and update collection progress.</p></div>
        <button onClick={logout} style={buttonStyle}>Logout</button>
      </div>
      {message && <p style={{padding:10,background:"#f1f7f1",borderRadius:7,color:"#47724e",fontSize:12}}>{message}</p>}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:12,margin:"22px 0"}}>
        {[ ["Total reports",reports.length], ["Pending",count("Pending")], ["In Progress",count("In Progress")], ["Resolved",count("Resolved")] ].map(([label,value])=><div key={label} style={{background:"white",border:"1px solid #e8eee8",borderRadius:10,padding:16}}><div style={{fontSize:11,color:"#849087"}}>{label}</div><b style={{fontSize:25,color:"#28583a"}}>{value}</b></div>)}
      </div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginBottom:12,flexWrap:"wrap"}}><h3 style={{margin:0,color:"#2c4837"}}>Citizen waste reports</h3><div style={{display:"flex",gap:8}}><select value={filter} onChange={e=>setFilter(e.target.value)} style={{padding:9,border:"1px solid #dfe8e0",borderRadius:7}}><option>All</option><option>Pending</option><option>In Progress</option><option>Resolved</option></select><button onClick={loadReports} style={{...buttonStyle,background:"#fff",color:"#26724e",border:"1px solid #dfe8e0"}}>Refresh</button></div></div>
      {loading ? <p>Loading reports…</p> : visibleReports.length===0 ? <div style={{padding:25,background:"white",borderRadius:10,color:"#849087"}}>No reports found for this filter.</div> : visibleReports.map(report=><article key={report.id} style={{background:"white",border:"1px solid #e8eee8",borderRadius:11,padding:17,marginBottom:12}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><b style={{color:"#31533d"}}>{report.category || "Waste issue"}</b><small style={{color:"#849087"}}>{new Date(report.created_at).toLocaleString()}</small></div>
        <p style={{fontSize:13,color:"#52645a",margin:"9px 0"}}>{report.description}</p><p style={{fontSize:12,color:"#718076",margin:"5px 0"}}><b>Location:</b> {report.location}</p>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",marginTop:12}}><label style={{fontSize:12,color:"#65766a"}}>Status</label><select value={report.status || "Pending"} onChange={e=>updateStatus(report.id,e.target.value)} style={{padding:8,border:"1px solid #dfe8e0",borderRadius:7}}><option>Pending</option><option>In Progress</option><option>Resolved</option></select>{report.image_url && <button onClick={()=>viewImage(report.image_url)} style={{...buttonStyle,padding:"8px 12px"}}>View attached image</button>}</div>
      </article>)}
    </div>
  );
}

const inputStyle={display:"block",width:"100%",padding:12,margin:"12px 0",border:"1px solid #dfe8e0",borderRadius:7,outlineColor:"#8ab493"};
const buttonStyle={background:"#216342",color:"white",border:0,borderRadius:7,padding:"10px 15px",fontSize:12,fontWeight:700,cursor:"pointer"};
