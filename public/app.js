import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const SUBJECTS = [
  { name: "DSA", topics: "Arrays, trees, graphs, DP, sorting", must: true },
  { name: "Operating Systems", topics: "Processes, threads, scheduling, deadlocks, memory", must: true },
  { name: "DBMS", topics: "SQL, normalization, ACID, joins, indexing", must: true },
  { name: "Computer Networks", topics: "OSI, TCP/IP, DNS, HTTP, routing", must: true },
  { name: "OOP (Java)", topics: "4 pillars, interfaces, collections, generics", must: true },
  { name: "System Design", topics: "Load balancing, caching, microservices, scalability", must: false }
];

const state = {
  authMode: "login",
  settings: load("progress_hq_settings", { theme: "light" }),
  session: null,
  user: null,
  profile: null,
  entries: [],
  subjects: {},
  selectedFiles: []
};

const MAX_ATTACHMENTS = 3;
const MAX_TOTAL_SIZE_BYTES = 10 * 1024 * 1024; // combined 10 MB limit
const ATTACHMENT_BUCKET = "entry-assets";

const normalizedSupabaseUrl = normalizeSupabaseUrl(SUPABASE_URL);
const supabaseConfigError = getSupabaseConfigError(normalizedSupabaseUrl, SUPABASE_ANON_KEY);
const supabaseConfigured = !supabaseConfigError;
const supabase = supabaseConfigured ? createClient(normalizedSupabaseUrl, SUPABASE_ANON_KEY) : null;

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function formatDisplayDate(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const weekday = date.toLocaleDateString("en-IN", { weekday: "short" });
  return `${day}-${month} • ${weekday}`;
}

function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function formatSupabaseError(error) {
  const message = error?.message || String(error || "Unknown error");

  if (message.includes("Could not find the table") && message.includes("journal_entries")) {
    return "Supabase setup is incomplete: run supabase-schema.sql in the SQL Editor to create the journal_entries table.";
  }

  if (message.includes("Could not find the table") && message.includes("subject_progress")) {
    return "Supabase setup is incomplete: run supabase-schema.sql in the SQL Editor to create the subject_progress table.";
  }

  if (message.includes("Could not find the table") && message.includes("profiles")) {
    return "Supabase setup is incomplete: run supabase-schema.sql in the SQL Editor to create the profiles table.";
  }

  if (message.includes("schema cache")) {
    return "Supabase schema looks out of sync. Run supabase-schema.sql, then retry in a few seconds.";
  }

  if (message.includes("Bucket not found")) {
    return "Supabase storage is incomplete: create the entry-assets bucket by running the updated supabase-schema.sql.";
  }

  return message;
}

function normalizeSupabaseUrl(url) {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  return trimmed.replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
}

function getSupabaseConfigError(url, anonKey) {
  if (!url || !anonKey) {
    return "Create public/config.js with your Supabase URL and anon key.";
  }

  try {
    const parsed = new URL(url);
    const validHost = parsed.hostname.endsWith(".supabase.co");
    const validProtocol = parsed.protocol === "https:";
    if (!validProtocol || !validHost) {
      return "SUPABASE_URL must look like https://your-project.supabase.co";
    }
  } catch {
    return "SUPABASE_URL must be a valid HTTPS URL.";
  }

  if (!String(anonKey).startsWith("eyJ")) {
    return "SUPABASE_ANON_KEY does not look valid.";
  }

  return "";
}

function getTheme() {
  return state.settings.theme === "dark" ? "dark" : "light";
}

function applyTheme() {
  const theme = getTheme();
  document.body.dataset.theme = theme;
  document.getElementById("theme-copy").textContent = theme === "dark" ? "Focused dark mode" : "Warm light mode";
}

function setAuthMode(mode) {
  state.authMode = mode;
  document.querySelectorAll(".auth-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.authMode === mode));
  document.getElementById("auth-heading").textContent = mode === "login" ? "Welcome back" : "Create your workspace";
  document.getElementById("auth-subheading").textContent = mode === "login"
    ? "Sign in to your workspace."
    : "Create an account to sync your journal.";
  document.getElementById("auth-submit").textContent = mode === "login" ? "Login" : "Sign up";
  document.getElementById("auth-name").closest("div").style.display = mode === "signup" ? "block" : "none";
}

function setActivePage(page) {
  document.querySelectorAll(".page").forEach(pageEl => pageEl.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
  document.getElementById(`page-${page}`).classList.add("active");
  document.querySelector(`.nav-item[data-page="${page}"]`).classList.add("active");
}

function attachNavigation() {
  document.querySelectorAll(".nav-item").forEach(item => {
    item.addEventListener("click", () => setActivePage(item.dataset.page));
  });
}

function getSubjectAverage() {
  const values = SUBJECTS.map(subject => state.subjects[subject.name] ?? 0);
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function getStreak() {
  if (!state.entries.length) return 0;
  const set = new Set(state.entries.map(entry => entry.date));
  let streak = 0;
  const cursor = new Date();
  while (set.has(formatDate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function getCodeEntries() {
  return state.entries.filter(entry => entry.code && entry.code.trim());
}

function normalizeEntry(row) {
  return {
    id: row.id,
    date: row.entry_date,
    problem: row.problem_name,
    topic: row.topic,
    difficulty: row.difficulty,
    outcome: row.outcome,
    subject: row.related_subject,
    approach: row.approach,
    code: row.code_snippet,
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    note: row.quick_reflection,
    createdAt: row.created_at
  };
}

function renderSelectedFiles() {
  const el = document.getElementById("selected-files");
  if (!el) return;
  if (!state.selectedFiles.length) {
    el.innerHTML = "";
    return;
  }

  el.innerHTML = state.selectedFiles.map(file => `
    <div class="attachment-chip">${file.name} • ${Math.round(file.size / 1024)} KB</div>
  `).join("");
}

function validateSelectedFiles(files) {
  if (files.length > MAX_ATTACHMENTS) {
    return `You can attach up to ${MAX_ATTACHMENTS} files.`;
  }

  let totalSize = 0;
  for (const file of files) {
    const isPdf = file.type === "application/pdf";
    const isImage = file.type.startsWith("image/");
    if (!isPdf && !isImage) {
      return "Only images and PDFs are allowed.";
    }
    totalSize += file.size;
  }

  if (totalSize > MAX_TOTAL_SIZE_BYTES) {
    return "Total size exceeds 10 MB.";
  }

  return "";
}

async function uploadAttachments(files) {
  if (!files.length) return [];

  const uploads = [];
  for (const file of files) {
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${state.user.id}/${crypto.randomUUID()}-${cleanName}`;
    const { error } = await supabase.storage.from(ATTACHMENT_BUCKET).upload(path, file, {
      upsert: false,
      contentType: file.type
    });

    if (error) throw error;

    uploads.push({
      name: file.name,
      path,
      size: file.size,
      type: file.type
    });
  }

  return uploads;
}

function renderAttachmentLinks(attachments, entryId) {
  if (!attachments?.length) return "";
  return `
    <div class="attachment-links">
      ${attachments.map((attachment, index) => `
        <button
          class="attachment-link"
          type="button"
          data-attachment-path="${attachment.path}"
          data-attachment-name="${attachment.name}"
          data-entry-id="${entryId}"
          data-attachment-index="${index}"
        >
          ${attachment.type === "application/pdf" ? "PDF" : "Image"} • ${attachment.name}
        </button>
      `).join("")}
    </div>
  `;
}

async function openAttachment(path) {
  const { data, error } = await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrl(path, 60);
  if (error) throw error;
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
}

function attachAttachmentActions(container) {
  container.querySelectorAll("[data-attachment-path]").forEach(button => {
    button.addEventListener("click", async () => {
      try {
        await openAttachment(button.dataset.attachmentPath);
      } catch (error) {
        setStatus("entry-status", formatSupabaseError(error), true);
      }
    });
  });
}

function renderOverview() {
  const latest = state.entries[0];
  const codeEntries = getCodeEntries();
  const subjectAverage = getSubjectAverage();

  document.getElementById("metric-problems-total").textContent = state.entries.length;
  document.getElementById("metric-code-total").textContent = codeEntries.length;
  document.getElementById("metric-subject-avg").textContent = `${subjectAverage}%`;
  document.getElementById("overview-problems").textContent = state.entries.length;
  document.getElementById("overview-code").textContent = codeEntries.length;
  document.getElementById("overview-subjects").textContent = SUBJECTS.length;
  document.getElementById("daily-streak").textContent = getStreak();
  document.getElementById("account-state").textContent = latest
    ? `${latest.date} • ${latest.difficulty} • ${latest.outcome}`
    : "Nothing logged yet.";

  document.getElementById("profile-card").innerHTML = latest
    ? `
      <div class="subject-topline">
        <div>
          <strong>${latest.problem}</strong>
          <div class="card-note">${latest.topic || "Topic not added"}</div>
        </div>
        <div class="subject-must">${latest.difficulty}</div>
      </div>
      <p class="card-note">${latest.approach || latest.note || "No approach notes saved yet."}</p>
    `
    : `<div class="empty">Start with a problem entry in the journal.</div>`;

  document.getElementById("hero-title").textContent = latest
    ? "Your prep history now captures thinking, not just counts."
    : "Log the problem, your approach, and the code worth revisiting.";
  document.getElementById("hero-copy").textContent = latest
    ? "A good revision system stores the why behind the solution, not just a solved badge."
    : "This board focuses on what helps later: what you solved, how you thought, and the implementation you may want to review again.";

  document.getElementById("sidebar-note").textContent = latest
    ? `${state.entries.length} entries synced. ${codeEntries.length} have code saved for revision.`
    : "Write down what you solved, how you thought, and the code worth revisiting.";
}

function renderJournal() {
  const el = document.getElementById("journal-list");
  document.getElementById("journal-count").textContent = state.entries.length ? `${state.entries.length} saved` : "No entries yet";

  if (!state.entries.length) {
    el.innerHTML = `<div class="empty">No problem entries yet.</div>`;
    return;
  }

  el.innerHTML = state.entries.map(entry => `
    <div class="journal-entry">
      <div class="journal-entry-top">
        <div>
          <strong>${entry.problem}</strong>
          <div class="card-note">${formatDisplayDate(entry.date)} • ${entry.topic || "No topic"} • ${entry.difficulty}</div>
        </div>
        <div class="journal-badges">
          <span class="subject-must">${entry.outcome}</span>
          ${entry.code ? `<span class="subject-must">Code saved</span>` : ""}
        </div>
      </div>
      ${entry.approach ? `<p class="journal-approach">${entry.approach}</p>` : ""}
      ${entry.note ? `<div class="card-note">${entry.note}</div>` : ""}
      ${renderAttachmentLinks(entry.attachments, entry.id)}
    </div>
  `).join("");
  attachAttachmentActions(el);
}

function renderSubjects() {
  const container = document.getElementById("subjects-list");
  container.innerHTML = SUBJECTS.map(subject => {
    const value = state.subjects[subject.name] ?? 0;
    return `
      <div class="subject-item">
        <div>
          <div class="subject-topline">
            <strong>${subject.name}</strong>
            <span class="subject-must">${subject.must ? "Must do" : "Support"}</span>
          </div>
          <p class="card-note">${subject.topics}</p>
          <div class="prog-item">
            <div class="prog-label"><span>Confidence</span><span>${value}%</span></div>
            <div class="prog-track"><div class="prog-fill ${subject.must ? "green" : "amber"}" style="width:${value}%"></div></div>
          </div>
        </div>
        <input class="subject-range" type="range" min="0" max="100" step="5" value="${value}" data-subject-name="${subject.name}">
      </div>
    `;
  }).join("");

  container.querySelectorAll(".subject-range").forEach(input => {
    input.addEventListener("change", event => updateSubjectProgress(event.target.dataset.subjectName, Number(event.target.value)));
  });
}

function renderVault() {
  const container = document.getElementById("vault-list");
  const codeEntries = getCodeEntries();
  const latestCode = codeEntries[0];

  document.getElementById("vault-count").textContent = codeEntries.length;
  document.getElementById("daily-streak-page").textContent = getStreak();
  document.getElementById("vault-latest-topic").textContent = latestCode?.topic || "-";

  if (!codeEntries.length) {
    container.innerHTML = `<div class="empty">No saved code snippets yet.</div>`;
    return;
  }

  container.innerHTML = codeEntries.map(entry => `
    <div class="vault-entry" data-vault-entry>
      <div class="journal-entry-top">
        <div>
          <strong>${entry.problem}</strong>
          <div class="card-note">${formatDisplayDate(entry.date)} • ${entry.topic || "No topic"} • ${entry.difficulty}</div>
        </div>
        <div class="journal-badges">
          <span class="subject-must">${entry.outcome}</span>
          <button class="vault-toggle" type="button" data-vault-toggle aria-expanded="false">Expand</button>
        </div>
      </div>
      <div class="vault-details hidden">
        ${entry.approach ? `<p class="journal-approach">${entry.approach}</p>` : ""}
        ${entry.note ? `<div class="card-note vault-note">${entry.note}</div>` : ""}
        ${renderAttachmentLinks(entry.attachments, entry.id)}
        <pre class="code-block"><code>${escapeHtml(entry.code)}</code></pre>
      </div>
    </div>
  `).join("");

  container.querySelectorAll("[data-vault-toggle]").forEach(button => {
    button.addEventListener("click", () => {
      const entry = button.closest("[data-vault-entry]");
      const details = entry.querySelector(".vault-details");
      const isOpen = !details.classList.contains("hidden");
      details.classList.toggle("hidden", isOpen);
      button.textContent = isOpen ? "Expand" : "Minimise";
      button.setAttribute("aria-expanded", String(!isOpen));
    });
  });
  attachAttachmentActions(container);
}

function renderAll() {
  renderOverview();
  renderJournal();
  renderSubjects();
  renderVault();
  document.getElementById("phase-label").textContent = "Synced workspace";
}

function toggleAuthUI(isSignedIn) {
  document.getElementById("auth-shell").classList.toggle("hidden", isSignedIn);
  document.getElementById("app-shell").classList.toggle("hidden", !isSignedIn);
}

function setStatus(id, text, isError = false) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.classList.toggle("status-error", isError);
}

async function loadProfileAndData() {
  if (!state.user) return;

  const [{ data: profileRows, error: profileError }, { data: entryRows, error: entryError }, { data: subjectRows, error: subjectError }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", state.user.id).limit(1),
    supabase.from("journal_entries").select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("subject_progress").select("*")
  ]);

  if (profileError || entryError || subjectError) {
    throw profileError || entryError || subjectError;
  }

  state.profile = profileRows?.[0] || null;
  state.entries = (entryRows || []).map(normalizeEntry);
  state.subjects = {};
  (subjectRows || []).forEach(row => {
    state.subjects[row.subject_name] = row.confidence;
  });

  document.getElementById("brand-name").textContent = state.profile?.display_name || state.user.email?.split("@")[0] || "Workspace";
  renderAll();
}

async function ensureProfile(displayName = "") {
  if (!state.user) return;

  const payload = {
    id: state.user.id,
    email: state.user.email,
    display_name: displayName || state.user.user_metadata?.display_name || state.user.email?.split("@")[0] || "User"
  };

  const { error } = await supabase.from("profiles").upsert(payload);
  if (error) throw error;
}

async function handleAuthSubmit() {
  if (!supabaseConfigured) {
    setStatus("auth-status", supabaseConfigError, true);
    return;
  }

  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const displayName = document.getElementById("auth-name").value.trim();

  if (!email || !password) {
    setStatus("auth-status", "Email and password are required.", true);
    return;
  }

  setStatus("auth-status", state.authMode === "login" ? "Signing in..." : "Creating account...");

  if (state.authMode === "signup") {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } }
    });

    if (error) {
      setStatus("auth-status", error.message, true);
      return;
    }

    if (data.user) {
      setStatus("auth-status", data.session ? "Account created. Loading workspace..." : "Check your email to confirm your account.");
    }
    return;
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    setStatus("auth-status", error.message, true);
    return;
  }
  setStatus("auth-status", "Signed in. Loading workspace...");
}

async function updateSubjectProgress(subjectName, confidence) {
  if (!state.user) return;
  state.subjects[subjectName] = confidence;
  renderAll();

  const { error } = await supabase.from("subject_progress").upsert({
    user_id: state.user.id,
    subject_name: subjectName,
    confidence
  });

  if (error) {
    setStatus("entry-status", formatSupabaseError(error), true);
  }
}

async function saveProblemEntry() {
  if (!state.user) return;

  const problem = document.getElementById("entry-problem").value.trim();
  if (!problem) {
    setStatus("entry-status", "Problem name is required.", true);
    return;
  }

  const payload = {
    user_id: state.user.id,
    entry_date: document.getElementById("entry-date").value || formatDate(new Date()),
    problem_name: problem,
    topic: document.getElementById("entry-topic").value.trim(),
    difficulty: document.getElementById("entry-difficulty").value,
    outcome: document.getElementById("entry-outcome").value,
    related_subject: document.getElementById("entry-subject-link").value || null,
    approach: document.getElementById("entry-approach").value.trim(),
    code_snippet: document.getElementById("entry-code").value,
    attachments: [],
    quick_reflection: document.getElementById("entry-note").value.trim()
  };

  setStatus("entry-status", "Saving entry...");
  try {
    payload.attachments = await uploadAttachments(state.selectedFiles);
  } catch (error) {
    setStatus("entry-status", formatSupabaseError(error), true);
    return;
  }

  const { data, error } = await supabase.from("journal_entries").insert(payload).select().single();

  if (error) {
    setStatus("entry-status", formatSupabaseError(error), true);
    return;
  }

  state.entries.unshift(normalizeEntry(data));
  state.entries.sort((a, b) => b.date.localeCompare(a.date) || new Date(b.createdAt) - new Date(a.createdAt));
  renderAll();

  document.getElementById("entry-problem").value = "";
  document.getElementById("entry-topic").value = "";
  document.getElementById("entry-approach").value = "";
  document.getElementById("entry-code").value = "";
  document.getElementById("entry-note").value = "";
  document.getElementById("entry-subject-link").value = "";
  document.getElementById("entry-outcome").value = "Solved";
  document.getElementById("entry-difficulty").value = "Medium";
  document.getElementById("entry-files").value = "";
  state.selectedFiles = [];
  renderSelectedFiles();
  setStatus("entry-status", "Entry saved.");
}

async function handleSession(session) {
  state.session = session;
  state.user = session?.user || null;
  toggleAuthUI(Boolean(state.user));

  if (!state.user) {
    state.profile = null;
    state.entries = [];
    state.subjects = {};
    return;
  }

  try {
    await ensureProfile();
    await loadProfileAndData();
  } catch (error) {
    setStatus("auth-status", error.message || String(error), true);
  }
}

function attachActions() {
  document.getElementById("theme-toggle").addEventListener("click", () => {
    state.settings.theme = getTheme() === "dark" ? "light" : "dark";
    save("progress_hq_settings", state.settings);
    applyTheme();
  });

  document.querySelectorAll(".auth-tab").forEach(tab => {
    tab.addEventListener("click", () => setAuthMode(tab.dataset.authMode));
  });

  document.getElementById("entry-files").addEventListener("change", event => {
    const files = Array.from(event.target.files || []);
    const error = validateSelectedFiles(files);
    if (error) {
      state.selectedFiles = [];
      event.target.value = "";
      renderSelectedFiles();
      setStatus("entry-status", error, true);
      return;
    }
    state.selectedFiles = files;
    renderSelectedFiles();
    setStatus("entry-status", "Files ready to upload.");
  });

  document.getElementById("auth-submit").addEventListener("click", handleAuthSubmit);
  document.getElementById("save-entry").addEventListener("click", saveProblemEntry);
  document.getElementById("sign-out-button").addEventListener("click", async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  });
}

async function initAuth() {
  if (!supabaseConfigured) {
    setStatus("auth-status", supabaseConfigError, true);
    return;
  }

  const { data: sessionData } = await supabase.auth.getSession();
  await handleSession(sessionData.session);

  supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      handleSession(session);
    }, 0);
  });
}

function init() {
  applyTheme();
  document.getElementById("today-date").textContent = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric"
  });
  document.getElementById("entry-date").value = formatDate(new Date());
  attachNavigation();
  attachActions();
  setAuthMode("login");
  renderSelectedFiles();
  renderAll();
  initAuth();
}

init();
