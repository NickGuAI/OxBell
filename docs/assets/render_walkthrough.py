#!/usr/bin/env python3
"""Render original, fictional OxBell illustrations. No network or runtime data.

Requires Python 3 + Pillow for regeneration only; no product dependency.
Run: python3 docs/assets/render_walkthrough.py
Fonts: Nimbus Roman Bold and Nimbus Sans Regular/Bold, resolved by fontconfig.
On systems without fontconfig, pass --serif, --sans and --bold font file paths.
Artwork and text are drawn here; no screenshots, external images or font files
are copied into the repository. Outputs contain no timestamps or author tags.
The GIF plays once; the static walkthrough includes every step.

Contract references (relative to the repository root):
  packages/oxbell/src/native/onboarding.ts — roles, task briefs and review
  packages/oxbell/src/native/delivery.ts — acceptance and original-thread reply
  docs/HUB-WATCH.md — Hub rules, routing and the local controller
  docs/COMMON-RULES.md — approved, scoped reusable procedures
  roles/README.md — OldBlue, project managers and task workers
"""

import argparse
import math
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageFont


WIDTH = 720
SCALE = 2
PAPER = "#F6F0E3"
INK = "#253A38"
RUST = "#A44930"
GOLD = "#AD813A"
SAGE = "#DDE5D9"
CREAM = "#FFFCF4"
MUTED = "#5B6258"
LINE = "#B8B6A1"
STEPS = ("Comment", "Manager", "Worker", "Reply")


def font_file(explicit, family):
    if explicit:
        return explicit
    try:
        found = subprocess.check_output(
            ["fc-match", "-f", "%{file}", family], text=True
        ).strip()
    except (OSError, subprocess.CalledProcessError) as error:
        raise SystemExit("Pass --serif, --sans and --bold font paths.") from error
    if not found or not Path(found).is_file():
        raise SystemExit("Requested font unavailable; pass explicit font paths.")
    return found


class Canvas:
    def __init__(self, height, fonts):
        self.image = Image.new("RGB", (WIDTH * SCALE, height * SCALE), PAPER)
        self.draw = ImageDraw.Draw(self.image)
        self.fonts = fonts

    def box(self, xy, fill=CREAM, outline=INK, width=2, radius=12):
        self.draw.rounded_rectangle(
            tuple(round(v * SCALE) for v in xy), radius=radius * SCALE,
            fill=fill, outline=outline, width=width * SCALE,
        )

    def line(self, points, fill=INK, width=2):
        self.draw.line([(round(x * SCALE), round(y * SCALE)) for x, y in points],
                       fill=fill, width=width * SCALE, joint="curve")

    def text(self, x, y, value, size=30, face="sans", fill=INK, anchor="lt"):
        font = ImageFont.truetype(self.fonts[face], size * SCALE)
        # Guard against accidental clipping during copy edits.
        bounds = self.draw.textbbox((x * SCALE, y * SCALE), value,
                                    font=font, anchor=anchor)
        if bounds[0] < 0 or bounds[2] > WIDTH * SCALE:
            raise ValueError(f"Text extends beyond canvas: {value}")
        self.draw.text((x * SCALE, y * SCALE), value, font=font,
                       fill=fill, anchor=anchor)

    def circle(self, x, y, radius, fill, outline=None):
        self.draw.ellipse(((x-radius)*SCALE, (y-radius)*SCALE,
                           (x+radius)*SCALE, (y+radius)*SCALE),
                          fill=fill, outline=outline, width=2*SCALE)

    def star(self, x, y, radius=12, fill=RUST):
        points = []
        for i in range(8):
            r = radius if i % 2 == 0 else radius * .26
            angle = i * math.pi / 4
            points.append(((x + math.cos(angle) * r) * SCALE,
                           (y + math.sin(angle) * r) * SCALE))
        self.draw.polygon(points, fill=fill)

    def arrow(self, points, fill=RUST, width=3):
        self.line(points, fill, width)
        (px, py), (x, y) = points[-2:]
        angle = math.atan2(y-py, x-px)
        ends = [(x-11*math.cos(angle+d), y-11*math.sin(angle+d))
                for d in (-.55, .55)]
        self.line([ends[0], (x, y), ends[1]], fill, width)

    def header(self, title, subtitle):
        self.text(36, 28, "OxBell", 64, "serif")
        self.line([(36, 107), (684, 107)], INK)
        self.star(666, 62, 16)
        self.text(36, 132, title, 44, "serif")
        self.text(36, 190, subtitle, 27, fill=MUTED)

    def export(self):
        return self.image.resize((WIDTH, self.image.height // SCALE),
                                 Image.Resampling.LANCZOS)


def rail(c, active):
    xs = (82, 267, 452, 637)
    c.line([(82, 270), (637, 270)], LINE, 3)
    if active:
        c.line([(82, 270), (xs[active], 270)], RUST, 4)
    for i, x in enumerate(xs):
        c.circle(x, 270, 24, RUST if i == active else PAPER, RUST if i <= active else LINE)
        c.text(x, 271, str(i+1), 26, "bold",
               CREAM if i == active else INK, "mm")
        c.text(x, 307, STEPS[i], 26, "bold" if i == active else "sans", anchor="mt")


def walkthrough_frame(step, fonts):
    c = Canvas(780, fonts)
    c.header("Work comes full circle.", "Illustrative · fictional launch plan")
    rail(c, step)
    c.box((36, 364, 684, 650))
    c.text(62, 390, (
        "01 / PROJECT COMMENT", "02 / MANAGER’S BRIEF",
        "03 / WORKER’S RESULT", "04 / SAME COMMENT THREAD",
    )[step], 26, "bold", RUST)
    c.line([(62, 432), (658, 432)], LINE, 1)
    if step == 0:
        c.text(62, 468, "Review the", 50, "serif")
        c.text(62, 528, "launch plan.", 50, "serif")
    elif step == 1:
        c.text(62, 472, "Check for missing steps.", 37, "bold")
        c.text(62, 528, "Return a short list.", 37)
    elif step == 2:
        for y, value in ((465, "Owner"), (521, "Target date"), (577, "Success check")):
            c.star(73, y+17, 8, GOLD)
            c.text(98, y, value, 36, "bold")
    else:
        c.text(62, 456, "“Review the launch plan.”", 30, fill=MUTED)
        c.box((62, 504, 658, 626), SAGE, SAGE)
        c.text(82, 522, "Add an owner, a date,", 34, "bold")
        c.text(82, 565, "and a success check.", 34, "bold")
    captions = (
        ("Leave a comment on", "the project’s Hub page."),
        ("The manager scopes the task", "and starts a fresh worker."),
        ("The worker returns findings", "to the original manager."),
        ("The manager checks and accepts,", "then replies in the same thread."),
    )
    for y, value in zip((685, 725), captions[step]):
        c.text(360, y, value, 29, anchor="mt")
    return c.export()


def static_walkthrough(fonts):
    c = Canvas(1276, fonts)
    c.header("Work comes full circle.", "Illustrative · fictional launch plan")
    rows = (
        ("01 / COMMENT", "Review the launch plan.", "On the project’s Hub page."),
        ("02 / MANAGER", "Check for missing steps.", "A scoped brief. A fresh worker."),
        ("03 / WORKER", "Owner. Date. Success check.", "Findings return to the manager."),
        ("04 / SAME THREAD", "Add these three checks.", "The manager checks, accepts, replies."),
    )
    for i, (label, title, body) in enumerate(rows):
        y = 248 + i*243
        c.box((36, y, 684, y+212), SAGE if i == 3 else CREAM)
        c.text(62, y+25, label, 26, "bold", RUST)
        c.text(62, y+78, title, 35, "serif")
        c.text(62, y+139, body, 29)
        if i < 3:
            c.arrow([(360, y+215), (360, y+238)])
    return c.export()


def architecture(fonts):
    c = Canvas(1510, fonts)
    c.header("One Hub. Local agents.", "Development branch · Common Rules unreleased")
    c.box((28, 248, 692, 460), CREAM)
    c.text(52, 272, "GOOGLE DOCS · HUB", 27, "bold", RUST)
    c.text(52, 326, "Projects", 34, "serif")
    c.text(394, 326, "Project page", 34, "serif")
    c.text(52, 385, "Global + Common Rules", 26)
    c.text(394, 385, "+ project rules", 29)
    c.line([(365, 324), (365, 430)], LINE, 1)
    c.arrow([(158, 461), (158, 540)])
    c.text(184, 483, "Read context", 26)
    c.arrow([(562, 540), (562, 461)])
    c.text(536, 483, "Reply", 26, anchor="rt")
    c.box((28, 542, 692, 1440), SAGE, INK)
    c.text(52, 566, "YOUR MACHINE", 27, "bold", RUST)
    c.box((52, 620, 668, 734), CREAM)
    c.text(360, 641, "Hub watcher + controller", 34, "bold", anchor="mt")
    c.text(360, 690, "Routes work. Checks access. Posts replies.", 27, anchor="mt")
    c.arrow([(192, 735), (192, 784)], INK)
    c.arrow([(525, 735), (525, 784)], INK)
    c.box((52, 786, 316, 971), CREAM)
    c.text(76, 810, "OldBlue", 38, "serif")
    c.text(76, 867, "Super agent", 28)
    c.text(76, 913, "Creates PMs", 28, fill=MUTED)
    c.box((384, 786, 668, 971), CREAM)
    c.text(408, 810, "Manager", 38, "serif")
    c.text(408, 867, "One per project", 28)
    c.text(408, 913, "Its project page", 28, fill=MUTED)
    c.arrow([(318, 876), (381, 876)])
    c.arrow([(467, 973), (467, 1083)])
    c.text(449, 1042, "Brief", 26, anchor="rt")
    c.arrow([(615, 1083), (615, 973)])
    c.text(597, 1042, "Result", 26, anchor="rt")
    c.box((384, 1086, 668, 1223), CREAM)
    c.text(408, 1107, "Worker", 38, "serif")
    c.text(408, 1164, "One fresh task", 28)
    c.text(52, 1086, "Common Rules:", 29, "bold")
    c.text(52, 1131, "approved procedures", 27)
    c.text(52, 1171, "match scope + trigger", 27)
    c.text(52, 1211, "and reach workers.", 27)
    c.line([(52, 1254), (668, 1254)], LINE, 1)
    c.text(360, 1280, "OldBlue + manager memory: local Markdown", 28, anchor="mt")
    c.text(360, 1333, "Codex or Claude Code · Workspace CLI", 29, anchor="mt")
    c.text(360, 1381, "+ cron · no OxBell server or daemon", 28, anchor="mt")
    c.text(360, 1466, "Rules add context, never new permissions.", 29, anchor="mt")
    return c.export()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("serif", "sans", "bold"):
        parser.add_argument(f"--{name}")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent)
    args = parser.parse_args()
    fonts = {
        "serif": font_file(args.serif, "Nimbus Roman:style=Bold"),
        "sans": font_file(args.sans, "Nimbus Sans:style=Regular"),
        "bold": font_file(args.bold, "Nimbus Sans:style=Bold"),
    }
    args.output.mkdir(parents=True, exist_ok=True)
    frames = [walkthrough_frame(i, fonts) for i in range(4)]
    # One shared palette prevents color flicker. No looping or comment metadata.
    palette = Image.new("RGB", (WIDTH, 780*4))
    for i, frame in enumerate(frames):
        palette.paste(frame, (0, i*780))
    palette = palette.quantize(colors=64, method=Image.Quantize.MEDIANCUT)
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(args.output / "walkthrough.gif", save_all=True,
                    append_images=indexed[1:], duration=[2800, 3200, 3200, 4400],
                    optimize=True, disposal=1)
    for name, artwork in (("walkthrough-static", static_walkthrough(fonts)),
                          ("architecture", architecture(fonts))):
        # Indexed PNG keeps antialiased type while reducing download size.
        artwork.quantize(colors=128, method=Image.Quantize.MEDIANCUT,
                         dither=Image.Dither.NONE).save(
                             args.output / f"{name}.png", optimize=True)
    print("Rendered three original illustrations; GIF duration 13.6s, plays once.")


if __name__ == "__main__":
    main()
