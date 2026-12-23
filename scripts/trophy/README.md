# Эргэдэг цом

`trophy.py` нь цомын 3D загварыг Blender (Cycles)-ээр зурж, кадруудыг `out/` дотор гаргана. Самбарын бичиг `plaque.png` зурагт байна.
Дахин гаргах шаардлага зөвхөн загвар, самбар өөрчлөгдвөл гарна.

```bash
# Python 3.13, bpy 5.3, libwebp, ffmpeg хэрэгтэй
python3.13 -m venv env && env/bin/pip install bpy
env/bin/python trophy.py --w 600 --spp 112 --frames 192
img2webp -loop 0 -lossy -q 72 -m 2 -d 42 out/turn_*.png -o ../../src/assets/trophy/trophy.webp
img2webp -lossy -q 88 out/turn_0000.png -o ../../src/assets/trophy/trophy-still.webp
```

Хурдан шалгах: `--w 380 --spp 48 --frames 8`. Зурагтай харьцуулах цайвар дэвсгэр: `--mode compare`.
