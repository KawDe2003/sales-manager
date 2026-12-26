import pg from 'pg';

const { Client } = pg;

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
}

function getDbUrl() {
  return process.env.RAILWAY_TRAINERS_DATABASE_URL || process.env.RAILWAY_DATABASE_URL || '';
}

function isValidSubdomain(sub) {
  return /^[a-z0-9_]+$/i.test(String(sub || ''));
}

function makeBasicAuth(email, apiKey) {
  return 'Basic ' + Buffer.from(`${String(email || '').trim()}:${String(apiKey || '').trim()}`).toString('base64');
}

function formatSLPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('07')) return digits;
  if (digits.length === 9 && digits.startsWith('7')) return `0${digits}`;
  if (digits.length === 11 && digits.startsWith('947')) return `0${digits.slice(2)}`;
  if (digits.length === 12 && digits.startsWith('0947')) return `0${digits.slice(3)}`;
  return '';
}

function extractBalance(rawText) {
  try {
    const data = JSON.parse(rawText);
    if (typeof data === 'number') return String(data);
    if (data && typeof data === 'object') {
      const candidate = data.balance ?? data.Balance ?? data.credit ?? data.sms_balance ?? data.data?.balance ?? data.data;
      if (candidate !== undefined && candidate !== null && typeof candidate !== 'object') {
        return String(candidate);
      }
      if (data.message) return String(data.message);
    }
  } catch {
    // raw text
  }
  const clean = String(rawText || '').trim();
  return clean.slice(0, 60) || 'Unknown';
}

export default async function handler(req, res) {
  setSecurityHeaders(res);

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method not allowed' });
  }

  const dbUrl = getDbUrl();
  if (!dbUrl) {
    return res.status(500).json({
      ok: false,
      message: 'RAILWAY_TRAINERS_DATABASE_URL environment variable is not configured.'
    });
  }

  const client = new Client({ connectionString: dbUrl });

  try {
    await client.connect();

    const gymsRes = await client.query(
      `SELECT "gymId", name, subdomain, "smsEmail", "smsApiKey", "smsSenderId"
       FROM public."Gym"
       ORDER BY "gymId" ASC`
    );
    const gyms = gymsRes.rows.filter(g => isValidSubdomain(g.subdomain));

    if (req.method === 'GET') {
      const results = await Promise.all(
        gyms.map(async (g) => {
          const hasConfig = Boolean(g.smsEmail && g.smsApiKey);
          let balance = hasConfig ? 'Unavailable' : 'Not configured';
          let balanceOk = false;

          if (hasConfig) {
            try {
              const bRes = await fetch('https://quicksend.lk/Client/api.php?FUN=CHECK_BALANCE', {
                method: 'POST',
                headers: {
                  'Authorization': makeBasicAuth(g.smsEmail, g.smsApiKey),
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({})
              });
              const txt = await bRes.text();
              balance = extractBalance(txt);
              balanceOk = bRes.ok;
            } catch {
              balance = 'Error';
            }
          }

          let activeMembers = 0;
          let expiredMembers = 0;
          let totalMembers = 0;
          try {
            const schema = `gym_${g.subdomain}`;
            const countRes = await client.query(`
              SELECT
                COUNT(*)::int AS total,
                COUNT(*) FILTER (
                  WHERE m."isActive" = true AND m."isPending" = false
                    AND EXISTS (
                      SELECT 1 FROM "${schema}"."MemberPackage" mp
                      WHERE mp."memberId" = m."memberId" AND mp."expiresAt" >= NOW()
                    )
                )::int AS active
              FROM "${schema}"."Member" m
              WHERE m."isPending" = false
            `);
            totalMembers = countRes.rows[0]?.total || 0;
            activeMembers = countRes.rows[0]?.active || 0;
            expiredMembers = Math.max(0, totalMembers - activeMembers);
          } catch {
            // schema missing
          }

          return {
            gymId: g.gymId,
            name: g.name,
            subdomain: g.subdomain,
            smsSenderId: g.smsSenderId || '',
            hasSmsConfig: hasConfig,
            balance,
            balanceOk,
            totalMembers,
            activeMembers,
            expiredMembers
          };
        })
      );

      return res.status(200).json({ ok: true, gyms: results });
    }

    // POST: send_bulk
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const { action, subdomain, audience = 'active', message } = body;

    if (action !== 'send_bulk') {
      return res.status(400).json({ ok: false, message: 'Unsupported action.' });
    }

    const gym = gyms.find(g => g.subdomain === subdomain);
    if (!gym) {
      return res.status(400).json({ ok: false, message: 'Invalid or unknown gym.' });
    }
    if (!gym.smsEmail || !gym.smsApiKey) {
      return res.status(400).json({ ok: false, message: `${gym.name} does not have QuickSend SMS credentials configured.` });
    }

    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) {
      return res.status(400).json({ ok: false, message: 'Message cannot be empty.' });
    }
    if (cleanMsg.length > 480) {
      return res.status(400).json({ ok: false, message: 'Message is too long (max 480 characters).' });
    }

    const schema = `gym_${gym.subdomain}`;
    let whereSql = `WHERE m."isPending" = false`;
    if (audience === 'active') {
      whereSql += ` AND m."isActive" = true AND EXISTS (SELECT 1 FROM "${schema}"."MemberPackage" mp WHERE mp."memberId" = m."memberId" AND mp."expiresAt" >= NOW())`;
    } else if (audience === 'expired') {
      whereSql += ` AND NOT EXISTS (SELECT 1 FROM "${schema}"."MemberPackage" mp WHERE mp."memberId" = m."memberId" AND mp."expiresAt" >= NOW())`;
    }

    const memRes = await client.query(
      `SELECT DISTINCT m.phone FROM "${schema}"."Member" m ${whereSql}`
    );

    const uniquePhones = new Set();
    let skippedInvalid = 0;
    for (const row of memRes.rows) {
      const formatted = formatSLPhone(row.phone);
      if (formatted) uniquePhones.add(formatted);
      else skippedInvalid += 1;
    }

    const phones = Array.from(uniquePhones);
    const authHeader = makeBasicAuth(gym.smsEmail, gym.smsApiKey);
    const senderID = gym.smsSenderId || 'SEYNEX';

    let sent = 0;
    let failed = 0;

    for (const to of phones) {
      try {
        const sRes = await fetch('https://quicksend.lk/Client/api.php?FUN=SEND_SINGLE', {
          method: 'POST',
          headers: {
            'Authorization': authHeader,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ senderID, to, msg: cleanMsg })
        });
        if (sRes.ok) {
          const txt = await sRes.text();
          let rejected = false;
          try {
            const parsed = JSON.parse(txt);
            if (parsed?.status === 'FAILED' || parsed?.success === false) rejected = true;
          } catch {
            // ok
          }
          if (rejected) failed += 1;
          else sent += 1;
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    }

    return res.status(200).json({
      ok: true,
      gymName: gym.name,
      total: phones.length,
      sent,
      failed,
      skippedInvalid
    });
  } catch (err) {
    console.error('[gym-sms] Error:', err.message);
    return res.status(500).json({ ok: false, message: err.message || 'Server error' });
  } finally {
    await client.end().catch(() => {});
  }
}
