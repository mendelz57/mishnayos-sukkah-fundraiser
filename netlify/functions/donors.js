const { neon } = require("@neondatabase/serverless");

exports.handler = async () => {
  try {
    const sql = neon(process.env.DATABASE_URL);

    const rows = await sql`
      SELECT name, amount, dedication, is_monthly, created_at
      FROM donations
      ORDER BY created_at DESC
    `;

    const totalRaised = rows.reduce((sum, r) => sum + parseFloat(r.amount), 0);

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ donors: rows, totalRaised }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Failed to load donors." }),
    };
  }
};
