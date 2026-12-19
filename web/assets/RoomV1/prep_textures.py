# Poly Haven (CC0) の元画像 textures/*_diff.jpg / *_nor.jpg から、セット用の色に染めた画像を作る。
# Run: blender -b --python prep_textures.py
# 元画像の取得: https://api.polyhaven.com/files/<id> の Diffuse / nor_gl の 1k jpg
# 染め方: 輝度の凹凸だけ残して、狙いの色（sRGB）に置き換える。柄は輝度差で残る
import bpy, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, "textures")

# id, 出力名, 狙いの色(sRGB), (幅, 高さ), 輝度のコントラスト
# 出力名の違う2色（wood_dark / wood_light）は同じ元画像から作り、法線は `wood_nor` を共有する
# upholstery は元画像が 2:3 なので縦横比を保つ（build_set.py の TEXTURED も同じ比率で UV を振る）
JOBS = [
    ("herringbone_parquet", "floor", (0.78, 0.59, 0.40), (1024, 1024), 1.0),
    ("polar_fleece", "carpet", (0.82, 0.62, 0.60), (512, 512), 1.0),
    ("beige_wall_001", "wall", (0.93, 0.68, 0.47), (512, 512), 1.0),
    ("floral_jacquard", "upholstery", (0.88, 0.79, 0.62), (512, 768), 1.4),
    ("dark_wood", "wood_dark", (0.32, 0.16, 0.11), (512, 512), 1.6),
    ("dark_wood", "wood_light", (0.72, 0.52, 0.34), (512, 512), 1.6),
]
# 法線を出力名と別名で保存するもの（同じ法線を複数の色で共有して GLB を軽くする）
NOR_NAME = {"wood_dark": "wood", "wood_light": "wood"}

def load_raw(path, size):
    w, h = size
    img = bpy.data.images.load(path)
    # 色空間変換を挟まず、ファイルの値のまま扱う
    img.colorspace_settings.name = "Non-Color"
    img.scale(w, h)
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)

def save(px, name, size):
    img = bpy.data.images.new(name, size[0], size[1])
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(px.reshape(-1))
    img.filepath_raw = os.path.join(TEX, name + ".jpg")
    img.file_format = "JPEG"
    img.save()

for pid, out, tint, size, contrast in JOBS:
    diff = load_raw(os.path.join(TEX, f"{pid}_diff.jpg"), size)
    lum = diff[..., 0] * 0.2126 + diff[..., 1] * 0.7152 + diff[..., 2] * 0.0722
    norm = np.clip(lum / lum.mean(), 0.0, 4.0) ** contrast
    # 平均が狙いの色になるように明るさを合わせる
    norm = norm / norm.mean()
    rgb = np.clip(norm[..., None] * np.array(tint, dtype=np.float32), 0.0, 1.0)
    out_px = np.concatenate([rgb, np.ones_like(rgb[..., :1])], axis=-1)
    save(out_px, f"{out}_diff", size)
    save(load_raw(os.path.join(TEX, f"{pid}_nor.jpg"), size), f"{NOR_NAME.get(out, out)}_nor", size)
    print("prepared", out)
