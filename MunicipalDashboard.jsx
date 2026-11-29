
import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

export default function MunicipalDashboard() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function loadReports() {
    setLoading(true);

    const { data, error } = await supabase
      .from("waste_reports")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message);
    } else {
      setReports(data || []);
      setMessage("");
    }

    setLoading(false);
  }

  async function login(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .single();

    if (profileError || profile?.role !== "municipal_officer") {
      await supabase.auth.signOut();
      setMessage("Access denied. Municipal Officer account required.");
      setLoading(false);
      return;
    }

    setSession(data.session);
    setLoading(false);
  }

  async function updateStatus(id, status) {
    const { error } = await supabase
      .from("waste_reports")
      .update({ status })
      .eq("id", id);

    if (error) {
      setMessage(error.message);
      return;
    }

    setMessage("Report status updated successfully.");
    await loadReports();
  }

  async function logout() {
    await supabase.auth.signOut();
    setSession(null);
    setReports([]);
  }

  useEffect(() => {
    if (session) loadReports();
  }, [session]);

  if (!session) {
    return (
      <div style={{ maxWidth: 420, margin: "60px auto", padding: 24 }}>
        <h2>Municipal Officer Login</h2>
        <p>Sign in to manage citizen waste reports.</p>

        <form onSubmit={login}>
          <input
            type="email"
            placeholder="Officer email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            style={{ display: "block", width: "100%", padding: 12, marginBottom: 12 }}
          />

          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            style={{ display: "block", width: "100%", padding: 12, marginBottom: 12 }}
          />

          <button type="submit" disabled={loading}>
            {loading ? "Please wait..." : "Login"}
          </button>
        </form>

        {message && <p>{message}</p>}
      </div>
    );
  }

  return (
    <div style={{ padding: 24 }}>
      <h2>Municipal Officer Dashboard</h2>
      <p>Manage waste collection reports submitted by citizens.</p>

      <button onClick={logout}>Logout</button>

      {message && <p>{message}</p>}

      <h3>Total Reports: {reports.length}</h3>

      {loading ? (
        <p>Loading reports...</p>
      ) : reports.length === 0 ? (
        <p>No waste reports found.</p>
      ) : (
        reports.map(report => (
          <div
            key={report.id}
            style={{
              border: "1px solid #ddd",
              borderRadius: 10,
              padding: 16,
              marginTop: 14
            }}
          >
            <h3>{report.category}</h3>
            <p><b>Description:</b> {report.description}</p>
            <p><b>Location:</b> {report.location}</p>
            <p><b>Status:</b> {report.status}</p>
            <p>
              <b>Date:</b>{" "}
              {new Date(report.created_at).toLocaleString()}
            </p>

            {report.image_url && (
              <button
                onClick={async () => {
                  const { data, error } = await supabase.storage
                    .from("waste-images")
                    .createSignedUrl(report.image_url, 300);

                  if (error) {
                    setMessage(error.message);
                  } else {
                    window.open(data.signedUrl, "_blank");
                  }
                }}
              >
                View Waste Image
              </button>
            )}

            <div style={{ marginTop: 12 }}>
              <label>Update Status: </label>
              <select
                value={report.status}
                onChange={e => updateStatus(report.id, e.target.value)}
              >
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
