import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { getCACertificates } from "node:tls";

// Проверяем именно загруженные при старте Node.js сертификаты, без запросов к GigaChat.
assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, "0");
const extra = getCACertificates("extra").map(pem => new X509Certificate(pem));
assert.equal(extra.length, 2);
const [root, issuer] = extra;
const now = new Date();
assert.equal(root.fingerprint256, "D2:6D:2D:02:31:B7:C3:9F:92:CC:73:85:12:BA:54:10:35:19:E4:40:5D:68:B5:BD:70:3E:97:88:CA:8E:CF:31");
assert.ok(root.verify(root.publicKey));
assert.ok(issuer.checkIssued(root) && issuer.verify(root.publicKey));
for (const cert of extra) {
  assert.ok(cert.ca, cert.subject);
  assert.ok(cert.validFromDate <= now && now < cert.validToDate, cert.subject);
}

const bundle = readFileSync(process.env.NODE_EXTRA_CA_CERTS, "utf8").trim();
assert.ok(bundle === extra.map(cert => cert.toString().trim()).join("\n"), "Expected only two public CA certificates");
