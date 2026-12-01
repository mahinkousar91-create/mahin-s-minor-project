import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { imageBase64, mimeType } = await req.json();
    if (!imageBase64 || !["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      return Response.json({ error: "A valid JPEG, PNG or WEBP image is required." }, { status: 400, headers: cors });
    }
    if (imageBase64.length > 7_000_000) return Response.json({ error: "Image is too large. Please use an image under 5 MB." }, { status: 413, headers: cors });
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) return Response.json({ error: "AI service is not configured. Add OPENAI_API_KEY to Supabase Function Secrets." }, { status: 503, headers: cors });

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "You classify visible household waste for an Indian waste segregation assistant. Return only JSON with keys category, confidence, reasoning, disposal_guidance, safety_note. category must be one of Plastic, Paper, Glass, Metal, Organic, E-Waste, Hazardous, Other. confidence must be a number from 0 to 1. Be cautious: if uncertain use Other and say so. Never claim certainty about unseen material composition. Give practical India-relevant disposal guidance. For batteries, chemicals, medical waste and electronics advise authorised collection and safe handling." },
          { role: "user", content: [ { type: "text", text: "Identify the main waste item in this image. If multiple items, identify the most prominent one." }, { type: "image_url", image_url: { url: `data:${mimeType};base64,${imageBase64}`, detail: "high" } } ] }
        ]
      })
    });
    const payload = await response.json();
    if (!response.ok) return Response.json({ error: payload?.error?.message || "AI provider request failed." }, { status: response.status, headers: cors });
    const raw = payload?.choices?.[0]?.message?.content;
    const result = JSON.parse(raw);
    const allowed = ["Plastic", "Paper", "Glass", "Metal", "Organic", "E-Waste", "Hazardous", "Other"];
    if (!allowed.includes(result.category)) result.category = "Other";
    result.confidence = Math.max(0, Math.min(1, Number(result.confidence) || 0));
    return Response.json(result, { headers: cors });
  } catch (error) {
    return Response.json({ error: error.message || "Unexpected classification error." }, { status: 500, headers: cors });
  }
});
