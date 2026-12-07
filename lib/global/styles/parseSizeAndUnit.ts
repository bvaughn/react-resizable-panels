import type { SizeUnit } from "../../flex/types";

export function parseSizeAndUnit(
  size: number | string
): [numeric: number, size: SizeUnit] {
  switch (typeof size) {
    case "number": {
      return [size, "px"];
    }
    case "string": {
      const numeric = parseFloat(size);
      const normalizedSize = size.trimEnd().toLowerCase();

      if (normalizedSize.endsWith("%")) {
        return [numeric, "%"];
      } else if (normalizedSize.endsWith("px")) {
        return [numeric, "px"];
      } else if (normalizedSize.endsWith("rem")) {
        return [numeric, "rem"];
      } else if (normalizedSize.endsWith("em")) {
        return [numeric, "em"];
      } else if (normalizedSize.endsWith("vh")) {
        return [numeric, "vh"];
      } else if (normalizedSize.endsWith("vw")) {
        return [numeric, "vw"];
      }

      return [numeric, "%"];
    }
  }
}
