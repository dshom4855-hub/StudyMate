
/* ==========================================
   STUDYMATE AI - UPDATED FRONTEND
========================================== */

// 1. SUPABASE CONFIGURATION
const SUPABASE_URL = "https://xlvainadyaxkdnxqufnk.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_gTGWv3OZrn7ll_MtxBTjtQ_QgNgo2jc";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

let currentUser = null;
let studentProfile = null;
let selectedChapterName = "";
let allTasks = [];
let currentFlashcards = [];
let currentFlashcardIndex = 0;
let savedSchedule = [];
let currentPlanTitle = "My Daily Study Plan";
let currentPlanTips = [];

// 2. SHORTCUTS
const $ = id => document.getElementById(id);

function message(text, error = false) {
  $("authMessage").textContent = text;
  $("authMessage").style.color = error ? "#dc3545" : "#16845b";
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

async function backend(path, data = {}) {
  const { data: sessionData } = await db.auth.getSession();
  const token = sessionData.session?.access_token || "";

  const response = await fetch(`/.netlify/functions/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(data)
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || "Something went wrong.");
  }

  return result;
}

// 3. LOGIN / REGISTER PAGE SWITCH
$("showRegister").addEventListener("click", event => {
  event.preventDefault();
  $("loginBox").hidden = true;
  $("registerBox").hidden = false;
  message("");
});

$("showLogin").addEventListener("click", event => {
  event.preventDefault();
  $("registerBox").hidden = true;
  $("loginBox").hidden = false;
  message("");
});

// 4. REGISTER
$("registerBtn").addEventListener("click", async () => {
  const name = $("fullName").value.trim();
  const username = $("newUsername").value.trim().toLowerCase();
  const password = $("newPassword").value;
  const studentClass = $("studentClass").value;
  const medium = $("medium").value;

  if (!name || !username || !password || !studentClass) {
    message("Please fill all fields.", true);
    return;
  }

  if (username.length < 3) {
    message("Username must have at least 3 characters.", true);
    return;
  }

  if (password.length < 8) {
    message("Password must have at least 8 characters.", true);
    return;
  }

  try {
    $("registerBtn").disabled = true;
    message("Creating your account...");

    const result = await backend("auth", {
      action: "register",
      fullName: name,
      username,
      password,
      studentClass,
      medium
    });

    if (result.session) {
      await db.auth.setSession(result.session);
      await startApp();
    } else {
      message(result.message || "Account created. Please login.");
      $("registerBox").hidden = true;
      $("loginBox").hidden = false;
    }
  } catch (error) {
    message(error.message, true);
  } finally {
    $("registerBtn").disabled = false;
  }
});

// 5. LOGIN
$("loginBtn").addEventListener("click", async () => {
  const username = $("loginUsername").value.trim().toLowerCase();
  const password = $("loginPassword").value;

  if (!username || !password) {
    message("Enter username and password.", true);
    return;
  }

  try {
    $("loginBtn").disabled = true;
    message("Logging in...");

    const result = await backend("auth", {
      action: "login",
      username,
      password
    });

    if (!result.session) {
      throw new Error("Login session was not returned.");
    }

    const { error } = await db.auth.setSession(result.session);
    if (error) throw error;

    await startApp();
  } catch (error) {
    message(error.message, true);
  } finally {
    $("loginBtn").disabled = false;
  }
});

// 6. LOAD STUDENT PROFILE
async function loadProfile() {
  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .single();

  if (error) throw error;

  studentProfile = data;

  $("studentName").textContent = data.full_name;
  $("welcomeName").textContent = data.full_name;
  $("studentClassLabel").textContent = `Class ${data.student_class}`;
}

// 7. START APPLICATION
async function startApp() {
  const { data } = await db.auth.getSession();

  if (!data.session) {
    throw new Error("Please login again.");
  }

  currentUser = data.session.user;

  await loadProfile();

  $("authPage").hidden = true;
  $("appPage").hidden = false;

  await loadTasks();
  await loadSavedSchedule();

  showSection("dashboard");
}

// 8. LOGOUT
$("logoutBtn").addEventListener("click", async () => {
  await db.auth.signOut();

  currentUser = null;
  studentProfile = null;
  savedSchedule = [];
  allTasks = [];

  $("appPage").hidden = true;
  $("authPage").hidden = false;
  $("loginBox").hidden = false;
  $("registerBox").hidden = true;

  message("You have logged out.");
});

// 9. NAVIGATION
function showSection(section) {
  document.querySelectorAll(".content-section").forEach(item => {
    item.classList.remove("active");
  });

  document.querySelectorAll(".nav-btn").forEach(item => {
    item.classList.toggle("active", item.dataset.section === section);
  });

  const target = $(section + "Section");
  if (target) target.classList.add("active");
}

document.querySelectorAll(".nav-btn").forEach(button => {
  button.addEventListener("click", () => {
    showSection(button.dataset.section);
  });
});

document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => {
    showSection(button.dataset.go);
  });
});

// 10. ADD TASK
async function addTask(type, values) {
  const { error } = await db.from("tasks").insert({
    user_id: currentUser.id,
    type,
    title: values.title,
    subject: values.subject,
    due_date: values.dueDate,
    description: values.description,
    completed: false
  });

  if (error) throw error;
  await loadTasks();
}

// 11. HOMEWORK FORM
$("homeworkForm").addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await addTask("homework", {
      title: $("homeworkTitle").value.trim(),
      subject: $("homeworkSubject").value,
      dueDate: $("homeworkDate").value,
      description: $("homeworkDescription").value.trim()
    });

    event.target.reset();
    alert("Homework added successfully!");
  } catch (error) {
    alert(error.message);
  }
});

// 12. PROJECT FORM
$("projectForm").addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await addTask("project", {
      title: $("projectTitle").value.trim(),
      subject: $("projectSubject").value,
      dueDate: $("projectDate").value,
      description: $("projectDescription").value.trim()
    });

    event.target.reset();
    alert("Project added successfully!");
  } catch (error) {
    alert(error.message);
  }
});

// 13. LOAD TASKS
async function loadTasks() {
  const { data, error } = await db
    .from("tasks")
    .select("*")
    .eq("user_id", currentUser.id)
    .order("due_date", { ascending: true });

  if (error) throw error;

  allTasks = data || [];
  renderTasks();
  updateDashboard();
  updateProgress();
}

// 14. DISPLAY TASKS
function renderTaskList(type, containerId) {
  const container = $(containerId);
  const tasks = allTasks.filter(task => task.type === type);

  if (!tasks.length) {
    container.innerHTML = `<p class="empty-state">No ${type} added yet.</p>`;
    return;
  }

  container.innerHTML = tasks.map(task => `
    <div class="task-card">
      <div>
        <h3>${escapeHTML(task.title)}</h3>
        <p>${escapeHTML(task.subject || "")} · Due: ${escapeHTML(task.due_date || "Not set")}</p>
        <p>${escapeHTML(task.description || "")}</p>
        <p>${task.completed ? "✅ Completed" : "⏳ Pending"}</p>
      </div>
      <div class="task-actions">
        <button data-complete="${escapeHTML(task.id)}">
          ${task.completed ? "Undo" : "Complete"}
        </button>
        <button class="delete-btn" data-delete="${escapeHTML(task.id)}">Delete</button>
      </div>
    </div>
  `).join("");
}

function renderTasks() {
  renderTaskList("homework", "homeworkList");
  renderTaskList("project", "projectList");

  const upcoming = allTasks
    .filter(task => !task.completed)
    .slice(0, 6);

  $("upcomingList").innerHTML = upcoming.length
    ? upcoming.map(task => `
      <div class="task-card">
        <div>
          <h3>${escapeHTML(task.title)}</h3>
          <p>${escapeHTML(task.type)} · ${escapeHTML(task.due_date || "")}</p>
        </div>
      </div>
    `).join("")
    : `<p class="empty-state">No upcoming tasks.</p>`;
}

// 15. COMPLETE / DELETE TASKS
document.addEventListener("click", async event => {
  const target = event.target.closest("[data-complete], [data-delete]");
  if (!target || !currentUser) return;

  const completeId = target.dataset.complete;
  const deleteId = target.dataset.delete;

  try {
    if (completeId) {
      const task = allTasks.find(item => String(item.id) === completeId);
      if (!task) return;

      const { error } = await db.from("tasks")
        .update({ completed: !task.completed })
        .eq("id", completeId)
        .eq("user_id", currentUser.id);

      if (error) throw error;
      await loadTasks();
    }

    if (deleteId) {
      if (!confirm("Are you sure you want to delete this task?")) return;

      const { error } = await db.from("tasks")
        .delete()
        .eq("id", deleteId)
        .eq("user_id", currentUser.id);

      if (error) throw error;
      await loadTasks();
    }
  } catch (error) {
    alert(error.message);
  }
});

// 16. DASHBOARD COUNTS
function updateDashboard() {
  const homework = allTasks.filter(t => t.type === "homework");
  const projects = allTasks.filter(t => t.type === "project");
  const completed = allTasks.filter(t => t.completed);
  const today = new Date().toISOString().slice(0, 10);

  $("homeworkCount").textContent = homework.length;
  $("projectCount").textContent = projects.filter(t => !t.completed).length;
  $("completedCount").textContent = completed.length;
  $("upcomingCount").textContent = allTasks.filter(
    t => !t.completed && t.due_date && t.due_date >= today
  ).length;
}

// 17. PROGRESS
function updateProgress() {
  const total = allTasks.length;
  const completed = allTasks.filter(t => t.completed).length;
  const percentage = total ? Math.round(completed / total * 100) : 0;

  $("progressContent").innerHTML = `
    <h3>${percentage}% completed</h3>
    <p>${completed} of ${total} tasks completed.</p>
    <div style="height:14px;background:#eee;border-radius:20px;margin:15px 0;overflow:hidden">
      <div style="height:100%;width:${percentage}%;background:#6254e8;border-radius:20px"></div>
    </div>
    <p>Keep learning and completing your goals!</p>
  `;
}

// ==========================================
// 18. STUDY PLANNER + EDITABLE SCHEDULE
// ==========================================

function getPlannerContainer() {
  let container = $("scheduleEditor");

  if (!container) {
    container = document.createElement("div");
    container.id = "scheduleEditor";
    $("studyPlanResult").after(container);
  }

  return container;
}

function renderScheduleEditor() {
  const container = getPlannerContainer();

  if (!savedSchedule.length) {
    container.innerHTML = `<p class="empty-state">Generate a study plan to start editing your schedule.</p>`;
    return;
  }

  container.innerHTML = `
    <div class="panel" style="margin-top:18px">
      <h2>${escapeHTML(currentPlanTitle)}</h2>
      <p class="small-note" style="padding:0 0 12px">
        Edit the time, subject and activity in each slot.
      </p>

      <div id="scheduleSlots">
        ${savedSchedule.map((slot, index) => `
          <div class="task-card schedule-row" data-slot="${index}"
            style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">

            <div>
              <label>Start time</label>
              <input type="time" data-field="start" value="${escapeHTML(slot.start)}">
            </div>

            <div>
              <label>End time</label>
              <input type="time" data-field="end" value="${escapeHTML(slot.end)}">
            </div>

            <div>
              <label>Subject</label>
              <input type="text" data-field="subject" maxlength="80"
                value="${escapeHTML(slot.subject)}">
            </div>

            <div>
              <label>Activity</label>
              <input type="text" data-field="activity" maxlength="150"
                value="${escapeHTML(slot.activity)}">
            </div>

            <button type="button" class="secondary-btn"
              data-remove-slot="${index}" style="grid-column:1/-1">
              Remove this slot
            </button>
          </div>
        `).join("")}
      </div>

      <button type="button" class="secondary-btn" id="addScheduleSlot">
        + Add time slot
      </button>

      <div style="margin-top:16px">
        <button type="button" class="primary-btn" id="saveSchedule">
          Save My Schedule
        </button>
        <button type="button" class="secondary-btn" id="regeneratePlan">
          Regenerate with My Schedule
        </button>
      </div>

      <div id="scheduleMessage" class="message" aria-live="polite"></div>

      ${currentPlanTips.length ? `
        <h3 style="margin-top:20px">Study Tips</h3>
        <ul style="padding-left:20px;line-height:1.8">
          ${currentPlanTips.map(tip => `<li>${escapeHTML(tip)}</li>`).join("")}
        </ul>
      ` : ""}
    </div>
  `;
}

function collectScheduleFromInputs() {
  const rows = document.querySelectorAll(".schedule-row");

  return Array.from(rows).map(row => ({
    start: row.querySelector('[data-field="start"]').value,
    end: row.querySelector('[data-field="end"]').value,
    subject: row.querySelector('[data-field="subject"]').value.trim(),
    activity: row.querySelector('[data-field="activity"]').value.trim()
  }));
}

function validateSchedule(slots) {
  if (!slots.length) {
    throw new Error("Add at least one study slot.");
  }

  for (const slot of slots) {
    if (!slot.start || !slot.end || !slot.subject) {
      throw new Error("Please fill the start time, end time and subject for every slot.");
    }

    if (slot.start >= slot.end) {
      throw new Error("End time must be later than start time.");
    }
  }

  const sorted = [...slots].sort((a, b) => a.start.localeCompare(b.start));

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < sorted[i - 1].end) {
      throw new Error("Your study slots overlap. Please adjust their times.");
    }
  }

  return slots;
}

async function loadSavedSchedule() {
  const { data, error } = await db
    .from("study_schedules")
    .select("schedule")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) throw error;

  if (data && Array.isArray(data.schedule) && data.schedule.length) {
    savedSchedule = data.schedule;
    currentPlanTitle = "My Saved Study Schedule";
    renderScheduleEditor();
  }
}

async function saveScheduleToSupabase() {
  const slots = validateSchedule(collectScheduleFromInputs());

  const { error } = await db
    .from("study_schedules")
    .upsert({
      user_id: currentUser.id,
      schedule: slots,
      updated_at: new Date().toISOString()
    }, {
      onConflict: "user_id"
    });

  if (error) throw error;

  savedSchedule = slots;
  return slots;
}

async function generateStudyPlan(useExistingSchedule = false) {
  const hours = Number($("studyHours").value);
  const goals = $("studyGoals").value.trim();

  if (!hours || hours < 1 || hours > 12 || !goals) {
    $("studyPlanResult").textContent =
      "Enter valid study hours (1–12) and your subjects.";
    return;
  }

  let preferredSchedule = [];

  if (useExistingSchedule) {
    try {
      preferredSchedule = validateSchedule(collectScheduleFromInputs());
      savedSchedule = preferredSchedule;
    } catch (error) {
      $("scheduleMessage").textContent = error.message;
      return;
    }
  } else if (savedSchedule.length) {
    preferredSchedule = savedSchedule;
  }

  try {
    $("generatePlan").disabled = true;
    $("studyPlanResult").textContent = "Creating your study plan...";

    const result = await backend("ai", {
      mode: "planner",
      class: studentProfile.student_class,
      medium: studentProfile.medium,
      hours,
      goals,
      schedule: preferredSchedule,
      prompt: `Create a balanced daily plan for ${hours} study hours. Subjects and goals: ${goals}. Respect the supplied schedule if present.`
    });

    if (!result.plan || !Array.isArray(result.plan.slots)) {
      throw new Error("The AI returned an invalid study plan. Please try again.");
    }

    currentPlanTitle = result.plan.title || "My Daily Study Plan";
    currentPlanTips = Array.isArray(result.plan.tips) ? result.plan.tips : [];
    savedSchedule = result.plan.slots.map(slot => ({
      start: String(slot.start || ""),
      end: String(slot.end || ""),
      subject: String(slot.subject || ""),
      activity: String(slot.activity || "")
    }));

    $("studyPlanResult").textContent =
      "Your study plan is ready. You can edit the schedule below.";

    renderScheduleEditor();
  } catch (error) {
    $("studyPlanResult").textContent = error.message;
  } finally {
    $("generatePlan").disabled = false;
  }
}

$("generatePlan").addEventListener("click", () => {
  generateStudyPlan(false);
});

// Planner editor actions
document.addEventListener("click", async event => {
  if (event.target.id === "addScheduleSlot") {
    savedSchedule = collectScheduleFromInputs();

    savedSchedule.push({
      start: "17:00",
      end: "17:30",
      subject: "",
      activity: "Study session"
    });

    renderScheduleEditor();
  }

  const removeButton = event.target.closest("[data-remove-slot]");

  if (removeButton) {
    savedSchedule = collectScheduleFromInputs();
    const index = Number(removeButton.dataset.removeSlot);

    savedSchedule.splice(index, 1);
    renderScheduleEditor();
  }

  if (event.target.id === "saveSchedule") {
    const button = event.target;
    button.disabled = true;

    try {
      await saveScheduleToSupabase();
      $("scheduleMessage").textContent = "Schedule saved successfully!";
      $("scheduleMessage").style.color = "#16845b";
    } catch (error) {
      $("scheduleMessage").textContent = error.message;
      $("scheduleMessage").style.color = "#dc3545";
    } finally {
      button.disabled = false;
    }
  }

  if (event.target.id === "regeneratePlan") {
    await generateStudyPlan(true);
  }
});

// ==========================================
// 19. AI STUDY PARTNER
// ==========================================

$("chatForm").addEventListener("submit", async event => {
  event.preventDefault();

  const prompt = $("chatInput").value.trim();
  if (!prompt) return;

  addChatMessage(prompt, "user");
  $("chatInput").value = "";

  const loading = addChatMessage("Thinking...", "assistant");

  try {
    const result = await backend("ai", {
      mode: "tutor",
      class: studentProfile.student_class,
      medium: studentProfile.medium,
      prompt
    });

    loading.textContent = result.answer;
  } catch (error) {
    loading.textContent = "Sorry, I couldn't answer right now: " + error.message;
  }
});

function addChatMessage(text, type) {
  const bubble = document.createElement("div");
  bubble.className = `chat-bubble ${type}`;
  bubble.textContent = text;

  $("chatMessages").appendChild(bubble);
  $("chatMessages").scrollTop = $("chatMessages").scrollHeight;

  return bubble;
}

// ==========================================
// 20. NCERT CHAPTER LIBRARY
// ==========================================

$("loadChapters").addEventListener("click", async () => {
  const studentClass = $("libraryClass").value;
  const subject = $("librarySubject").value;

  if (!subject) {
    alert("Please select a subject.");
    return;
  }

  $("chapterTools").hidden = true;
  $("chapterList").textContent = "Loading chapters...";

  try {
    const result = await backend("ai", {
      mode: "chapters",
      class: studentClass,
      subject,
      medium: studentProfile.medium
    });

    const chapters = result.chapters || [];

    if (!chapters.length) {
      $("chapterList").textContent = "No chapters returned. Try again.";
      return;
    }

    $("chapterList").innerHTML = chapters.map(chapter => `
      <button class="chapter-item" data-chapter="${escapeHTML(chapter)}">
        📘 ${escapeHTML(chapter)}
      </button>
    `).join("");
  } catch (error) {
    $("chapterList").textContent = error.message;
  }
});

// 21. SELECT CHAPTER AND OPEN CHAPTER READER
$("chapterList").addEventListener("click", async event => {
  const button = event.target.closest("[data-chapter]");
  if (!button) return;

  selectedChapterName = button.dataset.chapter;

  $("selectedChapter").textContent = selectedChapterName;
  $("chapterTools").hidden = false;
  $("chapterResult").textContent = "Loading chapter content...";

  try {
    const result = await backend("ai", {
      mode: "chapter",
      class: $("libraryClass").value,
      subject: $("librarySubject").value,
      chapter: selectedChapterName,
      medium: studentProfile.medium
    });

    $("chapterResult").textContent =
      result.answer || "No chapter content returned.";
  } catch (error) {
    $("chapterResult").textContent = error.message;
  }

  $("chapterTools").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
});

// ==========================================
// 22. CHAPTER TOOLS AND FLASHCARDS
// ==========================================

function renderFlashcard() {
  const resultBox = $("chapterResult");

  if (!currentFlashcards.length) {
    resultBox.textContent = "No flashcards available.";
    return;
  }

  const card = currentFlashcards[currentFlashcardIndex];

  resultBox.innerHTML = `
    <div class="flashcard-box" style="
      background:#f0eeff;
      padding:24px;
      border-radius:16px;
      text-align:center;
      margin-bottom:15px;
    ">
      <p style="font-size:12px;color:#777">
        CARD ${currentFlashcardIndex + 1} OF ${currentFlashcards.length}
      </p>

      <h3 style="margin:20px 0">
        ${escapeHTML(card.question)}
      </h3>

      <div id="flashcardAnswer" hidden style="
        background:white;
        padding:16px;
        border-radius:12px;
        line-height:1.7;
      ">
        ${escapeHTML(card.answer)}
      </div>

      <button type="button" class="primary-btn"
        id="revealFlashcard" style="margin-top:18px">
        Reveal Answer
      </button>
    </div>

    <div style="display:flex;gap:10px;justify-content:space-between">
      <button type="button" class="secondary-btn" id="previousFlashcard">
        ← Previous
      </button>

      <button type="button" class="secondary-btn" id="nextFlashcard">
        Next →
      </button>
    </div>
  `;
}

document.addEventListener("click", event => {
  if (event.target.id === "revealFlashcard") {
    $("flashcardAnswer").hidden = false;
    event.target.hidden = true;
  }

  if (event.target.id === "nextFlashcard") {
    if (currentFlashcardIndex < currentFlashcards.length - 1) {
      currentFlashcardIndex++;
      renderFlashcard();
    }
  }

  if (event.target.id === "previousFlashcard") {
    if (currentFlashcardIndex > 0) {
      currentFlashcardIndex--;
      renderFlashcard();
    }
  }
});

document.querySelectorAll("[data-tool]").forEach(button => {
  button.addEventListener("click", async () => {
    if (!selectedChapterName) return;

    const mode = button.dataset.tool;
    const studentClass = $("libraryClass").value;
    const subject = $("librarySubject").value;

    $("chapterResult").textContent = "Preparing learning material...";

    try {
      const result = await backend("ai", {
        mode,
        class: studentClass,
        subject,
        chapter: selectedChapterName,
        medium: studentProfile.medium
      });

      if (mode === "flashcards") {
        if (!Array.isArray(result.cards) || !result.cards.length) {
          throw new Error("No flashcards returned. Please try again.");
        }

        currentFlashcards = result.cards;
        currentFlashcardIndex = 0;
        renderFlashcard();
        return;
      }

      const answer = result.answer || "No content returned.";
      $("chapterResult").textContent = answer;

      if (mode === "notes") {
        const blob = new Blob([answer], {
          type: "text/plain;charset=utf-8"
        });

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "StudyMate-Chapter-Notes.txt";
        link.click();

        URL.revokeObjectURL(url);
      }
    } catch (error) {
      $("chapterResult").textContent = error.message;
    }
  });
});

// ==========================================
// 23. NOTIFICATION PERMISSION
// ==========================================

$("notificationBtn").addEventListener("click", async () => {
  if (!("Notification" in window)) {
    alert("Notifications are not supported in this browser.");
    return;
  }

  const permission = await Notification.requestPermission();

  if (permission === "granted") {
    alert("Notification permission granted. Push setup is still required.");
  } else {
    alert("Please enable notifications in your browser settings.");
  }
});

// ==========================================
// 24. AUTO RESTORE SESSION
// ==========================================

async function checkSession() {
  try {
    const { data } = await db.auth.getSession();

    if (data.session) {
      await startApp();
    }
  } catch (error) {
    console.error("Session restore:", error.message);
  }
}

// ==========================================
// 25. INITIALISE
// ==========================================

if (
  SUPABASE_URL !== "YOUR_SUPABASE_PROJECT_URL" &&
  SUPABASE_ANON_KEY !== "YOUR_SUPABASE_ANON_KEY"
) {
  checkSession();
} else {
  console.warn("Add your Supabase URL and anon key to script.js.");
}
