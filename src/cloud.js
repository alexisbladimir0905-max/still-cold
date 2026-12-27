// The Amplify backend. Vite puts both values in at build time; the publishable key is meant for browsers.
// Without them (a plain static build) the app simply keeps working on this phone only.
const url = import.meta.env.AMPLIFY_BACKEND_URL, key = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
export const hasCloud = !!(url && key);
let client;
/** Loaded on first use, so nobody who keeps the app to themselves downloads it. */
export const cloud = locale => client ??= import('@aws-amplifygen3/backend-client-js').then(m => m.createClient(url, key, { auth: { locale } })).catch(e => { client = undefined; throw e; });
