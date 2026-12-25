/** A browser can't receive what another app shares. Phones use shared.native.ts. */
export const takeShared = async (): Promise<{ text: string } | { uri: string } | null> => null;
export const clearShared = (): void => {};
