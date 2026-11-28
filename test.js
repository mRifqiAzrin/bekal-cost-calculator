// Run with: node test.js
const assert = require('node:assert')
const { MODELS, AWS } = require('./prices.js')
const { DEFAULTS, tiered, modelPrice, estimateTokens, aiCost, domainCost, awsCost, totalCost } = require('./calc.js')
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)
const item = (result, name) => result.items.find(i => i[0].startsWith(name))[1]

// Graduated tiers
close(tiered(0, AWS.egress.gb), 0)
close(tiered(20000, AWS.egress.gb), 10240 * 0.12 + 9760 * 0.085)

// AI: 1,000 requests, 1 call each, 1M input and 100k output on Sonnet 5.5
const s = { ...DEFAULTS, aiPerDay: 100, days: 10, callsPerRequest: 1, inputTokens: 1000, outputTokens: 100 }
const sonnet = MODELS['claude-sonnet-5-5']
close(aiCost(s, sonnet, sonnet.batch).total, 1 * 2 + 0.1 * 10)
close(aiCost({ ...s, batch: true }, sonnet, sonnet.batch).total, 1.5)
close(aiCost({ ...s, cachedPct: 50, writePct: 20 }, sonnet, sonnet.batch).total, 0.3 * 2 + 0.5 * 0.1 + 0.2 * 2.5 + 1)
// Cache shares can never exceed 100% of input
close(aiCost({ ...s, cachedPct: 80, writePct: 80 }, sonnet, sonnet.batch).total, 0.8 * 0.1 + 0.2 * 2.5 + 1)

// Long-context and dated prices
close(modelPrice('claude-haiku-5-5', 100000, '2026-11-28').input, 0.10)
close(modelPrice('claude-haiku-5-5', 100001, '2026-11-28').input, 0.50)
close(modelPrice('gemini-4-argon', 1000, '2026-11-30').output, 10)
close(modelPrice('gemini-4-argon', 1000, '2026-12-01').output, 20)

// AWS: free allowances cover a small serverless app's Lambda and CloudFront
const small = awsCost(DEFAULTS, 'serverless')
close(item(small, 'Lambda requests'), 0)
close(item(small, 'Lambda compute'), 0)
close(item(small, 'CloudFront data'), 0)
close(item(small, 'Cognito'), 0)
close(item(small, 'API Gateway'), 243000 * 1.25 / 1e6)
const paid = awsCost({ ...DEFAULTS, freeTier: false }, 'serverless')
close(item(paid, 'Cognito'), 200 * 0.015)
close(item(paid, 'Lambda compute'), 0.5 * (240000 * 0.3 + 3000 * 5) * 0.0000166667)

// EC2: minimum fleet, then growth with load
const ec2 = awsCost(DEFAULTS, 'ec2')
assert.strictEqual(ec2.instances, 2)
close(item(ec2, 'EC2 instances'), 2 * 730 * 0.0424)
close(item(ec2, 'Load balancer (hours)'), 730 * 0.0252)
assert.ok(awsCost({ ...DEFAULTS, users: 1e6 }, 'ec2').instances > 2)

// Token estimate
assert.strictEqual(estimateTokens('', 'gpt-6-luna'), 0)
assert.strictEqual(estimateTokens('a'.repeat(400), 'gpt-6-luna'), 100)
assert.strictEqual(estimateTokens('a'.repeat(400), 'claude-sonnet-5-5'), 130)
assert.strictEqual(estimateTokens('a'.repeat(400), 'claude-haiku-4-5'), 100)
assert.strictEqual(estimateTokens('血液', 'gpt-6-luna'), 2)

// Custom domain
close(domainCost(DEFAULTS).year, 16 + 0.50 * 12)
close(domainCost({ ...DEFAULTS, tld: 'my', dnsQueries: 1e6 }).year, 43 + 6 + 0.40 * 12)
close(domainCost({ ...DEFAULTS, zones: 30 }).zones, (25 * 0.50 + 5 * 0.10) * 12)
close(domainCost({ ...DEFAULTS, domain: false }).year, 0)
close(totalCost(DEFAULTS, 'ec2').total - totalCost({ ...DEFAULTS, domain: false }, 'ec2').total, 22 / 12)

// Every model and option gives a finite, non-negative total
for (const id of Object.keys(MODELS)) {
  const price = modelPrice(id, 5000, '2027-02-01')
  assert.ok(Object.values(price).every(v => Number.isFinite(v) && v >= 0), id)
}
for (const hosting of ['serverless', 'ec2']) {
  assert.ok(Number.isFinite(totalCost({ ...DEFAULTS, users: 0, aiPerDay: 0, days: 0 }, hosting).total))
}
console.log('All checks passed. Default scenario per month:',
  'serverless', totalCost(DEFAULTS, 'serverless').total.toFixed(2),
  '| EC2', totalCost(DEFAULTS, 'ec2').total.toFixed(2))
