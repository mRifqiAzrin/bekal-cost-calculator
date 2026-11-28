// Published list prices in USD, read from each vendor on the date below.
// To update a price, change it here and update CHECKED.
(function (root) {
  const CHECKED = '2026-11-28'

  // Token prices are USD per 1,000,000 tokens.
  // input / cached (cache read) / write (cache write) / output
  // batch: multiplier for the vendor's batch API, or null if not verified.
  // long: higher prices that apply when one call's input exceeds `above` tokens.
  // change: a dated price change the vendor has announced.
  const p = (input, cached, write, output) => ({ input, cached, write, output })

  const claude = (name, price, extra) => ({ vendor: 'Anthropic', name, batch: 0.5, ...price, ...extra })
  const openai = (name, price, extra) => ({ vendor: 'OpenAI', name, batch: 0.5, ...price, ...extra })
  const google = (name, price, extra) => ({ vendor: 'Google', name, batch: 0.5, ...price, ...extra })
  const groq = (name, price, extra) => ({ vendor: 'Groq', name, batch: null, ...price, ...extra })
  const over272k = price => ({ long: { above: 272000, ...price } })

  const MODELS = {
    'claude-fable-5-2': claude('Claude Fable 5.2', p(8, 0.20, 10, 40)),
    'claude-opus-5-5': claude('Claude Opus 5.5', p(4, 0.20, 5, 20)),
    'claude-sonnet-5-5': claude('Claude Sonnet 5.5', p(2, 0.10, 2.50, 10)),
    'claude-haiku-5-5': claude('Claude Haiku 5.5', p(0.10, 0.01, 0.125, 0.50),
      { long: { above: 100000, ...p(0.50, 0.05, 0.625, 2.50) } }),
    'claude-haiku-4-5': claude('Claude Haiku 4.5', p(1, 0.10, 1.25, 5)),

    'gpt-6.2-astra': openai('GPT-6.2 Astra', p(8, 0.40, 10, 40), over272k(p(16, 0.80, 20, 60))),
    'gpt-6.2-sol': openai('GPT-6.2 Sol', p(2, 0.10, 2.50, 10), over272k(p(4, 0.20, 5, 15))),
    'gpt-6.1-terra': openai('GPT-6.1 Terra', p(1, 0.05, 1.25, 5), over272k(p(2, 0.10, 2.50, 7.50))),
    'gpt-6-luna': openai('GPT-6 Luna', p(0.10, 0.01, 0.125, 0.50), over272k(p(0.20, 0.02, 0.25, 0.75))),
    'gpt-5.4-mini': openai('GPT-5.4 mini', p(0.75, 0.075, 0.75, 4.50)),
    'gpt-5.4-nano': openai('GPT-5.4 nano', p(0.20, 0.02, 0.20, 1.25)),

    'gemini-4-carbon': google('Gemini 4 Carbon', p(2, 0.10, 2, 10),
      { change: { from: '2026-12-01', ...p(4, 0.20, 4, 20) } }),
    'gemini-4-argon': google('Gemini 4 Argon', p(2, 0.10, 2, 10),
      { change: { from: '2026-12-01', ...p(4, 0.20, 4, 20) } }),
    'gemini-4-neon': google('Gemini 4 Neon', p(3, 0.15, 3, 15)),
    'gemini-4-hydrogen': google('Gemini 4 Hydrogen', p(1.50, 0.075, 1.50, 7.50)),
    'gemini-3.8-flash': google('Gemini 3.8 Flash', p(0.75, 0.075, 0.75, 3.75),
      { change: { from: '2027-01-01', ...p(1.50, 0.15, 1.50, 7.50) } }),
    'gemini-3.5-flash-lite': google('Gemini 3.5 Flash-Lite', p(0.30, 0.03, 0.30, 2.50)),
    'gemini-3.1-pro-preview': google('Gemini 3.1 Pro Preview', p(2, 0.20, 2, 12),
      { long: { above: 200000, ...p(4, 0.40, 4, 18) } }),
    'gemini-3.1-flash-lite': google('Gemini 3.1 Flash-Lite', p(0.25, 0.025, 0.25, 1.50)),

    // Groq lists no cached-input price on its models page, so cached = input.
    'openai/gpt-oss-120b': groq('gpt-oss-120b (on Groq)', p(0.15, 0.15, 0.15, 0.60)),
    'openai/gpt-oss-20b': groq('gpt-oss-20b (on Groq)', p(0.075, 0.075, 0.075, 0.30)),
    'qwen/qwen3.8-27b': groq('Qwen 3.8 27B (on Groq)', p(0.80, 0.80, 0.80, 4)),
  }

  for (const id of ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']) {
    MODELS[id].newTokenizer = true
  }

  // AWS Asia Pacific (Singapore), on-demand. Tiers are [upper limit, unit price].
  const INF = Infinity
  const AWS = {
    lambda: {
      x86: { request: 0.20 / 1e6, gbSecond: [[6e9, 0.0000166667], [15e9, 0.0000150000], [INF, 0.0000133334]] },
      arm: { request: 0.20 / 1e6, gbSecond: [[7.5e9, 0.0000133334], [18.75e9, 0.0000120001], [INF, 0.0000106667]] },
      free: { requests: 1e6, gbSeconds: 400000 },
    },
    apiGateway: {
      http: [[300e6, 1.25 / 1e6], [INF, 1.13 / 1e6]],
      rest: [[333e6, 4.25 / 1e6], [1e9, 3.53 / 1e6], [20e9, 3.00 / 1e6], [INF, 1.91 / 1e6]],
    },
    dynamodb: { read: 0.1425 / 1e6, write: 0.71 / 1e6, storageGb: 0.285, freeStorageGb: 25 },
    s3: { storageGb: [[51200, 0.025], [512000, 0.024], [INF, 0.023]], get: 0.0004 / 1000, put: 0.005 / 1000 },
    cloudfront: {
      egressGb: [[10240, 0.12], [51200, 0.10], [153600, 0.095], [512000, 0.09], [1048576, 0.08], [5242880, 0.07], [INF, 0.06]],
      request: 0.012 / 10000,
      free: { egressGb: 1024, requests: 10e6 },
    },
    egress: { gb: [[10240, 0.12], [51200, 0.085], [153600, 0.082], [INF, 0.08]], freeGb: 100 },
    cognito: {
      lite: [[90000, 0.0055], [990000, 0.0046], [9990000, 0.00325], [INF, 0.0025]],
      essentials: [[INF, 0.015]],
      plus: [[INF, 0.02]],
      freeMau: { lite: 10000, essentials: 10000, plus: 0 },
    },
    // Linux on-demand, USD per hour.
    ec2: {
      't4g.micro': 0.0106, 't4g.small': 0.0212, 't4g.medium': 0.0424, 't4g.large': 0.0848,
      't4g.xlarge': 0.1696, 't4g.2xlarge': 0.3392,
      't3.micro': 0.0132, 't3.small': 0.0264, 't3.medium': 0.0528, 't3.large': 0.1056,
      't3.xlarge': 0.2112, 't3.2xlarge': 0.4224,
      'm7g.medium': 0.0510, 'm7g.large': 0.1020, 'm7g.xlarge': 0.2040, 'm7g.2xlarge': 0.4080,
      'c7g.medium': 0.0417, 'c7g.large': 0.0833, 'c7g.xlarge': 0.1666, 'c7g.2xlarge': 0.3332,
      'm6i.large': 0.12, 'm6i.xlarge': 0.24, 'm6i.2xlarge': 0.48,
      'm7i.large': 0.126, 'm7i.xlarge': 0.252, 'm7i.2xlarge': 0.504,
    },
    ebsGp3Gb: 0.096,
    alb: { hour: 0.0252, lcuHour: 0.008 },
    publicIpv4Hour: 0.005,
    // Amazon Route 53. Domain prices are USD per year (registration and renewal),
    // before tax. Premium names can cost more. .com.my is not in AWS's list.
    domainYear: {
      com: 16, net: 17, org: 16, my: 43, info: 30, dev: 17, app: 20,
      cloud: 26, io: 71, health: 96, ai: 137,
    },
    route53: { zoneMonth: [[25, 0.50], [INF, 0.10]], query: [[1e9, 0.40 / 1e6], [INF, 0.20 / 1e6]] },
  }

  const SOURCES = [
    ['Anthropic pricing', 'https://platform.claude.com/docs/en/about-claude/pricing'],
    ['OpenAI API pricing', 'https://developers.openai.com/api/docs/pricing'],
    ['Google Gemini API pricing', 'https://ai.google.dev/gemini-api/docs/pricing'],
    ['Google: about 4 characters per token', 'https://ai.google.dev/gemini-api/docs/tokens'],
    ['Groq models and prices', 'https://console.groq.com/docs/models'],
    ['Groq deprecations', 'https://console.groq.com/docs/deprecations'],
    ['AWS Price List API (Singapore rates)', 'https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/index.json'],
    ['AWS Lambda pricing (free tier)', 'https://aws.amazon.com/lambda/pricing/'],
    ['Amazon CloudFront pricing (free tier)', 'https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/'],
    ['Amazon Cognito pricing (free tier)', 'https://aws.amazon.com/cognito/pricing/'],
    ['Amazon Route 53 domain registration price list (PDF)', 'https://d32ze2gidvkk54.cloudfront.net/Amazon_Route_53_Domain_Registration_Pricing_20140731.pdf'],
    ['Amazon Route 53 pricing (hosted zones and DNS queries)', 'https://aws.amazon.com/route53/pricing/'],
    ['AWS Certificate Manager pricing', 'https://aws.amazon.com/certificate-manager/pricing/'],
    ['Amazon EC2 pricing (free data transfer)', 'https://aws.amazon.com/ec2/pricing/on-demand/'],
  ]

  const api = { CHECKED, MODELS, AWS, SOURCES }
  if (typeof module !== 'undefined') module.exports = api
  else root.PRICES = api
})(this)
