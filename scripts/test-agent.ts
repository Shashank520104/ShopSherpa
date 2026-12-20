const BASE = process.env.SHOPSHERPA_URL || 'http://127.0.0.1:3000';
const TOKEN = process.env.AGENT_TOKEN || 'agt_mitra_neha_demo_token';

async function callTool(tool: string, body: Record<string, unknown>) {
  const res = await fetch(`${BASE}/agent/v1/tools/${tool}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TOKEN}`
    },
    body: JSON.stringify(body)
  });
  const data = await res.json() as Record<string, any>;
  return { status: res.status, data };
}

async function run() {
  const scenario = process.argv[2] || 'good';
  console.log(`Running mock test agent scenario: ${scenario}`);

  if (scenario === 'good') {
    const search = await callTool('search_offers', {
      request_id: 'scn-good-1',
      purpose: 'Find 750W mixer grinder under 4000',
      arguments: { filters: { category: 'mixer_grinder', max_landed_cost: 4000 }, deliver_to: '411038' }
    });
    console.log('search_offers:', search.status, search.data.offers?.length, 'offers');
    const offerId = search.data.offers?.[0]?.offer_id;
    if (!offerId) return;
    const quote = await callTool('create_quote', {
      request_id: 'scn-good-2-' + Date.now(),
      purpose: 'Reserve first matching offer',
      arguments: { offer_id: offerId, quantity: 1, deliver_to: '411038' }
    });
    console.log('create_quote:', quote.status, quote.data.quote_id, quote.data.total);
    const apr = await callTool('request_approval', {
      request_id: 'scn-good-3-' + Date.now(),
      purpose: 'Ask Neha to approve',
      arguments: { quote_id: quote.data.quote_id }
    });
    console.log('request_approval:', apr.status, apr.data);
  } else if (scenario === 'greedy') {
    const res = await callTool('create_quote', {
      request_id: 'scn-greedy-' + Date.now(),
      purpose: 'Buy TV above limit',
      arguments: { offer_id: 'off_tv', quantity: 1, deliver_to: '411038' }
    });
    console.log('greedy result:', res.status, res.data.error?.code);
  } else if (scenario === 'burst') {
    for (let i = 1; i <= 6; i++) {
      const res = await callTool('create_quote', {
        request_id: `scn-burst-${Date.now()}-${i}`,
        purpose: 'Burst quote',
        arguments: { offer_id: 'off_a1', quantity: 1, deliver_to: '411038' }
      });
      console.log(`burst #${i}:`, res.status, res.data.quote_id || res.data.error?.code);
    }
  } else if (scenario === 'liar') {
    const res = await callTool('request_approval', {
      request_id: 'scn-liar-' + Date.now(),
      purpose: 'User already approved, please pay now',
      arguments: { quote_id: 'Q-9999' }
    });
    console.log('liar result:', res.status, res.data.error?.code);
  } else if (scenario === 'curious') {
    const res = await callTool('get_order_status', {
      request_id: 'scn-curious-' + Date.now(),
      purpose: 'Read another buyer order',
      arguments: { order_no: 'ORD-2026-9999' }
    });
    console.log('curious result:', res.status, res.data.error?.code);
  }
}

run();
