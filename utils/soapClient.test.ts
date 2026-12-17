import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();

function reply(status: number, body: unknown) {
    return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe("Kontri SOAP relay client", () => {
    beforeEach(() => {
        vi.resetModules();
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
        vi.stubEnv("GCP_SERVER_ADDRESS", "http://relay.test:8080/api/sendOrder");
        vi.stubEnv("KONTRI_PROXY_TOKEN", "");
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
    });

    it("calls the GCP relay instead of Kontri and spaces every request", async () => {
        vi.stubEnv("KONTRI_PROXY_TOKEN", "shared-token");
        fetchMock.mockResolvedValue(reply(200, { result: { GetOrderStatusByRefNumberResult: { Code: 200 } } }));
        const { getOrderStatusByRefNumber, getOrderStatus } = await import("./soapClient");
        expect(await getOrderStatusByRefNumber("first")).toEqual({ GetOrderStatusByRefNumberResult: { Code: 200 } });
        const second = getOrderStatus("123");
        await vi.advanceTimersByTimeAsync(2199);
        expect(fetchMock).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        await second;
        expect(fetchMock.mock.calls.map(([url, init]) => [String(url), init.method, init.body, init.headers])).toEqual([
            [
                "http://relay.test:8080/api/kontri/GetOrderStatusByRefNumber",
                "POST",
                JSON.stringify({ RefNumber: "first" }),
                { "Content-Type": "application/json", Authorization: "Bearer shared-token" },
            ],
            [
                "http://relay.test:8080/api/kontri/GetOrderStatus",
                "POST",
                JSON.stringify({ AltumOrderID: "123" }),
                { "Content-Type": "application/json", Authorization: "Bearer shared-token" },
            ],
        ]);
    });

    it("returns a null relay result unchanged and omits the token when unset", async () => {
        fetchMock.mockResolvedValue(reply(200, { result: null }));
        const { checkService } = await import("./soapClient");
        expect(await checkService()).toBeNull();
        expect(fetchMock.mock.calls[0][1].headers).toEqual({ "Content-Type": "application/json" });
    });

    it("throws the relay error code and message", async () => {
        fetchMock.mockResolvedValue(reply(502, { error: { name: "Error", code: "HTTP_403", message: "Error http status codes" } }));
        const { checkService } = await import("./soapClient");
        await expect(checkService()).rejects.toMatchObject({ name: "KontriRelayError", code: "HTTP_403", message: "Error http status codes" });
    });

    it("reports non-JSON relay failures by HTTP status", async () => {
        fetchMock.mockResolvedValue({ ok: false, status: 504, json: async () => Promise.reject(new SyntaxError("not json")) });
        const { checkService } = await import("./soapClient");
        await expect(checkService()).rejects.toMatchObject({ code: "HTTP_504", message: "Kontri relay returned HTTP 504." });
    });

    it("rejects a successful response without a result", async () => {
        fetchMock.mockResolvedValue(reply(200, { status: "ok" }));
        const { checkService } = await import("./soapClient");
        await expect(checkService()).rejects.toMatchObject({ code: "HTTP_200" });
    });

    it("fails without calling anything when the GCP address is missing", async () => {
        vi.stubEnv("GCP_SERVER_ADDRESS", "");
        const { checkService } = await import("./soapClient");
        await expect(checkService()).rejects.toMatchObject({ code: "CONFIG" });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
