import mongoose from 'mongoose'

/**
 * Connects Mongoose to MongoDB Atlas without logging sensitive credentials.
 */
export async function connectToDatabase(mongodbUri) {
  mongoose.set('strictQuery', true)

  await mongoose.connect(mongodbUri, {
    serverSelectionTimeoutMS: 20_000,
    connectTimeoutMS: 15_000,
    socketTimeoutMS: 30_000,
    maxPoolSize: 10,
  })

  return mongoose.connection
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
  }
}
