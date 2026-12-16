import pg from 'pg';

const DEFAULT_RAILWAY_URL =
  'postgres://postgres:WrwvUZCNpLasUAuUjybGTrjDEvgByIKM@trolley.proxy.rlwy.net:37718/railway';

function formatSriLankaPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('94') && digits.length === 11) return '0' + digits.slice(2);
  if (digits.startsWith('07') && digits.length === 10) return digits;
  if (digits.length === 9 && digits.startsWith('7')) return '0' + digits;
  return '';
}

export default async function handler(request, response) {
  const connectionString = process.env.RAILWAY_DATABASE_URL || DEFAULT_RAILWAY_URL;
  const apiUser = process.env.QUICKSEND_API_USER || '';
  const apiKey = process.env.QUICKSEND_API_KEY || '';
  const senderId = process.env.QUICKSEND_SENDER_ID || 'SEYNEX';
  const ratePerUser = Number(process.env.GYM_BILLING_RATE || 100);
  const appUrl = (process.env.APP_PUBLIC_URL || 'https://sales-manager.vercel.app').replace(/\/$/, '');

  const client = new pg.Client({ connectionString });
  const results = [];

  try {
    await client.connect();
    const gymsResult = await client.query(
      'SELECT "gymId", name, subdomain, address, phone FROM public."Gym" WHERE subdomain NOT IN (\'dev\', \'admin\') ORDER BY "gymId" ASC'
    );

    for (const gym of gymsResult.rows) {
      const subdomain = String(gym.subdomain || '').trim();
      if (!/^[a-z0-9_]+$/i.test(subdomain)) continue;

      const phone = formatSriLankaPhone(gym.phone);
      if (!phone) {
        results.push({ gym: gym.name, skipped: true, reason: 'No valid 07XXXXXXXX phone' });
        continue;
      }

      const schema = `gym_${subdomain}`;
      try {
        const [memberRes, trainerRes] = await Promise.all([
          client.query(
            `SELECT COUNT(DISTINCT m."memberId")::int AS active
             FROM "${schema}"."Member" m
             JOIN "${schema}"."MemberPackage" mp ON mp."memberId" = m."memberId"
             WHERE m."isActive" = true AND m."isPending" = false AND mp."expiresAt" >= NOW()`
          ),
          client.query(
            `SELECT COUNT(*)::int AS active FROM "${schema}"."Trainer" WHERE "isPending" = false`
          ),
        ]);

        const activeMembers = memberRes.rows[0]?.active ?? 0;
        const activeTrainers = trainerRes.rows[0]?.active ?? 0;
        const activeUsers = activeMembers + activeTrainers;

        if (activeUsers <= 0) {
          results.push({ gym: gym.name, skipped: true, reason: '0 active users' });
          continue;
        }

        const amount = activeUsers * ratePerUser;
        const invNo = `INV-GYM-${gym.gymId}-${Date.now().toString().slice(-4)}`;
        const q = new URLSearchParams({
          gym: gym.name,
          id: String(gym.gymId),
          addr: gym.address || 'N/A',
          phone,
          members: String(activeMembers),
          trainers: String(activeTrainers),
          rate: String(ratePerUser),
          cycle: 'monthly',
          inv: invNo,
        });
        const link = `${appUrl}/gym-invoice?${q.toString()}`;
        const msg = `Dear ${gym.name}, your Monthly Gym System bill is LKR ${amount.toLocaleString()} (${activeMembers} active members + ${activeTrainers} active trainers = ${activeUsers} active users). View invoice: ${link}`;

        if (apiUser && apiKey) {
          const authHeader = 'Basic ' + Buffer.from(`${apiUser}:${apiKey}`).toString('base64');
          const smsRes = await fetch('https://quicksend.lk/Client/api.php?FUN=SEND_SINGLE', {
            method: 'POST',
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ senderID: senderId, to: phone, msg }),
          });
          results.push({ gym: gym.name, phone, activeUsers, amount, sent: smsRes.ok });
        } else {
          results.push({ gym: gym.name, phone, activeUsers, amount, sent: false, reason: 'Missing QUICKSEND_API_USER/KEY env' });
        }
      } catch (err) {
        results.push({ gym: gym.name, error: err.message });
      }
    }

    return response.status(200).json({ ok: true, results });
  } catch (err) {
    return response.status(500).json({ ok: false, message: err.message });
  } finally {
    await client.end().catch(() => {});
  }
}
