import type { Layout } from "../types";

export function isLayout(value: unknown): value is Layout {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const sizes = Object.values(value);
  return sizes.length > 0 && sizes.every(Number.isFinite);
}
