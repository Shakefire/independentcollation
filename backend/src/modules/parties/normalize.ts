/** Whitespace-collapsed, lower-cased name key for uniqueness. */
export function normalizePartyName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Whitespace-stripped, lower-cased acronym key for uniqueness. */
export function normalizePartyAcronym(value: string): string {
  return value.trim().replace(/\s+/g, "").toLowerCase();
}

/** Display name: trim + collapse internal whitespace. */
export function displayPartyName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Display acronym: trim, collapse spaces, preserve caller casing after trim. */
export function displayPartyAcronym(value: string): string {
  return value.trim().replace(/\s+/g, "");
}
