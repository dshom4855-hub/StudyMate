
const { createClient } = require("@supabase/supabase-js");

exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "Method not allowed" })
    };
  }

  try {
    const { action, username, password, fullName, studentClass, medium } =
      JSON.parse(event.body || "{}");

    const cleanUsername = String(username || "").trim().toLowerCase();

    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      throw new Error("Username must be 3-20 characters (letters, numbers, underscore).");
    }

    if (typeof password !== "string" || password.length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }

    const url = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const anonKey = process.env.SUPABASE_ANON_KEY;

    if (!url || !serviceKey || !anonKey) {
      throw new Error("Server configuration is incomplete.");
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false }
    });

    const publicClient = createClient(url, anonKey, {
      auth: { persistSession: false }
    });

    // Username is converted to a private synthetic login email.
    // This means account recovery by email is not available yet.
    const email = `${cleanUsername}@studymate.invalid`;

    if (action === "register") {
      if (!String(fullName || "").trim()) {
        throw new Error("Please enter your full name.");
      }

      const grade = Number(studentClass);
      if (!Number.isInteger(grade) || grade < 6 || grade > 12) {
        throw new Error("Please select a class from 6 to 12.");
      }

      if (!["Hindi", "English"].includes(medium)) {
        throw new Error("Please select a valid medium.");
      }

      const { data: existing } = await admin
        .from("profiles")
        .select("id")
        .ilike("username", cleanUsername)
        .maybeSingle();

      if (existing) {
        throw new Error("This username is already taken.");
      }

      const { data: created, error: createError } =
        await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: String(fullName).trim() }
        });

      if (createError) throw createError;

      const { error: profileError } = await admin
        .from("profiles")
        .insert({
          id: created.user.id,
          full_name: String(fullName).trim(),
          username: cleanUsername,
          student_class: grade,
          medium
        });

      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw profileError;
      }

      const { data: loginData, error: loginError } =
        await publicClient.auth.signInWithPassword({ email, password });

      if (loginError) throw loginError;

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          message: "Registration successful.",
          session: loginData.session
        })
      };
    }

    if (action === "login") {
      const { data, error } =
        await publicClient.auth.signInWithPassword({ email, password });

      if (error) throw new Error("Incorrect username or password.");

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          message: "Login successful.",
          session: data.session
        })
      };
    }

    throw new Error("Invalid action.");

  } catch (error) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({
        error: error.message || "Authentication failed."
      })
    };
  }
};
