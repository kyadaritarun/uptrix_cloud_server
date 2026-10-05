// Usage: npm run hash-password -- "my strong password"
import { hashPassword } from '../src/auth.js';

const pw = process.argv[2];
if (!pw || pw.length < 10) {
  console.error('Usage: npm run hash-password -- "<password with at least 10 characters>"');
  process.exit(1);
}
console.log('\nPut this line in server/.env  (wrap in single quotes):\n');
console.log(`ADMIN_PASSWORD_HASH='${hashPassword(pw)}'\n`);
