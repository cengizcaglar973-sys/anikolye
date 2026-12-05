# ANIKOLYE — 3B Baskı Kolye Kasası

Bu klasör, **ANIKOLYE** akıllı kolye prototipi için tasarlanmış 3B yazdırılabilir kasa dosyalarını içerir.

## Boyutlar ve İç Yerleşim (48 × 66 × 17.5 mm)
- **XIAO ESP32-S3 Sense + Kamera Modülü:** Üst-sol/merkez bölme (`22 × 18.5 × 11.5 mm`), ön kamera lens açıklığı (`Ø 9.5 mm`) ile hizalı.
- **3,7 V Li-Po Pil (ör. 502535 / 602535):** Sağ tarafta izole edilmiş pil bölmesi (`36.5 × 26.5 × 6.0 mm`). Elektronik karttan ayırıcı duvarla ayrılmıştır.
- **Şarj ve Koruma Devresi:** Alt-sol bölme (`26 × 17.5 × 4.5 mm`), alt kenarda USB-C şarj girişi ve durum LED kanalı.
- **Mini Hoparlör:** Üst omuz akustik odası (`Ø 16.5 × 4.0 mm`), kullanıcıya doğru yönlendirilmiş ses çıkış yarıkları.
- **Dokunsal Kontrol Düğmesi:** Alt-ön merkezde `Ø 13 mm` parmak ucuyla kolayca hissedilebilen kabartma noktalı düğme kapağı.

## Dosyalar
- `anikolye_pendant.scad`: Tüm ölçüleri parametrik olarak düzenleyebileceğiniz OpenSCAD kaynak dosyası.
- `generate_anikolye_stl.py`: Doğrudan `.stl` dosyalarını üreten Python betiği.
- `stl/anikolye_front_shell.stl`: Ön kapak.
- `stl/anikolye_back_shell.stl`: Arka kapak ve iç bölmeler.
- `stl/anikolye_button_cap.stl`: Dokunsal düğme kapağı.
- `stl/anikolye_assembly.stl`: Montaj önizlemesi.

## Önerilen 3B Baskı Ayarları
- **Malzeme:** PETG (ısı ve darbe dayanımı için önerilen) veya PLA+
- **Katman Yüksekliği:** `0.2 mm` (düğme kapağı için `0.12 mm`)
- **Dolgu (Infill):** `%20–25` (hafiflik için)
- **Destek (Support):** Yalnızca üst askı halkası ve USB-C portu için dokunma plakası desteği (`Touching Buildplate`)
