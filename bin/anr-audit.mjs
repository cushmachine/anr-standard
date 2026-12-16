#!/usr/bin/env node
// anr-audit — Zero-dependency deterministic Agent-Native URL auditor CLI (MIT).
// Usage:
//   npx anr-audit https://stripe.com
//   npx anr-audit https://yoursite.com --offline
//   npx anr-audit https://yoursite.com --json
//   npx anr-audit https://yoursite.com --markdown
//   npx anr-audit https://yoursite.com --ci-min 75

import { runTier1Probes } from '../src/probes.js';

const ANR_API_BASE = process.env.ANR_API_BASE || 'https://agentnativeregistry.com';
const args = process.argv.slice(2);

if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
  console.log(`anr-audit — Deterministic Agent-Native URL Auditor (Agent Native Registry v2.1)

Usage:
  anr-audit <url> [options]

Options:
  --offline          Run pure local Tier-1 HTTP & Official MCP Registry probes only
  --json             Output machine-readable JSON
  --markdown         Output Markdown scorecard (great for PRs / issues / READMEs)
  --ci-min <0-100>   Exit with code 1 if score (or discovery %) is below threshold
  -h, --help         Show this help
`);
  process.exit(0);
}

const rawTarget = args.find((a) => !a.startsWith('-'));
if (!rawTarget) {
  console.error('Error: Please provide a URL (e.g. anr-audit https://stripe.com)');
  process.exit(2);
}

const offline = args.includes('--offline');
const asJson = args.includes('--json');
const asMarkdown = args.includes('--markdown');
const ciMinIdx = args.indexOf('--ci-min');
const ciMin = ciMinIdx >= 0 ? Number(args[ciMinIdx + 1]) : null;

const targetUrl = /^https?:\/\//i.test(rawTarget) ? rawTarget : `https://${rawTarget}`;
let parsed;
try {
  parsed = new URL(targetUrl);
} catch {
  console.error(`Error: Invalid URL "${rawTarget}"`);
  process.exit(2);
}

const hostname = parsed.hostname.replace(/^www\./, '');
const inferredName = hostname.split('.')[0];

let result;
if (!offline) {
  try {
    const res = await fetch(`${ANR_API_BASE}/api/audit?url=${encodeURIComponent(parsed.origin)}`, {
      headers: { 'User-Agent': 'anr-audit/2.1 (+https://agentnativeregistry.com)' },
    });
    if (res.ok) result = await res.json();
  } catch {
    // Fall back silently to local deterministic probes
  }
}

if (!result) {
  const probes = await runTier1Probes({ name: inferredName, url: parsed.origin });
  const ids = ['has_llms_txt', 'has_openapi_spec', 'has_mcp_server', 'docs_public', 'has_changelog', 'has_status_page'];
  const checks = ids.map((id) => ({
    check_id: id,
    live_probe: probes.checks?.[id] === true,
    passed: probes.checks?.[id] === true,
    evidence_url: probes.evidence?.[id] || null,
  }));
  const passed = checks.filter((c) => c.passed).length;
  result = {
    url: parsed.origin,
    hostname,
    in_registry: false,
    registry_tool: null,
    tier1_probe_summary: {
      live_passed: passed,
      combined_passed: passed,
      total: ids.length,
      discovery_readiness_pct: Math.round((passed / ids.length) * 100),
      hints: probes.hints || {},
    },
    checks,
    top_fixes: checks.filter((c) => !c.passed).map((c) => ({ check_id: c.check_id, label: c.check_id, section: 'Discovery' })),
    audited_at: new Date().toISOString(),
  };
}

const effectiveScore = result.registry_tool?.agent_native_score ?? result.tier1_probe_summary.discovery_readiness_pct;

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else if (asMarkdown) {
  const reg = result.registry_tool;
  const lines = [
    `## Agent-Native Audit: ${reg ? reg.name : result.hostname}`,
    '',
    reg
      ? `**Agent Native Score:** \`${reg.agent_native_score}/100\` · [![ANR Score](${reg.badge_url})](${reg.tool_page_url})`
      : `**Tier-1 Discovery Readiness:** \`${result.tier1_probe_summary.combined_passed}/${result.tier1_probe_summary.total}\` (${result.tier1_probe_summary.discovery_readiness_pct}%)`,
    '',
    '| Check | Status | Evidence |',
    '| --- | --- | --- |',
    ...result.checks.map((c) => `| \`${c.check_id}\` | ${c.passed ? '✅ PASS' : '❌ MISS'} | ${c.evidence_url || '—'} |`),
    '',
    'Audited with [`anr-audit`](https://github.com/cushmachine/anr-standard) · [Agent Native Registry](https://agentnativeregistry.com)',
  ];
  console.log(lines.join('\n'));
} else {
  const reg = result.registry_tool;
  const green = (s) => `\x1b[32m${s}\x1b[0m`;
  const red = (s) => `\x1b[31m${s}\x1b[0m`;
  const cyan = (s) => `\x1b[36m${s}\x1b[0m`;
  const dim = (s) => `\x1b[90m${s}\x1b[0m`;
  const bold = (s) => `\x1b[1m${s}\x1b[0m`;

  console.log('');
  console.log(bold(`Agent-Native Audit · ${reg ? reg.name : result.hostname}`) + dim(` (${result.url})`));
  if (reg) {
    console.log(
      `Registry Score: ${bold(reg.agent_native_score >= 80 ? green(`${reg.agent_native_score}/100`) : `${reg.agent_native_score}/100`)}  ` +
        dim(`domain=${reg.domain}  mcp=${reg.has_mcp_server ? reg.mcp_server_url || 'yes' : 'no'}`),
    );
    console.log(dim(`Live Page: ${reg.tool_page_url}`));
  } else {
    console.log(
      `Tier-1 Discovery: ${bold(`${result.tier1_probe_summary.combined_passed}/${result.tier1_probe_summary.total}`)} ` +
        `(${result.tier1_probe_summary.discovery_readiness_pct}%)` +
        dim('  [not yet in ANR full index]'),
    );
  }
  console.log('');
  for (const c of result.checks) {
    const icon = c.passed ? green('✓') : red('✗');
    const ev = c.evidence_url ? dim(`  ${c.evidence_url}`) : '';
    console.log(`  ${icon} ${c.check_id.padEnd(20)}${ev}`);
  }
  if (result.top_fixes?.length) {
    console.log('');
    console.log(cyan('Top Fixes:'));
    for (const f of result.top_fixes.slice(0, 4)) {
      console.log(`  - ${bold(f.label)}${f.fix_hint ? dim(` — ${f.fix_hint}`) : ''}`);
    }
  }
  if (reg) {
    console.log('');
    console.log(dim('README Badge:'));
    console.log(`  [![ANR Score](${reg.badge_url})](${reg.tool_page_url})`);
  }
  console.log('');
}

if (ciMin !== null && !Number.isNaN(ciMin) && effectiveScore < ciMin) {
  console.error(`CI check failed: score ${effectiveScore} < required minimum ${ciMin}`);
  process.exit(1);
}
