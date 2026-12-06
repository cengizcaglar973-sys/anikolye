// ANIKOLYE - GitHub Pages Uyumlu Tam İstemci/Hibrit Uygulama
// - Cihaz Kamerası Seçici + Site Üzerinden WebRTC Telefon Kamerası + ESP32/IP URL + Web Bluetooth (BLE)
// - 3 Saniyede Bir Gerçek Otomatik Tarama (COCO-SSD + 128-D Yüz Tanıma)
// - Hem GitHub Pages (localStorage) hem Yerel Python Sunucusu (/api) ile tam uyumlu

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

// ImageNet 1000 sınıfı -> Günlük Türkçe nesne eşleştirici (kumanda, gözlük, anahtar, cüzdan, ilaç vb.)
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

const LS_KEYS = {
  OBJECTS: "anikolye_objects_v1",
  PEOPLE: "anikolye_people_v1",
  SETTINGS: "anikolye_settings_v1",
};

const state = {
  activeSource: "local", // local | phone | ip
  camStream: null,
  ipTimer: null,
  ipUrl: "",
  peer: null,
  peerCall: null,
  cocoModel: null,
  mobilenetModel: null,
  faceReady: false,
  scanCount: 0,
  scanTimer: null,
  renderTimer: null,
  isScanning: false,
  autoScan: true,
  autoTts: true,
  backgroundMode: true,
  handsfree: false,
  pendingQuestion: null,
  pendingFaceEmbedding: null,
  pendingFaceThumb: null,
  latestObjects: [],
  latestFaces: [],
  trackedObjects: [],       // { label, confidence, bbox, lastSeenAt }
  trackedFaces: [],         // { matched, name, relation, confidence, box, lastSeenAt }
  seenStreaks: {},          // { label: count } art arda kac kez goruldu
  verifiedOverrides: {},    // { rawLabel: { realLabel, note, at } }
  isVerifyingWithGemini: false,
  lastScanAt: null,
  lastSavedAt: {},
  batteryPercent: null,
  batteryCharging: null,
  wakeLock: null,
};

const video = document.getElementById("camVideo");
const ipImg = document.getElementById("ipCamImg");
const overlay = document.getElementById("camOverlay");
const ctx = overlay.getContext("2d");

// --- YEREL DEPOLAMA YÖNETİCİSİ (GITHUB PAGES İÇİN SUNUCUSUZ ÇALIŞMA) ---
function getLocalSettings() {
  const def = {
    allow_phone_ai: "ask",
    offline_mode: "false",
    large_text: "false",
    high_contrast: "false",
    auto_tts: "true",
    auto_scan: "true",
    gemini_api_key: "",
  };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(LS_KEYS.SETTINGS) || "{}") };
  } catch {
    return def;
  }
}

function saveLocalSettings(patch) {
  const cur = getLocalSettings();
  const next = { ...cur, ...patch };
  localStorage.setItem(LS_KEYS.SETTINGS, JSON.stringify(next));
  return next;
}

function getLocalObjects() {
  try { return JSON.parse(localStorage.getItem(LS_KEYS.OBJECTS) || "[]"); } catch { return []; }
}

function setLocalObjects(arr) {
  localStorage.setItem(LS_KEYS.OBJECTS, JSON.stringify(arr.slice(0, 120)));
}

function getLocalPeople() {
  try { return JSON.parse(localStorage.getItem(LS_KEYS.PEOPLE) || "[]"); } catch { return []; }
}

function setLocalPeople(arr) {
  localStorage.setItem(LS_KEYS.PEOPLE, JSON.stringify(arr));
}

function normalizeTr(text) {
  const map = { ç:"c", ğ:"g", ı:"i", ö:"o", ş:"s", ü:"u", Ç:"c", Ğ:"g", İ:"i", Ö:"o", Ş:"s", Ü:"u" };
  return text.replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => map[c] || c).toLowerCase().trim();
}

function euclideanDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function matchFacesLocal(descriptors) {
  const people = getLocalPeople().filter((p) => p.embedding && p.embedding.length >= 64);
  return descriptors.map((desc) => {
    let best = null;
    let bestDist = 999;
    for (const p of people) {
      if (p.embedding.length !== desc.length) continue;
      const d = euclideanDistance(desc, p.embedding);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    if (best && bestDist <= 0.52) {
      const conf = Math.max(0, Math.min(0.99, 1 - bestDist / 0.85));
      return { matched: true, name: best.name, relation: best.relation || "Tanıdık kişi", confidence: Number(conf.toFixed(2)) };
    }
    return { matched: false, name: null, confidence: 0 };
  });
}

// --- SESLİ OKUMA ---
function speak(text, onDone = null) {
  if (!state.autoTts || !("speechSynthesis" in window)) {
    if (onDone) onDone();
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "tr-TR";
  u.rate = 0.97;
  u.onend = () => { if (onDone) onDone(); };
  u.onerror = () => { if (onDone) onDone(); };
  window.speechSynthesis.speak(u);
}

// --- MODELLERİ YÜKLE ---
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

  // WebGL GPU hızlandırmasını etkinleştir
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
    sub.textContent = isCameraRunning() ? "Kamera aktif · 0,5 sn tarama" : "Modeller hazır · Kamera seçebilirsiniz";
  } else {
    badge.textContent = "Modeller yüklenemedi";
    sub.textContent = "İnternet/CDN erişimini kontrol edin";
  }
}

// --- CİHAZ KAMERALARINI LİSTELE ---
async function refreshCameraList() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cams = devices.filter((d) => d.kind === "videoinput");
    const sel = document.getElementById("cameraSelect");
    const prev = sel.value;
    sel.innerHTML = cams.length
      ? cams.map((c, i) => `<option value="${c.deviceId}">${c.label || `Kamera ${i + 1}`}</option>`).join("")
      : `<option value="">Varsayılan Kamera</option>`;
    if (prev && cams.some((c) => c.deviceId === prev)) sel.value = prev;
  } catch (_) {}
}

function isCameraRunning() {
  return Boolean(state.camStream || state.ipTimer);
}

// --- YEREL KAMERA BAŞLAT / DURDUR ---
async function startLocalCamera() {
  stopAllCameras();
  const devId = document.getElementById("cameraSelect").value;
  const constraints = {
    video: devId ? { deviceId: { exact: devId }, width: { ideal: 640 }, height: { ideal: 480 } } : { width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  };
  try {
    state.camStream = await navigator.mediaDevices.getUserMedia(constraints);
    video.srcObject = state.camStream;
    video.classList.remove("hidden");
    ipImg.classList.add("hidden");
    await video.play();
    await refreshCameraList();
    onCameraStarted("Cihaz Kamerası");
  } catch (err) {
    alert("Kameraya erişilemedi: " + err.message);
  }
}

function onCameraStarted(label) {
  document.getElementById("camPlaceholder").style.display = "none";
  if (video.videoWidth && video.videoHeight) updateCameraBoxAspect(video.videoWidth, video.videoHeight);
  const pPrev = document.getElementById("personCamPreview");
  const pHold = document.getElementById("personCamPlaceholder");
  if (pPrev && state.camStream) {
    pPrev.srcObject = state.camStream;
    pPrev.play().catch(() => {});
    if (pHold) pHold.style.display = "none";
  }
  document.getElementById("btnToggleCam").innerHTML = "<span>⏹ Kamerayı Durdur</span>";
  document.getElementById("connDot").classList.remove("off");
  document.getElementById("connSubtitle").textContent = `${label} aktif · 0,5 sn tarama`;
  enableWakeLock();
  if (state.renderTimer) clearInterval(state.renderTimer);
  state.renderTimer = setInterval(renderTrackedOverlay, 120);
  startAutoScanLoop();
  setTimeout(() => runScan(false), 300);
}

function stopAllCameras() {
  if (state.scanTimer) { clearInterval(state.scanTimer); state.scanTimer = null; }
  if (state.renderTimer) { clearInterval(state.renderTimer); state.renderTimer = null; }
  releaseWakeLock();
  state.trackedObjects = [];
  state.trackedFaces = [];
  state.seenStreaks = {};
  if (state.ipTimer) { clearInterval(state.ipTimer); state.ipTimer = null; }
  if (state.camStream) {
    state.camStream.getTracks().forEach((t) => t.stop());
    state.camStream = null;
  }
  if (state.peerCall) { state.peerCall.close(); state.peerCall = null; }
  if (state.peer) { state.peer.destroy(); state.peer = null; }
  video.srcObject = null;
  const pPrev = document.getElementById("personCamPreview");
  const pHold = document.getElementById("personCamPlaceholder");
  if (pPrev) pPrev.srcObject = null;
  if (pHold) pHold.style.display = "flex";
  ipImg.classList.add("hidden");
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  document.getElementById("camPlaceholder").style.display = "flex";
  document.getElementById("btnToggleCam").innerHTML = "<span>📷 Kamerayı Başlat</span>";
  document.getElementById("connDot").classList.add("off");
  document.getElementById("connSubtitle").textContent = "Kamera kapalı";
  document.getElementById("scanTimerText").textContent = "Beklemede";
}

// --- SİTE ÜZERİNDEN TELEFON KAMERASI (WEBRTC PEERJS) ---
document.getElementById("btnSharePhoneCam").addEventListener("click", async () => {
  stopAllCameras();
  const code = String(Math.floor(1000 + Math.random() * 9000));
  const peerId = `anikolye-${code}`;
  const statusEl = document.getElementById("peerStatus");
  document.getElementById("peerRoomCode").value = code;
  statusEl.textContent = `Oda Kodu: ${code} — Telefon kamerası başlatılıyor...`;

  try {
    state.camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.srcObject = state.camStream;
    await video.play();
    onCameraStarted(`Telefon Yayını (${code})`);

    state.peer = new Peer(peerId);
    state.peer.on("open", () => {
      statusEl.textContent = `Yayın açık! Diğer cihazda Oda Kodu: ${code} yazıp 'Telefona Bağlan'a basın.`;
    });
    state.peer.on("call", (call) => {
      call.answer(state.camStream);
      statusEl.textContent = `Bağlandı! Görüntü aktarılıyor (Oda: ${code}).`;
    });
    state.peer.on("error", (err) => {
      statusEl.textContent = `Bağlantı hatası: ${err.type}`;
    });
  } catch (err) {
    statusEl.textContent = "Telefon kamerası açılamadı: " + err.message;
  }
});

document.getElementById("btnJoinPhoneCam").addEventListener("click", () => {
  const code = document.getElementById("peerRoomCode").value.trim();
  const statusEl = document.getElementById("peerStatus");
  if (!code) { alert("Lütfen telefon ekranındaki 4 haneli Oda Kodunu girin."); return; }

  stopAllCameras();
  statusEl.textContent = `Oda ${code} aranıyor...`;

  // Boş bir sahte medya izni yerine doğrudan alıcı peer başlat
  state.peer = new Peer();
  state.peer.on("open", () => {
    // PeerJS call için boş canvas stream oluştur (yalnızca karşıdan video almak için)
    const dummyCanvas = document.createElement("canvas");
    dummyCanvas.width = 2; dummyCanvas.height = 2;
    const dummyStream = dummyCanvas.captureStream(1);
    const call = state.peer.call(`anikolye-${code}`, dummyStream);
    state.peerCall = call;

    call.on("stream", async (remoteStream) => {
      state.camStream = remoteStream;
      video.srcObject = remoteStream;
      await video.play();
      statusEl.textContent = `Telefon kamerasına bağlandı (Oda: ${code})!`;
      onCameraStarted(`Telefon Kamerası (${code})`);
    });
    call.on("error", (err) => {
      statusEl.textContent = "Telefona bağlanılamadı: " + err.message;
    });
  });
});

// --- ESP32 / IP KAMERA URL ---
document.getElementById("btnStartIpCam").addEventListener("click", () => {
  const url = document.getElementById("ipCamUrl").value.trim();
  if (!url) { alert("Lütfen ESP32-CAM veya IP kamera URL'si girin."); return; }
  stopAllCameras();
  state.ipUrl = url;
  ipImg.classList.remove("hidden");
  const refreshIp = () => {
    const sep = url.includes("?") ? "&" : "?";
    ipImg.src = `${url}${sep}t=${Date.now()}`;
  };
  refreshIp();
  state.ipTimer = setInterval(refreshIp, 1000);
  onCameraStarted("ESP32 / IP Kamera");
});

// --- WEB BLUETOOTH (BLE) KOLYE BAĞLANTISI ---
document.getElementById("btnBleConnect").addEventListener("click", async () => {
  const bleEl = document.getElementById("bleStatus");
  bleEl.classList.remove("hidden");
  if (!navigator.bluetooth) {
    bleEl.textContent = "Bu tarayıcı Web Bluetooth desteklemiyor (Android/Masaüstü Chrome kullanın). Not: Video aktarımı Bluetooth yerine 'Siteyle Telefon' veya 'ESP32/IP' ile yapılır.";
    return;
  }
  try {
    bleEl.textContent = "Bluetooth kolye aranıyor...";
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ["battery_service"],
    });
    const server = await device.gatt.connect();
    let batText = "";
    try {
      const svc = await server.getPrimaryService("battery_service");
      const ch = await svc.getCharacteristic("battery_level");
      const val = await ch.readValue();
      const pct = val.getUint8(0);
      state.batteryPercent = pct;
      document.getElementById("homeBatText").textContent = `%${pct}`;
      batText = ` · Pil: %${pct}`;
    } catch (_) {}
    bleEl.textContent = `BLE Bağlandı: ${device.name || "ANIKOLYE"}${batText}`;
  } catch (err) {
    bleEl.textContent = "Bluetooth bağlantısı iptal edildi veya bulunamadı.";
  }
});

// --- 0,5 SANİYELİK OTOMATİK TARAMA ---
function startAutoScanLoop() {
  if (state.scanTimer) clearInterval(state.scanTimer);
  state.scanTimer = setInterval(() => {
    if (state.autoScan && isCameraRunning()) runScan(false);
  }, 500);
}

function getActiveVisualElement() {
  if (state.ipTimer && ipImg.complete && ipImg.naturalWidth > 0) return { el: ipImg, w: ipImg.naturalWidth, h: ipImg.naturalHeight };
  if (state.camStream && video.readyState >= 2) return { el: video, w: video.videoWidth, h: video.videoHeight };
  return null;
}

function captureThumbnail(maxW = 240) {
  const src = getActiveVisualElement();
  if (!src) return null;
  const c = document.createElement("canvas");
  const scale = maxW / src.w;
  c.width = maxW;
  c.height = Math.round(src.h * scale);
  c.getContext("2d").drawImage(src.el, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.65);
}

function updateCameraBoxAspect(w, h) {
  if (!w || !h) return;
  const mainBox = document.getElementById("mainCameraBox");
  const pBox = document.getElementById("personCamBox");
  if (mainBox) mainBox.style.aspectRatio = `${w} / ${h}`;
  if (pBox) pBox.style.aspectRatio = `${w} / ${h}`;
}

async function enableWakeLock() {
  if (!state.backgroundMode || !("wakeLock" in navigator)) return;
  try {
    state.wakeLock = await navigator.wakeLock.request("screen");
  } catch (_) {}
}

function releaseWakeLock() {
  if (state.wakeLock) {
    state.wakeLock.release().catch(() => {});
    state.wakeLock = null;
  }
}

const ANIMAL_LABELS = new Set(["köpek", "kedi", "kuş", "at", "koyun", "inek", "ayı", "fil", "zebra", "zürafa"]);
const STRICT_LABELS = new Set(["araba", "otobüs", "kamyon", "motosiklet", "tren", "uçak", "tekne", "bıçak", "makas", "trafik ışığı"]);

function boxesOverlap(a, b) {
  const [ax, ay, aw, ah] = a;
  const [bx, by, bw, bh] = b;
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function renderTrackedOverlay() {
  const now = Date.now();
  const TTL_MS = 1800; // Nesne/yuz kaybolduktan sonra 1.8 sn sabit kalir, 1ms'de kaybolmaz
  state.trackedObjects = state.trackedObjects.filter((o) => now - o.lastSeenAt <= TTL_MS);
  state.trackedFaces = state.trackedFaces.filter((f) => now - f.lastSeenAt <= TTL_MS);

  if (!overlay.width || !overlay.height) return;
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  ctx.lineWidth = 2.5;
  ctx.font = "bold 14px system-ui, sans-serif";

  for (const o of state.trackedObjects) {
    const [x, y, w, h] = o.bbox;
    const displayLabel = state.verifiedOverrides[o.label]?.realLabel || o.label;
    ctx.strokeStyle = o.verified ? "#a78bfa" : "#0ea5e9";
    ctx.strokeRect(x, y, w, h);
    const tag = `${displayLabel} %${Math.round(o.confidence * 100)}`;
    ctx.fillStyle = o.verified ? "rgba(167,139,250,0.9)" : "rgba(14,165,233,0.88)";
    ctx.fillRect(x, Math.max(0, y - 22), ctx.measureText(tag).width + 10, 20);
    ctx.fillStyle = "#04131d";
    ctx.fillText(tag, x + 5, Math.max(14, y - 7));
  }

  for (const f of state.trackedFaces) {
    const box = f.box;
    const known = f.matched;
    ctx.strokeStyle = known ? "#10b981" : "#f59e0b";
    ctx.strokeRect(box.x, box.y, box.width, box.height);
    const label = known ? `${f.name} (%${Math.round(f.confidence * 100)})` : "Tanınmayan Kişi";
    ctx.fillStyle = known ? "rgba(16,185,129,0.92)" : "rgba(245,158,11,0.92)";
    ctx.fillRect(box.x, Math.max(0, box.y - 22), ctx.measureText(label).width + 10, 20);
    ctx.fillStyle = "#04131d";
    ctx.fillText(label, box.x + 5, Math.max(14, box.y - 7));
  }
}

// Arka arkaya ayni nesne 8+ kez gorulurse tekil sirayla Gemini ile dogrula (takilma yapmaz)
async function maybeVerifyRepeatedObject(rawLabel) {
  if (state.isVerifyingWithGemini || rawLabel === "kişi") return;
  const settings = getLocalSettings();
  if (!settings.gemini_api_key || settings.offline_mode === "true") return;

  const prev = state.verifiedOverrides[rawLabel];
  if (prev && Date.now() - prev.at < 120000) return; // 2 dk icinde tekrar sorma

  state.isVerifyingWithGemini = true;
  try {
    const imgB64 = captureThumbnail(400);
    if (!imgB64) return;
    const prompt = `Kameradaki nesne yerel model tarafindan '${rawLabel}' olarak etiketlendi. Bu goruntudeki ana nesne gercekten '${rawLabel}' mi, yoksa baska bir sey mi (orn: dolap, masa, kumanda)? Sadece tek kisa Turkce isim ve ne oldugunu yaz (ornek: dolap - esya saklamak icin kullanilir).`;
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(settings.gemini_api_key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: "image/jpeg", data: imgB64.split(",")[1] } }] }],
        }),
      }
    );
    const data = await r.json();
    const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (txt) {
      const shortName = txt.split("-")[0].split(".")[0].trim().toLowerCase().slice(0, 28);
      state.verifiedOverrides[rawLabel] = { realLabel: shortName || rawLabel, note: txt, at: Date.now() };
      document.getElementById("homeFeedback").textContent = `Gemini doğruladı: ${txt}`;
    }
  } catch (_) {
  } finally {
    state.isVerifyingWithGemini = false;
  }
}

async function runScan(forceSave = false) {
  const src = getActiveVisualElement();
  if (!src || state.isScanning) return;
  state.isScanning = true;
  document.getElementById("scanTimerText").textContent = "Taranıyor...";

  try {
    updateCameraBoxAspect(src.w, src.h);
    overlay.width = src.w;
    overlay.height = src.h;

    // 1. Hızlı Nesne Tanıma (COCO-SSD lite_mobilenet_v2 — yüksek doğruluk eşiği %55)
    let rawObjects = [];
    if (state.cocoModel) {
      const preds = await state.cocoModel.detect(src.el, 8, 0.55);
      for (const p of preds) {
        const trName = TR_LABELS[p.class] || p.class;
        if (STRICT_LABELS.has(trName) && p.score < 0.72) continue;
        rawObjects.push({ label: trName, confidence: Number(p.score.toFixed(2)), bbox: p.bbox });
      }
    }

    // 2. Yüz Algılama & 128-D Eşleştirme
    state.scanCount = (state.scanCount || 0) + 1;
    let faceDetections = [];
    let matchedFaces = [];
    if (state.faceReady && (forceSave || state.scanCount % 2 === 1)) {
      const faces = await faceapi
        .detectAllFaces(src.el, new faceapi.TinyFaceDetectorOptions({ inputSize: 192, scoreThreshold: 0.45 }))
        .withFaceLandmarks()
        .withFaceDescriptors();
      faceDetections = faces;
      matchedFaces = matchFacesLocal(faces.map((f) => Array.from(f.descriptor)));
    }

    const nowMs = Date.now();
    // Yüz kutularını sürekli takip listesine güncelle (yanıp sönme yok)
    if (faceDetections.length > 0) {
      state.trackedFaces = faceDetections.map((f, idx) => ({
        box: f.detection.box,
        matched: matchedFaces[idx]?.matched || false,
        name: matchedFaces[idx]?.name || null,
        relation: matchedFaces[idx]?.relation || "",
        confidence: matchedFaces[idx]?.confidence || 0,
        lastSeenAt: nowMs,
      }));
    }

    // İnsan/yüz varken hayvan yanlış sınıflandırmasını ("beni köpek sandı") engelle
    const personBoxes = rawObjects.filter((o) => o.label === "kişi").map((o) => o.bbox);
    const faceBoxes = state.trackedFaces.map((f) => [f.box.x, f.box.y, f.box.width, f.box.height]);
    const detectedObjects = rawObjects.filter((o) => {
      if (!ANIMAL_LABELS.has(o.label)) return true;
      if (o.confidence < 0.72) return false;
      const overlapsHuman = [...personBoxes, ...faceBoxes].some((hb) => boxesOverlap(o.bbox, hb));
      return !overlapsHuman;
    });

    // Yedek Sınıflandırıcı: Sadece kadrajda hiç nesne ve hiç insan/yüz yoksa hafif MobileNet çalışsın
    if (state.mobilenetModel && detectedObjects.length === 0 && state.trackedFaces.length === 0 && (forceSave || state.scanCount % 2 === 0)) {
      const clsPreds = await state.mobilenetModel.classify(src.el, 3);
      for (const c of clsPreds) {
        if (c.probability < 0.38) continue;
        const tr = translateImageNet(c.className);
        if (tr) {
          detectedObjects.push({
            label: tr,
            confidence: Number(c.probability.toFixed(2)),
            bbox: [src.w * 0.22, src.h * 0.22, src.w * 0.56, src.h * 0.56],
          });
          break;
        }
      }
    }

    // Sürekli takip listesini güncelle + art arda görülme sayacı (streak)
    const activeSet = new Set(detectedObjects.map((o) => o.label));
    for (const k of Object.keys(state.seenStreaks)) {
      if (!activeSet.has(k)) state.seenStreaks[k] = 0;
    }
    for (const o of detectedObjects) {
      state.seenStreaks[o.label] = (state.seenStreaks[o.label] || 0) + 1;
      const existingIdx = state.trackedObjects.findIndex((t) => t.label === o.label);
      const entry = {
        label: o.label,
        confidence: o.confidence,
        bbox: o.bbox,
        verified: Boolean(state.verifiedOverrides[o.label]),
        lastSeenAt: nowMs,
      };
      if (existingIdx >= 0) state.trackedObjects[existingIdx] = entry;
      else state.trackedObjects.push(entry);

      // Arka arkaya 8 kez aynı şeyi gördüyse tekil sırayla Gemini'ye doğrulat
      if (state.seenStreaks[o.label] >= 8) {
        maybeVerifyRepeatedObject(o.label);
      }
    }

    const now = new Date();
    const nowEpoch = nowMs / 1000;
    const ts = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 8)}`;
    state.lastScanAt = now.toTimeString().slice(0, 8);
    state.latestObjects = detectedObjects;
    if (matchedFaces.length) state.latestFaces = matchedFaces;

    // 3. Hafızaya Kaydet (En az 2 kez art arda görülme + 15 sn soğuma süresi)
    const thumb = (detectedObjects.length > 0 || forceSave) ? captureThumbnail(220) : null;
    const objs = getLocalObjects();
    let changed = false;
    for (const o of detectedObjects) {
      if (!forceSave && (state.seenStreaks[o.label] || 0) < 2) continue;
      const finalLabel = state.verifiedOverrides[o.label]?.realLabel || o.label;
      const lastT = state.lastSavedAt[finalLabel] || 0;
      if (forceSave || (nowEpoch - lastT >= 15)) {
        objs.unshift({
          id: Date.now() + Math.floor(Math.random() * 1000),
          label: finalLabel,
          confidence: o.confidence,
          captured_at: ts,
          image_thumb: thumb,
        });
        state.lastSavedAt[finalLabel] = nowEpoch;
        changed = true;
      }
    }
    if (changed) setLocalObjects(objs);

    renderTrackedOverlay();

    const summary = [];
    if (state.trackedObjects.length) {
      summary.push("Nesneler: " + [...new Set(state.trackedObjects.map((o) => state.verifiedOverrides[o.label]?.realLabel || o.label))].join(", "));
    }
    if (state.trackedFaces.length) {
      summary.push("Yüz: " + state.trackedFaces.map((f) => (f.matched ? f.name : "Tanınmayan kişi")).join(", "));
    }
    document.getElementById("homeFeedback").textContent = summary.length ? summary.join(" · ") : "Kamerada nesne veya yüz bekleniyor...";
    document.getElementById("scanTimerText").textContent = `Son tarama: ${state.lastScanAt}`;
  } catch (err) {
    console.error(err);
  } finally {
    state.isScanning = false;
  }
}

// --- 3 SEVİYELİ YAPAY ZEKA YÖNLENDİRİCİ (İSTEMCİ TARAFI) ---
async function routeQuestionLocal(question, phoneAiApproved = false) {
  const qRaw = question.trim();
  const q = normalizeTr(qRaw);
  const settings = getLocalSettings();
  const offline = settings.offline_mode === "true";

  if (["merhaba", "selam", "gunaydin", "nasilsin"].some((w) => q.includes(w))) {
    const camMsg = isCameraRunning() ? "Kameram açık ve çevreyi tarıyorum." : "Kamerayı başlatırsanız çevreyi tarayabilirim.";
    return { level_name: "Seviye 1 - Sesli Asistan", answer: `Merhaba! Ben ANIKOLYE. ${camMsg}` };
  }

  if (["saat kac", "saati soyle"].some((w) => q.includes(w))) {
    return { level_name: "Seviye 1 - Hazır Cevap", answer: `Şu an saat ${new Date().toTimeString().slice(0, 5)}.` };
  }

  if (["pil", "sarj", "batarya"].some((w) => q.includes(w))) {
    if (state.batteryPercent === null) {
      return { level_name: "Seviye 1 - Hazır Cevap", answer: "Bu cihazda tarayıcı pil bilgisini paylaşmıyor." };
    }
    return { level_name: "Seviye 1 - Hazır Cevap", answer: `Cihaz pil seviyesi yüzde ${state.batteryPercent}.` };
  }

  if (["bu kisi kim", "karsimda kim", "kim var", "onumdeki kim"].some((w) => q.includes(w))) {
    if (!isCameraRunning()) return { level_name: "Seviye 2 - Yüz Tanıma", answer: "Kamera kapalı. Önce kamerayı başlatın." };
    if (!state.latestFaces.length) return { level_name: "Seviye 2 - Yüz Tanıma", answer: "Şu an kamerada bir yüz göremiyorum." };
    const matched = state.latestFaces.filter((f) => f.matched);
    if (matched.length) {
      return { level_name: "Seviye 2 - Yüz Tanıma (128-D)", answer: `Karşınızda ${matched.map((m) => `${m.name} (${m.relation})`).join(", ")} var.` };
    }
    return { level_name: "Seviye 2 - Yüz Tanıma", answer: "Bir yüz algıladım ancak kayıtlı kişiler arasında güvenilir eşleşme bulamadım." };
  }

  if (["onumde ne var", "ne goruyorsun", "su an ne var"].some((w) => q.includes(w))) {
    if (!isCameraRunning()) return { level_name: "Seviye 2 - Görüntü Analizi", answer: "Kamera açık değil. Önce kamerayı başlatın." };
    const parts = [];
    if (state.latestObjects.length) parts.push(`önünüzde ${[...new Set(state.latestObjects.map((o) => o.label))].join(", ")} görüyorum`);
    const matched = state.latestFaces.filter((f) => f.matched);
    if (matched.length) parts.push(`ayrıca ${matched.map((m) => m.name).join(", ")} burada`);
    return {
      level_name: "Seviye 2 - Canlı Tarama",
      answer: parts.length ? `Şu an ${parts.join(" ve ")}.` : "Şu an net tanımlayabildiğim bir nesne yok.",
    };
  }

  if (["en son ne", "son gorulen"].some((w) => q.includes(w))) {
    const objs = getLocalObjects();
    if (!objs.length) return { level_name: "Seviye 2 - Hafıza", answer: "Hafızada henüz kayıtlı nesne yok." };
    const r = objs[0];
    return { level_name: "Seviye 2 - Hafıza", answer: `En son saat ${r.captured_at.split(" ")[1].slice(0, 5)} sıralarında ${r.label} algıladım.` };
  }

  if (["nerede", "nerde", "gordun", "bul"].some((w) => q.includes(w))) {
    const objs = getLocalObjects();
    const matched = objs.find((o) => q.includes(normalizeTr(o.label)));
    if (matched) {
      return {
        level_name: "Seviye 2 - Hafıza Sorgusu",
        answer: `${matched.label} en son saat ${matched.captured_at.split(" ")[1].slice(0, 5)} sıralarında görüldü. (Bu bilgi son görüntülendiği zamanı gösterir.)`,
      };
    }
    return { level_name: "Seviye 2 - Hafıza Sorgusu", answer: "Hafızada bu nesneye ait kamera kaydı henüz yok." };
  }

  // Seviye 3: Telefon Destekli Gemini
  if (offline) {
    return { level_name: "Seviye 3 - Çevrimdışı", answer: "Çevrimdışı mod aktif. Bu soruyu internet olmadan yanıtlayamıyorum." };
  }
  if (settings.allow_phone_ai === "never") {
    return { level_name: "Seviye 3 - İzin Kapalı", answer: "Gizlilik ayarlarından telefon destekli yapay zekâ kapalı." };
  }
  if (settings.allow_phone_ai === "ask" && !phoneAiApproved) {
    return {
      level_name: "Seviye 3 - İzin Gerekiyor",
      answer: "Bu soruyu yerel modellerle yanıtlayamıyorum. Canlı görüntüyle telefon destekli yapay zekâ kullanmama izin verir misiniz?",
      needs_permission: true,
      pending_question: qRaw,
    };
  }
  if (!settings.gemini_api_key) {
    // Abartmadan sadece soruldugunda ucretsiz Turkce Wikipedia ozetine bak
    try {
      const topic = qRaw.replace(/(nedir|kimdir|ne demek|ne ise yarar|hakkinda|\?)/gi, "").trim();
      if (topic.length >= 2) {
        const wr = await fetch(`https://tr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic)}`);
        if (wr.ok) {
          const wdata = await wr.json();
          if (wdata.extract) {
            const shortTxt = wdata.extract.split(". ").slice(0, 2).join(". ") + ".";
            return { level_name: "Seviye 3 - İnternet Bilgi Özeti", answer: shortTxt };
          }
        }
      }
    } catch (_) {}
    const curObjs = state.trackedObjects.map((o) => state.verifiedOverrides[o.label]?.realLabel || o.label);
    return {
      level_name: "Seviye 3 - Yerel Asistan",
      answer: curObjs.length
        ? `Şu an kamerada ${[...new Set(curObjs)].join(", ")} görüyorum. Daha detaylı analiz için Gizlilik sekmesinden Gemini API anahtarı ekleyebilirsiniz.`
        : "Sorunuzu duydum. Daha derin görsel analiz için Gizlilik sekmesinden Gemini API anahtarı ekleyebilirsiniz.",
    };
  }

  try {
    const imgB64 = isCameraRunning() ? captureThumbnail(480) : null;
    const parts = [{ text: `Sen ANIKOLYE akıllı kolye asistanısın. Kısa ve doğal Türkçe yanıt ver. Soru: ${qRaw}` }];
    if (imgB64) parts.push({ inline_data: { mime_type: "image/jpeg", data: imgB64.split(",")[1] } });
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(settings.gemini_api_key)}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts }] }) }
    );
    const data = await r.json();
    const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "Yanıt alınamadı.";
    return { level_name: "Seviye 3 - Gemini Canlı Analiz", answer: txt };
  } catch (err) {
    return { level_name: "Seviye 3 - Hata", answer: "Yapay zekâ servisine bağlanılamadı." };
  }
}

// --- SOHBET & SES ---
function addChatBubble(role, text, meta = "") {
  const log = document.getElementById("chatLog");
  const div = document.createElement("div");
  div.className = `chat-bubble ${role}`;
  div.innerHTML = `<div class="chat-meta"><span>${role === "user" ? "Siz" : "ANIKOLYE"}</span><span>${meta}</span></div><div>${text}</div>`;
  log.prepend(div);
}

async function askQuestion(question, phoneAiApproved = false) {
  const q = question.trim();
  if (!q) return;
  document.getElementById("questionInput").value = "";
  if (!phoneAiApproved) addChatBubble("user", q);

  const res = await routeQuestionLocal(q, phoneAiApproved);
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
    if (state.handsfree && !res.needs_permission) startVoiceListening();
  });
}

function startVoiceListening() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) { alert("Tarayıcınız sesli konuşmayı desteklemiyor (Chrome/Edge önerilir)."); return; }
  const rec = new SpeechRec();
  rec.lang = "tr-TR";
  const micBtn = document.getElementById("btnMic");
  micBtn.classList.add("listening");
  rec.onresult = (ev) => askQuestion(ev.results[0][0].transcript);
  rec.onend = () => micBtn.classList.remove("listening");
  rec.onerror = () => micBtn.classList.remove("listening");
  rec.start();
}

// --- KİŞİ KAYDI ---
document.getElementById("btnCaptureFace").addEventListener("click", async () => {
  const src = getActiveVisualElement();
  if (!src || !state.faceReady) {
    alert("Önce kamerayı başlatın ve yüz modelinin yüklenmesini bekleyin.");
    return;
  }
  const statusEl = document.getElementById("faceSampleStatus");
  statusEl.textContent = "Yüz algılanıyor...";
  const det = await faceapi
    .detectSingleFace(src.el, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }))
    .withFaceLandmarks()
    .withFaceDescriptor();
  if (!det) { statusEl.textContent = "Yüz bulunamadı, kameraya bakın."; return; }
  state.pendingFaceEmbedding = Array.from(det.descriptor);
  state.pendingFaceThumb = captureThumbnail(160);
  statusEl.textContent = "✓ 128-D yüz vektörü alındı!";
});

document.getElementById("btnAddPerson").addEventListener("click", () => {
  const name = document.getElementById("personName").value.trim();
  const relation = document.getElementById("personRel").value.trim();
  const consent = document.getElementById("personConsent").checked;
  if (!name || !consent) { alert("Kişi adı ve açık izin onayı zorunludur."); return; }
  if (!state.pendingFaceEmbedding) { alert("Önce kameradan yüz örneği alın."); return; }

  const ppl = getLocalPeople();
  ppl.unshift({
    id: Date.now(),
    name,
    relation,
    embedding: state.pendingFaceEmbedding,
    photo_thumb: state.pendingFaceThumb,
  });
  setLocalPeople(ppl);
  state.pendingFaceEmbedding = null;
  state.pendingFaceThumb = null;
  document.getElementById("personName").value = "";
  document.getElementById("personRel").value = "";
  document.getElementById("personConsent").checked = false;
  document.getElementById("faceSampleStatus").textContent = "Henüz yüz alınmadı";
  renderMemory();
});

// --- HAFIZA & ARAYÜZ ---
function renderMemory() {
  const objs = getLocalObjects();
  const ppl = getLocalPeople();
  document.getElementById("objectList").innerHTML = objs.length
    ? objs.map((o) => `
      <div class="memory-item">
        <div class="memory-left">
          ${o.image_thumb ? `<img class="thumb-img" src="${o.image_thumb}" alt="${o.label}" />` : ""}
          <div><h3>${o.label}</h3><p>${o.captured_at} · Güven: %${Math.round(o.confidence * 100)}</p></div>
        </div>
        <button class="del-btn" onclick="deleteObject(${o.id})">Sil</button>
      </div>`).join("")
    : `<div class="card"><p class="muted">Henüz kaydedilmiş nesne yok.</p></div>`;

  document.getElementById("peopleList").innerHTML = ppl.length
    ? ppl.map((p) => `
      <div class="memory-item">
        <div class="memory-left">
          ${p.photo_thumb ? `<img class="thumb-img" src="${p.photo_thumb}" alt="${p.name}" />` : ""}
          <div><h3>${p.name}</h3><p>${p.relation || "İzinli kişi"} · 128-D Yüz Kayıtlı</p></div>
        </div>
        <button class="del-btn" onclick="deletePerson(${p.id})">Sil</button>
      </div>`).join("")
    : `<div class="card"><p class="muted">Henüz izinli kişi eklenmedi.</p></div>`;
}

window.deleteObject = (id) => { setLocalObjects(getLocalObjects().filter((o) => o.id !== id)); renderMemory(); };
window.deletePerson = (id) => { setLocalPeople(getLocalPeople().filter((p) => p.id !== id)); renderMemory(); };

function applySettings() {
  const s = getLocalSettings();
  document.body.classList.toggle("large-text", s.large_text === "true");
  document.body.classList.toggle("high-contrast", s.high_contrast === "true");
  document.getElementById("selectPhoneAi").value = s.allow_phone_ai;
  document.getElementById("chkOffline").checked = s.offline_mode === "true";
  state.autoTts = s.auto_tts !== "false";
  document.getElementById("chkAutoTts").checked = state.autoTts;
  state.autoScan = s.auto_scan !== "false";
  document.getElementById("chkAutoScan").checked = state.autoScan;
  if (s.gemini_api_key) document.getElementById("inputGeminiKey").placeholder = "Kayıtlı API anahtarı mevcut";
}

// Sekme geçişleri
document.querySelectorAll(".src-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".src-tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".src-panel").forEach((p) => p.classList.add("hidden"));
    tab.classList.add("active");
    state.activeSource = tab.dataset.src;
    document.getElementById(`panel-${state.activeSource}`).classList.remove("hidden");
  });
});

document.querySelectorAll(".nav-btn").forEach((b) => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((n) => n.classList.remove("active"));
    document.getElementById(`screen-${b.dataset.target}`).classList.add("active");
    b.classList.add("active");
    if (b.dataset.target === "objects" || b.dataset.target === "people") renderMemory();
  });
});

document.getElementById("btnToggleCam").addEventListener("click", () => (isCameraRunning() ? stopAllCameras() : startLocalCamera()));
document.getElementById("cameraSelect").addEventListener("change", () => { if (state.camStream && state.activeSource === "local") startLocalCamera(); });
document.getElementById("btnManualScan").addEventListener("click", () => runScan(true));
document.getElementById("btnGoAssistant").addEventListener("click", () => document.getElementById("nav-assistant").click());
document.getElementById("btnSendQuestion").addEventListener("click", () => askQuestion(document.getElementById("questionInput").value));
document.getElementById("questionInput").addEventListener("keydown", (e) => { if (e.key === "Enter") askQuestion(e.target.value); });
document.getElementById("btnMic").addEventListener("click", startVoiceListening);
document.querySelectorAll(".quick-btn").forEach((b) => b.addEventListener("click", () => askQuestion(b.dataset.q)));

document.getElementById("btnPermAllow").addEventListener("click", () => { if (state.pendingQuestion) askQuestion(state.pendingQuestion, true); });
document.getElementById("btnPermDeny").addEventListener("click", () => {
  document.getElementById("permissionBox").classList.add("hidden");
  addChatBubble("bot", "İzin verilmediği için telefon destekli analiz yapılmadı.");
});

document.getElementById("chkAutoScan").addEventListener("change", (e) => { state.autoScan = e.target.checked; saveLocalSettings({ auto_scan: String(e.target.checked) }); });
document.getElementById("chkHandsfree").addEventListener("change", (e) => { state.handsfree = e.target.checked; if (state.handsfree) startVoiceListening(); });
document.getElementById("btnLargeText").addEventListener("click", () => { saveLocalSettings({ large_text: String(!document.body.classList.contains("large-text")) }); applySettings(); });
document.getElementById("btnHighContrast").addEventListener("click", () => { saveLocalSettings({ high_contrast: String(!document.body.classList.contains("high-contrast")) }); applySettings(); });
document.getElementById("selectPhoneAi").addEventListener("change", (e) => saveLocalSettings({ allow_phone_ai: e.target.value }));
document.getElementById("chkAutoTts").addEventListener("change", (e) => { state.autoTts = e.target.checked; saveLocalSettings({ auto_tts: String(e.target.checked) }); });
document.getElementById("chkBackgroundMode").addEventListener("change", (e) => {
  state.backgroundMode = e.target.checked;
  if (state.backgroundMode && isCameraRunning()) enableWakeLock();
  else releaseWakeLock();
});
document.getElementById("chkOffline").addEventListener("change", (e) => saveLocalSettings({ offline_mode: String(e.target.checked) }));
document.getElementById("btnSaveKey").addEventListener("click", () => {
  const val = document.getElementById("inputGeminiKey").value.trim();
  saveLocalSettings({ gemini_api_key: val });
  document.getElementById("inputGeminiKey").value = "";
  alert("API anahtarı tarayıcıya kaydedildi.");
  applySettings();
});
document.getElementById("btnClearAll").addEventListener("click", () => {
  if (!confirm("Tüm nesne ve kişi kayıtları silinsin mi?")) return;
  localStorage.removeItem(LS_KEYS.OBJECTS);
  localStorage.removeItem(LS_KEYS.PEOPLE);
  state.lastSavedAt = {};
  renderMemory();
});

if ("getBattery" in navigator) {
  navigator.getBattery().then((bat) => {
    const upd = () => {
      state.batteryPercent = Math.round(bat.level * 100);
      state.batteryCharging = bat.charging;
      document.getElementById("homeBatText").textContent = `%${state.batteryPercent}${bat.charging ? " ⚡" : ""}`;
    };
    upd();
    bat.addEventListener("levelchange", upd);
    bat.addEventListener("chargingchange", upd);
  }).catch(() => {});
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

applySettings();
refreshCameraList();
loadModels();
