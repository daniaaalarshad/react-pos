export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function text(value, label, max = 80, optional = false) {
  if (value == null && optional) return "";
  if (
    typeof value !== "string" ||
    value.trim().length > max ||
    (!optional && !value.trim())
  )
    throw new ApiError(400, `Invalid ${label}.`);
  return value.trim();
}
export function integer(value, label, min = 0, max = 999999) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new ApiError(400, `Invalid ${label}.`);
  return value;
}
export function productInput(body) {
  const price = body.price;
  if (
    typeof price !== "number" ||
    !Number.isFinite(price) ||
    price < 0 ||
    price > 999999 ||
    Math.abs(price * 100 - Math.round(price * 100)) > 0.000001
  )
    throw new ApiError(400, "Price must have at most two decimal places.");
  return [
    text(body.name, "product name"),
    text(body.sku, "SKU"),
    text(body.category, "category"),
    text(body.supplier, "supplier", 80, true) || null,
    Math.round(price * 100),
    integer(body.stock, "stock"),
    text(body.unit, "unit"),
    text(body.emoji, "emoji", 12, true) || "",
    text(body.color || "#e8eddf", "color", 20),
  ];
}
export function saleInput(body) {
  if (
    typeof body.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      body.id,
    )
  )
    throw new ApiError(400, "Invalid sale reference.");
  if (!["Cash", "Card"].includes(body.payment))
    throw new ApiError(400, "Select cash or card.");
  if (
    !Array.isArray(body.items) ||
    !body.items.length ||
    body.items.length > 500
  )
    throw new ApiError(400, "A sale must contain 1 to 500 product lines.");
  const items = body.items
    .map((item) => ({
      id: integer(item?.id, "product ID", 1, 2147483647),
      quantity: integer(item?.quantity, "quantity", 1),
    }))
    .sort((a, b) => a.id - b.id);
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new ApiError(400, "Duplicate product lines.");
  return { id: body.id, payment: body.payment, items };
}
