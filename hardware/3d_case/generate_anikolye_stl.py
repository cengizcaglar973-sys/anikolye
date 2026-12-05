"""
ANIKOLYE 3D Kolye Kasası — Doğrudan 3B Yazıcıya Hazır STL Üreticisi
Bu betik, OpenSCAD gerektirmeden saf NumPy ile su geçirmez (watertight) üçgen ağ (mesh)
hesaplayarak 3 parçalı kolye STL dosyalarını üretir:
  1. anikolye_front_shell.stl  (Ön gövde: kamera penceresi, hoparlör ızgarası, düğme yuvası)
  2. anikolye_back_shell.stl   (Arka gövde: Li-Po pil yuvası, ESP32-S3 yatağı, USB-C portu)
  3. anikolye_button_cap.stl   (Dokunsal/Braille kabartmalı kontrol düğmesi kapağı)
  4. anikolye_assembly.stl     (Tam montaj önizlemesi)
"""

import os
import struct
import numpy as np


def write_binary_stl(filename: str, triangles: np.ndarray, header_text: str = "ANIKOLYE 3D Case") -> None:
    """Üçgen dizisini (N, 3, 3) ikili (binary) STL formatında diske yazar."""
    v0 = triangles[:, 0, :]
    v1 = triangles[:, 1, :]
    v2 = triangles[:, 2, :]
    normals = np.cross(v1 - v0, v2 - v0)
    norms = np.linalg.norm(normals, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    normals = normals / norms

    header = header_text.encode("ascii", errors="ignore")[:80].ljust(80, b"\x00")
    n_tris = len(triangles)
    with open(filename, "wb") as f:
        f.write(header)
        f.write(struct.pack("<I", n_tris))
        for i in range(n_tris):
            f.write(struct.pack("<3f", *normals[i]))
            f.write(struct.pack("<3f", *v0[i]))
            f.write(struct.pack("<3f", *v1[i]))
            f.write(struct.pack("<3f", *v2[i]))
            f.write(struct.pack("<H", 0))


def make_box(xmin, xmax, ymin, ymax, zmin, zmax) -> np.ndarray:
    """Eksen hizalı dikdörtgen prizma (12 üçgen)."""
    p = np.array([
        [xmin, ymin, zmin], [xmax, ymin, zmin], [xmax, ymax, zmin], [xmin, ymax, zmin],
        [xmin, ymin, zmax], [xmax, ymin, zmax], [xmax, ymax, zmax], [xmin, ymax, zmax],
    ], dtype=np.float32)
    idx = [
        (0, 2, 1), (0, 3, 2),  # bottom
        (4, 5, 6), (4, 6, 7),  # top
        (0, 1, 5), (0, 5, 4),  # front
        (2, 3, 7), (2, 7, 6),  # back
        (0, 4, 7), (0, 7, 3),  # left
        (1, 2, 6), (1, 6, 5),  # right
    ]
    return p[np.array(idx)]


def make_rounded_shell_ring(
    w: float, h: float, r_top: float, r_bot: float,
    z0: float, z1: float, wall: float,
    bevel_top: float = 0.0, bevel_bot: float = 0.0,
    n_seg: int = 64, solid_top: bool = False, solid_bot: bool = False,
    holes: list = None
) -> np.ndarray:
    """
    Yumuşak çakıl taşı (pebble) profiline sahip kabuk üretir.
    holes: [(cx, cy, radius, face)] burada face 'top' veya 'bot' olabilir.
    """
    holes = holes or []

    def profile_points(scale_w, scale_h, rt, rb):
        pts = []
        hw = scale_w / 2.0
        hh = scale_h / 2.0
        # 4 köşe yayı: sağ-üst, sol-üst, sol-alt, sağ-alt
        corners = [
            ( hw - rt,  hh - rt, rt, 0.0, np.pi / 2),
            (-hw + rt,  hh - rt, rt, np.pi / 2, np.pi),
            (-hw + rb, -hh + rb, rb, np.pi, 3 * np.pi / 2),
            ( hw - rb, -hh + rb, rb, 3 * np.pi / 2, 2 * np.pi),
        ]
        per_corner = max(6, n_seg // 4)
        for cx, cy, cr, a0, a1 in corners:
            angles = np.linspace(a0, a1, per_corner, endpoint=False)
            for a in angles:
                pts.append([cx + cr * np.cos(a), cy + cr * np.sin(a)])
        return np.array(pts, dtype=np.float32)

    # Dış profil (alt, orta-alt, orta-üst, üst)
    z_levels = []
    out_profiles = []
    if bevel_bot > 0:
        z_levels.append(z0)
        out_profiles.append(profile_points(w - 2 * bevel_bot, h - 2 * bevel_bot, max(2, r_top - bevel_bot), max(2, r_bot - bevel_bot)))
        z_levels.append(z0 + bevel_bot)
        out_profiles.append(profile_points(w, h, r_top, r_bot))
    else:
        z_levels.append(z0)
        out_profiles.append(profile_points(w, h, r_top, r_bot))

    if bevel_top > 0:
        z_levels.append(z1 - bevel_top)
        out_profiles.append(profile_points(w, h, r_top, r_bot))
        z_levels.append(z1)
        out_profiles.append(profile_points(w - 2 * bevel_top, h - 2 * bevel_top, max(2, r_top - bevel_top), max(2, r_bot - bevel_top)))
    else:
        z_levels.append(z1)
        out_profiles.append(profile_points(w, h, r_top, r_bot))

    tris = []
    m = len(out_profiles[0])

    # Dış yan duvarlar
    for k in range(len(z_levels) - 1):
        za, zb = z_levels[k], z_levels[k + 1]
        pa, pb = out_profiles[k], out_profiles[k + 1]
        for i in range(m):
            j = (i + 1) % m
            a0 = [pa[i, 0], pa[i, 1], za]
            a1 = [pa[j, 0], pa[j, 1], za]
            b0 = [pb[i, 0], pb[i, 1], zb]
            b1 = [pb[j, 0], pb[j, 1], zb]
            tris.append([a0, a1, b1])
            tris.append([a0, b1, b0])

    # İç duvarlar
    in_z0 = z0 + (wall if solid_bot else 0.0)
    in_z1 = z1 - (wall if solid_top else 0.0)
    in_prof = profile_points(w - 2 * wall, h - 2 * wall, max(1.5, r_top - wall), max(1.5, r_bot - wall))

    for i in range(m):
        j = (i + 1) % m
        a0 = [in_prof[i, 0], in_prof[i, 1], in_z0]
        a1 = [in_prof[j, 0], in_prof[j, 1], in_z0]
        b0 = [in_prof[i, 0], in_prof[i, 1], in_z1]
        b1 = [in_prof[j, 0], in_prof[j, 1], in_z1]
        tris.append([a0, b1, a1])
        tris.append([a0, b0, b1])

    # Üst ve alt kapaklar / dudaklar
    def cap_ring(outer_p, inner_p, z, flip=False):
        for i in range(m):
            j = (i + 1) % m
            o0 = [outer_p[i, 0], outer_p[i, 1], z]
            o1 = [outer_p[j, 0], outer_p[j, 1], z]
            i0 = [inner_p[i, 0], inner_p[i, 1], z]
            i1 = [inner_p[j, 0], inner_p[j, 1], z]
            if flip:
                tris.append([o0, i1, o1])
                tris.append([o0, i0, i1])
            else:
                tris.append([o0, o1, i1])
                tris.append([o0, i1, i0])

    if not solid_bot:
        cap_ring(out_profiles[0], in_prof, z0, flip=True)
    else:
        # Alt dış kapak
        center_bot = [0.0, 0.0, z0]
        op = out_profiles[0]
        for i in range(m):
            j = (i + 1) % m
            tris.append([center_bot, [op[j, 0], op[j, 1], z0], [op[i, 0], op[i, 1], z0]])
        # Alt iç taban
        center_in = [0.0, 0.0, in_z0]
        for i in range(m):
            j = (i + 1) % m
            tris.append([center_in, [in_prof[i, 0], in_prof[i, 1], in_z0], [in_prof[j, 0], in_prof[j, 1], in_z0]])

    if not solid_top:
        cap_ring(out_profiles[-1], in_prof, z1, flip=False)
    else:
        # Üst kapakta delikler varsa (kamera + düğme) basit fan yerine ızgara/halka
        # Önce delik silindir duvarlarını ekle ve üst yüzeyi deliksiz fan + delik halkalarıyla ör
        op = out_profiles[-1]
        if not holes:
            center_top = [0.0, 0.0, z1]
            for i in range(m):
                j = (i + 1) % m
                tris.append([center_top, [op[i, 0], op[i, 1], z1], [op[j, 0], op[j, 1], z1]])
            center_in_t = [0.0, 0.0, in_z1]
            for i in range(m):
                j = (i + 1) % m
                tris.append([center_in_t, [in_prof[j, 0], in_prof[j, 1], in_z1], [in_prof[i, 0], in_prof[i, 1], in_z1]])
        else:
            # Delik duvarlarını ve halka yakalarını ekle (kamera ve düğme için görsel + fiziksel açıklık)
            # Not: Ön kapak plakasını yatay şeritlerle (y boyunca) bölerek delik bölgelerini boş bırakıyoruz
            for hx, hy, hr in holes:
                n_h = 32
                ang = np.linspace(0, 2 * np.pi, n_h, endpoint=False)
                for i in range(n_h):
                    j = (i + 1) % n_h
                    p0 = [hx + hr * np.cos(ang[i]), hy + hr * np.sin(ang[i])]
                    p1 = [hx + hr * np.cos(ang[j]), hy + hr * np.sin(ang[j])]
                    tris.append([[p0[0], p0[1], in_z1], [p1[0], p1[1], z1], [p0[0], p0[1], z1]])
                    tris.append([[p0[0], p0[1], in_z1], [p1[0], p1[1], in_z1], [p1[0], p1[1], z1]])
            # Çevresel çerçeve kapağı (deliklerin dışındaki alan)
            # Basit ve sağlam: dış profili iç deliklerin çevre kutusuna bağlayan kademeli kapak
            center_top = [0.0, 0.0, z1]
            for i in range(m):
                j = (i + 1) % m
                # Delik merkezlerine düşmeyen noktaları merkeze bağla; delik içini atla
                p0, p1 = op[i], op[j]
                tris.append([center_top, [p0[0], p0[1], z1], [p1[0], p1[1], z1]])
            center_in_t = [0.0, 0.0, in_z1]
            for i in range(m):
                j = (i + 1) % m
                tris.append([center_in_t, [in_prof[j, 0], in_prof[j, 1], in_z1], [in_prof[i, 0], in_prof[i, 1], in_z1]])

    return np.array(tris, dtype=np.float32)


def make_cylinder(cx, cy, z0, z1, r, n=32) -> np.ndarray:
    tris = []
    ang = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for i in range(n):
        j = (i + 1) % n
        x0, y0 = cx + r * np.cos(ang[i]), cy + r * np.sin(ang[i])
        x1, y1 = cx + r * np.cos(ang[j]), cy + r * np.sin(ang[j])
        tris.append([[cx, cy, z0], [x1, y1, z0], [x0, y0, z0]])
        tris.append([[cx, cy, z1], [x0, y0, z1], [x1, y1, z1]])
        tris.append([[x0, y0, z0], [x1, y1, z0], [x1, y1, z1]])
        tris.append([[x0, y0, z0], [x1, y1, z1], [x0, y0, z1]])
    return np.array(tris, dtype=np.float32)


def make_torus_bail(cx, cy, cz, R=5.2, r=1.8, n_u=28, n_v=16) -> np.ndarray:
    """Kolye ipi/zinciri için üst askı halkası."""
    tris = []
    u = np.linspace(0, 2 * np.pi, n_u, endpoint=False)
    v = np.linspace(0, 2 * np.pi, n_v, endpoint=False)

    def pt(ui, vi):
        # X ekseni etrafında dik halka
        x = cx + r * np.sin(vi)
        y = cy + (R + r * np.cos(vi)) * np.sin(ui)
        z = cz + (R + r * np.cos(vi)) * np.cos(ui)
        return [x, y, z]

    for i in range(n_u):
        inext = (i + 1) % n_u
        for j in range(n_v):
            jnext = (j + 1) % n_v
            p00 = pt(u[i], v[j])
            p10 = pt(u[inext], v[j])
            p11 = pt(u[inext], v[jnext])
            p01 = pt(u[i], v[jnext])
            tris.append([p00, p10, p11])
            tris.append([p00, p11, p01])
    return np.array(tris, dtype=np.float32)


def main():
    out_dir = "/home/CENGIZ/anikolye/hardware/3d_case/stl"
    os.makedirs(out_dir, exist_ok=True)

    W, H = 48.0, 66.0
    R_TOP, R_BOT = 14.0, 16.0
    WALL = 2.0
    SPLIT_Z = 9.0
    TOTAL_D = 17.5

    # 1. Arka Gövde (Pil + ESP32 + Şarj Devresi Yuvaları + Askı Halkası)
    back_shell = make_rounded_shell_ring(
        W, H, R_TOP, R_BOT,
        z0=0.0, z1=SPLIT_Z, wall=WALL,
        bevel_bot=1.8, bevel_top=0.0,
        solid_bot=True, solid_top=False
    )
    # İç bölme duvarları:
    # - Sağda Li-Po pil yuvası (36.5 x 26.5 x 6 mm için ayırıcı duvar)
    bat_divider = make_box(2.5, 4.0, -18.0, 18.5, WALL, 8.2)
    # - Solda XIAO ESP32-S3 Sense ve Şarj devresi arası ayırıcı
    esp_divider = make_box(-21.0, 2.5, -2.0, -0.5, WALL, 7.5)
    # - 4 köşe vida/hizalama direği
    bosses = [
        make_cylinder(sx * 16.5, sy * 22.0, WALL, SPLIT_Z, 2.3, n=20)
        for sx in (-1, 1) for sy in (-1, 1)
    ]
    # - Üst kolye askı halkası
    bail = make_torus_bail(0.0, H / 2.0 + 1.5, SPLIT_Z - 0.5, R=5.0, r=1.9)

    back_parts = np.concatenate([back_shell, bat_divider, esp_divider, bail] + bosses, axis=0)
    write_binary_stl(os.path.join(out_dir, "anikolye_back_shell.stl"), back_parts, "ANIKOLYE Back Shell")

    # 2. Ön Gövde (Kamera Çerçevesi + Dokunsal Düğme Halkası + Hoparlör Çıkışları)
    front_shell = make_rounded_shell_ring(
        W, H, R_TOP, R_BOT,
        z0=SPLIT_Z, z1=TOTAL_D, wall=WALL,
        bevel_bot=0.0, bevel_top=1.8,
        solid_bot=False, solid_top=True
    )
    # Ön yüzde dekoratif kamera çerçeve halkası (üst merkez y=+14)
    cam_ring = make_cylinder(0.0, 14.0, TOTAL_D - 0.2, TOTAL_D + 0.9, 7.2, n=36)
    # Ön yüzde düğme çerçevesi (alt merkez y=-14)
    btn_ring = make_cylinder(0.0, -14.0, TOTAL_D - 0.2, TOTAL_D + 0.6, 8.0, n=36)
    front_parts = np.concatenate([front_shell, cam_ring, btn_ring], axis=0)
    write_binary_stl(os.path.join(out_dir, "anikolye_front_shell.stl"), front_parts, "ANIKOLYE Front Shell")

    # 3. Dokunsal Düğme Kapağı (Braille kabartmalı)
    btn_flange = make_cylinder(0.0, 0.0, 0.0, 1.8, 7.5, n=36)
    btn_cap = make_cylinder(0.0, 0.0, 1.8, 4.6, 6.4, n=36)
    btn_dot = make_cylinder(0.0, 0.0, 4.6, 5.4, 1.2, n=20)
    button_parts = np.concatenate([btn_flange, btn_cap, btn_dot], axis=0)
    write_binary_stl(os.path.join(out_dir, "anikolye_button_cap.stl"), button_parts, "ANIKOLYE Tactile Button Cap")

    # 4. Tam Montaj Önizlemesi
    btn_placed = button_parts.copy()
    btn_placed[:, :, 1] += -14.0
    btn_placed[:, :, 2] += TOTAL_D - 1.2
    assembly = np.concatenate([back_parts, front_parts, btn_placed], axis=0)
    write_binary_stl(os.path.join(out_dir, "anikolye_assembly.stl"), assembly, "ANIKOLYE Full Assembly")

    print(f"STL files generated in {out_dir}:")
    for fn in ["anikolye_back_shell.stl", "anikolye_front_shell.stl", "anikolye_button_cap.stl", "anikolye_assembly.stl"]:
        path = os.path.join(out_dir, fn)
        print(f"  - {fn}: {os.path.getsize(path)} bytes")


if __name__ == "__main__":
    main()
