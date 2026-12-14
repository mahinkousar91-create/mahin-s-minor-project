import React, { useCallback, useEffect, useState } from "react";
import { officerSupabase as supabase } from "./supabaseClient.js";
import { STATUSES, formatDate, shortId } from "./api.js";

// Officer-only portal. Uses its own Supabase client/session (see supabaseClient.js)
// so signing in/out never disturbs the citizen's anonymous session.
// Authorisation is enforced by Row Level Security in the database, not by this UI.

async function fetchRole(userId) {
  const { data, error } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (error) throw error;
  return data?.role || null;
}

export default function MunicipalDashboard() {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [reports, setReports] = useState([]);
  const [filter, setFilter] = useState("All");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState({ type: "", text: "" });

  const say = (type, text) => setMessage({ type, text });

  const loadReports = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("waste_reports")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) say("error", error.message);
    else { setReports(data || []); setMessage(m => (m.type === "error" ? { type: "", text: "" } : m)); }
    setLoading(false);
  }, []);

  // Restore an existing officer session on mount (and verify the role server-side).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const user = data.session?.user;
        if (user && (await fetchRole(user.id)) === "municipal_officer") {
          if (!cancelled) setAuthed(true);
        } else if (user) {
          await supabase.auth.signOut();
        }
      } catch { /* not signed in */ }
      if (!cancelled) setChecking(false);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { if (authed) loadReports(); }, [authed, loadReports]);

  async function login(e) {
    e.preventDefault();
    setLoading(true);
    say("", "");
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) { say("error", error.message); setLoading(false); return; }

    try {
      const role = await fetchRole(data.user.id);
      if (role !== "municipal_officer") {
        await supabase.auth.signOut();
        say("error", "Access denied. A Municipal Officer account is required.");
        setLoading(false);
        return;
      }
    } catch (err) {
      await supabase.auth.signOut();
      say("error", err.message || "Could not verify your role.");
      setLoading(false);
      return;
    }
    setPassword("");
    setAuthed(true);
    setLoading(false);
  }

  async function logout() {
    await supabase.auth.signOut();
    setAuthed(false);
    setReports([]);
    say("", "");
  }

  async function updateStatus(id, status) {
    setBusyId(id);
    // .select() so a silently-blocked update (0 rows, RLS) is detected instead of ignored
    const { data, error } = await supabase
      .from("waste_reports").update({ status }).eq("id", id).select().maybeSingle();
    setBusyId(null);
    if (error || !data) {
      say("error", error?.message || "Update was not permitted.");
      return;
    }
    setReports(rs => rs.map(r => (r.id === id ? { ...r, status: data.status, updated_at: data.updated_at } : r)));
    say("success", `${shortId(id)} marked ${status}.`);
  }

  async function viewImage(path) {
    const { data, error } = await supabase.storage.from("waste-images").createSignedUrl(path, 300);
    if (error) say("error", error.message);
    else window.open(data.signedUrl, "_blank", "noopener");
  }

  if (checking) return <div className="panel empty-state">Checking session…</div>;

  if (!authed) {
    return (
      <div style={{ maxWidth: 440, margin: "40px auto" }}>
        <div className="page-heading" style={{ display: "block" }}>
          <div className="eyebrow">ADMINISTRATION</div>
          <h1>Municipal Officer Login</h1>
          <p>Sign in to manage citizen waste reports.</p>
        </div>
        <form className="panel form-panel" onSubmit={login}>
          <label>Officer email
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="username" />
          </label>
          <label>Password
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" />
          </label>
          <button className="btn primary" type="submit" disabled={loading}>
            {loading ? "Please wait…" : "Login"}
          </button>
          {message.text && <div className="preview-warning">{message.text}</div>}
        </form>
      </div>
    );
  }

  const counts = STATUSES.reduce((a, s) => ({ ...a, [s]: reports.filter(r => r.status === s).length }), {});
  const visible = filter === "All" ? reports : reports.filter(r => r.status === filter);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ADMINISTRATION</div>
          <h1>Municipal Officer Dashboard</h1>
          <p>Manage waste collection reports submitted by citizens.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn outline small" onClick={loadReports} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
          <button className="btn outline small" onClick={logout}>Logout</button>
        </div>
      </div>

      {message.text && (
        <div className={message.type === "error" ? "preview-warning" : "notice-box"} style={{ marginBottom: 14 }}>
          {message.text}
        </div>
      )}

      <div className="officer-filters">
        {["All", ...STATUSES].map(s => (
          <button key={s} className={`btn small ${filter === s ? "primary" : "outline"}`} onClick={() => setFilter(s)}>
            {s} ({s === "All" ? reports.length : counts[s]})
          </button>
        ))}
      </div>

      {loading && !reports.length ? (
        <div className="panel empty-state">Loading reports…</div>
      ) : !visible.length ? (
        <div className="panel empty-state">No waste reports{filter !== "All" ? ` with status “${filter}”` : ""} yet.</div>
      ) : (
        visible.map(r => (
          <div className="panel officer-report" key={r.id}>
            <div className="officer-report-head">
              <div>
                <h3>{r.category}</h3>
                <small>{shortId(r.id)} · {formatDate(r.created_at)}</small>
              </div>
              <span className={`status ${r.status.toLowerCase().replaceAll(" ", "-")}`}>{r.status}</span>
            </div>
            <p><b>Description:</b> {r.description}</p>
            <p><b>Location:</b> {r.location}</p>
            <div className="officer-report-actions">
              {r.image_url && (
                <button className="btn outline small" onClick={() => viewImage(r.image_url)}>View waste image</button>
              )}
              <label>
                Update status
                <select value={r.status} disabled={busyId === r.id} onChange={e => updateStatus(r.id, e.target.value)}>
                  {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </div>
          </div>
        ))
      )}
    </>
  );
}
