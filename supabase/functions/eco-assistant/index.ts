
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Only POST requests allowed." }),
      { status: 405, headers: corsHeaders }
    );
  }

  try {
    const { message, history = [] } = await req.json();

    if (!message || typeof message !== "string" || !message.trim()) {
      return new Response(
        JSON.stringify({ error: "Please enter a message." }),
        { status: 400, headers: corsHeaders }
      );
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");

    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Gemini API key is missing." }),
        { status: 503, headers: corsHeaders }
      );
    }

    const safeHistory = Array.isArray(history)
      ? history
          .filter(
            (item) =>
              item &&
              ["user", "assistant"].includes(item.role) &&
              typeof item.content === "string"
          )
          .slice(-10)
          .map((item) => ({
            role: item.role === "assistant" ? "model" : "user",
            parts: [{ text: item.content.slice(0, 2000) }],
          }))
      : [];

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{
              text: `You are Eco Assistant, an AI waste management
              assistant for EcoSort AI in India.

              Help users with:
              1. Waste identification and segregation.
              2. Plastic, paper, glass, metal and organic waste.
              3. Electronic and hazardous waste disposal.
              4. Recycling and reuse methods.
              5. Composting and sustainable living.

              Rules:
              - Reply in the language used by the user.
              - Keep answers simple and beginner-friendly.
              - Give practical disposal instructions.
              - Recommend authorised collection for hazardous waste.
              - Never invent recycling centre addresses or schedules.
              - Never claim a municipal report was submitted.
              - Politely redirect unrelated questions to waste management.`
            }]
          },
          contents: [
            ...safeHistory,
            {
              role: "user",
              parts: [{ text: message.trim().slice(0, 4000) }]
            }
          ],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 800
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini API error:", data);

      return new Response(
        JSON.stringify({
          error: "Gemini AI service unavailable. Please try again."
        }),
        { status: 502, headers: corsHeaders }
      );
    }

    const reply =
      data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("")
        .trim();

    if (!reply) {
      throw new Error("Gemini returned an empty response.");
    }

    return new Response(
      JSON.stringify({ reply }),
      {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      }
    );

  } catch (error) {
    console.error("Eco Assistant error:", error);

    return new Response(
      JSON.stringify({ error: "Something went wrong. Please try again." }),
      { status: 500, headers: corsHeaders }
    );
  }
});
