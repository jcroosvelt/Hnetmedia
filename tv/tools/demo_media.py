#!/usr/bin/env python3
"""Fabrique les images et la vidéo de DÉMONSTRATION des captures. Usage : demo_media.py <dossier>"""
import os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
fonts = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "assets", "fonts")


def font(name, size, weight):
    f = ImageFont.truetype(os.path.join(fonts, name), size)
    f.set_variation_by_axes([14, weight] if name == "Inter.ttf" else [weight])
    return f


def card(name, title, kicker):
    im = Image.new("RGB", (1280, 720), (19, 43, 94))
    d = ImageDraw.Draw(im)
    d.polygon([(760, 0), (1280, 0), (1280, 720), (520, 720)], fill=(30, 64, 128))
    d.polygon([(1180, 0), (1280, 0), (1280, 720), (940, 720)], fill=(10, 31, 68))
    d.rectangle([70, 250, 84, 430], fill=(255, 107, 0))
    d.text((112, 250), kicker, font=font("Inter.ttf", 34, 700), fill=(0, 200, 240))
    d.text((112, 310), title, font=font("PlayfairDisplay.ttf", 86, 700), fill="white")
    d.text((112, 450), "Image de démonstration", font=font("Inter.ttf", 26, 400), fill=(229, 231, 235))
    im.save(os.path.join(out, name))


for title, kicker in [("Le Journal HNet", "JOURNAL"), ("Le Grand Débat", "DÉBAT"), ("Culture Ayiti", "CULTURE"),
                      ("Sport Week-end", "SPORT"), ("Direct studio", "DIRECT")]:
    card(title + ".png", title, kicker)
card("frame.png", "Le Grand Débat", "HNET TV · DÉMO")
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-loop", "1", "-framerate", "1", "-i", os.path.join(out, "frame.png"),
                "-t", "3700", "-c:v", "libvpx", "-b:v", "120k", "-g", "10", "-pix_fmt", "yuv420p", os.path.join(out, "demo.webm")], check=True)
