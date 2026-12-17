// Kontri accepts only verified client IP addresses. The Vercel egress IP is dynamic, so every Kontri call
// goes through the GCP server (fixed IP) that is configured by GCP_SERVER_ADDRESS.

export function kontriRelayHeaders(): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (process.env.KONTRI_PROXY_TOKEN) headers.Authorization = `Bearer ${process.env.KONTRI_PROXY_TOKEN}`;
    return headers;
}

// The read-only SOAP relay lives on the same GCP server as the order endpoint.
export function kontriRelayUrl(method: string): URL {
    const base = process.env.GCP_SERVER_ADDRESS;
    if (!base) throw new KontriRelayError("GCP_SERVER_ADDRESS is not configured.", "CONFIG");
    return new URL(`/api/kontri/${method}`, base);
}

export class KontriRelayError extends Error {
    constructor(
        message: string,
        readonly code: string,
    ) {
        super(message);
        this.name = "KontriRelayError";
    }
}
