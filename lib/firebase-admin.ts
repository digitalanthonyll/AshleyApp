import { initializeApp, getApps, cert, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync } from 'fs';
import { join } from 'path';

function getServiceAccount(): ServiceAccount {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  }
  return JSON.parse(readFileSync(join(process.cwd(), 'service-account.json'), 'utf-8'));
}

if (!getApps().length) {
  initializeApp({ credential: cert(getServiceAccount()) });
}

export const db = getFirestore();
