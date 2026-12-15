import { Pool, type PoolConfig } from 'pg';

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
  close(): Promise<void>;
}

export interface CreatePoolOptions {
  readonly connectionString?: string | undefined;
  readonly max?: number | undefined;
  readonly idleTimeoutMillis?: number | undefined;
  readonly connectionTimeoutMillis?: number | undefined;
  readonly ssl?: PoolConfig['ssl'] | undefined;
  readonly applicationName?: string | undefined;
}

/**
 * Lazily creates a PostgreSQL connection pool reading DATABASE_URL at call time.
 * Safe to import in environments without DATABASE_URL configured (never throws on import).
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
    max: options.max ?? (isServerless ? 3 : 10),
    idleTimeoutMillis: options.idleTimeoutMillis ?? (isServerless ? 10_000 : 30_000),
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
    application_name: options.applicationName ?? 'tripbuilder-port',
  };

  if (options.ssl !== undefined) {
    config.ssl = options.ssl;
  }

  const pool = new Pool(config);

  return {
    async query<R extends QueryResultRow = QueryResultRow>(
      text: string,
      params?: readonly unknown[],
    ): Promise<QueryResult<R>> {
      const result =
        params !== undefined
          ? await pool.query<R>(text, [...params])
          : await pool.query<R>(text);
      return {
        rows: result.rows,
        rowCount: result.rowCount,
      };
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

/**
 * Lazily creates a direct (unpooled) connection for SQL schema migrations.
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
    applicationName: options.applicationName ?? 'tripbuilder-migrations',
  });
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
