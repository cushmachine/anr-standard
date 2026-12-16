import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractCleanHrefs,
  extractDomainParts,
  isOfficialRegistryMatch,
  isValidLlmsTxt,
  isValidOpenApi,
} from '../src/probes.js';
import { computePublicScores, getPublicCheckIds } from '../src/rubrics.js';

test('software_api rubric has 19 public checks and scales 0-100', () => {
  const ids = getPublicCheckIds('software_api');
  assert.equal(ids.length, 19);
  const full = computePublicScores(Object.fromEntries(ids.map((k) => [k, true])), 'software_api');
  assert.equal(full.score, 100);
  const empty = computePublicScores({}, 'software_api');
  assert.equal(empty.score, 0);
});

test('physical_commerce rubric has 16 public checks and scales 0-100', () => {
  const ids = getPublicCheckIds('physical_commerce');
  assert.equal(ids.length, 16);
  const half = computePublicScores(Object.fromEntries(ids.slice(0, 8).map((k) => [k, true])), 'physical_commerce');
  assert.equal(half.score, 50);
});

test('Official MCP Registry matcher enforces exact domain ownership', () => {
  assert.equal(isOfficialRegistryMatch({ name: 'com.stripe/mcp', remotes: [] }, extractDomainParts('https://stripe.com')), true);
  assert.equal(isOfficialRegistryMatch({ name: 'com.collinearity/mcp', remotes: [] }, extractDomainParts('https://linear.app')), false);
  assert.equal(isOfficialRegistryMatch({ name: 'be.crescendo-magazine/pauline', remotes: [] }, extractDomainParts('https://uline.com')), false);
});

test('validators reject HTML error pages and static assets', () => {
  assert.equal(isValidLlmsTxt({ ok: true, contentType: 'text/html', body: '<!DOCTYPE html><html>404</html>' }), false);
  assert.equal(
    isValidLlmsTxt({
      ok: true,
      contentType: 'text/plain',
      body: '# Example Docs\n\n> Concise markdown overview of endpoints and authentication for AI agents.\n\n- [API Reference](https://example.com/docs/api)\n',
    }),
    true,
  );
  assert.equal(
    isValidOpenApi({ ok: true, contentType: 'application/json', body: '{"openapi":"3.1.0","paths":{}}' }),
    true,
  );
  const hrefs = extractCleanHrefs('<a href="/docs">Docs</a><link href="/releases/app.css">', 'https://example.com');
  assert.deepEqual(hrefs, ['https://example.com/docs']);
});
