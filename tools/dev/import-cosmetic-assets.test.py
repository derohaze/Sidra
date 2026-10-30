#!/usr/bin/env python3
"""Regression tests for cosmetic asset import retries and idempotency."""

from __future__ import annotations

import csv
import hashlib
import importlib.util
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import call, patch


MODULE_PATH = Path(__file__).with_name("import-cosmetic-assets.py")
SPEC = importlib.util.spec_from_file_location("import_cosmetic_assets", MODULE_PATH)
assert SPEC and SPEC.loader
IMPORTER = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = IMPORTER
SPEC.loader.exec_module(IMPORTER)


class CosmeticAssetImporterTests(unittest.TestCase):
	def setUp(self) -> None:
		temp_parent = IMPORTER.ROOT / ".sidra/dev"
		temp_parent.mkdir(parents=True, exist_ok=True)
		self.temp = tempfile.TemporaryDirectory(dir=temp_parent)
		self.source = Path(self.temp.name) / "asset.png"
		self.source.write_bytes(b"test asset")
		self.asset = IMPORTER.CosmeticAsset(self.source, "badge", "staff", "icon")

	def tearDown(self) -> None:
		self.temp.cleanup()

	def test_rate_limit_retries_respect_retry_after_then_back_off(self) -> None:
		first = urllib.error.HTTPError("https://api.test/upload", 429, "limited", {"Retry-After": "3"}, None)
		second = urllib.error.HTTPError("https://api.test/upload", 503, "unavailable", {}, None)
		with patch.object(IMPORTER, "response_json", side_effect=[first, second, {"asset": {"sha256": "ok"}}]), patch.object(IMPORTER.time, "sleep") as sleep:
			result = IMPORTER.upload("https://api.test/v1", "token", self.asset)
		self.assertEqual(result["asset"]["sha256"], "ok")
		self.assertEqual(sleep.call_args_list, [call(3.0), call(2.0)])

	def test_http_date_retry_after_is_parsed(self) -> None:
		self.assertGreaterEqual(IMPORTER.retry_delay("Thu, 29 Oct 2026 12:00:02 GMT", 0), 0)
		self.assertEqual(IMPORTER.retry_delay("invalid", 3), 8.0)

	def test_verified_hash_is_not_uploaded_again(self) -> None:
		digest = hashlib.sha256(self.source.read_bytes()).hexdigest()
		with tempfile.NamedTemporaryFile(mode="w", newline="", encoding="utf-8", delete=False) as file:
			writer = csv.DictWriter(file, fieldnames=["source_path", "imported_sha256", "verification"])
			writer.writeheader()
			writer.writerow({"source_path": self.source.relative_to(IMPORTER.ROOT).as_posix(), "imported_sha256": digest, "verification": "verified"})
			manifest = Path(file.name)
		try:
			self.assertTrue(IMPORTER.previously_verified(manifest, self.asset, digest))
			self.assertFalse(IMPORTER.previously_verified(manifest, self.asset, "changed"))
		finally:
			manifest.unlink()


if __name__ == "__main__":
	unittest.main()
