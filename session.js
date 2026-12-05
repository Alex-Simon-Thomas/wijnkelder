// What the phone remembers between launches: who is signed in, and the kelder id per account (so
// signing out and back in reopens the same kelder). The Google token is kept apart, in
// `tokenStorage`: the app gives it the open tab's own storage, so the token is gone when the app
// closes and nothing else on this site can read it.
// Takes the storages as arguments so Node can test it with stand-ins.

const KEY = "wijnkelder.session";
const TOKEN_KEY = "wijnkelder.token";
// Treat a token as gone a minute early, so a call never starts with one about to expire.
const MARGIN_MS = 60_000;

export function createSession(storage, now = () => Date.now(), tokenStorage = storage) {
  const parse = (store, key) => {
    try {
      return JSON.parse(store.getItem(key)) ?? {};
    } catch {
      return {};
    }
  };
  // An earlier release kept the token with the rest: it is never read, and gone after the next write.
  const read = () => {
    const { token: _old, ...rest } = parse(storage, KEY);
    return rest;
  };
  const write = (data) => storage.setItem(KEY, JSON.stringify(data));
  const update = (change) => write({ ...read(), ...change });
  // A tab storage that refuses (some private modes) only means the token lasts until a reload.
  let unstored = null;
  const keepToken = (token) => {
    unstored = null;
    try {
      tokenStorage.setItem(TOKEN_KEY, JSON.stringify(token ?? null));
    } catch {
      unstored = token ?? null;
    }
  };
  if ("token" in parse(storage, KEY)) write(read());

  return {
    account: () => read().account ?? null,
    token() {
      const token = unstored ?? parse(tokenStorage, TOKEN_KEY);
      return token.accessToken && token.expiresAt - MARGIN_MS > now() ? token.accessToken : null;
    },
    cellarId() {
      const { account, cellars } = read();
      return account ? cellars?.[account.email] ?? null : null;
    },
    signedIn(account, token) {
      update({ account });
      keepToken(token);
    },
    tokenExpired() {
      keepToken(null);
    },
    rememberCellar(cellarId) {
      const { account, cellars } = read();
      if (!account) throw new Error("Remember a kelder only when signed in");
      update({ cellars: { ...cellars, [account.email]: cellarId } });
    },
    signedOut() {
      update({ account: null });
      keepToken(null);
    },
  };
}
