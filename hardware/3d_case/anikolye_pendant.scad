// ANIKOLYE - Akıllı Kolye 3B Baskı Parametrik Tasarımı (OpenSCAD)
// Tüm ölçüler milimetre (mm) cinsindendir.

$fn = 64;

// --- ANA GÖVDE ÖLÇÜLERİ ---
body_w = 48.0;       // Genişlik
body_h = 66.0;       // Yükseklik (kolye halkası hariç)
body_d = 17.5;       // Toplam kalınlık
wall   = 2.0;        // Duvar kalınlığı
corner_r = 14.0;     // Alt/üst köşe yuvarlatma
split_z = 9.0;       // Ön/arka kapak birleşim düzlemi

// --- BİLEŞEN BÖLME ÖLÇÜLERİ (İç Tolerans Dahil) ---
bat_w = 26.5;  bat_h = 36.5;  bat_d = 6.0;   // 3.7V Li-Po (örn. 502535 / 602535)
esp_w = 18.5;  esp_h = 22.0;  esp_d = 11.5;  // XIAO ESP32-S3 Sense + Kamera
chg_w = 17.5;  chg_h = 26.0;  chg_d = 4.5;   // Şarj ve koruma devresi (USB-C)
spk_d = 16.5;  spk_h = 4.0;                  // Mini hoparlör (Ø 16 mm)
btn_d = 13.0;                                // Dokunsal kontrol düğmesi kapağı
cam_d = 9.5;                                 // Kamera lens açıklığı

// --- SEÇİM: "assembly", "front", "back", "button" ---
part = "assembly";

module rounded_pebble_2d(w, h, r) {
    hull() {
        translate([-(w/2 - r),  (h/2 - r)]) circle(r = r);
        translate([ (w/2 - r),  (h/2 - r)]) circle(r = r);
        translate([-(w/2 - r*1.15), -(h/2 - r*1.15)]) circle(r = r*1.15);
        translate([ (w/2 - r*1.15), -(h/2 - r*1.15)]) circle(r = r*1.15);
    }
}

module outer_shell_solid() {
    union() {
        // Ana yumuşak çakıl taşı gövde
        minkowski() {
            linear_extrude(height = body_d - 4.0, center = false)
                translate([0, 0])
                offset(delta = -2.0)
                rounded_pebble_2d(body_w, body_h, corner_r);
            translate([0, 0, 2.0]) sphere(r = 2.0, $fn = 24);
        }
        // Üst kolye askı halkası (Bail)
        translate([0, body_h/2 + 2.5, body_d/2])
        rotate([0, 90, 0])
        difference() {
            cylinder(h = 6.5, r = 5.5, center = true);
            cylinder(h = 8.0, r = 2.4, center = true);
        }
    }
}

module inner_cavity() {
    translate([0, 0, wall])
    linear_extrude(height = body_d - 2*wall)
        offset(delta = -wall)
        rounded_pebble_2d(body_w, body_h, corner_r);
}

module front_shell() {
    difference() {
        intersection() {
            outer_shell_solid();
            translate([-50, -50, split_z]) cube([100, 120, 30]);
        }
        // İç boşluk
        inner_cavity();
        // Kamera lens deliği (üst merkez)
        translate([0, 14, body_d - 3])
            cylinder(h = 6, d = cam_d);
        // Kamera dekoratif pah halkası
        translate([0, 14, body_d - 0.8])
            cylinder(h = 1.2, d1 = cam_d, d2 = cam_d + 4.5);
        // Dokunsal kontrol düğmesi deliği (alt merkez)
        translate([0, -14, body_d - 3])
            cylinder(h = 6, d = btn_d + 0.6);
        // Hoparlör ses çıkış yarıkları (üst omuz)
        for (i = [-2 : 2]) {
            translate([i * 3.2, 26.5, body_d - 3.5])
                hull() {
                    translate([0, -1.5, 0]) cylinder(h = 5, d = 1.2);
                    translate([0,  1.5, 0]) cylinder(h = 5, d = 1.2);
                }
        }
    }
}

module back_shell() {
    difference() {
        union() {
            difference() {
                intersection() {
                    outer_shell_solid();
                    translate([-50, -50, -5]) cube([100, 120, split_z + 5]);
                }
                inner_cavity();
            }
            // Pil koruma bölmesi ayırıcı duvarı (sağ tarafta Li-Po yuvası)
            translate([3.5, -bat_h/2, wall])
                cube([1.4, bat_h, 6.2]);
            // ESP32 destek çıkıntıları
            translate([-19, 2, wall]) cube([1.5, 22, 3.0]);
            // M2 vida yuvaları (4 köşe)
            for (sx = [-1, 1], sy = [-1, 1]) {
                translate([sx * 16.5, sy * 21.5, wall])
                    difference() {
                        cylinder(h = split_z - wall, d = 4.6);
                        cylinder(h = split_z - wall + 0.5, d = 1.8);
                    }
            }
        }
        // Alt USB-C şarj portu açıklığı
        translate([-7.5, -body_h/2 - 1, 3.5])
            hull() {
                translate([-3.5, 0, 0]) rotate([-90, 0, 0]) cylinder(h = 6, d = 4.2);
                translate([ 3.5, 0, 0]) rotate([-90, 0, 0]) cylinder(h = 6, d = 4.2);
            }
        // Durum LED ışık kanalı
        translate([-15, -body_h/2 - 1, 5.5])
            rotate([-90, 0, 0]) cylinder(h = 6, d = 1.6);
    }
}

module button_cap() {
    union() {
        cylinder(h = 2.0, d = btn_d + 2.0); // İç tutucu flanş
        translate([0, 0, 2.0])
            difference() {
                cylinder(h = 2.8, d = btn_d);
                // Görme engelli kullanıcılar için parmak ucu içbükeyliği
                translate([0, 0, 5.5]) sphere(r = 4.2);
            }
        // Merkezde dokunsal kabartma nokta
        translate([0, 0, 4.1]) sphere(r = 0.9);
    }
}

if (part == "front") {
    front_shell();
} else if (part == "back") {
    back_shell();
} else if (part == "button") {
    button_cap();
} else {
    color("#2c3e50", 0.92) front_shell();
    color("#34495e", 0.95) back_shell();
    color("#e67e22") translate([0, -14, body_d - 3.2]) button_cap();
}
