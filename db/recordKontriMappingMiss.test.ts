import { beforeEach, describe, expect, it, vi } from "vitest";
import ShopOrder from "@/types/ShopOrder";

const mocks = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), transaction: vi.fn() }));
vi.mock("./init", () => ({ db: { app: {} } }));
vi.mock("firebase/firestore", () => ({
    getFirestore: () => ({}),
    doc: (...parts: unknown[]) => parts,
    runTransaction: mocks.transaction,
}));
import { recordKontriMappingMiss } from "./recordKontriMappingMiss";

const product = { fID: "missing", code: "order", orderItemCode: "AK-5-999" } as ShopOrder;
const snapshot = (data: Record<string, unknown> | undefined) => ({ exists: () => !!data, data: () => data });
const fresh = { AltumOrderID: null, kontriStatusCode: 0 };

describe("recordKontriMappingMiss", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.get.mockResolvedValue(snapshot(fresh));
        mocks.transaction.mockImplementation(async (_database, callback) => callback({ get: mocks.get, update: mocks.update }));
    });
    it.each([undefined, 0])("counts the first miss without blocking (status %s)", async (kontriStatusCode) => {
        mocks.get.mockResolvedValue(snapshot({ AltumOrderID: null, kontriStatusCode }));
        expect(await recordKontriMappingMiss(product)).toEqual({ misses: 1, blocked: false });
        expect(mocks.update).toHaveBeenCalledWith([{}, "products", "missing"], { kontriMappingMisses: 1 });
    });
    it("excludes the product from automatic submission on the third miss without changing its status", async () => {
        mocks.get.mockResolvedValue(snapshot({ ...fresh, kontriMappingMisses: 2 }));
        expect(await recordKontriMappingMiss(product)).toEqual({ misses: 3, blocked: true });
        expect(mocks.update).toHaveBeenCalledWith([{}, "products", "missing"], { kontriMappingMisses: 3, kontriMappingBlocked: true });
    });
    it.each([
        undefined,
        { ...fresh, AltumOrderID: "claimed" },
        { ...fresh, RefNumber: "claimed" },
        { ...fresh, kontriStatusCode: 90 },
        { ...fresh, kontriEanBlocked: true },
        { ...fresh, kontriMappingBlocked: true, kontriMappingMisses: 3 },
    ])("writes nothing when the product is no longer an unclaimed new product (%o)", async (data) => {
        mocks.get.mockResolvedValue(snapshot(data));
        expect(await recordKontriMappingMiss(product)).toBeNull();
        expect(mocks.update).not.toHaveBeenCalled();
    });
});
