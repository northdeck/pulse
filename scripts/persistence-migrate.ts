import { connectToMongo } from "../lib/database/mongoose";
import {
  applyPendingPersistenceMigrations,
  createMongoPersistenceMigrationStore,
  PERSISTENCE_MIGRATIONS,
  verifyPersistenceMigrations,
} from "../lib/status/persistence/migrations";

type Command = "apply" | "verify";

function getCommand(value: string | undefined): Command | undefined {
  return value === "apply" || value === "verify" ? value : undefined;
}

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(
    /(mongodb(?:\+srv)?:\/\/)[^\s/@]+@/gi,
    "$1[redacted]@"
  );
}

async function main() {
  const command = getCommand(process.argv[2]);
  if (!command || process.argv.length > 3) {
    console.error(
      "Usage: npm run db:migrate -- <apply|verify>\n  apply  Create and record pending versioned indexes\n  verify Check the migration ledger and required indexes without changing data"
    );
    process.exitCode = 2;
    return;
  }

  let disconnect: (() => Promise<void>) | undefined;
  try {
    const mongoose = await connectToMongo();
    disconnect = () => mongoose.disconnect();
    const database = mongoose.connection.db;
    if (!database) {
      throw new Error("MongoDB connected without an active database.");
    }

    const store = createMongoPersistenceMigrationStore(database);
    if (command === "apply") {
      const versions = await applyPendingPersistenceMigrations(store);
      if (versions.length === 0) {
        console.log(
          `Persistence schema is current at version ${PERSISTENCE_MIGRATIONS.at(-1)?.version ?? 0}.`
        );
      } else {
        console.log(`Applied persistence migration version(s): ${versions.join(", ")}.`);
      }
      return;
    }

    const issues = await verifyPersistenceMigrations(store);
    if (issues.length > 0) {
      console.error("Persistence index verification failed:");
      for (const issue of issues) console.error(`- ${issue}`);
      process.exitCode = 1;
      return;
    }
    console.log("Persistence migration history and required indexes are verified.");
  } catch (error) {
    console.error(`Persistence ${command} failed: ${safeErrorMessage(error)}`);
    process.exitCode = 1;
  } finally {
    await disconnect?.();
  }
}

void main();
