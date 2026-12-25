import { implement } from '@orpc/server'

import { handlerGen } from '#shared/orpc'
import { requireAuthMiddleware, type AppRouterContext } from '#shared/router-context'
import { adminContract } from '@likanug-console/contract'

import { openHandoff } from './service.ts'

const external = implement(adminContract.externalNotices)
  .$context<AppRouterContext>()
  .use(requireAuthMiddleware)
export const adminRouter = external.router({
  open: external.open.handler(
    handlerGen(function* ({ input }) {
      return yield* openHandoff(input.ref)
    }),
  ),
})
