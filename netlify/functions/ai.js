
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { createClient } = require("@supabase/supabase-js");

exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  const respond = (statusCode, data) => ({
    statusCode,
    headers,
    body: JSON.stringify(data)
  });

  if (event.httpMethod !== "POST") {
    return respond(405, { error: "Method not allowed." });
  }

  try {
    const url = process.env.SUPABASE_URL;
    const anonKey = process.env.SUPABASE_ANON_KEY;
    const apiKey = process.env.GEMINI_API_KEY;

    if (!url || !anonKey || !apiKey) {
      return respond(500, { error: "Server configuration is incomplete." });
    }

    const authorization =
      event.headers.authorization ||
      event.headers.Authorization ||
      "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return respond(401, { error: "Please login first." });
    }

    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false }
    });

    const { data: userData, error: authError } =
      await supabase.auth.getUser(token);

    if (authError || !userData.user) {
      return respond(401, { error: "Invalid login session." });
    }

    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return respond(400, { error: "Invalid request data." });
    }

    const {
      mode,
      class: studentClass,
      medium,
      prompt,
      subject,
      chapter,
      hours,
      schedule,
      goals
    } = body;

    const allowedModes = [
      "tutor",
      "planner",
      "chapters",
      "chapter",
      "revision",
      "practice",
      "flashcards",
      "notes"
    ];

    if (!allowedModes.includes(mode)) {
      return respond(400, { error: "Invalid AI mode." });
    }

    const language = medium === "Hindi" ? "Hindi" : "English";

    const genAI = new GoogleGenerativeAI(apiKey);

    const model = genAI.getGenerativeModel({
      model: "gemini-3.5-flash-lite"
    });

    const instructions = {
      tutor: `
        Act as a friendly CBSE study tutor.
        Explain doubts step by step using simple examples.
        Keep the response suitable for the student's class.
      `,

      planner: `
        Create a realistic and balanced daily study timetable.
        Respect the student's available hours and preferred schedule.
        Include subject-wise study slots, short breaks and revision.
        Avoid overloading the student.
        Return ONLY valid JSON in this format:
        {
          "title": "My Daily Study Plan",
          "slots": [
            {
              "start": "16:00",
              "end": "16:40",
              "subject": "Mathematics",
              "activity": "Practice exercises"
            }
          ],
          "tips": ["Take regular breaks"]
        }
        Use 24-hour time format.
        Do not include markdown.
      `,

      chapters: `
        Suggest chapter names for the given CBSE class and subject.
        Return ONLY valid JSON:
        {"chapters":["Chapter 1","Chapter 2"]}
        Do not claim the list is officially verified.
      `,

      chapter: `
        Create a detailed chapter learning guide.
        Include:
        1. Chapter introduction
        2. Main topics and subtopics
        3. Simple explanations
        4. Important definitions
        5. Examples
        6. Important points to remember
        7. A short recap
        Use headings and clear formatting.
        Do not invent textbook quotations or page numbers.
      `,

      revision: `
        Create quick revision notes with key concepts,
        important definitions and examples.
      `,

      practice: `
        Create 20 practice questions with answers.
        Use a mix of question types suitable for the student's class.
      `,

      flashcards: `
        Create exactly 10 useful question-and-answer flashcards.
        Return ONLY valid JSON in this format:
        {
          "cards": [
            {
              "question": "What is photosynthesis?",
              "answer": "The process by which green plants prepare food using sunlight."
            }
          ]
        }
        Keep questions and answers short and accurate.
        Do not include markdown or extra text.
      `,

      notes: `
        Create organised chapter notes with headings,
        definitions, key points and examples.
      `
    };

    if (mode === "planner") {
      if (!Number.isFinite(Number(hours)) || Number(hours) < 1 || Number(hours) > 12) {
        return respond(400, { error: "Study hours must be between 1 and 12." });
      }

      if (schedule !== undefined && !Array.isArray(schedule)) {
        return respond(400, { error: "Invalid schedule format." });
      }
    }

    const finalPrompt = `
      You are StudyMate AI, a friendly CBSE study partner.

      Student class: ${String(studentClass || "Not specified").slice(0, 20)}
      Medium: ${language}
      Subject: ${String(subject || "Not specified").slice(0, 100)}
      Chapter: ${String(chapter || "Not specified").slice(0, 150)}

      Instructions:
      ${instructions[mode]}

      Answer in ${language}.
      Keep information suitable for the student's class.
      Prefer NCERT-aligned information.
      Never invent textbook quotations or page numbers.
      If unsure about an official NCERT detail, say so.

      Available study hours: ${hours || "Not specified"}

      Student goals:
      ${String(goals || "").slice(0, 2000)}

      Student's preferred schedule:
      ${JSON.stringify(schedule || []).slice(0, 5000)}

      Student request:
      ${String(prompt || "Prepare learning material for this chapter.").slice(0, 5000)}
    `;

    const structuredModes = ["chapters", "flashcards", "planner"];

    const result = await model.generateContent({
      contents: [
        {
          role: "user",
          parts: [{ text: finalPrompt }]
        }
      ],
      ...(structuredModes.includes(mode)
        ? {
            generationConfig: {
              responseMimeType: "application/json"
            }
          }
        : {})
    });

    const answer = result.response.text();

    if (!answer) {
      throw new Error("Empty AI response.");
    }

    if (mode === "chapters") {
      const parsed = JSON.parse(answer);

      if (!Array.isArray(parsed.chapters)) {
        throw new Error("Invalid chapter list.");
      }

      return respond(200, {
        success: true,
        chapters: parsed.chapters
          .filter(item => typeof item === "string")
          .slice(0, 60)
      });
    }

    if (mode === "flashcards") {
      const parsed = JSON.parse(answer);

      if (!Array.isArray(parsed.cards)) {
        throw new Error("Invalid flashcards.");
      }

      const cards = parsed.cards
        .filter(card =>
          card &&
          typeof card.question === "string" &&
          typeof card.answer === "string"
        )
        .slice(0, 10);

      return respond(200, {
        success: true,
        cards
      });
    }

    if (mode === "planner") {
      const parsed = JSON.parse(answer);

      if (!Array.isArray(parsed.slots)) {
        throw new Error("Invalid study plan.");
      }

      return respond(200, {
        success: true,
        plan: {
          title: parsed.title || "My Daily Study Plan",
          slots: parsed.slots,
          tips: Array.isArray(parsed.tips) ? parsed.tips : []
        }
      });
    }

    return respond(200, {
      success: true,
      answer
    });

  } catch (error) {
    console.error("StudyMate AI error:", error);

    return respond(500, {
      error: "AI request failed. Please try again later."
    });
  }
};
