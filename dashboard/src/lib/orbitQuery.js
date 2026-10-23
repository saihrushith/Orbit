// A small query builder with the same chain the app used on the old database client
// (from().select().eq().order().limit().maybeSingle() ...). It only describes the query as plain data;
// a transport (the browser's /api/db, or the n8n data API on the server) runs it.
//
// transport(request) -> Promise<{ rows, count? }>, rejecting with an Error that has .message.

const cleanError = (e) => ({ message: (e && e.message) || 'Request failed', code: e && e.code, status: e && e.status });

class Query {
  constructor(transport, table) {
    this.transport = transport;
    this.req = { table, op: 'select', filters: [], order: [], columns: '*', returning: false };
    this.shape = null; // 'single' | 'maybe'
  }

  // select() after a write asks for the written rows back, like the old client
  select(columns = '*', opts = {}) {
    if (this.req.op === 'select') this.req.columns = columns;
    else { this.req.returning = true; this.req.columns = columns; }
    if (opts.count) this.req.count = true;
    if (opts.head) this.req.limit = 0;
    return this;
  }
  insert(values) { Object.assign(this.req, { op: 'insert', values }); return this; }
  upsert(values, opts = {}) { Object.assign(this.req, { op: 'upsert', values, onConflict: opts.onConflict, ignoreDuplicates: Boolean(opts.ignoreDuplicates) }); return this; }
  update(values) { Object.assign(this.req, { op: 'update', values }); return this; }
  delete() { this.req.op = 'delete'; return this; }

  filter(col, op, value) { this.req.filters.push({ col, op, value }); return this; }
  eq(col, v) { return this.filter(col, 'eq', v); }
  neq(col, v) { return this.filter(col, 'neq', v); }
  gt(col, v) { return this.filter(col, 'gt', v); }
  gte(col, v) { return this.filter(col, 'gte', v); }
  lt(col, v) { return this.filter(col, 'lt', v); }
  lte(col, v) { return this.filter(col, 'lte', v); }
  like(col, v) { return this.filter(col, 'like', v); }
  ilike(col, v) { return this.filter(col, 'ilike', v); }
  in(col, list) { return this.filter(col, 'in', list); }
  is(col, v) { return this.filter(col, 'is', v); }
  contains(col, v) { return this.filter(col, 'contains', v); }
  match(obj) { for (const [k, v] of Object.entries(obj || {})) this.eq(k, v); return this; }

  order(col, opts = {}) { this.req.order.push({ col, ascending: opts.ascending !== false, nullsFirst: opts.nullsFirst }); return this; }
  limit(n) { this.req.limit = n; return this; }
  range(from, to) { this.req.offset = from; this.req.limit = to - from + 1; return this; }
  single() { this.shape = 'single'; return this; }
  maybeSingle() { this.shape = 'maybe'; return this; }

  async run() {
    try {
      const { rows, count } = await this.transport(this.req);
      const writeWithoutReturn = this.req.op !== 'select' && !this.req.returning;
      if (writeWithoutReturn) return { data: null, error: null, count: null };
      if (this.shape === 'single') {
        if (rows.length !== 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }, count: null };
        return { data: rows[0], error: null, count: count ?? null };
      }
      if (this.shape === 'maybe') {
        if (rows.length > 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }, count: null };
        return { data: rows[0] || null, error: null, count: count ?? null };
      }
      return { data: rows, error: null, count: count ?? null };
    } catch (e) {
      return { data: null, error: cleanError(e), count: null };
    }
  }

  then(resolve, reject) { return this.run().then(resolve, reject); }
}

// rpc: the only stored procedures the app calls
export function createQueryClient(transport, rpcTransport) {
  return {
    from: (table) => new Query(transport, table),
    rpc: async (name, args) => {
      try { return { data: await rpcTransport(name, args || {}), error: null }; } catch (e) { return { data: null, error: cleanError(e) }; }
    }
  };
}
