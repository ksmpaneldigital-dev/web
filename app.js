const state = {
  status: null,
  selectedVideo: null, // { name, source, url, size_mb, has_srt, srt_name }
  selectedSrt: null,   // { name, source }
  activeJobId: null,
  eventSource: null,
  segments: [],
  pollTimer: null,
};

const $ = (id) => document.getElementById(id);

function toast(msg, kind = "ok") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $("toastHost").appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function fmtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = (s % 60).toFixed(1).padStart(4, "0");
  return `${String(m).padStart(2, "0")}:${r}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function fetchStatus() {
  const res = await fetch("/api/status");
  if (!res.ok) throw new Error("Cannot load status");
  const data = await res.json();
  state.status = data;
  renderEnginePills(data.engines);
  populateLanguageSelects(data.languages, data.config);
  renderVideoLibrary(data.videos);
  renderOutputs(data.outputs);
  applyQuickConfig(data.config);
  fillSettingsForm(data);
}

function renderEnginePills(eng) {
  const items = [
    { label: "Gemini", ready: eng.gemini },
    { label: "OpenAI", ready: eng.openai },
    { label: "Free", ready: eng.free_translate },
    { label: "Edge-TTS", ready: eng.edge_tts },
  ];
  $("enginePills").innerHTML = items
    .map(
      (x) => `<span class="pill ${x.ready ? "ready" : ""}"><span class="dot"></span>${escapeHtml(x.label)}</span>`
    )
    .join("");
}

function populateLanguageSelects(langs, cfg) {
  const makeOptions = (includeAuto) =>
    Object.entries(langs)
      .filter(([code]) => includeAuto || code !== "auto")
      .map(([code, label]) => `<option value="${escapeHtml(code)}">${escapeHtml(label)}</option>`)
      .join("");

  if (!$("quickTarget").options.length) {
    $("quickTarget").innerHTML = makeOptions(false);
    $("cfgTarget").innerHTML = makeOptions(false);
    $("cfgSource").innerHTML = makeOptions(true);
  }
  $("quickTarget").value = cfg.target_lang || "km";
  $("cfgTarget").value = cfg.target_lang || "km";
  $("cfgSource").value = cfg.source_lang || "auto";
}

function applyQuickConfig(cfg) {
  $("quickMode").value = cfg.mode || "both";
  if ([...$("quickVoice").options].some((o) => o.value === cfg.voice)) {
    $("quickVoice").value = cfg.voice;
  }
}

function fillSettingsForm(data) {
  const cfg = data.config;
  $("cfgSource").value = cfg.source_lang;
  $("cfgTarget").value = cfg.target_lang;
  $("cfgStt").value = cfg.stt_engine;
  $("cfgTranslator").value = cfg.translator_engine;
  $("cfgVoice").value = cfg.voice;
  $("cfgMode").value = cfg.mode;
  const pct = Math.round((cfg.original_volume ?? 0.15) * 100);
  $("cfgVolume").value = pct;
  $("cfgVolLabel").textContent = `${pct}%`;
  $("cfgBurn").checked = Boolean(cfg.burn_subtitles);
  $("geminiKeyState").textContent = data.api_keys.gemini_set ? "● បានរក្សាទុក" : "";
  $("openaiKeyState").textContent = data.api_keys.openai_set ? "● បានរក្សាទុក" : "";
}

function renderVideoLibrary(videos) {
  const box = $("videoLibrary");
  if (!videos.length) {
    box.innerHTML = `<span class="muted">មិនទាន់មានវីដេអូក្នុងថត KHMER ទេ — សូម upload ខាងលើ</span>`;
    return;
  }
  box.innerHTML = videos
    .map((v, i) => {
      const selected = state.selectedVideo && state.selectedVideo.name === v.name && state.selectedVideo.source === v.source;
      return `
        <button type="button" class="video-chip ${selected ? "selected" : ""}" data-idx="${i}">
          <span>🎬 ${escapeHtml(v.name)}</span>
          <span class="muted">${v.size_mb} MB</span>
          ${v.has_srt ? `<span class="chip-tag">.SRT</span>` : ""}
        </button>`;
    })
    .join("");

  box.querySelectorAll(".video-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = videos[Number(btn.dataset.idx)];
      selectVideo(v);
    });
  });

  if (!state.selectedVideo && videos.length === 1) {
    selectVideo(videos[0]);
  }
}

function selectVideo(v) {
  state.selectedVideo = v;
  $("selectedVideoLabel").textContent = v.name;
  $("selectedVideoMeta").textContent = `${v.size_mb} MB · ${v.source}${v.has_srt ? ` · មាន ${v.srt_name}` : ""}`;
  $("origNameLabel").textContent = v.name;
  $("originalVideo").src = v.url;
  $("origEmpty").classList.add("hidden");
  renderVideoLibrary(state.status?.videos || []);
}

function renderOutputs(outputs) {
  const box = $("outputsList");
  if (!outputs.length) {
    box.innerHTML = `<p class="muted">មិនទាន់មានឯកសារលទ្ធផលទេ។</p>`;
    return;
  }
  box.innerHTML = outputs
    .map(
      (f) => `
      <div class="output-item">
        <div class="output-item-info">
          <span class="output-item-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
          <span class="output-item-meta">${f.ext.toUpperCase()} · ${f.size_mb} MB</span>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          ${f.ext === "mp4" ? `<button type="button" class="btn btn-secondary btn-sm" data-play="${escapeHtml(f.url)}" data-name="${escapeHtml(f.name)}">▶</button>` : ""}
          <a class="btn btn-ghost btn-sm" href="${escapeHtml(f.download_url)}" download>↓</a>
        </div>
      </div>`
    )
    .join("");

  box.querySelectorAll("[data-play]").forEach((btn) => {
    btn.addEventListener("click", () => {
      showOutputVideo(btn.dataset.play, btn.dataset.name);
      switchMobilePane("output");
      $("previewCard").scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });
}

function showOutputVideo(url, name) {
  $("outputVideo").src = `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
  $("outNameLabel").textContent = name || "output.mp4";
  $("outEmpty").classList.add("hidden");
}

function uploadFile(file, isSrt = false) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const wrap = $("uploadProgressWrap");
    const bar = $("uploadProgressBar");
    const txt = $("uploadProgressText");
    wrap.classList.remove("hidden");
    xhr.open("POST", `/api/upload?filename=${encodeURIComponent(file.name)}`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const pct = Math.round((ev.loaded / ev.total) * 100);
        bar.style.width = `${pct}%`;
        txt.textContent = `${isSrt ? "SRT" : "Video"} ${pct}%`;
      }
    };
    xhr.onload = () => {
      wrap.classList.add("hidden");
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 400 || !data.ok) return reject(new Error(data.error || "Upload failed"));
        resolve(data);
      } catch {
        reject(new Error("Invalid upload response"));
      }
    };
    xhr.onerror = () => {
      wrap.classList.add("hidden");
      reject(new Error("Network error while uploading"));
    };
    xhr.send(file);
  });
}

async function handleVideoUpload(file) {
  if (!file) return;
  try {
    toast(`កំពុងផ្ទុកឡើង ${file.name}...`);
    const uploaded = await uploadFile(file, false);
    await fetchStatus();
    selectVideo(uploaded);
    toast(`បានផ្ទុកឡើង ${uploaded.name}`);
  } catch (err) {
    toast(err.message, "err");
  }
}

async function handleSrtUpload(file) {
  if (!file) return;
  try {
    const uploaded = await uploadFile(file, true);
    state.selectedSrt = { name: uploaded.name, source: "upload" };
    $("srtName").textContent = uploaded.name;
    $("btnClearSrt").classList.remove("hidden");
    toast(`បានភ្ជាប់ ${uploaded.name}`);
  } catch (err) {
    toast(err.message, "err");
  }
}

function setButtonsBusy(busy) {
  $("btnAutoStart").disabled = busy;
  $("btnPrepareEdit").disabled = busy;
  $("btnRenderEdited").disabled = busy;
}

function collectOverrides() {
  return {
    target_lang: $("quickTarget").value,
    voice: $("quickVoice").value,
    mode: $("quickMode").value,
  };
}

async function startJob(prepareOnly) {
  if (!state.selectedVideo) {
    toast("សូមជ្រើស ឬ upload វីដេអូជាមុនសិន!", "err");
    return;
  }
  setButtonsBusy(true);
  $("progressCard").classList.remove("hidden");
  $("downloadRow").classList.add("hidden");
  $("logConsole").textContent = "";
  $("progressCard").scrollIntoView({ behavior: "smooth", block: "nearest" });

  try {
    const res = await fetch("/api/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        video_name: state.selectedVideo.name,
        video_source: state.selectedVideo.source,
        srt_name: state.selectedSrt?.name || null,
        srt_source: state.selectedSrt?.source || "upload",
        overrides: collectOverrides(),
        prepare_only: prepareOnly,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to start");
    state.activeJobId = data.job_id;
    applyJobSnapshot(data.job);
    subscribeJobEvents(data.job_id);
  } catch (err) {
    setButtonsBusy(false);
    toast(err.message, "err");
    $("jobStatusBadge").textContent = "មានបញ្ហា";
    $("jobStatusBadge").className = "status-badge error";
    $("progressMessage").textContent = err.message;
  }
}

function subscribeJobEvents(jobId) {
  if (state.eventSource) state.eventSource.close();
  if (state.pollTimer) clearInterval(state.pollTimer);

  if (typeof EventSource !== "undefined") {
    const es = new EventSource(`/api/events/${jobId}`);
    state.eventSource = es;
    es.onmessage = (ev) => {
      try {
        const snap = JSON.parse(ev.data);
        applyJobSnapshot(snap);
        if (["done", "error", "editing"].includes(snap.status)) {
          es.close();
        }
      } catch {
        // ignore parse error
      }
    };
    es.onerror = () => {
      es.close();
      startPolling(jobId);
    };
  } else {
    startPolling(jobId);
  }
}

function startPolling(jobId) {
  if (state.pollTimer) clearInterval(state.pollTimer);
  state.pollTimer = setInterval(async () => {
    try {
      const res = await fetch(`/api/jobs/${jobId}`);
      if (!res.ok) return;
      const snap = await res.json();
      applyJobSnapshot(snap);
      if (["done", "error", "editing"].includes(snap.status)) {
        clearInterval(state.pollTimer);
      }
    } catch {
      // ignore transient error
    }
  }, 900);
}

function applyJobSnapshot(snap) {
  const badge = $("jobStatusBadge");
  const statusMap = {
    queued: ["រង់ចាំ", ""],
    running: ["កំពុងដំណើរការ", ""],
    editing: ["រង់ចាំកែ Subtitle", "editing"],
    done: ["រួចរាល់ ✔", "done"],
    error: ["មានបញ្ហា ✘", "error"],
  };
  const [label, cls] = statusMap[snap.status] || [snap.status, ""];
  badge.textContent = label;
  badge.className = `status-badge ${cls}`;

  $("progressMessage").textContent = snap.message || "";
  $("progressPercent").textContent = `${Math.round(snap.percent || 0)}%`;
  $("progressFill").style.width = `${Math.min(100, Math.max(0, snap.percent || 0))}%`;

  const currentStep = Number(snap.step || 0);
  document.querySelectorAll("#stepper li").forEach((li) => {
    const s = Number(li.dataset.step);
    li.classList.remove("active", "done");
    if (snap.status === "done" || s < currentStep) li.classList.add("done");
    else if (s === currentStep && snap.status === "running") li.classList.add("active");
    else if (s === currentStep && snap.status === "editing") li.classList.add("done");
  });

  if (Array.isArray(snap.logs)) {
    const con = $("logConsole");
    con.textContent = snap.logs.join("\n");
    con.scrollTop = con.scrollHeight;
  }

  if (snap.status === "editing" && Array.isArray(snap.segments)) {
    setButtonsBusy(false);
    state.segments = snap.segments.map((s) => ({ ...s }));
    renderSubtitleEditor();
    $("editorCard").classList.remove("hidden");
    $("editorCard").scrollIntoView({ behavior: "smooth", block: "start" });
    toast("រួចរាល់សម្រាប់កែ Subtitle!");
  } else if (snap.status === "done" && snap.result) {
    setButtonsBusy(false);
    if (Array.isArray(snap.segments) && snap.segments.length) {
      state.segments = snap.segments.map((s) => ({ ...s }));
      renderSubtitleEditor();
      $("editorCard").classList.remove("hidden");
    }
    showOutputVideo(snap.result.video_url, snap.result.video_name);
    renderDownloadButtons(snap.result);
    switchMobilePane("output");
    fetchStatus();
    toast(`បកប្រែរួចរាល់ក្នុង ${snap.result.elapsed_seconds}s!`);
  } else if (snap.status === "error") {
    setButtonsBusy(false);
    toast(snap.error || "មានបញ្ហាក្នុងការដំណើរការ", "err");
  }
}

function renderDownloadButtons(result) {
  const row = $("downloadRow");
  const btns = [
    `<a class="btn btn-primary btn-sm" href="${escapeHtml(result.video_download_url)}" download>↓ ទាញយក MP4</a>`,
    `<a class="btn btn-secondary btn-sm" href="${escapeHtml(result.srt_download_url)}" download>↓ .SRT</a>`,
  ];
  if (result.ass_download_url) {
    btns.push(`<a class="btn btn-secondary btn-sm" href="${escapeHtml(result.ass_download_url)}" download>↓ .ASS</a>`);
  }
  if (result.dub_download_url) {
    btns.push(`<a class="btn btn-secondary btn-sm" href="${escapeHtml(result.dub_download_url)}" download>↓ សំឡេង .WAV</a>`);
  }
  row.innerHTML = btns.join("");
  row.classList.remove("hidden");
}

function renderSubtitleEditor() {
  const query = $("subtitleSearch").value.trim().toLowerCase();
  const list = $("subtitleList");
  const filtered = state.segments
    .map((seg, idx) => ({ seg, idx }))
    .filter(({ seg }) => {
      if (!query) return true;
      return (
        (seg.text || "").toLowerCase().includes(query) ||
        (seg.translated || "").toLowerCase().includes(query)
      );
    });

  $("subtitleMeta").textContent = `បង្ហាញ ${filtered.length} / ${state.segments.length} ប្រយោគ`;

  list.innerHTML = filtered
    .map(
      ({ seg, idx }) => `
      <article class="sub-row" data-idx="${idx}">
        <div class="sub-row-head">
          <button type="button" class="cue-jump" data-seek="${seg.start}" title="រំកិលវីដេអូដើម">#${idx + 1} · ${fmtTime(seg.start)}</button>
          <input type="number" step="0.1" min="0" class="ts-input" data-field="start" value="${Number(seg.start).toFixed(2)}" aria-label="Start seconds">
          <span class="muted">→</span>
          <input type="number" step="0.1" min="0" class="ts-input" data-field="end" value="${Number(seg.end).toFixed(2)}" aria-label="End seconds">
          <button type="button" class="btn btn-danger btn-sm" data-del="${idx}" style="margin-left:auto">លុប</button>
        </div>
        <div class="sub-orig">${escapeHtml(seg.text)}</div>
        <textarea class="sub-trans" data-field="translated" placeholder="បញ្ចូលអត្ថបទបកប្រែ...">${escapeHtml(seg.translated || seg.text)}</textarea>
      </article>`
    )
    .join("");

  list.querySelectorAll(".sub-row").forEach((row) => {
    const idx = Number(row.dataset.idx);
    row.querySelectorAll("[data-field]").forEach((el) => {
      el.addEventListener("input", () => {
        const f = el.dataset.field;
        state.segments[idx][f] = f === "translated" ? el.value : parseFloat(el.value) || 0;
      });
    });
  });

  list.querySelectorAll("[data-seek]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const vid = $("originalVideo");
      if (vid.src) {
        vid.currentTime = Number(btn.dataset.seek) || 0;
        vid.play().catch(() => {});
        switchMobilePane("original");
      }
    });
  });

  list.querySelectorAll("[data-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.segments.splice(Number(btn.dataset.del), 1);
      renderSubtitleEditor();
    });
  });
}

async function renderFromEdited() {
  if (!state.activeJobId || !state.segments.length) return;
  setButtonsBusy(true);
  $("progressCard").classList.remove("hidden");
  $("progressCard").scrollIntoView({ behavior: "smooth", block: "nearest" });
  try {
    const res = await fetch(`/api/jobs/${state.activeJobId}/render`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segments: state.segments,
        overrides: collectOverrides(),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Render failed");
    subscribeJobEvents(state.activeJobId);
  } catch (err) {
    setButtonsBusy(false);
    toast(err.message, "err");
  }
}

function switchMobilePane(paneName) {
  document.querySelectorAll(".mobile-tabs .tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.pane === paneName);
  });
  document.querySelectorAll(".video-pane").forEach((p) => {
    p.classList.toggle("active", p.dataset.pane === paneName);
  });
}

function wireEvents() {
  const dz = $("dropzone");
  dz.addEventListener("click", () => $("videoFileInput").click());
  dz.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      $("videoFileInput").click();
    }
  });
  dz.addEventListener("dragover", (e) => {
    e.preventDefault();
    dz.classList.add("dragover");
  });
  dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      if (file.name.toLowerCase().endsWith(".srt")) handleSrtUpload(file);
      else handleVideoUpload(file);
    }
  });

  $("videoFileInput").addEventListener("change", (e) => handleVideoUpload(e.target.files?.[0]));
  $("btnPickSrt").addEventListener("click", () => $("srtFileInput").click());
  $("srtFileInput").addEventListener("change", (e) => handleSrtUpload(e.target.files?.[0]));
  $("btnClearSrt").addEventListener("click", () => {
    state.selectedSrt = null;
    $("srtName").textContent = "ស្វ័យប្រវត្តិ (STT)";
    $("btnClearSrt").classList.add("hidden");
  });

  $("btnAutoStart").addEventListener("click", () => startJob(false));
  $("btnPrepareEdit").addEventListener("click", () => startJob(true));
  $("btnRenderEdited").addEventListener("click", renderFromEdited);
  $("btnRefreshOutputs").addEventListener("click", () => fetchStatus().then(() => toast("បានធ្វើឱ្យស្រស់")));

  $("subtitleSearch").addEventListener("input", renderSubtitleEditor);
  $("btnAddCue").addEventListener("click", () => {
    const last = state.segments[state.segments.length - 1];
    const start = last ? Number(last.end) + 0.2 : 0;
    state.segments.push({
      index: state.segments.length + 1,
      start,
      end: start + 2.5,
      text: "",
      translated: "",
    });
    renderSubtitleEditor();
    $("subtitleList").scrollTop = $("subtitleList").scrollHeight;
  });

  document.querySelectorAll(".mobile-tabs .tab").forEach((t) => {
    t.addEventListener("click", () => switchMobilePane(t.dataset.pane));
  });

  // Settings Dialog
  const dlg = $("settingsDialog");
  $("btnOpenSettings").addEventListener("click", () => {
    if (state.status) fillSettingsForm(state.status);
    dlg.showModal();
  });
  $("btnCloseSettings").addEventListener("click", () => dlg.close());
  $("btnCancelSettings").addEventListener("click", () => dlg.close());
  $("cfgVolume").addEventListener("input", () => {
    $("cfgVolLabel").textContent = `${$("cfgVolume").value}%`;
  });

  $("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const payload = {
        config: {
          source_lang: $("cfgSource").value,
          target_lang: $("cfgTarget").value,
          stt_engine: $("cfgStt").value,
          translator_engine: $("cfgTranslator").value,
          voice: $("cfgVoice").value.trim() || "km-KH-PisethNeural",
          mode: $("cfgMode").value,
          original_volume: Number($("cfgVolume").value) / 100,
          burn_subtitles: $("cfgBurn").checked,
        },
        gemini_api_key: $("cfgGeminiKey").value.trim() || undefined,
        openai_api_key: $("cfgOpenaiKey").value.trim() || undefined,
      };
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Save failed");
      $("cfgGeminiKey").value = "";
      $("cfgOpenaiKey").value = "";
      dlg.close();
      await fetchStatus();
      toast("បានរក្សាទុកការកំណត់!");
    } catch (err) {
      toast(err.message, "err");
    }
  });
}

wireEvents();
fetchStatus().catch((err) => toast(err.message, "err"));
