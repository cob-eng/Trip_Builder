import { Pool, type PoolClient, type PoolConfig } from 'pg';

export type QueryResultRow = Record<string, unknown>;

export interface QueryResult<R extends QueryResultRow = QueryResultRow> {
  readonly rows: readonly R[];
  readonly rowCount: number | null;
}

/**
 * Thin, injectable SQL query interface.
 * Every repository depends solely on QueryExecutor so unit tests and
 * transaction wrappers can inject mocks or pg PoolClient instances directly.
 */
export interface QueryExecutor {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<R>>;
}

export interface ManagedPool extends QueryExecutor {
  withClient<T>(fn: (client: QueryExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export type PoolLifecycleHook = (pool: Pool) => void;

export interface CreatePoolOptions {
  readonly connectionString?: string | undefined;
  readonly max?: number | undefined;
  readonly idleTimeoutMillis?: number | undefined;
  readonly connectionTimeoutMillis?: number | undefined;
  readonly queryTimeoutMs?: number | undefined;
  readonly ssl?: PoolConfig['ssl'] | undefined;
  readonly applicationName?: string | undefined;
  readonly attachPoolLifecycle?: PoolLifecycleHook | undefined;
}

const TRANSIENT_PG_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  '08000',
  '08003',
  '08006',
  '57P01',
  '57P02',
  '57P03',
]);

let defaultPoolLifecycleHook: PoolLifecycleHook | null = null;
let sharedPool: ManagedPool | null = null;

/**
 * Registers an optional lifecycle hook (for example, @vercel/functions attachDatabasePool)
 * without forcing a hard runtime dependency inside @tripbuilder/db.
 */
export function attachPoolLifecycle(hook: PoolLifecycleHook | null): void {
  defaultPoolLifecycleHook = hook;
}

export function isTransientConnectError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && TRANSIENT_PG_ERROR_CODES.has(code)) {
    return true;
  }
  const message = (err as { message?: unknown }).message;
  if (typeof message === 'string') {
    return /ECONNRESET|ETIMEDOUT|ECONNREFUSED|Connection terminated unexpectedly|timeout exceeded when trying to connect|Client has encountered a connection error/i.test(
      message,
    );
  }
  return false;
}

async function withColdStartRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err: unknown) {
    if (!isTransientConnectError(err)) {
      throw err;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    return await operation();
  }
}

function wrapPoolClient(client: PoolClient): QueryExecutor {
  return {
    async query<R extends QueryResultRow = QueryResultRow>(
      text: string,
      params?: readonly unknown[],
    ): Promise<QueryResult<R>> {
      const result =
        params !== undefined
          ? await client.query<R>(text, [...params])
          : await client.query<R>(text);
      return {
        rows: result.rows,
        rowCount: result.rowCount,
      };
    },
  };
}

/**
 * Lazily creates a PostgreSQL connection pool reading DATABASE_URL at call time.
 * Safe to import in environments without DATABASE_URL configured (never throws on import).
 * Never mutates global pg.types parsers.
 */
export function createPgPool(options: CreatePoolOptions = {}): ManagedPool {
  const connectionString = options.connectionString ?? process.env['DATABASE_URL'];
  if (!connectionString || connectionString.trim().length === 0) {
    throw new Error(
      'PostgreSQL connection string is required: set DATABASE_URL or pass options.connectionString.',
    );
  }

  const isServerless = Boolean(process.env['VERCEL']);
  const config: PoolConfig = {
    connectionString,
    max: options.max ?? (isServerless ? 2 : 10),
    idleTimeoutMillis: options.idleTimeoutMillis ?? (isServerless ? 5_000 : 30_000),
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 4_000,
    query_timeout: options.queryTimeoutMs ?? 3_000,
    application_name: options.applicationName ?? 'tripbuilder-port',
  };

  if (options.ssl !== undefined) {
    config.ssl = options.ssl;
  }

  const pool = new Pool(config);
  // Prevent unhandled EventEmitter errors when Neon scale-to-zero closes idle sockets.
  pool.on('error', () => {
    // Transient idle socket closures are retried cleanly on the next checkout/query.
  });

  const lifecycleHook = options.attachPoolLifecycle ?? defaultPoolLifecycleHook;
  if (lifecycleHook) {
    lifecycleHook(pool);
  }

  return {
    async query<R extends QueryResultRow = QueryResultRow>(
      text: string,
      params?: readonly unknown[],
    ): Promise<QueryResult<R>> {
      return await withColdStartRetry(async () => {
        const result =
          params !== undefined
            ? await pool.query<R>(text, [...params])
            : await pool.query<R>(text);
        return {
          rows: result.rows,
          rowCount: result.rowCount,
        };
      });
    },
    async withClient<T>(fn: (client: QueryExecutor) => Promise<T>): Promise<T> {
      const client = await withColdStartRetry(() => pool.connect());
      try {
        return await fn(wrapPoolClient(client));
      } finally {
        client.release();
      }
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

/**
 * Lazily creates a direct (unpooled) connection for SQL schema migrations, pruning, and REINDEX.
 * Prefers DATABASE_URL_UNPOOLED (Neon direct endpoint), falling back to DATABASE_URL.
 */
export function createMigrationPool(options: CreatePoolOptions = {}): ManagedPool {
  const connectionString =
    options.connectionString ??
    process.env['DATABASE_URL_UNPOOLED'] ??
    process.env['DATABASE_URL'];
  return createPgPool({
    ...options,
    connectionString,
    max: options.max ?? 1,
    queryTimeoutMs: options.queryTimeoutMs ?? 30_000,
    applicationName: options.applicationName ?? 'tripbuilder-migrations',
  });
}

/**
 * Returns a module-scoped singleton ManagedPool for Fluid Compute / API routes.
 */
export function getSharedPool(options: CreatePoolOptions = {}): ManagedPool {
  if (!sharedPool) {
    sharedPool = createPgPool(options);
  }
  return sharedPool;
}

/**
 * Cleanly closes and resets the module-scoped singleton pool (required for CLI scripts & test teardown).
 */
export async function closePool(): Promise<void> {
  if (sharedPool) {
    const target = sharedPool;
    sharedPool = null;
    await target.close();
  }
}

/**
 * Helper for normalizing PostgreSQL DATE/TIMESTAMPTZ driver values to ISO strings or Date instances.
 */
export function toIsoDate(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  throw new TypeError(`Expected DATE value as Date or string, received ${typeof value}`);
}

export function toNullableIsoDate(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toIsoDate(value);
}

export function toDate(value: unknown): Date {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  throw new TypeError(`Expected TIMESTAMPTZ value as Date or ISO string, received ${typeof value}`);
}

export function toNullableDate(value: unknown): Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toDate(value);
}
