import mongoose from "mongoose";

interface MongooseCache {
  connection: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

const globalMongoose = globalThis as typeof globalThis & {
  __northdeckMongooseCache?: MongooseCache;
};

const cache =
  globalMongoose.__northdeckMongooseCache ??
  (globalMongoose.__northdeckMongooseCache = {
    connection: null,
    promise: null,
  });

export async function connectToMongo() {
  const uri = process.env.MONGO_URL?.trim();
  if (!uri) {
    throw new Error("MONGO_URL is required to use persistent status storage.");
  }

  if (cache.connection?.connection?.readyState === 1) return cache.connection;
  if (!cache.promise) {
    cache.promise = mongoose
      .connect(uri, {
        autoIndex: false,
        serverSelectionTimeoutMS: 5_000,
        socketTimeoutMS: 45_000,
      })
      .then((connection) => {
        cache.connection = connection;
        cache.promise = null;
        return connection;
      })
      .catch((error: unknown) => {
        cache.promise = null;
        throw error;
      });
  }

  return cache.promise;
}
