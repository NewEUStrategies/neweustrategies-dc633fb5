// Odpowiedź RPC zwracającego WIERSZE. W supabase-js taki RPC jest builderem
// PostgREST (`.gt().order().limit()`), a nie samą obietnicą - atrapa zwracająca
// gołe `Promise` nie przepuściłaby odczytu strona po stronie.
export interface RpcRowsResult {
  data: unknown;
  error: { message: string } | null;
}

export function rpcRows(result: RpcRowsResult) {
  const builder = {
    gt: () => builder,
    order: () => builder,
    limit: () => builder,
    then: (...handlers: Parameters<Promise<RpcRowsResult>["then"]>) =>
      Promise.resolve(result).then(...handlers),
  };
  return builder;
}
