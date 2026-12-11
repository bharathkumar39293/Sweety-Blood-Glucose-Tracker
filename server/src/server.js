import app from './app.js'
import { prisma } from './config/prisma.js'

const port = 5000
let httpServer
let shutdownPromise

async function shutdown(signal) {
  if (shutdownPromise) {
    return shutdownPromise
  }

  shutdownPromise = (async () => {
    console.log(`${signal} received. Shutting down gracefully...`)
    let shutdownFailed = false

    if (httpServer) {
      try {
        await new Promise((resolve, reject) => {
          httpServer.close((error) => {
            if (error) {
              reject(error)
              return
            }

            resolve()
          })
        })
      } catch (error) {
        console.error('Failed to close the HTTP server:', error)
        shutdownFailed = true
      }
    }

    try {
      await prisma.$disconnect()
      console.log('Prisma disconnected.')
    } catch (error) {
      console.error('Failed to disconnect Prisma:', error)
      shutdownFailed = true
    }

    if (shutdownFailed) {
      process.exitCode = 1
      return
    }

    console.log('Graceful shutdown complete.')
  })()

  return shutdownPromise
}

process.on('SIGINT', () => {
  void shutdown('SIGINT')
})

process.on('SIGTERM', () => {
  void shutdown('SIGTERM')
})

async function startServer() {
  try {
    await prisma.$connect()
    console.log('Database connected.')

    httpServer = await new Promise((resolve, reject) => {
      const server = app.listen(port)
      httpServer = server

      const onError = (error) => {
        server.removeListener('listening', onListening)
        reject(error)
      }
      const onListening = () => {
        server.removeListener('error', onError)
        resolve(server)
      }

      server.once('error', onError)
      server.once('listening', onListening)
    })

    console.log(`Server listening on port ${port}.`)
  } catch (error) {
    console.error('Failed to start the server:', error)
    process.exitCode = 1

    try {
      await prisma.$disconnect()
    } catch (disconnectError) {
      console.error('Failed to disconnect Prisma after startup error:', disconnectError)
    }
  }
}

await startServer()
