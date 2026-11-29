export const config = {
  addr: process.env.ADDR || ':8094',
  port: parseInt((process.env.ADDR || ':8094').replace(':', ''), 10) || 8094,
  databaseUrl: process.env.DATABASE_URL || '',
  rateLimitRpm: parseInt(process.env.RATE_LIMIT_RPM || '300', 10),
  bodyLimitBytes: parseInt(process.env.BODY_LIMIT_BYTES || String(4 * 1024 * 1024), 10),
};
