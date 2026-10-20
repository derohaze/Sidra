#!/usr/bin/env python3
"""Build Sidra web, marketing, avatar, and desktop icon exports from the canonical tree mark."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
from shutil import copyfile

from PIL import Image


SIZES = (1024, 512, 256, 128, 64, 48, 32, 24, 16)
ICNS_SIZES = ((16, 16), (32, 32), (64, 64), (128, 128), (256, 256), (512, 512), (1024, 1024))
CHANNELS = ("icons-stable", "icons-canary", "icons-development")


def brand_color(root: Path) -> tuple[int, int, int, int]:
	config = json.loads((root / "config" / "branding.json").read_text(encoding="utf-8"))
	value = config["primaryColor"].lstrip("#")
	return (*tuple(int(value[index : index + 2], 16) for index in (0, 2, 4)), 255)


def make_mark(source: Image.Image, size: int, maximum_fraction: float = 0.82) -> Image.Image:
	alpha = source.getchannel("A").point(lambda value: 0 if value < 32 else value)
	bounds = alpha.getbbox()
	if bounds is None:
		raise ValueError("Sidra mark source has no visible pixels")
	alpha = alpha.crop(bounds)
	width, height = alpha.size
	maximum = round(size * maximum_fraction)
	scale = min(maximum / width, maximum / height)
	resized = alpha.resize((round(width * scale), round(height * scale)), Image.Resampling.LANCZOS)
	mark = Image.new("RGBA", (size, size), (255, 255, 255, 0))
	mark.putalpha(Image.new("L", (size, size), 0))
	color = Image.new("RGBA", resized.size, (255, 255, 255, 0))
	color.putalpha(resized)
	mark.alpha_composite(color, ((size - resized.width) // 2, (size - resized.height) // 2))
	return mark


def save_channel(source: Image.Image, directory: Path, background: tuple[int, int, int, int]) -> None:
	for size in SIZES:
		canvas = Image.new("RGBA", (size, size), background)
		canvas.alpha_composite(make_mark(source, size))
		canvas.save(directory / f"{size}x{size}.png", optimize=True)

	icon = Image.new("RGBA", (512, 512), background)
	icon.alpha_composite(make_mark(source, 512))
	icon.save(directory / "icon.png", optimize=True)
	icon.save(directory / "icon.ico", format="ICO", sizes=[(size, size) for size in SIZES[2:]])
	icon.save(
		directory / "_compiled" / "AppIcon.icns",
		format="ICNS",
		sizes=ICNS_SIZES,
	)

	for filename in ("SidraTrayTemplate.png", "SidraTrayTemplate@2x.png"):
		path = directory / filename
		existing = Image.open(path)
		size = existing.size[0]
		tray = make_mark(source, size)
		tray.putdata([((0, 0, 0, pixel[3])) for pixel in tray.getdata()])
		tray.save(path, optimize=True)


def save_web_icons(source: Image.Image, root: Path, background: tuple[int, int, int, int]) -> None:
	directory = root / "assets" / "static" / "web"
	for filename, size in (
		("android-chrome-192x192.png", 192),
		("android-chrome-512x512.png", 512),
		("apple-touch-icon.png", 180),
		("favicon-16x16.png", 16),
		("favicon-32x32.png", 32),
		("mstile-150x150.png", 150),
	):
		canvas = Image.new("RGBA", (size, size), background)
		canvas.alpha_composite(make_mark(source, size))
		canvas.save(directory / filename, optimize=True)

	icon = Image.new("RGBA", (512, 512), background)
	icon.alpha_composite(make_mark(source, 512))
	icon.save(directory / "favicon.ico", format="ICO", sizes=[(size, size) for size in (16, 32, 48, 64, 128, 256)])


def save_default_avatars(source: Image.Image, root: Path) -> None:
	brand = json.loads((root / "config" / "branding.json").read_text(encoding="utf-8"))
	directory = root / "assets" / "static" / "avatars"
	for index, color in enumerate(brand["defaultAvatarColors"]):
		value = color.removeprefix("#")
		background = (*tuple(int(value[offset : offset + 2], 16) for offset in (0, 2, 4)), 255)
		canvas = Image.new("RGBA", (512, 512), background)
		canvas.alpha_composite(make_mark(source, 512, maximum_fraction=0.66))
		canvas.save(directory / f"{index}.png", optimize=True)


def sync_marketing_logos(root: Path) -> None:
	source = root / "assets" / "branding"
	destination = root / "assets" / "static" / "marketing" / "branding"
	brand = json.loads((root / "config" / "branding.json").read_text(encoding="utf-8"))
	primary_color = brand["primaryColor"]
	for filename in ("sidra-tree-mark.svg", "sidra-wordmark.svg"):
		path = source / filename
		vector = path.read_text(encoding="utf-8")
		vector = re.sub(r'fill="#[\da-fA-F]{6}"', f'fill="{primary_color}"', vector)
		path.write_text(vector, encoding="utf-8")
	copyfile(source / "sidra-wordmark.svg", destination / "logo-color.svg")
	copyfile(source / "sidra-wordmark-white.svg", destination / "logo-white.svg")
	copyfile(source / "sidra-tree-mark-white.svg", destination / "symbol-white.svg")
	web_icon = root / "apps" / "web" / "src" / "media" / "images" / "sidra-logo-color.svg"
	copyfile(source / "sidra-tree-mark.svg", web_icon)


def main() -> None:
	parser = argparse.ArgumentParser()
	parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
	parser.add_argument(
		"--source",
		type=Path,
		default=Path(__file__).resolve().parents[2] / "assets" / "branding" / "sidra-tree-mark-generated.png",
	)
	args = parser.parse_args()
	background = brand_color(args.root)
	source = Image.open(args.source).convert("RGBA")
	sync_marketing_logos(args.root)
	save_web_icons(source, args.root, background)
	save_default_avatars(source, args.root)
	for channel in CHANNELS:
		save_channel(source, args.root / "apps" / "desktop" / "build_resources" / channel, background)
	print(f"Built Sidra icon exports for {len(CHANNELS)} channels from {args.source}")


if __name__ == "__main__":
	main()
