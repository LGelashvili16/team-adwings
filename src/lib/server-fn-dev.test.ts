// @vitest-environment node
import { createServer } from 'vite'
import { expect, test } from 'vitest'

// Starting the dev server reads thousands of files. That takes about 3 seconds when Windows still has
// them in memory, but 30 seconds or more from the disk, for example after the lint and type checks of a
// push. The limit only has to catch a server that hangs, so it leaves room for a cold start.
test('cold server function IDs resolve while unknown exports remain invalid', async () => {
  // The test only transforms server modules, so browser dependency bundling is turned off. Its
  // background work (all Base UI subpaths are prebundled) outlasted the timeout under full-suite
  // load. The private cache also keeps it away from a running dev server's cache.
  const server = await createServer({
    server: { middlewareMode: true },
    cacheDir: 'node_modules/.vite/server-fn-dev-test',
    plugins: [
      {
        name: 'disable-dependency-optimizer',
        // Inline options would be merged with vite.config.ts, so its include list is cleared here.
        config(config) {
          config.optimizeDeps = { noDiscovery: true, include: [] }
        },
      },
    ],
  })
  const validate = (feature: string, name: string) => {
    const id = Buffer.from(
      JSON.stringify({
        file: `/src/features/${feature}/${feature}.functions.ts?tss-serverfn-split`,
        export: `${name}_createServerFn_handler`,
      }),
    ).toString('base64url')

    return server.environments.ssr.transformRequest(
      `\0virtual:tanstack-start-validate-server-fn-id?id=${id}`,
    )
  }

  try {
    await expect(
      validate('notifications', 'getOwnNotifications'),
    ).resolves.toBeTruthy()
    await expect(
      validate('attendance', 'readMyAttendance'),
    ).resolves.toBeTruthy()
    await expect(validate('notifications', 'unknownFunction')).rejects.toThrow(
      'Invalid server function ID:',
    )
  } finally {
    await server.close()
  }
}, 120_000)
