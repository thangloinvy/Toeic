type Page<T, E> = { data: T[] | null; error: E | null; count: number | null };

// The caller supplies a stable, unique final sort key and requests an exact count.
// Advance by rows received so installations with a smaller API cap also work.
export async function readAllPages<T, E>(query: {
  range: (from: number, to: number) => PromiseLike<Page<T, E>>;
}, size = 500): Promise<Page<T, E>> {
  const data: T[] = [];
  for (;;) {
    const page = await query.range(data.length, data.length + size - 1);
    if (page.error) return { ...page, data: null };
    const rows = page.data ?? [];
    data.push(...rows);
    if (page.count === null ? rows.length < size : data.length >= page.count) {
      return { data, count: page.count, error: null };
    }
    if (!rows.length) throw new Error('Dữ liệu đã thay đổi trong lúc tải. Vui lòng tải lại.');
  }
}

// Owned by one mounted teacher workspace. Never cache a rejected/failed load.
export class WorkspaceCache {
  private queries = new Map<string, Promise<unknown>>();

  invalidate(tables?: readonly string[]) {
    if (tables) {
      tables.forEach((table) => {
        this.queries.delete(table);
        this.queries.delete(`${table}:inbox`);
      });
    } else {
      this.queries.clear();
    }
  }

  read<T>(table: string, fetch: () => Promise<T>): Promise<T> {
    const cached = this.queries.get(table);
    if (cached) return cached as Promise<T>;
    const pending = fetch();
    this.queries.set(table, pending);
    const remove = () => {
      if (pending === this.queries.get(table)) this.queries.delete(table);
    };
    void pending.then(result => {
      if (result && typeof result === 'object' && 'error' in result && result.error) remove();
    }, remove);
    return pending;
  }
}
