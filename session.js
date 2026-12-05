// What the phone remembers between launches: who is signed in, their Google token while it
// lasts, and the kelder id per account (so signing out and back in reopens the same kelder).
// Takes the storage as an argument so Node can test it with a stand-in for localStorage.

const KEY = "wijnkelder.session";
// Treat a token as gone a minute early, so a call never starts with one about to expire.
const MARGIN_MS = 60_000;

export function createSession(storage, now = () => Date.now()) {
  const read = () => {
    try {
      return JSON.parse(storage.getItem(KEY)) ?? {};
    } catch {
      return {};
    }
  };
  const write = (data) => storage.setItem(KEY, JSON.stringify(data));
  const update = (change) => write({ ...read(), ...change });

  return {
    account: () => read().account ?? null,
    token() {
      const { token } = read();
      return token && token.expiresAt - MARGIN_MS > now() ? token.accessToken : null;
    },
    cellarId() {
      const { account, cellars } = read();
      return account ? cellars?.[account.email] ?? null : null;
    },
    signedIn(account, token) {
      update({ account, token });
    },
    refreshed(token) {
      update({ token });
    },
    tokenExpired() {
      update({ token: null });
    },
    rememberCellar(cellarId) {
      const { account, cellars } = read();
      if (!account) throw new Error("Remember a kelder only when signed in");
      update({ cellars: { ...cellars, [account.email]: cellarId } });
    },
    forgetCellar() {
      const { account, cellars = {} } = read();
      if (!account) return;
      const { [account.email]: _gone, ...rest } = cellars;
      update({ cellars: rest });
    },
    signedOut() {
      update({ account: null, token: null });
    },
  };
}
