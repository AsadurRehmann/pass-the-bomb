// Fetches a part of the app that not everyone needs. On a bad network the first
// try may fail, so it tries again before giving up.
export const later = <T>(get: () => Promise<T>, tries = 5) => async function fetchIt(): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await get(); } catch (e) { if (i === tries) throw e; await new Promise(r => setTimeout(r, 400 * i)); }
  }
};
