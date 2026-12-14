import type { KontriMappingRecord } from "./kontriFeed";

export type KontriResolution =
    | { status: "matched"; apiId: string; catalogId: string; source: "catalogId" | "apiId" | "ean" }
    | { status: "blocked"; reason: "invalidCode" | "notFound" | "eanMismatch" | "ambiguous" };

export type KontriBlockedReason = Extract<KontriResolution, { status: "blocked" }>["reason"];

type DescribedProduct = { fID?: string; code: string; orderItemCode: string; orderItemEan: string; orderItemName?: string };

// Operator-facing identification of a product that could not be mapped; contains no credentials or payloads.
export function describeKontriProduct(product: DescribedProduct) {
    return [
        `objednávka ${product.code}`,
        product.orderItemCode,
        `EAN ${String(product.orderItemEan ?? "").trim() || "chybí"}`,
        product.orderItemName,
        `dokument ${product.fID ?? `${product.code}_${product.orderItemCode}`}`,
    ]
        .filter(Boolean)
        .join(" | ");
}

export class KontriMappingBlockedError extends Error {
    constructor(readonly blocked: { reason: KontriBlockedReason; product: DescribedProduct }[]) {
        super(`Blocked Kontri mapping: ${blocked.map(({ reason, product }) => `${reason} (${describeKontriProduct(product)})`).join("; ")}.`);
        this.name = "KontriMappingBlockedError";
    }
}

export function createKontriLookup(records: KontriMappingRecord[]) {
    const catalog = new Map<string, KontriMappingRecord[]>();
    const api = new Map<string, KontriMappingRecord[]>();
    const ean = new Map<string, KontriMappingRecord[]>();
    for (const record of records) {
        for (const [index, key] of [
            [catalog, record.catalogId],
            [api, record.apiId],
            [ean, record.ean],
        ] as const) {
            index.set(key, [...(index.get(key) ?? []), record]);
        }
    }
    return { catalog, api, ean };
}

export function resolveKontriProduct(
    product: { orderItemCode: string; orderItemEan: string },
    lookup: ReturnType<typeof createKontriLookup>,
): KontriResolution {
    const identifier = /^AK-[^-]+-([1-9]\d*)$/.exec(product.orderItemCode ?? "")?.[1];
    if (!identifier) return { status: "blocked", reason: "invalidCode" };
    const barcode = String(product.orderItemEan ?? "").trim();
    const candidates = [...new Set([...(lookup.catalog.get(identifier) ?? []), ...(lookup.api.get(identifier) ?? [])])];
    const matches = candidates.length
        ? candidates.filter((record) => !barcode || record.ean === barcode)
        : barcode
          ? (lookup.ean.get(barcode) ?? [])
          : [];
    if (!matches.length) return { status: "blocked", reason: candidates.length && barcode ? "eanMismatch" : "notFound" };
    if (matches.length !== 1) return { status: "blocked", reason: "ambiguous" };
    const record = matches[0];
    return {
        status: "matched",
        apiId: record.apiId,
        catalogId: record.catalogId,
        source: !candidates.length ? "ean" : record.catalogId === identifier ? "catalogId" : "apiId",
    };
}
