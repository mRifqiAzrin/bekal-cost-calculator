// Pure cost arithmetic. No page access, so it can be tested with Node.
(function (root) {
  const P = typeof module !== 'undefined' ? require('./prices.js') : root.PRICES
  const { MODELS, AWS } = P
  const HOURS_PER_MONTH = 730

  // Defaults describe BEKAL. They are assumptions, not measurements.
  const DEFAULTS = {
    users: 200, days: 30,
    model: 'openai/gpt-oss-120b', aiPerDay: 100, callsPerRequest: 2,
    inputTokens: 5000, outputTokens: 400, cachedPct: 0, writePct: 0, batch: false,
    priceInput: 0.15, priceCached: 0.15, priceWrite: 0.15, priceOutput: 0.60,
    hosting: 'serverless', freeTier: true,
    apiPerUser: 40, responseKb: 50, pageLoads: 2, pageMb: 3.5, filesPerPage: 8,
    s3Gb: 1, dbGb: 1, dbReads: 2, dbWrites: 4, s3GetPct: 10, uploads: 500,
    lambdaArch: 'x86', memoryMb: 512, dataMs: 300, aiSeconds: 5, gateway: 'http',
    instance: 't4g.medium', minInstances: 2, rpsPerInstance: 50, peakFactor: 10,
    ebsGb: 30, alb: true, lcu: 1, ipv4: 2,
    cognitoTier: 'essentials', otherUsd: 0,
    domain: true, tld: 'com', zones: 1, dnsQueries: 0,
  }

  // Graduated tiers: each unit is charged at the rate of the band it falls in.
  function tiered(quantity, tiers) {
    let cost = 0, floor = 0
    for (const [ceiling, price] of tiers) {
      if (quantity <= floor) break
      cost += (Math.min(quantity, ceiling) - floor) * price
      floor = ceiling
    }
    return cost
  }

  const less = (quantity, allowance) => Math.max(0, quantity - allowance)

  // List price of a model for a given call size on a given date (YYYY-MM-DD).
  function modelPrice(id, inputTokens, today) {
    const m = MODELS[id]
    let price = m
    if (m.change && today >= m.change.from) price = m.change
    if (m.long && inputTokens > m.long.above) price = m.long
    return { input: price.input, cached: price.cached, write: price.write, output: price.output }
  }

  // Rough token count: about 4 characters per token for Latin text, and about
  // one per character for Chinese, Japanese and Korean. Anthropic states that
  // Claude 4.7 and later produce about 30% more tokens for the same text.
  function estimateTokens(text, modelId) {
    const wide = (text.match(/[぀-ヿ㐀-鿿가-힯]/g) || []).length
    const base = wide + (text.length - wide) / 4
    const m = MODELS[modelId]
    const factor = m && m.newTokenizer ? 1.3 : 1
    return Math.ceil(base * factor)
  }

  function aiCost(s, price, batchMultiplier) {
    const requests = s.aiPerDay * s.days
    const calls = requests * s.callsPerRequest
    const cached = Math.min(s.cachedPct, 100) / 100
    const write = Math.min(s.writePct, 100 - cached * 100) / 100
    const m = s.batch && batchMultiplier ? batchMultiplier : 1
    const inM = calls * s.inputTokens / 1e6
    const outM = calls * s.outputTokens / 1e6
    const items = [
      ['AI: uncached input', inM * (1 - cached - write) * price.input * m, inM * (1 - cached - write), 'M tokens'],
      ['AI: cache reads', inM * cached * price.cached * m, inM * cached, 'M tokens'],
      ['AI: cache writes', inM * write * price.write * m, inM * write, 'M tokens'],
      ['AI: output', outM * price.output * m, outM, 'M tokens'],
    ]
    return { items, total: items.reduce((a, i) => a + i[1], 0), requests, calls }
  }

  // Yearly cost of a custom domain on Route 53. Does not depend on hosting.
  function domainCost(s) {
    if (!s.domain) return { registration: 0, zones: 0, queries: 0, year: 0 }
    const registration = AWS.domainYear[s.tld]
    const zones = tiered(s.zones, AWS.route53.zoneMonth) * 12
    const queries = tiered(s.dnsQueries, AWS.route53.query) * 12
    return { registration, zones, queries, year: registration + zones + queries }
  }

  function awsCost(s, hosting) {
    const free = s.freeTier
    const aiRequests = s.aiPerDay * s.days
    const dataRequests = s.users * s.apiPerUser * s.days
    const apiRequests = dataRequests + aiRequests
    const pageViews = s.users * s.pageLoads * s.days
    const items = []
    const add = (name, usd, quantity, unit) => items.push([name, usd, quantity, unit])
    let instances = 0

    if (hosting === 'serverless') {
      const l = AWS.lambda[s.lambdaArch]
      const gbSeconds = (s.memoryMb / 1024) * (dataRequests * s.dataMs / 1000 + aiRequests * s.aiSeconds)
      add('Lambda requests', less(apiRequests, free ? AWS.lambda.free.requests : 0) * l.request, apiRequests, 'requests')
      add('Lambda compute', tiered(less(gbSeconds, free ? AWS.lambda.free.gbSeconds : 0), l.gbSecond), gbSeconds, 'GB-seconds')
      add('API Gateway', tiered(apiRequests, AWS.apiGateway[s.gateway]), apiRequests, 'requests')
    } else {
      const peakRps = apiRequests / (s.days * 86400 || 1) * s.peakFactor
      instances = Math.max(s.minInstances, Math.ceil(peakRps / (s.rpsPerInstance || 1)))
      const hours = instances * HOURS_PER_MONTH
      add('EC2 instances (' + s.instance + ')', hours * AWS.ec2[s.instance], hours, 'instance-hours')
      add('EBS gp3 disks', instances * s.ebsGb * AWS.ebsGp3Gb, instances * s.ebsGb, 'GB-months')
      if (s.alb) {
        add('Load balancer (hours)', HOURS_PER_MONTH * AWS.alb.hour, HOURS_PER_MONTH, 'hours')
        add('Load balancer (capacity units)', HOURS_PER_MONTH * s.lcu * AWS.alb.lcuHour, HOURS_PER_MONTH * s.lcu, 'LCU-hours')
      }
      add('Public IPv4 addresses', s.ipv4 * HOURS_PER_MONTH * AWS.publicIpv4Hour, s.ipv4 * HOURS_PER_MONTH, 'address-hours')
    }

    const reads = apiRequests * s.dbReads
    const writes = aiRequests * s.dbWrites
    add('DynamoDB reads', reads * AWS.dynamodb.read, reads, 'read units')
    add('DynamoDB writes', writes * AWS.dynamodb.write, writes, 'write units')
    add('DynamoDB storage', less(s.dbGb, free ? AWS.dynamodb.freeStorageGb : 0) * AWS.dynamodb.storageGb, s.dbGb, 'GB')
    add('S3 storage', tiered(s.s3Gb, AWS.s3.storageGb), s.s3Gb, 'GB')
    const gets = dataRequests * s.s3GetPct / 100
    add('S3 requests', gets * AWS.s3.get + s.uploads * AWS.s3.put, gets + s.uploads, 'requests')

    const cdnGb = pageViews * s.pageMb / 1024
    const cdnRequests = pageViews * s.filesPerPage
    add('CloudFront data transfer', tiered(less(cdnGb, free ? AWS.cloudfront.free.egressGb : 0), AWS.cloudfront.egressGb), cdnGb, 'GB')
    add('CloudFront requests', less(cdnRequests, free ? AWS.cloudfront.free.requests : 0) * AWS.cloudfront.request, cdnRequests, 'requests')
    const apiGb = apiRequests * s.responseKb / (1024 * 1024)
    add('API data transfer out', tiered(less(apiGb, free ? AWS.egress.freeGb : 0), AWS.egress.gb), apiGb, 'GB')

    const mau = less(s.users, free ? AWS.cognito.freeMau[s.cognitoTier] : 0)
    add('Cognito (' + s.cognitoTier + ')', tiered(mau, AWS.cognito[s.cognitoTier]), s.users, 'monthly users')

    if (s.domain) {
      const d = domainCost(s)
      add('Domain registration .' + s.tld + ' (yearly fee / 12)', d.registration / 12, 1 / 12, 'domain-years')
      add('Route 53 hosted zones', d.zones / 12, s.zones, 'zones')
      add('Route 53 DNS queries', d.queries / 12, s.dnsQueries, 'queries')
      add('HTTPS certificate (ACM public)', 0, 1, 'certificate')
    }

    return { items, total: items.reduce((a, i) => a + i[1], 0), instances, apiRequests }
  }

  function totalCost(s, hosting) {
    const price = { input: s.priceInput, cached: s.priceCached, write: s.priceWrite, output: s.priceOutput }
    const ai = aiCost(s, price, MODELS[s.model].batch)
    const aws = awsCost(s, hosting || s.hosting)
    return { ai, aws, other: s.otherUsd, total: ai.total + aws.total + s.otherUsd }
  }

  const api = { DEFAULTS, tiered, modelPrice, estimateTokens, aiCost, domainCost, awsCost, totalCost, HOURS_PER_MONTH }
  if (typeof module !== 'undefined') module.exports = api
  else root.CALC = api
})(this)
