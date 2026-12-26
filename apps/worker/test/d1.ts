import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migrations = new URL("../../../migrations/", import.meta.url);

/** Une vraie base SQLite avec les vraies migrations, sous la partie de l'interface D1 que l'API utilise. */
export function testDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrations).sort()) sqlite.exec(readFileSync(new URL(file, migrations), "utf8"));
  const prepare = (sql: string) => {
    let args: (string | number)[] = [];
    const statement = {
      bind: (...values: (string | number)[]) => ((args = values), statement),
      first: async () => sqlite.prepare(sql).get(...args) ?? null,
      run: () => ({ results: sqlite.prepare(sql).all(...args) }),
    };
    return statement;
  };
  const batch = async (list: ReturnType<typeof prepare>[]) => {
    sqlite.exec("BEGIN");
    try {
      const results = list.map((s) => s.run());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  };
  return { sqlite, db: { prepare, batch } as unknown as D1Database };
}
