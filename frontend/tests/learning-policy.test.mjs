import assert from 'node:assert/strict';
import test from 'node:test';
import { learningRoute } from '../src/lib/learning-policy.ts';

test('allows only reading recommendations for a UUID subject through the BFF', () => {
  const path = 'subjects/550e8400-e29b-41d4-a716-446655440000/learning/recommendations';
  assert.equal(learningRoute('GET', path), true);
  for (const denied of [path + '/', path + '/student', path.replace(/550e[^/]+/, 'invalid'),
    'internal/v1/learning/analyses']) {
    assert.equal(learningRoute('GET', denied), false);
  }
  for (const method of ['POST', 'PATCH', 'DELETE']) assert.equal(learningRoute(method, path), false);
});
