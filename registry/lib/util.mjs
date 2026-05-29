import { parseAkid, formatAkid } from "../../tools/lib/akid.mjs";

// Strip @version and #digest → akp:<ns>:<type>:<name>
export function baseAkidOf(akid) {
  try {
    const { namespace, type, name } = parseAkid(akid);
    return formatAkid({ namespace, type, name });
  } catch {
    return akid.split("@")[0].split("#")[0];
  }
}
