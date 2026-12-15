import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  decodePlanCode,
  encodePlanCode,
  PLAN_CODE_PREFIX,
  PLAN_CODE_SCHEMA_VERSION,
  type PlanCodePayload,
} from '../index.js';

describe('@tripbuilder/solver — plan-code lossless round-trip', () => {
  it('encodes and decodes a full plan payload losslessly (including Unicode, day trips, and elicitation)', () => {
    const original: PlanCodePayload = {
      v: PLAN_CODE_SCHEMA_VERSION,
      startDate: '2027-03-31',
      totalNights: 21,
      stops: [
        { cityId: 'beijing', nights: 4, isAnchor: true },
        { cityId: 'xian', nights: 3, isAnchor: false },
        { cityId: 'chengdu', nights: 4, isAnchor: false, dayTripIds: ['leshan'] },
        { cityId: 'chongqing', nights: 4, isAnchor: false },
        { cityId: 'zhangjiajie', nights: 3, isAnchor: false },
        { cityId: 'hong_kong', nights: 3, isAnchor: true, dayTripIds: ['lantau'] },
      ],
      pace: 'balanced',
      elicitation: {
        moneyVsCity: 'balanced',
        pace: 'balanced',
        smallTownVsBigCity: 'big_city_depth',
        transitDrain: 'high',
        classicVsSurprise: 'classic',
      },
      selectedCredits: ['edit-credit-1', 'edit-credit-2'],
      notes: "Xi'an + São Paulo style check — 春节 🏮",
    };

    const code = encodePlanCode(original);
    assert.ok(code.startsWith(PLAN_CODE_PREFIX));
    assert.match(code, /^TB1\.[A-Za-z0-9_-]+$/);

    // Deterministic encoding
    assert.equal(encodePlanCode(original), code);

    const decoded = decodePlanCode(code);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.deepEqual(decoded.payload, original);
    }
  });

  it('handles minimal payloads cleanly without optional keys', () => {
    const minimal: PlanCodePayload = {
      v: 1,
      startDate: '2027-06-08',
      totalNights: 14,
      stops: [
        { cityId: 'lisbon', nights: 7, isAnchor: true },
        { cityId: 'athens', nights: 7, isAnchor: true },
      ],
    };

    const code = encodePlanCode(minimal);
    const decoded = decodePlanCode(code);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.deepEqual(decoded.payload, minimal);
    }
  });

  it('rejects malformed prefixes, corrupt base64url, unsupported versions, and invalid night sums', () => {
    const badPrefix = decodePlanCode('BAD.abc123');
    assert.equal(badPrefix.ok, false);
    if (!badPrefix.ok) {
      assert.equal(badPrefix.code, 'invalid_prefix');
    }

    const badB64 = decodePlanCode('TB1.!!!invalid!!!');
    assert.equal(badB64.ok, false);
    if (!badB64.ok) {
      assert.equal(badB64.code, 'invalid_base64url');
    }

    // Encode mismatch on encodePlanCode throws RangeError
    assert.throws(
      () =>
        encodePlanCode({
          v: 1,
          startDate: '2027-06-08',
          totalNights: 14,
          stops: [{ cityId: 'lisbon', nights: 10, isAnchor: true }],
        }),
      RangeError
    );

    // Duplicate stop rejected on encode
    assert.throws(
      () =>
        encodePlanCode({
          v: 1,
          startDate: '2027-06-08',
          totalNights: 8,
          stops: [
            { cityId: 'lisbon', nights: 4, isAnchor: true },
            { cityId: 'lisbon', nights: 4, isAnchor: true },
          ],
        }),
      RangeError
    );

    // Unsupported schema version (v: 2) encoded directly as URL-safe base64 of '{"v":2}' -> 'eyJ2IjoyfQ'
    const badVersion = decodePlanCode('TB1.eyJ2IjoyfQ');
    assert.equal(badVersion.ok, false);
    if (!badVersion.ok) {
      assert.equal(badVersion.code, 'unsupported_version');
    }
  });
});
