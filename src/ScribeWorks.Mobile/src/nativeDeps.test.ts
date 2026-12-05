import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';

// better-sqlite3 is a dev dependency whose install script is allowed in pnpm-workspace.yaml; this proves its native
// binding was built, so later tasks can test the phone's SQL against a real in-memory database.
describe('nativeDeps', () => {
  it('better-sqlite3 opens in memory', () => {
    const db = new Database(':memory:');
    db.exec('create table t (id integer primary key, name text)');
    db.prepare('insert into t (name) values (?)').run('a');

    expect(db.prepare('select name from t').all()).toEqual([{ name: 'a' }]);
    db.close();
  });
});
