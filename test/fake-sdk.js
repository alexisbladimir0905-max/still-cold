// Replaces the Amplify SDK in the browser tests only (see test/share.mjs). Every call goes to the test process.
export function createClient() {
  const call = (...a) => window.__backend(...a).then(r => JSON.parse(r)), chain = (table, steps = []) => new Proxy(() => {}, { get: (_, k) => k === 'then' ? (ok, no) => call('from', table, JSON.stringify(steps)).then(ok, no) : (...a) => chain(table, [...steps, [k, a]]) });
  const auth = (...a) => call('auth', ...a);
  return { from: t => chain(t), rpc: (f, a) => call('rpc', f, JSON.stringify(a ?? {})), auth: { signUp: { email: o => auth('up', JSON.stringify(o)) }, signIn: { email: o => auth('in', JSON.stringify(o)) }, signOut: () => auth('out', '{}'), getSession: () => auth('get', '{}'), requestPasswordReset: o => auth('forgot', JSON.stringify(o)), resetPassword: o => auth('reset', JSON.stringify(o)) } };
}
