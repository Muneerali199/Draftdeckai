import { logger } from "@/lib/logger";
import { NextRequest } from "next/server";
const { NextResponse } = require("next/server");
import { getGenAI } from "@/lib/gemini";
import { createClient } from "@supabase/supabase-js";
import { validateGenerationRequest } from "@/lib/validators/aiRequestValidator";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get("Authorization");
    const token = authHeader?.replace("Bearer ", "");

    if (!token) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 },
      );
    }

    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 },
      );
    }

    const body = await request.json();

    const validation = validateGenerationRequest(body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: "Invalid request payload",
          details: validation.errors,
        },
        { status: 400 },
      );
    }

    const { prompt, type } = body;

    const model = getGenAI().getGenerativeModel({ model: "gemini-2.0-flash" });

    // Create type-specific prompts
    const systemPrompts = {
      resume: `You are an expert resume template creator. Create a professional resume template based on the user's description. Return a JSON object with:
- title: A descriptive title for the template
- description: A brief description of the template
- content: A structured object with resume sections like personalInfo, summary, experience, education, skills, etc.

Make the template modern, ATS-friendly, and professional.`,

      cv: `You are an expert CV template creator. Create an academic CV template based on the user's description. Return a JSON object with:
- title: A descriptive title for the template
- description: A brief description of the template
- content: A structured object with CV sections like personalInfo, summary, education, research, publications, awards, etc.

Make the template suitable for academic and research positions.`,

      letter: `You are an expert cover letter template creator. Create a professional cover letter template based on the user's description. Return a JSON object with:
- title: A descriptive title for the template
- description: A brief description of the template
- content: A structured object with letter sections like header, salutation, introduction, body, conclusion, closing, etc.

Make the template professional and persuasive.`,

      presentation: `You are an expert presentation template creator. Create a professional presentation template based on the user's description. Return a JSON object with:
- title: A descriptive title for the template
- description: A brief description of the template
- content: A structured object with presentation elements like title, slides array with content, themes, layouts, etc.

Make the template engaging and visually appealing.`,
    };

    const systemPrompt = systemPrompts[type as keyof typeof systemPrompts];
    const fullPrompt = `${systemPrompt}

User request: ${prompt}

Please return only valid JSON without any markdown formatting or additional text.`;

    const result = await model.generateContent(fullPrompt);
    const response = await result.response;
    const text = response.text();

    // Try to parse the JSON response
    let generatedTemplate;
    try {
      const cleanedText = text
        .replace(/```json\n?/g, "")
        .replace(/```\n?/g, "")
        .trim();
      generatedTemplate = JSON.parse(cleanedText);
    } catch (parseError) {
      logger.error(
        { route: "app/api/ai/generate-template/route.ts" },
        "Failed to parse AI response:",
        text,
      );
      return NextResponse.json(
        { error: "Failed to generate valid template structure" },
        { status: 500 },
      );
    }

    if (!generatedTemplate.title || !generatedTemplate.content) {
      return NextResponse.json(
        { error: "Invalid template structure generated" },
        { status: 500 },
      );
    }

    return NextResponse.json(generatedTemplate);
  } catch (error) {
    logger.error(
      { route: "app/api/ai/generate-template/route.ts" },
      "Error generating AI template:",
      error,
    );
    return NextResponse.json(
      { error: "Failed to generate template" },
      { status: 500 },
    );
  }
}
