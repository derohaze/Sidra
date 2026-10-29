// SPDX-License-Identifier: AGPL-3.0-or-later

package deploy

import (
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"strings"
	"testing"
)

func TestParseEnvHandlesTheDeploymentDotenvSubset(t *testing.T) {
	input := []byte("\xef\xbb\xbf# comment\r\n" +
		"export SIDRA_DOMAIN=chat.example.com\r\n" +
		"QUOTED='a b # not a comment'\r\n" +
		`ESCAPED="line\nnext \"quoted\""` + "\r\n" +
		"INLINE=value # trailing comment\r\n" +
		"EMPTY=\r\n" +
		"not a pair\r\n")
	env := ParseEnv(input)

	cases := map[string]string{
		"SIDRA_DOMAIN": "chat.example.com",
		"QUOTED":       "a b # not a comment",
		"ESCAPED":      "line\nnext \"quoted\"",
		"INLINE":       "value",
		"EMPTY":        "",
	}
	for key, want := range cases {
		if got := env[key]; got != want {
			t.Errorf("%s = %q, want %q", key, got, want)
		}
	}
	if _, ok := env["not a pair"]; ok {
		t.Error("a line without = must be ignored")
	}
}

func TestMissingRequiredNamesEveryEmptySecret(t *testing.T) {
	env := ParseEnv([]byte("SIDRA_DOMAIN=chat.example.com\nPOSTGRES_PASSWORD=\n"))
	missing := env.MissingRequired()
	if len(missing) != len(RequiredKeys)-1 {
		t.Fatalf("missing %d keys, want %d: %v", len(missing), len(RequiredKeys)-1, missing)
	}
	foundEmptyPassword := false
	for _, key := range missing {
		if key == "SIDRA_DOMAIN" {
			t.Error("SIDRA_DOMAIN is set and must not be reported missing")
		}
		if key == "POSTGRES_PASSWORD" {
			foundEmptyPassword = true
		}
	}
	if !foundEmptyPassword {
		t.Error("an empty value must count as missing")
	}
}

func TestSetEnvValueReplacesInPlaceAndAppendsMissingKeys(t *testing.T) {
	original := []byte("# keep me\nSIDRA_IMAGE_TAG=v1\nOTHER=value\n")
	replaced := string(SetEnvValue(original, "SIDRA_IMAGE_TAG", "v2"))
	if !strings.Contains(replaced, "# keep me\n") {
		t.Fatal("comments must be preserved")
	}
	if !strings.Contains(replaced, "SIDRA_IMAGE_TAG=v2\n") {
		t.Fatalf("tag was not replaced:\n%s", replaced)
	}
	if !strings.Contains(replaced, "OTHER=value\n") {
		t.Fatal("unrelated settings must be preserved")
	}

	appended := string(SetEnvValue(original, "SIDRA_DOMAIN", "chat.example.com"))
	if !strings.Contains(appended, "SIDRA_DOMAIN=chat.example.com\n") {
		t.Fatalf("missing key was not appended:\n%s", appended)
	}
}

func TestNormalizeDomainAcceptsHostnamesAndRejectsURLs(t *testing.T) {
	valid := map[string]string{
		"chat.example.com":   "chat.example.com",
		" Chat.Example.COM ": "chat.example.com",
		"localhost":          "localhost",
	}
	for input, want := range valid {
		got, err := NormalizeDomain(input)
		if err != nil || got != want {
			t.Errorf("NormalizeDomain(%q) = %q, %v; want %q", input, got, err, want)
		}
	}
	for _, input := range []string{"", "https://chat.example.com", "chat.example.com/path", "chat example.com", "-bad.example.com", "example"} {
		if _, err := NormalizeDomain(input); err == nil {
			t.Errorf("NormalizeDomain(%q) unexpectedly succeeded", input)
		}
	}
}

func TestRenderInitialEnvContainsEveryRequiredSecretOnce(t *testing.T) {
	data, err := RenderInitialEnv("chat.example.com")
	if err != nil {
		t.Fatal(err)
	}
	rendered := string(data)
	env := ParseEnv(data)
	if missing := env.MissingRequired(); len(missing) > 0 {
		t.Fatalf("generated env is missing required keys: %v", missing)
	}
	for _, key := range RequiredKeys {
		if count := strings.Count(rendered, "\n"+key+"="); count > 1 {
			t.Errorf("%s appears %d times", key, count)
		}
	}
	if got := env["SIDRA_ADMIN_DOMAIN"]; got != "admin.chat.example.com" {
		t.Errorf("admin domain = %q", got)
	}

	publicKey, err := base64.RawURLEncoding.DecodeString(env["SIDRA_VAPID_PUBLIC_KEY"])
	if err != nil || len(publicKey) != 65 || publicKey[0] != 4 {
		t.Fatalf("VAPID public key is not an uncompressed P-256 point: %d bytes, %v", len(publicKey), err)
	}
	privateKey, err := base64.RawURLEncoding.DecodeString(env["SIDRA_VAPID_PRIVATE_KEY"])
	if err != nil || len(privateKey) != 32 {
		t.Fatalf("VAPID private key is %d bytes, want 32", len(privateKey))
	}
	activityPubDER, err := base64.StdEncoding.DecodeString(env["SIDRA_ACTIVITY_PUB_PRIVATE_KEY_BASE64"])
	if err != nil {
		t.Fatal("ActivityPub key is not base64:", err)
	}
	activityPubKey, err := x509.ParsePKCS8PrivateKey(activityPubDER)
	if err != nil {
		t.Fatal("ActivityPub key is not PKCS#8:", err)
	}
	if key, ok := activityPubKey.(*rsa.PrivateKey); !ok || key.N.BitLen() < 2048 {
		t.Fatal("ActivityPub key must be an RSA key of at least 2048 bits")
	}
}

func TestRenderInitialEnvGeneratesDifferentSecretsEachTime(t *testing.T) {
	first, err := RenderInitialEnv("chat.example.com")
	if err != nil {
		t.Fatal(err)
	}
	second, err := RenderInitialEnv("chat.example.com")
	if err != nil {
		t.Fatal(err)
	}
	if ParseEnv(first)["POSTGRES_PASSWORD"] == ParseEnv(second)["POSTGRES_PASSWORD"] {
		t.Fatal("two installs must not share a generated password")
	}
}
