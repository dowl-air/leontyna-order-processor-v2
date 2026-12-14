import { doc, getFirestore, runTransaction } from "firebase/firestore";
import ShopOrder from "@/types/ShopOrder";
import { db } from "./init";

export const KONTRI_MAPPING_MISS_LIMIT = 3;

// Counts consecutive submission runs in which a new product was absent from the active Kontri cache. The third miss sets
// kontriMappingBlocked, which excludes the product from automatic submission; it stays Neobjednáno for manual ordering.
// Returns null when the product is no longer an unclaimed new product (nothing is written).
export async function recordKontriMappingMiss(product: ShopOrder) {
    const database = getFirestore(db.app);
    const reference = doc(database, "products", product.fID ?? `${product.code}_${product.orderItemCode}`);
    return runTransaction(database, async (transaction) => {
        const current = (await transaction.get(reference)).data();
        if (
            !current ||
            current.AltumOrderID !== null ||
            current.RefNumber ||
            (current.kontriStatusCode !== undefined && current.kontriStatusCode !== 0) ||
            current.kontriEanBlocked ||
            current.kontriMappingBlocked
        )
            return null;
        const misses = (Number.isInteger(current.kontriMappingMisses) ? current.kontriMappingMisses : 0) + 1;
        const blocked = misses >= KONTRI_MAPPING_MISS_LIMIT;
        transaction.update(reference, { kontriMappingMisses: misses, ...(blocked ? { kontriMappingBlocked: true } : {}) });
        return { misses, blocked };
    });
}
