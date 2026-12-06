// ANIKOLYE Gerçek Zamanlı Kamera, 3 Sn Otomatik Tarama, 128-D Yüz Tanıma & Sesli Sohbet

const TR_LABELS = {
  person: "kişi", bicycle: "bisiklet", car: "araba", motorcycle: "motosiklet",
  airplane: "uçak", bus: "otobüs", train: "tren", truck: "kamyon", boat: "tekne",
  "traffic light": "trafik ışığı", "fire hydrant": "yangın musluğu", "stop sign": "dur işareti",
  "parking meter": "parkmetre", bench: "bank", bird: "kuş", cat: "kedi", dog: "köpek",
  horse: "at", sheep: "koyun", cow: "inek", elephant: "fil", bear: "ayı", zebra: "zebra", giraffe: "zürafa",
  backpack: "sırt çantası", umbrella: "şemsiye", handbag: "el çantası", tie: "kravat", suitcase: "bavul",
  frisbee: "frizbi", skis: "kayak", snowboard: "snowboard", "sports ball": "top", kite: "uçurtma",
  "baseball bat": "sopa", "baseball glove": "eldiven", skateboard: "kaykay", surfboard: "sörf tahtası",
  "tennis racket": "raket", bottle: "şişe", "wine glass": "kadeh", cup: "bardak", fork: "çatal",
  knife: "bıçak", spoon: "kaşık", bowl: "kase", banana: "muz", apple: "elma",
  sandwich: "sandviç", orange: "portakal", broccoli: "brokoli", carrot: "havuç", "hot dog": "sosisli",
  pizza: "pizza", donut: "donut", cake: "pasta", chair: "sandalye", couch: "koltuk",
  "potted plant": "saksı bitkisi", bed: "yatak", "dining table": "masa",
  toilet: "tuvalet", tv: "televizyon", laptop: "dizüstü bilgisayar", mouse: "fare",
  remote: "kumanda", keyboard: "klavye", "cell phone": "telefon",
  microwave: "mikrodalga", oven: "fırın", toaster: "tost makinesi", sink: "lavabo",
  refrigerator: "buzdolabı", book: "kitap", clock: "saat", vase: "vazo",
  scissors: "makas", "teddy bear": "peluş oyuncak", "hair drier": "saç kurutma makinesi", toothbrush: "diş fırçası",
};

const IMAGENET_TR = [
  ["remote control", "kumanda"], ["sunglass", "gözlük"], ["loupe", "gözlük"],
  ["wallet", "cüzdan"], ["billfold", "cüzdan"], ["purse", "cüzdan"],
  ["padlock", "kilit / anahtar"], ["combination lock", "kilit"], ["key", "anahtar"],
  ["pill bottle", "ilaç kutusu"], ["medicine chest", "ilaç kutusu"],
  ["ballpoint", "kalem"], ["fountain pen", "kalem"], ["quill", "kalem"],
  ["digital watch", "kol saati"], ["analog clock", "saat"], ["wall clock", "duvar saati"],
  ["coffee mug", "fincan / bardak"], ["espresso", "fincan"], ["water bottle", "su şişesi"],
  ["cellular telephone", "telefon"], ["ipod", "telefon / müzik çalar"],
  ["notebook", "dizüstü bilgisayar"], ["laptop", "dizüstü bilgisayar"],
  ["computer keyboard", "klavye"], ["space bar", "klavye"], ["mouse", "fare"],
  ["headphone", "kulaklık"], ["earphone", "kulaklık"], ["microphone", "mikrofon"],
  ["spectacles", "gözlük"], ["envelope", "zarf"], ["paper towel", "peçete"],
  ["plate", "tabak"], ["wooden spoon", "kaşık"], ["ladle", "kepçe"],
  ["table lamp", "masa lambası"], ["lampshade", "lamba"], ["electric fan", "vantilatör"],
  ["pillow", "yastık"], ["shoe", "ayakkabı"], ["sneaker", "spor ayakkabı"],
  ["sandal", "terlik / sandalet"], ["sock", "çorap"], ["jersey", "kıyafet"],
  ["backpack", "sırt çantası"], ["umbrella", "şemsiye"], ["scissors", "makas"],
  ["toothbrush", "diş fırçası"], ["hair spray", "sprey şişesi"], ["soap dispenser", "sabunluk"],
  ["monitor", "monitör / ekran"], ["television", "televizyon"], ["printer", "yazıcı"],
  ["power drill", "matkap"], ["hammer", "çekiç"], ["screwdriver", "tornavida"],
  ["banana", "muz"], ["apple", "elma"], ["orange", "portakal"], ["lemon", "limon"],
  ["coffee pot", "kahve makinesi / demlik"], ["teapot", "çaydanlık"], ["toaster", "tost makinesi"],
];

function translateImageNet(rawClass) {
  const lower = rawClass.toLowerCase();
  for (const [eng, tr] of IMAGENET_TR) {
    if (lower.includes(eng)) return tr;
  }
  return null;
}

const state = {
  autoTts: true,
  autoScan: true,
  handsfree: false,
  camStream: null,
  facingMode: "environment",
  cocoModel: null,
  mobilenetModel: null,
  faceReady: false,
  scanCount: 0,
  scanTimer: null,
  isScanning: false,
  pendingQuestion: null,
  pendingFaceEmbedding: null,
  pendingFaceThumb: null,
  isSpeaking: false,
};

const video = document.getElementById("camVideo");
const overlay = document.getElementById("camOverlay");
const ctx = overlay.getContext("2d");

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  return res.json();
}

function speak(text, onDone = null) {
  if (!state.autoTts || !("speechSynthesis" in window)) {
    if (onDone) onDone();
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "tr-TR";
  u.rate = 0.97;
  state.isSpeaking = true;
  u.onend = () => {
    state.isSpeaking = false;
    if (onDone) onDone();
  };
  u.onerror = () => {
    state.isSpeaking = false;
    if (onDone) onDone();
  };
  window.speechSynthesis.speak(u);
}

// --- GERÇEK ZAMANLI MODELLERİ YÜKLE ---
async function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} zaman aşımı`)), ms)),
  ]);
}

async function loadModels() {
  const badge = document.getElementById("modelBadge");
  const sub = document.getElementById("connSubtitle");
  let objOk = false;
  let clsOk = false;
  let faceOk = false;

  try {
    if (window.tf && tf.setBackend) {
      await tf.setBackend("webgl").catch(() => tf.setBackend("cpu"));
      await tf.ready();
    }
  } catch (_) {}

  try {
    badge.textContent = "Hızlı Nesne Modeli Yükleniyor...";
    if (typeof cocoSsd !== "undefined") {
      state.cocoModel = await withTimeout(
        cocoSsd.load({ base: "lite_mobilenet_v2" }),
        25000,
        "Nesne modeli"
      );
      objOk = true;
    }
  } catch (err) {
    console.error("Nesne modeli hatası:", err);
  }

  try {
    badge.textContent = "Ek Nesne Sınıflandırıcı Yükleniyor...";
    if (typeof mobilenet !== "undefined") {
      state.mobilenetModel = await withTimeout(
        mobilenet.load({ version: 2, alpha: 0.50 }),
        25000,
        "MobileNet"
      );
      clsOk = true;
    }
  } catch (err) {
    console.error("MobileNet hatası:", err);
  }

  try {
    badge.textContent = "Yüz Tanıma Modeli Yükleniyor...";
    if (typeof faceapi !== "undefined") {
      const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.14/model/";
      await withTimeout(
        Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ]),
        25000,
        "Yüz modeli"
      );
      state.faceReady = true;
      faceOk = true;
    }
  } catch (err) {
    console.error("Yüz modeli hatası:", err);
  }

  if (objOk || clsOk || faceOk) {
    badge.textContent = `Nesne${objOk ? "✓" : "✗"} · Detay${clsOk ? "✓" : "✗"} · Yüz${faceOk ? "✓" : "✗"}`;
    sub.textContent = state.camStream ? "Kamera aktif · 0,5 sn tarama" : "Modeller hazır · Kamera bekleniyor";
  } else {
    badge.textContent = "Modeller yüklenemedi";
    sub.textContent = "İnternet/CDN erişimini kontrol edin";
  }
}

// --- GERÇEK PİL TELEMETRİSİ ---
async function initBattery() {
  if (!("getBattery" in navigator)) return;
  try {
    const bat = await navigator.getBattery();
    const updateBat = () => {
      const pct = Math.round(bat.level * 100);
      document.getElementById("homeBatText").textContent = `%${pct}${bat.charging ? " ⚡" : ""}`;
      api("/api/telemetry", {
        method: "POST",
        body: JSON.stringify({ battery_percent: pct, battery_charging: bat.charging }),
      });
    };
    updateBat();
    bat.addEventListener("levelchange", updateBat);
    bat.addEventListener("chargingchange", updateBat);
  } catch (_) {}
}

// --- KAMERA KONTROLÜ ---
async function startCamera() {
  stopCamera();
  try {
    state.camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: state.facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.srcObject = state.camStream;
    await video.play();
    const pPrev = document.getElementById("personCamPreview");
    const pHold = document.getElementById("personCamPlaceholder");
    if (pPrev) {
      pPrev.srcObject = state.camStream;
      pPrev.play().catch(() => {});
      if (pHold) pHold.style.display = "none";
    }

    document.getElementById("camPlaceholder").style.display = "none";
    document.getElementById("btnToggleCam").innerHTML = "<span>⏹ Kamerayı Durdur</span>";
    document.getElementById("connDot").classList.remove("off");
    document.getElementById("connSubtitle").textContent = "Canlı kamera aktif (3 sn tarama)";

    await api("/api/telemetry", {
      method: "POST",
      body: JSON.stringify({ camera_active: true, camera_source: "Tarayıcı Kamerası" }),
    });

    startAutoScanLoop();
    // İlk taramayı hemen yap
    setTimeout(() => runScan(false), 600);
  } catch (err) {
    alert("Kameraya erişilemedi: " + err.message);
  }
}

function stopCamera() {
  if (state.scanTimer) {
    clearInterval(state.scanTimer);
    state.scanTimer = null;
  }
  if (state.camStream) {
    state.camStream.getTracks().forEach((t) => t.stop());
    state.camStream = null;
  }
  video.srcObject = null;
  const pPrev = document.getElementById("personCamPreview");
  const pHold = document.getElementById("personCamPlaceholder");
  if (pPrev) pPrev.srcObject = null;
  if (pHold) pHold.style.display = "flex";
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  document.getElementById("camPlaceholder").style.display = "flex";
  document.getElementById("btnToggleCam").innerHTML = "<span>📷 Kamerayı Başlat</span>";
  document.getElementById("connDot").classList.add("off");
  document.getElementById("connSubtitle").textContent = "Kamera kapalı";
  document.getElementById("scanTimerText").textContent = "Beklemede";
  api("/api/telemetry", { method: "POST", body: JSON.stringify({ camera_active: false }) });
}

function startAutoScanLoop() {
  if (state.scanTimer) clearInterval(state.scanTimer);
  state.scanTimer = setInterval(() => {
    if (state.autoScan && state.camStream) {
      runScan(false);
    }
  }, 500);
}

function captureThumbnail(maxW = 240) {
  if (!video.videoWidth) return null;
  const c = document.createElement("canvas");
  const scale = maxW / video.videoWidth;
  c.width = maxW;
  c.height = Math.round(video.videoHeight * scale);
  c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.65);
}

// --- GERÇEK 3 SANİYELİK NESNE + YÜZ TARAMA ---
async function runScan(forceSave = false) {
  if (!state.camStream || video.readyState < 2 || state.isScanning) return;
  state.isScanning = true;
  document.getElementById("scanTimerText").textContent = "Taranıyor...";

  try {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    // 1. Hızlı Nesne Tanıma (COCO-SSD lite_mobilenet_v2)
    let detectedObjects = [];
    if (state.cocoModel) {
      const preds = await state.cocoModel.detect(video, 12, 0.31);
      for (const p of preds) {
        const trName = TR_LABELS[p.class] || p.class;
        detectedObjects.push({ label: trName, confidence: Number(p.score.toFixed(2)), bbox: p.bbox });
      }
    }

    state.scanCount = (state.scanCount || 0) + 1;
    const onlyPersonOrEmpty = detectedObjects.length === 0 || detectedObjects.every((o) => o.label === "kişi");
    if (state.mobilenetModel && onlyPersonOrEmpty && (forceSave || state.scanCount % 2 === 0)) {
      const clsPreds = await state.mobilenetModel.classify(video, 3);
      for (const c of clsPreds) {
        if (c.probability < 0.25) continue;
        const tr = translateImageNet(c.className);
        if (tr && !detectedObjects.some((o) => o.label === tr)) {
          detectedObjects.push({
            label: tr,
            confidence: Number(c.probability.toFixed(2)),
            bbox: [video.videoWidth * 0.22, video.videoHeight * 0.22, video.videoWidth * 0.56, video.videoHeight * 0.56],
          });
          break;
        }
      }
    }

    // 2. Yüz Algılama + 128-D (Her 2 taramada bir yüz, her 0.5sn'de nesne)
    let faceDetections = [];
    let faceDescriptors = [];
    if (state.faceReady && (forceSave || state.scanCount % 2 === 1)) {
      const faces = await faceapi
        .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 192, scoreThreshold: 0.45 }))
        .withFaceLandmarks()
        .withFaceDescriptors();
      faceDetections = faces;
      faceDescriptors = faces.map((f) => Array.from(f.descriptor));
    }

    const thumb = (detectedObjects.length > 0 || forceSave) ? captureThumbnail(220) : null;

    const res = await api("/api/scan", {
      method: "POST",
      body: JSON.stringify({
        objects: detectedObjects.map(({ label, confidence }) => ({ label, confidence })),
        face_descriptors: faceDescriptors,
        image_thumb: thumb,
        force_save: forceSave,
        source: forceSave ? "manuel-tarama" : "otomatik-3sn",
      }),
    });

    // 3. Kutu Çizimleri (Gerçek Canlı Overlay)
    ctx.lineWidth = 2.5;
    ctx.font = "bold 14px system-ui, sans-serif";
    for (const o of detectedObjects) {
      const [x, y, w, h] = o.bbox;
      ctx.strokeStyle = "#0ea5e9";
      ctx.strokeRect(x, y, w, h);
      const tag = `${o.label} %${Math.round(o.confidence * 100)}`;
      ctx.fillStyle = "rgba(14,165,233,0.85)";
      ctx.fillRect(x, Math.max(0, y - 22), ctx.measureText(tag).width + 10, 20);
      ctx.fillStyle = "#04131d";
      ctx.fillText(tag, x + 5, Math.max(14, y - 7));
    }

    faceDetections.forEach((f, idx) => {
      const box = f.detection.box;
      const match = res.faces && res.faces[idx];
      const known = match && match.matched;
      ctx.strokeStyle = known ? "#10b981" : "#f59e0b";
      ctx.strokeRect(box.x, box.y, box.width, box.height);
      const label = known ? `${match.name} (%${Math.round(match.confidence * 100)})` : "Tanınmayan Kişi";
      ctx.fillStyle = known ? "rgba(16,185,129,0.9)" : "rgba(245,158,11,0.9)";
      ctx.fillRect(box.x, Math.max(0, box.y - 22), ctx.measureText(label).width + 10, 20);
      ctx.fillStyle = "#04131d";
      ctx.fillText(label, box.x + 5, Math.max(14, box.y - 7));
    });

    // 4. Ana Ekran Özeti
    const summaryParts = [];
    if (detectedObjects.length) {
      summaryParts.push("Nesneler: " + [...new Set(detectedObjects.map((o) => o.label))].join(", "));
    }
    if (res.faces && res.faces.length) {
      const names = res.faces.map((f) => (f.matched ? f.name : "Tanınmayan kişi"));
      summaryParts.push("Yüz: " + names.join(", "));
    }
    document.getElementById("homeFeedback").textContent = summaryParts.length
      ? summaryParts.join(" · ")
      : "Kamerada nesne veya yüz bekleniyor...";
    document.getElementById("scanTimerText").textContent = `Son tarama: ${res.scan_time}`;
  } catch (err) {
    console.error("Tarama hatası:", err);
  } finally {
    state.isScanning = false;
  }
}

// --- SOHBET & DOĞAL KONUŞMA ---
function addChatBubble(role, text, meta = "") {
  const log = document.getElementById("chatLog");
  const div = document.createElement("div");
  div.className = `chat-bubble ${role}`;
  div.innerHTML = `
    <div class="chat-meta">
      <span>${role === "user" ? "Siz" : "ANIKOLYE"}</span>
      <span>${meta}</span>
    </div>
    <div>${text}</div>
  `;
  log.prepend(div);
}

async function askQuestion(question, phoneAiApproved = false) {
  const q = question.trim();
  if (!q) return;
  document.getElementById("questionInput").value = "";
  if (!phoneAiApproved) addChatBubble("user", q);

  const imageB64 = state.camStream ? captureThumbnail(480) : null;
  const res = await api("/api/ask", {
    method: "POST",
    body: JSON.stringify({
      question: q,
      phone_ai_approved: phoneAiApproved,
      image_b64: phoneAiApproved ? imageB64 : null,
    }),
  });

  addChatBubble("bot", res.answer, `<span class="badge">${res.level_name}</span>`);

  const permBox = document.getElementById("permissionBox");
  if (res.needs_permission) {
    state.pendingQuestion = res.pending_question;
    permBox.classList.remove("hidden");
  } else {
    state.pendingQuestion = null;
    permBox.classList.add("hidden");
  }

  speak(res.answer, () => {
    if (state.handsfree && !res.needs_permission) {
      startVoiceListening();
    }
  });
}

function startVoiceListening() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    alert("Tarayıcınız sesli konuşmayı desteklemiyor (Chrome/Edge kullanabilirsiniz).");
    return;
  }
  const rec = new SpeechRec();
  rec.lang = "tr-TR";
  rec.interimResults = false;
  const micBtn = document.getElementById("btnMic");
  micBtn.classList.add("listening");

  rec.onresult = (ev) => {
    const transcript = ev.results[0][0].transcript;
    askQuestion(transcript);
  };
  rec.onend = () => micBtn.classList.remove("listening");
  rec.onerror = () => micBtn.classList.remove("listening");
  rec.start();
}

// --- KİŞİ YÜZ KAYDI (128-D) ---
document.getElementById("btnCaptureFace").addEventListener("click", async () => {
  if (!state.camStream || !state.faceReady) {
    alert("Önce Ana Ekrandan kamerayı başlatın ve yüz modelinin yüklenmesini bekleyin.");
    return;
  }
  const statusEl = document.getElementById("faceSampleStatus");
  statusEl.textContent = "Yüz algılanıyor...";
  const detection = await faceapi
    .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }))
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection) {
    statusEl.textContent = "Yüz bulunamadı, kameraya bakın.";
    return;
  }
  state.pendingFaceEmbedding = Array.from(detection.descriptor);
  state.pendingFaceThumb = captureThumbnail(160);
  statusEl.textContent = "✓ 128-D yüz vektörü alındı!";
});

document.getElementById("btnAddPerson").addEventListener("click", async () => {
  const name = document.getElementById("personName").value.trim();
  const relation = document.getElementById("personRel").value.trim();
  const consent = document.getElementById("personConsent").checked;
  const res = await api("/api/people", {
    method: "POST",
    body: JSON.stringify({
      name,
      relation,
      consent,
      embedding: state.pendingFaceEmbedding,
      photo_thumb: state.pendingFaceThumb,
    }),
  });
  if (res.error) {
    alert(res.error);
    return;
  }
  state.pendingFaceEmbedding = null;
  state.pendingFaceThumb = null;
  document.getElementById("personName").value = "";
  document.getElementById("personRel").value = "";
  document.getElementById("personConsent").checked = false;
  document.getElementById("faceSampleStatus").textContent = "Henüz yüz alınmadı";
  loadMemory();
});

// --- HAFIZA & AYARLAR ---
function switchScreen(name) {
  document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach((el) => el.classList.remove("active"));
  document.getElementById(`screen-${name}`).classList.add("active");
  document.getElementById(`nav-${name}`).classList.add("active");
  if (name === "objects" || name === "people") loadMemory();
}

async function loadMemory() {
  const data = await api("/api/memory");
  const objList = document.getElementById("objectList");
  const pplList = document.getElementById("peopleList");

  objList.innerHTML = data.objects.length
    ? data.objects
        .map(
          (o) => `
      <div class="memory-item">
        <div class="memory-left">
          ${o.image_thumb ? `<img class="thumb-img" src="${o.image_thumb}" alt="${o.label}" />` : ""}
          <div>
            <h3>${o.label}</h3>
            <p>${o.captured_at} · Güven: %${Math.round(o.confidence * 100)}</p>
          </div>
        </div>
        <button class="del-btn" onclick="deleteObject(${o.id})">Sil</button>
      </div>`
        )
        .join("")
    : `<div class="card"><p class="muted">Henüz kaydedilmiş nesne yok. Kamerayı başlatınca 3 saniyede bir otomatik kaydedilir.</p></div>`;

  pplList.innerHTML = data.people.length
    ? data.people
        .map(
          (p) => `
      <div class="memory-item">
        <div class="memory-left">
          ${p.photo_thumb ? `<img class="thumb-img" src="${p.photo_thumb}" alt="${p.name}" />` : ""}
          <div>
            <h3>${p.name}</h3>
            <p>${p.relation || "İzinli kişi"} · 128-D Yüz Kayıtlı</p>
          </div>
        </div>
        <button class="del-btn" onclick="deletePerson(${p.id})">Sil</button>
      </div>`
        )
        .join("")
    : `<div class="card"><p class="muted">Henüz izinli kişi eklenmedi.</p></div>`;
}

window.deleteObject = async (id) => {
  await api(`/api/memory/objects/${id}`, { method: "DELETE" });
  loadMemory();
};
window.deletePerson = async (id) => {
  await api(`/api/memory/people/${id}`, { method: "DELETE" });
  loadMemory();
};

async function loadStatus() {
  const data = await api("/api/status");
  const s = data.settings;
  document.body.classList.toggle("large-text", s.large_text === "true");
  document.body.classList.toggle("high-contrast", s.high_contrast === "true");
  document.getElementById("selectPhoneAi").value = s.allow_phone_ai || "ask";
  document.getElementById("chkOffline").checked = s.offline_mode === "true";
  state.autoTts = s.auto_tts !== "false";
  document.getElementById("chkAutoTts").checked = state.autoTts;
  state.autoScan = s.auto_scan !== "false";
  document.getElementById("chkAutoScan").checked = state.autoScan;
  if (s.has_gemini_key) {
    document.getElementById("inputGeminiKey").placeholder = "Kayıtlı API anahtarı mevcut";
  }
}

// Olaylar
document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => switchScreen(b.dataset.target)));
document.getElementById("btnToggleCam").addEventListener("click", () => (state.camStream ? stopCamera() : startCamera()));
document.getElementById("btnSwitchCam").addEventListener("click", () => {
  state.facingMode = state.facingMode === "environment" ? "user" : "environment";
  if (state.camStream) startCamera();
});
document.getElementById("btnManualScan").addEventListener("click", () => runScan(true));
document.getElementById("btnGoAssistant").addEventListener("click", () => switchScreen("assistant"));
document.getElementById("btnSendQuestion").addEventListener("click", () => askQuestion(document.getElementById("questionInput").value));
document.getElementById("questionInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") askQuestion(e.target.value);
});
document.getElementById("btnMic").addEventListener("click", startVoiceListening);
document.querySelectorAll(".quick-btn").forEach((b) => b.addEventListener("click", () => askQuestion(b.dataset.q)));

document.getElementById("btnPermAllow").addEventListener("click", () => {
  if (state.pendingQuestion) askQuestion(state.pendingQuestion, true);
});
document.getElementById("btnPermDeny").addEventListener("click", () => {
  document.getElementById("permissionBox").classList.add("hidden");
  addChatBubble("bot", "İzin verilmediği için telefon destekli analiz yapılmadı.");
});

document.getElementById("chkAutoScan").addEventListener("change", (e) => {
  state.autoScan = e.target.checked;
  api("/api/settings", { method: "POST", body: JSON.stringify({ auto_scan: String(e.target.checked) }) });
});
document.getElementById("chkHandsfree").addEventListener("change", (e) => {
  state.handsfree = e.target.checked;
  if (state.handsfree) startVoiceListening();
});
document.getElementById("btnLargeText").addEventListener("click", async () => {
  const next = !document.body.classList.contains("large-text");
  await api("/api/settings", { method: "POST", body: JSON.stringify({ large_text: String(next) }) });
  loadStatus();
});
document.getElementById("btnHighContrast").addEventListener("click", async () => {
  const next = !document.body.classList.contains("high-contrast");
  await api("/api/settings", { method: "POST", body: JSON.stringify({ high_contrast: String(next) }) });
  loadStatus();
});
document.getElementById("selectPhoneAi").addEventListener("change", (e) => {
  api("/api/settings", { method: "POST", body: JSON.stringify({ allow_phone_ai: e.target.value }) });
});
document.getElementById("chkAutoTts").addEventListener("change", (e) => {
  state.autoTts = e.target.checked;
  api("/api/settings", { method: "POST", body: JSON.stringify({ auto_tts: String(e.target.checked) }) });
});
document.getElementById("chkOffline").addEventListener("change", (e) => {
  api("/api/settings", { method: "POST", body: JSON.stringify({ offline_mode: String(e.target.checked) }) });
});
document.getElementById("btnSaveKey").addEventListener("click", async () => {
  const val = document.getElementById("inputGeminiKey").value.trim();
  await api("/api/settings", { method: "POST", body: JSON.stringify({ gemini_api_key: val }) });
  document.getElementById("inputGeminiKey").value = "";
  alert("Gemini API anahtarı kaydedildi.");
  loadStatus();
});
document.getElementById("btnClearAll").addEventListener("click", async () => {
  if (!confirm("Tüm nesne ve kişi kayıtları silinsin mi?")) return;
  await api("/api/memory/all", { method: "DELETE" });
  loadMemory();
});

loadStatus();
initBattery();
loadModels();
