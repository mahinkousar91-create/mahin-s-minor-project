import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { supabaseConfigured } from "./supabaseClient.js";
import "./styles.css";

function ConfigMissing() {
  return (
    <div style={{maxWidth:560,margin:"80px auto",padding:24,fontFamily:"DM Sans, sans-serif",color:"#20352b"}}>
      <h2>EcoSort AI needs configuration</h2>
      <p>The Supabase environment variables are missing. Create a <code>.env</code> file (see <code>.env.example</code>) with:</p>
      <pre style={{background:"#e8f3eb",padding:14,borderRadius:10}}>{"VITE_SUPABASE_URL=...\nVITE_SUPABASE_ANON_KEY=..."}</pre>
      <p>On Vercel/Netlify, add the same two variables in the project settings and redeploy.</p>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>{supabaseConfigured ? <App /> : <ConfigMissing />}</React.StrictMode>
);
