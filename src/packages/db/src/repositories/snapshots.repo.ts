import { toDate, type QueryExecutor, type QueryResultRow } from '../pool.js';
import type {
  CreateSnapshotInput,
  JsonObject,
  JsonValue,
  SnapshotTemplate,
  TripSnapshotRow,
} from '../types.js';

/**
 * Keys that MUST NEVER appear in shareable snapshots (dev-only verification panels,
 * calibration diagnostics, or personal account / credential fields).
 */
const FORBIDDEN_SHAREABLE_KEYS = new Set<string>([
  'devverify',
  'dev_verify',
  'verificationpanel',
  'verification_panel',
  'bookabilityaudit',
  'bookability_audit',
  'expertcorpus',
  'expert_corpus',
  'internaldebug',
  'internal_debug',
  'personalbalances',
  'personal_balances',
  'accountnumbers',
  'account_numbers',
  'cardnumbers',
  'card_numbers',
  'credentials',
  'apikeys',
  'api_keys',
  'missioncontrol',
  'mission_control',
]);

function isForbiddenShareableKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
  return FORBIDDEN_SHAREABLE_KEYS.has(normalized);
}

function stripJsonValue(value: JsonValue): JsonValue {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return (value as readonly JsonValue[]).map((item) => stripJsonValue(item));
  }
  const obj = value as JsonObject;
  const cleaned: Record<string, JsonValue> = {};
  for (const [key, nested] of Object.entries(obj)) {
    if (isForbiddenShareableKey(key)) {
      continue;
    }
    cleaned[key] = stripJsonValue(nested);
  }
  return cleaned;
}

/**
 * Recursively strips dev-only verification panels and private account keys from a JSON object
 * before persisting a shareable snapshot.
 */
export function sanitizeShareableJson(input: JsonObject): JsonObject {
  const result = stripJsonValue(input);
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    return {};
  }
  return result as JsonObject;
}

interface RawSnapshotRow extends QueryResultRow {
  id: string;
  slug: string;
  title: string;
  template: SnapshotTemplate;
  is_shareable: boolean;
  spec_json: JsonObject;
  solution_json: JsonObject;
  bookable_total_cents: number | null;
  is_partial_total: boolean;
  truth_summary: JsonObject;
  exported_html: string | null;
  created_at: Date | string;
}

function mapSnapshotRow(row: RawSnapshotRow): TripSnapshotRow {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    template: row.template,
    isShareable: Boolean(row.is_shareable),
    specJson: row.spec_json ?? {},
    solutionJson: row.solution_json ?? {},
    bookableTotalCents:
      row.bookable_total_cents === null ? null : Number(row.bookable_total_cents),
    isPartialTotal: Boolean(row.is_partial_total),
    truthSummary: row.truth_summary ?? {},
    exportedHtml: row.exported_html,
    createdAt: toDate(row.created_at),
  };
}

const SNAPSHOT_SELECT_COLUMNS = `
  id,
  slug,
  title,
  template,
  is_shareable,
  spec_json,
  solution_json,
  bookable_total_cents,
  is_partial_total,
  truth_summary,
  exported_html,
  created_at
`;

export class SnapshotsRepository {
  readonly #db: QueryExecutor;

  constructor(db: QueryExecutor) {
    this.#db = db;
  }

  /**
   * Persists a trip snapshot. When isShareable === true, strips all dev-only
   * verification & private keys and rejects any payload claiming estimates are
   * mixed into bookableTotalCents.
   */
  async createSnapshot(input: CreateSnapshotInput): Promise<TripSnapshotRow> {
    if (
      input.isShareable &&
      input.truthSummary['estimatesExcludedFromTotals'] === false
    ) {
      throw new Error(
        'Truth discipline violation: shareable snapshots must exclude estimate dollars from bookable totals.',
      );
    }

    const specJson = input.isShareable
      ? sanitizeShareableJson(input.specJson)
      : input.specJson;
    const solutionJson = input.isShareable
      ? sanitizeShareableJson(input.solutionJson)
      : input.solutionJson;
    const truthSummary = input.isShareable
      ? sanitizeShareableJson(input.truthSummary)
      : input.truthSummary;

    const result = await this.#db.query<RawSnapshotRow>(
      `INSERT INTO trip_snapshots (
         slug,
         title,
         template,
         is_shareable,
         spec_json,
         solution_json,
         bookable_total_cents,
         is_partial_total,
         truth_summary,
         exported_html
       ) VALUES (
         $1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9::jsonb, $10
       )
       RETURNING ${SNAPSHOT_SELECT_COLUMNS}`,
      [
        input.slug,
        input.title,
        input.template,
        input.isShareable,
        JSON.stringify(specJson),
        JSON.stringify(solutionJson),
        input.bookableTotalCents ?? null,
        input.isPartialTotal ?? false,
        JSON.stringify(truthSummary),
        input.exportedHtml ?? null,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error(`Insert trip_snapshot failed to return row for slug=${input.slug}`);
    }
    return mapSnapshotRow(row);
  }

  async findBySlug(
    slug: string,
    options: { readonly allowUnshareable?: boolean | undefined } = {},
  ): Promise<TripSnapshotRow | null> {
    const sql = options.allowUnshareable
      ? `SELECT ${SNAPSHOT_SELECT_COLUMNS}
         FROM trip_snapshots
         WHERE slug = $1`
      : `SELECT ${SNAPSHOT_SELECT_COLUMNS}
         FROM trip_snapshots
         WHERE slug = $1 AND is_shareable = TRUE`;

    const result = await this.#db.query<RawSnapshotRow>(sql, [slug]);
    const row = result.rows[0];
    return row ? mapSnapshotRow(row) : null;
  }

  async listRecent(
    options: { readonly onlyShareable?: boolean | undefined; readonly limit?: number | undefined } = {},
  ): Promise<TripSnapshotRow[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(options.limit ?? 50)));
    const sql = options.onlyShareable
      ? `SELECT ${SNAPSHOT_SELECT_COLUMNS}
         FROM trip_snapshots
         WHERE is_shareable = TRUE
         ORDER BY created_at DESC
         LIMIT $1`
      : `SELECT ${SNAPSHOT_SELECT_COLUMNS}
         FROM trip_snapshots
         ORDER BY created_at DESC
         LIMIT $1`;

    const result = await this.#db.query<RawSnapshotRow>(sql, [safeLimit]);
    return result.rows.map(mapSnapshotRow);
  }
}
