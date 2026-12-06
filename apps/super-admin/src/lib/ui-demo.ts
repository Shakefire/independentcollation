/** When true, Super Admin dashboard UI can be inspected without a live session API. */
export function isUiOnlyMode() {
  // Never allow unauthenticated dashboard access in production builds.
  if (process.env.NODE_ENV === "production") return false;
  return process.env.NEXT_PUBLIC_UI_ONLY === "1";
}
