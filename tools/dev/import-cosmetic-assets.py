#!/usr/bin/env python3
"""Import SIDRA's existing cosmetic artwork into the managed asset catalog."""

from __future__ import annotations

import argparse
import csv
import hashlib
import email.utils
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MANIFEST = ROOT / "docs/upstream-sync/2026-10-28/ASSET-MANIFEST.csv"
MAX_UPLOAD_ATTEMPTS = 6


@dataclass(frozen=True)
class CosmeticAsset:
	source_path: Path
	kind: str
	cosmetic_id: str
	role: str


def enumerate_assets() -> list[CosmeticAsset]:
	return badge_assets() + frame_assets() + video_frame_assets()


def badge_assets() -> list[CosmeticAsset]:
	assets = []
	for source_path in sorted((ROOT / "assets/static/app-badges").glob("*.png")):
		if source_path.is_symlink():
			continue
		cosmetic_id = source_path.stem.removesuffix("@64")
		role = "icon_64" if source_path.stem.endswith("@64") else "icon"
		assets.append(CosmeticAsset(source_path, "badge", cosmetic_id, role))
	return assets


def frame_assets() -> list[CosmeticAsset]:
	return [
		CosmeticAsset(source_path, "avatar_frame", source_path.parent.name, source_path.stem)
		for source_path in sorted((ROOT / "services/profile/frames").glob("*/*.webp"))
		if not source_path.is_symlink()
	]


def video_frame_assets() -> list[CosmeticAsset]:
	roles = {"poster.webp": "poster", "loop.webm": "webm_loop", "loop.mp4": "mp4_loop"}
	assets = []
	for source_path in sorted((ROOT / "services/profile/effects").glob("*/*")):
		role = roles.get(source_path.name)
		if role and source_path.is_file() and not source_path.is_symlink():
			assets.append(CosmeticAsset(source_path, "profile_effect", source_path.parent.name, role))
	return assets


def sha256(source_path: Path) -> str:
	digest = hashlib.sha256()
	with source_path.open("rb") as source:
		for block in iter(lambda: source.read(1024 * 1024), b""):
			digest.update(block)
	return digest.hexdigest()


def verify_source_manifest(assets: list[CosmeticAsset], manifest_path: Path) -> None:
	with manifest_path.open("r", encoding="utf-8-sig", newline="") as file:
		rows = {row["source_path"].replace("\\", "/"): row for row in csv.DictReader(file)}
	for asset in assets:
		relative = asset.source_path.relative_to(ROOT).as_posix()
		row = rows.get(relative)
		if row is None or row["source_sha256"] != sha256(asset.source_path):
			raise RuntimeError(f"source asset does not match the recorded manifest: {relative}")


def multipart(asset: CosmeticAsset) -> tuple[bytes, str]:
	boundary = f"sidra-{uuid.uuid4().hex}"
	body = bytearray()
	for name, value in {"role": asset.role, "preserve_original": "true"}.items():
		body.extend(f"--{boundary}\r\n".encode())
		body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
		body.extend(value.encode())
		body.extend(b"\r\n")
	body.extend(f"--{boundary}\r\n".encode())
	body.extend(f'Content-Disposition: form-data; name="file"; filename="{asset.source_path.name}"\r\n'.encode())
	body.extend(b"Content-Type: application/octet-stream\r\n\r\n")
	body.extend(asset.source_path.read_bytes())
	body.extend(f"\r\n--{boundary}--\r\n".encode())
	return bytes(body), boundary


def build_upload_request(api_base: str, token: str, asset: CosmeticAsset) -> urllib.request.Request:
	body, boundary = multipart(asset)
	url = f"{api_base.rstrip('/')}/admin/cosmetics/{asset.kind}/{urllib.parse.quote(asset.cosmetic_id)}/assets"
	authorization = token if token.lower().startswith("bearer ") else f"Bearer {token}"
	return urllib.request.Request(
		url,
		data=body,
		method="POST",
		headers={"Authorization": authorization, "Content-Type": f"multipart/form-data; boundary={boundary}", "Accept": "application/json"},
	)


def response_json(request: urllib.request.Request) -> dict:
	with urllib.request.urlopen(request, timeout=60) as response:
		return json.loads(response.read())


def upload(api_base: str, token: str, asset: CosmeticAsset) -> dict:
	for attempt in range(MAX_UPLOAD_ATTEMPTS):
		try:
			return response_json(build_upload_request(api_base, token, asset))
		except urllib.error.HTTPError as error:
			if error.code not in {429, 500, 502, 503, 504} or attempt == MAX_UPLOAD_ATTEMPTS - 1:
				message = error.read().decode("utf-8", errors="replace")
				raise RuntimeError(f"upload failed for {asset.source_path.relative_to(ROOT)} with HTTP {error.code}: {message}") from error
			time.sleep(retry_delay(error.headers.get("Retry-After"), attempt))
		except (urllib.error.URLError, TimeoutError) as error:
			if attempt == MAX_UPLOAD_ATTEMPTS - 1:
				raise RuntimeError(f"upload failed for {asset.source_path.relative_to(ROOT)} after {MAX_UPLOAD_ATTEMPTS} attempts: {error}") from error
			time.sleep(retry_delay(None, attempt))
	raise RuntimeError(f"upload retry loop exhausted for {asset.source_path.relative_to(ROOT)}")


def retry_delay(retry_after: str | None, attempt: int) -> float:
	if retry_after:
		try:
			return min(60.0, max(0.0, float(retry_after)))
		except ValueError:
			try:
				target = email.utils.parsedate_to_datetime(retry_after)
				return min(60.0, max(0.0, target.timestamp() - time.time()))
			except (TypeError, ValueError, OverflowError):
				pass
	return float(min(60, 2**attempt))


def previously_verified(manifest_path: Path, asset: CosmeticAsset, digest: str) -> bool:
	with manifest_path.open("r", encoding="utf-8-sig", newline="") as file:
		rows = csv.DictReader(file)
		for row in rows:
			if (ROOT / row["source_path"]).resolve() == asset.source_path.resolve():
				return row.get("imported_sha256") == digest and row.get("verification") == "verified"
	return False


def record_verified_import(manifest_path: Path, asset: CosmeticAsset, digest: str) -> None:
	with manifest_path.open("r", encoding="utf-8-sig", newline="") as file:
		reader = csv.DictReader(file)
		fieldnames = reader.fieldnames
		rows = list(reader)
	if not fieldnames:
		raise RuntimeError(f"asset manifest has no header: {manifest_path}")
	match = next((row for row in rows if (ROOT / row["source_path"]).resolve() == asset.source_path.resolve()), None)
	if match is None or match["source_sha256"] != digest:
		raise RuntimeError(f"source is missing or changed in the asset manifest: {asset.source_path.relative_to(ROOT)}")
	match["imported_sha256"] = digest
	match["verification"] = "verified"
	with manifest_path.open("w", encoding="utf-8", newline="") as file:
		writer = csv.DictWriter(file, fieldnames=fieldnames, lineterminator="\n")
		writer.writeheader()
		writer.writerows(rows)


def print_dry_run(assets: list[CosmeticAsset], quiet: bool) -> None:
	print(f"Found {len(assets)} cosmetic assets.")
	if quiet:
		return
	for asset in assets:
		path = asset.source_path
		print(f"{path.relative_to(ROOT)}\t{asset.kind}/{asset.cosmetic_id}\t{asset.role}\t{path.stat().st_size}\t{sha256(path)}")
	print("Dry run only. Pass --apply with SIDRA_ADMIN_TOKEN and SIDRA_ADMIN_API_BASE to import.")


def apply_imports(api_base: str, token: str, assets: list[CosmeticAsset], manifest_path: Path) -> None:
	for asset in assets:
		digest = sha256(asset.source_path)
		if previously_verified(manifest_path, asset, digest):
			print(f"already verified {asset.source_path.relative_to(ROOT)}")
			continue
		response = upload(api_base, token, asset)
		if response.get("asset", {}).get("sha256") != digest:
			raise RuntimeError(f"imported hash mismatch for {asset.source_path.relative_to(ROOT)}")
		record_verified_import(manifest_path, asset, digest)
		print(f"verified {asset.source_path.relative_to(ROOT)}")


def parse_arguments() -> argparse.Namespace:
	parser = argparse.ArgumentParser(description=__doc__)
	parser.add_argument("--api-base", default=os.environ.get("SIDRA_ADMIN_API_BASE"), help="Admin API base URL, including its version prefix")
	parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST, help="asset manifest to update after each verified upload")
	parser.add_argument("--quiet", action="store_true", help="print only the verified asset count")
	parser.add_argument("--apply", action="store_true", help="upload files and update the manifest; without this, only verify and list files")
	return parser.parse_args()


def main() -> int:
	args = parse_arguments()
	assets = enumerate_assets()
	verify_source_manifest(assets, args.manifest)
	print_dry_run(assets, args.quiet)
	if not args.apply:
		return 0
	if not args.api_base:
		raise RuntimeError("--apply requires --api-base or SIDRA_ADMIN_API_BASE")
	token = os.environ.get("SIDRA_ADMIN_TOKEN")
	if not token:
		raise RuntimeError("--apply requires SIDRA_ADMIN_TOKEN in the environment")
	apply_imports(args.api_base, token, assets, args.manifest)
	return 0


if __name__ == "__main__":
	try:
		sys.exit(main())
	except (OSError, RuntimeError, urllib.error.URLError) as error:
		print(f"asset import failed: {error}", file=sys.stderr)
		sys.exit(1)
