/** Google sign-in is for the phone app; see google.native.ts. */
export const googleReady = (): boolean => false;
export async function googleIdToken(): Promise<string | null> { return null; }
export async function googleForget(): Promise<void> {}
