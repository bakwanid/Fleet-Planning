import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkUserDeletionAllowed,
  checkUserRoleChangeAllowed,
  normalizeUserEmail,
  validatePasswordChangeInput,
  validateUserAccountInput,
} from './authValidation.ts';

test('normalizeUserEmail trims and lowercases email', () => {
  assert.equal(normalizeUserEmail('  Admin@Fleet.LOCAL '), 'admin@fleet.local');
});

test('validateUserAccountInput validates name, email, role, and password', () => {
  assert.equal(
    validateUserAccountInput(
      { name: 'Budi', email: 'budi@logistik.id', password: 'secret123', role: 'planner' },
      { requirePassword: true }
    ),
    null
  );
  assert.match(
    validateUserAccountInput(
      { name: 'A', email: 'budi@logistik.id', password: 'secret123', role: 'planner' },
      { requirePassword: true }
    ) || '',
    /Nama lengkap/
  );
  assert.match(
    validateUserAccountInput(
      { name: 'Budi', email: 'bukan-email', password: 'secret123', role: 'planner' },
      { requirePassword: true }
    ) || '',
    /email/
  );
  assert.match(
    validateUserAccountInput(
      { name: 'Budi', email: 'budi@logistik.id', password: '123', role: 'planner' },
      { requirePassword: true }
    ) || '',
    /minimal 6/
  );
  assert.equal(
    validateUserAccountInput(
      { name: 'Budi', email: 'budi@logistik.id', role: 'admin' },
      { requirePassword: false }
    ),
    null
  );
});

test('validatePasswordChangeInput checks length, current password, and confirmation', () => {
  assert.equal(
    validatePasswordChangeInput(
      { currentPassword: 'old', newPassword: 'newpassword', confirmPassword: 'newpassword' },
      { requireCurrentPassword: true }
    ),
    null
  );
  assert.match(
    validatePasswordChangeInput(
      { currentPassword: '', newPassword: 'newpassword', confirmPassword: 'newpassword' },
      { requireCurrentPassword: true }
    ) || '',
    /saat ini/
  );
  assert.match(
    validatePasswordChangeInput(
      { currentPassword: 'old', newPassword: 'newpassword', confirmPassword: 'beda' },
      { requireCurrentPassword: true }
    ) || '',
    /tidak cocok/
  );
});

test('checkUserDeletionAllowed prevents deleting self or last admin', () => {
  const users = [
    { id: 1, role: 'admin' as const },
    { id: 2, role: 'planner' as const },
  ];
  assert.equal(checkUserDeletionAllowed(users, 1, 1).allowed, false);
  assert.equal(checkUserDeletionAllowed(users, 1, 2).allowed, false);
  assert.equal(checkUserDeletionAllowed(users, 2, 1).allowed, true);

  const twoAdmins = [
    { id: 1, role: 'admin' as const },
    { id: 3, role: 'admin' as const },
  ];
  assert.equal(checkUserDeletionAllowed(twoAdmins, 3, 1).allowed, true);
});

test('checkUserRoleChangeAllowed prevents demoting the last admin', () => {
  const users = [
    { id: 1, role: 'admin' as const },
    { id: 2, role: 'planner' as const },
  ];
  assert.equal(checkUserRoleChangeAllowed(users, 1, 'planner').allowed, false);
  assert.equal(checkUserRoleChangeAllowed(users, 2, 'admin').allowed, true);
});
