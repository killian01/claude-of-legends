# The Fevertide's news picture: Dain close, mid Blazing Jab, under the
# Fevertide's warm screen edge. Replaces the wide match capture that
# scripts/news_fevertide.mjs takes.
#
#   node scripts/present_champion.mjs dain <dir> --size 1600x900 --keys Q --keep \
#     --alone Q=3,-5,7,near --near -1.5,3,8.4
#   python3 scripts/news_fevertide_frame.py <dir>/burst/frame-0001.png \
#     src/ui/news_art/fevertide.webp
#
# Frame 1 of the jab's burst is the fist at full reach with Dain's face three
# quarters on. The edge is laid as the HUD's .br-fever-glow draws it in a
# match (src/ui/royale_hud.ts): an amber inset glow and a pale warm rim.
import sys
from PIL import Image, ImageDraw, ImageFilter
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB').crop((230, 20, 1430, 695)).resize((1280, 720), Image.LANCZOS)
W, H = im.size
# The warm edge, as the HUD draws it: an amber inset glow and a pale rim.
mask = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(mask)
d.rectangle((0, 0, W, H), fill=150)
d.rectangle((70, 60, W - 70, H - 60), fill=0)
mask = mask.filter(ImageFilter.GaussianBlur(70))
amber = Image.new('RGB', (W, H), (255, 128, 30))
im = Image.composite(amber, im, mask)
rim = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(rim)
d.rectangle((0, 0, W, H), fill=140)
d.rectangle((14, 14, W - 14, H - 14), fill=0)
rim = rim.filter(ImageFilter.GaussianBlur(14))
im = Image.composite(Image.new('RGB', (W, H), (255, 196, 110)), im, rim)
im.save(out, 'WEBP', quality=82, method=6)
