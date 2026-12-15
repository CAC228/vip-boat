import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import tls from "node:tls";

type CaApi = {
  getCACertificates?: (type: "default") => string[];
  setDefaultCACertificates?: (certificates: string[]) => void;
};

export function trustExtraCertificates() {
  const file = resolve(process.env.NODE_EXTRA_CA_CERTS?.trim() || "certs/gigachat-ca.pem");
  const api = tls as unknown as CaApi;
  if (!api.getCACertificates || !api.setDefaultCACertificates) return { applied: false, file, reason: "node-too-old" };
  try {
    const extra = readFileSync(file, "utf8").match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
    if (!extra.length) return { applied: false, file, reason: "no-certificates" };
    api.setDefaultCACertificates([...new Set([...tls.rootCertificates, ...api.getCACertificates("default"), ...extra])]);
    return { applied: true, file, certificates: extra.length };
  } catch (error) {
    return { applied: false, file, reason: (error as NodeJS.ErrnoException).code ?? "read-failed" };
  }
}
