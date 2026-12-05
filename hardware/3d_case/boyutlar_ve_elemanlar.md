# ANIKOLYE — 3B Kolye Kasası ve Devre Elemanları Boyut Tablosu

Bu belge, **ANIKOLYE** akıllı kolye prototipinin 3B baskı kasası ile içindeki donanım bileşenlerinin milimetrik (`mm`) ölçülerini içerir.

---

## 1. Kolye (Dış Kasa) Boyutları

| Özellik | Ölçü | Açıklama |
| :--- | :--- | :--- |
| **Genişlik × Yükseklik** | `48,0 × 66,0 mm` | Üst askı halkası hariç ana gövde |
| **Toplam Kalınlık** | `17,5 mm` | Arka kapak `9,0 mm` + Ön kapak `8,5 mm` |
| **Duvar Kalınlığı** | `2,0 mm` | Dış kabuk et kalınlığı |
| **Köşe Yuvarlatma** | `R 14,0 mm` (üst) / `R 16,1 mm` (alt) | Çakıl taşı (pebble) ergonomik form |
| **Üst Kolye Askı Halkası** | `Ø 11,0 mm` dış / `Ø 4,8 mm` delik | Kalınlık `6,5 mm` (ip/zincir geçişi) |
| **Kamera Açıklığı** | `Ø 9,5 mm` (dış pah `Ø 14,0 mm`) | Ön-üst merkezde |
| **Düğme Açıklığı** | `Ø 13,6 mm` | Ön-alt merkezde |
| **USB-C Şarj Yuvası** | `11,2 × 4,2 mm` | Alt kenarda oval açıklık |
| **Durum LED Kanalı** | `Ø 1,6 mm` | Alt kenarda şarj LED'i için |
| **Hoparlör Ses Yarıkları** | `5 adet` (`4,2 × 1,2 mm`) | Ön-üst omuz bölgesinde |
| **M2 Vida Yuvaları** | `4 köşe` (`Ø 4,6 mm` dış / `Ø 1,8 mm` delik) | Ön ve arka kapağı sabitlemek için |

---

## 2. Devre Elemanları ve İç Bölme Boyutları

| Bileşen | Eleman Boyutu (Modelde) | Kasa İçi Bölme (Toleranslı) | Konumu |
| :--- | :--- | :--- | :--- |
| **XIAO ESP32-S3 Sense** | `17,5 × 21,0 mm` (çift kat PCB + RF kalkan + MicroSD) | `18,5 × 22,0 × 11,5 mm` | Üst-sol / merkez |
| **Kamera Modülü** | `8,5 × 8,5 × 2,2 mm` taban + `Ø 7,2 × 2,6 mm` lens | Ön lens deliğine hizalı | Üst merkez (`y = +14 mm`) |
| **3,7 V Li-Po Pil** | `16,0 × 34,0 × 5,2 mm` *(502535 / 602535 tipi)* | `26,5 × 36,5 × 6,0 mm` | Sağ bölme (`1,4 mm` duvarla izole) |
| **Şarj & Koruma Devresi** | `16,0 × 23,0 × 1,4 mm` PCB + USB-C soket (`9 × 7 × 3 mm`) | `17,5 × 26,0 × 4,5 mm` | Alt-sol (USB-C çıkışına hizalı) |
| **Mini Hoparlör** | `Ø 14,0 × 3,4 mm` | `Ø 16,5 × 4,0 mm` | Üst omuz (`y = +23,5 mm`) |
| **Kontrol Anahtarı (Switch)** | `6,0 × 6,0 × 2,2 mm` (+ `Ø 3,4 mm` pim) | Ön düğme merkezine hizalı | Alt merkez (`y = -14 mm`) |
| **Dokunsal Düğme Kapağı** | `Ø 13,0 × 2,8 mm` (+ `Ø 15,0 × 2,0 mm` flanş) | İçbükey yüzey + `R 0,9 mm` kabartma nokta | Ön-alt merkez |

---

## 3. İlgili 3B Tasarım Dosyaları
- [anikolye_pendant.scad](anikolye_pendant.scad) — Parametrik ana tasarım (ön, arka, düğme ve tam montaj)
- [anikolye_open_assembled.scad](anikolye_open_assembled.scad) — Kapaksız, devre elemanları yerleştirilmiş görünüm
- `stl/` — Doğrudan 3B yazıcıya hazır `.stl` dosyaları
