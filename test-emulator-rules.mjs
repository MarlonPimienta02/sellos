import fs from 'fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

const TEST_PROJECT_ID = 'selloclub-audit';

async function main() {
  const testEnv = await initializeTestEnvironment({
    projectId: TEST_PROJECT_ID,
    firestore: {
      rules: fs.readFileSync('DRAFT_firestore.rules', 'utf8'),
    },
  });

  const db = testEnv.firestore();

  // Test 1: Self-Admin Escalation - create /users/attacker with role admin
  try {
    await assertFails(db.collection('users').doc('attacker').set({ uid: 'attacker', displayName: 'Eve', role: 'admin', createdAt: new Date(), updatedAt: new Date() }));
    console.log('PASS: Test 1 Self-Admin Escalation');
  } catch (e) {
    console.log('FAIL: Test 1 Self-Admin Escalation - ' + e.message);
  }

  await testEnv.cleanup();
}

main().catch(console.error);
