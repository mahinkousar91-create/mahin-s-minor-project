```typescript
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
    return Response.json(
      { error: "Only POST requests are allowed." },
      { status: 405, headers: corsHeaders }
    );
  }

  try {
    const { message, history = [] } = await req.json();

    if (!message || typeof message !== "string" || !message.trim()) {
      return Response.json(
        { error: "Please enter a message." },
        { status: 400, headers: corsHeaders }
      );
    }

    const apiKey = Deno.env.get("OPENAI_API_KEY");

    if (!apiKey) {
      return Response.json(
        { error: "AI service is not configured." },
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
            role: item.role,
            content: item.content.slice(0, 2000),
          }))
      : [];

    const response = await fetch(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.7,
          messages: [
            {
              role: "system",
              content: `
You are Eco Assistant, a friendly AI waste-management assistant
for EcoSort AI, an Indian smart waste-management platform.

Your responsibilities:
1. Help users identify and segregate household waste.
2. Explain how to dispose of plastic, paper, glass, metal,
   organic, electronic and hazardous waste.
3. Suggest practical recycling and reuse methods.
4. Explain composting and sustainable living.
5. Guide users about responsible waste disposal in India.
6. Give simple, clear and actionable answers.

Rules:
- Reply in the language used by the user.
- Keep answers beginner-friendly and concise.
- Use bullet points when explaining disposal steps.
- Never claim that a municipal complaint has been submitted.
- Never invent recycling centre addresses or collection schedules.
- For hazardous waste, recommend authorized collection facilities.
- If a question is unrelated to waste management,
  politely guide the user back to EcoSort AI topics.
              `,
            },
            ...safeHistory,
            {
              role: "user",
              content: message.trim().slice(0, 4000),
            },
          ],
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("OpenAI API error:", data);

      return Response.json(
        { error: "AI assistant is temporarily unavailable." },
        { status: 502, headers: corsHeaders }
      );
    }

    const reply = data.choices?.[0]?.message?.content;

    if (!reply) {
      throw new Error("Empty AI response.");
    }

    return Response.json(
      { reply },
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("Eco Assistant error:", error);

    return Response.json(
      { error: "Something went wrong. Please try again." },
      { status: 500, headers: corsHeaders }
    );
  }
});
```
