import pg from 'pg';

const DEFAULT_RAILWAY_URL =
  'postgres://postgres:WrwvUZCNpLasUAuUjybGTrjDEvgByIKM@trolley.proxy.rlwy.net:37718/railway';

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    return response.status(405).json({ ok: false, message: 'Method not allowed' });
  }

  const connectionString = process.env.RAILWAY_DATABASE_URL || DEFAULT_RAILWAY_URL;
  const client = new pg.Client({ connectionString });

  try {
    await client.connect();

    const gymsResult = await client.query(
      'SELECT "gymId", name, subdomain, phone, "membershipFee", "createdAt" FROM public."Gym" ORDER BY "gymId" ASC'
    );

    const gyms = [];
    for (const gym of gymsResult.rows) {
      const subdomain = String(gym.subdomain || '').trim();
      if (!/^[a-z0-9_]+$/i.test(subdomain)) {
        gyms.push({
          ...gym,
          schema: null,
          activeMembers: 0,
          totalMembers: 0,
          activeTrainers: 0,
          totalTrainers: 0,
          activeUsers: 0,
          error: 'Invalid subdomain',
        });
        continue;
      }

      const schema = `gym_${subdomain}`;
      try {
        const [memberRes, trainerRes] = await Promise.all([
          client.query(
            `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE "isActive" = true)::int AS active FROM "${schema}"."Member"`
          ),
          client.query(
            `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE "isPending" = false)::int AS active FROM "${schema}"."Trainer"`
          ),
        ]);

        const activeMembers = memberRes.rows[0]?.active ?? 0;
        const totalMembers = memberRes.rows[0]?.total ?? 0;
        const activeTrainers = trainerRes.rows[0]?.active ?? 0;
        const totalTrainers = trainerRes.rows[0]?.total ?? 0;

        gyms.push({
          gymId: gym.gymId,
          name: gym.name,
          subdomain,
          phone: gym.phone || '',
          membershipFee: gym.membershipFee ?? 0,
          createdAt: gym.createdAt,
          schema,
          activeMembers,
          totalMembers,
          activeTrainers,
          totalTrainers,
          activeUsers: activeMembers + activeTrainers,
        });
      } catch (schemaErr) {
        gyms.push({
          gymId: gym.gymId,
          name: gym.name,
          subdomain,
          phone: gym.phone || '',
          membershipFee: gym.membershipFee ?? 0,
          createdAt: gym.createdAt,
          schema,
          activeMembers: 0,
          totalMembers: 0,
          activeTrainers: 0,
          totalTrainers: 0,
          activeUsers: 0,
          error: schemaErr.message,
        });
      }
    }

    return response.status(200).json({ ok: true, gyms });
  } catch (err) {
    return response.status(500).json({
      ok: false,
      message: 'Failed to connect to Railway database',
      error: err.message,
    });
  } finally {
    await client.end().catch(() => {});
  }
}
