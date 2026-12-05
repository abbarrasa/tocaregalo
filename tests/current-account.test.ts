import assert from 'node:assert/strict';
import test from 'node:test';
import { CurrentAccountService } from '../src/application/current-account-service.ts';
import type { Account } from '../src/application/models/account.ts';
import type { AccountStore } from '../src/application/ports/outgoing/account-store.ts';

const account: Account = {
  id: 'account-1', email: 'person@example.test', displayName: 'Person', lastName: null,
  phone: null, createdAtMs: 1, emailVerifiedAtMs: null,
};

test('current account service delegates the verified session account lookup and preserves not-found', async () => {
  let requestedAccountId = '';
  let result: Account | null = account;
  const store: AccountStore = {
    async findSelf(accountId) { requestedAccountId = accountId; return result; },
  };
  const service = new CurrentAccountService(store);

  assert.equal(await service.findSelf('account-1'), account);
  assert.equal(requestedAccountId, 'account-1');
  result = null;
  assert.equal(await service.findSelf('missing'), null);
});
