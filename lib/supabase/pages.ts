// Supabase returns at most 1000 rows per request: read every page of a query.

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** All rows, 1000 at a time, up to 50,000. Stops quietly at the first error (what was read so far is kept). */
export async function allRows<T>(make: (from: number, to: number) => Page<T>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await Promise.resolve(make(i * 1000, i * 1000 + 999)).then(
      (x) => x,
      () => ({ data: null, error: true }),
    );
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
