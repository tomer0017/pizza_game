"""Who lives in the district. `-- --quick name name` renders small previews of some of them."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from people import *

SKIN = {"pale": "#fbd3b4", "fair": "#f5c09a", "warm": "#eaa877", "olive": "#d99a66", "tan": "#c17f4c", "brown": "#8f5730", "dark": "#6b3e23"}

# The owners of the pizzerias: what a player can choose to be.
PLAYERS = {
    "marco": dict(skin=SKIN["warm"], hair="#2f2019", jaw=0.05, fat=1.12, nose=(0.17, 0.15, 0.135), brow=0.050, eyes="#5a3418",
                  parts=[("cap", dict(front=52, side=92, back=122, thick=0.07)), "toque", ("moustache", dict(size=1.05, curl=0.12)), "chef_jacket", "scarf"]),
    "sofia": dict(skin=SKIN["fair"], hair="#4b2515", hair_light="#7a4022", jaw=0.24, eyes="#6b3b1c", fem=True, lids=0.4, lashes=0.017, lips="#d24a4a",
                  brow=0.024, brow_colour="#3c1f12", nose=(0.10, 0.105, 0.085), shirt="#d8322a", shoulders=0.86,
                  parts=[("locks", dict(length=0.95, front_gap=52, wave=0.13, thick=0.17)), ("fringe", dict(polar=52, width=40, lean=18, count=6)), "bandana", "earrings", ("neckline", dict(depth=0.34))]),
    "luca": dict(skin=SKIN["warm"], hair="#4a2c18", hair_light="#75492a", jaw=0.18, eyes="#4d7a3a", brow=0.040, mouth="open", shirt="#ffffff",
                 parts=[("curls", dict(size=0.185, count=190, front=44)), ("collar", {}), ("apron", dict(colour="#2f7d4f"))]),
    "elena": dict(skin=SKIN["fair"], hair="#c9ccd1", hair_light="#eef0f3", jaw=0.12, fat=1.06, eyes="#5b7f95", fem=True, lashes=0.014, brow=0.022, brow_colour="#9a9ea6", lips="#cc4a55",
                  shirt="#2f7d4f", shoulders=0.92, parts=[("curls", dict(size=0.215, count=130, front=40, side=80, back=112, lift=0.07)), "glasses", ("earrings", dict(drop=True)), ("necklace", dict(colour="#ffffff")), ("neckline", dict(depth=0.2))]),
    "gina": dict(skin=SKIN["pale"], hair="#a8481f", hair_light="#d86f33", jaw=0.22, eyes="#3f8f6a", fem=True, lashes=0.015, freckles=True, brow=0.024, brow_colour="#8a3a18", lips="#c9504a", nose=(0.10, 0.10, 0.085),
                 shoulders=0.88, parts=[("cap", dict(front=44, side=86, back=120, thick=0.10, part=-0.1)), ("fringe", dict(polar=54, width=42, lean=-24, count=6)), ("tail", {}), ("toque", dict(lean=-0.06)), "chef_jacket"]),
    "dario": dict(skin=SKIN["brown"], hair="#17100d", jaw=0.14, eyes="#3c2212", brow=0.042, mouth="open", nose=(0.15, 0.13, 0.115), shirt="#f4a42c", blush=0.25, blush_colour="#c0482c",
                  parts=[("cap", dict(front=50, side=86, back=122, thick=0.055, grooves=40, depth=0.008)), ("beard", dict(size=0.075)), ("apron", dict(colour="#23312a"))]),
    "rosa": dict(skin=SKIN["tan"], hair="#1d1210", hair_light="#44241a", jaw=0.20, eyes="#4a2814", fem=True, lashes=0.018, lips="#c2373f", brow=0.026, shirt="#fff6e6", shoulders=0.88, blush=0.35, blush_colour="#d2553c",
                 parts=[("cap", dict(front=42, side=88, back=124, thick=0.09, part=0.0)), ("bun", {}), ("flowers", dict(count=7)), ("earrings", dict(size=0.15)), ("neckline", dict(depth=0.26)), ("apron", dict(colour="#c8472e"))]),
    "beppe": dict(skin=SKIN["pale"], hair="#e8e6e1", hair_light="#ffffff", jaw=0.04, fat=1.14, nose=(0.18, 0.16, 0.14), brow=0.056, eyes="#4f7fa8", shirt="#c8d8e8",
                  parts=[("curls", dict(front=20, side=96, back=116, size=0.15, count=170, skip_top=66)), ("moustache", dict(size=1.15, curl=0.02, droop=0.03)), ("glasses", dict(colour="#3a3f47", thick=0.018)), ("overalls", {}), ("collar", dict(colour="#c8d8e8"))]),
}

CUSTOMERS = {
    "boy": dict(skin=SKIN["fair"], hair="#5a3018", hair_light="#86502c", jaw=0.06, fat=1.05, tall=0.99, eye_size=1.10, brow=0.028, mouth="open", freckles=True, nose=(0.10, 0.10, 0.085), shirt="#2f9a8a", shoulders=0.78,
                parts=[("cap", dict(front=44, side=80, back=116, thick=0.12, grooves=18, depth=0.03, top=0.06)), ("fringe", dict(polar=50, width=40, lean=26, count=7, thick=0.13)), ("neckline", dict(depth=0.2))]),
    "girl": dict(skin=SKIN["pale"], hair="#d99a3a", hair_light="#f6c766", jaw=0.08, fat=1.05, tall=0.99, eye_size=1.12, fem=True, brow=0.020, brow_colour="#a8702a", lips="#d8605a", nose=(0.09, 0.09, 0.075), eyes="#3c7fb0", mouth="open", shirt="#ff8fb0", shoulders=0.76,
                 parts=[("cap", dict(front=42, side=82, back=118, thick=0.09, part=0.0)), ("pigtails", {}), ("fringe", dict(polar=52, width=40, count=7)), ("neckline", dict(depth=0.2))]),
    "teen": dict(skin=SKIN["olive"], hair="#1f1713", jaw=0.16, eyes="#4a2a16", brow=0.036, shirt="#5b4bb0", shoulders=0.88,
                 parts=[("cap", dict(front=50, side=80, back=112, thick=0.10)), ("fringe", dict(polar=60, width=46, lean=30, count=8, thick=0.14)), ("hood", dict(colour="#5b4bb0")), "headphones"]),
    "student": dict(skin=SKIN["warm"], hair="#2a1a12", jaw=0.20, eyes="#5a3418", brow=0.036, shirt="#3c4f6b", mouth="open",
                    parts=[("cap", dict(front=46, side=82, back=118, thick=0.12, part=0.28, top=0.05)), ("glasses", dict(colour="#22252c", square=True)), ("collar", dict(colour="#f4f1ea"))]),
    "grandma": dict(skin=SKIN["pale"], hair="#e9e4e6", hair_light="#ffffff", jaw=0.08, fat=1.08, eyes="#6b7f95", fem=True, lashes=0.012, brow=0.020, brow_colour="#b9b2b6", lips="#c9606a", shirt="#8a6bb0", shoulders=0.92, mouth="open",
                    parts=[("cap", dict(front=40, side=86, back=120, thick=0.12)), ("bun", dict(size=0.42)), ("glasses", dict(colour="#e0a52c", thick=0.016)), ("necklace", dict(colour="#fff6ea")), ("neckline", dict(depth=0.16))]),
    "grandpa": dict(skin=SKIN["fair"], hair="#d6d6d6", hair_light="#f4f4f4", jaw=0.08, fat=1.08, nose=(0.17, 0.15, 0.13), eyes="#4a6a80", brow=0.050, shirt="#7a5a3c",
                    parts=[("curls", dict(front=10, side=96, back=118, size=0.13, count=190, skip_top=62)), ("moustache", dict(size=0.95, curl=0.0, droop=0.02)), ("ball_cap", dict(colour="#6b6f5a")), ("suit", dict(colour="#7a5a3c", shirt="#f1ead8", tie="#3d6b4a", bow=True))]),
    "tourist": dict(skin=SKIN["fair"], hair="#6b3c1e", hair_light="#9a5e33", jaw=0.18, eyes="#3f7fa0", fem=True, lips="#d2504a", brow=0.024, shirt="#3aa6a0", shoulders=0.88, mouth="open",
                    parts=[("locks", dict(length=1.05, front_gap=54, wave=0.10)), ("straw_hat", {}), ("neckline", dict(depth=0.3)), ("necklace", dict(colour="#ffb52e", size=0.04))]),
    "business": dict(skin=SKIN["warm"], hair="#1b1512", jaw=0.20, eyes="#4a2a16", brow=0.044, shirt="#2c3a55", shoulders=1.04,
                     parts=[("cap", dict(front=44, side=80, back=114, thick=0.11, part=-0.30, grooves=30, depth=0.010)), ("beard", dict(size=0.07)), ("glasses", dict(colour="#15171c", lens="#12141a", square=True)), "suit"]),
    "artist": dict(skin=SKIN["pale"], hair="#1a1518", jaw=0.22, eyes="#6f4a8a", fem=True, lashes=0.018, lips="#c2263a", brow=0.024, shirt="#ffffff", stripes="#26324a", shoulders=0.86,
                   parts=[("locks", dict(length=0.35, front_gap=50, wave=0.02, waves=1, thick=0.17, end_curl=0.25, count=24)), ("fringe", dict(polar=57, width=44, count=8, thick=0.13)), "beret", ("scarf", dict(colour="#d8322a"))]),
    "chef": dict(skin=SKIN["olive"], hair="#241812", jaw=0.06, fat=1.10, nose=(0.16, 0.14, 0.125), brow=0.050, eyes="#4a2814", mouth="open",
                 parts=[("cap", dict(front=52, side=90, back=120, thick=0.07)), ("toque", dict(lean=0.09, size=1.02)), ("beard", dict(size=0.08)), ("chef_jacket", dict(piping="#2f7d4f", buttons="#2f7d4f"))]),
    "surfer": dict(skin=SKIN["tan"], hair="#e0b25a", hair_light="#f8dd98", jaw=0.20, eyes="#2f8fb8", brow=0.034, brow_colour="#b98634", mouth="open", shirt="#ff7a3d", stripes="#ffd34a", blush=0.3,
                   parts=[("locks", dict(length=0.55, front_gap=46, wave=0.10, thick=0.15, count=24)), ("fringe", dict(polar=46, width=36, lean=-34, count=6)), ("glasses", dict(colour="#ffffff", lens="#2a7fa8", z=0.60, size=0.235))]),
    "professor": dict(skin=SKIN["pale"], hair="#bdb9b4", hair_light="#e6e2dc", jaw=0.16, nose=(0.14, 0.14, 0.12), brow=0.052, eyes="#5a7a5a", shirt="#6b5238",
                      parts=[("curls", dict(front=22, side=98, back=118, size=0.21, count=110, skip_top=48, jitter=0.5)), ("glasses", dict(colour="#4a3524")), ("suit", dict(colour="#6b5238", shirt="#f4ead2", tie="#8a2f2f", bow=True))]),
    "musician": dict(skin=SKIN["dark"], hair="#140e0c", hair_light="#2e201a", jaw=0.18, eyes="#3a2010", brow=0.036, mouth="open", nose=(0.15, 0.13, 0.11), shirt="#c8322a", blush=0.2, blush_colour="#a03a28",
                     parts=[("curls", dict(size=0.20, count=230, front=40, side=86, back=112, lift=0.20)), ("glasses", dict(colour="#e0a52c", lens="#4a2a6a", thick=0.02)), ("collar", dict(colour="#c8322a"))]),
    "gardener": dict(skin=SKIN["fair"], hair="#b86a30", hair_light="#d98d4c", jaw=0.06, fat=1.10, nose=(0.16, 0.14, 0.125), brow=0.044, eyes="#4d7a3a", shirt="#e6d6b0", freckles=True,
                     parts=[("cap", dict(front=50, side=92, back=120, thick=0.08)), ("beard", dict(size=0.10)), ("straw_hat", dict(ribbon="#3d7a4a", brim=1.50)), ("overalls", dict(colour="#4a7a4f"))]),
    "runner": dict(skin=SKIN["brown"], hair="#1a110d", hair_light="#3c251a", jaw=0.22, eyes="#4a2814", fem=True, lashes=0.016, lips="#b5483c", brow=0.026, shirt="#2f9ad0", shoulders=0.86, mouth="open", blush=0.25, blush_colour="#c0482c",
                   parts=[("cap", dict(front=42, side=84, back=116, thick=0.07, grooves=34)), ("curls", dict(front=-1, side=-1, back=-1, count=1)), ("bun", dict(at=(0, 0.42, 1.20), size=0.46, twist=False)), "headband", ("neckline", dict(depth=0.26))]),
    "diva": dict(skin=SKIN["olive"], hair="#7a1f2a", hair_light="#b23a44", jaw=0.24, eyes="#3f7a5a", fem=True, lashes=0.022, lips="#d0213a", eyeshadow="#8a5aa8", brow=0.022, brow_colour="#5a1720", shirt="#7a2a8a", shoulders=0.90,
                 parts=[("locks", dict(length=0.85, front_gap=56, wave=0.16, waves=2.6, thick=0.19, flare=0.2)), ("fringe", dict(polar=50, width=38, lean=36, count=6, thick=0.15)), ("earrings", dict(size=0.17)), ("necklace", dict(colour="#ffd34a", size=0.065)), ("neckline", dict(depth=0.36))]),
    "detective": dict(skin=SKIN["fair"], hair="#3a2a20", jaw=0.20, eyes="#5a6a7a", brow=0.044, brow_tilt=0.18, shirt="#a88a5c", nose=(0.13, 0.14, 0.12),
                      parts=[("cap", dict(front=52, side=84, back=118, thick=0.07)), ("fedora", {}), ("moustache", dict(size=0.72, curl=0.03)), ("suit", dict(colour="#a88a5c", shirt="#f4f1ea", tie="#2c3a55"))]),
    "baker": dict(skin=SKIN["warm"], hair="#8a5a30", hair_light="#b8824c", jaw=0.10, fat=1.08, eyes="#6b3b1c", fem=True, lips="#c9504a", brow=0.024, mouth="open", shirt="#f6dfe2", shoulders=0.94,
                  parts=[("cap", dict(front=44, side=88, back=122, thick=0.09, part=0.0)), ("bun", dict(at=(0, 0.62, 0.72), size=0.34)), ("bandana", dict(colour="#4a90b8", front=46, side=74)), ("apron", dict(colour="#ffffff"))]),
    "sailor": dict(skin=SKIN["tan"], hair="#3a2618", jaw=0.12, fat=1.04, eyes="#3c7fb0", brow=0.044, shirt="#ffffff", stripes="#2a5a9a", nose=(0.15, 0.14, 0.12), blush=0.3,
                   parts=[("cap", dict(front=52, side=88, back=120, thick=0.07)), ("officer_cap", dict(top="#ffffff", band="#22406e")), ("beard", dict(size=0.095)), ("scarf", dict(colour="#22406e"))]),
    "pilot": dict(skin=SKIN["dark"], hair="#120c0a", jaw=0.22, eyes="#3c2212", fem=True, lashes=0.016, lips="#b53a40", brow=0.026, shirt="#1d2a44", shoulders=0.90, blush=0.2, blush_colour="#a03a28", mouth="open",
                  parts=[("cap", dict(front=46, side=88, back=124, thick=0.08)), ("bun", dict(at=(0, 0.82, 0.10), size=0.34)), ("officer_cap", dict(top="#24345a", band="#141c30")), ("suit", dict(colour="#1d2a44", tie="#141c30"))]),
    "gamer": dict(skin=SKIN["pale"], hair="#3a8f8a", hair_light="#6fd0c4", jaw=0.14, eyes="#4a5fa8", fem=True, eye_size=1.06, lips="#d8605a", brow=0.022, brow_colour="#2a6a66", shirt="#2b2f3a", shoulders=0.84,
                  parts=[("locks", dict(length=0.45, front_gap=50, wave=0.03, waves=1, thick=0.16, end_curl=0.2, count=24)), ("fringe", dict(polar=58, width=46, count=9, thick=0.12)), ("hood", dict(colour="#2b2f3a")), ("headphones", dict(colour="#f4f4f6", accent="#ff6aa0"))]),
    "florist": dict(skin=SKIN["warm"], hair="#2c1a14", hair_light="#5a3524", jaw=0.20, eyes="#4d7a3a", fem=True, lips="#cc4a55", brow=0.024, shirt="#fff6e6", shoulders=0.86, mouth="open",
                    parts=[("locks", dict(length=1.10, front_gap=54, wave=0.07, thick=0.16)), "flowers", ("neckline", dict(depth=0.30)), ("apron", dict(colour="#5b8f5a"))]),
    "twin": dict(skin=SKIN["olive"], hair="#6a4326", hair_light="#96643c", jaw=0.05, fat=1.06, tall=0.98, eye_size=1.10, brow=0.030, nose=(0.10, 0.10, 0.085), shirt="#ffd34a", shoulders=0.78, eyes="#5a3418", mouth="open",
                 parts=[("curls", dict(size=0.17, count=210, front=30, side=92, back=116, skip_top=70, lift=0.02)), ("ball_cap", dict(colour="#d8322a", visor="#ffffff", badge="#ffffff")), ("neckline", dict(depth=0.2))]),
    "magician": dict(skin=SKIN["fair"], hair="#1a1518", jaw=0.26, eyes="#7a4aa0", brow=0.034, brow_tilt=0.22, brow_lift=0.03, shirt="#1c1a24", nose=(0.115, 0.13, 0.10),
                     parts=[("cap", dict(front=50, side=88, back=120, thick=0.07)), "top_hat", ("moustache", dict(size=0.85, curl=0.18)), "monocle", ("suit", dict(colour="#2a2636", shirt="#ffffff", tie="#b02a4a", bow=True))]),
}


def main():
    a = args()
    quick = "--quick" in a
    everyone = {**PLAYERS, **CUSTOMERS}
    names = [n for n in a if n in everyone] or list(everyone)
    moods = ["calm"] if "--calm" in a else ["calm", "happy"]
    for name in names:
        for mood in moods:
            portrait(everyone[name], mood, 288 if quick else 640, 20 if quick else 90)
            render(f"people/{name}-{mood}.png")


if __name__ == "__main__":
    main()
