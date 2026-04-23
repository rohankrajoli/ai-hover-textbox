// ── Hardcode your API key here so you never need to paste it in the UI ──
const HARDCODED_API_KEY = "ed3be964-65a3-44a7-9879-0209fd604d3a"; // e.g. "sk-your-key-here"
// ────────────────────────────────────────────────────────────────────────

function safeText(str) {
  return typeof str === "string" ? str : "";
}

function getStored(keys) {
  return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
}

function setStored(data) {
  return new Promise((resolve) => chrome.storage.local.set(data, resolve));
}

const sheet = document.getElementById("aivsa-sheet");
const drop = document.getElementById("aivsa-drop");
const plusBtn = document.getElementById("aivsa-plus");
const transparencyPanel = document.getElementById("aivsa-transparency-panel");
const modelInput = document.getElementById("aivsa-model");
const questionInput = document.getElementById("aivsa-question");
const opacityRange = document.getElementById("aivsa-opacity");
const opacityValue = document.getElementById("aivsa-opacity-value");
const micBtn = document.getElementById("aivsa-mic");
const askBtn = document.getElementById("aivsa-ask");

// ── Transparency toggle ───────────────────────────────────────────────
function setTransparencyVisible(open) {
  transparencyPanel.classList.toggle("open", open);
  plusBtn.classList.toggle("active", open);
  transparencyPanel.setAttribute("aria-hidden", (!open).toString());
}

plusBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const open = !transparencyPanel.classList.contains("open");
  setTransparencyVisible(open);
});

// close transparency panel when clicking outside
document.addEventListener("click", (e) => {
  if (!plusBtn.contains(e.target) && !transparencyPanel.contains(e.target)) {
    setTransparencyVisible(false);
  }
});

// ── Transparency (persisted for reuse) ───────────────────────────────
function setOpacity(alpha) {
  const clamped = Math.max(0, Math.min(0.95, Number(alpha) || 0));
  opacityRange.value = String(clamped);
  opacityValue.textContent = `${Math.round(clamped * 100)}%`;
  const app = document.getElementById("app");
  if (app) app.style.opacity = `${1 - clamped}`;
}

// ── Answer area ───────────────────────────────────────────────────────
function showAnswer(msg) {
  drop.textContent = safeText(msg);
  drop.dataset.open = "true";
}

function closeDrop() { drop.dataset.open = "false"; }

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDrop();
});

// ── Persist settings ──────────────────────────────────────────────────
(async () => {
  const saved = await getStored(["sambanovaModel", "panelOpacity"]);
  modelInput.value = saved?.sambanovaModel || "Meta-Llama-3.1-8B-Instruct";
  setOpacity(saved?.panelOpacity || 0);
})();

modelInput.addEventListener("input", async () => {
  await setStored({ sambanovaModel: modelInput.value.trim() });
});

opacityRange.addEventListener("input", async () => {
  setOpacity(opacityRange.value);
  await setStored({ panelOpacity: opacityRange.value });
});

// ── Voice ─────────────────────────────────────────────────────────────
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let isListening = false;
let recognition = null;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.addEventListener("start", () => {
    isListening = true;
    micBtn.classList.add("listening");
    showAnswer("Listening...");
  });

  recognition.addEventListener("result", async (event) => {
    const spokenText = event.results?.[0]?.[0]?.transcript || "";
    if (spokenText) {
      questionInput.value = spokenText;
      closeDrop();
      await askAi();
    }
  });

  recognition.addEventListener("error", (event) => {
    showAnswer(`Speech recognition error: ${event.error || "unknown"}`);
  });

  recognition.addEventListener("end", () => {
    isListening = false;
    micBtn.classList.remove("listening");
  });
} else {
  micBtn.disabled = true;
  micBtn.textContent = "🎤";
  showAnswer("Speech recognition not supported in this browser.");
}

if (micBtn) {
  micBtn.addEventListener("click", () => {
    if (!recognition) {
      showAnswer("Speech recognition is unavailable.");
      return;
    }
    if (isListening) { recognition.stop(); return; }
    try {
      recognition.start();
    } catch (error) {
      showAnswer(`Speech recognition could not start: ${error?.message || String(error)}`);
      console.error(error);
    }
  });
}

// ── Ask AI ────────────────────────────────────────────────────────────
async function askAi() {
  const question = questionInput.value.trim();
  const apiKey = HARDCODED_API_KEY;
  const model = modelInput.value.trim() || "Meta-Llama-3.1-8B-Instruct";

  if (!question) { showAnswer("Type a question first."); return; }
  if (!apiKey) { showAnswer("Set HARDCODED_API_KEY in popup.js first."); return; }

  showAnswer("Thinking...");
  askBtn.disabled = true;

  try {
    const response = await fetch("https://api.sambanova.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        messages: [
          { role: "system", content: "You are a helpful study assistant. Give clear, concise answers." },
          { role: "user", content: question }
        ],
        model,
        stream: false,
        temperature: 0
      })
    });

    const rawText = await response.text();
    let data = null;
    try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }

    if (!response.ok) {
      const errorMessage = data?.error?.message || data?.message || rawText || `Request failed with status ${response.status}.`;
      throw new Error(errorMessage);
    }

    showAnswer(data?.choices?.[0]?.message?.content || "No answer returned.");
  } catch (error) {
    showAnswer(`Error: ${error?.message || String(error)}`);
  } finally {
    askBtn.disabled = false;
  }
}

askBtn.addEventListener("click", askAi);
questionInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); askAi(); }
});
