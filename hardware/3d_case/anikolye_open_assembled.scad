// ANIKOLYE - Kapaksız Kurulmuş Sistem (Arka Kapak + Tüm Devre Elemanları)
// OpenSCAD'de F5 ile renkli montaj görünümünü inceleyebilirsiniz.

$fn = 64;

// --- ANA GÖVDE ÖLÇÜLERİ ---
body_w = 48.0; body_h = 66.0; body_d = 17.5;
wall = 2.0; corner_r = 14.0; split_z = 9.0;
bat_h = 36.5;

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
        minkowski() {
            linear_extrude(height = body_d - 4.0)
                offset(delta = -2.0)
                rounded_pebble_2d(body_w, body_h, corner_r);
            translate([0, 0, 2.0]) sphere(r = 2.0, $fn = 24);
        }
        // Üst kolye askı halkası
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

// --- 1. ARKA KAPAK ---
module back_shell() {
    color("#2c3e50")
    difference() {
        union() {
            difference() {
                intersection() {
                    outer_shell_solid();
                    translate([-50, -50, -5]) cube([100, 120, split_z + 5]);
                }
                inner_cavity();
            }
            // Pil bölmesi ayırıcı duvarı
            translate([3.5, -bat_h/2, wall]) cube([1.4, bat_h, 6.2]);
            // ESP32 destek çıkıntısı
            translate([-19, 2, wall]) cube([1.5, 22, 3.0]);
            // 4 köşe M2 vida yuvası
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
        // Durum LED deliği
        translate([-15, -body_h/2 - 1, 5.5])
            rotate([-90, 0, 0]) cylinder(h = 6, d = 1.6);
    }
}

// --- 2. 3.7V LI-PO PİL ---
module lipo_battery() {
    translate([13.6, 0, wall + 0.2]) {
        // Ana pil gövdesi (alüminyum folyo kesesi)
        color("#bdc3c7")
            translate([-8.0, -17.0, 0]) cube([16.0, 34.0, 5.2]);
        // Üst koruma bandı (Kapton sarı bant)
        color("#f39c12")
            translate([-8.1, -17.1, 0]) cube([16.2, 4.5, 5.4]);
        // Kırmızı (+) ve Siyah (-) pil kabloları
        color("#e74c3c")
            translate([-4.0, -21.0, 2.5]) cube([1.0, 4.5, 1.0]);
        color("#222222")
            translate([-6.0, -21.0, 2.5]) cube([1.0, 4.5, 1.0]);
    }
}

// --- 3. XIAO ESP32-S3 SENSE + KAMERA ---
module xiao_esp32_s3_sense() {
    translate([-7.5, 13.5, wall + 0.2]) {
        // Alt XIAO ESP32-S3 PCB
        color("#111827")
            translate([-8.75, -10.5, 0]) cube([17.5, 21.0, 1.6]);
        // Metalik RF koruma kalkanı
        color("#95a5a6")
            translate([-6.0, -5.0, 1.6]) cube([12.0, 10.0, 2.0]);
        // Sense genişleme kartı (üst kat)
        color("#1f2937")
            translate([-8.75, -10.5, 3.8]) cube([17.5, 21.0, 1.4]);
        // Sense MicroSD yuvası
        color("#cbd5e1")
            translate([-6.5, 2.0, 5.2]) cube([11.0, 8.0, 1.4]);
        // Esnek şerit kablo (FPC)
        color("#d97706")
            translate([-2.5, -2.0, 5.2]) cube([10.0, 5.0, 0.4]);
    }
    // Kamera sensör modülü (ön kamera açıklığına hizalı: x=0, y=14)
    translate([0, 14.0, wall + 5.8]) {
        color("#1e293b")
            translate([-4.25, -4.25, 0]) cube([8.5, 8.5, 2.2]);
        color("#0f172a")
            translate([0, 0, 2.2]) cylinder(h = 2.6, d = 7.2);
        color("#38bdf8")
            translate([0, 0, 4.8]) cylinder(h = 0.4, d = 3.6); // Lens camı
    }
}

// --- 4. ŞARJ VE KORUMA DEVRESİ (USB-C) ---
module charger_pcb() {
    translate([-7.5, -17.5, wall + 0.2]) {
        // Mavi şarj devresi kartı
        color("#0284c7")
            translate([-8.0, -11.5, 0]) cube([16.0, 23.0, 1.4]);
        // USB-C soketi (alt kenara hizalı)
        color("#cbd5e1")
            translate([-4.5, -13.0, 1.4]) cube([9.0, 7.0, 3.0]);
        // Şarj entegresi ve koruma çipi
        color("#1e293b")
            translate([-2.5, 1.0, 1.4]) cube([5.0, 5.0, 1.2]);
        color("#ef4444")
            translate([-6.5, -9.0, 1.4]) cube([1.5, 1.5, 0.8]); // Durum LED
    }
}

// --- 5. MİNİ HOPARLÖR ---
module mini_speaker() {
    translate([0, 23.5, wall + 6.0]) {
        color("#4c1d95")
            cylinder(h = 2.2, d = 14.0);
        color("#a78bfa")
            translate([0, 0, 2.2]) cylinder(h = 1.2, d = 11.5);
    }
}

// --- 6. DOKUNSAL KONTROL DÜĞMESİ (SWITCH) ---
module tactile_switch() {
    translate([0, -14.0, wall + 5.0]) {
        color("#334155")
            translate([-3.0, -3.0, 0]) cube([6.0, 6.0, 2.2]);
        color("#e11d48")
            translate([0, 0, 2.2]) cylinder(h = 1.6, d = 3.4);
    }
}

// --- TAM KURULMUŞ (KAPAKSIZ) MONTAJ ---
back_shell();
lipo_battery();
xiao_esp32_s3_sense();
charger_pcb();
mini_speaker();
tactile_switch();
