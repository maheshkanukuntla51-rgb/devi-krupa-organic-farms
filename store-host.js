// This value is set only for the canonical production build. Preview domains never accept orders.
export const storeOrigin = "";
export function isStoreHost(origin = location.origin) {
  return Boolean(storeOrigin && origin === storeOrigin);
}
export function storeIsOpen(settings) {
  return isStoreHost() && settings?.ordering_open === true;
}
