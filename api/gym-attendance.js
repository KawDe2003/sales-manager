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

function isValidDateStr(d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
}

export default async function handler(req, res) {
  setSecurityHeaders(res);

  if (req.method !== 'GET') {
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
      `SELECT "gymId", name, subdomain FROM public."Gym" ORDER BY "gymId" ASC`
    );
    const gyms = gymsRes.rows.filter(g => isValidSubdomain(g.subdomain));

    const requestedSub = String(req.query?.subdomain || '').trim();
    const targetGym = gyms.find(g => g.subdomain === requestedSub) || gyms[0];
    if (!targetGym) {
      return res.status(200).json({
        ok: true,
        gyms,
        selectedSubdomain: '',
        summary: { totalCheckIns: 0, uniqueMembers: 0, activeDays: 0 },
        records: []
      });
    }

    const today = new Date();
    const defaultTo = today.toISOString().split('T')[0];
    const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
    const defaultFrom = weekAgo.toISOString().split('T')[0];

    const fromDate = isValidDateStr(req.query?.from) ? req.query.from : defaultFrom;
    const toDate = isValidDateStr(req.query?.to) ? req.query.to : defaultTo;

    const schema = `gym_${targetGym.subdomain}`;
    const attRes = await client.query(
      `SELECT
        a."attendanceId",
        a."memberId",
        a."timestamp",
        a."deviceAttendanceId",
        m.name AS "memberName",
        m.phone AS "memberPhone"
      FROM "${schema}"."Attendance" a
      LEFT JOIN "${schema}"."Member" m ON m."memberId" = a."memberId"
      WHERE a."timestamp" >= $1::timestamp
        AND a."timestamp" <= $2::timestamp
      ORDER BY a."timestamp" DESC
      LIMIT 5000`,
      [`${fromDate} 00:00:00`, `${toDate} 23:59:59`]
    );

    const records = attRes.rows;
    const uniqueMemberSet = new Set();
    const activeDaySet = new Set();
    for (const r of records) {
      if (r.memberId != null) uniqueMemberSet.add(r.memberId);
      if (r.timestamp) activeDaySet.add(new Date(r.timestamp).toISOString().split('T')[0]);
    }

    return res.status(200).json({
      ok: true,
      gyms,
      selectedSubdomain: targetGym.subdomain,
      from: fromDate,
      to: toDate,
      summary: {
        totalCheckIns: records.length,
        uniqueMembers: uniqueMemberSet.size,
        activeDays: activeDaySet.size
      },
      records
    });
  } catch (err) {
    console.error('[gym-attendance] Error:', err.message);
    return res.status(500).json({ ok: false, message: err.message || 'Database error' });
  } finally {
    await client.end().catch(() => {});
  }
}
