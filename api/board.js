// Live data for the pick1.live home page, in the same shape the app shows it:
// the settled record (all time and by sport), the latest calls that won, and
// the next games on the board WITHOUT the call (the call is the paid product).
// Reads the public picks table with the app's public (anon) key; voided picks
// are hidden by the table's own policy. Cached 10 minutes at the edge.

const REST = 'https://lgnjawngkiamlngcffrk.supabase.co/rest/v1/';
const SB = REST + 'picks';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxnbmphd25na2lhbWxuZ2NmZnJrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzczNzE5MTIsImV4cCI6MjA5Mjk0NzkxMn0.JgIspzgxL3YaMuq_I5gdvh67AJN09kimJSOnM_uJaD4';
const SPORTS = ['basketball', 'football', 'soccer', 'hockey', 'baseball', 'f1', 'tennis', 'combat', 'cricket', 'golf'];
const NAMES = { basketball: 'Basketball', football: 'Football', soccer: 'Soccer', hockey: 'Hockey', baseball: 'Baseball', f1: 'Race', tennis: 'Tennis', combat: 'Fight', cricket: 'Cricket', golf: 'Golf' };

async function get(query, range) {
  const headers = { apikey: ANON, authorization: 'Bearer ' + ANON };
  if (range) Object.assign(headers, { 'range-unit': 'items', range });
  const r = await fetch(SB + '?' + query, { headers });
  if (!r.ok) throw new Error('picks ' + r.status);
  return r.json();
}

async function settled() {
  const rows = [];
  for (let from = 0; from < 20000; from += 1000) {
    const page = await get('select=sport,result,game_date&result=in.(win,loss)&order=id.asc', from + '-' + (from + 999));
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

module.exports = async (req, res) => {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  try {
    const now = new Date().toISOString();
    // Spread banner: on while the app's own switch row ('spread' in affiliate_partners) is readable
    const spreadRow = fetch(REST + 'affiliate_partners?id=eq.spread&select=affiliate_url,markets', { headers: { apikey: ANON, authorization: 'Bearer ' + ANON } })
      .then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const [rows, wins, next, spread] = await Promise.all([
      settled(),
      get('select=home_team,away_team,pick,league,sport,game_date,home_score,away_score,home_logo,away_logo,probability&result=eq.win&home_score=not.is.null&order=game_date.desc,start_time.desc&limit=12'),
      get('select=home_team,away_team,league,sport,game_date,start_time,home_logo,away_logo&result=eq.pending&game_date=gte.' + now.slice(0, 10) + '&order=game_date.asc,start_time.asc&limit=40'),
      spreadRow,
    ]);
    const sp = spread[0];
    const spreadUrl = sp && /^https:\/\//.test(sp.affiliate_url || '') && (sp.markets || []).includes('*') ? sp.affiliate_url : null;
    const tally = (list) => { const w = list.filter((r) => r.result === 'win').length; return { w, l: list.length - w }; };
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const bySport = SPORTS.map((s) => ({ sport: s, name: NAMES[s], ...tally(rows.filter((r) => r.sport === s)) }))
      .filter((s) => s.w + s.l >= 20).sort((a, b) => (b.w + b.l) - (a.w + a.l));
    res.setHeader('cache-control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600');
    res.end(JSON.stringify({
      record: tally(rows),
      week: tally(rows.filter((r) => r.game_date >= weekAgo)),
      bySport,
      wins: wins.filter((p) => SPORTS.includes(p.sport)).slice(0, 10),
      next: next.filter((p) => SPORTS.includes(p.sport)).map((p) => ({ ...p, sportName: NAMES[p.sport] })),
      spread: spreadUrl ? { url: spreadUrl.replace('https://thesharpfund.fly.dev', 'https://spreadbets.xyz') } : null,
      at: now,
    }));
  } catch (e) {
    res.statusCode = 502;
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify({ error: String(e.message || e) }));
  }
};
