import crypto from 'crypto';
console.log(`\nJWT_SECRET=${crypto.randomBytes(48).toString('hex')}\n`);
