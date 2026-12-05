#!/usr/bin/env python3
"""
ANIKOLYE Telefon Uygulamasi Yerel Sunucusu
- Gercek kamera taramasi (3 saniyede bir otomatik + manuel)
- 128-boyutlu yuz tanima eslestirme (Oklid mesafesi + guven esigi)
- 3 Seviyeli Hibrit Yapay Zeka Yonlendiricisi (Seviye 1 / Seviye 2 / Seviye 3 Multimodal Gemini)
- SQLite yerel hafiza (nesne, izinli kisi, ayarlar)
"""

import json
import math
import os
import re
import sqlite3
import urllib.error
import urllib.request
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
DB_PATH = os.path.join(BASE_DIR, "anikolye.db")

# Canli kamera & cihaz durumu (tarayicidan gercek verilerle guncellenir)
LIVE_STATE = {
    "camera_active": False,
    "camera_source": "Kamera kapali",
    "last_scan_at": None,
    "latest_objects": [],      # [{"label": "telefon", "confidence": 0.91}]
    "latest_faces": [],        # [{"matched": True, "name": "Ayse", "relation": "Kizi", "confidence": 0.88}]
    "battery_percent": None,   # Gercek tarayici pil API'sinden gelir
    "battery_charging": None,
}

# Ayni nesneyi 15 saniye icinde tekrar tekrar veritabanina yazmamak icin soguma suresi
LAST_SAVED_AT = {}
SAVE_COOLDOWN_SEC = 15
FACE_DISTANCE_THRESHOLD = 0.52


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS object_memory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            label TEXT NOT NULL,
            environment TEXT,
            confidence REAL NOT NULL,
            captured_at TEXT NOT NULL,
            source TEXT DEFAULT 'otomatik-tarama',
            image_thumb TEXT
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS person_memory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            relation TEXT,
            consent_given INTEGER NOT NULL DEFAULT 1,
            embedding_json TEXT,
            photo_thumb TEXT,
            added_at TEXT NOT NULL
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )

    # Eski veritabani semasi varsa eksik sutunlari guvenle ekle
    obj_cols = {r[1] for r in cur.execute("PRAGMA table_info(object_memory)").fetchall()}
    if "image_thumb" not in obj_cols:
        cur.execute("ALTER TABLE object_memory ADD COLUMN image_thumb TEXT")

    ppl_cols = {r[1] for r in cur.execute("PRAGMA table_info(person_memory)").fetchall()}
    if "embedding_json" not in ppl_cols:
        cur.execute("ALTER TABLE person_memory ADD COLUMN embedding_json TEXT")
    if "photo_thumb" not in ppl_cols:
        cur.execute("ALTER TABLE person_memory ADD COLUMN photo_thumb TEXT")

    defaults = {
        "allow_phone_ai": "ask",       # ask | always | never
        "offline_mode": "false",
        "large_text": "false",
        "high_contrast": "false",
        "auto_tts": "true",
        "auto_scan": "true",
        "handsfree_listen": "false",
        "gemini_api_key": "",
        "esp32_cam_url": "",
    }
    for k, v in defaults.items():
        cur.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (k, v))

    # Eski simule ornek kayitlari temizle (yalnizca gercek taramalar kalsin)
    cur.execute("DELETE FROM object_memory WHERE source = 'ornek-kayit'")
    conn.commit()
    conn.close()


def get_settings_dict(conn):
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    return {r["key"]: r["value"] for r in rows}


def normalize_tr(text: str) -> str:
    rep = str.maketrans("çğıöşüÇĞİÖŞÜ", "cgiosuCGIOSU")
    return text.translate(rep).lower().strip()


def euclidean_distance(a, b) -> float:
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def match_faces(face_descriptors, conn):
    """128 boyutlu yuz vektorlerini izinli kisi kayitlariyla eslestirir."""
    people = conn.execute(
        "SELECT id, name, relation, embedding_json FROM person_memory WHERE consent_given = 1 AND embedding_json IS NOT NULL"
    ).fetchall()

    results = []
    for desc in face_descriptors:
        if not desc or len(desc) < 64:
            continue
        best_person = None
        best_dist = 999.0
        for p in people:
            try:
                emb = json.loads(p["embedding_json"])
            except Exception:
                continue
            if len(emb) != len(desc):
                continue
            dist = euclidean_distance(desc, emb)
            if dist < best_dist:
                best_dist = dist
                best_person = p

        if best_person and best_dist <= FACE_DISTANCE_THRESHOLD:
            conf = max(0.0, min(0.99, 1.0 - (best_dist / 0.85)))
            results.append({
                "matched": True,
                "person_id": best_person["id"],
                "name": best_person["name"],
                "relation": best_person["relation"] or "Tanidik kisi",
                "distance": round(best_dist, 4),
                "confidence": round(conf, 2),
            })
        else:
            results.append({
                "matched": False,
                "name": None,
                "distance": round(best_dist, 4) if best_person else None,
                "confidence": 0.0,
            })
    return results


def call_gemini_multimodal(api_key: str, question: str, image_b64: str = None, context_text: str = "") -> str:
    """Seviye 3: Gercek goruntu + soru ile Gemini REST API cagrisi."""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    parts = [
        {
            "text": (
                "Sen ANIKOLYE adli gorme engelli ve Alzheimer bireylere yardimci olan giyilebilir akilli kolye asistanisin. "
                "Kisa, net, saygili ve dogal Turkce konus. Emin olmadigin seyleri uydurma. "
                f"Mevcut yerel baglam: {context_text}\nKullanici sorusu: {question}"
            )
        }
    ]
    if image_b64:
        clean_b64 = image_b64.split(",")[-1]
        parts.append({
            "inline_data": {
                "mime_type": "image/jpeg",
                "data": clean_b64,
            }
        })

    payload = json.dumps({"contents": [{"parts": parts}]}).encode("utf-8")
    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=18) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        cands = data.get("candidates", [])
        if cands:
            return cands[0]["content"]["parts"][0]["text"].strip()
    return "Telefon destekli analizden yanit alinamadi."


def route_question(question: str, phone_ai_approved: bool = False, image_b64: str = None):
    q_raw = question.strip()
    q = normalize_tr(q_raw)
    conn = get_db()
    settings = get_settings_dict(conn)
    offline = settings.get("offline_mode") == "true"

    # --- DOGAL SOHBET / SELAMLAŞMA ---
    if any(w in q for w in ["merhaba", "selam", "gunaydin", "iyi aksamlar", "nasilsin"]):
        conn.close()
        cam_msg = "Kameram acik ve cevreyi tariyorum." if LIVE_STATE["camera_active"] else "Kamerayi baslatirsaniz cevreyi tarayabilirim."
        return {
            "level": 1,
            "level_name": "Seviye 1 - Sesli Asistan",
            "answer": f"Merhaba! Ben ANIKOLYE. {cam_msg} Bana 'Onumde ne var?' veya 'Bu kisi kim?' diye sorabilirsiniz.",
            "source": "Yerel konusma",
            "needs_permission": False,
        }

    if any(w in q for w in ["tesekkur", "sag ol", "harika", "aferin"]):
        conn.close()
        return {
            "level": 1,
            "level_name": "Seviye 1 - Sesli Asistan",
            "answer": "Rica ederim, her zaman yardima hazirim.",
            "source": "Yerel konusma",
            "needs_permission": False,
        }

    if any(w in q for w in ["saat kac", "saati soyle", "tarih", "bugun gunlerden"]):
        conn.close()
        now = datetime.now()
        return {
            "level": 1,
            "level_name": "Seviye 1 - Hazir Cevap",
            "answer": f"Su an saat {now.strftime('%H:%M')}.",
            "source": "Sistem saati",
            "needs_permission": False,
        }

    # --- SEVIYE 1: HAZIR KOMUTLAR ---
    if any(w in q for w in ["pil", "sarj", "batarya"]):
        conn.close()
        bat = LIVE_STATE["battery_percent"]
        if bat is None:
            return {
                "level": 1,
                "level_name": "Seviye 1 - Hazir Cevap",
                "answer": "Tarayici bu cihazda pil bilgisini paylasmiyor. Cihaz bagliysa ust gostergeden takip edebilirsiniz.",
                "source": "Pil API kontrolu",
                "needs_permission": False,
            }
        chg = " ve su an sarj oluyor" if LIVE_STATE["battery_charging"] else ""
        return {
            "level": 1,
            "level_name": "Seviye 1 - Hazir Cevap",
            "answer": f"Cihaz pil seviyesi yuzde {bat}{chg}.",
            "source": "Gercek pil sensoru",
            "needs_permission": False,
        }

    if any(w in q for w in ["baglanti", "kamera acik mi", "tariyor musun"]):
        conn.close()
        cam = "acik ve her 3 saniyede bir otomatik tariyor" if LIVE_STATE["camera_active"] else "su an kapali"
        return {
            "level": 1,
            "level_name": "Seviye 1 - Hazir Cevap",
            "answer": f"Kamera {cam}. Son tarama: {LIVE_STATE['last_scan_at'] or 'henuz yapilmadi'}.",
            "source": "Kamera durumu",
            "needs_permission": False,
        }

    if "son gorulen" in q or "en son ne" in q:
        row = conn.execute("SELECT * FROM object_memory ORDER BY id DESC LIMIT 1").fetchone()
        conn.close()
        if not row:
            return {
                "level": 2,
                "level_name": "Seviye 2 - Hafiza",
                "answer": "Hafizada henuz kaydedilmis bir nesne yok. Kamerayi acip etrafa tutabilirsiniz.",
                "source": "Nesne hafizasi",
                "needs_permission": False,
            }
        saat = row["captured_at"].split(" ")[-1]
        return {
            "level": 2,
            "level_name": "Seviye 2 - Hafiza",
            "answer": f"En son saat {saat} siralarinda {row['label']} algiladim (guven yuzde {int(row['confidence']*100)}).",
            "source": "Nesne hafizasi",
            "needs_permission": False,
        }

    # --- SEVIYE 2: CANLI SAHNE & YUZ TANIMA ---
    if any(w in q for w in ["bu kisi kim", "karsimda kim", "kim var", "kimi goruyorsun", "onumdeki kim"]):
        faces = LIVE_STATE["latest_faces"]
        conn.close()
        if not LIVE_STATE["camera_active"]:
            return {
                "level": 2,
                "level_name": "Seviye 2 - Yuz Tanima",
                "answer": "Kamera su an kapali. Kisiyi tanimam icin once kamerayi baslatin.",
                "source": "Kamera kontrolu",
                "needs_permission": False,
            }
        if not faces:
            return {
                "level": 2,
                "level_name": "Seviye 2 - Yuz Tanima",
                "answer": "Su an kamerada bir yuz goremiyorum.",
                "source": "Canli yuz algilama",
                "needs_permission": False,
            }
        matched = [f for f in faces if f.get("matched")]
        if matched:
            names = ", ".join(f"{m['name']} ({m['relation']})" for m in matched)
            return {
                "level": 2,
                "level_name": "Seviye 2 - Yuz Tanima",
                "answer": f"Karsinizda {names} var.",
                "source": "Izinli yuz tanima (128-D)",
                "needs_permission": False,
            }
        return {
            "level": 2,
            "level_name": "Seviye 2 - Yuz Tanima",
            "answer": "Bir yuz algiladim ancak kayitli kisiler arasinda guvenilir eslesme bulamadim.",
            "source": "Izinli yuz tanima / guven esigi",
            "needs_permission": False,
        }

    if any(w in q for w in ["onumde ne var", "ne goruyorsun", "su an ne var", "etrafa bak", "tara"]):
        objs = LIVE_STATE["latest_objects"]
        faces = LIVE_STATE["latest_faces"]
        conn.close()
        if not LIVE_STATE["camera_active"]:
            return {
                "level": 2,
                "level_name": "Seviye 2 - Goruntu Analizi",
                "answer": "Kamera acik degil. Ana ekrandan veya kamera butonundan taramayi baslatabilirsiniz.",
                "source": "Kamera kontrolu",
                "needs_permission": False,
            }
        parts = []
        if objs:
            uniq = list(dict.fromkeys(o["label"] for o in objs))
            parts.append(f"onunuzde {', '.join(uniq)} goruyorum")
        matched = [f for f in faces if f.get("matched")]
        if matched:
            parts.append(f"ayrica {', '.join(m['name'] for m in matched)} burada")
        elif faces:
            parts.append("taninmayan bir kisi de kadrajda")

        if parts:
            return {
                "level": 2,
                "level_name": "Seviye 2 - Canli Nesne Tanima",
                "answer": "Su an " + " ve ".join(parts) + ".",
                "source": "Canli kamera taramasi",
                "needs_permission": False,
            }
        return {
            "level": 2,
            "level_name": "Seviye 2 - Canli Nesne Tanima",
            "answer": "Su an net olarak tanimlayabildigim bir nesne yok, kamerayi biraz yaklastirip bekleyebilirsiniz.",
            "source": "Canli kamera taramasi",
            "needs_permission": False,
        }

    if any(w in q for w in ["nerede", "nerde", "gordun", "bul", "neler gordun"]):
        rows = conn.execute("SELECT * FROM object_memory ORDER BY id DESC LIMIT 100").fetchall()
        if "neler gordun" in q or "hafizada ne" in q:
            conn.close()
            if not rows:
                return {
                    "level": 2,
                    "level_name": "Seviye 2 - Hafiza",
                    "answer": "Hafizada henuz kayitli nesne yok.",
                    "source": "Nesne hafizasi",
                    "needs_permission": False,
                }
            summary = ", ".join(dict.fromkeys(r["label"] for r in rows[:8]))
            return {
                "level": 2,
                "level_name": "Seviye 2 - Hafiza Ozeti",
                "answer": f"Son kayitlarda sunlari gordum: {summary}.",
                "source": "Nesne hafizasi",
                "needs_permission": False,
            }

        matched = None
        for r in rows:
            if normalize_tr(r["label"]) in q:
                matched = r
                break
        conn.close()
        if matched:
            saat = matched["captured_at"].split(" ")[-1]
            env = matched["environment"] or "kamera goruntusunde"
            return {
                "level": 2,
                "level_name": "Seviye 2 - Hafiza Sorgusu",
                "answer": (
                    f"{matched['label'].capitalize()} en son saat {saat} siralarinda ({env}) goruldu. "
                    "Bu bilgi esyanin su an orada oldugunu degil, son goruntulendigi zamani gosterir."
                ),
                "source": "Nesne hafizasi",
                "needs_permission": False,
            }
        return {
            "level": 2,
            "level_name": "Seviye 2 - Hafiza Sorgusu",
            "answer": "Hafizada bu nesneye ait gercek bir kamera kaydi henuz yok.",
            "source": "Nesne hafizasi",
            "needs_permission": False,
        }

    # --- YEREL AKILLI BILGI & YARDIM MOTORU (API ANAHTARSIZ CALISIR) ---
    object_kb = {
        "telefon": "Telefon, arama yapmak ve mesajlasmak icin kullanilir. Anikolye uygulamaniz da telefonunuzda calisiyor.",
        "bardak": "Bardak, su veya sicak icecek icmek icin kullanilir. Icinde sicak sivi olabilecegine dikkat edin.",
        "sise": "Sise, su veya icecek saklamak icin kullanilir.",
        "kitap": "Kitap, okuma amacli basili materyaldir.",
        "saat": "Saat, gunun zamanini gosterir.",
        "makas": "Makas kesici bir alettir. Tutarken ve birakirken keskin ucuna dikkat edin.",
        "bicak": "Bicak kesici mutfak aletidir. Lutfen sap kismindan dikkatlice tutun.",
        "sandalye": "Sandalye oturmak icin kullanilir.",
        "masa": "Masa esya koymak veya calismak icin kullanilan duz yuzeydir.",
        "kumanda": "Kumanda, televizyon veya klimayi uzaktan kontrol etmek icin kullanilir.",
        "dizustu bilgisayar": "Dizustu bilgisayar, internete girmek ve calismak icin kullanilir.",
        "anahtar": "Anahtar, kapi veya kilit acmak icin kullanilir.",
        "kilit / anahtar": "Kilit veya anahtar guvenlik amacli kullanilir.",
        "gozluk": "Gozluk, gormeyi netlestirmek veya gunesten korunmak icin kullanilir.",
        "cuzdan": "Cuzdan, kimlik, kart ve para tasimak icin kullanilir.",
        "ilac kutusu": "Ilac kutusu saglik urunudur. Kullanmadan once ilac saatini veya yakinlariniza danismayi unutmayin.",
        "kalem": "Kalem yazi yazmak icin kullanilir.",
        "kulaklik": "Kulaklik, sesli yanitlari veya muzigi gizli dinlemek icin kullanilir.",
        "fincan / bardak": "Fincan, cay veya kahve gibi sicak icecekler icindir. Sicakligina dikkat edin.",
        "su sisesi": "Su sisesi icme suyu tasimak icin kullanilir.",
        "tabak": "Tabak yemek servisi icin kullanilir.",
        "lamba": "Lamba ortami aydinlatmak icin kullanilir.",
        "masa lambasi": "Masa lambasi calisma alanini aydinlatir.",
        "yastik": "Yastik dinlenme ve uyku icin kullanilir.",
        "ayakkabi": "Ayakkabi disari cikarken giyilir.",
        "kisi": "Karsinizda bir insan bulunuyor.",
    }

    if any(w in q for w in ["ne ise yarar", "nedir", "bu ne", "ne is yapar"]):
        target = None
        for k in object_kb:
            if normalize_tr(k) in q:
                target = k
                break
        if not target and LIVE_STATE["latest_objects"]:
            target = LIVE_STATE["latest_objects"][0]["label"]
        if target and target in object_kb:
            conn.close()
            return {
                "level": 2,
                "level_name": "Seviye 2 - Yerel Akilli Asistan",
                "answer": object_kb[target],
                "source": "Yerel nesne bilgi tabani",
                "needs_permission": False,
            }

    if any(w in q for w in ["yardim", "ne yapabilirsin", "neler yapabilirsin"]):
        conn.close()
        return {
            "level": 1,
            "level_name": "Seviye 1 - Asistan Rehberi",
            "answer": (
                "Kamerayla cevrenizdeki nesneleri 0,5 saniyede bir tarayabilir, izinli kisileri yuzlerinden taniyabilir, "
                "esyalarin en son ne zaman goruldugunu hatirlatabilir ve sorularinizi sesli yanitlayabilirim."
            ),
            "source": "Yerel asistan",
            "needs_permission": False,
        }

    # --- SEVIYE 3: TELEFON DESTEKLI MULTIMODAL YAPAY ZEKA ---
    allow_mode = settings.get("allow_phone_ai", "ask")
    api_key = settings.get("gemini_api_key", "").strip()
    conn.close()

    if offline:
        return {
            "level": 3,
            "level_name": "Seviye 3 - Cevrimdisi Sinir",
            "answer": "Cevrimdisi mod aktif. Bu ayrintili soruyu internet olmadan yanitlayamiyorum.",
            "source": "Cevrimdisi koruma",
            "needs_permission": False,
        }

    if allow_mode == "never":
        return {
            "level": 3,
            "level_name": "Seviye 3 - Izin Kapali",
            "answer": "Gizlilik ayarlarinizda telefon destekli yapay zeka kapali. Tahmin yurutmek yerine yaniti durdurdum.",
            "source": "Gizlilik ayarlari",
            "needs_permission": False,
        }

    if allow_mode == "ask" and not phone_ai_approved:
        return {
            "level": 3,
            "level_name": "Seviye 3 - Izin Gerekiyor",
            "answer": "Bu soruyu detayli yanitlamak icin telefon destekli yapay zeka kullanmama izin verir misiniz?",
            "source": "Telefon destegine yonlendirme",
            "needs_permission": True,
            "pending_question": q_raw,
        }

    if not api_key:
        # API anahtari yoksa ucretsiz Turkce Wikipedia ozeti + baglam ile kendisi yanitlasin
        try:
            topic = re.sub(r"(nedir|kimdir|ne demek|hakkinda bilgi|anlat|\?)", "", q_raw, flags=re.IGNORECASE).strip()
            if topic:
                import urllib.parse
                wiki_url = f"https://tr.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(topic)}"
                req = urllib.request.Request(wiki_url, headers={"User-Agent": "ANIKOLYE/1.0"})
                with urllib.request.urlopen(req, timeout=8) as r:
                    wdata = json.loads(r.read().decode("utf-8"))
                    if wdata.get("extract"):
                        short_extract = ". ".join(wdata["extract"].split(". ")[:2]).strip() + "."
                        return {
                            "level": 3,
                            "level_name": "Seviye 3 - Otonom Bilgi AI",
                            "answer": short_extract,
                            "source": "Turkce Bilgi Tabani (API Anahtarsiz)",
                            "needs_permission": False,
                        }
        except Exception:
            pass
        objs_now = ", ".join(dict.fromkeys(o["label"] for o in LIVE_STATE["latest_objects"]))
        ctx_msg = f" Su an kamerada {objs_now} goruyorum." if objs_now else ""
        return {
            "level": 3,
            "level_name": "Seviye 3 - Yerel AI",
            "answer": f"Sorunuzu duydum: '{q_raw}'.{ctx_msg} Daha derin gorsel yorumlama icin Gizlilik sekmesinden Gemini API anahtari da ekleyebilirsiniz.",
            "source": "Yerel akilli yonlendirici",
            "needs_permission": False,
        }

    try:
        ctx = f"Son gorulen nesneler: {[o['label'] for o in LIVE_STATE['latest_objects']]}"
        ai_ans = call_gemini_multimodal(api_key, q_raw, image_b64, ctx)
        return {
            "level": 3,
            "level_name": "Seviye 3 - Gemini Canli Analiz",
            "answer": ai_ans,
            "source": "Telefon destekli AI (canli goruntu)",
            "needs_permission": False,
        }
    except Exception as exc:
        return {
            "level": 3,
            "level_name": "Seviye 3 - Baglanti Hatasi",
            "answer": f"Telefon destekli yapay zekaya ulasilamadi ({exc}).",
            "source": "Ag hatasi",
            "needs_permission": False,
        }


class AnikolyeHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=STATIC_DIR, **kwargs)

    def _send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/status":
            conn = get_db()
            settings = get_settings_dict(conn)
            # API key'i maskeli goster
            has_key = bool(settings.get("gemini_api_key", "").strip())
            settings_safe = dict(settings)
            settings_safe["gemini_api_key"] = "********" if has_key else ""
            settings_safe["has_gemini_key"] = has_key
            obj_count = conn.execute("SELECT COUNT(*) FROM object_memory").fetchone()[0]
            ppl_count = conn.execute("SELECT COUNT(*) FROM person_memory").fetchone()[0]
            conn.close()
            return self._send_json({
                "live": LIVE_STATE,
                "settings": settings_safe,
                "counts": {"objects": obj_count, "people": ppl_count},
            })

        if parsed.path == "/api/memory":
            conn = get_db()
            objs = [dict(r) for r in conn.execute("SELECT * FROM object_memory ORDER BY id DESC LIMIT 100").fetchall()]
            ppl = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "relation": r["relation"],
                    "added_at": r["added_at"],
                    "has_face": bool(r["embedding_json"]),
                    "photo_thumb": r["photo_thumb"],
                }
                for r in conn.execute("SELECT * FROM person_memory ORDER BY id DESC").fetchall()
            ]
            conn.close()
            return self._send_json({"objects": objs, "people": ppl})

        if parsed.path == "/":
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        data = self._read_json()

        if parsed.path == "/api/ask":
            q = data.get("question", "")
            approved = bool(data.get("phone_ai_approved", False))
            img = data.get("image_b64")
            if not q.strip():
                return self._send_json({"error": "Soru bos olamaz."}, 400)
            return self._send_json(route_question(q, approved, img))

        if parsed.path == "/api/scan":
            # Gercek 3 saniyelik kamera taramasindan gelen nesne ve yuz verileri
            objects = data.get("objects", [])
            face_descriptors = data.get("face_descriptors", [])
            image_thumb = data.get("image_thumb")
            force_save = bool(data.get("force_save", False))
            source = data.get("source", "otomatik-3sn")

            now_dt = datetime.now()
            now_epoch = now_dt.timestamp()
            ts = now_dt.strftime("%Y-%m-%d %H:%M:%S")

            LIVE_STATE["camera_active"] = True
            LIVE_STATE["last_scan_at"] = now_dt.strftime("%H:%M:%S")
            LIVE_STATE["latest_objects"] = objects

            conn = get_db()
            matched_faces = match_faces(face_descriptors, conn)
            LIVE_STATE["latest_faces"] = matched_faces

            saved_labels = []
            for obj in objects:
                lbl = str(obj.get("label", "")).strip()
                conf = float(obj.get("confidence", 0.0))
                if not lbl or conf < 0.45:
                    continue
                last_t = LAST_SAVED_AT.get(lbl, 0.0)
                if force_save or (now_epoch - last_t >= SAVE_COOLDOWN_SEC):
                    conn.execute(
                        "INSERT INTO object_memory (label, environment, confidence, captured_at, source, image_thumb) VALUES (?, ?, ?, ?, ?, ?)",
                        (lbl, "canli kamera", conf, ts, source, image_thumb),
                    )
                    LAST_SAVED_AT[lbl] = now_epoch
                    saved_labels.append(lbl)

            conn.commit()
            conn.close()
            return self._send_json({
                "ok": True,
                "saved_labels": saved_labels,
                "faces": matched_faces,
                "scan_time": LIVE_STATE["last_scan_at"],
            })

        if parsed.path == "/api/telemetry":
            if "camera_active" in data:
                LIVE_STATE["camera_active"] = bool(data["camera_active"])
            if "camera_source" in data:
                LIVE_STATE["camera_source"] = str(data["camera_source"])
            if "battery_percent" in data:
                LIVE_STATE["battery_percent"] = data["battery_percent"]
            if "battery_charging" in data:
                LIVE_STATE["battery_charging"] = data["battery_charging"]
            return self._send_json({"ok": True})

        if parsed.path == "/api/people":
            name = data.get("name", "").strip()
            relation = data.get("relation", "").strip()
            consent = bool(data.get("consent", False))
            embedding = data.get("embedding")
            photo_thumb = data.get("photo_thumb")
            if not name or not consent:
                return self._send_json({"error": "Kisi eklemek icin ad ve acik izin zorunludur."}, 400)
            if not embedding or not isinstance(embedding, list) or len(embedding) < 64:
                return self._send_json({"error": "Yuz tanima icin once kameradan yuz ornegi alinmalidir."}, 400)
            ts = datetime.now().strftime("%Y-%m-%d %H:%M")
            conn = get_db()
            conn.execute(
                "INSERT INTO person_memory (name, relation, consent_given, embedding_json, photo_thumb, added_at) VALUES (?, ?, 1, ?, ?, ?)",
                (name, relation, json.dumps(embedding), photo_thumb, ts),
            )
            conn.commit()
            conn.close()
            return self._send_json({"ok": True})

        if parsed.path == "/api/settings":
            conn = get_db()
            for k, v in data.items():
                if k == "gemini_api_key" and v == "********":
                    continue
                conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (k, str(v)))
            conn.commit()
            conn.close()
            return self._send_json({"ok": True})

        return self._send_json({"error": "Bilinmeyen uc nokta"}, 404)

    def do_DELETE(self):
        parsed = urlparse(self.path)
        m_obj = re.match(r"^/api/memory/objects/(\d+)$", parsed.path)
        m_ppl = re.match(r"^/api/memory/people/(\d+)$", parsed.path)
        conn = get_db()
        if m_obj:
            conn.execute("DELETE FROM object_memory WHERE id = ?", (int(m_obj.group(1)),))
            conn.commit()
            conn.close()
            return self._send_json({"ok": True})
        if m_ppl:
            conn.execute("DELETE FROM person_memory WHERE id = ?", (int(m_ppl.group(1)),))
            conn.commit()
            conn.close()
            return self._send_json({"ok": True})
        if parsed.path == "/api/memory/all":
            conn.execute("DELETE FROM object_memory")
            conn.execute("DELETE FROM person_memory")
            conn.commit()
            conn.close()
            LAST_SAVED_AT.clear()
            return self._send_json({"ok": True})
        conn.close()
        return self._send_json({"error": "Bulunamadi"}, 404)


def run(port=8765):
    init_db()
    server = ThreadingHTTPServer(("0.0.0.0", port), AnikolyeHandler)
    print(f"ANIKOLYE Gercek Zamanli Uygulama calisiyor: http://localhost:{port}")
    server.serve_forever()


if __name__ == "__main__":
    run()
