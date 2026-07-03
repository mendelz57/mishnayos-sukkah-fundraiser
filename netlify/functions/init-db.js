const { neon } = require("@neondatabase/serverless");

exports.handler = async () => {
  const sql = neon(process.env.DATABASE_URL);

  await sql`
    CREATE TABLE IF NOT EXISTS donations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      phone VARCHAR(50) NOT NULL,
      dedication TEXT,
      amount DECIMAL(10, 2) NOT NULL,
      is_monthly BOOLEAN DEFAULT FALSE,
      transaction_id VARCHAR(255),
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  return {
    statusCode: 200,
    body: JSON.stringify({ message: "Database initialized successfully." }),
  };
};
