import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_ELICITATION_ANSWERS,
  ELICITATION_QUESTIONS,
  elicitUtilityConfig,
  TUNED_UTILITY_CONFIG,
  type ElicitationAnswers,
} from '../index.js';

describe('@tripbuilder/solver — plain-English elicitation', () => {
  it('defines all 5 plain-English questions without exposing raw model coefficients', () => {
    assert.equal(ELICITATION_QUESTIONS.length, 5);
    const rawTokens = ['lambda', 'varietyB2', 'tauScale', 'hopPenalty', 'routePrior'];
    for (const q of ELICITATION_QUESTIONS) {
      for (const tok of rawTokens) {
        assert.equal(
          q.prompt.toLowerCase().includes(tok.toLowerCase()),
          false,
          `Prompt leaked internal token "${tok}"`
        );
      }
    }
  });

  it('reproduces tuned defaults for balanced answers and NEVER mutates tauScale under any combination', () => {
    const balanced = elicitUtilityConfig(DEFAULT_ELICITATION_ANSWERS, TUNED_UTILITY_CONFIG);
    assert.deepEqual(balanced.config, TUNED_UTILITY_CONFIG);

    const moneyChoices: ElicitationAnswers['moneyVsCity'][] = ['save_money', 'balanced', 'add_city'];
    const paceChoices: ElicitationAnswers['pace'][] = ['slow', 'balanced', 'fast'];
    const townChoices: ElicitationAnswers['smallTownVsBigCity'][] = [
      'big_city_depth',
      'balanced',
      'more_small_towns',
    ];
    const drainChoices: ElicitationAnswers['transitDrain'][] = ['low', 'moderate', 'high'];
    const classicChoices: ElicitationAnswers['classicVsSurprise'][] = [
      'classic',
      'balanced',
      'off_beaten_path',
    ];

    for (const moneyVsCity of moneyChoices) {
      for (const pace of paceChoices) {
        for (const smallTownVsBigCity of townChoices) {
          for (const transitDrain of drainChoices) {
            for (const classicVsSurprise of classicChoices) {
              const res = elicitUtilityConfig(
                { moneyVsCity, pace, smallTownVsBigCity, transitDrain, classicVsSurprise },
                TUNED_UTILITY_CONFIG
              );
              // Hard invariant: tauScale is NEVER mutated
              assert.equal(res.config.tauScale, TUNED_UTILITY_CONFIG.tauScale);
              assert.ok(res.summary.length > 0);
            }
          }
        }
      }
    }
  });

  it('moves each elicited direction monotonically in the intended direction', () => {
    const save = elicitUtilityConfig({
      ...DEFAULT_ELICITATION_ANSWERS,
      moneyVsCity: 'save_money',
    });
    const add = elicitUtilityConfig({
      ...DEFAULT_ELICITATION_ANSWERS,
      moneyVsCity: 'add_city',
    });
    assert.ok(save.config.lambdaUsdPerUtil < TUNED_UTILITY_CONFIG.lambdaUsdPerUtil);
    assert.ok(add.config.lambdaUsdPerUtil > TUNED_UTILITY_CONFIG.lambdaUsdPerUtil);

    const bigCity = elicitUtilityConfig({
      ...DEFAULT_ELICITATION_ANSWERS,
      smallTownVsBigCity: 'big_city_depth',
    });
    const smallTown = elicitUtilityConfig({
      ...DEFAULT_ELICITATION_ANSWERS,
      smallTownVsBigCity: 'more_small_towns',
    });
    assert.ok(bigCity.config.anchorDepthWeight > smallTown.config.anchorDepthWeight);
    assert.ok(smallTown.config.varietyB2 > bigCity.config.varietyB2);

    const lowDrain = elicitUtilityConfig({
      ...DEFAULT_ELICITATION_ANSWERS,
      transitDrain: 'low',
    });
    const highDrain = elicitUtilityConfig({
      ...DEFAULT_ELICITATION_ANSWERS,
      transitDrain: 'high',
    });
    assert.ok(highDrain.config.hopPenaltyUsd > lowDrain.config.hopPenaltyUsd);
    assert.ok(highDrain.config.frictionUsdPerHour > lowDrain.config.frictionUsdPerHour);

    const classic = elicitUtilityConfig({
      ...DEFAULT_ELICITATION_ANSWERS,
      classicVsSurprise: 'classic',
    });
    const surprise = elicitUtilityConfig({
      ...DEFAULT_ELICITATION_ANSWERS,
      classicVsSurprise: 'off_beaten_path',
    });
    assert.ok(classic.config.routePriorWeight > surprise.config.routePriorWeight);
  });
});
