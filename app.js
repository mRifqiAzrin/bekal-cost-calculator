// Page wiring and graphs. Deliberately unstyled: plain HTML and basic SVG.
(function () {
  const { MODELS, AWS, SOURCES, CHECKED } = window.PRICES
  const { DEFAULTS, modelPrice, estimateTokens, aiCost, domainCost, totalCost } = window.CALC
  const form = document.getElementById('form')
  const $ = id => document.getElementById(id)
  const now = new Date()
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-')

  const usd = n => 'USD ' + n.toLocaleString('en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: n !== 0 && Math.abs(n) < 0.1 ? 5 : 2,
  })
  const num = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;')

  // A number box with a matching slider for each numeric parameter.
  for (const p of form.querySelectorAll('[data-field]')) {
    const { field, label, max, step } = p.dataset
    p.innerHTML = `<label>${esc(label)}<br>
      <input type="number" name="${field}" min="0" step="any">
      <input type="range" data-for="${field}" min="0" max="${max}" step="${step}" aria-label="${esc(label)} slider"></label>`
  }

  for (const vendor of [...new Set(Object.values(MODELS).map(m => m.vendor))]) {
    const group = document.createElement('optgroup')
    group.label = vendor
    for (const [id, m] of Object.entries(MODELS)) {
      if (m.vendor === vendor) group.append(new Option(m.name, id))
    }
    form.elements.model.append(group)
  }
  for (const [type, rate] of Object.entries(AWS.ec2)) {
    form.elements.instance.append(new Option(`${type} (USD ${rate} per hour)`, type))
  }
  for (const [tld, price] of Object.entries(AWS.domainYear)) {
    form.elements.tld.append(new Option(`.${tld} (USD ${price} per year)`, tld))
  }
  $('checked').textContent = CHECKED
  $('sources').innerHTML = SOURCES.map(([n, u]) => `<li><a href="${u}">${esc(n)}</a></li>`).join('')

  const numericKeys = Object.keys(DEFAULTS).filter(k => typeof DEFAULTS[k] === 'number')

  function write(state) {
    for (const [key, value] of Object.entries(state)) {
      const el = form.elements[key]
      if (!el) continue
      if (typeof value === 'boolean') el.checked = value
      else el.value = value
    }
    for (const slider of form.querySelectorAll('[data-for]')) slider.value = state[slider.dataset.for]
  }

  function read() {
    const state = {}
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      const el = form.elements[key]
      if (typeof fallback === 'boolean') state[key] = el.checked
      else if (typeof fallback === 'number') state[key] = Math.max(0, Number(el.value) || 0)
      else state[key] = el.value
    }
    return state
  }

  function fillPrices() {
    const id = form.elements.model.value
    const price = modelPrice(id, Number(form.elements.inputTokens.value), today)
    form.elements.priceInput.value = price.input
    form.elements.priceCached.value = price.cached
    form.elements.priceWrite.value = price.write
    form.elements.priceOutput.value = price.output
  }

  function modelNote(s) {
    const m = MODELS[s.model]
    const notes = [`${m.vendor}, model ID ${s.model}.`]
    if (m.change) {
      notes.push(today >= m.change.from
        ? `The price that took effect on ${m.change.from} is applied.`
        : `Announced change from ${m.change.from}: input ${m.change.input}, output ${m.change.output}.`)
    }
    if (m.long) notes.push(`Higher price applies above ${num(m.long.above)} input tokens per call.`)
    if (s.batch && !m.batch) notes.push('No batch price verified for this vendor, so standard price is used.')
    const list = modelPrice(s.model, s.inputTokens, today)
    const edited = ['input', 'cached', 'write', 'output']
      .some(k => s['price' + k[0].toUpperCase() + k.slice(1)] !== list[k])
    if (edited) notes.push('You have overwritten the list price.')
    return notes.join(' ')
  }

  // Horizontal bars, one series, each labelled with its value.
  function barChart(rows, title, highlight) {
    const max = Math.max(...rows.map(r => r[1]), 0) || 1
    const h = 24, left = 230, width = 380
    const bars = rows.map(([name, value], i) => {
      const w = Math.max(value / max * width, value > 0 ? 1 : 0)
      const y = i * h
      return `<g><title>${esc(name)}: ${usd(value)}</title>
        <text x="${left - 6}" y="${y + 16}" text-anchor="end" font-size="12"${name === highlight ? ' font-weight="bold"' : ''}>${esc(name)}</text>
        <rect x="${left}" y="${y + 5}" width="${w}" height="14"/>
        <text x="${left + w + 6}" y="${y + 16}" font-size="12">${usd(value)}</text></g>`
    }).join('')
    return `<svg role="img" aria-label="${esc(title)}" viewBox="0 0 760 ${rows.length * h + 4}" width="760">${bars}</svg>`
  }

  function growth(s) {
    const times = Number($('growth').value)
    const base = Math.max(s.users, 1)
    const ratio = s.aiPerDay / base
    const points = Array.from({ length: 41 }, (_, i) => {
      const users = Math.round(base * times * i / 40)
      const at = { ...s, users, aiPerDay: users * ratio }
      return { users, serverless: totalCost(at, 'serverless').total, ec2: totalCost(at, 'ec2').total }
    })
    const max = Math.max(...points.map(p => Math.max(p.serverless, p.ec2))) || 1
    const L = 90, T = 40, W = 640, H = 280
    const x = users => L + users / (base * times) * W
    const y = v => T + H - v / max * H
    const line = (key, dash) => `<polyline fill="none" stroke="black" stroke-width="2"${dash ? ' stroke-dasharray="7 5"' : ''}
      points="${points.map(p => x(p.users) + ',' + y(p[key])).join(' ')}"/>`
    let axes = ''
    for (let i = 0; i <= 4; i++) {
      const v = max * i / 4, u = base * times * i / 4
      axes += `<line x1="${L}" x2="${L + W}" y1="${y(v)}" y2="${y(v)}" stroke="lightgray"/>
        <text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="12">${num(Math.round(v))}</text>
        <text x="${x(u)}" y="${T + H + 18}" text-anchor="middle" font-size="12">${num(Math.round(u))}</text>`
    }
    const hits = points.map(p => `<rect x="${x(p.users) - W / 80}" y="${T}" width="${W / 40}" height="${H}" fill="transparent">
      <title>${num(p.users)} users&#10;Serverless: ${usd(p.serverless)}&#10;EC2: ${usd(p.ec2)}</title></rect>`).join('')
    $('growthChart').innerHTML = `<svg role="img" aria-label="Monthly cost by active users" viewBox="0 0 760 370" width="760">
      <line x1="${L}" x2="${L + 40}" y1="14" y2="14" stroke="black" stroke-width="2"/><text x="${L + 46}" y="18" font-size="12">Serverless (solid)</text>
      <line x1="${L + 180}" x2="${L + 220}" y1="14" y2="14" stroke="black" stroke-width="2" stroke-dasharray="7 5"/><text x="${L + 226}" y="18" font-size="12">EC2 (dashed)</text>
      <text x="4" y="32" font-size="12">USD per month</text>
      ${axes}${line('serverless')}${line('ec2', true)}
      <line x1="${x(s.users)}" x2="${x(s.users)}" y1="${T}" y2="${T + H}" stroke="gray" stroke-dasharray="2 3"/>
      <text x="${x(s.users) + 4}" y="${T + 12}" font-size="12">today</text>
      <text x="${L + W / 2}" y="365" text-anchor="middle" font-size="12">Monthly active users</text>${hits}</svg>`
    $('growthTable').innerHTML = '<table border="1"><tr><th>Users</th><th>Serverless per month</th><th>EC2 per month</th></tr>' +
      points.filter((_, i) => i % 4 === 0).map(p => `<tr><td>${num(p.users)}</td><td>${usd(p.serverless)}</td><td>${usd(p.ec2)}</td></tr>`).join('') + '</table>'
  }

  function question(s) {
    const text = $('question').value
    const tokens = estimateTokens(text, s.model)
    const words = text.trim() ? text.trim().split(/\s+/).length : 0
    const cost = tokens * s.priceInput / 1e6 * s.aiPerDay * s.days * s.callsPerRequest
    $('questionCount').textContent = `About ${num(tokens)} tokens on ${MODELS[s.model].name} ` +
      `(${num(text.length)} characters, ${num(words)} words). The question text alone costs about ` +
      `${usd(cost)} a month at the usage below, if none of it is cached.`
    return tokens
  }

  function render() {
    const s = read()
    question(s)
    const r = totalCost(s)
    $('month').textContent = usd(r.total)
    $('year').textContent = usd(r.total * 12)
    $('aiTotal').textContent = usd(r.ai.total)
    $('awsTotal').textContent = usd(r.aws.total)
    $('otherTotal').textContent = usd(r.other)
    $('perUser').textContent = s.users ? usd(r.total / s.users) : 'n/a'
    $('perRequest').textContent = r.ai.requests ? usd(r.ai.total / r.ai.requests) : 'n/a'
    $('modelNote').textContent = modelNote(s)
    const d = domainCost(s)
    $('domainNote').textContent = s.domain
      ? `Domain total: ${usd(d.year)} a year (registration ${usd(d.registration)}, hosted zones ${usd(d.zones)}, ` +
        `DNS queries ${usd(d.queries)}). Registration is billed yearly; the monthly figures spread it over 12 months.`
      : 'No domain cost included.'

    const sl = totalCost(s, 'serverless').total
    const ec = totalCost(s, 'ec2')
    const cheaper = sl <= ec.total ? 'Serverless' : 'EC2'
    $('compare').textContent = `Serverless: ${usd(sl)} per month. EC2: ${usd(ec.total)} per month with ${ec.aws.instances} instance(s). ` +
      `${cheaper} is cheaper by ${usd(Math.abs(sl - ec.total))}.`

    const all = [...r.ai.items, ...r.aws.items, ...(r.other ? [['Other fixed costs', r.other, 1, 'month']] : [])]
    const paid = all.filter(i => i[1] > 0).sort((a, b) => b[1] - a[1])
    $('breakdownChart').innerHTML = paid.length ? barChart(paid, 'Monthly cost by item') : '<p>No costs at these settings.</p>'

    $('lines').innerHTML = '<table border="1"><tr><th>Item</th><th>Usage per month</th><th>Cost per month</th></tr>' +
      all.map(([n, c, q, u]) => `<tr><td>${esc(n)}</td><td>${num(q)} ${esc(u)}</td><td>${usd(c)}</td></tr>`).join('') +
      `<tr><th>Total</th><td></td><th>${usd(r.total)}</th></tr></table>`

    const label = (id, m) => `${m.name}${id === s.model ? ' (selected)' : ''}`
    const models = Object.entries(MODELS)
      .map(([id, m]) => [label(id, m), aiCost(s, modelPrice(id, s.inputTokens, today), m.batch).total])
      .sort((a, b) => a[1] - b[1])
    $('modelChart').innerHTML = barChart(models, 'Monthly AI cost by model', label(s.model, MODELS[s.model]))

    growth(s)
  }

  function fromLink() {
    const state = { ...DEFAULTS }
    const query = new URLSearchParams(location.hash.slice(1))
    for (const [key, value] of query) {
      if (!(key in DEFAULTS)) continue
      if (numericKeys.includes(key)) { if (Number.isFinite(Number(value))) state[key] = Number(value) }
      else if (typeof DEFAULTS[key] === 'boolean') state[key] = value === 'true'
      else state[key] = value
    }
    if (!MODELS[state.model]) state.model = DEFAULTS.model
    if (!AWS.domainYear[state.tld]) state.tld = DEFAULTS.tld
    if (!AWS.ec2[state.instance]) state.instance = DEFAULTS.instance
    if (!AWS.cognito[state.cognitoTier]) state.cognitoTier = DEFAULTS.cognitoTier
    if (!AWS.apiGateway[state.gateway]) state.gateway = DEFAULTS.gateway
    if (!AWS.lambda[state.lambdaArch]) state.lambdaArch = DEFAULTS.lambdaArch
    if (!['serverless', 'ec2'].includes(state.hosting)) state.hosting = DEFAULTS.hosting
    write(state)
    // Links made before a price change keep their prices; new visits use today's.
    if (!query.has('priceInput')) fillPrices()
    render()
  }

  form.addEventListener('input', e => {
    const el = e.target
    if (el.dataset.for) form.elements[el.dataset.for].value = el.value
    else {
      const slider = form.querySelector(`[data-for="${el.name}"]`)
      if (slider) slider.value = el.value
    }
    const changed = el.dataset.for || el.name
    if (changed === 'model' || changed === 'inputTokens') fillPrices()
    render()
  })
  $('growth').addEventListener('change', render)
  $('question').addEventListener('input', () => { question(read()); $('useResult').textContent = '' })
  $('useTokens').addEventListener('click', () => {
    const total = question(read()) + Math.max(0, Number($('overhead').value) || 0)
    form.elements.inputTokens.value = total
    form.querySelector('[data-for="inputTokens"]').value = total
    fillPrices()
    render()
    $('useResult').textContent = `Input tokens per model call set to ${num(total)}.`
  })
  $('reset').addEventListener('click', () => {
    history.replaceState(null, '', location.pathname)
    fromLink()
    $('shared').textContent = ''
  })
  $('share').addEventListener('click', async () => {
    history.replaceState(null, '', '#' + new URLSearchParams(read()))
    try {
      await navigator.clipboard.writeText(location.href)
      $('shared').textContent = 'Link copied.'
    } catch {
      $('shared').textContent = 'Copy the link from the address bar.'
    }
  })
  window.addEventListener('hashchange', fromLink)

  fromLink()
})()
