// SPDX-License-Identifier: AGPL-3.0-or-later

use base64::prelude::*;
use chrono::{DateTime, Utc};
use reqwest::header::{DATE, HOST, HeaderMap, HeaderName, HeaderValue};
use ring::rand::SystemRandom;
use ring::signature::{RSA_PKCS1_SHA256, RsaKeyPair};
use std::sync::Arc;
use std::time::SystemTime;
use url::{Host, Url};

const SIGNATURE: HeaderName = HeaderName::from_static("signature");

pub fn parse_signing_key(encoded: &str) -> anyhow::Result<RsaKeyPair> {
    let compact: String = encoded
        .chars()
        .filter(|char| !char.is_ascii_whitespace())
        .collect();
    let der = BASE64_STANDARD.decode(compact)?;
    RsaKeyPair::from_pkcs8(&der)
        .or_else(|_| RsaKeyPair::from_der(&der))
        .map_err(|error| anyhow::anyhow!("invalid RSA private key: {error}"))
}

pub fn public_key_base64(key: &RsaKeyPair) -> String {
    BASE64_STANDARD.encode(key.public().as_ref())
}

#[derive(Clone)]
pub struct RequestSigner {
    key: Arc<RsaKeyPair>,
    key_id: String,
}

impl RequestSigner {
    pub fn new(key: Arc<RsaKeyPair>, key_id: String) -> Self {
        Self { key, key_id }
    }

    pub fn headers(&self, url: &Url, at: SystemTime) -> anyhow::Result<HeaderMap> {
        let host = match url
            .host()
            .ok_or_else(|| anyhow::anyhow!("signed URL has no host"))?
        {
            Host::Ipv6(host) => format!("[{host}]"),
            host => host.to_string(),
        };
        let host = match url.port() {
            Some(port) => format!("{host}:{port}"),
            None => host,
        };
        let date = DateTime::<Utc>::from(at)
            .format("%a, %d %b %Y %H:%M:%S GMT")
            .to_string();
        let target = match url.query() {
            Some(query) => format!("{}?{query}", url.path()),
            None => url.path().to_owned(),
        };
        let signing_string = format!("(request-target): get {target}\nhost: {host}\ndate: {date}");
        let mut signature = vec![0; self.key.public().modulus_len()];
        self.key
            .sign(
                &RSA_PKCS1_SHA256,
                &SystemRandom::new(),
                signing_string.as_bytes(),
                &mut signature,
            )
            .map_err(|_| anyhow::anyhow!("failed to sign ActivityPub request"))?;
        let signature_header = format!(
            "keyId=\"{}\",algorithm=\"rsa-sha256\",headers=\"(request-target) host date\",signature=\"{}\"",
            self.key_id,
            BASE64_STANDARD.encode(signature)
        );

        let mut headers = HeaderMap::new();
        headers.insert(HOST, HeaderValue::from_str(&host)?);
        headers.insert(DATE, HeaderValue::from_str(&date)?);
        headers.insert(SIGNATURE, HeaderValue::from_str(&signature_header)?);
        Ok(headers)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;
    use std::time::{Duration, UNIX_EPOCH};

    #[derive(Deserialize)]
    struct Vectors {
        key_id: String,
        private_key_pkcs8_base64: String,
        private_key_pkcs1_base64: String,
        public_key_pkcs1_base64: String,
        vectors: Vec<Vector>,
    }

    #[derive(Deserialize)]
    struct Vector {
        name: String,
        url: String,
        unix_seconds: u64,
        host: String,
        date: String,
        signature: String,
    }

    #[test]
    fn signs_known_activity_pub_http_signature_vectors() {
        let raw = include_str!("testdata/http_signature_vectors.json");
        let vectors: Vectors = serde_json::from_str(raw).expect("valid signature vectors");
        for encoded in [
            &vectors.private_key_pkcs8_base64,
            &vectors.private_key_pkcs1_base64,
        ] {
            let key = parse_signing_key(encoded).expect("test key parses");
            assert_eq!(public_key_base64(&key), vectors.public_key_pkcs1_base64);
            let signer = RequestSigner::new(Arc::new(key), vectors.key_id.clone());
            for vector in &vectors.vectors {
                let url = Url::parse(&vector.url).expect("valid vector URL");
                let at = UNIX_EPOCH + Duration::from_secs(vector.unix_seconds);
                let headers = signer.headers(&url, at).expect("request is signed");
                assert_eq!(headers[HOST], vector.host.as_str(), "{}", vector.name);
                assert_eq!(headers[DATE], vector.date.as_str(), "{}", vector.name);
                assert_eq!(
                    headers[SIGNATURE],
                    vector.signature.as_str(),
                    "{}",
                    vector.name
                );
            }
        }
    }

    #[test]
    fn rejects_malformed_signing_keys() {
        assert!(parse_signing_key("not-a-key").is_err());
    }
}
