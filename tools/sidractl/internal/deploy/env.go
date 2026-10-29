// SPDX-License-Identifier: AGPL-3.0-or-later

// Package deploy holds the parts of sidractl that understand a self-hosted
// SIDRA deployment: its .env file, its Compose project, and the small amount
// of local state needed for upgrades and rollbacks.
package deploy

import (
	"bufio"
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"os"
	"strings"
)

// Env is a parsed dotenv file. Values never include the surrounding quotes.
type Env map[string]string

// RequiredKeys are the variables docker-compose.yml refuses to start without.
var RequiredKeys = []string{
	"SIDRA_DOMAIN",
	"POSTGRES_PASSWORD",
	"MEILI_MASTER_KEY",
	"LIVEKIT_API_KEY",
	"LIVEKIT_API_SECRET",
	"SIDRA_ADMIN_OAUTH_CLIENT_SECRET",
	"SIDRA_ADMIN_SECRET_KEY_BASE",
	"SIDRA_CONNECTION_INITIATION_SECRET",
	"SIDRA_ERLANG_COOKIE",
	"SIDRA_GATEWAY_RPC_AUTH_TOKEN",
	"SIDRA_MEDIA_PROXY_SECRET_KEY",
	"SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64",
	"SIDRA_PROFILE_PSEUDONYM_SECRET",
	"SIDRA_S3_ACCESS_KEY",
	"SIDRA_S3_SECRET_KEY",
	"SIDRA_SUDO_MODE_SECRET",
	"SIDRA_VAPID_PRIVATE_KEY",
	"SIDRA_VAPID_PUBLIC_KEY",
}

// ParseEnv parses the small dotenv subset SIDRA's deployment files use:
// comments, blank lines, an optional "export " prefix, single or double
// quotes, and simple backslash escapes inside double quotes.
func ParseEnv(data []byte) Env {
	env := Env{}
	scanner := bufio.NewScanner(bytes.NewReader(bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))))
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(strings.TrimSuffix(scanner.Text(), "\r"))
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		key, raw, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		if key == "" || strings.ContainsAny(key, " \t") {
			continue
		}
		env[key] = parseValue(strings.TrimSpace(raw))
	}
	return env
}

func parseValue(raw string) string {
	if len(raw) >= 2 {
		switch {
		case raw[0] == '\'' && raw[len(raw)-1] == '\'':
			return raw[1 : len(raw)-1]
		case raw[0] == '"' && raw[len(raw)-1] == '"':
			return unescapeDoubleQuoted(raw[1 : len(raw)-1])
		}
	}
	// Unquoted values may carry a trailing comment after whitespace.
	if index := strings.Index(raw, " #"); index >= 0 {
		raw = strings.TrimSpace(raw[:index])
	}
	return raw
}

func unescapeDoubleQuoted(value string) string {
	var out strings.Builder
	for i := 0; i < len(value); i++ {
		if value[i] != '\\' || i+1 >= len(value) {
			out.WriteByte(value[i])
			continue
		}
		i++
		switch value[i] {
		case 'n':
			out.WriteByte('\n')
		case 'r':
			out.WriteByte('\r')
		case 't':
			out.WriteByte('\t')
		case '"', '\\':
			out.WriteByte(value[i])
		default:
			out.WriteByte('\\')
			out.WriteByte(value[i])
		}
	}
	return out.String()
}

// LoadEnv reads path. A missing file is reported as an empty Env so doctor and
// validate can explain the problem instead of failing with a file error.
func LoadEnv(path string) (Env, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return Env{}, nil
	}
	if err != nil {
		return nil, err
	}
	return ParseEnv(data), nil
}

// Value returns key or fallback when it is unset or empty.
func (e Env) Value(key, fallback string) string {
	if value, ok := e[key]; ok && value != "" {
		return value
	}
	return fallback
}

// Has reports whether key is present with a non-empty value.
func (e Env) Has(key string) bool {
	return e[key] != ""
}

// MissingRequired returns the required keys that are absent or empty.
func (e Env) MissingRequired() []string {
	var missing []string
	for _, key := range RequiredKeys {
		if !e.Has(key) {
			missing = append(missing, key)
		}
	}
	return missing
}

// ValidateTrustedProxies checks the whitespace-separated Caddy proxy list.
func ValidateTrustedProxies(value string) error {
	if strings.Contains(value, ",") {
		return errors.New("separate trusted proxy addresses with spaces, not commas")
	}
	for _, entry := range strings.Fields(value) {
		if entry == "private_ranges" || net.ParseIP(entry) != nil {
			continue
		}
		if _, _, err := net.ParseCIDR(entry); err == nil {
			continue
		}
		return fmt.Errorf("%s is not an IP address or range", entry)
	}
	return nil
}

// SetEnvValue replaces key in an existing dotenv document, or appends it. It
// keeps unrelated lines and comments untouched.
func SetEnvValue(data []byte, key, value string) []byte {
	lines := strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n")
	replaced := false
	for index, line := range lines {
		trimmed := strings.TrimSpace(line)
		candidate := strings.TrimPrefix(trimmed, "export ")
		candidateKey, _, ok := strings.Cut(candidate, "=")
		if !ok || strings.TrimSpace(candidateKey) != key {
			continue
		}
		lines[index] = key + "=" + value
		replaced = true
	}
	if !replaced {
		if len(lines) > 0 && lines[len(lines)-1] == "" {
			lines = lines[:len(lines)-1]
		}
		lines = append(lines, key+"="+value)
	}
	return []byte(strings.Join(lines, "\n") + "\n")
}

// RandomHex returns n random bytes as lowercase hex.
func RandomHex(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

// RandomBase64URL returns n random bytes as unpadded URL-safe base64.
func RandomBase64URL(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

// RandomBase64 returns n random bytes as standard padded base64.
func RandomBase64(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(buf), nil
}

// GenerateVAPID returns a P-256 VAPID key pair in the form web push expects:
// an uncompressed public point and a 32-byte private scalar, both base64url.
func GenerateVAPID() (publicKey, privateKey string, err error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return "", "", err
	}
	publicBytes := elliptic.Marshal(elliptic.P256(), key.PublicKey.X, key.PublicKey.Y)
	privateBytes := key.D.FillBytes(make([]byte, 32))
	return base64.RawURLEncoding.EncodeToString(publicBytes),
		base64.RawURLEncoding.EncodeToString(privateBytes), nil
}

// GenerateActivityPubSigningKey returns a PKCS#8 RSA key encoded for the
// unfurl shard's private configuration.
func GenerateActivityPubSigningKey() (string, error) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return "", err
	}
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(der), nil
}

// RenderInitialEnv creates a complete self-hosting .env for a fresh install.
// Every secret is generated locally; nothing is copied from another instance.
func RenderInitialEnv(domain string) ([]byte, error) {
	domain, err := NormalizeDomain(domain)
	if err != nil {
		return nil, err
	}
	values := map[string]string{
		"SIDRA_DOMAIN":        domain,
		"SIDRA_ADMIN_DOMAIN":  "admin." + domain,
		"SIDRA_PUBLIC_SCHEME": "https",
		"SIDRA_IMAGE_TAG":     "v1",
	}
	for _, key := range RequiredKeys {
		if _, ok := values[key]; ok {
			continue
		}
		secret, err := RandomHex(32)
		if err != nil {
			return nil, err
		}
		values[key] = secret
	}
	values["SIDRA_ERLANG_COOKIE"], err = RandomHex(32)
	if err != nil {
		return nil, err
	}
	values["SIDRA_S3_ACCESS_KEY"], err = RandomHex(12)
	if err != nil {
		return nil, err
	}
	values["SIDRA_S3_SECRET_KEY"], err = RandomHex(32)
	if err != nil {
		return nil, err
	}
	values["SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64"], err = RandomBase64(32)
	if err != nil {
		return nil, err
	}
	publicKey, privateKey, err := GenerateVAPID()
	if err != nil {
		return nil, err
	}
	values["SIDRA_VAPID_PUBLIC_KEY"] = publicKey
	values["SIDRA_VAPID_PRIVATE_KEY"] = privateKey
	values["SIDRA_ACTIVITY_PUB_PRIVATE_KEY_BASE64"], err = GenerateActivityPubSigningKey()
	if err != nil {
		return nil, err
	}

	ordered := []string{
		"SIDRA_DOMAIN",
		"SIDRA_ADMIN_DOMAIN",
		"SIDRA_PUBLIC_SCHEME",
		"SIDRA_IMAGE_TAG",
	}
	for _, key := range RequiredKeys {
		if key == "SIDRA_DOMAIN" {
			continue
		}
		ordered = append(ordered, key)
	}
	ordered = append(ordered, "SIDRA_ACTIVITY_PUB_PRIVATE_KEY_BASE64")
	var out strings.Builder
	out.WriteString("# SIDRA self-hosting environment, generated by sidractl init.\n")
	out.WriteString("# Keep this file private; it contains every instance secret.\n")
	for _, key := range ordered {
		fmt.Fprintf(&out, "%s=%s\n", key, values[key])
	}
	return []byte(out.String()), nil
}

// NormalizeDomain accepts a bare hostname and rejects schemes, paths and
// whitespace so the generated URLs in Compose stay well formed.
func NormalizeDomain(value string) (string, error) {
	domain := strings.ToLower(strings.TrimSpace(value))
	if domain == "" {
		return "", errors.New("a domain is required")
	}
	if strings.Contains(domain, "://") || strings.ContainsAny(domain, "/ \t?#") {
		return "", fmt.Errorf("%q is not a bare hostname (use example.com, not a URL)", value)
	}
	if strings.HasPrefix(domain, ".") || strings.HasSuffix(domain, ".") || strings.Contains(domain, "..") {
		return "", fmt.Errorf("%q is not a valid hostname", value)
	}
	if !strings.Contains(domain, ".") && domain != "localhost" {
		return "", fmt.Errorf("%q must contain a dot, or be localhost", value)
	}
	for _, label := range strings.Split(domain, ".") {
		if label == "" || len(label) > 63 || strings.HasPrefix(label, "-") || strings.HasSuffix(label, "-") {
			return "", fmt.Errorf("%q is not a valid hostname", value)
		}
		for _, r := range label {
			if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' {
				continue
			}
			return "", fmt.Errorf("%q contains an unsupported character", value)
		}
	}
	return domain, nil
}
