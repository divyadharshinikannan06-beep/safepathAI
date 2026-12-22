import 'dotenv/config'
import { createApp } from './app.js'
import { connectToDatabase, disconnectDatabase } from './config/db.js'
import { loadConfig, validateStartupConfig } from './config/env.js'
import { createMongooseAuthStore } from './stores/mongooseAuthStore.js'
import { createMongooseHazardStore } from './stores/mongooseHazardStore.js'
import { createMongooseJourneyStore } from './stores/mongooseJourneyStore.js'
import { createMongoosePreferencesStore } from './stores/mongoosePreferencesStore.js'
import { createMongooseSosStore } from './stores/mongooseSosStore.js'

async function startServer() {
  const config = loadConfig()
  const { warnings } = validateStartupConfig(config)

  for (const warning of warnings) {
    console.warn(`[SafePath Backend Warning] ${warning}`)
  }

  await connectToDatabase(config.mongodbUri)
  console.log('Connected to MongoDB Atlas')

  const store = createMongooseAuthStore()
  const hazardStore = createMongooseHazardStore()
  const sosStore = createMongooseSosStore()
  const journeyStore = createMongooseJourneyStore()
  const preferencesStore = createMongoosePreferencesStore()
  const app = createApp({
    config,
    store,
    hazardStore,
    sosStore,
    journeyStore,
    preferencesStore,
  })

  const server = app.listen(config.port, () => {
    console.log(`SafePath AI auth backend listening on port ${config.port}`)
  })

  const shutdown = async (signal) => {
    console.log(`Received ${signal}, shutting down SafePath AI backend...`)
    server.close(async () => {
      await disconnectDatabase()
      process.exit(0)
    })
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

startServer().catch((error) => {
  console.error('Failed to start SafePath AI backend:', error.message)
  process.exit(1)
})
