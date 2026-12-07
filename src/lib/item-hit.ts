/** /api/items/search থেকে আসা আইটেম */
export type ItemHit = {
  id: number;
  sku: string;
  barcode: string | null;
  name: string;
  nameBn: string | null;
  unit: string;
  salePrice: string;
  purchasePrice: string;
  stock: string | null;
  publisher?: string | null;
};
