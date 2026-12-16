// Upgraded Tier-1 deterministic HTTP & Official MCP Registry probes (free, zero LLM tokens).
// Fixes all 3 benchmark false-positive classes:
//   1. Exact apex-domain / reverse-DNS matching on Official MCP Registry (no substring collisions)
//   2. Pricing URL returned as a hint only (never asserts pricing_public=true on HTTP 200 "Contact Sales")
//   3. Excludes static asset URLs (.css, .js, images, fonts) from nav/footer link discovery

const USER_AGENT = 'AgentNativeRegistry/2.0 (https://agentnativeregistry.com; score verification)';
const STATIC_ASSET_RE = /\.(css|js|mjs|map|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|pdf|xml|json)(\?|#|$)/i;

// Common multi-label TLDs for apex domain extraction
const MULTI_TLDS = new Set(['co.uk', 'org.uk', 'com.au', 'co.jp', 'co.nz', 'com.br', 'co.in']);

export function extractDomainParts(urlStr) {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\./, '').toLowerCase();
    const parts = host.split('.');
    if (parts.length <= 2) return { host, apex: host, reversedApex: parts.slice().reverse().join('.') };
    const lastTwo = parts.slice(-2).join('.');
    const apex = MULTI_TLDS.has(lastTwo) && parts.length >= 3 ? parts.slice(-3).join('.') : lastTwo;
    const reversedApex = apex.split('.').reverse().join('.');
    return { host, apex, reversedApex };
  } catch {
    return { host: '', apex: '', reversedApex: '' };
  }
}

export function extractCleanHrefs(html, baseUrl) {
  const raw = [...(html || '').matchAll(/href=["'](https?:\/\/[^"'\s]+|\/[^"'\s]*)["']/gi)].map((m) => m[1]);
  const out = [];
  const seen = new Set();
  for (const h of raw) {
    if (STATIC_ASSET_RE.test(h)) continue;
    try {
      const resolved = new URL(h, baseUrl).toString();
      if (!seen.has(resolved)) {
        seen.add(resolved);
        out.push(resolved);
      }
    } catch {}
  }
  return out;
}

/**
 * Strictly match an Official MCP Registry entry to the target domain.
 * Prevents false positives like "uline" -> "pauline.*" or "branch" -> "textbranch.com".
 */
export function isOfficialRegistryMatch(entry, { host, apex, reversedApex }) {
  const s = entry?.server || entry || {};
  const sName = (s.name || '').toLowerCase();
  const urls = [];
  if (s.websiteUrl) urls.push(s.websiteUrl);
  if (s.repository?.url) urls.push(s.repository.url);
  for (const r of s.remotes || []) {
    if (r?.url) urls.push(r.url);
  }

  // 1. Reversed-DNS namespace match (e.g. "com.stripe/...", "app.linear/...", "com.supabase/...")
  if (reversedApex && (sName.startsWith(`${reversedApex}/`) || sName.startsWith(`${reversedApex}.`))) {
    return true;
  }

  // 2. Exact host or subdomain match on any remote/website URL
  for (const u of urls) {
    try {
      const uHost = new URL(u).hostname.replace(/^www\./, '').toLowerCase();
      if (uHost === host || uHost === apex || uHost.endsWith(`.${apex}`)) {
        return true;
      }
    } catch {}
  }

  return false;
}

export async function probeUrl(url, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/json,text/plain,*/*' },
      signal: controller.signal,
      redirect: 'follow',
    });
    const contentType = res.headers.get('content-type') || '';
    const buf = await res.arrayBuffer();
    const body = new TextDecoder().decode(buf.slice(0, 60_000));
    return { ok: res.ok, status: res.status, finalUrl: res.url, contentType, body };
  } catch (e) {
    return { ok: false, status: 0, finalUrl: url, contentType: '', body: '', error: e.message };
  } finally {
    clearTimeout(timer);
  }
}

export function isValidLlmsTxt(res) {
  if (!res?.ok) return false;
  if ((res.contentType || '').includes('html')) return false;
  const trimmed = (res.body || '').trim();
  if (trimmed.length < 40) return false;
  if (/^<!doctype|^<html/i.test(trimmed)) return false;
  return trimmed.includes('#') || trimmed.includes('http');
}

export function isValidOpenApi(res) {
  if (!res?.ok) return false;
  if ((res.contentType || '').includes('html')) return false;
  try {
    const j = JSON.parse(res.body);
    return Boolean(j.openapi || j.swagger || j.paths);
  } catch {
    return /^(openapi|swagger)\s*:/m.test(res.body || '');
  }
}

export function isRealHtmlPage(res) {
  if (!res?.ok) return false;
  if ((res.body || '').length < 200) return false;
  const titleMatch = res.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] || '').toLowerCase();
  if (title.includes('404') || title.includes('not found') || title.includes('just a moment')) return false;
  return true;
}

async function checkOfficialMcpRegistry(name, domainParts) {
  const queries = [domainParts.apex.split('.')[0], (name || '').split(/\s+/)[0].toLowerCase()].filter(
    (q) => q && q.length >= 2,
  );
  for (const q of [...new Set(queries)]) {
    const res = await probeUrl(
      `https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(q)}&limit=20`,
      6000,
    );
    if (!res.ok) continue;
    try {
      const json = JSON.parse(res.body);
      const match = (json.servers || []).find((entry) => isOfficialRegistryMatch(entry, domainParts));
      if (match) {
        const s = match.server || match;
        return {
          found: true,
          name: s.name,
          url: s.remotes?.[0]?.url || s.repository?.url || 'https://registry.modelcontextprotocol.io',
        };
      }
    } catch {}
  }
  return { found: false };
}

/**
 * Run deterministic Tier-1 HTTP & Official MCP Registry probes.
 * Returns:
 * - `checks`: strictly verified deterministic booleans (safe to assert over LLM nulls)
 * - `evidence`: direct verified URL per check
 * - `hints`: discovered URLs (e.g. pricing_url) passed to Parallel for semantic reading
 */
export async function runTier1Probes(tool) {
  const t0 = Date.now();
  const base = (tool.url || '').replace(/\/$/, '');
  if (!base) {
    return { ms: 0, homepageStatus: 0, botBlocked: false, checks: {}, evidence: {}, hints: {} };
  }

  const domainParts = extractDomainParts(base);
  const { host, apex } = domainParts;
  const homepage = await probeUrl(base);
  const html = homepage.body || '';
  const hrefs = extractCleanHrefs(html, base);

  const findHref = (re) => hrefs.find((x) => re.test(x)) || null;
  const discoveredDocs = findHref(/(docs\.|developers\.|developer\.|\/docs(\/|$)|\/developers(\/|$)|\/api(\/|$))/i);
  const discoveredPricing = findHref(/\/pricing(\/|$|\?)/i);
  const discoveredStatus = findHref(/(status\.|\/status(\/|$))/i);
  const discoveredChangelog = findHref(/\/(changelog|releases|release-notes)(\/|$)/i);

  const isCommerce = tool.offering_type === 'physical_commerce';

  const [
    llmsRoot,
    llmsDocs,
    mcpWellKnown,
    mcpSub,
    docsSub,
    devSub,
    docsPath,
    statusSub,
    changelogPath,
    changelogDocs,
    openapiRoot,
    openapiDocs,
    sitemapRoot,
    shopifyProducts,
    ucpMcp,
    mcpReg,
  ] = await Promise.all([
    probeUrl(`${base}/llms.txt`),
    probeUrl(`https://docs.${host}/llms.txt`),
    probeUrl(`${base}/.well-known/mcp.json`),
    probeUrl(`https://mcp.${apex}`),
    probeUrl(`https://docs.${apex}`),
    probeUrl(`https://developers.${apex}`),
    discoveredDocs ? probeUrl(discoveredDocs) : probeUrl(`${base}/docs`),
    discoveredStatus ? probeUrl(discoveredStatus) : probeUrl(`https://status.${apex}`),
    discoveredChangelog ? probeUrl(discoveredChangelog) : probeUrl(`${base}/changelog`),
    probeUrl(`https://docs.${apex}/changelog`),
    probeUrl(`${base}/openapi.json`),
    probeUrl(`https://docs.${apex}/openapi.json`),
    probeUrl(`${base}/sitemap.xml`),
    isCommerce ? probeUrl(`${base}/products.json?limit=1`) : Promise.resolve({ ok: false }),
    isCommerce ? probeUrl(`${base}/api/ucp/mcp`) : Promise.resolve({ ok: false }),
    checkOfficialMcpRegistry(tool.name, domainParts),
  ]);

  const checks = {};
  const evidence = {};
  const hints = {};

  if (discoveredPricing) hints.pricing_url = discoveredPricing;
  else hints.pricing_url = `${base}/pricing`;

  if (isValidLlmsTxt(llmsRoot)) {
    checks.has_llms_txt = true;
    evidence.has_llms_txt = llmsRoot.finalUrl;
  } else if (isValidLlmsTxt(llmsDocs)) {
    checks.has_llms_txt = true;
    evidence.has_llms_txt = llmsDocs.finalUrl;
  }

  if (mcpReg.found) {
    checks.mcp_in_registry = true;
    checks.has_mcp_server = true;
    evidence.mcp_in_registry = mcpReg.url;
    evidence.has_mcp_server = mcpReg.url;
  }
  if (mcpWellKnown.ok && (mcpWellKnown.contentType || '').includes('json')) {
    checks.has_mcp_server = true;
    evidence.has_mcp_server = mcpWellKnown.finalUrl;
  } else if (mcpSub.status > 0 && mcpSub.status < 500 && !mcpSub.error) {
    checks.has_mcp_server = true;
    evidence.has_mcp_server = mcpSub.finalUrl;
  }

  if (!isCommerce) {
    const docsHit = [docsSub, devSub, docsPath].find(isRealHtmlPage);
    if (docsHit) {
      checks.docs_public = true;
      evidence.docs_public = docsHit.finalUrl;
    }
    if (isRealHtmlPage(statusSub)) {
      checks.has_status_page = true;
      evidence.has_status_page = statusSub.finalUrl;
    }
    const changelogHit = [changelogPath, changelogDocs].find(isRealHtmlPage);
    if (changelogHit) {
      checks.has_changelog = true;
      evidence.has_changelog = changelogHit.finalUrl;
    }
    const openapiHit = [openapiRoot, openapiDocs].find(isValidOpenApi);
    if (openapiHit) {
      checks.has_openapi_spec = true;
      evidence.has_openapi_spec = openapiHit.finalUrl;
    }
  } else {
    if (sitemapRoot.ok && (sitemapRoot.body.includes('<urlset') || sitemapRoot.body.includes('<sitemapindex'))) {
      checks.has_sitemap_or_feed = true;
      evidence.has_sitemap_or_feed = sitemapRoot.finalUrl;
    }
    if (shopifyProducts.ok && (shopifyProducts.contentType || '').includes('json') && shopifyProducts.body.includes('"products"')) {
      checks.has_sitemap_or_feed = true;
      checks.supports_agent_protocol = true;
      evidence.supports_agent_protocol = shopifyProducts.finalUrl;
    }
    if (ucpMcp.status > 0 && ucpMcp.status < 500 && ucpMcp.status !== 404) {
      checks.supports_agent_protocol = true;
      checks.has_mcp_server = true;
      evidence.supports_agent_protocol = ucpMcp.finalUrl;
      evidence.has_mcp_server = ucpMcp.finalUrl;
    }
    if (checks.has_llms_txt) {
      checks.has_llms_txt_or_agent_docs = true;
      evidence.has_llms_txt_or_agent_docs = evidence.has_llms_txt;
    }
  }

  const botBlocked = homepage.status === 403 || /just a moment|cf-challenge|captcha/i.test(html.slice(0, 4000));

  return {
    ms: Date.now() - t0,
    homepageStatus: homepage.status,
    botBlocked,
    checks,
    evidence,
    hints,
  };
}
