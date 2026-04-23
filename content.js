// ── Hardcode your API key here so you never need to paste it in the UI ──
const HARDCODED_API_KEY = "ed3be964-65a3-44a7-9879-0209fd604d3a"; // e.g. "sk-your-key-here"
// ────────────────────────────────────────────────────────────────────────

const ROOT_ID = "ai-voice-study-assistant-root";
const TOGGLE_MESSAGE = "AI_VOICE_STUDY_ASSISTANT_TOGGLE_OVERLAY";

function safeText(str) {
  return typeof str === "string" ? str : "";
}

function getStored(keys) {
  return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
}

function setStored(data) {
  return new Promise((resolve) => chrome.storage.local.set(data, resolve));
}

function isMeetingPage() {
  const host = window.location.host.toLowerCase();
  const meetingHosts = [
    "meet.google.com",
    "zoom.us",
    "teams.microsoft.com",
    "webex.com",
    "gotomeeting.com",
    "bluejeans.com",
    "hopin.com",
    "whereby.com"
  ];
  return meetingHosts.some((m) => host.includes(m));
}

function createOverlay() {
  if (document.getElementById(ROOT_ID)) return;

  const root = document.createElement("div");
  root.id = ROOT_ID;

  if (isMeetingPage()) {
    root.style.display = "none";
  }

  root.innerHTML = `
    <div class="aivsa-drop" id="aivsa-drop" data-open="false"></div>

    <div class="aivsa-sheet" id="aivsa-sheet" role="dialog" aria-label="AI Voice Study Assistant settings" data-open="false">
      <div class="aivsa-sheet-row">
        <div class="aivsa-field">
          <label class="aivsa-label" for="aivsa-model">Model</label>
          <input id="aivsa-model" class="aivsa-input" type="text" placeholder="Meta-Llama-3.1-8B-Instruct" />
        </div>
      </div>

      <div class="aivsa-minirow">
        <button class="aivsa-mic-btn" type="button" data-aivsa-mic aria-label="Start voice">🎤</button>
      </div>
    </div>

    <div class="aivsa-bar" aria-label="AI Voice Study Assistant">
      <span class="aivsa-drag" data-aivsa-drag title="Drag to move">⠿</span>
      <button class="aivsa-plus" type="button" data-aivsa-plus aria-label="Toggle transparency">+</button>
      <div class="aivsa-transparency-panel" data-aivsa-transparency-panel aria-hidden="true">
        <input id="aivsa-opacity" class="aivsa-range" type="range" min="0" max="0.95" step="0.05" value="0" />
        <div class="aivsa-value" id="aivsa-opacity-value">0%</div>
      </div>
      <button class="aivsa-mic-btn" type="button" data-aivsa-mic aria-label="Start voice">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 14 0h-2zm-5 8a7 7 0 0 0 7-7h2a9 9 0 0 1-18 0h2a7 7 0 0 0 7 7z" />
        </svg>
      </button>
      <input id="aivsa-question" class="aivsa-inputbar" type="text" placeholder="Ask AI" />
      <button class="aivsa-send" type="button" data-aivsa-ask aria-label="Send">↑</button>
    </div>
  `;

  document.documentElement.appendChild(root);

  const sheet = root.querySelector("#aivsa-sheet");
  const drop = root.querySelector("#aivsa-drop");
  const plusBtn = root.querySelector("[data-aivsa-plus]");
  const transparencyPanel = root.querySelector("[data-aivsa-transparency-panel]");
  const modelInput = root.querySelector("#aivsa-model");
  const questionInput = root.querySelector("#aivsa-question");
  const opacityRange = root.querySelector("#aivsa-opacity");
  const opacityValue = root.querySelector("#aivsa-opacity-value");
  const micBtn = root.querySelector(".aivsa-bar [data-aivsa-mic]");
  const askBtn = root.querySelector("[data-aivsa-ask]");
  const dragHandle = root.querySelector("[data-aivsa-drag]");

  // ── Drag to move ──────────────────────────────────────────────────────
  let dragging = false;
  let dragOffX = 0, dragOffY = 0;

  dragHandle.addEventListener("mousedown", (e) => {
    dragging = true;
    const rect = root.getBoundingClientRect();
    dragOffX = e.clientX - rect.left;
    dragOffY = e.clientY - rect.top;
    root.style.transform = "none";
    root.style.left = rect.left + "px";
    root.style.top = rect.top + "px";
    root.style.bottom = "auto";
    root.style.right = "auto";
    e.preventDefault();
  });

  document.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    root.style.left = (e.clientX - dragOffX) + "px";
    root.style.top = (e.clientY - dragOffY) + "px";
  });

  document.addEventListener("mouseup", () => { dragging = false; });

  // ── Transparency ──────────────────────────────────────────────────────
  function setOverlayOpacity(alpha) {
    const clamped = Math.max(0, Math.min(0.95, Number(alpha) || 0));
    root.style.setProperty("--aivsa-sheet-alpha", String(clamped));
    root.style.setProperty("--aivsa-bar-alpha", String(clamped));
    root.style.opacity = `${1 - clamped}`;
    opacityRange.value = String(clamped);
    opacityValue.textContent = `${Math.round(clamped * 100)}%`;
  }

  // ── Transparency toggle ───────────────────────────────────────────────
  function setOpen(next) { sheet.dataset.open = next ? "true" : "false"; }
  function isOpen() { return sheet.dataset.open === "true"; }
  function toggleOpen() { setOpen(!isOpen()); }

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

  document.addEventListener("click", (e) => {
    if (!plusBtn.contains(e.target) && !transparencyPanel.contains(e.target)) {
      setTransparencyVisible(false);
    }
  });

  // ── Answer drop ───────────────────────────────────────────────────────
  function showAnswer(msg) {
    drop.textContent = safeText(msg);
    drop.dataset.open = "true";
  }

  function closeDrop() { drop.dataset.open = "false"; }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeDrop();
  });

  document.addEventListener("click", (e) => {
    if (!root.contains(e.target)) closeDrop();
  });

  // ── Persist settings ──────────────────────────────────────────────────
  (async () => {
    const saved = await getStored(["sambanovaModel", "panelOpacity"]);
    modelInput.value = saved?.sambanovaModel || "Meta-Llama-3.1-8B-Instruct";
    setOverlayOpacity(saved?.panelOpacity ?? 0.25);
  })();

  modelInput.addEventListener("input", async () => {
    await setStored({ sambanovaModel: modelInput.value.trim() });
  });

  opacityRange.addEventListener("input", async () => {
    setOverlayOpacity(opacityRange.value);
    await setStored({ panelOpacity: opacityRange.value });
  });

  // If user switches away/from meeting contexts in same tab, keep visibility accurate.
  new MutationObserver(() => {
    root.style.display = isMeetingPage() ? "none" : "block";
  }).observe(document.documentElement, { childList: false, subtree: false });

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
  }

  micBtn.addEventListener("click", () => {
    if (!recognition) return;
    if (isListening) { recognition.stop(); return; }
    try {
      recognition.start();
    } catch (error) {
      showAnswer(`Speech recognition could not start: ${error?.message || String(error)}`);
    }
  });

  // ── Ask AI ────────────────────────────────────────────────────────────
  async function askAi() {
    const question = questionInput.value.trim();
    const apiKey = HARDCODED_API_KEY;
    const model = modelInput.value.trim() || "Meta-Llama-3.1-8B-Instruct";

    if (!question) { showAnswer("Type a question first."); return; }
    if (!apiKey) { showAnswer("Set HARDCODED_API_KEY in content.js first."); return; }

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

  root.__aivsa = { toggleOpen, setOpen, isOpen };
}

function toggleOverlayVisibility() {
  createOverlay();
  const root = document.getElementById(ROOT_ID);
  if (!root?.__aivsa) return;
  root.__aivsa.toggleOpen();
}

createOverlay();

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === TOGGLE_MESSAGE) toggleOverlayVisibility();
});
