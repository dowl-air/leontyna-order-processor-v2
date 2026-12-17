"use server";
import { withKontriSpacing } from "./kontriThrottle";
import { KontriRelayError, kontriRelayHeaders, kontriRelayUrl } from "./kontriRelay";

// The GCP server performs the SOAP call with the Kontri credentials and returns the parsed result unchanged.
const RELAY_TIMEOUT_MS = 50_000;

type RelayBody = { result?: unknown; error?: { code?: unknown; message?: unknown } };

async function call(method: string, args: object): Promise<any> {
    const url = kontriRelayUrl(method);
    return withKontriSpacing(async () => {
        const response = await fetch(url, {
            method: "POST",
            headers: kontriRelayHeaders(),
            body: JSON.stringify(args),
            cache: "no-store",
            signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
        });
        const body = (await response.json().catch(() => null)) as RelayBody | null;
        if (response.ok && body && typeof body === "object" && "result" in body) return body.result;
        const error = body?.error;
        throw new KontriRelayError(
            typeof error?.message === "string" && error.message ? error.message : `Kontri relay returned HTTP ${response.status}.`,
            typeof error?.code === "string" && error.code ? error.code : `HTTP_${response.status}`,
        );
    });
}

export async function checkService(): Promise<any> {
    return call("CheckStatus", {});
}

export async function getOrderStatus(altumOrderID: string) {
    return call("GetOrderStatus", { AltumOrderID: altumOrderID });
}

export async function getOrderStatusByRefNumber(RefNumber: string) {
    return call("GetOrderStatusByRefNumber", { RefNumber });
}
